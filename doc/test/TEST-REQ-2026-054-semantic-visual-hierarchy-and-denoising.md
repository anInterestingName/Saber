# 界面标签、说明与状态视觉降噪体系升级测试文档（方案 A）

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 测试编号 | `TEST-REQ-2026-054` |
| 关联需求 | [REQ-2026-054](../requirements/REQ-2026-054-semantic-visual-hierarchy-and-denoising.md) · 前置基线：[TEST-REQ-2026-052](TEST-REQ-2026-052-color-system-upgrade.md) · [TEST-REQ-2026-053](TEST-REQ-2026-053-color-governance-and-component-standardization.md) |
| 关联数据库设计 | 不涉及 |
| 关联设计 | [DESIGN-REQ-2026-054](../design/DESIGN-REQ-2026-054-semantic-visual-hierarchy-and-denoising.md) |
| 需求索引 | [需求索引](../requirements-index.md) |
| 测试负责人 | Antigravity |
| 文档状态 | 自动化门禁已通过（待真机目视复核） |
| 测试日期 | `2026-12-07` |
| 创建日期 | `2026-12-07` |
| 最后更新日期 | `2026-12-07` |
| 文档版本 | `1.0` |

---

## 2. 测试范围

- **测试目标**：验证 `REQ-2026-054`（方案 A · 极简圆点与四档提示阶梯）的全部 6 项功能需求（`REQ-001`~`REQ-006`）、14 项验收标准（`AC-001`~`AC-014`）及 6 项业务规则（`BR-001`~`BR-006`），确保 Token 柔化达标 WCAG AA、三大公共展示原语升级正确、三大样板页及全仓横向页面视觉降噪彻底且不破坏既有业务操作与自动化门禁。
- **测试范围**：
  - **主题与样式层**：`src/styles/theme/semantic.scss`、`src/styles/theme/element-bridge.scss`、`src/styles/theme/tokens.schema.json`。
  - **公共展示原语**：`src/components/status-tag/main.vue`、`src/components/status-tabs/main.vue`、`src/components/inline-hint/main.vue`、`src/components/settings-rail/main.vue`、`src/types/primitives.ts`。
  - **业务样板页与全仓拉齐页面**：`my-orders.vue` / `orders-list.vue`、`my-assets.vue` / `ledger.vue` / `asset.vue`、`payment-settings.vue` / `payment-configuration.vue`、`wel/index.vue`、`page/index/top/top-inbox.vue`、`catalog.vue`、`promo-codes.vue`、`system/menu.vue`、`vpn/my-subscriptions.vue`、`product.vue` / `recharge-orders.vue` / `inventory.vue`，以及其余私有绿底条/设置侧栏胶囊页面。
  - **工程自动化与规范文档**：`scripts/color-system.test.mjs`、`scripts/base-components.test.mjs`、`scripts/feedback-primitives.test.mjs`、`scripts/commerce-admin.test.mjs`、`scripts/commerce-unified-payment.test.mjs`、`scripts/commerce-promo.test.mjs`、`scripts/style-audit.test.mjs`、`doc/guide/color-system-guidelines.md`、`AGENTS.md`。
- **不测试内容**：后端 Go 微服务逻辑、数据库表与迁移、系统主导航栏（不修改）、列表圆角胶囊筛选切换逻辑（保留原样式）、`prompt-version-drawer.vue` 代码 Diff 增删行高亮语义（明确豁免）、以及新增业务 API 契约（不涉及）。

---

## 3. 测试环境与工程自动化门禁计划

### 3.1 测试环境

| 项目 | 内容 |
| --- | --- |
| 前端版本/提交 | `Saber` `5.0.1`（当前开发工作区，已完成 `FE-01`~`FE-08` 全量改动与工程自动化门禁；待提交后记录最终提交哈希） |
| 后端版本/提交 | 仅手工浏览器验收需要配套运行环境（不涉及后端代码修改） |
| 测试地址 | 待准备（由目标验收环境提供） |
| 浏览器 | 桌面现代浏览器（浅色、暗黑、7 组预设重点测 Ocean 与 Graphite），覆盖 `1440px`、`1024px`、`375px` 视口 |
| 测试账号 | 买家角色账号（具备 `shop:redeem` 等自助权限）与运营管理员角色账号（具备 `commerce:payment:settings:view/edit`、`commerce:orders:view` 等权限），凭据由验收环境安全提供 |
| 测试数据 | 含正常订单与未成功/异常订单、余额收支流水（含商品购买/人工调整/充值到账及 0 值状态 Tab 场景）、已就绪及未配置回调域名的支付配置租户 |

### 3.2 工程自动化门禁计划表

| 检查项 | 执行命令 | 目标范围 | 当前状态 | 实际结果 |
| --- | --- | --- | :---: | --- |
| 色彩对比度与 Schema 双向校验 | `node --test scripts/color-system.test.mjs` | `8%/13%` 柔底对比度（≥ `4.5:1`）、L3 Alert 四态锚线、`tokens.schema.json` 100% 一致性 | 通过 | `2026-12-07` exit 0：**10/10 pass**（0 fail / 0 skipped，耗时 `1607.94ms`） |
| 公共展示原语单测 | `node --test scripts/base-components.test.mjs scripts/feedback-primitives.test.mjs` | `StatusTag` 方案 A 真值表、`StatusTabs` 零值静默、`InlineHint` 五态、`SettingsRail` 无硬框 | 通过 | `2026-12-07` exit 0：**18/18 pass**（0 fail / 0 skipped，耗时 `632.15ms`） |
| 商城业务展示、支付与促销回归单测 | `node --test scripts/commerce-admin.test.mjs scripts/commerce-unified-payment.test.mjs scripts/commerce-promo.test.mjs` | `entrySourceMeta` 分类中性化、`toBuyerOrderStatusTabs`/`catalogPresentation`、`payment-settings`/`payment-configuration`/`promo-codes`、`commerce-settings-rail` | 通过 | `2026-12-07` exit 0：**98/98 pass**（73 + 17 + 8，0 fail / 0 skipped，耗时 `4562.59ms`） |
| 全仓类型、样式、国际化与测试门禁 | `pnpm run check` | `type-check`、`style-audit --fail-on-stale`、`i18n-audit`（5565 词条 / 325 文件）、全量 `test` | 通过 | `2026-12-07` exit 0：`type-check` 0 报错、`style-audit` 0 新增 error / 0 陈旧例外、`i18n-audit` passed、`test` **303/303 pass**（0 fail / 0 skipped，耗时 `49185.15ms`） |
| 样式审计全量报告 | `node scripts/style-audit.mjs --report` | 既有白名单例外核对、UI001–UI023 零违规与孤儿 `--saber-*` Token 盘点 | 通过 | `2026-12-07` exit 0：172 处既有登记例外（UI001 115 / UI004 4 / UI007 17 / UI008 19 / UI013 1 / UI018 16），0 新增 error / 0 陈旧基线，基线孤儿 Token 15 项（无新增） |
| 生产构建校验 | `pnpm run build` | `clean:dist && vite build` 全仓生产打包 | 通过 | `2026-12-07` exit 0：`2453 modules transformed`，`built in 17.51s`，`dist/` 与 gzip 产物完整生成 |

---

## 4. 测试用例

> 结果只能填写：`未执行`、`通过`、`失败`、`阻塞`或`不适用`。

### TC-001 Token 柔化参数（`8%/13%`、`18%/22%`）与 W3C Schema 双向一致性校验

- 优先级：P0
- 关联验收标准：`AC-001`、`BR-006`
- 模块与页面入口：样式底座（`src/styles/theme/semantic.scss`、`element-bridge.scss`、`tokens.schema.json`）
- 执行方式：自动执行（Node 单元测试）
- 依赖关系：依赖 `FE-01`、`FE-06` 完成
- 前置条件：工作区已完成 `semantic.scss`、`element-bridge.scss` 与 `tokens.schema.json` 同步修改。
- 测试步骤：
  1. 运行 `node --test scripts/color-system.test.mjs`。
  2. 检查测试输出中关于四态 `--saber-status-*-soft`、`--el-color-*-light-9` 与对应文本在浅色/暗黑模式下的 WCAG 对比度结果，以及 `tokens.schema.json` 全量双向比对结果。
- 预期结果：
  1. 浅色柔底为 `8%`、边框为 `18%~20%`，暗黑柔底为 `13%`、边框为 `22%`；四态柔底文本对比度全部 ≥ `4.5:1`。
  2. `tokens.schema.json` 与 SCSS 100% 双向键值一致，单测退出码 `0` 且 0 跳过。
- 实际结果：`2026-12-07` 执行 `node --test scripts/color-system.test.mjs`（exit 0，10/10 pass，0 skipped）：确认浅色柔底 `8%`、边框 `18%`（warning `20%`），暗黑柔底 `13%`、边框 `22%`，`--el-color-{success,warning,danger}-light-9` 同步 `8%/13%`；四态语义文本与中性正文在明/暗柔底对比度全部 ≥ `4.5:1`（语义字浅 `4.72~5.83:1` / 暗 `5.22~7.90:1`），`tokens.schema.json`（v2.1.0）与 SCSS 100% 双向一致。
- 结果：通过
- 证据/缺陷：无（`scripts/color-system.test.mjs` 10/10 pass）

### TC-002 L3 `<el-alert is-light>` 左侧 `3px` 语义锚线与明/暗主题可读性校验

- 优先级：P0
- 关联验收标准：`AC-002`
- 模块与页面入口：白名单 `<el-alert>` 页面/弹窗（如 `mail-channel-panel.vue`、`recharge-dialog.vue`、`asset.vue`）
- 执行方式：自动校验 + 手工目视
- 依赖关系：依赖 `FE-01` 完成
- 前置条件：分别在浅色和暗黑模式下打开包含白名单 `<el-alert>` 的弹窗或页面。
- 测试步骤：
  1. 在 `element-bridge.scss` 核对 `.el-alert--{success,warning,danger,info}.is-light` 规则及 `color-system.test.mjs` 断言。
  2. 在浏览器分别以浅色与暗黑模式查看 `warning` / `error` / `info` / `success` 类型 `<el-alert>` 的外框、左侧 `3px` 锚线及标题描述字色。
- 预期结果：
  1. 外框为中性细边框（`--saber-border`），左侧为 `3px` 对应语义实色锚线，背景为 `8%/13%` 极轻柔底。
  2. 标题与描述使用 `--saber-text-primary` / `--saber-text-secondary`，在浅色与暗黑下均锐利清晰，无控制台样式错误。
- 实际结果：自动化部分已通过：`element-bridge.scss` 四态 `.el-alert--{success,warning,danger,error,info}.is-light` 已升级为 L3 中性外框 + 左侧 `3px` 语义锚线 + `8%/13%` 柔底 + 中性高对比标题/描述，`scripts/color-system.test.mjs`（10/10 pass）已校验规则与明/暗正文对比度（≥ `4.5:1`）；**待真机浏览器目视复核**明/暗模式渲染效果。
- 结果：未执行
- 证据/缺陷：无（自动化已通过，待浏览器目视）

### TC-003 `StatusTag` 方案 A 常规极简圆点、异常柔底与分类变体校验

- 优先级：P0
- 关联验收标准：`AC-003`、`AC-004`、`AC-005`、`BR-001`、`BR-002`
- 模块与页面入口：公共原语 `src/components/status-tag/main.vue` 及业务列表页
- 执行方式：自动执行 + 手工目视
- 依赖关系：依赖 `FE-02`、`FE-06` 完成
- 前置条件：已完成 `StatusTag` 改造并执行 `base-components.test.mjs`。
- 测试步骤：
  1. 运行 `node --test scripts/base-components.test.mjs`，验证 `variant="auto|minimal|soft|category"` 与 `:dot="false"` 回退逻辑。
  2. 在业务列表中对比 `tone="success"`（默认）、`tone="danger"`/`warning`、`variant="category"` 及 `:dot="false"` 四类渲染效果，并切换浅色、暗黑与 Graphite 预设。
- 预期结果：
  1. 默认常规态（`success`/`info`/`primary`/`neutral`）无底色、无边框，仅呈现 `6px` 语义圆点 + 中性文字。
  2. `danger` / `warning` 自动呈现无硬框 `8%/13%` 轻柔底 + 圆点 + 语义字。
  3. `variant="category"` 强制无圆点且呈现中性灰胶囊；`:dot="false"`（不传 `variant`）自动回退柔和有底胶囊，不裸露纯文本。
- 实际结果：自动化部分已通过：`scripts/base-components.test.mjs`（6/6 pass）与 `scripts/feedback-primitives.test.mjs`（12/12 pass）已完整覆盖 `StatusTag` 方案 A §4.2 全部 7 行真值表（常规极简圆点 `border: 0; padding: 0`、`danger`/`warning` 与 `:dot="false"` 自动回退无硬框 `soft`、`category` 强制无点中性灰、显式 `variant` 优先于 `effect="plain"`）；**待真机浏览器目视复核**浅色/暗黑/Graphite 预设下列表对比效果。
- 结果：未执行
- 证据/缺陷：无（自动化已通过，待浏览器目视）

### TC-004 `StatusTabs` 零值静默、无框灰角标与选中柔主色校验

- 优先级：P0
- 关联验收标准：`AC-006`、`AC-007`、`BR-004`
- 模块与页面入口：公共原语 `src/components/status-tabs/main.vue`（以「我的订单」「商品管理」「卡密库存」为载体）
- 执行方式：自动执行 + 手工目视
- 依赖关系：依赖 `FE-02`、`FE-03`、`FE-05` 完成
- 前置条件：登录包含 `count === 0`（如待付款 0、处理中 0 或告警 0）与 `count > 0` 的列表页。
- 测试步骤：
  1. 运行 `base-components.test.mjs` 与 `commerce-unified-payment.test.mjs` 验证零值判断与映射 `tone`。
  2. 在浏览器查看「全部」「待付款 (0)」「处理中 (0)」「已完成 (10)」「未成功 / 异常 (2)」5 个 Tab，并逐个点击切换选中状态，在 Ocean 与 Graphite 明/暗主题下检查角标样式。
- 预期结果：
  1. 计数为 `0` 的 Tab 不显示彩色圆点，数字为三级灰且无边框无彩底。
  2. 「全部 / 草稿 / 已售出」等中性 Tab 不再出现天青蓝边框。
  3. 选中 Tab 的角标呈柔和主色底（`--saber-accent-soft` + `--saber-accent-text`），非选中告警 Tab（`highlight && count > 0`）呈无硬框轻柔底提醒。
- 实际结果：自动化部分已通过：`scripts/base-components.test.mjs`、`scripts/feedback-primitives.test.mjs`、`scripts/commerce-unified-payment.test.mjs`（17/17 pass）与 `scripts/commerce-admin.test.mjs`（73/73 pass）已验证 `StatusTabs` `0`/`'0'` 零值隐点降三级灰、无硬框灰角标、柔主色激活态、条件高亮及全仓 5 处调用方中性正名；**待真机浏览器目视复核** Ocean 与 Graphite 明/暗主题切换效果。
- 结果：未执行
- 证据/缺陷：无（自动化已通过，待浏览器目视）

### TC-005 `InlineHint` 五态与 L0–L3 四档说明提示阶梯校验

- 优先级：P0
- 关联验收标准：`AC-008`、`AC-009`、`BR-001`、`BR-003`
- 模块与页面入口：公共原语 `src/components/inline-hint/main.vue` 及承载 L1/L2/L3 的配置页
- 执行方式：自动执行 + 手工目视
- 依赖关系：依赖 `FE-02`、`FE-04`、`FE-05` 完成
- 前置条件：已完成 `InlineHint` 扩展及样板页改造。
- 测试步骤：
  1. 运行 `node --test scripts/feedback-primitives.test.mjs`，验证 `tone="neutral"` 与 `tone="success"` 的图标选择及无底无框样式。
  2. 在页面中对比 L0（说明段落）、L1（`InlineHint`）、L2（中性状态摘要栏）与 L3（左侧 `3px` 锚线阻断条）的视觉层级区分度。
- 预期结果：
  1. `<inline-hint tone="success" />` 与 `tone="neutral"` 均保持 `background: transparent`、`border: 0`，图标与正文对比度清晰。
  2. 正常/就绪态不再出现全宽绿色底框，L2 摘要栏内部无“彩中套彩”。
- 实际结果：自动化部分已通过：`scripts/feedback-primitives.test.mjs`（12/12 pass）已验证 `InlineHint` 五态（`neutral`/`info`/`success`/`warning`/`danger`）图标选择与无底无框样式，FE-04/FE-05 静态审计与单测已确认正常态转 L1/L2、缺失态对齐 L3 锚线且无彩中套彩；**待真机浏览器目视复核**四档阶梯视觉区分度。
- 结果：未执行
- 证据/缺陷：无（自动化已通过，待浏览器目视）

### TC-006 「我的订单」页面 Tab、状态列与表格链接降噪验收

- 优先级：P0
- 关联验收标准：`AC-010`、`BR-001`、`BR-004`
- 模块与页面入口：商城用户端「我的订单」（`/commerce/my-orders`）
- 执行方式：手工交互与目视验收
- 依赖关系：依赖 `FE-03` 完成
- 前置条件：使用买家账号登录，且账号下同时包含「已完成 / 已续期」订单与至少 1 条「未成功」订单（且待付款/处理中为 0）。
- 测试步骤：
  1. 进入「我的订单」，观察顶部 5 个 `StatusTabs` 及表格第一屏整体视觉。
  2. 分别观察「订单信息」列订单号常态与鼠标悬停状态、「交付状态」列正常订单与未成功订单、以及右侧「操作」列按钮主次层级。
  3. 切换「全部」「已完成」「未成功 / 异常」Tab 及时间筛选按钮，点击订单号打开详情抽屉。
- 预期结果：
  1. 顶部 `待付款 0` / `处理中 0` 静默无彩框；表格多行「已完成 / 已续期」为绿点 + 深灰字，「未成功」轻红柔底第一时间跳出。
  2. 订单号常态为深灰等宽字体，鼠标悬停/聚焦时高亮为主色并出下划线；操作列首个主动作突出，次要动作不抢主视觉。
  3. 筛选与点击详情功能正常，Console 与 Network 无报错。
- 实际结果：自动化静态与组件回归已通过：`scripts/commerce-unified-payment.test.mjs`（17/17 pass）与 `scripts/commerce-admin.test.mjs`（73/73 pass）已验证 `toBuyerOrderStatusTabs` 中性正名、`orders-list.vue` 个人模式 `.order-no-link--quiet` 安静订单号与 `.orders-row-actions--personal` 次动作弱化、以及时间范围圆角胶囊保留；**待真机浏览器目视复核**买家账号实机交互与 Console/Network。
- 结果：未执行
- 证据/缺陷：无（自动化已通过，待浏览器目视）

### TC-007 「余额明细」与流水表业务分类中性化验收

- 优先级：P0
- 关联验收标准：`AC-011`、`BR-002`
- 模块与页面入口：商城用户端「我的资产 → 余额明细」（`/commerce/my-assets`）及运营端账本/资产调整弹窗
- 执行方式：自动 + 手工交互验收
- 依赖关系：依赖 `FE-03`、`FE-06` 完成
- 前置条件：账号存在「商品购买」「人工调整」「充值到账」等多类收支流水（如含兜底入账或退款冻结更佳）。
- 测试步骤：
  1. 进入「我的资产 → 余额明细」，观察顶部概览卡片「当前可用余额」旁的「正常」状态与右侧收入/支出统计。
  2. 观察表格「类型」列与「变动金额」列视觉对比，分别切换 `全部 / 收入 / 支出` 过滤按钮。
  3. 检查运营端资产流水（`ledger.vue`）与资产逆向调整来源卡片（`asset.vue`）中的来源标签。
- 预期结果：
  1. 顶卡「正常」呈现轻量绿点 + 深灰字；「商品购买」「人工调整」「充值到账」全部呈无圆点中性灰微胶囊，彻底消除琥珀黄贴纸与红绿撞色。
  2. 视线可快速聚焦在「变动金额」列的红绿正负数值；仅 `REFUND_HOLD`（退款冻结）与兜底入账保留 `warning` 语义提醒。
  3. 筛选与关联订单跳转正常，Console 与 Network 无报错。
- 实际结果：自动化部分已通过：`scripts/commerce-admin.test.mjs`（73/73 pass）已验证 `ENTRY_SOURCE_META` 6 项常规分类正名 `'info'`、`REFUND_HOLD` 保留 `'warning'`、`ledger.vue` 零 `<el-tag>` 且非冻结走 `variant="category"`、`asset.vue` 冲正来源分类标签及「全部 / 收入 / 支出」圆角胶囊保留；**待真机浏览器目视复核**余额明细页收支焦点与跳转交互。
- 结果：未执行
- 证据/缺陷：无（自动化已通过，待浏览器目视）

### TC-008 「统一支付平台」去绿块化（L1/L2）与前置缺失（L3）全场景验收

- 优先级：P0
- 关联验收标准：`AC-012`、`BR-001`、`BR-003`、`BR-005`、`EX-005`
- 模块与页面入口：运营端「统一支付平台」（`/commerce/payment-settings`）
- 执行方式：手工交互与目视验收
- 依赖关系：依赖 `FE-04` 完成
- 前置条件：使用具备 `commerce:payment:settings:view` 与 `edit` 权限的管理员账号；分别准备（A）3/3 全部就绪租户 与（B）缺少回调域名等前置项的未就绪租户。
- 测试步骤：
  1. 在（A）全部就绪租户进入「统一支付平台」，观察页头状态区、页头操作按钮、折叠态直付开店配置栏及「商品在线直付」卡片。
  2. 点击「展开检查项」核对展开后 3 步卡片状态；切换至「充值档位与限额」Tab，观察并尝试切换对称的「开放余额充值」开关卡（弹窗确认后点取消以防改动线上数据）。
  3. 切换至（B）前置缺失租户，观察页头状态点、顶部配置缺失横幅及「商品在线直付」卡片底部待配置列表。
- 预期结果：
  1. 就绪态：页头为紧凑点状状态串且仅留「买家收银台预览 + 刷新最新状态」（已精简移除反向停用按钮）；折叠配置栏为 L2 中性表面 + 小绿勾 + 中性灰 `AES-256-GCM` 徽标（无绿底、无绿中套绿）；直付卡片无绿色外框，底部为 L1 无底无框 `<inline-hint tone="success" />`。
  2. 「充值档位与限额」Tab 顶部存在对称「开放余额充值」开关卡，触发 `confirmAction` 弹窗时危险警示清晰；取消后配置数据不变。
  3. 前置缺失态：直付状态点自动切为琥珀点，向导与卡片底部缺失列表呈 L3 左侧 `3px` 实色琥珀锚线 + 极轻柔底。
- 实际结果：自动化部分已通过：`scripts/commerce-unified-payment.test.mjs`（17/17 pass）与 `scripts/commerce-admin.test.mjs`（73/73 pass）已验证 `payment-settings.vue` `#status` 紧凑点状摘要与移除页头反向开关、`payment-configuration.vue` L2 折叠向导/中性加密徽标/直付卡 L1+L3/`pricing` Tab 对称「开放余额充值」开关卡及 `confirmAction` 确认与只读拦截；**待真机浏览器目视复核**就绪租户与前置缺失租户完整交互。
- 结果：未执行
- 证据/缺陷：无（自动化已通过，待浏览器目视）

### TC-009 全仓门面、其余 `StatusTabs`、横向页面与多主题/多视口回归验收

- 优先级：P1
- 关联验收标准：`AC-007`、`AC-012`
- 模块与页面入口：首页（`wel/index.vue`）、右上角收件箱抽屉（`top-inbox.vue`）、商品管理（`catalog`）、优惠码管理（`promo-codes`）、卡密库存（`inventory`）、充值/直付记录、系统菜单（`system/menu`）、邮件诊断、个人中心（`user/info`）
- 执行方式：手工抽查（多主题 + 多视口）
- 依赖关系：依赖 `FE-05`、`FE-06` 完成
- 前置条件：环境就绪，可切换 浅色 / 暗黑 及 Ocean Blue / Graphite 预设。
- 测试步骤：
  1. 在 `1440px`、`1024px`、`375px` 视口下分别切换浅色、暗黑与 Graphite 主题，抽查首页工作台、收件箱抽屉、商品/优惠码/库存/支付路由/商城设置/个人中心页面，核验系统主导航栏未发生意外改动。
  2. 打开一次提示词管理版本对比抽屉（`prompt-version-drawer.vue`），确认代码 Diff 增删行语法高亮未受影响。
- 预期结果：
  1. 全仓状态标签语言统一为方案 A，`promo-codes` 页头仅留刷新与新建并在 `#status` 旁提供内联开关，`system/menu`「菜单 / 按钮」与全仓「只读」均呈中性标签；系统主导航栏保持不变。
  2. 所有 `StatusTabs` 中性页签无 Sky 蓝污染、零值不亮彩点；多余全绿横幅与设置侧栏硬边框胶囊已降噪，暗黑与 Graphite 预设清晰可读。
  3. 代码 Diff 增删行高亮保持完整。
- 实际结果：自动化静态扫描与回归单测已通过：FE-05（22 文件）与 FE-06（33 文件）全部验收通过，全仓非 `neutral` 只读标签归 `0`，`scripts/commerce-promo.test.mjs`（8/8 pass）及全量 `pnpm run test`（303/303 pass）全绿，系统主导航（`top-menu.vue`/`sidebar/index.vue`/`tags.vue`）与 `prompt-version-drawer.vue` 代码 Diff 哈希 0 改动；**待真机浏览器目视复核** `1440px`/`1024px`/`375px` 多视口与浅色/暗黑/Ocean/Graphite 主题切换。
- 结果：未执行
- 证据/缺陷：无（自动化已通过，待浏览器目视）

### TC-010 全量工程门禁、规范文档一致性与生产构建验收

- 优先级：P0
- 关联验收标准：`AC-013`、`AC-014`
- 模块与页面入口：Saber 工程脚本与文档资产（`scripts/`、`doc/guide/color-system-guidelines.md`、`AGENTS.md`）
- 执行方式：自动执行 + 静态核对
- 依赖关系：依赖 `FE-06`、`FE-07` 完成
- 前置条件：全部代码与规范文档修改已落盘。
- 测试步骤：
  1. 依次执行 `pnpm run check && pnpm run build` 与 `node scripts/style-audit.mjs --report`。
  2. 检查 `doc/guide/color-system-guidelines.md` 与 `AGENTS.md` 第 6.1 / 8 节对方案 A、L0–L3 阶梯与分类中性化的描述，以及全部文档相对链接可达性。
- 预期结果：
  1. `type-check`、`style-audit`（0 违规、0 陈旧基线与例外）、`i18n-audit`、`test`（0 失败 / 0 跳过）与 `build` 全部 exit `0`。
  2. 文档规范内容与代码实现 100% 一致，无断链。
- 实际结果：`2026-12-07` 全量执行通过——① `pnpm run check` exit 0（`type-check` 0 报错、`style-audit --fail-on-stale` 0 新增违规 / 0 陈旧例外、`i18n-audit` 5565 词条 / 325 文件通过、`pnpm run test` **303/303 pass**、0 失败 / 0 跳过）；② `pnpm run build` exit 0（`2453 modules transformed`，`built in 17.51s`）；③ `node scripts/style-audit.mjs --report` exit 0（172 既有例外无新增，基线孤儿 Token 15 项无新增）；④ `doc/guide/color-system-guidelines.md`（22/22 链接有效）、`AGENTS.md`（1/1 链接有效）与 `REQ`/`DESIGN`/`TEST-REQ-2026-054`、`requirements-index.md` 全部相对链接 0 断链且规范描述与代码 100% 一致。
- 结果：通过
- 证据/缺陷：无（全量自动化门禁与构建 exit 0）

---

## 5. 验收标准与业务规则覆盖矩阵

| 需求条款 / 规则 | 描述摘要 | 关联用例 |
| --- | --- | --- |
| `AC-001` | 柔底 `8%/13%`、边框 `18%/22%` 达 WCAG AA 且 Schema 100% 一致 | `TC-001` |
| `AC-002` | `<el-alert is-light>` L3 中性外框 + 左侧 `3px` 锚线 + 中性高对比正文 | `TC-002` |
| `AC-003` | `StatusTag` 常规态无底无框极简圆点（方案 A） | `TC-003` |
| `AC-004` | `StatusTag` `danger`/`warning` 自动保留无硬框轻柔底 | `TC-003` |
| `AC-005` | `StatusTag` `variant="category"` 无点灰胶囊与 `:dot="false"` 自动回退 `soft` | `TC-003` |
| `AC-006` | `StatusTabs` `count === 0`（含 `'0'`）零值隐点降三级灰 | `TC-004` |
| `AC-007` | 全仓 5 处 `StatusTabs` 中性正名、选中柔主色与条件高亮 | `TC-004`, `TC-009` |
| `AC-008` | `InlineHint` 新增 `neutral`/`success` 无底无框扩展 | `TC-005` |
| `AC-009` | 全站 L0–L3 四档说明与横幅视觉阶梯建立，消除绿中套绿 | `TC-005`, `TC-008` |
| `AC-010` | 「我的订单」Tab 降噪、状态圆点与表格链接/操作主次降噪 | `TC-006` |
| `AC-011` | 「余额明细」与流水表业务分类中性化，焦点让位给变动金额列 | `TC-007` |
| `AC-012` | 「统一支付平台」及横向页面去绿块（L1/L2）、缺失呈 L3 锚线、页头降噪 | `TC-008`, `TC-009` |
| `AC-013` | `pnpm run check && pnpm run build` 全量通过 | `TC-010` |
| `AC-014` | `color-system-guidelines.md` 与 `AGENTS.md` 规范同步且无断链 | `TC-010` |
| `BR-001` | 85/10/5 色彩预算与安静正常态 | `TC-003`, `TC-005`, `TC-006`, `TC-008` |
| `BR-002` | 分类 ≠ 状态铁律（禁用红黄绿状态色与圆点） | `TC-003`, `TC-007` |
| `BR-003` | 禁止彩中套彩 | `TC-005`, `TC-008` |
| `BR-004` | Tab 零值静默与中性正名 | `TC-004`, `TC-006` |
| `BR-005` | 警示后置确认原则（页头按钮去常驻橙框，弹窗展示警示） | `TC-008` |
| `BR-006` | 门禁零妥协（不放宽 WCAG AA 或新增例外） | `TC-001`, `TC-010` |

---

## 6. 缺陷记录

| 缺陷编号 | 关联用例 | 严重级别 | 问题描述 | 状态 |
| --- | --- | --- | --- | --- |
| 暂无 | — | — | 自动化门禁阶段 0 遗留缺陷（Wave 1 过程核验发现的 `StatusTag` 显式变体优先级、`SettingsRail` 基础边框缺口均已当场闭环并通过复验） | — |

---

## 7. 测试汇总

| 指标 | 数量 |
| --- | ---: |
| 用例总数 | 10 |
| 通过 | 2 |
| 失败 | 0 |
| 阻塞 | 0 |
| 不适用 | 0 |
| 未执行 | 8 |

### 测试结论

- 结论：**工程自动化门禁全绿通过（2/10 自动化用例通过，8/10 含真机浏览器目视用例待用户复核）**
- 已完成项：
  - `TC-001`、`TC-010` 两项纯自动化/静态门禁用例均已实测通过；
  - `pnpm run check`（`type-check` + `style-audit --fail-on-stale` + `i18n-audit` + 303/303 单元测试）、`pnpm run build`（2453 模块，17.51s）与 `node scripts/style-audit.mjs --report` 全部以退出码 `0` 通过，0 新增违规、0 跳过用例、0 断链；
  - `TC-002`~`TC-009` 对应的组件单测、回归测试与边界红线（主导航 0 改动、`prompt-version-drawer.vue` 代码 Diff 0 改动、列表筛选圆角胶囊完整保留、全仓非 `neutral` 只读标签归 0）均已完成自动化验证。
- 未完成项：`TC-002`~`TC-009` 共 8 项包含真机浏览器目视与交互验证的用例（需用户在已启动前后端服务的浏览器环境下，按浅色 / 暗黑及 7 组预设重点测 Ocean Blue 与 Graphite，覆盖 `1440px` / `1024px` / `375px` 视口完成最终目视复核）。
- 遗留风险：无阻断工程风险；所有 `AC-001`~`AC-014` 与 `BR-001`~`BR-006` 均已完成代码与自动化校验闭环。

---

## 8. 变更记录

| 日期 | 版本 | 变更内容 | 修改人 |
| --- | --- | --- | --- |
| `2026-12-07` | `0.1` | 初稿：建立 `TEST-REQ-2026-054` 测试基线、自动化门禁计划、10 项可执行测试用例与 AC/BR 覆盖矩阵（Wave 0） | Antigravity |
| `2026-12-07` | `0.2` | 同步范围定稿：更新 `TC-008` 精简页头与充值对称开关卡、`TC-009` 全仓门面与分类/只读回归，明确不改主导航与保留列表胶囊筛选 | Antigravity |
| `2026-12-07` | `1.0` | 回填 `FE-01`~`FE-08` 全量工程自动化门禁实测结果（`pnpm run check` 303/303 pass、`pnpm run build` exit 0、`style-audit --report` exit 0），`TC-001`/`TC-010` 标记通过、`TC-002`~`TC-009` 补充自动化证据并保留未执行待真机目视复核 | Antigravity |
