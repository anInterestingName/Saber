# Commerce 统一商城设置中心与界面视觉升级需求文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 需求名称 | Commerce 统一商城设置中心与界面视觉升级 |
| 需求编号 | `REQ-2026-039` |
| 文档版本 | `0.1` |
| 所属模块 | Commerce、System、Saber |
| 目标版本/迭代 | 统一商城设置中心（`BE-01` 与 `FE-01`~`FE-05`） |
| 文档状态 | 开发中 |
| 产品负责人 | 待指定 |
| 技术负责人 | Antigravity |
| 创建日期 | 2026-12-02 |
| 最后更新日期 | 2026-12-02 |
| 关联事项 | [需求索引](../requirements-index.md) · [数据库设计](../database/DB-REQ-2026-039-commerce-settings-center.md) · [详细设计](../design/DESIGN-REQ-2026-039-commerce-settings-center.md) · [测试文档](../test/TEST-REQ-2026-039-commerce-settings-center.md) |

## 2. 摘要与目标

### 2.1 摘要

原「商城设置」（`/commerce/settings`）与「支付设置」（`/commerce/payment-settings`）在侧边栏并列占用同图标菜单位，且页面体量失衡、视觉语言割裂（原「商城设置」仍使用通用文本列表与多刷新按钮，未对齐 Payment UX v2）。本次采用 **方案 B（统一商城设置中心 + 左侧垂直分组导航 Settings Rail）**，在严格守住“只合前端入口，不合后端 API、数据表与权限码”边界的前提下，收敛侧边栏唯一入口 `/commerce/settings`，拍平支付设置四域避免双层横向 Tab，重塑「销售与履约开关」和「默认兑换须知」为现代卡片与实时买家预览交互，并通过正向菜单迁移保障存量角色最小权限可达性。

### 2.2 需求目标

1. 侧边栏「商城」目录下收敛为唯一「商城设置」入口（`/commerce/settings`），逻辑下线独立「支付设置」菜单并提供 `/commerce/payment-settings` 历史路径平滑兼容重定向。
2. 在页面内以单层左侧分组导航（Settings Rail）统一组织「通用与销售」与「支付与充值」共计 6 个配置子项，消除双层横向 Tab 嵌套与页头状态抖动。
3. 重塑「销售与履约开关」与「默认兑换须知」的视觉质感与交互闭环，全面对齐 Payment UX v2 现代卡片、影响矩阵与右侧吸顶买家预览体验，且不破坏 VPN 运行时设置页面。
4. 严格保持 `commerce:settings:*` 与 `commerce:payment:settings:*` 双域权限隔离与接口请求隔离，确保存量仅支付权限角色在迁移后自动获得 `/commerce/settings` 菜单可达性而不越权获得通用设置权限。

### 2.3 非目标

- 不合并或修改 `/blade-commerce/settings/*` 与 `/blade-commerce/payment/*` 两套后端 API、Protobuf 契约、Gateway 路由及业务数据表。
- 不合并或重命名 `commerce:settings:view/edit` 与 `commerce:payment:settings:view/edit` 权限码。
- 不修改 VPN 模块共享的运行时设置面板（`RuntimeSettingsPanel`）及 `/vpn/settings` 页面。

## 3. 用户故事与范围

### 3.1 用户故事

| 故事编号 | 优先级 | 用户故事 | 典型场景 | 依赖 |
| --- | --- | --- | --- | --- |
| US-001 | Must | 作为商城管理员，我希望在一个「商城设置」中心内通过左侧分组导航切换销售开关、兑换须知与支付配置，以便减少侧栏菜单切换并一次掌握全局健康状态。 | 从侧边栏进入 `/commerce/settings` 管理运营与支付配置。 | 无 |
| US-002 | Must | 作为仅负责支付配置的财务/支付管理员，我希望升级后仍可通过「商城设置」直达「支付与充值」四项设置，且不会看到或触发通用运营接口。 | 仅有 `commerce:payment:settings:*` 权限的存量角色登录后台。 | `000016` 迁移 |
| US-003 | Must | 作为商城运营人员，我希望在修改销售开关或默认兑换须知时直观看到影响范围矩阵与买家侧实时预览，以便减少误操作并在并发冲突时安全恢复。 | 编辑 VPN 销售开关或平台默认兑换须知。 | 无 |
| US-004 | Must | 作为访问历史书签或商品告警链接的用户，我希望访问 `/commerce/payment-settings` 或点击商品页「前往商城设置」能直接落位到对应面板。 | 书签直达旧链接或商品缺省引导跳转。 | 无 |

### 3.2 范围内

- 后端单向正向菜单合并迁移 `000016_commerce_settings_merge.up.sql`、`SystemServer.GetUserRoutes` 对 `commerce:payment:settings:view` 访问 `/commerce/settings` 的放行修复及 PostgreSQL 18 集成测试。
- 前端双语词条补齐、语义主题 Token、`/commerce/payment-settings` 静默兼容重定向、Settings Rail 分组导航、URL `?section=` 双向同步与单标签页去重。
- 「销售与履约开关」与「默认兑换须知」专属 UI 重塑及支付设置中心受控拍平接入，保留全量 Payment UX v2 功能与 `48302`/`48205` 并发版本冲突恢复。
- 废弃旧页面 `payment-settings.vue` 清理、自动化单元测试扩展与全端质量门禁验证。

### 3.3 范围外

- 支付渠道真实资金交易、微信/支付宝上游商户入驻流程（沿用 `REQ-2026-038`）。
- 商品目录或订单管理的业务规则变更。

## 4. 业务流程

### 4.1 流程说明

- **前置条件**：用户已登录 Saber 管理端并完成动态路由与权限树加载；后端已完成 `000016` 迁移。
- **触发入口**：左侧主菜单「商城 → 商城设置」（`/commerce/settings`）、商品管理页告警提示「前往商城设置」、历史路径 `/commerce/payment-settings`（自动携带 `query` 重定向至 `/commerce/settings?section=payment-providers`）。
- **最终结果**：系统根据当前角色权限解析可访问分组与目标 `section`，按需挂载对应域组件并发起权限允许范围内的配置读取请求，在页头展示对应分组的状态胶囊与操作按钮。

### 4.2 业务流程图

~~~mermaid
flowchart TD
    A([进入 /commerce/settings 或 /commerce/payment-settings]) --> B{是否为旧路径 /commerce/payment-settings?}
    B -- 是 --> C[静默重定向至 /commerce/settings?section=payment-providers 并保留其余 query]
    B -- 否 --> D[读取 URL ?section= 与当前用户双域权限]
    C --> D
    D --> E{是否有任一域查看权限?}
    E -- 否 --> F[展示统一无权限提示，不挂载业务组件且零 API 请求]
    E -- 是 --> G{请求的 section 是否合法且有权限?}
    G -- 否 --> H[router.replace 静默回退至首个可访问子项]
    G -- 是 --> I[渲染 Settings Rail 与对应分组页头]
    H --> I
    I --> J[仅挂载有权限域组件并按需加载对应后端配置]
    J --> K{用户修改配置并保存}
    K -- 48302 / 48205 冲突 --> L[保留用户草稿并高亮冲突提示，引导刷新最新权威版本]
    K -- 成功 --> M[更新版本号与健康快照，提示保存成功]
~~~

### 4.3 异常与替代流程

| 编号 | 触发条件 | 系统行为 | 用户提示 | 数据是否改变 |
| --- | --- | --- | --- | :---: |
| EX-001 | URL 传入无权或非法 `?section=` 参数 | 自动 `router.replace` 回退至当前角色首个可访问子项，保留兄弟 query 参数 | 静默回退不报错 | 否 |
| EX-002 | 账号同时缺少 `commerce:settings:view` 与 `commerce:payment:settings:view` | 隐藏左侧导航与页头动作，不挂载任何子组件、不发接口请求 | 展示统一无权限空态提示 | 否 |
| EX-003 | 销售开关保存遇到 `48302` 或默认兑换须知保存遇到 `48205` | 锁定重复提交并保留当前用户输入草稿 | 展示版本冲突提示及一键加载最新配置/权威校对入口 | 否 |
| EX-004 | 快捷条款追加后正文将超过 2000 字符上限 | 拦截本次追加操作，不截断、不损坏既有草稿 | 提示已达到 2000 字上限 | 否 |

## 5. 功能需求与验收标准

### 5.1 REQ-001 后端菜单合并与存量角色最小权限迁移

- 关联用户故事：`US-002`（Must）
- 处理规则：通过 `000016_commerce_settings_merge.up.sql` 将 `1123598815738681401`/`1402` 的 `parent_id` 迁回 `1123598815738681327`；为持有 `1401`/`1402`/`1408` 且尚无 `1327` 的角色补充 `1327` 入口（绝不授予 `1328`/`1329`）；清理 `1408` 角色与顶部菜单关联并逻辑下线；`GetUserRoutes` 同时允许 `commerce:settings:view` 与 `commerce:payment:settings:view` 访问 `/commerce/settings`。
- `AC-01`：Given 真实 PostgreSQL 18 空库初始化或从 `000015` 升级至 `000016`，When 校验菜单树与模拟仅支付角色（无 `1327`/`1328`/`1329`）升级结果，Then 两路径表结构与菜单树一致，仅支付角色自动获得 `/commerce/settings` 菜单入口且不越权获得 `commerce:settings:*`，`1408` 已逻辑下线且关联表零残留。

### 5.2 REQ-002 左侧主菜单收敛、旧路径兼容与深链单标签管理

- 关联用户故事：`US-001`、`US-004`（Must）
- 处理规则：侧边栏「商城」保留唯一「商城设置」入口；`/commerce/payment-settings` 静默重定向至 `/commerce/settings?section=payment-providers` 并透传其余 query；`?section=` 与左侧 Settings Rail 双向同步并在标签栏中按 `/commerce/settings` 保持单标签不重复裂变。
- `AC-02`：Given 已登录管理端并删除旧 `payment-settings.vue`，When 查看侧栏菜单、访问 `/commerce/payment-settings`、点击商品页「前往商城设置」或切换不同 `?section=` 并刷新页面，Then 侧栏无独立「支付设置」，旧路径准确重定向，商品页跳转至 `/commerce/settings`，URL 深链支持直达、刷新保留与非法值回退且标签栏仅保留单个页签。

### 5.3 REQ-003 双域严格权限隔离与五种权限矩阵

- 关联用户故事：`US-001`、`US-002`（Must）
- 处理规则：按 `full`、`general-only`、`payment-only`、`read-only`、`none` 五种权限组合动态裁剪 Settings Rail 分组、页头 `#status`/`#actions` 与子组件 `v-if` 挂载，无权域禁止任何后端请求。
- `AC-03`：Given 分别使用上述五种权限组合登录或访问各 `?section=`，When 观察页面分组、操作按钮与网络请求，Then 无权分组完全隐藏且绝对不发起对应域 API（如仅支付角色 0 次调用 `/blade-commerce/settings/*`，仅运营角色 0 次调用 `/blade-commerce/payment/settings`），只读角色锁定全部写操作，无权限角色显示空态且 0 请求。

### 5.4 REQ-004 通用与销售视觉体验升级

- 关联用户故事：`US-003`（Must）
- 处理规则：「销售与履约开关」展示顶部精简状态条、1~2 列通道卡片与 4 格实时影响矩阵、显式保存/还原、`48302` 冲突恢复，以及仅当具备支付查看权限时渲染的「积分充值收银台」跳板卡；「默认兑换须知」展示 3 条快捷条款模板、2000 字防溢出保护、右侧吸顶买家兑换卡片实时预览、空值兜底标识与 `48205` 冲突恢复。
- `AC-04`：Given 进入「通用与销售」两子面板，When 执行缓存/权威校对、开关草稿预览与保存、触发 `48302`/`48205` 冲突、追加模板与清空测试兜底，Then 交互、状态反馈与恢复链路全部成立，同时 `/vpn/settings` 页面功能与展示零退化。

### 5.5 REQ-005 支付设置无损拍平接入

- 关联用户故事：`US-001`、`US-002`（Must）
- 处理规则：`payment-configuration.vue` 支持受控 `activeTab` 与 `hideTabs` 隐藏内层横向 4 Tab，由左侧 Settings Rail 驱动四域切换，并上报汇总指标至左侧健康快照卡与销售页跳板卡；保留 4 步上线向导折叠记忆与全量既有支付功能。
- `AC-05`：Given 进入「支付与充值」任一子项，When 点击 4 步上线向导步骤或面板内跨页跳转按钮并操作各配置项，Then 页面无双层横向 Tab，向导/子面板联动驱动左侧 Rail 与 URL `?section=`，且全部 Payment UX v2 功能 100% 保留。

### 5.6 REQ-006 全仓质量门禁、主题适配与文档收口

- 关联用户故事：`US-001`（Must）
- 处理规则：样式严格引用 `--saber-*`/`--el-*` 语义变量适配浅色、深色、自定义主色及 `1440px` / `1024px` / `375px` 三视口断点，完成自动化单测扩展、`go-blade` 复检与 `REQ-2026-039` 全套文档。
- `AC-06`：Given 完成全部清理、测试扩展与文档编写，When 执行前后端全量门禁与三视口/三主题检查，Then `go-blade` 与 `Saber` 工程检查全量通过，文档链与工单状态完整一致。

## 6. 业务规则与权限边界

| 角色权限组合 | 左侧可见分组 | 默认落位 `section` | 页头与组件权限边界 |
| --- | --- | --- | --- |
| `settings:view` + `payment:settings:view`（全权） | 通用与销售 + 支付与充值 | `general-sales` | 双域按需加载；销售开关展示支付跳板卡 |
| 仅 `commerce:settings:view`（仅运营） | 仅「通用与销售」 | `general-sales` | 隐藏支付分组，**0 次调用** `/blade-commerce/payment/*`，隐藏支付跳板卡 |
| 仅 `commerce:payment:settings:view`（仅支付） | 仅「支付与充值」 | `payment-providers` | 隐藏通用分组，**0 次调用** `/blade-commerce/settings/list` 与 `/policy` |
| 仅 view、无 edit（只读审计） | 对应授权分组 | 同上 | 展示只读提示，隐藏/禁用全部写操作按钮与开关 |
| 两者均无 view（无权限） | 无导航 | `null` | 展示统一无权限提示，**0 次**配置读取请求 |

## 7. 页面与交互要求

- 外层统一使用 `<page-container layout="content" :show-breadcrumb="false">`；桌面端（`>= 1024px`）呈现 `260px` 粘性左栏 + 配置健康快照卡；`< 1024px` 与 `375px` 折叠为顶部横向可滚动分组胶囊条。
- 处于「通用与销售」时 `#status` 展示租户胶囊与只读标识，`#actions` 展示「权威校对」（仅 `general-sales`）与「刷新」；处于「支付与充值」时 `#status` 展示收银台启停胶囊与版本号，`#actions` 展示「买家收银台预览」「开放/暂停充值」「刷新」。

## 8. 质量要求与影响

- 仅引用 `--saber-*` / `--saber-settings-*` / `--el-*` 语义化变量，零硬编码色值、`!important` 或 `:deep(.el-*)` 内部覆写。
- 严格通过 `pnpm run type-check`、`pnpm run style-audit`、`pnpm run i18n-audit`、`pnpm run test:i18n`、`commerce-admin.test.mjs`、`commerce-recharge.test.mjs`、`pnpm run build` 与无 Avue 扫描。

## 9. 评审与变更

| 日期 | 版本 | 变更内容 | 原因 | 影响范围 | 修改人 |
| --- | --- | --- | --- | --- | --- |
| 2026-12-02 | 0.1 | 初稿，完成 `BE-01` 与 `FE-01`~`FE-05` 需求基线与工程验证，待目标环境人工验收 | 统一商城设置中心（方案 B）落地 | Commerce、System、Saber | Antigravity |
