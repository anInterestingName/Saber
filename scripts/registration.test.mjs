// 隔离网络与组件依赖，执行真实注册脚本及查重状态机。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';
import * as vue from 'vue';
import { parse } from '@vue/compiler-sfc';
import ts from 'typescript';

const evaluate = (source, imports, globals = {}, expression = 'exports') => {
  const code = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  return vm.runInNewContext(`${code}\n${expression}`, {
    exports: {},
    Error,
    Promise,
    Map,
    Date,
    JSON,
    setInterval,
    clearInterval,
    require: name => {
      assert.ok(name in imports, `Unexpected dependency: ${name}`);
      return imports[name];
    },
    ...globals,
  });
};

const availability = request =>
  evaluate(fs.readFileSync('src/composables/useRegistrationAvailability.ts', 'utf8'), {
    vue,
    '@/api/user': { checkRegistration: request },
  }).useRegistrationAvailability();
const deferred = () => {
  let resolve;
  const promise = new Promise(done => {
    resolve = done;
  });
  return { promise, resolve };
};
const available = value => ({ data: { data: { available: value } } });

test('失焦查重合并同值请求，提交可复用已完成结果', async () => {
  const response = deferred();
  let count = 0;
  const checks = availability(() => {
    count++;
    return response.promise;
  });
  const first = checks.check('100001', 'account', ' Alice ');
  const second = checks.check('100001', 'account', 'alice');
  assert.equal(count, 1);
  assert.equal(checks.fields.account.status, 'checking');
  response.resolve(available(false));
  assert.deepEqual(await Promise.all([first, second]), [false, false]);
  assert.equal(checks.fields.account.status, 'occupied');
  assert.equal(await checks.check('100001', 'account', 'alice'), false);
  assert.equal(count, 1);
});

test('输入或租户变化后晚到旧结果不能覆盖新值', async () => {
  const old = deferred();
  let count = 0;
  const checks = availability(() =>
    ++count === 1 ? old.promise : Promise.resolve(available(false))
  );
  const request = checks.check('100001', 'email', 'old@example.test');
  checks.invalidate('email');
  assert.equal(checks.fields.email.status, 'idle');
  await checks.check('100002', 'email', 'new@example.test');
  old.resolve(available(true));
  assert.equal(await request, false);
  assert.equal(checks.fields.email.status, 'occupied');
  assert.match(checks.fields.email.key, /100002/);
});

test('网络故障保持未知且允许重试，不能冒充可用', async () => {
  let count = 0;
  const checks = availability(async () => {
    if (++count === 1) throw new Error('offline');
    return available(true);
  });
  assert.equal(await checks.check('100001', 'email', 'new@example.test'), false);
  assert.equal(checks.fields.email.status, 'failed');
  assert.equal(await checks.check('100001', 'email', 'new@example.test'), true);
  assert.equal(count, 2);
});

const registerSource = parse(fs.readFileSync('src/page/login/register.vue', 'utf8')).descriptor
  .scriptSetup.content;
const makeRegistration = api => {
  const messages = [],
    events = [],
    dispose = [];
  let availabilityOverride;
  const scope = vue.effectScope();
  const state = scope.run(() => {
    const bindings = evaluate(
      registerSource,
      {
        vue: { ...vue, onMounted() {}, onBeforeUnmount: callback => dispose.push(callback) },
        'element-plus': {
          ElMessage: Object.fromEntries(
            ['error', 'success'].map(key => [key, value => messages.push(value)])
          ),
        },
        'vue-i18n': { useI18n: () => ({ t: key => key }) },
        '@/config/website': { default: { defaultTenantId: '100001' } },
        '@element-plus/icons-vue': { Key: {}, Lock: {}, Message: {}, OfficeBuilding: {}, User: {} },
        '@/components/captcha-image/main.vue': {},
        '@/api/user': {
          getCaptcha: async () => ({ data: { data: { captcha_key: 'key', image: 'image' } } }),
          ...api,
        },
        '@/composables/useRegistrationAvailability': {
          useRegistrationAvailability: () => availability(async () => available(true)),
        },
        '@/axios': { BladeBusinessError: class extends Error {} },
      },
      {
        defineProps: () => ({ config: { defaultTenantId: '100001' } }),
        defineEmits: () => (...args) => events.push(args),
      },
      '({ registerForm, formRef, submitting, sending, availability, identityChanged, sendCode, handleRegister })'
    );
    bindings.formRef.value = { validate: async () => true, validateField: async () => true };
    return vue.reactive({
      registerForm: bindings.registerForm,
      submitting: bindings.submitting,
      sending: bindings.sending,
      get availability() {
        return availabilityOverride || bindings.availability;
      },
      set availability(next) {
        availabilityOverride = next;
      },
      identityChanged: bindings.identityChanged,
      sendCode: () => {
        if (availabilityOverride) {
          return (async () => {
            if (availabilityOverride.fields.email.status !== 'available') {
              await availabilityOverride.check(
                bindings.registerForm.tenantId,
                'email',
                bindings.registerForm.email
              );
              return;
            }
            return bindings.sendCode();
          })();
        }
        return bindings.sendCode();
      },
      handleRegister: bindings.handleRegister,
    });
  });
  Object.assign(state.registerForm, {
    email: 'new@example.test',
    password: 'Secret1234',
    confirmPassword: 'Secret1234',
    captchaKey: 'key',
    captchaCode: '1234',
    transaction: 't'.repeat(64),
    emailCode: '123456',
  });
  return { state, events, messages };
};

test('注册失败保留两次密码，字段修改只废弃邮件验证事务', async () => {
  const { state, events } = makeRegistration({
    registerUser: async () => {
      throw new Error('network');
    },
  });
  await state.handleRegister();
  assert.equal(state.registerForm.password, 'Secret1234');
  assert.equal(state.registerForm.confirmPassword, 'Secret1234');
  assert.equal(
    events.some(([event]) => event === 'success'),
    false
  );
  state.identityChanged('email');
  assert.equal(state.registerForm.transaction, '');
  assert.equal(state.registerForm.password, 'Secret1234');
  assert.equal(state.submitting, false);
});

test('注册提交只发送一次，携带邮箱证明，成功清理敏感输入', async () => {
  const done = deferred();
  const requests = [];
  const { state, events } = makeRegistration({
    registerUser: payload => {
      requests.push(payload);
      return done.promise;
    },
  });
  const first = state.handleRegister();
  await state.handleRegister();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(requests.length, 1);
  assert.equal(requests[0].email, 'new@example.test');
  assert.equal('account' in requests[0], false);
  assert.equal(requests[0].emailCode, '123456');
  assert.equal(requests[0].transaction.length, 64);
  done.resolve({
    data: { success: true, data: { tenantId: '100001', account: 'new@example.test', nextAction: 'LOGIN' } },
  });
  await first;
  assert.equal(state.registerForm.password, '');
  assert.equal(events.filter(([event]) => event === 'success').length, 1);
});

test('邮箱查重失败时不发送验证码，不清空已填密码', async () => {
  let sends = 0;
  const { state } = makeRegistration({
    sendRegistrationCode: async () => {
      sends++;
    },
  });
  state.availability = availability(async () => {
    throw new Error('offline');
  });
  await state.sendCode();
  assert.equal(sends, 0);
  assert.equal(state.registerForm.password, 'Secret1234');
  assert.equal(state.availability.fields.email.status, 'failed');
});

test('普通登录失败及修正账号保留密码，切换租户与卸载清理', async () => {
  const scope = vue.effectScope();
  const dispose = [];
  const props = vue.reactive({ active: true });
  const attempts = [];
  const source = parse(fs.readFileSync('src/page/login/userlogin.vue', 'utf8')).descriptor
    .scriptSetup.content;
  const state = scope.run(() =>
    evaluate(
      source,
      {
        vue: { ...vue, onMounted() {}, onBeforeUnmount: callback => dispose.push(callback) },
        'element-plus': { ElForm: {}, ElMessage: { error() {} } },
        'vue-i18n': { useI18n: () => ({ t: key => key }) },
        'vue-router': { useRouter: () => ({ replace: async () => {} }) },
        '@/config/website': { default: { defaultTenantId: '100001' } },
        '@element-plus/icons-vue': { Lock: {}, User: {} },
        '@/api/user': {
          getCaptcha: async () => ({ data: { data: { captcha_key: 'new', image: 'image' } } }),
        },
        '@/components/captcha-image/main.vue': {},
        '@/components/browser-session-choice/main.vue': {},
        '@/composables/useRememberLoginPreference': {
          useRememberLoginPreference: () => ({
            rememberLogin: vue.ref(true),
            bindAccountChoice() {},
            linkAccount() {},
          }),
        },
        '@/utils/rememberLogin': { getRememberedLoginAccount: () => '' },
        '@/store/tags': { useTagsStore: () => ({}) },
        '@/store/user': {
          useUserStore: () => ({
            LoginByUsername: async payload => {
              attempts.push(payload);
              throw new Error('offline');
            },
          }),
        },
        '@/utils/session': { StaleSessionError: class extends Error {} },
        '@/axios': { BladeBusinessError: class extends Error {} },
        '@/config/oidc': {},
        '@/api/oidc': {},
        '@/utils/oidc': {},
      },
      { defineProps: () => props, defineEmits: () => () => {}, withDefaults: value => value },
      '({form,formRef,handleLogin})'
    )
  );
  try {
    Object.assign(state.form.value, {
      username: 'Alice@Example.Test',
      password: 'Secret1234',
    });
    state.formRef.value = { validate: async () => true };
    await state.handleLogin();
    assert.equal(attempts.length, 1);
    assert.equal(attempts[0].username, 'alice@example.test');
    assert.equal(attempts[0].rememberLogin, true);
    assert.equal('key' in attempts[0], false);
    assert.equal('code' in attempts[0], false);
    assert.equal(state.form.value.password, 'Secret1234');
    state.form.value.username = 'corrected@example.test';
    assert.equal(state.form.value.password, 'Secret1234');
    state.form.value.tenantId = '100002';
    assert.equal(state.form.value.password, '');
    state.form.value.password = 'temporary';
    dispose.forEach(callback => callback());
    assert.equal(state.form.value.password, '');
  } finally {
    scope.stop();
  }
});
