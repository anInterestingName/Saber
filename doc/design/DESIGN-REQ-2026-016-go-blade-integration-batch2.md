# Saber 接入 go-blade 第二批详细设计

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 功能/模块 | 部门树、字典与缓存、岗位管理、角色管理、角色菜单授权与五级DataScope |
| 设计编号 | DESIGN-REQ-2026-016 |
| 关联需求 | [REQ-2026-016](../requirements/REQ-2026-016-go-blade-integration-batch2.md) |
| 关联测试 | [TEST-REQ-2026-016](../test/TEST-REQ-2026-016-go-blade-integration-batch2.md) |
| 版本 / 状态 | 0.1 / 代码已实现，工程检查完成，待业务验收 |
| 目标迭代 | go-blade 第二批07–12 |
| 设计负责人 / 评审人 | Codex / 待指定 |
| 最后更新日期 | 2026-11-06 |

## 2. 设计摘要与范围

### 2.1 设计摘要

本设计承接 REQ-2026-016（工单07–12），在前后端不破坏既有未迁移页面的前提下，完成部门树、数据字典与公共字典缓存、岗位管理、角色分页管理、角色菜单授权读写闭环和角色五级 DataScope 数据权限的端到端对接。

### 2.2 关键决策

| 编号 | 决策 | 原因 | 影响 |
| --- | --- | --- | --- |
| DEC-001 | API-first 新增 `GET /blade-system/role/menu-keys`（gRPC `GetRoleMenuIds`） | 后端缺少目标角色已授权菜单回读接口，不能用当前用户 `routes` 代替 | 角色授权弹窗可精确回显并在回读失败时阻断保存 |
| DEC-002 | 树与分页业务统一采用“新鲜完整数据 + 字符串 ID 定位”获取详情 | 后端无独立 `/dept/detail`、`/dict/detail`、`/post/detail`、`/role/detail` | 编辑前强制刷新最新数据，未命中或失败禁止提交 |
| DEC-003 | 字典缓存键绑定 `${tenantId}:${generation}:${code}` 并支持主动失效 | 防止切租户、切会话或字典变更后残留旧选项 | `useDictionary` 与 `dict.vue` 联动清理缓存 |
| DEC-004 | 角色管理改为 `usePagedList` 分页表格，上级角色全量拉取构树 | 后端 `/role/list` 返回 `IPage<RoleInfoVO>` 而非树数组 | 表格准确分页，上级选择器防环且不漏超10条记录 |
| DEC-005 | 移除菜单绑定 SQL 规则的旧 DataScope CRUD，统一为角色五级 `data_scope_type` + `dept_ids` | 后端 `DataScopePlugin` 按角色五级模型执行行级过滤 | `role.vue` 授权弹窗与 `datascope.vue` 共享同一后端模型 |

### 2.3 改动范围

| 层级 | 改动内容 | 不涉及内容 |
| --- | --- | --- |
| 后端 | `system.proto`（`GetRoleMenuIds`）、`systemserver.go`（部门/字典/角色防环与删除保护、角色菜单回读、自定义DataScope部门校验）、`routes.go`、`system_handler.go`、`openapi.yaml`、`02_seed_data.sql`、`000007` 迁移与集成测试 | 表结构变更、用户管理详情/导入导出（工单13–16） |
| 前端 | `src/api/system/{dept,dict,post,role}.ts`、`src/composables/useDictionary.ts`、`src/views/system/{dept,dict,post}.vue`、`src/views/authority/{role,datascope}.vue` | 其他未迁移业务视图 |

## 3. 总体设计

### 3.1 架构图

```mermaid
flowchart LR
    V1[dept / dict / post 页面] --> API1[领域 DTO & 全量分页/树适配层]
    V2[role / datascope 页面] --> API2[角色 CRUD / 菜单授权 / 五级 DataScope API]
    API1 & API2 --> AX[统一 Axios & 会话世代守卫]
    AX --> GW[Gateway HTTP Handler]
    GW --> SYS[System gRPC Service]
    SYS --> DB[(GORM + TenantPlugin + DataScopePlugin)]
```

### 3.2 组件职责

| 组件 | 职责 | 输入 | 输出 |
| --- | --- | --- | --- |
| `api/system/dept.ts` | 部门树 DTO 转换、本地多条件过滤、新鲜节点定位 | 查询条件 / 表单 | 含 `title/label/value` 的 `DeptEntity[]` |
| `api/system/dict.ts` & `useDictionary.ts` | 字典全量分页拉取构树、按 `code` 精确过滤选项、租户世代缓存与失效 | `code` / 查询条件 / 表单 | 字典树或 `DictionaryItem[]` |
| `api/system/post.ts` | 岗位分页 DTO、全量岗位选项拉取、新鲜详情定位、`post_id` 逗号列表转换 | 分页参数 / 表单 | `PageResult<PostRecord>` / `PostRecord[]` |
| `api/system/role.ts` | 角色分页 DTO、全量角色构树、新鲜详情、菜单候选树与 `menu-keys` 回读、`grant` 与 `grant-datascope` | 角色查询 / 授权载荷 | 角色分页、角色树、菜单授权与数据范围结果 |
| `views/authority/role.vue` & `datascope.vue` | 角色 CRUD、菜单权限勾选（含半选恢复）、五级 DataScope 与自定义部门树配置 | 用户交互 | 后端持久化与权限缓存失效 |

### 3.3 新增依赖

不适用（不新增任何第三方依赖）。

## 4. 核心流程设计

### 4.1 技术流程图

```mermaid
sequenceDiagram
    participant UI as 角色/数据权限页面
    participant API as role/dept/menu API
    participant GW as Gateway
    participant SYS as SystemService
    UI->>API: 打开角色权限设置(roleId)
    par 加载候选菜单树与部门树
        API->>GW: GET /blade-system/menu/tree
        API->>GW: GET /blade-system/dept/tree
    and 回读目标角色已授菜单与最新角色记录
        API->>GW: GET /blade-system/role/menu-keys?role_id=...
        API->>GW: GET /blade-system/role/list (全量定位角色)
    end
    GW->>SYS: gRPC 调用 (校验租户与 role:grant)
    SYS-->>UI: 返回 menuTree + deptTree + menuIds + dataScopeType/deptIds
    UI->>GW: POST /blade-system/role/grant 或 /grant-datascope
    GW->>SYS: 校验防越权/租户部门有效性 -> 事务写入 + Outbox 广播清缓存
    SYS-->>UI: 保存成功，重新回读一致
```

### 4.2 异常与边界流程

| 场景 | 处理位置 | 处理方式 | HTTP/错误码 | 数据是否改变 |
| --- | --- | --- | --- | :---: |
| 删除含子节点的部门/字典/角色 | `SystemServer` | 查询未删除子节点数量 > 0 时拒绝删除 | 400 / InvalidArgument | 否 |
| 删除已绑定未删除用户的角色 | `SystemServer.DeleteRoles` | 检查用户 `role_id` 关联，存在则拒绝删除 | 400 / InvalidArgument | 否 |
| 父节点设为自身或子孙节点 | 前端树禁用 + `SystemServer` | 遍历父链检测环路，发现环路拒绝保存 | 400 / InvalidArgument | 否 |
| 自定义 DataScope 未选部门或含外租户部门 | 前端校验 + `GrantRoleDataScope` | 校验 `dept_ids` 非空且均属于当前租户有效部门 | 400 / InvalidArgument | 否 |
| 非超管调用 `GrantRoleDataScope` | `GrantRoleDataScope` | 校验 `isSuperAdmin`，非超管拒绝 | 403 / PermissionDenied | 否 |

### 4.3 事务、并发与幂等

- 角色菜单授权（`GrantRoleMenus`）与数据权限授权（`GrantRoleDataScope`）均在 `executeWithRBACOutbox` 事务中执行，并清理网关 `PermCache`。
- 岗位、角色编辑提交前通过新鲜记录快照比对檢測并发变更；详情或选项加载失败时禁止提交。

## 5. 后端设计

### 5.1 路由、模型与服务

1. **新增角色已授权菜单回读接口**：
   - Proto：`rpc GetRoleMenuIds(GetRoleMenuIdsRequest) returns (GetRoleMenuIdsResponse);`（请求 `int64 role_id = 1;`，响应 `repeated int64 menu_ids = 1;`）。
   - Gateway：`GET /blade-system/role/menu-keys`（支持 query `role_id` 或 `roleId` 或 `roleIds` 单个角色 ID），受 `requireWritePerm("role:grant")` 保护，响应 `data: { menu_ids: string[] }`。
   - Server：校验当前租户下 `role_id` 存在且未删除，操作者具备 `role:grant`（或超管），查询 `blade_role_menu` 并过滤当前仍存在的未删除 `blade_menu` ID 列表返回。
2. **部门、字典、角色完整性与防环**：
   - `SaveDept` / `SaveDict` / `SaveRole`：当 `parent_id > 0` 时校验父节点存在且属于当前租户（字典除外），并沿父链向上检查不能命中 `req.Id`。
   - `DeleteDepts` / `DeleteDicts` / `DeleteRoles`：检查是否存在 `parent_id IN ids AND is_deleted = 0` 的子节点；`DeleteRoles` 额外检查当前租户下是否存在未删除用户持有该角色 ID。
   - `SaveRole`：允许更新时将 `parent_id` 设为 `0`，保留既有 `data_scope_type` 与 `data_scope_dept_ids`（除非显式传入有效值）。
   - `GrantRoleDataScope`：当 `data_scope_type == 2`（自定义部门）时，强制要求 `dept_ids` 非空，且查询 `blade_dept` 验证全部 `dept_ids` 均属于当前租户且未删除；当 `data_scope_type != 2` 时清空 `data_scope_dept_ids`。
3. **种子与迁移（`000007_add_post_navigation_and_dict_seed.up.sql` 及 `02_seed_data.sql`）**：
   - 补齐 `/system/post`（`views/system/post`）岗位管理菜单并关联给默认 `000000` 租户 `administrator` 角色。
   - 补齐 `post_category`（1:高层、2:中层、3:基层、4:其他）与 `data_scope_type`（1:全部数据、2:自定义部门、3:本级部门、4:本级及子部门、5:仅本人数据）系统字典种子。

### 5.2 认证与数据归属

- 全部接口经网关 JWT 认证与 `Blade-Tenant-Id` 校验。
- 部门、岗位、角色由 `TenantPlugin` 强制隔离在当前 Claims 租户内。

## 6. API 契约

### 6.1 接口清单

| 方法 | 路径 | 用途 | 访问条件 | 变更类型 |
| --- | --- | --- | --- | --- |
| GET | `/blade-system/dept/tree` | 获取部门树 | 登录态 | 前端适配 + OpenAPI Schema |
| POST | `/blade-system/dept/submit` | 新增/修改部门 | `dept:add` | 防环校验 + OpenAPI Schema |
| POST | `/blade-system/dept/remove` | 删除部门 | `dept:delete` | 子部门保护 + OpenAPI Schema |
| GET | `/blade-system/dict/list` | 分页查询字典 | 登录态 | 前端全量构树/选项 + OpenAPI Schema |
| POST | `/blade-system/dict/submit` | 新增/修改字典 | `dict:add` | 防环校验 + OpenAPI Schema |
| POST | `/blade-system/dict/remove` | 删除字典 | `dict:delete` | 子项保护 + OpenAPI Schema |
| GET | `/blade-system/post/list` | 分页查询岗位 | 登录态 | 前端适配 + OpenAPI Schema |
| POST | `/blade-system/post/submit` | 新增/修改岗位 | `post:add` | 前端适配 + OpenAPI Schema |
| POST | `/blade-system/post/remove` | 删除岗位 | `post:delete` | 前端适配 + OpenAPI Schema |
| GET | `/blade-system/role/list` | 分页查询角色 | `role:list` | 前端分页与构树 + OpenAPI Schema |
| POST | `/blade-system/role/submit` | 新增/修改角色 | `role:add` | 防环与字段保留 + OpenAPI Schema |
| POST | `/blade-system/role/remove` | 删除角色 | `role:delete` | 子角色/用户引用保护 + OpenAPI Schema |
| GET | `/blade-system/role/menu-keys` | 查询目标角色已授菜单ID列表 | `role:grant` | **新增契约** |
| POST | `/blade-system/role/grant` | 角色分配菜单与按钮权限 | `role:grant` | 前端适配 + OpenAPI Schema |
| POST | `/blade-system/role/grant-datascope` | 角色配置五级DataScope与自定义部门 | `role:grant` + 超管 | 部门校验 + 前端重做 + OpenAPI Schema |

## 7. 前端设计

### 7.1 页面与组件

- `src/views/system/dept.vue`：移除 `getTenantSelect` 强依赖，使用 `dept/tree` 并在前端支持 `deptName` 与 `fullName` 过滤；查看/编辑刷新完整树定位详情；操作权限映射 `dept:add`、`dept:delete`。
- `src/views/system/dict.vue` & `src/composables/useDictionary.ts`：通过 `/dict/list` 全量分页拉取构树，支持 `code`/`dictValue`/`remark` 过滤；`useDictionary` 按租户+会话世代隔离缓存并在字典变更时清空；`dictKey` 保持字符串并在 `DictSelect`/`DictTag` 中支持 `number`/`string` 转换（保留 `0`）。
- `src/views/system/post.vue`：移除表单 `tenantId` 必填与 `getTenantSelect` 调用；使用 `post_code`/`post_name`/`category`/`sort`/`remark`/`status` DTO；编辑使用新鲜完整记录查询；提供 `splitPostIds` / `joinPostIds` 辅助方法供用户表单多选岗位复用。
- `src/views/authority/role.vue`：改为 `usePagedList` 分页列表；上级角色通过 `getRoleTree`（全量分页构树）加载并禁用自身及后代；权限设置弹窗包含“菜单权限”（`TreeCheckPanel` 绑定 `/menu/tree` 与 `/role/menu-keys`，正确处理父子半选与全选提交）和“数据权限”（五级 `data_scope_type` 选择 + `data_scope_type === 2` 时启用部门树勾选）。
- `src/views/authority/datascope.vue`：重做为基于角色的五级数据权限管理页面（分页查询角色、展示当前五级数据权限类型标签、点击配置打开五级 DataScope 与自定义部门树弹窗并调用 `/blade-system/role/grant-datascope`），彻底移除对旧 `/blade-system/scope/data-scope/*` 的调用。

## 8. 数据库、配置与发布影响

- 新增 `deploy/sql/migrations/000007_add_post_navigation_and_dict_seed.up.sql` 并同步 `deploy/sql/02_seed_data.sql`：补齐 `/system/post` 菜单与默认管理员授权，补齐 `post_category` 与 `data_scope_type` 字典种子。
- 不涉及表结构修改，不新建数据库设计文档。

## 9. 安全、测试与可观测性

- 后端测试覆盖：部门防环与含子部门删除拒绝、字典防环与含子项删除拒绝、角色防环与关联删除拒绝、`GET /blade-system/role/menu-keys` 租户隔离与权限校验、`POST /blade-system/role/grant-datascope` 自定义部门跨租户/空列表拒绝及五级 DataScope 用户查询过滤验证、OpenAPI 路由与 Schema 100% 覆盖、SQL 迁移 000001–000007 幂等测试。
- 前端检查覆盖：`pnpm run type-check`、`pnpm run build:prod` 及 07–12 离线语义验证脚本。

## 10. 发布与回滚

- 发布时先应用 `000007` 迁移，再发布后端与前端。
- 回滚时回退前后端版本，新增的只读端点 `/blade-system/role/menu-keys` 与幂等种子不影响旧数据安全。

## 11. 风险、评审与变更

### 11.1 验证结论与边界

本批次工程门禁与隔离集成测试结果如下（不能替代浏览器与目标环境手工验收）：

| 检查项 | 实际结果与边界 |
| --- | --- |
| 前端 `pnpm run type-check` | 通过（0 错误） |
| 前端 `pnpm run build:prod` | 通过（生产模式打包成功） |
| 前端 07–12 离线语义检查 (`verify-batch2.cjs`) | 4 组全部通过（覆盖部门树过滤/新鲜详情、字典超页拉取/根项排除/租户世代缓存隔离、岗位多选字符串 ID 往返、角色树/菜单授权祖先补齐/五级 DataScope 校验） |
| 第一批导航/参数回归 (`verify-navigation.cjs`) | 16 组全部通过 |
| 后端 `./scripts/check-proto.ps1` | 通过（`system.proto` 与生成桩完全一致） |
| 后端 `./scripts/check.ps1` | 全部通过（全仓 `gofmt` LF 换行 + 7 个模块 `go vet` 与 `go test` 全绿，含 `TestSystemService_Batch2_*` 与 `TestGateway_Batch2_*` 全链路集成测试） |
| 正式浏览器/目标环境手工验收 | 未执行；关联测试文档 8 项均保持“未执行” |

### 11.2 变更记录

| 日期 | 版本 | 变更内容 | 原因 | 影响 | 修改人 |
| --- | --- | --- | --- | --- | --- |
| 2026-11-06 | 0.1 | 建立第二批（工单07–12）详细设计并完成前后端实现与工程验证 | 用户指示规划并实施07–12 | 工单07–12前后端与OpenAPI/000007迁移 | Codex |
