# 统一系统设置中心、菜单重构与租户运行时配置升级需求文档

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 需求编号 | `REQ-2026-055` |
| 文档版本 | `0.1` |
| 所属模块 | `System`、`Auth`、`Gateway`、`VPN`、`Commerce`、`Saber` |
| 当前状态 | 已实现（待联调手工验收） |
| 关联设计 | [数据库设计](../database/DB-REQ-2026-055-system-settings-center.md) · [详细设计](../design/DESIGN-REQ-2026-055-system-settings-center.md) · [测试文档](../test/TEST-REQ-2026-055-system-settings-center.md) |
| 工程工单 | [go-blade 工单总计划](../../../go-blade/.scratch/system-settings-center/plan.md) |
| 负责人 | Antigravity |
| 更新日期 | `2026-12-09` |

---

## 2. 背景与目标

### 2.1 现有痛点

1. **认证注册开关双轨遮蔽与治理缺失**：`services/auth` 的 `GetRegisterConfig` / `Register` 按“当前租户 `blade_param.account.registerUser` → `000000` 默认租户 → `Auth.RegisterEnabled` YAML”三层回落判定；默认种子库写入了 `000000/account.registerUser = 'false'`，会遮蔽 `auth-api-dev.yaml` 的 `RegisterEnabled: true`，且该开关裸露在普通参数管理页，缺少版本乐观锁、Redis 共享失效与变更审计。
2. **配置入口碎片化**：当前配置分散在 `/system/param`、`/system/mail`、`/resource/oss`、`/vpn/settings`、`/commerce/settings`、`/commerce/payment-settings` 及 Nacos YAML 7 个位置，同时「系统管理」已堆积 13 项导航。
3. **设置页面视觉与交互过重**：现有 `RuntimeSettingsPanel` 在页面内再嵌套 260px 侧栏，并将 `key`、`version`、`source`、`updatedBy`、`updatedAt` 等技术元数据铺在每张卡片上；「商城设置」内嵌千行独立开关卡片，与统一风格不一致。
4. **品牌、默认外观布局、登录条款与安全参数未运行时化**：站点名称/欢迎语/备案号、新访客默认外观布局仍静态写死在前端 `website.ts`；登录服务协议/隐私政策以及防爆破/密码最小长度尚无法按租户在后台即时维护。

### 2.2 本期目标

1. **统一「系统设置」顶级目录与 7 个二级菜单**，同步瘦身「系统管理」与「资源管理」，下线冗余的 `/vpn/settings` 页面。
2. **收敛认证与跨模块开关至 `pkg/settings`**：将访客自助注册、找回密码、保持登录能力纳入租户运行时受管开关，迁移并收口 `account.registerUser` 与 `Auth.RegisterEnabled`，并在「功能开关」总控页按权限统一管理。
3. **新增租户级结构化设置文档（`通用设置` / `登录条款` / `安全认证`）**：支持站点品牌与页脚备案、默认外观与布局、服务协议与隐私政策、登录防爆破与密码长度的运行时配置与匿名安全读取。
4. **坚持“用户个人偏好优先”与“RBAC 细粒度可授权”**：个人抽屉调整始终高于租户默认布局；所有设置子页及功能开关按业务域精确授权、可自由分配给不同角色。
5. **极简化设置界面**：去除页内双层侧栏，采用居中单列流、开关即切即存、技术元数据折叠至 `ⓘ` 按需查看、高危关闭二次确认、仅并发冲突时弹出权威同步恢复。

---

## 3. 核心需求与边界约定

### 3.1 菜单重构拓扑

- **顶级目录「系统设置」（`/settings`）包含 7 个二级菜单**：
  1. **通用设置**（`/settings/general`）：站点品牌、引导文案、客服邮箱、默认外观与布局、页脚版权与备案。
  2. **安全认证**（`/settings/security`）：内嵌认证入口开关（与「功能开关」认证组实时同源）+ 登录防爆破阈值、锁定时长与密码最小长度。
  3. **登录条款**（`/settings/legal`）：登录/注册页协议链接展示与勾选策略，服务协议与隐私政策正文（受控 Markdown）或 HTTPS 外链维护与预览。
  4. **功能开关**（`/settings/features`）：集中启停跨模块布尔总闸（认证 3 项、商城 4 项、VPN 4 项），按当前角色实际持有的权限码过滤展示与编辑能力。
  5. **邮件服务**（沿用 `/system/mail` 路由与既有组件，由「系统管理」迁入并更名为「邮件服务」）。
  6. **对象存储**（沿用 `/resource/oss` 路由与既有组件，由「资源管理」迁入）。
  7. **高级参数**（沿用 `/system/param` 路由与既有组件，由「系统管理」迁入并更名为「高级参数」，强化 `settings.*` 与已迁移键隔离提示）。
- **关联目录调整**：
  - **系统管理**：迁出「邮件服务」与「高级参数」，保留用户、部门、岗位、角色、菜单、租户、字典、标签、客户端管理、通知公告 10 项组织与权限入口。
  - **资源管理**：迁出「OSS 配置」，仅保留「附件管理」。
  - **VPN 服务**：逻辑下线冗余的 `/vpn/settings` 菜单节点，原 `vpn:settings:view` / `vpn:settings:edit` 按钮改挂至「功能开关」下；前端保留 `/vpn/settings` -> `/settings/features` 兼容重定向。
  - **商城运营**：保留「统一支付平台」（商户密钥、渠道绑定、档位、支付方式）与「商城设置」（兑换须知、库存展示、货架展示等业务策略），其布尔总闸（VPN 商品销售、充值、直付、充值优惠码）底层共享同一 `SettingsService`，与「功能开关」实时同源一致。

### 3.2 默认外观与布局优先级规则（已锁定）

- **严格优先级链**：`用户个人偏好（localStorage 差异覆盖） > 租户通用设置默认外观与布局 > 前端静态兜底（website.setting）`。
- **不设强制锁定开关**：管理员配置的是“新访客/未自定义用户的租户默认值”，不得覆盖用户已经在右上角外观抽屉主动调整过的选项。
- **差异存储与重置语义**：
  - 个人存储只记录用户显式更改过的字段（delta overrides）；未改动的字段自动跟随租户默认。
  - 用户在外观抽屉点击「恢复默认」时，清空个人差异覆盖并回落至当前租户通用设置的默认布局与外观。
- **首屏防闪烁（FOUC）**：前端缓存一份租户默认站点配置快照用于冷启动同步首帧渲染，接口返回新版本后平滑刷新，避免刷新瞬间布局跳变。

### 3.3 角色自定义权限与隔离

- 不自建平行权限体系，完全复用现有「角色管理 → 权限设置」的 `blade_menu` / `blade_role_menu` 树与 `RBACChangedEvent` 缓存刷新机制。
- 精确权限矩阵：
  - `通用设置`：`system:settings:general:view` / `system:settings:general:edit`
  - `安全认证`：`system:settings:security:view` / `system:settings:security:edit`
  - `登录条款`：`system:settings:legal:view` / `system:settings:legal:edit`
  - `功能开关`（按业务域独立勾选，服务端实时复核）：
    - 认证：`auth:settings:view` / `auth:settings:edit`
    - 商城销售：`commerce:settings:view` / `commerce:settings:edit`
    - 支付总闸：`commerce:payment:settings:view` / `commerce:payment:settings:edit`
    - 充值优惠码：`commerce:promo:view` / `commerce:promo:edit`
    - VPN 服务：`vpn:settings:view` / `vpn:settings:edit`
  - `邮件服务` / `对象存储` / `高级参数`：沿用各自已有精细权限码。
- 未持有某页或某域查看权限的角色，菜单与对应分组自动隐藏；仅持有查看权限时，页面呈只读态并禁止任何写操作，后端拒绝越权写请求。

### 3.4 安全红线（严禁下放至运行时管理 UI）

以下部署与安全基线继续保留在 Nacos / 环境变量 / Secret 注入中，**严禁**纳入后端管理界面：
- 各类密码学密钥与密钥环：`AccessSecret`、`ClientSecretKey`、`Email.HMACSecret`、邮件/卡密/支付密钥环文件与主密钥；
- 协议拓扑与内网安全：`HydraAdminURL`、`JWKSURL`、`CORSAllowedOrigins`、`TrustedProxyCIDRs`、`VPN.AllowedOrigins`（SSRF 白名单）；
- 不可降级策略与基础设施：`LegacyUserIdentity`、`PasswordEmailRequired`、`BrowserSessionEnabled` 部署期总开关（运行时开关仅能进一步收紧）、`PublicEndpoints`、River 调度器与合规日志留存清理开关。

---

## 4. 验收标准（Acceptance Criteria）

| 编号 | 验收标准描述 |
| --- | --- |
| `AC-001` | 迁移 `000033` 执行后，顶级「系统设置」包含 7 个二级菜单；「系统管理」剩 10 项、「资源管理」剩「附件管理」、「VPN 设置」下线且权限按钮平滑归并至「功能开关」；已有管理角色的授权关联与顶栏绑定自动平滑兼容。 |
| `AC-002` | `auth.register.enabled` 接入 `pkg/settings`；迁移 `000033` 自动将现有有效 `account.registerUser` 迁入 `settings.auth.register.enabled` 并软删旧行；`services/auth` 不再直查 `blade_param` 或读取 `Auth.RegisterEnabled`；配置读使用 `ReadCached`、注册/发码/查重写路径使用 `ReadAuthoritative`，存储不可用时 fail-closed 拒绝。 |
| `AC-003` | 新增 `auth.password_reset.enabled`（默认 `true`）与 `auth.login.remember_enabled`（默认 `true`）；找回密码入口/接口实时受 `auth.password_reset.enabled` 控制；保持登录受 `BrowserSessionEnabled && auth.login.remember_enabled` 双重门控。 |
| `AC-004` | 安全认证数值策略（失败锁定次数 `3–20`、锁定时长 `5–120` 分钟、密码最小长度 `8–32` 位）在服务端强校验上下限并按租户动态生效于 `LoginProtector` 与 `RegisterLogic`（摆脱进程单例限制）。 |
| `AC-005` | 通用设置支持站点名称、登录页主副标题、Logo URL、支持邮箱、默认外观布局（`theme` / `colorPrimary` / `sidebarTheme` / `layout` / `contentWidth` / `tag` / `collapse` / `search`）、页脚版权与备案号；保存写入 `blade_system_setting_doc` 与 `blade_setting_audit` 并失效公共站点缓存。 |
| `AC-006` | 外观布局严格遵守 `个人偏好 > 租户默认 > website.setting`；未改动的属性随通用设置同步变化，已改动的属性不被覆盖；抽屉「恢复默认」回到租户通用设置默认值；本地快照消除刷新闪烁。 |
| `AC-007` | 登录条款支持展示开关、注册强制勾选与登录提示开关，支持「服务协议」「隐私政策」的受控 Markdown 正文或 `https://` 外链与版本号维护；前端安全渲染禁止原始 HTML 注入（防 XSS）。 |
| `AC-008` | 功能开关页取消页内双侧栏，按域分组展示精简行列表，技术字段折叠至 `ⓘ` 弹窗/展开区；命中 `48302` / `48309` 版本冲突时展示紧凑行内冲突提示并提供「拉取权威最新值」恢复。 |
| `AC-009` | 角色管理可任意组合授权各个设置子页及功能开关域的读/写权限；`ListFeatureSettings` 与后端写接口严格按当前用户精确权限码过滤与复核，杜绝前端绕过。 |
| `AC-010` | 登录页、注册页、找回密码页与控制台顶栏实时消费 `/blade-system/public/site-config` 与认证配置：动态呈现站点品牌、页脚备案、条款链接/强制勾选/阅读弹窗、密码最小长度提示及注册/找回密码/保持登录显隐。 |
| `AC-011` | 高危开关（关闭自助注册、关闭余额充值、关闭在线直付、关闭商城兑换自动开通 VPN）关闭时必须触发 `confirmAction` 二次确认并说明业务影响范围，确认后方提交保存。 |
| `AC-012` | 双仓全部工程门禁通过：`go-blade`（`check-proto.ps1`、`check.ps1`、PG 迁移红线及实库集成测试）与 `Saber`（`test:session`、`type-check`、`style-audit`、`i18n-audit`、`test:i18n`、`build`）。 |
