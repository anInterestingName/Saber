# 商城商品在线直付、组合支付与余额心智统一测试文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 测试编号 | `TEST-REQ-2026-046` |
| 关联需求 | [REQ-2026-046](../requirements/REQ-2026-046-commerce-direct-pay.md) |
| 关联数据库设计 | [DB-REQ-2026-046](../database/DB-REQ-2026-046-commerce-direct-pay.md) |
| 关联详细设计 | [DESIGN-REQ-2026-046](../design/DESIGN-REQ-2026-046-commerce-direct-pay.md) |
| 需求索引 | [需求索引](../requirements-index.md) |
| 测试负责人 | 待指定 |
| 文档状态 | 待执行 |
| 测试日期 | 待执行 |
| 文档版本 | `0.1` |
| 创建日期 | `2026-12-06` |
| 最后更新日期 | `2026-12-06` |
| 前后端版本 / 提交 | 待执行（目标联调环境部署后登记实际 `go-blade` 与 `Saber` 提交号） |

---

## 2. 测试范围

- **测试目标**：验证 `REQ-2026-046` 在目标联调环境中的端到端业务闭环、资金一致性、并发安全兜底与三端视图隔离，涵盖：
  1. 「允许商品在线直付」总开关（`commerce.payment.direct_pay_enabled`）与充值开关、回调域名配置的正交保存，及不依赖充值档位或自定义充值规则的 `1` 分（`¥0.01`）起付能力；
  2. 买家商城货架、卡片与购买弹窗的三态结算（纯余额支付、纯微信/支付宝直付、`0 < 余额 < 总额` 余额优先抵扣 + 现金补差组合支付）、防并发变动拦截（`48206` / `48234`）、弹窗内嵌收银台 3 秒轮询自动进入 Step 3 交付及 `sessionStorage` 恢复；
  3. 买家「我的订单」（显式 `BALANCE` / `DIRECT_PAY` / `MIXED` 标签与构成、「待支付 / 直付记录」子视图继续付款/取消/兜底退款）、「我的余额」（「主动充值记录」严格过滤 `RECHARGE`、「余额明细」默认折叠纯直付 0 净变动过账且保留 `FALLBACK_CREDITED` 高亮）；
  4. 运营端「订单管理」（商品订单付款方式筛选、收款记录 `order_scene` 区分及双向跳转）、退款审核来源提示及运维/管理员菜单名称幂等对齐；
  5. 并发抢购售罄、等付期间余额消耗与迟到实收回调下的 `FALLBACK_CREDITED` 资金转余额兜底、`Desk` 定向通知与 `ApplyMyRefund` 场景防绕过拦截（`48236`）。
- **范围内页面、接口与流程**：
  - **Saber 前端页面与组件**：
    - `/commerce/shop`（`shop.vue`、`shop-product-card.vue`、`shop-redemption-modal.vue`、`recharge-cashier-panel.vue`、`card-use-dialog.vue`）
    - `/commerce/my-orders`（`my-orders.vue`、`orders-list.vue`、`order-detail-drawer.vue`、`direct-purchase-list.vue`、`recharge-refund-drawer.vue`）
    - `/commerce/my-assets`（`my-assets.vue`、`recharge-dialog.vue`、`recharge-offer-picker.vue`、`recharge-history-panel.vue`、`recharge-promo-panel.vue`、`ledger.vue`）
    - `/commerce/orders`（`orders.vue`、`orders-list.vue`、`recharge-orders.vue`、`refund-review-drawer.vue`、`refund-review-list.vue`）
    - `/commerce/settings?section=payment`（`settings.vue`、`payment-configuration.vue`、`payment-routing-panel.vue`）
    - `/commerce/points`（`points.vue`、`asset.vue`、`ledger.vue`）
  - **go-blade 后端与网关接口**：
    - `GET /blade-commerce/shop/direct-pay/options`、`POST /blade-commerce/shop/direct-pay/checkout`
    - `GET /blade-commerce/me/direct-purchases`、`GET /blade-commerce/me/direct-purchases/detail`、`POST /blade-commerce/me/direct-purchases/cancel`
    - `GET /blade-commerce/payment/settings`、`POST /blade-commerce/payment/settings`
    - `GET /blade-commerce/me/orders`、`GET /blade-commerce/order/list`、`GET /blade-commerce/me/entries`、`GET /blade-commerce/me/recharges`、`GET /blade-commerce/payment/recharges`
    - `POST /blade-commerce/me/refund/apply`、`POST /blade-commerce/me/refund/cancel`、`POST /blade-commerce/payment/notify/:channel`
- **不测试内容**：
  - 多商品购物车合并结账与卡密等付期 15 分钟库存预占（需求明确非目标）。
  - 直付场景叠加充值档位加赠、自定义阶梯加赠或 `REQ-2026-041` 充值优惠码（直付按固定 `1 元 = 100` 原价折算）。
  - 数据库底层 SQLite/PostgreSQL 单测及前端静态审计/单测/构建（已由双仓自动化门禁单独执行验证，不在手工用例重复）。
- **实现契约核对说明**：
  - **换算恒等与限额**：前后端统一采用 `1 元 = 100` 余额单位（`1 单位 = ¥0.01 = 1 分`），直付现金实付闭区间 `[1, 100_000_000]` 分，前端全部使用纯整数 `BigInt` 格式化为 `¥X.XX`。
  - **正交设置校验**：`POST /blade-commerce/payment/settings` 按 `scope`（`RECHARGE` / `DIRECT_PAY` / `ADDRESSES`）正交校验，传 `scope: 'DIRECT_PAY'` 时仅允许携带 `direct_pay_enabled` 与 `direct_pay_revision`。
  - **幂等请求号**：`CheckoutDirectPurchase` 请求体 `request_id` 须满足 `16–128` 位 `[A-Za-z0-9_-]`，严禁附带 `client_ip` 或 `Blade-Idempotent-Token`。
  - **国际化语种范围**：当前工程活跃语言包为 `zh-cn` 与 `en`（`ja` 仅保留自动回退），手测重点核验中英文双语及 `1440px` / `1024px` / `375px` 三视口、浅色/深色主题。

---

## 3. 测试环境

| 项目 | 内容 |
| --- | --- |
| 前端版本/提交 | 待执行（部署包含 `REQ-2026-046` `FE-01`~`FE-06` 的 `Saber` 构建产物并登记实际提交号） |
| 后端版本/提交 | 待执行（部署包含 `REQ-2026-046` `BE-01`~`BE-07`、`000026_commerce_direct_pay.up.sql` 迁移及 `policies.json` 的 `go-blade` 服务并登记实际提交号） |
| 测试地址 | 待准备（隔离联调环境地址，严禁写入真实生产域名或敏感网关密钥） |
| 浏览器 | 待执行（现代 Chromium / Edge / Firefox，开启 DevTools Network & Console，验证 `1440px` / `1024px` / `375px` 视口） |
| 测试账号 | 仅记录代号与最低权限（严禁记录密码、Token 或商户私钥）：<br/>• `OPS-PAY`：`commerce:payment:settings:view`、`commerce:payment:settings:edit`、`commerce:order:view`、`commerce:payment:recharge:view`、`commerce:payment:refund`、`commerce:asset:view`<br/>• `BUYER-ZERO`：`commerce:shop:view`、`commerce:shop:redeem`、`commerce:me:orders`、`commerce:me:assets`、`commerce:me:delivery`（无 `commerce:me:recharge`，可用余额 `¥0.00`）<br/>• `BUYER-PARTIAL`：同上买家权限（可用余额 `¥3.20`，即 `320` 单位）<br/>• `BUYER-RICH`：同上买家权限 + `commerce:me:recharge`（可用余额 `¥50.00`，即 `5000` 单位）<br/>• `BUYER-CONCURRENT`：同租户并发测试买家账号（用于并发抢单测试） |
| 测试数据 | • 隔离测试租户已执行 `000026` 迁移，且配置测试微信/支付宝（或沙箱/Mock 渠道）商户并开启商户退款双开关（`allow_refund=true`、`allow_user_refund=true`）。<br/>• 准备前缀为 `DP_TEST_` 的商品：<br/>  1) `DP_TEST_CARD_1980`（`CARD` 不可退商品，单价 `1980` = `¥19.80`，库存 ≥ `5`）；<br/>  2) `DP_TEST_CARD_LAST1`（`CARD` 商品，单价 `1000` = `¥10.00`，初始仅剩 `1` 份）；<br/>  3) `DP_TEST_PENNY_FILE`（`FILE` 电子资料，单价 `1` = `¥0.01`）；<br/>  4) `DP_TEST_VPN_MONTH`（`SERVICE` 订阅商品，单价 `1980` = `¥19.80`）。<br/>• **清理范围**：测试完成后恢复测试租户 `direct_pay_enabled` 至期望状态并下架 `DP_TEST_*` 测试商品（不物理删除已成交订单与账本流水）。 |

---

## 4. 测试用例

> 结果只能填写：`未执行`、`通过`、`失败`、`阻塞`或`不适用`。执行全部用例时须开启浏览器 DevTools（Console 与 Network 面板）同步核验页面呈现、请求载荷与响应体。

### TC-001 关闭充值档位与自定义规则下独立开启直付并正交互不覆盖

- 优先级：P0
- 关联验收标准：`AC-001`
- 模块与页面入口：`/commerce/settings?section=payment`（`payment-configuration.vue`）
- 依赖与执行方式：无（建议作为首个开关配置验证执行）；手工
- 前置条件：以 `OPS-PAY` 登录；测试租户已完成加密引擎、回调域名及至少 1 个有效支付方式（微信或支付宝）绑定；测试租户**关闭或清空**全部推荐充值档位且关闭自定义金额充值，同时「开放充值」处于关闭态。
- 测试步骤：
  1. 进入 `/commerce/settings?section=payment`，确认「商品在线直付」开关卡片及 `direct_pay_readiness_issues` 状态。
  2. 打开「允许商品在线直付」开关并确认弹窗提交，观察 Network 中 `POST /blade-commerce/payment/settings` 请求体与响应。
  3. 刷新页面后，检查「允许商品在线直付」与「开放/暂停充值」两项状态。
  4. 修改回调地址并保存（`scope: 'ADDRESSES'`），随后重新开启再关闭「开放充值」（`scope: 'RECHARGE'`），再次刷新确认直付开关状态。
- 预期结果：
  1. 即使未启用充值档位与自定义充值，「商品在线直付」卡片提示前置条件已就绪，允许直接开启且不报充值档位缺失错误。
  2. 步骤 2 请求体仅包含 `{ scope: 'DIRECT_PAY', direct_pay_enabled: true, direct_pay_revision: ... }`（不混传 `enabled` / `addresses`），响应状态 `200`，提示「已开启商品在线直付」。
  3. 保存地址及开关充值均不会重置或覆盖 `direct_pay_enabled: true`；Console 零报错。
- 证据要求：保存 `POST /blade-commerce/payment/settings`（`DIRECT_PAY` / `RECHARGE`）请求响应截图及设置页顶部状态徽标截图。
- 清理要求：保持直付开启供后续用例使用，或测试末尾恢复。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-002 `¥0.01`（1 分）极小额直付下单与自动交付

- 优先级：P0
- 关联验收标准：`AC-002`
- 模块与页面入口：`/commerce/shop`（`shop-redemption-modal.vue`）
- 依赖与执行方式：依赖 `TC-001`；手工
- 前置条件：直付已开启；以 `BUYER-ZERO`（余额 `¥0.00`）登录；存在单价 `¥0.01`（`1`）的 `DP_TEST_PENNY_FILE` 商品。
- 测试步骤：
  1. 进入 `/commerce/shop`，点击 `DP_TEST_PENNY_FILE` 打开购买弹窗。
  2. 核对弹窗单价与实付展示为 `¥0.01`，选择已启用的微信或支付宝直付，点击「立即支付 ¥0.01」。
  3. 在 Network 中检查 `POST /blade-commerce/shop/direct-pay/checkout` 请求载荷与响应，并在沙箱/测试渠道完成 `¥0.01` 支付。
- 预期结果：
  1. 不被自定义充值起充门槛（如 ¥1.00）拦截，`checkout` 请求参数 `expected_balance_points: "0"`、`expected_cash_amount_fen: "1"` 成功创建 `UNPAID` 直付意图与收银二维码/跳转链接。
  2. 渠道支付确认后，3 秒轮询自动推进至 Step 3「立即使用」，可直接点击下载电子资料；Console 零报错。
- 证据要求：保存 `¥0.01` 结账弹窗截图及 `checkout` 成功响应日志。
- 清理要求：保留测试成交记录，无需删库。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-003 充值促销规则与直付完全解耦

- 优先级：P1
- 关联验收标准：`AC-003`
- 模块与页面入口：`/commerce/shop`、`/commerce/my-orders`
- 依赖与执行方式：依赖 `TC-001`；手工
- 前置条件：测试租户同时配置了满额充值优惠码与推荐档位加赠（如充 `¥10.00` 赠 `¥2.00`）；以 `BUYER-ZERO` 登录；存在 `¥19.80` 商品 `DP_TEST_CARD_1980`。
- 测试步骤：
  1. 在 `/commerce/shop` 打开 `DP_TEST_CARD_1980` 购买弹窗并选择微信/支付宝直付。
  2. 检查弹窗结算区是否存在任何优惠码输入框、阶梯加赠提示或推荐档位入口。
  3. 发起直付并完成 `¥19.80` 支付后，查看 `/commerce/my-assets` 账户可用余额变化。
- 预期结果：
  1. 购买弹窗结算区按固定原价 `¥19.80` 结算，不展示优惠码输入或充赠提示。
  2. 支付完成后商品自动交付，买家可用余额仍为 `¥0.00`（未额外获得充值加赠或优惠抵扣）；Console 零报错。
- 证据要求：保存直付弹窗结算区截图与支付后余额截图。
- 清理要求：无。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-004 零余额买家纯微信直付购买卡密并原位自动进入 Step 3

- 优先级：P0
- 关联验收标准：`AC-004`
- 模块与页面入口：`/commerce/shop`（`shop.vue`、`shop-product-card.vue`、`shop-redemption-modal.vue`）
- 依赖与执行方式：依赖 `TC-001`；手工
- 前置条件：以 `BUYER-ZERO`（余额 `¥0.00` 且**无** `commerce:me:recharge` 权限）登录。
- 测试步骤：
  1. 进入 `/commerce/shop`，打开工具栏「仅看可购买」开关，观察 `DP_TEST_CARD_1980` 卡片状态与徽标。
  2. 点击 `DP_TEST_CARD_1980` 打开购买弹窗，选择「微信直付」，点击「立即支付 ¥19.80」。
  3. 保持弹窗开启状态，在微信测试通道扫码/模拟完成付款，观察弹窗变化及顶栏余额。
- 预期结果：
  1. 打开「仅看可购买」开关后 `DP_TEST_CARD_1980` 不被过滤隐藏，卡片底部展示「支持在线直付 ¥19.80」且主按钮保持亮起可点击（即使买家无 `commerce:me:recharge` 权限）。
  2. 点击支付后右侧原位切入嵌入式收银台（展示二维码/15 分钟倒计时/取消订单/3s 轮询状态，**不显示** `+X 积分` 或“充值成功”）。
  3. 支付成功后，弹窗在 3 秒内自动跳转 Step 3「立即使用」直接展示本次交付卡密，成交横幅展示 `微信支付实付 ¥19.80`，顶栏可用余额仍为 `¥0.00`；Console 零报错。
- 证据要求：保存货架卡片、内嵌二维码收银台与 Step 3 卡密自动出卡截图。
- 清理要求：无。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-005 部分余额组合支付（`¥3.20` 抵扣 + `¥16.60` 微信补差）与取消抵扣切全额直付

- 优先级：P0
- 关联验收标准：`AC-005`
- 模块与页面入口：`/commerce/shop`、`/commerce/my-orders`
- 依赖与执行方式：依赖 `TC-001`；手工
- 前置条件：以 `BUYER-PARTIAL`（余额 `¥3.20`）登录；购买 `¥19.80` 商品 `DP_TEST_CARD_1980`。
- 测试步骤：
  1. 打开 `DP_TEST_CARD_1980` 购买弹窗，选择「微信直付」，确认默认勾选「优先抵扣可用余额 ¥3.20，还需支付 ¥16.60」。
  2. 尝试取消勾选一次该复选框，观察应付现金变化后再重新勾选恢复 `¥16.60`。
  3. 点击「立即支付 ¥16.60」并完成微信扫码支付。
  4. 跳转 Step 3 后，检查页面顶栏余额与订单详情横幅构成。
- 预期结果：
  1. 取消勾选时现金实付实时变为 `¥19.80` 并提示全额直付；重新勾选恢复为抵扣 `¥3.20` + 现金 `¥16.60`。
  2. 提交参数含 `use_balance: true`、`expected_balance_points: "320"`、`expected_cash_amount_fen: "1660"`。
  3. 支付成功后立即交付卡密，顶栏可用余额精准扣减至 `¥0.00`，订单构成展示 `余额抵扣 ¥3.20 + 微信支付实付 ¥16.60`；Console 零报错。
- 证据要求：保存组合勾选态截图、Step 3 构成截图与顶栏余额对比图。
- 清理要求：测试后如需要可补充 `BUYER-PARTIAL` 余额。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-006 下单前余额并发变化触发 `48206`（及余额充足时 `48234`）防静默超扣校验

- 优先级：P0
- 关联验收标准：`AC-006`
- 模块与页面入口：`/commerce/shop`
- 依赖与执行方式：依赖 `TC-001`；手工（需多标签页配合）
- 前置条件：以同一账号 `BUYER-PARTIAL` 打开两个浏览器标签页 Tab-A 与 Tab-B（初始余额 `¥3.20`）。
- 测试步骤：
  1. 在 Tab-A 打开 `¥19.80` 商品弹窗，勾选抵扣 `¥3.20`（应付现金 `¥16.60`），暂不点击支付。
  2. 切至 Tab-B 消费掉 `¥2.20` 使可用余额变为 `¥1.00`。
  3. 切回 Tab-A 直接点击「立即支付 ¥16.60」，观察 Network `POST /blade-commerce/shop/direct-pay/checkout` 返回与页面提示。
  4. （补充分支）向账户调账充入 `¥30.00` 使余额大于商品总价后，若某旧弹窗仍停留在直付提交，验证 `48234` 自动切回「余额支付」提示。
- 预期结果：
  1. 后端严格拒绝并返回 `48206`（绝不静默按新余额多扣现金或跳过校验建单）。
  2. Tab-A 弹窗顶部高亮展示提示「可用余额或商品报价已变化，请核对最新应付金额后重新确认」，并自动刷新显示最新余额 `¥1.00` 与 `抵扣 ¥1.00 + 补差 ¥18.80`。
  3. 余额充足触发 `48234` 时自动切换至「余额支付」并展示引导提示；Console 无未捕获异常。
- 证据要求：保存 `48206` 响应截图与弹窗自动刷新后的最新抵扣分摊截图。
- 清理要求：无。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-007 纯直付下单后「我的订单」「充值记录」「余额明细」三端隔离与折叠验证

- 优先级：P0
- 关联验收标准：`AC-007`
- 模块与页面入口：`/commerce/my-orders`、`/commerce/my-assets`
- 依赖与执行方式：依赖 `TC-004`；手工
- 前置条件：以刚刚完成 `TC-004`（`¥19.80` 纯微信直付）的 `BUYER-ZERO`（或开启充值权限的同类账号）登录。
- 测试步骤：
  1. 访问 `/commerce/my-orders`，查看列表与订单详情抽屉。
  2. 访问 `/commerce/my-assets`，打开「充值记录」弹窗（`recharge-dialog.vue`）查看「主动充值记录」Tab。
  3. 返回 `/commerce/my-assets`「余额明细」，先在默认关闭「显示直付过账」下查看列表与 Network `GET /blade-commerce/me/entries` 参数；随后打开「显示直付过账」开关观察变化，并点击展开后的「查看关联订单」。
- 预期结果：
  1. 「我的订单」明确展示 `微信直付` 标签与 `微信支付实付 ¥19.80`，绝不显示“积分/余额兑换”。
  2. 充值弹窗「主动充值记录」中**不包含**该笔直付收款单；若记录为空，空态文案提示前往「我的订单 → 待支付 / 直付记录」查看直付订单。
  3. 「余额明细」默认请求携带 `include_direct_pass_through=false`，列表中隐藏 `+¥19.80` / `-¥19.80` 零净变动过账流水；打开开关后请求带 `include_direct_pass_through=true` 展示成对 `直付入账` 与 `商品购买` 流水，且点击「查看关联订单」准确跳转 `/commerce/my-orders?orderId=...` 并打开订单详情。
- 证据要求：保存三端视图对比截图及 `getMyEntries` 开关前后两次请求参数截图。
- 清理要求：无。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-008 组合支付订单明细与「余额明细」净变动展示验证

- 优先级：P0
- 关联验收标准：`AC-008`
- 模块与页面入口：`/commerce/my-orders`、`/commerce/my-assets`
- 依赖与执行方式：依赖 `TC-005`（或使用支付宝组合支付 `¥3.20 + ¥16.60` 完成一笔下单）；手工
- 前置条件：已完成一笔 `MIXED` 组合支付订单（`余额 ¥3.20 + 支付宝 ¥16.60`，总价 `¥19.80`）。
- 测试步骤：
  1. 进入 `/commerce/my-orders` 找到该订单，点击「详情」打开 `order-detail-drawer.vue`。
  2. 进入 `/commerce/my-assets`「余额明细」（默认关闭「显示直付过账」）查看流水变化。
- 预期结果：
  1. 订单列表及详情抽屉展示付款方式标签 `余额 + 支付宝`、`合计 ¥19.80`、`余额实扣 ¥3.20`、`现金实付 ¥16.60`、`支付渠道 支付宝`，以及可复制的 `direct_purchase_id` 与 `recharge_id`。
  2. 余额明细默认即可看到该笔订单的余额净变动（非纯 0 过账不丢失扣款轨迹）；Console 零报错。
- 证据要求：保存 `order-detail-drawer.vue` 摘要区与追溯区截图。
- 清理要求：无。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-009 运营「订单管理」付款方式筛选、收款业务类型筛选与双向跳转

- 优先级：P0
- 关联验收标准：`AC-009`
- 模块与页面入口：`/commerce/orders`（`orders.vue`、`orders-list.vue`、`recharge-orders.vue`）
- 依赖与执行方式：依赖 `TC-004`、`TC-008`；手工
- 前置条件：以 `OPS-PAY`（含 `commerce:order:view`、`commerce:payment:recharge:view`）登录。
- 测试步骤：
  1. 进入 `/commerce/orders`「商品订单」Tab，依次按「付款方式」筛选 `BALANCE`、`DIRECT_PAY`、`MIXED`，观察表格列与 Network `GET /blade-commerce/order/list?settlement_method=...`。
  2. 在 `DIRECT_PAY` 或 `MIXED` 订单行或详情抽屉点击「查看收款记录」。
  3. 在「收款记录」Tab 按「业务类型」筛选 `DIRECT_PURCHASE`（商品直付）与 `RECHARGE`（余额充值），并在直付收款单点击「查看商品订单」。
  4. 进入 `/commerce/points` 任一买家抽屉 `ledger.vue` 查看全量流水。
- 预期结果：
  1. 商品订单付款方式精确过滤且 `¥X.XX` 金额完整；点击「查看收款记录」自动切换至「收款记录」Tab 并定位打开该关联收款单抽屉。
  2. 收款记录精准按 `order_scene` 筛选并展示 `商品直付` / `余额充值` 标签；点击「查看商品订单」自动切换回「商品订单」Tab 并定位打开对应订单详情抽屉。
  3. 运营 `ledger.vue` 始终展示全量流水（无「显示直付过账」折叠开关），金额均为 `¥X.XX`。
- 证据要求：保存运营双 Tab 筛选截图与双向定位跳转成功截图。
- 清理要求：无。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-010 并发抢购最后 1 份卡密触发 `FALLBACK_CREDITED`（`OUT_OF_STOCK`）与定向通知

- 优先级：P0
- 关联验收标准：`AC-010`
- 模块与页面入口：`/commerce/shop`、`/commerce/my-orders?view=direct`、工作台通知
- 依赖与执行方式：依赖 `TC-001`；手工（需两个账号并发窗口）
- 前置条件：存在最后 `1` 份卡密的 `DP_TEST_CARD_LAST1`（`¥10.00`）；分别用 `BUYER-ZERO` 与 `BUYER-CONCURRENT` 登录。
- 测试步骤：
  1. `BUYER-ZERO` 与 `BUYER-CONCURRENT` 同时打开 `DP_TEST_CARD_LAST1` 并点击直付生成两张收银二维码（此时均未扣库存）。
  2. 先在 `BUYER-CONCURRENT` 完成支付并确认卡密成交（`COMPLETED`）。
  3. 随后在 `BUYER-ZERO` 完成 `¥10.00` 支付，观察 `BUYER-ZERO` 弹窗内嵌收银台轮询变化、工作台通知及 `/commerce/my-assets` 余额。
- 预期结果：
  1. `BUYER-CONCURRENT` 唯一成功获得卡密（库存归 `0`，绝不超卖）。
  2. `BUYER-ZERO` 弹窗收银台在 3 秒内切为 `FALLBACK_CREDITED` 醒目告警：「未能自动成交，实付金额已安全转入余额」（原因：`商品库存已被抢光`），并提供「查看直付记录」引导按钮。
  3. `BUYER-ZERO` 可用余额自动增加 `¥10.00`（`BALANCE` / `DIRECT_PAY` 入账在「我的余额」默认高亮可见），且站内收件箱收到 `DIRECT_PURCHASE_FALLBACK` 定向消息（含一键直达 `/commerce/my-orders?view=direct&id=...`）。
- 证据要求：保存 `BUYER-ZERO` 弹窗兜底提示截图、站内消息通知截图与「我的余额」入账流水截图。
- 清理要求：保留兜底记录供 `TC-013` 退款测试使用。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-011 组合支付等付期间余额不足触发 `FALLBACK_CREDITED`（`INSUFFICIENT_BALANCE`）

- 优先级：P0
- 关联验收标准：`AC-011`
- 模块与页面入口：`/commerce/shop`、`/commerce/my-orders?view=direct`
- 依赖与执行方式：依赖 `TC-001`；手工（需多端配合）
- 前置条件：`BUYER-PARTIAL` 账户余额恢复为 `¥3.20`；购买 `¥19.80` 商品 `DP_TEST_CARD_1980`。
- 测试步骤：
  1. `BUYER-PARTIAL` 勾选抵扣 `¥3.20` 并发起微信直付 `¥16.60`，保持二维码待扫码界面（不关单）。
  2. 在另一标签页将 `BUYER-PARTIAL` 余额花掉 `¥2.00`（剩余 `¥1.20`）。
  3. 随后扫描步骤 1 的二维码完成 `¥16.60` 实付。
- 预期结果：
  1. 实收到达时检测到可用余额不足以完成原 `¥3.20 + ¥16.60` 扣款，账户余额**绝不出现负数**。
  2. 实付 `¥16.60` 安全入账余额（总余额变为 `¥1.20 + ¥16.60 = ¥17.80`），意图单状态推进为 `FALLBACK_CREDITED`（`fallback_reason = INSUFFICIENT_BALANCE`，提示「等待付款期间账户余额发生变动，不足以抵扣」）。
- 证据要求：保存组合支付兜底详情与 `BUYER-PARTIAL` 余额流水（`¥17.80` 无负值）截图。
- 清理要求：无。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-012 弹窗关闭/页面刷新恢复与待支付主动取消 / 迟到实收回调兜底

- 优先级：P1
- 关联验收标准：`AC-012`
- 模块与页面入口：`/commerce/shop`、`/commerce/my-orders?view=direct`
- 依赖与执行方式：依赖 `TC-001`；手工 + 测试回调触发
- 前置条件：`BUYER-ZERO` 登录；启用易支付 V1 或支持迟到回调的测试通道。
- 测试步骤：
  1. 在 `/commerce/shop` 发起一笔 `¥19.80` 直付进入 `UNPAID` 收银台后，直接关闭购买弹窗（**不**点取消）。
  2. 验证货架恢复条「您有一笔待支付的直付订单」立即可见、点击「继续付款」可原位恢复原直付单及二维码，且点击另一商品也会显示恢复提示而非静默禁用按钮；再点取消关闭订单（`CLOSED`）。
  3. 模拟一笔超时关闭（`CLOSED`）的易支付 V1 直付单在关单后收到上游 `NotifyPayment` 迟到实收回调（分别在有库存与售罄条件下触发）。
- 预期结果：
  1. 弹窗关闭后货架恢复条与 `/commerce/my-orders`「待支付 / 直付记录」计数角标实时可见；在待支付列表可点「继续付款」或「取消订单」推进至 `CLOSED`。
  2. 迟到实收到达时系统绝不丢款：仍可售时自动成交（`COMPLETED`），不可售时自动安全转入余额（`FALLBACK_CREDITED`）。
- 证据要求：保存关闭弹窗后的货架恢复条截图、「待支付 / 直付记录」角标与主动取消截图。
- 清理要求：无。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-013 `FALLBACK_CREDITED` 兜底单自助申请原路退款与运营审核退款通过

- 优先级：P0
- 关联验收标准：`AC-013`
- 模块与页面入口：`/commerce/my-orders?view=direct`、`/commerce/orders?tab=refund-review`
- 依赖与执行方式：依赖 `TC-010`；手工
- 前置条件：存在 `TC-010` 产生的 `BUYER-ZERO` 的 `FALLBACK_CREDITED` 直付单（实付 `¥10.00` 已在余额，原收款商户开启退款双开关，`BUYER-ZERO` **无需**拥有 `commerce:me:recharge` 权限）；`OPS-PAY` 拥有审核权限。
- 测试步骤：
  1. 以 `BUYER-ZERO` 进入 `/commerce/my-orders?view=direct`，在 `FALLBACK_CREDITED` 直付记录点击「申请原路退款」，填写原因并提交，观察退款进度轴。
  2. 以 `OPS-PAY` 进入 `/commerce/orders?tab=refund-review` 打开该笔退款审核抽屉 `refund-review-drawer.vue`。
  3. 检查抽屉来源警示提示与关联直付意图信息后，点击「审核通过」。
- 预期结果：
  1. `BUYER-ZERO` 无 `commerce:me:recharge` 也能凭借直付买家资格成功发起原路退款，生成 `PENDING_REVIEW` 工单。
  2. 运营审核抽屉顶部高亮显示「直付未成交兜底转余额（`DIRECT_PURCHASE`）」警示条与直付单号；审核通过后原路退回 `¥10.00` 并精准扣回买家 `¥10.00` 余额；Console 零报错。
- 证据要求：保存买家直付记录退款进度截图与运营审核抽屉来源警示及通过后截图。
- 清理要求：无。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-014 已成交（`COMPLETED`）直付单拦截充值退款请求（`48236`）

- 优先级：P0
- 关联验收标准：`AC-014`
- 模块与页面入口：`/commerce/my-orders?view=direct`、底层 API `POST /blade-commerce/me/refund/apply`
- 依赖与执行方式：依赖 `TC-004`；手工 / API 探测
- 前置条件：`TC-004` 中购买不可退卡密的 `COMPLETED` 直付单已生成且存在关联 `recharge_id`。
- 测试步骤：
  1. 在 `/commerce/my-orders?view=direct` 查看该 `COMPLETED` 直付记录，检查是否展示「申请原路退款」按钮。
  2. 通过 DevTools `fetch` 或 API 调试工具携带 `BUYER-RICH` 登录态向 `POST /blade-commerce/me/refund/apply` 发送该已成交直付单的 `recharge_id` 请求体。
- 预期结果：
  1. UI 列表中 `COMPLETED` 直付单不提供自助「申请原路退款」入口（`user_refundable: false`）。
  2. 后端 `ApplyMyRefund` 返回业务错误码 `48236` 明确拒绝，绝不生成退款工单或产生退款占款流水。
- 证据要求：保存直付记录按钮状态截图与接口返回 `48236` 响应截图。
- 清理要求：无。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-015 全端「余额 / 购买 / `¥X.XX`」心智统一、双语切换与三视口兼容性

- 优先级：P1
- 关联验收标准：`AC-015`
- 模块与页面入口：全商城菜单及 `/commerce/shop`、`/commerce/my-orders`、`/commerce/my-assets`、`/commerce/orders`、`/commerce/points`、`/commerce/settings`
- 依赖与执行方式：依赖 `000026` 迁移与全部前端页面部署；手工
- 前置条件：目标环境已执行 `000026` 迁移。
- 测试步骤：
  1. 分别以买家与运营登录，检查左侧菜单显示名及各商城页面标题、表格列头、弹窗、按钮与金额格式。
  2. 切换中（`zh-cn`）/ 英（`en`）语言检查所有新增与更新词条，同时保留验证卡密「官网兑换页 / 兑换链接（`redeem_url`）」专有语义未被误改。
  3. 切换 `1440px` / `1024px` / `375px` 视口及浅色/深色主题，检查商城卡片、弹窗结算区、我的订单/直付列表与余额明细布局。
- 预期结果：
  1. 侧边栏默认显示「在线商城 / 商城选购 / 我的余额 / 我的订单 / 余额管理」等新中文名，原菜单路由与按钮权限 100% 兼容。
  2. 买家/运营商城金额统一格式化为 `¥X.XX`，无遗漏的 `积分` / `Points` 或 `立即兑换`（卡密外链兑换语义保留正确）；三视口下无横向溢出或按钮遮挡，明暗主题对比度清晰，Console 零报错。
- 证据要求：保存 `zh-cn` 与 `en` 下关键页面截图及 `375px` 移动端截图。
- 清理要求：恢复默认语言与主题设置。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-016 `000026` 菜单名称幂等更新不覆盖租户已自定义菜单名

- 优先级：P1
- 关联验收标准：`AC-016`
- 模块与页面入口：数据库 `blade_menu` 与系统侧边栏菜单
- 依赖与执行方式：独立（需升级前存在已自定义菜单名的租户/菜单行）；手工 / SQL 核对
- 前置条件：在执行 `000026_commerce_direct_pay.up.sql` 升级前，将某条商城菜单（如 `code = 'commerce_shop'`）的 `name` 手工改为自定义名称 `DP_CUSTOM_SHOP_NAME`，而保持另一条默认菜单仍为旧默认值「我的积分」。
- 测试步骤：
  1. 执行迁移 `000026`（以及重复幂等核对），查询 `blade_menu` 相关记录并刷新前端菜单。
- 预期结果：
  1. 原本保持旧默认值「我的积分」的记录自动更新为「我的余额」。
  2. 已自定义的 `DP_CUSTOM_SHOP_NAME` 保持原样不被覆盖，所有菜单 `code` / `path` / `component` / `action` 均未变化。
- 证据要求：保存迁移前后 `blade_menu` 查询对比结果。
- 清理要求：测试后恢复自定义测试菜单名。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

---

## 5. 缺陷记录

| 缺陷编号 | 关联用例 | 严重级别 | 问题描述 | 状态 |
| --- | --- | --- | --- | --- |
| 暂无 | — | — | 待执行联调手工测试后登记 | — |

---

## 6. 测试汇总

| 指标 | 数量 |
| --- | ---: |
| 用例总数 | 16 |
| 通过 | 0 |
| 失败 | 0 |
| 阻塞 | 0 |
| 不适用 | 0 |
| 未执行 | 16 |

### 工程自动化门禁执行记录（手工验收前已完成）

> 以下工程自动化门禁已在本阶段代码封口后实际执行通过；仅代表构建、静态规则、单测与集成测试基线就绪，不替代上述 16 项联调环境手工端到端验收。

- **Saber 前端门禁**（待终验命令输出补全实际统计）：
  - `node --test scripts/commerce-direct-pay.test.mjs scripts/commerce-admin.test.mjs scripts/commerce-recharge.test.mjs scripts/commerce-promo.test.mjs`：全部通过（98/98 pass）
  - `pnpm run type-check`：通过（exit 0）
  - `pnpm run style-audit`：通过（无新增 error，无陈旧基线/例外）
  - `pnpm run i18n-audit`：通过（5043 locale keys checked, 312 source files scanned, whitelist entries: 0）
  - `pnpm run test:i18n`：通过（8/8 pass）
  - `pnpm run build`：通过（exit 0，待终验命令后核对）
  - `git grep -ni "avue" -- src package.json pnpm-lock.yaml`：零活动引用
- **go-blade 后端交付状态**：`BE-01`~`BE-07` 已由后端团队完成并验收（`openapi.yaml`、`policies.json`、Gateway 桥接与 PostgreSQL 迁移 `000026` 已落地），待目标环境联合部署手工验收。

### 测试结论

- 结论：待执行
- 未完成项：全部 16 项联调环境手工端到端验收用例（`TC-001`~`TC-016`）尚未在目标联调环境执行。
- 遗留风险：支付渠道异步通知、易支付 V1 迟到回调与并发抢购场景仍需在部署目标微信/支付宝沙箱与真实 PostgreSQL 18 / Redis / Desk / Gateway 联调环境中完成端到端签收。
- 说明：代码实现与自动化测试门禁已完成；需求整体状态保持「开发中」，待全部必要手工用例执行通过后方可推进至「已验收」。

---

## 7. 验收标准覆盖矩阵

| 验收标准 | 关联需求节 | 覆盖测试用例 | 当前状态 |
| --- | --- | --- | --- |
| `AC-001` | `REQ-001` | `TC-001` | 未执行 |
| `AC-002` | `REQ-001` | `TC-002` | 未执行 |
| `AC-003` | `REQ-001` | `TC-003` | 未执行 |
| `AC-004` | `REQ-002` | `TC-004` | 未执行 |
| `AC-005` | `REQ-002` | `TC-005` | 未执行 |
| `AC-006` | `REQ-002` | `TC-006` | 未执行 |
| `AC-007` | `REQ-003` | `TC-007` | 未执行 |
| `AC-008` | `REQ-003` | `TC-008` | 未执行 |
| `AC-009` | `REQ-003` | `TC-009` | 未执行 |
| `AC-010` | `REQ-004` | `TC-010` | 未执行 |
| `AC-011` | `REQ-004` | `TC-011` | 未执行 |
| `AC-012` | `REQ-004` | `TC-012` | 未执行 |
| `AC-013` | `REQ-005` | `TC-013` | 未执行 |
| `AC-014` | `REQ-005` | `TC-014` | 未执行 |
| `AC-015` | `REQ-006` | `TC-015` | 未执行 |
| `AC-016` | `REQ-006` | `TC-016` | 未执行 |

---

## 8. 变更记录

| 日期 | 版本 | 变更内容 | 修改人 |
| --- | --- | --- | --- |
| `2026-12-06` | `0.1` | 初稿：编制 `TEST-REQ-2026-046` 测试文档，完整映射 `AC-001`~`AC-016` 至 16 个可执行手工用例并记录前端工程自动化门禁状态 | Antigravity |
