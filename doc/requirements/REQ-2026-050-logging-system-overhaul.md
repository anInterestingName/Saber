# 全链路日志系统一步到位重构需求文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 需求名称 | 全链路日志系统一步到位重构（`pkg/logger`、宽事件、安全脱敏、契约与前端排障闭环） |
| 需求编号 | `REQ-2026-050` |
| 文档版本 | `0.2` |
| 所属模块 | 后端公共底座（`pkg`）、全微服务（`services`）、契约（`api/proto/system/v1`）、PostgreSQL 迁移、Saber 监控日志与全局异常捕获 |
| 目标版本/迭代 | Phase 1 全量交付（`BE-01`~`BE-08`、`FE-01`~`FE-03` 已实现并通过双仓门禁与 PG 18 集成）；Phase 2（集中采集栈 `P2-01` 暂缓） |
| 文档状态 | 开发中（Phase 1 开发与自动化门禁已完成，待目标环境人工验收） |
| 产品负责人 | Antigravity |
| 技术负责人 | Antigravity |
| 创建日期 | `2026-12-07` |
| 最后更新日期 | `2026-12-07` |
| 关联事项 | [数据库设计](../database/DB-REQ-2026-050-logging-system-overhaul.md) · [详细设计](../design/DESIGN-REQ-2026-050-logging-system-overhaul.md) · [测试文档](../test/TEST-REQ-2026-050-logging-system-overhaul.md) · [go-blade 执行计划](../../../go-blade/.scratch/logging-system-overhaul/plan.md) |

---

## 2. 摘要与目标

### 2.1 摘要

当前系统存在运行日志非结构化拼接占比高（近八成）、缺少统一 `WARN` 级别与公共上下文维度、gRPC 拦截器错误定级偏高且 Panic 缺少堆栈、审计/异常日志 URL Query 未脱敏及缺列宽截断、错误日志前后端筛选条件错配、`blade_log_usual` 缺失留存清理及前端 `X-Trace-Id` 未串联等问题。本次将通过一期全量重构，建立以结构化 JSON 日志内核为基础、兼顾边界宽事件、隐私安全与前后端排查闭环的统一日志体系。

### 2.2 需求目标

1. **统一结构化运行日志格式**：全后端输出标准 UTC `RFC3339Nano` 单行 JSON 日志，具备 `DEBUG/INFO/WARN/ERROR` 四级语义、自动注入 `trace_id`/`span_id`/`tenant_id`/`user_id` 及精确 `caller`，消除非 JSON 纯文本混入。
2. **补全边界观测与降噪**：网关补充轻量脱敏 HTTP Access Log，gRPC 拦截器按 4xx/5xx 正确分级并补全脱敏 Panic 堆栈，消除同一故障在调用链重复刷多条 `ERROR`。
3. **封堵安全与可靠性漏洞**：修复 URL 查询串明文泄露风险、超长字段导致 PG 写入失败进死信、时区偏差、以及监控指标双重计数。
4. **修复前后端日志查询与排障体验**：修复错误日志筛选失效问题，补齐时间范围/服务名过滤、大字段按需加载、全局 JS 异常捕获及 `X-Trace-Id` 联动；同时固化静态防回流门禁。

### 2.3 非目标（范围外）

- **本期暂不引入集中式日志采集基础设施**：不在 `docker-compose` / `k8s` 部署 Loki+Alloy、VictoriaLogs、ELK 或 OTel Collector Logs 采集存储栈；该事项已纳入 Phase 2 规划工单 `P2-01`，本期仅确保进程 `stdout/stderr` 输出格式完全满足未来无缝采集。
- **不变更业务功能权限模型与 `blade_commerce_*` 表结构**：不改动现有日志权限码（`log:api:list`、`log:error:list`、`log:usual:list`），不触碰商城业务表。

---

## 3. 用户故事与范围

### 3.1 用户故事

| 故事编号 | 优先级 | 用户故事 | 典型场景 | 依赖 |
| --- | --- | --- | --- | --- |
| `US-001` | Must | 作为后端开发/运维，我希望所有微服务的控制台日志采用统一 JSON Schema 并自动带出 `trace_id`、`tenant_id`、`user_id` 与真实 `caller`，以便快速按租户和链路检索问题。 | 排查线上接口超时或后台任务失败 | 无 |
| `US-002` | Must | 作为安全审计人员，我希望网关操作审计与异常日志对 URL 查询串、请求体与堆栈中的敏感凭据全面脱敏，且不会因参数超长丢日志。 | 审计登录、卡密、回调或带 token 参数的请求 | `US-001` |
| `US-003` | Must | 作为系统管理员，我希望在 Saber 的「异常日志」「接口日志」「通用日志」页面按账号、状态码、异常类型、服务名与时间范围精确筛选，并在抽屉快速加载详情。 | 在后台定位特定时段或特定用户的 5xx 报错 | `US-002` |
| `US-004` | Should | 作为前端支持/研发，我希望页面出现 JS 报错、未捕获 Promise 异常或接口 5xx 时，能自动保留脱敏错误记录并关联网关返回的 `X-Trace-Id`。 | 复现用户反馈的前端白屏或接口异常 | `US-003` |

### 3.2 范围内

- `go-blade`：`pkg/logger`、全仓 `pkg/` 与 8 个微服务运行日志迁移、`pkg/rpc`、`pkg/database/logger.go`、`pkg/auditlog`、`pkg/errorlog`、`pkg/logpipeline`、`pkg/metrics`、`services/gateway`、`services/system`、`api/proto/system/v1`、迁移 `000030_log_system_hardening.up.sql`、`scripts/check.{ps1,sh}` 与 `go-blade/AGENTS.md`。
- `Saber`：`src/api/system/systemLogs.ts`、`src/components/system-log/*`、`src/views/monitor/log/usual.vue`、`src/lang/locales/{zh-cn,en}/monitor.ts`、`src/axios.ts`、`src/error.ts`、`src/store/logs.ts` 及对应单元测试与文档。

### 3.3 范围外

- 集中式日志采集 Agent 与检索后端部署（Loki / VictoriaLogs / ES），列入 Phase 2 `P2-01` 待评估。
- 日志 MQ 死信（`.dlq`）自动告警巡检服务化，列入 Phase 2 `P2-01`。

---

## 4. 功能与非功能需求

### 4.1 功能需求 (`REQ-001` ~ `REQ-008`)

1. **`REQ-001` 统一运行日志内核与四路接管**：所有微服务启动最早期初始化统一日志器，接管业务日志、`go-zero/logx`、stdlib `log` 及 River 调度器日志；提供 `DEBUG/INFO/WARN/ERROR` 四级，默认输出 UTC `RFC3339Nano` 单行 JSON。
2. **`REQ-002` 请求边界宽事件与告警级别纠偏**：网关输出不含 Body、脱敏 Query 的结构化 HTTP Access Log（含 GET 与 401/403/429）；gRPC 拦截器将预期客户端错误降级为 `WARN`，仅系统故障输出 `ERROR` 并补全脱敏 Panic 堆栈；避免同一次请求错误在各层重复打印多次 `ERROR`。
3. **`REQ-003` 审计与异常采集安全截断加固**：URL `Query` 强制执行敏感词掩码脱敏；`errorlog` 支持实例级敏感键；按 PostgreSQL 列宽执行 UTF-8 安全 rune 截断；保留 `[multipart/form-data]` 语义；全库写入统一 UTC 时间。
4. **`REQ-004` 指标正确性与留存清理补全**：拆分 `logpipeline` 自身指标，消除 `blade_mq_publish_total` 双重计数；将 `blade_log_usual` 纳入 `LogRetentionCleaner`（可配默认 30 天，整体清理开关保持严格默认关闭）。
5. **`REQ-005` 日志查询契约对齐与按需详情**：`ListErrorLogs` 补齐 `account`/`status_code`/`error_type`；三类列表均支持时间范围、服务名与 LIKE 特殊字符安全转义；列表接口裁剪大字段，抽屉通过 `GetAuditLog` / `GetErrorLog` / `GetUsualLog` 按需加载。
6. **`REQ-006` 全仓迁移与防回流门禁**：全仓消除 `logx.*f` 拼接与业务侧标准库 `log.*` / `fmt.Print*`，并在静态检查脚本阻断后续违规回流。
7. **`REQ-007` 前端诊断闭环**：Saber 提取响应头 `X-Trace-Id` 附着至异常对象，补齐 `window.onerror` 与 `unhandledrejection` 捕获并做短窗口防风暴去重与敏感信息脱敏。
8. **`REQ-008` 认证与访问边界**：三类日志查询与详情接口继续严格执行租户隔离与 `log:api:list` / `log:error:list` / `log:usual:list` 权限校验；跨租户单条详情查询必须返回不存在；前端日志上报继续强制登录态、单批 ≤ 50 条、体积 ≤ 64KB 与独立频控。

### 4.2 非功能需求

- **兼容性**：保留 `blade_log_*` 既有表名与列语义；前端旧驼峰/蛇形查询参数别名继续兼容。
- **性能**：`ListAuditLogs` / `ListErrorLogs` 列表不再下发最大 64KB `request_body` / 4KB `stack_trace`；补充租户倒序索引与清理复合索引；消费端移除逐条 `HasTable` 元数据查询；普通写请求跳过无用响应 JSON 反序列化。
- **安全**：任何日志级别与中间件均禁止记录明文密码、Token、验证码、私钥、卡密或未脱敏敏感 SQL。

---

## 5. 验收标准 (`AC-001` ~ `AC-012`)

| 编号 | 验收标准 | 对应工单 |
| --- | --- | --- |
| `AC-001` | 任意服务启动输出全为单行合法 JSON，`ts` 为 UTC `RFC3339Nano`，无 stdlib 纯文本杂音 | `BE-01`, `BE-06`, `BE-07` |
| `AC-002` | `ctx` 中的 `trace_id`、`span_id`、`tenant_id`、`user_id` 自动出现在日志字段中；`caller` 指向真实调用点 | `BE-01`, `BE-02` |
| `AC-003` | 网关对 GET 及 401/403/429 输出脱敏 Access Log；gRPC 4xx 记 `WARN`、5xx 记 `ERROR`、Panic 含脱敏堆栈且不泄露原值 | `BE-02` |
| `AC-004` | GORM 慢查询与 `Warn` 输出真实 `WARN` 级别且保留 `WithSensitiveSQL` 保护 | `BE-02` |
| `AC-005` | 含 `token`/`password`/`phone` 等参数的 URL Query 在 `blade_log_api` 与 `blade_log_error` 中已被掩码脱敏 | `BE-03` |
| `AC-006` | 超长 `path`/`query_params`/`error_type` 被安全 rune 截断入库，不触发 PG `22001` 报错；`blade_mq_publish_total` 无双倍计数 | `BE-03`, `BE-04` |
| `AC-007` | `000030` 迁移符合零外键/CHECK/触发器/生成列红线；`LogRetentionCleaner` 正确按 UTC 分批清理 `blade_log_usual` | `BE-04` |
| `AC-008` | `ListErrorLogs` 按 `account`/`status_code`/`error_type`/`start_time`/`end_time` 筛选精确生效，且跨租户 `GetAuditLog`/`GetErrorLog` 被拒绝 | `BE-05` |
| `AC-009` | `scripts/check.{ps1,sh}` 新增防回流静态门禁与 `-Race` 全仓测试通过，工作区既有改动零丢失 | `BE-06`, `BE-07`, `BE-08` |
| `AC-010` | Saber 三类日志页筛选条件与后端完全对齐，支持时间范围、RFC3339 本地格式化与抽屉按需加载详情 | `FE-01` |
| `AC-011` | 前端 Axios 报错携带 `X-Trace-Id`，`window.onerror` 与 `unhandledrejection` 可被脱敏节流捕获 | `FE-02` |
| `AC-012` | Saber 全套检查（`type-check`/`style-audit`/`i18n-audit`/`test:i18n`/`build`/单测）全绿，文档同步 | `FE-03` |

---

## 6. 变更记录

| 日期 | 版本 | 变更内容 | 原因 | 影响 | 修改人 |
| --- | --- | --- | --- | --- | --- |
| `2026-12-07` | `0.1` | 初稿：冻结全链路日志系统一步到位重构需求，确认全量实施范围与 Phase 2 暂缓集中采集边界 | 日志系统评估定稿并立项 | `go-blade`、`Saber` | Antigravity |
| `2026-12-07` | `0.2` | 同步 Phase 1（`BE-01`~`BE-08`、`FE-01`~`FE-03`）开发完成与双仓自动化门禁/PG 18 集成验收状态，补充关联测试文档 `TEST-REQ-2026-050` | Phase 1 工程交付收口，转入目标环境人工验收 | `go-blade`、`Saber` | Antigravity |
