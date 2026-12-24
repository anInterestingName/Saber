# 导航栏用户头像区域余额展示与全站余额实时同步详细设计文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 功能/模块 | `Saber`（`src/utils/money.ts`、`src/views/commerce/money.ts`、`src/store/myAsset.ts`、`src/utils/workspaceView.ts`、`src/page/index/user-actions.vue`、`src/styles/{top,sidebar,media}.scss`、`src/lang/locales/{zh-cn,en}/layout.ts`、`src/views/wel/index.vue`、`src/views/commerce/{shop,my-assets}.vue`、`src/views/vpn/my-subscriptions.vue`） |
| 设计编号 | `DESIGN-REQ-2026-061` |
| 文档版本 | `0.3` |
| 关联需求 | [REQ-2026-061](../requirements/REQ-2026-061-nav-user-balance-display.md) |
| 关联测试 | [TEST-REQ-2026-061](../test/TEST-REQ-2026-061-nav-user-balance-display.md) |
| 关联数据库设计 | 不涉及（复用既有 `GET /blade-commerce/me/assets` 接口与表结构） |
| 目标状态 | 开发中（`FE-01`~`FE-04` 已实现并通过全套自动化门禁，待手工验收） |
| 设计负责人 | Antigravity |
| 评审人 | 前端 / 产品 / 测试（待指定） |
| 最后更新日期 | `2026-12-23` |

---

## 2. 设计摘要与范围

### 2.1 设计摘要

本设计面向 Saber 既有主布局壳层与余额接口，采用**纯前端零后端变更**方式实现「方案 A」导航栏余额展示与全站余额实时同步。核心由四部分组成：
1. 将纯 BigInt 金额格式化函数下沉至 `src/utils/money.ts`，保持 `src/views/commerce/money.ts` 兼容导出，避免布局层反向依赖业务视图目录；
2. 新建 `useMyAssetStore`（`src/store/myAsset.ts`），集中管理个人余额账户、单飞去重、短 TTL 缓存、会话纪元隔离及 SSE `payment.updated` / `resync` / 重连刷新；
3. 改造 `src/page/index/user-actions.vue` 与对应 SCSS，在 `mix` / `top` 顶栏、`side` 展开态（底部独立余额条）与折叠态（`32×32` 钱包图标 + Tooltip）、移动端（`480px–992px` 紧凑胶囊、`< 480px` 仅下拉）及统一头像下拉菜单中落地余额展示与快捷操作；
4. 收口 `wel/index.vue`、`shop.vue`、`my-assets.vue`、`vpn/my-subscriptions.vue` 的余额读写与变动刷新，并在 `my-assets.vue` 支持 `?action=recharge` 一次性直达打开充值弹窗。

### 2.2 关键决策 (`DEC-001` ~ `DEC-006`)

| 编号 | 决策 | 原因 | 影响 |
| --- | --- | --- | --- |
| `DEC-001` | 将纯 BigInt 金额工具下沉至 `src/utils/money.ts`，原 `src/views/commerce/money.ts` 保留 `export * from '@/utils/money'` | 避免 `src/page/index/` 或 `src/store/` 反向依赖 `src/views/commerce/`，同时对现有全部商业页面零破坏 | `src/utils/money.ts`（新）、`src/views/commerce/money.ts` |
| `DEC-002` | 新建 `src/store/myAsset.ts`（`useMyAssetStore`），实现 `sessionEpoch` + `requestSeq` 防串号、`inFlight` 并发去重、`5000ms` TTL、订阅 `subscribeAuthSession` 清理、`useRealtimeStore()` 订阅（`payment.updated` 按 `buyer_id` 过滤、`resync`、`connected` 且 `reconnect === true`），并暴露 `syncFromAccount(account)` 供已有页面零开销回写（不做脱敏遮罩、不新增任何 `localStorage` 键） | 彻底解决 `wel`/`shop`/`my-assets` 各自请求互不同步问题，同时避免顶栏与侧栏双挂载产生重复请求及切账号串号 | `src/store/myAsset.ts`（新）、`src/views/{wel,commerce,vpn}/*` |
| `DEC-003` | 将门控收敛为纯函数 `shouldShowNavBalance({ permission, authorizedPaths })`，直接返回 `hasAuthorizedRoute(permission, authorizedPaths, 'commerce:me:assets', '/commerce/my-assets')` | 不区分普通用户或管理员视角，但仍严格要求精确权限码与路由双重命中、零 `isAdmin` 或通配符穿透 | `src/utils/workspaceView.ts`、`src/page/index/user-actions.vue` |
| `DEC-004` | `user-actions.vue` 方案 A 结构改造：`placement === 'sidebar'` 下将工具与头像包入 `.nav-user-actions__bar`，将独立余额条 `.nav-user-actions__balance` 置于其正上方（不满足门控时零 DOM 渲染，原布局零变化）；折叠态自动收拢为居中 `32×32` 钱包图标按钮 + `el-tooltip`；图标统一复用 `@element-plus/icons-vue`（`Wallet`、`ArrowRight`、`Plus`、`Tickets`） | 保持原侧栏底栏 `[头像+昵称]` + 工具图标单行间距不挤压；符合 `AGENTS.md` 不手写重复 SVG 规范 | `src/page/index/user-actions.vue`、`src/styles/{top,sidebar,media}.scss` |
| `DEC-005` | `my-assets.vue` 新增识别 `?action=recharge` 一次性 query 参数：等待账户加载完成后，仅当 `canRecharge && !accountFailed && account !== null && !(account.id && account.status !== 1)` 时打开新充值弹窗（若冷启动同时带 `recharge_id` 则跳过旧订单抢弹，若弹窗已开则经 `false → true` 重置脉冲并配合 `resettingRechargeDialog` 守卫防 `router.replace` 竞态）并立即清理 `action`（及打开新充值时的 `recharge_id`） | 形成头像下拉「去充值」完整闭环，同时避免刷新浏览器后重复弹出充值窗、冻结态（`status=2`/`0` 等非 `1`）越权拉起或旧订单详情劫持 | `src/views/commerce/my-assets.vue` |
| `DEC-006` | 严格遵循 `style-audit` 零新增例外红线：样式全部复用既有 `--saber-*` 语义 Token，显式适配 `html[data-sidebar-tone='dark']` 深色侧栏，不触碰 `src/styles/theme/` 封闭目录 | 确保浅色、暗黑、7 组预设色与深色侧栏均通过 `UI001`–`UI023` 静态门禁 | `src/styles/{top,sidebar,media}.scss` |

### 2.3 改动范围

| 层级 | 改动内容 | 不涉及内容 |
| --- | --- | --- |
| 后端 | 无 | `go-blade` 全部服务、Proto 与 SSE |
| 前端 | `src/utils/money.ts`、`src/views/commerce/money.ts`、`src/store/myAsset.ts`、`src/utils/workspaceView.ts`、`src/page/index/user-actions.vue`、`src/styles/{top,sidebar,media}.scss`、`src/lang/locales/{zh-cn,en}/layout.ts`、`src/views/wel/index.vue`、`src/views/commerce/{shop,my-assets}.vue`、`src/views/vpn/my-subscriptions.vue` | `src/styles/theme/`、`src/router/dynamic-router.ts`、`src/page/index/top/top-menu.vue`、`src/page/index/sidebar/index.vue` |
| 数据库 | 无 | 迁移脚本与表结构 |
| 测试与文档 | `scripts/nav-user-balance.test.mjs`（新，10 组用例）、补齐 `scripts/browser-session.test.mjs` 及另外 13 份既有 `scripts/*.test.mjs` 重导出/依赖 mock（零断言弱化）、`doc/test/TEST-REQ-2026-061-nav-user-balance-display.md`（新） | 不修改 `scripts/style-audit.config.mjs` 与 baseline |

---

## 3. 总体设计

### 3.1 架构图

~~~mermaid
flowchart TB
    API["GET /blade-commerce/me/assets"]
    RT["useRealtimeStore<br/>payment.updated / resync / connected(reconnect)"]
    AUTH["session.ts<br/>subscribeAuthSession"]
    USER["useUserStore<br/>permission / menuAll / isAdmin"]
    WV["workspaceView.ts<br/>shouldShowNavBalance + hasAuthorizedRoute"]
    STORE["useMyAssetStore<br/>account / loading / failed<br/>inFlight / 5s TTL / sessionEpoch / syncFromAccount"]

    subgraph Shell["主布局导航 (user-actions.vue)"]
        TOP["mix / top 顶栏<br/>紧凑余额胶囊"]
        SIDE["side 侧栏 (方案 A)<br/>展开独立条 / 折叠 32×32 钱包"]
        MOB["移动端 ≤992px<br/>480~992px 胶囊 / <480px 仅下拉"]
        DD["统一头像下拉菜单<br/>余额概览 / 状态 / 去充值 / 明细"]
    end

    subgraph Pages["业务页面联动"]
        WEL["wel/index.vue<br/>回写 & 读取余额"]
        SHOP["commerce/shop.vue<br/>兑换/充值/直付后 refresh"]
        ASSETS["commerce/my-assets.vue<br/>回写 & ?action=recharge 一次性弹窗"]
        VPN["vpn/my-subscriptions.vue<br/>取消订单退款后 refresh"]
    end

    API --> STORE
    RT -->|buyer_id 校验 / resync| STORE
    AUTH -->|登出 / 切租户清空| STORE
    USER --> WV
    WV -->|门控| Shell
    STORE --> TOP & SIDE & MOB & DD
    WEL & SHOP & ASSETS & VPN <--> STORE
~~~

### 3.2 组件职责

| 组件 / 文件 | 职责 | 输入 | 输出 |
| --- | --- | --- | --- |
| `src/utils/money.ts` | 纯 BigInt 金额解析与人民币格式化 | 整数「分」字符串/数字/BigInt | 格式化文本（如 `¥128.50`） |
| `src/views/commerce/money.ts` | 既有路径兼容重导出 | — | `export * from '@/utils/money'` |
| `src/store/myAsset.ts` | 共享余额状态、请求去重/TTL/防串号、SSE 订阅 | `getMyAsset(true)`、realtime 事件、业务回写 | `account`、`loading`、`failed`、`displayAmount`、`ensureLoaded`、`refresh`、`syncFromAccount` |
| `src/utils/workspaceView.ts` | 新增 `shouldShowNavBalance` 门控纯函数 | `{ permission, authorizedPaths }` | `boolean` |
| `src/page/index/user-actions.vue` | 渲染三导航模式余额入口与头像下拉概览区 | `placement`、`myAssetStore`、`userStore`、`commonStore` | 路由跳转（`/commerce/my-assets`、`?action=recharge`） |
| `src/views/commerce/my-assets.vue` | 处理 `?action=recharge` 一次性触发与余额回写 | 路由 query、`canRecharge`、`account` | 自动拉起充值弹窗并清理 query、同步最新余额至 Store |
| `src/views/wel/index.vue`、`shop.vue`、`vpn/my-subscriptions.vue` | 业务读取回写与资金变动后主动刷新 Store | 现有业务响应 | 调用 `syncFromAccount` / `refresh({ force: true })` |

### 3.3 新增依赖

不适用（全部能力由现有 Vue 3、Pinia 4、Element Plus 与 `@element-plus/icons-vue` 覆盖）。

---

## 4. 核心流程设计

### 4.1 技术流程图

~~~mermaid
sequenceDiagram
    actor User as 用户
    participant UA as user-actions.vue
    participant Store as useMyAssetStore
    participant API as /blade-commerce/me/assets
    participant RT as useRealtimeStore
    participant Page as shop.vue / my-assets.vue

    User->>UA: 进入主布局（mix/top/side/mobile）
    UA->>Store: ensureLoaded()
    Note over Store: 检查 shouldShowNavBalance<br/>5s TTL 内或 inFlight 时直接复用
    Store->>API: GET (silentError: true)
    API-->>Store: Account { id, available, status }
    Store-->>UA: 渲染胶囊/侧栏条/折叠图标/下拉概览

    User->>Page: 在商城兑换或充值成功
    Page->>Store: refresh({ force: true }) 或 syncFromAccount(account)
    Store-->>UA: 顶栏/侧栏/下拉余额即时更新

    RT-->>Store: payment.updated (buyer_id 匹配本人或为空)
    Store->>API: GET (force, silentError: true)
    API-->>Store: 最新 Account
    Store-->>UA: 跨页/跨标签页同步更新

    User->>UA: 退出登录 / 切换租户
    UA-->>Store: subscribeAuthSession 回调
    Store->>Store: sessionEpoch++ & 清空 account/failed/loadedAt
~~~

### 4.2 异常与边界流程

| 场景 | 处理位置 | 处理方式 | HTTP/错误码 | 数据是否改变 |
| --- | --- | --- | --- | :---: |
| 未授权（缺权限码或路由） | `shouldShowNavBalance` | 不渲染任何余额 DOM，不调用 `ensureLoaded` | 无请求 | 否 |
| 接口失败 / 断网 | `useMyAssetStore` | 传 `silentError: true`，捕获异常设 `failed = true`；保留既有 `account` 不清零；不弹全局 Toast | 任意非 2xx / 网络异常 | 否 |
| 账户未开户 | `user-actions.vue` | `!account.id` 展示 `¥0.00` 与中性「未开户」徽标 | 200 | 否 |
| 账户已冻结 | `user-actions.vue` / `my-assets.vue` | `status !== 1` 入口切危险警示态，下拉禁用「去充值」，`?action=recharge` 拦截弹窗 | 200 | 否 |
| 会话切换 / 登出竞态 | `useMyAssetStore` | `sessionEpoch` 与 `requestSeq` 双重校验，丢弃过期响应 | 无 | 否 |
| `payment.updated` 非本人 | `useMyAssetStore` | 比对当前用户 `userId`（`buyer_id` 非空且不相等时直接忽略） | 无 | 否 |

### 4.3 事务、并发与幂等

- **并发去重**：`useMyAssetStore` 维护 `inFlight: Promise<Account | null> | null` 与 `inFlightEpoch`；同一会话周期内并发调用 `ensureLoaded()` 复用同一个 Promise。
- **TTL 控制**：`CACHE_TTL_MS = 5000`；非强制调用在 `Date.now() - lastFetchedAt < 5000` 时直接返回缓存。
- **防串号**：与 `src/store/inbox.ts` 保持一致，通过 `subscribeAuthSession` 监听 `generation` 与 `tenantId` 变化，变更时立即 `reset()` 并递增 `sessionEpoch`。

---

## 5. 后端设计

不适用（本需求完全复用既有后端接口与实时事件，无任何后端变更）。

---

## 6. API 契约

### 6.1 复用接口清单

| 方法 | 路径 | 用途 | 权限要求 | 变更类型 |
| --- | --- | --- | --- | --- |
| `GET` | `/blade-commerce/me/assets` | 查询本人积分/余额账户（无账户返回 `available: "0"`，不自动开户） | `commerce:me:assets` | 复用（无变更） |
| `SSE` | `payment.updated` / `resync` / `connected` | 充值到账、退款状态变化、重连补查触发余额刷新 | 当前登录会话 | 复用（无变更） |

### 6.2 响应结构（既有 `Account`）

```json
{
  "id": "1782390182301",
  "available": "12850",
  "status": 1
}
```

- `available` 为整数「分」字符串，前端使用 `formatBalanceMoney()` 按 BigInt 原样格式化（如 `12850` → `¥128.50`，`12845000` → `¥128450.00`）。
- `id` 为空字符串或缺失表示未开户；`status === 1` 为正常，其他值按已冻结处理。

---

## 7. 前端设计

### 7.1 `useMyAssetStore` 接口契约（`src/store/myAsset.ts`）

- **核心状态**：
  - `account: Ref<Account | null>`
  - `loading: Ref<boolean>`
  - `failed: Ref<boolean>`
  - `isFrozen: ComputedRef<boolean>`（`Boolean(account.value?.id && account.value.status !== 1)`）
  - `isUnopened: ComputedRef<boolean>`（`Boolean(account.value && !account.value.id)`）
  - `displayAmount: ComputedRef<string>`（`account.value ? formatBalanceMoney(account.value.available) : '—'`）
- **核心动作**：
  - `startRealtimeSync()`：幂等绑定 `subscribeAuthSession` 与 `useRealtimeStore()`（`payment.updated`、`resync`、`connected` 且 `reconnect === true`），同时维护 `stopRealtimeSync()`（完整卸载会话与事件监听）与 `deactivate()`（仅解除 SSE 事件监听并 `reset()`，保留 `subscribeAuthSession`，供同会话权限撤销时调用）。
  - `ensureLoaded(options?: { force?: boolean }): Promise<Account | null>`：无权限或未登录直接返回 `null`；非强制且 TTL 内直接返回；并发复用 `inFlight`。
  - `refresh(): Promise<Account | null>`：等价于 `ensureLoaded({ force: true })`。
  - `syncFromAccount(next: Account | null)`: 供业务页拉取成功后回写最新 `account`、`failed = false`、`lastFetchedAt = Date.now()`。
  - `reset()`：递增 `sessionEpoch`、重置 `inFlight`、`account = null`、`failed = false`、`loading = false`、`lastFetchedAt = 0`。

### 7.2 门控函数（`src/utils/workspaceView.ts`）

```ts
export const shouldShowNavBalance = (input: {
  permission?: PermissionMap | null;
  authorizedPaths: ReadonlySet<string>;
}): boolean =>
  hasAuthorizedRoute(
    input.permission,
    input.authorizedPaths,
    'commerce:me:assets',
    '/commerce/my-assets'
  );
```

> 说明：不区分普通用户或管理员视角，但仍严格要求精确权限码 `commerce:me:assets` 与 `/commerce/my-assets` 路由双重命中，零 `isAdmin` 或通配符穿透。

### 7.3 布局与样式设计（方案 A）

1. **DOM 结构（`src/page/index/user-actions.vue`）**：
   - `placement === 'header'`（覆盖 `mix`、`top` 与移动端）：
     - 在 `.nav-user-actions__tools` 与 `.nav-user-actions__identity` 之间插入 `.nav-user-actions__balance-wrap`（`<el-tooltip>` 包裹 `<button class="nav-user-actions__balance-pill">`：`Wallet` 图标 + 可选冻结圆点 + `.saber-mono` 金额）。
     - `@media (max-width: 480px)`（或 `vars.$breakpoint_xs`）隐藏 `.nav-user-actions__balance-wrap`，保留头像下拉内余额概览。
   - `placement === 'sidebar'`（覆盖 `side` 展开与折叠）：
     - 独立渲染 `.nav-user-actions__balance-wrap` 位于 `.nav-user-actions__bar`（包裹原 tools 与 identity）**正上方**，保持工具行与头像行既有 flex 排布不变；展开态冻结时 `.nav-user-actions__balance-dot` 在 `.nav-user-actions__balance-lead` 内紧邻钱包图标显示；无权限时不渲染该节点且不占空间。
     - 折叠态 `.saber-shell--collapsed .nav-user-actions--sidebar` 中 `.nav-user-actions__bar` 使用 `display: contents` 统一排布，按 `tools (order: 0) → balance-wrap (order: 1) → identity (order: 2)` 使居中 `32×32` 钱包图标按钮紧贴头像正上方，并启用 `right` 方向 `el-tooltip`（冻结态右上角显示语义危险圆点）。
   - **头像下拉菜单（全模式统一）**：
     - 在 `.nav-user-actions__profile-head` 下方新增 `.nav-user-actions__balance-card`（不满足门控时 `v-if="showBalance"` 隐藏）：
       - 顶部行：`可用余额` + `<status-tag>` 状态徽标（`正常` / `未开户` / `已冻结`）。
       - 中部行：醒目 `.saber-mono` 金额；冻结态附加紧凑危险提示文案。
       - 底部操作：并排紧凑按钮「去充值」（`v-if="canRecharge"`，`:disabled="isFrozen"`，`command="recharge"`）与「账单明细」（`command="assets"`）。
2. **Token 复用与主题兼容**：
   - 顶栏胶囊：常态 `--saber-accent-soft` / `--saber-accent-border` / `--saber-accent-text`；冻结态 `--saber-status-danger-soft` / `--saber-status-danger-border` / `--saber-status-danger-text`。
   - 侧栏独立条：与顶栏胶囊统一主题柔色语义，常态使用 `--saber-sidebar-active`（`--saber-accent-soft`）+ `--saber-accent-border` + `--saber-sidebar-text-active`（`--saber-accent-text`），悬停使用 `--saber-state-selected-hover`；深色侧栏（`html[data-sidebar-tone='dark']`）自动切至 `--saber-accent-soft-dark` / `--saber-accent-text-dark` 并按 `color-mix` 适配边框与悬停底色。
   - 间距、圆角、字号全部引用 `--saber-space-*`、`--saber-radius-*`、`--saber-font-size-*`、`--saber-font-mono`，严禁硬编码颜色、px 圆角或 `!important`。

### 7.4 国际化文案（`zh-cn/layout.ts` & `en/layout.ts`）

在 `layout` 命名空间下新增（保持中英文 1:1 对齐，共 9 条）：
- `balanceLabel`（`可用余额` / `Balance`）
- `balanceTooltip`（`可用余额：{amount} · 点击查看明细` / `Balance: {amount} · Click to view details`）
- `balanceFrozenTooltip`（`账户已冻结 · 可用余额：{amount}` / `Account frozen · Balance: {amount}`）
- `balanceStatusNormal`（`正常` / `Active`）
- `balanceStatusUnopened`（`未开户` / `Inactive`）
- `balanceStatusFrozen`（`已冻结` / `Frozen`）
- `balanceFrozenHint`（`账户已冻结，暂无法发起充值` / `Account frozen, top-up unavailable`）
- `balanceRecharge`（`去充值` / `Top Up`）
- `balanceDetails`（`账单明细` / `Details`）

### 7.5 业务页面收口点

1. `src/views/commerce/my-assets.vue`：
   - 与 `useMyAssetStore` 建立双向引用比对同步（`watch(account)` 仅在 `myAssetStore.account !== next` 时回写，`watch(() => myAssetStore.account)` 反向更新本地 `account`）；`<keep-alive>` 失活（`onDeactivated`）时清 `accountSettled = false` 防过期缓存放行 `?action=recharge`，重新激活（`onActivated`）时若携带 `?action=recharge` 强制走 `loadAccountWithState()` 核实最新账户，否则走 `ensureLoaded()` 校准；
   - 增加 `action === 'recharge'` 一次性 query 监听（数组兼容）与 `accountSettled` 标志：等待账户加载完成后，仅当 `canRecharge && !accountFailed && account !== null && !(account.id && account.status !== 1)` 时打开新充值弹窗并单次 `router.replace` 清理 `action`（及打开新充值时的 `recharge_id`，保留其他 query）；冷启动 `?action=recharge&recharge_id=...` 跳过旧订单抢弹，弹窗已开时页内再次触发经 `reopenNewRecharge()` + `resettingRechargeDialog` 守卫完成 `false → true` 重置；无权限、冻结态（`status=2`/`0` 等非 `1`）或拉取失败时不弹窗且同样清理 `action`。
2. `src/views/wel/index.vue`：
   - `getMyAsset(true, signal)` 成功且 `!isStale()` 后调用 `myAssetStore.syncFromAccount(data)`；并反向监听 `myAssetStore.account`（引用不同则更新 `assetAccount`）及在 `<keep-alive>` 再次 `onActivated` 时同步并调用 `ensureLoaded()` 校准，防止同屏数字分叉。
3. `src/views/commerce/shop.vue`：
   - 与 `useMyAssetStore` 双向引用比对同步（`watch(balance)` 仅不同引用时回写，`watch(() => myAssetStore.account)` 同步更新 `cachedBalance` 与 `balance` 以保持结账计算一致），`<keep-alive>` 再次 `onActivated` 时同步并调用 `ensureLoaded()` 校准；
   - `<recharge-dialog>` 同时绑定 `@credited="handleRechargeCredited"` 与 `@refund-updated="handleRechargeCredited"`；兑换 `redeem` 成功、充值到账/退款占用释放、直付或组合支付 `COMPLETED`/`FALLBACK_CREDITED`、取消/重置直付等路径均经 `readBalance()` 触发同步回写。
4. `src/views/vpn/my-subscriptions.vue` 与 `/commerce/my-orders` 子组件：
   - `my-subscriptions.vue` 取消带订单的待生效降档（`cancelMyVpnOrder`）成功且 `!stale` 后调用 `void myAssetStore.refresh()`；
   - `/commerce/my-orders` 下的 `orders-list.vue`、`order-detail-drawer.vue`（`cancelMyVpnOrder` 成功）与 `direct-purchase-list.vue`（`applyMyRefund` / `cancelMyRefund` 成功）均已补齐 `void myAssetStore.refresh()`，确保 SSE 断连或关闭时亦即时刷新导航栏余额。

---

## 8. 数据库、配置与发布影响

| 影响项 | 是否涉及 | 说明 | 关联文档 |
| --- | :---: | --- | --- |
| 新表/改表/约束/索引 | 否 | 复用既有 `asset_account` | 不涉及 |
| 数据迁移/回填 | 否 | 无 | 不涉及 |
| 环境变量/配置 | 否 | 无 | 不涉及 |
| 部署顺序/兼容 | 否 | 纯前端发版，兼容当前后端版本 | 无 |

---

## 9. 工单拆解与波次执行计划

| 工单号 | 波次 | 标题 | 依赖 | 涉及文件 | 核心交付与验收要点 |
| :--- | :---: | :--- | :--- | :--- | :--- |
| `FE-01` | Wave 1 | 金额工具下沉与共享余额 Store（含会话隔离与 SSE 实时同步） | 无 | `src/utils/money.ts`（新）、`src/views/commerce/money.ts`、`src/store/myAsset.ts`（新）、`src/utils/workspaceView.ts` | 纯 BigInt 格式化下沉且原路径向后兼容；`useMyAssetStore` 实现单飞去重/TTL/防串号/`subscribeAuthSession` 清空/`realtimeStore` 订阅/`syncFromAccount`；新增 `shouldShowNavBalance` 纯函数 |
| `FE-02` | Wave 2 | 三导航栏方案 A 渲染、头像下拉余额概览与 i18n/样式适配 | `FE-01` | `src/page/index/user-actions.vue`、`src/styles/top.scss`、`src/styles/sidebar.scss`、`src/styles/media.scss`、`src/lang/locales/zh-cn/layout.ts`、`src/lang/locales/en/layout.ts`、`scripts/workspace-navigation.test.mjs`、`scripts/commerce-cover-presign.test.mjs` | 落地 `mix`/`top` 顶栏余额胶囊、`side` 展开态独立余额条与折叠态 `32×32` 钱包图标、移动端自适应与超窄屏降级、下拉余额概览（状态徽标+去充值/明细）；全量适配明暗/7色/深色侧栏且零 `style-audit` 例外；同步补齐既有 `user-actions` 单测 mock |
| `FE-03` | Wave 2 | 业务页面余额状态收口与直达充值入口联动 | `FE-01` | `src/views/wel/index.vue`、`src/views/commerce/shop.vue`、`src/views/commerce/my-assets.vue`、`src/views/vpn/my-subscriptions.vue` | `wel`/`shop`/`my-assets` 复用或回写 `useMyAssetStore` 消除数据分叉；`shop.vue` 兑换/充值/直付后、`vpn/my-subscriptions.vue` 取消订单退款后主动刷新 Store；`my-assets.vue` 支持 `?action=recharge` 一次性打开充值弹窗并清理 query（冻结态拦截） |
| `FE-04` | Wave 3 | 专项自动化单测、全套门禁验证与测试文档归档 | `FE-02, FE-03` | `scripts/nav-user-balance.test.mjs`（新）、`doc/test/TEST-REQ-2026-061-nav-user-balance-display.md`（新）、`doc/requirements-index.md`、`doc/requirements/REQ-2026-061-*.md`、`doc/design/DESIGN-REQ-2026-061-*.md` | 覆盖 `useMyAssetStore`（去重、防串号、登出清空、SSE 过滤）、`user-actions.vue`（权限门控、方案 A 展开/折叠、下拉命令、冻结态）与 `my-assets.vue` `?action=recharge`；跑通 `pnpm run check`（`type-check`、`style-audit`、`i18n-audit`、`test`）与 `pnpm run build:prod`；按模板生成手工验收文档并回写索引状态为「开发中（待手工验收）」 |

---

## 10. 安全、测试与发布回滚

### 10.1 安全与回归防护

- **权限边界**：`shouldShowNavBalance` 与「去充值」按钮均使用精确权限码判定，无 `isAdmin` 穿透；后端接口仍是最终安全边界。
- **敏感信息**：前端不新增任何 `localStorage` / `sessionStorage` 键，不缓存余额数值或任何令牌信息到持久化存储。
- **既有单测回归锚点**：
  1. `scripts/workspace-navigation.test.mjs`（直接挂载 `src/page/index/user-actions.vue`）
  2. `scripts/commerce-cover-presign.test.mjs`（直接挂载 `src/page/index/user-actions.vue`）
  3. `scripts/browser-session.test.mjs`（解析 `src/page/index/user-actions.vue`）
- **门禁要求**：交付前必跑 `pnpm run type-check`、`pnpm run style-audit`、`pnpm run i18n-audit`、`pnpm run test` 与 `pnpm run build:prod`（均须退出码 `0`）。

### 10.2 发布与回滚

- 纯前端发布，无需后端停机或数据库操作。
- 若线上出现显示或样式异常，直接回滚前端静态产物即可；不涉及本地持久化状态，回滚零残留。

---

## 11. 风险与变更记录

### 11.1 风险与开放问题

| 编号 | 类型 | 内容 | 负责人 | 状态/结论 |
| --- | --- | --- | --- | --- |
| `RISK-001` | 风险 | `user-actions.vue` 样式与 `side` 折叠规则耦合较紧 | Antigravity | 方案 A 仅在展开态新增独立上方块并在折叠态转为居中 `32×32` 图标，不改动原工具行 `display: contents` 与图标尺寸规则 |
| `RISK-002` | 开放确认 | `ITEM-001` 与 `ITEM-003` 均已确认关闭（不做脱敏、不屏蔽管理员视角）；`ITEM-002` 按默认分层策略收口 | 用户 | 已确认，待启动 `FE-01`~`FE-04` 实施 |

### 11.2 评审结论

| 领域 | 结论 | 评审人 | 日期 | 备注 |
| --- | --- | --- | --- | --- |
| 前端 | 待评审 | 用户 | `2026-12-23` | `FE-01`~`FE-04` 工单已就绪 |
| 后端/API | 不适用 | — | — | 复用现有接口与 SSE |
| 数据库/发布 | 不适用 | — | — | 无数据库变更 |

### 11.3 变更记录

| 日期 | 版本 | 变更内容 | 原因 | 影响 | 修改人 |
| --- | --- | --- | --- | --- | --- |
| `2026-12-23` | `0.1` | 初稿：冻结 `DEC-001`~`DEC-006` 与 `FE-01`~`FE-04` 工单拆解 | 用户确认选用方案 A 并开始规划工单 | `Saber` 前端 | Antigravity |
| `2026-12-23` | `0.2` | 移除余额脱敏、`masked` / `toggleMasked`、`View`/`Hide` 图标、3 条脱敏 i18n 词条及 `localStorage` 键 `saber:nav-balance-masked` | 用户明确余额不需要脱敏 | `Saber` 前端 | Antigravity |
| `2026-12-23` | `0.3` | 精简 `shouldShowNavBalance({ permission, authorizedPaths })`，移除 `!input.isAdminView &&` 管理员视角限制，保留双重精确门控 | 用户明确管理员也不需要脱敏隐藏 | `Saber` 前端 | Antigravity |
| `2026-12-23` | `0.3` | 实施收口与实现对齐：统一 `DEC-005`/§7.5 冻结态判定为 `!(account.id && account.status !== 1)`，补充 `my-assets.vue` 冷启动/页内重开守卫、`shop.vue` `@refund-updated` 同步、`myAsset.ts` 数字型 `userId` 兼容、`sidebar.scss` 深色侧栏焦点环适配及 `browser-session.test.mjs` 等 14 份既有单测 mock 补齐；注明 `/commerce/my-orders` 为范围外可选扩展；关联 `TEST-REQ-2026-061`（自动化门禁 439/439 + `build:prod` 全绿，待手工验收） | 工程实施与独立审查收口 | `Saber` 前端、测试与文档 | Antigravity |
| `2026-12-23` | `0.3` | 评估报告收口修复：补齐 `wel`/`shop`/`my-assets` 双向引用比对同步与 `<keep-alive>` 激活校准（防同屏分叉及缓存冻结态放行 `?action=recharge`）、统一 `menuAll \|\| menu` 门控回退、新增 `myAssetStore.deactivate()` 在权限撤销时清理余额与 SSE（保留会话监听）、`side` 折叠态钱包紧贴头像上方、展开态保留冻结圆点、补齐 `/commerce/my-orders` 3 组件 `myAssetStore.refresh()`；测试文档重构为 `0.2`（`441/441` + `build:prod` 全绿，待手工验收） | 评估报告 5 类问题全量收口 | `Saber` 前端、测试与文档 | Antigravity |
