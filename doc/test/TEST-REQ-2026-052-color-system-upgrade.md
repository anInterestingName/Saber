# 色彩管理体系重构、单轨语义色收口与现代 SaaS 视觉主题升级测试文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 测试编号 | `TEST-REQ-2026-052` |
| 关联需求 | [REQ-2026-052](../requirements/REQ-2026-052-color-system-upgrade.md) |
| 关联数据库设计 | 不涉及 |
| 关联详细设计 | [DESIGN-REQ-2026-052](../design/DESIGN-REQ-2026-052-color-system-upgrade.md) |
| 需求索引 | [需求索引](../requirements-index.md) |
| 测试负责人 | Antigravity |
| 文档状态 | 自动化门禁全绿通过 / 登录页无后端项已实测 / 需后端登录工作台用例阻塞待联调复验 |
| 测试日期 | `2026-12-07` |
| 文档版本 | `1.0` |

---

## 2. 测试范围

- **测试目标**：全面验证 `REQ-2026-052` 全部 6 项需求（`REQ-001`~`REQ-006`）与 10 项验收标准（`AC-001`~`AC-010`）在浅色/暗黑/跟随系统、7 组现代双端预设、可选深色侧栏、多布局及多视口下的视觉一致性、WCAG 2.1 AA 可访问性、首屏零 FOUC 与存量设置兼容迁移。
- **测试范围**：
  - **Token 与样式层**：`src/styles/theme/{primitives,semantic,element-bridge,settings-tokens,tokens}.scss`、`src/views/commerce/styles/cover-tokens.scss`、`src/styles/{common,element-plus,login,mixin,sidebar,top,tags}.scss`。
  - **色彩引擎与状态**：`src/utils/theme.ts`、`src/types/setting.ts`、`src/config/website.ts`、`src/store/common.ts`。
  - **外观入口与公共组件**：`src/page/index/setting.vue`、`src/components/auth-layout/main.vue`、`src/views/user/info.vue`、`src/page/index/search.vue`、`search-panel`、`list-panel`、`status-tabs`、`status-tag`、`notice-editor.vue`。
  - **首屏与工具脚本**：`index.html`、`public/css/loading.css`、`scripts/style-audit.mjs`、`scripts/color-system.test.mjs`。
- **不测试内容**：后端微服务接口、数据库表结构与迁移、未纳入本次改造的业务 CRUD 逻辑。

---

## 3. 测试环境与工程自动化门禁计划

### 3.1 测试环境

| 项目 | 内容 |
| --- | --- |
| 前端代码基线 | `Saber` `5.0.1`（分支 `develop`，基线提交 `44df18c7`，工作区含 `REQ-2026-052` 未提交改动） |
| 运行环境（手工用例） | 现代桌面浏览器（Chrome / Edge 最新版），覆盖操作系统浅色与深色两种外观偏好；验证视口 `1440px`、`1024px`、`375px`；本轮无后端预览服务 `http://localhost:4173/login`（0 console errors） |
| 本地测试数据准备 | 1) 空 `localStorage` 模拟全新用户；<br/>2) `node:vm` 沙箱预置 `saber-setting` 旧版 9 色配置（`#1677ff`、`#1890ff`、`#2f54eb`、`#722ed1`、`#13c2c2`、`#52c41a`、`#f5222d`、`#fa541c`、`#faad14`）模拟存量老用户；<br/>3) `node:vm` 沙箱预置损坏 JSON `{invalid-json` 模拟异常降级 |

### 3.2 工程自动化门禁计划表

| 检查项 | 执行命令 | 目标范围 | 当前状态 | 实际结果 |
| --- | --- | --- | :---: | --- |
| 色彩系统与 WCAG AA 门禁单测 | `node --test scripts/color-system.test.mjs` | 7 组预设对比度、OKLCH 方向、历史 9 色迁移、FOUC 沙箱、`applyTheme` 清理内联残留 | **通过** | exit 0：`5/5` 通过（0 失败、0 跳过、`502.69ms`） |
| TypeScript 类型检查 | `pnpm run type-check` | `vue-tsc --noEmit && tsc --noEmit -p tsconfig.node.json` | **通过** | exit 0：0 类型错误 |
| 样式审计与陈旧基线检查 | `pnpm run style-audit` | 全仓硬编码颜色/间距/圆角、`UI001`–`UI019` 0 新增与 0 陈旧 | **通过** | exit 0：UI001 86/86、UI004 4/4、UI007 17/17、UI008 21/21、UI013 1/1、UI018 16/16，0 新增 error、0 陈旧基线与陈旧例外；`style-audit.test.mjs` `7/7` 通过 |
| 国际化审计与词条单测 | `pnpm run i18n-audit && pnpm run test:i18n` | `zh-cn` 与 `en` 主题/颜色/侧栏词条零缺失、零冗余 | **通过** | exit 0：`i18n-audit` `5565` keys、`325` source files、`0` whitelist；`test:i18n` `8/8` 通过（`575.32ms`） |
| 全仓单元测试套件 | `pnpm run test` | `scripts/*.test.mjs` 全量用例（含兼容性回归） | **通过** | exit 0：`289/289` 通过（0 失败、0 跳过、0 cancelled、`47534.28ms`） |
| 生产构建检查 | `pnpm run build` | `clean:dist && vite build`（核验 `dist/index.html` Pre-Paint 脚本） | **通过** | exit 0：`2453 modules transformed`，`dist/index.html` `4.15 kB`（gzip `1.47 kB`），`built in 16.05s` |

---

## 4. 手工验收测试用例

> 结果只能填写：`未执行`、`通过`、`失败`、`阻塞`或`不适用`。

### TC-001 单轨语义色收口验收（Element Plus 与 Saber 状态色统一）

- 优先级：P0
- 关联验收标准：`AC-001`、`AC-002`
- 前置条件：启动应用并分别在浅色与暗黑模式下访问订单列表（`/commerce/orders`）、退款审核抽屉、个人中心（`/info/index`）与任意含表单校验报错的弹窗。
- 测试步骤：
  1. 在同一页面对照观察 `<status-tag>`、`<el-tag>`、`<el-alert>` 与 `success`/`warning`/`danger`/`info` 类型 `<el-button>` 的背景、边框与文字色。
  2. 切换至暗黑模式，检查各语义色软底（`-light-9`）在 `#161b22` 卡片上的底色自然度及文字可读性。
  3. 触发输入框表单校验报错，检查红色焦点环与报错提示色。
- 预期结果：
  1. 相同语义的 `<el-tag>` 与 `<status-tag>` 色相完全一致（统一 Emerald / Amber / Rose-Red / Sky），无“双绿色/双红色”打架现象。
  2. 暗黑模式语义柔底自然融入冷蓝灰卡片表面，无发黑发脏断层，按钮与标签文本清晰可读。
- 实际结果：本轮未启动 `go-blade` 后端服务，无法登录访问 `/commerce/orders`、退款审核抽屉、`/info/index` 等工作台页面，工作台部分待联调环境人工复验；对应单轨语义色基准、`color-mix(..., 15%, #161b22)` 混色与文本对比度 ≥ `4.5:1` 已由 `scripts/color-system.test.mjs` 自动化门禁覆盖通过。
- 结果：阻塞
- 证据/缺陷：阻塞原因：未启动后端 `go-blade` 服务。

### TC-002 7 组现代预设主色 × 明/暗双端对比度与极简反色验收

- 优先级：P0
- 关联验收标准：`AC-003`、`BR-002`、`BR-003`
- 前置条件：登录进入任意工作区页，打开右侧界面设置抽屉（`setting.vue`）。
- 测试步骤：
  1. 依次点击 **Ocean（默认）**、**Indigo**、**Graphite**、**Violet**、**Teal**、**Emerald**、**Rose** 7 个色块。
  2. 在浅色与暗黑两种模式下，逐一检查主按钮、链接按钮、侧栏当前激活菜单、多标签页激活页签、`StatusTag(primary)`、输入框聚焦环的可读性。
  3. 重点在暗黑模式下验证 **Graphite**（白亮主色 `#f4f4f5`）的主按钮与激活标签表现。
- 预期结果：
  1. 7 组预设在明/暗模式下文字均清晰锐利，无暗黑融底（如原极客蓝/酱紫问题）或浅底刺眼不可读（如原日暮黄/明青问题）。
  2. Graphite 在浅色为深黑按钮配白字、暗黑自动切换为高对比亮白按钮配深墨字（`#1f2329`）。
- 实际结果：本轮无后端浏览器预览（`http://localhost:4173/login`，0 console errors）中，登录页已验证 7 组预设色块与明/暗切换及 Graphite 暗黑 `#f4f4f5` 反色；工作台界面设置抽屉（`setting.vue`）、侧栏激活项、多标签页、链接按钮与 `StatusTag(primary)` 依赖后端登录态，未启动后端服务阻塞待联调复验；7 组预设 × Light/Dark 对比度 ≥ `4.5:1` / `≥ 14:1` 已由 `scripts/color-system.test.mjs` 自动化门禁覆盖通过。
- 结果：阻塞
- 证据/缺陷：登录页部分已实测通过；工作台部分受未启动 `go-blade` 后端限制阻塞。

### TC-003 反色前景全组件覆盖验收（4 处入口与 Element Plus 控件）

- 优先级：P0
- 关联验收标准：`AC-007`
- 前置条件：在登录页（`/login`）与已登录工作台之间切换，并选择 Graphite（暗黑模式）或较亮主色。
- 测试步骤：
  1. 在登录页切换暗黑模式与 Graphite 主色，检查登录提交按钮（`.login-submit`）文字及右上角主色下拉面板中激活色块的勾选图标颜色。
  2. 在个人中心（`/info/index`）外观页签检查激活色块的勾选图标与预览卡片按钮文字。
  3. 在工作台含分页、多选、单选、分段控件的列表页检查激活分页页码、`Checkbox` 对勾、`Radio` 选中点与 `el-tag effect="dark"` 的文字/图标对比度。
- 预期结果：
  1. 登录按钮、4 处设置入口的色块勾号以及全部 Element Plus 主色填充控件的前景均通过 `--saber-text-on-primary` 自动反色，无“白底白字/白勾”失效现象。
- 实际结果：登录页部分已实测通过：`http://localhost:4173/login`（0 console errors）中 `.login-submit` 与右上角 7 组预设色块激活勾号（含 Graphite 暗黑 `#f4f4f5` 配 `#1f2329` 深墨字）自动反色正常；个人中心（`/info/index`）与工作台分页、`Checkbox`、`Radio`、`el-tag--dark` 因未启动后端无法登录，受环境限制阻塞待联调复验。
- 结果：阻塞
- 证据/缺陷：登录页部分实测通过；工作台控件部分受未启动 `go-blade` 后端限制阻塞。

### TC-004 存量老用户历史 9 色平滑迁移与异常配置容错验收

- 优先级：P0
- 关联验收标准：`AC-004`、`EX-001`、`EX-002`
- 前置条件：打开浏览器 DevTools Application -> Local Storage。
- 测试步骤：
  1. 分别将 `saber-setting` 写入老版 9 色之一（重点测 `#1677ff`、`#faad14`、`#722ed1`、`#2f54eb`）并保留老用户的 `theme: 'light'`，刷新页面。
  2. 将 `saber-setting` 改为损坏字符串 `{invalid-json` 后刷新页面。
  3. 清空 `localStorage` 后访问页面（模拟全新用户）。
- 预期结果：
  1. 老用户旧色无感平滑迁移至新版对应标准色（`#2563eb` / `#e11d48` / `#7c3aed` / `#4f46e5`）并高亮对应色块，原有 `theme: 'light'` 偏好不丢失。
  2. 损坏配置时页面安全渲染默认外观，控制台零未捕获异常。
  3. 新用户默认主题为 `system`（跟随系统外观）、默认主色为 Ocean `#2563eb`。
- 实际结果：空存储默认态及重载保持已在浏览器 `/login`（0 console errors）实测通过；`webview_browser` 沙箱禁止直接写入 `localStorage`，旧 9 色迁移与损坏 JSON 容错受浏览器沙箱限制未在浏览器现场手工覆写，已由 `scripts/color-system.test.mjs`（`LEGACY_PRIMARY_COLOR_MAP` 9 色幂等迁移、`createSetting` 与 `index.html` Pre-Paint `node:vm` 沙箱）完整覆盖通过，待联调环境 DevTools 人工复验。
- 结果：阻塞
- 证据/缺陷：空存储与重载保持已实测；浏览器沙箱限制 `localStorage` 直接写入，已通过 `node:vm` 自动化沙箱覆盖。

### TC-005 浅色表面层叠质感、三级文字可读性与可选深色侧栏验收

- 优先级：P0
- 关联验收标准：`AC-005`、`AC-006`
- 前置条件：以浅色模式进入包含 `SearchPanel`、`ListPanel` 的工作区页面（如 `/system/user`）及 `/wel/index`。
- 测试步骤：
  1. 检查页面底画布、搜索栏卡片、列表卡片、表头及斑马纹的明暗层次差异。
  2. 检查卡片副标题、时间戳、标签页未激活文字（`--saber-text-tertiary`）在白底与灰底上的阅读清晰度。
  3. 在界面设置抽屉与个人中心外观页签开启“深色侧栏”，切换 `side` / `mix` 布局、折叠侧栏、悬浮弹出子菜单及切换 7 组主色。
- 预期结果：
  1. 浅灰画布（`#f7f8fa`）自然托起纯白 `SearchPanel` 与 `ListPanel`，消除原有搜索栏局部凹陷感。
  2. 三级辅助文字清晰易读（AA 达标）。
  3. 开启深色侧栏后，侧栏呈现 `#12151a` 暗色质感，激活指示条、文字、图标与折叠浮层均清晰协调；切至 `top` 布局时无冲突残留。
- 实际结果：本轮未启动 `go-blade` 后端服务，无法登录进入 `/system/user`、`/wel/index`、设置抽屉及个人中心验收 `SearchPanel`/`ListPanel` 浅色层叠与深色侧栏交互，受环境限制阻塞待联调复验；浅色 `--saber-canvas`（`#f7f8fa`）与 `--saber-surface`（`#ffffff`）、浅色 `--saber-text-tertiary`（`#6b7280`，≥ `4.5:1`）及 `html[data-sidebar-tone='dark']`（`#12151a`）已由 `scripts/color-system.test.mjs` 自动化门禁覆盖通过。
- 结果：阻塞
- 证据/缺陷：阻塞原因：未启动后端 `go-blade` 服务。

### TC-006 首屏刷新零 FOUC 闪烁与 View Transition / 减弱动效验收

- 优先级：P1
- 关联验收标准：`AC-008`、`EX-004`
- 前置条件：将操作系统设为浅色外观，在 Saber 内设置主题为 `dark` 并选择 `Rose` 或 `Indigo` 主色。
- 测试步骤：
  1. 在慢速网络（Fast 3G 节流）下按 F5 硬刷新页面，录屏/观察首帧 Loading 画面到应用完整渲染的过程。
  2. 在系统正常动效与系统开启 `prefers-reduced-motion: reduce` 两种环境下，使用设置抽屉或 `Ctrl/⌘ + K` 命令面板切换 明亮 / 暗黑 模式。
- 预期结果：
  1. 从首帧 HTML 解析到 Loading 转圈再到主页面渲染，全程保持 `#0d1014` 暗黑底色与对应主色圆点，无闪白现象。
  2. 正常情况下支持平滑视图过渡；开启减弱动态效果或不支持的浏览器中立即平稳切换无动画。
- 实际结果：暗黑重载保持首帧暗底及实时 Light<->Dark 切换（含修复 `applyTheme()` 清理 Pre-Paint `--saber-canvas` / `--saber-text-primary` 内联残留后的二次浏览器复测）已在 `http://localhost:4173/login`（0 console errors）实测通过；Fast 3G 节流、系统级 `prefers-reduced-motion: reduce` 动效与工作台 `Ctrl/⌘ + K` 命令面板因依赖工作台登录态或系统级模拟受环境限制阻塞待联调复验；`startViewTransition` 与 `prefers-reduced-motion` 安全分支已由 `scripts/color-system.test.mjs` 覆盖。
- 结果：阻塞
- 证据/缺陷：见 §5 `DEF-001`（实时 Light<->Dark 切换残留内联样式缺陷已修复并通过二次浏览器复测）；命令面板与系统动效部分受环境限制阻塞。

### TC-007 第三方组件与浏览细节适配验收

- 优先级：P1
- 关联验收标准：`AC-009`
- 前置条件：切换至暗黑模式并选择非默认主色（如 `Emerald` 或 `Violet`）。
- 测试步骤：
  1. 触发路由切换或接口请求，观察页面顶部 `nprogress` 进度条颜色。
  2. 打开「系统管理 -> 通知公告」（`/desk/notice`）新建/编辑弹窗，检查 WangEditor 工具栏悬浮、激活、下拉面板及暗黑编辑区对比度。
  3. 划词选中页面文本并滚动长表格/长抽屉观察滚动条样式。
- 预期结果：
  1. `nprogress` 顶部进度条跟随当前主色（不再是写死的 `#29d` 亮蓝）。
  2. WangEditor 工具栏与编辑区在暗黑模式下文字、图标与弹窗清晰可操作。
  3. 文本选区呈柔和主色半透明高亮，滚动条滑块在明暗背景下均清晰不突兀。
- 实际结果：本轮未启动 `go-blade` 后端服务，无法登录进入 `/desk/notice` 验收 WangEditor 暗黑变量、`nprogress` 路由进度条及长表格滚动条，受环境限制阻塞待联调复验；相关静态样式与构建已通过 `pnpm run style-audit` 与 `pnpm run build` 验证。
- 结果：阻塞
- 证据/缺陷：阻塞原因：未启动后端 `go-blade` 服务。

### TC-008 多布局 × 多视口 × 高对比度偏好 × 双语回归验收

- 优先级：P1
- 关联验收标准：`AC-010`、`EX-005`
- 前置条件：分别切换 `zh-cn` 与 `en`，并在 `side` / `top` / `mix` 三种布局下测试。
- 测试步骤：
  1. 在 `1440px`、`1024px`、`375px` 三档视口检查界面设置抽屉、登录页工具栏、个人中心外观页签及带深色侧栏的主布局。
  2. 在浏览器 DevTools Rendering 面板模拟启用 `prefers-contrast: more`，检查边框、分割线与键盘焦点环（`Tab` 遍历）。
  3. 切换中英文检查所有新增颜色名称与深色侧栏标签文案。
- 预期结果：
  1. 三种布局与三档视口下控件无遮挡溢出，设置抽屉色块与开关排版规整。
  2. 开启 `prefers-contrast: more` 时边框与焦点环显着强化。
  3. 中英文文案完整准确，无缺失 Key。
- 实际结果：`1440x900`、`1024x768`、`375x812` 三档视口下 `/login` 无横向溢出且控件可见可点击已实测通过；中英文双语已通过 `pnpm run i18n-audit`（`5565` keys, `0` error）与 `pnpm run test:i18n`（`8/8` 通过）；工作台 `side`/`top`/`mix` 三布局、深色侧栏与 DevTools `prefers-contrast: more` 实机渲染因未启动后端无法登录工作台，受环境限制阻塞待联调复验。
- 结果：阻塞
- 证据/缺陷：三档视口 `/login` 与双语自动化审计已通过；工作台三布局部分受未启动 `go-blade` 后端限制阻塞。

---

## 5. 缺陷记录

| 缺陷编号 | 关联用例 | 严重级别 | 问题描述 | 状态 |
| --- | --- | --- | --- | --- |
| `DEF-001` | `TC-006` | P1（主要） | `index.html` Pre-Paint 脚本在首帧将 `--saber-canvas` 与 `--saber-text-primary` 写入 `documentElement.style` 内联样式；当用户不刷新页面直接通过切换入口实时切换 Light<->Dark 时，`applyTheme()` 未清除该临时内联覆写，导致背景与主文字仍停留在首屏旧模式色值。已于 `src/utils/theme.ts` `applyTheme()` 中新增 `root.style.removeProperty?.('--saber-canvas')` 与 `root.style.removeProperty?.('--saber-text-primary')`，并补充 `scripts/color-system.test.mjs` 回归单测与二次浏览器 `/login` 实时切换复测通过。 | 已解决 |

---

## 6. 测试汇总

| 指标 | 数量 |
| --- | ---: |
| 用例总数（手工验收） | 8 |
| 通过 | 0 |
| 失败 | 0 |
| 阻塞 | 8 |
| 不适用 | 0 |
| 未执行 | 0 |

### 测试结论

- 结论：门禁全绿通过 / 登录页无后端项已实测 / 需后端登录工作台用例阻塞待联调复验。
  - 工程自动化门禁：`node --test scripts/color-system.test.mjs`（`5/5`）、`node --test scripts/style-audit.test.mjs`（`7/7`）、`pnpm run check`（`type-check`、`style-audit --fail-on-stale`、`i18n-audit` `5565` keys、`pnpm run test` `289/289`）、`pnpm run test:i18n`（`8/8`）与 `pnpm run build`（`2453` modules）全部 exit 0 通过；`DEF-001` 已闭环修复并通过回归测试。
  - 浏览器实测：无后端预览 `http://localhost:4173/login`（0 console errors）已实测通过空存储默认态、重载保持、Light<->Dark 实时切换、7 组预设与 Graphite 暗黑反色以及 `1440x900`/`1024x768`/`375x812` 三档视口；`TC-001`~`TC-008` 中涉及后端登录后的工作台页面与浏览器 `localStorage` 直接写入部分受未启动 `go-blade` 后端及浏览器沙箱限制记为「阻塞」。
- 未完成项：待启动 `go-blade` 后端服务后，在联调环境完成 `TC-001`~`TC-008` 登录态工作台页面与 DevTools `localStorage` / `prefers-contrast: more` / `prefers-reduced-motion` 手工复验。

---

## 7. 变更记录

| 日期 | 版本 | 变更内容 | 修改人 |
| --- | --- | --- | --- |
| `2026-12-07` | `0.1` | 初稿：建立 `REQ-2026-052` 工程门禁计划与 8 项验收测试用例基线 | Antigravity |
| `2026-12-07` | `1.0` | 回填 Wave 1–3 全量自动化门禁实测结果、`/login` 无后端浏览器预览验证、缺陷 `DEF-001` 修复闭环与工作台联调阻塞清单 | Antigravity |
