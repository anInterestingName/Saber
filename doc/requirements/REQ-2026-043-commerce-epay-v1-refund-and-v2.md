# 易支付 V1 退款协议完善与易支付 V2 完整标准协议接入需求文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 需求名称 | 易支付 V1 退款协议完善与易支付 V2 完整标准协议接入 |
| 需求编号 | `REQ-2026-043` |
| 文档版本 | `0.2` |
| 所属模块 | Commerce、Gateway、Saber |
| 目标版本/迭代 | 单期全链路交付（`BE-01`~`BE-06` 与 `FE-01`~`FE-04` 开发与工程自动化/PG 18 集成验证已完成，待目标环境人工验收） |
| 文档状态 | 开发中 |
| 产品负责人 | 待指定 |
| 技术负责人 | Antigravity |
| 创建日期 | `2026-12-05` |
| 最后更新日期 | `2026-12-05` |
| 关联事项 | [需求索引](../requirements-index.md) · [数据库设计](../database/DB-REQ-2026-043-commerce-epay-v1-refund-and-v2.md) · [详细设计](../design/DESIGN-REQ-2026-043-commerce-epay-v1-refund-and-v2.md) · [测试文档](../test/TEST-REQ-2026-043-commerce-epay-v1-refund-and-v2.md) · [工单总计划](../../../go-blade/.scratch/commerce-epay-v1-v2/plan.md) · [工程规格](../../../go-blade/.scratch/commerce-epay-v1-v2/spec.md) |

---

## 2. 摘要与目标

### 2.1 摘要

当前系统对易支付仅支持基础 V1 协议（`EPAY`）的下单、通知验签与查单，尚未对接标准 V1 退款接口（`POST /api.php?act=refund`），也未接入易支付 V2 标准协议（`/api/pay/*` + RSA2 非对称签名 + 幂等退款与退款查询），导致所有易支付商户在数据库、后端与前端全链路强制禁用退款。本需求按通用行业标准协议分层推进：一方面在确保“绝不自动重发导致重复出款”的前提下补齐 `EPAY`（V1）标准退款及超时人工核实结案闭环；另一方面新增独立通道 `EPAY_V2` 完整对接标准易支付 V2 协议，使签约 V1 或 V2 协议的服务商均可在审核与可控开关下安全支持退款与对账。

### 2.2 需求目标

1. **完善易支付 V1（`EPAY`）标准退款与查单协议**：补全 `POST /api.php?act=refund` 发起整笔原路退款，增强 `GET /api.php?act=order` 识别常见已退状态（`status=2` / `TRADE_REFUND`），并建立“出站前防重发屏障 + `act=order` 只读查单兜底 + `MANUAL_CONFIRM` 人工核实结案”零资损闭环。
2. **完整接入易支付 V2（`EPAY_V2`）标准协议**：以独立通道 `EPAY_V2` 承载彩虹易支付标准 V2 规范（`SHA256WithRSA` 签名与平台公钥验签、±300 秒 `timestamp` 防重放），完整支持下单（`/api/pay/create`）、查单（`/api/pay/query`）、关单（`/api/pay/close` 含不支持时平滑降级）、异步通知验签、幂等退款（`/api/pay/refund`）与退款查询（`/api/pay/refundquery`）。
3. **统一服务商退款权限与风控边界**：移除 `EPAY` 在数据库和代码层的强制永久禁退限制，统一沿用 `allow_refund` / `allow_user_refund`（新建与存量默认双 `false`）按商户实例显式授权；所有易支付通道（`EPAY` 与 `EPAY_V2`）同步受充值优惠码 `allow_epay` 规则约束。
4. **保持前后端操作一致与历史零破坏**：存量 `EPAY` 商户、历史订单、通知入口 `/blade-commerce/payment/notify/EPAY/{merchant_id}` 及加密凭据保持 100% 向后兼容；Saber 管理端支持配置与诊断 `EPAY_V2`、按商户启停 `EPAY`/`EPAY_V2` 退款开关并在审核台完成 V1 异常退款人工核实结案。

### 2.3 非目标

- **不针对单一服务商定制私有协议扩展**：严格实现通用标准 V1 与标准 V2 协议，不接入单一第三方站点的非标参数或私有响应字段。
- **不实现部分金额退款**：沿用 `000012` 与 `REQ-2026-042` 整笔原路退款契约，不支持分笔或部分金额退款。
- **不改造 `Desk` 数据库结构**：人工核实待办通知与全员消红点复用现有 `blade_desk_inbox` 与 `PAYMENT_REFUND_PENDING` / `PAYMENT_REFUND_RESULT` 事件类型，仅通过独立业务实体标识 `PAYMENT_REFUND_MANUAL` 区分，避免与初审通知产生唯一键冲突。
- **不直接标记线上已验收**：全部工单代码、SQL 迁移 `000021`、契约生成与自动化回归虽已完成，但目标联调环境的 14 项端到端手工验收用例仍须由用户在目标环境执行通过后方可结项。

---

## 3. 用户故事与范围

### 3.1 用户故事

| 故事编号 | 优先级 | 用户故事 | 典型场景 | 依赖 |
| --- | --- | --- | --- | --- |
| `US-001` | Must | 作为支付配置运营，我希望在确认易支付 V1 服务商（如 ZPay）后台已开通退款 API 后，能为其开启「允许退款」及可选的「允许用户退款」，以便安全放行 V1 退款能力。 | 运营编辑 `EPAY` 商户抽屉，勾选确认并开启 `allow_refund`（默认关闭）。 | 无 |
| `US-002` | Must | 作为支付配置运营，我希望新增并诊断 `EPAY_V2`（易支付 V2）服务商，配置 PID、公网 HTTPS 网关、商户 RSA 私钥与平台 RSA 公钥，以便接入支持幂等退款与 RSA 验签的 V2 通道。 | 运营在「支付设置 → 支付通道与服务商」创建 `EPAY_V2` 商户，执行四段只读诊断并绑定到支付宝/微信支付方式。 | 无 |
| `US-003` | Must | 作为买家与退款审核运营，我希望当 `EPAY` V1 订单发起退款遇网络超时或上游状态不明时，系统绝不重复发起退款，而是自动转入「待人工核实」并推送工作台通知，由我在易支付后台核对后一键确认退款成功或失败。 | `act=refund` 超时且 `act=order` 仍返回 `status=1`，运营在「退款审核」抽屉看到核实警告，登录易支付后台确认实退后填写凭证号并确认成功。 | `US-001` |
| `US-004` | Must | 作为买家与运营，我希望 `EPAY_V2` 订单能够享受与微信/支付宝直连一致的关单、自动幂等原路退款与自动退避查单体验，无需人工介入核对。 | 买家提交 `EPAY_V2` 退款申请并经运营审核通过后，后台自动调用 `/api/pay/refund` 与 `/api/pay/refundquery` 完成退款闭环。 | `US-002` |
| `US-005` | Must | 作为商城与财务运营，我希望 `EPAY` 订单对账不会因为 V1 缺少独立退款查询接口而反复误报差异，同时 `EPAY_V2` 支持逐笔收款与退款核对。 | 每日/每小时对账任务扫描 `EPAY` 已成功退款记录时不再误报 `REFUND_MISMATCH` 或调用报错；`EPAY_V2` 正常核对。 | `US-001`, `US-002` |
| `US-006` | Should | 作为营销运营，我希望优惠活动中的「允许用于易支付」开关对 `EPAY` 与 `EPAY_V2` 均生效，以便统一控制聚合通道的营销成本。 | 活动关闭 `allow_epay` 时，买家选择绑定了 `EPAY_V2` 的支付方式同样无法叠加该优惠码。 | `US-002` |

### 3.2 范围内

1. **数据库与契约扩展**：`000021`（按合入顺序顺延）数据库迁移，扩展 `channel` 约束支持 `EPAY_V2`、解除 `EPAY` 退款双开关硬禁用、`blade_commerce_payment_refund` 增加 `MANUAL_CONFIRM` 状态与人工结案审计字段；`payment.proto` 新增 `ResolveManualRefund` RPC 及相关字段；`xerr` 如有需要复用既有并发与状态冲突码。
2. **易支付 V1（`EPAY`）协议与状态机闭环**：
   - `channel/epay.go` 实现 `Refund`（`POST /api.php?act=refund`）与 `QueryPayment` 已退态识别。
   - `refund_worker.go` 对不支持 `QueryRefund` 的通道落地“出站前落盘 `UNKNOWN(CHANNEL_SUBMITTED)` 防重发屏障 → 单次 `act=refund` → 异常时仅 `QueryPayment` 核对 → 无法确认转 `MANUAL_CONFIRM`”。
   - `review.go` 新增 `ResolveManualRefund` 事务结案（`CONFIRMED_SUCCEEDED` / `CONFIRMED_FAILED`）及 `PAYMENT_REFUND_MANUAL` 定向通知与消红点闭环。
3. **易支付 V2（`EPAY_V2`）完整协议适配与网关接入**：
   - `channel/epay_v2.go` 实现 `SHA256WithRSA` 加签/响应验签/±300 秒 `timestamp` 校验、`Checkout`、 `QueryPayment`、`ClosePayment`（含降级）、`VerifyPaymentNotice`、`Refund`、`QueryRefund`，复现有公网 443 SSRF 隔离传输与 host 熔断器。
   - `services/gateway` 支持 `/blade-commerce/payment/notify/EPAY_V2/{merchant_id}`（GET/POST）及新 RPC 路由桥接与 OpenAPI 同步。
4. **配置、对账、优惠码与诊断联动**：`configuration`、`reconcile`、`promo`、`diagnostic` 全链路支持 `EPAY_V2` 并修正 V1 退款对账。
5. **Saber 管理端与买家端界面升级**：`EPAY_V2` 服务商创建/编辑/密钥轮换/图标/绑定提示、`EPAY` 商户退款双开关解锁与风险提示、`MANUAL_CONFIRM` 审核列表筛选/计数/抽屉人工核实表单与二次确认、买家端通用处理中进度呈现。

### 3.3 范围外

| 事项 | 原因 | 后续安排 |
| --- | --- | --- |
| 易支付部分金额退款 | 充值退款整体遵循整笔订单实付金额与整笔积分契约 | 随全平台部分退款专项评估 |
| 易支付 V1/V2 账单文件下载 | 标准 V1/V2 协议均无统一标准对账单文件下载接口 | 维持逐笔 `QueryPayment` / `QueryRefund` 对账 |
| 针对特定服务商的非标字段（如指定通道 `cid` 透传、小程序跳转 `O_id`） | 本期聚焦通用标准 V1/V2 协议兼容 | 后续按签约需求独立评审扩展 |
| 独立兑换单退分回收（`REQ-2026-042 Phase 2`） | 属于独立需求边界，与支付通道协议解耦 | 遵循 `REQ-2026-042` 既定规划，迁移编号相互避让 |

### 3.4 工单规划索引

详细工单定义见 [工单总计划](../../../go-blade/.scratch/commerce-epay-v1-v2/plan.md) 与 [工程规格](../../../go-blade/.scratch/commerce-epay-v1-v2/spec.md)：
- **后端工单（6 个）**：`BE-01`（数据库迁移与 Proto 契约冻结）、`BE-02`（易支付 V1 退款与查单协议完善）、`BE-03`（易支付 V2 标准协议适配器与 SSRF/RSA 校验）、`BE-04`（退款防重发屏障、`MANUAL_CONFIRM` 人工结案与配置/对账/优惠码联动）、`BE-05`（Gateway 路由/通知入口/OpenAPI 与 RPC 策略同步）、`BE-06`（全量单测、PostgreSQL 集成测试与门禁收口）。
- **前端工单（4 个）**：`FE-01`（强类型 API、呈现层与中英双语词条）、`FE-02`（服务商中心、商户抽屉 V1 解禁与 V2 RSA 表单）、`FE-03`（`MANUAL_CONFIRM` 审核列表、抽屉人工结案与充值订单提示联动）、`FE-04`（订单页角标联动、全仓类型/样式/国际化审计、构建验证与测试文档归档）。

---

## 4. 业务流程

### 4.1 易支付 V1 退款执行与超时人工核实结案主流程

- **前置条件**：订单所属 `EPAY` 商户已由运营显式开启 `allow_refund = true`；退款工单经运营审批通过（或直退发起）进入 `PENDING`，积分已处于 `REFUND_HOLD` 或 `CREDIT_PAUSE` 锁定状态。
- **触发入口**：后台 `refund_worker` 认领到 `PENDING` 任务；若转入 `MANUAL_CONFIRM`，运营从工作台待办或「订单管理 → 退款审核」进入抽屉处置。
- **最终结果**：明确成功或查单已退则核销为 `SUCCEEDED`；明确未退拒付则释放积分置 `FAILED`；不确定时**绝不自动重试**，锁定积分等待运营核实后手动置为 `SUCCEEDED` 或 `FAILED`。

~~~mermaid
flowchart TD
    A(["refund_worker 认领 PENDING 退款单"]) --> B{"渠道支持 QueryRefund?"}
    B -- "是 (Alipay/WeChat/Allinpay/EPAY_V2)" --> B1["先 QueryRefund 再按幂等号 Refund"]
    B -- "否 (EPAY V1)" --> C["CAS 原子落盘: PENDING -> UNKNOWN(CHANNEL_SUBMITTED)"]
    C --> D["单次调用 POST /api.php?act=refund"]
    D --> E{"响应判定"}
    E -- "code = 1" --> F["completeRefund -> SUCCEEDED 核销"]
    E -- "确定性未执行拒绝白名单" --> G["RESTORE_PENDING -> restoreRefund 释放积分 -> FAILED"]
    E -- "超时 / 5xx / 崩溃重启 / 未知文案" --> H["调用只读 GET /api.php?act=order"]
    H --> I{"查单返回已退款?"}
    I -- "是 (status=2 或 TRADE_REFUND)" --> F
    I -- "否或无法确认 (如仅返回 status=1)" --> J["转 MANUAL_CONFIRM 暂停重试并保持占分"]
    J --> K["发送 PAYMENT_REFUND_MANUAL 定向通知给运营"]
    K --> L["运营核实易支付后台后调用 ResolveManualRefund"]
    L --> M{"人工结案结论?"}
    M -- "CONFIRMED_SUCCEEDED" --> F2["写 manual_resolved_* -> SUCCEEDED + 全员消红点 + 通知买家"]
    M -- "CONFIRMED_FAILED" --> G2["释放 REFUND_HOLD 或恢复入账 -> FAILED + 全员消红点 + 通知买家"]
~~~

### 4.2 易支付 V2（`EPAY_V2`）下单、关单、通知与自动退款流程

- **前置条件**：运营已配置 `EPAY_V2` 服务商（PID、公网 HTTPS 网关、商户 RSA 私钥、平台 RSA 公钥）并完成支付方式绑定。
- **触发入口**：买家在收银台选择对应支付方式；未支付超时由 `worker` 关单或买家主动取消；已支付订单按 `allow_refund` / `allow_user_refund` 发起退款。

~~~mermaid
flowchart TD
    U(["买家发起充值"]) --> C1["Checkout: POST /api/pay/create (RSA2 + timestamp)"]
    C1 --> C2["平台公钥验签响应 + 解析 pay_type (qrcode/jump)"]
    C2 --> W{"支付结果路径"}
    W -- "异步回调" --> N1["GET/POST /notify/EPAY_V2/{merchant_id} RSA 验签 + +-300s 校验"]
    N1 --> N2["核对 pid/out_trade_no/money -> confirmPaid 入账"]
    W -- "主动取消/超时" --> CL1["POST /api/pay/close"]
    CL1 --> CL2{"上游支持关单?"}
    CL2 -- "返回 code=0" --> CL3["关闭订单并立即释放优惠码预占"]
    CL2 -- "404/不支持关单" --> CL4["降级保持 PENDING: 满 30 分钟释放优惠码 + 7 天低频补查"]
    N2 --> RF["审批通过进入 PENDING -> refund_worker"]
    RF --> RQ1["POST /api/pay/refundquery (按 out_refund_no 幂等查询)"]
    RQ1 -- "不存在" --> RF2["POST /api/pay/refund (携带 out_refund_no)"]
    RF2 --> RQ2["按 status=1/0/2 自动完结或退避复查"]
~~~

### 4.3 异常与替代流程

| 编号 | 触发条件 | 系统行为 | 用户/运营提示 | 数据是否改变 |
| --- | --- | --- | --- | :---: |
| `EX-001` | `EPAY` 调用 `act=refund` 网络超时、HTTP 5xx 或 Worker 崩溃重启 | 因出站前已原子置为 `UNKNOWN(CHANNEL_SUBMITTED)`，**绝不二次发 `act=refund`**；仅查 `act=order`，仍无法确认则转 `MANUAL_CONFIRM` 并锁定积分 | 买家端保持「审核通过，退款处理中」；运营工作台收到「需人工核实退款」待办 | 是（`UNKNOWN` → `MANUAL_CONFIRM`） |
| `EX-002` | `EPAY` 返回确定性未执行拒绝（如“商户未开启退款API”、“订单不存在”、“订单未支付”、“金额超限”、“密钥错误”） | 判定上游未出款，走 `RESTORE_PENDING` 原子释放冻结积分或恢复 `PENDING` 入账，最终置 `FAILED` | 审核记录显示渠道拒绝原因，买家可重新申请或由运营处置 | 是（释放占分 → `FAILED`） |
| `EX-003` | `EPAY` 返回非白名单中文提示（如“该订单已退款”或格式异常） | 归类为 `ErrUnknown` 防误判，走 `act=order` 复核；若仍不可判定转 `MANUAL_CONFIRM` | 由运营登录易支付后台核对后人工结案 | 是（转 `MANUAL_CONFIRM`） |
| `EX-004` | 两名运营同时操作同一 `MANUAL_CONFIRM` 退款单的 `ResolveManualRefund` | 事务内行锁 + `WHERE state = 'MANUAL_CONFIRM' AND revision = ?` 仅放行先提交者，后者返回 `CommerceRefundAlreadyHandled (48232)` | 后提交运营提示「该申请已被其他运营处理」，抽屉自动刷新最新态 | 仅第一人改变 |
| `EX-005` | 运营将 `MANUAL_CONFIRM` 错误标为 `CONFIRMED_FAILED` 后发现上游其实已退款 | 该状态受 `MANUAL_CONFIRM` 约束隔离，需保留流水并按既有补偿流程/人工台账处理；前端在点击确认前强制二次确认弹窗及必填核实备注 | 弹窗醒目警示「请务必先登录易支付商户后台核对资金流水」 | 否（前置防呆） |
| `EX-006` | `EPAY_V2` 回调或 API 响应 RSA 验签失败，或 `timestamp` 偏移超过 ±300 秒 | 立即拒绝并归类为 `ErrSignature`，不写入任何收款或退款状态，通知应答返回 `failure` | 日志记录安全告警（脱敏，不打密钥与载荷）；诊断探针明确提示公钥不匹配或时钟偏差 | 否 |
| `EX-007` | 部分 `EPAY_V2` 服务商未部署 `/api/pay/close` 接口（返回 404 或明确不支持） | `ClosePayment` 降级返回 `PaymentPending, nil`（不报错阻塞）；`worker` 对超时 V2 订单同步启用 30 分钟优惠码释放与 7 天低频补查兜底 | 买家取消时提示「渠道暂无法立即关单，系统将继续核对，若已付款将自动到账」或按协议返回 | 否（维持 `PENDING`） |
| `EX-008` | 促销活动配置 `allow_epay = false`，买家选择绑定了 `EPAY_V2` 的支付方式使用优惠码 | `promo.EvaluatePricing` 经 `channel.IsEpay` 拦截并返回 `CommercePromoIneligible (48224)` | 收银台试算与下单提示「当前优惠活动不支持易支付通道」 | 否 |

---

## 5. 功能需求与验收标准

### 5.1 REQ-001 易支付 V1（`EPAY`）标准退款与查单增强

- **关联用户故事**：`US-001`, `US-003`
- **优先级**：Must
- **输入与契约**：沿用既有 `EPAY` 商户配置（`pid`、`merchant_key`、公网 HTTPS `gateway_url`）；退款请求含 `OrderNo`、`TradeNo`、`RefundNo`、`AmountFen`。
- **处理规则**：
  1. `Refund`：向 `{gateway}/api.php?act=refund` 发送 `POST application/x-www-form-urlencoded`，字段为 `pid`、`key`、`out_trade_no`、`money`（两位小数元），当 `TradeNo != ""` 时附带 `trade_no`。
  2. 响应 `code == "1"` 返回 `RefundSucceeded`（`RefundedAt = time.Now().UTC()`，`AmountFen = req.AmountFen`，`Currency = "CNY"`）。
  3. 响应 `code != "1"` 仅当命中确定性“未执行拒绝”白名单（凭据错误、未开退款 API、不支持退款、订单不存在、订单未支付、金额非法/超限）时返回 `RefundFailed`；其余含网络异常、5xx、响应不可解析、未知文案等一律返回 `ErrUnknown`。
  4. `QueryPayment`（`GET /api.php?act=order`）：除原有 `status=0`/`1` 外，当 `status=2` 或 `trade_status IN ("TRADE_REFUND", "REFUND", "REFUND_SUCCESS")` 且单号/商户/金额匹配时，返回 `PaymentPaid` 且 `HasRefund = true`。
- **验收标准**：
  - `AC-001`：Given 模拟 V1 网关返回 `{"code":1,"msg":"退款成功"}`，When 调用 `epayAdapter.Refund`，Then 返回 `RefundSucceeded` 且不泄露 `key` 到任何日志或请求头。
  - `AC-002`：Given 模拟 V1 网关返回 `{"code":-1,"msg":"未开启订单退款API"}`，When 调用 `epayAdapter.Refund`，Then 返回 `RefundFailed`；Given 返回超时或未知错误 `{"code":-1,"msg":"系统繁忙"}`，Then 返回 `ErrUnknown`。
  - `AC-003`：Given 模拟 V1 `act=order` 返回 `status=2` 或 `trade_status="TRADE_REFUND"`，When 调用 `epayAdapter.QueryPayment`，Then 返回 `PaymentPaid` 且 `HasRefund=true`。

### 5.2 REQ-002 V1 退款防重发屏障与 `MANUAL_CONFIRM` 人工核实结案

- **关联用户故事**：`US-003`
- **优先级**：Must
- **触发入口**：后台 `refund_worker` 自动流转；运营通过工作台待办或「订单管理 → 退款审核」抽屉调用 `ResolveManualRefund`。
- **处理规则**：
  1. `channel` 包提供 `SupportsRefundQuery(provider)`：`EPAY` 返回 `false`，其余渠道返回 `true`。
  2. 对 `!SupportsRefundQuery` 的退款单，Worker 首次认领 `PENDING` 后，**必须在发出 HTTP 退款请求前**先条件更新 DB 为 `state = 'UNKNOWN', failure_code = 'CHANNEL_SUBMITTED'`，保证崩溃或超时后绝不重发 `act=refund`。
  3. 当遇到 `ErrUnknown` 或重启后认领到 `UNKNOWN` 时，仅调用只读 `QueryPayment`；若未明确返回 `HasRefund = true`，则原子更新为 `state = 'MANUAL_CONFIRM'`、`failure_code = 'EPAY_MANUAL_CONFIRM_REQUIRED'`、`next_check_at = NULL`、`revision + 1`，保持积分锁定，并异步向持有 `commerce:payment:refund` 的订阅运营发送 `PAYMENT_REFUND_PENDING`（`biz_type = 'PAYMENT_REFUND_MANUAL'`）。
  4. `ResolveManualRefund` 校验操作人权限与 DataScope、必填核实说明 `note`（1~500 字）以及并发版本 `revision`，在事务锁保护下推进至 `SUCCEEDED`（写 `manual_resolved_*` 与可选 `channel_refund_no`，如为 `CREDIT_PAUSE` 同步置 `credit_state = 'CANCELLED'`）或 `FAILED`（释放 `REFUND_HOLD` 或恢复 `PENDING` 入账），随后全员消红点并通知买家最终结果。
  5. 买家端 `UserRefundTicket` 将 `MANUAL_CONFIRM` 映射为“审核通过，退款处理中”通用态，不暴露上游失败细节；后台 `ListRefundReviews` 单独返回 `manual_confirm_count` 供审核页签提示。
- **验收标准**：
  - `AC-004`：Given `EPAY` 退款单进入 `PENDING` 且模拟网关在 `act=refund` 时超时、`act=order` 仅返回 `status=1`，When `refund_worker` 执行 1 次及再次唤醒执行，Then 上游仅收到过 **1 次** `act=refund` 请求，退款单停留在 `MANUAL_CONFIRM`，积分仍被锁定，运营收件箱收到 `PAYMENT_REFUND_MANUAL` 待办。
  - `AC-005`：Given `MANUAL_CONFIRM` 退款单，When 运营 A 提交 `CONFIRMED_SUCCEEDED`（带核实备注与流水号）且运营 B 随后以旧 `revision` 提交，Then 运营 A 成功结案为 `SUCCEEDED` 并消除全员待办红点、通知买家；运营 B 收到冲突错误且数据不被覆盖。
  - `AC-006`：Given `MANUAL_CONFIRM` 退款单（覆盖 `POINTS` 与 `CREDIT_PAUSE` 两种占用模式），When 运营提交 `CONFIRMED_FAILED`，Then 冻结积分原子释放（写 `REFUND_RELEASE`）或恢复 `credit_state = 'PENDING'`，工单置为 `FAILED` 并通知买家。

### 5.3 REQ-003 易支付 V2（`EPAY_V2`）完整标准协议接入

- **关联用户故事**：`US-002`, `US-004`
- **优先级**：Must
- **凭据与安全**：`merchant_ref` 为 `pid`，`gateway_url` 为规范化公网 HTTPS 基地址（`app_ref = domain.Digest(gateway)`），凭据字段为 `private_key`（商户 RSA 私钥 PKCS#1/PKCS#8 PEM ≥ 2048 位）与 `public_key`（平台 RSA 公钥 SPKI PEM ≥ 2048 位）。所有出站请求经过 `epayTransport` 公网 443 SSRF 隔离与独立主机熔断器。
- **签名与防重放**：公共参数必含 10 位秒级 `timestamp` 与 `sign_type="RSA"`；剔除 `sign`、`sign_type` 和空字符串后按 key ASCII 升序 `k=v&...` 拼接，`SHA256WithRSA` + Base64 加签；所有响应与异步通知强制用 `public_key` 验签，并校验 `timestamp` 距当前 UTC 时间不超过 ±300 秒（仅通知/响应含 `timestamp` 时强制校验，缺失或超窗返回 `ErrSignature`）。
- **接口映射**：
  1. `Checkout`：`POST /api/pay/create`（桌面 `method=web`，移动 `method=jump`，`type=alipay/wxpay`），校验 `code==0` 及签名，`pay_type=qrcode` → `QR`、`pay_type=jump/urlscheme` → `REDIRECT`。
  2. `QueryPayment`：`POST /api/pay/query`，`status=0` → `PaymentPending`，`1` → `PaymentPaid`，`2` → `PaymentPaid` 且 `HasRefund=true`，`3`/`TRADE_CLOSED` → `PaymentClosed`；订单不存在 → `PaymentNotFound`。
  3. `ClosePayment`：`POST /api/pay/close`，`code==0` → `PaymentClosed`；订单不存在 → `PaymentNotFound`；HTTP 404 或明确未实现关单时降级返回 `PaymentPending, nil`。
  4. `VerifyPaymentNotice`：网关 `GET`/`POST /blade-commerce/payment/notify/EPAY_V2/{merchant_id}`，防走私校验 + RSA 验签 + ±300s 校验 + `pid` + `trade_status="TRADE_SUCCESS"`，持久化后返回 `success`。
  5. `Refund`：`POST /api/pay/refund`（携带 `out_refund_no = req.RefundNo`、`refund_money`/`money`、可选 `reason`），校验 `code==0`、响应签名与 `refund_no`/金额。
  6. `QueryRefund`：`POST /api/pay/refundquery`（按 `out_refund_no` 查询），不存在 → `RefundNotFound`，`status=1` → `RefundSucceeded`，`status=0` → `RefundFailed`，`status=2` → `RefundPending`。
- **验收标准**：
  - `AC-007`：Given 合法 `EPAY_V2` RSA 密钥对与网关，When 完成 `Checkout`、`VerifyPaymentNotice`（含 GET/POST）与 `QueryPayment`，Then 全部加签与验签通过；篡改字段、错误公钥或 `timestamp` 偏差 > 300s 时均返回 `ErrSignature`。
  - `AC-008`：Given `EPAY_V2` 已支付订单，When 发起退款且先遇到网络超时再由 `refund_worker` 轮询，Then 仅在 `QueryRefund` 确认 `RefundNotFound` 后再次调用 `Refund`（携带相同 `out_refund_no`），最终依 `QueryRefund` 返回 `status=1` 自动完结为 `SUCCEEDED`。
  - `AC-009`：Given `EPAY_V2` 未支付订单，When 调用 `ClosePayment` 上游返回 404 时，Then 不报错阻塞而平滑降级，30 分钟后自动释放优惠码预占。

### 5.4 REQ-004 商户退款双开关放开与配置校验

- **关联用户故事**：`US-001`, `US-002`
- **优先级**：Must
- **处理规则**：
  1. 数据库放开 `EPAY` 强制禁退约束，新增支持 `EPAY_V2`，所有渠道默认 `allow_refund = false, allow_user_refund = false`，保留 `allow_user_refund => allow_refund`。
  2. `SavePaymentMerchant` 允许 `EPAY` 与 `EPAY_V2` 按版本开启/关闭 `allow_refund` 与 `allow_user_refund`；行内启停透传保持既有防覆盖保护。
  3. 运营直退（`RefundRecharge`）、买家自助申请（`ApplyMyRefund`）、审核通过（`ApproveRefundReview`）及可退判定（`refundBlockReason` / `evaluateUserRefundEligibility`）移除对 `channel == EPAY` 的硬编码拦截，统一收敛到商户 `allow_refund` / `allow_user_refund` 开关控制。
- **验收标准**：
  - `AC-010`：Given 新建 `EPAY` 与 `EPAY_V2` 商户，When 不显式开启开关保存，Then 默认双 `false`（提示 `MERCHANT_DISABLED` 不可退）；When 运营开启 `allow_refund=true`（及 `allow_user_refund=true`），Then 可正常发起并审批对应通道订单退款。

### 5.5 REQ-005 对账、优惠码与诊断协同

- **关联用户故事**：`US-002`, `US-005`, `US-006`
- **优先级**：Must
- **处理规则**：
  1. `reconcile.go`：`EPAY_V2` 纳入逐笔交易与退款对账；`reconcileRefundFacts` 对 `!channel.SupportsRefundQuery(route.Channel)`（`EPAY`）跳过 `QueryRefund`；`flagStalled` 将 `MANUAL_CONFIRM` 纳入停滞监测（超时 1 小时记 `REFUND_STALLED` 提示运营关注）。
  2. `promo/pricing.go`：将 `in.Channel == channel.Epay` 升级为 `channel.IsEpay(in.Channel)`，使 `allow_epay = false` 同时拦截 `EPAY` 与 `EPAY_V2`。
  3. `diagnostic.go`：`EPAY_V2` 复用四段只读连通性诊断，探针 `QueryPayment("PROBE...")` 识别 `PaymentNotFound` 为链路全通。
- **验收标准**：
  - `AC-011`：Given 租户存在已 `SUCCEEDED` 的 `EPAY` 退款单，When 执行定时对账 `reconcile`，Then 不再因 `EPAY` 无 `QueryRefund` 而写入失败日志或 `REFUND_MISMATCH`。
  - `AC-012`：Given 活动设置 `allow_epay = false` 且支付宝绑定了 `EPAY_V2` 商户，When 买家使用该优惠码试算或下单，Then 返回 `CommercePromoIneligible (48224)`。

### 5.6 REQ-006 Saber 前端配置、人工核实与交互规范

- **关联用户故事**：`US-001`, `US-002`, `US-003`, `US-004`
- **优先级**：Must
- **处理规则**：
  1. **服务商中心与商户抽屉**：`payment-provider-hub.vue` 与 `payment-merchant-drawer.vue` 新增 `EPAY_V2`（展示名称「易支付 V2」、专属图标、RSA 商户私钥 + 平台公钥 + PID + 网关地址表单、能力标签标注「支持下单/关单/自动退款与查单」）；解除 `EPAY` 退款双开关禁用，补充提示「开启前请确认已在易支付商户后台启用订单退款 API，超时需人工核实」；修复 `payment-configuration.vue` 行内启停透传时对 `EPAY` 的硬编码覆盖。
  2. **审核台人工核实闭环**：`refund-review-list.vue` 支持筛选 `MANUAL_CONFIRM` 并展示待人工核实角标；`refund-review-drawer.vue` 针对 `MANUAL_CONFIRM` 工单展示红色警示条与专属「人工核实结案」操作区（选择「确认已退款成功」或「确认退款失败」、可选平台流水号、必填核实说明，并通过 `AppDialog` 二次确认提交 `ResolveManualRefund`）；已结案工单展示 `manual_resolved_by/at/note`。
  3. **订单与充值弹窗**：`recharge-orders.vue` 与 `refund-review-drawer.vue` 移除 `channel === 'EPAY'` 硬编码禁退；`recharge-dialog.vue` 中买家侧将 `MANUAL_CONFIRM` 统一映射为通用「审核通过，退款处理中」状态。
- **验收标准**：
  - `AC-013`：Given 运营打开 `EPAY` 商户抽屉，When 开启 `allow_refund` 并保存，Then 状态正常保存且行内切换 `enabled` 时不被重置；打开 `EPAY_V2` 抽屉可完成创建、凭据轮换与诊断。
  - `AC-014`：Given 存在 `MANUAL_CONFIRM` 退款单，When 运营在「退款审核」列表筛选该状态并进入抽屉完成「确认已退款成功」或「确认退款失败」提交，Then 状态实时刷新、列表待核实计数减少且工作台红点消失。

---

## 6. 认证、权限与数据边界

- **运营配置（`SavePaymentMerchant` 等）**：沿用 `commerce:payment:settings:edit` + `REALTIME_RESOLVE`。
- **运营直退 / 审核 / 人工核实结案（`ResolveManualRefund`）**：强制要求 `commerce:payment:refund` + `REALTIME_RESOLVE` + `DataScope`（按 `buyer_dept_id` / `buyer_id` 限制），禁止无权限或跨部门越权处置。
- **异步通知入口（`/blade-commerce/payment/notify/EPAY_V2/{merchant_id}`）**：`PUBLIC` + `GATEWAY_DELEGATED`（网关以 `MACHINE` 身份及 Hydra JWT 转发），禁止校验会话 Cookie；严格校验 `channel` 白名单、`merchant_id` 正整数格式与签名。
- **凭据隔离**：`EPAY` 的 `merchant_key` 与 `EPAY_V2` 的 `private_key`/`public_key` 沿用 `AES-256-GCM` + `tenant_id/merchant_id/version` AAD 加密落库，响应 DTO 永不回传明文或私钥。

---

## 7. 非功能与安全要求

1. **防重发与资金安全**：对不支持 `QueryRefund` 的 `EPAY` V1 协议，通过持久化状态先行屏障做到出站请求严格至多一次（At-Most-Once），宁可挂起人工核实，绝不自动重复出款或提前放分。
2. **SSRF 与传输安全**：`EPAY_V2` 复用 `NormalizeEpayGateway`（强制 HTTPS、禁止端口/裸 IP/单标签域）与 `epayTransport`（拨号层阻断内网/保留 IP、禁止自动重定向、剥离内部请求头），并按网关域名隔离熔断器。
3. **非对称密钥与防重放**：`EPAY_V2` 强制 RSA 密钥长度 ≥ 2048 位，拒绝含额外内容或非法 PEM 头；通知与接口响应强制验签且检查 ±300 秒时间窗。
4. **日志脱敏**：HTTP 请求体、MD5 `key`、RSA 私钥与签名原文不得写入任何日志。

---

## 8. 依赖与风险

| 风险/依赖项 | 影响说明 | 缓解措施 |
| --- | --- | --- |
| 迁移号 `000021` 与 `REQ-2026-042 Phase 2` 并行冲突 | 两项均规划于 `000020` 之后 | 在数据库设计与工单中明确：以合入主干顺序为准递增编号，合并前重新校验 `postgres_manifest.json` |
| 部分易支付 V2 网关实现细节略有差异（如 `sign_type` 为 `RSA2` vs `RSA`、`refund` 金额字段名 `money` vs `refund_money`） | 极少数二开 V2 站点字段命名不同 | 本文档与详设锁定标准彩虹易支付 V2 协议（`sign_type=RSA`，标准 `/api/pay/*` 字段），并在接入前用 `TestPaymentMerchant` 只读诊断与小额试点验证 |
| 运营未核实易支付后台即误操作 `ResolveManualRefund` | 可能导致本地状态与实际出款不一致 | 强制二次确认弹窗、必填 1~500 字核实备注、记录独立审计人与时间，同时在审核抽屉醒目提示原商户号与平台交易单号 |

---

## 9. 当前实现与验证状态

### 9.1 已完成范围

- **后端（`go-blade` `BE-01`~`BE-06`）**：已落盘迁移 `000021_commerce_epay_v1_refund_and_v2.up.sql` 与 `postgres_manifest.json`、冻结并生成 `api/proto/commerce/v1/payment.proto`（含 `ResolveManualRefund`、`manual_resolved_*`、`manual_confirm_count`、27 个 RPC）、完成 `EPAY` V1 退款与查单已退识别、`EPAY_V2` 完整标准 RSA2 协议适配器、V1 出站防重发屏障与 `MANUAL_CONFIRM` 人工结案闭环、`Gateway` `EPAY_V2` GET/POST 异步通知与 `OpenAPI`/`policies.json` 同步，以及 3 份后端架构与发布文档更新。
- **前端（`Saber` `FE-01`~`FE-04`）**：已完成强类型支付 API 与呈现实装、服务商中心与商户抽屉 V1 退款开关解锁及 V2 RSA 表单、行内启停无损透传、路由绑定与提示、`MANUAL_CONFIRM` 列表筛选/角标与抽屉人工核实二次确认弹窗、买家端脱敏进度轴、单元测试更新与正式测试文档 [TEST-REQ-2026-043](../test/TEST-REQ-2026-043-commerce-epay-v1-refund-and-v2.md) 归档。

### 9.2 实现偏差与事实收敛

1. **乐观锁并发冲突错误码对齐**：`pkg/xerr.CommerceRefundAlreadyHandled` 实际定义业务码为 **`48232`**（原详细设计初稿中 `48215` 实际为 `CommerceFileUnavailable`），后端 `ResolveManualRefund` 与前端 `refund-review-drawer.vue` 均统一采用 `48232`（同时兼容通用状态冲突 `48205`）。
2. **Saber 国际化语种收敛**：Saber 当前仓库仅维护 `zh-cn` 与 `en` 双语词条（不含 `src/lang/locales/ja/` 目录，`src/lang/locale.ts` 对历史 `ja` 请求自动回退至 `zh-cn`）；本次全部新增词条已完成中英双语键与占位符严格对称。
3. **`orders.vue` 页签待人工核实角标联动**：在 `src/views/commerce/orders.vue` 补充 `manualConfirmCount` 预加载及 `<refund-review-list @update:manual-confirm-count>` 监听，使「退款审核」主标签页实时展示待人工核实红色角标。
4. **对账扫描既有缺陷顺带修复**：在 `services/commerce/internal/payment/recharge/reconcile.go` 扩展 `EPAY_V2` 与 `MANUAL_CONFIRM` 滞留监测时，顺带修复了 `flagStalled` 与 `reconcileRefundFacts` 匿名结构体嵌入未导出 `refundRow` 导致 GORM 忽略扫描字段的既有缺陷。

### 9.3 工程自动化验证记录与未完成验收项

- **`go-blade` 验证结果（全部 exit 0）**：
  - `.\scripts\check-proto.ps1`：`Protobuf regeneration matches all committed stubs.`
  - `.\scripts\check.ps1`：`All checks passed successfully!`（含 `gofmt`、8 组 `scripts/*` 测试、`sync-rpc-policies.go -check` 27 条规则、`gen-gateway.go -check`、`gen-openapi.go -check` 607128 字节及全仓 10 模块 `go vet` + `go test`）
  - 真实 PostgreSQL 18（`blade-postgres` `127.0.0.1:5433`）集成回归：`go test -tags=integration -v -count=1 ./services/commerce/internal/schema/... ./services/commerce/internal/payment/... ./services/gateway/internal/handler/...` 6/6 包全部 PASS 且 **0 SKIP**（含 `schema` 12/12 空库与 `000020 → 000021` 升级校验）。
- **`Saber` 验证结果（全部 exit 0）**：
  - `pnpm run type-check`（0 errors）、`pnpm run style-audit`（无新增 error）、`pnpm run i18n-audit`（4458 keys，304 files，0 whitelist）、`pnpm run test:i18n`（8/8）、`node --test scripts/commerce-recharge.test.mjs scripts/commerce-admin.test.mjs scripts/commerce-promo.test.mjs`（85/85）、`pnpm run test:session`（47/47）、`pnpm run test:oidc`（17/17）、`pnpm run build`（`built in 9.62s`）。
- **未完成验收项与环境限制**：
  - 真实联调环境的 14 项端到端手工测试用例（`TC-01`~`TC-14`，覆盖 `AC-001`~`AC-014`）已归档于 [TEST-REQ-2026-043](../test/TEST-REQ-2026-043-commerce-epay-v1-refund-and-v2.md)，当前状态为「待执行」；待目标环境按序部署并完成手工验收通过后，方可更新本需求为「已验收」。

---

## 10. 变更记录

| 版本 | 日期 | 变更内容 | 修改人 |
| --- | --- | --- | --- |
| `0.1` | `2026-12-05` | 初稿：完成 `EPAY` V1 退款协议完善、`MANUAL_CONFIRM` 防重发与人工结案、以及 `EPAY_V2` 完整标准协议接入需求定义 | Antigravity |
| `0.2` | `2026-12-05` | 状态更新为「开发中」，关联 `TEST-REQ-2026-043`，同步 `BE-01`~`BE-06` 与 `FE-01`~`FE-04` 实现事实收敛（冲突码 `48232`、Saber 双语、`orders.vue` 角标、`reconcile.go` 扫描修复）及双仓自动化与 PG 18 集成验证记录 | Antigravity |
