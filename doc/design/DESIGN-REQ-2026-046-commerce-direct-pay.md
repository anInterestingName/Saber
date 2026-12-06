# 商城商品在线直付、组合支付与余额心智统一详细设计文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 功能/模块 | `pkg/xerr`、`api/proto/{commerce,settings}/v1`、`services/{commerce,system,desk,gateway}`、`Saber` 商城全端与双语词条 |
| 设计编号 | `DESIGN-REQ-2026-046` |
| 文档版本 | `0.2` |
| 关联需求 | [REQ-2026-046](../requirements/REQ-2026-046-commerce-direct-pay.md) |
| 关联数据库设计 | [DB-REQ-2026-046](../database/DB-REQ-2026-046-commerce-direct-pay.md) |
| 关联测试文档 | [TEST-REQ-2026-046](../test/TEST-REQ-2026-046-commerce-direct-pay.md) |
| 关联工单计划 | [工单总计划](../../../go-blade/.scratch/commerce-direct-pay/plan.md) · [工程规格](../../../go-blade/.scratch/commerce-direct-pay/spec.md) |
| 目标版本/迭代 | 单期全链路交付（`BE-01`~`BE-07` 与 `FE-01`~`FE-06` 已实现且自动化门禁通过，待目标环境人工验收） |
| 文档状态 | 开发中 |
| 设计负责人 | Antigravity |
| 评审人 | 后端 / 前端 / 数据库 / 测试（待指定） |
| 最后更新日期 | `2026-12-06` |

---

## 2. 设计摘要与关键决策

### 2.1 设计摘要

本设计在 `go-blade` 现有 `Commerce` 同库交易与 5 渠道收款底座上，以最小侵入方式落地“前端原位直付 + 底层固定比例过桥收款并自动原子成交（方案 B）”，并彻底解决用户下单与账目展示上的认知误解：
1. **双轨复用收款链路 + 独立直付意图状态机**：在 `blade_commerce_recharge_order` 引入 `order_scene`（`RECHARGE` | `DIRECT_PURCHASE`），新建 `blade_commerce_direct_purchase` 保存商品/SKU/数量/余额抵扣/实付现金快照及 `intent_state`；100% 复用支付宝、微信、通联、易支付 V1/V2 的下单、异步通知、在途查单、对账及退款审核通道。
2. **订单付款方式显式化与三端视图隔离**：扩展 `blade_commerce_order` 保存真实 `settlement_method`（兼容 `POINTS`、`DIRECT_PAY`、`MIXED`）及 `balance_points` / `cash_points` / `cash_amount_fen` / `cash_method` / `direct_purchase_id`；买家「充值记录」过滤只展示 `RECHARGE`，买家「余额明细」默认折叠 `balance_points == 0` 的纯直付 0 净变动过账流水，运营端全量审计可追溯。
3. **无锁等付 + 实收即时成交 + 并发兜底转余额**：扫码等待期间不锁卡密、不冻余额；渠道实收确认后即刻同事务完成 `DIRECT_PAY` 入账并执行严格锁序重检成交（或若售罄/改价/余额不足/VPN 冲突则走 `FALLBACK_CREDITED` 将实收安全留存余额并经 `Desk` + SSE 推送买家）。
4. **全端「余额 / 购买」心智统一**：在 `Saber` 商城全模块与默认菜单统一为「余额 / 购买」，并以纯整数 `BigInt` 将内部 1 分单位格式化为 `¥X.XX`。

### 2.2 关键技术决策

| 编号 | 决策 | 原因 | 影响 |
| --- | --- | --- | --- |
| `DEC-001` | 固定兑换比例常量化 `DirectPayPointsPerYuan = 100`（1 单位 = 1 分） | 任意商品价与任意零头余额抵扣均保持精确整数分，零舍入误差，与自定义充值规则解耦 | `services/commerce` 与 `Saber` 共用 `1 元 = 100` 约定 |
| `DEC-002` | 直付总开关独立为受管设置 `commerce.payment.direct_pay_enabled`（默认 `false`） | 运营可独立启停商品直付而不影响余额充值；就绪校验不依赖充值档位或自定义充值策略 | 扩展 `PaymentSettings` / `SavePaymentSettingsRequest`（正交不互覆） |
| `DEC-003` | 复用 `recharge_order` + `payment_order` 承接渠道资金，新增 `direct_purchase` 承载业务意图 | 避免多态化 `payment_order` 与重复建设 5 渠道适配、Webhook 验签、退款队列与对账 | `order_scene` 实现业务视角彻底分流 |
| `DEC-004` | 商品订单兼容 `POINTS` 并新增 `DIRECT_PAY` / `MIXED` 及 5 个不可变资金列 | 消除“直接下单却显示余额兑换”误解，支持运营按付款方式筛选及财务对账 | 存量订单回填 `balance_points = total_points` |
| `DEC-005` | 扫码等付期不冻结原余额、不预占卡密，实收时弹性重检与兜底转余额 | 避免买家关闭二维码后余额/库存被长期锁定，且天然兼容易支付 V1 无关单迟到实收 | 极端竞争场景安全落入 `FALLBACK_CREDITED` |
| `DEC-006` | 全局无环 DAG 锁序：`recharge_order → direct_purchase → product → sku → asset_account → (card \| payment_refund)` | 与既有 `order.Redeem`（`product → sku → asset_account → card`）和 `recharge`（`recharge_order → asset_account → payment_refund`）严格方向一致 | 零跨事务死锁风险 |
| `DEC-007` | 买家「余额明细」默认隐藏 `balance_points == 0` 的纯直付 0 净变动配对流水（提供开关） | 保持账户 `account_revision` 链与 `reconciliation` 借贷恒等不变，同时避免刷屏误解 | 运营与对账始终查询全量流水 |
| `DEC-008` | 已成交直付单（`COMPLETED`）拦截买家自助充值退款（`48236`），仅 `FALLBACK_CREDITED` 放行 | 防止绕过商品 `refundable = false` 规则及消费留痕直接套现退款 | 复用 `REQ-2026-042` 审批流，零新退款状态机 |
| `DEC-009` | `confirmPaid` 落库后同进程非阻塞立即触发一次 `TryFulfillDirectPurchase`，失败由 `worker` 3 秒兜底 | 将扫码付款到弹窗出卡密/下载/VPN 开通压缩至亚秒~2 秒级 | 不增加支付回调超时风险 |
| `DEC-010` | `Desk` 零数据库迁移复用定向收件箱（`DIRECT_PURCHASE_FALLBACK`），全端文案统一为「余额 / 购买」 | `000023` 已解除 DB CHECK，仅在 `desk/internal/model/inbox.go` 登记新事件即可精准推买家 | `Saber` 同步完成 `zh-cn`/`en` 与菜单默认名统一 |

### 2.3 改动范围

| 层级 | 改动内容 | 不涉及内容 |
| --- | --- | --- |
| 数据库 | `000026_commerce_direct_pay.up.sql`（新建 `blade_commerce_direct_purchase`，扩展 `order` / `recharge_order` / `asset_entry` 索引，幂等更新 `blade_menu` 默认名称）、`postgres.go` & `postgres_manifest.json` | 卡密、支付单、退款单、对账差异表、Desk 表结构 |
| `go-blade` 契约与底座 | `pkg/xerr/commerce.go`（`48233`–`48236`）、`api/proto/commerce/v1/{commerce,payment,payment_settings}.proto/.go`、`api/openapi/openapi.yaml`、`deploy/rpc/policies.json` | `settings.proto` 传输结构、权限码表 |
| `go-blade` 微服务 | `services/system`（注册 `PaymentDirectPayEnabled`）、`services/desk`（注册 `DIRECT_PURCHASE_FALLBACK` 通知常数）、`services/commerce`（`model` / `persistence` / `asset` / `catalog` / `order` / `payment/{configuration,recharge}` / `reconciliation` / `server`）、`services/gateway`（路由与 DTO） | `services/auth`、`services/ai`、`services/vpn` 核心表 |
| `Saber` 前端 | `src/api/commerce/{payment,selfService}.ts`、`src/views/commerce/{shop,my-orders,my-assets,orders,settings,selfServicePresentation,rechargePresentation}.ts/.vue`、`src/views/commerce/components/{shop-redemption-modal,shop-product-card,orders-list,order-detail-drawer,ledger,recharge-orders,payment-configuration,payment-routing-panel}.vue`、`src/lang/locales/{zh-cn,en}/commerce.ts` | 非商城业务模块、公共组件库与全局样式 Token |

---

## 3. 总体架构与核心流程

### 3.1 系统架构图

~~~mermaid
flowchart LR
    subgraph Saber["Saber 前端 (余额/购买心智)"]
        SHOP["在线商城 (/commerce/shop)<br/>shop-redemption-modal 原位直付/组合付"]
        MYORD["我的订单 (/commerce/my-orders)<br/>付款方式标签 + 待支付/直付记录"]
        MYBAL["我的余额 (/commerce/my-assets)<br/>仅主动充值记录 + 过账折叠明细"]
        ADMIN["运营订单/设置 (/commerce/{orders,settings})"]
    end

    SHOP & MYORD & MYBAL & ADMIN -->|HTTP JSON| GW["Gateway Handler<br/>直付路由 + 既有扩展路由"]
    GW -->|USER gRPC| COM["Commerce Service"]
    COM -->|受管开关读写| SYS["System SettingsService<br/>commerce.payment.direct_pay_enabled"]
    COM -->|兜底通知推送| DESK["Desk InboxService<br/>DIRECT_PURCHASE_FALLBACK → SSE"]
    COM -->|同库原子事务| DB[("PostgreSQL<br/>direct_purchase / recharge_order / order / asset_entry")]
    COM -->|下单 / 查单 / 回调 / 退款| CH["5 渠道适配器<br/>Alipay / WeChat / Allinpay / Epay V1 & V2"]
~~~

### 3.2 组件职责

| 组件 | 职责 | 输入 | 输出 |
| --- | --- | --- | --- |
| `commerce/payment/configuration` | 管理 `direct_pay_enabled` 受管开关、计算直付就绪度（不依赖档位/自定义规则）、返回 `GetDirectPayOptions` | 租户配置与绑定商户 | `DirectPayOptions`、`PaymentSettings` |
| `commerce/payment/recharge` | `CheckoutDirectPurchase` 建单、复用 `Notify`/`worker` 确认实收并触发直付成交、拦截已成交直付单退款、发送兜底通知 | 直付下单/取消/列表请求、渠道回调 | `DirectPurchaseCheckout`、`DirectPurchase` |
| `commerce/order` | 提供供直付复用且严格遵循锁序的原子成交内核 `FulfillFromDirectPurchase`；在列表/详情输出 `balance_points`/`cash_points`/`cash_amount_fen`/`cash_method` | 已入账事务会话与直付意图 | `model.Order` 或稳定 `fallback_reason` |
| `commerce/asset` | 新增 `CreditDirectPay`（写 `DIRECT_PAY` 分录）；`ListMyEntries` 支持 `include_direct_pass_through` 折叠纯直付过账 | 账户、收款单、筛选开关 | `EntryList` |
| `commerce/reconciliation` | `checkOrder` 兼容 `POINTS`/`BALANCE`/`DIRECT_PAY`/`MIXED` 并核对金额守恒与 `DIRECT_PAY` 入账事实 | 对账时间窗口 | `ReconcileResult` |

### 3.3 时序图 1：买家直付 / 组合支付建单与原位收银

~~~mermaid
sequenceDiagram
    actor Buyer as 买家
    participant Modal as shop-redemption-modal
    participant GW as Gateway
    participant COM as Commerce Service
    participant DB as PostgreSQL
    participant CH as 支付渠道

    Buyer->>Modal: 选择规格/数量, 勾选余额抵扣 + 微信支付
    Modal->>GW: POST /blade-commerce/shop/direct-pay/checkout
    GW->>COM: CheckoutDirectPurchase (含 expected_balance_points, expected_cash_amount_fen, sale_revision)
    COM->>COM: 1. 幂等重放检查 (request_id + request_hash)
    COM->>COM: 2. 权威校验 direct_pay_enabled & SKU/VPN 预检 (VerifyPurchase)
    COM->>DB: 事务(锁序: asset_account -> product -> sku)
    Note right of DB: 核验 available >= expected_balance_points<br/>核验 total - expected_balance == expected_cash >= 1<br/>统计未付直付单 < 5; 不冻结余额、不锁卡密
    DB-->>COM: 写入 recharge_order(DIRECT_PURCHASE) + direct_purchase(UNPAID) + payment_order(CREATED)
    COM->>CH: CreatePayment(现金实付 cash_amount_fen, 商品名摘要)
    CH-->>COM: 返回 QR / REDIRECT 收银指令
    COM->>DB: 更新 payment_order 为 PENDING 并保存指令
    COM-->>Modal: 返回 DirectPurchaseCheckout (弹窗原位切至扫码区)
~~~

### 3.4 时序图 2：渠道实收回调、即时成交与 `FALLBACK_CREDITED` 兜底

~~~mermaid
sequenceDiagram
    participant CH as 支付渠道
    participant GW as Gateway
    participant COM as Commerce Service
    participant DB as PostgreSQL
    participant DESK as Desk / SSE
    participant Modal as 买家弹窗 (3s轮询)

    CH->>GW: POST /blade-commerce/payment/notify/{channel}/{merchant_id}
    GW->>COM: NotifyPayment
    COM->>COM: 验签并校验商户/单号/实付金额
    COM->>DB: confirmPaid 事务 (recharge_order -> payment_order -> direct_purchase)
    Note right of DB: 置 payment_order=PAID, recharge_order=PENDING, direct_purchase=PAID_PENDING_FULFILL
    COM->>COM: 非阻塞即时调用 TryFulfillDirectPurchase (Worker 3s 轮询同样兜底)

    COM->>DB: 事务(严格锁序: recharge_order -> direct_purchase -> product -> sku -> asset_account -> card)
    DB->>DB: 写入 DIRECT_PAY (+cash_points) 入账分录并置 recharge_order=CREDITED
    alt 重检通过: 可售 & 未改价 & 库存足 & (余额+入账 >= total) & VPN有效
        DB->>DB: 写入 REDEMPTION (-total_points) → 创建订单(DIRECT_PAY/MIXED) → 分配卡密/资料/入队VPN
        DB-->>COM: 更新 direct_purchase = COMPLETED, 回写 order_id
        Modal->>COM: GET /blade-commerce/me/direct-purchases/detail
        COM-->>Modal: 返回 COMPLETED + 内联 OrderDetail → 自动跳 Step 3 立即使用
    else 重检失败: 售罄 / 改价 / 余额并发不足 / VPN冲突
        DB->>DB: 不扣款, 现金安全留在余额账户; 更新 direct_purchase = FALLBACK_CREDITED + reason
        COM->>DESK: SendTargetedNotification(Buyer, DIRECT_PURCHASE_FALLBACK)
        DESK-->>Modal: SSE 实时弹窗提醒; 轮询返回 FALLBACK_CREDITED → 引导重选或原路退款
    end
~~~

---

## 4. 并发、锁序与关键边界设计

### 4.1 全局无环 DAG 加锁顺序

为彻底消除并发支付确认、买家余额消费、卡密抢购与退款之间的死锁风险，Commerce 内所有写事务必须严格服从以下单向偏序：

$$\text{recharge\_order} \prec \text{direct\_purchase} \prec \text{product} \prec \text{sku} \prec \text{asset\_account} \prec (\text{card} \mid \text{payment\_refund})$$

- **直付建单事务**：`asset_account`（前置只读核验）不可与商品锁交叉成环——改为严格按 `product → sku → asset_account`（先锁商品/规格核对价格与库存，再锁账户核对余额与未付上限；在写 `recharge_order`/`direct_purchase` 时为新插入行，不持有旧行锁）。
- **直付自动成交事务**：按 `recharge_order → direct_purchase → product → sku → asset_account → card` 顺序加锁；若商品/SKU 已被删或不在事务内先行查到，可安全回退到 `FALLBACK_CREDITED`。
- **与现有链路一致性**：
  - `order.Redeem`：`product → sku → asset_account → card`（完全同向）；
  - `recharge.refund`：`recharge_order → asset_account → payment_refund`（完全同向）。

### 4.2 异常兜底原因码与应对矩阵

| `fallback_reason` | 触发条件 | 资金归宿 | 买家可执行后续操作 |
| --- | --- | --- | --- |
| `OUT_OF_STOCK` | 实收瞬间卡密库存已被其他买家买光 | 现金安全留存余额 | 重新选购其他规格，或申请原路退回现金 |
| `SALE_CHANGED` | 等付期间运营改价或修改规格版本 `sale_revision` | 现金安全留存余额 | 按新价重新下单，或申请原路退回现金 |
| `NOT_SALEABLE` | 等付期间商品/规格/类目被下架或停售 | 现金安全留存余额 | 购买其他商品，或申请原路退回现金 |
| `INSUFFICIENT_BALANCE` | 组合支付等付期间买家通过另一端花掉原余额导致 `available + cash_points < total_points` | 现金安全留存余额 | 补足余额后再买，或申请原路退回现金 |
| `VPN_CONFLICT` | VPN 销售总开关关闭或等待期间产生订阅变更冲突 | 现金安全留存余额 | 前往「我的订阅」确认或申请原路退回现金 |
| `FILE_UNAVAILABLE` | 电子资料绑定版本异常缺失 | 现金安全留存余额 | 联系运营或申请原路退回现金 |
| `ACCOUNT_FROZEN` | 支付等待期间管理员冻结买家账户 | `recharge_order` 保持 `PENDING`、`direct_purchase` 保持 `PAID_PENDING_FULFILL` | 账户解冻后由后台自动完成入账与兜底/成交 |

### 4.3 买家「余额明细」过账折叠规则

1. **纯直付成交单（`balance_points == 0 && intent_state == 'COMPLETED'`）**：
   - 在事务内依然真实写入两笔账本分录：
     1. `source_type = 'DIRECT_PAY'`, `source_id = recharge_id`, `delta = +cash_points`, `reason = "商品直付收款入账（订单：" + order_no + "）"`
     2. `source_type = 'REDEMPTION'`, `source_id = order_id`, `delta = -total_points`, `reason = "商品直付购买（" + product_name + "）"`
   - **默认折叠 SQL 条件**（当 `include_direct_pass_through = false` 时）：在 `ListMyEntries` 查询中，排除满足以下全部条件的成对过账流水：
     - `(source_type = 'DIRECT_PAY' AND EXISTS (SELECT 1 FROM blade_commerce_direct_purchase dp WHERE dp.tenant_id = ? AND dp.recharge_id = source_id AND dp.intent_state = 'COMPLETED' AND dp.expected_balance_points = 0))`
     - 或 `(source_type = 'REDEMPTION' AND EXISTS (SELECT 1 FROM blade_commerce_order o WHERE o.tenant_id = ? AND o.id = source_id AND o.settlement_method = 'DIRECT_PAY'))`
   - **永不折叠**：
     - 组合支付（`MIXED`）中净扣减余额的流水（默认隐藏其等额过账 `DIRECT_PAY` 或清晰展示净扣款与备注，详见 §5.3.2：`MIXED` 的 `DIRECT_PAY` `+cash_points` 默认同样可折叠，仅保留 `REDEMPTION` `-total_points` 并在 `reason` 写明「余额抵扣 ¥A.AA + 微信/支付宝实付 ¥B.BB」，或以净额提示标注，避免用户对净余额变化产生歧义）；
     - 兜底转余额单（`FALLBACK_CREDITED`）的 `DIRECT_PAY` `+cash_points` 分录**永远默认展示**；
     - 运营端 `ListEntries` 与对账 `reconciliation` **永远不折叠**。

---

## 5. API 与 Protobuf 契约设计

### 5.1 新增业务错误码（`pkg/xerr/commerce.go` & Gateway `ErrorProfile_PAYMENT`）

| 错误码 | 常量名 | HTTP 映射 | 触发场景与前端文案 |
| --- | --- | :---: | --- |
| `48233` | `CommerceDirectPayUnavailable` | `400/409` | 商品直付开关未开启或暂无可用收款渠道 |
| `48234` | `CommerceBalanceSufficient` | `400` | 提交组合抵扣时余额已足够全额支付（或误传无效组合参数） |
| `48235` | `CommerceDirectPayAmountInvalid` | `400` | 直付现金实付金额超出 `[1, 100_000_000]` 分区间 |
| `48236` | `CommerceDirectOrderRefundBlocked` | `409` | 对已自动成交的商品直付收款单直接调用充值自助退款接口 |

### 5.2 受管开关与接口清单

| 方法 | 路径 | RPC 名 | 权限 | 变更 |
| --- | --- | --- | --- | :---: |
| `GET` | `/blade-commerce/shop/direct-pay/options` | `GetDirectPayOptions` | `commerce:shop:redeem` | 新增 |
| `POST` | `/blade-commerce/shop/direct-pay/checkout` | `CheckoutDirectPurchase` | `commerce:shop:redeem` | 新增 |
| `GET` | `/blade-commerce/me/direct-purchases` | `ListMyDirectPurchases` | `commerce:shop:redeem` | 新增 |
| `GET` | `/blade-commerce/me/direct-purchases/detail` | `GetMyDirectPurchase` | `commerce:shop:redeem` | 新增 |
| `POST` | `/blade-commerce/me/direct-purchases/cancel` | `CancelMyDirectPurchase` | `commerce:shop:redeem` | 新增 |
| `GET/POST` | `/blade-commerce/payment/settings` | `GetPaymentSettings` / `SavePaymentSettings` | `commerce:payment:settings:*` | 扩展 |
| `GET` | `/blade-commerce/me/orders` & `/blade-commerce/orders` | `ListMyOrders` / `ListOrders` 等 | 原权限 | 扩展 |
| `GET` | `/blade-commerce/me/recharge/list` & `/blade-commerce/payment/recharges` | `ListMyRecharges` / `ListRecharges` | 原权限 | 扩展 |
| `GET` | `/blade-commerce/me/asset/entries` | `ListMyEntries` | `commerce:me:assets` | 扩展 |
| `POST` | `/blade-commerce/me/recharge/refund` | `ApplyMyRefund` | `commerce:me:recharge` \| `commerce:shop:redeem` | 扩展 |
| `GET` | `/blade-commerce/shop/products` | `ListProducts` | `commerce:shop:view` | 扩展 |

### 5.3 重点接口详细字段定义

#### 5.3.1 `DirectPayOptions` & `CheckoutDirectPurchaseRequest`

- **`GET /blade-commerce/shop/direct-pay/options?terminal=DESKTOP|MOBILE`**
  - 响应 `DirectPayOptions`：`enabled` (`bool`)、`methods` (`[]string`，按 `sort ASC` 排序的 `ALIPAY`/`WECHAT`)、`min_amount_fen` (`"1"`)、`max_amount_fen` (`"100000000"`)、`points_per_yuan` (`"100"`)。
- **`POST /blade-commerce/shop/direct-pay/checkout`**（`JSON_STRICT`、`BYPASS_REPLAY`、`omit_audit_payload`）
  - 请求 `CheckoutDirectPurchaseRequest`：
    - `sku_id`（必填雪花串）
    - `quantity`（必填 `1..100`）
    - `sale_revision`（必填正整数串）
    - `use_balance`（必填 `bool`）
    - `expected_balance_points`（非负整数串；`use_balance = false` 时必须为 `"0"`）
    - `expected_cash_amount_fen`（必填正整数串 `>= "1"`）
    - `method`（`ALIPAY` | `WECHAT`）
    - `terminal`（`DESKTOP` | `MOBILE`）
    - `request_id`（`^[A-Za-z0-9_-]{16,128}$`）
    - `confirmation`（`SERVICE` 类 VPN 商品必填预检令牌）
  - 响应 `DirectPurchaseCheckout`：`intent`（`DirectPurchase` 视图）、`instruction`（`PaymentInstruction` 二维码/跳转）、`order`（若同请求已快速成交则内联 `OrderDetail`）。

#### 5.3.2 `DirectPurchase` & 既有订单/充值/账本扩展字段

- **`DirectPurchase`**：`id`, `recharge_id`, `product_id`, `sku_id`, `product_name`, `sku_name`, `delivery_type`, `quantity`, `total_points`, `use_balance`, `expected_balance_points`, `cash_points`, `cash_amount_fen`, `cash_method`, `intent_state`, `order_id`, `fallback_reason`, `user_refundable` (`intent_state == 'FALLBACK_CREDITED'` 且商户允许用户退款且在窗口期内), `user_refund_disabled_reason`, `refund_ticket`, `expires_at`, `created_at`, `updated_at`。
- **`Order`**（向后兼容扩展）：保留 `settlement_method`、`total_points`；新增 `balance_points`、`cash_points`、`cash_amount_fen`、`cash_method`、`direct_purchase_id`、`recharge_id`（仅运营端或本人直付兜底场景按需返回）。`OrderListRequest` 新增可选 `settlement_method`（`""` / `"BALANCE"` / `"DIRECT_PAY"` / `"MIXED"`，其中 `"BALANCE"` 服务端等价匹配 `settlement_method IN ('POINTS','BALANCE')`）。
- **`RechargeOrder` / `AdminRechargeListRequest`**：新增 `order_scene`（`RECHARGE` | `DIRECT_PURCHASE`）与 `direct_order_id`（关联商品订单 ID）；买家 `ListMyRecharges` 强制附加 `WHERE order_scene = 'RECHARGE'`。
- **`ListMyEntriesRequest` & `Entry`**：请求新增 `include_direct_pass_through` (`bool`，默认 `false`)；响应 `Entry` 新增可选 `order_id` 方便从账本跳转对应商品订单。
- **`SavePaymentSettingsRequest` & `PaymentSettings`**：新增 `direct_pay_enabled` (`bool`)、`direct_pay_revision` (`string`)、`direct_pay_readiness_issues` (`[]string`)；保存时通过可选 `scope` 字段（`"RECHARGE"` | `"DIRECT_PAY"` | `"ADDRESSES"`）确保两开关完全正交更新。

---

## 6. 前端与文案心智统一设计

### 6.1 页面与组件改造明细

| 文件 | 改造点 |
| --- | --- |
| `src/api/commerce/payment.ts` & `selfService.ts` | 新增直付 API 与强类型；扩展 `Order` / `RechargeOrder` / `Entry` / `PaymentSettings` 类型定义 |
| `src/views/commerce/selfServicePresentation.ts` | 新增纯整数 `formatBalanceMoney(fenOrUnits)`（固定 `100` 分 = 1 元，输出 `¥X.XX`）、付款方式标签生成器 `orderPaymentMethodMeta(order)`、直付意图状态映射 `directPurchaseStateMeta` |
| `src/views/commerce/components/shop-redemption-modal.vue` & `shop.vue` | 弹窗右侧结算区支持「余额支付 / 微信直付 / 支付宝直付」切换与「优先抵扣可用余额」勾选；提交后原位切入复用 `recharge-cashier-panel.vue`（二维码/跳转/倒计时/3s 轮询）；成交后自动跳 Step 3；扩展 `sessionStorage` 恢复键值以兼容直付待付款态 |
| `src/views/commerce/my-orders.vue` & `orders-list.vue` & `order-detail-drawer.vue` | 商品订单列表与详情增加「付款方式」标签与「余额 + 现金」金额拆分；「我的订单」新增「待支付 / 直付记录」子视图，支持继续扫码、取消未付单及 `FALLBACK_CREDITED` 申请原路退款 |
| `src/views/commerce/my-assets.vue` & `ledger.vue` | 「余额明细」默认不展示纯直付 0 净变动过账流水，顶部工具栏增加「显示直付过账」开关；「充值记录」仅展示主动充值 |
| `src/views/commerce/orders.vue` & `recharge-orders.vue` | 运营「商品订单」增加付款方式列与筛选项，详情可跳关联收款单；「收款记录」增加业务类型标签与筛选（充值 / 直付），支持跳商品订单 |
| `src/views/commerce/components/payment-configuration.vue` & `payment-routing-panel.vue` | 增加独立「允许商品在线直付」开关卡片与独立就绪项诊断提示 |

### 6.2 「积分 / 兑换」→「余额 / 购买」全端文案映射规范

- **替换范围**：`Saber/src/lang/locales/zh-cn/commerce.ts` 与 `en/commerce.ts` 全文件；保持路由 path（如 `/commerce/points`、`/commerce/my-assets`）和权限码（`commerce:*`）不变。
- **核心术语映射**：
  - `积分` / `Points` → `余额` / `Balance`
  - `可用积分` / `可用积分不足` → `可用余额` / `可用余额不足`
  - `积分充值` → `余额充值`
  - `积分账户` / `积分明细` / `我的积分` → `余额账户` / `余额明细` / `我的余额`
  - `兑换商品` / `立即兑换` / `兑换订单` → `购买商品` / `立即购买` / `商品订单`
  - **保留不误改的专有词汇**：卡密商品自身的「外部兑换链接 / 兑换地址（`redeemUrl`）」、通用「兑换须知」中的卡密平台兑换含义（仅把涉及站内购买流程的「兑换须知」调整为「购买须知」）。

---

## 7. Desk 通知复用与可观测性

1. **Desk 通知事件扩展（零 Desk 数据库迁移）**：
   - 在 `services/desk/internal/model/inbox.go` 的 `KnownInboxEventTypes()` 与 `IsValidInboxEventType()` 新增 `InboxEventDirectPurchaseFallback = "DIRECT_PURCHASE_FALLBACK"`，业务单据类型 `BizType = "DIRECT_PURCHASE_FALLBACK"`（24 字符 `<= varchar(32)`），`ActionStatus = "INFO"`。
   - Commerce 触发 `FALLBACK_CREDITED` 时通过 `Desk.SendTargetedNotification` 向买家本人发送站内消息（`ActionURL = "/commerce/my-orders?view=direct&id=" + directPurchaseID`），并在 `Gateway` 推送 SSE 事件，保证即使用户关闭浏览器弹窗也能在上线后感知转余额事实。
2. **结构化日志与监控指标**：
   - 结构化日志记录 `direct_purchase_id`、`recharge_id`、`order_scene`、`fallback_reason`、`fulfill_attempts`；严禁打印卡密明文或渠道密钥。
   - 新增日志告警：单小时同租户出现高频 `FALLBACK_CREDITED`（如连续 ≥ 5 笔 `OUT_OF_STOCK` / `SALE_CHANGED`）输出 `[ALERT]` 告警，便于运营及时补货或排查价格变动。

---

## 8. 实施工单规划与验收矩阵

### 8.1 双仓工单拆解（待评审后执行）

| 工单号 | 仓库 | 交付范围 | 依赖 |
| --- | --- | --- | --- |
| `BE-01` | `go-blade` | 迁移 `000026_commerce_direct_pay.up.sql`、`postgres.go`/`postgres_manifest.json`、错误码 `48233`–`48236`、`PaymentDirectPayEnabled` 定义与 Proto/Gateway 契约生成 | 无 |
| `BE-02` | `go-blade` | `System` 注册 `PaymentDirectPayEnabled`；`Desk` 注册 `DIRECT_PURCHASE_FALLBACK`；`Commerce` model/persistence 更新 | `BE-01` |
| `BE-03` | `go-blade` | `configuration` 直付开关与就绪度；`GetDirectPayOptions` 与 `CheckoutDirectPurchase`（纯直付 + 组合抵扣 + 5 笔未付限流） | `BE-02` |
| `BE-04` | `go-blade` | `confirmPaid` 非阻塞即时成交 + `worker` 3 秒重试补偿 + `order.FulfillFromDirectPurchase` 严格锁序 + `FALLBACK_CREDITED` 与 Desk 通知 | `BE-03` |
| `BE-05` | `go-blade` | `ListMyDirectPurchases` / `GetMyDirectPurchase` / `CancelMyDirectPurchase`、`ApplyMyRefund` 场景校验与 `48236` 拦截 | `BE-04` |
| `BE-06` | `go-blade` | `Order` / `RechargeOrder` / `AssetEntry`（过账折叠）/ `ListProducts(only_redeemable)` / `reconciliation.checkOrder` 扩展 | `BE-04` |
| `BE-07` | `go-blade` | Gateway 路由与 DTO 映射、OpenAPI 同步、真实 PG 18 空库/升级/并发抢购集成测试、`check.ps1` 全门禁 | `BE-01`~`BE-06` |
| `FE-01` | `Saber` | API/类型定义、纯整数 `formatBalanceMoney` 展示工具、`zh-cn`/`en` 全量「余额 / 购买」词条与菜单名称协同 | `BE-07` |
| `FE-02` | `Saber` | `shop-redemption-modal.vue` & `shop.vue` 原位直付、组合抵扣勾选、嵌套扫码收银台、自动跳 Step 3 与本地恢复 | `FE-01` |
| `FE-03` | `Saber` | `my-orders.vue` / `orders-list.vue` / `order-detail-drawer.vue` 付款方式标签与「待支付 / 直付记录」子视图 | `FE-01` |
| `FE-04` | `Saber` | `my-assets.vue` / `ledger.vue` 过账折叠与展开开关、充值记录隔离验证 | `FE-01` |
| `FE-05` | `Saber` | 运营端 `orders.vue` / `recharge-orders.vue` / `payment-configuration.vue` 付款方式筛选、业务类型互跳与直付开关 | `FE-01` |
| `FE-06` | `Saber` | `Saber` `type-check` / `style-audit` / `i18n-audit` / `test:i18n` / `build` / 无 Avue 门禁及测试验收文档编写 | `FE-02`~`FE-05` |

### 8.2 核心测试覆盖矩阵

| 测试场景 | 层级 | 关键断言 | 关联 AC |
| --- | --- | --- | --- |
| 开关正交保存与 1 分起付 | 集成 | 不配档位可启用直付；¥0.01 可建单且互不覆盖充值开关 | `AC-001`~`AC-003` |
| 纯直付与组合支付原位成交 | 集成 / E2E | 实收后自动生成 `DIRECT_PAY` / `MIXED` 订单与交付，余额与现金分毫不差 | `AC-004`~`AC-006` |
| 订单、充值记录、余额明细三端隔离 | 集成 / E2E | 充值记录无直付单；余额明细默认隐藏 0 净变动过账；运营/对账全量平账 | `AC-007`~`AC-009` |
| 并发抢单售罄与余额并发消耗 | PG 并发集成 | 仅 1 人成交，其余人实收安全留存余额并置 `FALLBACK_CREDITED` 且发 Desk 通知 | `AC-010`~`AC-012` |
| 直付退款与防绕过拦截 | 集成 | `FALLBACK_CREDITED` 可提交人工审核退现金；`COMPLETED` 调充值退款返回 `48236` | `AC-013`, `AC-014` |
| 菜单与双语文案一致性 | 门禁 / PG | `blade_menu` 幂等改名不破路由；`i18n-audit` 与 `test:i18n` 全通过 | `AC-015`, `AC-016` |

---

## 9. 发布、回滚与变更记录

### 9.1 发布与回滚

- **上线顺序**：PostgreSQL `000026` 迁移 → `system` → `desk` → `commerce` → `gateway` → `Saber` 静态资源 → 运营在后台开启「允许商品在线直付」。
- **紧急回滚**：关闭 `commerce.payment.direct_pay_enabled` 即可毫秒级停止新建直付订单，在途支付单回调、自动兜底与退款流程继续完整运作，无需停服或回退表结构。

### 9.2 变更记录

| 日期 | 版本 | 变更内容 | 原因 | 影响 | 修改人 |
| --- | --- | --- | --- | --- | --- |
| `2026-12-06` | `0.1` | 初稿：完成方案 B 详细技术设计、API 契约、锁序、视图隔离与双仓 13 个工单拆解 | 指导 `REQ-2026-046` 评审与后续编码实施 | Commerce、System、Desk、Gateway、Saber | Antigravity |
| `2026-12-06` | `0.2` | 同步双仓研发与门禁状态：`BE-01`~`BE-07` 与 `FE-01`~`FE-06` 已实现并对齐契约，新增关联 `TEST-REQ-2026-046`，状态更新为「开发中」（待目标环境人工验收） | 记录实现完成与自动化验证基线 | Commerce、System、Desk、Gateway、Saber | Antigravity |
