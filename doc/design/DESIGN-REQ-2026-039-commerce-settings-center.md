# Commerce 统一商城设置中心与界面视觉升级详细设计文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 功能/模块 | Commerce 统一商城设置中心（`go-blade` System/Commerce + `Saber` 管理端） |
| 设计编号 | `DESIGN-REQ-2026-039` |
| 关联需求 | [REQ-2026-039](../requirements/REQ-2026-039-commerce-settings-center.md) |
| 关联数据库设计 | [DB-REQ-2026-039](../database/DB-REQ-2026-039-commerce-settings-center.md) |
| 关联测试文档 | [TEST-REQ-2026-039](../test/TEST-REQ-2026-039-commerce-settings-center.md) |
| 需求索引 | [需求索引](../requirements-index.md) |
| 目标版本/迭代 | `BE-01`、`FE-01`~`FE-05` |
| 文档状态 | 已验证（工程实现与自动化验证完成，关联需求处于 `开发中` 待手工验收） |
| 设计负责人 | Antigravity |
| 最后更新日期 | 2026-12-02 |

## 2. 设计摘要与关键决策

### 2.1 设计摘要

本次升级将「商城设置」与「支付设置」整合为以 `/commerce/settings` 为唯一入口的 **统一商城设置中心**。架构上严守“只合前端入口，不合后端契约与权限码”边界：后端通过 `000016` 迁移与 `SystemServer.GetUserRoutes` 放行条件修正保障菜单树与路由可达；前端采用左侧垂直分组导航（Settings Rail）+ 右侧内容区架构，将支付配置 4 个子面板直接拍平为「支付与充值」组下 4 个子项，消除双层横向 Tab，并重构「销售与履约开关」和「默认兑换须知」对齐 Payment UX v2 视觉体系。

### 2.2 关键决策

| 编号 | 决策 | 原因 | 影响 |
| --- | --- | --- | --- |
| DEC-001 | 采用方案 B（左侧分组 Settings Rail）拍平支付 4 个 Tab | 避免“顶层 Tab → 上线向导 → 内层 4 Tab → 子面板”的四级嵌套与页头动作剧烈抖动 | `payment-configuration.vue` 支持 `activeTab` + `hideTabs` 受控模式 |
| DEC-002 | 保留 `runtime-settings-panel/main.vue` 与 `src/views/vpn/settings.vue` 原样不动 | VPN 运行时设置复用该组件，隔离改造可保证 VPN 零回归风险 | 新增商城专属 `commerce-sales-switches.vue` 与 `commerce-exchange-policy.vue` |
| DEC-003 | 保留 `/commerce/payment-settings` 前端静态兼容重定向 | 保护历史书签、老标签页及旧文档链接不出现 404 | 删除 `payment-settings.vue` 后由 `src/router/views/index.ts` 透传 query 重定向 |
| DEC-004 | `tagsStore.addTag` 对 `/commerce/settings` 执行路径级单标签合并 | 防止切换 `?section=` 在顶部页签栏产生多个重复标签页 | `src/store/tags.ts` 按 `path === '/commerce/settings'` 原位更新 `fullPath` |

### 2.3 改动范围

| 层级 | 改动内容 | 不涉及内容 |
| --- | --- | --- |
| 后端 (`go-blade`) | `000016` 迁移、`systemserver.go:476` `GetUserRoutes` 放行修复 + 单元测试、`payment_postgres_integration_test.go`、契约与发布文档 | Commerce Proto/RPC、Gateway 路由、业务数据表、`000013`–`000015` |
| 前端 (`Saber`) | `zh-cn`/`en` i18n、`tokens.scss`、`router/views/index.ts`、`router/menu.ts`、`store/tags.ts`、`settingsNavigation.ts`、`settings.vue`、`commerce-settings-rail.vue`、`commerce-sales-switches.vue`、`commerce-exchange-policy.vue`、`payment-configuration.vue`、删除 `payment-settings.vue`、单测与审计配置 | `runtime-settings-panel/main.vue`、`views/vpn/settings.vue`、`recharge-dialog.vue` |

## 3. 总体架构

~~~mermaid
flowchart LR
    Menu["侧栏唯一入口 /commerce/settings"] --> Router["router.replace(?section=...)"]
    Legacy["旧路径 /commerce/payment-settings"] -->|静默重定向透传 query| Router
    Router --> Shell["settings.vue (PageContainer + 权限矩阵解析)"]
    Shell --> Rail["commerce-settings-rail.vue (左侧导航 + 健康快照)"]
    Shell -->|"v-if=canViewGeneral"| Sales["commerce-sales-switches.vue"]
    Shell -->|"v-if=canViewGeneral"| Policy["commerce-exchange-policy.vue"]
    Shell -->|"v-if=canViewPayment"| Pay["payment-configuration.vue (activeTab + hideTabs)"]
    Sales -->|"commerceSettings API (48302)"| BE1["/blade-commerce/settings/*"]
    Policy -->|"get/saveShopPolicy (48205)"| BE1
    Pay -->|"payment API"| BE2["/blade-commerce/payment/*"]
~~~

## 4. 后端设计（`go-blade`）

1. **菜单合并迁移**：见 [DB-REQ-2026-039](../database/DB-REQ-2026-039-commerce-settings-center.md)。
2. **`GetUserRoutes` 可达性修复（`services/system/internal/server/systemserver.go`）**：
   - 路由 `/commerce/settings` 过滤条件由单一校验 `PermissionSettingsView` 扩展为同时认可 `commercev1.PermissionSettingsView` 或 `commercev1.PermissionPaymentSettingsView`。
   - 返回的 `Buttons` 仍然按角色实际持有的 `action` 精确下发，保证“菜单可达但按钮按域严格隔离”。

## 5. 前端设计（`Saber`）

### 5.1 纯函数导航解析与双域隔离（`settingsNavigation.ts` & `settings.vue`）

- 定义强类型联合：`CommerceSettingsSection`（`general-sales` | `general-policy` | `payment-providers` | `payment-routing` | `payment-pricing` | `payment-webhooks`）、`CommerceSettingsGroupId`（`general` | `payment`）、`PaymentTabKey`（`providers` | `routing` | `pricing` | `webhooks`）。
- 权限判定：`canViewGeneral` / `canEditGeneral` 通过 `useCommerceAction('settings:view' | 'settings:edit')` 读取；`canViewPayment` / `canEditPayment` 精确判定 `user.permission['commerce:payment:settings:view' | 'edit'] === true`。
- `resolveAccessibleGroups(perms)` 与 `resolveSection(requested, perms)` 覆盖 5 种权限组合及非法/无权 `?section=` 回退；`settings.vue` 通过 `watch([() => route.query.section, permissions], ..., { immediate: true })` 触发 `router.replace` 保留其余 query 参数。
- 模板侧以 `<template v-if="canViewGeneral">` 和 `<template v-if="canViewPayment">` 物理隔离两域组件挂载，确保无权域零组件实例化、零 API 请求；双域无权时显示 `<el-result icon="warning">` 空态。
- 子组件暴露汇总状态（`SalesSwitchesSummary`、`ExchangePolicySummary`、`PaymentHeaderState`）同步驱动页头 `#status`/`#actions`、左侧 Rail 实时徽章/未保存标识与「配置健康快照」卡，同时支持组件切换保活（`v-show`）。

### 5.2 响应式 Settings Rail（`commerce-settings-rail.vue`）

- `>= 1024px`：渲染 `260px` 粘性左栏，分「通用与销售」与「支付与充值（高敏域标记）」两组，每项展示图标、标题、简述、状态胶囊或「未保存」徽章，底部呈现跨两域的「配置健康快照」卡（按权限裁剪对应域行）。
- `< 1024px` 与 `375px`：自动折叠为顶部横向可滚动圆角胶囊条（`.settings-rail__mobile`），保证正文单列无横向溢出。

### 5.3 「通用与销售」现代 UI 重塑

- **`commerce-sales-switches.vue`**：
  - 顶部精简状态条（运行圆点、启停计数、缓存窗口时长、最近同步时间与 `cached`/`authoritative` 模式）。
  - 1~2 列通道卡片网格，针对已知键 `commerce.fulfillment.vpn.sales_enabled` 展示随草稿开关实时更新的 4 格结构化影响矩阵（买家端目录 / 新兑换下单 / 已支付订单 / 后台草稿），未知开关优雅降级。
  - 底部提供一键复制配置键、版本号、源标识与草稿态显式「还原 / 保存并生效」按钮；保留 `48302` 并发冲突告警与一键权威刷新，保留 `canEdit: false` 只读保护。
  - 当且仅当 `canViewPayment && paymentSummary?.hasSettings` 时渲染「积分充值收银台」状态摘要跳板卡并支持一键跳转 `payment-providers`。
- **`commerce-exchange-policy.vue`**：
  - 宽屏左编辑 + 右吸顶买家端拟真预览双栏（`< 1024px` 自动堆叠）。
  - 左侧提供 `lock_version` 胶囊、已同步/未保存标识、3 条快捷条款模板（`nonRefundable`、`instantDelivery`、`supportGuide`）与 `2000` 字上限保护、条数/字数计数、继承说明条、清空测试兜底与还原/保存。
  - 右侧渲染示例商品兑换确认卡与实时须知列表，正文为空时展示 `commerce.shop.defaultNoticeFallback` 并标注「系统兜底条款」；保留 `48205` 冲突告警与重新加载恢复。

### 5.4 支付设置中心拍平接入（`payment-configuration.vue`）

- 新增可选属性 `activeTab?: PaymentTabKey` 与 `hideTabs?: boolean`（缺省 `'providers'`、`false` 保持向后兼容）；统一设置中心传入 `:active-tab="sectionToPaymentTab(activeSection)" hide-tabs`，隐藏 `.payment-tabs` 并将加密引擎就绪标识迁入向导头部，彻底消除双层 Tab。
- 4 步上线向导步骤点击及服务商/路由面板跨页跳转通过 `emit('update:activeTab', nextTab)` 联动驱动 `settings.vue` 左侧 Rail 与 URL `?section=`；保留 `wizardCollapsed` 折叠记忆及全部抽屉/诊断/路由/定价/预览/启停能力。

### 5.5 语义主题 Token、双语词条与旧入口清理

- `src/styles/theme/tokens.scss`：在 `:root` 与 `html.dark` 中同步定义 `--saber-settings-*` 语义变量（Rail 表面/高亮、未保存警告、高敏标识、影响矩阵四态色调、预览阶段背景），自定义主色通过 `--el-color-primary` 衍生。
- `src/lang/locales/zh-cn/*.ts` 与 `en/*.ts`：100% 对称补齐设置中心分组、健康快照、影响矩阵、快捷模板与预览卡片词条。
- 清理 `src/views/commerce/payment-settings.vue` 与 `scripts/style-audit.config.mjs` 旧登记，核验 `product.vue`（`to="/commerce/settings"`）与 `router/views/index.ts`（`/commerce/payment-settings` → `/commerce/settings?section=payment-providers`）。

## 6. 工程验证与发布说明

- **工程自动化验证**：`Saber` 侧扩展 `scripts/commerce-admin.test.mjs` 覆盖 5 权限组合、非法/无权 `?section=` 回退与零越权请求、旧路由重定向、`commerce-sales-switches.vue` 流转与 `48302` 冲突、`commerce-exchange-policy.vue` 模板/2000 字/兜底与 `48205` 冲突、`payment-configuration.vue` 受控模式与汇总指标；通过 `type-check`、`style-audit`、`i18n-audit`、`test:i18n`、`build` 与无 Avue 扫描。`go-blade` 侧通过 `check.ps1` 与 PostgreSQL 18 集成测试。
- **发布顺序**：先执行 PostgreSQL `000016` 迁移，再同步发布 `go-blade`（`system`）与 `Saber` 前端产物。

## 7. 变更记录

| 日期 | 版本 | 变更内容 | 原因 | 影响 | 修改人 |
| --- | --- | --- | --- | --- | --- |
| 2026-12-02 | 0.1 | 初稿，完成方案 B 架构、前后端接口边界与清理验证说明 | 统一商城设置中心落地归档 | Commerce、System、Saber | Antigravity |
