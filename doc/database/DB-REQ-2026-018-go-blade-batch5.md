# Batch 5 资源归属数据库设计

## 1. 文档信息

DB-REQ-2026-018，版本0.1，状态：开发中。创建/最后更新：2026-11-09。负责人：Codex；评审人：待指定。
关联：[需求](../requirements/REQ-2026-018-go-blade-batch5.md)、[设计](../design/DESIGN-REQ-2026-018-go-blade-batch5.md)、[验收](../test/TEST-REQ-2026-018-go-blade-batch5.md)、[索引](../requirements-index.md)。本工程沿用Go/GORM/MySQL及pkg/migration，模板中的PostgreSQL/Alembic示例不适用。

## 2. 设计摘要与数据归属

仅Resource的租户业务表变化；SSE不新增持久表，报表研究不建表。所有新增归属从服务端tenant上下文和实际上传Provider取得，客户端不能在上传请求中伪造归属字段。

```mermaid
erDiagram
  BLADE_OSS ||--o{ BLADE_ATTACH : "storage_config_id，同租户逻辑引用"
```

## 3. 字段与约束

| 表 | 字段 | 类型/默认 | 说明 |
| --- | --- | --- | --- |
| blade_attach | storage_config_id | bigint NOT NULL DEFAULT 0 | 原配置ID；0表示默认存储或未绑定 |
| blade_attach | storage_fingerprint | varchar(64) NOT NULL DEFAULT '' | 原驱动/端点/桶/区域/绝对目录的SHA-256；不含密钥；空值表示存量未核对 |
| blade_oss | active_tenant | varchar(12) NULL | 当前启用时等于tenant_id，否则NULL |

索引：附件(tenant_id,storage_config_id,is_deleted)；active_tenant唯一索引限制同租户一个启用配置。应用事务同时维护status及active_tenant。secret_key继续使用现有EncryptedString加密；指纹和active_tenant不输出前端，外部ID使用snowflake字符串。配置ID逻辑引用由服务校验，软删体系下不新增外键级联。

## 4. 迁移与回填

前向迁移为go-blade的000011_batch5_resource_management.up.sql，不改写旧迁移。先加列，按原解析规则保留各租户ID最大的有效启用配置、其余置待启用，再设置active_tenant并创建唯一约束，补资源导航和管理员关联。重复执行由迁移版本表跳过；DDL不声称可跨数据库事务回滚。

存量附件统一保持空指纹，禁止根据当前启用配置、单一domain或文件名猜来源。管理员保留历史配置与上传证据，在附件页“核对归属”明确指定原配置（0为原部署默认），服务端同租户查询、锁定记录，验证对象存在和大小后CAS更新，仅允许一次。存在未绑定记录时禁止删除可能相关的配置或更换其位置。若旧配置已丢失，须先依据安全备份恢复配置；不能靠改成当前存储解决。

## 5. 并发、失败及敏感字段

上传事务锁定原配置，配置编辑/删除使用同一行锁；引用检查阻止持有附件时改变位置。启用锁定同租户配置并以唯一约束兜底并发。附件删除跨对象存储和SQL，不宣称分布式原子事务：先删对象再软删元数据，后者失败保留可重试记录。对象删除须幂等；失败结果不能计为成功。

## 6. 发布、备份与恢复

发布前备份blade_attach/blade_oss及迁移版本，记录现有启用配置；先在目标MySQL演练迁移，再更新Resource和Gateway，最后更新前端。凭据只在原有安全渠道备份。新前端依赖逐项删除响应，不与旧Gateway混用。回退时保留新增列和数据，不回退到忽略对象失败、按当前存储删除旧对象的代码。

## 7. 验证与变更记录

本地SQLite增量迁移、引用/切换/绑定/部分失败回归已执行；目标MySQL迁移和并发唯一约束仍需关联测试文档验收。2026-11-09，0.1：初版，Codex。真实环境结果未执行，不标为已迁移或已验收。
