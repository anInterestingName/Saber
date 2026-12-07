# 商城规格独立配图、4:3 大图货架与全页商品编辑工作台重构测试文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 测试编号 | `TEST-REQ-2026-049` |
| 关联需求 | [REQ-2026-049](../requirements/REQ-2026-049-commerce-sku-cover-and-storefront-ux.md) |
| 关联数据库设计 | [DB-REQ-2026-049](../database/DB-REQ-2026-049-commerce-sku-cover-and-storefront-ux.md) |
| 关联详细设计 | [DESIGN-REQ-2026-049](../design/DESIGN-REQ-2026-049-commerce-sku-cover-and-storefront-ux.md) |
| 需求索引 | [需求索引](../requirements-index.md) |
| 测试负责人 | 待指定 |
| 文档状态 | 待执行 |
| 测试日期 | 待执行 |
| 文档版本 | `0.1` |
| 创建日期 | `2026-12-07` |
| 最后更新日期 | `2026-12-07` |
| 前后端版本 / 提交 | 待执行（联调环境执行时登记实际 `go-blade` 与 `Saber` 提交号） |

---

## 2. 测试范围

- **测试目标**：验证 `REQ-2026-049` 在目标联调环境中的端到端业务功能、兼容性、权限与多租户边界、并发 CAS 保护、4:3 视觉规范、多视口响应式、深浅主题与中英双语一致性，重点覆盖：
  1. 商品（SPU）默认主图 + 规格（SKU）独立封面配图与 `effective_cover_url` 回退继承，清除专属图恢复继承、列表行内调价/启停保留 SKU 封面、复制草稿同步继承及事务外去重附件校验；
  2. 余额兑换与在线直付/混合支付双链路下单时固化订单项封面快照，商品/规格后续改图或删图不影响历史订单视觉还原，同时验证 `GetShopCover` 扩展至 6 项 `ANY` 权限后的订单/设置读图放行与越权拦截；
  3. 租户级货架展示模式（`flat` 缺省默认兼容老习惯 vs `grouped` 按商品聚合）在商城设置中心（`?section=general-shelf`）的读写、双栏 4:3 实时对照预览、三面板 `lock_version` 静默同步与正交 `48205` CAS 并发控制；
  4. 买家端 4:3 大图货架（`flat` 按规格平铺、`grouped` 按商品聚合与 4 个微缩图切换 / `+N` 收口、三品类无图语义渐变兜底）及选购弹窗方案 A（上选购、下通栏「商品详情 / 使用指引 / 兑换须知」三页签）；
  5. 管理端 URL Query 驱动全页双栏商品编辑工作台（`/commerce/catalog?view=create` / `?view=editor&id=...`、历史 `?editProductId=...&skuId=...` 自动规整、横向 SKU 配图矩阵、只读态展开查看、未保存离开拦截与卡片网格覆盖统计）。
- **范围内页面、接口与流程**：
  - **Saber 前端页面与组件**：
    - `/commerce/catalog`（`catalog.vue`、`product.vue`、`product-editor-workbench.vue`、`product-sku-editor-list.vue`、`product-card-grid.vue`、`product-sku-expand.vue`、`product-buyer-preview.vue`、`product-preview-dialog.vue`、`product-cover-thumb.vue`）
    - `/commerce/settings`（`settings.vue`、`settingsNavigation.ts`、`commerce-settings-rail.vue`、`commerce-shelf-display.vue`、`commerce-exchange-policy.vue`、`commerce-stock-display.vue`）
    - `/commerce/shop`（`shop.vue`、`shop-product-card.vue`、`shop-redemption-modal.vue`）
    - `/commerce/my-orders` & `/commerce/orders`（`orders-list.vue`、`order-detail-drawer.vue`）
  - **go-blade 后端与网关接口**：
    - 商品与规格：`POST /blade-commerce/product/onestop-submit`、`POST /blade-commerce/product/sku/submit`、`POST /blade-commerce/product/duplicate`、`GET /blade-commerce/product/detail`、`GET /blade-commerce/product/list`、`POST /blade-commerce/product/cover/upload`
    - 货架策略设置：`GET /blade-commerce/settings/policy`、`POST /blade-commerce/settings/shelf-display`、`POST /blade-commerce/settings/policy`、`POST /blade-commerce/settings/stock-display`
    - 买家端与封面/订单：`GET /blade-commerce/shop/policy`、`GET /blade-commerce/shop/products`、`GET /blade-commerce/shop/product`、`GET /blade-commerce/shop/cover`、`POST /blade-commerce/shop/redeem`、在线直付/混合支付履约链路、`GET /blade-commerce/me/orders`、`GET /blade-commerce/me/order`、`GET /blade-commerce/order/list`、`GET /blade-commerce/order/detail`
- **不测试内容**：
  - 商品多图轮播画廊、SKU 多附图相册或浏览器端图片裁剪工具（按 `REQ-2026-049 §2.3` 非目标）。
  - 单商品级或单买家级货架展示模式覆盖（货架展示模式仅支持租户级统一策略）。
  - 存量历史订单回填封面脚本（仅验证历史空封面订单安全降级品类渐变兜底）。
  - 双仓后端单元测试、PostgreSQL 18 实库迁移与并发集成测试、契约一致性检查以及前端单测/静态审计/类型检查/构建门禁已随开发工单独立执行完毕（详见第 6 节工程自动化验证摘要），本文档聚焦目标联调环境手工端到端验收。
- **实现契约核对说明**：
  - **数据库迁移**：实际落盘增量迁移为 `deploy/sql/postgresql/migrations/000029_commerce_sku_cover_and_shelf_policy.up.sql`（仅对 `blade_commerce_sku`、`blade_commerce_order_item` 增可空 `cover_attach_id bigint`，对 `blade_commerce_shop_policy` 增非空 `shelf_display_mode varchar(16) COLLATE "C" NOT NULL DEFAULT 'flat'`；0 外键、0 业务 `CHECK`、0 触发器、0 生成列），已同步更新 `postgres_manifest.json`。
  - **旧抽屉文件说明**：运行时商品新增/编辑入口（`catalog.vue`、`product.vue`）已全部切换至全页工作台 `product-editor-workbench.vue`（URL Query 驱动，无 `blade_menu` 新增）；旧 `product-editor-drawer.vue` 仅保留磁盘文件以兼容历史单元测试直挂，不在生产页面引用。
  - **语种范围**：Saber 当前启用 `zh-cn` 与 `en` 双语。

---

## 3. 测试环境

| 项目 | 内容 |
| --- | --- |
| 前端版本 / 提交 | 待执行（部署包含 `REQ-2026-049` `FE-01`~`FE-07` 的 `Saber` 构建产物并登记提交号） |
| 后端版本 / 提交 | 待执行（部署包含 `REQ-2026-049` `BE-01`~`BE-06`、`000029` 迁移与同步更新后 `openapi.yaml`/`policies.json` 的 `go-blade` 服务并登记提交号） |
| 测试地址 | 待准备（隔离联调环境访问地址，严禁记录本机私有地址或生产地址） |
| 浏览器 | 待执行（现代 Chromium/Firefox/Edge，开启 DevTools Network & Console，验证 `1440px` / `1280px` / `1024px` / `375px` 视口及系统 `prefers-reduced-motion`） |
| 测试账号 | 仅记录代号与最低权限（严禁记录密码、Token 或密钥）：<br/>• `OPS-CATALOG-FULL`：`commerce:catalog:view`、`commerce:catalog:edit`、`commerce:catalog:publish`、`commerce:settings:view`、`commerce:settings:edit`、`commerce:order:view`<br/>• `OPS-CATALOG-VIEW`：仅 `commerce:catalog:view`（无 `catalog:edit` / `catalog:publish`）<br/>• `OPS-SETTINGS-VIEW`：仅 `commerce:settings:view`（无 `settings:edit`、`catalog:view`、`shop:view`）<br/>• `OPS-ORDER-ONLY`：仅 `commerce:order:view`（无 `shop:view`、`catalog:view`）<br/>• `BUYER-FULL`：`commerce:shop:view`、`commerce:shop:redeem`、`commerce:me:orders`、`commerce:me:delivery`（测试余额充足且测试环境具备可用直付/模拟支付通道）<br/>• `BUYER-ORDER-ONLY`：仅 `commerce:me:orders`（无 `shop:view`、`catalog:view`、`catalog:edit`）<br/>• `USER-NO-COMMERCE`：无任何商城权限的同租户普通账号<br/>• `TENANT-B-OPS`（归属另一租户）：`commerce:catalog:view`、`commerce:catalog:edit`、`commerce:shop:view` |
| 测试数据 | • PostgreSQL 已执行至 `000029_commerce_sku_cover_and_shelf_policy.up.sql`。<br/>• 准备 4 张测试用合规图片素材（PNG/JPEG/WebP，4:3 横图优先）：主图 `IMG_C0`、规格专属图 `IMG_C2`、替换图 `IMG_C3`、规格多图 `IMG_C4`。<br/>• 业务数据统一使用唯一前缀 `SKU_COVER_TEST_`：<br/>  1) 多规格商品 `SKU_COVER_TEST_CARD`（`CARD`，主图 `IMG_C0`，含 5 个不同价格规格，含长段商品详情、多步使用指引、长段兑换须知）；<br/>  2) 无图三品类对照商品：`SKU_COVER_TEST_NOIMG_CARD`（`CARD`）、`SKU_COVER_TEST_NOIMG_SVC`（`SERVICE`）、`SKU_COVER_TEST_NOIMG_FILE`（`FILE`）；<br/>  3) 跨租户附件：`TENANT-B-OPS` 在租户 B 上传一张图片取得 `ATTACH_TENANT_B`；<br/>  4) 存量历史无封面订单（迁移 `000029` 前生成，或 `order_item.cover_attach_id IS NULL`）。<br/>• **清理要求**：验收结束仅下架/停用 `SKU_COVER_TEST_` 前缀商品、删除未上架草稿并恢复测试租户货架模式至验收前状态；已成交订单与资金账本记录按审计规范保留，不得物理删除。 |

---

## 4. 测试用例

> 结果只能填写：`未执行`、`通过`、`失败`、`阻塞`或`不适用`。执行时须开启浏览器 DevTools（Console 与 Network 面板）同步核验请求载荷、响应字段与控制台状态。

### TC-01 商品主图与 SKU 独立配图上传、清除恢复沿用及 `effective_cover_url` 回退

- 优先级：P0
- 关联验收标准：`AC-001`、`AC-002`、`BR-001`、`EX-001`
- 模块与页面入口：`/commerce/catalog?view=create` & `?view=editor&id=...`（`product-editor-workbench.vue`、`product-sku-editor-list.vue`）、`GET /blade-commerce/product/detail`、`GET /blade-commerce/shop/product`
- 依赖与执行方式：独立；手工
- 前置条件：以 `OPS-CATALOG-FULL` 登录测试租户，准备 `IMG_C0` 与 `IMG_C2`。
- 测试步骤：
  1. 在 `/commerce/catalog` 点击「新增商品」进入全页工作台，创建商品 `SKU_COVER_TEST_CARD`（`CARD` 类型），在主图区上传 `IMG_C0`（记附件 ID 为 `C0`）。
  2. 添加规格 `S1（月卡）` 与 `S2（季卡）`：`S1` 保持不上传规格封面（显示「沿用主图」），为 `S2` 点击行内 4:3 封面块上传 `IMG_C2`（记附件 ID 为 `C2`，显示「专属封面」）；另在上传另一规格时模拟断网或传超限/非法格式图片观察失败恢复行为。
  3. 点击「保存并上架」，分别检查管理端 `GET /blade-commerce/product/detail` 与买家端 `GET /blade-commerce/shop/product` 响应字段。
  4. 再次进入 `SKU_COVER_TEST_CARD` 编辑工作台，点击 `S2` 封面块的清除按钮使其恢复「沿用主图」并保存；重新拉取商品详情与买家货架。
- 预期结果：
  1. 步骤 2 中 `S2` 上传时仅该行展示独立 uploading 状态，不阻塞 `S1` 编辑；模拟上传失败时弹出明确错误提示并完整保留上传前封面，按钮恢复可重试。
  2. 步骤 3 中 `S1.cover_attach_id` 与 `S1.cover_url` 均为空串，`S1.effective_cover_url` 指向 `C0`；`S2.cover_attach_id == C2`，`S2.cover_url` 与 `S2.effective_cover_url` 均指向 `C2`。
  3. 步骤 4 清除 `S2` 专属封面并保存后，`S2.cover_attach_id` 与 `S2.cover_url` 置空，`S2.effective_cover_url` 平滑回退指向 `C0`，买家端同步展示 `IMG_C0`；Console 零报错。
- 证据要求：保存工作台 SKU 配图状态截图、`GET /product/detail` 响应 JSON 截图（含清除前后对比）。
- 清理要求：将 `S2` 恢复为 `IMG_C2` 供后续用例使用，全部测试完成后下架 `SKU_COVER_TEST_CARD`。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-02 列表行内调价/启停保留 SKU 专属封面（防误清）与复制草稿完整继承

- 优先级：P0
- 关联验收标准：`AC-002`、`BR-006`、`EX-007`
- 模块与页面入口：`/commerce/catalog`（`product.vue`、`product-sku-expand.vue`、`product-card-grid.vue`、`POST /blade-commerce/product/sku/submit`、`POST /blade-commerce/product/duplicate`）
- 依赖与执行方式：依赖 `TC-01` 已创建的 `SKU_COVER_TEST_CARD`（`S2` 含专属封面 `C2`）；手工
- 前置条件：以 `OPS-CATALOG-FULL` 登录 `/commerce/catalog`。
- 测试步骤：
  1. 在商品列表展开 `SKU_COVER_TEST_CARD` 的规格子表，核对首列 4:3 有效封面缩略图与「专属 / 沿用」视觉辨识；点击行内修改 `S2` 售价并保存，检查 DevTools Network 中 `POST /blade-commerce/product/sku/submit` 请求载荷。
  2. 在列表展开行点击停用再重新启用 `S2`，再次检查 `POST /blade-commerce/product/sku/submit` 请求载荷与保存后展开行封面显示。
  3. 切换至商品列表的「卡片视图」，检查 `SKU_COVER_TEST_CARD` 顶部 4:3 主图与正文多规格配图覆盖统计标签（如「1/2 规格独立配图」或「全部独立配图」，且封面右下角无重复统计角标）。
  4. 对 `SKU_COVER_TEST_CARD` 执行「复制为草稿」，命名 `SKU_COVER_TEST_CARD_COPY`，进入其编辑工作台核对商品主图与各 SKU 独立封面。
- 预期结果：
  1. 行内调价与启停切换提交的 `POST /product/sku/submit` 请求体均原样透传 `cover_attach_id: C2`；保存刷新后 `S2` 专属封面完好保留，未被误置空。
  2. 卡片视图正确展示 4:3 封面与单处正文配图覆盖统计 Tag；展开行首列 4:3 封面准确反映有效封面。
  3. 复制草稿后，新商品为草稿态，完整继承商品主图 `C0` 及 `S2` 专属封面 `C2`（`S1` 仍为沿用态）；Console 零报错。
- 证据要求：保存 `POST /product/sku/submit` 请求体截图、卡片网格覆盖统计截图及复制草稿工作台截图。
- 清理要求：测试结束后删除草稿副本 `SKU_COVER_TEST_CARD_COPY`。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-03 非法、不存在或跨租户封面附件 ID 事务外拦截与草稿保留

- 优先级：P0
- 关联验收标准：`AC-003`、`BR-004`、`EX-003`
- 模块与页面入口：`POST /blade-commerce/product/onestop-submit`、`POST /blade-commerce/product/sku/submit`
- 依赖与执行方式：依赖租户 B 账号 `TENANT-B-OPS` 上传获得 `ATTACH_TENANT_B`；手工
- 前置条件：以 `OPS-CATALOG-FULL` 登录租户 A；存在 `SKU_COVER_TEST_CARD`。
- 测试步骤：
  1. 使用接口调试工具（携租户 A `OPS-CATALOG-FULL` 合法鉴权头）向 `POST /blade-commerce/product/onestop-submit` 提交 `skus[0].cover_attach_id = ATTACH_TENANT_B`（跨租户附件 ID）。
  2. 向 `POST /blade-commerce/product/sku/submit` 提交不存在的雪花附件 ID（如 `"999999999999999999"`）与非合法图片附件 ID（若环境有非图片文档附件）。
  3. 在工作台构造提交异常场景，核对页面错误反馈与未保存表单内容。
- 预期结果：
  1. 跨租户、不存在及非图片附件 ID 均被服务端在数据库事务外拒绝，返回明确的 400/404 业务错误（非 500）。
  2. 重新查询 `GET /blade-commerce/product/detail` 确认原商品与 SKU 的 `cover_attach_id` 及其他字段保持不变。
  3. 前端失败后不关闭工作台、保留用户当前表单输入并恢复提交按钮可重试。
- 证据要求：保存跨租户与不存在 ID 的接口响应截图及原商品详情未变更截图。
- 清理要求：无（写操作已被拦截）。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-04 余额兑换与在线直付/混合支付双链路订单封面快照固化与改图不可变

- 优先级：P0
- 关联验收标准：`AC-004`、`BR-005`
- 模块与页面入口：`/commerce/shop`、`/commerce/my-orders`、`/commerce/orders`（`orders-list.vue`、`order-detail-drawer.vue`）
- 依赖与执行方式：依赖 `SKU_COVER_TEST_CARD` 上架且 `S2` 具专属封面 `C2`、库存 ≥ 2；涉及多角色切换；手工
- 前置条件：`BUYER-FULL` 余额充足且环境已启用在线直付/混合支付通道；同时准备一笔 `cover_attach_id IS NULL` 的存量历史订单。
- 测试步骤：
  1. 以 `BUYER-FULL` 登录 `/commerce/shop`，选择 `SKU_COVER_TEST_CARD` 的 `S2` 使用**纯余额兑换**成交 1 笔订单（记为 `ORD-BAL`）；再选择 `S2` 使用**在线直付或混合支付**完成支付并等待履约完成（记为 `ORD-PAY`）。
  2. 切换 `OPS-CATALOG-FULL` 进入 `SKU_COVER_TEST_CARD` 编辑工作台，将 `S2` 封面更换为新图 `IMG_C3`（随后再测试清空 `S2` 封面并更换商品主图），保存生效。
  3. 切回 `BUYER-FULL` 打开 `/commerce/my-orders` 列表及 `ORD-BAL`、`ORD-PAY` 订单详情抽屉，并打开存量历史无封面订单抽屉；随后切 `OPS-CATALOG-FULL` 在 `/commerce/orders` 核对同一批订单。
- 预期结果：
  1. `GET /blade-commerce/me/orders`、`GET /blade-commerce/me/order`、`GET /blade-commerce/order/list` 与 `GET /blade-commerce/order/detail` 中，`ORD-BAL` 与 `ORD-PAY` 的 `order.cover_url` 与 `item.cover_url` 仍全部稳定指向下单时刻的 `C2`（不随 `S2` 改图 `C3` 或清空变化）。
  2. 我的订单列表与管理端/买家端订单详情抽屉均清晰渲染 `C2` 的 4:3 快照缩略图。
  3. 存量历史无封面订单 `cover_url` 为空，前端优雅展示对应品类的 4:3 语义渐变兜底图标，不报破图或控制台异常。
- 证据要求：保存改图前后 `ORD-BAL` / `ORD-PAY` 的 `GET /me/order` 响应截图、订单详情抽屉渲染 `C2` 截图与历史无封面订单兜底截图。
- 清理要求：订单记录按审计规范保留；测试结束后下架 `SKU_COVER_TEST_CARD`。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-05 `GetShopCover` 扩展权限集合放行与越权/跨租户隔离验证

- 优先级：P0
- 关联验收标准：`AC-005`、`EX-008`
- 模块与页面入口：`/commerce/my-orders`、`/commerce/orders`、`/commerce/settings?section=general-shelf`、`GET /blade-commerce/shop/cover?id={C2}`
- 依赖与执行方式：依赖 `TC-04` 已有含封面 `C2` 的订单；涉及多账号切换；手工
- 前置条件：准备 `BUYER-ORDER-ONLY`（仅 `commerce:me:orders`）、`OPS-ORDER-ONLY`（仅 `commerce:order:view`）、`OPS-SETTINGS-VIEW`（仅 `commerce:settings:view`）、`USER-NO-COMMERCE`（无商城权限）与 `TENANT-B-OPS`（跨租户）。
- 测试步骤：
  1. 分别以 `BUYER-ORDER-ONLY`（访问我的订单）、`OPS-ORDER-ONLY`（访问后台订单）、`OPS-SETTINGS-VIEW`（访问商城设置）登录并请求 `GET /blade-commerce/shop/cover?id={C2}`，核对 HTTP 状态码与页面缩略图展示。
  2. 以 `USER-NO-COMMERCE`（同租户无商城权限）直接请求 `GET /blade-commerce/shop/cover?id={C2}`。
  3. 以 `TENANT-B-OPS`（跨租户持有商品/货架权限）请求租户 A 的 `GET /blade-commerce/shop/cover?id={C2}`。
- 预期结果：
  1. `BUYER-ORDER-ONLY`、`OPS-ORDER-ONLY` 与 `OPS-SETTINGS-VIEW` 访问 `/blade-commerce/shop/cover?id={C2}` 均返回 HTTP `200` 及正确图片流，页面不报 403 且正常渲染缩略图。
  2. `USER-NO-COMMERCE` 请求被鉴权拦截返回 HTTP `403`。
  3. `TENANT-B-OPS` 跨租户访问被拒绝（403/404），零跨租户图片内容泄露。
- 证据要求：保存 3 类放行账号的 200 Network 截图以及无权/跨租户拦截响应截图。
- 清理要求：无。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-06 存量/新租户默认 `flat` 兼容与三面板设置字段正交互不覆盖

- 优先级：P0
- 关联验收标准：`AC-006`、`BR-002`、`BR-003`、`EX-005`
- 模块与页面入口：`/commerce/settings?section=general-shelf`、`GET /blade-commerce/settings/policy`、`GET /blade-commerce/shop/policy`
- 依赖与执行方式：涉及租户级全局配置，建议与 `TC-07` 串行；手工
- 前置条件：以 `OPS-CATALOG-FULL` 登录尚未修改过货架展示模式的测试租户（或刚完成 `000029` 升级的存量租户）。
- 测试步骤：
  1. 首次进入 `/commerce/settings`，检查左侧「常规设置」导航第 4 项出现「货架展示」子项、角标为「按规格平铺」，健康度快照包含「买家货架模式：按规格平铺」；同时检查 `GET /blade-commerce/settings/policy` 与 `GET /blade-commerce/shop/policy` 响应。
  2. 进入「货架展示」子面板将模式切换为 `grouped` 并保存；随后切换至「兑换须知」修改默认须知保存，再切换至「库存展示」修改低库存阈值保存。
  3. 刷新页面并重新检查 `GET /blade-commerce/settings/policy` 与 `GET /blade-commerce/shop/policy`。
- 预期结果：
  1. 首次加载时管理端与买家端策略均返回 `shelf_display_mode: "flat"`；`GET /blade-commerce/shop/policy` 仅透出买家安全白名单字段（不含 `lock_version` 与草稿须知）。
  2. 保存「兑换须知」和「库存展示」后，`shelf_display_mode` 仍保持 `"grouped"` 不被重置或覆盖，且兑换须知与库存阈值同步保留各自最新值。
- 证据要求：保存升级默认态响应截图及三面板轮流保存后最终策略响应截图。
- 清理要求：后续 `TC-07` / `TC-08` / `TC-09` 完成后恢复租户原配置。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-07 商城设置「货架展示」双栏实时预览、三面板版本同步与 `48205` / `400` 防护

- 优先级：P0
- 关联验收标准：`AC-007`、`BR-002`、`BR-003`、`EX-006`
- 模块与页面入口：`/commerce/settings?section=general-shelf`（`settings.vue`、`commerce-shelf-display.vue`、`POST /blade-commerce/settings/shelf-display`）
- 依赖与执行方式：涉及租户级全局配置，串行；手工
- 前置条件：以 `OPS-CATALOG-FULL` 与 `OPS-SETTINGS-VIEW` 分端准备。
- 测试步骤：
  1. `OPS-CATALOG-FULL` 在 `/commerce/settings?section=general-shelf` 切换 `flat` / `grouped` 单选卡，操作右侧吸顶对比预览区聚合态的 3 个 4:3 规格微缩图切换，并测试「恢复默认」「还原更改」与存在未保存修改时点击左侧切换其他设置面板。
  2. 打开两个浏览器标签页 A、B 同在 `/commerce/settings?section=general-shelf` 加载同一 `lock_version`：先在标签页 A 切换模式并保存成功（观察无脏改的兄弟面板「兑换须知」「库存展示」直接修改保存不会报错），再在标签页 B 以旧版本号点击保存。
  3. 使用接口调试工具向 `POST /blade-commerce/settings/shelf-display` 提交非法枚举 `shelf_display_mode: "masonry"`；另用仅持 `commerce:settings:view` 的 `OPS-SETTINGS-VIEW` 打开该页面。
- 预期结果：
  1. 右侧实时预览准确对照呈现 4:3 平铺双卡与聚合单卡（微缩图点击/悬停可切换主图与价格）；未保存切换设置项或离开路由触发离开确认弹窗。
  2. 标签页 A 保存后，同页未脏改兄弟面板自动静默同步最新 `lock_version`，继续保存其他面板成功；标签页 B 过期提交返回 `48205`，页面展示版本冲突告警与红色行内重载提示，点击「重新加载最新配置」后恢复可保存状态。
  3. 非法枚举值被服务端拒绝返回 `400`；`OPS-SETTINGS-VIEW` 页面呈只读态，隐藏或禁用保存按钮且无越权写请求。
- 证据要求：保存双栏对比预览截图、`48205` 冲突提示与重载恢复截图、`400` 响应截图及只读权限截图。
- 清理要求：按后续用例需要设定 `flat` 或 `grouped`。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-08 买家货架默认 `flat` 模式 4:3 大图平铺与三品类无图语义渐变兜底

- 优先级：P0
- 关联验收标准：`AC-008`、`BR-007`、`EX-002`
- 模块与页面入口：`/commerce/shop`（`shop.vue`、`shop-product-card.vue`、`product-cover-thumb.vue`）
- 依赖与执行方式：依赖租户货架模式设置为 `flat`、存在多规格异图商品 `SKU_COVER_TEST_CARD` 及三品类无图对照商品；手工
- 前置条件：以 `BUYER-FULL` 登录 `/commerce/shop`。
- 测试步骤：
  1. 确认租户当前 `shelf_display_mode = "flat"`，进入 `/commerce/shop` 浏览 `SKU_COVER_TEST_CARD`（含 `S1` 沿用主图 `C0`、`S2` 专属图 `C2` 等启用规格）。
  2. 分别查看无图对照商品 `SKU_COVER_TEST_NOIMG_CARD`、`SKU_COVER_TEST_NOIMG_SVC`、`SKU_COVER_TEST_NOIMG_FILE` 的卡片顶部封面区域。
  3. 将鼠标悬停在有图卡片封面上观察缩放动效；再在浏览器 DevTools Rendering 中勾选 `Emulate CSS media feature prefers-reduced-motion: reduce` 复查动效。
- 预期结果：
  1. `SKU_COVER_TEST_CARD` 每个启用规格独立呈现为一张 4:3 大图卡片：`S1` 展示商品主图 `C0`，`S2` 展示规格专属图 `C2`，库存展示遵循租户 `stock_display_mode`。
  2. 三品类无图商品分别呈现 `CARD` / `SERVICE` / `FILE` 专属语义渐变背景与居中图标，4:3 高度与有图卡片严格对齐，DOM 中无破图 `<img>` 与裸 `alt` 文本。
  3. 常规态悬浮轻缩放克制自然；开启 `prefers-reduced-motion: reduce` 后无缩放位移过渡动画；Console 零报错。
- 证据要求：保存 `flat` 模式下有图多规格平铺与三品类无图兜底同屏截图。
- 清理要求：无。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-09 买家货架 `grouped` 聚合模式、起价、4:3 微缩图切换与 `+N` 收口及筛选排序

- 优先级：P0
- 关联验收标准：`AC-009`
- 模块与页面入口：`/commerce/shop`（`shop.vue`、`shop-product-card.vue`）
- 依赖与执行方式：依赖租户货架模式切换为 `grouped`，且 `SKU_COVER_TEST_CARD` 拥有 ≥ 5 个不同价格与不同封面的启用规格；手工
- 前置条件：以 `OPS-CATALOG-FULL` 将货架模式设为 `grouped`，再以 `BUYER-FULL` 登录 `/commerce/shop`。
- 测试步骤：
  1. 进入 `/commerce/shop`，核对 `SKU_COVER_TEST_CARD` 聚合展示形态：顶部 4:3 大图、起价标识及底部规格 4:3 微缩图条。
  2. 悬停并点击微缩图条中的第 2 个规格微缩图（如 `S2`），观察顶部 4:3 大图与卡片价格变化；此时点击卡片主操作按钮进入选购弹窗。
  3. 依次测试品类筛选、关键字搜索、价格升序/降序排序以及开启「仅看可购买」开关。
- 预期结果：
  1. 含 5 个启用规格的商品聚合为 1 张 4:3 卡片，价格展示最低规格起价并附「起」后缀；底部展示最多 4 个 4:3 微缩图与 `+1` 收口标识。
  2. 悬停/点击第 2 个规格微缩图时，卡片顶部 4:3 大图即时切换为 `S2` 有效封面且预览价格同步更新为 `S2` 单价；点击购买按钮直接携带 `S2` 为默认高亮规格打开选购弹窗。
  3. 筛选、排序（按商品最低起价）与「仅看可购买」在聚合模式下均准确生效，无空商品残留或卡片错位。
- 证据要求：保存 `grouped` 模式微缩图切换前后对比截图（含 `+N` 徽标与起价）及带高亮规格打开弹窗截图。
- 清理要求：验收完毕后按租户原配置恢复 `flat` 或保持目标策略。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-10 买家选购弹窗方案 A（上选购、下通栏三页签）规格联动与无挤压长文阅读

- 优先级：P0
- 关联验收标准：`AC-010`
- 模块与页面入口：`/commerce/shop`（`shop-redemption-modal.vue`）、`/commerce/catalog`（`product-preview-dialog.vue`、`product-buyer-preview.vue`）
- 依赖与执行方式：依赖 `SKU_COVER_TEST_CARD` 含长段商品详情、多步使用指引、长段兑换须知及多规格差异化封面；手工
- 前置条件：以 `BUYER-FULL` 登录 `/commerce/shop`（并准备 `OPS-CATALOG-FULL` 核对管理端预览）。
- 测试步骤：
  1. 在桌面端点击 `SKU_COVER_TEST_CARD` 打开选购弹窗，检查弹窗尺寸与上下两段结构（上部左 4:3 主图+卖点/保障标签、右价格/带 4:3 微缩图规格胶囊/数量/支付方式；下部全宽通栏页签）。
  2. 在上部右侧连续点击不同规格胶囊（如 `S1` ↔ `S2` ↔ `S3`），核对左侧 4:3 主图、单价、库存状态、直付/余额抵扣试算联动变化。
  3. 在下部通栏依次切换「商品详情」「使用指引」「兑换须知」页签，核对长文排版宽度、换行与滚动体验。
  4. 切换 `OPS-CATALOG-FULL` 在商品列表打开「买家视角预览」弹窗与在工作台点击「预览买家弹窗」，核对布局与切规格联动一致性。
- 预期结果：
  1. 弹窗上部左右分栏比例舒展，切换不同规格时左侧 4:3 主图即时同步对应 `effective_cover_url`，无闪烁与跨规格错图。
  2. 下部三页签横跨弹窗全宽展开，长文与多步使用指引阅读充裕，不出现窄栏挤压或文字异常折行；原有余额兑换、直付/混合支付、VPN 报价与卡密步骤 3 交付流程均保持完整可用。
  3. 管理端买家视角预览与买家真实弹窗结构及切图口径一致；Console 零报错。
- 证据要求：保存方案 A 桌面端选购弹窗切规格对比截图与三个通栏页签截图。
- 清理要求：无。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-11 全页双栏商品编辑工作台 URL Query 路由、刷新恢复、只读降级与离开守卫

- 优先级：P0
- 关联验收标准：`AC-011`、`EX-004`
- 模块与页面入口：`/commerce/catalog`、`?view=create`、`?view=editor&id=...`、`?editProductId=...&skuId=...`（`catalog.vue`、`product.vue`、`product-editor-workbench.vue`）
- 依赖与执行方式：独立；手工
- 前置条件：准备 `OPS-CATALOG-FULL` 与仅持 `commerce:catalog:view` 的 `OPS-CATALOG-VIEW`。
- 测试步骤：
  1. `OPS-CATALOG-FULL` 在 `/commerce/catalog` 点击「新增商品」，检查 URL 变为 `/commerce/catalog?view=create`；返回后对 `SKU_COVER_TEST_CARD` 点击「编辑」，检查 URL 变为 `/commerce/catalog?view=editor&id=<productId>`，并在该页面执行浏览器硬刷新（F5）。
  2. 在地址栏输入历史深链 `/commerce/catalog?editProductId=<productId>&skuId=<skuId>` 回车访问。
  3. 在工作台修改商品名称或某规格封面（不点击保存），观察顶部出现「未保存变更」徽标；分别点击顶部「返回商品列表」、浏览器后退按钮以及左侧主菜单切换其他页面，测试「取消留在编辑台」与「确认放弃离开」。
  4. 切换 `OPS-CATALOG-VIEW`（只读权限）进入 `/commerce/catalog?view=editor&id=<productId>`，核对表单只读控制及点击某 SKU 行「高级 ▾」展开查看与外链「测试打开」按钮。
- 预期结果：
  1. 新增与编辑均以全页工作台呈现（无侧滑抽屉、无 `blade_menu` 新增菜单），刷新浏览器可直接按 Query 恢复指定商品详情；历史 `?editProductId=&skuId=` 自动规整进入工作台并定位目标规格。
  2. 存在未保存变更时，返回按钮、浏览器后退与跨路由跳转均弹出离开确认对话框；取消则保留草稿留在工作台，确认则安全离开不残留脏状态。
  3. `OPS-CATALOG-VIEW` 只读态下编辑与保存控件不可写，但各 SKU 行「高级 ▾ / 收起」及外链「测试打开」按钮仍可点击查看详情配置，不受外层只读表单锁死；Console 零报错。
- 证据要求：保存地址栏 Query 截图、未保存离开拦截弹窗截图及只读权限展开查看 SKU 高级区截图。
- 清理要求：取消未保存改动返回列表。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-12 工作台横向 SKU 配图矩阵、高级区展开、右侧实时预览联动与上架就绪清单

- 优先级：P1
- 关联验收标准：`AC-011`、`AC-012`
- 模块与页面入口：`/commerce/catalog?view=editor&id=...`（`product-editor-workbench.vue`、`product-sku-editor-list.vue`）
- 依赖与执行方式：独立；手工
- 前置条件：以 `OPS-CATALOG-FULL` 打开多规格 `SKU_COVER_TEST_CARD` 全页工作台。
- 测试步骤：
  1. 检查工作台左 68% 三大分组卡片（基础信息与 4:3 默认主图 / 规格与独立配图矩阵 / 卖点、说明、使用指引与全局须知）与右 32% 吸顶买家实时预览卡片、发布设置及上架就绪清单。
  2. 在 SKU 矩阵中勾选/点击不同规格行，观察右侧实时预览卡片主图、价格及封面来源徽标（「规格专属封面」/「沿用商品主图」）变化；点击某行「高级 ▾」展开编辑卡密格式/外链/独立须知/指引或切换 `FILE`/`SERVICE` 绑定后再收起。
  3. 将浏览器窗口调至 `1280px`、`1200px` 观察双栏折叠断点与 SKU 矩阵最右侧「高级 ▾ / 删除」操作列是否可完整点击。
- 预期结果：
  1. 右侧预览随主图上传、SKU 封面上传/清除及规格切换即时联动，就绪清单准确反映必填项与库存/配置缺口。
  2. SKU 高级区按需展开/收起，不挤占主表格扫描密度。
  3. `1280px` 下 SKU 矩阵操作列无裁切（窄宽自动允许横向滚动），`<=1200px` 平滑折叠为上下单栏，顶部吸顶操作栏始终可达。
- 证据要求：保存 `1440px` 双栏工作台截图、`1280px` 矩阵操作列无裁切截图及展开高级区截图。
- 清理要求：取消未保存改动。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-13 三视口（`1440px` / `1024px` / `375px`）响应式与浅色/深色/自定义主色主题核验

- 优先级：P1
- 关联验收标准：`AC-012`、`BR-007`
- 模块与页面入口：`/commerce/catalog`（列表/卡片/全页工作台）、`/commerce/settings?section=general-shelf`、`/commerce/shop`（货架与方案 A 弹窗）、`/commerce/my-orders`
- 依赖与执行方式：独立；手工
- 前置条件：以具备对应页面权限的账号登录。
- 测试步骤：
  1. 在 `1440px`、`1024px`、`375px` 三档视口依次巡检商品编辑工作台、商城设置「货架展示」、买家货架（`flat` 与 `grouped`）、方案 A 选购弹窗与订单详情抽屉。
  2. 在浅色模式、深色模式（`html.dark`）及切换自定义主色后，重点检查三品类无图 4:3 渐变底色、居中图标对比度、磨砂角标可读性、聚合卡片微缩图选中高亮边框与弹窗头部/底部固定区域。
- 预期结果：
  1. 三视口下所有 4:3 封面比例保持一致，无图片拉伸变形或容器塌陷；`375px` 移动端下方案 A 弹窗上部左右双栏优雅退化为上下堆叠，主购买/兑换按钮无需横向滚动即可点击；弹窗 header/footer 固定，正文独立滚动。
  2. 深浅主题与自定义主色下所有 `--saber-commerce-cover-*` 语义渐变与角标清晰易读，无白底白字或暗底黑字问题；Console 零报错。
- 证据要求：保存深色模式 `1440px` 聚合货架与方案 A 弹窗截图、以及 `375px` 移动端选购弹窗与工作台截图。
- 清理要求：恢复默认浅色主题与桌面视口。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-14 中英双语切换与旧术语（「商品图标」→「商品主图 / 规格封面」）收敛核验

- 优先级：P1
- 关联验收标准：`AC-012`
- 模块与页面入口：`/commerce/catalog`（含全页工作台）、`/commerce/settings?section=general-shelf`、`/commerce/shop`（含方案 A 弹窗）、`/commerce/my-orders`
- 依赖与执行方式：独立；手工
- 前置条件：账号可访问管理端与买家端商城页面。
- 测试步骤：
  1. 在简体中文（`zh-cn`）下巡检上述页面，核对原「商品图标」文案已统一收敛为「商品主图 / 规格封面（4:3 推荐）」，无旧术语残留。
  2. 通过顶部语言切换器切至 English（`en`），完整巡检全页工作台、货架展示设置与对照预览、买家货架（平铺/聚合与 `+N`/起价）、方案 A 三页签弹窗与订单详情抽屉。
- 预期结果：
  1. 中英双语切换后全部新增与重构文案均准确翻译，无原始 i18n Key 外露、无 `{param}` 插值失败、英文模式下无硬编码中文残留。
  2. 英文长文案在按钮、徽标、设置侧栏与卡片网格中不发生严重溢出错位；Console 零 i18n 告警。
- 证据要求：保存 English (`en`) 模式下工作台、货架展示设置与买家聚合货架/方案 A 弹窗截图。
- 清理要求：恢复简体中文（`zh-cn`），完成全部 `SKU_COVER_TEST_` 测试商品下架与草稿清理。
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
| 用例总数 | 14 |
| 通过 | 0 |
| 失败 | 0 |
| 阻塞 | 0 |
| 不适用 | 0 |
| 未执行 | 14 |

### 测试结论

- **结论**：待执行
- **未完成项**：全部 14 项目标联调环境手工端到端验收用例（`TC-01` ~ `TC-14`）尚未执行。
- **遗留风险**：
  - 本需求跨数据库迁移（`000029`）、`services/commerce`、`services/gateway`（含 `openapi.yaml` 与 `policies.json`）与 `Saber` 四层同步演进，部署须严格遵循「`000029` 迁移 → `commerce` → `gateway` → `Saber`」发布顺序，避免网关或前端消费新字段/新接口失败。
  - 真实浏览器环境下的大体积 PNG/WebP 封面鉴权 Blob 缓存与快速切规格体验、弱网图片加载降级及 375px 移动真机触控需在联调环境按 `TC-08`~`TC-13` 实际核验。
- **工程自动化验证摘要**（仅记录已实际执行的工程门禁与集成测试，不可替代上述手工业务验收）：
  - **`go-blade` 后端（`BE-01`~`BE-06`，独立审查与门禁通过）**：
    - 隔离 `postgres:18-alpine` 实库集成测试：`go test -tags=integration -v -count=1 ./internal/schema` **PASS（16/16，含 `000001..000029` 空库初始化、`000028->000029` 存量升级一致性与 `VerifyPostgreSQLArchitectureRedlines` 0 违规）**；`go test -tags=integration -v -count=1 ./internal/persistence` **PASS（7/7）**；`go test -tags=integration -v -count=1 ./internal/server -run "^TestPostgreSQL"` **PASS（含 SKU 独立封面、双链路订单快照与三策略并发 CAS `48205`）**。
    - 全仓统一门禁 `.\scripts\check.ps1`：**PASS**（`gofmt`、`scripts` 9/9 测试包、Protobuf 桩检查、`deploy/rpc/policies.json` / `gen-gateway -check` / `api/openapi/openapi.yaml` 三项契约门禁、全仓 10 模块 `go vet` & `go test` 全通过）。
  - **`Saber` 前端（`FE-01`~`FE-07`，独立审查与门禁通过）**：
    - `pnpm run type-check`：**PASS**（exit 0）。
    - `pnpm run style-audit`：**PASS**（0 新增错误，0 陈旧基线与陈旧例外）。
    - `pnpm run i18n-audit`：**PASS**（5534 keys，323 source files，0 whitelist）。
    - `pnpm run test:i18n`：**PASS**（8/8）。
    - `node --test scripts/commerce-admin.test.mjs scripts/commerce-unified-payment.test.mjs scripts/commerce-recharge.test.mjs scripts/commerce-direct-pay.test.mjs scripts/commerce-promo.test.mjs scripts/style-audit.test.mjs scripts/feedback-primitives.test.mjs`：**PASS（142/142）**。
    - `node --test scripts/wo10-views.test.mjs`：**PASS（3/3）**。
    - `pnpm run build`：**PASS**（2449 modules，exit 0）。

---

## 7. 验收标准覆盖矩阵

| 验收标准 / 规则 | 需求说明摘要 | 覆盖用例 | 覆盖状态 |
| --- | --- | --- | --- |
| `AC-001` / `BR-001` / `EX-001` | 商品主图 + SKU 独立封面，`effective_cover_url` 优先级解析与未设回退主图 | `TC-01` | 已覆盖（待执行） |
| `AC-002` / `BR-006` / `EX-007` | 列表行内改价/启停保留 SKU 封面不误清；工作台清除封面恢复沿用；复制草稿继承 | `TC-01`、`TC-02` | 已覆盖（待执行） |
| `AC-003` / `BR-004` / `EX-003` | 跨租户/不存在/非法封面附件 ID 事务外去重校验拦截并保留草稿 | `TC-03` | 已覆盖（待执行） |
| `AC-004` / `BR-005` | 余额兑换与直付/混合支付双链路固化订单封面快照；改图后历史单不变；旧单兜底 | `TC-04` | 已覆盖（待执行） |
| `AC-005` / `EX-008` | `GetShopCover` 扩展 6 项 `ANY` 权限放行订单/设置读图并拦截无权/跨租户 | `TC-05` | 已覆盖（待执行） |
| `AC-006` / `BR-002` / `BR-003` / `EX-005` | 存量/新租户默认 `flat` 兼容老习惯；三项设置正交写入互不覆盖；买家策略脱敏 | `TC-06` | 已覆盖（待执行） |
| `AC-007` / `BR-002` / `BR-003` / `EX-006` | 设置页双栏实时对比预览、三面板静默同步版本号、`48205` 冲突重载与 `400` 枚举拦截 | `TC-07` | 已覆盖（待执行） |
| `AC-008` / `BR-007` / `EX-002` | 默认 `flat` 4:3 大图平铺展示与三品类无图语义渐变兜底及减动效适配 | `TC-08` | 已覆盖（待执行） |
| `AC-009` | `grouped` 按商品聚合、起价、最多 4 个 4:3 微缩图切换 + `+N` 收口及筛选排序一致 | `TC-09` | 已覆盖（待执行） |
| `AC-010` | 买家选购弹窗方案 A（上选购、下通栏三页签）切规格联动与无挤压长文阅读 | `TC-10` | 已覆盖（待执行） |
| `AC-011` / `EX-004` | URL Query 全页双栏商品编辑工作台、刷新恢复、历史深链兼容、只读展开与脏离开拦截 | `TC-11`、`TC-12` | 已覆盖（待执行） |
| `AC-012` / `BR-007` | 1440/1024/375 三视口、浅深主题、中英双语收敛与工程门禁全通过 | `TC-12`、`TC-13`、`TC-14` | 已覆盖（待执行） |

---

## 8. 变更记录

| 日期 | 版本 | 变更内容 | 修改人 |
| --- | --- | --- | --- |
| `2026-12-07` | `0.1` | 初稿：依据 `REQ-2026-049`、`DB-REQ-2026-049`、`DESIGN-REQ-2026-049` 与双仓实际实现建立 14 项端到端手工验收用例、`AC-001`~`AC-012` 覆盖矩阵并汇总双仓自动化门禁结果 | Antigravity |
