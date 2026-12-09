// 隔离网络和计时器，验证忘记密码的两步流程及凭据清理。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import vm from 'node:vm';
import { compileTemplate, parse } from '@vue/compiler-sfc';
import ts from 'typescript';
import * as vue from 'vue';
import { computed, ref } from 'vue';

const requireVue = createRequire(import.meta.resolve('vue'));
const { renderToString } = requireVue('@vue/server-renderer');

class MockBladeBusinessError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'BladeBusinessError';
    this.code = code;
  }
}

const descriptor = parse(readFileSync('src/page/login/forgot-password.vue', 'utf8')).descriptor;
const source = descriptor.scriptSetup.content;
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;

function fixture({ send, confirm, emailEnabled } = {}) {
  const sent = [];
  const confirmed = [];
  const events = [];
  const errors = [];
  let clock = 0;
  let tick;
  let unmount;
  let captchaCalls = 0;
  const imports = {
    vue: {
      computed,
      ref,
      onMounted: callback => callback(),
      onBeforeUnmount: callback => { unmount = callback; },
    },
    'element-plus': {
      ElMessage: {
        success() {},
        error(message) {
          errors.push(message);
        },
      },
    },
    'vue-i18n': { useI18n: () => ({ t: key => key }) },
    '@/api/user': { getCaptcha: async () => {
      captchaCalls++;
      return { data: { data: { captcha_key: 'image-key', image: 'synthetic-image' } } };
    } },
    '@/api/email': {
      isMailUnavailableError: error =>
        error instanceof MockBladeBusinessError && error.code === 48401,
      sendPasswordResetCode: async (tenant, data) => {
        sent.push({ tenant, ...data });
        return send ? send(sent.length) : {
          data: { data: { accepted: true, transaction: String(sent.length).repeat(64), retryAfterSeconds: 60 } },
        };
      },
      confirmPasswordReset: async (tenant, data) => {
        confirmed.push({ tenant, ...data });
        return confirm ? confirm(confirmed.length) : { data: { data: { reset: true } } };
      },
    },
  };
  const props = emailEnabled === undefined ? { tenantId: '100001' } : { tenantId: '100001', emailEnabled };
  const script = vm.runInNewContext(compiled + `
    ({ email, captchaCode, emailCode, newPassword, confirmPassword, transaction, validationError,
       remaining, resending, serviceUnavailable, emailAvailable, submit, editEmail, leave, startResending })
  `, {
    exports: {},
    Error,
    require: name => imports[name],
    defineProps: () => props,
    defineEmits: () => (...args) => events.push(args),
    Date: { now: () => clock },
    TextEncoder,
    setInterval: callback => { tick = callback; return 1; },
    clearInterval: () => { tick = undefined; },
  });
  return {
    ...script,
    sent,
    confirmed,
    events,
    errors,
    unmount,
    captchaCalls: () => captchaCalls,
    advance: seconds => { clock += seconds * 1000; tick?.(); },
  };
}

function loadEmailProbe(envValue, transport) {
  const emailSource = readFileSync('src/api/email.ts', 'utf8').replaceAll(
    'import.meta.env',
    '__importMetaEnv'
  );
  const emailCode = ts.transpileModule(emailSource, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const requests = [];
  const emailExports = {};
  vm.runInNewContext(emailCode, {
    exports: emailExports,
    Error,
    __importMetaEnv: envValue === undefined ? {} : { VITE_EMAIL_LOGIN_ENABLED: envValue },
    require: name => {
      if (name === '@/axios') {
        return {
          default: async config => {
            requests.push(config);
            return transport ? transport(config) : { data: { data: { enabled: false } } };
          },
          BladeBusinessError: MockBladeBusinessError,
        };
      }
      throw new Error(`Unexpected dependency: ${name}`);
    },
  });

  const composableCode = ts.transpileModule(
    readFileSync('src/composables/useEmailLoginConfig.ts', 'utf8'),
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }
  ).outputText;
  const mounted = [];
  const composableExports = {};
  vm.runInNewContext(composableCode, {
    exports: composableExports,
    Error,
    require: name => {
      if (name === 'vue') {
        return { ...vue, onMounted: cb => mounted.push(cb), onBeforeUnmount() {} };
      }
      if (name === '@/api/email') return emailExports;
      if (name === '@/lang') return { t: key => key };
      throw new Error(`Unexpected dependency: ${name}`);
    },
  });
  return {
    emailExports,
    useEmailLoginConfig: composableExports.useEmailLoginConfig,
    requests,
    mount: () => mounted.splice(0).forEach(cb => cb()),
  };
}

async function renderForgotTemplate(state) {
  const tpl = compileTemplate({
    source: descriptor.template.content,
    filename: 'src/page/login/forgot-password.vue',
    id: 'forgot-password-check',
  });
  assert.equal(tpl.errors.length, 0);
  const code = ts.transpileModule(tpl.code, {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, require: () => vue });
  const app = vue.createSSRApp({ setup: () => state, render: exports.render });
  const passthrough = { setup: (_p, { slots }) => () => vue.h('div', slots.default?.()) };
  for (const name of ['el-form', 'el-form-item', 'el-input', 'CaptchaImage', 'inline-hint']) {
    app.component(name, passthrough);
  }
  app.component('el-button', {
    props: ['disabled'],
    setup: (props, { slots }) => () => vue.h('button', { disabled: props.disabled }, slots.default?.()),
  });
  return renderToString(app);
}

async function sendCode(form) {
  await new Promise(resolve => setImmediate(resolve));
  form.email.value = ' RESET1@example.test ';
  form.captchaCode.value = '0123';
  await form.submit();
}

function typePassword(form) {
  form.emailCode.value = '010203';
  form.newPassword.value = ' Reset-pass1 ';
  form.confirmPassword.value = ' Reset-pass1 ';
}

test('发送和确认仅传输必要字段，重置后只返回规范化邮箱', async () => {
  const form = fixture();
  await sendCode(form);
  assert.deepEqual(form.sent, [{ tenant: '100001', email: 'reset1@example.test', captchaKey: 'image-key', captchaCode: '0123' }]);
  assert.equal(form.remaining.value, 60);
  typePassword(form);
  await form.submit();
  assert.equal(form.confirmed[0].newPassword, ' Reset-pass1 ');
  assert.deepEqual(form.events, [['success', 'reset1@example.test']]);
  for (const field of ['newPassword', 'confirmPassword', 'emailCode', 'transaction', 'captchaCode']) {
    assert.equal(form[field].value, '');
  }
});

test('重发等待约定冷却并要求新图形验证码，修改邮箱清除重置凭据', async () => {
  const form = fixture();
  await sendCode(form);
  form.startResending();
  assert.equal(form.resending.value, false);
  form.advance(60);
  form.startResending();
  assert.equal(form.resending.value, true);
  await sendCode(form);
  assert.equal(form.transaction.value, '2'.repeat(64));
  assert.equal(form.captchaCalls(), 2);
  typePassword(form);
  form.editEmail();
  assert.equal(form.remaining.value, 60);
  assert.equal(form.transaction.value, '');
  assert.equal(form.newPassword.value, '');
  form.leave();
  assert.deepEqual(form.events, [['back']]);
});

test('重复提交只受理一次，卸载后丢弃晚到验证码事务', async () => {
  let reply;
  const form = fixture({ send: () => new Promise(resolve => { reply = resolve; }) });
  const sending = sendCode(form);
  await new Promise(resolve => setImmediate(resolve));
  await form.submit();
  assert.equal(form.sent.length, 1);
  form.unmount();
  reply({ data: { data: { accepted: true, transaction: 'a'.repeat(64), retryAfterSeconds: 60 } } });
  await sending;
  assert.equal(form.transaction.value, '');
  assert.equal(form.captchaCode.value, '');
  assert.deepEqual(form.events, []);
});

test('发送失败刷新图形验证码，字节超限和确认密码空格差异不会发出确认请求', async () => {
  const form = fixture({
    send: count => {
      if (count === 1) throw new Error('isolated request failure');
      return { data: { data: { accepted: true, transaction: 'a'.repeat(64) } } };
    },
  });
  await sendCode(form);
  assert.equal(form.captchaCalls(), 2);
  assert.equal(form.transaction.value, '');
  await sendCode(form);
  typePassword(form);
  form.newPassword.value = '密'.repeat(21) + 'a1';
  await form.submit();
  assert.equal(form.validationError.value, 'login.forgotPasswordRule');
  typePassword(form);
  form.confirmPassword.value = form.confirmPassword.value.trim();
  await form.submit();
  assert.equal(form.validationError.value, 'login.confirmPasswordRule');
  assert.equal(form.confirmed.length, 0);
});

test('emailEnabled 为 false 时禁用重置流程，不拉取验证码且允许返回登录', async () => {
  const form = fixture({ emailEnabled: false });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(form.emailAvailable.value, false);
  assert.equal(form.captchaCalls(), 0);
  form.email.value = 'reset1@example.test';
  form.captchaCode.value = '0123';
  await form.submit();
  assert.equal(form.sent.length, 0);
  assert.equal(form.errors.length, 0);
  form.leave();
  assert.deepEqual(form.events, [['back']]);

  const html = await renderForgotTemplate({
    t: key => key,
    busy: false,
    transaction: '',
    email: '',
    emailCode: '',
    newPassword: '',
    confirmPassword: '',
    resending: false,
    captchaCode: '',
    captchaImage: '',
    captchaLoading: false,
    captchaKey: '',
    remaining: 0,
    validationError: '',
    emailAvailable: false,
    isResetDisabledByPolicy: false,
    serviceUnavailable: false,
    passwordMinLength: 8,
    passwordMaxLength: 64,
    submit() {},
    refreshCaptcha() {},
    editEmail() {},
    startResending() {},
    cancelResending() {},
    leave() {},
  });
  assert.match(html, /role="status"[^>]*>login.forgotUnavailable/);
  assert.doesNotMatch(html, /role="alert"/);
  assert.match(html, /<button disabled[^>]*>login.registrationSendCode<\/button>/);
});

test('发送重置码收到 48401 通道未启用时切换非错误状态提示，不弹错误提示', async () => {
  const form = fixture({
    send: () => {
      throw new MockBladeBusinessError(48401, 'mail service unavailable');
    },
  });
  await sendCode(form);
  assert.equal(form.serviceUnavailable.value, true);
  assert.equal(form.emailAvailable.value, false);
  assert.equal(form.errors.length, 0);
  assert.equal(form.captchaCalls(), 1);
  assert.equal(form.transaction.value, '');
});

test('找回密码探测遵守未设置/true 跟随实时配置、显式 false 强关闭，且发码请求静默处理错误', async () => {
  for (const envValue of [undefined, 'true']) {
    const probe = loadEmailProbe(envValue, async config => {
      if (config.url === '/blade-auth/email/config') {
        return { data: { data: { enabled: true, passwordEmailRequired: false } } };
      }
      return { data: { data: { accepted: true, transaction: 'a'.repeat(64), retryAfterSeconds: 60 } } };
    });
    const state = probe.useEmailLoginConfig();
    probe.mount();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(state.enabled.value, true);
    assert.equal(probe.requests.length, 1);
    await probe.emailExports.sendPasswordResetCode('100001', {
      email: 'reset@example.test',
      captchaKey: 'k',
      captchaCode: '1234',
    });
    await probe.emailExports.confirmPasswordReset('100001', {
      email: 'reset@example.test',
      transaction: 'a'.repeat(64),
      emailCode: '123456',
      newPassword: 'Reset-pass1',
      confirmPassword: 'Reset-pass1',
    });
    assert.equal(probe.requests[1].meta?.silentError, true);
    assert.equal(probe.requests[2].meta?.silentError, true);
  }

  const disabledProbe = loadEmailProbe('false', async () => {
    throw new Error('must not probe backend when VITE_EMAIL_LOGIN_ENABLED=false');
  });
  const disabledState = disabledProbe.useEmailLoginConfig();
  disabledProbe.mount();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(disabledState.enabled.value, false);
  assert.equal(disabledState.loading.value, false);
  assert.equal(disabledState.failed.value, false);
  assert.equal(disabledProbe.requests.length, 0);
});
