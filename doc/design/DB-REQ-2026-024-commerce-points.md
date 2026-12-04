# Commerce 积分兑换商城数据库设计

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 编号 / 版本 / 状态 | DB-REQ-2026-024 / 0.3 / 开发中；E首轮种子经隔离 MySQL 验证，生产部署及人工评审待完成 |
| 编制人 / 评审人 | Codex / 待指定 |
| 创建 / 最后更新 | 2026-11-17 / 2026-11-18 |
| 正式文档链 | [需求](../requirements/REQ-2026-024-commerce-points.md)、[详细设计](DESIGN-REQ-2026-024-commerce-points.md)、[测试](../test/TEST-REQ-2026-024-commerce-points.md)、[索引](../requirements-index.md) |
| 原始输入 | [规格](../../../go-blade/.scratch/commerce-points/spec.md)、[数据库规划](../../../go-blade/.scratch/commerce-points/database-plan.md)、[01工单](../../../go-blade/.scratch/commerce-points/issues/01-requirements-and-contract.md) |
| 完整DDL | [14表MySQL设计稿](sql/REQ-2026-024-commerce-points-schema.sql)；不属于deploy迁移，不执行 |

E 首轮的 `000023_commerce_self_service_permissions.up.sql` 不修改表结构、枚举或索引。它修正既有 `/commerce` 根菜单的空组件为 `Layout`，在根下补齐三个个人商城页面和五个动作，并同步全量种子 `02_seed_data.sql`，不创建 `blade_role_menu` 关联。升级顺序为 `000022` → `000023` → 同步发布 System、Gateway、Commerce 与 Saber → 按经营租户授权。失败时先停用商城入口，按迁移记录核对菜单和既有角色关联再恢复，不回写已应用的迁移文件。

## 2. 设计摘要与数据归属

### 2.1 适用规范

采用go-blade AGENTS.md §3.5：MySQL>=8.0.16（CHECK有效）、InnoDB、utf8mb4_bin、应用雪花BIGINT、租户VARCHAR(12)、UTC DATETIME(3)。不采用Saber通用数据库模板中其他工程的PostgreSQL Identity/Alembic/archived_at示例，也不固定测试租户。结构顺序严格为id → 核心业务 → tenant_id → 基础元数据；下列字典、ER属性及DDL列序一致。

本期新增14张Commerce自有表；不修改已有业务表，不迁入旧订单/积分/卡密，没有历史回填或资产种子。Resource用途与不可变版本由09独立设计增量，不在本DDL隐式改表。

实施状态：000020已建立14表，C的000021扩展Resource私有用途，D的000022只新增6菜单、14按钮及默认指定管理员关系，无新列或历史资产回填。真实MySQL验证全量结构＋种子与1–21升级到22的一致性、幂等及真实桥接，历史000001–000021未修改；未操作现有业务库。配置、失败恢复与证据见[D批次交接](../../../go-blade/docs/database/commerce-points-d.md)。本设计DDL保留为A输入，部署以go-blade增量迁移和全量快照为准。

### 2.2 分类、主体与生命周期

所有表均为租户级，tenant来自已验证身份并通过经营租户检查；无跨服务数据库外键。当前没有可假定完整复用的BaseEntity/TenantEntity，03采用服务内显式完整写模型；公共能力落地后再迁移。

| 表（blade_commerce_前缀） | 分类 | 主体/部门列 | 删除与状态 |
| --- | --- | --- | --- |
| category | 普通租户业务 | create_user/create_dept | 1启用2停用；无子项/引用才逻辑删除 |
| product | 普通租户业务 | create_user/create_dept | 1草稿2上架3下架；无订单引用才逻辑删除 |
| sku | 普通租户业务 | create_user/create_dept；授权同时检查商品 | 1启用2停用；无库存/版本/成交引用才逻辑删除 |
| product_asset | 不可变版本化关系/快照 | 绑定操作人/部门 | 不提供改删；新绑定新增版本 |
| card_batch | 普通租户业务 | 导入人/部门 | 1已导入；数量、摘要、归属不改，引用长期保留 |
| card | 普通租户业务 | 导入人/部门 | 1可售2已售3停用；禁止逻辑删除，已售终态 |
| asset_account | 普通租户业务 | owner_id/owner_dept_id区别于create_user/create_dept | 1启用2冻结；不删除、不清零 |
| asset_entry | 追加不可变账本 | 实际操作人/部门；按账户授权 | 不改不删；更正新增REVERSAL |
| order | 租户交易业务 | buyer_id/buyer_dept_id区别于创建操作者 | 只有1完成；不开放改删 |
| order_item | 不可变成交快照 | 成交主体/部门；按订单授权 | 不改不删 |
| settlement | 不可变结算事实 | 成交主体/部门；按订单授权 | 不改不删 |
| delivery | 不可变交付事实 | 成交主体/部门；按订单授权 | 不改不删；不保存明文 |
| entitlement | 租户权益业务 | buyer_id/buyer_dept_id | 只有1有效；本期无撤销、转让或改删入口 |
| request | 成功幂等技术凭据 | actor_id及真实创建主体/部门 | 只随成功事务提交，无TTL或普通删除 |

不可变表省略update_user/update_time/status/is_deleted有明确生命周期依据；保留create_user/create_dept/create_time，用于追溯事实，不能由客户端填写。订单、账户、卡密保留完整业务基础字段，但CHECK约束is_deleted=0，防止通用软删破坏资产依据；它们不暴露通用Save/Delete。批次完整基础字段用于与普通写模型一致，首期无改删入口。

## 3. 数据模型

### 3.1 实体关系与字段顺序

下图为同服务复合外键关系。可空引用（根类目、非FILE资料、未售卡、非冲正引用）依字段字典允许为空；实际基数由空值和唯一键共同确定。tenant_id不是跨服务Tenant表外键。

```mermaid
erDiagram
    blade_commerce_category {
        BIGINT id PK
        BIGINT parent_id
        VARCHAR_100 name
        INT sort
        BIGINT lock_version
        VARCHAR_12 tenant_id
        BIGINT create_user
        BIGINT create_dept
        DATETIME_3 create_time
        BIGINT update_user
        DATETIME_3 update_time
        SMALLINT status
        SMALLINT is_deleted
    }
    blade_commerce_category ||--o{ blade_commerce_category : references
    blade_commerce_product {
        BIGINT id PK
        BIGINT category_id
        VARCHAR_64 code
        VARCHAR_200 name
        VARCHAR_8 delivery_type
        TEXT description
        BIGINT cover_attach_id
        INT sort
        BIGINT lock_version
        VARCHAR_12 tenant_id
        BIGINT create_user
        BIGINT create_dept
        DATETIME_3 create_time
        BIGINT update_user
        DATETIME_3 update_time
        SMALLINT status
        SMALLINT is_deleted
    }
    blade_commerce_category ||--o{ blade_commerce_product : references
    blade_commerce_sku {
        BIGINT id PK
        BIGINT product_id
        VARCHAR_64 code
        VARCHAR_200 name
        BIGINT points_price
        BIGINT sale_revision
        BIGINT lock_version
        INT sort
        VARCHAR_12 tenant_id
        BIGINT create_user
        BIGINT create_dept
        DATETIME_3 create_time
        BIGINT update_user
        DATETIME_3 update_time
        SMALLINT status
        SMALLINT is_deleted
    }
    blade_commerce_product ||--o{ blade_commerce_sku : references
    blade_commerce_product_asset {
        BIGINT id PK
        BIGINT sku_id
        BIGINT version
        BIGINT attach_id
        VARCHAR_64 resource_version
        VARCHAR_200 display_name
        CHAR_64 content_sha256
        VARCHAR_12 tenant_id
        BIGINT create_user
        BIGINT create_dept
        DATETIME_3 create_time
    }
    blade_commerce_sku ||--o{ blade_commerce_product_asset : references
    blade_commerce_card_batch {
        BIGINT id PK
        BIGINT sku_id
        VARCHAR_64 request_id
        VARCHAR_100 source_name
        CHAR_64 content_digest
        INT card_count
        VARCHAR_12 tenant_id
        BIGINT create_user
        BIGINT create_dept
        DATETIME_3 create_time
        BIGINT update_user
        DATETIME_3 update_time
        SMALLINT status
        SMALLINT is_deleted
    }
    blade_commerce_sku ||--o{ blade_commerce_card_batch : references
    blade_commerce_asset_account {
        BIGINT id PK
        BIGINT owner_id
        BIGINT owner_dept_id
        VARCHAR_16 asset_type
        BIGINT available
        BIGINT lock_version
        BIGINT state_revision
        VARCHAR_12 tenant_id
        BIGINT create_user
        BIGINT create_dept
        DATETIME_3 create_time
        BIGINT update_user
        DATETIME_3 update_time
        SMALLINT status
        SMALLINT is_deleted
    }
    blade_commerce_order {
        BIGINT id PK
        VARCHAR_32 order_no
        BIGINT buyer_id
        BIGINT buyer_dept_id
        VARCHAR_16 settlement_method
        VARCHAR_8 unit
        BIGINT total_points
        DATETIME_3 completed_time
        VARCHAR_12 tenant_id
        BIGINT create_user
        BIGINT create_dept
        DATETIME_3 create_time
        BIGINT update_user
        DATETIME_3 update_time
        SMALLINT status
        SMALLINT is_deleted
    }
    blade_commerce_order_item {
        BIGINT id PK
        BIGINT order_id
        BIGINT product_id
        BIGINT sku_id
        VARCHAR_200 product_name
        VARCHAR_200 sku_name
        VARCHAR_64 sku_code
        BIGINT sale_revision
        VARCHAR_8 delivery_type
        BIGINT points_price
        INT quantity
        BIGINT total_points
        BIGINT product_asset_id
        VARCHAR_200 asset_display_name
        VARCHAR_12 tenant_id
        BIGINT create_user
        BIGINT create_dept
        DATETIME_3 create_time
    }
    blade_commerce_order ||--o{ blade_commerce_order_item : references
    blade_commerce_product ||--o{ blade_commerce_order_item : references
    blade_commerce_sku ||--o{ blade_commerce_order_item : references
    blade_commerce_product_asset ||--o{ blade_commerce_order_item : references
    blade_commerce_card {
        BIGINT id PK
        BIGINT sku_id
        BIGINT batch_id
        VARBINARY_1024 ciphertext
        VARCHAR_32 key_version
        CHAR_64 content_hash
        BIGINT order_item_id
        DATETIME_3 sold_time
        VARCHAR_12 tenant_id
        BIGINT create_user
        BIGINT create_dept
        DATETIME_3 create_time
        BIGINT update_user
        DATETIME_3 update_time
        SMALLINT status
        SMALLINT is_deleted
    }
    blade_commerce_sku ||--o{ blade_commerce_card : references
    blade_commerce_card_batch ||--o{ blade_commerce_card : references
    blade_commerce_order_item ||--o{ blade_commerce_card : references
    blade_commerce_asset_entry {
        BIGINT id PK
        BIGINT account_id
        BIGINT account_revision
        BIGINT delta
        BIGINT before_value
        BIGINT after_value
        VARCHAR_16 source_type
        BIGINT source_id
        VARCHAR_500 reason
        BIGINT reversal_of_id
        VARCHAR_12 tenant_id
        BIGINT create_user
        BIGINT create_dept
        DATETIME_3 create_time
    }
    blade_commerce_asset_account ||--o{ blade_commerce_asset_entry : references
    blade_commerce_asset_entry ||--o{ blade_commerce_asset_entry : references
    blade_commerce_settlement {
        BIGINT id PK
        BIGINT order_id
        VARCHAR_16 method
        VARCHAR_8 unit
        BIGINT amount
        BIGINT asset_entry_id
        VARCHAR_12 tenant_id
        BIGINT create_user
        BIGINT create_dept
        DATETIME_3 create_time
    }
    blade_commerce_order ||--o{ blade_commerce_settlement : references
    blade_commerce_asset_entry ||--o{ blade_commerce_settlement : references
    blade_commerce_entitlement {
        BIGINT id PK
        BIGINT buyer_id
        BIGINT buyer_dept_id
        BIGINT order_item_id
        BIGINT product_asset_id
        VARCHAR_12 tenant_id
        BIGINT create_user
        BIGINT create_dept
        DATETIME_3 create_time
        BIGINT update_user
        DATETIME_3 update_time
        SMALLINT status
        SMALLINT is_deleted
    }
    blade_commerce_order_item ||--o{ blade_commerce_entitlement : references
    blade_commerce_product_asset ||--o{ blade_commerce_entitlement : references
    blade_commerce_delivery {
        BIGINT id PK
        BIGINT order_item_id
        INT unit_no
        VARCHAR_8 delivery_type
        BIGINT card_id
        BIGINT entitlement_id
        VARCHAR_12 tenant_id
        BIGINT create_user
        BIGINT create_dept
        DATETIME_3 create_time
    }
    blade_commerce_order_item ||--o{ blade_commerce_delivery : references
    blade_commerce_card ||--o{ blade_commerce_delivery : references
    blade_commerce_entitlement ||--o{ blade_commerce_delivery : references
    blade_commerce_request {
        BIGINT id PK
        BIGINT actor_id
        VARCHAR_32 operation
        VARCHAR_64 request_id
        CHAR_64 params_digest
        VARCHAR_16 result_type
        BIGINT result_id
        VARCHAR_12 tenant_id
        BIGINT create_user
        BIGINT create_dept
        DATETIME_3 create_time
    }
```

### 3.2 关联与不可变规则

类目自关联1:N、商品→SKU 1:N、SKU→资料版本1:N、批次→卡密1:N、账户→账本1:N、订单→成交项本期1:1、订单→结算1:1、成交项→逐份交付1:N；卡密或权益最多绑定一个交付。所有本地关联用(tenant_id,对象id)复合FK和RESTRICT，不能误连其他租户，也不执行级联删除。FK不替代逻辑删除/父状态/业务归属校验。

涉及冗余关系时在事务中核对：SKU确属商品，card.sku与batch.sku一致，order_item的SKU/商品/资料版本一致，交付卡密确属该项SKU，entitlement的买家/版本与订单一致；FK只能保证同租户存在性，不能单独保证这些等式。跨服务owner/buyer/附件由System/Resource契约确认；显示名是成交必要快照，不跨库JOIN。

## 4. 表结构设计

所有列的NULL和默认值以下表为准；“无；应用提供”不使用CURRENT_TIMESTAMP或自增。UTC时间和身份在服务端填写。完整命名CHECK/FK见设计SQL，各表自增、触发器及数据库级发积分任务均不存在。

### 4.1 `blade_commerce_category`：类目树

生命周期：普通租户写模型，完整基础字段。

| 序号 | 字段 | MySQL类型 | NULL | 默认值 | 说明 |
| ---: | --- | --- | :---: | --- | --- |
| 1 | `id` | `BIGINT` | 否 | `无；应用提供` | 雪花主键 |
| 2 | `parent_id` | `BIGINT` | 是 | `NULL` | 父类目；根为空 |
| 3 | `name` | `VARCHAR(100)` | 否 | `无；应用提供` | 类目名称 |
| 4 | `sort` | `INT` | 否 | `0` | 展示顺序 |
| 5 | `lock_version` | `BIGINT` | 否 | `1` | 编辑并发版本 |
| 6 | `tenant_id` | `VARCHAR(12)` | 否 | `无；应用提供` | 授权租户 |
| 7 | `create_user` | `BIGINT` | 否 | `0` | 创建人 |
| 8 | `create_dept` | `BIGINT` | 否 | `0` | 创建时部门 |
| 9 | `create_time` | `DATETIME(3)` | 否 | `无；应用提供` | 创建时间 |
| 10 | `update_user` | `BIGINT` | 否 | `0` | 最近修改人 |
| 11 | `update_time` | `DATETIME(3)` | 否 | `无；应用提供` | 最近修改时间 |
| 12 | `status` | `SMALLINT` | 否 | `1` | 业务状态 |
| 13 | `is_deleted` | `SMALLINT` | 否 | `0` | 逻辑删除 |

约束：主键 `id`；所有同服务关联使用 `(tenant_id, id)` 复合外键并禁止级联删除；跨服务引用无数据库外键。

| 索引 | 列序 | 唯一 | 查询/保证 |
| --- | --- | :---: | --- |
| `uq_c_category_tenant_id` | `tenant_id,id` | 是 | 业务唯一性/同租户外键目标 |
| `ix_c_category_tree` | `tenant_id,is_deleted,status,parent_id,sort,id` | 否 | 对应路由过滤与稳定分页；非全局审计列索引 |

CHECK：`lock_version >= 1`；`status IN (1,2)`；`is_deleted IN (0,1)`；`id > 0`；`CHAR_LENGTH(tenant_id) BETWEEN 1 AND 12`。

### 4.2 `blade_commerce_product`：商品

生命周期：普通租户写模型，完整基础字段。

| 序号 | 字段 | MySQL类型 | NULL | 默认值 | 说明 |
| ---: | --- | --- | :---: | --- | --- |
| 1 | `id` | `BIGINT` | 否 | `无；应用提供` | 雪花主键 |
| 2 | `category_id` | `BIGINT` | 否 | `无；应用提供` | 所属类目 |
| 3 | `code` | `VARCHAR(64)` | 否 | `无；应用提供` | 永久占用编码 |
| 4 | `name` | `VARCHAR(200)` | 否 | `无；应用提供` | 商品名称 |
| 5 | `delivery_type` | `VARCHAR(8)` | 否 | `无；应用提供` | CARD或FILE |
| 6 | `description` | `TEXT` | 否 | `无；应用提供` | 纯文本详情 |
| 7 | `cover_attach_id` | `BIGINT` | 是 | `NULL` | 已验证公开封面引用 |
| 8 | `sort` | `INT` | 否 | `0` | 展示顺序 |
| 9 | `lock_version` | `BIGINT` | 否 | `1` | 编辑并发版本 |
| 10 | `tenant_id` | `VARCHAR(12)` | 否 | `无；应用提供` | 授权租户 |
| 11 | `create_user` | `BIGINT` | 否 | `0` | 创建人 |
| 12 | `create_dept` | `BIGINT` | 否 | `0` | 创建时部门 |
| 13 | `create_time` | `DATETIME(3)` | 否 | `无；应用提供` | 创建时间 |
| 14 | `update_user` | `BIGINT` | 否 | `0` | 最近修改人 |
| 15 | `update_time` | `DATETIME(3)` | 否 | `无；应用提供` | 最近修改时间 |
| 16 | `status` | `SMALLINT` | 否 | `1` | 业务状态 |
| 17 | `is_deleted` | `SMALLINT` | 否 | `0` | 逻辑删除 |

约束：主键 `id`；所有同服务关联使用 `(tenant_id, id)` 复合外键并禁止级联删除；跨服务引用无数据库外键。

| 索引 | 列序 | 唯一 | 查询/保证 |
| --- | --- | :---: | --- |
| `uq_c_product_tenant_id` | `tenant_id,id` | 是 | 业务唯一性/同租户外键目标 |
| `uq_c_product_code` | `tenant_id,code` | 是 | 业务唯一性/同租户外键目标 |
| `ix_c_product_shop` | `tenant_id,is_deleted,status,category_id,sort,id` | 否 | 对应路由过滤与稳定分页；非全局审计列索引 |

CHECK：`delivery_type IN ('CARD','FILE')`；`lock_version >= 1`；`status IN (1,2,3)`；`is_deleted IN (0,1)`；`id > 0`；`CHAR_LENGTH(tenant_id) BETWEEN 1 AND 12`。

### 4.3 `blade_commerce_sku`：商品规格

生命周期：普通租户写模型，完整基础字段。

| 序号 | 字段 | MySQL类型 | NULL | 默认值 | 说明 |
| ---: | --- | --- | :---: | --- | --- |
| 1 | `id` | `BIGINT` | 否 | `无；应用提供` | 雪花主键 |
| 2 | `product_id` | `BIGINT` | 否 | `无；应用提供` | 所属商品 |
| 3 | `code` | `VARCHAR(64)` | 否 | `无；应用提供` | 租户内永久编码 |
| 4 | `name` | `VARCHAR(200)` | 否 | `无；应用提供` | 规格名称 |
| 5 | `points_price` | `BIGINT` | 否 | `无；应用提供` | 正整数积分单价 |
| 6 | `sale_revision` | `BIGINT` | 否 | `1` | 成交条件修订 |
| 7 | `lock_version` | `BIGINT` | 否 | `1` | 编辑并发版本 |
| 8 | `sort` | `INT` | 否 | `0` | 展示顺序 |
| 9 | `tenant_id` | `VARCHAR(12)` | 否 | `无；应用提供` | 授权租户 |
| 10 | `create_user` | `BIGINT` | 否 | `0` | 创建人 |
| 11 | `create_dept` | `BIGINT` | 否 | `0` | 创建时部门 |
| 12 | `create_time` | `DATETIME(3)` | 否 | `无；应用提供` | 创建时间 |
| 13 | `update_user` | `BIGINT` | 否 | `0` | 最近修改人 |
| 14 | `update_time` | `DATETIME(3)` | 否 | `无；应用提供` | 最近修改时间 |
| 15 | `status` | `SMALLINT` | 否 | `1` | 业务状态 |
| 16 | `is_deleted` | `SMALLINT` | 否 | `0` | 逻辑删除 |

约束：主键 `id`；所有同服务关联使用 `(tenant_id, id)` 复合外键并禁止级联删除；跨服务引用无数据库外键。

| 索引 | 列序 | 唯一 | 查询/保证 |
| --- | --- | :---: | --- |
| `uq_c_sku_tenant_id` | `tenant_id,id` | 是 | 业务唯一性/同租户外键目标 |
| `uq_c_sku_code` | `tenant_id,code` | 是 | 业务唯一性/同租户外键目标 |
| `ix_c_sku_product` | `tenant_id,product_id,is_deleted,status,sort,id` | 否 | 对应路由过滤与稳定分页；非全局审计列索引 |

CHECK：`points_price > 0`；`sale_revision >= 1`；`lock_version >= 1`；`status IN (1,2)`；`is_deleted IN (0,1)`；`id > 0`；`CHAR_LENGTH(tenant_id) BETWEEN 1 AND 12`。

### 4.4 `blade_commerce_product_asset`：不可变资料绑定版本

生命周期：不可变关系/事实/技术凭据；保留创建主体与时间，不设置可变状态、更新时间或删除位。

| 序号 | 字段 | MySQL类型 | NULL | 默认值 | 说明 |
| ---: | --- | --- | :---: | --- | --- |
| 1 | `id` | `BIGINT` | 否 | `无；应用提供` | 雪花主键 |
| 2 | `sku_id` | `BIGINT` | 否 | `无；应用提供` | 资料规格 |
| 3 | `version` | `BIGINT` | 否 | `无；应用提供` | 规格内递增资料版本 |
| 4 | `attach_id` | `BIGINT` | 否 | `无；应用提供` | Resource私有附件引用 |
| 5 | `resource_version` | `VARCHAR(64)` | 否 | `无；应用提供` | Resource不可变对象版本 |
| 6 | `display_name` | `VARCHAR(200)` | 否 | `无；应用提供` | 资料名称快照 |
| 7 | `content_sha256` | `CHAR(64)` | 否 | `无；应用提供` | 已验证文件摘要 |
| 8 | `tenant_id` | `VARCHAR(12)` | 否 | `无；应用提供` | 授权租户 |
| 9 | `create_user` | `BIGINT` | 否 | `0` | 事实记录主体 |
| 10 | `create_dept` | `BIGINT` | 否 | `0` | 主体发生时部门 |
| 11 | `create_time` | `DATETIME(3)` | 否 | `无；应用提供` | 事实发生时间 |

约束：主键 `id`；所有同服务关联使用 `(tenant_id, id)` 复合外键并禁止级联删除；跨服务引用无数据库外键。

| 索引 | 列序 | 唯一 | 查询/保证 |
| --- | --- | :---: | --- |
| `uq_c_product_asset_tenant_id` | `tenant_id,id` | 是 | 业务唯一性/同租户外键目标 |
| `uq_c_product_asset_version` | `tenant_id,sku_id,version` | 是 | 业务唯一性/同租户外键目标 |

CHECK：`version >= 1`；`id > 0`；`CHAR_LENGTH(tenant_id) BETWEEN 1 AND 12`。

### 4.5 `blade_commerce_card_batch`：卡密导入批次

生命周期：普通租户写模型，完整基础字段。

| 序号 | 字段 | MySQL类型 | NULL | 默认值 | 说明 |
| ---: | --- | --- | :---: | --- | --- |
| 1 | `id` | `BIGINT` | 否 | `无；应用提供` | 雪花主键 |
| 2 | `sku_id` | `BIGINT` | 否 | `无；应用提供` | 目标规格 |
| 3 | `request_id` | `VARCHAR(64)` | 否 | `无；应用提供` | 成功导入请求号 |
| 4 | `source_name` | `VARCHAR(100)` | 否 | `无；应用提供` | 人工来源标签；非文件正文 |
| 5 | `content_digest` | `CHAR(64)` | 否 | `无；应用提供` | 规范化批次HMAC |
| 6 | `card_count` | `INT` | 否 | `无；应用提供` | 整批成功条数 |
| 7 | `tenant_id` | `VARCHAR(12)` | 否 | `无；应用提供` | 授权租户 |
| 8 | `create_user` | `BIGINT` | 否 | `0` | 创建人 |
| 9 | `create_dept` | `BIGINT` | 否 | `0` | 创建时部门 |
| 10 | `create_time` | `DATETIME(3)` | 否 | `无；应用提供` | 创建时间 |
| 11 | `update_user` | `BIGINT` | 否 | `0` | 最近修改人 |
| 12 | `update_time` | `DATETIME(3)` | 否 | `无；应用提供` | 最近修改时间 |
| 13 | `status` | `SMALLINT` | 否 | `1` | 业务状态 |
| 14 | `is_deleted` | `SMALLINT` | 否 | `0` | 逻辑删除 |

约束：主键 `id`；所有同服务关联使用 `(tenant_id, id)` 复合外键并禁止级联删除；跨服务引用无数据库外键。

| 索引 | 列序 | 唯一 | 查询/保证 |
| --- | --- | :---: | --- |
| `uq_c_card_batch_tenant_id` | `tenant_id,id` | 是 | 业务唯一性/同租户外键目标 |
| `ix_c_card_batch_sku` | `tenant_id,sku_id,create_time,id` | 否 | 对应路由过滤与稳定分页；非全局审计列索引 |

CHECK：`card_count BETWEEN 1 AND 5000`；`status = 1`；`is_deleted IN (0,1)`；`id > 0`；`CHAR_LENGTH(tenant_id) BETWEEN 1 AND 12`。

### 4.6 `blade_commerce_asset_account`：积分账户

生命周期：普通租户写模型，完整基础字段。

| 序号 | 字段 | MySQL类型 | NULL | 默认值 | 说明 |
| ---: | --- | --- | :---: | --- | --- |
| 1 | `id` | `BIGINT` | 否 | `无；应用提供` | 雪花主键 |
| 2 | `owner_id` | `BIGINT` | 否 | `无；应用提供` | 业务账户所有者 |
| 3 | `owner_dept_id` | `BIGINT` | 否 | `0` | 开户时所有者部门快照 |
| 4 | `asset_type` | `VARCHAR(16)` | 否 | `无；应用提供` | 本期POINTS |
| 5 | `available` | `BIGINT` | 否 | `0` | 可用积分 |
| 6 | `lock_version` | `BIGINT` | 否 | `0` | 记账修订号 |
| 7 | `state_revision` | `BIGINT` | 否 | `1` | 冻结状态并发版本 |
| 8 | `tenant_id` | `VARCHAR(12)` | 否 | `无；应用提供` | 授权租户 |
| 9 | `create_user` | `BIGINT` | 否 | `0` | 创建人 |
| 10 | `create_dept` | `BIGINT` | 否 | `0` | 创建时部门 |
| 11 | `create_time` | `DATETIME(3)` | 否 | `无；应用提供` | 创建时间 |
| 12 | `update_user` | `BIGINT` | 否 | `0` | 最近修改人 |
| 13 | `update_time` | `DATETIME(3)` | 否 | `无；应用提供` | 最近修改时间 |
| 14 | `status` | `SMALLINT` | 否 | `1` | 业务状态 |
| 15 | `is_deleted` | `SMALLINT` | 否 | `0` | 逻辑删除 |

约束：主键 `id`；所有同服务关联使用 `(tenant_id, id)` 复合外键并禁止级联删除；跨服务引用无数据库外键。

| 索引 | 列序 | 唯一 | 查询/保证 |
| --- | --- | :---: | --- |
| `uq_c_asset_account_tenant_id` | `tenant_id,id` | 是 | 业务唯一性/同租户外键目标 |
| `uq_c_asset_account_owner` | `tenant_id,owner_id,asset_type` | 是 | 业务唯一性/同租户外键目标 |
| `ix_c_asset_account_scope` | `tenant_id,is_deleted,status,owner_dept_id,owner_id` | 否 | 对应路由过滤与稳定分页；非全局审计列索引 |

CHECK：`asset_type = 'POINTS'`；`available >= 0`；`lock_version >= 0`；`state_revision >= 1`；`is_deleted = 0`；`status IN (1,2)`；`is_deleted IN (0,1)`；`id > 0`；`CHAR_LENGTH(tenant_id) BETWEEN 1 AND 12`。

### 4.7 `blade_commerce_order`：已完成兑换订单

生命周期：普通租户写模型，完整基础字段。

| 序号 | 字段 | MySQL类型 | NULL | 默认值 | 说明 |
| ---: | --- | --- | :---: | --- | --- |
| 1 | `id` | `BIGINT` | 否 | `无；应用提供` | 雪花主键 |
| 2 | `order_no` | `VARCHAR(32)` | 否 | `无；应用提供` | 全局订单号 |
| 3 | `buyer_id` | `BIGINT` | 否 | `无；应用提供` | 成交买家 |
| 4 | `buyer_dept_id` | `BIGINT` | 否 | `0` | 成交时买家部门 |
| 5 | `settlement_method` | `VARCHAR(16)` | 否 | `无；应用提供` | 本期POINTS |
| 6 | `unit` | `VARCHAR(8)` | 否 | `无；应用提供` | 本期POINT |
| 7 | `total_points` | `BIGINT` | 否 | `无；应用提供` | 成交积分合计 |
| 8 | `completed_time` | `DATETIME(3)` | 否 | `无；应用提供` | 完成时间 |
| 9 | `tenant_id` | `VARCHAR(12)` | 否 | `无；应用提供` | 授权租户 |
| 10 | `create_user` | `BIGINT` | 否 | `0` | 创建人 |
| 11 | `create_dept` | `BIGINT` | 否 | `0` | 创建时部门 |
| 12 | `create_time` | `DATETIME(3)` | 否 | `无；应用提供` | 创建时间 |
| 13 | `update_user` | `BIGINT` | 否 | `0` | 最近修改人 |
| 14 | `update_time` | `DATETIME(3)` | 否 | `无；应用提供` | 最近修改时间 |
| 15 | `status` | `SMALLINT` | 否 | `1` | 业务状态 |
| 16 | `is_deleted` | `SMALLINT` | 否 | `0` | 逻辑删除 |

约束：主键 `id`；所有同服务关联使用 `(tenant_id, id)` 复合外键并禁止级联删除；跨服务引用无数据库外键。

| 索引 | 列序 | 唯一 | 查询/保证 |
| --- | --- | :---: | --- |
| `uq_c_order_tenant_id` | `tenant_id,id` | 是 | 业务唯一性/同租户外键目标 |
| `uq_c_order_no` | `order_no` | 是 | 业务唯一性/同租户外键目标 |
| `ix_c_order_buyer` | `tenant_id,buyer_id,completed_time,id` | 否 | 对应路由过滤与稳定分页；非全局审计列索引 |
| `ix_c_order_admin` | `tenant_id,buyer_dept_id,completed_time,id` | 否 | 对应路由过滤与稳定分页；非全局审计列索引 |

CHECK：`settlement_method = 'POINTS'`；`unit = 'POINT'`；`total_points > 0`；`is_deleted = 0`；`status = 1`；`is_deleted IN (0,1)`；`id > 0`；`CHAR_LENGTH(tenant_id) BETWEEN 1 AND 12`。

### 4.8 `blade_commerce_order_item`：不可变成交快照

生命周期：不可变关系/事实/技术凭据；保留创建主体与时间，不设置可变状态、更新时间或删除位。

| 序号 | 字段 | MySQL类型 | NULL | 默认值 | 说明 |
| ---: | --- | --- | :---: | --- | --- |
| 1 | `id` | `BIGINT` | 否 | `无；应用提供` | 雪花主键 |
| 2 | `order_id` | `BIGINT` | 否 | `无；应用提供` | 所属订单；本期一单一项 |
| 3 | `product_id` | `BIGINT` | 否 | `无；应用提供` | 商品引用 |
| 4 | `sku_id` | `BIGINT` | 否 | `无；应用提供` | 规格引用 |
| 5 | `product_name` | `VARCHAR(200)` | 否 | `无；应用提供` | 成交商品名 |
| 6 | `sku_name` | `VARCHAR(200)` | 否 | `无；应用提供` | 成交规格名 |
| 7 | `sku_code` | `VARCHAR(64)` | 否 | `无；应用提供` | 成交规格编码 |
| 8 | `sale_revision` | `BIGINT` | 否 | `无；应用提供` | 成交条件修订 |
| 9 | `delivery_type` | `VARCHAR(8)` | 否 | `无；应用提供` | 成交交付类型 |
| 10 | `points_price` | `BIGINT` | 否 | `无；应用提供` | 成交单价 |
| 11 | `quantity` | `INT` | 否 | `无；应用提供` | 成交份数 |
| 12 | `total_points` | `BIGINT` | 否 | `无；应用提供` | 成交小计 |
| 13 | `product_asset_id` | `BIGINT` | 是 | `NULL` | FILE成交绑定版本 |
| 14 | `asset_display_name` | `VARCHAR(200)` | 是 | `NULL` | FILE资料名快照 |
| 15 | `tenant_id` | `VARCHAR(12)` | 否 | `无；应用提供` | 授权租户 |
| 16 | `create_user` | `BIGINT` | 否 | `0` | 事实记录主体 |
| 17 | `create_dept` | `BIGINT` | 否 | `0` | 主体发生时部门 |
| 18 | `create_time` | `DATETIME(3)` | 否 | `无；应用提供` | 事实发生时间 |

约束：主键 `id`；所有同服务关联使用 `(tenant_id, id)` 复合外键并禁止级联删除；跨服务引用无数据库外键。

| 索引 | 列序 | 唯一 | 查询/保证 |
| --- | --- | :---: | --- |
| `uq_c_order_item_tenant_id` | `tenant_id,id` | 是 | 业务唯一性/同租户外键目标 |
| `uq_c_order_item_order` | `tenant_id,order_id` | 是 | 业务唯一性/同租户外键目标 |

CHECK：`delivery_type IN ('CARD','FILE')`；`sale_revision >= 1`；`points_price > 0`；`total_points > 0`；`quantity BETWEEN 1 AND 100`；`(delivery_type = 'CARD' AND product_asset_id IS NULL AND asset_display_name IS NULL) OR (delivery_type = 'FILE' AND quantity = 1 AND product_asset_id IS NOT NULL AND asset_display_name IS NOT NULL)`；`id > 0`；`CHAR_LENGTH(tenant_id) BETWEEN 1 AND 12`。

### 4.9 `blade_commerce_card`：加密卡密库存

生命周期：普通租户写模型，完整基础字段。

| 序号 | 字段 | MySQL类型 | NULL | 默认值 | 说明 |
| ---: | --- | --- | :---: | --- | --- |
| 1 | `id` | `BIGINT` | 否 | `无；应用提供` | 雪花主键 |
| 2 | `sku_id` | `BIGINT` | 否 | `无；应用提供` | 目标规格 |
| 3 | `batch_id` | `BIGINT` | 否 | `无；应用提供` | 导入批次 |
| 4 | `ciphertext` | `VARBINARY(1024)` | 否 | `无；应用提供` | nonce与密文；仅内存解密 |
| 5 | `key_version` | `VARCHAR(32)` | 否 | `无；应用提供` | 持久加密密钥版本 |
| 6 | `content_hash` | `CHAR(64)` | 否 | `无；应用提供` | 租户和规格绑定HMAC |
| 7 | `order_item_id` | `BIGINT` | 是 | `NULL` | 已售订单项 |
| 8 | `sold_time` | `DATETIME(3)` | 是 | `NULL` | 出售时间 |
| 9 | `tenant_id` | `VARCHAR(12)` | 否 | `无；应用提供` | 授权租户 |
| 10 | `create_user` | `BIGINT` | 否 | `0` | 创建人 |
| 11 | `create_dept` | `BIGINT` | 否 | `0` | 创建时部门 |
| 12 | `create_time` | `DATETIME(3)` | 否 | `无；应用提供` | 创建时间 |
| 13 | `update_user` | `BIGINT` | 否 | `0` | 最近修改人 |
| 14 | `update_time` | `DATETIME(3)` | 否 | `无；应用提供` | 最近修改时间 |
| 15 | `status` | `SMALLINT` | 否 | `1` | 业务状态 |
| 16 | `is_deleted` | `SMALLINT` | 否 | `0` | 逻辑删除 |

约束：主键 `id`；所有同服务关联使用 `(tenant_id, id)` 复合外键并禁止级联删除；跨服务引用无数据库外键。

| 索引 | 列序 | 唯一 | 查询/保证 |
| --- | --- | :---: | --- |
| `uq_c_card_tenant_id` | `tenant_id,id` | 是 | 业务唯一性/同租户外键目标 |
| `uq_c_card_hash` | `tenant_id,sku_id,content_hash` | 是 | 业务唯一性/同租户外键目标 |
| `ix_c_card_available` | `tenant_id,sku_id,is_deleted,status,id` | 否 | 对应路由过滤与稳定分页；非全局审计列索引 |
| `ix_c_card_batch` | `tenant_id,batch_id,id` | 否 | 对应路由过滤与稳定分页；非全局审计列索引 |

CHECK：`(status = 2 AND order_item_id IS NOT NULL AND sold_time IS NOT NULL) OR (status IN (1,3) AND order_item_id IS NULL AND sold_time IS NULL)`；`is_deleted = 0`；`status IN (1,2,3)`；`is_deleted IN (0,1)`；`id > 0`；`CHAR_LENGTH(tenant_id) BETWEEN 1 AND 12`。

### 4.10 `blade_commerce_asset_entry`：不可变资产账本

生命周期：不可变关系/事实/技术凭据；保留创建主体与时间，不设置可变状态、更新时间或删除位。

| 序号 | 字段 | MySQL类型 | NULL | 默认值 | 说明 |
| ---: | --- | --- | :---: | --- | --- |
| 1 | `id` | `BIGINT` | 否 | `无；应用提供` | 雪花主键 |
| 2 | `account_id` | `BIGINT` | 否 | `无；应用提供` | 资产账户 |
| 3 | `account_revision` | `BIGINT` | 否 | `无；应用提供` | 入账后账户修订 |
| 4 | `delta` | `BIGINT` | 否 | `无；应用提供` | 带符号积分变动 |
| 5 | `before_value` | `BIGINT` | 否 | `无；应用提供` | 变动前积分 |
| 6 | `after_value` | `BIGINT` | 否 | `无；应用提供` | 变动后积分 |
| 7 | `source_type` | `VARCHAR(16)` | 否 | `无；应用提供` | MANUAL/REVERSAL/REDEMPTION |
| 8 | `source_id` | `BIGINT` | 否 | `无；应用提供` | 请求/原条目/订单引用 |
| 9 | `reason` | `VARCHAR(500)` | 否 | `无；应用提供` | 记账原因；不含敏感内容 |
| 10 | `reversal_of_id` | `BIGINT` | 是 | `NULL` | 整笔冲正原手工条目 |
| 11 | `tenant_id` | `VARCHAR(12)` | 否 | `无；应用提供` | 授权租户 |
| 12 | `create_user` | `BIGINT` | 否 | `0` | 事实记录主体 |
| 13 | `create_dept` | `BIGINT` | 否 | `0` | 主体发生时部门 |
| 14 | `create_time` | `DATETIME(3)` | 否 | `无；应用提供` | 事实发生时间 |

约束：主键 `id`；所有同服务关联使用 `(tenant_id, id)` 复合外键并禁止级联删除；跨服务引用无数据库外键。

| 索引 | 列序 | 唯一 | 查询/保证 |
| --- | --- | :---: | --- |
| `uq_c_asset_entry_tenant_id` | `tenant_id,id` | 是 | 业务唯一性/同租户外键目标 |
| `uq_c_asset_entry_revision` | `tenant_id,account_id,account_revision` | 是 | 业务唯一性/同租户外键目标 |
| `uq_c_asset_entry_source` | `tenant_id,account_id,source_type,source_id` | 是 | 业务唯一性/同租户外键目标 |
| `uq_c_asset_entry_reversal` | `tenant_id,reversal_of_id` | 是 | 业务唯一性/同租户外键目标 |

CHECK：`account_revision >= 1`；`delta <> 0`；`before_value >= 0`；`after_value >= 0`；`source_type IN ('MANUAL','REVERSAL','REDEMPTION')`；`(source_type = 'REVERSAL' AND reversal_of_id IS NOT NULL) OR (source_type <> 'REVERSAL' AND reversal_of_id IS NULL)`；`id > 0`；`CHAR_LENGTH(tenant_id) BETWEEN 1 AND 12`。

### 4.11 `blade_commerce_settlement`：不可变结算事实

生命周期：不可变关系/事实/技术凭据；保留创建主体与时间，不设置可变状态、更新时间或删除位。

| 序号 | 字段 | MySQL类型 | NULL | 默认值 | 说明 |
| ---: | --- | --- | :---: | --- | --- |
| 1 | `id` | `BIGINT` | 否 | `无；应用提供` | 雪花主键 |
| 2 | `order_id` | `BIGINT` | 否 | `无；应用提供` | 结算订单 |
| 3 | `method` | `VARCHAR(16)` | 否 | `无；应用提供` | 本期POINTS |
| 4 | `unit` | `VARCHAR(8)` | 否 | `无；应用提供` | 本期POINT |
| 5 | `amount` | `BIGINT` | 否 | `无；应用提供` | 成交分值；非货币 |
| 6 | `asset_entry_id` | `BIGINT` | 否 | `无；应用提供` | 兑换扣分条目 |
| 7 | `tenant_id` | `VARCHAR(12)` | 否 | `无；应用提供` | 授权租户 |
| 8 | `create_user` | `BIGINT` | 否 | `0` | 事实记录主体 |
| 9 | `create_dept` | `BIGINT` | 否 | `0` | 主体发生时部门 |
| 10 | `create_time` | `DATETIME(3)` | 否 | `无；应用提供` | 事实发生时间 |

约束：主键 `id`；所有同服务关联使用 `(tenant_id, id)` 复合外键并禁止级联删除；跨服务引用无数据库外键。

| 索引 | 列序 | 唯一 | 查询/保证 |
| --- | --- | :---: | --- |
| `uq_c_settlement_tenant_id` | `tenant_id,id` | 是 | 业务唯一性/同租户外键目标 |
| `uq_c_settlement_order` | `tenant_id,order_id` | 是 | 业务唯一性/同租户外键目标 |
| `uq_c_settlement_entry` | `tenant_id,asset_entry_id` | 是 | 业务唯一性/同租户外键目标 |

CHECK：`method = 'POINTS'`；`unit = 'POINT'`；`amount > 0`；`id > 0`；`CHAR_LENGTH(tenant_id) BETWEEN 1 AND 12`。

### 4.12 `blade_commerce_entitlement`：成交资料权益

生命周期：普通租户写模型，完整基础字段。

| 序号 | 字段 | MySQL类型 | NULL | 默认值 | 说明 |
| ---: | --- | --- | :---: | --- | --- |
| 1 | `id` | `BIGINT` | 否 | `无；应用提供` | 雪花主键 |
| 2 | `buyer_id` | `BIGINT` | 否 | `无；应用提供` | 权益买家 |
| 3 | `buyer_dept_id` | `BIGINT` | 否 | `0` | 成交时买家部门 |
| 4 | `order_item_id` | `BIGINT` | 否 | `无；应用提供` | 成交订单项 |
| 5 | `product_asset_id` | `BIGINT` | 否 | `无；应用提供` | 不可变资料绑定版本 |
| 6 | `tenant_id` | `VARCHAR(12)` | 否 | `无；应用提供` | 授权租户 |
| 7 | `create_user` | `BIGINT` | 否 | `0` | 创建人 |
| 8 | `create_dept` | `BIGINT` | 否 | `0` | 创建时部门 |
| 9 | `create_time` | `DATETIME(3)` | 否 | `无；应用提供` | 创建时间 |
| 10 | `update_user` | `BIGINT` | 否 | `0` | 最近修改人 |
| 11 | `update_time` | `DATETIME(3)` | 否 | `无；应用提供` | 最近修改时间 |
| 12 | `status` | `SMALLINT` | 否 | `1` | 业务状态 |
| 13 | `is_deleted` | `SMALLINT` | 否 | `0` | 逻辑删除 |

约束：主键 `id`；所有同服务关联使用 `(tenant_id, id)` 复合外键并禁止级联删除；跨服务引用无数据库外键。

| 索引 | 列序 | 唯一 | 查询/保证 |
| --- | --- | :---: | --- |
| `uq_c_entitlement_tenant_id` | `tenant_id,id` | 是 | 业务唯一性/同租户外键目标 |
| `uq_c_entitlement_item` | `tenant_id,order_item_id` | 是 | 业务唯一性/同租户外键目标 |
| `ix_c_entitlement_buyer` | `tenant_id,buyer_id,status,id` | 否 | 对应路由过滤与稳定分页；非全局审计列索引 |

CHECK：`is_deleted = 0`；`status = 1`；`is_deleted IN (0,1)`；`id > 0`；`CHAR_LENGTH(tenant_id) BETWEEN 1 AND 12`。

### 4.13 `blade_commerce_delivery`：不可变逐份交付事实

生命周期：不可变关系/事实/技术凭据；保留创建主体与时间，不设置可变状态、更新时间或删除位。

| 序号 | 字段 | MySQL类型 | NULL | 默认值 | 说明 |
| ---: | --- | --- | :---: | --- | --- |
| 1 | `id` | `BIGINT` | 否 | `无；应用提供` | 雪花主键 |
| 2 | `order_item_id` | `BIGINT` | 否 | `无；应用提供` | 成交订单项 |
| 3 | `unit_no` | `INT` | 否 | `无；应用提供` | 从1开始份序号 |
| 4 | `delivery_type` | `VARCHAR(8)` | 否 | `无；应用提供` | CARD或FILE |
| 5 | `card_id` | `BIGINT` | 是 | `NULL` | 卡密引用 |
| 6 | `entitlement_id` | `BIGINT` | 是 | `NULL` | 资料权益引用 |
| 7 | `tenant_id` | `VARCHAR(12)` | 否 | `无；应用提供` | 授权租户 |
| 8 | `create_user` | `BIGINT` | 否 | `0` | 事实记录主体 |
| 9 | `create_dept` | `BIGINT` | 否 | `0` | 主体发生时部门 |
| 10 | `create_time` | `DATETIME(3)` | 否 | `无；应用提供` | 事实发生时间 |

约束：主键 `id`；所有同服务关联使用 `(tenant_id, id)` 复合外键并禁止级联删除；跨服务引用无数据库外键。

| 索引 | 列序 | 唯一 | 查询/保证 |
| --- | --- | :---: | --- |
| `uq_c_delivery_tenant_id` | `tenant_id,id` | 是 | 业务唯一性/同租户外键目标 |
| `uq_c_delivery_unit` | `tenant_id,order_item_id,unit_no` | 是 | 业务唯一性/同租户外键目标 |
| `uq_c_delivery_card` | `tenant_id,card_id` | 是 | 业务唯一性/同租户外键目标 |
| `uq_c_delivery_entitlement` | `tenant_id,entitlement_id` | 是 | 业务唯一性/同租户外键目标 |

CHECK：`unit_no BETWEEN 1 AND 100`；`(delivery_type = 'CARD' AND card_id IS NOT NULL AND entitlement_id IS NULL) OR (delivery_type = 'FILE' AND unit_no = 1 AND card_id IS NULL AND entitlement_id IS NOT NULL)`；`id > 0`；`CHAR_LENGTH(tenant_id) BETWEEN 1 AND 12`。

### 4.14 `blade_commerce_request`：成功业务幂等凭据

生命周期：不可变关系/事实/技术凭据；保留创建主体与时间，不设置可变状态、更新时间或删除位。

| 序号 | 字段 | MySQL类型 | NULL | 默认值 | 说明 |
| ---: | --- | --- | :---: | --- | --- |
| 1 | `id` | `BIGINT` | 否 | `无；应用提供` | 雪花主键 |
| 2 | `actor_id` | `BIGINT` | 否 | `无；应用提供` | 授权操作者 |
| 3 | `operation` | `VARCHAR(32)` | 否 | `无；应用提供` | 固定业务操作名 |
| 4 | `request_id` | `VARCHAR(64)` | 否 | `无；应用提供` | 客户端确认请求号 |
| 5 | `params_digest` | `CHAR(64)` | 否 | `无；应用提供` | 规范参数SHA256或卡密HMAC |
| 6 | `result_type` | `VARCHAR(16)` | 否 | `无；应用提供` | ORDER/ENTRY/BATCH |
| 7 | `result_id` | `BIGINT` | 否 | `无；应用提供` | 原成功结果引用 |
| 8 | `tenant_id` | `VARCHAR(12)` | 否 | `无；应用提供` | 授权租户 |
| 9 | `create_user` | `BIGINT` | 否 | `0` | 事实记录主体 |
| 10 | `create_dept` | `BIGINT` | 否 | `0` | 主体发生时部门 |
| 11 | `create_time` | `DATETIME(3)` | 否 | `无；应用提供` | 事实发生时间 |

约束：主键 `id`；所有同服务关联使用 `(tenant_id, id)` 复合外键并禁止级联删除；跨服务引用无数据库外键。

| 索引 | 列序 | 唯一 | 查询/保证 |
| --- | --- | :---: | --- |
| `uq_c_request_tenant_id` | `tenant_id,id` | 是 | 业务唯一性/同租户外键目标 |
| `uq_c_request_key` | `tenant_id,actor_id,operation,request_id` | 是 | 业务唯一性/同租户外键目标 |

CHECK：`operation IN ('REDEEM','ADJUST','REVERSE','IMPORT_CARDS')`；`result_type IN ('ORDER','ENTRY','BATCH')`；`actor_id > 0`；`result_id > 0`；`id > 0`；`CHAR_LENGTH(tenant_id) BETWEEN 1 AND 12`。

### 4.15 状态、编码与唯一性补充

编码与请求号大小写敏感，utf8mb4_bin无大小写折叠；服务端编码仅ASCII且去除/拒绝首尾空白后验证格式，避免VARCHAR尾空格比较差异。商品和SKU编码在逻辑删除后仍永久占用，唯一键不含is_deleted。普通名称不承担业务唯一性。

卡密content_hash是独立密钥HMAC-SHA256小写hex，租户/SKU归属参与摘要；已售卡也占用。密文为nonce+ciphertext+tag，最多540字节，VARBINARY(1024)提供格式余量；禁止以可逆密文或裸SHA替代盲索引。key_version对应受控持久密钥环，密钥不入表。

可空UNIQUE(tenant,reversal_of_id)、(tenant,card_id)、(tenant,entitlement_id)利用MySQL多个NULL的语义：非对应类型可多条NULL，同一非NULL引用最多一次。03必须在真实MySQL分别验证NULL和非NULL竞争，不能依赖SQLite替代。

账户lock_version是记账修订（初始0，每次资产变动+1），state_revision是冻结状态CAS（初始1，仅状态变动+1）。SKU lock_version是编辑CAS，sale_revision是成交条件修订。资料version是SKU内不可变绑定版本。四种修订不共用语义。

## 5. 数据访问与业务不变量

### 5.1 查询、写入与索引

普通路径默认tenant_id与is_deleted=0，后台叠加明确DataScope，买家叠加owner/buyer。Raw/Exec/Table/JOIN/锁定SQL每个别名分别加租户，JOIN账本和账户不能只过滤账本。不可变表无is_deleted，按父对象生命周期和主体授权。主键命中后仍校验租户及父对象状态。

普通更新白名单禁止id/tenant/create_*变更，刷新真实update_user/update_time；从数据库加载后不得Save保留旧操作者。GORM创建/更新选择列要明确包含合法零值，不能仅凭AuditPlugin认为状态与创建信息被保护。对于只含创建字段的不可变模型，不挂可变元数据更新入口。系统任务主体0须显式标识；核心积分变动只允许真实授权操作者。

商品列表匹配shop复合索引；买家订单按buyer索引稳定排序；后台订单按部门和时间过滤；库存按available索引按id行锁。仅keyword中缀查询不承诺走索引，规模增加后依实测设计搜索；未为每个审计字段机械建单列索引。同租户ID唯一索引服务于复合FK，并非业务审计索引。

### 5.2 跨表一致性与事务

| 不变量 | 数据库兜底 | 服务事务保证 |
| --- | --- | --- |
| 账户唯一且不负 | owner唯一、available>=0 | 余额条件更新与影响行数、溢出检查 |
| 每次变动一条账本 | account_revision和来源唯一 | before=旧available、after=before+delta、revision=旧+1，最终链与账户一致 |
| 手工整笔冲正一次 | reversal引用可空唯一 | 仅MANUAL且反向全额，同账户同租户，不负余额 |
| 一单一项一结算 | order_id唯一、entry_id唯一 | item.total=quantity*price=order.total=settlement.amount=-兑换delta |
| 卡密不重复交付 | delivery.card唯一、份序唯一 | 卡密状态与item绑定条件更新，同SKU数量足额 |
| FILE版本与本人权益 | item唯一、资料版本唯一、复合FK | buyer/订单/资料版本同事务固定 |
| 同业务请求仅一次 | tenant/actor/operation/request唯一 | 同规范摘要回原结果，变参拒绝，失败整体回滚 |

加减乘法在应用内使用检查运算，不让CHECK中的可能溢出表达式替代错误处理。不可变记录不开放通用修改，数据库应用用户权限应限制DDL且不允许额外后台脚本改账。详细锁序、READ COMMITTED及并发唯一键冲突恢复见[详细设计](DESIGN-REQ-2026-024-commerce-points.md#4-核心流程设计)。无Redis锁依赖，无事务内RPC/OSS/邮件。

## 6. 迁移设计

### 6.1 版本分配与步骤

A批次观察最新迁移为000019，不占用000020。03实施前重新读取deploy/sql/migrations最大版本，使用下一空闲版本，不修改历史文件或校验和。A设计SQL不含迁移记录，不会被部署器自动扫描。

1. 在维护窗口核实真实MySQL版本、sql_mode严格模式、字符集及新表名无冲突；对已有库备份并保存原迁移表和schema。若存在同名历史表，比较结构/NULL/重复数据并人工确认来源，不覆盖、不猜测归属。
2. 03同步写模型、deploy/sql/01_schema.sql及一个新版本增量迁移，按本设计依赖顺序建表；所有INSERT显式列名。新表不涉及旧NULL收紧、旧唯一键或历史资产回填。
3. 在隔离真实MySQL分别执行空库全量初始化与已有基线库增量升级，比较information_schema列序、类型、DATETIME精度、默认值、NULL、collation、CHECK/FK/索引和SHOW CREATE TABLE。
4. 验证校验和与二次启动幂等。当前pkg/migration尚无跨进程迁移锁或部分DDL受控完成接口，03必须采用单一部署迁移执行者并交付恢复流程，不能让服务多副本竞相迁移。设计SQL故意不用IF NOT EXISTS掩盖结构漂移；部署重复执行由版本化迁移器负责，不直接反复运行原CREATE脚本。
5. 所有结构验证及失败恢复通过后，先迁移再发布新代码，最后开放Commerce。禁止请求期间AutoMigrate/DDL。

新表DDL只取得建表和元数据锁，不预期大表回填；持续时间在03实测，当前不估算。Resource另有升级迁移，不混入旧迁移文件。

### 6.2 失败恢复与数据保留

MySQL多条DDL不承诺整体事务回滚。若中途失败，先关闭Commerce并确认无新业务写入：03恢复操作检查所有已创建表与设计是否完全一致，逐表执行尚未完成的CREATE，完整验证后通过迁移器既定受控流程登记该版本及原校验和；不得手工假装整个脚本已成功。若迁移器不提供受控完成登记，03需增加明确恢复工具/操作说明，不改旧迁移或在未知结构上盲目重跑。

只在明确隔离、空的新测试库才可重建测试数据库；已有业务库不DROP Commerce表。发布回退只关闭入口/回退代码，资产、账本、密钥与权益全部保留。增量后已有业务记录时不downgrade删除表；下一版本前向修复。18补充备份恢复、迁移中断演练和保留周期的运维交接证据。

### 6.3 初始化与历史数据

无历史回填，无生产用户积分初始化，无随机默认租户，无默认管理员归属。03/11只添加必要菜单/字典种子；测试积分由隔离测试数据按正式调账路径生成，并标记测试前缀与来源。账本/请求凭据与订单长期共同保留，不由普通清理任务按TTL删除。

## 7. 数据归属与敏感数据

| 字段/数据 | 存储 | 响应 | 日志 |
| --- | --- | --- | --- |
| ciphertext/key_version/content_hash | 密文/版本/HMAC | 管理和普通订单均禁止 | 禁止内容或hash |
| 卡密contents请求 | 仅内存处理后立即释放 | 预览仅安全行号；本人主动取卡可见 | 请求体必须排除 |
| 资料附件/对象版本 | 引用与摘要 | 买家不返回对象Key；只按权益签名 | 签名查询串禁止 |
| owner/buyer/actor与部门 | 雪花ID与发生时快照 | 必要字段字符串 | 有限结构化主体引用 |
| 积分/账本原因 | 整数/限定文本 | 按角色和本人授权 | 禁止自由回显可能含敏感内容的原因 |

tenant_id无数据库默认值。服务端上下文决定创建归属，实体携带不一致租户则拒绝；管理员也不能跨经营租户写入。FK保证同租户结构关联，调用服务承担身份和业务授权。

## 8. 测试与验证

A只执行静态字典/ER/DDL一致性检查，未启动MySQL或执行DDL。以下由03/18及功能票执行并记录独立证据：

- 真实MySQL两条初始化路径、重复迁移、失败恢复、版本校验和保护。
- 正常/NULL/非法枚举/负积分/重复业务键/跨租户外键写入的数据库结果。
- 创建字段篡改、Save保留旧操作者、零值写入、普通逻辑删除过滤和同表JOIN隔离。
- 最后积分、最后库存、同号并发、冲正竞争、卡密解密故障及任意写入失败全部回滚。
- 使用EXPLAIN及锁等待观测验证实际查询索引；数据量和耗时在执行环境记录，不伪造性能结论。

完整正式验收用例见[测试文档](../test/TEST-REQ-2026-024-commerce-points.md)，26项均未执行；B/C/D已执行的工程检查独立记录于[D交接及证据](../../../go-blade/docs/database/commerce-points-d.md)，不作为正式页面用例通过。

## 9. 风险、评审与变更

CHECK支持、复合FK与NULL唯一行为须实测；跨列冗余归属和账本等式由事务实现；现有插件不构成完整写入保障。A基线可供03实施，人工数据库/技术/测试评审待指定，未宣称迁移通过。

| 日期 | 版本 | 变更 | 编制人 |
| --- | --- | --- | --- |
| 2026-11-17 | 0.1 | 冻结14表字典、ER、完整DDL、唯一约束、主体、状态和恢复要求 | Codex |
| 2026-11-18 | 0.2 | 记录000020–000022实施与隔离MySQL双初始化/幂等证据；正式部署仍待18 | Codex |
