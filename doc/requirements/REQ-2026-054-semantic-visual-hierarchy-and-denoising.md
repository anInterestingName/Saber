# 界面标签、说明与状态视觉降噪体系升级需求文档（方案 A）

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 需求名称 | 界面标签、说明与状态视觉降噪体系升级（方案 A · 极简圆点与四档提示阶梯） |
| 需求编号 | `REQ-2026-054` |
| 文档版本 | `1.0` |
| 所属模块 | Saber 语义 Token 柔化（`src/styles/theme`）、核心展示原语（`StatusTag` / `StatusTabs` / `InlineHint` / `SettingsRail`）、买家与运营样板页（我的订单 / 余额明细 / 统一支付平台）、全仓门面与状态提示拉齐（`wel` / `top-inbox` / `catalog` / `promo-codes` / `system/menu` 等）及自动化门禁 |
| 目标版本/迭代 | Saber 5.x / 色彩体系三期（承接 [REQ-2026-052](REQ-2026-052-color-system-upgrade.md) 与 [REQ-2026-053](REQ-2026-053-color-governance-and-component-standardization.md)，`FE-01`~`FE-08` 已全部实现并通过工程自动化门禁，待真机目视复核） |
| 文档状态 | 已完成（待真机目视复核） |
| 产品负责人 | Antigravity |
| 技术负责人 | Antigravity |
| 创建日期 | `2026-12-07` |
| 最后更新日期 | `2026-12-07` |
| 关联事项 | 前置基线：[REQ-2026-052](REQ-2026-052-color-system-upgrade.md) · [REQ-2026-053](REQ-2026-053-color-governance-and-component-standardization.md) · 数据库设计：不涉及 · [详细设计](../design/DESIGN-REQ-2026-054-semantic-visual-hierarchy-and-denoising.md) · [测试文档](../test/TEST-REQ-2026-054-semantic-visual-hierarchy-and-denoising.md) · [色彩管理规范指南](../guide/color-system-guidelines.md) · [需求索引](../requirements-index.md) |

---

## 2. 摘要与目标

### 2.1 摘要

[REQ-2026-052](REQ-2026-052-color-system-upgrade.md) 与 [REQ-2026-053](REQ-2026-053-color-governance-and-component-standardization.md) 已完成 Saber 底层色板、三角色分流（Neutral / Sky Info / Primary）与弹层控件标准化，但在真实业务界面（如「我的订单」「余额明细」「统一支付平台」）走查及交互原型比选后，仍暴露出 **4 类影响界面高级感与扫视效率的视觉噪声问题**，现已确认采用主流极简方案（**方案 A · 极简圆点**）进行系统性视觉降噪升级：

1. **`StatusTag` 四重染色叠加（全仓 227 处）**：默认同时开启 `12%` 彩底 + `30%~34%` 饱和彩框 + `6px` 彩点 + 彩色文字，导致表格里连续多行“已完成 / 已续期 / 启用”变成高噪声贴纸墙，反而淹没了真正需要处理的异常单。
2. **业务分类与风险状态混用**：如 `my-assets.vue`、`ledger.vue`、`asset.vue` 通过 `entrySourceMeta` 将高频常规的「商品购买」映射为 `warning` 琥珀黄警告贴纸、将「人工调整」映射为 `primary` 蓝、将「充值到账」映射为 `success` 绿，与右侧「变动金额」红绿正负号严重撞色。
3. **运营设置页“正常态过度欢呼”与彩中套彩**：以 `payment-settings.vue` + `payment-configuration.vue` 为代表，页头连挂 3 枚绿色胶囊、右上角常驻 2 个橙黄警告按钮；下方折叠向导栏刷成全宽薄荷绿底绿框且内部再嵌绿底绿框绿点徽标（绿中套绿）；「商品在线直付」开启后又叠绿框 + 绿标签 + 全宽绿底提示条（同屏多达 7 处绿色表面重复表达同一件事）。
4. **`StatusTabs` 全员彩框与零值高亮**：全仓 5 处 `StatusTabs` 调用方（`my-orders.vue`、`orders-list.vue`、`product.vue`、`recharge-orders.vue`、`inventory.vue`）普遍给未选中角标套上彩底彩框，且多处将「全部」「待付款(0)」「草稿」「已售出」等中性页签误传为 `tone: 'info'`（Sky 天青蓝），导致计数 `0` 也亮彩点/彩框。

本次 `REQ-2026-054` 在不改变任何后端接口与业务流程的前提下，以 **85 / 10 / 5 色彩预算** 与 **安静的正常态（Quiet Normalcy）** 为核心原则，落地 **Token 柔化 + 方案 A 原语升级 + L0–L3 四档说明提示阶梯 + 样板页与全仓横向收口**。

### 2.2 需求目标

1. **柔化语义柔底与边框强度**：将状态柔底收敛至通透的 `8%`（浅色）/ `13%`（暗黑），边框收敛至 `18%` / `22%`，保证所有柔底文字继续满足 WCAG 2.1 AA（≥ `4.5:1`）。
2. **确立方案 A（极简圆点）与分类标签中性化**：常规状态默认收敛为无底无框的 `6px` 语义圆点 + 中性文字，仅「异常 / 告警 / 待介入」保留轻柔底提示；所有“业务分类 / 交易来源 / 交付类型”收回红黄绿与圆点，回归中性灰。
3. **建立全站 L0–L3 四档说明与状态横幅阶梯**：补齐“无框微字”与“全宽大绿框”之间的视觉断层，让“已就绪 / 正常”降级为 L1 `InlineHint` 或 L2 中性摘要栏，L3 左侧 `3px` 语义锚线专留给前置缺失、不可用与高危阻断。
4. **样板页落地与全仓防回流同步**：完成「我的订单」「余额明细」「统一支付平台」三大样板页及全仓同类页面/调用方收口，同步升级单测、《色彩管理规范指南》与 `AGENTS.md` 规范约束。

| 指标 | 当前值（`REQ-2026-053` 后） | 目标值 | 统计口径 |
| --- | ---: | ---: | --- |
| 状态柔底 `--saber-status-*-soft` 混色比 | 浅 `12%` / 暗 `15%` | **浅 `8%` / 暗 `13%`** | `semantic.scss` 与 `tokens.schema.json`（文字对比度均 ≥ `4.5:1`） |
| 状态边框 `--saber-status-*-border` 混色比 | 浅 `30%~34%` / 暗 `34%~36%` | **浅 `18%` / 暗 `22%`** | `semantic.scss` 与 `tokens.schema.json` |
| `StatusTag` 常规态彩色通道数（`auto` 方案 A） | 4 重叠加（底+框+点+字） | **1 通道（`6px` 圆点 + 中性字，无底无框）** | `src/components/status-tag/main.vue` |
| `StatusTabs` 中性/零值页签误用 Sky 蓝或彩框数 | 5 处调用方存在多处误用 | **`0` 处** | `status-tabs` 组件及 5 个调用方页面/映射文件 |
| 正常/就绪态全宽绿底大横幅与彩中套彩数 | 多处页面同屏堆叠 | **`0` 处**（统一迁至 L1/L2；代码 Diff 豁免） | `payment-configuration`、设置面板与同类卡片 |
| 新增 npm 依赖与后端/API 契约改动 | — | **`0`** | `package.json` 及后端契约零改动 |

### 2.3 非目标（范围外）

- **不修改后端服务、数据库表结构、API 接口路径或参数契约**。
- **不改动系统主导航栏**（顶部菜单栏 `top-menu.vue`、左侧主导航菜单 `sidebar/index.vue` 与多标签栏 `tags.vue` 保持现有视觉与交互不变）。
- **保留列表快捷筛选圆角胶囊按钮样式**（如「全部时间 / 今日 / 近 7 天」「全部 / 收入 / 支出」维持现有圆角胶囊按钮，不迁移为 `<el-segmented>`）。
- **不推翻 `REQ-2026-052`/`053` 已落地的 7 组主色预设、OKLCH 引擎与 `ElMessage`/`ElMessageBox`/`ElTooltip` 皮肤**（本需求仅做柔化增益与标签/说明分层降噪）。
- **不修改 `prompt-version-drawer.vue` 中代码 Diff 行级对比的绿/红/黄语法高亮语义**。
- **不强制修改尚未暴露视觉噪声的传统 CRUD 字典标签逻辑**（`<dict-tag>` 保持既有 `typeMap` 能力，仅底层 `--el-color-*-light-9` 随桥接自动柔化）。

---

## 3. 用户故事与范围

### 3.1 用户故事

| 故事编号 | 优先级 | 用户故事 | 典型场景 | 依赖 |
| --- | --- | --- | --- | --- |
| `US-001` | Must | 作为商城买家，我希望在「我的订单」里只看到关键异常单被轻柔高亮，而不是满屏绿色已完成贴纸和连带为 `0` 的蓝色数字角标，订单号与操作列也更有主次。 | 打开「我的订单」快速扫描 10+ 条历史订单并找出未成功退款单 | 无 |
| `US-002` | Must | 作为商城买家或财务运营，我希望「余额明细 / 积分流水」的类型列用克制的中性灰区分，把红/绿视觉焦点完整让给变动金额列（`+¥500.00` / `-¥1.50`）。 | 查看「我的资产 → 余额明细」或运营端积分账本核对收支 | 无 |
| `US-003` | Must | 作为支付与商城运营人员，我希望「统一支付平台」和设置中心的“已开启 / 已就绪”状态保持冷静清晰，不再满屏绿框套绿条和常驻橙红按钮，只有“缺少前置配置”时才用醒目锚线提醒我处理。 | 打开「统一支付平台」检查直付开关、展开开店向导或切换至缺失配置态 | 无 |
| `US-004` | Must | 作为浏览商品、库存、订单和运营设置的后台用户，我希望全站所有 `StatusTabs` 对 `0` 值计数保持静默、不再把“全部 / 草稿 / 已售出”标成天青蓝。 | 切换商品管理、卡密库存、运营订单与收款记录顶部状态页签 | `US-001` |
| `US-005` | Must | 作为使用暗黑模式或 Graphite 极简主题的用户，我希望降噪后的圆点标签、L1–L3 提示阶梯和柔化底色在明/暗双端均保持清晰对比度，不发灰、不隐身。 | 在暗黑模式与 Graphite 预设下核验订单表、余额卡与支付平台 | `US-001`~`US-003` |
| `US-006` | Should | 作为维护 Saber 的前端工程师或 AI 代理，我希望《色彩管理规范指南》、`AGENTS.md` 与自动化测试同步固化方案 A、四档提示阶梯及分类/状态边界，避免后续开发重新堆出贴纸墙。 | 编写新页面或运行 `pnpm run check && pnpm run build` | `US-001`~`US-005` |

### 3.2 范围内

- **底座 Token 与 Alert 锚线（`src/styles/theme/`）**：
  - `semantic.scss`、`element-bridge.scss`、`tokens.schema.json`：柔化 `--saber-status-*-soft`（`8%`/`13%`）与 `--saber-status-*-border`（`18%`/`22%`），对齐 Element Plus `--el-color-{success,warning,danger}-light-9`；将 `.el-alert--*.is-light` 统一为 L3 规范（中性外框 + 左侧 `3px` 语义锚线 + 极轻柔底 + 高对比标题/描述）。
- **核心展示原语（`src/components/` & `src/types/`）**：
  - `status-tag/main.vue`：默认 `variant="auto"` 实现方案 A（常规态极简 `6px` 圆点 + 中性文字，异常/阻断态保留无硬框轻柔底；显式支持 `minimal` / `soft` / `category` 变体，兼容历史 `:dot="false"` 与 `effect="plain"`）。
  - `status-tabs/main.vue`：未选中统一无框中性灰角标；`count === 0`（含 `'0'`）零值静默（自动隐藏彩点、数字降三级灰）；选中项改为 `--saber-accent-soft` + `--saber-accent-text`；仅 `highlight && count > 0` 显示轻语义底色。
  - `inline-hint/main.vue`：扩展 `InlineHintTone` 支持 `'neutral' | 'success'`，承担 L1 轻量无底无框提示。
- **样板页与横向收口（`src/views/`）**：
  - 买家「我的订单」与订单列表：`my-orders.vue`、`orders-list.vue`、`selfServicePresentation.ts`（`toBuyerOrderStatusTabs` / `toOrderStatusTabs`、`orders-list` 订单号常态深灰 hover 主色与行操作主次降噪）。
  - 买家「余额明细」与流水组件：`my-assets.vue`、`ledger.vue`、`asset.vue`、`selfServicePresentation.ts`（`entrySourceMeta` 业务分类中性化，仅保留 `REFUND_HOLD` 异常冻结为 `warning`）。
  - 运营「统一支付平台」：`payment-settings.vue`、`payment-configuration.vue`（页头状态收口、快捷停用按钮降噪、折叠向导条改 L2 中性摘要栏消除绿中套绿、直付卡片外框中性化、就绪态提示改 L1 `InlineHint`、缺失态改 L3 左侧 `3px` 锚线警示）。
  - 横向与全仓拉齐收口：
    - 全仓门面与重点模块拉齐：将首页 `views/wel/index.vue`、收件箱抽屉 `page/index/top/top-inbox.vue`、`commerce/catalog.vue`、`commerce/promo-codes.vue`、`vpn/my-subscriptions.vue` 等状态类 `<el-tag>` 统一收口至 `<status-tag>`（方案 A），非状态元数据统一中性灰；
    - 全仓「只读」与「分类」语义纠偏：全仓所有「只读」标签统一为 `tone="neutral"`；`system/menu.vue` 的「菜单 / 按钮」改为中性分类标签（告别把“按钮”涂成警告黄）；
    - 页头反向开关精简与对称下沉：除 `payment-settings.vue` 移除页头「关闭商品直付 / 暂停余额充值」并在 `pricing` Tab 提供对称的「开放余额充值」开关卡外，`promo-codes.vue` 页头同步移除橙/绿反向停用按钮，在 `#status` 旁提供紧凑内联 `<el-switch>`；
    - 其余 `StatusTabs` 调用方（`product.vue`、`catalogPresentation.ts`、`recharge-orders.vue`、`inventory.vue`）中性 `tone: 'neutral'` 正名；以及全仓 14 处私有彩条/绿底横幅与 `SettingsRail` / `commerce-settings-rail` 侧栏胶囊的 L1/L2/L3 阶梯收口。
- **测试、文档与规范同步（`scripts/` & `doc/` & `AGENTS.md`）**。

### 3.3 范围外

- 任何后端 Go 服务接口、Proto 契约、数据库迁移或权限码变更。
- `prompt-version-drawer.vue` 中代码 Diff 行级对比（增/删行背景属于语法 Diff 语义，明确豁免）。
- `StatusTag` / `StatusTabs` 对外保留现有 `type` / `tone` 等 Props 兼容性，不做破坏性 API 删除。

---

## 4. 业务与视觉治理流程

### 4.1 流程说明

- 前置条件：`REQ-2026-052` 与 `REQ-2026-053` 色彩管理基线已就绪。
- 触发入口：用户进入业务列表页、资产账单页或运营设置中心，或开发人员调用公共原语 `<status-tag>` / `<status-tabs>` / `<inline-hint>`。
- 最终结果：正常态保持克制安静，业务分类不占用状态色，异常/待办状态通过统一 L3 锚线与轻柔底第一时间跳出。

1. **信息分类先判语义**：展示前先区分「业务分类（中性灰无点）」「高频正常状态（方案 A 极简圆点）」「详情/页头状态（中性微胶囊或点状摘要）」与「异常/待介入（柔底高亮）」。
2. **说明提示按 L0–L3 分档**：静态描述走 L0；温和/就绪微提示走 L1 `<inline-hint>`；配置汇总条走 L2 中性摘要栏（内部子徽标严禁再套彩色底）；阻断与缺失前置条件走 L3 左侧 `3px` 实色锚线警示块。
3. **操作风险按动作触发**：页头常规态避免常驻高饱和警示按钮，点击降噪后的停用按钮后再于 `confirmAction` 弹窗中呈现高危警示。

### 4.2 视觉决策流程图

```mermaid
flowchart TD
    A(["开始: 页面需要展示标签或提示"]) --> B{"属于哪类视觉元素?"}
    B -- "状态标签 StatusTag" --> C{"语义类别?"}
    C -- "业务分类/来源/类型" --> D["中性灰无点分类标签 (category)<br/>禁止红黄绿撞色"]
    C -- "高频正常/启用/已完成" --> E["方案 A 极简圆点 (minimal)<br/>6px 语义圆点 + 深灰字, 无底无框"]
    C -- "异常/告警/待介入" --> F["轻柔底告警态 (soft)<br/>8%/13% 柔底 + 无硬框 + 语义字"]
    B -- "页签计数 StatusTabs" --> G{"count === 0 ?"}
    G -- "是" --> H["零值静默: 隐藏彩点<br/>浅灰无框底 + 三级灰数字"]
    G -- "否" --> I{"选中或 highlight ?"}
    I -- "选中" --> J["柔主色角标 --saber-accent-soft"]
    I -- "未选且 highlight" --> K["极轻告警柔底 + 语义点"]
    I -- "未选常规" --> L["中性浅灰无框角标"]
    B -- "说明与横幅" --> M["按 L0 → L3 阶梯选用<br/>正常走 L1/L2, 异常阻断走 L3 3px 锚线"]
```

### 4.3 异常与边界流程

| 编号 | 触发条件 | 系统行为 | 用户视觉表现 | 数据是否改变 |
| --- | --- | --- | --- | :---: |
| `EX-001` | 调用方为 `<status-tag>` 显式传入 `:dot="false"`（全仓现存 5 处，如总数标签、发布模式） | `variant="auto"` 检测 `dot === false` 时自动回退柔和胶囊态（不使用无框裸字），保证无圆点时仍有边界辨识度 | 呈无圆点柔和底色胶囊（`primary` / `neutral` / 语义色） | 否 |
| `EX-002` | `<status-tag>` 传入 `tone="danger"` 或 `"warning"` 且未显式覆盖 `variant` | `variant="auto"` 自动走 `soft` 柔底高亮态（`8%/13%` 柔底 + 圆点 + 语义文字，无生硬粗框） | 异常与告警状态在一片中性数据中立即跳出 | 否 |
| `EX-003` | `<status-tabs>` 的 `count` 为 `0`、字符串 `'0'` 或 `undefined` | 仅当 `Number(count) === 0`（且 `count !== undefined && count !== ''`）判定为零值静默，隐藏圆点并将角标字色降为三级灰；`undefined` 正常不渲染角标 | 不会出现空状态亮彩点或亮蓝框 | 否 |
| `EX-004` | 代码版本对比视图（`prompt-version-drawer.vue`）使用 `--saber-status-*-soft` 渲染 Diff 增删行 | 保留代码 Diff 语法语义底色，不列入“绿底横幅”清理范围 | Diff 行增删清晰可辨 | 否 |
| `EX-005` | `payment-settings.vue` 与 `promo-codes.vue` 页头快捷停用按钮精简移除后的业务开关可达性 | `payment-settings.vue` 在「充值档位与限额」Tab 顶部增设对称「开放余额充值」开关卡（与「商品在线直付」一致）；`promo-codes.vue` 在 `#status` 状态旁提供内联 `<el-switch>`，均仍触发 `confirmAction` 二次确认 | 页头极简清爽，原有启停能力零丢失、危险确认不打折扣 | 否 |

---

## 5. 功能需求与验收标准

### 5.1 `REQ-001` 语义柔底/边框 Token 柔化与 L3 Alert 锚线标准化

- 关联用户故事：`US-005`, `US-006`
- 优先级：Must
- 处理规则：
  1. 在 `src/styles/theme/semantic.scss` 中将 `--saber-status-{success,warning,danger,info}-soft` 混色比由浅色 `12%` / 暗黑 `15%` 收敛为 **浅色 `8%` / 暗黑 `13%`**；将 `--saber-status-*-border` 由 `30%~34%`（暗黑 `34%~36%`）收敛为 **浅色 `18%` / 暗黑 `22%`**。
  2. 在 `src/styles/theme/element-bridge.scss` 中将 `--el-color-{success,warning,danger}-light-9` 同步对齐至 `8%`（浅色）/ `13%`（暗黑），并将 `.el-alert--{success,warning,danger,info}.is-light` 升级为 **L3 规范**：中性细框 `1px solid var(--saber-border)` + 左侧 `3px solid var(--saber-status-*-dot)` 语义锚线 + `--saber-status-*-soft` 极轻柔底（标题 `--saber-text-primary`、描述 `--saber-text-secondary`、图标 `--saber-status-*-text`），与 `ElMessage` 视觉同源。
  3. 同步更新 `src/styles/theme/tokens.schema.json`，确保 100% 双向校验通过。
- 验收标准：
  - `AC-001`：Given 在浅色与暗黑模式下计算四态 `--saber-status-*-soft` 与 `--saber-status-*-text` 对比度，When 运行 `color-system.test.mjs`，Then 全部达 WCAG AA（≥ `4.5:1`），且 `tokens.schema.json` 与 `semantic.scss` / `element-bridge.scss` 100% 双向一致。
  - `AC-002`：Given 渲染白名单中的 `<el-alert is-light>`（四态），When 检查其边框与文本色，Then 呈现中性外框 + 左侧 `3px` 语义色锚线 + 高对比中性正文。

### 5.2 `REQ-002` `StatusTag` 方案 A（极简圆点）与分类变体升级

- 关联用户故事：`US-001`, `US-002`, `US-005`
- 优先级：Must
- 处理规则：
  1. 为 `src/components/status-tag/main.vue` 新增 `variant?: 'auto' | 'minimal' | 'soft' | 'category'`（默认 `'auto'`），保持既有 `tone` / `type` / `dot` / `size` / `effect` / `round` 兼容。
  2. `variant="auto"` 自动分流规则：
     - `effect === 'plain'` 时维持透明底 + 柔和边线；
     - `dot === false` 时（未显式传 `variant`）自动回退 `'soft'` 无硬框柔底胶囊；
     - `tone` 为 `'danger'` 或 `'warning'` 时自动走 `'soft'`（`8%/13%` 柔底 + `1px solid transparent` 无硬框 + `6px` 圆点 + `--saber-status-*-text`）；
     - `tone` 为 `'success'` / `'info'` / `'primary'` / `'neutral'` 时自动走 `'minimal'`（完全无底色、无边框、`padding: 0`、`6px` 语义圆点 + `--saber-text-primary` 正文）。
  3. `variant="category"` 专用于业务分类/来源标签：强制隐藏圆点，使用 `--saber-surface-muted` + `1px solid var(--stage/saber-border)` + `--saber-text-secondary`，绝不渲染红黄绿状态色。
- 验收标准：
  - `AC-003`：Given 在表格中使用默认 `<status-tag tone="success" label="已完成" />`，When 渲染页面，Then 背景透明、无边框，仅显示 `6px` 翡翠绿点与主文本色字；在暗黑与 Graphite 下对比度均清晰。
  - `AC-004`：Given 使用 `<status-tag tone="danger" label="未成功" />` 或 `tone="warning"`，When 渲染页面，Then 显示无硬框 `8%/13%` 轻柔底 + 语义圆点 + 高对比语义文本。
  - `AC-005`：Given 传入 `variant="category"` 或 `:dot="false"`（不传 `variant`），Then `category` 渲染无点中性灰微胶囊，`:dot="false"` 回退柔和有底胶囊不出现裸字。

### 5.3 `REQ-003` `StatusTabs` 零值静默、无框角标与中性正名

- 关联用户故事：`US-001`, `US-004`, `US-005`
- 优先级：Must
- 处理规则：
  1. 升级 `src/components/status-tabs/main.vue`：
     - 未选中常规角标改用 `--saber-surface-subtle`、**`border-color: transparent`**、字色 `--saber-text-secondary`；
     - **零值静默**：当 `count === 0` 或 `'0'` 时，自动隐藏前导圆点（`!isZeroCount`），角标文字降为 `--saber-text-tertiary`，不渲染任何彩色底；
     - 选中激活项角标改用 `--saber-accent-soft` + `--saber-accent-text`（无硬边框），去掉高饱和实心主色块（Graphite 明暗反色亦自然统一）；
     - 仅当 `tab.highlight === true` 且非零值时，未选中角标才应用对应 `warning` / `danger` / `primary` / `info` / `success` 轻柔底（`border-color: transparent`）。
  2. 将全仓 5 处 `StatusTabs` 调用方（`toBuyerOrderStatusTabs`、`toOrderStatusTabs`、`toProductStatusTabs`、`recharge-orders.vue`、`inventory.vue`）中表达「全部」「未激活/零值待付款」「草稿」「已售出」「默认场景」的 `tone: 'info'` 统一正名为 `tone: 'neutral'`。
- 验收标准：
  - `AC-006`：Given `StatusTabs` 传入 `count: 0`（或 `'0'`）且 `tone: 'warning'` / `'danger'` / `'primary'`，When 渲染该 Tab，Then 前导彩点自动隐藏，数字角标呈中性灰底三级灰字且无边框。
  - `AC-007`：Given 渲染 5 处业务页 `StatusTabs`，When 检查「全部 / 草稿 / 已售出」及选中态，Then 中性项无 Sky 蓝污染、选中角标为柔和主色底、仅存在真实待办（`highlight && count > 0`）的异常/待付款 Tab 呈轻柔语义提示。

### 5.4 `REQ-004` `InlineHint` 五态扩展与全站 L0–L3 说明提示阶梯

- 关联用户故事：`US-003`, `US-005`, `US-006`
- 优先级：Must
- 处理规则：
  1. 扩展 `src/components/inline-hint/main.vue` 的 `InlineHintTone` 为 `'neutral' | 'info' | 'success' | 'warning' | 'danger'`，新增：
     - `neutral`：图标色 `--saber-text-tertiary`、文本色 `--saber-text-secondary`、无底无框；
     - `success`：图标色 `--saber-status-success-text`（`CircleCheck` / `CircleCheckFilled`）、文本色 `--saber-text-secondary`、无底无框。
  2. 确立并落地全站 **L0–L3 说明与横幅阶梯**：
     - **L0 常规说明**：纯次级文字，无底无框无图标；
     - **L1 轻量行内提示**：`<inline-hint>`（含「前置已就绪」「温和提醒」等）；
     - **L2 中性状态摘要栏**：`--saber-surface` 或 `--saber-surface-muted` + `1px solid var(--saber-border)` + 左侧小图标锚点，内部子标签统一中性灰；
     - **L3 阻断/警示横幅**：`1px solid var(--saber-border)` + 左侧 `3px` 语义色锚线 + 极轻 `8%/13%` 柔底 + 中性正文。
- 验收标准：
  - `AC-008`：Given 渲染 `<inline-hint tone="success" />` 与 `<inline-hint tone="neutral" />`，When 检查 DOM 样式与图标，Then 保持无底色、无边框、`12px` 次要正文字色与对应语义图标。
  - `AC-009`：Given 审查全站说明/提示横幅改造页面，When 核对正常态与告警态容器样式，Then 正常态不出现大面积绿色背景或绿框套绿徽标，告警阻断态统一使用 L3 锚线风格。

### 5.5 `REQ-005` 三大样板页落地与全仓同类状态条横向收口

- 关联用户故事：`US-001`, `US-002`, `US-003`, `US-004`
- 优先级：Must
- 处理规则：
  1. **我的订单（`my-orders.vue` / `orders-list.vue` / `selfServicePresentation.ts`）**：
     - `toBuyerOrderStatusTabs` 与 `toOrderStatusTabs` 中性项切为 `tone: 'neutral'`，仅 `NOT_DELIVERED` / `UNCERTAIN` 等有待处理计数时 `highlight: count > 0`；
     - 表格「交付状态」列复用方案 A `StatusTag`（「已完成 / 已续期」呈绿点+深灰字，「未成功」保留轻红柔底）；
     - 个人模式表格链接降噪：订单号常态使用 `--saber-text-primary` 等宽字体，hover/focus 时变为 `--saber-accent-text` 并出现下划线；行尾操作突出首个主动作，其余次动作（如「再次购买」「详情」）使用中性次级色并在 hover 时高亮。
  2. **余额明细（`my-assets.vue` / `ledger.vue` / `asset.vue` / `selfServicePresentation.ts`）**：
     - `ENTRY_SOURCE_META` 业务分类正名：将 `RECHARGE`、`DIRECT_PAY`、`REFUND_RELEASE`、`REDEMPTION`、`MANUAL`、`REVERSAL` 的语义色调与风险状态解耦，在流水表格与详情抽屉/弹窗中以 **无点中性灰分类标签**（`variant="category"` 或中性 `<el-tag type="info" effect="plain">`）展示，仅 `REFUND_HOLD`（退款冻结）与 `isFallbackDirectEntry`（兜底入账）保留 `warning` 语义提醒；
     - `my-assets.vue` 资产概览卡「正常」随 `StatusTag` 方案 A 自动降噪（仅异常/冻结态保留醒目色）。
  3. **统一支付平台（`payment-settings.vue` / `payment-configuration.vue`）**：
     - 页头 `#status` 3 枚绿色大胶囊收敛为紧凑点状状态摘要条（`● 充值开放 · ● 直付开启 · ● 余额开启`，中性卡片底/字 + `6px` 语义微点）；
     - 页头 `#actions` **精简移除**「关闭商品直付 / 暂停余额充值」警告按钮，仅保留「买家收银台预览 + 刷新最新状态」；同时在 `payment-configuration.vue` 的 `pricing`（「充值档位与限额」）Tab 顶部新增对称的 **「开放余额充值」独立开关卡**（复用 `changeCheckoutAvailability`），保证跨区开关完整可用；
     - `payment-configuration.vue` 移除 `.launch-wizard--ready` 与 `.direct-pay-card--open` 的绿色外框，恢复 `--saber-border`；折叠态向导条改为 **L2 中性状态摘要栏**，内部 `AES-256-GCM 凭据加密引擎` 徽标改为中性灰表面 + `6px` 绿/琥珀微点，消除“绿中套绿”；「商品在线直付」卡片底部的「前置条件已就绪」改为 **L1 `<inline-hint tone="success" />`**，而前置缺失列表改为 **L3 左侧 `3px` 琥珀锚线警示块**。
  4. **全仓门面状态收口与同类状态条横向降噪**：
     - 收口首页 `views/wel/index.vue`、收件箱抽屉 `page/index/top/top-inbox.vue`、`commerce/catalog.vue`、`commerce/promo-codes.vue`（页头移除反向停用按钮并在 `#status` 旁提供内联 `<el-switch>`）、`vpn/my-subscriptions.vue` 等状态类 `<el-tag>` 至 `<status-tag>`（方案 A），非状态元数据统一中性灰；
     - 全仓「只读」标签统一为 `tone="neutral"`；`system/menu.vue` 的「菜单 / 按钮」改为中性分类标签；
     - 修正其余 `StatusTabs` 调用方（`product.vue`、`catalogPresentation.ts`、`recharge-orders.vue`、`inventory.vue`）中性 `tone: 'neutral'`；
     - 清理 `SettingsRail` / `commerce-settings-rail`、`payment-routing-panel.vue`、`order-detail-drawer.vue`、`shop-redemption-modal.vue`、`commerce-{stock-display,sales-switches,exchange-policy,shelf-display}.vue`、`product-buyer-preview.vue`、`product-editor-workbench.vue`、`card-use-dialog.vue`、`recharge-promo-panel.vue`、`payment-merchant-drawer.vue`、`mail-diagnostic-dialog.vue`、`user/info.vue` 中冗余的全绿框/全绿底正常态横幅与强边框侧栏胶囊，统一对齐 L1/L2/L3 阶梯。
- 验收标准：
  - `AC-010`：Given 打开「我的订单」，Then Tab 角标无零值蓝框与全员彩框、表格「已完成 / 已续期」为绿点+深灰字、「未成功」一眼跳出、订单号常态深灰 hover 主色且次动作不抢主动作风头。
  - `AC-011`：Given 打开「我的资产 → 余额明细」及运营账本/资产调整弹窗，Then「商品购买」「人工调整」「充值到账」呈无点中性灰分类标签，红/绿视觉焦点完全让位给「变动金额」列。
  - `AC-012`：Given 打开「统一支付平台」（就绪态与前置缺失态），Then 就绪态页头为紧凑点状状态串、无绿框绿底横幅、无绿中套绿、卡片外框中性、底部为 L1 轻绿勾提示；前置缺失态呈现 L3 左侧 `3px` 琥珀锚线警示。

### 5.6 `REQ-006` 自动化测试同步、规范文档沉淀与工程门禁闭环

- 关联用户故事：`US-005`, `US-006`
- 优先级：Must
- 处理规则：
  1. 同步更新受影响测试文件（`color-system.test.mjs`、`base-components.test.mjs`、`feedback-primitives.test.mjs`、`commerce-admin.test.mjs`、`commerce-unified-payment.test.mjs`），补充 `StatusTag` 方案 A、零值静默 `StatusTabs`、`InlineHint` 五态与 8%/13% 柔底 WCAG AA 对比度断言。
  2. 同步更新 `doc/guide/color-system-guidelines.md` 与 `Saber/AGENTS.md` 第 8 节，沉淀“标签 4 类分工（方案 A）”“L0–L3 说明提示阶梯”“分类≠状态铁律”“禁止彩中套彩”与“零值静默”规范。
  3. 运行全量 `pnpm run check && pnpm run build` 确认退出码为 `0`，且不新增任何 `style-audit` 例外或基线。
- 验收标准：
  - `AC-013`：Given 执行 `pnpm run check && pnpm run build`，Then `type-check`、`style-audit`（含 `--fail-on-stale`）、`i18n-audit`、`test` 与 `build` 全部以退出码 `0` 通过，0 跳过用例。
  - `AC-014`：Given 查阅 `color-system-guidelines.md` 与 `AGENTS.md`，Then 清晰记载方案 A、L0–L3 阶梯与分类中性化规则，且全部文档相对链接有效。

---

## 6. 业务规则与状态

### 6.1 业务规则

| 规则编号 | 规则 | 适用范围 | 违反时行为 |
| --- | --- | --- | --- |
| `BR-001` | **85 / 10 / 5 色彩预算与安静正常态**：正常/已就绪/已启用态不得使用大面积彩色背景或彩色外框，仅通过 `6px` 圆点、`14px` 图标或 L2 中性栏表达 | 全仓业务页面与公共组件 | 画面贴纸化、异常被淹没 |
| `BR-002` | **分类 ≠ 状态铁律**：交易来源、交付方式、渠道类型、商品分类等客观元数据禁止使用红/黄/绿状态色和状态圆点，统一采用中性灰 | `StatusTag`、`ElTag` 及各类列表/详情展示 | 与金额涨跌或风险状态撞色 |
| `BR-003` | **禁止彩中套彩**：任何带语义底色的容器或横幅内部，子标签/子徽标必须降级为中性灰或纯文本 | 全仓横幅、摘要条与状态卡片 | 视觉层次混乱、对比度受损 |
| `BR-004` | **Tab 零值静默与中性正名**：`StatusTabs` 中计数为 `0` 的项禁止显示彩色圆点或彩色底；表达「全部 / 草稿 / 默认」等无倾向项必须使用 `tone: 'neutral'` | 全仓 `StatusTabs` 及映射函数 | 出现 `待付款 0` 亮蓝/亮黄伪告警 |
| `BR-005` | **警示后置确认原则**：高频开关对应的页面顶部反向操作按钮常态保持中性样式，高危或破坏性提示在点击后的 `confirmAction` 弹窗中呈现 | 设置中心页头与工具栏 | 页头常驻多枚橙红按钮制造视觉焦虑 |
| `BR-006` | **门禁零妥协**：严禁通过放宽 `color-system.test.mjs` WCAG AA（`4.5:1`）阈值或增加 `style-audit` 例外绕过校验 | `scripts/**`、`src/styles/theme/**` | 门禁失真、无障碍退化 |

### 6.2 状态与迁移

不涉及业务数据、持久化实体或本地存储键结构迁移。

---

## 7. 认证与访问边界

不涉及认证逻辑、租户归属、`user.permission` 权限码或路由守卫修改；既有 `canEdit` / `canView` 只读态与权限门控逻辑保持原样。

---

## 8. 质量要求与影响

### 8.1 非功能要求

| 类别 | 要求 | 验证标准 |
| --- | --- | --- |
| 可访问性 | 柔底（`8%/13%`）文本、方案 A 圆点文字、`StatusTabs` 角标与 L3 Alert 文本在浅/深模式及 7 组预设下满足 WCAG 2.1 AA（正文 ≥ `4.5:1`） | `scripts/color-system.test.mjs` 自动化复算 + 浏览器目视 |
| 响应式与布局 | 所有改造页签、摘要条、表格与卡片在 `1440px` / `1024px` / `375px` 视口下不换行错位、不遮挡主操作 | `TEST-REQ-2026-054` 多视口手工检查 |
| 工程稳定性 | 不引入新依赖、不新增 `style-audit` 基线或例外、不破坏既有业务单测逻辑 | `pnpm run check && pnpm run build` exit 0 |

### 8.2 数据与接口影响

| 影响项 | 是否涉及 | 需求层说明 | 关联设计 |
| --- | :---: | --- | --- |
| 新增/修改数据实体 | 否 | 不涉及后端与数据库 | 不涉及 |
| 新增/修改 API | 否 | 不涉及后端接口契约 | [DESIGN-REQ-2026-054](../design/DESIGN-REQ-2026-054-semantic-visual-hierarchy-and-denoising.md) |
| 外部依赖 | 否 | 零新增 npm 依赖 | [DESIGN-REQ-2026-054](../design/DESIGN-REQ-2026-054-semantic-visual-hierarchy-and-denoising.md) |

### 8.3 依赖、风险与开放问题

| 编号 | 类型 | 内容 | 负责人 | 截止日期 | 状态/结论 |
| --- | --- | --- | --- | --- | --- |
| `ITEM-001` | 已决事项 | **统一支付平台与优惠码页头反向停用按钮去留**：已确认采用 **精简移除**——`payment-settings.vue` 页头仅留「买家收银台预览 + 刷新最新状态」，在 `pricing` Tab 顶部增设对称「开放余额充值」开关卡；`promo-codes.vue` 页头仅留「刷新 + 新建活动」，在 `#status` 旁提供内联 `<el-switch>` | 产品/前端负责人 | `2026-12-07` | **已闭环（用户确认精简移除并下沉对称开关）** |
| `ITEM-002` | 风险 | 修改 `ENTRY_SOURCE_META` 分类标签语义与 `toBuyerOrderStatusTabs` 中性色调会影响现有 `commerce-admin.test.mjs` 与 `commerce-unified-payment.test.mjs` 中对旧 `tagType`/`tone` 的字面断言 | 前端/测试负责人 | Wave 3 | 已在详设 `4.6` 节列出逐行同步清单，随 `FE-06` 同步更新 |
| `ITEM-003` | 风险 | 将 `StatusTag` 默认态改为无底无框极简圆点后，极少数显式传 `:dot="false"` 的调用方若也去掉底色会退化成纯文本 | 前端负责人 | Wave 1 | 通过 `EX-001`（`:dot="false"` 且未传 `variant` 时自动回退 `soft`）彻底规避 |

---

## 9. 评审与变更

### 9.1 需求评审清单

- [x] 摘要、目标、非目标和范围已明确，并与确认的交互原型（方案 A）对齐。
- [x] 用户故事、可视化决策流程与边界异常（`EX-001`~`EX-005`）覆盖完整。
- [x] 6 项功能需求均已匹配可定量验证的验收标准（`AC-001`~`AC-014`）。
- [x] 已明确不涉及后端/数据库及认证边界。
- [x] 全仓拉齐范围（含首页/收件箱抽屉/分类与只读纠偏）、快捷筛选保留胶囊及 `ITEM-001` 页头精简已由用户最终确认，进入 Wave 1 实施。

### 9.2 变更记录

| 日期 | 版本 | 变更内容 | 原因 | 影响范围 | 修改人 |
| --- | --- | --- | --- | --- | --- |
| `2026-12-07` | `0.1` | 初稿：基于方案 A 交互原型确认，规划 Token 柔化、`StatusTag`/`StatusTabs`/`InlineHint` 升级、L0–L3 阶梯、三大样板页与全仓横向降噪及工单范围 | 系统解决界面标签贴纸化、分类与状态混用、绿块过度堆叠与 Tab 零值高亮问题（Wave 0） | `Saber` 主题、公共组件、业务视图、单测与规范文档 | Antigravity |
| `2026-12-07` | `0.2` | 范围定稿：纳入 `wel`/`top-inbox`/`catalog`/`promo-codes`/`system/menu`、全仓「只读」与状态 `<el-tag>` 统一及 14 处私有绿条/侧栏胶囊收口；确认保留列表圆角胶囊筛选、不动系统主导航栏；拍板 `ITEM-001` 精简移除页头反向按钮并下沉对称开关，状态更新为「开发中」 | 全仓设计语言扫描与用户确认（进入 Wave 1） | `Saber` 主题、公共原语、全仓业务视图、单测与规范文档 | Antigravity |
| `2026-12-07` | `1.0` | `FE-01`~`FE-08` 全量落地与自动化门禁闭环：`pnpm run check`（303/303 通过、0 失败/0 跳过）、`pnpm run build` 与 `style-audit --report` 全部 exit 0，状态更新为「已完成（待真机目视复核）」 | 完成 Wave 1–3 交付与工程收口验收 | 全仓主题、公共原语、业务视图、测试套件、规范指南与三件套文档 | Antigravity |
