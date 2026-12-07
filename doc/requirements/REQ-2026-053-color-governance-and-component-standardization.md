# 全组件色彩体系统一、弹层反馈标准化与色彩管理治理闭环需求文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 需求名称 | 全组件色彩体系统一、弹层反馈标准化与色彩管理治理闭环 |
| 需求编号 | `REQ-2026-053` |
| 文档版本 | `1.0` |
| 所属模块 | Saber 语义角色与状态层（`styles/theme`）、运行时取色桥接（`utils/theme`）、弹窗/提示/浮层体系（`element-bridge`/`feedback`）、高频表单数据控件、业务残留文本清零、静态门禁（`UI020`–`UI023`）与色彩规范资产 |
| 目标版本/迭代 | Saber 5.x / 色彩体系二期（承接 [REQ-2026-052](REQ-2026-052-color-system-upgrade.md)，Wave 1–3：`FE-01`~`FE-07` 已实现，自动化门禁通过，待真机目视确认） |
| 文档状态 | 已实现（自动化门禁通过，待真机目视确认） |
| 产品负责人 | Antigravity |
| 技术负责人 | Antigravity |
| 创建日期 | `2026-12-07` |
| 最后更新日期 | `2026-12-07` |
| 关联事项 | 关联前置：[REQ-2026-052](REQ-2026-052-color-system-upgrade.md) · 数据库设计：不涉及 · [详细设计](../design/DESIGN-REQ-2026-053-color-governance-and-component-standardization.md) · [测试文档](../test/TEST-REQ-2026-053-color-governance-and-component-standardization.md) · [色彩管理规范指南](../guide/color-system-guidelines.md) |

---

## 2. 摘要与目标

### 2.1 摘要

[REQ-2026-052](REQ-2026-052-color-system-upgrade.md) 已完成 Saber 色彩底层架构重构（三层 Token、OKLCH 引擎、7 组双端预设与首屏零 FOUC），但在全仓深度组件扫描后暴露出六大待收口问题：第一，将 `--el-color-info` 改为 Sky 蓝导致全站 33+ 处中性 `<el-tag type="info">`（待开通、草稿、锁定、编码）全部变蓝且与品牌蓝撞色，且暗黑实心危险按钮变为粉红 `#f87171` 配黑字，弱化了破坏性操作的直觉警示；第二，弹窗、轻提示与悬浮浮层未作专项视觉设计——`ElMessage` 浅色对比度实测仅 warning `2.86:1` / success `3.35:1` / error `4.13:1`（全未达 WCAG AA），`ElMessageBox` 与 `AppDialog` 皮肤割裂，`ElTooltip`（120 处）暗黑下呈现刺眼亮白反转 `#e5eaf3`，`ElOverlay` 模态遮罩未桥接，`<el-alert is-light>` 缺乏语义细边框；第三，全站 20+ 类高频数据与表单控件存在盲区，其中 Graphite 暗黑主色 `#f4f4f5` 配 `ElSwitch` 默认白滑块导致滑块“隐身”，`ElSkeleton`（25 处）、`ElEmpty`（53 处）、`ElResult`（80 处）、`ElTable`（469 处选中行与固定列投影）、`ElDatePicker`（区间选区）与 `ElTree`（17 处）未完成完整状态色桥接；第四，缺少标准化的交互状态层（Hover / Active / Selected / Disabled）与三档焦点环 Token；第五，全仓仍遗留 **93 处 `color: var(--el-color-primary)`** 及多处裸 `var(--el-color-danger|success|warning)` 文本绕过 `--saber-accent-text` / `--saber-status-*-text` 保护；第六，缺少阻止低对比文本与私改弹层样式回流的静态门禁（`UI020` / `UI021`）及面向协作的标准色彩规范资产。

本次 `REQ-2026-053` 作为色彩体系二期工程，在保留 `REQ-2026-052` 底座的基础上完成全组件色彩收口、弹层与反馈标准化、静态门禁升级与设计规范资产沉淀，彻底形成一套标准、完整、可持续防回流的企业级色彩管理体系。

### 2.2 需求目标

1. **语义角色正名与交互层标准化**：分离中性（Neutral）与信息蓝（Sky Info），恢复暗黑高危实红按钮警示语义，建立标准交互状态层（Hover/Active/Selected/Disabled）与三档焦点环 Token。
2. **弹窗与反馈浮层全面统一**：`ElMessage` 升级为现代高对比卡片样式，`ElMessageBox` / `ElNotification` / `ElOverlay` / `ElTooltip` / `ElPopover` / `ElPopconfirm` / `<el-alert is-light>` 对齐 `AppDialog` 浮层语言并消除暗黑亮白反转。
3. **高频组件全量桥接与极端主色兜底**：根治 Graphite 暗黑 `ElSwitch` 滑块隐身缺陷，完成 `ElTable`、`ElTree`、`ElSkeleton`、`ElEmpty`、`ElResult`、`ElDatePicker`、`ElUpload`、`ElProgress`、`ElBadge` 等 20+ 类控件的明暗一致覆盖。
4. **全仓残留文本清零与长期防腐化治理闭环**：清理全仓 93 处残留 `color: var(--el-color-primary)` 及裸语义文本，抽象财务正负变化色；补强 `UI001`（命名色/`oklch`）并落地 `UI020`–`UI023` 防回流门禁（含原语防泄漏、幽灵 `--saber-*` 变量闭环、`src/styles/theme/` 封闭目录校验）、W3C Schema 100% 双向同步及 JS/Canvas 运行时取色桥接。

| 指标 | 当前值（`REQ-2026-052` 后） | 目标值 | 统计口径 |
| --- | ---: | ---: | --- |
| `ElMessage`（Toast）四态正文对比度 | `2.86`–`4.13:1`（浅色未达 AA） | **≥ `12:1`**（浅 `15.78:1` / 暗 `14.01:1`） | 浮层正文对卡片表面 WCAG 2.1 |
| 暗黑实心危险/成功/警告按钮对比度 | 粉红 `#f87171` 警示弱化 | **`4.83:1` / `5.48:1` / `7.35:1`** | 实红 `#dc2626` + 白字、翡翠深绿 + 白字、琥珀 + 深墨字 |
| `ElTooltip`（120 处）明/暗对比度 | 暗黑刺眼亮白反转 | **浅 `17.07:1` / 暗 `11.48:1`** | 暗黑冷灰浮层 `#27303e` + `#374151` 边框 |
| Graphite 暗黑 `ElSwitch` 滑块对比度 | `~1.0:1`（白轨白点隐身） | **`14.36:1`** | 滑块前景绑定 `--saber-text-on-primary` |
| Neutral `--el-color-info` 对比度 | 与 Sky 蓝混用撞色 | **浅填充 `4.76` / 柔底 `6.92`；暗 `6.75` / `5.33`** | 冷灰 Slate 与 Sky Info 三分清 |
| 全仓 `color: var(--el-color-primary)` 残留 | **93 处** | **`0` 处** | `style-audit` 新增 `UI020` 永久防回流 |
| 原语变量泄漏（`UI022`） | 未受静态约束 | **`0` 处** | 业务与公共组件禁止直引 `--saber-neutral-*` / 原始色阶 |
| 幽灵 `--saber-*` 变量引用（`UI023`） | 未校验 | **`0` 处** | 全仓 `var(--saber-*)` 必须命中已定义清单 |
| `tokens.schema.json` 与 SCSS 同步率 | — | **`100%` 全量双向一致** | `color-system.test.mjs` 解析比对 |
| `src/styles/theme/` 未登记主题文件数 | 未锁定目录 | **`0` 个** | `THEME_TOKEN_FILES` 封闭清单守护 |
| 新增 npm 运行时/构建依赖 | — | **`0`** | `package.json` 与锁文件零改动 |

### 2.3 非目标（范围外）

- **不推翻 `REQ-2026-052` 已落地的三层架构、OKLCH 引擎与 7 组预设色盘**，本需求在其之上进行增量纠偏、纵深收口与全组件扩展。
- **不新增后端存储、接口契约或数据库变更**，继续保持纯前端主题管理。
- **不引入 Stylelint、Storybook、Tailwind 等新增构建/运行依赖**，静态门禁继续复用现有 Node + `@vue/compiler-sfc` 工具链。
- **不更改任何业务页面业务逻辑、表单校验规则、API 参数或权限码**。

---

## 3. 用户故事与范围

### 3.1 用户故事

| 故事编号 | 优先级 | 用户故事 | 典型场景 | 依赖 |
| --- | --- | --- | --- | --- |
| `US-001` | Must | 作为日常后台操作员，我希望「待开通/草稿/只读/编号」等中性标签显示克制的冷灰色，而不是全页都是刺眼的蓝色信息标签；在暗黑模式下删除确认按钮依然是稳重的警示实红，而不是软弱的粉红色。 | 查看商品库存/支付配置列表，或在暗黑模式下点击批量删除触发高危二次确认 | 无 |
| `US-002` | Must | 作为依赖操作反馈的业务用户，我希望顶部轻提示（Toast）、右上角通知（`notifyAction`）、确认框（`confirmAction`）、气泡（Tooltip）和警示条（`<el-alert>`）在浅色与暗黑模式下文字锐利、边界精致，暗黑下不再弹出刺眼的纯白气泡。 | 表单提交成功/失败弹出 Toast、鼠标悬停表格省略字段弹出 Tooltip、或触发表单并发冲突提示 | `US-001` |
| `US-003` | Must | 作为使用 Graphite 极简黑白主题或暗黑模式的用户，我希望表单开关（`ElSwitch`）、表格选中行、日历区间、骨架屏、空状态、结果页和树控件全部清晰可读，不会出现开关圆点“隐身”或表格边界糊成一团。 | 暗黑 Graphite 下切换运行开关、勾选批量数据、使用日期范围筛选或等待骨架屏加载 | `US-001` |
| `US-004` | Must | 作为阅读积分明细、对账差异和错误引导页的用户，我希望所有主色文字、链接和金额正负增减都在任何主题预设下保持 AA 高对比度，不再存在绕过文本槽位的低对比硬编码。 | 查看账户积分流水正负金额、复制短码悬停态、打开 403/404/500 错误页或扫码二维码 | `US-001` |
| `US-005` | Must | 作为维护 Saber 的前端工程师或 AI 代理，我希望样式审计能自动阻止新代码写回 `color: var(--el-color-primary)` 或私改弹层颜色，并在单测中覆盖全组件对比度。 | 提交新业务页面或修改公共组件运行 `pnpm run check` | `US-002`, `US-003`, `US-004` |
| `US-006` | Should | 作为团队视觉设计师或新接入开发者，我希望仓内有一份结构化的 W3C Design Tokens 清单与《色彩管理规范指南》，明确每个 Token 的用途边界与禁用写法。 | 查阅规范手册或对照 `tokens.schema.json` 开发新模块 | `US-001`~`US-005` |

### 3.2 范围内

- **语义与状态底座（`src/styles/theme/`）**：
  - `primitives.scss` / `semantic.scss` / `element-bridge.scss`：恢复 Neutral `--el-color-info`（Slate 冷灰）、修正暗黑实心语义按钮、新增交互状态层 `--saber-state-*`、三档焦点环 `--saber-focus-ring-*`、财务增减色 `--saber-delta-{positive,negative}` 与媒体适配变量；
  - 新增 `src/styles/theme/tokens.schema.json`（W3C Design Tokens 格式规范清单）。
- **弹窗、提示与浮层标准化（`src/styles/theme/element-bridge.scss`、`src/utils/feedback.ts`）**：
  - 统一 `ElMessage`（Toast）、`ElMessageBox`、`ElNotification`、`ElOverlay`/`ElLoading` 遮罩、`ElTooltip`、`ElPopover`/`ElPopconfirm` 与 `<el-alert is-light>` 样式及 `prefers-reduced-transparency` 降级。
- **20+ 类高频控件深层桥接（`src/styles/theme/element-bridge.scss`、`src/styles/element-plus.scss`）**：
  - `ElSwitch`（修复 Graphite 暗黑滑块）、`ElTable`、`ElTree`、`ElInput`/`ElSelect`/`ElDatePicker`/`ElUpload`、`ElSkeleton`/`ElEmpty`/`ElResult`/`ElProgress`/`ElBadge`/`ElTabs`/`ElCollapse`/`ElBreadcrumb`。
- **全仓 93 处残留文本清零与业务适配（`src/components/**`、`src/views/**`、`src/page/**`）**：
  - 将误用 `color: var(--el-color-primary)` 的 93 处文本/图标全部迁移至 `var(--saber-accent-text)`；
  - 将 `ledger.vue`、`asset.vue`、`my-assets.vue` 等处裸 `--el-color-success/danger` 增减数值收口至 `--saber-delta-*` / `--saber-status-*-text`；
  - 优化 `error-page` 暗黑插图柔和度与 `qr-code` 暗黑框线融和度。
- **静态门禁、自动化测试与规范文档（`scripts/style-audit.mjs`、`scripts/color-system.test.mjs`、`src/utils/theme.ts`、`doc/guide/color-system-guidelines.md`、`Saber/AGENTS.md`）**：
  - `UI001` 扩展（命名色/`oklch`）与新增 `UI020`–`UI023`、封闭 `src/styles/theme/` 目录守护；
  - `tokens.schema.json` 100% 全量双向校验与 `theme.ts` JS/Canvas 运行时取色桥接。

### 3.3 范围外

- 业务字段增删、接口契约调整、动态自定义主题色在线编辑器。
- 修改 `go-blade` 后端服务或数据库迁移。

---

## 4. 业务与系统治理流程

### 4.1 流程说明

- 前置条件：`REQ-2026-052` 三层 Token 与 OKLCH 引擎已就绪。
- 触发入口：全局 CSS 桥接加载、业务组件渲染状态变化、或开发者运行工程门禁。
- 最终结果：任意交互、反馈、浮层与业务数据状态在明/暗与 7 组预设下统一由标准语义 Token 驱动，并由静态规则与单测持续守卫。

1. **Neutral vs Info vs Primary 三分流**：中性标签/次要标记走 `--el-color-info`（冷灰 Slate）；信息提醒/提示气泡/通知走 `--saber-status-info-*`（Sky 蓝）；品牌操作与导航选中走 `--el-color-primary`（Fill）+ `--saber-accent-text`（Text）+ `--saber-text-on-primary`（On-Primary）。
2. **反馈与弹层统一管线**：`ElMessage`、`ElMessageBox`、`ElNotification`、`ElTooltip`、`ElPopover` 统一消费 `--saber-surface-overlay`、`--saber-overlay-border`、`--saber-shadow-popover`/`--saber-shadow-overlay` 与 `--saber-status-*-dot`/`-text`；模态遮罩统一绑定 `--el-overlay-color-lighter` 并按 `prefers-reduced-transparency` 自动降级模糊。
3. **持续治理闭环**：开发编写代码 → `style-audit` 检查 `UI001`（硬编码色值）、`UI020`（文本禁止裸用 `--el-color-primary`）、`UI021`（禁止私改弹层底色） → `color-system.test.mjs` 校验全预设 × 全控件对比度与 W3C `tokens.schema.json` 一致性。

### 4.2 治理架构流程图

```mermaid
flowchart TD
    A(["开始: REQ-2026-052 底座就绪"]) --> B["语义角色三分流: Neutral(Slate) / Status-Info(Sky) / Primary(Fill+Text)"]
    B --> C["补齐交互状态层 --saber-state-* 与三档焦点环"]
    C --> D["重构弹层与反馈皮肤: Toast / MessageBox / Notification / Overlay / Tooltip / Alert"]
    C --> E["深层桥接 20+ 类高频控件与 Graphite Switch 滑块"]
    C --> F["清零全仓 93 处残留主色文本与财务正负色收口"]
    D & E & F --> G["升级工程护城河: UI020 + UI021 + 全景对比度单测"]
    G --> H["沉淀 tokens.schema.json 与《色彩管理规范指南》"]
    H --> I{"pnpm run check 全绿?"}
    I -- "否" --> J["按违规文件与行号回溯整改"]
    J --> G
    I -- "是" --> Z(["完成: 标准化色彩管理体系闭环"])
```

### 4.3 异常与替代流程

| 编号 | 触发条件 | 系统行为 | 用户提示 | 数据是否改变 |
| --- | --- | --- | --- | :---: |
| `EX-001` | 用户系统开启 `prefers-reduced-transparency: reduce` 或浏览器不支持 `backdrop-filter` | 自动关闭模态遮罩背景模糊并回退纯不透明/半透明冷灰遮罩 | 画面稳定清晰，无渲染闪烁或性能卡顿 | 否 |
| `EX-002` | 选择极端主色（如 Graphite 浅色 `#18181b` 或暗黑 `#f4f4f5`） | `ElSwitch` 激活滑块、`ElButton`、`ElPagination`、`ElCheckbox` 统一消费 `--saber-text-on-primary` 实现双向反色 | 控件内外元素对比度始终 ≥ `14:1` | 否 |
| `EX-003` | 用户在页面中显式开启打印预览（`@media print`） | 保留基本高对比黑白文本与细边框，去除背景彩色柔底与阴影开销 | 打印文档清晰省墨 | 否 |
| `EX-004` | 个别第三方富文本或图标容器确需使用 `--el-color-primary` 渲染背景/边框而非文字 | `UI020` 仅拦截文本前景色（`color`）误用，保留 `border-color`、`background` 等合法用法；特殊情况可走 `style-audit.config.mjs` 登记例外 | 精准拦截误用而不误伤边框/渐变 | 否 |
| `EX-005` | 历史已有旧代码将中性标签写成 `<status-tag type="info">` | `status-tag` 继续保持 Sky 信息蓝（显式语义信息）；后续引导新建中性标签使用 `tone="neutral"` 或 `<el-tag type="info">` | 保持兼容，不破坏现有信息态提示 | 否 |
| `EX-006` | SSR / 无 DOM 测试环境下调用 `readCssColor`、`getChartPalette` 或 `getSemanticColors` | 自动检测环境并安全回退内置明/暗基准色值，不抛出 `document is not defined` 异常 | 非浏览器测试环境下稳定可用 | 否 |

---

## 5. 功能需求与验收标准

### 5.1 `REQ-001` 语义角色正名与交互状态层标准化

- 关联用户故事：`US-001`
- 优先级：Must
- 处理规则：
  1. 将 `--el-color-info` 恢复为冷中性灰 Slate（浅色 `#64748b` / 柔底 `#f1f5f9` / 文本 `#475569`；暗黑 `#94a3b8` / 文本 `#94a3b8`），与 `--saber-status-info-*`（Sky 信息蓝）明确分离。
  2. 修正暗黑实心语义按钮前景色：`.el-button--danger` 采用稳重实红 `#dc2626` + 纯白字 `#ffffff`（对比度 `4.83:1`）；`.el-button--success` 采用翡翠深绿 `#047857` + 纯白字（`5.48:1`）；`.el-button--warning` 采用琥珀 `#f59e0b` + 深墨字 `#1f2329`（`7.35:1`）。
  3. 在 `semantic.scss` 中标准化交互状态层（`--saber-state-hover`、`--saber-state-active`、`--saber-state-selected`、`--saber-state-selected-hover`、`--saber-state-disabled-bg`、`--saber-state-disabled-text`、`--saber-state-disabled-border`）及三档焦点环（`--saber-focus-ring-primary`、`--saber-focus-ring-danger`、`--saber-focus-ring-inset`）。
- 验收标准：
  - `AC-001`：Given 渲染 `<el-tag type="info">`（浅色或暗黑），When 观察其背景与文字颜色，Then 呈现中性冷灰 Slate 而非蓝色，且柔底文字对比度 ≥ `4.5:1`（浅色 `6.92:1`、暗黑 `5.33:1`）。
  - `AC-002`：Given 暗黑模式下渲染 `<el-button type="danger">`、`<el-button type="success">`、`<el-button type="warning">`，When 查看按钮填充与文字，Then 危险操作为醒目实红配白字（`4.83:1`），成功与警告操作对比度分别 ≥ `4.5:1`。

### 5.2 `REQ-002` 弹窗、确认框、Toast、通知、遮罩、气泡与警示条全链路标准化

- 关联用户故事：`US-002`
- 优先级：Must
- 处理规则：
  1. **`ElMessage`（Toast）**：改用现代卡片式外观——`--saber-surface-overlay` 底色、`1px solid var(--saber-overlay-border)`、`--saber-shadow-popover` 阴影、`--saber-radius-surface` 圆角、`--saber-text-primary` 高对比正文，左侧 `3px` 语义色锚线（`--saber-status-*-dot`）配语义色图标（`--saber-status-*-text` / `-dot`）。
  2. **`ElMessageBox`（`confirmAction` / `notifyConflictReload`）**：对齐 `AppDialog` 皮肤（`--saber-surface-overlay`、`--saber-overlay-border`、`--saber-radius-overlay`、`--saber-shadow-overlay`、高对比标题与正文字色）。
  3. **`ElNotification`（`notifyAction`）**：统一使用 `--saber-surface-overlay`、`--saber-overlay-border`、`--saber-shadow-overlay`、`--saber-radius-overlay` 及统一关闭按钮悬停态，保障常驻失败通知清晰耐看。
  4. **`ElOverlay` & `ElLoading` 遮罩**：在 `element-bridge.scss` 桥接 `--el-overlay-color-lighter`（浅色 `rgba(15, 23, 42, 0.42)` / 暗黑 `rgba(2, 6, 23, 0.68)`），对非 `prefers-reduced-transparency` 环境启用 `backdrop-filter: blur(2px)`；同步统一 `v-loading` 遮罩与旋转主色。
  5. **`ElTooltip` / `ElPopover` / `ElPopconfirm`**：`ElTooltip` 浅色用 `#181c24` 配白字（`17.07:1`），暗黑改用冷灰浮层 `#27303e` + `#374151` 边框 + 高亮浅字（`11.48:1`），彻底移除默认白底黑字反转；`ElPopover` / `ElPopconfirm` 统一消费 `--saber-surface-overlay`、`--saber-overlay-border` 与 `--saber-shadow-popover`。
  6. **`<el-alert is-light>`**：四态（`success` / `warning` / `danger` / `info`）在浅/深模式下均补齐 `1px solid var(--saber-status-*-border)` 细边框与语义色背景（含 `info` 显式对齐 `--saber-status-info-*` 蓝提醒，不受 Neutral 恢复影响）。
- 验收标准：
  - `AC-003`：Given 触发成功/警告/错误/常规 4 类 `ElMessage`（浅/深模式），When 检验其视觉样式与对比度，Then 全部呈现高对比浮层卡片 + 左侧语义锚线，正文对比度 ≥ `12:1`。
  - `AC-004`：Given 触发 `confirmAction` 确认框、`notifyAction` 右上角通知与 `AppDialog` 弹窗，When 对比三者背景、圆角、边框与背景遮罩，Then 视觉语言完全统一，遮罩层次通透清晰。
  - `AC-005`：Given 暗黑模式下悬停触发 `ElTooltip`、点击弹出 `ElPopover` 或查看白名单 `<el-alert>`，When 观察浮层与边框，Then `ElTooltip` 呈现冷灰深底无亮白刺眼反转，`<el-alert>` 具备精致语义细边框。

### 5.3 `REQ-003` 20+ 类高频控件深度桥接与 Graphite 暗黑 `ElSwitch` 修复

- 关联用户故事：`US-003`
- 优先级：Must
- 处理规则：
  1. **`ElSwitch` 修复**：在 `element-bridge.scss` 为 `.el-switch.is-checked .el-switch__core .el-switch__action` 显式绑定 `background-color: var(--saber-text-on-primary)`（及内部图标色 `color: var(--el-color-primary)`），彻底解决 Graphite 暗黑白轨配白圆点导致滑块“隐身”的问题；未选中轨道同步对齐冷灰对比度。
  2. **表格与树控件**：补全 `ElTable`（469 处）当前选中行（`--el-table-current-row-bg-color`）、展开行背景、固定列阴影 `--el-table-fixed-box-shadow` 明暗强度及排序激活箭头 `--saber-accent-text`；补全 `ElTree`（17 处）节点悬浮/当前高亮/复选半选背景与文字对比度。
  3. **输入与选择控件**：统一 `ElInput` / `ElSelect` / `ElDatePicker`（区间起止高亮 `--el-datepicker-inrange-bg-color` 与今日文字 `--saber-accent-text`）/ `ElUpload` 拖拽区虚线悬浮态。
  4. **状态与反馈占位控件**：统一 `ElSkeleton` 暗黑微蓝灰骨架渐变、`ElEmpty` 占位文字与插画底色协调、`ElResult` 图标与标题层次、`ElProgress` 轨道/成功/警告/异常条色、`ElBadge` 徽标与 `ElTabs` / `ElCollapse` 面板激活态。
- 验收标准：
  - `AC-006`：Given 切换至暗黑模式 + Graphite 主色，When 打开设置抽屉或任意含 `<el-switch>` 的表单并切换开关至开启态，Then 滑块自动变为深墨色（`#1f2329`），与 `#f4f4f5` 白色轨道形成 `14.36:1` 清晰对比。
  - `AC-007`：Given 在暗黑模式下操作表格选中行、日历范围选择、权限树节点选中、加载骨架屏与空状态，Then 各控件悬浮、选中、禁用与骨架微光均与冷蓝灰体系融洽且文本可读。

### 5.4 `REQ-004` 全仓 93 处残留文本清零与业务域语义收口

- 关联用户故事：`US-004`
- 优先级：Must
- 处理规则：
  1. 扫描并清理全仓业务页与公共组件中所有 `color: var(--el-color-primary)`（含 `copy-chip`、`metric-strip`、`search-panel`、`setting.vue`、`notice-realtime`、`commerce/*` 等共计 93 处），全部迁移为 `var(--saber-accent-text)`；`border-color` 等非文本用途按需保留。
  2. 将 `row-actions`、`ledger.vue`、`asset.vue`、`my-assets.vue`、`vpn` 等处直接写 `color: var(--el-color-danger|success|warning)` 的文本及财务增减数值收口为 `var(--saber-delta-positive)` / `var(--saber-delta-negative)` 与 `var(--saber-status-*-text)`。
  3. 对 `error-page` 插画增加暗黑适度降亮柔化（`filter: brightness(0.88) contrast(1.04)`），确保大面积插画在 `#0d1014` 画布上不刺眼；核验 `qr-code` 暗黑静默白框边界。
- 验收标准：
  - `AC-008`：Given 全仓扫描 `src/**/*.{vue,scss,ts}` 中的 `color: var(--el-color-primary)`，When 执行静态检查，Then 除主题桥接核心定义外业务与公共组件残留数量为 `0`。
  - `AC-009`：Given 任意 7 组预设下查看 `copy-chip`、`metric-strip` 趋势值、积分流水正负数字及错误页，Then 全部文字达到 AA 对比度且财务正负语义清晰。

### 5.5 `REQ-005` 静态门禁升级（`UI001` 补强 + `UI020`–`UI023`）与全景对比度单测

- 关联用户故事：`US-005`
- 优先级：Must
- 处理规则：
  1. 在 `scripts/style-audit.mjs` 与 `style-audit.config.mjs` 补强 `UI001`（扩展拦截 CSS 命名色如 `white`/`black`/`red`/`gray` 等——排除 `transparent`/`currentColor`/`inherit`/`initial`/`unset`——及 `oklch()`/`oklab()`/`lch()`/`lab()`/`hwb()`/`color()` 函数），并新增四条 `error` 级防回流规则：
     - **`UI020`（`raw-accent-text-color`）**：禁止 `src/views/**`、`src/components/**`、`src/page/**`（除显式白名单外）在 CSS `color` 属性或内联样式中使用 `var(--el-color-primary)`，强制走 `var(--saber-accent-text)`；
     - **`UI021`（`feedback-overlay-override`）**：禁止在业务/页面 `<style>` 中私自覆写 `.el-message`、`.el-message-box`、`.el-notification`、`.el-tooltip__popper` 颜色或阴影，强制收敛在 `element-bridge.scss`；
     - **`UI022`（`primitive-token-leak`）**：禁止 `src/views/**`、`src/components/**`、`src/page/**` 及非 `src/styles/theme/` 样式直接引用 `--saber-neutral-*` 与原始语义色阶（如 `--saber-{emerald,amber,red,sky,slate,blue,violet,rose,teal,orange,indigo}-*`），防止绕过明暗反转；
     - **`UI023`（`undefined-saber-token`）**：扫描全仓 `var(--saber-*)` 引用并与全局/模块定义集合交叉比对，阻断任何拼写错误或已删除的幽灵变量，并在 `--report` 模式输出孤儿（零引用）Token 清单。
  2. 锁定 `THEME_TOKEN_FILES` 封闭文件白名单并在测试中断言 `src/styles/theme/` 下不得擅自新增未登记业务 `.scss`。
  3. 扩展 `scripts/color-system.test.mjs`：同步更新对中性 `--el-color-info` 与暗黑实心按钮（实红/深绿/琥珀）的验证，新增 Toast、Tooltip、ElSwitch Graphite 暗黑滑块、全仓 0 残留与 `tokens.schema.json` 100% 双向一致性断言。
- 验收标准：
  - `AC-010`：Given 在任意业务 `.vue` 中写入 `color: var(--el-color-primary)` 或 `.el-message { background: ... }`，When 运行 `pnpm run style-audit`，Then 精准报错阻断（exit 1）；正常执行 `pnpm run check` 与 `pnpm run build` 全绿通过。
  - `AC-013`：Given 在任意业务组件或样式中写入命名色（如 `color: white` / `oklch(...)`）、原语变量（`var(--saber-neutral-100)`）或拼写错误变量（`var(--saber-text-primry)`），When 运行 `pnpm run style-audit`，Then 分别命中 `UI001`、`UI022`、`UI023` 精确报错阻断。
  - `AC-014`：Given 向 `src/styles/theme/` 放入未在 `THEME_TOKEN_FILES` 登记的业务 `.scss` 文件，When 运行自动化测试门禁，Then 测试失败拦截并提示迁回对应业务模块目录。

### 5.6 `REQ-006` 标准色彩管理资产与规范手册沉淀

- 关联用户故事：`US-006`
- 优先级：Should
- 处理规则：
  1. 新增 W3C Design Tokens Format 规范文件 `src/styles/theme/tokens.schema.json`，完整描述 Primitive / Semantic / Component Token 层级、明暗值与语义说明；由 `color-system.test.mjs` 执行 **100% 全量键值双向校验**（不仅抽检关键色，且确保双向无遗漏、无漂移）。
  2. 新增 `doc/guide/color-system-guidelines.md`《Saber 色彩管理规范指南》，系统阐述颜色角色分工、明暗设计原则、组件使用速查表、禁止模式（Anti-patterns）、领域 Token 作用域防懒加载竞态准则、JS/Canvas 取色规范及新增业务色扩展流程。
  3. 同步更新 `d:\workspace\project\Saber\AGENTS.md` 第 8 节，补充 `--saber-accent-text`、`--saber-state-*`、Neutral vs Info 边界、`UI020`–`UI023` 红线及 JS/Canvas 取色要求。
- 验收标准：
  - `AC-011`：Given 解析 `src/styles/theme/tokens.schema.json`，When 与 `primitives.scss` / `semantic.scss` 进行全量双向键值比对，Then JSON 结构合法且 100% 无键值漂移或遗漏。
  - `AC-012`：Given 团队成员阅读 `doc/guide/color-system-guidelines.md` 与 `AGENTS.md`，Then 能清晰获知主色/状态/中性/浮层/财务增减色选用标准与门禁约束。
  - `AC-015`：Given 查阅规范文档中的领域 Token 与 Canvas 图表扩展章节，Then 具备明确的局部作用域（防懒加载路由竞态）与运行时取色范式。

### 5.7 `REQ-007` JS / Canvas 运行时响应式取色桥接

- 关联用户故事：`US-005`, `US-006`
- 优先级：Should
- 处理规则：
  1. 在 `src/utils/theme.ts` 暴露零依赖 JS/Canvas 取色 API：`readCssColor(tokenName, fallback)`、`getChartPalette()`（返回 8 色实值数组）、`getSemanticColors()`（返回主色/表面/边框/文字/状态色实值对象），以及轻量变更订阅机制（`onThemeApplied(listener)` / `themeVersion` 递增）。
  2. 支持在无 DOM（SSR / Node 单元测试）环境下自动返回与当前 `ThemeMode` 匹配的内置基准色值，绝不抛异常。
- 验收标准：
  - `AC-016`：Given 未来图表、流程图或编辑器等非 CSS 渲染组件调用 `getChartPalette()` 与 `getSemanticColors()` 并在明暗主题切换后监听 `onThemeApplied`，When 校验返回值与变更回调，Then 返回有效 `#rrggbb` / 实值色且随 `applyTheme()` 实时更新，无 DOM 环境亦安全回退。

---

## 6. 业务规则与状态

### 6.1 业务规则

| 规则编号 | 规则 | 适用范围 | 违反时行为 |
| --- | --- | --- | --- |
| `BR-001` | 严格区分 **Neutral（`--el-color-info` 冷灰）**、**Info（`--saber-status-info-*` 天青蓝）** 与 **Primary（品牌主色）**，非信息提醒类的标签/计数必须使用中性灰或 `neutral` | 全仓标签、徽标与状态展示 | 语义混淆与全屏蓝化 |
| `BR-002` | 业务组件/页面中任何文本 `color` 严禁直接绑定 `var(--el-color-primary)`，必须使用 `var(--saber-accent-text)`；高危实心确认按钮在暗黑下必须保持高警示实红 `#dc2626` + 白字 | `src/views/**`、`src/components/**`、`src/page/**`、`element-bridge.scss` | `UI020` 报错阻断 / `color-system.test.mjs` 失败 |
| `BR-003` | `ElMessage`、`ElMessageBox`、`ElNotification`、`ElTooltip` 的底色、边框与阴影只能由 `element-bridge.scss` 统一管理，业务层禁止私有覆盖 | 全仓样式 | `UI021` 报错阻断 |
| `BR-004` | 依赖实心主色填充的内部前景（含 `ElSwitch` 选中滑块、`ElButton`、`ElPagination`、`ElCheckbox`、`ElRadio`、`ElTag--dark`）必须绑定 `var(--saber-text-on-primary)` | `element-bridge.scss` | Graphite 等极端主色下前景不可见 |
| `BR-005` | 严禁为了通过校验而放松或跳过 `style-audit` / `color-system.test.mjs` 断言，只允许因真实语义需要升级规范并同步单测 | `scripts/**`、`src/styles/theme/**` | 门禁失真 |
| `BR-006` | 严禁原语泄漏：业务页面与公共组件禁止直接消费 `--saber-neutral-*` 或原始色阶变量，必须经语义 Token 间接消费 | `src/views/**`、`src/components/**`、`src/page/**` | `UI022` 报错阻断 |
| `BR-007` | 严禁存在未定义 `--saber-*` 幽灵引用，严禁向 `src/styles/theme/` 擅自添加未登记文件；领域 Token 须绑定模块作用域或稳定入口加载防懒加载竞态 | 全仓样式、`src/styles/theme/` | `UI023` / 封闭目录测试报错阻断 |
| `BR-008` | 未来图表、Canvas、流程图、编辑器等非 CSS 渲染层严禁硬编码色彩数组，必须调用 `theme.ts` 运行时取色 API | `src/**/*.ts` / `.vue` | 违反色彩统一与暗黑适配原则 |

### 6.2 状态与迁移

不涉及业务数据或本地存储数据结构变更（完全复用 `REQ-2026-052` 落地的 `AppSetting`）。

---

## 7. 认证与访问边界

不涉及认证逻辑、租户归属与接口权限变更；所有弹窗/提示/控件视觉样式对匿名（登录/锁屏页）与已登录态（工作台/业务页）保持完全一致。

---

## 8. 质量要求与影响

### 8.1 非功能要求

| 类别 | 要求 | 验证标准 |
| --- | --- | --- |
| 可访问性 | 全套反馈组件（Toast/Alert/Tooltip/MessageBox）、中性标签、暗黑语义按钮与交互态文本达到 WCAG 2.1 AA；支持 `prefers-reduced-transparency` 与 `prefers-contrast: more` | `scripts/color-system.test.mjs` 自动化断言 + 浏览器实测 |
| 性能与体积 | 不引入第三方动画/样式库；CSS 桥接规则精简无死循环或低效通配选择器 | `pnpm run build` 产物体积稳定，无控制台警告 |
| 工程可维护性 | 规范文档 + W3C Schema + 静态规则 `UI020`/`UI021` 形成长效机制 | `pnpm run style-audit` 0 违规、0 陈旧例外 |

### 8.2 数据与接口影响

| 影响项 | 是否涉及 | 需求层说明 | 关联设计 |
| --- | :---: | --- | --- |
| 新增/修改数据实体 | 否 | 不涉及后端与数据库 | 不涉及 |
| 新增/修改 API | 否 | 不涉及 API 契约 | [DESIGN-REQ-2026-053](../design/DESIGN-REQ-2026-053-color-governance-and-component-standardization.md) |
| 外部依赖 | 否 | 零新增 npm 包 | [DESIGN-REQ-2026-053](../design/DESIGN-REQ-2026-053-color-governance-and-component-standardization.md) |

### 8.3 依赖、风险与开放问题

| 编号 | 类型 | 内容 | 负责人 | 截止日期 | 状态/结论 |
| --- | --- | --- | --- | --- | --- |
| `ITEM-001` | 依赖 | 依赖 `REQ-2026-052` 已完成的三层 Token（`primitives`/`semantic`/`element-bridge`）与 `theme.ts` 引擎 | 前端负责人 | `2026-12-07` | **已闭环**：在 `REQ-2026-052` 底座上完成 `FE-01`~`FE-06` 全量实现并通过 `pnpm run check && pnpm run build` |
| `ITEM-002` | 风险 | 批量清理残留 `color: var(--el-color-primary)` 时，需人工区分文本 `color` 与 `border-color`/`background` 避免误改实心/边框意图 | 前端负责人 | `2026-12-07` | **已闭环**：实际跨 57 个文件收口（商城域 32 文件：35 处主色文本 + 10 处财务增减 + 44 处裸语义文本 + 4 处历史幽灵变量 `--saber-pay-selected-*` 修复；公共组件/壳层/非商城页 25 文件：23 处主色文本含回退与隐性 `--saber-auth-accent` + 3 处组件变量回退 + 1 处实心反色 + 14 处裸语义文本 + 3 处徽标/点位对齐），保留全部 `border-color`/`background` 非文本用法，全仓 `UI020` 归 `0` |
| `ITEM-003` | 风险 | `REQ-2026-052` 既有的 `color-system.test.mjs` 曾断言 `--el-color-info` 为 Sky 与暗黑实心按钮为深字，升级后需同步更新该部分断言避免假失败 | 测试负责人 | `2026-12-07` | **已闭环**：`FE-05` 已同步升级 Neutral Slate 与暗黑实心按钮断言，并扩展 Toast/Tooltip/Switch/封闭目录/100% Schema 双向校验及取色 API 单测（`22 / 22` 通过，`pnpm run test` `299 / 299` 通过） |

---

## 9. 评审与变更

### 9.1 需求评审清单

- [x] 摘要、目标、非目标和范围清晰，精准承接 `REQ-2026-052`。
- [x] 覆盖弹窗、轻提示、确认框、通知、遮罩、气泡、警示条、20+ 类控件、93 处残留清零与治理闭环。
- [x] 每项 Must 需求均有可定量验证的验收标准（`AC-001`~`AC-016`）。
- [x] 确认无后端/数据库及外部依赖影响。
- [x] 已建立详细设计（`FE-01`~`FE-07`）与测试文档基线（`TC-001`~`TC-012`）。
- [x] 已纳入 5 项长期防腐化加固（`UI022`/`UI023`、`UI001` 补强、Schema 100% 双向同步、封闭目录守护、JS/Canvas 运行时取色）。

### 9.2 变更记录

| 日期 | 版本 | 变更内容 | 原因 | 影响范围 | 修改人 |
| --- | --- | --- | --- | --- | --- |
| `2026-12-07` | `0.1` | 初稿：规划第二张色彩管理正式需求，补齐弹窗提示标准化、Neutral vs Info 正名、Graphite 暗黑开关修复、93 处文本清零、`UI020`/`UI021` 门禁与 W3C Schema/指南 | 深挖全站色彩盲区并建设完整标准色彩体系（Wave 0） | `Saber` 前端与规范资产 | Antigravity |
| `2026-12-07` | `0.2` | 修订：纳入 5 项长期防腐化加固——`UI001`（命名色/`oklch`）补强、`UI022` 原语防泄漏、`UI023` 幽灵变量闭环、`src/styles/theme/` 封闭目录守护、W3C Schema 100% 全量双向校验、领域 Token 作用域防竞态准则及 `theme.ts` JS/Canvas 取色桥接（新增 `REQ-007`、`AC-013`~`AC-016`、`BR-006`~`BR-008`） | 红队评估封死长期工程腐化逃生口 | `Saber` 前端、门禁与规范资产 | Antigravity |
| `2026-12-07` | `1.0` | 实现收口（`FE-01`~`FE-07`）：完成三层语义正名与弹层/控件桥接、跨 57 个文件业务残留文本清零与 4 处历史幽灵变量修复、`UI001`/`UI020`–`UI023` 门禁、W3C `tokens.schema.json`（293 叶子 100% 双向一致）、《色彩管理规范指南》及 `AGENTS.md` 第 8 节同步；`pnpm run check && pnpm run build` 全绿（`299/299` 单测通过），状态更新为已实现待真机目视确认 | Wave 1–3 实现与工程自动化验收闭环 | `Saber` 前端、门禁与规范资产 | Antigravity |
