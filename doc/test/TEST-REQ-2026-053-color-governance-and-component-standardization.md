# 全组件色彩体系统一、弹层反馈标准化与色彩管理治理闭环测试文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 测试编号 | `TEST-REQ-2026-053` |
| 关联需求 | [REQ-2026-053](../requirements/REQ-2026-053-color-governance-and-component-standardization.md) · 前置基线：[TEST-REQ-2026-052](TEST-REQ-2026-052-color-system-upgrade.md) |
| 关联数据库设计 | 不涉及 |
| 关联详细设计 | [DESIGN-REQ-2026-053](../design/DESIGN-REQ-2026-053-color-governance-and-component-standardization.md) |
| 需求索引 | [需求索引](../requirements-index.md) |
| 测试负责人 | Antigravity |
| 文档状态 | 自动化已验收（待真机目视确认） |
| 测试日期 | `2026-12-07` |
| 文档版本 | `1.0` |

---

## 2. 测试范围

- **测试目标**：验证 `REQ-2026-053` 全组件色彩统一与治理闭环的全部 7 项需求（`REQ-001`~`REQ-007`）与 16 项验收标准（`AC-001`~`AC-016`），重点覆盖 Neutral vs Sky Info 分离、弹窗/轻提示/通知/遮罩/Tooltip/Alert 标准化、Graphite 暗黑 `ElSwitch` 与 20+ 类高频控件、93 处残留文本清零、`UI001` 补强与 `UI020`–`UI023` 防回流门禁、封闭 `src/styles/theme/` 目录校验、W3C Schema 100% 双向同步及 `theme.ts` JS/Canvas 运行时取色桥接。
- **测试范围**：
  - **底座与桥梁层**：`src/styles/theme/{primitives,semantic,element-bridge,tokens.schema.json}`、`src/styles/{element-plus,common}.scss`、`src/utils/theme.ts`（JS/Canvas 取色桥接）。
  - **反馈与弹层体系**：`ElMessage`、`ElMessageBox`（`confirmAction`/`notifyConflictReload`）、`ElNotification`（`notifyAction`）、`ElOverlay`/`ElLoading`、`ElTooltip`、`ElPopover`、`ElPopconfirm`、`ElAlert`。
  - **高频控件与业务消费者**：`ElSwitch`、`ElTable`、`ElTree`、`ElDatePicker`、`ElSkeleton`、`ElEmpty`、`ElResult`、`ElProgress`、`ElUpload`、全仓 93 处残留文本页面/组件、`row-actions`、`ledger`、`error-page`、`qr-code`。
  - **门禁与文档资产**：`scripts/style-audit.mjs`、`scripts/style-audit.test.mjs`、`scripts/color-system.test.mjs`、`doc/guide/color-system-guidelines.md`、`AGENTS.md`。
- **不测试内容**：后端微服务逻辑、数据库表与历史业务接口。

---

## 3. 测试环境与工程自动化门禁计划

### 3.1 测试环境

| 项目 | 内容 |
| --- | --- |
| 前端代码基线 | `Saber` `5.0.1`（分支 `develop`，基线提交 `44df18c7`，含 `REQ-2026-052` 与 `REQ-2026-053` `FE-01`~`FE-07` 改动） |
| 运行环境（手工用例） | 现代桌面浏览器（Chrome / Edge 最新版），覆盖浅色、暗黑、7 组预设（重点测 Ocean 与 Graphite），视口 `1440px` / `1024px` / `375px`，并模拟 `prefers-contrast: more` 与 `prefers-reduced-transparency: reduce`（本轮仅完成 Node 自动化/静态/沙盒门禁，真机浏览器目视待执行） |

### 3.2 工程自动化门禁计划表

| 检查项 | 执行命令 | 目标范围 | 当前状态 | 实际结果 |
| --- | --- | --- | :---: | --- |
| 样式审计测试（含 `UI001` 补强与 `UI020`–`UI023`） | `node --test scripts/style-audit.test.mjs` | `UI001`（命名色/`oklch`）及 `UI018`–`UI023` 精准拦截与放行用例、`THEME_TOKEN_FILES` | **通过** | exit 0：与 `color-system.test.mjs` 联合运行 `22 / 22` 通过（0 失败 / 0 跳过） |
| 全景色彩与对比度门禁单测 | `node --test scripts/color-system.test.mjs` | Neutral/Button/Toast/Tooltip/Switch 对比度、0 残留、封闭目录、100% Schema 双向校验（含 6 组负向单测）与取色 API | **通过** | exit 0：联合 `22 / 22` 通过（0 失败 / 0 跳过），Schema 293 叶子 100% 双向一致 |
| TypeScript 类型检查 | `pnpm run type-check` | `vue-tsc --noEmit && tsc --noEmit -p tsconfig.node.json` | **通过** | exit 0：0 类型错误 |
| 全仓样式审计 | `pnpm run style-audit` | 全仓零新增违规与零陈旧基线/例外（`--fail-on-stale`）及孤儿 Token 巡检 | **通过** | exit 0：0 新增违规、0 陈旧基线、0 陈旧例外（`UI020`–`UI023` 全为 0）；`--report` 仅 2 项合理孤儿 Token（`--saber-accent`、`--saber-sky-600`） |
| 国际化与全套测试 | `pnpm run i18n-audit && pnpm run test` | `zh-cn`/`en` 审计及全部 `scripts/*.test.mjs` | **通过** | exit 0：`i18n-audit` `5565 keys / 325 files` 0 违规；`pnpm run test` `299 / 299` 通过（0 失败 / 0 跳过） |
| 完整总门禁与生产构建 | `pnpm run check && pnpm run build` | 全量门禁 + Vite 生产打包 | **通过** | exit 0：`pnpm run check` 与 `pnpm run build` 均 exit 0，0 SCSS/CSS/TS 警告 |

---

## 4. 手工验收测试用例

> 结果只能填写：`未执行`、`通过`、`失败`、`阻塞`或`不适用`。

### TC-001 Neutral（`--el-color-info`）与 Sky（`--saber-status-info`）语义分离验收

- 优先级：P0
- 关联验收标准：`AC-001`、`BR-001`
- 前置条件：分别在浅色与暗黑模式下打开含中性 `<el-tag type="info">` 与 `<status-tag tone="info">` 的页面（如商品/支付配置、订单详情抽屉、卡密管理）。
- 测试步骤：
  1. 观察 `<el-tag type="info">`（包括 `light`、`plain`、`dark` 效果）的文字与底色。
  2. 对照同屏的 `<status-tag tone="info">` 与 `<el-alert type="info">` 颜色。
- 预期结果：
  1. `<el-tag type="info">` 在明/暗模式下均呈现冷静的中性 Slate 灰（柔底对比度浅 `6.92:1` / 暗 `5.33:1`），不再变蓝或与主色撞色。
  2. `<status-tag tone="info">` 与 `<el-alert type="info">` 保持 Sky 信息蓝，语义职责清晰分离。
- 实际结果：自动化与静态验证已通过（`color-system.test.mjs` 复算 Neutral Slate 浅实心 `4.76:1` / 柔底 `6.92:1`、暗卡 `6.75:1` / 柔底 `5.33:1` / 实心 `6.15:1`，Sky Info 浅柔底 `5.25:1` / 暗柔底 `6.13:1`；`element-bridge.scss` 已将 `.el-tag--info` 切至 `--saber-neutral-info-*` 且 `.el-alert--info` 显式保留 `--saber-status-info-*`）；本轮未启动真机浏览器目视确认。
- 结果：未执行
- 证据/缺陷：自动化证据见第 3.2 节 `color-system.test.mjs`；无缺陷，待真机页面目视复核。

### TC-002 `ElMessage`（Toast）现代卡片样式与高对比度验收

- 优先级：P0
- 关联验收标准：`AC-003`
- 前置条件：在浅色与暗黑模式下分别触发成功、警告、错误与常规提示（`showSuccessMessage` / `showWarningMessage` / `showErrorMessage` / `showInfoMessage`）。
- 测试步骤：
  1. 逐一触发 4 种 Toast，观察卡片背景、边框、阴影、左侧语义色锚线与关闭图标悬浮态。
  2. 核对长文案提示与多条堆叠时的对比度与呼吸间距。
- 预期结果：
  1. 4 类 Toast 均呈现代浮层卡片（`--saber-surface-overlay` + `1px` 细边框 + 左侧 `3px` 语义色锚线），正文对比度 ≥ `12:1`（浅 `15.78` / 暗 `14.01`）。
  2. 关闭按钮悬停有柔和反色过渡，暗黑无脏底断层。
- 实际结果：自动化与静态验证已通过（`color-system.test.mjs` 校验浅 `15.78:1` / 暗 `14.01:1` ≥ `12:1`，`element-bridge.scss` 落地卡片表面、四态 `3px` 左侧锚线与 Sky 蓝 info 图标）；本轮未启动真机浏览器确认 4 类 Toast 堆叠与悬停表现。
- 结果：未执行
- 证据/缺陷：自动化证据见 `color-system.test.mjs`；非阻断微注：`element-bridge.scss` `.el-message.is-plain` 的 `border-color` 优先级高于 `.el-message--<type>` 左侧锚线（当前全仓 `plain: true` 使用为 0，不构成当前需求缺陷），待真机目视确认。

### TC-003 `ElMessageBox` 对齐 `AppDialog` 与暗黑高危实红按钮验收

- 优先级：P0
- 关联验收标准：`AC-002`、`AC-004`
- 前置条件：进入暗黑模式，在列表页点击删除触发 `confirmAction({ danger: true })`，并对照打开一个 `AppDialog` / `FormDialog`。
- 测试步骤：
  1. 对比 `ElMessageBox` 与 `AppDialog` 的卡片底色、边框、圆角和阴影。
  2. 观察暗黑模式下危险确认按钮、成功实心按钮与警告实心按钮的填充色与文字颜色。
- 预期结果：
  1. `ElMessageBox` 与 `AppDialog` 保持一致的表面、圆角（12px）与阴影语言。
  2. 暗黑高危按钮呈稳重警示实红 `#dc2626` 配纯白字（`4.83:1`），成功按钮呈翡翠深绿配白字（`5.48:1`），警告按钮呈琥珀配深墨字（`7.35:1`）。
- 实际结果：自动化与静态验证已通过（`color-system.test.mjs` 复算暗黑实心 danger `#dc2626`+`#ffffff` `4.83:1`、success `#047857`+`#ffffff` `5.48:1`、warning `#f59e0b`+`#1f2329` `7.35:1`；`element-bridge.scss` 已将 `.el-message-box` 对齐 `AppDialog` 表面/圆角/阴影且防止 `.el-button--primary` 覆盖 `.el-button--danger`）；本轮未启动真机浏览器与 `AppDialog` 目视对照。
- 结果：未执行
- 证据/缺陷：自动化证据见 `color-system.test.mjs` 与独立审查；无缺陷，待真机目视复核。

### TC-004 `ElNotification` 通知卡片与内嵌按钮可读性验收

- 优先级：P1
- 关联验收标准：`AC-004`
- 前置条件：触发包含标题、正文及操作按钮的 `notifyAction`（如批量部分失败常驻通知或同步提醒）。
- 测试步骤：
  1. 分别在浅色和暗黑模式查看右上角通知卡片边框、图标、正文及底部链接按钮颜色。
  2. 点击通知内嵌操作按钮并检查焦点态与关闭按钮。
- 预期结果：
  1. 通知卡片视觉与 `AppDialog` 统一，标题/正文/图标对比度清晰，内嵌 `--saber-accent-text` 链接按钮在暗黑浮层上依然锐利可读。
- 实际结果：自动化与静态验证已通过（`element-bridge.scss` 已将 `.el-notification` 对齐 `AppDialog` 表面/边框/圆角/阴影；`feedback-primitives.test.mjs` 已在 `pnpm run test` `299 / 299` 中通过）；本轮未启动真机浏览器目视确认明/暗展示与内嵌按钮聚焦态。
- 结果：未执行
- 证据/缺陷：自动化证据见 `pnpm run test`（`feedback-primitives.test.mjs`）与代码审查；无缺陷，待真机目视复核。

### TC-005 模态遮罩冷灰透叠与 `ElTooltip`/`ElPopover`/`ElPopconfirm` 暗黑验收

- 优先级：P0
- 关联验收标准：`AC-004`、`AC-005`
- 前置条件：开启暗黑模式，打开带表格 Tooltip、弹出菜单及弹窗的页面。
- 测试步骤：
  1. 打开弹窗/抽屉/确认框，观察背后遮罩层的颜色、通透度与模糊质感；再开启 `prefers-reduced-transparency: reduce` 对比降级表现。
  2. 在暗黑模式下鼠标悬停带 `ElTooltip` 的按钮（如工具栏刷新按钮或表格省略列）、打开 `ElPopover`（如登录页色盘弹窗）与 `ElPopconfirm`。
- 预期结果：
  1. 模态遮罩呈冷色调暗遮罩并具备轻度模糊，`prefers-reduced-transparency` 下自动降级不闪烁。
  2. `ElTooltip` 暗黑呈现 `#27303e` 冷蓝灰浮层 + `#374151` 边框 + 高亮浅字（`11.48:1`），完全消除刺眼的白底黑字反转；`ElPopover` 统一使用 `--saber-surface-overlay`。
- 实际结果：自动化与静态验证已通过（`color-system.test.mjs` 校验 `ElTooltip` 浅 `17.07:1` / 暗 `11.48:1`；`element-bridge.scss` 桥接 `--saber-overlay-backdrop` + `backdrop-filter: blur(2px)`、`@media (prefers-reduced-transparency: reduce)` 降级、`.el-popper.is-dark` 与箭头边框同步及 `ElPopover`/`ElPopconfirm` 浮层表面）；本轮未启动真机浏览器目视确认模糊质感与降级效果。
- 结果：未执行
- 证据/缺陷：自动化证据见 `color-system.test.mjs` 与选择器优先级核验；无缺陷，待真机目视复核。

### TC-006 `<el-alert is-light>` 语义细边框与弹窗内嵌统一验收

- 优先级：P1
- 关联验收标准：`AC-005`
- 前置条件：访问白名单含 `<el-alert>` 的弹窗/页面（如 `client.vue`、`mail-channel-panel.vue`、`recharge-dialog.vue`、`reportlist.vue`）。
- 测试步骤：
  1. 在浅色（纯白弹窗内部）和暗黑模式下检查 `warning` / `error` / `success` / `info` 类型警示条。
- 预期结果：
  1. 警示条在纯白弹窗中具备清晰 `1px solid var(--saber-status-*-border)` 细边框，四态文字对比度达 AA 且 `info` 显式呈 Sky 蓝提示。
- 实际结果：自动化与静态验证已通过（`element-bridge.scss` 为 `.el-alert--{success,warning,danger,info}.is-light` 补全 `1px solid var(--saber-status-*-border)` 与 `--saber-status-*-soft` 柔底，其中 `info` 显式对齐 Sky 蓝；`color-system.test.mjs` 验证四态柔底对比度均 ≥ `4.5:1`）；本轮未启动真机浏览器在白名单弹窗内目视确认。
- 结果：未执行
- 证据/缺陷：自动化证据见 `color-system.test.mjs` 与静态审查；无缺陷，待真机目视复核。

### TC-007 高频数据与表单控件验收（含 Graphite 暗黑 `ElSwitch` 修复）

- 优先级：P0
- 关联验收标准：`AC-006`、`AC-007`、`EX-002`
- 前置条件：切换至 **暗黑模式 + Graphite（`#f4f4f5`）**，并在默认 Ocean 暗黑模式交叉验证。
- 测试步骤：
  1. 打开设置抽屉或任意含 `<el-switch>` 的设置页，来回切换开关开/关态，检查轨道与滑块圆点对比度。
  2. 检查 `ElTable` 选中行/展开行/固定列投影与排序箭头、`ElTree` 节点悬浮/选中、`ElDatePicker` 区间选择、骨架屏（`ElSkeleton`）、空态（`ElEmpty`）、结果页（`ElResult`）与进度条（`ElProgress`）。
- 预期结果：
  1. Graphite 暗黑 `ElSwitch` 开启时亮白轨道配深墨滑块（`14.36:1`），彻底消除“滑块隐身”问题；关闭态边框清晰。
  2. 表格当前行选中柔和可辨、固定列阴影自然、日历区间起止与今日标记清晰、暗黑骨架屏无亮白刺眼闪烁。
- 实际结果：自动化与静态验证已通过（`color-system.test.mjs` 校验 Graphite 暗黑 `ElSwitch` 开启滑块绑定 `--saber-text-on-primary` 对 `#f4f4f5` 对比度 `14.36:1` ≥ `14:1`；`element-bridge.scss` 与 `element-plus.scss` 完成 `ElTable`/`ElTree`/`ElInput`/`ElSelect`/`ElDatePicker`/`ElUpload`/`ElSkeleton`/`ElEmpty`/`ElResult`/`ElProgress`/`ElBadge`/`ElTabs`/`ElCollapse`/`ElBreadcrumb` 桥接并通过 `pnpm run build`）；本轮未启动真机浏览器交互验证。
- 结果：未执行
- 证据/缺陷：自动化证据见 `color-system.test.mjs` 与 `pnpm run build`；无缺陷，待真机 Graphite/Ocean 暗黑目视复核。

### TC-008 全仓 93 处残留文本清零与财务增减/媒体柔化验收

- 优先级：P0
- 关联验收标准：`AC-008`、`AC-009`
- 前置条件：遍历 7 组预设 × 明/暗模式，访问包含 `copy-chip`、`metric-strip`、`ledger.vue`、`my-assets.vue`、404 错误页与二维码弹层的界面。
- 测试步骤：
  1. 检查 `copy-chip` 悬停/聚焦、`metric-strip` 趋势文字、`search-panel` 折叠计数、`row-actions` 危险项与积分流水正负金额。
  2. 切换至暗黑模式检查 403/404/500 错误页插画柔和度与 `QrCode` 组件静默白底边框。
- 预期结果：
  1. 所有主色文字与图标均消费 `--saber-accent-text`，任何预设下无融底或模糊现象；财务正负增减统一使用 `--saber-delta-*`。
  2. 暗黑下错误页插画不过曝刺眼，二维码扫码对比度完整可靠。
- 实际结果：自动化与静态验证已通过（跨 57 个文件完成主色文本、财务增减 `--saber-delta-*`、裸语义文本与 4 处历史幽灵变量收口，全仓 `src/views/**`、`src/components/**`、`src/page/**` 文本 `color: var(--el-color-primary)` 与裸语义文本残留均为 `0`；`error-page` 暗黑柔化与 `qr-code` 暗黑外框已落地并通过 `style-audit`）；本轮未启动真机浏览器遍历 7 预设目视确认。
- 结果：未执行
- 证据/缺陷：自动化证据见 `color-system.test.mjs` 全仓 0 残留断言与 `pnpm run style-audit`；无缺陷，待真机目视复核。

### TC-009 静态门禁 `UI020`/`UI021` 拦截与自动化测试验收

- 优先级：P0
- 关联验收标准：`AC-010`、`BR-002`、`BR-003`
- 前置条件：本地代码已包含 `FE-01`~`FE-05`。
- 测试步骤：
  1. 在工作区临时验证（测后恢复）：向任意 `src/views/*.vue` 写入 `color: var(--el-color-primary);` 与 `.el-message { background: #fff; }`，运行 `pnpm run style-audit`。
  2. 恢复临时测试改动后运行 `pnpm run check && pnpm run build`。
- 预期结果：
  1. 临时违规分别触发 `UI020` 与 `UI021` 报错（exit 1）；合法 `border-color: var(--el-color-primary)` 不误报。
  2. 全量 `pnpm run check && pnpm run build` exit 0，0 陈旧基线/例外。
- 实际结果：`scripts/style-audit.test.mjs` 隔离正/负向单测精准验证 `UI020`（拦截 CSS/内联 `color: var(--el-color-primary)` 并放行 `border-color`/`background`/`fill`）与 `UI021`（拦截覆写 `.el-message`/`.el-message-box`/`.el-notification`/`.el-tooltip__popper`）；全量 `pnpm run check && pnpm run build` exit 0，0 新增违规、0 陈旧基线与例外。
- 结果：通过
- 证据/缺陷：`node --test scripts/style-audit.test.mjs scripts/color-system.test.mjs` `22 / 22` 通过、`pnpm run check && pnpm run build` exit 0、`pnpm run test` `299 / 299` 通过；无缺陷。

### TC-010 W3C Schema 一致性、规范文档与多视口无障碍回归

- 优先级：P1
- 关联验收标准：`AC-011`、`AC-012`、`AC-015`、`EX-003`
- 前置条件：完成 `FE-06`，准备好 `1440px`、`1024px`、`375px` 视口。
- 测试步骤：
  1. 核对 `src/styles/theme/tokens.schema.json`、`doc/guide/color-system-guidelines.md` 与 `AGENTS.md` 第 8 节内容完整性（含领域 Token 作用域防懒加载竞态准则及 Canvas 取色规范）。
  2. 在 `1440px` / `1024px` / `375px` 下抽查弹窗、Toast、Tooltip、暗黑表格与表单控件，并测试 `prefers-contrast: more` 与打印预览。
- 预期结果：
  1. W3C Schema 结构合法并与 SCSS Token 一致；指南涵盖角色表、禁用模式、领域 Token 规范与扩展方法。
  2. 多视口、高对比度与打印预览下视觉无截断、无模糊、焦点环清晰。
- 实际结果：自动化与静态验证已通过（`tokens.schema.json` 293 叶子与 SCSS 100% 双向校验通过；`doc/guide/color-system-guidelines.md` 15/15 相对链接有效、`AGENTS.md` 第 8 节同步完成且 1/1 链接有效，涵盖领域 Token 防懒加载竞态准则与 Canvas 取色规范；`semantic.scss`/`element-bridge.scss`/`common.scss` 已落地 `prefers-contrast: more` 与 `@media print` 适配）；本轮未启动真机浏览器验证 `1440px`/`1024px`/`375px` 视口、高对比度与打印预览视觉。
- 结果：未执行
- 证据/缺陷：自动化证据见 `color-system.test.mjs` 与文档链接校验；无缺陷，待真机多视口与打印预览目视复核。

### TC-011 原语泄漏（`UI022`）、命名色/`oklch`（`UI001`）、幽灵变量（`UI023`）与封闭目录防腐化拦截验收

- 优先级：P0
- 关联验收标准：`AC-013`、`AC-014`、`BR-006`、`BR-007`
- 前置条件：本地代码已包含 `FE-05`。
- 测试步骤：
  1. 在隔离测试或临时验证中向 `src/views/*.vue` 写入：`color: white;`、`background: oklch(0.6 0.1 200);`、`background: var(--saber-neutral-100);`、`color: var(--saber-text-primry);`，并验证 `transparent`/`currentColor` 不误报，运行 `pnpm run style-audit`。
  2. 运行 `node scripts/style-audit.mjs --report` 检查孤儿 Token 报告；验证 `src/styles/theme/` 下无未登记于 `THEME_TOKEN_FILES` 的多余文件。
- 预期结果：
  1. 四类违规分别被 `UI001`、`UI022`、`UI023` 精准拦截报错（exit 1）；合法关键字 `transparent`/`currentColor` 正常放行。
  2. `src/styles/theme/` 严格保持 5 个核心主题文件（外加 `tokens.schema.json`），封闭目录断言通过。
- 实际结果：`scripts/style-audit.test.mjs` 精准拦截命名色（`white` 等）、`oklch()`/`oklab()`/`lch()`/`lab()`/`hwb()`/`color()`、原语直引（`UI022`）及幽灵变量（`UI023`），同时正确放行 `transparent`/`currentColor`/`inherit`/`initial`/`unset` 与 `white-space`；`node scripts/style-audit.mjs --report` 输出 2 项合理孤儿 Token（`--saber-accent`、`--saber-sky-600`）；`scripts/color-system.test.mjs` 封闭目录正/负向断言通过，`src/styles/theme/` 严格保持 5 个 `.scss` + `tokens.schema.json`。
- 结果：通过
- 证据/缺陷：`node --test scripts/style-audit.test.mjs scripts/color-system.test.mjs` `22 / 22` 通过、`pnpm run style-audit` exit 0、`node scripts/style-audit.mjs --report` 验证通过；无缺陷。

### TC-012 W3C Schema 100% 双向校验与 JS/Canvas 运行时取色桥接验收

- 优先级：P1
- 关联验收标准：`AC-011`、`AC-016`、`BR-008`、`EX-006`
- 前置条件：本地代码已包含 `FE-01`、`FE-05`、`FE-06`。
- 测试步骤：
  1. 运行 `node --test scripts/color-system.test.mjs`，检验 `tokens.schema.json` 与 `primitives.scss` / `semantic.scss` 的全量键值双向比对逻辑（含在单测中模拟少 1 个或值不一致的负向断言）。
  2. 在有 DOM（浏览器/模拟沙盒）下先后在浅色与暗黑模式调用 `getChartPalette()`、`getSemanticColors()` 并注册 `onThemeApplied` 回调；在无 DOM Node 环境下调用相同接口。
- 预期结果：
  1. Schema 与 SCSS 100% 同步校验通过，且任一侧键值漂移均可被测试捕获失败。
  2. 有 DOM 时实时返回对应明/暗主题的 8 色图表数组与语义色快照并触发回调；无 DOM 环境优雅回退内置基准色不抛错。
- 实际结果：自动化与沙盒验证已通过（`color-system.test.mjs` 完成 `tokens.schema.json` 与 `primitives.scss` 55/55、`semantic.scss` `:root` 209/209 + `html.dark` 87/87 + `html[data-sidebar-tone='dark']` 10/10、`element-bridge.scss` 29/29 的 100% 双向校验及 6 组负向漂移/漏键/多余键断言；并验证 `readCssColor`、`getChartPalette`、`getSemanticColors`、`onThemeApplied`、`getThemeVersion` 在有 DOM 沙盒浅/暗切换、跨模式隔离及无 DOM Node 回退下均通过）；真实浏览器控制台运行时冒烟待随手工目视一并确认。
- 结果：未执行
- 证据/缺陷：自动化证据见 `color-system.test.mjs`（`22 / 22` 通过）；无缺陷，待真实浏览器随手工冒烟复核。

---

## 5. 缺陷记录

| 缺陷编号 | 关联用例 | 严重级别 | 问题描述 | 状态 |
| --- | --- | --- | --- | --- |
| 无 | — | — | 本轮自动化门禁与独立代码验收 0 阻断缺陷（另记录 1 项非阻断观察：`element-bridge.scss` `.el-message.is-plain` 的 `border-color` 优先级高于 `.el-message--<type>` 左侧锚线，全仓当前 `plain: true` 用法为 0，不影响当前需求） | — |

---

## 6. 测试汇总

| 指标 | 数量 |
| --- | ---: |
| 用例总数（手工验收） | 12 |
| 通过 | 2 |
| 失败 | 0 |
| 阻塞 | 0 |
| 不适用 | 0 |
| 未执行 | 10 |

### 测试结论

- 结论：自动化门禁与沙盒全部通过；真机浏览器目视用例待执行（工程门禁 6/6 全绿，`TC-009`、`TC-011` 已自动化闭环通过，`TC-001`~`TC-008`、`TC-010`、`TC-012` 均已完成自动化/静态/沙盒验证，待真机浏览器目视/多视口/打印确认后方可标记整体「已验收」）。
- 未完成项：`TC-001`~`TC-008`、`TC-010`、`TC-012` 共 10 项真机浏览器目视/多视口/打印验收。

---

## 7. 变更记录

| 日期 | 版本 | 变更内容 | 修改人 |
| --- | --- | --- | --- |
| `2026-12-07` | `0.1` | 初稿：建立 `REQ-2026-053` 全组件与弹层标准化工程门禁计划及 10 项手工验收用例基线 | Antigravity |
| `2026-12-07` | `0.2` | 修订：纳入 `UI001` 补强、`UI022`/`UI023`、封闭目录校验、Schema 100% 双向比对与 JS/Canvas 取色桥接测试范围及 `TC-011`~`TC-012` | Antigravity |
| `2026-12-07` | `1.0` | 回填 `FE-01`~`FE-07` 工程自动化门禁全绿实测证据（`22/22`、`299/299`、`check && build` exit 0），`TC-009`/`TC-011` 闭环通过，其余 10 项如实记录自动化/沙盒证据并保持 `未执行` 待真机浏览器目视确认 | Antigravity |
