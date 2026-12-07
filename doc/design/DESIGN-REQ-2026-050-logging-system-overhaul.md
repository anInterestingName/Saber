# 全链路日志系统一步到位重构详细设计与工单文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 功能/模块 | `go-blade/pkg/{logger,config,serviceboot,rpc,database,response,auditlog,errorlog,logpipeline,metrics,job,...}`、`services/{gateway,system,auth,commerce,vpn,desk,resource,ai}`、`api/proto/system/v1`、`Saber` 日志视图与错误捕获 |
| 设计编号 | `DESIGN-REQ-2026-050` |
| 文档版本 | `0.2` |
| 关联需求 | [REQ-2026-050](../requirements/REQ-2026-050-logging-system-overhaul.md) |
| 关联数据库设计 | [DB-REQ-2026-050](../database/DB-REQ-2026-050-logging-system-overhaul.md) |
| 关联测试文档 | [TEST-REQ-2026-050](../test/TEST-REQ-2026-050-logging-system-overhaul.md) |
| 目标状态 | Phase 1 已实现并完成双仓自动化门禁与 PG 18 集成验收（`BE-01`~`BE-08`、`FE-01`~`FE-03` 全部完成，待目标环境人工验收；`P2-01` 暂缓待评估） |
| 设计负责人 | Antigravity |
| 评审人 | 后端 / 前端 / 数据库 / 测试（待指定） |
| 最后更新日期 | `2026-12-07` |

---

## 2. 总体架构与核心技术决策

### 2.1 架构总览

~~~mermaid
flowchart LR
    subgraph Saber["Saber 前端 (Vue 3 + TS)"]
        AX["axios.ts<br/>提取 X-Trace-Id 附着错误"]
        ERR["error.ts & store/logs.ts<br/>Vue + onerror + unhandledrejection<br/>防风暴去重与敏感脱敏"]
        UI["system-log/main.vue & usual.vue<br/>筛选对齐 / 时间范围 / RFC3339<br/>useRemoteDetail 按需详情"]
    end

    subgraph GW["go-blade Gateway"]
        ACC["HTTP Access Log<br/>轻量脱敏宽事件 (含 GET / 401 / 429)"]
        AE["AuditMiddleware & ErrorLogMiddleware<br/>MaskRawQuery / WithSensitiveKeys<br/>AsyncMQRecorder -> blade_logpipeline_events_total"]
    end

    subgraph CORE["pkg/logger (log/slog 内核)"]
        SLOG["slog.Handler<br/>UTC RFC3339Nano / 4级 / CallerSkip<br/>自动提取 trace_id, span_id, tenant_id, user_id"]
        BRIDGE["四路出口收口<br/>pkg/logger | logx.SetWriter | stdlib log | River slog"]
    end

    subgraph SYS["services/system & PostgreSQL"]
        CON["MQ 消费端<br/>UTC 归一化 + 列宽 rune 截断"]
        QRY["SystemServer<br/>List* (裁剪大字段/LIKE转义/时间范围)<br/>GetAuditLog / GetErrorLog / GetUsualLog"]
        CLN["LogRetentionCleaner (River)<br/>覆盖 api / error / mail / usual"]
        PG[("PostgreSQL 18<br/>000030 索引")]
    end

    AX & ERR -->|POST /log/usual/report| ACC
    UI -->|GET /log/{api,error,usual}/{list,detail}| ACC
    ACC --> AE -->|MQ| CON --> PG
    QRY --> PG
    CLN --> PG
    BRIDGE --> STDOUT["stdout/stderr (单行标准 JSON)"]
    SLOG --> BRIDGE
~~~

### 2.2 关键技术决策 (`DEC-001` ~ `DEC-010`)

| 编号 | 决策 | 原因 | 影响 |
| --- | --- | --- | --- |
| `DEC-001` | 基于 Go 1.26 原生 `log/slog` 构建 `pkg/logger` | 零外部新依赖，原生支持 `WARN` 与 `slog.Handler` 上下文链 | 统一输出单行 UTC JSON、标准 4 级与固定字段词表 |
| `DEC-002` | `logger.Init()` 先消费 `logx` `setupOnce` 再挂载 `logx.SetWriter` | 防止后续 `rest.MustNewServer` → `ServiceConf.SetUp` 覆写自定义 Writer | 四路出口（`pkg/logger`、`logx`、`stdlib log`、River）全部收口 |
| `DEC-003` | 边界宽事件与级别纠偏 | 关闭 go-zero 默认日志后缺乏 GET 与 401/403/429 观测；原 gRPC 拦截器把 4xx 全打 `ERROR` | 网关补轻量脱敏 Access Log；gRPC 4xx 记 `WARN`、5xx 记 `ERROR` 并补脱敏 Panic 堆栈；消除跨层重复报错 |
| `DEC-004` | `GormLogger` 真 `WARN` + 结构化 KV + `CallerSkip` | 消灭 `Infof("[WARN] ...")` 与 `caller` 指向封装文件的问题 | 慢 SQL 真正记 `WARN`，完整保留 `WithSensitiveSQL` |
| `DEC-005` | 审计与异常管线安全与可靠加固 | Query 未脱敏、列宽超长致 PG `22001` 进死信、UTF-8 栈切碎、`responseRecorder` 全量解 JSON | 新增 `MaskRawQuery`、列宽 rune 截断、按需 JSON 解析、消费端去逐条 `HasTable` |
| `DEC-006` | 全链路统一 UTC 写入与 RFC3339 输出 | 本地 `time.Now()` 混布时与 `LogRetentionCleaner` UTC 产生 8 小时偏移 | 三张表写入统一 `.UTC()`，接口返回 RFC3339 |
| `DEC-007` | 新增 `blade_logpipeline_events_total` 指标 | `logpipeline` 与底层 `mq.Broker` 重复上报 `blade_mq_publish_total` | 彻底消除双重计数 |
| `DEC-008` | `000030` 纯索引迁移 + `blade_log_usual` 纳入留存清理 | `blade_log_usual` 原无限增长，且三张表缺租户倒序分页覆盖索引 | 符合 §3.5.5 零外键/CHECK/触发器/生成列红线，不碰商城表 |
| `DEC-009` | `system.proto` 契约修复与列表/详情拆分 | 原 `ListErrorLogs` 丢弃前端 `account`/`status_code`/`error_type` 且列表下发 64KB 正文 | 补齐筛选参数与时间范围、LIKE 转义；新增 `GetAuditLog`/`GetErrorLog` 详情接口 |
| `DEC-010` | 防回流门禁与本期不做集中采集 | 巩固改造防线；集中采集栈按评审意见转入 Phase 2 | `scripts/check.{ps1,sh}` 拦截直接引入 `logx`；`P2-01` 沉淀 Loki/VictoriaLogs 选型 |

---

## 3. 契约与接口设计要点

### 3.1 `api/proto/system/v1/system.proto` 增量

1. **`ListAuditLogsRequest`**：新增 `service_name`、`start_time`、`end_time`（支持 `query_aliases`）。
2. **`ListErrorLogsRequest`**：新增 `account`、`status_code`、`error_type`、`start_time`、`end_time`（修复前后端参数错配），支持 `query_aliases`。
3. **`ListUsualLogsRequest`**：新增 `start_time`、`end_time`。
4. **新增详情 RPC**：
   - `GetAuditLog(GetAuditLogRequest) returns (GetAuditLogResponse)`：`GET /blade-system/log/api/detail`，`auth: PERMISSION ["log:api:list"]`；
   - `GetErrorLog(GetErrorLogRequest) returns (GetErrorLogResponse)`：`GET /blade-system/log/error/detail`，`auth: PERMISSION ["log:error:list"]`。
5. **列表大字段裁剪**：`ListAuditLogs` 与 `ListErrorLogs` 响应置空 `request_body` / `stack_trace` 大字段，完整载荷统一由详情接口返回；时间字段统一输出 UTC `RFC3339`。

### 3.2 Saber 前端要点

- `src/api/system/systemLogs.ts` & `src/components/system-log/main.vue` & `src/views/monitor/log/usual.vue`：补全服务名、时间范围选择器，错误日志筛选参数 100% 对齐，详情抽屉通过 `useRemoteDetail` 按需拉取，使用 `dayjs` 将 RFC3339 格式化为本地时间。
- `src/axios.ts` & `src/error.ts` & `src/store/logs.ts`：读取响应头 `X-Trace-Id` 附着至 `BladeBusinessError`，扩展捕获 `window.onerror` 与 `unhandledrejection` 并做 3 秒同签名去重节流与敏感凭据脱敏。

---

## 4. 工单拆解与波次执行计划

### 4.1 后端工单（`go-blade`）

| 工单号 | 波次 | 标题 | 依赖 | 交付与验收摘要 |
| :--- | :---: | :--- | :--- | :--- |
| `BE-01` | Wave 1 | `pkg/logger` `slog` 内核、四路接管与早期初始化 | 无 | `pkg/logger`、UTC JSON、自动上下文提取、`logx`/`stdlib`/`River` 接管、`CaptureForTest`、`Logging` 配置与早期初始化 |
| `BE-02` | Wave 2 | gRPC 宽事件与级别纠偏、GORM 真 `WARN`、网关 Access Log 与防错误放大 | `BE-01` | `rpc.go` 宽事件+级别纠偏+Panic 脱敏堆栈+机器鉴权日志、`database/logger.go` 真 `WARN`+`CallerSkip`、网关脱敏 Access Log、`response.go` 消重 |
| `BE-03` | Wave 2 | 审计/异常/管线安全加固、UTC 对齐与指标双重计数修复 | `BE-01` | `MaskRawQuery`、`errorlog.WithSensitiveKeys`、保留 `[multipart/form-data]`、rune 截断、按需解 JSON、UTC、拆分 `blade_logpipeline_events_total` |
| `BE-04` | Wave 2 | 迁移 `000030` 索引、`blade_log_usual` 留存清理与消费端加固 | `BE-01, BE-03` | `000030` 纯索引、纳入 `blade_log_usual` 清理、消费端 UTC/列宽 rune 截断/去逐条 `HasTable` |
| `BE-05` | Wave 2 | `system.proto` 日志契约升级、详情接口拆分与查询 Bug 修复 | `BE-03, BE-04` | 修 `ListErrorLogs` 错配、补时间范围/LIKE 转义/`total>0` 短路/去 `UPPER(log_level)`/RFC3339、新增 `GetAuditLog`/`GetErrorLog` 与网关生成产物 |
| `BE-06` | Wave 3 | `pkg/` 其余模块与六大核心微服务迁移至 `pkg/logger` | `BE-01, BE-02, BE-03` | `job` 注入 `logger.Slog("river")`、`pkg/*` 与 `gateway`/`system`/`auth`/`desk`/`resource`/`ai` 全迁移及测试断言更新 |
| `BE-07` | Wave 3 | `commerce` 与 `vpn` 微服务日志全量迁移 | `BE-01, BE-02` | `commerce` 与 `vpn` 迁 `pkg/logger`，保护 `REQ-2026-049` 既有改动与脱敏规则，测试断言更新 |
| `BE-08` | Wave 4 | CI 防回流静态门禁、配置模板、`AGENTS.md` 与全仓终验 | `BE-04~BE-07` | `check.{ps1,sh}` 防回流门禁、Nacos `Logging` 配置、更新 `AGENTS.md`、`-Race` + 契约门禁 + PG 18 终验 |

### 4.2 前端工单（`Saber`）

| 工单号 | 波次 | 标题 | 依赖 | 交付与验收摘要 |
| :--- | :---: | :--- | :--- | :--- |
| `FE-01` | Wave 4 | 三类日志查询筛选对齐、时间范围、RFC3339 格式化与详情按需加载 | `BE-05` | 对齐筛选、补时间/服务名过滤、抽屉 `useRemoteDetail` 按需详情、RFC3339 本地格式化、双语词条，保留工作区既有改动 |
| `FE-02` | Wave 4 | `X-Trace-Id` 请求链路串联与全局运行时错误/未决 Promise 捕获 | `BE-05` | `axios.ts` 附着 `X-Trace-Id`、`error.ts`/`logs.ts` 增补 `onerror` & `unhandledrejection` 捕获与防风暴去重，保留 `top-logs.vue` 既有改动 |
| `FE-03` | Wave 4 | 前端自动化单测、全套构建审计、测试文档与需求索引更新 | `FE-01, FE-02` | `scripts/system-log.test.mjs`、跑通全套前端门禁、落盘 `TEST-REQ-2026-050-*.md` 与更新索引 |

### 4.3 Phase 2 规划工单（本期暂不实施）

| 工单号 | 阶段 | 标题 | 状态 | 核心规划内容 |
| :--- | :---: | :--- | :---: | :--- |
| `P2-01` | Phase 2 | 集中式日志采集检索栈与日志 MQ 死信巡检 | 待评审 | 明确本期暂缓，沉淀 `Alloy/Fluent Bit + Loki`（复用现有 Grafana/MinIO）与 `VictoriaLogs` 对比及 `.dlq` 告警方案 |

---

## 5. 风险防护与验证门禁

1. **既改代码零破坏**：实施全过程严禁回退工作区既有改动（`go-blade` 中 `000029`/Commerce 与 `Saber` UI 整改）。
2. **`go-zero` 初始化时序防覆写**：`BE-01` 必须验证 `MustNewRESTServer` 执行后 `logx` 输出仍走 `pkg/logger` 的 `slogBridge`。
3. **验证门禁**：后端 `.\scripts\check-proto.ps1` + `.\scripts\check.ps1 -Target all -Race`；前端 `node --test scripts/system-log.test.mjs` + `type-check` + `style-audit` + `i18n-audit` + `test:i18n` + `build`。

---

## 6. 变更记录

| 日期 | 版本 | 变更内容 | 原因 | 影响 | 修改人 |
| --- | --- | --- | --- | --- | --- |
| `2026-12-07` | `0.1` | 初稿：冻结全链路日志系统架构设计、`DEC-001`~`DEC-010` 及 `BE-01`~`BE-08` / `FE-01`~`FE-03` / `P2-01` 工单 | 需求技术架构与工单定稿 | `go-blade`、`Saber` | Antigravity |
| `2026-12-07` | `0.2` | 同步 Phase 1（`BE-01`~`BE-08`、`FE-01`~`FE-03`）全部实现、双仓自动化门禁（含 `check-logging.go` AST 门禁与 PG 18 集成测试）验收通过状态，并关联 `TEST-REQ-2026-050` | Phase 1 实现与工程验证收口 | `go-blade`、`Saber` | Antigravity |
