# DESIGN-REQ-2026-060：VPN 账户统一编辑调账与强制删除闭环详细设计

- **关联需求**：[REQ-2026-060](../requirements/REQ-2026-060-vpn-account-admin-edit-and-force-delete.md)
- **数据库设计**：不涉及（复用 `000001`–`000039` 既有表结构、索引与按钮权限种子）
- **测试文档**：[TEST-REQ-2026-060](../test/TEST-REQ-2026-060-vpn-account-admin-edit-and-force-delete.md)
- **工程工单**：[plan.md](../../../go-blade/.scratch/vpn-account-admin-edit-and-force-delete/plan.md)

---

## 1. 系统边界与总体流转

```mermaid
flowchart LR
    Admin["Saber 管理端（统一编辑 / 高危删除弹窗）"] -->|"manage/update · manage/reset-usage · manage/delete(force)"| GW["Gateway"]
    User["Saber 用户端 / 商城"] -->|"mine · cancel-order"| GW
    GW -->|"gRPC + 动态字段权限校验"| VPN["services/vpn"]
    GW -->|"gRPC"| COM["services/commerce"]
    COM -->|"CancelFulfillment"| VPN
    VPN -->|"双写配额 / 平移时间轴 / 重置基线 / 终止订阅与软删"| PG["PostgreSQL"]
    VPN -->|"失效 sub_link 缓存"| Redis["Redis"]
    VPN -->|"PUT user · POST /reset · DELETE user"| Marzban["Marzban 面板"]
```

---

## 2. 核心时序设计

### 2.1 统一编辑调账与多期时间轴平移（`POST /blade-vpn/accounts/manage/update`）

```mermaid
sequenceDiagram
    participant Op as 管理员 / Saber
    participant GW as Gateway
    participant VPN as services/vpn
    participant DB as PostgreSQL
    participant Panel as Marzban

    Op->>VPN: GetAccount(id) 打开编辑弹窗
    VPN-->>Op: AccountView (snapshot + subscription + lifecycle 漂移/排期摘要)
    Op->>GW: POST /blade-vpn/accounts/manage/update
    GW->>GW: 按携带字段校验 state / quota / expiry 权限
    GW->>VPN: SubmitAccountChange(action="update")
    VPN->>DB: tx(lockAccountOwner): detectAccountInFlightBlock + 平移边界校验 + 写 operation(queued)
    Note over VPN,Panel: 若包含冻结(enabled=false)，同事务先置 frozen=1 并失效 sub_link
    VPN->>Panel: PUT /api/user/{username} (原子提交 status / data_limit / expire / no_reset)
    Panel-->>VPN: 返回最新快照
    VPN->>DB: tx(lockAccountOwner): CAS operation->configured + 双写活跃周期 quota_bytes / 整体平移订阅与续费降档时间轴
    VPN-->>Op: AccountOperation (configured)
```

### 2.2 管理员立即重置流量（`POST /blade-vpn/accounts/manage/reset-usage`）

1. 校验 `vpn:account:quota`、`AccountManualWriteEnabled`、`detectAccountInFlightBlock == ""`。
2. 调用 `marzban.Client.ResetAccountUsage(ctx, username, remoteCreatedAt)` 核验身份与 `next_plan == null` 后发送 `POST /api/user/{username}/reset`。
3. 在 `lockAccountOwner` 事务内：若存在未到期有效主订阅，定位当前活跃流量周期并将 `usage_baseline` 清零。
4. 失效 `sub_link` 缓存并返回刷新后的 `AccountView`。

### 2.3 分级强制删除与跨服务防退款（`POST /blade-vpn/accounts/manage/delete`）

```mermaid
flowchart TD
    Start["POST /blade-vpn/accounts/manage/delete (accountId, force)"] --> Guard{"tx(lockAccountOwner): detectAccountInFlightBlock"}
    Guard -->|"存在并发写任务"| Err48602["返回 48602 (精确硬阻断原因)"]
    Guard -->|"无并发写任务"| CheckSub{"存在未到期订阅/续费/未来降档?"}
    CheckSub -->|"是 且 !force"| Err48604["返回 48604 (唤起输入账户名高危确认)"]
    CheckSub -->|"否 或 force=true"| PreFreeze["同事务先置 frozen=1 + 失效 sub_link 缓存"]
    PreFreeze --> Remote["事务外: inspectAccount 核验 created_at -> DELETE (或 404/幽灵跳过)"]
    Remote -->|"远端网络/面板失败"| FailKeep["返回 503 (保留冻结态，可重试)"]
    Remote -->|"deleted / not_found / identity_mismatch_skipped"| Phase3["Phase 3 tx(lockAccountOwner):<br/>1) 终止主订阅与续费 cancel_state=2, reason='admin_account_deleted', holds_slot=0, traffic_next_attempt=NULL<br/>2) 终止未来降档 status=6, cancel_state=2, holds_slot=0, next_attempt=NULL<br/>3) releaseExpiredSubscription + 软删 blade_vpn_account(is_deleted=1)"]
    Phase3 --> Done["失效缓存 + 审计日志 + 返回 terminatedSubscriptions"]
```

- **商城退单防漏洞**：若用户随后在商城对已随管理员强删终止的续费/降档订单发起 `CancelMyVPNOrder`，VPN `CancelFulfillment` 检查 `row.CancelState == cancelCancelled && row.CancelReason == "admin_account_deleted"` 后返回 `CancelStatusRejected (FailureCode: "account_deleted")`，商城映射为 `48247` 并拒绝退回积分。

---

## 3. 接口与错误码契约

| 接口 / 错误码 | 变更点 | 权限 / 语义 |
| :--- | :--- | :--- |
| `POST /blade-vpn/accounts/manage/update` | 新增 `SubmitAccountChange` 绑定（`action="update"`） | 按携带字段动态校验 `state` / `quota` / `expiry` |
| `POST /blade-vpn/accounts/manage/reset-usage` | 新增 `ResetAccountUsage` RPC | `vpn:account:quota`（受 `manual_write_enabled` 门控） |
| `POST /blade-vpn/accounts/manage/delete` | 请求新增 `force`；响应新增 `terminatedSubscriptions` | `vpn:account:delete`（不受 `manual_write_enabled` 门控） |
| `AccountView.lifecycle` | 新增 `AccountLifecycleSummary` | 透出排期、漂移标志 `expiryDrifted` 与在途硬阻断码 |
| `SubscriptionView.cancelReason` | 新增 `cancel_reason` 字符串 | 透传 `admin_account_deleted` 供用户端展示 |
| `48602` / `48604` / `48247` | 错误码分层 | `48602` 并发任务硬阻断；`48604` 需强确认；`48247` 账户已删禁退费 |

---

## 4. 六张工单实施分解

| 工单号 | 仓库 | 定位 | 关键交付与边界 |
| :--- | :--- | :--- | :--- |
| [BE-01](../../../go-blade/.scratch/vpn-account-admin-edit-and-force-delete/issues/backend/BE-01-xerr-and-proto-contracts.md) | `go-blade` | 契约与错误码 | `48247` / `48604` / `48602`、`vpn.proto` 扩展与 Gateway/OpenAPI/RPC 策略代码生成 |
| [BE-02](../../../go-blade/.scratch/vpn-account-admin-edit-and-force-delete/issues/backend/BE-02-vpn-unified-edit-dual-write-and-reset-usage.md) | `go-blade` | 编辑双写与重置 | `marzban.ChangeAccount` 联合重激活、共享在途守卫、`update` 双写与多期时间轴平移、`ResetAccountUsage` |
| [BE-03](../../../go-blade/.scratch/vpn-account-admin-edit-and-force-delete/issues/backend/BE-03-vpn-force-delete-commerce-guard-gateway-and-pg.md) | `go-blade` | 强删与跨服务守卫 | `force=true` 三阶段收尾、`CancelFulfillment`/`Commerce` 拦截 `48247`、Gateway VO、文档与 PG 18 集成验收 |
| [FE-01](../../../go-blade/.scratch/vpn-account-admin-edit-and-force-delete/issues/frontend/FE-01-vpn-api-i18n-and-error-passthrough.md) | `Saber` | API、词条与详情 | VPN API 类型升级、`48247`/`48604` 双语词条、报错精准透传、详情抽屉漂移与排期提示 |
| [FE-02](../../../go-blade/.scratch/vpn-account-admin-edit-and-force-delete/issues/frontend/FE-02-vpn-admin-unified-edit-and-force-delete-ui.md) | `Saber` | 管理端交互重构 | 统一「编辑账户」弹窗（含重置流量/漂移校准）与输入账户名高危强制删除弹窗 |
| [FE-03](../../../go-blade/.scratch/vpn-account-admin-edit-and-force-delete/issues/frontend/FE-03-self-service-commerce-feedback-and-gates.md) | `Saber` | 用户端、商城与门禁 | 用户订阅终止说明、商城 `48247` 提示、Vitest 单测与 Saber 全量构建审计门禁 |
