# 浏览器会话数据库设计

## 1. 文档信息

DB-REQ-2026-022，0.2，已实现/目标迁移待执行；负责人Codex，评审人待指定；创建/更新2026-11-17。[需求](../requirements/REQ-2026-022-browser-sessions.md)、[详细设计](DESIGN-REQ-2026-022-browser-sessions.md)、[测试](../test/TEST-REQ-2026-022-browser-sessions.md)。使用go-blade既有MySQL/GORM/增量SQL体系；模板中其他技术栈示例不适用。

## 2. 设计摘要与数据归属

新增Auth浏览器控制面表blade_auth_browser_session和blade_auth_session_consumed；blade_user、blade_tenant新增security_revision bigint not null default 0。会话所有者为owner_tenant/user_id，消费摘要归属session_id。控制面随机选择器定位不采用请求头tenant_id过滤，定位后强制切换为行内权威租户并锁定用户与租户；不得开放任意会话列表或按浏览器请求替换归属。

## 3. 数据模型

租户一对多用户；用户一对多浏览器会话族；每族一对多已消费摘要。ID、FamilyID均为32字节随机数的hex选择器；每次verifier独立随机32字节。选择器可公开，verifier是长期秘密，原值只在受保护Cookie/内部RPC中存在。

## 4. 表结构设计

| 表 / 字段 | 类型 / 约束 | 含义 |
| --- | --- | --- |
| session.id | varchar(64) PK | 随机选择器 |
| owner_tenant / user_id | varchar(12) / bigint，非空，联合索引 | 权威所有者 |
| family_id | varchar(64)，唯一 | 撤销族 |
| authentication_method | varchar(24)，非空 | password或password_email |
| authenticated_at / absolute_expires_at / last_used_at | bigint秒 | 原始认证、固定期限、最近轮换 |
| remembered | boolean | 持久恢复授权 |
| policy_version / security_revision / tenant_revision / email_revision | bigint | 策略与安全快照 |
| password_digest / credential_digest | varchar(64)，非空 | 密码哈希摘要/当前verifier摘要 |
| version / revoked_at | bigint；撤销缺省0 | 轮换版本/族撤销时间 |
| consumed.session_id / digest | varchar(64)复合PK | 已消费凭据归属与摘要 |
| consumed.expires_at | bigint，索引 | 最早清理时间 |

会话绝对期限另有索引。无原始密码或verifier列；密码摘要来自bcrypt哈希再SHA-256，用于安全变更复核。未设跨服务物理外键，遵循既有逻辑删除与所有权边界。

## 5. 数据访问与业务不变量

按租户→用户→会话固定顺序SELECT FOR UPDATE；消费摘要插入和条件版本更新同事务。CAS包含旧digest/version、revoked_at=0及尚未到期条件。匹配消费摘要必须提交撤销；随机错误不更新会话。System安全变更和security_revision递增同一UPDATE，Auth身份恢复的email_revision沿用既有原子事务。角色每轮从当前角色记录读取。

## 6. 迁移设计

前向迁移为go-blade deploy/sql/migrations/000016_browser_sessions.up.sql。先备份并应用全部待执行迁移，再部署新Auth/System/Gateway，最后启用前端；不从旧Token回填会话。不执行破坏性down，不减少安全修订。

回退前停流/关闭登录刷新入口，并将所有未撤销新族revoked_at写为当前UTC秒；保留消费摘要至各自期限。过期后才可按小批量清理，删除消费摘要后再删除已到期会话。不得在未到期时清理重放证据。

## 7. 数据归属与敏感数据

只能凭足够随机的选择器定位后在事务内核对摘要；未知verifier不能触发族撤销。面向管理的DB操作需明确owner_tenant与user_id范围。日志、SQL参数/调试和测试报告禁止保存原始Cookie、Token和密码。

## 8. 测试与验证

SQLite增量迁移测试包含000016且二次执行幂等；可注入时钟测试边界。2026-11-17专用MySQL 8.4/Redis临时容器已验证两个Auth上下文竞争和真实System安全RPC撤销，证据在go-blade `.scratch/remember-login/mysql-redis-check.log`。未在业务数据库执行迁移；独立进程双网关/容量压测待执行。

## 9. 风险、评审与变更

0.1 / 2026-11-17：新增前向模型与验证记录。高频刷新会累积摘要，生产应评估按期限清理与索引容量；不通过提前清理削弱重放检测。


2026-11-17 / 0.2：本机 dev-go 已应用000016，注册与浏览器会话已启用，服务由用户手动启动。说明收进问号提示，注册并入既有底部链接；修复输入账号误清除保持选择，跨邮箱步骤提交回归通过。前端类型、27项会话/页面测试、17项OIDC及生产构建通过。Chrome实际检查1440/1024/375深浅主题，无水平溢出；注册入口可打开表单，勾选后输入账号保留。完整目标验收继续保留未完成状态。
