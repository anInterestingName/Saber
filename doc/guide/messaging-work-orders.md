# Saber 统一消息与实时推送系统重构工单规划

## 1. 文档元信息与现状基线

- **基线仓库**：`Saber`
- **关联后端文档**：`go-blade/docs/adr/0006-unified-messaging-and-realtime-push.md` · `go-blade/docs/messaging-system-design.md` · `go-blade/docs/messaging-work-orders.md`
- **预留关联需求编号**：`REQ-2026-061`（待评审确认后登记至 `doc/requirements-index.md`）
- **当前前端痛点定位**：
  1. **多标签页重复建连与频繁重连**：[noticeRealtime.ts](../../src/store/noticeRealtime.ts) 每个打开的标签页独立建立 `GET /blade-desk/notice/stream`；切走标签页立即 abort、切回立即重连；未跳过 Axios 全局 `NProgress`；存活满 `30s` 即清零退避计数 `attempt`，若遇反代 `45s–60s` 超时会陷入无限重连循环。
  2. **收银台持续定时轮询**：[recharge-dialog.vue](../../src/views/commerce/components/recharge-dialog.vue#L510-L513)（5s/180 次）、[shop.vue](../../src/views/commerce/shop.vue#L505-L506)（3s/120 次）、[direct-purchase-list.vue](../../src/views/commerce/components/direct-purchase-list.vue#L562-L564)（3s/300 次）在打开收银台后持续发 `setInterval` 轮询。
  3. **缺少增量同步与公告已读态**：断线重连只能刷新汇总/全量列表；公告仅有列表与阅读抽屉，无个人已读状态与一键全标已读；收件箱偏好面板中 `email_enabled` 处于禁用预留态。

---

## 2. 前端工程红线与统一验收门禁

1. **架构与组件规范红线**：
   - 全部新增/修改页面与组件严格使用 `<script setup lang="ts">` + Composition API，严禁引入 Avue 或裸用 `<el-dialog>` / `<el-drawer>` / `<el-pagination>`。
   - 独立路由页统一使用 `<page-container layout="workspace | content | immersive">` 并同步登记 `scripts/style-audit.config.mjs`；弹窗/抽屉使用 `FormDialog` / `AppDialog` / `DetailDrawer` 语义尺寸档位；详情键值使用 `DetailSection` + `FieldValue`；状态标签与微提示使用 `StatusTag` / `InlineHint` / `StatusTabs`；高危确认使用 `@/utils/feedback` 的 `confirmAction`；批量失败/部分失败明细使用 `BatchResultDialog`。
2. **国际化与样式红线**：
   - 所有新增文案同步维护 `src/lang/locales/zh-cn/*` 与 `src/lang/locales/en/*`（如新增菜单 `route.*` 同步维护 `zh`/`en`/`ja`）；全部颜色/间距/字号/圆角使用 `--saber-*` 或 Element Plus 语义变量，兼顾浅色、暗黑与 7 组主题预设。
3. **会话与安全红线**：
   - 跨标签页 `BroadcastChannel` 仅分发脱敏业务事件与连接状态，严禁广播 `accessToken`、`refreshToken` 或凭据明文；会话代际变更、登出或收到 `session.revoked` 帧时必须立即清理连接、频道与缓存状态。
   - 实时事件仅用于触发界面刷新或增量同步，**支付成交/退款终态必须以服务端接口权威返回为准**，严禁仅凭前端帧伪造资金终态。
4. **统一验收门禁**：
   - 每张工单完成后必须执行并全绿通过：
     - `pnpm run check`（依次执行 `type-check` + `style-audit --fail-on-stale` + `i18n-audit` + `node --test "scripts/*.test.mjs"`）
     - `pnpm run build:prod`

---

## 3. 总排期与进度追踪看板

### 3.1 前端工单总览（`MSG-FE-01` ~ `MSG-FE-07`）

| 波次 | 工单 ID | 涉及模块/范围 | 优先级 | 前置依赖 | 状态 | 核心收益 |
| :--- | :--- | :--- | :---: | :---: | :---: | :--- |
| **Wave 1**<br>传输降耗与消除轮询 | `MSG-FE-01` | `axios.ts` / `realtime` Store / `noticeStream` | P0 | `MSG-BE-01` | [ ] | 同源多标签页仅 1 条 SSE 连接、去 `NProgress`、切页 60s 宽限、修 30s 退避重置循环、响应 `session.revoked` |
| | `MSG-FE-02` | `recharge-dialog` / `shop` / `direct-purchase-list` | P0 | `MSG-BE-02`, `MSG-FE-01` | [ ] | 支付/直购状态即时推送更新，正常在线时 **0 轮询请求**，离线自动降级兜底 |
| | `MSG-FE-03` | `store/inbox` / `top-inbox` / `wel` / `notice` | P0 | `MSG-BE-03`, `MSG-FE-01` | [ ] | 收件箱 `lastSyncSeq` 增量补齐、公告已读标识/一键全标已读、`notice.deleted` 实时移除 |
| **Wave 2**<br>偏好升级与模板中心 | `MSG-FE-04` | `top-inbox.vue` / `api/desk/inbox` / `api/notif` | P1 | `MSG-BE-06` | [ ] | 启用邮件订阅开关与聚合频率、展示强触达只读说明、配置个人免打扰时段与时区 |
| | `MSG-FE-05` | `src/views/notif/template.vue` + API/i18n | P1 | `MSG-BE-04`, `MSG-BE-05` | [ ] | 管理端统一「消息模板中心」，按事件×渠道×语言编辑、沙箱预览与恢复默认 |
| **Wave 3**<br>Webhook 与审计重放 | `MSG-FE-06` | `src/views/notif/webhook.vue` + API/i18n | P1 | `MSG-BE-08` | [ ] | 管理端「Webhook / IM 机器人通道」配置页（预设、只写密钥、事件订阅、在线测试诊断） |
| | `MSG-FE-07` | `src/views/notif/delivery.vue` + API/i18n | P1 | `MSG-BE-10` | [ ] | 管理端「投递审计与死信重放」面板（多维筛选、脱敏详情抽屉、批量幂等重放） |

### 3.2 与后端工单协同表

| 前端工单 | 后端工单 | 关键契约与联调依赖 |
| :--- | :--- | :--- |
| `MSG-FE-01` | `MSG-BE-01` | `GET /blade-realtime/stream`（兼容回退 `/blade-desk/notice/stream`）、`25s` 心跳、`session.revoked` 帧 |
| `MSG-FE-02` | `MSG-BE-02` | SSE `payment.updated` 事件帧（仅 `tenant_id`, `biz_type`, `biz_id`, `state`, `credit_state`, `order_id`） |
| `MSG-FE-03` | `MSG-BE-03` | `GET /blade-desk/inbox/sync`、`POST /blade-desk/notice/read`、`read-all`、`unread-summary`、`notice.deleted` |
| `MSG-FE-04` | `MSG-BE-06` | `email_enabled`、`email_digest_mode`、`mandatory`、`GET/POST /blade-notif/preferences/quiet-hours` |
| `MSG-FE-05` | `MSG-BE-04`, `MSG-BE-05` | `/blade-notif/template/*` 契约 |
| `MSG-FE-06` | `MSG-BE-08` | `/blade-notif/webhook/*` 契约 |
| `MSG-FE-07` | `MSG-BE-10` | `/blade-notif/delivery/*` 与 `POST /blade-notif/delivery/replay` |

---

## 4. 逐单详细规格

### `MSG-FE-01` 统一实时连接中心重构（单连接选主 + 退避修复）

- **优先级 / 波次 / 依赖**：P0 / Wave 1 / 依赖 `MSG-BE-01` / 状态：`[ ]`
- **问题与代码定位**：
  1. `src/axios.ts:276-340`：请求拦截器无条件调用 `NProgress.start()`，导致后台 SSE 建连/重连触发顶部加载条闪烁。
  2. `src/api/desk/noticeStream.ts:4-14`：固定请求旧路径 `/blade-desk/notice/stream`。
  3. `src/store/noticeRealtime.ts:185-233`：缺少跨标签页复用；切走标签页立即断流；`idleTimer` 为 `45s`；存活 ≥ `30s` 即清零 `attempt` 导致代理超时无限重连；未处理 `session.revoked`。
- **改造清单**：
  - [ ] `src/axios.ts` 与请求 `meta` 类型新增 `skipProgress?: boolean`，在 `meta.skipProgress === true` 时跳过 `NProgress.start()` / `NProgress.done()`。
  - [ ] 新增统一流 API（优先连接 `/blade-realtime/stream`，若遇旧网关 `404` 仅单次降级回退 `/blade-desk/notice/stream`），设置 `meta: { silentError: true, skipProgress: true }`。
  - [ ] 重构/抽离统一实时连接中心（保留 `useNoticeRealtimeStore` 兼容外观或提供 `useRealtimeStore`）：
    - 基于 `navigator.locks.request('saber-realtime-leader:<tenant>:<user>')` 实现跨标签页唯一 Leader 连接；不支持 `navigator.locks` 时平滑降级为单页直连。
    - 通过 `BroadcastChannel('saber-realtime:<tenant>:<user>')` 分发事件帧与状态快照（严禁传播任何 Token）。
    - 提供通用事件订阅方法 `onEvent(eventName, listener)` 供 `inbox`、`notice`、`commerce` 收银台复用。
    - 切后台增加 **`60s` 宽限期**（若存在可见 Follower 标签页，Leader 不主动断流）。
    - `idleTimer` 调整为 **`65s`**（适配服务端 `25s` 心跳）。
    - 仅当连接稳定存活 **`≥ 120s` 且至少收到 2 帧**后才清零 `attempt` 退避计数，根治反代超时无限重连循环。
    - 收到 `session.revoked` 帧时立即停止重连并交由 `notifySessionExpired()` 统一收敛。
- **风险与注意事项**：注意 `BroadcastChannel` 与 `navigator.locks` 在测试环境（Node.js `node --test`）中可能不存在，须做好能力探测与 Mock 单测；确保 Leader 关闭/崩溃后其他存活标签页能自动接管。
- **验收标准**：`pnpm run check && pnpm run build:prod` 全绿；新增单测覆盖帧分发、退避重置阈值、60s 切页宽限、`session.revoked` 立即停连与降级直连；浏览器开 3 个标签页 Network 面板仅见 1 条 SSE 连接且无 `NProgress` 闪烁。

---

### `MSG-FE-02` 支付与直购收银台消除前端轮询

- **优先级 / 波次 / 依赖**：P0 / Wave 1 / 依赖 `MSG-BE-02`, `MSG-FE-01` / 状态：`[ ]`
- **问题与代码定位**：
  1. `src/views/commerce/components/recharge-dialog.vue:510-513,1480-1502`（每 5s 轮询 `getMyRecharge`，上限 180 次）。
  2. `src/views/commerce/shop.vue:505-506,1795-1815`（每 3s 轮询 `getMyDirectPurchase`，上限 120 次）。
  3. `src/views/commerce/components/direct-purchase-list.vue:562-564,851-866`（每 3s 轮询 `getMyDirectPurchase`，上限 300 次）。
- **改造清单**：
  - [ ] 3 个组件订阅实时中心 `payment.updated` 事件：比对 `biz_type`（`RECHARGE` / `DIRECT_PURCHASE`）与当前打开的 `biz_id`，命中后立即发起单次权威详情刷新（`refreshDetail` / `refreshDirectStatus` / `refreshCashier`），严禁仅凭帧数据伪造终态。
  - [ ] 监听实时连接 `status`：当 `status === 'online'` 时**暂停后台 `setInterval` 网络轮询**（保留本地付款倒计时 `countdownTimer`）；仅当 `status` 处于 `off` / `retrying` / `paused` / `unavailable` 时启动降级轮询（调整为低频 `8s` 间隔），恢复 `online` 后立即停表。
  - [ ] 在收银台组件卸载或弹窗关闭时严格注销 `payment.updated` 监听器。
  - [ ] 核验既有单测或新增测试覆盖：①SSE 在线时 0 次定时轮询且收到事件即刷详情；②SSE 离线/不可用时自动降级 8s 兜底轮询；③跨订单 ID 帧被安全忽略。
- **风险与注意事项**：注意保留用户点击“手动刷新状态”按钮与切回前台时的单次校验，防止边缘断网导致页面长期停留在待支付态。
- **验收标准**：`pnpm run check && pnpm run build:prod` 全绿；联调环境 SSE 在线状态下打开充值/直购收银台，支付成功后无轮询请求即自动流转至已入账/已成交态。

---

### `MSG-FE-03` 收件箱 `lastSyncSeq` 增量补齐与公告读扩散已读体验

- **优先级 / 波次 / 依赖**：P0 / Wave 1 / 依赖 `MSG-BE-03`, `MSG-FE-01` / 状态：`[ ]`
- **问题与代码定位**：
  1. `src/store/inbox.ts` 与 `src/store/noticeRealtime.ts:98-104`：当前 `resync` 直接强刷 `fetchSummary(true, { force: true })`，无 `lastSyncSeq` 游标增量补齐。
  2. `src/views/desk/notice.vue`、`src/views/wel/index.vue`、`src/views/wel/components/notice-reader-drawer.vue`：公告无已读/未读区分、无一键全部标已读，且不响应 `notice.deleted`。
- **改造清单**：
  - [ ] `src/api/desk/inbox.ts` 新增 `syncMyInbox(afterSeq, limit)`；`src/store/inbox.ts` 维护 `lastSyncSeq`（按会话代际重置），在收到 `inbox.message`、`inbox.resolved` 时推进游标；在 SSE 重连 `connected`（非首次）或收到 `resync` 时调用 `syncMyInbox` 合并增量（若 `full_resync_required === true` 则平滑回退全量刷新）。
  - [ ] `src/api/desk/notice.ts` 新增 `markNoticeRead(id)`、`markAllNoticesRead()`、`getNoticeUnreadSummary()`，扩展 `NoticeRecord.is_read`。
  - [ ] `notice-reader-drawer.vue` 打开公告时若未读自动调用 `markNoticeRead` 并更新本地计数；`wel/index.vue` 与 `notice.vue` 展示公告未读状态点与「全部已读」入口。
  - [ ] 实时中心消费 `notice.deleted` 帧，从工作台公告预览与公告列表中及时提示/移除对应记录并同步未读计数。
- **风险与注意事项**：会话切换、租户切换或登出时必须将 `lastSyncSeq` 清零，防止旧账号游标污染新账号增量请求。
- **验收标准**：`pnpm run check && pnpm run build:prod` 全绿；验证断线重连后只拉 `sync` 增量而非全量列表、公告单条已读与一键全标已读即时同步角标。

---

### `MSG-FE-04` 顶栏通知中心与个人偏好/免打扰设置升级

- **优先级 / 波次 / 依赖**：P1 / Wave 2 / 依赖 `MSG-BE-06` / 状态：`[ ]`
- **问题与代码定位**：`src/page/index/top/top-inbox.vue:129-133` 中 `email_enabled` 开关为禁用预留态，且缺少邮件聚合频率、强触达不可退订标识及个人免打扰时段配置。
- **改造清单**：
  - [ ] `src/api/desk/inbox.ts` 扩展偏好模型（`email_digest_mode`, `mandatory`），新增 `getQuietHours()` / `saveQuietHours()` API（`src/api/notif/index.ts`）。
  - [ ] 升级 `top-inbox.vue`「订阅偏好」页签：
    - 解除 `email_enabled` 禁用状态，支持切换 `IMMEDIATE` / `DIGEST_5M` / `DIGEST_1H` 邮件聚合频率；
    - 对 `mandatory === true` 的事件在站内信开关处展示只读 `<status-tag tone="neutral" label="强触达" />`（遵守 `AGENTS.md` 只读标签规范）与 `<inline-hint>` 说明；
    - 新增「免打扰时段」轻量卡片（启停开关、起止时间选择器、IANA 时区选择，保存带独立 loading 锁）。
  - [ ] 同步补齐 `zh-cn` 与 `en` 国际化文案。
- **风险与注意事项**：跨午夜时间段（如 `22:00` → `08:00`）需清晰提示「次日」，并正确回显后端返回状态；切换并发冲突时恢复原开关状态并提示。
- **验收标准**：`pnpm run check && pnpm run build:prod` 全绿；手动核验浅色/暗黑模式与移动端抽屉宽度下偏好与免打扰卡片布局无溢出。

---

### `MSG-FE-05` 管理端「消息模板中心」页面

- **优先级 / 波次 / 依赖**：P1 / Wave 2 / 依赖 `MSG-BE-04`, `MSG-BE-05` / 状态：`[ ]`
- **问题与代码定位**：新增页面，用于租户管理员集中管理站内信、邮件与 Webhook 多语言通知模板（交互范式参考既有 `src/views/system/mail.vue` 模板面板）。
- **改造清单**：
  - [ ] 新增 `src/api/notif/template.ts`（列表、保存、沙箱预览、恢复默认）。
  - [ ] 新增路由页 `src/views/notif/template.vue`（登记至 `scripts/style-audit.config.mjs` 的 `pageLayouts`），使用 `<page-container layout="workspace">` + `<search-panel>` + `<list-panel :failed @retry>` + `<el-table>` + `<row-actions>`。
  - [ ] 新增模块内嵌组件 `src/views/notif/components/template-editor-drawer.vue`（`<detail-drawer size="lg">`）：按 `event_code × channel × locale` 编辑标题/正文/跳转链接，侧栏展示允许的变量白名单快捷插入与沙箱实时预览（带防抖与竞态序号），支持 `lock_version` 并发冲突提示（`#footer-extra` 红色 `InlineHint` + `[加载最新]`）与「恢复默认」确认（`confirmAction`）。
  - [ ] 按钮权限对齐 `notif:template:view` / `notif:template:edit`；同步维护 `zh`/`en`/`ja` 菜单 `route.*` 与模块词条。
- **风险与注意事项**：沙箱预览渲染 HTML 时必须使用安全清洗或 `<iframe sandbox="">`，严禁直接无清洗 `v-html` 注入。
- **验收标准**：`pnpm run check && pnpm run build:prod` 全绿（含 `style-audit --fail-on-stale` 与 `i18n-audit`）。

---

### `MSG-FE-06` 管理端「Webhook / IM 机器人通道」配置页

- **优先级 / 波次 / 依赖**：P1 / Wave 3 / 依赖 `MSG-BE-08` / 状态：`[ ]`
- **问题与代码定位**：新增页面，承载飞书、钉钉、企业微信与通用 Webhook 通道的多租户配置与在线测试诊断。
- **改造清单**：
  - [ ] 新增 `src/api/notif/webhook.ts`（列表、保存、删除、测试诊断）。
  - [ ] 新增路由页 `src/views/notif/webhook.vue`（登记 `pageLayouts`）及内嵌组件 `src/views/notif/components/webhook-editor-drawer.vue` 与 `webhook-test-dialog.vue`。
  - [ ] 支持预设驱动切换（`FEISHU` / `DINGTALK` / `WECOM` / `GENERIC_WEBHOOK`），URL/签名密钥/自定义头严格只写不回显（编辑态留空或 `"******"` 保留原值），勾选订阅 `event_code` 集合，展示最近诊断结果 `StatusTag`；删除走 `confirmAction({ danger: true })`。
  - [ ] 按钮权限对齐 `notif:webhook:view` / `edit` / `test`；同步维护国际化文案。
- **风险与注意事项**：前端禁止在表单提交错误或本地缓存中持久化完整 Webhook URL 与 Secret。
- **验收标准**：`pnpm run check && pnpm run build:prod` 全绿；覆盖 4 种预设表单切换、掩码保留提示与诊断弹窗结果展示。

---

### `MSG-FE-07` 管理端「投递审计与死信重放」面板

- **优先级 / 波次 / 依赖**：P1 / Wave 3 / 依赖 `MSG-BE-10` / 状态：`[ ]`
- **问题与代码定位**：新增页面，提供全渠道通知投递排查、抑制原因分析与死信/失败记录幂等重放。
- **改造清单**：
  - [ ] 新增 `src/api/notif/delivery.ts`（分页查询、详情、单条/批量重放）。
  - [ ] 新增路由页 `src/views/notif/delivery.vue`（登记 `pageLayouts`）：顶部可选 `<status-tabs>`（全部 / 已送达 / 已抑制 / 失败 / 死信，零值静默），配合 `<search-panel>`（渠道、事件编码、时间范围）+ `<list-panel :failed @retry>` + `<list-pagination>` + `<row-actions>`。
  - [ ] 详情抽屉 `<detail-drawer>` 使用 `<detail-section>` + `<field-value mono copyable>` 展示 `trace_id`、`error_code`、`suppress_reason`、`provider_receipt` 等脱敏信息。
  - [ ] 单条与批量重放需 `confirmAction` 确认；批量部分失败通过 `notifyAction({ duration: 0 })` 常驻通知配合 `BatchResultDialog` 展示明细与重试。
  - [ ] 按钮权限对齐 `notif:delivery:view` / `notif:delivery:replay`；同步维护国际化文案。
- **风险与注意事项**：仅允许对 `FAILED` / `DEAD_LETTER` 行展示/启用重放操作；表格业务列统一使用 `min-width` 左对齐，禁止写死宽度。
- **验收标准**：`pnpm run check && pnpm run build:prod` 全绿；验证筛选、分页、零值静默页签、详情抽屉与批量部分失败明细弹窗完整可用。
