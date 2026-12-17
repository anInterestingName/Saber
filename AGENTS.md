# AGENTS.md

本文件适用于仓库根目录及全部子目录，供参与 Saber 开发的 AI 代理和工程师使用。交流、代码注释、提交说明默认使用中文；代码标识符保持英文。

## 1. 项目定位与事实来源

Saber 是 SpringBlade 的官方 Vue 3 管理端，与 SpringBlade Boot/Cloud 后端配套。当前仓库版本为 `5.0.1`，
实际依赖以 `package.json` 和锁文件为准。当前业务页面统一使用 Vue 3.5、TypeScript、Vite 5、Element Plus、
Vue Router 4、Pinia 4、Axios、vue-i18n 和 Sass。Avue 及其插件已从活动运行时、依赖和业务页面中移除，
不得重新引入 Avue 组件、配置、样式或运行时兼容层。

遇到文档、模板和现有代码不一致时，按以下优先级判断：

1. 用户当前需求、已确认的需求文档和验收标准。
2. `package.json`、`vite.config.mts`、`tsconfig*.json`、`.env.*` 等当前配置。
3. 目标模块当前 API、后端契约和现有业务行为。
4. 同类型 Element Plus 页面、公共组件和 composable。
5. `README.md` 中的项目背景信息。

历史 Avue 实现只存在于 Git 历史和迁移文档中，可用于追溯旧字段、接口和交互，不是当前代码模板。历史实现与已确认
需求冲突时，以需求和后端契约为准；发现历史行为未被当前文档覆盖时应记录并确认，不得根据旧实现机械恢复能力。

## 2. 工程结构

```text
src/
├── api/                 # 按业务模块组织的 HTTP 接口
├── components/          # Element Plus 公共组件及少量全局基础容器
├── composables/         # 分页、树列表、远程详情/选项、权限和选择状态
├── config/              # website、环境地址、图标等全局配置
├── lang/                # zh/en/ja 国际化资源
├── mixins/              # 历史刷新 Token mixin；不新增能力
├── page/                # 登录、锁屏、主布局，仍允许保留 Options API
├── router/              # 静态路由、动态菜单路由和组件装配
├── store/               # Pinia 根实例与 user/common/tags/logs 状态域
├── styles/              # 全局样式、变量、mixin 和明暗主题
├── types/               # 项目自建的最小类型声明
├── utils/               # 鉴权、加密、校验、存储和通用工具
├── views/               # 业务页面；统一使用 Composition API + TypeScript
├── axios.ts             # Axios 实例、鉴权头和统一错误处理
├── permission.ts        # 登录、锁屏、标签页等路由守卫
└── main.ts              # 应用入口和全局注册
vite/                    # Vite 插件；现有插件文件刻意保留 JavaScript
doc/                     # 需求、设计、测试、模板与迁移指南
```

路径别名：`@` 指向 `src`，`~` 指向仓库根目录，`components`、`styles`、`utils` 分别指向对应的 `src` 子目录。优先使用别名，避免深层相对路径。

## 3. 开始开发前

1. 先阅读目标业务的 `src/views/{module}/`、`src/api/{module}/`、关联需求和详细设计，再确认字段、接口、权限码和异常分支。
2. 分页 CRUD 优先参考 `src/views/system/param.vue`、`post.vue`；树表、复杂表单和授权树分别参考 `dict.vue`、`user.vue`、`src/views/authority/role.vue`；工具页面参考 `src/views/tool/code.vue`。
3. 搜索 `src/components/`、`src/composables/`、`src/types/`、`src/utils/` 和现有 API，优先复用已有 Element Plus 能力。
4. 明确当前任务涉及的目标页面和回归页面，不重新引入已经移除的框架或兼容实现。
5. 检查工作区状态，保留用户已有改动；不要顺手格式化、迁移或重构范围外文件。

## 4. Vue 与 TypeScript 规范

### 4.1 页面范式

- `src/views/**/*.vue` 新增和修改统一使用 `<script setup lang="ts">` 与 Composition API。
- 禁止在业务页面新增 `data()`、`methods`、`computed` 选项、`mapGetters` 或 `this.$xxx`。
- `src/components/`、`src/page/` 仍处于渐进迁移状态。局部修改遵循文件现有范式；需求明确要求迁移该文件时再完整调整范式。
- 新增 API、工具、配置、store、router、lang 和 composable 文件使用 `.ts`；新增 Vue 组件使用 `.vue` 并在脚本中使用 TypeScript。不新增 `src/option/` 或 CRUD mixin 文件。
- `src/mixins/index.ts` 是历史 Options API 刷新 Token mixin；除阻断性修复外不扩展，新增复用能力优先使用 composable。`vite/plugins/*.js` 刻意保留 JavaScript，局部修改遵循现有范式。
- 方法和事件处理器使用 `const fn = (...) => {}`。

### 4.2 导入和全局能力

- Vue/Pinia API 必须显式导入且只导入实际使用项，如 `ref`、`reactive`、`computed`、`watch`、`storeToRefs`。虽然工程配置了 auto-import，但没有生成声明文件。
- 消息与确认框使用 `ElMessage`、`ElMessageBox` 显式导入。
- 脚本中使用 `import website from '@/config/website'`、`import dayjs from 'dayjs'`、`import request from '@/axios'`，不要依赖 `this.website`、`this.$dayjs` 或 `window.axios`。
- 权限判断优先复用 `useCrudPermission`；其他现有能力使用 `validData` 时从 `@/utils/util` 导入。
- 空值校验从 `@/utils/validate` 导入 `validateNull`，不要复制一套相似校验函数。

### 4.3 状态与类型

- 实体使用局部 `interface XxxEntity`，表单通常为 `type XxxForm = Partial<XxxEntity>`。
- 列表使用 `ref<XxxEntity[]>([])`；表单、查询、选中项和加载状态使用 `ref`。
- 分页状态优先由 `usePagedList` 管理，非分页树状态优先由 `useTreeList` 管理；不要在页面重复实现请求序号、loading 和失败恢复。
- Element Plus 实例使用公开类型或 `ref<InstanceType<typeof ElXxx>>()`；表单提交前必须通过表单实例的 `validate()`。
- 菜单项等已有公共模型优先复用 `@/types/menu`，不为单页字段建立跨模块巨型实体类型。
- 列表响应、分页、树节点和远程选项优先复用 `@/types/list`、`@/types/tree` 和 `@/types/option` 中的契约。
- 禁止显式 `any`，也不要用裸 `unknown` 或 `Record<string, unknown>` 掩盖未梳理的数据结构。类型检查未要求时避免过度标注；确实不读取内容的对象参数可用 `object`。
- 工程当前 `strict: false`、`allowJs: true`、`checkJs: false`；不要擅自一次性开启严格模式。

### 4.4 格式与命名

遵循 `.prettierrc.json`：100 字符行宽、2 空格、分号、单引号、箭头函数单参数不加括号、对象括号保留空格。不要对未修改文件做全仓格式化。

- 页面文件：kebab-case，如 `api-scope.vue`。
- 公共组件：kebab-case 目录配 `main.vue`。
- API、composable、类型和工具文件：camelCase。
- 变量和函数：camelCase。
- Pinia action 默认使用 camelCase；认证与菜单等已有业务 action 沿用现有 PascalCase。
- 权限码：`{module}_{action}`，如 `dict_add`、`user_delete`。

## 5. API 层约定

- 所有请求经 `@/axios` 发起，不另建 Axios 实例，也不要重复实现 Token、NProgress 或统一错误提示。
- Blade 接口统一使用 `/blade-{module}/...` 前缀；Boot 和 Cloud 前端路径一致。
- 标准命名：`getList(current, size, params)`、`getDetail(id)`/`getXxx(id)`、`add(row)`、`update(row)`、`remove(ids)`、`getXxxTree()`。
- 分页接口通常返回 `res.data.data.records` 和 `res.data.data.total`；树或非分页接口可能直接返回 `res.data.data`。以接口和相邻页面为准。
- GET 查询放 `params`，POST 请求体放 `data`。批量删除的 `ids` 通常为逗号分隔字符串。
- 新增和修改通常共用 `/submit`，但已有模块存在专用 `/update` 时必须遵循实际后端契约，不能机械改写。
- 需要加密令牌时使用请求配置 `cryptoToken: true`；不要自行拼装 `Blade-Auth`。项目的固定 Cookie Key、OAuth Basic 头和 SM2 登录加密不得随意改变。
- 不要在页面重复展示由 `axios.ts` 已统一处理的普通接口错误；失败路径仍必须恢复页面 loading、提交锁和可重试状态。

## 6. Element Plus 页面约定

### 6.1 页面骨架与复用

- **页面骨架与目录**：独立路由页（`src/views/{module}/{page}.vue`）外层必须使用 `<page-container layout="workspace | content | immersive" ...>`，并同步登记到 `scripts/style-audit.config.mjs` 的 `pageLayouts`；模块内嵌子组件统一放在 `src/views/{module}/components/`（不与路由页平级混放）。`basic-container` 已彻底退役移除，全仓禁止新增 `<basic-container>`；不在 `PageContainer` 内再套多余外层卡片包裹 `SearchPanel` / `ListPanel`，不在正文重复手写 `<h1>` 页头（状态标签、右上角操作与页签统一走 `PageContainer` 的 `#status` / `#actions` / `#tabs` 插槽），业务页面组件样式块一律使用 `<style scoped>`。
- **弹层与语义尺寸**：弹窗统一使用 `FormDialog`（CRUD）或 `AppDialog`（非 CRUD），抽屉统一使用 `DetailDrawer`，禁止业务页直接使用 `<el-dialog>` 或 `<el-drawer>`。宽度必须使用语义档位（Dialog：`sm | md | lg`；Drawer：`sm | md | lg | xl`，内边距 `padding="default | compact | none"`），禁止传入任意 `px / vw / %` 宽度（不再支持兼容 `width` 属性），禁止在业务样式中覆写 `--saber-overlay-*` 或 `--saber-drawer-*` 变量。统一使用标准插槽 `#status`、`#footer="{ close }"` 与 `#footer-extra`（已移除历史 `#header-status` 与 `:cancel` 兼容别名）；静态说明使用弹层 `:subtitle` 或 `InlineHint`，白名单高危阻断 `<el-alert>` 放正文顶部由壳层统一控制间距。
- **详情与表单分组**：抽屉、弹窗、表格展开行中的只读键值详情统一使用 `DetailSection`（`variant="plain"` 或 `variant="bordered"`）+ `FieldValue`，不再新增手写 `<dl>/<dt>/<dd>` 网格或散落的 `<el-descriptions>`（`src/views/**` 由 `style-audit` 禁止）；ID、编码、Trace ID、IP、金额、流量、配额、时间等结构化数据使用 `FieldValue` 的 `mono` 属性（或 `.saber-mono`），可复制字段使用 `copyable` 属性；复杂弹窗表单用 `FormSection` 分组。
- **查询、列表与行操作**：沿用 `SearchPanel` + `ListPanel`（必传 `:failed` 与 `@retry` 承接加载失败态，抽屉或子表使用 `compact`）+ `ListPagination`（`src/views/**` 禁止裸用 `<el-pagination>`）；`SearchPanel` 与 `ListPanel` 默认态保持同宽细边框卡片风格（少条件单行时 `SearchPanel` 按钮自适应紧跟筛选项，多条件时自动靠右；`ListPanel` 内置表格采用无外框/无竖线的简洁横线风格并默认开启极浅斑马纹 `--saber-table-stripe-bg`，`compact` 模式保持无外框）；2 项及以上行操作或含危险操作统一使用 `RowActions`（默认 `maxInline=1`：仅 1 个动作时直接内联文字链接，2 个及以上动作统一收拢为居中 `⋯` 下拉菜单，配合主标识列 `.saber-table-link` 一键看详情；操作列 `fixed="right"`、`align="center"` 并使用紧凑 `width="88"`–`104"`）；业务数据列统一使用按比例的 `min-width` 且默认左对齐（含数值、积分、排序、状态与时间列，表格全局已启用 `tabular-nums`），禁止给普通数据列写死 `width` 造成宽屏左空右挤；仅 `selection` / `index` / `expand` / 纯图标列与 `fixed="right" align="center"` 的操作列使用固定 `width`；`ListPanel` 标题避免与 `PageContainer` 页头重复。
- **公共展示原语与工具**：业务状态标签、短编码复制、状态计数分段切换、顶部指标条、二维码、设置侧栏、行内微提示、批量失败明细弹窗、表单脏检查、统一反馈与剪贴板统一复用 `StatusTag`、`CopyChip`、`StatusTabs`、`MetricStrip`、`QrCode`、`SettingsRail`、`InlineHint`、`BatchResultDialog`、`useFormDirty`、`@/utils/feedback` 与 `@/utils/clipboard`，禁止在业务模块中重复封装同名私有替代组件或工具：
  - `StatusTag` 采用方案 A（`variant="auto | minimal | soft | category"`）：默认 `auto` 常规态（`success`/`info`/`primary`/`neutral`）呈无底无框（`border: 0; padding: 0`）`6px` 语义圆点 + 中性文字；`danger`/`warning` 与 `:dot="false"` 自动走无硬框 `soft` 柔底高亮；业务分类/交易来源/交付类型统一用 `variant="category"`（强制无圆点、中性灰微胶囊，禁止红黄绿撞色）；全仓「只读」标签统一 `tone="neutral"`。
  - `StatusTabs` 执行零值静默（`count === 0` 或 `'0'` 自动隐点且数字降 `--saber-text-tertiary`）、未选中无硬框浅灰角标、选中 `--saber-accent-soft` + `--saber-accent-text`，中性页签必须传 `tone: 'neutral'`，仅 `highlight && !isZeroCount` 未选中待办/异常项才显示轻语义柔底。
  - `InlineHint` 支持五态（`neutral | info | success | warning | danger`），统一无底无框承担 L1 微提示；`SettingsRail` 胶囊 `.settings-rail__pill` 统一无硬边框（`border-color: transparent`），`--success` 收敛为 `--saber-surface-muted` + `--saber-status-success-text`。
- **提示与反馈分层（L0–L3 阶梯与警示后置）**：
  1. 全局轻提示由 `App.vue` `<el-config-provider :message="{ grouping: true, max: 3 }">` 聚合，业务统一通过 `@/utils/feedback` 触发（`showErrorMessage` `5000ms` + `showClose: true`、`showWarningMessage` `4000ms` + `showClose: true`、`showSuccessMessage`/`showInfoMessage` `3000ms`）；禁止表单内嵌 `submitError`/`writeError` `<el-alert>`，禁止与 `axios.ts` 双重报错。
  2. 右上角可交互通知使用 `notifyAction`（成功/跳转类默认 `6000ms`；批量部分失败与未确认幂等重试设为 `duration: 0` 常驻，并配合 `BatchResultDialog` 展示失败明细与重试）；列表待办计数使用 `StatusTabs` 高亮徽标，不进页自动弹窗。
  3. 说明与横幅严格按 **L0–L3 四档阶梯**选用：L0 常规静态说明归 `PageContainer :description` / 弹层 `:subtitle`；L1 轻量/就绪/温和微提示归五态无底无框 `<inline-hint>`；L2 状态摘要栏采用中性卡片表面 + 细边框 + 左侧锚点（内部子徽标中性灰，严禁正常态刷全宽绿底或彩中套彩）；L3 阻断/前置缺失/高危警示采用中性外框 + 左侧 `3px` 语义锚线 + `8%/13%` 极轻柔底。空态与页面/列表失败态归 `<el-empty>`、`<el-result status="error">` 与 `ListPanel :failed` + `@retry`。
  4. `<el-alert>` 仅允许 `style-audit.config.mjs` 显式登记的“高危阻断/资金不可逆/未确认幂等重试”白名单使用（单屏 ≤ 1 条、严禁 `type="info"` 或省略 `type`），由 `style-audit` `UI018` / `UI019` 长期防回流；运营设置页头遵循**警示后置确认原则**，不常驻橙/红反向停用警告按钮，对称启停能力下沉至卡片或 `#status` 旁 `<el-switch>` 并在点击后触发 `confirmAction`。
- 分页列表优先复用 `usePagedList`，树列表使用 `useTreeList`，详情和动态选项分别使用 `useRemoteDetail`、`useRemoteOptions`，表格选择使用 `useTableSelection`。
- 只在职责、交互和数据契约稳定且有多个真实使用方时抽取公共组件或 composable；业务字段、API 参数和模块规则保留在页面或模块内。
- 页面应保持搜索、工具栏、表格、分页、弹窗的稳定布局。动态内容、loading、空数据和错误提示不得改变固定工具区尺寸或遮挡主要操作。

### 6.2 列表、表单与异常状态

- 查询时仅提交白名单字段并将页码归 1；重置时清空查询和页码；刷新保留最后一次已执行查询。每次用户操作只产生一次有效列表请求。
- 分页接口以服务端 `records` 和 `total` 为准；树接口不伪造分页。树表设置稳定 `row-key="id"`，按后端 `children` 展示层级。
- 加载、详情、选项和提交使用独立状态。快速切换查询、记录或租户时，旧响应不得覆盖当前上下文。
- 新增、查看和编辑共用表单时必须显式重置 mode、form、校验、只读状态和远程选项；关闭后不得把上一条详情或新增子项上下文带入下一次操作。
- 新增子项应显式保存父级上下文并写入 `parentId` 或实际外键；普通新增必须清除该上下文。编辑节点时不得允许选择自身或后代形成循环。
- 保存成功后关闭弹窗并按业务需要刷新；失败时保留用户输入、恢复提交按钮且不显示成功（错误经由 `axios.ts` 统一提示，或搭配 `silentError: true` 后由页面单一通道 `showErrorMessage` / `InlineHint` / `<el-result>` 展示，禁止表单内嵌 `submitError`/`writeError` `<el-alert>` 与双重报错）。详情或选项失败时清空旧值，并禁止提交依赖未成功加载的数据。
- 两级确认与分级并发冲突：高危、批量、不可逆、资金类及表单/抽屉未保存离开确认统一使用 `confirmAction`（破坏性操作传 `danger: true`），禁止在 `src/views/**`、`src/components/**`、`src/page/**`、`src/composables/**` 绕过 `@/utils/feedback` 直接调用 `ElMessageBox.confirm`（由 `style-audit` `UI019` 强制拦截）；表格右侧高频单行轻操作允许使用就地 `<el-popconfirm>`。短开关或轻量策略并发冲突使用 `notifyConflictReload` 提示并提供重载；长表单编辑弹层/抽屉与卡片编辑区并发冲突在 `#footer-extra`（或底部操作栏左侧）展示紧凑红色 `InlineHint`（`tone="danger"` + `[加载最新]`），不遮挡用户当前草稿。
- 列表、子表与批量失败处理：所有 `ListPanel` 均须接入 `:failed`、`:loading` 与 `@retry` 承接加载失败态，空态使用 `<el-empty>`；批量部分失败或未确认重试通过 `notifyAction({ duration: 0 })` 常驻通知配合 `BatchResultDialog` 展示明细与失败重试。单删和批量删除均需确认；空选择不发请求，成功后刷新并清空选择，失败时保留记录、查询、页码和可重试选择。
- 主子表或复杂配置优先使用抽屉或对话框承载子列表，主表和子表分别维护 form、data、loading、page 和选择状态；提交子项前显式写入主记录 ID。

### 6.3 字典、权限与专项操作

- 字典显示与选择优先使用 `useDictionary`、`DictSelect` 和 `DictTag`；远程字典必须显式映射 label/value，保留后端约定的字符串或数值类型，不做真假值隐式转换。
- 标准按钮权限使用 `useCrudPermission` 或 `useUserStore().permission`，权限码保持 `{module}_{action}`。自定义入口同时执行可见性和操作前校验；后端仍是最终安全边界。
- 超级管理员专项入口沿用 `userInfo.authority.includes('admin')`，不得把管理员身份等同于普通按钮权限。
- 授权树优先使用 `TreeCheckPanel`；树数据、已选 keys、联动、半选和提交状态必须相互隔离，任一加载失败时不得展示不完整授权为当前结果。
- 上传使用 Element Plus Upload 和现有 Axios 请求；下载使用 Axios Blob 与标准认证头。不得把 Token 放入 URL，也不得把文件内容、密码或授权 keys 写入日志。
- 内联排序、授权、重置、解锁、复制、导入导出和代码生成等专项操作必须有独立执行锁、明确确认、成功判定和失败恢复；有服务端副作用时不得宣称前端已自动回滚。

### 6.4 已移除依赖边界

- 活动代码禁止重新引入 `@smallwei/avue`、`avue-plugin-*`、`avue-crud`、`avue-form`、Avue option/dicUrl、CRUD mixin 或 `.avue-*` 样式。
- `src/option/` 为空的历史目录，不新增文件；需要配置驱动能力时先确认现有组件和 composable 是否能够满足需求。
- 历史需求、设计、测试文档可以保留 Avue 迁移记录，不得据此恢复运行时依赖或旧实现。
- 修改依赖、应用入口、动态路由、主布局或全局样式时，应执行 `rg -n -i "avue" src package.json pnpm-lock.yaml`，确认没有活动引用。
- 动态菜单路由由 `src/router/dynamic-router.ts` 和 `src/router/menu.ts` 承载，除非需求明确要求，不重命名或改变其后端组件路径契约。

## 7. 路由、权限、租户与国际化

- 静态页面路由位于 `src/router/page/` 和 `src/router/views/`；业务菜单主要由后端 `/blade-system/menu/routes` 动态下发。
- 动态组件遵循 `views/{path}.vue` 约定，由 `src/router/dynamic-router.ts` 的 `import.meta.glob` 装配。新增普通业务页面通常不需要手写前端路由。
- 外链菜单由路由层转换为 iframe 或新窗口，并可能替换 `${token}`；修改此链路时同时检查鉴权和 URL 编码。
- 按钮权限来自 `useUserStore().permission`。不要仅隐藏按钮而遗漏接口侧/后端权限，前端显示控制不是安全边界。
- 多租户开关来自 `website.tenantMode`；不要硬编码租户模式或管理租户编号。
- 新增菜单 i18n key 时同步维护 `src/lang/zh.ts`、`en.ts`、`ja.ts` 的 `route.*` 条目。

## 8. 样式、响应式与可访问性

- 优先使用 Element Plus 和现有公共组件，不重复封装相同能力，不引入第二套 UI 组件库。
- 全局 SCSS 变量和 mixin 位于 `src/styles/variables.scss`、`mixin.scss`；主题体系位于受 `THEME_TOKEN_FILES` 封闭守护的 `src/styles/theme/`（仅允许 `tokens.scss`、`primitives.scss`、`semantic.scss`、`element-bridge.scss`、`settings-tokens.scss` 5 个 `.scss` 与 W3C 清单 `tokens.schema.json`，后者与 `primitives.scss`/`semantic.scss` 保持 100% 双向同步），严禁向该目录新增业务样式文件；领域 Token（如 `pay-tokens.scss`/`cover-tokens.scss`）必须归属各自业务模块并优先使用局部作用域或稳定入口引入，防止懒加载路由竞态。完整规范见 [色彩管理规范指南](doc/guide/color-system-guidelines.md)。
- 所有颜色、间距（`margin`/`padding`/`gap`）、圆角、阴影、字体族与字号统一引用 `--saber-*` 或 Element Plus 语义变量；全站采用精炼中密度 Token（默认控件 `36px` / small `28px` / large `44px`），不在业务页手写固定控件高度；调整样式时必须同时检查浅色、暗黑与 7 组预设（重点核验 Ocean 与 Graphite 暗黑反色）；登录与锁屏页主色通过 `--saber-auth-accent` 跟随 `--el-color-primary`。
- 颜色角色严格三分流与语义化消费：
  - **Neutral vs Info vs Primary**：中性标签/次要标记使用 `--el-color-info`（冷灰 Slate，如 `<el-tag type="info">` 或 `<status-tag tone="neutral">`）；显式信息提醒使用 `--saber-status-info-*`（Sky 蓝，如 `<status-tag tone="info">`、`<inline-hint tone="info">`、`<el-alert type="info">`）；品牌主色拆分为填充/边框 `--el-color-primary`、高可读文本 `--saber-accent-text` 与实心反色前景 `--saber-text-on-primary`（按钮、开关滑块、分页/复选/日历端点等实心主色前景必须绑定 `--saber-text-on-primary`）。
  - **交互态、焦点环、柔化状态色与财务增减**：悬浮/按下/选中/禁用态统一使用 `--saber-state-*`，焦点环统一使用 `--saber-focus-ring-{primary,danger,inset}`，财务与数值正负增减统一使用 `--saber-delta-{positive,negative}`，其余状态文本使用 `--saber-status-*-text`，避免业务层裸用 `--el-color-success/warning/danger` 文本；四态柔底 `--saber-status-*-soft`（含 `--el-color-{success,warning,danger}-light-9`）统一收敛为浅 `8%` / 暗 `13%`、`--saber-status-*-border` 收敛为浅 `18%`（warning `20%`）/ 暗 `22%`（全达 WCAG AA ≥ `4.5:1`）；弹窗/轻提示/通知/遮罩/Tooltip 与 L3 左侧 `3px` 语义锚线 `.el-alert--*.is-light` 皮肤统一收敛于 `element-bridge.scss`。
  - **视觉降噪预算与豁免边界**：遵循 85/10/5 色彩预算、安静正常态、分类 ≠ 状态与禁止彩中套彩；**明确边界**：不改动系统主导航栏（`top-menu.vue`、`sidebar/index.vue`、`tags.vue`），保留列表快捷筛选圆角胶囊按钮样式（不改为 `<el-segmented>`），显式豁免代码 Diff 行级对比语义底色（`prompt-version-drawer.vue`）。
- 图表、Canvas、流程图、编辑器等非 CSS 渲染层严禁硬编码 HEX 色盘，必须通过 `src/utils/theme.ts` 的 `readCssColor`、`getChartPalette`、`getSemanticColors` 与 `onThemeApplied` 动态取色并响应主题切换（无 DOM 环境自动回退内置基准色）。
- 禁止在业务样式中硬编码原始色值（含 `#hex`/`rgb()`/`hsl()`、CSS 命名色及 `oklch()` 等现代颜色函数，仅允许 `transparent`/`currentColor`/`inherit`/`initial`/`unset`）、带单位间距或圆角、`font-family`、`!important`、覆写 `--saber-overlay-*` / `--saber-drawer-*` 变量，以及针对 `.el-*__*` 的 `:deep()`/`:global()` 补丁；通用视觉问题应在共享组件或主题 Token 层解决。
- 页面布局保持后台系统的紧凑、可扫描风格；不要引入与现有系统不一致的营销式布局或大面积装饰。
- Element Plus 图标已全量注册。沿用项目现有图标命名方式，不手写重复 SVG。
- 表格、工具栏、分页、弹窗和树控件必须定义稳定的响应式约束；至少检查 1440px、1024px 和 375px，移动端允许换行或横向滚动，但主要操作必须可达。
- 表单弹窗保持 header/footer 可见，正文独立滚动；焦点顺序、键盘关闭/确认、危险操作辨识和 loading 对比度应可用，同时尊重 `prefers-reduced-motion`、`prefers-reduced-transparency`、`prefers-contrast: more` 与 `@media print`。
- 不新增 `.ant-*`、`.avue-*` 或无根类约束的全局 Element Plus 样式覆盖，并通过 `style-audit` 长期防回流：`UI001`（含命名色与 `oklch`/`oklab`/`lch`/`lab`/`hwb`/`color`）、`UI018`（高危 `<el-alert>` 白名单，禁 `type="info"` 及同屏堆叠）、`UI019`（禁直调 `ElMessageBox.confirm`）、`UI020`（禁业务/公共组件文本 `color` 裸用 `var(--el-color-primary)`）、`UI021`（禁业务样式覆写 `.el-message`/`.el-message-box`/`.el-notification`/`.el-tooltip__popper` 颜色或阴影）、`UI022`（禁非主题目录直引 `--saber-neutral-*` 与原始语义色阶原语）与 `UI023`（禁引用未定义 `--saber-*` 幽灵变量，支持 `--report` 输出孤儿 Token 清单）。

## 9. 文档契约

### 9.1 文档体系与模板

- `doc/requirements-index.md` 是需求编号、版本、状态和关联文档的统一登记入口，需求正文和详细变更记录保存在对应文档中。
- 需求文档使用 `doc/templates/requirements-template.md`，详细设计使用 `doc/templates/detailed-design-template.md`，涉及数据库变化时使用 `doc/templates/database-design-template.md`，测试文档使用 `doc/templates/test-document-template.md`。
- 新文档沿用 `REQ-YYYY-NNN` 编号：需求为 `doc/requirements/REQ-YYYY-NNN-short-name.md`，设计为 `doc/design/DESIGN-REQ-YYYY-NNN-short-name.md`，数据库设计文件名为 `DB-REQ-YYYY-NNN-short-name.md`，测试为 `doc/test/TEST-REQ-YYYY-NNN-short-name.md`。
- 文档、模板和实现不一致时按第 1 节事实来源处理。模板用于保证信息完整，不得用模板占位符覆盖已经确认的业务事实。

### 9.2 需求驱动任务的文档同步

以下任务需要建立或维护完整的“需求 -> 数据库设计（按需） -> 详细设计 -> 测试文档”链路：

- 用户明确要求正式需求、设计或验收归档。
- 新增业务能力，或改变用户可观察的业务规则和流程。
- 修改 API 契约、权限、租户、认证、数据模型或持久化行为。
- 跨模块重构、依赖替换或发布方案变化，且需要独立验收和回滚计划。

不改变业务契约的局部缺陷修复、样式调整、类型修正、内部重构、构建修复和文档勘误，默认不新建需求编号或完整
文档链。若它们属于已有需求，应只同步确实受影响的既有文档，不重复建档；用户有明确要求时按用户要求执行。

需要完整文档链时遵循以下规则：

1. 先在索引分配编号，再按“需求文档 -> 数据库设计（按需） -> 详细设计 -> 测试文档”的顺序建立关联文档。
2. 不涉及数据库变化时在需求、设计和索引中写明“不涉及”，不要创建空数据库设计。
3. 开发实现完成或进入下一阶段时，同步更新相关文档和索引的版本、状态、最后更新日期、关联链接和变更记录。
4. 文档记录实际完成范围、实现偏差、验证命令与结果、未完成验收项和已知环境限制，描述必须与代码现状一致。
5. 文档版本从 `0.1` 开始；评审确认后使用 `1.0`，后续按兼容变化或重大范围变化递增版本，并记录变更。
6. 状态使用索引定义的统一枚举。仅完成开发或部分验证时保持“开发中”；全部验收标准和必要业务回归通过后才能标记“已验收”。
7. 文档新增或关联关系变化后检查相对链接，避免单向关联或失效路径。

### 9.3 测试文档编写

正式需求进入“开发完成，待验收”且需要验收归档、用户明确要求编写测试文档，或详细设计将测试文档列为交付物时，
在 `doc/test/` 创建或更新关联测试文档。测试默认由用户在目标环境手工执行；编写测试文档不代表代理自动执行测试。
不得脱离模板另建只有用例列表或测试结论的简化文档。

1. 测试事实来源依次为用户当前要求、关联需求、详细设计、当前代码与 API 契约、同阶段既有测试文档。发现不一致时记录待澄清项，不得自行选择有利于通过的预期。
2. 保留模板中的文档信息、测试范围、测试环境、测试用例、缺陷记录、测试汇总、测试结论和变更记录。可以增加使用说明、测试准备、覆盖矩阵、数据清理和执行约束，但不得删除模板核心信息。
3. 文档信息至少包含测试编号、关联需求、关联设计、负责人、状态、测试日期、版本、创建日期、最后更新日期及前后端版本或提交。未知信息填写“待准备”或“待执行”，不得猜测。
4. 测试范围分别写明目标、范围内页面/接口/流程和不测试内容。后端、数据库、外部服务或人工核验不在范围时必须明确标注。
5. 从需求逐条提取验收标准、业务规则、异常流程、安全约束、权限/租户边界和回归要求。文末建立验收标准覆盖矩阵，保证每项验收标准至少关联一个可执行用例；存在缺口时记录阻塞原因。
6. 每个用例必须是可独立验收的完整状态链，至少包含唯一编号和名称、优先级、关联验收标准、模块与页面入口、前置账号角色/权限/租户/数据、依赖、完整步骤、逐步可观察预期、证据要求、清理要求、实际结果、结果状态和缺陷引用。
7. 用例应声明依赖关系、是否涉及共享登录态或全局配置，以及适合手工还是自动执行。端口、批次、模型、浏览器工具和并发数不属于业务测试契约，不写入固定计划。
8. 步骤必须使用明确的页面入口、按钮名称、输入数据和观察点；预期同时覆盖可见页面状态及影响结论的控制台或网络状态，不写“功能正常”“显示正确”等笼统表述。
9. 写操作用例定义唯一数据前缀和精确清理范围。删除、授权、租户、导入、下载、代码生成等高风险行为必须写清允许操作的数据、确认点、副作用和失败恢复；无法安全清理的数据不得授权自动删除。
10. 测试文档、截图、日志和缺陷记录不得包含密码、Token、客户端密钥、数据源凭据、上传文件正文或其他敏感数据。账号只记录代号、角色和最低权限，实际凭据由执行环境安全提供。
11. 编写过程中可使用“草稿”，完成自检后改为“待执行”；用例结果初始为“未执行”。正式结果只使用“未执行”“通过”“失败”“阻塞”或“不适用”，汇总数量必须与实际用例数一致。
12. 建档或测试范围、版本、状态变化后，按第 9.2 节同步关联需求、设计和索引；仅完成测试文档编写不得把需求标记为“已验收”。

测试文档完成后至少检查：链接可达；用例编号唯一；用例总数与汇总一致；全部验收标准均已映射；前置条件、
步骤、预期、证据和清理要求完整；没有敏感信息；状态与实际执行进度一致。

### 9.4 测试结果归档

- 用户完成手工测试并提供结果，或用户明确要求代理执行并记录测试时，才更新正式测试结果；不得根据代码检查推断业务用例通过。
- 测试完成或因明确阻塞阶段性收尾时，记录用例总数、执行范围、各状态数量、逐用例结果、证据位置、缺陷、数据清理和环境限制。
- 用户提供的信息不足以判断结果时保持“未执行”或“阻塞”，不得补写未经确认的步骤、证据或通过结论。
- 同步更新确实受影响的需求、详细设计和索引；涉及数据库设计但未验证后端时，明确后端不在测试范围。
- 记录未执行、阻塞、不适用、重试后不稳定和仍需真实业务环境验证的内容。存在失败、阻塞或未执行用例时，需求保持“开发中”或原有未完成状态。
- 归档后检查实际 diff，确保用例数和汇总一致，没有覆盖用户已有改动，没有写入账号密码、Token、本机专用后端地址或临时调试信息。

## 10. 命令与验证

使用 `pnpm`，不要生成 npm/yarn 锁文件。Node.js 要求 18 或更高版本。

```bash
pnpm run dev           # 开发服务器，默认 http://localhost:2888，监听 host
pnpm run prod          # 以 production 模式启动 Vite 开发服务
pnpm run type-check    # vue-tsc + Node 侧 tsc；不生成文件
pnpm run style-audit   # 样式与页面规范静态审计（UI001~UI014）
pnpm run build         # 默认模式构建
pnpm run build:prod    # production 模式构建到 dist/
pnpm run serve         # 预览构建产物
pnpm run test:session  # 会话与登录能力单元测试
pnpm run test:oidc     # OIDC PKCE 单元测试
```

`pnpm run build` 只由 Vite/esbuild 转译，不包含类型检查。改动 `.ts`、`.vue` 或 `.scss` 后**必须**依次运行 `pnpm run type-check` 与 `pnpm run style-audit`（均须退出码 `0`）；修改共享基础能力，或影响构建、依赖、环境变量、Vite 配置、动态路由时再运行 `pnpm run build:prod`；修改登录/会话/OIDC 时运行 `pnpm run test:session` / `pnpm run test:oidc`。

禁止为绕过审计擅自向 `scripts/style-audit.config.mjs` 添加宽泛例外或重写 `scripts/style-audit-baseline.json`（仅第三方适配器、数据分类色、主题缩略图或特殊窄面板可按最小粒度登记并写明原因）。

页面、共享组件或 composable 改动还应执行与范围匹配的检查：

- 检查目标文件没有重新引入 Avue、Ant Design、旧 option/mixin 或针对第三方内部 DOM 的大范围样式补丁。
- 识别受影响的菜单、页面和共享调用方，并在交付说明中给出用户手工验收清单。
- 手工验收清单按改动范围覆盖页面主流程、Console、Network、浅色/深色主题及 1440px、1024px、375px 视口。
- 只有用户明确要求代理执行浏览器测试时，代理才启动开发服务并操作浏览器；执行方式根据当前环境能力确定，不在本文件中固定端口、浏览器、模型或并发数。
- 只将实际执行且取得结果的检查写入验证记录；静态扫描、类型检查、构建和业务验收不可相互替代。

当前单元与回归测试脚本位于 `scripts/*.test.mjs`（见 `package.json` 中的 `test:session`、`test:oidc`）；不要虚构未配置的 lint 或端到端测试命令。

开发环境的 `VITE_APP_API=/api`，Vite 将 `/api` 代理到 `VITE_APP_PROXY_TARGET`（默认 `http://localhost`）。端口由 `VITE_APP_PORT` 控制，默认 `2888`。不要提交本机专用后端地址或密钥。

## 11. 变更与提交纪律

- 保持改动最小且聚焦，不修改无关格式、生成物和依赖元数据。
- `dist/` 是构建产物，除非用户明确要求发布产物，否则不要手工编辑或提交其变化。
- 引入新依赖前确认现有 Vue、Element Plus、dayjs、Axios、crypto-js、sm-crypto、NProgress 等能力不能满足需求，并说明新增依赖的必要性。
- 不修改认证头、Token Cookie Key、SM2 公钥、多租户行为或动态路由契约，除非需求明确要求且已检查后端兼容性。
- 提交前查看实际 diff，运行与风险匹配的验证；不要覆盖用户未提交的改动。
- Git 提交采用 Gitmoji 代码加中文描述，例如 `:sparkles:` 功能、`:bug:` 修复、`:zap:` 性能、`:lipstick:` 样式、`:recycle:` 重构、`:wrench:` 配置、`:memo:` 文档、`:fire:` 删除。只在用户明确要求时创建提交。

## 12. 完成标准

交付前确认：实现与相邻模块风格一致；权限、加载、空数据、错误和分页状态完整；API 参数位置和返回结构正确；
TypeScript 门禁（`pnpm run type-check`）与样式审计门禁（`pnpm run style-audit`）均通过；没有无关变更、调试日志、临时地址或敏感信息。需求驱动任务同时按第 9 节完成文档同步。

最终说明改动文件、行为变化、已运行的验证，以及仍需用户在真实后端环境验证的鉴权、多租户、文件或业务流程。
未执行的验证必须明确说明，不得用类型检查或静态检索替代业务验收。

## 13. 测试职责边界

- 代理默认负责静态检索、类型检查、构建检查和受影响范围分析，不默认执行真实业务验收。
- 登录、权限、租户、文件操作和完整业务流程默认由用户在目标环境手工测试。
- 未经用户明确要求，代理不自动启动测试服务、操作浏览器、分派测试子代理或修改正式测试结果。
- 用户明确要求代理执行测试时，以用户指定的测试文档和当前运行时能力为准，执行计划在任务开始时动态生成；不得在仓库契约中固定模型、并发数、浏览器、端口或插件错误处理。
- 测试执行与缺陷修复是两个阶段。执行测试时只记录问题；只有用户明确要求修复后，才修改业务代码并重新验证。
- 最终交付必须区分已执行的工程检查、代理实际执行的测试、用户仍需手工验收的项目和已知环境限制。

---

## Agent skills

### Issue tracker

Issues are tracked as local markdown files under `.scratch/<feature>/`. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five canonical triage labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout (`GLOSSARY.md` at root, ADRs in `docs/adr/`). See `docs/agents/domain.md`.

