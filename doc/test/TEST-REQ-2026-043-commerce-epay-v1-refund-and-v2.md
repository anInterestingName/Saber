# 易支付 V1 退款协议完善与易支付 V2 完整标准协议接入测试文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 测试编号 | `TEST-REQ-2026-043` |
| 关联需求 | [REQ-2026-043](../requirements/REQ-2026-043-commerce-epay-v1-refund-and-v2.md) |
| 关联数据库设计 | [DB-REQ-2026-043](../database/DB-REQ-2026-043-commerce-epay-v1-refund-and-v2.md) |
| 关联详细设计 | [DESIGN-REQ-2026-043](../design/DESIGN-REQ-2026-043-commerce-epay-v1-refund-and-v2.md) |
| 需求索引 | [需求索引](../requirements-index.md) |
| 测试负责人 | 待指定 |
| 文档状态 | 待执行 |
| 测试日期 | 待执行 |
| 文档版本 | `0.1` |
| 创建日期 | `2026-12-05` |
| 最后更新日期 | `2026-12-05` |
| 前后端版本 / 提交 | 待执行（联调环境执行时登记实际 `go-blade` 与 `Saber` 提交号） |

---

## 2. 测试范围

- **测试目标**：验证 `REQ-2026-043` 全部核心闭环在目标联调环境中的功能正确性、资金安全性、权限隔离与交互规范性，包括：
  1. 易支付 V1（`EPAY`）标准退款接口（`POST /api.php?act=refund`）、查单已退态识别（`GET /api.php?act=order`）与出站前 `UNKNOWN(CHANNEL_SUBMITTED)` 防重发屏障；
  2. `MANUAL_CONFIRM` 人工核实结案闭环（`ResolveManualRefund` 确认成功/确认失败双分支、`POINTS` / `CREDIT_PAUSE` 占分释放、并发冲突 `48232` 自动刷新、`PAYMENT_REFUND_MANUAL` 多运营定向通知与实时消红点、买家端脱敏呈现）；
  3. 易支付 V2（`EPAY_V2`）标准协议全链路（PID + 网关 + ≥2048 位 RSA 公私钥、`SHA256WithRSA` 与 ±300 秒时间戳防重放、下单/查单/关单及 404 平滑降级/GET&POST 异步通知/幂等退款与退款查询、公网 443 SSRF 隔离与四段只读诊断）；
  4. `EPAY` / `EPAY_V2` 商户退款双开关默认关闭、显式解禁与行内启停无损透传、对账跳过 V1 `QueryRefund` 消除虚警，以及充值优惠码 `allow_epay` 同时管控 `EPAY` 与 `EPAY_V2`。
- **范围内页面、接口与流程**：
  - **Saber 前端页面与组件**：
    - `/commerce/settings`（`payment-configuration.vue`、`payment-brand-icon.vue`、`payment-provider-hub.vue`、`payment-merchant-drawer.vue`、`payment-routing-panel.vue`）
    - `/commerce/orders`（`orders.vue`、`recharge-orders.vue`、`refund-review-list.vue`、`refund-review-drawer.vue`）
    - `/commerce/my-assets`（`recharge-dialog.vue`）
    - `/commerce/promo-codes`（`promo-campaign-dialog.vue`）
    - 主布局顶栏消息铃铛与工作台待办（`top-inbox.vue`、`wel/index.vue`）
  - **go-blade 后端与网关接口**：
    - `POST /blade-commerce/payment/merchant/submit`、`POST /blade-commerce/payment/merchant/test`、`POST /blade-commerce/payment/binding/submit`
    - `GET /blade-commerce/payment/refund/review/list`、`GET /blade-commerce/payment/refund/review/detail`
    - `POST /blade-commerce/payment/refund/review/approve`、`POST /blade-commerce/payment/refund/manual-resolve`
    - `POST /blade-commerce/payment/recharge/refund`、`POST /blade-commerce/me/recharge/refund`
    - `GET/POST /blade-commerce/payment/notify/EPAY/{merchant_id}`、`GET/POST /blade-commerce/payment/notify/EPAY_V2/{merchant_id}`
    - `POST /blade-commerce/me/recharge/checkout`、`POST /blade-commerce/me/recharge/cancel`、`POST /blade-commerce/me/recharge/promo/preview`
    - `GET /blade-commerce/payment/reconciliation/list`、`GET /blade-desk/inbox/summary`、`GET /blade-desk/notice/stream`
- **不测试内容**：
  - 易支付部分金额/分笔退款（本期沿用整笔原路退款契约）。
  - 易支付 V1/V2 账单文件下载（无统一标准账单下载协议，维持逐笔查单对账）。
  - 单一第三方站点的非标私有参数或非标响应字段扩展。
  - `REQ-2026-042 Phase 2` 独立兑换单退分与权益回收。
  - 后端单元测试、PostgreSQL Schema/业务集成测试与前端静态审计/构建门禁由工程脚本单独验证，本测试文档聚焦目标运行环境手工端到端验收。
- **实现契约核对说明**：
  - **并发冲突错误码**：后端 `pkg/xerr.CommerceRefundAlreadyHandled` 经 `000020` 顺延后的实际业务码为 **`48232`**（原详设草稿中 `48215` 实际为 `CommerceFileUnavailable`），`ResolveManualRefund` 与前端 `refund-review-drawer.vue` 均统一使用 `48232`（及通用状态冲突 `48205`）。
  - **国际化语种范围**：Saber 现行语言体系为 `zh-cn` 与 `en` 双语（`src/lang/locale.ts` 规定历史 `ja` 回退至 `zh-cn`，仓库不含 `src/lang/locales/ja/`），本测试核验中英文双语完整性。
  - **数据库迁移编号**：实际落盘迁移为 `000021_commerce_epay_v1_refund_and_v2.up.sql`（承接 `000020`）。

---

## 3. 测试环境

| 项目 | 内容 |
| --- | --- |
| 前端版本/提交 | 待执行（部署包含 `REQ-2026-043` `FE-01`~`FE-04` 的 `Saber` 构建产物并登记实际提交号） |
| 后端版本/提交 | 待执行（部署包含 `REQ-2026-043` `BE-01`~`BE-06`、`000021` SQL 迁移及同步 `policies.json` 的 `go-blade` 服务并登记实际提交号） |
| 测试地址 | 待准备（隔离联调环境访问地址，禁止写入本机私有地址或公网生产地址） |
| 浏览器 | 待执行（桌面端现代 Chromium/Firefox/Edge，并配合 DevTools 切换 1440px / 1024px / 375px 视口） |
| 测试账号 | 仅记录代号与最低权限（严禁记录密码、Token、客户端密钥或支付私钥）：<br/>• `OPS-PAY-SETTINGS`：`commerce:payment:settings:view`、`commerce:payment:settings:edit`<br/>• `OPS-A` / `OPS-B`（同租户双运营）：`commerce:payment:recharge:view`、`commerce:payment:refund`、`commerce:order:view`、`commerce:asset:view`<br/>• `OPS-READONLY`：`commerce:payment:recharge:view`（**无** `commerce:payment:refund`）<br/>• `OPS-PROMO`：`commerce:promo:view`、`commerce:promo:edit`<br/>• `OPS-RECONCILE`：`commerce:payment:reconcile:view`、`commerce:payment:reconcile:resolve`<br/>• `BUYER-A`：`commerce:me:recharge`（无后台管理与退款审核权限） |
| 测试数据 | • 隔离测试租户（如 `000000`），数据库已执行至 `000021_commerce_epay_v1_refund_and_v2.up.sql`，AES-256-GCM 凭据密钥环已就绪。<br/>• 准备沙箱/可控模拟的易支付 V1 网关与易支付 V2（RSA2 ≥2048 位密钥对）测试网关（具备可注入超时/5xx/拒付文案/404 关单能力）。<br/>• 所有新建服务商名称、优惠活动名、退款原因、人工核实说明统一使用前缀 **`EPAYV2_TEST_`**。<br/>• **高风险与清理边界**：严禁使用真实生产商户或对真实买家资金单发起退款；测试服务商与优惠活动在验收后停用或清理，涉及资金/账本/退款事实表的记录保留 `EPAYV2_TEST_` 标识归档，严禁直接物理删除账本与支付事实表。 |

---

## 4. 测试用例

> 结果只能填写：`未执行`、`通过`、`失败`、`阻塞`或`不适用`。执行全部用例时须开启浏览器 DevTools（Console 与 Network 面板）同步核验页面状态、请求载荷与响应结果。

### TC-01 `EPAY`（V1）与 `EPAY_V2` 新建默认双 `false`、V1 退款双开关解禁及行内启停无损透传

- 优先级：P0
- 关联验收标准：`AC-010`、`AC-013`
- 模块与页面入口：`/commerce/settings`（「支付通道与服务商」，`payment-provider-hub.vue`、`payment-merchant-drawer.vue`、`payment-configuration.vue`）
- 依赖与执行方式：独立（共享测试商户配置，测后停用归档）；手工
- 前置条件：以 `OPS-PAY-SETTINGS` 登录；目标库已执行 `000021` 迁移；凭据加密引擎已就绪。
- 测试步骤：
  1. 在「支付通道与服务商 → 开放支付通道目录 → 聚合支付通道」核对「易支付（V2）」「易支付（V1）」两张目录卡片的品牌图标、描述与能力徽章。
  2. 点击「易支付（V1）」的「添加实例」，填写名称 `EPAYV2_TEST_V1_MCH`、测试 `商户 PID`、测试公网 HTTPS `服务商网关` 与测试 `商户 Key`，不手动修改「退款策略开关」，检查 `warning` 风险提示条（「易支付（V1）退款风险提示」）与两项开关默认值，点击「保存服务商配置」。
  3. 确认卡片能力徽章显示「已关闭退款」；若对该商户历史已付订单在 `/commerce/orders` → 「充值订单」打开详情，核对禁退提示为 `MERCHANT_DISABLED`（「该收款服务商尚未开启允许退款开关，请先在支付设置中开启后再试」）。
  4. 再次点击 `EPAYV2_TEST_V1_MCH` 的「管理与凭据」，先验证关闭「允许退款」时「允许用户自助申请退款」处于禁用态；接着同时开启「允许退款」与「允许用户自助申请退款」，点击「保存服务商配置」。
  5. 回到服务商卡片，确认能力徽章更新为「支持运营与用户退款」及「原路退款（超时需人工核实）」；直接点击卡片右上角行内启用/停用切换开关（先停用再启用），观察 Network `POST /blade-commerce/payment/merchant/submit` 请求体，并刷新页面重新打开抽屉核对两项开关状态。
- 预期结果：
  1. 聚合通道目录同时展示「易支付（V2）」（含「自动退款与查退」「支持关单」）与「易支付（V1）」（含「原路退款（超时需人工核实）」）独立图标与卡片。
  2. 新建 `EPAY` 商户默认提交 `allow_refund: false`、`allow_user_refund: false`，不再强制锁定禁用两项开关，并清晰展示 V1 `warning` 提示条。
  3. 开启双开关保存成功；行内两次切换 `enabled` 时，Network 请求体均完整透传 `allow_refund: true`、`allow_user_refund: true`，刷新页面后开关不被重置为 `false`；Console 零报错。
- 证据要求：保存目录卡片截图、V1 抽屉警告条与双开关截图、行内切换 `submit` 请求体 Network 截图。
- 清理要求：保留供后续 V1 用例复用，全部验收完成后停用 `EPAYV2_TEST_V1_MCH`。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-02 `EPAY_V2` 商户创建、RSA 凭据轮换、四段只读诊断与支付方式路由绑定

- 优先级：P0
- 关联验收标准：`AC-007`、`AC-010`、`AC-013`
- 模块与页面入口：`/commerce/settings`（「支付通道与服务商」「支付方式与路由」，`payment-provider-hub.vue`、`payment-merchant-drawer.vue`、`payment-routing-panel.vue`）
- 依赖与执行方式：独立；手工
- 前置条件：以 `OPS-PAY-SETTINGS` 登录；准备 ≥2048 位 RSA 商户私钥（PKCS#1/PKCS#8 PEM）与测试 V2 网关平台公钥（SPKI `PUBLIC KEY` PEM）及 1 组 1024 位弱密钥用于负向验证。
- 测试步骤：
  1. 在聚合支付通道点击「易支付（V2）」的「添加实例」，核对表单字段：显示「商户 PID」「服务商网关」（无「渠道应用标识」输入）、凭据区展示 V2 RSA2 说明及「商户 RSA 私钥（PEM）」「平台 RSA 公钥（PEM）」多行文本域，且不显示支付宝 `手机网站支付` 开关；退款区默认双 `false` 并展示 V2 `info` 说明。
  2. 先输入缺 PEM 头尾或 1024 位弱密钥尝试保存，观察前端 PEM 格式徽章与后端拒绝提示。
  3. 填入名称 `EPAYV2_TEST_V2_MCH`、合法 PID、公网 HTTPS V2 网关及合法 ≥2048 位公私钥，开启启用状态后点击「保存服务商配置」，检查 Network 响应体不含任何密钥明文。
  4. 点击卡片「连通性诊断」，核对四段检查项（`CREDENTIAL`、`GATEWAY`、`WEBHOOK`、`PROTOCOL`）全部通过；随后点击「管理与凭据」勾选「轮换 / 替换凭据」并开启「允许退款」「允许用户自助申请退款」保存，确认凭据版本号递增且明文不回显。
  5. 切换至「支付方式与路由」页签，分别在支付宝与微信的「主承接服务商」下拉中确认 `EPAYV2_TEST_V2_MCH` 与 `EPAYV2_TEST_V1_MCH` 均可选，绑定 `EPAYV2_TEST_V2_MCH` 并点击「保存路由」，核对路由提示「支持支付宝/微信，按路由策略生效」与 PC/H5 V2 终端交付指引。
- 预期结果：
  1. 弱密钥或非 SPKI 公钥被前端格式提示或后端接口拒绝，无法入库；合法配置保存成功，卡片显示「商户 PID」、隐藏 `app_ref`、响应 DTO 零密钥回显。
  2. 四段只读诊断 `healthy: true`，四项均为「通过」且探针查单识别 `PaymentNotFound` 为链路全通。
  3. 路由面板支持同时将 `EPAY_V2` 绑定到支付宝与微信，保存成功且桌面/移动交付提示准确显示 V2 文本，Console 零报错。
- 证据要求：保存 `EPAY_V2` 抽屉表单截图、四段诊断通过截图、路由绑定截图及无明文回显的 Network 响应截图。
- 清理要求：保留供后续 V2 用例使用，验收完成后恢复测试环境原路由绑定并停用 `EPAYV2_TEST_V2_MCH`。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-03 `EPAY`（V1）标准退款成功闭环与密钥脱敏核验

- 优先级：P0
- 关联验收标准：`AC-001`
- 模块与页面入口：`/commerce/orders`（「充值订单」与「退款审核」，`recharge-orders.vue`、`refund-review-drawer.vue`）
- 依赖与执行方式：依赖 `TC-01` 已开启 `EPAY` 退款开关并存在 1 笔已付已入账测试订单；手工
- 前置条件：以 `OPS-A` 登录；`EPAYV2_TEST_V1_MCH` 已开启 `allow_refund=true`；模拟 V1 网关对 `POST /api.php?act=refund` 配置返回 `{"code":1,"msg":"退款成功"}`；存在 1 笔该商户的已付已入账测试订单（余额充足）。
- 测试步骤：
  1. 进入 `/commerce/orders` → 「充值订单」，打开该 `EPAY` 订单详情抽屉，确认底部「整笔原路退款」按钮已解除禁用。
  2. 点击「整笔原路退款」，输入原因 `EPAYV2_TEST_V1_正常退款成功` 并确认提交；等待后台 `refund_worker` 执行完成并刷新订单详情。
  3. 核对服务端日志、网关请求记录与追踪 Span，检查是否出现商户 `merchant_key` 明文或未脱敏的表单请求体。
- 预期结果：
  1. 模拟 V1 网关收到 `POST /api.php?act=refund`（表单含 `pid`、`key`、`out_trade_no`、`money` 及可选 `trade_no`，URL 查询串不含 `key`）。
  2. 退款单由 `PENDING` 流转并最终落为 `SUCCEEDED`（「已退款」），占用积分正式核销，不再显示旧的 `EPAY_UNSUPPORTED` 拦截提示。
  3. 服务端日志与追踪 Span 均不包含 `merchant_key` 明文或原始凭据表单体。
- 证据要求：保存订单详情「已退款」状态截图、模拟网关请求记录及脱敏日志抽检记录。
- 清理要求：测试订单保留 `EPAYV2_TEST_` 标记归档，不物理删除账本记录。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-04 `EPAY`（V1）确定性未执行拒付自动释分与非白名单错误防误判

- 优先级：P0
- 关联验收标准：`AC-002`
- 模块与页面入口：`/commerce/orders`（「充值订单」「退款审核」）
- 依赖与执行方式：依赖模拟 V1 网关可配置响应文案；手工
- 前置条件：以 `OPS-A` 登录；准备 2 笔 `EPAYV2_TEST_V1_MCH` 已付已入账订单（余额充足）：
  - 订单 A：模拟 V1 网关对 `act=refund` 返回 `{"code":-1,"msg":"未开启订单退款API"}`（命中确定性未执行拒付白名单）。
  - 订单 B：模拟 V1 网关对 `act=refund` 返回 `{"code":-1,"msg":"系统繁忙"}`（或 `"该订单已退款"`，非确定性未执行白名单），且 `act=order` 返回 `status=1`。
- 测试步骤：
  1. 对订单 A 发起退款（原因 `EPAYV2_TEST_V1_确定性拒付`），等待 `refund_worker` 处理后刷新订单详情与买家积分余额/流水。
  2. 对订单 B 发起退款（原因 `EPAYV2_TEST_V1_未知文案防误判`），等待 `refund_worker` 处理后刷新订单详情与「退款审核」队列。
- 预期结果：
  1. 订单 A 的退款单走 `RESTORE_PENDING` 原子释放占分（生成 `REFUND_RELEASE` 流水，买家积分余额恢复），最终状态为 `FAILED`（「退款失败」）。
  2. 订单 B 绝不被误判为 `FAILED` 或提前释分，而是经只读 `act=order` 复核后转入 `MANUAL_CONFIRM`（「待人工核实」），积分保持锁定。
- 证据要求：保存订单 A「退款失败」与 `REFUND_RELEASE` 流水截图、订单 B 转入「待人工核实」截图。
- 清理要求：订单 B 留作后续人工核实或以合理结论结案，不留悬空占分。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-05 `EPAY`（V1）`act=order` 查单已退态识别（`status=2` / `TRADE_REFUND`）自动闭环

- 优先级：P0
- 关联验收标准：`AC-003`
- 模块与页面入口：`/commerce/orders`（「充值订单」「退款审核」）
- 依赖与执行方式：依赖模拟 V1 网关；手工
- 前置条件：准备 1 笔 `EPAYV2_TEST_V1_MCH` 已付测试订单；配置模拟 V1 网关对 `act=refund` 制造超时（或返回 HTTP 502），但对 `GET /api.php?act=order` 返回匹配原订单号/PID/金额的 `status="2"`（或 `trade_status="TRADE_REFUND"`）。
- 测试步骤：
  1. 对该测试订单发起退款（原因 `EPAYV2_TEST_V1_查单确认已退`），观察模拟网关收到的请求序列与次数。
  2. 等待 `refund_worker` 完成处理后，在 `/commerce/orders` 刷新订单与退款详情。
- 预期结果：
  1. 模拟 V1 网关仅收到 **1 次** `POST /api.php?act=refund`，随后收到只读 `GET /api.php?act=order` 请求。
  2. `QueryPayment` 核对单号/商户/金额一致后识别 `HasRefund=true`，退款单直接核销为 `SUCCEEDED`（「已退款」），无需转入 `MANUAL_CONFIRM`。
- 证据要求：保存模拟网关调用日志（1 次 `act=refund` + `act=order` 返回 `status=2`）及订单「已退款」截图。
- 清理要求：测试订单自然终态闭环，无需额外清理。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-06 `EPAY`（V1）退款超时防重发屏障（At-Most-Once）、转 `MANUAL_CONFIRM`、定向通知与买家端脱敏

- 优先级：P0
- 关联验收标准：`AC-004`、`AC-014`
- 模块与页面入口：`/commerce/orders`（「退款审核」页签与队列）、`/commerce/my-assets`（「积分充值 → 充值记录」，`recharge-dialog.vue`）、顶栏消息铃铛
- 依赖与执行方式：依赖双运营 `OPS-A`、`OPS-B` 与买家 `BUYER-A`；手工
- 前置条件：`EPAYV2_TEST_V1_MCH` 已开启 `allow_refund=true`、`allow_user_refund=true`；`BUYER-A` 提交该商户测试充值单退款申请并由 `OPS-A` 审批通过进入 `PENDING`；配置模拟 V1 网关对 `act=refund` 强制超时且 `act=order` 返回 `status="1"`（未标明已退）。
- 测试步骤：
  1. 等待 `refund_worker` 执行退款；并在转态或超时后人为重启/再次唤醒 `refund_worker`（验证崩溃/重启不重发）。
  2. 核对模拟网关日志中 `POST /api.php?act=refund` 总调用次数。
  3. 使用 `OPS-A` 与 `OPS-B` 分别检查顶栏消息铃铛红点、工作台待办及 `/commerce/orders` 页签角标与「退款审核」列表顶部提醒横幅。
  4. 在「退款审核」列表中点击「仅看待人工核实」或在「工单状态」下拉选择「待人工核实」检索该工单。
  5. 切换 `BUYER-A` 打开 `/commerce/my-assets` → 「积分充值」→ 「充值记录」及该笔订单详情，检查状态标签、进度轴与 DevTools Network 响应。
- 预期结果：
  1. 即使经历超时与 Worker 再次唤醒，模拟 V1 网关总共仅收到过 **1 次** `POST /api.php?act=refund`，绝不二次出款。
  2. 退款单落盘为 `state='MANUAL_CONFIRM'`、`failure_code='EPAY_MANUAL_CONFIRM_REQUIRED'`、`next_check_at=NULL`，买家积分持续保持锁定。
  3. `OPS-A` 与 `OPS-B` 均收到 `PAYMENT_REFUND_MANUAL` 定向待办通知（与初审通知 `PAYMENT_REFUND` 互不冲突）；`/commerce/orders` 「退款审核」页签显示 `待人工核实 {count}` 红色角标，列表展示 warning 角标/顶部提醒横幅与「仅看待人工核实」快捷按钮，工单状态标签为 `warning` 色「待人工核实」，行操作显示「人工核实」。
  4. `BUYER-A` 端列表与详情状态标签脱敏为「退款处理中」（绝不出现「待人工核实」），退款进度轴高亮第 3 步「审核通过，退款处理中」，无撤销按钮，Network 响应与页面均不泄露 `EPAY_MANUAL_CONFIRM_REQUIRED`、商户号或上游异常细节。
- 证据要求：保存模拟网关 1 次 `act=refund` 计数日志、运营端待人工核实角标/列表截图、买家端脱敏进度轴截图。
- 清理要求：该 `MANUAL_CONFIRM` 工单直接承接供 `TC-07` 验证结案。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-07 人工核实结案「确认已退款成功」、二次确认防呆、并发冲突（`48232`）与全员消红点

- 优先级：P0
- 关联验收标准：`AC-005`、`AC-014`
- 模块与页面入口：`/commerce/orders`（「退款审核」抽屉，`refund-review-drawer.vue`）、顶栏消息铃铛
- 依赖与执行方式：承接 `TC-06`（需 1 笔 `MANUAL_CONFIRM` 工单与双运营 `OPS-A`、`OPS-B`）；手工
- 前置条件：`OPS-A` 与 `OPS-B` 在两个独立浏览器会话中**同时**打开同一笔 `MANUAL_CONFIRM` 工单的「退款审核详情」抽屉（此时双方持相同 `revision`）。
- 测试步骤：
  1. 在 `OPS-A` 抽屉核对顶部 `warning` 核实提醒条（包含商户 ID、商户单号与渠道交易号）及区块 4「4. 人工核实结案」表单：先直接点「提交人工结案」验证必填校验；再测试选择「确认退款失败（未出款）」时「渠道退款流水号（选填）」自动禁用并清空。
  2. `OPS-A` 选回「确认已退款成功」，填写渠道退款流水号 `EPAYV2_TEST_CHREF_001` 与核实说明 `EPAYV2_TEST_已核对易支付后台确认实退`，点击「提交人工结案」，核对弹出的 `<app-dialog size="sm">`「二次确认人工核实结案」中醒目警示「请务必先登录易支付商户后台核对资金流水！」，点击「确认并结案」。
  3. 紧接着在尚未刷新的 `OPS-B` 抽屉中也选择结论并提交同一 `revision` 的结案请求，观察 Network 响应码与界面行为。
  4. 检查 `OPS-A` / `OPS-B` 抽屉中「人工核实结案记录」审计区块、`/commerce/orders` 待核实计数、双方顶栏消息铃铛红点，以及 `BUYER-A` 收到的最终通知与订单状态。
- 预期结果：
  1. 表单校验拦截空结论/空说明；切换至「确认退款失败」时流水号框禁用且自动清空。
  2. `OPS-A` 提交 `POST /blade-commerce/payment/refund/manual-resolve` 成功，状态刷新为 `SUCCEEDED`（「已退款」），抽屉使用 `DetailSection` + `FieldValue` 准确展示「人工核实人 ID」「人工结案时间」「人工核实说明」及渠道退款流水号，且初审 `reviewed_by`/`reviewed_at` 保持不变不被覆盖；列表与页签 `manual_confirm_count` 减 1。
  3. `OPS-B` 后提交命中后端乐观锁冲突返回业务码 **`48232`**（`CommerceRefundAlreadyHandled`），页面提示「该申请已被其他运营处理，已自动刷新最新状态」并自动刷新抽屉为已结案终态，不覆盖 `OPS-A` 写入的数据。
  4. `OPS-A` 与 `OPS-B` 的 `PAYMENT_REFUND_MANUAL` 待办红点同步消除；`BUYER-A` 收到最终结果通知，订单显示「已退款」。
- 证据要求：保存二次确认弹窗截图、`OPS-A` 成功响应与审计记录截图、`OPS-B` `48232` 冲突刷新截图及消红点截图。
- 清理要求：工单已自然终态闭环。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-08 人工核实结案「确认退款失败（未出款）」双占分模式（`POINTS` 与 `CREDIT_PAUSE`）原子恢复

- 优先级：P0
- 关联验收标准：`AC-006`、`AC-014`
- 模块与页面入口：`/commerce/orders`（「退款审核」抽屉）、`/commerce/my-assets`
- 依赖与执行方式：独立（需造 2 笔 `MANUAL_CONFIRM` 工单，分别对应 `hold_mode='POINTS'` 与 `hold_mode='CREDIT_PAUSE'`）；手工
- 前置条件：以 `OPS-A` 登录；准备两笔因 V1 退款超时进入 `MANUAL_CONFIRM` 的工单：① 工单 P（已入账占分 `hold_mode='POINTS'`）；② 工单 C（已付未入账暂停入账 `hold_mode='CREDIT_PAUSE'`，`credit_state='REFUND_HELD'`）。
- 测试步骤：
  1. 打开工单 P 抽屉，选择「确认退款失败（未出款）」（核对流水号输入不可填），填写核实说明 `EPAYV2_TEST_核实未出款释分` 并经二次确认提交；刷新工单与 `BUYER-A` 积分余额及流水。
  2. 打开工单 C 抽屉，选择「确认退款失败（未出款）」，填写核实说明 `EPAYV2_TEST_核实未出款恢复入账` 并经二次确认提交；观察工单状态及原充值单 `credit_state` 恢复入账结果。
  3. 另通过 API 客户端向 `POST /blade-commerce/payment/refund/manual-resolve` 提交 `outcome='CONFIRMED_FAILED'` 但附带非空 `channel_refund_no`，验证后端防御拦截。
- 预期结果：
  1. 工单 P 结案为 `FAILED`（`failure_code='MANUAL_CONFIRMED_FAILED'`），写 `REFUND_RELEASE` 流水并全额释放冻结积分，买家可用余额恢复，审计区展示人工结案人/时间/说明。
  2. 工单 C 结案为 `FAILED`，原充值单 `credit_state` 从 `REFUND_HELD` 恢复为 `PENDING` 并由入账 Worker 自动推进至 `CREDITED`，无死锁或永久挂起。
  3. 非法携带 `channel_refund_no` 的 `CONFIRMED_FAILED` 请求被服务端拒绝；双工单结案后全员待办红点消除且买家收到失败恢复通知。
- 证据要求：保存工单 P 释分流水截图、工单 C 恢复入账截图及审计区展示截图。
- 清理要求：测试订单与账本保留 `EPAYV2_TEST_` 标记归档。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-09 `EPAY_V2` 下单、异步通知（GET/POST）RSA2 验签与防篡改/±300 秒重放拦截

- 优先级：P0
- 关联验收标准：`AC-007`
- 模块与页面入口：`/commerce/my-assets`（「积分充值」，`recharge-dialog.vue`）、网关 `/blade-commerce/payment/notify/EPAY_V2/{merchant_id}`
- 依赖与执行方式：依赖 `TC-02` 已将 `EPAYV2_TEST_V2_MCH` 绑定至支付方式；手工
- 前置条件：以 `BUYER-A` 登录；`EPAYV2_TEST_V2_MCH` 已启用并绑定支付宝/微信；模拟 V2 网关持有对应平台 RSA 私钥并对 `/api/pay/create`、`/api/pay/query` 及异步通知执行 `SHA256WithRSA`（`sign_type=RSA`）加签与 10 位 `timestamp`。
- 测试步骤：
  1. `BUYER-A` 分别在桌面端（`DESKTOP`）与移动端（`MOBILE`）发起充值，核对模拟 V2 网关收到 `/api/pay/create` 的 `method`（`web` vs `jump`）、`sign_type=RSA`、`timestamp` 及签名校验通过，前端正确渲染二维码（`pay_type=qrcode`）或跳转收银台卡片（`pay_type=jump`）。
  2. 使用模拟 V2 网关向 `/blade-commerce/payment/notify/EPAY_V2/{merchant_id}` 依次发送 3 类非法回调：① 篡改金额字段；② 使用错误平台私钥签名；③ `timestamp` 偏移超过 ±300 秒（如早于当前 400 秒）。
  3. 发送合法签名的 GET 异步通知（另对第 2 笔订单验证 POST 表单异步通知），观察网关应答文本、订单支付状态与积分入账状态。
  4. 补充验证非易支付渠道（如 `/blade-commerce/payment/notify/ALIPAY/{merchant_id}`）发送 GET 请求仍由网关直接返回 `404`。
- 预期结果：
  1. 桌面扫码与移动跳转均正常渲染，无 Console 报错；`EPAY_V2` 请求全部通过公网 443 SSRF 校验通道发出。
  2. 3 类非法回调（篡改、错签、超 ±300s 时窗）均被拒绝（归类 `ErrSignature`），返回 `failure` 且订单保持未付不入账，日志不打印密钥或签名原文。
  3. 合法 GET 与 POST 通知均通过 RSA2 验签与金额/PID/单号核对，返回纯文本 `success`，订单确认支付并自动入账积分；非易支付通道 GET 通知继续被网关 `404` 拦截。
- 证据要求：保存收银台下单截图、3 类非法回调返回 `failure` 记录、合法 GET/POST 回调返回 `success` 及入账截图。
- 清理要求：已付测试订单留作 `TC-10` 退款验证使用。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-10 `EPAY_V2` 幂等自动原路退款、超时查退重试与自动终态闭环

- 优先级：P0
- 关联验收标准：`AC-008`
- 模块与页面入口：`/commerce/my-assets`（`recharge-dialog.vue`）、`/commerce/orders`（「退款审核」）
- 依赖与执行方式：承接 `TC-09` 的 `EPAY_V2` 已付已入账订单；手工
- 前置条件：`EPAYV2_TEST_V2_MCH` 已开启 `allow_refund=true`、`allow_user_refund=true`；配置模拟 V2 网关按序响应：第 1 次 `/api/pay/refund` 超时 → 随后 `/api/pay/refundquery` 返回退款不存在（`RefundNotFound`）→ 第 2 次 `/api/pay/refund` 返回受理中（`status=2`）→ 再次 `/api/pay/refundquery` 返回成功（`status=1`，含 `refund_no` 与有效 RSA 签名）。
- 测试步骤：
  1. `BUYER-A` 在「充值记录」对该笔 `EPAY_V2` 订单点击「申请退款」，填写原因 `EPAYV2_TEST_V2_自动退款闭环` 提交。
  2. `OPS-A` 在「订单管理 → 退款审核」打开抽屉点击「审核通过」。
  3. 跟踪模拟 V2 网关请求序列与后台 `refund_worker` 轮询，最终刷新运营端与买家端订单状态。
- 预期结果：
  1. `refund_worker` 首次超时后，先按同一 `out_refund_no` 调用 `/api/pay/refundquery`，仅确认 `RefundNotFound` 后才以**相同 `out_refund_no`** 再次调用 `/api/pay/refund`。
  2. 后续 `/api/pay/refundquery` 返回 `status=1`（并通过 RSA2 验签与金额核对）后，退款单自动终结为 `SUCCEEDED`（「已退款」），自动回填 `channel_refund_no`，全程无需转入 `MANUAL_CONFIRM` 或人工介入。
- 证据要求：保存模拟 V2 网关请求顺序日志（核对相同 `out_refund_no`）与运营端/买家端「已退款」截图。
- 清理要求：订单自然终态闭环。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-11 `EPAY_V2` 关单成功与 `/api/pay/close` 404 平滑降级及 30 分钟优惠码释放

- 优先级：P0
- 关联验收标准：`AC-009`
- 模块与页面入口：`/commerce/my-assets`（「积分充值 → 充值记录」，`recharge-dialog.vue`）、`/commerce/promo-codes`（「使用记录」）
- 依赖与执行方式：依赖 `EPAYV2_TEST_V2_MCH` 与 1 个 `allow_epay=true` 测试优惠码；手工
- 前置条件：`BUYER-A` 使用优惠码分别创建 2 笔 `EPAY_V2` 未支付订单：
  - 订单 X：模拟 V2 网关对 `/api/pay/close` 返回 `code=0`（支持关单）。
  - 订单 Y：模拟 V2 网关对 `/api/pay/close` 返回 HTTP `404`（不支持关单）。
- 测试步骤：
  1. 在「充值记录」对订单 X 点击「取消订单并释放优惠码」并确认，检查订单状态与优惠码预占释放结果。
  2. 对订单 Y 点击「取消订单并释放优惠码」（或等待超时 Worker 执行关单），检查系统日志是否报错卡死，并在满 30 分钟超时周期后（或在测试环境按超时窗口推进后）核对优惠码预占释放状态与释放原因。
- 预期结果：
  1. 订单 X 立即关闭（`CLOSED`）并释放优惠码预占。
  2. 订单 Y 遇 `/api/pay/close` 返回 HTTP `404` 时平滑降级为 `PaymentPending, nil`（不抛出 5xx 或卡死 Worker），并在满 30 分钟后自动释放优惠码预占（释放原因 `EPAY_TIMEOUT`），后续仍保留低频补查兜底。
- 证据要求：保存订单 X 立即关闭截图、订单 Y 404 降级无报错日志及 30 分钟释放记录截图。
- 清理要求：测试优惠活动在验收后结束归档。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-12 `EPAY`（V1）与 `EPAY_V2` 对账差异核验（消除 V1 退查虚警与 `MANUAL_CONFIRM` 滞留监测）

- 优先级：P0
- 关联验收标准：`AC-011`
- 模块与页面入口：`/commerce/reconciliation`（或支付对账差异面板，`payment-discrepancies.vue`）及定时对账任务日志
- 依赖与执行方式：依赖 `TC-03`（`EPAY` V1 已 `SUCCEEDED` 退款单）、`TC-10`（`EPAY_V2` 已 `SUCCEEDED` 退款单）；手工
- 前置条件：以 `OPS-RECONCILE` 登录；租户内存在已 `SUCCEEDED` 的 `EPAY` V1 退款单与 `EPAY_V2` 退款单，并可另备 1 笔停留超过 1 小时的 `MANUAL_CONFIRM` 测试退款单（验证滞留告警）。
- 测试步骤：
  1. 触发或等待周期性支付对账任务 `reconcile` 执行完毕。
  2. 检查对账任务日志、模拟 V1/V2 网关收到的接口调用，以及 `/commerce/reconciliation` 支付对账差异列表。
- 预期结果：
  1. 对 `EPAY` V1 商户，对账任务跳过 `reconcileRefundFacts` 的 `QueryRefund` 调用，**不再**因 V1 无退款查询接口而报错或写入虚假的 `REFUND_MISMATCH` 差异记录。
  2. 对 `EPAY_V2` 商户，对账任务正常执行逐笔 `QueryPayment` 与 `QueryRefund` 核对且核对一致无误报。
  3. 超过 1 小时未结案的 `MANUAL_CONFIRM` 退款单可被 `flagStalled` 纳入停滞监测并提示 `REFUND_STALLED` 供运营关注。
- 证据要求：保存对账任务无 V1 报错日志截图及差异列表截图。
- 清理要求：若存在滞留测试差异，处理或归档标记。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-13 充值优惠码 `allow_epay = false` 同时管控 `EPAY`（V1）与 `EPAY_V2`

- 优先级：P1
- 关联验收标准：`AC-012`
- 模块与页面入口：`/commerce/promo-codes`（`promo-campaign-dialog.vue`）、`/commerce/my-assets`（`recharge-dialog.vue`）
- 依赖与执行方式：依赖 `TC-02` 已将支付宝或微信绑定至 `EPAYV2_TEST_V2_MCH`；手工
- 前置条件：`OPS-PROMO` 登录创建并启用活动 `EPAYV2_TEST_NO_EPAY`（关闭「允许易支付渠道」`allow_epay=false`），生成 1 个有效测试优惠码；核对弹窗提示文案明确说明「同时管控易支付（V1）与易支付（V2）渠道」。
- 测试步骤：
  1. 使用 `BUYER-A` 打开 `/commerce/my-assets` → 「积分充值」，选中已绑定 `EPAYV2_TEST_V2_MCH` 的支付方式。
  2. 展开优惠码输入框，输入上述测试优惠码并点击「使用」，观察界面错误提示与 DevTools Network `POST /blade-commerce/me/recharge/promo/preview` 响应。
  3. 再尝试通过接口携带该优惠码直接调用 `POST /blade-commerce/me/recharge/checkout` 下单，核对服务端兜底拦截。
- 预期结果：
  1. 优惠活动编辑弹窗中「允许易支付渠道」说明准确覆盖 V1 与 V2。
  2. 试算接口与直接下单接口均被 `promo.EvaluatePricing`（经 `channel.IsEpay`）拦截，返回业务错误码 `48224`（`CommercePromoIneligible`），前端清晰提示不适用且禁止带码提交。
- 证据要求：保存活动开关提示截图、`48224` Network 响应与收银台拦截提示截图。
- 清理要求：测试结束后将活动 `EPAYV2_TEST_NO_EPAY` 置为结束。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-14 只读运营权限边界、中英双语切换、浅/深/自定义主题及三视口（1440px / 1024px / 375px）响应式验收

- 优先级：P1
- 关联验收标准：`AC-013`、`AC-014`（及 `Saber/AGENTS.md §6/§8` 工程规范）
- 模块与页面入口：`/commerce/settings`（「支付通道与服务商」「支付方式与路由」）、`/commerce/orders`（「退款审核」列表与抽屉）、`/commerce/my-assets`（充值弹窗）
- 依赖与执行方式：独立；手工
- 前置条件：准备 `OPS-READONLY`（无 `commerce:payment:refund` 权限）与 `OPS-A`；存在至少 1 笔 `MANUAL_CONFIRM` 测试工单与 1 个 `EPAY_V2` 商户。
- 测试步骤：
  1. 以 `OPS-READONLY` 登录进入 `/commerce/orders` → 「退款审核」，打开 `MANUAL_CONFIRM` 工单详情抽屉，检查区块 4 表单与底部按钮状态；再通过 API 客户端直接调用 `POST /blade-commerce/payment/refund/manual-resolve` 检验服务端权限拦截。
  2. 切回 `OPS-A` / `OPS-PAY-SETTINGS`，在顶栏切换语言为 English（`en`）及简体中文（`zh-cn`），核查 `EPAY_V2` 目录卡片、商户抽屉 RSA 表单/V1 风险提示、路由提示、`MANUAL_CONFIRM` 列表/抽屉/二次确认弹窗是否存在未翻译 Key、中文硬编码或占位符错乱。
  3. 依次在浅色模式、深色模式（`html.dark`）及自定义主色下，并分别在 `1440px`、`1024px`、`375px` 视口检查上述页面、抽屉（`DetailDrawer`）与二次确认弹窗（`AppDialog`）的排版、换行、对比度与按钮可达性。
- 预期结果：
  1. `OPS-READONLY` 仅可见只读权限提示，无法填写或提交人工核实结案，底部不显示「提交人工结案」按钮；直接调接口被网关与后端返回 `403`。
  2. 中英双语下所有标签、提示、占位符与按钮文案完整准确，无原始 i18n Key 暴露。
  3. 三主题与三视口下无页面整体横向溢出、无文字遮挡或低对比度块，主要筛选、表单填写、二次确认与关闭动作均可达，Console 零报错。
- 证据要求：保存 `OPS-READONLY` 抽屉截图、英文模式抽屉截图，以及深色模式 `375px` 视口下「人工核实结案」抽屉与二次确认弹窗截图。
- 清理要求：无写操作，测后切回默认主题与语言即可。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

---

## 5. 缺陷记录

| 缺陷编号 | 关联用例 | 严重级别 | 问题描述 | 状态 |
| --- | --- | --- | --- | --- |
| — | — | — | 暂未执行，待运行环境验收后登记 | — |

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

- **结论**：待执行
- **未完成项**：全部 14 项运行环境端到端手工测试用例（`TC-01` ~ `TC-14`）尚未在目标联调环境执行。
- **遗留风险**：
  - 本需求依赖 PostgreSQL 执行至 `000021_commerce_epay_v1_refund_and_v2.up.sql`、`services/commerce`、`services/gateway`（含 `policies.json` 与 `EPAY_V2` GET/POST 通知入口）及 `Saber` 同步按序发布；任一环节版本错配将导致 `EPAY_V2` 或 `ResolveManualRefund` 不可用。
  - 部分第三方二开易支付 V2 站点的非标扩展（如 `RSA2` 命名或私有金额字段）不在标准协议覆盖范围内，接入真实服务商前须使用 `TestPaymentMerchant` 四段只读诊断与小额试点验证。
  - 人工核实结案（`ResolveManualRefund`）一旦确认即不可撤销，运营操作前须严格依据二次确认弹窗核对易支付商户后台实际资金流水。
- **说明**：双仓工程自动化门禁已随开发工单全部通过——`go-blade`（`BE-01`~`BE-06`：`check-proto.ps1`、`check.ps1` 全仓 10 模块及三项契约门禁、真实 PostgreSQL 18 `schema`/`payment`/`gateway/handler` 6/6 包零 SKIP 集成回归）与 `Saber`（`FE-01`~`FE-04`：`type-check`、`style-audit`、`i18n-audit`、`test:i18n`、commerce/session/oidc 单元测试与 `pnpm run build`）；待联调环境部署完成后按本测试文档逐项手工执行并登记实际结果、证据与缺陷。

---

## 7. 验收标准覆盖矩阵

| 验收标准 | 对应功能需求 | 覆盖用例 | 覆盖状态 |
| --- | --- | --- | --- |
| `AC-001` | `REQ-001` `EPAY` V1 `act=refund` 返回 `code=1` 退款成功且不泄露 `key` | `TC-03` | 已覆盖（待执行） |
| `AC-002` | `REQ-001` `EPAY` V1 确定性未执行拒付返回 `RefundFailed`，超时/未知文案返回 `ErrUnknown` | `TC-04` | 已覆盖（待执行） |
| `AC-003` | `REQ-001` `EPAY` V1 `act=order` 识别 `status=2` / `TRADE_REFUND` 返回 `HasRefund=true` | `TC-05` | 已覆盖（待执行） |
| `AC-004` | `REQ-002` V1 出站防重发屏障（仅 1 次 `act=refund`）、转 `MANUAL_CONFIRM`、保占分与定向通知 | `TC-06` | 已覆盖（待执行） |
| `AC-005` | `REQ-002` `ResolveManualRefund` 确认成功、双运营并发冲突 `48232`、全员消红点与通知买家 | `TC-07` | 已覆盖（待执行） |
| `AC-006` | `REQ-002` `ResolveManualRefund` 确认失败，覆盖 `POINTS` 释分与 `CREDIT_PAUSE` 恢复入账 | `TC-08` | 已覆盖（待执行） |
| `AC-007` | `REQ-003` `EPAY_V2` 下单、GET/POST 通知与查单 RSA2 验签及篡改/错签/超 ±300s 拦截 | `TC-02`、`TC-09` | 已覆盖（待执行） |
| `AC-008` | `REQ-003` `EPAY_V2` 退款超时先查退（`RefundNotFound` 再同 `out_refund_no` 重试）并自动终结 | `TC-10` | 已覆盖（待执行） |
| `AC-009` | `REQ-003` `EPAY_V2` `ClosePayment` 遇 HTTP 404 平滑降级与 30 分钟优惠码释放 | `TC-11` | 已覆盖（待执行） |
| `AC-010` | `REQ-004` `EPAY` / `EPAY_V2` 新建默认双 `false`（`MERCHANT_DISABLED`）与显式开启退款放行 | `TC-01`、`TC-02` | 已覆盖（待执行） |
| `AC-011` | `REQ-005` `EPAY` V1 对账跳过 `QueryRefund` 消除虚警与 `EPAY_V2` 正常核对 | `TC-12` | 已覆盖（待执行） |
| `AC-012` | `REQ-005` 促销活动 `allow_epay=false` 同时拦截 `EPAY_V2` 并返回 `48224` | `TC-13` | 已覆盖（待执行） |
| `AC-013` | `REQ-006` `EPAY` 抽屉开关保存、行内 `enabled` 透传不重置及 `EPAY_V2` 创建/轮换/诊断 | `TC-01`、`TC-02`、`TC-14` | 已覆盖（待执行） |
| `AC-014` | `REQ-006` `MANUAL_CONFIRM` 筛选/角标/抽屉人工结案刷新、计数减少、红点消除与买家端脱敏 | `TC-06`、`TC-07`、`TC-08`、`TC-14` | 已覆盖（待执行） |

---

## 8. 变更记录

| 日期 | 版本 | 变更内容 | 修改人 |
| --- | --- | --- | --- |
| `2026-12-05` | `0.1` | 初稿：按 `REQ-2026-043` / `DESIGN-REQ-2026-043` 与前端实际实现建立 14 项端到端手工测试用例与 `AC-001`~`AC-014` 覆盖矩阵（对齐乐观锁冲突码 `48232` 与 Saber 双语现状） | Antigravity |
