# 邮件服务配置中心与发送格式模板管理测试文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 测试编号 | `TEST-REQ-2026-045` |
| 关联需求 | [REQ-2026-045](../requirements/REQ-2026-045-mail-configuration-and-templates.md) |
| 关联数据库设计 | [DB-REQ-2026-045](../database/DB-REQ-2026-045-mail-configuration-and-templates.md) |
| 关联详细设计 | [DESIGN-REQ-2026-045](../design/DESIGN-REQ-2026-045-mail-configuration-and-templates.md) |
| 需求索引 | [需求索引](../requirements-index.md) |
| 测试负责人 | 待指定 |
| 文档状态 | 待执行 |
| 测试日期 | 待执行 |
| 文档版本 | `0.1` |
| 创建日期 | `2026-12-06` |
| 最后更新日期 | `2026-12-06` |
| 前后端版本 / 提交 | 待执行（联调环境执行时登记实际 `go-blade` 与 `Saber` 提交号） |

---

## 2. 测试范围

- **测试目标**：验证 `REQ-2026-045` 全链路在目标联调环境中的功能正确性、加密与脱敏安全性、SSRF/头部注入/XSS 纵深防御、多租户两级继承与环境变量兼容、并发乐观锁控制以及认证邮箱能力实时探测兼容性，包括：
  1. 菜单与 5 项精确权限（`system:mail:view`、`system:mail:channel:edit`、`system:mail:template:edit`、`system:mail:test`、`system:mail:log:view`）三态访问边界与只读降级；
  2. `SMTP`（`STARTTLS` / `IMPLICIT_TLS` 及 6 项主流服务商预设 + 自定义）与 `RESEND_API`（HTTPS 443）通道配置、凭据只写不回显、留空保原密文、排他单活切换、禁止删除活跃通道（`48404`）与 `revision` 并发冲突（`48403`）；
  3. SSRF 双阶段隔离（阻断 `127.0.0.1`、私网、云元数据 `169.254.169.254` 等返回 `48407`）、邮件头 `\r`/`\n`/控制字符防注入（`48411`）、四段连通性诊断与试发频控（`48412`）；
  4. 多租户两级策略（`INHERIT_PLATFORM` / `CUSTOM` / `DISABLED`）、`CUSTOM` 无活跃通道严格 Fail-Closed（`48401`）、非管理租户跨租户隔离边界，以及平台管理租户 `000000` 在无数据库活跃通道时只读回退部署环境变量 `SMTP_*`（`ENV_FALLBACK`）；
  5. 全局品牌外观配置（Logo HTTPS 校验、主色 `#RRGGBB`、`48410` 冲突恢复）、5 场景 × `zh-CN`/`en-US` 双模式模板（`HTML`/`TEXT`、`STRUCTURED`/`CUSTOM_HTML`）、变量白名单/必选变量校验（`48409`）、XSS 清洗、多端沙箱预览与「恢复系统默认」；
  6. 脱敏邮件发送记录分页检索、详情抽屉与全库零验证码明文/零敏感正文断言；
  7. `Auth` 动态接入 `MailService.SendMail(..., ephemeral=true)` 与 `GetRuntimeStatus`，以及 `Saber` 登录/注册/绑定/找回密码页默认实时跟随 `/blade-auth/email/config`（仅 `VITE_EMAIL_LOGIN_ENABLED === 'false'` 时显式屏蔽）且中英双语、三主题与三视口（`1440px` / `1024px` / `375px`）表现正常。
- **范围内页面、接口与流程**：
  - **Saber 前端页面与组件**：
    - `/system/mail`（`src/views/system/mail.vue`、`mailPresets.ts`、`components/mail-channel-panel.vue`、`mail-channel-drawer.vue`、`mail-diagnostic-dialog.vue`、`mail-brand-panel.vue`、`mail-template-panel.vue`、`mail-template-preview.vue`、`mail-delivery-log-panel.vue`）
    - 登录与自助认证入口（`src/api/email.ts`、`src/composables/useEmailLoginConfig.ts`、`src/page/login/index.vue`、`register.vue`、`forgot-password.vue`、`src/views/user/info.vue`）
  - **go-blade 后端与网关接口**：
    - `GET /blade-system/mail/overview`、`POST /blade-system/mail/policy/save`
    - `GET /blade-system/mail/channels/list`、`POST /blade-system/mail/channel/save`、`POST /blade-system/mail/channel/activate`、`POST /blade-system/mail/channel/deactivate`、`POST /blade-system/mail/channel/delete`
    - `POST /blade-system/mail/channel/diagnose`
    - `GET /blade-system/mail/brand/detail`、`POST /blade-system/mail/brand/save`
    - `GET /blade-system/mail/templates/list`、`POST /blade-system/mail/template/save`、`POST /blade-system/mail/template/preview`、`POST /blade-system/mail/template/reset`
    - `GET /blade-system/mail/logs/list`
    - 内部机器 RPC 联调链路：`mail.v1.MailService/SendMail`、`mail.v1.MailService/GetRuntimeStatus`（仅 `auth` 机器主体调用）及 `/blade-auth/email/config`、验证码发送接口
- **不测试内容**：
  - `EMAIL_HMAC_SECRET` 界面化配置（永久禁止进入前端或数据库）。
  - Phase 2 规划项：`services/desk` 个人收件箱通知邮件出站（`P2-BE-01` / `P2-FE-01`）、阿里云 DirectMail / AWS SES HTTP API 扩展驱动、营销群发任务、退信 Webhook 回调与附件发送。
  - 纯代码级后端单元测试、PostgreSQL 迁移红线检查与前端静态审计/单测/构建门禁由各自自动化门禁脚本独立执行，本测试文档聚焦目标联调环境手工端到端验收。
- **实现契约核对说明**：
  - **接口命名与严格校验**：`mail.v1.MailService` 对外 15 个 HTTP 接口统一采用 `CAMEL_CASE` JSON 与 `PROTO_JSON` 响应（`int64` 主键与并发版本号以十进制字符串返回），全部写操作启用 `JSON_STRICT`、`no_store: true`、`omit_audit_payload: true` 与 `exact_permission: true`。
  - **错误码区间**：`48401`–`48413`（`MailUnavailable` 至 `MailDeliveryFailed`），前后端中英双语映射一致。
  - **菜单与权限种子**：迁移 `000024_mail_center_and_templates.up.sql` 幂等写入菜单 `1123598815738681450`（`code = 'mailSettings'`，路径 `/system/mail`）及 5 项动作权限 `1451`–`1455`；普通角色默认不获授，需管理员按需分配。
  - **国际化语种范围**：Saber 仅维护 `zh-cn` 与 `en` 双语词条（无 `ja` 语言包）。

---

## 3. 测试环境

| 项目 | 内容 |
| --- | --- |
| 前端版本/提交 | 待执行（部署包含 `REQ-2026-045` `FE-01`~`FE-05` 的 `Saber` 构建产物并登记实际提交号） |
| 后端版本/提交 | 待执行（部署包含 `REQ-2026-045` `BE-01`~`BE-06`、`000024` SQL 迁移、同步 `policies.json` 及 `Mail.Keyring` 的 `go-blade` 服务并登记实际提交号） |
| 测试地址 | 待准备（隔离联调环境访问地址，严禁写入本机私有地址或公网生产地址） |
| 浏览器 | 待执行（现代 Chromium/Firefox/Edge，配合 DevTools 开启 Console 与 Network 面板，并验证 `1440px` / `1024px` / `375px` 三视口） |
| 测试账号 | 仅记录代号、归属租户与最低权限（严禁记录密码、Token、SMTP 凭据、API Key 或 HMAC 密钥）：<br/>• `PLATFORM-ADMIN`（租户 `000000`）：`system:mail:view`、`system:mail:channel:edit`、`system:mail:template:edit`、`system:mail:test`、`system:mail:log:view`<br/>• `PLATFORM-ADMIN-B`（租户 `000000`，并发测试第二会话）：同 `PLATFORM-ADMIN`<br/>• `MAIL-VIEW-ONLY`（租户 `000000`）：仅 `system:mail:view`（无 edit/test/log 权限）<br/>• `MAIL-NO-PERM`（租户 `000000`）：不含任何 `system:mail:*` 权限<br/>• `TENANT-T-ADMIN`（非管理测试租户 `T`，非 `000000`）：`system:mail:view`、`system:mail:channel:edit`、`system:mail:template:edit`、`system:mail:test`、`system:mail:log:view`<br/>• `TEST-ENDUSER`（租户 `000000` 或 `T`）：用于验证登录/注册/改绑/找回密码验证码的隔离测试邮箱账号 |
| 测试数据 | • PostgreSQL 已迁移至 `000024_mail_center_and_templates.up.sql`，服务端已注入有效 `Mail.Keyring`（32 字节密钥环），联调环境准备好可收信的公网测试邮箱与可验证的公网测试 SMTP / Resend 账号（凭据由执行人安全提供，不落文档）。<br/>• 为验证 `TC-07`，准备一套无数据库活跃通道但已注入有效部署环境变量 `SMTP_*` 的隔离联调环境（或执行 `TC-07` 前先确认平台租户 `000000` 尚无启用通道）。<br/>• **唯一命名与清理规则**：所有测试通道名称、品牌名与模板自定义标记均使用前缀 `MAIL_TEST_`；验收结束后停用并逻辑删除测试通道、将修改过的模板执行「恢复系统默认」、还原测试租户发信策略与品牌外观（脱敏投递日志作为审计事实表保留，不物理删表）。 |

---

## 4. 测试用例

> 结果只能填写：`未执行`、`通过`、`失败`、`阻塞`或`不适用`。执行全部用例时须开启浏览器 DevTools（Console 与 Network 面板）同步核验页面状态、HTTP 状态码与 JSON 载荷。

### TC-01 菜单入口与 5 项精确权限三态访问控制（无权限 / 只读 / 完整权限）

- 优先级：P0
- 关联验收标准：`REQ-001`、`REQ-004`、`REQ-005`（§6 认证与访问边界）
- 模块与页面入口：「系统管理 → 邮件设置」（`/system/mail`）
- 依赖与执行方式：独立；手工（涉及多账号切换登录态）
- 前置条件：准备 `MAIL-NO-PERM`、`MAIL-VIEW-ONLY`、`PLATFORM-ADMIN` 三个账号；已执行迁移 `000024` 并同步网关 `policies.json`。
- 测试步骤：
  1. 以 `MAIL-NO-PERM` 登录管理后台，检查左侧「系统管理」菜单是否可见「邮件设置」，并直接访问 `/system/mail` 及直调 `GET /blade-system/mail/overview`。
  2. 切换 `MAIL-VIEW-ONLY` 登录访问 `/system/mail`，依次点击左侧导航「发信通道」「品牌外观」「邮件模板」「发送记录」，检查只读徽标、表单/按钮禁用态，并通过 DevTools/接口工具直接调用 `POST /blade-system/mail/channel/save`、`POST /blade-system/mail/template/save`、`POST /blade-system/mail/channel/diagnose`、`GET /blade-system/mail/logs/list`。
  3. 切换 `PLATFORM-ADMIN` 登录访问 `/system/mail`，确认 4 个导航分区与全部写/诊断/日志入口均正常可用，同时在顶栏切换中/英文核对侧边栏菜单与标签页标题显示「邮件设置 / Mail Settings」。
- 预期结果：
  1. `MAIL-NO-PERM` 看不到「邮件设置」菜单；直接访问 `/system/mail` 展示无权限提示页；直调 `GET /blade-system/mail/overview` 返回 `403`。
  2. `MAIL-VIEW-ONLY` 可查看「发信通道」「品牌外观」「邮件模板」只读视图，顶部展示「只读视图」标签且隐藏/禁用新增、保存、启停、删除、诊断试发按钮；「发送记录」分区展示无权限提示且不发列表请求；直调上述 4 个受限后端接口全部返回 `403`。
  3. `PLATFORM-ADMIN` 4 个分区正常加载，中英文菜单与标签页分别显示「邮件设置」与「Mail Settings」，Console 零报错。
- 证据要求：保存三类账号页面截图及 `403` Network 响应截图。
- 清理要求：纯读与越权拦截验证，无需数据清理。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-02 发信通道新增（SMTP 预设与 Resend API）、凭据只写不回显、留空保原值与 `48403` 并发冲突

- 优先级：P0
- 关联验收标准：`AC-001`
- 模块与页面入口：`/system/mail?section=channels`（`mail-channel-panel.vue`、`mail-channel-drawer.vue`）
- 依赖与执行方式：依赖 `PLATFORM-ADMIN` 与 `PLATFORM-ADMIN-B` 双会话；手工
- 前置条件：`PLATFORM-ADMIN` 已登录租户 `000000`；服务端 `Mail.Keyring` 就绪；备好有效 SMTP 测试账号与 Resend API Key（不在文档记录明文）。
- 测试步骤：
  1. 在「发信通道」点击「新增通道」，依次切换「Resend SMTP」「腾讯企业邮箱」「阿里云邮件推送」「Resend HTTP API」「自定义 SMTP」预设，核对主机/API 地址、端口与加密模式自动填充。
  2. 选择「Resend SMTP」预设，填写名称 `MAIL_TEST_SMTP_A`、测试发件人邮箱，先刻意留空密码点击保存；随后填入合法凭据保存成功。
  3. 再新增一条「Resend HTTP API」通道 `MAIL_TEST_RESEND_B` 并保存成功。
  4. 刷新页面，检查 Network `GET /blade-system/mail/channels/list` 响应体与浏览器存储中是否包含任何密码或 API Key 明文/密文；点击 `MAIL_TEST_SMTP_A` 的「编辑」，核对凭据输入框为空且展示「留空则保持当前已加密凭据不变」提示，仅修改备注为 `MAIL_TEST_NOTE_V2` 后留空密码提交。
  5. 并发冲突测试：`PLATFORM-ADMIN` 与 `PLATFORM-ADMIN-B` 同时打开 `MAIL_TEST_SMTP_A` 编辑抽屉（相同 `revision`）；先由 `PLATFORM-ADMIN-B` 修改备注并保存成功，再由 `PLATFORM-ADMIN` 修改显示名并保存；核对冲突提示与「重新加载最新配置」恢复流程。
- 预期结果：
  1. 各预设准确填充默认 Host/Port/SecurityMode（`SMTP` 仅可选 `STARTTLS` / `IMPLICIT_TLS`，无明文选项；`RESEND_API` 锁定 `HTTPS (443)`）。
  2. 新增时留空凭据被前端校验（或直调接口返回 `48405`）拦截；填入合法凭据后 `POST /blade-system/mail/channel/save` 返回 `200`，响应头包含 `Cache-Control: no-store`。
  3. 列表与保存响应均仅返回 `credentialConfigured: true` 与 `credentialVersion: "1"`，**严禁出现 `secret`、`password`、`ciphertext` 等凭据明文或密文**。
  4. 留空密码编辑备注保存成功后，`credentialVersion` 保持 `"1"` 不变且原加密凭据在后续诊断中仍可正常解密。
  5. 过期 `revision` 提交返回业务码 `48403`，页面弹出并发冲突警告并保留当前未提交输入；点击「重新加载最新配置」后拉取最新 `revision` 且解除锁定。
- 证据要求：保存 `GET /channels/list` 脱敏响应截图（确认无凭据字段）、留空密码编辑前后 `credentialVersion` 对比截图、以及 `48403` 并发冲突响应与重载恢复截图。
- 清理要求：保留 `MAIL_TEST_SMTP_A` 与 `MAIL_TEST_RESEND_B` 供 `TC-03`~`TC-05` 复用，验收结束后停用并逻辑删除。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-03 同租户排他单活启用/停用切换、禁删活跃通道（`48404`）与审计日志零凭据泄露

- 优先级：P0
- 关联验收标准：`AC-002`（及安全边界 `omit_audit_payload`）
- 模块与页面入口：`/system/mail?section=channels`、`/monitor/log/api`（或服务端操作审计日志）
- 依赖与执行方式：依赖 `TC-02` 创建的 `MAIL_TEST_SMTP_A` 与 `MAIL_TEST_RESEND_B`；手工
- 前置条件：租户 `000000` 存在未启用通道 `MAIL_TEST_SMTP_A` 与 `MAIL_TEST_RESEND_B`；以 `PLATFORM-ADMIN` 登录。
- 测试步骤：
  1. 点击 `MAIL_TEST_SMTP_A` 行操作「启用」并确认，观察通道列表状态标签与顶部「当前实际生效通道」摘要变化。
  2. 查看 `MAIL_TEST_SMTP_A` 行内「删除」按钮状态，并通过接口工具携带其 `id` 与最新 `revision` 直调 `POST /blade-system/mail/channel/delete`。
  3. 点击 `MAIL_TEST_RESEND_B` 行操作「启用」并确认，核对 `MAIL_TEST_SMTP_A` 与 `MAIL_TEST_RESEND_B` 的 `isActive` 状态切换。
  4. 点击 `MAIL_TEST_SMTP_A`（已变为未启用）的「删除」并确认；随后查看操作审计日志中对应 `POST /blade-system/mail/channel/save` 记录的请求载荷字段。
- 预期结果：
  1. 启用 `MAIL_TEST_SMTP_A` 后，仅该通道显示「活跃启用」`StatusTag`，生效摘要区切换为 `CUSTOM` 并展示该通道信息。
  2. 活跃通道行内「删除」按钮处于禁用态并带提示；直调删除接口被拒绝返回 `48404`（活跃启用中的邮件通道不允许直接删除），通道保持启用。
  3. 启用 `MAIL_TEST_RESEND_B` 后，事务内自动将 `MAIL_TEST_SMTP_A` 置为「未启用」，全租户严格仅有 `MAIL_TEST_RESEND_B` 为活跃状态。
  4. 非活跃通道 `MAIL_TEST_SMTP_A` 删除成功返回 `{ deleted: true }` 并从列表移除；操作审计日志中 `channel/save` 记录因 `omit_audit_payload: true` **不包含任何通道密码或 API Key 明文**。
- 证据要求：保存单活切换前后列表截图、`48404` 响应截图、及操作审计日志无凭据载荷截图。
- 清理要求：验收结束时停用并删除 `MAIL_TEST_RESEND_B`。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-04 SSRF 安全策略拦截（`48407`）与邮件头换行/控制字符注入拦截（`48411`）

- 优先级：P0
- 关联验收标准：`AC-003`、`EX-001`、`EX-004`
- 模块与页面入口：`/system/mail?section=channels`、`/system/mail?section=templates`
- 依赖与执行方式：独立（需在非 `dev` 或未开启 `AllowLocalDebugHost` 的联调环境执行）；手工
- 前置条件：`PLATFORM-ADMIN` 已登录；服务端 `Mail.AllowLocalDebugHost = false`。
- 测试步骤：
  1. 在「发信通道 → 新增通道」选择「自定义 SMTP」，依次尝试保存 `Host = 127.0.0.1`、`Host = 10.0.0.1`、`Host = 169.254.169.254`、`Host = [::1]`，以及选择 `RESEND_API` 填写 `https://169.254.169.254` 或解析到内网 IP 的测试域名。
  2. 在通道表单的「发件人显示名」「回复邮箱」或直调 `POST /blade-system/mail/channel/save`、`POST /blade-system/mail/template/save` 时，向 `fromName`、`replyTo`、`subject` 传入含 `\r\nBcc: evil@example.com` 或 `\x00` 控制字符的值。
- 预期结果：
  1. 所有回环、私网、云元数据 IP 及解析至内网 IP 的主机在校验与拨号阶段均被拦截，服务端返回错误码 `48407`（目标邮件地址被安全策略拦截），不落库且不发起内网 TCP 连接。
  2. 含 `\r`、`\n` 或控制字符的请求被前端表单拦截，直调后端返回错误码 `48411`（邮件头字段包含非法换行或控制字符），数据未发生变更。
- 证据要求：保存 `48407`（至少包含 `127.0.0.1` 与 `169.254.169.254`）与 `48411` 的 Network 响应截图及页面提示截图。
- 清理要求：本用例全部为拦截负向验证，无落库数据需清理。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-05 四段连通性诊断（仅测连接 / 发送测试邮件）、精准失败定位与每租户频控（`48412`）

- 优先级：P0
- 关联验收标准：`AC-004`、`EX-008`
- 模块与页面入口：`/system/mail?section=channels`（`mail-diagnostic-dialog.vue`）
- 依赖与执行方式：依赖至少 1 条配置正确的通道与 1 条故意配置错误密码/不可达主机的测试通道 `MAIL_TEST_BAD_AUTH`；手工
- 前置条件：`PLATFORM-ADMIN` 已登录；备好可接收测试邮件的收件邮箱 `TEST-ENDUSER`。
- 测试步骤：
  1. 对错误密码通道 `MAIL_TEST_BAD_AUTH` 点击「诊断试发」，选择「四段诊断并发送测试邮件」，填入 `TEST-ENDUSER` 点击「开始诊断」，检查弹窗四段步骤（`CREDENTIAL`、`NETWORK_TLS`、`AUTH`、`TEST_DELIVERY`）与 Network 响应体。
  2. 对配置正确的有效通道先选择「仅测试连接与认证（不发信）」执行诊断；随后切换「四段诊断并发送测试邮件」填入 `TEST-ENDUSER` 执行诊断，检查四段结果、服务商回执 ID、SPF/DKIM 提醒及收件箱实际收到的测试邮件。
  3. 1 分钟内连续多次点击「重新诊断」（发送测试邮件模式，超过租户每分钟默认上限 3 次），观察频控拦截行为。
- 预期结果：
  1. `MAIL_TEST_BAD_AUTH` 诊断返回 4 段明细：`CREDENTIAL` 与 `NETWORK_TLS` 为 `PASSED`，`AUTH` 为 `FAILED`（带规范化脱敏错误码如 `SMTP_535` / `HTTP_401` 与排查建议），`TEST_DELIVERY` 为 `SKIPPED`；响应与日志中**不包含任何明文密码/API Key**。
  2. 有效通道「仅测试连接」模式前三段 `PASSED`、`TEST_DELIVERY` 为 `SKIPPED`；「发送测试邮件」模式四段全部 `PASSED`，返回耗时与 `providerMessageId`，收件箱收到主题/正文正确的 `system.test_mail` 邮件，通道列表「最近诊断」状态同步刷新为通过。
  3. 超过每分钟频控后返回 `48412`（测试邮件发送过于频繁，请稍后再试），弹窗展示清晰提示且不向上游邮局发起额外请求。
- 证据要求：保存 `AUTH` 失败四段明细截图、四段全通过截图、收到测试邮件截图及 `48412` 频控响应截图。
- 清理要求：删除 `MAIL_TEST_BAD_AUTH` 测试通道；等待 1 分钟频控窗口自动重置。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-06 多租户两级策略继承（`INHERIT_PLATFORM`）、`CUSTOM` Fail-Closed（`48401`）与跨租户隔离

- 优先级：P0
- 关联验收标准：`AC-005`、`EX-006`
- 模块与页面入口：`/system/mail?section=channels`
- 依赖与执行方式：依赖平台租户 `000000` 已启用有效通道 `P`，且存在独立非管理测试租户 `T`（`TENANT-T-ADMIN`）；手工
- 前置条件：租户 `000000` 已启用有效通道 `P`；租户 `T` 尚未创建自定义通道。
- 测试步骤：
  1. 以 `PLATFORM-ADMIN`（租户 `000000`）进入「发信通道」，核对「继承平台默认（`INHERIT_PLATFORM`）」选项状态，并尝试通过接口直接提交 `channelMode: "INHERIT_PLATFORM"`。
  2. 切换 `TENANT-T-ADMIN`（租户 `T`）进入「发信通道」，检查默认策略、当前生效摘要与通道列表，并尝试通过接口携带租户 `000000` 的通道 `id` 调用 `activate`/`edit`/`delete`；点击「诊断生效通道」发送一封测试邮件至 `TEST-ENDUSER`。
  3. 在租户 `T` 将发信策略切换为「使用租户自定义（`CUSTOM`）」并保存（此时租户 `T` 尚无活跃自定义通道），核对顶部告警横幅，随后尝试执行诊断发信及登录页发码。
  4. 将租户 `T` 策略切为「停用本租户发信（`DISABLED`）」保存，核对生效摘要与 `/blade-auth/email/config` 返回；最后还原为 `INHERIT_PLATFORM`。
- 预期结果：
  1. 管理租户 `000000` 界面禁用 `INHERIT_PLATFORM` 选项并显示说明提示；直调接口提交 `INHERIT_PLATFORM` 被后端拒绝（`400`）。
  2. 租户 `T` 默认策略为 `INHERIT_PLATFORM`，生效摘要标注「平台默认通道（只读继承）」且**隐藏平台底层主机与账号明细**；跨租户操作 `000000` 通道 ID 返回 `48402`（通道不存在/无权访问）；使用继承通道执行测试发信成功送达。
  3. 租户 `T` 切换 `CUSTOM` 且无活跃通道时，界面显示「已选择自定义策略但未启用任何通道」告警，发信与诊断严格 Fail-Closed 返回 `48401`，**绝不静默回退至平台通道 `P` 或环境变量**。
  4. 切换 `DISABLED` 后生效来源为 `DISABLED`，`/blade-auth/email/config`（租户 `T`）返回 `enabled: false`。
- 证据要求：保存管理租户禁选 `INHERIT_PLATFORM` 截图、租户 `T` 继承只读隐藏明细截图、跨租户 `48402` 响应、以及 `CUSTOM` 无活跃通道 `48401` Fail-Closed 截图。
- 清理要求：将租户 `T` 发信策略恢复为 `INHERIT_PLATFORM`。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-07 存量部署环境变量兜底（`ENV_FALLBACK`）只读摘要与热切换接管

- 优先级：P0
- 关联验收标准：`AC-006`、`EX-007`
- 模块与页面入口：`/system/mail?section=channels`、登录页
- 依赖与执行方式：需在管理租户 `000000` 无活跃数据库通道但部署环境注入有效 `SMTP_*` 的隔离联调环境执行；手工
- 前置条件：租户 `000000` 在 `blade_mail_channel` 无活跃启用通道；服务端已注入有效部署环境变量 `SMTP_*`。
- 测试步骤：
  1. 以 `PLATFORM-ADMIN` 访问 `/system/mail?section=channels`，检查顶部状态徽标、环境变量兜底只读告警横幅与 `GET /blade-system/mail/overview` 响应体。
  2. 点击「诊断生效通道」向 `TEST-ENDUSER` 发送测试邮件，并触发一次登录验证码发送。
  3. 在不重启 `system` 与 `auth` 服务的情况下，于「发信通道」启用一条数据库通道，等待不超过 30 秒后再次刷新概览并触发发信。
- 预期结果：
  1. `GET /overview` 返回 `effectiveSource: "ENV_FALLBACK"`、`envFallbackConfigured: true`、`ready: true`、`effectiveSummary.readOnly: true` 且**不含 `SMTP_PASSWORD` 明文**；界面清晰展示「当前由部署环境变量（SMTP_*）兜底生效（只读）」横幅。
  2. `ENV_FALLBACK` 路径测试发信与认证发码均正常工作，发送记录中 `channelId = "0"` 并显示环境变量兜底标识。
  3. 启用数据库通道后无需重启任何服务，缓存即时失效，概览立即切换为 `effectiveSource: "CUSTOM"` 并由新通道接管后续投递。
- 证据要求：保存 `ENV_FALLBACK` 横幅与 `GET /overview` 响应截图、热切换后变为 `CUSTOM` 截图。
- 清理要求：按环境基准决定是否停用测试通道恢复初始态。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-08 品牌外观配置（含 `48410` 冲突）、`HTML + STRUCTURED` 模板编辑、多端预览与 MIME `multipart/alternative`

- 优先级：P0
- 关联验收标准：`AC-007`、`EX-005`
- 模块与页面入口：`/system/mail?section=brand`、`/system/mail?section=templates`
- 依赖与执行方式：依赖租户存在可用发信通道与双会话并发账号 `PLATFORM-ADMIN` / `PLATFORM-ADMIN-B`；手工
- 前置条件：以 `PLATFORM-ADMIN` 登录；存在可用发信通道。
- 测试步骤：
  1. 进入「品牌外观」，尝试填入 `http://` Logo URL 与非法色值 `#123` 验证拦截；修正为合法 `https://` Logo（确认缩略图加载）、品牌名 `MAIL_TEST_BRAND`、主题色 `#0F766E`、页脚说明与客服邮箱后点击「保存品牌配置」。
  2. 双会话并发验证：`PLATFORM-ADMIN` 与 `PLATFORM-ADMIN-B` 同开「品牌外观」，先由 `PLATFORM-ADMIN-B` 保存修改，再由 `PLATFORM-ADMIN` 提交旧版本，验证 `48410` 冲突告警与「重新加载最新配置」。
  3. 进入「邮件模板」，选择「密码重置验证码（`auth.reset_password_code`）」+「简体中文（`zh-CN`）」，确认格式为 `HTML`、编辑模式为「结构化表单（`STRUCTURED`）」；修改主题与主标题包含 `MAIL_TEST_RESET`，点击可用变量芯片插入 `{{code}}` 与 `{{expiresMinutes}}`。
  4. 在右侧「实时沙箱预览」切换「桌面端」「手机端（375px）」「纯文本」三视图核对品牌色 `#0F766E` 与最新文案，点击「保存模板」成功后通过「试发测试邮件」或真实找回密码流程发出一封邮件，查看收到邮件的原始源码（Show Original / MIME）。
- 预期结果：
  1. 非 `https://` URL 与非 `#RRGGBB` 色值被阻断；合法品牌配置保存成功，`revision` 递增，摘要区与右侧预览即时应用新品牌名与主题色。
  2. 过期 `revision` 保存品牌返回 `48410`，保留本地编辑内容并显示重载按钮；重载后拉取最新配置解除冲突。
  3. 变量芯片准确插入至聚焦输入框光标位置；右侧预览防抖调用 `POST /blade-system/mail/template/preview`，桌面端/手机端（375px）/纯文本三视图均准确呈现品牌主题色与示例验证码。
  4. 真实收到的邮件原始 MIME 结构为 `Content-Type: multipart/alternative`，同时包含 `text/plain` 降级正文与 600px 居中 Table 内联 CSS 的 `text/html` 正文，未出现排版错乱。
- 证据要求：保存品牌配置与 `48410` 冲突截图、三视图沙箱预览截图、以及真实邮件原始 MIME 源码片段（隐去个人收件邮箱与验证码）。
- 清理要求：测试完成后恢复品牌外观默认设置，并对修改过的 `auth.reset_password_code (zh-CN)` 执行「恢复系统默认」。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-09 `TEXT` 纯文本发信、变量白名单/必选变量强校验（`48409`）与「恢复系统默认」

- 优先级：P0
- 关联验收标准：`AC-008`、`EX-003`
- 模块与页面入口：`/system/mail?section=templates`
- 依赖与执行方式：依赖租户存在可用发信通道；手工
- 前置条件：`PLATFORM-ADMIN` 已登录。
- 测试步骤：
  1. 在「邮件模板」选择「登录验证码（`auth.login_code`）」+「简体中文（`zh-CN`）」，切换发送格式为「纯文本（`TEXT`）」。
  2. 从正文中删除 `{{code}}` 并插入未声明变量 `{{unknown}}`（及带空格占位符 `{{ code }}`），观察前端实时告警条与保存按钮状态；通过接口工具绕过前端直接向 `POST /blade-system/mail/template/save` 提交上述非法内容。
  3. 修正纯文本内容为 `MAIL_TEST_TEXT 您的登录验证码为 {{code}}，{{expiresMinutes}} 分钟内有效。`，点击「保存模板」并触发登录验证码发送，检查收到邮件的 `Content-Type` 与正文。
  4. 返回「邮件模板」，点击「恢复系统默认」并在确认弹窗点击确认，刷新页面核对状态标签与模板内容。
- 预期结果：
  1. 删除 `{{code}}` 或插入 `{{unknown}}` / `{{ code }}` 时，前端即时展示缺失必选变量警告与不支持变量错误并禁用「保存模板」按钮；直调接口被后端拒绝返回 `48409`（邮件模板格式或变量不合法），数据库未修改。
  2. 合法 `TEXT` 模板保存成功后标记为「已自定义」；真实发出的邮件仅包含 `Content-Type: text/plain`（无 HTML 片段），文案符合自定义纯文本。
  3. 点击「恢复系统默认」调用 `POST /blade-system/mail/template/reset` 成功后，状态标签恢复为「系统默认」，格式与正文还原为内置标准文案，刷新页面保持一致。
- 证据要求：保存前端变量拦截截图、`48409` Network 响应截图、纯文本邮件头截图及恢复系统默认后截图。
- 清理要求：步骤 4 已完成系统默认恢复，无需额外清理。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-10 `CUSTOM_HTML` 受控 HTML XSS 清洗与前端沙箱隔离验证

- 优先级：P0
- 关联验收标准：`AC-009`
- 模块与页面入口：`/system/mail?section=templates`（`mail-template-panel.vue`、`mail-template-preview.vue`）
- 依赖与执行方式：独立；手工
- 前置条件：`PLATFORM-ADMIN` 已登录。
- 测试步骤：
  1. 选择「系统诊断测试邮件（`system.test_mail`）」+「English（`en-US`）」，保持 `HTML` 格式并将编辑模式切换为「受控 HTML 源码（`CUSTOM_HTML`）」。
  2. 在 HTML 源码中输入包含合法排版标签与多种恶意载荷的内容：`<p>Hello {{brandName}}</p><script>window.__xss=1;alert(1)</script><img src="https://example.com/a.png" onerror="alert(2)"><a href="javascript:alert(3)">bad</a><a href="https://example.com">good</a><iframe src="https://evil.example"></iframe>`。
  3. 观察右侧预览响应 `POST /blade-system/mail/template/preview` 返回的 `htmlBody`、检查预览 `<iframe>` 的 `sandbox` 属性及浏览器 Console 是否触发弹窗或 `window.__xss`。
  4. 点击「保存模板」后执行一次测试发信，检查实际送达邮件的 HTML 源码；随后点击「恢复系统默认」。
- 预期结果：
  1. 服务端清洗与渲染后返回的 `htmlBody` 中，`<script>`、`<iframe>`、`onerror` 属性及 `javascript:` 协议链接被彻底剥离，安全段落 `<p>` 与 `https://` 链接完整保留，变量值经过 HTML 转义。
  2. 前端预览使用独立 `DOMPurify` 二次净化并渲染于无权限 `<iframe sandbox="" :srcdoc="...">` 中，浏览器无任何弹窗、`window.__xss` 为 `undefined`、Console 零脚本执行。
  3. 实际发出的邮件 HTML 同样彻底不含脚本与事件属性；恢复默认后清除自定义记录。
- 证据要求：保存 `POST /template/preview` 清洗后 `htmlBody` 响应截图、DOM 检查 `<iframe sandbox="">` 截图与恢复默认截图。
- 清理要求：步骤 4 已恢复 `system.test_mail (en-US)` 为系统默认。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-11 脱敏发送记录分页筛选、详情抽屉核验与数据库零验证码明文断言

- 优先级：P0
- 关联验收标准：`AC-010`
- 模块与页面入口：`/system/mail?section=logs`（`mail-delivery-log-panel.vue`）
- 依赖与执行方式：依赖 `TC-05`、`TC-08`、`TC-09` 已产生至少 1 条登录/重置验证码成功记录与 1 条失败诊断记录；手工
- 前置条件：`PLATFORM-ADMIN` 已登录；具备联调库只读查询权限用于零明文审计断言。
- 测试步骤：
  1. 进入「发送记录」分区，依次按「业务场景（`auth.login_code` / `system.test_mail`）」「发送状态（`已受理` / `发送失败`）」「脱敏收件人关键字」与「发送时间范围」组合筛选，并测试「重置」与分页切换。
  2. 分别点击成功记录与失败记录的「详情」按钮打开详情抽屉，核对全部字段（通道名、驱动、格式、语言、脱敏收件人、脱敏主题摘要、失败阶段、错误码、脱敏说明、服务商回执 ID、耗时、Trace ID、发送时间）及 Trace ID 一键复制。
  3. 记录步骤中收到的真实 6 位验证码（不写入测试文档），在联调 PostgreSQL 只读查询 `blade_mail_delivery_log` 检索是否存在该 6 位验证码明文、邮件 HTML/文本正文或明文收件人邮箱。
- 预期结果：
  1. 筛选、重置与分页均仅触发一次有效 `GET /blade-system/mail/logs/list` 请求，查询参数使用 camelCase，结果与服务端 `records` / `total` 一致。
  2. 列表与详情抽屉中收件人均呈 `a***e@example.com` 形式脱敏；失败记录准确展示 `errorStage`、`errorCode` 与脱敏 `errorMessage`；Trace ID 点击复制成功且不泄露任何凭据。
  3. 数据库 `blade_mail_delivery_log` 中**彻底检索不到任何 6 位验证码明文、明文收件人邮箱或邮件正文内容**，验证码类记录 `subject_preview` 仅保存脱敏场景摘要。
- 证据要求：保存发送记录列表与失败详情抽屉截图（脱敏状态），以及数据库只读查询命中数为 `0` 的记录说明（不含真实验证码）。
- 清理要求：纯读审计验证，不删除日志表记录。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-12 `Auth` 动态验证码收发、前端实时探测热生效与双语/三主题/三视口响应式回归

- 优先级：P0
- 关联验收标准：`AC-011`（及 `Saber/AGENTS.md §6/§8` 工程规范）
- 模块与页面入口：`/login`（登录、注册、找回密码）、`/user/info`（绑定邮箱）、`/system/mail`
- 依赖与执行方式：依赖 `services/auth` 已对接 `MailService` 且前端未设置 `VITE_EMAIL_LOGIN_ENABLED=false` 的标准构建；手工
- 前置条件：隔离测试租户初始处于「未配置/已停用」邮件状态；准备 `TEST-ENDUSER` 账号。
- 测试步骤：
  1. **初始未配置态探测**：在测试租户无可用通道（或设为 `DISABLED`）时打开 `/login`（登录、注册、找回密码）与 `/user/info`（邮箱绑定），检查 Network `GET /blade-auth/email/config` 响应与页面提示，确认未弹出异常错误 Toast。
  2. **后台启用后零重启/零重构热生效**：不重启 `auth`/`system`、不重新构建 `Saber`，在 `/system/mail` 为该租户启用有效通道；刷新 `/login` 与 `/user/info`，检查邮箱登录/注册/找回密码入口自动可用，并实际触发登录与找回密码验证码，验证邮件送达且采用后台当前品牌与模板样式。
  3. **显式构建屏蔽开关验证（可选专项构建）**：使用 `VITE_EMAIL_LOGIN_ENABLED=false` 构建包打开 `/login`，确认浏览器 Network 不再请求 `/blade-auth/email/config` 且邮箱入口保持关闭。
  4. **中英双语、三主题与三视口巡检**：在 `/system/mail` 全部 4 个分区及抽屉/弹窗中切换「简体中文 / English」，依次切换浅色、深色（`html.dark`）与自定义主色，并在 `1440px`、`1024px`、`375px` 视口检查布局、文字对比度、未保存修改离开拦截与主操作可达性。
- 预期结果：
  1. 初始未配置态 `/blade-auth/email/config` 返回 `enabled: false`（或发码返回 `48401`），前端全部入口展示平静的非错误状态提示，**零 `ElMessage.error` 报错弹窗**。
  2. 后台启用通道后刷新登录页立即可用，无需重启后端或重构建前端；收到的验证码邮件符合后台最新配置格式与模板，且验证码登录/重置密码闭环成功。
  3. `VITE_EMAIL_LOGIN_ENABLED=false` 构建下零探测请求且硬关闭前端入口。
  4. 中英文全部文案无缺失 Key、无原始占位符或未转义 `@`；浅色/深色/自定义主色对比度清晰；`1440px`/`1024px`/`375px` 视口下模板编辑与预览区自动折叠堆叠、无整体横向溢出、所有主操作按钮可达，Console 零报错。
- 证据要求：保存未配置态平静提示截图、后台启用后刷新即生效截图、以及深色模式 `375px` 视口 `/system/mail` 截图。
- 清理要求：恢复测试租户通道、策略与语言/主题为默认状态。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

---

## 5. 缺陷记录

| 缺陷编号 | 关联用例 | 严重级别 | 问题描述 | 状态 |
| --- | --- | --- | --- | --- |
| — | — | — | 暂未执行，待目标联调环境验收后登记 | — |

---

## 6. 测试汇总

| 指标 | 数量 |
| --- | ---: |
| 用例总数 | 12 |
| 通过 | 0 |
| 失败 | 0 |
| 阻塞 | 0 |
| 不适用 | 0 |
| 未执行 | 12 |

### 测试结论

- **结论**：待执行
- **未完成项**：全部 12 项目标联调环境端到端手工验收用例（`TC-01` ~ `TC-12`）尚未在真实联调环境执行。
- **遗留风险**：
  - 本需求依赖 PostgreSQL 执行至 `000024_mail_center_and_templates.up.sql`、`services/system` 注入有效 `Mail.Keyring`、`services/auth` 与 `services/gateway`（含同步后的 `openapi.yaml` 与 `policies.json`）及 `Saber` 按序发布；若任一环未同步或未配置密钥环，将导致写凭据返回 `48406` 或网关路由/权限策略不生效。
  - 部分公有云环境可能封禁出站 SMTP 25/465/587 端口，联调验收时建议同时覆盖 `RESEND_API`（HTTPS 443）路径并核实发件域名的 SPF / DKIM 解析配置。
- **说明**：双仓工程自动化门禁已随 Phase 1 全部开发工单通过——`go-blade`（`BE-01`~`BE-06`：`.\scripts\check-proto.ps1`、`.\scripts\check.ps1` 全仓 10 模块及 `scripts`/`migrateverify`/`policies.json`/`gen-gateway`/`openapi.yaml` 门禁通过；`mail_integration_test.go` 在 `-tags=integration` 下编译通过，因当前终端未导出 `BLADE_TEST_POSTGRES_DSN` 自动跳过，待具备实库 DSN 环境补跑 PG 18 + Redis 集成实测）与 `Saber`（`FE-01`~`FE-05`：`scripts/mail-settings.test.mjs` 7/7、`test:session` 57/57、`test:i18n` 8/8、`i18n-audit`、`style-audit`、`type-check` 与 `build` 全通过）。本测试文档中全部 12 项手工验收用例仍保持「未执行」，须在目标联调环境手工执行并补齐证据、无未关闭阻断/严重缺陷后，方可将结论更新为「通过」。

---

## 7. 验收标准覆盖矩阵

| 验收标准 | 对应功能需求 | 覆盖用例 | 覆盖状态 |
| --- | --- | --- | --- |
| `AC-001` | `REQ-001` 新增通道密文不回显、留空保原密文、旧 `revision` 返回 `48403` | `TC-02` | 已覆盖（待执行） |
| `AC-002` | `REQ-001` 同租户排他单活切换、活跃通道禁删（`48404`） | `TC-03` | 已覆盖（待执行） |
| `AC-003` | `REQ-002` SSRF 拦截回环/私网/云元数据返回 `48407` | `TC-04` | 已覆盖（待执行） |
| `AC-004` | `REQ-002` 四段连通性诊断精准定位失败阶段、零凭据泄露与试发频控 `48412` | `TC-05` | 已覆盖（待执行） |
| `AC-005` | `REQ-003` 两级策略继承（`INHERIT_PLATFORM`）、`CUSTOM` 无通道 Fail-Closed（`48401`）与跨租户隔离 | `TC-06` | 已覆盖（待执行） |
| `AC-006` | `REQ-003` 无库通道时平台只读兜底环境变量 `ENV_FALLBACK` 及热切换接管 | `TC-07` | 已覆盖（待执行） |
| `AC-007` | `REQ-004` 品牌外观与 `HTML + STRUCTURED` 模板渲染及真实 `multipart/alternative` MIME | `TC-08` | 已覆盖（待执行） |
| `AC-008` | `REQ-004` `TEXT` 纯文本发信、变量白名单/必选变量拦截（`48409`）与「恢复系统默认」 | `TC-09` | 已覆盖（待执行） |
| `AC-009` | `REQ-004` `CUSTOM_HTML` XSS 脚本/事件属性彻底剥离、变量转义与前端沙箱隔离 | `TC-10` | 已覆盖（待执行） |
| `AC-010` | `REQ-005` 脱敏发送记录分页检索、失败阶段展示与数据库零验证码明文断言 | `TC-11` | 已覆盖（待执行） |
| `AC-011` | `REQ-006` `Auth` 动态验证码发信与登录页实时探测热生效（无需重启/重构） | `TC-12` | 已覆盖（待执行） |
| 安全与规范扩展 | 5 项精确权限三态、`48411` 头注入拦截、`omit_audit_payload`、双语/三主题/三视口响应式 | `TC-01`、`TC-03`、`TC-04`、`TC-12` | 已覆盖（待执行） |

---

## 8. 变更记录

| 日期 | 版本 | 变更内容 | 修改人 |
| --- | --- | --- | --- |
| `2026-12-06` | `0.1` | 初稿：建立 `REQ-2026-045` 邮件服务配置中心与发送格式模板管理完整测试文档及 `AC-001`~`AC-011` 覆盖矩阵 | Antigravity |
