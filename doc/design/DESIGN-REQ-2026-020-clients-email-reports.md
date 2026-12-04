# 客户端、邮箱登录与部门月报详细设计

## 1. 文档信息

版本 0.3，状态开发中，负责人 Codex，评审人待指定，创建于 2026-11-11，更新于 2026-11-28。 [需求](../requirements/REQ-2026-020-clients-email-reports.md) · [数据库](../database/DB-REQ-2026-020-clients-email-reports.md) · [测试](../test/TEST-REQ-2026-020-clients-email-reports.md) · [索引](../requirements-index.md)

## 2. 设计摘要与范围

客户端32-A/B使用Auth受控代理Hydra；49使用独立已验证邮箱与共享数据库原子验证码，复用本地JWT会话；38/39采用独立ReportService契约，首期由Desk内部模块托管。Saber只访问Gateway。没有新增前端依赖；后端HTML验证复用已有依赖体系的x/net/html。

## 3. 总体设计

```mermaid
flowchart LR
  Saber --> Gateway
  Gateway --> Auth
  Gateway --> Report[ReportService / Desk]
  Auth --> System
  Auth --> Hydra
  Auth --> SMTP
  Report --> System
  Report --> jsreport
```

System实时提供当前身份、精确RBAC和部门月报数据；Auth/Report不读取System私有数据以构造报表。Auth沿用现有账号读模型校验密码、冻结和角色。网关全部新HTTP路由复用泛型桥接，OpenAPI与实际注册路由测试保持一致。

## 4. 核心流程设计

客户端操作先以tenant/operation_key唯一记录请求摘要、无凭据恢复请求、操作者和稳定client_id；目录修订、状态、原操作键和30秒租约共同CAS取得执行权。远端超时10秒；创建先精确回查远端metadata映射，重试不重复注册。凭据用独立密钥与tenant/client_id/操作键HMAC派生，数据库不保存明文；已完成重放不展示secret。编辑用白名单PATCH保留凭据。轮换后显式撤销；删除先撤销再真实清理。

令牌策略通过 `tokenPolicy` 随客户端操作提交。机器表单显示受众、获准租户及访问有效期，Web 表单在启用刷新授权时显示刷新有效期。0 表示继承 Hydra。存量详情缺省时，修改普通字段保留生效策略。失败回查沿用原操作键和策略字段。明确拒绝后保留表单输入供修改。

邮箱发送先消费图形验证码，再依次校验可信IP、租户、邮箱共享频控。验证码HMAC绑定tenant/email/purpose/user/revision/nonce；使用5分钟过期和5次失败上限。数据库事务完成原子删除、绑定唯一约束和修订更新。绑定、改绑、解绑、资料邮箱变化和用户删除均撤销旧身份；登录重新读取当前账号状态、锁定和角色后签发同一种双Token。

配置真实SMTP时，生产使用两个worker和64项队列异步投递，公开接口不等待SMTP延时。错误只写通用日志并撤销对应nonce，不暴露账号存在性；`accepted`不是已投递保证。未配置发送器返回不可用。正常停机排空队列，崩溃时不保证未投递任务持久化，用户可重发。

报表先落同步意图和内容，再按tenant/id摘要生成的稳定名称同步jsreport；确认后推进CAS修订。失败保存保留原内容和操作键供恢复；删除记录delete_pending/delete_failed并支持同版本重试。预览取本地已提交内容快照，避免并发模板编辑导致版本与内容错配。

## 5. 后端设计

Auth的`internal/server/clients.go`、`email.go`与独立model/hydra/mail适配承担身份业务。Desk的`internal/report`封装目录、设计会话、模板规则、引擎映射和预览。System新增GetDepartmentMonthlyReport，经现有DataScope解析和GORM插件过滤最多5000名可见用户，再按部门聚合。

权限集合：`client:view/create/edit/delete/rotate`；`report:view/create/design/preview/delete`。System.GetUser每次重新校验，有效角色或权限变化在下一次操作生效。所有目录查询显式限制租户，并复用TenantPlugin。内部服务须由网络边界保护，不能把携带伪造用户Metadata的直接RPC开放给公网。

## 6. API 契约

精确定义以go-blade的`api/proto/auth/v1/auth.proto`、`api/proto/report/v1/report.proto`、`api/proto/system/v1/system.proto`及`api/openapi/openapi.yaml`为准。

| 前缀 | 操作 | 关键规则 |
| --- | --- | --- |
| `/blade-auth/client` | GET list/detail；POST operation | 无secret过滤；精确action复核；operationKey稳定；创建/轮换专用一次响应 |
| `/blade-auth/email` | GET config/binding；POST code/send、code/verify、binding/send、binding/verify、binding/remove | 登录用途与受保护绑定用途使用不同HTTP入口，由网关固定purpose；`emailCode`与session字段审计脱敏 |
| `/blade-report/report` | GET list；POST save/remove/design/open/design/read/preview | 已有模板保存需短效session；id为字符串；不接受自由引擎路径或原始数据 |

所有HTTP结果使用统一响应；分页data为records/total/current/size。可选依赖不可用和不确定远端结果映射通用错误，不把远端正文、凭据或数据库细节发给前端。新接口Cache-Control为no-store，JSON请求体限制128KiB。

## 7. 前端设计

`views/system/client.vue`和`views/report/reportlist.vue`使用usePagedList、SearchPanel、ListPanel、ListPagination、FormDialog。API类型限定可提交字段，废弃旧`/blade-system/client/*`和`report/rest/*`调用。按钮映射真实后端action；旋转/删除有确认与独立执行锁。失败保留输入与原操作键，回查由服务端持久化请求恢复。

`components/email-code-form/main.vue`在登录页与个人信息中复用；登录入口同时要求构建开关及后端开关。Pinia.LoginByEmail复用completeLogin/GetUserInfo和旧会话失效保护，随后恢复菜单/首页，不创建第二套Token存储。密码、验证码、密钥和设计会话不进入URL或持久化浏览器存储。

0.2补全：`useEmailLoginConfig`管理两处入口的开关加载、失败与重试；后端关闭或配置失败时展示状态，不开放依赖该能力的提交。登录页采用标题下两种方式切换，邮箱表单复用现有登录样式，绑定场景保持普通表单布局，文案覆盖zh/en/ja。登录方式使用v-show保留内存倒计时；切换时清理密码、邮箱码、图形验证码与校验，并按需重新加载图形验证码。倒计时以受理截止时刻计算，按用途/租户/邮箱隔离，不持久化。

公开发码/验码通过请求meta的`anonymousTenantId`传递输入租户；Axios仅在POST与两个完整邮箱登录路径精确匹配时重建此头，缺租户或超过12位拒绝发送。其他匿名请求不保留自选租户头；认证绑定/解绑继续由当前会话确定租户，匿名请求仍移除认证头。没有修改后端API或数据库，邮箱接口请求体字段保持原契约。

表单按发送/验证/解绑阶段生成规则，并统一通过表单实例validate()后执行：发送要求租户、有效邮箱、4位数字图形码；验证要求租户、有效邮箱和6位数字邮箱码；绑定发送与解绑另外要求当前密码。操作锁覆盖校验、接口执行和解绑确认，父级在执行期间阻止切换。绑定查询有独立loading/failed/ready状态。请求序号、组件存活、上下文修订与会话generation共同防止旧响应回写；LoginByEmail在令牌建立前及身份恢复后检查调用方上下文，失效时仅清除自身登录尝试的会话。Axios已提示的错误不重复展示，本地错误可见。

报表设计为HTML文本编辑而非原生Studio。仅固定变量和一个rows循环；基础HTML不允许属性、脚本、CSS、资源或任意helper。设计会话10分钟，绑定user/tenant/JTI/report/revision。Token刷新或过期后重新打开；冲突不自动覆盖。预览通过认证HTTP取HTML，`sandbox=""` iframe搭配限制资源与表单的CSP展示。

## 8. 数据库、配置与发布影响

两份前向迁移创建7张表并增加blade_user.email_revision，不回填历史邮箱身份。新菜单/按钮仅给既有管理角色补种子，普通角色明确授权。详细字段/索引见数据库设计；环境变量、部署边界及故障恢复见[后端配置说明](../../../go-blade/docs/clients-email-reports.md)。

## 9. 安全、测试与可观测性

SMTP强制STARTTLS和证书验证；密钥仅部署注入，跨副本一致。可信代理IP按明确CIDR处理，直连伪造X-Forwarded-For不起效。审计递归脱敏emailCode/session/secret/Token；邮件错误不记录地址或验证码。外部HTTP复用pkg/httpclient，jsreport拒绝重定向，输出限制2MiB。引擎部署限制网络、资源与凭据。

工程测试覆盖失败后恢复、一次性密钥、原子单次消费、错误次数/过期、真实DataScope过滤、会话Token绑定、CAS和模板白名单。统一Go检查、Proto比对、Saber类型检查/生产构建已执行；新增修订检查见执行记录。真实业务18项仍未执行，不能据工程测试标记验收通过。

## 10. 发布与回滚

先备份并应用000013/000014，再发布兼容服务和Saber。外部能力默认关闭，由目标环境提供私有地址、凭据、白名单、授权适用性和TLS。恢复pending时等待30秒租约后用原操作键；不能换请求或伪造成功。回滚关闭功能开关并保留表、邮箱修订与映射，不恢复历史未验证登录身份。

## 11. 风险、评审与变更

真实Hydra Web授权交换、存量Token效果、SMTP、共享jsreport多租户、浏览器sandbox/响应式、许可证及部署仍需人工确认。原ADR的全面认证替换状态不被本实现改变。2026-11-11：0.1，记录工程实现和未验收边界，评审人待指定。

2026-11-11：0.2，完成邮箱登录UI、匿名租户传递和异步状态补全。`pnpm run type-check`、`pnpm run build:prod`已通过；构建仍有既有第三方PURE注释、混合导入及大包提示。`node .scratch/email-login-ui/verify-engineering.mjs`的21项隔离检查通过，覆盖API到拦截器租户传递、真实表单规则、重复提交、倒计时、失败恢复及失效登录上下文，无网络请求。开发环境前端本地开关已按用户要求开启，生产默认关闭；前端代理端点尚未在不受限环境核验，未启动服务或浏览器，SMTP和18项正式用例未执行。

同日配置续办：用户确认本机go-blade，已将`services/auth/etc/auth.yaml`和`deploy/nacos/dev-go/auth-api.yaml`中的`Email.Enabled`设为`true`，两份YAML均解析通过；其余已有配置保持原值。Auth默认使用`etc/auth-nacos.yaml`，因此Nacos模式仍需发布对应dev-go配置或使用`EMAIL_LOGIN_ENABLED=true`进程环境覆盖。未执行发布或服务启动/重启；本地YAML模式需显式使用`-f etc/auth.yaml`。未补写SMTP/HMAC密钥、未发送邮件，正式测试结果不变。本轮仅配置与文档变化，未重复执行前端类型检查或构建。

同日诊断更正：此前Nacos“不可达”没有充分证据。受限执行中的套接字被拒绝；不受限环境下旧`/nacos/v1/console/health/readiness`返回404。实际本机Nacos为3.2.2，容器healthy，`/nacos/v3/admin/core/state/readiness`返回200、控制台返回200，说明服务可达。该只读检查没有发布邮箱开关，也不构成正式业务用例执行。

同日配置同步：用户明确要求后，使用项目Nacos SDK读取现有`dev-go / DEFAULT_GROUP / auth-api.yaml`，确认原文缺少邮箱开关，以原文为基础仅补入`Email.Enabled=true`。发布使用原文MD5作CAS并发检查，随后以新客户端和空快照目录回读，正文与预期完全一致；没有以本地模板覆盖远端数据库、认证或邮件参数。临时同步工具离线校验通过。Auth仅在main启动时LoadConfig，未注册此配置的热更新；本机GoLand启动的Auth公开配置接口仍返回HTTP 200/`enabled=false`，需在GoLand重启Auth。没有发布其他配置、停止调试进程、发送邮件或修改正式测试结果，本轮未改前端源码或重复运行前端类型检查/构建。
