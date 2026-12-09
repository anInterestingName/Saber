# 统一系统设置中心、菜单重构与租户运行时配置升级测试文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 测试编号 | `TEST-REQ-2026-055` |
| 文档版本 | `0.4` |
| 文档状态 | 双仓 12 工单（`BE-01`~`BE-06`、`FE-01`~`FE-06`）实施、7 页零空白视觉统一与系统设置菜单图标升级完成；Saber 全量单测（343/343）、审计与构建全绿，14 项联调手工用例待执行 |
| 关联需求 | [REQ-2026-055](../requirements/REQ-2026-055-system-settings-center.md) |
| 关联设计 | [DB-REQ-2026-055](../database/DB-REQ-2026-055-system-settings-center.md) · [DESIGN-REQ-2026-055](../design/DESIGN-REQ-2026-055-system-settings-center.md) |
| 最后更新 | `2026-12-09` |

---

## 2. 工程自动化门禁命令

| 仓库 | 检查项 | 命令 | 状态 | 实测结果（2026-12-09） |
| --- | --- | --- | :---: | --- |
| `go-blade` | Protobuf 桩与契约生成一致性 | `.\scripts\check-proto.ps1` | 通过 | exit 0：`Protobuf regeneration matches all committed stubs.` |
| `go-blade` | 日志静态门禁（全仓）与本次改动模块格式化/vet | `gofmt -l services/auth services/gateway/internal/handler/setting_center_test.go`、`go run ./scripts/check-logging.go`、`go vet ./services/auth/... ./services/system/... ./services/gateway/...` | 通过 | exit 0：`gofmt` 0 差异；`check-logging.go` 扫描 459 个 Go 文件 0 违规；3 个目标模块 `go vet` 0 报错 |
| `go-blade` | 变更域后端单测（`auth`/`system`/`migrateverify`/`gateway`） | `go test -count=1 ./services/auth/... ./services/system/... ./scripts/internal/migrateverify/... ./services/gateway/test/...` 与 `go test -count=1 ./services/gateway/internal/handler -run "Setting\|Settings\|Feature\|SiteConfig\|AuthRetry\|Register\|PasswordReset\|Session\|AuthWrite_ServiceUnavailable"` | 通过 | 上述 5 个测试作用域全绿（0 fail / 0 skipped；注：当前工作区混入未在本需求范围内的 `000034` 进行中改动导致 `handler` 包 `CancelMyVPNOrder` 相关用例失败，未纳入本需求全包结论） |
| `go-blade` | `000033` 迁移红线与实库 PG 18 + Redis 7 集成测试（首轮实施验收） | `go test -tags=integration -count=1 ./scripts/internal/migrateverify/... ./services/system/internal/server/... ./services/auth/internal/server/...` | 通过（历史实库基线） | 首轮实施时在独立临时 `postgres:18-alpine` + `redis:7-alpine` 容器实库全绿；本轮仅涉及 `auth` 逻辑与 `gateway` 映射微调，未变更迁移或表结构 |
| `Saber` | 统一系统设置中心专项单测 | `node --test scripts/system-settings-center.test.mjs` | 通过 | exit 0：**11/11 pass**（0 fail / 0 skipped），覆盖 `useCommonStore`/`useSiteConfigStore` 租户快照隔离、`legal-doc-dialog` 防 XSS、`feature-switch-list`、`general.vue` 校验与预览、`security.vue` 整页只读与 `48308` 单通道提示、`legal.vue` 多页签/HTTPS/XSS/403/`48309`/URL 清理、8 项系统设置菜单图标归一化及 7 页统一零空白视觉结构防回流 |
| `Saber` | 邮件配置与色彩系统及国际化单测 | `node --test scripts/mail-settings.test.mjs && node --test scripts/color-system.test.mjs && pnpm run test:i18n` | 通过 | exit 0：`mail-settings` **7/7 pass**；`color-system` **10/10 pass**；`test:i18n` **8/8 pass**（均 0 fail / 0 skipped） |
| `Saber` | 登录会话专项单测 | `pnpm run test:session` | 通过 | exit 0：**71/71 pass**（0 fail / 0 skipped） |
| `Saber` | 全量前端单测回归 | `pnpm run test` | 通过 | exit 0：**343/343 pass**（0 fail / 0 skipped） |
| `Saber` | TypeScript 类型检查 | `pnpm run type-check` | 通过 | exit 0：`vue-tsc --noEmit && tsc --noEmit -p tsconfig.node.json` 0 报错 |
| `Saber` | 样式与组件规范静态审计 | `pnpm run style-audit` | 通过 | exit 0：0 新增 error，0 陈旧基线与陈旧例外（既有登记例外 174 处：`UI001: 115, UI004: 4, UI007: 17, UI008: 19, UI013: 3, UI018: 16`） |
| `Saber` | 国际化完整性审计 | `pnpm run i18n-audit` | 通过 | exit 0：`5870 locale keys checked, 333 source files scanned (whitelist entries: 0)` |
| `Saber` | 生产构建 | `pnpm run build` | 通过 | exit 0：`2468 modules transformed`，`dist/` 与 gzip/brotli 产物完整生成 |
| `Saber` | Avue 零活动引用核验 | `git grep -n -i "avue" -- src package.json pnpm-lock.yaml` | 通过 | 0 处活动引用（exit 1 无匹配，等效替代 `rg`） |

---

## 3. 手工与端到端验收用例（14 项）

> `BE-01`–`BE-06` 与 `FE-01`–`FE-06` 双仓实施及全部工程自动化门禁、PostgreSQL 18 + Redis 7 实库集成测试已通过；下列 14 项联调手工验收用例尚未在联调环境执行，如实保留「待执行」。

| 用例编号 | 覆盖 AC | 测试场景 | 预期结果 | 状态 |
| --- | :---: | --- | --- | :---: |
| `TC-001` | `AC-001` | 迁移 `000033` 空库初始化与从 `000032` 增量升级，重复执行两次 | 零外键/CHECK/触发器/生成列；顶级「系统设置」含 7 个子菜单；「系统管理」剩 10 项、「资源管理」剩「附件管理」、「VPN 设置」下线且不报错 | 待执行 |
| `TC-002` | `AC-001, AC-009` | 使用历史已授权 `vpn:settings:*`、`commerce:settings:*` 或 `system:mail:*` 的非超管角色登录 | 自动获得「系统设置」父菜单及对应可见子菜单，顶栏导航连通正确，旧 `/vpn/settings` 书签访问自动跳转至 `/settings/features` | 待执行 |
| `TC-003` | `AC-002` | `000033` 迁入旧 `account.registerUser = 'true'` 租户；`/system/param` 搜索 `register` 或 `settings.` | 旧值成功迁移至 `settings.auth.register.enabled`，旧行逻辑删除；`/system/param` 不再显示该项且禁止写入 `settings.*` | 待执行 |
| `TC-004` | `AC-002, AC-011` | 在「功能开关」或「安全认证」关闭 `允许访客自助注册`，确认弹框后提交 | 弹出高危影响范围确认框；确认后登录页隐藏注册入口；直接 POST `/blade-auth/register`、`/check`、`/email/send` 返回 `48310` / `403` | 待执行 |
| `TC-005` | `AC-002` | 停用 Redis 或模拟 `SettingsService` 不可用时请求注册接口 | `GetRegisterConfig` fail-closed 返回 `enabled: false`；`Register` 返回 `503`，绝不回落 YAML 放行 | 待执行 |
| `TC-006` | `AC-003` | 关闭 `auth.password_reset.enabled` 与 `auth.login.remember_enabled` | 登录页隐藏「忘记密码」与「保持登录」勾选项；直接调用找回密码发码被拒绝，记住会话不签发长效 Cookie | 待执行 |
| `TC-007` | `AC-004` | 在「安全认证」输入越界值（如锁定次数 `0` 或密码最小长度 `4`）；修改为有效值（`3` 次、`10` 分钟、`10` 位） | 越界输入被前后端共同拦截并报 `48308`；有效值保存后，连续输错 3 次密码锁定账户，新注册密码少于 10 位被拒绝 | 待执行 |
| `TC-008` | `AC-005, AC-010` | 在「通用设置」修改站点名、登录欢迎语、版权、备案号并保存 | 控制台顶栏、浏览器标签与访客登录/注册页实时更新站点品牌与页脚备案 | 待执行 |
| `TC-009` | `AC-006` | 账号 A 从未改过布局，管理员在「通用设置」将默认布局改为 `top`；账号 B 此前在右上角抽屉手动选过 `side` | 账号 A 刷新后自动变为 `top` 布局；账号 B 仍保持个人偏好的 `side` 布局，点击「恢复默认」后才回到 `top` | 待执行 |
| `TC-010` | `AC-007, AC-010` | 在「登录条款」开启注册强制勾选；先后尝试提交含 `<script>alert(1)</script>` 的正文与历史脏数据渲染 | 保存前前后端分别拦截（后端返回 `48308`）危险脚本/事件属性并禁止入库；已持久化正文中特殊标签被安全转义渲染无弹窗 XSS；登录页展示条款链接与提示，注册页未勾选协议无法提交，点击链接弹出阅读窗 | 待执行 |
| `TC-011` | `AC-008` | 打开「功能开关」，点击 `ⓘ` 查看详情与复制 Key；双标签页并发编辑同一开关制造 `48302` 冲突 | 主视图简洁无技术参数铺陈；冲突行出现紧凑红色提示与「拉取权威最新值」按钮，点击后恢复最新版本号 | 待执行 |
| `TC-012` | `AC-009` | 在「角色管理 → 权限设置」新建角色仅勾选「登录条款（查看+修改）」和「功能开关 → VPN 服务（仅查看）」 | 该角色登录后仅见上述两项，VPN 开关呈只读不可拨动；直调网关修改接口或读通用设置接口返回 `403` | 待执行 |
| `TC-013` | `AC-005, AC-008` | 在「功能开关」关闭 `允许余额充值` 后切至「商城运营 → 统一支付平台」查看状态 | 两处视图状态完全一致（均显示已关闭），确认同源共享，无数据分裂 | 待执行 |
| `TC-014` | `AC-010` | 在桌面端（1440px）与移动端（375px）视口以及浅色/暗黑主题下巡检 `/settings/*` 全部页面与登录页 | 无横向滚动条、无文字重叠、无语义色对比度异常 | 待执行 |
