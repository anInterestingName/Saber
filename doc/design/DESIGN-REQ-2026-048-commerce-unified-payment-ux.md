# 商城统一支付平台、全端人民币元计价与买卖体验重构详细设计文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 功能/模块 | `pkg/xerr`、`api/proto/commerce/v1`、`services/{commerce,system,desk,gateway}`、`go-blade/docs/adr`、`Saber` 商城全端与双语词条 |
| 设计编号 | `DESIGN-REQ-2026-048` |
| 文档版本 | `0.2` |
| 关联需求 | [REQ-2026-048](../requirements/REQ-2026-048-commerce-unified-payment-ux.md) |
| 关联数据库设计 | [DB-REQ-2026-048](../database/DB-REQ-2026-048-commerce-unified-payment-ux.md) |
| 关联测试文档 | [TEST-REQ-2026-048](../test/TEST-REQ-2026-048-commerce-unified-payment-ux.md) |
| 关联工单计划 | [工单总计划](../../../go-blade/.scratch/commerce-unified-payment-ux/plan.md) · [工程规格](../../../go-blade/.scratch/commerce-unified-payment-ux/spec.md) |
| 目标版本/迭代 | 单期全量交付（`BE-01`~`BE-06` 与 `FE-01`~`FE-07` 开发与自动化门禁实施中，待联调环境验收） |
| 文档状态 | 开发中 |
| 设计负责人 | Antigravity |
| 评审人 | 后端 / 前端 / 数据库 / 测试（待指定） |
| 创建日期 | `2026-12-06` |
| 最后更新日期 | `2026-12-07` |

---

## 2. 设计摘要与关键决策

### 2.1 设计摘要

本设计在 `REQ-2026-046` 与 `REQ-2026-047` 已建立的底座上，从**菜单路由架构、统一支付平台策略、元/分纯整数体系、买家货架与收银体验、卖家运营闭环**五个维度完成全端一体化重构：
1. **双栏菜单与权限路由隔离**：以 `000028` 迁移新增「商城运营（`/commerce-ops`, id `...1430`）」并恢复独立「统一支付平台（`/commerce/payment-settings`, id `...1408`）」；保留既有叶子 `path` 不变以实现书签/RBAC 零破坏，并在 `SystemServer.GetUserRoutes` 增加 `includeCommerceMenuGroups` 按叶子可达性装配父菜单、避免空分组暴露。
2. **统一支付平台策略与跨方式原子排序**：新增 `blade_commerce_payment_policy` 存储 `balance_pay_enabled`、`balance_pay_sort`、`combo_pay_enabled`、`default_method`；新增 `ReorderPaymentMethods` 在同事务内统一编排余额（`BALANCE`）与微信/支付宝绑定（`payment_binding.sort`）顺序，并扩展 `DirectPayOptions` 向买家下发完整策略与排序列表；`order.Redeem` 与 `recharge.CheckoutDirectPurchase` 实时执行策略拦截（`48237` / `48238`）。
3. **固定 100 分比例与全端元输入**：后端锁定 `custom_recharge_policy.points_per_yuan = 100` 并校验档位 `points >= amount_fen`；前端抽离 `src/views/commerce/money.ts` 纯 `BigInt` 元/分工具，全部商品、SKU、调账、充值档位、自定义限额与优惠码输入框统一为 `¥` 前缀元输入；存量底层分值零换算迁移。
4. **买家货架一规格一卡片降噪与一步支付**：`shop-product-card.vue` 保留一规格一卡片比价优势，移除重复退换与余额差额噪音；`shop-redemption-modal.vue` 取消纯余额二次确认状态机并接入统一支付排序与默认推荐。
5. **卖家补货闭环与全端去研发化文案**：`catalog.vue` 主表与 SKU 展开行操作列统一就地唤起 `CardImportDialog`（自动优先预选告警 SKU），同时展开行保留「查看库存」直达且 `inventory.vue` 兼容 `?productId=&skuId=&action=import` 深链；清理前端 `route.ts` / `wel.ts` / `common.ts` / `commerce.ts` 及后端 `settings` / `Desk` 中残留的“积分 / 兑换 / 兜底转余额 / 缓存 30s / lock_version / 权威校对”文案。

### 2.2 关键技术决策

| 编号 | 决策 | 原因 | 影响 |
| --- | --- | --- | --- |
| `DEC-001` | 新增独立租户策略表 `blade_commerce_payment_policy`（而非新增受管 bool 散键） | `balance_pay_enabled`、`balance_pay_sort`、`combo_pay_enabled`、`default_method` 与 `payment_binding.sort` 需要单事务版本锁协同重排，避免跨 `System` gRPC 与 `Commerce` DB 的分布式不一致 | `configuration` 单事务原子更新并复用乐观锁 `revision` |
| `DEC-002` | 恢复 `1408` 菜单 ID 并移回 `1401/1402` 按钮（而非新建 ID） | 历史版本 `000014`/`000016` 已建立过 `1408` 约定且 `Saber` 已有 `/commerce/payment-settings` 标题兼容键，恢复 `1408` 最清晰且零冲突 | 幂等回填 `1401/1402` 角色到 `1408` 与 `1430` |
| `DEC-003` | 新顶级目录使用 `path = '/commerce-ops'`，`el-icon-Briefcase`，叶子保留既有 `/commerce/*` 路径 | 前端 `dynamic-router.ts` 通过 `path` 去重、`viewRegistry.ts` 通过 `component = views/commerce/*` 懒加载，叶子保留原 `path` 可同时兼容全仓外链、跳转与收藏 | `inventory` / `orders` / `points` 等 `goTo('/commerce/...')` 零改动 |
| `DEC-004` | `SystemServer.GetUserRoutes` 新增 `includeCommerceMenuGroups` | 与 `includeVPNMenuGroup` 对称：仅当用户在 `/commerce` 或 `/commerce-ops` 拥有至少一个可访问叶子页面时补全对应布局容器，防止买家看到空「商城运营」 | `/commerce/settings` 与 `/commerce/payment-settings` 路由权限彻底分离 |
| `DEC-005` | 扩展现有 `GetDirectPayOptions` 消息并返回 `balance_pay_enabled` / `combo_pay_enabled` / `default_method` / `ordered_methods` | 避免前端弹窗额外多发 1 次策略接口，一次拉取即可完成余额/微信/支付宝同台渲染与排序，且保持旧字段完全向后兼容 | 弹窗渲染零闪烁、单次 RPC 往返 |
| `DEC-006` | 新建 `src/views/commerce/money.ts` 纯 `BigInt` 元/分工具并保持底层整数分不变 | 彻底消除浮点误差（如 `19.9 * 100 = 1989.9999`）且确保存量数据免迁库换算 | 全端表单仅在 UI 层做元 ↔ 分无损转换 |
| `DEC-007` | 货架保留一规格一卡片但移除重复退换与余额差额噪音 | 用户明确确认多规格平铺单卡便于对比规格与库存，仅通过降噪提升扫描效率与美观度 | 不重构 `ShopShelfItem` 扁平化结构，仅升级卡片视觉布局 |
| `DEC-008` | 新增路由页 `src/views/commerce/payment-settings.vue` 按 `PageContainer` + `style-audit.config.mjs` 接入 | 严格遵守 `Saber/AGENTS.md §6.1` 页面骨架与样式审计门禁，且为 `/commerce/settings?section=payment-*` 提供静默兼容跳转 | 通过 `pnpm run style-audit` 零异常 |

### 2.3 改动范围

| 层级 | 改动内容 | 不涉及内容 |
| --- | --- | --- |
| 数据库 (`go-blade`) | `000028_commerce_unified_payment_ux.up.sql`（新建 `blade_commerce_payment_policy`，重组 `blade_menu` 双栏，幂等回填 `blade_role_menu` / `blade_top_menu_setting`）、`services/commerce/internal/schema/{postgres.go,postgres_manifest.json}` | 历史商品/余额/订单数据数值迁移、外键或 CHECK 约束 |
| 契约与错误码 (`go-blade`) | `pkg/xerr/commerce.go`（`48237`, `48238`）、`api/proto/commerce/v1/{payment.proto,payment_settings.go,settings.go,*.pb.go}`、`api/openapi/openapi.yaml`、`deploy/rpc/policies.json` | 既有权限码字符串（`commerce:*`）、`commerce.proto` 核心交易结构体 |
| 微服务 (`go-blade`) | `services/commerce`（`configuration` / `recharge` / `order` / `server`）、`services/system`（`user.go` 路由装配）、`services/desk`（兜底通知文案）、`services/gateway`（`ReorderPaymentMethods` 路由与 DTO） | `services/auth`、`services/ai`、`services/vpn` |
| 文档与 ADR (`go-blade`) | `docs/adr/0003-commerce-points-first.md`、`docs/adr/0004-commerce-points-recharge.md`（追加演进注释） | 不删除历史 ADR 原文 |
| 前端 (`Saber`) | 新增 `src/views/commerce/money.ts` 与 `src/views/commerce/payment-settings.vue`；修改 `src/api/commerce/payment.ts`、`scripts/style-audit.config.mjs`、商城核心页面与组件、`src/lang/locales/{zh-cn,en}/{commerce,route,wel,common}.ts` | 非商城模块与全局公共 UI 原语 |

---

## 3. 总体架构与核心流程

### 3.1 系统架构与双栏导航流图

~~~mermaid
flowchart LR
    subgraph Nav["System GetUserRoutes 动态双栏装配"]
        M1["在线商城 (/commerce)<br/>商城选购 · 我的订单 · 我的余额"]
        M2["商城运营 (/commerce-ops)<br/>商品 · 卡密 · 订单与售后 · 用户余额<br/>统一支付平台 · 对账 · 优惠码 · 设置"]
    end

    subgraph AdminUI["商城运营工作台 (Saber)"]
        PAY["统一支付平台 (/commerce/payment-settings)<br/>渠道商户 · 方式排序与策略 · 充值档位 · 安全回调"]
        CAT["商品管理 (/commerce/catalog)<br/>¥元改价 · 就地补卡密(自动预选告警SKU)"]
        INV["卡密库存 (/commerce/inventory)<br/>查看库存直达 · 兼容 ?skuId&action=import"]
        SET["商城设置 (/commerce/settings)<br/>服务开关 · 默认须知 · 库存展示"]
    end

    subgraph BuyerUI["在线商城买家端 (Saber)"]
        SHOP["商城选购 (/commerce/shop)<br/>一规格一卡片降噪 + 一步付款收银弹窗"]
        ORD["我的订单 (/commerce/my-orders)<br/>未成交已转余额清晰指引"]
    end

    Nav --> AdminUI & BuyerUI
    CAT -->|查看库存 / 深链兼容| INV
    PAY -->|POST /payment/methods/order & /settings| GW["Gateway HTTP/JSON"]
    SHOP -->|GET /shop/direct-pay/options & checkout/redeem| GW
    GW -->|gRPC USER| COM["Commerce Service<br/>payment_policy + configuration + order + recharge"]
    COM --> DB[("PostgreSQL<br/>payment_policy (33rd table)")]
    COM -->|DIRECT_PURCHASE_FALLBACK| DESK["Desk 通知 (未成交已转余额)"]
~~~

### 3.2 关键技术流程设计

#### 3.2.1 统一支付平台配置与原子排序 (`configuration`)
1. 新增 `services/commerce/internal/payment/configuration/platform_policy.go`：
   - 定义 `paymentPolicyRecord` 模型映射到 `blade_commerce_payment_policy`；
   - `PlatformPolicy(ctx, session)`：按 `tenant_id` 读取未删除记录，若 `gorm.ErrRecordNotFound` 返回默认策略（`balance_pay_enabled=true, balance_pay_sort=0, combo_pay_enabled=true, default_method='AUTO', revision='0'`）；
   - `SavePlatformPolicy(ctx, session, r)`：
     - 校验 `default_method` 为 `AUTO | BALANCE | WECHAT | ALIPAY`；
     - 事务内以 `domain.Lock` 锁定 `payment_policy`（不存在则当 `expected == 0` 插入首行，否则按 `nextRevision` 校验乐观锁）与已启用 `payment_binding`；
     - 若指定具体默认方式（非 `AUTO`），校验对应方式当前处于启用态（`BALANCE` 校验本次 `balance_pay_enabled == true`；`WECHAT`/`ALIPAY` 校验存在启用绑定且商户可用），否则返回 `domain.Invalid()`；
   - `ReorderPaymentMethods(ctx, req)`：
     - 请求体 `items` 允许提交 `BALANCE`、`WECHAT`、`ALIPAY` 排序权重与各自期望 `revision`（或按数组索引规范化为连续 `sort`）；
     - 事务内按固定锁序 **先锁 `blade_commerce_payment_policy`，再按方法名字典序锁 `blade_commerce_payment_binding`**（消除死锁），统一校版本并原子持久化 `balance_pay_sort` 与各渠道 `binding.sort`。
2. `SavePaymentSettings` 兼容旧 `scope`（`RECHARGE` / `DIRECT_PAY` / `ADDRESSES` / `""`）同时新增 `scope = "PLATFORM_POLICY"` 分支，返回完整 `PaymentSettings`（含最新 `platform_policy`）。

#### 3.2.2 `GetDirectPayOptions` 与下单策略守卫
- **选项下发 (`ListDirectPayOptions`)**：
  - 始终读取当前租户 `PlatformPolicy` 与 `DirectPayEnabled`，即使 `direct_pay_enabled = false`，也应安全返回 `balance_pay_enabled`、`combo_pay_enabled`、`default_method` 与按 `sort` 升序组装的 `ordered_methods`（其中 `BALANCE` 反映 `balance_pay_enabled` 与 `balance_pay_sort`；`WECHAT`/`ALIPAY` 仅当 `direct_pay_enabled == true` 且绑定商户就绪支持当前终端时 `enabled = true`）。
  - 这样前端买家弹窗无需区分直付开/关两套来源，统一以 `ordered_methods` 决定展示顺序与可用性。
- **纯余额下单拦截 (`order.Service.Redeem`)**：
  - 在校验 `SettlementMethod == POINTS` 之后、开立写事务前，调用配置依赖读取权威 `PlatformPolicy`（当 `PaymentPolicy` 依赖未注入时向后兼容默认 `balance_pay_enabled = true`，保证单测渐进兼容性并由集成测试全覆盖注入）；若 `!policy.BalancePayEnabled`，立即返回 `xerr.CommerceBalancePayDisabled (48237)`。
- **直付/组合下单拦截 (`recharge.Service.CheckoutDirectPurchaseWithCatalog`)**：
  - 在 `DirectPayEnabled` 检查之后读取 `PlatformPolicy`；若 `parsed.useBalance && !policy.ComboPayEnabled`，立即返回 `xerr.CommerceComboPayDisabled (48238)`。

#### 3.2.3 固定 `100` 分换算收口与档位校验
- `configuration/custom_policy.go`：
  - `SaveCustomRechargePolicy` 强制要求 `points_per_yuan == "100"`（否则返回 `domain.Invalid()`），读取存量非 `100` 记录时在视图组装阶段与文档提示保持统一并引导保存覆盖。
- `configuration/package.go`：
  - `SaveRechargePackage` 增加校验 `points >= amount`（保证赠送余额 `points - amount >= 0`，禁止出现实付 ¥10 到账 ¥5 的异常配置）。

#### 3.2.4 `SystemServer.GetUserRoutes` 双栏目录装配
- 在 `api/proto/commerce/v1/settings.go` 新增 `PaymentSettingsMenuPath = "/commerce/payment-settings"`；
- 修改 `services/system/internal/server/user.go`：
  1. `/commerce/settings` 可达性判断收敛为 `!slices.Contains(buttons, commercev1.PermissionSettingsView)`；
  2. 新增 `/commerce/payment-settings` 可达性判断：`!slices.Contains(buttons, commercev1.PermissionPaymentSettingsView)`；
  3. 对顶级布局容器 `menu.Path == "/commerce"` 或 `"/commerce-ops"`（`menu.ParentID == 0 && menu.Component == "Layout"`）参照 `vpnMenuGroupPath` 先跳过直接追加，待所有叶子菜单通过权限过滤后，调用 `includeCommerceMenuGroups` 根据已保留子路由的 `ParentID` 补全对应父目录并按 `sort, id` 排序；其底层查询与 Go `menu.Action == ""` 语义对齐，使用 `(action = '' OR action IS NULL)` 过滤顶级目录。

---

## 4. 接口契约明细

### 4.1 业务错误码增量 (`pkg/xerr/commerce.go`)

| 错误码 | 常量名 | HTTP 映射 (`PAYMENT` Profile) | 触发场景与前端文案 |
| :---: | --- | --- | --- |
| `48237` | `CommerceBalancePayDisabled` | `409 Conflict` / `400` 业务错误 | 统一支付平台已关闭站内余额支付 |
| `48238` | `CommerceComboPayDisabled` | `409 Conflict` / `400` 业务错误 | 统一支付平台已关闭余额+在线组合抵扣 |

### 4.2 Proto 消息与 RPC 契约 (`api/proto/commerce/v1/payment.proto`)

```protobuf
message PaymentPlatformPolicy {
  bool balance_pay_enabled = 1;
  int32 balance_pay_sort = 2;
  bool combo_pay_enabled = 3;
  string default_method = 4; // AUTO | BALANCE | WECHAT | ALIPAY
  string revision = 5;
}

message CheckoutPaymentMethod {
  string method = 1; // BALANCE | WECHAT | ALIPAY
  int32 sort = 2;
  bool enabled = 3;
}

message PaymentMethodOrderItem {
  string method = 1 [(blade.v1.field).required = true];
  int32 sort = 2;
  string revision = 3 [(blade.v1.field).id_string = true];
}

message ReorderPaymentMethodsRequest {
  repeated PaymentMethodOrderItem items = 1;
}

message ReorderPaymentMethodsReply {
  PaymentPlatformPolicy platform_policy = 1;
  repeated PaymentBinding bindings = 2;
}
```

- `PaymentSettings` 新增字段 `13: PaymentPlatformPolicy platform_policy = 13;`
- `SavePaymentSettingsRequest` 新增字段 `7: PaymentPlatformPolicy platform_policy = 7;`（支持 `scope = "PLATFORM_POLICY"`）
- `DirectPayOptions` 新增字段：`6: bool balance_pay_enabled`, `7: bool combo_pay_enabled`, `8: string default_method`, `9: repeated CheckoutPaymentMethod ordered_methods`
- `CommercePaymentService` 新增声明式 RPC（Gateway 自动暴露 `POST /blade-commerce/payment/methods/order`，无需新增手工 Handler 桥接，若与自定义路由冲突再显式桥接）：
  ```protobuf
  rpc ReorderPaymentMethods(ReorderPaymentMethodsRequest) returns (ReorderPaymentMethodsReply) {
    option (blade.v1.method) = {
      http: {
        method: "POST"
        path: "/blade-commerce/payment/methods/order"
        request_mode: JSON_STRICT
        response_mode: PROTO_JSON
      }
      auth: {
        access: PERMISSION
        permissions: ["commerce:payment:settings:edit"]
        exact_permission: true
      }
    };
  }
  ```

---

## 5. 前端详细设计 (`Saber`)

### 5.1 公共金额工具 `src/views/commerce/money.ts`

- 统一迁移并集中导出纯 `BigInt` 元/分格式化与解析函数（并在 `selfServicePresentation.ts` / `rechargePresentation.ts` 保留 re-export 以免破坏既有导入路径）：
  - `yuanTextToFen(raw: string): string | null`：正则 `^\d{1,32}(?:\.(\d{1,2}))?$` 校验最多两位小数正金额，转换为纯整数分字符串；
  - `nonNegativeYuanTextToFen(raw: string): string | null`：允许 `0`（用于「额外赠送金额」或零门槛字段）；
  - `fenToYuanInput(fen: string | number): string`：去除无意义尾 0 用于表单回显（如 `"1980"` → `"19.8"`、`"5000"` → `"50"`）；
  - `formatBalanceMoney(fen?: string | null): string`：固定两位小数 `¥19.80`；
  - `formatSignedBalanceMoney(delta?: string | null): string`：`+¥50.00` / `-¥19.80`。

### 5.2 独立「统一支付平台」与「商城设置」兼容重定向

1. **新建 `src/views/commerce/payment-settings.vue` 并移除历史静态重定向**：
   - 使用 `<page-container layout="content" ...>`，登记到 `scripts/style-audit.config.mjs` 的 `pageLayouts`；
   - 从 `src/router/views/index.ts` 移除历史静态重定向 `/commerce/payment-settings -> /commerce/settings?section=payment-providers`，使 `/commerce/payment-settings` 恢复通过动态路由独立挂载 `payment-settings.vue` 而不会触发循环或误跳转；
   - 通过 `#status` 展示充值开启态、直付开启态、余额支付开启态，通过 `#actions` 放置「预览买家收银台」与刷新按钮；
   - 页面主体复用 `CommerceSettingsRail`（或精简顶部/左侧 4 分区切换）承载重构后的 `payment-configuration.vue`（`providers` / `routing` / `pricing` / `webhooks`）；
   - 将 `payment-routing-panel.vue` 升级为 **统一支付方式管理面板**：同屏展示 `BALANCE`、`WECHAT`、`ALIPAY` 三张卡片，支持统一下移/上移重排（调用 `reorderPaymentMethods`）、独立开关余额支付与组合抵扣开关、选择默认推荐支付方式，并与右侧 `payment-buyer-preview.vue` 实时联动渲染！
2. **瘦身 `src/views/commerce/settings.vue`**：
   - 当访问 `/commerce/settings?section=payment-*` 且持有 `commerce:payment:settings:view` 时，自动 `router.replace` 重定向到 `/commerce/payment-settings?tab=...`；
   - `settings.vue` 仅保留 `general-sales`（商品与服务售卖开关）、`general-policy`（默认使用须知）、`general-stock`（库存展示模式）3 个纯净配置板块；
   - 清理 `commerce-sales-switches.vue` 与 `commerce-exchange-policy.vue` 中的「缓存 30s」「权威校对」「lock_version」「兜底条款」研发词条。

### 5.3 全端元输入重构清单

| 组件 | 原输入 | 重构后输入 | 提交转换 |
| --- | --- | --- | --- |
| `product-inline-price.vue` | 整数分输入 + “分/单位”后缀 | `¥` 前缀人民币元输入（`maxlength=14`） | `yuanTextToFen(draft)` |
| `product-sku-editor-list.vue` | 单/多规格整数分输入 | `¥` 前缀人民币元输入（回显 `fenToYuanInput`） | `yuanTextToFen` |
| `asset.vue` | 整数分/单位调账 + 快捷数字 | 人民币元输入 + 快捷 `¥10 / ¥50 / ¥100 / ¥500` | `yuanTextToFen`（负数扣减加 `-` 号） |
| `payment-pricing-panel.vue` | `points_per_yuan` + 到账分/积分输入 | 移除 `points_per_yuan`（只读固定说明 `¥1 = ¥1`）；档位改填「实付（元）」+「额外赠送（元）」实时算「到账总额（元）」 | `amount_fen`, `points = amount_fen + bonus_fen` |
| `promo-campaign-dialog.vue` | `bonusPoints` / 赠送基数混杂积分语义 | 全部统一为「赠送金额（元）」与「最高赠送金额（元）」 | `yuanTextToFen` |

### 5.4 买家货架、一步收银台与快捷补货联动

- **`shop-product-card.vue`**：
  - 保留「一规格一卡片」的 `ShopShelfItem` 渲染粒度；
  - 删除 `.shop-card__policy`（重复“不支持退换 / 支持退换”标签）；
  - 底部价格区去除「余额差额 ¥X.XX / 余额充足 / 直付补差 ¥X.XX」干扰提示，保留清晰价格 `¥X.XX` 与不可售状态文字（如售罄/已订阅）。
- **`shop-redemption-modal.vue`**：
  - 根据 `directPayOptions.ordered_methods` 同台按序渲染 `BALANCE` / `WECHAT` / `ALIPAY`，并初始化选中 `default_method`（若指定方式不可用则智能选余额足额或首个可用渠道）；
  - 当选 `BALANCE` 且非需要二次确认的特殊 VPN 规则时，**取消 `confirming` 二次按钮状态**，点击主按钮「立即支付 ¥X.XX」一步直达 `emit('confirm')`；
  - 当 `!directPayOptions.combo_pay_enabled` 时隐藏组合抵扣勾选，保持仅全额直付或纯余额分支。
- **`catalog.vue` 就地告警补货与 `inventory.vue` 深链兼容**：
  - `product.vue` 主表操作列与 `product-sku-expand.vue` SKU 展开行右侧操作列统一收口「补卡密」动作（`canImport` 可见；`product-health-cell.vue` 与展开行摘要列仅做纯信息展示），点击原地调用 `CardImportDialog.openForProduct(...)`；当主表未指定具体 `sku` 时自动调用 `pickAlertSkuForProduct(skus)` 优先预选零库存或低库存告警 SKU；
  - `product-sku-expand.vue` 右侧操作列同时为具备 `canViewInventory` 权限的 `CARD` 规格提供「查看库存」直达 `/commerce/inventory?sku_id=...`；
  - `inventory.vue` `onMounted` / `watch(() => route.query)` 完整保留 `?productId=&skuId=&action=import` 深链解析兼容能力，自动选中目标 `skuId` 并打开 `card-import-dialog.vue`。

---

## 6. 认证授权、并发幂等与安全边界

- **精确权限校验**：新增 RPC `ReorderPaymentMethods` 强制使用 `exact_permission: true` 与 `commerce:payment:settings:edit`，经 Gateway JWT 透传并在 Commerce 侧再次经 `System.ResolveBusinessAccess` 验证租户、账号状态与全租户范围权限。
- **并发与锁序**：`ReorderPaymentMethods` 与 `SavePlatformPolicy` 严格先锁 `blade_commerce_payment_policy` 再锁 `blade_commerce_payment_binding`（按 `method` 字典序），各自校验 `revision` 防止双窗口并发覆盖。
- **租户隔离**：所有 `payment_policy` 读写均经 `domain.Open(ctx, s.DB, s.Tenant)` 与 `session.Live("payment_policy")` 自动注入 `tenant_id` 与 `is_deleted = 0`，杜绝跨租户串读串写。

---

## 7. 发布顺序与验证门禁

1. **发布顺序**：先执行数据库迁移 `000028_commerce_unified_payment_ux.up.sql`（自动新增表并幂等重组菜单与角色权限）→ 发布后端 `system` / `commerce` / `desk` / `gateway`（新路由与旧字段向后兼容）→ 发布 `Saber` 前端资源。
2. **双仓验证门禁**：
   - `go-blade`：`.\scripts\check-proto.ps1`、`.\scripts\check.ps1`、`go test -tags=integration ./services/commerce/internal/schema/... ./services/commerce/internal/payment/... ./services/system/internal/server/...`
   - `Saber`：`pnpm run type-check`、`pnpm run style-audit`、`pnpm run i18n-audit`、`pnpm run test:i18n`、`pnpm run build` 及全量 node 单元/文案门禁测试。

---

## 8. 变更记录

| 版本 | 日期 | 作者 | 变更摘要 |
| --- | --- | --- | --- |
| `0.1` | `2026-12-06` | Antigravity | 初稿编写：完成双栏路由装配、统一支付平台模型与 RPC、固定元/分转换工具、货架降噪一步付及快捷补货联动设计 |
| `0.2` | `2026-12-06` | Antigravity | 对齐最终实现：补充 `src/router/views/index.ts` 移除 `/commerce/payment-settings` 历史静态重定向、`services/system/internal/server/user.go` `(action = '' OR action IS NULL)` 目录过滤与 `TEST-REQ-2026-048` 关联 |
| `0.3` | `2026-12-07` | Antigravity | 对齐表格职责分离改造：`product-health-cell.vue` 与 `product-sku-expand.vue` 摘要列恢复纯展示，主表与展开行操作列统一就地「补卡密」（自动预选告警 SKU）并保留展开行「查看库存」与 `inventory.vue` 深链兼容 |
