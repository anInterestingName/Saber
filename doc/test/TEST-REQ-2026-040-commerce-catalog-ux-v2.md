# Commerce 商品管理交互重构 (Catalog UX v2) 测试文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 测试编号 | `TEST-REQ-2026-040` |
| 关联需求 | [REQ-2026-040](../requirements/REQ-2026-040-commerce-catalog-ux-v2.md) |
| 关联详细设计 | [DESIGN-REQ-2026-040](../design/DESIGN-REQ-2026-040-commerce-catalog-ux-v2.md) |
| 关联数据库设计 | 不涉及（零 SQL 迁移，完全复用既有 `blade_commerce_*` 表结构） |
| 需求索引 | [需求索引](../requirements-index.md) |
| 测试负责人 | 待指定 |
| 文档状态 | 待执行 |
| 测试日期 | 待执行 |
| 文档版本 | `0.1` |
| 创建日期 | 2026-12-03 |
| 最后更新日期 | 2026-12-03 |
| 前后端版本 / 提交 | 待执行（联调环境执行时登记实际提交号） |

## 2. 测试范围

- **测试目标**：验证 Catalog UX v2 在真实部署环境中的管理端状态分栏与履约健康度一致性、单行即时筛选与双视图、原地改价与快捷上下架、就地共享补卡密闭环、统一单/多规格工作台（含多规格预览与复制）、批量安全运营（含局部失败恢复）、细粒度权限与买家端数据隔离，以及浅/深/自定义主色主题和三视口响应式表现。
- **范围内页面、接口与流程**：
  - 页面与组件：`/commerce/catalog`（`catalog.vue`、`category-tree-panel.vue`、`product.vue`、`product-status-tabs.vue`、`product-card-grid.vue`、`product-health-cell.vue`、`product-inline-price.vue`、`product-sku-expand.vue`、`product-editor-drawer.vue`、`product-sku-editor-list.vue`、`product-buyer-preview.vue`、`card-import-dialog.vue`）、关联回归页 `/commerce/inventory`（`inventory.vue`）与 `/commerce/shop`。
  - 后端接口：`GET /blade-commerce/product/list`、`GET /blade-commerce/product/detail`、`POST /blade-commerce/product/onestop-submit`、`POST /blade-commerce/product/duplicate`、`POST /blade-commerce/product/batch-status`、`POST /blade-commerce/product/batch-category`、`POST /blade-commerce/product/batch-remove`、`POST /blade-commerce/sku/submit`、`POST /blade-commerce/inventory/preview`、`POST /blade-commerce/inventory/import`、`GET /blade-commerce/shop/products`。
- **不测试内容**：数据库表结构新增或升级迁移（本需求零 SQL 迁移）；`go-blade` 内部单元与 PostgreSQL 18 `-tags=integration` 集成测试及 `Saber` 组件级单元测试已在工程自动化门禁中通过，手工侧重点验证运行态端到端表现。

## 3. 测试环境与数据准备

- **环境前提**：隔离测试租户（如 `000000`），部署最新 `commerce`、`gateway` 与 `Saber`；至少存在 1 个启用状态分类、1 个启用服务商及其有效权益版本，以及 1 个可绑定的私有资源附件。
- **测试账号代号与最低权限（严禁记录密码、Token、客户端密钥或数据源凭据）**：
  - `OPS-EDIT`：具备 `commerce:catalog:view`、`commerce:catalog:edit`、`commerce:catalog:file`、`commerce:inventory:view`（无 `publish`/`delete`/`import`）。
  - `OPS-PUBLISH`：在 `OPS-EDIT` 基础上增加 `commerce:catalog:publish`。
  - `OPS-DELETE`：在 `OPS-PUBLISH` 基础上增加 `commerce:catalog:delete`。
  - `OPS-IMPORT`：在 `OPS-EDIT` 基础上增加 `commerce:inventory:import`（或具备完整后台管理权限的运营账号）。
  - `BUYER-A`：仅具备普通买家权限 `commerce:shop:view`、`commerce:shop:redeem`（无任何管理端目录权限）。
- **写操作数据前缀与清理要求**：
  - 所有新建测试商品名称/编码、SKU 名称/编码、卡密前缀与类目名称统一使用前缀 **`CATV2_TEST_`**。
  - **高风险保护规则**：严禁删除已有真实订单关联的商品或历史卡密记录；对于已上架的测试商品，清理前须先执行下架（`status = 3`），仅逻辑删除测试中新建且无订单引用的 `CATV2_TEST_*` 草稿/下架商品与测试类目，无法删除时统一置为下架/停用状态保留标记。

## 4. 测试用例

> 结果只能填写：`未执行`、`通过`、`失败`、`阻塞`或`不适用`。全部用例均需开启浏览器 DevTools（Console 与 Network 面板）同步核验前端交互与接口载荷。

### TC-01 页头 KPI、五段状态 Tabs 与单行即时筛选（防抖/交付胶囊/4 模排序）

- 优先级：P0
- 关联验收标准：`AC-02`
- 模块与页面入口：`/commerce/catalog`（`catalog.vue`、`product.vue`）
- 依赖与执行方式：独立（不共享写操作变更）；手工
- 前置条件：使用 `OPS-PUBLISH` 登录；测试租户下预先存在至少 1 件售罄/低库存 `CARD` 商品、1 件未绑权益 `SERVICE` 商品、1 件已上架正常商品与 1 件草稿商品（含不同 SKU 名称与编码）。
- 测试步骤：
  1. 进入 `/commerce/catalog`，记录页头 KPI 摘要（在售数、规格总数、待处理预警数）与顶部 5 段 Tabs（「全部」「出售中」「草稿箱」「已下架」「待处理预警」）计数。
  2. 点击页头预警 KPI 标签，观察是否切换至「待处理预警」Tab 及 Network `/blade-commerce/product/list` 请求参数；对比预警列表记录数与状态 Tab 计数。
  3. 切回「全部」，在关键词框快速连续输入某 SKU 编码（间隔 `< 300ms`），观察 Network 请求次数；清空输入框点击清除图标（×），观察是否仅触发 1 次列表请求。
  4. 依次点击交付类型分段胶囊（「全部」「卡密」「自动开通服务」「私有文件」）及切换排序下拉（「默认排序」「积分价从低到高」「积分价从高到低」「卡密余量由低到高」）。
- 预期结果：
  1. 页头 KPI 与状态 Tabs 计数一致；无冗余重复标题或独立占高大搜索卡片。
  2. 点击预警 KPI 自动切换至「待处理预警」Tab，请求携带 `alert_only=true`，列表总条数与 `status_counts.alert` 完全一致且每行健康度均为 `WARNING` 或 `ERROR`。
  3. 300ms 内连续输入仅在停顿后发 1 次 `/product/list`；点清除按钮仅发 1 次请求，无重复并发请求；输入 SKU 编码可精准命中所属商品且分页无重复行。
  4. 交付胶囊与 4 种排序均准确透传 `delivery_type` 与 `sort_by` 参数并正确重排列表；Console 零报错。
- 证据要求：保存页头 KPI + 状态 Tabs 计数截图及 Network `/product/list` 参数与响应截图。
- 清理要求：无写操作。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-02 列表/卡片双视图切换、跨视图选中同步与类目树单一折叠

- 优先级：P1
- 关联验收标准：`AC-02`、`AC-05`
- 模块与页面入口：`/commerce/catalog`（`category-tree-panel.vue`、`product.vue`、`product-card-grid.vue`）
- 依赖与执行方式：独立；手工
- 前置条件：使用 `OPS-PUBLISH` 登录；存在多级类目及对应商品。
- 测试步骤：
  1. 在桌面端点击左侧类目树仅有的折叠按钮收起/展开类目树，选中某父类目并切换「包含子类目」开关。
  2. 在表格视图勾选 1 件商品，点击右上角视图切换至「视觉卡片」视图，核对勾选状态与批量操作浮条是否同步保持。
  3. 在卡片视图中取消勾选或补充勾选另 1 件商品，切回「列表视图」，检查表格复选框状态。
- 预期结果：
  1. 左侧类目树仅存在单一折叠入口，无旧版冗余「隐藏类目树」按钮；点击类目与切换「包含子类目」正确触发 `category_id` 与 `include_descendants` 筛选并重置页码至第 1 页。
  2. 列表视图与卡片视图间切换时选中商品集合与顶部批量操作浮条保持完全同步；卡片以 3 列网格清晰展示封面/图标占位、健康度徽章、价格与快捷操作，Console 无报错。
- 证据要求：保存卡片视图选中态与类目树收起态截图。
- 清理要求：清空已选复选框。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-03 主表健康度、原地改积分价（含 48205 CAS 冲突）、快捷上下架与展开行 SKU 工作台

- 优先级：P0
- 关联验收标准：`AC-03`、`AC-05`
- 模块与页面入口：`/commerce/catalog`（主表、`product-inline-price.vue`、`product-sku-expand.vue`）
- 依赖与执行方式：独立（并发冲突步需双会话）；手工
- 前置条件：使用 `OPS-PUBLISH` 登录，准备 1 件单规格 `SERVICE` 商品 `CATV2_TEST_SVC_1`（已绑定版本）与 1 件多规格商品 `CATV2_TEST_MULTI_1`。
- 测试步骤：
  1. 检查主表「交付与履约健康度」列对 `CARD` / `SERVICE` / `FILE` 的徽章与计数明细展示。
  2. 点击单规格商品 `CATV2_TEST_SVC_1` 行内编辑价格图标，先输入 `0` 按回车，再输入有效正整数新价格按 `Esc`，最后输入新价格按 `Enter` 保存。
  3. **并发冲突测试**：用另一会话在工作台修改 `CATV2_TEST_SVC_1` 价格并保存提升 `lock_version`；回到原会话不刷新直接再次原地改价保存触发 `48205`，随后点击内联「加载最新」按钮并重新保存。
  4. 点击主表「上架/下架」`el-switch` 对未绑资源/无启用规格商品尝试快捷上架；再对已上架测试商品执行快捷下架（先点确认框取消，再点确认）。
  5. 展开多规格商品 `CATV2_TEST_MULTI_1`，检查 `FILE` SKU 文件名回显、原地修改展开行 SKU 积分价以及切换 SKU 启停开关。
- 预期结果：
  1. 输入 `0` 时内联校验拦截不发请求；按 `Esc` 取消不提交；按 `Enter` 成功调用 `saveSku`（Network 校验请求体保留 `SERVICE` 的 `provider_code`/`entitlement_version_id` 且无只读字段），保存后自动收起并刷新列表。
  2. 触发 `48205` 时保留输入草稿并展示冲突告警；点击「加载最新」更新版本并清空冲突态后可再次保存成功。
  3. 未就绪商品快捷上架被前置拦截弹出提示；快捷下架取消不发请求，确认后切换为已下架并刷新计数。
  4. 展开行正常显示 SKU 列表及绑定文件名，SKU 原地改价与启停开关即时生效；行操作按频率排序（已上架商品「删除」禁用）。
- 证据要求：保存 `48205` 冲突恢复态截图及 Network `saveSku` 载荷截图。
- 清理要求：将测试商品价格与状态恢复或留待最终清理。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-04 就地共享 CardImportDialog 补卡密闭环与 `/commerce/inventory` 无损回归

- 优先级：P0
- 关联验收标准：`AC-05`
- 模块与页面入口：`/commerce/catalog`（主表行/展开行）及 `/commerce/inventory`
- 依赖与执行方式：独立；手工
- 前置条件：使用 `OPS-IMPORT` 登录；存在 1 件低库存或 0 库存测试卡密商品 `CATV2_TEST_CARD_1`（至少 1 个启用卡密 SKU）。
- 测试步骤：
  1. 在 `/commerce/catalog` 定位 `CATV2_TEST_CARD_1`（在「待处理预警」Tab 中查看更佳），点击行操作「补卡密」（同时验证展开行 SKU 的「补卡密」入口）。
  2. 在弹出的 `CardImportDialog` 中核对商品/SKU 锁定信息，输入含重复行与空行的测试卡密（如 `CATV2_TEST_C01`、`CATV2_TEST_C01`、`CATV2_TEST_C02`），点击「预览校验」后点击「确认入库」。
  3. 观察入库后当前列表、展开行库存与页头预警计数是否立即更新（若为第 2 页最后一条预警商品，核对是否自动回退第 1 页）。
  4. 前往 `/commerce/inventory` 点击「批量导入卡密」，验证全局模式卡密分组下拉加载、CSV/手动预览入库及双表刷新是否完全正常。
- 预期结果：
  1. 锁定模式下弹窗直接展示目标商品与规格，Network 中 **不发** `/blade-commerce/product/list` 全量检索请求。
  2. 预览准确识别唯一有效卡密数并生成 `preview_digest`，确认入库携带稳定 `request_id` 成功导入 2 条。
  3. 弹窗关闭后仍在 `/commerce/catalog` 页面内，该商品库存实时 `+2`、健康度与预警计数同步刷新。
  4. `/commerce/inventory` 全局导入、路由 `?sku_id=` 预填及批次/卡密双表刷新无任何退化。
- 证据要求：保存补卡密前后库存/预警计数变化截图及 Network 请求记录截图。
- 清理要求：测试完成后将该测试商品下架（若导入了卡密，按规范保留或停用标记，禁止强行物理删除已有批次关联）。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-05 统一 ProductEditorDrawer 单/多规格编辑、覆盖/绑资源与受控删除验证

- 优先级：P0
- 关联验收标准：`AC-03`
- 模块与页面入口：`/commerce/catalog`（`product-editor-drawer.vue`、`product-sku-editor-list.vue`）
- 依赖与执行方式：独立；手工
- 前置条件：使用 `OPS-DELETE` 登录；准备测试图片（PNG/JPG，`< 2MB`）与私有测试文件。
- 测试步骤：
  1. 点击页头「新增商品」，填写名称 `CATV2_TEST_MULTI_NEW`、选择类目、上传商品封面、添加 2 个卖点标签、使用模板生成使用指南并设置自定义兑换须知。
  2. 开启「启用多规格」开关，验证自动扩展为 2 条 SKU 表单；继续新增第 3 条 SKU（测试 `SERVICE` 类型时核对服务商继承），分别设置价格并保存草稿。
  3. 点击既有单规格与多规格商品的「编辑」按钮，确认均打开新版 `ProductEditorDrawer`（无老旧 `FormDialog` 或独立 `SkuDrawerContent` 出现）。
  4. 在多规格商品编辑态关闭「启用多规格」开关，观察阻断提示；删除 1 条新建无引用 SKU 并保存；再对已有订单/卡密引用的 SKU 尝试移除并提交（验证 `48216` 保护提示与草稿保留）。
- 预期结果：
  1. 单/多规格全流程均在唯一 `ProductEditorDrawer` 内完成，封面、卖点、指南、须知与多条 SKU 单事务原子保存成功。
  2. 当 SKU 数量 `> 1` 时关闭多规格开关被明确拦截并保留 `multiSkuEnabled = true`；删除无引用 SKU 通过 `removed_skus[]` 成功逻辑删除；删除已有引用 SKU 时后端返回 `48216` 且前端保留当前草稿与 `removed_skus` 提示改用停用。
  3. 全流程无任何 `FormDialog` 降级分支或 Console 错误。
- 证据要求：保存统一多规格工作台配置截图与 `onestop-submit` Network 请求/响应截图。
- 清理要求：测试后逻辑删除 `CATV2_TEST_MULTI_NEW`（草稿状态）。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-06 右侧买家多规格三态预览、上架就绪度自检与多规格复制为草稿

- 优先级：P0
- 关联验收标准：`AC-03`
- 模块与页面入口：`/commerce/catalog`（`product-editor-drawer.vue`、`product-buyer-preview.vue`）
- 依赖与执行方式：依赖 `TC-05` 创建的多规格测试商品 `CATV2_TEST_MULTI_NEW`（或任意多规格测试品）；手工
- 前置条件：使用 `OPS-PUBLISH` 登录。
- 测试步骤：
  1. 打开多规格商品编辑工作台，在右侧 `ProductBuyerPreview` 区域点击不同规格胶囊，并切换「商品卡片 / 详情弹窗 / 使用指引」三个预览视图。
  2. 故意清空某个启用规格的绑定资源或将所有规格置为停用，观察底部「上架就绪度自检」清单项与「保存并上架」按钮状态；补全后再观察就绪度变化。
  3. 对多规格且已包含卡密库存或服务绑定的商品点击行操作「复制为草稿」。
- 预期结果：
  1. 右侧多规格胶囊切换实时联动价格、库存（大整数库存无科学计数法或精度截断）与权益/文件绑定详情。
  2. 就绪度自检清单逐项实时反馈阻断项/警告项，全部就绪时底部变为就绪态。
  3. 「复制为草稿」生成全新编码的草稿商品并自动打开工作台：完整保留原全部有效 SKU 名称/价格/启停态与 `SERVICE`/`FILE` 绑定，且 **卡密库存严格为 0**。
- 证据要求：保存右侧多规格预览 + 就绪度清单截图及复制后的新草稿详情截图。
- 清理要求：删除复制产生的 `CATV2_TEST_*` 草稿商品。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-07 批量安全运营操作（上下架/改类目/删除）与局部失败恢复

- 优先级：P0
- 关联验收标准：`AC-04`
- 模块与页面入口：`/commerce/catalog`（批量操作浮条）
- 依赖与执行方式：独立（提前准备 3 件测试商品：`CATV2_TEST_B1` 可上架草稿、`CATV2_TEST_B2` 未绑资源不可上架草稿、`CATV2_TEST_B3` 已上架商品）；手工
- 前置条件：使用 `OPS-DELETE` 登录。
- 测试步骤：
  1. 勾选 `CATV2_TEST_B1` 与 `CATV2_TEST_B2`，点击顶部批量浮条「批量上架」并确认。
  2. 观察顶部局部失败 `<el-alert>` 明细、列表刷新后复选框是否仅自动重选 `CATV2_TEST_B2`。
  3. 勾选 `CATV2_TEST_B1`（此时已上架）与 `CATV2_TEST_B2`（草稿），点击「移动类目」选择目标启用类目并确认。
  4. 继续勾选已上架 `CATV2_TEST_B3` 与可删草稿 `CATV2_TEST_B2`，点击「批量删除」并确认。
- 预期结果：
  1. 批量上架：`CATV2_TEST_B1` 独立成功变为出售中；`CATV2_TEST_B2` 失败并在顶部展示精确失败原因，列表刷新后仅自动勾选最新的 `CATV2_TEST_B2`（含刷新后的 `lock_version`）。
  2. 批量移动类目：全部迁移至目标类目，选择状态清空。
  3. 批量删除：`CATV2_TEST_B2` 成功删除，`CATV2_TEST_B3` 因已上架被 `48216` 拦截并清晰列于失败明细且保持自动选中。
  4. 批量操作进行中分页、刷新、复选框锁定不可点击；Console 零异常。
- 证据要求：保存局部失败 `<el-alert>` 明细及自动重选失败行截图，以及 Network `batch-status`/`batch-remove` 响应截图。
- 清理要求：下架 `CATV2_TEST_B1` 与 `CATV2_TEST_B3` 并删除其余草稿测试数据。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-08 细粒度权限边界与买家端数据隔离验证

- 优先级：P0
- 关联验收标准：`AC-01`、`AC-02`、`AC-03`、`AC-04`
- 模块与页面入口：`/commerce/catalog`、`/commerce/shop`
- 依赖与执行方式：需使用 `OPS-EDIT` 与 `BUYER-A` 分别独立登录（不共享登录态）；手工
- 前置条件：分别准备 `OPS-EDIT`（无 `publish`/`delete`/`import`）与 `BUYER-A`。
- 测试步骤：
  1. 使用 `OPS-EDIT` 登录访问 `/commerce/catalog`，检查主表快捷上下架开关、行内「补卡密」「删除」入口、批量浮条「批量上架/下架/删除」按钮，并打开1件已上架商品编辑抽屉。
  2. 使用 `BUYER-A` 登录访问 `/commerce/shop`（并抓取 Network `GET /blade-commerce/shop/products` 响应），核对返回 JSON 字段。
- 预期结果：
  1. `OPS-EDIT`：无权按钮（快捷开关、补卡密、删除、批量上下架/删除）全部隐藏或降级为静态标签；打开已上架商品编辑工作台自动进入只读态；即使手动构造 `onestop-submit` 含 `initial_cards` 或 `publish=true` 请求，后端也返回 `403` 拦截。
  2. `BUYER-A`：`/blade-commerce/shop/products` 响应 **不包含** `status_counts`、`health_level`、`zero_stock_sku_count`、`low_stock_sku_count`、`unbound_sku_count`、`bound_summary` 等管理端字段。
- 证据要求：保存 `OPS-EDIT` 只读工作台截图与 `BUYER-A` `/shop/products` Network 脱敏响应结构截图。
- 清理要求：无写操作，退出登录即可。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-09 浅/深/自定义主色主题与 1440px / 1024px / 375px 三视口响应式巡检

- 优先级：P1
- 关联验收标准：`AC-06`
- 模块与页面入口：`/commerce/catalog`（列表/卡片视图、批量浮条、展开行、编辑抽屉、补卡密弹窗）
- 依赖与执行方式：依赖 `TC-01`~`TC-08`；手工
- 前置条件：使用 `OPS-DELETE` 登录。
- 测试步骤：
  1. 在浅色主题、深色主题及非默认自定义主色（如紫色/绿色）下，依次检查状态 Tabs、健康度徽章、卡片选中态、批量浮条、行内改价框、统一编辑抽屉双栏与买家实时预览对比度。
  2. 分别切换浏览器视口宽度至 `1440px`、`1024px`、`375px`，检查页面布局、类目树/下拉切换、状态 Tabs、筛选栏、表格操作列、编辑抽屉堆叠与 `#footer` 按钮可达性。
- 预期结果：
  1. 三种主题下文字、边框、选中态与语义徽章（绿/蓝/橙/红/灰）均保持清晰可读对比度，无白底白字或硬编码色块突兀现象。
  2. `1440px`：左类目树 + 右工作区布局舒展；统一编辑抽屉左右双栏与右栏吸顶正常。
  3. `1024px`：工作台自动折叠为单列垂直排布且 `#footer` 保存按钮固定在视口底部可见，正文独立滚动。
  4. `375px`：左侧类目树隐藏并自动出现顶部类目下拉选择器；关键词/排序自动全宽换行；状态 Tabs 可顺滑横向滑动不撑破容器；卡片切换为 1 列；表格支持横向滑动且右侧 `fixed="right"` 操作列完整可达；全过程 Console 无报错。
- 证据要求：保存三视口（1440/1024/375）及深色/自定义主色关键页面截图。
- 清理要求：清理测试前新建的所有 `CATV2_TEST_*` 临时数据并恢复默认主题。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### 验收标准覆盖矩阵

| 验收标准 | 关联手工用例 | 关联自动化工程验证（已执行通过） |
| --- | --- | --- |
| `AC-01`（契约完整性与大整数安全） | `TC-08` | `go-blade` `check-proto.ps1`、`go test -v ./api/...`、`TestOpenAPIRouteCoverage`；`Saber` `type-check` 与 `BigInt` 单测 |
| `AC-02`（列表健康度、预警计数、排序与隔离） | `TC-01`、`TC-02`、`TC-08` | `go-blade` `services/commerce` 单测 & PG18 集成测试；`Saber` `commerce-admin.test.mjs`（Tabs/KPI 跳板/防抖/Clear 去重/4 模排序） |
| `AC-03`（单/多规格统一工作台与复制） | `TC-03`、`TC-05`、`TC-06`、`TC-08` | `go-blade` `SaveProductOneStop` & `DuplicateProduct` 单测/PG18 集成；`Saber` `commerce-admin.test.mjs`（统一工作台/100 SKU/`48216`/`SERVICE`继承/并发丢弃/`BigInt` 预览） |
| `AC-04`（批量安全运营闭环） | `TC-07`、`TC-08` | `go-blade` `Batch*` 单测；`Saber` `commerce-admin.test.mjs`（确认取消/`>50`/权限锁/局部失败重选/`batchBusy`） |
| `AC-05`（高频原地交互与就地补卡密） | `TC-02`、`TC-03`、`TC-04` | `Saber` `commerce-admin.test.mjs`（`product-inline-price`、`handleQuickPublishSwitch`、`handleToggleSkuStatus`、`RowActions`、`CardImportDialog` & `inventory.vue`） |
| `AC-06`（全端质量门禁、主题视口与文档） | `TC-09` | `Saber` `type-check`、`style-audit`、`i18n-audit`、`test:i18n`、`commerce-admin.test.mjs`（49/49）、`build`、Prettier、无 Avue 扫描；`go-blade` `check.ps1` |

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
- 遗留风险：真实部署环境下多种主题组合（浅/深/自定义主色）与 `1440px`/`1024px`/`375px` 像素级视口渲染仍待浏览器人工复核。
- 说明：工程侧 `go-blade` 静态检查、契约/单元测试与 PG18 集成回归，以及 `Saber` 全部静态门禁、49/49 专项单测与生产构建均已执行通过，具备进入目标联调环境执行手工验收条件（需求索引保持「开发中」）。

## 7. 变更记录

| 日期 | 版本 | 变更内容 | 修改人 |
| --- | --- | --- | --- |
| 2026-12-03 | 0.1 | 初稿：编写覆盖 `AC-01`~`AC-06` 的 9 项完整状态链手工用例、覆盖矩阵、角色代号及数据清理规则 | Antigravity |
