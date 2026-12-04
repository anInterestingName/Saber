# 服务商退款策略、买家充值退款审核与工作台定向通知数据库设计文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 模块/实体 | Commerce 支付商户与退款审核、商品/订单消费留痕、Desk 个人定向收件箱与订阅偏好 |
| 设计编号 | `DB-REQ-2026-042` |
| 关联需求 | [REQ-2026-042](../requirements/REQ-2026-042-commerce-refund-review-and-revocation.md) |
| 关联详细设计 | [DESIGN-REQ-2026-042](../design/DESIGN-REQ-2026-042-commerce-refund-review-and-revocation.md) |
| 目标版本/迭代 | Phase 1：`go-blade` PostgreSQL `000020_commerce_refund_review_and_inbox.up.sql`；Phase 2：`000021_commerce_order_revocation.up.sql`（规划边界） |
| 文档状态 | 待评审 |
| 设计负责人 | Antigravity |
| 评审人 | 后端 / 数据库 / 测试（待指定） |
| 最后更新日期 | `2026-12-05` |

---

## 2. 设计摘要与数据归属

### 2.1 设计摘要

- **设计目标**：为 Phase 1 建立符合 `go-blade/AGENTS.md §3.5` 的 PostgreSQL 持久化结构，支撑服务商实例级退款策略开关、买家申请/撤销与运营审核三态扩展、商品可退标识快照与消费留痕采集，以及 `services/desk` 多运营个人定向通知与单人闭环全员消红点。
- **变更范围**：
  - 新增 2 张 Desk 租户+用户级表：`blade_desk_inbox`、`blade_desk_notification_preference`。
  - 扩展 6 张 Commerce 存量表：`blade_commerce_payment_merchant`、`blade_commerce_payment_refund`、`blade_commerce_product`、`blade_commerce_order_item`、`blade_commerce_delivery`、`blade_commerce_entitlement`。
  - 同步更新 `services/commerce/internal/schema/postgres_manifest.json`（覆盖上述 6 张 Commerce 表的列、约束、索引摘要校验）。
- **范围外（Phase 1 不落库）**：不创建 Phase 2 的兑换单撤回任务表、VPN 撤回记录表或 `commerce:order:revoke` 菜单权限种子；不在 Phase 1 变更 `blade_commerce_asset_entry`、`blade_commerce_card` 或 `blade_notice`。
- **迁移号避让说明**：截至 `2026-12-05`，`go-blade/deploy/sql/postgresql/migrations/` 已落盘基线为 `000018_commerce_payment_merchant_notify_url.up.sql`，并行需求 [REQ-2026-041](../requirements/REQ-2026-041-commerce-recharge-promo.md) 预留了 `000019_commerce_recharge_promo`。本文档将 Phase 1 迁移编号规划为 `000020_commerce_refund_review_and_inbox.up.sql`（Phase 2 规划为 `000021`）；若实际合入顺序早于 `000019`，实施工单 `P1-BE-01` 时按合入顺序顺取最新递增编号即可。

### 2.2 数据归属

| 实体/表 | 归属 | 隔离键 | 上下文来源 | 说明 |
| --- | --- | --- | --- | --- |
| `blade_desk_inbox` | 租户+用户级业务表 | `tenant_id`, `recipient_user_id` | `BladeClaims` / 机器调用上下文 | 严格隔离普通用户与订阅运营个人消息 |
| `blade_desk_notification_preference` | 租户+用户级配置表 | `tenant_id`, `user_id` | `BladeClaims` | 个人通知订阅偏好，缺省无行视同开启站内通知 |
| `blade_commerce_payment_merchant` | 租户级配置表 | `tenant_id` | 经营租户上下文 | 商户退款开关 `allow_refund`、`allow_user_refund` |
| `blade_commerce_payment_refund` | 租户级资金事实表 | `tenant_id` | 经营租户与买家/运营上下文 | 扩展审核态、发起方、占分模式、乐观修订 |
| `blade_commerce_product` | 租户级目录表 | `tenant_id` | 经营租户上下文 | 新增 `refundable`（默认 `false`） |
| `blade_commerce_order_item` | 租户级成交快照表 | `tenant_id` | 经营租户上下文 | 下单快照 `refundable` |
| `blade_commerce_delivery` | 租户级交付事实表 | `tenant_id` | 经营租户上下文 | 卡密首次查看时间 `first_viewed_at` |
| `blade_commerce_entitlement` | 租户级权益表 | `tenant_id` | 经营租户上下文 | 资料首次下载时间与累计下载次数 |

### 2.3 变更清单

| 表名 | 作用 | 变更类型 | 租户级 | 说明 |
| --- | --- | --- | :---: | --- |
| `blade_desk_inbox` | 工作台定向收件箱 | 新增 | 是 | 持久化个人待办/结果通知及协同处理态 |
| `blade_desk_notification_preference` | 个人通知订阅偏好 | 新增 | 是 | 按事件类型配置站内推送开关，预留邮件字段 |
| `blade_commerce_payment_merchant` | 支付服务商 | 修改 | 是 | 新增 `allow_refund`、`allow_user_refund` 及联动 CHECK |
| `blade_commerce_payment_refund` | 充值退款单 | 修改 | 是 | 新增审核态、发起方、占分模式、审批元数据、修订号及局部索引 |
| `blade_commerce_product` | 商城商品 | 修改 | 是 | 新增 `refundable`（默认 `false`） |
| `blade_commerce_order_item` | 兑换订单项快照 | 修改 | 是 | 新增 `refundable` 快照 |
| `blade_commerce_delivery` | 逐份交付事实 | 修改 | 是 | 新增卡密首次查看时间 `first_viewed_at` |
| `blade_commerce_entitlement` | 资料下载权益 | 修改 | 是 | 新增 `first_downloaded_at` 与 `download_count` |

---

## 3. 数据模型

### 3.1 实体关系图（Phase 1）

~~~mermaid
erDiagram
    PAYMENT_MERCHANT ||--o{ PAYMENT_ORDER : "processes"
    RECHARGE_ORDER ||--|| PAYMENT_ORDER : "settles_via"
    PAYMENT_ORDER ||--o{ PAYMENT_REFUND : "refunds"
    RECHARGE_ORDER }o--|| ASSET_ACCOUNT : "credits_to"
    PAYMENT_REFUND ||--o| ASSET_ENTRY : "holds_and_releases"

    PRODUCT ||--o{ ORDER_ITEM : "snapshots_refundable"
    ORDER_ITEM ||--o{ DELIVERY : "delivers"
    ORDER_ITEM ||--o| ENTITLEMENT : "grants"

    DESK_INBOX }o--|| PAYMENT_REFUND : "tracks_biz_id"
    DESK_PREFERENCE }o--|| DESK_INBOX : "controls_delivery"

    PAYMENT_MERCHANT {
        bigint id PK
        varchar channel
        boolean allow_refund
        boolean allow_user_refund
        varchar tenant_id
    }
    PAYMENT_REFUND {
        bigint id PK
        bigint payment_id FK
        varchar initiator_type
        varchar hold_mode
        varchar state
        bigint revision
        varchar tenant_id
    }
    DESK_INBOX {
        bigint id PK
        bigint recipient_user_id
        varchar event_type
        varchar biz_type
        bigint biz_id
        varchar action_status
        boolean is_read
        varchar tenant_id
    }
    DESK_PREFERENCE {
        bigint id PK
        bigint user_id
        varchar event_type
        boolean inbox_enabled
        boolean email_enabled
        varchar tenant_id
    }
~~~

### 3.2 关系说明

| 关系 | 基数 | 约束 | 归档/删除行为 |
| --- | --- | --- | --- |
| `blade_commerce_payment_order -> blade_commerce_payment_refund` | 1:N | 复合外键 `(tenant_id, payment_id, merchant_id)`；部分唯一索引 `uq_c_payment_refund_active` 限制单笔支付仅 1 条非终止态退款单 | 资金事实永不物理删除 |
| `blade_commerce_payment_refund -> blade_commerce_asset_entry` | 1:0..2 | `hold_entry_id` 对应 `REFUND_HOLD`，`release_entry_id` 对应 `REFUND_RELEASE` | 账本不可变冲正 |
| `blade_desk_inbox` 与 `payment_refund` | N:1（逻辑关联） | 跨库/跨服务边界，通过 `(biz_type, biz_id)` 弱引用，不建跨库外键；按 `(tenant_id, recipient_user_id, event_type, biz_type, biz_id)` 唯一去重 | 支持逻辑软删除或归档保留 |

---

## 4. 表结构设计（Phase 1）

### 4.1 `blade_desk_inbox` 表（新增）

- **中文名称**：工作台个人定向通知收件箱
- **表职责**：存储发往特定用户（运营待审工单、买家审批结果）的持久化通知记录及协同归档状态。
- **归属**：租户级 + 接收人个人级
- **普通查询**：默认过滤 `tenant_id = ? AND recipient_user_id = ? AND is_deleted = 0`；待办视图叠加 `action_status = 'OPEN'`。
- **字段物理顺序**（严格遵循 `id → 核心业务字段 → tenant_id → 基础元数据`）：

| 序号 | 字段 | 类型 | 可空 | 默认值 | 说明 |
| ---: | --- | --- | :---: | --- | --- |
| 1 | `id` | `BIGINT` | 否 | 无 | 雪花主键 |
| 2 | `recipient_user_id` | `BIGINT` | 否 | 无 | 接收人用户 ID |
| 3 | `event_type` | `VARCHAR(48) COLLATE "C"` | 否 | 无 | 事件类型：`PAYMENT_REFUND_PENDING` / `PAYMENT_REFUND_RESULT` |
| 4 | `biz_type` | `VARCHAR(32) COLLATE "C"` | 否 | 无 | 业务实体类型：`PAYMENT_REFUND` |
| 5 | `biz_id` | `BIGINT` | 否 | 无 | 关联业务单据 ID（退款单 `id`） |
| 6 | `title` | `VARCHAR(200)` | 否 | 无 | 通知标题（脱敏纯文本） |
| 7 | `summary` | `VARCHAR(500)` | 否 | `''` | 通知摘要（脱敏纯文本，不含商户号或卡密） |
| 8 | `action_url` | `VARCHAR(256) COLLATE "C"` | 否 | `''` | 点击跳转路由（如 `/commerce/orders?tab=refund-review&refund_id=...`） |
| 9 | `action_status` | `VARCHAR(16) COLLATE "C"` | 否 | `'OPEN'` | 协同态：`OPEN` / `HANDLED` / `INFO` |
| 10 | `handled_by` | `BIGINT` | 是 | `NULL` | 闭环处理人用户 ID（买家撤销可为 `0` 或买家 ID） |
| 11 | `handled_by_name` | `VARCHAR(100)` | 否 | `''` | 处理人展示名快照 |
| 12 | `handled_at` | `TIMESTAMP(3) WITHOUT TIME ZONE` | 是 | `NULL` | 闭环归档 UTC 时间 |
| 13 | `handle_result` | `VARCHAR(32) COLLATE "C"` | 否 | `''` | 处理结论：`APPROVED` / `REJECTED` / `BUYER_CANCELLED` |
| 14 | `is_read` | `BOOLEAN` | 否 | `false` | 是否已读 |
| 15 | `read_time` | `TIMESTAMP(3) WITHOUT TIME ZONE` | 是 | `NULL` | 首次已读 UTC 时间 |
| 16 | `channel_mask` | `SMALLINT` | 否 | `1` | 已触发通道位掩码（`1=INBOX`，预留 `2=EMAIL`） |
| 17 | `tenant_id` | `VARCHAR(12) COLLATE "C"` | 否 | 无 | 所属租户编号 |
| 18 | `create_user` | `BIGINT` | 否 | `0` | 创建人（系统投递写 `0`） |
| 19 | `create_dept` | `BIGINT` | 否 | `0` | 创建时部门 |
| 20 | `create_time` | `TIMESTAMP(3) WITHOUT TIME ZONE` | 否 | 无 | 创建时间（UTC 毫秒） |
| 21 | `update_user` | `BIGINT` | 否 | `0` | 最近修改人 |
| 22 | `update_time` | `TIMESTAMP(3) WITHOUT TIME ZONE` | 否 | 无 | 最近修改时间（UTC 毫秒） |
| 23 | `status` | `SMALLINT` | 否 | `1` | 业务状态（`1` 有效） |
| 24 | `is_deleted` | `SMALLINT` | 否 | `0` | 逻辑删除标记（`0` 正常、`1` 已删除） |

- **约束**：

| 名称 | 类型 | 字段/表达式 | 说明 |
| --- | --- | --- | --- |
| `pk_desk_inbox` | PRIMARY KEY | `id` | 主键（`CHECK (id > 0)`） |
| `uq_desk_inbox_idempotent` | UNIQUE | `(tenant_id, recipient_user_id, event_type, biz_type, biz_id)` | 同一接收人同一事件仅落库一次 |
| `ck_desk_inbox_tenant` | CHECK | `tenant_id <> '' AND tenant_id = btrim(tenant_id)` | 租户键非空且无首尾空白 |
| `ck_desk_inbox_recipient` | CHECK | `recipient_user_id > 0 AND biz_id > 0` | 接收人与业务主键有效 |
| `ck_desk_inbox_event` | CHECK | `event_type IN ('PAYMENT_REFUND_PENDING','PAYMENT_REFUND_RESULT')` | 限制已知事件域 |
| `ck_desk_inbox_action_status` | CHECK | `action_status IN ('OPEN','HANDLED','INFO')` | 协同状态约束 |
| `ck_desk_inbox_read` | CHECK | `is_read = (read_time IS NOT NULL)` | 已读标记与时间一致 |
| `ck_desk_inbox_handled` | CHECK | `(action_status = 'HANDLED') = (handled_at IS NOT NULL)` | 已处理时间一致性 |
| `ck_desk_inbox_meta` | CHECK | `status = 1 AND is_deleted IN (0, 1) AND channel_mask >= 1` | 元数据范围 |

- **索引**：

| 索引名 | 字段/表达式 | 唯一 | 适用查询 |
| --- | --- | :---: | --- |
| `ix_desk_inbox_recipient_list` | `(tenant_id, recipient_user_id, is_deleted, create_time DESC, id DESC)` | 否 | 个人通知分页查询 |
| `ix_desk_inbox_unread` | `(tenant_id, recipient_user_id, action_status) WHERE is_deleted = 0 AND is_read = false` | 否 | 顶栏未读数与待处理计数统计 |
| `ix_desk_inbox_open_biz` | `(tenant_id, biz_type, biz_id) WHERE is_deleted = 0 AND action_status = 'OPEN'` | 否 | 单人审批或买家撤销后批量消红点归档 |

---

### 4.2 `blade_desk_notification_preference` 表（新增）

- **中文名称**：工作台个人通知订阅偏好
- **表职责**：记录用户对各类定向事件通知的站内（及未来邮件）接收偏好；缺省无记录时按默认规则生效（`inbox_enabled = true, email_enabled = false`）。
- **归属**：租户级 + 用户个人级
- **字段物理顺序**：

| 序号 | 字段 | 类型 | 可空 | 默认值 | 说明 |
| ---: | --- | --- | :---: | --- | --- |
| 1 | `id` | `BIGINT` | 否 | 无 | 雪花主键 |
| 2 | `user_id` | `BIGINT` | 否 | 无 | 订阅用户 ID |
| 3 | `event_type` | `VARCHAR(48) COLLATE "C"` | 否 | 无 | 事件类型（`PAYMENT_REFUND_PENDING` / `PAYMENT_REFUND_RESULT`） |
| 4 | `inbox_enabled` | `BOOLEAN` | 否 | `true` | 是否开启工作台站内通知 |
| 5 | `email_enabled` | `BOOLEAN` | 否 | `false` | 预留邮件通知开关（Phase 1 固定仅存储） |
| 6 | `tenant_id` | `VARCHAR(12) COLLATE "C"` | 否 | 无 | 所属租户编号 |
| 7 | `create_user` | `BIGINT` | 否 | `0` | 创建人 |
| 8 | `create_dept` | `BIGINT` | 否 | `0` | 创建时部门 |
| 9 | `create_time` | `TIMESTAMP(3) WITHOUT TIME ZONE` | 否 | 无 | 创建时间（UTC 毫秒） |
| 10 | `update_user` | `BIGINT` | 否 | `0` | 最近修改人 |
| 11 | `update_time` | `TIMESTAMP(3) WITHOUT TIME ZONE` | 否 | 无 | 最近修改时间（UTC 毫秒） |
| 12 | `status` | `SMALLINT` | 否 | `1` | 业务状态（`1` 有效） |
| 13 | `is_deleted` | `SMALLINT` | 否 | `0` | 逻辑删除标记（`0` 正常） |

- **约束与索引**：

| 名称 | 类型 | 字段/表达式 | 说明 |
| --- | --- | --- | --- |
| `pk_desk_notif_pref` | PRIMARY KEY | `id` | 主键（`CHECK (id > 0)`） |
| `uq_desk_notif_pref_user_event` | UNIQUE | `(tenant_id, user_id, event_type)` | 租户内每人每事件唯一配置 |
| `ck_desk_notif_pref_user` | CHECK | `user_id > 0 AND tenant_id <> '' AND tenant_id = btrim(tenant_id)` | 主体非空校验 |
| `ck_desk_notif_pref_event` | CHECK | `event_type IN ('PAYMENT_REFUND_PENDING','PAYMENT_REFUND_RESULT')` | 限制事件类型 |
| `ck_desk_notif_pref_meta` | CHECK | `status = 1 AND is_deleted = 0` | 元数据范围 |

---

### 4.3 已有表变更清单（Phase 1）

#### 4.3.1 `blade_commerce_payment_merchant`

| 变更 | 对象 | 变更前 | 变更后 | 数据影响 |
| --- | --- | --- | --- | --- |
| 新增列 | `allow_refund` | 无 | `BOOLEAN NOT NULL DEFAULT false` | 存量及新建商户统一默认 `false` |
| 新增列 | `allow_user_refund` | 无 | `BOOLEAN NOT NULL DEFAULT false` | 存量及新建商户统一默认 `false` |
| 新增约束 | `ck_c_payment_merchant_refund_policy` | 无 | `CHECK ((channel <> 'EPAY' OR (NOT allow_refund AND NOT allow_user_refund)) AND (NOT allow_user_refund OR allow_refund))` | 强保证 `EPAY` 双关且 `allow_user_refund => allow_refund` |

#### 4.3.2 `blade_commerce_payment_refund`

| 变更 | 对象 | 变更前 | 变更后 | 数据影响 |
| --- | --- | --- | --- | --- |
| 新增列 | `initiator_type` | 无 | `VARCHAR(16) COLLATE "C" NOT NULL DEFAULT 'ADMIN'` | 存量统一回填 `'ADMIN'` |
| 新增列 | `hold_mode` | 无 | `VARCHAR(16) COLLATE "C" NOT NULL DEFAULT 'NONE'` | 存量按 `hold_entry_id` 与 `recharge_order.credit_state` 精确回填 |
| 新增列 | `revision` | 无 | `BIGINT NOT NULL DEFAULT 1` | 乐观锁并发审批版本号 |
| 新增列 | `reviewed_by` | 无 | `BIGINT NULL DEFAULT NULL` | 审批运营用户 ID（非 `PENDING_REVIEW` 前运营直退为空） |
| 新增列 | `reviewed_at` | 无 | `TIMESTAMP(3) WITHOUT TIME ZONE NULL DEFAULT NULL` | 审批完成 UTC 时间 |
| 新增列 | `review_note` | 无 | `VARCHAR(500) NOT NULL DEFAULT ''` | 审批备注或驳回原因（向买家展示） |
| 新增列 | `cancelled_at` | 无 | `TIMESTAMP(3) WITHOUT TIME ZONE NULL DEFAULT NULL` | 买家主动撤销 UTC 时间 |
| 替换约束 | `state` 相关 CHECK | `000012` 内联匿名 CHECK（仅 6 态及对应 `hold_entry_id`/`refunded_at` 限制） | 先通过 `pg_constraint` 动态定位并移除旧 `state` / `hold_entry_id` / `release_entry_id` 匿名 CHECK，再建显式命名约束：<br>1. `ck_c_payment_refund_state CHECK (state IN ('PENDING_REVIEW','REJECTED','CANCELLED','NEEDS_REVIEW','PENDING','UNKNOWN','RESTORE_PENDING','SUCCEEDED','FAILED'))`<br>2. `ck_c_payment_refund_initiator CHECK (initiator_type IN ('ADMIN','USER'))`<br>3. `ck_c_payment_refund_hold_mode CHECK (hold_mode IN ('NONE','POINTS','CREDIT_PAUSE'))`<br>4. `ck_c_payment_refund_revision CHECK (revision > 0)`<br>5. `ck_c_payment_refund_hold_consistency CHECK ((hold_mode = 'POINTS') = (hold_entry_id IS NOT NULL))`<br>6. `ck_c_payment_refund_succeeded CHECK ((state = 'SUCCEEDED') = (refunded_at IS NOT NULL))`<br>7. `ck_c_payment_refund_release CHECK ((state IN ('FAILED','REJECTED','CANCELLED') AND hold_entry_id IS NOT NULL) = (release_entry_id IS NOT NULL))`<br>8. `ck_c_payment_refund_restore CHECK (state <> 'RESTORE_PENDING' OR hold_entry_id IS NOT NULL)`<br>9. `ck_c_payment_refund_needs_review CHECK (state <> 'NEEDS_REVIEW' OR (hold_entry_id IS NULL AND initiator_type = 'ADMIN'))`<br>10. `ck_c_payment_refund_cancel CHECK ((state = 'CANCELLED') = (cancelled_at IS NOT NULL))`<br>11. `ck_c_payment_refund_review CHECK ((state <> 'REJECTED') OR (reviewed_at IS NOT NULL AND reviewed_by IS NOT NULL AND btrim(review_note) <> ''))` | 存量行在 `hold_mode` 回填后再施加，全部满足；**必须注意**：在测试中如旧匿名约束名由 PG 自动生成（如 `blade_commerce_payment_refund_state_check`、`blade_commerce_payment_refund_check` 等），迁移脚本应使用 `DO $$ ... FOR r IN SELECT conname FROM pg_constraint WHERE conrelid = 'blade_commerce_payment_refund'::regclass AND contype = 'c' AND (pg_get_constraintdef(oid) LIKE '%NEEDS_REVIEW%' OR pg_get_constraintdef(oid) LIKE '%RESTORE_PENDING%' OR pg_get_constraintdef(oid) LIKE '%release_entry_id%' OR pg_get_constraintdef(oid) LIKE '%refunded_at%') LOOP EXECUTE ...` 精确清理 |
| 重建索引 | `uq_c_payment_refund_active` | `WHERE state <> 'FAILED'` | `DROP INDEX uq_c_payment_refund_active; CREATE UNIQUE INDEX uq_c_payment_refund_active ON blade_commerce_payment_refund (tenant_id, payment_id) WHERE state NOT IN ('FAILED','REJECTED','CANCELLED');` | 允许驳回后重提或撤销后再建新记录 |
| 新增索引 | `ix_c_payment_refund_review` | 无 | `CREATE INDEX ix_c_payment_refund_review ON blade_commerce_payment_refund (tenant_id, state, create_time DESC, id DESC) WHERE state = 'PENDING_REVIEW';` | 加速运营审核待办列表查询 |

#### 4.3.3 `blade_commerce_product` 与 `blade_commerce_order_item`

| 表名 | 新增字段 | 类型与默认值 | 数据影响 |
| --- | --- | --- | --- |
| `blade_commerce_product` | `refundable` | `BOOLEAN NOT NULL DEFAULT false` | 全品类存量与新建默认不可退 |
| `blade_commerce_order_item` | `refundable` | `BOOLEAN NOT NULL DEFAULT false` | 存量历史订单保持 `false`，新订单写入下单时刻商品值 |

#### 4.3.4 `blade_commerce_delivery` 与 `blade_commerce_entitlement`

| 表名 | 变更 | 定义 | 说明 |
| --- | --- | --- | --- |
| `blade_commerce_delivery` | 新增列 + CHECK | `first_viewed_at TIMESTAMP(3) WITHOUT TIME ZONE NULL DEFAULT NULL`；`CONSTRAINT ck_c_delivery_first_viewed CHECK (delivery_type = 'CARD' OR first_viewed_at IS NULL)` | 首次解密卡密时写入，非卡密恒为 `NULL` |
| `blade_commerce_entitlement` | 新增列 + CHECK | `first_downloaded_at TIMESTAMP(3) WITHOUT TIME ZONE NULL DEFAULT NULL`、`download_count INTEGER NOT NULL DEFAULT 0`；`CONSTRAINT ck_c_entitlement_download CHECK (download_count >= 0 AND (download_count = 0) = (first_downloaded_at IS NULL))` | 首次下载写入时间，每次签名下载原子递增次数 |

---

## 5. 数据访问与业务不变量

### 5.1 关键查询与写入

| 操作 | 条件/字段 | 排序/约束 | 说明 |
| --- | --- | --- | --- |
| 买家申请充值退款 | 锁 `recharge_order` → 校验商户开关/30天/驳回次数 `<1` /撤销防刷 `<5` / 活跃单数 `0` → 锁 `asset_account` | `uq_c_payment_refund_active` 唯一保护 | 每次提交生成新雪花 `refund.id`，避免账本 `source_id` 唯一索引冲突 |
| 运营审批/买家撤销 | 锁 `recharge_order` → 锁 `payment_refund` → 条件更新 `revision` | `WHERE id = ? AND state = 'PENDING_REVIEW' AND revision = ?` | 仅首个成功者可改变状态，彻底防并发重复审批或撤销与审批竞态 |
| 工作台收件箱分页 | `tenant_id = ? AND recipient_user_id = ? AND is_deleted = 0`（可选 `action_status = 'OPEN'`） | `create_time DESC, id DESC` | 个人视图强隔离 |
| 多运营协同消除红点 | `tenant_id = ? AND biz_type = 'PAYMENT_REFUND' AND biz_id = ? AND action_status = 'OPEN'` | 批量更新为 `HANDLED`、`is_read = true`、`read_time = COALESCE(read_time, now)` | 单人处理后全员在线/离线运营同时消红点 |

### 5.2 锁序与跨表事务不变量

1. **统一防死锁加锁顺序**：凡同时涉及充值单、积分账户与退款单的写事务（买家申请、买家撤销、运营审批、运营直退、`refund_worker`），严格遵循 **`blade_commerce_recharge_order`（`FOR UPDATE`） → `blade_commerce_asset_account`（`FOR UPDATE`） → `blade_commerce_payment_refund`（`FOR UPDATE`）** 的全局锁序。
2. **与 `REQ-2026-041`（充值优惠码）的兼容性**：充值退款金额与积分始终以 `blade_commerce_recharge_order.amount_fen`（实付金额）和 `points`（实得总积分）为准；本需求不改动 `amount_fen`/`points` 语义，亦不触碰优惠码核销表，双方迁移可独立按序合入。
3. **与 `postgres_manifest.json` 的强同步**：`services/commerce/internal/schema/postgres.go` 的 `VerifyPostgreSQL` 在服务就绪探针/迁移校验时核对 `postgresCommerceTables`（27 张 `blade_commerce_*` 表）的列、约束与索引 SHA-256 摘要，因此 `000020` 迁移落地时必须同步刷新 `postgres_manifest.json` 并保证空库全量迁移与 `000018 → 000020` 升级后的定义摘要完全一致。

---

## 6. 迁移设计（`000020_commerce_refund_review_and_inbox.up.sql`）

### 6.1 迁移信息与执行步骤

| 项目 | 内容 |
| --- | --- |
| 目标文件名 | `deploy/sql/postgresql/migrations/000020_commerce_refund_review_and_inbox.up.sql` |
| 前置版本 | `000018`（或已合入 `000019_commerce_recharge_promo` 后的版本） |
| 影响表 | Desk 新增 2 表；Commerce 改 6 表 |
| 是否锁表 | `ALTER TABLE` 对 `blade_commerce_payment_merchant`、`payment_refund`、`product`、`order_item`、`delivery`、`entitlement` 产生短暂 `ACCESS EXCLUSIVE` 锁；重建局部索引使用普通事务内 `DROP/CREATE INDEX`（表规模可控，安排在低峰维护窗口） |

1. 事务内新建 `blade_desk_inbox` 与 `blade_desk_notification_preference` 及其约束、索引。
2. 扩展 `blade_commerce_payment_merchant` 列并添加 `ck_c_payment_merchant_refund_policy`。
3. 扩展 `blade_commerce_payment_refund` 新增列（先允许默认填充）。
4. **回填存量 `hold_mode`**：
   - `hold_entry_id IS NOT NULL` → `hold_mode = 'POINTS'`；
   - `hold_entry_id IS NULL` 且关联 `blade_commerce_recharge_order.credit_state IN ('REFUND_HELD','CANCELLED')` → `hold_mode = 'CREDIT_PAUSE'`；
   - 其余保留 `'NONE'`。
5. 动态移除 `blade_commerce_payment_refund` 旧状态机 CHECK 约束，添加 11 条显式命名约束，并重建 `uq_c_payment_refund_active` 与新增 `ix_c_payment_refund_review`。
6. 扩展 `blade_commerce_product`、`blade_commerce_order_item`、`blade_commerce_delivery`、`blade_commerce_entitlement` 列与约束。

### 6.2 数据回填与初始化

- **是否涉及已有数据**：是，仅 `blade_commerce_payment_refund.hold_mode` 依据既有 `hold_entry_id` 与 `recharge_order.credit_state` 确定性回填；商户 `allow_refund` / `allow_user_refund` 与商品 `refundable` 均保持安全默认值 `false`，`blade_desk_notification_preference` 缺省即视为开启，无需人工回填。
- **幂等与失败恢复**：整份迁移包裹在单事务中（`migration.Runner.Up`），失败自动回滚不留半成品；与旧版 Commerce 同维护窗口停机升级（因 `postgres_manifest.json` 摘要变更，旧版就绪探针会拒绝运行）。

### 6.3 回滚与恢复策略

- **是否可 downgrade**：不支持自动向下回滚（遵循 `go-blade/AGENTS.md §3.5.6` 向前修正原则）。
- **上线前保护**：维护窗口开始前保留数据库冷备/快照；若迁移前发现异常，回滚至迁移前备份；已开放买家提交审核单后，通过关闭商户 `allow_user_refund` / `allow_refund` 开关止损并向前修正。

---

## 7. Phase 2 持久化边界预览（规划态，`000021_commerce_order_revocation.up.sql`）

Phase 2 将另立迁移文件实施，**Phase 1 严禁提前建空表或提前放开状态约束**：

1. **`blade_commerce_card`**：替换 `ck_c_card_1` 与 `ck_c_card_3`，新增 `status = 4`（已作废，须同时满足 `order_item_id IS NOT NULL AND sold_time IS NOT NULL` 且不可逆转为 `1`/`3`）。
2. **`blade_commerce_entitlement`**：替换 `ck_c_entitlement_2`，支持 `status IN (1, 2)`（`2` 表示已撤销，禁止再次签名下载）。
3. **新增 `blade_commerce_order_revocation`**：记录运营兑换单撤回任务（`id`、`order_id`、`order_item_id`、`settlement_id`、`delivery_type`、`state` [`REVOKING`/`REVOKED`/`FAILED`]、`reason`、`policy_override boolean`、`reversal_entry_id`、`operator_id`、`request_id`、`tenant_id` 及标准元数据），租户内 `(tenant_id, order_id)` 非 `FAILED` 唯一。
4. **新增 `blade_vpn_revocation`（VPN 服务域）**：记录固定 `revocation_id` 幂等撤回任务、履约原形态（预约/新开通/直接续期）、回滚前快照与面板写入确认态。
5. **`blade_menu` 权限动作种子**：在「订单管理」（父节点 `1123598815738681004`）下新增雪花 ID `1123598815738681430`（`commerce_order_revoke` / `commerce:order:revoke`，避让 `REQ-2026-041` 的 `1420`–`1424`），不自动授予存量普通角色，由租户管理员显式分配。

---

## 8. 敏感字段与测试验证清单

### 8.1 敏感字段边界

| 字段 | 存储方式 | 响应返回 | 日志记录 |
| --- | --- | --- | --- |
| `blade_desk_inbox.title` / `summary` | 纯文本（禁止含密钥、卡密明文、手机号或内部风控差额） | 仅返回给 `recipient_user_id` 本人 | 仅记录事件类型与收件人数量 |
| `blade_commerce_payment_refund.review_note` | 纯文本 | 运营与订单本人可读 | 禁止记录支付凭据 |

### 8.2 结构与迁移验证清单（供 `P1-BE-01` 执行）

- [ ] `blade_desk_inbox` 与 `blade_desk_notification_preference` 列物理顺序严格满足 `id → 核心业务字段 → tenant_id → 基础元数据`。
- [ ] `blade_commerce_payment_merchant` 的 `EPAY` 强制双 `false` 约束与 `allow_user_refund => allow_refund` CHECK 拦截生效。
- [ ] `blade_commerce_payment_refund` 存量回填后全部新老 CHECK 生效；同支付单允许 1 条 `REJECTED`/`CANCELLED` 后再建新 `PENDING_REVIEW` 单，但禁止两条同时处于 `PENDING_REVIEW` 或 `PENDING`。
- [ ] 真实 PostgreSQL 18 空库执行 `000001..000020` 与从 `000018` 存量升级至 `000020` 后，`VerifyPostgreSQL` 对 27 张 `blade_commerce_*` 表的摘要 100% 一致。

---

## 9. 变更记录

| 日期 | 版本 | 变更内容 | 原因 | 迁移影响 | 修改人 |
| --- | --- | --- | --- | --- | --- |
| `2026-12-05` | `0.1` | 初稿：Phase 1 完整数据库设计与 Phase 2 持久化边界预览 | 配合 `REQ-2026-042` 冻结 `000020` 表结构与迁移策略 | 新增 `000020` 规划并避让 `000019` | Antigravity |
