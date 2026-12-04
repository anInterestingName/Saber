# Commerce 支付设置中心与现代化买家收银台详细设计 (Payment UX v2)

## 1. 文档信息

DESIGN-REQ-2026-038 · 0.1 · 开发中 · 2026-12-02

[需求索引](../requirements-index.md) · [需求文档](../requirements/REQ-2026-038-commerce-payment-ux-v2.md) · [数据库设计](../database/DB-REQ-2026-038-commerce-payment-ux-v2.md) · [测试文档](../test/TEST-REQ-2026-038-commerce-payment-ux-v2.md)

## 2. 接口、计价与基础层契约

- `src/api/commerce/payment.ts`：新增 `PaymentPricingMode`、`CustomRechargePolicy`、`SaveCustomRechargePolicyInput`、`SavePaymentBindingInput`、`DiagnosticCheckCode`、`DiagnosticCheck`、`PaymentMerchantDiagnostic`、`saveCustomRechargePolicy`（`/blade-commerce/payment/custom-policy/submit`）与 `testPaymentMerchant`（`/blade-commerce/payment/merchant/test`）；扩展 `PaymentMerchant`、`PaymentBinding`、`RechargePackage`、`PaymentSettings`、`RechargeOptions`、`CheckoutRechargeInput` 与 `RechargeOrder`。
- `src/views/commerce/rechargePresentation.ts`：实现零浮点 `BigInt` 元分互转 `yuanTextToFen` / `fenToYuanInput`、与后端 `BE-03` 算术完全一致的 `calculateCustomRechargeQuote` / `calculatePackageBonus`，以及渠道能力与终端交付映射 `getChannelCapabilities` / `getTerminalDeliveryInfo` / `getBuyerMethodDeliveryKey` / `buildMerchantNotifyUrl`。
- `src/styles/theme/tokens.scss` 与 `src/views/commerce/components/payment-brand-icon.vue`：在浅/深双主题下新增 `--saber-pay-*` 语义品牌与状态 Token，并抽离支付宝/微信/易支付/通联矢量品牌图标组件供管理端与买家端共用。
- `src/lang/locales/zh-cn/commerce.ts` 与 `en/commerce.ts`：100% 对称补齐管理端向导、四域页签、凭据抽屉、四段诊断、路由排序、自定义充值规则、按元档位与买家现代收银台双语词条。

## 3. 管理端「支付设置中心」架构

1. **页面壳层与上线向导（`payment-settings.vue` + `payment-configuration.vue`）**：
   - 沿用 `<page-container layout="content">`，页头 `#status` 展示收银台状态胶囊与配置版本号，`#actions` 提供「买家收银台预览」「开放/暂停充值」与「刷新」。
   - 以 4 步可交互上线向导替代纯文字警告列表：点击任一步骤直达对应页签，4 项全部就绪（含「启用任意档位或自定义充值规则」）后支持折叠为精简绿条。
   - 建立横向可滚动的四域页签导航（`providers` / `routing` / `pricing` / `webhooks`），内置 `AppDialog size="md"` 买家预览弹窗与 `AppDialog size="sm"` 四段连通性诊断弹窗。
2. **服务商与开放通道目录（`payment-provider-hub.vue` + `payment-merchant-drawer.vue`）**：
   - 展示已接入服务商卡片网格（品牌图标、凭据版本号、商户号/PID/Webhook 一键复制、动态能力矩阵、承接方式、行内启停及诊断/配置入口）与按官方直连/聚合分类的开放通道目录。
   - 凭据录入与轮换统一通过 `DetailDrawer size="md"` 分 3 区呈现，支持只写不读、PEM 格式提示、微信 32 字节 API v3 密钥实时字节计数与支付宝 H5 开关提示，关闭抽屉即清空内存凭据。
3. **路由排序、按元定价与安全回调（`payment-routing-panel.vue`、`payment-pricing-panel.vue`、`payment-webhooks-panel.vue`、`payment-buyer-preview.vue`）**：
   - Tab 2 提供支付宝/微信路由排序（上下移动持久化 `binding.sort`）、主服务商选择、PC/H5 流量能力条及右侧吸顶实时买家预览。
   - Tab 3 整合自定义充值规则表单（按元输入自动转整数分、快捷金额胶囊编辑）与推荐档位卡片/表格双视图（`FormDialog size="sm"` 按元定价并实时折算加赠），右侧实时预览同步响应未保存草案。
   - Tab 4 管理公网 HTTPS 回调源站与回跳地址、展示各服务商专属 Webhook 清单，并呈现加密引擎状态与四项安全防线摘要。

## 4. 买家端「现代化收银台」架构

- `my-assets.vue` 与 `shop.vue` 均向 `recharge-dialog.vue` 传入当前可用积分余额 `availablePoints`。
- `recharge-dialog.vue`（`AppDialog size="md"`）顶部以分段胶囊切换「积分充值 / 充值记录」：
  - 余额变动头卡实时使用 `BigInt` 展示预计到账后积分与基础汇率。
  - 现代卡片网格无缝融合推荐档位（角标、加赠提示）与「自定义金额」卡片（`¥` 输入框、快捷金额胶囊、实时阶梯加赠明细与超限/非整数元阻断）。
  - 按后端排序渲染品牌支付方式卡片；提交后进入沉浸式付款态（白底静区 SVG 二维码 + 1 秒实时倒计时 + 轮询脉冲 / 收银台跳转卡 / 绿色到账回执卡）。
  - 「充值记录」升级为响应式现代订单卡片列表，保留分页与快捷继续支付入口；完整保留 `sessionStorage` 双模式挂起保护（`PACKAGE` / `CUSTOM`）、`48206` 报价漂移刷新重确认、冻结阻断与轮询上限退避保护。

## 5. 规范遵循

- 全部业务样式严格引用 `--saber-*` / `--saber-pay-*` / `--el-*` 语义变量与 `AppDialog` / `FormDialog` / `DetailDrawer` / `DetailSection` / `FieldValue` / `ListPanel` 公共组件，`style-audit` 零新增 error。
- 零显式 `any`，无任何 Avue 活动引用，支持浅色、深色、自定义主色及 `1440px` / `1024px` / `375px` 三视口响应式约束。
