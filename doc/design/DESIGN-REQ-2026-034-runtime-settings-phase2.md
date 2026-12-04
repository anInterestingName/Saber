# 商城与 VPN 运行时设置详细设计

## 1. 文档信息

DESIGN-REQ-2026-034，0.1，开发中，2026-11-24。 [需求](../requirements/REQ-2026-034-runtime-settings-phase2.md) · [数据库](../database/DB-REQ-2026-034-runtime-settings-phase2.md) · [测试](../test/TEST-REQ-2026-034-runtime-settings-phase2.md) · [前端工单](../../../go-blade/.scratch/runtime-settings-phase2/issues/06-saber-settings-ui.md)

## 2. 设计摘要与范围

两域共享设置卡片，现有业务页提供入口和停用反馈。

## 3. 总体设计

Saber 经 Gateway 访问 System 设置服务。业务服务在各自入口读取配置。

## 4. 核心流程设计

按配置键隔离卡片状态。提交成功只更新对应卡片。冲突刷新权威值并要求重新调整该项，保留其他草稿。

## 5. 后端设计

商城兑换锁内复读继承事务截止时间，初始预算 500ms，禁用重试。VPN 优先检查已有履约或操作键，再校验新请求开关。

## 6. API 契约

`GET /blade-{vpn|commerce}/settings/list` 返回有序数组，支持 cached 或 authoritative。`POST /blade-{vpn|commerce}/settings/item` 保存键、布尔值及期望版本，冲突为 48302。 [OpenAPI](../../../go-blade/api/openapi/openapi.yaml)

## 7. 前端设计

共享 Element Plus 与 ListPanel。租户或会话变化时取消请求并隔离迟到结果。使用实时精确权限显示设置和 SKU 快捷入口。

## 8. 数据库、配置与发布影响

依赖迁移 000037、System 调用方租户授权、两套独立的设置凭证及既有履约凭证。

## 9. 安全、测试与可观测性

验证权限撤销、租户隔离、no-store 和故障状态。保留设置审计。

## 10. 发布与回滚

System 先行，核实消费者版本与运营初值后切流。回退保留配置数据。 [发布工单](../../../go-blade/.scratch/runtime-settings-phase2/issues/07-integration-acceptance-and-docs.md)

## 11. 风险、评审与变更

2026-11-24 建立 0.1 版。正式启售依赖积分补偿验收。