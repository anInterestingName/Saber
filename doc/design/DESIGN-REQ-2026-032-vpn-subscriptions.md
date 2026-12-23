# VPN 订阅详细设计

## 1. 文档信息

DESIGN-REQ-2026-032 · 0.2 · 开发中 · 2026-11-27

[需求](../requirements/REQ-2026-032-vpn-subscriptions.md) · [数据库设计](../database/DB-REQ-2026-032-vpn-subscriptions.md) · [测试](../test/TEST-REQ-2026-032-vpn-subscriptions.md)

## 2. 设计摘要与范围

运营从套餐版本历史发放指定版本。商城按套餐的可用面板配置提交首次开通。两种来源使用同一套数据库状态和面板核实。

## 3. 总体设计

Saber 调用 Gateway 的订阅路由，Gateway 透传核验后的租户及身份。VPN 通过 System 复核实时授权。Commerce 通过独立 gRPC 履约契约调用 VPN。VPN 调度数据库任务并调用固定面板的适配器。

## 4. 核心流程设计

受理事务校验租户、发布版本、面板绑定及用户名额，并冻结实际面板、协议和权益。工作进程凭数据库租约推进状态。发送创建后以原面板上的用户名及操作标记核实，通过确认的创建时间确定期限。期限修正使用固定目标值，核实后把账户归属和交付终态一起提交。

## 5. 后端设计

运营具备精确发放权限且目标处于其数据范围。本人查询和获取链接按当前用户和租户过滤。Commerce 凭证只授予履约方法和配置中的租户。

## 6. API 契约

`POST /blade-vpn/subscriptions/grant` 接收发放意图和幂等标识。`GET /blade-vpn/subscriptions/grant/users` 提供授权用户选择。现有套餐候选接口提供面板。`GET /blade-vpn/subscriptions/mine` 分页查询本人订阅。`GET /blade-vpn/subscriptions/mine/link` 单独返回授权链接。公开契约见 [OpenAPI](../../../go-blade/api/openapi/openapi.yaml)。

## 7. 前端设计

发放表单加载候选面板，清除上次选择。重复提交同一意图使用原标识。套餐和账户详情仅展示脱敏快照。本人链接响应保留在临时弹窗，关闭、会话变动或离开页面清空。面板绑定页提供商城默认面板配置。

`GET /blade-vpn/subscriptions/mine` 的 `summary` 提供当前周期及其用量、已购期限、可确认的下次刷新和待核实提示。摘要由 VPN 从本人账户的完整周期读取，历史分页单独渲染。额度耗尽时提示现有周期已用尽，保留可确认的下次刷新时间。

## 8. 数据库、配置与发布影响

按 [迁移说明](../../../go-blade/docs/database/vpn-subscriptions.md) 应用 `000034`。VPN 和商城共同配置专用凭证文件。提供角色菜单、动作权限及默认面板后，进入目标环境验收。

## 9. 安全、测试与可观测性

审计保留授权调用的动作元数据，凭据响应禁止缓存。自动测试验证权限、链接脱敏、MySQL 结构、竞争和回查。浏览器与真实面板验收见测试文档。

## 10. 发布与回滚

发布前备份数据库。回退应用时保留迁移和持久任务。恢复服务时继续原面板核实已受理任务。

## 11. 风险、评审与变更

2026-11-23 实现持久发放与本人查询。疑似发送但查无结果时保持待核实。已确认的原面板继续保留以支持恢复。

2026-11-24 更新 Saber 交互。运营发放结果未知时保留原用户、版本、面板和请求标识。本人订阅页采用当前或最近订阅卡片与历史分页，链接按需获取，可直接复制或手动选中。 [UI 工单 08](../../.scratch/vpn-ui-redesign/issues/08-subscription-grant.md) · [UI 工单 09](../../.scratch/vpn-ui-redesign/issues/09-my-subscriptions.md)

2026-11-27 本人订阅页接入权威周期摘要，并显示耗尽和下次刷新。

2026-12-18 `summary.currentPeriod` 提供 `nodeState`，远端授权确认后附 `nodeNames`。`nodeChangeFailureCode` 描述已到期切换任务的核对结果。续期的目标沿用 `000041` 已持久化的同面板、协议和完整节点组。 [续期与换档节点切换](../../../go-blade/.scratch/vpn-plan-inbounds/issues/04-renewal-and-plan-changes.md)
