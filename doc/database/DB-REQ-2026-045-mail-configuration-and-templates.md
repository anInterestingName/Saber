# 邮件服务配置中心与发送格式模板管理数据库设计文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 模块/实体 | System 邮件中心（`blade_mail_channel`、`blade_mail_credential`、`blade_mail_brand_profile`、`blade_mail_template`、`blade_mail_delivery_log`） |
| 设计编号 | `DB-REQ-2026-045` |
| 文档版本 | `0.2` |
| 关联需求 | [REQ-2026-045](../requirements/REQ-2026-045-mail-configuration-and-templates.md) |
| 关联详细设计 | [DESIGN-REQ-2026-045](../design/DESIGN-REQ-2026-045-mail-configuration-and-templates.md) |
| 关联测试文档 | [TEST-REQ-2026-045](../test/TEST-REQ-2026-045-mail-configuration-and-templates.md) |
| 关联工单计划 | [工单总计划](../../../go-blade/.scratch/mail-configuration-and-templates/plan.md) · [工程规格](../../../go-blade/.scratch/mail-configuration-and-templates/spec.md) |
| 目标版本/迭代 | `go-blade` PostgreSQL `000024_mail_center_and_templates.up.sql`（已落盘并完成静态结构与 `migrateverify` 校验） |
| 文档状态 | 开发中（迁移脚本与集成用例已落盘，待实库 PG 18 集成执行） |
| 设计负责人 | Antigravity |
| 评审人 | 后端 / 数据库 / 测试（待指定） |
| 最后更新日期 | `2026-12-06` |

---

## 2. 设计摘要与数据归属

### 2.1 设计摘要

- **设计目标**：严格遵循 `go-blade/AGENTS.md §3.5` 持久化规范与数据库红线，在 PostgreSQL 新增 5 张邮件中心业务/凭据/模板/日志表，支撑多租户两级策略配置、版本化 AAD 加密凭据、结构化/自定义 HTML 模板及脱敏发送记录查询，并幂等写入「系统管理 → 邮件设置」菜单与精确权限种子。
- **变更范围**：
  - 新增 5 张表：`blade_mail_channel`、`blade_mail_credential`、`blade_mail_brand_profile`、`blade_mail_template`、`blade_mail_delivery_log`；
  - 新增 `blade_menu` 菜单及 5 个动作权限种子、超级管理员 `blade_role_menu` 幂等授权；
  - 扩展租户策略（利用 `blade_mail_brand_profile.channel_mode` 或轻量租户策略字段持久化 `INHERIT_PLATFORM` / `CUSTOM` / `DISABLED`）。
- **范围外（不涉及结构变更）**：
  - `blade_auth_email_binding`、`blade_auth_email_code`、`blade_auth_email_rate`、`blade_auth_email_flow`：**不改表**。认证验证码状态与频控保持原样隔离在 `auth` 域。
  - `blade_param`：**不改表**。不将 SMTP 凭据或模板写入传统参数管理表。
  - `blade_desk_inbox`、`blade_desk_notification_preference`：**不改表**。已有 `email_enabled` 与 `channel_mask` 预留字段供 Phase 2 直接消费。

### 2.2 数据归属

| 实体/表 | 归属 | 隔离键 | 上下文来源 | 说明 |
| --- | --- | --- | --- | --- |
| `blade_mail_channel` | 租户业务表 | `tenant_id` | 服务端认证上下文 | 每个租户至多 1 条活跃通道（`is_active = true AND is_deleted = 0`） |
| `blade_mail_credential` | 不可变凭据版本表 | `tenant_id` | 服务端认证上下文 | 仅追加新版本密文，不提供更新或软删，随通道删除统一清理 |
| `blade_mail_brand_profile` | 租户配置表 | `tenant_id` | 服务端认证上下文 | 每租户至多 1 条有效记录，同时承载 `channel_mode` 发信策略 |
| `blade_mail_template` | 租户配置表 | `tenant_id` | 服务端认证上下文 | 每租户 `(scene_code, locale)` 唯一有效覆盖记录 |
| `blade_mail_delivery_log` | 追加日志表 | `tenant_id` | 服务端认证/机器上下文 | 仅追加脱敏元数据，严禁存储验证码明文或敏感正文 |

### 2.3 变更清单

| 表名 | 作用 | 变更类型 | 租户级 | 说明 |
| --- | --- | --- | :---: | --- |
| `blade_mail_channel` | 发信通道配置 | 新增 | 是 | 保存非敏感通道元数据、预设标识、连接参数与发件人信息 |
| `blade_mail_credential` | 通道加密凭据版本 | 新增 | 是 | 保存 AES-256-GCM AAD 密文与 `key_id`、`version` |
| `blade_mail_brand_profile` | 租户策略与品牌外观 | 新增 | 是 | 承载 `channel_mode` 与全局邮件品牌视觉字段 |
| `blade_mail_template` | 邮件格式与场景模板 | 新增 | 是 | 承载场景码、语言、发送格式、编辑模式、结构化 JSON 与自定义源码 |
| `blade_mail_delivery_log` | 脱敏发送记录 | 新增 | 是 | 记录投递状态、错误阶段/码、延迟与 TraceID |
| `blade_menu` / `blade_role_menu` | 菜单与超管初始授权 | 种子插入 | 否 | `ON CONFLICT DO NOTHING` 幂等插入，不回填普通用户角色 |

---

## 3. 数据模型与架构红线声明

### 3.1 实体关系图

~~~mermaid
erDiagram
    MAIL_CHANNEL {
        bigint id PK
        varchar name "通道名称"
        varchar provider "SMTP | RESEND_API"
        varchar preset "服务商预设标识"
        varchar host "SMTP Host 或 API Origin"
        integer port "端口"
        varchar security_mode "STARTTLS | IMPLICIT_TLS | HTTPS"
        varchar username "SMTP 账号"
        varchar from_address "发件邮箱"
        varchar from_name "默认发件显示名"
        varchar reply_to "回复邮箱"
        boolean is_active "是否活跃启用"
        bigint credential_version "当前生效凭据版本"
        bigint revision "乐观并发版本号"
        varchar tenant_id "租户隔离键"
    }
    MAIL_CREDENTIAL {
        bigint id PK
        bigint channel_id "关联通道 ID (应用层维护)"
        varchar provider "冗余绑定 AAD"
        bigint version "递增版本号"
        varchar key_id "Keyring 密钥标识"
        bytea ciphertext "AES-256-GCM AAD 密文"
        varchar tenant_id "租户隔离键"
    }
    MAIL_BRAND_PROFILE {
        bigint id PK
        varchar channel_mode "INHERIT_PLATFORM | CUSTOM | DISABLED"
        varchar brand_name "品牌名称"
        varchar logo_url "HTTPS Logo 地址"
        varchar primary_color "主题色 #RRGGBB"
        varchar default_from_name "品牌发件显示名"
        varchar footer_text "页脚说明"
        varchar support_email "客服邮箱"
        varchar support_url "帮助链接"
        bigint revision "乐观并发版本号"
        varchar tenant_id "租户隔离键"
    }
    MAIL_TEMPLATE {
        bigint id PK
        varchar scene_code "场景码"
        varchar locale "zh-CN | en-US"
        varchar format "HTML | TEXT"
        varchar edit_mode "STRUCTURED | CUSTOM_HTML"
        varchar subject "主题模板"
        text structured_payload "结构化字段 JSON"
        text custom_html "受控 HTML 源码"
        text custom_text "可选纯文本覆写"
        bigint revision "乐观并发版本号"
        varchar tenant_id "租户隔离键"
    }
    MAIL_DELIVERY_LOG {
        bigint id PK
        bigint channel_id "通道 ID (0=ENV_FALLBACK)"
        varchar provider "SMTP | RESEND_API"
        varchar scene_code "场景码"
        varchar locale "语言"
        varchar format "HTML | TEXT"
        varchar recipient_masked "脱敏收件人"
        varchar subject_preview "脱敏主题摘要"
        varchar send_status "SENT | FAILED"
        varchar error_stage "失败阶段"
        varchar error_code "错误码"
        varchar error_message "脱敏错误说明"
        varchar provider_message_id "三方回执 ID"
        integer latency_ms "投递耗时毫秒"
        varchar trace_id "链路追踪 ID"
        varchar tenant_id "租户隔离键"
    }
    MAIL_CHANNEL ||--o{ MAIL_CREDENTIAL : "app-level seals"
    MAIL_CHANNEL ||--o{ MAIL_DELIVERY_LOG : "app-level records"
~~~

### 3.2 数据库红线与精简元数据说明

1. **严格遵守 `go-blade/AGENTS.md §3.5.5` 硬性红线**：
   - **0 外键**：不使用任何 `FOREIGN KEY` / `REFERENCES` 及伴生冗余唯一键；通道与凭据关联一致性由 `System` 服务层在事务中原子维护。
   - **0 业务 `CHECK`**：不声明任何数据库 `CHECK (...)` 约束；枚举（`provider`、`security_mode`、`channel_mode`、`format`、`edit_mode`、`send_status`）、端口范围及文本长度均由 `pkg/mail` 与服务层校验。
   - **0 触发器、0 存储过程、0 `GENERATED ALWAYS AS` 生成列**：条件排他单活统一使用 PostgreSQL 原生部分唯一索引（`WHERE is_deleted = 0 AND is_active = true`）。
2. **物理列序与精简字段说明（遵循 `AGENTS.md §3.5.1`）**：
   - 普通业务配置表（`blade_mail_channel`、`blade_mail_brand_profile`、`blade_mail_template`）完整包含 `id → 核心业务字段 → tenant_id → create_user, create_dept, create_time, update_user, update_time, status, is_deleted`。
   - 不可变凭据表 `blade_mail_credential` 与纯追加日志表 `blade_mail_delivery_log` 按实际只追加（append-only）生命周期仅保留 `id → 核心字段 → tenant_id → create_user, create_time`（日志保留 `create_time` 用于清理归档），不在设计中引入无意义的 `update_*` 或 `is_deleted`。

---

## 4. 表结构设计

### 4.1 `blade_mail_channel`（发信通道配置表）

| 序号 | 字段 | 类型 | 可空 | 默认值 | 说明 |
| ---: | --- | --- | :---: | --- | --- |
| 1 | `id` | `bigint` | 否 | 无 | 雪花主键 |
| 2 | `name` | `varchar(80)` | 否 | 无 | 通道展示名称 |
| 3 | `provider` | `varchar(24) COLLATE "C"` | 否 | 无 | 驱动类型：`SMTP` \| `RESEND_API` |
| 4 | `preset` | `varchar(32) COLLATE "C"` | 否 | `'custom'` | 服务商预设标识 |
| 5 | `host` | `varchar(255) COLLATE "C"` | 否 | `''` | SMTP 主机名或 API Origin |
| 6 | `port` | `integer` | 否 | `587` | SMTP 端口（HTTP 驱动固定 443） |
| 7 | `security_mode` | `varchar(24) COLLATE "C"` | 否 | `'STARTTLS'` | 传输加密方式：`STARTTLS` \| `IMPLICIT_TLS` \| `HTTPS` |
| 8 | `username` | `varchar(255)` | 否 | `''` | SMTP 登录账号（API 驱动可空） |
| 9 | `from_address` | `varchar(254) COLLATE "C"` | 否 | 无 | 发件人邮箱地址 |
| 10 | `from_name` | `varchar(100)` | 否 | `''` | 默认发件人显示名 |
| 11 | `reply_to` | `varchar(254) COLLATE "C"` | 否 | `''` | 可选 Reply-To 邮箱 |
| 12 | `remark` | `varchar(500)` | 否 | `''` | 备注说明 |
| 13 | `is_active` | `boolean` | 否 | `false` | 是否为当前租户活跃通道 |
| 14 | `credential_version` | `bigint` | 否 | `0` | 当前关联最新凭据版本号 |
| 15 | `last_tested_at` | `timestamp(3) without time zone` | 是 | `NULL` | 最近一次诊断时间 |
| 16 | `last_test_ok` | `boolean` | 是 | `NULL` | 最近一次诊断是否通过 |
| 17 | `last_test_summary` | `varchar(300)` | 否 | `''` | 最近一次诊断脱敏摘要 |
| 18 | `revision` | `bigint` | 否 | `1` | 乐观并发版本号 |
| 19 | `tenant_id` | `varchar(12) COLLATE "C"` | 否 | 无 | 所属租户编号 |
| 20 | `create_user` | `bigint` | 否 | `0` | 创建人 ID |
| 21 | `create_dept` | `bigint` | 否 | `0` | 创建部门 ID |
| 22 | `create_time` | `timestamp(3) without time zone` | 否 | `CURRENT_TIMESTAMP(3)` | 创建时间 |
| 23 | `update_user` | `bigint` | 否 | `0` | 修改人 ID |
| 24 | `update_time` | `timestamp(3) without time zone` | 否 | `CURRENT_TIMESTAMP(3)` | 修改时间 |
| 25 | `status` | `smallint` | 否 | `1` | 记录状态（1 有效） |
| 26 | `is_deleted` | `smallint` | 否 | `0` | 逻辑删除（0 正常，1 已删） |

- 索引：
  - `pk_mail_channel`：主键 `(id)`
  - `uq_mail_channel_active`：部分唯一索引 `ON blade_mail_channel (tenant_id) WHERE is_deleted = 0 AND is_active = true`（保障每租户至多 1 个活跃通道）
  - `uq_mail_channel_name`：部分唯一索引 `ON blade_mail_channel (tenant_id, name) WHERE is_deleted = 0`
  - `ix_mail_channel_list`：`(tenant_id, is_deleted, is_active DESC, id DESC)`

### 4.2 `blade_mail_credential`（通道加密凭据版本表）

| 序号 | 字段 | 类型 | 可空 | 默认值 | 说明 |
| ---: | --- | --- | :---: | --- | --- |
| 1 | `id` | `bigint` | 否 | 无 | 雪花主键 |
| 2 | `channel_id` | `bigint` | 否 | 无 | 所属通道 ID |
| 3 | `provider` | `varchar(24) COLLATE "C"` | 否 | 无 | 驱动类型（绑定 AAD） |
| 4 | `version` | `bigint` | 否 | 无 | 递增凭据版本号（`>= 1`） |
| 5 | `key_id` | `varchar(64) COLLATE "C"` | 否 | 无 | Keyring 密钥 ID |
| 6 | `ciphertext` | `bytea` | 否 | 无 | AES-256-GCM AAD 密文 |
| 7 | `tenant_id` | `varchar(12) COLLATE "C"` | 否 | 无 | 所属租户编号（绑定 AAD） |
| 8 | `create_user` | `bigint` | 否 | `0` | 创建人 ID |
| 9 | `create_time` | `timestamp(3) without time zone` | 否 | `CURRENT_TIMESTAMP(3)` | 创建时间 |

- 索引：
  - `pk_mail_credential`：主键 `(id)`
  - `uq_mail_credential_ver`：唯一索引 `(tenant_id, channel_id, version)`

### 4.3 `blade_mail_brand_profile`（租户发信策略与品牌外观表）

| 序号 | 字段 | 类型 | 可空 | 默认值 | 说明 |
| ---: | --- | --- | :---: | --- | --- |
| 1 | `id` | `bigint` | 否 | 无 | 雪花主键 |
| 2 | `channel_mode` | `varchar(24) COLLATE "C"` | 否 | `'INHERIT_PLATFORM'` | 租户通道模式：`INHERIT_PLATFORM` \| `CUSTOM` \| `DISABLED` |
| 3 | `brand_name` | `varchar(80)` | 否 | `'Blade'` | 邮件品牌展示名称 |
| 4 | `logo_url` | `varchar(512)` | 否 | `''` | 品牌 Logo HTTPS URL（可空） |
| 5 | `primary_color` | `varchar(16) COLLATE "C"` | 否 | `'#1677FF'` | 品牌主题色（`#RRGGBB`） |
| 6 | `default_from_name` | `varchar(100)` | 否 | `''` | 全局品牌发件人显示名（可覆盖或补充通道） |
| 7 | `footer_text` | `varchar(500)` | 否 | `''` | 页脚版权或联系说明 |
| 8 | `support_email` | `varchar(254) COLLATE "C"` | 否 | `''` | 客服邮箱 |
| 9 | `support_url` | `varchar(512)` | 否 | `''` | 帮助中心或官网 HTTPS URL |
| 10 | `revision` | `bigint` | 否 | `1` | 乐观并发版本号 |
| 11 | `tenant_id` | `varchar(12) COLLATE "C"` | 否 | 无 | 所属租户编号 |
| 12 | `create_user` | `bigint` | 否 | `0` | 创建人 ID |
| 13 | `create_dept` | `bigint` | 否 | `0` | 创建部门 ID |
| 14 | `create_time` | `timestamp(3) without time zone` | 否 | `CURRENT_TIMESTAMP(3)` | 创建时间 |
| 15 | `update_user` | `bigint` | 否 | `0` | 修改人 ID |
| 16 | `update_time` | `timestamp(3) without time zone` | 否 | `CURRENT_TIMESTAMP(3)` | 修改时间 |
| 17 | `status` | `smallint` | 否 | `1` | 记录状态（1 有效） |
| 18 | `is_deleted` | `smallint` | 否 | `0` | 逻辑删除（0 正常，1 已删） |

- 索引：
  - `pk_mail_brand_profile`：主键 `(id)`
  - `uq_mail_brand_tenant`：部分唯一索引 `ON blade_mail_brand_profile (tenant_id) WHERE is_deleted = 0`

### 4.4 `blade_mail_template`（邮件场景模板表）

| 序号 | 字段 | 类型 | 可空 | 默认值 | 说明 |
| ---: | --- | --- | :---: | --- | --- |
| 1 | `id` | `bigint` | 否 | 无 | 雪花主键 |
| 2 | `scene_code` | `varchar(64) COLLATE "C"` | 否 | 无 | 场景编码（如 `auth.login_code`） |
| 3 | `locale` | `varchar(16) COLLATE "C"` | 否 | 无 | 语言标识：`zh-CN` \| `en-US` |
| 4 | `format` | `varchar(16) COLLATE "C"` | 否 | `'HTML'` | 发送格式：`HTML` \| `TEXT` |
| 5 | `edit_mode` | `varchar(24) COLLATE "C"` | 否 | `'STRUCTURED'` | 编辑模式：`STRUCTURED` \| `CUSTOM_HTML` |
| 6 | `subject` | `varchar(200)` | 否 | 无 | 邮件主题模板（禁止换行控制符） |
| 7 | `structured_payload` | `text` | 否 | `'{}'` | 结构化文案 JSON（heading/intro/highlight_label/body_note/security_notice） |
| 8 | `custom_html` | `text` | 否 | `''` | 受控 HTML 源码模板 |
| 9 | `custom_text` | `text` | 否 | `''` | 可选纯文本模板或降级正文覆写 |
| 10 | `revision` | `bigint` | 否 | `1` | 乐观并发版本号 |
| 11 | `tenant_id` | `varchar(12) COLLATE "C"` | 否 | 无 | 所属租户编号 |
| 12 | `create_user` | `bigint` | 否 | `0` | 创建人 ID |
| 13 | `create_dept` | `bigint` | 否 | `0` | 创建部门 ID |
| 14 | `create_time` | `timestamp(3) without time zone` | 否 | `CURRENT_TIMESTAMP(3)` | 创建时间 |
| 15 | `update_user` | `bigint` | 否 | `0` | 修改人 ID |
| 16 | `update_time` | `timestamp(3) without time zone` | 否 | `CURRENT_TIMESTAMP(3)` | 修改时间 |
| 17 | `status` | `smallint` | 否 | `1` | 记录状态（1 启用，0 停用） |
| 18 | `is_deleted` | `smallint` | 否 | `0` | 逻辑删除（0 正常，1 已删） |

- 索引：
  - `pk_mail_template`：主键 `(id)`
  - `uq_mail_template_scene`：部分唯一索引 `ON blade_mail_template (tenant_id, scene_code, locale) WHERE is_deleted = 0`

### 4.5 `blade_mail_delivery_log`（脱敏邮件发送记录表）

| 序号 | 字段 | 类型 | 可空 | 默认值 | 说明 |
| ---: | --- | --- | :---: | --- | --- |
| 1 | `id` | `bigint` | 否 | 无 | 雪花主键 |
| 2 | `channel_id` | `bigint` | 否 | `0` | 实际发信通道 ID（`0` 表示环境变量兜底） |
| 3 | `channel_name` | `varchar(80)` | 否 | `''` | 发信通道名称快照 |
| 4 | `provider` | `varchar(24) COLLATE "C"` | 否 | `''` | 驱动类型 |
| 5 | `scene_code` | `varchar(64) COLLATE "C"` | 否 | 无 | 场景编码 |
| 6 | `locale` | `varchar(16) COLLATE "C"` | 否 | `''` | 语言标识 |
| 7 | `format` | `varchar(16) COLLATE "C"` | 否 | `''` | 实际发送格式：`HTML` \| `TEXT` |
| 8 | `recipient_masked` | `varchar(254)` | 否 | 无 | 脱敏收件人（`a***e@example.com`） |
| 9 | `subject_preview` | `varchar(200)` | 否 | `''` | 脱敏主题摘要（不包含验证码等敏感变量值） |
| 10 | `send_status` | `varchar(16) COLLATE "C"` | 否 | 无 | 投递结果：`SENT` \| `FAILED` |
| 11 | `error_stage` | `varchar(32) COLLATE "C"` | 否 | `''` | 失败阶段（如 `TCP_CONNECT`、`TLS`、`AUTH`、`DATA`、`HTTP_API`） |
| 12 | `error_code` | `varchar(32) COLLATE "C"` | 否 | `''` | 规范化错误码（如 `SMTP_535`、`HTTP_403`） |
| 13 | `error_message` | `varchar(300)` | 否 | `''` | 脱敏错误摘要 |
| 14 | `provider_message_id` | `varchar(128) COLLATE "C"` | 否 | `''` | 三方响应回执 ID |
| 15 | `latency_ms` | `integer` | 否 | `0` | 投递总耗时（毫秒） |
| 16 | `trace_id` | `varchar(64) COLLATE "C"` | 否 | `''` | 链路追踪 ID |
| 17 | `tenant_id` | `varchar(12) COLLATE "C"` | 否 | 无 | 业务所属租户编号 |
| 18 | `create_user` | `bigint` | 否 | `0` | 触发人 ID（匿名/机器发信为 `0`） |
| 19 | `create_time` | `timestamp(3) without time zone` | 否 | `CURRENT_TIMESTAMP(3)` | 创建时间 |

- 索引：
  - `pk_mail_delivery_log`：主键 `(id)`
  - `ix_mail_delivery_log_query`：`(tenant_id, create_time DESC, id DESC)`
  - `ix_mail_delivery_log_scene`：`(tenant_id, scene_code, send_status, create_time DESC)`

---

## 5. 前向迁移 DDL 草案（`000024_mail_center_and_templates.up.sql`）

> 路径：`go-blade/deploy/sql/postgresql/migrations/000024_mail_center_and_templates.up.sql`（合入时若 `000024` 已被占用则顺延，严禁包含任何外键、业务 CHECK、触发器与生成列）。

~~~sql
-- 邮件服务配置中心与发送格式模板管理（严格遵循零外键、零业务 CHECK、零触发器、零生成列红线）。

-- 1. 发信通道配置表
CREATE TABLE blade_mail_channel (
    id bigint NOT NULL,
    name varchar(80) NOT NULL,
    provider varchar(24) COLLATE "C" NOT NULL,
    preset varchar(32) COLLATE "C" NOT NULL DEFAULT 'custom',
    host varchar(255) COLLATE "C" NOT NULL DEFAULT '',
    port integer NOT NULL DEFAULT 587,
    security_mode varchar(24) COLLATE "C" NOT NULL DEFAULT 'STARTTLS',
    username varchar(255) NOT NULL DEFAULT '',
    from_address varchar(254) COLLATE "C" NOT NULL,
    from_name varchar(100) NOT NULL DEFAULT '',
    reply_to varchar(254) COLLATE "C" NOT NULL DEFAULT '',
    remark varchar(500) NOT NULL DEFAULT '',
    is_active boolean NOT NULL DEFAULT false,
    credential_version bigint NOT NULL DEFAULT 0,
    last_tested_at timestamp(3) without time zone NULL DEFAULT NULL,
    last_test_ok boolean NULL DEFAULT NULL,
    last_test_summary varchar(300) NOT NULL DEFAULT '',
    revision bigint NOT NULL DEFAULT 1,
    tenant_id varchar(12) COLLATE "C" NOT NULL,
    create_user bigint NOT NULL DEFAULT 0,
    create_dept bigint NOT NULL DEFAULT 0,
    create_time timestamp(3) without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    update_user bigint NOT NULL DEFAULT 0,
    update_time timestamp(3) without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    status smallint NOT NULL DEFAULT 1,
    is_deleted smallint NOT NULL DEFAULT 0,
    CONSTRAINT pk_mail_channel PRIMARY KEY (id)
);
CREATE UNIQUE INDEX uq_mail_channel_active ON blade_mail_channel (tenant_id) WHERE is_deleted = 0 AND is_active = true;
CREATE UNIQUE INDEX uq_mail_channel_name ON blade_mail_channel (tenant_id, name) WHERE is_deleted = 0;
CREATE INDEX ix_mail_channel_list ON blade_mail_channel (tenant_id, is_deleted, is_active DESC, id DESC);
COMMENT ON TABLE blade_mail_channel IS '邮件服务发信通道配置';

-- 2. 通道加密凭据版本表（追加不可变）
CREATE TABLE blade_mail_credential (
    id bigint NOT NULL,
    channel_id bigint NOT NULL,
    provider varchar(24) COLLATE "C" NOT NULL,
    version bigint NOT NULL,
    key_id varchar(64) COLLATE "C" NOT NULL,
    ciphertext bytea NOT NULL,
    tenant_id varchar(12) COLLATE "C" NOT NULL,
    create_user bigint NOT NULL DEFAULT 0,
    create_time timestamp(3) without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    CONSTRAINT pk_mail_credential PRIMARY KEY (id)
);
CREATE UNIQUE INDEX uq_mail_credential_ver ON blade_mail_credential (tenant_id, channel_id, version);
COMMENT ON TABLE blade_mail_credential IS '邮件通道加密凭据版本';

-- 3. 租户发信策略与品牌外观配置表
CREATE TABLE blade_mail_brand_profile (
    id bigint NOT NULL,
    channel_mode varchar(24) COLLATE "C" NOT NULL DEFAULT 'INHERIT_PLATFORM',
    brand_name varchar(80) NOT NULL DEFAULT 'Blade',
    logo_url varchar(512) NOT NULL DEFAULT '',
    primary_color varchar(16) COLLATE "C" NOT NULL DEFAULT '#1677FF',
    default_from_name varchar(100) NOT NULL DEFAULT '',
    footer_text varchar(500) NOT NULL DEFAULT '',
    support_email varchar(254) COLLATE "C" NOT NULL DEFAULT '',
    support_url varchar(512) NOT NULL DEFAULT '',
    revision bigint NOT NULL DEFAULT 1,
    tenant_id varchar(12) COLLATE "C" NOT NULL,
    create_user bigint NOT NULL DEFAULT 0,
    create_dept bigint NOT NULL DEFAULT 0,
    create_time timestamp(3) without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    update_user bigint NOT NULL DEFAULT 0,
    update_time timestamp(3) without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    status smallint NOT NULL DEFAULT 1,
    is_deleted smallint NOT NULL DEFAULT 0,
    CONSTRAINT pk_mail_brand_profile PRIMARY KEY (id)
);
CREATE UNIQUE INDEX uq_mail_brand_tenant ON blade_mail_brand_profile (tenant_id) WHERE is_deleted = 0;
COMMENT ON TABLE blade_mail_brand_profile IS '租户邮件发信策略与品牌外观';

-- 4. 邮件格式与场景模板表
CREATE TABLE blade_mail_template (
    id bigint NOT NULL,
    scene_code varchar(64) COLLATE "C" NOT NULL,
    locale varchar(16) COLLATE "C" NOT NULL,
    format varchar(16) COLLATE "C" NOT NULL DEFAULT 'HTML',
    edit_mode varchar(24) COLLATE "C" NOT NULL DEFAULT 'STRUCTURED',
    subject varchar(200) NOT NULL,
    structured_payload text NOT NULL DEFAULT '{}',
    custom_html text NOT NULL DEFAULT '',
    custom_text text NOT NULL DEFAULT '',
    revision bigint NOT NULL DEFAULT 1,
    tenant_id varchar(12) COLLATE "C" NOT NULL,
    create_user bigint NOT NULL DEFAULT 0,
    create_dept bigint NOT NULL DEFAULT 0,
    create_time timestamp(3) without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    update_user bigint NOT NULL DEFAULT 0,
    update_time timestamp(3) without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    status smallint NOT NULL DEFAULT 1,
    is_deleted smallint NOT NULL DEFAULT 0,
    CONSTRAINT pk_mail_template PRIMARY KEY (id)
);
CREATE UNIQUE INDEX uq_mail_template_scene ON blade_mail_template (tenant_id, scene_code, locale) WHERE is_deleted = 0;
COMMENT ON TABLE blade_mail_template IS '邮件场景格式模板';

-- 5. 脱敏邮件发送记录表（仅追加元数据，严禁存储验证码明文或敏感正文）
CREATE TABLE blade_mail_delivery_log (
    id bigint NOT NULL,
    channel_id bigint NOT NULL DEFAULT 0,
    channel_name varchar(80) NOT NULL DEFAULT '',
    provider varchar(24) COLLATE "C" NOT NULL DEFAULT '',
    scene_code varchar(64) COLLATE "C" NOT NULL,
    locale varchar(16) COLLATE "C" NOT NULL DEFAULT '',
    format varchar(16) COLLATE "C" NOT NULL DEFAULT '',
    recipient_masked varchar(254) NOT NULL,
    subject_preview varchar(200) NOT NULL DEFAULT '',
    send_status varchar(16) COLLATE "C" NOT NULL,
    error_stage varchar(32) COLLATE "C" NOT NULL DEFAULT '',
    error_code varchar(32) COLLATE "C" NOT NULL DEFAULT '',
    error_message varchar(300) NOT NULL DEFAULT '',
    provider_message_id varchar(128) COLLATE "C" NOT NULL DEFAULT '',
    latency_ms integer NOT NULL DEFAULT 0,
    trace_id varchar(64) COLLATE "C" NOT NULL DEFAULT '',
    tenant_id varchar(12) COLLATE "C" NOT NULL,
    create_user bigint NOT NULL DEFAULT 0,
    create_time timestamp(3) without time zone NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    CONSTRAINT pk_mail_delivery_log PRIMARY KEY (id)
);
CREATE INDEX ix_mail_delivery_log_query ON blade_mail_delivery_log (tenant_id, create_time DESC, id DESC);
CREATE INDEX ix_mail_delivery_log_scene ON blade_mail_delivery_log (tenant_id, scene_code, send_status, create_time DESC);
COMMENT ON TABLE blade_mail_delivery_log IS '邮件投递脱敏日志';

-- 6. 幂等写入「系统管理 -> 邮件设置」菜单与 5 个精确权限动作（仅授权超级管理员角色）
INSERT INTO blade_menu (id, parent_id, code, name, path, component, icon, sort, category, action, status, is_deleted) VALUES
    (1123598815738681450, 1123598815738675200, 'mailSettings', '邮件设置', '/system/mail', 'views/system/mail', 'el-icon-Message', 11, 1, '', 1, 0),
    (1123598815738681451, 1123598815738681450, 'mail_settings_view', '查看邮件设置', '', '', '', 1, 2, 'system:mail:view', 1, 0),
    (1123598815738681452, 1123598815738681450, 'mail_channel_edit', '维护邮件通道与品牌', '', '', '', 2, 2, 'system:mail:channel:edit', 1, 0),
    (1123598815738681453, 1123598815738681450, 'mail_template_edit', '编辑邮件格式模板', '', '', '', 3, 2, 'system:mail:template:edit', 1, 0),
    (1123598815738681454, 1123598815738681450, 'mail_test_send', '诊断与测试发信', '', '', '', 4, 2, 'system:mail:test', 1, 0),
    (1123598815738681455, 1123598815738681450, 'mail_log_view', '查看邮件发送记录', '', '', '', 5, 2, 'system:mail:log:view', 1, 0)
ON CONFLICT (id) DO NOTHING;

-- 避开 000016 已使用的 1123598817738750000 号段，使用 1123598817738760001..1123598817738760006 幂等授予超管角色。
INSERT INTO blade_role_menu (id, role_id, menu_id)
SELECT seed.id, seed.role_id, seed.menu_id
FROM (VALUES
    (1123598817738760001::bigint, 1123598816738675201::bigint, 1123598815738681450::bigint),
    (1123598817738760002::bigint, 1123598816738675201::bigint, 1123598815738681451::bigint),
    (1123598817738760003::bigint, 1123598816738675201::bigint, 1123598815738681452::bigint),
    (1123598817738760004::bigint, 1123598816738675201::bigint, 1123598815738681453::bigint),
    (1123598817738760005::bigint, 1123598816738675201::bigint, 1123598815738681454::bigint),
    (1123598817738760006::bigint, 1123598816738675201::bigint, 1123598815738681455::bigint)
) AS seed(id, role_id, menu_id)
WHERE NOT EXISTS (
    SELECT 1
    FROM blade_role_menu AS existing
    WHERE existing.role_id = seed.role_id
      AND existing.menu_id = seed.menu_id
)
ON CONFLICT (id) DO NOTHING;
~~~

> **实现核对记录（`BE-01` / `BE-06`）**：
> - 实际落盘迁移文件 `go-blade/deploy/sql/postgresql/migrations/000024_mail_center_and_templates.up.sql` 将超管 `blade_role_menu` 种子主键调整为 `1123598817738760001`–`1123598817738760006`（辅以 `WHERE NOT EXISTS (role_id, menu_id)` + `ON CONFLICT (id) DO NOTHING`），避免与历史迁移 `000016_commerce_settings_merge.up.sql` 已占用的 `1123598817738750000` 号段冲突。
> - 已在 `go-blade/scripts/internal/migrateverify/verify.go` 的 `ServiceTables["system"]` 登记全部 5 张新表（`blade_mail_brand_profile`、`blade_mail_channel`、`blade_mail_credential`、`blade_mail_delivery_log`、`blade_mail_template`），通过 `TestCoreTableInventory_MatchesPostgreSQLMigrations` 与 `TestDeploySQL_SchemaAndSeedValidation`。

> **SQLite 单测兼容说明**：`services/system` 单元测试若使用 SQLite `AutoMigrate`，需在 GORM 模型标签明确指定列类型与默认值（如 `gorm:"type:varchar(24);not null;default:'INHERIT_PLATFORM'"`），且部分唯一条件需同时在事务加锁与写入前显式检查并处理并发唯一冲突，保证 SQLite 与 PostgreSQL 行为一致。

---

## 6. 存量兼容、发布与验收清单

### 6.1 存量兼容策略

- 新表上线后均为零行：
  - 租户 `000000` 无 `blade_mail_brand_profile` 行时默认 `channel_mode = 'CUSTOM'`，无数据库活跃通道时回退只读环境变量 `SMTP_*`（`ENV_FALLBACK`）；
  - 普通租户无 `blade_mail_brand_profile` 行时默认 `channel_mode = 'INHERIT_PLATFORM'`；
  - 无 `blade_mail_template` 覆盖行时，系统使用代码内建的系统默认模板（`is_customized = false`）。
- 仅管理端超管角色自动获授新菜单，租户管理员与普通角色须由管理员按需授权。

### 6.2 发布顺序与回滚策略

1. 执行 PostgreSQL 迁移至 `000024`（同时在真实 PG 实例校验 `VerifyPostgreSQLArchitectureRedlines` 确认 0 外键/0 业务 CHECK/0 触发器/0 生成列）；
2. 配置并注入 `services/system` 邮件凭据密钥环 `MailKeyring`（或密钥环文件）；
3. 依次发布 `services/system` → `services/auth` → `services/gateway` → `Saber` 前端资源。
4. **回滚策略**：新增表与原有服务完全正交；若需回退，只需将租户 `channel_mode` 切回环境变量回退模式或回退应用二进制，禁止破坏性删表。

### 6.3 PostgreSQL 真实库验收清单与当前验证状态

- [ ] 空库执行 `000001`~`000024` 全量迁移成功，`verifyPostgreSQLArchitectureRedlines` 门禁通过（用例已在 `services/system/internal/server/mail_integration_test.go` 编写并通过 `-tags=integration` 编译，当前终端未导出 `BLADE_TEST_POSTGRES_DSN` 故自动跳过，待具备实库 DSN 环境执行）。
- [ ] 从 `000023` 存量库增量升级至 `000024` 成功，且与空库表结构及索引完全一致（同上，待实库 DSN 环境执行）。
- [ ] 并发启用双通道与并发建模板集成测试验证部分唯一索引 `uq_mail_channel_active` / `uq_mail_template_scene` 与 `revision` 乐观锁正确拦截冲突（SQLite 领域单测已全通过，PG 18 实库断言已写入 `mail_integration_test.go`，待实库 DSN 环境执行）。

---

## 7. 变更记录

| 日期 | 版本 | 变更内容 | 原因 | 迁移影响 | 修改人 |
| --- | --- | --- | --- | --- | --- |
| `2026-12-06` | `0.1` | 初稿：规划 `000024` 迁移与 5 张邮件中心新表及菜单种子 | 支撑 `REQ-2026-045` 规划 | 新增 `000024` | Antigravity |
| `2026-12-06` | `0.2` | 对齐实际落盘 `000024` 超管 `blade_role_menu` 种子号段（`...760001..6`）、`migrateverify` 表清单登记、关联 `TEST-REQ-2026-045` 及记录 PG 18 集成测试编译跳过现状 | `BE-01`/`BE-06` 实现与核验同步 | 无新增迁移文件 | Antigravity |
