# 服务商退款策略、买家充值退款审核与工作台定向通知（Phase 1）测试文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 测试编号 | `TEST-REQ-2026-042` |
| 关联需求 | [REQ-2026-042](../requirements/REQ-2026-042-commerce-refund-review-and-revocation.md) |
| 关联数据库设计 | [DB-REQ-2026-042](../database/DB-REQ-2026-042-commerce-refund-review-and-revocation.md) |
| 关联详细设计 | [DESIGN-REQ-2026-042](../design/DESIGN-REQ-2026-042-commerce-refund-review-and-revocation.md) |
| 需求索引 | [需求索引](../requirements-index.md) |
| 测试负责人 | 待指定 |
| 文档状态 | 待执行 |
| 测试日期 | 待执行 |
| 文档版本 | `0.2` |
| 创建日期 | `2026-12-05` |
| 最后更新日期 | `2026-12-05` |
| 前后端版本 / 提交 | 待执行（联调环境执行时登记实际 `go-blade` 与 `Saber` 提交号） |

---

## 2. 测试范围

- **测试目标**：验证 Phase 1 全部核心闭环在真实部署环境中的端到端正确性与安全性，包括：服务商实例级退款双开关默认关闭与启停透传、`EPAY` 与商户关闭退款拦截、买家端充值退款申请/撤销/通用脱敏进度与幂等保护、运营端「订单管理 → 退款审核」页签/角标/深链与一屏审核抽屉（积分缺口硬阻断、消费留痕展示、乐观锁并发冲突处理）、工作台顶栏消息铃铛/首页待办/订阅偏好/SSE 单播与多运营实时消红点，以及商品 `refundable` 前置告知与卡密/资料消费留痕采集。
- **范围内页面、接口与流程**：
  - **Saber 前端页面与组件**：
    - `/commerce/settings`（`payment-configuration.vue`、`payment-provider-hub.vue`、`payment-merchant-drawer.vue`）
    - `/commerce/catalog`（`product-editor-drawer.vue`）
    - `/commerce/shop` & `/commerce/my-orders`（`shop-product-card.vue`、`shop-redemption-modal.vue`、`orders-list.vue`、`order-detail-drawer.vue`）
    - `/commerce/my-assets`（`my-assets.vue`、`recharge-dialog.vue`）
    - `/commerce/orders`（`orders.vue`、`recharge-orders.vue`、`refund-review-list.vue`、`refund-review-drawer.vue`）
    - 主布局顶栏与工作台首页（`top-inbox.vue`、`user-actions.vue`、`notice-realtime/main.vue`、`wel/index.vue`）
  - **go-blade 后端与网关接口**：
    - `POST /blade-commerce/payment/merchant/submit`
    - `GET /blade-commerce/me/recharge/list`、`GET /blade-commerce/me/recharge/detail`
    - `POST /blade-commerce/me/recharge/refund`（含 `Idempotency-Key`）、`POST /blade-commerce/me/recharge/refund/cancel`
    - `GET /blade-commerce/payment/refund/review/list`、`GET /blade-commerce/payment/refund/review/detail`
    - `POST /blade-commerce/payment/refund/review/approve`、`POST /blade-commerce/payment/refund/review/reject`
    - `GET /blade-desk/inbox/list`、`GET /blade-desk/inbox/summary`、`POST /blade-desk/inbox/read`、`GET/POST /blade-desk/inbox/preferences`
    - `GET /blade-desk/notice/stream`（SSE `inbox.message`、`inbox.resolved`）
    - 商品保存/展示及交付查看/下载留痕端点（`GetMyDelivery`、`GetMyDownload`）
- **不测试内容**：
  - **Phase 2 独立兑换单退分与权益回收**（`AC-017` ~ `AC-020`：`commerce:order:revoke`、卡密作废 `status=4`、资料撤销 `status=2`、VPN 分形态无损回滚与审核抽屉联动退分）属于规划中 Phase 2 交付范围，本 Phase 1 测试不执行。
  - **邮件实际发信渠道**（首期仅提供 `email_enabled` 预留只读占位，不接入 SMTP 发信）。
  - **部门树 DataScope 自动分配**（自助注册用户 `DeptID=0` 组织树改造另立工单）。
  - 后端单元/PostgreSQL 集成测试与前端静态/构建门禁由工程脚本单独验收（见 `AC-021` 备注），本测试文档聚焦目标联调环境手工端到端验收。

---

## 3. 测试环境与数据准备

- **环境前提**：
  - 隔离测试租户（如 `000000`），部署最新 `go-blade`（`system`、`desk`、`commerce`、`gateway`）与 `Saber` 构建产物，Redis、MQ Broker 与 PostgreSQL 正常运行，SSE 代理缓冲已关闭（确保 `/blade-desk/notice/stream` 实时透传）。
  - **数据库迁移号说明**：与并行需求 `REQ-2026-041`（`000019_commerce_recharge_promo.up.sql`）合并后，Phase 1 实际落地迁移文件顺延为 `go-blade/deploy/sql/postgresql/migrations/000020_commerce_refund_review_and_inbox.up.sql`（依赖前置 `000019` 优惠码迁移）。执行前须核实目标库已应用至 `000020` 迁移。
- **测试账号代号与最低权限（严禁记录密码、Token、客户端密钥或数据源凭据）**：
  - `OPS-PAY-SETTINGS`：具备 `commerce:payment:settings:view`、`commerce:payment:settings:edit`（用于服务商开关配置）。
  - `OPS-A`（主力退款审核运营）：具备 `commerce:payment:recharge:view`、`commerce:payment:refund`、`commerce:order:view`、`commerce:asset:view`。
  - `OPS-B`（协同退款审核运营）：与 `OPS-A` 具备相同租户下的 `commerce:payment:recharge:view`、`commerce:payment:refund`（用于双运营并发审批与消红点验证）。
  - `OPS-READONLY`（只读运营）：具备 `commerce:payment:recharge:view`，**不具备** `commerce:payment:refund`（用于权限边界校验）。
  - `OPS-CATALOG`：具备 `commerce:catalog:view`、`commerce:catalog:edit`、`commerce:catalog:publish`、`commerce:inventory:import`（用于商品 `refundable` 配置）。
  - `BUYER-A`、`BUYER-B`：仅具备普通买家权限（`commerce:me:recharge`、`commerce:shop:view`、`commerce:shop:redeem`、`commerce:order:view`、`commerce:order:deliver`，无任何后台管理与退款审核权限）。
- **写操作数据前缀与高风险保护规则**：
  - 测试中新建的服务商名称、商品名称/编码、退款原因与审批备注统一使用前缀 **`RFREV_TEST_`** 标识。
  - **资金与高风险操作边界**：所有充值支付与退款渠道验证须在沙箱或测试商户环境中执行，严禁使用生产真实收款商户或对真实用户订单发起退款；测试产生的新建服务商/测试商品在验收结束后统一停用或下架归档，涉及资金流水与退款单的记录仅保留测试标记，严禁直接物理删除账本与支付事实表。

---

## 4. 测试用例

> 结果只能填写：`未执行`、`通过`、`失败`、`阻塞`或`不适用`。执行全部用例时须开启浏览器 DevTools（Console 与 Network 面板）同步核验前端行为、请求载荷与响应状态。

### TC-01 新建与存量服务商退款双开关默认关闭及全量状态矩阵展示

- 优先级：P0
- 关联验收标准：`AC-001`
- 模块与页面入口：`/commerce/settings`（「支付与充值 → 服务商与通道」，`payment-provider-hub.vue`、`payment-merchant-drawer.vue`）
- 依赖与执行方式：独立（共享后台商户配置，完成后复原）；手工
- 前置条件：使用 `OPS-PAY-SETTINGS` 登录；数据库已执行 `000020` 迁移。
- 测试步骤：
  1. 检查迁移前既有的非 `EPAY` 服务商卡片能力矩阵徽章及编辑抽屉中的「允许退款」「允许用户自助申请退款」开关状态。
  2. 点击「添加实例」选择 `WECHAT`（或 `ALIPAY` / `ALLINPAY`），填写名称 `RFREV_TEST_MCH_WX` 及必要标识，不手动拨动退款策略开关，点击「保存服务商配置」。
  3. 重新打开 `RFREV_TEST_MCH_WX` 编辑抽屉查看开关状态，并核对 Network 中 `POST /blade-commerce/payment/merchant/submit` 请求体与响应载荷。
- 预期结果：
  1. 存量服务商默认均为「已关闭退款」（`allow_refund=false`、`allow_user_refund=false`）。
  2. 新建保存请求显式携带 `allow_refund: false`、`allow_user_refund: false`，响应返回双 `false`，卡片能力徽章显示「已关闭退款」，Console 零报错。
- 证据要求：保存新建商户请求/响应 Network 截图与服务商卡片能力矩阵截图。
- 清理要求：测试结束停用并删除无交易测试商户 `RFREV_TEST_MCH_WX`（若有能力矩阵验收依赖，留待 `TC-03` 后清理）。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-02 `EPAY` 渠道及 `allow_refund=false` 联动禁用与 `recharge-orders.vue` 原因区分

- 优先级：P0
- 关联验收标准：`AC-002`
- 模块与页面入口：`/commerce/settings`（`payment-merchant-drawer.vue`）、`/commerce/orders`（「充值订单」页签，`recharge-orders.vue`）
- 依赖与执行方式：独立；手工
- 前置条件：存在 1 个 `EPAY` 商户（及一笔历史已付 `EPAY` 充值单）、1 个 `allow_refund=false` 的微信/支付宝商户（及一笔已付充值单）。
- 测试步骤：
  1. 使用 `OPS-PAY-SETTINGS` 打开 `EPAY` 商户编辑抽屉，检查「允许退款」「允许用户自助申请退款」开关交互状态与提示文案。
  2. 打开非 `EPAY` 商户抽屉：先确认 `allow_refund=false` 时「允许用户自助申请退款」是否禁用；开启 `allow_refund=true` 后再开启 `allow_user_refund=true`，然后关闭 `allow_refund`，观察 `allow_user_refund` 联动变化。
  3. 切换 `OPS-A` 进入 `/commerce/orders` → 「充值订单」页签，分别打开 `EPAY` 已付充值单和 `allow_refund=false` 商户已付充值单详情抽屉，查看底部「整笔原路退款」按钮状态及顶部/Tooltip 提示文案；另通过 API 工具直接向 `/blade-commerce/payment/merchant/submit` 对 `EPAY` 或 `allow_refund=false` 提交 `allow_user_refund=true` 验证服务端兜底拒绝。
- 预期结果：
  1. `EPAY` 商户抽屉两开关均强制禁用并显示「易支付（V1）通道不支持在线原路退款」提示；非 `EPAY` 商户关闭 `allow_refund` 时立即同步关闭并禁用 `allow_user_refund`。
  2. `recharge-orders.vue` 中：`EPAY` 订单按钮禁用并准确提示「易支付（V1）通道暂不支持在线自动原路退款」（`refund_block_reason=EPAY_UNSUPPORTED`）；商户关退款订单按钮禁用并准确提示「该收款服务商尚未开启允许退款开关…」（`refund_block_reason=MERCHANT_DISABLED`）。
  3. 非法接口请求被服务端返回业务参数错误拒绝，数据不发生变更。
- 证据要求：保存 `EPAY` 与 `MERCHANT_DISABLED` 两种禁用提示截图及接口拦截响应。
- 清理要求：无持久化破坏，保持原测试商户策略。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-03 服务商行内启停开关（`enabled`）无损透传退款双开关

- 优先级：P0
- 关联验收标准：`AC-003`
- 模块与页面入口：`/commerce/settings`（「支付与充值 → 服务商与通道」，`payment-configuration.vue`、`payment-provider-hub.vue`）
- 依赖与执行方式：依赖已有带凭据非 `EPAY` 商户；手工
- 前置条件：使用 `OPS-PAY-SETTINGS` 登录；存在已配置凭据且已开启 `allow_refund=true`、`allow_user_refund=true` 的微信/支付宝商户。
- 测试步骤：
  1. 在服务商卡片上确认能力矩阵徽章显示「支持运营与用户退款」。
  2. 在卡片右上角直接点击行内「启用/停用」切换开关，停用该商户，观察 Network `POST /blade-commerce/payment/merchant/submit` 请求载荷。
  3. 再次点击行内切换开关重新启用该商户，刷新页面并打开该商户编辑抽屉核对两项退款开关状态。
- 预期结果：
  1. 两次行内启停的 `submit` 请求体均显式透传 `allow_refund: true` 与 `allow_user_refund: true`，绝不因 `proto3` 布尔零值误覆盖为 `false`。
  2. 刷新页面与打开抽屉后，「允许退款」「允许用户自助申请退款」均保持开启状态，能力徽章仍为「支持运营与用户退款」。
- 证据要求：保存行内切换 `submit` 请求体截图与刷新后抽屉开关状态截图。
- 清理要求：确保该测试商户处于测试所需的启用状态。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-04 买家余额充足提交退款申请、实时占分与通用脱敏进度展示

- 优先级：P0
- 关联验收标准：`AC-004`
- 模块与页面入口：`/commerce/my-assets`（「积分充值」弹窗 → 「充值记录 / 订单详情」，`recharge-dialog.vue`）
- 依赖与执行方式：独立（需 1 笔余额充足的已付已入账充值单）；手工
- 前置条件：使用 `BUYER-A` 登录；`BUYER-A` 存在 1 笔 30 天内已付已入账（`CREDITED`）的充值单（金额/积分 `100`），所属服务商 `allow_refund=true && allow_user_refund=true`，账户可用积分 `>= 100`。
- 测试步骤：
  1. 打开 `/commerce/my-assets` → 点击「积分充值」→ 切换「充值记录」打开该笔充值订单详情。
  2. 检查「申请退款」按钮可见性与禁用状态；点击「申请退款」打开 `<app-dialog>` 弹窗，阅读中性提示文案后输入原因 `RFREV_TEST_余额充足申请退款`，点击「提交申请」（同时在 Network 检查 `Idempotency-Key` 头）。
  3. 提交成功后观察弹窗进度条、订单状态、顶栏/页面余额与 `my-assets.vue` 积分流水，并检查响应 JSON 字段。
- 预期结果：
  1. 申请弹窗展示中性提示（「提交后需运营审核；审核期间若余额充足或尚未入账将暂时冻结对应积分/暂停入账，撤销或未通过后自动恢复」）。
  2. 提交请求携带 `Idempotency-Key`，响应进入 `PENDING_REVIEW`（通用进度条高亮「运营审核中」）；`my-assets.vue` 自动刷新余额立即扣减 `100` 并新增一条 `REFUND_HOLD` 流水。
  3. Network 响应体与页面 UI 均**不暴露**商户号、通道名、内部凭据版本或积分缺口明细。
- 证据要求：保存进度轴截图、流水截图及 Network `/me/recharge/refund` 请求与脱敏响应截图。
- 清理要求：留待 `TC-08` 或 `TC-10` 闭环处理，或在结束后撤销/驳回释放占分。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-05 买家余额不足提交退款申请与断网/重复提交幂等保护

- 优先级：P0
- 关联验收标准：`AC-005`
- 模块与页面入口：`/commerce/my-assets`（`recharge-dialog.vue`）
- 依赖与执行方式：独立；手工
- 前置条件：使用 `BUYER-B` 登录；`BUYER-B` 充值 `200` 积分到账后已消费 `120` 积分（当前可用 `80 < 200`），商户支持用户退款。
- 测试步骤：
  1. 打开该笔 `200` 积分充值订单详情，点击「申请退款」，输入原因 `RFREV_TEST_余额不足申请退款`；使用浏览器 DevTools 模拟断网（Offline）点击提交一次，验证 `sessionStorage` 保留 `request_id` 与草稿提示。
  2. 恢复网络后不关闭弹窗再次确认/重提同一笔请求（验证 `Idempotency-Key` 幂等回放或成功入库），再检查买家积分余额与流水。
- 预期结果：
  1. 断网期间提示未确认不清理 `sessionStorage`，恢复后复用原 `request_id` 提交成功，不生成重复工单；若以同一 `request_id` 改填不同理由由服务端返回 `48211` 冲突。
  2. 余额不足依然成功创建 `PENDING_REVIEW` 工单（`hold_mode='NONE'`），买家积分账户可用余额保持 `80`（不出现负余额或负占分流水），页面仅显示通用进度「运营审核中」。
- 证据要求：保存 `sessionStorage` 键值截图、工单进度截图及余额不变截图。
- 清理要求：留待 `TC-09`（余额不足审批拦截）使用，之后驳回闭环。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-06 已付未入账（`PENDING`）超 60 秒申请暂停入账与买家主动撤销恢复

- 优先级：P0
- 关联验收标准：`AC-006`
- 模块与页面入口：`/commerce/my-assets`（`recharge-dialog.vue`）
- 依赖与执行方式：独立（需造 1 笔 `payment_state='PAID'` 且 `credit_state='PENDING'` 超 60 秒的测试订单）；手工
- 前置条件：使用 `BUYER-A` 登录；存在 1 笔 `paid_at` 距今已超过 60 秒且 `credit_state='PENDING'` 的订单（如暂停入账 Worker 或人工注入故障码）。
- 测试步骤：
  1. 打开该笔 `PENDING` 订单详情，点击「申请退款」提交原因 `RFREV_TEST_未入账超时申请`。
  2. 在后台数据库或 `/commerce/orders`（运营端）确认 `credit_state` 与 `hold_mode` 变化。
  3. 回到买家端详情页，在 `PENDING_REVIEW` 状态下点击「撤销申请」并确认弹窗；观察订单状态、进度轴与后续积分自动入账结果。
- 预期结果：
  1. 提交成功后订单进入 `PENDING_REVIEW`，服务端将充值单 `credit_state` 锁定为 `REFUND_HELD`、`hold_mode='CREDIT_PAUSE'`，入账 Worker 不再对其入账。
  2. 买家点击「撤销申请」确认后状态立即转为 `CANCELLED`（进度条显示「已撤销」），`credit_state` 立即恢复为 `PENDING` 并重新唤醒入账最终转为 `CREDITED`，同时对应运营待办红点被归档清除。
- 证据要求：保存申请后 `REFUND_HELD` 状态、撤销确认弹窗、撤销后 `CANCELLED` 进度及恢复入账截图。
- 清理要求：测试订单正常入账闭环，无孤儿锁定。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-07 买家不可退边界拦截（未满 60 秒 / 超 30 天 / 账户冻结 / 驳回次数上限）

- 优先级：P1
- 关联验收标准：`AC-007`
- 模块与页面入口：`/commerce/my-assets`（`recharge-dialog.vue`）
- 依赖与执行方式：独立；手工
- 前置条件：准备或构造以下 4 类已付充值测试单（归属 `BUYER-A` 或独立测试买家）：① `credit_state='PENDING'` 且 `paid_at < 60s` 无异常码；② `paid_at` 超过 30 天；③ 积分账户处于冻结状态（`status=2`）；④ 历史已有 1 笔 `REJECTED` 退款单。
- 测试步骤：
  1. 依次打开上述 4 笔充值订单记录与详情页，检查「申请退款」按钮状态及展示的禁用提示文案。
  2. 对任一禁用订单通过 HTTP 客户端直接调用 `POST /blade-commerce/me/recharge/refund` 尝试越权绕过提交。
- 预期结果：
  1. 前端均隐藏或禁用「申请退款」按钮，并准确展示对应脱敏中文提示（「积分正在到账中，请 1 分钟后刷新查看」「已超过 30 天可申请退款期限」「积分账户已冻结，请联系客服处理」「该订单退款申请被驳回次数已达上限」）。
  2. 直接调用接口被服务端以业务错误码（`48230` / `48231` / `48209` / `48205`）硬拒绝，数据库不产生退款记录。
- 证据要求：保存 4 种禁用提示前端截图及服务端拒绝响应截图。
- 清理要求：若临时冻结过测试账号，测后及时解冻恢复 `status=1`。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-08 运营一屏审核抽屉「审核通过」主流程与原路退款闭环

- 优先级：P0
- 关联验收标准：`AC-008`
- 模块与页面入口：`/commerce/orders`（「退款审核」页签，`orders.vue`、`refund-review-list.vue`、`refund-review-drawer.vue`）
- 依赖与执行方式：承接 `TC-04`（或独立新建余额充足 `PENDING_REVIEW` 工单）；手工
- 前置条件：使用 `OPS-A` 登录；存在余额充足（`hold_mode='POINTS'`）或 `hold_mode='CREDIT_PAUSE'` 的 `PENDING_REVIEW` 工单。
- 测试步骤：
  1. 进入 `/commerce/orders`，核对「退款审核」页签可见性及 `pending_count` 角标数量；切换筛选条件（工单状态、发起方、买家 ID、商户单号）并点击重置。
  2. 点击目标工单打开 `<detail-drawer size="lg">` 一屏审核抽屉，逐一核对区块 1（原充值与申请）、区块 2（买家积分账户状况）、区块 3（充值后消费明细）、区块 4（审核决策区）。
  3. 填写审批备注 `RFREV_TEST_同意原路退款`，点击「审核通过」并确认弹窗，观察 Network `POST /blade-commerce/payment/refund/review/approve` 请求与后续 Worker 执行状态变化。
- 预期结果：
  1. 页签默认筛选 `PENDING_REVIEW`，角标与列表实际待审数一致；重置按钮将筛选恢复为默认 `PENDING_REVIEW`。
  2. 审核抽屉一屏完整展示单号、金额、积分、渠道/服务商、申请原因、入账状态、账户状态/可用/需占/已占/缺口及消费明细。
  3. 审批通过后状态转为 `PENDING`，记录审批人、时间与备注，待审核角标实时 `-1`；后台 `refund_worker` 正常完成渠道退款并转为 `SUCCEEDED`（对账扫描不误报 `REFUND_STALLED`）。
- 证据要求：保存审核抽屉 4 区块全景截图、审批请求响应截图及最终 `SUCCEEDED` 状态截图。
- 清理要求：测试工单自然进入 `SUCCEEDED` 终态。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-09 余额不足与账户冻结时一屏抽屉「审核通过」硬禁用及消费留痕核验

- 优先级：P0
- 关联验收标准：`AC-009`
- 模块与页面入口：`/commerce/orders` → 「退款审核」（`refund-review-drawer.vue`）
- 依赖与执行方式：承接 `TC-05`（余额不足 `PENDING_REVIEW` 工单，且买家在充值后有消费订单）；手工
- 前置条件：使用 `OPS-A` 登录；目标 `PENDING_REVIEW` 工单 `hold_mode='NONE'`，买家可用积分 `<` 充值积分（且可再验证冻结买家账户场景）。
- 测试步骤：
  1. 打开该工单审核抽屉，检查区块 2 的 `账户状态`、`当前可用积分`、`本单需占积分`、`已预占积分`、`积分缺口` 及顶部/决策区红色告警条。
  2. 检查区块 3「充值后关联消费明细」表格，核对消费订单的商品/规格、交付类型、消耗积分、`refundable`（「不支持退换」/「支持退换」）标签及卡密查看/资料下载留痕标签。
  3. 检查底部「审核通过」按钮禁用状态与悬浮提示文案；另通过 API 工具直接发送 `POST /blade-commerce/payment/refund/review/approve` 验证服务端硬阻断（绝不转入 `NEEDS_REVIEW`）。
- 预期结果：
  1. 抽屉顶部与决策区明确提示差额（如「还差 120 积分…」）或账户冻结警示，「审核通过」按钮呈硬禁用态无法点击。
  2. 消费明细表格清晰列出 `create_time >= paid_at` 的兑换单，准确标注不可退规则及卡密查看时间/次数或资料下载次数/首次时间，且绝不展示任何卡密明文。
  3. 直接调用 `approve` 接口被服务端返回 `48208`（积分不足）或 `48209`（账户冻结）拒绝，工单保持 `PENDING_REVIEW`，**绝不**落入 `NEEDS_REVIEW`。
- 证据要求：保存缺口警示与消费明细表格截图、按钮禁用状态截图及接口硬拒绝响应截图。
- 清理要求：测试验证完成后可转入 `TC-10` 对该单执行驳回。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-10 运营必填原因「驳回申请」与积分释放 / 买家查看驳回理由

- 优先级：P0
- 关联验收标准：`AC-010`
- 模块与页面入口：`/commerce/orders` → 「退款审核」（`refund-review-drawer.vue`）、`/commerce/my-assets`（`recharge-dialog.vue`）
- 依赖与执行方式：独立（覆盖 `hold_mode='POINTS'` 与 `hold_mode='CREDIT_PAUSE'` 或 `NONE`）；手工
- 前置条件：使用 `OPS-A` 登录；存在 `hold_mode='POINTS'` 的 `PENDING_REVIEW` 工单（另测 `NONE` 亦可）。
- 测试步骤：
  1. 在审核抽屉点击「驳回申请」打开 `<app-dialog size="sm">` 驳回弹窗，不填理由（或仅填空格）直接点击「确认驳回」，验证必填校验。
  2. 输入驳回理由 `RFREV_TEST_积分已消费且卡密已查看，予以驳回`，点击「确认驳回」。
  3. 核对运营列表状态与待审角标变化；随后以对应买家身份打开 `/commerce/my-assets` → 「充值记录」查看该订单详情与积分余额。
- 预期结果：
  1. 空白理由被表单校验拦截，不发送请求。
  2. 提交成功后工单状态变为 `REJECTED`，`hold_mode='POINTS'` 的工单立即写 `REFUND_RELEASE` 流水释放原冻结积分（`CREDIT_PAUSE` 恢复为 `PENDING`）；待审核角标减 1。
  3. 买家端余额已恢复，工单进度条显示「审核未通过」并清晰展示驳回理由文本。
- 证据要求：保存必填拦截截图、驳回成功响应、释放流水及买家端驳回理由截图。
- 清理要求：工单已达 `REJECTED` 终态。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-11 双运营并发审批及与买家撤销撞车的乐观锁冲突处理

- 优先级：P0
- 关联验收标准：`AC-011`
- 模块与页面入口：`/commerce/orders` → 「退款审核」（`refund-review-drawer.vue`）
- 依赖与执行方式：独立（需双浏览器/双无痕会话并发）；手工
- 前置条件：`OPS-A` 与 `OPS-B` 同时登录同一租户，且存在一笔余额充足的 `PENDING_REVIEW` 工单（`revision=1`）。
- 测试步骤：
  1. `OPS-A` 与 `OPS-B` 同时打开同一笔 `PENDING_REVIEW` 工单的审核抽屉（均加载到 `revision=1`）。
  2. `OPS-A` 先点击「审核通过」（或「驳回申请」）并提交成功（后端 `revision` 升为 `2`）。
  3. `OPS-B` 不刷新页面，直接点击「审核通过」或「驳回申请」提交（请求携带旧 `revision=1`），观察 Network 响应码、页面提示及抽屉与列表自动刷新结果。
  4. 另准备一笔工单：运营打开抽屉后，买家先执行撤销（`CANCELLED`），运营再点击审批，验证同样冲突处理。
- 预期结果：
  1. 仅先提交的 `OPS-A`（或先撤销的买家）操作成功；后提交的 `OPS-B` 收到 `409 / 48232`（`CommerceRefundAlreadyHandled`）。
  2. `OPS-B` 界面弹出友好提示（「该退款单已被其他运营处理或买家已撤销，已自动刷新最新状态」），驳回弹窗自动关闭，抽屉与列表自动拉取并展示最新状态与处理结果（且决策按钮变为只读态），不会发生重复占分或重复打款。
- 证据要求：保存 `OPS-B` 收到 `48232` 的 Network 响应、冲突提示 Toast 及自动刷新后的只读抽屉截图。
- 清理要求：无残留锁冲突，工单处于正常状态。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-12 多运营工作台定向通知（离线必达、在线 SSE 单播）与普通买家严格隔离

- 优先级：P0
- 关联验收标准：`AC-012`
- 模块与页面入口：全局顶栏消息铃铛（`top-inbox.vue`）、`notice-realtime/main.vue`、工作台首页 `/wel/index`（`wel/index.vue`）
- 依赖与执行方式：独立（需 3 个会话：`OPS-A` 在线、`OPS-B` 离线、`BUYER-A` 在线）；手工
- 前置条件：`OPS-A` 与 `OPS-B` 均启用 `PAYMENT_REFUND_PENDING` 订阅；`OPS-A` 与 `BUYER-A` 保持浏览器在线并连接 `/blade-desk/notice/stream`；`OPS-B` 退出登录/离线。
- 测试步骤：
  1. `BUYER-A` 提交一笔新的充值退款申请 `RFREV_TEST_通知验证`。
  2. 观察 `OPS-A` 浏览器顶部铃铛未读红点、`ElNotification` 实时弹窗、SSE `inbox.message` 事件及 `/wel/index`「我的待办与消息」面板。
  3. 观察 `BUYER-A` 自身顶部铃铛与公共公告列表，确认不会收到运营待办通知。
  4. 让 `OPS-B` 重新登录上线，检查 `OPS-B` 顶部铃铛未读数与「待处理」消息抽屉及 `/wel/index`「我的待办与消息」。
- 预期结果：
  1. `OPS-A` 无需刷新页面，顶栏铃铛未读红点实时 `+1`，右下角弹出可点击跳转的 `ElNotification`，`/wel/index`「我的待办与消息」实时出现该笔待审通知（与公共公告严格隔离）。
  2. `BUYER-A`（及其他无 `commerce:payment:refund` 权限用户）全程收不到任何运营待办推送，收件箱与公共公告均无该工单信息。
  3. `OPS-B` 上线后立即看到未读红点与「待处理」列表中的离线补达通知。
- 证据要求：保存 `OPS-A` SSE 帧与实时弹窗截图、`OPS-B` 离线登录后待办截图及 `BUYER-A` 隔离截图。
- 清理要求：留待 `TC-13` 闭环消红点。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-13 多运营实时消红点归档（`inbox.resolved`）、买家结果通知与深链直达

- 优先级：P0
- 关联验收标准：`AC-013`
- 模块与页面入口：顶栏消息铃铛（`top-inbox.vue`）、工作台首页（`wel/index.vue`）、`/commerce/orders`（`orders.vue`）、`/commerce/my-assets`（`my-assets.vue`）
- 依赖与执行方式：承接 `TC-12`（`OPS-A`、`OPS-B`、`BUYER-A` 三端同时在线）；手工
- 前置条件：`OPS-A` 与 `OPS-B` 均存在针对同一笔退款单的未读 `OPEN` 待办通知，且双方浏览器均保持在线。
- 测试步骤：
  1. `OPS-A` 在 `/wel/index`「我的待办与消息」或顶栏铃铛抽屉点击该条待办，验证跳转 URL 是否为 `/commerce/orders?tab=refund-review&refund_id=...` 并自动切至「退款审核」页签及打开对应审核抽屉。
  2. `OPS-A` 在抽屉内完成「审核通过」或「驳回申请」；紧接着在**不刷新页面**的情况下观察 `OPS-B` 的顶栏铃铛红点、消息抽屉「待处理」与「全部通知」页签及 `/wel/index` 待办区。
  3. 在同一 `/commerce/orders` 页面内，当存在多条待审通知时，依次关闭抽屉后再次点击不同通知及同一通知，验证 `route.query` 重复深链打开抽屉的响应性。
  4. 观察 `BUYER-A` 顶栏消息铃铛收到的 `PAYMENT_REFUND_RESULT` 结果通知，点击后验证是否直达 `/commerce/my-assets?recharge_id=...` 并自动打开订单详情弹窗。
- 预期结果：
  1. `OPS-A` 点击待办直达 `/commerce/orders?tab=refund-review&refund_id=...` 并自动弹出对应审核抽屉；同页多次点击不同或关闭后的同条通知均能准确触发打开对应审核抽屉。
  2. `OPS-A` 审批闭环后，Gateway 通过 SSE 向 `OPS-B` 单播 `inbox.resolved`：`OPS-B` 无需刷新页面，顶栏未读红点实时 `-1`，该条目自动从「待处理」移出，并在「全部通知」中显示 `已处理` 及处理人（`OPS-A`）与处理结果。
  3. `BUYER-A` 收到审批结果个人通知，点击后直达 `/commerce/my-assets?recharge_id=...` 并自动定位展示该充值单详情与最终状态。
- 证据要求：保存 `OPS-B` SSE `inbox.resolved` 帧与红点自动减 1 截图、`全部通知` 处理人摘要截图及买家深链跳转截图。
- 清理要求：已处理通知留存归档即可。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-14 个人通知订阅偏好开关（静音拦截与恢复接收）

- 优先级：P1
- 关联验收标准：`AC-014`
- 模块与页面入口：顶栏消息铃铛抽屉 → 「订阅设置」（`top-inbox.vue`）
- 依赖与执行方式：独立；手工
- 前置条件：使用 `OPS-A` 登录（`OPS-B` 保持开启订阅作对照）。
- 测试步骤：
  1. `OPS-A` 打开顶栏消息铃铛抽屉，切换到「订阅设置」页签，查看 `PAYMENT_REFUND_PENDING` 订阅卡片，确认「邮件通知」展示为禁用/即将支持占位，关闭「站内消息通知（`inbox_enabled`）」开关并验证保存请求。
  2. 由 `BUYER-A` 新提交一笔退款申请，对比 `OPS-A` 与 `OPS-B` 的铃铛红点及 SSE 推送。
  3. `OPS-A` 手动进入 `/commerce/orders` → 「退款审核」页签查看该笔工单是否存在且可正常审核。
  4. `OPS-A` 重新在「订阅设置」打开 `inbox_enabled`，由买家再提交一笔申请，确认恢复实时弹窗与待办接收。
- 预期结果：
  1. 关闭 `inbox_enabled` 保存成功（`POST /blade-desk/inbox/preferences`），邮件开关处于只读预留占位态。
  2. 关闭期间新申请不再向 `OPS-A` 写入 `blade_desk_inbox` 或推送弹窗/红点，而 `OPS-B` 正常收到；`OPS-A` 在「订单管理 → 退款审核」仍可见并可正常审核该工单。
  3. 重新打开 `inbox_enabled` 后恢复正常接收新通知。
- 证据要求：保存订阅设置抽屉截图、`OPS-A` 静音对比 `OPS-B` 收到通知截图。
- 清理要求：测试完成后恢复 `OPS-A` 的 `inbox_enabled=true`，处理测试退款单。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-15 商品 `refundable` 默认不可退前置告知与成交快照隔离

- 优先级：P0
- 关联验收标准：`AC-015`
- 模块与页面入口：`/commerce/catalog`（`product-editor-drawer.vue`）、`/commerce/shop`（`shop-product-card.vue`、`shop-redemption-modal.vue`）、`/commerce/my-orders`（`orders-list.vue`、`order-detail-drawer.vue`）
- 依赖与执行方式：独立；手工
- 前置条件：`OPS-CATALOG` 具备商品目录编辑/上架权限；`BUYER-A` 积分充足。
- 测试步骤：
  1. 使用 `OPS-CATALOG` 在 `/commerce/catalog` 新建卡密测试商品 `RFREV_TEST_CARD_PROD`（不拨动「支持退换」开关，验证默认 `false`）并上架销售；同时核查存量商品默认 `refundable=false`。
  2. 切换 `BUYER-A` 进入 `/commerce/shop`，检查商品卡片、点击打开兑换弹窗的顶部标签、「兑换须知」及确认兑换区，确认均展示「不支持退换」提示并完成 1 笔兑换下单（订单 `O1`）。
  3. 切回 `OPS-CATALOG` 编辑 `RFREV_TEST_CARD_PROD` 将「支持退换」开关改为 `true` 并保存；再由 `BUYER-A` 下单第 2 笔（订单 `O2`）。
  4. `BUYER-A` 进入 `/commerce/my-orders`，分别检查 `O1` 与 `O2` 在列表与详情抽屉中的退换规则标签。
- 预期结果：
  1. 新建与存量商品默认 `refundable=false`；商城卡片、兑换弹窗须知/确认区均清晰展示「不支持退换」。
  2. 后续修改商品 `refundable=true` 后：历史订单 `O1` 订单项快照仍保留「不支持退换」不受篡改，新订单 `O2` 正确显示「支持退换（需审核）」。
- 证据要求：保存商品编辑默认开关、商城/确认弹窗「不支持退换」标签、`O1`/`O2` 订单快照对比截图。
- 清理要求：测试完成后将 `RFREV_TEST_CARD_PROD` 下架，不删除已有测试订单关联记录。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-16 卡密首次查看与资料下载留痕采集及双端一致展示

- 优先级：P0
- 关联验收标准：`AC-016`
- 模块与页面入口：`/commerce/my-orders`（`order-detail-drawer.vue`、`card-use-dialog`）、`/commerce/orders`（「兑换订单」&「退款审核」抽屉 `refund-review-drawer.vue`）
- 依赖与执行方式：独立（先充值再依次消费 1 笔卡密订单与 1 笔资料订单并申请充值退款）；手工
- 前置条件：`BUYER-A` 完成一笔充值后，分别兑换 1 笔卡密商品与 1 笔私有资料商品，且均尚未查看/下载；随后对充值单提交退款申请。
- 测试步骤：
  1. **初始未消费态**：`OPS-A` 打开该充值退款审核抽屉区块 3 与「兑换订单」详情抽屉，核对卡密留痕与资料留痕显示。
  2. **首次查看/下载**：`BUYER-A` 在 `/commerce/my-orders` 点击查看卡密明文 1 次（记录时间 `T1`），随后间隔 5 秒再点击查看卡密 1 次；再点击「下载资料」2 次（记录首次下载时间 `T2`）。
  3. **留痕核验**：`OPS-A` 刷新并重新打开「退款审核」抽屉区块 3 及「兑换订单」详情抽屉，核对卡密首次查看时间、查看份数与资料累计下载次数、首次下载时间。
- 预期结果：
  1. 消费前展示「卡密未查看」「资料未下载」。
  2. `BUYER-A` 首次查看卡密后，`first_viewed_at` 准确记录为 `T1` 且第 2 次重复查看不覆盖 `T1`；资料每成功签发下载 1 次 `download_count` 递增 1（最终为 `2` 次），`first_downloaded_at` 保持首次时间 `T2`。
  3. 「退款审核」抽屉消费明细表与「兑换订单」详情抽屉一致展示上述留痕与危险警示标签，且运营侧严禁读取或展示卡密明文。
- 证据要求：保存消费前后审核抽屉对比截图及重复查看/下载后时间戳保持首次值截图。
- 清理要求：驳回或撤销测试退款单，测试商品下架。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-17 只读运营权限边界、浅/深主题及三视口（1440px / 1024px / 375px）响应式校验

- 优先级：P1
- 关联验收标准：`AC-008`、`AC-009`、`AC-012`（及工程样式与可访问性规范）
- 模块与页面入口：`/commerce/orders`（「退款审核」与「充值订单」）、顶栏铃铛抽屉、工作台首页 `/wel/index`、`/commerce/my-assets`
- 依赖与执行方式：独立；手工
- 前置条件：准备 `OPS-READONLY`（仅 `commerce:payment:recharge:view`，无 `commerce:payment:refund`）；浏览器支持切换浅色/深色主题及自定义主色，并模拟 `1440px`、`1024px`、`375px` 视口。
- 测试步骤：
  1. 使用 `OPS-READONLY` 登录进入 `/commerce/orders` → 「退款审核」，打开任意 `PENDING_REVIEW` 审核抽屉，检查区块 4 决策区与底部操作栏是否禁止审批/驳回。
  2. 切回 `OPS-A` 与 `BUYER-A`，分别在浅色模式、深色模式（`html.dark`）及自定义主色下检查：退款审核列表与 `<detail-drawer size="lg">` 抽屉、`<app-dialog size="sm">` 驳回弹窗、顶栏消息铃铛抽屉、`/wel/index` 待办卡片与买家端退款进度弹窗。
  3. 依次在 `1440px`、`1024px`、`375px` 宽度下检查表格横向滚动、搜索面板折叠、抽屉自适应全宽与按钮可达性及 Console 报错情况。
- 预期结果：
  1. `OPS-READONLY` 可查看队列与审核抽屉详情，区块 4 显示只读权限提示，底部不展示「审核通过」「驳回申请」动作按钮；若越权调接口由服务端返回 `403`。
  2. 浅色、深色及自定义主色下文字对比度、表格斑马纹、状态标签、告警条与分割线均渲染清晰，无刺眼白块或颜色失真。
  3. `1440px` / `1024px` / `375px` 视口下无页面整体横向溢出，主要筛选、查看、审批、驳回、弹窗与抽屉关闭操作均可达，Console 零报错。
- 证据要求：保存 `OPS-READONLY` 只读抽屉截图，以及深色模式 `375px` 手机视口下审核抽屉与消息抽屉截图。
- 清理要求：无写操作。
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
| 用例总数 | 17 |
| 通过 | 0 |
| 失败 | 0 |
| 阻塞 | 0 |
| 不适用 | 0 |
| 未执行 | 17 |

### 测试结论

- **结论**：待执行
- **未完成项**：全部 17 项运行环境端到端手工验收用例（`TC-01` ~ `TC-17`）尚未在联调环境执行；Phase 2（`AC-017` ~ `AC-020`）尚未进入实施阶段。
- **遗留风险**：
  - 本需求依赖 `System`、`Desk`、`Commerce`、`Gateway`（含 `policies.json` 与 `000020` SQL 迁移）及 `Saber` 同步部署升级；若网关 SSE 代理未关闭响应缓冲或迁移未同步执行，将影响实时弹窗与消红点效果。
  - 目标联调环境中第三方真实支付/退款渠道（支付宝/微信/通联）沙箱或测试账号连通性需在环境就绪后实测确认。
- **说明**：前端与后端代码开发及本地工程静态/单测/构建门禁已就绪，待部署至联调环境后按本测试文档逐项执行并登记实际结果、截图证据与缺陷。

---

## 7. 验收标准覆盖矩阵

| 验收标准 | 对应功能需求 | 覆盖用例 | 覆盖状态 |
| --- | --- | --- | --- |
| `AC-001` | `REQ-001` 新建/存量服务商退款双开关默认关闭 | `TC-01` | 已覆盖（待执行） |
| `AC-002` | `REQ-001` `EPAY` 或 `allow_refund=false` 禁止开启用户退款及管理端禁用原因区分 | `TC-02` | 已覆盖（待执行） |
| `AC-003` | `REQ-001` 行内启停 `enabled` 完整保留退款双开关 | `TC-03` | 已覆盖（待执行） |
| `AC-004` | `REQ-002` 买家余额充足提交进 `PENDING_REVIEW`、立即 `REFUND_HOLD` 与脱敏进度 | `TC-04` | 已覆盖（待执行） |
| `AC-005` | `REQ-002` 买家余额不足提交进 `PENDING_REVIEW`（不负占分）与幂等防重 | `TC-05` | 已覆盖（待执行） |
| `AC-006` | `REQ-002` 未入账超 60 秒锁定 `REFUND_HELD` 与撤销恢复 `PENDING` 入账 | `TC-06` | 已覆盖（待执行） |
| `AC-007` | `REQ-002` 超 30 天 / 账户冻结 / 驳回达上限 / 未满 60 秒拦截 | `TC-07` | 已覆盖（待执行） |
| `AC-008` | `REQ-003` 运营一屏抽屉审核通过、Worker 原路退款闭环与只读权限边界 | `TC-08`、`TC-17` | 已覆盖（待执行） |
| `AC-009` | `REQ-003` 余额不足/冻结硬禁用「审核通过」、缺口警示与消费明细展示 | `TC-09`、`TC-17` | 已覆盖（待执行） |
| `AC-010` | `REQ-003` 必填原因驳回、释放占分/恢复入账与买家展示驳回理由 | `TC-10` | 已覆盖（待执行） |
| `AC-011` | `REQ-003` 双运营并发审批 / 与买家撤销撞车乐观锁冲突与自动刷新 | `TC-11` | 已覆盖（待执行） |
| `AC-012` | `REQ-004` 多运营离线必达、在线 SSE 单播推送与普通买家严格隔离 | `TC-12`、`TC-17` | 已覆盖（待执行） |
| `AC-013` | `REQ-004` 单人闭环多运营实时消红点（`inbox.resolved`）、买家结果通知与深链跳转 | `TC-13` | 已覆盖（待执行） |
| `AC-014` | `REQ-004` 个人订阅开关静音与恢复接收 | `TC-14` | 已覆盖（待执行） |
| `AC-015` | `REQ-005` 商品默认 `refundable=false` 前置告知与订单项成交快照隔离 | `TC-15` | 已覆盖（待执行） |
| `AC-016` | `REQ-005` 卡密首次查看时间与资料下载次数/首次时间采集与双端展示 | `TC-16` | 已覆盖（待执行） |
| `AC-017` ~ `AC-020` | `REQ-006`、`REQ-007`（Phase 2 独立兑换单退分与 VPN 回滚） | — | 规划中（Phase 2 独立测试建档，不在 Phase 1 范围） |
| `AC-021` | 工程全量静态检查、单测、PG 集成测试与前端构建门禁 | 工程自动化门禁 | 另行随开发工单与发布门禁验证 |

---

## 8. 变更记录

| 日期 | 版本 | 变更内容 | 修改人 |
| --- | --- | --- | --- |
| `2026-12-05` | `0.1` | 初稿：建立 Phase 1 测试文档，覆盖 `AC-001` ~ `AC-016` 全部 17 项手工测试用例、覆盖矩阵及迁移号 `000019` 说明 | Antigravity |
| `2026-12-05` | `0.2` | 合并 `REQ-2026-041` 后顺延 Phase 1 迁移号为 `000020` 及退款业务错误码为 `48228`–`48232` | Antigravity |
