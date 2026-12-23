import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { compileScript, parse } from '@vue/compiler-sfc';
import ts from 'typescript';
import * as vue from 'vue';

const read = filePath => readFileSync(filePath, 'utf8');

const loadLocaleObject = entryFile => {
  const cache = new Map();
  const loadSync = target => {
    const abs = path.resolve(target);
    if (cache.has(abs)) return cache.get(abs);
    const out = ts.transpileModule(read(abs), {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
        esModuleInterop: true,
      },
      fileName: abs,
    }).outputText;
    const mod = { exports: {} };
    cache.set(abs, mod.exports);
    runInNewContext(out, {
      exports: mod.exports,
      module: mod,
      require: spec => {
        const base = path.resolve(path.dirname(abs), spec);
        for (const candidate of [base, `${base}.ts`, path.join(base, 'index.ts')]) {
          if (existsSync(candidate) && statSync(candidate).isFile()) {
            return loadSync(candidate);
          }
        }
        throw new Error(`缺少语言包依赖 ${spec}`);
      },
    });
    cache.set(abs, mod.exports);
    return mod.exports;
  };
  const loaded = loadSync(entryFile);
  return loaded.default ?? loaded;
};

const zhLocale = loadLocaleObject('src/lang/locales/zh-cn/index.ts');
const t = (key, params = {}) => {
  const msg = key.split('.').reduce((acc, part) => acc?.[part], zhLocale);
  if (msg === undefined) return key;
  return String(msg).replace(/\{(\w+)\}/g, (_, k) =>
    Object.hasOwn(params, k) ? String(params[k]) : `{${k}}`
  );
};

const evaluate = (source, modules = {}, globals = {}) => {
  const code = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const exports = {};
  runInNewContext(code, {
    exports,
    require: name => {
      if (Object.hasOwn(modules, name)) return modules[name];
      if (name.endsWith('.vue')) return { default: {} };
      throw new Error(`缺少测试依赖 ${name}`);
    },
    URL,
    AbortController,
    ...globals,
  });
  return exports;
};

class BladeBusinessError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const flush = async (times = 6) => {
  for (let i = 0; i < times; i++) {
    await vue.nextTick();
    await Promise.resolve();
  }
};

test('webhook API：protojson 归一化、只写掩码省略与 URL/Headers 校验', async () => {
  const calls = [];
  const api = evaluate(read('src/api/notif/webhook.ts'), {
    '@/axios': {
      __esModule: true,
      default: async cfg => {
        calls.push(cfg);
        if (cfg.url === '/blade-notif/webhook/list') {
          return {
            data: {
              data: {
                records: [
                  {
                    id: '101',
                    name: '财务飞书群',
                    driver: 'FEISHU',
                    endpoint_host_masked: 'https://open.feishu.cn/***',
                    secret_configured: true,
                    custom_headers_configured: false,
                    event_codes: ['commerce.refund.pending'],
                    status: 1,
                    lock_version: '7',
                    last_test_ok: true,
                    last_test_summary: 'HTTP 200 OK',
                    update_time: '2026-12-23T10:00:00Z',
                  },
                ],
              },
            },
          };
        }
        if (cfg.url === '/blade-notif/webhook/save') {
          return {
            data: {
              data: {
                id: '101',
                ...cfg.data,
                endpoint_host_masked: 'https://open.feishu.cn/***',
                lock_version: '8',
              },
            },
          };
        }
        if (cfg.url === '/blade-notif/webhook/test') {
          return {
            data: {
              data: {
                ok: true,
                latency_ms: '142',
                summary: 'HTTP 200 OK',
                tested_at: '2026-12-23T10:05:00Z',
              },
            },
          };
        }
        return { data: { data: { id: cfg.data.id, deleted: true } } };
      },
    },
  });

  // URL 与自定义请求头校验
  assert.equal(api.isValidWebhookUrl('https://open.feishu.cn/open-apis/bot/v2/hook/abc'), true);
  assert.equal(api.isValidWebhookUrl('http://hooks.example.com/notify'), true);
  assert.equal(api.isValidWebhookUrl('javascript:alert(1)'), false);
  assert.equal(api.isValidWebhookUrl('https://bad.example/hook with space'), false);
  assert.equal(api.isValidCustomHeadersJson(''), true);
  assert.equal(api.isValidCustomHeadersJson('******'), true);
  assert.equal(api.isValidCustomHeadersJson('{"X-App":"blade"}'), true);
  assert.equal(api.isValidCustomHeadersJson('[1,2]'), false);
  assert.equal(api.isValidCustomHeadersJson('{"X-Num":123}'), false);
  assert.equal(api.isValidCustomHeadersJson('{invalid'), false);

  // 编辑态输入掩码或留空时，payload 严禁携带敏感字段覆盖服务端原密文
  const editPayload = api.buildWebhookSavePayload(
    {
      name: '  财务飞书群  ',
      driver: 'FEISHU',
      endpoint_url: '******',
      signing_secret: '',
      custom_headers: '******',
      event_codes: ['commerce.refund.pending', 'commerce.refund.pending'],
      status: 1,
    },
    '101',
    7
  );
  assert.equal(editPayload.id, '101');
  assert.equal(editPayload.name, '财务飞书群');
  assert.deepEqual(Array.from(editPayload.event_codes), ['commerce.refund.pending']);
  assert.equal(Object.hasOwn(editPayload, 'endpoint_url'), false);
  assert.equal(Object.hasOwn(editPayload, 'signing_secret'), false);
  assert.equal(Object.hasOwn(editPayload, 'custom_headers'), false);
  assert.equal(editPayload.lock_version, 7);

  // 新建态携带真实只写字段
  const createPayload = api.buildWebhookSavePayload(
    {
      name: '钉钉告警',
      driver: 'DINGTALK',
      endpoint_url: 'https://oapi.dingtalk.com/robot/send?access_token=tok',
      signing_secret: 'SEC123',
      custom_headers: '{"X-Env":"prod"}',
      event_codes: [],
      status: 2,
    },
    '',
    0
  );
  assert.equal(Object.hasOwn(createPayload, 'id'), false);
  assert.equal(createPayload.endpoint_url, 'https://oapi.dingtalk.com/robot/send?access_token=tok');
  assert.equal(createPayload.signing_secret, 'SEC123');
  assert.equal(createPayload.custom_headers, '{"X-Env":"prod"}');

  // 归一化列表与测试结果
  const list = await api.listWebhookChannels({ driver: 'FEISHU', status: 1 });
  assert.equal(list.length, 1);
  assert.equal(list[0].lock_version, 7);
  assert.equal(list[0].id, '101');
  assert.equal(calls[0].params.driver, 'FEISHU');

  const testRes = await api.testWebhookChannel('101');
  assert.equal(testRes.ok, true);
  assert.equal(testRes.latency_ms, 142);

  const saved = await api.saveWebhookChannel(editPayload);
  assert.equal(saved.lock_version, 8);
});

test('webhook.vue：结构规范、权限门控与危险删除 confirmAction', async () => {
  const sfc = read('src/views/notif/webhook.vue');
  assert.match(sfc, /<page-container[\s\S]*layout="workspace"/);
  assert.doesNotMatch(sfc, /<el-dialog\b|<el-drawer\b|<el-pagination\b|ElMessageBox\.confirm/);
  assert.match(sfc, /min-width=/);

  const apiModule = evaluate(read('src/api/notif/webhook.ts'), {
    '@/axios': {
      __esModule: true,
      default: async cfg => {
        if (cfg.url === '/blade-notif/webhook/list') {
          return {
            data: {
              data: {
                records: [
                  {
                    id: '201',
                    name: '企微群',
                    driver: 'WECOM',
                    endpoint_host_masked: 'https://qyapi.weixin.qq.com/***',
                    secret_configured: false,
                    custom_headers_configured: false,
                    event_codes: [],
                    status: 1,
                    lock_version: 2,
                  },
                ],
              },
            },
          };
        }
        return { data: { data: { id: '201', deleted: true } } };
      },
    },
  });

  const confirmCalls = [];
  const successMessages = [];
  const userStore = vue.reactive({
    permission: {
      'notif:webhook:view': true,
      'notif:webhook:edit': true,
      'notif:webhook:test': false,
    },
    isAdmin: false,
  });

  const { content } = compileScript(parse(sfc, { filename: 'webhook.vue' }).descriptor, {
    id: 'webhook-page-test',
  });
  const { default: component } = evaluate(content, {
    vue: { ...vue, onMounted: fn => fn(), onBeforeUnmount() {} },
    'vue-i18n': { useI18n: () => ({ t }) },
    pinia: { storeToRefs: store => vue.toRefs(store) },
    '@element-plus/icons-vue': new Proxy({}, { get: () => ({}) }),
    '@/axios': { BladeBusinessError },
    '@/store/user': { useUserStore: () => userStore },
    '@/api/notif/webhook': apiModule,
    '@/utils/session': { getAuthSession: () => ({ tenantId: '000000' }) },
    '@/utils/feedback': {
      confirmAction: async opts => {
        confirmCalls.push(opts);
        return true;
      },
      showErrorMessage() {},
      showSuccessMessage: msg => successMessages.push(msg),
    },
  });

  const state = component.setup({}, { emit() {}, expose() {} });
  await flush();

  assert.equal(state.canView.value, true);
  assert.equal(state.canEdit.value, true);
  assert.equal(state.canTest.value, false);
  assert.equal(state.records.value.length, 1);

  // P0-1 回归：即使 isAdmin === true，也严格按精确权限键放行，绝不隐式绕过
  userStore.isAdmin = true;
  userStore.permission = {};
  await flush();
  assert.equal(state.canView.value, false);
  assert.equal(state.canEdit.value, false);
  assert.equal(state.canTest.value, false);

  userStore.permission = {
    'notif:webhook:view': true,
    'notif:webhook:edit': true,
    'notif:webhook:test': false,
  };
  await flush();

  const actions = state.buildRowActions(state.records.value[0]);
  assert.deepEqual(
    Array.from(actions, a => a.key),
    ['edit', 'delete']
  );

  await state.handleDeleteRow(state.records.value[0]);
  assert.equal(confirmCalls.length, 1);
  assert.equal(confirmCalls[0].danger, true);
  assert.equal(successMessages.length, 1);
});

test('webhook-editor-drawer.vue：只写凭据擦除、48708 并发冲突保留草稿与 48709 SSRF 拦截提示', async () => {
  const sfc = read('src/views/notif/components/webhook-editor-drawer.vue');
  assert.match(sfc, /<detail-drawer[\s\S]*size="lg"/);
  assert.doesNotMatch(sfc, /localStorage|sessionStorage|console\.log/);

  const errorMessages = [];
  const emitted = [];
  let nextSaveError = null;
  let listCalls = 0;

  const baseApi = evaluate(read('src/api/notif/webhook.ts'), {
    '@/axios': {
      __esModule: true,
      default: async cfg => {
        if (cfg.url === '/blade-notif/webhook/save') {
          if (nextSaveError) throw nextSaveError;
          return {
            data: {
              data: {
                id: '301',
                name: cfg.data.name,
                driver: cfg.data.driver,
                endpoint_host_masked: 'https://open.feishu.cn/***',
                secret_configured: true,
                custom_headers_configured: false,
                event_codes: cfg.data.event_codes,
                status: cfg.data.status,
                lock_version: '4',
              },
            },
          };
        }
        listCalls += 1;
        return {
          data: {
            data: {
              records: [
                {
                  id: '301',
                  name: '服务器最新名称',
                  driver: 'FEISHU',
                  endpoint_host_masked: 'https://open.feishu.cn/***',
                  secret_configured: true,
                  custom_headers_configured: false,
                  event_codes: [],
                  status: 1,
                  lock_version: '5',
                },
              ],
            },
          },
        };
      },
    },
  });

  const props = vue.reactive({
    modelValue: true,
    channel: {
      id: '301',
      name: '初始名称',
      driver: 'FEISHU',
      endpoint_host_masked: 'https://open.feishu.cn/***',
      secret_configured: true,
      custom_headers_configured: false,
      event_codes: ['commerce.refund.pending'],
      status: 1,
      last_tested_at: '',
      last_test_summary: '',
      lock_version: 3,
      update_time: '',
    },
    canEdit: true,
  });

  const { content } = compileScript(parse(sfc, { filename: 'webhook-editor-drawer.vue' }).descriptor, {
    id: 'webhook-drawer-test',
  });
  const { default: component } = evaluate(content, {
    vue: { ...vue, onBeforeUnmount() {} },
    'vue-i18n': { useI18n: () => ({ t }) },
    '@/axios': { BladeBusinessError },
    '@/composables/useFormDirty': evaluate(read('src/composables/useFormDirty.ts'), { vue }),
    '@/api/notif/webhook': baseApi,
    '@/utils/feedback': {
      showErrorMessage: msg => errorMessages.push(msg),
      showSuccessMessage() {},
    },
  });

  const state = component.setup(props, {
    emit: (event, val) => emitted.push({ event, val }),
    expose() {},
  });
  await flush();

  state.formRef.value = { validate: async () => true, clearValidate() {} };

  // 编辑草稿含新秘钥时遇 48708 冲突 -> 设置 conflict 且保留草稿
  state.form.name = '本地修改后的草稿';
  state.form.signing_secret = 'TOP_SECRET_VALUE';
  nextSaveError = new BladeBusinessError(48708, 'conflict');
  await state.handleSave();
  assert.equal(state.conflict.value, true);
  assert.equal(state.form.name, '本地修改后的草稿');

  // 48709 SSRF 拦截提示绝不回显完整 URL
  state.form.endpoint_url = 'http://127.0.0.1:8080/internal-secret-hook';
  nextSaveError = new BladeBusinessError(48709, 'blocked');
  await state.handleSave();
  assert.equal(
    errorMessages.some(msg => msg.includes('127.0.0.1') || msg.includes('internal-secret-hook')),
    false
  );
  assert.equal(errorMessages.includes(t('notif.webhook.security.ssrfBlocked')), true);

  // 加载最新并擦除明文凭据
  await state.reloadLatest();
  assert.equal(listCalls, 1);
  assert.equal(state.conflict.value, false);
  assert.equal(state.form.name, '服务器最新名称');
  assert.equal(state.form.endpoint_url, '');
  assert.equal(state.form.signing_secret, '');
  assert.equal(state.form.custom_headers, '');

  // 关闭弹窗严格擦除敏感字段
  state.form.signing_secret = 'ANOTHER_SECRET';
  props.modelValue = false;
  await flush();
  assert.equal(state.form.signing_secret, '');
});

test('webhook-test-dialog.vue：复用 AppDialog + DetailSection + FieldValue、刷新保留结果与失败态诊断卡', async () => {
  const sfc = read('src/views/notif/components/webhook-test-dialog.vue');
  assert.match(sfc, /<app-dialog[\s\S]*size="md"/);
  assert.match(sfc, /<detail-section[\s\S]*<field-value/);

  const emitted = [];
  const errorMessages = [];
  let nextTestError = null;
  const apiModule = evaluate(read('src/api/notif/webhook.ts'), {
    '@/axios': {
      __esModule: true,
      default: async () => {
        if (nextTestError) throw nextTestError;
        return {
          data: {
            data: {
              ok: true,
              latency_ms: '87',
              summary: 'HTTP 200 OK',
              tested_at: '2026-12-23T12:00:00Z',
            },
          },
        };
      },
    },
  });

  const { content } = compileScript(parse(sfc, { filename: 'webhook-test-dialog.vue' }).descriptor, {
    id: 'webhook-test-dialog-test',
  });
  const { default: component } = evaluate(content, {
    vue,
    'vue-i18n': { useI18n: () => ({ t }) },
    '@/axios': { BladeBusinessError },
    '@/api/notif/webhook': apiModule,
    '@/utils/feedback': {
      showErrorMessage: msg => errorMessages.push(msg),
      showSuccessMessage() {},
    },
  });

  const dialogProps = vue.reactive({
    modelValue: true,
    initialChannelId: '501',
    channels: [
      {
        id: '501',
        name: '通用监控群',
        driver: 'GENERIC_WEBHOOK',
        endpoint_host_masked: 'https://hooks.example.com/***',
      },
      {
        id: '502',
        name: '备用监控群',
        driver: 'FEISHU',
        endpoint_host_masked: 'https://open.feishu.cn/***',
      },
    ],
  });

  const state = component.setup(dialogProps, {
    emit: (event, val) => emitted.push({ event, val }),
    expose() {},
  });
  await flush();

  assert.equal(state.selectedChannelId.value, '501');
  await state.runTest();
  assert.equal(state.result.value.ok, true);
  assert.equal(state.result.value.latency_ms, 87);
  assert.equal(emitted.some(item => item.event === 'tested'), true);

  // 回归：父页 @tested="loadChannels" 替换 channels 数组引用时，不得清空已展示的诊断结果
  dialogProps.channels = dialogProps.channels.map(item =>
    item.id === '501' ? { ...item, last_test_ok: true, last_test_summary: 'HTTP 200 OK' } : { ...item }
  );
  await flush();
  assert.ok(state.result.value, 'channels 刷新后应保留诊断结果');
  assert.equal(state.result.value.ok, true);
  assert.equal(state.result.value.summary, 'HTTP 200 OK');

  // 切换选中通道时才清空旧诊断结果
  state.selectedChannelId.value = '502';
  await flush();
  assert.equal(state.result.value, null);

  // P1-6 回归：测试失败（48711）时仍写入脱敏失败诊断卡并触发 @tested 刷新父列表
  emitted.length = 0;
  errorMessages.length = 0;
  nextTestError = new BladeBusinessError(48711, '上游返回 HTTP 502');
  await state.runTest();
  assert.ok(state.result.value, '48711 失败时仍应展示失败态诊断卡');
  assert.equal(state.result.value.ok, false);
  assert.equal(state.result.value.summary, '上游返回 HTTP 502');
  assert.equal(typeof state.result.value.latency_ms, 'number');
  assert.ok(state.result.value.tested_at);
  assert.equal(emitted.some(item => item.event === 'tested' && item.val.ok === false), true);
  assert.equal(errorMessages.at(-1), '上游返回 HTTP 502');

  // P1-6 回归：48709 SSRF 拦截同样展示脱敏失败诊断卡且触发 @tested
  emitted.length = 0;
  nextTestError = new BladeBusinessError(48709, 'http://127.0.0.1/secret-hook blocked');
  await state.runTest();
  assert.equal(state.result.value.ok, false);
  assert.equal(state.result.value.summary, t('notif.webhook.security.ssrfBlocked'));
  assert.equal(state.result.value.summary.includes('127.0.0.1'), false);
  assert.equal(emitted.some(item => item.event === 'tested' && item.val.ok === false), true);

  // 重新测试成功后关闭再打开清空旧诊断结果
  nextTestError = null;
  await state.runTest();
  assert.ok(state.result.value?.ok);
  dialogProps.modelValue = false;
  await flush();
  assert.equal(state.result.value, null);
});
