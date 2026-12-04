# 商城业务服务履约数据库设计

## 1. 文档信息

DB-REQ-2026-031 · 0.2 · 开发中 · 2026-11-26

[需求](../requirements/REQ-2026-031-commerce-fulfillment.md) · [详细设计](../design/DESIGN-REQ-2026-031-commerce-fulfillment.md) · [测试文档](../test/TEST-REQ-2026-031-commerce-fulfillment.md)

## 2. 设计摘要与数据归属

Commerce 管理 SKU 关系、结算快照和派发状态。VPN 默认面板、订阅及接收记录随工单 08 和 26 单独交付。

## 3. 数据模型

`blade_commerce_sku` 通过租户和 SKU ID 关联一个当前绑定。`blade_commerce_order` 通过租户和订单 ID 关联至多一个持久任务。任务同时保存成交权益快照和买家，既有订单项保存数量、销售修订及积分价格。

## 4. 表结构设计

| 表 | 分类 | 字段与约束 |
| --- | --- | --- |
| `blade_commerce_service_binding` | SKU 一对一关系 | `sku_id BIGINT`、`provider_code VARCHAR(32)`、`version_id VARCHAR(128)`、`display_json JSON`、`tenant_id VARCHAR(12)`、首次和最近操作者及 `DATETIME(3)` 时间均为非空。复用 SKU 主键和生命周期，通过 `(tenant_id, sku_id)` 主键及外键约束归属。 |
| `blade_commerce_fulfillment_task` | 技术状态与成交快照 | 雪花 `id` 为主键，`order_id`、`buyer_id`、交付方、版本、数量、展示和租户非空。订单复合唯一键及外键约束同租户归属。`state` 默认 0，许可 0–4。`resource_id`、`failure_code` 默认空串。`lease_token` 默认 0。`next_attempt DATETIME(3)`，终态为 NULL。创建及更新时间非空。 |
| `blade_commerce_product` 与 `blade_commerce_order_item` | 存量表 | 扩展交付类型 CHECK 允许 `SERVICE`，服务订单项的资料绑定与资料名保持 NULL。原卡密与资料约束保持有效。 |

新表使用 InnoDB 与 `utf8mb4_bin`，租户、交付方和版本引用区分大小写。任务用 `(tenant_id, next_attempt, id)` 索引查找可领取记录。技术表省略普通业务表的逻辑删除与部门字段，事务任务由订单及执行状态追溯，保留至订单归档策略确定。

## 5. 数据访问与业务不变量

绑定读写包含租户和有效 SKU，更新在商品、SKU 锁和编辑版本保护下推进销售修订。兑换核验版本后在本地事务复核当前绑定，再提交订单、账本、结算和任务。领取任务通过 CAS 和到期时间回收。终态与快照可按本人订单查询。

## 6. 迁移设计

新增 `000033_commerce_service_fulfillment.up.sql`，同步完整建库脚本。存量商品和订单沿用原字段，无数据回填。先备份、检查迁移历史与存储引擎，再执行迁移、发布 Commerce 和 Gateway，最后发布 Saber。交付链通过验收后按交付方启用销售。

回退时先暂停新销售。已有服务订单应保留新版本处理或完成核对后再回退应用，旧 Commerce 无法处理服务型订单。迁移发生部分 DDL 落地时由发布人员从迁移前备份恢复，或核对每条 DDL 后补齐并复核历史。核对前暂停应用写入。

PostgreSQL 退款复用不可变账本和现有任务队列。`reversal_of_id` 指向原兑换扣款，`source_id` 指向履约任务，沿用既有租户、来源和冲正唯一约束。已确认未交付但退款未提交时保留 `next_attempt`，待结案后置 NULL。

PostgreSQL `000005` 只重新排队历史未交付且缺少关联退款流水的任务。发布前核对有无脱离订单的人工补发。先停旧 Commerce Worker，再迁移和启动新版。保留已提交退款，应用回退后恢复新版前重新排队遗漏的旧单。迁移与运行账号继续使用既有权限。

## 7. 数据归属与敏感数据

展示快照只保存脱敏文本。持久任务包含订单和买家标识，可通过授权订单访问。部署凭证留在挂载文件及 RPC Metadata。

## 8. 测试与验证

使用隔离 MySQL 8.4 核对全量文件建库、历史增量升级、CHECK、索引及外键。验证并发结算、任务插入失败回滚、重投和旧交付路径。使用虚构租户和积分数据。

## 9. 风险、评审与变更

2026-11-23 增加商城绑定和派发表设计。VPN 表及正式页面验收随对应工单跟进。

2026-11-26 增加 PostgreSQL 历史退款重排队和账本关联规则。
