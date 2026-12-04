# 积分商城兑换体验与商家一站式上货重构详细设计 (v2)

## 1. 文档信息

DESIGN-REQ-2026-037 · 0.2 · 开发中 · 2026-12-03

[需求索引](../requirements-index.md) · [需求文档](../requirements/REQ-2026-037-commerce-shop-ux-v2.md) · [数据库设计](../database/DB-REQ-2026-037-commerce-shop-ux-v2.md) · [测试文档](../test/TEST-REQ-2026-037-commerce-shop-ux-v2.md)

## 2. 接口与表现层契约

- `go-blade` 后端增量（`0.2` 零 SQL 迁移）：
  - `GET /blade-commerce/shop/categories`：`catalog.Service.ListCategories(ctx, buyer=true)` 复用既有 `Category.product_count` 字段并按与买家货架一致的 `saleQuery` 统计真实可售商品数（草稿、下架、停用类目及无有效 SKU 不计入），网关稳定序列化非负整数含 `0`。
  - `GET /blade-commerce/shop/products`：复用 `ProductListRequest.sort_by = 9`（与管理端 `REQ-2026-040` `sort_asc`/`stock_asc` 隔离），买家端白名单放行 `""` / `"default"`（有货/有效优先，售罄卡密沉底，同组 `sort, id` 升序）、`"price_asc"`（可售启用 SKU 最低积分价升序）与 `"price_desc"`（降序），非法或管理端专属枚举返回 400。
- `src/api/commerce/selfService.ts`：新增 `NoticeMode`、`ShopPolicy`、`ShopSortOption`、`getBuyerShopPolicy`，扩展 `Category.product_count`、`getShopProducts(..., { sort_by })`、`Product`（`cover_attach_id`/`cover_url`/`highlights`/`notice_mode`/`exchange_notice`/`effective_exchange_notice`）与 `OrderDetail['item']`（`exchange_notice`/`cover_url`）。
- `src/api/commerce/catalog.ts`：新增 `OneStopProductInput`、`saveProductOneStop`（`/product/onestop-submit`）、`duplicateProduct`（`/product/duplicate`）与 `uploadProductCover`（`/product/cover/upload`，前置校验光栅图片格式及 ≤ 2 MB）。
- `src/api/commerce/settings.ts`：新增 `getShopPolicy` 与 `saveShopPolicy`（`/settings/policy`）。
- `src/views/commerce/cardUsagePresentation.ts`：新增全品类 `parseUsageSteps`、`parseNoticeLines`、`composeEffectiveNotice` 与纯官网直达清洗 `resolveDirectRedeemUrl`。
- `src/views/commerce/selfServicePresentation.ts`：新增 `flattenShopShelfItems`（单 SKU 直出、历史多 SKU 自动平铺）、`resolveSafeCoverUrl`、`resolveCategoryTotalCount`（分类计数汇总与缺失降级）、`buildShopActiveFilterChips`、`shopSortOptions` 与 `sortShopShelfItems`（单页平铺项纯 `BigInt` 稳定次序衔接）。

## 3. 买家端架构设计

1. **方案 A 分层导航与轻量筛选工具栏（`0.2`）**：
   - 主分类通过 `PageContainer` `#tabs` 插槽以原生 `<el-tabs>` 呈现，携带服务端实时可售商品数 `<el-tag size="small" round effect="light">`（缺失时自动隐藏），多分类利用原生横向滚动避免折行挤压；移除了原页头 `#status` 计数徽章与厚重灰盒 `.shop-filter-bar`。
   - 次级工具栏采用单行轻量布局：左侧 `<el-segmented>` 承载交付方式（消除双实心主色块）+ 细竖线 + `仅看可兑换` 开关；右侧防抖搜索框 + 动态结果计数 + `<el-select>` 跨页排序器 + 刷新按钮；激活任意筛选条件时在下方条件渲染可单维 `×` 移除与一键清空的已选条件标签条。
2. **货架直出、降噪卡片与 URL 联动**：`shop.vue` 将分页商品通过 `flattenShopShelfItems` 展开并经 `sortShopShelfItems` 衔接单页次序后交由 `shop-product-card.vue` 渲染；卡片顶部收敛为 `交付方式 · 分类名` 轻元信息与低干扰浅底卖点胶囊，取消常驻主色外框并将售罄/不可兑卡片余额区修正为中性灰提示文案；卡片点击或路由 `?product=<id>(&sku=<id>)` 自动打开 `shop-redemption-modal.vue`，关闭弹窗清理查询参数；商品失效时弹出提示并清理参数。
3. **居中双栏弹窗与同窗步骤 3**：`shop-redemption-modal.vue` 基于 `AppDialog size="lg"` 实现顶部 3 步流程条。步骤 1-2 采用左栏（图标横幅 + `商品详情`/`使用说明`/`兑换须知` 3 Tab）+ 右栏（总价/余量/VPN 预览/账单 + 无黄框双按钮二次确认）；兑换成功后不关闭弹窗，直接在同窗推进到步骤 3，按交付类型渲染 `card-use-workspace.vue`、服务权益快照或资料即时下载。
4. **订单复访闭环**：`card-use-dialog.vue` 复用 `card-use-workspace.vue`，`order-detail-drawer.vue` 展示全品类 `usage_guide` 与 `exchange_notice` 快照，`orders-list.vue` 为三类已交付订单提供对应快捷使用入口。

## 4. 商家端与设置页设计

1. **一站式上货工作台**：`product-editor-drawer.vue` 基于 `DetailDrawer size="xl"` 实现左栏 3 分区动态表单 + 右栏吸顶 `product-buyer-preview.vue` 三视角实时预览（卡片预览已同步 `0.2` 降噪元信息与浅底卖点样式）；`product.vue` 对单 SKU/新建打开一站式工作台，对历史多 SKU 保留既有规格工作台，并新增「复制」行操作。
2. **平台默认兑换须知**：`settings.vue` 在运行时开关面板下方挂载租户级「平台默认兑换须知」卡片，支持权限控制、实时预览与 `48205` 并发版本冲突恢复。

## 5. 规范遵循与变更记录

- 全量使用 `--saber-*` 语义样式变量与 `AppDialog`/`DetailDrawer`/`el-tabs`/`el-segmented` 原生组件，严禁 `:deep(.el-*__*)` 补丁，`style-audit` 与 `i18n-audit` 零新增 error。
- `zh-cn` 与 `en` 词条完全同步，保持 100% 键名与占位符一致性。
- `0.1`（2026-11-30）：初版设计与前端实现。
- `0.2`（2026-12-03）：补充买家分类可售计数、货架跨页排序、方案 A 分层导航与卡片降噪设计。
