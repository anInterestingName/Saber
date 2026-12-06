# 商城买家端库存展示模式设置详细设计文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 功能/模块 | `api/proto/commerce/v1`、`services/commerce/internal/{model,persistence,catalog,server}`、`services/gateway/internal/handler`、`Saber` 商城设置/货架/商品预览 |
| 设计编号 | `DESIGN-REQ-2026-044` |
| 文档版本 | `0.2` |
| 关联需求 | [REQ-2026-044](../requirements/REQ-2026-044-commerce-stock-display-policy.md) |
| 关联数据库设计 | [DB-REQ-2026-044](../database/DB-REQ-2026-044-commerce-stock-display-policy.md) |
| 关联测试文档 | [TEST-REQ-2026-044](../test/TEST-REQ-2026-044-commerce-stock-display-policy.md) |
| 关联工单计划 | [工单总计划](../../../go-blade/.scratch/commerce-stock-display-policy/plan.md) · [工程规格](../../../go-blade/.scratch/commerce-stock-display-policy/spec.md) |
| 目标版本/迭代 | 单期全链路交付（`BE-01`~`BE-03` & `FE-01`~`FE-04` 全部开发与工程自动化验证完成，待目标环境人工验收） |
| 文档状态 | 开发中（代码与自动化验证完成，待目标环境人工验收） |
| 设计负责人 | Antigravity |
| 评审人 | 后端 / 前端 / 数据库 / 测试（待指定） |
| 最后更新日期 | `2026-12-06` |

---

## 2. 设计摘要与范围

### 2.1 设计摘要

本设计在复用现有商城租户策略体系的基础上，以最小契约面与零额外跨服务调用实现买家端库存展示策略及服务端真实脱敏：
1. **策略存储与独立写契约**：扩展 `blade_commerce_shop_policy` 承载 `stock_display_mode`（`exact` / `level`）与 `low_stock_threshold`（`1 ~ 999999`）；拆出独立写入接口 `SaveShopStockDisplayPolicy`（`POST /blade-commerce/settings/stock-display`），与原有 `SaveShopPolicy`（`POST /blade-commerce/settings/policy`）共享同一 `lock_version` CAS 锁但严格字段正交更新，杜绝互相覆盖。
2. **服务端状态计算与真脱敏**：`commerce.v1.SKU` 增量增加 `stock_status`（`OUT_OF_STOCK` / `LOW` / `SUFFICIENT`）与 `stock_display_mode`（仅买家端 `CARD` SKU 填充）。`ListProducts(buyer=true)` 与 `GetProduct(buyer=true)` 同库无条件读取 `readShopPolicy`，计算三档状态并在 `level` 模式下强制清空 `AvailableStock` 为 `""`；管理端接口不受影响。
3. **前端零竞态展示与防反推下单**：买家货架与兑换弹窗优先依据服务端下发的 `stock_status` 与 `stock_display_mode` 渲染，不再硬编码 `<= 5` 阈值；在 `level` 模式下放开有货卡密数量选择器上限至 `100`（消除步进器与「限购 1 份」侧信道），捕获 `48210` 后静默刷新详情；同时在 `/commerce/settings` 新增「库存展示」配置面板（含三档实时预览）并联动管理端商品预览组件。

### 2.2 关键技术决策

| 编号 | 决策 | 原因 | 影响 |
| --- | --- | --- | --- |
| `DEC-001` | 扩展 `blade_commerce_shop_policy` 而非接入 `SettingsService` | `settings.proto` 仅支持 `VALUE_TYPE_BOOL`；`ListProducts`/`GetProduct` 已同库访问 `shop_policy`，无跨服务 RPC 开销 | 仅涉及 `commerce` 域与 Gateway 契约 |
| `DEC-002` | 数据库 `000022` 仅加非空默认值列，不加业务 `CHECK` 约束 | 严格遵循 `go-blade/AGENTS.md §3.5.5`；枚举与 `1~999999` 阈值由领域服务与网关校验 | 迁移极简安全，扩展新模式无需 DDL 变更 |
| `DEC-003` | 拆分 `SaveShopStockDisplayPolicy` RPC（共享 `lock_version`） | 防止与「兑换须知」共用全量提交导致双方各自修改互相覆盖 | 前端两面板各自更新后静默刷新无脏改的另一面板 |
| `DEC-004` | 服务端在 `level` 模式下清空买家端 `SKU.AvailableStock` 并下发 `stock_status` | 纯前端隐藏会导致抓包直接泄露库存；随 SKU 下发状态可消除首屏异步闪跳 | 买家端不再暴露真实余量，管理端维持精确值 |
| `DEC-005` | `level` 模式下有货卡密 `maxQuantity` 固定为 `100`，取消「限购 1 份」降级 | `Math.min(100, available_stock)` 与 `maxQuantity <= 1` 都会反推真实库存，且会因 `available_stock=''` 误判售罄 | 依赖 `inventory.Select` 返回 `48210` 兜底，前端捕获后刷新详情 |
| `DEC-006` | 管理端买家预览按权限降级读取策略并补齐黄色低库存态 | 拥有 `commerce:catalog:view` 的运营可能未授予 `commerce:settings:view` 或 `commerce:shop:view` | 依次降级 `getShopPolicy` -> `getBuyerShopPolicy` -> 默认 `exact / 5`，无 403 噪音 |
| `DEC-007` | `GetBuyerShopPolicy` 保持最小字段白名单 | 买家不需要且不应感知 `lock_version` 与原始草稿须知 | 仅返回 `effective_exchange_notice`、`stock_display_mode`、`low_stock_threshold` |
| `DEC-008` | 中英双语同步维护（`zh-cn`、`en`） | Saber 当前语言目录仅包含 `zh-cn` 与 `en`（无 `ja` 目录） | 全仓 `i18n-audit` 与 `test:i18n` 100% 通过 |

### 2.3 改动范围

| 层级 | 改动内容 | 不涉及内容 |
| --- | --- | --- |
| 数据库 | `000022_commerce_stock_display_policy.up.sql`、`postgres_manifest.json` | 商品、SKU、卡密、订单、订单项表 |
| `go-blade` 契约 | `api/proto/commerce/v1/commerce.proto`、`*.pb.go`、`http-contract.json`、`api/openapi/openapi.yaml`、`deploy/rpc/policies.json` | `settings.proto`、`permissions.go` |
| `go-blade` 后端 | `services/commerce/internal/{model,persistence,catalog,server}`、`services/gateway/internal/handler/{commerce_dto,commerce_shop_ux,commerce_contract_gen,routes}.go` | `services/system`、`services/vpn`、`internal/order`、`internal/inventory` |
| `Saber` 前端 | `src/api/commerce/{selfService,settings}.ts`、`src/views/commerce/{selfServicePresentation,settingsNavigation,settings,shop}.ts/.vue`、`src/views/commerce/components/{commerce-settings-rail,commerce-stock-display,shop-product-card,shop-redemption-modal,product-buyer-preview,product-editor-drawer,product-preview-dialog,product}.vue`、`src/lang/locales/{zh-cn,en}/commerce.ts`、`scripts/commerce-admin.test.mjs` | 非商城页面、全局公共组件与全局主题 Token |

---

## 3. 总体设计

### 3.1 架构图

~~~mermaid
flowchart LR
    subgraph Saber["Saber 前端"]
        SET["商城设置 (/commerce/settings)<br/>general-stock: commerce-stock-display.vue<br/>general-policy: commerce-exchange-policy.vue"]
        SHOP["买家货架 & 弹窗 (/commerce/shop)<br/>shop-product-card / shop-redemption-modal"]
        PREV["管理端预览 (/commerce/catalog)<br/>product-buyer-preview / product-editor-drawer"]
        PRES["selfServicePresentation.ts<br/>统一库存标签 / 可售 / 上限函数"]
        SET --> PRES
        SHOP --> PRES
        PREV --> PRES
    end

    SET -->|GET /settings/policy<br/>POST /settings/stock-display| GW["Gateway HTTP Handler"]
    SHOP -->|GET /shop/products, /shop/product<br/>POST /shop/redeem| GW
    PREV -->|GET /settings/policy 或 /shop/policy| GW

    GW -->|USER gRPC| SVC["Commerce Server & Catalog Service"]
    SVC -->|读写| DB[("PostgreSQL<br/>blade_commerce_shop_policy")]
~~~

### 3.2 组件职责

| 组件 | 职责 | 输入 | 输出 |
| --- | --- | --- | --- |
| `catalog/shop_policy.go` | 策略常量、校验、CAS 更新 `SaveShopStockDisplayPolicy`、保留 `SaveShopPolicy` 不互覆、三档计算函数 | `SaveShopStockDisplayPolicyRequest`、库存数 | `ShopPolicy`、`stock_status` |
| `catalog/catalog.go` & `service_binding.go` | 买家列表与详情统一读取策略、按策略填充 `StockStatus` / `StockDisplayMode` 并在 `level` 时清空 `AvailableStock` | 租户 `ShopPolicy`、SKU 可用卡密数 | 脱敏或精确 `v1.SKU` |
| `server/shop_policy.go` | `SaveShopStockDisplayPolicy` 权限校验（`commerce:settings:edit`）；`GetBuyerShopPolicy` 透出策略 | gRPC 请求 | `v1.ShopPolicy` |
| `gateway/handler/commerce_shop_ux.go` & `commerce_dto.go` | 严格 JSON 校验、`commercePolicyVO` / `commerceBuyerPolicyView` / `commerceSKUVO` 字段映射、路由绑定 | HTTP JSON | `v1.*` 与兼容 VO |
| `selfServicePresentation.ts` | 纯函数：`resolveCardStockStatus`、`isCardSkuInStock`、`resolveCardMaxQuantity`、`formatCardStockTag`、`formatCardStockTagByPolicy` | `Sku`、策略参数 | 标签文本/类型、布尔、上限 |
| `commerce-stock-display.vue` | 双栏库存展示设置：模式开关、自定义阈值、三档区间提示、冲突重载、右侧三样本实时预览 | `ShopPolicy`、用户操作 | `SaveShopStockDisplayPolicy` 请求、`StockDisplaySummary` |

### 3.3 新增依赖

不适用（前后端均无新增外部依赖）。

---

## 4. 核心流程与并发设计

### 4.1 关键交互时序图

~~~mermaid
sequenceDiagram
    actor Admin as 商城设置运营
    actor Buyer as 买家
    participant SettingsUI as commerce-stock-display.vue
    participant ShopUI as shop.vue / modal
    participant GW as Gateway
    participant COM as Commerce Service
    participant DB as PostgreSQL

    Admin->>SettingsUI: 进入「常规设置 -> 库存展示」
    SettingsUI->>GW: GET /blade-commerce/settings/policy
    GW->>COM: GetShopPolicy
    COM->>DB: SELECT ... FROM blade_commerce_shop_policy
    DB-->>COM: row (或空记录回退 exact/5)
    COM-->>SettingsUI: { stock_display_mode, low_stock_threshold, lock_version, ... }
    Admin->>SettingsUI: 选 level + 阈值 10 -> 保存
    SettingsUI->>GW: POST /blade-commerce/settings/stock-display
    GW->>COM: SaveShopStockDisplayPolicy (CAS lock_version)
    COM->>DB: SELECT ... FOR UPDATE + UPDATE ... WHERE lock_version=?
    DB-->>COM: lock_version + 1
    COM-->>SettingsUI: 最新 ShopPolicy (同步更新无脏改的兑换须知面板)

    Buyer->>ShopUI: 打开 /commerce/shop
    ShopUI->>GW: GET /blade-commerce/shop/products
    GW->>COM: ListShopProducts
    COM->>DB: readShopPolicy + 统计可用卡密数
    COM-->>ShopUI: CARD SKU: stock_status="LOW", stock_display_mode="level", available_stock=""
    ShopUI-->>Buyer: 卡片显示黄色「库存少量」；弹窗数量步进器上限 100
    Buyer->>ShopUI: 选择数量 20 (实际仅余 8) 点击确认兑换
    ShopUI->>GW: POST /blade-commerce/shop/redeem
    GW->>COM: Redeem -> inventory.Select (LIMIT 20)
    COM-->>ShopUI: 48210 可用库存不足
    ShopUI->>GW: 静默 reload GetShopProduct
    ShopUI-->>Buyer: 提示「当前可用库存不足」，弹窗/货架保持最新状态
~~~

### 4.2 异常与边界处理

| 场景 | 处理层级 | 处理方式 | 错误码 | 数据是否改变 |
| --- | --- | --- | :---: | :---: |
| `stock_display_mode` 非 `exact`/`level` 或 `low_stock_threshold` 不在 `1..999999` | Gateway（严格 JSON 解码）+ Commerce（领域枚举/范围校验） | 拒绝请求 | `400` (`Invalid`) | 否 |
| `lock_version` 不一致或首次建行传入非 `""`/`"0"` | Commerce (`SaveShopStockDisplayPolicy`) | 事务行锁校验失败返回冲突 | `48205` (`CommerceConflict`) | 否 |
| `level` 模式下请求 `Redeem` 数量大于实际可用卡密 | Commerce (`inventory.Select`) | 事务回滚返回通用缺货码（不透出真实数量）；前端静默刷新详情 | `48210` | 否 |
| 历史旧前端或未升级数据缺少 `stock_status` / `stock_display_mode` | Saber (`selfServicePresentation.ts`) | 缺省按 `exact` + 默认阈值 `5` + `available_stock` 兜底计算 | 无 | 否 |
| 未授权调用 `POST /blade-commerce/settings/stock-display` | Gateway RPC Policy + Commerce `s.authorize` | 校验 `commerce:settings:edit` (`exact_permission: true`) | `403` | 否 |

### 4.3 事务与 CAS 并发控制

| 操作 | 事务边界 | 并发控制 | 双面板防假冲突策略 |
| --- | --- | --- | --- |
| `SaveShopPolicy` | 单表行锁事务 | `FOR UPDATE` + `WHERE id = ? AND status = 1 AND lock_version = ?` | 仅更新 `default_exchange_notice` 与 `lock_version + 1`；首次插入补写 `'exact'` 与 `5` |
| `SaveShopStockDisplayPolicy` | 单表行锁事务 | `FOR UPDATE` + `WHERE id = ? AND status = 1 AND lock_version = ?` | 仅更新 `stock_display_mode`、`low_stock_threshold` 与 `lock_version + 1`；首次插入补写 `default_exchange_notice = ''` |
| 前端 `settings.vue` | 面板本地状态 | `policy-saved` 事件协同 | 任一面板保存成功后，若另一面板 `dirty === false`，静默调用其 `load*` 拉取最新 `lock_version`；若有未保存草稿则保留草稿并在保存时按实际冲突引导重载 |

---

## 5. 后端与契约详细设计

### 5.1 Protobuf 契约增量（`api/proto/commerce/v1/commerce.proto`）

1. **`ShopPolicy` 消息增量**：
~~~protobuf
message ShopPolicy {
  string default_exchange_notice = 1;
  string lock_version = 2;
  string effective_exchange_notice = 3;
  // 买家端卡密库存展示模式：exact（精确数量）或 level（状态提示）
  string stock_display_mode = 4;
  // 买家端卡密低库存阈值（1 至 999999，默认 5）
  int32 low_stock_threshold = 5;
}
~~~
2. **新增 `SaveShopStockDisplayPolicyRequest`**：
~~~protobuf
message SaveShopStockDisplayPolicyRequest {
  // 买家端卡密库存展示模式：exact 或 level
  string stock_display_mode = 1 [(blade.v1.field).required = true];
  // 买家端卡密低库存阈值（1 至 999999）
  int32 low_stock_threshold = 2 [(blade.v1.field).required = true];
  // 编辑并发版本；首次保存可为空或 0
  string lock_version = 3 [(blade.v1.field).id_string = true];
}
~~~
3. **`SKU` 消息增量**（在已有字段 `16: product_asset_name` 后追加）：
~~~protobuf
  // CARD 库存状态档位：SUFFICIENT、LOW 或 OUT_OF_STOCK（非 CARD 为空）
  string stock_status = 17;
  // 买家端生效的库存展示模式：exact 或 level（仅买家端 CARD SKU 返回）
  string stock_display_mode = 18;
~~~
4. **`CommerceService` 新增 RPC**（紧邻 `SaveShopPolicy`）：
~~~protobuf
  // SaveShopStockDisplayPolicy 按版本保存租户级买家端库存展示策略。
  rpc SaveShopStockDisplayPolicy(SaveShopStockDisplayPolicyRequest) returns (ShopPolicy) {
    option (blade.v1.method) = {
      http: {
        method: "POST"
        path: "/blade-commerce/settings/stock-display"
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
~~~

### 5.2 Commerce 服务内部改造（`services/commerce`）

1. **`internal/model/shop_policy.go` & `internal/persistence/store.go`**：
   - `ShopPolicy` 结构体新增 `StockDisplayMode string`（`gorm:"type:varchar(16);not null;default:'exact'"`）与 `LowStockThreshold int32`（`gorm:"not null;default:5"`）。
   - `persistence/store.go` 在 `CreateCatalog` 插入 `*model.ShopPolicy` 时，若 `StockDisplayMode == ""` 则设为 `'exact'`，若 `LowStockThreshold <= 0` 则设为 `5`。
2. **`internal/catalog/shop_policy.go`**：
   - 常量定义：`StockDisplayExact = "exact"`、`StockDisplayLevel = "level"`、`DefaultBuyerLowStockThreshold = 5`、`MinBuyerLowStockThreshold = 1`、`MaxBuyerLowStockThreshold = 999999`。
   - 校验辅助函数 `validateStockDisplayPolicy(mode string, threshold int32) (string, int32, error)`：严格白名单校验 `exact`/`level` 与 `[1, 999999]`。
   - `shopPolicyVO(row model.ShopPolicy)`：若数据库记录缺省或零值（如首次无行空结构体），自动回落为 `StockDisplayMode = "exact"`、`LowStockThreshold = 5`。
   - 新增库存档位计算纯函数 `ComputeStockStatus(available int64, threshold int32) string`：
     - `threshold <= 0` 时按 `5` 兜底；
     - `available <= 0` → `"OUT_OF_STOCK"`；
     - `available <= int64(threshold)` → `"LOW"`；
     - 其余 → `"SUFFICIENT"`。
   - 新增 `SaveShopStockDisplayPolicy(ctx context.Context, r *v1.SaveShopStockDisplayPolicyRequest) (*v1.ShopPolicy, error)`：事务行锁 + CAS 检查 + 仅更新 `stock_display_mode`、`low_stock_threshold`、`lock_version + 1`（首次建行设 `DefaultExchangeNotice = ""`）。
3. **`internal/catalog/catalog.go` & `internal/catalog/service_binding.go`**：
   - `ListProducts(buyer=true)`：已读出 `policy`，将其传入 `addBuyerSKUs(s, rows, out.Records, sales, policy)`。
   - `GetProduct(buyer=true)`：将原本在 `if buyer` 块内的 `EffectiveExchangeNotice` 升级为先无条件 `policy, err := readShopPolicy(ctx, s)`（保证 `notice_mode = "override"` 时也能拿到正确的 `StockDisplayMode` 和 `LowStockThreshold`），再计算 `EffectiveExchangeNotice`。
   - 公共构建逻辑提取辅助函数 `applyCardStockDisplay(v *cv1.SKU, count int64, buyer bool, policy *v1.ShopPolicy)`：
     - 总是计算 `v.StockStatus = ComputeStockStatus(count, threshold)`；
     - 若 `!buyer`：设置 `v.AvailableStock = strconv.FormatInt(count, 10)`，不暴露或保留默认；
     - 若 `buyer`：设置 `v.StockDisplayMode = mode`；当 `mode == StockDisplayLevel` 时 **`v.AvailableStock = ""`**；当 `mode == StockDisplayExact` 时设置 `v.AvailableStock = strconv.FormatInt(count, 10)`。
4. **`internal/server/shop_policy.go`**：
   - 新增 `SaveShopStockDisplayPolicy` RPC 实现（调用 `s.authorize(ctx, v1.PermissionSettingsEdit, "")`）。
   - 修改 `GetBuyerShopPolicy` 返回：保留 `EffectiveExchangeNotice`，同步透传 `StockDisplayMode` 与 `LowStockThreshold`（不返回 `LockVersion` 与 `DefaultExchangeNotice`）。

### 5.3 Gateway 桥接与契约同步（`services/gateway`）

1. **`commerce_shop_ux.go`**：
   - `commercePolicyVO` 与 `commercePolicyView` 增加 `StockDisplayMode string`（`json:"stock_display_mode"`）与 `LowStockThreshold int32`（`json:"low_stock_threshold"`）。
   - `commerceBuyerPolicyView(r *v1.ShopPolicy)` 仅白名单返回 `map[string]any{"effective_exchange_notice": ..., "stock_display_mode": ..., "low_stock_threshold": ...}`（即使上游含敏感字段也剥离，绝不透出 `lock_version` 与草稿须知）。
   - **声明式严格入参解码（实现对齐说明）**：`SaveShopStockDisplayPolicy` 在 `commerce.proto` 中已声明 `request_mode: JSON_STRICT` + `response_mode: VO_ADAPTER`（`custom_handler: false`，与 `SaveShopPolicy` 一致），由 `gen-gateway.go` 生成 `gateway.Endpoint[*commercev1.SaveShopStockDisplayPolicyRequest, *commercev1.ShopPolicy]` 直接执行严格 JSON 解码（拒未知字段/别名/重复键/null/尾随内容、校验必填与 `id_string`、`max_body_bytes: 16384`），无需额外手写未被引用的 `commerceSaveStockDisplayRequest` 死代码；枚举（`exact`/`level`）与阈值范围（`1..999999`）由下游 `catalog.validateStockDisplayPolicy` 统一拦截返回 `400`。
2. **`commerce_dto.go`**：
   - `commerceSKUVO` 调整：`AvailableStock string` 改为 `json:"available_stock,omitempty"`（或在 `level` 模式下输出空串/省略，注意需确认 `commerce_handler_test.go` 存量管理端断言：管理端始终 `"0"`/`"12"` 非空，`omitempty` 在空串时省略正好彻底不输出 `"available_stock"` 键！）；新增 `StockStatus string`（`json:"stock_status,omitempty"`）与 `StockDisplayMode string`（`json:"stock_display_mode,omitempty"`）。
3. **`routes.go` & 代码生成**：
   - `routes.go` 补充 `SaveShopStockDisplayPolicyToVO: commercePolicyView` 及处理函数挂接。
   - 依次执行 `.\scripts\gen_proto.ps1`、`go run ./scripts/sync-rpc-policies.go`、`go run ./scripts/gen-gateway.go`、`go run ./scripts/gen-openapi.go`。

---

## 6. 前端详细设计（`Saber`）

### 6.1 API 与类型（`src/api/commerce/`）

1. **`selfService.ts`**：
   - 新增类型：
     - `export type StockDisplayMode = 'exact' | 'level';`
     - `export type StockStatus = 'SUFFICIENT' | 'LOW' | 'OUT_OF_STOCK';`
   - `ShopPolicy` 扩展：`effective_exchange_notice?: string;`、`stock_display_mode?: StockDisplayMode;`、`low_stock_threshold?: number;`。
   - `Sku` 扩展：`available_stock?: string;`、`stock_status?: StockStatus;`、`stock_display_mode?: StockDisplayMode;`。
2. **`settings.ts`**：
   - 新增 `SaveShopStockDisplayPolicyInput { stock_display_mode: StockDisplayMode; low_stock_threshold: number; lock_version: string; }`。
   - 新增 `saveShopStockDisplayPolicy(data: SaveShopStockDisplayPolicyInput)` 调用 `POST /blade-commerce/settings/stock-display`（`meta: { silentError: true }`）。

### 6.2 统一库存呈现函数（`src/views/commerce/selfServicePresentation.ts`）

统一收口所有卡密库存判定，禁止组件内散落 `<= 5` 或直接强转 `Number(sku.available_stock)`：
1. `normalizeStockDisplayMode(mode?: string): StockDisplayMode` → 仅 `'level'` 返回 `'level'`，其余回退 `'exact'`。
2. `normalizeLowStockThreshold(threshold?: number): number` → 合法 `[1, 999999]` 整数返回本身，否则回退 `5`。
3. `resolveCardStockStatus(sku?: Pick<Sku, 'available_stock' | 'stock_status'> | null, fallbackThreshold = 5): StockStatus` → 若 `sku?.stock_status` 为合法三态直接返回；否则基于 `available_stock` 与 `fallbackThreshold` 计算兜底。
4. `isCardSkuInStock(sku?: Pick<Sku, 'available_stock' | 'stock_status'> | null): boolean` → 基于 `resolveCardStockStatus(sku) !== 'OUT_OF_STOCK'`。
5. `resolveCardMaxQuantity(sku?: Pick<Sku, 'available_stock' | 'stock_status' | 'stock_display_mode'> | null): number` → 若 `!isCardSkuInStock(sku)` 返回 `0`；若 `normalizeStockDisplayMode(sku?.stock_display_mode) === 'level'` 返回 `100`；否则返回 `Math.min(100, Math.max(0, Number(sku?.available_stock) || 0))`。
6. `formatCardStockTag(sku?: Pick<Sku, 'available_stock' | 'stock_status' | 'stock_display_mode'> | null)` 与 `formatCardStockTagByPolicy(stock: number | bigint, mode?: StockDisplayMode, threshold?: number)`：
   - 返回 `{ label: string; type: 'success' | 'warning' | 'danger' }`，供货架卡片、兑换弹窗、设置实时预览与管理端买家预览 4 处统一复用。

### 6.3 商城设置中心扩展

1. **`settingsNavigation.ts` & `commerce-settings-rail.vue`**：
   - `CommerceSettingsSection` 新增 `'general-stock'`；`GENERAL_ITEMS` 追加第 3 项（`iconName: 'box'` 或 `'view'`，在 `commerce-settings-rail.vue` 注册对应 `@element-plus/icons-vue` 图标）。
   - `CommerceSettingsHealthSnapshot` 新增 `stockLoaded: boolean`、`stockDisplayMode: StockDisplayMode`、`lowStockThreshold: number`。
   - 左侧导航角标显示当前生效模式（如「状态 · 阈值 5」或「精确 · 阈值 5」，脏态时显示待保存 `warning`）；底部健康度快照区新增「买家库存展示」行。
2. **`commerce-stock-display.vue`（新建）**：
   - 对齐 `commerce-exchange-policy.vue` 双栏网格布局与语义 Token（禁止硬编码颜色/尺寸）：
     - 左侧配置卡：模式单选切换卡片（「精确数量」/「状态提示」，附详细说明）、低库存阈值 `el-input-number`（`min=1`, `max=999999`, `precision=0`, `step=1`）+ 动态三档区间预览条（`0 件 -> 已售罄`、`1 ~ {T} 件 -> 库存少量/仅剩 N 件`、`> {T} 件 -> 库存充足/余 N 件`）、影响范围提示条（仅作用于买家端卡密，不影响后台预警与 `FILE`/`SERVICE`）、底部「恢复默认」「还原更改」「保存设置」。
     - 右侧吸顶预览卡：同舞台渲染 3 个状态样例（如库存 `24`、`min(3, T)`、`0`）在当前草稿 `mode` + `threshold` 下的买家端真实卡片标签与弹窗标签效果。
   - 对外暴露 `loadPolicy`、`submitPolicy`、`resetDraft`、`restoreDefaultDraft`、`syncPolicySnapshot(policy)`（供父级跨面板静默同步版本号），并发出 `saved` 事件；初始加载或刷新失败时（`!policyLoaded || policyLoadError`）通过 `controlsDisabled` 锁定模式切换、阈值输入、恢复默认与保存按钮，防止基于伪 `lock_version: '0'` 提交。
3. **`settings.vue`**：
   - 接入 `general-stock` 渲染、刷新按钮分支、`dirtySections['general-stock']` 离开确认与 `saved` 事件双向版本同步（当 `general-policy` 保存后若 `general-stock` 无未保存改动则静默同步，反之亦然）。

### 6.4 买家货架、弹窗与管理端预览改造

1. **`shop.vue`、`shop-product-card.vue`、`shop-redemption-modal.vue`**：
   - `isCardSkuSelectable` 改用 `isCardSkuInStock(sku)`。
   - `maxQuantity` 改用 `resolveCardMaxQuantity(selected.value)`；弹窗数量输入区仅当 `isCard && maxQuantity > 1` 展示步进器，因 `level` 模式下有货 `maxQuantity` 恒为 `100`，即使真实库存为 `1` 也正常显示步进器而不显示「限购 1 份」。
   - `statusTagMeta` 与 `availabilityTag` 改用 `formatCardStockTag(sku)`。
   - 提交兑换返回 `48210` 时，除展示 `errInsufficientStock` 提示外，静默调用 `loadDetail(draft.productId)`（或刷新当前打开的商品），保证卖光场景实时切换为「已售罄」。
2. **`product-buyer-preview.vue`、`product-editor-drawer.vue`、`product-preview-dialog.vue`、`product.vue`**：
   - `product-buyer-preview.vue` 新增可选 props `stockDisplayMode?: StockDisplayMode`、`lowStockThreshold?: number`，使用 `formatCardStockTagByPolicy` 统一渲染 `shelfStatusTag`（同时具备 `LOW` 黄色 `warning` 状态）。
   - `product-editor-drawer.vue` 与 `product.vue` 按后端权限契约精确降级加载策略：因 `GetShopPolicy` 为 `exact_permission: true` 仅当 `user.permission?.['commerce:settings:view'] === true` 时调 `getShopPolicy()`；否则因 `GetBuyerShopPolicy` 为 `exact_permission: false` 按 `hasActionPermission(user.permission, 'commerce:shop:view', Boolean(user.isAdmin))` 调 `getBuyerShopPolicy()`；无权限时零请求静默回退 `exact` / `5`。

### 6.5 国际化词条规划（`zh-cn/commerce.ts` & `en/commerce.ts`）

- `commerce.shop` 新增：`stockLevelSufficient`（`库存充足` / `In stock`）、`stockLevelLow`（`库存少量` / `Low stock`）。
- `commerce.settings.sections.generalStock` 新增标题与简短描述。
- `commerce.settings.rail` / `health` 新增模式角标与快照文案。
- `commerce.settings.stockDisplay` 新增：页卡标题/描述、精确/状态两种模式标题与说明、阈值字段/说明/区间提示、作用域提示、恢复默认/保存 toast、右侧三档预览标题与样本文案。

---

## 7. 安全、测试矩阵与发布

### 7.1 测试覆盖矩阵

| 验收项 | 测试层级 | 关键断言 |
| --- | --- | --- |
| `AC-001`, `AC-002` | `go-blade` `shop_ux_test.go` + PG 集成 | 缺省策略返回 `exact`/`5`；`SaveShopStockDisplayPolicy` 参数校验、`lock_version` CAS、与 `SaveShopPolicy` 字段互不覆盖 |
| `AC-003`, `AC-004` | `go-blade` `shop_ux_test.go` + `commerce_handler_test.go` | `level` 模式买家列表/详情及 HTTP JSON 不含精确 `available_stock` 且三档 `stock_status` 准确；管理端接口不受影响 |
| `AC-005`, `AC-006`, `AC-007` | `Saber` `commerce-admin.test.mjs` + 人工用例 | `selfServicePresentation.ts` 三档文案/颜色/阈值计算、`level` 模式有货 `maxQuantity=100`、`48210` 报错静默刷新 |
| `AC-008`, `AC-009`, `AC-010` | `Saber` `commerce-admin.test.mjs` + `style-audit` + `i18n-audit` + `test:i18n` + `build` | 设置面板脏检查与双面板版本同步、管理端预览三档与权限降级、双语全齐与响应式构建通过 |

### 7.2 实现偏差与工程验证摘要

1. **已核对的实现偏差记录**：
   - **并发冲突错误码**：初稿详设误记为 `48204`，后端 `pkg/xerr/commerce.go` 实际定义 `CommerceConflict = 48205`（`48204` 为 `CommerceCodeDuplicate`）。全链路前后端（`catalog/shop_policy.go`、`adminSupport.ts`、`commerce-stock-display.vue`、`commerce-exchange-policy.vue`）及本设计/需求/测试文档已统一对齐为 **`48205`**。
   - **Gateway 处理器模式**：`SaveShopStockDisplayPolicy` 采用声明式 `JSON_STRICT` + `VO_ADAPTER`（`custom_handler: false`），由生成端点执行严格 JSON 解码、下游领域层执行枚举/范围校验，未保留冗余手工 `commerceSaveStockDisplayRequest` 死代码。
2. **双仓自动化验证记录（`2026-12-06`）**：
   - `go-blade`：`.\scripts\check-proto.ps1`、`go run ./scripts/sync-rpc-policies.go -check`、`go run ./scripts/gen-gateway.go -check`、`go run ./scripts/gen-openapi.go -check`、`.\scripts\check.ps1`（全仓 10 模块）、隔离 PostgreSQL 18 `schema`/`server` 集成测试全部 PASS。
   - `Saber`：`node --test scripts/commerce-admin.test.mjs`（63/63）、`pnpm run type-check`、`pnpm run style-audit`、`pnpm run i18n-audit`、`pnpm run test:i18n`（8/8）与 `pnpm run build` 全部 PASS。
   - 目标环境人工验收用例已归档于 [TEST-REQ-2026-044](../test/TEST-REQ-2026-044-commerce-stock-display-policy.md)（10 项用例待执行）。

### 7.3 发布与回滚

1. **发布顺序**：数据库迁移至 `000022` → 升级 `services/commerce` → 升级 `services/gateway` → 发布 `Saber`。
2. **回滚策略**：不删列；通过配置将异常租户切回 `exact` 即可立即回退前端展示行为。

---

## 8. 变更记录

| 日期 | 版本 | 变更内容 | 原因 | 影响 | 修改人 |
| --- | --- | --- | --- | --- | --- |
| `2026-12-06` | `0.1` | 初稿：冻结契约字段、CAS 独立写入、服务端脱敏、防反推交互与前端预览方案 | `REQ-2026-044` 详细技术设计 | Commerce、Gateway、Saber | Antigravity |
| `2026-12-06` | `0.2` | 对齐实际实现与自动化验收结果：修正冲突码 `48205`、同步 Gateway 声明式 `JSON_STRICT` 实现说明、补录前端加载失败锁定与精确权限降级细节、关联 `TEST-REQ-2026-044` | `BE-01`~`BE-03` 与 `FE-01`~`FE-04` 开发与门禁完成 | 详细设计、测试文档与索引 | Antigravity |
