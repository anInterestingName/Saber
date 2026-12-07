# 商城规格独立配图、4:3 大图货架与全页商品编辑工作台重构需求文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 需求名称 | 商城规格独立配图、4:3 大图货架与全页商品编辑工作台重构 |
| 需求编号 | `REQ-2026-049` |
| 文档版本 | `0.2` |
| 所属模块 | Commerce、Gateway、Saber |
| 目标版本/迭代 | 单期全链路交付（`BE-01`~`BE-06` 与 `FE-01`~`FE-07` 全量开发、双仓自动化门禁与 PG 18 实库集成通过，待目标环境人工验收） |
| 文档状态 | 开发中 |
| 产品负责人 | 待指定 |
| 技术负责人 | Antigravity |
| 创建日期 | `2026-12-07` |
| 最后更新日期 | `2026-12-07` |
| 关联事项 | [需求索引](../requirements-index.md) · [数据库设计](../database/DB-REQ-2026-049-commerce-sku-cover-and-storefront-ux.md) · [详细设计](../design/DESIGN-REQ-2026-049-commerce-sku-cover-and-storefront-ux.md) · [测试文档](../test/TEST-REQ-2026-049-commerce-sku-cover-and-storefront-ux.md) |

---

## 2. 摘要与目标

### 2.1 摘要

当前商城仅支持在商品（SPU）维度设置一张小型 `48×48` 方图封面：同商品下多个规格（如不同面额/时长/区服套餐）被迫共用同一张图；买家端货架与选购弹窗中的商品图过小（接近头像比例），视觉辨识度不足；管理端商品编辑挤在侧滑抽屉内，在维护多规格配图与差异化配置时纵向空间局促且易压迫说明文字。本次需求落地 **规格独立配图（未设则沿用商品主图）**、**订单成交封面快照固化**、**`4:3` 统一主图与无图语义渐变兜底**、**租户级货架展示模式切换（默认 `flat` 按规格平铺兼容老习惯，可选 `grouped` 按商品聚合）**、**买家选购弹窗方案 A（上选购、下通栏详情）** 以及 **全页双栏商品编辑工作台**。

### 2.2 需求目标

1. **支持规格级独立配图并平滑继承商品主图**：运营可为任意规格（SKU）上传专属 `4:3` 封面图，未上传时自动继承所属商品（SPU）主图；支持随时清除专属图恢复继承，且列表行内快捷调价、启停规格等操作不得误清空规格已有配图。
2. **冻结订单成交封面快照**：余额兑换与在线直付/混合支付成单时，将当前实际生效的封面（SKU 专属优先，否则 SPU 主图）冻结写入订单项，保障订单列表与订单详情永久忠实还原下单时刻的商品/规格视觉快照。
3. **重塑 4:3 大图买家货架并兼容原有平铺习惯**：统一前后台商品封面比例为 `4:3`，无图商品按品类（`CARD`/`SERVICE`/`FILE`）呈现精致语义渐变占位；同时在商城设置中心开放租户级「货架展示模式」（`flat` 按规格平铺 vs `grouped` 按商品聚合），**缺省保持 `'flat'` 以兼容现有运营和买家习惯**。
4. **解决选购弹窗文案挤压并释放后台编辑空间**：买家选购弹窗采用「方案 A：上部左 `4:3` 规格联动主图 + 右规格选择与结账，下部全宽通栏详细说明/指引/须知页签」；商家后台将商品编辑抽屉升级为 URL Query 驱动的全页双栏工作台（左 68% 表单与横向 SKU 配图矩阵，右 32% `4:3` 实时买家预览与上架校验），无需新增菜单权限记录。

### 2.3 非目标

- **不实现多图轮播画廊或富文本相册**：每个商品（SPU）与每个规格（SKU）仍各自最多绑定 `1` 张封面图，不做多图相册与拖拽排序。
- **不内置前端图片裁剪编辑器**：继续复用现有封面上传链路与 PNG/JPEG/WebP 安全校验，前端通过 `4:3` 容器展示与实时预览辅助构图。
- **不支持单商品级或单买家级货架视图切换**：货架展示模式（`flat`/`grouped`）为租户级统一策略，由商城设置统一配置。
- **不新增 `blade_menu` 动态路由或菜单权限种子**：全页商品编辑工作台通过 `/commerce/catalog?view=editor&id=...` 状态切换，复用既有 `commerce:catalog:view` / `:edit` / `:publish` 权限。
- **不回填存量历史订单封面**：历史已成交订单的封面快照保持为空并由前端兜底展示，避免在未保留历史主图版本的前提下产生错误回填。

---

## 3. 用户故事与范围

### 3.1 用户故事

| 故事编号 | 优先级 | 用户故事 | 典型场景 | 依赖 |
| --- | --- | --- | --- | --- |
| `US-001` | Must | 作为商品运营，我希望能在全页双栏工作台里编辑商品资料，并在横向规格表中为每个规格单独上传或恢复沿用 `4:3` 封面图，同时在右侧实时预览买家卡片。 | 运营点击「新增商品」或「编辑」，页面切入全页工作台：左侧修改商品主图与规格 B 专属封面，右侧预览卡片立即随选中规格切换，点击保存并上架生效。 | 无 |
| `US-002` | Must | 作为商城运营，我希望能在商城设置中选择买家货架是「按规格平铺（默认）」还是「按商品聚合」，并在保存前看到两种效果对照，以便按业务诉求决定货架陈列形态。 | 运营打开 `/commerce/settings?section=general-shelf`，在默认保持「按规格平铺」基础上可切至「按商品聚合」，确认后保存生效。 | 无 |
| `US-003` | Must | 作为商城买家，我希望在货架卡片和选购弹窗看到清晰的大比例 `4:3` 商品/规格配图，在切换规格时主图跟着切换，且长篇商品说明与兑换须知不被窄栏挤压。 | 买家在聚合模式下看到产品底部的多个 `4:3` 规格小图悬停/点击切换预览；打开选购弹窗后上部选规格结算，下部全宽页签流畅阅读使用指引。 | `US-001`, `US-002` |
| `US-004` | Must | 作为商城买家或售后客服，我希望在我的订单及后台订单详情中看到下单当时冻结的商品/规格封面图，即使后续商家更换了该商品主图也不会错乱。 | 买家完成购买后，商品运营修改了原 SKU 封面；买家打开「我的订单」抽屉仍能看到下单时刻的封面图。 | `US-001` |
| `US-005` | Should | 作为商品管理员，我希望在商品卡片视图、规格展开子表及行内快速调价后，规格独立配图始终完整保留并清晰可见。 | 运营在商品列表中直接行内修改某规格价格或停用/启用，该规格独立封面不会丢失。 | `US-001` |

### 3.2 范围内

1. **后端数据库与契约扩展**：
   - `blade_commerce_sku` 新增可空 `cover_attach_id`；`blade_commerce_order_item` 新增可空 `cover_attach_id`；`blade_commerce_shop_policy` 新增非空 `shelf_display_mode`（默认 `'flat'`）。
   - 扩展 `commerce.proto`（`SKU`、`SaveSKURequest`、`OneStopSKUInput`、`ShopPolicy`、`Order`、`OrderItem`），新增 `SaveShopShelfDisplayPolicy`（`POST /blade-commerce/settings/shelf-display`），扩展 `GetShopCover` 访问权限以支持订单详情读取封面快照。
2. **后端领域逻辑**：
   - 统一计算规格有效封面（`sku.CoverAttachID` 优先，否则回退 `product.CoverAttachID`），在事务外批量去重校验封面附件归属；复制草稿同步复制 SKU 封面。
   - 余额兑换与在线直付/混合支付两条下单链路均写入订单项封面快照，并在订单列表与详情中返回 `cover_url`。
   - 新增与「兑换须知」「库存展示」正交的货架展示模式读写与 `lock_version` CAS 并发控制。
3. **Saber 前端全链路重构**：
   - 新增统一 `4:3` 封面媒体展示模式与三品类（`CARD`/`SERVICE`/`FILE`）语义渐变兜底，全部采用 CSS 变量 Token 满足 `style-audit`。
   - 将 `product-editor-drawer` 升级为 `/commerce/catalog` 内全页双栏工作台（URL Query 驱动），重做横向紧凑 SKU 配图矩阵，加固列表行内编辑防丢失逻辑，升级管理端卡片网格与展开子表。
   - `/commerce/settings` 新增「货架展示」子面板（`general-shelf`），支持三面板 `lock_version` 静默同步。
   - `/commerce/shop` 货架与 `shop-redemption-modal.vue` 落地 `4:3` 大图货架、双模式切换（默认 `flat`，可选 `grouped`）及方案 A 选购弹窗；`order-detail-drawer.vue` 与 `orders-list.vue`（按需）展示成交封面快照。
   - 同步更新 `zh-cn` 与 `en` 商城语言包、扩展自动化测试并全量通过工程门禁。

### 3.3 范围外

| 事项 | 原因 | 后续安排 |
| --- | --- | --- |
| 商品多图轮播 / SKU 附图相册 | 超出单封面业务模型与现有 `cover_attach_id` 协议 | 若需电商详情相册可后续单独规划图集实体 |
| 浏览器端图片裁剪 / 压缩工具 | 增加前端包体与交互复杂度，现有上传限幅已满足 | 如高频反映比例失真再评估接入轻裁剪 |
| 按商品粒度覆盖货架展示方式 | 货架卡片栅格需全站视觉统一，混排会破坏对齐 | 保持租户级统一策略 |
| 历史存量订单封面补刷脚本 | 历史主图可能已多次替换，回填无法保证真实还原 | 仅对新成交订单固化，存量无封面优雅兜底 |

### 3.4 工单规划索引

详细技术拆分与验收见 [详细设计](../design/DESIGN-REQ-2026-049-commerce-sku-cover-and-storefront-ux.md)：
- **后端工单（6 个，`go-blade`）**：`BE-01`（000029 迁移与模型/Store）、`BE-02`（Proto 契约、权限与代码生成）、`BE-03`（SKU 配图校验继承与货架策略正交 CAS）、`BE-04`（双链路订单封面快照与列表/详情投影）、`BE-05`（Gateway VO/路由与单测）、`BE-06`（PG 18 集成验证与全仓门禁）。
- **前端工单（7 个，`Saber`）**：`FE-01`（API 类型、展示纯函数与封面 Token）、`FE-02`（`4:3` 媒体封面组件与渐变兜底）、`FE-03`（商城设置「货架展示」与版本同步）、`FE-04`（全页双栏工作台与紧凑 SKU 配图矩阵）、`FE-05`（买家 `4:3` 大图货架双模式适配）、`FE-06`（选购弹窗方案 A、买家预览与订单封面）、`FE-07`（中英双语、回归单测与工程门禁）。

---

## 4. 业务流程

### 4.1 流程说明

#### 流程 A：运营在全页工作台维护商品与 SKU 独立配图

- **前置条件**：运营已登录并持有 `commerce:catalog:edit`。
- **触发入口**：访问 `/commerce/catalog`，点击「新增商品」或商品行/卡片「编辑」，路由进入 `/commerce/catalog?view=editor&id=...`（新增为 `?view=create`）。
- **最终结果**：商品主图及各 SKU 专属配图（或清除恢复沿用）原子保存，右侧买家预览同步可见，点击「返回商品列表」返回原列表与筛选页。

1. 进入工作台时，编辑态加载商品详情、全量规格（含 `cover_attach_id` / `cover_url` / `effective_cover_url`）与当前租户货架/库存策略；若带未保存改动点击返回、切换菜单或关闭页签，弹出离开确认。
2. 运营在左侧上传或更换「商品默认主图（4:3）」，并在「规格与独立配图」横向表格为某几个规格点击 `4:3` 缩略图上传专属封面（或点清除恢复「沿用商品主图」）；复杂参数（卡密格式、外链模板、独立须知/指引、批量卡密）在对应规格行下方按需展开高级面板编辑。
3. 右侧吸顶预览区按当前选中的预览规格实时呈现买家卡片 `4:3` 大图、规格配图来源标记（「规格专属封面」/「沿用商品主图」）与弹窗方案 A 预览入口。
4. 提交时，前端调用一站式保存接口，后端在事务外对商品与各 SKU 涉及的全部非空封面 ID 去重校验合法性与租户归属后事务落库。

#### 流程 B：运营配置租户货架展示模式

- **前置条件**：运营持有 `commerce:settings:view` / `commerce:settings:edit`。
- **触发入口**：访问 `/commerce/settings?section=general-shelf`。
- **最终结果**：租户 `shelf_display_mode`（`flat` 或 `grouped`）CAS 保存生效，并同步更新同面板兄弟模块 `lock_version`。

1. 设置页加载当前租户策略，未设置过的租户自动呈默认 `'flat'`（按规格平铺）。
2. 运营在「按规格平铺（兼容现有视图）」与「按商品聚合（4:3 卡片 + 规格缩略图切换）」之间切换，并在右侧预览舞台对照查看两种形态的 `4:3` 卡片表现。
3. 保存提交 `POST /blade-commerce/settings/shelf-display`，携带当前 `lock_version`；成功后推进版本号并静默同步「兑换须知」「库存展示」面板版本。

#### 流程 C：买家浏览 4:3 货架、方案 A 弹窗选购及订单快照固化

- **前置条件**：买家持有 `commerce:shop:view`（下单需 `commerce:shop:redeem`）。
- **触发入口**：访问 `/commerce/shop`。
- **最终结果**：货架按租户配置呈现 `flat` 或 `grouped` 视图；买家在方案 A 弹窗完整选规格、读长文并下单，成交订单永久锁定有效封面快照。

1. 买家进入货架时并发获取商品列表与买家策略（`shelf_display_mode`、`stock_display_mode`、`low_stock_threshold`、`effective_exchange_notice`）。
2. 若为 `flat`（默认）：每个上架启用规格展示为一张 `4:3` 大图卡片，优先展示规格专属图，未配置则展示商品主图；若为 `grouped`：每个上架商品聚合为一张 `4:3` 卡片，卡片底部排列最多 4 个活跃规格 `4:3` 微缩图（悬停/点击实时切换卡片主图与展示价，更多以 `+N` 收口）。
3. 点击卡片打开方案 A 选购弹窗（`lg` 宽对话框）：上部左侧呈现随规格联动切换的 `4:3` 主图与卖点标签，上部右侧呈现价格、带微缩图的规格选择胶囊、数量步进器与支付方式；下部横跨弹窗全宽，通过 `商品详情` / `使用指引` / `兑换须知` 页签展示长文内容。
4. 买家确认下单（余额兑换或在线直付/混合支付回调入账完成履约）时，后端冻结 `(sku.CoverAttachID ?? product.CoverAttachID)` 至 `blade_commerce_order_item.cover_attach_id`。后续买家或客服在订单列表及订单详情抽屉看到的均为该历史冻结封面。

### 4.2 业务流程图

~~~mermaid
flowchart TD
    S0(["运营/买家发起操作"]) --> B1{"操作场景"}

    B1 -- "商家编辑商品与规格配图" --> E1["进入 /commerce/catalog?view=editor"]
    E1 --> E2["上传商品 4:3 主图 / 单规格 4:3 封面<br/>右侧实时预览效果"]
    E2 --> E3["POST onestop-submit<br/>事务外去重校验所有非空封面归属"]
    E3 -- "封面越权或失效" --> E4["返回 400/404，保留表单输入"]
    E3 -- "合法" --> E5["原子落库 SPU+SKU cover_attach_id<br/>返回列表或留在编辑台"]

    B1 -- "运营配置货架模式" --> P1["进入 设置 -> 常规设置 -> 货架展示"]
    P1 --> P2["选择 flat 默认 / grouped 聚合<br/>POST /blade-commerce/settings/shelf-display"]
    P2 -- "版本冲突 48205" --> P3["提示刷新最新配置"]
    P2 -- "CAS 通过" --> P4["更新 shelf_display_mode 并递增 lock_version"]

    B1 -- "买家逛商城与下单" --> F1["/commerce/shop 加载商品与策略"]
    F1 --> F2{"shelf_display_mode?"}
    F2 -- "flat (默认兼容)" --> F3["按规格平铺 4:3 大图卡片<br/>展示 effective_cover_url"]
    F2 -- "grouped (商品聚合)" --> F4["按商品聚合 4:3 卡片<br/>底部 SKU 4:3 微缩图可切换主图与起价"]
    F3 & F4 --> M1["打开方案 A 选购弹窗<br/>上: 4:3 联动图+规格/结账 | 下: 通栏说明页签"]
    M1 --> O1["确认支付 (余额兑换 / 直付履约)"]
    O1 --> O2["事务固化 order_item.cover_attach_id 快照"]
    O2 --> O3["我的订单 / 订单详情展示历史封面"]
~~~

### 4.3 异常与替代流程

| 编号 | 触发条件 | 系统行为 | 用户/运营提示 | 数据是否改变 |
| --- | --- | --- | --- | :---: |
| `EX-001` | 规格未单独上传封面，或运营点击清除规格已有封面 | 数据库保存 `cover_attach_id = NULL`；服务端 `effective_cover_url` 自动回退商品主图 `cover_url` | 工作台规格行显示「沿用商品主图」，买家端平滑显示商品主图 | 是（仅清除操作时置空） |
| `EX-002` | 商品主图与规格封面均未上传 | `effective_cover_url` 为空；封面组件按品类展示 `4:3` 语义渐变 + 居中图标与辅助文字 | 视觉整洁不留破图 `<img>`，卡片网格与弹窗高度对齐不变形 | 否 |
| `EX-003` | 上传规格封面时传入跨租户、已删除或非合法图片附件 ID | `validateProductCover` 在事务外拒绝写入并拦截提交 | 提示封面资源无效或无权限，保留表单未保存草稿 | 否 |
| `EX-004` | 运营在全页工作台有未保存修改时点击「返回商品列表」、浏览器后退或切换顶部路由 | 触发工作台返回拦截弹窗与 `onBeforeRouteLeave` 路由守卫确认 | 提示「当前商品修改尚未保存，确认离开？」 | 否 |
| `EX-005` | 租户从未进入商城设置保存过货架模式 | `readShopPolicy` 与迁移默认值统一返回 `shelf_display_mode = 'flat'` | 买家货架严格保持原按规格平铺行为，零认知突变 | 否 |
| `EX-006` | 两名运营同时在设置页保存须知/库存展示/货架展示 | `lock_version` 行锁 CAS 检测冲突，旧请求返回 `48205` | 显示版本冲突警告并提供「重新加载最新配置」按钮 | 否 |
| `EX-007` | 商品仅在后台列表中执行行内改价或 SKU 启用/停用（`SaveSKU`） | 前端携带原 `sku.cover_attach_id` 提交，后端仅更新授权传递的字段 | 规格专属配图完整保留，不被误清空 | 是（仅改目标价/状态） |
| `EX-008` | 仅持有 `commerce:order:view` 或 `commerce:me:orders` 的用户查看历史订单封面 | `GetShopCover` 已放开订单读权限；对无封面的历史订单展示品类兜底缩略图 | 正常显示订单缩略图，不报 403 权限错误 | 否 |

---

## 5. 功能需求与验收标准

### 5.1 REQ-001 规格独立配图与商品主图兜底（含列表行内防丢失）

#### 5.1.1 需求说明

- 关联用户故事：`US-001`、`US-005`
- 优先级：Must
- 触发入口：全页商品工作台（`SaveProductOneStop`）、列表规格行内保存（`SaveSKU`）、复制商品（`DuplicateProduct`）
- 处理规则：
  1. `blade_commerce_sku` 支持独立 `cover_attach_id`（可空）。新增/编辑 SKU 时允许上传封面图或清空为继承态。
  2. 服务端计算规格最终展示地址 `effective_cover_url`：当 `sku.CoverAttachID` 非空时优先返回规格自有封面地址；否则回退所属商品 `product.CoverAttachID` 对应地址；同时返回规格自身 `cover_attach_id` 与 `cover_url`（空串表示未设独立封面）供后台准确识别「专属封面」与「沿用商品主图」。
  3. 无论通过一站式多规格接口 `SaveProductOneStop` 还是单规格保存 `SaveSKU`，所有涉及的非空 `cover_attach_id` 必须在数据库事务之外通过 `validateProductCover` 校验附件存在与租户归属（去重执行避免重复 RPC）。
  4. 复制商品为草稿（`DuplicateProduct`）时同步复制各源 SKU 的 `cover_attach_id`。
  5. 前端在商品列表进行行内调价、排序或启停切换时，`buildSkuSavePayload` 必须原样透传 `sku.cover_attach_id`。

#### 5.1.2 验收标准

- `AC-001`：Given 商品 A 主图为 C0，规格 S1 未设置封面、规格 S2 上传专属封面 C2，When 查询管理端或买家端商品详情，Then `S1.cover_url == ""` 且 `S1.effective_cover_url` 指向 C0；`S2.cover_url` 与 `S2.effective_cover_url` 均指向 C2。
- `AC-002`：Given 规格 S2 已有专属封面 C2，When 运营在后台列表直接行内修改 S2 价格或切换 S2 启停状态，Then 保存成功后 `S2.cover_attach_id` 仍为 C2，未被清空；When 在工作台点击清除 S2 封面再保存，Then `S2.cover_attach_id` 置空，买家端平滑回退展示 C0。
- `AC-003`：Given 提交的 SKU `cover_attach_id` 指向他租户附件或不存在 ID，When 调用 `SaveProductOneStop` 或 `SaveSKU`，Then 接口拒绝保存并返回参数/不存在错误，原数据保持不变。

### 5.2 REQ-002 订单成交封面快照固化与展示

#### 5.2.1 需求说明

- 关联用户故事：`US-004`
- 优先级：Must
- 触发入口：余额兑换 `Redeem`、在线直付/混合支付履约 `FulfillDirectPurchase`、`GetOrder`、`ListOrders`、`GetShopCover`
- 处理规则：
  1. 下单事务写 `model.OrderItem` 时，将成交时刻的 `effectiveCoverID = sku.CoverAttachID ?? product.CoverAttachID` 写入 `order_item.cover_attach_id`。
  2. `Order`（列表 summary）与 `OrderItem`（详情）均向前端输出 `cover_url`；未固化封面的存量历史订单 `cover_url` 为空串。
  3. 扩展 `GetShopCover` 的 `ANY` 权限集合，纳入 `commerce:order:view` 与 `commerce:me:orders`（并补充 `commerce:settings:view` 以便设置页预览场景使用），确保仅具订单权限的买家/售后人员可正常加载订单封面图。

#### 5.2.2 验收标准

- `AC-004`：Given 商品主图为 C0、规格 S2 专属封面为 C2，When 买家通过纯余额兑换或支付宝/微信直付（含混合支付）购买 S2 成单后，后台将 S2 封面改换为 C3 或删除，Then `GetOrder` 与 `ListOrders` 中该订单返回的 `cover_url` 依然稳定指向 C2；前端「我的订单」与后台订单详情抽屉正常渲染出 C2 缩略图。
- `AC-005`：Given 用户仅持有 `commerce:me:orders`（无 `commerce:shop:view`/`commerce:catalog:view`），When 访问 `/blade-commerce/shop/cover?id={C2}`，Then 请求鉴权放行并返回图片内容，不报 403。

### 5.3 REQ-003 租户级货架展示模式设置（兼容默认平铺）

#### 5.3.1 需求说明

- 关联用户故事：`US-002`
- 优先级：Must
- 触发入口：`/commerce/settings?section=general-shelf`、`GetShopPolicy`、`GetBuyerShopPolicy`、`SaveShopShelfDisplayPolicy`
- 处理规则：
  1. `blade_commerce_shop_policy` 扩展 `shelf_display_mode` 列，**缺省值为 `'flat'`（按规格平铺）**，合法枚举为 `'flat'` 与 `'grouped'`（按商品聚合）。
  2. 新增 `POST /blade-commerce/settings/shelf-display`（`SaveShopShelfDisplayPolicy`），与「兑换须知」「库存展示」共用行级 `lock_version` CAS 并发控制，写字段正交互不覆盖。
  3. 商城设置中心左侧「常规设置」新增「货架展示」子项，左侧显示当前生效模式角标，健康度快照同步展示；右侧双栏左配置右预览展示两种模式的实际 `4:3` 卡片形态；保存成功后无脏改的兄弟面板自动同步最新 `lock_version`。

#### 5.3.2 验收标准

- `AC-006`：Given 存量租户迁移升级或新租户首次初始化，When 调用 `GetShopPolicy` 与 `GetBuyerShopPolicy`，Then `shelf_display_mode` 返回 `"flat"`；保存「兑换须知」或「库存展示」后不改变已设置的 `shelf_display_mode`。
- `AC-007`：Given 运营在 `/commerce/settings?section=general-shelf` 将模式切为 `grouped` 并保存，When `lock_version` 一致时，Then 保存成功、健康快照刷新且兄弟面板同步版本；When 使用过期 `lock_version` 提交或传入非 `flat`/`grouped` 值，Then 分别被拒返回 `48205`（冲突）或 `400`（参数错误）。

### 5.4 REQ-004 买家端 4:3 大图货架与双模式展现

#### 5.4.1 需求说明

- 关联用户故事：`US-003`
- 优先级：Must
- 触发入口：`/commerce/shop`
- 处理规则：
  1. 货架卡片封面容器采用标准 **`4:3`** 宽高比铺满顶部，圆角内嵌标签（如分类/仅余量/可退换或状态提示）采用语义遮罩 Token，悬浮时支持克制轻缩放（尊重 `prefers-reduced-motion`）。
  2. 无图商品按 `CARD` / `SERVICE` / `FILE` 展示各自主题渐变背景 + 居中图标，保持一致 `4:3` 高度。
  3. 当租户 `shelf_display_mode === 'flat'`（默认）：每个上架启用规格渲染为一张独立 `4:3` 卡片，封面使用 `effective_cover_url`。
  4. 当租户 `shelf_display_mode === 'grouped'`：每个上架商品渲染为一张 `4:3` 卡片，价格展示最低规格起价（多规格价格不同时展示 `起`）；卡片底部展示最多 4 个启用规格的 `4:3` 缩略图条（超过 4 个以 `+N` 收口），鼠标悬停或点击某个规格缩略图时卡片主图切换为该规格 `effective_cover_url` 并预览该规格价格，点击按钮直接携带该高亮规格打开购买弹窗。
  5. 货架筛选条、排序与「仅看可购买」同时对两种展示模式一致生效。

#### 5.4.2 验收标准

- `AC-008`：Given 租户为默认 `flat` 模式且某商品有 2 个各自带独立封面的启用规格，When 买家进入 `/commerce/shop`，Then 货架呈现 2 张 `4:3` 大图卡片，各自展示对应规格封面与精确/状态库存标签。
- `AC-009`：Given 运营将租户切为 `grouped` 模式，When 买家进入 `/commerce/shop`，Then 该商品聚合为 1 张 `4:3` 卡片，底部呈现规格 `4:3` 缩略图条；悬停或点击规格 2 缩略图时，顶部 `4:3` 大图实时切换为规格 2 封面。

### 5.5 REQ-005 买家选购弹窗方案 A（上选购、下通栏详情）

#### 5.5.1 需求说明

- 关联用户故事：`US-003`
- 优先级：Must
- 触发入口：货架点击卡片打开购买弹窗、管理端「买家视角预览」弹窗、工作台「预览买家弹窗」
- 处理规则：
  1. 买家选购弹窗使用大尺寸语义弹窗容器（`AppDialog size="lg"`），内部分为上下两段结构：
     - **上部双栏**：左侧（约 44%）为纯 `4:3` 大尺寸规格联动主图 + 一眼可读的卖点条与基础保障标签；右侧（约 56%）为商品名称、动态单价、库存标签、带 `4:3` 微缩图的规格选择器、购买数量与支付方式选择、主支付/兑换按钮。切换规格时左侧 `4:3` 主图无缝切换为该规格 `effective_cover_url`。
     - **下部全宽通栏**：横跨完整对话框宽度，以标签页形式容纳 `商品详情`、`使用指引`、`兑换须知`，确保长段说明拥有充裕横向阅读空间，不被上部规格栏或左图挤压成窄条。
  2. 在 `375px` 等移动端窄屏视口下，上部双栏优雅退化为上下堆叠，保证 `4:3` 主图完整可见且下方主操作按钮无需横向滚动即可点击。

#### 5.5.2 验收标准

- `AC-010`：Given 某多规格商品拥有较长「商品说明」「使用指引」与「兑换须知」且各规格配置了不同封面图，When 买家在桌面端打开选购弹窗并点击不同规格，Then 上部左栏 `4:3` 主图同步切换且右下角长文在下部通栏页签内全宽展开，不产生多列互相挤压或文本异常换行。

### 5.6 REQ-006 全页双栏商品编辑工作台与多端一致性

#### 5.6.1 需求说明

- 关联用户故事：`US-001`、`US-005`
- 优先级：Must
- 触发入口：`/commerce/catalog?view=editor&id=...`、`/commerce/catalog?view=create`、`/commerce/catalog` 卡片网格视图
- 处理规则：
  1. 废弃侧滑抽屉式全量商品编辑器，改在 `/commerce/catalog` 页面框架内根据 URL Query 进入全页双栏工作台（不修改 `blade_menu` 表）。工作台顶部设吸顶操作条（返回商品列表、标题/状态标签、脏状态徽标、预览买家弹窗、存为草稿、保存并上架）。
  2. 工作台左侧（约 68%）分三组卡片：`① 基础信息与 4:3 默认主图`、`② 规格与独立配图矩阵`（紧凑横排表格支持直接点击 `4:3` 封面块上传/清除继承、调整名称/价格/编码/状态，每行提供 `高级设置 ▾` 展开区容纳卡密格式/外部链接/独立指引/须知/首批导入/FILE或SERVICE绑定）、`③ 卖点、说明、使用指引与全局须知`。
  3. 工作台右侧（约 32% 吸顶）展示 `4:3` 实时买家卡片预览（附规格切换胶囊和封面来源徽标 `专属封面` / `沿用主图`）及 `support refund`、商品编码、排序权重等发布设置卡片与上架就绪清单。
  4. 管理端卡片网格同步升级为顶部 `4:3` 封面卡片，支持一目了然识别多规格配图覆盖情况。
  5. 全链路样式严格通过 `Saber` `style-audit`，中英双语（`zh-cn`、`en`）词条完整同步。

#### 5.6.2 验收标准

- `AC-011`：Given 运营在 `/commerce/catalog` 点击「新增商品」或「编辑」，When 进入全页工作台编辑内容后未保存即点击「返回商品列表」或切换菜单，Then URL Query 为 `?view=create` 或 `?view=editor&id=...`，未保存离开时触发确认拦截；刷新浏览器可直接按 Query 参数恢复编辑指定商品。
- `AC-012`：Given 全端开发完成后，When 分别执行桌面 `1440px`、平板 `1024px` 与手机 `375px` 视口以及浅色/深色主题检查，Then 所有图片比例、卡片栅格、工作台分栏和弹窗操作均不遮挡不溢出，且全部通过 `pnpm run style-audit`、`pnpm run i18n-audit`、`pnpm run test:i18n`、`pnpm run type-check` 与 `pnpm run build`。

---

## 6. 业务规则与状态

### 6.1 业务规则

| 规则编号 | 规则 | 适用范围 | 违反时行为 |
| --- | --- | --- | --- |
| `BR-001` | 规格有效封面解析顺序固定为 `sku.CoverAttachID` -> `product.CoverAttachID` -> 无图梯度兜底 | 管理端预览、买家货架/弹窗、订单下单快照 | 服务端统一输出 `effective_cover_url`，禁止各组件私自拼路径 |
| `BR-002` | `shelf_display_mode` 仅允许 `'flat'` 或 `'grouped'`，未配置或新租户缺省值为 `'flat'` | `blade_commerce_shop_policy`、设置中心、买家货架 | 非法枚举返回 `400`；缺省自动使用 `'flat'` |
| `BR-003` | `SaveShopPolicy`、`SaveShopStockDisplayPolicy`、`SaveShopShelfDisplayPolicy` 三接口字段正交，共用 `lock_version` 行锁 CAS | 商城设置写接口 | 旧版本提交返回 `48205`，互不覆盖其余设置 |
| `BR-004` | 封面附件跨租户或不存在校验必须在数据库事务外去重完成，不得在 DB 行锁事务内阻塞调用 Resource RPC | `SaveProductOneStop`、`SaveSKU` | 校验不通过直接返回错误，不开启或立即退出写入 |
| `BR-005` | 订单封面 `cover_attach_id` 仅在成单事务写入一次，写后不可因后续商品/规格改图而变动；历史旧单不强制回填 | `order_item` 写入与订单查询 | 历史空值安全展示分类语义渐变图 |
| `BR-006` | `buildSkuSavePayload` 等行内局部更新接口必须保留并回传原 `sku.cover_attach_id` | 商品列表行内修改价格/状态 | 防止误置空规格专属封面 |
| `BR-007` | 全端封面统一采用 `4:3` 容器比例与 CSS 语义渐变 Token，禁止业务 CSS 硬编码色值、固定尺寸与覆写弹窗私有变量 | 所有新增与重构 Vue 组件 | `pnpm run style-audit` 阻断合并 |

### 6.2 状态与迁移

本需求不新增商品、SKU 或订单业务状态枚举。`shelf_display_mode` 为静态配置枚举（`flat` / `grouped`），不涉及状态机迁移。

---

## 7. 认证与访问边界

### 7.1 资源归属

| 资源 | 归属类型 | 归属字段 | 字段来源 | 说明 |
| --- | --- | --- | --- | --- |
| `blade_commerce_sku` | 租户级 | `tenant_id` | 认证上下文 `s.Tenant` | 规格 `cover_attach_id` 仅允许引用同租户合法商品封面附件 |
| `blade_commerce_order_item` | 租户+买家级 | `tenant_id`、`order_id -> buyer_id` | 认证上下文 + 订单主体 | 买家仅看本人订单与快照；管理员受部门数据权限范围约束 |
| `blade_commerce_shop_policy` | 租户级 | `tenant_id` | 认证上下文 `s.Tenant` | 每个经营租户至多 1 条有效策略（`is_deleted = 0`） |

### 7.2 当前访问规则

| 操作 | 是否需要登录 | 所需权限码 | 策略与失败行为 |
| --- | :---: | --- | --- |
| `SaveShopShelfDisplayPolicy`（保存货架模式） | 是 | `commerce:settings:edit`（`exact_permission: true`） | 无权 `403`；版本冲突 `48205`；非法模式 `400` |
| `GetBuyerShopPolicy`（买家读货架/库存/须知） | 是 | `commerce:shop:view` | 仅返回生效安全字段，剥离 `lock_version` 与草稿须知 |
| `UploadProductCover`（上传封面） | 是 | `commerce:catalog:edit` | 无权 `403`；格式或体积不合法 `400` |
| `GetShopCover`（读取封面原图） | 是 | `ANY`: `commerce:shop:view`, `commerce:catalog:view`, `commerce:catalog:edit`, `commerce:order:view`, `commerce:me:orders`, `commerce:settings:view` | 不在授权集合内返回 `403`；同租户隔离校验 |

---

## 8. 页面与交互要求

### 8.1 页面与操作

| 页面/入口 | 用户目标 | 主要操作 | 可见角色 | 原型参考 |
| --- | --- | --- | --- | --- |
| `/commerce/catalog?view=editor&id=...` | 全页沉浸式维护商品、规格独立配图与高级属性 | 传 SPU 4:3 主图、传/清 SKU 4:3 封面、展开行高级区、预览、存草稿/上架、返回确认 | `commerce:catalog:view` / `:edit` | 已确认全页工作台原型 |
| `/commerce/settings?section=general-shelf` | 切换租户级货架展示形态并双栏实时对比预览 | 选 `flat`（默认）或 `grouped`、恢复默认、还原更改、保存生效 | `commerce:settings:view` / `:edit` | 同设置中心标准双栏 |
| `/commerce/shop`（货架 & 选购弹窗方案 A） | 以大图直观选品与对比多规格图，无挤压读长文 | `grouped` 模式微缩图切换浏览；弹窗切规格联动左侧大图、下部通栏切页签 | `commerce:shop:view` / `:redeem` | 已确认方案 A 原型 |
| `/commerce/me/orders` & `/commerce/orders`（详情抽屉） | 核对购买时的历史商品/规格外观 | 查看 4:3 订单封面快照缩略图 | `commerce:me:orders` / `commerce:order:view` | 同订单汇总卡片样式 |

### 8.2 页面状态

| 状态 | 展示与行为 |
| --- | --- |
| 工作台加载与失败 | 全页工作台进入时展示加载态；详情/策略加载失败提供重试并返回入口，不展示脏表单 |
| 封面上传中 / 失败 | 对应 SKU 行或主图框独立展示 uploading 徽标，失败后恢复上传前原封面并报错，不阻塞其他规格 |
| 表单脏态 / 离开拦截 | 修改任何商品字段、SKU 或封面后顶部显示「未保存变更」徽标，返回列表或切出路由弹出确认框 |
| 设置并发冲突 | 保存货架模式返回 `48205` 时提示重新加载最新策略，同步刷新 `lock_version` |
| 货架无图 / 历史旧单无图 | 统一渲染与组件同比例 `4:3` 语义渐变容器，不留破图 `alt` 与布局塌陷 |

---

## 9. 质量要求与影响

### 9.1 非功能要求

| 类别 | 要求 | 验证标准 |
| --- | --- | --- |
| 兼容性 | 存量未设置规格配图默认继承主图；存量未设置货架模式默认为 `flat` | 升级前后零认知突变，已有单测与回归测试全过 |
| 性能与隔离 | 封面 ID 校验在事务外去重调用 Resource；列表查询不产生 SKU 图片 N+1 SQL；使用 `<img>`/Blob 安全加载，加内存 URL 缓存与卸载释放 | 后端无锁内 RPC；前端切换规格切图无闪烁 |
| 样式与响应式 | 覆盖 `1440px`、`1024px`、`375px` 与浅色/深色主题；克制缩放动效尊重 `prefers-reduced-motion` | `pnpm run style-audit` 0 违规 |
| 国际化 | `zh-cn` 与 `en` 同步补全并将「商品图标」统一为「商品封面 / 商品主图」 | `pnpm run i18n-audit` 与 `pnpm run test:i18n` 0 失败 |

### 9.2 数据与接口影响

| 影响项 | 是否涉及 | 需求层说明 | 关联设计 |
| --- | :---: | --- | --- |
| 新增/修改数据实体 | 是 | `blade_commerce_sku`、`blade_commerce_order_item`、`blade_commerce_shop_policy` 3 表各增 1 列 | [数据库设计](../database/DB-REQ-2026-049-commerce-sku-cover-and-storefront-ux.md) |
| 新增/修改 API | 是 | 扩展 Proto 契约消息与 `GetShopCover` 权限，新增 `SaveShopShelfDisplayPolicy` | [详细设计](../design/DESIGN-REQ-2026-049-commerce-sku-cover-and-storefront-ux.md) |
| 历史数据处理 | 否 | `shelf_display_mode` 默认 `'flat'`；SKU 与订单新列可空无需回填 | [数据库设计](../database/DB-REQ-2026-049-commerce-sku-cover-and-storefront-ux.md) |
| 配置或部署变化 | 否 | 沿用 URL Query，无需改动 `blade_menu` 或权限种子 | [详细设计](../design/DESIGN-REQ-2026-049-commerce-sku-cover-and-storefront-ux.md) |
| 外部依赖 | 否 | 不新增前端或后端第三方包 | 不涉及 |

---

## 10. 评审与变更

### 10.1 需求评审清单

- [x] 摘要、目标、非目标和范围已明确。
- [x] 用户故事可在单期迭代内交付。
- [x] 业务流程图与主要失败分支已清晰定义。
- [x] 每项 Must 需求均配备可执行验收标准（`AC-001`~`AC-012`）。
- [x] 两条最新确认口径（「兼容老习惯默认 `flat`」「订单封面快照固化」）已明确纳入需求与验收边界。
- [x] 认证边界与数据归属已明确（复用现有设置与目录/订单权限）。
- [x] 数据库设计、详细设计与 `BE-01`~`BE-06` / `FE-01`~`FE-07` 工单已联动建立。

### 10.2 评审结论

| 评审领域 | 结论 | 评审人 | 日期 | 条件/备注 |
| --- | --- | --- | --- | --- |
| 产品范围与交互方案 | 已确认 | 用户 | `2026-12-07` | 确定 SKU 独立配图、4:3 比例、默认 `flat` 兼容、聚合+平铺并存、弹窗方案 A、全页工作台、订单快照 |
| 技术架构与数据库 | 已确认 | Antigravity | `2026-12-07` | `BE-01`~`BE-06`、`FE-01`~`FE-07` 全量开发、双仓门禁与 PG 18 集成测试通过 |
| 测试与门禁准备 | 就绪 | Antigravity | `2026-12-07` | 已建立 [TEST-REQ-2026-049](../test/TEST-REQ-2026-049-commerce-sku-cover-and-storefront-ux.md)（14 项手工用例待执行） |

### 10.3 变更记录

| 日期 | 版本 | 变更内容 | 原因 | 影响范围 | 修改人 |
| --- | --- | --- | --- | --- | --- |
| `2026-12-07` | `0.1` | 初稿：落盘已确认的全量需求口径、兼容默认 `flat`、订单快照、4:3 视觉、方案 A 弹窗与全页编辑工作台验收标准 | 正式需求评审与工单规划 | Commerce、Gateway、Saber | Antigravity |
| `2026-12-07` | `0.2` | 同步 `BE-01`~`BE-06` 与 `FE-01`~`FE-07` 全端实现完成状态，关联 `TEST-REQ-2026-049`（双仓自动化门禁与 PG 18 实库集成测试通过，待目标环境人工验收） | 开发与自动化门禁收口 | Commerce、Gateway、Saber | Antigravity |
