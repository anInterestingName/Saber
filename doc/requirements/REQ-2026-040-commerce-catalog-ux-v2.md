# Commerce 商品管理交互重构 (Catalog UX v2) 需求文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 需求名称 | Commerce 商品管理交互重构 (Catalog UX v2) |
| 需求编号 | `REQ-2026-040` |
| 文档版本 | `0.1` |
| 所属模块 | Commerce、Gateway、Saber |
| 目标版本/迭代 | Catalog UX v2（`BE-01`~`BE-05` 与 `FE-01`~`FE-06`） |
| 文档状态 | 开发中 |
| 产品负责人 | 待指定 |
| 技术负责人 | Antigravity |
| 创建日期 | 2026-12-03 |
| 最后更新日期 | 2026-12-03 |
| 数据库设计 | 不涉及（零 SQL 迁移，完全复用既有 `blade_commerce_*` 表结构） |
| 关联事项 | [需求索引](../requirements-index.md) · [详细设计](../design/DESIGN-REQ-2026-040-commerce-catalog-ux-v2.md) · [测试文档](../test/TEST-REQ-2026-040-commerce-catalog-ux-v2.md) · [前置需求 REQ-2026-037](REQ-2026-037-commerce-shop-ux-v2.md) |

## 2. 摘要与目标

### 2.1 摘要

针对 `REQ-2026-037` 之后商城后台「商品管理」（`/commerce/catalog`）存在的单/多规格双轨编辑割裂（多规格降级老旧 `FormDialog`、规格管理另开次级抽屉）、顶部筛选占高且状态切换路径长、主表缺失履约健康度与预警信号、补卡密需跳离页面以及缺少批量安全运营能力等痛点，本次 Catalog UX v2 同步升级 `go-blade` 后端（`commerce` / `gateway` / `api`）与 `Saber` 前端：在**零数据库结构变更**和**零新增 RBAC 权限码**前提下，提供状态计数分栏与单行即时筛选、主表履约健康度聚合展示、行内改价与快捷上下架、就地卡密快捷补货弹窗、单/多规格统一编辑工作台（含多规格买家预览与上架就绪度自检）及受控批量运营操作。

### 2.2 需求目标

1. **消除单/多规格编辑割裂**：无论单规格还是多规格商品，均统一通过 `ProductEditorDrawer` 一站式完成基础信息、封面上传、卖点/使用指南/须知配置、1~100 条 SKU 定价与履约绑定及多规格切换预览，彻底退役老旧 `FormDialog` 与孤立 SKU 抽屉入口。
2. **提升库存与履约问题识别效率**：主表直接聚合展示履约健康度（`OK` / `WARNING` / `ERROR`）及缺货/低库存/未绑定明细，配合顶部状态分段 Tabs（含「待处理预警」）与页头 KPI 跳板一键直达待处理商品。
3. **打通高频运营闭环**：支持单规格主表与展开行 SKU 行内改积分价、快捷上下架、就地唤起共享 `CardImportDialog` 补卡密，以及多选批量上下架、迁移类目与删除草稿/下架无引用商品。
4. **守住安全与兼容边界**：保持已有单规格 `SaveProductOneStop` 接口兼容、买家端 `/blade-commerce/shop/products` 不泄露管理端聚合字段、大整数 `string` 传输零精度丢失，不引入表结构迁移或新增权限码。

| 指标 | 当前基线 | 目标结果 | 统计口径 |
| --- | ---: | ---: | --- |
| 商品编辑入口路径 | 2 套（单规格抽屉 / 多规格弹窗+SKU抽屉） | 1 套（统一单/多规格工作台） | `product.vue` 编辑与规格管理入口数 |
| 预警商品识别步数 | 逐行展开排查 | 1 次点击（「待处理预警」Tab / KPI 跳板） | 从进入 `/commerce/catalog` 到定位缺货/未绑商品的操作数 |
| 批量操作单批容量 | 不支持 | 单批 `1~50` 条逐条事务与结构化部分失败反馈 | `Batch*` 接口支持范围 |

### 2.3 非目标

- 不新增或修改 PostgreSQL 表结构及 SQL 迁移脚本。
- 不引入实体商品多维规格属性矩阵（如颜色 × 尺码笛卡尔积）、运费模板、发货仓与物流配置。
- 不引入 SKU 独立相册或富文本 HTML 详情编辑器（沿用纯文本结构化指引、卖点标签与安全封面 URL 边界）。
- 不引入商品销量排行、转化率统计或营销满减/优惠券。
- 不新增 RBAC 权限码或菜单种子（全量复用既有 `commerce:catalog:*` 与 `commerce:inventory:import`）。
- 不重新引入 Avue 运行时依赖、配置或样式。

## 3. 用户故事与范围

### 3.1 用户故事

| 故事编号 | 优先级 | 用户故事 | 典型场景 | 依赖 |
| --- | --- | --- | --- | --- |
| US-001 | Must | 作为商城运营人员，我希望在商品管理页首屏通过状态计数分栏、单行筛选（含 SKU 编码检索与排序）及列表/卡片双视图快速定位预警或目标商品，以便缩短日常巡检路径。 | 每日登录后台处理低库存、未绑定权益/附件或待上架商品。 | 无 |
| US-002 | Must | 作为商城运营人员，我希望在主表直接查看每件商品的履约健康度并原地修改积分价、启停规格或快速上下架，以便减少打开完整编辑弹窗的频率。 | 促销调价、临时下架或停用个别规格。 | US-001 |
| US-003 | Must | 作为卡密仓管或运营人员，我希望在商品行或展开行直接点击「补卡密」弹出就地补货弹窗，入库后不离开当前页即刻刷新库存与预警计数，以便快速补齐缺货卡密。 | 收到预警提示后为卡密商品补充库存。 | US-001 |
| US-004 | Must | 作为商品编辑人员，我希望单规格与多规格商品使用同一个工作台编辑封面、卖点、指南、须知和 1~100 个规格，并在右侧切换预览各规格买家视角及检查上架就绪度，以便无割裂地配置商品并一键复制多规格草稿。 | 新建多规格会员商品、将单规格升级为多规格或复制既有商品。 | 无 |
| US-005 | Must | 作为商城管理员，我希望勾选多件商品执行批量上架、批量下架、批量移动类目或批量删除草稿，并在部分失败时看到清晰原因与自动重选待重试项，以便安全高效维护大规模目录。 | 批量发布新品、类目重构或清理废止草稿。 | US-001 |

### 3.2 范围内

- **契约与网关 (`go-blade`)**：`api/proto/commerce/v1` 消息与 RPC 扩展（`Product` 7 个健康度聚合字段、`ProductListRequest.alert_only`/`sort_by`、`ProductStatusCounts`、`SKU.product_asset_name`、`OneStopSKUInput`/`skus[]`/`removed_skus[]`、`Batch*` 3 个 RPC）、`http-contract.json` 与 `api/openapi/openapi.yaml` 同步、网关严格 DTO 校验与 `48201`–`48221` 安全错误透传。
- **业务服务 (`go-blade`)**：管理端 `ListProducts` 批量聚合健康度与状态计数（零 N+1、`EXISTS` 跨 SKU 检索、4 种 `sort_by`、买家端隔离）；统一单/多规格 `SaveProductOneStop`（1~100 SKU、事务外外部依赖预检、固定锁序、CAS 保护、细粒度权限叠加）与多规格 `DuplicateProduct`；批量上下架/改类目/删除（`[1, 50]`、逐条独立事务与局部失败返回）。
- **管理端工作区 (`Saber`)**：精简页头与 KPI 摘要、单一类目树折叠控制、5 段状态 Tabs、单行防抖筛选/交付胶囊/排序/列表卡片双视图、批量浮条与局部失败反馈、主表健康度列/行内改价/快捷上下架/展开行工作台、共享 `CardImportDialog` 就地补货、`ProductEditorDrawer` 统一单/多规格编辑与多规格买家实时预览、双语词条（`zh-cn` / `en`）、主题与三端响应式适配、自动化单元测试扩展与正式文档归档。

### 3.3 范围外

- 买家端下单兑换与支付配置变更（分别由 `REQ-2026-037`、`REQ-2026-038`、`REQ-2026-039` 承载）。
- 商品管理数据库表结构调整或历史数据回填迁移。

## 4. 业务流程

### 4.1 流程说明

- **前置条件**：操作员已登录 Saber 管理端并拥有对应租户下的 `commerce:catalog:view` 等商城目录权限；后端已部署对应版本的 `commerce` 与 `gateway` 服务。
- **触发入口**：左侧主菜单「商城 → 商品管理」（`/commerce/catalog`）；共享补卡密能力同时复用于「商城 → 卡密库存」（`/commerce/inventory`）。
- **最终结果**：列表实时反映履约健康度与状态计数，高并发修改受 `lock_version` 乐观锁保护，所有写操作结束后自动同步主列表、展开行明细（如有）及页头状态计数。

1. 操作员进入 `/commerce/catalog`，系统加载类目树与商品分页列表（含 `status_counts` 与逐行 `health_level`）。
2. 操作员通过状态分栏（`全部`/`出售中`/`草稿箱`/`已下架`/`待处理预警`）、防抖关键词、交付胶囊、类目树或排序定位目标商品。
3. 根据运营意图执行：**原地快改**（改积分价、切换上架/下架或展开行启停 SKU）、**就地补卡密**（共享 `CardImportDialog` 预览校验并幂等入库）、**统一工作台编辑/复制**（`ProductEditorDrawer` 单/多规格编辑并提交）或**批量运营**（勾选 1~50 条执行批量改态/改类目/删除）。
4. 系统校验权限、参数、并发版本与履约绑定前置条件，执行数据库事务并刷新列表、计数与就绪状态。

### 4.2 业务流程图

~~~mermaid
flowchart TD
    A([进入 /commerce/catalog]) --> B[加载类目树与商品列表 + status_counts/health_level]
    B --> C{选择运营操作}
    C -->|筛选 / 切换分栏 / 切卡片视图| D[组装白名单查询条件并防抖刷新列表]
    D --> B
    C -->|原地改价 / 快捷上下架 / SKU 启停| E[校验前置就绪度与 lock_version]
    E -->|48205 版本冲突| F[保留编辑态并提示加载最新权威版本]
    E -->|成功| G[刷新主表、展开行与状态计数]
    C -->|点击补卡密| H[打开共享 CardImportDialog 锁定商品/规格]
    H --> I[预览校验生成 digest 并按 request_id 幂等入库]
    I -->|成功| G
    I -->|uncertain 超时态| J[提示不确定态并支持原 request_id 续传恢复]
    C -->|新建 / 编辑 / 复制| K[打开统一 ProductEditorDrawer]
    K --> L[配置基础信息、单/多规格 SKU 1~100、履约绑定并实时预览]
    L --> M[调用 SaveProductOneStop 事务保存]
    M -->|48205 / 48216 / 校验失败| N[保留草稿与 removed_skus 提示原因]
    M -->|成功| G
    C -->|多选批量操作 <=50| O[确认后执行 Batch* 逐条事务]
    O -->|全部成功| G
    O -->|部分失败| P[展示失败明细 Alert 并自动重选最新版本的失败行]
~~~

### 4.3 异常与替代流程

| 编号 | 触发条件 | 系统行为 | 用户提示 | 数据是否改变 |
| --- | --- | --- | --- | :---: |
| EX-001 | 原地改价、SKU 启停或工作台保存触发 `48205` CAS 版本冲突 | 拦截盲覆写；保留当前输入框/工作台草稿，高亮冲突并引导一键重新加载最新详情与 `lock_version` | 提示版本已变更，提供「加载最新」操作 | 否 |
| EX-002 | 工作台移除既有 SKU 或批量删除遇到 `48216`（已上架或已被订单/卡密引用） | 事务回滚，保留被移除记录与草稿状态，引导改为停用规格或先下架 | 提示存在业务引用或已上架禁止删除 | 否 |
| EX-003 | 批量操作选中超过 `50` 条或列表存在重复项 | 前端直接拦截批量动作并阻断请求；后端校验 `[1, 50]` 且拒绝重复 ID | 提示单次最多处理 50 件商品 | 否 |
| EX-004 | 批量操作发生局部失败（如部分未绑定权益/附件、部分版本冲突或已上架禁删） | 成功项独立事务提交生效；列表刷新后在顶部展示结构化失败明细 `<el-alert>`，并自动重选已刷新 `lock_version` 的失败行以便重试 | 提示「成功 X 项，失败 Y 项」及逐项原因 | 仅成功项改变 |
| EX-005 | 快捷补卡密遇到网络超时或状态未确认（`uncertain`） | 保留原 `request_id` 与锁定的批次草稿，在列表顶部展示可恢复横幅；非幂等 `400/403/48203/48213` 拒绝则清理旧预览允许重选 | 提示导入状态待确认，提供「恢复继续」入口 | 视服务端实际结果 |

## 5. 功能需求与验收标准

### 5.1 REQ-001 契约扩展与大整数安全

#### 5.1.1 需求说明

- 关联用户故事：`US-001`、`US-004`、`US-005`（Must）
- 触发入口：Proto/HTTP 契约、`gateway` 网关 DTO 与 `Saber` API 层。
- 处理规则：
  1. `commerce.proto`、`http-contract.json` 与 `api/openapi/openapi.yaml` 保持 100% 一致，所有 64 位整数（`id`、`lock_version`、`points_price`、`available_stock_total`、`available_stock`、`sale_revision`、`category_id`、`attach_id`、`entitlement_version_id`、`product_asset_id`）均使用 `string` 传输，前端使用 `BigInt` 运算与格式化以防 JS `Number` 精度丢失。
  2. 写请求严格不接受服务端归属字段（如 `tenant_id`、`create_user`）。
  3. 网关对非幂等 POST 写路由禁用自动重试（`rpc.WithoutRetry()`），并安全透传业务错误码 `48201`–`48221`。

#### 5.1.2 验收标准

- `AC-01`：Given 同步生成 Proto 桩代码并更新 OpenAPI 规范，When 执行 `check-proto.ps1`、`go test -v ./api/...`、`OpenAPI` 路由覆盖测试及前端强类型检查，Then 契约 100% 对齐且无任何隐式截断或 `any` 类型。

### 5.2 REQ-002 列表履约健康度聚合、状态计数分栏与即时筛选

#### 5.2.1 需求说明

- 关联用户故事：`US-001`（Must）
- 触发入口：`/commerce/catalog` 页头、状态 Tabs、筛选栏及后端 `ListProducts`。
- 处理规则：
  1. 共享低库存阈值常量 `DefaultLowStockThreshold = 5`。`health_level` 分为 `ERROR`（无启用规格，或 `CARD` 全部启用规格总可用库存为 `0`）、`WARNING`（非 `ERROR` 下存在缺货/低库存 `CARD` 启用规格、或未绑/服务商禁售 `SERVICE` 启用规格、或未绑附件 `FILE` 启用规格）与 `OK`（其余启用规格全部就绪）。
  2. `status_counts`（`all`/`published`/`draft`/`unpublished`/`alert`/`total_skus`）受 `category_id`/`include_descendants`/`keyword`/`delivery_type`/DataScope 约束，但忽略 `status` 与 `alert_only`；`alert_only=true` 与 `status_counts.alert` 及 `health_level IN ('WARNING', 'ERROR')` 严格同源。
  3. `keyword` 使用 `EXISTS` 子查询同步检索商品及未删除 SKU 的名称/编码，避免分页重复行；支持 `""`/`"sort_asc"`、`"price_asc"`、`"price_desc"`、`"stock_asc"` 4 种 `sort_by`（非法值返回 `InvalidArgument`）。
  4. 买家端 `/blade-commerce/shop/products` 禁用 `alert_only`/`sort_by` 并省略管理端健康度聚合字段。
  5. 前端合并筛选栏为单行即时筛选（300ms 防抖搜索 + Enter 立即检索 + Clear 去重、交付胶囊、4 模排序、列表/卡片双视图），左侧类目树仅保留单一折叠按钮并在 `< 1024px` 自动切换下拉选择器。

#### 5.2.2 验收标准

- `AC-02`：Given 不同库存/绑定/发布状态的商品集合，When 查询管理端列表、切换 5 个状态分栏、按 SKU 编码防抖搜索、切换 4 种排序并比对买家端响应，Then `status_counts.alert`、预警列表条数与单行 `health_level` 完全一致，翻页无重复行，300ms 防抖与 `@clear` 均仅发 1 次有效请求，买家端响应零泄露管理端字段。

### 5.3 REQ-003 单/多规格统一商品编辑工作台与复制

#### 5.3.1 需求说明

- 关联用户故事：`US-004`（Must）
- 触发入口：主表点击商品名或「编辑」、页头「新增商品」、展开行「+ 新增规格」/「编辑规格」/「绑定文件」及行操作「复制为草稿」。
- 处理规则：
  1. 彻底退役多规格降级老旧 `FormDialog` 与孤立 `SkuDrawerContent`，所有编辑/新建入口统一打开 `ProductEditorDrawer`。
  2. 支持「启用多规格」开关：`1` 条 SKU 开启时自动追加第 `2` 条（`SERVICE` 自动继承主规格 `provider_code` 并加载版本）；`> 1` 条 SKU 时阻断关闭并提示先删减至 `1` 条；单商品上限 `100` 条 SKU。
  3. `SaveProductOneStop` 保持 `len(skus)==0 && len(removed_skus)==0` 单规格向后兼容；多规格模式支持在一个事务内原子完成商品与 `1~100` 条 SKU 新增/更新/绑定/首批卡密/`removed_skus` 逻辑删除（已引用返回 `48216` 回滚），事务外完成外部依赖校验，事务内按商品 → SKU(`id ASC`) 顺序加锁并校验 `lock_version`。
  4. 细粒度权限叠加：基础 `commerce:catalog:edit`；含 `initial_cards` 检 `commerce:inventory:import`；含 `attach_id` 检 `commerce:catalog:file`；含 `removed_skus` 检 `commerce:catalog:delete`；`publish=true` 或编辑非草稿商品变更状态检 `commerce:catalog:publish`。
  5. 右侧 `ProductBuyerPreview` 支持多规格胶囊实时切换三态买家视图（卡片/详情弹框/使用指引）与 `evaluateWorkbenchReadiness` 上架就绪度自检；`DuplicateProduct` 复制全部有效 SKU（含非卡密绑定）为新草稿且不复制卡密库存。

#### 5.3.2 验收标准

- `AC-03`：Given 单规格或多规格商品（含 `CARD`/`SERVICE`/`FILE`），When 在统一工作台切换多规格、增删 SKU、上传封面、配置卖点/须知/绑定、切换右侧预览并提交保存/上架或执行复制，Then 全程在单一抽屉完成且与后端事务/权限/CAS 保护完全一致，`BigInt` 库存预览无精度丢失。

### 5.4 REQ-004 批量安全运营操作

#### 5.4.1 需求说明

- 关联用户故事：`US-005`（Must）
- 触发入口：主表或卡片视图多选后顶部上下文批量浮条（「批量上架」「批量下架」「移动类目」「批量删除」「清空已选」）。
- 处理规则：
  1. 仅允许单批 `1~50` 条无重复 ID，每项携带 `id` 与 `lock_version`；操作执行期间锁定多选复选框、搜索、重载与翻页（`batchBusy`）并清理待触发关键词定时器。
  2. 服务端对每条记录开启独立事务校验 DataScope、CAS 版本及业务规则（上架校验类目与绑定、迁移目标类目须启用、删除禁止 `status==2` 或存在历史引用）。
  3. 局部失败时展示 `<el-alert>` 失败明细，并在列表刷新后仅自动重选（携带最新 `lock_version`）失败条目以便一键重试；操作造成末页空集时自动回退前一有效页。

#### 5.4.2 验收标准

- `AC-04`：Given 勾选 `1~50` 条含混合合法与冲突/受限的商品，When 分别执行批量上下架、改类目与删除，Then 合法项独立成功、冲突/已上架项精准报出失败原因并被重选、超过 50 条或取消确认时零请求发出。

### 5.5 REQ-005 高频原地交互与共享就地补卡密闭环

#### 5.5.1 需求说明

- 关联用户故事：`US-002`、`US-003`（Must）
- 触发入口：主表健康度/价格/状态开关/行操作、展开行 SKU 迷你工作台、`CardImportDialog`。
- 处理规则：
  1. 单规格主表与展开行 SKU 支持 `ProductInlinePrice` 原地改价（正整数校验、`Enter` 保存、`Esc` 取消、未修改自动收起、`48205` 保留输入并可点击加载最新）。
  2. 主表快捷上下架开关上架前拦截未就绪商品、下架前二次确认；展开行支持查看绑定的私有文件名（`product_asset_name`）、SKU 即时启停及冲突恢复；`RowActions` 按频率排序显露高频入口（`CARD`+导入权限显露「补卡密」，多规格非 `CARD` 显露「规格 (N)」，已上架禁删）。
  3. 抽离共享 `CardImportDialog`（支持 `openGlobal` 供 `/commerce/inventory` 与 `openForProduct` 供商品行/展开行锁定导入），完整保留预览校验、`preview_digest`、幂等 `request_id` 与 `uncertain` 超时恢复；导入成功后原地刷新主表库存、展开行及 `statusCounts.alert`。

#### 5.5.2 验收标准

- `AC-05`：Given 列表中各类单/多规格商品，When 执行主表/展开行行内改价、快捷上下架、SKU 启停以及点击「补卡密」完成入库，Then 所有操作无需跳转页面即可闭环，库存与预警计数实时更新且 `inventory.vue` 无退化。

### 5.6 REQ-006 全仓质量门禁、主题响应式与文档归档

#### 5.6.1 需求说明

- 关联用户故事：`US-001`~`US-005`（Must）
- 处理规则：严格使用 `--saber-*`/`--el-*` 语义变量适配浅色、深色、自定义主色与 `1440px`/`1024px`/`375px` 三视口断点；扩充 `scripts/commerce-admin.test.mjs`；全量通过前后端检查并完成 `REQ-2026-040` 文档链登记。

#### 5.6.2 验收标准

- `AC-06`：Given 全部改造完成，When 运行 `go-blade`（`check-proto.ps1`、`check.ps1`、`api` 与集成回归）与 `Saber`（`type-check`、`style-audit`、`i18n-audit`、`test:i18n`、`commerce-admin.test.mjs`、`build`、Prettier、零 Avue 扫描）并核对三主题三视口及 `REQ-2026-040` 文档链，Then 自动化门禁 100% 通过且文档链接双向完整。

## 6. 业务规则与状态

### 6.1 业务规则

| 规则编号 | 规则 | 适用范围 | 违反时行为 |
| --- | --- | --- | --- |
| BR-001 | 低库存阈值 `DefaultLowStockThreshold = 5` 为前后端唯一共享常量，`alert_only` 与 `status_counts.alert`、`health_level` 三端一致 | 管理端列表筛选与健康度徽章 | 阻塞上架或计入待处理预警 |
| BR-002 | 统一工作台禁止同时混传 `skus[]` 与顶层单规格定价/绑定/卡密字段，单商品 SKU 数量限制 `1~100` | `SaveProductOneStop` | 返回校验错误并拒绝保存 |
| BR-003 | 商品编码与类型（`delivery_type`）创建后不可变；已上架商品或存在订单/卡密引用的商品/SKU 禁止删除 | 商品/SKU 编辑与批量删除 | 返回 `48216` 或参数错误，引导停用/先下架 |
| BR-004 | 批量接口单次限 `[1, 50]` 条无重复 ID，逐条校验 DataScope 与 `lock_version` CAS | `BatchSetProductStatus` / `MoveCategory` / `Delete` | 整批拦截超限，或逐条记录失败明细不影响合法项 |
| BR-005 | 所有金额/积分/库存/ID 大整数前后端以 `string` 通信并在前端使用 `BigInt` 运算与千分位格式化 | 全量契约与买家预览 | 禁止 `Number()` 截断大于 `2^53-1` 的库存或价格 |

### 6.2 状态与迁移

| 状态 | 含义 | 允许操作 | 可迁移到 |
| --- | --- | --- | --- |
| `1`（草稿） | 未公开上架的商品，允许持续完善或删除（无引用） | 编辑、复制、删除、批量改类目、就绪后上架 | `2`（出售中） |
| `2`（出售中） | 已在买家端公开展示并可兑换 | 原地改价、补卡密、停用非末位启用规格、编辑保存（须保持就绪）、下架；**禁止删除** | `3`（已下架） |
| `3`（已下架） | 已暂停前台展示，保留历史订单关联 | 编辑、复制、重新上架、无历史引用时删除 | `2`（出售中） |

## 7. 认证与访问边界

### 7.1 资源归属

| 资源 | 归属类型 | 归属字段 | 字段来源 | 说明 |
| --- | --- | --- | --- | --- |
| 商品、规格、类目、卡密批次与服务/附件绑定 | 租户级 | `tenant_id` | 服务端 JWT / 网关上下文（`Blade-Tenant-Id`） | 写请求由服务端强制填充并校验归属，客户端禁止覆盖；列表与批量操作受 `DataScope` 与 `TenantPlugin` 约束 |

### 7.2 当前访问规则与权限矩阵

- 所有管理端路由均须已登录有效会话且通过网关鉴权。

| 权限码 | 对应能力与前端可见性控制 | 后端强制校验点 |
| --- | --- | --- |
| `commerce:catalog:view` | 访问 `/commerce/catalog`、查看商品/类目列表、KPI、健康度、展开行及买家预览 | `ListProducts`、`GetProduct`、`ListCategories` |
| `commerce:catalog:edit` | 新建/编辑工作台、原地改价、SKU 启停、复制草稿、批量移动类目 | `SaveProductOneStop`、`SaveSKU`、`DuplicateProduct`、`BatchMoveProductCategory` |
| `commerce:catalog:publish` | 主表快捷上下架开关、工作台「保存并上架」、批量上下架（无权时编辑已上架商品自动只读） | `SetProductStatus`、`SaveProductOneStop(publish=true/非草稿)`、`BatchSetProductStatus` |
| `commerce:catalog:delete` | 单条删除、工作台移除既有 SKU（`removed_skus`）、批量删除非上架无引用商品 | `DeleteProduct`、`SaveProductOneStop(removed_skus)`、`BatchDeleteProducts` |
| `commerce:catalog:file` | 在工作台上传或绑定 `FILE` 私有附件（`attach_id`）；无权时保留只读文件名回显且保存不透传 `attach_id` | `SaveProductOneStop(skus[].attach_id)`、`SaveSKU` |
| `commerce:inventory:import` | 商品行/展开行「补卡密」入口、工作台 `CARD` 首批卡密文本录入 | `PreviewCards`、`ImportCards`、`SaveProductOneStop(skus[].initial_cards)` |

### 7.3 后续权限影响

- 本次零新增 RBAC 权限码，完全沿用既有商城权限体系；后续若扩展其他交付类型，沿用同类细粒度叠加校验模式即可。

## 8. 页面与交互要求

### 8.1 页面与操作

| 页面/入口 | 用户目标 | 主要操作 | 可见角色 | 原型参考 |
| --- | --- | --- | --- | --- |
| `/commerce/catalog`（`catalog.vue` + `product.vue`） | 全目录巡检、筛选、原地快改与批量运营 | KPI 预警跳板、状态 Tabs、单行筛选、双视图切换、批量浮条、行内改价、快捷开关、展开行 SKU 操作、行内补卡密 | 具备 `commerce:catalog:view` 的运营角色 | `product-management-redesign.html` |
| 统一商品编辑工作台（`product-editor-drawer.vue`） | 单/多规格一站式配置与实时预览 | 单/多规格开关、1~100 SKU 编辑、封面与卖点/指南/须知配置、右侧多规格切换预览与就绪度自检 | 具备 `commerce:catalog:view`/`edit` 的角色 | 同上 |
| 共享卡密补货弹窗（`card-import-dialog.vue`） | 免跳转锁定补卡密及 `/commerce/inventory` 全局导入 | 手动多行/CSV 上传、预览掩码验证、幂等确认入库、`uncertain` 断点恢复 | 具备 `commerce:inventory:import` 的仓管/运营 | 同上 |

### 8.2 页面状态

| 状态 | 展示与行为 |
| --- | --- |
| 加载中 | 列表/卡片/展开行/抽屉显示加载指示，行操作与提交按钮按范围加锁防止并发重入 |
| 空数据 | 区分「全库空」与「筛选条件无匹配」，筛选空态直接提供「清空全部筛选」快捷按钮 |
| 请求失败 | 保留当前筛选或用户输入；展开行与工作台加载失败提供独立「重试」入口；批量网络失败保留多选状态以便重试 |
| 并发冲突 / 局部失败 | 行内改价与工作台展示内联版本冲突提示与「加载最新」按钮；批量部分失败展示结构化失败明细 `<el-alert>` 并重选失败项 |
| 批量执行中（`batchBusy`） | 锁定顶部新增/刷新、分页器、复选框、状态 Tabs、筛选与行内按钮，清理待触发关键词定时器 |
| 提交成功 | 关闭弹层或收起行内输入框，提示成功反馈并同步刷新列表、已展开行及页头 KPI 计数（末页空集自动回退前一页） |

## 9. 质量要求与影响

### 9.1 非功能要求

| 类别 | 要求 | 验证标准 |
| --- | --- | --- |
| 性能 | 管理端列表健康度聚合与 SKU 关键词搜索单次查询完成，零 N+1 | 后端聚合 SQL 单测与 PG18 集成测试验证 |
| 主题与视觉 | 所有样式仅引用 `--saber-*`/`--el-*` 语义变量，支持浅色、深色与自定义主色，零 `!important` 或内部覆写 | `pnpm run style-audit` 零新增 error |
| 响应式 | 兼容 `1440px`、`1024px`、`375px` 三档视口：移动端隐藏左侧类目树改用下拉、双栏编辑抽屉自动转为单列且 footer 固定可见 | 源码断点审计 + 手工三视口巡检 |
| 安全与精度 | 零显式 `any`、零 `avue` 活动引用、大整数全链路 `string`/`BigInt`、脱敏预览卡密不回显原文 | `type-check`、`commerce-admin.test.mjs` 与 Avue 扫描通过 |

### 9.2 数据与接口影响

| 影响项 | 是否涉及 | 需求层说明 | 关联设计 |
| --- | :---: | --- | --- |
| 新增/修改数据实体 | 否 | **不涉及**数据库表结构或 SQL 迁移，复用既有 `blade_commerce_*` 表 | 不涉及 |
| 新增/修改 API | 是 | 扩展 `Product` 列表/详情/一站式保存/复制契约，新增 3 个批量接口 | [详细设计 §5–§6](../design/DESIGN-REQ-2026-040-commerce-catalog-ux-v2.md) |
| 历史数据处理 | 否 | 既有单规格请求与存量商品数据完全向后兼容 | 不涉及 |
| 配置或部署变化 | 否 | 无新增环境变量或中间件依赖 | [详细设计 §8](../design/DESIGN-REQ-2026-040-commerce-catalog-ux-v2.md) |
| 外部依赖 | 否 | 沿用既有 `fulfillment`、`resource` 内部服务契约 | [详细设计 §3.3](../design/DESIGN-REQ-2026-040-commerce-catalog-ux-v2.md) |

### 9.3 依赖、风险与开放问题

| 编号 | 类型 | 内容 | 负责人 | 截止日期 | 状态/结论 |
| --- | --- | --- | --- | --- | --- |
| ITEM-001 | 风险 | 真实部署环境中多角色权限组合与三主题/三视口像素渲染需手工环境最终确认 | 测试执行人 | 上线前 | 开放（已编写 `TEST-REQ-2026-040` 待手工执行） |

## 10. 评审与变更

### 10.1 需求评审清单

- [x] 摘要、目标、非目标和范围已明确（含零 SQL 迁移与零新增权限码边界）。
- [x] 用户故事与 `AC-01`~`AC-06` 覆盖全链路且可测试。
- [x] 业务流程图与 `EX-001`~`EX-005` 异常分支完整一致。
- [x] 业务规则、状态迁移与权限矩阵不存在冲突。
- [x] 数据影响已明确标记为「不涉及」数据库设计，API 影响已交由详细设计承接。

### 10.2 评审结论

| 评审领域 | 结论 | 评审人 | 日期 | 条件/备注 |
| --- | --- | --- | --- | --- |
| 产品范围 | 通过 | Antigravity | 2026-12-03 | 开发与自动化门禁已完成，当前状态「开发中」待目标环境人工验收 |
| 技术可行性 | 通过 | Antigravity | 2026-12-03 | `go-blade` 与 `Saber` 均已完成实现并验证通过 |
| 测试可验收性 | 通过 | Antigravity | 2026-12-03 | `TEST-REQ-2026-040` 已建立 `AC-01`~`AC-06` 完整映射 |

### 10.3 变更记录

| 日期 | 版本 | 变更内容 | 原因 | 影响范围 | 修改人 |
| --- | --- | --- | --- | --- | --- |
| 2026-12-03 | 0.1 | 初稿：完成 `BE-01`~`BE-05` 与 `FE-01`~`FE-06` 需求基线归档（按需求索引顺延登记为 `REQ-2026-040`） | Catalog UX v2 全量交付收口 | Commerce、Gateway、Saber | Antigravity |
