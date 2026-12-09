# REQ-2026-056 VPN 套餐等级、订阅全生命周期与存量认领隐藏

- **版本**：1.0
- **状态**：开发中（双仓代码开发、P0–P2 全量缺陷修复、双仓自动化门禁及隔离 PostgreSQL 18 实库端到端验收已全部通过；剩余联调环境浏览器手工冒烟）
- **涉及仓库与模块**：
  - `go-blade`：`api`、`services/vpn`、`services/commerce`、`services/gateway`、`scripts`、`deploy/sql/postgresql/migrations/000034_vpn_plan_tier_and_lifecycle.up.sql`
  - `Saber`：`src/views/vpn/`、`src/views/commerce/`、`src/api/vpn/`、`src/api/commerce/`

---

## 1. 业务目标与核心规则

1. **M1 存量认领隐藏与收权**：
   - 前端「VPN 账户」工作台与导航移除存量认领入口、按钮及交互弹窗。
   - 数据库 `000034` 迁移从 `blade_role_menu` 收回 `vpn:account:bind`（`id = 1123598815738681304` / `code = 'vpn_account_bind'`）角色菜单授权，同时保留 `blade_menu` 主记录及后端历史兼容能力。
2. **M2 后端套餐等级（`tier`）与订阅生命周期**：
   - **套餐分档 `tier`（`0..1000000`）**：`tier = 0` 不参与跨档升降，维持原有 `plan_conflict` 拦截；已配置 `tier > 0` 后支持同类多档位升档/降档裁决。
   - **同档续费次月两阶段幂等 `/reset`**：记录 `reset_pre_offset` 并在重启/超时重试期间防二次清零用户新周期流量，到期翻滚写入干净配额（不累加历史已用流量），同时封堵续期刚过 `starts_at` 尚未翻滚期间的竞态升档窗口（返回 `account_pending` 等待翻滚完毕）。
   - **升档残值折抵与 5 分钟报价锁**：按 `min(剩余时间比例, 剩余流量比例)` 纯整数计算源周期折抵；货架卡片试算使用 `preview_only=true` 只读估值（不落库报价单、无确认串），打开购买确认弹窗后再落库 5 分钟报价单 `blade_commerce_upgrade_quote`；并发双升档单槽竞争拦截（`48219`）；升档成功后锁定源单退单权限（`48240`），升档履约失败后解锁源单；链式升档按源升档单 `original_points`（原价）计算折抵；当租户关闭余额支付（`balance_pay_enabled = false`）时仍放行 `payable_points == 0` 的 0 元全额折抵升档；直付升档若回调时报价已过期则自动落入 `FALLBACK_CREDITED`（`QUOTE_EXPIRED`）转入站内余额。
   - **未生效续期 LIFO 回退与异步取消闭环**：存在未生效续期时升档拦截为 `48241`，须按后进先出（LIFO）尾序逐笔取消（违反返回 `48243`，待生效降档未取消先返回 `48244`）；Marzban 写超时进入 `CANCELLING`（`REFUND_PENDING`）后，VPN 补偿 Worker 缩回面板过期时间并置 `cancel_state = 2` + `failure_code = 'buyer_cancelled'`，履约 `fulfillment()` 按取消状态准确输出 `NotDelivered`（商城 `Worker` 亦兜底识别 `Delivered + CancelState: "cancelled"`），最终自动退回站内余额且幂等不重复退款。
   - **下周期降档预约与禁叠变更**：高档订购低档排在下周期生效（`downgrade_pending` / `48242` 期间禁止续费、升档及再次降档），支持从「我的订单」取消降档并原路退款；`CancelMyPendingDowngrade` 明确拦截商城订单来源的降档，仅允许取消非商城发放的降档预约，防止绕过订单退款；被升档替代的旧主订阅视图 `serviceExpiresAt` 按 `superseded_at` 返回。
   - **过期报价单治理**：新增部分索引 `ix_c_upgrade_quote_expired_cleanup` 并在商城履约 `Worker.Run` 内每小时有界分批删除过期超过 24 小时且未消费的报价单（保留 24h 宽限期以兼容延迟直付回调）。
3. **M3 前端全链路体验与 M4 发布闭环**：
   - Saber 套餐配置、`tier` 展示、商城折抵明细与 5 分钟倒计时、0 元全额折抵提交、「我的订阅」待生效降档卡片、`superseded`/`cancelled` 状态、「我的订单」LIFO/降档取消引导与 `48239`–`48245` 提示全部对齐。

---

## 2. 跨仓关联与验收基线

- 详细数据库架构约束、7 步发布顺序与分场景回滚策略见 `go-blade` 仓库 [vpn-plan-tier-and-lifecycle-rollout.md](../../../../go-blade/docs/database/vpn-plan-tier-and-lifecycle-rollout.md)。
- 自动化、PG 18 实库集成与联调手工冒烟记录见 [TEST-REQ-2026-056-vpn-plan-tier-and-lifecycle.md](../test/TEST-REQ-2026-056-vpn-plan-tier-and-lifecycle.md)。
