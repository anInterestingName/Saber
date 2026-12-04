# 租户运行时受管配置详细设计

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 功能/模块 | System / VPN / Gateway / Saber 运行时受管配置与开关页面 |
| 设计编号 | DESIGN-REQ-2026-033 |
| 关联需求 | [REQ-2026-033](../requirements/REQ-2026-033-vpn-runtime-settings.md) |
| 关联数据库设计 | [DB-REQ-2026-033](../database/DB-REQ-2026-033-vpn-runtime-settings.md) |
| 目标版本/迭代 | 运行时受管配置首期（工单 01–06） |
| 文档状态 | 实现中 |
| 设计负责人 | Codex |
| 最后更新日期 | 2026-11-24 |

## 2. 设计摘要与范围

### 2.1 设计摘要

在契约中心 (`api/proto/settings/v1`)、通用 SDK (`pkg/settings`) 与 `services/system` 建立受管运行时配置中心，通过共享 Redis（TTL 上限 30 秒，无进程内数据副本）与穿透式 `ReadAuthoritative` 支撑高并发与止损准确性；`services/vpn` 在新运营发放路径中按先幂等回放后权威开关校验的顺序实施止损控制；Gateway 对设置读写独立鉴权且不强依赖 `VPNClient` 存活。

### 2.2 改动清单

| 层级 | 改动内容 | 不涉及内容 |
| --- | --- | --- |
| 契约与底座 | `settings/v1`、VPN 设置声明、`pkg/xerr`（48301–48304）、`pkg/rpc` 命名空间鉴权、`pkg/settings`、`pkg/cache`、`pkg/metrics` | 其他业务系统参数重写 |
| System | `SettingsService` gRPC 实现、`param_guard` 隔离、`settings_store` 事务与乐观锁、`settings_cache` Lua 栅栏及有界失效重试 | 跨租户批量覆写接口 |
| VPN | `GrantSubscription` 接入 `ReadAuthoritative` | 幂等回放、Worker 轮询、本人订阅/链接、商城履约、其他账号写操作 |
| Gateway | `GET/POST /blade-vpn/settings/operator-grant`、`48304` 错误码透传、`openapi.yaml` | `/blade-vpn/panel/*` 原权限模型 |
| Saber | `src/api/vpn/settings.ts`、`src/views/vpn/settings.vue`、`subscription-grant.vue` 内联报错、`route.vpnSettings` 多语言 | `src/views/system/param.vue` |

## 3. 接口与错误码契约

- `GET /blade-vpn/settings/operator-grant?mode=cached|authoritative`（权限 `vpn:settings:view`）：返回 `VPNOperatorGrantSetting`（`key`、`enabled`、`source`、`version`、`updatedAt`、`updatedBy`、`cacheMaxAgeSeconds: 30`）。
- `POST /blade-vpn/settings/operator-grant`（权限 `vpn:settings:edit`，严格 JSON 校验）：请求 `{ enabled: boolean, expectedVersion: number }`，底层禁重试，冲突返回 `48302`，损坏返回 `48301`，依赖异常返回 `48303`。
- `POST /blade-vpn/subscriptions/grant`：当运营发放被开关停用时原样透传业务错误码 `48304`（`"当前租户已暂停运营发放，请启用后再重试"`），配置不可读时 fail-closed 返回 `503`。
- 公开契约见 [OpenAPI 规范](../../../go-blade/api/openapi/openapi.yaml)。

## 4. 前端与发布设计

- `src/views/vpn/settings.vue` 使用 `<basic-container>`、`ListPanel` 与 Element Plus 组件组合，区分无权限、只读和可编辑。界面分别显示已生效值和待保存值。加载失败时清空旧值，`48302` 发生后需成功加载权威值才可再次保存。
- `src/views/vpn/subscription-grant.vue` 在弹窗内展示 `48304` 等明确拒绝原因，响应未知时保留原请求和目标以支持回放。Gateway 将配置读取失败归为通用 `503`，页面显示服务暂不可用和原请求重试提示。
- 滚动发布与回退顺序见 [数据库迁移说明](../../../go-blade/docs/database/runtime-settings.md) 与 [新业务配置接入指南](../../../go-blade/docs/runtime-settings-guide.md)。

2026-11-24 更新 Saber 设置和冲突恢复交互。跨租户与双账号并发验收待执行。 [UI 工单 10](../../.scratch/vpn-ui-redesign/issues/10-settings.md)
