# 界面标签、说明与状态视觉降噪体系升级详细设计文档（方案 A）

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 功能/模块 | `Saber` 语义 Token 柔化（`src/styles/theme/{semantic,element-bridge,tokens.schema.json}`）、核心展示原语（`StatusTag` / `StatusTabs` / `InlineHint`、`src/types/primitives.ts`）、买家与运营样板页（`my-orders` / `orders-list` / `my-assets` / `ledger` / `asset` / `payment-settings` / `payment-configuration`）、全仓同类状态条与 `StatusTabs` 调用方收口、自动化测试与色彩规范手册 |
| 设计编号 | `DESIGN-REQ-2026-054` |
| 文档版本 | `1.0` |
| 关联需求 | [REQ-2026-054](../requirements/REQ-2026-054-semantic-visual-hierarchy-and-denoising.md) · 前置底座：[DESIGN-REQ-2026-052](DESIGN-REQ-2026-052-color-system-upgrade.md) · [DESIGN-REQ-2026-053](DESIGN-REQ-2026-053-color-governance-and-component-standardization.md) |
| 关联数据库设计 | 不涉及 |
| 关联测试 | [TEST-REQ-2026-054](../test/TEST-REQ-2026-054-semantic-visual-hierarchy-and-denoising.md) · 规范手册：[色彩管理规范指南](../guide/color-system-guidelines.md) |
| 目标版本/迭代 | Saber 5.x / 色彩体系三期（`FE-01`~`FE-08` 已全部实现并通过工程自动化门禁，待真机目视复核） |
| 文档状态 | 已完成（待真机目视复核） |
| 设计负责人 | Antigravity |
| 评审人 | 前端 / 视觉体验 / 测试（待指定） |
| 最后更新日期 | `2026-12-07` |

---

## 2. 设计摘要与关键决策

### 2.1 设计摘要

本设计承接 `REQ-2026-052` / `REQ-2026-053` 已建立的三层 Token 与静态门禁底座，针对用户走查与交互原型比选确认的 **方案 A（极简圆点）**，从 **Token 层 → 公共原语层 → 样板业务页 → 全仓横向收口 → 门禁与规范** 五层协同改造，消除贴纸墙、分类与状态混用、绿底大横幅叠绿及 Tab 零值高亮：

1. **Token 柔化与 L3 锚线对齐**：将浅色/暗黑状态柔底收敛为 `8% / 13%`、边框收敛为 `18% / 22%`；将 `.el-alert--*.is-light` 统一为“中性细边框 + 左侧 `3px` 语义色锚线 + 极轻柔底 + 高对比中性正文”，与 `ElMessage` 保持一致。
2. **三大展示原语升级**：`StatusTag` 新增 `variant="auto | minimal | soft | category"`（默认 `'auto'`），让高频常规状态退为无底无框的 `6px` 语义圆点 + 深灰字；`StatusTabs` 引入零值静默、无框灰角标与柔主色选中态；`InlineHint` 新增 `neutral` / `success` 扩展，承接全站 L1 轻量无框提示。
3. **样板页与横向治理**：同步降噪「我的订单」「余额明细」「统一支付平台」，纠正全仓 5 处 `StatusTabs` 中性 `tone: 'neutral'`，并对商品/支付路由/订单详情/商城设置/邮件诊断/个人中心同类多余绿底大框按 L1–L3 阶梯收口（显式豁免 `prompt-version-drawer.vue` 代码 Diff）。

### 2.2 关键决策 (`DEC-001` ~ `DEC-008`)

| 编号 | 决策 | 原因 | 影响 |
| --- | --- | --- | --- |
| `DEC-001` | 将 `--saber-status-*-soft` 收敛为浅色 `8%` / 暗黑 `13%`（`border` 收敛为 `18% / 22%`），并将 Element `--el-color-{success,warning,danger}-light-9` 同步为 `8% / 13%` | 当前 `12% / 15%` 柔底与 `30%~36%` 边框在白卡与暗黑浮层上仍偏重、塑料感强；收敛后柔底更通透且 WCAG AA（≥ `4.5:1`）对比度反而更高 | `semantic.scss`、`element-bridge.scss`、`tokens.schema.json`、`color-system.test.mjs` |
| `DEC-002` | `StatusTag` 新增 `variant?: 'auto' \| 'minimal' \| 'soft' \| 'category'`（默认 `'auto'`） | 全仓有 227 处 `<status-tag>` 调用点，通过智能默认分流实现零破坏升级：常规态走极简圆点（`minimal`），`danger`/`warning` 自动保留柔底高亮（`soft`），显式 `:dot="false"`（5 处）自动回退 `soft`，分类专用 `category` | `src/components/status-tag/main.vue`、`src/types/primitives.ts` |
| `DEC-003` | `StatusTabs` 未选中统一无框浅灰底、`count === 0`（含 `'0'`）自动隐点降三级灰、选中角标切至 `--saber-accent-soft` + `--saber-accent-text`；全仓 5 处调用方中性页签统一由 `tone: 'info'` 正名为 `tone: 'neutral'` | 避免「全部」「待付款 0」「草稿」「已售出」出现天青蓝或亮彩框噪声，同时选中角标改柔底后可适配 Graphite 暗黑反色而不显厚重 | `src/components/status-tabs/main.vue`、`selfServicePresentation.ts`、`catalogPresentation.ts`、`recharge-orders.vue`、`inventory.vue` |
| `DEC-004` | `InlineHint` 扩展 `tone="neutral" \| "success"`，确立全站 L0–L3 说明与状态横幅四档阶梯；`.el-alert--*.is-light` 升级为 L3（中性外框 + 左侧 `3px` 语义锚线） | 填补“纯文本说明”与“全宽大彩框”之间的空白层，消除“已就绪”刷全屏绿块的现象，同时让阻断提示与 `ElMessage` 视觉同源 | `src/components/inline-hint/main.vue`、`element-bridge.scss` |
| `DEC-005` | `ENTRY_SOURCE_META`（`selfServicePresentation.ts`）除异常冻结 `REFUND_HOLD`（`warning`）外全部正名为中性分类语义；流水表/详情中以无点中性灰分类标签呈现 | `商品购买` 原本被标为 `warning` 琥珀黄，与右侧红绿变动金额严重撞色；分类≠状态，让视觉焦点回归 `--saber-delta-*` | `selfServicePresentation.ts`、`my-assets.vue`、`ledger.vue`、`asset.vue` |
| `DEC-006` | `orders-list.vue` 个人订单表格执行链接降噪：订单号常态 `--saber-text-primary` 等宽字、hover `--saber-accent-text` + 下划线；行尾操作仅首动作主色，其余次动作中性次级色 | 避免表格左侧与右侧整列蓝字造成高链接密度 | `src/views/commerce/components/orders-list.vue` |
| `DEC-007` | `payment-settings.vue` + `payment-configuration.vue` + `promo-codes.vue` 去绿块与页头极简收敛：移除 `payment-settings.vue` 与 `promo-codes.vue` 页头“反向开关/橙红告警”按钮；在 `payment-configuration.vue`「充值档位与限额」Tab 顶部增设对称「开放余额充值」开关卡片（复用 `changeCheckoutAvailability`），在 `promo-codes.vue` `#status` 插槽增设紧凑联排总开关 `<el-switch>`（复用 `handleToggleMasterSwitch`）；保留全仓列表快捷筛选圆角胶囊（不改为 `<el-segmented>`） | 用户确认「精简移除」页头反向开关与「保留胶囊筛选」；既消除同屏 7 处绿面与页头焦虑按钮，又保证充值总开关与促销总开关同级可控 | `payment-settings.vue`、`payment-configuration.vue`、`promo-codes.vue`、`my-orders.vue`、`ledger.vue`、`asset.vue` |
| `DEC-008` | 全仓统一对齐与边界隔离：将工作台/收件箱/商品目录/促销中心/我的订阅/菜单权限等全部非主导航业务页同步纳入降噪与“只读 `neutral`”正名；统一 `settings-rail` / `commerce-settings-rail` / `payment-provider-hub` 无框化；**显式不改动系统主导航**（`top-menu.vue`、`sidebar/index.vue`、`tags.vue`）并**豁免 `prompt-version-drawer.vue` 代码 Diff** | 用户确认「全仓设计语言统一」且「胶囊不包含导航栏」；防止只改 3 个样板页导致全局体验割裂，同时保护主导航与代码 Diff 可读性 | `wel/index.vue`、`top-inbox.vue`、`catalog.vue`、`promo-codes.vue`、`vpn/my-subscriptions.vue`、`system/menu.vue`、`settings-rail/main.vue` 等全仓业务页 |

### 2.3 改动范围

| 层级 | 改动内容 | 不涉及内容 |
| --- | --- | --- |
| 主题与全局样式 | `src/styles/theme/semantic.scss`、`src/styles/theme/element-bridge.scss`、`src/styles/theme/tokens.schema.json` | 推翻 7 组主色预设或修改 `primitives.scss` 客观色阶 |
| 类型与公共原语 | `src/types/primitives.ts`、`src/components/status-tag/main.vue`、`src/components/status-tabs/main.vue`、`src/components/inline-hint/main.vue` | `DictTag` / `DisplayLabel` 既有 API 签名 |
| 样板页与横向视图 | `my-orders.vue`、`orders-list.vue`、`my-assets.vue`、`ledger.vue`、`asset.vue`、`selfServicePresentation.ts`、`payment-settings.vue`、`payment-configuration.vue`、`product.vue`、`catalogPresentation.ts`、`recharge-orders.vue`、`inventory.vue`、横向设置/预览/诊断页 | 后端 API 路径、权限码、表单提交逻辑与 `prompt-version-drawer.vue` Diff 样式 |
| 测试与规范资产 | `scripts/color-system.test.mjs`、`scripts/base-components.test.mjs`、`scripts/feedback-primitives.test.mjs`、`scripts/commerce-admin.test.mjs`、`scripts/commerce-unified-payment.test.mjs`、`doc/guide/color-system-guidelines.md`、`Saber/AGENTS.md` | `scripts/style-audit.mjs` 规则引擎重构 |

---

## 3. 总体设计

### 3.1 四层降噪架构图

```mermaid
flowchart TB
    subgraph L1_Tokens["第 1 层：语义 Token 柔化 (semantic.scss + element-bridge.scss)"]
        T1["--saber-status-*-soft: 8% (暗黑 13%)"]
        T2["--saber-status-*-border: 18% (暗黑 22%)"]
        T3["--el-alert.is-light: 中性外框 + 3px 左侧锚线"]
    end

    subgraph L2_Primitives["第 2 层：公共展示原语升级"]
        P1["StatusTag (方案 A): auto / minimal / soft / category"]
        P2["StatusTabs: 零值静默 + 无框灰角标 + 柔主色选中态"]
        P3["InlineHint: 新增 neutral / success 五态 (L1)"]
    end

    subgraph L3_Pages["第 3 层：样板页与全仓横向收口"]
        V1["我的订单: Tab 正名 + 状态圆点 + 链接降噪"]
        V2["余额明细: 交易分类中性化 + 焦点让位金额列"]
        V3["统一支付平台: 点状页头 + L2 摘要栏 + L1 就绪 + L3 缺失锚线"]
        V4["全仓横向: 其余 3 处 StatusTabs + 同类设置/详情绿底条收口"]
    end

    subgraph L4_Guards["第 4 层：单测同步与规范沉淀"]
        G1["5 个自动化测试套件同步 + 100% Schema 校验"]
        G2["color-system-guidelines.md + AGENTS.md 第 8 节"]
    end

    L1_Tokens --> L2_Primitives --> L3_Pages --> L4_Guards
    L1_Tokens --> L4_Guards
```

### 3.2 核心部件职责表

| 文件 / 模块 | 职责 | 输入 | 输出 |
| --- | --- | --- | --- |
| `src/styles/theme/semantic.scss` | 柔化四态 `--saber-status-*-{soft,border}` 明暗混色比 | `primitives.scss` | 全局语义 Token |
| `src/styles/theme/element-bridge.scss` | 对齐 `--el-color-*-light-9` 柔底，升级 `.el-alert--*.is-light` 为 L3 锚线 | `semantic.scss` | Element Plus 桥接样式 |
| `src/styles/theme/tokens.schema.json` | 同步更新 100% 机器可读 W3C Design Tokens | `semantic`/`element-bridge` 变更 | Schema 一致性真源 |
| `src/components/status-tag/main.vue` | 实现方案 A 默认极简圆点、异常柔底、分类胶囊与 `:dot="false"` 回退 | `tone`, `type`, `variant`, `dot`, `effect` | 分层标签视觉 |
| `src/components/status-tabs/main.vue` | 实现零值静默、无框中性角标、柔主色选中态与条件高亮 | `items: StatusTabItem[]` | 低噪声状态页签 |
| `src/components/inline-hint/main.vue` | 提供五态（`neutral/info/success/warning/danger`）无底无框 L1 行内提示 | `tone`, `text`, `actionText` | L1 轻量提示 |
| `src/views/commerce/*` 等业务页 | 落地分类中性化、链接降噪、去绿框去绿条及 L1/L2/L3 提示升级 | 领域状态数据 | 高可读、低噪声业务界面 |

---

## 4. 核心详细设计

### 4.1 Token 柔化参数与 WCAG AA 对比度核验

1. **`semantic.scss` 变更明细**：

| Token | 浅色旧值 | 浅色新值 | 暗黑旧值 | 暗黑新值 | 实测柔底文本对比度（浅 / 暗） |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `--saber-status-success-soft` | `12%` emerald-500 | **`8%`** emerald-500 | `15%` emerald-400 | **`13%`** emerald-400 | **≥ `4.9:1` / ≥ `6.8:1`**（emerald-700 `#047857` / emerald-400 `#34d399`） |
| `--saber-status-success-border` | `30%` emerald-500 | **`18%`** emerald-500 | `34%` emerald-400 | **`22%`** emerald-400 | — |
| `--saber-status-warning-soft` | `12%` amber-500 | **`8%`** amber-500 | `15%` amber-400 | **`13%`** amber-400 | **≥ `4.8:1` / ≥ `7.2:1`**（amber-700 `#b45309` / amber-400 `#fbbf24`） |
| `--saber-status-warning-border` | `34%` amber-500 | **`20%`** amber-500 | `36%` amber-400 | **`22%`** amber-400 | — |
| `--saber-status-danger-soft` | `12%` red-500 | **`8%`** red-500 | `15%` red-400 | **`13%`** red-400 | **≥ `5.3:1` / ≥ `5.6:1`**（red-700 `#b91c1c` / red-400 `#f87171`） |
| `--saber-status-danger-border` | `32%` red-500 | **`18%`** red-500 | `34%` red-400 | **`22%`** red-400 | — |
| `--saber-status-info-soft` | `12%` sky-500 | **`8%`** sky-500 | `15%` sky-400 | **`13%`** sky-400 | **≥ `5.3:1` / ≥ `6.3:1`**（sky-700 `#0369a1` / sky-400 `#38bdf8`） |
| `--saber-status-info-border` | `30%` sky-500 | **`18%`** sky-500 | `34%` sky-400 | **`22%`** sky-400 | — |

2. **`element-bridge.scss` 同步明细**：
   - 将 `:root` 与 `html.dark` 下 `--el-color-{success,warning,danger}-light-9` 混色比由 `10%` / `15%` 对齐为 **`8%`（浅色）/ `13%`（暗黑）**；
   - `.el-alert--{success,warning,danger,info}.is-light` 升级为 L3 规范：
     - `border: 1px solid var(--saber-border);`
     - `border-left: 3px solid var(--saber-status-{role}-dot);`
     - `background-color: var(--saber-status-{role}-soft);`
     - `color: var(--saber-text-primary);`（标题与正文），`.el-alert__description { color: var(--saber-text-secondary); }`，`.el-alert__icon { color: var(--saber-status-{role}-text); }`。
   - **注意**：需同步检查 `color-system.test.mjs` 第 714–716 行（此前校验 `border: 1px solid var(--saber-status-info-border)`）并更新为 L3 锚线断言。

### 4.2 `StatusTag` 方案 A 契约与真值表 (`src/components/status-tag/main.vue`)

1. **Props 扩展（向后兼容）**：
   - 新增 `StatusTagVariant = 'auto' | 'minimal' | 'soft' | 'category'`（定义于 `src/types/primitives.ts`）；
   - `StatusTagProps` 新增 `variant?: StatusTagVariant`（默认 `'auto'`）。
2. **渲染真值表**：

| `variant` | `effect` | `dot` | `resolvedTone` | 实际解析变体 | 背景 / 边框 / 圆点 / 文字 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `'auto'` | `'plain'` | 任意 | 任意 | `plain` | `transparent` / `1px solid var(--status-border)` / 按 `dot` 显隐 / `--status-text` |
| `'auto'` | `'light'` | `false` | 任意 | `soft`（兜底胶囊） | `var(--status-bg)` / `transparent` / 无点 / `--status-text` |
| `'auto'` | `'light'` | `true` | `'danger' \| 'warning'` | `soft`（告警保留柔底） | `var(--status-bg)` / `transparent` / `6px` 语义圆点 / `--status-text` |
| `'auto'` | `'light'` | `true` | `'success' \| 'info' \| 'primary' \| 'neutral'` | **`minimal`（方案 A）** | **`transparent` / `0` 边框 / `padding: 0` / `6px` 语义圆点 / `--saber-text-primary`**（`neutral` 用 `--saber-text-secondary`） |
| `'minimal'` | 任意 | 任意 | 任意 | `minimal` | `transparent` / `0` 边框 / `6px` 语义圆点 / `--saber-text-primary` |
| `'soft'` | 任意 | 任意 | 任意 | `soft` | `var(--status-bg)` / `1px solid transparent` / 按 `dot` 显隐 / `--status-text` |
| `'category'` | 任意 | 任意 | 任意 | `category` | `--saber-surface-muted` / `1px solid var(--saber-border)` / **强制无圆点** / `--saber-text-secondary` |

### 4.3 `StatusTabs` 零值静默与全仓 5 处调用方修订 (`src/components/status-tabs/main.vue`)

1. **组件内部逻辑**：
   - 新增辅助判定 `isZeroCount(tab)`：`tab.count === 0 || tab.count === '0'`；
   - `showDot(tab)`：若 `isZeroCount(tab)` 直接返回 `false`；否则沿用 `tab.dot === false ? false : Boolean(tab.dot || (tab.tone && tab.tone !== 'neutral'))`；
   - 角标样式矩阵：
     - **未选中常态**：`background: var(--saber-surface-subtle)`、`border: 1px solid transparent`、`color: var(--saber-text-secondary)`（`isZeroCount` 时降为 `var(--saber-text-tertiary)`）；
     - **选中激活态（`.is-active`）**：`background: var(--saber-accent-soft)`、`border-color: transparent`、`color: var(--saber-accent-text)`、`font-weight: 600`（不再使用全实心 `--el-color-primary` 块）；
     - **未选中高亮（`.is-highlight:not(.is-active)` 且 `!isZeroCount`）**：仅此时消费 `var(--saber-status-{tone}-soft)` + `var(--saber-status-{tone}-text)`（无硬边框）。
2. **全仓 5 处调用方修订表**：

| 文件 | 函数 / 计算属性 | 原 `tone` 误用 | 修订后 `tone` 与 `highlight` |
| :--- | :--- | :--- | :--- |
| `selfServicePresentation.ts` | `toBuyerOrderStatusTabs` | `ALL`=`'info'`、`DIRECT`(0)=`'info'`、`IN_PROGRESS`=`'primary'` | `ALL`=`'neutral'`、`DIRECT`=`hasUnpaid ? 'warning' : 'neutral'`、`IN_PROGRESS`=`'primary'`（`dot: (inProgressCount ?? 0) > 0`）、`NOT_DELIVERED` 加 `highlight: (counts?.not_delivered ?? 0) > 0` |
| `selfServicePresentation.ts` | `buildOrderStatusTabs` / `toOrderStatusTabs` | `ALL`=`'info'`、`DISPATCH_PENDING`=`'info'`、`badgeType` 逻辑混用 | `ALL`=`'neutral'`、`DISPATCH_PENDING`=`'neutral'`、`UNCERTAIN` 加 `highlight: (counts?.uncertain ?? 0) > 0`、`NOT_DELIVERED` 加 `highlight: (counts?.not_delivered ?? 0) > 0` |
| `catalogPresentation.ts` | `buildProductStatusTabs` / `toProductStatusTabs` | `all`=`'info'`、`draft(1)`=`'info'`、`alert(0)`=`'info'` | `all`=`'neutral'`、`draft(1)`=`'neutral'`、`alert`=`hasAlert ? 'danger' : 'neutral'` |
| `recharge-orders.vue` | `sceneFilterItems` | `ALL`=`'info'`、`DIRECT_PURCHASE`=`'info'` | `ALL`=`'neutral'`、`DIRECT_PURCHASE`=`'primary'`（或 `'neutral'`）、`FALLBACK` 保持 `warning` + `highlight: fallbackCount > 0` |
| `inventory.vue` | `cardStatusTabItems` | `all`=`'info'`、`sold(2)`=`'info'` | `all`=`'neutral'`、`sold(2)`=`'neutral'`、`disabled(3)`=`'warning'`（且由 `StatusTabs` 对 `0` 值自动静默） |

### 4.4 `InlineHint` 五态与 L0–L3 说明/横幅阶梯

1. **`src/components/inline-hint/main.vue`**：
   - `InlineHintTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger'`；
   - `iconMap` 补充 `neutral: InfoFilled`、`success: CircleCheckFilled`；
   - CSS 补充 `.inline-hint--neutral`（`--inline-hint-icon-color: var(--saber-text-tertiary)`）与 `.inline-hint--success`（`--inline-hint-icon-color: var(--saber-status-success-text)`），两者正文均保持 `color: var(--saber-text-secondary)`，完全无底无框。
2. **L0–L3 说明与横幅阶梯**：
   - **L0**：常规次级说明文字，无底无框无图标；
   - **L1**：`<inline-hint tone="neutral|info|success|warning|danger" />`，无底无框 + `14px` 图标；
   - **L2**：中性状态摘要栏（`--saber-surface` 或 `--saber-surface-muted` + `1px solid var(--saber-border)` + 左侧小图标锚点，内部子标签统一中性灰）；
   - **L3**：阻断/警示横幅（`1px solid var(--saber-border)` + 左侧 `3px` 语义锚线 + `8%/13%` 极轻柔底，`<el-alert is-light>` 与各模块待配置/失败警示块统一对齐）。

### 4.5 样板页与横向页面改造明细

1. **我的订单（`orders-list.vue`）**：
   - 个人模式表格订单号按钮新增类 `.order-no-link--quiet`（常态 `color: var(--saber-text-primary)`，hover/focus-visible 切为 `var(--saber-accent-text)` + 下划线）；
   - 个人模式操作列突出首个主动作（`type="primary" link`），其余「再次购买」「详情」等次动作增加柔和次级样式（常态 `--saber-text-secondary`，hover `--saber-accent-text`）。
2. **余额明细（`selfServicePresentation.ts`、`my-assets.vue`、`ledger.vue`、`asset.vue`）**：
   - `ENTRY_SOURCE_META` 中常规交易类型（`RECHARGE`、`DIRECT_PAY`、`REFUND_RELEASE`、`REDEMPTION`、`MANUAL`、`REVERSAL`）将 `tagType` 统一正名为 `'info'`（表达中性分类），仅 `REFUND_HOLD` 保留 `'warning'`；
   - 在 `my-assets.vue`（桌面表格与移动端卡片）和 `asset.vue` 中，对非 `REFUND_HOLD` 的来源 `<status-tag>` 传入 `variant="category"`（无点中性灰微胶囊）；在 `ledger.vue`（151 行）将 `<el-tag :type="entrySourceMeta(...).tagType" effect="light">` 替换为 `<status-tag :variant="row.source_type === 'REFUND_HOLD' ? 'soft' : 'category'" :tone="entrySourceMeta(row.source_type).tagType" :label="entrySourceMeta(row.source_type).label" />`（兼容其 `isFallbackDirectEntry` 保留 `warning`）。
3. **统一支付平台（`payment-settings.vue`、`payment-configuration.vue`）**：
   - `payment-settings.vue`：
     - `#status` 插槽：将 3 枚绿色 `<el-tag>` 替换为紧凑点状状态摘要条 `.payment-settings-status-summary`（`background: var(--saber-surface); border: 1px solid var(--saber-border);` + 3 个 `6px` 语义微点 + `--saber-text-secondary` 文案）；
     - `#actions` 插槽：按 `ITEM-001` / `DEC-007` 最终拍板，精简移除「开启/关闭商品直付」「开放/暂停余额充值」等页头反向开关按钮，仅保留「买家收银台预览」与「刷新最新状态」；同时在 `payment-configuration.vue` 的 `pricing`（「充值档位与限额」）Tab 顶部增设对称的 **「开放余额充值」独立开关卡片**（复用 `changeCheckoutAvailability` 与 `confirmAction` 二次确认，以及只读/就绪/并发锁保护）。
   - `payment-configuration.vue`：
     - 移除 `.launch-wizard--ready` 与 `.direct-pay-card--open` 的绿色外框，保持 `--saber-border`；
     - `.launch-wizard__compact-bar` 改为 L2 中性状态摘要栏（去掉 `--saber-pay-success-soft` 整条绿底，仅保留左侧 `.launch-wizard__status-badge--ok` 微绿底图标；`.launch-wizard__enc-pill--ok` 改为中性灰表面 `--saber-surface-muted` + `1px solid var(--saber-border)` + `6px` 绿点 + `--saber-text-secondary` 文字，彻底消除绿中套绿）；
     - 「商品在线直付」卡片：标题旁将 `<el-tag :type="... ? 'success' : 'info'" round>` 替换为 `<status-tag :tone="settings.direct_pay_enabled ? 'success' : 'neutral'" :label="..." />`；卡片底部就绪提示 `.direct-pay-card__readiness--ready` 替换为 L1 `<inline-hint tone="success" :text="t('commerce.payment.directPay.readyHint')" />`（加细顶部分隔线）；未就绪提示 `.direct-pay-card__readiness--pending` 对齐 L3（`border: 1px solid var(--saber-border); border-left: 3px solid var(--saber-status-warning-dot); background: var(--saber-status-warning-soft);`）。
4. **全仓横向同类横幅收口清单（显式豁免 `prompt-version-drawer.vue`）**：
   - `payment-routing-panel.vue`、`order-detail-drawer.vue`、`shop-redemption-modal.vue`、`commerce-stock-display.vue`、`commerce-sales-switches.vue`、`commerce-exchange-policy.vue`、`commerce-shelf-display.vue`、`mail-diagnostic-dialog.vue`、`user/info.vue`：将其中「全部已配置 / 正常开启 / 校验通过 / 邮箱已绑定」等**常态就绪横幅/外框**降噪为 L1 `<inline-hint tone="success" />` 或 L2 中性表面（取消绿色边框与全宽绿底），告警/失败/阻塞区块统一对齐 L3 `border-left: 3px solid var(--saber-status-*-dot)` + 中性外框 + `8%/13%` 柔底。

### 4.6 既有自动化测试影响清单与同步策略

| 测试文件 | 受影响断言位置 | 改造原因与更新策略 |
| :--- | :--- | :--- |
| `scripts/color-system.test.mjs` | 第 601–659 行柔底混色校验、第 714–716 行 `.el-alert--info.is-light` 边框校验 | 同步柔底 `8%/13%` 与边框 `18%/22%` 基准验证（继续断言全部 ≥ `4.5:1`）；更新 `.el-alert--info.is-light` 断言为 L3 中性框 + `border-left: 3px solid var(--saber-status-info-dot)` |
| `scripts/base-components.test.mjs` | 第 220–226 行 `StatusTag` 测试、第 285+ 行 `StatusTabs` 测试 | 增补 `variant`（`auto`/`minimal`/`soft`/`category`）与 `:dot="false"` 回退断言；增补 `StatusTabs` 零值 `'0'`/`0` 隐点与中立角标断言 |
| `scripts/feedback-primitives.test.mjs` | 第 418–448 行 `InlineHint` 测试 | 扩展断言 `tone="neutral"` 与 `tone="success"` 的图标与无底无框样式 |
| `scripts/commerce-admin.test.mjs` | 第 982–983 行 `entrySourceMeta('MANUAL').tagType` | 原断言 `entrySourceMeta('MANUAL').tagType === 'primary'`，随分类中性化更新为 `'info'`，并补充 `REFUND_HOLD` 保留 `'warning'` 断言 |
| `scripts/commerce-unified-payment.test.mjs` | 第 784–830 行 `toBuyerOrderStatusTabs`、第 907–965 行 `payment-settings.vue` / `payment-configuration.vue` | 同步 `toBuyerOrderStatusTabs` 中 `ALL` / 零值 `DIRECT` 返回 `'neutral'`、`NOT_DELIVERED` 有计数时 `highlight: true`；同步页头移除「关闭商品直付 / 暂停余额充值」按钮且在 `payment-configuration.vue` 增设「开放余额充值」开关卡片断言 |
| `scripts/commerce-promo.test.mjs` | `promo-codes.vue` `#status` 联排总开关与 `catalog.vue` 状态徽标断言 | 同步移除页头反向开关按钮、校验 `#status` 联排总开关与精简点状状态摘要 |

---

## 5. 工单拆解与三波次执行计划 (`FE-01` ~ `FE-08`)

### 5.1 工单总览表

| 工单号 | 波次 | 标题 | 前置依赖 | 预计范围与核心交付 |
| :--- | :---: | :--- | :---: | :--- |
| `FE-01` | Wave 1 | 语义柔底/边框 Token 柔化、`tokens.schema.json` 同步与 L3 Alert 锚线桥接 | 无 | 收敛 `8%/13%` 柔底与 `18%/22%` 边框，升级 `.el-alert--*.is-light` 左侧 `3px` 锚线，同步 W3C Schema |
| `FE-02` | Wave 1 | `StatusTag`（方案 A）、`StatusTabs`（零值静默）、`InlineHint`（五态 L1）与 `SettingsRail` 公共原语升级 | `FE-01` | 升级展示原语与 `primitives.ts` 类型契约，`settings-rail` 徽标去硬边框弱化绿底，兼容既有调用方 |
| `FE-03` | Wave 2 | 买家侧「我的订单」与「余额明细」样板页降噪（保留圆角筛选胶囊） | `FE-02` | `ENTRY_SOURCE_META` 分类中性化、`toBuyerOrderStatusTabs` / `toOrderStatusTabs` 正名、`orders-list` 链接降噪、`my-assets`/`ledger`/`asset` 分类标签迁移、保留快捷筛选圆角胶囊 |
| `FE-04` | Wave 2 | 运营侧「统一支付平台」与「促销中心」去绿块化及页头极简收敛 | `FE-01`, `FE-02` | `payment-settings` 与 `promo-codes` 页头去反向开关；`payment-configuration` 折叠向导 L2 化并在定价 Tab 增设充值开关卡片；`promo-codes` `#status` 内置开关 |
| `FE-05` | Wave 2 | 全仓其余 `StatusTabs` / 绿彩底横幅与非主导航业务页横向统一收敛 | `FE-01`, `FE-02` | 收口 `product`/`catalog`/`recharge-orders`/`inventory` 中性页签，治理 14 处多余绿彩条、`wel`/`top-inbox`/`vpn`/`menu` 与全仓“只读”中性化（不动主导航与 Diff） |
| `FE-06` | Wave 2 | 全仓其余高频状态 `<el-tag>` / `commerce-settings-rail` / `payment-provider-hub` 统一收敛为 `<status-tag>` 与无框状态组 | `FE-02`, `FE-05` | 将全仓业务页状态型 `<el-tag>` 收口为 `<status-tag>` 方案 A 极简圆点体系，`SettingsRail` 家族对齐统一无框轻底规范 |
| `FE-07` | Wave 3 | 自动化测试套件同步、《色彩管理规范指南》与 `AGENTS.md` 规范更新 | `FE-01`~`FE-06` | 同步更新 6+ 个测试文件断言、补充方案 A / L0–L3 / 不动主导航与保留筛选胶囊等文档规范 |
| `FE-08` | Wave 3 | 全仓工程门禁验收、文档闭环与真机手工验收清单输出 | `FE-07` | 运行 `pnpm run check && pnpm run build`，回填 `REQ-2026-054` 三件套文档与 `requirements-index.md` |

---

### 5.2 各工单执行卡片

#### 工单 `FE-01`（Wave 1）：语义柔底/边框 Token 柔化、`tokens.schema.json` 同步与 L3 Alert 锚线桥接
- **目标**：收敛状态柔底与边框视觉权重，建立统一 L3 锚线型 `.el-alert.is-light` 皮肤并保持 100% Schema 一致性。
- **前置依赖**：无
- **涉及文件**：
  - 修改：`src/styles/theme/semantic.scss`、`src/styles/theme/element-bridge.scss`、`src/styles/theme/tokens.schema.json`
- **关键改动说明**：
  1. 修改 `semantic.scss` 中浅色与 `html.dark` 的 `--saber-status-{success,warning,danger,info}-{soft,border}` 至 `8% / 13%` 与 `18%~20% / 22%`；
  2. 修改 `element-bridge.scss` 中 `--el-color-{success,warning,danger}-light-9` 混色比对齐 `8% / 13%`，并将 `.el-alert--{success,warning,danger,info}.is-light` 改写为中性框 + 左侧 `3px` 语义锚线 + 中性高对比文字；
  3. 同步更新 `tokens.schema.json` 对应叶子节点值，保证与 SCSS 双向零差异。
- **验证命令与 DoD**：
  - `pnpm run style-audit` 退出码 `0`；
  - `color-system.test.mjs` Schema 100% 双向一致检查通过（仅待同步 `FE-06` 更新单测中的柔底期望注释/Alert 边框断言）。

#### 工单 `FE-02`（Wave 1）：`StatusTag`（方案 A）、`StatusTabs`（零值静默）、`InlineHint`（五态 L1）与 `SettingsRail` 公共原语升级
- **目标**：在公共原语层完成方案 A 极简圆点、Tab 零值静默、L1 五态与 `SettingsRail` 徽标去边框无框化基础能力建设。
- **前置依赖**：`FE-01`
- **涉及文件**：
  - 修改：`src/types/primitives.ts`、`src/components/status-tag/main.vue`、`src/components/status-tabs/main.vue`、`src/components/inline-hint/main.vue`、`src/components/settings-rail/main.vue`
- **关键改动说明**：
  1. `primitives.ts` 导出 `StatusTagVariant = 'auto' | 'minimal' | 'soft' | 'category'`；
  2. `status-tag/main.vue` 增加 `variant` prop，实现 4.2 节真值表分流逻辑，确保常规态极简圆点无底无框、异常态保留柔底、`:dot="false"` 自动兜底 `soft`、`category` 强制中性灰无点；
  3. `status-tabs/main.vue` 实现 `isZeroCount` 零值隐点降三级灰、未选中无框浅灰角标、选中 `--saber-accent-soft` + `--saber-accent-text`；
  4. `inline-hint/main.vue` 新增 `'neutral'` 与 `'success'` 两种无底无框轻量态；
  5. `settings-rail/main.vue` 将 `.settings-rail__pill` 全部改为无硬边框（`border-color: transparent`），其中 `.settings-rail__pill--success` 收敛为中性浅灰底 `--saber-surface-muted` 配 `--saber-status-success-text`。
- **验证命令与 DoD**：
  - `pnpm run type-check && pnpm run style-audit` 通过，0 `UI020`/`UI022`/`UI023` 违规。

#### 工单 `FE-03`（Wave 2）：买家侧「我的订单」与「余额明细」样板页降噪（保留圆角筛选胶囊）
- **目标**：彻底治理截图 1（「我的订单」）与截图 2（「余额明细」）的贴纸墙、分类撞色与链接过载问题，同时保留现代化列表快捷筛选圆角胶囊。
- **前置依赖**：`FE-02`
- **涉及文件**：
  - 修改：`src/views/commerce/selfServicePresentation.ts`、`src/views/commerce/components/orders-list.vue`、`src/views/commerce/my-assets.vue`、`src/views/commerce/components/ledger.vue`、`src/views/commerce/components/asset.vue`
- **关键改动说明**：
  1. `selfServicePresentation.ts`：修正 `toBuyerOrderStatusTabs` 与 `buildOrderStatusTabs`/`toOrderStatusTabs` 的 `'neutral'` 色调与 `highlight`；将 `ENTRY_SOURCE_META` 中非冻结类来源统一正名为 `'info'`；
  2. `orders-list.vue`：个人模式订单号改为常态 `--saber-text-primary` 等宽字、hover `--saber-accent-text`；操作列次要按钮（非首动作）弱化为中性灰 hover 变蓝；保留顶部时间范围圆角筛选胶囊；
  3. `my-assets.vue`、`ledger.vue`、`asset.vue`：非 `REFUND_HOLD` 的交易来源统一使用 `<status-tag variant="category" ... />` 呈现，红/绿焦点完整让位给金额列；保留「全部 / 收入 / 支出」圆角筛选胶囊。
- **验证命令与 DoD**：
  - `pnpm run type-check && pnpm run style-audit && pnpm run i18n-audit` 通过；
  - 「我的订单」无零值亮蓝框、「余额明细」类型列无红黄绿碰撞。

#### 工单 `FE-04`（Wave 2）：运营侧「统一支付平台」与「促销中心」去绿块化及页头极简收敛
- **目标**：彻底消除截图 3（「统一支付平台」）同屏 7 处绿色表面、绿中套绿与页头橙框焦虑，并同步精简「促销中心」页头反向开关与状态摘要。
- **前置依赖**：`FE-01`, `FE-02`
- **涉及文件**：
  - 修改：`src/views/commerce/payment-settings.vue`、`src/views/commerce/components/payment-configuration.vue`、`src/views/commerce/promo-codes.vue`
- **关键改动说明**：
  1. `payment-settings.vue`：`#status` 3 枚绿色 `<el-tag>` 收敛为紧凑点状状态摘要条；`#actions` 移除「关闭商品直付 / 暂停余额充值」等反向开关按钮，仅保留「买家收银台预览」与「刷新最新状态」；
  2. `payment-configuration.vue`：移除 `.launch-wizard--ready` / `.direct-pay-card--open` 绿框；折叠向导条改用 L2 中性摘要栏且内部 `AES-256-GCM` 徽标改中性灰+小绿点；直付卡片底部就绪提示改为 `<inline-hint tone="success" />`（L1），缺失提示对齐 L3 左侧 `3px` 琥珀锚线；在「充值档位与限额」Tab 顶部增设对称「开放余额充值」开关卡片（复用 `changeCheckoutAvailability`）；
  3. `promo-codes.vue`：移除 `#actions` 反向总开关橙/绿按钮，在 `#status` 联排保留精简状态点与 `<el-switch>` 总开关（复用 `handleToggleMasterSwitch`）。
- **验证命令与 DoD**：
  - `pnpm run type-check && pnpm run style-audit` 通过；
  - 支付平台就绪态无全宽绿底横幅、无绿中套绿、无绿色外框，页头无反向开关警告按钮。

#### 工单 `FE-05`（Wave 2）：全仓其余 `StatusTabs` 调用方、绿/彩底横幅与非主导航业务页横向收口
- **目标**：将降噪标准统一扩展至商品、库存、充值订单、工作台、收件箱、订阅、菜单权限及全仓同类设置/详情绿底横幅页面，保证全站体验一致（显式不改动系统主导航与代码 Diff）。
- **前置依赖**：`FE-01`, `FE-02`
- **涉及文件**：
  - 修改：`src/views/commerce/catalogPresentation.ts`、`src/views/commerce/components/recharge-orders.vue`、`src/views/commerce/inventory.vue`、`src/views/commerce/components/payment-routing-panel.vue`、`src/views/commerce/components/order-detail-drawer.vue`、`src/views/commerce/components/shop-redemption-modal.vue`、`src/views/commerce/components/commerce-stock-display.vue`、`src/views/commerce/components/commerce-sales-switches.vue`、`src/views/commerce/components/commerce-exchange-policy.vue`、`src/views/commerce/components/commerce-shelf-display.vue`、`src/views/system/components/mail-diagnostic-dialog.vue`、`src/views/user/info.vue`、`src/views/wel/index.vue`、`src/page/index/top/top-inbox.vue`、`src/views/vpn/my-subscriptions.vue`、`src/views/system/menu.vue`、`src/views/commerce/catalog.vue`
- **关键改动说明**：
  1. 修正 `catalogPresentation.ts`、`recharge-orders.vue`、`inventory.vue` 的 `StatusTabs` 中性 `tone: 'neutral'`；
  2. 清理 14 处“正常/已开启/校验通过/邮箱已绑定”类大绿框或大绿底，转为 L1 `<inline-hint>` 或 L2 中性表面，告警/失败/阻塞区块统一对齐 L3 左侧 `3px` 锚线；
  3. 同步治理 `wel/index.vue`、`top-inbox.vue`、`vpn/my-subscriptions.vue`、`system/menu.vue`、`catalog.vue` 及全仓 `#status` 中的「只读 / 预设 / 只读视图」标签为 `neutral`，保留所有列表快捷筛选圆角胶囊；
  4. **显式豁免** `prompt-version-drawer.vue` 代码 Diff 行底色与 `top-menu.vue` / `sidebar/index.vue` / `tags.vue` 系统主导航。
- **验证命令与 DoD**：
  - `pnpm run type-check && pnpm run style-audit` 通过，全仓所有 `StatusTabs` 中性项已正名。

#### 工单 `FE-06`（Wave 2）：全仓其余业务状态 `<el-tag>`、`commerce-settings-rail` 与 `payment-provider-hub` 统一收敛
- **目标**：全仓剩余非中立状态型 `<el-tag>` 收口为 `<status-tag>` 方案 A 极简圆点体系，并同步统一 `commerce-settings-rail` 与 `payment-provider-hub` 胶囊无框规范。
- **前置依赖**：`FE-02`, `FE-05`
- **涉及文件**：
  - 修改：共 **33 个文件**——① 侧栏与服务商无框对齐（2 文件）：`commerce-settings-rail.vue`、`payment-provider-hub.vue`；② 剩余业务状态 `<el-tag>` 迁 `<status-tag>` 与分类中性化（22 文件）：`payment-pricing-panel.vue`、`payment-webhooks-panel.vue`、`product-health-cell.vue`、`product-card-grid.vue`、`product-sku-editor-list.vue`、`product-sku-expand.vue`、`card-use-workspace.vue`、`card-import-dialog.vue`、`promo-campaign-drawer.vue`、`refund-review-list.vue`、`refund-review-drawer.vue`、`shop-product-card.vue`、`payment-buyer-preview.vue`、`vpn/components/account-records.vue`、`commerce/settings.vue`、`direct-purchase-list.vue`、`product-editor-drawer.vue`、`product-editor-display-section.vue`、`card-format-editor.vue`、`promo-campaign-dialog.vue`、`vpn/panel.vue`、`vpn/plans.vue`；③ 剩余 `#status` / 面板头「只读 / 系统默认」正名与字典分类收敛（9 文件）：`authority/datascope.vue`、`system/mail.vue`、`vpn/settings.vue`、`authority/role.vue`、`system/components/mail-brand-panel.vue`、`system/components/mail-template-panel.vue`、`vpn/components/panel-plan-bindings.vue`、`resource/attach.vue`、`system/dict.vue`
- **关键改动说明**：
  1. 全仓剩余业务状态 `<el-tag>` 统一收口为 `<status-tag>`（方案 A），交付类型/来源/字段元数据等非状态分类标签统一 `variant="category"` 或中性 `info`，保留可关闭芯片、充值/促销赠金折扣及导航计数徽标；
  2. `commerce-settings-rail.vue` 与 `payment-provider-hub.vue` 状态徽标对齐 `SettingsRail` 无硬边框与轻灰底绿字标准；
  3. **实际收敛统计**：共完成 **33 个文件**改造，全仓复扫（`src/views/**`，排除豁免的 `prompt-version-drawer.vue`）剩余非 `neutral`「只读」标签已归 **`0` 处**。
- **验证命令与 DoD**：
  - `pnpm run type-check && pnpm run style-audit` 通过；全仓非导航业务状态视觉密度达成一致。

#### 工单 `FE-07`（Wave 3）：自动化测试套件同步、《色彩管理规范指南》与 `AGENTS.md` 规范更新
- **目标**：同步测试基线并沉淀长效设计规范，确保方案 A、四档阶梯、不动主导航与保留筛选胶囊等约定长期防回流。
- **前置依赖**：`FE-01`~`FE-06`
- **涉及文件**：
  - 修改：`scripts/color-system.test.mjs`、`scripts/base-components.test.mjs`、`scripts/feedback-primitives.test.mjs`、`scripts/commerce-admin.test.mjs`、`scripts/commerce-unified-payment.test.mjs`、`scripts/commerce-promo.test.mjs`、`doc/guide/color-system-guidelines.md`、`d:\workspace\project\Saber\AGENTS.md`
- **关键改动说明**：
  1. 按 4.6 节清单同步并扩展测试文件断言；
  2. 在 `doc/guide/color-system-guidelines.md` 增补「标签 4 类职责分工（方案 A）」「L0–L3 说明提示阶梯」「分类≠状态与禁止彩中套彩」及柔化后 Token 参数表；
  3. 同步精简补充 `Saber/AGENTS.md` 第 6.1 / 8 节对应公共展示原语说明。
- **验证命令与 DoD**：
  - `pnpm run test` 全量通过（0 失败 / 0 跳过）；文档相对链接有效。

#### 工单 `FE-08`（Wave 3）：全仓工程门禁验收、文档闭环与真机手工验收清单输出
- **目标**：完成全套构建与自动化门禁检查，回填三件套文档实测结果与状态。
- **前置依赖**：`FE-07`
- **涉及文件**：
  - 修改：`doc/requirements/REQ-2026-054-semantic-visual-hierarchy-and-denoising.md`、`doc/design/DESIGN-REQ-2026-054-semantic-visual-hierarchy-and-denoising.md`、`doc/test/TEST-REQ-2026-054-semantic-visual-hierarchy-and-denoising.md`、`doc/requirements-index.md`
- **关键改动说明**：
  1. 依次运行 `pnpm run check && pnpm run build` 与 `node scripts/style-audit.mjs --report`；
  2. 将自动化检查实测结果回填至 `TEST-REQ-2026-054`，更新文档版本为 `1.0`、索引状态为「已完成（待真机目视复核）」。
- **验证命令与 DoD**：
  - `pnpm run check && pnpm run build` 退出码 `0`。

---

## 6. 风险、安全与回滚策略

### 6.1 风险与缓解措施

| 编号 | 类型 | 内容 | 负责人 | 缓解措施 |
| --- | --- | --- | --- | --- |
| `RISK-001` | 视觉兼容性 | `StatusTag` 默认切为方案 A 无底无框后，局部紧邻深浅交替表格或无圆点位置可能辨识度下降 | 前端负责人 | 为 `:dot="false"` 提供 `auto -> soft` 自动回退；对异常 `danger`/`warning` 保留 `soft` 轻柔底 |
| `RISK-002` | 门禁回归 | 修改 `semantic.scss` 与 `element-bridge.scss` 混色比可能影响 `color-system.test.mjs` 既有对比度与 `tokens.schema.json` 100% 双向校验 | 前端负责人 | `FE-01` 同步更新 `tokens.schema.json`，`FE-06` 严格复算浅/暗与 7 预设 WCAG AA（≥ `4.5:1`），绝不降低门禁标准 |
| `RISK-003` | 单测兼容 | `ITEM-001` 精简移除支付与促销页头反向开关按钮会改变 `payment-settings.vue` / `promo-codes.vue` 模板契约 | 前端/测试负责人 | 已闭环：`FE-04` 已完成页头精简与对称开关下沉，`FE-07` 已同步更新 `commerce-unified-payment.test.mjs`、`commerce-admin.test.mjs` 与 `commerce-promo.test.mjs` 全部通过 |

### 6.2 发布与回滚策略

- **发布**：纯前端静态资源与样式改动，无后端接口、环境变量或数据库迁移顺序依赖。
- **回滚**：Wave 1（底座与原语）、Wave 2（页面降噪）、Wave 3（单测与文档）职责隔离，可按工单提交粒度逐个 `git revert` 安全回滚至 `REQ-2026-053` 基线。

---

## 7. 变更记录

| 日期 | 版本 | 变更内容 | 原因 | 影响 | 修改人 |
| --- | --- | --- | --- | --- | --- |
| `2026-12-07` | `0.1` | 初稿：完成 Token 柔化、`StatusTag` 方案 A、`StatusTabs` 零值静默、`InlineHint` 五态、L0–L3 阶梯、三大样板页与横向收口详设及 `FE-01`~`FE-07` 三波次工单拆解 | 启动 `REQ-2026-054` Wave 0 技术设计与任务规划 | `Saber` 主题、公共原语、业务视图、测试与规范文档 | Antigravity |
| `2026-12-07` | `0.2` | 确认 `ITEM-001` 精简移除页头反向开关并迁移至定价 Tab / `promo-codes` `#status` 联排开关；扩展全仓业务页统一范围（不动主导航与 Diff，保留圆角筛选胶囊）；拆分扩充 `FE-01`~`FE-08` 与 `settings-rail` 无框化 | 同步用户对全仓范围、筛选胶囊与页头极简收敛的最终决策 | `REQ`/`DESIGN`/`TEST`/`requirements-index` 全链路对齐 | Antigravity |
| `2026-12-07` | `1.0` | 修正 §4.5 第 3 项与 `RISK-003` 残留的 `ITEM-001` 旧描述以与 v0.2 实际落地对齐；回填 `FE-06` 实际收敛清单（33 文件、剩余非 `neutral` 只读标签 0 处）；全仓 `FE-01`~`FE-08` 自动化门禁闭环，状态更新为「已完成（待真机目视复核）」 | 完成 Wave 1–3 实现与工程验收闭环 | `DESIGN-REQ-2026-054` 及关联三件套文档 | Antigravity |
