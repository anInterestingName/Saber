# 卡密多规格一对一交付、复合卡密格式与库存工作台升级测试文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 测试编号 | `TEST-REQ-2026-047` |
| 关联需求 | [REQ-2026-047](../requirements/REQ-2026-047-commerce-card-delivery-v2.md) |
| 关联数据库设计 | [DB-REQ-2026-047](../database/DB-REQ-2026-047-commerce-card-delivery-v2.md) |
| 关联详细设计 | [DESIGN-REQ-2026-047](../design/DESIGN-REQ-2026-047-commerce-card-delivery-v2.md) |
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

- **测试目标**：验证 `REQ-2026-047`（Card Delivery v2）在目标联调环境中的功能正确性、密码学一致性、多租户与零明文安全基线、并发控制及前后端交互完整性，重点覆盖：
  1. 商品（SPU）默认交付配置 + `CARD` 规格（SKU）一对一交付与格式模板覆写（`usage_button_text`、`redeem_url`、`usage_guide_mode`/`usage_guide`、`notice_mode`/`exchange_notice`、`card_format_mode`/`card_format`），以及退换策略 `refundable` 仅留商品级、商品复制完整继承；
  2. `CardFormatSpec` 结构化模板（2~8 段、分隔符 1~16 字节、必填/敏感标记）在下单时固化至 `blade_commerce_order_item` 不可变快照，买家取货工作台分项复制、防肩窥遮罩、空选填隐藏、结构化 TXT 导出与非标行无感降级原文；
  3. 重构后的三视角卡密库存工作台（卡密明细 / 导入批次 / 规格库存汇总）：单次 SQL `/inventory/sku-options` 聚合消除 N+1、商品→规格→批次→订单号→时间联动筛选、`StatusTabs` 计数、订单详情抽屉联动与 `POST /inventory/card/lookup` HMAC 盲索引精准定位（零明文、零 URL/日志泄露）；
  4. 勾选批量停用/启用/逻辑删除未售卡密、按批次/规格整批范围管控（自动跳过已售）、未售卡密逻辑删除后重导（`uq_c_card_hash_live WHERE is_deleted = 0`）与跨规格转移事务内解密重加密；
  5. 导入弹窗 `.csv`/`.txt` 解析、自定义批次来源备注、本地非标清洗助手 + 首行字段映射核对、`skip_duplicates` 与 `strict_format` 双开关及幂等重放。
- **范围内页面、接口与流程**：
  - **Saber 前端页面与组件**：
    - `/commerce/catalog`（`product.vue`、`product-editor-drawer.vue`、`product-sku-editor-list.vue`、`card-format-editor.vue`、`product-sku-expand.vue`、`product-buyer-preview.vue`）
    - `/commerce/inventory`（`inventory.vue`、`card-import-dialog.vue`、`inventory-transfer-dialog.vue`、`order-detail-drawer.vue`）
    - `/commerce/shop` & `/commerce/my-orders`（`shop.vue`、`shop-redemption-modal.vue`、`card-use-workspace.vue`、`order-detail-drawer.vue`）
  - **go-blade 后端与网关接口**：
    - 目录读写：`POST /blade-commerce/product/submit`、`POST /blade-commerce/product/onestop-submit`、`POST /blade-commerce/product/sku/submit`、`POST /blade-commerce/product/duplicate`、`GET /blade-commerce/product/list`、`GET /blade-commerce/product/detail`、`GET /blade-commerce/product/sku/list`
    - 买家端：`GET /blade-commerce/shop/products`、`GET /blade-commerce/shop/product`、`POST /blade-commerce/shop/redeem`、`GET /blade-commerce/me/order`、`GET /blade-commerce/me/deliveries`
    - 库存管控：`GET /blade-commerce/inventory/sku-options`、`GET /blade-commerce/inventory/card/list`、`GET /blade-commerce/inventory/batch/list`、`POST /blade-commerce/inventory/card/lookup`、`POST /blade-commerce/inventory/preview`、`POST /blade-commerce/inventory/import`、`POST /blade-commerce/inventory/card/batch-status`、`POST /blade-commerce/inventory/card/batch-delete`、`POST /blade-commerce/inventory/card/scope-action`、`POST /blade-commerce/inventory/card/transfer`
- **不测试内容**：
  - 后台卡密明文预览或未售卡密明文导出（属合规禁区，仅验证其不存在且维持 `******` 掩码）。
  - 退换开关 `refundable` 按 SKU 覆写（按需求已明确不支持）。
  - 存量历史订单回填结构化格式模板（历史订单保底以单行原样兼容）。
  - 后端单元测试、网关契约检查、PG 18 迁移集成测试及前端单测/静态审计/构建门禁已由双仓自动化脚本单独验收，本文档聚焦目标联调环境手工端到端验收。
- **实现契约核对说明**：
  - **数据库迁移编号**：合入 `develop` 后实际增量迁移为 `000027_commerce_card_delivery_v2.up.sql`（避让 `REQ-2026-046` 的 `000026`；0 外键、0 业务 `CHECK`、0 触发器、0 生成列），已通过 PG 18 实库空库与升级一致性和架构红线校验。
  - **批量与转移返回体**：`BatchSetCardStatus`、`BatchDeleteCards`、`BatchOperateCardsByScope` 与 `TransferCards` 均统一返回 `BatchCardOperationResult`（含 `succeeded_count`、`skipped_count`、`skipped_sold_count`、`failed_count`、`transfer_batch_id`、`failures` 等）。
  - **语种范围**：Saber 当前启用 `zh-cn` 与 `en` 双语（历史 `ja` 自动回退至 `zh-cn`）。

---

## 3. 测试环境

| 项目 | 内容 |
| --- | --- |
| 前端版本 / 提交 | 待执行（部署包含 `REQ-2026-047` `FE-01`~`FE-06` 的 `Saber` 构建产物并登记提交号） |
| 后端版本 / 提交 | 待执行（部署包含 `REQ-2026-047` `BE-01`~`BE-06`、`000027` 迁移与更新后 `openapi.yaml`/`policies.json` 的 `go-blade` 服务并登记提交号） |
| 测试地址 | 待准备（隔离联调环境访问地址，严禁记录本机私有地址或生产地址） |
| 浏览器 | 待执行（现代 Chromium/Firefox/Edge，开启 DevTools Network & Console，验证 `1440px`/`1024px`/`375px` 视口） |
| 测试账号 | 仅记录代号与最低权限（严禁记录密码、Token 或密钥）：<br/>• `OPS-CARD-FULL`：`commerce:catalog:view`、`commerce:catalog:edit`、`commerce:catalog:publish`、`commerce:inventory:view`、`commerce:inventory:import`、`commerce:inventory:edit`、`commerce:order:view`<br/>• `OPS-INV-VIEW`：`commerce:inventory:view`（无 `inventory:edit`、`inventory:import` 与 `catalog:view`）<br/>• `BUYER-A`：`commerce:shop:view`、`commerce:shop:redeem`、`commerce:me:orders`、`commerce:me:delivery`（测试积分余额 ≥ `10,000`）<br/>• `TENANT-B-OPS`（跨租户隔离验证账号，归属另一租户）：`commerce:inventory:view` |
| 测试数据 | • PostgreSQL 已迁移至 `000027_commerce_card_delivery_v2.up.sql`。<br/>• 测试商品与备注统一使用唯一前缀 `CARD_V2_TEST_`：<br/>  1) 多规格卡密商品 `CARD_V2_TEST_GIFT`（SPU 默认 `redeem_url = https://default.example.com/redeem`，SKU-A 覆写为 `https://us.example.com/redeem` 及 `custom` 使用说明与 `override` 须知，SKU-B 留空继承商品默认）；<br/>  2) 复合卡密商品 `CARD_V2_TEST_BUNDLE`（结构化模板 `账号[必填]----密码[必填,敏感]----辅助邮箱[选填]----2FA密钥[选填,敏感]`）；<br/>  3) 非卡密对照商品 `CARD_V2_TEST_FILE`（`FILE` 类型）。<br/>• **清理要求**：验收结束仅下架/停用并逻辑删除测试未售卡密及前缀 `CARD_V2_TEST_` 草稿；已成交订单与账本记录按审计规范保留不物理删除。 |

---

## 4. 测试用例

> 结果只能填写：`未执行`、`通过`、`失败`、`阻塞`或`不适用`。执行时须开启浏览器 DevTools（Console 与 Network 面板）同步核验请求载荷、响应字段与控制台状态。

### TC-01 SPU 默认配置与 SKU 一对一交付覆写及 `refundable` 商品级统一

- 优先级：P0
- 关联验收标准：`AC-001`、`BR-001`、`BR-002`
- 模块与页面入口：`/commerce/catalog`（`product-editor-drawer.vue`、`product-sku-editor-list.vue`）
- 依赖与执行方式：独立；手工
- 前置条件：以 `OPS-CARD-FULL` 登录测试租户。
- 测试步骤：
  1. 新建多规格 `CARD` 商品 `CARD_V2_TEST_GIFT`，确认「支持退换（`refundable`）」仅在商品基本信息区展示，各 SKU 卡片内无退换覆写开关；设置商品默认主按钮文案「去官网激活」、兑换地址 `https://default.example.com/redeem`、使用说明 2 步及平台默认兑换须知。
  2. 为 `SKU-A（美区）` 独立覆写主按钮文案「激活美区卡」、兑换地址 `https://us.example.com/redeem`、选择 `custom` 使用说明并填写独立步骤、选择 `prepend` 兑换须知并填写前置条款；`SKU-B（港区）` 保持留空与 `inherit` 模式。保存为草稿并刷新查看 `GET /blade-commerce/product/detail`。
  3. 再次编辑商品，将 SPU 默认兑换地址改为 `https://default-v2.example.com/redeem` 并保存，重新拉取详情；再在 `SKU-A` 点击「从商品默认复制全部」与「恢复继承默认」验证快捷按钮。
- 预期结果：
  1. `GET /product/detail` 返回 `SKU-A` 的 `effective_redeem_url` 为 `https://us.example.com/redeem`、`SKU-B` 为 `https://default.example.com/redeem`；修改 SPU 默认地址后，`SKU-B` 立即变为 `https://default-v2.example.com/redeem`，`SKU-A` 仍保持 `https://us.example.com/redeem`。
  2. 提交请求体 `skus[]` 中不存在 `refundable` 字段，商品级 `refundable` 正常保存。
  3. 快捷复制与恢复继承按钮行为准确，Console 零报错。
- 证据要求：保存 `GET /product/detail` 响应截图及 SKU 一对一配置抽屉截图。
- 清理要求：保留 `CARD_V2_TEST_GIFT` 供后续用例复用，全部测试完成后下架。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-02 非法交付地址、`CardFormatSpec` 越界与非 `CARD` 商品传卡密配置拦截 `400`

- 优先级：P0
- 关联验收标准：`AC-002`、`BR-003`、`EX-005`
- 模块与页面入口：`/commerce/catalog`（`card-format-editor.vue`、`product-editor-drawer.vue`）、`POST /blade-commerce/product/onestop-submit`、`POST /blade-commerce/product/sku/submit`
- 依赖与执行方式：独立；手工
- 前置条件：以 `OPS-CARD-FULL` 登录；存在 `CARD_V2_TEST_GIFT` 与 `CARD_V2_TEST_FILE`。
- 测试步骤：
  1. 在编辑工作台尝试将 `SKU-A` 兑换地址输入 `javascript:alert(1)` 或超过 500 字节 URL，观察前端校验；再在格式编辑器尝试仅保留 1 个字段、或删除全部必填勾选、或配置重复字段名、或清空分隔符，观察即时告警。
  2. 通过接口调试工具向 `POST /blade-commerce/product/sku/submit` 提交非法 `redeem_url: "javascript:alert(1)"`，以及向 `CARD_V2_TEST_FILE` 的 `FILE` 规格提交非空 `redeem_url` 与结构化 `card_format`。
- 预期结果：
  1. 前端表单与 `card-format-editor.vue` 立即提示具体错误并阻止无效保存。
  2. 网关/领域层严格拒绝返回 HTTP `400`，数据库未写入脏配置；Console 无未捕获异常。
- 证据要求：保存前端格式校验提示截图与 `400` 响应截图。
- 清理要求：恢复合法编辑状态或取消弹窗。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-03 `DuplicateProduct` 复制多规格商品完整继承各 SKU 独立交付配置

- 优先级：P1
- 关联验收标准：`AC-003`
- 模块与页面入口：`/commerce/catalog`（`product.vue`、「复制为草稿」）
- 依赖与执行方式：依赖 `TC-01` 创建的 `CARD_V2_TEST_GIFT`；手工
- 前置条件：`CARD_V2_TEST_GIFT` 包含至少 2 个差异化配置的 `CARD` SKU。
- 测试步骤：
  1. 在商品列表对 `CARD_V2_TEST_GIFT` 点击「复制为草稿」，输入新名称 `CARD_V2_TEST_GIFT_COPY` 并确认。
  2. 打开生成的新草稿商品编辑抽屉并展开各 SKU 配置，核对 `redeem_url`、`usage_button_text`、`usage_guide_mode`/`usage_guide`、`notice_mode`/`exchange_notice`、`card_format_mode`/`card_format` 与商品级 `refundable`。
- 预期结果：
  1. 新草稿状态为草稿（`status = 1`），`SKU-A` 与 `SKU-B` 完整保留各自独立的交付配置、模式与卡密格式模板。
  2. `refundable` 仅随商品级复制，SKU 无退换覆写字段；库存计数为 `0`（不复制原卡密库存）。
- 证据要求：保存新草稿编辑抽屉及 `GET /product/detail` 响应截图。
- 清理要求：测试结束后删除草稿副本 `CARD_V2_TEST_GIFT_COPY`。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-04 买家兑换弹窗多规格切换联动、下单不可变快照与敏感字段遮罩

- 优先级：P0
- 关联验收标准：`AC-004`、`BR-001`
- 模块与页面入口：`/commerce/shop`（`shop-redemption-modal.vue`、`card-use-workspace.vue`）、`/commerce/my-orders`
- 依赖与执行方式：依赖 `CARD_V2_TEST_BUNDLE` 已上架且有 ≥ 2 张结构化卡密库存；手工
- 前置条件：`CARD_V2_TEST_BUNDLE` 配置结构化模板 `账号(必填,非敏感)----密码(必填,敏感)----辅助邮箱(选填,非敏感)----2FA密钥(选填,敏感)`，SKU1 与 SKU2 分别绑定不同 `effective_redeem_url` 与 `effective_usage_guide`；以 `BUYER-A` 登录。
- 测试步骤：
  1. `BUYER-A` 在 `/commerce/shop` 打开 `CARD_V2_TEST_BUNDLE` 兑换弹窗，在规格胶囊间来回切换 SKU1 与 SKU2，核对「使用说明」「兑换须知」「卡密格式摘要」与兑换入口联动更新。
  2. 选择 SKU1 兑换 1 份（卡密：`u1@test.com----Pass123----rec@test.com----TOTP88`），进入立即使用工作台，开启/关闭「隐藏卡密」开关，并分别点击各字段的独立复制按钮。
  3. 切回 `OPS-CARD-FULL` 修改 SKU1 的 `redeem_url`、`usage_guide` 与 `card_format`（如改为 2 段 `卡号----卡密`）并保存；随后切回 `BUYER-A` 在 `/commerce/my-orders` 重新打开刚才的订单详情抽屉与取货工作台。
- 预期结果：
  1. 切换 SKU 时弹窗右侧交付说明与兑换入口实时刷新为对应规格 `effective_*`，不显示跨规格错配链接。
  2. 取货工作台正确拆分为 4 张分项复制卡片，开启「隐藏卡密」时仅「密码」与「2FA密钥」显示掩码占位符，「账号」与「辅助邮箱」保持明文可见；点击「复制密码」成功复制 `Pass123`。
  3. 修改 SKU1 后，历史订单详情 `GET /me/order` 仍保留成交瞬间的旧 `redeem_url`、旧 `usage_guide` 与旧 4 段 `card_format` 快照，取货仍按 4 段正确拆分。
- 证据要求：保存规格切换对比截图、开启敏感遮罩截图与改模板后历史订单仍按旧模板拆分截图。
- 清理要求：保留订单留痕（测试前缀商品随后下架）。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-05 买家缺选填段隐藏空栏、非标卡密无感降级原文与结构化 TXT 导出

- 优先级：P0
- 关联验收标准：`AC-005`、`EX-006`
- 模块与页面入口：`/commerce/my-orders`（`card-use-workspace.vue`）
- 依赖与执行方式：依赖向同一 4 段结构化 SKU 以「宽松模式」导入 1 条缺选填段卡（`u2@test.com----Pass456--------`）与 1 条非标行（`LEGACY_RAW_TOKEN_NO_DELIM_999`）并由 `BUYER-A` 一次购买 2 份；手工
- 前置条件：`BUYER-A` 持有包含上述 2 份卡密的订单。
- 测试步骤：
  1. `BUYER-A` 打开该订单的「使用卡密」工作台。
  2. 核对第 1 份（缺选填段）与第 2 份（非标行）的卡片展示、降级提示、复制行为，以及点击「导出 TXT」下载并查看文件内容。
- 预期结果：
  1. 第 1 份仅渲染「账号」与「密码」2 个分项卡片，自动隐藏空的「辅助邮箱」「2FA密钥」栏，各字段可独立复制。
  2. 第 2 份不报错、**绝不截断**，自动降级为整行原文卡片展示完整 `LEGACY_RAW_TOKEN_NO_DELIM_999` 并附非标原因提示与「复制整条」按钮。
  3. 导出的 `.txt` 文件中，第 1 份按缩进 `字段名: 值` 分行排版，第 2 份保留完整原文；Console 零报错。
- 证据要求：保存取货弹窗截图（同屏体现分项卡片与降级原文卡片）及导出的 `.txt` 脱敏片段截图。
- 清理要求：无。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-06 单次 `/inventory/sku-options` 聚合消除 N+1 与商品展开行直达库存

- 优先级：P0
- 关联验收标准：`AC-006`
- 模块与页面入口：`/commerce/catalog`（`product-sku-expand.vue`）、`/commerce/inventory`（`inventory.vue`、`card-import-dialog.vue`）
- 依赖与执行方式：独立；手工
- 前置条件：以 `OPS-CARD-FULL` 登录，租户内存在 ≥ 3 个 `CARD` 商品与多个 SKU。
- 测试步骤：
  1. 在 `/commerce/catalog` 展开 `CARD_V2_TEST_GIFT` 行，核对各 SKU 行的独立地址/继承默认徽标与格式徽标，点击其中 `SKU-A` 的「查看库存」。
  2. 跳转进入 `/commerce/inventory` 后打开 DevTools Network 面板，检查初始化请求列表并切至「规格库存汇总」Tab；再点击「导入卡密」打开全局补货弹窗，检查 Network 请求列表。
  3. 在「规格库存汇总」Tab 开启「仅看缺货 / 低库存」开关，并分别点击「快速补货」与「编辑规格」。
- 预期结果：
  1. 展开行点击「查看库存」直达 `/commerce/inventory?sku_id=...`，自动回填商品与规格筛选并加载该 SKU 明细。
  2. 进入库存页与打开全局导入弹窗均**仅调用 `GET /blade-commerce/inventory/sku-options`** 即可渲染全部商品→规格分组选项、生效格式摘要与库存看板，**零 N+1 `GET /product/detail` 请求**。
  3. 点击「编辑规格」跳转 `/commerce/catalog?editProductId=...&skuId=...` 并自动打开对应商品编辑抽屉。
- 证据要求：保存 Network 面板截图（仅见单次 `/inventory/sku-options`，无批量 `/product/detail`）与规格汇总看板截图。
- 清理要求：无。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-07 卡密明细联动筛选、`StatusTabs` 计数同步与已售订单抽屉滑出

- 优先级：P0
- 关联验收标准：`AC-007`
- 模块与页面入口：`/commerce/inventory`（`inventory.vue`、`order-detail-drawer.vue`）
- 依赖与执行方式：依赖 `TC-04` 已有至少 1 张已售卡密与若干可售/停用卡密；手工
- 前置条件：以 `OPS-CARD-FULL` 登录 `/commerce/inventory`。
- 测试步骤：
  1. 在筛选栏先选商品 `CARD_V2_TEST_BUNDLE`，验证「所属规格」下拉联动仅展示该商品下 SKU；再选具体 SKU 与批次、或输入 `TC-04` 订单号、或选择入库时间范围点击查询。
  2. 在顶部 `StatusTabs` 切换「全部 / 可售 / 已售 / 已停用」，核对列表记录与各 Tab 角标数量。
  3. 切至「已售」Tab，点击列表中的关联订单号（或行操作「查看订单快照」），查看滑出的订单详情抽屉。
- 预期结果：
  1. 商品→规格→批次联动准确，`StatusTabs` 动态显示准确计数且忽略当前状态 Tab 过滤的全局分布。
  2. 按订单号与时间范围查询精确命中对应记录。
  3. 点击订单号正常滑出 `order-detail-drawer.vue`，展示商品/规格/退换规则/成交快照格式模板及使用留痕，且**管理端全程无卡密明文**。
- 证据要求：保存联动筛选 + `StatusTabs` 截图及订单快照抽屉截图。
- 清理要求：无。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-08 `POST /inventory/card/lookup` 盲索引精准定位与零明文/零日志安全边界

- 优先级：P0
- 关联验收标准：`AC-008`、`BR-006`、`BR-008`、`EX-007`
- 模块与页面入口：`/commerce/inventory`（`POST /blade-commerce/inventory/card/lookup`）
- 依赖与执行方式：依赖 `TC-04` 已售卡密与一张未售可售卡密；手工
- 前置条件：以 `OPS-CARD-FULL` 登录；另准备跨租户账号 `TENANT-B-OPS`。
- 测试步骤：
  1. 在「卡密原文反查」输入框粘贴 `TC-04` 已售复合卡密完整原文 `u1@test.com----Pass123----rec@test.com----TOTP88`，点击「反查定位」，检查页面结果、浏览器地址栏 URL 与 DevTools Network 请求/响应体。
  2. 输入一个不存在的串号（或已被逻辑删除的卡密原文）再次反查。
  3. 验证 `GET /blade-commerce/inventory/card/lookup?card_content=...` 是否被网关拒绝，并使用 `TENANT-B-OPS` 尝试反查租户 A 的卡密原文。
  4. 检查网关与 Commerce 服务端日志（若测试环境可查）确认无 `card_content` 明文落盘。
- 预期结果：
  1. 步骤 1 仅发起 `POST /blade-commerce/inventory/card/lookup`（JSON 请求体），精准命中该已售卡记录及订单号，列表 `masked_content` 仍固定为 `******`，浏览器地址栏与路由 Query 绝不包含卡密原文。
  2. 步骤 2 返回空列表并展示中性提示「未找到匹配该卡密的有效库存记录」。
  3. `GET` 请求被拒返回 `405`，跨租户 `TENANT-B-OPS` 反查返回空列表（零跨租户泄露）；服务端与审计日志无明文。
- 证据要求：保存 `POST /card/lookup` Network 载荷与响应（`******`）截图及地址栏无敏感参数截图。
- 清理要求：点击「清空反查」。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-09 勾选批量停用/启用/逻辑删除与已售卡密硬保护

- 优先级：P0
- 关联验收标准：`AC-009`、`BR-004`
- 模块与页面入口：`/commerce/inventory`（`POST /inventory/card/batch-status`、`POST /inventory/card/batch-delete`）
- 依赖与执行方式：依赖测试 SKU 下有 ≥ 5 张未售可售/停用卡密与 ≥ 1 张已售卡密；手工
- 前置条件：以 `OPS-CARD-FULL` 登录 `/commerce/inventory`。
- 测试步骤：
  1. 在卡密明细表验证已售卡（`status = 2`）复选框处于禁用不可选状态；勾选 3 张可售卡，点击顶部批量栏「批量停用」并确认。
  2. 勾选刚停用的 3 张卡点击「批量启用」并确认；再勾选其中 2 张未售卡点击「批量删除未售」，阅读强确认提示并确认。
  3. 负向安全校验：使用接口工具构造包含已售卡密 ID 的请求发送至 `POST /blade-commerce/inventory/card/batch-delete` 与 `POST /blade-commerce/inventory/card/batch-status`。
- 预期结果：
  1. 批量停用/启用/删除均准确执行并实时刷新列表、顶部 `StatusTabs` 与规格可售库存。
  2. 强确认弹窗提示删后可重新导入、已售卡密受保护不可删。
  3. 接口篡改传入已售卡密 ID 时，服务端硬性拦截跳过或拒绝，`status = 2` 记录在数据库中完好无损。
- 证据要求：保存批量操作结果提示截图及已售卡保护负向接口响应截图。
- 清理要求：无。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-10 按批次与按规格整批范围操作（`BatchOperateCardsByScope` 自动跳过已售）

- 优先级：P0
- 关联验收标准：`AC-010`、`BR-004`、`EX-001`
- 模块与页面入口：`/commerce/inventory`（「导入批次」Tab 与「规格库存汇总」Tab）
- 依赖与执行方式：依赖准备 1 个测试批次（含 3 张可售、2 张已售、1 张已停用）与 1 个含已停用卡密的测试 SKU；手工
- 前置条件：以 `OPS-CARD-FULL` 登录。
- 测试步骤：
  1. 在「导入批次」Tab 核对该批次的 `可售 / 已售 / 已停用` 占比条，依次对整批执行「整批停用可售」「整批启用停用」，观察计数变化。
  2. 点击该批次的「清理未售废卡」并确认，检查提示文案与批次剩余卡密。
  3. 在「规格库存汇总」Tab 对含已停用卡密的 SKU 执行「清理已停用卡密」并确认。
- 预期结果：
  1. 批次「清理未售废卡」精准逻辑删除全部未售（可售 + 已停用）卡密，**2 张已售卡密完整保留**，Toast 明确提示处理数量与跳过已售卡密数量（`skipped_sold_count = 2`）。
  2. 按规格「清理已停用卡密」仅删除 `status = 3` 卡密，可售与已售卡密均不受影响。
- 证据要求：保存批次占比条截图、清理前后计数对比截图及 `POST /scope-action` 响应截图。
- 清理要求：无。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-11 未售卡密逻辑删除后允许同明文重导，已售卡密仍严格防重

- 优先级：P0
- 关联验收标准：`AC-011`、`BR-005`
- 模块与页面入口：`/commerce/inventory`（`uq_c_card_hash_live WHERE is_deleted = 0`）
- 依赖与执行方式：独立；手工
- 前置条件：准备 1 张已知明文的未售卡密 `CARD_V2_REIMPORT_01` 与 1 张已售卡密 `CARD_V2_SOLD_01`（均位于同一 SKU）。
- 测试步骤：
  1. 在库存明细选中 `CARD_V2_REIMPORT_01` 并执行逻辑删除。
  2. 打开导入弹窗选中同一 SKU，分别输入 `CARD_V2_REIMPORT_01`（关闭跳重）预览并确认入库；再输入 `CARD_V2_SOLD_01`（关闭跳重）执行预览。
- 预期结果：
  1. 已逻辑删除的未售卡 `CARD_V2_REIMPORT_01` 预览通过并重新入库成功（`uq_c_card_hash_live` 仅约束 `is_deleted = 0`）。
  2. 已售卡 `CARD_V2_SOLD_01` 在预览阶段仍被 `EXISTS` 严格拦截，阻止重复导入。
- 证据要求：保存重导成功批次截图及已售卡报 `EXISTS` 截图。
- 清理要求：测试结束后删除 `CARD_V2_REIMPORT_01` 测试未售卡。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-12 跨规格转移未售卡密（事务内重加密）与目标 SKU 取货解密验证

- 优先级：P0
- 关联验收标准：`AC-012`、`BR-007`、`EX-004`
- 模块与页面入口：`/commerce/inventory`（`inventory-transfer-dialog.vue`、`POST /inventory/card/transfer`）、`/commerce/shop`
- 依赖与执行方式：依赖源规格 `SKU-SRC`（3 张已知明文未售卡）与目标规格 `SKU-DST`（可属同一或另一 `CARD` 商品）；手工
- 前置条件：以 `OPS-CARD-FULL` 与 `BUYER-A` 分端准备。
- 测试步骤：
  1. `OPS-CARD-FULL` 在库存明细勾选 `SKU-SRC` 的 3 张未售卡密，点击「转移到其他规格」，选择 `SKU-DST` 并填写备注 `CARD_V2_TEST_转移测试`，点击「确认转移」。
  2. 核对 `SKU-SRC` 可售减少 3、`SKU-DST` 可售增加 3，且批次列表新增对应转移审计批次。
  3. 负向冲突：若 `SKU-DST` 已存在同明文活跃卡密，尝试转移相同明文至 `SKU-DST`。
  4. `BUYER-A` 在商城购买 1 份 `SKU-DST` 并进入取货工作台查看明文。
- 预期结果：
  1. 转移接口返回 `succeeded_count = 3` 与新 `transfer_batch_id`，两规格库存实时增减一致。
  2. 存在目标重复卡密时事务拒绝并保持原规格数据不变。
  3. `BUYER-A` 购买 `SKU-DST` 后可正常以目标 `product_id + sku_id` 完成 AES-GCM AAD 认证解密并看到准确卡密内容。
- 证据要求：保存转移弹窗截图、转移后双规格库存对比截图及买家购买 `SKU-DST` 取货解密截图。
- 清理要求：清理剩余测试未售卡。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-13 导入 `skip_duplicates` 自动跳重与零有效拦截及幂等 `uncertain` 重放

- 优先级：P0
- 关联验收标准：`AC-013`、`EX-003`
- 模块与页面入口：`/commerce/inventory`（`card-import-dialog.vue`）
- 依赖与执行方式：依赖目标 SKU 库中已存在 1 条活跃卡密 `EXIST-001`；手工
- 前置条件：以 `OPS-CARD-FULL` 登录。
- 测试步骤：
  1. 打开导入弹窗，输入 5 行：`NEW-001`、`NEW-002`、`NEW-001`（批内重复）、`EXIST-001`（库中已存在）、`NEW-003`，填写 `source_name` 为 `CARD_V2_TEST_跳重测试`。
  2. 先关闭「自动过滤批内重复及库中已存在卡密」开关点击「预览校验」，观察报错明细。
  3. 再开启「自动过滤批内重复及库中已存在卡密」开关重新预览并确认入库。
  4. 边界验证：仅输入 `EXIST-001` 并开启跳重点击预览；另模拟断网触发确认入库 `uncertain` 后恢复网络点击「重新确认上次提交」。
- 预期结果：
  1. 关闭跳重时拦截 `DUPLICATE` 与 `EXISTS`，错误行仅显示 `******`（零明文回显）。
  2. 开启跳重时返回 `count = 5`、`accepted_count = 3`、`skipped_duplicate_count = 1`、`skipped_exists_count = 1`，确认后成功入库 3 条。
  3. 过滤后有效条数为 `0` 时 `valid = false`、禁用确认按钮并提示可入库条数为 0；`uncertain` 恢复点击重试复用原 `request_id` 与 `preview_digest`，仅入库一次不重复。
- 证据要求：保存关闭/开启跳重对比截图与统计标签条截图。
- 清理要求：测试后清理 `NEW-001/002/003` 未售卡密。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-14 `.txt`/`.csv` 导入、本地清洗助手、首行映射核对与严格/宽松模式切换

- 优先级：P0
- 关联验收标准：`AC-014`、`EX-002`
- 模块与页面入口：`/commerce/inventory`（`card-import-dialog.vue`）
- 依赖与执行方式：依赖 `CARD_V2_TEST_BUNDLE`（结构化 4 段模板 `----`）；手工
- 前置条件：以 `OPS-CARD-FULL` 登录；准备包含 `1. 账号:a1@t.com | 密码:p1 | 辅助邮箱:b1@t.com` 的 `.txt` 文件与含非标单行 `BAD-LINE-NO-DELIM` 的测试数据。
- 测试步骤：
  1. 打开导入弹窗选择 `CARD_V2_TEST_BUNDLE`，上传 `.txt` 文件或粘贴上述杂乱文本，展开「非标货源本地清洗助手」。
  2. 选择源分隔符 `|` 点击「替换为标准分隔符」，再点击「清理行首序号与键值前缀」，实时检查下方「首行字段映射核对」各段对应关系（亦测试空行分隔多行块合并功能）。
  3. 加入一条非标行 `BAD-LINE-NO-DELIM`，在「严格匹配模板」模式下点击预览；再切换为「宽松放行」重新预览并确认入库。
- 预期结果：
  1. `.txt` 文件正确逐行解析；清洗后文本转为 `a1@t.com----p1----b1@t.com`，首行字段映射卡片准确显示「账号 / 密码 / 辅助邮箱」匹配且标记绿勾。
  2. 严格模式拦截非标行并报 `FORMAT_MISMATCH` 与准确行号（零明文回显）；宽松模式预览通过并提示 `relaxed_fallback_count = 1`，入库后买家端自动降级完整原文展示。
- 证据要求：保存清洗前后与首行映射截图，以及严格模式报错和宽松模式通过截图。
- 清理要求：清理测试导入的未售卡密。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-15 后台零明文防线巡检、中英双语切换与三主题/三视口响应式核验

- 优先级：P1
- 关联验收标准：`BR-008`（及 `Saber/AGENTS.md §6/§8`）
- 模块与页面入口：`/commerce/catalog`、`/commerce/inventory`、`/commerce/shop`、`/commerce/my-orders`
- 依赖与执行方式：独立；手工
- 前置条件：具备 `OPS-CARD-FULL`、`OPS-INV-VIEW` 与 `BUYER-A`。
- 测试步骤：
  1. 检查 `OPS-INV-VIEW`（仅 `inventory:view`）访问 `/commerce/inventory`：确认隐藏批量停启删/转移/整批清理与导入按钮，保留只读查看与盲索引反查。
  2. 在全部后台卡密列表、批次列表、导入错误表与订单详情抽屉的 Network JSON 响应中搜索测试卡密明文片段。
  3. 切换顶栏语言「English (`en`)」与「简体中文 (`zh-cn`)」，切换浅色 / 深色（`html.dark`） / 自定义主色主题，并在 `1440px`、`1024px`、`375px` 视口下巡检工作台、`card-format-editor`、`card-import-dialog` 与 `card-use-workspace`。
- 预期结果：
  1. `OPS-INV-VIEW` 权限降级清晰，写按钮全部隐藏，无未授权报错；后台所有接口响应与页面**彻底不含任何可逆卡密明文**。
  2. 中英双语下所有新增文案、校验提示、批量确认与清洗助手无缺失 Key、无占位符错乱、无硬编码中文残留。
  3. 三主题对比度清晰，三视口下表单弹窗头部/底部固定、表格横向可滚动且核心操作均可达，Console 零报错。
- 证据要求：保存英文深色模式库存工作台与格式编辑器截图、`375px` 移动端弹窗截图。
- 清理要求：恢复默认中文与浅色主题，清理所有 `CARD_V2_TEST_` 未售数据并下架测试商品。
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
| 用例总数 | 15 |
| 通过 | 0 |
| 失败 | 0 |
| 阻塞 | 0 |
| 不适用 | 0 |
| 未执行 | 15 |

### 测试结论

- **结论**：待执行
- **未完成项**：全部 15 项运行环境端到端手工验收用例（`TC-01` ~ `TC-15`）尚未在目标联调环境执行。
- **遗留风险**：
  - 本需求依赖 PostgreSQL 执行 `000027_commerce_card_delivery_v2.up.sql`、`services/commerce`、`services/gateway`（含更新后 `openapi.yaml` 与 `policies.json`）与 `Saber` 同步发布；若未按序发布，新接口（`/inventory/sku-options`、`POST /inventory/card/lookup`、批量/范围/转移及 SKU 覆写字段）将不可用。
  - 若存量业务存在以旧 `plain` 模式导入的非标卡密且后续被运营调整为 `structured` 模板，买家端依赖 `parseCardContent` 降级逻辑保底展示完整原文，需在实际环境重点复核 `TC-05`。
- **说明**：双仓工程自动化门禁已随开发工单全部通过——`go-blade`（`BE-01`~`BE-06`：`check-proto.ps1`、`check.ps1` 全仓 10 模块及三项契约门禁、真实 PostgreSQL 18 `schema` 与 `server` 集成测试零跳过全通过）与 `Saber`（`FE-01`~`FE-06`：`commerce-admin.test.mjs`、`type-check`、`style-audit`、`i18n-audit`、`test:i18n`、`build`）；待目标联调环境部署后按本测试文档逐项手工执行并登记结果与证据。

---

## 7. 验收标准覆盖矩阵

| 验收标准 / 规则 | 需求说明摘要 | 覆盖用例 | 覆盖状态 |
| --- | --- | --- | --- |
| `AC-001` / `BR-001` / `BR-002` | SPU 默认 + SKU 一对一覆写继承，修改 SPU 实时同步未覆写 SKU；`refundable` 保持商品级 | `TC-01` | 已覆盖（待执行） |
| `AC-002` / `BR-003` / `EX-005` | 非法 `redeem_url`、`CardFormatSpec` 越界及非 `CARD` 商品传卡密配置拦截 `400` | `TC-02` | 已覆盖（待执行） |
| `AC-003` | `DuplicateProduct` 复制多规格商品完整继承各 SKU 独立交付与格式模板 | `TC-03` | 已覆盖（待执行） |
| `AC-004` | 买家弹窗切换 SKU 联动、下单不可变快照及修改 SKU 后历史单保留与敏感遮罩 | `TC-04` | 已覆盖（待执行） |
| `AC-005` / `EX-006` | 缺选填段隐藏空栏分项复制、非标行无感降级完整原文与结构化 TXT 导出 | `TC-05` | 已覆盖（待执行） |
| `AC-006` | 单次 `/inventory/sku-options` 聚合消除 N+1，商品展开行直达库存，规格看板跳转编辑 | `TC-06` | 已覆盖（待执行） |
| `AC-007` | 商品/规格/批次/订单号/时间联动筛选、`StatusTabs` 分布与已售订单抽屉联动 | `TC-07` | 已覆盖（待执行） |
| `AC-008` / `BR-006` / `EX-007` | `POST /inventory/card/lookup` 盲索引定位、空结果提示、拒 `GET` 与零明文/零日志泄露 | `TC-08` | 已覆盖（待执行） |
| `AC-009` / `BR-004` | 勾选批量停启/逻辑删除未售卡密（≤200）与已售卡密硬性拦截保护 | `TC-09` | 已覆盖（待执行） |
| `AC-010` / `EX-001` | `BatchOperateCardsByScope` 整批停启/清理未售与已停用（自动跳过已售并准确计数） | `TC-10` | 已覆盖（待执行） |
| `AC-011` / `BR-005` | 未售卡密逻辑删除后从 `uq_c_card_hash_live` 释放支持重导；已售卡密仍报 `EXISTS` | `TC-11` | 已覆盖（待执行） |
| `AC-012` / `BR-007` / `EX-004` | 跨规格转移事务内校验解密、目标查重与目标 AAD 重加密，买家取货正常解密 | `TC-12` | 已覆盖（待执行） |
| `AC-013` / `EX-003` | `skip_duplicates` 关闭拦截 / 开启跳重统计 / 过滤后为 `0` 阻断与 `uncertain` 重放 | `TC-13` | 已覆盖（待执行） |
| `AC-014` / `EX-002` | `.csv`/`.txt`、本地清洗助手、首行映射与 `strict_format` 严格(`FORMAT_MISMATCH`) vs 宽松 | `TC-14` | 已覆盖（待执行） |
| `BR-008` / 前端工程基线 | 后台全链路零明文、权限降级、中英双语与三主题/三视口响应式规范 | `TC-15` | 已覆盖（待执行） |

---

## 8. 变更记录

| 日期 | 版本 | 变更内容 | 修改人 |
| --- | --- | --- | --- |
| `2026-12-06` | `0.1` | 初稿：依据 `REQ-2026-047`、`DB-REQ-2026-047`、`DESIGN-REQ-2026-047` 与双仓实际实现建立 15 项端到端手工测试用例与 `AC-001`~`AC-014` 全覆盖矩阵 | Antigravity |
