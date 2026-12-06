# 卡密多规格一对一交付、复合卡密格式与库存工作台升级详细设计文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 功能/模块 | `api/proto/commerce/v1`、`services/commerce/internal/{model,persistence,catalog,inventory,order,server}`、`services/gateway/internal/handler`、`Saber` 商城管理与个人商城 |
| 设计编号 | `DESIGN-REQ-2026-047` |
| 文档版本 | `0.2` |
| 关联需求 | [REQ-2026-047](../requirements/REQ-2026-047-commerce-card-delivery-v2.md) |
| 关联数据库设计 | [DB-REQ-2026-047](../database/DB-REQ-2026-047-commerce-card-delivery-v2.md) |
| 关联测试文档 | [TEST-REQ-2026-047](../test/TEST-REQ-2026-047-commerce-card-delivery-v2.md) |
| 关联工单计划 | [工单总计划](../../../go-blade/.scratch/commerce-card-delivery-v2/plan.md) · [工程规格](../../../go-blade/.scratch/commerce-card-delivery-v2/spec.md) |
| 文档状态 | 开发中 |
| 设计负责人 | Antigravity |
| 评审人 | 后端 / 前端 / 数据库 / 测试（待指定） |
| 最后更新日期 | `2026-12-06` |

---

## 2. 总体架构与核心技术决策

### 2.1 架构总览

~~~mermaid
flowchart LR
    subgraph Saber["Saber 前端 (Vue 3 + TS)"]
        CAT["商品与 SKU 配置<br/>product-editor-drawer / product-sku-editor-list<br/>card-format-editor / product-sku-expand"]
        INV["卡密库存工作台<br/>inventory.vue (明细/批次/规格看板)<br/>card-import-dialog (清洗助手 + 跳重/宽松)"]
        BUY["买家体验<br/>shop-redemption-modal / product-buyer-preview<br/>card-use-workspace / order-detail-drawer"]
    end

    subgraph GW["go-blade Gateway"]
        DTO["commerce_dto.go & commerce_shop_ux.go<br/>(严格 JSON + 敏感请求防日志脱敏)"]
    end

    subgraph SVC["go-blade Commerce Service"]
        CATA["catalog<br/>ResolveSKUDelivery + CardFormatSpec"]
        ORD["order<br/>Redeem 快照固化 + GetOrder 透出"]
        INVS["inventory<br/>sku-options + 盲索引 + 批量/范围/转移"]
    end

    CAT -->|onestop-submit / sku/submit / detail| DTO
    INV -->|sku-options / list / lookup / batch-* / transfer / preview / import| DTO
    BUY -->|shop/product / shop/redeem / me/order / me/deliveries| DTO
    DTO -->|gRPC USER| CATA & ORD & INVS
    CATA & ORD & INVS --> PG[("PostgreSQL 18<br/>000027 部分唯一索引")]
~~~

### 2.2 关键技术决策 (`DEC-001` ~ `DEC-010`)

| 编号 | 决策 | 原因 | 影响 |
| --- | --- | --- | --- |
| `DEC-001` | **SPU 设默认 + SKU 一对一覆写**；`refundable` 统一留商品级 | 兼容同官网单改一处与异区/异构规格完全独立；商品列表退换标签心智保持统一 | 服务端 `ResolveSKUDelivery` 作为唯一继承合并真相 |
| `DEC-002` | **整行密文存储 + `CardFormatSpec` JSON 模板** | 保持现有一行一卡密加密、盲索引防重与批量入库架构零破坏；支持 2~8 段任意命名与敏感标注 | 模板变更不重加密历史卡密，匹配失败优雅降级原文 |
| `DEC-003` | **`blade_commerce_card` 改为 `WHERE is_deleted = 0` 部分唯一索引** | 支持未售错导卡密逻辑删除后重新导入，同时已售卡密严禁逻辑删除确保永久防重 | 保留完整批/卡审计记录，清空 SKU 未售卡后可删 SKU |
| `DEC-004` | **盲索引反查采用 `POST /inventory/card/lookup`** | 避免敏感卡密原文出现在 URL Query、Nginx/浏览器历史或网关日志中 | Gateway 请求体标记 `write_only`，按租户遍历或锁定 SKU 算 `Keys.Hash` 查询 |
| `DEC-005` | **后台维持零明文展示与无后台明文导出** | 企业级发卡安全基线，防止内部越权导卡泄密 | 列表继续固定 `******`，售后排查走盲索引 |
| `DEC-006` | **单次 SQL `/inventory/sku-options` 聚合 CARD 目录与库存分布** | 消除原有前端导入弹窗 N+1 并发 `getProduct` 请求 | 同时服务于筛选器、规格看板、快速补货弹窗 |
| `DEC-007` | **导入新增「本地清洗助手 + `skip_duplicates` + `strict_format`」** | 上游非标格式在浏览器本地洗净后核对首行映射再送审；服务端 `PreviewDigest` 绑定两开关与清洗后清单防止篡改 | 不影响既有 API 调用兼容性（两开关缺省兼容旧默认） |
| `DEC-008` | **跨规格转移 `TransferCards` 事务内解密重加密** | `Keyring` AAD 绑定了 `tenant + product + sku`，直接改 `sku_id` 会导致买家取货解密认证失败 | 按固定产品/SKU 锁序加锁防死锁，并生成审计转移批次 |
| `DEC-009` | **勾选批量接口上限 200 条；超分页大批量走 `scope-action`** | 控制单次 HTTP 载荷与事务锁持有时间；整批操作按 `batch_id`/`sku_id` 在服务端同库一次处置并自动跳过已售卡 | 兼顾灵活单选与百千级批次一键运维 |
| `DEC-010` | **买家端结构化解析严格“不截断、降级原文”** | 宽松模式入库或模板调整后的卡密可能段数不齐；宁可退回原文完整交付，也绝不丢失任何字符 | `cardUsagePresentation.ts` 提供纯函数解析与降级 |

---

## 3. 契约设计（Proto 与 HTTP 接口）

### 3.1 核心消息体定义（`api/proto/commerce/v1/commerce.proto`）

1. **`CardFormatField` & `CardFormat`**：
   ```protobuf
   message CardFormatField {
     string label = 1;     // 1~32 字符
     bool required = 2;    // 是否必填
     bool sensitive = 3;   // 前端防肩窥遮罩是否隐藏该段
   }

   message CardFormat {
     string mode = 1;                  // "plain" | "structured"
     string delimiter = 2;             // structured 时必填，1~16 字节（如 "----", "--", "|"）
     repeated CardFormatField fields = 3; // structured 时 2~8 项
   }
   ```
2. **商品与 SKU 扩展**：
   - `Product` / `SaveProductRequest` / `SaveProductOneStopRequest`：新增 `CardFormat card_format`。
   - `OneStopSKUInput` / `SaveSKURequest` / `SKU`：
     - 配置字段：`usage_button_text`、`redeem_url`、`usage_guide_mode`、`usage_guide`、`notice_mode`、`exchange_notice`、`card_format_mode`、`card_format`；
     - 展示计算字段（仅 `SKU` 响应返回）：`effective_usage_button_text`、`effective_redeem_url`、`effective_usage_guide`、`effective_exchange_notice`、`effective_card_format`。
   - `OrderItem`：新增 `CardFormat card_format`。
3. **库存读写与批量管控新增/扩展接口**：

| 方法名 | HTTP 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| `ListInventorySKUOptions` | `GET /blade-commerce/inventory/sku-options` | `commerce:inventory:view` | 单次 SQL 返回当前租户权限内全部 CARD 商品、SKU、生效地址/格式摘要及 `available_count`/`sold_count`/`disabled_count` |
| `ListCards`（扩展） | `GET /blade-commerce/inventory/card/list` | `commerce:inventory:view` | 新增 `product_id`、`order_no`、`from_time`、`to_time`；响应返回 `product_id`/`product_name`/`sku_name`/`sku_code`/`batch_source_name`/`order_no`/`create_time`/`sold_time` 及 `status_counts` |
| `ListCardBatches`（扩展） | `GET /blade-commerce/inventory/batch/list` | `commerce:inventory:view` | 支持 `product_id`/`sku_id`；`BatchSummary` 新增 `product_id`/`product_name`/`sku_name`/`sku_code`/`available_count`/`sold_count`/`disabled_count` |
| `LookupCardByContent` | `POST /blade-commerce/inventory/card/lookup` | `commerce:inventory:view` | 传入 `card_content`（`write_only`）与可选 `product_id`/`sku_id`；按候选 SKU 算 `Keys.Hash` 匹配活跃卡密，返回 `CardSummary` 列表（零明文） |
| `PreviewCards` / `ImportCards`（扩展） | `/inventory/preview` & `/inventory/import` | `commerce:inventory:import` | 新增 `skip_duplicates`、`strict_format`；`CardPreview` 返回 `accepted_count`、`skipped_duplicate_count`、`skipped_exists_count`、`relaxed_fallback_count` |
| `BatchSetCardStatus` | `POST /blade-commerce/inventory/card/batch-status` | `commerce:inventory:edit` | 1~200 个 `ids` 批量设 `1`/`3`，统一返回 `BatchCardOperationResult` |
| `BatchDeleteCards` | `POST /blade-commerce/inventory/card/batch-delete` | `commerce:inventory:edit` | 1~200 个 `ids` 批量逻辑删除未售卡密，严禁删除已售卡 |
| `BatchOperateCardsByScope` | `POST /blade-commerce/inventory/card/scope-action` | `commerce:inventory:edit` | 按 `batch_id`（`disable_available`/`enable_disabled`/`delete_unsold`）或 `sku_id`（`delete_disabled`）整批处置，自动跳过已售 |
| `TransferCards` | `POST /blade-commerce/inventory/card/transfer` | `commerce:inventory:edit` | 1~200 个未售 `ids` 转移至 `target_sku_id`，支持自定义 `source_name`，事务内解密重加密并生成 `transfer_batch_id` |

---

## 4. 关键算法与业务校验规则

### 4.1 `ResolveSKUDelivery(product, sku, tenantDefaultNotice)` 合并规则

1. `effective_usage_button_text = trim(sku.UsageButtonText) || trim(product.UsageButtonText)`
2. `effective_redeem_url = trim(sku.RedeemURL) || trim(product.RedeemURL)`
3. `effective_usage_guide`：若 `sku.UsageGuideMode == "custom"` 则取 `trim(sku.UsageGuide)`，否则取 `trim(product.UsageGuide)`。
4. `effective_exchange_notice`：
   - 先算商品级生效须知 `prodNotice = mergeNotice(tenantDefaultNotice, product.NoticeMode, product.ExchangeNotice)`；
   - 若 `sku.NoticeMode == "override"` → `trim(sku.ExchangeNotice)`；
   - 若 `sku.NoticeMode == "prepend"` → 拼接 `trim(sku.ExchangeNotice)` + `"\n"` + `prodNotice`（两方空值自动省略换行）；
   - 否则（`inherit`）→ `prodNotice`。
5. `effective_card_format`：若 `sku.CardFormatMode == "custom"` 取 `sku.CardFormatJSON` 解析结果，否则取 `product.CardFormatJSON` 解析结果（空串按 `plain`）。
6. `refundable`：统一取 `product.Refundable`。

### 4.2 `CardFormatSpec` 校验与导入段数核对

- **模板保存校验**：
  - `mode` 只能是 `"plain"` 或 `"structured"`；
  - 为 `"plain"` 时 `delimiter` 与 `fields` 必须为空；
  - 为 `"structured"` 时：`delimiter` 去除控制字符后 `1~16` 字节且非纯空；`fields` 长度 `2~8`，每个 `label` 去除控制字符后非空且 `1~32` 字符，字段名不重复，且至少 1 个字段 `required == true`。
- **导入校验（仅当 `effective_card_format.mode == "structured"` 且 `strict_format == true` 时启用）**：
  - `parts := strings.Split(line, delimiter)`：若 `len(parts) < 2 || len(parts) > len(fields)`，记录 `FORMAT_MISMATCH`；
  - 对每个 `fields[k]`：若 `required == true` 且 `(k >= len(parts) || strings.TrimSpace(parts[k]) == "")`，记录 `FORMAT_MISMATCH`；
  - 若 `strict_format == false`，仅统计 `relaxed_fallback_count` 并允许入库。
- **`PreviewDigest` 绑定**：`Keys.Digest` 升级/扩展纳入 `skip_duplicates`、`strict_format` 与**过滤后待入库的最终规范化行序列**，保证确认导入与预览结果绝对一致。

---

## 5. 前端组件与交互架构 (`Saber`)

1. **`src/views/commerce/cardUsagePresentation.ts` & `cardImportCleaner.ts`（新增纯函数库）**：
   - `parseCardContent(raw, format)`：返回 `{ structured, entries, raw, fallbackReason }`；
   - `buildCardExportText(detail, units, steps)`：结构化卡密按 `字段名: 值` 友好排版，非标行保底输出整行；
   - `cleanReplaceDelimiter`、`cleanStripLinePrefixes`、`cleanMergeBlankBlocks`、`previewCardFormatMapping`。
2. **`src/views/commerce/components/card-format-editor.vue`（新增共享编辑组件）**：
   - 在 `product-editor-drawer.vue`（SPU 默认）与 `product-sku-editor-list.vue`（SKU 一对一覆写）复用，遵守 `Saber/AGENTS.md` CSS Token 规范，禁止硬编码色值/尺寸或覆写 Element Plus 私有变量。
3. **`src/views/commerce/inventory.vue`（重构三视角工作台）**：
   - 引入 `StatusTabs`、`SearchPanel`、`ListPanel`、`RowActions`、`DetailDrawer`（复用 `order-detail-drawer.vue`）、`inventory-transfer-dialog.vue` 与 `AppDialog`（转移规格 & 确认）。
   - 保持对 URL `?sku_id=...` 及 `?product_id=...` 参数兼容，从商品列表展开行点击「查看库存」直达过滤状态。
4. **`src/views/commerce/components/card-import-dialog.vue`（升级导入与清洗弹窗）**：
   - 替换 `fetchCardSkuGroups` N+1 调用为单次 `getInventorySkuOptions()`；
   - 新增「非标货源本地清洗助手」折叠面板、首行字段映射核对条、自定义 `source_name` 输入、`.csv`/`.txt` 读取、`skip_duplicates` 与 `strict_format` 开关。
5. **`src/views/commerce/components/card-use-workspace.vue` & `shop-redemption-modal.vue` & `product-buyer-preview.vue`**：
   - 兑换弹窗与买家预览随选中 SKU 动态展示 `effective_*` 字段；
   - 取货工作台对结构化卡密渲染分项复制列表，敏感字段跟随 `masked` 状态独立遮罩，保留全量复制与 TXT 导出。

---

## 6. 验证策略与实际自动化门禁结果

- **后端（`go-blade`）**：`check-proto.ps1`、`sync-rpc-policies.go -check`、`gen-gateway.go -check`、`gen-openapi.go -check`、`check.ps1` 全仓 10 模块 `go vet` + `go test -count=1` 全部 PASS，且 PG 18 真实容器 `go test -tags=integration -v -count=1 ./services/commerce/internal/schema/... ./services/commerce/internal/server/...` 零跳过全通过。
- **前端（`Saber`）**：`node --test scripts/commerce-admin.test.mjs`（65/65 PASS）、`pnpm run type-check`、`pnpm run style-audit`、`pnpm run i18n-audit`、`pnpm run test:i18n`（8/8 PASS）与 `pnpm run build` 全部 exit 0；15 项端到端手工验收用例登记于 [TEST-REQ-2026-047](../test/TEST-REQ-2026-047-commerce-card-delivery-v2.md) 待联调环境执行。
