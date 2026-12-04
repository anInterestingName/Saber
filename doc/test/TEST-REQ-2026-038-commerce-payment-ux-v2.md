# Commerce 支付设置中心与现代化买家收银台验收测试 (Payment UX v2)

## 1. 文档信息

- **测试编号**：`TEST-REQ-2026-038`
- **关联需求**：[REQ-2026-038](../requirements/REQ-2026-038-commerce-payment-ux-v2.md)
- **关联设计**：[DESIGN-REQ-2026-038](../design/DESIGN-REQ-2026-038-commerce-payment-ux-v2.md) · [DB-REQ-2026-038](../database/DB-REQ-2026-038-commerce-payment-ux-v2.md)
- **负责人**：待指定
- **状态**：待执行
- **测试日期**：待执行
- **版本**：0.1
- **创建日期**：2026-12-02
- **最后更新日期**：2026-12-02
- **前后端版本 / 提交**：待执行（联调环境执行时登记实际提交号）

## 2. 测试范围

- **测试目标**：验证 Payment UX v2 全链路功能、并发版本/报价漂移保护、只读连通性诊断安全边界、浅/深色与三端响应式体验。
- **范围内页面与接口**：
  - 管理端：`/commerce/payment-settings`（4 步上线向导、四域页签、服务商中心与开放通道目录、`DetailDrawer` 凭据抽屉、四段连通性诊断弹窗、支付路由排序、推荐档位与自定义充值规则、Webhook 与加密面板、右侧实时买家预览）。
  - 买家端：`/commerce/my-assets` 与 `/commerce/shop` 触发的 `recharge-dialog.vue`（余额头卡、推荐档位与自定义金额无缝融合、品牌支付方式、沉浸式扫码倒计时/跳转/回执、现代卡片式充值记录）。
  - 运营联动：`/commerce/orders`（自定义充值订单展示与整笔原路退款）。
  - 后端契约：`000015_commerce_payment_ux_v2` 迁移、`SaveCustomRechargePolicy`、`TestPaymentMerchant`、`CheckoutRecharge`（`PACKAGE`/`CUSTOM`）及 Gateway 对应 HTTP 路由。
- **不测试内容**：第三方真实生产资金扣款与外部支付机构清算对账（联调环境采用沙箱或模拟网关验证；数据库与服务端内部单元/PostgreSQL 18 集成测试已在 `go-blade` 工程完成回归）。

## 3. 测试环境与数据准备

- 隔离测试租户（如 `000000`），完成 `000015_commerce_payment_ux_v2.up.sql` 迁移，部署同步版本的 `commerce`、`gateway` 与 `Saber`；配置支付加密密钥环 `PaymentKeyringFile`。
- 账号准备（仅记录代号与最低权限，凭据由执行环境安全提供）：
  - `OPS-EDIT`：具备 `commerce:payment:settings:view`、`commerce:payment:settings:edit`、`commerce:payment:recharge:view`、`commerce:payment:refund`。
  - `OPS-VIEW`：仅具备 `commerce:payment:settings:view`（无编辑权限）。
  - `BUYER-A`：具备 `commerce:me:recharge`、`commerce:my-assets`、`commerce:shop:view`。
- 写操作测试数据前缀统一使用 `UXV2_TEST_`，执行完毕后恢复总开关与测试档位停用状态（商户实例与已产生订单受历史审计保护不物理删除）。

## 4. 测试用例

| 编号 | 名称 | 优先级 | 关联 AC | 页面入口与前置条件 | 操作步骤 | 预期结果与证据要求 | 依赖 / 类型 | 实际结果 | 状态 | 缺陷 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| TC-01 | 4 步上线向导与服务商凭据抽屉 | P0 | AC-05 | `/commerce/payment-settings`；`OPS-EDIT`；初始未就绪态 | 1. 核对 4 步上线向导进度与缺口项。<br>2. 点击「回调域名」步骤跳转 Tab 4 保存合法 HTTPS `notify_origin`。<br>3. 切回 Tab 1 点击开放通道目录「+ 添加实例」，在 `DetailDrawer` 录入 `UXV2_TEST_EPAY` 与测试凭据保存并启用。<br>4. 再次打开抽屉检查凭据回显并执行凭据轮换。<br>5. 切至 Tab 2 绑定渠道并启用，再切至 Tab 3 启用至少 1 个档位或自定义规则。 | 1. 4 步向导逐项点亮，完成后支持折叠为绿条，页头「开放充值」解除禁用。<br>2. 抽屉不回显旧密钥原文，轮换后服务商卡片显示 `v2`；浏览器网络响应与服务端审计日志无密钥明文。<br>3. 截图留存向导未就绪/已就绪态及抽屉视图。 | 独立；手工 | 待执行 | 未执行 | — |
| TC-02 | 收款通道四段只读连通性诊断 | P0 | AC-04 | `/commerce/payment-settings` Tab 1；`OPS-EDIT`；已配置测试商户 | 1. 对未配凭据商户点击「连通性诊断」。<br>2. 对已配凭据且已配公网域名商户点击「连通性诊断」，观察弹窗四段检查（`CREDENTIAL`/`GATEWAY`/`WEBHOOK`/`PROTOCOL`）与 `latency_ms`。<br>3. 查询后台订单列表确认无新增资金单。 | 1. 缺凭据商户精确标红 `CREDENTIAL` 并跳过 `PROTOCOL`。<br>2. 正常/沙箱通道四段清晰呈现状态与延迟毫秒数，响应与控制台无密钥/私钥片段。<br>3. 充值订单表无探针订单写入。 | 依赖 TC-01；手工 | 待执行 | 未执行 | — |
| TC-03 | 支付方式路由排序与右侧实时预览 | P0 | AC-05 | `/commerce/payment-settings` Tab 2；`OPS-EDIT`；已配置至少 2 个可承接商户 | 1. 分别绑定支付宝与微信，点击上移/下移调整排序并保存。<br>2. 切换右侧预览组件 PC / H5 视角。<br>3. 刷新页面核对排序持久化。 | 1. 卡片流量路径条准确展示 PC/H5 支持差异（如微信直连 H5 不支持、支付宝随 `wap_enabled` 动态变化）。<br>2. 右侧实时预览立即按新排序更新支付方式顺序，刷新后顺序保持一致。 | 依赖 TC-01；手工 | 待执行 | 未执行 | — |
| TC-04 | 自定义充值规则与按元档位管理 | P0 | AC-02, AC-05 | `/commerce/payment-settings` Tab 3；`OPS-EDIT` | 1. 配置自定义规则：开启开关、基础汇率 `100` 积分/元、起充 `¥5`、上限 `¥5000`、开启「仅整数元」与「满额阶梯加赠」，添加快捷金额 `¥20`/`¥50`/`¥200` 并保存。<br>2. 尝试输入非整数元快捷金额或 `min > max` 验证前端拦截。<br>3. 点击「+ 添加档位」以元输入 `¥100`、积分 `12000`、角标 `最划算`，切换卡片/表格双视图并观察右侧预览实时自定义测算。 | 1. 非法范围或小数元被拦截不发请求。<br>2. 保存成功且右侧预览输入 `¥150` 实时显示基础 `15,000` + 加赠 `3,000`（`+20%`）= `18,000` 积分。<br>3. 档位列表清晰展示元价格、底层整数分与加赠标签。 | 依赖 TC-01；手工 | 待执行 | 未执行 | — |
| TC-05 | 买家现代化收银台自定义充值与 48206 漂移保护 | P0 | AC-02, AC-03, AC-06 | `/commerce/my-assets`；`BUYER-A`；已开放充值与自定义规则 | 1. 打开「积分充值」弹窗，核对余额变动头卡、推荐档位角标与自定义卡片。<br>2. 选择自定义金额并输入 `¥150.5`、`¥1`、`¥99999`，核对拦截提示。<br>3. 输入 `¥150` 核对实时加赠 `18,000` 积分；另一会话由 `OPS-EDIT` 修改汇率后由 `BUYER-A` 提交下单。<br>4. 收到报价变动提示并自动刷新后重新确认下单，观察二维码/跳转、倒计时与轮询脉冲；完成模拟回调入账后查看绿色回执卡与「充值记录」卡片。 | 1. 非法金额禁用提交并内联提示。<br>2. 并发改汇率返回业务码 `48206`，前端保留自定义金额输入、自动拉取最新规则并提示重确认，绝不静默少发积分。<br>3. 入账后显示绿色回执卡（含加赠明细、可复制单号），资产页余额自动刷新，充值记录卡片带「自定义」标签。 | 依赖 TC-04；手工 | 待执行 | 未执行 | — |
| TC-06 | 自定义订单原路退款与只读权限边界 | P1 | AC-03, AC-04 | `/commerce/orders` 与 `/commerce/payment-settings`；`OPS-EDIT` & `OPS-VIEW` | 1. `OPS-EDIT` 在订单管理定位 TC-05 生成的自定义订单，发起整笔原路退款并核对积分占用与结案。<br>2. 切换 `OPS-VIEW` 访问 `/commerce/payment-settings`。 | 1. 退款占用整笔含赠总积分 `18,000` 并成功结案。<br>2. `OPS-VIEW` 显示只读提示，隐藏全部写操作、启停开关与诊断触发按钮，无越权请求。 | 依赖 TC-05；手工 | 待执行 | 未执行 | — |
| TC-07 | 浅深主题、自定义主色与三视口响应式巡检 | P1 | AC-07 | `1440px` / `1024px` / `375px`；浅色、深色、自定义主色 | 1. 分别在三个视口与三种主题下检查支付设置四域页签、凭据抽屉、诊断弹窗与买家充值弹窗（选档、自定义输入、扫码态、充值记录）。 | 1. 无横向溢出、无按钮遮挡、无文字裁切；二维码白底静区在深色模式下保持高对比度可扫。<br>2. 控制台无未捕获错误。 | 依赖 TC-01~05；手工 | 待执行 | 未执行 | — |

### 验收标准覆盖矩阵

| 验收标准 | 关联用例 / 自动化验证 |
| --- | --- |
| AC-01 | `go-blade` PostgreSQL 18 集成测试 `TestPostgreSQLPaymentUXV2Upgrade`、`TestPostgreSQLPaymentRechargeUpgrade`（已通过） |
| AC-02 | TC-04、TC-05；`go-blade` `TestCalculateCustomQuote`、`TestCustomRechargePolicyValidationAndReadiness`；`Saber` `commerce-recharge.test.mjs`（已通过） |
| AC-03 | TC-05、TC-06；`go-blade` `TestPostgreSQLCustomRechargeEndToEnd`、`TestPostgreSQLRechargeHTTPFlow`（已通过） |
| AC-04 | TC-02、TC-06；`go-blade` `TestDiagnoseMerchant*`、`TestPaymentServerTestPaymentMerchantAuth`（已通过） |
| AC-05 | TC-01、TC-03、TC-04；`Saber` `style-audit`、`type-check`、`i18n-audit`（已通过） |
| AC-06 | TC-05；`Saber` `commerce-recharge.test.mjs`（含自定义计价、48206 刷新重确认、CUSTOM pending 恢复与倒计时停表，已通过） |
| AC-07 | TC-07；`go-blade` `check-proto.ps1` / `check.ps1`；`Saber` `type-check` / `style-audit` / `i18n-audit` / `test:i18n` / `build`（已通过） |

## 5. 缺陷记录

待目标联调环境手工执行时登记。

## 6. 测试汇总

- 手工环境用例：共 7 项（未执行：7，通过：0，失败：0，阻塞：0，不适用：0）。
- 工程自动化验证：
  - `go-blade`：`.\scripts\check-proto.ps1`、`.\scripts\check.ps1`（10 模块全部 PASS）、PostgreSQL 18 集成测试（`schema`、`payment/configuration`、`payment/recharge`、`gateway/internal/handler`）全部通过。
  - `Saber`：`pnpm run type-check`、`pnpm run style-audit`、`pnpm run i18n-audit`、`pnpm run test:i18n`、`node --test scripts/commerce-recharge.test.mjs scripts/commerce-admin.test.mjs`、`pnpm run build` 及 Avue 残留扫描全部通过。

## 7. 测试结论

前后端工程实现与全部自动化验证均已通过，具备进入目标联调环境执行 TC-01 ~ TC-07 人工验收条件。

## 8. 变更记录

- 2026-12-02：创建 `TEST-REQ-2026-038` 验收测试用例、覆盖矩阵并记录工程自动化验证结果。
