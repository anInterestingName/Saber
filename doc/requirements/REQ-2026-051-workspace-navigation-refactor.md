# 工作台导航架构重构、视角命名统一与首页权限门控需求文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 需求名称 | 工作台导航架构重构、视角命名统一与首页权限门控 |
| 需求编号 | `REQ-2026-051` |
| 文档版本 | `0.1` |
| 所属模块 | Saber 主布局与导航（`sidebar`、`logo`、`top-menu`、`user-actions`、`search`、`tags`、`permission`）、首页/工作台（`views/wel`）、系统通知菜单体系（`go-blade` PostgreSQL 迁移 `000031` 与 `services/system`、`services/desk`） |
| 目标版本/迭代 | 单期全端交付（`BE-01`~`BE-02`、`FE-01`~`FE-04`） |
| 文档状态 | 开发中 |
| 产品负责人 | Antigravity |
| 技术负责人 | Antigravity |
| 创建日期 | `2026-12-07` |
| 最后更新日期 | `2026-12-07` |
| 关联事项 | [数据库设计](../database/DB-REQ-2026-051-workspace-navigation-refactor.md) · [详细设计](../design/DESIGN-REQ-2026-051-workspace-navigation-refactor.md) · 测试文档（待 Wave 3 补齐） |

---

## 2. 摘要与目标

### 2.1 摘要

当前系统的导航结构、视角命名与首页入口存在五项结构性割裂：其一，`/wel/index` 未固定在导航首项且顶部 Logo 不可点击回首页；其二，首页在不同位置混用「工作台」「首页」「Workspace」「Home」且缺乏基于能力集合的视角判定；其三，「通知公告」(`1123598815738675101`) 挂在独立一级目录「工作台」(`1123598815738675100`) 下，导致与内置首页概念重叠，且普通用户需要通过该菜单入口阅读公告；其四，`mix` 布局在未配置顶部分组时，顶栏会平铺复制侧栏一级菜单造成重复渲染；其五，`/wel/index` 通过 `useCommerceAction` 触发 `isAdmin` 穿透校验，导致管理员看到个人空余额/空订单并产生冗余报错请求，同时普通用户缺乏首页直读公告抽屉。本次通过一期协同改造统一导航入口、视角命名、菜单归属与首页双重门控体验。

### 2.2 需求目标

1. **统一导航锚点**：将首页/工作台固化为左侧/顶部主导航固定第 1 项（路由固定 `/wel/index`，不入 `blade_menu`），并将品牌 `logo.vue` 升级为可点击返回 `/wel/index` 的语义 `<button>`。
2. **统一视角命名**：基于当前登录主体真实能力集合判定用户端/管理端视角（绝不硬编码 `vip`/`user` 等角色名，且不依赖随顶部分组切换的 `userStore.menu`），实现 6 处入口名称完全一致（用户端「首页 / Home」、管理端「工作台 / Workspace」）。
3. **理顺菜单层级与授权树**：将「通知公告」迁入「系统管理」(`1123598815738675200`) 二级菜单（`sort = 12`），按子菜单存量安全逻辑下线原「工作台」一级目录(`1123598815738675100`)，并做授权树回流防护与顶栏关联幂等迁绑。
4. **消除 `mix` 布局顶栏重复**：无顶部菜单分组（`topMenuGroups.length === 0`）时不渲染顶部分组切换条，防止与侧栏一级菜单重复；动态出现分组时自动恢复滚动与悬浮胶囊。
5. **重构首页门控与公告阅读闭环**：取消 `isAdmin` 对买家入口的穿透，严格执行「精确权限码 + 路由存在于当前已授权菜单」双重门控；区分管理端运营待办与用户端消费概览，并上线 `notice-reader-drawer.vue` 公告直读抽屉。

### 2.3 非目标（范围外）

- **不重命名后端既有通知路由与权限码**：继续沿用 `/desk/notice` 路由路径、`views/desk/notice` 前端组件路径、`ListNotices`/`GetNotice`（`AUTHENTICATED`）及 `notice:add`/`notice:delete`/`desk:notice:view` 权限契约。
- **不把内置 `/wel/index` 写入 `blade_menu` 授权表**：首页/工作台作为所有已登录用户的固定入口由前端静态路由与导航壳层保障，不进入角色菜单授权树。
- **不引入硬编码角色白名单或 `blade_commerce_*` 表变更**：视角判定禁止硬编码 `vip`/`user` 等角色名；数据库迁移严守零外键、零业务 `CHECK`、零触发器、零生成列红线。

---

## 3. 用户故事与范围

### 3.1 用户故事

| 故事编号 | 优先级 | 用户故事 | 典型场景 | 依赖 |
| --- | --- | --- | --- | --- |
| `US-001` | Must | 作为任意已登录用户，我希望在主导航第 1 项和点击左上角 Logo 时都能直达 `/wel/index`，并在菜单、标题栏、标签页、命令面板与头像菜单看到一致的「首页 / Home」或「工作台 / Workspace」名称。 | 登录后从业务子页面快速回到主概览页，或切换顶栏分组与中英文语言 | 无 |
| `US-002` | Must | 作为系统管理员，我希望「通知公告」统一归入「系统管理」二级菜单，原冗余「工作台」一级目录自动下线，且普通用户角色不会因菜单调整获得管理页面入口。 | 系统升级后查看左侧菜单栏及「角色管理 -> 权限设置」授权树 | 无 |
| `US-003` | Must | 作为混合导航模式（`mix`）用户，我希望在租户未配置任何顶部菜单分组时，顶栏不再平铺重复的一级菜单；当存在顶部分组时正常展示并具备平滑滚动与悬浮胶囊。 | 以默认 `mix` 布局登录仅含常规菜单的租户，或后续新增顶部菜单分组 | 无 |
| `US-004` | Must | 作为运营/系统管理员，我希望进入「工作台」时只看到运营待办消息、退款待审核计数、支付对账未解决差异计数、已授权管理入口与最新公告，而不会看到空的个人余额或订单卡片。 | 纯管理员角色（无买家菜单）日常上线处理退款审核与支付对账异常 | `US-001` |
| `US-005` | Must | 作为普通买家/会员用户，我希望在「首页」直接点击公告卡片即可在右侧抽屉只读阅读公告全文，且 VIP/VPN 等订阅模块仅在具备对应权限与菜单时显示。 | 普通用户登录查看个人余额、最新公告与（如已授权）个人订阅状态 | `US-001`, `US-002` |

### 3.2 范围内

- `go-blade`：新增迁移 `deploy/sql/postgresql/migrations/000031_navigation_notice_and_workbench.up.sql`；核验与适配 `services/system`、`services/desk` 及全仓自动化与 PostgreSQL 红线检查。
- `Saber`：
  - 新增 `src/utils/workspaceView.ts`（能力集合视角判定与统一命名解析）；
  - 更新 `src/page/index/logo.vue`、`src/page/index/sidebar/`、`src/page/index/top/top-menu.vue`、`src/page/index/user-actions.vue`、`src/page/index/search.vue`、`src/page/index/tags.vue`、`src/permission.ts`、`src/router/dynamic-router.ts`（视角感知标题协同）；
  - 更新 `src/api/commerce/payment.ts`（`getPaymentDiscrepancies` 补 `silentError`）、`src/views/wel/index.vue`、新增 `src/views/wel/components/notice-reader-drawer.vue`、`src/lang/locales/{zh-cn,en}/*`；
  - 补充单元测试并完成全套前端门禁及测试文档归档。

### 3.3 范围外

- 新增动态自定义工作台拖拽布局或个人仪表盘组件持久化配置。
- 修改 `000001_base_schema.up.sql` 或 `000002_reference_seed.up.sql` 既有历史迁移文件。
- 调整 `ListNotices` / `GetNotice` 现有接口认证模式或新建独立公告阅读接口。

---

## 4. 业务流程

### 4.1 流程说明

1. 用户登录并完成用户信息、权限集合、完整菜单树（`menuAll`）与顶部分组（`topMenuGroups`）加载。
2. 前端通过 `workspaceView.ts` 的 `isAdminWorkspace` 基于 `userStore.isAdmin` 与 `userStore.permission` 能力集合判定当前视角（管理端 / 用户端），并同步至导航第 1 项、首页 H1、头像菜单、命令面板、标签页与浏览器标题。
3. 主布局根据 `topMenuGroups.length > 0` 决定是否渲染 `top-menu.vue` 顶部分组切换条；侧栏固定挂载 `/wel/index` 为首项。
4. 用户进入 `/wel/index` 时，页面针对每个业务模块执行「精确权限码 + 目标路由存在于当前已授权菜单」双重门控：仅加载并渲染当前账号真正拥有且可达的模块；点击公告条目直接弹出 `notice-reader-drawer.vue` 只读抽屉阅读详情。

### 4.2 业务流程图

~~~mermaid
flowchart TD
    A([用户登录进入系统]) --> B[加载 userInfo / permission / menuAll / topMenuGroups]
    B --> C{isAdminWorkspace?}
    C -- 是 --> D[视角: 工作台 / Workspace]
    C -- 否 --> E[视角: 首页 / Home]
    D & E --> F[同步 6 处命名 + 固定导航第 1 项 /wel/index]
    F --> G{mix 布局且 topMenuGroups.length > 0?}
    G -- 是 --> H[渲染顶部分组条并绑定滚动与悬浮胶囊]
    G -- 否 --> I[隐藏顶部分组条避免平铺重复]
    F --> J[进入 /wel/index 执行权限+已授权菜单双重门控]
    J --> K{具备管理端运营能力?}
    K -- 是 --> L[加载待办消息/退款待审/对账差异/管理快捷入口/公告]
    K -- 否 --> M[按权限+菜单加载个人余额/订阅/订单/快捷入口/公告]
    L & M --> N[点击公告条目]
    N --> O[打开 notice-reader-drawer.vue 只读阅读]
    O --> P{拥有 /desk/notice 授权菜单?}
    P -- 是 --> Q[抽屉底部显示「管理公告」跳转入口]
    P -- 否 --> R[仅展示「关闭」按钮]
~~~

### 4.3 异常与替代流程

| 编号 | 触发条件 | 系统行为 | 用户提示 | 数据是否改变 |
| --- | --- | --- | --- | :---: |
| `EX-001` | 管理员账号同时未获授权任何买家菜单（`/commerce/shop`、`/commerce/my-assets`、`/commerce/my-orders`） | 不渲染个人余额/订单卡且不发起对应请求，避免无意义 403/空卡 | 无冗余报错弹窗，专注展示管理运营待办 | 否 |
| `EX-002` | `listRefundReviews` 或 `getPaymentDiscrepancies` 计数接口在工作台静默查询失败 | 传入 `silentError = true`，本地保留降级占位（`—`）或容错状态，不影响页面主区域操作 | 不弹出阻塞性错误轻提示 | 否 |
| `EX-003` | `notice-reader-drawer.vue` 加载单条公告详情失败 | 触发 `DetailDrawer` 失败态并清空旧详情内容 | 显示加载失败提示与「重试」按钮 | 否 |
| `EX-004` | 某租户在升级前曾于 `/desk` (`100`) 下挂载自定义子菜单 | 迁移 `000031` 检测到 `100` 下仍有活跃子菜单时跳过下线 `100`，仅迁移 `101` 至 `200` | 保持自定义目录可见且「通知公告」正常迁入系统管理 | 否（保护自定义菜单） |

---

## 5. 功能需求与验收标准

### 5.1 `REQ-001` 内置固定首项导航与语义化可点击 Logo

- 关联用户故事：`US-001`
- 优先级：Must
- 处理规则：
  1. 侧栏与顶部水平菜单首项固定注入指向 `/wel/index` 的导航项（使用 `House` 图标，不写入后端 `blade_menu` 表）。
  2. `src/page/index/logo.vue` 由纯展示 `<div>` 改为语义化 `<button type="button">`，点击导航至 `/wel/index`，具备明确 `aria-label`、键盘 `Enter`/`Space` 可达性与焦点样式。
  3. 仅当非静态路由配置试图占用 `/wel/index` 时由动态路由层过滤，确保固定首项唯一性。
- 验收标准：
  - `AC-001`：Given 任意已登录账号进入任意主布局（`side`/`top`/`mix`），When 查看主导航第 1 项，Then 必为 `/wel/index` 入口且数据库中不存在冗余 `/wel/index` `blade_menu` 行。
  - `AC-002`：Given 用户处于任意业务子页面，When 点击顶部或侧栏品牌 Logo（或通过键盘聚焦后按 Enter），Then 页面跳转至 `/wel/index`。

### 5.2 `REQ-002` 基于能力集合的视角判定与 6 处同名统一

- 关联用户故事：`US-001`
- 优先级：Must
- 处理规则：
  1. 新增 `src/utils/workspaceView.ts`，导出 `isAdminWorkspace` 等纯函数：仅基于 `isAdmin` 与 `permission` 能力集合判定（若 `isAdmin === true` 或持有任意后台运营/管理类权限码，即判定为管理端视角；否则为用户端视角）。
  2. **严禁**硬编码 `vip`、`user` 等具体角色名判断视角；**严禁**依赖会随顶部分组切换而变化的 `userStore.menu`。
  3. 用户端统一显示「首页」（英文 `Home`），管理端统一显示「工作台」（英文 `Workspace`），以下 6 处必须完全一致且随语言与账号切换实时同步：
     - 主导航内置第 1 项；
     - `/wel/index` 页面 H1（`PageContainer :title`）；
     - 头像下拉菜单第 1 项（`user-actions.vue`）；
     - 命令面板页面项与快捷动作项（`search.vue`）；
     - 多标签页 `/wel/index` 页签名称（`tags.vue`）；
     - 浏览器窗口标题（`permission.ts`）。
- 验收标准：
  - `AC-003`：Given 仅持买家/基础权限的用户（含任意自定义名称普通角色），When 切换顶部分组或中英文语言，Then 上述 6 处全部统一显示「首页」/「Home」。
  - `AC-004`：Given 持有后台运营/管理类权限码（即使角色别名非 `admin`）或 `isAdmin` 账号，When 切换顶部分组或中英文语言，Then 上述 6 处全部统一显示「工作台」/「Workspace」。

### 5.3 `REQ-003` 「通知公告」迁入系统管理与授权树回流防护

- 关联用户故事：`US-002`
- 优先级：Must
- 处理规则：
  1. 数据库迁移 `000031_navigation_notice_and_workbench.up.sql` 将 `1123598815738675101`（`code='notice'`，保留 `path='/desk/notice'`、`component='views/desk/notice'`）的 `parent_id` 迁至 `1123598815738675200`（系统管理），并设置 `sort = 12`。
  2. 仅当 `1123598815738675100`（`/desk`）下不存在其他 `is_deleted = 0` 子菜单或按钮时，将其逻辑下线（`is_deleted = 1`）。
  3. 授权树回流防护：
     - 针对无 `200`（系统管理）且无 `notice:add`(`...329`)/`notice:delete`(`...330`) 的纯读者角色（包括默认 `user` 角色 `1123598816738675202`），清理 `blade_role_menu` 中的 `100`、`101` 与 `313`（`desk:notice:view`）；因 `ListNotices`/`GetNotice` 已是 `AUTHENTICATED`，普通用户通过首页公告卡片直开只读抽屉阅读不受影响。
     - 针对持有 `notice:add` 或 `notice:delete` 的管理角色，幂等补齐 `200` 与 `101` 菜单关联，确保管理菜单与按钮授权树完整。
  4. 顶部菜单配置迁绑：`blade_top_menu_setting` 中绑定过 `100` 的 `(tenant_id, top_menu_id)` 幂等改绑至 `101`；仅当 `100` 已逻辑下线后删除旧 `menu_id = 100` 绑定。
  5. 严禁修改 `000001_base_schema.up.sql` 与 `000002_reference_seed.up.sql`，且全程遵守零外键/CHECK/触发器/生成列红线。
- 验收标准：
  - `AC-005`：Given 全新库与存量库分别执行至 `000031` 迁移，When 查询 `blade_menu`、`blade_role_menu`、`blade_top_menu_setting`，Then `101` 位于 `200` 下 `sort=12`，无其他子菜单时 `100` 已下线，纯读者角色不含 `100`/`101`/`313`，管理角色完整具备 `200`+`101`，顶栏绑定已平滑迁至 `101`，且 `VerifyPostgreSQLArchitectureRedlines` 零违规。

### 5.4 `REQ-004` 优化 `mix` 布局无顶部分组时的顶栏重复渲染

- 关联用户故事：`US-003`
- 优先级：Must
- 处理规则：
  1. `src/page/index/top/top-menu.vue` 仅在 `topMenuGroups.length > 0`（即 `hasGroups === true`）时渲染顶部分组切换条，彻底移除原先无分组时在顶栏平铺复制一级菜单的分支。
  2. 当 `hasGroups` 由 `false` 变为 `true` 时，自动在下一个 DOM 刷新周期重新绑定横向滚动监听、`ResizeObserver` 与 `useNavHoverPill` 悬浮胶囊。
- 验收标准：
  - `AC-006`：Given 系统处于 `mix` 布局且 `topMenuGroups` 为空，When 观察顶部导航栏，Then 顶栏不再平铺显示与侧栏重复的一级菜单。
  - `AC-007`：Given 系统处于 `mix` 布局且 `topMenuGroups` 由空异步加载为非空（或后续新增顶部分组），When 观察顶栏并悬浮/横向滚动分组项，Then 分组切换条正常展示，且悬浮胶囊与溢出左右滚动箭头可正常工作。

### 5.5 `REQ-005` 首页双重门控、视角差异化概览与公告直读抽屉

- 关联用户故事：`US-004`, `US-005`
- 优先级：Must
- 处理规则：
  1. 移除 `src/views/wel/index.vue` 中 `useCommerceAction` 的调用，取消 `isAdmin` 对买家入口的穿透。
  2. 所有功能按钮、统计卡片与数据请求统一遵循「精确权限码（`userStore.permission[code] === true`）+ 目标路由存在于当前已授权菜单（`userStore.menuAll`）」双重门控。
  3. **用户端视角**：保留个人消费与服务概览（可用余额、当前有效订阅、最近订单、我的待办与消息、常用入口、最新公告）；VIP/VPN 订阅模块按精确权限与菜单自动显隐，未授权时零 DOM 渲染、零多余请求。
  4. **管理端视角**：聚焦运营待办，包括：
     - 个人/运营待办消息摘要与待办列表；
     - 退款待审核计数（`listRefundReviews(1, 1, {}, true)`，仅当具备审核权限与 `/commerce/orders` 菜单时请求）；
     - 支付对账未解决差异计数（`getPaymentDiscrepancies` 补 `silentError` 参数并静默调用，仅当具备对账权限与 `/commerce/reconciliation` 菜单时请求）；
     - 已授权管理快捷入口与最新公告；
     - 未被同时授予买家菜单时不展示个人空余额/空订单卡片。
  5. 新增 `src/views/wel/components/notice-reader-drawer.vue`，复用 `DetailDrawer`、`useRemoteDetail`、`getNotice`、`sanitizeNoticeHtml` 与 `NoticeEditor` 只读模式；点击首页公告条直接打开抽屉阅读全文，拥有 `/desk/notice` 授权菜单的角色在抽屉保留「管理公告」跳转入口。
- 验收标准：
  - `AC-008`：Given 纯管理员账号（无买家菜单/权限）登录 `/wel/index`，When 页面加载完成，Then 不渲染个人空余额/空订单卡片、不请求买家资产/订单接口，且正确展示运营待办指标（含退款待审与对账未解决差异计数，若已授权）。
  - `AC-009`：Given 无 VIP/VPN 菜单及权限的普通用户登录 `/wel/index`，When 页面加载完成，Then 不渲染 VIP/订阅卡片且不发起 `listMySubscriptions` 请求；点击公告列表任意条目时弹出只读抽屉完整显示公告内容，且抽屉内不显示「管理公告」按钮；拥有 `/desk/notice` 菜单的管理员打开抽屉时显示「管理公告」跳转按钮。

---

## 6. 业务规则与约束

| 规则编号 | 规则 | 适用范围 | 违反时行为 |
| --- | --- | --- | --- |
| `BR-001` | 视角判定只依赖 `isAdmin` 与 `permission` 能力集合，禁止写死角色名（如 `vip`/`user`）或依赖 `userStore.menu` | `workspaceView.ts` 及所有 6 处命名消费点 | 判定失真或切换顶部分组时标题跳变 |
| `BR-002` | 首页卡片/按钮渲染与前置请求必须同时校验「精确权限码 + 路由存在于 `userStore.menuAll`」，禁止 `isAdmin` 穿透买家逻辑 | `views/wel/index.vue` | 拒绝越权渲染与无效 API 请求 |
| `BR-003` | 历史迁移文件 `000001`/`000002` 保持原样只读，所有菜单调整由 `000031` 幂等完成并遵守零外键/CHECK/触发器/生成列红线 | `go-blade` 迁移链 | 架构红线静态/集成检查失败 |

---

## 7. 认证与访问边界

### 7.1 资源归属

| 资源 | 归属类型 | 归属字段 | 字段来源 | 说明 |
| --- | --- | --- | --- | --- |
| 菜单与按钮定义 (`blade_menu`) | 实例级（平台全局字典） | 无 | 迁移 `000031` / 平台管理员维护 | 平台非默认租户继续过滤平台专属菜单 |
| 角色菜单关联 (`blade_role_menu`) | 关联表（随角色所属租户） | 无（经 `role_id` 关联租户角色） | 角色授权逻辑 / 迁移 `000031` | 清理纯读者角色 `100`/`101`/`313` 仅针对无管理能力角色 |
| 顶部菜单配置 (`blade_top_menu_setting`) | 租户关联表 | `tenant_id` | 服务端租户上下文 / 迁移 `000031` | 按 `(tenant_id, top_menu_id)` 幂等改绑 |
| 通知公告 (`blade_notice`) | 租户业务表 | `tenant_id` | `jwt.RequireTenantClaims` | `ListNotices` / `GetNotice` 按租户隔离读取 |

### 7.2 当前访问规则

| 操作 | 是否需要登录 | 访问条件 | 失败行为 |
| --- | :---: | --- | --- |
| 访问 `/wel/index` | 是 | 已登录有效会话 | 重定向 `/login` |
| 首页阅读公告（`ListNotices`/`GetNotice`） | 是 | `AUTHENTICATED`（任意已登录租户用户） | 返回 401 或租户隔离空/404 |
| 进入「管理公告」（`/desk/notice`） | 是 | 角色菜单包含 `/desk/notice` 且按钮操作校验 `notice:add`/`notice:delete` | 隐藏跳转入口或返回 403 |
| 查询退款待审/支付对账差异计数 | 是 | 同时具备精确权限码与对应已授权菜单路径 | 不渲染对应指标且不发起请求 |

---

## 8. 质量要求与影响

### 8.1 非功能要求

- **兼容性**：保留 `/desk/notice` 路由与 `views/desk/notice` 组件路径，不破坏既有书签、外链及管理端入口；迁移 `000031` 同时兼容空库初始化与存量库升级。
- **可访问性与响应式**：`logo.vue` 使用原生 `<button>` 保证键盘焦点与屏幕阅读器语义；`notice-reader-drawer.vue` 复用 `DetailDrawer`，兼容桌面端与移动端视口；`top-menu.vue` 与 `wel/index.vue` 需通过 `1440px`、`1024px`、`375px` 响应式检验。
- **安全**：`notice-reader-drawer.vue` 必须对公告 HTML 执行 `sanitizeNoticeHtml` 清洗并通过 `NoticeEditor` 只读渲染，严禁裸 `v-html` 注入未清洗脚本。

### 8.2 数据与接口影响

| 影响项 | 是否涉及 | 需求层说明 | 关联设计 |
| --- | :---: | --- | --- |
| 新增/修改数据实体 | 是 | 不新增表，仅迁移调整 `blade_menu`、`blade_role_menu`、`blade_top_menu_setting` 数据 | [DB-REQ-2026-051](../database/DB-REQ-2026-051-workspace-navigation-refactor.md) |
| 新增/修改 API | 否 | 复用既有 `ListNotices`/`GetNotice`/`listRefundReviews`/`getPaymentDiscrepancies`，仅前端请求封装补 `silentError` | [DESIGN-REQ-2026-051](../design/DESIGN-REQ-2026-051-workspace-navigation-refactor.md) |
| 历史数据处理 | 是 | 存量角色授权与顶栏绑定由 `000031` 幂等迁移清理/改绑 | [DB-REQ-2026-051](../database/DB-REQ-2026-051-workspace-navigation-refactor.md) |
| 配置或部署变化 | 是 | 需随版本发布顺序执行 `000031` 数据库迁移 | [DB-REQ-2026-051](../database/DB-REQ-2026-051-workspace-navigation-refactor.md) |

### 8.3 依赖、风险与开放问题

| 编号 | 类型 | 内容 | 负责人 | 截止日期 | 状态/结论 |
| --- | --- | --- | --- | --- | --- |
| `ITEM-001` | 风险 | 存量环境若在 `1123598815738675100` 下手工新增过自定义子菜单，直接强制下线 `100` 会导致其子菜单悬空 | 后端负责人 | `2026-12-07` | 已规避：`000031` 显式判断 `NOT EXISTS` 活跃子菜单才下线 `100` |
| `ITEM-002` | 风险 | `go-blade` 单测或集成测试若硬编码旧菜单 `100`/`101` 树结构可能出现断言失败 | 后端负责人 | `2026-12-07` | 由 `BE-02` 核查并同步回归验证 |

---

## 9. 评审与变更

### 9.1 需求评审清单

- [x] 摘要、目标、非目标和范围已明确。
- [x] 用户故事可在目标迭代内完成。
- [x] 业务流程图与功能需求一致，并包含主要失败分支。
- [x] 每项 Must 需求都有可测试的验收标准。
- [x] 业务规则、状态和异常行为不存在明显冲突。
- [x] 认证要求、菜单授权与数据归属已明确。
- [x] 数据库、前端、配置影响已识别并建立对应设计文档。

### 9.2 变更记录

| 日期 | 版本 | 变更内容 | 原因 | 影响范围 | 修改人 |
| --- | --- | --- | --- | --- | --- |
| `2026-12-07` | `0.1` | 初稿：冻结工作台导航重构、能力视角 6 处命名统一、通知菜单迁移 `000031`、`mix` 顶栏去重及首页双重门控与公告抽屉需求 | 需求确认并进入实现阶段（Wave 0） | `go-blade`、`Saber` | Antigravity |
