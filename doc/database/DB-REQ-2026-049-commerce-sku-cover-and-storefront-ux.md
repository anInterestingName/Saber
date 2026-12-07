# 商城规格独立配图、订单封面快照与货架展示策略数据库设计文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 模块/实体 | Commerce 商品规格 (`blade_commerce_sku`)、订单项 (`blade_commerce_order_item`)、租户策略 (`blade_commerce_shop_policy`) |
| 设计编号 | `DB-REQ-2026-049` |
| 文档版本 | `0.2` |
| 关联需求 | [REQ-2026-049](../requirements/REQ-2026-049-commerce-sku-cover-and-storefront-ux.md) |
| 关联详细设计 | [DESIGN-REQ-2026-049](../design/DESIGN-REQ-2026-049-commerce-sku-cover-and-storefront-ux.md) |
| 关联测试文档 | [TEST-REQ-2026-049](../test/TEST-REQ-2026-049-commerce-sku-cover-and-storefront-ux.md) |
| 目标版本/迭代 | `go-blade` PostgreSQL 迁移 `000029_commerce_sku_cover_and_shelf_policy.up.sql`（已落地并通过 PG 18 实库验收） |
| 文档状态 | 开发中（迁移 `000029` 与 PG 18 实库集成已验，待目标环境人工验收） |
| 设计负责人 | Antigravity |
| 评审人 | 后端 / 数据库 / 测试（待指定） |
| 最后更新日期 | `2026-12-07` |

---

## 2. 设计摘要与数据归属

### 2.1 设计摘要

- **设计目标**：严格遵循 `go-blade/AGENTS.md §3.5` 持久化规范与 §3.5.5 架构红线，在现有 3 张 Commerce 核心业务表各增补 1 个精确字段，以支撑：
  1. **SKU 独立封面配图**（可空，`NULL` 时回退所属 `blade_commerce_product.cover_attach_id`）；
  2. **订单项成交封面快照**（可空，余额兑换与直付/混合支付成单时固化有效封面，不受后续商品/规格换图影响）；
  3. **租户级买家货架展示模式**（`shelf_display_mode`，默认 `'flat'` 兼容既有按规格平铺习惯，可选 `'grouped'` 按商品聚合）。
- **变更范围**：
  - `blade_commerce_sku`：新增可空列 `cover_attach_id bigint`。
  - `blade_commerce_order_item`：新增可空列 `cover_attach_id bigint`。
  - `blade_commerce_shop_policy`：新增非空列 `shelf_display_mode varchar(16) COLLATE "C" NOT NULL DEFAULT 'flat'`。
  - 同步更新 `services/commerce/internal/schema/postgres_manifest.json` 校验基线。
- **范围外（不涉及结构变更）**：
  - `blade_commerce_product`：已有 `cover_attach_id bigint` 保持不变，作为商品（SPU）默认主图继续使用。
  - `blade_menu` / 权限种子表：全页商品编辑工作台采用 `/commerce/catalog?view=editor&id=...` URL Query 状态切换，**不新增菜单或权限记录**。
  - 公共 `SettingsService` 相关表：不改表，沿用同库 `blade_commerce_shop_policy`。

### 2.2 数据归属

| 实体/表 | 归属 | 隔离键 | 上下文来源 | 说明 |
| --- | --- | --- | --- | --- |
| `blade_commerce_sku` | 租户业务表 | `tenant_id` | 认证上下文 `s.Tenant` | 每个规格归属唯一商品与租户；`cover_attach_id` 引用的资源必须属同租户 |
| `blade_commerce_order_item` | 租户+订单事实表 | `tenant_id` | 订单主体 & `s.Tenant` | 成交时一次性固化，写后不可修改；逻辑隔离同订单 |
| `blade_commerce_shop_policy` | 租户配置表 | `tenant_id` | 认证上下文 `s.Tenant` | 每租户至多一条活跃配置（`WHERE is_deleted = 0`） |

### 2.3 变更清单

| 表名 | 作用 | 变更类型 | 租户级 | 说明 |
| --- | --- | --- | :---: | --- |
| `blade_commerce_sku` | 商品规格表 | 加可空列 + 注释 | 是 | `cover_attach_id bigint`；空值表示沿用所属 `blade_commerce_product.cover_attach_id` |
| `blade_commerce_order_item` | 订单明细快照表 | 加可空列 + 注释 | 是 | `cover_attach_id bigint`；记录成交瞬间冻结的有效封面附件 ID；历史单据留空 |
| `blade_commerce_shop_policy` | 商城租户策略表 | 加非空列 + 注释 | 是 | `shelf_display_mode varchar(16) COLLATE "C" NOT NULL DEFAULT 'flat'`；0 数据库业务 `CHECK` |

---

## 3. 数据模型

### 3.1 实体关系图

~~~mermaid
erDiagram
    PRODUCT ||--o{ SKU : "SPU 默认主图兜底"
    SKU ||--o{ ORDER_ITEM : "成单冻结有效封面"
    PRODUCT {
        bigint id PK
        bigint cover_attach_id "已有: SPU 默认主图附件ID"
        varchar tenant_id
    }
    SKU {
        bigint id PK
        bigint product_id "所属商品"
        varchar code "不可变规格编码"
        varchar name "规格名称"
        bigint points_price "单价(分)"
        bigint cover_attach_id "新增: 规格专属封面ID, NULL=沿用商品主图"
        bigint lock_version
        varchar tenant_id
        smallint status
        smallint is_deleted
    }
    ORDER_ITEM {
        bigint id PK
        bigint order_id "订单ID"
        bigint product_id "商品ID"
        bigint sku_id "规格ID"
        bigint cover_attach_id "新增: 成交封面快照(SKU ?? Product), 可空"
        varchar tenant_id
    }
    SHOP_POLICY {
        bigint id PK
        text default_exchange_notice "默认兑换须知"
        varchar stock_display_mode "exact | level"
        integer low_stock_threshold "1..999999"
        varchar shelf_display_mode "新增: flat(默认) | grouped"
        bigint lock_version "共享 CAS 版本号"
        varchar tenant_id
        smallint status
        smallint is_deleted
    }
~~~

### 3.2 架构红线与约束说明

| 约束规则 | 执行策略 | 说明 |
| --- | --- | --- |
| 0 外键 (`FOREIGN KEY`) | 严格禁止 | `cover_attach_id` 不建物理外键指向资源库附件表；应用层在事务外通过 `validateProductCover` 校验附件存在与租户归属 |
| 0 业务 `CHECK` 约束 | 严格禁止 | `shelf_display_mode` 枚举（`'flat'` / `'grouped'`）完全由应用层 `catalog.Service` 白名单校验，不加数据库 `CHECK` |
| 0 触发器 / 存储过程 / 生成列 | 严格禁止 | 订单封面快照与有效封面回退逻辑完全收敛于 Go 领域服务（`catalog` / `order`），不建数据库触发器或 `GENERATED` 列 |
| 唯一索引与并发版本 | 复用 `uk_c_shop_policy_tenant` | `blade_commerce_shop_policy` 继续共享 `WHERE is_deleted = 0` 唯一索引与 `lock_version` 行级 CAS |
| 历史迁移不可变原则 | 遵守 | 仅通过新增 `000029_*.up.sql` 向前演化，不改写任何历史迁移文件 |

---

## 4. 表结构设计与持久化契约

### 4.1 `blade_commerce_sku` 新增列

| 字段 | PostgreSQL 类型 | 可空 | 默认值 | 说明 |
| --- | --- | :---: | --- | --- |
| `cover_attach_id` | `bigint` | 是 | `NULL` | 规格专属封面附件 ID；为 `NULL` 时自动沿用所属商品 `blade_commerce_product.cover_attach_id` |

- **GORM 模型 (`services/commerce/internal/model/model.go`)**：
  `CoverAttachID *snowflake.ID`（tag：`gorm:"column:cover_attach_id;type:bigint" json:"cover_attach_id"`）。
- **Store 更新白名单 (`services/commerce/internal/persistence/store.go`)**：
  `UpdateCatalog` 中 `*model.SKU` 的 `updates` map **必须包含** `updates["cover_attach_id"] = e.CoverAttachID`，否则显式清除独立封面（置为 `nil`）不会持久化。

### 4.2 `blade_commerce_order_item` 新增列

| 字段 | PostgreSQL 类型 | 可空 | 默认值 | 说明 |
| --- | --- | :---: | --- | --- |
| `cover_attach_id` | `bigint` | 是 | `NULL` | 成交快照：下单事务固化有效封面附件 ID（`sku.CoverAttachID` 非空取之，否则取 `product.CoverAttachID`）；历史存量或双方无图时为 `NULL` |

- **GORM 模型 (`services/commerce/internal/model/model.go`)**：
  `CoverAttachID *snowflake.ID`（tag：`gorm:"column:cover_attach_id;type:bigint" json:"cover_attach_id"`）。
- **读写路径要求**：
  - `internal/order/order.go` 的 `Redeem` 与 `internal/order/direct_fulfill.go` 的 `FulfillDirectPurchase` 均写入该快照字段。
  - `order.Get`（`Select(...)` 字段列表）与 `order.List`（批量查询 `order_item` 的 `Select(...)` 列表）均需显式包含 `cover_attach_id`，避免丢字段造成前端列表/详情取不到快照图。

### 4.3 `blade_commerce_shop_policy` 新增列

| 字段 | PostgreSQL 类型 | 可空 | 默认值 | 说明 |
| --- | --- | :---: | --- | --- |
| `shelf_display_mode` | `varchar(16) COLLATE "C"` | 否 | `'flat'` | 买家端货架展示模式：`'flat'`（按规格平铺，**默认兼容老习惯**）、`'grouped'`（按商品聚合） |

- **GORM 模型 (`services/commerce/internal/model/shop_policy.go`)**：
  `ShelfDisplayMode string`（tag：`gorm:"column:shelf_display_mode;type:varchar(16);not null;default:'flat'" json:"shelf_display_mode"`）。
- **SQLite 单测兼容**：
  `CreateCatalog`（或 `persistence/store.go` 插入 `*model.ShopPolicy`）时若 `ShelfDisplayMode == ""` 显式赋 `'flat'`，保证 SQLite AutoMigrate 测试与只调某一个设置接口建行时的列完整合法性。
- **正交写入不变量**：

| 操作 | 更新列清单 | 并发控制 | 说明 |
| --- | --- | --- | --- |
| `SaveShopPolicy` | `default_exchange_notice`, `lock_version + 1`, `update_user`, `update_time` | `FOR UPDATE` + `lock_version` CAS | 不改写 `stock_display_mode`、`low_stock_threshold`、`shelf_display_mode`；建行写 `'flat'` |
| `SaveShopStockDisplayPolicy` | `stock_display_mode`, `low_stock_threshold`, `lock_version + 1`, `update_user`, `update_time` | `FOR UPDATE` + `lock_version` CAS | 不改写 `default_exchange_notice`、`shelf_display_mode`；建行写 `'flat'` |
| `SaveShopShelfDisplayPolicy`（新增） | `shelf_display_mode`, `lock_version + 1`, `update_user`, `update_time` | `FOR UPDATE` + `lock_version` CAS | 不改写其余策略字段；首次建行写 `default_exchange_notice = ''`、`stock_display_mode = 'exact'`、`low_stock_threshold = 5` |

---

## 5. 前向迁移 DDL（`000029_commerce_sku_cover_and_shelf_policy.up.sql`）

> 目标路径：`go-blade/deploy/sql/postgresql/migrations/000029_commerce_sku_cover_and_shelf_policy.up.sql`

~~~sql
ALTER TABLE blade_commerce_sku
    ADD COLUMN cover_attach_id bigint;

COMMENT ON COLUMN blade_commerce_sku.cover_attach_id IS '规格专属封面附件ID；为空表示沿用所属商品主图';

ALTER TABLE blade_commerce_order_item
    ADD COLUMN cover_attach_id bigint;

COMMENT ON COLUMN blade_commerce_order_item.cover_attach_id IS '成交快照：下单时生效的规格或商品封面附件ID；历史存量或无封面为空';

ALTER TABLE blade_commerce_shop_policy
    ADD COLUMN shelf_display_mode varchar(16) COLLATE "C" NOT NULL DEFAULT 'flat';

COMMENT ON COLUMN blade_commerce_shop_policy.shelf_display_mode IS '买家端货架展示模式：flat=按规格平铺（默认兼容老习惯），grouped=按商品聚合';
~~~

---

## 6. 存量兼容、发布顺序与验收清单

### 6.1 存量兼容与性能影响

1. **老租户零突变**：`blade_commerce_shop_policy` 存量行自动由 `DEFAULT 'flat'` 填充 `'flat'`，无记录租户读取时兜底返回 `'flat'`，上线瞬间保持按规格平铺原状。
2. **存量商品与订单零破坏**：`blade_commerce_sku.cover_attach_id` 存量皆为 `NULL`，自动继承商品主图；`blade_commerce_order_item.cover_attach_id` 存量皆为 `NULL`，历史订单正常展示分类渐变图，无需大规模回填锁表。
3. **DDL 锁表评估**：PostgreSQL 11+ 对带常量 `DEFAULT 'flat'` 的 `ADD COLUMN ... NOT NULL` 以及可空 `ADD COLUMN` 均为仅修改系统目录的秒级操作，不重写堆表，不会阻塞线上业务流量。

### 6.2 发布顺序与回滚预案

1. **发布顺序**：数据库增量迁移至 `000029` → 发布 `services/commerce` → 发布 `services/gateway` → 发布 `Saber` 前端资源。
2. **回滚策略**：禁止执行破坏性 `DROP COLUMN`；若需紧急将所有租户恢复平铺展示，可通过商城设置页面或一条前向 `UPDATE` 将 `shelf_display_mode` 切回 `'flat'`。

### 6.3 PostgreSQL 真实库验收清单（`BE-01` / `BE-06` 隔离 `postgres:18-alpine` 已执行通过）

- [x] **空库初始化一致性**：隔离 PostgreSQL 18 从 `000001` 执行至 `000029`，`VerifyPostgreSQLArchitectureRedlines` 0 违规，`services/commerce/internal/schema` 测试（16/16）全部通过且 `postgres_manifest.json` 校验和一致。
- [x] **存量升级一致性**：从 `000028` 存量数据库增量升级至 `000029`（`TestPostgreSQLSKUCoverAndShelfPolicyUpgrade`），验证 `blade_commerce_shop_policy` 自动填充 `'flat'`，且空库与升级库表结构摘要 100% 一致。
- [x] **集成并发验收**：`services/commerce/internal/persistence`（7/7）与 `services/commerce/internal/server` PG 集成测试（含 `TestPostgreSQLCommerce/规格独立封面_订单封面快照与货架展示策略并发CAS`）全部通过，覆盖 SKU 独立封面持久化/清除回退、订单双链路封面快照不可变、三项策略正交 CAS（`48205`）与边界校验。

---

## 7. 变更记录

| 日期 | 版本 | 变更内容 | 原因 | 迁移影响 | 修改人 |
| --- | --- | --- | --- | --- | --- |
| `2026-12-07` | `0.1` | 初稿：规划 `000029` 迁移扩展 3 张表的规格封面、订单封面快照与默认 `flat` 货架展示策略列，遵守零外键/零 `CHECK`/零触发器红线 | 支撑 `REQ-2026-049` 全链路持久化 | 规划迁移 `000029` 与 `postgres_manifest.json` | Antigravity |
| `2026-12-07` | `0.2` | 同步 `000029` 迁移落地与隔离 PostgreSQL 18 实库空库/升级/架构红线/并发 CAS 集成验证结果，关联 `TEST-REQ-2026-049` | `BE-01`~`BE-06` 实现与 PG 18 实库验收完成 | `000029_commerce_sku_cover_and_shelf_policy.up.sql` 与 `postgres_manifest.json` 已校验通过 | Antigravity |
