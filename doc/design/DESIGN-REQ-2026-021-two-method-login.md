# 两种登录方式详细设计

> 2026-11-17 后续优化：[REQ-2026-023](DESIGN-REQ-2026-023-registration-experience.md) 替代本文“失败清空密码”和“新注册账号再补绑”规则。失败重试与修正账号保留密码，新注册在注册流程内验证邮箱并返回登录；历史未绑定用户仍可补绑，既有会话期限不变。新一轮验收状态见后续需求。

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 设计编号 / 版本 | DESIGN-REQ-2026-021 / 0.3 |
| 关联需求 | [REQ-2026-021](../requirements/REQ-2026-021-two-method-login.md) |
| 关联数据库 / 测试 | [数据库](DB-REQ-2026-021-two-method-login.md)、[测试](../test/TEST-REQ-2026-021-two-method-login.md) |
| 状态 / 负责人 | 邮箱已实现待人工验收 / Codex |
| 创建 / 更新 | 2026-11-16 / 2026-11-16 |

## 2. 设计摘要与范围

使用 `Auth.PasswordEmailRequired` 统一策略，默认false，由部署受控开启。严格策略下 Auth 的 Token、邮箱登录与 Hydra 完成入口均经同一邮箱事务验证。复用现有 Sender、后台队列、共享频控、JWT、锁定与租户组件。短信待工单05决定后实现。

关键决策：共享数据库保存事务，浏览器只持随机凭证；最终重验当前密码；绑定修订与密码摘要使旧事务失效；首次绑定不产生业务 Token；管理员恢复记录15分钟授权，管理员目标走线下工具。

## 3. 总体设计

```mermaid
flowchart LR
  Saber --> Gateway[Gateway泛型桥接]
  Gateway --> Auth[Auth RPC]
  HTTP[Auth直连HTTP] --> Logic[EmailLogic和TokenLogic]
  Auth --> Logic
  Logic --> DB[(事务、绑定和审计)]
  Logic --> Queue[既有投递队列]
  Queue --> SMTP[Resend STARTTLS]
  Logic --> Hydra[Hydra私有Admin]
  Logic --> System[System实时管理员身份]
```

## 4. 核心流程设计

发送先消费图形码，按可信IP、租户与标识限流；解析账号或有效邮箱，歧义拒绝；验证密码、用户状态与锁定。登录收件地址只能取有效绑定；enroll需首次资格或当前修订的有效恢复授权。保存随机事务与OTP摘要后进入既有队列，公开只返回受理。

密码核验通过且可首次绑定的登录请求返回 `nextAction=enroll` 并省略事务，前端转入首次绑定并保留账号、租户。登录与绑定的标识窗口按用途隔离，使引导后可立即请求绑定验证码，实际收件地址、IP和租户的共享频控继续生效。错误密码、未知账号及缺恢复授权继续返回统一受理结果。

完成时锁事务与用户，检查用途、租户、挑战摘要、到期与次数、修订、密码快照、当前密码、标识匹配和账号状态，再条件删除事务实现单次消费。错误OTP或密码增加事务次数，错误密码同时进入既有账号保护。登录通过后解析当前角色并签发双Token或接受挑战。

改绑先发送原邮箱码，验证后创建 `bind_target` 事务并向目标邮箱投递；第二次确认才更新绑定与用户修订，删除该用户未完成验证码与事务。首次绑定同样原子更新修订和唯一绑定，成功返回 `nextAction=login`。

恢复在当前管理员密码与System实时角色核验后递增目标修订，清除旧身份和未完成事务，创建15分钟不可变审计授权。授权关联修订，绑定成功后即不再匹配；管理员或自身目标在线拒绝。目标在授权后升级为管理员时，已有在线授权也不能继续绑定；管理员别名检查忽略大小写。CLI使用同一事务写入运维来源审计。

## 5. 后端设计

`services/auth/internal/logic/email.go` 收敛原邮箱实现；`email_flow.go` 定义联合认证、首次绑定与两阶段改绑；`email_recovery.go` 处理恢复。RPC Server为薄委托。`TokenLogic.VerifyCredentials` 和 `HydraLogic.AcceptLoginChallenge` 在严格策略下均调用共享验证。旧策略保持已有兼容行为。

SMTP配置校验检查Host、裸From、凭据、摘要密钥和端口；465/2465使用隐式TLS，其他端口使用STARTTLS，均校验证书。服务启动在可用配置下创建Sender和队列。故障回调按事务摘要清理，不影响后续重发。错误使用统一响应和gRPC状态收敛。

## 6. API 契约

完整契约见 [OpenAPI](../../../go-blade/api/openapi/openapi.yaml) 与 [Proto](../../../go-blade/api/proto/auth/v1/auth.proto)。

| HTTP | 认证 | 关键输入 / 输出 |
| --- | --- | --- |
| GET email/config | 匿名 | enabled、passwordEmailRequired，不输出配置秘密 |
| POST email/code/send | 匿名 | account、password、captchaKey/Code、可选loginChallenge；accepted、transaction；已核验密码且可首次绑定时返回nextAction=enroll并省略transaction |
| POST email/code/verify 或 oauth/token | 匿名 | account、当前password、emailCode、transaction；双Token |
| POST email/enrollment/send\|verify | 匿名受限 | send增加目标email；verify提交当前密码与事务；不返回Token |
| POST email/binding/send\|verify | 本人会话 | password、目标email、图形码；verify_original/verify_target分阶段事务 |
| POST email/binding/remove | 本人会话 | 严格策略拒绝最后凭据解绑 |
| POST email/recovery | 管理员及user:reset | userId字符串、当前password、reference；expiresAt |
| POST oauth/login | 匿名挑战 | login_challenge及联合凭据；redirect_to |

严格策略的用户名字段仍为`account`；直连Token/Hydra接口兼容`email_code`和`emailCode`，事务为`transaction`。Gateway使用可信连接提取IP，不接受JSON中的客户端IP。邮件路由响应设为no-store。

## 7. 前端设计

用户已确认品牌侧栏稿。共享 `auth-layout` 移除插画，左侧占比约34%—36%且最大560px；Logo、字排、能力目录和版权采用同一内容基线。760px及以下收敛单栏，Logo与工具栏保留在顶部。颜色通过主题Token提供，登录品牌标识使用独立四角星SVG。登录、注册、锁屏和OIDC共用新布局。

`website.loginTenantVisible=false` 隐藏匿名登录、首次绑定和注册的租户控件。模型仍使用 `defaultTenantId` 或父页面已有租户，API继续透传租户，不更改 `tenantMode` 与隔离契约。

`email-code-form` 匿名用途使用 `accepted` 区分“登录信息”和“验证邮箱”，个人中心 `bind` 沿用原流程。新增 `prepare` 本地校验阶段，通过后才打开复用 `AppDialog` 的图形验证窗口、获取新挑战。弹窗有独立表单校验和提交锁；加载失败可刷新，发送失败保留弹窗并取新挑战。匿名发送通过统一Axios的 `silentError` 配合弹窗内错误，避免重复提示。

发送受理后关闭弹窗、作废当前图形码并聚焦邮箱输入；不预加载下一张图形码。重发冷却保存在原组件上下文Map，返回修改保留服务端发送冷却，但允许立即继续验证。重新发送须重新获取挑战；新事务替换旧事务。邮箱码验证失败时，仅在当前交互内保留密码便于重试，返回时清除密码和输入码、暂存原事务；退出、身份上下文变化及成功后清除全部临时凭据。请求序号、revision、会话代际保护继续拒绝晚到结果。

本地和OIDC父页面在匿名邮箱表单自带标题时不重复渲染标题。首次绑定仍走原事件回调；本地页面提供独立恢复帮助。中英日三套文案覆盖阶段、弹窗、重发、错误及恢复说明。文案仅引导查收，不把 `accepted` 描述为投递成功。没有新增数据库、后端端点或外部验证码服务。

复用`email-code-form`，增加strict、enroll、loginChallenge与prefill参数。密码、验证码和事务只保留组件内存；上下文改变清空，异步晚到响应按revision拒绝。原邮箱验证后替换事务并提示验证目标邮箱。登录成功复用`LoginByEmail`及现有用户、菜单、刷新、登出恢复。

本地及OIDC登录父页面接收`enrollment-required`事件后切换首次绑定，使用独立标题和系统账号输入提示。OIDC父页面在内存保留挑战，首次绑定完成后回到原挑战登录。匿名邮箱登录与首次绑定的send/verify均通过Axios显式传递表单租户。

配置composable始终查询服务端严格策略；读取失败显示重试。旧Vite开关控制兼容可选入口，严格策略由服务端决定。OIDC页面读取策略后选用联合表单，认证失败不完成挑战。新增管理员恢复弹窗复用AppDialog、ElForm、统一Axios及会话代际保护。

## 8. 数据库、配置与发布影响

新增迁移000015，详见关联数据库设计。配置、Compose示例、切换核对SQL、线下恢复命令见[部署手册](../../../go-blade/docs/two-method-login.md)。配置必须跨副本一致，先迁移和补绑再启用。

## 9. 安全、测试与可观测性

HMAC分域保存事务、OTP和密码快照；验证码安全随机，5分钟和5次上限。账号与邮箱命中不同用户拒绝。恢复不授予业务会话。审计新增transaction字段递归脱敏。恢复审计包含操作者、目标、租户、工单号、创建与到期时间。

工程自动化覆盖正常、旧入口、缺因素、修改、冻结、重发、过期、并发、别名限频、租户/用户/用途/挑战隔离、首次绑定、原/新邮箱验证、恢复权限/到期与投递失败。SMTP网络及MySQL多副本、真实Hydra和页面流程留在正式手工测试。

## 10. 发布与回滚

先执行迁移、注入Secret并核对管理员绑定，再统一发布和开启严格策略。故障优先修复投递配置；策略回退由部署负责人显式执行，保留修订与审计，不恢复历史凭据。现有Access/Refresh会话继续走底座规则，最终强制下线策略在09确定。

## 11. 风险、评审与变更

真实发件域名、From与收件人待用户补充；短信待决策；目标环境尚未执行。队列崩溃可能丢失未投递任务；用户按窗口重发。过期事务可按租户清理，恢复审计保留周期待运维确定。

| 日期 | 版本 | 内容 |
| --- | --- | --- |
| 2026-11-16 | 0.1 | 邮箱01—04实现与验证设计；记录待环境验收和短信边界 |
| 2026-11-16 | 0.1 | 修复未绑定登录误入等待验证码状态，补齐首次绑定租户透传与引导回归 |
| 2026-11-16 | 0.2 | 品牌侧栏、Logo基线、隐藏租户入口及匿名分步验证；保留个人中心改绑和原认证协议 |
| 2026-11-16 | 0.3 | 登录错误反馈、请求/发信频控分离、复用事务边界及独立四角星SVG |

### 登录纠错与事务复用（0.3）

发送RPC请求新增transaction=9，响应新增retry_after_seconds=5、reused=6；Gateway使用同名camelCase字段并保留40005错误码。严格策略不再对错误凭据返回统一受理占位事务；错误身份统一40005，不透露账号是否存在。图形码错误使用40006，事务失效使用通用400。只有正确凭据得到真实事务或首次绑定引导。

请求尝试保护与实际邮箱发送窗口拆分。继续原事务时仍须新图形挑战和当前正确密码，随后校验原事务的租户/用户/用途/邮箱/修订/密码摘要/挑战/过期/次数，返回原事务及剩余发送冷却，不调用发送器、不续期、不重置次数。个人中心改绑不接受请求transaction，原双阶段流程不变。发送器或队列即时拒绝时撤销该事务并返回不可用，异步后续失败仍由原回调清理。

前端返回仅暂存原事务于组件内存；继续按钮不受发送倒计时禁用，携带原事务。真正重发不携带事务，重新发信并替换旧批次。密码错误关闭安全弹窗、清空密码并在第一步显示统一提示；失效事务清除凭证后可重新获取。新增reused文案明确使用上一封邮件。前后端须配套更新，本次无数据库迁移。
