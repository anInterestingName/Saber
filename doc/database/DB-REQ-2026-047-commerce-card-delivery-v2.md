# 卡密多规格一对一交付、复合卡密格式与库存工作台升级数据库设计文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 模块/实体 | Commerce 目录 (`product`/`sku`)、订单项 (`order_item`)、卡密库存 (`card`) |
| 设计编号 | `DB-REQ-2026-047` |
| 文档版本 | `0.2` |
| 关联需求 | [REQ-2026-047](../requirements/REQ-2026-047-commerce-card-delivery-v2.md) |
| 关联详细设计 | [DESIGN-REQ-2026-047](../design/DESIGN-REQ-2026-047-commerce-card-delivery-v2.md) |
| 关联测试 | [TEST-REQ-2026-047](../test/TEST-REQ-2026-047-commerce-card-delivery-v2.md) |
| 目标版本/迭代 | `go-blade` PostgreSQL 迁移 `000027_commerce_card_delivery_v2.up.sql`（合入 `develop` 避让 `REQ-2026-046` 的 `000026`，已通过 PG 18 实库空库/升级与架构红线验证） |
| 文档状态 | 开发中 |
| 设计负责人 | Antigravity |
| 评审人 | 后端 / 数据库 / 测试（待指定） |
| 最后更新日期 | `2026-12-06` |

---

## 2. 设计摘要与红线约束

### 2.1 设计摘要

1. **SPU/SKU 一对一交付配置与复合格式模板**：在 `blade_commerce_product` 增加 `card_format_json`，在 `blade_commerce_sku` 增加 8 个覆盖列（按钮文案、兑换地址、使用说明模式与正文、兑换须知模式与正文、卡密格式模式与模板 JSON），**`refundable` 保持在 `blade_commerce_product` 统一控制，不在 SKU 表加列**。
2. **订单不可变快照**：在 `blade_commerce_order_item` 增加 `card_format_json`，配合既有 `usage_button_text`、`redeem_url`、`usage_guide`、`exchange_notice`，确保下单时冻结 SKU 实际生效的交付信息与解析模板。
3. **未售卡密逻辑删除后重导与索引增强**：将 `blade_commerce_card` 存量全行唯一约束/索引（`uq_c_card_hash`、`uq_c_card_hash_padspace`）替换为 PostgreSQL 原生**部分唯一索引** `uq_c_card_hash_live ... WHERE is_deleted = 0`，并新增按内容哈希跨 SKU 盲索引反查与按订单项查卡的部分索引。

### 2.2 强制红线（`go-blade/AGENTS.md §3.5.5`）

- **严禁外键**：不新增任何 `FOREIGN KEY` / `REFERENCES`。
- **严禁业务 `CHECK` 约束**：不新增任何枚举集合、JSON 格式、长度或条件 `CHECK` 约束；`usage_guide_mode` / `notice_mode` / `card_format_mode`、URL 协议、JSON Schema 等全部收敛在应用层（Gateway + `catalog.Service`）。
- **严禁触发器与生成列**：不新增 `TRIGGER`、`FUNCTION` 或 `GENERATED ALWAYS AS ... STORED`。
- **严禁改写历史迁移**：不修改 `000001`~`000025` 已有 SQL 文件；全部变更通过新版本增量迁移执行，并同步更新 `services/commerce/internal/schema/postgres_manifest.json`。

---

## 3. 数据模型与实体关系

~~~mermaid
erDiagram
    PRODUCT {
        bigint id PK
        varchar usage_button_text "商品默认主按钮文案"
        varchar redeem_url "商品默认兑换地址"
        text usage_guide "商品默认使用指引"
        varchar notice_mode "default | prepend | override"
        text exchange_notice "商品默认兑换须知"
        boolean refundable "商品统一退换策略(不下沉SKU)"
        text card_format_json "新增: 商品默认卡密格式JSON"
    }
    SKU {
        bigint id PK
        bigint product_id
        varchar usage_button_text "新增: 留空继承商品默认"
        varchar redeem_url "新增: 留空继承商品默认"
        varchar usage_guide_mode "新增: inherit | custom"
        text usage_guide "新增: 规格独立使用说明"
        varchar notice_mode "新增: inherit | prepend | override"
        text exchange_notice "新增: 规格独立兑换须知"
        varchar card_format_mode "新增: inherit | custom"
        text card_format_json "新增: 规格独立卡密格式JSON"
    }
    ORDER_ITEM {
        bigint id PK
        bigint sku_id
        varchar usage_button_text "成交快照: 生效按钮文案"
        varchar redeem_url "成交快照: 生效兑换地址"
        text usage_guide "成交快照: 生效使用说明"
        text exchange_notice "成交快照: 生效兑换须知"
        text card_format_json "新增: 成交快照卡密格式JSON"
    }
    CARD {
        bigint id PK
        bigint sku_id
        bigint batch_id
        bytea ciphertext "AES-GCM密文(绑定tenant+product+sku)"
        char content_hash "HMAC-SHA256盲索引(绑定tenant+sku)"
        bigint order_item_id "已售订单项ID"
        smallint status "1可售 2已售 3停用"
        smallint is_deleted "0正常 1已逻辑删除"
    }
    PRODUCT ||--o{ SKU : "1:N 应用层校验"
    SKU ||--o{ CARD : "1:N 应用层校验"
~~~

---

## 4. 增量迁移 DDL 设计（`000027_commerce_card_delivery_v2.up.sql`）

> 迁移版本号注记：原设计基线为 `000025`；合入 `develop` 时 `000026` 已分配给 `REQ-2026-046`，本需求增量迁移按规范顺延为 `000027_commerce_card_delivery_v2.up.sql`。

### 4.1 `blade_commerce_product` 增量列

| 列名 | PostgreSQL 类型 | 可空 | 默认值 | 说明 |
| --- | --- | :---: | --- | --- |
| `card_format_json` | `text COLLATE "C"` | 否 | `''` | 商品默认卡密格式模板 JSON；空串等价单行原样 `plain` |

### 4.2 `blade_commerce_sku` 新增 8 列

| 列名 | PostgreSQL 类型 | 可空 | 默认值 | 说明 |
| --- | --- | :---: | --- | --- |
| `usage_button_text` | `varchar(40) COLLATE "C"` | 否 | `''` | 规格专属主按钮文案；空串表示继承商品默认 |
| `redeem_url` | `varchar(500) COLLATE "C"` | 否 | `''` | 规格专属外部兑换链接；空串表示继承商品默认 |
| `usage_guide_mode` | `varchar(16) COLLATE "C"` | 否 | `'inherit'` | 规格使用说明模式：`inherit`（继承）或 `custom`（独立） |
| `usage_guide` | `text COLLATE "C"` | 否 | `''` | 规格独立使用说明（仅 `custom` 模式有效） |
| `notice_mode` | `varchar(16) COLLATE "C"` | 否 | `'inherit'` | 规格兑换须知模式：`inherit` / `prepend` / `override` |
| `exchange_notice` | `text COLLATE "C"` | 否 | `''` | 规格独立或前置追加的兑换须知正文 |
| `card_format_mode` | `varchar(16) COLLATE "C"` | 否 | `'inherit'` | 规格卡密格式模式：`inherit`（继承）或 `custom`（独立） |
| `card_format_json` | `text COLLATE "C"` | 否 | `''` | 规格独立卡密格式模板 JSON（仅 `custom` 模式有效） |

### 4.3 `blade_commerce_order_item` 新增列

| 列名 | PostgreSQL 类型 | 可空 | 默认值 | 说明 |
| --- | --- | :---: | --- | --- |
| `card_format_json` | `text COLLATE "C"` | 否 | `''` | 成交不可变快照：当时生效的卡密格式模板 JSON（空串表示单行原样） |

### 4.4 `blade_commerce_card` 索引演进

```sql
-- 1. 清理存量全行唯一约束与全行唯一索引（否则未售逻辑删除后无法重新导入同一卡密）
ALTER TABLE blade_commerce_card DROP CONSTRAINT IF EXISTS uq_c_card_hash;
DROP INDEX IF EXISTS uq_c_card_hash_padspace;

-- 2. 重建为仅覆盖未删除记录的部分唯一索引
--    未售卡逻辑删除(is_deleted=1)后立即释放唯一槽位允许重导；
--    已售卡严禁逻辑删除，因此永久保持唯一防重。
CREATE UNIQUE INDEX uq_c_card_hash_live
    ON blade_commerce_card (rtrim(tenant_id), sku_id, content_hash)
    WHERE is_deleted = 0;

-- 3. 盲索引跨 SKU 反查索引（LookupCardByContent）
CREATE INDEX ix_c_card_tenant_hash_live
    ON blade_commerce_card (tenant_id, content_hash)
    WHERE is_deleted = 0;

-- 4. 按订单反查卡密记录索引（ListCards 按 order_no / order_item_id 关联筛选）
CREATE INDEX ix_c_card_order_item
    ON blade_commerce_card (tenant_id, order_item_id)
    WHERE order_item_id IS NOT NULL;
```

### 4.5 存量数据兼容性与 SQLite 单测兼容说明

1. **存量记录升级**：全部新增列均带 `NOT NULL DEFAULT`，`000027` 执行后：
   - 存量 `product` 与 `order_item` 的 `card_format_json = ''` 自动解释为「单行原样」；
   - 存量 `sku` 的 `usage_guide_mode = 'inherit'`、`notice_mode = 'inherit'`、`card_format_mode = 'inherit'`、其余文本列 `''`，行为与升级前 100% 一致；
   - 存量 `card` 记录的 `is_deleted` 均为 `0`，重建 `uq_c_card_hash_live` 无重复冲突风险。
2. **SQLite 单测兼容**：
   - GORM 模型在 `model.SKU` 等结构体 tag 中需声明 `default:inherit`（如 `gorm:"column:usage_guide_mode;type:varchar(16);not null;default:inherit"`），且 `persistence.Store.Create` 为空零值补齐 `'inherit'`；
   - 由于 SQLite 上测试通过 `AutoMigrate` 建表，需在测试建库或模型中保证 `uq_c_card_hash` 不再阻塞 `is_deleted = 1` 后重导（若使用模型复合索引 tag，统一通过部分唯一索引或在 `db.go`/迁移中明确条件，并在 PG 18 集成测试 `VerifyPostgreSQLArchitectureRedlines` 验收 `postgres_manifest.json` 完整一致性）。

---

## 5. 写入与并发不变量

| 操作 | 目标表 | 并发锁序与原子条件 |
| --- | --- | --- |
| 商品 / SKU 写操作 | `product`, `sku` | 按固定顺序先锁 `product` 再锁 `sku`（按 `id ASC`）；修改生效交付信息时递增 `sku.sale_revision` |
| 逻辑删除未售卡密（勾选/整批） | `card` | `tenant_id = ? AND is_deleted = 0 AND status IN (1, 3) AND order_item_id IS NULL` 原子更新 `is_deleted = 1`，同步刷新 `update_user`、`update_time` |
| 跨规格转移卡密 (`TransferCards`) | `product`, `sku`, `card_batch`, `card` | 先按 `min(srcProductID, dstProductID) -> max(...)`、`min(srcSKUID, dstSKUID) -> max(...)` 固定锁序加锁防死锁；事务内解密验签、查重、以目标 `product_id + sku_id` AAD 重加密并更新 `sku_id`/`batch_id`/`ciphertext`/`key_version`/`content_hash` |
| 批量删除 `SKU` 引用保护 | `persistence/store.go` | `DeleteCatalog` 校验 `blade_commerce_card` 已有条件 `sku_id = ? AND is_deleted = 0` 天然兼容：清空 SKU 下所有未售卡密（且无订单引用）后即可正常删除误建的 SKU |

---

## 6. 实现与验证记录

- **迁移落盘**：`deploy/sql/postgresql/migrations/000027_commerce_card_delivery_v2.up.sql`（零外键、零业务 `CHECK`、零触发器、零生成列），已同步 `services/commerce/internal/schema/postgres_manifest.json` 并补充 `TestPostgreSQLCardDeliveryV2Upgrade`。
- **PG 18 实库验证**：`go test -tags=integration -v -count=1 ./services/commerce/internal/schema/... ./services/commerce/internal/server/...` 全部 PASS（0 SKIP），确认空库与增量升级 Manifest 校验一致且满足 `VerifyPostgreSQLArchitectureRedlines`。
