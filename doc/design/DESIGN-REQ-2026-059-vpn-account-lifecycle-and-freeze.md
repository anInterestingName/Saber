# DESIGN-REQ-2026-059：VPN 服务专属冻结、订阅吊销与受控删除详细设计

- **关联需求**：[REQ-2026-059](../requirements/REQ-2026-059-vpn-account-lifecycle-and-freeze.md)
- **数据库设计**：[DB-REQ-2026-059](../database/DB-REQ-2026-059-vpn-account-lifecycle-and-freeze.md)
- **测试文档**：[TEST-REQ-2026-059](../test/TEST-REQ-2026-059-vpn-account-lifecycle-and-freeze.md)
- **工程工单**：[plan.md](../../../go-blade/.scratch/vpn-account-lifecycle-and-freeze/plan.md)

---

## 1. 系统边界与总体流转

```mermaid
flowchart LR
    Admin["Saber 管理端"] -->|"state + reason / revoke / delete"| GW["Gateway"]
    User["Saber 用户自助 / 商城"] -->|"revoke-link / preview / checkout"| GW
    GW -->|"gRPC + 权限校验"| VPN["services/vpn"]
    GW -->|"gRPC"| COM["services/commerce"]
    COM -->|"prepareSubscription / PreviewPurchaseBatch"| VPN
    VPN -->|"frozen / freeze_reason / 软删释放槽位"| PG["PostgreSQL (blade_vpn_account)"]
    VPN -->|"缓存失效 & 24h 3次限流"| Redis["Redis"]
    VPN -->|"disabled/active/revoke_sub/delete"| Marzban["Marzban 面板"]
```

---

## 2. 核心时序设计

### 2.1 服务级冻结与无补延解冻

```mermaid
sequenceDiagram
    participant Op as 管理员 / Saber
    participant VPN as services/vpn
    participant DB as PostgreSQL
    participant Cache as Redis
    participant Panel as Marzban

    Note over Op,Panel: 冻结流程（不受 manual_write_enabled 与在途订阅阻塞）
    Op->>VPN: SubmitAccountChange(state, enabled=false, reason)
    VPN->>DB: tx(lockAccountOwner): frozen=1, freeze_reason=reason (保持 status=1)
    VPN->>Cache: 失效账户订阅链接缓存
    VPN->>Panel: PUT /api/user/{username} {status: "disabled"}
    VPN-->>Op: AccountView (frozen=true, freezeReason)

    Note over Op,Panel: 解冻流程（不补延到期时间）
    Op->>VPN: SubmitAccountChange(state, enabled=true)
    VPN->>Panel: inspectAccount 核验 created_at 与远端状态
    VPN->>DB: tx(lockAccountOwner): frozen=0, freeze_reason=''
    alt 远端未过期、未超流量且非 on_hold
        VPN->>Panel: PUT /api/user/{username} {status: "active"}
        VPN-->>Op: AccountView (frozen=false)
    else 远端已过期 / 超流量 / on_hold
        VPN-->>Op: AccountView (frozen=false, reason="expired_or_limited")
    end
```

### 2.2 双向订阅链接吊销

- **管理员吊销（`RevokeAccountSubscription`）**：校验 `vpn:account:state` -> `marzban.RevokeSubscription`（核验 `created_at` 与 `next_plan == null`，调用 `POST /api/user/{username}/revoke_sub`）-> 失效 Redis 订阅链接缓存 -> 返回 `AccountView`。
- **用户自助重置（`RevokeMySubscriptionLink`）**：校验 `vpn:subscription:self` + `vpn:subscription:link` -> 校验 `SelfLinkEnabled` -> 校验 `!account.isFrozen()`（命中返 `48601`）-> 校验 24 小时内最多 3 次限流（超限返 `48603`）-> `marzban.RevokeSubscription` -> 失效缓存 -> 返回 `SubscriptionLink`。
- **安全日志要求**：严禁向结构化日志、错误详情或 Tracing 属性输出 `subscription_url` 明文。

### 2.3 受控账户删除与幽灵清理

```mermaid
flowchart TD
    Start["POST /blade-vpn/accounts/manage/delete (vpn:account:delete)"] --> Guard{"事务 lockAccountOwner 四重守卫"}
    Guard -->|"任一阻塞项命中"| Reject["返回 48602 VPNAccountDeleteBlocked"]
    Guard -->|"全部通过"| PreFreeze["同事务先置 frozen=1 并失效订阅缓存"]
    PreFreeze --> Inspect["Marzban inspectAccount 核验 created_at"]
    Inspect -->|"404 不存在"| Cleanup["进入本地最终清理"]
    Inspect -->|"created_at 不一致"| Mismatch["不发送 DELETE (记录同名冲突告警)"] --> Cleanup
    Inspect -->|"身份一致"| RemoteDel["DELETE /api/user/{username}"] --> Cleanup
    Cleanup --> FinalTx["tx(lockAccountOwner): releaseExpiredSubscription + 软删 is_deleted=1 + 失效缓存"]
```

---

## 3. 接口与错误码契约

### 3.1 `VPNService` 接口摘要

| RPC / 端点 | 权限码 | 请求与响应关键变更 | 说明 |
| :--- | :--- | :--- | :--- |
| `ListAccounts` | `vpn:account:list` | `status` 支持 `"frozen"`；`AccountView` 新增 `frozen`, `freeze_reason` | 通过 `idx_vpn_account_frozen` 直查本地冻结记录 |
| `SubmitAccountChange` | `vpn:account:state`（等） | `AccountChangeRequest` 新增 `reason`（`<= 200` 字符） | `state` 解除 `manual_write_enabled` 限制；冻结不受在途任务阻塞 |
| `ListMySubscriptions` | `vpn:subscription:self` | `SubscriptionView` 新增 `freeze_reason` | 冻结时投影 `state = "disabled"` 并下发 `freeze_reason` |
| `RevokeAccountSubscription` | `vpn:account:state` | `POST /blade-vpn/accounts/manage/revoke` | 管理员吊销订阅链接，不受 `manual_write_enabled` 限制 |
| `RevokeMySubscriptionLink` | `vpn:subscription:self` + `vpn:subscription:link` | `POST /blade-vpn/subscriptions/mine/revoke-link` | 需启用 `SelfLinkEnabled` 且账户未冻结；24h 上限 3 次 |
| `DeleteAccount` | `vpn:account:delete` | `POST /blade-vpn/accounts/manage/delete` | 受控删除与幽灵清理，不受 `manual_write_enabled` 限制 |

### 3.2 统一错误码定义（`pkg/xerr`）

| 错误码 | 常量 | gRPC 状态 | 文案语义 |
| :--- | :--- | :--- | :--- |
| `48246` | `CommerceVPNAccountFrozen` | `FailedPrecondition` | 当前 VPN 账户已被冻结，暂不可购买或续期 VPN 商品 |
| `48601` | `VPNAccountFrozen` | `FailedPrecondition` | 当前 VPN 账户已被冻结，操作已拦截 |
| `48602` | `VPNAccountDeleteBlocked` | `FailedPrecondition` | 账户存在生效订阅或在途操作，暂不可删除 |
| `48603` | `VPNLinkRevokeRateLimited` | `ResourceExhausted` | 24 小时内重置订阅链接次数已达上限，请稍后再试 |

---

## 4. 四张工单实施分解

| 工单号 | 仓库 | 负责人定位 | 关键交付与边界 |
| :--- | :--- | :--- | :--- |
| [BE-01](../../../go-blade/.scratch/vpn-account-lifecycle-and-freeze/issues/backend/BE-01-db-migration-xerr-and-proto.md) | `go-blade` | 契约与底座 | 迁移 `000039`、错误码 `48246` / `48601`–`48603`、`vpn.proto` 与权限/策略/OpenAPI 桩生成、`migrateverify` |
| [BE-02](../../../go-blade/.scratch/vpn-account-lifecycle-and-freeze/issues/backend/BE-02-vpn-freeze-revoke-delete-gateway-commerce-and-pg.md) | `go-blade` | 服务实现与 PG 验证 | Marzban `RevokeSubscription`/`DeleteAccount`、冻结全链路与 Worker 守卫、吊销限流、受控删除/幽灵清理、Gateway/Commerce 映射、`docs/vpn-panel.md`、PG 18 集成与 `check.ps1 -Race` |
| [FE-01](../../../go-blade/.scratch/vpn-account-lifecycle-and-freeze/issues/frontend/FE-01-vpn-admin-freeze-revoke-delete-ui.md) | `Saber` | 管理端 UI | VPN API 类型扩展、双语词条、状态标签对齐、`frozen` 筛选、冻结原因弹层、详情冻结展示、吊销与受控删除按钮/确认 |
| [FE-02](../../../go-blade/.scratch/vpn-account-lifecycle-and-freeze/issues/frontend/FE-02-vpn-self-service-commerce-and-gates.md) | `Saber` | 用户端、商城与门禁 | `my-subscriptions.vue` 冻结提示与操作禁用、自助重置链接及 `48603` 提示、商城 `48246` 冻结拦截提示、Vitest 单测与全套构建审计门禁 |
