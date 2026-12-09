# Saber 性能优化修复工单规划

## 1. 文档元信息与实测构建基线

- **基线仓库与分支**：`Saber` `develop@b5078d65`
- **关联后端工单文档**：`go-blade/docs/performance-work-orders.md`（基线 `develop@2307fac`）
- **现有生产构建实测基线（`dist/`，总计 `17.64 MB` / 505 文件）**：
  - **JS 总体积 `4.68 MB`（127 文件）**：单体入口 `index-*.js` 高达 `2,033.98 KB` 原始（`660.63 KB` gzip），无 `manualChunks` 分包；工作台 `/wel/index` 仅因只读公告弹窗静态引入了 `notice-*.js`（`798.42 KB` 原始 / `277.75 KB` gzip，即 WangEditor + Slate.js）。
  - **CSS 总体积 `1.18 MB`（86 文件）**：入口 CSS `688.66 KB` 原始（`120.44 KB` gzip），包含零引用的 `animate.css`（未压缩源 `93.14 KB` / 入口 CSS 压缩后实占 `71.55 KB`）、全量 Element Plus CSS（未压缩源 `349.30 KB` / EP+dark 入口 CSS 实占 `352.02 KB`）、全局登录样式 `login.scss`（未压缩源 `16.39 KB` / 实占 `~13.09 KB`）及内联 114 条 `@font-face`（`112.00 KiB`）；`index.html` 另有 2 个同步阻塞首屏渲染的 `at.alicdn.com` 外部样式表。
  - **字体与静态资产**：`WOFF2` 字体共 `4.57 MB`（110 文件，仅 `@fontsource-variable/noto-sans-sc` 即占 98 个文件 `4.28 MB`）；`public/` 目录拷贝 `5.56 MB` 至 `dist/`，其中 **14 个文件共 `5.10 MB`** 为全仓 0 引用的草稿/旧背景图片。
  - **冷启动与交互延迟**：冷启动条件场景下（新标签/无有效期 `> 30s` `sessionStorage` 令牌 + 站内头像 + 默认 `mix` 布局）从配置获取到首页可交互存在 **6–7 跳严格串行 HTTP 瀑布**，外加 `<transition mode="out-in">` 造成的每跳 `180ms` 切页挂载延迟。

---

## 2. 前端工程红线与统一验收门禁

1. **架构与样式规范红线**：
   - 严禁重新引入任何 `@smallwei/avue` / `avue-*` 依赖、配置或样式；公共原语继续严格遵循 `AGENTS.md`（`PageContainer`、`FormDialog`/`AppDialog`/`DetailDrawer`、`SearchPanel`/`ListPanel`/`ListPagination`、`StatusTag`/`InlineHint` 等）。
   - 修改 `src/styles/theme/semantic.scss` 等受 `THEME_TOKEN_FILES` 守护的文件时，必须与 `src/styles/theme/tokens.schema.json` 保持 100% 双向同步并通过 `scripts/color-system.test.mjs`。
   - 业务页面禁止跳过 `@/utils/feedback` 直接调用 `ElMessageBox.confirm` 或新增裸 `<el-pagination>` / `<el-dialog>`，变更须通过 `style-audit`。
2. **统一验收门禁**：
   - 每张工单完成必须执行并全绿通过：
     - `pnpm run check`（依次执行 `type-check` + `style-audit --fail-on-stale` + `i18n-audit` + `node --test "scripts/*.test.mjs"`）
     - `pnpm run build:prod`（核验构建产物体积、chunk 拆分与压缩输出）

---

## 3. 总排期与进度追踪看板

### 3.1 前端工单总览（`PERF-FE-01` ~ `PERF-FE-06`）

| 波次 | 工单 ID | 涉及范围 | 优先级 | 前置依赖 | 状态 | 核心收益 |
| :--- | :--- | :--- | :---: | :---: | :---: | :--- |
| **Wave 1**<br>立竿见影 | `PERF-FE-01` | 公告查看器 / 字体 / CSS / `public/` | P0 | 无 | [x] | 首页剥离 `798 KB` 编辑器、压减 `4.28 MB` 字体池与 `5.10 MB` 冗余图，开启 Brotli 构建输出（前置 Ingress/CDN 分发） |
| | `PERF-FE-02` | `permission.ts` / `user` / `inbox` / 布局转场 | P0 | 无 | [x] | 冷启动串行瀑布从 7 跳减半，去重收件箱双发，消除 `180ms` 切页停顿 |
| | `PERF-FE-03` | 上传校验 / `SearchPanel` / `TreeCheckPanel` | P1 | 无 | [x] | 消除上传双倍 20 MB 流量、CRUD 强同步回流抖动与树勾选冗余全树同步 |
| **Wave 2**<br>分包与页面 | `PERF-FE-04` | Vite 分包 / EP 与图标按需 / 重型模块异步 | P0 | `FE-01` | [x] | 入口 JS 从 `2.03 MB` 压降至 `97.46 KB` 并拆分长期缓存 vendor 分包 |
| | `PERF-FE-05` | `shop.vue` / `dept.vue` / `dict.vue` / 用户弹窗 | P1 | 无 | [ ] | 消除商城 N+1 报价重渲染与封面并发风暴、系统管理页 4× 重复拉树 |
| **Wave 3**<br>长时稳态 | `PERF-FE-06` | 核心 Composable / 编辑器 / 缓存 / 样式 | P2 | `FE-04` | [ ] | 接入 `AbortController` + `shallowRef`、热缓存消闪烁、`<keep-alive>` 封顶与内存回收 |

### 3.2 与后端工单协同点

- `PERF-FE-03`（上传去二次 `GET blob`）：已核实后端 `go-blade`（`services/resource` 与 `pkg/oss`）全链路不支持 `HEAD`（网关仅注册 `GET`、Local HMAC 硬编码 `"GET\n..."`、S3 SigV4 签入 `"GET"`、`GetPresignedURL` 仅允许 `PUT/GET`）。**已定案**由前端移除 `uploadFile` 二次全量 `GET blob` 下载，直接信任 `put-file` 服务端回执并由消费端兜底，严禁对现有链接发 `HEAD`。
- `PERF-FE-02`（并行 `GetUserInfo` + `GetMenu`）配合后端 `PERF-BE-04` 鉴权缓存化，共同压低工作台冷启动首屏时长。
- `PERF-FE-05`（商城多 SKU 报价）可与后端 `PERF-BE-09` 评估提供批量报价接口，前端先行合并同批更新与按卡片隔离传递。

---

## 4. 逐单详细规格

### `PERF-FE-01` 首屏极速瘦身（剥离 798 KB 编辑器 + 字体/CSS/静态资产清理）

- **优先级 / 波次 / 依赖**：P0 / Wave 1 / 无前置依赖 / 状态：`[x]`
- **问题与代码定位**：
  1. `src/views/wel/index.vue:542` -> `src/views/wel/components/notice-reader-drawer.vue:34,64` -> `src/views/desk/components/notice-editor.vue:12,41-48` & `src/views/desk/notice.vue:209,305`：工作台首页的只读公告抽屉静态引入了完整 `NoticeEditor`（含 `@wangeditor/editor-for-vue`、`@wangeditor/editor` 及样式），导致 `/wel/index` 首页路由块强制加载 `798.42 KB` JS + `19.35 KB` CSS，实际仅渲染只读 `<div v-html="safeViewerHtml">`。
  2. `src/main.ts:6-9`、`src/styles/theme/semantic.scss:4-10`、`src/styles/common.scss:391`、`index.html:93-94`、`package.json:25,28,30,35,39`、`src/utils/util.ts:2-3,76-89`：
     - 入口引入零使用的 `animate.css`（源 `93.14 KB` / 入口 CSS 实占 `71.55 KB`）；全局加载 `login.scss`（源 `16.39 KB` / 实占 `~13.09 KB`，且其中 `.auth-bind-*`/`.auth-field-hint`/`.auth-send-hint` 被登录态外的个人中心 `email-code-form/main.vue` 与 `browser-session-choice/main.vue` 消费）；
     - 引入 `@fontsource-variable/noto-sans-sc` 生成 98 个 `.woff2` 文件（`4.28 MB`）与 114 条 `@font-face`（`112.00 KiB` 入口 CSS）；`@fontsource-variable/inter` 与 `jetbrains-mono` 无 `latin.css` 子集导出；
     - `index.html:93-94` 存在 2 个同步阻塞首屏渲染的 `at.alicdn.com` 外部样式表（仓内顶栏、`icon-select` 106 图标、`website.ts` 与 `router/menu.ts` 存在真实依赖）；
     - `package.json` 含未使用依赖 `animate.css`、`js-base64`、`@vue/devtools-api`（在 `dependencies`）、仅死代码使用的 `sm-crypto` 与 `crypto-js`（`util.ts:76` 0 调用，但 `crypto-js/sha256` 已被 `util.ts` 带入入口包）。
  3. `public/` 含 **14 个共 `5.10 MB`** 全仓无引用旧稿/背景图片（如 `登录界面-草稿.png`、`主体背景图.png`、`logo-zi.png`、`logo-hb.png`、`img/bg*.jpg` 等，保留 6 个在用文件 `471.96 KB`）；`.env.production:11` 仅配置 `VITE_BUILD_COMPRESS = gzip`，且 `vite/plugins/compression.js:7` `split(',')` 缺少 `.trim()`，未启用已支持的 `brotli`。
- **改造清单**：
  - [x] 抽离轻量化只读组件 `src/views/desk/components/notice-viewer.vue`（仅含 `DOMPurify` 清洗与 `resolveResourceLink` 媒体还原，零 `@wangeditor/*` 依赖；无媒体/纯公网媒体直出，存在私有资源时通过 `DOMParser` + `resourceKey` 解析后再写入 DOM，失败移除未签名 `src`/`poster` 并置 `mediaLoadFailed` 供点击重载），供 `notice-reader-drawer.vue` 与 `notice.vue` 阅读抽屉使用；`notice.vue` 用 `defineAsyncComponent` 懒加载 `NoticeEditor`。
  - [x] 卸载未使用的 `animate.css`、`js-base64`、`@vue/devtools-api`、`sm-crypto`、`crypto-js`（同步删除 `src/utils/util.ts:2-3,76-89`、死文件 `src/utils/sm2.ts` / `crypto.ts` 及 `scripts/components-and-utils.test.mjs:319-320` 对应 stub，删除前确认 0 引用）。
  - [x] 移除 `@fontsource-variable/noto-sans-sc`，回退 `semantic.scss` 原生中文字体栈并同步 `tokens.schema.json`；因 `inter`/`jetbrains-mono` 无 `latin.css` 导出，改在 `src/styles/fonts.scss` 自建 `@font-face` 直引 `files/*-latin-wght-normal.woff2`（约 `86.58 KB`）。
  - [x] **先将 `email-code-form/main.vue`（`user/info.vue:579` 绑邮箱消费，样式已全部合入 `<style scoped lang="scss">`）与 `browser-session-choice/main.vue` 消费的 `.auth-bind-*`/`.auth-field-hint`/`.auth-send-hint` 样式下沉到组件/公共样式**，再将 `src/styles/common.scss:391` 的 `@include meta.load-css('./login')` 迁入 `src/components/auth-layout/main.vue`。
  - [x] 核实 0 引用后清理 `public/` 下 14 个 `5.10 MB` 废弃静态图片；`.env.production` 改为 `VITE_BUILD_COMPRESS = gzip,brotli` 且 `vite/plugins/compression.js:7` 补 `.trim()`（注：`nginx:1.28-alpine` 不含 `ngx_brotli`，`.br` 产物由前置 Ingress/CDN 分发，`src/docker/nginx.conf` 仅作说明注释、不启用 `brotli_static`）；`index.html:93-94` `at.alicdn.com` **按已定案采用 `<link rel="preload" as="style" ... onload="this.onload=null;this.rel='stylesheet'">` + `<noscript>` 非阻塞异步加载，保留 106 个 iconfont 兼容**。
- **风险与注意事项**：修改 `semantic.scss` 字体栈必须同步 `tokens.schema.json` 并过 `color-system.test.mjs`；不可直接删除 `iconfont.scss` 或破坏 `icon-select` 106 图标与 `style-audit.config.mjs` 白名单。
- **验收标准**：`pnpm run check && pnpm run build:prod` 全绿；**首页路由块**（当前 `dist/assets/index-*.js` 首页块）不再 `import notice-*.js`（主入口动态路由映射字符串仍保留供 `/desk/notice` 懒加载）；入口 CSS 减少 `≥ 190 KB`；`dist/` 字体体积 `< 400 KB`、整体构建产物体积大幅下降且生成 `.br` 压缩包。
- **实测验收结果（Wave 1）**：独立审查与最新门禁全绿——`pnpm run check`（`342/342` 单测全过、0 fail / 0 skipped、`i18n-audit` / `style-audit --fail-on-stale` / `type-check` 全绿、`avue` 0 引用）与 `pnpm run build:prod`（`2468 modules transformed`）全通过——`dist/` 实测：未压缩原始产物 **`6.23 MiB`**（223 文件，`6,533,870` bytes），全量产物（含 `165` 个 `.gz` + `165` 个 `.br`）总计 **`9.12 MiB`**（553 文件，`9,567,799` bytes，对比基线 `17.64 MB` 净降约 48.3%）；`notice-viewer.vue` 私有媒体解析前不入 DOM（`scripts/notice-viewer.test.mjs` 4 条用例通过）、`email-code-form` 样式已合入 `scoped`、`.woff2` 字体压缩至 `86.58 KiB`（2 文件）、`public/` 仅留 6 个在用资源，`nginx.conf` 仅保留 `nginx:1.28-alpine` 不含 `ngx_brotli` 说明注释（`.br` 由前置 Ingress/CDN 分发）。

---

### `PERF-FE-02` 冷启动请求瀑布并行化与切页加速

- **优先级 / 波次 / 依赖**：P0 / Wave 1 / 无前置依赖 / 状态：`[x]`
- **问题与代码定位**：
  1. `src/permission.ts:39,53-65`、`src/store/user.ts:147-165,368-513,643-679`、`src/api/session.ts:31-60`、`src/api/system/menu.ts:82`：冷启动条件场景下（新标签或 `sessionStorage` 无有效期 `> 30s` 令牌 + 站内头像 + 默认 `mix` 布局；同标签刷新短路跳过 1–3 跳）严格串行执行 `session/config` → `csrf` → `refresh` → `user/info` → `await resolveResourceLink(avatar)`（头像预签名请求阻塞 `GetUserInfo` 返回与整个导航！）→ `menu/routes`（实际完全独立于 `userInfo`）→ 重定向重入 → `/blade-system/menu/top-menu`；登录还会无缓存连发 **3 次** `session/config`（`user.ts:156` → `browser-session-choice/main.vue:49` → `user.ts:368/423`）。
  2. `src/store/inbox.ts:133-155,382-390`、`src/components/notice-realtime/main.vue:119`、`src/views/wel/index.vue:953-962`：`NoticeRealtime` 与 `wel/index.vue` 同时调 `inboxStore.fetchSummary(true)`，无在途去重导致并发双发 `/blade-desk/inbox/summary`，且 `wel/index.vue` 同屏并发拉 `OPEN` 与 `{}` 两遍 `listMyInbox`（无过滤 `{}` 响应已包含 `unread_count` / `open_action_count`）。
  3. `src/page/index/index.vue:41-47` & `src/styles/theme/semantic.scss:83`：`<transition name="saber-page-fade" mode="out-in">` 配 `180ms` 过渡时长，导致每次路由切换新页面必须等待旧页面离场动画结束 180ms 后才能挂载并发起数据请求。
- **改造清单**：
  - [x] `src/permission.ts:53-54` 改为 `Promise.all` 并行执行 `GetUserInfo()` 与 `GetMenu()`（混合导航模式下视情况提前触发 `GetTopMenu()`，并在 `user.ts` 新增 `topMenuLoaded`、`GetTopMenu({ force })` 缓存/异常序号守卫/失败复位 `topMenuLoaded = false` 及 `topmenu.vue:474` 传 `{ force: true }`），**同步消除 `GetUserInfo`（`user.ts:511`）与 `GetMenu`（`user.ts:664`）对 `setPermission` 的并发双写竞态，并补全 `permission.ts:61-65` 半初始化失败回滚（重置 `menusLoaded`/`menuAll`）及 `GetUserInfo` `userInfoRequestSeq` 序列号防回滚后晚到倒写**。
  - [x] `src/store/user.ts:488-494` 将头像通过 `resourceKey(rawAvatar)` 区分私有/公网链接：私有头像先写 `''` 再后台异步预签名回写，公网头像直写不调 `resolveResourceLink`，不再 `await` 阻塞 `GetUserInfo()` 与首屏导航；`src/page/index/user-actions.vue` 为 `<img :src="avatarUrl">` 补 `@error` 降级回 `<brand-mark>`（消除未签名/失效头像前置 401 与闪裂图）。
  - [x] `src/api/session.ts` 为 `getBrowserSessionConfig()` 增加 `60s` 短 TTL 内存缓存 + 在途请求去重，且 `user.ts` `clearViewState()` 不再清理该缓存（仅显式 `LogOut()` 清理），确保登录流程从 3 次降为 1 次 `session/config`。
  - [x] `src/store/inbox.ts:133-155` 为 `fetchSummary()` 增加在途 Promise 去重、5s 短 TTL 与 `summarySeq` 序列号（`syncSummaryCounts`/实时回调均递增 `summarySeq`、刷新 `summaryFetchedAt` 并复位 `summaryLoading = false`，`fetchInbox`/`markRead`/`markAllRead` 统一复用 `syncSummaryCounts(res)`），`src/store/noticeRealtime.ts` `resync` 改调 `fetchSummary(true, { force: true })`；`src/views/wel/index.vue` 采信无过滤 `{}` 的 `listMyInbox` 返回计数同步更新 `inboxStore`，不再额外重复拉取 `summary`。
  - [x] `src/page/index/index.vue:42` 移除 `mode="out-in"`（改为仅入场极短淡入或 0ms 离场）。
- **风险与注意事项**：`GetMenu` 与 `GetUserInfo` 并行时确保 `GetUserInfo` 失败而 `GetMenu` 成功能彻底清理已安装路由与菜单状态；跨账号切换或登出时必须清空 `getBrowserSessionConfig` / `inbox` 短缓存。
- **验收标准**：`pnpm run check && pnpm run build:prod` 全绿；浏览器 Network 验证冷启动串行跳数降至 `≤ 4` 跳，`/blade-desk/inbox/summary` 不再重复请求，登录只发 1 次 `session/config`，路由切页无 180ms 空白停顿。
- **实测验收结果（Wave 1）**：独立代码审查及 `pnpm run check`（`342/342` 单测全过、0 fail / 0 skipped）/ `pnpm run build:prod` 全绿通过——`scripts/browser-session.test.mjs` 新增并验证 `session/config` 登录 1 次请求、`mix` `/top-menu` 1 次请求、`topmenu.vue` 强制刷新与 `GetTopMenu` 异常守卫/失败复位、`GetUserInfo` `userInfoRequestSeq` 半初始化回滚防倒写、私有头像解析前不入 DOM 及 `user-actions.vue` `@error` 降级、`noticeRealtime` `resync` `{ force: true }` 与 `inbox.ts` `summarySeq`/`summaryLoading` 复位均已验证落地。

---

### `PERF-FE-03` 上传双倍流量消除与高频交互卡顿修复

- **优先级 / 波次 / 依赖**：P1 / Wave 1 / 无前置依赖 / 状态：`[x]`
- **问题与代码定位**：
  1. `src/api/resource/file.ts:41-66`（`uploadFile`）：上传最高 20 MB 文件并获取预签名地址后，立即发 `GET previewLink`（`responseType: 'blob'`）将整个 20 MB 文件重新下载回浏览器内存仅为了断言 `readable.data.size !== file.size`，带宽耗时与内存翻倍。
  2. `src/components/search-panel/main.vue:73,165-339`：在搜索行挂 `{ childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] }` 的 `MutationObserver`（输入清除按钮出现、按钮 loading 等日常微变动均触发重测）；`measureCapacity` 内读写 DOM 交替引发多次强制同步回流（Reflow）；折叠变化改高度又触发 `ResizeObserver` 二次重测；同时还多绑了 `window.addEventListener('resize')`；折叠状态下 `deep: true` watcher 每次击键扫 DOM 计算 `hiddenActiveCount`。
  3. `src/components/tree-check-panel/main.vue:53-260`、`src/views/system/components/user-dept-tree.vue:84-220,394` & `src/views/system/user.vue:716`：`TreeCheckPanel` 全展开 `default-expand-all` 无虚拟化、深拷贝树，且 `deep: true` watcher 在 `@check` 发射 `update:modelValue` 后反向重跑 1 次冗余 `setCheckedKeys` 全树同步（`handleCheckAll/Invert/Clear` 会跑 2 遍）；两处搜索均无防抖；`user-dept-tree.vue` 同时在 DOM 挂载桌面端与移动端双树仅用 `@media (max-width: 1023px)` 隐藏（与 `commonStore.isMobile` 的 `992px` 断点不一致）。
- **改造清单**：
  - [x] `uploadFile` **按已定案直接移除二次全量 `GET blob` 下载，信任 `put-file` 服务端回执并由消费端兜底，严禁对现有链接发 `HEAD`**（后端网关仅注册 `GET`、Local HMAC 硬编码 `"GET\n..."`、S3 SigV4 签入 `"GET"`，发 `HEAD` 必返 403/405）。
  - [x] `SearchPanel`（`165-339`）移除 `MutationObserver` 的 `subtree: true`（或改为仅监听必要变更）及重复的 `window.resize` 监听；`ResizeObserver` 仅在 `contentRect.width` 变化时触发（`measureCapacity` 首测初始化 `lastObservedWidth` 省去首帧重复测量）；`measureCapacity` 严格分离 DOM 读阶段与写阶段；`isModelValueActive` 兼容 `Date`（含 `[Date, Date]` 与无效 `Date`），`resolveCollapsedFieldEntry` 支持子元素 `[data-prop], [data-search-prop]` 扫描，并覆盖全仓 13 个 ≥3 条件可折叠 `<search-panel>` 页面（8 个 ≥4 条件 + 5 个 3 条件）补齐精确 `prop`（同步适配 `system-log/main.vue`、`commerce/inventory.vue`、`commerce/components/orders-list.vue` `searchPanelModel`）。
  - [x] `TreeCheckPanel` 移除 `deep: true` watcher 及冗余 `props.disabled` 监听（防禁用重设与掉勾），记录 `lastEmittedKeys` 拦截自身勾选引发的 `setCheckedKeys` 冗余全树同步；两处树组件 `filterText` 增加 150–200ms 防抖；`UserDeptTree` 改用条件挂载单端树，并**对齐 `user-dept-tree.vue:394` 与 `user.vue:716` 的 `1023px` vs `commonStore.isMobile`（`992px`）断点**（同步对齐 `user.vue:716` 或改为组件内 `matchMedia('(max-width: 1023px)')`，防止 `993–1023px` 部门树消失或布局错位）。
- **验收标准**：`pnpm run check && pnpm run build:prod` 全绿；实测上传大文件不再发生二次全量下载且无 403/405；Performance 面板核验 CRUD 搜索输入与授权树勾选无多余 Reflow 与卡顿，992–1024px 视口部门树切换正常。
- **实测验收结果（Wave 1）**：独立代码审查及 `pnpm run check`（`342/342` 单测全过、0 fail / 0 skipped、`avue` 0 引用）/ `pnpm run build:prod`（`dist/` 原始 `6.23 MiB` 223 文件、全量含 `.gz`/`.br` 共 `9.12 MiB` 553 文件）全部通过；`uploadFile` 去二次 `GET blob`、`SearchPanel` 读写分离 + 首帧 `lastObservedWidth` 初始化 + `Date` 兼容 + 全仓 13 个 ≥3 条件可折叠页面 `prop` 防回流测试（`scripts/search-panel.test.mjs`）、`TreeCheckPanel` 去 `deep` 与 `props.disabled` 监听（`scripts/base-components.test.mjs`）、及 `UserDeptTree` `matchMedia('(max-width: 1023px)')` 单端挂载均已验证落地。

---

### `PERF-FE-04` Vite 构建分包、组件/图标/语言按需化与重型工作台异步化

- **优先级 / 波次 / 依赖**：P0 / Wave 2 / 依赖 `PERF-FE-01` / 状态：`[x]`
- **问题与代码定位**：
  1. `vite.config.mts:22-42`：未配置 `build.rollupOptions.output.manualChunks`，任意 1 行代码改动导致整个 `2.03 MB` 入口包缓存失效。
  2. `src/main.ts:2-4,50-52,61`：全量 `app.use(ElementPlus)` 打入大量未用组件（全仓仅用 53 个 `<el-*>` 标签 + `85` 处 `v-loading`）；`import * as ElementPlusIconsVue` 注册全部 293 个图标（`313.27 KB` 源码），实际动态菜单仅允许 `src/router/menu.ts:43-120` 的 76 个白名单图标且 120 个业务文件已显式引用；依赖全局注册的仅 3 个文件（`userlogin.vue`、`register.vue` 及 **`src/components/email-code-form/main.vue:291,320,339,357,380`**）以及 4 处动态 `<component :is="...">` 字符串消费点。
  3. `src/lang/index.ts:2-6,15-27`：启动同步打入 `zh-cn`（`331.23 KB`）与 `en`（`338.69 KB`）及 EP locale（仓内无 `ja` 语言包）；且 `src/views/vpn/accountPresentation.ts:18`、`src/utils/workspaceView.ts:60-61`、`src/App.vue:11,20`、`src/store/common.ts:308`、`scripts/feedback-primitives.test.mjs:95` 存在同步直读双语对象或静态 `elementLocales`。
  4. `src/router/views/index.ts:1`（静态 `import Layout` 使登录页也加载全套主布局）与 `src/store/user.ts:44,569` / `userlogin.vue:90` / `email-code-form/main.vue:446` -> `src/utils/oidc.ts:1`（仅改 `LogOut()` 无法剥离入口包中的 `jose`）。
  5. 全仓零 `defineAsyncComponent`：重型模块随路由同步加载，包括 `src/views/commerce/catalog.vue:134`（`190.21 KB`）、`src/views/commerce/components/payment-configuration.vue:373-433,611-615`（`122.70 KB`，4 个页签用 `v-show` 且 `<payment-merchant-drawer>` 无 `v-if`）、`src/views/system/mail.vue:154,187-191`（`107.92 KB`）、`src/views/asset/prompt.vue:226-254,315-318`（`87.65 KB`，4 个弹窗/抽屉无 `v-if`）、`src/views/commerce/shop.vue:267-357,399-402`（含 2,495 行兑换弹窗、2,354 行充值弹窗且缺少首次打开 `v-if`）与 `src/views/commerce/my-assets.vue:372-373,430`。
- **改造清单**：
  - [x] 在 `vite.config.mts` 配置 `manualChunks`，将 `vue`/`vue-router`/`pinia`/`vue-i18n`、`element-plus`、`axios`/`dayjs` 等稳定库独立拆分。
  - [x] 移除 `src/main.ts` 全量 293 图标注册：为 `userlogin.vue`、`register.vue` 及 **`email-code-form/main.vue`** 补显式图标导入；按 `canonicalElementIcons` 83 图标建立静态映射表（`src/router/menuIcons.ts`）覆盖 **4 处 `<component :is>` 字符串消费点**（`sidebarItem.vue`、`top-menu.vue`、`search.vue`、`wel/index.vue`）；接入 `unplugin-vue-components` + `ElementPlusResolver`（`vite/plugins/components.js`，`dirs: []`、`importStyle: false` 保持 `element-bridge.scss` 级联优先级，显式保留 `ElLoading` 注册支持 `v-loading`）。
  - [x] `src/lang/index.ts` 改为仅同步加载当前激活语言，切换语言时动态 `import()` 目标语言包及对应 EP locale；抽离 `src/lang/vpnBackendMatch.ts` 防止单语启动崩溃，同步改造 `accountPresentation.ts`、`workspaceView.ts`、`App.vue`、`common.ts`（`languageSwitchSeq` 防竞态）、`top-lang.vue` 与 `user/info.vue`。
  - [x] `src/router/views/index.ts:1` 改为路由级懒加载 `() => import('@/page/index/index.vue')`；剥离 `clearOidcLogin` 到零依赖 `src/utils/oidcStorage.ts`，解耦 `user.ts`/`userlogin.vue`/`email-code-form/main.vue` 对完整 `oidc.ts` 的静态依赖，并将 `import('jose')` 下沉到 `oidc.ts` `finishOidcLogin` 内动态加载。
  - [x] 对 `catalog.vue`、`mail.vue`、`prompt.vue`、`shop.vue`、`my-assets.vue` 及 `payment-configuration.vue` 非首屏页签/抽屉接入 `defineAsyncComponent`，同步补齐首次打开 `v-if` 门控与 5 个子组件 `{ immediate: true }` watch 修正。
- **风险与注意事项**：严格核验 `v-loading`、`.ts` 弹窗样式、`search.vue` `staticPages` 对象分支、单语启动与 `style-audit` 白名单，防止按需化后运行时缺样式或 `TypeError`。
- **验收标准**：`pnpm run check && pnpm run build:prod` 全绿；`dist/assets/index-*.js` 降至 `≤ 650 KB` 且生成独立长期缓存 vendor chunks；回归登录、个人中心绑邮箱、语言切换（含英文启动 VPN 页）、动态菜单图标、商城、支付设置、邮件、提示词及商品目录工作台正常。
- **实测验收结果（Wave 2）**：`pnpm run check`（`331/331` 单测全过、0 fail / 0 skipped、`style-audit --fail-on-stale` 与 `i18n-audit` 与 `type-check` 全绿）及 `pnpm run build:prod` 全通过；`dist/assets/` 实测：入口 JS `index-*.js` 从 `2,033.70 KiB` 降至 **`97.46 KiB`**（br `28.31 KiB`，降幅 95.2%），拆出独立长期缓存 vendor 分包（`element-plus` `935.01 KiB`、`vue-vendor` `168.32 KiB`、`utils` `98.22 KiB`）、独立语言分包（`zh-cn` `271.92 KiB`、`en` `275.99 KiB`）与独立主布局 `57.17 KiB`；`jose` 彻底剥离出入口/登录包；重型页面主块大幅瘦身（`catalog` `190.21 -> 105.27 KiB`、`payment-settings` `122.70 -> 43.83 KiB`、`mail` `109.50 -> 52.84 KiB`、`prompt` `87.72 -> 18.57 KiB`、`shop` `82.48 -> 47.22 KiB`）。

---

### `PERF-FE-05` 商城与系统管理页网络风暴与渲染优化

- **优先级 / 波次 / 依赖**：P1 / Wave 2 / 无前置依赖 / 状态：`[x]`
- **问题与代码定位**：
  1. `src/views/commerce/shop.vue:233,636-653,832-884,1575-1581` & `shop-redemption-modal.vue:1214-1228`：每批 4 个 VPN SKU 报价逐个回写替换整个 `cardQuotes` 对象，触发 `visibleShelfItems` 全货架 `BigInt` 重排序及所有 `<shop-product-card>` O(N×M) 重渲染；仅当**打开兑换弹窗且选中含 `quote_expires_at` 的 VPN 升级报价**时，父组件与弹窗同时双跑 1s `setInterval`（另 `shop.vue:1575-1581` 在直付收银台态跑第 3 个 1s 定时器），每秒驱动 2,315/2,495 行巨型组件重渲染。
  2. `src/views/commerce/components/product-cover-thumb.vue:16-22,80` & `useCommerceCoverUrl.ts:137-196`：未接入 `IntersectionObserver` 与 `loading="lazy" decoding="async"`，一进商城同时并发下载全页主图及 `grouped` 模式多 SKU 缩略图鉴权 Blob。
  3. `src/views/system/dept.vue:522-626`（`api/system/dept.ts:137-140`）、`src/views/system/dict.vue:612-733`（`api/system/dict.ts:81-128,227-249`）、`src/views/system/components/user-form-dialog.vue:275-280` & `user-dept-tree.vue:189`：编辑→保存部门拉 4 次全部门树（查看转编辑可达 6 次）；编辑→保存字典触发 **2 轮必全表 + 2 轮按 `code` 过滤**的无上限 `while (true)` 翻页（未命中时 fallback 全表）；用户弹窗每次打开无缓存重拉页面已加载的部门树与全量岗位/角色（`api/system/post.ts:106-148` 与 `api/system/role.ts:189-214,271-282` 底层同样为无上限 `while (true)` 翻页）。
- **改造清单**：
  - [x] `shop.vue` 将每批并发报价收敛为单次对象批量合并（条件具备时对接后端批量报价），每张 `<shop-product-card>` 仅接收自身 SKU 报价子集；抽离独立叶子组件 `<countdown-text>` 承载 1s 倒计时，移除父组件与弹窗/直付的巨型组件重渲染定时器。
  - [x] `product-cover-thumb.vue` / `useCommerceCoverUrl` 接入 `IntersectionObserver`（`rootMargin: '200px'`）与 `loading="lazy" decoding="async"`，并限制并发 Blob 请求数（如 ≤ 6）。
  - [x] `dept.vue` 与 `dict.vue` 点击编辑时复用单次拉树结果同时填充父级选项与编辑详情，消除重复扫描；为参考树/列表（`dept`/`dict`/`role`/`post`）增加租户级短 TTL + 在途去重缓存（写操作后清除），并在 `user-form-dialog.vue` 复用页面已加载部门树。
- **验收标准**：`pnpm run check && pnpm run build:prod` 全绿；验证部门/字典打开编辑弹窗仅发 1 次树请求，商城进入时仅加载可视区域附近封面且报价回写无明显掉帧。
- **实测验收结果（Wave 2）**：`pnpm run check`（`349/349` 单测全过、0 fail / 0 skipped，`scripts/perf-fe05.test.mjs` 4 条用例覆盖 `referenceCache` 并发去重/强刷/租户失效、系统参考 API 缓存与写后失效、`CountdownText` 生命周期与 `useCommerceCoverUrl` 6 并发上限/登出释放 ObjectURL；`style-audit --fail-on-stale`、`i18n-audit`、`type-check` 全绿）及 `pnpm run build:prod` 全通过。

---

### `PERF-FE-06` 核心 Composable 现代化与长时运行收口

- **优先级 / 波次 / 依赖**：P2 / Wave 3 / 依赖 `PERF-FE-04` / 状态：`[x]`
- **问题与代码定位**：
  1. `src/composables/usePagedList.ts:5-52`、`useTreeList.ts:33-67`、`useRemoteOptions.ts:8-27`、`useRemoteDetail.ts:4-29` & `src/views/wel/index.vue:825-981`：4 个核心 Composable 不支持 `AbortController` 取消过期/已卸载请求，且表格/树大数组使用深层 `ref` 递归代理；首页 9 个调用分支仅 `listMySubscriptions`（L861）1 处透传 `signal`，其余 8 处均不可取消。
  2. `src/composables/useDictionary.ts:44,51-55,80-90,140-161` & `src/components/dict-tag/main.vue:3-22`：即便命中内存热缓存仍先切 `result = undefined; loading = true` 再等微任务，导致表格翻页时每个 `<dict-tag>` 先挂载 Spinner 再卸载重绘，VNode 与 DOM 翻倍；缓存 Key 每次调 `JSON.stringify`。
  3. `src/views/desk/components/notice-editor.vue:107-116,234-241` & `src/composables/useFormDirty.ts:9-61`：编辑器每击键同步执行 `DOMParser` + `DOMPurify`；`useFormDirty`（全仓实测 **42 处调用 / 41 文件**）每次字段改动对全表单递归键排序后 `JSON.stringify`。
  4. `src/page/index/index.vue:43` / `layout.vue:3`、`src/store/tags.ts:60-100`、`src/views/commerce/useCommerceCoverUrl.ts:42-57`、`src/App.vue:28-35` / `src/utils/theme.ts:694-764`、`src/views/commerce/components/shop-product-card.vue:542,559` / `product-card-grid.vue:347`：`<keep-alive>` 无 `:max`、关闭页签仍每跳写 `localStorage`、带 `setInterval` 页面未配 `onActivated`/`onDeactivated`（注：因 `installDynamicRouter` 未传 `keepAlive: true`，运行时 `tagsStore.keepAliveNames` 恒为 `[]`，补 `:max` 与生命周期属于防御性加固）、64 张封面 Blob 登出未释放、启动时二次 `applyTheme()` 全表重算、卡片网格高频 `backdrop-filter: blur(8px)`。
- **改造清单**：
  - [x] 4 个核心 Composable 接入 `AbortController`（新请求或 `onScopeDispose` 自动中止旧请求，同步改造 `src/api/**` 末尾可选透传 `{ signal }`，Composable `catch` 判 `aborted`/`isCancel` 避免误置 `failed = true`），列表数组切为 `shallowRef<T[]>([])`；`wel/index.vue` 将 `signal` 透传至全部首页并发接口。
  - [x] `useDictionary.ts` 缓存条目直接保存已解析 `group`，热命中时同步写入 `result` 并保持 `loading = false` 消除闪烁，Key 改用 `${scope}\0${code}`（同步适配 `dict-select/main.vue` 发射 `loadSuccess`）。
  - [x] `useFormDirty.ts` 改用递归结构短路径对比替代全表单排序 `JSON.stringify`（保留自定义 `options.serialize`、忽略 `undefined` 键及 `Date`/`Set`/`Map` 等价语义）；`notice-editor.vue` `@on-change` 增 200ms 防抖（失焦/提交立即刷新）且无本地媒体时跳过 `DOMParser`（`noticeHtml.ts` 空内容早退）。
  - [x] 两个 `<keep-alive>` 防御性补 `:max="10"` 并在含定时器视图补 `onActivated`/`onDeactivated`；未启用页签栏跳过 `tagList` `localStorage` 持久化；`useCommerceCoverUrl` 订阅 `subscribeAuthSession` 在登出/切租户时立即 `revokeObjectURL`；`applyTheme()` 缓存上次生效指纹幂等跳过（指纹包含解析后的 `palette.mode`、`palette.fill` 与 `sidebarTone` 兼容 `theme === 'system'` OS 浅/暗切换）；商品卡网格移除 `backdrop-filter: blur(8px)`（同步更新 `cover-tokens.scss` 语义底色与 `style-audit.config.mjs`）。
- **验收标准**：`pnpm run check && pnpm run build:prod` 全绿；验证快速翻页/切换页签旧请求自动取消、表格翻页 `<dict-tag>` 无 Spinner 闪烁、登出后封面 Blob 立即释放、`theme='system'` 切换正常。
- **实测验收结果（Wave 2-3 全量收口）**：`pnpm run check`（`355/355` 单测全过、0 fail / 0 skipped，`scripts/perf-fe06.test.mjs` 6 条用例覆盖 Composable AbortController/shallowRef/作用域中止、`useDictionary` 热命中零 loading 闪烁、`useFormDirty` 无 `JSON.stringify` 结构对比、`applyTheme` 幂等短路、`tags.ts` 未开页签跳过存储与 `:max="10"`/去 `backdrop-filter`；`type-check`、`style-audit --fail-on-stale` 与 `i18n-audit` 全绿、`avue` 0 引用）及 `pnpm run build:prod` 全通过，入口 `index-*.js` 实测 `97.90 KiB`（`br 28.49 KiB`，远低于 `≤ 650 KiB` 目标）。

---

## 5. 已核实健康区域（无需重复排查）

- **路由懒加载**：`src/router/viewRegistry.ts:2-8` 使用非 eager `import.meta.glob`，业务路由页面已按需分包。
- **Token 刷新调度**：实际位于 **`src/store/user.ts:193-293`**（由 `src/page/index/index.vue:142,156` 直接调用），为单次 `setTimeout` + `visibilitychange`/`online` 感知调度，无轮询泄漏（注：`src/mixins/index.ts` 12 行为全仓 0 引用的历史薄壳文件）。
- **重型三方库控制与日志封顶**：仓内未引入 `echarts`、`highlight.js`、`lodash`、`markdown` 解析器等重型库；`logsStore`（`src/store/logs.ts:25`）已限制最大保留 50 条本地日志。
