# Saber 接入 go-blade 第一批详细设计

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 功能/模块 | 首批认证会话、动态导航、参数管理 |
| 设计编号 | DESIGN-REQ-2026-015 |
| 关联需求 | [REQ-2026-015](../requirements/REQ-2026-015-go-blade-integration-batch1.md) |
| 关联测试 | [TEST-REQ-2026-015](../test/TEST-REQ-2026-015-go-blade-integration-batch1.md) |
| 版本 / 状态 | 0.1 / 代码已实现，工程检查完成，待业务验收 |
| 目标迭代 | go-blade 首批01–06 |
| 设计负责人 / 评审人 | Codex / 待指定 |
| 最后更新日期 | 2026-11-06 |

## 2. 设计摘要与范围

### 2.1 设计摘要

前端从develop建立独立codex分支，后端在当前工作树实现分支保留既有变更。前端仍使用唯一Axios入口，新增领域DTO、会话生命周期与动态菜单归一化；不全局自动变换JSON字段。

### 2.2 关键决策

| 编号 | 决策 | 原因 | 影响 |
| --- | --- | --- | --- |
| DEC-001 | 后端路径、字段、状态及action为准 | 迁移目标是新微服务框架 | 旧SM2/Basic与旧菜单结构退出核心链 |
| DEC-002 | 使用当前轻量JWT，不强制切Hydra | Hydra ADR仍提议中 | 完整OIDC留后续工单 |
| DEC-003 | Token和用户信息分存，按会话世代保护响应 | 防旧租户响应污染新会话 | Axios与Store共享会话工具 |
| DEC-004 | 精确action渐进接入参数页 | 避免一次改断所有旧页面 | 其他页面仍后续迁移 |
| DEC-005 | 具体视图只从已有构建模块解析 | 后端component可配置但不能任意执行代码 | Layout与角色历史路径显式兼容 |

### 2.3 改动范围

认证API/Store/Axios/登录表单、动态路由/守卫/菜单公共层、参数API/页面、联调配置及OpenAPI。本批不新增或修改数据库结构，不修改旧库；补参数导航幂等种子迁移。

## 3. 总体设计

### 3.1 架构图

```mermaid
flowchart LR
    V[登录/菜单/参数页面] --> S[Pinia与领域DTO]
    S --> A[统一Axios与会话工具]
    A --> G[HTTP Gateway]
    G --> AU[auth gRPC]
    G --> SY[system gRPC]
    G --> DE[desk gRPC]
    G --> RE[resource gRPC]
```

### 3.2 组件职责

| 组件 | 职责 | 输入 | 输出 |
| --- | --- | --- | --- |
| 认证API | JSON DTO和统一响应 | 凭据、验证码、刷新令牌 | Token结果与用户信息 |
| 会话工具/Store | Token、有效期、租户、世代及刷新任务 | 登录/刷新/登出事件 | 当前会话快照 |
| Axios | 认证/租户头、错误分类、过期及旧响应处理 | 当前会话与请求配置 | 有效响应或可识别错误 |
| 菜单归一化/路由 | 平铺构树、组件/图标解析、动态路由注册清理 | routes/buttons | 可加载导航 |
| 权限工具 | 精确action及管理员判断 | 后端权限集合 | UI可见状态 |
| 参数API/页面 | 显式DTO、分页及表单状态 | 前端表单 | 后端param_*请求 |

### 3.3 新增依赖

不新增第三方依赖、锁文件或前端测试基础设施，使用现有Axios、Vue、Pinia和浏览器能力。跨标签互斥不可用时应安全重登，不能用非原子localStorage锁冒充可靠互斥。

## 4. 核心流程设计

### 4.1 技术流程图

```mermaid
sequenceDiagram
    participant UI as 页面
    participant Store as 会话Store
    participant GW as Gateway
    UI->>GW: 获取验证码
    UI->>Store: 登录(tenant/account/password/captcha)
    Store->>GW: POST JSON oauth/token
    GW-->>Store: access_token/refresh_token/expires_in
    Store->>GW: user/info及menu/routes
    Store-->>UI: 当前用户/导航/权限
    UI->>GW: 带会话Header访问参数
    Note over Store,GW: 刷新共享任务，成功后只使用新双Token
```

### 4.2 异常与边界流程

HTTP401和40001/40002均分类；验证码失败不会进入会话。匿名认证端点设置跳过刷新/会话清理的元信息，避免递归。旧请求携带发起时会话世代，完成时世代已变化则不写入当前状态。刷新与登出竞态必须校验会话身份；刷新失败不重试同一已消费令牌。

### 4.3 事务、并发与幂等

登录/保存有页面执行锁；刷新使用进程内共享Promise，跨标签采用原子协调或安全重登；后端按原有单次消费与Token Blacklist执行。参数写入的服务端事务沿用现有实现，前端不承诺网络失败时服务端自动回滚。

## 5. 后端设计

### 5.1 路由、模型与服务

保留当前auth/system/desk/resource契约和pkg统一处理，补联调Desk/Resource上游与具体Schema。使用已有真实Gateway→gRPC→业务实现测试套件，SQLite、Miniredis及Memory MQ只作隔离测试替身，不声称等价生产多副本。

### 5.2 认证与数据归属

Header为Blade-Auth及Blade-Tenant-Id，已认证租户以Claims为准。角色别名admin/administrator按实际后端精确规则判断；普通用户参数查询、保存和删除由Gateway权限最终控制，前端不放宽。

### 5.3 查询、归档与错误

参数查询使用current/size及后端支持过滤，IPage.records/total映射现有分页。标准响应code/success/msg/data，参数错误与权限失败不泄露内部堆栈。参数remove按现有ids协议，不实现物理批量清理或新归档模型。

## 6. API 契约

### 6.1 接口清单

| 方法 | 路径 | 用途 | 访问条件 | 变更类型 |
| --- | --- | --- | --- | --- |
| GET | /blade-auth/oauth/captcha | 获取captcha_key/image | 后端白名单 | 前端适配 |
| POST | /blade-auth/oauth/token | JSON密码登录 | 后端白名单 | 前端适配 |
| POST | /blade-auth/oauth/refresh-token | JSON刷新 | 持有效刷新令牌 | 前端适配 |
| POST | /blade-auth/oauth/logout | 提交双Token吊销 | 后端现有规则 | 前端适配 |
| GET | /blade-system/user/info | 当前用户、角色、权限 | 有效访问令牌 | 前端适配 |
| GET | /blade-system/menu/routes | 平铺菜单与buttons | 有效访问令牌 | 前端适配 |
| GET | /blade-system/menu/tree | 管理菜单节点 | menu:list等现行规则 | Schema补全 |
| GET | /blade-system/param/list | 参数分页查询 | param:list | 前端DTO与Schema |
| POST | /blade-system/param/submit | 新增/更新 | param:add等现行规则 | 前端DTO与Schema |
| POST | /blade-system/param/remove | 按ids删除 | param:delete | 前端适配与Schema |

### 6.2 接口详细定义

登录请求包含tenant_id/account/password/captcha_key/captcha_code；响应data包含access_token/token_type/refresh_token/expires_in。验证码取captcha_key，默认4位。当前用户取data.user/roles/permissions。菜单取data.routes/buttons，节点parent_id为string，component/icon来自后端，buttons为action字符串。参数只映射id/tenant_id/param_name/param_key/param_value/remark，页面camelCase与网络snake_case不混用。

### 6.3 列表接口

参数current从1开始，size沿现有分页；名称/键名查询按Handler支持字段发送。响应为IPage，空records不是请求失败。其他尚未迁移页面的分页或树结构不在全局拦截器中改变。

## 7. 前端设计

### 7.1 页面与组件

登录核心只呈现账号验证码流程。主导航从后端根菜单生成，不调用尚未实现top-menu接口。参数页复用现有列表/表单/确认框，权限配置迁移到精确action。角色历史component路径显式映射至当前authority角色页面，不修改无关业务页。

### 7.2 状态、缓存与请求

会话保存Token、租户、有效期和世代；用户资料与权限单独存储。切租户、登出、失效或跨标签会话变化使旧资料/菜单失效。刷新轮换Token不得被误当作用户变更而清空当前资料；旧身份请求又不能在新身份写回。

动态路由注册提供明确清理，不能仅清菜单数组。响应与Store写入都验证当前世代。权限集合准确消费字符串action，管理员身份不得从旧缓存authority子串推导。

### 7.3 交互状态

登录中、刷新中、列表加载、保存/删除执行锁分离。失败保留输入并可重试，空数据、加载错误和无权状态不混为一种。原有Options API登录/布局可按原范式局部修改，业务参数页保持Composition API+TypeScript。

## 8. 数据库、配置与发布影响

数据库结构及旧业务数据迁移不涉及。新增000006_add_param_navigation.up.sql：补/system/param菜单及默认管理员关联，普通角色及其他租户不扩权；初始种子同步。已有数据库在正式启用参数入口前按现行迁移流程应用000006，新建库使用同步种子。配置补本地Desk/Resource上游和测试覆盖，前端API代理仍由环境变量决定，不提交本机专用地址或实际凭据。生产反代需确认/api去前缀、文件URL与实际服务配置；本批不执行生产发布。

## 9. 安全、测试与可观测性

### 9.1 认证与安全要求

密码只在HTTPS传输，服务端继续bcrypt落库。Token不放外链URL或日志。租户头不由任意表单覆盖Claims。action精确判断，普通账号需要真实拒绝测试，不能以超管能操作代表RBAC通过。

### 9.2 测试矩阵

完整AC与手工用例对应见关联测试文档。工程检查覆盖前端type-check/build、后端格式/vet/test与实际服务实现的隔离HTTP→gRPC链。正式浏览器、真实部署/容器/多副本验收单独记录，未执行不得写通过。

### 9.3 日志、指标与性能

复用现有日志与审计；测试证据不含密码、Token和用户文件正文。刷新请求不重复风暴，旧响应抛弃及重复提交锁不造成永远loading。

## 10. 发布与回滚

### 10.1 迁移与发布

前后端分支配套审查，使用新框架配置和一致菜单/action种子。先应用当前版本迁移（含000006）并在隔离环境手工验收再决定发布，不混合两套认证与数据库。暂不开放能力明确标为后续范围。

### 10.2 回滚与恢复

回退前端版本与对应环境入口，清除新会话，重新登录；不得复用新后端Token访问旧认证服务。回退代码不能自动撤销已在服务端成功写入的业务数据，参数验收仅使用精确测试前缀数据并按记录清理。

## 11. 风险、评审与变更

### 11.1 风险与开放问题

跨标签浏览器能力、部署Redis/MQ、真实文件反代及外链配置仍需目标环境验证。首次实现只承诺本批闭环，其余旧业务调用仍可能与新后端不兼容。

### 11.2 评审结论

用户已批准实施01–06。需求/设计保持开发中，正式测试结果待执行。实际工程检查如下，不能推断手工验收已通过。

| 检查 | 实际结果与边界 |
| --- | --- |
| pnpm run type-check | 通过（最终集成源码） |
| pnpm run build:prod | 通过（最终集成源码；现有依赖Sass/体积提示不作为业务验收） |
| 认证会话离线检查 | 11项通过；真实源码+Axios adapter/隔离JS上下文，无浏览器网络验收 |
| 导航/参数离线检查 | 16组通过；真实TS及MemoryRouter，含组件/固定路由保护及DTO |
| 7个后端模块go vet与go test | 最终全部通过；网关测试在迁移夹具修正后复验通过 |
| 后端真实服务实现集成链 | Gateway HTTP Handler经真实TCP gRPC调用Auth/System/Desk/Resource；SQLite/Miniredis/同进程共享Memory MQ，非Docker/MySQL/跨进程验收 |
| 本轮3个Go测试文件gofmt | 通过 |
| 统一scripts/check.ps1 | 2026-11-06用户授权统一119个Go文件为LF并添加.gitattributes后，全部通过；175文件逐一核对仅换行变化，历史失败日志保留 |
| 正式浏览器/目标环境手工验收 | 未执行；关联测试文档16项均未执行 |

后端工作树本批证据位于.scratch/frontend-microservices-integration/，包括batch1-backend-result.json、auth-session-check-results.json、verify-navigation.cjs和前端构建日志。该路径为本地开发记录，不是产品运行依赖。

参数保存前会新鲜回读并比较快照，但后端未提供乐观版本锁，无法原子消除检查后到写入前的并发窗口。跨标签不支持Web Locks时保留尚未过期访问，到期安全重登；不宣称非原子localStorage实现了刷新互斥。

### 11.3 变更记录

| 日期 | 版本 | 变更内容 | 原因 | 影响 | 修改人 |
| --- | --- | --- | --- | --- | --- |
| 2026-11-05 | 0.1 | 首批实现设计和分支/会话/导航/DTO边界 | 用户授权 | 工单01–06 | Codex |

2026-11-06：完成首批实现与最终工程检查；补000006和默认参数菜单闭环，记录统一格式检查的既有CRLF限制，保留手工验收待执行。

2026-11-06：用户授权处理Go换行格式，后端统一检查现已全量通过；不改变16项手工业务验收未执行状态。
