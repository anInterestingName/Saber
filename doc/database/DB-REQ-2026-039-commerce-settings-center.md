# Commerce 统一商城设置中心数据库设计文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 模块/实体 | System 菜单权限树（`blade_menu`、`blade_role_menu`、`blade_top_menu_setting`） |
| 设计编号 | `DB-REQ-2026-039` |
| 关联需求 | [REQ-2026-039](../requirements/REQ-2026-039-commerce-settings-center.md) |
| 关联详细设计 | [DESIGN-REQ-2026-039](../design/DESIGN-REQ-2026-039-commerce-settings-center.md) |
| 关联测试文档 | [TEST-REQ-2026-039](../test/TEST-REQ-2026-039-commerce-settings-center.md) |
| 需求索引 | [需求索引](../requirements-index.md) |
| 目标版本/迭代 | `BE-01`（`000016_commerce_settings_merge.up.sql`） |
| 文档状态 | 已验证（PostgreSQL 18 集成测试通过；关联需求 `开发中`） |
| 设计负责人 | Antigravity |
| 最后更新日期 | 2026-12-02 |

## 2. 设计摘要与数据归属

### 2.1 设计摘要

- **设计目标**：在不改变 Commerce 任何业务表、API 契约与权限码的前提下，通过单向正向迁移 `000016_commerce_settings_merge.up.sql` 将原独立「支付设置」菜单（`1123598815738681408`）下的支付权限动作迁回唯一「商城设置」菜单（`1123598815738681327`），确保仅有支付配置权限的存量角色自动保有菜单入口可达性且不越权获得通用商城设置动作。
- **变更范围**：仅更新系统菜单与角色菜单关联种子数据；不新增、修改或删除任何业务表结构、列定义或业务数据。
- **范围外**：`blade_commerce_*` 全部业务表及已执行的 `000013`、`000014`、`000015` 迁移文件（保持原文件与校验和绝对不变）。

### 2.2 数据归属与变更清单

| 表名 | 归属 | 变更类型 | 说明 |
| --- | --- | --- | --- |
| `blade_menu` | 全局系统配置表 | 数据更新 | 将 `1401`/`1402` 的 `parent_id` 迁回 `1327`；逻辑下线 `1408`（`status = 0, is_deleted = 1`） |
| `blade_role_menu` | 角色菜单关系表 | 增量补齐 + 清理 | 为持有 `1401`/`1402`/`1408` 且尚无 `1327` 的角色补充 `1327` 入口；删除 `menu_id = 1408` 的关联 |
| `blade_top_menu_setting` | 顶部菜单配置表 | 清理 | 删除 `menu_id = 1408` 的残留配置 |

## 3. 已有数据变更设计

### 3.1 菜单与动作节点映射

| 节点 ID | 编码 / 动作 | 迁移前归属 / 状态 | 迁移后归属 / 状态 |
| --- | --- | --- | --- |
| `1123598815738681327` | `commerceSettings` (`/commerce/settings`) | 有效主菜单 | 保持唯一主菜单入口（`status = 1, is_deleted = 0`） |
| `1123598815738681328` | `commerce:settings:view` | `parent_id = 1327` | 不变（**严禁**随迁移自动授予仅支付角色） |
| `1123598815738681329` | `commerce:settings:edit` | `parent_id = 1327` | 不变（**严禁**随迁移自动授予仅支付角色） |
| `1123598815738681401` | `commerce:payment:settings:view` | `parent_id = 1408` | `parent_id = 1123598815738681327`（有效） |
| `1123598815738681402` | `commerce:payment:settings:edit` | `parent_id = 1408` | `parent_id = 1123598815738681327`（有效） |
| `1123598815738681408` | `commercePaymentSettings` (`/commerce/payment-settings`) | 独立菜单（`status = 1, is_deleted = 0`） | 逻辑下线（`status = 0, is_deleted = 1`），`blade_role_menu` 与 `blade_top_menu_setting` 零残留 |

### 3.2 迁移 SQL 步骤与幂等边界

迁移文件：`go-blade/deploy/sql/postgresql/migrations/000016_commerce_settings_merge.up.sql`

1. 更新 `blade_menu` 中 `1123598815738681401`、`1123598815738681402` 的 `parent_id` 为 `1123598815738681327`。
2. 基于子查询筛选 `blade_role_menu` 中持有 `menu_id IN (1401, 1402, 1408)` 且尚不持有 `1327` 的唯一 `role_id`，使用新基准雪花区间 `1123598817738750000::bigint + row_number() OVER (ORDER BY roles.role_id)` 插入 `(id, role_id, 1123598815738681327)`。
3. 删除 `blade_role_menu` 与 `blade_top_menu_setting` 中所有 `menu_id = 1123598815738681408` 的记录。
4. 将 `blade_menu` 中 `id = 1123598815738681408` 标记为 `status = 0, is_deleted = 1`。

### 3.3 回滚与恢复边界

- 本工程仅使用单向正向增量迁移（无 `.down.sql`）。
- 若发布后需回退，不得删除 `000016` 校验和历史，应通过迁移前备份恢复或编写 `000017` 正向修复迁移恢复旧菜单节点，并在操作前确保前后端路由兼容一致。

## 4. 测试与验证

真实 PostgreSQL 18 集成测试位于 `go-blade/services/commerce/internal/schema/payment_postgres_integration_test.go`：

- `TestPostgreSQLPaymentActionMenu`：验证全量迁移后 `commerce:payment:settings:view` 与 `commerce:payment:settings:edit` 挂载在 `/commerce/settings` 下、默认零未授权角色授出、`1408` 为 `status = 0, is_deleted = 1` 且 `blade_role_menu` / `blade_top_menu_setting` 零残留。
- `TestPostgreSQLSettingsMenuMerge`：验证空库全量初始化与 `000015 → 000016` 升级后结构完全一致；模拟 Role A（仅持有 `1408+1401+1402`）与 Role B（同时持有 `1327+1328+1408+1401`），确认 Role A 自动获得 `1327` 且绝无 `1328`/`1329`，Role B 不重复插入 `1327`，并验证重复执行幂等性。

## 5. 变更记录

| 日期 | 版本 | 变更内容 | 原因 | 迁移影响 | 修改人 |
| --- | --- | --- | --- | --- | --- |
| 2026-12-02 | 0.1 | 初稿，记录 `000016_commerce_settings_merge.up.sql` 迁移契约与 PG18 集成测试验证 | `BE-01` 菜单合并迁移归档 | 仅系统菜单与角色关系数据 | Antigravity |
