# Saber 可选 OIDC / PKCE 详细设计文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 设计编号 | DESIGN-REQ-2026-019 |
| 关联需求 | [REQ-2026-019](../requirements/REQ-2026-019-oidc-pkce.md) |
| 版本 / 状态 | 0.2 / 工程实现完成、待目标环境验证 |
| 负责人 / 评审人 | Codex / 待指定 |
| 迭代 / 更新日期 | go-blade 工单52 / 2026-11-10 |
| 测试 | [TEST-REQ-2026-019](../test/TEST-REQ-2026-019-oidc-pkce.md) |

## 2. 设计摘要与范围

用户已明确确认采用可选 public SPA + PKCE，默认关闭；保留轻量 HMAC JWT。由 Hydra 管理授权码、协议客户端与非对称密钥；Auth 管理用户认证和授权 Claims。首期不使用 refresh_token，避免将两套刷新协议混用。BFF 是不同会话架构，若后续改用需重新调整设计。

| 层级 | 改动 |
| --- | --- |
| 前端 | `config/oidc.ts`、`api/oidc.ts`、`utils/oidc.ts`、`page/login/oidc-flow.vue`，登录入口、静态公开路由及 user/session 标识 |
| 后端 | Auth Consent 查询/拒绝与当前身份重读；Gateway 泛型桥接；JWKS 严格策略及 Hydra ext 声明映射 |
| 契约 | Auth Proto/生成代码、OpenAPI 查询与取消字段 |
| 数据库 | 不涉及业务数据库变化；Hydra 独立协议数据库沿用已有编排 |
| 新依赖 | `jose` 6.1.3，用于浏览器标准 JWT/JWK 签名和声明校验；锁文件同步 |

## 3. 架构与状态

```mermaid
sequenceDiagram
  participant S as Saber
  participant H as Hydra Public
  participant G as Gateway/Auth
  participant A as Hydra Admin
  S->>H: authorize(code, S256, state, nonce, audience)
  H-->>S: login_challenge
  S->>G: 凭据与验证码
  G->>A: accept login(subject=tenant:user)
  H-->>S: consent_challenge
  S->>G: 查询并确认/取消授权
  G->>A: accept/reject consent
  H-->>S: code + state
  S->>H: token(code + verifier, client_id, no secret)
  S->>H: JWKS
  S->>S: 验签、nonce、issuer、受众及租户绑定
  S->>G: 恢复当前用户与菜单
```

状态为未登录 → 事务等待 → 身份认证 → 授权确认 → 验证回调 → 已登录；任一失败不建立会话。登出为先吊销 API 访问 → Hydra revocation → RP end_session → 用户确认 Logout Challenge → 返回并检查 state。网络失败清理本地会话并保留错误结果，不冒充完成 SSO 退出。

## 4. API 契约

| 路径 | 输入 | 输出 |
| --- | --- | --- |
| GET `/blade-auth/oauth/login` | login_challenge | client_id、skip、可选 redirect_to |
| POST `/blade-auth/oauth/login` | challenge、租户、账号密码、验证码 | redirect_to |
| GET `/blade-auth/oauth/consent` | consent_challenge | client_id、client_name、requested_scope；不自动授权 |
| POST `/blade-auth/oauth/consent` | consent_challenge、grant_scope、reject、remember、remember_for | redirect_to；取消由 Hydra 返回 access_denied |
| POST `/blade-auth/oauth/logout` | logout_challenge 或已有 Access Token | redirect_to 或 revoked |

网关接口沿用统一响应，scope 必须属于 Hydra 原始请求；记忆授权最多一天。协议 Discovery/token/JWKS/revocation 使用同一 Axios 实例的显式协议模式，不携带 Blade 认证头、Cookie 或旧刷新逻辑，不套业务响应码。非协议业务调用不使用该标识。

## 5. 认证、租户与并发边界

- 32字节独立随机 state/nonce/verifier；事务仅保存在 sessionStorage，10分钟过期；验证回调时立即单次删除事务并清理 code/state 地址栏。
- 验证两个 Token 的 RS256/JWKS/issuer/exp，各自受众为 client_id 与 API audience；ID Token 另验 nonce、iat、azp、可用时 at_hash。API Token 的 ext.category 必须为 access_token，subject、user_id、tenant_id 与 ID Token/开始登录租户一致。
- Gateway 开启 JWKS 时配置精确 issuer 和 API audience，拒绝缺失 exp/访问类型、错租户主体、ID Token 及无效签名；key 缓存按 kid 支持轮转。
- Consent 和 skip 登录从数据库重读当前账号与角色，不信任已缓存的 Hydra Context；冻结或删除账号不能恢复授权。
- OIDC 会话保存 authMethod、Access Token、ID Token 和有效期，不存 client_secret/Refresh Token。原版本化会话及请求 generation 防护继续使用。清理会话也清理待完成登录事务，旧回调不能复活退出状态；晚到的登出回调不能清除新会话。
- 多 Gateway 即时注销依赖共用 Redis 黑名单；仅进程内回退不是跨副本保证。浏览器令牌存储仍受 XSS 威胁，此方案不是 HttpOnly Cookie BFF。

## 6. 配置与发布影响

前端样例 `.env.oidc.example`；后端完整操作说明为 go-blade `docs/oidc-pkce.md`，public client 样例为 `deploy/hydra/saber-spa.json`。部署必须统一 issuer、精确 callback/post_logout 地址、Hydra Public CORS、Auth Admin 内网地址和 Gateway JWKS 受众。生产 HTTPS；只有 loopback 开发允许 HTTP。

首期独立预注册 saber-spa，不依赖尚未完成的工单32客户端管理。OIDC 提供方与全局强制推广仍以 ADR-0001 的采纳范围为准。回退时关闭入口并重构建；若要立即失效已有会话，另执行受控吊销或停止 JWKS 接受，不能只隐藏按钮。

## 7. 测试与验证

工程检查命令：`pnpm run type-check`、`pnpm run build`、`pnpm run test:oidc`；后端 `scripts/check.ps1`、`scripts/check-proto.ps1`。单元测试模拟传输并用真实 RSA/JWKS 验证成功、篡改、nonce/租户/受众、取消、到期、重放、登出和会话竞争。

真实 Hydra、浏览器、CORS、滚动密钥、双租户和多 Gateway 注销由测试文档手工执行。当前只执行工程检查及隔离单元/集成回归，不将这些目标环境用例记为通过。静态布局复用认证容器，响应式/主题/语言仍需页面核验。

## 8. 变更记录

| 日期 | 版本 | 内容 | 修改人 |
| --- | --- | --- | --- |
| 2026-11-10 | 0.1 | 首次实现可选 SPA 闭环，保留 JWT 与手工验收边界 | Codex |
| 2026-11-10 | 0.2 | 同步用户确认的SPA接入方式，不改变代码与测试范围 | Codex |
