# VPN 面板状态详细设计

| 项目 | 内容 |
| --- | --- |
| 编号 | DESIGN-REQ-2026-025 |
| 文档版本与状态 | 0.1，开发中 |
| 技术负责人 | Codex |
| 创建及最后更新 | 2026-11-19 |
| 关联 | [需求](../requirements/REQ-2026-025-vpn-panel.md)、[测试](../test/TEST-REQ-2026-025-vpn-panel.md)、[索引](../requirements-index.md) |
| 数据库设计 | 不涉及表结构，迁移 000024 与离线种子添加菜单和权限 |

## 模块职责与契约

| 模块 | 职责 |
| --- | --- |
| Saber | 动态菜单 `/vpn/panel` 加载 `views/vpn/panel`，复用 Axios、Element Plus 和 ListPanel。 |
| Gateway | `GET /blade-vpn/panel/status` 校验身份和租户，使用泛型桥接请求 `vpn.v1.VPNService.GetPanelStatus`。 |
| VPN | 沿用受控内网中的普通 gRPC，通过 `pkg/rpc` 接收网关转发的用户上下文，再向 System 查询权限。通过固定 HTTPS 源站读取 Marzban v0.8.4 的版本。 |
| System | 实时核对当前操作者，要求顶级租户的精确权限 `vpn:panel:view`，按授权下发菜单。通过统一内网 gRPC 核对业务身份。 |

HTTP `data.status` 可取 `connected`、`unreachable`、`auth_failed`、`invalid_response`、`disabled` 或 `service_unavailable`。连通时携带 `version`，完成上游采样时携带 RFC 3339 `sampledAt`。查询无面板地址参数。

## 页面交互

进入页面或点击「刷新状态」采样，进行中按钮显示加载状态。显示时间用浏览器本地时区及偏移。请求失败清理旧状态并提供重试。账号、租户或权限切换时取消旧请求并清理结果。普通租户和无查看权限的账号不展示动态菜单。

## 安全、观测与验证

| 验收 | 设计与验证点 |
| --- | --- |
| AC-001 | 静态地址和 Nacos 模式验证普通 gRPC、正常版本及采样时间，测试网关投影与动态菜单。 |
| AC-002 | 覆盖无身份、普通租户、权限撤销以及 System 不可用。验证普通 gRPC 缺少业务身份时拒绝访问。 |
| AC-003 | 模拟 401、超时、关闭和上游不可达，检查网关就绪与其他路由。 |
| AC-004 | 上游凭据从 Secret 文件加载，HTTPS 禁止重定向，版本字段白名单校验，出站指标按固定动作采集。 |

工程验证已通过 Go 工作区检查、Proto 生成一致性、真实 Nacos 下的 VPN gRPC 注册与解析、MySQL 8.0.43 的全部迁移及菜单种子一致性，以及 Saber 的 `pnpm run type-check` 和 `pnpm run build:prod`。浏览器用例见关联测试文档。

## 发布与回滚

先更新菜单及权限种子，再准备面板凭据，发布 VPN 可选实例和 Gateway 配置，构建应用后核对动态菜单。关闭 VPN 时移除网关上游配置并重启，随后停止 VPN 实例。业务字段和表结构无变化。

## 变更记录

| 日期 | 版本 | 内容 |
| --- | --- | --- |
| 2026-11-19 | 0.1 | 定义只读状态页、授权边界和依赖故障表现。 |
| 2026-11-19 | 0.1 | 内部链路统一使用受控内网 gRPC。 |
