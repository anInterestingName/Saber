# VPN 账户受控写入详细设计

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 编号、版本和状态 | DESIGN-REQ-2026-027，0.1，开发中 |
| 负责人及更新 | Codex，2026-11-20 |
| 关联 | [需求](../requirements/REQ-2026-027-vpn-account-management.md) · [数据库设计](../database/DB-REQ-2026-027-vpn-account-management.md) · [测试](../test/TEST-REQ-2026-027-vpn-account-management.md) |

## 2. 设计摘要与范围

在账户库存基础上提供创建、停复机、配额、到期和操作结果核对。创建使用部署配置的面板协议，并在账户名中保留服务生成的 `bladevpn_<雪花 ID>` 命名空间。

## 3. 总体设计

Saber → Gateway → VPN。VPN 通过 System 校验实时身份、每个动作、目标用户和范围，再在 MySQL 中预先持久化请求。Panel HTTP 请求仅使用固定源站的创建和更新路由。

## 4. 核心流程设计

- 提交按当前租户、操作人和请求键去重。同键同内容可重放，同键不同内容拒绝。
- 领取操作使用数据库 CAS。单次远端 HTTP 写入关闭传输自动重试。超时后持久化待核实状态，允许读回。领取者退出时，另一个副本等候领取窗口结束后进行读回。
- 创建结果须校验用户名、非空的随机操作标记、协议和目标配额期限。确认后将绑定与操作终态写入同一事务。
- 已绑定账户在写入前匹配远端用户名和创建时间，面板管理员的访问范围由 Marzban 校验。账户配置须明确返回空的 `next_plan`，请求仅发送指定字段。过期、流量用尽或存有待启用状态时拒绝直接恢复。

## 5. 后端设计

写入前探测兼容版本为 Marzban v0.8.4。上游 PUT 会按提交内容处理已有计划和协议，当前实现拒绝带下一套餐的账户，并省略既有协议、入站和其他未改动字段。Marzban 未提供此接口的条件写入；部署期间需要协调面板内的并行人工变更。 [Marzban v0.8.4 更新实现](https://github.com/Gozargah/Marzban/blob/v0.8.4/app/db/crud.py#L408-L497)

## 6. API 契约

| HTTP | 精确动作 | 行为 |
| --- | --- | --- |
| POST /blade-vpn/accounts/manage/create | vpn:account:create | 当前租户用户、初始配额及到期 |
| POST /blade-vpn/accounts/manage/state | vpn:account:state | 已绑定账户停用或恢复 |
| POST /blade-vpn/accounts/manage/quota | vpn:account:quota | 设置绝对字节数 |
| POST /blade-vpn/accounts/manage/expiry | vpn:account:expiry | 设置 UTC 到期秒数 |
| GET /blade-vpn/accounts/operations | vpn:account:operations | 自己当前授权范围内最近 20 条操作 |
| POST /blade-vpn/accounts/operations/reconcile | vpn:account:operations 及原动作权限 | 继续未领取操作或读回结果 |

ID 和配额以字符串传输。控制面状态与 `xrayState` 各自输出，当前 Xray 证据待独立核验。业务错误及操作原因通过白名单呈现。

## 7. 前端设计

独立按钮权限控制账户页的创建、详情动作和操作记录。创建时在当前租户和数据范围内按姓名或登录账号选择关联用户。调整时显示面板用户名及已有配额或到期时间。流量配额可选 GiB、MiB、B 或不限，提交时转换为精确字节数。请求失败后可以用相同请求标识重试。切换身份会清理请求与会话内草稿。

## 8. 数据库、配置与发布影响

应用 000026，配置 `InventoryEnabled`、`AccountWritesEnabled` 和面板支持的 `CreateProtocol`。写入通过受控内网 gRPC，并实时复核动作权限、租户和数据范围。默认关闭，读库存的发布对于写入开关保持独立。

## 9. 安全、测试与可观测性

账号操作审计保留操作者、目标、动作、时间和脱敏结果。模拟 HTTPS 覆盖更新字段、下一套餐保护和 409。真实 MySQL 覆盖并发、升级、新装和回查。真实 HK 与 Xray 单独验收。

## 10. 发布与回滚

先迁移并验证内网 gRPC，再发布动作权限和写入开关。需暂停时关闭写入入口并保留操作记录，后续恢复可继续核实。

## 11. 风险、评审与变更

结果未知时保持记录为待核实并阻止对同一账户的新写入。2026-11-20 新建 0.1，目标环境待验收。

2026-11-24 更新 Saber 交互。独立弹窗显示目标面板、当前配额和到期时间，操作结果区分面板执行与 Xray 验证。近期记录显示实际面板和时间，继续处理与核实沿用原动作权限。 [UI 工单 05](../../.scratch/vpn-ui-redesign/issues/05-account-actions.md) · [UI 工单 06](../../.scratch/vpn-ui-redesign/issues/06-account-operations.md)
