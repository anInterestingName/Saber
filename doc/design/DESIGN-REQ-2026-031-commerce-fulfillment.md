# 商城通用兑换与业务服务履约设计

## 1. 文档信息

DESIGN-REQ-2026-031 · 0.3 · 开发中 · 2026-11-27

[需求](../requirements/REQ-2026-031-commerce-fulfillment.md) · [需求索引](../requirements-index.md) · [数据库设计](../database/DB-REQ-2026-031-commerce-fulfillment.md) · [测试文档](../test/TEST-REQ-2026-031-commerce-fulfillment.md)

## 2. 设计摘要与范围

保留当前商城兑换形态，增加按 SKU 选择业务服务交付的能力。交付端使用稳定的权益版本引用并保存履约结果。

## 3. 总体设计

Saber → Gateway → Commerce → 内网履约交付方。Commerce 持有结算及派发记录，VPN 持有套餐、面板及订阅记录。

## 4. 核心流程设计

运营先选交付方，再分页选已发布且可新开通的版本。商城复核报价后原子扣分和创建任务。异步调用使用固定履约 ID，传输异常通过原 ID 回查。

确认未交付后，持久任务按原扣分记录全额退款。余额变动及退款流水与任务结案同事务提交，记账失败后继续重试。超时及待核实订单继续等待履约方结论。

## 5. 后端设计

履约契约定义版本分页、单版本核验、幂等提交及结果查询。版本提供标题、有序纯文本展示项和最大可兑换数量。各交付方复核服务身份、租户和买家归属。

## 6. API 契约

买家继续提交 `POST /blade-commerce/shop/redeem`。网关沿用现有权限及 DTO。管理员使用 `GET /blade-commerce/product/fulfillment/providers` 和 `GET /blade-commerce/product/fulfillment/versions` 选品，沿用 `commerce:catalog:edit`。SKU 提交增加交付方与版本引用，订单附通用派发状态与成交权益快照。

## 7. 前端设计

现有 SKU 表单扩展交付方和权益版本选择。商城卡片与 VPN 运营预览共享标题与结构化展示项的渲染。订单分别展示结算与开通状态。

订单列表、详情和兑换回查根据 `settlement_status` 展示「积分待退还」或「积分已退还」。原订单保留成交积分，「我的积分」可查看退款流水。

VPN SKU 由 `vpn_purchase_preview` 标记。页面通过 `GET /blade-commerce/shop/preview` 按 SKU 查询积分、成交版本、期限、流量、开通或续期动作和受限原因。确认抽屉只应用最新选中 SKU 的响应。提交带原销售修订和 `confirmation`，结果未知时按同一请求 ID 和完整请求体重试。条件变化时重新展示报价。

本人订单根据 `renewal_status` 和确认的 `reservation` 展示预约。履约筛选、待核实和退款进度沿用原状态。报价区与订单使用本地时间格式展示 Unix 秒。

## 8. 数据库、配置与发布影响

工单 23 增加契约。商城绑定及持久任务通过迁移 000033 交付。受信配置控制交付方可用租户及销售开关。VPN 工单 08、26 通过迁移 000034 增加默认面板和持久开通。详见 [VPN 订阅设计](DESIGN-REQ-2026-032-vpn-subscriptions.md)。

## 9. 安全、测试与可观测性

从租户授权上下文确定租户。异参重投冲突，超时保留待核实。通用展示和结果只包含安全文本及业务引用，面板凭据和订阅链接不进入商城。

## 10. 发布与回滚

契约可独立随 API 模块发布。支持新增交付类型的商城、交付方和页面按实际工单依赖部署。业务服务 SKU 上架前完成联调。

## 11. 风险、评审与变更

2026-11-23 建立通用契约设计。商城任务、VPN 开通和页面验证由后续工单补充。

2026-11-24 更新 Saber 权益展示。VPN 套餐预览、SKU、兑换及两类订单统一流量单位。买家及历史订单使用权益快照的期限、流量结构识别 VPN。原始快照用于订单追溯，首次兑换与积分结算留待目标环境验收。 [UI 工单 11](../../.scratch/vpn-ui-redesign/issues/11-commerce-regression.md)

2026-11-26 增加自动积分退款及历史订单补退。退款前先按数据库设计完成升级。

2026-11-27 增加 VPN 续期确认、订单预约和异常回查设计。

2026-12-18 商城从当前 SKU 的 `entitlement_version.node_names` 展示节点名称和数量。预检使用受信绑定核对目录与远端入站。兑换和直付复用冻结版本与履约标识，页面区分节点缺失与面板暂不可核验。 [商城成交与节点展示](../../../go-blade/.scratch/vpn-plan-inbounds/issues/03-commerce-and-node-display.md)
