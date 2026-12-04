# DB-REQ-2026-030 邮箱账号数据库设计

版本 0.1 · 开发中 · 2026-11-23 · [需求](../requirements/REQ-2026-030-email-account.md)

- `blade_user` 是租户业务表。`account` 和生成列 `active_account` 扩至 `VARCHAR(254)`，保留 `account NOT NULL`、租户账号索引及原排序规则。`email` 保留 `VARCHAR(254)` 和空值兼容。新账号由服务写入相同的规范化邮箱。
- `active_email` 沿用未删除且非空时 `LOWER(TRIM(email))` 的计算规则，使用全站唯一索引 `uk_user_active_email_global`。逻辑删除及换绑释放原邮箱。
- `blade_log_api`、`blade_log_error` 和 `blade_log_usual` 的账号快照同步扩到 254 字符，沿用原默认值。
- `000031` 检测到存量重复邮箱时拒绝加索引。`000032` 回填当前有效且无冲突的已验证邮箱并提升安全修订号。升级须在隔离 MySQL 验证后运行。

[迁移与回退](../../../go-blade/docs/email-account-rollout.md) · [详细设计](DESIGN-REQ-2026-030-email-account.md) · [验收](../test/TEST-REQ-2026-030-email-account.md)
