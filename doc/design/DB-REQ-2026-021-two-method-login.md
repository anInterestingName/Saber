# 邮箱联合认证数据库设计

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 设计编号 / 版本 | DB-REQ-2026-021 / 0.1 |
| 关联需求 / 设计 | [需求](../requirements/REQ-2026-021-two-method-login.md)、[详细设计](DESIGN-REQ-2026-021-two-method-login.md) |
| 状态 | 迁移已编写并经SQLite迁移测试，目标MySQL待验证 |
| 负责人 / 评审人 | Codex / 待指定 |
| 创建 / 更新 | 2026-11-16 / 2026-11-16 |

## 2. 设计摘要与数据归属

新增Auth私有邮箱认证事务与恢复审计两表；复用`blade_user`、`blade_auth_email_binding`、`blade_auth_email_code`与`blade_auth_email_rate`。均按当前请求租户隔离，用户和操作者ID使用已有雪花算法。模板中的其他技术栈示例不适用于本项目，本设计遵循go-blade现有GORM、MySQL和版本化SQL迁移。

## 3. 数据模型

```mermaid
erDiagram
  blade_user ||--o| blade_auth_email_binding : verified_identity
  blade_user ||--o{ blade_auth_email_flow : pending_authentication
  blade_user ||--o{ blade_auth_email_recovery : recovery_audit
```

关联由应用显式检查租户与用户，沿用现有无物理外键方式。绑定修订与用户`email_revision`相等才有效；恢复授权也必须匹配当前修订和有效期。

## 4. 表结构设计

### blade_auth_email_flow

| 字段 | SQL类型 | 约束 / 含义 |
| --- | --- | --- |
| key | varchar(64) | 主键，浏览器随机事务凭证的HMAC |
| slot | varchar(64) | 非空唯一，租户/用户/用途/挑战的派生摘要 |
| tenant_id | varchar(12) | 非空，租户索引 |
| user_id | bigint | 非空，用户索引，雪花ID |
| purpose | varchar(24) | 非空，login/enroll/bind_source/bind_target |
| email | varchar(254) | 非空，由服务端确定的规范化邮箱 |
| revision | bigint | 非空默认0，绑定用户资料修订 |
| password_digest | varchar(64) | 非空，用户密码哈希的HMAC |
| challenge | varchar(64) | 非空默认空，Hydra挑战摘要；本地认证为空 |
| digest | varchar(64) | 非空，事务绑定的OTP摘要 |
| expires_at | bigint | 非空，Unix秒数，索引 |
| attempts | int | 非空默认0，错误次数 |

唯一索引`uk_email_flow_slot`保证同用途、同挑战只保留最近一批；重发更新主键及摘要，旧失败回调仅能删除旧主键。HMAC输入包含租户，所有查询仍显式限定`tenant_id`。不创建业务雪花主键，因为该表主键直接承载认证事务位置摘要。

### blade_auth_email_recovery

| 字段 | SQL类型 | 约束 / 含义 |
| --- | --- | --- |
| id | bigint | 雪花主键 |
| tenant_id | varchar(12) | 非空，联合用户索引 |
| user_id | bigint | 非空，被恢复用户 |
| actor_id | bigint | 非空，管理员ID；0为部署负责人线下恢复 |
| revision | bigint | 非空，授权对应的用户修订 |
| reference | varchar(80) | 非空，人工核验工单号 |
| created_at | bigint | 非空，审计创建Unix秒数 |
| expires_at | bigint | 非空，十五分钟授权窗口 |

索引`idx_recovery_user(tenant_id,user_id)`支持当前修订授权查询。每次恢复新增一条记录，应用不覆盖旧审计。完成绑定递增用户修订，使旧授权不可再次使用。

## 5. 数据访问与业务不变量

事务读取使用行锁，失败次数持久化；条件删除受租户、事务、摘要、到期与次数约束。用户行锁与修订CAS使并发绑定、恢复或资料修改出现冲突时拒绝提交。邮箱唯一性继续由已有绑定表的租户邮箱及租户用户唯一约束保证。

绑定成功同时替换身份、递增修订并删除该用户未完成邮箱码与事务。恢复同时递增修订、撤销旧绑定和未完成认证、插入审计；任一写入失败则回滚。冻结和密码变化在最终消费时重读校验。

## 6. 迁移设计

迁移：[000015_password_email_auth.up.sql](../../../go-blade/deploy/sql/migrations/000015_password_email_auth.up.sql)。按现有Runner先完成000001—000014，再执行000015；新表不回填已有邮箱，历史迁移保持原校验和。迁移采用与既有迁移一致的独立CREATE INDEX写法，兼容本仓库SQLite测试。

已有数据库先备份绑定与用户修订，验证迁移记录和结构后发布代码。新安装也执行相同版本序列。回滚优先关闭受控策略或修复配置，保留两表及修订，避免删除恢复审计或复活历史身份。目标MySQL迁移和运维备份演练待执行。

## 7. 数据归属与敏感数据

所有业务查询限定租户；用户ID不会单独授权。密码、OTP、事务凭证只保存摘要；邮箱仍按既有绑定表方式保存规范化地址。核验工单号不能含证件或凭据，核验材料保存在原工单系统。过期事务可按租户清理，恢复审计保留周期由运维制定，授权过期不自动删除审计。

## 8. 测试与验证

自动迁移、增量迁移顺序与重复执行、绑定唯一、修订失效、事务单次消费、跨租户、错误次数、恢复授权到期与已使用失效由工程测试覆盖。SQLite单连接并发测试验证共享数据库条件消费语义；真实MySQL隔离级别、锁竞争、多副本与清理任务执行由目标环境验收，不将隔离测试等同生产验证。

正式用例见[测试文档](../test/TEST-REQ-2026-021-two-method-login.md)，工程证据见[执行记录](../../../go-blade/.scratch/two-method-login/execution.md)。

## 9. 风险、评审与变更

并发事务可能被数据库选为死锁回滚方，接口返回可重试失败，不能由客户端认为已经绑定。所有Auth副本需共享摘要密钥与同一策略。恢复审计保留策略、目标数据库迁移与切换演练待环境负责人确认。

| 日期 | 版本 | 内容 |
| --- | --- | --- |
| 2026-11-16 | 0.1 | 新增事务及恢复审计迁移与数据库不变量 |
