# 导航栏用户头像区域余额展示与全站余额实时同步测试文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 测试编号 | `TEST-REQ-2026-061` |
| 关联需求 | [REQ-2026-061](../requirements/REQ-2026-061-nav-user-balance-display.md) |
| 关联设计 | [DESIGN-REQ-2026-061](../design/DESIGN-REQ-2026-061-nav-user-balance-display.md) |
| 数据库设计 | 不涉及（复用既有 `GET /blade-commerce/me/assets` 接口与表结构） |
| 测试负责人 | 待指定 |
| 文档状态 | 待执行 |
| 测试日期 | 待执行 |
| 文档版本 | `0.2` |
| 创建日期 | `2026-12-23` |
| 最后更新日期 | `2026-12-23` |
| 前端版本/提交 | `Saber 5.0.1`（`FE-01`~`FE-04` 与评估收口修复已完成） |
| 后端版本/提交 | 不涉及（复用既有 `go-blade` 接口与 SSE） |

---

## 2. 测试范围

- **测试目标**：验证方案 A 导航栏用户头像区域余额展示、头像下拉概览与快捷操作、精确权限门控与隐私隔离、全站共享余额状态与双向实时同步（含 `<keep-alive>` 激活校准）、以及异常/冻结/断网/多主题/无障碍表现均符合 `REQ-2026-061` 验收标准（`AC-001`~`AC-014`）。
- **测试范围**：
  - 主布局导航（`src/page/index/user-actions.vue`）：`mix` / `top` 顶栏胶囊、`side` 展开态独立余额条（含冻结圆点）与折叠态 `32×32` 钱包图标（紧邻头像上方）、移动端 `768px` / `375px` 响应式降级、统一头像下拉余额卡片与快捷操作按钮。
  - 共享余额状态与门控（`src/store/myAsset.ts`、`src/utils/workspaceView.ts`、`src/utils/money.ts`）：`menuAll || menu` 统一回退、精确权限码与路由双重门控、同会话权限撤销 `deactivate()` 清理、并发单飞去重、`5000ms` TTL、会话隔离 `sessionEpoch`、SSE `payment.updated` / `resync` / 重连 `connected` 刷新。
  - 业务页面双向联动与直达充值：`src/views/wel/index.vue`、`src/views/commerce/shop.vue`（含 `<recharge-dialog @credited @refund-updated>`）、`src/views/commerce/my-assets.vue`（含 `?action=recharge` 一次性消费、冷启动/页内重开与 `<keep-alive>` 冻结态拦截）、`src/views/vpn/my-subscriptions.vue` 以及 `/commerce/my-orders` 下 3 个子组件（`orders-list.vue`、`order-detail-drawer.vue`、`direct-purchase-list.vue` 的取消/退款刷新）。
  - 视觉与可访问性：浅色/暗黑模式、7 组预设主题、深色侧栏（`html[data-sidebar-tone='dark']`）以及键盘操作与读屏标签。
- **不测试内容**：
  - 后端 `go-blade` 接口逻辑、计账规则、数据库表结构与迁移脚本（本需求无后端/数据库改动）。
  - 外部支付渠道真实资金结算与回调链路（联调环境可使用测试通道或模拟事件）。
  - 管理员代查他人余额页面（`commerce/points.vue`）。
  - 余额脱敏与隐私遮罩（已确认不做脱敏，不在范围）。

---

## 3. 测试环境

| 项目 | 内容 |
| --- | --- |
| 前端版本/提交 | `Saber 5.0.1`（当前工作区，构建产物 `pnpm run build:prod` 已通过） |
| 后端版本/提交 | 待准备（复用现有联调环境 `go-blade`） |
| 测试地址 | 待准备（由执行环境提供，不记录本机专用后端地址） |
| 浏览器 | 待执行（建议主流 Chromium/Edge/Firefox 最新稳定版） |
| 测试账号 | `ACCT_USER_FULL`（普通用户，含 `commerce:me:assets` + `/commerce/my-assets` + `commerce:me:recharge` + 商城/订阅权限）；`ACCT_USER_READONLY`（普通用户，含 `commerce:me:assets` + `/commerce/my-assets`，无 `commerce:me:recharge`）；`ACCT_USER_NO_ASSET`（无 `commerce:me:assets` 或无 `/commerce/my-assets` 路由）；`ACCT_ADMIN_EXPLICIT`（管理员，显式授予 `commerce:me:assets` + `/commerce/my-assets`）；`ACCT_ADMIN_NO_EXACT`（管理员，无 `commerce:me:assets` 精确码）；`ACCT_UNOPENED`（未开户，无账户 `id`）；`ACCT_FROZEN`（已冻结，`status = 2` 或非 `1`）；`ACCT_LARGE`（大额账户，`available = "12845000"`）；`ACCT_OTHER`（第二租户或同租户第二用户）。所有凭据由执行环境安全提供，本文档不记录密码或 Token。 |
| 测试数据 | 联调环境测试商品/套餐/充值单统一使用前缀 `REQ061-` 标记，便于按用例精准清理。 |

### 3.1 工程自动化门禁前置验证（已实跑）

以下检查仅代表工程静态/单元/构建门禁通过，**不替代第 4 节手工浏览器验收用例**：

| 门禁命令 | 覆盖范围 | 实跑结果 | 状态 |
| --- | --- | --- | --- |
| `pnpm run type-check` | `vue-tsc --noEmit && tsc --noEmit -p tsconfig.node.json` | 零报错 | 通过 |
| `pnpm run style-audit` | `node scripts/style-audit.mjs --fail-on-stale` | `UI001: 113（例外 113）`、`UI004: 4（例外 4）`、`UI007: 17（例外 17）`、`UI008: 19（例外 19）`、`UI013: 3（例外 3）`、`UI018: 16（例外 16）`，无新增 error、无陈旧基线与陈旧例外 | 通过 |
| `pnpm run i18n-audit` | `zh-cn` / `en` 词条与引用完整性 | `6509 locale keys checked, 361 source files scanned (whitelist entries: 0)` | 通过 |
| `pnpm run test` | `node --test "scripts/*.test.mjs"`（含 `scripts/nav-user-balance.test.mjs` 12 组专项用例及 14 份既有单测回归） | `tests 441 / pass 441 / fail 0 / duration_ms 9236.1623` | 通过 |
| `pnpm run build:prod` | Vite 生产构建校验 | `✓ built in 20.30s` | 通过 |

---

## 4. 测试用例

> 结果只能填写：`未执行`、`通过`、`失败`、`阻塞`或`不适用`。失败时填写缺陷编号，阻塞或不适用时说明原因。所有写操作用例须使用 `REQ061-` 前缀并在清理阶段按规定处理；严禁记录密码、Token 或私密信息。

### TC-001 `mix` / `top` 顶栏余额胶囊展示与跳转

- 优先级：P0
- 关联验收标准：`AC-001`
- 模块与页面入口：主布局顶栏 `user-actions`（`mix` / `top` 模式）→ `/commerce/my-assets`
- 前置条件：分别准备 `ACCT_USER_FULL` 与 `ACCT_ADMIN_EXPLICIT`（均具备精确权限 `commerce:me:assets` 与非外链菜单 `/commerce/my-assets`）。
- 依赖与执行方式：无依赖；涉及共享登录态；手工执行。
- 测试步骤：
  1. 使用 `ACCT_USER_FULL` 登录，打开外观设置切换为 `mix` 导航模式，观察顶栏工具图标组与用户头像之间。
  2. 切换为 `top` 导航模式，再次观察顶栏工具图标组与用户头像之间。
  3. 点击顶栏余额胶囊，观察页面路由与 Network 面板。
  4. 退出后改用 `ACCT_ADMIN_EXPLICIT` 登录，重复步骤 1–3。
- 预期结果：
  1. `mix` 与 `top` 模式下，工具图标组与用户头像之间均显示带钱包图标的紧凑余额胶囊，金额以等宽字体（`tabular-nums`）明文展示。
  2. 点击胶囊后正确跳转至 `/commerce/my-assets`，Console 无报错，Network 无 403/500。
  3. 显式授权管理员账号表现与普通用户一致。
- 证据要求：`mix`、`top` 两种模式下顶栏局部截图及跳转后页面截图。
- 清理要求：无需数据清理（只读操作）。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-002 无精确权限账号零展示零请求与权限撤销清理

- 优先级：P0
- 关联验收标准：`AC-001`
- 模块与页面入口：主布局顶栏/侧栏/头像下拉 `user-actions`
- 前置条件：准备 `ACCT_USER_NO_ASSET` 与 `ACCT_ADMIN_NO_EXACT`（后者拥有管理端权限或通配符但无精确 `commerce:me:assets`）。
- 依赖与执行方式：无依赖；涉及共享登录态；手工执行。
- 测试步骤：
  1. 打开浏览器 DevTools Network 面板（勾选 Preserve log），使用 `ACCT_USER_NO_ASSET` 登录进入首页。
  2. 分别查看 `mix` / `top` / `side` 导航栏并打开头像下拉菜单，检索 Network 中 `/blade-commerce/me/assets`。
  3. 退出后改用 `ACCT_ADMIN_NO_EXACT` 登录，重复步骤 2。
- 预期结果：
  1. 两种账号在所有导航模式及头像下拉菜单中均不渲染余额胶囊、侧栏余额条或下拉余额卡片。
  2. Network 中不存在任何 `GET /blade-commerce/me/assets` 请求，Console 无报错。
- 证据要求：头像下拉菜单展开截图及 Network 过滤 `/me/assets` 空结果截图。
- 清理要求：无需数据清理（只读操作）。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-003 `side` 导航展开态独立余额条与折叠态钱包图标位置（方案 A）

- 优先级：P0
- 关联验收标准：`AC-002`
- 模块与页面入口：主布局侧栏 `user-actions`（`side` 模式）
- 前置条件：使用 `ACCT_USER_FULL` 登录并切换至 `side` 导航模式。
- 依赖与执行方式：依赖 `TC-001`；涉及共享登录态；手工执行。
- 测试步骤：
  1. 保持侧栏为 `240px` 展开态，观察侧栏底部区域排布。
  2. 点击折叠按钮将侧栏收起至 `64px`，观察侧栏底部从上到下的竖排顺序。
  3. 将鼠标悬停至折叠态 `32×32` 钱包图标按钮上。
  4. 点击折叠态钱包图标按钮。
- 预期结果：
  1. 展开态下，底部工具+头像行正上方显示独立紧凑「可用余额」卡条（左侧钱包图标与文字，右侧等宽金额与右箭头），原昵称与工具图标不被挤压换行。
  2. 折叠态下，独立卡条收拢为居中 `32×32` 钱包图标按钮，且竖排顺序严格为「工具图标列 → 钱包图标 → 用户头像」，钱包紧邻头像正上方。
  3. 悬停弹出右侧（`right`）Tooltip，显示完整余额与说明。
  4. 点击跳转 `/commerce/my-assets`，Console 无报错。
- 证据要求：展开态与折叠态（含 Tooltip 弹出）截图。
- 清理要求：测试完成后恢复默认展开态。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-004 移动端 `768px` 与超窄屏 `375px` 响应式降级

- 优先级：P1
- 关联验收标准：`AC-003`
- 模块与页面入口：主布局移动端顶栏与头像下拉菜单
- 前置条件：使用 `ACCT_USER_FULL` 登录，打开浏览器设备仿真模式。
- 依赖与执行方式：无依赖；涉及共享登录态；手工执行。
- 测试步骤：
  1. 将视口设为 `768×1024`，刷新页面并观察顶栏余额胶囊及头像区域。
  2. 将视口设为 `375×812`，观察顶栏布局并点击头像打开下拉菜单。
- 预期结果：
  1. `768px` 下顶栏保留紧凑余额胶囊，无换行、重叠或横向溢出滚动条。
  2. `375px` 下顶栏自动隐藏余额胶囊，头像与菜单按钮清晰可点；打开头像下拉菜单后仍可正常看到余额概览卡片与快捷操作按钮。
- 证据要求：`768px` 顶栏与 `375px` 顶栏及下拉展开截图。
- 清理要求：关闭设备仿真并恢复桌面视口。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-005 超长金额截断与 Tooltip 完整展示

- 优先级：P1
- 关联验收标准：`AC-004`
- 模块与页面入口：顶栏胶囊、侧栏展开/折叠态、`768px` 窄屏
- 前置条件：使用 `ACCT_LARGE`（`available = "12845000"`，格式化为 `¥128450.00`）登录。
- 依赖与执行方式：无依赖；涉及共享登录态；手工执行。
- 测试步骤：
  1. 依次在 `mix` / `top` 顶栏、`side` 展开态与折叠态及 `768px` 窄屏查看余额入口宽度与排版。
  2. 悬停各模式余额入口查看 Tooltip 文本。
- 预期结果：
  1. 金额文本不撑破容器，超宽场景以省略号截断且不产生横向溢出或遮挡头像/工具按钮。
  2. 悬浮 Tooltip 完整显示 `¥128450.00`。
- 证据要求：至少 `768px` 与 `side` 展开态悬停 Tooltip 截图。
- 清理要求：无需数据清理（只读操作）。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-006 未开户与已冻结（`status=2` / `0`）状态呈现及直链拦截

- 优先级：P0
- 关联验收标准：`AC-004`、`AC-007`
- 模块与页面入口：主布局导航入口、头像下拉菜单、`/commerce/my-assets?action=recharge`
- 前置条件：分别准备 `ACCT_UNOPENED`（未开户）与 `ACCT_FROZEN`（已冻结，`status = 2` 或非 `1`）。
- 依赖与执行方式：无依赖；涉及共享登录态；手工执行。
- 测试步骤：
  1. 使用 `ACCT_UNOPENED` 登录，查看顶栏/侧栏及头像下拉状态徽标。
  2. 使用 `ACCT_FROZEN` 登录，依次查看 `mix` 顶栏胶囊、`side` 展开态独立余额条、`side` 折叠态钱包图标及头像下拉卡片。
  3. 保持 `ACCT_FROZEN` 登录，在浏览器地址栏直接访问 `/commerce/my-assets?action=recharge`。
- 预期结果：
  1. 未开户显示 `¥0.00` 与中性「未开户」徽标，有充值权限时允许发起充值。
  2. 冻结态在顶栏胶囊、侧栏展开态余额条（紧邻钱包图标）及折叠态钱包图标（右上角）均呈现柔和危险语义配色与提示圆点；下拉显示「已冻结」危险徽标及提示文案，「去充值」按钮禁用不可点。
  3. 冻结态直链访问 `/commerce/my-assets?action=recharge` 时不弹出充值弹窗，且地址栏 `action` query 参数自动清除。
- 证据要求：未开户下拉截图、冻结态 `side` 展开/折叠截图及直链拦截后地址栏截图。
- 清理要求：无需数据清理（只读操作）。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-007 头像下拉概览、`?action=recharge` 一次性直达充值与弹窗重置

- 优先级：P0
- 关联验收标准：`AC-005`、`AC-006`
- 模块与页面入口：头像下拉菜单 → `/commerce/my-assets?action=recharge`
- 前置条件：使用 `ACCT_USER_FULL`（账户正常且有至少 1 条历史充值单供步骤 4 验证）登录。
- 依赖与执行方式：无依赖；涉及共享登录态；手工执行。
- 测试步骤：
  1. 点击头像打开下拉菜单，检查头部下方余额概览区。
  2. 点击「去充值」，观察下拉是否关闭、页面跳转及充值弹窗状态与地址栏。
  3. 按 F5 刷新浏览器页面，观察是否重复弹出充值弹窗。
  4. 在「我的余额」页面打开一笔历史充值订单详情弹窗，再通过头像下拉点击「去充值」。
  5. 冷启动直接访问 `/commerce/my-assets?action=recharge&recharge_id=<历史单ID>&from=nav`，观察最终打开的弹窗和保留的 query。
- 预期结果：
  1. 下拉头部下方展示「可用余额」、状态徽标、大号明文金额、「去充值」与「账单明细」按钮。
  2. 点击「去充值」后下拉关闭，跳转并自动打开新充值弹窗，地址栏不再包含 `action=recharge`。
  3. 刷新后不会再次自动弹出充值弹窗。
  4. 已开历史订单详情弹窗被重置为新充值表单，地址栏无残留 `action` / `recharge_id`。
  5. 冷启动带 `recharge_id` 时不抢先打开旧订单详情，最终打开新充值表单并保留 `from=nav`。
- 证据要求：下拉概览截图、直达新充值弹窗（含地址栏）截图、冷启动保留 `from=nav` 截图。
- 清理要求：关闭弹窗，不提交真实支付订单。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-008 无充值权限隐藏「去充值」与直链拦截

- 优先级：P0
- 关联验收标准：`AC-007`
- 模块与页面入口：头像下拉菜单、`/commerce/my-assets?action=recharge`
- 前置条件：使用 `ACCT_USER_READONLY`（有 `commerce:me:assets`，无 `commerce:me:recharge`）登录。
- 依赖与执行方式：无依赖；涉及共享登录态；手工执行。
- 测试步骤：
  1. 打开头像下拉菜单检查余额卡片底部按钮。
  2. 在地址栏直接访问 `/commerce/my-assets?action=recharge`。
- 预期结果：
  1. 下拉卡片仅展示「账单明细」按钮，不显示「去充值」按钮。
  2. 直链访问不会打开充值弹窗，且地址栏自动清除 `action` 参数，Console 无报错。
- 证据要求：下拉菜单截图及直链跳转后地址栏截图。
- 清理要求：无需数据清理（只读操作）。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-009 双挂载与切页 `5000ms` TTL 请求去重

- 优先级：P1
- 关联验收标准：`AC-008`
- 模块与页面入口：主布局与多路由切换（首页 / 商城 / 我的订阅 / 我的余额）
- 前置条件：使用 `ACCT_USER_FULL` 登录并打开 Network 面板（过滤 `/blade-commerce/me/assets`）。
- 依赖与执行方式：无依赖；涉及共享登录态；手工执行。
- 测试步骤：
  1. 清空 Network 面板，刷新进入无资产卡片的普通页面（如个人信息或系统页面）并切换布局模式（`mix` ↔ `side`）。
  2. 在 `5s` 内连续触发导航组件重建或 `ensureLoaded` 非强制读取，统计请求次数。
- 预期结果：
  1. 同一会话 `5000ms` TTL 内与并发双挂载下，仅发起 `1` 次 `GET /blade-commerce/me/assets` 请求。
  2. 注：业务页（如 `wel` / `shop` / `my-assets`）主动加载成功后通过 `syncFromAccount` 同步至共享 Store。
- 证据要求：Network 面板请求次数截图。
- 清理要求：无需数据清理（只读操作）。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-010 业务操作实时联动、同屏一致性与 `<keep-alive>` 冻结态拦截

- 优先级：P0
- 关联验收标准：`AC-009`
- 模块与页面入口：`/commerce/shop`、`/commerce/my-assets`、`/vpn/my-subscriptions`、`/commerce/my-orders`、`/wel/index`
- 前置条件：使用 `ACCT_USER_FULL`（备足测试余额）登录联调环境；开启多标签页 `<keep-alive>` 缓存。
- 依赖与执行方式：需联调后端支持；写操作均使用 `REQ061-` 测试备注/数据；手工执行。
- 测试步骤：
  1. 在商城完成 1 笔 `REQ061-` 兑换、充值到账或提交/撤销充值退款申请，比对商城顶栏余额、全局导航栏余额与工作台余额。
  2. 在「我的订阅」取消 1 笔带订单的待生效降档（或在「我的订单」`/commerce/my-orders` 执行 `cancelMyVpnOrder` / 直付单 `applyMyRefund` / `cancelMyRefund`），比对全局导航栏余额。
  3. 先访问 `/commerce/my-assets` 使页面被 `<keep-alive>` 缓存（此时账户正常），切到其他标签页后由测试管理员将账户临时置为冻结（`status = 2`），再从头像下拉或地址栏触发 `?action=recharge` 切回已缓存的 `/commerce/my-assets`。
- 预期结果：
  1. 所有操作完成后，全局导航栏（胶囊/侧栏条/下拉）、商城正文、工作台首页余额实时一致，无数字分叉。
  2. `/commerce/my-orders` 取消订单或申请/撤销退款成功后，即使关闭或断开 SSE 也会主动触发 `myAssetStore.refresh()` 同步顶栏余额。
  3. 从 `<keep-alive>` 切回缓存的 `my-assets` 携带 `?action=recharge` 时，不会使用过期正常缓存放行弹窗，而是重新拉取账户确认冻结后拦截弹窗并清理 `action` query。
- 证据要求：操作前后金额对比截图及冻结态拦截截图、Network 面板请求记录。
- 清理要求：测试管理员恢复账户状态为正常（`status = 1`），并按 `REQ061-` 标识核销/回冲测试余额与订单。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-011 SSE `payment.updated` / `resync` / 重连实时刷新与非本人过滤

- 优先级：P0
- 关联验收标准：`AC-010`
- 模块与页面入口：首页 `/wel/index`、商城 `/commerce/shop`、我的余额 `/commerce/my-assets` 与全局导航栏
- 前置条件：同时打开 `ACCT_USER_FULL` 页面（停留在 `/wel/index`、`/commerce/shop` 或 `/commerce/my-assets`），并准备测试手段发送 SSE 事件或通过 `ACCT_OTHER` 触发支付回调。
- 依赖与执行方式：依赖联调环境 SSE 通道；手工执行。
- 测试步骤：
  1. 打开 Network 面板监控 `/blade-commerce/me/assets`，为 `ACCT_USER_FULL` 触发本人 `buyer_id` 的 `payment.updated`、`resync` 或断线重连 `connected (reconnect: true)`。
  2. 观察同一屏幕下导航栏余额与当前业务页正文卡片余额是否同时更新。
  3. 使用 `ACCT_OTHER` 触发他人 `buyer_id` 的 `payment.updated`，观察 `ACCT_USER_FULL` 页面的 Network。
- 预期结果：
  1. 收到本人事件、`resync` 或重连后，自动发起 `1` 次强制刷新，导航栏余额与 `/wel/index`、`/commerce/shop`、`/commerce/my-assets` 正文余额同步更新为最新值，无同屏分叉。
  2. 收到他人 `buyer_id` 事件时被忽略，`ACCT_USER_FULL` 不发起多余请求。
- 证据要求：SSE 事件记录、同屏正文+顶栏更新前后截图、Network 过滤截图。
- 清理要求：按 `REQ061-` 清理临时支付/调账测试数据。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-012 登出与切换租户/账号防串号

- 优先级：P0
- 关联验收标准：`AC-011`
- 模块与页面入口：主布局全局退出/切换租户流程
- 前置条件：准备 `ACCT_USER_FULL` 与 `ACCT_OTHER`，在浏览器 DevTools Network 将网速设为 Slow 3G 或断点延迟 `/blade-commerce/me/assets` 响应。
- 依赖与执行方式：无依赖；涉及共享登录态；手工执行。
- 测试步骤：
  1. 使用 `ACCT_USER_FULL` 触发一次资产请求，在响应尚未返回前立即点击退出登录（或切换租户）并登录 `ACCT_OTHER`。
  2. 放行旧请求响应，观察新账号下的导航栏余额与头像下拉。
- 预期结果：
  1. 登出瞬间导航栏余额立即清空。
  2. 晚到的 `ACCT_USER_FULL` 旧响应被 `sessionEpoch` 丢弃，绝不覆盖 `ACCT_OTHER` 的余额显示。
- 证据要求：Network 时序截图及新账号最终余额截图。
- 清理要求：恢复正常网速设置。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-013 接口失败静默降级

- 优先级：P1
- 关联验收标准：`AC-012`
- 模块与页面入口：主布局顶栏、侧栏与头像下拉菜单
- 前置条件：使用 `ACCT_USER_FULL` 登录，通过 DevTools Block request URL 或代理模拟 `GET /blade-commerce/me/assets` 返回 500 或断网。
- 依赖与执行方式：无依赖；手工执行。
- 测试步骤：
  1. 在首次加载前拦截 `GET /blade-commerce/me/assets` 使其失败，刷新进入主布局，观察页面是否弹出 Toast 及胶囊/下拉状态。
  2. 解除拦截待余额正常加载显示后，再次拦截并触发强制刷新（如 SSE `resync` 或点击刷新），观察原有金额是否被清零。
- 预期结果：
  1. 两次失败均不弹出全局错误 Toast，页面主流程与导航操作不受阻塞。
  2. 首次失败时隐藏顶栏胶囊与侧栏余额条，头像下拉卡片仍显示 `—`（点击「账单明细」可进 `/commerce/my-assets` 重试）。
  3. 已有缓存值后再刷新失败时，保留原金额不被清零。
- 证据要求：首次失败无 Toast 且下拉显示 `—` 截图、二次失败保留原值截图。
- 清理要求：解除 Network 请求拦截规则。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-014 明暗主题、7 组预设、深色侧栏、本地存储与键盘无障碍

- 优先级：P1
- 关联验收标准：`AC-013`、`AC-014`
- 模块与页面入口：外观设置面板、三导航栏入口、头像下拉菜单、DevTools Application 面板
- 前置条件：使用 `ACCT_USER_FULL` 与 `ACCT_FROZEN` 分别测试。
- 依赖与执行方式：无依赖；涉及全局外观配置；手工执行。
- 测试步骤：
  1. 依次切换浅色模式、暗黑模式、7 组预设主题色（重点核验 Ocean、Graphite）及深色侧栏（`data-sidebar-tone='dark'`），查看 `mix` / `top` / `side`（展开与折叠）及下拉卡片。
  2. 仅使用键盘 `Tab`、`Enter`、`Space` 聚焦并操作顶栏胶囊/侧栏余额条与头像下拉内「去充值」「账单明细」按钮（另行确认 `ArrowUp`/`ArrowDown` 对原生按钮的聚焦表现）。
  3. 检查 DevTools Application → Local Storage 与 Session Storage。
  4. 检查平衡入口元素的 `aria-label` 与当前状态（正常/冻结/金额）是否一致。
- 预期结果：
  1. 所有主题与深色侧栏下，文本、图标、边框、冻结警示态与深色内环 `:focus-visible` 均高对比清晰可见。
  2. `Tab` 可完整到达余额入口及下拉内「去充值」「账单明细」按钮，按 `Enter`/`Space` 正确跳转且可见焦点环；`aria-label` 与当前余额/冻结状态一致（注：下拉卡片内原生 `<button>` 参与 `Tab` 轮转，是否需适配方向键视实测体验反馈）。
  3. `localStorage` 与 `sessionStorage` 中不存在任何余额数值或新增持久化键。
- 证据要求：浅/暗/Ocean/Graphite/深色侧栏关键截图及 Local/Session Storage 截图。
- 清理要求：恢复默认浅色主题与侧栏色调设置。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

---

## 5. 验收标准覆盖矩阵

| 验收标准 | 关联手工用例 | 自动化单测覆盖（`scripts/nav-user-balance.test.mjs` 等） | 缺口/阻塞说明 |
| :--- | :--- | :--- | :--- |
| `AC-001` | `TC-001`、`TC-002` | `FE-01: shouldShowNavBalance`、`FE-02: user-actions.vue`、`收口回归: menuAll \|\| menu 回退与 deactivate()` | 无 |
| `AC-002` | `TC-003` | `FE-02: user-actions.vue`、`收口回归: 侧栏折叠态顺序与展开态冻结圆点` | 需浏览器实测 `240px`/`64px` 像素排版 |
| `AC-003` | `TC-004` | `FE-02: variables.scss + media.scss` 断点规则校验 | 需浏览器设备仿真核验无溢出 |
| `AC-004` | `TC-005`、`TC-006` | `FE-01: money.ts`、`FE-02: user-actions.vue` 冻结态（`status=0/2`） | 需浏览器实测截断省略与 Tooltip |
| `AC-005` | `TC-007` | `FE-02: user-actions.vue` 下拉卡片与操作命令 | 无 |
| `AC-006` | `TC-007` | `FE-03: my-assets.vue ?action=recharge`（冷启动/页内重开/保留 query） | 需联调环境验证刷新不复弹 |
| `AC-007` | `TC-006`、`TC-008` | `FE-03: my-assets.vue`（无权限/冻结 `status=0/2`/拉取失败）、`收口回归: <keep-alive> 冻结态拦截` | 无 |
| `AC-008` | `TC-009` | `useMyAssetStore: 并发单飞去重、5000ms TTL 复用与 force 丢弃旧在途响应` | 无 |
| `AC-009` | `TC-010` | `FE-03: wel/shop/vpn 联动契约`、`/commerce/my-orders` 3 组件刷新断言 | 需真实联调流程端到端验证 |
| `AC-010` | `TC-011` | `useMyAssetStore: SSE payment.updated / resync / connected`、`收口回归: 三业务页反向同步` | 需联调环境 SSE 实测 |
| `AC-011` | `TC-012` | `useMyAssetStore: 会话清空/切换租户 reset 与 sessionEpoch` | 无 |
| `AC-012` | `TC-013` | `useMyAssetStore: 静默失败保留已有 account`、`FE-02: 首次失败降级` | 无 |
| `AC-013` | `TC-014` | `pnpm run style-audit`、`sidebar.scss` `data-sidebar-tone='dark'` | 需真机目视确认 7 组预设对比度 |
| `AC-014` | `TC-014` | `FE-02: user-actions.vue` 语义 `button` + `:aria-label` | 需人工确认下拉内原生按钮键盘体验 |

---

## 6. 缺陷记录

| 缺陷编号 | 关联用例 | 严重级别 | 问题描述 | 状态 |
| --- | --- | --- | --- | --- |
| `REV-001` | `TC-007` | 严重（P1） | 审查检出 `my-assets.vue` 冷启动 `?action=recharge&recharge_id=...` 抢弹旧订单、已开弹窗时未重置至新充值页 | 已关闭 |
| `REV-002` | `TC-010` | 严重（P1） | 审查检出 `shop.vue` `<recharge-dialog>` 漏绑 `@refund-updated` | 已关闭 |
| `REV-003` | `TC-010`、`TC-011` | 一般（中危） | 评估检出 `wel`/`shop`/`my-assets` 仅单向回写 Store 未反向同步，`<keep-alive>` 切回缓存冻结态放行 `?action=recharge` | 已关闭 |
| `REV-004` | `TC-001`、`TC-002` | 一般（中危） | 评估检出 `myAsset.ts`/`user-actions.vue` 缺失 `menuAll \|\| menu` 回退口径不一致，及同会话权限撤销未 `deactivate()` | 已关闭 |
| `REV-005` | `TC-003`、`TC-006` | 轻微（低危） | 评估检出折叠态钱包与头像隔着工具列、展开态隐藏冻结圆点及 `/commerce/my-orders` 3 组件未补主动刷新 | 已关闭 |

> 联调环境浏览器手工测试尚未开始执行，执行期间新发现缺陷继续按 `BUG-NNN` 顺序登记。

---

## 7. 测试汇总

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
- **未完成项**：`TC-001`–`TC-014` 共 14 项联调环境浏览器手工验收用例尚未执行。
- **遗留风险**：`TC-014` 需重点实测头像下拉卡片内原生 `<button>` 在 Element Plus `el-dropdown` 中的键盘交互体验；其余代码与自动化门禁风险均已收敛闭环。
- **说明**：当前仅完成全部开发实施、独立审查/评估报告收口修复及工程自动化门禁（`type-check`、`style-audit`、`i18n-audit`、`test` **441/441**、`build:prod`）；按 `AGENTS.md` §9.4，存在未执行手工用例时需求保持「开发中」，待用户或测试负责人在联调环境补全证据后再更新为「通过」/「已验收」。

---

## 8. 变更记录

| 日期 | 版本 | 变更内容 | 修改人 |
| --- | --- | --- | --- |
| `2026-12-23` | `0.1` | 初稿：记录 `FE-01`~`FE-04` 门禁（`439/439`）与 `TC-001`–`TC-014` 用例表 | Antigravity |
| `2026-12-23` | `0.2` | 严格按 `test-document-template.md` 与 `AGENTS.md` §9.3 重构全章结构与用例字段；状态枚举收敛为 `待执行`/`未执行`；补充评估报告收口修复（反向同步、`<keep-alive>` 冻结态拦截、`menuAll \|\| menu`、`deactivate()`、折叠态钱包紧贴头像上方、展开态冻结圆点、`/commerce/my-orders` 3 组件刷新）、实跑门禁（**`441/441`** + `build:prod` `20.30s`）、验收标准覆盖矩阵及缺陷闭环记录 | Antigravity |
