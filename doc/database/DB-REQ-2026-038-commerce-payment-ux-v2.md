# Payment UX v2 数据库依赖与持久化边界说明

## 1. 文档信息

DB-REQ-2026-038 · 0.1 · 开发中 · 2026-12-02

[需求索引](../requirements-index.md) · [需求文档](../requirements/REQ-2026-038-commerce-payment-ux-v2.md) · [详细设计](../design/DESIGN-REQ-2026-038-commerce-payment-ux-v2.md) · [测试文档](../test/TEST-REQ-2026-038-commerce-payment-ux-v2.md)

## 2. 说明

Saber 前端仓库自身不持有数据库表结构或迁移脚本。本需求前后端契约依赖 `go-blade` 仓库迁移 `deploy/sql/postgresql/migrations/000015_commerce_payment_ux_v2.up.sql` 提供的持久化扩展：

1. **`blade_commerce_custom_recharge_policy`（新增）**：每经营租户唯一一行（`tenant_id` 唯一），包含 `points_per_yuan`（`[1, 10_000_000]`）、`min_amount_fen`（`>= 100`）、`max_amount_fen`（`[min, 100_000_000]`）、`integer_yuan_only`、`apply_tier_bonus`、`quick_amounts_fen`（JSON 整数分数组）、乐观锁 `revision` 与基础元数据（`status IN (1,2)` 默认 `2` 停用）。
2. **`blade_commerce_recharge_package`**：新增 `badge varchar(32) NOT NULL DEFAULT '' CHECK (badge = btrim(badge))`。
3. **`blade_commerce_payment_binding`**：新增 `sort integer NOT NULL DEFAULT 0 CHECK (sort >= 0)`。
4. **`blade_commerce_recharge_order`**：新增 `pricing_mode`（`PACKAGE` / `CUSTOM`，默认 `PACKAGE`）、放宽 `package_id` 为可空（保持租户复合外键 `MATCH SIMPLE`）、新增 `custom_policy_revision` 与 `bonus_points`，并由 CHECK 强制 `PACKAGE` 与 `CUSTOM` 互斥不变式及 `0 <= bonus_points < points`。

## 3. 兼容与安全边界

- 存量 `000014` 固定档位订单升级后自动保持 `pricing_mode = 'PACKAGE'`、`custom_policy_revision = 0`、`bonus_points = 0`，零数据破坏。
- 商户凭据继续沿用 `blade_commerce_payment_credential` 仅追加 AES-256-GCM 密文存储；`credential_version` 与支付宝 `wap_enabled` 仅以非敏感只读元信息投影给管理端，绝不回显密钥原文。
- `TestPaymentMerchant` 连通性诊断严格只读，不向 `blade_commerce_recharge_order` 或 `blade_commerce_payment_order` 写入任何记录。
