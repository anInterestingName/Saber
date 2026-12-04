# 标签分类与标签树 Go 数据库设计

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 编号 / 版本 | DB-REQ-2026-010 / 0.1 |
| 状态 | 草稿；开发及本地工程检查完成，目标库迁移待执行 |
| 负责人 / 评审人 | Codex / 待指定 |
| 创建 / 更新 | 2026-11-09 / 2026-11-09 |
| 关联 | [需求0.6](../requirements/REQ-2026-010-tag-management-frontend.md)、[设计0.6](../design/DESIGN-REQ-2026-010-tag-management-frontend.md)、[测试0.6](../test/TEST-REQ-2026-010-tag-management-frontend.md) |

## 2. 设计摘要与数据归属

使用 go-blade 的 MySQL/GORM、snowflake.ID、TenantPlugin 和 AuditPlugin。迁移使用 pkg/migration 的版本化增量 SQL，不采用前端通用模板中的 PostgreSQL Identity/Alembic。服务拥有自己的业务表，其他服务通过契约 RPC 访问。标签业务归 System 所有，本批没有外部业务关联表。

## 3. 数据模型

blade_tag_category 1:N blade_tag；blade_tag 通过 parent_id 和 ancestors 维护同分类树。最大深度8，根 parent_id=0，祖先路径以0起始。

## 4. 表结构、约束与索引

| 表 | 主要业务字段 | 其他字段 |
| --- | --- | --- |
| blade_tag_category | category_code varchar(64)，category_name varchar(100) | selection_mode smallint 默认1，max_select_count int 默认1，sort int 默认0，remark varchar(500)，lock_version bigint 默认0 |
| blade_tag | category_id/parent_id bigint，tag_code varchar(64)，tag_name varchar(100) | ancestors varchar(512) 默认0，depth smallint 默认1，sort int 默认0，remark varchar(500)，lock_version bigint 默认0 |

每表都有 id bigint 主键、tenant_id varchar(12)、create_user/create_dept/update_user bigint、create_time/update_time datetime、status/is_deleted smallint。新增主键由雪花算法生成，对浏览器保持字符串；锁版本与修订也使用字符串传输。表的完整逐列默认值以 go-blade 的 deploy/sql/migrations/000010_batch4b_tags_and_ai_prompts.up.sql 为准。

唯一键为 (tenant_id,category_code) 和 (tenant_id,category_id,tag_code)，不包含 is_deleted，确保删除后编码不可复用。status=0/1 表示停用/启用；业务删除设置 is_deleted=1。 不跨服务建立物理外键，归属、父子关系与版本来源在服务事务中校验。

## 5. 数据访问与业务不变量

工单 24–25。业务由 services/system/internal 管理，Gateway 复用泛型桥接。分类编码租户内唯一，标签编码同租户同分类唯一；编码规范化为小写并创建后不可修改，逻辑删除后也不可复用。名称最多 100 字，说明最多 500 字，排序非负；单选 maxSelectCount=1，多选 1–100。

树最大深度 8；父节点必须属于当前租户同分类，禁止自指与循环。移动节点在分类聚合锁内同步更新后代路径、深度和 lockVersion。删除非空分类或有子项标签拒绝；停用不改写子项状态，有效选项要求分类、自身和全部祖先均启用。当前未建立标签到外部业务的关联表；不能将此批宣称支持业务引用删除或自动解除引用，后续引入关联时必须同步增加引用约束。

写入须最新 lockVersion，冲突保留表单而不覆盖；详情失败阻断保存。完整树不套默认10条分页；快速切分类丢弃旧响应并关闭旧编辑器，选项或树加载失败阻断结构写入。

## 6. 迁移、初始化与回退

1. 在目标环境取得审批与备份后，按原有 pkg/migration 入口依次执行至000010；本次未对旧库或目标环境执行。
2. 同一迁移增加四张表和标签/资产提示词菜单及完整 action，仅为默认管理员添加授权，普通角色须显式授予。不要另行执行历史 SpringBlade SQL。
3. 同步部署 System、AI、Gateway 与前端。AI 的 Upstreams.System.Target、Gateway 的 Upstreams.AI.Target 需正确配置；先确认健康检查与依赖再开放菜单。
4. 回退先停用新增菜单和调用方，再回退应用；保留四张表、迁移记录与不可变发布快照，不自动删表。已发布业务配置的回退通过新回滚版本审计，不修改历史。

## 7. 数据归属与敏感数据

租户来自认证上下文，不接受请求体改变归属。没有跨租户共享；当前不迁移存量业务数据。当前无敏感字段加密需求；操作审计仍使用统一脱敏底座。

## 8. 测试与验证

本地迁移兼容性由 TestDeploySQLMigrations_ApplyCleanly 检查（SQLite，包含重复执行）；领域测试与网关 gRPC 集成检查隔离、权限、锁版本和状态机。完整 scripts/check.ps1 与 check-proto.ps1 已通过。真实 MySQL 锁竞争、生产数据规模、主题与视口及用户业务验收仍待目标环境执行；不把 SQLite 检查当作目标 MySQL 迁移通过。

## 9. 风险、评审与变更

评审人及目标环境版本待准备。后续引入业务引用必须同时设计引用完整性和删除规则；尚未执行性能压测。

| 日期 | 版本 | 变更 |
| --- | --- | --- |
| 2026-11-09 | 0.1 | 记录 Batch 4B Go 数据模型、事务约束、迁移及回退边界 |
