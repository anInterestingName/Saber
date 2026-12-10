# 附件与预签名文件管理及基础增删改查数据库设计文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 模块/实体 | 对象存储配置 (`blade_oss`)、附件元数据 (`blade_attach`)、预签名上传会话 (`blade_attach_upload_session`)、菜单目录 (`blade_menu`)、角色授权 (`blade_role_menu`) |
| 设计编号 | `DB-REQ-2026-057` |
| 文档版本 | `0.1` |
| 关联需求 | [REQ-2026-057](../requirements/REQ-2026-057-resource-presign-and-attach-crud.md) |
| 关联详细设计 | [DESIGN-REQ-2026-057](../design/DESIGN-REQ-2026-057-resource-presign-and-attach-crud.md) |
| 目标迁移 | `deploy/sql/postgresql/migrations/000038_resource_presign_and_attach_crud.up.sql`（接续 `000037_be09_index_and_role_whitespace_fix.up.sql`） |
| 文档状态 | 已实施（已通过 000038 迁移红线与实库验收） |
| 负责人 | Antigravity |
| 更新日期 | `2026-12-10` |

---

## 2. 架构红线与兼容边界（`go-blade/AGENTS.md §3.5.5`）

本迁移脚本严格遵守以下硬性红线，并纳入 `scripts/internal/migrateverify` 静态与实库自动化门禁验证：

1. **0 外键**（不使用 `FOREIGN KEY` / `REFERENCES`）；
2. **0 业务 `CHECK` 约束**（上传会话状态、文件大小上下限、路径风格枚举全部收敛在应用层领域服务）；
3. **0 触发器 / 存储过程 / 自定义函数**；
4. **0 `GENERATED ALWAYS AS (...) STORED` 生成列**（租户内对象 Key 唯一性使用 PostgreSQL 原生部分唯一索引 `WHERE is_deleted = 0`）；
5. **不修改存量历史迁移文件**（`000001`–`000037` 保持原样与校验和不变），**绝不触碰 `blade_commerce_*` 表结构**。

---

## 3. 存量表结构增量扩展

### 3.1 `blade_oss` 增量列

```sql
ALTER TABLE blade_oss
    ADD COLUMN IF NOT EXISTS public_endpoint varchar(255) COLLATE "C" NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS use_path_style smallint NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS max_file_size bigint NOT NULL DEFAULT 0;
```

- `public_endpoint`：浏览器直传与预签名下载使用的外部/CDN/反代 HTTP(S) 地址；空字符串表示回退使用 `endpoint`。
- `use_path_style`：`1` 表示 Path-Style（`{endpoint}/{bucket}/{key}`，默认兼容 MinIO），`0` 表示 Virtual-Hosted-Style（`{scheme}://{bucket}.{host}/{key}`，兼容阿里云 OSS 等）。
- `max_file_size`：租户级直传单文件上限字节数；`0` 表示使用服务默认直传上限（默认 `100 MiB = 104857600`），可配范围 `[1 MiB, 500 MiB]`。
- **指纹稳定性**：`public_endpoint` 与 `max_file_size` **不纳入 `storageFingerprint`**，保证修改外网域名或调大直传上限后，存量附件仍可正常下载、预览与删除。

### 3.2 `blade_attach` 增量列与索引

```sql
ALTER TABLE blade_attach
    ADD COLUMN IF NOT EXISTS remark varchar(500) NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_attach_tenant_status_id
    ON blade_attach (tenant_id, status, id DESC)
    WHERE is_deleted = 0;
```

- `remark`：附件备注说明（支持列表检索、详情展示与编辑弹窗维护）。
- `idx_attach_tenant_status_id`：覆盖按状态（正常 `1` / 停用 `2`）分页查询与计数。
- `status` 沿用既有字段定义（`1 = 正常`，`2 = 停用`），停用后阻断预览、下载与新预签名签发。

---

## 4. 新增表结构：`blade_attach_upload_session`

用于托管 S3/MinIO 预签名直传的声明票据，保障幂等确认、租户/操作人隔离、配置漂移防护以及超期未确认孤立对象回收。

### 4.1 DDL 设计（列序：`id -> 核心业务列 -> tenant_id -> 基础元数据`）

```sql
CREATE TABLE IF NOT EXISTS blade_attach_upload_session (
    id bigint PRIMARY KEY,
    object_key varchar(255) COLLATE "C" NOT NULL,
    original_name varchar(255) NOT NULL,
    extension varchar(32) COLLATE "C" NOT NULL DEFAULT '',
    declared_size bigint NOT NULL DEFAULT 0,
    declared_content_type varchar(128) COLLATE "C" NOT NULL DEFAULT '',
    remark varchar(500) NOT NULL DEFAULT '',
    storage_config_id bigint NOT NULL DEFAULT 0,
    storage_fingerprint varchar(64) COLLATE "C" NOT NULL DEFAULT '',
    attach_id bigint NOT NULL DEFAULT 0,
    expires_at timestamp(3) without time zone NOT NULL,
    completed_at timestamp(3) without time zone,
    tenant_id varchar(12) COLLATE "C" NOT NULL DEFAULT '000000',
    create_user bigint NOT NULL DEFAULT 0,
    create_dept bigint NOT NULL DEFAULT 0,
    create_time timestamp(3) without time zone NOT NULL,
    update_user bigint NOT NULL DEFAULT 0,
    update_time timestamp(3) without time zone NOT NULL,
    status smallint NOT NULL DEFAULT 1,
    is_deleted smallint NOT NULL DEFAULT 0
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_attach_upload_session_key
    ON blade_attach_upload_session (tenant_id, object_key)
    WHERE is_deleted = 0;

CREATE INDEX IF NOT EXISTS idx_attach_upload_session_pending
    ON blade_attach_upload_session (status, expires_at)
    WHERE status = 1 AND is_deleted = 0;

COMMENT ON TABLE blade_attach_upload_session IS '附件预签名直传会话表';
```

### 4.2 状态机与字段说明

| `status` 值 | 含义 | 流转说明 |
| :---: | --- | --- |
| `1` | `pending` | `InitDirectUpload` 创建时的初始状态，绑定 `storage_config_id` 与 `storage_fingerprint` |
| `2` | `completed` | `CompleteDirectUpload` 通过大小与魔数核验并在同事务创建 `blade_attach` 后原子更新为 `2` 并回填 `attach_id` 与 `completed_at`；重复调用直接幂等返回对应 `AttachInfo` |
| `3` | `aborted` | 用户主动取消或直传失败调用 `AbortDirectUpload` 清理远端对象后更新为 `3` |
| `4` | `expired` | 超过 `expires_at` 未确认的 `pending` 会话，由后台清理器尝试删除残留对象后标记为 `4` |

---

## 5. 菜单与按钮权限迁移（`blade_menu` / `blade_role_menu`）

延续 `000033` 迁移之后空闲号段（`000033` 占用 `1123598815738681500`–`1512`），本次分配 `1123598815738681520`–`1521` 挂载于既有「附件管理」菜单节点 `1123598815738675378` 下：

| ID | `parent_id` | `code` | `name` | `sort` | `category` | `action` | 说明 |
| --- | --- | --- | --- | :---: | :---: | --- | --- |
| `1123598815738681520` | `1123598815738675378` | `resource_attach_add` | 附件上传 | `2` | `2` | `attach:add` | 控制 `/resource/attach` 页头上传入口 |
| `1123598815738681521` | `1123598815738675378` | `resource_attach_edit` | 附件编辑与启停 | `3` | `2` | `attach:edit` | 校验 `UpdateAttach` 与 `UpdateAttachStatus` |

- **既有按钮条件收口**：若 `1123598815738675332`（`gw_attach_delete` / `attach:delete`）仍挂在旧父节点 `1123598815738675200`，将其条件收敛至 `parent_id = 1123598815738675378`、`sort = 4`，与 `attach:list`、`attach:add`、`attach:edit` 同框展示在权限授权树中。
- **最小授权原则**：`blade_role_menu` 仅向既有默认管理员角色（`administrator` / `admin` 对应角色 ID，参考 `000033` 管理员角色匹配方式）幂等补授 `1520`、`1521`（号段 `GREATEST(1123598817738900000::bigint, COALESCE((SELECT MAX(id) FROM blade_role_menu), 0)) + row_number()`），**不向普通角色自动扩权**。

---

## 6. 回滚与兼容方案（`000038_resource_presign_and_attach_crud.down.sql`）

1. `DROP INDEX IF EXISTS idx_attach_upload_session_pending;`、`DROP INDEX IF EXISTS ux_attach_upload_session_key;`、`DROP TABLE IF EXISTS blade_attach_upload_session;`。
2. `DROP INDEX IF EXISTS idx_attach_tenant_status_id;`、`ALTER TABLE blade_attach DROP COLUMN IF EXISTS remark;`。
3. `ALTER TABLE blade_oss DROP COLUMN IF EXISTS max_file_size, DROP COLUMN IF EXISTS use_path_style, DROP COLUMN IF EXISTS public_endpoint;`。
4. 清理 `blade_role_menu` 与 `blade_menu` 中本次新增的 `1123598815738681520`、`1123598815738681521` 行。
5. **兼容发布顺序**：先执行 `000038` 迁移，再发布 `service-resource` 与 `service-gateway`，最后发布 `Saber` 前端；存量只读列全部提供安全默认值，回退代码不会触发历史附件损坏。
