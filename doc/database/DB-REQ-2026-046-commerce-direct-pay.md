# 商城商品在线直付、组合支付与余额心智统一数据库设计文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 模块/实体 | Commerce 直付意图 (`blade_commerce_direct_purchase`)、商品订单 (`blade_commerce_order`)、收款单 (`blade_commerce_recharge_order`)、账本索引 (`blade_commerce_asset_entry`) 与默认菜单 (`blade_menu`) |
| 设计编号 | `DB-REQ-2026-046` |
| 文档版本 | `0.2` |
| 关联需求 | [REQ-2026-046](../requirements/REQ-2026-046-commerce-direct-pay.md) |
| 关联详细设计 | [DESIGN-REQ-2026-046](../design/DESIGN-REQ-2026-046-commerce-direct-pay.md) |
| 关联测试文档 | [TEST-REQ-2026-046](../test/TEST-REQ-2026-046-commerce-direct-pay.md) |
| 目标版本/迭代 | `go-blade` PostgreSQL `000026_commerce_direct_pay.up.sql`（已实现并验证，待目标环境联调） |
| 文档状态 | 开发中 |
| 设计负责人 | Antigravity |
| 评审人 | 后端 / 数据库 / 测试（待指定） |
| 最后更新日期 | `2026-12-06` |

---

## 2. 设计摘要与数据归属

### 2.1 设计摘要

- **设计目标**：严格遵循 `go-blade/AGENTS.md §3.5` 持久化规范与数据库架构红线（零外键、零业务 `CHECK`、零触发器、零生成列），为商城新增直付意图快照表 `blade_commerce_direct_purchase`，并在既有 `blade_commerce_order`、`blade_commerce_recharge_order`、`blade_commerce_asset_entry` 与 `blade_menu` 上实施最小兼容扩展，实现：
  1. 复用既有 5 渠道收款单、回调验签、查单、对账与原路退款审核闭环；
  2. 商品订单精确快照真实付款方式与「余额 + 现金」金额构成，消除“余额兑换”误解；
  3. 买家充值记录、余额明细（默认折叠纯直付 0 净变动过账）与直付意图生命周期严格隔离；
  4. 默认菜单及权限按钮显示名同步统一为「在线商城 / 我的余额 / 余额管理」。
- **变更范围**：
  - 新建 1 张租户业务表：`blade_commerce_direct_purchase`；
  - 扩展 2 张存量业务表：`blade_commerce_order`（+5 列 + 回填 + 2 索引）、`blade_commerce_recharge_order`（+1 列 `order_scene` + 2 索引）；
  - 调整 1 张账本表的部分唯一索引与增补过账筛选索引：`blade_commerce_asset_entry`；
  - 幂等更新 `blade_menu` 中仍为旧默认值的 8 条商城菜单/权限显示名称；
  - 同步更新 `services/commerce/internal/schema/postgres.go`（`postgresCommerceTables` 由 31 张表增至 32 张）与 `postgres_manifest.json` 摘要。
- **范围外（不涉及结构变更）**：
  - `blade_commerce_card` / `blade_commerce_card_batch`：**不改表**（不引入预占锁单状态，保持 `1=可售 / 2=已售 / 3=停用 / 4=已作废`）；
  - `blade_commerce_payment_order` / `blade_commerce_payment_refund` / `blade_commerce_payment_discrepancy`：**不改表**（完全复用既有支付单与退款表结构）；
  - `blade_desk_inbox` / `blade_desk_notification_preference`：**不改表**（`000023` 已解除数据库枚举 `CHECK`，`DIRECT_PURCHASE_FALLBACK` 直接适配 `varchar(48)`/`varchar(32)`）；
  - `blade_commerce_custom_recharge_policy`：**不改表**（直付固定 `1 元 = 100` 与自定义充值规则完全解耦）；
  - 存量 `asset_type = 'POINTS'` 与 `blade_menu.code / path / component / action`：**不做破坏性改名**。

### 2.2 数据归属

| 实体/表 | 归属 | 隔离键 | 上下文来源 | 说明 |
| --- | --- | --- | --- | --- |
| `blade_commerce_direct_purchase` | 租户级业务表 | `tenant_id` | 服务端经营租户上下文 `s.Tenant` | 买家仅读写本人 `buyer_id`，运营受 `DataScope` 约束 |
| `blade_commerce_order` | 租户级业务表 | `tenant_id` | 服务端经营租户上下文 `s.Tenant` | 延用既有租户与 `DataScope` 隔离 |
| `blade_commerce_recharge_order` | 租户级业务表 | `tenant_id` | 服务端经营租户上下文 `s.Tenant` | 延用既有租户与 `DataScope` 隔离 |
| `blade_commerce_asset_entry` | 租户级账本表 | `tenant_id` | 服务端经营租户上下文 `s.Tenant` | 不可变追加账本 |

### 2.3 变更清单

| 表名 | 作用 | 变更类型 | 租户级 | 说明 |
| --- | --- | --- | :---: | --- |
| `blade_commerce_direct_purchase` | 直付意图与成交快照 | 新增表 | 是 | 与直付 `recharge_order` 1:1 绑定；零 FK/CHECK/Trigger |
| `blade_commerce_order` | 已成交商品订单 | 加列 + 回填 + 加索引 | 是 | 显式记录 `balance_points`、`cash_points`、`cash_amount_fen`、`cash_method`、`direct_purchase_id` |
| `blade_commerce_recharge_order` | 收款总单（充值/直付共用） | 加列 + 加索引 | 是 | 新增 `order_scene` 区分 `RECHARGE` 与 `DIRECT_PURCHASE` |
| `blade_commerce_asset_entry` | 不可变余额账本 | 重建部分唯一索引 | 是 | `uq_c_asset_entry_payment_source` 纳入 `DIRECT_PAY` 来源 |
| `blade_menu` | 菜单与按钮显示名 | 幂等数据更新 | 否 | 仅替换仍为旧默认名称的 8 条商城菜单/权限名 |

---

## 3. 数据模型

### 3.1 实体关系图

~~~mermaid
erDiagram
    RECHARGE_ORDER ||--o| DIRECT_PURCHASE : "1:1 (order_scene='DIRECT_PURCHASE')"
    RECHARGE_ORDER ||--|| PAYMENT_ORDER : "1:1"
    DIRECT_PURCHASE ||--o| ORDER : "1:0..1 (COMPLETED)"
    ORDER ||--|| ORDER_ITEM : "1:1"
    ORDER ||--|| SETTLEMENT : "1:1"
    ASSET_ACCOUNT ||--o{ ASSET_ENTRY : "records"
    SETTLEMENT ||--|| ASSET_ENTRY : "REDEMPTION (-total_points)"
    RECHARGE_ORDER ||--o| ASSET_ENTRY : "RECHARGE or DIRECT_PAY (+cash_points)"

    DIRECT_PURCHASE {
        bigint id PK
        bigint recharge_id "1:1 关联收款单"
        bigint buyer_id
        bigint product_id
        bigint sku_id
        bigint sale_revision
        varchar delivery_type "CARD | FILE | SERVICE"
        integer quantity
        bigint total_points "商品总价(单位=分)"
        boolean use_balance "是否组合抵扣余额"
        bigint expected_balance_points "下单预期抵扣余额"
        bigint cash_points "现金折算余额(固定1:1)"
        bigint cash_amount_fen "现金实付(>=1)"
        varchar cash_method "ALIPAY | WECHAT"
        varchar intent_state "UNPAID | CLOSED | PAID_PENDING_FULFILL | COMPLETED | FALLBACK_CREDITED"
        bigint order_id "成交后回写"
        varchar fallback_reason "兜底未成交原因码"
        varchar tenant_id
    }

    ORDER {
        bigint id PK
        varchar order_no
        varchar settlement_method "POINTS | BALANCE | DIRECT_PAY | MIXED"
        bigint total_points
        bigint balance_points "余额实扣"
        bigint cash_points "现金折算"
        bigint cash_amount_fen "现金实付(分)"
        varchar cash_method "ALIPAY | WECHAT | ''"
        bigint direct_purchase_id "可空关联直付意图"
        varchar tenant_id
    }

    RECHARGE_ORDER {
        bigint id PK
        varchar order_scene "RECHARGE | DIRECT_PURCHASE"
        varchar pricing_mode "PACKAGE | CUSTOM | DIRECT"
        bigint amount_fen
        bigint points
        varchar credit_state
        varchar tenant_id
    }
~~~

### 3.2 架构红线遵守与唯一索引设计说明

| 对象 / 规则 | 适用位置 | 设计说明 |
| --- | --- | --- |
| **零外键 (`FOREIGN KEY`)** | 全迁移 `000026` | 严守 `AGENTS.md §3.5.5`，不创建任何 `FOREIGN KEY` 或伴生 `UNIQUE (tenant_id, id)`；应用层事务内校验 `recharge_id`、`order_id`、`product_id`、`sku_id` 同租户合法性。 |
| **零业务 `CHECK`** | 全迁移 `000026` | 不在数据库建任何 `CHECK` 约束；所有枚举（`intent_state`、`order_scene`、`settlement_method`、`cash_method`、`fallback_reason`）及守恒式（`balance_points + cash_points == total_points`、`cash_points == cash_amount_fen >= 1`）由领域服务事务与单元测试强制保证。 |
| **零触发器 / 零生成列** | 全迁移 `000026` | 不创建 `TRIGGER` 或 `GENERATED ALWAYS AS (...) STORED`；部分唯一索引统一使用 `CREATE UNIQUE INDEX ... WHERE ...`。 |
| **部分唯一索引代替外键唯一性** | `direct_purchase` & `order` | 通过 `uk_c_direct_purchase_recharge`、`uk_c_direct_purchase_order`、`uk_c_order_direct_purchase` 确保收款单、意图单与成交订单之间严格 1:1 对应，杜绝并发重复建单。 |

---

## 4. 表结构设计与变更详情

### 4.1 新增表 `blade_commerce_direct_purchase`

- 中文名称：商品直付意图与成交快照表
- 表职责：保存买家发起商品直付或组合支付时的商品规格快照、余额抵扣预期、现金实付构成及支付后自动成交/兜底转余额状态机。
- 归属：租户级（`tenant_id`）
- 物理列顺序：严格遵循 `id → 核心业务字段 → tenant_id → 基础元数据`。

#### 4.1.1 字段清单

| 序号 | 字段 | PostgreSQL 类型 | 可空 | 默认值 | 说明 |
| ---: | --- | --- | :---: | --- | --- |
| 1 | `id` | `bigint` | 否 | 无 | 雪花主键（应用侧生成） |
| 2 | `recharge_id` | `bigint` | 否 | 无 | 关联收款单 `blade_commerce_recharge_order.id`（1:1） |
| 3 | `buyer_id` | `bigint` | 否 | 无 | 买家用户 ID |
| 4 | `buyer_dept_id` | `bigint` | 否 | `0` | 下单时买家部门快照 |
| 5 | `product_id` | `bigint` | 否 | 无 | 目标商品 ID |
| 6 | `sku_id` | `bigint` | 否 | 无 | 目标规格 ID |
| 7 | `sale_revision` | `bigint` | 否 | 无 | 下单时规格成交条件版本号 |
| 8 | `delivery_type` | `varchar(8) COLLATE "C"` | 否 | 无 | 交付类型：`CARD` / `FILE` / `SERVICE` |
| 9 | `product_name` | `varchar(200)` | 否 | 无 | 下单时商品名快照（供未成交列表展示） |
| 10 | `sku_name` | `varchar(200)` | 否 | 无 | 下单时规格名快照 |
| 11 | `quantity` | `integer` | 否 | 无 | 购买份数（`1..100`，`FILE`/`SERVICE` 为 `1`） |
| 12 | `unit_points` | `bigint` | 否 | 无 | 下单时单价（单位=分） |
| 13 | `total_points` | `bigint` | 否 | 无 | 商品总价（`unit_points * quantity`，单位=分） |
| 14 | `use_balance` | `boolean` | 否 | `false` | 是否启用余额优先抵扣组合支付 |
| 15 | `expected_balance_points` | `bigint` | 否 | `0` | 下单时预期抵扣余额（纯直付为 `0`） |
| 16 | `cash_points` | `bigint` | 否 | 无 | 现金折算余额（固定 1:1 等于 `cash_amount_fen`） |
| 17 | `cash_amount_fen` | `bigint` | 否 | 无 | 渠道现金实付人民币分（`>= 1`） |
| 18 | `cash_method` | `varchar(16) COLLATE "C"` | 否 | 无 | 支付方式：`ALIPAY` / `WECHAT` |
| 19 | `vpn_confirmation` | `varchar(128) COLLATE "C"` | 否 | `''` | `SERVICE(VPN)` 购买预检令牌快照 |
| 20 | `intent_state` | `varchar(24) COLLATE "C"` | 否 | `'UNPAID'` | 意图状态：`UNPAID` / `CLOSED` / `PAID_PENDING_FULFILL` / `COMPLETED` / `FALLBACK_CREDITED` |
| 21 | `order_id` | `bigint` | 是 | `NULL` | 自动成交后回写的 `blade_commerce_order.id` |
| 22 | `fallback_reason` | `varchar(64) COLLATE "C"` | 否 | `''` | 未成交转余额原因码（如 `OUT_OF_STOCK` / `SALE_CHANGED` / `INSUFFICIENT_BALANCE` / `VPN_CONFLICT`） |
| 23 | `fulfill_attempts` | `integer` | 否 | `0` | 自动成交/重试累计尝试次数 |
| 24 | `fulfilled_at` | `timestamp(3) without time zone` | 是 | `NULL` | 到达 `COMPLETED` 或 `FALLBACK_CREDITED` 的 UTC 时间 |
| 25 | `tenant_id` | `varchar(12) COLLATE "C"` | 否 | 无 | 经营租户 ID |
| 26 | `create_user` | `bigint` | 否 | `0` | 创建人 |
| 27 | `create_dept` | `bigint` | 否 | `0` | 创建部门 |
| 28 | `create_time` | `timestamp(3) without time zone` | 否 | 无 | 创建时间（UTC） |
| 29 | `update_user` | `bigint` | 否 | `0` | 最近更新人 |
| 30 | `update_time` | `timestamp(3) without time zone` | 否 | 无 | 最近更新时间（UTC） |
| 31 | `status` | `smallint` | 否 | `1` | 记录状态（固定 `1`） |
| 32 | `is_deleted` | `smallint` | 否 | `0` | 逻辑删除标记（`0` 正常、`1` 删除） |

#### 4.1.2 索引设计

| 索引名 | 类型 | 表达式 / 字段 | 适用查询 |
| --- | --- | --- | --- |
| `blade_commerce_direct_purchase_pkey` | PRIMARY KEY | `(id)` | 主键点查 |
| `uq_c_direct_purchase_recharge` | UNIQUE INDEX | `(tenant_id, recharge_id)` | 保证每笔直付收款单至多对应 1 条直付意图 |
| `uk_c_direct_purchase_order` | PARTIAL UNIQUE INDEX | `(tenant_id, order_id) WHERE order_id IS NOT NULL` | 保证每笔商品订单至多关联 1 条直付意图 |
| `ix_c_direct_purchase_buyer` | INDEX | `(tenant_id, buyer_id, create_time DESC, id DESC) WHERE is_deleted = 0` | 买家「我的订单 → 待支付/直付记录」分页列表 |
| `ix_c_direct_purchase_state` | INDEX | `(tenant_id, intent_state, create_time DESC, id DESC) WHERE is_deleted = 0` | 后台补偿扫描 `PAID_PENDING_FULFILL` 及未付并发上限统计 |

---

### 4.2 存量表 `blade_commerce_order` 扩展

| 变更 | 对象 | 类型 / 定义 | 历史处理 | 说明 |
| --- | --- | --- | --- | --- |
| 新增列 | `balance_points` | `bigint NOT NULL DEFAULT 0` | 回填为 `total_points` | 订单中实际由余额支付/抵扣的金额（单位=分） |
| 新增列 | `cash_points` | `bigint NOT NULL DEFAULT 0` | 默认 `0` | 订单中由直付现金折算的余额（与 `cash_amount_fen` 等值） |
| 新增列 | `cash_amount_fen` | `bigint NOT NULL DEFAULT 0` | 默认 `0` | 订单中通过渠道实付的人民币分（`0` 表示纯余额） |
| 新增列 | `cash_method` | `varchar(16) COLLATE "C" NOT NULL DEFAULT ''` | 默认 `''` | 渠道支付方式：`ALIPAY` / `WECHAT` / `''` |
| 新增列 | `direct_purchase_id` | `bigint NULL` | 默认 `NULL` | 关联 `blade_commerce_direct_purchase.id`（纯余额单为 `NULL`） |
| 新增索引 | `uk_c_order_direct_purchase` | `(tenant_id, direct_purchase_id) WHERE direct_purchase_id IS NOT NULL` | — | 防止同一直付意图重复生成两笔商品订单 |
| 新增索引 | `ix_c_order_settlement_method` | `(tenant_id, settlement_method, completed_time DESC, id DESC) WHERE is_deleted = 0` | — | 支撑运营按付款方式（余额/直付/组合）筛选订单 |

> **`settlement_method` 值域兼容说明**：存量历史数据保持 `settlement_method = 'POINTS'`（前端按“余额支付”展示，对账兼容 `POINTS` 与 `BALANCE`）；新写入的纯余额单继续使用 `POINTS`（或统一说明为余额支付），纯直付单写 `DIRECT_PAY`，余额+现金组合单写 `MIXED`。所有记录严格保证 `balance_points + cash_points == total_points` 与 `cash_points == cash_amount_fen`。

---

### 4.3 存量表 `blade_commerce_recharge_order` 扩展

| 变更 | 对象 | 类型 / 定义 | 历史处理 | 说明 |
| --- | --- | --- | --- | --- |
| 新增列 | `order_scene` | `varchar(16) COLLATE "C" NOT NULL DEFAULT 'RECHARGE'` | 自动默认 `'RECHARGE'` | 业务场景：`RECHARGE`（主动余额充值） \| `DIRECT_PURCHASE`（商品直付收款） |
| 新增索引 | `ix_c_recharge_order_buyer_scene` | `(tenant_id, buyer_id, order_scene, create_time DESC, id DESC) WHERE is_deleted = 0` | — | 买家「充值记录」高效隔离过滤，绝不混入直付收款单 |
| 新增索引 | `ix_c_recharge_order_scene` | `(tenant_id, order_scene, create_time DESC, id DESC) WHERE is_deleted = 0` | — | 运营「收款记录」按业务类型（充值/直付）分页筛选 |

> **字段约定**：当 `order_scene = 'DIRECT_PURCHASE'` 时，写入 `pricing_mode = 'DIRECT'`、`package_id = NULL`、`package_revision = 0`、`custom_policy_revision = 0`、`package_name = '商品直付'`（或截取商品名摘要，≤ 100 字符）、`bonus_points = 0`、`discount_amount_fen = 0`、`promo_bonus_points = 0`、`original_amount_fen = amount_fen`。由于 `000023` 已移除历史 `CHECK` 约束，直接支持 `pricing_mode = 'DIRECT'` 且不影响任何历史充值单校验。

---

### 4.4 存量表 `blade_commerce_asset_entry` 索引调整

| 变更 | 对象 | 定义 | 说明 |
| --- | --- | --- | --- |
| 重建部分唯一索引 | `uq_c_asset_entry_payment_source` | `ON blade_commerce_asset_entry (rtrim(tenant_id), source_type, source_id) WHERE source_type IN ('RECHARGE', 'DIRECT_PAY', 'REFUND_HOLD', 'REFUND_RELEASE')` | 保证每笔直付收款单（`source_id = recharge_id`）至多写入一条 `DIRECT_PAY` 入账分录，防并发重放重复入账 |
| 新增查询索引 | `ix_c_asset_entry_account_source` | `ON blade_commerce_asset_entry (tenant_id, account_id, source_type, account_revision DESC)` | 加速余额明细按来源筛选与直付过账排除查询 |

---

### 4.5 `blade_menu` 默认显示名幂等同步

遵循 `000007_menu_copy_polish.up.sql` 幂等策略：**仅当记录仍为旧默认名称且 `is_deleted = 0` 时更新显示名**，严禁修改 `code`、`path`、`component`、`action`、`parent_id` 或权限授权关系：

| 菜单/按钮 ID | 旧默认名称（仅匹配时更新） | 新默认名称 | 说明 |
| --- | --- | --- | --- |
| `1123598815738681000` | `积分商城` | `在线商城` | 一级菜单目录 |
| `1123598815738681003` | `积分管理` | `余额管理` | 运营端余额账户菜单 |
| `1123598815738681200` | `商品兑换` | `商城选购` | 买家端商城货架入口（与一级目录区分不重名） |
| `1123598815738681201` | `我的积分` | `我的余额` | 买家端个人余额与充值页面 |
| `1123598815738681108` | `查看积分账户` | `查看余额账户` | 权限按钮展示名 |
| `1123598815738681109` | `调整积分` | `调整余额` | 权限按钮展示名 |
| `1123598815738681110` | `撤销积分变动` | `撤销余额变动` | 权限按钮展示名 |
| `1123598815738681212` | `查看我的积分` | `查看我的余额` | 权限按钮展示名 |

---

## 5. 规划前向迁移 DDL（`000026_commerce_direct_pay.up.sql`）

> 规划路径：`go-blade/deploy/sql/postgresql/migrations/000026_commerce_direct_pay.up.sql`（正式实施时若 `000026` 已被占用则按最新版本号顺延）。

~~~sql
-- 000026_commerce_direct_pay.up.sql
-- 商城商品在线直付意图快照、订单支付构成显式化、收款场景隔离与余额心智默认菜单同步。
-- 严守架构红线：0 外键、0 业务 CHECK、0 触发器、0 生成列。

-- 1. 新增直付意图快照表
CREATE TABLE blade_commerce_direct_purchase (
    id bigint PRIMARY KEY,
    recharge_id bigint NOT NULL,
    buyer_id bigint NOT NULL,
    buyer_dept_id bigint NOT NULL DEFAULT 0,
    product_id bigint NOT NULL,
    sku_id bigint NOT NULL,
    sale_revision bigint NOT NULL,
    delivery_type varchar(8) COLLATE "C" NOT NULL,
    product_name varchar(200) NOT NULL,
    sku_name varchar(200) NOT NULL,
    quantity integer NOT NULL,
    unit_points bigint NOT NULL,
    total_points bigint NOT NULL,
    use_balance boolean NOT NULL DEFAULT false,
    expected_balance_points bigint NOT NULL DEFAULT 0,
    cash_points bigint NOT NULL,
    cash_amount_fen bigint NOT NULL,
    cash_method varchar(16) COLLATE "C" NOT NULL,
    vpn_confirmation varchar(128) COLLATE "C" NOT NULL DEFAULT '',
    intent_state varchar(24) COLLATE "C" NOT NULL DEFAULT 'UNPAID',
    order_id bigint NULL DEFAULT NULL,
    fallback_reason varchar(64) COLLATE "C" NOT NULL DEFAULT '',
    fulfill_attempts integer NOT NULL DEFAULT 0,
    fulfilled_at timestamp(3) without time zone NULL DEFAULT NULL,
    tenant_id varchar(12) COLLATE "C" NOT NULL,
    create_user bigint NOT NULL DEFAULT 0,
    create_dept bigint NOT NULL DEFAULT 0,
    create_time timestamp(3) without time zone NOT NULL,
    update_user bigint NOT NULL DEFAULT 0,
    update_time timestamp(3) without time zone NOT NULL,
    status smallint NOT NULL DEFAULT 1,
    is_deleted smallint NOT NULL DEFAULT 0
);

CREATE UNIQUE INDEX uq_c_direct_purchase_recharge
    ON blade_commerce_direct_purchase (tenant_id, recharge_id);
CREATE UNIQUE INDEX uk_c_direct_purchase_order
    ON blade_commerce_direct_purchase (tenant_id, order_id)
    WHERE order_id IS NOT NULL;
CREATE INDEX ix_c_direct_purchase_buyer
    ON blade_commerce_direct_purchase (tenant_id, buyer_id, create_time DESC, id DESC)
    WHERE is_deleted = 0;
CREATE INDEX ix_c_direct_purchase_state
    ON blade_commerce_direct_purchase (tenant_id, intent_state, create_time DESC, id DESC)
    WHERE is_deleted = 0;

COMMENT ON TABLE blade_commerce_direct_purchase IS '商城商品在线直付与组合支付意图快照';

-- 2. 扩展商品订单付款方式与金额构成
ALTER TABLE blade_commerce_order
    ADD COLUMN balance_points bigint NOT NULL DEFAULT 0,
    ADD COLUMN cash_points bigint NOT NULL DEFAULT 0,
    ADD COLUMN cash_amount_fen bigint NOT NULL DEFAULT 0,
    ADD COLUMN cash_method varchar(16) COLLATE "C" NOT NULL DEFAULT '',
    ADD COLUMN direct_purchase_id bigint NULL DEFAULT NULL;

UPDATE blade_commerce_order
SET balance_points = total_points
WHERE balance_points = 0
  AND cash_points = 0
  AND direct_purchase_id IS NULL;

CREATE UNIQUE INDEX uk_c_order_direct_purchase
    ON blade_commerce_order (tenant_id, direct_purchase_id)
    WHERE direct_purchase_id IS NOT NULL;
CREATE INDEX ix_c_order_settlement_method
    ON blade_commerce_order (tenant_id, settlement_method, completed_time DESC, id DESC)
    WHERE is_deleted = 0;

-- 3. 扩展收款总单业务场景并建隔离索引
ALTER TABLE blade_commerce_recharge_order
    ADD COLUMN order_scene varchar(16) COLLATE "C" NOT NULL DEFAULT 'RECHARGE';

CREATE INDEX ix_c_recharge_order_buyer_scene
    ON blade_commerce_recharge_order (tenant_id, buyer_id, order_scene, create_time DESC, id DESC)
    WHERE is_deleted = 0;
CREATE INDEX ix_c_recharge_order_scene
    ON blade_commerce_recharge_order (tenant_id, order_scene, create_time DESC, id DESC)
    WHERE is_deleted = 0;

-- 4. 调整余额账本收款防重部分唯一索引并增补筛选索引
DROP INDEX IF EXISTS uq_c_asset_entry_payment_source;
CREATE UNIQUE INDEX uq_c_asset_entry_payment_source
    ON blade_commerce_asset_entry (rtrim(tenant_id), source_type, source_id)
    WHERE source_type IN ('RECHARGE', 'DIRECT_PAY', 'REFUND_HOLD', 'REFUND_RELEASE');

CREATE INDEX ix_c_asset_entry_account_source
    ON blade_commerce_asset_entry (tenant_id, account_id, source_type, account_revision DESC);

-- 5. 幂等统一默认商城菜单及权限按钮显示名称为“余额/购买”心智
UPDATE blade_menu SET name = '在线商城', update_time = CURRENT_TIMESTAMP
WHERE id = 1123598815738681000 AND name = '积分商城' AND is_deleted = 0;

UPDATE blade_menu SET name = '余额管理', update_time = CURRENT_TIMESTAMP
WHERE id = 1123598815738681003 AND name = '积分管理' AND is_deleted = 0;

UPDATE blade_menu SET name = '商城选购', update_time = CURRENT_TIMESTAMP
WHERE id = 1123598815738681200 AND name = '商品兑换' AND is_deleted = 0;

UPDATE blade_menu SET name = '我的余额', update_time = CURRENT_TIMESTAMP
WHERE id = 1123598815738681201 AND name = '我的积分' AND is_deleted = 0;

UPDATE blade_menu SET name = '查看余额账户', update_time = CURRENT_TIMESTAMP
WHERE id = 1123598815738681108 AND name = '查看积分账户' AND is_deleted = 0;

UPDATE blade_menu SET name = '调整余额', update_time = CURRENT_TIMESTAMP
WHERE id = 1123598815738681109 AND name = '调整积分' AND is_deleted = 0;

UPDATE blade_menu SET name = '撤销余额变动', update_time = CURRENT_TIMESTAMP
WHERE id = 1123598815738681110 AND name = '撤销积分变动' AND is_deleted = 0;

UPDATE blade_menu SET name = '查看我的余额', update_time = CURRENT_TIMESTAMP
WHERE id = 1123598815738681212 AND name = '查看我的积分' AND is_deleted = 0;
~~~

---

## 6. 存量兼容、Schema 清单同步与发布验证

### 6.1 存量兼容与回填分析

- **`blade_commerce_order` 回填**：历史纯积分/余额兑换单自动回填 `balance_points = total_points`，`cash_points = 0`、`cash_amount_fen = 0`、`cash_method = ''`，保证历史订单展示及对账 `balance_points + cash_points == total_points` 100% 成立。
- **`blade_commerce_recharge_order` 兼容**：既有全部充值单自动拥有 `order_scene = 'RECHARGE'`；既有推荐档位、自定义规则与优惠码充值链路行为零变化。
- **SQLite 单测兼容**：在 `services/commerce/internal/model/` 为 `DirectPurchase` 结构体及 `Order`、`RechargeOrder` 新增字段配置清晰 GORM tag，并在 `persistence/store.go` 注册自动迁移与唯一索引，确保本地 SQLite 单元测试与 PostgreSQL 集成测试一致。

### 6.2 发布顺序与回滚策略

1. **发布顺序**：
   - 备份目标 PostgreSQL 数据库并执行 `scripts/cmd/migrate` 至 `000026`；
   - 升级 `services/system`（注册新受管设置 `commerce.payment.direct_pay_enabled`）；
   - 升级 `services/desk`（注册 `DIRECT_PURCHASE_FALLBACK` 定向通知事件常数）；
   - 升级 `services/commerce`（新增 `blade_commerce_direct_purchase` manifest 校验与全量直付逻辑；`commerce.payment.direct_pay_enabled` 缺省关闭）；
   - 升级 `services/gateway`（发布新直付路由与扩展字段）；
   - 发布 `Saber` 前端静态资源，运营核验渠道凭据后按需在后台开启「允许商品在线直付」。
2. **回滚 / 前向修正**：
   - 如线上异常，运营可在「商城设置 → 支付设置」一键关闭 `commerce.payment.direct_pay_enabled` 立即阻断新直付单，同时保留在途回调、自动成交/转余额与退款闭环；
   - 禁止在生产库执行破坏性 `DROP COLUMN` 或 `DROP TABLE`。

### 6.3 实施后待验 PostgreSQL 18 检查清单

- [ ] 空库执行 `000001`~`000026` 与存量 `000025` 升级至 `000026` 得到的表结构摘要完全一致；
- [ ] `services/commerce/internal/schema/postgres.go` 已将 `blade_commerce_direct_purchase` 加入 `postgresCommerceTables`（共 32 张表）并更新 `postgres_manifest.json`；
- [ ] `VerifyPostgreSQLArchitectureRedlines` 校验全库 `public` Schema **0 外键、0 业务 CHECK、0 非内部触发器、0 生成列**；
- [ ] `TestPostgreSQL*` 并发抢购、兜底转余额与对账集成测试全部通过。

---

## 7. 变更记录

| 日期 | 版本 | 变更内容 | 原因 | 迁移影响 | 修改人 |
| --- | --- | --- | --- | --- | --- |
| `2026-12-06` | `0.1` | 初稿：规划 `000026_commerce_direct_pay.up.sql`（新建 `blade_commerce_direct_purchase`、扩展订单/收款/账本索引、幂等对齐默认菜单名） | 支撑商品直付、组合支付、订单区分与全端余额心智统一 | 规划迁移 `000026`（零红线违反） | Antigravity |
| `2026-12-06` | `0.2` | 同步迁移落盘与契约验证状态：`000026` 迁移与 `postgresCommerceTables`（32 表）已实现并进入联调待验阶段，状态更新为「开发中」 | 反映数据库层开发已完成 | 迁移 `000026`（零红线） | Antigravity |
