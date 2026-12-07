# 全链路日志系统一步到位重构测试文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 测试编号 | `TEST-REQ-2026-050` |
| 关联需求 | [REQ-2026-050](../requirements/REQ-2026-050-logging-system-overhaul.md) |
| 关联数据库设计 | [DB-REQ-2026-050](../database/DB-REQ-2026-050-logging-system-overhaul.md) |
| 关联详细设计 | [DESIGN-REQ-2026-050](../design/DESIGN-REQ-2026-050-logging-system-overhaul.md) |
| 需求索引 | [需求索引](../requirements-index.md) |
| 测试负责人 | 待指定 |
| 文档状态 | 待执行 |
| 测试日期 | 待执行 |
| 文档版本 | `0.1` |
| 创建日期 | `2026-12-07` |
| 最后更新日期 | `2026-12-07` |
| 前后端版本 / 提交 | 待执行（联调环境执行时登记实际 `go-blade` 与 `Saber` 提交号） |

---

## 2. 测试范围

- **测试目标**：验证 `REQ-2026-050` 在目标联调环境中的端到端日志可观测性、安全脱敏、数据库索引与清理策略、前后端日志查询与按需详情、前端 `X-Trace-Id` 串联及全局运行时错误捕获闭环，重点覆盖：
  1. 后端 8 个微服务（`gateway`、`system`、`auth`、`desk`、`resource`、`ai`、`commerce`、`vpn`）运行日志全量统一为 UTC `RFC3339Nano` 单行 JSON、`DEBUG/INFO/WARN/ERROR` 四级语义、自动注入 `trace_id`/`span_id`/`tenant_id`/`user_id` 与精确 `caller`，且 `go-zero/logx`、标准库 `log` 与 River `slog` 四路出口完全收口；
  2. 网关脱敏 HTTP Access Log（覆盖 `GET` 与 `401/403/429`，不记录 Body）、gRPC 拦截器 4xx 记 `WARN` / 5xx 记 `ERROR` 并补脱敏 Panic 堆栈、GORM 慢查询真 `WARN` 与 `WithSensitiveSQL` 保护；
  3. 审计与异常日志管线 URL Query 敏感参数脱敏、PostgreSQL 列宽安全 rune 截断、UTC 写入对齐、`blade_logpipeline_events_total` 指标独立计数（消除 `blade_mq_publish_total` 双重计数）、`000030` 纯索引迁移及 `LogRetentionCleaner` 纳入 `blade_log_usual`（开关严格默认关闭）；
  4. Saber 三类日志视图（`/monitor/log/api`、`/monitor/log/error`、`/monitor/log/usual`）查询筛选参数 100% 对齐（修复 `ListErrorLogs` 缺 `account`/`status_code`/`error_type` 错配）、新增服务名与时间范围筛选、RFC3339 UTC 本地化格式化、列表大字段裁剪与抽屉 `useRemoteDetail` 按需加载及跨租户隔离；
  5. Saber 前端 `axios.ts` 大小写兼容提取 `X-Trace-Id` 附着到 `BladeBusinessError.traceId`、5xx 防原始堆栈刷屏提示、`error.ts` 补齐 `window.onerror`（过滤 `ResizeObserver loop`）与 `unhandledrejection` 及 HMR 幂等保护、`store/logs.ts` 3 秒短窗口防风暴去重与敏感脱敏、`top-logs.vue` 展示 `Trace ID` 列并随 `SendLogs` 结构化上报；
  6. 1440px / 1024px / 375px 三档视口响应式、浅色/深色/自定义主色主题及中英双语一致性。
- **范围内页面、接口与流程**：
  - **Saber 前端页面与模块**：
    - `/monitor/log/api`、`api.vue`、`/monitor/log/error`、`error.vue`（共享 `src/components/system-log/{main.vue,format.ts}`）
    - `/monitor/log/usual`（`src/views/monitor/log/usual.vue`）
    - 顶部日志弹窗与基础链路（`src/page/index/top/top-logs.vue`、`src/axios.ts`、`src/error.ts`、`src/store/logs.ts`、`src/api/system/systemLogs.ts`）
  - **go-blade 后端与网关接口**：
    - `GET /blade-system/log/api/list`、`GET /blade-system/log/api/detail`
    - `GET /blade-system/log/error/list`、`GET /blade-system/log/error/detail`
    - `GET /blade-system/log/usual/list`、`GET /blade-system/log/usual/detail`
    - `POST /blade-system/log/usual/report`
    - 全服务 stdout/stderr JSON 日志输出、`/metrics` 指标与 PostgreSQL 迁移 `000030_log_system_hardening.up.sql`
- **不测试内容（范围外）**：
  - **`P2-01` 集中式日志采集检索栈与日志 MQ 死信服务化巡检**：按 `REQ-2026-050 §2.3` 与 `DESIGN-REQ-2026-050 §4.3` 明确列入 Phase 2 暂缓评估，本期不部署也不验收 Loki+Alloy / Fluent Bit / VictoriaLogs / ELK / OTel Collector Logs 或 `.dlq` 自动巡检服务。
  - **`blade_commerce_*` 商城表结构变更**：本期零触碰（已随 PG 18 集成测试回归验证 `postgres_manifest.json` 与 0 违规红线）。
  - 双仓单元测试、`-Race` 并发测试、Protobuf/Gateway/OpenAPI 三项契约门禁、AST 日志防回流静态门禁（`check-logging.go`）、真实 PostgreSQL 18 实库迁移集成测试及 Saber 单测/类型检查/样式审计/国际化审计/生产构建已随开发工单全部执行通过（详见第 6 节工程自动化验证摘要），本文档聚焦目标联调环境手工端到端验收。

---

## 3. 测试环境

| 项目 | 内容 |
| --- | --- |
| 前端版本 / 提交 | 待执行（部署包含 `REQ-2026-050` `FE-01`~`FE-03` 的 `Saber` 构建产物并登记提交号） |
| 后端版本 / 提交 | 待执行（部署包含 `REQ-2026-050` `BE-01`~`BE-08`、`000030` 迁移、同步后的 `openapi.yaml`/`policies.json` 与更新后 Nacos `blade-common-*.yaml` `Logging` 配置的 `go-blade` 服务并登记提交号） |
| 测试地址 | 待准备（隔离联调环境访问地址，严禁记录本机私有地址或生产地址） |
| 浏览器 | 待执行（现代 Chromium/Firefox/Edge，开启 DevTools Network & Console，验证 `1440px` / `1024px` / `375px` 视口及浅色/深色/自定义主色主题） |
| 测试账号 | 仅记录代号与最低权限（严禁记录密码、Token 或密钥）：<br/>• `LOG-ADMIN`：`log:api:list`、`log:error:list`、`log:usual:list`<br/>• `LOG-API-ONLY`：仅 `log:api:list`<br/>• `LOG-ERROR-ONLY`：仅 `log:error:list`<br/>• `LOG-USUAL-ONLY`：仅 `log:usual:list`<br/>• `USER-NO-LOG`：无任何日志查询权限的同租户普通已登录账号（可测试前端日志上报与越权拦截）<br/>• `TENANT-B-LOG`（归属另一租户）：`log:api:list`、`log:error:list`、`log:usual:list` |
| 测试数据 | • PostgreSQL 18 已执行至 `000030_log_system_hardening.up.sql`（含 4 条日志索引与 4 个 River Schema）。<br/>• 联调环境产生含多服务（如 `service-gateway`、`service-system`）、不同状态码（`200`/`400`/`401`/`403`/`500`）、含敏感查询串（如 `?token=test-val&password=test-pwd`）与含 LIKE 特殊字符（`%`、`_`）路径的 API 审计与异常日志记录。<br/>• 租户 B 同步产生至少 1 条审计日志、异常日志与通用日志，记录其 ID 供跨租户隔离测试。<br/>• **清理要求**：验收结束后关闭测试期临时开启的 `LogRetentionCleanup.Enabled`（恢复默认 `false`），按环境规范保留审计与异常日志。 |

---

## 4. 测试用例

> 结果只能填写：`未执行`、`通过`、`失败`、`阻塞`或`不适用`。执行时须开启浏览器 DevTools（Console 与 Network 面板）并配合服务端标准输出日志同步核验。

### TC-01 后端全微服务统一 UTC JSON 运行日志、四级语义与四路出口收口

- 优先级：P0
- 关联验收标准：`AC-001`、`AC-002`
- 模块与页面入口：8 个微服务进程 `stdout/stderr`、任意带登录态与 `traceparent` 的业务接口
- 依赖与执行方式：独立；手工
- 前置条件：8 个微服务均加载包含 `Logging` 配置段的 Nacos 配置并正常启动。
- 测试步骤：
  1. 抽检 `gateway`、`system`、`auth`、`desk`、`resource`、`ai`、`commerce`、`vpn` 启动阶段与请求处理阶段控制台输出。
  2. 携带登录态与自定义 `traceparent` 发起业务请求并触发 1 次业务警告与 1 次可控异常，核对日志 JSON 字段。
  3. 验证 River 后台任务调度与 `go-zero` 内部日志输出格式。
- 预期结果：
  1. 全部控制台日志均为合法单行 JSON，无 stdlib 纯文本杂音或 `logx` 非 JSON 混入。
  2. 每条日志均含 `ts`（UTC `RFC3339Nano`、`Z` 结尾）、`level`（`DEBUG`/`INFO`/`WARN`/`ERROR`）、`service`、`env`、`version`；请求上下文日志自动出现 `trace_id`、`span_id`、`tenant_id`、`user_id`；`WARN`/`ERROR` 或开启 `AddSource` 时 `caller` 指向真实业务代码行（非封装层）。
  3. River 调度日志遵循 `WARN` 级别过滤且不输出敏感任务参数（`EncodedArgs`）。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-02 网关脱敏 Access Log、gRPC 4xx/5xx 级别纠偏与 GORM 慢查询真 `WARN`

- 优先级：P0
- 关联验收标准：`AC-003`、`AC-004`
- 模块与页面入口：Gateway HTTP 入口、gRPC 服务端拦截器、`pkg/database` `GormLogger`
- 依赖与执行方式：独立；手工
- 前置条件：网关与下游服务已启用 `pkg/logger`。
- 测试步骤：
  1. 依次向网关发起：`GET` 查询请求（带 `?token=demo-secret&page=1`）、未鉴权 `401`、无权限 `403`、限流 `429` 以及触发健康探针 `/healthz/live`。
  2. 触发 1 次 gRPC 预期客户端错误（如参数校验 `400`/未找到 `404`）与 1 次内部故障/受控 `500`。
  3. 触发超过慢查询阈值的 SQL 与 `WithSensitiveSQL` 标记查询，核对数据库日志级别与脱敏内容。
- 预期结果：
  1. 网关对 `GET` 与 `401/403/429` 均输出 1 条结构化 `event="http.request"` 宽事件，Query 敏感参数已掩码、不含 Body，回填 `tenant_id`/`user_id`/`biz_code`；`/healthz/*` 为 `DEBUG` 不刷屏 `INFO`。
  2. gRPC 4xx 记 `WARN`、5xx/内部故障记 `ERROR`，Panic 场景输出脱敏堆栈且不向调用方泄露原始 `%v`；单次请求失败不会沿调用链重复放大多条 `ERROR`。
  3. GORM 慢查询与 `Warn` 输出真实 `WARN` 级别（无 `[WARN]` 字符串拼接），`caller` 指向业务调用点，`WithSensitiveSQL` 脱敏边界完好。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-03 审计与异常日志 URL Query 脱敏、超长列宽 rune 截断与指标解耦

- 优先级：P0
- 关联验收标准：`AC-005`、`AC-006`
- 模块与页面入口：`blade_log_api`、`blade_log_error`、Gateway `/metrics`
- 依赖与执行方式：独立；手工
- 前置条件：日志 MQ 异步消费链路运行正常。
- 测试步骤：
  1. 发起包含 `?token=secret1&password=secret2&phone=13800138000` 及超长中文/多字节 UTF-8 路径或查询参数（> 1024 字符）的写操作与异常请求。
  2. 在数据库或日志详情抽屉核对落库的 `query_params`、`path`、`error_type` 字段与写入时间戳（UTC）。
  3. 访问网关 `/metrics`，核对 `blade_logpipeline_events_total` 与 `blade_mq_publish_total` 计数增量。
- 预期结果：
  1. `query_params` 中 `token`/`password`/`phone` 等敏感键值全部被掩码脱敏，多部分文件上传保留 `[multipart/form-data]` 标记。
  2. 超长多字节 UTF-8 字段按 PostgreSQL 列宽安全 rune 截断入库，无 `SQLSTATE 22001` 错误或死信丢弃，无半截乱码字符。
  3. `blade_logpipeline_events_total{service,topic,result}` 独立上报入队/投递/降级/丢弃计数，`blade_mq_publish_total` 无双倍计数。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-04 迁移 `000030` 索引校验与 `LogRetentionCleaner` 留存清理保护

- 优先级：P0
- 关联验收标准：`AC-007`
- 模块与页面入口：PostgreSQL `blade_log_{api,error,usual}`、`services/system` `LogRetentionCleaner`
- 依赖与执行方式：涉及定时清理配置，须在隔离测试环境串行执行；手工
- 前置条件：PostgreSQL 已升级至迁移 `000030`；准备过期（> 30 天）与未过期 `blade_log_usual` 测试记录。
- 测试步骤：
  1. 在 PostgreSQL 核对 `idx_log_usual_create_time_id`、`idx_log_api_tenant_id_desc`、`idx_log_error_tenant_id_desc`、`idx_log_usual_tenant_time_id_desc` 存在，且 `public` Schema 保持 0 外键、0 业务 `CHECK`、0 非内部触发器、0 生成列。
  2. 确认默认配置下 `LogRetentionCleanup.Enabled` 为 `false`，过期记录不被误删。
  3. 在测试环境显式临时开启 `Enabled: true` 并触发清理周期，随后立即恢复 `Enabled: false`。
- 预期结果：
  1. 4 条索引生效且架构红线 0 违规，`blade_commerce_*` 表结构无任何变更。
  2. 默认关闭态零物理删除；临时开启后按 UTC 截断点有界分批删除过期 `blade_log_usual` 记录并完整保留未到期记录。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-05 系统异常日志页（`/monitor/log/error`）全量筛选与时间范围过滤对齐

- 优先级：P0
- 关联验收标准：`AC-008`、`AC-010`
- 模块与页面入口：`/monitor/log/error`（`error.vue`、`system-log/main.vue`、`GET /blade-system/log/error/list`）
- 依赖与执行方式：独立；手工
- 前置条件：以 `LOG-ADMIN` 登录，存在多条覆盖不同 `service_name`/`account`/`status_code`/`error_type`/`trace_id` 与时间的异常日志。
- 测试步骤：
  1. 在搜索栏依次按「服务」「账号」「方法」「请求路径（含 `%`/`_` 特殊字符）」「状态码」「Trace ID」「异常类型」「时间范围（`datetimerange`）」组合筛选，观察 DevTools Network 请求参数与表格结果。
  2. 点击「重置」按钮，核对全部筛选框（含服务名、状态码、时间范围）是否同步清空并回到第 1 页。
  3. 核对表格「时间」列显示格式是否与浏览器本地时区一致。
- 预期结果：
  1. `GET /blade-system/log/error/list` 准确传递 `service_name`/`account`/`method`/`path`/`status_code`/`trace_id`/`error_type`/`start_time`/`end_time`（ISO/RFC3339），筛选结果精确生效，LIKE 特殊字符按字面匹配不越界。
  2. 点击重置后所有筛选项（含 `dateRange`）与状态码输入全部清空，列表恢复默认分页。
  3. 后端返回的 UTC RFC3339 时间经 `formatLogTime` 格式化为本地可读 `YYYY-MM-DD HH:mm:ss`（`saber-mono` 等宽字体）。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-06 操作审计日志页（`/monitor/log/api`）服务名/时间范围筛选与 Trace ID 联动

- 优先级：P0
- 关联验收标准：`AC-008`、`AC-010`
- 模块与页面入口：`/monitor/log/api`（`api.vue`、`system-log/main.vue`、`GET /blade-system/log/api/list`）
- 依赖与执行方式：独立；手工
- 前置条件：以 `LOG-ADMIN` 登录 `/monitor/log/api`。
- 测试步骤：
  1. 输入「服务」（如 `service-gateway`）并选择「时间范围」点击查询，检查请求参数与返回列表。
  2. 点击列表中任意一条记录的「按此 Trace ID 筛选」漏斗按钮，核对 `traceId` 输入框回填与过滤结果。
  3. 核对列表响应 JSON 中不携带大体积 `request_body` 字段。
- 预期结果：
  1. 请求正确透传 `service_name`/`start_time`/`end_time` 且不发送 `error_type`；返回结果与时间区间准确匹配。
  2. 一键按 Trace ID 筛选正确收敛出同链路审计记录，时间列本地化可读。
  3. 列表响应 `request_body` 已裁剪置空，分页加载轻量快速。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-07 审计与异常日志抽屉按需加载详情、切行防竞态与跨租户/权限隔离

- 优先级：P0
- 关联验收标准：`AC-008`、`AC-010`
- 模块与页面入口：`/monitor/log/api`、`/monitor/log/error`（`DetailDrawer`、`GET /blade-system/log/{api,error}/detail`）
- 依赖与执行方式：涉及多账号切换；手工
- 前置条件：准备 `LOG-ADMIN`、`USER-NO-LOG`、`TENANT-B-LOG` 及租户 B 的日志 ID。
- 测试步骤：
  1. `LOG-ADMIN` 在审计日志与异常日志页分别点击某行「详情」，观察 Network 发起 `GET /blade-system/log/{api,error}/detail?id=...` 并渲染完整 `query_params`/`request_body`/`error_msg`/`stack_trace`（含自动折行与一键复制）。
  2. 在抽屉底部快速连续点击「下一条」「上一条」，验证无旧详情残留或晚到响应覆盖当前行；在 DevTools 断网模拟详情失败，验证抽屉展示错误态与「重新加载」重试恢复；关闭抽屉再重开其他行验证无旧数据串显。
  3. 以 `USER-NO-LOG` 访问页面与详情接口；以 `LOG-ADMIN` 尝试直接请求租户 B 的日志详情 ID。
- 预期结果：
  1. 详情抽屉仅在打开/切换记录时按需请求详情接口，展示格式化后的脱敏查询参数、请求体与完整异常堆栈，且抽屉顶部无违规 `<el-alert type="info">`。
  2. 快速切行无竞态错乱，失败态清空旧值并支持点击重试恢复，关闭后重置详情态。
  3. `USER-NO-LOG` 页面提示无权限、接口返回 403；跨租户查询租户 B 详情 ID 返回业务码 404（不存在），零跨租户数据泄露。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-08 业务运行日志页（`/monitor/log/usual`）时间范围筛选与 RFC3339 格式化

- 优先级：P0
- 关联验收标准：`AC-008`、`AC-010`
- 模块与页面入口：`/monitor/log/usual`（`usual.vue`、`GET /blade-system/log/usual/{list,detail}`）
- 依赖与执行方式：独立；手工
- 前置条件：以 `LOG-ADMIN` 登录 `/monitor/log/usual`。
- 测试步骤：
  1. 按「日志级别」（如 `ERROR`）与「时间范围」组合查询，核对 `GET /blade-system/log/usual/list` 参数与结果。
  2. 点击「重置」核对时间范围与全部条件清空。
  3. 点击某行「详情」检查抽屉内 `createTime` 本地化格式与脱敏详细数据展示；再以租户 A 账号请求租户 B 的 `GET /blade-system/log/usual/detail?id=...`。
- 预期结果：
  1. 筛选精确生效（后端已去除 `UPPER(log_level)` 保护索引），表格与抽屉时间统一经 `formatLogTime` 展示本地 `YYYY-MM-DD HH:mm:ss`。
  2. 重置同步清空时间范围并重新加载默认列表。
  3. 跨租户通用日志详情查询返回不存在（404）。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-09 前端 Axios `X-Trace-Id` 提取附着与 5xx 防堆栈刷屏提示

- 优先级：P0
- 关联验收标准：`AC-011`
- 模块与页面入口：Saber 全局请求层（`src/axios.ts`）
- 依赖与执行方式：独立；手工
- 前置条件：开启 DevTools Network 与 Console，确认网关响应头返回 `X-Trace-Id`（且跨域场景已暴露该响应头）。
- 测试步骤：
  1. 触发 1 次正常 4xx 业务校验失败（如重复名称或非法参数），核对页面错误提示与抛出的 `BladeBusinessError`。
  2. 触发 1 次 HTTP 500/502 服务端异常（含非静默与 `silentError: true` 场景），核对页面提示与 `BladeBusinessError.traceId`。
- 预期结果：
  1. 4xx 业务报错仅展示简洁业务提示，不追加多余 `Trace ID` 干扰文案，但异常对象 `BladeBusinessError.traceId` 已正确写入。
  2. 5xx 非静默异常保持简洁单行可读提示（附紧凑 `(Trace ID: ...)`），严禁向页面刷屏原始堆栈或 HTML；`silentError: true` 时不弹出全局提示。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-10 前端全局错误捕获（`onerror` / `unhandledrejection`）、防风暴去重与上报闭环

- 优先级：P0
- 关联验收标准：`AC-011`
- 模块与页面入口：Saber 全局错误插件（`src/error.ts`、`src/store/logs.ts`、`src/page/index/top/top-logs.vue`）→ `POST /blade-system/log/usual/report` → `/monitor/log/usual`
- 依赖与执行方式：独立；手工
- 前置条件：以已登录账号进入 Saber，开启 DevTools Console。
- 测试步骤：
  1. 在控制台模拟派发 `ResizeObserver loop completed with undelivered notifications.` `ErrorEvent`，观察顶部错误日志角标计数。
  2. 连续 3 秒内触发 3 次相同的运行时异常（或未捕获 Promise 拒绝携带含 `traceId` 的 `BladeBusinessError` 及含 `Bearer`/`password=`/`?token=` 的文本），打开顶部错误日志弹窗检查记录条数、`Trace ID` 列（含一键复制）与脱敏内容；间隔 > 3 秒再次触发确认可重新记入。
  3. 点击「上传服务器」（核对 `confirmAction` 确认框），上传成功后前往 `/monitor/log/usual` 查询对应 `serviceId = saber-web` 记录并展开详情。
- 预期结果：
  1. `ResizeObserver loop` 噪声被过滤不记入本地日志。
  2. 3 秒短窗口内相同 `type + message + info` 仅记录 1 条，敏感凭据已全部掩码为 `******`，`top-logs.vue` 正确展示 `Trace ID` 列且可一键复制。
  3. 上报成功后在 `/monitor/log/usual` 详情的脱敏 `params.info` 中可检索到结构化 `traceId` 与定位元数据（`filename`/`lineno`/`colno` 或 `code`）。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-11 三视口（`1440px` / `1024px` / `375px`）响应式与浅色/深色/自定义主色主题核验

- 优先级：P1
- 关联验收标准：`AC-010`、`AC-012`
- 模块与页面入口：`/monitor/log/api`、`/monitor/log/error`、`/monitor/log/usual`、顶部错误日志弹窗
- 依赖与执行方式：独立；手工
- 前置条件：以 `LOG-ADMIN` 登录。
- 测试步骤：
  1. 在 `1440px`、`1024px`、`375px` 三档视口下依次检查三类日志页搜索栏（含时间范围选择器与折叠/展开）、表格横向滚动、分页条、详情抽屉与 `top-logs.vue` 弹窗。
  2. 依次切换浅色模式、深色模式（`html.dark`）及自定义主色，检查时间戳等宽字体、状态码/日志级别 `StatusTag`、`CopyChip` 与代码堆栈区对比度。
- 预期结果：
  1. 三档视口下筛选、查询、重置、分页与抽屉关闭/翻页按钮均完整可达，无按钮遮挡或容器溢出塌陷。
  2. 深浅主题与自定义主色下视觉对比度清晰一致，无原始硬编码色值导致的白底白字或暗底黑字问题；Console 零报错。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

### TC-12 中英双语切换与防回流静态门禁复验

- 优先级：P1
- 关联验收标准：`AC-009`、`AC-012`
- 模块与页面入口：`/monitor/log/{api,error,usual}`、`top-logs.vue`、Saber 顶部语言切换器
- 依赖与执行方式：独立；手工
- 前置条件：以 `LOG-ADMIN` 登录。
- 测试步骤：
  1. 在简体中文（`zh-cn`）与 English（`en`）之间切换，完整巡检三类日志页面的新增筛选项（服务名称占位符、时间范围、开始/结束时间）、详情抽屉及 `top-logs.vue` 的 `Trace ID` 列。
  2. 核对浏览器 Console 是否有 i18n 缺失 Key 告警。
- 预期结果：
  1. 中英双语全部词条准确切换，无原始 i18n Key 外露、无英文模式下硬编码中文残留，长文案布局无错位。
  2. Console 零 i18n 告警。
- 实际结果：待执行
- 结果：未执行
- 证据/缺陷：无

---

## 5. 缺陷记录

| 缺陷编号 | 关联用例 | 严重级别 | 问题描述 | 状态 |
| --- | --- | --- | --- | --- |
| — | — | — | 暂未执行，待目标联调环境验收后登记 | — |

---

## 6. 测试汇总

| 指标 | 数量 |
| --- | ---: |
| 用例总数 | 12 |
| 通过 | 0 |
| 失败 | 0 |
| 阻塞 | 0 |
| 不适用 | 0 |
| 未执行 | 12 |

### 测试结论

- **结论**：待执行
- **未完成项**：全部 12 项目标联调环境手工端到端验收用例（`TC-01` ~ `TC-12`）尚未执行。
- **遗留风险与已知环境说明**：
  - **发布顺序要求**：部署须严格遵循「PostgreSQL `000030` 迁移 → Nacos `blade-common-*.yaml` `Logging` 配置同步 → `system` 及各业务微服务 → `gateway` → `Saber`」顺序，确保前端按需详情接口（`/blade-system/log/{api,error}/detail`）与新筛选参数就绪。
  - **`go.mod` 存量基线说明**：`GOWORK=off go mod tidy -diff` 核验显示 `REQ-2026-050` 涉及的 8 个模块（`api`、`scripts`、`services/ai`、`services/desk`、`services/gateway`、`services/resource`、`services/system`、`services/vpn`）均达到 **0 `go.mod` 漂移**；仓库中另有 3 处既有存量基线漂移（`pkg/go.mod` 缺 `github.com/kylelemons/godebug v1.1.0 // indirect`、`services/auth/go.mod` 中 `golang-jwt/jwt/v5` 直接测试依赖、`services/commerce/go.mod` 缺 `gorm.io/driver/sqlite` 与 `mattn/go-sqlite3`），为避免影响既有基线与 `REQ-2026-049` 边界，本期刻意保持未触碰。
  - **Phase 2 暂缓范围**：集中式日志采集检索栈（Loki+Alloy / VictoriaLogs 等）与日志 MQ 死信（`.dlq`）巡检服务化已沉淀至规划工单 `P2-01`，本期仅确保单行 UTC JSON 格式与脱敏边界完全就绪。
- **双仓工程自动化验证摘要**（均已由独立复核员复跑确认，不可替代上述目标环境手工业务验收）：
  - **`go-blade` 后端（`BE-01` ~ `BE-08` 全量独立复核通过）**：
    - `gofmt -l`：**CLEAN**；`bash -n scripts/check.sh`：**PASS**（exit 0）。
    - 日志防回流静态门禁 `go run ./scripts/check-logging.go`：**PASS**（扫描 449 个 Go 源文件，0 处 `logx` / 业务侧 stdlib `log.*` / `fmt.Print*` 违规）；`cd scripts && go test -v -count=1 ./internal/checklogging/...`：**PASS**（正反例 2/2）。
    - Protobuf 与契约一致性门禁：`.\scripts\check-proto.ps1` **PASS**；`sync-rpc-policies.go -check` **PASS**（29 条规则无漂移）；`gen-gateway.go -check` **PASS**；`gen-openapi.go -check` **PASS**（704556 字节无漂移）。
    - 全工作区竞态检测门禁 `.\scripts\check.ps1 -Target all -Race`（`CGO_ENABLED=1 -race`）：**ALL PASS**（`scripts` 10 个包全通过；全部 10 个核心模块全通过：`api` 5.57s、`pkg` 29.43s、`auth` 159.95s、`gateway` 125.3s、`system` 27.52s、`desk` 8.09s、`resource` 9.39s、`commerce` 28.27s、`ai` 10.39s、`vpn` 12.48s）。
    - 真实 PostgreSQL 18 实库端到端集成测试（基于 `deploy/docker-compose/testing.yml` 独立临时 `postgres:18-alpine` 容器，验收完毕后已彻底销毁，0 残留）：
      - `go run ./scripts/cmd/migrate -dir deploy/sql/postgresql/migrations`：**PASS**（`000001`–`000030` 迁移、4 个 River Schema `[river_auth river_commerce river_system river_desk]` 与 `public` 零外键/CHECK/触发器/生成列架构红线全部通过）；
      - `scripts/internal/migrateverify` (`-tags=integration`)：**PASS**（5/5，含 `000030` 索引与红线验证，2.931s）；
      - `pkg/database` & `pkg/job` (`-tags=integration`)：**PASS**（3.058s / 6.538s）；
      - `services/system/...` (`-tags=integration`)：**PASS**（8 个测试包全通过，`internal/server` 24.219s、`test` 8.121s）；
      - `services/commerce/internal/schema` (`-tags=integration`)：**PASS**（16/16 升级与架构红线回归测试全部通过，19.600s）。
  - **`Saber` 前端（`FE-01` ~ `FE-03` 全量独立复核与门禁通过）**：
    - `node --test scripts/system-log.test.mjs`：**PASS（9/9）**（覆盖 `formatJsonPretty`、`formatLogTime`、`toLogQueryTime`、四类 tone、`systemLogs.ts` 三类筛选与详情 DTO、`logs.ts` 脱敏/3s 防风暴去重/预算感知防二次套壳、`axios.ts` `X-Trace-Id`/`BladeBusinessError.traceId`/5xx 提示、`error.ts` `window.error`/`unhandledrejection`/`ResizeObserver` 过滤与 HMR 幂等、及 `main.vue`/`usual.vue` 结构回归）。
    - `pnpm run test:session`：**PASS（60/60）**。
    - `pnpm run test:oidc`：**PASS（17/17）**。
    - `pnpm run type-check`：**PASS**（exit 0）。
    - `pnpm run style-audit`：**PASS**（0 新增 error，0 陈旧基线与陈旧例外）。
    - `pnpm run i18n-audit`：**PASS**（5539 locale keys checked, 323 source files scanned, 0 whitelist）。
    - `pnpm run test:i18n`：**PASS（8/8）**。
    - `pnpm run build`：**PASS**（2449 modules transformed, exit 0）。

---

## 7. 验收标准覆盖矩阵

| 验收标准 | 需求说明摘要 | 自动化门禁覆盖 | 手工验收用例 | 覆盖状态 |
| --- | --- | --- | --- | --- |
| `AC-001` | 全微服务统一 UTC `RFC3339Nano` 单行 JSON，无 stdlib 纯文本杂音 | `BE-01` / `BE-06` / `BE-07` / `BE-08` (`check-logging.go` 449 文件 0 违规) | `TC-01` | 已覆盖（自动化通过，手工待执行） |
| `AC-002` | `ctx` 自动提取 `trace_id`/`span_id`/`tenant_id`/`user_id`；`caller` 指向真实调用点 | `pkg/logger` & `pkg/rpc` & `pkg/database` `-race` 单测 | `TC-01`、`TC-02` | 已覆盖（自动化通过，手工待执行） |
| `AC-003` | 网关 `GET` 与 `401/403/429` 脱敏 Access Log；gRPC 4xx `WARN` / 5xx `ERROR` / 脱敏 Panic 堆栈 | `services/gateway` & `pkg/rpc` `-race` 单测 | `TC-02` | 已覆盖（自动化通过，手工待执行） |
| `AC-004` | GORM 慢查询与 `Warn` 真 `WARN` 级别且保留 `WithSensitiveSQL` 边界 | `pkg/database` `-race` 与 PG 18 集成测试 | `TC-02` | 已覆盖（自动化通过，手工待执行） |
| `AC-005` | 含 `token`/`password`/`phone` 等参数的 URL Query 在审计与异常日志中被掩码脱敏 | `pkg/auditlog` & `pkg/errorlog` `-race` 单测 | `TC-03` | 已覆盖（自动化通过，手工待执行） |
| `AC-006` | 超长字段安全 rune 截断入库不报 PG `22001`；`blade_mq_publish_total` 无双倍计数 | `pkg/logpipeline` & `services/system` `-race` 与 PG 18 集成测试 | `TC-03` | 已覆盖（自动化通过，手工待执行） |
| `AC-007` | `000030` 迁移符合零外键/CHECK/触发器/生成列红线；`LogRetentionCleaner` 按 UTC 清理 `blade_log_usual` | PG 18 `cmd/migrate`、`migrateverify` (5/5) 与 `commerce/internal/schema` (16/16) | `TC-04` | 已覆盖（自动化通过，手工待执行） |
| `AC-008` | `ListErrorLogs` 补全筛选精确生效；跨租户 `GetAuditLog`/`GetErrorLog`/`GetUsualLog` 被拒绝 | `services/system` & `services/gateway` `-race` 与契约门禁 | `TC-05`、`TC-06`、`TC-07`、`TC-08` | 已覆盖（自动化通过，手工待执行） |
| `AC-009` | `scripts/check.{ps1,sh}` 防回流静态门禁与 `-Race` 全仓测试通过，既有改动零丢失 | `.\scripts\check.ps1 -Target all -Race` 全绿 | `TC-12` | 已覆盖（自动化通过，手工待执行） |
| `AC-010` | Saber 三类日志页筛选条件对齐、时间范围、RFC3339 本地格式化与抽屉按需加载详情 | `scripts/system-log.test.mjs` (9/9) + `type-check` / `style-audit` | `TC-05`、`TC-06`、`TC-07`、`TC-08`、`TC-11` | 已覆盖（自动化通过，手工待执行） |
| `AC-011` | 前端 Axios 报错携带 `X-Trace-Id`，`window.onerror` 与 `unhandledrejection` 脱敏节流捕获 | `scripts/system-log.test.mjs` (9/9) + `test:oidc` (17/17) + `test:i18n` (8/8) | `TC-09`、`TC-10` | 已覆盖（自动化通过，手工待执行） |
| `AC-012` | Saber 全套检查（单测/`test:session`/`type-check`/`style-audit`/`i18n-audit`/`test:i18n`/`build`）全绿，文档同步 | 全部 8 项 Saber 门禁实测全绿 | `TC-11`、`TC-12` | 已覆盖（自动化通过，手工待执行） |

---

## 8. 变更记录

| 日期 | 版本 | 变更内容 | 修改人 |
| --- | --- | --- | --- |
| `2026-12-07` | `0.1` | 初稿：依据 `REQ-2026-050`、`DB-REQ-2026-050`、`DESIGN-REQ-2026-050` 与双仓实际实现建立 12 项目标环境手工验收用例、`AC-001`~`AC-012` 覆盖矩阵，并如实汇总双仓自动化门禁与 PostgreSQL 18 实库集成测试结果 | Antigravity |
