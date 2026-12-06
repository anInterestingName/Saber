# 邮件服务配置中心与发送格式模板管理详细设计文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 功能/模块 | `api/proto/mail/v1`、`pkg/mail`、`pkg/xerr`、`services/system`、`services/auth`、`services/gateway`、`Saber` 邮件设置中心 |
| 设计编号 | `DESIGN-REQ-2026-045` |
| 文档版本 | `0.2` |
| 关联需求 | [REQ-2026-045](../requirements/REQ-2026-045-mail-configuration-and-templates.md) |
| 关联数据库设计 | [DB-REQ-2026-045](../database/DB-REQ-2026-045-mail-configuration-and-templates.md) |
| 关联测试文档 | [TEST-REQ-2026-045](../test/TEST-REQ-2026-045-mail-configuration-and-templates.md) |
| 关联工单计划 | [工单总计划](../../../go-blade/.scratch/mail-configuration-and-templates/plan.md) · [工程规格](../../../go-blade/.scratch/mail-configuration-and-templates/spec.md) |
| 目标版本/迭代 | Phase 1（`BE-01`~`BE-06` & `FE-01`~`FE-05` 全部开发与双仓自动化门禁完成，待目标环境人工验收）；Phase 2（`P2-BE-01` & `P2-FE-01` 已规划） |
| 文档状态 | 开发中（Phase 1 已实现并与契约对齐，待目标环境人工验收） |
| 设计负责人 | Antigravity |
| 评审人 | 后端 / 前端 / 数据库 / 测试（待指定） |
| 最后更新日期 | `2026-12-06` |

---

## 2. 设计摘要与范围

### 2.1 设计摘要

本设计按照业界主流 Transactional Mail 平台架构，以「独立契约 + 共享底座 + 进程托管 + 安全双轨」落地邮件服务配置中心与发送格式模板管理：
1. **独立契约与共享核心（`api/proto/mail/v1/mail.proto` + `pkg/mail`）**：定义 `mail.v1.MailService`（对内提供 `MACHINE` 级发信与就绪探测，对外通过网关提供通道、诊断、品牌、模板与日志管理）；传输层抽象 `Provider` 接口（Phase 1 落地 `SMTP` 与 `RESEND_API`），并内聚 SSRF 防护拨号器、头部注入检查、结构化邮件 HTML 母版、白名单 HTML 清洗与 `multipart/alternative` MIME 组装。
2. **首期托管于 `services/system`**：在 `services/system` 注册 `MailServiceServer` 与契约鉴权拦截器，复用 `auth`、`desk`、`commerce`、`vpn`、`gateway` 已有 `System` 上游连接，零新增服务部署拓扑；使用专用 `MailKeyring` + `crypto.EncryptAAD` 保护通道密码与 API Key，并利用 Redis 短缓存（TTL ≤ 30s）与写后主动失效实现多副本配置同步。
3. **安全双轨与前端配置中心**：`services/auth` 保留有界内存 `MailQueue` 与失败撤码逻辑，通过 `MailService.SendMail(..., ephemeral=true)` 直发验证码，绝不将验证码明文落库；`Saber` 复用 `SettingsRail` 搭建 `/system/mail` 4 分区配置中心，并解除前端 `VITE_EMAIL_LOGIN_ENABLED` 对运行时探测的硬屏蔽。

### 2.2 关键技术决策

| 编号 | 决策 | 原因 | 影响 |
| --- | --- | --- | --- |
| `DEC-001` | 独立 `mail.v1` 契约 + 首期托管于 `services/system` | `auth`、`desk` 等全部服务已有 `System` RPC 连接，比放 `auth` 更易跨服务复用，比新建独立进程部署成本更低 | 未来业务量增长可零改调用方拆出独立 `services/mail` |
| `DEC-002` | `auth` 验证码走 `ephemeral = true` 内存直发，不写 MQ Outbox 或日志正文 | 防止数据库日志或 MQ 持久化队列暴露 6 位动态验证码，并保留 `Dispatcher` 阻塞隔离能力 | `blade_mail_delivery_log` 仅记录脱敏元数据 |
| `DEC-003` | 两级租户策略（`INHERIT_PLATFORM` / `CUSTOM` / `DISABLED`）+ `ENV_FALLBACK` | 既支持 SaaS 租户开箱即用与自定义隔离，又确保未配置数据库的存量部署无感平滑升级 | `CUSTOM` 未启用通道时严格 Fail-Closed，绝不静默回退 |
| `DEC-004` | Phase 1 同步落地 `SMTP` + `RESEND_API` 双驱动 | 公有云常见封禁 25/465/587 端口，`RESEND_API` 走 HTTPS 443 可作为可靠补充；且项目已在用 Resend | `Provider` 接口支持后续无缝扩展其他 HTTP 厂商 |
| `DEC-005` | 凭据使用 `MailKeyring` + `crypto.EncryptAAD` 加密存储，写接口不回显 | 复用经 `commerce` 支付配置验证成熟的密钥环与版本化 AAD 模式，阻断跨租户/跨通道密文置换 | 需要在 `system.yaml` / Nacos 配置 `Mail.Keyring` 或密钥环文件 |
| `DEC-006` | 强制 DNS 校验 + 自定义 `DialContext` 防 DNS Rebinding SSRF | 管理员可控 `Host`/`Endpoint`，必须阻断探测 `127.0.0.1`、私有内网与 `169.254.169.254` 云元数据 | 仅 `APP_ENV=dev` 且显式 `AllowLocalDebugHost=true` 允许连本地调试邮局 |
| `DEC-007` | 模板采用「品牌外观母版 + 结构化表单（默认）+ 受控 HTML（高级）」 | 避开普通富文本编辑器在 Outlook/QQ/Gmail 严重错版及 XSS 风险，同时输出 `multipart/alternative` 提升送达率 | 统一由 `pkg/mail` 渲染，前后端共享场景与变量契约 |
| `DEC-008` | 配置读取使用 Redis ≤30s 短缓存 + 写操作即时失效（不缓存明文凭据） | 兼顾登录发码高峰性能与多副本 30s 内收敛，同时最小化密钥在 Redis 中暴露风险 | 通道/策略/品牌/模板写接口成功提交后立即删除对应缓存键 |
| `DEC-009` | 数据表 `000024` 遵守零外键/零业务 CHECK/零触发器/零生成列 | 严格符合 `go-blade/AGENTS.md §3.5.5` 与 `VerifyPostgreSQLArchitectureRedlines` 反向红线门禁 | 全部业务校验与关联一致性由应用层事务保证 |
| `DEC-010` | `Saber` 登录探测默认以 `/blade-auth/email/config` 实时结果为准 | 当前 `VITE_EMAIL_LOGIN_ENABLED` 会导致后台刚启用邮箱通道但前端未重构建时依然隐藏入口 | 仅 `VITE_EMAIL_LOGIN_ENABLED === 'false'` 时保留强制关闭语义 |

### 2.3 改动范围

| 层级 | 改动内容 | 不涉及内容 |
| --- | --- | --- |
| 契约与错误码 | `api/proto/mail/v1/mail.proto`、`api/proto/registry.go`、`pkg/xerr/mail.go` / `errors.go` / `messages_en.go`、`api/openapi/openapi.yaml`、`deploy/rpc/policies.json` | `settings.proto`、`auth.proto` 核心登录消息结构 |
| 公共底座 (`pkg`) | 新增 `pkg/mail/`（驱动接口、SMTP/Resend 实现、SSRF 拨号器、预设清单、结构化母版、HTML 清洗与渲染校验器） | `pkg/settings`、`pkg/oss` |
| 微服务 (`services`) | `services/system`（MailKeyring、通道/策略/诊断/品牌/模板/日志实现与 RPC 挂载）、`services/auth`（动态接入 `MailService`）、`services/gateway`（契约路由挂载与严格 JSON 治理） | `services/commerce`、`services/vpn`、`services/ai`（Phase 1 不改 `services/desk`） |
| 数据库 | `deploy/sql/postgresql/migrations/000024_mail_center_and_templates.up.sql` | 存量历史迁移文件 `000001`~`000023` |
| 前端 (`Saber`) | `src/api/system/mail.ts`、`src/views/system/mail.vue` 及 `components/mail-*.vue`、`src/lang/locales/{zh-cn,en}/{system,route,errors}.ts`、`scripts/style-audit.config.mjs`、登录/找回密码能力探测 | 非系统管理业务模块与全局公共组件 |

---

## 3. 总体设计

### 3.1 架构图

~~~mermaid
flowchart LR
    subgraph Saber["Saber 前端 (/system/mail & 登录页)"]
        UI_MAIL["邮件设置中心<br/>channels / brand / templates / logs"]
        UI_AUTH["登录 / 注册 / 找回密码<br/>实时探测 /email/config"]
    end

    UI_MAIL -->|HTTPS JSON + RBAC| GW["Gateway"]
    UI_AUTH -->|Public HTTPS| GW

    GW -->|USER RPC| SYS_MAIL["System 服务 (MailService)"]
    GW -->|Auth HTTP/gRPC| AUTH["Auth 服务"]
    AUTH -->|"MailQueue 异步<br/>MACHINE RPC (ephemeral=true)"| SYS_MAIL

    SYS_MAIL --> ENGINE["pkg/mail 引擎<br/>(模板渲染 + SSRF 拨号 + SMTP/Resend)"]
    SYS_MAIL <-->|≤30s 元数据/模板缓存| REDIS[("Redis")]
    SYS_MAIL -->|加密凭据 / 模板 / 脱敏日志| PG[("PostgreSQL")]
    ENGINE -->|TLS / HTTPS 443| EXT["外部邮局 (SMTP / Resend API)"]
~~~

### 3.2 组件职责

| 组件 | 职责 | 输入 | 输出 |
| --- | --- | --- | --- |
| `pkg/mail` | 驱动抽象、服务商预设元数据、DNS+`DialContext` SSRF 防护、头部安全、结构化 HTML 母版、白名单 HTML 清洗与 MIME 组装 | `ChannelConfig`, `BrandProfile`, `Template`, `Variables` | `SendResult(MessageID, Latency)`、`RenderedMail(Subject, HTML, Text)` |
| `system/internal/mail` | `MailKeyring` 加解密、两级租户策略解析（含 `ENV_FALLBACK`）、通道/品牌/模板 CRUD 与乐观锁、四段诊断限频、脱敏日志写入与查询 | gRPC 请求（用户或机器主体） | 脱敏通道视图、诊断报告、预览结果、发送日志 |
| `auth/internal/mail` | 基于 `SystemService`/`MailService` 的有界异步验证码发信适配器（保留 `Dispatcher` 内存队列与失败撤销回调） | `Delivery(To, Code, Purpose, Failed)` | 投递受理或失败撤销 nonce |
| `gateway/handler` | 生成 `MailService` 声明式路由，配置测试发信独立限流组与敏感接口审计载荷脱敏/省略 | HTTP 请求 | 统一 `BladeResponse` JSON |
| `Saber/views/system/mail` | 4 分区设置中心、服务商预设填充、四段诊断反馈、双模式模板编辑与沙箱预览、发送记录查看 | 管理员交互 | 符合 `style-audit` 规范的管理端界面 |

### 3.3 新增依赖

不适用（Go 后端复用标准库 `net/smtp`、`crypto/tls`、`html/template`、`net/http` 与现有 `pkg/crypto`；前端复用 Element Plus、既有 `dompurify` 与公共组件 `SettingsRail`、`DetailDrawer`、`AppDialog`、`FieldValue` 等）。

---

## 4. 核心流程与并发设计

### 4.1 关键交互时序图

~~~mermaid
sequenceDiagram
    actor Admin as 管理员
    participant UI as Saber (/system/mail)
    participant GW as Gateway
    participant SYS as System (MailService)
    participant PG as PostgreSQL
    participant EXT as SMTP / Resend API

    Admin->>UI: 选择预设填写通道参数 -> 保存
    UI->>GW: POST /blade-system/mail/channel/save (JSON_STRICT)
    GW->>SYS: SaveMailChannel (USER, system:mail:channel:edit)
    SYS->>SYS: 校验参数/头部/SSRF -> Keyring.Seal(AAD)
    SYS->>PG: 事务写 blade_mail_channel + blade_mail_credential
    SYS-->>UI: 通道视图 (credential_configured=true, 无明文)

    Admin->>UI: 输入测试邮箱 -> 执行四段诊断
    UI->>GW: POST /blade-system/mail/channel/diagnose
    GW->>SYS: DiagnoseMailChannel (USER, system:mail:test)
    SYS->>SYS: 检查每租户试发频控 -> 解密凭据并 defer clear()
    SYS->>EXT: SSRF DialContext -> TLS -> AUTH -> 发送 system.test_mail
    EXT-->>SYS: 250 OK / message_id
    SYS->>PG: 更新 last_test_* + 追加 blade_mail_delivery_log
    SYS-->>UI: 四段诊断报告 (CREDENTIAL/NETWORK_TLS/AUTH/TEST_DELIVERY)
~~~

### 4.2 `Auth` 动态发码时序与安全隔离

1. 用户发起登录/注册/绑定/重置密码验证码请求 -> `Auth` 完成图形验证码、频控、账号检查与事务存码后，向 `MailQueue` 提交内存任务（仅内存携带 `code`，不入库 `Mail` 表）。
2. `MailQueue` worker 以 `MACHINE` 身份调用 `System` `MailService.SendMail(tenant_id, scene_code, locale, to, variables{"code": code, "expiresMinutes": "5"}, ephemeral=true)`。
3. `System` 解析该租户最终有效通道（`CUSTOM` -> 本租户活跃通道；`INHERIT_PLATFORM` -> 平台 `000000` 活跃通道或 `ENV_FALLBACK`；`DISABLED` -> 返回 `MailUnavailable`），加载品牌外观与模板并渲染投递。
4. 投递完成后，写入 `blade_mail_delivery_log` 时：`ephemeral = true` 强制使用场景固定安全标题摘要（不渲染敏感变量入主题日志）且不保存正文；投递失败则回调 `Auth` 清理对应 `nonce`。

### 4.3 并发与缓存控制

| 对象 | 并发控制 | 缓存策略 |
| --- | --- | --- |
| `blade_mail_channel` | 行锁 `FOR UPDATE` + `revision` 乐观锁；`ActivateMailChannel` 事务先停用同租户原活跃行再启用目标行 | 写/启停/删提交后立即 DEL `mail:resolved:<tenant>`（若为 `000000` 同时按版本键或模式失效平台继承缓存） |
| `blade_mail_brand_profile` | 同租户单行 `FOR UPDATE` + `revision` 乐观锁（首次保存传 `0`） | TTL 30s，保存后主动 DEL |
| `blade_mail_template` | `(tenant_id, scene_code, locale)` 唯一索引 + `revision` 乐观锁；`ResetMailTemplate` 软删/重置覆盖行 | TTL 30s，保存或重置后主动 DEL |

---

## 5. 后端契约与模块设计（`go-blade`）

### 5.1 `pkg/xerr/mail.go` 错误码定义

连续分配 `48401`–`48413`，同步补充 `errors.go` 的 gRPC 映射与 `messages_en.go` 英文文案：

| 常量名 | 错误码 | gRPC Status | 默认中文提示 |
| --- | :---: | --- | --- |
| `MailUnavailable` | `48401` | `FailedPrecondition` | 当前邮件服务未配置或已停用 |
| `MailChannelNotFound` | `48402` | `NotFound` | 邮件通道不存在 |
| `MailChannelConflict` | `48403` | `Aborted` | 邮件通道配置已被修改，请刷新后重试 |
| `MailChannelDeleteForbidden` | `48404` | `FailedPrecondition` | 活跃启用中的邮件通道不允许直接删除 |
| `MailCredentialRequired` | `48405` | `InvalidArgument` | 新增邮件通道必须提供认证凭据 |
| `MailKeyringUnavailable` | `48406` | `Unavailable` | 邮件凭据加密密钥环未就绪 |
| `MailSSRFBlocked` | `48407` | `InvalidArgument` | 目标邮件地址被安全策略拦截 |
| `MailTemplateNotFound` | `48408` | `NotFound` | 邮件模板场景不存在 |
| `MailTemplateInvalid` | `48409` | `InvalidArgument` | 邮件模板格式或变量不合法 |
| `MailTemplateConflict` | `48410` | `Aborted` | 邮件模板或品牌配置已被修改，请刷新后重试 |
| `MailHeaderInjection` | `48411` | `InvalidArgument` | 邮件头字段包含非法换行或控制字符 |
| `MailTestRateLimited` | `48412` | `ResourceExhausted` | 测试邮件发送过于频繁，请稍后再试 |
| `MailDeliveryFailed` | `48413` | `Unavailable` | 邮件投递失败，请检查通道诊断信息 |

### 5.2 `api/proto/mail/v1/mail.proto` 契约概要

服务级选项：`logical_service: "system"`、`gateway_exposed: true`、`backend_auth_mode: GATEWAY_DELEGATED`、`default_http_profile: { json_naming: CAMEL_CASE, no_store: true, tenant_mode: REQUIRED, error_profile: STANDARD }`。

| RPC 方法 | HTTP 路由 | 身份 / 权限 | 治理补充 |
| --- | --- | --- | --- |
| `GetMailOverview` | `GET /blade-system/mail/overview` | `USER` · `system:mail:view` | 返回租户策略、`effective_source`、只读安全摘要（含 `ENV_FALLBACK` 脱敏信息）、Keyring 就绪状态与支持预设清单 |
| `UpdateMailPolicy` | `POST /blade-system/mail/policy/save` | `USER` · `system:mail:channel:edit` | `JSON_STRICT` |
| `ListMailChannels` | `GET /blade-system/mail/channels/list` | `USER` · `system:mail:view` | 永不返回凭据密文或明文 |
| `SaveMailChannel` | `POST /blade-system/mail/channel/save` | `USER` · `system:mail:channel:edit` | `JSON_STRICT`、`omit_audit_payload: true`、`no_store: true` |
| `ActivateMailChannel` | `POST /blade-system/mail/channel/activate` | `USER` · `system:mail:channel:edit` | `JSON_STRICT` |
| `DeactivateMailChannel` | `POST /blade-system/mail/channel/deactivate` | `USER` · `system:mail:channel:edit` | `JSON_STRICT` |
| `DeleteMailChannel` | `POST /blade-system/mail/channel/delete` | `USER` · `system:mail:channel:edit` | `JSON_STRICT` |
| `DiagnoseMailChannel` | `POST /blade-system/mail/channel/diagnose` | `USER` · `system:mail:test` | `JSON_STRICT`、`idempotent_mode: BYPASS_REPLAY`、测试发信限流 |
| `GetMailBrandProfile` | `GET /blade-system/mail/brand/detail` | `USER` · `system:mail:view` | 返回品牌视觉字段与 `revision` |
| `SaveMailBrandProfile` | `POST /blade-system/mail/brand/save` | `USER` · `system:mail:channel:edit` | `JSON_STRICT` |
| `ListMailTemplates` | `GET /blade-system/mail/templates/list` | `USER` · `system:mail:view` | 返回 5 个场景 × `zh-CN`/`en-US`（合并系统默认与租户自定义，附变量白名单元数据） |
| `SaveMailTemplate` | `POST /blade-system/mail/template/save` | `USER` · `system:mail:template:edit` | `JSON_STRICT` |
| `PreviewMailTemplate` | `POST /blade-system/mail/template/preview` | `USER` · `system:mail:view` | `JSON_STRICT`、`idempotent_mode: BYPASS_REPLAY`、支持预览未保存草稿 |
| `ResetMailTemplate` | `POST /blade-system/mail/template/reset` | `USER` · `system:mail:template:edit` | `JSON_STRICT` |
| `ListMailDeliveryLogs` | `GET /blade-system/mail/logs/list` | `USER` · `system:mail:log:view` | 分页返回脱敏发送日志 |
| `SendMail` | 内部 gRPC（不暴露网关） | `MACHINE` · `callers: ["auth"]` | 携带 `tenant_id`、`scene_code`、`locale`、`to`、`variables`、`ephemeral` |
| `GetRuntimeStatus` | 内部 gRPC（不暴露网关） | `MACHINE` · `callers: ["auth"]` | 返回指定租户当前是否具备可用通道 |

### 5.3 `pkg/mail` 引擎与内置场景契约

- **内置场景目录与变量白名单**：

| `scene_code` | 场景名称 | 必选变量 | 可选变量 |
| --- | --- | --- | --- |
| `auth.login_code` | 登录验证码 | `code` | `expiresMinutes`, `brandName`, `email`, `supportEmail` |
| `auth.register_code` | 注册验证码 | `code` | `expiresMinutes`, `brandName`, `email`, `supportEmail` |
| `auth.bind_email_code` | 绑定/改绑邮箱验证码 | `code` | `expiresMinutes`, `brandName`, `email`, `supportEmail` |
| `auth.reset_password_code` | 密码重置验证码 | `code` | `expiresMinutes`, `brandName`, `email`, `supportEmail` |
| `system.test_mail` | 系统诊断测试邮件 | 无 | `brandName`, `channelName`, `sentAt`, `operatorName` |

- **模板校验与渲染管线**：
  1. 提取主题、结构化字段、`custom_html`、`custom_text` 中的所有 `{{var}}`，校验仅包含 `[a-zA-Z0-9_]+` 且全部属于场景白名单；校验必选变量全部至少出现在主题或正文之一中。
  2. 对所有模板渲染输入执行 HTML 转义（`html/template`）；当 `edit_mode = CUSTOM_HTML` 时额外经过白名单标签/属性清洗（允许 `table, tr, td, th, tbody, thead, p, div, span, strong, b, em, a[href(https/mailto)], img[src(https),alt,width,height], br, hr, h1..h4, ul, ol, li`，禁止脚本与事件属性）。
  3. `format = HTML` 时由 `multipart/alternative` 组装器生成 `text/plain` 降级正文 + `text/html`（内联 CSS 的 600px 响应式 Table 母版），保证移动端及各类客户端兼容。

### 5.4 `services/system` 与 `services/auth` 关键改造

1. **`services/system/internal/config/config.go`**：
   - 增加 `Mail` 配置块：`KeyringFile`、`Keyring *MailKeyringConfig`（内联 `Active` + `Keys`）、`AllowLocalDebugHost bool`、`EnvFallback`（兼容从环境变量读取平台只读兜底通道）。
   - `VerifyRuntimeConfig` / 启动校验：`prod` / `test` 环境禁止 `AllowLocalDebugHost = true`。
2. **`services/auth`**：
   - `svc.ServiceContext` 新增可选 `MailClient mailv1.MailServiceClient`（复用 `systemConn`）；保留现有本地 `SMTPSender` 构造兼容仅在 `SystemClient == nil` 的独立单测场景。
   - `auth/internal/mail` 新增 `SystemSender` 适配器，实现 `PurposeSender` 或新增 `SceneSender`，将 `login`/`register`/`bind`/`reset_password` 映射为对应 `scene_code` 并从上下文透传 `i18n` 语言与当前租户。

---

## 6. 前端详细设计（`Saber`）

### 6.1 页面结构与组件拆分

- **路由页**：`src/views/system/mail.vue`（`<page-container layout="content">`，无硬编码样式与裸 Dialog/Drawer，登记到 `scripts/style-audit.config.mjs`）。
- **子组件（`src/views/system/components/`）**：
  - `mail-channel-panel.vue`：租户策略栏（`INHERIT_PLATFORM` / `CUSTOM` / `DISABLED`）、当前生效渠道状态横幅（含 `ENV_FALLBACK` 提示）与通道卡片/列表。
  - `mail-channel-drawer.vue`：使用 `DetailDrawer` 承载，顶部提供主流服务商预设快捷切换（Resend SMTP / Resend API / QQ 企业邮 / 阿里企业邮 / 网易企业邮 / AWS SES / 自定义），密码/API Key 留空提示保留原值。
  - `mail-diagnostic-dialog.vue`：使用 `AppDialog`，支持「仅测试连接」与「发送测试邮件」，分步展示 4 段诊断结果与排查建议。
  - `mail-brand-panel.vue`：使用 `FormSection` + `DetailSection` 配置品牌名称、Logo URL（实时缩略图检查）、主色选择器、默认发件人显示名、页脚与客服信息。
  - `mail-template-panel.vue` + `mail-template-preview.vue`：左侧「场景 × 语言」列表 + 编辑器（发送格式切换 `HTML` / `TEXT`、编辑模式切换 `结构化` / `自定义 HTML`、可点击插入的变量标签栏、恢复默认按钮）；右侧「桌面 / 手机 / 纯文本」沙箱预览区（`DOMPurify` 净化后渲染）及「带示例变量试发」快捷入口。
  - `mail-delivery-log-panel.vue`：使用 `SearchPanel` + `ListPanel` + `ListPagination` + `DetailDrawer` 展示脱敏投递记录与错误阶段排查提示。

### 6.2 登录能力探测调整

- 在 `src/api/email.ts` 及登录/找回密码组件中，将原 `emailLoginEnabled && remoteEnabled` 的强门控调整为：
  - 若 `import.meta.env.VITE_EMAIL_LOGIN_ENABLED === 'false'`，显式禁用；
  - 否则以 `/blade-auth/email/config` 实时返回的 `enabled` 为准，确保管理员在后台开启通道后前端立即可用。

---

## 7. 安全、实现交付核对与测试策略

1. **安全检查项与实际落地产物**：
   - **`pkg/mail`（`BE-02`）**：SSRF 双阶段拦截（回环、RFC1918/ULA、链路本地 `169.254.0.0/16`、`fe80::/10`、CGNAT `100.64.0.0/10`、多播及 DNS Rebinding 拨号防护）、邮件头 `\r`/`\n`/`\x00` 注入拦截、600px 居中 Table 母版与 HTML5 白名单清洗（复用已有 `golang.org/x/net/html` 依赖并升为直接依赖）、变量白名单与必选变量强校验、`multipart/alternative` 与 `text/plain` 组装。
   - **`services/system`（`BE-03`/`BE-04`）**：`MailKeyring` + `crypto.EncryptAAD` 凭据加解密与内存擦除、两级租户策略解析（`INHERIT_PLATFORM`/`CUSTOM`/`DISABLED` + `ENV_FALLBACK` + 非管理租户平台主机/账号信息脱敏）、Redis ≤30s 缓存与写后失效、四段诊断与每租户每分钟频控（Redis Lua + 内存回退）、全部 17 个 `MailService` RPC 与 `NewSystemContractAuthInterceptor` 挂载。
   - **`services/auth`（`BE-05`）**：`SystemSender`（严格 `ephemeral=true`、剥离用户态 `BladeClaims`、按机器 JWT `blade.rpc.system.mail-dispatch` 调用 `SendMail` / `GetRuntimeStatus`）、保留 64 容量/2 Worker 有界内存 `MailQueue` 与失败撤码回调、动态 `GetEmailLoginConfig`（同时守住 `EMAIL_HMAC_SECRET >= 32` 字节前置约束）。
   - **`services/gateway` 与契约产物（`BE-06`）**：生成 `services/gateway/internal/handler/mail_contract_gen.go`（15 条管理端 HTTP 路由，内部 `SendMail`/`GetRuntimeStatus` 零暴露）、在 `routes.go` 注册 `password`/`api_key`/`apiKey`/`secret` 至 `auditlog.RegisterSensitiveKeys` 与 `auditlog.WithSensitiveKeys`、`DiagnoseMailChannel` 绑定 `"mail-diagnose"` 限流组与 `BYPASS_REPLAY`、同步 `deploy/rpc/policies.json`（29 条规则）与 `api/openapi/openapi.yaml`（658223 字节）、在 `scripts/internal/migrateverify/verify.go` 登记 5 张 `blade_mail_*` 表。
   - **`Saber` 前端（`FE-01`~`FE-05`）**：交付 `src/api/system/mail.ts`（15 个强类型接口，诊断默认 35s 超时）、`src/views/system/mailPresets.ts`（与 `pkg/mail` 严格一致的变量与格式校验）、`/system/mail` 壳层及 7 个子组件（独立 `DOMPurify(window)` + `<iframe sandbox="">` 沙箱预览）、登录/注册/找回密码动态能力探测与 `scripts/mail-settings.test.mjs`。
2. **全仓门禁验证结果**：
   - **`go-blade`**：`.\scripts\check-proto.ps1` 退出码 `0`；`.\scripts\check.ps1` 退出码 `0`（`gofmt`、`scripts`/`migrateverify`、`policies.json` 29 规则、`gen-gateway -check`、`openapi.yaml` 658223 字节及全部 10 模块 `go vet` / `go test` 全通过）；`go test -tags=integration -run TestIntegration_MailCenterPostgreSQLAndMultiReplicaCache ./services/system/internal/server/...` 编译通过并在未导出 `BLADE_TEST_POSTGRES_DSN` 时自动跳过（待配置实库 DSN 后执行真实 PG 18 + 多副本 Redis 实测）。
   - **`Saber`**：`node --test scripts/mail-settings.test.mjs`（7/7）、`pnpm run test:session`（57/57）、`pnpm run test:i18n`（8/8）、`pnpm run type-check`、`pnpm run style-audit`、`pnpm run i18n-audit`（4930 词条 / 311 源码文件）、`pnpm run build` 全部退出码 `0`。
   - **人工业务验收**：已建立 [TEST-REQ-2026-045](../test/TEST-REQ-2026-045-mail-configuration-and-templates.md)（12 项端到端手工用例 `TC-01`–`TC-12`，覆盖 `AC-001`–`AC-011`，当前状态 `待执行`）。

---

## 8. 变更记录

| 日期 | 版本 | 变更内容 | 原因 | 修改人 |
| --- | --- | --- | --- | --- |
| `2026-12-06` | `0.1` | 初稿：完成 `REQ-2026-045` 架构、契约、加密、SSRF 与前后端详细设计 | 支撑工单拆分与评审 | Antigravity |
| `2026-12-06` | `0.2` | 对齐 Phase 1 全端落地产物（17 RPC、网关 `mail-diagnose` 限流/审计脱敏、`policies.json` 29 规则、`openapi.yaml`、Saber 组件与单测），关联 `TEST-REQ-2026-045` 并记录双仓门禁结果 | Phase 1 开发与自动化验证收口 | Antigravity |
