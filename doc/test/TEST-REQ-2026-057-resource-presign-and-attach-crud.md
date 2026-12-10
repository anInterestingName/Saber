# 附件与预签名文件管理及基础增删改查测试文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 测试编号 | `TEST-REQ-2026-057` |
| 文档版本 | `0.1` |
| 文档状态 | 双仓自动化门禁与 PG 18 实库集成已全部通过（14 项联调手工用例待执行） |
| 关联需求 | [REQ-2026-057](../requirements/REQ-2026-057-resource-presign-and-attach-crud.md) |
| 关联设计 | [DB-REQ-2026-057](../database/DB-REQ-2026-057-resource-presign-and-attach-crud.md) · [DESIGN-REQ-2026-057](../design/DESIGN-REQ-2026-057-resource-presign-and-attach-crud.md) |
| 更新日期 | `2026-12-10` |

---

## 2. 工程自动化门禁命令

| 仓库 | 检查项 | 命令 | 状态 | 备注 |
| --- | --- | --- | :---: | --- |
| `go-blade` | Protobuf 桩与契约一致性 | `.\scripts\check-proto.ps1` | 已通过 | `BE-FIX` 实测：`Protobuf regeneration matches all committed stubs.` |
| `go-blade` | 策略同步 / 网关生成 / OpenAPI 生成 | `go run ./scripts/sync-rpc-policies.go -check && go run ./scripts/gen-gateway.go -check && go run ./scripts/gen-openapi.go -check` | 已通过 | `BE-FIX` 实测：`policies.json`（31 规则）与 `openapi.yaml`（747310 B）无漂移 |
| `go-blade` | 全仓格式化、静态门禁与单测 | `.\scripts\check.ps1` | 已通过 | `BE-FIX` 实测：`gofmt`、`scripts`、`check-logging`（477 源文件 0 违规）、`check-arch`（8 服务 561 文件 0 违规）及全 10 模块 `go vet` + `go test` 全绿 |
| `go-blade` | `pkg/oss`、`resource`、`gateway` 并发竞态测试 | `.\scripts\check.ps1 -Target pkg,resource,gateway -Race` | 已通过 | `BE-FIX` 实测：`pkg -Race`、`resource -Race`、`gateway -Race` 均全绿（无竞态、0 失败） |
| `go-blade` | `000038` PG 18 迁移红线与实库集成测试 | `go test -tags=integration -count=1 ./scripts/internal/migrateverify/... ./services/resource/... ./services/gateway/test/...` | 已通过 | `BE-FIX` 实测：临时 PostgreSQL 18 容器上 `migrateverify`（含 `.down.sql` 还原 `15332`）、`services/resource`（直传并发幂等/补偿/宽限期清理/CRUD/48507/48508）与 `services/gateway/test`（Gateway->Resource->Mock S3）全绿 |
| `Saber` | 前端单测与会话测试 | `pnpm run test && pnpm run test:session` | 已通过 | `FE-FIX` 实测：`test` 367/367、`test:session` 71/71（含 `resource-presign-and-attach.test.mjs` 11/11、`resource-attach-preview.test.mjs` 4/4，0 失败） |
| `Saber` | TypeScript 类型检查 | `pnpm run type-check` | 已通过 | `FE-FIX` 实测 `vue-tsc --noEmit && tsc --noEmit -p tsconfig.node.json` 0 错误 |
| `Saber` | 样式与组件规范审计 | `pnpm run style-audit` | 已通过 | `FE-FIX` 实测 0 新增 error，无陈旧基线与陈旧例外 |
| `Saber` | 国际化完整性与构建 | `pnpm run i18n-audit && pnpm run test:i18n && pnpm run build` | 已通过 | 实测 `i18n-audit` 6012 keys / 341 files、`test:i18n` 8/8、`vite build` 12.25s；`git grep -n -i "avue"` 0 匹配 |

---

## 3. 手工与端到端验收用例（14 项）

| 用例编号 | 覆盖 AC | 测试场景 | 预期结果 | 状态 |
| --- | :---: | --- | --- | :---: |
| `TC-001` | `AC-001` | 在空库与 `000037` 存量库分别执行 `000038` 迁移、二次重复执行及 `.down.sql` 回滚 | 零外键/CHECK/触发器/生成列；`blade_oss`、`blade_attach`、`blade_attach_upload_session` 结构与索引一致；`attach:add` / `attach:edit` 仅授权管理员角色 | 待执行 |
| `TC-002` | `AC-002, AC-010` | 在「对象存储」配置 MinIO（内网 `endpoint` + 外网 `public_endpoint` + `max_file_size = 100MB`）并启用；编辑已有配置的 `public_endpoint` 与上限 | 新配置生效，历史已绑定附件的 `storage_fingerprint` 不发生失配，旧附件读取/下载/删除正常 | 待执行 |
| `TC-003` | `AC-003, AC-008` | 在「附件管理」点击「上传文件」，在 MinIO 通道拖拽 48 MB ZIP 与 PNG 图片并填写备注后上传 | 展示 `Init -> XHR PUT 进度条 -> Complete` 三步流程；网络请求直接 `PUT` 到 `public_endpoint`，不携带 `Blade-Auth`；落库后列表顶部实时出现新记录且备注正确 | 待执行 |
| `TC-004` | `AC-003` | 直传过程点击「取消」，或伪造与 `declared_size` 不符的文件体 / 改扩展名伪装可执行文件后调用 `Complete` | 取消触发 `Abort` 并清理未确认对象；大小不符返回 `48505`、内容魔数校验失败或非法类型补偿删对象并拒绝落库 `blade_attach` | 待执行 |
| `TC-005` | `AC-003` | 使用同一 `upload_id` 并发或重复调用 `CompleteDirectUpload` | 仅生成 1 条 `blade_attach` 记录，重复调用幂等返回同一 `AttachInfo`，无重复落库 | 待执行 |
| `TC-006` | `AC-004` | 将活跃存储切换为 `local-default`，先后上传 2 MB 图片与 25 MB 压缩包，以及个人中心修改头像 | `Init` 返回 `mode = proxy`，2 MB 文件无缝走 `put-file` 成功落库，25 MB 文件在代理上限处被明确拦截；个人头像与公告传图保持可用 | 待执行 |
| `TC-007` | `AC-005` | 制造超期未确认的 `pending` 上传会话并运行清理任务 | 清理器删除远端残留对象并将会话状态推进为 `expired (4)`，后续 `Complete` 返回 `48502` | 待执行 |
| `TC-008` | `AC-006, AC-009` | 在 MinIO 通道点击「下载」与「预览」 | 下载触发浏览器原生下载且保存文件名等于最新 `original_name`（不经 Axios Blob 读入内存）；图片/PDF 在线预览正常打开 | 待执行 |
| `TC-009` | `AC-006, AC-008` | 点击「临时链接」，切换 5 分钟 / 1 小时有效期与 `attachment` / `inline` 模式并复制链接在无痕窗口访问 | S3 返回带 `public_endpoint` 与 `response-content-disposition` 的直链，Local 返回含 `download=1` 的站内短期签名链接；无登录态可按权限直接访问且不泄露用户 Token | 待执行 |
| `TC-010` | `AC-007, AC-008` | 打开「详情」抽屉核对元数据、复制对象 Key，点击「编辑」修改文件名与备注并保存 | 详情抽屉展示完整字段与备注；编辑保存后列表文件名与备注立即更新，底层 `name` 对象 Key 保持不变，再次预签名下载使用新展示文件名 | 待执行 |
| `TC-011` | `AC-007, AC-008` | 将文件「停用」后尝试下载、预览与生成临时链接，再「启用」恢复 | 停用后行内下载/临时链接禁用，直接调用 `GetPresignedURL` 返回 `48507`；启用后恢复正常访问 | 待执行 |
| `TC-012` | `AC-007` | 对 `unbound` 记录执行「关联原存储」，以及勾选多条记录执行「批量删除」（含部分失败重试） | `unbound` 核验后一次性绑定；批量删除部分失败弹出 `BatchResultDialog` 展示原因并可一键重试 | 待执行 |
| `TC-013` | `AC-011` | 使用仅含 `attach:list` 角色、跨租户账号及尝试操作 `commerce_private` 记录 | 无 `attach:add` 隐藏上传入口，无 `attach:edit`/`delete` 后端返回 `403`；跨租户与 `commerce_private` 附件在列表/详情/编辑/启停/预签名接口均被隔离拒绝 | 待执行 |
| `TC-014` | `AC-008, AC-012` | 在桌面端（1440px）与移动端（375px）及浅色/暗黑主题下巡检 `/resource/attach` 与 `/resource/oss` | 布局无横向溢出、状态标签符合方案 A 规范、浅色/暗黑对比度达标、双语切换无遗漏词条 | 待执行 |
