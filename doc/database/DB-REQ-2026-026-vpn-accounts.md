# VPN 账户绑定数据库设计

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 编号、版本、状态 | DB-REQ-2026-026，0.1，开发中 |
| 数据库及日期 | MySQL 8，2026-11-20 |
| 关联 | [需求](../requirements/REQ-2026-026-vpn-accounts.md) · [详细设计](../design/DESIGN-REQ-2026-026-vpn-accounts.md) · [测试](../test/TEST-REQ-2026-026-vpn-accounts.md) |

## 2. 设计摘要与数据归属

VPN 拥有租户业务表 `blade_vpn_account`，System 提供角色权限和用户有效性，Marzban 提供账户快照和用量。

## 3. 数据模型

```mermaid
erDiagram
    BLADE_VPN_ACCOUNT {
        bigint id PK
        string panel_key UK
        string username UK
        string remote_created_at
        bigint owner_user_id
        bigint owner_dept_id
        string tenant_id
        bigint create_user
        bigint create_dept
        datetime create_time
        bigint update_user
        datetime update_time
        smallint status
        smallint is_deleted
    }
```

## 4. 表结构设计

| 字段 | MySQL 类型 | NULL | 默认值与规则 |
| --- | --- | --- | --- |
| id | BIGINT | 否 | 服务端雪花主键 |
| panel_key | VARCHAR(32) ASCII bin | 否 | 首期由应用分配 `hk` |
| username | VARCHAR(32) ASCII general_ci | 否 | 面板内忽略大小写永久占用 |
| remote_created_at | VARCHAR(35) ASCII bin | 否 | 规范化为 UTC 的远端创建时间 |
| owner_user_id | BIGINT | 否 | System 确认有效的关联用户 |
| owner_dept_id | BIGINT | 否 | 0，认领时的业务归属部门 |
| tenant_id | VARCHAR(12) | 否 | System 确认的目标租户 |
| create_user | BIGINT | 否 | 0，实际平台操作人 |
| create_dept | BIGINT | 否 | 0，平台操作人的创建时部门 |
| create_time | DATETIME(3) | 否 | 应用写入创建时间 |
| update_user | BIGINT | 否 | 0，本次操作人 |
| update_time | DATETIME(3) | 否 | 应用写入更新时间 |
| status | SMALLINT | 否 | 1，有效 |
| is_deleted | SMALLINT | 否 | 0，有效读取仅用 0 |

采用 InnoDB、utf8mb4、`utf8mb4_0900_ai_ci`。组合唯一键覆盖 `panel_key, username`，记录逻辑删除后仍保留业务键。分页索引覆盖租户、面板、删除与有效状态及 ID，两个附加索引覆盖租户内本人和部门范围。

## 5. 数据访问与业务不变量

一次 INSERT 保存归属与审计字段，由数据库唯一键保障并发创建只产生一条记录。读路径先通过租户、状态、删除标志和 DataScope，再分页或查找本地 ID。

## 6. 迁移设计

先执行 `000025_vpn_account.up.sql`，再启用账户入口。全量建库同步更新 `01_schema.sql` 和 `02_seed_data.sql`。新表无需历史回填，权限种子为平台管理角色增加一个菜单和两个操作动作。故障时关闭入口并保留表和迁移历史，核对 DDL、菜单与种子后使用正式迁移工具恢复。

## 7. 数据归属与敏感数据

绑定 SQL 使用敏感观测标记。远端订阅凭据、代理设置、用量明细和节点数据保留于面板。

## 8. 测试与验证

MySQL 8.0.43 验证新装、从 000024 升级、重复迁移、结构一致、菜单种子、并发唯一、大小写等价、审计字段、逻辑删除及租户过滤。

## 9. 风险、评审与变更

变更 `hk` 面板账号命名空间前需审核存量归属。2026-11-20 新建 0.1，目标环境待验收。
