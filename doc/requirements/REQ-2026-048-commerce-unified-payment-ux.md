# 商城统一支付平台、全端人民币元计价与买卖体验重构需求文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 需求名称 | 商城统一支付平台、全端人民币元计价与买卖体验重构 |
| 需求编号 | `REQ-2026-048` |
| 文档版本 | `0.2` |
| 所属模块 | Commerce、System、Desk、Gateway、Saber |
| 目标版本/迭代 | 单期全量交付（`BE-01`~`BE-06` 与 `FE-01`~`FE-07` 开发与自动化门禁推进中，待联调环境验收） |
| 文档状态 | 开发中 |
| 产品负责人 | 待指定 |
| 技术负责人 | Antigravity |
| 创建日期 | `2026-12-06` |
| 最后更新日期 | `2026-12-07` |
| 关联事项 | [需求索引](../requirements-index.md) · [数据库设计](../database/DB-REQ-2026-048-commerce-unified-payment-ux.md) · [详细设计](../design/DESIGN-REQ-2026-048-commerce-unified-payment-ux.md) · [测试文档](../test/TEST-REQ-2026-048-commerce-unified-payment-ux.md) · [工单总计划](../../../go-blade/.scratch/commerce-unified-payment-ux/plan.md) · [工程规格](../../../go-blade/.scratch/commerce-unified-payment-ux/spec.md) · [在线直付基础需求](REQ-2026-046-commerce-direct-pay.md) · [卡密交付升级需求](REQ-2026-047-commerce-card-delivery-v2.md) · 交互视觉原型 `commerce-redesign-prototype.html` |

---

## 2. 摘要与目标

### 2.1 摘要

尽管 `REQ-2026-046` 已落地底层直付与部分余额词条改造，当前商城仍存在四项突出产品割裂：其一，支付开关、商户绑定、充值规则深嵌在「商城设置」子项内，且无法在统一平台中同时掌控**站内余额支付、微信支付、支付宝**三种方式的启停、排序、默认推荐与组合抵扣策略；其二，全站输入表单仍残留「积分」「余额单位」「150 分 = ¥1.50」及可配汇率 `points_per_yuan`，与买家感知的 `¥X.XX` 人民币心智严重冲突；其三，动态路由与 `route.ts` 残留「积分商城」「商品兑换」「我的积分」，买家端与运营端菜单混置在同一二级列表且买家购买流程需要二次点击、文案偏研发术语（如“兜底转余额”）；其四，运营端遇到缺货商品或售后审核时缺少一键补货与闭环联动。本需求在不改写存量历史金额/余额数值（零迁库换算）的前提下，构建**双栏菜单体系、全局统一支付平台、全端人民币元计价输入、买家货架降噪一步付、运营快捷补货与去研发化文案重构**。

### 2.2 需求目标

1. **建立职责清晰的商城双栏菜单**：将单一混杂菜单拆分为面向买家的「在线商城」（`商城选购`、`我的订单`、`我的余额`）与面向运营的「商城运营」（`商品管理`、`卡密库存`、`订单与售后`、`用户余额`、`统一支付平台`、`账目对账`、`充值优惠码`、`商城设置`），同时保证纯买家不显示空的运营目录、纯运营不显示空的买家目录，所有历史路由与权限码 100% 向后兼容。
2. **建设独立「统一支付平台」**：恢复 `/commerce/payment-settings` 为「商城运营」下的独立一级模块，统一管理全局租户级的 `BALANCE`（站内余额）、`WECHAT`（微信支付）、`ALIPAY`（支付宝）三种支付方式启停、展示顺序、默认推荐方式（`AUTO` / 指定方式）、余额优先抵扣组合开关（`combo_pay_enabled`）、直付/充值总开关、收款服务商与充值档位；不做单品级支付覆写。
3. **全站统一人民币元（`¥X.XX`）与零迁移换算**：取消浮动汇率配置 `points_per_yuan`，全平台锁定 `1 元 = ¥1.00 余额`（底层 100 整数分）；管理端定价、行内改价、用户调账、充值档位、优惠码门槛及金额配置全部改为 `¥` 前缀元输入（支持最多 2 位小数，纯 `BigInt` 换算）；存量商品价格、用户账户余额与历史订单底层数值保持原分值不变，不执行 ×100 迁移改写。
4. **买家货架保留一规格一卡片并极致降噪一步下单**：保留「一规格一卡片」横向比价布局，去除卡片上重复出现的“不支持退换”角标及底部“余额差额 / 余额充足”噪音文字；购买弹窗按「统一支付平台」下发的方式与顺序同台渲染支付方式，取消纯余额支付的无谓二次点击确认，实现一步下单直达交付。
5. **面向用户与运营的文案彻底去研发化**：全端消除 `route.ts`、`wel.ts`、`common.ts`、`commerce.ts` 及服务端配置描述中的「积分」「兑换」「余额单位」「单位：分」残留；面向买家的 `FALLBACK_CREDITED` 展示与 `Desk` 定向通知统一改写为更通俗的 **「未成交已转余额」**；「商城设置」隐藏「缓存 30s」「权威校对」「lock_version」等研发内部术语。
6. **打通卖家高频运营闭环**：商品管理卡密商品支持原地弹出「导入卡密」并自动预选告警 SKU，SKU 展开行操作列支持直达「卡密库存」定位对应规格，优化「商城设置」聚焦商品服务开关、默认使用须知与库存展示策略，提升日常运维效率。

### 2.3 非目标

- **不做单品级支付方式覆写**：支付方式启停、排序与默认方式严格由租户级「统一支付平台」全局统一控制，不在商品/SKU 表单新增支付通道开关。
- **不做存量历史数据 ×100 数值换算**：默认认定存量 `points_price`、`available`、`total_points` 已等价为底层整数分，禁止批处理改写历史资金与商品数据。
- **不将货架退回多规格折叠卡片**：明确保留买方货架「一规格一卡片」平铺比价规范，不回退到聚合单卡。
- **不引入多商品购物车合单支付**：延续单品单单的清晰履约边界。
- **不改写数据库存量内部枚举常量**：`asset_type = 'POINTS'`、`settlement_method = 'POINTS'`、`FALLBACK_CREDITED`、既有权限码 `commerce:*` 及接口路径契约保持向后兼容。

---

## 3. 用户故事与范围

### 3.1 用户故事

| 故事编号 | 优先级 | 用户故事 | 典型场景 | 依赖 |
| --- | --- | --- | --- | --- |
| `US-001` | Must | 作为商城支付配置运营，我希望在独立的「统一支付平台」一处管理余额、微信、支付宝三种支付方式的启停、展示顺序、默认方式与组合支付开关，以便全局掌控收银台呈现而不受商品配置干扰。 | 运营在「统一支付平台」将支付宝上移至微信前、设推荐为微信或余额优先，保存后买家端弹窗立即按新顺序展示。 | 无 |
| `US-002` | Must | 作为商城运营人员，我希望商品定价、行内改价、用户余额调整、充值档位和优惠码门槛全部直接以人民币「元」输入并显示 `¥X.XX`，取消可配汇率，以便不再心算“150 分 = 1.50 元”。 | 运营在商品列表行内输入 `19.9` 保存，买家端直接展示 `¥19.90`，无需再填 `1990`。 | 无 |
| `US-003` | Must | 作为商城买家，我希望在「商城选购」货架卡片上依然可以按每个规格直观对比价格，同时去掉反复刷屏的“不支持退换”和“余额差额”字样，点击下单时余额够直接一步支付成交。 | 买家在货架一眼对比不同规格的价格与库存，点开 `¥19.90` 卡片确认余额充足后点击「余额支付 ¥19.90」直接出卡密。 | `US-001` |
| `US-004` | Must | 作为遇到直付抢光或价格变动的买家，我希望通知与订单页面用直白的「未成交已转余额」告知我原因与后续选项，而不是让人困惑的“兜底转余额”等研发术语。 | 两名用户抢最后 1 份卡密失败的一方收到「下单未成交 · 实付 ¥19.90 已转入您的余额」通知与清晰的重选/退款入口。 | `US-001` |
| `US-005` | Must | 作为普通买家和运营人员，我希望登录侧边栏能明确区分「在线商城」与「商城运营」，买家只看到购买、订单、余额，不会看到空目录或“积分商城/商品兑换”旧标题。 | 仅具备购买权限的买家登录系统，侧边栏仅出现「在线商城（商城选购 / 我的订单 / 我的余额）」。 | 无 |
| `US-006` | Must | 作为商城商品与库存运营，我希望在「商品管理」点击卡密商品「补卡密」时直接在当前页弹出补货窗口并自动预选告警 SKU，同时支持从 SKU 展开行直达「卡密库存」查看明细，减少跨页筛选查找时间。 | 运营点击卡密商品操作列「补卡密」，原地弹出导入卡密弹窗并自动预选缺货/低库存告警 SKU；也可从展开行点击「查看库存」直达「卡密库存」对应规格。 | `US-005` |
| `US-007` | Should | 作为商城设置管理员，我希望支付设置独立迁出后，「商城设置」只聚焦交易策略、默认使用须知与库存展示策略，并移除“缓存 30s / lock_version / 权威校对”等研发词汇。 | 管理员进入「商城设置」，只见业务开关、须知编辑器与库存模式设置，提示信息通俗易懂。 | `US-001` |
| `US-008` | Should | 作为运营人员，我希望充值档位不再展示令人费解的“兑换比例/积分”，而是直接配置「实付金额（元）+ 额外赠送余额（元）= 到账总额（元）」。 | 运营创建“充 ¥100 送 ¥10”档位，系统自动校验实付 > 0 且赠送 >= 0 并以人民币元直观核对。 | `US-002` |

### 3.2 范围内

1. **双栏菜单重组与按角色路由隔离**：升级迁移脚本新增「商城运营（`/commerce-ops`）」，恢复 `/commerce/payment-settings` 独立入口，保留 `/commerce` 作为「在线商城」；升级 `SystemServer.GetUserRoutes` 路由过滤与目录自动装配逻辑。
2. **统一支付平台策略模型与 API**：新增 `blade_commerce_payment_policy` 表与对应 gRPC/HTTP 契约，支持 `balance_pay_enabled`、`balance_pay_sort`、`combo_pay_enabled`、`default_method` 及跨渠道统一排序 `ReorderPaymentMethods`。
3. **固定 `1 元 = ¥1.00 余额` 收口与订单拦截**：自定义充值规则锁定 `points_per_yuan = 100`，充值档位满足 `points >= amount_fen`；订单 `Redeem` 与 `CheckoutDirectPurchase` 严格校验 `balance_pay_enabled` 与 `combo_pay_enabled`。
4. **前端全端元输入工具与表单升级**：抽象纯 `BigInt` `money.ts` 元/分转换原语，升级商品、SKU、用户调账、充值档位、自定义充值及优惠码所有金额输入为人民币元输入框。
5. **买家选购货架与一步收银台升级**：保持一规格一卡片，移除货架卡片噪音标签；收银台按统一支付平台排序与开关同台渲染并取消纯余额二次点击确认。
6. **卖家补货联动、商城设置瘦身与全端去研发化文案**：清理 `route.ts` / `wel.ts` / `common.ts` / `commerce.ts` / `Desk` 通知与后端设置描述中的旧积分、研发术语和“兜底”文案。

### 3.3 范围外

| 事项 | 原因 | 后续安排 |
| --- | --- | --- |
| 商品/SKU 级别覆盖全局支付方式 | 会导致收银台规则碎片化且增加运营理解成本 | 不规划，坚持全局统一支付平台 |
| 存量商品/余额/订单金额批处理 ×100 | 历史数据底层已按整数分存储，改写将导致资金翻百倍事故 | 不规划 |
| 多商品合并购物车结算 | 需重做多SKU拆单、部分退款与并发锁架构 | 另行立项 |
| 货架改为按SPU聚合单卡 | 不利于买家直接对比多规格单价与库存 | 坚持一规格一卡片 |

---

## 4. 业务流程

### 4.1 流程说明

- **前置条件**：
  - 运营具备 `commerce:payment:settings:edit` 权限可在「统一支付平台」调整全局支付策略；
  - 买家已登录并具备 `commerce:shop:redeem` 权限，在「在线商城 -> 商城选购」浏览商品；
- **触发入口**：
  1. 运营侧：左侧导航 `商城运营 -> 统一支付平台`（`/commerce/payment-settings`）；`商城运营 -> 商品管理` 点击卡密商品「补卡密」原地弹出导入窗口并自动预选告警 SKU（或从 SKU 展开行点击「查看库存」直达 `卡密库存`）；
  2. 买家侧：左侧导航 `在线商城 -> 商城选购`（`/commerce/shop`）点击任意规格卡片打开购买弹窗；
- **最终结果**：
  - 运营保存支付方式开关/排序/组合策略后，买家端新打开的购买弹窗立即按最新全局策略呈现；
  - 买家选好规格与支付方式后一步下单：纯余额单直接原子成交交付；纯直付或余额组合付原地弹出收银码，成交即刻交付，未成交则安全转入余额并给出「未成交已转余额」清晰指引。

### 4.2 业务流程图

~~~mermaid
flowchart TD
    subgraph Ops["商城运营 · 统一支付平台"]
        O1([配置 余额/微信/支付宝 启停与排序]) --> O2[设置默认推荐方式与组合抵扣开关]
        O2 --> O3[配置服务商凭据/回调地址/充值档位]
        O3 --> O4[(保存 blade_commerce_payment_policy<br/>与 payment_binding)]
    end

    subgraph Buyer["在线商城 · 买家选购与一步付款"]
        B1([货架一规格一卡片比价]) --> B2[点击打开购买弹窗, 拉取 GetDirectPayOptions]
        B2 --> B3{可用支付方式列表}
        B3 -->|仅余额开启且足额| B4[展示 余额支付 ¥X.XX]
        B3 -->|微信/支付宝开启| B5[按平台排序同台展示渠道 + 受控组合抵扣]
        B3 -->|全关闭或余额不足且直付关闭| B6[拦截支付并提示开通方式或前往充值]

        B4 --> B7[点击「余额支付」一步直接提交]
        B7 -->|校验 balance_pay_enabled = true| B8[原子扣款并立即交付卡密/资料/VPN]

        B5 --> B9[选择微信或支付宝, 可选组合抵扣]
        B9 -->|校验 direct_pay_enabled 与 combo_pay_enabled| B10[原地渲染扫码/跳转收银台]
        B10 --> B11{渠道实收重检}
        B11 -->|库存/价格/余额校验通过| B8
        B11 -->|售罄/改价/冲突| B12[状态 FALLBACK_CREDITED<br/>通知: 未成交已转余额 ¥X.XX<br/>支持重选商品或申请原路退款]
    end

    O4 -.->|实时生效| B2
~~~

### 4.3 异常与替代流程

| 编号 | 触发条件 | 系统行为 | 用户提示 | 数据是否改变 |
| --- | --- | --- | --- | :---: |
| `EX-001` | 运营在「统一支付平台」关闭了「站内余额支付」，买家提交纯余额支付 | 后端 `order.Redeem` 实时读取权威策略并返回业务错误码 `48237` | 弹窗提示「当前暂不支持使用站内余额购买，请选择其他支付方式」并刷新可用选项 | 否 |
| `EX-002` | 运营在「统一支付平台」关闭了「余额组合支付」，买家传入 `use_balance = true` 提交直付单 | 前端隐藏组合抵扣勾选；若绕过前端直接请求，后端 `CheckoutDirectPurchase` 返回 `48238` 拦截 | 提示「当前暂不支持余额组合抵扣，请直接使用在线支付」 | 否 |
| `EX-003` | 运营保存档位时设置 `到账总额(分) < 实付金额(分)`，或尝试设置非 `100` 的 `points_per_yuan` | 服务端返回参数校验错误并拒绝保存 | 页面表单校验提示「到账金额不能低于实付金额」「当前固定按 ¥1.00 = ¥1.00 余额入账」 | 否 |
| `EX-004` | 买家直付实收确认时商品已被抢光或改价/下架 | 现金安全留存余额账户，意图单记为 `FALLBACK_CREDITED`，发工作台定向通知 | 弹窗与通知展示「下单未成交，实付 ¥X.XX 已自动转入您的余额」，提供重选与退款入口 | 是（实收转余额） |
| `EX-005` | 历史用户浏览器收藏或打开 `/commerce/settings?section=payment-routing` | 路由守卫或 `settings.vue` 自动重定向到 `/commerce/payment-settings?tab=routing`（按权限校验） | 无报错无缝跳转至「统一支付平台」对应页签 | 否 |
| `EX-006` | 仅拥有买家权限（`commerce:shop:view`）或仅拥有运营权限（`commerce:catalog:view`）的用户登录 | `GetUserRoutes` 仅下发其拥有至少一个可见叶子菜单的顶级分组（`/commerce` 或 `/commerce-ops`） | 侧边栏不出现空白分组目录 | 否 |
| `EX-007` | 商品行内改价或调账表单输入超过 2 位小数、负数或非法字符 | 前端 `yuanTextToFen` 即时校验拦截，禁止提交非法字符串 | 表单高亮提示「请输入正确的人民币金额（最多两位小数）」 | 否 |
| `EX-008` | 运营在「商品管理」无 `commerce:inventory:import` 权限查看卡密商品，或只读账号携带 `?productId=...&skuId=...&action=import` 访问「卡密库存」 | 主表与展开行隐藏「补卡密」动作；只读账号访问带参库存页时仅允许只读查看 | 仅具备导入权限时支持就地补货或弹出导入模态框 | 否 |
| `EX-009` | 运营尝试在「统一支付平台」同时关闭所有 3 种支付方式并开启默认方式冲突 | 保存允许停用全部直付渠道，但若指定 `default_method` 为已关闭方式则返回校验错误 | 提示「默认推荐方式必须处于启用状态或设为智能推荐」 | 否 |
| `EX-010` | 存量非 `points_per_yuan = 100` 的旧租户规则记录首次在改造后加载 | 后端在 `GetPaymentSettings` 与保存自定义规则时自动以固定 `100` 对齐展示并覆盖旧比例 | 页面提示「汇率已统一锁定为人民币元计价（¥1.00 = ¥1.00 余额）」 | 仅显式保存时更新 |

---

## 5. 功能需求与验收标准

### 5.1 REQ-001 双栏商城菜单重构与按权可达性隔离

#### 5.1.1 需求说明
- 关联用户故事：`US-005`
- 优先级：Must
- 触发入口：用户登录初始化导航菜单（`GetUserRoutes`）及数据库迁移
- 处理规则：
  1. **保留买家顶层目录 `/commerce`**（菜单名「在线商城」，英文 `Online Mall`，图标 `el-icon-Shop`，排序 `1`），下辖 `商城选购`（`/commerce/shop`, sort=1）、`我的订单`（`/commerce/my-orders`, sort=2）、`我的余额`（`/commerce/my-assets`, sort=3, icon=`el-icon-Wallet`）。
  2. **新增运营顶层目录 `/commerce-ops`**（ID `1123598815738681430`，code `commerceOps`，菜单名「商城运营」，英文 `Commerce Ops`，component `Layout`，图标 `el-icon-Briefcase`，排序 `2`），挂载 `商品管理`（sort=1）、`卡密库存`（sort=2）、`订单与售后`（sort=3）、`用户余额`（sort=4）、`统一支付平台`（ID `1123598815738681408`, `/commerce/payment-settings`, icon=`el-icon-CreditCard`, sort=5）、`账目对账`（sort=6）、`充值优惠码`（sort=7）、`商城设置`（sort=8）。
  3. `/commerce/payment-settings`（`1408`）从 `000016` 的逻辑删除态恢复激活，`commerce_payment_settings_view`（`1401`）与 `commerce_payment_settings_edit`（`1402`）按钮回迁至 `parent_id = 1408`。
  4. `SystemServer.GetUserRoutes` 严格区分 `/commerce/settings`（仅 `commerce:settings:view` 可达）与 `/commerce/payment-settings`（仅 `commerce:payment:settings:view` 可达），并通过 `includeCommerceMenuGroups` 按实际可见叶子菜单动态补齐父目录，禁止下发无子项的空分组。
  5. 迁移脚本幂等更新既有 `blade_role_menu` 与 `blade_top_menu_setting`，保留所有租户既有路径、角色授权边界与权限码。

#### 5.1.2 验收标准
- `AC-001`：Given 仅拥有买家权限（`commerce:shop:view`, `commerce:me:orders`, `commerce:me:assets`）的角色登录，When 加载左侧菜单，Then 仅显示「在线商城」及 3 个子菜单，不显示「商城运营」。
- `AC-002`：Given 仅拥有 `commerce:payment:settings:view` 的支付管理员登录，When 加载左侧菜单，Then 显示「商城运营 -> 统一支付平台」，不显示「商城设置」或空的「在线商城」。
- `AC-003`：Given 仅拥有 `commerce:settings:view` 的商城设置管理员登录，When 访问路由，Then 可访问 `/commerce/settings`，不可直接访问 `/commerce/payment-settings`。

---

### 5.2 REQ-002 全局「统一支付平台」独立模块与策略控制

#### 5.2.1 需求说明
- 关联用户故事：`US-001`
- 优先级：Must
- 触发入口：`商城运营 -> 统一支付平台`（`/commerce/payment-settings`）及历史链接重定向
- 处理规则：
  1. 租户级持久化新增 `blade_commerce_payment_policy` 表记录：`balance_pay_enabled`（默认 `true`）、`balance_pay_sort`（默认 `0`）、`combo_pay_enabled`（默认 `true`）、`default_method`（`AUTO` | `BALANCE` | `WECHAT` | `ALIPAY`，默认 `AUTO`）与乐观锁 `revision`。
  2. 「统一支付平台」页签重组为 4 个工作区：`收款渠道与商户`、`支付方式与策略`（合并平衡余额支付、微信、支付宝启停/排序/默认方式/组合支付开关/直付开关与买家收银台预览）、`充值档位与限额`、`回调地址与安全`；顶部状态条与操作区提供总开关概览与收银台预览。
  3. 提供原子重排接口 `ReorderPaymentMethods`（`POST /blade-commerce/payment/methods/order`），一次事务内同步更新余额排序（`payment_policy.balance_pay_sort`）及绑定渠道排序（`payment_binding.sort`），并发版本校验冲突返回 `48205`。
  4. 若用户从历史路径 `/commerce/settings?section=payment-*` 访问，前端自动无缝重定向至 `/commerce/payment-settings` 对应 Tab。

#### 5.2.2 验收标准
- `AC-004`：Given 管理员在「统一支付平台 -> 支付方式与策略」关闭「站内余额支付」并保存，When 刷新页面与打开买家购买弹窗，Then 弹窗不再展示余额支付选项，直接提交纯余额下单请求返回 `48237`。
- `AC-005`：Given 管理员调整 3 种支付方式顺序为 `WECHAT -> ALIPAY -> BALANCE` 并设默认推荐为 `WECHAT`，When 买家打开任意有货商品购买弹窗，Then 支付方式严格按微信、支付宝、余额顺序排列且默认高亮微信。
- `AC-006`：Given 管理员关闭「允许余额+在线组合抵扣」（`combo_pay_enabled = false`），When 余额不足（如 ¥3.20 买 ¥19.90）的买家打开购买弹窗，Then 不出现“优先抵扣余额”勾选项，强行携带 `use_balance = true` 提交返回 `48238`。
- `AC-007`：Given 用户访问旧书签 `/commerce/settings?section=payment-pricing`，When 进入页面，Then 自动重定向到 `/commerce/payment-settings?tab=pricing`。

---

### 5.3 REQ-003 全站人民币元（`¥X.XX`）输入输出与零迁库兼容

#### 5.3.1 需求说明
- 关联用户故事：`US-002`, `US-008`
- 优先级：Must
- 触发入口：商品管理列表与抽屉、卡密/SKU 编辑器、用户余额调账、充值档位、自定义充值策略、充值优惠码活动弹窗
- 处理规则：
  1. 后端自定义充值政策锁定 `points_per_yuan = 100`，取消前端可编辑“每元对应积分”输入框；`SaveCustomRechargePolicy` 非 `100` 输入时按服务端锁定策略拒绝或规范化（契约明确固定 `100`）；`SaveRechargePackage` 强制校验 `points >= amount_fen`（无反向减扣或贬值配额）。
  2. 充值档位编辑以人民币元为输入单位，支持输入「实付金额（元）」与「额外赠送余额（元）」，自动汇总计算并提交 `amount_fen` 与 `points = amount_fen + bonus_fen`。
  3. 前端新增公共金额转换库 `src/views/commerce/money.ts`：提供 `yuanTextToFen`（`BigInt` 解析最多 2 位小数正数）、`fenToYuanInput`（表单回显）、`formatBalanceMoney`（`¥X.XX`）与 `formatSignedBalanceMoney`（`+¥X.XX` / `-¥X.XX`）。
  4. 升级全量运营价格/金额表单与行内组件（`product-inline-price.vue`、`product-sku-editor-list.vue`、`asset.vue`、`payment-pricing-panel.vue`、`promo-campaign-dialog.vue`、`recharge-dialog.vue`）为 `¥` 前缀元输入，发送前转换为整数分提交给后端。
  5. **零存量迁移**：数据库不执行任何历史金额 ×100 批处理，既有的 `1980` 数值即原样展示为 `¥19.80`。

#### 5.3.2 验收标准
- `AC-008`：Given 商品管理中商品原价格为 `1980`（代表 ¥19.80），When 打开商品列表或编辑抽屉，Then 行内与表单均显示 `19.8`（列表中格式化为 `¥19.80`），输入 `25.5` 并保存后请求体发送 `"2550"` 且页面即时显示 `¥25.50`。
- `AC-009`：Given 运营在「用户余额」给买家增加 `50` 元，When 填写 `50` 或点击快捷胶囊 `¥50.00` 提交，Then 后端入账 `5000` 分，账本与余额概览显示 `+¥50.00`。
- `AC-010`：Given 运营新增充值档位“充 ¥100 送 ¥10”，When 填写实付 `100`、额外赠送 `10` 保存，Then 发送 `amount_fen = "10000"`, `points = "11000"`，卡片直观显示“实付 ¥100.00 · 赠送 ¥10.00 · 到账 ¥110.00”。

---

### 5.4 REQ-004 买家货架保留一规格一卡片、去噪与一步收银

#### 5.4.1 需求说明
- 关联用户故事：`US-003`
- 优先级：Must
- 触发入口：「在线商城 -> 商城选购」（`/commerce/shop`）
- 处理规则：
  1. `shop-product-card.vue` 严格保留「一规格一卡片」横向比价粒度；每张卡片精简展示：封面/交付类型、类目与库存/可用角标、标题/简介、亮点或精简规格行、价格 `¥X.XX` 与单一主按钮。
  2. 移除货架卡片上每张重复展示的「不支持退换 / 支持退换」标签（退换规则保留在购买弹窗内显式提示）以及卡片底部「余额差额 ¥X.XX / 余额充足」噪音文字。
  3. 购买弹窗 `shop-redemption-modal.vue` 按 `GetDirectPayOptions` 返回的 `balance_pay_enabled`、`combo_pay_enabled`、`default_method`、`ordered_methods` 同台排序展示可用方式，并自动选中推荐默认方式；当 `combo_pay_enabled = true` 且 `0 < available < total` 时默认勾选组合抵扣，否则隐藏或禁用。
  4. **纯余额支付一步直达**：取消原有点击「确认购买」后再点第二次「确定扣款」的 `confirming` 二次状态机，点击主按钮「立即使用余额支付 ¥X.XX」即直接发起 `Redeem` 成交请求（VPN 套餐换档/风险冲突仍保留专门前置确认校验）。

#### 5.4.2 验收标准
- `AC-011`：Given 某卡密商品有 3 个在售规格，When 买家进入「商城选购」，Then 货架上平铺展示 3 张可横向对比价格与库存的卡片，卡片本身不出现“不支持退换”角标和“余额差额”文案。
- `AC-012`：Given 买家余额充足且统一支付平台允许余额支付，When 打开商品购买弹窗并选择余额支付，Then 点击一次「立即支付 ¥X.XX」主按钮即直接完成扣款下单并切入交付使用视图，无需二次点击确认按钮。
- `AC-013`：Given 系统仅开启支付宝直付且关闭余额支付，When 买家打开商品弹窗，Then 仅显示支付宝支付，不出现余额支付选项。

---

### 5.5 REQ-005 面向用户与运营文案彻底去研发化与「未成交已转余额」清晰指引

#### 5.5.1 需求说明
- 关联用户故事：`US-004`, `US-007`
- 优先级：Must
- 触发入口：全端双语词条、`Desk` 兜底通知、订单/账本详情、「商城设置」页面
- 处理规则：
  1. 彻底清理 `Saber/src/lang/locales/{zh-cn,en}/{commerce,route,wel,common}.ts` 与 `go-blade/api/proto/commerce/v1/{payment_settings,settings}.go` 中残留的「积分 / 积分商城 / 商品兑换 / 我的积分 / 余额单位 / 单位：分 / 兑换订单」。
  2. 将面向买家的 `FALLBACK_CREDITED` 展示与工作台通知标题/正文统一改写为 **「未成交已转余额」**（中文：`下单未成交 · 实付 ¥X.XX 已转入您的余额`；英文：`Credited to Balance (Not Fulfilled)`），内部状态枚举值 `FALLBACK_CREDITED` 保持不变。
  3. 「商城设置」页面（`settings.vue`、`commerce-sales-switches.vue`、`commerce-exchange-policy.vue`）去除“缓存 30s / 权威校对 / lock_version v1”等研发词汇暴露，改为“刷新最新状态”“版本 v1”“已同步”等业务化表达。

#### 5.5.2 验收标准
- `AC-014`：Given 执行全局全文扫描，When 检查 `Saber/src/lang/locales/zh-cn/commerce.ts`、`route.ts`、`wel.ts` 与界面可见文本，Then 不再包含面向上线用户的「积分」「余额单位」「单位：分」「权威校对」「缓存 30s」「lock_version」字样。
- `AC-015`：Given 直付订单触发 `FALLBACK_CREDITED`，When 买家查看「我的订单 → 直付/未支付记录」、「我的余额 → 余额明细」及工作台收件箱，Then 均展示「未成交已转余额」与清晰的「重新选购」及「申请原路退款」按钮。

---

### 5.6 REQ-006 卖家快捷补货与订单/退款闭环优化

#### 5.6.1 需求说明
- 关联用户故事：`US-006`
- 优先级：Should
- 触发入口：`商城运营 -> 商品管理`、`卡密库存`、`订单与售后`
- 处理规则：
  1. 「商品管理」主表操作列与卡密 SKU 展开行右侧操作列均统一提供就地「补卡密」入口（校验 `commerce:inventory:import` 权限），点击原地打开共享 `CardImportDialog`；主表点击时自动优先预选零库存或低库存告警 SKU，展开行操作列同时保留「查看库存」直达 `/commerce/inventory?sku_id=...`。
  2. `inventory.vue` 仍完整兼容 `?productId=&skuId=&action=import` 深链参数，自动定位目标规格并直接拉起「导入卡密」弹窗；补货完成后保持在当前上下文展示最新可售库存。
  3. 「订单与售后」保持主商品订单、收款记录、退款审核三页签联动，并优化筛选区默认收齐与快捷筛选体验，统一以人民币元呈现资金构成（余额扣款 / 现金实付 / 应退现金）。

#### 5.6.2 验收标准
- `AC-016`：Given 具备 `commerce:catalog:view` 与 `commerce:inventory:import` 权限的运营点击卡密商品操作列或 SKU 展开行操作列的「补卡密」，When 在主表触发补货，Then 原地弹出「导入卡密」弹窗并自动优先预选零库存/低库存告警 SKU；When 点击展开行「查看库存」或携带 `?productId=&skuId=&action=import` 打开「卡密库存」，Then 自动筛选选中目标 SKU（含 `action=import` 时自动弹出导入弹窗）。
- `AC-017`：Given 运营在卡密导入弹窗完成补货提交，When 返回「商城选购」，Then 原售罄卡片恢复可购状态。

---

### 5.7 REQ-007 ADR 与平台规范文档同步

#### 5.7.1 需求说明
- 优先级：Should
- 处理规则：
  1. 为 `go-blade/docs/adr/0003-commerce-points-first.md` 与 `0004-commerce-points-recharge.md` 补充 `Superseded-By / 演进说明` 头部与章节注释，明确积分心智已正式演进为「站内人民币余额 + 全局统一支付平台（1:1 整数分，无浮动汇率）」的 `REQ-2026-046` + `REQ-2026-048` 架构契约，避免后续开发者被旧 ADR 误导。

#### 5.7.2 验收标准
- `AC-018`：Given 开发者查阅 `go-blade/docs/adr/0003-*.md` 与 `0004-*.md`，Then 顶部可见明确的演进状态说明并指向当前正式契约。

---

## 6. 业务规则与状态

### 6.1 业务规则

| 规则编号 | 规则 | 适用范围 | 违反时行为 |
| --- | --- | --- | --- |
| `BR-001` | 全站定价与余额唯一内部基准为人民币整数分（`¥1.00 = 100 分`），`custom_recharge_policy.points_per_yuan` 固定为 `100`。 | 商品定价、调账、充值、直付、对账 | 后端拒绝非 `100` 汇率或非法小数 |
| `BR-002` | 充值档位必须满足 `points >= amount_fen > 0`（赠送金额 `points - amount_fen >= 0`）。 | `SaveRechargePackage` | 返回参数错误 |
| `BR-003` | 统一支付平台策略 `balance_pay_enabled` 控制纯余额买单入口，关闭时不影响已成交订单与运营人工余额调账/退款冲正。 | `order.Redeem`、买家收银台 | 返回 `48237` |
| `BR-004` | `combo_pay_enabled` 独立控制是否允许 `use_balance = true` 发起余额+在线组合直付；关闭后仍允许纯在线直付（`use_balance = false`）或纯余额支付。 | `CheckoutDirectPurchase`、收银台 | 返回 `48238` |
| `BR-005` | `default_method` 允许值为 `AUTO` / `BALANCE` / `WECHAT` / `ALIPAY`；选择具体方式时该方式当前必须为启用状态（或保存时拦截）。 | `SavePaymentSettings(PLATFORM_POLICY)` | 返回参数/业务校验错误 |
| `BR-006` | `blade_commerce_payment_policy` 若尚无租户记录，按安全默认视图读取（`balance_pay_enabled=true, balance_pay_sort=0, combo_pay_enabled=true, default_method='AUTO', revision='0'`）。 | 配置读取与选项下发 | 零迁移兼容默认可用 |
| `BR-007` | 菜单隔离规则：`commerce` 与 `commerce-ops` 下仅当角色拥有至少一个对应分类页的访问权时才向前端下发父级布局目录。 | `SystemServer.GetUserRoutes` | 不下发空目录 |
| `BR-008` | 存量商品价格、余额与订单金额不做 ×100 批处理迁移。 | 迁移 `000028` 与数据修复 | 严禁触发金额翻倍 |
| `BR-009` | 面向买家的 `FALLBACK_CREDITED` 统一呈现「未成交已转余额」，底层状态码保持 `FALLBACK_CREDITED`。 | 前端与 `Desk` 通知 | 不暴露研发内部术语 |

---

## 7. 认证与访问边界

- **买家能力**：
  - 查看与选购：继续沿用 `commerce:shop:view`、`commerce:shop:redeem`、`commerce:me:orders`、`commerce:me:delivery`、`commerce:me:assets`、`commerce:me:recharge`。
  - 未配置「商城运营」子菜单的纯买家，侧边栏不可见任何 `/commerce-ops` 项。
- **运营管理能力**：
  - 「统一支付平台」（`/commerce/payment-settings`）：恢复由 `commerce:payment:settings:view` 控制菜单与路由可达性，`ReorderPaymentMethods` 与 `SavePaymentSettings` 仅允许具备 `commerce:payment:settings:edit` 精确权限的角色执行，沿用全租户范围授权且严禁 `*` 通配符或超管绕过。
  - 「商城设置」（`/commerce/settings`）：恢复仅由 `commerce:settings:view` 控制可达性，修改由 `commerce:settings:edit` 控制。
  - 「补卡密 / 快捷补货」：主表与展开行就地弹窗及 `inventory.vue` 深链导入均在前端与服务端分别校验 `commerce:inventory:import` 权限。

---

## 8. 依赖、风险与变更记录

### 8.1 风险与对策

| 风险 | 影响 | 缓解对策 |
| --- | --- | --- |
| 已有角色仅授权了 `1000`（旧商城父菜单）未授权新增的 `1430`（商城运营） | 升级后运营登录看不到运营子菜单 | 在 `000028` 迁移中自动为已持有任一运营页面/按钮角色及对应顶部菜单幂等补齐 `1430` 与 `1408`，并在 `GetUserRoutes` 做目录自动兜底装配 |
| 存量自定义充值策略曾配过非 100 汇率 | 与固定元计价冲突 | 读取和保存均规范/锁定为 `100`，并在 UI 上明确标示为 `¥1.00 = ¥1.00 余额` |
| 前端多处人民币元输入框并发提交浮点误差 | 出现 1 分钱偏差 | 全端统一使用基于纯整数字符串的 `BigInt` 解析工具 `yuanTextToFen` 并配套单测 |

### 8.2 变更记录

| 版本 | 日期 | 作者 | 变更摘要 |
| --- | --- | --- | --- |
| `0.1` | `2026-12-06` | Antigravity | 初稿编写：完成双栏菜单、统一支付平台、全端元计价、货架降噪一步付、去研发化文案及快捷补货闭环需求整理 |
| `0.2` | `2026-12-06` | Antigravity | 进入开发与自动化门禁验证阶段：关联 `TEST-REQ-2026-048`，状态同步为“开发中” |
| `0.3` | `2026-12-07` | Antigravity | 同步 `US-006` / `REQ-006` / `AC-016`：商品主表与展开行操作列统一就地「补卡密」自动预选告警 SKU，展开行保留「查看库存」直达，`inventory.vue` 保留深链参数兼容 |
