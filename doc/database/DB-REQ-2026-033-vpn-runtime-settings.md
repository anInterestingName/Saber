# 租户运行时受管配置数据库设计

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 模块/实体 | `blade_param` 扩展、`blade_setting_audit`、`blade_menu`（VPN 设置） |
| 设计编号 | DB-REQ-2026-033 |
| 关联需求 | [REQ-2026-033](../requirements/REQ-2026-033-vpn-runtime-settings.md) |
| 关联详细设计 | [DESIGN-REQ-2026-033](../design/DESIGN-REQ-2026-033-vpn-runtime-settings.md) |
| 目标版本/迭代 | 运行时受管配置首期（迁移 `000035`、`000036`） |
| 文档状态 | 已确认 |
| 设计负责人 | Codex |
| 最后更新日期 | 2026-11-23 |

## 2. 设计摘要与数据归属

### 2.1 设计摘要

- **变更范围**：复用 `blade_param` 承载保留前缀 `settings.` 的租户显式配置，通过 MySQL 8 生成列 `managed_key` 与唯一索引 `uk_param_tenant_managed_key` 约束同租户每受管键唯一；新增 `lock_version` 与审计表 `blade_setting_audit`；新增迁移 `000036` 登记 `/vpn/settings` 与 `vpn:settings:view`、`vpn:settings:edit` 种子权限。
- **范围外**：不修改业务 `blade_vpn_*` 表结构；传统系统参数在 `param_guard` 中显式隔离，不与受管设置互相写穿。

### 2.2 数据归属

| 实体/表 | 归属 | 隔离键 | 上下文来源 | 说明 |
| --- | --- | --- | --- | --- |
| `blade_param` | 租户级 | `tenant_id` | 经网关/RPC 验证的租户上下文 | 仅写入 `param_key = settings.<setting_key>` 显式覆盖行 |
| `blade_setting_audit` | 租户级 | `tenant_id` | 与变更在同一事务中写入 | 仅追加记录更新前后值、版本、操作人与 Trace ID |
| `blade_menu` / `blade_role_menu` | 全局菜单 / 种子授权 | `id` | 平台种子管理员角色 `1123598816738675201` | 新增 `/vpn/settings` 菜单及读写动作权限 |

## 3. 迁移与索引设计

1. **前置检查 SQL**：执行 [000035_managed_param_precheck.sql](../../../go-blade/deploy/sql/precheck/000035_managed_param_precheck.sql)，核查存量是否存在重复未删 `settings.*` 键、已软删 `settings.*` 行或非 `"true"`/`"false"` 异常值。
2. **结构迁移 `000035_managed_param_storage.up.sql`**（已同步至 `01_schema.sql`）：
   - `blade_param` 增加 `lock_version bigint NOT NULL DEFAULT 0`；
   - `blade_param` 增加存储生成列 `managed_key varchar(100) COLLATE utf8mb4_bin`（`STORED`，对 `is_deleted = 0` 且归一化去空白并转小写后命中 `settings.%` 的键生成值，其余为 `NULL`）与唯一索引 `uk_param_tenant_managed_key (tenant_id, managed_key)`；
   - 创建 `blade_setting_audit`（含 `setting_key`、`storage_key`、`param_id`、`before_source`、`before_value`、`after_source`、`after_value`、`before_version`、`after_version`、`operator_user_id`、`operator_dept_id`、`operator_account`、`trace_id`、`tenant_id`、`create_time` 及 `uk_setting_audit_tenant_key_ver`、`idx_setting_audit_tenant_time` 索引）。
3. **菜单权限迁移 `000036_vpn_settings_menu.up.sql`**（已同步至 `02_seed_data.sql`）：登记 `1123598815738681324`（`/vpn/settings`、`views/vpn/settings`）与 `1123598815738681325`/`1326`（`vpn:settings:view`/`edit`）。

完整表定义、前置检查步骤、滚动升级顺序与回退方案见 [go-blade 运行时配置数据库迁移说明](../../../go-blade/docs/database/runtime-settings.md)。

## 4. 数据访问不变量与回退说明

- `ListParams`、`SaveParam`、`DeleteParams` 拒绝且过滤所有 `settings.%`（含大小写变体），受管配置与普通系统参数严格物理逻辑双重隔离。
- 应用层提交 `ExpectedVersion` 结合数据库条件更新 (`lock_version = expected_version`) 保证无丢失覆盖；仅当显式布尔值发生实际变更或首次覆盖时递增版本并记录 `blade_setting_audit`。
- 回退代码版本时保留 `000035`/`000036` 结构及历史覆盖行；如需临时恢复全部租户发放，在停止写入后按既定审计流程显式置 `true` 递增版本，不直接手工删除审计记录。
