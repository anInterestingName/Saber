# 邮件服务配置中心与发送格式模板管理需求文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 需求名称 | 邮件服务配置中心与发送格式模板管理 |
| 需求编号 | `REQ-2026-045` |
| 文档版本 | `0.2` |
| 所属模块 | System、Auth、Gateway、Desk(P2)、Saber |
| 目标版本/迭代 | Phase 1（`BE-01`~`BE-06` 与 `FE-01`~`FE-05` 全部开发与双仓自动化门禁完成，待目标环境人工验收）；Phase 2（Desk 通知邮件与扩展驱动，`P2-BE-01`/`P2-FE-01` 已规划） |
| 文档状态 | 开发中（Phase 1 开发与双仓自动化门禁完成，待目标环境人工验收） |
| 产品负责人 | 待指定 |
| 技术负责人 | Antigravity |
| 创建日期 | `2026-12-06` |
| 最后更新日期 | `2026-12-06` |
| 关联事项 | [需求索引](../requirements-index.md) · [数据库设计](../database/DB-REQ-2026-045-mail-configuration-and-templates.md) · [详细设计](../design/DESIGN-REQ-2026-045-mail-configuration-and-templates.md) · [测试文档](../test/TEST-REQ-2026-045-mail-configuration-and-templates.md) · [工单总计划](../../../go-blade/.scratch/mail-configuration-and-templates/plan.md) · [工程规格](../../../go-blade/.scratch/mail-configuration-and-templates/spec.md) |

---

## 2. 摘要与目标

### 2.1 摘要

当前系统的邮件发送能力私有耦合在 `services/auth` 进程内部，SMTP 连接参数仅能通过环境变量或部署 YAML 静态注入，修改配置必须重启服务，管理端界面完全不可见；同时邮件内容与格式固定为硬编码纯文本（`text/plain`）和 2 套粗粒度文案，不支持发件人显示名、品牌外观、HTML 富文本、`multipart/alternative` 多格式切换及多场景模板定制。本需求规划建设平台级「邮件服务配置中心与发送格式模板管理」，在保持认证验证码安全边界、存量环境变量平滑兼容以及多租户两级继承的前提下，提供可视化的发信通道管理、四段连通性诊断与测试发信、品牌外观配置、结构化/HTML 双模式模板编辑与实时预览，以及脱敏发送记录查询能力。

### 2.2 需求目标

1. **发信通道可视化配置与热生效**：管理员可在「系统管理 → 邮件设置」配置与切换 SMTP（内置主流服务商 presets）及 Resend HTTP API 通道，支持四段连通性诊断与测试发信，保存或启用后多副本 30 秒内热生效，无需重启 `system` 或 `auth`。
2. **多租户两级继承与零破坏兼容**：支持租户选择「继承平台默认（`INHERIT_PLATFORM`）」「使用租户自定义（`CUSTOM`）」或「停用本租户发信（`DISABLED`）」；平台默认未入库时自动以只读形式兜底兼容现有部署环境变量 `SMTP_*`，不中断现网认证流程。
3. **邮件发送格式与模板结构化管理**：解耦「品牌外观母版」与「业务场景模板 × 语言（`zh-CN` / `en-US`）」，支持 `HTML`（自动附带 `text/plain` 组成 `multipart/alternative`）与 `TEXT` 两种格式，提供默认结构化表单与受控 HTML 源码两种编辑模式、变量白名单强校验、沙箱实时预览及一键恢复系统默认。
4. **安全可观测与业务解耦**：所有凭据只写不回显且加密落库；提供脱敏发信记录用于故障排查，同时严格守住验证码明文与敏感正文不落库、防 SSRF 内网探测、防邮件头注入与 `EMAIL_HMAC_SECRET` 不暴露到界面等安全红线。

### 2.3 非目标

- **不开放 `EMAIL_HMAC_SECRET` 到界面或数据库**：验证码与流程摘要签名密钥继续仅由服务端部署环境变量注入，绝不进入管理后台或配置中心界面。
- **不直接引入通用营销富文本编辑器（如 WangEditor）或批量群发营销邮件**：邮件客户端对现代 CSS 支持受限，模板默认采用结构化字段 + 后端兼容 Table/Inline CSS 母版；本期不提供营销群发任务与收件人名单导入。
- **不在数据库存储验证码明文或敏感正文**：`auth` 验证码类邮件走内存直发通道（`ephemeral = true`），发送日志仅记录场景、脱敏收件人、主题摘要、格式、状态、错误信息与 `TraceID`。
- **Phase 1 不包含 `Desk` 业务通知邮件出站与额外 HTTP 厂商**：`Desk` 个人定向收件箱（`blade_desk_inbox`）的邮件通道打通与阿里云 DirectMail / AWS SES HTTP 驱动列入 Phase 2 工单规划。

---

## 3. 用户故事与范围

### 3.1 用户故事

| 故事编号 | 优先级 | 用户故事 | 典型场景 | 依赖 |
| --- | --- | --- | --- | --- |
| `US-001` | Must | 作为平台或租户管理员，我希望在管理后台查看和配置邮件发信通道（支持 SMTP 预设与 Resend API），并在启用前执行连接诊断与测试发信，以确保发信参数正确可用而无需修改服务器环境变量。 | 管理员进入 `/system/mail`，选择「QQ 企业邮箱」或「Resend API」预设，填写账号凭据与发件人信息后点击「诊断与试发」，确认收件箱收到测试邮件后启用通道。 | 无 |
| `US-002` | Must | 作为多租户平台运营，我希望租户默认直接继承平台配置好的默认发信通道，也允许特定租户开启自定义通道或单独停用发信，同时兼容未入库的存量环境变量部署。 | 平台管理租户 `000000` 配置好默认通道后，新租户无需重复配置即可发送登录/注册验证码；某租户开启「使用自定义」后，若未配置活跃通道则明确报错且不静默回退。 | `US-001` |
| `US-003` | Must | 作为品牌或产品运营，我希望统一配置邮件的品牌名称、Logo、主题色、发件人显示名和页脚版权，使所有业务邮件保持一致的品牌视觉，而不需要逐个模板修改样式。 | 运营在「品牌外观」页签设置品牌名、主题色 `#1677FF` 与页脚联系邮箱后，所有结构化 HTML 模板即时应用新视觉外观。 | `US-001` |
| `US-004` | Must | 作为系统管理员，我希望按业务场景（登录、注册、绑定/改绑、重置密码、测试邮件）和中英文语言分别配置邮件格式（HTML / 纯文本）、主题与正文内容，并在保存前实时预览效果与校验变量。 | 管理员编辑「密码重置验证码（中文）」模板，修改标题与提示语并插入 `{{code}}` 和 `{{expiresMinutes}}`，在右侧切换桌面/手机/纯文本视图预览无误后保存。 | `US-003` |
| `US-005` | Must | 作为排查问题的运维人员，我希望在界面查看脱敏后的邮件发送记录（状态、耗时、通道、SMTP/API 阶段错误与 TraceID），以便快速定位“用户收不到验证码”是通道故障、频控还是收件方拒收。 | 管理员在「发送记录」页签按场景和状态筛选近 7 天记录，看到 `a***e@example.com` 失败原因 `SMTP 535 认证失败`，无需登录服务器查日志即可修复密码。 | `US-001` |
| `US-006` | Should | 作为日常登录与自助用户，我希望登录、注册、改绑和找回密码流程自动使用后台最新保存的通道与模板格式，且开启通道后无需重新构建前端即可看到邮箱能力入口。 | 后台开启有效邮件通道后，登录页探测 `/blade-auth/email/config` 自动识别服务就绪，发出的验证码邮件呈现新配置的品牌样式与文案。 | `US-001`, `US-004` |

### 3.2 范围内

#### Phase 1（核心闭环）

1. **统一邮件契约与底座（`api/proto/mail/v1/mail.proto` + `pkg/mail`）**：
   - 定义独立 `mail.v1.MailService` 契约，首期托管在 `services/system`，复用全站 `System` gRPC 连接。
   - 沉淀 `pkg/mail` 插件化传输与模板引擎：支持 `SMTP`（STARTTLS / 隐式 TLS + 服务商预设元信息）与 `RESEND_API`（HTTPS 443），内建 DNS + `DialContext` 防 DNS 重绑定 SSRF 防护、头部 `\r\n` 注入拦截、结构化邮件 HTML 母版、受控 HTML 白名单清洗、`multipart/alternative` 组装与变量契约校验。
2. **数据持久化与迁移（`000024_mail_center_and_templates.up.sql`）**：
   - 新建 `blade_mail_channel`、`blade_mail_credential`、`blade_mail_brand_profile`、`blade_mail_template`、`blade_mail_delivery_log` 5 张表，严格遵守零外键/零业务 CHECK/零触发器/零生成列规范，并插入「系统管理 → 邮件设置」菜单与 5 个精确权限动作及超级管理员初始授权。
3. **发信通道、诊断与两级租户策略（`services/system`）**：
   - 通道 CRUD、版本乐观锁、排他启用/停用、凭据 AAD 加密落库与脱敏、四段连通性诊断与限频试发、租户策略切换（`INHERIT_PLATFORM` / `CUSTOM` / `DISABLED`）及只读 `ENV_FALLBACK` 摘要回显。
4. **品牌外观、模板管理与脱敏发送记录（`services/system`）**：
   - 品牌外观读写与默认兜底；5 个内置场景 × `zh-CN`/`en-US` 默认模板管理、强变量校验、沙箱预览渲染与「恢复系统默认」；脱敏发送记录查询与只读详情。
5. **认证发信动态化（`services/auth`）**：
   - `auth` 通过 `System` 连接调用 `MailService.SendMail`（`MACHINE` 身份、`ephemeral = true`）发送登录、注册、绑定/改绑与重置密码验证码；保留有界异步内存队列与失败撤销机制；支持从配置中心动态解析有效开关与通道就绪态。
6. **网关桥接与 Saber 配置中心（`services/gateway` + `Saber`）**：
   - 声明式契约生成路由、OpenAPI 与 RPC 权限策略；新增 `/system/mail` 页面（`SettingsRail` 4 分区：发信通道、品牌外观、邮件模板、发送记录）；优化前端登录能力探测，不再因未重新构建而屏蔽运行时已开启的邮件登录/找回入口。

#### Phase 2（扩展与业务通知打通，已规划工单）

1. `P2-BE-01`：`services/desk` 对接 `MailService`，消费 `blade_desk_notification_preference.email_enabled` 与 `InboxChannelMaskEmail`，通过 MQ Outbox 异步发送退款审核与结果等工作台邮件并注册对应场景模板。
2. `P2-FE-01`：个人消息订阅偏好开启邮件通道开关 UI，以及阿里云 DirectMail / AWS SES HTTP API 扩展驱动配置表单。

### 3.3 范围外

| 事项 | 原因 | 后续安排 |
| --- | --- | --- |
| 界面编辑 `EMAIL_HMAC_SECRET` | 属于服务端密码学摘要根密钥，暴露到后台会扩大密钥泄露面 | 永久保留在部署环境变量/Secret |
| 邮件群发、定时营销任务与收件人导入 | 本期定位为系统级事务性邮件（Transactional Mail）基础设施 | 如需营销触达能力另行立项 |
| 退信 Webhook（Bounce / Complaint）回调接收 | 需公网回调域名验签与多厂商格式适配 | Phase 2 之后按需评估 |
| 附件发送（如导出报表 PDF 邮件投递） | 当前认证与通知场景均为纯文本/HTML 正文 | 在 `pkg/mail` 预留扩展点，暂不开放配置 |

### 3.4 工单规划索引

详细工单定义见 [工单总计划](../../../go-blade/.scratch/mail-configuration-and-templates/plan.md) 与 [工程规格](../../../go-blade/.scratch/mail-configuration-and-templates/spec.md)：
- **Phase 1 后端工单（6 个）**：`BE-01`（迁移 `000024`、`pkg/xerr` 码段与 `mail.proto` 契约冻结）、`BE-02`（`pkg/mail` 双驱动、SSRF 护栏、结构化母版与模板渲染校验器）、`BE-03`（`system` 通道管理、Keyring AAD 加密、两级解析与四段诊断）、`BE-04`（`system` 品牌外观、模板 CRUD/恢复默认、发送日志与 `SendMail` RPC）、`BE-05`（`auth` 动态接入 `MailService` 投递验证码与就绪态联动）、`BE-06`（`gateway` 路由/OpenAPI/RPC 同步、PG 集成与全仓门禁）。
- **Phase 1 前端工单（5 个）**：`FE-01`（TS 类型、API、服务商预设与双语词条）、`FE-02`（`/system/mail` 壳层、发信通道列表/抽屉与诊断试发弹窗）、`FE-03`（品牌外观表单、场景模板双模式编辑器与多端沙箱预览）、`FE-04`（脱敏发送记录查询抽屉与登录/找回邮箱探测兼容）、`FE-05`（前端单测、全端审计构建、测试文档编写与状态同步）。
- **Phase 2 规划工单（2 个）**：`P2-BE-01`（`Desk` 定向通知邮件通道与 MQ Outbox 投递）、`P2-FE-01`（订阅偏好邮件开关 UI 与扩展 HTTP 驱动预设）。

---

## 4. 业务流程

### 4.1 流程说明

#### 流程 A：管理员配置发信通道、诊断试发并启用

- **前置条件**：管理员已登录且具备 `system:mail:view`、`system:mail:channel:edit`（试发需 `system:mail:test`）。
- **触发入口**：访问「系统管理 → 邮件设置（`/system/mail`）」的「发信通道」分区。
- **最终结果**：通道配置与加密凭据安全落库，经过连通性验证后在当前租户生效，多副本共享缓存同步失效。

1. 进入页面，前端加载当前租户发信策略（`INHERIT_PLATFORM` / `CUSTOM` / `DISABLED`）、通道列表及只读生效来源摘要（如 `ENV_FALLBACK` 或平台继承通道）。
2. 管理员点击「新增通道」，选择服务商预设（如 Resend SMTP / QQ 企业邮 / Resend API），填写通道名称、服务器/端点、加密模式、发件人地址与显示名、账号与密钥。
3. 提交保存后，后端校验证书加密模式、邮件头安全与非内网地址，使用专用密钥环和版本化 AAD 加密保存凭据，列表仅返回 `credential_configured = true`（不回传明文）。
4. 管理员点击「测试诊断」，输入测试收件地址并触发 `DiagnoseChannel`，后端依次校验凭据解密、SSRF 阻断后的 TCP/TLS 握手、认证，并发送 `system.test_mail` 测试邮件。
5. 确认收到测试邮件后，管理员点击「启用」，后端在事务内排他切换当前租户活跃通道并刷新缓存；若本租户原为 `INHERIT_PLATFORM`，前端提示是否同步切为 `CUSTOM`。

#### 流程 B：自定义邮件格式/模板并动态发信

- **前置条件**：管理员具备 `system:mail:template:edit`；业务微服务（如 `auth`）通过机器 JWT 调用 `MailService.SendMail`。
- **触发入口**：后台「品牌外观 / 邮件模板」编辑保存；或用户触发登录/注册/绑定/重置密码发码。
- **最终结果**：系统按租户策略、场景码与请求语言动态解析通道、品牌与模板，组装合规邮件安全发出并记录脱敏投递元数据。

### 4.2 业务流程图

~~~mermaid
flowchart TD
    A(["管理员打开 系统管理 -> 邮件设置"]) --> B["加载租户策略、通道列表与生效摘要"]
    B --> C["新增/编辑通道 (SMTP 预设或 Resend API)"]
    C --> D{"参数与 SSRF/头部安全校验?"}
    D -- "非法" --> E["返回 400/48407/48411，保留表单输入"]
    D -- "通过" --> F["Keyring + AAD 加密凭据落库，不回传明文"]
    F --> G["执行四段诊断 + 测试发信"]
    G --> H{"四段诊断全部通过?"}
    H -- "失败" --> I["展示失败阶段与脱敏错误码，通道保持未启用"]
    H -- "通过" --> J["排他启用通道 -> 失效共享缓存 -> 即时生效"]

    K(["Auth 发起验证码发送"]) --> L["MailQueue 异步调用 System MailService.SendMail<br/>(MACHINE + ephemeral=true)"]
    L --> M["解析租户生效通道 (CUSTOM / INHERIT / ENV_FALLBACK)"]
    M --> N{"通道可用?"}
    N -- "DISABLED 或未配置" --> O["返回 MailUnavailable，Auth 撤销验证码 nonce"]
    N -- "可用" --> P["读取品牌外观 + 场景模板 (按语言回退系统默认)"]
    P --> Q["渲染 HTML(multipart/alternative) 或 TEXT"]
    Q --> R["SSRF 校验建连投递 -> 写入脱敏 DeliveryLog<br/>(不含验证码明文/正文)"]
~~~

### 4.3 异常与替代流程

| 编号 | 触发条件 | 系统行为 | 用户/管理员提示 | 数据是否改变 |
| --- | --- | --- | --- | :---: |
| `EX-001` | 管理员在 `Host` 或 `Endpoint` 填写内网 IP（如 `127.0.0.1`、`10.x`、`169.254.169.254`）或 DNS 解析到内网地址 | 校验阶段与底层 `DialContext` 双重拦截并返回 `48407`（仅 `dev` 显式调试开关可放行本机） | 提示「目标邮件地址被安全策略拦截，仅允许公网合法邮件服务」 | 否 |
| `EX-002` | 管理员编辑通道时密码/API Key 留空或传掩码 `"******"` | 保留该通道已存储的当前最新版本密文，不覆盖、不递增凭据版本号或仅更新非敏感字段 | 保存成功，凭据版本维持不变；新建时留空则返回 `48405` | 仅非凭据字段 |
| `EX-003` | 模板正文或主题包含未授权变量（如 `{{password}}`）或删除必选变量（如 `{{code}}`） | 服务端拒绝保存并返回 `48409`，前端表单保持用户输入与高亮错误明细 | 明确提示缺失的必选变量或不支持的变量名称 | 否 |
| `EX-004` | 主题、发件人显示名或 Reply-To 含 `\r`、`\n` 等控制字符 | 拒绝请求并返回 `48411`（`MailHeaderInjection`） | 提示「邮件头字段不能包含换行或非法控制字符」 | 否 |
| `EX-005` | 多名管理员同时修改同一通道、品牌配置或模板 | 事务内通过 `revision` 乐观并发锁校验，旧版本返回 `48403` / `48410` | 弹出并发冲突提示并提供「重新加载最新配置」入口 | 否 |
| `EX-006` | 租户设置为 `CUSTOM` 但尚未启用任何通道 | 严格 Fail-Closed，**不静默回退**平台通道或环境变量 | 诊断与发信均返回 `48401`「当前租户已选择自定义邮件通道但未启用任何通道」 | 否 |
| `EX-007` | 租户在未配置任何数据库通道的存量环境中升级上线 | 管理租户 `000000` 自动回退只读兼容部署环境变量 `SMTP_*`（`ENV_FALLBACK`） | 界面通道摘要区明确显示「当前由部署环境变量兜底生效（只读）」 | 否 |
| `EX-008` | 管理员连续频繁点击发送测试邮件 | 触发测试发信频控（每租户每分钟上限），返回 `48412` | 提示「测试邮件发送过于频繁，请稍后再试」 | 否 |

---

## 5. 功能需求与验收标准

### 5.1 REQ-001 发信通道管理与安全凭据生命周期

#### 5.1.1 需求说明

- 关联用户故事：`US-001`、`US-002`
- 优先级：Must
- 处理规则：
  1. 支持管理 `SMTP`（协议加密仅限 `STARTTLS` 与 `IMPLICIT_TLS`）与 `RESEND_API` 两种通道驱动；前端提供 `Resend SMTP`、`Resend API`、`QQ 企业邮`、`阿里企业邮`、`网易企业邮`、`AWS SES`、`自定义` 预设快速填充。
  2. 通道字段包含：名称、驱动类型、预设标识、主机/API 端点、端口、加密方式、账号、密钥（只写）、发件人邮箱 `from_address`、发件人显示名 `from_name`、`reply_to`、备注、并发版本号 `revision`。
  3. 仅允许同租户同一时刻最多 1 个活跃通道（`is_active = true`），通过专属「启用/停用」操作及数据库部分唯一索引保证排他性；当前活跃通道禁止直接删除（`48404`）。
  4. 凭据加密存储于 `blade_mail_credential`，任何列表/详情接口仅返回 `credential_configured` 与 `credential_version`，绝不返回明文。

#### 5.1.2 验收标准

- `AC-001`：Given 管理员新增一条 SMTP 通道并保存，When 重新查询通道列表与详情，Then 响应中不包含明文密码且 `credential_configured = true`；编辑时密码留空提交，Then 原凭据可继续正常解密使用，同时旧 `revision` 提交返回 `48403`。
- `AC-002`：Given 同一租户已启用通道 A，When 管理员启用通道 B，Then 通道 A 自动停用、仅通道 B 为 `is_active = true`；试图直接删除活跃通道 B 返回 `48404`。

### 5.2 REQ-002 SSRF 隔离与四段连通性诊断试发

#### 5.2.1 需求说明

- 关联用户故事：`US-001`
- 优先级：Must
- 处理规则：
  1. 校验及拨号阶段强制执行公网地址检查（阻断回环、RFC1918/ULA 私网、链路本地 `169.254.0.0/16`、多播等），防止通过邮件配置探测内网。
  2. 提供 `DiagnoseChannel` 接口，支持「仅测连接（不发信）」与「四段诊断 + 发送测试邮件」两种模式，分 `CREDENTIAL`、`NETWORK_TLS`、`AUTH`、`TEST_DELIVERY` 四步输出脱敏诊断结果。
  3. 测试发信强制执行每租户每分钟频控（默认 3 次/分钟），超限返回 `48412`。

#### 5.2.2 验收标准

- `AC-003`：Given 非 dev 调试开关下填写 `Host = 127.0.0.1` 或 `169.254.169.254`，When 保存或诊断通道，Then 请求被拦截返回 `48407` 且不发起内网 TCP 连接。
- `AC-004`：Given 通道配置了错误账号或不可达主机并执行带收件人的诊断，When 诊断完成，Then 返回 4 段明细，清晰指出具体失败阶段（如 `AUTH` 失败码）且不将凭据明文写入日志或响应。

### 5.3 REQ-003 多租户两级继承与环境变量兼容

#### 5.3.1 需求说明

- 关联用户故事：`US-002`
- 优先级：Must
- 处理规则：
  1. 租户策略支持 `INHERIT_PLATFORM`（非管理租户默认）、`CUSTOM`、`DISABLED`；管理租户 `000000` 不可设为 `INHERIT_PLATFORM`，默认 `CUSTOM`（无活跃数据库通道时按环境变量状态兜底为 `ENV_FALLBACK` 或未配置）。
  2. 共享缓存 TTL ≤ 30s，任何通道/策略/模板/品牌修改提交后主动失效相关缓存，确保多副本配置同步收敛。

#### 5.3.2 验收标准

- `AC-005`：Given 租户 T 为 `INHERIT_PLATFORM` 且平台 `000000` 已启用通道 P，When 租户 T 触发发信，Then 使用通道 P 与租户 T 自身（或平台回退）品牌模板发出；当租户 T 切换为 `CUSTOM` 但未启用通道时，When 触发发信，Then 拒绝发信并返回 `48401`。
- `AC-006`：Given 数据库无任何邮件通道但部署环境注入了有效 `SMTP_*`，When 查询平台生效摘要与触发认证发码，Then 摘要标识为 `ENV_FALLBACK` 且认证发码正常工作。

### 5.4 REQ-004 品牌外观与多格式场景模板管理

#### 5.4.1 需求说明

- 关联用户故事：`US-003`、`US-004`
- 优先级：Must
- 处理规则：
  1. 品牌外观（`blade_mail_brand_profile`）配置 `brand_name`、`logo_url`（仅 `https://` 或空）、`primary_color`（合法 `#RRGGBB`）、`default_from_name`、`footer_text`、`support_email`、`support_url`，支持乐观锁与缺省默认回退。
  2. 模板按 `(tenant_id, scene_code, locale)` 管理，Phase 1 内置 5 个场景（`auth.login_code`、`auth.register_code`、`auth.bind_email_code`、`auth.reset_password_code`、`system.test_mail`）× `zh-CN` / `en-US`。
  3. 每套模板配置支持：
     - `format`：`HTML`（输出 `multipart/alternative`，自动生成或使用指定纯文本降级正文）或 `TEXT`（仅 `text/plain`）；
     - `edit_mode`：`STRUCTURED`（结构化字段套用内置响应式 Table/Inline CSS 品牌母版）或 `CUSTOM_HTML`（受控 HTML 源码 + 白名单清洗）；
     - 场景变量契约校验（必须包含必选变量、不得包含白名单外变量）；
     - `PreviewTemplate` 实时沙箱渲染预览与 `ResetTemplate` 一键恢复系统默认。

#### 5.4.2 验收标准

- `AC-007`：Given 管理员将 `auth.reset_password_code`（`zh-CN`）设为 `HTML + STRUCTURED`，修改标题并保存，When 触发预览与真实发送，Then 渲染结果应用最新品牌主题色与文案，且真实邮件 MIME 结构包含 `multipart/alternative`（同时含 `text/plain` 与 `text/html`）。
- `AC-008`：Given 管理员将模板改为 `TEXT` 格式，When 触发发信，Then 发出纯 `text/plain` 邮件；Given 管理员在模板中漏掉 `{{code}}` 或插入未声明变量 `{{unknown}}`，When 保存模板，Then 返回 `48409` 并提示具体变量错误；点击「恢复系统默认」后恢复预置标准文案。
- `AC-009`：Given 管理员在 `CUSTOM_HTML` 中输入 `<script>alert(1)</script>` 或 `onerror=...` 属性，When 服务端校验/渲染，Then 危险脚本与事件属性被彻底剥离，变量值在 HTML 中经过转义。

### 5.5 REQ-005 脱敏发送记录查询

#### 5.5.1 需求说明

- 关联用户故事：`US-005`
- 优先级：Must
- 处理规则：
  1. 每次外部投递（不含未过校验的参数错误）向 `blade_mail_delivery_log` 追加一条脱敏日志：`tenant_id`、`channel_id`、`provider`、`scene_code`、`locale`、`format`、`recipient_masked`（如 `a***e@example.com`）、`subject_preview`（**认证验证码场景固定只记录脱敏场景标题或截断纯主题，绝不把验证码写入主题或日志**）、`status`（`SENT` / `FAILED`）、`error_stage`、`error_code`、`error_message`（脱敏摘要）、`provider_message_id`、`latency_ms`、`trace_id`。
  2. 支持按场景、状态、脱敏收件人关键字与时间范围分页查询，当前租户只能查本租户记录。

#### 5.5.2 验收标准

- `AC-010`：Given 触发一次登录验证码发送与一次测试邮件失败，When 查询发送记录，Then 两条记录均可见、收件人均为 `a***e@example.com` 形式脱敏、失败记录展示脱敏阶段与错误码，且全库检索日志表不存在任何 6 位验证码明文或邮件正文。

### 5.6 REQ-006 `Auth` 动态投递对接与前端探测兼容

#### 5.6.1 需求说明

- 关联用户故事：`US-006`
- 优先级：Must
- 处理规则：
  1. `services/auth` 保留进程内有界异步队列 `MailQueue` 与失败删除 nonce 回调，底层改为通过 `System` gRPC 连接调用 `MailService.SendMail`（`MACHINE` 身份、`ephemeral = true`）。
  2. `GetEmailLoginConfig` 实时探测 `MailService.GetRuntimeStatus` 判断当前租户发信是否就绪（`System` 通道可用或 `Auth` 本地显式启用静态回退）。
  3. 前端 `Saber` 将 `VITE_EMAIL_LOGIN_ENABLED` 调整为可选覆盖（仅显式 `'false'` 时屏蔽），默认跟随 `/blade-auth/email/config` 实时状态展示邮箱登录/绑定/找回入口。

#### 5.6.2 验收标准

- `AC-011`：Given 初始未配置邮件服务时，登录页显示邮箱服务未开启；When 管理员在后台配好通道并启用后，无需重启 `auth` 或重新构建前端，Then 刷新登录页即可发起登录/注册/找回密码验证码，且收到的邮件符合后台配置的格式与模板。

---

## 6. 认证与访问边界

1. **权限码契约**：
   - `system:mail:view`：查看邮件设置页、通道摘要、品牌外观、模板列表与预览。
   - `system:mail:channel:edit`：新增/修改/启停/删除发信通道、修改租户策略与品牌外观。
   - `system:mail:template:edit`：修改/恢复场景模板。
   - `system:mail:test`：执行通道诊断与发送测试邮件。
   - `system:mail:log:view`：查询脱敏邮件发送记录。
   - 内部接口 `MailService.SendMail`、`MailService.GetRuntimeStatus` 强制 `RpcIdentity = MACHINE`，在 `mail.proto` 通过 `rpc.callers` 白名单限制仅允许 `auth`（Phase 2 扩展 `desk`）调用，且要求调用方机器 JWT 携带目标租户授权。
2. **数据与敏感信息边界**：
   - 所有管理端写操作经网关 `JSON_STRICT` + `exact_permission: true` + `no_store: true` + `omit_audit_payload: true` 治理，避免通道密码进入审计日志或浏览器缓存。
   - 严格区分租户范围：非管理租户仅能管理与查看本租户自身配置的 `CUSTOM` 通道、模板、品牌与本租户发送记录，**绝不能查看或修改平台租户 `000000` 的通道配置与凭据**。

---

## 7. 非功能要求与风险

- **性能与可用性**：配置与模板读取走 Redis 短缓存（TTL ≤ 30s），常规单次发信路径仅 1 次 `SendMail` RPC 往返；`auth` 公开接口维持队列异步提交，不暴露 SMTP 耗时侧信道。
- **跨邮箱客户端兼容**：结构化模板采用 600px 居中单栏 Table + Inline CSS 布局并配纯文本降级，避免 Gmail/Outlook/QQ 邮箱拦截或错版。
- **主要风险**：
  1. 部分云厂商默认封禁出站 25/465/587 端口 -> 通过首期同步交付 `RESEND_API`（HTTPS 443）驱动规避；
  2. 发件域名缺少 SPF/DKIM 记录导致进垃圾箱 -> 在渠道抽屉与诊断结果中给出配置提示与 `Reply-To` 支持；
  3. Keyring 未配置导致后台无法保存加密凭据 -> 界面清晰提示密钥环状态，并保留 `ENV_FALLBACK` 只读兜底。

---

## 8. 实施现状、验证记录与环境限制

### 8.1 Phase 1 实际交付范围

- **`go-blade`（`BE-01`~`BE-06` 已完成并独立核验）**：
  - 数据库与契约：`000024_mail_center_and_templates.up.sql`（5 表 + 菜单与 5 权限种子 + 超管授权）、`pkg/xerr/mail.go`（`48401`–`48413` 中英映射与 gRPC 状态映射）、`api/proto/mail/v1/mail.proto`（15 个 `USER` HTTP RPC + 2 个 `MACHINE` 内部 RPC `SendMail`/`GetRuntimeStatus`，`callers: ["auth"]`）及 `api/proto/registry.go` 注册。
  - 共享邮件库：`pkg/mail` 落地 `SMTP`（`STARTTLS`/`IMPLICIT_TLS`）与 `RESEND_API`（HTTPS 443）双驱动、7 项服务商预设、`SafeDialContext`/`ValidateRemoteHost` 防 DNS Rebinding SSRF、头部注入校验、5 场景 × 双语默认模板、600px 响应式 Table 母版、HTML5 白名单清洗与 `multipart/alternative` 组装。
  - 微服务与网关：`services/system` 落地 `MailKeyring`（AES-256-GCM AAD）、通道/品牌/模板/脱敏日志/四段诊断/两级策略（含 `ENV_FALLBACK` 与 ≤30s Redis 缓存失效）与 `MailService` 契约鉴权挂载；`services/auth` 落地 `SystemSender` 与动态 `GetEmailLoginConfig`（保留有界内存 `MailQueue` 与 `ephemeral=true`）；`services/gateway` 生成 `mail_contract_gen.go`、注册敏感审计字段与 `mail-diagnose` 限流组、同步 `deploy/rpc/policies.json`（29 条规则）与 `api/openapi/openapi.yaml`（658223 字节）。
- **`Saber`（`FE-01`~`FE-05` 已完成并独立核验）**：
  - 新增 `src/api/system/mail.ts`、`src/views/system/mailPresets.ts`、`src/views/system/mail.vue` 及 `components/mail-{channel-panel,channel-drawer,diagnostic-dialog,brand-panel,template-panel,template-preview,delivery-log-panel}.vue`，登记 `scripts/style-audit.config.mjs`，补齐 `zh-cn`/`en` 双语词条（`route.mailSettings`、`system.mail.*`、`errors.48401..48413`）。
  - 调整 `src/api/email.ts`、`useEmailLoginConfig.ts` 与登录/注册/找回密码页默认实时跟随 `/blade-auth/email/config`（仅 `VITE_EMAIL_LOGIN_ENABLED === 'false'` 显式屏蔽），补充 `scripts/mail-settings.test.mjs`、`login-capabilities.test.mjs`、`password-reset.test.mjs` 及正式验收文档 [TEST-REQ-2026-045](../test/TEST-REQ-2026-045-mail-configuration-and-templates.md)。
- **Phase 2（未启动，保持规划状态）**：`P2-BE-01`（Desk 定向通知邮件与 MQ Outbox）与 `P2-FE-01`（个人偏好开关与扩展 HTTP 驱动）仍为 `planned`。

### 8.2 自动化验证记录与未完成验收项

- **`go-blade` 自动化门禁（全部退出码 `0`）**：
  - `.\scripts\check-proto.ps1`：通过（`Protobuf regeneration matches all committed stubs.`）。
  - `.\scripts\check.ps1`：通过（`gofmt`、`scripts` + `migrateverify`、`policies.json` 29 规则、`gen-gateway -check`、`openapi.yaml` 658223 字节、全部 10 模块 `go vet` & `go test` PASS）。
  - 专项并发竞态单测：`pkg/mail`、`services/system`、`services/auth`、`services/gateway` `-race` 测试全通过。
- **`Saber` 自动化门禁（全部退出码 `0`）**：
  - `node --test scripts/mail-settings.test.mjs`（7/7 通过）、`pnpm run test:session`（57/57 通过）、`pnpm run test:i18n`（8/8 通过）、`pnpm run type-check`、`pnpm run style-audit`、`pnpm run i18n-audit`（4930 词条 / 311 源码文件）、`pnpm run build` 全通过。
- **已知环境限制与待完成项**：
  1. **PostgreSQL 18 实库集成测试待在导出测试 DSN 的环境执行**：`services/system/internal/server/mail_integration_test.go` 在 `-tags=integration` 下编译通过，因当前执行终端未导出 `BLADE_TEST_POSTGRES_DSN` 而自动跳过，尚未针对真实 PG 18 + 多副本 Redis 实例执行实测。
  2. **手工端到端业务验收未执行**：[TEST-REQ-2026-045](../test/TEST-REQ-2026-045-mail-configuration-and-templates.md) 中 12 项用例（`TC-01`–`TC-12`）均处于 `未执行` 状态，须在目标联调环境手工验收通过后方可标记「已验收」。

---

## 9. 变更记录

| 日期 | 版本 | 变更内容 | 原因 | 修改人 |
| --- | --- | --- | --- | --- |
| `2026-12-06` | `0.1` | 初稿：完成 `REQ-2026-045` 邮件服务配置中心与发送格式模板管理需求规划 | 用户规划后台邮箱配置与发送格式能力 | Antigravity |
| `2026-12-06` | `0.2` | 同步 Phase 1 全端实现范围、关联 `TEST-REQ-2026-045`、记录双仓自动化验证结果及 PG 18 实库/手工验收待办 | 完成 `BE-01`~`BE-06` 与 `FE-01`~`FE-05` 开发收口 | Antigravity |
