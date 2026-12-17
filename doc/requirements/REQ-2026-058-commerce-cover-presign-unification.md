# 全链路 S3/MinIO 单轨化、商品封面/私有资料预签名改造与东京边缘存储部署需求文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 需求编号 | `REQ-2026-058` |
| 文档版本 | `0.2` |
| 所属模块 | `OSS`、`Resource`、`Commerce`、`Gateway`、`Saber`、`Deploy` |
| 当前状态 | 开发中（`BE-01`~`BE-05`、`FE-01`~`FE-03`、`OPS-01` 已实现且双仓工程自动化门禁通过，待真 PG 18 实库复验、东京边缘 MinIO 生产发布与 12 项手工验收） |
| 关联设计 | [详细设计](../design/DESIGN-REQ-2026-058-commerce-cover-presign-unification.md) · [测试文档](../test/TEST-REQ-2026-058-commerce-cover-presign-unification.md) |
| 工程工单 | [go-blade 工单总计划](../../../go-blade/.scratch/commerce-cover-presign-unification/plan.md) |
| 负责人 | Antigravity |
| 更新日期 | `2026-12-11` |

---

## 2. 背景与目标

### 2.1 现有痛点

1. **双机跨境拓扑下本地磁盘存储导致大文件高频超时**：
   - 当前线上（见 `go-blade/docs/production-release-and-dual-node-deployment-guide.md`）由东京边缘节点（`43.163.210.6`）承接公网流量，上海源站（`1.117.231.4`）运行全部微服务且 `service-resource` 默认使用 `local` 本地盘；
   - 任何文件上传与读取均须完整穿越 `浏览器 ↔ 东京 ↔ 跨境 mTLS ↔ 上海 ↔ Gateway ↔ 微服务`，大字节跨海传输极易超时并挤占上海 3.6 GiB 源站内存与连接池。
2. **商品主图与 SKU 封面未走预签名闭环**：
   - `uploadProductCover` 仍走 `POST /blade-commerce/product/cover/upload`（`浏览器(Axios 10s) -> Gateway -> commerce -> resource(5s硬超时)`），读图仍走 `GET /blade-commerce/shop/cover`（`commerce -> resource(5s)`）+ Axios `Blob` 缓存。
3. **保存商品校验封面全量拉整图 + 3s 短超时**：
   - 保存商品/SKU 前 `commerce` 调用 `ValidateCover` 硬编码 `3s` 超时，且 `resource` 的 `ValidateCommerceCover` 调用 `readCommerceCover` 全量 `GetObject` 将最多 2 MiB 图片拉回服务器内存复验。
4. **`local` 驱动造成全栈双轨包袱，且卡死 `FILE` 数字商品**：
   - 前后端为兼容 `local` / `memory` 长期并存“预签名直传 + `proxy` 降级”“直链 + `Blob` 受控流”“`PutFile`/`GetFile` 代理端点”及网关死代码 `OSSProvider`；
   - 商城 `FILE` 私有数字资料（`commerce_private`）在 `RegisterCommerceAsset` / `SignCommerceAsset` 中硬性锁定 `DriverLocal` 与磁盘 `BaseDir`，且全量拉取计算 SHA-256 导致跨海大文件不可用。
5. **前端错误提示与长期页面过期重签体验不统一**：
   - `uploadFile()` 未透传 `silentError`（易产生双重提示），商品编辑器缺乏上传进度与取消/关闭时 `AbortDirectUpload` 清理，且封面与头像在长驻页面超过预签名有效期后缺少自动重签恢复。

### 2.2 本期目标

1. **全链路 S3/MinIO 单轨化，彻底移除 `local`/`memory` 驱动与旧代理路径**：
   - 从 `pkg/oss`、`api/proto`、`Gateway`、`Resource`、`Commerce` 与 `Saber` 前端彻底移除 `LocalProvider`/`DriverLocal`/`DriverMemory`、`PutFile`（`/oss/endpoint/put-file`）、`GetFile`（`/attach/content`）、`UploadProductCover`（`/product/cover/upload`）、`GetShopCover`（`/shop/cover`）、`PutCommerceCover`、`GetCommerceCover`、网关死代码 `OSSProvider`/`Config.OSS`，以及前端 `proxy` 上传降级、`fetchControlledFileBlob` 与 `base_dir` UI；
   - 新增离线可控 `pkg/oss/osstest` Mock S3，确保全仓单元测试零外部依赖秒跑。
2. **商品封面统一预签名直传、512B 头探测校验与直链读取**：
   - 商品主图/SKU 封面统一走 `uploadFile()` 直传，保留 ≤ 2 MiB 与 PNG/JPEG/WebP 校验、`silentError: true`、上传进度与 `AbortController` 取消清理；
   - `ValidateCommerceCover` 改为 `StatObject` + `ReadObjectHead(512B)`（含 WebP 20B RIFF 总长核验，零全量 `GetObject`）+ 事务内 `FOR UPDATE` + `statCoverObject(5s)`，`ValidateCover` 超时放宽至 `10s`；
   - `useCommerceCoverUrl` 彻底去除 `Blob`/`ObjectURL`，纯走 `GetPresignedURL(inline)` 直链给 `<img>`，与 `product-cover-thumb.vue`、`user-actions.vue`（头像）共同支持 `@error` 最多自动重签 1 次。
3. **商城 `FILE` 私有资料（`commerce_private`）升级支持 S3/MinIO 60 秒预签名直链下载**：
   - 解除 `local` 磁盘绑定，改为 `StatObject(Size + ETag)` + `ReadObjectHead(512B)` 派生 64 位 SHA-256 确定性对象指纹冻结版本，突破 20 MiB 限制且零跨海全量读取；
   - `SignCommerceAsset` 签发 60 秒 S3/MinIO `attachment` 预签名直链，保留 `commerce_private` 列表/详情/通用预签名全线隔离（`48508`）。
4. **东京边缘节点部署自建 MinIO（`oss.staratlas.lyapi.cloud`）**：
   - 在东京机 `edge` Compose 增加受限内网 `minio` 容器（`mem_limit: 512m`、Console `:9001` 仅绑 `127.0.0.1`），通过 Cloudflare `A` 记录 + Certbot HTTPS 证书 + `edge-nginx` 流式反代承接全部浏览器直传直读大流量，0 额外云存储/流量费用。

---

## 3. 核心需求与边界约定

### 3.1 数据库、契约与兼容边界

- **零数据库迁移**：不修改或新增 `deploy/sql/postgresql/migrations/` 文件（复用 `000001`–`000038` 既有表结构；`blade_oss.base_dir` 列保留在库中仅应用层弃用，不破坏历史迁移）。
- **逻辑引用格式保持稳定**：尽管删除了 `/blade-resource/attach/content` 与 `/blade-commerce/shop/cover` HTTP 路由，但数据库表（`blade_user.avatar`、`blade_notice`、`blade_commerce_product`、`blade_commerce_sku`、`blade_commerce_order_item`）与 API 响应中的逻辑引用格式（`/blade-resource/attach/content?key=<object_key>` 与 `/blade-commerce/shop/cover?id=<attach_id>`）继续作为纯逻辑标识使用，前端统一解析并换取 S3/MinIO 预签名直链给 `<img>`，**严禁将一次性预签名 URL 写入数据库或订单快照**。
- **不迁移线上存量本地文件**：当前线上仅存在少数测试文件，切换上线时直接启用东京 MinIO 存储配置即可，不开发存量本地文件同步迁移工具。
- **同步裁剪 Protobuf 与契约生成物**：从 `resource.proto` 移除 `PutFile`、`GetFile`、`PutCommerceCover`、`GetCommerceCover`，从 `commerce.proto` 移除 `UploadProductCover`、`GetShopCover`（及对应无用消息），重新生成全部桩代码、`policies.json` 与 `openapi.yaml`。

### 3.2 认证、权限与业务隔离边界

1. **上传与读图权限边界**：
   - `InitDirectUpload`、`CompleteDirectUpload`、`AbortDirectUpload`、`GetUploadChannel`、`GetPresignedURL` 保持 `AUTHENTICATED` + 租户隔离（会话确认/中止额外校验 `create_user == 当前登录用户`）；
   - 商品保存提交受 `commerce:catalog:edit` RBAC 鉴权，并由 `ValidateCommerceCover` 校验非 `commerce_private`、光栅头魔数与 ≤ 2 MiB 体积后冻结为 `public_cover`。
2. **`commerce_private` 私有资料强隔离不变量**：
   - `purpose = 'commerce_private'` 继续在 `ListAttaches`、`GetAttachDetail`、`GetAttachSummary`、`UpdateAttach`、`UpdateAttachStatus`、`DeleteAttaches` 与 `GetPresignedURL` 中全线过滤或拒绝（返回 `48508`）；
   - 仅经订单权益校验后的 `SignCommerceAsset` 可签发 60 秒短期 S3/MinIO `attachment` 预签名下载链接（包含 `Expires = 60` 与买家归属核验）。
3. **存储配置准入与安全红线**：
   - 运行期及 `SaveOssConfig` 仅允许 `s3` 与 `minio` 驱动；删除 `local`/`memory` 选项；
   - 东京 MinIO Console（`:9001`）仅绑定 `127.0.0.1` 经 SSH 隧道访问，桶权限保持 `private`，CORS 仅放行 `https://staratlas.lyapi.cloud`；`service-resource` 通过 `https://oss.staratlas.lyapi.cloud` 连接时受公网 HTTPS 校验保护。

---

## 4. 验收标准（Acceptance Criteria）

| 编号 | 验收标准描述 |
| --- | --- |
| `AC-001` | `pkg/oss` 彻底移除 `LocalProvider`/`DriverLocal`/`DriverMemory` 及相关本地沙箱/HMAC 代码；`ObjectInfo` 新增 `ETag` 字段并由 `S3Provider.StatObject` 填充；新增 `pkg/oss/osstest` 离线 Mock S3（支持 `PUT`/`GET`/`Range 206`/`HEAD+ETag`/`DELETE`），`pkg/oss` 单测全绿。 |
| `AC-002` | 从 `resource.proto`、`commerce.proto`、Gateway 与微服务彻底移除 `PutFile`、`GetFile`（`/attach/content`）、`UploadProductCover`、`GetShopCover`、`PutCommerceCover`、`GetCommerceCover` 及网关死代码 `OSSProvider`/`Config.OSS`；`check-proto.ps1` 与三项契约门禁（`sync-rpc-policies -check`、`gen-gateway -check`、`gen-openapi -check`）无漂移通过。 |
| `AC-003` | `Resource` 启动期支持无默认本地存储并仅在显式配置非 S3/MinIO 驱动时 `Fail-Fast`；`SaveOssConfig`、`InitDirectUpload`、`GetUploadChannel`、`GetPresignedURL` 纯走 S3/MinIO 单轨；`ValidateCommerceCover` 改为事务外 `StatObject` + `ReadObjectHead(512B)`（含 WebP 20B RIFF 总长校验，零全量 `GetObject`）+ 事务内 `FOR UPDATE` + `statCoverObject(5s)` 防 TOCTOU。 |
| `AC-004` | `RegisterCommerceAsset` 解绑 `local` 磁盘，改用 `StatObject(Size + ETag)` + `ReadObjectHead(512B)` 并按 `SHA-256("s3-object-v1\x00" + storageFingerprint + "\x00" + objectKey + "\x00" + size + "\x00" + normalizedETag)` 冻结 `purpose = 'commerce_private'` 与 `content_sha256`；`SignCommerceAsset` 签发 60 秒 S3/MinIO `attachment` 预签名直链；`48508` 隔离不变量完整保留。 |
| `AC-005` | `Commerce` 移除 `UploadCover`/`GetCover`；`ValidateCover`、`RegisterCommerceAsset`、`SignCommerceAsset` RPC 超时放宽至 `10s`（遵守父 `ctx`）；商品/多 SKU 一站式保存与 `FILE` 商品绑定/买家下载全链路通过。 |
| `AC-006` | `Saber` 移除 `local`/`memory`/`base_dir` 配置 UI、`proxy` 上传降级分支与 `fetchControlledFileBlob` 受控流代码；`uploadFile` 透传 `silentError`；`uploadProductCover` 委托 `uploadFile({ resolvePreview: false, silentError: true })` 并保留 ≤ 2 MiB 与 PNG/JPEG/WebP 拦截；商品编辑器补齐进度百分比与 `AbortController` 取消清理（无双重报错）。 |
| `AC-007` | `useCommerceCoverUrl` 去除 Axios Blob/ObjectURL，纯走 `GetPresignedURL(inline)` 预签名直链 + 安全缓冲 TTL 缓存 + 并发 6 去重 + 登出/切租户清空；`product-cover-thumb.vue` 与 `user-actions.vue`（头像）均支持 `@error` 最多自动重签 1 次不死循环。 |
| `AC-008` | 开发/生产 Nacos 与 `etc` 配置模板清理 `Driver: local` 与网关死段 `OSS:`；真实 PG 18 + Mock S3 集成测试覆盖直传、封面 0 全量 GET 冻结、直链读图、`commerce_private` 冻结与 60s 下载、`48507`/`48508` 拦截。 |
| `AC-009` | `go-blade/docs/production-release-and-dual-node-deployment-guide.md` 补齐东京边缘 MinIO 容器（`512m` 限额、`:9001` 仅本机隧道）、`oss.staratlas.lyapi.cloud` DNS/Certbot/Nginx 流式反代、桶 CORS、定时备份及公网验收命令。 |
| `AC-010` | 双仓全套工程门禁通过：`go-blade`（`check-proto.ps1`、`check.ps1 -Target pkg,resource,commerce,gateway -Race`、`check.ps1`、`-tags=integration`）与 `Saber`（`test`、`test:session`、`type-check`、`style-audit`、`i18n-audit`、`test:i18n`、`build`）。 |

---

## 5. 实现与验证进度摘要（2026-12-11）

- **全量工单实施完成**：`BE-01`–`BE-05`、`FE-01`–`FE-03` 与 `OPS-01` 共 9 张工单均已完成编码/配置/部署手册更新并通过独立复核（详见 [go-blade 工单总计划](../../../go-blade/.scratch/commerce-cover-presign-unification/plan.md)）。
- **双仓工程自动化门禁已通过**（详见 [TEST-REQ-2026-058](../test/TEST-REQ-2026-058-commerce-cover-presign-unification.md)）：
  - `go-blade`：`check-proto.ps1`、全仓 `check.ps1`（`gofmt`、`scripts` 12 包、三项契约门禁、`check-logging` 474 文件、`check-arch` 558 文件、全 10 模块 `go vet` / `go test`）、核心四模块 `-race`（含 `TestGateway_ResourcePresignAndAttachCRUD_MockS3` 全栈 E2E）以及 33 个 `-tags=integration` 包编译校验全部通过；
  - `Saber`：`pnpm run test`（377/377）、`test:session`（71/71）、`type-check`（0 errors）、`style-audit`（0 新增违例）、`i18n-audit`（6004 keys / 342 files）、`test:i18n`（8/8）与 `build` 全部通过。
- **待完结的环境边界与人工验收项**：
  1. 宿主机无本地 PostgreSQL 服务、Docker Desktop 未启动且 `BLADE_TEST_POSTGRES_DSN` 未设置，真 PG 18 实库集成测试（`AC-008` / `AC-010` 中 `-tags=integration` 实库执行）已编译通过并以离线 SQLite + `osstest.MockS3Server` 闭环验证，待启动 Docker Desktop 后补跑实库复验；
  2. `OPS-01` 东京边缘 MinIO 部署方案已在 `go-blade/docs/production-release-and-dual-node-deployment-guide.md` 收口就绪，待实际生产发布窗口上线执行并完成 `TC-001`–`TC-012` 全部 12 项手工/端到端验收。
