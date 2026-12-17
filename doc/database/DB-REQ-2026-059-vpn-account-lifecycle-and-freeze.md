# DB-REQ-2026-059：VPN 服务专属冻结、订阅吊销与受控删除数据库设计

- **关联需求**：[REQ-2026-059](../requirements/REQ-2026-059-vpn-account-lifecycle-and-freeze.md)
- **目标迁移文件**：
  - `deploy/sql/postgresql/migrations/000039_vpn_account_freeze_revoke_and_delete.up.sql`
  - `deploy/sql/postgresql/migrations/000039_vpn_account_freeze_revoke_and_delete.down.sql`

---

## 1. 设计约束与架构红线

1. 严格遵守 `go-blade` PostgreSQL 红线：**0 外键约束、0 业务 `CHECK` 约束、0 触发器、0 `GENERATED STORED` 生成列**。
2. 严禁修改历史迁移 `000001`–`000038`，严禁修改 `blade_user` 与 `blade_commerce_*` 表结构。
3. **保持 `blade_vpn_account.status = 1` 不变**：冻结状态通过独立列 `frozen` 承载，防止影响现有按 `status = 1` 过滤的账户查询主路径。

---

## 2. 表结构变更（`blade_vpn_account`）

### 2.1 新增字段

| 列名 | PostgreSQL 类型 | 约束与默认值 | 说明 |
| :--- | :--- | :--- | :--- |
| `frozen` | `SMALLINT` | `NOT NULL DEFAULT 0` | 服务冻结标记：`0` 正常、`1` 已冻结 |
| `freeze_reason` | `VARCHAR(255)` | `NOT NULL DEFAULT ''` | 管理员录入的冻结原因说明 |

### 2.2 新增索引

| 索引名 | 定义 | 用途 |
| :--- | :--- | :--- |
| `idx_vpn_account_frozen` | `CREATE INDEX IF NOT EXISTS idx_vpn_account_frozen ON blade_vpn_account (tenant_id, frozen, id DESC) WHERE is_deleted = 0;` | 支撑管理员按 `status = "frozen"` 高效筛选本地未删除冻结账户 |

### 2.3 账户操作记录

`blade_vpn_account_operation.prev_frozen` 为可空 `SMALLINT`，值 `NULL` 表示该操作没有预冻结快照。`prev_freeze_reason` 为 `VARCHAR(255) NOT NULL DEFAULT ''`。预冻结与快照同事务写入，便于其他进程接管后在面板明确拒绝时恢复原值。

强删与重置流量使用既有操作表记录在途状态，复用每账户至多一条活动操作的部分唯一索引。面板调用在事务外执行。响应无法核实时保留待确认记录，同类操作可重试。流量清零只更新预检选中的周期。

---

## 3. 菜单权限与角色授权变更（`blade_menu` / `blade_role_menu`）

1. **新增按钮权限（`blade_menu`）**：
   - `id`: `1123598815738681530`
   - `parent_id`: `1123598815738681302`（VPN 账户管理 `/vpn/accounts`）
   - `code`: `'vpn_account_delete'`
   - `name`: `'删除账户'`
   - `alias`: `''`
   - `path`: `''`
   - `component`: `''`
   - `icon`: `''`
   - `sort`: `8`
   - `category`: `2`（按钮权限）
   - `action`: `'vpn:account:delete'`
   - `status`: `1`、`is_deleted`: `0`
   - 冲突策略：`ON CONFLICT (id) DO NOTHING`
2. **默认管理员角色授权（`blade_role_menu`）**：
   - 采用与历史菜单迁移一致的幂等 `INSERT ... SELECT ... WHERE NOT EXISTS` 脚本，仅授予满足 `r.id = 1123598816738675201 OR lower(trim(r.role_alias)) IN ('administrator', 'admin')` 的角色；主键生成公式使用 `GREATEST(1123598817738900000::bigint, COALESCE((SELECT MAX(id) FROM blade_role_menu), 0)) + row_number() OVER (...)`。

---

## 4. 升级与回滚 SQL 草案

### 4.1 升级脚本（`000039_vpn_account_freeze_revoke_and_delete.up.sql`）

```sql
ALTER TABLE blade_vpn_account
    ADD COLUMN IF NOT EXISTS frozen SMALLINT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS freeze_reason VARCHAR(255) NOT NULL DEFAULT '';

COMMENT ON COLUMN blade_vpn_account.frozen IS 'VPN服务冻结状态(0正常 1已冻结)';
COMMENT ON COLUMN blade_vpn_account.freeze_reason IS 'VPN服务冻结原因';

CREATE INDEX IF NOT EXISTS idx_vpn_account_frozen
    ON blade_vpn_account (tenant_id, frozen, id DESC)
    WHERE is_deleted = 0;

ALTER TABLE blade_vpn_account_operation
    ADD COLUMN IF NOT EXISTS prev_frozen SMALLINT,
    ADD COLUMN IF NOT EXISTS prev_freeze_reason VARCHAR(255) NOT NULL DEFAULT '';

COMMENT ON COLUMN blade_vpn_account_operation.prev_frozen IS '预冻结前的本地冻结状态，NULL 表示未记录快照';
COMMENT ON COLUMN blade_vpn_account_operation.prev_freeze_reason IS '预冻结前的本地冻结原因';

INSERT INTO blade_menu (id, parent_id, code, name, alias, path, component, icon, sort, category, action, status, is_deleted) VALUES
    (1123598815738681530, 1123598815738681302, 'vpn_account_delete', '删除账户', '', '', '', '', 8, 2, 'vpn:account:delete', 1, 0)
ON CONFLICT (id) DO NOTHING;

INSERT INTO blade_role_menu (id, role_id, menu_id)
SELECT GREATEST(1123598817738900000::bigint, COALESCE((SELECT MAX(id) FROM blade_role_menu), 0))
       + row_number() OVER (ORDER BY admin_roles.role_id),
       admin_roles.role_id,
       1123598815738681530::bigint
FROM (
    SELECT r.id AS role_id
    FROM blade_role AS r
    WHERE r.is_deleted = 0
      AND (r.id = 1123598816738675201 OR lower(trim(r.role_alias)) IN ('administrator', 'admin'))
) AS admin_roles
WHERE NOT EXISTS (
    SELECT 1
    FROM blade_role_menu AS existing
    WHERE existing.role_id = admin_roles.role_id
      AND existing.menu_id = 1123598815738681530
);
```

### 4.2 回滚脚本（`000039_vpn_account_freeze_revoke_and_delete.down.sql`）

```sql
DELETE FROM blade_role_menu WHERE menu_id = 1123598815738681530;
DELETE FROM blade_menu WHERE id = 1123598815738681530;

DROP INDEX IF EXISTS idx_vpn_account_frozen;

ALTER TABLE blade_vpn_account_operation
    DROP COLUMN IF EXISTS prev_freeze_reason,
    DROP COLUMN IF EXISTS prev_frozen;

ALTER TABLE blade_vpn_account
    DROP COLUMN IF EXISTS freeze_reason,
    DROP COLUMN IF EXISTS frozen;
```

---

## 5. 架构红线自检表

| 检查项 | 结果 | 说明 |
| :--- | :--- | :--- |
| 外键约束 (`FOREIGN KEY` / `REFERENCES`) | 0 新增 | 关联一致性在事务内由应用层保证 |
| 业务 `CHECK` 约束 | 0 新增 | 值域与状态守卫由应用层保证 |
| 触发器 / 存储过程 | 0 新增 | 不含任何数据库侧触发器 |
| 生成列 (`GENERATED STORED`) | 0 新增 | 索引采用原生部分索引 `WHERE is_deleted = 0` |
| 唯一槽位释放能力 | 已确认 | `uk_vpn_account_owner` 条件为 `WHERE is_deleted = 0`，软删账户自动释放 |
