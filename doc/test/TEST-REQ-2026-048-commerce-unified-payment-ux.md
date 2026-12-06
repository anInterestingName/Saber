# 商城统一支付平台、全端人民币元计价与买卖体验重构测试文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 测试编号 | `TEST-REQ-2026-048` |
| 关联需求 | [REQ-2026-048](../requirements/REQ-2026-048-commerce-unified-payment-ux.md) |
| 关联数据库设计 | [DB-REQ-2026-048](../database/DB-REQ-2026-048-commerce-unified-payment-ux.md) |
| 关联详细设计 | [DESIGN-REQ-2026-048](../design/DESIGN-REQ-2026-048-commerce-unified-payment-ux.md) |
| 需求索引 | [需求索引](../requirements-index.md) |
| 测试负责人 | 待指定 |
| 文档状态 | 待执行 |
| 测试日期 | 待执行 |
| 文档版本 | `0.1` |
| 创建日期 | `2026-12-06` |
| 最后更新日期 | `2026-12-06` |
| 前后端版本 / 提交 | 待执行（联调环境执行时登记实际 `go-blade` 与 `Saber` 提交号） |

---

## 2. 测试范围

- **测试目标**：验证 `REQ-2026-048` 在目标联调与真实数据库环境中的菜单权限隔离、统一支付平台策略编排与服务端拦截、全端人民币元（`¥`）零迁移换算与 `BigInt` 精度、买家货架降噪与一步下单、全端去研发化文案及快捷补货闭环的端到端正确性与兼容性。
- **测试范围**：
  - **Saber 前端页面与组件**：
    - 双栏菜单、路由与语言包：`src/router/menu.ts`、`src/router/views/index.ts`、`src/lang/locales/{zh-cn,en}/{route,wel,common,commerce}.ts`
    - 买家端：`/commerce/shop`（`shop.vue`、`shop-product-card.vue`、`shop-redemption-modal.vue`）、`/commerce/my-orders`（`my-orders.vue`、`direct-purchase-list.vue`）、`/commerce/my-assets`（`my-assets.vue`、`ledger.vue`、`recharge-dialog.vue`、`recharge-offer-picker.vue`）
    - 运营端：`/commerce/payment-settings`（`payment-settings.vue`、`payment-configuration.vue`、`payment-routing-panel.vue`、`payment-pricing-panel.vue`、`payment-buyer-preview.vue`）、`/commerce/settings`（`settings.vue`、`commerce-sales-switches.vue`、`commerce-exchange-policy.vue`、`commerce-stock-display.vue`）、`/commerce/catalog`（`catalog.vue`、`product.vue`、`product-inline-price.vue`、`product-sku-editor-list.vue`、`product-sku-expand.vue`）、`/commerce/inventory`（`inventory.vue`）、`/commerce/points`（`asset.vue`）、`/commerce/promo-codes`（`promo-codes.vue`、`promo-campaign-dialog.vue`）、`/commerce/orders`（`orders.vue`）
  - **go-blade 后端、网关与数据库迁移**：
    - 数据库迁移：`000028_commerce_unified_payment_ux.up.sql`（`blade_commerce_payment_policy`、菜单与角色/顶部导航幂等补齐）
    - System 路由：`GetUserRoutes` 双栏容器条件装配（`includeCommerceMenuGroups`）与 `/commerce/payment-settings`、`/commerce/settings` 权限解耦
    - Commerce 接口：`GetPaymentSettings`、`SavePaymentSettings(scope="PLATFORM_POLICY")`、`ReorderPaymentMethods`（`POST /blade-commerce/payment/methods/order`）、`GetDirectPayOptions`、`Redeem`（`48237` 拦截）、`CheckoutDirectPurchase`（`48238` 拦截）、`SaveCustomRechargePolicy`（`points_per_yuan=100` 锁定）、`SaveRechargePackage`（`points >= amount_fen` 校验）
    - Desk 通知与 ADR 文档：`DIRECT_PURCHASE_FALLBACK`「未成交已转余额」文案及 `go-blade/docs/adr/0003-*.md`、`0004-*.md` 演进注释
- **不测试内容**：
  - 修改存量历史余额/价格/订单底层分值（按需求 `BR-008` 严禁执行 ×100 批处理迁移，仅验证存量分值保持原语义、按元展示一致）。
  - 单品级支付方式开关覆写（按需求已明确不做单品级支付控制）。
  - 本次前端自动化脚本（`node --test`、`type-check`、`style-audit`、`i18n-audit`、`test:i18n`、`build`）已在本仓独立执行；目标联调环境的手工端到端用例由测试人员在真实浏览器与数据库环境执行后填报结论。

---

## 3. 测试环境

| 项目 | 内容 |
| --- | --- |
| 前端版本/提交 | 待执行（联调时填写 `Saber` 提交号与构建版本） |
| 后端版本/提交 | 待执行（联调时填写 `go-blade` 提交号、`000028` 迁移状态） |
| 测试地址 | 待准备（部署后的网关与 Saber 管理端 URL） |
| 浏览器 | 待准备（建议桌面 Chrome 最新版 `1440px` / `1024px` 与移动端 `375px`） |
| 测试账号 | 四类独立测试账号/角色（不记录密码与 Token）：① 纯买家角色（仅 `commerce:shop:*`/`commerce:me:*`）；② 通用商城运营（含 `commerce:catalog:*`/`commerce:inventory:*`/`commerce:settings:*`，无支付配置权）；③ 仅支付管理员（含 `commerce:payment:settings:view/edit`）；④ 全权商城运营/租户管理员 |
| 测试数据 | 含存量商品（单/多 SKU 卡密与服务商品，价格与库存均为整数分历史值）、缺货/低库存告警卡密商品、存量用户余额、已有充值档位与优惠码活动、微信/支付宝通道商户及回调开关；执行前先通过 PG `000028` 迁移脚本完成升级或空库初始化 |

---

## 4. 测试用例

> 结果只能填写：`未执行`、`通过`、`失败`、`阻塞`或`不适用`。失败时填写缺陷编号，阻塞或不适用时说明原因。
> 所有修改后台策略或商品库存的用例执行完毕后需恢复初始开关/库存，避免影响同一测试租户下其他用例。

### TC-001 双栏菜单权限隔离与角色/顶部导航幂等回填

- 优先级：P0
- 关联验收标准：`AC-001`, `AC-002`
- 依赖与执行约束：独立验证；不共享登录态，需分别使用纯买家、通用运营、支付管理员三类账号登录；手工浏览器执行（配合网络面板检查 `/blade-system/menu/routes` 返回）
- 前置条件：目标库已完成 `000028` 迁移；准备纯买家账号、通用商城运营账号（持有商品/设置权限但无 `1401/1402`）、已有 `1401/1402` 权限的支付管理员账号各 1 个。
- 测试步骤：
  1. 使用纯买家账号登录 Saber，观察左侧导航栏与顶部导航，并检查浏览器控制台与 `/blade-system/menu/routes` 响应 JSON。
  2. 退出并以通用商城运营账号登录（未授予 `commerce:shop:*` 与 `1401/1402`），观察一级/二级菜单结构与路由可用性。
  3. 退出并以原持有 `1401/1402` 按钮的支付管理员账号登录，观察一级菜单「商城运营」与二级菜单「统一支付平台」。
  4. 手动访问 `#/commerce/payment-settings`（分别用通用运营账号与支付管理员账号）。
- 预期结果：
  1. 纯买家仅见「在线商城」及子菜单「商城选购」「我的订单」「我的余额」，无「商城运营」空目录。
  2. 通用运营仅见「商城运营」（含商品管理、卡密库存、订单与售后、用户余额、账目对账、充值优惠码、商城设置），不见「在线商城」空目录，且菜单列表无「统一支付平台」。
  3. 原持 `1401/1402` 账号自动具备「商城运营 -> 统一支付平台」入口，点击可正常进入 `/commerce/payment-settings`。
  4. 无 `commerce:payment:settings:view` 权限账号直接访问 `/commerce/payment-settings` 时展示无权限结果且 `Network` 零支付配置接口请求；全流程控制台无未捕获报错。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-002 旧书签兼容跳转与「商城设置」聚焦通用运营

- 优先级：P1
- 关联验收标准：`AC-003`
- 依赖与执行约束：可与 `TC-001` 顺序独立执行；需持有 `commerce:settings:view` + `commerce:payment:settings:view` 账号，以及仅持有 `commerce:settings:view` 账号；手工执行
- 前置条件：两个测试账号权限配置完成且已登录 Saber。
- 测试步骤：
  1. 使用同时持有通用设置与支付权限的账号直接在地址栏访问 `#/commerce/settings?section=payment-routing`。
  2. 在「商城设置 -> 销售与履约开关」页签底部查看支付跳板卡并点击管理入口。
  3. 切换为仅持有 `commerce:settings:view`、无支付权限的账号访问 `#/commerce/settings?section=payment-providers&from=bookmark`。
- 预期结果：
  1. 地址栏自动重定向至 `#/commerce/payment-settings?tab=routing` 并停留在「渠道与方式路由」页签，不会发生重定向循环。
  2. 跳板卡引导跳转至 `/commerce/payment-settings`。
  3. 仅通用设置权限账号自动回退至 `?section=general-sales&from=bookmark`（保留非冲突兄弟参数），「商城设置」左侧仅显示「销售与履约开关」「默认使用须知」「库存展示设置」3 项，`Network` 面板 0 次支付配置接口请求。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-003 统一支付平台方式重排、组合抵扣控制与默认推荐

- 优先级：P0
- 关联验收标准：`AC-004`, `AC-006`
- 依赖与执行约束：共享租户支付配置，须在用例结束时还原排序与默认推荐；手工执行
- 前置条件：测试租户已配置并激活微信支付与支付宝收银通道；运营账号具备 `commerce:payment:settings:view` 与 `commerce:payment:settings:edit`；`balance_pay_enabled = true`。
- 测试步骤：
  1. 打开「商城运营 -> 统一支付平台 -> 渠道与方式路由」，确认同屏展示「站内余额」「微信支付」「支付宝」3 张方式卡片。
  2. 点击卡片排序操作将三者顺序调整为 `ALIPAY -> WECHAT -> BALANCE`，观察 `POST /blade-commerce/payment/methods/order` 请求与响应。
  3. 关闭「允许余额优先抵扣在线直付」开关（`combo_pay_enabled = false`），并将「默认推荐方式」设为 `ALIPAY`，点击「保存路由策略」。
  4. 刷新运营页面与买家「商城选购」购买弹窗，核对方式展示顺序、默认选中态与组合抵扣勾选框状态。
- 预期结果：
  1. 排序请求 HTTP 200 成功并返回最新 `platform_policy` 与 `bindings`；同窗口或并发修改过期 `revision` 时返回版本冲突提示而非静默覆盖。
  2. 刷新页面后排序与策略完整持久化，右侧「预览买家收银台」同步反映顺序与禁用抵扣效果。
  3. 买家购买弹窗按 `支付宝 -> 微信支付 -> 站内余额` 渲染，默认勾选「支付宝」，且当账户有部分余额时**不显示**「优先使用余额抵扣」复选框。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-004 关闭站内余额支付时的下单守卫与前后端兜底（`48237`）

- 优先级：P0
- 关联验收标准：`AC-005`, `AC-013`
- 依赖与执行约束：共享租户支付策略，需准备独立买家与运营浏览器窗口（两个会话）；测试完恢复 `balance_pay_enabled = true`；手工执行
- 前置条件：买家账号站内余额充足（如 `¥100.00`）；直付开启且支付宝可用。
- 测试步骤：
  1. 运营在「统一支付平台」关闭「启用站内余额支付」（`balance_pay_enabled = false`）并保存。
  2. 买家刷新「商城选购」，打开任意可购商品购买弹窗，观察支付方式列表。
  3. 验证后端拦截：先于步骤 1 前让买家保持旧弹窗未刷新，在步骤 1 关闭余额支付后，买家直接在旧弹窗点击余额支付触发 `POST /blade-commerce/shop/redeem`。
  4. 检验运维与资金流水兼容性：此时运营在「用户余额」执行人工调账，或在「订单与售后」执行余额退款，核对是否仍可执行。
- 预期结果：
  1. 买家刷新后弹窗内不再提供「站内余额支付」选项，仅展示可用在线渠道（如支付宝）。
  2. 未刷新旧弹窗提交 `Redeem` 时，后端返回业务错误码 `48237` 并明确提示站内余额支付已关闭，前端重新拉取 `GetDirectPayOptions` 同步最新可用支付方式，不产生扣款或订单。
  3. 关闭买家余额下单开关不影响运营人工余额调账、退款冲正与历史已成交订单查看。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-005 禁用组合抵扣后的接口并发守卫（`48238`）

- 优先级：P1
- 关联验收标准：`AC-006`
- 依赖与执行约束：依赖双窗口并发操作（旧客户端状态保持与运营同步关闭）；手工执行
- 前置条件：租户初始 `combo_pay_enabled = true`、微信/支付宝直付可用；买家拥有部分余额（如 `¥5.00`，不足购买 `¥19.90` 商品）。
- 测试步骤：
  1. 买家打开商品购买弹窗并勾选「优先使用余额抵扣」（`use_balance = true`），保持弹窗不刷新。
  2. 运营在另一端保存 `combo_pay_enabled = false`。
  3. 买家在旧弹窗直接点击「支付差额」按钮发起 `POST /blade-commerce/shop/direct-pay/checkout`。
- 预期结果：
  1. 后端立即拒绝请求并返回 `48238`（组合支付已关闭），不创建直付意图、不扣减或冻结余额。
  2. 前端展示清晰错误提示，自动取消组合抵扣勾选并刷新 `GetDirectPayOptions` 更新可选 UI。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-006 越权调用平台排序/策略接口拦截（`AC-007`）

- 优先级：P0
- 关联验收标准：`AC-007`
- 依赖与执行约束：独立执行（需通过网关代理或浏览器开发者工具使用低权限 Token 发起请求）；手工执行
- 前置条件：准备仅具备 `commerce:settings:edit`（不具备 `commerce:payment:settings:edit`）及仅具备 `commerce:payment:settings:view`（无 `edit`）的测试账号。
- 测试步骤：
  1. 使用上述两个无编辑权限账号的认证头，向网关发送 `POST /blade-commerce/payment/methods/order` 与 `POST /blade-commerce/payment/settings`（`scope = "PLATFORM_POLICY"`）。
- 预期结果：
  1. 网关与 Commerce 鉴权层均返回拒绝（HTTP `403` / 业务无权限错误），`blade_commerce_payment_policy` 与 `blade_commerce_payment_binding` 数据库无任何变更。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-007 全端人民币元（`¥`）输入精度与存量数据零迁移验证

- 优先级：P0
- 关联验收标准：`AC-008`, `AC-010`
- 依赖与执行约束：需提前记录或构造存量分值测试记录（如存量 `points_price = 1990`、余额 `available = 5000`）；手工执行 + 网络载荷核查
- 前置条件：运营账号具备商品编辑、用户调账与优惠码编辑权限。
- 测试步骤：
  1. 查看存量价格 `1990` 分商品与存量 `5000` 分余额账户在商品列表、商城选购与我的余额页的显示。
  2. 在「商品管理」行内改价输入框与商品编辑抽屉 SKU 价格框中分别输入 `19.99`、`0.29` 与非法值 `1.005` / `-5` / `0`，观察校验与提交载荷。
  3. 在「用户余额」手动调账弹窗选择 `+ 加款`，输入 `10.50` 提交，并观察「我的余额」流水明细；再测试 `- 扣款` `0.01`。
  4. 在「充值优惠码」创建弹窗填写满减/加赠活动，分别以人民币元输入门槛 `100`、赠送 `19.99`，检查提交载荷与列表摘要显示。
- 预期结果：
  1. 存量记录分别准确展示为 `¥19.90` 与 `¥50.00`（未出现 ×100 膨胀成 `¥1990.00` 等错误）。
  2. 行内改价与 SKU 编辑器正确校验并拦截超过 2 位小数、0 或负数输入；提交 `19.99` 与 `0.29` 时 `Network` 请求体精确传递整数分字符串 `"1999"`、`"29"`（无 `1998` / `28` 等浮点精度丢失）。
  3. 调账后流水记录展示 `+¥10.50` 与 `-¥0.01`；优惠码活动成功创建并准确展示「满 ¥100 额外加赠 ¥19.99」语义。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-008 固定 `1:1`（`100` 分）汇率与充值档位收益边界校验

- 优先级：P0
- 关联验收标准：`AC-009`
- 依赖与执行约束：需修改充值配置，执行后恢复原档位与自定义策略；手工执行
- 前置条件：具备支付管理权限；已进入「统一支付平台 -> 充值档位与限额」。
- 测试步骤：
  1. 检查自定义充值策略配置区及接口交互，尝试人工篡改请求体提交 `points_per_yuan: "200"` 至保存接口。
  2. 在新增充值档位弹窗填写实付金额 `100` 元、额外赠送 `10` 元，观察实时到账合计与保存结果；尝试在额外赠送框输入 `-1` 或非法字符。
  3. 构造异常请求体 `amount_fen: "1000"`, `points: "500"` 直调档位保存接口。
- 预期结果：
  1. 前端不再提供汇率编辑框，明确标示固定汇率 `¥1.00 = ¥1.00 余额`；后端对 `points_per_yuan != "100"` 的保存请求明确报错拒绝。
  2. 前端弹窗实时预览「到账总额 ¥110.00（含加赠 ¥10.00）」，提交后保存为 `amount_fen="10000", points="11000"`，买家充值弹窗对应显示 `充 ¥100.00 · 赠 ¥10.00 · 到账 ¥110.00`；负赠送在前端拦截。
  3. 后端对 `points < amount_fen` 的档位保存请求返回参数校验失败，禁止入库。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-009 买家货架「一规格一卡片」降噪与一步纯余额支付流程

- 优先级：P0
- 关联验收标准：`AC-011`, `AC-012`
- 依赖与执行约束：会真实生成并交付 1 笔卡密/服务订单，建议在测试商品下使用测试卡密执行；手工执行
- 前置条件：某卡密商品配置有 3 个在售规格；买家账号余额充足且 `balance_pay_enabled = true`。
- 测试步骤：
  1. 打开「在线商城 -> 商城选购」，查看该多规格商品在货架上的卡片呈现。
  2. 点击其中 1 张卡片进入购买弹窗，选择「站内余额支付」，核对主行动按钮。
  3. 单击一次主按钮（「余额支付 ¥X.XX」），等待接口响应。
- 预期结果：
  1. 货架平铺展示 3 张独立卡片，可横向对比各规格价格与库存标签；卡片上不出现重复的「不支持退换/支持退换」角标及「余额差额/余额充足」干扰文字。
  2. 购买弹窗主按钮直接显示为金额结算按钮，无需任何「再点一次确认购买」的中间态锁；退换提示清晰保留在弹窗内提交区附近。
  3. 点击一次即发起购买并成功后直接切入步骤 3 交付使用视图（卡密取货或服务生效），「我的余额」即时扣减对应人民币金额。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-010 全端去研发化文案核查（中英文词条与设置页）

- 优先级：P1
- 关联验收标准：`AC-014`
- 依赖与执行约束：可独立执行；包含静态脚本复核与中英文切换 UI 巡检；手工 + 脚本验证
- 前置条件：同时打开中文与英文语言环境下的主要商城菜单、首页快捷卡片、商城设置、商品管理与买家订单页面。
- 测试步骤：
  1. 在仓库根目录运行静态门禁 `node --test scripts/commerce-unified-payment.test.mjs`，确认自动化文案扫描全通过。
  2. 在浏览器中分别切换简体中文 (`zh-cn`) 与英文 (`en`)，逐页巡检：菜单栏、首页入口、「商城设置（含开关、须知、库存展示）」、「我的余额」、「我的订单」、「统一支付平台」。
- 预期结果：
  1. 自动化静态门禁通过，`src/lang/locales/zh-cn/{commerce,route,wel,common}.ts` 与 `src/views/commerce/**/*.vue` 模板不再包含「积分商城」「商品兑换」「我的积分」「余额单位」「单位：分」「权威校对」「缓存 30s」「lock_version」。
  2. 中英文界面文案自然统一为人民币元与余额语义，设置页版本信息显示为「版本 vN」与「刷新最新状态」而非研发词汇。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-011 直付未成交转余额「未成交已转余额」全链路提示与退款入口

- 优先级：P0
- 关联验收标准：`AC-015`
- 依赖与执行约束：需模拟直付支付回调成功但并发抢光库存/履约失败触发 `FALLBACK_CREDITED` 的联调场景；手工执行
- 前置条件：准备库存仅剩 1 件的卡密商品，或通过沙箱渠道回调构造一笔状态进入 `FALLBACK_CREDITED` 的直付单，且测试用户具备购买与退款申请权限。
- 测试步骤：
  1. 触发该直付单进入 `FALLBACK_CREDITED`。
  2. 分别打开：买家「在线商城 -> 我的订单（直付记录）」、「我的余额 -> 余额明细」、「Desk 站内通知/收件箱」。
  3. 观察状态标签、原因说明与操作按钮，分别点击「重新选购」与「申请原路退款」。
- 预期结果：
  1. 三处界面与通知文案均不再使用「兜底转余额」，统一展示 **「未成交已转余额」** 与直观说明（如「下单未成交 · 实付 ¥X.XX 已转入您的余额」），英文态对应显示 `Credited to Balance (Not Fulfilled)`。
  2. 「我的订单」内明确提供「重新选购」（回跳对应商品选购）与「申请原路退款」（当 `user_refundable = true`）快捷按钮，退款申请可正常进入审核流。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-012 商品主表就地「补卡密」自动预选告警 SKU、展开行查看库存及深链兼容

- 优先级：P1
- 关联验收标准：`AC-016`
- 依赖与执行约束：可独立执行；需持有 `commerce:catalog:view`、`commerce:inventory:view` 与 `commerce:inventory:import` 权限；手工执行
- 前置条件：某已上架卡密商品下某 SKU 可用库存为 `0`（或处于低库存告警状态）。
- 测试步骤：
  1. 打开「商城运营 -> 商品管理」，切换到告警/全部商品列表，定位该缺货卡密商品，确认主表健康列与 SKU 展开行摘要列不再显示快捷补货按钮。
  2. 点击主表右侧操作列（或展开行操作列）的「补卡密」按钮，观察弹窗弹出与默认预选规格；再点击展开行操作列「查看库存」，观察路由跳转。
  3. 使用具备 `catalog:view` 但**不具备** `inventory:import` 权限的只读账号查看该商品，并尝试携带 `?productId=...&skuId=...&action=import` 访问 `/commerce/inventory`。
- 预期结果：
  1. 点击主表「补卡密」无需跳页即可原地弹出共享「导入卡密」弹窗，并自动优先预选零库存/低库存告警 SKU；点击展开行「查看库存」直达 `#/commerce/inventory?sku_id=...`。
  2. 直接访问 `#/commerce/inventory?productId=...&skuId=...&action=import` 时，「卡密库存」自动筛选目标 SKU 并直接弹出「导入卡密」弹窗（同时清理临时 `action=import` 参数避免刷新重复弹窗）。
  3. 无 `inventory:import` 权限的只读账号在主表与展开行不可见「补卡密」按钮，访问带参数库存链接时不会弹窗也不会发出写请求，仅按只读视角过滤展示目标 SKU。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-013 补货提交后库存实时回流至买家货架可购状态

- 优先级：P1
- 关联验收标准：`AC-017`
- 依赖与执行约束：紧接 `TC-012` 执行；会写入测试卡密批次；手工执行
- 前置条件：接 `TC-012` 已弹出对应缺货 SKU 的「导入卡密」弹窗（就地弹窗或库存页深链弹窗）。
- 测试步骤：
  1. 在自动弹出的「导入卡密」弹窗输入或上传 3 条有效测试卡密，预览并确认导入。
  2. 观察「卡密库存」当前视图列表与顶部统计刷新状态。
  3. 切换至「在线商城 -> 商城选购」刷新或检索该商品。
  4. 同步打开「商城运营 -> 订单与售后」，检查任意订单资金构成与金额筛选显示。
- 预期结果：
  1. 导入成功后关闭导入弹窗，「卡密库存」保留当前商品/SKU 筛选上下文并实时更新可用库存计数为 `3`。
  2. 「商城选购」中对应规格卡片由「已售罄」恢复为可购状态（按钮可用、库存状态正常）。
  3. 「订单与售后」所有金额字段（余额扣款 / 现金实付 / 应退现金）均统一按 `¥X.XX` 人民币元展示。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-014 ADR 0003 / 0004 文档演进注释与网关契约一致性复核

- 优先级：P2
- 关联验收标准：`AC-018`
- 依赖与执行约束：只读文档核查，随时可执行；手工/脚本复核
- 前置条件：检出 `go-blade` 目标提交。
- 测试步骤：
  1. 打开 `go-blade/docs/adr/0003-commerce-points-first.md` 与 `go-blade/docs/adr/0004-commerce-points-recharge.md`。
  2. 在 `go-blade` 仓核验 OpenAPI (`api/openapi/openapi.yaml`) 中 `/blade-commerce/payment/methods/order` 路径与请求响应 Schema。
- 预期结果：
  1. 两份历史 ADR 顶部均包含清晰的演进状态（`Superseded-By` / 演进说明），指向 `REQ-2026-046` 与 `REQ-2026-048` 的「站内人民币余额 + 1:1 整数分 + 统一支付平台」正式契约，明确提示切勿按旧积分倍率实现新功能。
  2. OpenAPI 与 `payment.proto` 一致，`POST /blade-commerce/payment/methods/order` 权限与请求/响应结构定义完整。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

---

### 验收标准覆盖矩阵

| 验收标准 | 关联用例 | 自动化门禁覆盖说明 | 当前状态 |
| --- | --- | --- | --- |
| `AC-001` | `TC-001` | `go test ./services/system/internal/server/...`（待 `BE-06` 与环境联调实测） | 未执行 |
| `AC-002` | `TC-001` | `000028` SQL 幂等验证（待 PG 18 实库检验） | 未执行 |
| `AC-003` | `TC-002` | `commerce-admin.test.mjs`（路由跳转、权限矩阵与重定向） | 未执行 |
| `AC-004` | `TC-003` | `commerce-unified-payment.test.mjs`（`reorderPaymentMethods` / `savePolicy`） | 未执行 |
| `AC-005` | `TC-004` | 后端 `48237` 单测/集成与前端选项过滤联动 | 未执行 |
| `AC-006` | `TC-003`, `TC-005` | `commerce-unified-payment.test.mjs`（`!combo_pay_enabled` 隐藏勾选） | 未执行 |
| `AC-007` | `TC-006` | `api` 契约权限门禁 `exact_permission: true` | 未执行 |
| `AC-008` | `TC-007` | `commerce-unified-payment.test.mjs` + `commerce-admin.test.mjs`（`money.ts` 与元输入单测） | 未执行 |
| `AC-009` | `TC-008` | `commerce-unified-payment.test.mjs`（`payment-pricing-panel` `amount_fen + bonus_fen`） | 未执行 |
| `AC-010` | `TC-007` | `000028` 迁移注释与零批处理换算契约 | 未执行 |
| `AC-011` | `TC-009` | `commerce-unified-payment.test.mjs` + `commerce-admin.test.mjs`（卡片降噪与平铺） | 未执行 |
| `AC-012` | `TC-009` | `commerce-unified-payment.test.mjs`（纯余额一步付款） | 未执行 |
| `AC-013` | `TC-004` | `commerce-unified-payment.test.mjs`（`ordered_methods` 过滤） | 未执行 |
| `AC-014` | `TC-010` | `commerce-unified-payment.test.mjs`（静态文案门禁） | 未执行 |
| `AC-015` | `TC-011` | `commerce-direct-pay.test.mjs` + `commerce-unified-payment.test.mjs`（`FALLBACK_CREDITED` 标签） | 未执行 |
| `AC-016` | `TC-012` | `commerce-unified-payment.test.mjs`（`product` 就地预选告警 SKU + `inventory` `?action=import` 深链兼容） | 未执行 |
| `AC-017` | `TC-013` | `commerce-admin.test.mjs`（库存导入与货架刷新链路） | 未执行 |
| `AC-018` | `TC-014` | ADR 文档静态核查 | 未执行 |

---

## 5. 缺陷记录

| 缺陷编号 | 关联用例 | 严重级别 | 问题描述 | 状态 |
| --- | --- | --- | --- | --- |
| 无 | — | — | 待执行联调手工测试时登记 | 已关闭 |

---

## 6. 测试汇总

| 指标 | 数量 |
| --- | ---: |
| 用例总数 | 14 |
| 通过 | 0 |
| 失败 | 0 |
| 阻塞 | 0 |
| 不适用 | 0 |
| 未执行 | 14 |

### 测试结论

- 结论：待执行
- 未完成项：全部 14 项联调环境手工及接口端到端测试用例（`TC-001`~`TC-014`）待在真实 PostgreSQL `000028` + `go-blade` + `Saber` 部署环境执行验收。
- 遗留风险：需在真实联调环境重点实测：① `000028` 增量升级对既有租户自定义菜单名称与顶部菜单的幂等保持；② 双窗口并发更改支付方式排序与版本冲突（`48302`）提示体验；③ 直付触发 `FALLBACK_CREDITED` 后的 `Desk` 站内通知实际文案渲染。
- 说明：前端 `FE-01`~`FE-07` 开发与本仓自动化脚本门禁（5 套 `node --test`、TypeScript 类型检查、样式审计、i18n 审计与测试、生产构建）完成后于最终提交前补充执行结果登记，手工业务验收由目标环境测试执行后更新结论。

---

## 7. 变更记录

| 日期 | 版本 | 变更内容 | 修改人 |
| --- | --- | --- | --- |
| 2026-12-06 | 0.1 | 初稿：建立 `REQ-2026-048` 联调测试文档，覆盖 `AC-001`~`AC-018` 共 14 项可执行用例及覆盖矩阵 | Antigravity |
| 2026-12-07 | 0.2 | 对齐 `TC-012`/`TC-013`/`AC-016`：更新为主表/展开行就地「补卡密」（自动预选告警 SKU）+ 展开行「查看库存」直达 + `inventory.vue` 深链参数兼容 | Antigravity |
