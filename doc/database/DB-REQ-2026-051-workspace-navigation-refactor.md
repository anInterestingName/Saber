# 工作台导航架构与通知公告菜单迁移数据库设计文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 模块/实体 | 菜单目录 (`blade_menu`)、角色菜单关联 (`blade_role_menu`)、顶部菜单关联 (`blade_top_menu_setting`) |
| 设计编号 | `DB-REQ-2026-051` |
| 文档版本 | `0.1` |
| 关联需求 | [REQ-2026-051](../requirements/REQ-2026-051-workspace-navigation-refactor.md) |
| 关联详细设计 | [DESIGN-REQ-2026-051](../design/DESIGN-REQ-2026-051-workspace-navigation-refactor.md) |
| 目标版本/迭代 | `go-blade` PostgreSQL 迁移 `000031_navigation_notice_and_workbench.up.sql`（接续 `000030`） |
| 文档状态 | 已确认 |
| 设计负责人 | Antigravity |
| 评审人 | 后端 / 数据库 / 测试（待指定） |
| 最后更新日期 | `2026-12-07` |

---

## 2. 设计摘要与数据归属

### 2.1 设计摘要

- **设计目标**：通过前向增量 SQL 迁移将「通知公告」(`1123598815738675101`) 从原「工作台」目录(`1123598815738675100`) 迁入「系统管理」(`1123598815738675200`) 二级菜单，在无残留有效子菜单时安全逻辑下线 `100`，并完成角色授权树回流防护与顶栏菜单绑定幂等迁移。
- **变更范围**：
  - 仅在 `deploy/sql/postgresql/migrations/000031_navigation_notice_and_workbench.up.sql` 中对 `blade_menu`、`blade_role_menu`、`blade_top_menu_setting` 执行幂等数据迁移；
  - 保留 `1123598815738675101` 的既有主键 ID、`code = 'notice'`、`path = '/desk/notice'` 与 `component = 'views/desk/notice'`，不破坏历史路由与权限引用。
- **范围外**：
  - **绝不**修改存量迁移文件 `000001_base_schema.up.sql` 与 `000002_reference_seed.up.sql`；
  - **绝不**将前端内置固定的 `/wel/index` 写入 `blade_menu` 表；
  - **绝不**新增任何表结构列、外键、业务 `CHECK` 约束、触发器或衍生生成列，**绝不**触碰 `blade_commerce_*` 表结构。

### 2.2 数据归属

| 实体/表 | 归属 | 隔离键 | 上下文来源 | 说明 |
| --- | --- | --- | --- | --- |
| `blade_menu` | 全局菜单目录表 | 无 | 平台迁移/平台管理员 | 统一存储一级目录、二级菜单与按钮权限节点 |
| `blade_role_menu` | 角色菜单关系表 | 无（通过 `role_id` 关联租户角色 `blade_role`） | 角色授权服务 / 迁移脚本 | `id` 主键采用应用/迁移分段雪花编号避免冲突 |
| `blade_top_menu_setting` | 租户顶栏关联表 | `tenant_id` | 租户顶部菜单配置 / 迁移脚本 | 按 `(tenant_id, top_menu_id)` 维度的菜单绑定 |

### 2.3 变更清单

| 表名 | 作用 | 变更类型 | 租户级 | 说明 |
| --- | --- | --- | :---: | --- |
| `blade_menu` | 菜单与按钮目录 | 数据更新（迁移 `101`、`按条件下线 100`） | 否 | `101` 迁至 `parent_id = 1123598815738675200`、`sort = 12` |
| `blade_role_menu` | 角色授权关联 | 数据清理 + 幂等补齐 | 间接地租户级 | 清理纯读者角色 `100`/`101`/`313`；管理角色幂等补齐 `200`+`101` |
| `blade_top_menu_setting` | 顶栏分组关联 | 幂等改绑 + 按需清理 | 是 | 原绑定 `100` 的分组幂等补绑 `101`；仅在 `100` 下线后清理 `100` |

---

## 3. 架构红线与既有约束核验

严格遵循 `go-blade/AGENTS.md §3.5.5` 数据库硬性红线与 `VerifyPostgreSQLArchitectureRedlines` 门禁：

1. **0 外键**（`FOREIGN KEY` / `REFERENCES`）；
2. **0 业务 `CHECK` 约束**；
3. **0 触发器 / 存储过程 / 自定义函数**；
4. **0 `GENERATED ALWAYS AS (...) STORED` 生成列**；
5. **不修改 `000001` / `000002`**，不触碰 `blade_commerce_*`（保护 `postgres_manifest.json` 校验和）。

---

## 4. 菜单拓扑与数据映射设计

### 4.1 `blade_menu` 节点变更前后对照

| 节点 ID | 变更前状态 | 变更后目标状态 | 变更规则与依据 |
| --- | --- | --- | --- |
| `1123598815738675101`（`notice` / 通知公告） | `parent_id = 1123598815738675100`、`sort = 1`、`path = '/desk/notice'`、`component = 'views/desk/notice'` | `parent_id = 1123598815738675200`、`sort = 12`；保留 `code`、`name`、`path`、`component`、`icon` 不变 | 「系统管理」(`200`) 现有最大直属菜单 `sort` 为 `000024` 新增的 `mailSettings` (`sort = 11`)，故顺延为 `12` |
| `1123598815738675100`（`desk` / 工作台） | `parent_id = 0`、`path = '/desk'`、`status = 1`、`is_deleted = 0` | **条件逻辑下线**：`is_deleted = 1`（仅当不存在其他 `parent_id = 1123598815738675100 AND id <> 1123598815738675100 AND is_deleted = 0` 的子菜单或按钮时） | 保护自定义扩展环境：若某部署环境自行在 `/desk` 下挂载过其他有效页面则保留 `100` |
| `1123598815738675313`（`desk:notice:view`） | `parent_id = 1123598815738675101` | 保持隶属 `1123598815738675101` 不变 | 作为 `notice` 菜单下的查看按钮继续随 `101` 挂载 |
| `1123598815738675329`（`notice:add`）、`1123598815738675330`（`notice:delete`） | `parent_id = 1123598815738675101` | 保持隶属 `1123598815738675101` 不变 | 作为管理端发布/删除公告的网关与按钮权限节点 |

### 4.2 授权树回流防护与 `blade_role_menu` 迁移逻辑

在 `000002_reference_seed.up.sql` 中，普通用户角色 `1123598816738675202`（`user`）曾被授予 `(100, 101, 313)` 以便浏览公告。随着首页直读抽屉上线且 `ListNotices`/`GetNotice` 在网关与 `desk.proto` 中均已配置为 `access: AUTHENTICATED`，普通用户不再需要「系统管理 -> 通知公告」菜单节点。若不清理该历史授权，菜单迁移后普通用户将会误露出空的「通知公告」管理页入口或触发授权树回流。

具体清理与补齐规则如下（全部幂等可执行）：

1. **纯读者角色清理 (`100` / `101` / `313`)**：
   - 目标角色集合：在 `blade_role_menu` 中**既未持有**系统管理父菜单 `1123598815738675200`，**也未持有**公告写权限 `1123598815738675329`（`notice:add`）或 `1123598815738675330`（`notice:delete`）的角色；
   - 操作：从 `blade_role_menu` 删除上述角色关联的 `menu_id IN (1123598815738675100, 1123598815738675101, 1123598815738675313)`。
   - 若 `1123598815738675100` 本身已在步骤 1 被逻辑下线，则全局清理 `blade_role_menu` 中残留的 `menu_id = 1123598815738675100` 记录。
2. **管理角色幂等补齐 (`200` + `101`)**：
   - 目标角色集合：持有 `1123598815738675329`（`notice:add`）或 `1123598815738675330`（`notice:delete`）且对应角色记录未逻辑删除的角色；
   - 操作：分别检查并幂等 `INSERT` 缺失的 `1123598815738675200`（系统管理目录）与 `1123598815738675101`（通知公告二级菜单）至 `blade_role_menu`（使用 `NOT EXISTS` 防重及高段雪花偏移量防主键碰撞，例如 `1123598817738790000::bigint + row_number()`，确保与既有迁移 `000016`/`000028` 不冲突）。

### 4.3 `blade_top_menu_setting` 顶栏关联迁绑逻辑

1. **幂等补绑 `101`**：
   - 从 `blade_top_menu_setting` 查询所有曾绑定 `menu_id = 1123598815738675100` 的唯一 `(tenant_id, top_menu_id)` 组合；
   - 对其中尚未绑定 `1123598815738675101` 的记录，使用 `NOT EXISTS` 幂等插入 `(id, tenant_id, top_menu_id, 1123598815738675101)`（主键分段如 `1123598818738790000::bigint + row_number()`）。
2. **条件清理旧 `100` 绑定**：
   - 仅当 `blade_menu` 中 `id = 1123598815738675100` 已被标记为 `is_deleted = 1`（逻辑下线）时，删除 `blade_top_menu_setting` 中 `menu_id = 1123598815738675100` 的记录；若因存在自定义子菜单而保留 `100`，则同时保留原 `100` 顶栏绑定。

---

## 5. 迁移执行与回滚设计

### 5.1 迁移信息与步骤

| 项目 | 内容 |
| --- | --- |
| Migration File | `deploy/sql/postgresql/migrations/000031_navigation_notice_and_workbench.up.sql` |
| 前置迁移 | `000030_log_system_hardening.up.sql` |
| 影响表 | `blade_menu`、`blade_role_menu`、`blade_top_menu_setting` |
| 是否锁表 | 否（仅少量元数据行 `UPDATE` / `INSERT` / `DELETE`，毫秒级完成） |
| 幂等性 | 可重复安全执行（`WHERE` + `NOT EXISTS` 保护；主键插入基于 `COALESCE(MAX(id), ...)` 或不重叠号段+唯一性防重） |

执行顺序（单事务语义由 `pkg/migration` 保障）：
1. 更新 `blade_menu`：`1123598815738675101` 的 `parent_id = 1123598815738675200, sort = 12`；
2. 条件逻辑下线 `blade_menu`：`1123598815738675100`（当且仅当无 `is_deleted = 0` 子菜单或按钮时设置 `is_deleted = 1`）；
3. 清理纯读者角色在 `blade_role_menu` 中的 `100`/`101`/`313`，并在 `100` 已下线时清理全部 `100` 关联；
4. 为持有 `notice:add`/`notice:delete` 的管理角色幂等补齐 `blade_role_menu` 中的 `200` 与 `101`；
5. 为 `blade_top_menu_setting` 原绑定 `100` 的记录幂等补绑 `101`，并在 `100` 已下线后删除旧 `100` 绑定。

> 注：在批量向 `blade_role_menu` / `blade_top_menu_setting` 写入主键 `id` 时，需确保多次重复执行或与既有记录不发生主键冲突（可使用 `GREATEST(1123598817738790000::bigint, COALESCE((SELECT MAX(id) FROM blade_role_menu), 0)) + row_number() OVER (...)`）。

### 5.2 回滚与发布顺序

- **发布顺序**：先部署执行 `scripts/cmd/migrate` 完成 `000031` 迁移，再滚动发布 `services/system`、`services/desk` 与 `Saber` 前端静态包（由于新旧后端均保留 `/desk/notice` 路由与 `ListNotices`/`GetNotice` `AUTHENTICATED` 契约，升级窗口兼容平滑）。
- **回滚策略**：本工程采用前向迁移策略；若极端情况需回退菜单归属，可通过新增前向补偿迁移将 `101` 迁回 `100` 并恢复 `100` 的 `is_deleted = 0`，不回改已落盘历史迁移。

---

## 6. 测试与验证计划

1. **空库初始化与存量升级一致验证**：在真实 PostgreSQL 18 上分别执行「空库 `000001`~`000031` 全量迁移」与「从 `000030` 存量库增量升级至 `000031`」，核验菜单树、角色关联与顶栏配置结果一致。
2. **自定义子菜单边界验证**：在模拟存量库先向 `1123598815738675100` 下插入一条自定义活跃子菜单再执行 `000031`，验证 `100` 不被误下线且 `101` 正常迁入 `200`。
3. **纯读者 vs 管理角色授权树验证**：验证默认普通用户角色 `1123598816738675202` 已无 `100`/`101`/`313`；验证仅绑定了 `notice:add` 的角色自动获得 `200`+`101`。
4. **架构红线与 Commerce 隔离验证**：确认 `VerifyPostgreSQLArchitectureRedlines` 返回 0 违规，`blade_commerce_*` 与 `postgres_manifest.json` 零变化。

---

## 7. 变更记录

| 日期 | 版本 | 变更内容 | 原因 | 迁移影响 | 修改人 |
| --- | --- | --- | --- | --- | --- |
| `2026-12-07` | `0.1` | 初稿：冻结 `000031_navigation_notice_and_workbench.up.sql` 菜单迁移动作、授权树回流防护与顶栏迁绑方案 | `REQ-2026-051` 数据库设计定稿 | `deploy/sql/postgresql/migrations` | Antigravity |
