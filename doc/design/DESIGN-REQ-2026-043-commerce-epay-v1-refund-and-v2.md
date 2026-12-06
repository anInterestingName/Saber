# 易支付 V1 退款协议完善与易支付 V2 完整标准协议接入详细设计文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 功能/模块 | `services/commerce/internal/payment/{channel,configuration,recharge,promo}`、`services/gateway`、`api/proto/commerce/v1`、`Saber` 支付设置/退款审核/充值订单 |
| 设计编号 | `DESIGN-REQ-2026-043` |
| 文档版本 | `0.2` |
| 关联需求 | [REQ-2026-043](../requirements/REQ-2026-043-commerce-epay-v1-refund-and-v2.md) |
| 关联数据库设计 | [DB-REQ-2026-043](../database/DB-REQ-2026-043-commerce-epay-v1-refund-and-v2.md) |
| 关联测试 | [TEST-REQ-2026-043](../test/TEST-REQ-2026-043-commerce-epay-v1-refund-and-v2.md) |
| 目标版本/迭代 | 单期全链路交付（`BE-01`~`BE-06` & `FE-01`~`FE-04` 开发与工程自动化/PG 18 集成验证已完成，待目标环境人工验收） |
| 文档状态 | 开发中 |
| 设计负责人 | Antigravity |
| 评审人 | 后端 / 前端 / 数据库 / 测试（待指定） |
| 最后更新日期 | `2026-12-05` |

---

## 2. 设计摘要与范围

### 2.1 设计摘要

本设计以标准协议隔离与资金安全为第一原则：
1. **易支付 V1（`EPAY`）补齐标准退款与零重发保护**：在 `channel/epay.go` 实现标准 `POST /api.php?act=refund` 并增强 `GET /api.php?act=order` 对已退状态的识别；在 `recharge/refund_worker.go` 对不支持 `QueryRefund` 的通道引入“**出站前落盘 `UNKNOWN(CHANNEL_SUBMITTED)` 防重发屏障**”，一旦发生网络超时、5xx 或崩溃重启，先只读核对 `act=order`，若仍无法确认已退则停留在 `MANUAL_CONFIRM`（保持积分冻结/暂停入账并定向通知运营），由运营通过 `ResolveManualRefund` 人工核实结案。
2. **易支付 V2（`EPAY_V2`）完整标准协议接入**：新增独立通道 `EPAY_V2` 与适配器 `channel/epay_v2.go`，实现基于 `SHA256WithRSA`（`sign_type=RSA`）+ ±300 秒 `timestamp` 防重放的 `/api/pay/create`、`/api/pay/query`、`/api/pay/close`、`/api/pay/refund`、`/api/pay/refundquery` 与异步通知验签，复现有公网 443 SSRF 隔离拨号器与主机熔断器，天然接入现有自动退款与逐笔对账闭环。
3. **跨模块与 Saber 协同**：解除数据库与配置层对 `EPAY` 退款开关的强制禁开限制，修正对账任务对 V1 退款查询的误报，促销规则通过 `channel.IsEpay` 同时覆盖 `EPAY` 与 `EPAY_V2`，并在 Saber 完成 `EPAY_V2` 商户表单、V1 退款开关解锁与 `MANUAL_CONFIRM` 审核抽屉人工结案闭环。

### 2.2 关键技术决策

| 编号 | 决策 | 原因 | 影响 |
| --- | --- | --- | --- |
| `DEC-001` | 独立通道枚举：`EPAY`（V1）与 `EPAY_V2`（V2）分离 | V1（MD5 密钥、`/mapi.php`）与 V2（RSA 公私钥、`/api/pay/*`）凭据模型、签名、响应码及能力完全不同 | 存量 `EPAY` 商户、订单与通知 URL 零迁移成本；两代可同租户并存 |
| `DEC-002` | 数据库全面开放 `EPAY` / `EPAY_V2` 退款双开关，保留新建默认双 `false` | 通用 V1（含 ZPay）支持 `act=refund` 但各商户开通情况不同，应由运营显式授权控制 | 移除 `ck_c_payment_merchant_refund_policy` 的 `EPAY` 硬禁用，保留 `allow_user_refund => allow_refund` |
| `DEC-003` | `EPAY` V1 `act=refund` 仅对确定性未执行拒绝返回 `RefundFailed` | 防止“系统繁忙/超时/非标中文提示”误判为失败导致积分被释放而钱已退出的资损 | 超时、5xx、解析异常与未知提示全部归类 `ErrUnknown` |
| `DEC-004` | V1 退款采用“出站前 CAS 转 `UNKNOWN(CHANNEL_SUBMITTED)`”防重发屏障 | `act=refund` 无 `out_refund_no` 幂等键且部分 V1 站点无退款查询；崩溃或超时后重发会重复退款 | 严格保证对同一退款任务最多发出 1 次 `act=refund` HTTP 请求 |
| `DEC-005` | 新增退款状态 `MANUAL_CONFIRM` 与独立审计列 `manual_resolved_*` | 人工核实结案发生于初审通过之后，需保留初审人员/时间并记录最终核实人/时间/说明 | 避免覆盖 `reviewed_*`；部分索引 `ix_c_payment_refund_check` 自动排除该状态 |
| `DEC-006` | 人工核实待办复用 `blade_desk_inbox`，使用独立 `biz_type = 'PAYMENT_REFUND_MANUAL'` | `uq_desk_inbox_idempotent` 含 `(tenant_id, recipient_user_id, event_type, biz_type, biz_id)`，复用 `PAYMENT_REFUND` 会与初审通知冲突 | 零 Desk 表迁移即可实现多运营定向推送、独立红点与全员实时消红点 |
| `DEC-007` | `EPAY_V2` 关单 `/api/pay/close` 支持平滑降级 | 少数 V2 派生网关未开放 `/api/pay/close`（返回 404 或未实现），不应导致取消/超时 Worker 报错卡死 | HTTP 404 或明确未实现时返回 `PaymentPending, nil`，由 30 分钟优惠码释放与 7 天低频补查兜底 |
| `DEC-008` | `reconcileRefundFacts` 跳过 `!channel.SupportsRefundQuery` 通道 | 现有 `reconcileTransactions` 会遍历所有 `SUCCEEDED` 退款单调 `QueryRefund`，V1 原先必报错 | 消除 `EPAY` V1 对账虚警；`EPAY_V2` 正常执行逐笔退款核对 |
| `DEC-009` | 促销 `allow_epay` 使用 `channel.IsEpay(provider)` 同时覆盖 `EPAY` 与 `EPAY_V2` | 业务语义上「允许用于易支付」面向所有易支付聚合通道而非仅 V1 | `promo/pricing.go` 统一判别，防止 `EPAY_V2` 绕过活动渠道限制 |

### 2.3 改动范围

| 层级 | 改动内容 | 不涉及内容 |
| --- | --- | --- |
| 数据库 | `000021_commerce_epay_v1_refund_and_v2.up.sql`、`postgres_manifest.json`、`schema/payment_postgres_integration_test.go` | `blade_desk_inbox`、`blade_commerce_asset_entry` |
| `go-blade` 契约 | `api/proto/commerce/v1/payment.proto`、`*.pb.go`、`http-contract.json`、`api/openapi/openapi.yaml`、`deploy/rpc/policies.json` | `commerce.proto`、`desk.proto`、`system.proto` |
| `go-blade` 后端 | `services/commerce/internal/payment/{channel,configuration,recharge,promo}`、`services/gateway/internal/handler/commerce_payment_notice.go` | `services/desk`、`services/system`、`services/vpn` |
| `Saber` 前端 | `src/api/commerce/payment.ts`、`src/views/commerce/{orders.vue,rechargePresentation.ts,components/*}`、`src/lang/locales/{zh-cn,en}/commerce.ts`、`scripts/commerce-recharge.test.mjs` | 非支付/非充值页面、公共基础布局（Saber 现行无 `ja` 目录） |

---

## 3. 总体设计

### 3.1 架构图

~~~mermaid
flowchart LR
    Saber["Saber 前端<br/>(支付设置 / 退款审核 / 充值订单 / 充值弹窗)"] -->|HTTP JSON| GW[Gateway HTTP + Notify]
    GW -->|USER RPC| COM_CFG["Commerce Configuration<br/>(商户策略 / 凭据校验)"]
    GW -->|USER RPC| COM_REC["Commerce Recharge<br/>(下单 / 关单 / 审核 / 人工核实)"]
    GW -->|MACHINE RPC| COM_REC

    COM_REC --> CH_FAC["Channel Factory<br/>(epayTransport + Host熔断)"]
    CH_FAC --> V1["epayAdapter (EPAY V1)<br/>MD5 + mapi/order/refund"]
    CH_FAC --> V2["epayV2Adapter (EPAY_V2)<br/>RSA2 + /api/pay/*"]

    COM_REC -->|MACHINE RPC| SYS["System (解析退款权限人)"]
    COM_REC -->|MACHINE RPC| DESK["Desk (PAYMENT_REFUND_MANUAL 定向收件箱)"]
    COM_REC --> PG[(PostgreSQL)]
~~~

### 3.2 组件职责

| 组件 | 职责 | 输入 | 输出 |
| --- | --- | --- | --- |
| `channel` (`channel.go`, `support.go`, `epay_transport.go`) | 维护 `Epay` / `EpayV2` 常量、能力查询 `IsEpay`/`SupportsRefundQuery`、凭据校验与 SSRF 公网 443 隔离传输 | `Merchant`、配置字段 | `Adapter` 实例、标准领域结果 |
| `channel/epay.go` | 完善 V1 `Refund`（`act=refund`）与 `QueryPayment` 已退态识别 | `RefundRequest` / 订单号 | `Refund` / `Payment` / `ErrUnknown` |
| `channel/epay_v2.go` | 实现标准 V2 全协议（RSA 加签验签、±300s 校验、下单/查单/关单/通知/退款/退查） | `CheckoutRequest` / `RefundRequest` / `Notice` | `Checkout` / `Payment` / `Refund` |
| `configuration/merchant.go` | 解禁 `EPAY` 退款开关，支持 `EPAY_V2` 网关规范化与双开关读写校验 | `SavePaymentMerchantRequest` | `PaymentMerchant` |
| `recharge` (`refund_worker.go`, `review.go`, `refund.go`, `query.go`, `reconcile.go`, `cancel.go`, `worker.go`, `notifier.go`) | 落地 V1 防重发屏障、`MANUAL_CONFIRM` 流转、`ResolveManualRefund` 事务结案、`PAYMENT_REFUND_MANUAL` 定向通知与消红点、对账跳过 V1 `QueryRefund`、V2 关单降级与 30m 兜底 | 退款任务 / 运营核实请求 | 终态退款单、账本分录、收件箱事件 |
| `promo/pricing.go` | 通过 `channel.IsEpay` 统一判断 `allow_epay` 限制 | `PricingInput` | 试算/下单放行或 `48224` |
| `gateway` (`commerce_payment_notice.go` 等) | 允许 `EPAY_V2` GET/POST 异步通知路由；生成 `ResolveManualRefund` 路由与 OpenAPI 同步 | HTTP 请求 | gRPC 调用与协议应答 |

### 3.3 新增依赖

不适用（RSA 加签验签全部使用 Go 标准库 `crypto`、`crypto/rsa`、`crypto/sha256`、`crypto/x509`、`encoding/base64`、`encoding/pem`，无需新增外部依赖）。

---

## 4. 核心流程与协议详细设计

### 4.1 易支付 V1（`EPAY`）协议完善设计

#### 4.1.1 `Refund`（`POST /api.php?act=refund`）

- **请求路径**：`{gateway}/api.php?act=refund`（沿用 `epayTransport` 与按主机隔离的 `httpclient.Client`）。
- **请求方法与格式**：`POST`，`Content-Type: application/x-www-form-urlencoded`。
- **请求参数**：
  - `pid`：商户号（`a.pid`）
  - `key`：共享密钥（`a.key`）
  - `out_trade_no`：`req.OrderNo`
  - `trade_no`：`req.TradeNo`（非空时传，对应文档「特殊可选」）
  - `money`：`fenToYuan(req.AmountFen)`（整笔退款金额，两位小数元）
- **前置校验**：调用 `validateRefund(req)`（要求 `OrderNo`、`RefundNo` 符合 `^[A-Za-z0-9_-]{1,32}$` 且 `AmountFen > 0`）。
- **响应判定与安全边界**：
  - 解析 `{code: epayValue, msg: string}`。HTTP 非 200、网络错误、超时或 JSON 解析失败，**一律返回 `ErrUnknown`**。
  - `code == "1"`：返回 `Refund{State: RefundSucceeded, OrderNo: req.OrderNo, TradeNo: req.TradeNo, RefundNo: req.RefundNo, AmountFen: req.AmountFen, Currency: CNY, RefundedAt: time.Now().UTC()}`（因 V1 不返回平台退款流水号，`ChannelNumber` 留空）。
  - `code != "1"`：仅当 `isEpayCredentialError(code, msg)` 命中，或 `normalizeEpayMsg(msg)` 明确命中以下**确定性未执行拒绝白名单**（大小写/标点归一后子串匹配）时，返回 `Refund{State: RefundFailed, OrderNo: req.OrderNo, TradeNo: req.TradeNo, RefundNo: req.RefundNo}`：
    - 权限/开关关闭：`未开启订单退款`、`退款api未开启`、`未开通退款`、`不支持退款`、`refund api disabled`、`refund not enabled`
    - 订单不存在/未支付：`订单不存在`、`订单号不存在`、`未找到该订单`、`查无此订单`、`订单未支付`、`未付款`、`order not found`、`not paid`
    - 金额非法/超限：`退款金额`（含“大于”“超过”“不能大于”“有误”）、`exceeds`、`invalid money`
  - **严格兜底**：对于“系统繁忙”“网络超时”“操作失败”“该订单已退款”等任何非明确未出款提示，一律返回 `ErrUnknown`，交由后续查单与 `MANUAL_CONFIRM` 判定。

#### 4.1.2 `QueryPayment`（`GET /api.php?act=order`）已退态增强

- 沿用现有 `GET /api.php?act=order&pid=...&key=...&out_trade_no=...`。
- 除现有 `status == "0"`（`PaymentPending` / `PaymentClosed`）与 `status == "1"`（`PaymentPaid`）外：
  - 当 `result.Status == "2"`，或 `result.TradeStatus` 为 `"TRADE_REFUND"` / `"REFUND"` / `"REFUND_SUCCESS"` 时，先调用 `a.payment(...)` 校验 `out_trade_no`、`pid`、支付方式及金额合法性；校验通过后设置 `p.HasRefund = true` 并返回 `PaymentPaid`。
  - 正常对账若检测到 `HasRefund == true` 且本地退款单非 `SUCCEEDED`，记为 `REFUND_MISMATCH`；若处于 V1 退款异常查单阶段检测到 `HasRefund == true`，可直接确认上游已退。

#### 4.1.3 防重发屏障与 `MANUAL_CONFIRM` 迁移时序

~~~mermaid
sequenceDiagram
    participant W as refund_worker
    participant DB as PostgreSQL
    participant EP as 易支付 V1 网关
    participant NOTIF as System / Desk
    actor Ops as 运营人员

    W->>DB: 1. 认领到期单 (next_check_at <= now -> lease)
    W->>DB: 2. 对 !SupportsRefundQuery 且 state='PENDING'：<br/>CAS 置 state='UNKNOWN', failure_code='CHANNEL_SUBMITTED'
    Note over W,DB: 若进程在此后任意时刻崩溃，重启后 state 已是 UNKNOWN，绝不再发 act=refund
    W->>EP: 3. 单次 POST /api.php?act=refund
    alt code = 1
        W->>DB: completeRefund -> SUCCEEDED
    else 明确未执行拒绝 (RefundFailed)
        W->>DB: RESTORE_PENDING -> restoreRefund -> FAILED
    else 超时 / 5xx / 未知结果 (ErrUnknown)
        W->>EP: 4. 只读 GET /api.php?act=order
        alt 返回 HasRefund=true
            W->>DB: completeRefund -> SUCCEEDED
        else 仍返回 status=1 或查单失败
            W->>DB: 5. CAS 转 MANUAL_CONFIRM<br/>(failure_code='EPAY_MANUAL_CONFIRM_REQUIRED', next_check_at=NULL, revision+1)
            W->>NOTIF: 6. 发送 PAYMENT_REFUND_PENDING (biz_type='PAYMENT_REFUND_MANUAL')
            Ops->>DB: 7. 核实易支付后台后调用 ResolveManualRefund(revision)
            W->>NOTIF: 8. ResolveInboxByBiz('PAYMENT_REFUND_MANUAL') + 通知买家
        end
    end
~~~

- **重启认领分支**：当 `refund_worker` 在重启或补偿周期认领到 `state = 'UNKNOWN'` 且 `!SupportsRefundQuery(order.Channel)` 时，**直接跳过 `adapter.Refund`**，走步骤 4（只读 `adapter.QueryPayment` → 仍无法确认则转 `MANUAL_CONFIRM`）。
- **人工核实结案事务规则（`ResolveManualRefund`）**：
  1. 权限与数据范围：`session` 验证通过且通过 `lockRecharge(ctx, tx, rechargeID, true)` 校验 `DataScope`。
  2. 全局防死锁锁序：`recharge_order` → `asset_account` → `payment_refund`（与 `ApproveRefundReview` / `RejectRefundReview` 完全一致）。
  3. 乐观锁校验：`refund.State == "MANUAL_CONFIRM" && refund.Revision == expectedRev`，否则返回 `xerr.CommerceRefundAlreadyHandled`（业务码 **`48232`**）。
  4. `outcome == "CONFIRMED_SUCCEEDED"`：
     - `channel_refund_no` 可选（Trim 后 ≤ 128 字符、无控制字符/NUL，非空写入否则置 `NULL`）；
     - 置 `state = 'SUCCEEDED'`、`refunded_at = now`、`failure_code = ''`、`next_check_at = NULL`、`manual_resolved_by = Actor.UserID`、`manual_resolved_at = now`、`manual_resolution_note = note`、`revision = expectedRev + 1`；
     - 若 `refund.HoldMode == "CREDIT_PAUSE"`，同步更新 `recharge_order` `WHERE id = ? AND credit_state = 'REFUND_HELD'` → `credit_state = 'CANCELLED', credit_failure_code = '', next_credit_at = NULL`。
  5. `outcome == "CONFIRMED_FAILED"`：
     - 禁止传入 `channel_refund_no`（非空返回 `domain.Invalid()`）；
     - 若 `refund.HoldMode == "POINTS"`（`HoldEntryID != nil`），经用户上下文调用 `asset.ReleaseRechargeRefund` 生成 `REFUND_RELEASE` 释放占分；
     - 若 `refund.HoldMode == "CREDIT_PAUSE"`，将 `recharge_order` `credit_state` 从 `REFUND_HELD` 恢复为 `PENDING`（`next_credit_at = now`）；
     - 置 `state = 'FAILED'`、`failure_code = 'MANUAL_CONFIRMED_FAILED'`、`release_entry_id`、`next_check_at = NULL`、`manual_resolved_by`、`manual_resolved_at`、`manual_resolution_note`、`revision = expectedRev + 1`。
  6. 事务提交后通知：`NotifyManualRefundResolved` 先调用 `Desk.ResolveInboxByBiz(ctx, tenant, "PAYMENT_REFUND_MANUAL", refund.ID, ...)` 消除全员待核实红点，再向买家发送结果通知 `PAYMENT_REFUND_RESULT`（使用区分用 `biz_type` 或安全幂等策略；说明见下节）。

> **关于买家端 `PAYMENT_REFUND_RESULT` 通知幂等键说明**：由于审核通过进入 `PENDING` 时 `ApproveRefundReview` 已向买家发送过一次 `(PAYMENT_REFUND_RESULT, PAYMENT_REFUND, refund.ID)`「审核通过，退款处理中」通知；`ResolveManualRefund` 向买家发送最终人工结案结果时使用 `biz_type = 'PAYMENT_REFUND_MANUAL'`，与初审结果通知互不覆盖，买家可清晰看到「退款已确认到账」或「退款未成功，积分已退回账户」两条完整时间线记录。

---

### 4.2 易支付 V2（`EPAY_V2`）完整标准协议设计

#### 4.2.1 凭据与签名算法

- **渠道常量**：`EpayV2 = "EPAY_V2"`。
- **凭据字段**（`ValidateCredentials`）：
  - 仅允许且必填：`private_key`（商户 RSA 私钥，PKCS#1 或 PKCS#8 PEM，≥ 2048 位）、`public_key`（平台 RSA 公钥，SubjectPublicKeyInfo PEM，≥ 2048 位），复现有 `support.go` 的 `privateKey()` 与 `publicKey()` 严格校验。
  - `merchant_ref`：`pid`；`gateway_url`：经 `NormalizeEpayGateway` 校验的公网 HTTPS 域名；`app_ref`：`domain.Digest(gateway)`。
- **传输安全**：`Factory.New` 对 `EPAY_V2` 同样走 `epayClient(host)`（`epayTransport` 公网 443 SSRF 隔离 + 按网关主机隔离熔断）。
- **RSA2（`SHA256WithRSA`）签名与验签**：
  1. 收集请求参数或接收参数映射（`map[string]string`），**剔除** `sign`、`sign_type` 以及值为 `""` 的字段（注意：数值 `"0"` 是有效内容，不可剔除）。
  2. 按键名 UTF-8 字节序（ASCII）升序排序，拼接为 `k1=v1&k2=v2&...`（不进行 URL 编码，也不拼接密钥）。
  3. 请求签名：使用商户私钥计算 `crypto.SHA256` 摘要并调用 `rsa.SignPKCS1v15`，输出标准 Base64 写入 `sign`，同时写入 `sign_type = "RSA"` 与 `timestamp = strconv.FormatInt(time.Now().Unix(), 10)`。
  4. 响应与回调验签：先检查响应/回调参数中的 `timestamp`（解析 10 位 Unix 秒，与 `time.Now().UTC()` 差值绝对值超过 `300s` 即返回 `ErrSignature`），再使用平台公钥 `rsa.VerifyPKCS1v15` 对 `sign` 进行 Base64 解码后验签，失败一律返回 `ErrSignature`。
  5. **响应 JSON 兼容解析**：V2 标准响应可能扁平返回字段（如 `{"code":0,"trade_no":"...","pay_type":"jump","pay_info":"...","sign":"...","timestamp":"..."}`），也可能嵌套在 `"data": {...}` 对象中，签名覆盖顶层或平铺业务参数。适配器应支持标准化提取：优先验签顶层签名字段（若网关响应含 `sign` 与 `timestamp` 则强制验签；对显式 `code != 0` 的错误响应按错误码分流），同时兼容平铺与 `data` 包装结构。

#### 4.2.2 V2 接口端点契约表

| 方法 | 路径与 HTTP 方法 | 关键请求参数 | 响应映射与核对规则 |
| --- | --- | --- | --- |
| `Checkout` | `POST /api/pay/create`（表单） | `pid`, `method`（桌面 `web` / 移动 `jump`）, `type`（`alipay`/`wxpay`）, `out_trade_no`, `money`, `name`, `notify_url`, `return_url`（可选）, `clientip`（有效 IP 时）, `timestamp`, `sign_type=RSA`, `sign` | 校验 `code == 0` 且验签；`pay_type == "qrcode"` 返回 `Kind="QR"`；`pay_type IN ("jump","urlscheme","html")` 且通过安全 URL 校验返回 `Kind="REDIRECT"`（长度 ≤ 4096、无反斜杠） |
| `QueryPayment` | `POST /api/pay/query`（表单） | `pid`, `out_trade_no`, `timestamp`, `sign_type=RSA`, `sign` | 订单不存在文案/错误码 → `PaymentNotFound`（支持四段只读诊断）；`code == 0` 验签并核对 `out_trade_no` 与 `pid`：`status=0` → `PaymentPending`；`status=1` → `PaymentPaid`；`status=2` → `PaymentPaid` 且 `HasRefund=true`；`status=3` 或 `trade_status=="TRADE_CLOSED"` → `PaymentClosed` |
| `ClosePayment` | `POST /api/pay/close`（表单） | `pid`, `out_trade_no`, `timestamp`, `sign_type=RSA`, `sign` | `code == 0` 验签 → `PaymentClosed`；订单不存在 → `PaymentNotFound`；HTTP 404 或上游明确返回未实现/不支持关单 → 降级返回 `PaymentPending, nil` |
| `VerifyPaymentNotice` | `GET`/`POST /blade-commerce/payment/notify/EPAY_V2/{merchant_id}` | 表单防走私（`formNotice`）+ `timestamp` ±300s 校验 + RSA 平台公钥验签 | 核对 `pid == a.pid`、`trade_status == "TRADE_SUCCESS"`、`out_trade_no`、`trade_no`、`type`、`money`；持久化后调用 `AcknowledgePayment(true)` 返回纯文本 `success` |
| `Refund` | `POST /api/pay/refund`（表单） | `pid`, `out_trade_no`, `trade_no`（非空传）, `out_refund_no`（`req.RefundNo`）, `money` / `refund_money`（注：标准 V2 传 `money` 且说明文档若存在 `refund_money` 以标准 `money` 为主，详设核对）, `reason`（非空传）, `timestamp`, `sign_type=RSA`, `sign` | `code == 0` 验签并核对 `out_refund_no`、`money`、`refund_no`：`status` 为 `0` 失败、`2` 处理中则返回 `RefundPending`，`1` 或同步无失败态则返回 `RefundSucceeded`；确定性业务拒绝（不存在/超额/余额不足等非可恢复终态）→ `RefundFailed`；超时/5xx/余额不足 → `ErrUnknown` |
| `QueryRefund` | `POST /api/pay/refundquery`（表单） | `pid`, `out_refund_no`（`req.RefundNo`）, `timestamp`, `sign_type=RSA`, `sign` | 退款单不存在 → `RefundNotFound`；`code == 0` 验签并核对 `out_refund_no`、`money`：`status=1` → `RefundSucceeded`（`ChannelNumber=refund_no`, `RefundedAt` 取 `addtime`/`success_time` 或兜底当前 UTC）；`status=0` → `RefundFailed`；`status=2` → `RefundPending` |
| `TradeBill` | — | — | 返回 `nil, ErrUnsupported` |

---

## 5. 跨模块协同设计

1. **商户配置（`configuration/merchant.go`）**：
   - `supportedChannel` 增加 `channel.EpayV2`。
   - 移除 `if r.Channel == channel.Epay && (r.AllowRefund || r.AllowUserRefund)` 硬禁用；保留 `if !r.AllowRefund && r.AllowUserRefund { return nil, domain.Invalid() }`。
   - `GatewayURL` 与 `appRef` 归一化逻辑统一使用 `channel.IsEpay(r.Channel)`（涵盖 `Epay` 与 `EpayV2`）。
2. **退款与审核准入（`recharge/{refund,review,query}.go`）**：
   - `refund.go`、`review.go`（`ApplyMyRefund` / `ApproveRefundReview`）移除 `order.Channel == channel.Epay` 的强制拦截至，统一由 `order.MerchantAllowRefund` / `order.MerchantAllowUserRefund` 决定。
   - `query.go`：`refundBlockReason` 移除 `EPAY_UNSUPPORTED` 强制返回，仅当 `!allowRefund` 返回 `MERCHANT_DISABLED`；`evaluateUserRefundEligibility` 移除 `row.Channel == channel.Epay` 判断；`userTicket()` 对 `MANUAL_CONFIRM` 不透出底层失败码（买家 DTO 只暴露通用态）。
   - `ListRefundReviews`：允许 `state = "MANUAL_CONFIRM"` 查询筛选；`RefundReviewList` 同步计算 `manual_confirm_count` 并保留 `pending_count` 仅统计 `PENDING_REVIEW`。
3. **关闭订单与超时兜底（`recharge/{cancel,worker}.go`）**：
   - `cancel.go`：对 `EPAY_V2` 放行调用 `adapter.ClosePayment`（`row.Channel != channel.Epay` 仍成立，因为 `EPAY_V2 != EPAY`）；若 V2 降级返回 `PaymentPending`，`cancel.go` 按既定分支返回 `CommerceConflict`（提示暂不可直接取消），保证行为可预期。
   - `worker.go`：对 `channel.IsEpay(row.Channel)` 在未确认关单时均保留 30 分钟优惠码释放（`EPAY_TIMEOUT`）与 7 天低频补查兜底；若 `EPAY_V2` 明确返回 `PaymentClosed` 则立即正常关单释放。
4. **对账与优惠码与诊断（`recharge/{reconcile,diagnostic}.go`、`promo/pricing.go`）**：
   - `reconcile.go`：`reconcile` switch 增加 `channel.EpayV2` 走 `reconcileTransactions`；`reconcileRefundFacts` 增加判断 `if !channel.SupportsRefundQuery(route.Channel) { return nil }`；`flagStalled` 将 `MANUAL_CONFIRM` 纳入滞留监测，并顺带修复 `flagStalled` 与 `reconcileRefundFacts` 匿名结构体嵌入未导出 `refundRow` 导致 GORM 忽略扫描字段的既有缺陷。
   - `promo/pricing.go`：`if !in.Campaign.AllowEpay && channel.IsEpay(in.Channel)`。
   - `epay_transport.go` `GatewayEndpoint`：`case Epay, EpayV2: return NormalizeEpayGateway(gatewayURL)`。

---

## 6. Proto 与 HTTP API 契约清单

文件：`api/proto/commerce/v1/payment.proto`

### 6.1 新增 RPC：`ResolveManualRefund`

~~~protobuf
rpc ResolveManualRefund(ResolveManualRefundRequest) returns (RechargeRefund) {
  option (blade.v1.method) = {
    http: {
      method: "POST"
      path: "/blade-commerce/payment/refund/manual-resolve"
      request_mode: JSON_STRICT
      response_mode: PROTO_JSON
      audit_object_field: "id"
    }
    auth: {
      access: PERMISSION
      permissions: ["commerce:payment:refund"]
      exact_permission: true
    }
  };
}
~~~

### 6.2 消息定义与增量字段

1. **新增请求消息 `ResolveManualRefundRequest`**：
   ```protobuf
   message ResolveManualRefundRequest {
     string id = 1 [(blade.v1.field) = {required: true, id_string: true}];
     string revision = 2 [(blade.v1.field) = {required: true, id_string: true}];
     // outcome 为 CONFIRMED_SUCCEEDED 或 CONFIRMED_FAILED。
     string outcome = 3 [(blade.v1.field).required = true];
     string note = 4 [(blade.v1.field).required = true];
     // channel_refund_no 仅在 CONFIRMED_SUCCEEDED 时可选填写。
     string channel_refund_no = 5;
   }
   ```
2. **扩展 `RechargeRefund`（已有字段 `1..21`，严格顺延 `22..24`）**：
   - `string manual_resolved_by = 22;`
   - `string manual_resolved_at = 23;`
   - `string manual_resolution_note = 24;`
   - 更新 `state` 注释包含 `MANUAL_CONFIRM`。
3. **扩展 `RefundReviewList`（已有字段 `1..5`，顺延 `6`）**：
   - `int64 manual_confirm_count = 6;`
4. **更新注释枚举**：`PaymentMerchant.channel` 与 `AdminRechargeOrder.refund_block_reason`（移除 `EPAY_UNSUPPORTED` 强制提示语义）。

---

## 7. Saber 前端详细设计

遵循 `Saber/AGENTS.md §6/§8`（所有弹层使用 `DetailDrawer`/`AppDialog` 语义档位，只读键值使用 `DetailSection` + `FieldValue`，禁止硬编码色彩/间距/圆角）。

| 文件 | 改动说明 |
| --- | --- |
| `src/api/commerce/payment.ts` | `PaymentChannel` 扩展为 `PaymentMethod \| 'ALLINPAY' \| 'EPAY' \| 'EPAY_V2'`；`RefundState` 增加 `'MANUAL_CONFIRM'`；`RechargeRefund` 增加 `manual_resolved_by/at/note`；`RefundReviewList` 增加 `manual_confirm_count`；新增 `ResolveManualRefundInput` 与 `resolveManualRefund()`（`POST /blade-commerce/payment/refund/manual-resolve`）。 |
| `src/views/commerce/rechargePresentation.ts` | 兼容 `EPAY_V2` 通道名称与终端提示（与 `EPAY` 一致支持桌面优先扫码/移动优先跳转）；退款状态映射增加 `MANUAL_CONFIRM`（运营端标为 `warning`「待人工核实」；买家端映射为「审核通过，退款处理中」）；移除 `EPAY` 强制禁退呈现分支。 |
| `src/views/commerce/components/payment-brand-icon.vue` | 新增 `EPAY_V2` 品牌图标分支（可复用或微调 `EPAY` SVG 标识）。 |
| `src/views/commerce/components/payment-provider-hub.vue` | 在聚合通道目录组增加 `'EPAY_V2'` 快捷创建与能力标签（「支持下单、关单、自动原路退款与退款查询」）；更新 `EPAY` 能力标签（「支持下单与退款，无自动查退需人工核实」）；服务商卡片显示 `EPAY_V2` 的 `PID` 标签并隐藏冗余 `app_ref` 输入语义；展示退款开关状态徽章（移除 `EPAY` 固定「渠道不支持退款」文案）。 |
| `src/views/commerce/components/payment-merchant-drawer.vue` | `channels` 增加 `'EPAY_V2'`；`EPAY_V2` 展示 `PID`、`网关基地址`、`商户 RSA 私钥`、`平台 RSA 公钥` 表单与说明；**解除 `EPAY` 渠道 `allow_refund` / `allow_user_refund` 禁用**，为 `EPAY` 展示 `warning` 级别温馨提示（提醒先在易支付商户后台开启退款 API，且超时需人工核实）；保留 `allow_user_refund` 对 `allow_refund` 的联动。 |
| `src/views/commerce/components/payment-configuration.vue` | 修复第 864 行 `handleToggleMerchantEnabled` 中 `merchant.channel !== 'EPAY' && Boolean(merchant.allow_refund)` 的硬编码覆盖，统一为 `Boolean(merchant.allow_refund)` 完整透传。 |
| `src/views/commerce/components/payment-routing-panel.vue` | 更新第 346 行路由提示逻辑，使用 `merchant.channel === 'EPAY' \|\| merchant.channel === 'EPAY_V2'`（或工具函数 `isEpayChannel`）提示「支持支付宝/微信，按路由策略生效」。 |
| `src/views/commerce/components/recharge-orders.vue` | 移除 `channel === 'EPAY'` 硬编码 `EPAY_UNSUPPORTED` 拦截，统一由 `refund_block_reason` / `merchant_allow_refund === false` 控制禁退与提示。 |
| `src/views/commerce/orders.vue` | 接入 `manualConfirmCount` 状态、`loadPendingReviewCount()` 预加载 `res.manual_confirm_count` 及 `<refund-review-list @update:manual-confirm-count>` 实时同步，在「退款审核」主标签页展示待人工核实 `danger` 角标。 |
| `src/views/commerce/components/refund-review-list.vue` | 状态筛选项新增 `MANUAL_CONFIRM`（待人工核实），列表顶部展示 `manual_confirm_count` 待核实提醒与「仅看待人工核实」快捷筛选，并向父页面派发 `update:manual-confirm-count`。 |
| `src/views/commerce/components/refund-review-drawer.vue` | 移除 `ctx.recharge.channel === 'EPAY'` 审核阻止分支（保留 `merchant_allow_refund` 校验）；当 `ctx.refund.state === 'MANUAL_CONFIRM'` 时展示 `warning` 顶部提示与「人工核实结案」表单区块（含核实结论单选、可选渠道流水号、必填核实备注、通过 `AppDialog` 二次确认调用 `resolveManualRefund`，命中 `48232` 或 `48205` 自动刷新详情）；当 `manual_resolved_at` 非空时通过 `DetailSection` + `FieldValue` 展示结案人与备注。 |
| `src/views/commerce/components/recharge-dialog.vue` | 核对买家侧进度轴，将 `MANUAL_CONFIRM` 归入「审核通过，退款处理中」节点，不暴露异常详情。 |
| `src/lang/locales/{zh-cn,en}/commerce.ts` | 补充 `EPAY_V2`、`MANUAL_CONFIRM`、V1 退款开关风险提示、人工核实表单与二次确认弹窗的中英双语词条（Saber 现行无 `ja` 语言包，历史 `ja` 回退至 `zh-cn`）；同步更新 `allowEpayHint` 覆盖 V1/V2 并保留 `EPAY_UNSUPPORTED` 向后兼容键。 |
| `scripts/commerce-recharge.test.mjs` | 修正旧 `epay.refund === false` 断言，补充 `EPAY`/`EPAY_V2` 能力映射、`MANUAL_CONFIRM` 脱敏、`resolveManualRefund` 契约、商户抽屉/行内启停透传与 `orders.vue` 角标单测。 |

---

## 8. 安全边界、验证与发布顺序

1. **安全红线**：
   - `EPAY` 仅发 `1` 次 `act=refund` HTTP 请求，崩溃/超时不可自动重发；
   - `EPAY_V2` 全量请求走 `epayTransport` 公网 443 SSRF 隔离与熔断，私钥 ≥ 2048 位，响应/回调必须验签且校验 ±300 秒 `timestamp`；
   - `ResolveManualRefund` 必须经过 Gateway RBAC + Commerce `REALTIME_RESOLVE` + `DataScope` + 数据库乐观锁；
   - 所有密码、密钥、MD5 `key`、RSA 私钥及外部 HTTP 载荷严禁输出到日志或返回前端。
2. **发布顺序**：
   1. 备份数据库并执行 `000021` 迁移（先放开约束与加新列）；
   2. 发布 `services/commerce`（加载新 Proto、V1 防重发 + `ResolveManualRefund`、V2 适配器）；
   3. 同步更新 `deploy/rpc/policies.json` / Nacos `BLADE_RPC` 与 `services/gateway`；
   4. 发布 `Saber` 前端，运营按需为已开通退款 API 的 `EPAY` 商户或新建的 `EPAY_V2` 商户开启 `allow_refund` 并小额验证。
3. **实际验证门禁结果（截至 `2026-12-05`，双仓自动化全绿）**：
   - `go-blade`（`BE-01`~`BE-06`）：
     - `.\scripts\check-proto.ps1`：通过（`Protobuf regeneration matches all committed stubs.`）；
     - `.\scripts\check.ps1`：通过（`All checks passed successfully!`，含 `gofmt`、8 组 `scripts/*` 测试、`sync-rpc-policies.go -check` 27 条规则、`gen-gateway.go -check`、`gen-openapi.go -check` 607128 字节及全仓 10 模块 `go vet` + `go test`）；
     - 真实 PostgreSQL 18（`blade-postgres` `127.0.0.1:5433`）集成回归：`go test -tags=integration -v -count=1 ./services/commerce/internal/schema/... ./services/commerce/internal/payment/... ./services/gateway/internal/handler/...` 6/6 包全部 PASS 且 **0 SKIP**。
   - `Saber`（`FE-01`~`FE-04`）：
     - `pnpm run type-check`（0 errors）、`pnpm run style-audit`（无新增 error）、`pnpm run i18n-audit`（4458 keys，304 files，0 whitelist）、`pnpm run test:i18n`（8/8）、`node --test scripts/commerce-recharge.test.mjs scripts/commerce-admin.test.mjs scripts/commerce-promo.test.mjs`（85/85）、`pnpm run test:session`（47/47）、`pnpm run test:oidc`（17/17）、`pnpm run build`（`built in 9.62s`）全部通过。
   - **待执行验收项**：目标联调环境 14 项端到端手工测试用例已归档至 [TEST-REQ-2026-043](../test/TEST-REQ-2026-043-commerce-epay-v1-refund-and-v2.md)（状态「待执行」），全部手工验收通过前保持「开发中」。
4. **实现对齐与偏差说明**：
   - 乐观锁冲突码由初稿误记的 `48215` 收敛对齐为实际 `pkg/xerr.CommerceRefundAlreadyHandled = 48232`；
   - Saber 词条对齐当前 `zh-cn` / `en` 双语体系（无 `ja` 目录）；
   - `orders.vue` 增补页签级 `manualConfirmCount` 角标实时联动；`reconcile.go` 顺带修复匿名嵌入未导出 `refundRow` 的 GORM 扫描缺陷。

---

## 9. 变更记录

| 日期 | 版本 | 变更内容 | 修改人 |
| --- | --- | --- | --- |
| `2026-12-05` | `0.1` | 初稿：完成 `EPAY` V1 退款完善、`MANUAL_CONFIRM` 人工结案、`EPAY_V2` 标准协议及 Saber 交互详细设计 | Antigravity |
| `2026-12-05` | `0.2` | 状态更新为「开发中」，关联 `TEST-REQ-2026-043`，修正冲突码 `48215`→`48232`、对齐 Saber 双语与 `orders.vue` 角标、补充 `reconcile.go` 修复及双仓自动化/PG 18 验证记录 | Antigravity |
