# VPN 套餐版本目录数据库设计

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 编号、版本、状态 | DB-REQ-2026-028，0.2，开发中 |
| 负责人及更新 | Codex，2026-11-20 |
| 关联 | [需求](../requirements/REQ-2026-028-vpn-plans.md) · [详细设计](../design/DESIGN-REQ-2026-028-vpn-plans.md) · [测试](../test/TEST-REQ-2026-028-vpn-plans.md) |

## 2. 表分类与关系

`blade_vpn_plan` 是租户业务表，`blade_vpn_plan_version` 是发布快照表。草稿在同一版本行维护，发布时填写发布时间并冻结权益。版本通过 `(tenant_id, plan_id)` 关联套餐，数据库限制删除仍有版本的套餐。

## 3. 字段设计

两张表使用 InnoDB、utf8mb4 和 `utf8mb4_0900_ai_ci`。编码和资源池键采用 `ascii_bin`。以下字段顺序与 DDL 一致。

| 套餐字段 | 类型 | NULL、默认值及用途 |
| --- | --- | --- |
| id | BIGINT | 非空，雪花主键 |
| code | VARCHAR(32) | 非空，租户内永久占用的小写编码 |
| published_version_id | BIGINT | 可空，最新发布版本 |
| draft_version_id | BIGINT | 可空，待发布草稿 |
| revision | BIGINT | 非空，默认 1，每次修改递增 |
| tenant_id | VARCHAR(12) | 非空，由授权上下文提供 |
| create_user、create_dept | BIGINT | 非空，默认 0，创建人和创建部门 |
| create_time | DATETIME(3) | 非空，创建时间 |
| update_user | BIGINT | 非空，默认 0，最近操作者 |
| update_time | DATETIME(3) | 非空，修改时间 |
| status | SMALLINT | 非空，默认 1。1 草稿，2 在售，3 已停售 |
| is_deleted | SMALLINT | 非空，默认 0。目录读写仅匹配有效行 |

| 版本字段 | 类型 | NULL、默认值及用途 |
| --- | --- | --- |
| id | BIGINT | 非空，雪花版本 ID |
| plan_id | BIGINT | 非空，所属套餐 ID |
| version_no | INT | 非空，从 1 递增 |
| name | VARCHAR(80) | 非空，版本名称 |
| duration_days | INT | 非空，1–3650 天 |
| quota_bytes | BIGINT | 非空，正整数字节数 |
| pool_key | VARCHAR(32) | 非空，首期为 `hk` |
| published_at | DATETIME(3) | 可空，NULL 表示草稿，API 以 UTC 返回发布时间 |
| tenant_id | VARCHAR(12) | 非空，与父套餐一致 |
| create_user、create_dept | BIGINT | 非空，默认 0，草稿创建人和部门 |
| create_time | DATETIME(3) | 非空，创建时间 |
| update_user | BIGINT | 非空，默认 0，编辑或发布人 |
| update_time | DATETIME(3) | 非空，编辑或发布时间 |

版本生命周期由发布时间定义，发布后无业务编辑和删除入口，随目录保留。活动目录的两个版本指针、草稿内容与状态在同一事务内更新。

## 4. 约束与索引

`(tenant_id, code)` 保证永久唯一，`(tenant_id, id)` 支持父键，`(tenant_id, is_deleted, id)` 支持目录分页。版本使用 `(tenant_id, plan_id, version_no)` 保证有序唯一并支持历史查询。写入前锁定所属套餐行并验证修订号。草稿更新要求 `published_at IS NULL`。

## 5. 初始化、升级与回退

新装使用 `01_schema.sql` 和 `02_seed_data.sql`。存量库在 `000026` 之后用迁移器应用 `000027`，新增两张空表及菜单、动作和平台种子角色绑定。无需历史回填。先迁移，再发布新服务与 Saber。执行中断时检查已有表、菜单和迁移记录，再通过迁移器重跑。回退应用版本或角色授权时保留目录数据和版本记录。

## 6. 验证与变更记录

PostgreSQL 迁移 `000041` 为现有表新增节点授权快照字段。

| 表字段 | 类型及约束 | 用途 |
| --- | --- | --- |
| `blade_vpn_plan_version.inbound_scope` | JSONB，可空，默认 NULL | 草稿与发布版本的面板 ID、协议及节点 ID 和标签快照。旧发布版本保留 NULL。 |
| `blade_vpn_subscription.inbound_tags` | JSONB，可空，默认 NULL | 受理时冻结的标签数组，配合既有面板、协议与版本列使用。旧任务保留 NULL。 |

新增快照复用现有租户、版本和任务索引，节点目录关联在应用事务内校验。升级保留历史行，目录刷新由运营操作触发。迁移执行失败后修正并重跑。应用回退前暂停新发放，并由支持节点快照的 VPN 版本处理完待确认节点任务。保留字段和迁移记录。

2026-12-18 · 0.2 · 增补 `000041` 快照列、存量兼容和发布顺序。

2026-11-20，隔离 MySQL 8.0.43 的 `TestIntegration_VPNPlanCatalog` 通过，覆盖建表、000026 → 000027 升级、重复迁移、索引约束、租户隔离和并行发布。0.1 于同日建档。
