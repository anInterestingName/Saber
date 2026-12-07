# 工作台导航架构重构、视角命名统一与首页权限门控测试文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 测试编号 | `TEST-REQ-2026-051` |
| 关联需求 | [REQ-2026-051](../requirements/REQ-2026-051-workspace-navigation-refactor.md) |
| 关联数据库设计 | [DB-REQ-2026-051](../database/DB-REQ-2026-051-workspace-navigation-refactor.md) |
| 关联详细设计 | [DESIGN-REQ-2026-051](../design/DESIGN-REQ-2026-051-workspace-navigation-refactor.md) |
| 需求索引 | [需求索引](../requirements-index.md) |
| 测试负责人 | Antigravity |
| 文档状态 | 开发与实库 PG 18 迁移验证已完成；浏览器端 5 项手工用例待执行 |
| 测试日期 | `2026-12-07`（工程自动化门禁执行日期） |
| 文档版本 | `0.2` |

---

## 2. 测试范围

- **测试目标**：验证 `REQ-2026-051` 全部 5 项核心改造的正确性、安全性、权限与菜单双重门控、跨布局稳定性、无障碍语义与双语一致性：
  1. 首页/工作台固定为主导航第 1 项（`/wel/index`，不写入 `blade_menu`），且 `logo.vue` 为可点击回 `/wel/index` 的语义 `<button>`；
  2. 基于能力集合（`workspaceView.ts` `isAdminWorkspace`）判定用户端/管理端视角（不硬编码角色名、不依赖随顶栏分组变化的 `userStore.menu`），实现主导航、页面 H1、头像下拉菜单、命令面板、多标签页、浏览器标题 6 处同名统一（用户端「首页 / Home」、管理端「工作台 / Workspace」）；
  3. 迁移 `000031_navigation_notice_and_workbench.up.sql` 将「通知公告」(`101`) 迁入「系统管理」(`200`, `sort=12`)，按需条件逻辑下线 `/desk` (`100`)，完成授权树回流防护（纯读者清理 `100`/`101`/`313`，管理角色补齐 `200`+`101`）与 `blade_top_menu_setting` 改绑；
  4. `mix` 布局在无顶部分组（`topMenuGroups.length === 0`）时不再平铺复制一级菜单，并在动态出现分组时重绑滚动监听与悬浮胶囊；
  5. `/wel/index` 取消 `useCommerceAction` / `isAdmin` 穿透，执行「精确权限码 + 已授权菜单」双重门控（非 VIP/管理端零多余请求与零空卡），管理端聚合待办/退款待审/对账差异静默计数，并支持通过 `notice-reader-drawer.vue` 原地只读阅读公告全文及按菜单权限展示「管理公告」跳转。
- **测试范围**：
  - **Saber 前端**：`src/utils/workspaceView.ts`、`src/page/index/{logo.vue,sidebar/index.vue,top/top-menu.vue,user-actions.vue,search.vue,tags.vue}`、`src/permission.ts`、`src/styles/top.scss`、`src/api/commerce/payment.ts`、`src/views/wel/{index.vue,components/notice-reader-drawer.vue}`、`src/lang/locales/{zh-cn,en}/{wel,layout,route}.ts`。
  - **go-blade 后端**：`deploy/sql/postgresql/migrations/000031_navigation_notice_and_workbench.up.sql`、`scripts/internal/migrateverify/navigation_migration_test.go`、`services/system/internal/server/navigation_migration_test.go` 及全仓后端/契约静态与单元测试门禁。
- **不测试内容**：自定义工作台拖拽排版、历史 `000001`/`000002` 修改及非本需求范围业务页面交互。

---

## 3. 测试环境与工程自动化验证记录

### 3.1 测试环境

| 项目 | 内容 |
| --- | --- |
| 前端版本/提交 | 当前工作区（包含 `REQ-2026-051` `FE-01`~`FE-04` 实现与单测） |
| 后端版本/提交 | 当前工作区（包含 `REQ-2026-051` `BE-01`~`BE-02` 与 `000031` 迁移） |
| 目标运行环境（手工用例） | 待联调环境部署后执行（需真实 PostgreSQL 实例 + 现代浏览器验证 `1440px` / `1024px` / `375px` 视口） |
| 测试账号规划 | 严禁记录密码或 Token：<br/>• `USER-BASIC`：仅持基础用户权限与 `commerce:shop:view`/`me:assets`/`me:orders`（无 `vpn:subscription:self`、无 `/desk/notice`）<br/>• `USER-VIP`：持 `USER-BASIC` 权限 + `vpn:subscription:self` + `/vpn/my-subscriptions`<br/>• `ADMIN-OPS`：管理/运营角色（无买家个人菜单 `/commerce/shop`、`/commerce/my-assets`、`/commerce/my-orders`，持有退款审核/对账权限与 `/desk/notice`）<br/>• `ADMIN-CUSTOM-ROLE`：角色别名非 `admin` 且仅持 `notice:add` 等管理权限的自定义角色账号 |

### 3.2 已完成工程自动化门禁记录（2026-12-07）

| 仓库 | 检查命令 | 实际结果 | 备注 |
| --- | --- | --- | --- |
| `Saber` | `node --test scripts/workspace-navigation.test.mjs` | **通过**（8/8 passed） | 覆盖 `workspaceView.ts`、6 处命名、`logo.vue`、`sidebar/index.vue`、`top-menu.vue`、`payment.ts` `silentError`、`wel/index.vue` 双门控/双视角及 `notice-reader-drawer.vue` |
| `Saber` | `pnpm run check` | **通过**（exit 0） | 含 `vue-tsc --noEmit && tsc --noEmit -p tsconfig.node.json`、`style-audit.mjs --fail-on-stale`（0 新增 error、0 陈旧基线/例外）、`i18n-audit.mjs`（5564 keys / 325 files / 0 errors）、`node --test "scripts/*.test.mjs"`（283/283 passed, 0 failed, 0 skipped） |
| `Saber` | `pnpm run build` | **通过**（exit 0） | `clean:dist && vite build` 生产构建成功 |
| `go-blade` | `.\scripts\check.ps1` | **通过**（exit 0） | 含 `gofmt`、`scripts` 10 包、Protobuf 桩同步、`policies.json` 29 规则与 `openapi.yaml` 契约门禁、`check-logging`（449 文件 0 违规）及 10 个核心模块 `go vet` + `go test -count=1` 全绿 |
| `go-blade` | `go test -v -count=1 -run TestNavigationMigration_000031 ./internal/migrateverify/...` | **通过**（4/4 PASS） | 配置 `BLADE_TEST_POSTGRES_DSN` 连接本机 PostgreSQL 18 实库（`6.340s`）：`StaticAndRedlines` PASS，且 `TestNavigationMigration_000031_PostgreSQL` 全部 3 个子用例（空库初始化至 `000031` + 红线、`000030` 增量升级与清理/改绑/幂等、自定义 `/desk` 子菜单保护）全部 PASS |
| `go-blade` | `go run ./cmd/migrate -dir ../deploy/sql/postgresql/migrations` | **通过**（exit 0） | 对本机运行库 `blade_go`（`127.0.0.1:5433`）完成备份后增量迁移 `000030` 与 `000031` 并校验 4 个独立 River Schema；实库确认 `100` 已下线（`is_deleted=1`）、`101` 已迁入 `200`（`sort=12`） |
| `go-blade` | `go test -v -count=1 -run TestNavigationNoticeAndWorkbenchTopology ./internal/server/...` | **通过**（2/2 subtests PASS） | SQLite 内存库验证默认迁移拓扑与自定义 `/desk` 子菜单保护场景 |

---

## 4. 目标环境手工验收测试用例

> 结果只能填写：`未执行`、`通过`、`失败`、`阻塞`或`不适用`。

### TC-001 实库 PostgreSQL `000031` 空库初始化、存量升级与幂等/红线验收

- 优先级：P0
- 关联验收标准：`AC-005`、`BR-003`、`EX-004`
- 前置条件：目标环境具备可连接的 PostgreSQL 实例并配置 `BLADE_TEST_PG_DSN`（或使用独立验证库）。
- 测试步骤：
  1. 在目标环境运行 `go test -v -count=1 -run TestNavigationMigration_000031 ./internal/migrateverify/...` 与全库迁移 CLI `scripts/cmd/migrate`。
  2. 分别检验「空库顺序迁移至 `000031`」与「`000030` 存量库升级至 `000031`」后的 `blade_menu`、`blade_role_menu` 与 `blade_top_menu_setting`。
  3. 验证存在自定义 `/desk` 子菜单时的保护分支及重跑 `000031` 的幂等性。
- 预期结果：
  1. `TestNavigationMigration_000031_PostgreSQL` 全子用例通过，`VerifyPublicArchitectureRedlines` 返回 0 违规，`blade_commerce_*` 无改动。
  2. `101` 位于 `200`（系统管理）下 `sort = 12`；无自定义子菜单时 `100` 已标记 `is_deleted = 1`；普通用户角色已清理 `100`/`101`/`313`；管理角色完整具备 `200`+`101`；原绑定 `100` 的顶栏分组已改绑 `101` 并清除旧 `100` 绑定。
- 实际结果：已在本机 PostgreSQL 18（`127.0.0.1:5433`）执行 `TestNavigationMigration_000031_PostgreSQL`（全部 3 个子用例通过，`6.340s`）及 `go run ./cmd/migrate` 对 `blade_go` 增量升级至 `000031`（备份后执行，4 个 River Schema 与校验和均通过；`100` `is_deleted=1`，`101` `parent_id=200`、`sort=12`）。
- 结果：通过
- 证据/缺陷：无（`TestNavigationMigration_000031_StaticAndRedlines` 与 `TestNavigationMigration_000031_PostgreSQL` 均 PASS，`go vet ./internal/migrateverify/...` 通过）

### TC-002 主导航固定第 1 项与语义化 Logo 跳转 `/wel/index`

- 优先级：P0
- 关联验收标准：`AC-001`、`AC-002`
- 前置条件：分别以 `USER-BASIC` 与 `ADMIN-OPS` 登录 Saber，进入任意子页面（如 `/commerce/shop` 或 `/system/user`）。
- 测试步骤：
  1. 检查左侧菜单栏（及 `top` 布局顶部菜单栏）第 1 项入口，核对即使后端返回空菜单时是否仍正常显示且不被空提示遮挡。
  2. 点击左上角品牌 Logo 图标/文字回到首页，再使用键盘 `Tab` 聚焦 Logo 观察焦点环并按 `Enter` 触发跳转。
  3. 打开「角色管理 -> 权限设置」授权树确认其中不存在冗余 `/wel/index` 菜单节点。
- 预期结果：
  1. 主导航第 1 项固定为 `/wel/index`，无空白遮挡提示，`blade_menu` 无 `/wel/index` 节点。
  2. 鼠标点击及键盘 `Tab` + `Enter` 均可顺畅返回 `/wel/index`，焦点态轮廓清晰可见。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-003 能力视角判定与 6 处命名统一（含顶部分组切换与双语切换）

- 优先级：P0
- 关联验收标准：`AC-003`、`AC-004`、`BR-001`
- 前置条件：准备 `USER-BASIC`、`USER-VIP`、`ADMIN-OPS`、`ADMIN-CUSTOM-ROLE`（含顶部分组配置租户）。
- 测试步骤：
  1. 分别登录上述账号，逐一检查 6 处显示：主导航第 1 项、`/wel/index` 页面 H1、右上角头像下拉菜单第 1 项、命令面板（`Ctrl/⌘ + K` 搜索首页/工作台）、多标签页页签（开启导航标签设置后）、浏览器窗口标题（`document.title`）。
  2. 在已配置顶部分组的环境中来回切换顶部菜单分组；切换系统语言（简体中文 / English）。
- 预期结果：
  1. `USER-BASIC` 与 `USER-VIP` 6 处统一显示「首页」/「Home」；`ADMIN-OPS` 与 `ADMIN-CUSTOM-ROLE` 6 处统一显示「工作台」/「Workspace」。
  2. 切换顶部分组时 6 处名称保持稳定不跳变，中英文切换立即同步生效。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-004 `mix` / `side` / `top` 多布局与 `1440px` / `1024px` / `375px` 响应式验证

- 优先级：P0
- 关联验收标准：`AC-006`、`AC-007`
- 前置条件：在无顶部分组（`topMenuGroups = []`）与有多个顶部分组（`topMenuGroups.length > 0`）两种租户状态下访问系统。
- 测试步骤：
  1. 在 `mix` 布局下先访问无顶部分组租户，检查顶部区域与控制台状态。
  2. 切换至有顶部分组的租户（或动态新增顶部分组后刷新），横向悬浮各分组并收窄窗口测试左右滚动箭头与悬浮胶囊。
  3. 切换 `side`、`top`、`mix` 模式，并在 `1440px`、`1024px`、`375px` 视口检查顶栏、侧栏抽屉及首页卡片排版。
- 预期结果：
  1. 无顶部分组时顶栏空白整洁，不再平铺复制侧栏一级菜单。
  2. 存在顶部分组时，悬浮胶囊跟随流畅、溢出滚动箭头可用且切换分组无报错。
  3. 3 种布局与 3 档视口下主要操作均完整可达，无横向溢出裁切。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-005 `/wel/index` 双重门控、管理端运营待办与用户端 VIP 隔离验证

- 优先级：P0
- 关联验收标准：`AC-008`、`AC-009`、`BR-002`、`EX-001`、`EX-002`
- 前置条件：开启浏览器 DevTools Console & Network 面板。
- 测试步骤：
  1. 以 `USER-BASIC`（无 `vpn:subscription:self`）登录 `/wel/index`，检查页面 DOM 与 Network 请求列表。
  2. 以 `USER-VIP` 登录 `/wel/index`，核对可用余额、当前订阅、最近订单与跳转。
  3. 以 `ADMIN-OPS`（无买家菜单）登录 `/wel/index`，核对页面卡片、Network 请求及退款待审/对账差异跳转与收件箱处理跳转。
- 预期结果：
  1. `USER-BASIC` 零渲染当前订阅卡且绝不发起 `listMySubscriptions` 请求；`USER-VIP` 正常展示订阅卡。
  2. `ADMIN-OPS` 不渲染个人空余额/空订单/订阅卡，且绝不发起 `getMyAsset`、`listMySubscriptions`、`getOrders` 请求；退款待审数（`listRefundReviews`）与对账差异数（`getPaymentDiscrepancies`）正常展示且点击可跳转对应页签，即使后端偶发超时也静默降级不弹冗余错窗。
  3. Console 全程零未捕获异常，Network 无因 `isAdmin` 穿透导致的 403/404 请求。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-006 首页公告直读抽屉 `notice-reader-drawer.vue` 与权限跳转验证

- 优先级：P1
- 关联验收标准：`AC-009`、`EX-003`
- 前置条件：租户存在至少一条富文本公告；分别以 `USER-BASIC`（无 `/desk/notice` 菜单）与 `ADMIN-OPS`（有 `/desk/notice` 菜单）登录。
- 测试步骤：
  1. `USER-BASIC` 登录进入「首页」，点击最新公告列表任意条目；检查抽屉展示、正文排版与底部按钮。
  2. 模拟弱网/断网点击公告条目触发详情加载失败，验证抽屉错误态与「重试」按钮恢复能力。
  3. `ADMIN-OPS` 登录进入「工作台」，点击公告条目并验证抽屉内及公告面板右上角「管理公告」跳转。
- 预期结果：
  1. `USER-BASIC` 可原地弹出抽屉正常阅读净化后富文本正文，抽屉底部仅有「关闭」按钮（无「管理公告」入口），不触发跳转 404/403。
  2. 加载失败时展示错误与「重试」按钮且不残留上一条公告内容，恢复网络点击重试正常加载。
  3. `ADMIN-OPS` 可在抽屉底部与面板右上角通过「管理公告」直达 `/desk/notice`。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

---

## 5. 缺陷记录

| 缺陷编号 | 关联用例 | 严重级别 | 问题描述 | 状态 |
| --- | --- | --- | --- | --- |
| 无 | — | — | 工程自动化门禁阶段未发现未闭环缺陷；待目标联调环境执行手工用例后补充记录 | — |

---

## 6. 测试汇总

| 指标 | 数量 |
| --- | ---: |
| 用例总数（手工验收） | 6 |
| 通过 | 1 |
| 失败 | 0 |
| 阻塞 | 0 |
| 不适用 | 0 |
| 未执行 | 5 |

### 测试结论

- 结论：部分通过（双仓自动化门禁、`000031` PostgreSQL 18 实库集成与本地 `blade_go` 增量迁移均已通过；浏览器端 5 项手工用例待执行）
- 未完成项：`TC-002` ~ `TC-006` 需在联调浏览器环境刷新后执行并补录观察结果。
- 遗留风险：无阻断性遗留；若使用默认 `普通用户` 角色测试纯用户端「首页 / Home」，需确认该角色在运行库中未被额外授予 `系统管理`（`200`）/ `角色管理`（`role:list`）等后台权限。
- 说明：前端 `pnpm run check`（`type-check`、`style-audit`、`i18n-audit`、283/283 单测含 `workspace-navigation.test.mjs` 8/8）、`pnpm run build`、后端 `.\scripts\check.ps1`、SQLite 拓扑测试及 PostgreSQL 18 `000031` 实库集成测试（`6.340s`）均已执行并通过。

---

## 7. 变更记录

| 日期 | 版本 | 变更内容 | 修改人 |
| --- | --- | --- | --- |
| `2026-12-07` | `0.1` | 初稿：归档 `BE-01`~`BE-02` 与 `FE-01`~`FE-04` 工程自动化门禁结果，并建立目标环境 6 项手工验收用例基线 | Antigravity |
| `2026-12-07` | `0.2` | 补录本机 PostgreSQL 18 实库 `blade_go` 迁移（`000030`+`000031`）与 `TestNavigationMigration_000031_PostgreSQL` 全量通过结果（`TC-001` 更新为通过） | Antigravity |
