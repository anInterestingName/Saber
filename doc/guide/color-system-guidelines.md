# Saber 色彩管理规范指南

> 本文档是 Saber 5.x 色彩设计体系与工程防回流治理的官方协作手册，承接 [REQ-2026-052](../requirements/REQ-2026-052-color-system-upgrade.md)（色彩底座与 OKLCH 引擎）、[REQ-2026-053](../requirements/REQ-2026-053-color-governance-and-component-standardization.md)（全组件色彩统一、弹层标准化与长期防腐化闭环）与 [REQ-2026-054](../requirements/REQ-2026-054-semantic-visual-hierarchy-and-denoising.md)（方案 A 极简圆点、L0–L3 说明阶梯与界面视觉降噪升级），适用于所有前端工程师、设计师与 AI 代理。

关联资产：

- 规范真源：[tokens.scss](../../src/styles/theme/tokens.scss) · [primitives.scss](../../src/styles/theme/primitives.scss) · [semantic.scss](../../src/styles/theme/semantic.scss) · [element-bridge.scss](../../src/styles/theme/element-bridge.scss) · [settings-tokens.scss](../../src/styles/theme/settings-tokens.scss)
- 机器可读清单（W3C Design Tokens Format）：[tokens.schema.json](../../src/styles/theme/tokens.schema.json)
- 公共展示原语：[StatusTag](../../src/components/status-tag/main.vue) · [StatusTabs](../../src/components/status-tabs/main.vue) · [InlineHint](../../src/components/inline-hint/main.vue) · [SettingsRail](../../src/components/settings-rail/main.vue) · [primitives.ts](../../src/types/primitives.ts)
- 运行时色彩与取色引擎：[src/utils/theme.ts](../../src/utils/theme.ts) · 统一反馈工具：[src/utils/feedback.ts](../../src/utils/feedback.ts)
- 静态审计与对比度门禁：[style-audit.mjs](../../scripts/style-audit.mjs) · [style-audit.config.mjs](../../scripts/style-audit.config.mjs) · [color-system.test.mjs](../../scripts/color-system.test.mjs)
- 仓库总约束：[AGENTS.md 第 6.1 节](../../AGENTS.md#61-页面骨架与复用) · [AGENTS.md 第 8 节](../../AGENTS.md#8-样式响应式与可访问性)

---

## 1. 三层 Token 架构与颜色角色分工

### 1.1 封闭三层目录架构 (`src/styles/theme/`)

Saber 主题目录受 `THEME_TOKEN_FILES` 封闭白名单守护，**仅允许存在以下 5 个 `.scss` 文件与 1 个 W3C Schema 文件**，严禁向该目录直接添加业务模块样式表：

```text
src/styles/theme/
├── tokens.scss           # 唯一聚合入口（按 Primitives → Semantic → Element Bridge → Settings 顺序 @use）
├── primitives.scss       # 第 1 层：客观色阶原语（Neutral / Slate / Emerald / Amber / Red / Sky / Chart 原语）
├── semantic.scss         # 第 2 层：全局语义 Token（表面、边框、文字、状态、交互态、焦点环、财务增减、图表）
├── element-bridge.scss   # 第 3 层：Element Plus 语义变量桥接、弹层反馈皮肤与 20+ 类高频控件适配
├── settings-tokens.scss  # 第 3 层（专项）：设置中心与矩阵预览语义 Token
└── tokens.schema.json    # W3C Design Tokens Format 清单（与 primitives/semantic 100% 双向校验）
```

**依赖方向铁律**：

1. 业务组件、公共组件与布局样式（`src/views/**`、`src/components/**`、`src/page/**`、`src/styles/*.scss`）**只能消费第 2 层语义 Token（`--saber-*`）或受桥接的 Element Plus 语义变量**。
2. **禁止跨层直引原语**（如 `--saber-neutral-100`、`--saber-red-500`、`--saber-slate-500`），由 `UI022` 静态门禁强制拦截，避免绕过明暗主题反转。
3. 严禁引用未定义的 `--saber-*` 变量（`UI023` 静态拦截），修改或增删 `primitives.scss` / `semantic.scss` 后必须同步更新 `tokens.schema.json`。

### 1.2 核心颜色角色三分流：Neutral vs Status Info vs Primary

Saber 严格区分三种高频容易混淆的语义角色，避免“全屏蓝化”或文本低对比问题：

| 角色 | 核心 Token | 浅色基准 | 暗黑基准 | 实测 WCAG 对比度 | 适用场景 |
| :--- | :--- | :---: | :---: | :--- | :--- |
| **Neutral（中性冷灰）** | `--el-color-info` / `--saber-neutral-info-{soft,border,text}` | `#64748b` / 柔底 `#f1f5f9` / 文本 `#475569` | `#94a3b8` / 柔底 14% on `#161b22` / 文本 `#94a3b8` | 浅实心 `4.76:1`、柔底 `6.92:1`；暗卡片 `6.75:1`、柔底 `5.33:1` | `<el-tag type="info">`（草稿、待开通、只读、编码、默认状态）、`<status-tag tone="neutral">`、次要辅助信息 |
| **Status Info（信息天青蓝）** | `--saber-status-info-{soft,border,text,dot}` | 基准 `#0284c7` / 文本 `#0369a1` / 圆点 `#0ea5e9`（柔底 `8%`） | `#38bdf8`（柔底 `13%` 混色） | 浅柔底 `5.48:1`；暗柔底 `6.38:1` | 显式信息提示：`<status-tag tone="info">`、`<inline-hint tone="info">`、`<el-alert type="info">`、`ElMessage.info` 图标与左侧锚线 |
| **Primary · Fill（品牌填充）** | `--el-color-primary` / `--saber-accent` | Ocean `#2563eb`（跟随 7 预设） | Ocean `#3b82f6`（跟随 7 预设） | 结合 `On-Primary` 均达标 | 实心按钮背景、Switch 激活轨道、Checkbox/Radio 填充、分段胶囊、进度条、边框/描边 |
| **Primary · Text（品牌文字）** | `--saber-accent-text` | Ocean `#1d4ed8`（全预设 AA） | Ocean `#60a5fa`（全预设 AA） | 全 7 预设对画布/白卡/`accent-soft` 均 **≥ `4.5:1`** | **一切主色文字与非实心图标**（侧栏激活、Tab 激活、链接按钮、`copy-chip`/`metric-strip`/`search-panel` 等），由 `UI020` 强制护航 |
| **Primary · On-Primary（反色前景）** | `--saber-text-on-primary` | 自动择优 `#ffffff` 或 `#1f2329` | 自动择优 `#ffffff` 或 `#1f2329` | 均 ≥ `3.0:1`（Graphite 暗黑 **`14.36:1`**） | 实心主色填充上的文字、图标、勾选符号、Switch 激活滑块、日历选中端点 |

> **选型速记**：表达“无情感倾向的中性元数据”选 **Neutral（`<el-tag type="info">` 或 `<status-tag tone="neutral">`）**；表达“需要用户注意的系统信息提示”选 **Status Info（`--saber-status-info-*` / `<el-alert type="info">`）**；表达“当前品牌强调或可交互主动作”选 **Primary 三角色（填充用 `--el-color-primary`，文字必须用 `--saber-accent-text`，实心内前景必须用 `--saber-text-on-primary`）**。

### 1.3 单轨状态语义色（柔化参数）与暗黑实心按钮规范

Saber 以 **Emerald（成功） / Amber（警告） / Rose-Red（危险/错误） / Sky（信息）** 作为唯一语义色真源，Element Plus 语义变量与 `--saber-status-*` 彻底同源。`REQ-2026-054` 已将四态柔底与边框进一步柔化，保证通透质感与更高文字对比度：

| 语义角色 | `--saber-status-*-soft`（浅 / 暗） | `--saber-status-*-border`（浅 / 暗） | `--el-color-*-light-9`（浅 / 暗） | 柔底语义字对比度（浅 / 暗） | 柔底中性正文对比度（浅 / 暗） |
| :--- | :---: | :---: | :---: | :---: | :---: |
| `success`（Emerald） | `8%` / `13%` | `18%` / `22%` | `8%` / `13%` | **`5.08:1`** / **`6.99:1`** | **`14.61:1`** / **`11.65:1`** |
| `warning`（Amber） | `8%` / `13%` | `20%` / `22%` | `8%` / `13%` | **`4.72:1`** / **`7.90:1`** | **`14.82:1`** / **`11.38:1`** |
| `danger`（Rose-Red） | `8%` / `13%` | `18%` / `22%` | `8%` / `13%` | **`5.83:1`** / **`5.22:1`** | **`14.23:1`** / **`12.47:1`** |
| `info`（Sky） | `8%` / `13%` | `18%` / `22%` | 中性 Slate（`--saber-neutral-info-soft`） | **`5.48:1`** / **`6.38:1`** | **`14.59:1`** / **`11.77:1`** |

- **门禁底线**：四态柔底文本与 L3 Alert 中性标题/描述均自动通过 `color-system.test.mjs` WCAG 2.1 AA（≥ `4.5:1`）校验与 `tokens.schema.json` 100% 双向校验，严禁放宽对比度阈值。
- **暗黑实心语义按钮**：避免暗黑高危按钮变浅粉弱化警示，采用高饱和深沉实色 + 高对比前景：

| 按钮类型 | 暗黑背景色 | 暗黑前景色 | 暗黑悬浮态 (`hover`) | 实测对比度 |
| :--- | :---: | :---: | :---: | :---: |
| `.el-button--danger`（实心） | `#dc2626` | `#ffffff` | `#ef4444` | **`4.83:1`**（AA） |
| `.el-button--success`（实心） | `#047857` | `#ffffff` | `#059669` | **`5.48:1`**（AA） |
| `.el-button--warning`（实心） | `#f59e0b` | `#1f2329` | `#fbbf24` | **`7.35:1`**（AAA） |
| `.el-button--info`（实心中性） | `#94a3b8` | `#1f2329` | `82% #94a3b8` | **`6.15:1`**（AA） |

---

## 2. 明暗设计原则与 7 组预设约束

### 2.1 明暗表面层叠与文字层级

- **浅色模式（冷灰三档微差）**：
  - 画布 `--saber-canvas`（`#f7f8fa`） < 导航壳 `--saber-chrome-bg` / 业务卡片 `--saber-surface`（`#ffffff`） < 弱底 `--saber-surface-muted`（`#f4f6f9`） < 微沉底 `--saber-surface-subtle`（`#edf1f5`）。
  - 表格斑马纹 `--saber-table-stripe-bg`（`#fafbfd`）；三级文字 `--saber-text-tertiary`（`#6b7280`，白底 `4.83:1` / 画布 `4.55:1`）。
- **暗黑模式（冷蓝灰抬升层级）**：
  - 画布 `--saber-canvas`（`#0d1014`） → 导航壳 `--saber-chrome-bg`（`#12151a`） → 卡片表面 `--saber-surface`（`#161b22`） → 弹层表面 `--saber-surface-overlay`（`#1a2028`） → 弱底 `--saber-surface-muted`（`#202733`） → 微沉底 `--saber-surface-subtle`（`#27303e`）。
  - 输入框底色 `--saber-input-bg`（`#11151b`）略深于卡片，形成内嵌聚焦层次；所有柔底色均向 `--saber-surface` 混色，严禁混向纯黑 `#000000`。
- **可选深色侧栏（`html[data-sidebar-tone='dark']`）**：
  - 浅色内容区开启深色侧栏时，侧栏背景切至 `#12151a`，激活项使用 `--saber-accent-soft-dark` 与 `--saber-accent-text-dark`，确保 7 组预设在深色侧栏下对比度均 ≥ `4.5:1`。

### 2.2 7 组明暗双端预设与 OKLCH 引擎

`src/utils/theme.ts` 内置纯 TypeScript OKLCH 引擎与 7 组人工校准双端预设（默认 Ocean Blue `#2563eb`），并对历史 9 色执行一对一幂等迁移（`LEGACY_PRIMARY_COLOR_MAP`）：

| 预设名称（i18n Key） | 浅色填充 (`fill`) | 浅色文本 (`text`) | 暗黑填充 (`darkFill`) | 暗黑文本 (`darkText`) | 暗黑 `onPrimary` |
| :--- | :---: | :---: | :---: | :---: | :---: |
| 海洋蓝 `layout.colorOceanBlue`（默认） | `#2563eb` | `#1d4ed8` | `#3b82f6` | `#60a5fa` | `#ffffff` |
| 靛蓝 `layout.colorIndigo` | `#4f46e5` | `#4338ca` | `#6366f1` | `#818cf8` | `#ffffff` |
| 石墨极简 `layout.colorGraphite` | `#18181b` | `#18181b` | `#f4f4f5` | `#f4f4f5` | **`#1f2329`** |
| 紫罗兰 `layout.colorViolet` | `#7c3aed` | `#6d28d9` | `#8b5cf6` | `#a78bfa` | `#ffffff` |
| 苍青 `layout.colorTeal` | `#0d9488` | `#0f766e` | `#14b8a6` | `#2dd4bf` | `#1f2329` |
| 翡翠 `layout.colorEmerald` | `#059669` | `#047857` | `#10b981` | `#34d399` | `#1f2329` |
| 玫瑰红 `layout.colorRose` | `#e11d48` | `#be123c` | `#f43f5e` | `#fb7185` | `#ffffff` |

### 2.3 Graphite 极端反色与高对比度硬约束

**Graphite 预设在浅色下为极深炭黑（`#18181b`），在暗黑下反转为极亮冷白（`#f4f4f5`）**，是全站最严格的反色试金石：

1. **禁止假设主色填充上永远是白字**：凡渲染在 `var(--el-color-primary)` 实心背景上的文字、图标、勾选符号与滑块，**必须绑定 `var(--saber-text-on-primary)`**（Graphite 暗黑下自动切换为 `#1f2329`，对比度 `14.36:1`）。
2. **`ElSwitch` 激活滑块约束**：`element-bridge.scss` 为 `.el-switch.is-checked .el-switch__core .el-switch__action` 显式绑定 `background-color: var(--saber-text-on-primary)` 与 `color: var(--el-color-primary)`，根治 Graphite 暗黑亮白轨道叠加白滑块导致的“隐身”问题。
3. **暗黑交互方向**：常规预设暗黑 Hover 适度提亮（`ΔL = +0.06`）；极亮主色（`L > 0.85`，如 Graphite 暗黑）反向微降亮度（`ΔL = -0.08`），保证悬浮反馈始终清晰可见。
4. **无障碍与打印降级**：
   - 尊重 `prefers-reduced-motion: reduce`（自动停用 View Transition 与页面位移过渡）；
   - 尊重 `prefers-reduced-transparency: reduce`（模态遮罩自动关闭 `backdrop-filter: blur(2px)`）；
   - 支持 `prefers-contrast: more`（加强边框、焦点环与辅助文本对比）；
   - 支持 `@media print`（保留黑白高对比文本与细边框，去除多余柔底与阴影）。

---

## 3. 交互状态层、焦点环、财务增减与组件使用速查表

### 3.1 标准化交互状态层（`--saber-state-*`）

不要再在业务样式里临时拼接 `rgba(...)` 或混用 `surface-muted` 表示交互态，统一使用 `semantic.scss` 导出的标准状态层：

| Token | 浅色值 | 暗黑值 | 用途 |
| :--- | :--- | :--- | :--- |
| `--saber-state-hover` | `rgba(31, 35, 41, 0.045)` | `rgba(255, 255, 255, 0.06)` | 列表行、树节点、菜单项、图标按钮通用悬浮背景 |
| `--saber-state-active` | `rgba(31, 35, 41, 0.085)` | `rgba(255, 255, 255, 0.11)` | 按下态 / 激活瞬间反馈背景 |
| `--saber-state-selected` | `var(--saber-accent-soft)` | `var(--saber-accent-soft)` | 表格当前行、树当前节点、选中卡片柔底 |
| `--saber-state-selected-hover` | `color-mix(in srgb, var(--el-color-primary) 16%, var(--saber-surface))` | `color-mix(in srgb, var(--el-color-primary) 22%, var(--saber-surface))` | 选中项再次悬浮时的加深态 |
| `--saber-state-disabled-bg` | `var(--saber-surface-subtle)` | `var(--saber-surface)` | 禁用控件背景 |
| `--saber-state-disabled-text` | `var(--saber-text-disabled)` | `var(--saber-text-disabled)` | 禁用文本与图标 |
| `--saber-state-disabled-border` | `var(--saber-border)` | `var(--saber-border)` | 禁用控件边框 |

### 3.2 三档焦点环（`--saber-focus-ring-*`）

| Token | 样式定义 | 适用场景 |
| :--- | :--- | :--- |
| `--saber-focus-ring-primary` | `0 0 0 1px var(--el-color-primary) inset, 0 0 0 3px color-mix(in srgb, var(--el-color-primary) 18%, transparent)` | 输入框、选择器、文本域等复合输入外层容器聚焦 |
| `--saber-focus-ring-danger` | `0 0 0 1px var(--el-color-danger) inset, 0 0 0 3px color-mix(in srgb, var(--el-color-danger) 18%, transparent)` | 表单校验失败态（`.el-form-item.is-error`）聚焦 |
| `--saber-focus-ring-inset` | `inset 0 0 0 2px var(--saber-focus-ring-color)` | 下拉菜单项、滚动容器内部选项（避免外扩 outline 被 `overflow: hidden` 截断） |
| `--saber-focus-ring` | `0 0 0 2px var(--saber-surface), 0 0 0 4px var(--saber-focus-ring-color)` | 独立按钮、色块、外置交互卡片键盘聚焦 |

### 3.3 财务与数值正负增减（`--saber-delta-*`）

积分流水、资产变动、对账差异、指标涨跌等场景严禁裸写 `var(--el-color-success)` / `var(--el-color-danger)`，统一消费财务语义别名：

- **正向增加 / 入账 / 上升**：`color: var(--saber-delta-positive);`（映射 `var(--saber-status-success-text)`）
- **负向扣减 / 支出 / 下降**：`color: var(--saber-delta-negative);`（映射 `var(--saber-status-danger-text)`）

### 3.4 20+ 类高频组件色彩使用速查表

| 序号 | 组件 / 场景 | 推荐 Token / 用法 | 关键约束与注意事项 |
| :---: | :--- | :--- | :--- |
| 1 | `ElButton`（主按钮） | 实心背景 `--el-color-primary`，文字 `--saber-text-on-primary`；plain/link/text 用 `--saber-accent-text` | 由 `element-bridge.scss` 自动保障，勿在页面覆写文字色 |
| 2 | `ElButton`（语义按钮） | `danger`/`success`/`warning`/`info` 实心与 plain/link/text | 暗黑实心危险按钮强制 `#dc2626` + `#ffffff`；`info` 按钮为中性冷灰 |
| 3 | `ElTag`（通用标签） | `type="info"` 为中性 Slate 灰；业务状态标签优先迁至 `<status-tag>` | 仅可关闭筛选芯片、优惠赠金徽标等非状态标签保留 `<el-tag>`；草稿/锁定/编号/默认状态用 `type="info"` |
| 4 | `StatusTag`（公共状态标签 · 方案 A） | `tone="neutral \| info \| success \| warning \| danger \| primary"` + `variant="auto \| minimal \| soft \| category"` | 默认 `auto` 常规态无底无框 `6px` 圆点 + 中性字（`danger`/`warning` 与 `:dot="false"` 自动走无硬框 `soft`）；业务分类统一 `variant="category"`（强制无圆点） |
| 5 | `ElSwitch`（表单开关） | 开启轨道 `--el-color-primary`，开启滑块 `--saber-text-on-primary`，关闭轨道 `--saber-border-strong` | 严禁给 `.el-switch__action` 写死白色，防 Graphite 暗黑滑块隐身 |
| 6 | `ElTable`（数据表格） | 当前行 `--saber-state-selected`，展开行 `--saber-surface-muted`，斑马纹 `--saber-table-stripe-bg`，排序箭头 `--saber-accent-text` | 暗黑固定列阴影与表头边界已全局桥接；业务列遵循 `ListPanel` 约定 |
| 7 | `ElTree`（权限/组织树） | 悬浮 `--saber-state-hover`，选中 `--saber-state-selected` + `--saber-accent-text` | 半选/勾选态跟随 `ElCheckbox` 反色前景 |
| 8 | `ElInput` / `ElTextarea` | 底色 `--saber-input-bg`，聚焦 `--saber-focus-ring-primary` / `--saber-focus-ring-danger` | 内部原生 input 禁止叠画直角 outline |
| 9 | `ElSelect` / `ElCascader` | 下拉浮层 `--saber-surface-overlay`，悬浮 `--saber-state-hover`，选中 `--saber-accent-text` | 保持下拉选项与弹层表面一致 |
| 10 | `ElDatePicker` | 区间选区 `--saber-accent-soft`，端点反色 `--saber-text-on-primary`，今日文字 `--saber-accent-text` | 兼容 Graphite 暗黑端点反色 |
| 11 | `ElUpload`（上传拖拽区） | 底色 `--saber-surface-muted`，拖拽悬浮边框 `--el-color-primary`、图标/强调字 `--saber-accent-text` | 禁止使用原语灰阶写死拖拽区背景 |
| 12 | `ElCheckbox` / `ElRadio` | 选中填充 `--el-color-primary`，勾选/圆点 `--saber-text-on-primary`，标签文字 `--saber-accent-text` | 已由 `element-bridge.scss` 统一桥接 |
| 13 | `ElPagination` / `ListPagination` | 背景模式激活页 `--el-color-primary` + `--saber-text-on-primary`，文字模式 `--saber-accent-text` | 业务页统一复用 `ListPagination`（`UI017`） |
| 14 | `ElTabs` / `StatusTabs` | 激活文字 `--saber-accent-text`，指示条 `--el-color-primary`，激活角标 `--saber-accent-soft` + `--saber-accent-text` | `StatusTabs` 未选中角标无硬框浅灰、`0`/`'0'` 零值自动隐点降三级灰、中性页签用 `tone="neutral"`、仅 `highlight && !isZeroCount` 未选中才轻柔高亮 |
| 15 | `ElCollapse` / `ElBreadcrumb` | 激活标题与面包屑链接悬浮统一 `--saber-accent-text` | 常规正文仍用 `--saber-text-primary` / `--saber-text-secondary` |
| 16 | `ElSegmented` | 选中胶囊 `--el-color-primary`，胶囊内文字 `--saber-text-on-primary` | 暗黑与 Graphite 均自动反色 |
| 17 | `ElSkeleton`（骨架屏） | 起始色 `--saber-surface-muted`，微光过渡色 `--saber-surface-subtle` | 暗黑下呈冷蓝灰柔和呼吸，无刺眼亮白闪屏 |
| 18 | `ElEmpty` / `ElResult` | 占位文字 `--saber-text-tertiary`，结果标题 `--saber-text-primary`，状态图标对齐单轨语义 | 列表失败态配合 `ListPanel :failed` 与 `@retry` |
| 19 | `ElProgress` / `ElBadge` | 进度轨道 `--saber-surface-subtle`，语义条色对齐单轨状态色；徽标文字高对比可读 | 避免在页面内联写死 HEX 进度条颜色 |
| 20 | `CopyChip` / `MetricStrip` / `SearchPanel` | 悬停图标、激活计数、趋势主色均用 `--saber-accent-text`；复制成功态用 `--saber-status-success-text` | 严禁出现 `color: var(--el-color-primary)`（`UI020`） |
| 21 | `RowActions` / `InlineHint` / `SettingsRail` | 危险操作 `--saber-status-danger-text`；`InlineHint` 五态 `neutral \| info \| success \| warning \| danger`；`SettingsRail` 胶囊无硬框（`--success` 用 `--saber-surface-muted` + `--saber-status-success-text`） | `InlineHint` 为全站 L1 无底无框微提示，承接就绪说明、温和提示与长表单并发冲突 |
| 22 | `ErrorPage` / `QrCode` | `error-page` 暗黑插画施加 `filter: brightness(0.88) contrast(1.04)`；`qr-code` 保留 `--saber-qr-bg` 静默白底与清晰外框 | 保障暗黑大插画不刺眼、二维码扫码静默区不受暗黑反色破坏 |
| 23 | 第三方与原生（NProgress / WangEditor / Scrollbar / `::selection`） | NProgress 绑定 `--el-color-primary`；WangEditor 映射暗黑 `--w-e-*`；滚动条用 `--saber-scrollbar-thumb*` | 统一收录于全局样式层，不在业务页重复打补丁 |

---

## 4. 弹窗、轻提示、通知、遮罩、Tooltip 与 Alert 统一视觉规范

全站 7 类反馈与浮层组件视觉皮肤统一收敛在 `src/styles/theme/element-bridge.scss`，**业务层严禁通过 `<style>` 私自覆写颜色、背景、边框或阴影**（`UI021` 强制拦截）：

| 组件 | 触发入口 / 载体 | 表面与边框 | 文本与语义锚点 | 阴影与圆角 |
| :--- | :--- | :--- | :--- | :--- |
| **`ElMessage`（Toast）** | `@/utils/feedback` 的 `showSuccessMessage` / `showWarningMessage` / `showErrorMessage` / `showInfoMessage` | `--saber-surface-overlay` + `1px solid var(--saber-overlay-border)` + 左侧 **`3px solid var(--saber-status-*-dot)`** 语义锚线 | 正文 `--saber-text-primary`（浅 `15.78:1` / 暗 `14.01:1`，全达 ≥ `12:1`）；图标 `--saber-status-*-text`（`info` 显式走 Sky 蓝） | `--saber-shadow-popover` / `--saber-radius-surface` |
| **`ElMessageBox`** | `confirmAction` / `notifyConflictReload`（`UI019` 禁直调 `ElMessageBox.confirm`） | `--saber-surface-overlay` + `1px solid var(--saber-overlay-border)`（与 `AppDialog` 完全一致） | 标题 `--saber-text-primary`；正文 `--saber-text-secondary`；`danger: true` 确认按钮暗黑实红 `#dc2626` + 白字 | `--saber-shadow-overlay` / `--saber-radius-overlay` |
| **`ElNotification`** | `notifyAction`（常驻失败通知 `duration: 0` + `BatchResultDialog`） | `--saber-surface-overlay` + `1px solid var(--saber-overlay-border)` | 标题 `--saber-text-primary`；正文 `--saber-text-secondary`；操作链接 `--saber-accent-text` | `--saber-shadow-overlay` / `--saber-radius-overlay` |
| **`ElOverlay` & `ElLoading`** | `AppDialog` / `FormDialog` / `DetailDrawer` / `ElMessageBox` / `v-loading` | `--el-overlay-color-lighter` 映射 `--saber-overlay-backdrop`（浅 `rgba(15, 23, 42, 0.42)` / 暗 `rgba(2, 6, 23, 0.68)`），渐进启用 `backdrop-filter: blur(2px)` | 加载旋转器跟随 `--el-color-primary`，加载文字 `--saber-text-secondary`；`prefers-reduced-transparency: reduce` 自动停用模糊 | 全屏 / 容器遮罩 |
| **`ElTooltip`** | `<el-tooltip>` | 消费 `--saber-tooltip-{bg,border,text}`：浅色 `#181c24` 无框；暗黑 **`#27303e` + `1px solid var(--saber-border-strong)`**（彻底消除刺眼亮白反转） | 浅色 `#ffffff`（`17.07:1`）；暗黑 `var(--saber-text-primary)`（`11.48:1`）；箭头同步对齐 | `--saber-shadow-popover` / `--saber-radius-control` |
| **`ElPopover` / `ElPopconfirm`** | `<el-popover>` / `<el-popconfirm>` | `--saber-surface-overlay` + `1px solid var(--saber-overlay-border)` | 标题 `--saber-text-primary`；正文 `--saber-text-secondary` | `--saber-shadow-popover` / `--saber-radius-overlay` |
| **`<el-alert is-light>`（L3 锚线规范）** | 仅限 `style-audit.config.mjs` 登记的高危阻断白名单（`UI018`） | `1px solid var(--saber-border)` 中性细框 + 左侧 **`3px solid var(--saber-status-*-dot)`** 语义锚线 + `var(--saber-status-*-soft)`（`8% / 13%` 极轻柔底） | 标题/正文 `var(--saber-text-primary)`、描述 `var(--saber-text-secondary)`、图标 `var(--saber-status-*-text)`（`info` 显式保留 Sky 蓝，与 `ElMessage` 视觉同源） | `--saber-radius-surface` |

---

## 5. 视觉降噪体系：方案 A 标签分工、L0–L3 说明阶梯与边界铁律

`REQ-2026-054` 以 **85 / 10 / 5 色彩预算**（约 85% 中性表面与灰阶文字、10% 品牌强调、≤ 5% 异常与关键语义色）与 **安静的正常态（Quiet Normalcy）** 为核心原则，建立标签、页签、说明横幅与高危动作的分层降噪规范：

### 5.1 标签 4 类职责分工（`StatusTag` 方案 A）

`StatusTag`（`src/components/status-tag/main.vue`，类型定义见 `src/types/primitives.ts`）通过 `variant="auto | minimal | soft | category"`（默认 `'auto'`）实现全仓零破坏分层：

| `variant` | `effect` | `dot` | `resolvedTone` | 实际解析变体 | 视觉表现与适用场景 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `'auto'` | `'plain'` | 任意 | 任意 | `plain` | 透明底 + `1px solid var(--status-border)` + 按 `dot` 显隐 + `--status-text`（兼容存量描边标签） |
| `'auto'` | `'light'` | `false` | 任意 | `soft`（兜底） | `8%/13%` 柔底 + `1px solid transparent` + 无圆点 + `--status-text`（避免无点时退化成裸文本） |
| `'auto'` | `'light'` | `true` | `'danger' \| 'warning'` | `soft`（告警高亮） | `8%/13%` 柔底 + 无硬框 + `6px` 语义圆点 + `--status-text`（异常、未成功、阻断、待介入第一时间跳出） |
| `'auto'` | `'light'` | `true` | `'success' \| 'info' \| 'primary' \| 'neutral'` | **`minimal`（方案 A）** | **无底色、`border: 0`、`padding: 0` + `6px` 语义圆点 + `--saber-text-primary`**（`neutral` 用 `--saber-text-secondary`），用于表格高频「已完成 / 启用 / 正常 / 处理中」 |
| `'minimal'` | 任意 | 任意 | 任意 | `minimal` | 显式极简圆点（无底无框 `padding: 0` + 固定 `6px` 语义圆点 + 中性文字） |
| `'soft'` | 任意 | 任意 | 任意 | `soft` | 显式无硬框轻柔底胶囊（按 `dot` 显隐，如浮于封面图的强可读状态标签） |
| `'category'` | 任意 | 任意 | 任意 | `category` | `--saber-surface-muted` + `1px solid var(--saber-border)` + **强制无圆点** + `--saber-text-secondary`，专用于业务分类/来源/类型 |

### 5.2 L0–L3 说明与状态横幅四档阶梯

| 层级 | 名称与载体 | 视觉规范 | 适用场景与禁止项 |
| :---: | :--- | :--- | :--- |
| **L0** | 常规静态说明（`PageContainer :description`、弹层 `:subtitle`、表单辅助文案） | 纯 `--saber-text-secondary` / `--saber-text-tertiary` 文字，无底无框无图标 | 静态规则介绍、字段说明 |
| **L1** | 轻量行内微提示（`<inline-hint tone="neutral \| info \| success \| warning \| danger" />`） | 完全无底色（`background: transparent`）、无边框（`border: 0`）、`12px` 次要文字 + 语义图标（`neutral` 用 `--saber-text-tertiary`，`success` 用 `--saber-status-success-text`，`danger` 正文同步告警红） | 「前置条件已就绪」「温和提醒」「长表单并发冲突（`#footer-extra`）」 |
| **L2** | 中性状态摘要栏（折叠向导条、状态概览条、配置汇总卡） | `--saber-surface` 或 `--saber-surface-muted` + `1px solid var(--saber-border)` + 左侧小图标或 `6px` 微点锚点；**内部子标签统一中性灰** | 「开店配置 3/3 已就绪」「充值/直付/余额页头紧凑摘要」；**严禁刷成全宽绿底绿框或彩中套彩** |
| **L3** | 阻断 / 缺失 / 高危警示横幅（白名单 `<el-alert is-light>` 及模块待配置/失败警示块） | `1px solid var(--saber-border)` + 左侧 **`3px solid var(--saber-status-*-dot)`** 语义锚线 + `var(--saber-status-*-soft)`（`8%/13%`）+ 高对比中性正文/描述 | 缺失前置配置、通道不可用、资金不可逆、未确认幂等重试（单屏 ≤ 1 条） |

### 5.3 五项视觉降噪铁律与明确边界约束

1. **分类 ≠ 状态铁律（`BR-002`）**：交易来源（如商品购买、充值到账、人工调整）、交付方式、菜单类型（菜单/按钮）、商品分类等客观元数据，**禁止使用红/黄/绿状态色和状态圆点**，统一使用 `<status-tag variant="category">` 或中性灰，避免与「变动金额」`--saber-delta-*` 及风险状态撞色；全仓「只读」标签统一为 `tone="neutral"`。
2. **禁止彩中套彩（`BR-003`）**：任何已带语义底色的容器或横幅内部，子徽标/子胶囊必须降级为中性灰或纯文本；正常/已就绪状态禁止用绿色外框包裹卡片或堆叠大面积绿底横幅。
3. **`StatusTabs` 零值静默与中性正名（`BR-004`）**：`count === 0` 或 `'0'`（含去空白 `'0'`）自动隐藏前导彩点并将数字角标降为 `--saber-text-tertiary`、不触发高亮柔底；表达「全部 / 草稿 / 已售出 / 默认」等无倾向页签必须传 `tone: 'neutral'`，未选中常规角标保持无硬框浅灰，选中态统一 `--saber-accent-soft` + `--saber-accent-text`，仅 `highlight && !isZeroCount` 的未选中待办/异常项才显示轻语义柔底；`SettingsRail` 家族 `.settings-rail__pill` 统一无硬边框（`border-color: transparent`），`--success` 走 `--saber-surface-muted` + `--saber-status-success-text`。
4. **警示后置确认原则（`BR-005`）**：运营设置页（如统一支付平台、促销中心）页头不常驻橙/红反向停用警告按钮，保持页头精简；将对称开关下沉至业务卡片或 `#status` 旁内联 `<el-switch>`，破坏性警示统一在点击后的 `confirmAction({ danger: true })` 弹窗中呈现。
5. **明确边界与豁免红线**：
   - **不动系统主导航栏**：顶部菜单栏（`src/page/index/top/top-menu.vue`）、左侧主导航（`src/page/index/sidebar/index.vue`）与多标签栏（`src/page/index/tags.vue`）保持现有视觉与交互不变；
   - **保留列表快捷筛选圆角胶囊**：如「全部时间 / 今日 / 近 7 天」「全部 / 收入 / 支出」维持现有圆角胶囊按钮样式，不强行改为 `<el-segmented>`；
   - **显式豁免代码 Diff 语法高亮**：`src/views/asset/components/prompt-version-drawer.vue` 中增/删行的绿/红/黄行级 Diff 背景属于语法对比语义，不列入绿底横幅清理范围。

---

## 6. 禁用写法清单（Anti-patterns）与静态门禁说明

### 6.1 典型错误写法 vs 规范写法

| 类别 | 禁用写法（Anti-pattern） | 规范写法 | 拦截门禁 |
| :--- | :--- | :--- | :---: |
| 硬编码色值 / 命名色 / 现代颜色函数 | `color: #2563eb;`、`background: white;`、`color: oklch(0.6 0.1 250);` | 使用语义变量 `var(--saber-accent-text)` / `var(--saber-surface)`（仅允许 `transparent`、`currentColor`、`inherit`、`initial`、`unset`） | **`UI001`** |
| 主色文本直接用填充变量 | `color: var(--el-color-primary);`（含模板/脚本 `:style="{ color: 'var(--el-color-primary)' }"`） | 文本与非实心图标用 `color: var(--saber-accent-text);`；实心主色背景上的文字用 `color: var(--saber-text-on-primary);`（`border-color`/`background` 仍用 `var(--el-color-primary)`） | **`UI020`** |
| 业务层私改弹层/提示皮肤 | `.el-message { background: ... }`、`.el-tooltip__popper { color: ... }` | 全部收敛在 `src/styles/theme/element-bridge.scss`，业务页通过 `@/utils/feedback` 标准参数调用 | **`UI021`** |
| 跨层直引原语色阶 | `background: var(--saber-neutral-100);`、`color: var(--saber-red-600);` | 改用语义变量 `var(--saber-canvas)` / `var(--saber-status-danger-text)` | **`UI022`** |
| 拼写错误或已删除变量 | `color: var(--saber-text-primry);`、`background: var(--saber-old-bg);` | 查阅 `tokens.schema.json` 或 `semantic.scss` 核对准确 Token 名称 | **`UI023`** |
| 财务增减裸写 Element 状态色 | `color: var(--el-color-success);` / `color: var(--el-color-danger);` | 财务正负变动使用 `var(--saber-delta-positive)` / `var(--saber-delta-negative)`；其他语义文字使用 `var(--saber-status-*-text)` | 规范审查 |
| 分类与状态混用 / 只读染彩色 | 用 `warning`/`success`/`primary` 标「商品购买 / 按钮 / 只读」或带圆点 | 客观分类用 `<status-tag variant="category">`，只读态统一 `tone="neutral"` | `BR-002` |
| 正常态刷全宽绿底或彩中套彩 | 「已就绪 / 已开启」铺全宽绿底绿框，内部再嵌绿底徽标 | 改用 L1 `<inline-hint tone="success">` 或 L2 中性状态摘要栏，子徽标中性灰 | `BR-001`/`BR-003` |
| Tab 零值亮彩点或中性项传 `info` | `StatusTabs` 给「全部 / 草稿 / 待付款(0)」传 `tone: 'info'` 或强制亮框 | 中性项传 `tone: 'neutral'`；`0`/`'0'` 零值自动静默，仅 `highlight && !isZeroCount` 轻柔高亮 | `BR-004` |
| 页头常驻高饱和反向停用按钮 | 页头常驻橙/红「关闭直付 / 暂停充值」等警告按钮 | 精简页头，将开关下沉至业务卡片或 `#status` 旁 `<el-switch>`，破坏性提示后置到 `confirmAction` | `BR-005` |
| 业务样式覆写弹层尺寸/变量 | `--saber-overlay-body-padding: 12px;` 或直接用 `<el-dialog>` / `ElMessageBox.confirm` | 使用 `FormDialog`/`AppDialog`/`DetailDrawer` 语义档位与 `confirmAction` | `UI005`/`UI006`/`UI014`/`UI019` |
| 向 `src/styles/theme/` 塞业务文件 | 新建 `src/styles/theme/order-tokens.scss` | 放回所属业务模块 `src/views/<module>/styles/` 并遵守作用域准则 | 封闭目录单测 |

### 6.2 静态审计与自动化测试门禁清单

所有样式与主题变更后必须运行 `pnpm run check && pnpm run build`，其中色彩相关自动化护城河包括：

1. **`UI001`（`raw-theme-color`）**：拦截 `#hex`、`rgb()`/`rgba()`、`hsl()`/`hsla()`、标准 CSS 命名色（`white`、`black`、`red`、`gray` 等，精确放行 `transparent`/`currentColor`/`inherit`/`initial`/`unset` 且不误伤 `white-space` 等属性）及 `oklch()`/`oklab()`/`lch()`/`lab()`/`hwb()`/`color()`。
2. **`UI020`（`raw-accent-text-color`）**：禁止 `src/views/**`、`src/components/**`、`src/page/**` 在 CSS `color` 或内联样式 `color` 中使用 `var(--el-color-primary)`。
3. **`UI021`（`feedback-overlay-override`）**：禁止在业务/组件样式中覆写 `.el-message`、`.el-message-box`、`.el-notification`、`.el-tooltip__popper` 的颜色、背景、边框色或阴影。
4. **`UI022`（`primitive-token-leak`）**：禁止非 `src/styles/theme/` 样式直接引用 `--saber-neutral-*` 与原始语义色阶 `--saber-{emerald,amber,red,sky,slate,blue,violet,rose,teal,orange,indigo}-*`。
5. **`UI023`（`undefined-saber-token`）**：全仓扫描 `var(--saber-*)` 引用并与全局/模块/运行时定义集交叉校验，阻断幽灵变量；执行 `node scripts/style-audit.mjs --report` 可查看孤儿（零引用）Token 清单，辅助定期清理。
6. **封闭目录与 Schema 100% 双向门禁（`scripts/color-system.test.mjs`）**：
   - 校验 `src/styles/theme/` 仅包含 `THEME_TOKEN_FILES` 登记的 5 个 `.scss` 与 `tokens.schema.json`；
   - 解析 `primitives.scss`（`:root`）与 `semantic.scss`（`:root`、`html.dark`、`html[data-sidebar-tone='dark']`）并与 `tokens.schema.json` 做 **100% 全量键值双向一致比对**；
   - 校验 7 组预设 × 明/暗模式对比度、柔化后 `8%/13%` 柔底与 `18%~20%/22%` 边框、L3 `<el-alert is-light>` 四态锚线与中性正文对比度、Neutral `--el-color-info`、暗黑实心语义按钮、Toast、Tooltip、Graphite 暗黑 `ElSwitch` 滑块、全仓 0 残留与 `theme.ts` 运行时取色 API。

---

## 7. 领域 Token 作用域与防懒加载竞态准则

业务模块确有独立于全局语义的品牌识别色或领域装饰色（如支付渠道品牌色 `src/views/commerce/styles/pay-tokens.scss`、商品封面渐变 `src/views/commerce/styles/cover-tokens.scss`）时，必须严守以下规范：

1. **禁止放进 `src/styles/theme/`**：领域 Token 必须归属各自业务模块目录（如 `src/views/{module}/styles/{domain}-tokens.scss`），命名采用 `--saber-{module}-{name}` 前缀，防止全局主题层无限膨胀。
2. **优先使用局部模块作用域（防懒加载竞态首选）**：
   - 推荐将领域变量挂在模块根容器类名下（如 `.commerce-pay-scope` 与 `html.dark .commerce-pay-scope`），避免写 `:global(:root)` 污染全局命名空间；
   - 只要渲染该业务组件，作用域类即随组件样式同步加载，不会出现“先访问 A 页面才有变量、直接刷新 B 页面变量丢失”的异步路由懒加载竞态。
3. **跨子页面共享时的稳定入口准则**：
   - 若同一模块下多个独立懒加载路由/抽屉必须共享同一组 `:global(:root)` 领域 Token（例如历史存量 `pay-tokens.scss` / `cover-tokens.scss`），则**每个消费入口或该模块共享的公共包装组件都必须显式 `@use` 引入该 Token 文件**，严禁隐式假设“另一个页面已经先加载过”。
4. **明暗双端与最小例外登记**：
   - 所有领域 Token 必须同时定义浅色与 `html.dark` 双端值并满足可读性对比度；
   - 确实需要固定色值（如支付宝蓝/微信绿）的声明，必须在 `scripts/style-audit.config.mjs` 中按**精确文件 + 精确色值**登记 `UI001` 例外（`category: 'data-color'`，附明确 `reason` 与 `owner`），并确保 `--fail-on-stale` 零陈旧例外。

---

## 8. JS / Canvas 运行时取色指南（`src/utils/theme.ts`）

图表（ECharts / Chart.js）、流程图、Canvas 绘图、代码编辑器（Monaco）等**无法直接解析 CSS `var(--*)` 的非 CSS 渲染层**，严禁在 `.ts`/`.vue` 中硬编码 HEX 色板数组，必须统一调用 `src/utils/theme.ts` 暴露的零依赖运行时取色桥接：

### 8.1 导出 API 一览

| API | 签名 | 说明与无 DOM 回退行为 |
| :--- | :--- | :--- |
| `readCssColor` | `(tokenName: string, fallback: string) => string` | 浏览器环境通过 `getComputedStyle(document.documentElement)` 读取当前计算色值（为空时回退行内样式或 `fallback`）；SSR / Node 单测无 DOM 环境直接安全返回 `fallback`，绝不抛错 |
| `getChartPalette` | `(theme?: ThemeMode) => readonly string[]` | 返回当前明/暗模式下的 8 色无障碍分类色实值数组（对应 `--saber-chart-1..8`）；显式传入与当前 DOM 模式不同的 `theme` 或无 DOM 环境时，安全返回目标模式内置基准 8 色副本，避免跨模式误读 |
| `getSemanticColors` | `(theme?: ThemeMode) => SemanticColorSnapshot` | 返回 `{ primary, accentText, onPrimary, canvas, surface, border, textPrimary, textSecondary, textTertiary, success, warning, danger, info }` 实时快照；显式跨模式或无 DOM 环境自动回退内置明/暗基准色副本 |
| `onThemeApplied` | `(listener: ThemeAppliedListener) => () => void` | 订阅主题应用完成事件（`ThemeAppliedListener = (version: number) => void`，每次 `applyTheme()` 提交后递增 `themeVersion` 并按快照通知所有监听者），返回取消订阅函数 |
| `getThemeVersion` | `() => number` | 获取当前已提交的主题版本号，便于做轻量脏检查或计算缓存失效 |

### 8.2 图表 / Canvas 组件接入范例

```ts
import { onBeforeUnmount, onMounted } from 'vue';
import { getChartPalette, getSemanticColors, onThemeApplied } from '@/utils/theme';

let stopThemeWatch: (() => void) | undefined;

const renderCanvasChart = () => {
  const palette = getChartPalette();
  const colors = getSemanticColors();
  // 将 palette[0..7] 与 colors.textSecondary / colors.border / colors.surface 传入 ECharts 或 Canvas 2D Context
  chartInstance?.setOption({
    color: [...palette],
    backgroundColor: 'transparent',
    textStyle: { color: colors.textSecondary },
    splitLine: { lineStyle: { color: colors.border } },
  });
};

onMounted(() => {
  renderCanvasChart();
  stopThemeWatch = onThemeApplied(() => {
    renderCanvasChart();
  });
});

onBeforeUnmount(() => {
  stopThemeWatch?.();
});
```

---

## 9. 新增业务色与扩展标准流程

当新需求需要引入新的视觉颜色时，严格按以下 5 步决策与落地：

1. **优先复用既有语义 Token**：先检索 [tokens.schema.json](../../src/styles/theme/tokens.schema.json) 与第 3.4 节速查表；95% 以上的常规后台需求应直接复用 `--saber-surface*`、`--saber-text-*`、`--saber-accent-*`、`--saber-state-*`、`--saber-status-*`、`--saber-delta-*` 与 `--saber-chart-1..8`。
2. **判断归属层级**：
   - **跨模块通用语义**（至少 2 个独立业务域复用，具备稳定明暗语义）：纳入 `src/styles/theme/semantic.scss`（必要时补充 `primitives.scss`），并**同步补齐 `src/styles/theme/tokens.schema.json`**；
   - **单业务域专用数据/品牌色**（如外部支付渠道图标色、特定封面装饰色）：按第 7 节放至 `src/views/{module}/styles/{domain}-tokens.scss` 并限定模块作用域。
3. **完成明暗双端与 WCAG 2.1 AA 核验**：
   - 正文与小号标签文字对比度 ≥ `4.5:1`（浅色测试 `#ffffff` 与 `#f7f8fa`，暗黑测试 `#161b22` 与 `#0d1014`）；
   - 大号/非文本 UI 控件边界对比度 ≥ `3.0:1`；
   - 若受主色影响，必须在 **7 组预设 × Light/Dark**（重点核对 Ocean 与 Graphite 暗黑）下确认前景可读。
4. **补充自动化门禁与例外说明**：
   - 若涉及通用语义或组件桥接变更，在 `scripts/color-system.test.mjs` 增加对应对比度或结构断言；
   - 若属领域数据色例外，在 `scripts/style-audit.config.mjs` 登记最小粒度 `UI001` 例外并写明原因与维护人，严禁放宽全局规则。
5. **运行全量校验闭环**：
   ```bash
   pnpm run check && pnpm run build
   node scripts/style-audit.mjs --report
   ```
   确认 `type-check`、`style-audit`（含 `--fail-on-stale`）、`i18n-audit`、`test`（含 `style-audit.test.mjs` 与 `color-system.test.mjs` 100% Schema 双向比对）与 `build` 全部以退出码 `0` 通过。
