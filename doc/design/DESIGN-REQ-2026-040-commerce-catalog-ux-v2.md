# Commerce 商品管理交互重构 (Catalog UX v2) 详细设计文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 功能/模块 | Commerce 商品管理后台与工作台（`go-blade` `api`/`commerce`/`gateway` + `Saber` 管理端） |
| 设计编号 | `DESIGN-REQ-2026-040` |
| 关联需求 | [REQ-2026-040](../requirements/REQ-2026-040-commerce-catalog-ux-v2.md) |
| 关联数据库设计 | 不涉及（零 SQL 迁移，完全复用既有 `blade_commerce_*` 表与索引） |
| 关联测试文档 | [TEST-REQ-2026-040](../test/TEST-REQ-2026-040-commerce-catalog-ux-v2.md) |
| 需求索引 | [需求索引](../requirements-index.md) |
| 目标版本/迭代 | `BE-01`~`BE-05`、`FE-01`~`FE-06` |
| 文档状态 | 已验证（工程实现与前后端自动化回归已完成，关联需求处于「开发中」待手工验收） |
| 设计负责人 | Antigravity |
| 最后更新日期 | 2026-12-03 |

## 2. 设计摘要与范围

### 2.1 设计摘要

本次 Catalog UX v2 在不改变 PostgreSQL 表结构与 RBAC 权限码体系的前提下，打通「高密度列表巡检 → 原地快改与就地补卡密 → 统一单/多规格编辑工作台 → 批量安全运营」全链路。后端通过 `api/proto/commerce/v1` 冻结 50 条契约接口，在 `services/commerce` 中实现批量 SQL 履约健康度聚合（零 N+1）、统一单/多规格原子事务 `SaveProductOneStop` 与逐条独立事务 `Batch*` 接口，并在 `services/gateway` 完成严格 DTO 校验与 `48201`–`48221` 错误码透传。前端在 `Saber` 中围绕 `catalogPresentation.ts` 纯函数层重构 `catalog.vue` / `product.vue` 工作区，抽离共享 `card-import-dialog.vue`，并将编辑收口至统一 `product-editor-drawer.vue` + `product-buyer-preview.vue`。

### 2.2 关键决策

| 编号 | 决策 | 原因 | 影响 |
| --- | --- | --- | --- |
| DEC-001 | 前后端共享 `DefaultLowStockThreshold = 5`，且 `status_counts.alert`、`alert_only` 与 `health_level` 共享同一判定口径 | 消除「预警 Tab 计数与列表实际行数或单行红黄徽章不一致」的错位风险 | `services/commerce/internal/catalog/health.go` 与 `Saber/src/views/commerce/catalogPresentation.ts` 保持同步 |
| DEC-002 | `SaveProductOneStop` 按 `len(skus)==0 && len(removed_skus)==0` 自动分流单规格兼容路径与 `1~100` 多规格路径 | 同时保护既有单规格调用方/单测 100% 兼容并彻底解决多规格编辑器双轨割裂 | `one_stop.go` 禁止顶层单规格字段与 `skus[]` 混传 |
| DEC-003 | 外部依赖校验（封面 `ValidateCover`、服务 `prepareBinding`/`VerifyDraftVersion`、私有文件 `PrepareFile`）全部在数据库事务外完成 | 防止在数据库行锁内发起跨服务 RPC 导致连接池耗尽或死锁 | 事务内先按 `Product → SKU(id ASC)` 固定顺序加锁并做 TOCTOU 二次校验 |
| DEC-004 | 批量操作接口采用「单批 `[1, 50]` + 逐条独立事务 + 结构化 `BatchProductMutationResult`」 | 避免单条版本冲突或未绑资源阻断整批合法商品运营，同时提供精准重选重试能力 | 前端仅重选刷新了 `lock_version` 的失败行 |
| DEC-005 | 从 `inventory.vue` 抽离共享 `CardImportDialog` 并在前端用 `BigInt` 处理所有库存与价格 | 实现商品行/展开行就地补卡密且零丢失已有 `preview_digest` / `request_id` / `uncertain` 安全性，同时避免 int64 精度截断 | `product-buyer-preview.vue` 与 `catalogPresentation.ts` 全部基于 `BigInt` 格式化 |

### 2.3 改动范围

| 层级 | 改动内容 | 不涉及内容 |
| --- | --- | --- |
| 契约与网关 (`go-blade`) | `api/proto/commerce/v1/{commerce.proto, http-contract.json, commerce_contract_test.go, *.pb.go}`、`api/openapi/openapi.yaml`、`services/gateway/internal/handler/{commerce_routes.go, commerce_dto.go, commerce_shop_ux.go, commerce_handler.go, commerce_mock_test.go, commerce_handler_test.go}` | 认证、系统菜单与支付域路由/契约 |
| 领域服务 (`go-blade`) | `services/commerce/internal/catalog/{catalog.go, health.go, one_stop.go, batch.go}`、`services/commerce/internal/server/{methods.go, one_stop.go, *_test.go}` | 订单兑换主流程与支付结算域表逻辑 |
| 管理端前端 (`Saber`) | `src/api/commerce/catalog.ts`、`src/views/commerce/{catalog.vue, inventory.vue, catalogPresentation.ts}`、`src/views/commerce/components/{category-tree-panel.vue, product.vue, product-status-tabs.vue, product-card-grid.vue, product-health-cell.vue, product-inline-price.vue, product-sku-expand.vue, card-import-dialog.vue, product-editor-drawer.vue, product-sku-editor-list.vue, product-buyer-preview.vue}`、`src/lang/locales/{zh-cn,en}/commerce.ts`、`scripts/commerce-admin.test.mjs`；彻底移除 `sku-drawer-content.vue` 与 `product.vue` 老旧 `FormDialog` | 买家商城货架页面（`shop.vue`）与商城设置中心（`settings.vue`） |
| 数据库 | 无（零 SQL 迁移） | 所有 `deploy/sql/postgresql/migrations/` 文件 |

## 3. 总体设计

### 3.1 架构图

~~~mermaid
flowchart LR
    UI["Saber /commerce/catalog<br/>(catalog.vue + product.vue)"] --> Tabs["product-status-tabs + 即时筛选 + 双视图"]
    UI --> Inline["行内改价 / 快捷上下架 / 展开行 SKU 工作台"]
    UI --> Batch["批量浮条 (<=50)"]
    UI --> Import["共享 CardImportDialog<br/>(openForProduct / openGlobal)"]
    UI --> Drawer["统一 ProductEditorDrawer<br/>(1..100 SKU + BuyerPreview)"]
    Tabs & Inline & Batch & Import & Drawer --> Api["src/api/commerce/catalog.ts & inventory.ts"]
    Api --> GW["Gateway HTTP-gRPC Bridge<br/>(commerce_routes / commerce_shop_ux)"]
    GW --> SVC["CommerceService<br/>(catalog / health / one_stop / batch)"]
    SVC --> DB[("PostgreSQL<br/>既有 blade_commerce_* 表")]
    SVC -.->|事务外预检| EXT["Resource / Fulfillment 服务"]
~~~

### 3.2 组件职责

| 组件 | 职责 | 输入 | 输出 |
| --- | --- | --- | --- |
| `catalog.go` / `health.go` | 批量 SQL 聚合健康度、`status_counts`、`EXISTS` 跨 SKU 检索、4 模 `sort_by`、买家端隔离 | `ProductListRequest` + 租户/DataScope | `ProductList`（含健康度字段与 `status_counts`） |
| `one_stop.go` / `server/one_stop.go` | 单/多规格兼容分流、细粒度权限叠加、事务外预检、固定锁序、CAS 与 `DuplicateProduct` | `SaveProductOneStopRequest` / `DuplicateRequest` | 原子提交结果或 `48205`/`48216` 等业务错误 |
| `batch.go` | `[1, 50]` 校验、逐条独立事务与 CAS/上架前置/删禁护栏 | `Batch*Request` | `BatchProductMutationResult`（成功数与逐条失败明细） |
| `catalogPresentation.ts` | 纯函数呈现层：5 段 Tabs、健康度徽章、`BigInt` 库存汇总、价格区间与上架就绪度自检 | `Product` / `ProductStatusCounts` / 工作台草稿 | 结构化视图模型与只读提示 |
| `product.vue` | 工作区状态调度、防抖/Clear 去重、批量锁 `batchBusy`、原地改价/开关、末页空集回退 | 用户交互与路由/类目树事件 | 调用后端 API 并同步页头 KPI、展开行与弹窗 |
| `product-editor-drawer.vue` + 子组件 | 唯一商品编辑入口：单/多规格切换（`1..100`）、封面/卖点/须知/绑定、多规格实时预览 | `productId` + 类目 + 权限标志 | `SaveProductOneStop` 事务提交结果 |
| `card-import-dialog.vue` | 共享卡密预览校验与幂等导入弹窗（支持全局目录模式与商品锁定模式） | SKU 分组或锁定商品/SKU | `BatchSummary` + `uncertain` 状态同步 |

### 3.3 新增依赖

- 不涉及（零新增 Go/NPM 依赖、零外部中间件、零 Avue 依赖）。

## 4. 核心流程设计

### 4.1 技术流程图

~~~mermaid
sequenceDiagram
    actor Op as 运营人员
    participant UI as ProductEditorDrawer
    participant GW as Gateway (onestop-submit)
    participant SVC as Commerce (SaveProductOneStop)
    participant EXT as Resource / Fulfillment
    participant DB as PostgreSQL

    Op->>UI: 启用多规格、编辑 1..100 SKU、点击保存/上架
    UI->>GW: POST /blade-commerce/product/onestop-submit (skus[], removed_skus[])
    GW->>GW: strict DTO 校验 & rpc.WithoutRetry()
    GW->>SVC: gRPC SaveProductOneStop
    SVC->>SVC: 叠加校验 catalog:edit / inventory:import / catalog:file / catalog:delete / catalog:publish
    SVC->>EXT: 事务外 ValidateCover / prepareBinding / PrepareFile
    SVC->>DB: 开启事务：先锁 Product 校验 CAS -> 再按 id ASC 锁 SKUs
    SVC->>DB: 更新/插入/逻辑删除 removed_skus (引用则返回 48216) -> BumpSKUs
    DB-->>SVC: Commit / Rollback
    SVC-->>GW: 返回最新 Product (含新 lock_version)
    GW-->>UI: ResultResponse
    UI-->>Op: 刷新列表/展开行/KPI 计数或冲突提示
~~~

### 4.2 异常与边界流程

| 场景 | 处理位置 | 处理方式 | HTTP/错误码 | 数据是否改变 |
| --- | --- | --- | --- | :---: |
| 未登录 / 无权限 | 网关 JWT 鉴权 + `server/one_stop.go` / `methods.go` | 缺失对应细粒度权限码直接拒绝；前端按权限隐藏/只读降级 | `401` / `403` | 否 |
| 混传多规格与顶层单规格字段或超 100 SKU | `one_stop.go` | 请求校验阶段即拦截返回参数错误 | `400` (`InvalidArgument`) | 否 |
| 并发版本冲突（商品/SKU 已被他人修改） | `one_stop.go` / `batch.go` / `SaveSKU` | CAS 校验失败回滚当前事务；前端保留用户输入并展示加载最新入口 | `48205` (`CommerceConflict`) | 否 |
| 删除已上架商品或删除已被订单/卡密引用的 SKU | `batch.go` / `one_stop.go` | `BatchDeleteProducts` 拒绝 `status==2`；`DeleteCatalog` 拒绝历史引用 | `48216` (`CommerceDeleteForbidden`) | 否 |
| 批量操作超 50 条或 ID 重复 | 前端浮条 + `batch.go` | 前端 Warning 拦截；后端返回参数错误 | `400` | 否 |
| 批量部分成功 | `batch.go` + `product.vue` | 逐条独立事务提交，失败项封装至 `failures[]`，前端刷新并重选最新 `lock_version` 的失败行 | `200`（体含失败明细） | 仅成功项改变 |

### 4.3 事务、并发与幂等

| 操作 | 事务边界 | 并发控制 | 幂等策略 |
| --- | --- | --- | --- |
| `SaveProductOneStop` | 单事务覆盖商品、`1~100` SKU、绑定、首批卡密与 `removed_skus` | 固定锁序（`Product` → `SKU id ASC`）+ 全量 `lock_version` CAS | 网关禁用自动重试（`WithoutRetry`），冲突返回 `48205` |
| `Batch*` 批量操作 | 单条记录各自独立事务，互不回滚 | 逐条强制携带 `lock_version` 做 CAS 校验 | 禁用重试；局部失败通过最新 `lock_version` 安全重试 |
| 就地补卡密 `ImportCards` | 单批次事务入库并推进库存与 `sale_revision` | SKU 行锁 + `preview_digest` 防篡改校验 | 客户端稳定 `request_id` 幂等键 + `uncertain` 断点恢复 |

## 5. 后端设计（`go-blade`）

### 5.1 路由、模型与服务

- **健康度聚合与列表查询（`services/commerce/internal/catalog/health.go`, `catalog.go`）**：
  - `DefaultLowStockThreshold = 5`；按未删除且启用（`status = 1`）的规格一次性批量 SQL 聚合 `active_sku_count`、`available_stock_total`、`zero_stock_sku_count`、`low_stock_sku_count`、`unbound_sku_count`，计算 `health_level`（`ERROR`/`WARNING`/`OK`）与 `bound_summary`。
  - `status_counts` 忽略 `status` 与 `alert_only` 统计 `all`/`published`/`draft`/`unpublished`/`alert`/`total_skus`。
  - `keyword` 使用 `EXISTS` 关联 `blade_commerce_sku` 模糊匹配名称/编码；`sort_by` 严格白名单 `""`/`"sort_asc"`/`"price_asc"`/`"price_desc"`/`"stock_asc"`。
  - 买家端 `ListShopProducts`（`/blade-commerce/shop/products`）拒绝管理端 `alert_only`/`sort_by` 并通过 `commerceShopProductListView` 裁剪内部聚合字段。
- **统一工作台保存与复制（`services/commerce/internal/catalog/one_stop.go`, `server/one_stop.go`）**：
  - 支持 `skus[]`（1~100 条）、`sku_name`、`removed_skus[]`；未传新 SKU `code` 时生成 `sku-<product_id>-<seq/base36>` 唯一编码；对既有 SKU 校验不可变 `code` 与 `lock_version`。
  - `DuplicateProduct` 完整复制源商品及所有有效非删除 SKU（保留名称/价格/状态/排序/`SERVICE` 或 `FILE` 绑定），重新生成商品与 SKU 编码并强制设为草稿（`status = 1`），不复制任何卡密。
- **批量安全运营（`services/commerce/internal/catalog/batch.go`, `server/methods.go`）**：
  - `BatchSetProductStatus` 仅允许目标状态 `2`/`3`（上架执行与单品相同的类目/启用 SKU/绑定就绪度预检）；`BatchMoveProductCategory` 校验目标类目存在且属于 `CatalogScope` 启用态；`BatchDeleteProducts` 显式拦截 `status == 2` 并复用 `DeleteCatalog` 校验历史引用。

### 5.2 认证与数据归属

- 全量沿用 `BladeClaims` 与 `pkg/tenant.FromTenant(ctx)` 读写 `tenant_id`，禁止客户端请求体覆盖归属字段；列表与批量操作均按 `DataScope` 过滤。
- 零新增权限码，继续使用 `api/proto/commerce/v1/permissions.go` 既有的 `commerce:catalog:view/edit/delete/publish/file` 与 `commerce:inventory:import`。

### 5.3 查询、归档与错误

- `commerce_handler.go` 的 `commerceSafeError` 安全透传错误码边界覆盖 `48201` (`CommerceUnavailable`) 至 `48221` (`CommerceRechargeUnavailable`)，所有未分类内部错误不向前端暴露原始堆栈。

## 6. API 契约

### 6.1 接口清单

| 方法 | 路径 | 用途 | 权限边界 | 变更类型 |
| --- | --- | --- | --- | --- |
| GET | `/blade-commerce/product/list` | 管理端列表（含 `alert_only`、`sort_by`、`status_counts` 与健康度字段） | `commerce:catalog:view` | 修改 |
| GET | `/blade-commerce/product/detail` | 商品与 SKU 详情（补齐 `SKU.product_asset_name`） | `commerce:catalog:view` | 修改 |
| POST | `/blade-commerce/product/onestop-submit` | 统一单/多规格事务保存（兼容单规格，新增 `skus[]`/`removed_skus[]`/`sku_name`） | `commerce:catalog:edit` + 叠加校验 | 修改 |
| POST | `/blade-commerce/product/duplicate` | 复制商品及其全部有效 SKU 为草稿（不含卡密） | `commerce:catalog:edit` | 增强 |
| POST | `/blade-commerce/product/batch-status` | 批量上下架（`[1, 50]`，逐条 CAS + 上架预检） | `commerce:catalog:publish` | 新增 |
| POST | `/blade-commerce/product/batch-category` | 批量迁移类目（`[1, 50]`，逐条 CAS） | `commerce:catalog:edit` | 新增 |
| POST | `/blade-commerce/product/batch-remove` | 批量删除非上架无引用商品（`[1, 50]`，逐条 CAS + `48216`） | `commerce:catalog:delete` | 新增 |
| GET | `/blade-commerce/shop/products` | 买家端商品列表（严格隔离管理端字段与参数） | `commerce:shop:view` | 隔离验证 |

### 6.2 网关与 OpenAPI 同步要点

- `commerce_dto.go` 中的 `commerceProductPageVO` 对健康度聚合整型字段使用指针或显式 JSON 字段保证 `0` 值不丢失；`commerceSaveOneStopRequest` 校验嵌套 `skus[]`（显式兼容 `PointsPrice` 必填规则）。
- `api/proto/commerce/v1/http-contract.json` 共计 50 条契约路由，`api/openapi/openapi.yaml` 已同步全部 17 条 `/blade-commerce/product/*` 路径并通过覆盖率测试。

## 7. 前端设计（`Saber`）

### 7.1 页面与组件

| 页面/组件 | 类型 | 职责 | 访问条件 |
| --- | --- | --- | --- |
| `src/views/commerce/catalog.vue` | 路由页 (`workspace`) | 页头 KPI 摘要（在售/规格总数/预警跳板）、Refresh/新增门控与产品/类目双页签 | `commerce:catalog:view` |
| `src/views/commerce/components/category-tree-panel.vue` | 侧栏组件 | 收敛为单一折叠窄轨，`<= 1023px` 自动隐藏 | 同上 |
| `src/views/commerce/components/product-status-tabs.vue` | 分栏组件 | `all`/`2`/`1`/`3`/`alert` 五段状态计数 Tabs | 同上 |
| `src/views/commerce/components/product-card-grid.vue` | 视图组件 | 视觉巡检卡片网格（3 列 → 2 列 → 1 列），支持多选、快捷补卡密与编辑 | 同上 |
| `src/views/commerce/components/product-health-cell.vue` | 表格列组件 | 履约健康度徽章（`OK`/`WARNING`/`ERROR`）与细粒度计数明细 | 同上 |
| `src/views/commerce/components/product-inline-price.vue` | 交互组件 | 原地积分价编辑（正整数校验、`Enter` 保存、`Esc` 取消、`saveSeq`/`reloadSeq`/`conflict` 联动） | `commerce:catalog:edit` |
| `src/views/commerce/components/product-sku-expand.vue` | 展开子表 | SKU 行内改价、绑定的私有文件名展示、原地补卡密、即时启停开关与 `RowActions` | 同上 |
| `src/views/commerce/components/product.vue` | 核心工作区 | 单行即时筛选、批量浮条与局部失败重选、主表与展开行联动、`batchBusy` 并发锁、末页空集回退 | 同上 |
| `src/views/commerce/components/card-import-dialog.vue` | 共享弹窗 (`AppDialog md`) | 抽离自 `inventory.vue`，支持 `openGlobal` 与 `openForProduct` 锁定模式及 `uncertain` 恢复 | `commerce:inventory:import` |
| `src/views/commerce/components/product-editor-drawer.vue` | 统一工作台 (`DetailDrawer xl`) | 唯一编辑入口：单/多规格开关（`1..100`）、`removed_skus`、`loadRequestSeq` 防竞态、封面/卖点/指南/须知全量配置 | `commerce:catalog:view`/`edit` |
| `src/views/commerce/components/product-sku-editor-list.vue` | 表单子组件 | 统一承载单/多规格 SKU 列表、`CARD` 首批卡密、`SERVICE` 分页版本选择与 `FILE` 附件上传/绑定 | 同上 |
| `src/views/commerce/components/product-buyer-preview.vue` | 吸顶预览组件 | 买家三态拟真预览、多规格胶囊切换、`BigInt` 卡密库存计算及 `evaluateWorkbenchReadiness` 自检清单 | 同上 |

### 7.2 状态、缓存与请求

- 强类型定义位于 `src/api/commerce/catalog.ts`（零 `any`），大整数统一为 `string`。
- `product.vue` 维护 `productScopeVersion` 与 `getAuthSession().generation` 双重租户/会话失效守卫，租户或账号切换时立刻清空缓存、定时器、选择态与局部失败横幅。
- `product-editor-drawer.vue` 通过 `loadRequestSeq` 丢弃并发切品时的迟到响应，并对同服务商版本分页使用 `versionPageCache` 避免 `addSku()` 重复请求。
- `batchBusy` 期间统一禁用多选列（`:selectable="() => !batchBusy"`）、分页器（`:disabled="loading || batchBusy"`）、顶部 Refresh（`:disabled="currentBusy"`）、筛选切换、`runSearch()` 与 `reload()`，并在批操作开始时清理待触发关键词防抖定时器。

### 7.3 交互状态、样式 Token 与响应式

- **主题与 Token**：12 个业务组件 100% 使用 `--saber-*` 与 `--el-color-*` 变量，`style-audit.config.mjs` 例外数为 `0`；浅色、深色（`html.dark`）与自定义主色下高亮选中态与状态徽章对比度一致。
- **三视口断点**：
  - `1440px`：左类目树 + 右主表/卡片网格；统一编辑工作台为 `1.15fr / 0.85fr` 左表单 + 右吸顶预览。
  - `1024px`：工作台自动切换单列垂直堆叠，预览取消吸顶（`position: static`）；`DetailDrawer` 保持 `#header`/`#footer` 固定、正文独立滚动。
  - `375px`：左侧类目树隐藏（`max-width: 1023px`）并自动展示类目下拉选择器；关键词/排序自动 100% 换行；卡片切换单列；表格横向滚动且操作列 `fixed="right"` 不坍塌。

## 8. 数据库、配置与发布影响

| 影响项 | 是否涉及 | 说明 | 关联文档 |
| --- | :---: | --- | --- |
| 新表/改表/约束/索引 | 否 | 不涉及（完全复用既有 `blade_commerce_*` 表） | 不涉及 |
| 数据迁移/回填 | 否 | 不涉及 SQL 迁移 | 不涉及 |
| 环境变量/配置 | 否 | 沿用既有服务发现与网关路由配置 | 无 |
| 部署顺序/兼容 | 是 | 建议先发布 `go-blade`（`commerce` + `gateway`），再发布 `Saber` 前端产物（旧版单规格接口保持兼容，支持零停机灰度） | 无 |

## 9. 安全、测试与可观测性

### 9.1 认证与安全要求

| 检查项 | 设计 |
| --- | --- |
| 身份认证 | 复用 OAuth2/JWT + 网关鉴权 |
| 角色授权 | 零新增权限码；严格校验 `catalog:view/edit/publish/delete/file` 与 `inventory:import` 叠加权限 |
| 数据归属 | `tenant_id` 与 `DataScope` 均在服务端上下文校验 |
| 输入与 SQL | 网关严格 DTO 校验；GORM 参数化查询；`sort_by` 严格白名单 |
| 敏感字段 | 卡密明文预览错误不回显原文；前端预览卡片掩码展示；`product_asset_id` 与 `attach_id` 严格分离防止无 `catalog:file` 权限越权回传 |

### 9.2 测试矩阵

| 场景 | 层级 | 关键断言 | 关联需求 |
| --- | --- | --- | --- |
| Proto/OpenAPI 契约与大整数 `string` | Go 契约/路由单测 | `go test -v ./api/...` 与 `TestOpenAPIRouteCoverage` 全绿 | `AC-01` |
| 健康度聚合、`status_counts`、`EXISTS` 检索、`sort_by`、买家端隔离 | Go 单测 + PG18 集成测试 | 零 N+1、三处预警口径一致、买家端无内部字段泄露 | `AC-02` |
| 单/多规格 `SaveProductOneStop` 与 `DuplicateProduct` | Go 单测 + PG18 集成测试 + 前端 SFC 测试 | 兼容单规格、1~100 SKU、CAS `48205`、`48216`、权限叠加、BigInt 预览 | `AC-03` |
| `Batch*` 批量上下架/改类目/删除 | Go 单测 + 前端 `product.vue` 测试 | `[1, 50]` 上限、局部失败结构化返回与失败项重选 | `AC-04` |
| 状态 Tabs、防抖/Clear 去重、行内改价、快捷开关、共享补卡密 | 前端 `commerce-admin.test.mjs` | 49/49 测试全绿 | `AC-05` |
| 类型、样式 Token、i18n、构建与无 Avue | 全仓静态与构建门禁 | `type-check` / `style-audit` / `i18n-audit` / `test:i18n` / `build` / `avue` 零引用 | `AC-06` |

### 9.3 日志、指标与性能

- 沿用 `go-blade` 统一 OpenTelemetry Tracing、Prometheus gRPC/HTTP 指标与 `auditlog` 操作审计，无新增敏感日志输出。

## 10. 发布与回滚

### 10.1 迁移与发布

1. 数据库无迁移操作（跳过 SQL 迁移步骤）。
2. 先滚动更新 `go-blade` `services/commerce` 与 `services/gateway`（`SaveProductOneStop` 向后兼容旧前端单规格请求）。
3. 再发布 `Saber` 前端静态构建产物，并按 [TEST-REQ-2026-040](../test/TEST-REQ-2026-040-commerce-catalog-ux-v2.md) 执行手工验收。

### 10.2 回滚与恢复

- **触发条件**：`onestop-submit` 多规格保存、批量运营接口或前端工作台出现阻断性回归。
- **代码/配置回滚**：因零数据库结构变更且单规格接口向后兼容，可直接分别回滚 `Saber` 静态产物与 `commerce`/`gateway` 镜像版本。
- **数据库 downgrade**：不涉及（无任何 DDL 或数据回填）。

## 11. 风险、评审与变更

### 11.1 风险与开放问题

| 编号 | 类型 | 内容 | 负责人 | 状态/结论 |
| --- | --- | --- | --- | --- |
| ITEM-001 | 风险 | 真实部署环境下浅/深色、自定义主色及 `1440px`/`1024px`/`375px` 像素级渲染需通过手工测试核验 | 测试执行人 | 已制定 `TEST-REQ-2026-040` `TC-09` 待执行 |

### 11.2 评审结论

| 领域 | 结论 | 评审人 | 日期 | 备注 |
| --- | --- | --- | --- | --- |
| 后端/API | 通过 | Antigravity | 2026-12-03 | `check-proto.ps1`、`check.ps1`、OpenAPI 与 PG18 集成全绿 |
| 前端 | 通过 | Antigravity | 2026-12-03 | `type-check`、`style-audit`、`i18n-audit`、`test:i18n`、`commerce-admin.test.mjs`、`build` 全绿 |
| 数据库/发布 | 不适用（不涉及迁移） | Antigravity | 2026-12-03 | 零 SQL 变更，支持向后兼容滚动发布 |
| 测试 | 通过 | Antigravity | 2026-12-03 | 自动化回归已通过；待目标环境手工验收 |

### 11.3 变更记录

| 日期 | 版本 | 变更内容 | 原因 | 影响 | 修改人 |
| --- | --- | --- | --- | --- | --- |
| 2026-12-03 | 0.1 | 初稿：记录 Catalog UX v2 前后端架构、契约接口、交互工作台与验证结果 | 正式归档 `DESIGN-REQ-2026-040` | Commerce、Gateway、Saber | Antigravity |
