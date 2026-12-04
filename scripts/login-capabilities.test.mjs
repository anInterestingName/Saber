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
  for (const name of ['user-login', 'email-code-form', 'register-form', 'forgot-password'])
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
    handleRegisterSuccess() {},
    handleEnrollmentRequired() {},
    handleEnrolled() {},
  });
  assert.match(html, /<button disabled[^>]*>login.register<\/button>/);
  assert.match(html, /login.registerNotEnabled/);
});

test('邮件能力关闭时忘记密码入口禁用并提示联系管理员', async () => {
  const html = await render('src/page/login/index.vue', {
    t,
    userStore: {},
    mode: 'login',
    copy: { login: { title: 'login.welcome', hint: 'login.welcomeHint' } },
    emailEnabled: false,
    loginPrefill: undefined,
    emailConfigLoading: false,
    loginBusy: false,
    registerConfigLoading: false,
    registerConfigFailed: false,
    registerConfig: { enabled: true },
  });
  assert.match(html, /<button disabled[^>]*>login.forgotPassword<\/button>/);
  assert.match(html, /login.forgotUnavailable/);
});
