# Commerce 充值优惠码数据库设计文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 模块/实体 | Commerce 充值优惠码（活动、批次、码实例、使用记录与充值订单扩展） |
| 设计编号 | DB-REQ-2026-041 |
| 文档版本 | 0.2 |
| 关联需求 | [REQ-2026-041](../requirements/REQ-2026-041-commerce-recharge-promo.md) |
| 关联详细设计 | [DESIGN-REQ-2026-041](../design/DESIGN-REQ-2026-041-commerce-recharge-promo.md) |
| 关联测试 | [TEST-REQ-2026-041](../test/TEST-REQ-2026-041-commerce-recharge-promo.md) |
| 目标版本/迭代 | go-blade PostgreSQL `000019_commerce_recharge_promo` |
| 文档状态 | 开发中 |
| 设计负责人 | Antigravity |
| 评审人 | 后端 / 数据库 / 测试（待指定） |
| 最后更新日期 | 2026-12-05 |

---

## 2. 设计摘要与数据归属

### 2.1 设计摘要

- **设计目标**：为 `services/commerce` 建立与资金主链路强一致、支持“活动 → 批次 → 码实例 → 使用记录”四层结构的 PostgreSQL 持久化模型，用统一属性代替发码形态硬编码，并在数据库层面通过 `CHECK`、复合外键与部分唯一索引守住资金恒等式、防超发及单买家防占坑不变式。
- **变更范围**：新增 4 张租户业务/事实表，扩展 `blade_commerce_recharge_order`（含存量历史回填），并在 `blade_menu` 插入管理入口与 4 个精确权限动作种子。
- **范围外**：不修改 `services/auth` 表，不修改 `blade_commerce_card` 或 `blade_commerce_asset_entry`（充值优惠不引入新的积分账本 `source_type`，到账仍走 `RECHARGE`）。

### 2.2 数据归属

| 实体/表 | 归属 | 隔离键 | 上下文来源 | 说明 |
| --- | --- | --- | --- | --- |
| `blade_commerce_promo_campaign` | 租户业务表 | `tenant_id` | 服务端 `COMMERCE_FIXED` + `BladeClaims` | 活动规则与全局预算 |
| `blade_commerce_promo_batch` | 租户业务表 | `tenant_id` | 服务端业务上下文 | 发码批次与幂等记录 |
| `blade_commerce_promo_code` | 租户业务表 | `tenant_id` | 服务端业务上下文 | 统一属性码实例与单码配额 |
| `blade_commerce_promo_usage` | 租户事实表 | `tenant_id` | 服务端事务上下文 | 预占/核销/释放/迟到事实 |
| `blade_commerce_recharge_order` | 租户业务表 | `tenant_id` | 服务端事务上下文 | 新增优惠快照列（`amount_fen` 语义不变） |

### 2.3 变更清单

| 表名 | 作用 | 变更类型 | 租户级 | 说明 |
| --- | --- | --- | :---: | --- |
| `blade_commerce_promo_campaign` | 优惠活动规则 | 新增 | 是 | 4 玩法、门槛、`min_payable_fen`、总预算、状态 |
| `blade_commerce_promo_batch` | 发码批次 | 新增 | 是 | 来源标签、创建模式、批次幂等、整批作废 |
| `blade_commerce_promo_code` | 优惠码实例 | 新增 | 是 | 规范码唯一、单码次数/单人限次/有效期 |
| `blade_commerce_promo_usage` | 使用与预占流水 | 新增 | 是 | 四态迁移、活跃预占部分唯一索引、优惠快照 |
| `blade_commerce_recharge_order` | 充值订单 | 修改 | 是 | 增加原价、立减、优惠加赠、usage 引用与恒等式 |
| `blade_menu` | 菜单权限种子 | 数据插入 | 否 | 新增菜单 `1420` 及 4 个动作 `1421`–`1424` |

---

## 3. 数据模型

### 3.1 实体关系图

~~~mermaid
erDiagram
    PROMO_CAMPAIGN ||--o{ PROMO_BATCH : "contains"
    PROMO_CAMPAIGN ||--o{ PROMO_CODE : "defines"
    PROMO_BATCH ||--o{ PROMO_CODE : "issues"
    PROMO_CODE ||--o{ PROMO_USAGE : "redeems"
    PROMO_CAMPAIGN ||--o{ PROMO_USAGE : "tracks"
    PROMO_USAGE ||--o| RECHARGE_ORDER : "applies_to"

    PROMO_CAMPAIGN {
        bigint id PK
        varchar benefit_type
        bigint min_payable_fen
        bigint total_quota
        varchar campaign_state
        varchar tenant_id
    }
    PROMO_BATCH {
        bigint id PK
        bigint campaign_id FK
        varchar create_mode
        varchar request_id
        varchar batch_state
        varchar tenant_id
    }
    PROMO_CODE {
        bigint id PK
        bigint campaign_id FK
        bigint batch_id FK
        varchar normalized_code
        integer max_uses
        varchar code_state
        varchar tenant_id
    }
    PROMO_USAGE {
        bigint id PK
        bigint code_id FK
        bigint user_id
        varchar biz_ref_id
        varchar state
        varchar tenant_id
    }
    RECHARGE_ORDER {
        bigint id PK
        bigint original_amount_fen
        bigint discount_amount_fen
        bigint amount_fen
        bigint promo_bonus_points
        bigint promo_usage_id FK
        varchar tenant_id
    }
~~~

---

## 4. 表结构设计

> 所有新增表均严格遵守 `go-blade/AGENTS.md §3.5`：使用 PostgreSQL、`blade_` 前缀、小写下划线、应用侧雪花 `BIGINT` 主键、UTC `timestamp(3) without time zone`，列顺序为 `id → 核心业务字段 → tenant_id → 基础元数据（create_user, create_dept, create_time, update_user, update_time, status, is_deleted）`。

### 4.1 `blade_commerce_promo_campaign` 表

- 中文名称：充值优惠活动规则表
- 表职责：定义优惠玩法、门槛、最低实付保护、活动预算、每人限次与有效期

#### 4.1.1 字段

| 序号 | 字段 | 类型 | 可空 | 默认值 | 说明 |
| ---: | --- | --- | :---: | --- | --- |
| 1 | `id` | `bigint` | 否 | 无 | 雪花主键 |
| 2 | `scene` | `varchar(16)` (`C`) | 否 | `'RECHARGE'` | 适用场景（首期固定 `RECHARGE`） |
| 3 | `name` | `varchar(100)` | 否 | 无 | 活动名称 |
| 4 | `benefit_type` | `varchar(24)` (`C`) | 否 | 无 | `CASH_OFF` / `CASH_DISCOUNT` / `BONUS_POINTS_FIXED` / `BONUS_POINTS_PCT` |
| 5 | `apply_pricing_mode` | `varchar(16)` (`C`) | 否 | `'ALL'` | `ALL` / `PACKAGE` / `CUSTOM` |
| 6 | `discount_fen` | `bigint` | 否 | `0` | 满减金额（分） |
| 7 | `discount_bps` | `integer` | 否 | `0` | 实付折扣万分比（如 85 折为 `8500`） |
| 8 | `max_discount_fen` | `bigint` | 否 | `0` | 折扣封顶减免（分；`0` 不封顶） |
| 9 | `bonus_points` | `bigint` | 否 | `0` | 固定额外加赠积分 |
| 10 | `bonus_bps` | `integer` | 否 | `0` | 比例额外加赠万分比（如 20% 为 `2000`） |
| 11 | `max_bonus_points` | `bigint` | 否 | `0` | 比例加赠封顶积分（`0` 不封顶） |
| 12 | `min_order_amount_fen` | `bigint` | 否 | `0` | 最低充值原价门槛（分） |
| 13 | `min_payable_fen` | `bigint` | 否 | `100` | 最低实付限制（分，运营可配，`>= 1`） |
| 14 | `allow_stack_tier_bonus` | `boolean` | 否 | `true` | 是否允许叠加自定义阶梯加赠 |
| 15 | `allow_epay` | `boolean` | 否 | `true` | 是否允许易支付通道使用 |
| 16 | `total_quota` | `integer` | 否 | `0` | 活动总可用名额（`0` 不限） |
| 17 | `reserved_count` | `integer` | 否 | `0` | 支付中预占计数 |
| 18 | `used_count` | `integer` | 否 | `0` | 正常核销计数 |
| 19 | `late_committed_count` | `integer` | 否 | `0` | 释放后迟到实收计数（独立统计） |
| 20 | `per_user_limit` | `integer` | 否 | `1` | 单用户限用次数（`0` 不限） |
| 21 | `valid_from` | `timestamp(3) without time zone` | 否 | 无 | 生效开始时间（UTC） |
| 22 | `valid_to` | `timestamp(3) without time zone` | 否 | 无 | 生效结束时间（UTC） |
| 23 | `campaign_state` | `varchar(16)` (`C`) | 否 | `'DRAFT'` | `DRAFT` / `ACTIVE` / `PAUSED` / `ENDED` |
| 24 | `lock_version` | `bigint` | 否 | `1` | 编辑乐观锁版本号 |
| 25 | `tenant_id` | `varchar(12)` (`C`) | 否 | 无 | 租户编号 |
| 26–32 | 基础元数据 | 同 §3.5 规范 | 否 | 标准 | `create_user`, `create_dept`, `create_time`, `update_user`, `update_time`, `status`（`1/2`）, `is_deleted`（`0/1`） |

#### 4.1.2 约束与索引

- `UNIQUE (tenant_id, id)`
- `CHECK (scene IN ('RECHARGE'))`
- `CHECK (benefit_type IN ('CASH_OFF','CASH_DISCOUNT','BONUS_POINTS_FIXED','BONUS_POINTS_PCT'))`
- `CHECK (apply_pricing_mode IN ('ALL','PACKAGE','CUSTOM'))`
- `CHECK (min_order_amount_fen >= 0 AND min_payable_fen >= 1 AND min_payable_fen <= 100000000)`
- `CHECK (valid_to > valid_from)`
- 玩法参数互斥检查：`CASH_OFF -> discount_fen > 0 AND discount_bps = 0 AND bonus_points = 0 AND bonus_bps = 0`；`CASH_DISCOUNT -> discount_bps BETWEEN 1 AND 9999 AND max_discount_fen >= 0 AND discount_fen = 0 AND bonus_points = 0 AND bonus_bps = 0`；`BONUS_POINTS_FIXED -> bonus_points > 0 AND discount_fen = 0 AND discount_bps = 0 AND bonus_bps = 0`；`BONUS_POINTS_PCT -> bonus_bps BETWEEN 1 AND 100000 AND max_bonus_points >= 0 AND discount_fen = 0 AND discount_bps = 0 AND bonus_points = 0`。
- 配额约束：`CHECK (total_quota >= 0 AND reserved_count >= 0 AND used_count >= 0 AND late_committed_count >= 0 AND (total_quota = 0 OR reserved_count + used_count <= total_quota))`
- 索引：`ix_c_promo_campaign_list (tenant_id, is_deleted, campaign_state, valid_to DESC, id DESC)`

---

### 4.2 `blade_commerce_promo_batch` 表

- 中文名称：优惠码生成批次表
- 字段（`id` → `campaign_id`, `source_name`, `create_mode`, `code_prefix`, `code_count`, `request_id`, `batch_state` → `tenant_id` → 基础元数据）：
  - `create_mode`：`CHECK (create_mode IN ('CUSTOM','GENERATED'))`
  - `code_count`：`integer NOT NULL CHECK (code_count BETWEEN 1 AND 5000)`
  - `request_id`：`varchar(128) COLLATE "C" NOT NULL CHECK (request_id ~ '^[A-Za-z0-9_-]{16,128}$')`
  - `batch_state`：`varchar(16) COLLATE "C" NOT NULL DEFAULT 'ACTIVE' CHECK (batch_state IN ('ACTIVE','REVOKED'))`
- 约束与索引：
  - `UNIQUE (tenant_id, id)`
  - `UNIQUE (tenant_id, campaign_id, request_id)`（批量生成幂等）
  - `FOREIGN KEY (tenant_id, campaign_id) REFERENCES blade_commerce_promo_campaign (tenant_id, id)`
  - `ix_c_promo_batch_campaign (tenant_id, campaign_id, create_time DESC, id DESC)`

---

### 4.3 `blade_commerce_promo_code` 表

- 中文名称：优惠码实例表（统一承载口令码与批量唯一码）
- 字段（`id` → `campaign_id`, `batch_id`, `normalized_code`, `display_code`, `max_uses`, `per_user_limit`, `reserved_count`, `used_count`, `late_committed_count`, `expires_at`, `code_state` → `tenant_id` → 基础元数据）：
  - `normalized_code`：`varchar(32) COLLATE "C" NOT NULL`
  - `display_code`：`varchar(40) COLLATE "C" NOT NULL`
  - `max_uses`：`integer NOT NULL CHECK (max_uses >= 0)`（`0` 不限）
  - `per_user_limit`：`integer`（可空；非空时 `>= 0`，空值继承活动配置）
  - `expires_at`：`timestamp(3) without time zone`（可空；非空时与活动 `valid_to` 取更早者）
  - `code_state`：`varchar(16) COLLATE "C" NOT NULL DEFAULT 'ACTIVE' CHECK (code_state IN ('ACTIVE','REVOKED'))`
- 约束与索引：
  - `UNIQUE (tenant_id, id)`
  - `UNIQUE (tenant_id, normalized_code)`（租户内码唯一）
  - `FOREIGN KEY (tenant_id, campaign_id) REFERENCES blade_commerce_promo_campaign (tenant_id, id)`
  - `FOREIGN KEY (tenant_id, batch_id) REFERENCES blade_commerce_promo_batch (tenant_id, id)`
  - `CHECK (reserved_count >= 0 AND used_count >= 0 AND late_committed_count >= 0 AND (max_uses = 0 OR reserved_count + used_count <= max_uses))`
  - 索引：`ix_c_promo_code_campaign (tenant_id, campaign_id, code_state, id DESC)`、`ix_c_promo_code_batch (tenant_id, batch_id, id DESC)`

---

### 4.4 `blade_commerce_promo_usage` 表

- 中文名称：优惠码使用与预占事实表
- 字段（`id` → `scene`, `campaign_id`, `batch_id`, `code_id`, `user_id`, `biz_ref_type`, `biz_ref_id`, `state`, `original_amount_fen`, `discount_amount_fen`, `payable_amount_fen`, `promo_bonus_points`, `benefit_snapshot_json`, `release_reason`, `reserved_at`, `committed_at`, `released_at` → `tenant_id` → `create_time`, `update_time`）：
  - 注：不可变/状态机事实表，保留 `create_time` 与 `update_time`（`TIMESTAMP(3)`）。
  - `biz_ref_type`：`varchar(24) COLLATE "C" NOT NULL DEFAULT 'RECHARGE_ORDER'`
  - `biz_ref_id`：`bigint NOT NULL CHECK (biz_ref_id > 0)`
  - `state`：`varchar(16) COLLATE "C" NOT NULL DEFAULT 'RESERVED' CHECK (state IN ('RESERVED','COMMITTED','RELEASED','LATE_COMMITTED'))`
  - `payable_amount_fen`：`bigint NOT NULL CHECK (payable_amount_fen > 0)`
  - `original_amount_fen`：`bigint NOT NULL CHECK (original_amount_fen = payable_amount_fen + discount_amount_fen)`
  - `discount_amount_fen`：`bigint NOT NULL DEFAULT 0 CHECK (discount_amount_fen >= 0)`
  - `promo_bonus_points`：`bigint NOT NULL DEFAULT 0 CHECK (promo_bonus_points >= 0)`
- 约束与索引：
  - `UNIQUE (tenant_id, id)`
  - `UNIQUE (tenant_id, biz_ref_type, biz_ref_id)`（单业务单最多绑定 1 条使用记录）
  - **部分唯一索引**：`CREATE UNIQUE INDEX uk_c_promo_usage_active_reserve ON blade_commerce_promo_usage (tenant_id, user_id, scene) WHERE state = 'RESERVED';`（单买家单场景同时最多 1 笔未支付活跃预占）
  - 双向时间约束：`CHECK ((state IN ('COMMITTED','LATE_COMMITTED')) = (committed_at IS NOT NULL))`、`CHECK ((state IN ('RELEASED','LATE_COMMITTED')) = (released_at IS NOT NULL))`
  - 外键：`FOREIGN KEY (tenant_id, code_id) REFERENCES blade_commerce_promo_code (tenant_id, id)`、`FOREIGN KEY (tenant_id, campaign_id) REFERENCES blade_commerce_promo_campaign (tenant_id, id)`
  - 索引：`ix_c_promo_usage_user_campaign (tenant_id, campaign_id, user_id, state)`、`ix_c_promo_usage_code_user (tenant_id, code_id, user_id, state)`、`ix_c_promo_usage_list (tenant_id, campaign_id, state, reserved_at DESC, id DESC)`

---

### 4.5 已有表变更（`blade_commerce_recharge_order`）

| 变更 | 对象 | 变更前 | 变更后 | 数据影响 |
| --- | --- | --- | --- | --- |
| 新增列 | `original_amount_fen` | 无 | `bigint NOT NULL` | 历史行按 `amount_fen` 回填后再设 `NOT NULL` |
| 新增列 | `discount_amount_fen` | 无 | `bigint NOT NULL DEFAULT 0 CHECK (discount_amount_fen >= 0)` | 历史行默认 `0` |
| 新增列 | `promo_bonus_points` | 无 | `bigint NOT NULL DEFAULT 0 CHECK (promo_bonus_points >= 0)` | 历史行默认 `0` |
| 新增列 | `promo_usage_id` | 无 | `bigint` 可空，复合外键指向 `blade_commerce_promo_usage(tenant_id, id)` | 历史行 `NULL` |
| 新增列 | `promo_code_snapshot` | 无 | `varchar(40) COLLATE "C" NOT NULL DEFAULT ''` | 历史行 `''` |
| 替换约束 | 资金与加赠检查 | `bonus_points < points` | `original_amount_fen = amount_fen + discount_amount_fen`；`bonus_points + promo_bonus_points < points`；`(promo_usage_id IS NULL) = (promo_code_snapshot = '')` | 存量固定/自定义订单完全满足 |

---

## 5. 数据访问与并发控制

- **固定加锁顺序（防死锁）**：
  - 下单预占：`blade_commerce_asset_account` → `blade_commerce_promo_campaign` → `blade_commerce_promo_code` → `blade_commerce_recharge_package / custom_recharge_policy`
  - 核销 / 取消 / 超时释放：`blade_commerce_recharge_order` → `blade_commerce_payment_order` → `blade_commerce_promo_usage` → `blade_commerce_promo_campaign` → `blade_commerce_promo_code`
- **原子条件更新**：下单更新活动与码预占计数时必须带剩余额度谓词（如 `(total_quota = 0 OR reserved_count + used_count < total_quota)`），受影响行数必须等于 `1`。
- **迟到实收保护**：`late_committed_count` 不计入配额上限 CHECK 约束，确保释放后的迟到实收通知恒能完成事务提交。

---

## 6. 迁移设计与发布顺序

- **迁移文件**：`deploy/sql/postgresql/migrations/000019_commerce_recharge_promo.up.sql`（基线版本 `000018`），同步更新 `services/commerce/internal/schema/postgres_manifest.json`。
- **升级步骤**：
  1. 创建 4 张新表及部分唯一索引。
  2. 为 `blade_commerce_recharge_order` 添加临时可空列 `original_amount_fen` 及其余新增列；执行 `UPDATE blade_commerce_recharge_order SET original_amount_fen = amount_fen WHERE original_amount_fen IS NULL;`；将 `original_amount_fen` 设为 `NOT NULL` 并切换 CHECK/FK 约束。
  3. 幂等插入 `blade_menu`（`1123598815738681420`–`1424`）。
- **权限与回滚**：
  - 迁移后向 Commerce 数据库服务角色授予 4 张新表 `SELECT, INSERT, UPDATE` 权限（不授 `DELETE`）。
  - 迁移仅增表、加列及回填安全默认值，不破坏 `000018` 旧版兼容；回退应用时只需保持总开关关闭并回滚应用镜像，保留数据库已产生使用记录与新表。

---

## 7. 敏感字段与验证清单

- `display_code` 仅在授权运营接口和导出流返回，不写入网关审计请求/响应体或结构化日志。
- 验证项（归属 `BE-01` 与 `TEST-REQ-2026-041`）：
  - [x] 真实 PostgreSQL 18.7 空库执行 `000001`–`000019` 与存量 `000018 -> 000019` 升级后，`postgres_manifest.json` 校验摘要完全一致（已在 `go-blade` `BE-01` 集成测试通过）。
  - [x] 同买家并发双活跃预占被部分唯一索引拒绝；`original_amount_fen != amount_fen + discount_amount_fen` 或 `min_payable_fen = 0` 被 CHECK 拒绝（已在 `go-blade` `BE-01`/`BE-04` PostgreSQL 集成测试通过）。
  - [ ] 菜单 `1123598815738681420`–`1424` 在目标环境角色授权树勾选与页面权限端到端生效（待执行 [TEST-REQ-2026-041](../test/TEST-REQ-2026-041-commerce-recharge-promo.md) `TC-010` 人工验收）。

---

## 8. 变更记录

| 日期 | 版本 | 变更内容 | 原因 | 影响 | 修改人 |
| --- | --- | --- | --- | --- | --- |
| 2026-12-05 | 0.1 | 初稿 | 定义 `000019_commerce_recharge_promo` 数据库表结构与约束 | Commerce、System | Antigravity |
| 2026-12-05 | 0.2 | 状态更新为「开发中」，关联 `TEST-REQ-2026-041` 并同步 PostgreSQL 18.7 自动化验证结果 | `000019` 迁移与集成测试落地完成，待目标环境人工验收菜单授权 | Commerce、System、Saber | Antigravity |
