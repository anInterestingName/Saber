# 登录注册身份唯一性数据库设计

## 1. 文档信息

DB-REQ-2026-023，0.1，2026-11-17，Codex，本机开发库已迁移并回读验证，完整目标验收待执行。
关联[需求](../requirements/REQ-2026-023-registration-experience.md)、[设计](DESIGN-REQ-2026-023-registration-experience.md)。

## 2. 设计摘要与数据归属

用户、邮箱绑定、验证码与频控为租户级实体，使用tenant_id隔离。新增000017迁移，复用EmailCode/EmailRate，不新增业务表；历史迁移校验和不变。

## 3. 数据模型

注册证明校验前不创建用户。注册码UserID=0，通过租户、register用途、规范账号、邮箱派生HMAC位置键；随机事务只保存摘要。成功后一个User对应一个有效EmailBinding，资料邮箱与登录身份继续独立。

## 4. 表结构设计

blade_user.email扩展为varchar(254)。新增存储生成列active_account（未删除时LOWER(TRIM(account))，否则NULL）、active_email（未删除且非空时LOWER(TRIM(email))，否则NULL）。唯一索引为(tenant_id,active_account)、(tenant_id,active_email)。生成列不映射到GORM写入模型。

EmailBinding既有(tenant_id,email)、(tenant_id,user_id)唯一索引保留。EmailCode复用key/nonce/digest/expires_at/attempts，保存HMAC摘要、5分钟有效期及错误次数，不保存密码或验证码原文。

## 5. 数据访问与业务不变量

失焦、发码前与提交的查询口径一致。注册事务锁定验证码行，正确码条件删除后创建用户与绑定；错误码递增次数后提交业务拒绝结果，不能因回滚丢失错误次数。最终并发冲突由数据库唯一索引兜底。

## 6. 迁移设计

先按tenant_id、LOWER(TRIM(account))和非空邮箱筛查is_deleted=0的重复，由数据负责人处理，脚本不自动删除或合并。000017以单条MySQL8 ALTER原子修改列、增加生成列和索引，有重复则整条DDL失败。

发布顺序：数据库→Auth/System/Gateway→Saber。旧客户端不能继续无证明注册。回退先关闭自助注册，保留安全约束；如需回退DDL，由运维移除两个新索引/生成列，保留254邮箱长度避免截断。历史邮箱不回填为已验证。

## 7. 数据归属与敏感数据

租户上下文由入口确定，邮件事务绑定同一租户。随机凭证、验证码只进入响应、邮件和组件内存，不进入日志或浏览器持久存储。公开接口不返回用户资料。

## 8. 测试与验证

SQLite验证业务事务和等价表达式唯一索引，其测试不作为MySQL原始DDL证据。用户授权后已在本机MySQL 8.4.11的dev-go/blade_go执行原始000017并验证生成列、索引、邮箱长度及重跑幂等；用户数据摘要前后一致。真实并发、历史重复数据阻止DDL及其他目标环境仍待验收。

## 9. 风险、评审与变更

历史重复会阻止迁移，禁止强行跳过。本机开发库迁移前无重复，已完整备份并成功应用000017，应用由用户自行重启。备份位置及回读证据见[发布记录](../../../go-blade/docs/registration-experience.md)。2026-11-17，0.1，Codex。
