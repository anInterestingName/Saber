# 附件与预签名文件管理及基础增删改查需求文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 需求编号 | `REQ-2026-057` |
| 文档版本 | `0.1` |
| 所属模块 | `Resource`、`Gateway`、`OSS`、`Saber` |
| 当前状态 | 开发中（`BE-01`–`BE-06` 与 `FE-01`–`FE-06` 全量实现，双仓自动化门禁、`-race` 与 PG 18 实库集成已全绿；14 项手工用例待联调验收） |
| 关联设计 | [数据库设计](../database/DB-REQ-2026-057-resource-presign-and-attach-crud.md) · [详细设计](../design/DESIGN-REQ-2026-057-resource-presign-and-attach-crud.md) · [测试文档](../test/TEST-REQ-2026-057-resource-presign-and-attach-crud.md) |
| 工程工单 | [go-blade 工单总计划](../../../go-blade/.scratch/resource-presign-and-attach-crud/plan.md) |
| 负责人 | Antigravity |
| 更新日期 | `2026-12-10` |

---

## 2. 背景与目标

### 2.1 现有痛点

1. **上传未走预签名闭环**：虽然 `pkg/oss` 与网关已暴露 `GET /blade-resource/oss/endpoint/presigned-url?method=PUT`，但缺少上传前声明、直传后确认登记 `blade_attach`、本地驱动兼容回落、大小/内容安全校验及未确认孤立对象清理机制，实际业务全部走 `/blade-resource/oss/endpoint/put-file`（经过网关与 gRPC 20 MiB 内存代理）。
2. **文件记录管理缺失增改与状态控制**：当前 `/resource/attach` 仅支持分页查询、预览、下载、存量归属绑定与删除；不能在附件管理页直接上传文件，缺少单条详情查看、文件名/备注编辑，也无法通过 `status`（正常/停用）控制外部与用户访问。
3. **S3/MinIO 生产预签名下载体验与内外网拓扑未打通**：
   - `blade_oss` 缺少独立对外访问端点（`public_endpoint`）与路径风格（`use_path_style`）配置，内网 S3/MinIO 地址无法直接返回给浏览器直连；
   - `PresignedGetURL` 未签入 `response-content-disposition`，无法按当前展示文件名触发浏览器原生下载；
   - 前端下载均通过 Axios `responseType: 'blob'` 读入浏览器内存并受限于 `10s` 短超时；
   - 缺乏可设有效期的临时预签名下载链接生成与一键分享入口。

### 2.2 本期目标

1. **双模上传闭环（S3/MinIO 预签名直传 + Local 自动降级）**：
   - 当租户启用 `s3` / `minio` 驱动时，支持 `Init -> 直传对象存储 -> Complete` 三步预签名直传（签入 `content-length` 强校验与 512B 魔数嗅探），默认直传上限可扩展至 100 MiB（最高可配至 500 MiB），大幅降低网关与 `service-resource` 内存/带宽压力；
   - 当启用 `local` / `memory` 驱动时，初始化自动返回 `mode = "proxy"`，前端无缝降级走 `/put-file`（上限 20 MiB），确保零配置切换兼容。
2. **完整文件记录 CRUD 与生命周期治理**：
   - 补齐附件管理页直接多文件上传（含进度、取消触发 `Abort` 与失败重试）、单条文件详情抽屉、展示文件名与备注编辑、启用/停用控制（停用阻断预览、下载与签发新预签名链接）及原存储逐项删对象+软删元数据闭环。
   - 后台定时清理过期未确认 `pending` 上传会话及残留对象。
3. **预签名下载与临时链接分享增强**：
   - 支持 `public_endpoint` 与 `use_path_style`（Path-Style / Virtual-Hosted-Style）；
   - 支持 `disposition = attachment | inline` 签入 `response-content-disposition`（RFC 5987 UTF-8 编码 + ASCII 回退），S3/MinIO 直链触发浏览器原生下载（不经 Axios Blob 读入内存）；
   - 新增可设有效期的临时预签名下载链接生成器与安全提示。

---

## 3. 核心需求与边界约定

### 3.1 模块与导航拓扑

- 沿用现有 `services/resource`、`blade_attach`、`blade_oss` 体系与 `000033` 迁移后的导航拓扑：
  - 「资源管理」下保留「附件管理」（`/resource/attach`）；
  - 「系统设置」下保留「对象存储」（`/resource/oss`）。
- 不新建平行文件表或独立文件微服务，确保头像、公告、商品等业务引用 `blade_attach` 的现有契约完全兼容。

### 3.2 认证、权限与业务隔离边界

1. **通用上传/下载维持 `AUTHENTICATED`**：
   - `PutFile`、`InitDirectUpload`、`CompleteDirectUpload`、`AbortDirectUpload`、`GetPresignedURL` 保持登录态认证级（`AUTHENTICATED`），保证普通用户修改个人头像、编辑公告插图等业务场景不中断；
   - 后台附件管理页面的「上传文件」按钮按 `attach:add` 按钮权限控制显示。
2. **后台管理操作严格 RBAC 鉴权（`PERMISSION`）**：
   - 查询列表与详情：`attach:list`（`ListAttaches`、`GetAttachDetail`）；
   - 编辑元数据与启停：`attach:edit`（`UpdateAttach`、`UpdateAttachStatus`）；
   - 批量与单条删除：`attach:delete`（`DeleteAttaches`）；
   - 存量未绑定归属核对：`oss:add` + `attach:delete`（`BindAttachmentStorage`）。
   - `000038` 迁移新增 `attach:add`、`attach:edit` 按钮节点，仅向默认管理员角色幂等补授，**禁止向普通角色自动扩权**。
3. **商城私有资产强隔离红线**：
   - `purpose = 'commerce_private'` 的商城数字资料继续由 `SignCommerceAsset` 专有 60 秒本地签名通道服务；
   - `ListAttaches`、`GetAttachDetail`、`UpdateAttach`、`UpdateAttachStatus`、`DeleteAttaches` 与 `GetPresignedURL` 一律严格过滤或拒绝 `commerce_private` 记录。
4. **租户与所有者隔离**：
   - `CompleteDirectUpload` 与 `AbortDirectUpload` 除校验 `tenant_id` 外，必须核对 `create_user == 当前登录用户 ID`，严禁越权确认或中止他人上传会话。

### 3.3 兼容与安全不变量

1. **`storageFingerprint` 稳定性**：`blade_oss.public_endpoint` 与 `blade_oss.max_file_size` **绝不纳入 `storageFingerprint`**，确保调整对外访问域名或直传上限不会破坏存量附件的指纹校验；`use_path_style` 仅在非默认值（`0`）或按向后兼容方式参与/豁免，保证已有配置升级零故障。
2. **改名不改对象 Key**：`UpdateAttach` 仅修改 `original_name`（经安全文件名与白名单扩展名校验）与 `remark`，底层 `name`（多租户隔离对象 Key）永不修改，保证外部引用链接持续可用。
3. **S3 外发直链不可提前吊销**：在临时链接生成弹窗通过 `InlineHint` 明确告知用户「已签发的 S3/MinIO 预签名链接在到期前由对象存储直接放行，停用文件仅阻断后续新签发」。
4. **交互原型基线**：前端视觉风格与交互结构遵循本需求确认的 Saber 精炼中密度标准（参考原型 `resource-attach-ui-prototype.html`），并遵守 `Saber/AGENTS.md`（`PageContainer`、`MetricStrip`、`StatusTabs` 零值静默、`SearchPanel`、`ListPanel`、`StatusTag` 方案 A、`RowActions`、`DetailDrawer`、`FormDialog`、`AppDialog`、`InlineHint` 与 `zh-cn`/`en` 双语词条）。

---

## 4. 验收标准（Acceptance Criteria）

| 编号 | 验收标准描述 |
| --- | --- |
| `AC-001` | 迁移 `000038` 通过空库初始化、从 `000037` 增量升级及重复执行与回滚验证，满足 0 外键、0 业务 `CHECK`、0 触发器、0 `GENERATED STORED` 列，不修改 `000001`–`000037` 且不触碰 `blade_commerce_*`；`blade_menu` 新增 `attach:add` / `attach:edit` 仅授权默认管理员。 |
| `AC-002` | `pkg/oss` 支持 `PublicEndpoint`、`UsePathStyle`（Path-Style / Virtual-Hosted-Style）、`DirectMaxFileSize`、`PresignedPutURLWithOptions`（签入 `content-length;host`）、`PresignedGetURLWithOptions`（签入 `response-content-disposition`）、`ReadObjectHead`（512B Range 请求）及 `LocalProvider` `download=1` 兼容签名；服务端请求保持 SSRF 防护与内网 `Endpoint`。 |
| `AC-003` | S3/MinIO 启用时，`InitDirectUpload -> 前端无拦截器 XHR PUT -> CompleteDirectUpload` 全流程闭环：支持 100 MiB~500 MiB（可配）大文件直传、上传进度与取消触发 `AbortDirectUpload` 清理残留；`Complete` 核验 `StatObject` 大小匹配与 512B 魔数安全 `Content-Type`（不匹配即拒绝并补偿删对象）并支持多副本幂等重试。 |
| `AC-004` | Local/Memory 启用时，`InitDirectUpload` 返回 `mode = "proxy"`，前端 `uploadFile` 自动无缝降级走 `/blade-resource/oss/endpoint/put-file`（受 20 MiB 代理上限约束）；头像、公告等现有调用方无需修改调用方式即可享受双模上传。 |
| `AC-005` | 后台定时清理任务受 `lifecycle.Manager` 托管，按配置周期扫描过期未确认 `pending` 上传会话（`status = 1 AND expires_at < NOW()`），清理远端对象后将状态推进为 `expired`。 |
| `AC-006` | `GetPresignedURL` 支持按 `attach_id` 或 `object_key` 签发，支持 `disposition`（`attachment` / `inline`）与 `expires`（1–604800 秒），返回 `direct` 与 `storage_driver`；已停用（`status != 1`）、`unbound` 或 `commerce_private` 记录一律拒绝签发；Local 代理支持 `download=1` 强制 `Content-Disposition: attachment`。 |
| `AC-007` | 完整实现文件记录 CRUD：列表支持按文件名/备注、扩展名、存储归属及状态筛选；详情抽屉展示基础元数据与存储安全信息（含 Key/ID 一键复制）；支持编辑 `original_name`（安全文件名/扩展名校验，不改 `name`）与 `remark`；支持启停控制与删除（保留逐项结果与失败重试）。 |
| `AC-008` | 前端 `/resource/attach` 支持页头通道状态展示、`MetricStrip`、零值静默 `StatusTabs`、多文件上传弹窗（进度/取消/失败重试）、`DetailDrawer` 详情抽屉、元数据编辑弹窗、可设有效期（5 分钟~7 天）与 `attachment`/`inline` 的临时链接生成弹窗、`BatchResultDialog` 批量删除重试及 `confirmAction` 启停确认。 |
| `AC-009` | 前端下载分流正确：S3/MinIO 预签名链接（`direct: true`）直接触发浏览器原生下载（不经 Axios `Blob` 读入内存、不带平台鉴权头、不受 `10s` 短超时限制）；Local 站内签名链接维持安全预览/下载流程。 |
| `AC-010` | 前端 `/resource/oss` 支持维护 `public_endpoint`、`use_path_style` 与 `max_file_size`（MB），展示桶 CORS `InlineHint`；修改 `public_endpoint` 或 `max_file_size` 不影响已有附件的读取、预览与删除。 |
| `AC-011` | 严格保障安全与权限边界：`Complete`/`Abort` 校验租户与本人会话归属；`attach:list` / `attach:edit` / `attach:delete` 后端实时鉴权；`commerce_private` 资料全链路隔离；新增错误码 `48501`–`48510` 前后端双语（`zh-cn` / `en`）映射完整。 |
| `AC-012` | 双仓全部工程门禁通过：`go-blade`（`check-proto.ps1`、`check.ps1`、PG 迁移红线与集成测试）与 `Saber`（`vitest`、`type-check`、`style-audit`、`i18n-audit`、`test:i18n`、`build`）。 |
