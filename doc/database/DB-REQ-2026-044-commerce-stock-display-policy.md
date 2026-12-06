# 商城买家端库存展示模式设置数据库设计文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 模块/实体 | Commerce 租户级店铺策略 (`blade_commerce_shop_policy`) |
| 设计编号 | `DB-REQ-2026-044` |
| 文档版本 | `0.2` |
| 关联需求 | [REQ-2026-044](../requirements/REQ-2026-044-commerce-stock-display-policy.md) |
| 关联详细设计 | [DESIGN-REQ-2026-044](../design/DESIGN-REQ-2026-044-commerce-stock-display-policy.md) |
| 关联测试文档 | [TEST-REQ-2026-044](../test/TEST-REQ-2026-044-commerce-stock-display-policy.md) |
| 目标版本/迭代 | `go-blade` PostgreSQL `000022_commerce_stock_display_policy.up.sql`（已落盘并实测验收） |
| 文档状态 | 已迁移/已验证 |
| 设计负责人 | Antigravity |
| 评审人 | 后端 / 数据库 / 测试（待指定） |
| 最后更新日期 | `2026-12-06` |

---

## 2. 设计摘要与数据归属

### 2.1 设计摘要

- **设计目标**：遵循 `go-blade/AGENTS.md §3.5` 持久化规范，在既有租户店铺策略表 `blade_commerce_shop_policy` 扩展买家端库存展示模式（`stock_display_mode`）与低库存阈值（`low_stock_threshold`），支撑同库原子读取、CAS 并发更新及存量数据零破坏升级。
- **变更范围**：
  - 修改 1 张存量表 `blade_commerce_shop_policy`：新增 `stock_display_mode` 与 `low_stock_threshold` 两个非空列及列注释。
  - 同步更新 `services/commerce/internal/schema/postgres_manifest.json` 的表结构校验摘要。
- **范围外（不涉及结构变更）**：
  - `blade_commerce_product` / `blade_commerce_sku` / `blade_commerce_card`：**不改表**。本期确定为租户级统一设置，不做商品或 SKU 级覆盖列。
  - `blade_commerce_order` / `blade_commerce_order_item`：**不改表**。库存展示策略仅影响买家浏览态，不改变成交事实与订单快照。
  - 公共 `SettingsService` 相关表：**不改表**。未接入布尔受管设置系统。

### 2.2 数据归属

| 实体/表 | 归属 | 隔离键 | 上下文来源 | 说明 |
| --- | --- | --- | --- | --- |
| `blade_commerce_shop_policy` | 租户级配置表 | `tenant_id` | 服务端认证上下文 `s.Tenant` | 每个经营租户至多一条有效记录（`is_deleted = 0`） |

### 2.3 变更清单

| 表名 | 作用 | 变更类型 | 租户级 | 说明 |
| --- | --- | --- | :---: | --- |
| `blade_commerce_shop_policy` | 商城租户级策略 | 加列 + 列注释 | 是 | 新增 `stock_display_mode`（默认 `'exact'`）与 `low_stock_threshold`（默认 `5`）；不新增数据库业务 `CHECK` 约束 |

---

## 3. 数据模型

### 3.1 实体关系图

~~~mermaid
erDiagram
    SHOP_POLICY {
        bigint id PK
        text default_exchange_notice "默认兑换须知"
        varchar stock_display_mode "新增: exact | level, 默认 exact"
        integer low_stock_threshold "新增: 1..999999, 默认 5"
        bigint lock_version "乐观并发版本号"
        varchar tenant_id "租户隔离键 (部分唯一索引)"
        bigint create_user
        bigint create_dept
        timestamp create_time
        bigint update_user
        bigint update_time
        smallint status "固定为 1"
        smallint is_deleted "0正常 1已删除"
    }
~~~

### 3.2 关系、唯一索引与约束兼容说明

| 对象 | 来源版本 | 规则说明 |
| --- | --- | --- |
| `uk_c_shop_policy_tenant` | `000011` | 部分唯一索引 `CREATE UNIQUE INDEX uk_c_shop_policy_tenant ON blade_commerce_shop_policy (tenant_id) WHERE is_deleted = 0;`。保障单租户仅有一份统一策略记录；「兑换须知」与「库存展示」共享同一行与 `lock_version`。 |
| `ck_c_shop_policy_notice_length` / `version` / `state` | `000011` | 历史已有约束保持原样不改（遵守 `AGENTS.md §3.5.5` 不改写已执行迁移规则）。 |
| 无新增业务 `CHECK` 约束 | `000022` | 严格遵循 `go-blade/AGENTS.md §3.5.5` 硬性红线：**严禁**在数据库设置业务 `CHECK` 约束（包括枚举集合、数值业务规则）；`stock_display_mode`（`'exact'` / `'level'`）与 `low_stock_threshold`（`1 ~ 999999`）统一由应用层 `catalog.Service` 在事务写入前校验，并配合表列 `NOT NULL DEFAULT` 保障非空基线。 |

---

## 4. 表结构设计与变更详情

### 4.1 `blade_commerce_shop_policy` 新增字段

| 字段 | PostgreSQL 类型 | 可空 | 默认值 | 说明 |
| --- | --- | :---: | --- | --- |
| `stock_display_mode` | `varchar(16) COLLATE "C"` | 否 | `'exact'` | 买家端卡密库存展示模式：`'exact'`（精确数量）、`'level'`（三档状态提示） |
| `low_stock_threshold` | `integer` | 否 | `5` | 买家端卡密低库存（「少量」）判断阈值（`1 ~ 999999`）；`1 <= 库存 <= 阈值` 判定为 `LOW` |

> **SQLite 单测兼容说明**：后端内存/临时 SQLite 单测通过 GORM `AutoMigrate` 建表，需在 `model.ShopPolicy` 对应字段上声明明确 tag：`gorm:"type:varchar(16);not null;default:'exact'"` 与 `gorm:"not null;default:5"`，并在 `persistence/store.go` 的 `CreateCatalog` 初始化插入时对缺省零值显式回落为 `'exact'` 与 `5`，确保首次只保存「兑换须知」或只保存「库存展示」时另一侧字段值均严格合法。

### 4.2 查询、并发写入与不变量

| 操作 | 条件/字段 | 并发控制 | 说明 |
| --- | --- | --- | --- |
| 读取策略 (`readShopPolicy`) | `tenant_id = ? AND is_deleted = 0 AND status = 1` | 普通快照读 | 无记录时内存兜底 `StockDisplayMode = 'exact'`, `LowStockThreshold = 5`, `LockVersion = '0'` |
| 更新兑换须知 (`SaveShopPolicy`) | 仅更新 `default_exchange_notice`, `lock_version + 1`, `update_user`, `update_time` | `FOR UPDATE` 行锁 + `WHERE lock_version = ?` CAS | 不改写 `stock_display_mode` 与 `low_stock_threshold`；首次建行写 `'exact'` / `5` |
| 更新库存展示 (`SaveShopStockDisplayPolicy`) | 仅更新 `stock_display_mode`, `low_stock_threshold`, `lock_version + 1`, `update_user`, `update_time` | `FOR UPDATE` 行锁 + `WHERE lock_version = ?` CAS | 不改写 `default_exchange_notice`；首次建行写 `default_exchange_notice = ''` |

---

## 5. 前向迁移 DDL（`000022_commerce_stock_display_policy.up.sql`）

> 路径：`go-blade/deploy/sql/postgresql/migrations/000022_commerce_stock_display_policy.up.sql`（若合入时 `000022` 已被占用则按最新编号顺延）。

~~~sql
ALTER TABLE blade_commerce_shop_policy
    ADD COLUMN stock_display_mode varchar(16) COLLATE "C" NOT NULL DEFAULT 'exact',
    ADD COLUMN low_stock_threshold integer NOT NULL DEFAULT 5;

COMMENT ON COLUMN blade_commerce_shop_policy.stock_display_mode IS '买家端卡密库存展示模式：exact=精确数量，level=状态提示';
COMMENT ON COLUMN blade_commerce_shop_policy.low_stock_threshold IS '买家端卡密低库存阈值（1..999999），小于等于该值展示少量提示';
~~~

---

## 6. 存量兼容、发布与验收清单

### 6.1 存量兼容与回填充

- **存量数据零破坏**：`blade_commerce_shop_policy` 存量行自动由 `NOT NULL DEFAULT` 填充为 `stock_display_mode = 'exact'`、`low_stock_threshold = 5`，与改造前展示行为 100% 一致，无需额外 `UPDATE` 回填脚本。
- **物理锁表影响**：`blade_commerce_shop_policy` 为每租户至多 1 行的极小配置表，PostgreSQL 11+ 对带常量的 `ADD COLUMN ... NOT NULL DEFAULT` 为元数据秒级操作，不重写表数据。

### 6.2 发布顺序与回滚策略

1. **发布顺序**：
   - 备份目标 PostgreSQL 数据库并执行增量迁移至 `000022`；
   - 升级 `services/commerce`（新代码兼容读写新列并输出 `stock_status`）；
   - 升级 `services/gateway`（发布新路由 `/blade-commerce/settings/stock-display` 及扩展 VO 字段）；
   - 发布 `Saber` 前端静态资源。
2. **回滚 / 前向修正策略**：
   - 若迁移后需回退应用版本：旧版 `Commerce` 对 `blade_commerce_shop_policy` 的读取与 `SaveShopPolicy` 仅写入已有列，新增列的 `DEFAULT` 保障旧版插入仍能正常执行；禁止执行破坏性 `DROP COLUMN` 回滚。
   - 若运行期 `level` 模式需要紧急恢复精确展示，运营可在后台一键切回 `exact` 或通过前向 SQL 将对应租户 `stock_display_mode` 重置为 `'exact'`。

### 6.3 PostgreSQL 真实库验收清单

- [x] **空库初始化一致性**：已在隔离 `postgres:18-alpine` 实例执行 `000001`~`000022` 全量迁移，`go test -count=1 -v -tags=integration ./services/commerce/internal/schema/...`（12/12 项全部通过）；`postgres_manifest.json` 中 `blade_commerce_shop_policy` 摘要更新为 `20ea178b39bacee0ead4ccf1a441bf921c8f51b4697775e3ee371d86527dabd6`，其余 30 张表与 baseline 零漂移。
- [x] **存量升级一致性**：已在隔离 PG 18 实例预置 `000021` 存量 `blade_commerce_shop_policy` 行并增量迁移至 `000022`，实测存量记录自动回填 `stock_display_mode = 'exact'`、`low_stock_threshold = 5`，且升级库与空库初始化 `blade_commerce_shop_policy` 摘要一致为 `20ea178b39bacee0ead4ccf1a441bf921c8f51b4697775e3ee371d86527dabd6`。
- [x] **持久化集成测试**：`go test -count=1 -v -tags=integration ./services/commerce/internal/server/...`（含 `TestShopUXStockDisplayPolicyLifecycleAndMasking` 与 PG 集成套件）全部通过，验证首次建行互不污染、交替更新字段正交保留及 `lock_version` CAS 冲突返回 `48205`（`xerr.CommerceConflict`，临时容器已清理）。

---

## 7. 变更记录

| 日期 | 版本 | 变更内容 | 原因 | 迁移影响 | 修改人 |
| --- | --- | --- | --- | --- | --- |
| `2026-12-06` | `0.1` | 初稿：规划 `000022_commerce_stock_display_policy.up.sql` 扩展 `blade_commerce_shop_policy` 2 个非空列，无数据库业务 `CHECK` 约束 | 支撑租户级库存展示策略与自定义阈值持久化 | 新增迁移 `000022` + 更新 `postgres_manifest.json` | Antigravity |
| `2026-12-06` | `0.2` | 落盘 `000022` 迁移并完成隔离 PostgreSQL 18 空库初始化/存量升级/集成验证；关联测试文档并修正并发冲突码为 `48205` | `BE-01`~`BE-03` 迁移与真实 PG 18 集成测试全部通过 | 迁移 `000022` 与 `postgres_manifest.json` 已验证 | Antigravity |
