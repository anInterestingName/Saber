// 渲染实际登录模板，验证能力关闭时控件和原因仍可见，不绕过服务端开关。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import * as vue from 'vue';
import { ElButton, ElCheckbox, ElForm, ElFormItem, ElInput, ID_INJECTION_KEY } from 'element-plus';
import { parse, compileScript, compileTemplate } from '@vue/compiler-sfc';
import ts from 'typescript';
const requireVue = createRequire(import.meta.resolve('vue'));
const { renderToString } = requireVue('@vue/server-renderer');

const render = async (file, state) => {
  const template = parse(fs.readFileSync(file, 'utf8')).descriptor.template.content;
  const compiled = compileTemplate({
    source: template,
    filename: file,
    id: 'login-capability-check',
  });
  assert.equal(compiled.errors.length, 0);
  const code = ts.transpileModule(compiled.code, {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, require: () => vue });
  const app = vue.createSSRApp({ setup: () => state, render: exports.render });
  const container = {
    setup:
      (_props, { slots }) =>
      () =>
        vue.h('div', slots.default?.()),
  };
  app.component('auth-layout', container);
  app.component('el-alert', container);
  app.component('el-tooltip', container);
  app.component('el-icon', container);
  app.component('QuestionFilled', { render: () => vue.h('i') });
  app.component('el-checkbox', {
    props: ['disabled', 'modelValue'],
    setup:
      (props, { slots }) =>
      () =>
        vue.h('label', [
          vue.h('input', { type: 'checkbox', disabled: props.disabled, checked: props.modelValue }),
          slots.default?.(),
        ]),
  });
  app.component('el-button', {
    props: ['disabled'],
    setup:
      (props, { slots }) =>
      () =>
        vue.h('button', { disabled: props.disabled }, slots.default?.()),
  });
  for (const name of [
    'user-login',
    'email-code-form',
    'register-form',
    'forgot-password',
    'legal-doc-dialog',
    'inline-hint',
  ])
    app.component(name, container);
  return renderToString(app);
};
const t = (key, args) => (key === 'login.rememberSession' ? `保持登录 ${args.days} 天` : key);

const renderPasswordLogin = async props => {
  const filename = 'src/page/login/userlogin.vue';
  const { descriptor } = parse(fs.readFileSync(filename, 'utf8'), { filename });
  const { content } = compileScript(descriptor, { id: 'password-login', inlineTemplate: true });
  const { outputText } = ts.transpileModule(content, {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  });
  const imports = {
    vue,
    'element-plus': { ElForm },
    'vue-i18n': { useI18n: () => ({ t }) },
    'vue-router': { useRouter: () => ({}) },
    '@/config/website': { default: { defaultTenantId: '000000' } },
    '@element-plus/icons-vue': { Lock: {}, User: {} },
    '@/components/browser-session-choice/main.vue': {
      default: {
        props: ['disabled', 'modelValue'],
        render() {
          return vue.h(ElCheckbox, { disabled: this.disabled, modelValue: this.modelValue });
        },
      },
    },
    '@/composables/useRememberLoginPreference': {
      useRememberLoginPreference: () => ({ rememberLogin: vue.ref(false) }),
    },
    '@/store/tags': { useTagsStore: () => ({}) },
    '@/store/user': { useUserStore: () => ({}) },
    '@/utils/rememberLogin': { getRememberedLoginAccount: () => '' },
    '@/utils/session': {},
    '@/axios': {},
    '@/config/oidc': {},
    '@/api/oidc': {},
    '@/utils/oidc': {},
  };
  const exports = {};
  vm.runInNewContext(outputText, { exports, require: name => imports[name] });
  const app = vue.createSSRApp({ render: () => vue.h(exports.default, props) });
  app.provide(ID_INJECTION_KEY, { prefix: 0, current: 0 });
  for (const component of [ElForm, ElFormItem, ElInput, ElButton]) {
    app.component(component.name, component);
  }
  const iconStub = { setup: (_p, { slots }) => () => vue.h('span', slots.default?.()) };
  for (const name of ['el-icon', 'User', 'Lock']) {
    app.component(name, iconStub);
  }
  return renderToString(app);
};

test('普通登录省略 active 时可填写邮箱密码，并可勾选已启用的会话选项', async () => {
  const html = await renderPasswordLogin({});
  const inputs = html.match(/<input\b[^>]*>/g) ?? [];
  assert.deepEqual(inputs.map(input => input.match(/\btype="([^"]+)"/)?.[1]), [
    'text',
    'password',
    'checkbox',
  ]);
  assert.deepEqual(inputs.map(input => /\sdisabled(?=\s|>)/.test(input)), [false, false, false]);
});

test('OIDC 登录省略 active 时可填写邮箱密码，显式停用时禁用表单', async () => {
  const enabled = await renderPasswordLogin({ loginChallenge: 'fixture' });
  const enabledInputs = enabled.match(/<input\b[^>]*>/g) ?? [];
  assert.equal(enabledInputs.length, 2);
  assert.ok(enabledInputs.every(input => !/\sdisabled(?=\s|>)/.test(input)));

  const disabled = await renderPasswordLogin({ active: false });
  const disabledInputs = disabled.match(/<input\b[^>]*>/g) ?? [];
  assert.equal(disabledInputs.length, 3);
  assert.ok(disabledInputs.every(input => /\sdisabled(?=\s|>)/.test(input)));
});

test('会话关闭时仍显示禁用的30天选项和关闭原因', async () => {
  const html = await render('src/components/browser-session-choice/main.vue', {
    t,
    modelValue: false,
    disabled: false,
    coordinated: true,
    config: { enabled: false, rememberedDays: 30 },
    failed: false,
    emit() {},
  });
  assert.match(html, /type="checkbox" disabled/);
  assert.match(html, /保持登录 30 天/);
  assert.match(html, /login.sessionNotEnabled/);
  assert.match(html, /login.passwordManagerTitle/);
});

test('能力启用时复选框可选择，未勾选为默认', async () => {
  const html = await render('src/components/browser-session-choice/main.vue', {
    t,
    modelValue: false,
    disabled: false,
    coordinated: true,
    config: { enabled: true, rememberedDays: 30 },
    failed: false,
    emit() {},
  });
  assert.match(html, /type="checkbox"/);
  assert.doesNotMatch(html, /type="checkbox"[^>]*(disabled|checked)/);
});

test('能力加载失败时不会把30天入口静默隐藏', async () => {
  const html = await render('src/components/browser-session-choice/main.vue', {
    t,
    modelValue: false,
    disabled: false,
    coordinated: true,
    config: undefined,
    failed: true,
    emit() {},
  });
  assert.match(html, /type="checkbox" disabled/);
  assert.match(html, /login.sessionConfigUnavailable/);
});

test('注册关闭时登录页保留禁用注册入口和原因', async () => {
  const html = await render('src/page/login/index.vue', {
    t,
    userStore: {},
    mode: 'login',
    copy: { login: { title: 'login.welcome', hint: 'login.welcomeHint' } },
    emailEnabled: true,
    passwordResetEnabled: true,
    passwordEmailRequired: true,
    emailConfigLoading: false,
    emailConfigFailed: false,
    emailLoginEnabled: true,
    loginBusy: false,
    recoveryHelp: false,
    loginPrefill: undefined,
    registerConfigLoading: false,
    registerConfigFailed: false,
    registerConfig: { enabled: false },
    legal: {
      showLinks: false,
      requireCheckboxOnRegister: false,
      showLoginImplicitNotice: false,
      terms: { mode: 'markdown', title: '', version: '', url: '', content: '' },
      privacy: { mode: 'markdown', title: '', version: '', url: '', content: '' },
    },
    activeLegalDoc: null,
    legalDialogVisible: false,
    activeLegalFallbackTitle: '',
    openLegalDoc() {},
    handleRegisterSuccess() {},
    handleResetSuccess() {},
    handleEnrollmentRequired() {},
    handleEnrolled() {},
  });
  assert.match(html, /<button disabled[^>]*>login.register<\/button>/);
  assert.match(html, /login.registerNotEnabled/);
});

class MockBladeBusinessError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'BladeBusinessError';
    this.code = code;
  }
}

const loadEmailCapability = (envValue, requestHandler) => {
  const emailSource = fs
    .readFileSync('src/api/email.ts', 'utf8')
    .replaceAll('import.meta.env', '__importMetaEnv');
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
            return requestHandler ? requestHandler(config) : { data: { data: { enabled: false } } };
          },
          BladeBusinessError: MockBladeBusinessError,
        };
      }
      throw new Error(`Unexpected import in email.ts: ${name}`);
    },
  });

  const composableSource = fs.readFileSync('src/composables/useEmailLoginConfig.ts', 'utf8');
  const composableCode = ts.transpileModule(composableSource, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const mounted = [];
  const unmounted = [];
  const composableExports = {};
  vm.runInNewContext(composableCode, {
    exports: composableExports,
    Error,
    require: name => {
      if (name === 'vue') {
        return {
          ...vue,
          onMounted: cb => mounted.push(cb),
          onBeforeUnmount: cb => unmounted.push(cb),
        };
      }
      if (name === '@/api/email') return emailExports;
      if (name === '@/lang') return { t: key => key };
      throw new Error(`Unexpected import in useEmailLoginConfig.ts: ${name}`);
    },
  });

  return {
    emailExports,
    useEmailLoginConfig: composableExports.useEmailLoginConfig,
    requests,
    mount: () => {
      mounted.splice(0).forEach(cb => cb());
    },
    unmount: () => {
      unmounted.splice(0).forEach(cb => cb());
    },
  };
};

test('未设置 VITE_EMAIL_LOGIN_ENABLED 或设为 true 时跟随 /blade-auth/email/config 实时开关', async () => {
  for (const envValue of [undefined, 'true']) {
    let remoteEnabled = false;
    let remoteRequired = false;
    const harness = loadEmailCapability(envValue, async () => ({
      data: { data: { enabled: remoteEnabled, passwordEmailRequired: remoteRequired } },
    }));
    assert.equal(harness.emailExports.emailLoginEnabled, true);
    const state = harness.useEmailLoginConfig();
    assert.equal(state.envEnabled, true);
    assert.equal(state.loading.value, true);
    harness.mount();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(harness.requests.length, 1);
    assert.equal(harness.requests[0].url, '/blade-auth/email/config');
    assert.equal(harness.requests[0].meta?.silentError, true);
    assert.equal(harness.requests[0].meta?.isToken, false);
    assert.equal(state.enabled.value, false);
    assert.equal(state.failed.value, false);
    assert.equal(state.loading.value, false);

    remoteEnabled = true;
    remoteRequired = true;
    await state.load();
    assert.equal(harness.requests.length, 2);
    assert.equal(state.enabled.value, true);
    assert.equal(state.passwordEmailRequired.value, true);
    assert.equal(state.failed.value, false);
    assert.equal(state.loading.value, false);
    harness.unmount();
  }
});

test('VITE_EMAIL_LOGIN_ENABLED 显式为 false 时直接禁用且不请求后端配置接口', async () => {
  const harness = loadEmailCapability('false', async () => {
    throw new Error('should not probe backend when explicitly disabled');
  });
  assert.equal(harness.emailExports.emailLoginEnabled, false);
  const state = harness.useEmailLoginConfig();
  assert.equal(state.envEnabled, false);
  assert.equal(state.enabled.value, false);
  assert.equal(state.loading.value, false);
  assert.equal(state.failed.value, false);
  harness.mount();
  await new Promise(resolve => setImmediate(resolve));
  await state.load();
  assert.equal(harness.requests.length, 0);
  assert.equal(state.enabled.value, false);
  assert.equal(state.failed.value, false);
  assert.equal(state.loading.value, false);
  harness.unmount();
});

test('后端返回 48401 邮件通道未配置时保持非错误未开启状态，网络异常标记探测失败', async () => {
  let mode = 'unavailable';
  const harness = loadEmailCapability(undefined, async () => {
    if (mode === 'unavailable') {
      throw new MockBladeBusinessError(48401, 'mail service disabled');
    }
    throw new Error('network error');
  });
  const state = harness.useEmailLoginConfig();
  await state.load();
  assert.equal(state.enabled.value, false);
  assert.equal(state.failed.value, false);
  assert.equal(state.loading.value, false);

  mode = 'network';
  await state.load();
  assert.equal(state.enabled.value, false);
  assert.equal(state.failed.value, true);
  assert.equal(state.loading.value, false);
  harness.unmount();
});

test('邮件能力关闭时忘记密码与注册入口均禁用并展示非错误状态提示', async () => {
  const html = await render('src/page/login/index.vue', {
    t,
    userStore: {},
    mode: 'login',
    copy: { login: { title: 'login.welcome', hint: 'login.welcomeHint' } },
    emailEnabled: false,
    passwordResetEnabled: true,
    emailConfigFailed: false,
    loginPrefill: undefined,
    emailConfigLoading: false,
    loginBusy: false,
    registerConfigLoading: false,
    registerConfigFailed: false,
    registerConfig: { enabled: true },
    legal: {
      showLinks: false,
      requireCheckboxOnRegister: false,
      showLoginImplicitNotice: false,
      terms: { mode: 'markdown', title: '', version: '', url: '', content: '' },
      privacy: { mode: 'markdown', title: '', version: '', url: '', content: '' },
    },
    activeLegalDoc: null,
    legalDialogVisible: false,
    activeLegalFallbackTitle: '',
    openLegalDoc() {},
  });
  assert.match(html, /<button disabled[^>]*>login.forgotPassword<\/button>/);
  assert.match(html, /<button disabled[^>]*>login.register<\/button>/);
  assert.match(html, /role="status"[^>]*>login.forgotUnavailable/);
  assert.match(html, /role="status"[^>]*>login.emailDisabled/);
  assert.doesNotMatch(html, /role="alert"/);
});

test('邮件能力与注册均开启时忘记密码与注册入口可用且不显示不可用提示', async () => {
  const html = await render('src/page/login/index.vue', {
    t,
    userStore: {},
    mode: 'login',
    copy: { login: { title: 'login.welcome', hint: 'login.welcomeHint' } },
    emailEnabled: true,
    passwordResetEnabled: true,
    emailConfigFailed: false,
    loginPrefill: undefined,
    emailConfigLoading: false,
    loginBusy: false,
    registerConfigLoading: false,
    registerConfigFailed: false,
    registerConfig: { enabled: true },
    legal: {
      showLinks: false,
      requireCheckboxOnRegister: false,
      showLoginImplicitNotice: false,
      terms: { mode: 'markdown', title: '', version: '', url: '', content: '' },
      privacy: { mode: 'markdown', title: '', version: '', url: '', content: '' },
    },
    activeLegalDoc: null,
    legalDialogVisible: false,
    activeLegalFallbackTitle: '',
    openLegalDoc() {},
  });
  assert.match(html, /<button\b(?![^>]*\bdisabled\b)[^>]*>login\.forgotPassword<\/button>/);
  assert.match(html, /<button\b(?![^>]*\bdisabled\b)[^>]*>login\.register<\/button>/);
  assert.doesNotMatch(html, /login.forgotUnavailable|login.emailDisabled|login.registerNotEnabled/);
});

test('邮件能力探测失败时展示非弹窗状态提示并保持入口禁用', async () => {
  const html = await render('src/page/login/index.vue', {
    t,
    userStore: {},
    mode: 'login',
    copy: { login: { title: 'login.welcome', hint: 'login.welcomeHint' } },
    emailEnabled: false,
    passwordResetEnabled: true,
    emailConfigFailed: true,
    loginPrefill: undefined,
    emailConfigLoading: false,
    loginBusy: false,
    registerConfigLoading: false,
    registerConfigFailed: false,
    registerConfig: { enabled: true },
    legal: {
      showLinks: false,
      requireCheckboxOnRegister: false,
      showLoginImplicitNotice: false,
      terms: { mode: 'markdown', title: '', version: '', url: '', content: '' },
      privacy: { mode: 'markdown', title: '', version: '', url: '', content: '' },
    },
    activeLegalDoc: null,
    legalDialogVisible: false,
    activeLegalFallbackTitle: '',
    openLegalDoc() {},
  });
  assert.match(html, /<button disabled[^>]*>login.forgotPassword<\/button>/);
  assert.match(html, /<button disabled[^>]*>login.register<\/button>/);
  assert.match(html, /role="status"[^>]*>login.emailConfigFailed/);
});

const makeRegisterFixture = ({ emailEnabled, sendRegistrationCode, registerUser } = {}) => {
  const descriptor = parse(fs.readFileSync('src/page/login/register.vue', 'utf8')).descriptor;
  const code = ts.transpileModule(descriptor.scriptSetup.content, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const errors = [];
  const sent = [];
  const registered = [];
  let captchaCalls = 0;
  let availabilityChecks = 0;
  const dispose = [];
  const scope = vue.effectScope();
  const props =
    emailEnabled === undefined
      ? { config: { defaultTenantId: '100001' } }
      : { config: { defaultTenantId: '100001' }, emailEnabled };
  const imports = {
    vue: {
      ...vue,
      onMounted: cb => cb(),
      onBeforeUnmount: cb => dispose.push(cb),
    },
    'element-plus': {
      ElMessage: {
        error: msg => errors.push(msg),
        success() {},
      },
    },
    'vue-i18n': { useI18n: () => ({ t }) },
    '@/config/website': { default: { tenantMode: false, loginTenantVisible: false } },
    '@element-plus/icons-vue': { Key: {}, Lock: {}, Message: {}, OfficeBuilding: {}, User: {} },
    '@/components/captcha-image/main.vue': {},
    '@/api/user': {
      getCaptcha: async () => {
        captchaCalls++;
        return { data: { data: { captcha_key: `key-${captchaCalls}`, image: 'img' } } };
      },
      sendRegistrationCode: async payload => {
        sent.push(payload);
        if (sendRegistrationCode) return sendRegistrationCode(payload);
        return { data: { data: { accepted: true, transaction: 'a'.repeat(64), retryAfterSeconds: 60 } } };
      },
      registerUser: async payload => {
        registered.push(payload);
        if (registerUser) return registerUser(payload);
        return { data: { success: true, data: { tenantId: '100001', account: payload.email, nextAction: 'LOGIN' } } };
      },
    },
    '@/composables/useRegistrationAvailability': {
      useRegistrationAvailability: () => ({
        fields: vue.reactive({ email: { status: 'available' } }),
        invalidate() {},
        check: async () => {
          availabilityChecks++;
          return true;
        },
      }),
    },
    '@/axios': { BladeBusinessError: MockBladeBusinessError },
  };
  const state = scope.run(() =>
    vm.runInNewContext(
      `${code}\n({ registerForm, formRef, emailUnavailable, emailServiceAvailable, sendCode, handleRegister })`,
      {
        exports: {},
        Error,
        Map,
        Date,
        JSON,
        setInterval: () => 1,
        clearInterval() {},
        defineProps: () => props,
        defineEmits: () => () => {},
        require: name => {
          assert.ok(name in imports, `Unexpected import in register.vue: ${name}`);
          return imports[name];
        },
      }
    )
  );
  state.formRef.value = { validate: async () => true, validateField: async () => true };
  return {
    ...state,
    errors,
    sent,
    registered,
    captchaCalls: () => captchaCalls,
    availabilityChecks: () => availabilityChecks,
    stop: () => {
      dispose.forEach(cb => cb());
      scope.stop();
    },
  };
};

const renderRegisterTemplate = async state => {
  const template = parse(fs.readFileSync('src/page/login/register.vue', 'utf8')).descriptor
    .template.content;
  const compiled = compileTemplate({
    source: template,
    filename: 'src/page/login/register.vue',
    id: 'register-capability-check',
  });
  assert.equal(compiled.errors.length, 0);
  const code = ts.transpileModule(compiled.code, {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, require: () => vue });
  const app = vue.createSSRApp({ setup: () => state, render: exports.render });
  const container = { setup: (_p, { slots }) => () => vue.h('div', slots.default?.()) };
  for (const name of [
    'el-form',
    'el-form-item',
    'el-icon',
    'el-checkbox',
    'inline-hint',
    'OfficeBuilding',
    'Message',
    'User',
    'Lock',
    'Key',
    'CaptchaImage',
  ]) {
    app.component(name, container);
  }
  app.component('el-input', {
    setup: (_p, { slots }) => () => vue.h('div', [slots.prefix?.(), slots.append?.()]),
  });
  app.component('el-button', {
    props: ['disabled'],
    setup: (props, { slots }) => () => vue.h('button', { disabled: props.disabled }, slots.default?.()),
  });
  return renderToString(app);
};

test('register.vue 在 emailEnabled 为 false 时跳过图形验证码、拦截发码与提交并展示非错误提示', async () => {
  const fixture = makeRegisterFixture({ emailEnabled: false });
  try {
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(fixture.emailServiceAvailable.value, false);
    assert.equal(fixture.captchaCalls(), 0);
    Object.assign(fixture.registerForm, {
      email: 'new@example.test',
      password: 'Secret1234',
      confirmPassword: 'Secret1234',
      captchaKey: 'manual-key',
      captchaCode: '1234',
      transaction: 't'.repeat(64),
      emailCode: '123456',
    });
    await fixture.sendCode();
    await fixture.handleRegister();
    assert.equal(fixture.sent.length, 0);
    assert.equal(fixture.registered.length, 0);
    assert.equal(fixture.availabilityChecks(), 0);
    assert.equal(fixture.errors.length, 0);
  } finally {
    fixture.stop();
  }

  const html = await renderRegisterTemplate({
    t,
    website: { tenantMode: false, loginTenantVisible: false },
    config: { defaultTenantId: '100001' },
    submitting: false,
    sending: false,
    checking: false,
    cooldown: 0,
    captchaLoading: false,
    emailServiceAvailable: false,
    passwordMinLength: 8,
    passwordMaxLength: 64,
    showLegalLinks: false,
    requireLegalCheckbox: false,
    legalAgreed: false,
    legalConsentError: '',
    termsTitle: '',
    privacyTitle: '',
    registerRules: {},
    registerForm: {
      tenantId: '100001',
      email: '',
      emailCode: '',
      transaction: '',
      name: '',
      password: '',
      confirmPassword: '',
      captchaKey: '',
      captchaCode: '',
      image: '',
    },
    availability: { fields: { email: { status: 'idle' } } },
    availabilityError: () => '',
    identityChanged() {},
    checkField() {},
    refreshCode() {},
    sendCode() {},
    handleRegister() {},
    emit() {},
  });
  assert.match(html, /role="status"[^>]*>login.emailDisabled/);
  assert.doesNotMatch(html, /role="alert"/);
  assert.match(html, /<button disabled[^>]*>login.registrationSendCode<\/button>/);
  assert.match(html, /<button disabled[^>]*>login.registerSubmit<\/button>/);
});

test('register.vue 发送验证码收到 48401 时清理旧事务与验证码、不弹错误提示并阻断后续提交', async () => {
  const fixture = makeRegisterFixture({
    sendRegistrationCode: async () => {
      throw new MockBladeBusinessError(48401, 'mail service disabled');
    },
  });
  try {
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(fixture.captchaCalls(), 1);
    Object.assign(fixture.registerForm, {
      email: 'new@example.test',
      password: 'Secret1234',
      confirmPassword: 'Secret1234',
      captchaCode: '1234',
      transaction: 't'.repeat(64),
      emailCode: '123456',
    });
    await fixture.sendCode();
    assert.equal(fixture.emailUnavailable.value, true);
    assert.equal(fixture.emailServiceAvailable.value, false);
    assert.equal(fixture.registerForm.transaction, '');
    assert.equal(fixture.registerForm.emailCode, '');
    assert.equal(fixture.registerForm.captchaCode, '');
    assert.equal(fixture.registerForm.captchaKey, '');
    assert.equal(fixture.errors.length, 0);
    assert.equal(fixture.captchaCalls(), 1);

    const checksBeforeSubmit = fixture.availabilityChecks();
    await fixture.handleRegister();
    assert.equal(fixture.registered.length, 0);
    assert.equal(fixture.availabilityChecks(), checksBeforeSubmit);
  } finally {
    fixture.stop();
  }
});
