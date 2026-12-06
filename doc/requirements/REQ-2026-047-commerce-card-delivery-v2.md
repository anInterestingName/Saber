# 卡密多规格一对一交付、复合卡密格式与库存工作台升级需求文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 需求名称 | 卡密多规格一对一交付、复合卡密格式与库存工作台升级 (Card Delivery v2) |
| 需求编号 | `REQ-2026-047` |
| 文档版本 | `0.2` |
| 所属模块 | Commerce、Gateway、Saber |
| 目标版本/迭代 | `BE-01`~`BE-06` 与 `FE-01`~`FE-06` 全量开发、双仓自动化门禁与 PG 18 集成测试通过，待目标环境人工验收 |
| 文档状态 | 开发中 |
| 产品负责人 | 待指定 |
| 技术负责人 | Antigravity |
| 创建日期 | `2026-12-06` |
| 最后更新日期 | `2026-12-06` |
| 关联事项 | [需求索引](../requirements-index.md) · [数据库设计](../database/DB-REQ-2026-047-commerce-card-delivery-v2.md) · [详细设计](../design/DESIGN-REQ-2026-047-commerce-card-delivery-v2.md) · [测试文档](../test/TEST-REQ-2026-047-commerce-card-delivery-v2.md) · [工单总计划](../../../go-blade/.scratch/commerce-card-delivery-v2/plan.md) · [工程规格](../../../go-blade/.scratch/commerce-card-delivery-v2/spec.md) |

---

## 2. 摘要与目标

### 2.1 摘要

当前积分商城卡密（`CARD`）业务存在三项核心体验与运维短板：
1. **多规格无法差异化交付**：兑换地址（`redeem_url`）、主按钮文案（`usage_button_text`）、使用说明（`usage_guide`）与兑换须知（`exchange_notice`）仅存在于商品（SPU）层，同一商品下不同区域/版本规格（SKU）无法各自设置独立兑换网址与激活说明；同时仅支持单行纯卡密，无法优雅交付及分段复制“账号--密码--辅助邮箱--2FA密钥”等复合卡密。
2. **卡密库存难以按规格查看与排查**：[inventory.vue](../../src/views/commerce/inventory.vue) 仅支持手输 19 位 `sku_id`/`batch_id`，列表只展示裸 ID 与 `******`，缺乏商品名、规格名、批次来源备注、订单号、售出时间、批次消耗分布及规格库存健康度汇总；同时补货下拉列表依赖前端 N+1 逐个查询商品详情。
3. **库存运维缺少批量管控与容错**：不支持勾选批量停用/启用/逻辑删除未售卡密、不支持按批次整批管控及未售废卡清理、不支持错导规格转移；唯一约束锁定全行导致误导删卡后无法重导；导入时遇到单条重复即整批失败且缺乏非标上游数据清洗工具。

本需求围绕**“SPU 兜底 + SKU 一对一覆写”、“整行加密 + 复合格式模板 + 异常原文降级”、“零明文库存工作台 + 盲索引反查 + 批量管控与删后重导”**对全链路进行系统升级。

### 2.2 需求目标

1. **实现 SKU 一对一差异化交付与复合卡密支持**：在保留商品（SPU）通用默认配置及**商品统一退换策略（`refundable`）**的前提下，支持每个 `CARD` SKU 一对一独立配置兑换地址、主按钮文案、分步使用说明、兑换须知（继承 / 前置追加 / 完全覆盖）与卡密格式模板（单行原样 / 多段结构化），并在下单时写入不可变成交快照；买家取货时支持分字段独立一键复制、敏感字段遮罩以及非标行自动降级整行原文。
2. **重构零明文卡密库存工作台**：支持「卡密明细」「导入批次」「规格库存汇总」三视角；提供商品→规格联动分组筛选、顶部状态计数栏（`StatusTabs`）、订单号/时间范围筛选与 HMAC 盲索引原文精准定位；通过单次聚合接口 `/inventory/sku-options` 消除前端 N+1 拉取。
3. **补齐勾选与整批批量操作及未售删后重导**：支持勾选批量停用/启用/逻辑删除未售卡密与事务内重加密跨规格转移；支持按批次整批停用/启用/清理未售废卡；通过 PostgreSQL 部分唯一索引（`WHERE is_deleted = 0`）支持未售卡密逻辑删除后重新导入，同时永久锁定并保护已售卡密。
4. **增强上游非标货源导入体验**：导入弹窗支持自定义批次来源备注、`.csv`/`.txt` 导入、浏览器本地非标格式清洗助手（分隔符归一化、去行首序号与键值前缀、空行块合并、首行字段映射核对）以及「自动跳过重复」与「严格/宽松校验」开关。

### 2.3 非目标

- **不放开后台卡密明文查看与后台明文导出**：后台列表、详情、接口与导出维持现有零明文安全基线（固定展示 `******`），仅保留买家端本人取货解密及 TXT 导出。
- **退换策略 `refundable` 不下沉到 SKU**：按产品确认，退换开关继续统一在商品（SPU）级配置，不在规格级一对一覆写。
- **不支持单批次/单卡粒度的异构格式模板**：格式模板绑定在商品/SKU 维度并固化到订单项快照，避免单笔多份订单展示割裂；非标个例通过「宽松入库 + 买家端自动降级原文」解决。
- **不新增权限码或改动支付/积分账本契约**：全部复用已有 `commerce:catalog:*`、`commerce:inventory:*`、`commerce:shop:*`、`commerce:me:*` 权限体系。

---

## 3. 用户故事与范围

### 3.1 用户故事

| 故事编号 | 优先级 | 用户故事 | 典型场景 | 依赖 |
| --- | --- | --- | --- | --- |
| `US-001` | Must | 作为商品运营，我希望同一卡密商品下的不同规格可以一对一设置专属兑换地址、按钮文案、使用说明、兑换须知与多段卡密格式模板，而共同部分仍可直接继承商品默认配置。 | 在 Steam 充值卡商品下配置美区、港区、日区 3 个规格，美区与日区各自填写专属兑换链接和步骤，港区全部留空自动继承商品默认；在 AI 成品号商品下配置 `账号----密码----辅助邮箱----2FA密钥` 模板。 | 无 |
| `US-002` | Must | 作为商城买家，我在弹窗切换不同规格时能看到对应规格的兑换入口、使用说明与须知；下单取货时，复合卡密能按字段拆分展示并支持逐项一键复制和敏感项遮罩。 | 买家购买 1 份 AI 成品号后，在取货工作台点击「复制账号」「复制登录密码」「复制 2FA 密钥」，开启「隐藏敏感内容」时仅密码与 2FA 掩码；遇到非标行时自动降级展示完整原文。 | `US-001` |
| `US-003` | Must | 作为库存管理员，我希望在库存管理页直接按商品/规格下拉筛选，查看同一规格的卡密明细、批次消耗分布和规格库存健康汇总，并能通过卡密原文反查具体订单。 | 运营进入 `/commerce/inventory`，按商品→规格快速定位到某规格卡密，查看已售卡关联订单号（滑出订单快照抽屉），或在「卡密原文反查」输入客户提供的串号精准定位该卡状态与归属订单。 | 无 |
| `US-004` | Must | 作为库存管理员，我希望能批量停用/启用/逻辑删除未售错导卡密、整批清理问题批次或把未售卡转移到正确规格，且删除后的未售卡密可以重新导入。 | 运营误将 200 张卡导成错的规格，或发现某批次部分卡密无效：既可勾选批量逻辑删除或转移到目标规格，也可在批次页一键整批停用/清理未售废卡；清理后重新导入原卡密不再报重复错误。 | `US-003` |
| `US-005` | Should | 作为库存管理员，面对格式杂乱的上游卡密文本，我希望在导入弹窗里本地清洗分隔符/序号/多行块、自定义批次备注、并选择自动跳过重复与宽松放行。 | 上游发来 `1. 账号:a \| 密码:b` 或空行分隔多行块文本，运营在导入弹窗点击清洗按钮并核对首行映射后，勾选「自动跳过重复」一键完成入库。 | `US-001` |

### 3.2 范围内

1. **数据库与 Manifest（`000027_commerce_card_delivery_v2.up.sql`）**：扩展 `blade_commerce_product`、`blade_commerce_sku`、`blade_commerce_order_item`，并将 `blade_commerce_card` 去重索引重建为 `WHERE is_deleted = 0` 部分唯一索引及新增反查/订单查询索引；同步适配 `order/direct_fulfill.go` 在线直付/组合支付 `CARD` SKU 1:1 交付与格式快照固化。
2. **后端契约与业务（`go-blade`）**：更新 `commerce.proto`、Gateway DTO/路由/OpenAPI/RPC 策略；实现 `ResolveSKUDelivery` 与 `CardFormatSpec` 校验解析；升级下单快照与订单详情透出；新增/升级 `/inventory/sku-options`、`/inventory/card/lookup`、`/inventory/card/batch-status`、`/inventory/card/batch-delete`、`/inventory/card/scope-action`、`/inventory/card/transfer` 以及 `ListCards`/`ListCardBatches`/`PreviewCards`/`ImportCards`。
3. **前端工作台与买家体验（`Saber`）**：升级商品编辑工作台、SKU 一对一配置、卡密格式编辑器、买家预览/兑换弹窗/取货工作台/订单快照抽屉、库存工作台三视角与批量操作、补货弹窗清洗助手及中英双语词条。

### 3.3 范围外

| 事项 | 原因 | 后续安排 |
| --- | --- | --- |
| 后台卡密明文预览或未售卡密明文导出 | 安全合规红线（防止内部盗卡与日志泄露） | 保持零明文，售后查询统一走盲索引 |
| `refundable` 退换开关按 SKU 一对一覆写 | 保持商品售后规则心智统一 | 无计划 |
| 对存量历史已成交订单回填结构化模板 | 历史 `order_item` 保持成交时不可变快照 | 历史订单保持单行原样展示，兼容无误 |

### 3.4 工单规划索引

详细工单定义见 [工单总计划](../../../go-blade/.scratch/commerce-card-delivery-v2/plan.md) 与 [工程规格](../../../go-blade/.scratch/commerce-card-delivery-v2/spec.md)：
- **后端工单（6 个）**：`BE-01`（迁移与 Proto 契约）、`BE-02`（SKU 一对一交付与卡密格式域实现）、`BE-03`（下单不可变快照与订单详情）、`BE-04`（SKU 聚合选项、库存/批次增强列表与盲索引反查）、`BE-05`（导入跳重/严格宽松校验、批量停启删、整批范围操作与加密转移规格）、`BE-06`（Gateway DTO/路由/OpenAPI/RPC 同步与 PG 集成回归）。
- **前端工单（6 个）**：`FE-01`（TS 类型、API、结构化解析/清洗纯函数与双语词条）、`FE-02`（商品/SKU 一对一交付与格式编辑器及展开行直达）、`FE-03`（买家预览、兑换弹窗联动、分项复制/降级取货与订单快照）、`FE-04`（库存工作台三视角、商品/规格筛选、盲索引反查与批量管控）、`FE-05`（导入弹窗聚合下拉、自定义备注、本地清洗助手与跳重/模式开关）、`FE-06`（单测、全端门禁构建与测试文档编写）。

---

## 4. 业务流程

### 4.1 流程说明

1. **多规格一对一配置与实时生效**：运营在商品编辑抽屉设置商品默认配置（及统一退换开关），并对需要的 `CARD` SKU 单独覆写兑换地址、按钮文案、使用说明、兑换须知及卡密格式模板。服务端通过 `ResolveSKUDelivery` 计算每个 SKU 的 `effective_*` 字段返回给前端。
2. **非标货源导入与去重校验**：运营在补货弹窗选择目标 SKU，填写自定义批次备注，必要时使用本地清洗助手将 `|` / 序号 / 多行块转为标准格式并核对首行字段映射；服务端预览按 `skip_duplicates` 与 `strict_format` 校验（对 `is_deleted = 0` 记录查重，已逻辑删除卡允许重导），确认后使用新版本密钥加密入库。
3. **成交快照与买家取货**：买家下单时服务端锁定 SKU 并把生效的交付字段与 `card_format_json` 写入 `blade_commerce_order_item`；买家取货时按订单项固化的模板拆解字段并支持逐项复制，遇非标行自动无感降级原文。
4. **库存运维与批量处置**：运营通过商品/规格联动筛选或 `POST` 盲索引定位卡密；支持勾选批量或按批次整批执行停用/启用/逻辑删除（硬拦截已售卡密）及未售卡密事务内重加密转移规格。

### 4.2 业务流程图

~~~mermaid
flowchart TD
    A["运营配置 SPU 默认交付 + SKU 一对一覆写"] --> B["ResolveSKUDelivery 计算 effective_* 与 card_format"]
    B --> C["买家端切换 SKU 实时联动兑换入口/说明/须知"]
    C --> D["下单 Redeem：事务固化 effective_* 与 card_format_json 到 OrderItem"]
    D --> E["买家取货：按快照模板分项卡片复制（非标行自动降级原文）"]

    F["运营导入卡密（可选本地格式清洗 + 首行映射核对）"] --> G["PreviewCards 校验（仅查重 is_deleted=0，支持跳重与严格/宽松）"]
    G --> H["ImportCards 加密落库并记录来源备注"]
    H --> I["库存工作台：商品/规格筛选 · 盲索引反查 · 勾选/整批停启删 · 转移规格"]
    I -- "逻辑删除未售卡" --> J["is_deleted=1 从活跃部分唯一索引释放，允许重导"]
    I -- "转移规格" --> K["事务内解密验签 -> 目标规格查重 -> 目标 AAD 重加密"]
~~~

### 4.3 异常与替代流程

| 编号 | 触发条件 | 系统行为 | 用户/运营提示 | 数据是否改变 |
| --- | --- | --- | --- | :---: |
| `EX-001` | 批量删除或整批清理范围内包含已售（`status = 2`）卡密 | 勾选接口对混入的已售 ID 拒绝或安全跳过（按操作语义）；整批接口自动跳过已售卡并准确汇报 `succeeded_count` 与 `skipped_sold_count` | 提示“已售卡密受履约不可变保护已跳过，本次清理 X 张未售卡” | 仅变更未售记录 |
| `EX-002` | 导入开启 `strict_format = true` 时遇到段数不足或必填段为空 | 预览阶段返回 `valid = false` 与 `FORMAT_MISMATCH` 错误明细（含行号与原因，**不回显卡密明文**） | 提示第 N 行格式不匹配，引导使用“清洗助手”或切换“宽松模式” | 否 |
| `EX-003` | 导入开启 `skip_duplicates = true` 但过滤后有效条数为 `0` | 返回 `valid = false` 与 `preview_digest = ""`，阻止空批次入库 | 提示“过滤重复与已存在记录后可入库条数为 0” | 否 |
| `EX-004` | 转移规格时目标规格下已存在相同卡密内容 | 目标 SKU 查重命中，事务拒绝该批转移或逐条汇报冲突（严格全批事务一致或明确部分失败明细） | 提示目标规格存在重复卡密，未发生数据损坏 | 否 |
| `EX-005` | SKU 保存非法 `redeem_url`（非 `http`/`https` 或超 500 字节）或非法 `card_format`（字段数 `< 2` 或 `> 8`、缺分隔符） | 网关与领域层双重拒绝并返回 `400` | 表单项提示具体配置错误 | 否 |
| `EX-006` | 买家查看历史上以宽松模式入库的非标卡密，或修改 SKU 模板前的旧单 | `parseCardContent` 无法按模板拆分时自动回退整行原文卡片并标注原因提示 | 买家完整看到全部原始内容并可一键复制整条 | 否 |
| `EX-007` | 盲索引反查输入的卡密在当前租户下无匹配记录（含已逻辑删除记录） | 返回空列表，不报错、不泄露其他租户数据 | 列表显示“未找到匹配该卡密的有效库存记录” | 否 |

---

## 5. 功能需求与验收标准

### 5.1 REQ-001 SKU 一对一交付配置与商品级统一退换

- **需求说明**：`SKU` 支持独立设置 `usage_button_text`（`<= 40`）、`redeem_url`（`http`/`https` 且 `<= 500B`）、`usage_guide_mode`（`inherit`/`custom`）+ `usage_guide`、`notice_mode`（`inherit`/`prepend`/`override`）+ `exchange_notice`、`card_format_mode`（`inherit`/`custom`）+ `card_format`；`refundable` 保持仅在 `Product`（SPU）层维护；`SaveProductOneStop`、`SaveSKU`、`DuplicateProduct` 均支持并推进对应 `sale_revision`。
- **验收标准**：
  - `AC-001`：Given 同一商品配置默认地址 `A` 与默认说明，SKU1 覆写地址 `B`、SKU2 留空继承；When 查询商品详情并切换 SKU1/SKU2；Then SKU1 的 `effective_redeem_url` 为 `B`，SKU2 为 `A`；修改商品默认地址为 `A2` 后，SKU2 立即变为 `A2` 而 SKU1 仍保持 `B`。
  - `AC-002`：Given `SaveSKU` 或 `SaveProductOneStop` 传入非法 `redeem_url`（如 `javascript:alert(1)`）或非 `CARD` 商品传非空 `redeem_url`/`card_format`；Then 服务端拒绝返回 `400`。
  - `AC-003`：Given 复制包含多规格独立配置的商品；When 调用 `DuplicateProduct`；Then 新草稿各 SKU 完整继承原 SKU 的独立交付配置与格式模板；`refundable` 仅随商品复制且 SKU 无退换覆写项。

### 5.2 REQ-002 复合卡密格式模板、校验与买家分项交付

- **需求说明**：定义 `CardFormatSpec`（`mode`: `plain` | `structured`；`delimiter`: 非空且 `<= 16` 字节；`fields`: 2~8 项，含 `label`/`required`/`sensitive`）。`order.Redeem` 事务将生效的 `effective_*` 与 `card_format_json` 固化到 `blade_commerce_order_item`。前端取货工作台支持按字段独立复制、敏感项遮罩、空选填项隐藏、结构化 TXT 导出及非标行自动降级原文。
- **验收标准**：
  - `AC-004`：Given SKU 配置 `账号(必填)--登录密码(必填,敏感)--2FA(选填,敏感)`，下单成交后修改该 SKU 的地址与模板；When 买家查询该历史订单与取货；Then 订单仍返回下单时固化的旧地址与旧模板并正确分项展示，且切换防肩窥遮罩时仅敏感项掩码、账号保持可见。
  - `AC-005`：Given 订单内含一条缺少选填段的卡密与一条非标格式卡密；When 买家取货；Then 缺选填段卡隐藏空栏且其余字段正常分项复制，非标卡密自动降级显示完整原文与「复制整条」按钮，零截断、零报错。

### 5.3 REQ-003 卡密库存三视角工作台、联动筛选与盲索引反查

- **需求说明**：新增 `GET /blade-commerce/inventory/sku-options` 单次 SQL 返回全租户有权限的 CARD 商品、SKU、生效配置与可售/已售/停用计数。升级 `ListCards`（支持 `product_id`/`sku_id`/`batch_id`/`status`/`order_no`/`from_time`/`to_time`，返回商品/规格/批次/订单号/时间戳与 `status_counts`）与 `ListCardBatches`（支持 `product_id`/`sku_id` 与分布统计）。新增 `POST /blade-commerce/inventory/card/lookup` 基于 `Keys.Hash` 盲索引定位（**禁止 `GET` 查询串传卡密原文**，禁止网关日志打印请求卡密字段）。
- **验收标准**：
  - `AC-006`：Given 库存页与导入弹窗加载；Then 仅调用 1 次 `/inventory/sku-options` 即可渲染全部商品→规格分组选项与规格库存汇总看板，不再发起 N+1 次 `/product/detail`。
  - `AC-007`：Given 在卡密明细按商品、按具体 SKU、按批次、按订单号或按时间范围筛选；Then 分页记录与顶部 `StatusTabs` 分布计数实时准确联动；点击已售卡订单号可滑出订单详情抽屉。
  - `AC-008`：Given 运营通过 `POST /inventory/card/lookup` 输入某已售复合卡密整行原文；Then 精确返回该卡所在商品、规格、批次与订单号，且返回体与日志中均不含可逆明文。

### 5.4 REQ-004 批量操作、整批管控、跨规格转移与未售删后重导

- **需求说明**：
  1. `000027` 将 `blade_commerce_card` 唯一防重索引重建为 `WHERE is_deleted = 0` 部分唯一索引。
  2. 新增 `POST /inventory/card/batch-status`（勾选批量停用/启用，单次 1~200 条）、`POST /inventory/card/batch-delete`（仅允许删除未售卡密 `status IN (1, 3) AND order_item_id IS NULL`，遇到已售卡密拒绝变更并返回受保护提示）、`POST /inventory/card/scope-action`（按 `batch_id` 整批停用/启用/清理未售，或按 `sku_id` 清理已停用卡密）、`POST /inventory/card/transfer`（勾选未售卡密跨规格转移：事务内校验原密文解密、目标 SKU 查重、使用目标 `product_id + sku_id` AAD 重加密并重算 `ContentHash`、生成转移批次）。
- **验收标准**：
  - `AC-009`：Given 勾选 5 张未售卡执行批量停用/启用或批量逻辑删除；Then 状态变更或 `is_deleted = 1` 精确生效；若请求篡改传入已售卡 ID 执行删除或转移，服务端严格拦截拒绝。
  - `AC-010`：Given 某批次含 3 张可售、2 张已售、1 张已停用；When 执行整批清理未售；Then 4 张未售卡密全部逻辑删除，2 张已售卡密完整保留且返回明确跳过计数。
  - `AC-011`：Given 某未售卡密已被逻辑删除；When 重新预览并导入相同明文到同一 SKU；Then 预览与入库成功（`is_deleted = 0` 唯一索引放行）；若原卡密处于已售状态，重新导入仍被 `EXISTS` 严格拦截。
  - `AC-012`：Given 将 3 张未售卡密从 SKU-A 转移到 SKU-B；When 转移完成后买家购买 SKU-B 并取货；Then 能用 SKU-B 的 `product_id + sku_id` 正确完成 AAD 认证解密，原 SKU-A 库存减少 3、目标 SKU-B 增加 3。

### 5.5 REQ-005 导入本地格式清洗、跳过重复与严格/宽松模式

- **需求说明**：`PreviewCards` 与 `ImportCards` 新增 `skip_duplicates`（默认 `false` 兼容旧调用，前端默认开启）与 `strict_format`（默认 `true`）；服务端在 `PreviewDigest` 中绑定 `skip_duplicates`、`strict_format` 与规范化后保留行摘要，防止预览后篡改参数绕过校验。前端导入弹窗放开 `source_name` 输入、支持 `.csv`/`.txt` 上传、内置纯前端「非标货源清洗助手」及首行映射预览。
- **验收标准**：
  - `AC-013`：Given 提交 5 行（含 1 行批内重复、1 行库中已存在），分别测试关闭与开启 `skip_duplicates`；Then 关闭时拦截报 `DUPLICATE`/`EXISTS`；开启时返回 `accepted_count = 3, skipped_duplicate_count = 1, skipped_exists_count = 1` 并可确认入库 3 张。
  - `AC-014`：Given 选中结构化 SKU 导入含序号、`｜` 分隔符或多行块文本；When 在弹窗使用清洗按钮、核对首行字段并分别用严格模式（拦截非标行）与宽松模式（放行非标行）提交；Then 严格模式精确指出异常行号，宽松模式成功入库且前端实时预览与后续取货自动降级原文。

---

## 6. 业务规则与约束

| 规则编号 | 规则 | 适用范围 | 违反时行为 |
| --- | --- | --- | --- |
| `BR-001` | 退换策略 `refundable` 仅保留在商品（SPU）级，全规格共享 | 商品目录、下单快照 | 不接受 SKU 级退换覆写参数 |
| `BR-002` | SKU 交付字段继承规则：`effective = trim(sku_val) \|\| trim(product_val)`；`notice_mode` 支持 `inherit`/`prepend`/`override` | `ResolveSKUDelivery` | `inherit` 模式下 `sku.exchange_notice` 须为空或忽略 |
| `BR-003` | `CardFormatSpec` 结构化模式字段数限制 `2 ~ 8`，分隔符非空 `1 ~ 16` 字节，至少包含 1 个必填字段 | 商品/SKU 校验 | 返回 `400` 参数无效 |
| `BR-004` | 已售卡密（`status = 2` 或 `order_item_id IS NOT NULL`）**永不可**停用、逻辑删除、跨规格转移 | 全库存写接口 | 服务端事务拦截或明确跳过（仅范围操作跳过已售） |
| `BR-005` | 卡密唯一防重仅约束 `is_deleted = 0` 记录，未售逻辑删除后可重导 | `blade_commerce_card` | 未删同密文返回 `EXISTS` / 冲突拦截 |
| `BR-006` | `LookupCardByContent` 仅接受 `POST` JSON，明文只在内存哈希计算，严禁记录入审计/访问日志或 URL | 网关、库存服务 | 返回匹配摘要，不回显明文 |
| `BR-007` | 跨规格转移卡密必须校验原密文解密并以目标 `product_id + sku_id` 重新执行 AES-GCM AAD 加密 | `TransferCards` | 解密失败或目标重入返回业务错误并整批回滚 |
| `BR-008` | 后台卡密列表、批次详情与查询接口永不返回明文且不提供后台卡密明文导出 | 后台全链路 | 固定返回 `******` |

---

## 7. 认证与访问边界

复用现有商城权限体系，**不新增菜单或权限码**：
- 目录与 SKU 一对一配置：`commerce:catalog:view`、`commerce:catalog:edit`
- 库存查询、SKU 汇总与盲索引反查：`commerce:inventory:view`
- 卡密预览与导入：`commerce:inventory:import`
- 批量停启、逻辑删除、整批范围操作与跨规格转移：`commerce:inventory:edit`
- 买家货架、下单与取货：`commerce:shop:view`、`commerce:shop:redeem`、`commerce:me:orders`、`commerce:me:delivery`

---

## 8. 数据与接口影响

| 影响项 | 是否涉及 | 需求层说明 | 关联设计 |
| --- | :---: | --- | --- |
| 数据库结构 | 是 | 扩展 `product`/`sku`/`order_item`，重建 `card` 部分唯一索引及新增索引 | [数据库设计](../database/DB-REQ-2026-047-commerce-card-delivery-v2.md) |
| Proto / HTTP API | 是 | 扩展 `SKU`/`OrderItem`/导入查询；新增 5 个库存管控与聚合 RPC | [详细设计](../design/DESIGN-REQ-2026-047-commerce-card-delivery-v2.md) |
| 历史数据迁移 | 是 | 存量 `sku` 自动填充 `inherit` 默认值；存量 `card` 原样保留，仅替换唯一索引定义 | [数据库设计](../database/DB-REQ-2026-047-commerce-card-delivery-v2.md) |
| 外部依赖 | 否 | 不新增 Go/npm 第三方包 | 不涉及 |

---

## 9. 变更记录

| 日期 | 版本 | 变更内容 | 原因 | 影响范围 | 修改人 |
| --- | --- | --- | --- | --- | --- |
| `2026-12-06` | `0.1` | 初稿：结合市场主流发卡实践与已确认交互原型 v2，明确 SKU 一对一交付、复合卡密格式模板、非标清洗与库存工作台全量优化方案 | 解决同商品多规格交付差异化、库存筛选、批量管控与复合卡密交付问题 | Commerce、Gateway、Saber | Antigravity |
| `2026-12-06` | `0.2` | 同步开发实现与双仓验证状态（`BE-01`~`BE-06` 与 `FE-01`~`FE-06` 完成开发与全套自动化门禁及 PG 18 集成测试），关联 [TEST-REQ-2026-047](../test/TEST-REQ-2026-047-commerce-card-delivery-v2.md)，状态保持「开发中」待人工环境验收 | 实现与测试文档归档 | Commerce、Gateway、Saber | Antigravity |
