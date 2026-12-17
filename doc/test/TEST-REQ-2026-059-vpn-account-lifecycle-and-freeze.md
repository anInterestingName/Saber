# TEST-REQ-2026-059：VPN 服务专属冻结、订阅吊销与受控删除测试文档

- **关联需求**：[REQ-2026-059](../requirements/REQ-2026-059-vpn-account-lifecycle-and-freeze.md)
- **数据库设计**：[DB-REQ-2026-059](../database/DB-REQ-2026-059-vpn-account-lifecycle-and-freeze.md)
- **详细设计**：[DESIGN-REQ-2026-059](../design/DESIGN-REQ-2026-059-vpn-account-lifecycle-and-freeze.md)
- **规划状态**：双仓自动化门禁与 PG 18 实库集成已全部通过（`BE-01`~`BE-02`、`FE-01`~`FE-02` 已实现并完成缺陷修复）；10 项联调手工用例（`TC-001`–`TC-010`）待目标联调环境执行

---

## 1. 工程自动化测试与门禁矩阵

### 1.1 `go-blade` 必跑门禁

| 门禁命令 | 覆盖范围 | 结论 |
| :--- | :--- | :--- |
| `.\scripts\check-proto.ps1` | `vpn.proto` 生成物、RPC 权限策略、`gateway_gen`、OpenAPI 3.0.3 一致性 | 已通过（PASS） |
| `.\scripts\check.ps1 -Target pkg,api,vpn,commerce,gateway,scripts -Race` | `gofmt`、`go vet`、竞态单测、AST 日志门禁与 `migrateverify` | 已通过（PASS） |
| `.\scripts\check.ps1` | 全工作区 11 个模块编译与单元测试 | 已通过（PASS） |
| `go test -tags=integration -count=1 ./scripts/internal/migrateverify/... ./services/vpn/... ./services/commerce/... ./services/gateway/test/...` | PostgreSQL 18 真实库 `000039` 升降级/红线检查、冻结/吊销/受控删除/幽灵清理集成用例 | 已通过（PASS） |

### 1.2 `Saber` 必跑门禁

| 门禁命令 | 覆盖范围 | 结论 |
| :--- | :--- | :--- |
| `pnpm run test` | 管理端冻结/吊销/删除交互（含幽灵账户禁用吊销、保留删除）、自助重置限流、商城 `48246` 与现有 Vitest/Node 用例 | 已通过（PASS） |
| `pnpm run test:session` | 会话与鉴权回归测试 | 已通过（PASS） |
| `pnpm run type-check` | 全仓 TypeScript 类型检查（0 错误） | 已通过（PASS） |
| `pnpm run style-audit` | Element Plus / 公共组件 / CSS Token 与颜色治理静检（0 违规） | 已通过（PASS） |
| `pnpm run i18n-audit` 与 `pnpm run test:i18n` | 双语词条完整度与错误码翻译一致性 | 已通过（PASS） |
| `pnpm run build` | 生产构建产物校验 | 已通过（PASS） |

---

## 2. 联调与手工验收测试用例（`TC-001`–`TC-010`）

| 用例编号 | 场景名称 | 前置条件 | 操作步骤 | 预期结果 | 状态 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `TC-001` | 服务隔离冻结与列表留存 | 用户已有正常 VPN 账户（`status=1`） | 管理员将 VPN 账户切换为冻结并填写原因；被冻结用户尝试登录 Saber 并切换至其他非 VPN 模块 | 用户登录与非 VPN 页面访问正常；VPN 管理页仍显示该账户且 `status="frozen"` 可筛出，`freeze_reason` 展示完整 | 待联调执行 |
| `TC-002` | 应急冻结绕过写开关与在途任务 | 关闭 `vpn.account.manual_write_enabled`，且账户存在未完成订阅发放任务 | 1) 管理员尝试修改到期时间或配额；2) 管理员执行冻结操作 | 1) 改期/改配额被开关拦截；2) 冻结立即成功，本地 `frozen=1`、面板状态变为 `disabled` | 待联调执行 |
| `TC-003` | 冻结期全链路阻断 | 用户 VPN 账户处于 `frozen=1` | 1) 用户在商城预览/提交 VPN 商品购买或直付；2) 运营尝试代发订阅；3) 用户进入「我的订阅」点击获取订阅链接 | 1) 商城报错 `48246` 并拦截支付；2) 代发报错 `48601`；3) 用户端显示冻结 `InlineHint` 与原因，取链/续期/升配/重置按钮禁用 | 待联调执行 |
| `TC-004` | 冻结态 Worker 停步保护 | 账户先已认领排队升级或直付续期任务，随后被管理员冻结 | 触发后台 Worker 轮询周期 | `dispatchSubscriptionToAccount` / `processDirectRenewal` / `dispatchUpgradeSubscription` / `processClaimedTrafficPeriod` 均识别冻结后停止下发面板变更 | 待联调执行 |
| `TC-005` | 正常账户解冻与无补延校验 | 账户已冻结且距离到期仍有 5 天，冻结持续 1 天 | 管理员执行解冻操作 | 本地 `frozen=0`，远端恢复 `active`，原 `expire` 时间点保持不变，不顺延 1 天 | 待联调执行 |
| `TC-006` | 过期/超流量账户安全解冻 | 账户冻结期间远端已过期、流量耗尽或为 `on_hold` | 管理员执行解冻操作 | 本地 `frozen=0` 清空，不强制调用 Marzban `PUT active`，响应携带 `reason="expired_or_limited"`，界面给予温和说明 | 待联调执行 |
| `TC-007` | 管理员吊销订阅链接 | 账户处于正常态且有历史订阅链接 | 管理员点击「吊销订阅链接」并危险确认；随后校验旧链接与重新获取新链接 | 确认弹窗后调用面板 `revoke_sub`，Redis 缓存失效；旧链接失效，新链接生效；后端日志无明文 `subscription_url` | 待联调执行 |
| `TC-008` | 用户自助重置与 24h 3 次限流 | 用户具权且 `SelfLinkEnabled=true`，账户未冻结 | 连续 4 次点击「重置订阅链接」并确认 | 前 3 次成功刷新订阅链接且旧链接失效；第 4 次返回 `48603` 并弹出限流友好提示 | 待联调执行 |
| `TC-009` | 活跃账户受控删除阻断与释放 | 准备两组账户：A 存在未到期有效主订阅（或排队降配/直付续期/在途任务）；B 仅存在已到期记录 | 管理员分别点击删除账户 A 与账户 B | A 返回 `48602` 阻断删除；B 正常软删账户并调用面板 `DELETE`，原用户可再次开通新账户，关联面板 `DeletePanel` 不再被阻塞 | 待联调执行 |
| `TC-010` | 幽灵账户清理与同名新建保护 | 账户 C 本地存在记录，面板端已删除（场景1），或面板端存在同 `username` 但 `created_at` 不同的新用户（场景2） | 管理员执行删除账户 C | 场景1：幂等软删本地账户 C；场景2：禁止向面板发送 `DELETE`，本地软删幽灵记录 C 且面板同名新用户完好无损 | 待联调执行 |
