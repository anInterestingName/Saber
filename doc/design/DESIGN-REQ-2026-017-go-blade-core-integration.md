# Saber 核心接入（工单13–23）详细设计

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 编号 / 版本 | DESIGN-REQ-2026-017 / 0.1 |
| 关联 | [需求](../requirements/REQ-2026-017-go-blade-core-integration.md)、[测试](../test/TEST-REQ-2026-017-go-blade-core-integration.md) |
| 状态 | 代码与工程检查完成，正式业务验收待执行 |
| 负责人 / 评审人 | Codex / 待指定 |
| 创建 / 更新 | 2026-11-09 / 2026-11-09 |

## 2. 设计摘要与范围

在普通Git分支中继续既有01–12实现，逐领域适配snake_case DTO和字符串ID。业务服务仍使用internal模型和公共底座；不新增依赖或表结构。后端主目录保留既有Outbox空轮询、追踪和Nacos默认入口修复，迁入旧工作树中的01–12代码及工单，旧目录仅保留备份。

| 决策 | 实现与原因 |
| --- | --- |
| DEC-001 | 独立GetUserDetail管理详情；GetUser继续承担当前身份有效性校验，不能用它拒绝管理冻结目标 |
| DEC-002 | 用户更新必须包含完整资料字段；角色分配逐用户精确回读、完整提交、结果回读，避免旧user/grant与零值覆盖 |
| DEC-003 | CSV模板本地按九列契约生成；解析/字段校验失败不写入，持久化阶段允许逐行部分成功 |
| DEC-004 | 本地文件增加真实内容读取；持久化稳定对象引用，展示时获取短期签名，登录Token不进入URL |
| DEC-005 | 全局菜单变更广播清理全部租户权限缓存；普通角色/用户变更保持租户粒度 |
| DEC-006 | 正式验收与工程检查分别记录，23不自动部署或宣称完整业务迁移 |

前端修改用户、个人信息、菜单、租户、区划、公告编辑器、日志和首页；新增日志共享组件与显式领域API。后端修改System、Resource、Gateway、OSS签名及契约、测试、种子和上传大小配置。24–52扩展保持未完成。

## 3. 总体设计

```mermaid
flowchart LR
  UI[核心页面] --> DTO[领域DTO与字符串ID]
  DTO --> AX[统一Axios与会话世代校验]
  AX --> GW[统一Gateway]
  GW --> SYS[System gRPC与DataScope]
  GW --> DESK[Desk gRPC]
  GW --> RES[Resource gRPC]
  SYS --> DB[(GORM与租户隔离)]
  RES --> OBJ[(对象存储与附件元数据)]
  RES --> SIGN[短期对象签名]
  SIGN --> MEDIA[浏览器私有图片读取]
```

领域API维护字段白名单；Axios只处理会话、Blob JSON错误和统一错误，不进行全局JSON改键。分页响应统一为records/total/current/size，修正原网关NewIPage调用中current与size传反的问题。

## 4. 核心流程与状态

### 4.1 用户与角色分配

`GetUserDetail`先校验数据库中当前操作者的user:list或user:edit权限，再用租户插件和resolveUserDataScope按精确ID查询，允许目标status=2。SaveUser同时校验user:add/user:edit、角色归属/防提权、目标部门数据范围、部门和岗位存在性。网关userSaveRequest记录字段存在性，更新缺失或null资料字段拒绝，不能当作清空意图。

前端用户表单只选择一个部门；岗位和角色为字符串多选，提交转逗号列表。无role:grant/role:list时保留角色原值而不强制加载角色管理选项；不依赖tenant:list。选项和详情通过完整加载结果统一应用，过时响应不得修改新弹窗。

批量角色分配对每个目标执行“精确详情→完整submit→详情回读”。成功/失败分别保留；失败项可重试，成功项不再发送。不宣称整批事务回滚；保存后回读失败表示需核对，不能推断未写入。后端每个用户更新和RBAC事件在本地事务内完成。

### 4.2 密码与CSV

改密JSON为old_password/new_password；确认密码只用于前端一致性校验。重置使用ids字符串数组，返回data.affected，初始化规则仍由租户动态参数决定，不返回或猜测明文。

导入九列：登录账号、用户姓名、真实姓名、电子邮箱、手机号码、部门ID、岗位ID、角色ID、密码。模板带UTF-8 BOM；导出十一列与模板独立。excel.Import记录CSV真实起始行，含空行、多行单元格。格式/字段校验有错时imported=0；保存阶段重复账号等错误允许部分成功，并保留imported/ids/errors。Axios的BladeBusinessError携带业务data，导入页面展示结果并清空已处理文件，要求仅上传修正后的失败行。

Blob响应识别JSON错误，包括HTTP401和业务40001/40002；不把错误下载为CSV。成功下载仍是原始Blob，文件名为.csv。

### 4.3 菜单、租户与区划

菜单管理使用独立menuManagement领域API，保留尚未迁移扩展页的旧公共API形态。menu/tree平铺构树，编辑前重新定位详情；菜单组件必须能由viewRegistry解析，按钮选择实际action。前端父级禁自身/后代，后端再次防环；有子项不能删除。全局菜单写入仅允许管理租户超级管理员；save_menu/delete_menus发布空TenantID事件触发所有租户权限缓存失效。

租户管理只编辑元数据，info参数为业务tenantId，选择器从具有tenant:list权限的分页列表完整构造。编码不可重复/变更；默认管理租户冻结与删除明确拒绝。业务请求Header始终绑定当前登录租户。

区划list消费数组，tree支持按parent_code获取子树，不伪造total。详情按code查询结果精确匹配，编码始终为字符串。编辑保留省市区已有字段；后端按真实父链生成ancestors，顶层以0,00开头，拒绝防环和含下级删除。存在子节点时不直接迁移父级，以免留下旧后代祖先链。

### 4.4 公告与私有资源

公告显式转换release_time/create_time并保留status。富文本沿用安全白名单，编辑器初始化、媒体加载/上传和保存分别锁定。上传经FormData file及统一Axios动态认证/租户头，original_name明确映射。

新增Resource.GetFile和GET /blade-resource/attach/content。未签名请求必须有当前租户有效登录身份；签名请求由Resource推导对象租户、校验HMAC（方法、桶、完整对象Key、到期时间），再查询未删除/正常附件元数据并读取真实内容。错误统一JSON；媒体按类型返回，其他文件强制附件下载，设置nosniff、CSP和private/no-store。支持HTTP Range。

本地默认签名密钥为随机生成；多副本共享磁盘需配置一致密钥。上传后前端实际读取文件校验字节大小，再报告成功。持久化HTML只含稳定对象引用，展示时申请15分钟对象链接；编辑器发回模型时还原稳定引用，避免保存过期签名。相对/绝对媒体URL均映射；重新加载图片可刷新链接。S3/MinIO使用其原生预签名URL，外部读取不携带登录头或Cookie。

HTTP接收限制允许20MB文件及multipart元数据，Resource gRPC接收上限和Gateway文件读取上限配套。未配置Resource上游明确返回503业务错误，取消无附件元数据的网关本地上传回退。

## 5. API与代码边界

完整Schema和访问策略以[OpenAPI](../../../go-blade/api/openapi/openapi.yaml)为准。

| 契约 | 行为 / 权限 |
| --- | --- |
| 新增System.GetUserDetail、GET /blade-system/user/detail?id | user:list或user:edit；租户+DataScope；响应直接为目标用户VO |
| user/list、submit、remove、reset-password、update-password、import、export | 现有有效路径；更新完整字段、ID数组、JSON改密和CSV |
| menu/tree、submit、remove | 现有路径；菜单结构/组件/权限校验，全球菜单写入限制 |
| tenant/info、list、submit、remove | 现有路径；元数据管理与认证租户分开 |
| region/tree、list、submit、remove | 现有路径；数组/业务编码/父链约束 |
| notice/list、detail、submit、remove | 现有路径；时间、状态与安全富文本 |
| 新增Resource.GetFile、GET /blade-resource/attach/content | 登录身份或短期对象签名；二进制读取，错误JSON |
| oss/endpoint/put-file、presigned-url | 现有路径；真实文件校验与短期展示链接 |
| system/log/api/list、error/list | log:api:list / log:error:list；完整行快照，无旧detail请求 |

新JSON详情复用泛型桥接；文件内容为二进制专用Handler，错误仍通过ResultResponse。业务首参数context、雪花ID、租户和GORM插件沿用公共底座。未新增第三方依赖。

## 6. 前端与会话回归

日志共享system-log组件只显示真实service_name/path/duration_ms/trace_id/created_at等字段；错误栈仅授权界面，文本输出并明确快照新鲜度。个人信息只读并提供改密，删除尚无契约的头像编辑/资料保存/账号解封调用。首页展示Go五服务说明，本地示例不伪造业务统计，新增文案及导航键同步中英日。

沿用既有会话清理：退出/租户世代改变清理用户、菜单、权限、动态路由、标签及锁屏；外链不插入Token，iframe限制安全协议。相关浏览器和三视口检查见测试文档，未执行不得推断通过。

## 7. 数据库与配置

无表结构变化；000008增加租户/区划/日志导航、区划region字典并调整默认按钮父级，只给既有默认administrator补导航。普通角色和其他租户不隐式扩权。fresh seed与迁移同步；历史迁移保留原内容与校验和。

普通本地YAML已配置四上游；原主目录Nacos默认入口保持不变，最小本地运行显式-f etc/<service>.yaml。最小Compose为MySQL+五服务，资源目录持久化，发布时须确认代理上传限制、/api去前缀和文件内容路由。

## 8. 验证与证据

后端全模块scripts/check.ps1已通过（gofmt、七模块vet及业务模块test）；契约生成物同步检查通过。包含冻结用户/管理权限/五级范围与租户、完整更新拒绝、分页、超过4MB真实上传读取、签名篡改/过期/删除、跨租户权限缓存失效、迁移与路由覆盖回归。

前端类型检查、生产构建通过；verify-core.cjs十组离线领域与实际Axios Blob语义检查、既有07–12四组和01–06十六组离线回归通过。它们不访问真实业务环境，不能替代下列14项手工验收。

## 9. 发布与回退

1. 发布前将两仓当前普通分支变更评审并固化为提交/镜像摘要，登记前后端、契约、迁移及配置版本。当前未自动提交，切分支本身不保存未提交代码快照。
2. 专用新库演练迁移Runner.Up：保留blade_schema_migrations校验和，应用至000008；确认重复执行跳过。已有库先备份导航、角色菜单、字典和迁移记录，不修改旧迁移文件。
3. 先更新Resource及System兼容RPC，再更新Gateway及配套配置，最后更新前端；统一切换入口，避免一次会话随机落入不同认证/数据库栈。新网关依赖旧Resource时文件读取会失败，不能单侧上线。
4. 按测试文档完成普通读写/两租户/五级范围/CSV部分成功/文件/会话及反代验收，记录证据后才能进入切换。当前未执行发布。
5. 回退时暂停管理写入，恢复配套前后端镜像和代理配置；按发布前备份恢复新增导航的可见性及默认授权归属。已应用迁移不篡改、不删除版本记录，需进一步调整时使用新迁移。
6. 回退代码不撤销期间业务写入，不自动删库或清理用户文件。数据恢复按精确备份范围另行受控执行；用户重新登录并核验身份、权限、列表和资源读取后再开放。

## 10. 已知限制与变更

正式浏览器、真实目标MySQL、反向代理和多副本对象存储尚未验收。构建保留既有大包及重复静态/动态导入提示。24–52不因隐藏入口或本批工程检查而视为完成。

| 日期 | 版本 | 变更 | 修改人 |
| --- | --- | --- | --- |
| 2026-11-09 | 0.1 | 实现13–23、迁入01–12工作成果、记录工程验证与切换/回退边界 | Codex |
