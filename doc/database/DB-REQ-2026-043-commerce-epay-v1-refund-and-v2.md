# 易支付 V1 退款协议完善与易支付 V2 完整标准协议接入数据库设计文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 模块/实体 | Commerce 支付服务商、支付绑定、支付订单与充值退款单 |
| 设计编号 | `DB-REQ-2026-043` |
| 文档版本 | `0.2` |
| 关联需求 | [REQ-2026-043](../requirements/REQ-2026-043-commerce-epay-v1-refund-and-v2.md) |
| 关联详细设计 | [DESIGN-REQ-2026-043](../design/DESIGN-REQ-2026-043-commerce-epay-v1-refund-and-v2.md) |
| 关联测试 | [TEST-REQ-2026-043](../test/TEST-REQ-2026-043-commerce-epay-v1-refund-and-v2.md) |
| 目标版本/迭代 | `go-blade` PostgreSQL `000021_commerce_epay_v1_refund_and_v2.up.sql`（已落盘并在 PG 18 完成空库与升级验证） |
| 文档状态 | 开发中 |
| 设计负责人 | Antigravity |
| 评审人 | 后端 / 数据库 / 测试（待指定） |
| 最后更新日期 | `2026-12-05` |

---

## 2. 设计摘要与数据归属

### 2.1 设计摘要

- **设计目标**：遵循 `go-blade/AGENTS.md §3.5` 持久化规范，为易支付 V1（`EPAY`）开放商户级退款策略并建立防重发后的人工核实结案（`MANUAL_CONFIRM`）审计模型，同时在商户、绑定、订单与凭据链路完整容纳易支付 V2（`EPAY_V2`）标准通道。
- **变更范围**：
  - 修改 4 张 Commerce 存量表约束/列：`blade_commerce_payment_merchant`、`blade_commerce_payment_binding`、`blade_commerce_payment_order`、`blade_commerce_payment_refund`。
  - 同步更新 `services/commerce/internal/schema/postgres_manifest.json` 摘要并在真实 PostgreSQL 验证空库初始化与存量升级一致。
- **范围外（不涉及结构变更）**：
  - `blade_desk_inbox` 与 `blade_desk_notification_preference`：**不改表**。V1 人工核实待办通知直接复用既有 `event_type IN ('PAYMENT_REFUND_PENDING', 'PAYMENT_REFUND_RESULT')`，通过独立 `biz_type = 'PAYMENT_REFUND_MANUAL'` 与初审通知隔离，避免触发 `uq_desk_inbox_idempotent` 唯一键冲突。
  - `blade_commerce_asset_entry`：**不改表**。人工核实结案继续复用既有 `REFUND_HOLD` 与 `REFUND_RELEASE` 账本分录与触发器校验。
  - `blade_commerce_payment_credential`：**不改表**。`channel` 列外键自动引用 `blade_commerce_payment_merchant (tenant_id, id, channel)`，天然支持 `EPAY_V2` 密文版本化存储。
- **迁移编号落盘情况**：已按实际合入顺序落盘为 `go-blade/deploy/sql/postgresql/migrations/000021_commerce_epay_v1_refund_and_v2.up.sql`（承接 `000020_commerce_refund_review_and_inbox.up.sql`），并同步更新 `services/commerce/internal/schema/postgres_manifest.json`；后续合入的 `REQ-2026-042 Phase 2` 迁移将按序顺延至 `000022`。

### 2.2 数据归属

| 实体/表 | 归属 | 隔离键 | 上下文来源 | 说明 |
| --- | --- | --- | --- | --- |
| `blade_commerce_payment_merchant` | 租户级配置表 | `tenant_id` | 经营租户上下文 | 扩展 `channel` 容纳 `EPAY_V2`、解除 `EPAY` 强制禁退 |
| `blade_commerce_payment_binding` | 租户级路由表 | `tenant_id` | 经营租户上下文 | 扩展 `channel` CHECK 允许绑定 `EPAY_V2` |
| `blade_commerce_payment_order` | 租户级交易表 | `tenant_id` | 经营租户上下文 | 扩展 `channel` CHECK 允许记录 `EPAY_V2` 支付单 |
| `blade_commerce_payment_refund` | 租户级资金事实表 | `tenant_id` | 经营租户与买家/运营上下文 | 扩展 `MANUAL_CONFIRM` 状态与人工核实结案 3 个审计列 |

### 2.3 变更清单

| 表名 | 作用 | 变更类型 | 租户级 | 说明 |
| --- | --- | --- | :---: | --- |
| `blade_commerce_payment_merchant` | 支付服务商 | 修改约束 | 是 | 支持 `EPAY_V2`、`gateway_url` 联动与移除 `EPAY` 禁退硬约束 |
| `blade_commerce_payment_binding` | 支付方式路由绑定 | 修改约束 | 是 | 允许绑定 `EPAY_V2` 到 `ALIPAY` / `WECHAT` |
| `blade_commerce_payment_order` | 支付单 | 修改约束 | 是 | 允许写入 `channel = 'EPAY_V2'` |
| `blade_commerce_payment_refund` | 充值退款单 | 加列 + 改约束 + 加索引 | 是 | 新增 `manual_resolved_*` 3 列、10 态 CHECK、`MANUAL_CONFIRM` 一致性约束与待核实索引 |

---

## 3. 数据模型

### 3.1 实体关系图

~~~mermaid
erDiagram
    PAYMENT_MERCHANT ||--o{ PAYMENT_CREDENTIAL : "stores_encrypted_keys"
    PAYMENT_MERCHANT ||--o{ PAYMENT_BINDING : "routes_method"
    PAYMENT_MERCHANT ||--o{ PAYMENT_ORDER : "settles_channel"
    PAYMENT_ORDER ||--o{ PAYMENT_REFUND : "refunds"
    PAYMENT_REFUND ||--o| ASSET_ENTRY : "holds_or_releases"

    PAYMENT_MERCHANT {
        bigint id PK
        varchar channel "ALIPAY|WECHAT|ALLINPAY|EPAY|EPAY_V2"
        varchar gateway_url "EPAY/EPAY_V2必填"
        boolean allow_refund "全渠道默认false"
        boolean allow_user_refund "allow_refund为true时可开"
        varchar tenant_id
    }
    PAYMENT_REFUND {
        bigint id PK
        bigint payment_id FK
        varchar state "新增 MANUAL_CONFIRM"
        varchar hold_mode "POINTS|CREDIT_PAUSE|NONE"
        bigint manual_resolved_by "人工结案运营ID"
        timestamp manual_resolved_at "人工结案时间"
        varchar manual_resolution_note "人工核实备注"
        bigint revision
        varchar tenant_id
    }
~~~

### 3.2 关系与触发器说明

| 对象 | 规则说明 |
| --- | --- |
| `blade_commerce_guard_payment_merchant_identity` | `000017` 定义的触发器校验 `(merchant_ref, app_ref, gateway_url)` 在存在订单或对账差异后不可修改。`EPAY_V2` 同样写入 `merchant_ref=pid`、`app_ref=Digest(gateway)`、`gateway_url`，现有触发器无需改写即天然生效。 |
| `uq_c_payment_refund_active` | `000020` 定义的部分唯一索引 `WHERE state NOT IN ('FAILED', 'REJECTED', 'CANCELLED')` 自动将 `MANUAL_CONFIRM` 视为活跃退款单，防止买家或运营在待人工核实期间重复创建第二笔退款单。 |
| `ix_c_payment_refund_check` | `000012` 定义的索引 `WHERE state IN ('PENDING','UNKNOWN','RESTORE_PENDING')` 自动排除 `MANUAL_CONFIRM`，保证后台 Worker 不会继续自动重试或轮询已转人工核实的退款单。 |

---

## 4. 表结构设计与约束变更

### 4.1 `blade_commerce_payment_merchant` 约束调整

1. **`blade_commerce_payment_merchant_channel_check`**：
   - 原约束：`CHECK (channel IN ('ALIPAY','WECHAT','ALLINPAY','EPAY'))`
   - 新约束：`CHECK (channel IN ('ALIPAY','WECHAT','ALLINPAY','EPAY','EPAY_V2'))`
2. **`blade_commerce_payment_merchant_gateway_check`**：
   - 原约束：`CHECK ((channel = 'EPAY') = (gateway_url <> ''))`
   - 新约束：`CHECK ((channel IN ('EPAY','EPAY_V2')) = (gateway_url <> ''))`
3. **`ck_c_payment_merchant_refund_policy`**：
   - 原约束：`CHECK ((channel <> 'EPAY' OR (NOT allow_refund AND NOT allow_user_refund)) AND (NOT allow_user_refund OR allow_refund))`
   - 新约束：`CHECK (NOT allow_user_refund OR allow_refund)`
   - 说明：全渠道存量记录仍保持既有的 `false` 默认值，新建记录表默认仍为 `false`，不存在破坏性数据修改。

### 4.2 `blade_commerce_payment_binding` 约束调整

- **`blade_commerce_payment_binding_check`**：
  - 原约束：`CHECK (channel IN (method,'ALLINPAY','EPAY'))`
  - 新约束：`CHECK (channel IN (method,'ALLINPAY','EPAY','EPAY_V2'))`

### 4.3 `blade_commerce_payment_order` 约束调整

- **`blade_commerce_payment_order_channel_method_check`**：
  - 原约束：`CHECK (channel IN (method,'ALLINPAY','EPAY'))`
  - 新约束：`CHECK (channel IN (method,'ALLINPAY','EPAY','EPAY_V2'))`

### 4.4 `blade_commerce_payment_refund` 增量结构与约束

#### 4.4.1 新增字段

| 字段 | 类型 | 可空 | 默认值 | 说明 |
| --- | --- | :---: | --- | --- |
| `manual_resolved_by` | `bigint` | 是 | `NULL` | 人工核实结案运营用户 ID（独立于初审 `reviewed_by`，不覆盖初审审计记录） |
| `manual_resolved_at` | `timestamp(3) without time zone` | 是 | `NULL` | 人工核实结案 UTC 时间 |
| `manual_resolution_note` | `varchar(500)` | 否 | `''` | 人工核实依据说明（确认结案时必填 1~500 字） |

#### 4.4.2 约束与索引调整

1. **`ck_c_payment_refund_state`**（重建）：
   - 合法值集合更新为 10 态：`('PENDING_REVIEW', 'REJECTED', 'CANCELLED', 'NEEDS_REVIEW', 'PENDING', 'UNKNOWN', 'MANUAL_CONFIRM', 'RESTORE_PENDING', 'SUCCEEDED', 'FAILED')`。
2. **`ck_c_payment_refund_manual_confirm`**（新增）：
   - `CHECK (state <> 'MANUAL_CONFIRM' OR (next_check_at IS NULL AND hold_mode IN ('POINTS', 'CREDIT_PAUSE')))`
   - 语义：进入人工核实态必须已停止自动调度（`next_check_at IS NULL`）且积分已可靠锁定（`POINTS` 冻结分录或 `CREDIT_PAUSE` 暂停入账）。
3. **`ck_c_payment_refund_manual_resolve`**（新增）：
   - `CHECK (((manual_resolved_by IS NULL) = (manual_resolved_at IS NULL)) AND ((manual_resolved_at IS NULL) = (btrim(manual_resolution_note) = '')) AND (manual_resolved_at IS NULL OR state IN ('SUCCEEDED', 'FAILED')))`
   - 语义：`manual_resolved_by`、`manual_resolved_at` 与非空 `manual_resolution_note` 三者必须同时为空或同时非空，且仅允许在最终结案态（`SUCCEEDED` / `FAILED`）存在。
4. **`ix_c_payment_refund_manual_confirm`**（新增局部索引）：
   - `CREATE INDEX ix_c_payment_refund_manual_confirm ON blade_commerce_payment_refund (tenant_id, create_time DESC, id DESC) WHERE state = 'MANUAL_CONFIRM';`
   - 用途：支撑「退款审核」列表按 `MANUAL_CONFIRM` 筛选与待核实计数统计。

---

## 5. 前向迁移 DDL（`000021_commerce_epay_v1_refund_and_v2.up.sql`）

> 以下 SQL 已由工单 `BE-01` 正式落盘于 `go-blade/deploy/sql/postgresql/migrations/000021_commerce_epay_v1_refund_and_v2.up.sql`，并同步更新 `services/commerce/internal/schema/postgres_manifest.json`。

~~~sql
-- 1. 扩展支付商户表：支持 EPAY_V2，允许 EPAY 与 EPAY_V2 按商户实例开启退款，保留双开关联动约束。
ALTER TABLE blade_commerce_payment_merchant
    DROP CONSTRAINT blade_commerce_payment_merchant_channel_check,
    DROP CONSTRAINT blade_commerce_payment_merchant_gateway_check,
    DROP CONSTRAINT ck_c_payment_merchant_refund_policy,
    ADD CONSTRAINT blade_commerce_payment_merchant_channel_check
        CHECK (channel IN ('ALIPAY', 'WECHAT', 'ALLINPAY', 'EPAY', 'EPAY_V2')),
    ADD CONSTRAINT blade_commerce_payment_merchant_gateway_check
        CHECK ((channel IN ('EPAY', 'EPAY_V2')) = (gateway_url <> '')),
    ADD CONSTRAINT ck_c_payment_merchant_refund_policy
        CHECK (NOT allow_user_refund OR allow_refund);

-- 2. 扩展支付方式绑定与支付单表的渠道校验约束。
ALTER TABLE blade_commerce_payment_binding
    DROP CONSTRAINT blade_commerce_payment_binding_check,
    ADD CONSTRAINT blade_commerce_payment_binding_check
        CHECK (channel IN (method, 'ALLINPAY', 'EPAY', 'EPAY_V2'));

ALTER TABLE blade_commerce_payment_order
    DROP CONSTRAINT blade_commerce_payment_order_channel_method_check,
    ADD CONSTRAINT blade_commerce_payment_order_channel_method_check
        CHECK (channel IN (method, 'ALLINPAY', 'EPAY', 'EPAY_V2'));

-- 3. 扩展充值退款单表：新增 MANUAL_CONFIRM 状态与人工核实结案审计字段。
ALTER TABLE blade_commerce_payment_refund
    ADD COLUMN manual_resolved_by bigint NULL DEFAULT NULL,
    ADD COLUMN manual_resolved_at timestamp(3) without time zone NULL DEFAULT NULL,
    ADD COLUMN manual_resolution_note varchar(500) NOT NULL DEFAULT '',
    DROP CONSTRAINT ck_c_payment_refund_state,
    ADD CONSTRAINT ck_c_payment_refund_state CHECK (
        state IN ('PENDING_REVIEW', 'REJECTED', 'CANCELLED', 'NEEDS_REVIEW', 'PENDING', 'UNKNOWN', 'MANUAL_CONFIRM', 'RESTORE_PENDING', 'SUCCEEDED', 'FAILED')
    ),
    ADD CONSTRAINT ck_c_payment_refund_manual_confirm CHECK (
        state <> 'MANUAL_CONFIRM' OR (next_check_at IS NULL AND hold_mode IN ('POINTS', 'CREDIT_PAUSE'))
    ),
    ADD CONSTRAINT ck_c_payment_refund_manual_resolve CHECK (
        ((manual_resolved_by IS NULL) = (manual_resolved_at IS NULL))
        AND ((manual_resolved_at IS NULL) = (btrim(manual_resolution_note) = ''))
        AND (manual_resolved_at IS NULL OR state IN ('SUCCEEDED', 'FAILED'))
    );

CREATE INDEX ix_c_payment_refund_manual_confirm
    ON blade_commerce_payment_refund (tenant_id, create_time DESC, id DESC)
    WHERE state = 'MANUAL_CONFIRM';
~~~

---

## 6. 存量兼容、发布与验收清单

1. **存量数据零破坏**：
   - `blade_commerce_payment_merchant` 现有 `EPAY` 行均保留 `allow_refund = false, allow_user_refund = false`，无需数据回填；
   - `blade_commerce_payment_refund` 存量行 `manual_resolved_by`、`manual_resolved_at` 为 `NULL`、`manual_resolution_note` 为 `''`，天然满足新增 `ck_c_payment_refund_manual_resolve`。
2. **发布顺序**：先备份 PostgreSQL 并执行至 `000021` 迁移（约束仅放宽并加新列，对旧版本只读/非 V2 写入向前兼容），随后依次更新 `Commerce`、`Gateway` 与 `Saber`。
3. **回滚/前向修正策略**：若迁移后尚未配置任何 `EPAY_V2` 商户且尚未产生 `MANUAL_CONFIRM` 数据，可按前向修复关闭商户退款开关即可；若已产生 `EPAY_V2` 或 `MANUAL_CONFIRM` 记录，严禁执行破坏性删列或收缩 CHECK，通过关闭通道入口并消费完毕后前向处理。
4. **PostgreSQL 真实库验收清单**：
   - [x] 空库初始化（`000001`~`000021`）与存量升级（`000020` 含 `EPAY` 历史数据 → `000021`）的 `postgres_manifest.json` 摘要校验 100% 一致（真实 PostgreSQL 18 `127.0.0.1:5433` 执行 `go test -tags=integration -v -count=1 ./services/commerce/internal/schema/...` 12/12 PASS，0 SKIP）。
   - [x] 负向约束与并发/资金持久化集成测试全部通过：`MANUAL_CONFIRM` 且 `next_check_at IS NOT NULL` 被 `ck_c_payment_refund_manual_confirm` 拒绝；`manual_resolved_by` 与 `manual_resolution_note` 不成对或处于非终态被 `ck_c_payment_refund_manual_resolve` 拒绝；`EPAY_V2` 空 `gateway_url` 被 `blade_commerce_payment_merchant_gateway_check` 拒绝；`services/commerce/internal/payment/{channel,configuration,promo,recharge}` 4 包 PG 18 集成测试全部 PASS（0 SKIP）。
   - [ ] 目标联调环境按发布顺序执行 `000021` 迁移并完成 [TEST-REQ-2026-043](../test/TEST-REQ-2026-043-commerce-epay-v1-refund-and-v2.md) 端到端手工验收。

---

## 7. 变更记录

| 日期 | 版本 | 变更内容 | 修改人 |
| --- | --- | --- | --- |
| `2026-12-05` | `0.1` | 初稿：定义 `000021_commerce_epay_v1_refund_and_v2` 4 张支付表约束、字段与索引变更 | Antigravity |
| `2026-12-05` | `0.2` | 状态更新为「开发中」，关联 `TEST-REQ-2026-043`，同步 `000021` 落盘与真实 PostgreSQL 18 空库/存量升级及业务持久化集成测试通过记录 | Antigravity |
