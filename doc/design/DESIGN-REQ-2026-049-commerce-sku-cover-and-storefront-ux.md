# 商城规格独立配图、4:3 大图货架与全页商品编辑工作台重构详细设计与工单文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 功能/模块 | `api/proto/commerce/v1`、`services/commerce/internal/{model,persistence,catalog,order,server}`、`services/gateway/internal/handler`、`Saber` 商城管理与个人商城 |
| 设计编号 | `DESIGN-REQ-2026-049` |
| 文档版本 | `0.2` |
| 关联需求 | [REQ-2026-049](../requirements/REQ-2026-049-commerce-sku-cover-and-storefront-ux.md) |
| 关联数据库设计 | [DB-REQ-2026-049](../database/DB-REQ-2026-049-commerce-sku-cover-and-storefront-ux.md) |
| 关联测试文档 | [TEST-REQ-2026-049](../test/TEST-REQ-2026-049-commerce-sku-cover-and-storefront-ux.md) |
| 目标状态 | 开发中（`BE-01`~`BE-06` 与 `FE-01`~`FE-07` 全量实现、双仓自动化门禁与 PG 18 集成通过，待目标环境人工验收） |
| 设计负责人 | Antigravity |
| 评审人 | 后端 / 前端 / 数据库 / 测试（待指定） |
| 最后更新日期 | `2026-12-07` |

---

## 2. 总体架构与核心技术决策

### 2.1 架构总览

~~~mermaid
flowchart LR
    subgraph Saber["Saber 前端 (Vue 3 + TS)"]
        WB["全页商品工作台<br/>catalog.vue (?view=editor/create)<br/>product-editor-workbench & SKU 4:3 配图矩阵"]
        SET["商城设置中心<br/>settings.vue (?section=general-shelf)<br/>commerce-shelf-display (flat 默认 / grouped)"]
        SHOP["买家 4:3 大图货架与弹窗<br/>shop-product-card & shop-redemption-modal (方案 A)"]
        ORD_UI["我的订单 / 订单详情<br/>order-detail-drawer & orders-list (4:3 快照图)"]
    end

    subgraph GW["go-blade Gateway"]
        DTO["commerce_dto.go & commerce_shop_ux.go<br/>(严格 JSON + GetShopCover 扩展鉴权)"]
    end

    subgraph SVC["go-blade Commerce Service"]
        CAT["catalog<br/>ResolveEffectiveCoverID / SKU 配图校验<br/>SaveShopShelfDisplayPolicy (CAS)"]
        ORD["order<br/>Redeem & FulfillDirectPurchase 快照固化"]
        COV["entitlement.GetCover"]
    end

    WB -->|onestop-submit / sku/submit / detail| DTO
    SET -->|settings/policy & settings/shelf-display| DTO
    SHOP -->|shop/products / shop/product / shop/policy| DTO
    ORD_UI -->|me/orders / order/detail / shop/cover| DTO
    DTO -->|gRPC USER| CAT & ORD & COV
    CAT & ORD --> PG[("PostgreSQL 18<br/>000029 增量列")]
~~~

### 2.2 关键技术决策 (`DEC-001` ~ `DEC-009`)

| 编号 | 决策 | 原因 | 影响 |
| --- | --- | --- | --- |
| `DEC-001` | **SPU 主图兜底 + SKU 可空独立封面**，由服务端统一计算 `effective_cover_url` | 既支持不同面额/时长 SKU 差异化配图，又保证同图规格零冗余上传，避免前端各组件各自实现回退产生口径偏差 | `catalog.ResolveEffectiveCoverID` 作为单一计算真相；前端仅消费 `effective_cover_url`，后台编辑区分 `cover_attach_id` 判定继承或专属 |
| `DEC-002` | **所有非空封面归属校验必须在事务外去重执行** | 遵循并发与锁纪律：`validateProductCover` 内部发起 Resource gRPC 调用，禁止在持有 DB 事务锁期间发生外部 RPC 阻塞 | `SaveSKU`、`saveProductOneStopMulti` 在开启写事务前先收集并去重全部非空 `cover_attach_id` 完成校验 |
| `DEC-003` | **成交瞬间双链路固化 `order_item.cover_attach_id`** | 余额兑换与直付/混合支付均存在，且商品后续改图/删图后订单详情必须忠实还原下单时刻视觉快照；历史旧单不回填 | `order.Redeem` 与 `direct_fulfill.FulfillDirectPurchase` 均写快照；`order.Get` 与 `order.List` 直接通过 `Select` 零 N+1 输出 `cover_url` |
| `DEC-004` | **扩展 `GetShopCover` 为 `ANY` 权限并纳入订单与设置查看权限** | 买家仅看「我的订单」或客服仅看「后台订单」、运营仅进「商城设置」预览时，未必持有商品目录或货架浏览权限 | 更新 `commerce.proto`、`server/shop_policy.go` 与 `commerce_contract_test.go` |
| `DEC-005` | **租户级 `shelf_display_mode` 默认 `'flat'` 且与现策略正交 CAS** | 「兼容老习惯」保障存量租户上线瞬间货架结构零突变，运营有需要时在商城设置自主切为 `'grouped'` | 共用 `lock_version` 与 `48205` 冲突语义，三块设置互不覆盖；无 `blade_menu` 调整 |
| `DEC-006` | **全端主图比例统一采用 `4:3`，无图展示三品类语义渐变兜底** | `4:3` 相比 `1:1` 与 `16:9` 兼顾虚拟/软件/卡密横版海报视觉张力与货架栅格屏效比 | 封面原语层（`product-cover-thumb.vue`）及 `tokens.scss` 统一收口，严格符合 `style-audit` |
| `DEC-007` | **全页双栏商品工作台通过 `/commerce/catalog?view=editor&id=...` 切换** | 彻底解决抽屉宽度限制导致的多规格配图矩阵与高级设置拥挤问题，同时复用现有菜单路由与 `KeepAlive` 状态零改权限表 | 新增 `product-editor-workbench.vue` 替换抽屉；加入 `onBeforeRouteLeave` 脏守卫 |
| `DEC-008` | **选购弹窗采用方案 A（上选购、下通栏详情）** | 左侧 `4:3` 大图 + 右侧规格/支付集中首屏决策，下部全宽通栏选项卡给长文说明留足阅读宽度，互不挤压 | `shop-redemption-modal.vue`（`AppDialog size="lg"`）与 `product-buyer-preview.vue` 对齐重构 |
| `DEC-009` | **列表行内调价/启停强制透传 `sku.cover_attach_id`** | 防止 `SaveSKU` 全字段覆盖模式在行内局部改价时把 SKU 独立配图意外清零 | 加固 `product.vue` `buildSkuSavePayload` 并纳入回归单测断言 |

---

## 3. 契约设计（`api/proto/commerce/v1/commerce.proto`）

### 3.1 消息增量定义

1. **`OneStopSKUInput`**（在已有字段 `19: card_format` 后追加）：
   ```protobuf
   // 规格专属封面附件ID；留空表示沿用所属商品主图
   string cover_attach_id = 20 [(blade.v1.field).id_string = true];
   ```
2. **`ShopPolicy`**（在已有字段 `5: low_stock_threshold` 后追加）：
   ```protobuf
   // 买家端货架展示模式：flat（按规格平铺，默认）或 grouped（按商品聚合）
   string shelf_display_mode = 6;
   ```
3. **新增 `SaveShopShelfDisplayPolicyRequest`**（紧邻 `SaveShopStockDisplayPolicyRequest`）：
   ```protobuf
   // SaveShopShelfDisplayPolicyRequest 按版本保存租户级买家端货架展示模式。
   message SaveShopShelfDisplayPolicyRequest {
     // 买家端货架展示模式：flat 或 grouped
     string shelf_display_mode = 1 [(blade.v1.field).required = true];
     // 编辑并发版本；首次保存可为空或 0
     string lock_version = 2 [(blade.v1.field).id_string = true];
   }
   ```
4. **`SKU`**（在已有字段 `31: effective_card_format` 后追加）：
   ```protobuf
   // 规格专属封面附件ID（未独立设置时为空）
   string cover_attach_id = 32;
   // 规格专属封面访问路径（未独立设置时为空，供后台区分继承态）
   string cover_url = 33;
   // 生效封面访问路径：SKU 专属优先，否则回退所属商品主图
   string effective_cover_url = 34;
   ```
5. **`SaveSKURequest`**（在已有字段 `18: card_format` 后追加）：
   ```protobuf
   // 规格专属封面附件ID；留空表示沿用所属商品主图
   string cover_attach_id = 19 [(blade.v1.field).id_string = true];
   ```
6. **`Order`**（在已有字段 `31: sku_id` 后追加）：
   ```protobuf
   // 成交快照封面访问路径（基于 order_item 冻结封面生成；历史旧单或无图为空）
   string cover_url = 32;
   ```
7. **`OrderItem`**（在已有字段 `15: card_format` 后追加）：
   ```protobuf
   // 成交快照：下单时生效的规格或商品封面访问路径
   string cover_url = 16;
   ```

### 3.2 `CommerceService` RPC 增量与权限调整

1. **新增 `SaveShopShelfDisplayPolicy`**（紧邻 `SaveShopStockDisplayPolicy`）：
   ```protobuf
   // SaveShopShelfDisplayPolicy 按版本保存租户级买家端货架展示模式。
   rpc SaveShopShelfDisplayPolicy(SaveShopShelfDisplayPolicyRequest) returns (ShopPolicy) {
     option (blade.v1.method) = {
       http: {
         method: "POST"
         path: "/blade-commerce/settings/shelf-display"
         request_mode: JSON_STRICT
         response_mode: VO_ADAPTER
         max_body_bytes: 16384
       }
       auth: {
         access: PERMISSION
         permissions: ["commerce:settings:edit"]
         exact_permission: true
       }
     };
   }
   ```
2. **扩展 `GetShopCover` 权限清单**：
   ```protobuf
   permissions: [
     "commerce:shop:view",
     "commerce:catalog:view",
     "commerce:catalog:edit",
     "commerce:order:view",
     "commerce:me:orders",
     "commerce:settings:view"
   ]
   permission_mode: ANY
   ```

---

## 4. 后端详细设计（`go-blade`）

### 4.1 Model 与 Persistence（`services/commerce/internal/{model,persistence}`）

1. **`internal/model/model.go`**：
   - `SKU` 新增 `CoverAttachID *snowflake.ID`（`gorm:"column:cover_attach_id;type:bigint" json:"cover_attach_id"`）。
   - `OrderItem` 新增 `CoverAttachID *snowflake.ID`（`gorm:"column:cover_attach_id;type:bigint" json:"cover_attach_id"`）。
2. **`internal/model/shop_policy.go`**：
   - `ShopPolicy` 新增 `ShelfDisplayMode string`（`gorm:"column:shelf_display_mode;type:varchar(16);not null;default:'flat'" json:"shelf_display_mode"`）。
3. **`internal/persistence/store.go`**：
   - `CreateCatalog` 处理 `*model.ShopPolicy` 时，若 `ShelfDisplayMode == ""` 默认置 `'flat'`。
   - `UpdateCatalog` 处理 `*model.SKU` 时，**必须**在显式更新字段 map 追加 `updates["cover_attach_id"] = e.CoverAttachID`，支持从有值置回 `nil`。

### 4.2 Catalog 与 ShopPolicy（`services/commerce/internal/catalog` & `server`）

1. **有效封面解析纯函数（`catalog/catalog.go`）**：
   ```go
   func ResolveEffectiveCoverID(productCover, skuCover *snowflake.ID) *snowflake.ID {
       if skuCover != nil && *skuCover > 0 {
           return skuCover
       }
       if productCover != nil && *productCover > 0 {
           return productCover
       }
       return nil
   }
   ```
   - `buildSKUVO(sku model.SKU, product model.Product, ...)`：
     - `sku.CoverAttachID` 非空时填充 `v.CoverAttachId` 与 `v.CoverUrl = CoverURL(*sku.CoverAttachID)`；
     - `effective := ResolveEffectiveCoverID(product.CoverAttachID, sku.CoverAttachID)`，非空时填充 `v.EffectiveCoverUrl = CoverURL(*effective)`。
2. **`SaveSKU`（`catalog/catalog.go`）**：
   - 解析 `coverID, err := domain.OptionalID(r.GetCoverAttachId())`；若非 nil 则在开启事务前调用 `c.validateProductCover(ctx, coverID)`；
   - 新建/编辑均写入 `row.CoverAttachID = coverID`。
3. **一站式多规格 & 单规格 & 复制（`catalog/one_stop.go`）**：
   - 新增/抽取 `validateUniqueProductCovers(ctx context.Context, c Service, ids ...*snowflake.ID) error`：对产品与所有 SKU 传来的封面 ID 去重并排除 `nil`/`0`，在 DB 事务开启前逐一调 `c.validateProductCover(ctx, id)`；
   - 多规格更新与新增持久化 `sku.CoverAttachID`；
   - 单规格兼容分支（`len(r.GetSkus()) == 0` 且已有默认 SKU）保留现有 `sku.CoverAttachID`，不因未带字段被清零；
   - `DuplicateProduct` 复制首个有效 SKU 时同步拷贝 `CoverAttachID`。
4. **货架展示策略（`catalog/shop_policy.go` & `server/shop_policy.go`）**：
   - 常量：`ShelfDisplayFlat = "flat"`、`ShelfDisplayGrouped = "grouped"`；
   - `validateShelfDisplayMode(mode string) (string, error)`：仅允许 `"flat"` 或 `"grouped"`，否则返回 `domain.Invalid()`；
   - `shopPolicyVO(row model.ShopPolicy)`：`ShelfDisplayMode` 为空回落 `"flat"`；
   - `SaveShopShelfDisplayPolicy(ctx, r)`：沿用 `SaveShopStockDisplayPolicy` 的行级锁 + `lock_version` CAS 模式（冲突返回 `xerr.CommerceConflict` `48205`），仅更新 `shelf_display_mode` 与 `lock_version + 1`；首次建行初始化 `DefaultExchangeNotice = ""`、`StockDisplayMode = "exact"`、`LowStockThreshold = 5`；
   - 确保 `SaveShopPolicy` 与 `SaveShopStockDisplayPolicy` 在首次建行写 `ShelfDisplayMode = "flat"`，更新时绝不覆盖 `shelf_display_mode`；
   - `server/shop_policy.go`：`SaveShopShelfDisplayPolicy` 校验 `PermissionSettingsEdit`；`GetBuyerShopPolicy` 返回白名单追加 `ShelfDisplayMode: result.GetShelfDisplayMode()`；`GetShopCover` 将 `authorizeAny` 同步至 proto 权限集合。

### 4.3 订单快照（`services/commerce/internal/order`）

1. **写入封面快照**：
   - `order/order.go` `Redeem`：在构造 `model.OrderItem` 时设置 `CoverAttachID: catalog.ResolveEffectiveCoverID(p.CoverAttachID, sku.CoverAttachID)`。
   - `order/direct_fulfill.go` `FulfillDirectPurchase`：在构造 `model.OrderItem` 时同步设置 `CoverAttachID: catalog.ResolveEffectiveCoverID(product.CoverAttachID, sku.CoverAttachID)`。
2. **查询投影**：
   - `order/order.go` `Get`：`s.Table("order_item").Select(...)` 列表新增 `cover_attach_id`，并在组装 `v1.OrderItem` 与 `applyOrderItemSummary` 时：当 `item.CoverAttachID != nil && *item.CoverAttachID > 0`，填充 `v.CoverUrl = catalog.CoverURL(*item.CoverAttachID)` 与 `out.Order.CoverUrl`。
   - `order/order.go` `List`：`s.Table("order_item").Select(...)` 列表新增 `cover_attach_id`，`applyOrderItemSummary` 自动填充 `out.Records[i].CoverUrl`（零额外 DB 查询）。

### 4.4 Gateway 桥接与生成代码（`services/gateway/internal/handler`）

1. **`commerce_dto.go`**：
   - `commerceSKUVO` 与 `commerceSKUView` 增加 `CoverAttachID`、`CoverURL`、`EffectiveCoverURL`（均带 `omitempty`）；
   - `commerceOrderVO`、`commerceOrderView`、`commerceOrderItemVO`、`commerceOrderItemView` 增加 `CoverURL`（`json:"cover_url,omitempty"`）。
2. **`commerce_shop_ux.go`**：
   - `commerceOneStopSKURequest` 与 `commerceOneStopRPC` 增加与透传 `CoverAttachID string`（`json:"cover_attach_id"`）；
   - `commercePolicyVO`、`commercePolicyView`、`commerceBuyerPolicyView` 增加与白名单透传 `ShelfDisplayMode string`（`json:"shelf_display_mode"`）。
3. **`routes.go` & 工具生成**：
   - 补挂 `SaveShopShelfDisplayPolicyToVO: commercePolicyView`；
   - 依次执行 `.\scripts\gen_proto.ps1`、`go run ./scripts/sync-rpc-policies.go`、`go run ./scripts/gen-gateway.go`、`go run ./scripts/gen-openapi.go`。

---

## 5. 前端详细设计（`Saber`）

### 5.1 API 契约与纯函数（`src/api/commerce/` & `src/views/commerce/`）

1. **API 扩展**：
   - `src/api/commerce/catalog.ts`：`Sku` 新增 `cover_attach_id?: string`、`cover_url?: string`、`effective_cover_url?: string`；`OneStopSkuInput` 与 `SaveSkuInput` 新增 `cover_attach_id?: string`。
   - `src/api/commerce/selfService.ts`：新增 `export type ShelfDisplayMode = 'flat' | 'grouped';`；`ShopPolicy` 新增 `shelf_display_mode?: ShelfDisplayMode`；`OrderRecord` 与 `OrderItem`（已占位）对齐 `cover_url?: string`。
   - `src/api/commerce/settings.ts`：新增 `SaveShopShelfDisplayPolicyInput { shelf_display_mode: ShelfDisplayMode; lock_version: string; }` 与 `saveShopShelfDisplayPolicy`（`POST /blade-commerce/settings/shelf-display`）。
2. **呈现纯函数（`src/views/commerce/selfServicePresentation.ts`）**：
   - `normalizeShelfDisplayMode(mode?: string): ShelfDisplayMode`：仅 `'grouped'` 返回 `'grouped'`，其余默认 `'flat'`；
   - `resolveEffectiveSkuCover(sku, product)`：优先 `sku?.effective_cover_url || sku?.cover_url || product?.cover_url || ''`；
   - `toShopShelfItems(products, mode)`：统一生成 `flat` 规格条目与 `grouped` 商品聚合条目（含 `minPriceFen`、`hasPriceRange`、`skuPreviews` 最多 4 张 + `extraSkuCount`、`defaultSku`）。

### 5.2 主题 Token 与 `4:3` 媒体封面原语

1. **`src/styles/theme/tokens.scss`**：
   - 新增语义封面渐变、玻璃悬浮角标及微缩图激活边 Token（如 `--saber-commerce-cover-card-bg`、`--saber-commerce-cover-service-bg`、`--saber-commerce-cover-file-bg`、`--saber-commerce-cover-badge-bg`、`--saber-commerce-cover-badge-ink`），浅色/深色主题成对维护，确保 `style-audit` 零 raw 颜色/阴影违规。
2. **`src/views/commerce/components/product-cover-thumb.vue`**：
   - 新增 `ratio?: '4/3' | '1/1'`（默认或显式场景传 `'4/3'`）、`interactive?: boolean`（悬浮微放大 1.03 且 `prefers-reduced-motion: reduce` 禁用动画）；
   - 无封面图或加载失败时按 `deliveryType`（`CARD` / `SERVICE` / `FILE`）渲染精细 CSS 渐变兜底容器（`aspect-ratio: 4 / 3`），保持完整占位高度与辅助 icon。

### 5.3 商城设置中心「货架展示」（`general-shelf`）

1. **`settingsNavigation.ts` & `commerce-settings-rail.vue`**：
   - `CommerceSettingsSection` 增加 `'general-shelf'`；`GENERAL_ITEMS` 第 4 项加入「货架展示」（图标在 `commerce-settings-rail.vue` 注册，角标展示 `平铺` / `聚合`，健康快照同步新增「买家货架模式」行）。
2. **`commerce-shelf-display.vue`（新建）**：
   - 对齐 `commerce-stock-display.vue` 双栏配置结构：
     - 左侧配置卡：版本 Pill、模式切换卡片（`flat`「按规格平铺（默认 · 兼容老习惯）」/ `grouped`「按商品聚合（4:3 大图 + 规格微缩图预览）」）、影响范围提示条、恢复默认（`flat`）/ 还原 / 保存；
     - 右侧吸顶预览舞台：同屏切换对比 `4:3` 平铺双卡与聚合单卡（含规格微缩图条）真实视觉形态；
     - 暴露 `loadPolicy`、`syncPolicySnapshot`、`hasDirtyDraft` 等方法供 `settings.vue` 三面板间版本静默同步。
3. **`settings.vue`**：
   - 接入 `general-shelf`、`dirtySections['general-shelf']` 离开确认、`onBeforeRouteLeave` 拦截，及与 `general-policy` / `general-stock` 的双向版本号同步。

### 5.4 全页双栏商品编辑工作台与防误清加固

1. **`catalog.vue` & `product.vue`**：
   - `catalog.vue` 读取并监听 `route.query.view` 与 `route.query.id`：`view=create` 或 `view=editor&id=...` 时全页切入 `product-editor-workbench.vue`（隐藏 Tab 页签栏并切换工作台顶部动作栏），`return` 后回到原商品列表并保留页码与筛选状态；注册 `onBeforeRouteLeave` 对工作台脏改执行离开确认。
   - **修复 `product.vue` `buildSkuSavePayload`**：显式加入 `cover_attach_id: sku.cover_attach_id || ''`，杜绝行内快速调价、启停 SKU 时清空独立封面。
   - `product-card-grid.vue` 卡片主图区升级为 `4:3` 顶部封面布局，显示多规格配图覆盖统计 tag；`product-sku-expand.vue` 规格展开子表首列新增 `4:3` 规格封面缩略图（标注「专属」/「沿用主图」）。
2. **`product-editor-workbench.vue`（新建并替代 `product-editor-drawer.vue`） & `product-sku-editor-list.vue`（重构）**：
   - Sticky 顶部工具栏：返回商品列表、实时标题、状态标签、未保存指示、「预览买家弹窗」、「存为草稿」、「保存并上架」。
   - 左侧 68% 编辑主区：
     - Card 1（基础信息 & 商品 `4:3` 默认主图）：名称、类目、交付类型（创建锁定）、状态文案 + 右嵌可拖拽/点击 `4:3` 上传盒。
     - Card 2（规格与独立配图矩阵）：横向紧凑表格列为 `4:3 封面图(点击上传 + 悬停清除恢复沿用)`、`规格名称`、`编码`、`单价(元/分)`、`状态`、`操作(高级 ▾ / 删除)`；点击 `高级 ▾` 展开当前规格行内二级配置（`FILE` 绑定/`SERVICE` 绑定/`CARD` 卡密格式与外链按钮/独立指引与须知/快速导入首批卡密）。
     - Card 3（描述与指引）：纯文本卖点、`商品说明`、`使用指引`、`兑换须知`。
   - 右侧 32% 吸顶栏：
     - 买家 `4:3` 实时预览卡（带 SKU 快速切换胶囊，清楚标明「规格专属封面」/「沿用商品主图」）；
     - 发售配置卡（退换策略开关、商品编码、排序权重、上架前必查 checklist）。

### 5.5 买家货架、选购弹窗方案 A 与订单快照展示

1. **`shop.vue` & `shop-product-card.vue`**：
   - 并发请求 `getShopProducts` 与 `getBuyerShopPolicy`（无设置权限也能直接拿到 `shelf_display_mode`，缺省按 `'flat'`）；
   - `shop-product-card.vue` 顶置 `4:3` 通栏封面图区（无边框溢出，微圆角、库存标签与品类角标），在 `grouped` 模式下卡片底部增设规格微缩图切换条（hover/click 实时切换预览图及价格）。
   - 同步更新加载骨架屏为 `4:3` 比例；响应断点覆盖 `1440px`（4 列）、`1024px`（3 列 / 工作台适配）、`375px`（单列大图卡不溢出）。
2. **`shop-redemption-modal.vue` & `product-buyer-preview.vue` & `product-preview-dialog.vue`**：
   - 使用 `AppDialog size="lg"` 实现 **方案 A**：
     - 上部左侧（44% 宽，移动端退化顶部通栏）：纯粹的 `4:3` 大尺寸当前选中 SKU 有效封面 + 卖点芯片 + 服务/退换保障摘要；
     - 上部右侧（56% 宽）：商品名称、单价、库存标签、带 `4:3` 微缩图的规格选择器（点击即时刷新左侧主图与单价/生效交付说明）、数量步进器、余额/微信/支付宝选择、下单主按钮；
     - 下部通栏（100% 弹窗内宽）：`el-tabs` 切换「商品详情」「使用指引」「兑换须知」，彻底消除对长文的横向压缩。
   - `product-buyer-preview.vue` 与 `product-preview-dialog.vue` 同步采用上述预览结构，确保管理端预览与买家端所见完全一致。
3. **`order-detail-drawer.vue` & `orders-list.vue`**：
   - `order-detail-drawer.vue` 的订单汇总卡片 `order-summary-card` 左侧嵌入 `4:3` 冻结快照图组件（取 `detail.item.cover_url || detail.order.cover_url`，空时渲染品类渐变兜底）；`orders-list.vue`（桌面端「商品与规格」列按需附带紧凑 `4:3` 小缩略图，仅做视觉增强不撑高行高）。

### 5.6 国际化（`src/lang/locales/{zh-cn,en}/commerce.ts`）

- 将原有「商品图标」相关词条（如 `productIcon` / `coverHint`）更新为更准确的「商品主图」「规格封面（4:3 推荐）」。
- 补充工作台返航确认、SKU 沿用/专属态标记、货架模式设置（`generalShelf` / `shelfDisplay`）、聚合卡片最低起价与多规格微缩图文案、`zh-cn` 与 `en` 100% 键对齐。

---

## 6. 工单拆解与执行计划

### 6.1 后端工单 (`go-blade`)

| 工单号 | 标题 | 依赖 | 涉及文件 | 交付与验收标准 |
| --- | --- | --- | --- | --- |
| `BE-01` | 数据库迁移 `000029`、模型与 Store 更新 | 无 | `deploy/sql/postgresql/migrations/000029_commerce_sku_cover_and_shelf_policy.up.sql`、`services/commerce/internal/model/{model,shop_policy}.go`、`internal/persistence/store.go`、`internal/schema/postgres_manifest.json` | 迁移符合 §3.5.5 零外键/零 `CHECK`/零触发器；`UpdateCatalog` 支持 SKU `cover_attach_id` 置空；`ShopPolicy` 默认 `flat`；`postgres_manifest.json` 对齐 |
| `BE-02` | Protobuf 契约扩展、权限扩充与代码生成 | 无 | `api/proto/commerce/v1/{commerce.proto,commerce.pb.go,commerce_grpc.pb.go,commerce_contract_test.go}`、`api/openapi/openapi.yaml`、`services/gateway/internal/handler/*_gen.go` | 完成字段与 `SaveShopShelfDisplayPolicy` 定义；扩展 `GetShopCover` 权限；生成并过 `check-proto.ps1`、`sync-rpc-policies.go -check`、`gen-gateway.go -check`、`gen-openapi.go -check` |
| `BE-03` | Catalog SKU 独立配图逻辑与货架策略正交 CAS | `BE-01`, `BE-02` | `services/commerce/internal/catalog/{catalog,one_stop,shop_policy}.go`、`internal/server/shop_policy.go` | 事务外去重 `validateProductCover`；`effective_cover_url` 优先级完整；`DuplicateProduct` 复制 SKU 图；`SaveShopShelfDisplayPolicy` 兼容老习惯默认 `flat` 且防并发 `48205`；`GetBuyerShopPolicy` 透出策略 |
| `BE-04` | 双链路订单封面快照固化与详情/列表投影 | `BE-01`, `BE-02`, `BE-03` | `services/commerce/internal/order/{order,direct_fulfill}.go` | 余额兑换与直付/混合支付均固化 `cover_attach_id`；`Get` 与 `List` 显式 Select 返回 `cover_url`；改图后历史单不变 |
| `BE-05` | Gateway DTO/VO 桥接与路由挂接 | `BE-02`, `BE-03`, `BE-04` | `services/gateway/internal/handler/{commerce_dto,commerce_shop_ux,routes,commerce_handler_test}.go` | 一站式 SKU `cover_attach_id`、SKU/Order VO、政策字段及 `SaveShopShelfDisplayPolicyToVO` 透传完整，Handler 单测覆盖 |
| `BE-06` | 后端单测、PG 18 实库集成测试与全仓门禁 | `BE-01`~`BE-05` | `services/commerce/internal/catalog/*_test.go`、`internal/server/*_test.go`、`internal/schema/postgres_integration_test.go` | 全套 unit tests + 隔离 PG 18 `schema`/`server` 集成测试全绿；`scripts/check.ps1` 全仓 10 模块 PASS |

### 6.2 前端工单 (`Saber`)

| 工单号 | 标题 | 依赖 | 涉及文件 | 交付与验收标准 |
| --- | --- | --- | --- | --- |
| `FE-01` | Commerce API 类型、呈现纯函数与语义 Token | `BE-02` 定稿 | `src/api/commerce/{catalog,selfService,settings}.ts`、`src/views/commerce/selfServicePresentation.ts`、`src/styles/theme/tokens.scss` | 类型完整；`normalizeShelfDisplayMode` 默认 `flat`；`groupShopShelfItems` 与有效图解析纯函数可单测；浅深色封面 Token 合规 |
| `FE-02` | 统一 `4:3` 封面媒体原语与三品类渐变兜底 | `FE-01` | `src/views/commerce/components/product-cover-thumb.vue` | 支持 `4:3` 媒体形态、CARD/SERVICE/FILE 语义渐变无图占位、微缩放尊重 `prefers-reduced-motion` |
| `FE-03` | 商城设置中心「货架展示」配置面板 (`general-shelf`) | `FE-01`, `BE-03` | `src/views/commerce/{settingsNavigation.ts,settings.vue}`、`src/views/commerce/components/{commerce-settings-rail,commerce-shelf-display}.vue` | 默认显示 `flat` 兼容老习惯；双模式同台实时预览；三面板 `lock_version` 静默同步；脏离开拦截 |
| `FE-04` | 全页双栏商品工作台、SKU 配图矩阵与列表防护 | `FE-01`, `FE-02`, `BE-03` | `src/views/commerce/catalog.vue`、`components/{product-editor-workbench,product-sku-editor-list,product,product-sku-expand,product-card-grid}.vue`（清理 `product-editor-drawer.vue` 依赖） | `?view=editor&id=...` 无菜单改表全页工作台；横向 SKU 4:3 配图上传/清空继承；行内改价启停透传 `cover_attach_id`；`1440/1024/375` 响应式适配 |
| `FE-05` | 买家 `4:3` 大图货架与双模式展现 (`flat`/`grouped`) | `FE-01`, `FE-02`, `FE-03` | `src/views/commerce/shop.vue`、`src/views/commerce/components/shop-product-card.vue` | `flat` 兼容按规格平铺；`grouped` 聚合展示最低起价与 4 个微缩图悬停切换；骨架屏同步 `4:3`；筛选与只看可买互通 |
| `FE-06` | 选购弹窗方案 A（上选购下通栏）、买家预览与订单快照 | `FE-02`, `FE-05`, `BE-04` | `src/views/commerce/components/{shop-redemption-modal,product-buyer-preview,product-preview-dialog,order-detail-drawer,orders-list}.vue` | 方案 A 上左图+右选购/结账、下通栏 3 页签零挤压；管理端预览对齐；订单抽屉与列表渲染 `cover_url` 历史快照 |
| `FE-07` | 中英双语词条、前端自动化单测、测试文档与全套门禁 | `FE-01`~`FE-06` | `src/lang/locales/{zh-cn,en}/commerce.ts`、`scripts/{commerce-admin,commerce-unified-payment}.test.mjs`、`doc/test/TEST-REQ-2026-049-*.md` | 补齐双语词条；扩充单元测试；通过 `type-check`、`style-audit`、`i18n-audit`、`test:i18n`、`build`；同步测试与索引文档 |

---

## 7. 测试矩阵、风险防护与发布回滚

### 7.1 覆盖矩阵

| 验收标准 | 自动化校验点 | 人工核验重点 |
| --- | --- | --- |
| `AC-001`~`AC-003` | `catalog_test.go`、`shop_ux_test.go`、`commerce-admin.test.mjs` | 工作台传/清 SKU 图与行内调价后封面不丢失 |
| `AC-004`~`AC-005` | `order_test.go`、`direct_fulfill_test.go`、`commerce_handler_test.go` | 改换商品/SKU 封面后「我的订单」仍保留旧封面 |
| `AC-006`~`AC-007` | `shop_ux_test.go`、`postgres_integration_test.go` | 新租户/老租户默认平铺；设置页切换与 `48205` 冲突处理 |
| `AC-008`~`AC-010` | `commerce-admin.test.mjs`、`commerce-unified-payment.test.mjs` | `grouped` 微缩图切换；方案 A 长文在 `1440`/`375` 下不挤压 |
| `AC-011`~`AC-012` | `type-check`、`style-audit`、`i18n-audit`、`test:i18n`、`build` | 全页工作台路由返回确认；浅深主题 & 中英切换零异常 |

### 7.2 风险控制与发布顺序

1. **防锁表与长事务**：所有封面附件校验均移至事务外部且批量去重；迁移 `000029` 仅做可空加列与常量 `DEFAULT 'flat'` 加列，在 PG 18 为瞬时操作。
2. **既有改动保护**：两仓当前存在预留的封面加载权限与签名图片辅助改动，实施前先基线核对，增量合并时不回退已有改动。
3. **发布顺序**：数据库迁移至 `000029` → 升级 `services/commerce` → 升级 `services/gateway` → 发布 `Saber`。
4. **应急回滚**：若买家反馈对聚合展示不适应，运营可在后台一秒切回 `flat`；禁止 `DROP COLUMN`。

---

## 8. 变更记录

| 日期 | 版本 | 变更内容 | 原因 | 影响 | 修改人 |
| --- | --- | --- | --- | --- | --- |
| `2026-12-07` | `0.1` | 初稿：冻结前后端契约增量、默认 `flat` 兼容口径、双链路订单封面快照、全页工作台与方案 A 弹窗技术方案，并拆解 `BE-01`~`BE-06` & `FE-01`~`FE-07` 工单 | 需求技术架构与工单定稿 | `go-blade`、`Saber` | Antigravity |
| `2026-12-07` | `0.2` | 同步 `BE-01`~`BE-06` 与 `FE-01`~`FE-07` 实现与双仓自动化门禁结果，补充运行态切至全页 `product-editor-workbench.vue`（旧 `product-editor-drawer.vue` 仅保留磁盘兼容历史单测直挂、生产入口零引用）并关联 `TEST-REQ-2026-049` | 全端开发与工程自动化验收收口 | `go-blade`、`Saber` | Antigravity |
