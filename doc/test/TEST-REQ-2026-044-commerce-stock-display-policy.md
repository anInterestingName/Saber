# 商城买家端库存展示模式设置测试文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 测试编号 | `TEST-REQ-2026-044` |
| 关联需求 | [REQ-2026-044](../requirements/REQ-2026-044-commerce-stock-display-policy.md) |
| 关联数据库设计 | [DB-REQ-2026-044](../database/DB-REQ-2026-044-commerce-stock-display-policy.md) |
| 关联详细设计 | [DESIGN-REQ-2026-044](../design/DESIGN-REQ-2026-044-commerce-stock-display-policy.md) |
| 需求索引 | [需求索引](../requirements-index.md) |
| 测试负责人 | 待指定 |
| 文档状态 | 待执行 |
| 测试日期 | 待执行 |
| 文档版本 | `0.1` |
| 创建日期 | `2026-12-06` |
| 最后更新日期 | `2026-12-06` |
| 前后端版本 / 提交 | 待执行（联调环境执行时登记实际 `go-blade` 与 `Saber` 提交号） |

---

## 2. 测试范围

- **测试目标**：验证 `REQ-2026-044` 全链路在目标联调环境中的功能正确性、服务端真脱敏安全性、并发版本控制与前后端交互规范性，包括：
  1. 租户级库存展示策略默认回退（`exact` / 阈值 `5`）、配置持久化（`stock_display_mode` 与 `low_stock_threshold`）、入参校验、权限隔离及 `lock_version` 行锁 CAS 并发控制；
  2. 「库存展示」与「默认兑换须知」双面板字段正交写入互不覆盖，以及前端保存后静默同步另一无脏改面板版本号避免假 `48205` 冲突；
  3. `level` 模式下买家端商品列表与详情（含 `notice_mode="override"` 路径）服务端清空 `available_stock`（HTTP JSON 彻底不含 `"available_stock"` 键），同时准确输出三档 `stock_status` 与 `stock_display_mode`；
  4. 买家货架卡片与兑换弹窗三档文案/色标呈现、消除步进器与「限购 1 份」反推侧信道（`level` 模式有货上限固定 `100`），以及超库存下单 `48210` 报错保错静默刷新详情；
  5. 管理端目录/精确库存/健康度阈值 `5` 与 `FILE`/`SERVICE` 商品零影响，管理端商品编辑抽屉与「买家视角预览」弹窗三档联动及权限降级，中英双语（`zh-cn`/`en`）与浅/深/自定义主色在三视口（`1440px` / `1024px` / `375px`）下的响应式表现。
- **范围内页面、接口与流程**：
  - **Saber 前端页面与组件**：
    - `/commerce/settings`（`settings.vue`、`settingsNavigation.ts`、`commerce-settings-rail.vue`、`commerce-stock-display.vue`、`commerce-exchange-policy.vue`）
    - `/commerce/shop`（`shop.vue`、`shop-product-card.vue`、`shop-redemption-modal.vue`、`selfServicePresentation.ts`）
    - `/commerce/catalog`（`product.vue`、`product-editor-drawer.vue`、`product-preview-dialog.vue`、`product-buyer-preview.vue`）
  - **go-blade 后端与网关接口**：
    - `GET /blade-commerce/settings/policy`
    - `POST /blade-commerce/settings/stock-display`
    - `POST /blade-commerce/settings/policy`
    - `GET /blade-commerce/shop/policy`
    - `GET /blade-commerce/shop/products`、`GET /blade-commerce/shop/product`、`POST /blade-commerce/shop/redeem`
    - `GET /blade-commerce/product/list`、`GET /blade-commerce/product/detail`、`GET /blade-commerce/sku/list`
- **不测试内容**：
  - 单商品/单 SKU 独立库存展示覆盖（本期范围外）。
  - 4 档位或完全隐藏库存模式（本期仅支持 `exact` 与 `level` 两种模式、三档状态）。
  - 后台商品健康度告警阈值 `DefaultLowStockThreshold = 5` 可配化与公共 `SettingsService` 非布尔类型扩展。
  - 后端单元测试、PostgreSQL 迁移/业务集成测试与前端静态审计/单测/构建门禁已由双仓自动化脚本单独验证，本测试文档聚焦目标联调环境手工端到端验收。
- **实现契约核对说明**：
  - **并发版本冲突错误码**：后端 `pkg/xerr/commerce.go` 中 `CommerceConflict` 实际业务码为 **`48205`**（`48204` 为 `CommerceCodeDuplicate`），`SaveShopPolicy`、`SaveShopStockDisplayPolicy` 与前端 `adminSupport.ts`（`versionConflict`）、`commerce-stock-display.vue`、`commerce-exchange-policy.vue` 均统一使用 **`48205`**。
  - **Gateway 严格解码与校验分工**：`POST /blade-commerce/settings/stock-display` 采用声明式 `request_mode: JSON_STRICT` + `response_mode: VO_ADAPTER`（`custom_handler: false`），网关生成处理器执行严格 JSON 解码（拒未知字段/别名/重复键/null/尾随内容、强制必填与 `id_string`、`max_body_bytes: 16384`），下游 `catalog.validateStockDisplayPolicy` 执行 `exact`/`level` 枚举与 `1..999999` 范围校验并返回 `400`。
  - **国际化语种范围**：Saber 当前语言包为 `zh-cn` 与 `en` 双语（历史 `ja` 自动回退至 `zh-cn`，无 `ja` 目录），本测试核验中英文双语完整性。
  - **数据库迁移编号**：实际落盘迁移为 `000022_commerce_stock_display_policy.up.sql`（零业务 `CHECK` 约束）。

---

## 3. 测试环境

| 项目 | 内容 |
| --- | --- |
| 前端版本/提交 | 待执行（部署包含 `REQ-2026-044` `FE-01`~`FE-04` 的 `Saber` 构建产物并登记实际提交号） |
| 后端版本/提交 | 待执行（部署包含 `REQ-2026-044` `BE-01`~`BE-03`、`000022` SQL 迁移及同步 `policies.json` 的 `go-blade` 服务并登记实际提交号） |
| 测试地址 | 待准备（隔离联调环境访问地址，严禁写入本机私有地址或公网生产地址） |
| 浏览器 | 待执行（现代 Chromium/Firefox/Edge，配合 DevTools 切换 `1440px` / `1024px` / `375px` 视口并开启 Network & Console 面板） |
| 测试账号 | 仅记录代号与最低权限（严禁记录密码、Token 或密钥）：<br/>• `OPS-SETTINGS-EDIT`：`commerce:settings:view`、`commerce:settings:edit`、`commerce:catalog:view`<br/>• `OPS-SETTINGS-B`（同租户并发测试账号）：`commerce:settings:view`、`commerce:settings:edit`<br/>• `OPS-SETTINGS-VIEW`：`commerce:settings:view`（**无** `commerce:settings:edit`）<br/>• `OPS-CATALOG-SHOP`：`commerce:catalog:view`、`commerce:shop:view`（**无** `commerce:settings:view`）<br/>• `OPS-CATALOG-ONLY`：`commerce:catalog:view`（**无** `commerce:settings:view` 与 `commerce:shop:view`）<br/>• `BUYER-A`：`commerce:shop:view`、`commerce:shop:redeem`、`commerce:me:assets`（测试积分余额充足，如 `≥ 10,000` 积分） |
| 测试数据 | • 隔离测试租户（如 `000000` 或独立无 `blade_commerce_shop_policy` 行的全新测试租户用于 `TC-01`），PostgreSQL 已迁移至 `000022_commerce_stock_display_policy.up.sql`。<br/>• 准备 1 个卡密测试商品 `STOCK_POLICY_TEST_CARD`（建议多 SKU 或 3 个单品，可用卡密数分别为 `0`、`8`、`15`，另含 1 个可用卡密数为 `1` 的 SKU 与 1 个 `notice_mode="override"` 的卡密商品用于验证覆写路径脱敏）、1 个 `FILE` 资料商品与 1 个 `SERVICE` 服务商品。<br/>• **清理与隔离说明**：所有测试商品与兑换须知内容前缀使用 `STOCK_POLICY_TEST_`；验收结束后将测试租户库存展示策略恢复为默认 `exact / 5` 并下架/清理测试商品（不物理删除已成交订单与账本事实记录）。 |

---

## 4. 测试用例

> 结果只能填写：`未执行`、`通过`、`失败`、`阻塞`或`不适用`。执行全部用例时须开启浏览器 DevTools（Console 与 Network 面板）同步核验页面呈现、请求载荷与响应体。

### TC-01 未配置策略租户默认回退 `exact / 5` 与 `GetBuyerShopPolicy` 白名单核验

- 优先级：P0
- 关联验收标准：`AC-001`
- 模块与页面入口：`/commerce/settings?section=general-stock`、`/commerce/shop`
- 依赖与执行方式：独立（需使用未在 `blade_commerce_shop_policy` 建行的全新隔离测试租户，或先确认目标租户无策略行）；手工
- 前置条件：目标隔离测试租户在 `blade_commerce_shop_policy` 无有效记录；`OPS-SETTINGS-EDIT` 与 `BUYER-A` 归属该租户。
- 测试步骤：
  1. 以 `OPS-SETTINGS-EDIT` 登录进入 `/commerce/settings?section=general-stock`，查看左侧导航「库存展示」角标、底部「配置健康快照」及右侧配置面板，同时在 Network 面板检查 `GET /blade-commerce/settings/policy` 响应体。
  2. 切换至 `BUYER-A` 登录访问 `/commerce/shop`，在 Network 面板检查 `GET /blade-commerce/shop/policy` 响应体。
- 预期结果：
  1. `GET /blade-commerce/settings/policy` 返回 `stock_display_mode: "exact"`、`low_stock_threshold: 5`、`lock_version: "0"`；设置面板默认选中「精确数量」、阈值显示 `5`，左侧角标显示「精确 · 阈值 5」，健康度快照显示「精确数量 · 阈值 5」。
  2. `GET /blade-commerce/shop/policy` 仅白名单返回 `effective_exchange_notice`、`stock_display_mode: "exact"`、`low_stock_threshold: 5`，响应 JSON **不包含** `lock_version` 与 `default_exchange_notice` 键。
  3. 浏览器 Console 零报错。
- 证据要求：保存 `GET /blade-commerce/settings/policy` 与 `GET /blade-commerce/shop/policy` 的 Network 响应截图及设置页默认态截图。
- 清理要求：本用例为纯读操作，无需清理。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-02 「商城设置 → 库存展示」配置持久化、非法入参拦截与恢复默认/还原草稿

- 优先级：P0
- 关联验收标准：`AC-002`、`AC-008`
- 模块与页面入口：`/commerce/settings?section=general-stock`（`commerce-stock-display.vue`、`commerce-settings-rail.vue`、`settings.vue`）
- 依赖与执行方式：共享租户策略配置，建议先于 `TC-04`~`TC-09` 执行；手工
- 前置条件：以 `OPS-SETTINGS-EDIT` 登录；租户当前策略为默认 `exact / 5`。
- 测试步骤：
  1. 进入 `/commerce/settings?section=general-stock`，点击「状态提示」模式卡，并将「低库存阈值」改为 `10`，观察右侧「买家端三档实时预览」与左侧「当前三档区间划分」变化。
  2. 尝试清空阈值输入框，或通过接口直接提交非法参数（`stock_display_mode: "invalid"`、`low_stock_threshold: 0`、`-1`、`1000000` 或携带未知 JSON 字段）至 `POST /blade-commerce/settings/stock-display`。
  3. 将阈值改回 `10`，先点击「还原未保存修改」验证草稿恢复为已保存基线；再次切为「状态提示」+ 阈值 `10`，点击「保存并生效」，观察 Network 请求/响应、`lock_version` 变化与左侧导航角标/健康度快照更新。
  4. 刷新浏览器页面，核对持久化的策略与版本号；随后点击「恢复默认」检查表单回填 `exact / 5` 且提示「保存后生效」（不自动落库），再点击「还原未保存修改」保持 `level / 10` 供后续用例使用。
- 预期结果：
  1. 切换为「状态提示」+ 阈值 `10` 后，左侧三档区间即时显示 `0 件 -> 已售罄`、`1 ~ 10 件 -> 库存少量`、`> 10 件 -> 库存充足`，右侧三组样例的货架卡片标签与兑换弹窗标签同步变为绿色「库存充足」、黄色「库存少量」、红色「已售罄」，左侧导航角标呈现「未保存」且状态转为 `warning`。
  2. 前端清空阈值时显示内联红字错误提示并禁用「保存并生效」；非法 API 入参均被服务端/网关拦截返回 `400`，数据库记录不变。
  3. 点击「保存并生效」发送 `POST /blade-commerce/settings/stock-display` 成功后，`lock_version` 递增、弹出保存成功 Toast，刷新页面后仍为 `level / 10`，导航角标更新为「状态 · 阈值 10」，健康度快照更新为「状态提示 · 阈值 10」。
  4. 点击「恢复默认」仅修改本地草稿并提示保存后生效，还原后恢复 `level / 10`；Console 零报错。
- 证据要求：保存右侧实时预览截图、`400` 负向验证 Network 截图、保存成功后的 `POST /stock-display` 响应与刷新后页面截图。
- 清理要求：保留 `level / 10` 供后续用例复用，全部验收结束后恢复默认 `exact / 5`。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-03 「库存展示」与「默认兑换须知」双面板 CAS 互不覆盖、静默版本联动及并发冲突 `48205` 恢复

- 优先级：P0
- 关联验收标准：`AC-002`、`AC-008`
- 模块与页面入口：`/commerce/settings?section=general-policy` 与 `/commerce/settings?section=general-stock`（`settings.vue`、`commerce-exchange-policy.vue`、`commerce-stock-display.vue`）
- 依赖与执行方式：依赖双运营账号 `OPS-SETTINGS-EDIT` 与 `OPS-SETTINGS-B`（或两个独立浏览器会话）；手工
- 前置条件：`OPS-SETTINGS-EDIT` 与 `OPS-SETTINGS-B` 均已登录同一租户。
- 测试步骤：
  1. `OPS-SETTINGS-EDIT` 进入 `/commerce/settings?section=general-policy`，输入 `STOCK_POLICY_TEST_默认须知条款` 并点击「保存默认须知」，记录保存后的新版本号 `V1`。
  2. 不刷新页面，直接点击左侧导航切至「库存展示」，核对页面顶部 `lock_version` 已静默同步为 `V1`；将模式设为「状态提示」、阈值设为 `12` 并点击「保存并生效」，记录新版本号 `V2`。
  3. 切回「默认兑换须知」并刷新页面，核对「默认兑换须知」内容仍完整保留 `STOCK_POLICY_TEST_默认须知条款`，且未触发假 `48205` 冲突。
  4. 双会话并发测试：`OPS-SETTINGS-EDIT` 与 `OPS-SETTINGS-B` 同时打开 `/commerce/settings?section=general-stock`（均加载版本 `V2`）；先由 `OPS-SETTINGS-B` 将阈值改为 `10` 保存成功（版本推进至 `V3`）；随后 `OPS-SETTINGS-EDIT` 将阈值改为 `20` 并点击「保存并生效」。
  5. 观察 `OPS-SETTINGS-EDIT` 页面冲突提示条，确认草稿 `20` 保留且保存按钮禁用；再点击冲突提示条中的「加载最新版本」，核对面板更新为 `V3`（阈值 `10`）且解除冲突锁。
- 预期结果：
  1. 步骤 2 中「库存展示」保存携带 `lock_version: V1` 一次成功，不触发假冲突，且后端仅更新库存展示列，步骤 3 中原有「默认兑换须知」内容完好无损。
  2. 步骤 4 中 `OPS-SETTINGS-EDIT` 提交过期版本 `V2` 被后端事务行锁 CAS 拒绝，Network 返回业务错误码 `48205`（`CommerceConflict`），数据库保持 `OPS-SETTINGS-B` 的 `V3 / 阈值 10` 不被覆盖。
  3. 页面展示版本冲突警告 Alert、保留用户输入 `20`、禁用保存按钮；点击「加载最新版本」后重新拉取 `V3 / 10` 并恢复正常编辑态；Console 零未捕获异常。
- 证据要求：保存跨页签连续保存无冲突的 Network 记录、步骤 4 返回 `48205` 的 Network 响应截图及冲突 Alert + 重载恢复截图。
- 清理要求：验收结束时还原测试兑换须知与库存展示默认配置。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-04 `level` 模式下买家端列表/详情及 `override` 路径服务端真脱敏与三档状态计算

- 优先级：P0
- 关联验收标准：`AC-003`
- 模块与页面入口：`/commerce/shop`（`GET /blade-commerce/shop/products`、`GET /blade-commerce/shop/product`）
- 依赖与执行方式：依赖 `TC-02` / `TC-03` 已将租户策略设为 `level`、阈值 `10`；手工
- 前置条件：租户当前策略为 `stock_display_mode = "level"`、`low_stock_threshold = 10`；存在卡密商品 `STOCK_POLICY_TEST_CARD` 含 3 个启用 SKU，真实可用卡密数分别为 `0`、`8`、`15`，且存在 1 个 `notice_mode = "override"` 的卡密商品（可用卡密数 `8`）；以 `BUYER-A` 登录。
- 测试步骤：
  1. 以 `BUYER-A` 打开 `/commerce/shop` 并定位 `STOCK_POLICY_TEST_CARD` 及 `override` 卡密商品，在 DevTools Network 面板检查 `GET /blade-commerce/shop/products` 响应体。
  2. 分别点击打开 `STOCK_POLICY_TEST_CARD` 与 `override` 卡密商品的兑换弹窗，在 Network 面板检查 `GET /blade-commerce/shop/product` 响应体。
- 预期结果：
  1. `GET /blade-commerce/shop/products` 与 `GET /blade-commerce/shop/product` 响应中，库存为 `0`、`8`、`15` 的 3 个卡密 SKU 的 `stock_status` 分别为 `"OUT_OF_STOCK"`、`"LOW"`、`"SUFFICIENT"`，`stock_display_mode` 均为 `"level"`。
  2. 上述两个接口响应 JSON 中所有卡密 SKU 对象**彻底不包含 `"available_stock"` 键**（响应文本中搜索不到真实库存数字 `"8"` / `"15"` 作为库存值泄露）。
  3. `notice_mode = "override"` 的卡密商品详情接口同样严格执行脱敏（`stock_status: "LOW"`、`stock_display_mode: "level"` 且不含 `"available_stock"` 键），同时其自定义覆写兑换须知正常展示。
- 证据要求：保存 `GET /shop/products`、`GET /shop/product`（含 `override` 商品）的原始 Network JSON 响应截图。
- 清理要求：纯读验证，无需清理。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-05 管理端精确库存/健康度阈值 `5` 与 `FILE`/`SERVICE` 商品零影响，及切回 `exact` 恢复精确展示

- 优先级：P0
- 关联验收标准：`AC-004`
- 模块与页面入口：`/commerce/catalog`、`/commerce/settings?section=general-stock`、`/commerce/shop`
- 依赖与执行方式：依赖 `TC-04` 相同测试租户与商品数据（当前策略 `level / 10`）；手工
- 前置条件：租户当前策略为 `level / 10`；`STOCK_POLICY_TEST_CARD` 3 个 SKU 库存为 `0`、`8`、`15`；另存在在售 `FILE` 与 `SERVICE` 商品。
- 测试步骤：
  1. 以 `OPS-SETTINGS-EDIT` 打开 `/commerce/catalog`，核对 `STOCK_POLICY_TEST_CARD` 列表汇总库存、展开行各 SKU 库存列、商品健康度预警状态，并检查 Network `GET /blade-commerce/product/list`、`GET /blade-commerce/product/detail`、`GET /blade-commerce/sku/list` 响应。
  2. 以 `BUYER-A` 在 `/commerce/shop` 核对 `FILE` 资料商品与 `SERVICE` 服务商品卡片和弹窗标签展示。
  3. 由 `OPS-SETTINGS-EDIT` 在 `/commerce/settings?section=general-stock` 将模式切回「精确数量（`exact`）」、保持阈值 `10` 并保存；以 `BUYER-A` 刷新 `/commerce/shop`，检查 `GET /blade-commerce/shop/products` 与 `GET /blade-commerce/shop/product` 响应。
- 预期结果：
  1. 即使前台处于 `level / 10`，管理端所有接口仍返回精确 `available_stock`（`"0"`、`"8"`、`"15"`），目录表格展示精确数字，且后台低库存健康度预警仍按固定常量 `5` 判定（库存 `8` 不被误判为后台低库存预警）。
  2. `FILE` 商品保持「立即下载」展示，`SERVICE` 商品保持服务开通/续期标签展示，均不受卡密库存展示策略影响。
  3. 切回 `exact / 10` 后，买家接口恢复返回精确 `available_stock`（`"0"`、`"8"`、`"15"`）与 `stock_display_mode: "exact"`，且 `stock_status` 仍按阈值 `10` 准确返回 `"OUT_OF_STOCK"` / `"LOW"` / `"SUFFICIENT"`。
- 证据要求：保存管理端商品详情与 SKU 列表 Network 截图、切回 `exact / 10` 后买家接口响应截图。
- 清理要求：保留 `exact / 10` 供 `TC-06` 紧接验收。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-06 `exact` 模式自定义阈值下买家货架卡片与兑换弹窗三档展示及步进器上限

- 优先级：P0
- 关联验收标准：`AC-005`
- 模块与页面入口：`/commerce/shop`（`shop.vue`、`shop-product-card.vue`、`shop-redemption-modal.vue`）
- 依赖与执行方式：依赖 `TC-05` 已设为 `exact`、阈值 `10`；手工
- 前置条件：租户策略为 `exact / 10`；`STOCK_POLICY_TEST_CARD` 含库存 `0`、`8`、`15` 三个 SKU；以 `BUYER-A` 登录。
- 测试步骤：
  1. 访问 `/commerce/shop`，查看库存 `0`、`8`、`15` 三张卡密商品卡片的顶部状态标签色标与文案，以及底部主操作按钮状态。
  2. 分别点击库存 `8` 与库存 `15` 的卡片打开兑换弹窗，查看价格区右侧库存标签，尝试点击数量步进器 `+` 号或输入超过库存的数量（如 `20`）。
- 预期结果：
  1. 货架卡片中：库存 `0` 显示红色（`danger`）「已售罄」且主按钮禁用；库存 `8`（`<= 10`，非旧硬编码 `5`）显示黄色（`warning`）「仅剩 8 件」；库存 `15`（`> 10`）显示绿色（`success`）「余 15 件」。
  2. 兑换弹窗中：库存 `8` 展示黄色「仅剩 8 件」且数量步进器上限严格为 `8`；库存 `15` 展示绿色「余 15 件」且数量步进器上限严格为 `15`（高库存超过 `100` 时封顶 `100`）。
  3. Console 零报错。
- 证据要求：保存货架三档卡片截图及库存 `8` / `15` 兑换弹窗步进器上限截图。
- 清理要求：纯读验证，无需清理。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-07 `level` 模式买家货架与兑换弹窗三档脱敏展示及步进器上限固定 `100`（余量 `1` 不退化「限购 1 份」）

- 优先级：P0
- 关联验收标准：`AC-006`
- 模块与页面入口：`/commerce/shop`（`shop.vue`、`shop-product-card.vue`、`shop-redemption-modal.vue`）
- 依赖与执行方式：依赖将租户策略切换回 `level`、阈值 `10`；手工
- 前置条件：租户策略设为 `level / 10`；准备可用卡密数为 `1`、`15`、`0` 的卡密 SKU；以 `BUYER-A` 登录。
- 测试步骤：
  1. 访问 `/commerce/shop`，核对可用卡密数为 `1`、`15`、`0` 的商品卡片状态标签、按钮可用态与页面文本。
  2. 点击可用卡密数仅为 `1` 的商品卡片打开兑换弹窗，观察弹窗库存标签、数量区域控件形态，并尝试输入数量 `100`（及 `101` 测试上限）。
  3. 再打开可用卡密数为 `15` 与 `0` 的兑换弹窗，核对数量区域与提交按钮状态。
- 预期结果：
  1. 货架与弹窗全程不出现任何库存数字：库存 `1` 显示黄色「库存少量」且按钮可点（不被 `available_stock=""` 误判售罄）；库存 `15` 显示绿色「库存充足」；库存 `0` 显示红色「已售罄」且按钮禁用。
  2. 库存为 `1` 的卡密在兑换弹窗中**正常展示数量步进器（范围 `1 ~ 100`），绝不退化显示「限购 1 份」**，输入 `100` 可正常填写，输入 `101` 自动钳位至 `100`。
  3. 库存为 `0` 的弹窗数量区展示「已售罄」且确认按钮禁用。
- 证据要求：保存库存为 `1` 的商品在货架与兑换弹窗（显示步进器且可输入 `100`）的截图。
- 清理要求：纯浏览操作，无需清理。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-08 `level` 模式超库存下单返回 `48210` 不泄余量、静默刷新详情及抢兑售罄同步

- 优先级：P0
- 关联验收标准：`AC-007`
- 模块与页面入口：`/commerce/shop`（`shop.vue`、`POST /blade-commerce/shop/redeem`）
- 依赖与执行方式：依赖 `level / 10` 策略与实际剩余 `2` 张测试卡密的 SKU；手工
- 前置条件：租户策略为 `level / 10`；测试卡密 SKU 真实可用库存为 `2` 张；`BUYER-A` 积分充足。
- 测试步骤：
  1. `BUYER-A` 打开该 SKU 兑换弹窗，将数量调为 `5`，点击「立即兑换」进入确认态再点击「确认扣减」，观察页面提示、Network `POST /blade-commerce/shop/redeem` 响应以及随后自动发起的请求。
  2. 另用第 2 个买家账号（或后台停用/消耗）将上述 `2` 张卡密兑完使其真实库存归 `0`；回到 `BUYER-A` 尚未关闭的旧弹窗，将数量改为 `1` 并再次提交兑换，观察报错提示与弹窗/货架状态变化。
- 预期结果：
  1. 步骤 1 中 `POST /blade-commerce/shop/redeem` 返回业务错误码 `48210`，错误消息为通用缺货提示（「可用库存不足」），响应体与提示文案**绝不泄露真实余量 `2`**，积分账户未发生扣款。
  2. 前端捕获 `48210` 后保留弹窗与错误提示，同时在后台静默发起 `GET /blade-commerce/shop/product` 与 `GET /blade-commerce/shop/products` 刷新最新状态。
  3. 步骤 2 抢兑归零后返回 `48210`，静默刷新完成即刻将弹窗库存标签更新为红色「已售罄」并禁用确认按钮，背后货架卡片同步更新为「已售罄」。
- 证据要求：保存步骤 1 的 `48210` Network 响应与紧随其后的静默刷新请求截图，以及步骤 2 刷新后自动变「已售罄」截图。
- 清理要求：步骤 2 产生的测试兑换订单保留 `STOCK_POLICY_TEST_` 商品标识归档，不物理删除账本。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-09 管理端商品编辑抽屉与「买家视角预览」弹窗三档联动及权限降级

- 优先级：P1
- 关联验收标准：`AC-009`
- 模块与页面入口：`/commerce/catalog`（`product.vue`、`product-editor-drawer.vue`、`product-preview-dialog.vue`、`product-buyer-preview.vue`）
- 依赖与执行方式：依赖 `level / 10` 策略与 3 类不同权限运营账号；手工
- 前置条件：租户当前策略为 `level / 10`；存在可用库存分别为 `8` 与 `20` 的卡密商品。
- 测试步骤：
  1. 以 `OPS-SETTINGS-EDIT`（具备 `commerce:settings:view`）进入 `/commerce/catalog`，分别打开库存 `8` 与库存 `20` 卡密商品的「编辑」抽屉和行内「买家视角预览」弹窗，检查右侧预览中「货架卡片」与「兑换弹窗」视图的库存标签及 Network 策略请求。
  2. 改用 `OPS-CATALOG-SHOP`（无 `commerce:settings:view`，有 `commerce:shop:view`）重复步骤 1，检查 Network 面板请求路径与预览结果。
  3. 改用 `OPS-CATALOG-ONLY`（无 `commerce:settings:view` 且无 `commerce:shop:view`）重复步骤 1，检查 Network 面板与 Console 是否有 `403` 错误或提示弹窗。
- 预期结果：
  1. `OPS-SETTINGS-EDIT` 仅调用 `GET /blade-commerce/settings/policy`：库存 `8` 在编辑抽屉与预览弹窗的卡片/弹窗两视图均显示黄色（`warning`）「库存少量」，库存 `20` 显示绿色（`success`）「库存充足」，库存 `0` 显示红色（`danger`）「已售罄」。
  2. `OPS-CATALOG-SHOP` 自动降级调用 `GET /blade-commerce/shop/policy`（不发 `GET /settings/policy`），同样准确渲染黄色「库存少量」与绿色「库存充足」，零 `403` 报错。
  3. `OPS-CATALOG-ONLY` 零策略请求（既不发 `/settings/policy` 也不发 `/shop/policy`），静默回退默认 `exact / 5` 预览，页面与 Network 均无 `403` 噪音与报错弹窗。
- 证据要求：保存 3 种权限账号下的 Network 请求列表及编辑抽屉/预览弹窗截图。
- 清理要求：纯读操作，无需清理。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-10 只读权限边界、未保存离开拦截、加载失败阻断、中英双语与三主题/三视口响应式验收

- 优先级：P1
- 关联验收标准：`AC-008`、`AC-010`（及 `Saber/AGENTS.md §6/§8` 工程规范）
- 模块与页面入口：`/commerce/settings?section=general-stock`、`/commerce/shop`、`/commerce/catalog`
- 依赖与执行方式：独立；手工
- 前置条件：准备 `OPS-SETTINGS-VIEW`（只读）与 `OPS-SETTINGS-EDIT`（可编辑）；准备浏览器 DevTools 离线/拦截工具。
- 测试步骤：
  1. **只读权限与接口鉴权**：以 `OPS-SETTINGS-VIEW` 登录访问 `/commerce/settings?section=general-stock`，核对只读提示条、模式卡片/阈值控件状态及底部保存/还原按钮可见性；直接向 `POST /blade-commerce/settings/stock-display` 发起请求验证后端权限。
  2. **加载失败阻断与未保存离开守卫**：以 `OPS-SETTINGS-EDIT` 通过 DevTools 阻断 `GET /blade-commerce/settings/policy` 后刷新页面，验证编辑与保存均被锁死且展示重试按钮；解除阻断点击重新加载成功后，修改模式或阈值但不保存，点击侧边栏切换至其他路由（如 `/commerce/catalog`），观察未保存离开确认框。
  3. **中英双语切换**：在顶栏依次切换「English（`en`）」与「简体中文（`zh-cn`）」，巡检设置页（导航项/角标/健康度快照/模式说明/阈值提示/三档区间/右侧三样例预览）、买家货架卡片、兑换弹窗与商品管理预览。
  4. **三主题与三视口响应式**：依次切换浅色模式、深色模式（`html.dark`）及自定义主色，并分别在 `1440px`、`1024px`、`375px` 视口检查 `/commerce/settings?section=general-stock` 与 `/commerce/shop` 的排版、换行、对比度与主操作可达性。
- 预期结果：
  1. `OPS-SETTINGS-VIEW` 顶部展示只读信息提示条，模式卡与阈值只读且隐藏操作按钮；直调 `POST /stock-display` 返回 `403`。
  2. 初始加载失败时所有配置控件与提交按钮禁用（无法基于假 `lock_version: "0"` 提交），重载成功后恢复可编辑；有未保存改动时离开页面弹出确认弹窗，点取消留在原页、点确认正常离开。
  3. 中英文下全部新增文案（含 `In stock` / `Low stock` / `Sold out`、`Only {count} left` / `{count} left` 与 `Stock Display` 全套配置和预览）准确无缺失 Key、无占位符错乱、无硬编码中英文残留。
  4. 三主题与三视口下设置双栏在 `<= 1120px` 自动折叠单栏、移动端（`375px`）卡片/三档区间/预览槽位单列堆叠无整体横向溢出，按钮与对比度清晰可达，Console 零报错。
- 证据要求：保存只读页截图、加载失败阻断截图、英文模式设置页与货架截图，以及深色模式 `375px` 视口设置页截图。
- 清理要求：解除 DevTools 网络拦截，切回默认中文与浅色主题，并将测试租户库存展示策略恢复为 `exact / 5`。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

---

## 5. 缺陷记录

| 缺陷编号 | 关联用例 | 严重级别 | 问题描述 | 状态 |
| --- | --- | --- | --- | --- |
| — | — | — | 暂未执行，待目标联调环境验收后登记 | — |

---

## 6. 测试汇总

| 指标 | 数量 |
| --- | ---: |
| 用例总数 | 10 |
| 通过 | 0 |
| 失败 | 0 |
| 阻塞 | 0 |
| 不适用 | 0 |
| 未执行 | 10 |

### 测试结论

- **结论**：待执行
- **未完成项**：全部 10 项运行环境端到端手工验收用例（`TC-01` ~ `TC-10`）尚未在目标联调环境执行。
- **遗留风险**：
  - 本需求依赖 PostgreSQL 执行至 `000022_commerce_stock_display_policy.up.sql`、`services/commerce`、`services/gateway`（含同步后的 `openapi.yaml` 与 `policies.json`）及 `Saber` 按序发布；若网关或 Commerce 未同步升级，将导致 `POST /blade-commerce/settings/stock-display` 不可用或买家接口缺少 `stock_status` / 脱敏不生效。
  - `level` 模式下买家单笔兑换放开至协议上限 `100`，高峰抢兑场景下用户可能更频繁触发 `48210`（「可用库存不足」），需在实际环境验证静默刷新响应延迟与提示体验。
- **说明**：双仓工程自动化门禁已随开发工单全部通过——`go-blade`（`BE-01`~`BE-03`：`check-proto.ps1`、`check.ps1` 全仓 10 模块及三项契约门禁、真实 PostgreSQL 18 `schema`/`server` 集成测试）与 `Saber`（`FE-01`~`FE-04`：`commerce-admin.test.mjs`、`type-check`、`style-audit`、`i18n-audit`、`test:i18n` 与 `pnpm run build`）；待目标联调环境部署完成后按本测试文档逐项手工执行并登记实际结果、证据与缺陷。

---

## 7. 验收标准覆盖矩阵

| 验收标准 | 对应功能需求 | 覆盖用例 | 覆盖状态 |
| --- | --- | --- | --- |
| `AC-001` | `REQ-001` 无策略记录租户默认回退 `exact / 5` 与 `GetBuyerShopPolicy` 最小白名单 | `TC-01` | 已覆盖（待执行） |
| `AC-002` | `REQ-001` 独立保存库存展示策略、参数校验 `400`、与兑换须知互不覆盖及 `48205` CAS 冲突 | `TC-02`、`TC-03` | 已覆盖（待执行） |
| `AC-003` | `REQ-002` `level` 模式买家列表/详情（含 `override`）三档状态计算与服务端真脱敏（零 `available_stock`） | `TC-04` | 已覆盖（待执行） |
| `AC-004` | `REQ-002` 管理端精确库存/健康度阈值 `5` 与 `FILE`/`SERVICE` 不受影响，切回 `exact` 恢复精确展示 | `TC-05` | 已覆盖（待执行） |
| `AC-005` | `REQ-003` `exact` 模式自定义阈值下货架与弹窗三档文案/色标及步进器上限 | `TC-06` | 已覆盖（待执行） |
| `AC-006` | `REQ-003` `level` 模式无数字三档展示、有货步进器上限恒 `100`（余量 `1` 不显示「限购 1 份」） | `TC-07` | 已覆盖（待执行） |
| `AC-007` | `REQ-003` `level` 模式超库存下单返回 `48210` 不泄余量、保错静默刷新及售罄同步 | `TC-08` | 已覆盖（待执行） |
| `AC-008` | `REQ-004` 「库存展示」脏检查离开拦截、加载失败阻断、保存刷新角标/快照与双面板无假冲突 | `TC-02`、`TC-03`、`TC-10` | 已覆盖（待执行） |
| `AC-009` | `REQ-005` 管理端商品编辑抽屉与「买家视角预览」三档联动及三级权限降级零 `403` 噪音 | `TC-09` | 已覆盖（待执行） |
| `AC-010` | `REQ-005` 中英双语完整准确及浅/深/自定义主题与三视口响应式规范 | `TC-10` | 已覆盖（待执行） |

---

## 8. 变更记录

| 日期 | 版本 | 变更内容 | 修改人 |
| --- | --- | --- | --- |
| `2026-12-06` | `0.1` | 初稿：按 `REQ-2026-044`、`DB-REQ-2026-044`、`DESIGN-REQ-2026-044` 及双仓实际实现编写 10 项端到端手工测试用例与 `AC-001`~`AC-010` 覆盖矩阵（对齐实际并发冲突码 `48205` 与 Saber 中英双语现状） | Antigravity |
