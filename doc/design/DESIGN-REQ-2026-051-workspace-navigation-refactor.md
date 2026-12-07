# 工作台导航架构重构、视角命名统一与首页权限门控详细设计文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 功能/模块 | `go-blade`（`deploy/sql/postgresql/migrations/000031_*`、`services/system`、`services/desk`）；`Saber`（`src/utils/workspaceView.ts`、`src/page/index/*`、`src/permission.ts`、`src/router/dynamic-router.ts`、`src/api/commerce/payment.ts`、`src/views/wel/*`、`src/lang/*`） |
| 设计编号 | `DESIGN-REQ-2026-051` |
| 文档版本 | `0.1` |
| 关联需求 | [REQ-2026-051](../requirements/REQ-2026-051-workspace-navigation-refactor.md) |
| 关联数据库设计 | [DB-REQ-2026-051](../database/DB-REQ-2026-051-workspace-navigation-refactor.md) |
| 目标状态 | 设计与工单已确认（`BE-01`~`BE-02`、`FE-01`~`FE-04` 准备进入编码实施） |
| 设计负责人 | Antigravity |
| 评审人 | 后端 / 前端 / 数据库 / 测试（待指定） |
| 最后更新日期 | `2026-12-07` |

---

## 2. 设计摘要与关键决策

### 2.1 设计摘要

本次改造围绕「固定内置首页入口」「能力集合视角判定与 6 处命名统一」「通知菜单归位与授权回流防护」「`mix` 顶栏去重」「首页权限+路由双重门控及公告直读抽屉」五条主线展开。后端通过增量迁移 `000031` 完成菜单层级和角色/顶栏关联平滑过渡并守住架构红线；前端以独立纯函数模块 `workspaceView.ts` 统一视角判定与路由授权校验，确保菜单、标签、标题、命令面板及首页内容在角色切换、顶部分组切换与多语言切换下保持行为绝对一致。

### 2.2 关键技术决策 (`DEC-001` ~ `DEC-005`)

| 编号 | 决策 | 原因 | 影响 |
| --- | --- | --- | --- |
| `DEC-001` | 首页/工作台作为前端固定导航第 1 项（`/wel/index`），不写入 `blade_menu`；`logo.vue` 改为可点击回 `/wel/index` 的 `<button>` | 避免每个角色或顶部分组都要手工配置首页权限，保证所有登录用户都有稳定可达的首屏锚点与符合无障碍标准的交互语义 | `sidebar/index.vue`、`logo.vue`、`dynamic-router.ts`、`website.ts` |
| `DEC-002` | `workspaceView.ts` 仅凭 `isAdmin` 与 `permission` 能力集合判定 `isAdminWorkspace`，绝不写死 `vip`/`user` 角色名，且不读取 `userStore.menu` | 角色别名在不同租户可自定义；`userStore.menu` 会随顶部菜单分组切换而动态变化，若依赖它会导致首页/工作台标题在切换顶栏分组时抖动 | `src/utils/workspaceView.ts` 及 6 处命名消费点 |
| `DEC-003` | `000031` 将 `101` 迁至 `200` (`sort=12`)，条件逻辑下线 `100`，对纯读者清理 `100`/`101`/`313` 并为管理角色补齐 `200`+`101`、`top_menu_setting` 改绑 `101` | 消除原「工作台」目录与内置 `/wel/index` 的双重概念冲突；因 `ListNotices`/`GetNotice` 已是 `AUTHENTICATED`，普通用户改走首页公告直读抽屉，彻底消除无效菜单暴露与授权回流 | `000031_navigation_notice_and_workbench.up.sql`、`services/system`、`services/desk` |
| `DEC-004` | `top-menu.vue` 仅在 `topMenuGroups.length > 0` 时渲染顶部分组切换条，并在 `hasGroups` 变为 `true` 时重新绑定滚动监听与悬浮胶囊 | 修复 `mix` 布局无顶部分组时顶栏平铺复制一级菜单的视觉与交互冗余；处理容器从 `v-if="false"` 切换为 `true` 时 `Scrollbar` DOM 晚挂载导致胶囊与箭头失效的问题 | `src/page/index/top/top-menu.vue`、`src/styles/top.scss`（按需） |
| `DEC-005` | `wel/index.vue` 移除 `useCommerceAction`，全部功能按「精确权限码 + 目标路由存在于当前 `menuAll`」双重门控；新增 `notice-reader-drawer.vue` | 修复管理员通过 `isAdmin` 穿透渲染买家空卡片与发起无权限请求的问题；满足普通用户首页直读公告、VIP 模块按授权自动显隐与管理端运营待办聚合诉求 | `src/api/commerce/payment.ts`、`src/views/wel/index.vue`、`src/views/wel/components/notice-reader-drawer.vue` |

---

## 3. 总体架构与核心设计

### 3.1 总体协作架构

~~~mermaid
flowchart TB
    subgraph Backend["go-blade 后端与 PostgreSQL"]
        MIG["000031_navigation_notice_and_workbench.up.sql<br/>101 -> 200(sort=12) / 条件下线100 / 回流防护 / 顶栏迁绑"]
        SYS["services/system<br/>GetRoutes / GetMenuTree / GrantTree / TopMenu"]
        DSK["services/desk<br/>ListNotices & GetNotice (AUTHENTICATED)"]
        COM["services/commerce<br/>listRefundReviews & getPaymentDiscrepancies"]
    end

    subgraph Frontend["Saber 前端核心链路"]
        WV["src/utils/workspaceView.ts<br/>isAdminWorkspace / hasAuthorizedRoute / resolveWorkspaceTitle"]
        SHELL["主布局壳层 (6 处同源命名 + 导航收敛)<br/>logo.vue(button) · sidebar(固定第1项) · top-menu(v-if=hasGroups)<br/>user-actions · search · tags · permission.ts"]
        WEL["src/views/wel/index.vue<br/>双重门控: permission[code] && routeInMenuAll"]
        NRD["src/views/wel/components/notice-reader-drawer.vue<br/>DetailDrawer + useRemoteDetail + getNotice<br/>sanitizeNoticeHtml + NoticeEditor(disabled)"]
    end

    MIG --> SYS
    SYS -->|menuAll & permission & topMenuGroups| WV
    WV --> SHELL
    WV --> WEL
    DSK --> WEL
    DSK --> NRD
    COM --> WEL
    WEL -->|点击公告| NRD
~~~

### 3.2 后端与数据库详细设计 (`BE-01` ~ `BE-02`)

1. **迁移 `000031_navigation_notice_and_workbench.up.sql`（详细见 [DB-REQ-2026-051](../database/DB-REQ-2026-051-workspace-navigation-refactor.md)）**：
   - 将 `1123598815738675101` 移至 `parent_id = 1123598815738675200`、`sort = 12`。
   - 检测 `1123598815738675100` 是否仍存在其他 `is_deleted = 0` 子菜单或按钮；无则标记 `is_deleted = 1`。
   - 清理不持有 `200` 且不持有 `notice:add`/`notice:delete` 的纯读者角色在 `blade_role_menu` 中的 `100`/`101`/`313`；对持有 `notice:add`/`notice:delete` 的角色幂等补齐 `200` 与 `101`。
   - 对 `blade_top_menu_setting` 中绑定过 `100` 的记录幂等改绑 `101`，并仅在 `100` 下线后清理 `100` 旧绑定。
2. **后端契约与门禁校准 (`BE-02`)**：
   - 核验 `api/proto/desk/v1/desk.proto` 中 `ListNotices` 与 `GetNotice` 保持 `auth.access: AUTHENTICATED`，确保所有已登录用户无需 `desk:notice:view` 按钮权限即可在首页拉取与阅读公告正文。
   - 核验 `services/system`、`services/desk` 测试中若存在依赖 `100`/`101` 原树结构或默认 `user` 角色含 `101` 的断言，做精准对齐更新；执行 `scripts/check-proto.ps1`、`scripts/check.ps1` 与 PG 18 红线检查。

### 3.3 前端详细设计 (`FE-01` ~ `FE-04`)

#### 3.3.1 能力视角与 6 处同名统一 (`src/utils/workspaceView.ts`)

- **能力判定与门控 API 契约**：
  - `WORKSPACE_HOME_PATH = '/wel/index'`、`isWorkspaceHomePath(path?)`：将 `'/'`、`'/wel'`、`'/wel/index'` 识别为首页/工作台路径；
  - `isAdminWorkspace({ isAdmin, permission })`：当 `isAdmin === true` 或 `permission` 存在任意后台管理/运营类权限码（精确匹配 `'*'`、`'*:*'`、`'*:*:*'`、`'notice:add'`、`'notice:delete'`、`'vpn:subscription:grant'`，或前缀匹配 `'system:'`、`'user:'`、`'dept:'`、`'role:'`、`'menu:'`、`'dict:'`、`'param:'`、`'post:'`、`'tenant:'`、`'region:'`、`'topmenu:'`、`'log:'`、`'attach:'`、`'oss:'`、`'client:'`、`'report:'`、`'ai:'`、`'commerce:catalog:'`、`'commerce:inventory:'`、`'commerce:asset:'`、`'commerce:order:'`、`'commerce:reconcile:'`、`'commerce:settings:'`、`'commerce:payment:'`、`'commerce:promo:'`、`'vpn:panel:'`、`'vpn:account:'`、`'vpn:plan:'`、`'vpn:settings:'`）时返回 `true`；普通用户/买家/VIP 权限（`commerce:shop:*`、`commerce:me:*`、`vpn:subscription:self`、`vpn:subscription:link`、`desk:notice:view` 等）均返回 `false`。
  - **关键不变量**：函数签名不接收 `roles` 与 `userStore.menu`，确保：
    1. 绝不写死 `vip`/`user` 等角色名；
    2. 切换 `top-menu.vue` 分组导致 `userStore.menu` 变更时，视角始终稳定不变。
  - **路由门控辅助函数**：
    - `collectAuthorizedRoutePaths(menus: MenuItem[] = []): Set<string>`：递归收集 `userStore.menuAll` 中未配置 `meta?.target` 的全部非空 `path`；
    - `hasExactPermission(permission, code)`：严格执行 `permission?.[code] === true`，不做 `isAdmin` 或通配符穿透；
    - `hasAuthorizedRoute(permission, authorizedPaths, codes, routePath)`：要求 `authorizedPaths.has(routePath)` 且 `codes` 至少一项满足 `hasExactPermission`。
  - **命名与内置项解析**：`resolveWorkspaceHomeMeta(isAdminView)`、`resolveWorkspaceHomeTitle(translate, isAdminView)`、`createFixedHomeMenuItem(isAdminView)`、`prependFixedHomeMenu(menus, isAdminView)`（管理端图标 `DataBoard` / `route.workspace`，用户端图标 `House` / `route.dashboard`）。
- **6 处统一映射表**：

| 序号 | 位置 | 文件 | 用户端文案 (zh / en) | 管理端文案 (zh / en) |
| :-: | --- | --- | --- | --- |
| 1 | 主导航固定第 1 项 | `src/page/index/sidebar/index.vue`（及顶部水平菜单一致渲染） | 首页 / Home | 工作台 / Workspace |
| 2 | 页面 H1 标题 | `src/views/wel/index.vue` (`PageContainer :title`) | 首页 / Home | 工作台 / Workspace |
| 3 | 头像下拉菜单第 1 项 | `src/page/index/user-actions.vue` | 首页 / Home | 工作台 / Workspace |
| 4 | 命令面板页面与动作项 | `src/page/index/search.vue` | 首页 / Home | 工作台 / Workspace |
| 5 | 多标签页标题 | `src/page/index/tags.vue` | 首页 / Home | 工作台 / Workspace |
| 6 | 浏览器标题栏 | `src/permission.ts` (`afterEach` + `dynamic-router`) | 首页 \| … / Home \| … | 工作台 \| … / Workspace \| … |

#### 3.3.2 固定导航首项与可点击语义 Logo

- **固定导航首项**：通过 `prependFixedHomeMenu(menu, isAdminView)` 在主导航首项固定注入 `createFixedHomeMenuItem(isAdminView)`（`id: '__workspace_home__'`、`path: '/wel/index'`、管理端 `DataBoard` / 用户端 `House`），并过滤顶层已有 `/wel/index` 条目防止重复。由于仅在视图层固定注入，不污染后端 `blade_menu`，在 `side`、`top` 与 `mix` 三种布局模式下均稳居第 1 项。
- **可点击语义 Logo (`src/page/index/logo.vue`)**：
  - 将内部 `<div class="saber-logo_brand">` 替换为 `<button type="button" class="saber-logo_brand" :aria-label="logoAriaLabel" @click="goHome">`，点击跳转 `/wel/index`；
  - 保留紧凑模式（`isCompact`）折叠逻辑，补充可聚焦视觉反馈（`:focus-visible`）及零原生默认边框重置样式（使用主题 Token，符合 `style-audit`）。

#### 3.3.3 `mix` 布局顶栏去重渲染 (`src/page/index/top/top-menu.vue`)

- 移除原 `<template v-else>` 平铺复制 `menu` 一级菜单的分支；整条顶部分组栏外层 `.saber-top-menu-shell` 改为 `v-if="hasGroups"`（即 `topMenuGroups.length > 0`）。
- 监听 `hasGroups`：当 `hasGroups` 从 `false` 变为 `true` 时，在 `nextTick` 中调用 `bindMenuScroll()`，重新绑定 `menuScrollbar.value.wrapRef` 的 `scroll` 监听、`ResizeObserver` 与 `useNavHoverPill` 悬浮胶囊；当 `hasGroups` 变为 `false` 时调用 `unbindMenuScroll()` 与 `hidePill()` 释放监听。

#### 3.3.4 首页重构与 `notice-reader-drawer.vue` (`src/views/wel/`)

- **API 静默支持 (`src/api/commerce/payment.ts`)**：
  - `getPaymentDiscrepancies(current, size, query, silentError = false)` 增加第 4 个可选参数 `silentError = false`，传入 `true` 时附带 `{ meta: { silentError: true } }`（与 `listRefundReviews` 签名及实现对齐）。
- **`src/views/wel/index.vue` 双重门控矩阵**：
  - 取消 `useCommerceAction` 引入；通过 `authorizedPaths = computed(() => collectAuthorizedRoutePaths(userStore.menuAll))` 结合 `hasAuthorizedRoute(userStore.permission, authorizedPaths.value, code, path)` 控制每张卡片与操作：
    - 买家域能力：`canViewShop`（`commerce:shop:view` + `/commerce/shop`）、`canViewAssets`（`commerce:me:assets` + `/commerce/my-assets`）、`canViewOrders`（`commerce:me:orders` + `/commerce/my-orders`）；
    - 服务/VIP 域能力：`canViewSubscriptions`（`vpn:subscription:self` + `/vpn/my-subscriptions`）；
    - 管理域运营计数：`canReviewRefunds`（`commerce:order:view` + `/commerce/orders` -> `listRefundReviews(1, 1, {}, true)` 静默读取待审数 `total`）、`canViewReconcile`（`commerce:reconcile:view` + `/commerce/reconciliation` -> `getPaymentDiscrepancies(1, 1, { status: 'OPEN' }, true)` 静默读取未解决差异数 `total`，具体状态值与后端契约对齐）；
    - 公告管理入口：`canManageNotices`（`authorizedPaths.value.has('/desk/notice')`）。
  - **视角差异化布局**：
    - 当 `isAdminView === true`（管理端「工作台」）：Hero 区域与卡片优先聚焦运营概览——待办消息摘要（未读/待处理）、退款待审核计数（可跳转 `/commerce/orders?tab=refund-review`）、支付对账未解决差异计数（可跳转 `/commerce/reconciliation`）、管理快捷入口、待办列表与最新公告；仅当管理员同时拥有买家授权时才额外显示个人资产/订单，未授权时彻底不渲染个人空余额/空订单。
    - 当 `isAdminView === false`（用户端「首页」）：Hero 区域与卡片保留个人消费与服务概览——可用余额、当前有效订阅（VIP 模块按 `canViewSubscriptions` 零渲染、零多余请求）、个人最近订单、我的待办与消息、常用入口与最新公告。
  - 每次 `loadWorkspace()` 仅对已通过双重门控的模块并发发起请求，并保留 `AbortController` + `sessionGeneration` 防过期覆盖机制。
- **公告直读抽屉 (`src/views/wel/components/notice-reader-drawer.vue`)**：
  - 对外属性：`modelValue: boolean`、`noticeId?: string`、`initialNotice?: NoticeRecord | null`、`canManageNotices?: boolean`；事件：`update:modelValue`、`manage`。
  - 内部复用：
    - `<detail-drawer size="lg" ...>` 承接加载态、失败态（`@retry`）与关闭重置；
    - `useRemoteDetail` 调用 `getNotice(id)` 拉取完整详情（抽屉关闭或切换 ID 时清空旧状态与过期响应）；
    - `sanitizeNoticeHtml` 清洗正文 HTML 后交给 `<notice-editor :model-value="safeHtml" disabled />` 只读渲染，配合 `<dict-tag code="notice" ... />` 展示公告分类与发布时间；
    - `#footer` 中提供「关闭」按钮，且仅当 `canManageNotices` 为 `true` 时显示「管理公告」按钮，点击后关闭抽屉并跳转 `/desk/notice`。

---

## 4. 工单拆解与波次执行计划

### 4.1 后端工单（`go-blade`）

| 工单号 | 波次 | 标题 | 依赖 | 交付与验收摘要 |
| :--- | :---: | :--- | :--- | :--- |
| `BE-01` | Wave 1 | 新增迁移 `000031_navigation_notice_and_workbench.up.sql` | 无 | `101` 迁至 `200` (`sort=12`)、条件逻辑下线 `100`、授权树回流防护（纯读者清理 `100`/`101`/`313`，管理角色补 `200`+`101`）、`blade_top_menu_setting` 幂等改绑与条件清理；空库与存量 PG 18 验证；零外键/CHECK/触发器/生成列 |
| `BE-02` | Wave 2 | 后端菜单/通知契约核验与全仓回归 | `BE-01` | 核验 `services/system`、`services/desk`、`scripts/cmd/migrate`、`postgres_manifest.json` 零破坏及既有单测对齐，跑通 `check-proto.ps1` 与 `check.ps1` |

### 4.2 前端工单（`Saber`）

| 工单号 | 波次 | 标题 | 依赖 | 交付与验收摘要 |
| :--- | :---: | :--- | :--- | :--- |
| `FE-01` | Wave 2 | 能力视角判定、6 处命名统一、内置固定首页导航与语义化 Logo | 无 | `src/utils/workspaceView.ts`、`sidebar/index.vue`、`logo.vue`（语义 `<button>`）、`user-actions.vue`、`search.vue`、`tags.vue`、`permission.ts`、`dynamic-router.ts` 与 i18n 词条 |
| `FE-02` | Wave 2 | `mix` 布局顶栏去重渲染与动态悬浮胶囊重绑 | `FE-01` | `src/page/index/top/top-menu.vue` 仅 `topMenuGroups.length > 0` 渲染分组条，并在 `hasGroups` 变为 `true` 时重新绑定滚动监听与悬浮胶囊 |
| `FE-03` | Wave 2 | 首页双重门控重构、管理端运营待办与公告直读抽屉 | `FE-01, BE-01` | `payment.ts` 补 `silentError`、`wel/index.vue` 移除 `useCommerceAction` 并严格双校验、管理端聚合运营待办与计数、新增 `notice-reader-drawer.vue` |
| `FE-04` | Wave 3 | 前端单元测试、全套构建审计、测试文档与需求索引更新 | `FE-01~FE-03, BE-02` | 新增导航与首页单元测试，跑通 `type-check`/`style-audit`/`i18n-audit`/`test:i18n`/`build`，补齐 `TEST-REQ-2026-051-*.md` 并同步 `requirements-index.md` |

---

## 5. 风险防护与验证门禁

1. **既改代码零破坏**：实施全过程严禁回退工作区既有改动。
2. **禁止视角依赖易变状态**：单元测试必须覆盖「仅切换顶部导航分组（导致 `userStore.menu` 变窄但 `userStore.permission` 不变）时 6 处命名稳定不跳变」及「自定义角色别名（非 `vip`/`user`）按权限码精准判定」场景。
3. **验证门禁**：
   - 后端：`.\scripts\check-proto.ps1`、`.\scripts\check.ps1 -Target all` 及 PG 18 空库/存量升级迁移验证；
   - 前端：`pnpm type-check`、`pnpm style-audit`、`pnpm i18n-audit`、`pnpm test:i18n`、`pnpm build` 及定向 `node --test` 单测。

---

## 6. 变更记录

| 日期 | 版本 | 变更内容 | 原因 | 影响 | 修改人 |
| --- | --- | --- | --- | --- | --- |
| `2026-12-07` | `0.1` | 初稿：冻结 5 项核心架构决策、`BE-01`~`BE-02` 与 `FE-01`~`FE-04` 工单拆解 | 需求技术架构与工单定稿 | `go-blade`、`Saber` | Antigravity |
