# VPN 多面板运维数据库设计

REQ-2026-029 · 版本 0.1 · 2026-11-21

[需求](../requirements/REQ-2026-029-vpn-panels.md) · [详细设计](../design/DESIGN-REQ-2026-029-vpn-panels.md)

## 平台面板

`blade_vpn_panel` 是平台全局业务表，无租户字段。主键为应用生成的雪花 ID，永久占用的 `panel_key` 强制 ASCII、区分大小写。表使用 InnoDB 和 utf8mb4，按主键倒序分页。`hk` 用于承接原固定配置、既有账户及待核实操作。

| 顺序 | 字段 | 约束与用途 |
| --- | --- | --- |
| 1 | id | BIGINT 主键 |
| 2 | panel_key | VARCHAR(32) 非空、唯一 |
| 3–4 | name、origin | 显示名称、部署允许的 HTTPS 源站，均非空 |
| 5–6 | admin_username、admin_password | 带版本的 AES-256-GCM 认证密文，均非空 |
| 7–8 | create_protocol、revision | 允许空协议，修订从 1 递增 |
| 9–11 | probe_status、probe_version、sampled_at | 未探测时状态为 0、版本为空、时间为 NULL |
| 12–18 | create_user、create_dept、create_time、update_user、update_time、status、is_deleted | DATETIME(3)，状态 1 启用、2 停用，逻辑删除默认 0 |

`000028` 新增面板表及菜单动作，同步全量初始化 SQL。不存在明文导入脚本，由获授权的面板运维录入原 HK 配置。配置更新持有面板行锁并核对修订，探测仅在同一配置修订上更新采样。已有关联时限制删除及源站变更。

## 套餐与账户

`000029` 新增关系表 `blade_vpn_panel_plan`。复合主键为 `(panel_id, tenant_id, plan_id)`，有到面板的外键和到套餐的复合外键。生效候选索引按 `tenant_id, plan_id, status, panel_id` 排列。启停使用状态 1、2，时间字段为 DATETIME(3)。已知 HK 的套餐按 ID 去重，在迁移时或首次录入 HK 时补齐。重复回填保留已有停用状态。历史套餐发布快照保留原字段和 ID。

`000030` 为 `blade_vpn_account_operation` 增加 ASCII 区分大小写的非空 `panel_key`，默认 `hk` 与原写入语义一致。索引 `(panel_key, status, is_deleted)` 用于检查面板的未完成操作。账户表已有 `panel_key` 及面板内用户名唯一性。保留原操作 ID、幂等键、单账户写入占位及历史数据。

发布前备份数据库，应用全部配套迁移，再发布服务。回退由部署配置和服务版本控制，数据库及升级记录保留。启用第二面板后暂停旧应用无法处理的流量，再按发布记录恢复。
