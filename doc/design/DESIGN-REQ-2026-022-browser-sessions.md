# 浏览器会话详细设计

## 1. 文档信息

DESIGN-REQ-2026-022，版本 0.3，开发中。负责人 Codex，评审人待指定。创建于 2026-11-17，更新于 2026-11-19。[需求](../requirements/REQ-2026-022-browser-sessions.md)、[数据库](DB-REQ-2026-022-browser-sessions.md)、[测试](../test/TEST-REQ-2026-022-browser-sessions.md)。

## 2. 设计摘要与范围

Auth 内部维护随机会话及已消费摘要，以共享数据库为权威；Gateway 控制 Cookie、来源与 CSRF；Saber 仅保管短 Token。复用 pkg/jwt 单次签发选项、泛型网关桥接、既有完整认证与统一响应。默认关闭，不修改共享 JWTHandler 的期限，不改变旧非浏览器双令牌契约。

## 3. 总体设计

Saber → 同源反向代理 → Gateway session端点 → Auth session RPC → 共享 MySQL；System 和 Auth 身份恢复直接更新各自拥有的用户安全/邮箱修订。不存在跨服务 internal 引用。Redis 黑名单沿用现有底座，不承担会话轮换正确性。无新增运行时依赖。

## 4. 核心流程设计

登录复用 VerifyCredentials，严格邮箱消费登录用途事务；随后事务内按租户→用户锁定，比较完整认证时的密码/修订快照，再建会话。刷新先用随机选择器定位所有者，事务内按租户→用户→会话固定顺序加锁；从权威行重读身份、状态、策略、邮箱资格与角色。每轮生成新 verifier，只保存 SHA-256 摘要；旧摘要保留至绝对期限。匹配已消费摘要时提交族撤销，再向调用方返回认证失败，不能用事务错误回滚撤销。

所有签发发生在安全状态锁边界内；System密码/状态更新与安全修订在同一 SQL UPDATE 写入，邮箱恢复/绑定沿用原子 email_revision。普通期限86400秒，记忆2592000秒；Access取900秒与剩余绝对期限的较小值。响应丢失不重放旧凭据，客户端保留禁止恢复意图并要求完整认证。

## 5. 后端设计

新模型仅位于 Auth internal，详见数据库设计。BrowserSessionEnabled 显式开关；BrowserSessionPolicyVersion 缺省1，升级时必须单调递增。冻结/删除、租户禁用、密码摘要或安全/邮箱修订改变、严格策略认证因素不足均拒绝刷新。取消保持复用 LogoutBrowserSession。退出不要求有效访问令牌；已知未过期访问令牌按 sid 校验后加入黑名单。

## 6. API 契约

| HTTP | 方法 | 内容 |
| --- | --- | --- |
| /blade-auth/session/config | GET | enabled、rememberedDays、ordinarySeconds、accessSeconds |
| /blade-auth/session/csrf | GET | 受来源校验，设置HttpOnly随机预认证Cookie，返回与当前恢复Cookie绑定的HMAC CSRF |
| /blade-auth/session/login | POST | tenantId/account/password/captchaKey/captchaCode/transaction/emailCode/rememberLogin |
| /blade-auth/session/refresh | POST | JSON空对象；从Cookie提取凭据，忽略前端身份/期限 |
| /blade-auth/session/logout | POST | JSON空对象；Cookie撤销族并清Cookie |

公开结果含access_token、expires_in、sessionId、tenantId、remembered、authenticatedAt、absoluteExpiresAt、sessionVersion，绝不包含credential/refresh_token。内部RPC的credential只在可信网络传输。详细契约以go-blade `api/proto/auth/v1/auth.proto` 和 `api/openapi/openapi.yaml` 为准。无列表接口。

## 7. 前端设计

session v2 以 sessionStorage 保存当前标签短 Token。localStorage 保存 generation、退出意图、认证方法和登录表单偏好。启动、路由守卫与 Axios 复用 Store 单飞动作。Cookie 变更共用 Web Locks。另一标签修改身份或退出时重建页面，清理组件驻留数据。恢复时重取 CSRF。OIDC 会话及其新标签不会探测本地恢复入口。

保持登录偏好按浏览器来源、租户和输入账号保存。同一租户有最近勾选的账号时，表单初始化一并回填账号与偏好，显式传入的账号优先。未填写账号时保存租户内草稿，账号编辑完成或提交时归入对应账号。完整登录成功后，将所用邮箱别名关联到服务端返回的规范账号，供取消保持时清理。同源其他标签的登录表单响应存储变更。存储不可写时仍可提交当前表单选择。

登录表单使用稳定的原生 name、id 和 autocomplete，由 Element Plus v-model 接收 input/change。密码保存和填充交由浏览器原生密码管理器。严格邮箱第二步保留本次事务必要密码，成功、取消、更换上下文或卸载时清理。填充不自动提交。临近绝对期限停止提前 30 秒调度，避免末秒刷新循环。到期与网络或服务暂不可用在登录页分别提示。无凭据时进入普通登录。

## 8. 数据库、配置与发布影响

新增000016迁移；Auth安全修订及会话表不回填历史授权。生产Cookie为__Host-blade-session，HttpOnly/Secure/Lax，Path=/、无Domain；长期Max-Age只取剩余秒数。普通不设期限。Development只允许回环HTTP，使用不同Cookie名称。前端保留Referer或浏览器Origin供初始化校验；no-referrer部署需先验收。

## 9. 安全、测试与可观测性

CORS精确来源白名单统一处理OPTIONS和实际响应；禁止任意Origin凭据回显。POST要求JSON、16KiB有界正文、来源+绑定Cookie的CSRF；响应no-store。泛型桥接响应钩子设置Cookie后只输出公开VO。审计不采集认证头，新增credential/csrf/cookie掩码；测试证据不得记录凭据。

自动验证覆盖时钟、共享DB竞争、事务失败、重放/未知摘要、来源/CSRF、System安全事件、存储/单飞/退出意图及OIDC回归。原生浏览器与独立进程验收见测试文档。

## 10. 发布与回滚

完整步骤见go-blade `docs/browser-sessions.md`。先迁移共享库，再部署兼容后端，配置HTTPS同源、来源和共享密钥，隔离租户验收后才开启新通道，最后发布v2前端。回退须先停止新会话签发并撤销新增族，再回退应用；不得回滚修订或还原v1 Token。旧普通客户端继续原有契约。

## 11. 风险、评审与变更

2026-12-09 / 0.4（WO-BS-01 / WO-BS-03）：前端收敛瞬态故障与鉴权拒绝边界：`src/axios.ts` 导出 `isSessionAuthRejection`，在 pre-refresh 与 40001 重试失败时仅对明确鉴权拒绝或无本地会话触发 `notifySessionExpired()`；`src/store/user.ts` 在锁内重检 `sessionVersion` 避免重复轮换，瞬态异常保留本地会话并支持可见+联网后的有限退避重试（5s/15s/30s），`EnsureSession` 命中未临期本地会话直接跳过冗余轮换，`FedLogOut()` 不再写入 `logoutIntent`；`src/permission.ts` 避免 `/login` 在 `sessionNotice === 'unavailable'` 时二次探测；`src/store/noticeRealtime.ts` 在隐藏或离线时主动暂停 SSE 连接并在恢复后重连。

2026-11-19 / 0.3 新增按账号回显的保持登录偏好，密码保存交由浏览器原生流程。

2026-11-17 v0.1：实现完成待目标验收。长会话属于本地JWT；不为OIDC签发本地HMAC授权。短Token离线有效窗口、无Web Locks降级、原生密码库无法由页面保证和目标HTTPS部署均须验收确认。


2026-11-17 / 0.2：本机 dev-go 已应用000016，注册与浏览器会话已启用，服务由用户手动启动。说明收进问号提示，注册并入既有底部链接；修复输入账号误清除保持选择，跨邮箱步骤提交回归通过。前端类型、27项会话/页面测试、17项OIDC及生产构建通过。Chrome实际检查1440/1024/375深浅主题，无水平溢出；注册入口可打开表单，勾选后输入账号保留。完整目标验收继续保留未完成状态。
