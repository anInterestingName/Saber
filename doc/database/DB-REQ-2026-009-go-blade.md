# 提示词管理 Go 数据库设计

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 编号 / 版本 | DB-REQ-2026-009 / 0.1 |
| 状态 | 草稿；开发及本地工程检查完成，目标库迁移待执行 |
| 负责人 / 评审人 | Codex / 待指定 |
| 创建 / 更新 | 2026-11-09 / 2026-11-09 |
| 关联 | [需求0.6](../requirements/REQ-2026-009-prompt-management.md)、[设计0.6](../design/DESIGN-REQ-2026-009-prompt-management.md)、[测试0.6](../test/TEST-REQ-2026-009-prompt-management.md) |

## 2. 设计摘要与数据归属

使用 go-blade 的 MySQL/GORM、snowflake.ID、TenantPlugin 和 AuditPlugin。迁移使用 pkg/migration 的版本化增量 SQL，不采用前端通用模板中的 PostgreSQL Identity/Alembic。服务拥有自己的业务表，其他服务通过契约 RPC 访问。AI 权限和数据范围从 System RPC 读取，不复制其业务模型。

## 3. 数据模型

blade_ai_prompt 1:N blade_ai_prompt_version；current_version_id 指向同租户同提示词的一份不可变快照。回滚快照的 source_version_id 指向同提示词历史版本。

## 4. 表结构、约束与索引

| 表 | 主要业务字段 | 其他字段 |
| --- | --- | --- |
| blade_ai_prompt | prompt_code varchar(64)，prompt_name varchar(100)，prompt_type varchar(32)，publish_mode smallint | fixed_instruction/user_template/variable_schema 为 text；revision/lock bigint；current_version_id bigint 可空，current_version_no int，draft_dirty smallint |
| blade_ai_prompt_version | prompt_id bigint，version_no int，名称/编码/类型和正文变量快照 | source_type int，source_version_id/source_draft_revision bigint 可空，content_hash varchar(64)，change_note varchar(500)，publish_user bigint，publish_time datetime |

每表都有 id bigint 主键、tenant_id varchar(12)、create_user/create_dept/update_user bigint、create_time/update_time datetime、status/is_deleted smallint。新增主键由雪花算法生成，对浏览器保持字符串；锁版本与修订也使用字符串传输。表的完整逐列默认值以 go-blade 的 deploy/sql/migrations/000010_batch4b_tags_and_ai_prompts.up.sql 为准。

唯一键为 (tenant_id,prompt_code) 和 (tenant_id,prompt_id,version_no)。编码逻辑删除后不可复用。草稿 status=0/1/2 表示草稿/已发布/停用；发布快照只追加，不更新或逻辑删除历史。 不跨服务建立物理外键，归属、父子关系与版本来源在服务事务中校验。

## 5. 数据访问与业务不变量

工单 26–28。业务由 services/ai/internal 管理；Gateway 经 AI gRPC 访问，AI 经 System GetUser RPC 查询实时身份、权限和 data_scope_types，禁止直接读取系统服务业务表。ALL 可管理本租户全部数据；其余有效范围保守收敛为 OWN。SYSTEM 及保留策略编码还需 ai:prompt:system-manage 与 ALL。

普通模式只保存草稿；自动模式须发布权限及说明，并在单事务保存和发布。draftRevision 从 1 递增，lockVersion 从 0 递增，所有写操作使用锁版本比较，不自动重试。发布生成不可变快照；回滚从同提示词非当前历史版本生成 V(n+1)，保留当前草稿并置 draftDirty，停用时回滚恢复已发布状态。历史快照不被改写，摘要包含类型和内容边界。

回滚确认并列展示当前生效内容和目标内容；冲突时保留说明，可加载最新状态后核对。异步表单校验后再次检查提交锁。变量键和 JSON 类型原样传递，默认值、必填、类型、长度、未声明变量和非递归替换由服务端校验；不调用模型。

## 6. 迁移、初始化与回退

1. 在目标环境取得审批与备份后，按原有 pkg/migration 入口依次执行至000010；本次未对旧库或目标环境执行。
2. 同一迁移增加四张表和标签/资产提示词菜单及完整 action，仅为默认管理员添加授权，普通角色须显式授予。不要另行执行历史 SpringBlade SQL。
3. 同步部署 System、AI、Gateway 与前端。AI 的 Upstreams.System.Target、Gateway 的 Upstreams.AI.Target 需正确配置；先确认健康检查与依赖再开放菜单。
4. 回退先停用新增菜单和调用方，再回退应用；保留四张表、迁移记录与不可变发布快照，不自动删表。已发布业务配置的回退通过新回滚版本审计，不修改历史。

## 7. 数据归属与敏感数据

租户来自认证上下文，不接受请求体改变归属。没有跨租户共享；当前不迁移存量业务数据。提示词正文及测试变量可能含业务信息，测试仅用合成内容；正式材料不保留正文、Token 或凭据。

## 8. 测试与验证

本地迁移兼容性由 TestDeploySQLMigrations_ApplyCleanly 检查（SQLite，包含重复执行）；领域测试与网关 gRPC 集成检查隔离、权限、锁版本和状态机。完整 scripts/check.ps1 与 check-proto.ps1 已通过。真实 MySQL 锁竞争、生产数据规模、主题与视口及用户业务验收仍待目标环境执行；不把 SQLite 检查当作目标 MySQL 迁移通过。

## 9. 风险、评审与变更

评审人及目标环境版本待准备。后续引入业务引用必须同时设计引用完整性和删除规则；尚未执行性能压测。

| 日期 | 版本 | 变更 |
| --- | --- | --- |
| 2026-11-09 | 0.1 | 记录 Batch 4B Go 数据模型、事务约束、迁移及回退边界 |
