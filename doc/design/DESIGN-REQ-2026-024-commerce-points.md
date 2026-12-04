# Commerce 积分兑换商城详细设计

## 1. 文档信息

| 项目 | 内容 |
| --- | --- |
| 编号 / 版本 / 状态 | DESIGN-REQ-2026-024 / 0.4 / 开发中。积分账户管理已更新，部署与正式验收待完成 |
| 负责人 / 评审人 | Codex（编制） / 待指定 |
| 创建 / 最后更新 | 2026-11-17 / 2026-11-25 |
| 正式文档 | [需求](../requirements/REQ-2026-024-commerce-points.md)、[数据库](DB-REQ-2026-024-commerce-points.md)、[测试](../test/TEST-REQ-2026-024-commerce-points.md)、[索引](../requirements-index.md) |
| 原始输入 | [规格](../../../go-blade/.scratch/commerce-points/spec.md)、[数据库规划](../../../go-blade/.scratch/commerce-points/database-plan.md)、[01工单](../../../go-blade/.scratch/commerce-points/issues/01-requirements-and-contract.md)、[批次计划](../../../go-blade/.scratch/commerce-points/plan.md) |
| 契约与来源 | [Commerce Proto](../../../go-blade/api/proto/commerce/v1/commerce.proto)、[HTTP映射](../../../go-blade/api/proto/commerce/v1/http-contract.json)、[来源清单](../../../go-blade/docs/third-party/zcard-next-commerce.md) |

## 2. 设计摘要与范围

Commerce拥有商品、账户、账本、库存、订单、结算和交付。对外以一个Redeem调用隐藏本地事务、锁顺序及幂等细节；不向Gateway暴露独立扣分或标记已支付的流程。内部共享同一GORM事务句柄，不预建余额/支付策略接口。

商城已注册 35 条 HTTP 路由。后台和买家操作统一使用 System 角色授权。现行配置及发布顺序见[商城 RPC 说明](../../../go-blade/docs/database/commerce-rpc.md)。

## 3. 总体设计

```mermaid
flowchart LR
    UI[Saber 管理页与shop] --> G[Gateway 认证与泛型桥接]
    G --> C[Commerce RPC与业务入口]
    C --> T[同一GORM本地事务]
    T --> DB[(Commerce MySQL表)]
    C --> S[System 实时身份 权限 DataScope]
    C --> R[Resource 私有托管与短期签名]
    T -. 显式启用才写 .-> O[既有Transactional Outbox]
```

`cmd`只组装配置与生命周期；业务模块位于`services/commerce/internal`。catalog维护成交条件，inventory维护加密卡密，asset负责账本，redemption编排唯一事务，delivery负责本人取货；同服务模块可直接调用，跨服务只走Proto。复用pkg/config、database、rpc、jwt、snowflake、health、lifecycle、crypto、metrics和可选mq。

新增依赖：仅新服务模块和既有库；不引入Ent、第二套ORM、前端UI或队列。具体端口由02实施配置，不固定本机地址。

## 4. 核心流程设计

### 4.1 兑换与确定锁顺序

身份、权限和用户有效性RPC在事务之前完成。事务采用MySQL READ COMMITTED，设置有界超时。系统发生死锁/锁超时则整个事务回滚，允许以原request_id有界重试；不得重试已部分提交的分步骤操作。

1. 验证受信调用方、有效身份、经营租户、参数格式及方法POINTS。先以`(tenant,actor,REDEEM,request_id)`查原成功记录；同摘要直接返回原订单，身份与本人归属仍须检查，不再受下架/改价影响。
2. 为本次结果预分配雪花ID。在事务首部插入完整但尚未提交的成功请求行。唯一键竞争会等待获胜事务：冲突者回滚自身事务，在新读取中加载原成功结果并比较摘要。若获胜者回滚，后续请求可以正常插入。不能在同一旧快照中查不到结果就二次扣分。
3. 统一锁顺序：请求唯一键 → 商品行 → SKU行 → 账户行 → 卡密按id升序 → 原账本条目（仅冲正路径）。跨多行均按id升序。产品编辑/上下架/删除、SKU编辑、绑定和库存操作同样先商品再SKU，不能先锁卡密后锁账户/商品。
4. 商品和SKU锁定查询显式包含tenant/is_deleted及状态；校验sale_revision，选中最新不可变FILE绑定，检查正整数乘法与最大int64上限。
5. 账户按`tenant,owner,POINTS`唯一键创建/锁定；无账户时兑换为积分不足并整体回滚。开户竞争插入失败后重新锁定现存账户。冻结检查在行锁内。账户锁定、变动及账本使用同一事务。
6. CARD查询`tenant,sku,is_deleted=0,status=1 ORDER BY id LIMIT quantity FOR UPDATE`，不使用SKIP LOCKED制造暂时库存不足；SKU锁已将同规格库存写入串行化。锁定份数必须相等。先解密所有选定卡密并验证AAD，失败全回滚；明文不进入订单响应。
7. 插入订单/成交项；余额条件更新`available>=total AND lock_version=old`，写不可变账本、结算；卡密从1条件更新成2并绑定成交项和sold_time，检查影响行数；逐份交付或FILE权益/交付一同写入。
8. 所有约束、CAS、解密和持久化都成功才提交。只有提交后返回OrderDetail。未获提交确认时由同号重试查询结果；不返回卡密或签名URL。

```mermaid
sequenceDiagram
    participant G as Gateway
    participant C as Commerce
    participant D as MySQL
    G->>C: Redeem(稳定request_id,sku,quantity,revision,POINTS)
    C->>D: 查成功凭据
    alt 已成功且参数一致
      D-->>C: 原订单
    else 新请求
      C->>D: BEGIN + 唯一请求行 + 确定行锁
      C->>D: 订单/扣分/账本/结算/交付
      alt 任一失败
        C->>D: ROLLBACK 全部
      else 全部成功
        C->>D: COMMIT
      end
    end
    C-->>G: 统一安全结果
```

### 4.2 调账、冲正、冻结与幂等

调账先经System的ResolveBusinessAccess契约验证目标用户租户/有效性/部门，再按同样请求唯一键与账户行锁执行非零delta，不额外要求资产人员具有通用user:view权限。正值不能加法溢出，负值不接受最小int64以免取反溢出。只写增量，不提供绝对余额接口。`available`变化同时使`lock_version`加1并新增对应`account_revision`条目。

用户资料通过 System 目录接口按需获取。Commerce 启用后台账户同步后，使用现有账户表及租户、用户、资产类型唯一键幂等创建零积分记录。尚未记账时按用户当前部门判断调账范围，首次记账时固化归属。Saber 列表使用 `keyword` 查询用户，调账弹窗可从行直接带入用户或从顶部入口搜索选择。行核对复用原核对页面并锁定所选账户。

冲正预读原条目定位账户，在锁账户后复核原条目为MANUAL、同租户同账户、未冲正，反向delta且不为负。`UNIQUE(tenant,reversal_of_id)`兜底最多一次，冲正类型为REVERSAL，兑换REDEMPTION不接受。冻结与解冻锁账户，只推进`state_revision`并刷新修改人/时间，不制造账本修订空洞；幂等提交相同目标状态可返回成功，旧state_revision的不同状态修改拒绝。

业务request_id为ASCII `[A-Za-z0-9_-]{16,64}`，按确认动作生成，客户端网络重试保留。操作名固定REDEEM/ADJUST/REVERSE/IMPORT_CARDS。参数以固定字段顺序JSON UTF-8规范化后SHA256：兑换包含sku_id、quantity、sale_revision、settlement_method；调账包含owner_id、asset_type、delta、reason；冲正包含entry_id、reason；导入使用专用HMAC含完整规范化行及来源。身份与操作作为独立唯一键，不接受客户端tenant/actor。成功记录无短期TTL，失败回滚不占号。元数据短时HTTP防重对这四条路由应豁免，由业务幂等处理；不能让10秒防重拦截合法回放。

### 4.3 目录、版本与删除

名称/规格名、单价、启停、上架条件和FILE绑定变化都推进受影响SKU的sale_revision；商品名称/描述/类目/上下架变化在同一事务按id升序推进全部有效SKU修订，避免旧页面确认。SKU lock_version用于编辑CAS，sale_revision用于成交，不互换。编码遵循`[A-Za-z0-9_-]{1,64}`，创建后不可改；delivery_type和SKU所属商品不可改。

类目父级不允许自身/后代；有子类目或有效商品拒绝删除/停用。商品下架后可编辑和重新上架；删除需无订单引用，SKU删除需无订单/卡密/资料绑定引用。编码永久占用。卡密只可在可售/停用间切换，已售不允许任何库存状态回退。普通更新白名单保留创建元数据；所有路径显式tenant/is_deleted，不能仅依赖插件。

### 4.4 卡密加密、预览和整批导入

逐行去除首尾ASCII空白`SP/TAB/CR/LF`，不做大小写折叠或Unicode规范化；内部控制字符、空值或UTF-8非法均拒绝。规范化后每行1–512字节，每批1–5000条；HTTP解码总量不超过3MiB，gRPC沿用4MiB上限。全批检查后预览只返回valid/count/安全行号错误/preview_digest，错误最多显示100条并保留error_count；不回显前后缀，统一掩码`******`。

确认重新提交相同行和摘要并重新校验，不将预览视为锁定库存。相同业务请求先回放原批次，再检查重复内容；不同请求的历史重复由唯一键拒绝，整批回滚。`source_name`为业务来源标签，不记录本地完整路径。

06在pkg/crypto实现通用AAD原语及测试；Commerce内部封装`v1|tenant:<tenant>|product:<id>|sku:<id>`长度前缀编码AAD。使用持久32字节AES-256-GCM密钥环、随机nonce、key_version；与JWT和普通字段加密密钥分离。去重采用独立持久HMAC-SHA256盲索引密钥，输入包含tenant/SKU/规范化明文；该密钥不能随加密密钥轮换而静默更换。卡密密文不可按商品重新挪用。缺密钥时库存能力不可就绪，绝不生成临时密钥。轮换保留旧密钥版本，离线重新加密与摘要迁移另设受控流程；本期无上游存量卡密自动导入。

## 5. 后端设计与访问控制

### 5.1 必须实现的身份信任路径（02、11、18）

现有pkg/rpc拦截器会从Metadata恢复Claims，但不会验证其签名或调用方。Commerce新gRPC监听必须验证服务身份（mTLS，允许Gateway调用；维护任务另设显式身份），部署不向公网暴露。最小模式同样配置本地受信证书，不把“内网地址”当验证。Metadata与证书身份的绑定由新入口拦截器完成；普通业务请求要求UserID>0及显式租户，缺失不能回退默认租户。

Gateway 验证访问令牌及请求头租户，Commerce 校验身份租户与配置的 `OperatingTenantID` 一致。所有商城操作都通过 System 实时确认租户、账号、角色和范围。角色权限支持精确 action、全局通配和有效超管角色，买家资源范围仍限定本人。授权依赖故障时拒绝访问。内部 RPC 使用受控网络入口。

System的GetUser核验实时身份；D已在System Proto实现下列ResolveBusinessAccess内部契约。Commerce经mTLS调用，不直接查询System业务表；精确action与合并范围在System同一只读快照事务内解析：

```proto
// 放入system.v1，由SystemService实现；仅受信Commerce调用，身份来自验证后的Metadata。
message ResolveBusinessAccessRequest {
  string permission = 1;
  int64 target_user_id = 2; // 调账目标；其他操作为0，不接受跨租户目标。
}
message ResolveBusinessAccessResponse {
  bool allowed = 1;
  int64 user_id = 2;
  int64 dept_id = 3;
  bool all_data = 4;
  repeated int64 dept_ids = 5;
  bool include_self = 6;
  bool target_user_valid = 7;
  int64 target_dept_id = 8;
}
// rpc ResolveBusinessAccess(ResolveBusinessAccessRequest) returns (ResolveBusinessAccessResponse);
```

System须基于当前账号、有效角色和菜单action判定permission，复用本域DataScope解析；禁止客户端自行提交dept_ids/all_data。target字段只为已授权的资产操作返回本租户有效用户，不提供任意用户详情。买家使用现有GetUser(identity_only=true)校验当前账号后按本人读取，不需要后台permission，不能借目标验证扩大普通买家的读用户范围。

### 5.2 DataScope与业务主体

| 后台对象 | 部门列 / 本人列 | 说明 |
| --- | --- | --- |
| 类目/商品/SKU/库存批次与卡密 | create_dept / create_user | 创建归属；SKU继承商品授权，关联操作同时检查父对象 |
| 账户及账本 | owner_dept_id / owner_id | 开户时业务所有者部门；账本JOIN账户显式核对两表tenant |
| 订单/结算/成交项/交付/权益 | buyer_dept_id / buyer_id（由订单或权益定位） | 成交时业务买家部门；与后台操作者的create_dept分离 |
| 核对 | 对所有参与对象叠加同一授权范围 | JOIN每个租户条件；不能借统计泄漏范围外资产 |

开户/成交部门为当时System确认的快照，不自动随用户调岗重写历史。新账户的调账授权按System当前目标用户部门判定；既有账户按owner_dept_id判定。使用database.WithDataScope时明确DeptColumn/UserColumn；Raw/Exec/Table/JOIN/行锁路径手工加相同条件。本人路径永远由Claims.UserID决定owner/buyer，即使有后台权限也不把me接口扩展为任意人。

### 5.3 私有资料专用Resource契约（09、11）

Resource现有通用附件/签名/读取/删除契约尚不识别商城用途。09必须新增purpose=`commerce_private`、不可变resource_version及对象摘要（实体、全量DDL、新迁移同步），并冻结对象内容及原存储归属；普通上传/替换不能复用已托管对象Key。全部通用GetFile、GetPresignedURL（GET和PUT）、ListAttaches、DeleteAttaches及直传覆盖路径必须识别该用途：不给普通调用者内容/对象Key/链接，拒绝删除或覆盖，即使可猜Key也无效；内容签名验证独立、仅专用受信流程可签发。公开封面不能使用commerce_private附件。

09在resource.v1添加以下内部RPC，禁止映射为通用公开HTTP：

```proto
message RegisterCommerceAssetRequest { int64 attach_id = 1; }
message RegisterCommerceAssetResponse {
  int64 attach_id = 1; string resource_version = 2;
  string display_name = 3; string content_sha256 = 4;
}
message SignCommerceAssetRequest {
  int64 attach_id = 1; string resource_version = 2;
  int64 entitlement_id = 3; int64 buyer_id = 4; int32 expires = 5;
}
message SignCommerceAssetResponse { string url = 1; int32 expires_in = 2; }
// ResourceService.RegisterCommerceAsset / SignCommerceAsset，仅验证过的Commerce服务身份。
```

绑定前先由Resource核对tenant、文件存在/摘要、私有性并托管。相同attach注册幂等，resource_version不变；Commerce再锁商品/SKU检查lock_version，插入不可变product_asset并推进sale_revision。跨服务无分布式事务：若后段失败，已托管孤立附件仍保留且不可公开，允许同attach重试，不自动删除或退回公开用途。资料绑定版本取SKU下最大version+1并受SKU锁保护。

买家下载先读取本租户本人完成订单、交付和有效权益及不可变绑定；事务结束后调用SignCommerceAsset，TTL固定60秒。Resource验证服务身份、tenant、用途、版本、存在性和expiry范围；签名URL不得带登录Token。拒绝/依赖失败不写第二笔订单，不扣积分。已经签发的URL在有效期内可能可用，不能保证立即撤销。首期无权益撤销或托管资料物理删除入口，状态仅有效。

## 6. API 契约

### 6.1 通用编码与校验

35 个 RPC 及对应 HTTP 路由已注册，网关复用泛型桥接、严格白名单 DTO 及显式 VO。核对接口支持 `cursor` 和 `page_size`。字段、类型和编号见 [Proto 契约](../../../go-blade/api/proto/commerce/v1/commerce.proto)，路由和权限见 [HTTP 契约](../../../go-blade/api/proto/commerce/v1/http-contract.json)。

HTTP请求/响应字段统一snake_case，ID使用snowflake.ID视图字段，积分/带符号delta/全部修订均为十进制字符串；不使用JS Number或浮点计算。Proto同样使用string避免生成调用方丢失精度；Gateway必须显式安全VO，不直接JSON编码Proto。积分允许范围0..9223372036854775807，正值不含前导+，负delta无-0/前导0；ID为正整数，创建id/可空关联使用空串表示未指定。拒绝数字JSON形式的积分字段以及科学计数法，雪花ID由snowflake.ID兼容string/number后转规范字符串；number超过安全整数的客户端不得发送，客户端一律string。

所有写请求拒绝未知字段（包括tenant_id、actor_id、buyer_id、create_user和price），缺失必填字段与未知枚举均400；不能仅凭proto3零值推测合法性。新增允许清空的字符串按白名单整体编辑；创建状态服务端设默认值，变更状态走专用接口。未知asset_type、settlement_method以及BALANCE/EXTERNAL_PAYMENT全部48202；不对空值默认成POINTS。

HTTP外壳为Response[T]：成功code=200/success=true；业务失败success=false/data=null。沿用ResultResponse，业务错误一般HTTP200；身份/权限中间件可HTTP401/403，调用者必须同时检查success/code，不能把业务码482xx当HTTP状态。分页为IPage[T]，current默认1、size默认20且1–100、records空数组；Gateway补pages。时间用UTC RFC3339毫秒，时间区间[from,to)。稳定排序：商品sort,id升序，订单completed_time,id降序，账本account_revision,id降序，库存id升序，批次create_time,id降序，账户id降序。禁止自由SQL排序列；目录和商品下SKU上限分别1000和100，超过明确业务拒绝。

### 6.2 路由、DTO与权限矩阵

下表记录接口、权限码与数据范围。System 菜单使用冒号 action，Gateway 附带对应的 Saber 下划线按钮别名。后台与买家操作使用同一套权限判定。

| RPC | HTTP路径（前缀/blade-commerce） | 请求 → 响应 | 后端action / Saber按钮 | 约束 |
| --- | --- | --- | --- | --- |
| `ListCategories` | `GET /blade-commerce/category/list` | `Empty` → `CategoryList` | `commerce:catalog:view` / `commerce_catalog_view` | 经营租户+后台权限+适用DataScope |
| `SaveCategory` | `POST /blade-commerce/category/submit` | `SaveCategoryRequest` → `MutationResult` | `commerce:catalog:edit` / `commerce_catalog_edit` | 经营租户+后台权限+适用DataScope |
| `DeleteCategory` | `POST /blade-commerce/category/remove` | `DeleteRequest` → `MutationResult` | `commerce:catalog:delete` / `commerce_catalog_delete` | 经营租户+后台权限+适用DataScope |
| `ListProducts` | `GET /blade-commerce/product/list` | `ProductListRequest` → `ProductList` | `commerce:catalog:view` / `commerce_catalog_view` | 经营租户+后台权限+适用DataScope |
| `GetProduct` | `GET /blade-commerce/product/detail` | `IDRequest` → `ProductDetail` | `commerce:catalog:view` / `commerce_catalog_view` | 经营租户+后台权限+适用DataScope |
| `SaveProduct` | `POST /blade-commerce/product/submit` | `SaveProductRequest` → `MutationResult` | `commerce:catalog:edit` / `commerce_catalog_edit` | 经营租户+后台权限+适用DataScope |
| `SetProductStatus` | `POST /blade-commerce/product/status` | `SetProductStatusRequest` → `MutationResult` | `commerce:catalog:publish` / `commerce_catalog_publish` | 经营租户+后台权限+适用DataScope |
| `DeleteProduct` | `POST /blade-commerce/product/remove` | `DeleteRequest` → `MutationResult` | `commerce:catalog:delete` / `commerce_catalog_delete` | 经营租户+后台权限+适用DataScope |
| `ListSKUs` | `GET /blade-commerce/product/sku/list` | `IDRequest` → `SKUList` | `commerce:catalog:view` / `commerce_catalog_view` | id为商品ID |
| `SaveSKU` | `POST /blade-commerce/product/sku/submit` | `SaveSKURequest` → `MutationResult` | `commerce:catalog:edit` / `commerce_catalog_edit` | 经营租户+后台权限+适用DataScope |
| `DeleteSKU` | `POST /blade-commerce/product/sku/remove` | `DeleteRequest` → `MutationResult` | `commerce:catalog:delete` / `commerce_catalog_delete` | 经营租户+后台权限+适用DataScope |
| `BindFile` | `POST /blade-commerce/product/file/bind` | `BindFileRequest` → `FileBinding` | `commerce:catalog:file` / `commerce_catalog_file` | 经营租户+后台权限+适用DataScope |
| `ListCards` | `GET /blade-commerce/inventory/card/list` | `InventoryListRequest` → `CardList` | `commerce:inventory:view` / `commerce_inventory_view` | 经营租户+后台权限+适用DataScope |
| `ListCardBatches` | `GET /blade-commerce/inventory/batch/list` | `InventoryListRequest` → `BatchList` | `commerce:inventory:view` / `commerce_inventory_view` | batch_id/status不得传 |
| `PreviewCards` | `POST /blade-commerce/inventory/preview` | `PreviewCardsRequest` → `CardPreview` | `commerce:inventory:import` / `commerce_inventory_import` | 经营租户+后台权限+适用DataScope |
| `ImportCards` | `POST /blade-commerce/inventory/import` | `ImportCardsRequest` → `BatchSummary` | `commerce:inventory:import` / `commerce_inventory_import` | 经营租户+后台权限+适用DataScope |
| `SetCardStatus` | `POST /blade-commerce/inventory/card/status` | `SetCardStatusRequest` → `MutationResult` | `commerce:inventory:edit` / `commerce_inventory_edit` | 经营租户+后台权限+适用DataScope |
| `ListAccounts` | `GET /blade-commerce/asset/account/list` | `AccountListRequest` → `AccountList` | `commerce:asset:view` / `commerce_asset_view` | 经营租户+后台权限+适用DataScope |
| `AdjustPoints` | `POST /blade-commerce/asset/adjust` | `AdjustPointsRequest` → `Entry` | `commerce:asset:adjust` / `commerce_asset_adjust` | 经营租户+后台权限+适用DataScope |
| `ReverseEntry` | `POST /blade-commerce/asset/reverse` | `ReverseEntryRequest` → `Entry` | `commerce:asset:reverse` / `commerce_asset_reverse` | 经营租户+后台权限+适用DataScope |
| `SetAccountStatus` | `POST /blade-commerce/asset/account/status` | `SetAccountStatusRequest` → `MutationResult` | `commerce:asset:freeze` / `commerce_asset_freeze` | 经营租户+后台权限+适用DataScope |
| `ListEntries` | `GET /blade-commerce/asset/entry/list` | `EntryListRequest` → `EntryList` | `commerce:asset:view` / `commerce_asset_view` | 经营租户+后台权限+适用DataScope |
| `ListOrders` | `GET /blade-commerce/order/list` | `OrderListRequest` → `OrderList` | `commerce:order:view` / `commerce_order_view` | 经营租户+后台权限+适用DataScope |
| `GetOrder` | `GET /blade-commerce/order/detail` | `IDRequest` → `OrderDetail` | `commerce:order:view` / `commerce_order_view` | 经营租户+后台权限+适用DataScope |
| `Reconcile` | `POST /blade-commerce/reconciliation/check` | `ReconcileRequest` → `ReconcileResult` | `commerce:reconcile:view` / `commerce_reconcile_view` | 经营租户+后台权限+适用DataScope |
| `ListShopCategories` | `GET /blade-commerce/shop/categories` | `Empty` → `CategoryList` | `认证+本人` / `无后台按钮` | 只返回启用类目 |
| `ListShopProducts` | `GET /blade-commerce/shop/products` | `ProductListRequest` → `ProductList` | `认证+本人` / `无后台按钮` | status禁止传；只返回可售商品 |
| `GetShopProduct` | `GET /blade-commerce/shop/product` | `IDRequest` → `ProductDetail` | `认证+本人` / `无后台按钮` | 只返回可售商品/规格 |
| `GetMyAsset` | `GET /blade-commerce/me/assets` | `Empty` → `Account` | `认证+本人` / `无后台按钮` | 从身份确定owner |
| `ListMyEntries` | `GET /blade-commerce/me/entries` | `EntryListRequest` → `EntryList` | `认证+本人` / `无后台按钮` | account_id禁止传 |
| `Redeem` | `POST /blade-commerce/shop/redeem` | `RedeemRequest` → `OrderDetail` | `认证+本人` / `无后台按钮` | 核心本地原子事务 |
| `ListMyOrders` | `GET /blade-commerce/me/orders` | `OrderListRequest` → `OrderList` | `认证+本人` / `无后台按钮` | buyer_id禁止传 |
| `GetMyOrder` | `GET /blade-commerce/me/order` | `IDRequest` → `OrderDetail` | `认证+本人` / `无后台按钮` | id为本人订单ID |
| `GetMyDelivery` | `GET /blade-commerce/me/deliveries` | `IDRequest` → `MyDelivery` | `认证+本人` / `无后台按钮` | id为本人订单ID；敏感不缓存 |
| `GetMyDownload` | `POST /blade-commerce/me/downloads` | `IDRequest` → `DownloadResult` | `认证+本人` / `无后台按钮` | id为本人权益ID；每次新签名 |

### 6.3 关键响应和字段限制

OrderDetail包含订单/唯一成交项、settlement_id和asset_entry_id，不包含卡密、密文、hash、对象Key或签名URL。MyDelivery仅本人主动查询返回已交付卡密或权益ID；不重新分配库存。DownloadResult只有新生成URL、expires_in=60和安全资料名。ListShopProducts拒绝status筛选，ListMyEntries拒绝account_id，ListMyOrders拒绝buyer_id，ListCardBatches拒绝batch_id/status；共享Proto请求不代表HTTP可传这些字段。本人资产始终POINTS，首次无账户返回id空、available="0"、lock_version="0"、state_revision="1"。

保存和状态修改的MutationResult返回id、最新lock_version及适用sale_revision；SetAccountStatus返回最新state_revision，不适用修订字段为空串，不能把状态修订误称账本修订。删除返回被删除id和最新编辑版本，不批量部分成功。预览失败是成功执行校验，CardPreview.valid=false；确认导入失败才为业务错误且全批回滚。

Reconcile为POST但只读：时间跨度最多31天，单次最多核对10000个根对象、返回最多1000异常，超出truncated=true需缩小范围；账本按账户核对截至to_time的前后值/修订连续性，从窗口前最后一条作基线。核对使用只读一致性快照，不将并发中间态作为确定差异；无自动修复。仅返回差异种类与引用，不回显内容。

### 6.4 业务错误冻结（11落实pkg/xerr常量、文案及gRPC映射测试）

当前xerr仅有通用及480xx/481xx码，以下482xx为新设计，尚未实现。缺显式映射会落入Internal，11必须同步修正，不能借BIZ_ERR串伪造成功。

| 业务码 / 常量 | 安全文案/条件 | gRPC | 用户动作 |
| --- | --- | --- | --- |
| 48201 CommerceUnavailable | 商城暂不可用（配置或依赖） | Unavailable | 稍后同号重试 |
| 48202 CommerceMethodUnsupported | 当前仅支持积分兑换 | InvalidArgument | 修正资产/方法 |
| 48203 CommerceNotFound | 记录不存在或无权访问 | NotFound | 返回列表；不区分他人记录 |
| 48204 CommerceCodeDuplicate | 编码已被占用 | AlreadyExists | 修改编码 |
| 48205 CommerceConflict | 记录已变更，请刷新 | Aborted | 刷新后确认 |
| 48206 CommerceSaleChanged | 成交条件已变化，请重新确认 | Aborted | 新确认动作生成新号 |
| 48207 CommerceNotSaleable | 商品或规格当前不可兑换 | FailedPrecondition | 返回商品页 |
| 48208 CommercePointsInsufficient | 可用积分不足 | FailedPrecondition | 调整选择 |
| 48209 CommerceAccountFrozen | 积分账户已冻结 | FailedPrecondition | 有权人员解冻 |
| 48210 CommerceStockInsufficient | 可用库存不足 | FailedPrecondition | 调整份数 |
| 48211 CommerceRequestConflict | 请求号与原操作参数不一致 | AlreadyExists | 查询原结果，禁止自动换号 |
| 48212 CommerceReversalForbidden | 此条目不可冲正或已冲正 | FailedPrecondition | 查看原账本 |
| 48213 CommerceImportInvalid | 整批导入校验失败 | InvalidArgument | 重新预览修正 |
| 48214 CommerceKeyUnavailable | 库存交付暂不可用 | FailedPrecondition | 运维检查，不暴露密文细节 |
| 48215 CommerceFileUnavailable | 资料暂不可下载，请稍后重试 | FailedPrecondition | 保留权益重试 |
| 48216 CommerceDeleteForbidden | 存在业务引用，不能删除 | FailedPrecondition | 停用/下架 |
| 48217 CommerceScopeUnavailable | 无法确认当前数据权限 | PermissionDenied | 拒绝放行 |
| 48218 CommerceArithmeticInvalid | 积分数值超出允许范围 | InvalidArgument | 修正数量/分值 |

一般参数错误400、无有效身份401、非经营租户/缺权限403、意外内部异常500沿用既有xerr；所有内部异常不直接err.Error()返回。业务错误均使用xerr.NewCodeError并经ToGrpcError/ResultResponse处理；内部错误日志同样不得带卡密或签名URL。

## 7. 前端设计

E 批统一接入 Saber 主布局：`src/views/commerce/` 承载商城商品、本人资产/订单及运营页面，API 集中在 `src/api/commerce/` 并复用 `@/axios`。一个「积分商城」动态菜单组，仅渲染当前角色获授的页面与操作；商品详情、订单详情和交付复用所属入口的路由守卫，不单列菜单。不新增买家 layout、静态入口或模式切换。新 i18n 键同步 zh/en/ja。

E 首轮实现 `commerce:shop:view`、`commerce:shop:redeem`、`commerce:me:assets`、`commerce:me:orders`、`commerce:me:delivery` 五项权限。个人 HTTP 和 Commerce RPC 均读取当前 System 精确授权，不继承运营权限、管理员身份或通配权限；本人数据继续由服务端按登录身份确定。动态叶菜单必须同时具备页面授权与对应查看动作。第 `000023` 号增量复用 `/commerce` 父菜单，不新增角色或默认授权：在经营租户的角色设置中勾选根、所需页面及查看动作，再勾选可选的提交兑换与本人交付动作。

当前正式页面包括商品与 SKU 抽屉、我的积分及分页流水、我的订单与主动交付、运营兑换订单。兑换抽屉展示已知的积分差额和明确的失败原因。提交前仅在当前浏览器标签按租户和用户保存原兑换请求及报价。兑换结果未确认时，可在抽屉或列表工具栏确认上次兑换结果，回查继续使用原请求。卡密及短期签名链接不写入浏览器存储。运营订单不调用本人交付接口。商品/SKU 运营维护、卡密导入、积分运营和核对仍待实现或验收。

收到未知结果保留同一个 `request_id` 和规范参数；为支持刷新，仅保留绑定用户、租户与当前会话的非敏感待确认参数，不自动提交或换号。会话变化清除待确认状态。不要把卡密、Token 和签名 URL 放进新的持久化状态或日志。离开交付记录即清理明文；异步旧响应不能覆盖新上下文。受控代码使用 TypeScript、Composition API，积分展示保留字符串，必要求和用 BigInt。

PageContainer/SearchPanel/ListPanel/FormDialog/DetailDrawer复用现有实现；明暗、自定义主色、1440/1024/375视口、键盘及固定弹窗工具栏纳入各页面票与19。失败保留非敏感表单输入，axios统一错误提示不重复弹出；确认/导入/冲正有独立提交锁，成功后才刷新或关闭。

## 8. 数据库、配置与发布影响

[数据库设计](DB-REQ-2026-024-commerce-points.md)冻结14张表及[设计DDL](sql/REQ-2026-024-commerce-points-schema.sql)，03再同步deploy/sql/01_schema.sql和新迁移。A批次不分配迁移号。Resource的purpose/版本扩展由09单独迁移；System授权内部RPC由11实现。

Commerce 配置经营租户、MySQL、RPC 监听、System 上游和库存密钥。Gateway 配置同一经营租户及 Commerce 上游。Redis 与 MQ 可选，MQ 关闭时不写 Outbox。密钥从安全环境注入，库存就绪检查要求有效密钥。Health 和 Lifecycle 由现有底座提供。

## 9. 安全、测试与可观测性

测试入口与AC覆盖见[测试文档](../test/TEST-REQ-2026-024-commerce-points.md)。03验证真实MySQL结构与双初始化路径，05–07覆盖实际写路径、最后库存/积分竞争、重复请求、CAS及故障注入；09验证通用资源入口不能绕过；11验证直接RPC伪造、HTTP与OpenAPI。前端票做类型检查及受影响构建，19手工业务验收。A只检查契约/文档一致性，不填写业务测试通过。

审计必须对白名单元数据采集：tenant、真实actor、request_id、对象ID、操作、结果、耗时。inventory/preview、inventory/import的contents及me/deliveries、me/downloads响应在中间件采集前排除；单靠通用密码脱敏不足。gRPC错误不能拼接解密原文。下载签名的查询串不能进入网关访问日志；metrics仅用固定操作/结果标签，不使用用户、订单或request_id做标签。账本持久化独立于MQ审计。

## 10. 发布与回滚

先在隔离环境验证迁移和证书/持久密钥，再发布System/Resource前置能力、Commerce、Gateway及Saber，最后启用经营租户入口。缺少09安全能力不开放FILE；缺11授权不开放后台或买家绕行入口。种子只登记菜单、按钮及字典，不给现有用户发积分。

异常时关闭Commerce入口、摘流并排空请求后回滚代码/配置，保留所有账户、账本、订单、密钥、卡密和权益。禁止DROP表/清零资产作为回滚。真实恢复演练、备份、失败迁移续跑和验收交接由03/18出独立证据。

## 11. 风险、评审与变更

| 项目 | 当前事实/后续责任 |
| --- | --- |
| RPC身份 | 已实现mTLS受信身份、唯一身份Metadata、System实时权限/范围及直接RPC拒绝；18仍须部署证书 |
| Resource保护 | 已实现用途/版本/专用授权及通用旁路拒绝；仅持久本地私有托管开放，远端桶仍拒绝 |
| 插件缺口 | 当前无BaseEntity/TenantEntity完整写模型、自动软删除或创建字段保护，03在服务内显式保证 |
| MySQL | B/C/D已在独立临时MySQL验证迁移、约束、并发与真实桥接；18仍负责实际部署集成，SQLite不能代替 |
| 评审 | Codex完成文档一致性检查；产品/技术/测试人工评审待指定，不伪造已通过 |

| 日期 | 版本 | 变更 | 编制人 |
| --- | --- | --- | --- |
| 2026-11-17 | 0.1 | 冻结Commerce契约、权限、错误、状态、锁序、Resource/System增量需求及发布边界 | Codex |
| 2026-11-18 | 0.2 | 同步A–D实现；35条HTTP、只读快照授权、严格JSON、确认号回放与安全审计；页面与部署未验收 | Codex |
| 2026-11-18 | 0.3 | E首轮统一动态菜单和本人精确授权，接入个人商城与运营订单；正式验收未执行 | Codex |
| 2026-11-25 | 0.4 | 接入 System 用户目录、零积分账户同步及积分页面行操作。复用现有账表 | Codex |
