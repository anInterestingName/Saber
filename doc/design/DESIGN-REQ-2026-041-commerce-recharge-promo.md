# Commerce 充值优惠码与营销活动详细设计文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 功能/模块 | Commerce 充值优惠码与营销活动 |
| 设计编号 | DESIGN-REQ-2026-041 |
| 文档版本 | 0.2 |
| 关联需求 | [REQ-2026-041](../requirements/REQ-2026-041-commerce-recharge-promo.md) |
| 关联数据库 | [DB-REQ-2026-041](../database/DB-REQ-2026-041-commerce-recharge-promo.md) |
| 关联测试 | [TEST-REQ-2026-041](../test/TEST-REQ-2026-041-commerce-recharge-promo.md) |
| 目标版本/迭代 | go-blade `000019` + Saber 管理/买家双端 |
| 文档状态 | 开发中 |
| 设计负责人 | Antigravity |
| 评审人 | 后端 / 前端 / 数据库 / 测试（待指定） |
| 最后更新日期 | 2026-12-05 |

---

## 2. 设计摘要与范围

### 2.1 设计摘要

本设计在 `services/commerce` 内以单轨道优先落地**充值优惠码**闭环，完整覆盖“统一属性发码、纯整数三步试算与自动托底、支付单同步预占、主动取消与超时释放、迟到实收 `LATE_COMMITTED` 无条件入账兜底、整笔退款及 Saber 管理/买家双端体验”。整体遵守 `go-blade` 契约优先（Proto 单一事实源）、`pkg/settings` 受管配置权威读以及 `Saber` 统一页面与语义 Token 规范。

### 2.2 关键决策

| 编号 | 决策 | 原因 | 影响 |
| --- | --- | --- | --- |
| DEC-001 | 暂不拆独立促销微服务，先收敛在 `services/commerce` | 避免充值下单/回调引入跨服务分布式预占与补偿事务 | 仅 `commerce`、`system`、`gateway` 与 `Saber` 联动 |
| DEC-002 | 取消“通用口令码 vs 唯一码”硬编码，统一由活动与码属性驱动 | 一套数据模型和核销代码覆盖全量发码形态，消弭分支逻辑 | `CUSTOM`/`GENERATED` 仅表示创建模式 |
| DEC-003 | `amount_fen` 始终保存渠道实付现金；新增 `original_amount_fen` 与 `discount_amount_fen` | 保持渠道下单、回调验签、对账与原路退款零破坏 | 仅在订单展示、下单与退款核对扩展 |
| DEC-004 | 最低实付 `min_payable_fen` 放在活动规则可配（`>= 1` 分，默认建议 `¥1.00`），满足门槛后自动托底，零优惠直接拦截 | 兼顾运营“1 分钱体验活动”灵活性与渠道 `AmountFen > 0` 硬约束，防止白耗码 | 试算/下单返 `capped_by_min_payable` 标识 |
| DEC-005 | 与自定义阶梯加赠默认独立计算自然叠加，保留 `allow_stack_tier_bonus` 开关 | 计价模型解耦清晰，需要时可单场活动关闭叠加 | `pricing.go` 统一承接叠加计算 |
| DEC-006 | 易支付超时 30 分钟释放预占；迟到实收 `LATE_COMMITTED` 无条件入账且不计入配额 CHECK | 易支付 V1 无关单接口，资金已实收绝不能拒单 | 独立 `late_committed_count` 计数与核账提示 |
| DEC-007 | 整笔退款退实付现金并扣回全额积分，不退回优惠码使用次数 | 防止“买完退款反复刷码”套利 | `refund.go` 保持既有现金退款与积分回收语义 |

### 2.3 改动范围

| 层级 | 改动内容 | 不涉及内容 |
| --- | --- | --- |
| 后端 (`go-blade`) | `pkg/promocode`、`pkg/xerr/commerce.go`、`api/proto/commerce/v1/{promo.proto,payment.proto,permissions.go,payment_settings.go}`、`services/commerce/internal/payment/{promo,recharge,configuration}`、`services/system`、`services/gateway` | `services/auth`、`services/vpn`、积分兑换商城下单 (`CommerceService.Redeem`) |
| 前端 (`Saber`) | `src/api/commerce/{promo.ts,payment.ts}`、`src/views/commerce/{promo-codes.vue,promoPresentation.ts,orders.vue}`、`components/{promo-*,recharge-dialog.vue,recharge-orders.vue}`、`src/lang/locales/*`、`scripts/style-audit.config.mjs` | 登录注册页、通用组件 `src/components/` |
| 数据库 | `deploy/sql/postgresql/migrations/000019_commerce_recharge_promo.up.sql` | 历史迁移 `000001`–`000018` |

---

## 3. 总体设计

### 3.1 架构图

~~~mermaid
flowchart LR
    Saber["Saber (管理端/买家端)"] --> GW["Gateway (限流/鉴权/严格DTO)"]
    GW -->|"REALTIME_RESOLVE"| SYS["System (RBAC/受管开关)"]
    GW -->|"gRPC"| COM["Commerce"]
    COM -->|"pkg/promocode"| PC["生成与规范化工具"]
    COM -->|"promo 引擎"| DB[("PostgreSQL 000019")]
    COM -->|"recharge 支付与回调"| CH["支付渠道 (支付宝/微信/通联/易支付)"]
~~~

### 3.2 组件职责

| 组件 | 职责 |
| --- | --- |
| `pkg/promocode` | Crockford Base32 去混淆字符集随机码生成、前缀拼接、`Normalize` 规范化及展示格式化 |
| `services/commerce/.../promo` | 活动 CRUD/状态流转、统一属性发码与作废、CSV 数据构建、三步试算引擎、使用记录查询 |
| `services/commerce/.../recharge` | 原子预占下单、`CancelMyRecharge`、支付关单/易支付超时释放、`confirmPaid` 核销与 `LATE_COMMITTED`、整笔退款 |
| `services/system` | 注册 `PromoRechargeEnabled`（`commerce.promo.recharge_enabled`）与 `commerce:promo:*` 实时动作鉴权 |
| `services/gateway` | 契约路由生成、`promo-preview` 限流组、批次 CSV 下载流（`Cache-Control: no-store`）、严格 JSON 校验与脱敏审计 |

---

## 4. 核心流程设计

### 4.1 买家试算、预占下单、取消与迟到实收时序

~~~mermaid
sequenceDiagram
    actor Buyer as 买家
    participant UI as "Saber 收银台"
    participant GW as "Gateway"
    participant COM as "Commerce"
    participant CH as "支付渠道"
    participant DB as "PostgreSQL"

    Buyer->>UI: 输入优惠码点击「使用」
    UI->>GW: POST /blade-commerce/promo/preview
    GW->>COM: PreviewRechargePromo
    COM->>DB: 读权威总开关 & 查询码/活动（不加写锁）
    COM-->>UI: 返回原价/实付/实际立减/托底标记/优惠加赠

    Buyer->>UI: 点击支付
    UI->>GW: POST /blade-commerce/me/recharge/checkout
    GW->>COM: CheckoutRecharge (promo_code, expected_amount_fen, expected_points)
    COM->>DB: 按固定锁序加锁、复算校验(不符返回48206)、原子预占 RESERVED、落充值单
    COM->>CH: CheckoutRequest(AmountFen = payable_amount_fen)
    CH-->>UI: 返回二维码/跳转链接

    alt 买家主动取消
        Buyer->>UI: 点击「取消订单」
        UI->>GW: POST /blade-commerce/me/recharge/cancel
        GW->>COM: CancelMyRecharge
        COM->>CH: QueryPayment (+ ClosePayment)
        COM->>DB: 置 CLOSED/CANCELLED，释放 usage 为 RELEASED
    else 渠道异步通知或补查确认实收
        CH->>GW: 异步回调 / Worker 查单
        GW->>COM: confirmPaid
        COM->>DB: RESERVED->COMMITTED 或 RELEASED->LATE_COMMITTED，调度积分入账
    end
~~~

### 4.2 异常与边界处理

| 场景 | 处理层级 | 错误码 | 说明 |
| --- | --- | --- | --- |
| 总开关关闭 | `promo` / `recharge` | `48222` | `ReadAuthoritative` 读到 `false` 或依赖不可用立即拦截 |
| 码不存在/未启用/已过期/作废 | `promo` | `48223` | 统一模糊提示“优惠码无效或已失效”，防活动信息探测 |
| 模式/渠道/门槛不符或零优惠 | `promo` | `48224` | 原价 `<= min_payable_fen` 时零优惠防呆拒绝，不消耗码 |
| 活动或单码或单人配额耗尽 | `promo` / `recharge` | `48225` | 事务内原子 UPDATE 受影响行数为 `0` 时返回 |
| 买家已有活跃预占单 | `recharge` | `48226` | 命中部分唯一索引，引导前往取消或支付原单 |
| 试算超频/连续试错 | `promo` + `gateway` | `48227` | `user_id + client_ip` 限流与连续失败冷却 |
| 价格/规则/配额漂移 | `recharge` | `48206` | `payable_amount_fen` 或 `final_points` 不符预期时拒绝并引导刷新 |

---

## 5. 后端设计

### 5.1 关键结构与算术契约

- **`math/big.Int` 纯整数试算（`pricing.go`）**：
  - `CASH_OFF`：`raw_discount = min(discount_fen, original_amount_fen)`
  - `CASH_DISCOUNT`：`raw_discount = floor(original_amount_fen * (10000 - discount_bps) / 10000)`，若 `max_discount_fen > 0` 则按 `max_discount_fen` 截断。
  - `BONUS_POINTS_FIXED`：`promo_bonus = bonus_points`
  - `BONUS_POINTS_PCT`：`promo_bonus = floor(base_points * bonus_bps / 10000)`，若 `max_bonus_points > 0` 则按 `max_bonus_points` 截断；当 `promo_bonus <= 0` 时拒绝对接以免空转。
  - **托底截断**：现金类优惠 `actual_discount = min(raw_discount, original_amount_fen - min_payable_fen)`；`payable_amount_fen = original_amount_fen - actual_discount`。
- **易支付超时释放策略**：`worker.go` 对 `channel.Epay` 在创建超过 `30 分钟` 且尚未收款的单据，触发局部事务将 `promo_usage` 从 `RESERVED` 置为 `RELEASED (EPAY_TIMEOUT)` 并释放计数，随后支付单继续低频查单；若未来实收则走 `LATE_COMMITTED`。

---

## 6. API 契约（Proto & Gateway HTTP）

### 6.1 新增 `CommercePromoService`（`api/proto/commerce/v1/promo.proto`）

| 方法 | HTTP 路由 | 用途 | 权限码 | 备注 |
| --- | --- | --- | --- | --- |
| `ListPromoCampaigns` | `GET /blade-commerce/promo/campaign/list` | 分页查询活动 | `commerce:promo:view` | QUERY |
| `GetPromoCampaign` | `GET /blade-commerce/promo/campaign/detail` | 查询活动详情 | `commerce:promo:view` | QUERY |
| `SavePromoCampaign` | `POST /blade-commerce/promo/campaign/submit` | 新建/编辑活动 | `commerce:promo:edit` | `JSON_STRICT` + 乐观锁 |
| `SetPromoCampaignState` | `POST /blade-commerce/promo/campaign/state` | 启停/结束活动 | `commerce:promo:edit` | `JSON_STRICT` |
| `CreatePromoCodes` | `POST /blade-commerce/promo/code/create` | 自定义或批量发码 | `commerce:promo:code:generate` | `JSON_STRICT` + `request_id` 幂等，`omit_audit_payload: true` |
| `ListPromoBatches` | `GET /blade-commerce/promo/batch/list` | 分页查询批次 | `commerce:promo:view` | QUERY |
| `RevokePromoBatch` | `POST /blade-commerce/promo/batch/revoke` | 整批作废 | `commerce:promo:code:generate` | `JSON_STRICT` |
| `ExportPromoBatchCodes` | `GET /blade-commerce/promo/batch/export` | 导出批次 CSV | `commerce:promo:code:export` | `custom_handler: true`，流式响应 + `no-store` |
| `ListPromoCodes` | `GET /blade-commerce/promo/code/list` | 分页查询码明细 | `commerce:promo:view` | QUERY |
| `RevokePromoCode` | `POST /blade-commerce/promo/code/revoke` | 单码作废 | `commerce:promo:code:generate` | `JSON_STRICT` |
| `ListPromoUsages` | `GET /blade-commerce/promo/usage/list` | 查询核销/预占流水 | `commerce:promo:view` | QUERY |
| `PreviewRechargePromo` | `POST /blade-commerce/promo/preview` | 买家充值优惠试算 | `commerce:me:recharge` | `JSON_STRICT` + `rate_limit_group: "promo-preview"` |

### 6.2 扩展 `CommercePaymentService` 与受管总开关路由

- **`CommercePaymentService`（`api/proto/commerce/v1/payment.proto`）**：
  - `RechargeOptions`：新增 `bool promo_enabled = 5`
  - `CheckoutRechargeRequest`：新增 `string promo_code = 11`、`string expected_amount_fen = 12`（带码下单时无论 `PACKAGE` 或 `CUSTOM` 均强制校验正整数 `expected_amount_fen` 与 `expected_points`）
  - `RechargeOrder`：新增 `string original_amount_fen = 16`、`string discount_amount_fen = 17`、`string promo_bonus_points = 18`、`string promo_code = 19`
  - 新增 `CancelMyRecharge`：`POST /blade-commerce/me/recharge/cancel`（`commerce:me:recharge`，`JSON_STRICT`，按本人与租户隔离取消未支付充值单并释放优惠码）
- **充值优惠码受管总开关专属路由（`services/gateway` + `services/system`）**：
  - `GET /blade-commerce/promo/settings/list`（`commerce:promo:view`）：仅返回 `commerce.promo.recharge_enabled`，响应头带 `Cache-Control: no-store`。
  - `POST /blade-commerce/promo/settings/item`（`commerce:promo:edit`）：仅允许更新 `commerce.promo.recharge_enabled`，携带 `expectedVersion` 乐观锁（冲突透传 `48302`），与 `commerce:settings:*` 通用商城设置严格隔离。

---

## 7. 前端设计（Saber）

### 7.1 管理端页面与组件

| 组件/文件 | 壳层/规范 | 职责 |
| --- | --- | --- |
| `src/api/commerce/promo.ts` | Axios 强类型契约 | 12 个优惠码 `snake_case` 接口、Blob CSV 安全导出与 `promoSettings = runtimeSettingsAPI('/blade-commerce/promo/settings')` 专属总开关客户端 |
| `src/views/commerce/promo-codes.vue` | `<page-container layout="workspace">`（已登记 `style-audit.config.mjs`） | 总开关（走 `/blade-commerce/promo/settings/{list,item}`，`48302` 权威恢复）、活动搜索与列表（`SearchPanel` + `ListPanel` + `ListPagination` + `RowActions`） |
| `components/promo-campaign-dialog.vue` | `<form-dialog size="md">` + `<form-section>` | 4 玩法动态表单、元分 `BigInt` 转换、最低实付默认 ¥1.00 可配至 ¥0.01、乐观锁提交与小屏控件换行约束 |
| `components/promo-campaign-drawer.vue` | `<detail-drawer size="xl" padding="compact">` | 顶部 `DetailSection` 摘要 + 3 页签（优惠码明细、批次管理、使用记录），各自独立状态/取消控制与作废/CSV Blob 导出 |
| `components/promo-code-create-dialog.vue` | `<form-dialog size="md">` + `<form-section>` | 「自定义指定 / 批量随机生成」统一属性发码弹窗 + 幂等 `request_id`，`isCustomPromoDisplayCodeValid` 严格对齐后端 `promocode.NormalizeCustomDisplay` |

### 7.2 买家端与订单展示升级

- **`recharge-dialog.vue`**：根据 `options.promo_enabled` 条件渲染优惠码输入条；展示原价划线、现金立减、托底提示、额外积分明细与最终实付；通过 `promoSelectionKey` + `isPromoOutOfSync` 在切换档位/金额/支付方式/页签瞬间同步锁死提交并防抖重算；携带 `expected_amount_fen`/`expected_points` 与 `promo_code` 下单并扩展 `sessionStorage` 挂起结构与 `48222`–`48227` 终态清理；接入 `48206` 刷新重算重确认、`48226` 挂起冲突快捷跳历史及待支付/历史态「取消订单并释放优惠码」（`48205` 切至同步到账）。
- **`rechargePresentation.ts`**：调整 `rechargeStatus` 优先判断 `payment_state === 'CLOSED'` 再判断 `credit_state === 'CANCELLED'`，避免买家取消/关单返回的 `CLOSED/CANCELLED` 误显为「已退款」。
- **`recharge-orders.vue`（挂载于 `orders.vue`）**：在管理端充值订单列表与详情抽屉按 `hasPromoApplied` 条件展示 `promo_code`、`original_amount_fen`、`discount_amount_fen` 与 `promo_bonus_points`（无优惠订单不增加视觉噪杂）。

---

## 8. 规范、安全与可观测性

- **样式与国际化**：Saber 严格使用 `--saber-*` / `--saber-pay-*` 语义 Token，零 `any`、零裸 `Record<string, unknown>`、零直接 `<el-dialog>`/`<el-drawer>`、零固定普通列宽；`zh-cn` 与 `en` 词条完全对称，支持浅色/深色/自定义主色与 `1440px`/`1024px`/`375px` 响应式约束。
- **审计与脱敏**：批量创建码请求与 CSV 导出响应不进入 `blade_log_api` 明文载荷；CSV 下载通过 Axios 标准鉴权头请求 Blob 不向 URL 拼 Token；买家预览限流错误返回稳定提示。
- **自动化验证结果与待验收边界**：
  - `go-blade`（`BE-01`–`BE-05`）：`check-proto.ps1`、`check.ps1`（全部 10 模块 + 3 项契约门禁）与本地 PostgreSQL 18.7 14 项 `TestPostgreSQL*` 集成测试全部通过。
  - `Saber`（`FE-01`–`FE-05`）：`pnpm run type-check`、`pnpm run style-audit`、`pnpm run i18n-audit`、`pnpm run test:i18n`、`node --test scripts/commerce-promo.test.mjs scripts/commerce-recharge.test.mjs`（23/23）、`pnpm run build` 及 Avue 零活动引用扫描全部通过。
  - 真实联调环境手工验收用例（`TC-001`–`TC-011`）已归档至 [TEST-REQ-2026-041](../test/TEST-REQ-2026-041-commerce-recharge-promo.md)，状态为「待执行」。

---

## 9. 发布与回滚

1. 数据库管理员按 [DB-REQ-2026-041](../database/DB-REQ-2026-041-commerce-recharge-promo.md) 执行 `000019` 迁移并授予 Commerce DB 角色权限。
2. 同步部署 `system`（含受管开关与 `commerce:promo:*` 权限）→ `commerce` → 更新 `deploy/rpc/policies.json` 并运行 `rpc-bootstrap` → 部署 `gateway` → 部署 `Saber`（此时 `commerce.promo.recharge_enabled` 默认为 `false`）。
3. 运营检查配置并开启总开关灰度验证。
4. 若需回滚：立即关闭 `commerce.promo.recharge_enabled` 止损新单，保留在途回调与已生效数据，必要时回退应用镜像。

---

## 10. 变更记录

| 日期 | 版本 | 变更内容 | 原因 | 影响 | 修改人 |
| --- | --- | --- | --- | --- | --- |
| 2026-12-05 | 0.1 | 初稿 | 完成技术架构、接口与交互详细设计 | Commerce、System、Gateway、Saber | Antigravity |
| 2026-12-05 | 0.2 | 状态更新为「开发中」，关联 `TEST-REQ-2026-041`，补齐 `/blade-commerce/promo/settings/{list,item}` 专属开关路由、`isCustomPromoDisplayCodeValid`、`CLOSED/CANCELLED` 展示修正与自动化验证结果 | 同步双仓实际实现与 FE-05 文档收口 | Commerce、System、Gateway、Saber | Antigravity |
