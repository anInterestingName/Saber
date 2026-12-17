# 全链路 S3/MinIO 单轨化、商品封面/私有资料预签名改造与东京边缘存储部署详细设计文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 设计编号 | `DESIGN-REQ-2026-058` |
| 文档版本 | `0.2` |
| 关联需求 | [REQ-2026-058](../requirements/REQ-2026-058-commerce-cover-presign-unification.md) |
| 测试文档 | [TEST-REQ-2026-058](../test/TEST-REQ-2026-058-commerce-cover-presign-unification.md) |
| 工程规格与工单 | [spec.md](../../../go-blade/.scratch/commerce-cover-presign-unification/spec.md) · [plan.md](../../../go-blade/.scratch/commerce-cover-presign-unification/plan.md) |
| 文档状态 | 已实现（双仓工程自动化门禁通过，待真 PG 18 实库复验与生产发布验收） |
| 最后更新 | `2026-12-11` |

---

## 2. 目标架构与核心时序闭环

### 2.1 东京边缘 MinIO + 上海源站双机拓扑

```text
                        ┌──────────────────────────────────────────────────────┐
                        │               东京边缘节点 (43.163.210.6)             │
用户浏览器              │                                                      │
  ├─ 静态页 / API ─────►│ edge-nginx (staratlas.lyapi.cloud:443)               │
  │                     │   ├─ /            ──▶ saber:80                       │
  │                     │   └─ /api/blade-* ──▶ 跨境 mTLS (仅轻量 JSON/元数据) ─┼──► 上海源站 (1.117.231.4)
  │                     │                                                      │      ├─ gateway + 7 微服务
  └─ 图片/文件直传直读 ─►│ edge-nginx (oss.staratlas.lyapi.cloud:443)           │      ├─ PG 18 / Redis / Nacos / Hydra
     (0 跨境大流量!)    │   └─ /*           ──▶ minio:9000 (仅内网, 512M 限额)  │      └─ resource 跨海仅发 HEAD + 512B Range
                        │       Console :9001 仅绑 127.0.0.1 (SSH 隧道管理)     │         (<1KB 校验，0 整图拉取)
                        └──────────────────────────────────────────────────────┘
```

### 2.2 上传、封面 512B 校验冻结与直链读图时序

```text
Saber 前端                               Gateway (上海)          Commerce (上海)        Resource (上海)               东京 MinIO (oss.staratlas.lyapi.cloud)
  │                                           │                       │                      │                              │
  ├─ 1. uploadProductCover / uploadFile       │                       │                      │                              │
  │    ├─ POST /direct-upload/init ──────────►│── InitDirectUpload ─────────────────────────►├─ 写 upload_session(pending)  │
  │    │◄─ { mode: "presigned_put", url } ────┼──────────────────────────────────────────────┤  & 签发 Content-Length PUT   │
  │    ├─ 原生 XHR PUT (进度条, AbortSignal) ──────────────────────────────────────────────────────────────────────────────►│ (流式直传至东京落盘)
  │    ├─ POST /direct-upload/complete ──────►│── CompleteDirectUpload ─────────────────────►├─ StatObject + 512B Range   │
  │    │◄─ AttachInfo (id, purpose="general") ┼──────────────────────────────────────────────┤  & Create(blade_attach)      │
  │                                           │                       │                      │                              │
  ├─ 2. 保存商品 POST /product/onestop-submit►│── SaveProductOneStop ►├─ ValidateCover(10s) ►├─ 事务外 Stat + 512B Range   │
  │                                           │                       │                      ├─ WebP 20B RIFF 长度核验     │
  │                                           │                       │                      ├─ FOR UPDATE + Stat(5s)       │
  │◄─ 保存成功 (库内仅存 cover_attach_id) ────┼───────────────────────┤                      └─ CAS general -> public_cover│
  │                                           │                       │                                                     │
  ├─ 3. 封面/头像直链读取                      │                       │                                                     │
  │    ├─ GET /oss/endpoint/presigned-url ───►│── GetPresignedURL ──────────────────────────►├─ 本地纯算 SigV4 inline直链  │
  │    │◄─ { url: "https://oss.../...", direct: true, expires: 900 } ─┴──────────────────────┤  (0 跨境请求)               │
  │    └─ <img :src="url"> 浏览器直连东京 MinIO 加载（触发 @error 自动淘汰缓存并重签最多 1 次）─────────────────────────────►│
```

### 2.3 商城 `FILE` 私有数字资料（`commerce_private`）S3 闭环

```text
1. 运营绑定资料 (BindFile / SaveProductOneStop):
   Commerce::PrepareFile(10s) ─► Resource::RegisterCommerceAsset
     ├─ 事务外 StatObject (得 Size + ETag) + ReadObjectHead(512B) 校验非空与允许扩展名/MIME
     ├─ 事务外派生 64 位 SHA-256 确定性对象指纹:
     │    content_sha256 = sha256Hex("s3-object-v1\x00" + storage_fingerprint + "\x00" + object_key + "\x00" + size + "\x00" + normalizedETag)
     └─ 短事务 FOR UPDATE + StatObject(5s) 防 TOCTOU -> 冻结 purpose = 'commerce_private', resource_version, content_sha256

2. 买家下载 (POST /blade-commerce/me/downloads):
   Commerce::Download(10s) 校验本人订单权益与版本 ─► Resource::SignCommerceAsset(Expires=60)
     ├─ 校验 attach.Purpose == 'commerce_private' && Status == 1 && ContentSHA256 合法
     ├─ 解析 S3Provider 调用 PresignedGetURLWithOptions(60s, ResponseContentDisposition: attachment RFC5987, ResponseContentType)
     └─ 返回 60 秒 S3/MinIO 预签名直链 ─► 买家浏览器新标签直连东京 MinIO 下载（零网关带宽、无 20 MiB 上限）
```

---

## 3. 后端详细设计（`go-blade`）

### 3.1 `pkg/oss` 裁剪与 `ObjectInfo.ETag`（`BE-01`）

1. **移除 `local` / `memory` 驱动**：
   - 删除 `pkg/oss/local.go`、`pkg/oss/signature_test.go` 及全部针对 `LocalProvider` / `DriverLocal` / `DriverMemory` 的分支与测试；
   - `pkg/oss/oss.go`：删除 `DriverLocal`、`DriverMemory`、`ValidateLocalBaseDir`、`AllowedLocalRoot`、`RequireLocalRoot`、`BaseDir` 相关运行时逻辑；`Config.normalize()` 若 `Driver` 为空默认归入 `DriverS3`（或由 `NewProvider` 显式拒绝除 `s3`/`minio` 外的任何驱动）。
2. **`ObjectInfo.ETag` 支持**：
   - `ObjectInfo` 新增 `ETag string` 字段；
   - `pkg/oss/s3.go` 的 `StatObject` 解析 `resp.Header.Get("ETag")`（去除首尾双引号与空白）填入 `ObjectInfo.ETag`。
3. **新增离线测试包 `pkg/oss/osstest/mocks3.go`**：
   - 封装线程安全内存 S3 `httptest.Server`，完整实现 AWS S3 Path-Style / Virtual-Hosted-Style 路径识别、`PUT`（含 ETag 计算返回）、`GET`（支持 `200` 与 `Range: bytes=start-end` 返回 `206 Partial Content`）、`HEAD`（返回 `Content-Length`、`Content-Type`、`ETag`）与 `DELETE`，并暴露请求计数器（如 `GetCount()`、`RangeGetCount()`、`HeadCount()`）与测试钩子供各模块单测与集成测试复用。

### 3.2 Protobuf 契约裁剪与网关死代码清理（`BE-02`）

1. **Proto 删除清单**：
   - `api/proto/resource/v1/resource.proto`：删除 `PutFile`（`POST /blade-resource/oss/endpoint/put-file`）、`GetFile`（`GET /blade-resource/attach/content`）、`PutCommerceCover`、`GetCommerceCover` 4 个 RPC 及 `PutFileRequest`/`PutFileResponse`/`GetFileRequest`/`GetFileResponse`/`PutCommerceCoverRequest`/`GetCommerceCoverResponse`；`InitDirectUploadResponse` 中 `proxy_url` 标记保留注释或直接清理无用响应字段（按字段号安全删除前核对序列化无兼容需求，直接移除 `proxy_url` 同步重生成桩）；
   - `api/proto/commerce/v1/commerce.proto`：删除 `UploadProductCover`（`POST /blade-commerce/product/cover/upload`）、`GetShopCover`（`GET /blade-commerce/shop/cover`）2 个 RPC 及 `UploadProductCoverRequest`/`ProductCover`/`ShopCover` 消息。
2. **代码与契约重生成**：
   - 执行 `.\scripts\check-proto.ps1`、`go run ./scripts/sync-rpc-policies.go`、`go run ./scripts/gen-gateway.go`、`go run ./scripts/gen-openapi.go` 同步全部生成文件。
3. **Gateway 清理**：
   - 删除 `services/gateway/internal/handler/file_content.go`、`file_content_test.go`、`commerce_shop_ux.go` 中 `handleUploadProductCover`/`handleGetShopCover`/`parseCommerceCover`/`uploadCommerceCover`/`getCommerceCover`、`resource_handler.go` 中 `handlePutFile`；
   - 移除 `services/gateway/internal/config/config.go` 中未使用的 `OSS oss.Config`、`svc/servicecontext.go` 中 `OSSProvider` 及 `routes.go` 中对应已删除钩子；
   - `commerce_contract_test.go`、`commerce_handler_test.go`、`commerce_mock_test.go`、`resource_handler_test.go`、`resource_presign_e2e_test.go` 同步更新。

### 3.3 `services/resource` 单轨化与双场景升级（`BE-03`）

1. **启动期与存储配置纯 S3/MinIO 化**：
   - `services/resource/internal/svc/servicecontext.go`：`c.OSS.Driver` 为空且 `c.OSS.Endpoint == ""` 时，允许 `DefaultProvider = nil`（由租户在 `/resource/oss` 配置并启用 S3/MinIO）；若配置了 `c.OSS.Driver` 或 `c.OSS.Endpoint`，则必须能构造合法 `S3Provider`，否则启动 `Fail-Fast`；
   - `storage.go` / `storage_management.go`：`normalizeDriver` 与 `validateStorage` 仅接受 `s3` 与 `minio`，明确拒绝 `local` / `memory`（返回 `InvalidArgument`）；移除 `statLocalObject` 与全部本地磁盘操作；
   - 删除 `services/resource/internal/server/file_content.go` 及 `resourceserver.go` 中 `putFile` / `PutFile`；
   - `InitDirectUpload` 与 `GetUploadChannel`：不再返回 `mode = "proxy"`；若当前租户未启用任何 S3/MinIO 配置且无默认 `S3Provider`，明确返回 `FailedPrecondition` 提示管理员在「对象存储」配置并启用 S3/MinIO；
   - `GetPresignedURL`：移除 `method == "PUT"` 传统旧分支或保留纯 S3 `PresignedPutURL` 兼容，GET 路径仅保留 `DirectPresigner`（S3/MinIO）分支并返回 `direct = true`。
2. **`ValidateCommerceCover` 512B 头校验瘦身（`commerce_cover.go` & `commerce.go`）**：
   - 删除 `PutCommerceCover`、`GetCommerceCover` 与 `readCommerceCover`；
   - 新增 `coverHeaderContentType(filename string, head []byte, totalSize int64) (string, error)` 与 `validateCommerceCoverHead(ctx, db, a)`：
     - 事务外 `StatObject` 核验 `info.Size > 0 && info.Size <= v1.CommerceCoverMaxBytes && info.Size == a.AttachSize`；
     - 事务外 `ReadObjectHead(ctx, a.Name, 512)` 读取前 512 字节，`http.DetectContentType(head)` 匹配 `.png`/`.jpg`/`.jpeg`/`.webp`；
     - WebP 额外校验：`len(head) >= 20 && info.Size >= 20 && uint64(binary.LittleEndian.Uint32(head[4:8]))+8 == uint64(info.Size)`；
   - 事务内保持 `FOR UPDATE` 行锁、元数据防漂移、`statCoverObject`（超时调至 `5s`）及 CAS `purpose IN ('', 'general') -> public_cover`。
3. **商城 `FILE` 私有资料（`commerce_private`）S3 升级（`commerce.go`）**：
   - 删除 `localPrivate` / `localPrivateDB` / `localPrivateWithConfigDB` / `commerceKey` / `commerceSignature` / `verifyCommerceSignature`（`config.go` 中 `CommerceDownloadKey` 标记为废弃可选忽略）；
   - 新增 `s3ObjectDigest(storageFingerprint, objectKey string, size int64, etag string) string`：
     - 规范化 `etag`（去引号与空白，允许空串回退为空但若非空必纳入哈希）；
     - 计算 `sha256Hex("s3-object-v1\x00" + storageFingerprint + "\x00" + objectKey + "\x00" + strconv.FormatInt(size, 10) + "\x00" + normalizedETag)`，产出 64 位小写 hex 写入 `blade_attach.content_sha256`；
   - **`RegisterCommerceAsset`**：
     - 事务外通过 `attachmentProviderConfigDB` 获取 `S3Provider`（强制 `oss.DirectPresigner` + `oss.ObjectStatter` + `oss.ObjectHeadReader`）；
     - 事务外调用 `StatObject` 校验 `info.Size > 0 && info.Size == pre.AttachSize`，调用 `ReadObjectHead(512B)` 校验扩展名与文件魔数安全，计算 `s3ObjectDigest`；
     - 已为 `commerce_private` 时比对 `hash == pre.ContentSHA256 && pre.ResourceVersion != ""`；
     - 短事务 `FOR UPDATE` 复核元数据未漂移（含 `StatObject` 校验当前 `Size` 与 `ETag` 未变）并 CAS 将 `purpose` 更新为 `commerce_private`；
   - **`SignCommerceAsset`**：
     - 校验请求 `Expires == 60`、`BuyerId == currentUser`、`attach.Purpose == commercePrivate`、`attach.Status == 1`、`isValidSHA256Hex(attach.ContentSHA256)`；
     - 解析 `DirectPresigner` 并调用 `PresignedGetURLWithOptions(ctx, attach.Name, 60*time.Second, oss.PresignGetOptions{ResponseContentDisposition: formatAttachmentContentDisposition(attach.OriginalName), ResponseContentType: normalizePresignResponseContentType(attach.ContentType)})` 返回 60 秒 S3/MinIO 直链。

### 3.4 `services/commerce` 超时治理与旧代理清理（`BE-04`）

1. 移除 `services/commerce/internal/entitlement/cover.go`（`UploadCover`/`GetCover`）、`services/commerce/internal/server/shop_policy.go` 中 `UploadProductCover`/`GetShopCover` 方法；
2. `services/commerce/internal/entitlement/entitlement.go`：
   - 定义 `coverValidateTimeout = 10 * time.Second`、`assetRegisterTimeout = 10 * time.Second`、`assetSignTimeout = 10 * time.Second`；
   - 分别应用于 `ValidateCover`、`register`（`RegisterCommerceAsset`）与 `Download`（`SignCommerceAsset`），并遵守父 `ctx` 截止时间。

---

## 4. 前端详细设计（`Saber`）

### 4.1 API 层精简与统一直传（`FE-01`）

1. **`src/api/resource/file.ts`**：
   - 删除 `proxy` 相关类型与降级逻辑（`UploadStage` 仅保留 `'init' | 'uploading' | 'completing'`，`UploadChannelInfo.mode` / `DirectUploadInitResult.mode` 仅保留 `'presigned_put'`）；
   - 删除 `fetchControlledFileBlob` 与本地受控下载逻辑；`downloadPresignedFile` 直接调 `getPresignedDownload` 并触发 `triggerBrowserDownload`；
   - `UploadFileOptions` 新增 `silentError?: boolean`，向 `initDirectUpload` 与 `completeDirectUpload` 透传；
   - 保留 `resourceLink(key)` 与 `resourceKey(link)` 作为纯逻辑引用格式工具（兼容头像/公告既有存储格式），`resolveResourceLink` 透传 `silentError` 选项。
2. **`src/api/resource/management.ts`**：
   - 移除 `Attachment`/`OssConfig` 与表单提交中的 `base_dir`（若后端 DTO 保留则忽略不展示/不传递），`OssConfig.category` 收敛为 `'s3' | 'minio'`。
3. **`src/api/commerce/catalog.ts`**：
   - `uploadProductCover(file: File, options?: { onProgress?: (percent: number) => void; signal?: AbortSignal })` 保留 PNG/JPEG/WebP 与 ≤ 2 MiB 前置拦截，委托 `uploadFile(file, { resolvePreview: false, silentError: true, onProgress: options?.onProgress, signal: options?.signal })`，返回 `{ attach_id: uploaded.attachId, cover_url: '/blade-commerce/shop/cover?id=' + uploaded.attachId, original_name: uploaded.originalName, size: uploaded.size }`。
4. **编辑器与资源管理 UI 精简**：
   - `src/views/resource/oss.vue`、`attach.vue`、`attach-upload-dialog.vue`、`attach-share-link-dialog.vue`：移除 `local` / `memory` 选项、`base_dir` 字段与 `proxy` / `direct === false` 分支；
   - `product-editor-workbench.vue`、`product-editor-drawer.vue`：为主图与各 SKU（按 `local_key`）维护 `AbortController`，接入进度百分比展示与取消/关闭/删 SKU 自动 `Abort`，静默忽略 `AbortError`；
   - 清理无用的 `local` / `proxy` 词条并补齐必要进度词条（同步 `zh-cn` 与 `en`）。

### 4.2 封面与头像双端纯直链读取与单次重签（`FE-02`）

1. **`src/views/commerce/useCommerceCoverUrl.ts`**：
   - 删除 `Blob`、`ObjectURL`、`createObjectURL`、`revokeObjectURL` 与 `ALLOWED_COVER_MIME` 内存下载代码；
   - `CoverCacheEntry` 简化为 `{ url: string; expiresAt: number; refs: number }`；
   - 新增 `parseCommerceCoverAttachId(safeUrl)` 解析 `/blade-commerce/shop/cover?id=<attachId>`，调用 `getPresignedDownload({ attachId, disposition: 'inline' }, { silentError: true })` 获取 S3/MinIO 直链（`expires > 60 ? now + (expires - 60) * 1000 : now + Math.max(0, expires - 5) * 1000`）；
   - 保留 `MAX_CONCURRENT_COVER_FETCHES = 6`、`inFlightMap` 去重与登出/切租户缓存全清；
   - 导出 `invalidateAndRetry()` 淘汰当前源过期条目并触发重签。
2. **`src/views/commerce/components/product-cover-thumb.vue`**：
   - 接入 `invalidateAndRetry()`；触发 `@error` 时若当前为站内封面逻辑路径且尚未重试，自动淘汰缓存并重签最多 1 次；二次失败展示兜底占位图标。
3. **头像过期单次重签（`src/store/user.ts` & `src/page/index/user-actions.vue`）**：
   - 在 `userStore` 新增 `refreshAvatarLink()`（记录原始 `rawAvatar`，仅当 `isPrivateResource(rawAvatar)` 时重新调用 `resolveResourceLink(rawAvatar, { silentError: true })` 并更新 `userInfo.avatar`，遵守 `sessionGeneration` 与 `avatarSeq` 防并发覆盖）；
   - `user-actions.vue` 中 `<img @error>` 触发时若尚未在当前会话对当前 `rawAvatar` 重签过，先调用一次 `refreshAvatarLink()` 自动续签恢复；若续签后仍失败再置 `avatarLoadError = true` 降级回 `<brand-mark>`。

---

## 5. 东京边缘 MinIO 部署设计（`OPS-01`）

1. **Docker Compose（东京 `/opt/staratlas/edge/docker-compose.edge.yml`）**：
   - 新增 `minio` 服务（锁定不可变 `@sha256` 摘要的 `pgsty/minio` 与 `pgsty/mc` 工具镜像，加入 `edge-net`，**不对外映射 `:9000`**，Console `:9001` 仅绑 `127.0.0.1:9001:9001`，`mem_limit: 512m`，数据卷 `/opt/staratlas/edge/minio-data:/data`）；
   - `minio.env` 显式收紧 `MINIO_API_CORS_ALLOW_ORIGIN=https://staratlas.lyapi.cloud`，通过 `mc` 创建私有桶 `blade`、最小权限子账号 `staratlas-app`（`blade-rw` 策略）及桶级 CORS（仅放行 `https://staratlas.lyapi.cloud` 的 `GET`、`PUT`、`HEAD`，`ExposeHeaders: ETag`）。
2. **Cloudflare DNS & Certbot & `edge-nginx`**：
   - Cloudflare 新增 `A` 记录 `oss.staratlas.lyapi.cloud → 43.163.210.6`（灰云直连）；
   - 东京 Certbot 扩展证书（`--expand`）覆盖 `staratlas.lyapi.cloud` 与 `oss.staratlas.lyapi.cloud`；
   - `nginx-edge.conf` 新增 `server_name oss.staratlas.lyapi.cloud` 443 块反代至 `http://minio:9000`（`proxy_set_header Host $http_host; proxy_request_buffering off; proxy_buffering off; client_max_body_size 100m;`）。
3. **上海 Nacos 生产配置与运维手册**：
   - 已在 `deploy/nacos/{dev,compose,prod}/resource-api-*.yaml`、`services/resource/etc/resource.yaml` 及 `deploy/nacos/{dev,prod}/gateway-api-*.yaml` 清理旧 `OSS.Driver: local`、`BaseDir`、`CommerceDownloadKey` 与网关 `OSS:` 死段，改为指导在后台「对象存储（`/resource/oss`）」配置并启用 `minio`（`Endpoint: https://oss.staratlas.lyapi.cloud`、`PublicEndpoint` 留空、`UsePathStyle: 1`、`BucketName: blade`、`Region: us-east-1`）；
   - 已完成 `go-blade/docs/production-release-and-dual-node-deployment-guide.md` 更新（补全东京 MinIO 部署、SSH 隧道管理、无明文泄漏 `mc` 初始化、每日/每周备份与正反向公网验收命令），待生产发布窗口落地执行。
