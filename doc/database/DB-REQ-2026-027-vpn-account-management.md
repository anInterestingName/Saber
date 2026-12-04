# VPN 账户操作数据库设计

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 编号、版本和状态 | DB-REQ-2026-027，0.1，开发中 |
| 数据库及日期 | MySQL 8，2026-11-20 |
| 关联 | [需求](../requirements/REQ-2026-027-vpn-account-management.md) · [详细设计](../design/DESIGN-REQ-2026-027-vpn-account-management.md) · [测试](../test/TEST-REQ-2026-027-vpn-account-management.md) |

## 2. 设计摘要与数据归属

`blade_vpn_account_operation` 是由 VPN 管理的租户操作记录。System 验证目标身份，Marzban 保存实际账户及控制面配置。

## 3. 数据模型

`account_id` 引用已绑定账户，创建阶段提前分配同一个雪花 ID。创建后只有核实远端归属，才在同一事务内写入绑定并结束操作。

## 4. 表结构设计

| 顺序 | 字段 | MySQL 类型及约束 |
| --- | --- | --- |
| 主键 | id | BIGINT，非空，应用雪花 ID |
| 输入 | request_id、action | VARCHAR(64)、VARCHAR(12)，ASCII BIN，非空；动作枚举 create/state/quota/expiry |
| 目标 | account_id、username | BIGINT、VARCHAR(32)，非空；用户名为 ASCII 大小写不敏感 |
| 远端核对 | remote_created_at、creation_marker、protocol | VARCHAR(35/64/12)，ASCII BIN，非空，默认空串 |
| 归属 | owner_user_id、owner_dept_id | BIGINT，非空；部门默认 0 |
| 目标值 | desired_enabled、quota_bytes、expires_at | TINYINT(1)、BIGINT、BIGINT，允许 NULL；配额和到期为非负值 |
| 核实 | reason、active_account_id | VARCHAR(32) ASCII BIN 非空默认空串；BIGINT 生成列，可为 NULL |
| 租户 | tenant_id | VARCHAR(12)，非空 |
| 基础字段 | create_user、create_dept、create_time、update_user、update_time、status、is_deleted | 用户和部门 BIGINT 非空默认 0，时间 DATETIME(3) 非空，状态 SMALLINT 非空默认 1，删除 SMALLINT 非空默认 0 |

表为 InnoDB、utf8mb4、`utf8mb4_0900_ai_ci`。唯一索引 `(tenant_id, create_user, request_id)` 永久保留。操作状态 1、2、3 且未删除时，`active_account_id` 等于账户 ID，唯一索引阻止另一项并发动作。状态 4、5 放开该账户的操作槽位。近期历史索引覆盖租户、操作者、删除标志和 ID。

## 5. 数据访问与业务不变量

状态从待处理 1 通过 CAS 进入已领取 2，再根据结果转入待核实 3、已配置 4 或已拒绝 5。领取后的回读最多改变本地状态或确认创建绑定。本人历史叠加租户、操作者、DataScope 和删除条件。

## 6. 迁移设计

使用 `000026_vpn_account_operations.up.sql` 升级已有 `000025` 的部署。全量 `01_schema.sql`、`02_seed_data.sql` 与增量均包含新表及五个精确动作。新表无历史数据回填。有活动种子管理角色的库授予种子动作，其余通过 System 角色授权分配。先迁移，再启用写入。回退时关闭写入入口并保留操作审计数据和迁移历史。

## 7. 数据归属与敏感数据

账号名和确认标记用于内部核实。SQL 观测隐藏参数和错误原文。订阅 URL、上游凭据、Xray 节点信息及完整配置不落盘。

## 8. 测试与验证

隔离 MySQL 8.0.43 核对 000025 升级、再执行、全量 DDL、菜单种子、并发幂等、账户未完成操作约束、绑定事务和跨租户条件。

## 9. 风险、评审与变更

未完成操作持续占用账户动作槽位，待人工回读取得证据。2026-11-20 新建 0.1。
