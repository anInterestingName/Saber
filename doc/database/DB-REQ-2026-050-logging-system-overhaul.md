# 全链路日志系统加固数据库设计文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 模块/实体 | 系统审计日志 (`blade_log_api`)、系统异常日志 (`blade_log_error`)、通用业务与前端运行日志 (`blade_log_usual`) |
| 设计编号 | `DB-REQ-2026-050` |
| 文档版本 | `0.2` |
| 关联需求 | [REQ-2026-050](../requirements/REQ-2026-050-logging-system-overhaul.md) |
| 关联详细设计 | [DESIGN-REQ-2026-050](../design/DESIGN-REQ-2026-050-logging-system-overhaul.md) |
| 关联测试文档 | [TEST-REQ-2026-050](../test/TEST-REQ-2026-050-logging-system-overhaul.md) |
| 目标版本/迭代 | `go-blade` PostgreSQL 迁移 `000030_log_system_hardening.up.sql`（已落地并在 PG 18 实库通过验证） |
| 文档状态 | 已实现（PG 18 实库迁移与架构红线已验，待目标环境人工验收） |
| 设计负责人 | Antigravity |
| 评审人 | 后端 / 数据库 / 测试（待指定） |
| 最后更新日期 | `2026-12-07` |

---

## 2. 设计摘要与数据归属

### 2.1 设计摘要

- **设计目标**：在不破坏存量三张日志表列契约与 `public` Schema 架构红线的前提下，补齐 `blade_log_usual` 定时留存清理与三张表高频租户倒序分页查询所需索引，同时在应用写入层统一 UTC 时间基准与定长列 rune 安全截断。
- **变更范围**：
  - 仅新增 4 条 `CREATE INDEX IF NOT EXISTS` 索引（迁移文件 `000030_log_system_hardening.up.sql`）；
  - 持久化行为调整：`AuditLog`、`ErrorLog`、`UsualLog` 写入时间戳全部归一化为 `time.Now().UTC()`；写入前对定长 `varchar(N)` 列执行 UTF-8 安全 rune 截断；`LogRetentionCleaner` 纳入 `blade_log_usual`。
- **范围外**：
  - 不修改三张日志表的既有字段定义、不回填历史记录时区；
  - 绝不触碰任何 `blade_commerce_*` 表结构（保护 `postgres_manifest.json` 校验和）；
  - 本期不做表按月分区改造（留待高流量阶段演进）。

### 2.2 数据归属

| 实体/表 | 归属 | 隔离键 | 上下文来源 | 说明 |
| --- | --- | --- | --- | --- |
| `blade_log_api` | 租户日志表 | `tenant_id` | 网关认证上下文 / 请求体提取（登录接口） | 仅保留当前租户记录；物理清理通过显式 `WithCrossTenant` |
| `blade_log_error` | 租户日志表 | `tenant_id` | 网关认证上下文 | 仅保留当前租户记录；物理清理通过显式 `WithCrossTenant` |
| `blade_log_usual` | 租户日志表 | `tenant_id` | 认证上下文 `jwt.RequireTenantClaims` | 仅限已登录用户上报且绑定所在租户 |

### 2.3 变更清单

| 表名 | 变更类型 | 租户级 | 说明 |
| --- | --- | :---: | --- |
| `blade_log_usual` | 新增清理索引 + 分页索引 | 是 | 新增 `idx_log_usual_create_time_id` 与 `idx_log_usual_tenant_time_id_desc` |
| `blade_log_api` | 新增租户分页索引 | 是 | 新增 `idx_log_api_tenant_id_desc` |
| `blade_log_error` | 新增租户分页索引 | 是 | 新增 `idx_log_error_tenant_id_desc` |

---

## 3. 架构红线与既有约束核验

严格遵循 `go-blade/AGENTS.md §3.5.5` 数据库硬性红线：

1. **0 外键**（`FOREIGN KEY` / `REFERENCES`）；
2. **0 业务 `CHECK` 约束**；
3. **0 触发器 / 存储过程 / 自定义函数**；
4. **0 `GENERATED ALWAYS AS (...) STORED` 生成列**；
5. **不触碰 `blade_commerce_*` 表**。

---

## 4. 物理索引与写入加固细节

### 4.1 `000030_log_system_hardening.up.sql` 索引清单

| 索引名 | 目标表 | 定义列 | 用途 |
| --- | --- | --- | --- |
| `idx_log_usual_create_time_id` | `blade_log_usual` | `(create_time, id)` | 支撑 `LogRetentionCleaner` 有界小批物理清理 |
| `idx_log_api_tenant_id_desc` | `blade_log_api` | `(tenant_id, id DESC)` | 支撑 `ListAuditLogs` 按租户 `ORDER BY id DESC` 分页查询 |
| `idx_log_error_tenant_id_desc` | `blade_log_error` | `(tenant_id, id DESC)` | 支撑 `ListErrorLogs` 按租户 `ORDER BY id DESC` 分页查询 |
| `idx_log_usual_tenant_time_id_desc` | `blade_log_usual` | `(tenant_id, create_time DESC, id DESC)` | 支撑 `ListUsualLogs` 按租户 `ORDER BY create_time DESC, id DESC` 分页查询 |

### 4.2 应用侧列宽截断矩阵（防 PostgreSQL `SQLSTATE 22001`）

| 表名 | 字段 | PG 列定义 | 写入前 rune 截断上限 |
| --- | --- | --- | ---: |
| `blade_log_api` / `blade_log_error` | `tenant_id` | `varchar(12)` | 12 |
| `blade_log_api` / `blade_log_error` | `service_name` | `varchar(64)` | 64 |
| `blade_log_api` / `blade_log_error` | `account` | `varchar(254)` | 254 |
| `blade_log_api` / `blade_log_error` | `method` | `varchar(16)` | 16 |
| `blade_log_api` / `blade_log_error` | `path` | `varchar(255)` | 255 |
| `blade_log_api` / `blade_log_error` | `query_params` | `varchar(1024)` | 1024 |
| `blade_log_api` / `blade_log_error` | `client_ip` | `varchar(64)` | 64 |
| `blade_log_api` / `blade_log_error` | `trace_id` | `varchar(64)` | 64 |
| `blade_log_error` | `error_type` | `varchar(64)` | 64 |

> 说明：`blade_log_usual` 已在 `ReportUsualLogs` 对各列执行了相应长度截断。

### 4.3 留存清理配置与 UTC 一致性

- `LogRetentionCleanupConfig` 新增 `UsualLogRetentionDays *int`（省略默认 30 天，显式 `<= 0` 跳过），整体 `Enabled` **仍严格默认为 `false`**（仅显式审批开启时执行）。
- `AuditLog.CreatedAt`、`ErrorLog.CreatedAt` 与 `UsualLog.CreateTime` 写入全部归一化为 `time.Now().UTC()`，与 `LogRetentionCleaner` 计算 `cutoff := now.UTC().Add(-retention)` 完全对齐。

---

## 5. 验证计划

1. 在真实 PostgreSQL 18 上执行空库初始化与存量库增量升级（含 `000030`），确认 4 条索引生效且 `VerifyPostgreSQLArchitectureRedlines` 返回 0 违规。
2. 单元测试覆盖：超长 UTF-8 查询串/路径写入消费端不报错、`LogRetentionCleaner` 分批删除过期 `blade_log_usual` 且保留未到期记录、`ListUsualLogs` 去除 `UPPER(log_level)` 后查询准确。

---

## 6. 变更记录

| 日期 | 版本 | 变更内容 | 原因 | 影响 | 修改人 |
| --- | --- | --- | --- | --- | --- |
| `2026-12-07` | `0.1` | 初稿：确定 `000030` 四条索引、`blade_log_usual` 留存清理、UTC 统一与列宽 rune 截断设计 | `REQ-2026-050` 数据库设计定稿 | `deploy/sql`、`services/system`、`scripts` | Antigravity |
| `2026-12-07` | `0.2` | 同步 `000030_log_system_hardening.up.sql` 落地及真实 PostgreSQL 18 实库迁移、`migrateverify`（5/5）与 `VerifyPostgreSQLArchitectureRedlines` 0 违规验收结果 | 数据库变更与实库集成验证完成 | `deploy/sql`、`services/system`、`scripts` | Antigravity |
