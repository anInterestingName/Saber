// 使用真实请求拦截器和表单脚本验证首次绑定引导，传输与组件依赖均在内存中隔离。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';
import ts from 'typescript';
import { AxiosHeaders } from 'axios';
import * as vue from 'vue';
import { parse } from '@vue/compiler-sfc';
import { createPinia, defineStore } from 'pinia';

const evaluate = (source, imports, globals, expression) => {
  const output = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  return vm.runInNewContext(`${output}\n${expression}`, {
    exports: {},
    require: name => {
      assert.ok(name in imports, `Unexpected dependency ${name}`);
      return imports[name];
    },
    Error,
    Date,
    Map,
    JSON,
    setInterval,
    clearInterval,
    ...globals,
  });
};

const source = parse(fs.readFileSync('src/components/email-code-form/main.vue', 'utf8')).descriptor
  .scriptSetup.content;
const preferenceSource = fs.readFileSync('src/utils/rememberLogin.ts', 'utf8');
const preferenceComposable = fs.readFileSync(
  'src/composables/useRememberLoginPreference.ts',
  'utf8'
);
const memoryStorage = () => {
  const values = new Map();
  return {
    get length() {
      return values.size;
    },
    key: index => [...values.keys()][index] ?? null,
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  };
};
const loadPreferences = localStorage =>
  evaluate(
    preferenceSource,
    { '@/config/website': { default: { key: 'saber-test' } } },
    { localStorage },
    'exports'
  );
class BusinessError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const makeForm = (response, options = {}, overrides = {}, localStorage = memoryStorage()) => {
  const scope = vue.effectScope();
  const events = [];
  const dispose = [];
  const requests = [];
  const preferences = loadPreferences(localStorage);
  const props = vue.reactive({
    purpose: 'login',
    active: true,
    strict: true,
    prefill: { tenantId: '100001', account: 'alice' },
    ...options,
  });
  const dependencies = {
    vue: { ...vue, onMounted() {}, onBeforeUnmount: callback => dispose.push(callback) },
    'element-plus': {
      ElMessage: { info() {}, error() {}, warning() {}, success() {} },
      ElMessageBox: {},
    },
    axios: { isAxiosError: () => false },
    'vue-i18n': { useI18n: () => ({ t: key => key }) },
    'vue-router': { useRouter: () => ({ replace: async () => {} }) },
    '@/config/website': {
      default: { tenantMode: true, defaultTenantId: '000000', firstPage: { path: '/' } },
    },
    '@element-plus/icons-vue': {
      ArrowLeft: {},
      ArrowRight: {},
      CircleCheck: {},
      Key: {},
      Lock: {},
      Message: {},
      OfficeBuilding: {},
    },
    '@/api/user': {
      getCaptcha: async () => ({ data: { data: { captcha_key: 'next-image', image: 'image' } } }),
    },
    '@/api/email': {
      sendEmailCode: async (...args) => {
        requests.push(args);
        const result = typeof response === 'function' ? await response(...args) : response;
        if (result instanceof Error) throw result;
        return { data: { data: result } };
      },
    },
    '@/config/oidc': { oidcEnabled: false },
    '@/api/oidc': {},
    '@/utils/oidc': {},
    '@/axios': { BladeBusinessError: BusinessError },
    '@/utils/session': { StaleSessionError: class extends Error {} },
    '@/utils/rememberLogin': preferences,
    '@/composables/useRememberLoginPreference': evaluate(
      preferenceComposable,
      {
        vue: { ...vue, onMounted() {}, onBeforeUnmount() {} },
        '@/utils/rememberLogin': preferences,
      },
      {},
      'exports'
    ),
    '@/utils/feedback': {
      confirmAction: async () => true,
    },
    '@/store/user': {
      useUserStore: () => ({ tenantId: '100001', sessionGeneration: 'test-session' }),
    },
    '@/store/tags': { useTagsStore: () => ({ homeTag: { path: '/' } }) },
    ...overrides,
  };
  const state = scope.run(() =>
    evaluate(
      source,
      dependencies,
      {
        defineProps: () => props,
        withDefaults: value => value,
        defineExpose() {},
        defineEmits:
          () =>
          (event, ...args) =>
            events.push({ event, args }),
      },
      '({ form, formRef, captchaFormRef, captchaVisible, openCaptcha, returnToCredentials, send, verify, accepted, cooldown, busy, deadlines, contextKey, credentialError, rememberLogin, bindAccountChoice })'
    )
  );
  state.formRef.value = { clearValidate() {}, validate: async () => true };
  state.captchaFormRef.value = { clearValidate() {}, validate: async () => true };
  Object.assign(state.form.value, {
    password: 'synthetic-password',
    captchaKey: 'image-key',
    captchaCode: '1234',
  });
  return {
    ...state,
    events,
    requests,
    stop: () => {
      dispose.forEach(callback => callback());
      scope.stop();
    },
  };
};

test('先勾选保持登录再输入账号，选中状态贯穿邮箱验证并提交', async () => {
  let submitted;
  const state = makeForm(
    { accepted: true, transaction: 't'.repeat(64), nextAction: 'verify' },
    {},
    {
      '@/store/user': {
        useUserStore: () => ({
          tenantId: '100001',
          sessionGeneration: 'test-session',
          LoginByEmail: async payload => {
            submitted = payload;
          },
        }),
      },
    }
  );
  try {
    state.form.value.account = '';
    state.rememberLogin.value = true;
    state.form.value.account = 'different-account';
    await vue.nextTick();
    assert.equal(state.rememberLogin.value, true, '首次输入账号时保留提前勾选的选择');
    state.form.value.password = 'synthetic-password';
    state.form.value.captchaKey = 'image-key';
    state.form.value.captchaCode = '1234';
    await state.send();
    assert.equal(state.accepted.value, true);
    assert.equal(state.rememberLogin.value, true);
    state.form.value.code = '123456';
    await state.verify();
    assert.equal(submitted?.rememberLogin, true, '完整认证提交必须携带用户的保持选择');
  } finally {
    state.stop();
  }
});

test('重进登录页回显原账号的选择，切换账号或租户不会继承', () => {
  const storage = memoryStorage();
  const initial = makeForm({}, {}, {}, storage);
  try {
    initial.rememberLogin.value = true;
  } finally {
    initial.stop();
  }
  const reopened = makeForm({}, {}, {}, storage);
  try {
    assert.equal(reopened.rememberLogin.value, true);
    reopened.form.value.account = 'other-user';
    assert.equal(reopened.rememberLogin.value, false);
    reopened.form.value.account = 'alice';
    reopened.form.value.tenantId = '100002';
    assert.equal(reopened.rememberLogin.value, false);
    reopened.form.value.tenantId = '100001';
    assert.equal(reopened.rememberLogin.value, true);
    reopened.rememberLogin.value = false;
  } finally {
    reopened.stop();
  }
  const last = makeForm({}, {}, {}, storage);
  try {
    assert.equal(last.rememberLogin.value, false);
  } finally {
    last.stop();
  }
});

test('刷新恢复最近勾选保持登录的账号，取消后不再回填', () => {
  const storage = memoryStorage();
  const withoutPrefill = { prefill: { tenantId: '100001' } };
  const initial = makeForm({}, withoutPrefill, {}, storage);
  try {
    initial.form.value.account = 'alice';
    initial.rememberLogin.value = true;
  } finally {
    initial.stop();
  }
  const reopened = makeForm({}, withoutPrefill, {}, storage);
  try {
    assert.equal(reopened.rememberLogin.value, true);
    assert.equal(reopened.form.value.account, 'alice');
    reopened.form.value.account = 'bob';
    assert.equal(reopened.rememberLogin.value, false);
    reopened.form.value.account = 'alice';
    reopened.form.value.tenantId = '100002';
    assert.equal(reopened.rememberLogin.value, false);
    reopened.form.value.tenantId = '100001';
    reopened.rememberLogin.value = false;
  } finally {
    reopened.stop();
  }
  const last = makeForm({}, withoutPrefill, {}, storage);
  try {
    assert.equal(last.rememberLogin.value, false);
    assert.equal(last.form.value.account, '');
  } finally {
    last.stop();
  }
});

test('账号未填时勾选，刷新照样回显并绑定至随后提交的账号', () => {
  const storage = memoryStorage();
  const withoutPrefill = { prefill: { tenantId: '100001' } };
  const initial = makeForm({}, withoutPrefill, {}, storage);
  try {
    initial.rememberLogin.value = true;
  } finally {
    initial.stop();
  }
  const reopened = makeForm({}, withoutPrefill, {}, storage);
  try {
    assert.equal(reopened.form.value.account, '');
    assert.equal(reopened.rememberLogin.value, true);
    reopened.form.value.account = 'alice';
    assert.equal(reopened.rememberLogin.value, true);
    reopened.bindAccountChoice();
    reopened.form.value.account = 'bob';
    assert.equal(reopened.rememberLogin.value, false);
  } finally {
    reopened.stop();
  }
});

test('旧版已有单个保持登录账号时可直接回显，多个账号时等待用户输入', () => {
  const storage = memoryStorage();
  const preferences = loadPreferences(storage);
  storage.setItem('saber-test-remember-login:["100001","alice"]', '1');
  storage.setItem('saber-test-remember-login:["100002","bob"]', '1');
  assert.equal(preferences.getRememberedLoginAccount('100001'), 'alice');
  storage.setItem('saber-test-remember-login:["100001","eve"]', '1');
  assert.equal(preferences.getRememberedLoginAccount('100001'), '');
});

test('取消保持登录清除规范账号及其已验证别名的偏好', () => {
  const preferences = loadPreferences(memoryStorage());
  const alias = 'alice@example.test';
  preferences.writeRememberLoginPreference('100001', 'alice', true);
  preferences.writeRememberLoginPreference('100001', alias, true);
  preferences.writeRememberLoginPreference('100002', alias, true);
  preferences.linkRememberLoginAccount('100001', alias, 'alice');
  preferences.clearRememberLoginPreference('100001', 'alice');
  assert.equal(preferences.readRememberLoginPreference('100001', 'alice'), false);
  assert.equal(preferences.readRememberLoginPreference('100001', alias), false);
  assert.equal(preferences.readRememberLoginPreference('100002', alias), true);
});

test('已移除的记住密码偏好不会触发账号回填或保持登录', () => {
  const storage = memoryStorage();
  storage.setItem('saber-test-remember-password:["100001","alice"]', '1');
  storage.setItem('saber-test-remembered-account:100001', 'alice');
  const preferences = loadPreferences(storage);
  assert.equal(preferences.getRememberedLoginAccount('100001'), '');
  assert.equal(preferences.readRememberLoginPreference('100001', 'alice'), false);
});

test('邮箱验证码首次输错后，保留当前密码和事务并允许正确码完成登录', async () => {
  let session = null;
  let onSession = () => {};
  const requests = [];
  const useUserStore = evaluate(
    fs.readFileSync('src/store/user.ts', 'utf8'),
    {
      pinia: { defineStore },
      '@/api/user': {
        getUserInfo: async () => ({
          data: {
            data: { user: { id: '1', tenant_id: '100001', status: 1 }, roles: [], permissions: [] },
          },
        }),
      },
      '@/api/session': {
        getBrowserSessionConfig: async () => ({ data: { data: { enabled: false } } }),
      },
      '@/utils/browserSession': {
        finishPendingLogout: async () => {},
        withBrowserSessionLock: async operation => operation(),
      },
      '@/api/email': {
        verifyEmailCode: async (...args) => {
          requests.push(args);
          if (args[3] !== '123456') throw new BusinessError(400, '验证码错误或已失效');
          return { data: { data: { accepted: true, token: { access_token: 'fixture-token' } } } };
        },
      },
      '@/api/system/menu': {},
      '@/api/resource/file': {},
      '@/router/menu': {},
      '@/router/dynamic-router': { clearDynamicRoutes() {} },
      '@/config/website': { default: {} },
      '@/lang': { t: key => key },
      '@/utils/store': { removeStore() {}, setStore() {} },
      '@/utils/session': {
        sessionGeneration: () => 'retry-session',
        clearLogoutIntent() {},
        getAuthSession: () => session,
        subscribeAuthSession: callback => {
          onSession = callback;
        },
        isSessionCurrent: generation => session?.generation === generation,
        createAuthSession: (token, tenantId) => ({
          generation: 'retry-session',
          tenantId,
          accessToken: token.access_token,
          expiresAt: Date.now() + 60000,
        }),
        saveAuthSession: value => {
          session = value;
          onSession(session, false);
        },
        clearAuthSession: () => {
          session = null;
          onSession(null, false);
        },
        StaleSessionError: class extends Error {},
      },
      '@/axios': { setSessionRefreshHandler() {} },
      '@/utils/oidc': { clearOidcLogin() {} },
      '@/utils/oidcStorage': { clearOidcLogin() {} },
      './common': { useCommonStore: () => ({ clearLock() {} }) },
      './tags': { useTagsStore: () => ({ resetTags() {} }) },
    },
    { navigator: {}, setTimeout: () => 0, clearTimeout() {} },
    'exports.useUserStore'
  );
  const user = useUserStore(createPinia());
  const transaction = 't'.repeat(64);
  const state = makeForm(
    { accepted: true, transaction, nextAction: 'verify' },
    {},
    { '@/store/user': { useUserStore: () => user } }
  );
  try {
    await state.send();
    state.form.value.code = '000000';
    await state.verify();
    assert.equal(requests.length, 1);
    assert.equal(state.accepted.value, true);
    assert.equal(state.form.value.password, 'synthetic-password');
    assert.equal(state.form.value.transaction, transaction);
    assert.equal(state.form.value.code, '');
    assert.equal(state.busy.value, false);
    assert.equal(session, null);
    state.form.value.code = '123456';
    await state.verify();
    assert.equal(requests.length, 2, '正确码必须能够再次提交');
    assert.equal(requests[1][4].password, 'synthetic-password');
    assert.equal(requests[1][4].transaction, transaction);
    assert.equal(session?.accessToken, 'fixture-token');
    assert.equal(user.userInfo?.userId, '1');
    assert.equal(state.form.value.password, '');
  } finally {
    state.stop();
    user.$dispose();
  }
});

test('未绑定用户进入首次绑定引导，不进入邮件等待和倒计时', async () => {
  const state = makeForm({ accepted: true, nextAction: 'enroll' });
  try {
    await state.send();
    const enrollment = state.events.find(event => event.event === 'enrollment-required');
    assert.deepEqual(enrollment?.args, ['alice', '100001']);
    assert.equal(state.accepted.value, false);
    assert.equal(state.cooldown.value, 0);
    assert.equal(state.form.value.transaction, '');
    assert.equal(state.busy.value, false);
  } finally {
    state.stop();
  }
});

test('已绑定用户保留原有验证码等待流程', async () => {
  const state = makeForm({
    accepted: true,
    transaction: 't'.repeat(64),
    nextAction: 'verify',
    retryAfterSeconds: 60,
  });
  try {
    await state.send();
    assert.equal(
      state.events.some(event => event.event === 'enrollment-required'),
      false
    );
    assert.equal(state.accepted.value, true);
    assert.ok(state.cooldown.value > 0);
    assert.equal(state.form.value.transaction, 't'.repeat(64));
  } finally {
    state.stop();
  }
});

test('密码错误保留输入并停留第一步，不启动发信冷却', async () => {
  const state = makeForm(new BusinessError(40005, '账号或密码错误，请重新输入'));
  try {
    state.captchaVisible.value = true;
    await state.send();
    assert.equal(state.accepted.value, false);
    assert.equal(state.cooldown.value, 0);
    assert.equal(state.form.value.password, 'synthetic-password');
    assert.equal(state.captchaVisible.value, false);
    assert.ok(state.credentialError?.value);
  } finally {
    state.stop();
  }
});

test('返回修改可在冷却内继续原事务，且不把继续操作当作重发', async () => {
  let call = 0;
  const proof = 't'.repeat(64);
  const state = makeForm(() => ({
    accepted: true,
    transaction: proof,
    nextAction: 'verify',
    retryAfterSeconds: call++ === 0 ? 60 : 19,
    reused: call > 1,
  }));
  try {
    await state.send();
    state.returnToCredentials();
    assert.equal(state.form.value.transaction, proof);
    assert.equal(state.form.value.password, 'synthetic-password');
    state.form.value.password = 'corrected-fixture';
    await state.openCaptcha();
    await vue.nextTick();
    assert.equal(state.captchaVisible.value, true);
    await state.send();
    assert.equal(state.requests[1][2].transaction, proof);
    assert.equal(state.accepted.value, true);
    assert.ok(state.cooldown.value <= 19 && state.cooldown.value > 0);
  } finally {
    state.stop();
  }
});

test('修正账号清除原邮件事务但保留密码', async () => {
  const state = makeForm({
    accepted: true,
    transaction: 't'.repeat(64),
    nextAction: 'verify',
    retryAfterSeconds: 60,
  });
  try {
    await state.send();
    state.returnToCredentials();
    state.form.value.account = 'another-account';
    assert.equal(state.form.value.transaction, '');
    assert.equal(state.accepted.value, false);
    assert.equal(state.form.value.password, 'synthetic-password');
  } finally {
    state.stop();
  }
});

test('真正重发不携带原事务，受理后替换旧事务', async () => {
  let call = 0;
  const state = makeForm(() => ({
    accepted: true,
    transaction: (++call === 1 ? 'a' : 'b').repeat(64),
    nextAction: 'verify',
    retryAfterSeconds: 60,
  }));
  try {
    await state.send();
    state.deadlines.value.set(state.contextKey.value, 0);
    state.form.value.captchaKey = 'new-image';
    state.form.value.captchaCode = '1234';
    await state.send();
    assert.equal(state.requests[1][2].transaction, undefined);
    assert.equal(state.form.value.transaction, 'b'.repeat(64));
    assert.ok(state.cooldown.value > 0);
  } finally {
    state.stop();
  }
});

test('过期事务被拒绝后清除原凭证，允许重新获取', async () => {
  let call = 0;
  const state = makeForm(() =>
    ++call === 1
      ? { accepted: true, transaction: 'a'.repeat(64), nextAction: 'verify', retryAfterSeconds: 60 }
      : new BusinessError(400, '认证信息错误或已失效')
  );
  try {
    await state.send();
    state.returnToCredentials();
    state.form.value.password = 'corrected-fixture';
    await state.openCaptcha();
    await vue.nextTick();
    await state.send();
    assert.equal(state.accepted.value, false);
    assert.equal(state.form.value.transaction, '');
    assert.equal(state.busy.value, false);
  } finally {
    state.stop();
  }
});

test('兼容可选邮箱登录的旧响应时仍保留重发冷却', async () => {
  const state = makeForm({ accepted: true }, { strict: false });
  try {
    await state.send();
    assert.equal(state.accepted.value, true);
    assert.ok(state.cooldown.value > 0);
  } finally {
    state.stop();
  }
});

const axiosSource = fs.readFileSync('src/axios.ts', 'utf8');
const ast = ts.createSourceFile('axios.ts', axiosSource, ts.ScriptTarget.Latest, true);
let requestCallback;
const visit = node => {
  if (
    ts.isCallExpression(node) &&
    node.expression.getText(ast) === 'axios.interceptors.request.use'
  )
    requestCallback = node.arguments[0].getText(ast);
  ts.forEachChild(node, visit);
};
visit(ast);
assert.ok(requestCallback);
const intercept = evaluate(
  `const intercept = ${requestCallback};`,
  {},
  {
    NProgress: { start() {} },
    baseUrl: '/api',
    isURL: value => /^https?:/.test(value),
    getAuthSession: () => null,
    website: { Authorization: 'Blade-Auth' },
    navigator: { locks: false },
    assertCurrentRequest() {},
    getCurrentLocale: () => 'zh-cn',
    toAcceptLanguage: lang => (lang === 'en' ? 'en-US' : 'zh-CN'),
    t: key => key,
  },
  'intercept'
);

for (const endpoint of ['send', 'verify']) {
  test(`首次绑定 ${endpoint} 请求携带指定匿名租户`, async () => {
    const config = await intercept({
      url: `/blade-auth/email/enrollment/${endpoint}`,
      method: 'post',
      headers: new AxiosHeaders(),
      meta: { isToken: false, anonymousTenantId: '100001' },
    });
    assert.equal(config.headers.get('Blade-Tenant-Id'), '100001');
    assert.equal(config.headers.has('Blade-Auth'), false);
  });
}

test('匿名租户头限定在本机公开邮箱接口', async () => {
  for (const url of ['/unrelated', 'https://outside.invalid/blade-auth/email/enrollment/send']) {
    const config = await intercept({
      url,
      method: 'post',
      headers: new AxiosHeaders({ 'Blade-Tenant-Id': 'forged' }),
      meta: { isToken: false, anonymousTenantId: '100001' },
    });
    assert.equal(config.headers.has('Blade-Tenant-Id'), false);
  }
});

for (const page of ['index', 'oidc-flow']) {
  test(`${page} 登录界面统一使用邮箱密码表单`, () => {
    const template = parse(fs.readFileSync(`src/page/login/${page}.vue`, 'utf8')).descriptor
      .template.content;
    assert.match(template, /<user-login/);
    assert.doesNotMatch(template, /<email-code-form|auth-mode-switch|enrollment-required/);
  });
}
