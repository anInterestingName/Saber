# Batch 5 资源与实时通知详细设计

## 1. 文档信息

DESIGN-REQ-2026-018，版本0.1，开发中；创建/最后更新2026-11-09。设计负责人Codex，评审人待指定。
关联：[需求](../requirements/REQ-2026-018-go-blade-batch5.md)、[数据库](../database/DB-REQ-2026-018-go-blade-batch5.md)、[手工验收](../test/TEST-REQ-2026-018-go-blade-batch5.md)、[索引](../requirements-index.md)。

## 2. 设计摘要与范围

Resource持有配置和附件归属，Gateway继续泛型桥接、统一响应与权限校验。按配置内容摘要缓存Provider实例，每次选择配置仍查数据库，不使用启用状态缓存；因此其他副本能看到切换，历史存储仍可实例化。引用位置不可变，凭据可轮换（持有对象的memory实例例外）。

前端新增resource/oss与resource/attach，复用usePagedList、useTableSelection、useCrudPermission及已有搜索、列表、分页、FormDialog。失败保留输入或选择；全部ID为字符串。全局NoticeRealtime组件随主布局挂载，Pinia保存通知状态，公告页提供开关和重试。无新第三方依赖。

## 3. 架构及技术流程

```mermaid
flowchart LR
  UI[Vue资源页] --> AX[统一Axios]
  AX --> GW[Gateway泛型桥接与RBAC]
  GW --> RPC[Resource gRPC]
  RPC --> DB[(附件原存储归属)]
  RPC --> OSS[原配置对应的对象存储]
  Desk[Desk事务事件] --> MQ[Redis Streams或Kafka广播]
  MQ --> SSE[多个Gateway SSEHub]
  SSE --> Stream[Axios fetch adapter字节流]
  Stream --> State[通知状态与列表更新提示]
```

读取/签名/删除先查询同租户附件，再按storage_config_id和位置指纹定位，解析失败不回退到当前存储。默认附件仅在默认位置摘要一致时访问；部署修改位置须保留历史位置。存量绑定校验是辅助核验，不证明同大小对象就是原对象。

## 4. API契约与权限

权威定义在go-blade api/proto/resource/v1/resource.proto和api/openapi/openapi.yaml。HTTP使用统一Response/IPage。

| 操作 | 路径/参数 | 权限与响应 |
| --- | --- | --- |
| 配置查询 | GET /blade-resource/oss/list，current/size/category/oss_code | oss:list；records含掩码密钥 |
| 配置保存 | POST /blade-resource/oss/submit，snake_case字段 | oss:add；data.id字符串；不借status启用 |
| 启用 | POST /blade-resource/oss/enable，JSON id | oss:add；data.success |
| 配置删除 | POST /blade-resource/oss/remove，JSON ids字符串数组 | oss:delete；整批校验，data.affected |
| 附件查询 | GET /blade-resource/attach/list，current/size/original_name/extension | attach:list；含storage_config_id/storage_state |
| 附件删除 | POST /blade-resource/attach/remove，JSON ids | attach:delete；data.affected及results逐项状态 |
| 归属核对 | POST /blade-resource/attach/bind-storage，JSON id/storage_config_id | 同时oss:add和attach:delete；仅允许unbound |
| 下载 | GET /blade-resource/oss/endpoint/presigned-url，method=GET/objectKey | 登录与同租户元数据；原存储签名 |
| 公告流 | GET /blade-desk/notice/stream | 登录；event-stream或统一JSON503 |

删除结果state为deleted、already_deleted、not_found、object_failed、metadata_failed、storage_unavailable。整批业务执行成功不表示每条删除成功，前端必须逐项判断。对象成功但SQL失败需重试完成清理；不可泄露存储错误原文或秘密密钥。

## 5. SSE生命周期与认证边界

复用@/axios的fetch adapter与responseType=stream，沿用认证头、租户头、会话代际和RefreshToken单次轮换，不建立第二套Token逻辑。Axios对流式JSON错误解码，后台失败局部展示，取消请求不弹全局错误。

流解析处理UTF-8、CR/LF/CRLF、多行data和256KiB帧上限；以MQ消息ID去重256项，保证同一公告的再次编辑仍可提示。仅消费匹配当前租户且结构有效的公告。connected/resync提示用户刷新列表，不自动替换正在编辑的内容，不承诺断线重放。

服务端15秒心跳；队列32满后发送断开信号，流提示resync后关闭。go-zero 1.7的零超时会继承全局值，因此独立路由显式设6分钟并扩展HTTP服务器写期限，JWT到期或最长5分钟后重连鉴权。底层支持时尽力设置10秒单次写截止，完整网关包装链不保证支持。Metrics包装器透传Flush，真实HTTP回归验证超过普通请求短时限仍收到事件。客户端45秒无字节中止，指数退避约1/2/4/8/16/30秒并加随机抖动，六次后暂停；稳定连接30秒重置预算。Token更新、登录身份变化、关闭开关、退出和布局卸载取消旧流与定时器，旧响应不再消费。

Gateway配置sseEnabled=false（需重启并重连）或MQ关闭时返回JSON503，停止自动重连，可手动尝试恢复。前端VITE_APP_NOTICE_SSE=false控制初始关闭。Memory Broker仅是本地测试/开发事件通路，不是跨进程MQ证明；生产多实例需真实Redis Streams/Kafka和一致Topic/广播配置。

## 6. 测试、发布与工程验证

后端scripts/check.ps1覆盖八模块格式/vet/全部现有测试；新增storage回归、Gateway Batch5契约与权限/广播、SSE慢消费；check-proto.ps1核对生成物。前端type-check、build:prod及离线verify-batch5.cjs覆盖解析、取消、更新/租户过滤、Token刷新、退避/降级及资源请求形状。

工程结果和精确日志见go-blade的.scratch/frontend-microservices-integration/batch5-execution.md；正式12项用例保持未执行。没有运行浏览器、真实存储、目标MySQL或跨进程MQ验收。发布顺序和回退限制见数据库设计，生产发布未执行。

## 7. 报表研究及后续

研究成果位于go-blade docs/research/report-engine-selection.md，比较UReport/jsreport/JasperReports并列官方来源、JSON契约及38/39拆分。推荐尚未批准，不在本批部署或实现报表。UReport及其iText依赖许可需分开核对；jsreport发行版商业模板限制也不能忽略。

## 8. 变更记录

2026-11-09，0.1：Batch 5工程实现、契约和待验收边界，Codex。
