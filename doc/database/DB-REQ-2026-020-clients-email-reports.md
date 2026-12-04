# 客户端、邮箱登录与报表数据库设计

## 1. 文档信息

DB-REQ-2026-020，版本0.1，状态工程迁移已编写/目标环境未迁移，负责人Codex，评审人待指定，创建/更新2026-11-11。[需求](../requirements/REQ-2026-020-clients-email-reports.md)、[设计](../design/DESIGN-REQ-2026-020-clients-email-reports.md)、[测试](../test/TEST-REQ-2026-020-clients-email-reports.md)、[索引](../requirements-index.md)。本文按当前go-blade的MySQL、GORM、snowflake和前向SQL迁移约定填写，模板中的其他技术栈规则不适用。

## 2. 设计摘要与数据归属

Auth拥有协议目录、幂等操作、已验证邮箱和共享验证码/频控状态；Desk的独立report模块拥有目录、模板和设计会话；System保持用户及部门权威数据。全部业务记录有tenant_id，已有资料邮箱不回填为已验证身份。

## 3. 数据模型

```mermaid
erDiagram
  blade_auth_client ||--o{ blade_auth_client_operation : record_id
  blade_user ||--o| blade_auth_email_binding : user_id
  blade_user ||--o{ blade_auth_email_code : user_id
  blade_report ||--o{ blade_report_design_session : report_id
```

这些关联由服务事务与租户校验维护，不引入跨服务数据库外键或跨域直接查询报表数据。

## 4. 表结构设计

2026-11-28 补充 PostgreSQL 客户端策略迁移。go-blade `000009_oauth2_client_token_policy` 增加 `blade_auth_client.token_policy`，类型为非空 JSONB 对象，默认 `{}`。存量行沿用现行授权和继承规则。成功同步后与目录修订一起写入策略。失败时保留本地已确认策略及操作恢复记录，重试使用原操作键。应用回退时保留兼容列。

| 表/字段 | 类型与约束 | 用途 |
| --- | --- | --- |
| blade_auth_client.id/tenant_id/client_id | bigint主键/varchar(12)/varchar(100)唯一 | 不可变租户/目录/协议映射 |
| metadata/revision/state | text/bigint/varchar(20) | 无凭据元数据、CAS版本、pending/failed/ready/deleted |
| operation_key/operation_action/lease_until | varchar(80)/varchar(20)/bigint | 原操作和30秒数据库租约 |
| blade_auth_client_operation.id/tenant_id/operation_key | bigint主键；tenant/key联合唯一 | 幂等意图与操作历史 |
| record_id/request_hash/request_body/state/actor_id | bigint/varchar(64)/text/varchar(20)/bigint | 无secret恢复请求、摘要、执行状态及操作者 |
| blade_auth_email_binding.id/tenant_id/email/user_id/profile_revision | bigint主键/varchar(12)/varchar(254)/bigint/bigint | tenant/email、tenant/user分别唯一；绑定凭据与资料修订 |
| blade_auth_email_code.key/tenant_id/user_id/profile_revision | varchar(64)主键/varchar(12)/bigint/bigint | HMAC位置键及身份/用途修订绑定 |
| digest/nonce/expires_at/attempts | varchar(64)/varchar(64)/bigint/int | HMAC摘要、随机nonce、秒级过期、最多5次错误 |
| blade_auth_email_rate.key/tenant_id/count/expires_at | varchar(64)主键/varchar(12)/bigint/bigint | 共享固定窗口频控；键不含明文邮箱/IP |
| blade_report.id/tenant_id/creation_key | bigint主键；tenant/key联合唯一 | 稳定目录和新建幂等键 |
| name/content/revision/state | varchar(100)/text/bigint/varchar(24) | 标题、已提交限定模板、CAS版本与同步/删除状态 |
| operation_key/operation_owner/pending_name/pending_content/lease_until | varchar(80)/bigint/varchar(100)/text/bigint | 无凭据恢复内容、操作者与租约 |
| blade_report_design_session.digest/tenant_id/user_id/report_id/revision/token_id/expires_at | varchar(64)主键/varchar(12)/bigint/bigint/bigint/varchar(255)/bigint | 随机会话仅保存摘要，绑定Token JTI与目录版本 |
| blade_user.email_revision | 新增bigint NOT NULL DEFAULT 0 | 资料邮箱修改、用户删除和绑定身份变更递增，防止历史身份复活 |

辅助索引：客户端租户、验证码tenant/user、设计会话tenant/expiry。目录删除保留墓碑；完成报表删除后清空内容，不物理复用旧ID。客户端操作历史不保存明文secret或一次响应。邮箱验证码明文只在生成、内存投递与收件箱中存在，不落库或日志。

## 5. 数据访问与业务不变量

目录与操作键必须匹配认证租户。客户端租约取得条件包含旧revision/state/operation_key，防止另一操作完成后用旧版本覆盖。远端metadata映射必须再次一致。操作只允许原请求/原操作者重试。

邮箱成功消费用带nonce/摘要/有效期/次数条件的原子DELETE；错误次数写入事务并提交。绑定唯一冲突回滚原绑定，改绑/解绑递增用户修订且撤销未用码；异步发送失败只删除该nonce，不能误删重发的新码。资料更新CAS检查旧邮箱和修订。

报表保存意图先提交，远端成功后CAS推进；删除已在远端完成而本地失败时可重复清理。session查询同时校验tenant/user/JTI/expiry；保存再校验report/revision。数据聚合从System RPC获取，不让引擎访问业务库。

## 6. 迁移设计

000013创建客户端/邮箱5张表与资料邮箱修订；000014创建报表/设计会话2张表。两份脚本登记精确菜单和按钮，既有普通角色不自动扩权。历史邮箱不回填身份，历史Hydra注册和UReport模板不自动认领。

发布先备份、执行既有迁移器，再发服务与前端。迁移重复执行由版本表校验和跳过；SQLite工程迁移测试已执行，真实MySQL迁移、索引计划及多实例故障恢复待目标环境验收。不要通过重写历史脚本修正已应用迁移。

回滚优先关闭功能并保留身份修订、墓碑和远端映射；不回退资料邮箱为登录凭据。生产执行/备份恢复未授权，本轮没有操作目标数据库。

## 7. 数据归属与敏感数据

全表租户字段由查询与插件双重约束。客户端凭据以独立HMAC密钥派生，不保存明文；会话保存摘要；邮件HMAC密钥与SMTP/引擎凭据仅部署配置。模板限定字段，无个人用户明细、数据库凭据或自由SQL。投递队列不持久化，正常排空、崩溃丢失可重发。

## 8. 测试与验证

工程测试覆盖新增表/列、迁移幂等、唯一约束、租户过滤、CAS、失败恢复和验证码原子消费。真实MySQL并发、容量、查询计划、备份/恢复均待执行；不以SQLite代替目标数据库验收。详细用例与工程执行记录见关联设计和测试。

## 9. 风险、评审与变更

目标数据库、实际外部配置和容量未核验；工程版本0.1，未声明已迁移或已验收。2026-11-11初稿，采用当前仓库技术栈与新增000013/000014实际字段。
