# 服务商退款策略、买家充值退款审核与工作台定向通知详细设计文档（Phase 1）

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 功能/模块 | Commerce 服务商退款策略、充值退款审核与商品不可退标识；System 接收人解析；Desk 定向通知与消红点；Gateway SSE；Saber 双端入口 |
| 设计编号 | `DESIGN-REQ-2026-042` |
| 关联需求 | [REQ-2026-042](../requirements/REQ-2026-042-commerce-refund-review-and-revocation.md) |
| 关联数据库设计 | [DB-REQ-2026-042](../database/DB-REQ-2026-042-commerce-refund-review-and-revocation.md) |
| 目标版本/迭代 | Phase 1（待评审，不改代码，配套工单 `P1-BE-01`~`06` & `P1-FE-01`~`05`；Phase 2 参见 `P2-*` 工单规划） |
| 文档状态 | 待评审 |
| 设计负责人 | Antigravity |
| 评审人 | 后端 / 前端 / 数据库 / 测试（待指定） |
| 最后更新日期 | `2026-12-05` |

---

## 2. 设计摘要与范围

### 2.1 设计摘要

Phase 1 围绕**安全可控出款、买家自助闭环、多运营高效不重审、商品不可退前置降噪**四大工程目标展开：
1. 在 `services/commerce` 为服务商增加 `allow_refund` / `allow_user_refund`（默认全关），并扩展 `blade_commerce_payment_refund` 状态机支持 `PENDING_REVIEW` / `REJECTED` / `CANCELLED`，在复用既有 `REFUND_HOLD`/`REFUND_RELEASE`、未入账 `REFUND_HELD` 与异步退款 Worker 的前提下实现无自动退款、余额不足硬阻断与乐观锁并发审批。
2. 跨服务通过 `System`（按租户+精确权限解析运营接收人）与 `Desk`（独立定向收件箱 `blade_desk_inbox` + 订阅偏好 + Outbox MQ）实现离线必达、在线 SSE 单播、单人闭环后全员实时消红点（`inbox.resolved`），与全员公共公告 `blade_notice` 严格隔离。
3. 在 `Saber` 前端重构服务商卡片/抽屉、商品不可退展示、买家充值退款工单流、全局顶栏铃铛消息中心、工作台首页待办卡片以及「订单管理 → 退款审核」一屏审核抽屉。

### 2.2 关键技术决策

| 编号 | 决策 | 原因 | 影响 |
| --- | --- | --- | --- |
| `DEC-001` | 定向通知独立建表 `blade_desk_inbox`，绝不复用 `blade_notice` | `blade_notice` 全租户可见，会泄露买家退款工单给普通用户 | 新增 `Desk` 个人收件箱接口与表，与公告完全解耦 |
| `DEC-002` | 复用 `/blade-desk/notice/stream` 长连接，Gateway 使用 `SSEHub.SendToUser` 定向单播 `inbox.message` / `inbox.resolved` | 避免浏览器多开一条长连接占用 HTTP/1.1 并发槽；底层 `pkg/sse.Hub.SendToUser` 已天然支持单播 | `noticeRealtime.ts` 增加事件分流转发给 `useInboxStore`，不触发公告弹窗混乱 |
| `DEC-003` | 通知发送采用「主退款事务优先 + 异步补偿投递」 | 避免 Desk/System 短暂 RPC 超时导致买家提交或运营审批主事务失败或产生孤儿占分 | `Commerce` 内聚轻量本地补偿/重试机制或异步任务，保障最终入库 |
| `DEC-004` | 买家重提退款每次创建全新雪花 `refund.id` 与 `merchant_refund_no` | `blade_commerce_asset_entry` 对 `(tenant_id, source_type, source_id)` 有唯一索引，复用旧 ID 会触发 `REFUND_HOLD` 重复键 | 部分唯一索引 `uq_c_payment_refund_active` 仅约束活跃单 |
| `DEC-005` | 对账 `flagStalled` 显式排除 `PENDING_REVIEW`/`REJECTED`/`CANCELLED` | 待审核单等待运营人工决策，不应被后台当成渠道卡死误报 `REFUND_STALLED` | 修改 `reconcile.go` 筛选条件 |
| `DEC-006` | `RefundRecharge`（运营直退）与 `ApproveRefundReview`（审核通过）同源收敛至商户开关校验 | 防止运营绕过 `allow_refund=false` 误触退款 | 保持 `EPAY` 强制返回 `CommerceUnavailable`，商户关开关返回专用错误码 |
| `DEC-007` | 商品 `refundable` 与卡密 `first_viewed_at` / 资料下载留痕前置在 Phase 1 交付 | 留痕越早采集越完整，且运营在 Phase 1 审核抽屉即可据此决策 | Phase 2 仅增量追加作废/撤销动作与 VPN 回滚 |
| `DEC-008` | 首期通知接收人按租户 + `commerce:payment:refund` 解析，`System` RPC 契约预留 `target_dept_id` / `target_user_id` | 现网自助注册 `DeptID=0` 且部门体系另立工单，避免首期卡死或强耦合 | 部门体系上线后仅需增强 `System` 解析逻辑，无需改接口签名 |

### 2.3 改动范围

| 层级 | 改动内容 | 不涉及内容 |
| --- | --- | --- |
| `go-blade` 契约与错误码 | `api/proto/commerce/v1/{payment,commerce}.proto`、`desk.proto`、`system.proto`、`pkg/xerr`、`deploy/rpc/policies.json`、`api/openapi/openapi.yaml` | `fulfillment.proto`（Phase 2）、`auth.proto` |
| `go-blade` 后端服务 | `services/commerce`、`services/system`、`services/desk`、`services/gateway` | `services/vpn`（Phase 2）、`services/auth`、`services/ai` |
| 数据库 | `deploy/sql/postgresql/migrations/000020_commerce_refund_review_and_inbox.up.sql` & `postgres_manifest.json` | Phase 2 迁移 `000021` 与 `blade_menu` 新增动作 |
| `Saber` 前端 | `src/api/{commerce,desk}`、`src/store/{noticeRealtime,inbox}.ts`、`src/page/index/top/top-inbox.vue`、`src/page/index/user-actions.vue`、`src/views/wel/index.vue`、`src/views/commerce/*`、`src/lang/locales/*` | Phase 2 兑换单撤回 UI |

---

## 3. 总体设计

### 3.1 架构图

~~~mermaid
flowchart LR
    UI["Saber 前端<br/>(充值弹窗 / 顶栏铃铛 / 工作台 / 退款审核)"] -->|HTTPS JSON + Idempotency-Key| GW[Gateway HTTP API]
    UI <-->|SSE /blade-desk/notice/stream| GW

    GW -->|USER RPC| COM[Commerce 服务]
    GW -->|USER RPC| DESK[Desk 服务]
    COM -->|MACHINE RPC| SYS["System 服务<br/>(ResolveNotificationRecipients)"]
    COM -->|MACHINE RPC| DESK2["Desk 服务<br/>(SendTargetedNotification / ResolveInboxByBiz)"]
    DESK -->|Transactional Outbox| MQ[(MQ Broker)]
    MQ -->|Broadcast Topic| GW

    COM --> PG[(PostgreSQL)]
    DESK --> PG
    SYS --> PG
~~~

### 3.2 组件职责

| 组件 | 职责 | 输入 | 输出 |
| --- | --- | --- | --- |
| `Commerce (configuration & catalog)` | 管理商户 `allow_refund`/`allow_user_refund`、商品 `refundable` 快照、交付查看/下载留痕 | 商户保存/商品保存/下单/取货请求 | 更新后配置视图、快照与消费留痕 |
| `Commerce (recharge)` | 买家退款申请/撤销、运营审核列表/一屏上下文聚合、审批通过/驳回、触发通知与归档、对账防误报 | 买家或运营审核请求 + 幂等键 | 通用买家进度、一屏审核上下文、`RechargeRefund` |
| `System (server)` | 按租户与精确权限 `commerce:payment:refund` 解析活跃订阅运营用户列表 | `tenant_id`, `permission` | 接收人 `user_ids` 列表 |
| `Desk (server)` | 维护个人定向收件箱与订阅偏好；幂等发件、单人闭环批量 `HANDLED`、Outbox 发 MQ | 机器投递/归档请求、个人收件箱读写 | 收件箱列表、未读统计、MQ 广播事件 |
| `Gateway (handler & svc)` | 校验并桥接新 HTTP 路由；买家退款独立限流组；订阅 MQ 调用 `SSEHub.SendToUser` 单播 | HTTP 请求 / MQ 广播事件 | 统一 JSON 响应 / SSE 定向帧 |
| `Saber (store & views)` | 管理实时消息状态与红点；提供服务商开关、不可退标识、买家退款工单、顶栏铃铛、审核工作台 | 用户交互 / HTTP & SSE 数据 | 响应式界面与无残留状态切换 |

### 3.3 新增依赖

不适用（全部复用既有 Go 标准库、GORM、Protobuf、Outbox MQ、`pkg/sse`、Element Plus 与公共组件）。

---

## 4. 核心流程设计

### 4.1 事务、并发与幂等设计

| 操作 | 事务边界与加锁顺序 | 并发控制 | 幂等策略 |
| --- | --- | --- | --- |
| 买家申请退款 (`ApplyMyRefund`) | `recharge_order (FOR UPDATE)` → `asset_account (FOR UPDATE)` → `payment_refund (FOR UPDATE)` | 唯一索引 `uq_c_payment_refund_active` 阻断并发双建 | `(tenant_id, payment_id, request_id)` + `Idempotency-Key` (`BYPASS_REPLAY`)；同键异理由返回 `48211` |
| 买家撤销 (`CancelMyRefund`) | `recharge_order (FOR UPDATE)` → `asset_account (FOR UPDATE)` → `payment_refund (FOR UPDATE)` | `WHERE id = ? AND state = 'PENDING_REVIEW' AND revision = ?` | 已 `CANCELLED` 同参撤销幂等返回当前态；已被审批返回冲突 `48205` |
| 运营审批 (`ApproveRefundReview` / `RejectRefundReview`) | `recharge_order (FOR UPDATE)` → `asset_account (FOR UPDATE)` → `payment_refund (FOR UPDATE)` | `WHERE id = ? AND state = 'PENDING_REVIEW' AND revision = ?` | 携带前端读取的 `revision`；多运营并发时仅先提交者成功，后者获知已处理信息并刷新 |
| Desk 批量消红点 (`ResolveInboxByBiz`) | `blade_desk_inbox` 单库事务更新 `action_status='OPEN'` 行 | 按 `(tenant_id, biz_type, biz_id)` 行集原子更新 + Outbox | 若无 `OPEN` 行直接幂等返回 `0`，不重复写 Outbox |
| 卡密首次查看 / 资料下载留痕 | 单表条件原子更新 `WHERE id = ? AND first_viewed_at IS NULL` / `download_count = download_count + 1` | 无锁冲突、原子语句 | 卡密仅首次写入非空时间戳，后续重复查看不覆盖 |

### 4.2 异常与边界处理矩阵

| 场景 | 处理位置 | 处理方式 | HTTP / 业务码 | 数据是否改变 |
| --- | --- | --- | --- | :---: |
| 服务商关闭退款 / 用户退款 | `Commerce` | 校验 `merchant.AllowRefund` / `merchant.AllowUserRefund` | `400/409`（`CommerceRefundDisabled` / `CommerceUserRefundDisabled`） | 否 |
| 超 30 天 / 驳回达上限 / 账户冻结 | `Commerce` | 前置检查 `PaidAt`、历史 `REJECTED` 计数、`account.Status` | `400/409`（`CommerceRefundWindowExpired` / `CommerceRefundLimitReached` / `CommerceAccountFrozen`） | 否 |
| 已支付未入账未满 60 秒且无异常码 | `Commerce` | 检查 `now.Sub(*order.PaidAt) < 60s && order.CreditFailureCode == ""` | `409`（`CommerceConflict` 或专用提示） | 否 |
| 审批通过但余额不足 | `Commerce` | `ApproveRefundReview` 校验余额，不足硬拒绝（绝不转 `NEEDS_REVIEW`） | `409`（`CommercePointsInsufficient`） | 否 |
| 双运营并发审批 / 与买家撤销撞车 | `Commerce` | `RowsAffected != 1` 时回读当前退款单态并返回明确冲突状态 | `409`（`CommerceRefundAlreadyHandled` / `CommerceConflict`） | 否 |
| 买家端访问非本人充值或他人收件箱 | `Commerce` / `Desk` | 严格绑定 `Actor.UserID` 过滤 | `404`（`CommerceNotFound`） | 否 |
| Desk / System 通知发送瞬间失败 | `Commerce` | 事务外发送失败记录错误并写入异步重试队列/后台扫描补投（依据 `blade_commerce_payment_refund` 未闭环状态补偿） | 不影响主接口 `200` 成功返回 | 主单成功 |

---

## 5. 后端详细设计（`go-blade`）

### 5.1 `pkg/xerr` 业务错误码规划

在 `pkg/xerr/commerce.go` 扩展连续区间并同步 `pkg/xerr/errors.go`（与 `TestCommerceGRPCMapping` 覆盖校验）：
- `CommerceRefundDisabled = 48222`（「当前支付服务商未开启退款功能」）
- `CommerceUserRefundDisabled = 48223`（「当前支付渠道暂不支持用户自助申请退款」）
- `CommerceRefundWindowExpired = 48224`（「已超过 30 天可申请退款期限」）
- `CommerceRefundLimitReached = 48225`（「该订单退款申请已达次数上限」）
- `CommerceRefundAlreadyHandled = 48226`（「该退款申请已被处理或买家已撤销，请刷新后查看」）

*(注：需核对与并行 `REQ-2026-041` 错误码区间是否相邻，实施 `P1-BE-01` 时顺取 `pkg/xerr/commerce.go` 当前末尾连续整数即可。)*

### 5.2 `services/commerce` 改造要点

1. **配置域（`internal/payment/configuration/merchant.go`, `models.go`）**：
   - `MerchantRecord` 增加 `AllowRefund bool`、`AllowUserRefund bool`。
   - `SavePaymentMerchant`：新建且未显式传或传 `false` 时落 `false`；校验若 `r.Channel == channel.Epay && (r.AllowRefund || r.AllowUserRefund)` 返回 `domain.Invalid()`；若 `!r.AllowRefund && r.AllowUserRefund` 返回 `domain.Invalid()`；更新时同步更新两列。
   - **重要兼容性警示**：`SavePaymentMerchantRequest` 为 `proto3` 普通 `bool` 字段，前端调用 `savePaymentMerchant` 切换 `enabled` 时必须显式带回商户当前 `allow_refund` 与 `allow_user_refund`，后端按请求值严格校验与落盘。
2. **充值域（`internal/payment/recharge/`）**：
   - **Query & 视图投影**：
     - `AdminRechargeOrder` 增加 `merchant_allow_refund`、`merchant_allow_user_refund`、`refund_block_reason`（运营直接发起禁用原因：`EPAY_UNSUPPORTED` / `MERCHANT_DISABLED`）。
     - `RechargeOrder` 增加买家安全派生字段：`user_refundable bool`、`user_refund_disabled_reason string`、`user_refund_ticket *UserRefundTicket`（仅含 `id`, `state`, `reason`, `review_note`, `revision`, `created_at`, `reviewed_at`, `refunded_at`, `cancelled_at` —— **不含任何商户号/通道/差额字段**）。
     - 计算 `user_refundable` 时实时结合：是否已付、是否超过 30 天、`merchant.AllowRefund && merchant.AllowUserRefund`、是否已有活跃退款单、驳回次数 `<1`、撤销次数 `<5`、账户是否正常、`credit_state == 'CREDITED'` 或 (`credit_state == 'PENDING'` 且满 60 秒或有 `credit_failure_code`)。
   - **买家申请 `ApplyMyRefund`**：
     - 校验输入、防刷计数、30 天边界、加锁 `recharge_order -> asset_account`。
     - `CREDITED`：若 `account.Available >= order.Points`，调用 `asset.HoldRechargeRefund` 写 `REFUND_HOLD` 并置 `hold_mode = "POINTS"`；否则置 `hold_mode = "NONE"`、`hold_entry_id = nil`。
     - `PENDING`：校验 `now.Sub(*order.PaidAt) >= 60*time.Second || order.CreditFailureCode != ""`，更新 `recharge_order.credit_state = "REFUND_HELD", next_credit_at = nil` 并置 `hold_mode = "CREDIT_PAUSE"`。
     - 统一插入 `state = "PENDING_REVIEW", initiator_type = "USER", revision = 1`。
     - 提交后异步触发运营通知（见 §5.4）。
   - **买家撤销 `CancelMyRefund`**：
     - 校验 `r.buyer_id = actor.user_id`、`state = 'PENDING_REVIEW'` 与 `revision` 匹配。
     - 若 `hold_mode == "POINTS"` 调用 `asset.RestoreRechargeRefund` 释放；若 `hold_mode == "CREDIT_PAUSE"` 恢复 `credit_state = "PENDING", next_credit_at = now`。
     - 更新 `state = 'CANCELLED', cancelled_at = now, revision = revision + 1`。
     - 提交后调用 `Desk.ResolveInboxByBiz` 归档运营通知。
   - **运营审核列表 `ListRefundReviews` & 一屏上下文 `GetRefundReviewContext`**：
     - 按 `DataScope` 关联 `recharge_order` 查询审核队列，支持状态筛选与待审核角标计数（`pending_count`）。
     - `GetRefundReviewContext` 返回：
       1. `AdminRechargeOrder` + 目标 `RechargeRefund`（含 `revision`）；
       2. 买家积分账户快照：`account_status`、`available_points`、`required_points`、`held_points`、`shortfall_points = max(0, order.points - held - available)`；
       3. `post_paid_orders`：查询 `r.buyer_id` 在 `blade_commerce_order` 中 `create_time >= recharge.paid_at` 的兑换订单列表，关联 `order_item`（含 `refundable`、`delivery_type`）、`delivery`（聚合最晚/最早 `first_viewed_at`、已查看份数）、`entitlement`（`first_downloaded_at`、`download_count`、`status`）及 `fulfillment_task`（状态），仅投影非敏感展示摘要（**绝不读取卡密密文**）。
   - **运营审批 `ApproveRefundReview` & `RejectRefundReview`**：
     - 加锁并校验 `state == 'PENDING_REVIEW' && revision == req.Revision`（不一致返回 `CommerceRefundAlreadyHandled`）。
     - **Approve**：检查 `merchant.AllowRefund`；若 `hold_mode == "NONE"`，强制校验 `account.Status == Active` 且 `asset.HoldRechargeRefund` 成功（失败则回滚事务并返回 `CommercePointsInsufficient` / `CommerceAccountFrozen`），更新 `hold_mode = "POINTS"`；更新 `state = 'PENDING', next_check_at = now, reviewed_by = actor, reviewed_at = now, review_note = req.Note, revision = revision + 1`。
     - **Reject**：必填 `reason`；释放 `REFUND_HOLD` 或恢复 `credit_state = 'PENDING'`；更新 `state = 'REJECTED', reviewed_by = actor, reviewed_at = now, review_note = req.Note, revision = revision + 1`。
     - 提交后调用 `Desk.ResolveInboxByBiz` 消运营红点 + `Desk.SendTargetedNotification` 通知买家本人。
   - **对账调整（`reconcile.go`）**：
     - `flagStalled` 修改条件为 `f.state IN ('NEEDS_REVIEW','PENDING','UNKNOWN','RESTORE_PENDING')`，排除 `PENDING_REVIEW`、`REJECTED`、`CANCELLED`。
3. **目录与留痕域（`internal/catalog/`, `internal/order/`, `internal/entitlement/`）**：
   - `SaveProduct` / `SaveOneStopProduct` / `GetProduct` / `ListShopProducts` / `GetShopProduct` 增加 `refundable`；`Redeem` 下单写入 `order_item.refundable`。
   - `order.Delivery` 在成功解密 `CARD` 并返回前执行原子更新：`UPDATE blade_commerce_delivery SET first_viewed_at = ? WHERE order_item_id = ? AND delivery_type = 'CARD' AND first_viewed_at IS NULL`。
   - `entitlement.Download` 在成功返回签名 URL 前执行原子更新：`UPDATE blade_commerce_entitlement SET download_count = download_count + 1, first_downloaded_at = COALESCE(first_downloaded_at, ?) WHERE id = ? AND status = 1`。

### 5.3 `services/system` 接收人解析设计

- 在 `api/proto/system/v1/system.proto` 新增机器 RPC `ResolveNotificationRecipients`：
  - 请求：`tenant_id`、`permission`（如 `"commerce:payment:refund"`）、预留可选 `target_dept_id` / `target_user_id`。
  - 授权：`rpc: { identity: MACHINE, callers: ["commerce", "desk"] }`。
  - 查询逻辑：验证租户有效（`status = 1 AND is_deleted = 0`），查询当前租户下有效用户（`blade_user.status = 1 AND is_deleted = 0`）中，其关联有效角色拥有对应 `blade_menu.action = permission` 的去重用户 ID 列表（同时包含具备超级管理员 `administrator` 角色的租户活跃用户）。

### 5.4 `services/desk` 定向收件箱与多运营消红点设计

- 新增机器 RPC（仅允许 `callers: ["commerce"]`）：
  1. `SendTargetedNotification`：接收 `tenant_id`、`recipient_user_ids[]`、`event_type`、`biz_type`、`biz_id`、`title`、`summary`、`action_url`、`action_status`。先查询 `blade_desk_notification_preference` 剔除显式关闭 `inbox_enabled = false` 的接收人；在事务中按 `ON CONFLICT (tenant_id, recipient_user_id, event_type, biz_type, biz_id) DO NOTHING` 幂等批量写入 `blade_desk_inbox` 并将新生成条目通过 `mq.ExecuteInTx` 写入 Outbox（主题 `blade.desk.inbox.pushed`）。
  2. `ResolveInboxByBiz`：接收 `tenant_id`、`biz_type`、`biz_id`、`handled_by`、`handled_by_name`、`handle_result`。事务内更新 `WHERE tenant_id = ? AND biz_type = ? AND biz_id = ? AND action_status = 'OPEN' AND is_deleted = 0` 为 `action_status = 'HANDLED', is_read = true, read_time = COALESCE(read_time, now)`，通过 `RETURNING recipient_user_id` 拿到受影响的运营 ID 集合，同事务写入 Outbox（主题 `blade.desk.inbox.resolved`）。
- 新增用户端 RPC（`access: AUTHENTICATED`，强制绑定当前登录人）：
  1. `ListMyInbox`：支持按 `action_status`（如 `'OPEN'` 待处理）与 `unread_only` 分页查询。
  2. `GetMyInboxSummary`：返回 `unread_count`、`open_action_count`。
  3. `MarkInboxRead`：支持单条 ID 或全部已读（仅更新 `recipient_user_id = actor`）。
  4. `GetNotificationPreferences` & `SaveNotificationPreference`：读写个人偏好开关。
- **通知投递保底机制**：Commerce 在退款事务外同步调用 `System` + `Desk`；为防止极端场景下进程崩溃或网络抖动漏通知，Commerce 后台 `worker.go` 增加低频扫描任务（或本地标志位/补偿），对创建时间在 24 小时内、仍为 `PENDING_REVIEW` 且尚未触发通知的记录幂等补发（因 `Desk` 具有 `uq_desk_inbox_idempotent` 唯一去重，补发完全安全无重复）。

### 5.5 `services/gateway` 路由、SSE 与限流

- 注册新增 HTTP 路由并同步更新 `api/openapi/openapi.yaml` 与 `deploy/rpc/policies.json`。
- 买家退款入口 `/blade-commerce/me/recharge/refund` 配置独立限流组 `payment-user-refund` 并透传 `Idempotency-Key`（`BYPASS_REPLAY`）。
- `services/gateway/internal/svc/servicecontext.go` 新增两个广播订阅者（`mq.WithBroadcast()`）：
  - `blade.desk.inbox.pushed`：遍历消息中的接收人列表调用 `SSEHub.SendToUser(tenantID, uid, sse.Event{Event: "inbox.message", Data: ...})`。
  - `blade.desk.inbox.resolved`：遍历受影响运营 ID 列表调用 `SSEHub.SendToUser(tenantID, uid, sse.Event{Event: "inbox.resolved", Data: ...})`。

---

## 6. API 与 Protobuf 契约汇总

| 服务 | RPC / 路径 | 方法 | 访问控制 | 核心变更摘要 |
| --- | --- | --- | --- | --- |
| `CommercePaymentService` | `/blade-commerce/payment/merchant/submit` | `POST` | `commerce:payment:settings:edit` | `SavePaymentMerchantRequest` / `PaymentMerchant` 新增 `allow_refund`, `allow_user_refund` |
| `CommercePaymentService` | `/blade-commerce/me/recharge/list` & `detail` | `GET` | `commerce:me:recharge` | `RechargeOrder` 新增 `user_refundable`, `user_refund_disabled_reason`, `user_refund_ticket` |
| `CommercePaymentService` | `/blade-commerce/me/recharge/refund` | `POST` | `commerce:me:recharge` + `payment-user-refund` 限流 | 新增 `ApplyMyRefund`（`Idempotency-Key` `BYPASS_REPLAY`） |
| `CommercePaymentService` | `/blade-commerce/me/recharge/refund/cancel` | `POST` | `commerce:me:recharge` | 新增 `CancelMyRefund` |
| `CommercePaymentService` | `/blade-commerce/payment/refund/review/list` | `GET` | `commerce:payment:recharge:view` | 新增 `ListRefundReviews`（返回分页记录与 `pending_count`） |
| `CommercePaymentService` | `/blade-commerce/payment/refund/review/detail` | `GET` | `commerce:payment:recharge:view` | 新增 `GetRefundReviewContext`（聚合充值、余额/差额、充值后消费订单与留痕） |
| `CommercePaymentService` | `/blade-commerce/payment/refund/review/approve` | `POST` | `commerce:payment:refund` | 新增 `ApproveRefundReview`（校验 `revision` 与余额硬通过） |
| `CommercePaymentService` | `/blade-commerce/payment/refund/review/reject` | `POST` | `commerce:payment:refund` | 新增 `RejectRefundReview`（校验 `revision` 与必填驳回理由） |
| `CommerceService` | 商品保存/列表/详情 & 订单列表/详情 | `GET/POST` | 同既有商品/订单权限 | 扩展 `refundable`、`first_viewed_at`、`first_downloaded_at`、`download_count` |
| `SystemService` | 内部 RPC `ResolveNotificationRecipients` | gRPC | `MACHINE` (`commerce`, `desk`) | 按租户与权限解析接收人 |
| `DeskService` | 内部 RPC `SendTargetedNotification` / `ResolveInboxByBiz` | gRPC | `MACHINE` (`commerce`) | 幂等写入收件箱与全员消红点 |
| `DeskService` | `/blade-desk/inbox/{list,summary,read,preferences}` | `GET/POST` | `AUTHENTICATED` | 个人工作台消息中心与订阅开关 |

---

## 7. 前端详细设计（`Saber`）

### 7.1 API 与 Pinia Store

- `src/api/commerce/payment.ts`：
  - 扩展 `PaymentMerchant`、`SaveMerchantInput`、`AdminRechargeOrder`、`RechargeOrder`、`RechargeRefund`、`RechargeRefundState`（增加 `'PENDING_REVIEW' | 'REJECTED' | 'CANCELLED'`）；
  - 新增 `applyMyRefund`、`cancelMyRefund`、`listRefundReviews`、`getRefundReviewContext`、`approveRefundReview`、`rejectRefundReview`。
- `src/api/desk/inbox.ts`（新增）：封装个人收件箱查询、未读汇总、标记已读、个人订阅偏好读写。
- `src/store/noticeRealtime.ts`：同一条 `/blade-desk/notice/stream` SSE 流监听分流三类事件：`notice.published`（公共公告）、`inbox.message`（个人实时弹窗 + 通知 `useInboxStore` 插入/递增）、`inbox.resolved`（通知 `useInboxStore` 移除 `OPEN` 待办并实时减少红点）。
- `src/store/inbox.ts`（新增）：管理 `unreadCount`、`openCount`、`items`、`preferences`；在 `subscribeAuthSession` 会话/租户切换或退出时彻底清空本地状态并重新拉取。

### 7.2 页面与组件改造清单

1. **服务商与商品不可退（`P1-FE-02`）**：
   - `payment-merchant-drawer.vue`：增加「允许退款」「允许用户退款」开关（`EPAY` 禁用且文案说明原因；关闭「允许退款」联动关闭并禁用「允许用户退款」）。
   - `payment-provider-hub.vue`：服务商能力矩阵徽章按真实实例配置反映退款状态。
   - **关键防错**：`payment-configuration.vue` 中的 `handleToggleMerchantEnabled` 调用 `savePaymentMerchant` 时**必须透传 `allow_refund: merchant.allow_refund, allow_user_refund: merchant.allow_user_refund`**，防止行内启停把退款开关误重置为 `false`！
   - `product-editor-drawer.vue`：增加 `refundable` 开关（新建默认 `false`）；`shop-product-card.vue`、`shop-redemption-modal.vue`、`orders-list.vue`、`order-detail-drawer.vue` 均使用语义化标签清晰告知「不支持退换」或「支持退换（需审核）」。
2. **买家端充值退款工单（`P1-FE-03`）**：
   - `recharge-dialog.vue`：充值记录卡片与订单详情增加通用工单进度条、条件满足时展示「申请退款」按钮（打开 `AppDialog size="sm"` 填写原因，使用 `sessionStorage` 幂等键防止断网重复提交）；`PENDING_REVIEW` 态展示「撤销申请」按钮；被驳回时在通用状态卡中展示 `review_note` 驳回理由。
3. **顶栏消息铃铛与工作台待办（`P1-FE-04`）**：
   - 新增 `src/page/index/top/top-inbox.vue`，挂载于 `src/page/index/user-actions.vue` 工具栏（使用 `el-badge` 展示未读数，点击打开 `DetailDrawer size="sm"`，内含「待处理」「全部通知」「订阅设置」三个分区，点击任意通知关闭抽屉并跳转 `action_url`）。
   - `src/views/wel/index.vue`：新增「我的待办与消息」面板展示最近未读/待处理通知并提供一键直达。
4. **运营端「退款审核」工作台（`P1-FE-05`）**：
   - `src/views/commerce/orders.vue`：新增第 3 个一级页签 `refund-review`（「退款审核」+ `pending_count` 角标），监听路由 `?tab=refund-review&refund_id=...` 自动切页并打开对应审核抽屉。
   - 新建 `refund-review-list.vue` 与 `refund-review-drawer.vue`（基于 `SearchPanel` + `ListPanel` + `ListPagination` + `DetailDrawer size="lg"` + `DetailSection` + `FieldValue`）：一屏呈现充值详情、积分余额与缺口警示条、充值后消费订单与卡密查看/资料下载留痕表（用 `<commerce-status-tag>` 标明不可退与已查看/下载风险）；余额不足时「审核通过」置灰并提示原因，驳回弹窗必填原因。
   - `recharge-orders.vue`：将原来仅判断 `channel === 'EPAY'` 禁用退款按钮升级为基于 `refund_block_reason` 区分「易支付不支持」与「服务商未开启退款功能」。

---

## 8. 安全、测试与发布方案

### 8.1 权限与安全检查

- `commerce:me:recharge` 仅可读写本人订单且不暴露商户/通道/内部缺口；`commerce:payment:refund` 严格走 `ResolveBusinessAccess` + DataScope；`SendTargetedNotification`/`ResolveInboxByBiz`/`ResolveNotificationRecipients` 仅限内网 `MACHINE` 身份与显式白名单 callers。
- 买家退款网关路由挂接 `payment-user-refund` 限流组防止刷工单。

### 8.2 测试验证矩阵

| 场景 | 层级 | 关键断言 |
| --- | --- | --- |
| 服务商双开关默认值与 `EPAY` 强制拦截 | 集成测试 + 前端审计 | 新建/存量默认全 `false`；`EPAY` 禁止开启；行内启停不覆盖退款开关 |
| 买家申请/撤销（余额充足、不足、未入账 60s） | PostgreSQL 集成测试 | 余额充足占分、不足留审、未入账暂停 `REFUND_HELD`、撤销恢复入账、30 天/重提 1 次拦截 |
| 运营审批通过/驳回 + 余额不足硬阻断 + 双运营并发 | PostgreSQL 并发测试 | 余额不足禁通过且不进 `NEEDS_REVIEW`；并发审批仅 1 人成功且返回处理人冲突 |
| 多运营定向通知 + 离线必达 + 单人闭环消红点 | Gateway + Desk + SSE E2E | 普通用户不可见；在线运营收弹窗；A 审批后 B 收到 `inbox.resolved` 红点实时减 1 |
| 前端样式、类型、i18n 与构建门禁 | Saber 脚本 | `type-check`、`style-audit`、`i18n-audit`、`test:i18n`、`build` 全绿 |

### 8.3 发布与回滚顺序

1. **发布顺序**：数据库迁移 `000020`（低峰维护窗口停写或滚动切新） → 发布 `System` & `Desk` → 发布 `Commerce`（同步 `postgres_manifest.json`） → 发布 `Gateway`（同步 `policies.json`） → 发布 `Saber`。
2. **回滚控制**：上线后如发现异常，无需回退数据库，第一时间在管理端保持或关闭商户 `allow_refund`/`allow_user_refund` 开关即可零副作用切断新申请与新审批，在途执行态继续由 Worker 兜底完结。

---

## 9. 变更记录

| 日期 | 版本 | 变更内容 | 原因 | 影响 | 修改人 |
| --- | --- | --- | --- | --- | --- |
| `2026-12-05` | `0.1` | 初稿：Phase 1 完整前后端及跨服务详细设计 | 配合 `REQ-2026-042` 与 `DB-REQ-2026-042` 作为 Phase 1 工单实现依据 | Commerce、Desk、System、Gateway、Saber | Antigravity |
