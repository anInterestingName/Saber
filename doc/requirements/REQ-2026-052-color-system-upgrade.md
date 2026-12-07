# 色彩管理体系重构、单轨语义色收口与现代 SaaS 视觉主题升级需求文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 需求名称 | 色彩管理体系重构、单轨语义色收口与现代 SaaS 视觉主题升级 |
| 需求编号 | `REQ-2026-052` |
| 文档版本 | `1.0` |
| 所属模块 | Saber 主题 Token（`styles/theme`）、色彩引擎（`utils/theme`）、外观设置入口（`setting`/`auth-layout`/`user-info`/`search`）、首屏加载与第三方样式适配 |
| 目标版本/迭代 | Saber 5.x / 色彩体系升级（Wave 1–3：`FE-01`~`FE-06` 已实现，待后端联调验收） |
| 文档状态 | 开发中 |
| 产品负责人 | Antigravity |
| 技术负责人 | Antigravity |
| 创建日期 | `2026-12-07` |
| 最后更新日期 | `2026-12-07` |
| 关联事项 | 数据库设计：不涉及 · [详细设计](../design/DESIGN-REQ-2026-052-color-system-upgrade.md) · [测试文档](../test/TEST-REQ-2026-052-color-system-upgrade.md) |

---

## 2. 摘要与目标

### 2.1 摘要

当前 Saber 的色彩与主题体系虽已具备 `tokens.scss` 与 `style-audit` 防硬编码门禁，但在实际渲染与可访问性上仍存在六项结构性问题：第一，Element Plus 默认语义色（`--el-color-success`/`warning`/`danger`/`info`）未与 Saber 手调状态色（`--saber-status-*`）收口，导致 `<el-tag>`（230 处）、`<el-alert>`、`<el-button>` 与 `<status-tag>`（227 处）在同屏下出现双色盘割裂且暗黑混底发脏；第二，单一 `--el-color-primary` 同时充当实心填充与画布文本色，亮色预设（日暮黄/明青/极光绿）在浅底不可读、深色预设（极客蓝/酱紫）在暗底对比度不足 `3:1`；第三，暗黑模式下交互态色阶生成方向存在矛盾（Hover 混向暗表面 `#161b22` 而 Active 混向纯黑 `#000000`），且 sRGB 线性插值易发灰；第四，预设色盘沿用 Ant Design 4 九宫格高饱和纯色，存在双蓝冗余与语义撞色，缺少现代 SaaS 极简黑白及低疲劳靛蓝；第五，全局 `tokens.scss` 达 518 行且混杂业务/设置 Token、浅色五层表面同为 `#ffffff` 导致层级扁平、三级辅助文本 `#858e9b` 在白底仅 `3.31:1`；第六，首屏刷新存在主题闪烁（FOUC），且 `nprogress`、WangEditor、滚动条与文本选中态未完整联动主题。

本次升级锁定 **路线 A（现代 SaaS 融合风）**：融合 Stripe/飞书的浅色冷灰层叠质感、GitHub/Linear 的克制冷蓝灰暗黑体系，以及 Radix/Material Design 3 的“实心填充与文本色解耦”方法论，在不新增第三方依赖与不改变业务接口的前提下，完成全站色彩体系重构与无障碍达标。

### 2.2 需求目标

1. **单轨语义色收口**：消除 Element Plus 与 Saber 状态色双色系割裂，使全站状态标签、按钮、警示、表单错误在浅/深模式下保持统一 Emerald / Amber / Rose-Red / Sky 色相与高可读性。
2. **可访问性主色升级**：通过“实心填充（Fill）+ 画布文本（Text）+ 填充前景（On-Primary）”三角色解耦及 OKLCH 感知色阶引擎，确保 7 组现代双端预设主色在明/暗模式下均通过 WCAG 2.1 AA 对比度校验。
3. **三层 Token 与现代层叠视觉**：建立 `Primitives → Semantic → Element Bridge` 三层 Token 架构，下沉业务 Token，优化浅色画布与卡片层叠质感，将浅色三级文本对比度提升至 AA 达标，并可选支持“深色侧栏”。
4. **首屏零 FOUC 与全站细节统一**：首帧渲染前同步生效主题与主色，统一 `loading.css`、`nprogress`、WangEditor 暗黑态、滚动条与 `::selection`，同时确保老用户历史配置平滑无损迁移。

| 指标 | 当前值 | 目标值 | 统计口径 |
| --- | ---: | ---: | --- |
| 预设主色 × 明/暗文本对比度 | 部分仅 `1.78`–`2.96:1` | **全部 ≥ `4.5:1`**（UI/大字 ≥ `3.0:1`） | WCAG 2.1 AA 自动计算门禁 |
| 语义色体系数量 | 2 套（EP 原生 + Saber 状态色） | **1 套单轨收口** | `element-bridge` 与 `status-tag` 同源 |
| 浅色 `--saber-text-tertiary` 对比度 | `3.31:1`（白底）/ `3.12:1`（侧栏） | **≥ `4.5:1`**（目标 `4.83:1` / `4.55:1`） | `#6b7280` 对 `#ffffff` 与 `#f7f8fa` |
| 首屏刷新主题 FOUC | 存在闪白/闪黑 | **0 闪烁** | `<head>` Pre-Paint 同步写入 |
| `style-audit --fail-on-stale` 违规 | `0` | **保持 `0`** | `pnpm run style-audit` 门禁 |
| 新增 npm 运行时/构建依赖 | — | **`0`** | `package.json` 与 `pnpm-lock.yaml` 无新增包 |

### 2.3 非目标（范围外）

- **不新增后端接口与数据库变更**：主题、主色、侧栏色调等外观偏好继续纯客户端存储于 `localStorage`，不修改 `go-blade`、PostgreSQL 表结构或 OpenAPI 契约。
- **不引入新的 CSS 框架或风格工具链**：不引入 Tailwind CSS、UnoCSS、Stylelint 或第二套 UI 组件库，OKLCH 转换与对比度算法以轻量纯 TypeScript 实现。
- **不改变业务页面功能逻辑、路由与权限**：不调整任何业务接口参数、权限码、租户边界与表单校验规则。
- **本期不开放任意 HEX 自由取色器 UI**：界面仅展示 7 组经 WCAG 校验的精选双端预设（底层 OKLCH 引擎仍对外部写入的任意 6 位 HEX 提供合规兜底）。

---

## 3. 用户故事与范围

### 3.1 用户故事

| 故事编号 | 优先级 | 用户故事 | 典型场景 | 依赖 |
| --- | --- | --- | --- | --- |
| `US-001` | Must | 作为后台日常操作员，我希望系统内所有成功、警告、危险、信息标签与按钮保持同一套色彩语言，不要同一页面出现两种不同绿色或红色。 | 在订单列表、退款审核抽屉、个人中心同时看到 `<status-tag>`、`<el-tag>` 与 `<el-button>` | 无 |
| `US-002` | Must | 作为偏好个性化主题的用户，我希望切换任意内置主色或切换浅/深模式后，按钮文字、侧栏选中项、链接和表单控件都清晰可读，不会发灰或融入背景。 | 在界面设置抽屉或登录页切换 Ocean / Indigo / Graphite / Violet / Teal / Emerald / Rose | 无 |
| `US-003` | Must | 作为长时间使用管理台的运营人员，我希望浅色模式下页面画布与搜索/列表卡片有清晰的层叠界限，次要提示文字不再偏淡难辨；如习惯经典后台对比感，也能开启深色侧栏。 | 在 `1440px` 宽屏工作区扫描多列表格、查询栏与侧边导航 | `US-001` |
| `US-004` | Must | 作为暗黑模式或跟随系统外观的用户，我希望刷新浏览器时不再先闪一下亮白加载页才变成深色。 | 处于深色模式按 F5 刷新页面或新开标签页进入系统 | `US-002` |
| `US-005` | Should | 作为公告编辑人员和系统用户，我希望路由进度条、富文本编辑器、滚动条和选中文本的高亮色都能与当前主题与主色协调。 | 暗黑模式下打开通知公告富文本编辑器、拖拽滚动条或观察顶部进度条 | `US-001`, `US-002` |
| `US-006` | Must | 作为升级前的存量老用户，我希望浏览器本地已保存的历史主题色在系统升级后能自动平滑对应到新版合规主色，不会崩溃或丢失外观设置。 | 升级前 `localStorage` 已存旧版 `#1677ff`、`#faad14`、`#722ed1` 等配置直接访问新版 | `US-002` |

### 3.2 范围内

- **主题样式层（`src/styles/theme/`、`src/styles/`、`src/views/commerce/styles/`）**：
  - 将 `tokens.scss` 重构为 `primitives.scss`、`semantic.scss`、`element-bridge.scss`、`settings-tokens.scss` 并由 `tokens.scss` 聚合导出；
  - 将商城封面 Token 下沉至 `src/views/commerce/styles/cover-tokens.scss`；
  - 收口单轨语义色、优化浅色表面层级与三级文字对比度、新增 8 色可视化色板 `--saber-chart-1..8`、补充可选深色侧栏样式及 `prefers-contrast: more`；
  - 统一 `element-plus.scss`、`login.scss`、`mixin.scss`、`common.scss` 中的 `nprogress`、`::selection`、滚动条与反色前景覆盖。
- **主题引擎与状态管理（`src/utils/theme.ts`、`src/types/setting.ts`、`src/config/website.ts`、`src/store/common.ts`）**：
  - 实现轻量零依赖 OKLCH 感知色阶引擎与明/暗成对主色解析；
  - 升级为 7 组现代双端预设主色并提供历史 9 色平滑迁移映射；
  - 扩展 `AppSetting.sidebarTheme?: 'auto' | 'dark'`，并将新用户默认主题 `theme` 调整为 `'system'`（已有本地持久化设置不受影响）。
- **外观设置入口与公共组件（`setting.vue`、`auth-layout/main.vue`、`views/user/info.vue`、`page/index/search.vue`、`list-panel`、`status-tabs`、`status-tag`）**：
  - 4 处外观入口同步新版色盘、主题切换 View Transition 渐进增强及（设置抽屉/个人中心）深色侧栏开关；
  - 补全主色填充前景 `--saber-text-on-primary` 绑定与业务公共组件 accent 变量迁移；
  - 同步更新 `src/lang/locales/{zh-cn,en}/layout.ts`、`user.ts` 词条。
- **首屏防 FOUC 与第三方适配（`index.html`、`public/css/loading.css`、`notice-editor.vue`）**。
- **工程门禁与自动化测试（`scripts/style-audit.mjs`、`scripts/color-system.test.mjs`）**。

### 3.3 范围外

- 在线可视化自定义 RGB/HEX 调色板选择器与服务端用户配置同步。
- 全站业务图表库引入或数据可视化页面新建。
- 业务页面既有业务布局、表格列宽与表单交互重构。

---

## 4. 业务流程

### 4.1 流程说明

- 前置条件：用户通过现代浏览器访问 Saber 登录页或已登录主工作区。
- 触发入口：页面首次文档解析（Pre-Paint）、Vue 应用初始化、或用户在 4 处外观入口触发修改。
- 最终结果：首帧即呈现正确明暗画布与主色，运行期所有 Element Plus 控件、Saber 公共组件及第三方控件保持单轨语义色与 WCAG AA 可读性，偏好持久化至本地存储。

1. 浏览器加载 `index.html` `<head>` 时，同步内联脚本读取 `localStorage` 中 `saber-setting`（兼容 `utils/store.ts` 包装格式）与系统偏好 `prefers-color-scheme`，在首帧绘制前设置 `html.dark`、`data-sidebar-tone` 及主色 CSS 变量。
2. `main.ts` 初始化 `useCommonStore`，对历史 `setting` 执行规范化与老 9 色平滑迁移，调用 `applyTheme()` 计算三角色主色变量与完整 OKLCH 色阶并写入根元素，同时动态刷新 SVG Favicon。
3. 用户在界面设置抽屉（`setting.vue`）、个人中心（`user/info.vue`）、登录页右上角工具栏（`auth-layout`）或命令面板（`search.vue`）修改主题模式、主色或侧栏色调时，更新 `commonStore` 持久化并触发 `applyTheme()`（若环境支持且未开启减弱动态效果，则包裹 `document.startViewTransition`）。

### 4.2 业务流程图

```mermaid
flowchart TD
    A(["浏览器访问 Saber"]) --> B["head 内联脚本读取 saber-setting 与系统偏好"]
    B --> C{"本地配置合法且存在?"}
    C -- "是" --> D["解析主题模式/主色/侧栏色调并首帧挂载 class 与 CSS 变量"]
    C -- "否/异常" --> E["按 system 偏好降级并写入默认 Ocean 蓝主色"]
    D --> F["Vue 启动: commonStore 执行历史 9 色迁移与校验"]
    E --> F
    F --> G["applyTheme(): 计算 OKLCH 色阶与三角色主色变量"]
    G --> H["渲染页面: 单轨语义色 + 层叠表面 + 第三方联动"]
    H --> I{"用户在 4 处入口切换外观?"}
    I -- "否" --> Z(["保持稳定运行"])
    I -- "是" --> J["更新 commonStore 并持久化 localStorage"]
    J --> K{"支持 ViewTransition 且非 reduce-motion?"}
    K -- "是" --> L["startViewTransition 平滑过渡并执行 applyTheme()"]
    K -- "否" --> M["直接执行 applyTheme()"]
    L --> Z
    M --> Z
```

### 4.3 异常与替代流程

| 编号 | 触发条件 | 系统行为 | 用户提示 | 数据是否改变 |
| --- | --- | --- | --- | :---: |
| `EX-001` | 老用户 `localStorage` 存储旧版 9 色（如 `#1677ff`、`#faad14` 等） | `normalizePrimaryColor` 按迁移映射表无损映射至新版对应预设并保存 | 无感知平滑升级，高亮对应新色块 | 是（更新为新版标准 HEX） |
| `EX-002` | 本地 `saber-setting` JSON 损坏或字段值非法 | `<head>` 脚本 `try/catch` 安全忽略；`createSetting` 自动回退 `website.setting` 默认值（`theme: 'system'`、`#2563eb`、`sidebarTheme: 'auto'`） | 正常渲染默认外观，不白屏不报错 | 是（修复为有效默认值） |
| `EX-003` | 写入了预设外的任意合法 6 位 HEX（如自动化测试或外部注入） | OKLCH 引擎按当前明/暗模式实时生成满足 AA 对比度的 `text`、`soft`、`light-*`、`dark-2` 与 `on-primary` | 正常着色且文本保持可读 | 否 |
| `EX-004` | 浏览器不支持 `document.startViewTransition` 或用户系统开启 `prefers-reduced-motion: reduce` | 跳过视图过渡动画，同步直接更新 CSS 变量与根类名 | 立即生效，无眩晕动画 | 否 |
| `EX-005` | 用户开启系统高对比度模式（`prefers-contrast: more`） | 激活高对比度媒体查询增强边框、分隔线与焦点环可见性 | 界面边界与焦点显著强化 | 否 |

---

## 5. 功能需求与验收标准

### 5.1 `REQ-001` 单轨语义色收口与 Element Plus 桥接统一

- 关联用户故事：`US-001`
- 优先级：Must
- 处理规则：
  1. 在主题桥接层统一覆写 `--el-color-{success,warning,danger,error,info}` 及对应 `-light-3`、`-light-5`、`-light-7`、`-light-8`、`-light-9`、`-dark-2` 变量。
  2. Element Plus 语义色以 Saber 的 Emerald / Amber / Rose-Red / Sky 为唯一真源，`--saber-status-*` 与 `--el-color-*` 引用同一底层原语阶梯。
  3. 暗黑模式下语义色 `-light-9` 柔底必须基于冷蓝灰卡片表面 `--saber-surface`（`#161b22`）混合生成，严禁混向纯黑。
- 验收标准：
  - `AC-001`：Given 处于浅色或暗黑模式，When 同页渲染 `<status-tag>`、`<el-tag>`、`<el-alert>` 与语义 `<el-button>`，Then 同一语义类别（成功/警告/危险/信息）的色相、明度协调一致且暗黑柔底无脏黑断层。
  - `AC-002`：Given 处于浅色或暗黑模式，When 计算上述语义组件在默认、柔底、实心填充下的文本对比度，Then 正文与标签文本对比度 ≥ `4.5:1`（按钮等 UI 大号强调满足对应等级）。

### 5.2 `REQ-002` 填充/文本解耦主色模型、OKLCH 引擎与 7 组现代双端预设

- 关联用户故事：`US-002`, `US-006`
- 优先级：Must
- 处理规则：
  1. 主色输出拆分为三角色：`--el-color-primary` / `--saber-accent`（实心填充）、`--saber-accent-text`（画布与柔底上的文本/图标/链接/激活态）和 `--saber-text-on-primary`（实心主色填充上的前景文字与图标）。
  2. 实现零依赖 OKLCH 色彩转换与混色引擎，修正暗黑交互色阶方向（Hover 适度提亮、Active 反馈协同、避免 sRGB 混色发灰）。
  3. 预设色盘精简并升级为 **7 组明暗双端手工校准预设**：Ocean（默认 `#2563eb`）、Indigo（`#4f46e5`）、Graphite（`#18181b` / 暗 `#f4f4f5`）、Violet（`#7c3aed`）、Teal（`#0d9488`）、Emerald（`#059669`）、Rose（`#e11d48`）。
  4. 提供历史 9 色至新版 7 组预设的幂等迁移映射，保证升级前存量用户无损过渡。
- 验收标准：
  - `AC-003`：Given 切换任意一组预设主色并分别处于浅色与暗黑模式，When 检查主色文字、链接按钮、侧栏激活项与实心主按钮，Then 文本对比度全部 ≥ `4.5:1`、按钮对比度符合规范，Graphite 在暗黑下呈现白底深字高对比极简按钮。
  - `AC-004`：Given `localStorage` 预置旧版 9 个主色之一，When 应用启动并读取配置，Then 自动迁移为对应新版标准主色并在设置面板高亮选中对应色块。

### 5.3 `REQ-003` 三层 Token 架构、浅色层叠升级与可选深色侧栏

- 关联用户故事：`US-003`
- 优先级：Must
- 处理规则：
  1. 将原单文件 `tokens.scss` 收敛为 `primitives.scss`（单一冷灰中性阶梯 + 语义原语）、`semantic.scss`（全局表面/文字/边框/状态/图表色板）、`element-bridge.scss`（Element Plus 映射）与 `tokens.scss`（统一入口）；下沉 `--saber-settings-*` 与 `--saber-commerce-cover-*`，清理 `html.dark` 冗余重复变量。
  2. 浅色模式重构层叠明度：画布 `--saber-canvas: #f7f8fa`，卡片表面 `--saber-surface: #ffffff`（`SearchPanel` 同步改为 `--saber-surface`），弱底 `--saber-surface-muted: #f4f6f9`。
  3. 浅色 `--saber-text-tertiary` 加深至 `#6b7280`，确保白底与导航栏底对比度均 ≥ `4.5:1`。
  4. 扩展 `AppSetting.sidebarTheme?: 'auto' | 'dark'`，支持在浅色整体风格下独立开启“深色侧栏”（复用暗黑侧栏语义变量，通过 `data-sidebar-tone="dark"` 挂载，零新增重复硬编码）。
- 验收标准：
  - `AC-005`：Given 处于浅色模式，When 查看包含 `SearchPanel` 与 `ListPanel` 的业务页面，Then 浅灰画布与纯白面板呈现清晰层叠界限，且三级辅助文本在白底与侧栏底均达到 AA 标准。
  - `AC-006`：Given 浅色模式下开启“深色侧栏”，When 切换侧栏折叠、子菜单悬浮及主色，Then 侧栏稳定呈现暗色质感且激活态、焦点环与图标清晰可读。

### 5.4 `REQ-004` 全站外观入口同步与反色前景全组件补全

- 关联用户故事：`US-002`, `US-003`
- 优先级：Must
- 处理规则：
  1. `setting.vue`、`auth-layout/main.vue`、`views/user/info.vue`、`page/index/search.vue` 同步新版 7 色预设、深色侧栏控制（抽屉与个人中心）及双语词条（`zh-cn` 与 `en`）。
  2. 修复 `login.scss` `.login-submit`、`auth-layout` 与 `user/info.vue` 色块激活态写死 `--saber-text-on-accent` 的问题，统一使用 `--saber-text-on-primary`。
  3. 补齐 Element Plus 依赖主色背景的前景色覆盖（激活分页页码、Checkbox/Radio 勾选、Dark Tag、Segmented、日期选择器选中项等）。
  4. 页面中主色文字（如侧栏激活、导航标签激活、链接与强调标签）统一消费 `--saber-accent-text`。
- 验收标准：
  - `AC-007`：Given 选择 Graphite（暗黑模式为浅亮主色 `#f4f4f5`）或其他亮色/深色主色，When 检查登录按钮、设置色块勾号、分页当前页、多选框及暗黑模式文字，Then 前景图标与文字均自动反色且清晰无误。

### 5.5 `REQ-005` 首屏防 FOUC 与第三方样式联动

- 关联用户故事：`US-004`, `US-005`
- 优先级：Should
- 处理规则：
  1. 在 `index.html` `<head>` 增加同步防闪屏脚本，直接解析 `localStorage` 中的 `saber-setting` 与系统外观并写入初始根属性与主色变量；同步改造 `public/css/loading.css` 消费统一变量并以 `#0d1014` 作为暗黑兜底。
  2. 覆写 `nprogress` 顶部进度条样式跟随 `--el-color-primary`。
  3. 补齐 `notice-editor.vue` 中 WangEditor 暗黑变量（Hover、激活、下拉框、弹窗与占位色）。
  4. 优化 `mixin.scss` 滚动条明暗主题与标准 `scrollbar-color`、添加全局 `::selection` 主色半透明选区高亮，以及主题切换 `startViewTransition` 渐进增强（尊重 `prefers-reduced-motion`）。
- 验收标准：
  - `AC-008`：Given 操作系统为浅色但用户设置了暗黑模式（或反向），When 按 F5 硬刷新页面，Then 从首帧 Loading 到应用挂载完成全程保持暗黑底色与对应主色，无闪白/闪黑现象。
  - `AC-009`：Given 切换暗黑模式与任意主色，When 触发页面跳转进度条、打开通知公告富文本编辑器、划词选中文字或滚动表格，Then 上述第三方与原生细节均正确跟随主题与主色。

### 5.6 `REQ-006` 自动化对比度门禁与存量配置兼容

- 关联用户故事：`US-002`, `US-006`
- 优先级：Must
- 处理规则：
  1. 更新 `scripts/style-audit.mjs` 允许 `src/styles/theme/*.scss` 作为集中 Token 源，并保持 `src/views/**` 与 `src/components/**` 零新增违规。
  2. 新增 `scripts/color-system.test.mjs`，自动化断言全预设 × 明/暗模式对比度、OKLCH 色阶方向、历史 9 色迁移、非法配置回退与 FOUC 逻辑兼容性，并纳入 `pnpm run test` / `pnpm run check`。
- 验收标准：
  - `AC-010`：Given 完成全部修改，When 执行 `pnpm run check` 与 `pnpm run build`，Then 全部类型检查、样式审计、i18n 审计、单元测试（含对比度门禁）与生产构建全绿通过。

---

## 6. 业务规则与状态

### 6.1 业务规则

| 规则编号 | 规则 | 适用范围 | 违反时行为 |
| --- | --- | --- | --- |
| `BR-001` | 业务页面与公共组件禁止硬编码原始色值、禁止直接使用写死颜色替代语义 Token | `src/views/**`、`src/components/**`、`src/page/**` | `style-audit` `UI001` 阻断报错 |
| `BR-002` | 主色填充色（`--el-color-primary`）与文本色（`--saber-accent-text`）职责严格分离，禁止将高亮度或低对比度填充色直接作为文本色 | `utils/theme.ts`、`styles/**`、公共组件 | 自动化对比度测试报错 |
| `BR-003` | 全站 7 组预设在 Light/Dark 下的正文/链接对比度必须 ≥ `4.5:1`，UI 组件与大号控件对比度必须 ≥ `3.0:1` | `scripts/color-system.test.mjs` | `pnpm run check` 失败退出 |
| `BR-004` | 新用户默认主题 `website.setting.theme` 为 `'system'`，默认主色为 `'#2563eb'`；已持久化本地配置的存量用户保留既有偏好并仅对已废弃色值做一对一平滑迁移 | `config/website.ts`、`store/common.ts`、`utils/theme.ts` | 引发存量用户外观突变或设置丢失 |

### 6.2 状态与迁移

本需求不涉及业务实体状态机，仅包含本地客户端 `AppSetting` 配置归一化迁移（旧版 9 色映射与新增可选字段 `sidebarTheme` 缺省归一化为 `'auto'`）。

---

## 7. 认证与访问边界

### 7.1 资源归属

| 资源 | 归属类型 | 归属字段 | 字段来源 | 说明 |
| --- | --- | --- | --- | --- |
| 外观偏好设置 (`saber-setting`) | 浏览器本地存储 | 无（键名 `${website.key}-setting`） | 前端 `useCommonStore` + `localStorage` | 仅影响当前浏览器外观显示，不涉及租户或服务端归属 |

### 7.2 当前访问规则

| 操作 | 是否需要登录 | 业务前置条件 | 失败行为 |
| --- | :---: | --- | --- |
| 登录页切换明暗外观与主色 | 否 | 无 | 损坏存储自动回退默认设置 |
| 工作台界面设置抽屉/个人中心/命令面板切换外观与深色侧栏 | 是 | 已登录进入主布局 | 损坏存储自动回退默认设置 |

---

## 8. 页面与交互要求

### 8.1 页面与操作

| 页面/入口 | 用户目标 | 主要操作 | 可见角色 | 原型链接 |
| --- | --- | --- | --- | --- |
| 全局界面设置抽屉 (`src/page/index/setting.vue`) | 随时调整整体风格、主色、侧栏色调与布局 | 切换 明亮/暗黑/跟随系统、点击 7 组主色色块、切换深色侧栏开关、恢复默认 | 所有已登录用户 | 无 |
| 登录与认证页工具栏 (`src/components/auth-layout/main.vue`) | 未登录态即可切换主题与主色 | 点击色调图标切换 7 组主色、点击日/月图标切换明暗模式 | 匿名/所有用户 | 无 |
| 个人中心外观页签 (`src/views/user/info.vue`) | 集中预览并设置主题与主色 | 选择风格卡片、7 组主色预览 Auth 缩略图、切换深色侧栏 | 所有已登录用户 | 无 |
| 命令面板 (`src/page/index/search.vue`) | 键盘快捷切换外观 | `Ctrl/⌘ + K` 执行切换明亮/暗黑/跟随系统 | 所有已登录用户 | 无 |

---

## 9. 质量要求与影响

### 9.1 非功能要求

| 类别 | 要求 | 验证标准 |
| --- | --- | --- |
| 性能与体验 | 首屏刷新零主题闪烁；`applyTheme()` 执行耗时 < 5ms | 实测首帧样式注入；无冗余重排或第三方库引入 |
| 可访问性 | 符合 WCAG 2.1 AA（正文 ≥ `4.5:1`、UI ≥ `3.0:1`），支持 `prefers-reduced-motion` 与 `prefers-contrast: more` | `scripts/color-system.test.mjs` 自动覆盖与浏览器实测 |
| 兼容性 | 完整兼容现有 Chrome/Edge/Firefox/Safari（`color-mix` 与可选 `startViewTransition` 渐进降级） | 各浏览器无控制台异常与样式崩溃 |

### 9.2 数据与接口影响

| 影响项 | 是否涉及 | 需求层说明 | 关联设计 |
| --- | :---: | --- | --- |
| 新增/修改数据实体 | 否 | 不涉及数据库与后端实体 | 不涉及 |
| 新增/修改 API | 否 | 不涉及接口契约变化 | [DESIGN-REQ-2026-052](../design/DESIGN-REQ-2026-052-color-system-upgrade.md) |
| 历史数据处理 | 是 | 仅客户端 `localStorage['saber-setting']` 历史 9 色向新版 7 色平滑映射 | [DESIGN-REQ-2026-052](../design/DESIGN-REQ-2026-052-color-system-upgrade.md) |
| 配置或部署变化 | 否 | 仅构建产物 `index.html` 与静态 CSS/JS 更新，不涉及环境变量或服务端变更 | [DESIGN-REQ-2026-052](../design/DESIGN-REQ-2026-052-color-system-upgrade.md) |
| 外部依赖 | 否 | 零新增 npm 包 | [DESIGN-REQ-2026-052](../design/DESIGN-REQ-2026-052-color-system-upgrade.md) |

### 9.3 依赖、风险与开放问题

| 编号 | 类型 | 内容 | 负责人 | 截止日期 | 状态/结论 |
| --- | --- | --- | --- | --- | --- |
| `ITEM-001` | 风险 | 将 `style-audit.mjs` 的免检路径从单一 `tokens.scss` 放宽至 `src/styles/theme/*.scss` 时，需确保仅限该目录下纯主题层文件，不能放宽至业务组件目录 | 前端负责人 | Wave 1 | 已在 `FE-01`/`FE-05` 精准放行 5 个规定文件并由 `style-audit.test.mjs` 回归锁定 |
| `ITEM-002` | 风险 | 更改默认主色（`#1677ff` → `#2563eb`）与默认主题（`light` → `system`）时，需核验 `scripts/*.test.mjs` 中既有测试夹具是否存在硬编码断言 | 测试/前端负责人 | Wave 3 | 已在 `FE-05` 全量核验并通过 `pnpm run test`（`289/289`） |

---

## 10. 评审与变更

### 10.1 需求评审清单

- [x] 摘要、目标、非目标和范围已明确（锁定路线 A 现代 SaaS 融合风）。
- [x] 用户故事可在目标迭代内完成。
- [x] 业务流程图与功能需求一致，并包含首屏 FOUC 与历史迁移分支。
- [x] 每项 Must 需求都有可测试的验收标准（`AC-001`~`AC-010`）。
- [x] 业务规则与约束明确且不引入新依赖。
- [x] 已确认不涉及后端、数据库与认证权限变更。
- [x] 已建立详细设计工单规划与测试基线文档。

### 10.2 变更记录

| 日期 | 版本 | 变更内容 | 原因 | 影响范围 | 修改人 |
| --- | --- | --- | --- | --- | --- |
| `2026-12-07` | `0.1` | 初稿：冻结色彩体系重构需求、路线 A 现代 SaaS 风格定位、定量对比度指标与 6 项功能需求 | 启动 `REQ-2026-052` 工单规划（Wave 0） | `Saber` 前端 | Antigravity |
| `2026-12-07` | `1.0` | 完成 `FE-01`~`FE-06` 前端全量实现、WCAG 2.1 自动化门禁（`289/289` 通过）、无后端 `/login` 浏览器验证与缺陷 `DEF-001` 修复，更新状态为「开发中（待联调验收）」 | Wave 1–3 交付与门禁验收收口 | `Saber` 前端 | Antigravity |
