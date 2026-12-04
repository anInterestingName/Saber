# 服务商退款策略、买家充值退款审核与工作台定向通知需求文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 需求名称 | 服务商退款策略、买家充值退款审核与工作台定向通知（含二期兑换单退分回收规划） |
| 需求编号 | `REQ-2026-042` |
| 文档版本 | `0.1` |
| 所属模块 | Commerce、Desk、System、VPN、Gateway、Saber |
| 目标版本/迭代 | Phase 1：充值退款审核闭环与工作台精准通知（本轮详设）；Phase 2：独立兑换单退分与权益回收（本轮规划工单） |
| 文档状态 | 待评审 |
| 产品负责人 | 待指定 |
| 技术负责人 | Antigravity |
| 创建日期 | `2026-12-05` |
| 最后更新日期 | `2026-12-05` |
| 关联事项 | [需求索引](../requirements-index.md) · [Phase 1 数据库设计](../database/DB-REQ-2026-042-commerce-refund-review-and-revocation.md) · [Phase 1 详细设计](../design/DESIGN-REQ-2026-042-commerce-refund-review-and-revocation.md) · [两期工单总计划](../../../go-blade/.scratch/commerce-refund-review/plan.md) · [两期工程规格](../../../go-blade/.scratch/commerce-refund-review/spec.md) |

---

## 2. 摘要与目标

### 2.1 摘要

当前支付服务商缺乏实例级退款权限开关、买家端无充值退款申请入口、运营端缺乏待审队列与定向通知协同，且虚拟商品缺少结构化的“不可退”前置告知与消费留痕。本需求将能力拆分为两期：Phase 1 建立「服务商双开关默认全关 → 买家提交申请（含已支付未入账与余额不足场景） → 工作台离线必达精准定向通知（单人闭环全员消红点） → 运营一屏审视余额/消费留痕后审批 → 原路退款」完整闭环，并前置落地商品 `refundable` 标识与卡密/资料消费留痕；Phase 2 规划独立的「兑换订单退分与权益回收」能力，支持卡密永久作废、资料撤销、VPN 分形态无损回滚与高危兜底审计，并与充值退款审核抽屉联动。

### 2.2 需求目标

1. **服务商出款可控**：将「渠道技术能力」与「商户实例业务授权」解耦，新增 `allow_refund` 与 `allow_user_refund`（新建及存量全部默认关闭），运营按签约商户显式授权后方可启用。
2. **买家端完整闭环与安全审核**：买家可对符合条件且处于窗口期内的充值单发起与撤销退款申请，并查看通用工单进度；**无论买家积分余额是否充足，均由运营人工审核，不存在自动打款退款**。
3. **多运营协同精准触达**：依托工作台个人定向收件箱与现有 SSE 长连接实现离线必达、按权限精准推送，并在任一运营审批或买家撤销后全员实时消红点，配合并发防重锁杜绝重复处理。
4. **消费规则前置与决策依据透明**：在商品创建、商城购买、订单详情阶段显式告知「是否支持退换」（默认不支持）；采集卡密首次查看时间与资料下载次数并在审核抽屉一屏呈现。
5. **二期退分与退款解耦演进**：在 Phase 2 独立交付兑换单退分回收闭环（卡密永久作废不回流库存、资料撤销、VPN 无损回滚），既可单独给买家退分，也可在充值退款审核抽屉一键联动。

### 2.3 非目标

- **不实现无审核自动直退**：买家提交退款申请后绝不跳过运营审批直接调用渠道退款。
- **不实现部分金额退款**：充值原路退款延续 `000012` 整笔原路退契约（按支付单实付 `amount_fen` 与整笔积分 `points` 处置）。
- **首期不发送实际邮件**：工作台订阅偏好模型预留 `email_enabled` 扩展字段，但首期仅开通工作台站内收件箱 + SSE 定向推送，不接入 SMTP/邮件实际发信。
- **不包含组织部门树重构与注册默认部门分配**：自助注册用户默认部门体系（管理员 → 运营 → 特殊用户 ↔ 普通用户）另立独立工单推进；Phase 1 通知按租户内持有 `commerce:payment:refund` 权限的活跃订阅运营精准送达，契约预留部门与用户范围扩展位。
- **Phase 2 不开放买家自助退卡密/退 VPN 申请**：兑换单退分与权益回收仅由具备高敏权限的运营后台发起。
- **本阶段不执行代码修改与测试文档归档**：本次交付冻结于需求文档、Phase 1 数据库/详细设计及两期工单规划，暂不修改业务源码、SQL 迁移或 Proto 文件。

---

## 3. 用户故事与范围

### 3.1 用户故事

| 故事编号 | 优先级 | 用户故事 | 典型场景 | 依赖 |
| --- | --- | --- | --- | --- |
| `US-001` | Must | 作为支付配置运营，我希望每个收款服务商可独立配置「是否允许退款」和「是否允许用户退款」（默认全关），以便先完成安全核验后再放开出款能力。 | 接入新微信/支付宝/通联服务商时保持退款关闭；仅对开放售后的服务商开启退款开关。 | 无 |
| `US-002` | Must | 作为买家，我希望在充值已支付超过 30 天内对支持用户退款的渠道发起退款申请、查看通用工单进度并在待审期间主动撤销，以便明确掌控售后状态。 | 买家在「我的积分 → 充值记录」打开已支付订单详情，提交退款申请并查看「运营审核中」进度。 | `US-001` |
| `US-003` | Must | 作为买家，我希望当系统原因导致付款后迟迟未入账（超过 60 秒或出现入账异常）时也能发起退款申请，以便保障资金安全。 | 账户异常或系统故障导致 `credit_state=PENDING` 超 60 秒，买家发起退款并暂停入账等待审核。 | `US-002` |
| `US-004` | Must | 作为退款审核运营，我希望在有新退款申请时即使离线也能在上线后收到工作台待办通知、在线时收到实时弹窗，且同组其他运营审批后我的红点自动消失，以便避免遗漏或重复处理。 | 运营 A 在顶栏消息铃铛点击通知跳转「退款审核」并完成审批后，运营 B 的红点与待办自动归档消隐。 | `US-002` |
| `US-005` | Must | 作为退款审核运营，我希望在「订单管理 → 退款审核」一屏看到买家积分余额/差额以及充值后的消费订单明细和查看/下载留痕，以便一次决策是否通过或驳回。 | 买家充 1000 积分后消耗 300 积分兑换卡密并已查看明文，运营看到差额与查看时间后予以驳回。 | `US-003`, `US-004` |
| `US-006` | Must | 作为买家，我希望在浏览商品和确认兑换前就明确看到商品是否支持退换（默认不可退），以便理性下单减少纠纷。 | 买家在商城卡片、兑换弹窗与「我的订单」看到「不支持退换」标签提示。 | 无 |
| `US-007` | Should | 作为工作台用户（运营或买家），我希望在顶栏消息中心管理自己的通知订阅偏好并查看全部个人通知记录，以便按需静音或回溯结果。 | 运营在通知抽屉关闭新退款提醒，或买家在通知抽屉查看审批通过/驳回通知直达订单。 | `US-004` |
| `US-008` | Could | 作为高敏售后运营（Phase 2），我希望在「兑换订单」独立发起退分与权益回收（无需联动现金退款），以便处理用户兑错套餐但保留积分继续消费的场景。 | 运营在「兑换订单」找到可退服务订单，发起撤回并退回积分。 | `US-006` |
| `US-009` | Could | 作为高敏售后运营（Phase 2），我希望卡密作废永久不可再售、资料撤销禁止再下载、VPN 按预约/新开通/直接续期无损回滚，以便安全回收已交付权益。 | 运营回滚直接续期 VPN 订单，恢复原到期时间并扣回追加流量后再退积分。 | `US-008` |
| `US-010` | Could | 作为高敏售后运营（Phase 2），我希望在充值退款审核抽屉直接对消费过的订单一键触发「退分回收」并实时释放积分缺口，以便完成特例兜底与充值退款联动。 | 运营在审核抽屉确认高危风险并填写特例原因强制撤回兑换单，随后立即通过充值退款。 | `US-005`, `US-008`, `US-009` |

### 3.2 范围内

- **Phase 1（本轮已完成数据库与详细设计，待评审后按工单实施）**：
  1. 服务商退款双开关（`allow_refund`、`allow_user_refund`），全渠道默认 `false`，`EPAY` 强制禁用，兼容在途退款任务。
  2. 买家充值退款申请、撤销、通用工单进度（含 30 天窗口、驳回最多重提 1 次、冻结账户禁止申请、已支付未入账 60 秒宽限暂停入账 `REFUND_HELD`、余额充足即原子 `REFUND_HOLD`、余额不足留审）。
  3. 运营「订单管理 → 退款审核」一级页签与一屏审核抽屉（汇总充值快照、积分余额与缺口、充值后消费订单与卡密/资料留痕；余额不足硬阻止通过；行锁+版本防并发重复审批；同步修正对账 `flagStalled` 排除审核态）。
  4. `Desk` 个人定向收件箱、订阅偏好、顶栏消息铃铛与工作台首页「我的待办/消息」，通过 `System` 按权限解析接收人、复用现有 SSE 长连接单播精准送达、单人闭环后全员自动消红点归档（`inbox.resolved`），并向买家推送审批结果。
  5. 商品管理 `refundable` 字段（全品类新建/存量默认 `false`）、成交快照至订单项、买家端「不支持退换」前置展示、卡密 `first_viewed_at` 与资料下载次数/首次下载时间采集。
- **Phase 2（本轮规划工单，独立迭代实施）**：
  1. 独立的兑换订单退分与权益回收闭环（新权限 `commerce:order:revoke`）。
  2. `CARD` 永久作废（`status=4`，永不回流库存）、`FILE` 权益撤销（`status=2`）、`SERVICE(VPN)` 扩展履约契约实现分形态无损回滚与实时用量查看。
  3. 不可退商品或已消费权益高危兜底二次确认与 `policy_override` 审计记录，以及在充值退款审核抽屉内一键联动调用退分回收。

### 3.3 范围外

| 事项 | 原因 | 后续安排 |
| --- | --- | --- |
| 邮件实际发送渠道落地 | 首期聚焦工作台站内消息与 SSE 精准触达，数据库预留 `email_enabled` 开关 | 后续邮件通知独立迭代 |
| 用户默认部门与组织树 DataScope 体系 | 涉及认证注册、部门初始化及角色范围联动，需跨服务独立评审 | 另立部门机制专项需求 |
| 部分金额原路退款 | 需重构支付单、账本与三方对账分片模型 | 暂不规划，视业务需要另行立项 |
| 买家端自助申请兑换单退分 | 卡密/资料等虚拟商品默认不可退，开放易引发套利纠纷 | Phase 2 仅限运营后台发起 |

### 3.4 两期工单规划索引

详细工单定义见 [两期工单总计划](../../../go-blade/.scratch/commerce-refund-review/plan.md) 与 [两期工程规格](../../../go-blade/.scratch/commerce-refund-review/spec.md)：
- **Phase 1（11 个工单）**：后端 `P1-BE-01` ~ `P1-BE-06`（迁移与契约、商户开关与商品留痕、退款审核状态机与一屏上下文、System 接收人解析、Desk 定向收件箱与消红点、Gateway/SSE/OpenAPI 回归）；前端 `P1-FE-01` ~ `P1-FE-05`（API/Store/词条、服务商开关与不可退前端展示、买家退款工单流、顶栏铃铛与工作台消息、运营审核页签与抽屉）。
- **Phase 2（8 个工单）**：后端 `P2-BE-01` ~ `P2-BE-05`（二期迁移与履约撤回契约、卡密作废与资料撤销、VPN 分形态无损回滚与用量查询、兑换单撤回编排与退分、Gateway/OpenAPI 回归）；前端 `P2-FE-01` ~ `P2-FE-03`（API/词条、兑换订单独立退分与高危二次确认弹窗、退款审核抽屉一键联动与收口验证）。

---

## 4. 业务流程

### 4.1 充值退款申请与运营审核主流程（Phase 1）

- 前置条件：买家已登录且所属充值单 `payment_state = 'PAID'`；该笔支付单原绑定服务商当前 `allow_refund = true && allow_user_refund = true`；距离支付完成未超过 30 天；无进行中的退款单且历史被驳回次数小于 1 次；账户未冻结。
- 触发入口：买家在「我的积分 → 充值记录」或订单详情点击「申请退款」；运营在顶栏消息铃铛或「订单管理 → 退款审核」打开待审工单。
- 最终结果：审批通过后，在途积分占用或暂停入账锁定生效并由后台退款 Worker 发起原路退款；审批驳回或买家撤销后，占用积分或暂停入账立即恢复原状，并向买家及全部运营同步通知状态。

~~~mermaid
flowchart TD
    A([买家打开已支付充值订单]) --> B{商户允许用户退款且在30天内<br/>且驳回次数小于1且账户未冻结?}
    B -- 否 --> B1[隐藏/禁用申请按钮并提示通用原因]
    B -- 是 --> C{订单入账状态?}
    C -- "PENDING 且未满60秒且无异常码" --> C1[提示积分到账中请稍候]
    C -- "PENDING 超60秒或有异常码" --> D1["提交申请: 暂停入账(REFUND_HELD), 进入 PENDING_REVIEW"]
    C -- "CREDITED 且余额 >= 本单积分" --> D2["提交申请: 原子占分(REFUND_HOLD), 进入 PENDING_REVIEW"]
    C -- "CREDITED 且余额 < 本单积分" --> D3["提交申请: 不占分(NONE), 进入 PENDING_REVIEW"]
    D1 --> E[发送定向待办通知给租户订阅运营]
    D2 --> E
    D3 --> E
    E --> F{审前动作?}
    F -- 买家主动撤销 --> G1["状态置 CANCELLED; 解冻积分或恢复入账 PENDING"]
    G1 --> H1[归档全员运营红点与待办]
    F -- 运营驳回 --> G2["写驳回理由置 REJECTED; 解冻积分或恢复入账 PENDING"]
    G2 --> H2[归档全员运营红点 并单播通知买家未通过]
    F -- 运营点击通过 --> I{"商户仍 allow_refund=true?"}
    I -- 否 --> I1[提示服务商退款已关闭并阻止通过]
    I -- 是 --> J{"已暂停入账 或 已占分 或 当前余额 >= 本单积分?"}
    J -- 否 --> J1[硬阻止通过: 提示积分不足差额]
    J -- 是 --> K["若未占分则原子占分(REFUND_HOLD); 状态转 PENDING 入队原路退"]
    K --> H3[归档全员运营红点 并单播通知买家审核通过]
    K --> L["后台 refund_worker 执行渠道退款 -> SUCCEEDED / FAILED(释放占分或恢复入账)"]
~~~

### 4.2 多运营工作台定向通知与消红点流程（Phase 1）

~~~mermaid
sequenceDiagram
    actor Buyer as 买家
    participant GW as Gateway(HTTP/SSE)
    participant COM as Commerce服务
    participant SYS as System服务
    participant DESK as Desk服务
    actor OpsA as 运营A(在线)
    actor OpsB as 运营B(在线/离线)

    Buyer->>GW: POST /blade-commerce/me/recharge/refund
    GW->>COM: ApplyMyRefund
    COM->>COM: 事务写 PENDING_REVIEW (+预占/暂停入账)
    COM-->>GW: 返回通用工单进度「运营审核中」
    COM->>SYS: ResolveNotificationRecipients(tenant, commerce:payment:refund)
    SYS-->>COM: 返回活跃运营ID集合 [OpsA, OpsB]
    COM->>DESK: SendTargetedNotification(收件箱落库 + Outbox事件)
    DESK-->>GW: MQ广播 blade.desk.inbox.pushed
    GW->>OpsA: SSE SendToUser("inbox.message") 顶栏铃铛+1并弹窗
    GW->>OpsB: 若在线推送SSE; 若离线保留在blade_desk_inbox未读

    OpsA->>GW: 点击通知直达审核抽屉并点击「审核通过/驳回」
    GW->>COM: ApproveRefundReview / RejectRefundReview (带revision)
    COM->>COM: 行锁 + WHERE state='PENDING_REVIEW' AND revision=? 原子落库
    COM->>DESK: ResolveInboxByBiz(PAYMENT_REFUND, refundId, OpsA, result)
    DESK->>DESK: 批量更新 [OpsA, OpsB] 该工单通知为 HANDLED 并清零未读
    DESK-->>GW: MQ广播 blade.desk.inbox.resolved
    GW->>OpsA: SSE SendToUser("inbox.resolved") 红点实时减1
    GW->>OpsB: SSE SendToUser("inbox.resolved") 红点实时减1且待办移出待处理
    COM->>DESK: SendTargetedNotification(Buyer, 审批结果)
    DESK-->>GW: MQ广播 blade.desk.inbox.pushed
    GW->>Buyer: SSE SendToUser("inbox.message") 推送审核结果
~~~

### 4.3 Phase 2 独立兑换单退分与权益回收主流程（规划态）

~~~mermaid
flowchart TD
    A([运营打开兑换订单或审核抽屉消费单]) --> B{"拥有 commerce:order:revoke<br/>且订单尚未撤回?"}
    B -- 否 --> B1[不展示入口或提示不可重复撤回]
    B -- 是 --> C{"是否命中高危条件?<br/>(不可退/卡密已查看/资料已下载/VPN已用流量)"}
    C -- 否 --> D[展示常规撤回确认弹窗 填写原因]
    C -- 是 --> D2[展示红色风险事实 + 强制勾选不可逆确认 + 必填特例原因]
    D --> E{订单交付类型?}
    D2 --> E
    E -- "CARD (卡密)" --> F1["同事务: 卡密置 status=4(已作废永不再售) + 写撤回审计 + 账本 REVERSAL 退分"]
    E -- "FILE (资料)" --> F2["同事务: 权益置 status=2(已撤销禁下载) + 写撤回审计 + 账本 REVERSAL 退分"]
    E -- "SERVICE (VPN)" --> F3["创建撤回任务 REVOKING -> 调用 Fulfillment.RevokeFulfillment"]
    F3 --> F4{VPN按形态回滚结果?}
    F4 -- "预约未生效" --> G1[直接取消预约周期]
    F4 -- "首次开通" --> G2[截止当前周期并在Marzban停用/释放槽位]
    F4 -- "直接续期" --> G3[到期时间回退至 previous_expires_at 并扣回追加流量]
    G1 --> H["确认 REVOKED 终态 -> Commerce 事务 REVERSAL 退回积分"]
    G2 --> H
    G3 --> H
~~~

### 4.4 异常与替代流程

| 编号 | 触发条件 | 系统行为 | 用户提示 | 数据是否改变 |
| --- | --- | --- | --- | :---: |
| `EX-001` | 服务商 `allow_refund=false` 或 `allow_user_refund=false` | 拒绝买家提交退款申请；运营审批通过时若 `allow_refund=false` 同样阻断 | 买家提示「当前支付渠道暂不支持自助退款」；运营提示「该服务商已关闭退款权限」 | 否 |
| `EX-002` | `EPAY` 渠道试图保存开启 `allow_refund` 或 `allow_user_refund` | 后端与数据库 `CHECK` 强制拒绝 | 提示「易支付渠道暂不支持系统自动原路退款，无法开启」 | 否 |
| `EX-003` | 支付超过 30 天、驳回重提超过 1 次或账户已冻结 | 拒绝买家自助退款，隐藏/禁用申请按钮并展示原因 | 提示「已超过 30 天可申请窗口 / 已达重提上限 / 积分账户已冻结，请联系客服处理」 | 否 |
| `EX-004` | 已支付未入账（`PENDING`）未满 60 秒且无异常码 | 暂不允许提交退款申请 | 提示「积分正在到账中，请 1 分钟后刷新查看」 | 否 |
| `EX-005` | 买家重复点击提交（相同 `Idempotency-Key` / `request_id`） | 原样幂等回放当前退款工单状态；同 `request_id` 改理由返回参数冲突 `48211` | 成功回放工单详情；改参提示请求参数冲突 | 否 |
| `EX-006` | 运营点击「审核通过」但当前积分余额小于本单积分 | 事务外/内硬校验拒绝通过，退款单保留 `PENDING_REVIEW` | 提示「买家可用积分不足，请先引导退分补足或予以驳回」 | 否 |
| `EX-007` | 两名运营几乎同时打开并先后审批同一退款单 | 数据库行锁 + `revision` 条件更新仅放行先提交者，后提交者返回冲突码 | 后提交运营看到「该申请已由 [运营姓名] 处理（已通过/已驳回）」，抽屉自动刷新最新态 | 否（仅第一人改变） |
| `EX-008` | 买家在运营点击「审核通过」前一秒完成主动撤销 | 行锁下状态已变为 `CANCELLED`，审批返回冲突提示 | 运营端提示「买家已撤销该退款申请」并刷新状态 | 否 |
| `EX-009` | MQ 或前端 SSE 临时断线/未启用 | `blade_desk_inbox` 与 `blade_commerce_payment_refund` 均已落库；页面通过顶部刷新/轮询或重连后拉取收件箱与「退款审核」角标补齐 | 通知连接降级为离线待拉取，列表与未读红点刷新后仍完全准确 | 否 |
| `EX-010` | 通知推送服务（System/Desk）短暂超时 | 主退款事务成功不受回滚，Commerce 通过异步重试/补偿投递保障通知最终入库 | 买家正常收到「申请已提交，运营审核中」反馈 | 是（仅主单保存） |
| `EX-011` | `payment_merchant` 在通道退款执行中（`PENDING`/`UNKNOWN`）被关闭 `allow_refund` | 后台 `refund_worker` 继续执行原渠道查单与退款闭环，不中断已批准打款任务 | 管理端提示「关闭仅拦截新申请与新审批，已批准退款将继续完成」 | 是（正常推进在途单） |
| `EX-012` | Phase 2 运营试图撤回 `refundable=false` 或已查看/下载/用流量的兑换单 | 默认禁用常规撤回，要求高敏权限勾选「已知晓不可逆风险」并填写特例原因后放行 | 弹出红色警告明确展示查看时间/下载次数/VPN 已用流量 | 按确认结果决定 |

---

## 5. 功能需求与验收标准

### 5.1 REQ-001 服务商退款策略配置（Phase 1）

#### 5.1.1 需求说明

- 关联用户故事：`US-001`
- 优先级：Must
- 触发入口：「商城设置 → 支付设置 → 支付通道与服务商」卡片及侧滑编辑抽屉（`payment-merchant-drawer.vue`）
- 前置条件：具备 `commerce:payment:settings:edit` 权限
- 输入：`allow_refund`（布尔，新建默认 `false`）、`allow_user_refund`（布尔，新建默认 `false`）
- 处理规则：
  1. 数据库存量迁移后与新建服务商时，两个字段默认均为 `false`，须由运营主动开启。
  2. 当 `channel = 'EPAY'` 时，两开关在 UI 强制禁用并固定为 `false`，服务端与数据库 `CHECK` 拒绝开启。
  3. 仅当 `allow_refund = true` 时才允许开启 `allow_user_refund`；关闭 `allow_refund` 时后端与前端同步将 `allow_user_refund` 置为 `false`。
  4. 服务商卡片行内启停（`enabled`）与上述退款开关正交：保存商户基础启停状态时必须完整保留现有 `allow_refund` 与 `allow_user_refund`，不得误重置为默认值。
  5. 运营后台「充值订单」页签的直接原路退款动作同时校验 `merchant.allow_refund == true`；仅对 `allow_refund = false` 或 `EPAY` 订单给出准确禁用原因提示。
- 输出：保存后的 `PaymentMerchant` 视图及服务商能力徽章实时更新（区分「允许运营与用户退款」「仅允许运营退款」「禁止退款」「渠道不支持退款」）。

#### 5.1.2 验收标准

- `AC-001`：Given 管理员新建支付宝/微信/通联服务商且未手动开启开关，When 保存并查询配置，Then `allow_refund` 与 `allow_user_refund` 均为 `false`。
- `AC-002`：Given 服务商 `channel = 'EPAY'` 或 `allow_refund = false`，When 试图通过页面或接口保存 `allow_user_refund = true`，Then 界面禁用且后端拒绝修改。
- `AC-003`：Given 某微信服务商已开启 `allow_refund = true, allow_user_refund = true`，When 运营在服务商卡片行内切换其启用开关 `enabled`，Then 两个退款开关保持 `true` 不被覆盖。

---

### 5.2 REQ-002 买家充值退款申请、撤销与通用工单进度（Phase 1）

#### 5.2.1 需求说明

- 关联用户故事：`US-002`, `US-003`
- 优先级：Must
- 触发入口：「我的积分 → 充值弹窗 → 充值记录 / 订单详情」
- 前置条件：具备 `commerce:me:recharge` 权限；订单归属当前登录买家与当前租户
- 输入：`recharge_id`、`request_id`、`reason`（必填，去首尾空白 1~500 字）
- 处理规则：
  1. 仅当 `payment_state == 'PAID'`、原服务商 `allow_refund == true && allow_user_refund == true`、支付距今 `<= 30 天`、无非失败/非关闭态活跃退款、历史 `REJECTED` 次数 `< 1`、买家积分账户未冻结时，方可发起退款申请。
  2. 入账状态约束：
     - `credit_state == 'CREDITED'`：允许申请。可用积分 `>= order.points` 时，提交事务内原子扣除并生成 `REFUND_HOLD` 流水（`hold_mode = 'POINTS'`）；可用积分 `< order.points` 时允许提交但不占分（`hold_mode = 'NONE'`）。
     - `credit_state == 'PENDING'`：若 `now - paid_at >= 60s` 或 `credit_failure_code != ''`，开放申请；提交事务内原子锁定并将 `credit_state` 置为 `REFUND_HELD`、`next_credit_at = NULL`（`hold_mode = 'CREDIT_PAUSE'`）；未满 60 秒且无异常码时拒绝并提示等待到账。
  3. 买家端统一展示通用工单进度轴：**已提交申请 → 运营审核中 → 审核通过，退款处理中 → 已原路退回**（或 **审核未通过 + 驳回理由 / 已撤销**），绝不返回或展示商户号、通道名、内部积分缺口或风控策略细节。
  4. 当退款处于 `PENDING_REVIEW` 时，买家可点击「撤销申请」，输入或确认后置为 `CANCELLED`，同步原子释放 `REFUND_HOLD`（写 `REFUND_RELEASE`）或将 `REFUND_HELD` 恢复为 `PENDING`（`next_credit_at = now`），并触发运营红点清理。
- 输出：持久化 `PENDING_REVIEW` 退款工单；支持 `Idempotency-Key` 与 `sessionStorage` 防重复提交。

#### 5.2.2 验收标准

- `AC-004`：Given 余额充足且商户开启 `allow_user_refund`，When 买家提交退款申请，Then 订单进入 `PENDING_REVIEW`（运营审核中）、积分账户立即冻结对应 `order.points`（流水 `REFUND_HOLD`），页面显示通用进度且不暴露商户信息。
- `AC-005`：Given 买家已消费部分积分导致余额不足，When 买家提交退款申请，Then 仍成功生成 `PENDING_REVIEW` 工单且不发生负余额占分。
- `AC-006`：Given 买家付款超过 60 秒后积分仍为 `PENDING`，When 买家提交退款申请，Then `credit_state` 锁定为 `REFUND_HELD` 暂停自动入账；若买家主动撤销申请，Then `credit_state` 立即恢复为 `PENDING` 并触发重新入账。
- `AC-007`：Given 订单支付超过 30 天、账户冻结或已被驳回 1 次，When 买家尝试发起退款，Then 入口禁用并给出清晰原因提示，后端拒绝写入。

---

### 5.3 REQ-003 运营「退款审核」队列与一屏审核抽屉（Phase 1）

#### 5.3.1 需求说明

- 关联用户故事：`US-005`
- 优先级：Must
- 触发入口：「订单管理 → 退款审核」页签（支持 URL 参数 `?tab=refund-review&refund_id=xxx` 直达）
- 前置条件：具备 `commerce:payment:refund`（审批操作）或 `commerce:payment:recharge:view`（只读查看）权限，并受当前运营 DataScope 约束
- 处理规则：
  1. 审核列表支持按工单状态（默认「待审核 `PENDING_REVIEW`」，可切换全部/已通过/已驳回/已撤销）、发起方、买家 ID、商户单号筛选，页签展示当前可见的待审核数量角标。
  2. 一屏审核抽屉聚合展示四个区块：
     - **原充值与退款申请信息**：订单号、实付金额、充值积分、渠道与服务商名称、支付/申请时间、买家退款理由、当前入账状态与异常码。
     - **买家积分账户状况**：账户状态（正常/冻结）、当前可用积分、本单需冻结积分、已预占积分、缺口计算（`max(0, order.points - available)`）。
     - **充值后关联兑换订单明细**（`order.create_time >= recharge.paid_at` 的本人兑换单）：商品名、规格、消费积分、交付类型、`refundable`（不可退/可退）标签、卡密首次查看时间（`first_viewed_at`）或资料下载次数/首次下载时间（`download_count` / `first_downloaded_at`）。
     - **审核决策区**：驳回理由输入框与「审核通过」「驳回申请」按钮。
  3. **审批通过硬约束**：
     - 校验 `merchant.allow_refund == true`（允许运营在用户申请后紧急关闭开关止损）。
     - 若 `hold_mode == 'NONE'`，在审批事务内再次校验账户正常并执行 `REFUND_HOLD`；若余额不足或账户冻结，**硬阻止通过**，前端置灰并提示差额，后端返回业务错误码且不改变工单状态。
     - 通过后状态转 `PENDING`、`next_check_at = now`，由既有 `refund_worker` 异步完成渠道退款；写入 `reviewed_by`、`reviewed_at`、`review_note`。
  4. **审批驳回**：必填驳回理由（1~500 字），状态转 `REJECTED`；若申请时已 `REFUND_HOLD` 则同事务写 `REFUND_RELEASE` 退还积分；若 `CREDIT_PAUSE` 则恢复 `credit_state = 'PENDING'`、`next_credit_at = now`。
  5. **并发防重**：审批提交携带当前 `revision`，事务内加行锁并校验 `state == 'PENDING_REVIEW'`，冲突时提示已由何人处理并自动刷新详情。
  6. **对账防误报**：对账任务 `flagStalled` 排除 `PENDING_REVIEW`、`REJECTED`、`CANCELLED` 三种审核态/终态，不误报 `REFUND_STALLED`。

#### 5.3.2 验收标准

- `AC-008`：Given 一笔余额充足或已暂停入账的 `PENDING_REVIEW` 工单，When 运营点击「审核通过」，Then 工单状态转为 `PENDING`、写明审批人与时间，随后后台 Worker 正常完成渠道原路退款并最终转为 `SUCCEEDED`。
- `AC-009`：Given 一笔余额不足的 `PENDING_REVIEW` 工单，When 运营打开审核抽屉，Then 抽屉清晰展示积分缺口及充值后兑换消费明细（含卡密查看时间/资料下载次数），且「审核通过」按钮禁用、后端硬拒绝通过。
- `AC-010`：Given 运营点击「驳回申请」并填写理由，When 提交成功，Then 预占积分通过 `REFUND_RELEASE` 立即解冻（或暂停入账恢复为 `PENDING`），买家可查看驳回理由。
- `AC-011`：Given 两个运营同时打开同一待审工单，When 运营 A 率先审批完成，Then 运营 B 提交时收到明确并发冲突提示（包含实际处理结果）且不会重复退分或重复退款。

---

### 5.4 REQ-004 工作台定向通知、订阅偏好与多运营消红点（Phase 1）

#### 5.4.1 需求说明

- 关联用户故事：`US-004`, `US-007`
- 优先级：Must
- 触发入口：全局顶栏消息铃铛图标、`DetailDrawer` 消息中心、工作台首页（`/wel/index`）「我的待办/消息」模块
- 前置条件：用户已登录当前租户；运营通知仅面向持有 `commerce:payment:refund` 且未关闭订阅的活跃运营；买家通知仅面向对应买家本人
- 处理规则：
  1. 定向收件箱与全员公共公告（`blade_notice`）严格分表、分接口、分 SSE 事件，绝不向普通用户广播运营待办。
  2. 新退款申请落库后，Commerce 通过 `System.ResolveNotificationRecipients` 获取租户内持有 `commerce:payment:refund` 权限的活跃运营列表，调用 `Desk.SendTargetedNotification` 为其中未关闭 `PAYMENT_REFUND_PENDING` 订阅的运营持久化收件箱记录（支持离线必达）并经事务发件箱推送 SSE 单播帧 `inbox.message`。
  3. 任一运营完成审批或买家主动撤销后，Commerce 调用 `Desk.ResolveInboxByBiz` 将该工单关联的所有运营通知统一置为 `action_status = 'HANDLED'`、清零未读并记录处理人与处理结果，同时向所有在线订阅运营单播 `inbox.resolved` 实时消除顶栏红点与待处理列表条目（已处理记录仍可在「全部通知」中查阅追溯）。
  4. 审批通过或驳回后，同步向买家本人写入一条 `PAYMENT_REFUND_RESULT` 通知并单播 SSE 推送，买家点击直达对应充值订单详情。
  5. 个人订阅偏好：用户可在消息中心抽屉开关 `inbox_enabled`（默认开启；`email_enabled` 预留字段首期展示“邮件通知即将支持”或隐藏占位），关闭后不再生成新的待办提醒，但不影响运营在「订单管理 → 退款审核」查询队列。
  6. 降级保障：MQ 或 SSE 不可用时，所有通知仍可靠持久化落库；用户刷新或重连后自动拉取最新未读数与列表。

#### 5.4.2 验收标准

- `AC-012`：Given 租户内有 2 名运营（1 名在线、1 名离线）订阅通知且另有 1 名普通买家，When 买家提交退款申请，Then 在线运营顶栏铃铛即时弹窗并红点 +1，离线运营上线后即可在消息中心看到该未读待办，而普通买家完全不可见且不会收到任何推送。
- `AC-013`：Given 运营 A 和运营 B 均收到同一笔退款待办未读通知，When 运营 A 完成审批（或买家撤销申请），Then 运营 B 无需刷新页面即可在顶栏看到未读红点实时减 1、该条目从「待处理」消隐并在「全部」中显示“已由运营 A 处理”。
- `AC-014`：Given 运营通过通知关闭订阅开关，When 有新退款申请提交，Then 该运营不再收到实时弹窗和未读待办，但在「订单管理 → 退款审核」仍可正常审核；打开订阅后恢复接收。

---

### 5.5 REQ-005 商品不可退前置告知与卡密/资料消费留痕（Phase 1）

#### 5.5.1 需求说明

- 关联用户故事：`US-006`
- 优先级：Must
- 触发入口：商品编辑抽屉、积分商城卡片、兑换确认弹窗、「我的订单」列表/详情、卡密取货与资料下载端点
- 处理规则：
  1. `blade_commerce_product` 与 `blade_commerce_order_item` 新增 `refundable`（布尔，全品类新建与存量默认 `false`），支持在商品编辑抽屉由运营配置并在兑换下单时快照至订单项，防止事后改配置篡改历史订单规则。
  2. 买家端在商城商品卡、兑换确认弹窗「兑换须知」区域及「我的订单」醒目展示「不支持退换」（或当 `refundable=true` 时展示「支持退换，需联系客服/运营审核」）。
  3. 在买家调用 `GetMyDelivery` 成功解密卡密时，若 `blade_commerce_delivery.first_viewed_at` 为空，原子记录首次查看 UTC 时间；在调用 `GetMyDownload` 成功签发资料链接时，原子更新 `blade_commerce_entitlement` 的 `first_downloaded_at`（首次为空时写入）与 `download_count = download_count + 1`。

#### 5.5.2 验收标准

- `AC-015`：Given 新建或存量商品未显式开启 `refundable`，When 买家进入商城、兑换确认弹窗及已兑换订单详情，Then 明确看到「不支持退换」前置告知，且订单项快照保持下单时值不受后续商品编辑影响。
- `AC-016`：Given 买家首次点击查看卡密或下载资料，When 运营查看该用户的充值退款审核抽屉或兑换订单，Then 能准确看到首次查看时间或首次下载时间与累计下载次数。

---

### 5.6 REQ-006 独立兑换单退分、权益回收与高危兜底（Phase 2，工单规划）

#### 5.6.1 需求说明

- 关联用户故事：`US-008`, `US-010`
- 优先级：Should
- 触发入口：「订单管理 → 兑换订单」详情抽屉及「退款审核」抽屉内消费订单行操作
- 前置条件：具备独立高敏权限 `commerce:order:revoke`（不在默认运营角色自动授予，需显式分配）；订单状态正常且无进行中/已完成的撤回记录
- 处理规则：
  1. 撤回前实时核验风险状态：订单项 `refundable == false`、卡密 `first_viewed_at != nil`、资料 `download_count > 0`、或服务类消耗了用量时，均判定为**高危特例撤回**。
  2. 高危特例撤回必须由运营勾选「已知晓权益已不可逆或商品标注不可退，仍强制撤回」并填写特例原因，持久化 `policy_override = true` 与审计日志；未满足时拒绝请求。
  3. **`CARD` 回收**：将订单项关联已售卡密置为 `status = 4（已作废）`，**永久禁止回流为 `1（可售）`**，买家端 `GetMyDelivery` 立即阻断解密并展示「已作废」；同步按原结算扣款执行 `REVERSAL` 退回积分。
  4. **`FILE` 回收**：将 `blade_commerce_entitlement.status` 置为 `2（已撤销）`，`GetMyDownload` 与 `GetMyDelivery` 立即拒绝访问；同步执行 `REVERSAL` 退回积分。
  5. 若是在充值退款审核抽屉联动触发，撤回并退分完成后自动刷新买家积分余额，若余额已满足本单充值积分则实时放行「审核通过」按钮。

#### 5.6.2 验收标准

- `AC-017`：Given 运营对卡密订单执行撤回（含不可退商品勾选二次确认），When 撤回完成，Then 卡密状态永久为 `4（已作废）` 不可再售且买家无法查看明文，买家积分账户收到等额 `REVERSAL` 退分。
- `AC-018`：Given 运营在充值退款审核抽屉因差额被阻塞，When 对充值后消费的订单一键撤回退分补齐余额后，Then 抽屉自动刷新余额并允许继续点击「审核通过」。

---

### 5.7 REQ-007 VPN 自动开通与直接续期分形态无损回滚（Phase 2，工单规划）

#### 5.7.1 需求说明

- 关联用户故事：`US-009`, `US-010`
- 优先级：Should
- 触发入口：与 `REQ-006` 共用兑换单撤回入口，针对 `delivery_type == 'SERVICE'` 触发
- 处理规则：
  1. 打开撤回确认弹窗前，Commerce 通过内网履约契约只读查询 `InspectFulfillmentUsage` 获取当前订阅状态、剩余到期时间、已用流量与总配额展示给运营决策。
  2. 运营提交撤回后，Commerce 持久化撤回任务（状态 `REVOKING`）并通过固定 `revocation_id` 幂等调用 `FulfillmentService.RevokeFulfillment`。
  3. VPN 服务按订单成交履约形态精准回滚：
     - **未生效预约排期**：直接取消预约记录，不改动现有活跃周期与远端面板。
     - **首次开通周期**：在 Marzban 面板安全写入截止当前周期并停用/释放活跃槽位（保留账户绑定关系 `blade_vpn_account`，不物理删除远端账号）。
     - **同套餐直接续期**：保持账号启用，将到期时间安全回退至 `previous_expires_at`（若已早于当前时间则置为立即到期）并扣回本次追加流量配额（兜底不低于已用基线）；若后续已有叠期续期冲突则返回明确人工处置标记。
  4. Commerce 仅在确认收到 VPN 服务的 `REVOKED` 终态后，才在同一事务内按原结算流水执行 `REVERSAL` 退回买家积分并结案；失败则保留撤回任务供安全重试或人工介入，绝不“没关掉服务先退分”。

#### 5.7.2 验收标准

- `AC-019`：Given 买家购买 VPN 直接续期订单，When 运营查看用量后确认撤回，Then 远端 Marzban 到期时间回退至续期前 `previous_expires_at` 且不误停用原有效周期，确认后积分退回买家账户。
- `AC-020`：Given 买家购买首次开通 VPN 订单，When 运营撤回且面板超时返回未知态，Then Commerce 保持 `REVOKING` 待回查而不提前退分；待面板幂等确认停用成功后自动完成积分冲正。
- `AC-021`：Phase 1 / Phase 2 实施完成后分别通过 `go-blade` 全量 `check.ps1`、契约检查、真实 PostgreSQL 集成测试与 `Saber` 全端门禁。

---

## 6. 业务规则与状态

### 6.1 业务规则

| 规则编号 | 规则 | 适用范围 | 违反时行为 |
| --- | --- | --- | --- |
| `BR-001` | 新建及存量迁移服务商默认 `allow_refund=false`、`allow_user_refund=false`；`EPAY` 强制双 `false`；必须满足 `allow_user_refund => allow_refund`。 | 服务商管理 | 后端与 DB CHECK 拒绝保存 |
| `BR-002` | 服务商 `enabled=false` 仅停收新单，不限制历史订单按 `allow_refund` 走退款；关闭 `allow_refund` 不中断已在途执行态（`PENDING`/`UNKNOWN`/`RESTORE_PENDING`）通道退款。 | 商户配置、退款、Worker | 按规则放行在途单，拦截新请求 |
| `BR-003` | 买家自助申请统一进入 `PENDING_REVIEW`，绝不跳过运营审批直接自动退款；运营直接退款（`initiator_type='ADMIN'`）仍受 `allow_refund` 约束并由原有链路执行。 | 买家/运营退款 | 严格分流处理 |
| `BR-004` | 买家申请限制：支付后 `<= 30 天`、每笔支付单同时仅允许 1 笔非终止退款单、被 `REJECTED` 最多重提 1 次（总驳回后可再提 1 次即最多 2 次申请机会；主动 `CANCELLED` 不计入驳回次数但单单限最多 5 次撤销防刷）、账户冻结禁止申请。 | 买家申请退款 | 拒绝请求并返回清晰业务错误码 |
| `BR-005` | 已支付未入账（`credit_state='PENDING'`）须满支付后 60 秒或已有 `credit_failure_code` 方可申请，提交后锁为 `REFUND_HELD` 暂停入账；驳回或撤销立刻恢复 `PENDING` 并触发重新入账。 | 买家申请/撤销/运营驳回 | 未满 60 秒提示等待入账 |
| `BR-006` | 余额充足申请立即 `REFUND_HOLD` 预占；余额不足允许提交但不预占；运营点击「审核通过」时硬校验必须已占分或当前余额足够且账户正常，禁止余额不足落入 `NEEDS_REVIEW`。 | 买家申请与运营审批 | 阻止通过，不改变状态 |
| `BR-007` | 同一支付单部分唯一索引仅允许 1 笔活跃退款（排除 `FAILED`、`REJECTED`、`CANCELLED`）；每次重新提交必须生成新 `refund.id` 与新 `merchant_refund_no`，避免账本 `source_id` 唯一键冲突。 | 退款写入与账本 | 存在活跃单返回 `CommerceConflict` |
| `BR-008` | 运营审批通过/驳回与买家撤销采用数据库行锁 + `revision` + `state='PENDING_REVIEW'` 条件更新；任一端闭环后批量归档全员运营对应通知并实时消红点。 | 审批与工作台通知 | 后发请求提示冲突并刷新 |
| `BR-009` | 定向收件箱与 `blade_notice` 严格隔离；运营通知仅按租户与 `commerce:payment:refund` 权限匹配且未静音的活跃用户发送；买家通知仅推送给订单本人。 | 通知投递与查询 | 严禁越权展示或广播 |
| `BR-010` | 全品类商品新建与存量默认 `refundable=false`，下单时快照至 `blade_commerce_order_item.refundable`；卡密首次查看与资料下载原子记录留痕。 | 商品、订单项、交付 | 仅增补写留痕，不改动旧权益 |
| `BR-011` | （Phase 2）卡密作废永久置为 `status=4`，任何情况不得重置为 `1（可售）`；资料撤销置为 `status=2` 永久禁下载。 | 兑换单回收 | DB CHECK 与业务校验阻断 |
| `BR-012` | （Phase 2）`refundable=false` 或已有消费留痕的兑换单撤回必须持有 `commerce:order:revoke`、完成二次确认勾选并写明特例原因落库 `policy_override=true`。 | 兑换单回收 | 缺少确认或原因拒绝执行 |
| `BR-013` | （Phase 2）`SERVICE(VPN)` 撤回必须等 `FulfillmentService` 确认 `REVOKED` 终态后方可冲正退回积分，不得先退分再撤服务。 | VPN 履约回滚 | 保持 `REVOKING` 异步回查 |
| `BR-014` | 买家侧所有充值订单与工单响应严禁返回商户号、通道名、内部凭据版本号或内部积分缺口风控计算明细。 | 买家响应视图 | 仅返回通用进度与原因 |

### 6.2 状态与迁移（`blade_commerce_payment_refund.state`）

| 状态 | 含义 | 允许操作 | 可迁移到 |
| --- | --- | --- | --- |
| `PENDING_REVIEW` | 买家已提交申请，等待运营审核（余额充足已占分 / 未入账已暂停入账 / 余额不足待审） | 买家撤销、运营通过、运营驳回 | `PENDING`、`REJECTED`、`CANCELLED` |
| `REJECTED` | 运营审核驳回（终态，已解冻占分或恢复入账） | 允许在限额内发起新申请单 | （终态，重提新建新记录） |
| `CANCELLED` | 买家主动撤销（终态，已解冻占分或恢复入账） | 允许在窗口与防刷上限内再建新单 | （终态，再提新建新记录） |
| `NEEDS_REVIEW` | 仅运营直接发起退款时余额不足/账户冻结挂起态 | 获授权运营以原 `request_id` 重试 | `PENDING` |
| `PENDING` | 已批准且已占分/暂停入账，等待渠道退款执行 | 后台 `refund_worker` 执行/查单 | `UNKNOWN`、`SUCCEEDED`、`RESTORE_PENDING`、`FAILED` |
| `UNKNOWN` | 渠道调用结果不明，保持占用并按原退款单号查单 | 后台 `refund_worker` 退避查单 | `PENDING`、`SUCCEEDED`、`RESTORE_PENDING`、`FAILED` |
| `RESTORE_PENDING` | 渠道已明确拒绝退款，待原子恢复已占用积分 | 后台 `refund_worker` 短租约恢复 | `FAILED` |
| `SUCCEEDED` | 渠道确认退款成功（终态；未入账单 `credit_state->CANCELLED`） | 只读查看 | （终态） |
| `FAILED` | 渠道拒绝且已释放积分/恢复入账（终态） | 运营或买家按规则另建新退款单 | （终态） |

~~~mermaid
stateDiagram-v2
    [*] --> PENDING_REVIEW: "买家提交申请(USER)"
    [*] --> PENDING: "运营直接发起且占分/暂停成功(ADMIN)"
    [*] --> NEEDS_REVIEW: "运营直接发起但余额不足/冻结(ADMIN)"
    PENDING_REVIEW --> CANCELLED: "买家撤销(释放占分/恢复入账)"
    PENDING_REVIEW --> REJECTED: "运营驳回(释放占分/恢复入账)"
    PENDING_REVIEW --> PENDING: "运营审核通过(确认已占分或暂停入账)"
    NEEDS_REVIEW --> PENDING: "运营重试且占分成功"
    PENDING --> SUCCEEDED: "渠道确认成功"
    PENDING --> UNKNOWN: "渠道结果不明"
    PENDING --> RESTORE_PENDING: "渠道拒绝(有占分待恢复)"
    PENDING --> FAILED: "渠道拒绝(无占分直接恢复入账)"
    UNKNOWN --> SUCCEEDED: "查单确认成功"
    UNKNOWN --> PENDING: "查单仍在处理"
    UNKNOWN --> RESTORE_PENDING: "查单确认失败(有占分)"
    UNKNOWN --> FAILED: "查单确认失败(无占分)"
    RESTORE_PENDING --> FAILED: "REFUND_RELEASE 恢复完成"
~~~

---

## 7. 认证与访问边界

### 7.1 资源归属

| 资源 | 归属类型 | 归属字段 | 字段来源 | 说明 |
| --- | --- | --- | --- | --- |
| 商户、充值单、退款单、商品、订单项、交付、权益 | 租户级（经营租户） | `tenant_id` | 网关/Commerce `COMMERCE_FIXED` + `BladeClaims` | 严格限制本人或授权范围访问，客户端不可指定租户 |
| 定向收件箱 `blade_desk_inbox` 与订阅偏好 | 租户 + 用户个人级 | `tenant_id`, `recipient_user_id` / `user_id` | JWT `BladeClaims` | 个人工作台接口仅返回当前登录用户本人消息与设置 |
| 内部通知派发与接收人解析 RPC | 机器间内网调用 | `tenant_id` | `MACHINE` 身份（白名单 callers）+ 租户上下文 | 仅允许指定服务互调，不对公网网关暴露 |

### 7.2 权限与数据范围规则

| 操作 | 登录要求 | 精确权限 / 身份要求 | 数据范围规则 | 失败行为 |
| --- | :---: | --- | --- | --- |
| 配置服务商退款开关、商品 `refundable` | 是 | `commerce:payment:settings:edit` / `commerce:catalog:edit` | 租户配置共享 / 目录范围 | `401` / `403` |
| 买家申请/撤销充值退款、查看工单 | 是 | `commerce:me:recharge` | 强制 `r.buyer_id = actor.user_id` | `401` / `403` / `404` |
| 运营查看审核队列、审核抽屉详情 | 是 | `commerce:payment:recharge:view`（或 `commerce:payment:refund`） | 受 `System` 解析之 DataScope 过滤 | `401` / `403` |
| 运营审批通过/驳回充值退款 | 是 | `commerce:payment:refund` | 受 `System` 解析之 DataScope 过滤 | `401` / `403` / `409` |
| 用户查看个人工作台消息、标已读、改订阅 | 是 | 已登录普通用户（`AUTHENTICATED`） | 强制仅访问 `recipient_user_id = actor.user_id` | `401` |
| （Phase 2）独立兑换单撤回退分 | 是 | `commerce:order:revoke`（独立高敏权限） | 受 `System` 解析之 DataScope 过滤 | `401` / `403` |

### 7.3 后续演进说明

- 当前自助注册用户 `DeptID` 为 `0`，待后续独立工单建设完成「管理员 → 运营 → 特殊用户 ↔ 普通用户」默认部门与组织树体系后，可将 `System.ResolveNotificationRecipients` 叠加部门 DataScope 过滤以实现按部门分片派单。

---

## 8. 页面与交互要求

### 8.1 页面与操作

| 页面/入口 | 用户目标 | 主要操作 | 可见角色 | 关联组件 |
| --- | --- | --- | --- | --- |
| 「商城设置 → 支付设置 → 支付通道与服务商」 | 配置商户退款策略 | 在 `DetailDrawer` 切换「允许退款」「允许用户退款」，在卡片查看能力矩阵 | 支付配置运营 | `payment-merchant-drawer.vue`、`payment-provider-hub.vue`、`payment-configuration.vue` |
| 「商城管理 → 商品管理」编辑抽屉 | 标记商品是否可退 | 切换 `refundable`（默认关闭）并保存 | 目录编辑运营 | `product-editor-drawer.vue` |
| 「积分商城 / 兑换确认 / 我的订单」 | 下单前知晓退换规则 | 醒目展示「不支持退换」或「支持退换（需审核）」标识 | 买家 | `shop-product-card.vue`、`shop-redemption-modal.vue`、`orders-list.vue` |
| 「我的积分 → 充值弹窗」 | 发起退款、看进度与撤销 | 查看通用工单进度轴、填写原因申请退款、撤销待审申请 | 买家 | `recharge-dialog.vue` |
| 顶栏工具区 & 工作台首页 | 即时感知个人消息与待办 | 铃铛未读红点、打开消息抽屉（待处理/全部/订阅设置）、点击直达订单；工作台待办卡片联动 | 全员登录用户（运营见待审工单，买家见审批结果） | `top-inbox.vue`、`user-actions.vue`、`wel/index.vue` |
| 「商城管理 → 订单管理 → 退款审核」 | 一屏审查并审批退款 | 查看带角标队列、打开审核抽屉审视积分差额与消费留痕、通过/驳回；`recharge-orders.vue` 适配商户不允许退款提示 | 退款审核运营 | `orders.vue`、`refund-review-list.vue`、`refund-review-drawer.vue`、`recharge-orders.vue` |
| （Phase 2）「订单管理 → 兑换订单」& 审核抽屉 | 独立或联动退分回收 | 查看卡密查看/资料下载/VPN 用量、高危勾选二次确认、执行退分与回收 | 高敏售后运营 | `order-detail-drawer.vue`、`refund-review-drawer.vue` |

### 8.2 页面状态

| 状态 | 展示与行为 |
| --- | --- |
| 加载中 | 列表、审核抽屉与消息抽屉展示骨架/局部 Loading，不阻塞切换或关闭 |
| 空数据 | 无待审退款或无个人通知时展示清晰引导空态 |
| 请求失败 | 审核上下文或消息列表加载失败显示告警与「重试」按钮，不残留旧单上下文 |
| 并发冲突 | 审批冲突时明确提示「该工单已被其他运营处理或买家已撤销」并自动重新拉取状态；商户配置版本冲突保留冲突刷新提示 |
| 提交中 | 买家发起/撤销与运营审批按钮均加独立锁并禁用二次点击，买家申请同步使用 `sessionStorage` + `Idempotency-Key` 防重复提交 |
| 视觉与响应式 | 严格遵循 `Saber` 语义 Token、浅/深主题及 `1440px` / `1024px` / `375px` 响应式规范，无硬编码色值或原生 `el-dialog`/`el-drawer` |

---

## 9. 质量要求与影响

### 9.1 非功能要求

- **安全与隐私**：买家响应不泄露商户身份与内部风控差额；`blade_desk_inbox` 按 `(tenant_id, recipient_user_id)` 隔离查询且 SSE 严禁向非接收人广播；审计日志记录 `refund_id`、`request_id` 与操作者，不记录支付凭据或卡密明文。
- **幂等与一致性**：买家申请、撤销、运营审批以及 Phase 2 撤回均强制幂等键与数据库行锁/条件更新；每次可重提申请采用独立 `refund.id` 保证账本流水唯一索引无碰撞。
- **可用性与降级**：通知发送异常不阻塞主退款事务；MQ/SSE 离线时数据库仍完整记录收件箱，页面刷新或重连可无缝恢复红点与状态。
- **兼容性**：存量已存在服务商按安全原则默认全部关闭退款，历史 `PENDING`/`UNKNOWN`/`RESTORE_PENDING` 在途退款单不受影响继续完成；存量商品默认 `refundable=false`。

### 9.2 数据与接口影响

| 影响项 | 是否涉及 | 需求层说明 | 关联设计 |
| --- | :---: | --- | --- |
| 新增/修改数据实体 | 是 | Phase 1 新增 `blade_desk_inbox`、`blade_desk_notification_preference` 并扩展 6 张 Commerce 表；Phase 2 规划扩展卡密/权益状态与新增撤回任务表 | [Phase 1 数据库设计](../database/DB-REQ-2026-042-commerce-refund-review-and-revocation.md) |
| 新增/修改 API | 是 | Phase 1 扩展 `payment.proto`、`commerce.proto`、`desk.proto`、`system.proto` 及对应 Gateway 路由与 SSE 事件；Phase 2 扩展 `fulfillment.proto` 与撤回路由 | [Phase 1 详细设计](../design/DESIGN-REQ-2026-042-commerce-refund-review-and-revocation.md) |
| 历史数据处理 | 是 | `payment_merchant` 与 `product` 保持安全默认值 `false`；`payment_refund.hold_mode` 根据存量 `hold_entry_id` 与 `credit_state` 回填 | [Phase 1 数据库设计 §6.2](../database/DB-REQ-2026-042-commerce-refund-review-and-revocation.md) |
| 配置或部署变化 | 是 | 同步 `deploy/rpc/policies.json`（新增 Commerce↔System/Desk 机器间 RPC 授权）、`postgres_manifest.json` 校验清单与同窗口升级 | [Phase 1 详细设计 §8](../design/DESIGN-REQ-2026-042-commerce-refund-review-and-revocation.md) |
| 外部依赖 | 否 | 复用既有 PostgreSQL、Redis、MQ Outbox、SSE Hub 与 Phase 2 既有 Marzban 客户端，不引入第三方库 | — |

### 9.3 依赖、风险与开放问题

| 编号 | 类型 | 内容 | 负责人 | 截止日期 | 状态/结论 |
| --- | --- | --- | --- | --- | --- |
| `ITEM-001` | 依赖 | 并行需求 `REQ-2026-041` 预留了 `000019` 迁移号与 `blade_menu` `1420`–`1424` | Antigravity | 开发前 | 已避让：本需求规划 `000020`（Phase 1）/ `000021`（Phase 2）与 `1430` |
| `ITEM-002` | 演进依赖 | 自助注册默认部门（`DeptID=0`）与部门树划分尚未落地 | 待指定 | 后续独立工单 | 已确认：Phase 1 按权限匹配通知，预留部门扩展位 |
| `ITEM-003` | 风险 | 买家已查看静态卡密明文后外部无法物理撤回 | 产品/运营 | Phase 1 上线前 | 已确认：商品默认 `refundable=false` 前置告知 + 采集 `first_viewed_at` + Phase 2 高危二次确认兜底 |
| `ITEM-004` | 风险 | 多服务（System/Desk/Commerce/Gateway）同窗口上线顺序 | 后端 | 发布窗口 | 在详细设计定义向后兼容与迁移发布顺序 |

---

## 10. 评审与变更

### 10.1 需求评审清单

- [x] 摘要、目标、非目标和两期范围边界已明确。
- [x] 用户故事、流程图（充值退款审核、多运营消红点、二期退分回收）与异常分支完整一致。
- [x] 每项功能需求均配备可测试的 Given/When/Then 验收标准。
- [x] 服务商默认全关、无自动退款、未入账 60 秒宽限与高危兜底规则无冲突。
- [x] 权限、工作台隔离边界、数据库、API 与发布影响已识别并建立对应设计与工单规划。

### 10.2 评审结论

| 评审领域 | 结论 | 评审人 | 日期 | 条件/备注 |
| --- | --- | --- | --- | --- |
| 产品范围 | 待评审 | 待指定 | `2026-12-05` | 8 项关键分支已与需求方确认对齐，待正式文档签核 |
| 技术可行性 | 待评审 | Antigravity | `2026-12-05` | 已核实底层架构与表约束兼容性 |
| 测试可验收性 | 待评审 | 待指定 | `2026-12-05` | 验收标准已全量量化，实施阶段补建 `TEST-REQ-2026-042` |

### 10.3 变更记录

| 日期 | 版本 | 变更内容 | 原因 | 影响范围 | 修改人 |
| --- | --- | --- | --- | --- | --- |
| `2026-12-05` | `0.1` | 初稿：覆盖 Phase 1 全部需求与 Phase 2 独立兑换单退分规划 | 基于设计访谈确认共识建立正式需求基线 | Commerce、Desk、System、VPN、Gateway、Saber | Antigravity |
