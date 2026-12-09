# 统一系统设置中心、菜单重构与租户运行时配置升级数据库设计文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 模块/实体 | 租户结构化设置文档 (`blade_system_setting_doc`)、受管参数 (`blade_param`)、设置审计 (`blade_setting_audit`)、菜单目录 (`blade_menu`)、角色授权 (`blade_role_menu`)、顶栏配置 (`blade_top_menu_setting`) |
| 设计编号 | `DB-REQ-2026-055` |
| 文档版本 | `0.1` |
| 关联需求 | [REQ-2026-055](../requirements/REQ-2026-055-system-settings-center.md) |
| 关联详细设计 | [DESIGN-REQ-2026-055](../design/DESIGN-REQ-2026-055-system-settings-center.md) |
| 目标迁移 | `deploy/sql/postgresql/migrations/000033_system_settings_center.up.sql`（接续 `000032_browser_session_grace_window.up.sql`） |
| 文档状态 | 已实施（000033 PG 18 实库已验） |
| 负责人 | Antigravity |
| 更新日期 | `2026-12-09` |

---

## 2. 架构红线与兼容边界（`go-blade/AGENTS.md §3.5.5`）

本迁移脚本严格遵守以下硬性红线，并纳入 `scripts/internal/migrateverify` 静态与实库自动化门禁验证：

1. **0 外键**（不使用 `FOREIGN KEY` / `REFERENCES`）；
2. **0 业务 `CHECK` 约束**（`group_key` 枚举、数值范围与 JSON 结构约束全部收敛在应用层领域服务）；
3. **0 触发器 / 存储过程 / 自定义函数**；
4. **0 `GENERATED ALWAYS AS (...) STORED` 生成列**（租户唯一性使用 PostgreSQL 原生部分唯一索引 `WHERE is_deleted = 0`）；
5. **不修改存量历史迁移文件**（`000001`–`000032` 保持原样与校验和不变），**绝不触碰 `blade_commerce_*` 表结构**。

---

## 3. 新增表结构：`blade_system_setting_doc`

用于存储「通用设置 (`general`)」、「登录条款 (`legal`)」和「安全认证数值策略 (`auth_security`)」等租户级结构化配置文档，避免将多字段复合结构拆散强塞入扁平 `blade_param` 表。

### 3.1 DDL 设计（列序：`id -> 核心业务列 -> tenant_id -> 基础元数据`）

```sql
CREATE TABLE IF NOT EXISTS blade_system_setting_doc (
    id bigint PRIMARY KEY,
    group_key varchar(64) COLLATE "C" NOT NULL,
    payload_json jsonb NOT NULL,
    lock_version bigint NOT NULL DEFAULT 1,
    tenant_id varchar(12) COLLATE "C" NOT NULL,
    create_user bigint NOT NULL DEFAULT 0,
    create_dept bigint NOT NULL DEFAULT 0,
    create_time timestamp(3) without time zone NOT NULL,
    update_user bigint NOT NULL DEFAULT 0,
    update_time timestamp(3) without time zone NOT NULL,
    status smallint NOT NULL DEFAULT 1,
    is_deleted smallint NOT NULL DEFAULT 0
);

CREATE UNIQUE INDEX IF NOT EXISTS uk_system_setting_doc_tenant_group
    ON blade_system_setting_doc (tenant_id, group_key)
    WHERE is_deleted = 0;

COMMENT ON TABLE blade_system_setting_doc IS '租户结构化运行时设置文档（通用设置/登录条款/安全策略）';
```

### 3.2 关键字段说明

- `group_key`：租户设置组键（业务约定枚举：`general`、`legal`、`auth_security`），使用 `"C"` 排序规则保证精确匹配。
- `payload_json`：强类型 JSONB 载荷，读写均由服务端 Go 结构体校验，不接收未声明字段；敏感字段（密钥/凭据）严禁落入此表。
- `lock_version`：乐观并发控制版本号，新建显式记录固定从 `1` 起递增；权威数据源未存记录时返回默认值及 `version = 0`，首次显式保存需传 `expectedVersion = 0`。
- **变更审计**：每次 `blade_system_setting_doc` 有效提交在同一本地事务内写入 `blade_setting_audit`（记录 `setting_key = 'doc.' || group_key`、`storage_key = 'doc.' || group_key`、`param_id = doc.id`、前后版本号及脱敏变更摘要与 `trace_id`）。

---

## 4. 存量参数迁移：`account.registerUser` → `settings.auth.register.enabled`

`000033` 迁移执行幂等数据收口，避免 `/system/param` 与「功能开关 / 安全认证」出现两个互相打架的注册开关：

1. 对每个在 `blade_param` 中持有未删除且启用（`is_deleted = 0 AND status = 1`）的 `account.registerUser` 记录的租户（取每个租户 `id DESC` 最新一条）：
   - 若该租户在 `blade_param` 尚无有效 `settings.auth.register.enabled` 记录（按 `lower(trim(translate(param_key, E'\t\r\n', '   '))) COLLATE "C"` 判定），则以原值规范化（`'true'`/`'1'`/`'yes'`/`'enabled'` → `'true'`，其余 → `'false'`）插入 `param_key = 'settings.auth.register.enabled'`、`lock_version = 1`、`status = 1`、`is_deleted = 0` 的受管记录（主键采用安全非碰撞分段如 `GREATEST(1123598819738700000::bigint, COALESCE((SELECT MAX(id) FROM blade_param), 0)) + row_number()`）。
2. 将所有 `param_key = 'account.registerUser' AND is_deleted = 0` 的旧参数行标记逻辑删除（`is_deleted = 1, update_time = CURRENT_TIMESTAMP`），释放参数管理页面并保留审计可追溯。
3. **无历史记录的租户**：不插入兜底行，由 `auth.register.enabled` 契约定义 `DefaultBool: false` 安全兜底关闭。

---

## 5. 菜单重构与角色权限迁移明细（`blade_menu` / `blade_role_menu` / `blade_top_menu_setting`）

### 5.1 新增菜单与权限按钮节点（精确分配号段 `1123598815738681500`–`1512`）

已核验当前最大已占用菜单号段为 `1450–1455`（`000024`），`1500–1512` 完全空闲。

| ID | `parent_id` | `code` | `name` | `path` | `component` | `icon` | `sort` | `category` | `action` |
| --- | --- | --- | --- | --- | --- | --- | :---: | :---: | --- |
| `1123598815738681500` | `0` | `systemSettings` | 系统设置 | `/settings` | `Layout` | `el-icon-Setting` | `3` | `1` | `''` |
| `1123598815738681501` | `...500` | `settingsGeneral` | 通用设置 | `/settings/general` | `views/settings/general` | `el-icon-Brush` | `1` | `1` | `''` |
| `1123598815738681502` | `...501` | `settings_general_view` | 查看通用设置 | `''` | `''` | `''` | `1` | `2` | `system:settings:general:view` |
| `1123598815738681503` | `...501` | `settings_general_edit` | 修改通用设置 | `''` | `''` | `''` | `2` | `2` | `system:settings:general:edit` |
| `1123598815738681504` | `...500` | `settingsSecurity` | 安全认证 | `/settings/security` | `views/settings/security` | `el-icon-Lock` | `2` | `1` | `''` |
| `1123598815738681505` | `...504` | `settings_security_view` | 查看安全认证 | `''` | `''` | `''` | `1` | `2` | `system:settings:security:view` |
| `1123598815738681506` | `...504` | `settings_security_edit` | 修改安全认证 | `''` | `''` | `''` | `2` | `2` | `system:settings:security:edit` |
| `1123598815738681507` | `...500` | `settingsLegal` | 登录条款 | `/settings/legal` | `views/settings/legal` | `el-icon-DocumentChecked` | `3` | `1` | `''` |
| `1123598815738681508` | `...507` | `settings_legal_view` | 查看登录条款 | `''` | `''` | `''` | `1` | `2` | `system:settings:legal:view` |
| `1123598815738681509` | `...507` | `settings_legal_edit` | 修改登录条款 | `''` | `''` | `''` | `2` | `2` | `system:settings:legal:edit` |
| `1123598815738681510` | `...500` | `settingsFeatures` | 功能开关 | `/settings/features` | `views/settings/features` | `el-icon-SwitchButton` | `4` | `1` | `''` |
| `1123598815738681511` | `...510` | `auth_settings_view` | 查看认证开关 | `''` | `''` | `''` | `1` | `2` | `auth:settings:view` |
| `1123598815738681512` | `...510` | `auth_settings_edit` | 修改认证开关 | `''` | `''` | `''` | `2` | `2` | `auth:settings:edit` |

### 5.2 既有菜单节点迁移与清理规则（保留原路由路径与权限码）

| 既有节点 ID | 原位置 | 目标状态 | 保护规则 |
| --- | --- | --- | --- |
| `1123598815738681450` (`mailSettings`) | 父级 `...200` (系统管理) | `parent_id = ...500`, `sort = 5`, `name` 仅当为 `'邮件设置'` 时更新为 `'邮件服务'` | 保留 `/system/mail` 与 5 个邮件权限子节点 |
| `1123598815738675377` (`resource_oss`) | 父级 `...376` (资源管理) | `parent_id = ...500`, `sort = 6`；同步把 `...348`(`oss:list`)、`...333`(`oss:add`)、`...334`(`oss:delete`) 改挂至 `parent_id = ...377` | 保留 `/resource/oss` 与原权限码；「资源管理」(`...376`) 仍留「附件管理」(`...378`)，不删除 `...376` |
| `1123598815738675206` (`param`) | 父级 `...200` (系统管理) | `parent_id = ...500`, `sort = 7`, `name` 仅当为 `'参数管理'` 时更新为 `'高级参数'` | 保留 `/system/param` 及 `...347`/`...327`/`...328` 按钮 |
| `1123598815738681325` (`vpn:settings:view`)、`1123598815738681326` (`vpn:settings:edit`) | 父级 `...1324` (`vpnSettings`) | `parent_id = ...510` (`settingsFeatures`)，`sort = 3/4` | 保留原权限码不变，使角色在「功能开关」下独立勾选 VPN 开关权限 |
| `1123598815738681324` (`vpnSettings`) | 父级 `...1330` (`vpn`) | **条件逻辑下线** `is_deleted = 1` | 仅当 `...1324` 下已无其他 `is_deleted = 0` 自定义子节点时下线 |

### 5.3 角色授权与顶栏菜单幂等迁移

1. **超级管理员授予**：向 `1123598816738675201`（或所有持有 `administrator` 别名角色）幂等写入 `1500`–`1512` 全部节点。
2. **存量非超管角色平滑补齐**：
   - 任何持有以下任一有效权限或迁入子菜单的角色：`...1450`、`...377`、`...206`、`...1501`、`...1504`、`...1507`、`...1510`、`...1325`、`...1326`、或 `action` 为 `commerce:settings:*` / `commerce:payment:settings:*` / `commerce:promo:*`，自动幂等补齐 `1500`（「系统设置」目录）；
   - 其中持有 `vpn:settings:*`、`commerce:settings:*`、`commerce:payment:settings:*`、`commerce:promo:*`、`auth:settings:*` 任一权限的角色，额外幂等补齐 `1510`（「功能开关」）；
   - 当 `...1324` 已下线时，清理 `blade_role_menu` 中的 `menu_id = 1123598815738681324`。
   - 插入主键使用 `GREATEST(1123598817738850000::bigint, COALESCE((SELECT MAX(id) FROM blade_role_menu), 0)) + row_number() OVER (...)` + `WHERE NOT EXISTS (...)`。
3. **顶栏导航 `blade_top_menu_setting`**：
   - 对曾绑定旧父目录（`...200` / `...376` / `...1330`）或已绑定子菜单 `...1450` / `...377` / `...206` / `...1324` 的 `(tenant_id, top_menu_id)` 分组，幂等补绑 `1500` 及对应迁入节点，并在 `...1324` 已下线时删除 `menu_id = 1123598815738681324`（主键段 `GREATEST(1123598818738850000::bigint, COALESCE((SELECT MAX(id) FROM blade_top_menu_setting), 0)) + row_number() OVER (...)`）。

---

## 6. 迁移验证与回退策略

- **迁移验证**：在 `scripts/internal/migrateverify` 新增 `000033` 静态红线检查与 PostgreSQL 实库测试（空库初始化至 `000033` + 从 `000032` 增量升级 + 重复执行 `000033` 完全幂等）。
- **紧急回退**：遵循 `AGENTS.md §3.5.6`，回退二进制版本时**保留 `blade_system_setting_doc` 与 `blade_setting_audit` 表结构及数据不做 DROP**；如确需临时回退菜单路径，仅通过运维 DML 恢复节点关联，不篡改审计历史。
