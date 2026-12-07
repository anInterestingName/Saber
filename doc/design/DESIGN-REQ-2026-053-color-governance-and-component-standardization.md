# 全组件色彩体系统一、弹层反馈标准化与色彩管理治理闭环详细设计文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 功能/模块 | `Saber` 主题语义与交互状态层（`src/styles/theme/{primitives,semantic,element-bridge,tokens.schema.json}`）、运行时取色桥接（`src/utils/theme.ts`）、弹层与反馈组件（`ElMessage` / `ElMessageBox` / `ElNotification` / `ElOverlay` / `ElTooltip` / `ElPopover` / `ElAlert`）、20+ 类高频控件、全仓 93 处残留文本清零、静态审计（`scripts/style-audit.mjs`：`UI001` 补强 + `UI020`–`UI023`）与色彩规范指南（`doc/guide/color-system-guidelines.md`、`AGENTS.md`） |
| 设计编号 | `DESIGN-REQ-2026-053` |
| 文档版本 | `1.0` |
| 关联需求 | [REQ-2026-053](../requirements/REQ-2026-053-color-governance-and-component-standardization.md) · 前置底座：[DESIGN-REQ-2026-052](DESIGN-REQ-2026-052-color-system-upgrade.md) |
| 关联数据库设计 | 不涉及 |
| 关联测试 | [TEST-REQ-2026-053](../test/TEST-REQ-2026-053-color-governance-and-component-standardization.md) · 规范手册：[色彩管理规范指南](../guide/color-system-guidelines.md) |
| 目标版本/迭代 | Saber 5.x / 色彩体系二期（Wave 1–3：`FE-01`~`FE-07` 已实现，自动化门禁通过，待真机目视确认） |
| 文档状态 | 已实现（自动化门禁通过，待真机目视确认） |
| 设计负责人 | Antigravity |
| 评审人 | 前端 / 视觉体验 / 测试（待指定） |
| 最后更新日期 | `2026-12-07` |

---

## 2. 设计摘要与关键决策

### 2.1 设计摘要

本设计承接并完善 `REQ-2026-052` 落地的三层 Token 与 OKLCH 引擎，对全站**语义分工、弹层反馈、表单与数据控件、业务残留硬写法以及工程防回流机制**做全量标准化收口，形成完整的企业级色彩管理闭环：
1. **语义正名与状态层抽象**：将 `--el-color-info` 回归冷中性灰 Slate（彻底与 Sky 信息蓝及品牌主色解耦），修正暗黑实心危险/成功/警告按钮的直观警示配色与高对比度；在 `semantic.scss` 中建立统一的交互状态层（Hover / Active / Selected / Disabled）与三档焦点环 Token。
2. **弹窗与反馈浮层全面标准化**：升级 `ElMessage` 为现代卡片式高对比 Toast；对齐 `ElMessageBox` 与 `ElNotification` 至 `AppDialog` 皮肤；桥接 `--el-overlay-color-lighter` 统一模态遮罩；消除 `ElTooltip` 暗黑刺眼白反色；补齐 `<el-alert is-light>` 语义细边框。
3. **全组件深度桥接与极端主色修补**：修复 Graphite 暗黑主色下 `ElSwitch` 滑块隐身缺陷；全量补齐 `ElTable`、`ElTree`、`ElDatePicker`、`ElSkeleton`、`ElEmpty`、`ElResult`、`ElProgress`、`ElUpload` 等 20+ 类控件的明暗变量。
4. **全仓 93 处残留清零与长期防腐化治理资产化**：将散落全仓的 93 处 `color: var(--el-color-primary)` 文本迁至 `--saber-accent-text`，规范财务增减色 `--saber-delta-*` 与暗黑媒体柔化；在 `style-audit.mjs` 补强 `UI001`（命名色/`oklch`）并新增 `UI020`–`UI023`（含原语防泄漏、幽灵 `--saber-*` 变量闭环、`THEME_TOKEN_FILES` 封闭目录校验），扩展 `color-system.test.mjs` 对 W3C `tokens.schema.json` 做 **100% 全量双向一致校验**，并在 `theme.ts` 暴露零依赖 JS/Canvas 运行时取色桥接，配合《Saber 色彩管理规范指南》形成长期防腐化闭环。

### 2.2 关键决策 (`DEC-001` ~ `DEC-010`)

| 编号 | 决策 | 原因 | 影响 |
| --- | --- | --- | --- |
| `DEC-001` | 恢复 `--el-color-info` 为冷中性灰 Slate（浅 `#64748b` / 柔底 `#f1f5f9` / 文本 `#475569`；暗 `#94a3b8`），将 Sky 信息蓝专留给 `--saber-status-info-*` 与显式 `.el-alert--info` | 全仓 33+ 处 `<el-tag type="info">` 语义是“草稿/只读/待开通/编码”等**中性标签**，将 `--el-color-info` 设为 Sky 蓝会导致满屏变蓝且与默认主色撞色 | `primitives.scss`、`semantic.scss`、`element-bridge.scss`、`color-system.test.mjs` |
| `DEC-002` | 修正暗黑实心语义按钮：`danger` 回归 `#dc2626` + `#ffffff`（`4.83:1`），`success` 用 `#047857` + `#ffffff`（`5.48:1`），`warning` 用 `#f59e0b` + `#1f2329`（`7.35:1`） | 暗黑下把危险按钮涂成粉红 `#f87171` 配黑字会削弱不可逆/删除操作的直觉警示；使用深沉高饱和稳重色 + 纯白字符合 GitHub / Linear / Stripe 暗黑规范且全部达 AA | `element-bridge.scss`、`color-system.test.mjs` |
| `DEC-003` | 新增标准化交互状态层 `--saber-state-{hover,active,selected,selected-hover,disabled-bg,disabled-text,disabled-border}` 与三档焦点环 `--saber-focus-ring-{primary,danger,inset}` | 当前不同列表、卡片、菜单、按钮各自拼接透明度或 `surface-muted`，缺少一致的状态混合层抽象 | `semantic.scss`、`element-bridge.scss`、公共容器/菜单组件 |
| `DEC-004` | `ElMessage` 改用现代浮层卡片风（`--saber-surface-overlay` 底 + `3px` 语义锚线 + `--saber-text-primary` 正文）；`ElMessageBox`/`ElNotification`/`ElPopover`/`ElPopconfirm` 统一消费弹层 Token；`ElOverlay` 桥接冷灰透叠；`ElTooltip` 暗黑改用 `#27303e` + `#374151` 边框；`<el-alert is-light>` 增补 `1px` 语义边框 | 现有 `ElMessage` 浅色实测仅 `2.86`–`4.13:1`（未达 AA），`ElTooltip` 暗黑白底反转刺眼，且各弹层与 `AppDialog` 割裂 | `element-bridge.scss`、`feedback.ts`（核验内联风格兼容） |
| `DEC-005` | `.el-switch.is-checked .el-switch__core .el-switch__action` 显式绑定 `var(--saber-text-on-primary)`；全面补全 20+ 类高频控件明暗变量 | Graphite 暗黑主色 `#f4f4f5` 为亮白轨道，叠加 Element Plus 默认 `#ffffff` 滑块导致开关状态完全不可见（对比度 `~1.0:1`） | `element-bridge.scss`、`element-plus.scss` |
| `DEC-006` | 全仓清零 93 处 `color: var(--el-color-primary)` 文本与裸 `--el-color-{danger,success,warning}` 文本（改用 `--saber-accent-text` / `--saber-status-*-text` / `--saber-delta-*`）；在 `style-audit.mjs` 新增 **`UI020`** 与 **`UI021`** | 若不通过静态审计锁死，后续新增页面仍会习惯性写 `color: var(--el-color-primary)` 或私改 `.el-message` 破坏全站统一性 | `src/components/**`、`src/views/**`、`scripts/style-audit.mjs`、`scripts/style-audit.config.mjs` |
| `DEC-007` | 沉淀 `src/styles/theme/tokens.schema.json`（W3C Design Tokens Format）、`doc/guide/color-system-guidelines.md` 与 `AGENTS.md` 第 8 节同步更新 | 让规范从隐性口头约定转为机器可校验 Schema 与团队统一手册 | `src/styles/theme/tokens.schema.json`、`doc/guide/*`、`AGENTS.md` |
| `DEC-008` | 补强 `UI001` 拦截 CSS 命名色与现代颜色函数（`oklch`/`oklab`/`lch`/`lab`/`hwb`/`color`），新增 **`UI022`（原语防泄漏）** 与 **`UI023`（幽灵 `--saber-*` 变量闭环 + 孤儿变量报告）** | 防止业务层绕开 `UI001` 直接写 `color: white` / `oklch(...)` / `var(--saber-neutral-100)` 导致暗黑失灵，或因拼写/删除变量造成运行时静默透明 | `scripts/style-audit.mjs`、`scripts/style-audit.config.mjs`、`scripts/style-audit.test.mjs` |
| `DEC-009` | 锁定 `THEME_TOKEN_FILES` 封闭文件名白名单并通过单测守护 `src/styles/theme/`；`tokens.schema.json` 与 SCSS 执行 **100% 全量双向键值比对**；明确领域 Token 作用域防懒加载竞态准则 | 防止 `src/styles/theme/` 演化为业务变量垃圾桶、杜绝 Schema 与 SCSS 双源漂移，并消除跨模块懒加载样式竞态 | `scripts/style-audit.mjs`、`scripts/color-system.test.mjs`、`doc/guide/color-system-guidelines.md` |
| `DEC-010` | 在 `src/utils/theme.ts` 预置零依赖 JS/Canvas 运行时取色桥接（`readCssColor`、`getChartPalette`、`getSemanticColors`、`onThemeApplied` / `themeVersion`），无 DOM 环境自动回退内置色 | 为未来 ECharts / Chart.js / 流程图 / Monaco 等非 CSS 渲染组件提供唯一取色通道，彻底杜绝 TS/JS 侧硬编码色盘 | `src/utils/theme.ts`、`scripts/color-system.test.mjs` |

### 2.3 改动范围

| 层级 | 改动内容 | 不涉及内容 |
| --- | --- | --- |
| 主题与全局样式 | `src/styles/theme/{primitives,semantic,element-bridge,tokens.schema.json}`、`src/styles/element-plus.scss`、`src/styles/media.scss`（按需） | 推翻 7 组预设或重写 `REQ-2026-052` OKLCH 算法核心 |
| 主题运行时引擎 | `src/utils/theme.ts`（新增 JS/Canvas 取色 API：`readCssColor`/`getChartPalette`/`getSemanticColors`/`onThemeApplied`） | `store/common.ts`、`config/website.ts`（已由 052 收口） |
| 公共组件与页面 | 清零 93 处残留 `color: var(--el-color-primary)`（含 `copy-chip`、`metric-strip`、`search-panel`、`setting.vue`、`notice-realtime`、`commerce/*`、`vpn/*`、`system/*` 等）、`row-actions`、`ledger.vue`/`asset.vue`/`my-assets.vue`、`error-page`、`qr-code` | 业务接口调用、数据模型、权限逻辑与页面布局 |
| 静态门禁与测试 | `scripts/style-audit.mjs`（`UI001` 补强 + `UI020`–`UI023` + 封闭 `THEME_TOKEN_FILES`）、`scripts/style-audit.config.mjs`、`scripts/style-audit.test.mjs`、`scripts/color-system.test.mjs`（含 100% Schema 双向比对与取色 API 单测） | `scripts/i18n-audit.mjs` 规则逻辑 |
| 文档与规范资产 | `doc/guide/color-system-guidelines.md`（新建）、`Saber/AGENTS.md`（第 8 节增补）、`REQ-2026-053` 三件套 | `go-blade` 后端仓 |

---

## 3. 总体设计

### 3.1 全链路色彩架构图

```mermaid
flowchart TB
    subgraph Foundation["语义三分流与状态底座"]
        NEU["Neutral (--el-color-info)<br/>Slate 冷灰: 64748b / 94a3b8"]
        INF["Status Info (--saber-status-info-*)<br/>Sky 信息蓝: 0284c7 / 38bdf8"]
        PRI["Primary 三角色<br/>Fill (--el-color-primary) + Text (--saber-accent-text) + OnPrimary"]
        STA["交互状态层 & 焦点环<br/>--saber-state-* · --saber-focus-ring-*"]
    end

    subgraph Bridge["Element Plus 全组件桥接层 (element-bridge.scss)"]
        OVL["弹层与反馈标准化<br/>Toast / MessageBox / Notification / Overlay / Tooltip / Alert"]
        CTL["20+ 类高频控件桥接<br/>Switch(Graphite修复) / Table / Tree / Skeleton / Empty / DatePicker"]
    end

    subgraph Consumers["全仓业务与公共组件消费者"]
        CLN["93 处残留文本清零 -> --saber-accent-text"]
        FIN["财务增减 --saber-delta-{positive,negative} & 媒体柔化"]
    end

    subgraph Governance["工程防回流与标准资产闭环"]
        AUD["style-audit: UI001(含命名色/oklch) + UI020~UI023 + 封闭目录"]
        TST["color-system.test.mjs: WCAG AA 全景 + 100% Schema 双向校验"]
        RTM["theme.ts: JS/Canvas 运行时取色桥接"]
        DOC["tokens.schema.json + color-system-guidelines.md + AGENTS.md"]
    end

    Foundation --> Bridge --> Consumers
    Foundation --> Consumers
    Foundation --> RTM
    Consumers --> AUD
    Bridge --> TST
    RTM --> TST
    Foundation --> DOC
    DOC --> TST
```

### 3.2 新增与升级核心部件职责

| 文件 / 模块 | 职责 | 输入 | 输出 |
| --- | --- | --- | --- |
| `src/styles/theme/primitives.scss` | 新增 Slate 中性信息阶梯（`--saber-slate-400..700`）及深沉语义按钮辅助色阶（`--saber-emerald-700` / `--saber-red-600`） | 无 | 原始色阶变量 |
| `src/styles/theme/semantic.scss` | 定义 `--saber-state-*` 状态层、三档 `--saber-focus-ring-*`、`--saber-delta-{positive,negative}` 与 `--saber-tooltip-*` 浮层变量 | `primitives` | 全局语义 Token |
| `src/styles/theme/element-bridge.scss` | 收口 Neutral `--el-color-info`、暗黑实心按钮、全套弹层/Toast/Tooltip/Overlay/Alert 皮肤，以及 Switch/Table/Tree/Skeleton/Empty/DatePicker 等 20+ 类控件 | `semantic` | 全站 Element Plus 组件一致视觉 |
| `src/styles/theme/tokens.schema.json` | W3C Design Tokens Format 机器可读标准清单 | Token 定义 | 设计协作与自动化校验基准 |
| `scripts/style-audit.mjs` | 补强 `UI001`、增加 `UI020`–`UI023`、锁定 `THEME_TOKEN_FILES` 封闭清单并输出孤儿变量 | Vue/SCSS/TS 源码 | 精确规则告警与退出码 |
| `src/utils/theme.ts` | 提供 `readCssColor`、`getChartPalette`、`getSemanticColors`、`onThemeApplied` 运行时取色接口 | `ThemeMode` / DOM 计算样式 | 实时有效色值与主题变更订阅 |
| `doc/guide/color-system-guidelines.md` | 官方《Saber 色彩管理规范指南》 | 全站色彩规则 | 团队与 AI 代理统一开发指南 |

---

## 4. 核心详细设计

### 4.1 语义角色正名、交互状态层与焦点环

1. **Neutral (`--el-color-info`) vs Status Info (`--saber-status-info-*`) 正名表**：

| Token / 场景 | 浅色值 | 暗黑值 | 实测 WCAG 对比度 | 适用场景 |
| :--- | :---: | :---: | :--- | :--- |
| `--el-color-info`（Neutral 中性） | `#64748b` | `#94a3b8` | 浅实心白字 `4.76:1`；暗卡片 `6.75:1` | `<el-tag type="info">`（草稿/锁定/编码/默认状态）、次要开关图标 |
| `--el-color-info-light-9` / 文本 | `#f1f5f9` / `#475569` | `14% #94a3b8 on #161b22` / `#94a3b8` | 浅柔底 `6.92:1`；暗柔底 `5.33:1` | 中性 Tag 柔底、只读占位徽标 |
| `--saber-status-info-*`（Sky 蓝） | `#0284c7` / `#0369a1` | `#38bdf8` | 浅柔底 `5.25:1`；暗柔底 `6.13:1` | `<status-tag tone="info">`、`<inline-hint tone="info">`、`<el-alert type="info">` |

2. **暗黑实心语义按钮纠偏表**：

| 按钮类型 | 暗黑背景色 | 暗黑前景色 | 暗黑悬浮 (`-light-3`) | 实测对比度 |
| :--- | :---: | :---: | :---: | :---: |
| `.el-button--danger`（实心） | `#dc2626` | `#ffffff` | `#ef4444` | **`4.83:1`**（AA 达标，警示清晰） |
| `.el-button--success`（实心） | `#047857` | `#ffffff` | `#059669` | **`5.48:1`**（AA 达标） |
| `.el-button--warning`（实心） | `#f59e0b` | `#1f2329` | `#fbbf24` | **`7.35:1`**（AA/AAA 达标） |

3. **标准交互状态层与焦点环 Token（`semantic.scss`）**：
   - 交互状态层：
     - `--saber-state-hover`：浅色 `rgba(31, 35, 41, 0.045)` / 暗黑 `rgba(255, 255, 255, 0.06)`
     - `--saber-state-active`：浅色 `rgba(31, 35, 41, 0.085)` / 暗黑 `rgba(255, 255, 255, 0.11)`
     - `--saber-state-selected`：`var(--saber-accent-soft)`
     - `--saber-state-selected-hover`：`color-mix(in srgb, var(--el-color-primary) 16%, var(--saber-surface))`
     - `--saber-state-disabled-bg`：`var(--saber-surface-subtle)`
     - `--saber-state-disabled-text`：`var(--saber-text-disabled)`
     - `--saber-state-disabled-border`：`var(--saber-border)`
   - 三档焦点环：
     - `--saber-focus-ring-primary`：`0 0 0 1px var(--el-color-primary) inset, 0 0 0 3px color-mix(in srgb, var(--el-color-primary) 18%, transparent)`
     - `--saber-focus-ring-danger`：`0 0 0 1px var(--el-color-danger) inset, 0 0 0 3px color-mix(in srgb, var(--el-color-danger) 18%, transparent)`
     - `--saber-focus-ring-inset`：`inset 0 0 0 2px var(--saber-focus-ring-color)`

### 4.2 弹窗、轻提示、通知、遮罩与悬浮层设计规范

| 组件 | 背景与边框 | 文本与语义锚点 | 阴影与圆角 |
| :--- | :--- | :--- | :--- |
| **`ElMessage`（Toast）** | `background: var(--saber-surface-overlay)`；`border: 1px solid var(--saber-overlay-border)`；左侧 `border-left: 3px solid var(--saber-status-*-dot)`（4 态统一） | 正文 `--saber-text-primary`（浅 `15.78:1` / 暗 `14.01:1`）；图标 `--saber-status-*-text`（info 显式走 Sky 蓝） | `--saber-shadow-popover`；`--saber-radius-surface` |
| **`ElMessageBox`（`confirmAction`）** | `background: var(--saber-surface-overlay)`；`border: 1px solid var(--saber-overlay-border)` | 标题 `--saber-text-primary`；内容 `--saber-text-secondary`；危险确认按钮暗黑用实红 `#dc2626` + 白字 | `--saber-shadow-overlay`；`--saber-radius-overlay` |
| **`ElNotification`（`notifyAction`）** | `background: var(--saber-surface-overlay)`；`border: 1px solid var(--saber-overlay-border)` | 标题 `--saber-text-primary`；正文 `--saber-text-secondary`；图标 `--saber-status-*-dot`/`-text` | `--saber-shadow-overlay`；`--saber-radius-overlay` |
| **`ElOverlay` & `ElLoading`** | `--el-overlay-color-lighter`：浅 `rgba(15, 23, 42, 0.42)` / 暗 `rgba(2, 6, 23, 0.68)`；渐进式 `backdrop-filter: blur(2px)`（`@media (prefers-reduced-transparency: reduce)` 自动取消模糊） | 加载图标跟随 `--el-color-primary`，加载文字 `--saber-text-secondary` | 全屏/容器覆盖 |
| **`ElTooltip`** | 浅 `#181c24` 无框（`17.07:1`）；暗 `#27303e` + `1px solid var(--saber-border-strong)`（`11.48:1`），消除白反色 | 浅 `#ffffff`；暗 `var(--saber-text-primary)` | `--saber-shadow-popover`；`--saber-radius-control` |
| **`ElPopover` / `ElPopconfirm`** | `background: var(--saber-surface-overlay)`；`border: 1px solid var(--saber-overlay-border)` | 标题 `--saber-text-primary`；正文 `--saber-text-secondary` | `--saber-shadow-popover`；`--saber-radius-overlay` |
| **`<el-alert is-light>`** | 四态补齐 `border: 1px solid var(--saber-status-*-border)` 与对应 `--saber-status-*-soft` 背景 | 标题与描述统一 `--saber-status-*-text`（`info` 显式走 Sky 蓝） | `--saber-radius-surface` |

### 4.3 高频数据与表单控件桥接矩阵

1. **`ElSwitch` 修复 Graphite 暗黑滑块隐身**：
   - `.el-switch.is-checked .el-switch__core .el-switch__action { background-color: var(--saber-text-on-primary); color: var(--el-color-primary); }`
   - `.el-switch:not(.is-checked) .el-switch__core { --el-switch-off-color: var(--saber-border-strong); }`（保证未开启态在浅/深底均具明确边线）。
2. **`ElTable`（469 处）**：
   - `--el-table-current-row-bg-color: var(--saber-state-selected)`；`--el-table-expanded-cell-bg-color: var(--saber-surface-muted)`；暗黑下强化 `--el-table-fixed-box-shadow` 投影，排序激活箭头绑定 `--saber-accent-text`。
3. **`ElTree` / `ElInput` / `ElSelect` / `ElDatePicker` / `ElUpload`**：
   - 树节点悬停用 `var(--saber-state-hover)`、当前选中节点用 `var(--saber-state-selected)` + `var(--saber-accent-text)`；
   - 日期范围区间内背景 `--el-datepicker-inrange-bg-color: var(--saber-accent-soft)`、区间端点日期文本绑定 `var(--saber-text-on-primary)`、今日文本绑定 `var(--saber-accent-text)`；
   - `ElUpload` 拖拽区底色 `--saber-surface-muted`，拖拽悬浮边框与图标用 `--el-color-primary` / `--saber-accent-text`。
4. **`ElSkeleton` / `ElEmpty` / `ElResult` / `ElProgress` / `ElBadge` / `ElTabs` / `ElCollapse`**：
   - 暗黑骨架屏 `--el-skeleton-color: var(--saber-surface-muted)`、`--el-skeleton-to-color: var(--saber-surface-subtle)`；
   - `ElProgress` 轨道背景 `var(--saber-surface-subtle)`，内部 `success`/`warning`/`exception` 条色对齐单轨原语；
   - `ElTabs` 激活文字与 `ElCollapse` 展开标题激活对齐 `--saber-accent-text`。

### 4.4 业务残留文本清零与领域别名规范

1. **清零 93 处 `color: var(--el-color-primary)` 文本/图标**：
   - 将公共组件（`copy-chip`、`metric-strip`、`search-panel`、`captcha-image`、`icon-select`、`notice-realtime`）、壳层（`setting.vue`、`top-inbox.vue`）及 `views/{commerce,asset,vpn,system}` 中 **所有文本/图标前景色** 统一替换为 `var(--saber-accent-text)`；`border-color`、`background` 等非文本属性保持 `var(--el-color-primary)`。
2. **财务增减与状态文本别名**：
   - 在 `semantic.scss` 导出 `--saber-delta-positive: var(--saber-status-success-text)` 与 `--saber-delta-negative: var(--saber-status-danger-text)`，迁移 `ledger.vue`、`asset.vue`、`my-assets.vue` 等处裸用 `--el-color-success` / `--el-color-danger`；同步将 `row-actions` 危险项文本切至 `var(--saber-status-danger-text)`。
3. **媒体与大块插画暗黑适配**：
   - `src/components/error-page/main.vue` 在 `html.dark` 下为插画应用柔化滤镜（`filter: brightness(0.88) contrast(1.04)`）；核验 `qr-code` 在暗黑表面外边框与静默白底的清晰分割。

### 4.5 静态防回流门禁（`UI001` 补强 + `UI020`–`UI023`）与规范资产

1. **审计规则升级（`scripts/style-audit.mjs`）**：
   - **`UI001` 补强（`raw-theme-color`）**：在既有 `#hex / rgb() / hsl()` 基础上扩展拦截 CSS 颜色关键词（`white`、`black`、`red`、`blue`、`green`、`gray`/`grey`、`yellow`、`orange`、`purple`、`silver`、`navy` 等 CSS 命名色——精确放行 `transparent`/`currentColor`/`inherit`/`initial`/`unset`）及现代颜色函数 `oklch()` / `oklab()` / `lch()` / `lab()` / `hwb()` / `color()`。
   - **`UI020`（`raw-accent-text-color`，`error` 级）**：在 `src/views/**`、`src/components/**`、`src/page/**` 扫描 CSS `color` 属性及模板/脚本内联 `color:` 出现 `var(--el-color-primary)`，全部阻断（需改用 `var(--saber-accent-text)` 或 `var(--saber-text-on-primary)`）；精确豁免 `border-color` / `background` / `fill`。
   - **`UI021`（`feedback-overlay-override`，`error` 级）**：在 `src/views/**`、`src/components/**`、`src/page/**` 禁止覆写 `.el-message`、`.el-message-box`、`.el-notification`、`.el-tooltip__popper` 的 `color` / `background*` / `border-color` / `box-shadow`，强制收敛至 `element-bridge.scss`。
   - **`UI022`（`primitive-token-leak`，`error` 级）**：禁止 `src/views/**`、`src/components/**`、`src/page/**` 及非 `src/styles/theme/` 样式直接引用 `--saber-neutral-*` 或原始语义色阶（`--saber-{emerald,amber,red,sky,slate,blue,violet,rose,teal,orange,indigo}-*`），彻底杜绝绕过明暗反转的原语泄漏。
   - **`UI023`（`undefined-saber-token`，`error` 级）**：全仓扫描所有 `var(--saber-*)` 引用并与定义集合（含 `src/styles/theme/*.scss`、`src/views/*/styles/*.scss`、组件局部声明及 `theme.ts` `setProperty` 注入清单）做差集校验，立即阻断任何拼写错误或已删除的幽灵变量；并在 `--report` 模式报告孤儿（零引用）Token 清单。
2. **封闭目录防膨胀与领域 Token 作用域准则**：
   - `THEME_TOKEN_FILES` 严格封闭为 `{tokens, primitives, semantic, element-bridge, settings-tokens}.scss`，单测扫描 `src/styles/theme/*.scss` 一旦发现未登记文件立即报错；
   - 领域 Token（如 `pay-tokens.scss`、`cover-tokens.scss`）约定：跨页面共享的须在入口或共用组件稳定引入，局部使用的须限定模块作用域（如 `.commerce-pay-scope`），杜绝 `:global(:root)` 懒加载竞态。
3. **全景对比度与 Schema 100% 双向门禁（`scripts/color-system.test.mjs`）**：
   - 对齐 Neutral `--el-color-info`（浅 `4.76`/`6.92`，暗 `6.75`/`5.33`）与暗黑实心按钮（实红 `4.83`、翡翠深绿 `5.48`、琥珀 `7.35`）校验；
   - 断言全仓 `src/views/**`、`src/components/**`、`src/page/**` 中文本 `color: var(--el-color-primary)` 残留为 `0`、`UI022`/`UI023` 为 `0`、`src/styles/theme/` 封闭无越界文件；
   - 新增 Toast、Tooltip、Graphite 暗黑 `ElSwitch` 滑块对比度断言；
   - 解析 `primitives.scss` / `semantic.scss` 与 `tokens.schema.json` 进行 **100% 全量键值双向一致校验**（彻底消灭双源漂移）。
4. **标准规范资产**：
   - `src/styles/theme/tokens.schema.json`：按 W3C Design Tokens Format（`$type: "color"`, `$value`, `$description`, `$extensions`）结构化记录 Primitive / Semantic / Component Token；
   - `doc/guide/color-system-guidelines.md`：《Saber 色彩管理规范指南》，覆盖分层原理、选色速查表、弹窗/提示规范、禁用写法清单、领域 Token 作用域规范与 JS/Canvas 取色指南。

### 4.6 JS / Canvas 运行时响应式取色桥接 (`src/utils/theme.ts`)

为保障未来图表（ECharts / Chart.js）、流程图、富文本/代码编辑器等无法直接解析 CSS 变量的 JS/Canvas 组件不回退到硬编码色值，在 `src/utils/theme.ts` 暴露零依赖桥接：

- `readCssColor(tokenName: string, fallback: string): string`：在浏览器环境通过 `getComputedStyle(document.documentElement).getPropertyValue(tokenName)` 读取当前实时色值；无 DOM（SSR / Node 单测）环境安全返回 `fallback`。
- `getChartPalette(theme?: ThemeMode): readonly string[]`：返回当前明/暗模式下的 8 色无障碍分类色实值数组（优先读 `--saber-chart-1..8`，兜底对应内置明/暗色值）。
- `getSemanticColors(theme?: ThemeMode): SemanticColorSnapshot`：返回 `{ primary, accentText, onPrimary, canvas, surface, border, textPrimary, textSecondary, textTertiary, success, warning, danger, info }` 实时快照。
- `onThemeApplied(listener: (version: number) => void): () => void` 与 `getThemeVersion(): number`：每次 `applyTheme()` 提交后递增 `themeVersion` 并触发订阅，供 Canvas/图表组件轻量重绘。

---

## 5. 工单拆解与波次执行计划 (`FE-01` ~ `FE-07`)

### 5.1 工单总览表

| 工单号 | 波次 | 标题 | 前置依赖 | 预计范围与核心交付 |
| :--- | :---: | :--- | :---: | :--- |
| `FE-01` | Wave 1 | 语义角色正名、交互状态层/焦点环 Token 与 JS/Canvas 取色桥接 | 无 | 恢复 Neutral `--el-color-info`、修正暗黑实心语义按钮、新增 `--saber-state-*` / `--saber-focus-ring-*` / `--saber-delta-*` 与 `theme.ts` 运行时取色 API |
| `FE-02` | Wave 1 | 弹窗、确认框、Toast、通知、遮罩、Tooltip 与 Alert 全链路标准化 | `FE-01` | 改造 `ElMessage` / `ElMessageBox` / `ElNotification` / `ElOverlay` / `ElLoading` / `ElTooltip` / `ElPopover` / `ElAlert` 样式与 `prefers-reduced-transparency` |
| `FE-03` | Wave 2 | 20+ 类高频控件深度桥接与 Graphite 暗黑 `ElSwitch` 修复 | `FE-01` | 修复 `ElSwitch` 选中滑块反色，全量桥接 `ElTable`、`ElTree`、`ElDatePicker`、`ElSkeleton`、`ElEmpty`、`ElResult`、`ElProgress`、`ElUpload` 等 |
| `FE-04` | Wave 2 | 全仓 93 处残留主色/语义文本清零与媒体暗黑适配 | `FE-01` | 清零全仓 `color: var(--el-color-primary)` 迁至 `--saber-accent-text`，财务正负色收口及 `error-page`/`qr-code` 暗黑柔化 |
| `FE-05` | Wave 3 | `style-audit`（`UI001` 补强 + `UI020`–`UI023`）与全景对比度/Schema 双向门禁 | `FE-01~FE-04` | 升级 `style-audit.mjs` / `config` / `style-audit.test.mjs`，扩展 `color-system.test.mjs`（含封闭目录守护、100% Schema 双向比对与取色 API 单测） |
| `FE-06` | Wave 3 | W3C Design Tokens Schema、《色彩管理规范指南》与 `AGENTS.md` 同步 | `FE-01~FE-04` | 新增 `tokens.schema.json`、`doc/guide/color-system-guidelines.md`，同步 `Saber/AGENTS.md` 第 8 节 |
| `FE-07` | Wave 3 | 全套工程门禁、全场景多视口验收与文档闭环 | `FE-05, FE-06` | 运行 `pnpm run check && pnpm run build`，回填 `TC-001`~`TC-012` 自动化实测证据并同步更新需求/设计/测试文档与索引 |

> **实际落地对齐注记**：
> 1. 样式层除规划 Token 外同步补齐 `--saber-overlay-backdrop`、`--saber-neutral-info-{soft,border,text}` 与 `--saber-tooltip-{bg,border,text}`，并将原位于 `common.scss` 的 `@media (prefers-contrast: more)` 语义覆写统一迁入 `semantic.scss`（同步补齐 `@media print`），确保 `common.scss` 零原语泄漏。
> 2. 业务残留清零（`FE-04`）实际覆盖 **57 个文件**（商城域 32 文件完成 35 处主色文本、10 处 `--saber-delta-*`、44 处裸语义文本及 4 处历史幽灵变量 `--saber-pay-selected-{bg,shadow}` 修复；公共组件/壳层/非商城页 25 文件完成 23 处主色文本含回退与 `--saber-auth-accent`、3 处组件变量回退、1 处实心反色、14 处裸语义文本、3 处徽标/点位对齐及 `error-page`/`qr-code` 暗黑适配），全仓 `UI020`–`UI023` 均归 `0`。
> 3. `tokens.schema.json` 按 W3C DTCG 落地 `primitive` / `semantic` / `component` 共 **293 个叶子**（`primitives.scss` 55/55、`semantic.scss` `:root` 209/209 + `html.dark` 87/87 + `html[data-sidebar-tone='dark']` 10/10、`element-bridge.scss` 29/29），经 `color-system.test.mjs` 100% 双向及 6 组负向单测验证通过。

---

### 5.2 各工单执行卡片

#### 工单 `FE-01`（Wave 1）：语义角色正名、交互状态层/焦点环 Token 与 JS/Canvas 取色桥接
- **目标**：彻底厘清 Neutral（中性灰）、Info（Sky 蓝）与 Primary（品牌主色）边界，恢复暗黑高危实红按钮语义，建立标准交互状态层与三档焦点环，并在 `theme.ts` 预置 JS/Canvas 运行时取色接口。
- **涉及文件**：
  - 修改：`src/styles/theme/primitives.scss`、`src/styles/theme/semantic.scss`、`src/styles/theme/element-bridge.scss`、`src/utils/theme.ts`
- **关键改动说明**：
  1. 在 `primitives.scss` 增补 `--saber-slate-400/500/600/700` 中性原语；
  2. 在 `semantic.scss` 新增 `--saber-state-*`、`--saber-focus-ring-{primary,danger,inset}`、`--saber-delta-{positive,negative}` 与 `--saber-tooltip-*`；
  3. 在 `element-bridge.scss` 将 `--el-color-info*` 恢复为 Slate 中性灰阶（浅 `#64748b` / 暗 `#94a3b8`），同时显式保留 `.el-alert--info` 对接 `--saber-status-info-*`；
  4. 修正暗黑实心 `.el-button--danger`（`#dc2626` + `#ffffff`）、`.el-button--success`（`#047857` + `#ffffff`）、`.el-button--warning`（`#f59e0b` + `#1f2329`）；
  5. 在 `src/utils/theme.ts` 导出 `readCssColor`、`getChartPalette`、`getSemanticColors`、`onThemeApplied` 与 `getThemeVersion`（含无 DOM 兜底）。
- **验证命令与 DoD**：
  - `pnpm run type-check && pnpm run style-audit && pnpm run build` 通过；
  - `<el-tag type="info">` 呈冷灰中性、暗黑危险按钮呈高对比实红白字、`theme.ts` 取色 API 在有/无 DOM 下均可用。

#### 工单 `FE-02`（Wave 1）：弹窗、确认框、Toast、通知、遮罩、Tooltip 与 Alert 全链路标准化
- **目标**：全面统一全站 7 类弹层、提示与遮罩组件的明暗色彩、边框、圆角、阴影与 AA 可读性。
- **前置依赖**：`FE-01`
- **涉及文件**：
  - 修改：`src/styles/theme/element-bridge.scss`、`src/styles/element-plus.scss`、`src/utils/feedback.ts`（核验内联风格变量协调）、`src/styles/common.scss`（降级与聚焦配合）
- **关键改动说明**：
  1. 重构 `.el-message` 现代卡片式皮肤（`--saber-surface-overlay` 底、`3px` 语义锚线、`--saber-text-primary` 正文、四态图标色）；
  2. 统一 `.el-message-box` 与 `.el-notification` 至 `AppDialog` 弹层表面、边框与阴影；
  3. 桥接 `--el-overlay-color-lighter` 模态遮罩并渐进启用 `backdrop-filter: blur(2px)`（尊重 `prefers-reduced-transparency`）；
  4. 覆写 `ElTooltip`（消除暗黑白反色，采用 `#27303e` + `#374151` 边框）、`ElPopover`、`ElPopconfirm`；
  5. 为 `.el-alert.is-light` 四态补全 `1px solid var(--saber-status-*-border)`。
- **验证命令与 DoD**：
  - `pnpm run style-audit && pnpm run build` 通过；
  - Toast 正文对比度 ≥ `12:1`，暗黑 Tooltip 无白反色。

#### 工单 `FE-03`（Wave 2）：20+ 类高频控件深度桥接与 Graphite 暗黑 `ElSwitch` 修复
- **目标**：修复 Graphite 暗黑模式 `ElSwitch` 滑块隐身问题，补全表格、树、日期选择器、骨架屏、空状态、结果页等 20+ 类控件的明暗变量。
- **前置依赖**：`FE-01`
- **涉及文件**：
  - 修改：`src/styles/theme/element-bridge.scss`、`src/styles/element-plus.scss`
- **关键改动说明**：
  1. 为 `.el-switch.is-checked .el-switch__core .el-switch__action` 绑定 `var(--saber-text-on-primary)`，修补 Graphite 暗黑不可见缺陷；
  2. 补齐 `ElTable`（选中行、展开行、固定列投影、排序箭头）、`ElTree`（悬浮/当前节点）、`ElDatePicker`（区间选区与今日高亮）、`ElUpload`、`ElSkeleton`、`ElEmpty`、`ElResult`、`ElProgress`、`ElBadge`、`ElTabs`、`ElCollapse`。
- **验证命令与 DoD**：
  - `pnpm run style-audit && pnpm run build` 通过；
  - Graphite 暗黑 `ElSwitch` 滑块与轨道对比度 ≥ `14:1`。

#### 工单 `FE-04`（Wave 2）：全仓 93 处残留主色/语义文本清零与媒体暗黑适配
- **目标**：清零业务页面与公共组件中直接把 `var(--el-color-primary)` 当文本色的 93 处残留，统一财务正负色与错误页/二维码暗黑呈现。
- **前置依赖**：`FE-01`
- **涉及文件**：
  - 修改：公共组件（`copy-chip`、`metric-strip`、`search-panel`、`captcha-image`、`icon-select`、`notice-realtime`、`row-actions`、`error-page`）、壳层（`setting.vue`、`top-inbox.vue`）、业务页（`views/commerce/**`、`views/asset/**`、`views/vpn/**`、`views/system/**` 等涉及 93 处文本的文件）
- **关键改动说明**：
  1. 全仓排查并将所有文本/图标 `color: var(--el-color-primary)` 替换为 `var(--saber-accent-text)`（保留 `border-color`/`background`）；
  2. 将 `ledger.vue`、`asset.vue`、`my-assets.vue` 等财务增减与 `row-actions` 危险文本统一至 `--saber-delta-{positive,negative}` 与 `--saber-status-*-text`；
  3. 为 `error-page` 插画增加暗黑适度降亮柔化并核验 `qr-code` 暗黑框线边界。
- **验证命令与 DoD**：
  - `src/views/**`、`src/components/**`、`src/page/**` 中 `color: var(--el-color-primary)` 扫描计数归 `0`；
  - `pnpm run type-check && pnpm run style-audit` 通过。

#### 工单 `FE-05`（Wave 3）：`style-audit`（`UI001` 补强 + `UI020`–`UI023`）与全景对比度/Schema 双向门禁
- **目标**：封死命名色、原语泄漏、幽灵变量与目录膨胀等长期腐化路径，并将全组件可访问性与 Schema 100% 同步写入自动化门禁。
- **前置依赖**：`FE-01`、`FE-02`、`FE-03`、`FE-04`
- **涉及文件**：
  - 修改：`scripts/style-audit.mjs`、`scripts/style-audit.config.mjs`、`scripts/style-audit.test.mjs`、`scripts/color-system.test.mjs`
- **关键改动说明**：
  1. `style-audit.mjs` 补强 `UI001`（命名色与 `oklch`/`oklab`/`lch`/`lab`/`hwb`/`color`）、新增 `UI020`（`raw-accent-text-color`）、`UI021`（`feedback-overlay-override`）、`UI022`（`primitive-token-leak`）、`UI023`（`undefined-saber-token` + `--report` 孤儿 Token 提示），并在 `style-audit.test.mjs` 补充拦截与放行单测；
  2. 同步更新 `color-system.test.mjs` 中对 Neutral `--el-color-info` 与暗黑实心按钮的新断言，新增 Toast、Tooltip、Graphite `ElSwitch` 滑块、全仓 `0` 残留扫描、`src/styles/theme/` 封闭目录断言、`tokens.schema.json` **100% 全量双向一致比对**及 `theme.ts` JS/Canvas 取色单测。
- **验证命令与 DoD**：
  - `node --test scripts/style-audit.test.mjs scripts/color-system.test.mjs` 全部通过；
  - `pnpm run style-audit` exit `0`（0 新增违规、0 陈旧基线/例外）。

#### 工单 `FE-06`（Wave 3）：W3C Design Tokens Schema、《色彩管理规范指南》与 `AGENTS.md` 同步
- **目标**：沉淀完整、标准的团队色彩管理文档与机器可读资产。
- **前置依赖**：`FE-01`~`FE-04`
- **涉及文件**：
  - 新增：`src/styles/theme/tokens.schema.json`、`doc/guide/color-system-guidelines.md`
  - 修改：`d:\workspace\project\Saber\AGENTS.md`（第 8 节增补色彩角色、Neutral vs Info、`UI020`–`UI023` 与 JS/Canvas 取色约定）
- **关键改动说明**：
  1. 按 W3C Design Tokens Format 编写 `tokens.schema.json`（与 `primitives.scss` / `semantic.scss` 100% 全量对齐）；
  2. 编写《Saber 色彩管理规范指南》（角色分工、速查表、弹层规范、禁用写法、领域 Token 防懒加载竞态准则、JS/Canvas 取色指南与扩展流程）；
  3. 更新 `AGENTS.md` 第 8 节同步约束后续 AI 代理与开发人员。
- **验证命令与 DoD**：
  - `tokens.schema.json` 100% 双向校验通过；规范文件链接无断链。

#### 工单 `FE-07`（Wave 3）：全套工程门禁、全场景多视口验收与文档闭环
- **目标**：完成全仓自动化检查与 `TC-001`~`TC-012` 验收并回填文档状态。
- **前置依赖**：`FE-05`、`FE-06`
- **涉及文件**：
  - 修改：`doc/requirements/REQ-2026-053-color-governance-and-component-standardization.md`、`doc/design/DESIGN-REQ-2026-053-color-governance-and-component-standardization.md`、`doc/test/TEST-REQ-2026-053-color-governance-and-component-standardization.md`、`doc/requirements-index.md`
- **关键改动说明**：
  1. 运行 `pnpm run check && pnpm run build`；
  2. 执行 `TC-001`~`TC-012` 并记录验证证据；
  3. 同步更新索引及三份文档版本与状态。
- **验证命令与 DoD**：
  - `pnpm run check && pnpm run build` exit `0`，无跳过用例。

---

## 6. 风险、安全与回滚

### 6.1 风险与开放问题

| 编号 | 类型 | 内容 | 负责人 | 缓解措施 |
| --- | --- | --- | --- | --- |
| `ITEM-001` | 风险 | 批量清理 `color: var(--el-color-primary)` 时若包含与 `border-color` 同块的背景/描边声明，批量替换易出错 | 前端负责人 | **已闭环**：`FE-04` 跨 57 个文件逐处区分并仅替换文本/图标 `color`，完整保留非文本 `border-color`/`background` 声明，`UI020` 全仓归 `0` |
| `ITEM-002` | 风险 | 将 `--el-color-info` 恢复为 Slate 灰后，部分原本借用 `el-alert type="info"` 或 `el-tag type="info"` 表达“蓝色系统提示”的界面需核对 | 前端负责人 | **已闭环**：`element-bridge.scss` 已将 `.el-tag--info`/`.el-button--info` 对齐 `--saber-neutral-info-*`（Slate 灰），同时 `.el-alert--info` 与 `.el-message--info` 显式消费 `--saber-status-info-*`（Sky 蓝），均经单测核验 |
| `ITEM-003` | 风险 | 与 `REQ-2026-052` 既有 `color-system.test.mjs` 存在旧语义断言冲突 | 测试负责人 | **已闭环**：`FE-05` 已同步升级 `color-system.test.mjs` 对 Neutral Slate 与暗黑实心按钮断言，联合测试 `22 / 22` 与全套单测 `299 / 299` 全部通过 |

### 6.2 发布与回滚策略

- **发布**：无后端与数据库变更，随前端静态构建发布。
- **回滚**：每波次与工单均严格隔离于样式、工具与静态审计文件，任意波次异常均可按 Git Revert 独立回滚而不影响 `REQ-2026-052` 已落地底座。

---

## 7. 变更记录

| 日期 | 版本 | 变更内容 | 原因 | 影响 | 修改人 |
| --- | --- | --- | --- | --- | --- |
| `2026-12-07` | `0.1` | 初稿：冻结语义三分流、弹层/Toast/Tooltip 标准化、Graphite Switch 修复、93 处文本清零、`UI020`/`UI021` 门禁及 `FE-01`~`FE-07` 工单 | 规划 `REQ-2026-053` 完整色彩治理体系（Wave 0） | `Saber` 前端与规范资产 | Antigravity |
| `2026-12-07` | `0.2` | 修订：纳入 5 项长期防腐化加固（`DEC-008`~`DEC-010`、`4.5` 节、`4.6` 节，同步扩展 `FE-01`/`FE-05`/`FE-06`/`FE-07`）：`UI001`（命名色/`oklch`）补强、`UI022` 原语防泄漏、`UI023` 幽灵变量闭环、`THEME_TOKEN_FILES` 封闭目录守护、W3C Schema 100% 全量双向比对及 `theme.ts` JS/Canvas 取色桥接 | 封死长期多人/多 AI 协作腐化逃生口 | `Saber` 前端、门禁与规范资产 | Antigravity |
| `2026-12-07` | `1.0` | 实现闭环：回填 `FE-01`~`FE-07` 实际落地细节（`--saber-overlay-backdrop`/`--saber-neutral-info-*`/`--saber-tooltip-*`、57 文件残留文本与 4 处幽灵变量清零、293 叶子 W3C Schema 100% 双向验证、`ITEM-001`~`ITEM-003` 已闭环），状态更新为已实现待真机目视确认 | Wave 1–3 实现与自动化门禁全绿收口 | `Saber` 前端、门禁与规范资产 | Antigravity |
