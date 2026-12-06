# 商城统一支付平台、全端人民币元计价与买卖体验重构数据库设计文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 模块/实体 | 统一支付平台策略 (`blade_commerce_payment_policy`) 与商城双栏导航种子 (`blade_menu` / `blade_role_menu` / `blade_top_menu_setting`) |
| 设计编号 | `DB-REQ-2026-048` |
| 文档版本 | `0.2` |
| 关联需求 | [REQ-2026-048](../requirements/REQ-2026-048-commerce-unified-payment-ux.md) |
| 关联详细设计 | [DESIGN-REQ-2026-048](../design/DESIGN-REQ-2026-048-commerce-unified-payment-ux.md) |
| 关联测试文档 | [TEST-REQ-2026-048](../test/TEST-REQ-2026-048-commerce-unified-payment-ux.md) |
| 关联工单 | [工单总计划](../../../go-blade/.scratch/commerce-unified-payment-ux/plan.md) · [工程规格](../../../go-blade/.scratch/commerce-unified-payment-ux/spec.md) |
| 目标版本/迭代 | `go-blade` PostgreSQL `000028_commerce_unified_payment_ux.up.sql`（已落地迁移脚本与 33 表 Schema 校验，待目标环境升级验收） |
| 文档状态 | 开发中 |
| 设计负责人 | Antigravity |
| 评审人 | 后端 / 数据库 / 测试（待指定） |
| 创建日期 | `2026-12-06` |
| 最后更新日期 | `2026-12-06` |

---

## 2. 设计摘要与数据归属

### 2.1 设计摘要

- **设计目标**：严格遵循 `go-blade/AGENTS.md §3.5` 持久化规范与数据库架构红线（**零外键、零业务 `CHECK` 约束、零触发器、零生成列**），通过增量前向迁移 `000028_commerce_unified_payment_ux.up.sql` 完成两项持久化支撑：
  1. 新增租户级统一支付平台策略表 `blade_commerce_payment_policy`，承载站内余额支付启停、余额排序权重、余额+在线组合抵扣开关、默认推荐方式及乐观锁修订版本号；
  2. 幂等重组 `blade_menu`、`blade_role_menu` 与 `blade_top_menu_setting`，划分「在线商城（`/commerce`）」与「商城运营（`/commerce-ops`）」双栏菜单并恢复独立的「统一支付平台（`/commerce/payment-settings`）」入口。
- **变更范围**：
  - 新建 1 张租户级单例配置表：`blade_commerce_payment_policy`（14 列 + 1 个部分唯一索引）；
  - 同步更新 `services/commerce/internal/schema/postgres.go`（`postgresCommerceTables` 由 32 张表扩至 33 张）与 `postgres_manifest.json` 摘要；
  - 幂等更新/新增 `blade_menu`、`blade_role_menu`、`blade_top_menu_setting` 导航配置与角色映射。
- **范围外（严禁改写）**：
  - **存量业务金额与余额零换算**：`blade_commerce_sku.points_price`、`blade_commerce_asset_account.available`、`blade_commerce_asset_entry.delta`、`blade_commerce_order.total_points`、`blade_commerce_recharge_package` 与历史充值/直付单金额**保持原整数分值不变**，禁止 ×100 或批处理改写；
  - `blade_commerce_custom_recharge_policy`：暂不做表结构删列（`points_per_yuan` 由应用层读写锁定为 `100`，保障旧库平滑兼容）；
  - `blade_commerce_payment_binding` / `blade_commerce_payment_merchant` / `blade_commerce_order` / `blade_commerce_direct_purchase`：结构无需修改。

### 2.2 数据归属

| 实体/表 | 归属 | 隔离键 | 上下文来源 | 说明 |
| --- | --- | --- | --- | --- |
| `blade_commerce_payment_policy` | 租户级单例配置表 | `tenant_id` | 服务端经营租户上下文 `s.Tenant` | 每个经营租户至多 1 条有效记录；未写入过时由领域层返回默认策略 |
| `blade_menu` | 全局菜单定义表 | 无 | 平台初始化/增量迁移脚本 | 由 `SystemServer` 统一管理与按权过滤下发 |
| `blade_role_menu` | 角色菜单授权表 | 经角色关联租户 | `SystemServer` 授权树与迁移幂等回填 | 确保运营角色和超管无断链 |
| `blade_top_menu_setting` | 顶部菜单挂载表 | 经顶部菜单关联 | 迁移幂等补齐 | 已绑定 `1000` 的顶部菜单自动补齐 `1430` |

### 2.3 变更清单

| 表名 | 作用 | 变更类型 | 租户级 | 说明 |
| --- | --- | --- | :---: | --- |
| `blade_commerce_payment_policy` | 全局统一支付平台策略 | 新增表 | 是 | 控制 `balance_pay_enabled`、`balance_pay_sort`、`combo_pay_enabled`、`default_method` |
| `blade_menu` | 商城菜单树 | 幂等增改数据 | 否 | 新增 `1430` 商城运营，恢复 `1408` 统一支付平台，调整父级、排序与默认名称 |
| `blade_role_menu` | 角色菜单关联 | 幂等补齐数据 | 否 | 为持有运营叶子或 `1401/1402` 的角色补齐 `1430` 与 `1408` |
| `blade_top_menu_setting` | 顶部导航关联 | 幂等补齐数据 | 否 | 已挂载 `1000` 的顶部导航自动挂载 `1430` |

---

## 3. 数据模型

### 3.1 实体关系图

> 说明：遵循 `go-blade/AGENTS.md §3.5.5`，跨表关联全部通过应用层事务校验，数据库层零 `FOREIGN KEY`。

~~~mermaid
erDiagram
    TENANT ||--o| PAYMENT_POLICY : "tenant_id (logical 1:0..1)"
    TENANT ||--o{ PAYMENT_BINDING : "tenant_id (WECHAT | ALIPAY)"
    PAYMENT_POLICY {
        bigint id PK
        boolean balance_pay_enabled "是否开启站内余额支付"
        integer balance_pay_sort "余额展示顺序权重"
        boolean combo_pay_enabled "是否开启余额+在线组合抵扣"
        varchar default_method "AUTO | BALANCE | WECHAT | ALIPAY"
        bigint revision "乐观锁版本"
        varchar tenant_id "租户隔离键"
    }
    PAYMENT_BINDING {
        bigint id PK
        varchar method "WECHAT | ALIPAY"
        bigint merchant_id
        integer sort "在线方式展示顺序"
        smallint status "1启用 | 2停用"
        varchar tenant_id
    }
~~~

### 3.2 关系与一致性说明

- `blade_commerce_payment_policy` 与 `blade_commerce_payment_binding` 均以 `tenant_id` 隔离，共同构成租户级「统一支付平台」的完整配置快照。
- 统一排序时（`ReorderPaymentMethods`），应用层事务内按固定锁序同时更新 `blade_commerce_payment_policy.balance_pay_sort` 与各 `blade_commerce_payment_binding.sort`，消除余额方式与在线渠道排序分散维护带来的错序竞态。
- `blade_commerce_payment_policy` 无历史数据回填需求：若某租户尚未插入策略行，领域层安全回落为 `balance_pay_enabled = true, balance_pay_sort = 0, combo_pay_enabled = true, default_method = 'AUTO', revision = '0'`；首次提交修改时以 `revision = 0` 创建首行（并发由唯一索引 `uq_c_payment_policy_tenant` 保护）。

---

## 4. 表结构设计与导航种子变更

### 4.1 新增表：`blade_commerce_payment_policy`

- **中文名称**：租户统一支付平台策略表
- **表职责**：存储租户全局站内余额支付开关、余额排序权重、组合抵扣开关及默认推荐方式
- **归属**：租户级业务配置表
- **物理列序**：严格按 `id → 核心业务字段 → tenant_id → 基础元数据` 排列

| 序号 | 字段 | PostgreSQL 类型 | 可空 | 默认值 | 说明 |
| ---: | --- | --- | :---: | --- | --- |
| 1 | `id` | `bigint` | 否 | 无 | 雪花主键 (`PRIMARY KEY`) |
| 2 | `balance_pay_enabled` | `boolean` | 否 | `true` | 是否允许使用站内余额购买商品 |
| 3 | `balance_pay_sort` | `integer` | 否 | `0` | 站内余额在统一收银台中的排序权重（升序） |
| 4 | `combo_pay_enabled` | `boolean` | 否 | `true` | 是否允许余额优先抵扣 + 在线补差组合支付 |
| 5 | `default_method` | `varchar(16) COLLATE "C"` | 否 | `'AUTO'` | 买家收银台默认推荐支付方式（`AUTO`/`BALANCE`/`WECHAT`/`ALIPAY`） |
| 6 | `revision` | `bigint` | 否 | `1` | 乐观锁修订版本号 |
| 7 | `tenant_id` | `varchar(12) COLLATE "C"` | 否 | 无 | 经营租户编码 |
| 8 | `create_user` | `bigint` | 否 | `0` | 创建人用户 ID |
| 9 | `create_dept` | `bigint` | 否 | `0` | 创建时部门 ID |
| 10 | `create_time` | `timestamp(3) without time zone` | 否 | 无 | 创建时间 |
| 11 | `update_user` | `bigint` | 否 | `0` | 最近修改人用户 ID |
| 12 | `update_time` | `timestamp(3) without time zone` | 否 | 无 | 最近修改时间 |
| 13 | `status` | `smallint` | 否 | `1` | 配置状态（`1` 有效） |
| 14 | `is_deleted` | `smallint` | 否 | `0` | 逻辑删除标志（`0` 正常、`1` 已删除） |

#### 4.1.1 约束、索引与红线校验说明

- **主键**：`PRIMARY KEY (id)`
- **唯一索引**：`CREATE UNIQUE INDEX uq_c_payment_policy_tenant ON blade_commerce_payment_policy (tenant_id) WHERE is_deleted = 0;`
- **数据库红线遵守**：
  - **0 外键**（无 `FOREIGN KEY` / `REFERENCES`）；
  - **0 业务 `CHECK`**（枚举值 `default_method IN ('AUTO','BALANCE','WECHAT','ALIPAY')`、非负 `balance_pay_sort >= 0`、`revision > 0` 全部由领域服务校验）；
  - **0 触发器**（无 `TRIGGER`）；
  - **0 生成列**（无 `GENERATED ALWAYS AS ... STORED`）。
- 新表接入 `services/commerce/internal/schema/postgres.go` 的 `postgresCommerceTables`（共 33 张表），通过 `VerifyPostgreSQLArchitectureRedlines` 验收。

---

### 4.2 导航菜单重构：`blade_menu` 精确变更表

#### 4.2.1 顶级与页面菜单映射清单

| 菜单 ID (`1123598815738681...`) | `code` | 目标名称 | `parent_id` 变更 | `path` | `component` | `icon` | 目标 `sort` | 状态处理 |
| --- | --- | --- | --- | --- | --- | --- | :---: | --- |
| `...000` | `commerce` | `在线商城` | 保持 `0` | `/commerce` | `Layout` | `el-icon-Shop` | `1` | 保持启用 |
| `...200` | `shop` | `商城选购` | 保持 `...000` | `/commerce/shop` | `views/commerce/shop` | `el-icon-ShoppingBag` | `1` | 保持启用 |
| `...202` | `my-orders` | `我的订单` | 保持 `...000` | `/commerce/my-orders` | `views/commerce/my-orders` | `el-icon-Tickets` | `2` | 保持启用 |
| `...201` | `my-assets` | `我的余额` | 保持 `...000` | `/commerce/my-assets` | `views/commerce/my-assets` | `el-icon-Wallet` | `3` | 保持启用 |
| `...430` *(新增)* | `commerceOps` | `商城运营` | 新增 `0` | `/commerce-ops` | `Layout` | `el-icon-Briefcase` | `2` | `ON CONFLICT DO NOTHING` |
| `...001` | `catalog` | `商品管理` | `...000` → `...430` | `/commerce/catalog` | `views/commerce/catalog` | `el-icon-Box` | `1` | 保持启用 |
| `...002` | `inventory` | `卡密库存` | `...000` → `...430` | `/commerce/inventory` | `views/commerce/inventory` | `el-icon-Key` | `2` | 保持启用 |
| `...004` | `orders` | `订单与售后` | `...000` → `...430` | `/commerce/orders` | `views/commerce/orders` | `el-icon-List` | `3` | 幂等改名 (`订单管理`→`订单与售后`) |
| `...003` | `points` | `用户余额` | `...000` → `...430` | `/commerce/points` | `views/commerce/points` | `el-icon-Wallet` | `4` | 幂等改名 (`余额管理`/`积分管理`→`用户余额`) |
| `...408` *(恢复)* | `commercePaymentSettings` | `统一支付平台` | `...000` → `...430` | `/commerce/payment-settings` | `views/commerce/payment-settings` | `el-icon-CreditCard` | `5` | 恢复 `status=1, is_deleted=0` |
| `...005` | `reconciliation` | `账目对账` | `...000` → `...430` | `/commerce/reconciliation` | `views/commerce/reconciliation` | `el-icon-DocumentChecked` | `6` | 幂等改名 (`账目核对`→`账目对账`) |
| `...420` | `promoCodes` | `充值优惠码` | `...000` → `...430` | `/commerce/promo-codes` | `views/commerce/promo-codes` | `el-icon-Ticket` | `7` | 保持启用 |
| `...327` | `commerceSettings` | `商城设置` | `...000` → `...430` | `/commerce/settings` | `views/commerce/settings` | `el-icon-Setting` | `8` | 保持启用 |

> **说明**：`el-icon-Briefcase` 与 `el-icon-CreditCard` 均已登记在 `Saber/src/router/menu.ts` 的 `canonicalElementIcons` 列表中。全部既有子叶子的 `path` 与 `code` 不变，保证后端 RBAC 校验与用户书签零失效。

#### 4.2.2 权限按钮归属与名称同步

- `1123598815738681401`（`commerce:payment:settings:view`）：`parent_id` 由 `...327` 迁回 `...408`，默认显示名更新为 `查看统一支付平台`。
- `1123598815738681402`（`commerce:payment:settings:edit`）：`parent_id` 由 `...327` 迁回 `...408`，默认显示名更新为 `管理统一支付平台`。
- 幂等清理旧按钮名称中的“积分/兑换”：
  - `...210`（`commerce:shop:view`）：`浏览可兑换商品` → `浏览商城商品`
  - `...211`（`commerce:shop:redeem`）：`提交兑换` → `下单购买`
  - `...403`（`commerce:me:recharge`）：`积分充值与本人查询` → `余额充值与记录`
  - `...404`（`commerce:payment:recharge:view`）：`查看充值订单` → `查看收款订单`
  - `...405`（`commerce:payment:refund`）：`发起充值退款` → `审核与发起退款`

#### 4.2.3 角色授权与顶部菜单幂等补齐规则

1. **补齐 `...408` 统一支付平台权限**：在 `blade_role_menu` 中，凡已拥有 `...401`（查看支付）或 `...402`（配置支付）任一权限按钮的角色，若尚无 `...408` 菜单记录，幂等插入 `(role_id, 1123598815738681408)`；同时**不自动授予**通用商城设置按钮 `1328`/`1329`。
2. **补齐 `...430` 商城运营分组**：在 `blade_role_menu` 中，凡已拥有任意商城运营子菜单/按钮（`...001`, `...002`, `...003`, `...004`, `...005`, `...408`, `...420`, `...327` 及对应按钮）的角色，若尚无 `...430`，幂等插入 `(role_id, 1123598815738681430)`。
3. **补齐顶部菜单挂载**：在 `blade_top_menu_setting` 中，凡已挂载 `1123598815738681000` 的 `top_menu_id`，若尚无 `...430`，幂等插入 `(top_menu_id, 1123598815738681430)`。

---

## 5. 迁移脚本设计 (`000028_commerce_unified_payment_ux.up.sql`)

```sql
-- 000028_commerce_unified_payment_ux.up.sql
-- 1. 新增统一支付平台租户策略表（零外键、零业务 CHECK、零触发器、零生成列）；
-- 2. 重组商城双栏菜单（在线商城 + 商城运营），恢复统一支付平台独立菜单并幂等回填授权与顶部菜单。

-- 1. 租户统一支付平台策略表
CREATE TABLE blade_commerce_payment_policy (
    id bigint PRIMARY KEY,
    balance_pay_enabled boolean NOT NULL DEFAULT true,
    balance_pay_sort integer NOT NULL DEFAULT 0,
    combo_pay_enabled boolean NOT NULL DEFAULT true,
    default_method varchar(16) COLLATE "C" NOT NULL DEFAULT 'AUTO',
    revision bigint NOT NULL DEFAULT 1,
    tenant_id varchar(12) COLLATE "C" NOT NULL,
    create_user bigint NOT NULL DEFAULT 0,
    create_dept bigint NOT NULL DEFAULT 0,
    create_time timestamp(3) without time zone NOT NULL,
    update_user bigint NOT NULL DEFAULT 0,
    update_time timestamp(3) without time zone NOT NULL,
    status smallint NOT NULL DEFAULT 1,
    is_deleted smallint NOT NULL DEFAULT 0
);

CREATE UNIQUE INDEX uq_c_payment_policy_tenant
    ON blade_commerce_payment_policy (tenant_id)
    WHERE is_deleted = 0;

COMMENT ON TABLE blade_commerce_payment_policy IS '租户统一支付平台全局策略';

-- 2. 新增顶级目录「商城运营」(1430)
INSERT INTO blade_menu (id, parent_id, code, name, alias, path, component, icon, sort, category, action, status, is_deleted)
VALUES (1123598815738681430, 0, 'commerceOps', '商城运营', '', '/commerce-ops', 'Layout', 'el-icon-Briefcase', 2, 1, '', 1, 0)
ON CONFLICT (id) DO NOTHING;

-- 3. 调整「在线商城」(1000) 及买家子菜单排序与默认名称（不覆盖租户自定义名称）
UPDATE blade_menu SET sort = 1, update_time = CURRENT_TIMESTAMP
WHERE id = 1123598815738681000 AND is_deleted = 0;

UPDATE blade_menu
SET name = CASE WHEN name IN ('商品兑换', '商城选购') THEN '商城选购' ELSE name END,
    sort = 1,
    icon = 'el-icon-ShoppingBag',
    update_time = CURRENT_TIMESTAMP
WHERE id = 1123598815738681200 AND is_deleted = 0;

UPDATE blade_menu
SET sort = 2,
    update_time = CURRENT_TIMESTAMP
WHERE id = 1123598815738681202 AND is_deleted = 0;

UPDATE blade_menu
SET name = CASE WHEN name IN ('我的积分', '我的余额') THEN '我的余额' ELSE name END,
    sort = 3,
    icon = 'el-icon-Wallet',
    update_time = CURRENT_TIMESTAMP
WHERE id = 1123598815738681201 AND is_deleted = 0;

-- 4. 将运营子菜单迁入「商城运营」(1430) 并更新排序与默认名称
UPDATE blade_menu SET parent_id = 1123598815738681430, sort = 1, update_time = CURRENT_TIMESTAMP
WHERE id = 1123598815738681001 AND is_deleted = 0;

UPDATE blade_menu SET parent_id = 1123598815738681430, sort = 2, update_time = CURRENT_TIMESTAMP
WHERE id = 1123598815738681002 AND is_deleted = 0;

UPDATE blade_menu SET parent_id = 1123598815738681430, sort = 3, update_time = CURRENT_TIMESTAMP
WHERE id = 1123598815738681004 AND is_deleted = 0;

UPDATE blade_menu SET name = '订单与售后', update_time = CURRENT_TIMESTAMP
WHERE id = 1123598815738681004 AND name IN ('兑换订单', '订单管理') AND is_deleted = 0;

UPDATE blade_menu SET parent_id = 1123598815738681430, sort = 4, icon = 'el-icon-Wallet', update_time = CURRENT_TIMESTAMP
WHERE id = 1123598815738681003 AND is_deleted = 0;

UPDATE blade_menu SET name = '用户余额', update_time = CURRENT_TIMESTAMP
WHERE id = 1123598815738681003 AND name IN ('积分账户', '积分管理', '余额管理') AND is_deleted = 0;

-- 5. 恢复独立「统一支付平台」(1408) 并挂入「商城运营」，回迁 1401/1402 支付权限按钮
UPDATE blade_menu
SET parent_id = 1123598815738681430,
    name = CASE WHEN name IN ('支付设置', '统一支付平台') THEN '统一支付平台' ELSE name END,
    icon = 'el-icon-CreditCard',
    sort = 5,
    status = 1,
    is_deleted = 0,
    update_time = CURRENT_TIMESTAMP
WHERE id = 1123598815738681408;

UPDATE blade_menu
SET parent_id = 1123598815738681408,
    update_time = CURRENT_TIMESTAMP
WHERE id IN (1123598815738681401, 1123598815738681402) AND is_deleted = 0;

UPDATE blade_menu SET parent_id = 1123598815738681430, sort = 6, update_time = CURRENT_TIMESTAMP
WHERE id = 1123598815738681005 AND is_deleted = 0;

UPDATE blade_menu SET name = '账目对账', update_time = CURRENT_TIMESTAMP
WHERE id = 1123598815738681005 AND name IN ('只读核对', '账目核对') AND is_deleted = 0;

UPDATE blade_menu SET parent_id = 1123598815738681430, sort = 7, update_time = CURRENT_TIMESTAMP
WHERE id = 1123598815738681420 AND is_deleted = 0;

UPDATE blade_menu SET parent_id = 1123598815738681430, sort = 8, update_time = CURRENT_TIMESTAMP
WHERE id = 1123598815738681327 AND is_deleted = 0;

-- 6. 幂等清理旧默认按钮名称中的“积分/兑换”
UPDATE blade_menu SET name = '浏览商城商品', update_time = CURRENT_TIMESTAMP
WHERE id = 1123598815738681210 AND name = '浏览可兑换商品' AND is_deleted = 0;

UPDATE blade_menu SET name = '下单购买', update_time = CURRENT_TIMESTAMP
WHERE id = 1123598815738681211 AND name = '提交兑换' AND is_deleted = 0;

UPDATE blade_menu SET name = '查看统一支付平台', update_time = CURRENT_TIMESTAMP
WHERE id = 1123598815738681401 AND name = '查看支付设置' AND is_deleted = 0;

UPDATE blade_menu SET name = '管理统一支付平台', update_time = CURRENT_TIMESTAMP
WHERE id = 1123598815738681402 AND name = '配置支付与充值档位' AND is_deleted = 0;

UPDATE blade_menu SET name = '余额充值与记录', update_time = CURRENT_TIMESTAMP
WHERE id = 1123598815738681403 AND name = '积分充值与本人查询' AND is_deleted = 0;

UPDATE blade_menu SET name = '查看收款订单', update_time = CURRENT_TIMESTAMP
WHERE id = 1123598815738681404 AND name = '查看充值订单' AND is_deleted = 0;

UPDATE blade_menu SET name = '审核与发起退款', update_time = CURRENT_TIMESTAMP
WHERE id = 1123598815738681405 AND name = '发起充值退款' AND is_deleted = 0;

-- 7. 幂等回填 role_menu：为已持 1401/1402 的角色恢复 1408 入口（避开 000024 已占用的 760000 号段）
INSERT INTO blade_role_menu (id, role_id, menu_id)
SELECT 1123598817738780000::bigint + row_number() OVER (ORDER BY roles.role_id),
       roles.role_id,
       1123598815738681408
FROM (
    SELECT DISTINCT role_id
    FROM blade_role_menu
    WHERE menu_id IN (1123598815738681401, 1123598815738681402)
) AS roles
WHERE NOT EXISTS (
    SELECT 1
    FROM blade_role_menu AS existing
    WHERE existing.role_id = roles.role_id
      AND existing.menu_id = 1123598815738681408
);

-- 8. 幂等回填 role_menu：为已持任意商城运营页面/按钮的角色补齐 1430 顶级目录
INSERT INTO blade_role_menu (id, role_id, menu_id)
SELECT 1123598817738790000::bigint + row_number() OVER (ORDER BY roles.role_id),
       roles.role_id,
       1123598815738681430
FROM (
    SELECT DISTINCT role_id
    FROM blade_role_menu
    WHERE menu_id IN (
        1123598815738681001, 1123598815738681002, 1123598815738681003,
        1123598815738681004, 1123598815738681005, 1123598815738681327,
        1123598815738681408, 1123598815738681420,
        1123598815738681401, 1123598815738681402
    )
) AS roles
WHERE NOT EXISTS (
    SELECT 1
    FROM blade_role_menu AS existing
    WHERE existing.role_id = roles.role_id
      AND existing.menu_id = 1123598815738681430
);

-- 9. 幂等补齐顶部导航：已绑定 1000 的顶部导航按 (tenant_id, top_menu_id) 同步加入 1430
INSERT INTO blade_top_menu_setting (id, tenant_id, top_menu_id, menu_id)
SELECT 1123598818738780000::bigint + row_number() OVER (ORDER BY top_menus.tenant_id, top_menus.top_menu_id),
       top_menus.tenant_id,
       top_menus.top_menu_id,
       1123598815738681430
FROM (
    SELECT DISTINCT tenant_id, top_menu_id
    FROM blade_top_menu_setting
    WHERE menu_id = 1123598815738681000
) AS top_menus
WHERE NOT EXISTS (
    SELECT 1
    FROM blade_top_menu_setting AS existing
    WHERE existing.tenant_id = top_menus.tenant_id
      AND existing.top_menu_id = top_menus.top_menu_id
      AND existing.menu_id = 1123598815738681430
);
```

---

## 6. 迁移、验证与回滚策略

- **迁移执行器**：使用 `go run ./scripts/cmd/migrate` 在 PostgreSQL 18 上验证：
  1. **空库初始化路径**：`000001` → `000028` 全量按序执行，Schema 校验确认 `blade_commerce_payment_policy` 匹配 `postgres_manifest.json`（共 33 张表）且 `VerifyPostgreSQLArchitectureRedlines` 零违规。
  2. **存量库升级路径**：由 `000027` 已迁移状态升级至 `000028`，校验既有的商品价格、账户余额、历史订单、自定义菜单名称未被篡改，仅新增 `1430`、恢复 `1408` 并补齐角色/顶部菜单。
- **回滚/兼容方案**：遵循 `go-blade` 仅前向迁移原则；若需紧急灰度回退功能表现，无需回滚数据库结构，可通过将 `payment_policy` 设为 `balance_pay_enabled = true, combo_pay_enabled = true, default_method = 'AUTO'` 实现逻辑等价回退。

---

## 7. 变更记录

| 版本 | 日期 | 作者 | 变更摘要 |
| --- | --- | --- | --- |
| `0.1` | `2026-12-06` | Antigravity | 初稿编写：`blade_commerce_payment_policy` 表设计及 `000028` 菜单权限迁移草案 |
| `0.2` | `2026-12-06` | Antigravity | 同步 `000028` 实际落地实现：避让 `000024` 已占用的 `blade_role_menu` 号段改用 `780000`/`790000`、`blade_top_menu_setting` 显式按 `(tenant_id, top_menu_id)` 继承租户、买家菜单 `1200`/`1201`/`1202` 保护租户自定义名称，并关联 `TEST-REQ-2026-048` |
