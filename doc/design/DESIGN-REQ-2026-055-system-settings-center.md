# 统一系统设置中心、菜单重构与租户运行时配置升级详细设计文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 设计编号 | `DESIGN-REQ-2026-055` |
| 文档版本 | `0.2` |
| 关联需求 | [REQ-2026-055](../requirements/REQ-2026-055-system-settings-center.md) |
| 数据库设计 | [DB-REQ-2026-055](../database/DB-REQ-2026-055-system-settings-center.md) |
| 测试文档 | [TEST-REQ-2026-055](../test/TEST-REQ-2026-055-system-settings-center.md) |
| 工程规格与工单 | [spec.md](../../../go-blade/.scratch/system-settings-center/spec.md) · [plan.md](../../../go-blade/.scratch/system-settings-center/plan.md) |
| 文档状态 | 已实施（零空白视觉统一与系统设置菜单图标升级完成） |
| 最后更新 | `2026-12-09` |

---

## 2. 总体架构与双层配置模型

```text
Saber 管理端 (/settings/*)             Saber 访客端 (/login, 顶栏, 主题引擎)
  ├── /settings/general                    ▲                     ▲
  ├── /settings/security                   │ GET /blade-system/public/site-config (PUBLIC, ≤30s cache)
  ├── /settings/legal                      │ GET /blade-auth/register/config / email/config (PUBLIC)
  └── /settings/features                   │
        │                                  │
        ▼ (USER + RBAC 精确权限)            ▼ (MACHINE JWT + scope + tenant)
Gateway (contract_gen + custom_handler) ──► System (SettingsService) ◄── Auth (ServiceContext)
                                               ├── 布尔开关: pkg/settings -> blade_param (settings.*)
                                               ├── 结构化文档: settingDocStore -> blade_system_setting_doc
                                               └── 全量变更审计: blade_setting_audit
```

### 分层原则
1. **布尔功能总闸**：继续沿用 `pkg/settings` 单一事实源（`api/proto/{auth,commerce,vpn}/v1/settings.go`），复用已有 Redis 30s 短缓存 + Lua 写后失效栅栏 + `blade_param` 乐观并发锁 + `blade_setting_audit`。
2. **结构化设置文档**：`general`、`legal`、`auth_security` 三个设置组收敛至 `blade_system_setting_doc`（JSONB + `lock_version`），由 `services/system` 强类型结构体校验边界并同步落 `blade_setting_audit`。
3. **部署安全边界**：密钥、Hydra 凭据、`LegacyUserIdentity`、`PasswordEmailRequired`、`BrowserSessionEnabled` 等保留在 Nacos/环境变量，不进入数据库与前端 UI。

---

## 3. 错误码、契约与内部 RPC 设计

### 3.1 错误码分配（`pkg/xerr/settings.go`）

接续已有 `48301`–`48306`，新增 `48307`–`48312`（并在 `pkg/xerr/messages_en.go` 与 Saber `errors.ts` 补齐双语映射）：

| 常量名 | 错误码 | 含义与触发场景 |
| --- | :---: | --- |
| `SettingDocNotFound` | `48307` | 设置文档组不存在或未声明 |
| `SettingDocInvalid` | `48308` | 设置文档载荷校验失败（如数值越界、非法协议 URL） |
| `SettingDocConflict` | `48309` | 结构化设置文档并发修改冲突（`expectedVersion` 过期） |
| `AuthRegisterDisabled` | `48310` | 当前租户未开放自助注册 |
| `AuthPasswordResetDisabled` | `48311` | 当前租户未开放访客自助找回密码 |
| `AuthRememberLoginDisabled` | `48312` | 当前租户未开放保持登录会话 |

### 3.2 认证布尔受管开关定义（`api/proto/auth/v1/settings.go`）

| 常量 / Definition | Key | 默认值 | `AllowServicePrincipal` | 允许读模式 / 默认读模式 | 权限码 |
| --- | --- | :---: | :---: | --- | --- |
| `RegisterEnabled` | `auth.register.enabled` | `false` | `true` | `[CACHED, AUTHORITATIVE]` / `AUTHORITATIVE` | `auth:settings:view` / `edit` |
| `PasswordResetEnabled` | `auth.password_reset.enabled` | `true` | `true` | `[CACHED, AUTHORITATIVE]` / `AUTHORITATIVE` | `auth:settings:view` / `edit` |
| `RememberLoginEnabled` | `auth.login.remember_enabled` | `true` | `true` | `[CACHED, AUTHORITATIVE]` / `AUTHORITATIVE` | `auth:settings:view` / `edit` |

### 3.3 `SettingsService` 契约扩展（`api/proto/settings/v1/settings.proto`）

1. **`GetRuntimeSetting`**：`rpc.callers` 扩展为 `["commerce", "vpn", "auth"]`。
2. **`ListFeatureSettings`**：
   - HTTP：`GET /blade-settings/features`（`access: AUTHENTICATED`，`no_store: true`，后端按当前用户实时持有的精确权限码过滤返回 `auth`/`commerce`/`vpn` 开关，每项附带 `domain`、`highRiskClose`、`canEdit`）；
   - 更新入口：`POST /blade-settings/features/item`（路由至 `UpdateManagedSetting`，按目标键所属 `EditPermission` 实时核对权限）。
   - 同时保留既有 `/blade-vpn/settings/*` 与 `/blade-commerce/settings/*` 路由确保向后兼容与商城专页同源联动。
3. **`GetSettingDoc` / `UpdateSettingDoc`**：
   - HTTP：`GET /blade-settings/doc/{group}` 与 `POST /blade-settings/doc/{group}`（`group ∈ {general, legal, auth_security}`）；
   - 鉴权：按 `group` 动态核对 `system:settings:{groupKey}:view` / `edit`（`auth_security` 对应 `system:settings:security:view` / `edit`）；
   - 更新提交严格校验 `expectedVersion`（`48309`），`no_store: true`、`omit_audit_payload: true`。
4. **`GetRuntimeAuthSecurityPolicy`**：
   - 纯内部 RPC（`gateway_exposed` 标记但此方法不暴露 HTTP 绑定，`rpc.identity: EITHER`，`callers: ["auth"]`，`scope: "blade.rpc.system.runtime-settings"`）；
   - 支持 `ReadCached` / `ReadAuthoritative`，返回 `{ maxLoginAttempts, lockDurationMinutes, passwordMinLength, version }`，缺省返回 `(5, 15, 8, 0)`。
5. **`GetPublicSiteConfig`**：
   - HTTP：`GET /blade-system/public/site-config`（`access: PUBLIC`，`tenant_mode: OPTIONAL`，未登录按请求头/Query 租户或默认 `"000000"` 返回，Redis ≤30s 缓存，写后失效）；
   - 仅输出公开白名单：`siteName`、`loginHeadline`、`loginSubtitle`、`logoUrl`、`supportEmail`、`copyright`、`icpNumber`、`icpUrl`、`appearance`（默认主题/主色/侧栏色调/布局/定宽/页签/折叠/搜索）、`legal`（展示开关、强制勾选、登录提示、条款标题/版本号/托管模式/安全正文或 HTTPS 链接）、`docVersions`。

---

## 4. `services/system` 与 `services/auth` 核心实现要点

### 4.1 `services/system`

1. **`DefaultSettingsRegistry()`**：合并 `authv1.SettingsDefinitions()`、`vpnv1.SettingsDefinitions()`、`commercev1.SettingsDefinitions()` 及支付/促销定义；对 `GetManagedSetting`/`UpdateManagedSetting` 中的权限放行 `auth:settings:*`、`vpn:settings:*`、`commerce:settings:*`、`commerce:payment:settings:*`、`commerce:promo:*`。
2. **`settingDocStore` & `settingDocCache`**：
   - `general` 校验：字段长度上限、`logoUrl`/`icpUrl` 仅允许空或 `http(s)://`（防 `javascript:` XSS）、`appearance` 各字段枚举白名单校验；
   - `legal` 校验：`mode ∈ {markdown, url}`，`url` 仅允许 `https://`（dev 可放行 `http://localhost` 调试）、正文禁止 `<script` 等危险标签或仅在前端按纯文本解析；
   - `auth_security` 校验硬边界：`maxLoginAttempts ∈ [3, 20]`、`lockDurationMinutes ∈ [5, 120]`、`passwordMinLength ∈ [8, 32]`。
   - Nacos 配置 `deploy/nacos/*/system-api-*.yaml` 的 `RuntimeSettings.Callers` 增加 `service-auth`（`Namespaces: [auth]`）。

### 4.2 `services/auth`

1. **`ServiceContext`**：复用既有 `systemConn` 装配 `SettingsClient *settings.Client` 与 `SystemSettingsClient settingsv1.SettingsServiceClient`，并定义可测接口（`runtimeSettingReader` / `authSecurityPolicyReader`）。
2. **`RegisterLogic`**：
   - 移除 `queryRegisterParam`（直查 `blade_param.account.registerUser`）与 `l.svcCtx.Config.Auth.RegisterEnabled` 判定；
   - `GetRegisterConfig`：先校验租户有效，再以 `MachineRPCContext` 调用 `SettingsClient.GetServiceBool(ctx, authv1.RegisterEnabled, settings.ReadCached)`（任意错误 fail-closed 返回 `Enabled: false`），并读取 `GetRuntimeAuthSecurityPolicy(ReadCached)` 填充 `PasswordMinLength`；
   - `Register` / `CheckRegistration` / `SendRegistrationCode`：强制调用 `GetServiceBool(..., settings.ReadAuthoritative)`，未开启或查询异常一律拒绝（`AuthRegisterDisabled` / `Unavailable`）；密码校验使用动态 `PasswordMinLength`。
3. **找回密码与保持登录**：
   - `EmailLogic.passwordResetReady` 与 `GetEmailLoginConfig` 接入 `auth.password_reset.enabled`（`ReadAuthoritative` 用于写发码、`ReadCached` 用于公开配置探测）；
   - `BrowserSessionLogic` 保持先检查部署期 `BrowserSessionEnabled`，再检查租户 `auth.login.remember_enabled`（配置探针走 `ReadCached`，登录建会话走 `ReadAuthoritative`）。
4. **`LoginProtector` 脱离进程单例**：
   - 改为按 `(maxAttempts, lockDuration)` 动态读取当前租户策略（每次校验/记录失败时经 `ReadCached` 获取租户防爆破配置），使多租户不同安全阈值无需重启即可生效。

---

## 5. `Saber` 前端设计要点

### 5.1 新增与改造核心模块

1. **`src/api/system/settingsCenter.ts`**：封装 `getFeatureSettings`、`updateFeatureSetting`、`getSettingDoc`、`updateSettingDoc`、`getPublicSiteConfig`。
2. **`src/store/siteConfig.ts`**：
   - 管理匿名站点配置（`general` + `legal` + `version`）；
   - 持久化最近一次成功的公开快照至 `localStorage`（key: `saber:site-config-snapshot`），冷启动时同步读取，避免 FOUC；提供 `refreshSiteConfig()` 在通用设置或登录条款保存后主动刷新。
3. **`src/store/common.ts` 与 `src/page/index/setting.vue`（个人偏好优先级）**：
   - 存储结构变更为仅持久化 `userOverrides: Partial<AppSetting>`；
   - `setting` 计算合并顺序：`createSetting(website.setting, siteConfig.appearance, userOverrides)`；
   - 首次读取历史版本全量 `setting` 时自动与 `website.setting` 比对或平稳迁移为 `userOverrides`（若本地无旧 `layout` 自定义则不锁死租户默认布局）；
   - `resetSetting()` 清空 `userOverrides` 并重新应用 `siteConfig.appearance`（若未拉到则回落 `website.setting`）。
4. **7 个二级设置页面、零空白统一视觉体系与系统设置菜单图标规整（均使用 `<page-container layout="content">` 并跟随全局流式/`1280px` 定宽，在 `style-audit.config.mjs` 登记为 `content`）**：
   - **全页统一骨架**：7 页统一采用 `card-header` 顶部白卡 + 零空白布局 + `<page-container #tabs>` 下划线页签 + 页头 `#status` 状态徽标与 `#actions` `[刷新]`；
   - `src/views/settings/general.vue`：3 张全宽 `card-header` 白卡，第一卡采用左侧表单 + 右侧 `340px` 实时访客登录页预览，第二卡将 3 项界面显示默认值开关改为 3 列水平栅格，第三卡 3 列页脚备案表单，底部合并为单一吸底保存条并保持 `48309` 冲突重载；
   - `src/views/settings/security.vue`：内嵌复用的 `feature-switch-list`（`:columns="3"`，3 列水平认证开关）+ 下方 `card-header` 白卡承载 3 列 `.policy-field-card` 防爆破与密码长度数值策略（部署边界说明融入卡头），保持 `48309` 冲突恢复与组合权限准确状态；
   - `src/views/settings/legal.vue`：移除内嵌分段器，统一使用 `<page-container #tabs>` 3 页签（展示与勾选策略 / 服务条款 / 隐私政策）并附带逐页签「未保存」徽标；`card-header` 承载 `[预览条款弹窗]` 与 3 列元数据顶部栏，切换模式自动清理对端残留字段、安全预览弹窗、`403`/会话守卫与多页签提交前全文档校验；
   - `src/views/settings/features.vue` + `src/views/settings/components/feature-switch-list.vue`：域筛选迁移至 `<page-container #tabs>`（附带右置紧凑关键词搜索框），内部白卡统一 `card-header` 头部 + 2 列开关矩阵（`< 960px` 收敛为 1 列、单项自成行时跨满整行），`auth` 组在未搜索且 3 项开关时通过 `#group-extra` 补齐第 4 格「安全认证参数」卡片（链接 `/settings/security`），消除 2×2 留白；保留 `ⓘ` 详情气泡/折叠、高危关闭二次确认与行内 `48302` 冲突「拉取权威最新值」恢复；
   - 迁入 3 页视觉统一：`src/views/system/mail.vue` 统一页头标题为「邮件服务 / Mail Service」，`src/views/system/components/mail-brand-panel.vue` 增加右侧 `340px` 实时收件箱预览；`src/views/resource/oss.vue` 与 `src/views/system/param.vue` 补齐 `#status` 活跃/托管状态点、`#actions` `[刷新]` 按钮与 `<list-panel :title>`，移除 `#tools` 重复圆形刷新按钮，并将 `param.vue` 外挂 `<inline-hint>` 收纳进 `PageContainer :description`，对 `settings.*` 与 `account.registerUser` 增加前端只读/禁用拦截；
   - **系统设置菜单图标归一化（`src/router/menu.ts`）**：向 `canonicalElementIcons` 补齐 `Brush`、`Open`、`SwitchButton`、`TurnOff`、`MagicStick`、`EditPen`、`Finished`，修复数据库 `Brush`/`SwitchButton` 回退 `icon-caidan` 的问题；导出 `resolveNormalizedMenuIcon(path, rawIcon)`，在不改动已执行数据库迁移及保留管理员显式自定义合法图标的前提下，为 8 项系统设置菜单输出统一协调的 Element Plus 图标：`Setting`（系统设置）、`Brush`（通用设置）、`Lock`（安全认证）、`DocumentChecked`（登录条款）、`Open`（功能开关，升级原 `SwitchButton`）、`Message`（邮件服务）、`Cloudy`（对象存储，升级重复 `Setting`）、`Operation`（高级参数，升级重复 `Setting`）；
   - `src/router/views/index.ts`：增加 `/vpn/settings` -> `/settings/features` 兼容重定向，移除冗余菜单入口。
5. **访客端与壳层联动**：
   - `src/page/index/logo.vue` 与 `document.title` 消费动态 `siteName`；
   - `src/components/auth-layout/main.vue` 与 `src/page/login/{index,userlogin,register,forgot-password}.vue` 联动站点标题/副标题/支持邮箱/版权备案、条款链接、注册强勾选复选框、安全 Markdown 阅读弹窗（禁止 `v-html`）、动态密码长度与开关状态。
6. **国际化与规范**：
   - 仅维护 `zh-cn` 与 `en` 双语词条（同步 `route.*`、`settings.*`、`errors.48307`–`48312`）；
   - 严禁显式 `any`、严禁 `ElMessageBox.confirm` 绕过 `confirmAction`、严禁 `<el-alert>` 滥用。
