# VPN 存量账户绑定与查询详细设计

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 编号、版本、状态 | DESIGN-REQ-2026-026，0.1，开发中 |
| 负责人、更新 | Codex，2026-11-20 |
| 关联 | [需求](../requirements/REQ-2026-026-vpn-accounts.md) · [数据库设计](../database/DB-REQ-2026-026-vpn-accounts.md) · [测试](../test/TEST-REQ-2026-026-vpn-accounts.md) |

## 2. 设计摘要与范围

基于 VPN 固定 HTTPS 面板连接，交付存量认领及账户、详情、用量读取。

## 3. 总体设计

Saber → Gateway → VPN。VPN 向 System 复核授权和目标身份，使用 VPN 自身的 MySQL 绑定记录和 Marzban 的快照。Gateway 维护精确动作并复用统一 RPC 桥接。

## 4. 核心流程设计

- 预览验证平台调用方、动作权限与目标身份，读取面板并返回脱敏快照。确认重新核对目标以及面板记录的创建时间，以数据库唯一键保存归属。
- 列表在本地读取事务内过滤、计数和分页，然后以当前页精确用户名批量查询。空页直接返回，缺行和面板失败分别标记为 `missing`、`unavailable`。
- 详情和用量以本地绑定 ID 校验租户和归属。读取时远端账号名与创建时间均须匹配；面板错误与资源缺失返回不同业务状态。

## 5. 后端设计

账号权限由 System 实时计算。VPN 以 `owner_user_id` 和 `owner_dept_id` 叠加本人及部门范围。平台操作者创建时部门独立保存在 `create_dept`。本地 SQL 参数和动态出站路径采用脱敏观测。

Marzban v0.8.4 的批量接口支持重复 `username` 参数。用量接口返回节点聚合，VPN 只输出总字节数。 [Marzban v0.8.4 账户路由](https://github.com/Gozargah/Marzban/blob/v0.8.4/app/routers/user.py#L183-L246)

## 6. API 契约

| HTTP 路径 | 权限 | 关键参数与结果 |
| --- | --- | --- |
| GET /blade-vpn/accounts/list | vpn:account:view | current、size；本地分页及远端状态 |
| GET /blade-vpn/accounts/detail | vpn:account:view | 本地 ID；绑定和可用快照 |
| GET /blade-vpn/accounts/usage | vpn:account:view | 本地 ID；上游默认近期窗口总字节数 |
| GET /blade-vpn/accounts/bind/panel-users | vpn:account:bind | 当前面板未占用的用户名；支持搜索及加载下一批 |
| POST /blade-vpn/accounts/preview | vpn:account:bind | 用户名、目标租户、用户 ID；预览版本及快照 |
| POST /blade-vpn/accounts/bind | vpn:account:bind | 相同目标及预览版本；已确认记录 |

分页默认 10 条，最多 20 条。账号 ID 与流量以字符串返回。到期使用 UTC Unix 秒，0 表示不限。配额 0 表示不限，null 表示上游未提供。响应使用 `Cache-Control: no-store`。

## 7. 前端设计

使用 System 动态下发的 `/vpn/accounts` 菜单，提供列表、详情及平台认领弹窗。认领时从当前面板搜索可见且未占用的用户名，再搜索租户和所选租户的有效用户。配置面板超级管理员可以搜索整块面板的候选，认领只建立 Saber 内的用户关联。更换目标租户时清空关联用户。预览确认分两步。切换登录用户、租户或面板时取消旧请求并清除选择。

账户总览与面板账户页签共用组件。详情按本地账户 ID 读取，账户快照与近期用量彼此独立，近期用量失败可单独重试。仅在后端确认本地归属且远端账户缺失时，使用授权列表中的本地记录，并清除远端快照。

## 8. 数据库、配置与发布影响

应用迁移 `000025` 后启用 `InventoryEnabled` 并配置 `DB`，账户能力就绪探针检查 MySQL。认领走受控内网 gRPC，Gateway 和 VPN 核对动作，System 复核身份与目标租户。

## 9. 安全、测试与可观测性

工程覆盖模拟 HTTPS 与 DTO、精确按钮、System 目标校验、动态 Trace 脱敏和真实 MySQL。目标部署的浏览器流程、证书及 HK 面板使用受控账户验收。

## 10. 发布与回滚

依次迁移、发布服务、配置证书和启用页面。恢复时可关闭账户功能或撤销权限，保留绑定数据。

## 11. 风险、评审与变更

部门归属取认领时业务所属部门，后续调整走专门操作。2026-11-20 创建 0.1，目标环境待验收。

2026-11-24 更新账户查询、详情和近期用量交互，实际数据范围与浏览器流程待验收。

2026-12-09 M1 止血变更：隐藏前端存量认领入口（移除 `src/views/vpn/components/account-workspace.vue` 中的「导入已有账户」按钮、认领弹窗与 `vpn:account:bind` 入口判断，保留 `src/api/vpn/accounts.ts` 中 `previewAccount` / `bindAccount` 历史导出并标记 `@deprecated`），并在 `go-blade` `000034` 迁移中收回 `vpn:account:bind` 权限；保留后端历史代码与既有账户绑定数据，既有账户列表、详情、用量、新增、启停、配额/到期调整及操作记录保持不变。
