# TEST-REQ-2026-056 VPN 套餐等级、订阅全生命周期与存量认领隐藏测试报告

- **关联需求**：[REQ-2026-056](../requirements/REQ-2026-056-vpn-plan-tier-and-lifecycle.md)
- **发布手册**：[vpn-plan-tier-and-lifecycle-rollout.md](../../../../go-blade/docs/database/vpn-plan-tier-and-lifecycle-rollout.md)
- **测试日期**：2026-12-09
- **测试状态**：自动化单测、契约与静态门禁、隔离 PostgreSQL 18 实库全套集成验证（含 `000033 -> 000034` 增量回填、Schema 清单及双 Worker 端到端场景 1–7）全部 **PASS**；仅余真实联调环境浏览器手工冒烟 `SM-01`–`SM-07`。

---

## 1. 自动化与 PostgreSQL 18 实库集成验证结果

### 1.1 `go-blade` 后端与契约门禁
| 检查项 | 覆盖范围与关键断言 | 结果 |
| --- | --- | --- |
| 契约生成与零漂移 | `check-proto.ps1`、`sync-rpc-policies.go -check`（31 条）、`gen-gateway.go -check`、`gen-openapi.go -check` | **通过** |
| 静态红线与代码规范 | `check-logging.go`、`check-arch.go`、`gofmt`、`go vet ./...` | **通过** |
| 全模块单元测试 | `api`、`pkg`、`scripts`、`services/vpn`、`services/commerce`（含 `servicefulfillment.TestCleanupExpiredUpgradeQuotes`）、`services/gateway` | **通过** |
| PG 18 Schema 与迁移 | `services/commerce/internal/schema`（含 `ix_c_upgrade_quote_expired_cleanup` 索引与红线检验）、`scripts/internal/migrateverify`（含 `TestVPNLifecycleMigration_000034_PostgreSQLUpgradeAndBackfill` 回填与幂等检验） | **通过（0 SKIP / 0 FAIL）** |
| PG 18 双 Worker 端到端 | `TestPostgreSQLVPNLifecycleScenarios`（场景 1–7：次月 `/reset`、超时幂等、升档折抵与 48219/48240、LIFO 退续期 48241/48243、降档排期 48242、异步 `CANCELLING -> CANCELLED` 退款闭环、跨期边界 `account_pending`、`preview_only=true`、链式升级原价基数）及 `TestPostgreSQLCommerceVPNLifecycle` | **通过（0 SKIP / 0 FAIL）** |

### 1.2 `Saber` 前端门禁与单元测试
| 检查项 | 覆盖范围与关键断言 | 结果 |
| --- | --- | --- |
| VPN & 商城单测 | `vpn-account-claim-hidden.test.mjs`、`vpn-lifecycle-frontend.test.mjs`（含 `preview_only: true` 与 0 元升档路由断言）、`vpn-subscription-presentation.test.mjs`、`commerce-admin.test.mjs`、`system-settings-center.test.mjs` | **通过** |
| 会话与 i18n 单测 | `pnpm run test:session`（65/65）、`pnpm run test:i18n`（8/8） | **通过** |
| 类型、样式、i18n 与构建 | `pnpm run type-check`、`pnpm run style-audit --fail-on-stale`、`pnpm run i18n-audit`、`pnpm run build` | **通过** |

---

## 2. 联调环境浏览器手工冒烟用例（待目标环境联调执行）

| 编号 | 场景 | 核心预期 | 状态 |
| --- | --- | --- | --- |
| `SM-01` | 「VPN 账户」存量认领隐藏 | 侧栏与页内无认领按钮/弹窗，`vpn:account:bind` 权限已清理 | 待联调执行 |
| `SM-02` | 套餐 `tier` 编辑与发布 | 可设置 `0..1000000` 整数档位，`tier=0` 不触发跨档升降 | 待联调执行 |
| `SM-03` | 商城货架预览与升档倒计时 | 浏览货架发 `preview_only=true` 不写报价单；弹窗显示 5 分钟倒计时与折抵明细，过期自动提示刷新 | 待联调执行 |
| `SM-04` | 0 元全额折抵（余额开关关闭态） | 关闭租户余额支付后，0 实付全额折抵升档仍可直接完成兑换 | 待联调执行 |
| `SM-05` | 未生效续期 LIFO 取消与 48241/48243 | 提示先退尾序续期；退完后正常发起升档；并发双升档仅 1 笔成功 | 待联调执行 |
| `SM-06` | 下周期降档预约与 48242 拦截 | 高档购低档排期显示生效时间，期间禁止叠加其他购买/变更；取消后原路退款 | 待联调执行 |
| `SM-07` | 我的订阅视图状态展示 | 被升档替代行显示「已由升档替代」与 `superseded_at` 替代时间；已取消行状态正确 | 待联调执行 |
