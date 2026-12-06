# 商城买家端库存展示模式设置需求文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 需求名称 | 商城买家端库存展示模式设置 |
| 需求编号 | `REQ-2026-044` |
| 文档版本 | `0.2` |
| 所属模块 | Commerce、Gateway、Saber |
| 目标版本/迭代 | 单期全链路交付（`BE-01`~`BE-03` 与 `FE-01`~`FE-04` 全部开发与工程自动化验证完成，待目标环境人工验收） |
| 文档状态 | 开发中（代码与自动化验证完成，待目标环境人工验收） |
| 产品负责人 | 待指定 |
| 技术负责人 | Antigravity |
| 创建日期 | `2026-12-06` |
| 最后更新日期 | `2026-12-06` |
| 关联事项 | [需求索引](../requirements-index.md) · [数据库设计](../database/DB-REQ-2026-044-commerce-stock-display-policy.md) · [详细设计](../design/DESIGN-REQ-2026-044-commerce-stock-display-policy.md) · [测试文档](../test/TEST-REQ-2026-044-commerce-stock-display-policy.md) · [工单总计划](../../../go-blade/.scratch/commerce-stock-display-policy/plan.md) · [工程规格](../../../go-blade/.scratch/commerce-stock-display-policy/spec.md) |

---

## 2. 摘要与目标

### 2.1 摘要

当前积分商城向买家端无条件透出卡密（`CARD`）商品的精确剩余可售件数（如 `余 38 件`、`仅剩 3 件`），既在接口载荷中直接暴露备货规模，也缺乏运营自主调控文案粒度的手段。本需求为每个经营租户新增统一的「买家端库存展示模式」设置，支持在 **精确数量（`exact`）** 与 **状态提示（`level`）** 两种模式间切换，并开放低库存阈值自定义（默认 `5`）。在 `level` 模式下，后端不再向买家接口下发具体剩余件数，而是统一输出三档语义状态（库存充足 / 库存少量 / 已售罄），同时消除兑换数量步进器上限与「限购 1 份」提示带来的库存反推侧信道。

### 2.2 需求目标

1. **提供租户级库存展示策略配置能力**：商城运营可在「商城设置 → 常规设置 → 库存展示」中切换买家端库存展示模式（`exact` 精确数量 / `level` 状态提示）并自定义低库存阈值（整数 `1 ~ 999999`，默认 `5`），通过右侧实时预览即时核对买家卡片与弹窗的 3 档效果。
2. **实现服务端真脱敏与零反推侧信道**：在 `level` 模式下，买家端商品列表、详情接口均清空 `available_stock`（不回传精确件数）；前端兑换弹窗对有货卡密统一放开至协议单笔上限 `100`，不再暴露真实余量，超库存下单由后端原子校验返回通用「可用库存不足」提示并静默刷新商品状态。
3. **保持前后端交互与既有能力零破坏**：存量未显式配置过的租户默认维持 `exact` + 阈值 `5`，与现有行为 100% 兼容；管理端商品目录、库存管理、健康度预警（`DefaultLowStockThreshold = 5`）继续展示精确库存且不受前台阈值影响；`FILE`（电子资料）与 `SERVICE`（业务服务）展示逻辑保持不变。

### 2.3 非目标

- **不改造公共 `SettingsService` 类型系统**：不将 `api/proto/settings/v1/settings.proto` 从纯布尔开关扩展为枚举/整数类型，而是在同库租户策略 `blade_commerce_shop_policy` 上原生扩展。
- **不支持单商品/单 SKU 独立覆盖**：本期严格做租户级统一设置，不做商品级覆盖字段。
- **不提供第 3 种展示模式或 4 档位细分**：仅支持 `exact`（精确数量）和 `level`（状态提示）2 种模式，且仅采用 3 档（充足 / 少量 / 已售罄）。
- **不联动修改管理端库存预警阈值**：后台商品健康度计算常量 `DefaultLowStockThreshold = 5` 保持独立，避免前台文案策略调整误触后台告警统计。

---

## 3. 用户故事与范围

### 3.1 用户故事

| 故事编号 | 优先级 | 用户故事 | 典型场景 | 依赖 |
| --- | --- | --- | --- | --- |
| `US-001` | Must | 作为商城设置运营，我希望在商城设置中心选择买家端展示「精确数量」还是「状态提示」，并能自定义低库存阈值和查看实时预览，以便在不暴露实际备货量的同时引导买家下单。 | 运营进入 `/commerce/settings?section=general-stock`，将模式切换为「状态提示」并将低库存阈值设为 `10`，在右侧预览确认充足/少量/售罄卡片与弹窗样式后保存生效。 | 无 |
| `US-002` | Must | 作为商城买家，我希望在货架卡片和兑换弹窗清晰看到卡密商品当前是否充足、少量或已售罄；当租户启用状态提示时，我可以正常浏览、下单并获得清晰的库存不足兜底反馈。 | 买家在 `/commerce/shop` 看到绿色「库存充足」、黄色「库存少量」或红色「已售罄」标签；打开有货商品可自由输入数量（1~100），若超出后台实际余量则收到统一缺货提示并自动更新货架态。 | `US-001` |
| `US-003` | Should | 作为商品运营，我希望在商品管理抽屉和「买家视角预览」弹窗中看到的库存标签，与租户当前生效的买家端库存展示模式及阈值保持一致。 | 商品运营编辑卡密商品或点击行内「买家视角预览」，当租户已设为状态提示且阈值为 `10` 时，预览卡片中库存 `8` 的商品显示黄色「库存少量」。 | `US-001` |

### 3.2 范围内

1. **数据库增量扩展**：`blade_commerce_shop_policy` 新增 `stock_display_mode`（默认 `'exact'`）与 `low_stock_threshold`（默认 `5`），遵循项目无数据库业务 `CHECK` 约束规范，由应用层完成严格校验。
2. **契约与网关适配**：扩展 `commerce.v1.ShopPolicy` 与 `commerce.v1.SKU`（新增 `stock_status` 与 `stock_display_mode`），新增独立写入接口 `SaveShopStockDisplayPolicy`（`POST /blade-commerce/settings/stock-display`），扩展 `GetBuyerShopPolicy` 白名单透出策略字段。
3. **后端领域逻辑与脱敏**：
   - 独立保存 `SaveShopStockDisplayPolicy` 并执行 `lock_version` 乐观并发控制，与 `SaveShopPolicy`（兑换须知）互不覆盖。
   - 买家端 `ListProducts` 与 `GetProduct` 无条件读取租户策略，计算三档 `stock_status`；`level` 模式下对 `CARD` SKU 清空 `available_stock`。
   - 管理端接口（`buyer=false`）继续返回精确 `available_stock`，不受买家策略影响。
4. **Saber 前端全链路改造**：
   - `/commerce/settings` 常规设置新增「库存展示」子菜单（`general-stock`）、左侧角标与健康快照、双栏配置与三样本实时预览组件、与「兑换须知」共享 `lock_version` 静默联动。
   - 买家货架 `/commerce/shop`（卡片 + 兑换弹窗）统一使用库存呈现函数，消除硬编码 `<= 5` 阈值及 `level` 模式下的 `maxQuantity` /「限购 1 份」反推侧信道，并在 `48210` 报错后静默刷新详情。
   - 商品编辑抽屉与「买家视角预览」弹窗按权限优雅读取当前租户策略并同步预览；补齐中英双语（`zh-cn`、`en`）词条。

### 3.3 范围外

| 事项 | 原因 | 后续安排 |
| --- | --- | --- |
| 商品级独立库存展示覆盖 | 本期已确定做租户级统一设置 | 若后续存在秒杀品单独露量需求，可参照 `notice_mode` 扩展 |
| 4 档位（如紧缺/紧张）或完全隐藏库存 | 本期已确定仅做 2 种模式 + 3 档 | 如需扩展模式枚举，可在应用层与契约平滑演进 |
| `SettingsService` 扩展非布尔类型 | 不属于商城独立需求且改造成本高 | 无计划 |
| 后台商品健康度 `DefaultLowStockThreshold` 可配化 | 后台运维口径与前台营销展示应解耦 | 如运营确有需要，后续单独评估 |

### 3.4 工单规划索引

详细工单定义见 [工单总计划](../../../go-blade/.scratch/commerce-stock-display-policy/plan.md) 与 [工程规格](../../../go-blade/.scratch/commerce-stock-display-policy/spec.md)：
- **后端工单（3 个）**：`BE-01`（数据库迁移 `000022`、Manifest 与 `commerce.proto` 契约冻结）、`BE-02`（`ShopPolicy` 读写、独立保存 CAS 与买家端库存计算/脱敏）、`BE-03`（Gateway VO/路由生成、OpenAPI/RPC 策略同步与 PG 集成/全仓回归）。
- **前端工单（4 个）**：`FE-01`（API 类型、库存呈现纯函数与中英双语词条）、`FE-02`（商城设置中心「库存展示」面板与实时预览）、`FE-03`（买家货架、兑换弹窗与管理端买家预览联动）、`FE-04`（前端单测、全仓门禁检查、测试文档编写与文档状态同步）。

---

## 4. 业务流程

### 4.1 流程说明

#### 流程 A：运营配置库存展示策略

- **前置条件**：运营已登录且具备 `commerce:settings:view`（编辑保存需 `commerce:settings:edit`）。
- **触发入口**：访问 `/commerce/settings`，在左侧「常规设置」选择「库存展示」（`general-stock`）。
- **最终结果**：策略保存至租户 `blade_commerce_shop_policy`，`lock_version` 递增，买家端及管理端预览即时按新策略生效。

1. 进入设置页，前端调用 `GET /blade-commerce/settings/policy` 获取当前 `stock_display_mode`、`low_stock_threshold` 与 `lock_version`。
2. 运营切换模式（「精确数量」或「状态提示」）并调整低库存阈值（`1 ~ 999999`）；右侧预览区实时展示「充足」「少量」「已售罄」3 个样例在卡片与弹窗中的样式。
3. 运营点击「保存设置」，前端发起 `POST /blade-commerce/settings/stock-display` 携带目标模式、阈值与当前 `lock_version`。
4. 后端校验权限、参数白名单并在事务行锁内验证 CAS 版本后落库，返回最新 `ShopPolicy`（含新 `lock_version`）。
5. 前端更新已保存基线与角标状态，并静默同步未修改的「兑换须知」子面板，防止跨页签连续保存产生假版本冲突。

#### 流程 B：买家浏览货架与提交兑换

- **前置条件**：买家已登录且具备 `commerce:shop:view`（下单需 `commerce:shop:redeem`）。
- **触发入口**：访问 `/commerce/shop` 货架或点击商品卡片打开兑换弹窗。
- **最终结果**：买家按租户策略看到精确库存或 3 档状态提示；兑换时后端原子检查实际库存并完成交付或安全提示。

### 4.2 业务流程图

~~~mermaid
flowchart TD
    A(["运营打开 设置 -> 常规设置 -> 库存展示"]) --> B["GET /blade-commerce/settings/policy"]
    B --> C["调整模式 exact/level 与阈值 1..999999<br/>右侧实时预览三档样本"]
    C --> D["POST /blade-commerce/settings/stock-display (携带 lock_version)"]
    D --> E{"参数合法且 lock_version 一致?"}
    E -- "参数非法" --> F["返回 400 参数错误，保留用户输入"]
    E -- "版本冲突 (48205)" --> G["提示冲突警告并提供重新加载最新配置按钮"]
    E -- "通过" --> H["CAS 落库并推进 lock_version -> 提示保存成功"]

    I(["买家访问 /commerce/shop"]) --> J["ListShopProducts / GetShopProduct<br/>后端同库读取租户策略"]
    J --> K{"策略模式?"}
    K -- "exact" --> L["返回 available_stock + stock_status<br/>前端展示 余X件 / 仅剩X件 / 已售罄"]
    K -- "level" --> M["清空 available_stock='' + 返回 stock_status<br/>前端展示 库存充足 / 库存少量 / 已售罄"]
    M --> N["有货卡密下单数量上限统一为 100"]
    N --> O["提交 Redeem 请求"]
    O --> P{"后端真实库存 >= quantity?"}
    P -- "是" --> Q["原子扣减卡密并发货"]
    P -- "否" --> R["返回 48210 可用库存不足<br/>前端静默刷新详情以同步最新状态"]
~~~

### 4.3 异常与替代流程

| 编号 | 触发条件 | 系统行为 | 用户/运营提示 | 数据是否改变 |
| --- | --- | --- | --- | :---: |
| `EX-001` | 两名运营同时打开设置页或同一人跨「兑换须知」「库存展示」页签并发保存 | 事务行锁 + `lock_version` CAS 拦截旧版本写入，返回 `48205 (CommerceConflict)` | 展示版本冲突提示条并提供「重新加载最新配置」按钮 | 否 |
| `EX-002` | 接口收到非法 `stock_display_mode`（非 `exact`/`level`）或越界阈值（`< 1` 或 `> 999999`） | 网关与服务领域层双重拦截并返回参数错误（`400`） | 表单项内联校验提示或接口错误提示，不写入库 | 否 |
| `EX-003` | `level` 模式下买家输入较大数量（如 `50`）提交兑换，但实际剩余卡密仅 `8` 张 | 后端 `inventory.Select` 原子校验失败，统一返回 `48210`（「可用库存不足」），不透出具体余量；前端静默重载详情 | 弹窗显示「当前可用库存不足，请减少数量或稍后再试」；若已售罄自动更新卡片/弹窗为「已售罄」 | 否 |
| `EX-004` | 商品运营拥有 `commerce:catalog:view` 但无 `commerce:settings:view` 权限时查看买家预览 | 前端按 `settings:view -> getShopPolicy()`、`shop:view -> getBuyerShopPolicy()`、无权限回退 `exact / 5` 降级 | 不触发 403 报错弹窗，预览正常渲染 | 否 |
| `EX-005` | 租户从未保存过任何 `ShopPolicy` 记录（数据库无行） | 服务端自动应用默认策略 `stock_display_mode = 'exact'`、`low_stock_threshold = 5`；首次任一设置保存建行时自动写默认另一侧字段 | 运营与买家均见默认精确模式与阈值 `5` | 否 |
| `EX-006` | `level` 模式下最后几张卡密在买家停留在货架期间被其他买家抢兑完 | 已加载的弹窗提交返回 `48210` 后静默刷新详情；货架刷新后 `stock_status` 变为 `OUT_OF_STOCK` | 提示可用库存不足，刷新后显示「已售罄」并禁用下单按钮 | 否 |

---

## 5. 功能需求与验收标准

### 5.1 REQ-001 租户级库存展示策略配置与并发安全

#### 5.1.1 需求说明

- 关联用户故事：`US-001`
- 优先级：Must
- 触发入口：`GET /blade-commerce/settings/policy`、`POST /blade-commerce/settings/stock-display`
- 前置条件：具备 `commerce:settings:view`（读）或 `commerce:settings:edit`（写）权限。
- 处理规则：
  1. 读取 `ShopPolicy` 时返回 `stock_display_mode`（缺省 `'exact'`）与 `low_stock_threshold`（缺省 `5`），以及当前 `lock_version`。
  2. `SaveShopStockDisplayPolicy` 校验 `stock_display_mode IN ("exact", "level")` 且 `low_stock_threshold` 为 `1 ~ 999999` 闭区间整数；非法输入一律拒绝并返回 `400`。
  3. 仅更新当前租户行的 `stock_display_mode`、`low_stock_threshold` 与 `lock_version + 1`，**不得修改** `default_exchange_notice`；首次无记录建行接受 `lock_version` 为 `""` 或 `"0"` 并写入默认空须知 `""`。
  4. 保留 `SaveShopPolicy` 仅更新 `default_exchange_notice` 与 `lock_version + 1`，不得重置已有库存展示配置。

#### 5.1.2 验收标准

- `AC-001`：Given 租户无 `ShopPolicy` 记录，When 调用 `GetShopPolicy` 与 `GetBuyerShopPolicy`，Then 返回 `stock_display_mode = "exact"`、`low_stock_threshold = 5`。
- `AC-002`：Given 运营先保存「兑换须知」再以最新 `lock_version` 保存「库存展示」（`level`, `12`），随后用过期 `lock_version` 再次提交，Then 合法保存成功且原有「兑换须知」内容完整保留；过期提交被拒绝返回 `48205` 且数据不变；非法模式或阈值（`0`、`-1`、`1000000`）返回 `400`。

### 5.2 REQ-002 买家端库存状态计算与精确数字脱敏

#### 5.2.1 需求说明

- 关联用户故事：`US-002`
- 优先级：Must
- 触发入口：`ListShopProducts`、`GetShopProduct`、`ListProducts`、`GetProduct`、`ListSKUs`
- 处理规则：
  1. 在 `ListProducts(buyer=true)` 与 `GetProduct(buyer=true)` 中无条件读取租户 `ShopPolicy`（即使单品 `notice_mode = "override"` 也必须读取），对每条启用的 `CARD` SKU 根据实际可用卡密数 `count` 与策略阈值 `T = low_stock_threshold` 计算：
     - `count <= 0` → `stock_status = "OUT_OF_STOCK"`
     - `1 <= count <= T` → `stock_status = "LOW"`
     - `count > T` → `stock_status = "SUFFICIENT"`
  2. 对买家端 `CARD` SKU 写入 `stock_display_mode`（`"exact"` 或 `"level"`）。
  3. 当策略为 `level` 时，买家端 `CARD` SKU 的 `available_stock` **必须清空为 `""`**，HTTP JSON 响应中不得包含精确库存数字。
  4. 当策略为 `exact` 时，买家端 `CARD` SKU 同时返回 `available_stock`（十进制字符串）与 `stock_status`。
  5. 管理端接口（`ListProducts`/`GetProduct`/`ListSKUs`）以及 `FILE`/`SERVICE` SKU 行为保持原样，管理端始终返回精确 `available_stock`。

#### 5.2.2 验收标准

- `AC-003`：Given 某卡密商品 3 个 SKU 库存分别为 `0`、`8`、`15`，且租户策略设为 `level`、阈值 `10`，When 买家调用 `ListShopProducts` 与 `GetShopProduct`，Then 3 个 SKU 的 `stock_status` 分别为 `OUT_OF_STOCK`、`LOW`、`SUFFICIENT`，`stock_display_mode` 均为 `level`，且所有 SKU 的 `available_stock` 均为空字符串（HTTP JSON 不含 `"8"` / `"15"`）。
- `AC-004`：Given 同一租户与商品，When 管理员调用 `GetProduct` / `ListSKUs`，Then 仍能收到精确 `available_stock`（`"0"`、`"8"`、`"15"`）；When 租户切回 `exact` 模式（阈值 `10`），Then 买家接口恢复返回精确 `available_stock` 且 `stock_status` 仍按阈值 `10` 准确计算。

### 5.3 REQ-003 买家货架卡片、兑换弹窗展示与下单数量边界

#### 5.3.1 需求说明

- 关联用户故事：`US-002`
- 优先级：Must
- 触发入口：`/commerce/shop` 页面、商品卡片、兑换弹窗
- 处理规则：
  1. 货架卡片与兑换弹窗统一由共享纯函数决定卡密标签文案与语义色：
     - `OUT_OF_STOCK` → 红色（`danger`）`已售罄` / `Sold out`
     - `LOW`：`exact` 模式展示 `仅剩 {count} 件`；`level` 模式展示 `库存少量` / `Low stock`
     - `SUFFICIENT`：`exact` 模式展示 `余 {count} 件`；`level` 模式展示 `库存充足` / `In stock`
  2. 买家可售与可点击判定使用 `stock_status !== 'OUT_OF_STOCK'`（兼容旧数据时兜底判断 `available_stock > 0`），避免 `level` 模式下因 `available_stock === ''` 被误判为售罄。
  3. 数量选择器上限 `maxQuantity`：
     - `exact` 模式：`Math.min(100, Number(sku.available_stock) || 0)`；
     - `level` 模式：有货时固定为 `100`（不再因余量为 `1` 而退化显示「限购 1 份」），`OUT_OF_STOCK` 时为 `0`。
  4. 提交兑换遇到 `48210`（可用库存不足）时，保留弹窗并提示缺货文案，同时静默重载当前商品详情以同步最新 `stock_status`。

#### 5.3.2 验收标准

- `AC-005`：Given 租户策略为 `exact`、阈值 `10`，卡密库存 `8` 与 `15`，When 买家打开货架与兑换弹窗，Then 库存 `8` 显示黄色「仅剩 8 件」、库存 `15` 显示绿色「余 15 件」，且数量步进器上限分别为 `8` 与 `15`。
- `AC-006`：Given 租户策略为 `level`、阈值 `10`，卡密库存 `1` 与 `15`，When 买家打开货架与兑换弹窗，Then 均不显示数字（分别显示黄色「库存少量」与绿色「库存充足」），弹窗均可正常调节数量（`1 ~ 100`），且库存 `1` 不会显示「限购 1 份」。
- `AC-007`：Given `level` 模式下商品实际剩余 `2` 件，When 买家选择数量 `5` 并确认兑换，Then 后端原子拒绝并返回 `48210` 提示「可用库存不足」（不泄露 `2`），弹窗自动静默刷新详情。

### 5.4 REQ-004 商城设置中心「库存展示」交互与实时预览

#### 5.4.1 需求说明

- 关联用户故事：`US-001`
- 优先级：Must
- 触发入口：`/commerce/settings?section=general-stock`
- 处理规则：
  1. 「常规设置」分组下新增第 3 项「库存展示」（`general-stock`），位于「兑换须知」之后，左侧导航展示当前模式角标（有未保存修改时显示待保存标记），健康度快照区新增「买家库存展示」摘要行。
  2. 右侧主区采用与「兑换须知」一致的左配置右预览双栏结构：
     - 左侧配置卡：状态/版本 Pill、展示模式切换（精确数量 vs 状态提示，带说明文案）、低库存阈值数字输入（`1 ~ 999999`，步进 `1`，实时提示 3 档数值区间）、作用范围说明条（仅作用于买家端卡密商品，不影响管理端预警、电子资料及业务服务）、底部「恢复默认（精确数量 / 5）」「还原未保存修改」「保存并生效」。
     - 右侧吸顶预览卡：同步展示「充足（示例 24 件）」「少量（示例按当前阈值推算）」「已售罄（0 件）」3 个状态在买家货架卡片与兑换弹窗标签下的实时呈现效果。
  3. 路由离开守卫 `onBeforeRouteLeave` 纳入 `general-stock` 脏检查；当 `general-policy` 或 `general-stock` 任一面板保存成功后，自动同步更新无未保存修改的另一面板版本号，避免双面板共用 `lock_version` 产生假冲突。
  4. 无 `commerce:settings:edit` 权限时呈现只读态并展示只读提示条。

#### 5.4.2 验收标准

- `AC-008`：Given 具备 `commerce:settings:edit` 的运营进入 `/commerce/settings?section=general-stock`，When 切换模式并修改阈值后未保存尝试离开页面，Then 触发未保存离开确认；When 点击保存成功后，Then `lock_version` 递增、导航角标与健康度快照即时刷新、右侧预览与三档区间说明同步反映新策略，且切至「兑换须知」直接保存不会触发假 `48205` 冲突。

### 5.5 REQ-005 管理端买家预览联动与中英双语适配

#### 5.5.1 需求说明

- 关联用户故事：`US-003`
- 优先级：Should
- 触发入口：商品管理列表「买家视角预览」弹窗、商品编辑抽屉右侧买家实时预览
- 处理规则：
  1. `product-buyer-preview.vue` 接收租户 `stockDisplayMode` 与 `lowStockThreshold` 并复用与买家货架一致的库存标签纯函数，同时修复此前预览组件对低库存（`1 <= stock <= T`）未应用 `warning` 黄色样式的缺失。
  2. 编辑抽屉和商品管理页按 `commerce:settings:view -> getShopPolicy()`、`commerce:shop:view -> getBuyerShopPolicy()`、无权限回退 `exact / 5` 的顺序加载策略。
  3. 同步维护 `zh-cn` 与 `en` 商城语言包词条，确保通过 `i18n-audit`、`test:i18n` 与 `style-audit`。

#### 5.5.2 验收标准

- `AC-009`：Given 租户策略设为 `level` 且阈值为 `10`，When 具备设置查看权限的运营打开卡密商品编辑抽屉或「买家视角预览」弹窗，Then 预览卡片对库存 `8` 显示黄色「库存少量」、对库存 `20` 显示绿色「库存充足」；当运营无设置查看与货架权限时，静默回退默认预览且无报错提示。
- `AC-010`：Given 系统切换为中文（`zh-cn`）或英文（`en`），When 访问设置页、买家货架、兑换弹窗与商品预览，Then 所有新增文案正确显示对应语言且无缺失键或硬编码中文/英文残留。

---

## 6. 业务规则与状态

### 6.1 业务规则

| 规则编号 | 规则 | 适用范围 | 违反时行为 |
| --- | --- | --- | --- |
| `BR-001` | `stock_display_mode` 仅允许 `'exact'` 或 `'level'`（缺省 `'exact'`） | 策略读写接口与域校验 | 返回 `400` 参数错误，不落库 |
| `BR-002` | `low_stock_threshold` 必须为闭区间 `[1, 999999]` 内整数（缺省 `5`） | 策略读写接口与域校验 | 返回 `400` 参数错误，不落库 |
| `BR-003` | `level` 模式下买家接口 `available_stock` 强制清零为空串，禁止透出精确值 | `ListShopProducts`、`GetShopProduct` | 服务端强制覆盖为空串 |
| `BR-004` | `SaveShopPolicy` 与 `SaveShopStockDisplayPolicy` 字段正交更新，共用 `lock_version` 行锁 CAS | `blade_commerce_shop_policy` 写入 | 旧版本返回 `48205`，互不覆盖对方字段 |
| `BR-005` | 买家端有货判定基于 `stock_status !== 'OUT_OF_STOCK'`，`level` 模式下单最大数量为 `100` | 货架、兑换弹窗 | 防止误判售罄或侧信道反推余量 |
| `BR-006` | 本策略仅作用于买家端 `CARD` 商品，不影响管理端精确库存、健康度与 `FILE`/`SERVICE` | 全商城链路 | 管理端与非卡密路径维持原行为 |

### 6.2 三档库存状态映射表

| 可用卡密数 `N` | `stock_status` | 标签语义色 | `exact` 模式文案（`zh-cn` / `en`） | `level` 模式文案（`zh-cn` / `en`） |
| --- | --- | --- | --- | --- |
| `N <= 0` | `OUT_OF_STOCK` | `danger`（红） | `已售罄` / `Sold out` | `已售罄` / `Sold out` |
| `1 <= N <= T` | `LOW` | `warning`（黄） | `仅剩 {count} 件` / `Only {count} left` | `库存少量` / `Low stock` |
| `N > T` | `SUFFICIENT` | `success`（绿） | `余 {count} 件` / `{count} left` | `库存充足` / `In stock` |

*(注：`T` 为租户配置的 `low_stock_threshold`，默认 `5`；状态无持久化状态机流转，按实时库存与配置阈值即时计算。)*

---

## 7. 认证与访问边界

### 7.1 资源归属

| 资源 | 归属类型 | 归属字段 | 字段来源 | 说明 |
| --- | --- | --- | --- | --- |
| `blade_commerce_shop_policy` | 租户级 | `tenant_id` | 服务端认证上下文 `s.Tenant` | 每个经营租户至多 1 条有效记录（`is_deleted = 0`） |

### 7.2 当前访问规则

| 操作 | 是否需要登录 | 所需权限码 | 策略与失败行为 |
| --- | :---: | --- | --- |
| `GetShopPolicy`（读取后台策略） | 是 | `commerce:settings:view`（`exact_permission: true`） | 无权限返回 `403` |
| `SaveShopStockDisplayPolicy`（保存库存展示策略） | 是 | `commerce:settings:edit`（`exact_permission: true`） | 无权限返回 `403`；版本冲突返回 `48205`；非法参数返回 `400` |
| `GetBuyerShopPolicy`（买家读取生效策略） | 是 | `commerce:shop:view` | 仅返回 `effective_exchange_notice`、`stock_display_mode`、`low_stock_threshold`，不返回 `lock_version` 与草稿须知 |
| `ListShopProducts` / `GetShopProduct` | 是 | `commerce:shop:view` | `level` 模式脱敏 `available_stock` |
| `Redeem` | 是 | `commerce:shop:redeem` | 原子扣减，不足返回 `48210` |

---

## 8. 页面与交互要求

### 8.1 页面与操作

| 页面/入口 | 用户目标 | 主要操作 | 可见角色 |
| --- | --- | --- | --- |
| `/commerce/settings?section=general-stock` | 配置买家端库存展示模式与阈值并预览 | 切换模式、输入阈值、恢复默认、还原修改、保存设置、刷新 | 持有 `commerce:settings:view`（编辑需 `:edit`） |
| `/commerce/shop`（货架卡片 & 兑换弹窗） | 查看库存状态并提交兑换 | 筛选/浏览商品、查看库存状态标签、选择数量（`1~100`）、确认兑换 | 持有 `commerce:shop:view`（兑换需 `:redeem`） |
| `/commerce/catalog`（编辑抽屉 & 买家预览弹窗） | 预览当前策略下买家真实视图 | 编辑/查看商品时实时预览库存标签 | 持有 `commerce:catalog:view` |

### 8.2 页面状态

| 状态 | 展示与行为 |
| --- | --- |
| 加载中 | 设置面板骨架/加载遮罩，禁用切换与保存按钮防止竞态提交 |
| 只读态 | 无 `commerce:settings:edit` 时展示信息提示条，控件只读、隐藏保存/还原按钮 |
| 参数校验失败 | 阈值输入非法时表单校验提示且禁用保存；提交返回 `400` 保留当前输入 |
| 版本冲突 | 展示警告 Alert 并提供「重新加载最新配置」按钮，拉取最新值覆盖草稿冲突态 |
| 提交中 / 成功 | 保存按钮 loading 防重复提交；成功后更新 `lock_version`、同步另一无脏改面板并弹出 Toast |
| 缺货/抢兑失败 | 弹窗捕获 `48210` 显示缺货提示并静默重载详情，自动同步最新售罄状态 |

---

## 9. 质量要求与影响

### 9.1 非功能要求

| 类别 | 要求 | 验证标准 |
| --- | --- | --- |
| 安全（防泄露） | `level` 模式下 HTTP 载荷与前端状态均不得包含真实库存数字 | Gateway 单测与网络抓包断言 `available_stock` 为空或未返回 |
| 兼容（向后兼容） | 存量未配置租户及未升级前数据默认精确展示 + 阈值 `5` | PG 升级测试与默认单测通过 |
| 性能 | 买家列表与详情零额外 RPC，仅增加单次同库轻量行读取 | 仅访问 `blade_commerce_shop_policy` 按 `tenant_id` 唯一索引查询 |
| 样式与响应式 | 设置面板及卡片标签适配 `1440px`、`1024px`、`375px` 与浅色/深色/自定义主色 | `pnpm run style-audit` 0 违规 |

### 9.2 数据与接口影响

| 影响项 | 是否涉及 | 需求层说明 | 关联设计 |
| --- | :---: | --- | --- |
| 新增/修改数据实体 | 是 | `blade_commerce_shop_policy` 新增 2 列 | [数据库设计](../database/DB-REQ-2026-044-commerce-stock-display-policy.md) |
| 新增/修改 API | 是 | 新增 `SaveShopStockDisplayPolicy`；扩展 `ShopPolicy`、`SKU`、`GetBuyerShopPolicy` | [详细设计](../design/DESIGN-REQ-2026-044-commerce-stock-display-policy.md) |
| 历史数据处理 | 否 | 新列使用 `NOT NULL DEFAULT`，存量记录自动回填 `'exact'` 与 `5` | [数据库设计](../database/DB-REQ-2026-044-commerce-stock-display-policy.md) |
| 配置或部署变化 | 否 | 沿用现有服务与权限种子，无需修改 Nacos 或新增权限菜单 | 不涉及 |
| 外部依赖 | 否 | 不新增第三方库 | 不涉及 |

---

## 10. 评审与变更

### 10.1 需求评审清单

- [x] 摘要、目标、非目标和范围已明确。
- [x] 用户故事可在目标迭代内完成。
- [x] 业务流程图与功能需求一致，并包含主要失败分支。
- [x] 每项 Must 需求都有可测试的验收标准（`AC-001`~`AC-010`）。
- [x] 业务规则、状态和异常行为不存在明显冲突。
- [x] 认证要求和数据归属已明确（复用现有设置与货架权限，不新增权限码）。
- [x] 数据库、API、工单影响已识别并建立对应设计文档。

### 10.2 评审结论

| 评审领域 | 结论 | 评审人 | 日期 | 条件/备注 |
| --- | --- | --- | --- | --- |
| 产品范围 | 已确认（4 项口径） | 用户 | `2026-12-06` | 模式 2 选、3 档位、阈值可配、租户级统一 |
| 技术可行性 | 待评审 | 待指定 | `2026-12-06` | 设计阶段完成 |
| 测试可验收性 | 待评审 | 待指定 | `2026-12-06` | `AC-001`~`AC-010` 已就绪 |

### 10.3 变更记录

| 日期 | 版本 | 变更内容 | 原因 | 影响范围 | 修改人 |
| --- | --- | --- | --- | --- | --- |
| `2026-12-06` | `0.1` | 初稿：明确 2 模式、3 档提示、自定义阈值、租户统一设置及防反推约束 | 商城买家端库存展示精细化管控 | Commerce、Gateway、Saber | Antigravity |
| `2026-12-06` | `0.2` | 同步双仓开发与工程自动化验证完成状态、关联测试文档 `TEST-REQ-2026-044`，并将并发版本冲突码统一对齐实际 `48205`（`CommerceConflict`） | `BE-01`~`BE-03` 与 `FE-01`~`FE-04` 全部落地并通过门禁，待目标环境人工验收 | 需求文档、测试文档与索引 | Antigravity |
