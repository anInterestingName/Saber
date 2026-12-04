# 积分商城 v2 数据库依赖与持久化边界说明

## 1. 文档信息

DB-REQ-2026-037 · 0.1 · 开发中 · 2026-11-30

[需求索引](../requirements-index.md) · [需求文档](../requirements/REQ-2026-037-commerce-shop-ux-v2.md) · [详细设计](../design/DESIGN-REQ-2026-037-commerce-shop-ux-v2.md) · [测试文档](../test/TEST-REQ-2026-037-commerce-shop-ux-v2.md)

## 2. 说明

Saber 前端仓库自身不持有数据库表结构或迁移脚本。本需求前端契约依赖 `go-blade` 仓库迁移 `000011_commerce_shop_ux_v2` 提供的持久化扩展：

1. `blade_commerce_product`：新增 `highlights`（JSON 字符串数组，上限 6 项、单项 ≤ 16 字符）、`notice_mode`（`default` / `prepend` / `override`）、`exchange_notice`（上限 2,000 字符），并放宽 `ck_c_product_card_usage` 允许 `CARD`/`SERVICE`/`FILE` 全品类写入 `usage_guide`。
2. `blade_commerce_order_item`：新增 `exchange_notice` 成交快照字段，并同步放宽 `ck_c_order_item_card_usage` 保障全品类 `usage_guide` 写入不可变订单快照。
3. `blade_commerce_shop_policy`：租户级默认兑换须知策略表（含 `default_exchange_notice` 与并发 `lock_version`）。

## 3. 前端兼容回退边界

- 当后端尚未配置租户默认须知或 `/blade-commerce/shop/policy` 暂不可用时，前端静默回退至 `commerce.shop.defaultNoticeFallback` 内置通用条款，不阻断购买流程。
- 当历史订单未包含 `exchange_notice` 或历史卡密链接包含 `{code}` 占位符时，前端向下兼容清洗占位符并提供安全外链直达。
