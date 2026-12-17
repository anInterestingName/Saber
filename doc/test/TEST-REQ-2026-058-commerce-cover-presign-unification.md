# 全链路 S3/MinIO 单轨化、商品封面/私有资料预签名改造与东京边缘存储部署测试文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 测试编号 | `TEST-REQ-2026-058` |
| 文档版本 | `0.2` |
| 文档状态 | 双仓工程自动化门禁已通过（真 PG 18 实库复验、东京 MinIO 生产发布与 12 项手工用例待执行） |
| 关联需求 | [REQ-2026-058](../requirements/REQ-2026-058-commerce-cover-presign-unification.md) |
| 关联设计 | [DESIGN-REQ-2026-058](../design/DESIGN-REQ-2026-058-commerce-cover-presign-unification.md) |
| 更新日期 | `2026-12-11` |

---

## 2. 工程自动化门禁命令

| 仓库 | 检查项 | 命令 | 状态 | 备注 |
| --- | --- | --- | :---: | --- |
| `go-blade` | Protobuf 桩与三项契约一致性 | `.\scripts\check-proto.ps1` | 已通过 | `BE-02` / `BE-05` 实测：`Protobuf regeneration matches all committed stubs.`；`sync-rpc-policies -check`（30 规则）、`gen-gateway -check`、`gen-openapi -check`（739621 B）均 0 漂移 |
| `go-blade` | 核心模块并发竞态测试 | `go test -race -count=1 ./pkg/oss/... ./services/resource/... ./services/commerce/... ./services/gateway/...`（`.\scripts\check.ps1 -Target <module> -Race` 亦已逐模块跑通 `pkg` / `resource` / `commerce` / `gateway`） | 已通过 | `BE-05` 与独立复核实测全绿零竞态，覆盖 `pkg/oss`、`ValidateCommerceCover`（0 全量 GET）、`RegisterCommerceAsset`（ETag 指纹）、`SignCommerceAsset`（60s 直链）、`48508` 隔离及 `TestGateway_ResourcePresignAndAttachCRUD_MockS3` 全栈 E2E |
| `go-blade` | 全仓静态门禁与单测 | `.\scripts\check.ps1` | 已通过 | `BE-05` 与独立复核实测全绿：`gofmt`、`scripts` 12 包、Protobuf、三项契约门禁、`check-logging`（474 文件 0 违规）、`check-arch`（558 文件 0 违规）及全 10 模块 `go vet` / `go test` 全绿 |
| `go-blade` | PG 18 实库与 Mock S3 集成测试 | 编译：`go test -tags=integration -run=^$ ./services/resource/... ./services/commerce/... ./services/gateway/test/...`<br>实库定向复跑：<br>`go test -tags=integration -count=1 -run "TestPostgreSQLDirectUploadAndAttachCRUD\|TestPostgreSQLResource" ./services/resource/...`<br>`go test -tags=integration -count=1 -run "TestGateway_ResourcePresign_PostgresIntegration" ./services/gateway/test/...`<br>`go test -tags=integration -count=1 -run "TestPostgreSQL" ./services/commerce/...` | 编译通过 / 实库待执行 | **如实披露环境边界**：33 个集成测试包编译全部 0 报错，且离线等价 SQLite + `osstest.MockS3Server` 闭环（`TestGateway_ResourcePresignAndAttachCRUD_MockS3`）已真跑通过；因当前宿主机无本地 PostgreSQL 服务、Docker Desktop 守护进程未启动（`open //./pipe/dockerDesktopLinuxEngine failed`）且 `BLADE_TEST_POSTGRES_DSN` 未设置，真 PG 18 实库用例（`TestPostgreSQLDirectUploadAndAttachCRUD`、`TestPostgreSQLResource*`、`TestGateway_ResourcePresign_PostgresIntegration` 等）按框架 `t.Skip` 跳过（注：`services/gateway/test` 下另含 9 项依赖多容器集群 `BLADE_TEST_GATEWAY_URL`/`BLADE_TEST_RUNTIME_DSN` 的 `TestIntegration_*`，故实库复跑须按左列 `-run` 定向过滤避免误报）；待启动 Docker Desktop 并注入 DSN 后复跑 |
| `Saber` | 前端单测与会话测试 | `pnpm run test && pnpm run test:session` | 已通过 | `FE-03` 与独立复核实测：`test` 377/377、`test:session` 71/71（0 失败；含新增 `commerce-cover-presign.test.mjs` 7/7 及 6 份既有回归测试适配） |
| `Saber` | TypeScript 类型检查 | `pnpm run type-check` | 已通过 | `FE-03` 与独立复核实测：`vue-tsc --noEmit && tsc --noEmit -p tsconfig.node.json` 0 errors |
| `Saber` | 样式与组件规范审计 | `pnpm run style-audit` | 已通过 | `FE-03` 与独立复核实测：`--fail-on-stale` 0 新增违例，无陈旧基线 |
| `Saber` | 国际化审计与生产构建 | `pnpm run i18n-audit && pnpm run test:i18n && pnpm run build` | 已通过 | `FE-03` 与独立复核实测：`i18n-audit`（6004 keys / 342 files）、`test:i18n`（8/8）、`vite build`（2490 modules）全绿 |

---

## 3. 手工与端到端验收用例（12 项）

| 用例编号 | 覆盖 AC | 测试场景 | 预期结果 | 状态 |
| --- | :---: | --- | --- | :---: |
| `TC-001` | `AC-009` | 验证东京边缘 MinIO 部署：`https://oss.staratlas.lyapi.cloud` HTTPS 证书、公网端口扫描、SSH 隧道访问 Console (`127.0.0.1:9001`) 与桶 CORS | 证书合法且独立子域不带主站 Cookie；`:9000`/`:9001` 不直接暴露公网；桶权限 `private` 且 CORS 仅放行 `https://staratlas.lyapi.cloud` | 待执行 |
| `TC-002` | `AC-006` | 在「对象存储（`/resource/oss`）」查看驱动下拉与配置并启用东京 MinIO（`https://oss.staratlas.lyapi.cloud`，`use_path_style = 1`） | 表单仅支持 `s3` / `minio`，无 `local`/`memory`/`base_dir` 入口；直接调用后端传入 `category="local"` 返回明确参数错误 | 待执行 |
| `TC-003` | `AC-006` | 在商品编辑工作台与抽屉分别上传主图与 SKU 封面（PNG/JPEG/WebP ≤ 2 MiB），并在上传中途点击取消、关闭抽屉或删除正在上传的 SKU 行 | 浏览器直接 `PUT` 到 `oss.staratlas.lyapi.cloud`（展示上传进度，不走网关）；取消/关闭/删 SKU 自动触发 `AbortDirectUpload` 清理对象，静默忽略取消不弹窗报错 | 待执行 |
| `TC-004` | `AC-003, AC-006` | 上传 > 2 MiB 图片、非图片扩展名文件，或头被篡改/长度截断的 WebP 文件并尝试保存 | 前端前置拦截超限/非法格式；篡改内容或截断 WebP 在 `Complete` 或 `ValidateCommerceCover` 阶段被拒绝，单通道提示错误（无双重弹窗） | 待执行 |
| `TC-005` | `AC-003, AC-005` | 上传主图与多 SKU 封面后点击“保存商品”（含模拟弱网 RTT 3~5 秒） | 保存正常成功不超时；后端仅发 `HEAD` + `Range: bytes=0-511`，全量无 Range `GET` 次数为 `0`；`blade_attach.purpose` 冻结为 `public_cover` | 待执行 |
| `TC-006` | `AC-007` | 访问商品列表、商品编辑、积分商城货架、购买确认框、我的订单与后台订单详情页 | `<img>` 直接请求 `https://oss.staratlas.lyapi.cloud/...` 预签名直链，无任何 `/blade-commerce/shop/cover` 或 Blob 代理请求，无跨域错误 | 待执行 |
| `TC-007` | `AC-007` | 模拟商品封面与顶栏用户头像预签名直链过期（或临时 403/404 触发 `<img>` `@error`） | 封面组件与顶栏头像组件均自动触发最多 1 次重签恢复；若真实停用/删除，二次失败后平滑降级为占位图标/品牌标识，不循环请求 | 待执行 |
| `TC-008` | `AC-004, AC-005` | 创建并绑定 `FILE` 类型（数字文件交付）商品（可上传 > 20 MiB 合法压缩包/PDF），完成下单支付后在「我的资产/订单详情」点击下载 | `RegisterCommerceAsset` 以 `StatObject(Size+ETag)` + 512B 魔数完成 `commerce_private` 冻结（零全量拉取）；买家点击下载获取 60 秒 MinIO `attachment` 预签名直链并浏览器直连下载 | 待执行 |
| `TC-009` | `AC-004` | 在「附件管理」搜索及调用 `GetAttachDetail` / `GetPresignedURL` 访问 `commerce_private` 记录，及停用普通封面附件（`status = 2`）后访问 | `commerce_private` 记录在列表不可见，详情/编辑/删除/通用预签名均返回 `48508` 拒绝；停用封面后 `GetPresignedURL` 返回 `48507` | 待执行 |
| `TC-010` | `AC-002` | 直接请求已下线旧代理端点：`/blade-resource/oss/endpoint/put-file`、`/blade-resource/attach/content`、`/blade-commerce/product/cover/upload`、`/blade-commerce/shop/cover` | 网关均返回 `404`（契约与 OpenAPI 中已不存在） | 待执行 |
| `TC-011` | `AC-007` | 加载封面与头像后执行退出登录或切换租户，并打开新租户页面 | 旧租户直链缓存立即清空，不发生跨租户/跨会话串图 | 待执行 |
| `TC-012` | `AC-010` | 在桌面端（1440px）与移动端（375px）、浅色/暗黑主题及中/英文切换下巡检 `/resource/oss`、`/resource/attach`、商品编辑与商城货架 | 布局与样式符合规范无溢出，双语词条完整无缺失 key | 待执行 |

---

## 4. 环境边界与后续复验指引

1. **真实 PostgreSQL 18 实库复验（待补跑）**：
   - 当前开发宿主机无本地 PostgreSQL 服务、Docker Desktop 未启动且 `BLADE_TEST_POSTGRES_DSN` 未设置，因此全部 33 个 `-tags=integration` 测试包仅完成编译零报错校验，并通过同源测试套件 `TestGateway_ResourcePresignAndAttachCRUD_MockS3`（SQLite + `osstest.MockS3Server`）完成全栈离线等价验证；
   - 启动 Docker Desktop 并配置 `BLADE_TEST_POSTGRES_DSN` 后，在 `go-blade` 根目录执行（按 `-run` 定向覆盖 `internal/server` 与 `test` 全部 PG 18 用例并避开依赖多容器集群环境变量的 `TestIntegration_*`）：
     ```powershell
     go test -tags=integration -count=1 -run "TestPostgreSQLDirectUploadAndAttachCRUD|TestPostgreSQLResource" ./services/resource/...
     go test -tags=integration -count=1 -run "TestGateway_ResourcePresign_PostgresIntegration" ./services/gateway/test/...
     go test -tags=integration -count=1 -run "TestPostgreSQL" ./services/commerce/...
     ```
2. **东京边缘 MinIO 生产部署与 12 项手工验收（待上线窗口执行）**：
   - `OPS-01` 已在 `go-blade/docs/production-release-and-dual-node-deployment-guide.md`（本地 `.git/info/exclude` 忽略，不含入库密钥）收口东京边缘 `pgsty/minio` 编排、`oss.staratlas.lyapi.cloud` DNS/Certbot/`edge-nginx` 流式反代、CORS/子账号初始化、备份脚本与公网正反验收步骤；实际生产部署完成后，按上表 `TC-001`–`TC-012` 逐项验收并回填状态。
