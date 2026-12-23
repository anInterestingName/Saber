// Node 隔离测试 MSG-FE-05：通知模板 API 严格载荷契约、沙箱预览竞态与防 XSS、48706 冲突保草稿与恢复默认确认。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';
import ts from 'typescript';
import * as vue from 'vue';
import { parse } from '@vue/compiler-sfc';

const flush = () => new Promise(resolve => setImmediate(resolve));

const transpile = source =>
  ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;

const evaluateTs = (file, deps, globals = {}) => {
  const exports = {};
  vm.runInNewContext(transpile(fs.readFileSync(file, 'utf8')), {
    exports,
    require: name => {
      assert.ok(name in deps, `Unexpected dependency ${name}`);
      return deps[name];
    },
    Error,
    Number,
    String,
    Array,
    Object,
    Record: Object,
    Promise,
    AbortController,
    setTimeout,
    clearTimeout,
    ...globals,
  });
  return exports;
};

const sampleTemplate = (overrides = {}) => ({
  id: '1001',
  event_code: 'commerce.refund.result',
  event_name: '退款审核结果',
  channel: 'EMAIL',
  locale: 'zh-CN',
  title_tpl: '退款结果：{{result}}',
  body_tpl: '<p>金额 {{amount_yuan}}</p>',
  action_url_tpl: '/commerce/orders?id={{recharge_id}}',
  format: 'HTML',
  is_customized: true,
  mandatory: true,
  lock_version: 3,
  update_time: '2026-12-23T03:00:00Z',
  variables: [
    { name: 'result', label: '结果', required: true, example: '已通过' },
    { name: 'amount_yuan', label: '金额', required: true, example: '88.00' },
    { name: 'recharge_id', label: '充值单号', required: false, example: '90001' },
  ],
  ...overrides,
});

test('MSG-FE-05: src/api/notif/template.ts 对齐 notification.proto 路由与 strict JSON 字段', async () => {
  const calls = [];
  const api = evaluateTs('src/api/notif/template.ts', {
    '@/axios': {
      default: async config => {
        calls.push(config);
        if (config.url === '/blade-notif/template/list') {
          return {
            data: {
              data: {
                records: [sampleTemplate({ channel: 'NOTICE', lock_version: '3', variables: undefined })],
              },
            },
          };
        }
        if (config.url === '/blade-notif/template/preview') {
          return {
            data: {
              data: {
                title: 't',
                body: 'b',
                action_url: '',
                format: 'HTML',
                missing_required_variables: [],
                unknown_variables: [],
              },
            },
          };
        }
        return { data: { data: sampleTemplate() } };
      },
      __esModule: true,
    },
  });

  const list = await api.listNotifTemplates({
    event_code: ' commerce.refund.result ',
    channel: 'NOTICE',
    locale: 'zh-CN',
  });
  assert.equal(list.length, 1);
  assert.equal(list[0].channel, 'NOTICE');
  assert.equal(list[0].lock_version, 3, 'protojson 字符串 lock_version 应归一化为 number');
  assert.deepEqual(JSON.parse(JSON.stringify(list[0].variables)), []);
  assert.equal(calls[0].url, '/blade-notif/template/list');
  assert.equal(calls[0].method, 'get');
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0].params)), {
    event_code: 'commerce.refund.result',
    channel: 'NOTICE',
    locale: 'zh-CN',
  });

  const saved = await api.saveNotifTemplate({
    event_code: 'commerce.refund.result',
    channel: 'EMAIL',
    locale: 'zh-CN',
    title_tpl: '标题',
    body_tpl: '正文',
    action_url_tpl: '',
    format: 'TEXT',
    lock_version: 3,
    extra_ignored: 'must-not-be-sent',
  });
  assert.equal(saved.lock_version, 3);
  assert.equal(calls[1].url, '/blade-notif/template/save');
  assert.deepEqual(Object.keys(calls[1].data).sort(), [
    'action_url_tpl',
    'body_tpl',
    'channel',
    'event_code',
    'format',
    'locale',
    'lock_version',
    'title_tpl',
  ]);

  await api.previewNotifTemplate(
    {
      event_code: 'commerce.refund.result',
      channel: 'EMAIL',
      locale: 'zh-CN',
      title_tpl: '标题',
      body_tpl: '正文',
      action_url_tpl: '',
      format: 'HTML',
      variables: { result: '已通过' },
    },
    { silentError: true }
  );
  assert.equal(calls[2].url, '/blade-notif/template/preview');
  assert.equal(calls[2].meta.silentError, true);

  await api.resetNotifTemplate({
    event_code: 'commerce.refund.result',
    channel: 'EMAIL',
    locale: 'zh-CN',
    lock_version: 3,
    extra_ignored: 'nope',
  });
  assert.equal(calls[3].url, '/blade-notif/template/reset');
  assert.deepEqual(Object.keys(calls[3].data).sort(), [
    'channel',
    'event_code',
    'locale',
    'lock_version',
  ]);
  assert.equal(api.NOTIF_TEMPLATE_CONFLICT_CODE, 48706);
});

test('MSG-FE-05: 模板中心页面与抽屉符合安全与组件规范（无 v-html、iframe sandbox=""、confirmAction、已登记 pageLayouts）', () => {
  const pageSrc = fs.readFileSync('src/views/notif/template.vue', 'utf8');
  const drawerSrc = fs.readFileSync(
    'src/views/notif/components/template-editor-drawer.vue',
    'utf8'
  );
  const configSrc = fs.readFileSync('scripts/style-audit.config.mjs', 'utf8');

  assert.equal(configSrc.includes("'src/views/notif/template.vue': 'workspace'"), true);
  assert.equal(pageSrc.includes('<page-container'), true);
  assert.equal(pageSrc.includes('layout="workspace"'), true);
  assert.equal(pageSrc.includes('value="NOTICE"'), true, '渠道筛选需包含 NOTICE');
  assert.equal(pageSrc.includes('notif:template:view'), true);
  assert.equal(pageSrc.includes('notif:template:edit'), true);
  // P0-1 精确权限：禁止 isAdmin 兜底放行
  assert.equal(pageSrc.includes('hasActionPermission'), false);
  assert.equal(pageSrc.includes('isAdmin'), false);
  assert.equal(pageSrc.includes("permission.value?.['notif:template:view'] === true"), true);
  assert.equal(pageSrc.includes("permission.value?.['notif:template:edit'] === true"), true);
  // P2 event_code 精确下拉与 action_url_tpl 长度对齐数据库 varchar(256)
  assert.equal(pageSrc.includes('commerce.refund.pending'), true);
  assert.equal(pageSrc.includes('security.account.alert'), true);
  assert.equal(pageSrc.includes('desk.notice.published'), true);
  assert.equal(drawerSrc.includes('maxlength="256"'), true);
  assert.equal(drawerSrc.includes('maxlength="500"'), false);
  assert.equal(pageSrc.includes('ElMessageBox'), false);
  assert.equal(drawerSrc.includes('v-html'), false, '严禁使用 v-html 渲染模板预览');
  assert.equal(drawerSrc.includes('sandbox=""'), true, 'HTML 预览必须使用 sandbox="" 隔离 iframe');
  assert.equal(drawerSrc.includes('ElMessageBox'), false, '恢复默认必须复用 confirmAction');
  assert.equal(drawerSrc.includes('confirmAction'), true);
  assert.equal(drawerSrc.includes('#footer-extra'), true);
});

test('MSG-FE-05: 模板编辑抽屉支持变量插入、沙箱竞态守卫、48706 冲突保草稿重载及恢复默认确认', async () => {
  class FakeBladeBusinessError extends Error {
    constructor(code, message) {
      super(message);
      this.code = code;
    }
  }
  const previewResolvers = [];
  const abortedPreviews = [];
  const confirmCalls = [];
  const errorMessages = [];
  const successMessages = [];
  const savedEvents = [];
  let saveBehavior = 'conflict';
  let confirmResult = false;
  let resetCalls = 0;

  const descriptor = parse(
    fs.readFileSync('src/views/notif/components/template-editor-drawer.vue', 'utf8')
  ).descriptor;
  const code = transpile(descriptor.scriptSetup.content);
  const props = vue.reactive({
    modelValue: true,
    template: sampleTemplate(),
    canEdit: true,
  });

  const deps = {
    vue: { ...vue, onBeforeUnmount() {} },
    'vue-i18n': { useI18n: () => ({ t: k => k }) },
    dompurify: {
      default: {
        sanitize: html => String(html).replace(/<script[\s\S]*?<\/script>/gi, ''),
      },
      __esModule: true,
    },
    '@element-plus/icons-vue': { Refresh: {} },
    '@/axios': { BladeBusinessError: FakeBladeBusinessError },
    '@/components/detail-drawer/main.vue': { default: {} },
    '@/components/form-section/main.vue': { default: {} },
    '@/components/inline-hint/main.vue': { default: {} },
    '@/components/status-tag/main.vue': { default: {} },
    '@/composables/useFormDirty': {
      useFormDirty: () => ({ dirty: vue.computed(() => false), markClean() {}, reset() {} }),
    },
    '@/api/notif/template': {
      NOTIF_TEMPLATE_CONFLICT_CODE: 48706,
      previewNotifTemplate: (payload, options) =>
        new Promise(resolve => {
          const entry = { payload, resolve, aborted: false };
          options?.signal?.addEventListener('abort', () => {
            entry.aborted = true;
            abortedPreviews.push(entry);
          });
          previewResolvers.push(entry);
        }),
      saveNotifTemplate: async payload => {
        if (saveBehavior === 'conflict') {
          throw new FakeBladeBusinessError(48706, 'conflict');
        }
        return sampleTemplate({ ...payload, lock_version: payload.lock_version + 1 });
      },
      resetNotifTemplate: async () => {
        resetCalls += 1;
        return sampleTemplate({ is_customized: false, lock_version: 0, title_tpl: '默认标题' });
      },
      listNotifTemplates: async () => [sampleTemplate({ lock_version: 5, title_tpl: '服务端最新' })],
    },
    '@/utils/feedback': {
      confirmAction: async opts => {
        confirmCalls.push(opts);
        return confirmResult;
      },
      showErrorMessage: msg => errorMessages.push(msg),
      showSuccessMessage: msg => successMessages.push(msg),
    },
  };

  const scope = vue.effectScope();
  const state = scope.run(() =>
    vm.runInNewContext(
      `${code}\n({ form, activeField, insertVariable, runPreviewNow, previewResult, sanitizedPreviewHtml, conflictDetected, handleSave, handleReloadLatest, handleResetDefault, formRef })`,
      {
        exports: {},
        require: name => {
          assert.ok(name in deps, `Unexpected dependency ${name}`);
          return deps[name];
        },
        defineProps: () => props,
        defineEmits: () => (event, value) => {
          if (event === 'saved') {
            savedEvents.push(value);
            props.template = { ...value };
          }
        },
        AbortController,
        setTimeout,
        clearTimeout,
        Promise,
        Error,
      }
    )
  );
  state.formRef.value = { validate: async () => true, clearValidate() {} };

  // 0. 首次打开抽屉仅触发 1 次即时预览，且程序赋值 applyTemplate 不得 abort 首屏请求
  await flush();
  assert.equal(previewResolvers.length, 1, '首屏打开应仅触发 1 次即时预览');
  assert.equal(abortedPreviews.length, 0, 'applyTemplate 不得 abort 首屏预览请求');

  // 1. 变量插入到当前聚焦字段
  state.activeField.value = 'title_tpl';
  state.insertVariable('recharge_id');
  assert.equal(state.form.title_tpl.endsWith('{{recharge_id}}'), true);

  // 2. 沙箱预览竞态：后发请求先返回后，先发旧响应不得覆盖；HTML 预览剥离 script
  const pendingPreview = state.runPreviewNow();
  assert.equal(previewResolvers.length, 2);
  const first = previewResolvers[0];
  const latest = previewResolvers[1];
  latest.resolve({
    title: '新预览',
    body: '<p>safe</p><script>alert(1)</script>',
    action_url: '/ok',
    format: 'HTML',
    missing_required_variables: [],
    unknown_variables: [],
  });
  await flush();
  first.resolve({
    title: '旧预览',
    body: '<p>stale</p>',
    action_url: '/stale',
    format: 'HTML',
    missing_required_variables: [],
    unknown_variables: [],
  });
  await pendingPreview;
  await flush();
  assert.equal(state.previewResult.value.title, '新预览');
  assert.equal(state.sanitizedPreviewHtml.value.includes('<script'), false);
  assert.equal(state.sanitizedPreviewHtml.value.includes('color-scheme:light'), true);
  assert.equal(state.sanitizedPreviewHtml.value.includes('background:white'), true);

  // 3. 48706 并发冲突保留用户草稿，不弹重复错误提示；点击加载最新仅刷新 1 次预览
  const draftTitle = state.form.title_tpl;
  await state.handleSave();
  assert.equal(state.conflictDetected.value, true);
  assert.equal(state.form.title_tpl, draftTitle, '冲突后必须保留用户当前草稿');
  assert.equal(errorMessages.length, 0);

  const countBeforeReload = previewResolvers.length;
  await state.handleReloadLatest();
  await flush();
  assert.equal(state.conflictDetected.value, false);
  assert.equal(state.form.title_tpl, '服务端最新');
  assert.equal(
    previewResolvers.length - countBeforeReload,
    1,
    '加载最新并回写 props.template 后仅应触发 1 次预览'
  );

  // 4. 恢复默认需经 confirmAction 确认，且确认后仅触发 1 次预览
  await state.handleResetDefault();
  assert.equal(confirmCalls.length, 1);
  assert.equal(resetCalls, 0);

  const countBeforeReset = previewResolvers.length;
  confirmResult = true;
  await state.handleResetDefault();
  await flush();
  assert.equal(resetCalls, 1);
  assert.equal(state.form.title_tpl, '默认标题');
  assert.equal(
    previewResolvers.length - countBeforeReset,
    1,
    '恢复默认并回写 props.template 后仅应触发 1 次预览'
  );
  assert.equal(savedEvents.length >= 2, true);
  assert.equal(successMessages.length >= 2, true);

  scope.stop();
});
