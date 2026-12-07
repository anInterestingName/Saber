// Node 隔离浏览器存储与网络，执行真实 session v2 和 Pinia action；不模拟原生密码库。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { test } from 'node:test';
import ts from 'typescript';
import * as vue from 'vue';
import { parse } from '@vue/compiler-sfc';
import { createPinia, defineStore } from 'pinia';

const evaluate = (file, imports, globals = {}) => {
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, {
    exports,
    require: name => {
      assert.ok(name in imports, `Unexpected dependency ${name}`);
      return imports[name];
    },
    Error,
    Date,
    JSON,
    Map,
    Set,
    Promise,
    crypto: webcrypto,
    ...globals,
  });
  return exports;
};
const storage = () => {
  const values = new Map();
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key),
    values,
  };
};

const errorMessages = evaluate('src/lang/locales/zh-cn/errors.ts', {}).default;
const mockLang = {
  t: key =>
    key.split('.').reduce((acc, part) => (acc && typeof acc === 'object' ? acc[part] : undefined), errorMessages) ??
    key,
};

const makeSession = (local = storage(), tab = storage()) => {
  const events = {};
  const session = evaluate(
    'src/utils/session.ts',
    {
      '@/config/website': { default: { key: 'test' } },
      '@/lang': mockLang,
      '@/utils/auth': { setToken() {}, removeToken() {}, removeRefreshToken() {} },
      '@/utils/store': { removeStore() {} },
    },
    {
      localStorage: local,
      sessionStorage: tab,
      window: {
        addEventListener: (name, listener) => {
          events[name] = listener;
        },
      },
    }
  );
  return { session, local, tab, events };
};
const browserResult = (version = 1) => ({
  access_token: `short-${version}`,
  expires_in: 900,
  sessionId: 'session',
  tenantId: '100001',
  remembered: true,
  authenticatedAt: 1700000000,
  absoluteExpiresAt: Math.floor(Date.now() / 1000) + 3600,
  sessionVersion: version,
});

test('v2 不向持久存储写令牌，旧 v1 不能升级，重启不能只凭本地标识登录', () => {
  const local = storage();
  local.setItem(
    'test-auth-session-v1',
    JSON.stringify({ accessToken: 'old-access', refreshToken: 'old-refresh' })
  );
  const { session, tab } = makeSession(local);
  assert.equal(session.getAuthSession(), null);
  assert.equal(local.getItem('test-auth-session-v1'), null);
  const generation = session.beginSessionGeneration();
  session.saveAuthSession(session.createBrowserSession(browserResult(), generation));
  assert.equal(session.getAuthSession().accessToken, 'short-1');
  assert.ok(!JSON.stringify([...local.values]).includes('short-1'));
  assert.ok(!JSON.stringify([...local.values]).includes('refresh'));
  assert.ok(tab.getItem('test-auth-session-v2'));
  assert.equal(makeSession(local).session.getAuthSession(), null);
});

test('generation 变更后旧响应不能恢复账号，跨标签通知不传 Token', () => {
  const first = makeSession();
  const old = first.session.beginSessionGeneration();
  const second = makeSession(first.local);
  second.session.beginSessionGeneration();
  assert.throws(
    () => first.session.saveAuthSession(first.session.createBrowserSession(browserResult(), old)),
    /会话已变更/
  );
  assert.ok(!JSON.stringify([...first.local.values]).includes('short-1'));
});

const makeStore = (overrides = {}, coordinated = true) => {
  const { session, local } = makeSession();
  const calls = { refresh: 0, login: 0, logout: 0, user: 0, routes: 0 };
  const timers = [];
  let queue = Promise.resolve();
  const lock = operation => {
    const next = queue.then(operation);
    queue = next.catch(() => {});
    return next;
  };
  class BusinessError extends Error {
    constructor(code, message) {
      super(message);
      this.code = code;
    }
  }
  const api = {
    getBrowserSessionConfig: async () => ({ data: { data: { enabled: true } } }),
    refreshBrowserSession: async () => {
      calls.refresh++;
      return { data: { data: browserResult(calls.refresh + 1) } };
    },
    loginBrowserSession: async request => {
      calls.login++;
      assert.equal(request.rememberLogin, coordinated);
      return { data: { data: browserResult() } };
    },
    logoutBrowserSession: async () => {
      calls.logout++;
      return { data: { data: { revoked: true } } };
    },
    ...overrides,
  };
  const { useUserStore } = evaluate(
    'src/store/user.ts',
    {
      pinia: { defineStore },
      '@/lang': mockLang,
      '@/api/session': api,
      '@/utils/browserSession': {
        withBrowserSessionLock: lock,
        finishPendingLogout: async () => {
          if (session.logoutIntent() !== 'pending') return;
          await api.logoutBrowserSession();
          session.setLogoutIntent('confirmed');
        },
      },
      '@/utils/session': session,
      '@/api/user': {
        getUserInfo: async () => {
          calls.user++;
          return {
            data: {
              data: {
                user: { id: '1', tenant_id: '100001', status: 1 },
                roles: [],
                permissions: [],
              },
            },
          };
        },
      },
      '@/api/email': {},
      '@/api/system/menu': {
        getRoutes: async groupId => {
          calls.routes++;
          if (overrides.getRoutes) return overrides.getRoutes(groupId);
          return { data: { data: { routes: [], buttons: [] } } };
        },
        getTopMenu: async () => ({ data: { data: [] } }),
      },
      '@/api/resource/file': { resolveResourceLink: async value => value },
      '@/router/menu': {
        normalizeBackendRoutes: overrides.normalizeBackendRoutes || (routes => routes),
      },
      '@/router/dynamic-router': { clearDynamicRoutes() {} },
      '@/config/website': { default: { key: 'test' } },
      '@/utils/store': { setStore() {}, removeStore() {} },
      '@/axios': { BladeBusinessError: BusinessError, setSessionRefreshHandler() {} },
      '@/utils/oidc': { clearOidcLogin() {} },
      './common': { useCommonStore: () => ({ clearLock() {} }) },
      './tags': { useTagsStore: () => ({ resetTags() {} }) },
    },
    {
      navigator: coordinated ? { locks: {} } : {},
      setTimeout: (_callback, delay) => {
        timers.push(delay);
        return 0;
      },
      clearTimeout() {},
      window: { location: { reload() {} } },
    }
  );
  return { user: useUserStore(createPinia()), session, local, calls, BusinessError, timers };
};

test('启动恢复与刷新各自单飞，恢复前不把本地标识当成用户身份', async () => {
  const { user, session, calls } = makeStore();
  assert.equal(user.userInfo, null);
  await Promise.all([user.EnsureSession(), user.EnsureSession()]);
  assert.equal(calls.refresh, 1);
  assert.equal(calls.user, 0);
  assert.equal(session.getAuthSession().authMethod, 'browser');
  await Promise.all([user.RefreshToken(), user.RefreshToken()]);
  assert.equal(calls.refresh, 2);
  assert.equal(session.getAuthSession().sessionVersion, 3);
  user.$dispose();
});

test('退出网络失败清理本地状态，启动不得自动恢复，下一次显式登录先撤销', async () => {
  let failing = true;
  const state = makeStore({
    logoutBrowserSession: async () => {
      if (failing) throw new Error('network lost');
      return { data: { data: { revoked: true } } };
    },
  });
  await state.user.EnsureSession();
  await assert.rejects(state.user.LogOut(), /network lost/);
  assert.equal(state.session.getAuthSession(), null);
  assert.equal(state.session.logoutIntent(), 'pending');
  await state.user.EnsureSession();
  assert.equal(state.calls.refresh, 1);
  failing = false;
  await state.user.LoginByUsername({
    tenantId: '100001',
    username: 'alice',
    password: 'synthetic',
    rememberLogin: true,
  });
  assert.equal(state.session.logoutIntent(), null);
  assert.equal(state.user.userInfo.userId, '1');
  state.user.$dispose();
});

test('无 Web Locks 不自动恢复且普通登录不提交长期选择', async () => {
  const state = makeStore({}, false);
  await state.user.EnsureSession();
  assert.equal(state.calls.refresh, 0);
  await state.user.LoginByUsername({
    tenantId: '100001',
    username: 'alice',
    password: 'synthetic',
    rememberLogin: true,
  });
  assert.equal(state.calls.login, 1);
  state.user.$dispose();
});

test('OIDC 会话及其新标签不调用本地恢复入口', async () => {
  const state = makeStore();
  state.local.setItem('test-auth-session-v2-method', 'oidc');
  await state.user.EnsureSession();
  assert.equal(state.calls.refresh, 0);
  state.user.$dispose();
});

test('到期与暂不可用分别显示，并且均不误恢复授权', async () => {
  let failure;
  const expired = makeStore({
    refreshBrowserSession: async () => {
      throw failure;
    },
  });
  failure = new expired.BusinessError(40001, '会话到期');
  await expired.user.EnsureSession();
  assert.equal(expired.user.sessionNotice, 'expired');
  assert.equal(expired.session.getAuthSession(), null);
  expired.user.$dispose();
  const unavailable = makeStore({
    refreshBrowserSession: async () => {
      throw new Error('network lost');
    },
  });
  await assert.rejects(unavailable.user.EnsureSession(), /会话恢复暂不可用/);
  assert.equal(unavailable.user.sessionNotice, 'unavailable');
  assert.equal(unavailable.session.logoutIntent(), 'pending');
  unavailable.user.$dispose();
});

test('到期末秒不会连续提前刷新', () => {
  const state = makeStore();
  const generation = state.session.beginSessionGeneration();
  const result = browserResult();
  result.absoluteExpiresAt = Math.floor(Date.now() / 1000) + 2;
  result.expires_in = 2;
  state.session.saveAuthSession(state.session.createBrowserSession(result, generation));
  state.user.StartSessionMaintenance();
  assert.equal(state.calls.refresh, 0);
  assert.ok(state.timers.at(-1) > 0 && state.timers.at(-1) <= 2000);
  state.user.$dispose();
});

test('H22: EnsureSession 捕获 StaleSessionError 早退，不破坏并发 CompleteOidcLogin 或跨标签登录', async () => {
  let resolveRefresh;
  const refreshInFlight = new Promise(resolve => {
    resolveRefresh = resolve;
  });
  const state = makeStore({
    refreshBrowserSession: async () => {
      state.calls.refresh++;
      await refreshInFlight;
      return { data: { data: browserResult(2) } };
    },
  });
  const ensurePromise = state.user.EnsureSession();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(state.calls.refresh, 1);

  await state.user.CompleteOidcLogin(
    { access_token: 'oidc-access', expires_in: 300, token_type: 'Bearer', refresh_token: '' },
    '100001',
    'oidc-id-token'
  );
  resolveRefresh();
  await ensurePromise;

  assert.equal(state.session.getAuthSession()?.authMethod, 'oidc');
  assert.equal(state.session.getAuthSession()?.accessToken, 'oidc-access');
  assert.equal(state.session.logoutIntent(), null);
  assert.equal(state.user.sessionNotice, '');
  state.user.$dispose();

  let resolveCrossTab;
  const crossTabInFlight = new Promise(resolve => {
    resolveCrossTab = resolve;
  });
  const crossTab = makeStore({
    refreshBrowserSession: async () => {
      crossTab.calls.refresh++;
      await crossTabInFlight;
      return { data: { data: browserResult(3) } };
    },
  });
  const crossEnsure = crossTab.user.EnsureSession();
  await new Promise(resolve => setImmediate(resolve));
  const newerGeneration = crossTab.session.beginSessionGeneration();
  crossTab.session.saveAuthSession(crossTab.session.createBrowserSession(browserResult(9), newerGeneration));
  resolveCrossTab();
  await crossEnsure;

  assert.equal(crossTab.session.getAuthSession()?.generation, newerGeneration);
  assert.equal(crossTab.session.getAuthSession()?.sessionVersion, 9);
  assert.equal(crossTab.session.logoutIntent(), null);
  assert.equal(crossTab.user.sessionNotice, '');
  crossTab.user.$dispose();
});

test('M24: GetMenu 并发序号守卫阻止慢响应覆盖，并支持 { force: true } 强制刷新', async () => {
  const pending = new Map();
  let version = 0;
  const state = makeStore({
    getRoutes: groupId => {
      const key = `${groupId || 'all'}:${++version}`;
      return new Promise(resolve => {
        pending.set(key, resolve);
      });
    },
  });
  const generation = state.session.beginSessionGeneration();
  state.session.saveAuthSession(state.session.createBrowserSession(browserResult(), generation));

  const slowA = state.user.GetMenu('group-a');
  const fastB = state.user.GetMenu('group-b');
  await new Promise(resolve => setImmediate(resolve));

  pending.get('group-b:2')({
    data: { data: { routes: [{ path: '/b', name: 'B' }], buttons: ['btn_b'] } },
  });
  await fastB;
  assert.equal(state.user.activeTopMenuId, 'group-b');
  assert.deepEqual(JSON.parse(JSON.stringify(state.user.menu)), [{ path: '/b', name: 'B' }]);
  assert.deepEqual(JSON.parse(JSON.stringify(state.user.permission)), { btn_b: true });
  assert.equal(state.user.menusLoaded, true);

  pending.get('group-a:1')({
    data: { data: { routes: [{ path: '/a', name: 'A' }], buttons: ['btn_a'] } },
  });
  const lateResult = await slowA;
  assert.equal(state.user.activeTopMenuId, 'group-b');
  assert.deepEqual(JSON.parse(JSON.stringify(state.user.menu)), [{ path: '/b', name: 'B' }]);
  assert.deepEqual(JSON.parse(JSON.stringify(state.user.permission)), { btn_b: true });
  assert.deepEqual(JSON.parse(JSON.stringify(lateResult)), [{ path: '/b', name: 'B' }]);

  const cachedCount = state.calls.routes;
  await state.user.GetMenu('group-b');
  assert.equal(state.calls.routes, cachedCount);

  const forced = state.user.GetMenu('group-b', { force: true });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(state.calls.routes, cachedCount + 1);
  pending.get('group-b:3')({
    data: { data: { routes: [{ path: '/b-v2', name: 'B2' }], buttons: ['btn_b2'] } },
  });
  await forced;
  assert.deepEqual(JSON.parse(JSON.stringify(state.user.menu)), [{ path: '/b-v2', name: 'B2' }]);
  assert.deepEqual(JSON.parse(JSON.stringify(state.user.permission)), { btn_b2: true });

  const staleForce = state.user.GetMenu('group-b', { force: true });
  await new Promise(resolve => setImmediate(resolve));
  state.session.beginSessionGeneration();
  pending.get('group-b:4')({
    data: { data: { routes: [{ path: '/b-stale', name: 'Stale' }], buttons: ['btn_stale'] } },
  });
  await assert.rejects(staleForce, /会话已变更/);
  assert.deepEqual(JSON.parse(JSON.stringify(state.user.menu)), [{ path: '/b-v2', name: 'B2' }]);
  state.user.$dispose();
});

const evaluateSfcScript = (file, imports, expression) => {
  const source = parse(fs.readFileSync(file, 'utf8')).descriptor.scriptSetup.content.replaceAll(
    'import.meta',
    'importMeta'
  );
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
    JSON,
    Map,
    Set,
    Promise,
    setTimeout,
    clearTimeout,
    importMeta: { env: {} },
  });
};

test('H24: lock 与 user/info 在远程 LogOut 异常且本地无会话时提示并兜底跳转 /login', async () => {
  class MockStaleSessionError extends Error {}
  const runLockScenario = async errorToThrow => {
    let currentSession = { generation: 'g1' };
    const warnings = [];
    const replaces = [];
    const scope = vue.effectScope();
    const lockScript = scope.run(() =>
      evaluateSfcScript(
        'src/page/lock/index.vue',
        {
          vue: { ...vue, onMounted() {}, onBeforeUnmount() {} },
          pinia: { storeToRefs: store => ({ userInfo: vue.ref(store.userInfo), currentTag: vue.ref(null), lockPassword: vue.ref('1234') }) },
          'vue-i18n': { useI18n: () => ({ t: key => key }) },
          'vue-router': { useRouter: () => ({ replace: async path => replaces.push(path), push: async path => replaces.push(path) }) },
          'element-plus': {
            ElMessage: { warning: msg => warnings.push(msg), error() {} },
            ElMessageBox: { confirm: async () => true },
          },
          '@element-plus/icons-vue': { Lock: {}, SwitchButton: {}, Unlock: {}, UserFilled: {} },
          '@/components/auth-layout/main.vue': { default: {} },
          '@/store/common': { useCommonStore: () => ({ clearLock() {} }) },
          '@/store/tags': { useTagsStore: () => ({}) },
          '@/utils/feedback': {
            confirmAction: async () => true,
            showWarningMessage: msg => warnings.push(msg),
            showErrorMessage() {},
          },
          '@/store/user': {
            useUserStore: () => ({
              userInfo: { userName: 'alice' },
              LogOut: async () => {
                currentSession = null;
                throw errorToThrow;
              },
            }),
          },
          '@/utils/session': {
            getAuthSession: () => currentSession,
            StaleSessionError: MockStaleSessionError,
          },
        },
        '({ passwd, unlocking, handleLogout })'
      )
    );
    lockScript.passwd.value = 'secret';
    await lockScript.handleLogout();
    assert.equal(lockScript.passwd.value, '');
    assert.equal(lockScript.unlocking.value, false);
    assert.deepEqual(replaces, ['/login']);
    scope.stop();
    return warnings;
  };

  assert.deepEqual(await runLockScenario(new Error('network lost')), ['logoutUnconfirmed']);
  assert.deepEqual(await runLockScenario(new MockStaleSessionError('stale')), []);

  const runInfoScenario = async errorToThrow => {
    let currentSession = { generation: 'g1' };
    const warnings = [];
    const replaces = [];
    let leaveHook;
    const scope = vue.effectScope();
    const infoScript = scope.run(() =>
      evaluateSfcScript(
        'src/views/user/info.vue',
        {
          vue: { ...vue, onMounted() {}, onBeforeUnmount() {} },
          dayjs: () => ({ format: () => '' }),
          pinia: { storeToRefs: () => ({ language: vue.ref('zh-cn'), setting: vue.ref({ theme: 'light', colorPrimary: '#409eff' }) }) },
          'vue-i18n': { useI18n: () => ({ t: key => key }) },
          'vue-router': {
            onBeforeRouteLeave: fn => {
              leaveHook = fn;
            },
            useRouter: () => ({ replace: async path => replaces.push(path) }),
          },
          '@element-plus/icons-vue': {
            Camera: {},
            Check: {},
            CircleCheck: {},
            CopyDocument: {},
            Lock: {},
            Message: {},
            Monitor: {},
            Setting: {},
            User: {},
          },
          'element-plus': {
            ElForm: {},
            ElMessage: { warning: msg => warnings.push(msg), error() {}, success() {} },
            ElMessageBox: { confirm: async () => true },
          },
          '@/components/app-dialog/main.vue': { default: {} },
          '@/components/brand-mark/main.vue': { default: {} },
          '@/components/detail-section/main.vue': { default: {} },
          '@/components/email-code-form/main.vue': { default: {} },
          '@/components/field-value/main.vue': { default: {} },
          '@/components/inline-hint/main.vue': { default: {} },
          '@/components/status-tag/main.vue': { default: {} },
          '@/utils/feedback': {
            confirmAction: async () => true,
            showWarningMessage: msg => warnings.push(msg),
            showErrorMessage() {},
            showSuccessMessage() {},
            showInfoMessage() {},
          },
          '@/composables/useEmailLoginConfig': {
            useEmailLoginConfig: () => ({ enabled: vue.ref(false), loading: vue.ref(false), failed: vue.ref(false), load: async () => {} }),
          },
          '@/api/email': { getEmailBinding: async () => ({ data: { data: {} } }) },
          '@/api/resource/file': { resolveResourceLink: async v => v, uploadFile: async () => ({}) },
          '@/api/system/user': { getUserInfo: async () => ({ data: { data: {} } }), updatePassword: async () => ({}), updateUserInfo: async () => ({}) },
          '@/store/common': { useCommonStore: () => ({ setSetting() {}, setLanguage() {} }) },
          '@/store/user': {
            useUserStore: () => ({
              roles: [],
              LogOut: async () => {
                currentSession = null;
                throw errorToThrow;
              },
            }),
          },
          '@/utils/session': {
            getAuthSession: () => currentSession,
            StaleSessionError: MockStaleSessionError,
            subscribeAuthSession: () => () => {},
          },
          '@/utils/clipboard': { copyWithToast: async () => {} },
          '@/utils/theme': { applyTheme() {}, primaryColorOptions: [] },
        },
        '({ signingOut, handleSignOut })'
      )
    );
    await infoScript.handleSignOut();
    assert.equal(infoScript.signingOut.value, false);
    assert.deepEqual(replaces, ['/login']);
    assert.equal(await leaveHook(), true);
    scope.stop();
    return warnings;
  };

  assert.deepEqual(await runInfoScenario(new Error('network lost')), ['logoutUnconfirmed']);
  assert.deepEqual(await runInfoScenario(new MockStaleSessionError('stale')), []);
});
