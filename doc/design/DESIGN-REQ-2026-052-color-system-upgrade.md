# 色彩管理体系重构、单轨语义色收口与现代 SaaS 视觉主题升级详细设计文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 功能/模块 | `Saber` 主题层（`src/styles/theme/*`）、主题引擎（`src/utils/theme.ts`、`src/store/common.ts`、`src/config/website.ts`）、外观入口（`setting.vue`、`auth-layout`、`user/info.vue`、`search.vue`）、首屏与第三方样式（`index.html`、`loading.css`、`element-plus.scss`、`notice-editor.vue`、`mixin.scss`）及工程门禁（`scripts/style-audit.mjs`、`scripts/color-system.test.mjs`） |
| 设计编号 | `DESIGN-REQ-2026-052` |
| 文档版本 | `1.0` |
| 关联需求 | [REQ-2026-052](../requirements/REQ-2026-052-color-system-upgrade.md) |
| 关联数据库设计 | 不涉及 |
| 关联测试 | [TEST-REQ-2026-052](../test/TEST-REQ-2026-052-color-system-upgrade.md) |
| 目标版本/迭代 | Saber 5.x / 色彩体系升级（Wave 1–3：`FE-01`~`FE-06` 已实现，待联调验收） |
| 文档状态 | 已实现（待联调验收） |
| 设计负责人 | Antigravity |
| 评审人 | 前端 / 视觉体验 / 测试（待指定） |
| 最后更新日期 | `2026-12-07` |

---

## 2. 设计摘要与关键决策

### 2.1 设计摘要

本设计以零新增依赖为约束，落地 **路线 A（现代 SaaS 融合风：Stripe/飞书浅色层叠 + GitHub/Linear 暗黑质感 + Radix/MD3 填充与文本解耦）**。工程上通过四条技术主线协同实施：
1. **Token 三层结构化与模块下沉**：将 518 行单体 `tokens.scss` 拆分为 `primitives.scss`（统一冷灰中性阶梯与语义原语）、`semantic.scss`（表面层叠、文字层级、状态色与 8 色可视化色板）、`element-bridge.scss`（完整 Element Plus 语义色收口）与 `settings-tokens.scss`（设置中心专用语义 Token）；商城封面变量下沉至 `src/views/commerce/styles/cover-tokens.scss`；清除 `html.dark` 中 30 余条冗余重复声明。
2. **OKLCH 引擎与三角色主色解耦**：在 `src/utils/theme.ts` 内置纯 TypeScript sRGB ↔ OKLab ↔ OKLCH 转换与对比度算法，将主色拆分为实心填充（`--el-color-primary` / `--saber-accent`）、画布文本（`--saber-accent-text`）与填充前景（`--saber-text-on-primary`）；提供 7 组明暗手工校准预设及旧版 9 色一对一平滑迁移。
3. **全站交互入口与细节覆盖统一**：同步更新 4 处外观入口并新增可选“深色侧栏”（`sidebarTheme: 'auto' | 'dark'`），修复 `login.scss` 及 Element Plus 主色反色遗漏；在 `<head>` 同步预注入防 FOUC 脚本并补齐 `loading.css`、`nprogress`、WangEditor、滚动条、`::selection` 与 `prefers-contrast: more`。
4. **WCAG 2.1 自动化对比度门禁**：新增 `scripts/color-system.test.mjs` 对全预设 × 明/暗模式对比度、暗黑交互方向与历史迁移进行自动化断言，与 `style-audit --fail-on-stale` 共同构成可长期防回流的工程护城河。

### 2.2 关键决策 (`DEC-001` ~ `DEC-006`)

| 编号 | 决策 | 原因 | 影响 |
| --- | --- | --- | --- |
| `DEC-001` | 将 `src/styles/theme/` 拆分为 `primitives.scss`、`semantic.scss`、`element-bridge.scss`、`settings-tokens.scss`，保留 `tokens.scss` 为 `@use` 聚合入口；商城封面下沉 `views/commerce/styles/cover-tokens.scss` | 原 `tokens.scss` 混杂原语、语义、Element 映射与特定业务模块变量（518 行），且 `html.dark` 存在大量冗余重复变量；保留 `tokens.scss` 作为统一导入入口可保证 `common.scss` 等消费方零破坏 | `src/styles/theme/*`、`src/views/commerce/styles/cover-tokens.scss`、`scripts/style-audit.mjs` |
| `DEC-002` | 以 Saber Emerald / Amber / Rose-Red / Sky 为唯一状态色真源，在 `element-bridge.scss` 完整覆写 `--el-color-{success,warning,danger,error,info}` 及其 `-light-3/5/7/8/9` 与 `-dark-2` | 当前 Element Plus 默认语义色（草绿/粉红/中性灰）与 `--saber-status-*` 长期双轨打架，且暗黑 `-light-9` 混向纯黑发脏、实心按钮对比度不足 `3:1` | 全仓 230 处 `<el-tag>`、`<el-alert>`、`<el-button>` 与 227 处 `<status-tag>` 彻底同源合流 |
| `DEC-003` | 主色解耦为 `fill`（`--el-color-primary`）、`text`（`--saber-accent-text`）与 `onPrimary`（`--saber-text-on-primary`），采用零依赖 OKLCH 引擎与 7 组明暗成对预设（默认 Ocean `#2563eb`） | 单一 HEX 无法同时兼顾白底文字可读性与深底/浅底按钮对比度；sRGB 混色易产生泥灰感；修正原 `theme.ts` 暗黑 Hover 向 `#161b22` 混暗而 Active 向 `#000000` 混暗的方向矛盾 | `src/utils/theme.ts`、`src/styles/**`、侧栏/标签页/链接等文本消费点 |
| `DEC-004` | 提供旧版 9 色至新版 7 组预设的一对一幂等迁移 `LEGACY_PRIMARY_COLOR_MAP`，新用户默认 `theme: 'system'`、`colorPrimary: '#2563eb'`、`sidebarTheme: 'auto'` | 保证存量老用户升级后不会出现高光设置无选中项或旧暗淡色残留；同时已有本地配置的 `'light'`/`'dark'` 用户完全保留原偏好，仅新用户或重置后跟随系统 | `src/utils/theme.ts`、`src/config/website.ts`、`src/store/common.ts`、`src/types/setting.ts` |
| `DEC-005` | 浅色表面调整为三档冷灰微差（`canvas #f7f8fa` / `chrome #ffffff` / `surface #ffffff` / `surface-muted #f4f6f9`，`SearchPanel` 改为 `--saber-surface`）；浅色 `--saber-text-tertiary` 加深至 `#6b7280`；新增 `sidebarTheme: 'auto' | 'dark'` | 消除浅色五层同白导致的扁平感及 `SearchPanel` 局部“凹陷”；解决 `#858e9b` 白底 `3.31:1` 易疲劳问题；通过 `data-sidebar-tone="dark"` 满足习惯深色侧栏的用户且不新增色值重复 | `semantic.scss`、`search-panel/main.vue`、`sidebar.scss`、`setting.vue`、`user/info.vue` |
| `DEC-006` | 在 `index.html` `<head>` 内联同步 Pre-Paint 脚本读取 `saber-setting` 与 `prefers-color-scheme`；主题切换包裹 `document.startViewTransition` 并遵守 `prefers-reduced-motion` | 消除系统主题与用户选择不一致时刷新出现的白屏/黑屏 FOUC 闪烁；平滑过渡提升现代 SaaS 交互质感且兼顾无障碍安全 | `index.html`、`public/css/loading.css`、`src/utils/theme.ts`、4 处主题入口 |

### 2.3 改动范围

| 层级 | 改动内容 | 不涉及内容 |
| --- | --- | --- |
| 主题与全局样式 | `src/styles/theme/{primitives,semantic,element-bridge,settings-tokens,tokens}.scss`、`src/views/commerce/styles/cover-tokens.scss`、`src/styles/{common,element-plus,login,mixin,sidebar,top,tags}.scss` | `normalize.scss`、`iconfont.scss`、`media.scss` |
| 主题引擎与状态 | `src/utils/theme.ts`、`src/types/setting.ts`、`src/config/website.ts`、`src/store/common.ts`、`src/main.ts` | `user.ts`、`tags.ts`、`logs.ts`、`inbox.ts`、`noticeRealtime.ts` |
| 公共组件与入口 | `setting.vue`、`auth-layout/main.vue`、`user/info.vue`、`search.vue`、`search-panel/main.vue`、`list-panel/main.vue`、`status-tabs/main.vue`、`status-tag/main.vue`、`notice-editor.vue` | 业务 CRUD 表格列、表单逻辑、权限判断 |
| 首屏与国际化 | `index.html`、`public/css/loading.css`、`src/lang/locales/{zh-cn,en}/{layout,user}.ts` | 动态路由、`axios.ts` 业务逻辑 |
| 工程检查与测试 | `scripts/style-audit.mjs`、`scripts/color-system.test.mjs`、校验既有测试兼容 | `package.json` 依赖清单、CI 工作流、`go-blade` |
| 后端 / 数据库 | **无** | 全部 Go 微服务、Proto 契约与 PostgreSQL 迁移 |

---

## 3. 总体设计

### 3.1 总体架构图

```mermaid
flowchart TB
    subgraph PrePaint["首帧防 FOUC 启动链路"]
        HTML["index.html head 同步脚本"] -->|"读取 saber-setting 与系统偏好"| ROOT["挂载 html.dark / data-sidebar-tone / 初始主色变量"]
        ROOT --> LOAD["public/css/loading.css 首屏加载壳"]
    end

    subgraph Engine["色彩引擎与状态持久化"]
        STORE["useCommonStore + createSetting"] -->|"旧9色迁移与校验"| THEME["src/utils/theme.ts"]
        THEME -->|"7组双端预设 + OKLCH 色阶"| VARS["写入 --el-color-primary / --saber-accent-text / --saber-text-on-primary"]
    end

    subgraph Tokens["三层 Token 架构 (src/styles/theme/)"]
        PRIM["primitives.scss<br/>Neutral 阶梯 + 语义原语 + Chart 原语"]
        SEM["semantic.scss<br/>表面层叠 + 文字层级 + 状态色 + 深色侧栏"]
        ELB["element-bridge.scss<br/>单轨 EP 语义桥接 + 组件反色前景"]
        SET["settings-tokens.scss<br/>设置矩阵语义 Token"]
        PRIM --> SEM --> ELB
        SEM --> SET
    end

    subgraph Consumers["消费者与工程门禁"]
        UI["4处外观入口 + 公共组件 + NProgress/WangEditor/Scrollbar"]
        AUDIT["style-audit.mjs (UI001) + color-system.test.mjs (WCAG AA)"]
    end

    LOAD --> STORE
    VARS --> UI
    ELB --> UI
    SET --> UI
    Tokens --> AUDIT
    THEME --> AUDIT
```

### 3.2 组件职责

| 组件 / 文件 | 职责 | 输入 | 输出 |
| --- | --- | --- | --- |
| `src/styles/theme/primitives.scss` | 定义唯一冷灰中性色阶（`--saber-neutral-0..950`）、语义原语（Emerald/Amber/Rose/Sky）与图表原语 | 无 | 底层 CSS 原始色变量 |
| `src/styles/theme/semantic.scss` | 定义浅/深画布、层叠表面、文字层级、边框、状态语义、`--saber-chart-1..8` 与 `[data-sidebar-tone='dark']` | `primitives`、`--el-color-primary*` | 全局语义 Token |
| `src/styles/theme/element-bridge.scss` | 集中映射 `--el-bg-*`/`--el-text-*`/`--el-border-*`/`--el-fill-*` 与单轨 `--el-color-{success,warning,danger,error,info}*`，补全主色控件反色覆盖 | `semantic` | Element Plus 一致性表现 |
| `src/styles/theme/settings-tokens.scss` | 集中承载 `--saber-settings-*` 设置中心矩阵 Token，清除重复声明 | `semantic` | 设置中心语义 Token |
| `src/views/commerce/styles/cover-tokens.scss` | 承载商城商品封面卡 `--saber-commerce-cover-*` 专属渐变与徽标 Token | `semantic` | 商城模块局部全局 Token |
| `src/utils/theme.ts` | 提供 OKLCH 色彩计算、7 组明暗预设定义、旧 9 色迁移映射、`applyTheme()`（支持 View Transition） | `AppSetting` | 更新 DOM 类名、属性、CSS 变量与 Favicon |
| `scripts/color-system.test.mjs` | 校验全预设明/暗对比度 ≥ `4.5:1`/`3.0:1`、OKLCH 色阶递增/减单调性、历史迁移与非法配置兜底 | `theme.ts` 与 Token 色值 | 自动化测试通过/失败结果 |

### 3.3 新增依赖

不适用（零新增 npm 依赖）。

---

## 4. 核心详细设计

### 4.1 三层 Token 架构与语义规范

1. **目录结构与加载顺序（由 `src/styles/theme/tokens.scss` 统一 `@use`）**：
   - `@use './primitives';`
   - `@use './semantic';`
   - `@use './element-bridge';`
   - `@use './settings-tokens';`
2. **浅色模式表面与文字关键调整**：
   - `--saber-canvas: #f7f8fa`（页面画布，与白卡拉开温和边界，取代原 `#ffffff`）
   - `--saber-chrome-bg: #ffffff`（顶栏与默认侧栏保持纯净白，靠 `1px solid var(--saber-border)` 分隔）
   - `--saber-surface: #ffffff`（`ListPanel`、`SearchPanel`、表单卡片与业务卡片统一纯白抬升）
   - `--saber-surface-muted: #f4f6f9`、`--saber-surface-subtle: #edf1f5`、`--saber-table-stripe-bg: #fafbfd`
   - `--saber-text-tertiary: #6b7280`（替换原 `#858e9b`，实测对 `#ffffff` 对比度 `4.83:1`、对 `#f7f8fa` 对比度 `4.55:1`，全面达标 WCAG AA）
3. **可选深色侧栏 (`[data-sidebar-tone='dark']`)**：
   - 在 `semantic.scss` 中定义 `html[data-sidebar-tone='dark']`，仅覆写 `--saber-sidebar-bg`（`#12151a`）、`--saber-sidebar-hover`、`--saber-sidebar-text`、`--saber-sidebar-text-active`（跟随暗黑高可读 `--saber-accent-text`）、`--saber-sidebar-active`、`--saber-sidebar-icon`、`--saber-sidebar-guide` 与侧栏底部账户栏边界，实现“浅色内容 + 深色侧栏”经典企业布局而无需复制主内容暗黑变量。
4. **单轨语义色原语与 Element Plus 桥接（`element-bridge.scss`）**：

| 语义角色 | 浅色基准 (`--el-color-*`) | 浅色高对比文字 (`--saber-status-*-text`) | 暗黑基准 (`--el-color-*`) | 暗黑柔底 (`-light-9`) 混色逻辑 |
| :--- | :---: | :---: | :---: | :--- |
| `success` | `#059669` | `#047857`（柔底 `4.91:1`） | `#34d399` | `color-mix(in srgb, #34d399 15%, var(--saber-surface))` |
| `warning` | `#d97706` | `#b45309`（柔底 `4.58:1`） | `#fbbf24` | `color-mix(in srgb, #fbbf24 15%, var(--saber-surface))` |
| `danger` / `error` | `#dc2626` | `#b91c1c`（柔底 `5.55:1`） | `#f87171` | `color-mix(in srgb, #f87171 15%, var(--saber-surface))` |
| `info` | `#0284c7` | `#0369a1`（柔底 `5.25:1`） | `#38bdf8` | `color-mix(in srgb, #38bdf8 15%, var(--saber-surface))` |

5. **预置 8 色可视化分类色板 (`--saber-chart-1..8`)**：
   - 在 `semantic.scss` 提供明暗适配的 8 色无障碍分类色（蓝 `#2563eb`/`#60a5fa`、翡翠 `#059669`/`#34d399`、琥珀 `#d97706`/`#fbbf24`、紫 `#7c3aed`/`#a78bfa`、玫红 `#e11d48`/`#fb7185`、苍青 `#0d9488`/`#2dd4bf`、橙 `#ea580c`/`#fb923c`、靛蓝 `#4f46e5`/`#818cf8`），避免未来图表/报表新增硬编码。
6. **业务域 Token 下沉与冗余清理**：
   - 将原 `tokens.scss` 中 17 个 `--saber-commerce-cover-*` 迁至 `src/views/commerce/styles/cover-tokens.scss`（由商城相关样式/主视图引入）；
   - 将 `list-panel`、`status-tabs`、`status-tag` 中借用的 `--saber-settings-accent-border` 统一改为通用变量 `--saber-accent-border`；
   - 清理 `settings-tokens.scss` 中 `html.dark` 与 `:root` 完全相同、仅引用语义变量的 ~30 行冗余声明，仅保留暗黑下透明度由 `0.11` 调至 `0.16` 等真实差异项。

### 4.2 OKLCH 色阶引擎与 7 组现代双端预设

1. **主色三角色变量与语义分工**：
   - `--el-color-primary` / `--saber-accent`：实心按钮、Switch 激活轨道、Checkbox/Radio 填充、分段选中胶囊、进度条。
   - `--saber-accent-text`：侧栏激活文字与图标、导航标签激活文字、链接按钮（`el-button--primary.is-link` / `is-text`）、`status-tag--primary` 文字、快捷入口悬浮文字。**浅/深模式下均保证对画布与 `accent-soft` 的对比度 ≥ `4.5:1`**。
   - `--saber-text-on-primary`：实心主色背景上的文字/图标，按 `max(contrast('#ffffff', fill), contrast('#1f2329', fill))` 自动抉择（`#ffffff` 或 `#1f2329`）。
2. **7 组明暗双端成对预设（均经 WCAG 2.1 实测达标）**：

| 预设 Key（i18n） | 浅色填充 (`fill`) | 浅色文本 (`text`) | 暗黑填充 (`darkFill`) | 暗黑文本 (`darkText`) | 关键对比度验证 |
| :--- | :---: | :---: | :---: | :---: | :--- |
| `layout.colorOceanBlue`（默认） | `#2563eb` | `#1d4ed8` | `#3b82f6` | `#60a5fa` | 白字 `5.17` / 浅文 `6.70` / 暗文 `6.80` |
| `layout.colorIndigo` | `#4f46e5` | `#4338ca` | `#6366f1` | `#818cf8` | 白字 `6.29` / 浅文 `7.90` / 暗文 `5.80` |
| `layout.colorGraphite` | `#18181b` | `#18181b` | `#f4f4f5` | `#f4f4f5` | 浅白字 `17.7` / 暗黑底 `15.7`（自动切深字 `14.4`） |
| `layout.colorViolet` | `#7c3aed` | `#6d28d9` | `#8b5cf6` | `#a78bfa` | 白字 `5.70` / 浅文 `7.10` / 暗文 `6.36` |
| `layout.colorTeal` | `#0d9488` | `#0f766e` | `#14b8a6` | `#2dd4bf` | 浅UI `3.74` / 浅文 `5.47` / 暗文 `9.29` |
| `layout.colorEmerald` | `#059669` | `#047857` | `#10b981` | `#34d399` | 浅UI `3.77` / 浅文 `5.48` / 暗文 `9.00` |
| `layout.colorRose` | `#e11d48` | `#be123c` | `#f43f5e` | `#fb7185` | 白字 `4.70` / 浅文 `6.29` / 暗文 `6.43` |

3. **历史 9 色一对一迁移映射 (`LEGACY_PRIMARY_COLOR_MAP`)**：
   - `#1677ff` → `#2563eb`（Ocean）
   - `#1890ff` → `#2563eb`（Ocean）
   - `#2f54eb` → `#4f46e5`（Indigo）
   - `#722ed1` → `#7c3aed`（Violet）
   - `#13c2c2` → `#0d9488`（Teal）
   - `#52c41a` → `#059669`（Emerald）
   - `#f5222d` → `#e11d48`（Rose）
   - `#fa541c` → `#e11d48`（Rose）
   - `#faad14` → `#e11d48`（Rose）
   - 注：`normalizePrimaryColor` 在输入命中旧 9 色时返回对应新版标准色；若传入预设外的合法 `#rrggbb`，保留原值并交由 OKLCH 动态算法实时合成合规 `text`、`soft`、`light-*`、`dark-2` 与 `onPrimary`。
4. **暗黑交互色阶方向修正**：
   - 暗黑模式下，实心主色按钮的 Hover（`--el-color-primary-light-3`）在 OKLCH 空间适度提升亮度 `ΔL ≈ +0.06`（接近混白 14% 效果，或对 Graphite `#f4f4f5` 反向微降亮度 `ΔL ≈ -0.06` 保证明显交互反馈）；
   - Active（`--el-color-primary-dark-2`）对齐 Element Plus 暗黑交互约定适度调整而非与暗黑 `authHoverStrong` 互相冲突；
   - 柔底色阶 `--el-color-primary-light-5/7/8/9` 与 `--saber-accent-soft` 在 OKLCH 空间朝当前画布表面（浅 `#ffffff` / 暗 `#161b22`）插值并裁剪到 sRGB 合法色域，避免泥灰/偏粉感。

### 4.3 外观入口、反色前景补全与双语词条

1. **外观设置模型 (`src/types/setting.ts`、`src/config/website.ts`、`src/store/common.ts`)**：
   - `SidebarThemeMode = 'auto' | 'dark'`；`AppSetting` 新增可选属性 `sidebarTheme?: SidebarThemeMode`（`createSetting` 对缺失或非法值归一化为 `'auto'`，仅在 `layout !== 'top'` 时生效或存储保留）。
   - `website.setting` 更新默认值：`theme: 'system'`、`colorPrimary: '#2563eb'`、`sidebarTheme: 'auto'`。
2. **4 处外观入口联动**：
   - `src/page/index/setting.vue`：色块支持读取每个预设的预览展示色；增加「深色侧栏」开关（仅在 `setting.layout !== 'top'` 展示或置灰说明）；支持重置恢复。
   - `src/components/auth-layout/main.vue` & `src/views/user/info.vue`：同步新版 7 色色块，激活色块图标颜色绑定 `var(--saber-text-on-primary)`（修复原先写死 `--saber-text-on-accent` 导致亮色下白勾看不清的缺陷）；`user/info.vue` 同步提供深色侧栏开关。
   - `src/page/index/search.vue`：保留 `light` / `dark` / `system` 命令项，并在切换主题时统一调用封装好的主题过渡函数。
3. **反色前景与文本槽位补全**：
   - `src/styles/login.scss`：`.login-submit`、`auth-color-popover__swatch` 改用 `var(--saber-text-on-primary)`。
   - `src/styles/theme/element-bridge.scss`：为 `.el-button--primary`、`.el-pagination .el-pager li.is-active`、`.el-checkbox__input.is-checked .el-checkbox__inner`、`.el-radio__input.is-checked .el-radio__inner`、`.el-tag--primary.el-tag--dark`、`.el-segmented` 选中态统一绑定 `--saber-text-on-primary`。
   - `src/styles/sidebar.scss`、`src/styles/tags.scss`、`src/styles/top.scss`、`src/components/status-tag/main.vue`、`src/components/status-tabs/main.vue`、`src/views/wel/index.vue` 中主色文字与图标统一消费 `var(--saber-accent-text)`（缺省回退 `var(--el-color-primary)`）。
4. **双语词条（仅维护 `src/lang/locales/zh-cn/` 与 `src/lang/locales/en/`）**：
   - 更新 `layout.ts`：`colorOceanBlue`（海洋蓝 / Ocean Blue）、`colorIndigo`（靛蓝 / Indigo）、`colorGraphite`（石墨极简 / Graphite）、`colorViolet`（紫罗兰 / Violet）、`colorTeal`（苍青 / Teal）、`colorEmerald`（翡翠 / Emerald）、`colorRose`（玫瑰红 / Rose）、`sidebarToneDark`（深色侧栏 / Dark Sidebar）；保留旧 key 如无引用则清理并通过 `i18n-audit` 验证零残余、零缺失。

### 4.4 首屏防 FOUC 与第三方样式联动

1. **`index.html` `<head>` 同步 Pre-Paint 脚本与运行期交接清理**：
   - 紧接 `<meta name="viewport" ...>` 之后、引入 `loading.css` 之前嵌入最小同步 IIFE：读取 `localStorage.getItem('saber-setting')`，兼容 `utils/store.ts` 序列化的 `{ content: { theme, colorPrimary, sidebarTheme } }` 结构与裸 JSON；结合 `window.matchMedia('(prefers-color-scheme: dark)').matches` 解析 `isDark`，在首帧前同步设置 `document.documentElement.classList.toggle('dark', isDark)`、`dataset.sidebarTone` 以及初始 `--el-color-primary` / `--saber-canvas` / `--saber-text-primary`。
   - `theme.ts` `applyTheme()` 在运行期提交样式时，通过 `root.style.removeProperty?.('--saber-canvas')` 与 `root.style.removeProperty?.('--saber-text-primary')` 清除首屏 Pre-Paint 写入的临时内联变量，将画布与文本色权交还 `semantic.scss` 的 `:root` / `html.dark` 规则，保证运行期实时切换明暗模式立即生效。
2. **`public/css/loading.css` 联动**：
   - 背景色改为 `var(--saber-canvas, #f7f8fa)`，标题文字改为 `var(--saber-text-primary, #1f2329)`，Loading 点阵主色改为 `var(--el-color-primary, #2563eb)`，暗黑兜底 `@media (prefers-color-scheme: dark)` 与 `html.dark` 统一对齐 `#0d1014`。
3. **第三方与浏览器原生细节**：
   - `src/styles/element-plus.scss`：覆写 `#nprogress .bar { background: var(--el-color-primary); }` 与 `#nprogress .peg { box-shadow: 0 0 10px var(--el-color-primary), 0 0 5px var(--el-color-primary); }`。
   - `src/views/desk/components/notice-editor.vue`：补全 WangEditor `--w-e-toolbar-active-bg-color`、`--w-e-toolbar-active-color`、`--w-e-toolbar-disabled-color`、`--w-e-modal-button-bg-color`、`--w-e-textarea-slight-bg-color` 等暗黑适配变量及工具栏弹出层样式。
   - `src/styles/mixin.scss`：使用 `var(--saber-scrollbar-thumb)` / `var(--saber-scrollbar-thumb-hover)` 区分明暗透明度并补充 `scrollbar-color` 标准属性。
   - `src/styles/common.scss`：添加全局 `::selection` 柔和主色高亮与 `@media (prefers-contrast: more)` 高对比度边框/文字增强规则；`theme.ts` 切换外观时若支持 `document.startViewTransition` 且非 `prefers-reduced-motion: reduce` 则包裹视图过渡。

---

## 5. 工单拆解与波次执行计划 (`FE-01` ~ `FE-06`)

### 5.1 工单总览表

| 工单号 | 波次 | 标题 | 前置依赖 | 预计范围与核心交付 |
| :--- | :---: | :--- | :---: | :--- |
| `FE-01` | Wave 1 | 三层 Token 拆分、单轨语义色收口与样式审计适配 | 无 | `src/styles/theme/*`、`cover-tokens.scss`、`search-panel`、`list-panel`、`status-tabs`、`status-tag`、`style-audit.mjs` |
| `FE-02` | Wave 1 | OKLCH 色阶引擎、7 组双端预设、暗黑阶梯修复与历史迁移 | 无 | `src/utils/theme.ts`、`src/types/setting.ts`、`src/config/website.ts`、`src/store/common.ts` |
| `FE-03` | Wave 2 | 全站外观入口更新、主色文本解耦、反色前景与可选深色侧栏 | `FE-01, FE-02` | `setting.vue`、`auth-layout`、`user/info.vue`、`search.vue`、`sidebar/top/tags/login.scss`、`wel/index.vue`、`lang/locales/*` |
| `FE-04` | Wave 2 | 首屏防 FOUC Pre-Paint 注入与第三方视觉联动 | `FE-01, FE-02` | `index.html`、`loading.css`、`element-plus.scss`、`notice-editor.vue`、`mixin.scss`、`common.scss` |
| `FE-05` | Wave 3 | WCAG 2.1 自动化对比度门禁与主题系统单测 | `FE-01~FE-04` | `scripts/color-system.test.mjs`、`scripts/style-audit.test.mjs` 核验、既有单测回归对齐 |
| `FE-06` | Wave 3 | 全套工程门禁、多视口验收收口与文档状态同步 | `FE-05` | 全量 `pnpm run check` / `pnpm run build`、手工用例验证、`REQ-2026-052` 文档闭环 |

---

### 5.2 各工单执行卡片

#### 工单 `FE-01`（Wave 1）：三层 Token 拆分、单轨语义色收口与样式审计适配
- **目标**：搭建 `Primitives → Semantic → Element Bridge` 三层 Token 架构，彻底消除 Element Plus 与 Saber 状态色双轨割裂，优化浅色层叠表面与三级文字可读性，并下沉业务 Token。
- **涉及文件**：
  - 新增：`src/styles/theme/primitives.scss`、`src/styles/theme/semantic.scss`、`src/styles/theme/element-bridge.scss`、`src/styles/theme/settings-tokens.scss`、`src/views/commerce/styles/cover-tokens.scss`
  - 修改：`src/styles/theme/tokens.scss`、`src/components/search-panel/main.vue`、`src/components/list-panel/main.vue`、`src/components/status-tabs/main.vue`、`src/components/status-tag/main.vue`、`src/views/commerce/shop.vue`（或商城入口引入 `cover-tokens.scss`）、`scripts/style-audit.mjs`、`scripts/style-audit.config.mjs`（按需登记局部例外）
- **关键改动说明**：
  1. 抽离统一冷灰中性阶梯、Emerald/Amber/Rose-Red/Sky 原语及 8 色图表色板；
  2. 浅色画布切至 `#f7f8fa`，`SearchPanel` 改用 `var(--saber-surface)`，浅色 `--saber-text-tertiary` 调深至 `#6b7280`；
  3. 在 `element-bridge.scss` 统一覆写 `--el-color-{success,warning,danger,error,info}` 及其 `-light-*` / `-dark-2`；
  4. 补充 `html[data-sidebar-tone='dark']` 侧栏变量集合；
  5. 下沉 `--saber-settings-*` 与 `--saber-commerce-cover-*`，清理 `html.dark` 重复变量，将通用组件错用的 `--saber-settings-accent-border` 改为 `--saber-accent-border`；
  6. 更新 `scripts/style-audit.mjs` 允许 `src/styles/theme/*.scss` 作为 Token 真源。
- **验证命令与 DoD**：
  - `pnpm run style-audit` 退出码 `0`（0 新增 error、0 陈旧基线/例外）；
  - `pnpm run build` 样式编译零错误、无循环 `@use`。

#### 工单 `FE-02`（Wave 1）：OKLCH 色阶引擎、7 组双端预设、暗黑阶梯修复与历史迁移
- **目标**：重构色彩动态引擎，解耦主色填充与文本，修复暗黑交互态反向问题，升级为 7 组现代双端预设并实现历史 9 色无损迁移。
- **涉及文件**：
  - 修改：`src/utils/theme.ts`、`src/types/setting.ts`、`src/config/website.ts`、`src/store/common.ts`
- **关键改动说明**：
  1. 实现纯 TS `sRGB ↔ Linear RGB ↔ OKLab ↔ OKLCH` 转换与 WCAG 相对亮度/对比度函数；
  2. 定义 `PRIMARY_COLOR_PRESETS`（Ocean/Indigo/Graphite/Violet/Teal/Emerald/Rose 7 组明暗双端校准配置）与导出兼容的 `primaryColorOptions`；
  3. 实现 `LEGACY_PRIMARY_COLOR_MAP` 一对一迁移映射并在 `normalizePrimaryColor` 与 `createSetting` 中应用；
  4. `applyTheme()` 根据明/暗模式输出 `--el-color-primary`、`--el-color-primary-rgb`、`--el-color-primary-light-3/5/7/8/9`、`--el-color-primary-dark-2`、`--saber-accent`、`--saber-accent-text`、`--saber-accent-text-dark`、`--saber-accent-soft`、`--saber-accent-soft-dark`、`--saber-accent-hover`、`--saber-accent-hover-strong`、`--saber-accent-border`、`--saber-focus-ring-color`、`--saber-text-on-primary`，同步 `data-sidebar-tone` 并通过 `root.style.removeProperty?.('--saber-canvas')` / `root.style.removeProperty?.('--saber-text-primary')` 清理 Pre-Paint 首屏内联残留；
  5. `website.setting` 更新为 `{ theme: 'system', colorPrimary: '#2563eb', sidebarTheme: 'auto', ... }`。
- **验证命令与 DoD**：
  - `pnpm run type-check` 通过；
  - 新旧配置解析及 `applyTheme()` 在 Node 模拟环境下均无报错。

#### 工单 `FE-03`（Wave 2）：全站外观入口更新、主色文本解耦、反色前景与可选深色侧栏
- **目标**：让全部用户设置入口、主导航、登录与业务公共组件正确消费新主色角色（`--saber-accent-text` / `--saber-text-on-primary`），并落地深色侧栏选项与双语词条。
- **前置依赖**：`FE-01`、`FE-02`
- **涉及文件**：
  - 修改：`src/page/index/setting.vue`、`src/components/auth-layout/main.vue`、`src/views/user/info.vue`、`src/page/index/search.vue`、`src/styles/login.scss`、`src/styles/sidebar.scss`、`src/styles/top.scss`、`src/styles/tags.scss`、`src/views/wel/index.vue`、`src/components/status-tag/main.vue`、`src/components/status-tabs/main.vue`、`src/lang/locales/zh-cn/{layout,user}.ts`、`src/lang/locales/en/{layout,user}.ts`
- **关键改动说明**：
  1. 4 处入口同步新版 7 色展示（色块预览跟随当前明/暗模式主色值），`setting.vue` 与 `user/info.vue` 增加「深色侧栏」开关；
  2. `login.scss`、色块勾选及 `element-bridge.scss` 补齐 `--saber-text-on-primary` 反色；
  3. 侧栏、顶栏、标签页、状态标签、欢迎页中文本/图标主色迁移至 `var(--saber-accent-text)`；
  4. 同步补齐并清理 `zh-cn` / `en` 双语词条。
- **验证命令与 DoD**：
  - `pnpm run i18n-audit` 与 `pnpm run test:i18n` 0 错误；
  - `pnpm run style-audit` 与 `pnpm run type-check` 通过。

#### 工单 `FE-04`（Wave 2）：首屏防 FOUC Pre-Paint 注入与第三方视觉联动
- **目标**：彻底消除首屏刷新时的明暗闪烁与主色跳变，补全进度条、富文本编辑器、滚动条、选区与高对比度无障碍细节。
- **前置依赖**：`FE-01`、`FE-02`
- **涉及文件**：
  - 修改：`index.html`、`public/css/loading.css`、`src/styles/element-plus.scss`、`src/views/desk/components/notice-editor.vue`、`src/styles/mixin.scss`、`src/styles/common.scss`、`src/utils/theme.ts`（View Transition 渐进增强封装）
- **关键改动说明**：
  1. `index.html` `<head>` 嵌入同步防闪屏脚本（`try/catch` 安全解析 `saber-setting`，首帧同步挂载 `dark` / `data-sidebar-tone` / `--el-color-primary` / `--saber-canvas`）；
  2. `public/css/loading.css` 消费语义变量并对齐 `#0d1014` 暗黑底色；
  3. `element-plus.scss` 覆盖 `#nprogress` 跟随 `--el-color-primary`；
  4. `notice-editor.vue` 补全 WangEditor 全量暗黑交互变量；
  5. `mixin.scss` 与 `common.scss` 补全明暗滚动条、`scrollbar-color`、`::selection` 及 `@media (prefers-contrast: more)`；
  6. `theme.ts` 为交互式主题切换提供 `startViewTransition` 渐进增强（严格尊重 `prefers-reduced-motion`）。
- **验证命令与 DoD**：
  - `pnpm run style-audit` 与 `pnpm run build` 通过；
  - 构建产物 `dist/index.html` 完整保留同步预注入脚本。

#### 工单 `FE-05`（Wave 3）：WCAG 2.1 自动化对比度门禁与主题系统单测
- **目标**：将配色可访问性与历史迁移规则固化为可重复执行的自动化测试门禁。
- **前置依赖**：`FE-01`、`FE-02`、`FE-03`、`FE-04`
- **涉及文件**：
  - 新增：`scripts/color-system.test.mjs`
  - 核查/按需更新：`scripts/style-audit.test.mjs`、`scripts/browser-session.test.mjs`（确认 mock 与新导出签名兼容，不误改 `mail-settings.test.mjs` 邮件十六进制校验单测）
- **关键改动说明**：
  1. 遍历全部 7 组预设 × Light/Dark 模式，断言：`--saber-accent-text` 对画布与 `accent-soft` 对比度 ≥ `4.5:1`；`--saber-text-on-primary` 对实心填充对比度最大化且满足标准；单轨语义色对白底/暗底及柔底文本 ≥ `4.5:1`；浅色 `--saber-text-tertiary` 对画布/卡片 ≥ `4.5:1`；
  2. 断言暗黑交互态 Hover 亮度变化方向与 sRGB 异常色域裁剪；
  3. 断言历史 9 色迁移映射、`createSetting` 非法值兜底、`sidebarTheme` 缺省归一化及 `index.html` FOUC 解析逻辑。
- **验证命令与 DoD**：
  - `node --test scripts/color-system.test.mjs` 全用例通过；
  - `pnpm run test` 全仓测试无失败、无跳过。

#### 工单 `FE-06`（Wave 3）：全套工程门禁、多视口验收与文档闭环
- **目标**：执行完整工程检查与目标环境手工验收，同步更新需求、设计与测试文档状态。
- **前置依赖**：`FE-05`
- **涉及文件**：
  - 修改：`doc/requirements/REQ-2026-052-color-system-upgrade.md`、`doc/design/DESIGN-REQ-2026-052-color-system-upgrade.md`、`doc/test/TEST-REQ-2026-052-color-system-upgrade.md`、`doc/requirements-index.md`
- **关键改动说明**：
  1. 运行 `node --test scripts/color-system.test.mjs`、`node --test scripts/style-audit.test.mjs`、`pnpm run check`、`pnpm run test:i18n` 与 `pnpm run build`；
  2. 在无后端浏览器预览（`http://localhost:4173/login`，0 console errors）完成空存储、重载保持、Light<->Dark 实时切换、7 组预设反色与 `1440px`/`1024px`/`375px` 三档视口验证，并记录工作台需后端登录的阻塞范围；
  3. 回填实际验证结果，同步升级 3 份文档版本至 `1.0` 并更新索引状态为「开发中（已实现，待联调验收）」。
- **验证命令与 DoD**：
  - `node --test scripts/color-system.test.mjs`（`5/5`）、`pnpm run check`（`289/289`）、`pnpm run test:i18n`（`8/8`）、`pnpm run build`（`2453` modules）全部 exit 0；
  - `TEST-REQ-2026-052` 自动化门禁与手工用例记录真实一致。

---

## 6. 风险、安全与回滚

### 6.1 风险与开放问题

| 编号 | 类型 | 内容 | 负责人 | 缓解措施 |
| --- | --- | --- | --- | --- |
| `ITEM-001` | 风险 | `style-audit.mjs` 允许 `src/styles/theme/*.scss` 免检 `UI001` 等规则，需防止范围扩大到非主题目录 | 前端负责人 | 代码中仅精确放行 `src/styles/theme/` 下的纯主题文件，并保留 `style-audit.test.mjs` 回归测试 |
| `ITEM-002` | 风险 | 商城封面 Token 迁入 `src/views/commerce/styles/cover-tokens.scss` 时，需确保所有未引入该样式的子页面/弹窗均能读取到全局变量 | 前端负责人 | 确认商城主视图与共用封面组件均正确加载 `cover-tokens.scss`，并在 `style-audit.config.mjs` 登记合法 `data-color` 例外 |
| `ITEM-003` | 风险 | 调整默认主题为 `'system'` 后，部分旧测试若隐式假定默认主题为 `'light'` 可能产生断言偏差 | 测试负责人 | 在 `FE-05` 全量运行 `pnpm run test` 排查并对齐测试夹具预期 |

### 6.2 发布与回滚策略

- **发布**：无后端与数据库变更，按标准 Saber 前端静态资源构建发布（`pnpm run build`）。
- **回滚**：支持按波次或整单 Git Revert 回滚；由于 `LEGACY_PRIMARY_COLOR_MAP` 仅将旧 HEX 转为新版标准 6 位 HEX，回退后旧版 `normalizeHex` 仍可识别合法 6 位 HEX 并安全回退，不会造成页面崩溃。

---

## 7. 变更记录

| 日期 | 版本 | 变更内容 | 原因 | 影响 | 修改人 |
| --- | --- | --- | --- | --- | --- |
| `2026-12-07` | `0.1` | 初稿：冻结三层 Token、OKLCH 引擎、7 组预设、单轨语义色与 `FE-01`~`FE-06` 工单执行卡 | 完成 Wave 0 技术设计与工单规划 | `Saber` 前端 | Antigravity |
| `2026-12-07` | `1.0` | 同步 `applyTheme()` 清理 Pre-Paint `--saber-canvas` / `--saber-text-primary` 内联残留设计及 `FE-01`~`FE-06` 全量实现与门禁验证状态 | 完成 Wave 1–3 开发与文档闭环（待后端联调验收） | `Saber` 前端 | Antigravity |
