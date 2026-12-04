# 登录注册体验优化详细设计

## 1. 文档信息

DESIGN-REQ-2026-023，0.1，开发中，2026-11-17，Codex。
关联[需求](../requirements/REQ-2026-023-registration-experience.md)、[数据库](DB-REQ-2026-023-registration-experience.md)、[测试](../test/TEST-REQ-2026-023-registration-experience.md)。

## 2. 设计摘要与范围

分离密码与验证上下文生命周期；新增注册邮箱验证及字段可用性查询。复用MailSender/Dispatcher、HMAC、图形码、租户、统一响应和泛型网关桥接，无新增依赖，不改变会话期限及OIDC策略。

## 3. 总体设计

Saber注册表单→Gateway泛型桥接→Auth RegisterLogic→共享数据库/邮件队列。System统一检查资料唯一性，数据库最终约束未删除身份。查询状态idle/checking/available/occupied/failed。

## 4. 核心流程设计

普通登录失败保留password。邮箱resetContext接收清密码标志，返回修改和修正账号/邮箱只使旧验证码与事务失效，跨租户/挑战/用途、停用或卸载仍清理密码。查重以租户+字段+规范值为键，合并pending请求；版本号拒绝旧响应，失败保持未知。

发码校验开放租户、邮件配置、尝试频控、单次图形码及字段可用性。生成32字节随机事务和6位随机码；key=HMAC(租户,register,规范账号,邮箱)，nonce=HMAC(事务)，digest=HMAC(key,nonce,code)。重发覆盖旧槽位，异步失败回调带nonce删除，避免删除后续重发记录。

注册事务FOR UPDATE锁定证明，校验摘要、期限、次数，错误码增次后返回拒绝；正确码条件消费，再创建账号及EmailBinding。任何后续写入失败回滚证明消费和账号，不签发Token。

## 5. 后端设计

新增POST /blade-auth/register/check（tenant_id,field,value），POST /blade-auth/register/email/send（tenant_id,account,email,captcha_key,captcha_code）。Register新增email、email_code/emailCode和transaction。HTTP入口覆盖client_ip，不信任浏览器自报；RPC禁用自动重试。

System新增/编辑、个人资料及导入委托统一检查规范化账号和资料邮箱；迁移后的唯一冲突转换成业务错误。登录邮箱改绑维持原身份约束和修订机制。OpenAPI访问策略及实际路由同步。

## 6. 前端设计

沿用注册Options API，新增useRegistrationAvailability和邮箱/邮件码输入。失焦先本地校验，再查重；发送只校验账号/邮箱/图形码，提交等待完整表单和查重。identityVersion/alive阻止旧响应覆盖。开始校验前上锁，失败保留两次密码，修改标识废弃邮件证明。三语帮助说明明确保持登录与密码保存独立。

注册表单通过Element Plus的inline-message公开属性让错误提示参与正常排版；每条错误独占一行，可换行并自动撑高字段。字段间距使用16px主题Token。账号/邮箱查重中提示各自位于对应字段下方，注册邮件受理提示沿用相同布局，避免提示被后续控件遮挡。

## 7. 数据与接口影响

详见数据库设计和OpenAPI。Protobuf用仓库固定工具版本生成；新注册需邮件能力，历史账号补绑入口保留。

## 8. 测试、发布与回退

Go执行gofmt/vet/test、生成物同步和OpenAPI覆盖；Saber执行隔离脚本、type-check、production构建。真实邮件、浏览器、视口和MySQL迁移为手工待验收。发布及回退顺序见数据库设计，不回退到未验证注册旁路。

## 9. 评审与变更

2026-11-17，0.1，首轮实现；验证事实见测试文档和后端发布说明。未创建Git提交或部署到业务环境。
