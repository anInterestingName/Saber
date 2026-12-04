# Commerce 统一商城设置中心与界面视觉升级测试文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 测试编号 | `TEST-REQ-2026-039` |
| 关联需求 | [REQ-2026-039](../requirements/REQ-2026-039-commerce-settings-center.md) |
| 关联详细设计 | [DESIGN-REQ-2026-039](../design/DESIGN-REQ-2026-039-commerce-settings-center.md) |
| 关联数据库设计 | [DB-REQ-2026-039](../database/DB-REQ-2026-039-commerce-settings-center.md) |
| 需求索引 | [需求索引](../requirements-index.md) |
| 测试负责人 | 待指定 |
| 文档状态 | 待执行 |
| 测试日期 | 待执行 |
| 文档版本 | `0.1` |
| 创建日期 | 2026-12-02 |
| 最后更新日期 | 2026-12-02 |
| 前后端版本 / 提交 | 待执行（联调环境执行时登记实际提交号） |

## 2. 测试范围

- **测试目标**：验证统一商城设置中心（方案 B）在真实部署环境中的菜单可达性、双域权限严格隔离、URL 深链与兼容重定向、通用设置视觉重塑与并发冲突恢复、支付设置无损拍平接入，以及浅/深/自定义主色主题与三视口响应式表现。
- **范围内页面、接口与流程**：
  - 菜单与路由：`SystemServer.GetUserRoutes`、侧边栏「商城 → 商城设置」、历史路径 `/commerce/payment-settings` 兼容重定向、商品管理页「前往商城设置」跳转链接。
  - 页面与组件：`/commerce/settings`（`settings.vue`、`commerce-settings-rail.vue`、`commerce-sales-switches.vue`、`commerce-exchange-policy.vue`、`payment-configuration.vue`）及回归页面 `/vpn/settings`。
  - 后端接口：`/blade-commerce/settings/list`、`/blade-commerce/settings/update`、`/blade-commerce/settings/policy`、`/blade-commerce/payment/*`。
- **不测试内容**：第三方真实生产资金扣款与外部支付机构清算对账；PostgreSQL `000016` SQL 迁移及前后端单元测试已在工程自动化测试中覆盖，手工侧重点验证运行态端到端表现。

## 3. 测试环境与数据准备

- **环境前提**：隔离测试租户（如 `000000`），PostgreSQL 已顺序迁移至 `000016_commerce_settings_merge.up.sql`，部署同步版本的 `system`、`commerce`、`gateway` 与 `Saber`（支付加密密钥环已就绪）。
- **测试账号代号与最低权限（不记录密码、Token 或任何凭据）**：
  - `SC-FULL`：同时具备 `commerce:settings:view/edit`、`commerce:payment:settings:view/edit`、`commerce:catalog:view`。
  - `SC-OPS`：仅具备 `commerce:settings:view/edit` 与 `commerce:catalog:view`（无支付设置权限）。
  - `SC-PAY`：仅具备 `commerce:payment:settings:view/edit`（升级前角色仅绑定原支付菜单 `1408`/`1401`/`1402`，无 `1328`/`1329`）。
  - `SC-RO`：具备 `commerce:settings:view` 与 `commerce:payment:settings:view`（无任何 `edit` 权限）。
  - `SC-NONE`：无商城设置及支付设置任何权限的普通用户或非商城管理员。
- **写操作数据前缀与清理要求**：使用测试须知文本前缀 `SC_TEST_`；验收完毕后恢复 VPN 销售开关初始状态与平台默认兑换须知原值，支付测算按需恢复开关状态，避免影响同租户其他业务验证。

## 4. 测试用例

> 结果只能填写：`未执行`、`通过`、`失败`、`阻塞`或`不适用`。全部用例均为手工验证（独立或标注前置依赖），需在浏览器 DevTools 开启 Network 与 Console 面板同步核对。

### TC-01 菜单合并迁移与 GetUserRoutes 仅支付角色可达性验证

- 优先级：P0
- 关联验收标准：`AC-01`
- 模块与页面入口：System 菜单路由 + 侧边栏「商城」
- 依赖与执行方式：独立；需使用不同权限账号独立登录（不共享登录态）；手工
- 前置条件：目标环境已完成 `000016` 迁移；分别准备 `SC-PAY`、`SC-OPS`、`SC-FULL` 账号。
- 测试步骤：
  1. 使用 `SC-PAY` 登录后台，展开侧边栏「商城」目录并记录 Network 中 `/blade-system/menu/routes` 返回的菜单与 `buttons` 列表。
  2. 使用 `SC-FULL` 登录后台，检查侧边栏「商城」子菜单列表。
- 预期结果：
  1. `SC-PAY` 在侧边栏「商城」下可见「商城设置」（`/commerce/settings`），且 **不存在** 独立「支付设置」菜单；`/blade-system/menu/routes` 返回的 `buttons` 中包含 `commerce:payment:settings:view/edit`，不包含 `commerce:settings:view/edit`。
  2. `SC-FULL` 侧边栏「商城」下仅存在唯一的「商城设置」入口，无「支付设置」菜单项；Console 无报错。
- 证据要求：保存 `/blade-system/menu/routes` 脱敏响应结构截图与侧边栏截图。
- 清理要求：无写操作，退出登录即可。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-02 旧路由兼容重定向与商品管理跳转链接验证

- 优先级：P0
- 关联验收标准：`AC-02`
- 模块与页面入口：`/commerce/payment-settings`、`/commerce/catalog`
- 依赖与执行方式：独立；手工
- 前置条件：使用 `SC-FULL` 登录；存在已停售或触发「销售暂停」告警提示的 VPN 服务商品（如无可在后续开关测试中先停售 VPN 再返回核验）。
- 测试步骤：
  1. 在浏览器地址栏直接访问 `/commerce/payment-settings?from=bookmark`。
  2. 观察地址栏最终 URL、顶部标签栏（Tags）及激活面板。
  3. 前往「商城 → 商品管理」（`/commerce/catalog`），在触发 VPN 销售暂停告警提示时点击「前往商城设置」链接。
- 预期结果：
  1. 访问 `/commerce/payment-settings?from=bookmark` 自动静默重定向至 `/commerce/settings?from=bookmark&section=payment-providers`，页面正常渲染支付「服务商与通道」工作区，无 404 或死循环，Console 无错误。
  2. 点击商品页「前往商城设置」正确跳转至 `/commerce/settings` 并高亮「销售与履约开关」。
- 证据要求：记录地址栏跳转前后 URL 截图与 Network 状态码（无 404 请求）。
- 清理要求：如临时停售了 VPN 开关，验收结束前恢复。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-03 URL `?section=` 深链直达、单标签页去重与非法值回退

- 优先级：P0
- 关联验收标准：`AC-02`
- 模块与页面入口：`/commerce/settings`
- 依赖与执行方式：独立；手工
- 前置条件：使用 `SC-FULL` 登录并进入 `/commerce/settings`。
- 测试步骤：
  1. 依次点击左侧 Settings Rail 的 6 个子项（`general-sales`、`general-policy`、`payment-providers`、`payment-routing`、`payment-pricing`、`payment-webhooks`），观察地址栏 `?section=` 与顶部标签栏（Tags）。
  2. 停留在 `?section=payment-pricing` 时按浏览器刷新（F5）。
  3. 在地址栏手动输入 `/commerce/settings?section=invalid-key&keep=1` 回车访问。
- 预期结果：
  1. 地址栏 `?section=` 实时更新，顶部标签栏始终仅保留 **1 个**「商城设置」页签，不产生多个重复页签。
  2. 刷新后仍保持停留在 `payment-pricing`（「充值定价与档位」）面板与高亮状态。
  3. 非法参数静默回退至 `/commerce/settings?keep=1&section=general-sales`（保留兄弟参数 `keep=1`），无报错弹窗与 Console 异常。
- 证据要求：记录标签栏单页签截图及非法参数回退后的地址栏截图。
- 清理要求：无。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-04 五种权限组合双域隔离与零越权请求验证

- 优先级：P0
- 关联验收标准：`AC-03`
- 模块与页面入口：`/commerce/settings`
- 依赖与执行方式：需分别使用 5 个独立账号登录（独立会话）；手工
- 前置条件：分别准备 `SC-FULL`、`SC-OPS`、`SC-PAY`、`SC-RO`、`SC-NONE` 账号，打开浏览器 DevTools Network 面板并勾选 Preserve log。
- 测试步骤：
  1. `SC-OPS` 访问 `/commerce/settings?section=payment-providers`。
  2. `SC-PAY` 访问 `/commerce/settings?section=general-sales`。
  3. `SC-RO` 访问 `/commerce/settings` 并切换通用与支付分组。
  4. `SC-NONE` 直接访问 `/commerce/settings`。
  5. `SC-FULL` 访问 `/commerce/settings` 检查双分组与跳板卡。
- 预期结果：
  1. `SC-OPS`：左侧仅显示「通用与销售」，自动回退至 `general-sales`，隐藏支付跳板卡；Network 中 **0 次** `/blade-commerce/payment/*` 请求。
  2. `SC-PAY`：左侧仅显示「支付与充值（高敏域）」，自动回退至 `payment-providers`；Network 中 **0 次** `/blade-commerce/settings/list` 与 `/policy` 请求。
  3. `SC-RO`：两组均可查看但页头与面板展示只读提示，开关、保存、轮换、诊断、开放/暂停充值按钮全部隐藏或禁用。
  4. `SC-NONE`：无左侧导航，展示统一无权限提示，Network 中 **0 次**商城配置与支付配置请求。
  5. `SC-FULL`：两组 6 项均可见且健康快照完整，Network 无 403/500 错误。
- 证据要求：保存各角色页面视图及对应 Network 请求列表截图。
- 清理要求：无。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-05 「销售与履约开关」UI 重塑、影响矩阵、权威校对与 48302 冲突恢复

- 优先级：P0
- 关联验收标准：`AC-04`
- 模块与页面入口：`/commerce/settings?section=general-sales`
- 依赖与执行方式：独立（并发冲突步骤需双会话）；手工
- 前置条件：使用 `SC-FULL` 登录；记录当前 VPN 销售开关初始启用状态与版本号。
- 测试步骤：
  1. 检查顶部状态条、通道卡片 4 格影响矩阵与右侧「积分充值收银台」跳板卡；点击页头「权威校对」。
  2. 切换开关草稿，观察左侧 Rail「未保存」徽章、卡片「待开启/待停用」状态与 4 格影响矩阵变化；点击「还原」。
  3. 再次切换开关并点击「保存并生效」，刷新后验证持久化。
  4. 模拟 `48302` 冲突：另一会话 `SC-FULL-2` 先修改并保存该开关；当前会话在不刷新情况下切换旧版开关并点击「保存并生效」；随后点击卡片内「加载最新配置」。
  5. 点击支付跳板卡「管理支付与充值 →」。
- 预期结果：
  1. 「权威校对」发出 `mode=authoritative` 请求，顶部状态条更新为权威同步时间；页内无多余局部刷新按钮。
  2. 切换草稿时 4 格影响矩阵（买家端目录 / 新兑换下单 / 已支付订单 / 后台草稿）同步预览变更后状态，点击「还原」恢复原状且左侧「未保存」徽章消失。
  3. 保存成功后版本号递增、健康快照同步更新。
  4. `48302` 冲突时保留当前草稿并高亮卡片冲突告警；点击「加载最新配置」拉取权威版本并清除冲突状态。
  5. 点击跳板卡直接切换至 `payment-providers`。
- 证据要求：保存影响矩阵预览态与 `48302` 冲突恢复态截图。
- 清理要求：将 VPN 销售开关恢复为测试前原始状态。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-06 「默认兑换须知」快捷模板、实时预览、兜底标识与 48205 冲突恢复

- 优先级：P0
- 关联验收标准：`AC-04`
- 模块与页面入口：`/commerce/settings?section=general-policy`
- 依赖与执行方式：独立（并发冲突步骤需双会话）；手工
- 前置条件：使用 `SC-FULL` 登录；记录原有默认兑换须知文本与 `lock_version`。
- 测试步骤：
  1. 点击 3 条快捷条款模板胶囊（「虚拟商品不退换」「即时发货提醒」「异常客服指引」），观察左侧文本域、字数统计及右侧吸顶买家兑换卡片实时预览。
  2. 输入接近 2000 字文本后再次点击快捷条款模板，观察边界保护。
  3. 点击「清空以测试兜底条款」，观察右侧预览卡片标签与条款内容。
  4. 输入 `SC_TEST_默认兑换须知条款` 并点击「保存默认须知」。
  5. 模拟 `48205` 冲突：另一会话先行修改保存提高 `lock_version`；当前会话继续修改并保存，随后点击「加载最新版本」。
- 预期结果：
  1. 快捷模板按行追加到文本末尾，右侧吸顶买家卡片实时同步渲染条款列表；左侧 Rail 显示「未保存」徽章。
  2. 超过 2000 字上限时提示警告且不截断、不破坏现有草稿。
  3. 清空后右侧预览自动切换为系统内置兜底条款并展示「系统兜底条款」徽标。
  4. 正常保存后 `lock_version` 递增；`48205` 冲突时保留用户输入、展示冲突告警，点击「加载最新版本」后加载最新文本与版本号并清除冲突。
- 证据要求：保存双栏实时预览截图、兜底模式截图与 `48205` 冲突恢复截图。
- 清理要求：恢复测试前原始默认兑换须知文本并保存。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-07 VPN 运行时设置页面零回归验证

- 优先级：P1
- 关联验收标准：`AC-04`
- 模块与页面入口：`/vpn/settings`
- 依赖与执行方式：独立；手工
- 前置条件：具备 VPN 设置查看/编辑权限的管理员账号登录。
- 测试步骤：
  1. 访问 `/vpn/settings`，检查页面布局、设置项加载、切换与保存或还原操作。
- 预期结果：
  1. `/vpn/settings` 仍使用 `RuntimeSettingsPanel` 正常渲染，样式、刷新、保存与告警逻辑无任何异常或破坏。
- 证据要求：页面加载与 Console 无报错截图。
- 清理要求：如有修改测试项，恢复原状态。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-08 支付设置四域拍平接入与向导/全功能无损回归

- 优先级：P0
- 关联验收标准：`AC-05`
- 模块与页面入口：`/commerce/settings?section=payment-providers`
- 依赖与执行方式：独立；手工
- 前置条件：使用 `SC-FULL` 或 `SC-PAY` 登录。
- 测试步骤：
  1. 核对页面内不存在内层横向 4 Tab 条（仅存在左侧 Settings Rail + 顶部 4 步上线向导），且向导头部展示加密引擎状态胶囊。
  2. 依次点击向导 4 个步骤卡片、服务商卡片「去配置回调」、路由面板「去接入服务商」，观察左侧 Rail 高亮与 URL `?section=`。
  3. 在 4 个子面板间快速来回切换，再切去 `general-sales` 后切回支付域，核对向导折叠状态（当 4/4 就绪且收起后）及服务商抽屉、四段连通性诊断、路由排序预览、自定义充值/档位、Webhook 保存、收银台启停与页头「买家收银台预览」弹窗。
- 预期结果：
  1. 无双层横向 Tab；加密引擎状态可见且左侧健康快照实时反映商户数、绑定数、档位/自定义状态与就绪度。
  2. 向导步骤与子面板跳转均准确联动左侧 Rail 与 URL `?section=`；4/4 就绪折叠态不会因切换子项而意外弹开重置。
  3. 全部既有 Payment UX v2 功能（抽屉、诊断、路由排序、定价、Webhook、启停、预览弹窗）100% 正常工作。
- 证据要求：保存拍平无双层 Tab 视图、向导联动及健康快照截图。
- 清理要求：保持原有测试租户支付开放/暂停与档位配置不变。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-09 浅/深/自定义主色主题与 1440px / 1024px / 375px 三视口巡检

- 优先级：P1
- 关联验收标准：`AC-06`
- 模块与页面入口：`/commerce/settings` 全子项
- 依赖与执行方式：依赖 `TC-01`~`TC-08`；手工
- 前置条件：使用 `SC-FULL` 登录。
- 测试步骤：
  1. 分别在 `1440px`（桌面宽屏）、`1024px`（中屏临界）、`375px`（移动端窄屏）下检查设置中心各子项（Settings Rail、销售开关影响矩阵、兑换须知双栏预览、支付 4 步向导与各子面板）。
  2. 切换浅色主题、深色主题与非默认主色（如紫色/绿色），检查文字对比度、选中胶囊高亮、草稿边框与买家卡片预览背景。
- 预期结果：
  1. `1440px` 与 `1024px` 左侧粘性 Rail 与右侧主区比例协调；`< 1024px` 与 `375px` 自动折叠为顶部横向可滚动胶囊条，须知预览自然堆叠，无横向溢出、文字裁切或按钮遮挡。
  2. 浅色、深色与自定义主色下所有 `--saber-settings-*` 语义色自然适配，选中态跟随 `--el-color-primary`，Console 无报错。
- 证据要求：保存三视口（1440/1024/375）及深色/自定义主色截图。
- 清理要求：无。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### 验收标准覆盖矩阵

| 验收标准 | 关联手工用例 | 关联自动化工程验证（已执行通过） |
| --- | --- | --- |
| `AC-01`（菜单迁移与存量角色无损升级） | `TC-01` | `go-blade` PG18 集成测试 `TestPostgreSQLPaymentActionMenu`、`TestPostgreSQLSettingsMenuMerge`；`systemserver` `GetUserRoutes` 单测 |
| `AC-02`（左侧导航收敛与旧路径兼容） | `TC-02`、`TC-03` | `Saber` `commerce-admin.test.mjs`（`normalizeBackendRoutes`、`/commerce/payment-settings` 重定向、`product.vue` 链接、`tagsStore` 单标签、非法 `?section=` 回退） |
| `AC-03`（双域权限严格隔离） | `TC-04` | `Saber` `commerce-admin.test.mjs`（5 种权限组合矩阵、`settings.vue` `v-if` 门控与零越权请求断言） |
| `AC-04`（通用与销售视觉体验升级） | `TC-05`、`TC-06`、`TC-07` | `Saber` `commerce-admin.test.mjs`（`commerce-sales-switches.vue` 双读/草稿/还原/保存/`48302`/只读/跳板卡、`commerce-exchange-policy.vue` 模板/2000字/兜底/`48205`） |
| `AC-05`（支付设置无损拍平接入） | `TC-08` | `Saber` `commerce-admin.test.mjs`（`payment-configuration.vue` 受控 `activeTab`/`hideTabs`、向导/子面板联动、`headerState` 汇总）与 `commerce-recharge.test.mjs` |
| `AC-06`（全仓质量门禁、主题视口与文档） | `TC-09` | `Saber` `type-check`、`style-audit`、`i18n-audit`、`test:i18n`、`build`、无 Avue 扫描；`go-blade` `check.ps1` |

## 5. 缺陷记录

| 缺陷编号 | 关联用例 | 严重级别 | 问题描述 | 状态 |
| --- | --- | --- | --- | --- |
| — | — | — | 待目标联调环境手工执行时登记 | — |

## 6. 测试汇总

| 指标 | 数量 |
| --- | ---: |
| 用例总数 | 9 |
| 通过 | 0 |
| 失败 | 0 |
| 阻塞 | 0 |
| 不适用 | 0 |
| 未执行 | 9 |

### 测试结论

- 结论：待执行
- 未完成项：目标部署环境手工验收用例 `TC-01` ~ `TC-09`（共 9 项均处于 `未执行`）。
- 遗留风险：需在真实联调环境验证 `000016` 迁移后存量菜单缓存刷新及浏览器三视口/三主题视觉表现。
- 说明：工程侧 `go-blade` 静态检查、单元测试、PostgreSQL 18 集成测试与 `Saber` 全部自动化门禁已执行通过，具备进入目标联调环境执行手工验收条件（需求索引保持「开发中」）。

## 7. 变更记录

| 日期 | 版本 | 变更内容 | 修改人 |
| --- | --- | --- | --- |
| 2026-12-02 | 0.1 | 初稿：编写覆盖 `AC-01`~`AC-06` 的 9 项可独立执行手工用例及覆盖矩阵 | Antigravity |
