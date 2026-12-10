# 附件与预签名文件管理及基础增删改查详细设计文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 设计编号 | `DESIGN-REQ-2026-057` |
| 文档版本 | `0.1` |
| 关联需求 | [REQ-2026-057](../requirements/REQ-2026-057-resource-presign-and-attach-crud.md) |
| 数据库设计 | [DB-REQ-2026-057](../database/DB-REQ-2026-057-resource-presign-and-attach-crud.md) |
| 测试文档 | [TEST-REQ-2026-057](../test/TEST-REQ-2026-057-resource-presign-and-attach-crud.md) |
| 工程规格与工单 | [spec.md](../../../go-blade/.scratch/resource-presign-and-attach-crud/spec.md) · [plan.md](../../../go-blade/.scratch/resource-presign-and-attach-crud/plan.md) |
| 交互原型参考 | `resource-attach-ui-prototype.html`（已确认交互与 Saber 视觉基线） |
| 文档状态 | 已实施（已完成评估修复与双仓门禁验收） |
| 最后更新 | `2026-12-10` |

---

## 2. 总体架构与时序闭环

```text
Saber 前端                                   Gateway (:8888)                  Resource (:9004)              OSS (S3 / MinIO / Local)
  │                                               │                                │                              │
  ├─ 1. POST /oss/endpoint/direct-upload/init ───►│─── gRPC InitDirectUpload ─────►│                              │
  │                                               │                                ├─ 查激活 blade_oss            │
  │                                               │                                ├─ 若 s3/minio: 写 upload_session(pending)
  │◄─ { mode: "presigned_put", upload_url, ... } ─┼────────────────────────────────┤   & 签发带 content-length PUT URL
  │                                               │                                │                              │
  ├─ 2. 独立 XHR PUT (无平台鉴权头, 真实进度条) ─────────────────────────────────────────────────────────────────►│ (直传对象)
  │◄─ 200 OK ─────────────────────────────────────────────────────────────────────────────────────────────────────┤
  │                                               │                                │                              │
  ├─ 3. POST /oss/endpoint/direct-upload/complete►│─── gRPC CompleteDirectUpload ─►├─ StatObject 核验大小         │
  │                                               │                                ├─ Range 0-511 魔数嗅探        │
  │                                               │                                ├─ 短事务 FOR SHARE 锁 oss      │
  │                                               │                                ├─ FOR UPDATE CAS session->2   │
  │◄─ AttachInfo ─────────────────────────────────┼────────────────────────────────┤   + Create(blade_attach)     │
  │                                               │                                │                              │
  ├─ [若驱动为 local/memory] init 返回 mode="proxy" ──► 走现有 POST /put-file 代理上传并落库 ─────────────────────►│
  │                                               │                                │                              │
  ├─ 4. GET /oss/endpoint/presigned-url ─────────►│─── gRPC GetPresignedURL ──────►├─ 校验 status=1 & 非私有       │
  │◄─ { url, direct, storage_driver, expires } ───┼────────────────────────────────┤   签入 response-content-disposition
  │     ├─ direct=true  ──► 浏览器原生下载 (不进 JS Blob 内存)                                                   │
  │     └─ direct=false ──► /blade-resource/attach/content?key=...&download=1&expires=...&signature=...           │
```

---

## 3. 错误码分配（`pkg/xerr/resource.go`）

使用未占用的 `48501`–`48510` 区间（并在 `pkg/xerr/messages_en.go` 与 Saber `src/lang/locales/*/errors.ts` 补齐映射）：

| 常量名 | 错误码 | 触发场景与语义 |
| --- | :---: | --- |
| `ResourceUploadSessionNotFound` | `48501` | 上传会话不存在、已删除或不属于当前租户/用户 |
| `ResourceUploadSessionExpired` | `48502` | 上传会话已过期（`expires_at <= now`），禁止再确认落库 |
| `ResourceUploadSessionStateInvalid` | `48503` | 会话状态非法（如对已 `aborted`/`expired` 会话执行 `complete`，或对已 `completed` 执行 `abort`） |
| `ResourceUploadObjectMissing` | `48504` | `CompleteDirectUpload` 执行 `StatObject` 时远端对象尚未上传完成或不存在 |
| `ResourceUploadSizeMismatch` | `48505` | 远端对象实际字节数与申报 `declared_size` 不符或超出上限（触发补偿删除） |
| `ResourceUploadContentInvalid` | `48506` | 上传文件头魔数/扩展名未通过安全校验（触发补偿删除） |
| `ResourceAttachDisabled` | `48507` | 目标文件已停用（`status = 2`），禁止预览、下载或签发新的预签名链接 |
| `ResourceAttachPurposeImmutable` | `48508` | 试图通过普通附件管理接口读取或修改 `commerce_private` 等受保护用途记录 |
| `ResourceStorageChanged` | `48509` | 直传期间租户存储配置发生变更/停用或位置指纹漂移，需重新发起上传 |
| `ResourcePublicEndpointInvalid` | `48510` | OSS 配置的 `public_endpoint` 非合法 HTTP(S) 根地址或包含凭据/Query/Fragment |

---

## 4. `pkg/oss` 底座扩展设计

1. **配置字段扩展（`pkg/oss/oss.go`）**：
   - `Config` 新增 `PublicEndpoint string`、`UsePathStyle *bool`（缺省 `true`，兼容存量配置）、`DirectMaxFileSize int64`（默认 `100 * 1024 * 1024`，最大值 `500 * 1024 * 1024`）。
   - `Config.normalize()` 校验并规范化 `PublicEndpoint`（仅允许 `http` / `https`，禁止 `User` / `RawQuery` / `Fragment`；空则回落 `Endpoint`）。
2. **可选扩展接口（零破坏兼容既有 `Provider`）**：
   - `PresignPutOptions{ ContentLength int64; ContentType string }`
   - `PresignGetOptions{ ResponseContentDisposition string; ResponseContentType string }`
   - `DirectPresigner` 接口：`PresignedPutURLWithOptions(ctx, originalFilename, expires, opts)` 与 `PresignedGetURLWithOptions(ctx, objectKey, expires, opts)`。
   - `ObjectHeadReader` 接口：`ReadObjectHead(ctx, objectKey, maxBytes)`（S3 使用 `Range: bytes=0-511` 请求，Local 读取本地文件前 512 字节）。
3. **S3Provider 签名细节（`pkg/oss/s3.go`）**：
   - 预签名 URL 构建采用独立的 `presignEndpoint`（优先 `PublicEndpoint`，回退 `Endpoint`），SigV4 `host` 签名为 `presignEndpoint.Host`；
   - 路径风格：当 `UsePathStyle == true` 时生成 `{basePath}/{bucket}/{key}`；当 `UsePathStyle == false` 时将 `bucket` 拼接为子域名 `{scheme}://{bucket}.{host}{basePath}/{key}`；
   - `PresignedPutURLWithOptions` 若传入 `ContentLength > 0`，将 `content-length` 纳入 `X-Amz-SignedHeaders`（`content-length;host`）并参与 CanonicalHeaders 计算，强制对象存储拒绝不一致体积上传；
   - `PresignedGetURLWithOptions` 若传入 `ResponseContentDisposition`，将其作为 Query 参数 `response-content-disposition` 纳入 AWS SigV4 规范化 QueryString 签名（支持 RFC 5987 `attachment; filename*=UTF-8''...`）。
4. **LocalProvider 兼容签名（`pkg/oss/local.go`）**：
   - 扩展 `PresignedGetURLWithOptions` 支持可选 `disposition`（`attachment` 时附加 `download=1` 参与 HMAC 签名 payload：`GET\n{bucket}\n{key}\n{expires}\n{disposition}`；当 `disposition == ""` 时保持原 4 段 payload 完全向后兼容存量已签链接）。

---

## 5. `ResourceService` 契约与服务实现设计

### 5.1 新增与扩展 RPC（`api/proto/resource/v1/resource.proto`）

| RPC 方法 | HTTP 映射 | 鉴权与策略 | 关键字段与行为 |
| --- | --- | --- | --- |
| `InitDirectUpload` | `POST /blade-resource/oss/endpoint/direct-upload/init` | `AUTHENTICATED` / `JSON_STRICT` | 入参 `original_filename`, `size`, `content_type`, `remark`, `oss_code`；返回 `mode` (`presigned_put` \| `proxy`), `upload_id`, `object_key`, `upload_url`, `method`, `required_headers`, `expires`, `max_file_size`, `proxy_url` |
| `CompleteDirectUpload` | `POST /blade-resource/oss/endpoint/direct-upload/complete` | `AUTHENTICATED` / `JSON_STRICT` | 入参 `upload_id`；核验租户与 `create_user`，幂等返回 `AttachInfo` |
| `AbortDirectUpload` | `POST /blade-resource/oss/endpoint/direct-upload/abort` | `AUTHENTICATED` / `JSON_STRICT` | 入参 `upload_id`；`pending -> aborted` 并尽最大努力删除对象 |
| `GetPresignedURL`（扩展） | `GET /blade-resource/oss/endpoint/presigned-url` | `AUTHENTICATED` / `custom_handler` | 支持 `attach_id` 或 `object_key`、`disposition` (`attachment` \| `inline`)；拦截 `status != 1` 与 `commerce_private`；写入 `ResponseContentType` 并将非安全内联白名单（`image/png\|jpeg\|gif\|webp`、`application/pdf`）在 `inline` 时强制降级为 `attachment`；返回新增 `direct` 与 `storage_driver` |
| `GetUploadChannel` | `GET /blade-resource/oss/endpoint/upload-channel` | `AUTHENTICATED` / `QUERY` | 无需请求参数；返回脱敏上传通道摘要 `mode`、`storage_driver`、`oss_code`、`max_file_size`（不依赖 `oss:list` 且不泄露凭据/内网端点/桶名） |
| `PutFile`（扩展） | `POST /blade-resource/oss/endpoint/put-file` | `AUTHENTICATED` / `custom_handler` | 支持可选 `remark` 表单字段，校验并落盘 `blade_attach.remark` |
| `GetAttachDetail` | `GET /blade-resource/attach/detail` | `PERMISSION: attach:list` / `QUERY` | 入参 `id`；返回完整 `AttachInfo`（含 `remark`、`update_time`、存储配置信息；排除 `commerce_private`） |
| `GetAttachSummary` | `GET /blade-resource/attach/summary` | `PERMISSION: attach:list` / `QUERY` | 单 SQL 聚合返回租户附件概览计数 `all`、`enabled`、`disabled`、`unbound`（排除 `commerce_private`） |
| `UpdateAttach` | `POST /blade-resource/attach/update` | `PERMISSION: attach:edit` / `JSON_STRICT` | 入参 `id`, `original_name`, `remark`；校验安全文件名与允许扩展名，禁止跨类型更改扩展名，仅更新展示名与备注，不改 `name` |
| `UpdateAttachStatus` | `POST /blade-resource/attach/status` | `PERMISSION: attach:edit` / `JSON_STRICT` | 入参 `id`, `status`（`1` \| `2`）；切换启用/停用 |
| `ListAttaches`（扩展） | `GET /blade-resource/attach/list` | `PERMISSION: attach:list` / `QUERY` | 增补 `status`、`storage_state` 筛选与关键词匹配（支持 `original_name` / `remark`）；返回含 `remark` 与 `update_time` |
| `SaveOssConfig`（扩展） | `POST /blade-resource/oss/submit` | `PERMISSION: oss:add` / `JSON` | 新增 `public_endpoint`、`use_path_style`、`max_file_size` 校验与持久化 |

### 5.2 并发锁序与事务边界（严守 `go-blade/AGENTS.md`）

1. **`CompleteDirectUpload`**：
   - 事务外：按 `upload_id + tenant_id + create_user` 读取 `blade_attach_upload_session`；若 `status == 2` 且 `attach_id > 0`，直接查询并返回已有 `blade_attach`（幂等）；
   - 事务外：解析会话绑定的 `Provider`（必须与会话 `storage_config_id` / `storage_fingerprint` 一致，禁止跨配置漂移），执行 `StatObject` 核验存在性及 `info.Size == session.DeclaredSize`；再调用 `ReadObjectHead(512B)` 按文件头魔数推断安全 `Content-Type`（若魔数或实际大小校验不通过，触发 `DeleteObject` 补偿清理并返回业务错误码）；
   - 短事务内：先对 `blade_oss`（若 `storage_config_id > 0`）加 `clause.Locking{Strength: "SHARE"}` 核验指纹未变；再对 `blade_attach_upload_session` 加 `FOR UPDATE` 核验 `status == 1` 后插入 `blade_attach` 并原子更新会话 `status = 2, attach_id = ?, completed_at = ?`。若事务失败则事务外补偿删对象。
2. **过期会话清理器**：
   - `services/resource` 注册由 `lifecycle.Manager` 托管的周期清理器（默认每 5 分钟执行一次，单次批上限 50 条）：分批查询 `status = 1 AND is_deleted = 0 AND expires_at < NOW()` 的过期会话，事务外按原绑定 `Provider` 尝试 `DeleteObject`（404 视为已清理），再短事务 CAS 将 `status = 1` 更新为 `status = 4 (expired)`。

### 5.3 网关层改造（`services/gateway`）

1. `handleGetPresignedURL`：转发 `attach_id`、`disposition` 参数，响应结构体透传 `direct` 与 `storage_driver`。
2. `handleFileContent`：读取 Query `download`（`"1"` 或 `"true"`），与签名一并传给 `Resource.GetFile` 验签；当 `download=1` 时强制输出 `Content-Disposition: attachment; filename*=...`，覆盖图片/PDF 的默认内联逻辑。
3. `AttachInfoVO` / `OssConfigInfoVO`：补充 `remark`、`update_time` 与 `public_endpoint`、`use_path_style`、`max_file_size` 字段。

---

## 6. `Saber` 前端设计要点

### 6.1 `src/api/resource/file.ts` 双模上传与下载分流

1. **`uploadFile(file, options?: { remark?: string; ossCode?: string; resolvePreview?: boolean; onProgress?: (pct: number) => void; signal?: AbortSignal })`**：
   - Step 1：调用 `POST /blade-resource/oss/endpoint/direct-upload/init`；
   - 若返回 `mode === 'presigned_put'`：使用原生 `XMLHttpRequest` 直接向 `upload_url` 发送 `PUT` 请求（**严禁经过全局 Axios 实例**，不附带 `Blade-Auth`/`Blade-Tenant-Id`/`Accept-Language` 头，避免触发 S3 CORS 拦截与 10s 短超时），注入签名要求的 `Content-Length` 等安全头（浏览器自动带 `Content-Length`，仅透传签名白名单非禁改头），监听 `upload.onprogress` 回调进度、支持 `AbortSignal` 取消并自动调用 `abortDirectUpload`；完成后调用 `completeDirectUpload`；
   - 若返回 `mode === 'proxy'`：自动走现有 `POST /blade-resource/oss/endpoint/put-file` 并透传 `onUploadProgress`、`remark` 与 `signal`。
   - `toBladeFile(result, file, resolvePreview = true)`：`resolvePreview === false` 时跳过 `resolveResourceLink`（批量上传弹窗使用）；`resolvePreview === true` 时以 `try/catch` 降级返回 `previewLink: ''`，避免落库后误判上传失败。
2. **`getUploadChannel()` / `getPresignedDownload(params)` / `downloadPresignedFile(params, fallbackFilename)`**：
   - `getUploadChannel` 调用 `GET /blade-resource/oss/endpoint/upload-channel`（`AUTHENTICATED`），为无 `oss:list` 权限角色提供脱敏上传通道与大小上限；
   - `direct === true`（S3/MinIO）：直接触发浏览器原生下载（创建 `<a href={url} rel="noopener noreferrer">` 触发导航下载，不将几十上百 MB 文件拉入 JS `Blob` 内存）；
   - `direct === false`（Local）：保持受控 Blob/签名流下载，遵循既有会话代际校验。

### 6.2 组件拆分与规范约束

所有新子组件统一收敛在 `src/views/resource/components/`，严禁使用 `<el-dialog>` / `<el-drawer>` / `<el-descriptions>` / 裸 `<el-pagination>` / `ElMessageBox.confirm`：
- `attach-upload-dialog.vue`（`AppDialog` `md`）：接收 `:channel="uploadChannel"` 展示通道与上限（未就绪/失败时展示中性提示）；显式传入 `resolvePreview: false`；`busy` 互斥锁保护并发操作、`abortAllActive` 跳过 `completing` 阶段；批量结束与单项重试合并 emit `uploaded` 触发一次刷新。
- `attach-detail-drawer.vue`（`DetailDrawer` `md`）：文件预览摘要卡（同步剔除 SVG 与非安全 MIME）、两组 `DetailSection` + `FieldValue` + `CopyChip`（`mono` / `copyable`）、底部联动编辑/启停/临时链接/下载。
- `attach-edit-dialog.vue`（`FormDialog` `sm` + `useFormDirty`）：编辑展示文件名与备注，只读展示底层对象 Key，校验前导 `.`、控制/保留字符、必含扩展名且不可改扩展名（忽略大小写），并附 `InlineHint` 说明不改底层路径。
- `attach-share-link-dialog.vue`（`AppDialog` `sm`）：5 档有效期（5 分钟 / 15 分钟 / 1 小时 / 24 小时 / 7 天）与 `attachment`/`inline` 切换、通过 `new URL(url, window.location.origin)` 展示与复制完整绝对 URL、测试下载及 S3 链接到期前不可提前吊销的 `InlineHint`。
- `src/views/resource/attach.vue`：保持 `layout="workspace"`（已登记 `style-audit.config.mjs`），仅在 `canListOss` 为真时按需请求 `/blade-resource/oss/list`，改用 `getUploadChannel` 驱动页头 `#status`、指标卡与上传弹窗，改用单次 `getAttachSummary` 获取 4 项概览计数；移除 `'svg'` 并校验安全 MIME 后预览（保留 PDF `<iframe>` 无 `sandbox=`），结合 `MetricStrip`（4 卡）、`StatusTabs`（零值静默）、`SearchPanel`、方案 A `StatusTag`、`RowActions`（`max-inline="3"`）、`confirmAction` 启停确认与 `BatchResultDialog` 批量删除重试。
- `src/views/resource/oss.vue`：保持 `layout="content"`，为 `s3`/`minio` 增补 `public_endpoint`、`use_path_style`、`max_file_size`（MB 输入自动换算字节）及 CORS `InlineHint`，备注 `maxlength="255"` 对齐 `blade_oss.remark`。
- 词条同步维护 `src/lang/locales/zh-cn/{resource,errors}.ts` 与 `src/lang/locales/en/{resource,errors}.ts`。
