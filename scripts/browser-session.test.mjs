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

const makeStore = (overrides = {}, coordinated = true, envOverrides = {}) => {
  const { session, local } = makeSession();
  const calls = { refresh: 0, config: 0, login: 0, logout: 0, user: 0, routes: 0, expired: 0 };
  const timers = [];
  const docListeners = new Map();
  const winListeners = new Map();
  let nextTimerId = 1;
  const activeTimers = new Map();
  const docState = { visibilityState: envOverrides.visibilityState ?? 'visible' };
  const navState = {
    ...(coordinated ? { locks: {} } : {}),
    onLine: envOverrides.onLine ?? true,
  };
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
    getBrowserSessionConfig: async () => {
      calls.config++;
      return { data: { data: { enabled: true } } };
    },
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
      '@/api/resource/file': {
        resourceKey: link => (String(link).includes('/blade-resource/attach/content') ? 'k' : null),
        resolveResourceLink: async value => value,
      },
      '@/router/menu': {
        normalizeBackendRoutes: overrides.normalizeBackendRoutes || (routes => routes),
      },
      '@/router/dynamic-router': { clearDynamicRoutes() {} },
      '@/config/website': { default: { key: 'test' } },
      '@/utils/store': { setStore() {}, removeStore() {} },
      '@/axios': {
        BladeBusinessError: BusinessError,
        isSessionAuthRejection: error =>
          error instanceof BusinessError && [401, 40001, 40002].includes(error.code),
        notifySessionExpired: async () => {
          calls.expired++;
        },
        setSessionRefreshHandler() {},
      },
      '@/utils/oidc': { clearOidcLogin() {} },
      '@/utils/oidcStorage': { clearOidcLogin() {} },
      './common': { useCommonStore: () => ({ clearLock() {} }) },
      './tags': { useTagsStore: () => ({ resetTags() {} }) },
    },
    {
      document: {
        get visibilityState() {
          return docState.visibilityState;
        },
        addEventListener: (event, listener) => {
          if (!docListeners.has(event)) docListeners.set(event, new Set());
          docListeners.get(event).add(listener);
        },
      },
      navigator: navState,
      setTimeout: (callback, delay) => {
        const id = nextTimerId++;
        timers.push(delay);
        activeTimers.set(id, callback);
        return id;
      },
      clearTimeout: id => {
        activeTimers.delete(id);
      },
      window: {
        location: { reload() {} },
        addEventListener: (event, listener) => {
          if (!winListeners.has(event)) winListeners.set(event, new Set());
          winListeners.get(event).add(listener);
        },
      },
    }
  );
  return {
    user: useUserStore(createPinia()),
    session,
    local,
    calls,
    BusinessError,
    timers,
    activeTimers,
    docState,
    navState,
    emitDoc: event => {
      for (const listener of docListeners.get(event) || []) listener();
    },
    emitWin: event => {
      for (const listener of winListeners.get(event) || []) listener();
    },
    flushNextTimer: async () => {
      const first = activeTimers.entries().next();
      if (first.done) return false;
      const [id, callback] = first.value;
      activeTimers.delete(id);
      callback();
      await new Promise(resolve => setImmediate(resolve));
      return true;
    },
  };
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
  let failing = true;
  const unavailable = makeStore({
    refreshBrowserSession: async () => {
      unavailable.calls.refresh++;
      if (failing) throw new Error('network lost');
      return { data: { data: browserResult(2) } };
    },
  });
  await assert.rejects(unavailable.user.EnsureSession(), /会话恢复暂不可用/);
  assert.equal(unavailable.user.sessionNotice, 'unavailable');
  assert.equal(unavailable.session.logoutIntent(), null);
  assert.equal(unavailable.calls.refresh, 1);

  failing = false;
  await unavailable.user.EnsureSession();
  assert.equal(unavailable.calls.refresh, 2);
  assert.equal(unavailable.session.getAuthSession()?.authMethod, 'browser');
  assert.equal(unavailable.session.logoutIntent(), null);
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
          '@/components/user-avatar/main.vue': { default: {} },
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
          '@/components/user-avatar/main.vue': { default: {} },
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
          '@/api/resource/file': { resolveResourceLink: async v => v, resourceKey: () => null, uploadFile: async () => ({}) },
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

test('WO-BS: FedLogOut 不写入 logoutIntent，F5 EnsureSession 复用未临期会话不重复轮换', async () => {
  const state = makeStore();
  const generation = state.session.beginSessionGeneration();
  state.session.saveAuthSession(state.session.createBrowserSession(browserResult(1), generation));
  await state.user.FedLogOut();
  assert.equal(state.session.getAuthSession(), null);
  assert.equal(state.session.logoutIntent(), null);
  state.user.$dispose();

  const f5 = makeStore();
  const f5Gen = f5.session.beginSessionGeneration();
  f5.session.saveAuthSession(f5.session.createBrowserSession(browserResult(5), f5Gen));
  await f5.user.EnsureSession();
  assert.equal(f5.calls.config, 0);
  assert.equal(f5.calls.refresh, 0);
  assert.equal(f5.session.getAuthSession()?.sessionVersion, 5);
  f5.user.$dispose();
});

test('WO-BS: RefreshToken 锁内重检新版本跳过重复轮换，瞬态故障保留会话且不触发退避外登出', async () => {
  const coalesced = makeStore();
  coalesced.user.ensureSessionHooks();
  const gen = coalesced.session.beginSessionGeneration();
  const initial = coalesced.session.createBrowserSession(browserResult(1), gen);
  coalesced.session.saveAuthSession(initial);
  const newer = coalesced.session.createBrowserSession(browserResult(2), gen);
  // RefreshToken 同步捕获 initial(version=1) 并在微任务等待锁时，会话已被更新到 version=2。
  const refreshPromise = coalesced.user.RefreshToken();
  coalesced.session.saveAuthSession(newer);
  const res = await refreshPromise;
  assert.equal(coalesced.calls.refresh, 0);
  assert.equal(res.sessionVersion, 2);
  coalesced.user.$dispose();

  const transient = makeStore({
    refreshBrowserSession: async () => {
      transient.calls.refresh++;
      throw new Error('csrf or 503');
    },
  });
  const tGen = transient.session.beginSessionGeneration();
  transient.session.saveAuthSession(transient.session.createBrowserSession(browserResult(1), tGen));
  await assert.rejects(transient.user.RefreshToken(), /csrf or 503/);
  assert.equal(transient.session.getAuthSession()?.sessionVersion, 1);
  assert.equal(transient.session.logoutIntent(), null);
  assert.equal(transient.calls.expired, 0);
  transient.user.$dispose();
});

test('WO-BS: 隐藏或离线暂停 scheduleRefresh，恢复可见且联网后重置退避并续期；明确 401/40001 通知过期', async () => {
  let mode = 'transient';
  const state = makeStore({
    refreshBrowserSession: async () => {
      state.calls.refresh++;
      if (mode === 'transient') throw new state.BusinessError(503, 'service unavailable');
      if (mode === 'rejected') throw new state.BusinessError(40001, 'expired');
      return { data: { data: browserResult(state.calls.refresh + 1) } };
    },
  });
  const gen = state.session.beginSessionGeneration();
  state.session.saveAuthSession(state.session.createBrowserSession(browserResult(1), gen));
  state.user.StartSessionMaintenance();

  state.docState.visibilityState = 'hidden';
  state.emitDoc('visibilitychange');
  assert.equal(state.activeTimers.size, 0);

  state.user.scheduleRefresh();
  assert.equal(state.activeTimers.size, 0);

  state.docState.visibilityState = 'visible';
  state.navState.onLine = false;
  state.user.scheduleRefresh();
  assert.equal(state.activeTimers.size, 0);

  state.navState.onLine = true;
  state.emitWin('online');
  assert.equal(state.activeTimers.size, 1);

  // 触发定时刷新后遇瞬态 503，进入有限退避重试 5s -> 15s -> 30s，不清理会话或通知过期。
  await state.flushNextTimer();
  assert.equal(state.calls.refresh, 1);
  assert.equal(state.timers.at(-1), 5000);
  assert.equal(state.calls.expired, 0);
  assert.ok(state.session.getAuthSession());

  await state.flushNextTimer();
  assert.equal(state.calls.refresh, 2);
  assert.equal(state.timers.at(-1), 15000);

  await state.flushNextTimer();
  assert.equal(state.calls.refresh, 3);
  assert.equal(state.timers.at(-1), 30000);

  await state.flushNextTimer();
  assert.equal(state.calls.refresh, 4);
  assert.equal(state.activeTimers.size, 0);
  assert.equal(state.calls.expired, 0);
  assert.ok(state.session.getAuthSession());

  // 切回可见后重置退避预算，再遇明确 40001 时清理会话并调用 notifySessionExpired。
  mode = 'rejected';
  state.emitDoc('visibilitychange');
  assert.equal(state.activeTimers.size, 1);
  await state.flushNextTimer();
  assert.equal(state.calls.expired, 1);
  assert.equal(state.session.getAuthSession(), null);
  assert.equal(state.session.logoutIntent(), null);
  assert.equal(state.user.sessionNotice, 'expired');
  state.user.$dispose();
});

test('WO-BS: axios 瞬态刷新失败不触发 notifySessionExpired，明确 401/40001/40002 或无会话时才触发', async () => {
  let axiosModule;
  class MockStaleSessionError extends Error {
    constructor() {
      super('stale session');
      this.name = 'StaleSessionError';
    }
  }
  const loadAxios = (sessionRef, refreshBehavior) => {
    const reqInterceptors = [];
    const resInterceptors = [];
    let expiredCalls = 0;
    let requestCalls = 0;
    const mockAxios = {
      defaults: {},
      interceptors: {
        request: { use: onFulfilled => reqInterceptors.push(onFulfilled) },
        response: { use: (onFulfilled, onRejected) => resInterceptors.push({ onFulfilled, onRejected }) },
      },
      isCancel: () => false,
      isAxiosError: err => Boolean(err?.isAxiosError),
      request: async cfg => {
        requestCalls++;
        return { data: { code: 200, data: cfg.url } };
      },
    };
    axiosModule = evaluate(
      'src/axios.ts',
      {
        axios: { default: mockAxios },
        '@/utils/util': { serialize: v => v },
        'element-plus': { ElMessage: { error() {} } },
        '@/config/website': { default: { Authorization: 'Blade-Auth', statusWhiteList: [] } },
        nprogress: { default: { configure() {}, start() {}, done() {} } },
        'nprogress/nprogress.css': {},
        '@/utils/validate': { isURL: () => false },
        '@/config/env': { baseUrl: '/api' },
        '@/lang': mockLang,
        '@/lang/locale': { toAcceptLanguage: l => l },
        '@/utils/session': {
          getAuthSession: () => sessionRef.current,
          isSessionCurrent: gen => sessionRef.current?.generation === gen,
          StaleSessionError: MockStaleSessionError,
        },
      },
      {
        navigator: { locks: {} },
        ReadableStream,
        Blob,
        Response,
      }
    );
    axiosModule.setUnauthorizedHandler(async () => {
      expiredCalls++;
    });
    axiosModule.setSessionRefreshHandler(refreshBehavior);
    return {
      axiosModule,
      req: reqInterceptors[0],
      res: resInterceptors[0],
      getExpiredCalls: () => expiredCalls,
      getRequestCalls: () => requestCalls,
    };
  };

  // 1. isSessionAuthRejection 精准识别 401 / 40001 / 40002
  const sessionRef = {
    current: {
      generation: 'g1',
      tenantId: '100001',
      accessToken: 't1',
      refreshToken: '',
      expiresAt: Date.now() - 1000,
      authMethod: 'browser',
      absoluteExpiresAt: Date.now() + 600000,
    },
  };
  const transientHarness = loadAxios(sessionRef, async () => {
    throw new axiosModule.BladeBusinessError(503, 'upstream unavailable');
  });
  assert.equal(
    transientHarness.axiosModule.isSessionAuthRejection(
      new transientHarness.axiosModule.BladeBusinessError(40001, 'expired')
    ),
    true
  );
  assert.equal(
    transientHarness.axiosModule.isSessionAuthRejection(
      new transientHarness.axiosModule.BladeBusinessError(503, 'busy')
    ),
    false
  );

  // pre-refresh 瞬态失败：保留会话，不调用 notifySessionExpired
  await assert.rejects(
    transientHarness.req({ url: '/demo', headers: new Map(), meta: {} }),
    /upstream unavailable/
  );
  assert.equal(transientHarness.getExpiredCalls(), 0);

  // 40001 响应重试触发 refreshHandler 瞬态失败：保留会话，不调用 notifySessionExpired
  await assert.rejects(
    transientHarness.res.onFulfilled({
      status: 200,
      headers: {},
      config: { url: '/demo', sessionGeneration: 'g1', meta: {} },
      data: { code: 40001, msg: 'expired' },
    }),
    /upstream unavailable/
  );
  assert.equal(transientHarness.getExpiredCalls(), 0);

  // 2. 明确 40001 鉴权拒绝（RefreshToken 清空本地会话）：仍须调用 notifySessionExpired
  const rejectedHarness = loadAxios(sessionRef, async () => {
    sessionRef.current = null;
    throw new axiosModule.BladeBusinessError(40001, 'session expired');
  });
  await assert.rejects(
    rejectedHarness.req({ url: '/demo', headers: new Map(), meta: {} }),
    /session expired/
  );
  assert.equal(rejectedHarness.getExpiredCalls(), 1);

  // 3. 刷新期间跨标签切换到新 generation：抛出 StaleSessionError 且不误登出新会话
  sessionRef.current = {
    generation: 'g1',
    tenantId: '100001',
    accessToken: 't1',
    refreshToken: '',
    expiresAt: Date.now() - 1000,
    authMethod: 'browser',
    absoluteExpiresAt: Date.now() + 600000,
  };
  const switchedHarness = loadAxios(sessionRef, async () => {
    sessionRef.current = { ...sessionRef.current, generation: 'g2' };
    throw new axiosModule.BladeBusinessError(40001, 'old expired');
  });
  await assert.rejects(
    switchedHarness.req({ url: '/demo', headers: new Map(), meta: {} }),
    MockStaleSessionError
  );
  assert.equal(switchedHarness.getExpiredCalls(), 0);
});

test('WO-BS: noticeRealtime 切后台 60s 宽限期后暂停、离线立即暂停，恢复可见且联网后重连，stop 清理监听', async () => {
  let connectCount = 0;
  let abortedCount = 0;
  const docListeners = new Map();
  const winListeners = new Map();
  const docState = { visibilityState: 'visible' };
  const navState = { onLine: true };
  let session = { generation: 'g1', tenantId: '100001', accessToken: 'tok-1' };
  const timers = [];
  let nextTimerId = 1;
  const fakeSetTimeout = (fn, ms) => {
    const entry = { id: nextTimerId++, fn, ms, cleared: false };
    timers.push(entry);
    return entry.id;
  };
  const fakeClearTimeout = id => {
    const entry = timers.find(item => item.id === id);
    if (entry) entry.cleared = true;
  };
  const transpile = file =>
    ts.transpileModule(
      fs.readFileSync(file, 'utf8').replaceAll('import.meta.env.VITE_APP_NOTICE_SSE', "'true'"),
      { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }
    ).outputText;
  const realtimeExports = {};
  const sharedGlobals = {
    ReadableStream,
    AbortController,
    Date,
    JSON,
    Set,
    Map,
    Promise,
    setTimeout: fakeSetTimeout,
    clearTimeout: fakeClearTimeout,
    setInterval: () => 0,
    clearInterval: () => {},
    document: {
      get visibilityState() {
        return docState.visibilityState;
      },
      addEventListener: (event, fn) => {
        if (!docListeners.has(event)) docListeners.set(event, new Set());
        docListeners.get(event).add(fn);
      },
      removeEventListener: (event, fn) => {
        docListeners.get(event)?.delete(fn);
      },
    },
    navigator: navState,
    window: {
      addEventListener: (event, fn) => {
        if (!winListeners.has(event)) winListeners.set(event, new Set());
        winListeners.get(event).add(fn);
      },
      removeEventListener: (event, fn) => {
        winListeners.get(event)?.delete(fn);
      },
    },
  };
  vm.runInNewContext(transpile('src/store/realtime.ts'), {
    exports: realtimeExports,
    ...sharedGlobals,
    require: name => {
      const deps = {
        vue,
        pinia: { defineStore },
        '@/axios': {
          BladeBusinessError: class extends Error {},
          notifySessionExpired: async () => {},
        },
        '@/api/realtime': {
          openRealtimeStream: async signal => {
            connectCount++;
            signal.addEventListener('abort', () => {
              abortedCount++;
            });
            return {
              data: new ReadableStream({ start() {} }),
              headers: { 'content-type': 'text/event-stream' },
            };
          },
        },
        '@/lang': { t: k => k },
        '@/store/inbox': {
          useInboxStore: () => ({
            start() {},
            fetchSummary: async () => {},
            handleRealtimeMessage() {},
            handleRealtimeResolved() {},
          }),
        },
        '@/utils/noticeStream': {
          consumeNoticeFrames: async () => new Promise(() => {}),
          noticeRetryDelay: () => 1000,
          REALTIME_HIDDEN_GRACE_MS: 60000,
          REALTIME_IDLE_TIMEOUT_MS: 65000,
          REALTIME_MAX_RETRY_ATTEMPTS: 6,
          REALTIME_PEER_HEARTBEAT_MS: 20000,
          REALTIME_PEER_TTL_MS: 60000,
          shouldResetRealtimeAttempt: () => false,
        },
        '@/utils/session': {
          getAuthSession: () => session,
          subscribeAuthSession: () => () => {},
        },
      };
      assert.ok(name in deps, `Unexpected dependency ${name}`);
      return deps[name];
    },
  });
  const exports = {};
  vm.runInNewContext(transpile('src/store/noticeRealtime.ts'), {
    exports,
    require: name => {
      if (name === 'pinia') return { defineStore, storeToRefs: vue.toRefs };
      if (name === '@/store/realtime') return realtimeExports;
      throw new Error(`Unexpected dependency ${name}`);
    },
  });

  const pinia = createPinia();
  const store = exports.useNoticeRealtimeStore(pinia);
  store.start();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(connectCount, 1);

  // 切后台进入 60s 宽限期，不立即中断
  docState.visibilityState = 'hidden';
  for (const fn of docListeners.get('visibilitychange') || []) fn();
  assert.equal(abortedCount, 0);
  const graceTimer = timers.find(item => item.ms === 60000 && !item.cleared);
  assert.ok(graceTimer, '应登记 60s 切后台宽限定时器');
  graceTimer.fn();
  assert.equal(store.status, 'paused');
  assert.equal(abortedCount, 1);

  // 隐藏期间手动 retry 也不发起连接
  store.retry();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(connectCount, 1);
  assert.equal(store.status, 'paused');

  // 恢复可见但仍离线时保持 paused
  docState.visibilityState = 'visible';
  navState.onLine = false;
  for (const fn of docListeners.get('visibilitychange') || []) fn();
  assert.equal(connectCount, 1);

  // 恢复联网后自动重连
  navState.onLine = true;
  for (const fn of winListeners.get('online') || []) fn();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(connectCount, 2);

  // offline 事件暂停
  navState.onLine = false;
  for (const fn of winListeners.get('offline') || []) fn();
  assert.equal(store.status, 'paused');
  assert.equal(abortedCount, 2);

  store.stop();
  assert.equal(docListeners.get('visibilitychange')?.size ?? 0, 0);
  assert.equal(winListeners.get('online')?.size ?? 0, 0);
  assert.equal(winListeners.get('offline')?.size ?? 0, 0);
  store.$dispose();
});

test('PERF-FE-02: getBrowserSessionConfig 缓存+在途去重，GetUserInfo 后台解析头像，permission 并行回滚与 inbox 去重/TTL', async () => {
  // 1. session.ts 缓存与在途去重 + clearBrowserSessionConfigCache
  let configCalls = 0;
  let resolveConfig;
  const sessionApi = evaluate(
    'src/api/session.ts',
    {
      '@/axios': {
        default: () => {
          configCalls += 1;
          return new Promise(resolve => {
            resolveConfig = resolve;
          });
        },
      },
    }
  );
  const c1 = sessionApi.getBrowserSessionConfig();
  const c2 = sessionApi.getBrowserSessionConfig();
  assert.equal(configCalls, 1);
  resolveConfig({ data: { data: { enabled: true, rememberedDays: 30, ordinarySeconds: 3600, accessSeconds: 900 } } });
  const [r1, r2] = await Promise.all([c1, c2]);
  assert.equal(r1.data.data.enabled, true);
  assert.equal(r2.data.data.enabled, true);
  await sessionApi.getBrowserSessionConfig();
  assert.equal(configCalls, 1);
  sessionApi.clearBrowserSessionConfigCache();
  const c3 = sessionApi.getBrowserSessionConfig();
  assert.equal(configCalls, 2);
  resolveConfig({ data: { data: { enabled: false, rememberedDays: 30, ordinarySeconds: 3600, accessSeconds: 900 } } });
  assert.equal((await c3).data.data.enabled, false);

  // 2. GetUserInfo 不阻塞等待头像预签名，后台完成后仅当 generation 未变时回写
  let resolveAvatar;
  const avatarPromise = new Promise(resolve => {
    resolveAvatar = resolve;
  });
  const state = makeStore({
    getRoutes: async () => ({ data: { data: { routes: [], buttons: ['old_btn'] } } }),
  });
  const gen1 = state.session.beginSessionGeneration();
  state.session.saveAuthSession(state.session.createBrowserSession(browserResult(1), gen1));

  let fakeTimerId = 1;
  const userWithAvatar = evaluate(
    'src/store/user.ts',
    {
      pinia: { defineStore },
      '@/lang': mockLang,
      '@/api/session': {
        clearBrowserSessionConfigCache: () => sessionApi.clearBrowserSessionConfigCache(),
        getBrowserSessionConfig: async () => ({ data: { data: { enabled: false } } }),
      },
      '@/utils/browserSession': { withBrowserSessionLock: async fn => fn(), finishPendingLogout: async () => {} },
      '@/utils/session': state.session,
      '@/api/user': {
        getUserInfo: async () => ({
          data: {
            data: {
              user: { id: 'u1', tenant_id: '100001', status: 1, avatar: '/blade-resource/attach/content?key=k1' },
              roles: ['user'],
              permissions: ['perm:read'],
            },
          },
        }),
      },
      '@/api/email': {},
      '@/api/system/menu': {
        getRoutes: async () => ({ data: { data: { routes: [{ id: '1', path: '/wel', name: 'Wel' }], buttons: [] } } }),
        getTopMenu: async () => ({ data: { data: [] } }),
      },
      '@/api/resource/file': {
        resourceKey: link => (String(link).includes('/blade-resource/attach/content') ? 'k1' : null),
        resolveResourceLink: async () => avatarPromise,
      },
      '@/router/menu': { normalizeBackendRoutes: routes => routes },
      '@/router/dynamic-router': { clearDynamicRoutes() {} },
      '@/config/website': { default: { key: 'test' } },
      '@/utils/store': { setStore() {}, removeStore() {} },
      '@/axios': {
        BladeBusinessError: state.BusinessError,
        isSessionAuthRejection: () => false,
        notifySessionExpired: async () => {},
        setSessionRefreshHandler() {},
      },
      '@/utils/oidc': { clearOidcLogin() {} },
      '@/utils/oidcStorage': { clearOidcLogin() {} },
      './common': { useCommonStore: () => ({ clearLock() {} }) },
      './tags': { useTagsStore: () => ({ resetTags() {} }) },
    },
    {
      document: { visibilityState: 'visible', addEventListener() {} },
      navigator: { onLine: true },
      setTimeout: () => fakeTimerId++,
      clearTimeout: () => {},
      window: { location: { reload() {} }, addEventListener() {} },
    }
  ).useUserStore(createPinia());

  await Promise.all([userWithAvatar.GetUserInfo(), userWithAvatar.GetMenu()]);
  // GetUserInfo 立即返回且私有头像先写空串（零 401），不被 avatarPromise 阻塞，且不被 GetMenu 空 buttons 覆盖权限
  assert.equal(userWithAvatar.userInfo.avatar, '');
  assert.deepEqual(JSON.parse(JSON.stringify(userWithAvatar.permission)), { 'perm:read': true });

  resolveAvatar('https://cdn.example.com/avatar.png');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(userWithAvatar.userInfo.avatar, 'https://cdn.example.com/avatar.png');
  userWithAvatar.$dispose();

  // 3. permission.ts 并行执行且在部分失败时回滚 userInfo / menuAll / menusLoaded
  let beforeEachGuard;
  const partialStore = vue.reactive({
    hasUserInfo: false,
    menusLoaded: false,
    userInfo: null,
    menu: [],
    menuAll: [],
    permission: {},
    roles: [],
    topMenuGroups: [],
    EnsureSession: async () => {},
    GetUserInfo: async () => {
      throw new Error('userinfo down');
    },
    GetMenu: async () => {
      partialStore.menu = [{ path: '/a' }];
      partialStore.menuAll = [{ path: '/a' }];
      partialStore.menusLoaded = true;
      return partialStore.menu;
    },
    GetTopMenu: async () => [],
  });
  const { setupPermissionGuards } = evaluate('src/permission.ts', {
    nprogress: { default: { configure() {}, start() {}, done() {} } },
    'nprogress/nprogress.css': {},
    '@/store/common': { useCommonStore: () => ({ isMixed: true, isLock: false, setMenuVisible() {}, setSearch() {} }) },
    '@/store/tags': { useTagsStore: () => ({ addTag() {} }) },
    '@/store/user': { useUserStore: () => partialStore },
    '@/utils/auth': { getToken: () => 'tok' },
    '@/router/dynamic-router': { clearDynamicRoutes() {} },
    '@/lang': mockLang,
    '@/utils/workspaceView': { isAdminWorkspace: () => false, isWorkspaceHomePath: () => false, resolveWorkspaceHomeTitle: () => 'Home' },
    '@/views/commerce/settingsNavigation': { isLegacyPaymentSection: () => false, paymentSectionToTab: () => '' },
  });
  setupPermissionGuards(
    {
      $dynamicRouter: { isMenuInstalled: () => false, formatRoutes() {} },
      beforeEach: fn => {
        beforeEachGuard = fn;
      },
      afterEach() {},
      onError() {},
    },
    {}
  );
  const navResult = await beforeEachGuard({ path: '/wel/index', query: {}, hash: '', meta: {}, matched: [] });
  assert.equal(navResult.path, '/500');
  assert.equal(partialStore.menusLoaded, false);
  assert.deepEqual(JSON.parse(JSON.stringify(partialStore.menuAll)), []);
  assert.equal(partialStore.userInfo, null);

  // 4. inbox.ts fetchSummary 在途去重 + 5s TTL + syncSummaryCounts
  let summaryHits = 0;
  let resolveSummary;
  let activeSession = { generation: 'g1', tenantId: '100001' };
  const inboxMod = evaluate('src/store/inbox.ts', {
    vue,
    pinia: { defineStore },
    '@/api/desk/inbox': {
      getMyInboxSummary: async () => {
        summaryHits += 1;
        return new Promise(resolve => {
          resolveSummary = resolve;
        });
      },
      getNotificationPreferences: async () => ({ records: [] }),
      listMyInbox: async () => ({ records: [], total: 0, current: 1, size: 20, unread_count: 0, open_action_count: 0 }),
      markInboxRead: async () => ({ unread_count: 0, open_action_count: 0 }),
      saveNotificationPreference: async () => ({ preference: {} }),
    },
    '@/utils/session': {
      getAuthSession: () => activeSession,
      isSessionCurrent: gen => activeSession?.generation === gen,
      subscribeAuthSession: () => () => {},
    },
  });
  const inboxStore = inboxMod.useInboxStore(createPinia());
  const s1 = inboxStore.fetchSummary(true);
  const s2 = inboxStore.fetchSummary(true);
  assert.equal(summaryHits, 1);
  resolveSummary({ unread_count: 3, open_action_count: 1 });
  await Promise.all([s1, s2]);
  assert.equal(inboxStore.unreadCount, 3);
  assert.equal(inboxStore.openCount, 1);

  // 5s TTL 命中不重发
  await inboxStore.fetchSummary(true);
  assert.equal(summaryHits, 1);

  // syncSummaryCounts 同步计数并刷新 TTL
  inboxStore.syncSummaryCounts({ unread_count: 9, open_action_count: 4 });
  assert.equal(inboxStore.unreadCount, 9);
  assert.equal(inboxStore.openCount, 4);
  await inboxStore.fetchSummary(true);
  assert.equal(summaryHits, 1);

  // resetState 清空 TTL
  inboxStore.resetState();
  const s3 = inboxStore.fetchSummary(true);
  assert.equal(summaryHits, 2);
  resolveSummary({ unread_count: 0, open_action_count: 0 });
  await s3;
  inboxStore.$dispose();
  state.user.$dispose();
});

test('PERF-FE-02: EnsureSession -> LoginByUsername 仅触发 1 次 session/config，LogOut 与 60s TTL 后再刷新', async () => {
  let configHits = 0;
  let now = 1_700_000_000_000;
  class MockDate extends Date {
    static now() {
      return now;
    }
  }
  const { session } = makeSession();
  const realSessionApi = evaluate(
    'src/api/session.ts',
    {
      '@/axios': {
        default: async req => {
          if (req.url === '/blade-auth/session/config') {
            configHits += 1;
            return {
              data: {
                data: { enabled: true, rememberedDays: 30, ordinarySeconds: 3600, accessSeconds: 900 },
              },
            };
          }
          if (req.url === '/blade-auth/session/csrf') {
            return { data: { data: { csrfToken: 'csrf-1' } } };
          }
          if (req.url === '/blade-auth/session/refresh') {
            throw new BusinessError(401, 'no session');
          }
          if (req.url === '/blade-auth/session/login') {
            return { data: { data: browserResult(1) } };
          }
          if (req.url === '/blade-auth/session/logout') {
            return { data: { data: { revoked: true } } };
          }
          throw new Error(`Unexpected url ${req.url}`);
        },
      },
    },
    { Date: MockDate }
  );
  class BusinessError extends Error {
    constructor(code, message) {
      super(message);
      this.code = code;
    }
  }
  let queue = Promise.resolve();
  const lock = op => {
    const next = queue.then(op);
    queue = next.catch(() => {});
    return next;
  };
  let timerId = 1;
  const store = evaluate(
    'src/store/user.ts',
    {
      pinia: { defineStore },
      '@/lang': mockLang,
      '@/api/session': realSessionApi,
      '@/utils/browserSession': {
        withBrowserSessionLock: lock,
        finishPendingLogout: async () => {
          if (session.logoutIntent() !== 'pending') return;
          await realSessionApi.logoutBrowserSession();
          session.setLogoutIntent('confirmed');
        },
      },
      '@/utils/session': session,
      '@/api/user': {
        getUserInfo: async () => ({
          data: {
            data: {
              user: { id: 'u1', tenant_id: '100001', status: 1, avatar: 'https://cdn.example.com/pub.png' },
              roles: ['user'],
              permissions: [],
            },
          },
        }),
      },
      '@/api/email': {},
      '@/api/system/menu': {
        getRoutes: async () => ({ data: { data: { routes: [], buttons: [] } } }),
        getTopMenu: async () => ({ data: { data: [] } }),
      },
      '@/api/resource/file': {
        resourceKey: () => null,
        resolveResourceLink: async () => {
          throw new Error('非私有头像不应调用 resolveResourceLink');
        },
      },
      '@/router/menu': { normalizeBackendRoutes: routes => routes },
      '@/router/dynamic-router': { clearDynamicRoutes() {} },
      '@/config/website': { default: { key: 'test' } },
      '@/utils/store': { setStore() {}, removeStore() {} },
      '@/axios': {
        BladeBusinessError: BusinessError,
        isSessionAuthRejection: error => error instanceof BusinessError && error.code === 401,
        notifySessionExpired: async () => {},
        setSessionRefreshHandler() {},
      },
      '@/utils/oidc': { clearOidcLogin() {} },
      '@/utils/oidcStorage': { clearOidcLogin() {} },
      './common': { useCommonStore: () => ({ clearLock() {} }) },
      './tags': { useTagsStore: () => ({ resetTags() {} }) },
    },
    {
      Date: MockDate,
      document: { visibilityState: 'visible', addEventListener() {} },
      navigator: { locks: {}, onLine: true },
      setTimeout: () => timerId++,
      clearTimeout: () => {},
      window: { location: { reload() {} }, addEventListener() {} },
    }
  ).useUserStore(createPinia());

  await store.EnsureSession();
  await store.LoginByUsername({ tenantId: '100001', username: 'alice', password: 'secret' });
  assert.equal(configHits, 1, 'EnsureSession + LoginByUsername 合计仅请求 1 次 session/config');
  assert.equal(store.userInfo.avatar, 'https://cdn.example.com/pub.png');

  // 超过 60s TTL 后再拉取才重发
  now += 61_000;
  await realSessionApi.getBrowserSessionConfig();
  assert.equal(configHits, 2);

  // 显式 LogOut 清理配置缓存
  await store.LogOut();
  await realSessionApi.getBrowserSessionConfig();
  assert.equal(configHits, 3);
  store.$dispose();
});

test('PERF-FE-02: mix 模式 permission 预取与 top-menu.vue 挂载仅触发 1 次 /top-menu；并发 GetMenu 失败回滚后晚到 GetUserInfo 不倒写', async () => {
  let topMenuHits = 0;
  let resolveTopMenu;
  let rejectRoutes;
  let resolveUserInfo;
  const { session } = makeSession();
  const gen = session.beginSessionGeneration();
  session.saveAuthSession(session.createBrowserSession(browserResult(1), gen));

  let timerId = 1;
  const userStore = evaluate(
    'src/store/user.ts',
    {
      pinia: { defineStore },
      '@/lang': mockLang,
      '@/api/session': {
        clearBrowserSessionConfigCache() {},
        getBrowserSessionConfig: async () => ({ data: { data: { enabled: false } } }),
      },
      '@/utils/browserSession': { withBrowserSessionLock: async fn => fn(), finishPendingLogout: async () => {} },
      '@/utils/session': session,
      '@/api/user': {
        getUserInfo: () =>
          new Promise(resolve => {
            resolveUserInfo = resolve;
          }),
      },
      '@/api/email': {},
      '@/api/system/menu': {
        getRoutes: () =>
          new Promise((_resolve, reject) => {
            rejectRoutes = reject;
          }),
        getTopMenu: () => {
          topMenuHits += 1;
          return new Promise(resolve => {
            resolveTopMenu = resolve;
          });
        },
      },
      '@/api/resource/file': {
        resourceKey: () => null,
        resolveResourceLink: async v => v,
      },
      '@/router/menu': { normalizeBackendRoutes: routes => routes },
      '@/router/dynamic-router': { clearDynamicRoutes() {} },
      '@/config/website': { default: { key: 'test' } },
      '@/utils/store': { setStore() {}, removeStore() {} },
      '@/axios': {
        BladeBusinessError: class extends Error {},
        isSessionAuthRejection: () => false,
        notifySessionExpired: async () => {},
        setSessionRefreshHandler() {},
      },
      '@/utils/oidc': { clearOidcLogin() {} },
      '@/utils/oidcStorage': { clearOidcLogin() {} },
      './common': { useCommonStore: () => ({ clearLock() {} }) },
      './tags': { useTagsStore: () => ({ resetTags() {} }) },
    },
    {
      document: { visibilityState: 'visible', addEventListener() {} },
      navigator: { onLine: true },
      setTimeout: () => timerId++,
      clearTimeout: () => {},
      window: { location: { reload() {} }, addEventListener() {} },
    }
  ).useUserStore(createPinia());

  let beforeEachGuard;
  const { setupPermissionGuards } = evaluate('src/permission.ts', {
    nprogress: { default: { configure() {}, start() {}, done() {} } },
    'nprogress/nprogress.css': {},
    '@/store/common': { useCommonStore: () => ({ isMixed: true, isLock: false, setMenuVisible() {}, setSearch() {} }) },
    '@/store/tags': { useTagsStore: () => ({ addTag() {} }) },
    '@/store/user': { useUserStore: () => userStore },
    '@/utils/auth': { getToken: () => 'tok' },
    '@/router/dynamic-router': { clearDynamicRoutes() {} },
    '@/lang': mockLang,
    '@/utils/workspaceView': { isAdminWorkspace: () => false, isWorkspaceHomePath: () => false, resolveWorkspaceHomeTitle: () => 'Home' },
    '@/views/commerce/settingsNavigation': { isLegacyPaymentSection: () => false, paymentSectionToTab: () => '' },
  });
  setupPermissionGuards(
    {
      $dynamicRouter: { isMenuInstalled: () => false, formatRoutes() {} },
      beforeEach: fn => {
        beforeEachGuard = fn;
      },
      afterEach() {},
      onError() {},
    },
    {}
  );

  // 1. permission 预取与并发 GetTopMenu 仅发 1 次，且空列表后置 topMenuLoaded=true 不再重复请求
  const navPromise = beforeEachGuard({ path: '/wel/index', query: {}, hash: '', meta: {}, matched: [] });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(topMenuHits, 1);

  const topMenuScript = parse(fs.readFileSync('src/page/index/top/top-menu.vue', 'utf8')).descriptor
    .scriptSetup.content;
  const topMenuCode = ts.transpileModule(topMenuScript, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const mountedCallbacks = [];
  const topMenuScope = vue.effectScope();
  topMenuScope.run(() =>
    vm.runInNewContext(topMenuCode, {
      exports: {},
      require: name => {
        const deps = {
          vue: {
            ...vue,
            onMounted: cb => mountedCallbacks.push(cb),
            onBeforeUnmount() {},
          },
          'vue-i18n': { useI18n: () => ({ t: k => k, te: () => false }) },
          pinia: { storeToRefs: s => vue.toRefs(s) },
          'vue-router': {
            useRouter: () => ({ push: async () => {}, $dynamicRouter: { formatRoutes() {} } }),
            useRoute: () => vue.reactive({ path: '/wel/index' }),
          },
          '@element-plus/icons-vue': { ArrowLeft: {}, ArrowRight: {}, Menu: {} },
          'element-plus': { ElMessage: { error() {} } },
          '@/composables/useNavHoverPill': {
            useNavHoverPill: () => ({
              pillClasses: vue.ref({}),
              pillStyle: vue.ref({}),
              hidePill() {},
              bindScrollHide() {},
            }),
          },
          '@/router/menu': { isElementMenuIcon: () => false, resolveMenuIcon: () => 'Menu' },
          '@/router/menuIcons': { resolveElementMenuIcon: () => undefined },
          '@/store/user': { useUserStore: () => userStore },
          '@/config/website': { default: { firstPage: { path: '/wel/index' } } },
        };
        assert.ok(name in deps, `Unexpected dependency ${name}`);
        return deps[name];
      },
      Error,
      Set,
      Promise,
      window: { addEventListener() {}, removeEventListener() {} },
    })
  );
  mountedCallbacks.forEach(cb => cb());
  assert.equal(topMenuHits, 1, '在途复用：top-menu.vue onMounted 不发第二次 /top-menu');

  resolveTopMenu({ data: { data: [] } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(userStore.topMenuLoaded, true);
  await userStore.GetTopMenu();
  assert.equal(topMenuHits, 1, 'topMenuLoaded=true 时缓存命中，哪怕为空数组也不重发');

  // 2. 并发 GetMenu 先失败触发 resetAuthBootstrapState()，随后晚到 GetUserInfo 不得倒写 store
  rejectRoutes(new Error('menu down'));
  const navResult = await navPromise;
  assert.equal(navResult.path, '/500');
  assert.equal(userStore.topMenuLoaded, false);

  resolveUserInfo({
    data: {
      data: {
        user: { id: 'u-late', tenant_id: '100001', status: 1, avatar: 'https://cdn.example.com/a.png' },
        roles: ['admin'],
        permissions: ['system:user:view'],
      },
    },
  });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(userStore.userInfo, null, '晚到 GetUserInfo 响应不得在回滚后倒写 userInfo');
  assert.deepEqual(JSON.parse(JSON.stringify(userStore.roles)), []);
  assert.deepEqual(JSON.parse(JSON.stringify(userStore.permission)), {});

  topMenuScope.stop();
  userStore.$dispose();
});

test('PERF-FE-02: user-actions.vue 头像加载失败降级展示 user-avatar 并在 avatarUrl 变更时重置错误态', async () => {
  const userActionsDesc = parse(fs.readFileSync('src/page/index/user-actions.vue', 'utf8')).descriptor;
  assert.equal(userActionsDesc.template.content.includes('<user-avatar'), true);
  assert.equal(userActionsDesc.template.content.includes(':src="avatarUrl"'), true);
  assert.equal(userActionsDesc.template.content.includes(':load-error="avatarLoadError"'), true);
  assert.equal(userActionsDesc.template.content.includes('@error="handleAvatarError"'), true);

  const actionCode = ts.transpileModule(userActionsDesc.scriptSetup.content, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const store = vue.reactive({
    userInfo: { userName: 'Alice', avatar: 'https://cdn.example.com/broken.png' },
    rawAvatar: '',
    isAdmin: false,
    permission: {},
    menuAll: [],
    token: 't',
    tenantId: '100001',
    refreshAvatarLink: async () => '',
  });
  const myAssetStoreStub = vue.reactive({
    account: null,
    loading: false,
    failed: false,
    isFrozen: false,
    isUnopened: false,
    displayAmount: '—',
    startRealtimeSync() {},
    stopRealtimeSync() {},
    ensureLoaded: async () => null,
    refresh: async () => null,
    syncFromAccount() {},
    reset() {},
  });
  const scope = vue.effectScope();
  const state = scope.run(() =>
    vm.runInNewContext(`${actionCode}\n({ avatarUrl, avatarLoadError, handleAvatarError })`, {
      exports: {},
      require: name => {
        const deps = {
          vue,
          pinia: { storeToRefs: s => vue.toRefs(s) },
          'vue-i18n': { useI18n: () => ({ t: k => k }) },
          'vue-router': { useRouter: () => ({ push: async () => {}, replace: async () => {} }) },
          '@element-plus/icons-vue': {
            ArrowDown: {},
            ArrowRight: {},
            CircleClose: {},
            DataBoard: {},
            House: {},
            Moon: {},
            Plus: {},
            Search: {},
            Sunny: {},
            SwitchButton: {},
            Tickets: {},
            User: {},
            Wallet: {},
          },
          '@/utils/feedback': { confirmAction: async () => false, showWarningMessage() {} },
          '@/utils/session': { getAuthSession: () => null, StaleSessionError: class extends Error {} },
          '@/utils/rememberLogin': { clearRememberLoginPreference() {} },
          '@/utils/theme': { applyTheme() {}, resolveThemeMode: () => 'light' },
          '@/utils/workspaceView': {
            collectAuthorizedRoutePaths: () => new Set(),
            hasExactPermission: () => false,
            isAdminWorkspace: () => false,
            resolveWorkspaceHomeMeta: () => ({ icon: 'House' }),
            resolveWorkspaceHomeTitle: () => 'Home',
            shouldShowNavBalance: () => false,
            WORKSPACE_HOME_PATH: '/wel/index',
          },
          '@/store/common': {
            useCommonStore: () =>
              vue.reactive({
                setting: { search: false, lock: false, debug: false, theme: 'light' },
                layoutMode: 'mix',
                isCollapse: false,
                isMobile: false,
              }),
          },
          '@/store/myAsset': { useMyAssetStore: () => myAssetStoreStub },
          '@/store/user': { useUserStore: () => store },
          '@/components/user-avatar/main.vue': { default: {} },
          '@/components/status-tag/main.vue': { default: {} },
          './top/top-inbox.vue': { default: {} },
          './top/top-lang.vue': { default: {} },
          './top/top-lock.vue': { default: {} },
          './top/top-logs.vue': { default: {} },
          './setting.vue': { default: {} },
        };
        assert.ok(name in deps, `Unexpected dependency ${name}`);
        return deps[name];
      },
      defineProps: () => ({ placement: 'header' }),
      withDefaults: v => v,
    })
  );
  await state.handleAvatarError();
  assert.equal(state.avatarLoadError.value, true);
  store.userInfo = { userName: 'Alice', avatar: 'https://cdn.example.com/next.png' };
  await vue.nextTick();
  assert.equal(state.avatarLoadError.value, false);
  scope.stop();
});

test('PERF-FE-02: noticeRealtime resync 强制绕过 5s TTL，晚到旧 fetchSummary 不覆盖 syncSummaryCounts 与 markRead 新计数', async () => {
  const summaryResolvers = [];
  let summaryHits = 0;
  let frameHandler;
  const activeSession = { generation: 'g1', tenantId: '100001' };
  const inboxMod = evaluate('src/store/inbox.ts', {
    vue,
    pinia: { defineStore },
    '@/api/desk/inbox': {
      getMyInboxSummary: () => {
        summaryHits += 1;
        return new Promise(resolve => {
          summaryResolvers.push(resolve);
        });
      },
      getNotificationPreferences: async () => ({ records: [] }),
      listMyInbox: async () => ({
        records: [],
        total: 0,
        current: 1,
        size: 20,
        unread_count: 5,
        open_action_count: 2,
      }),
      markInboxRead: async () => ({ unread_count: 2, open_action_count: 1 }),
      saveNotificationPreference: async () => ({ preference: {} }),
    },
    '@/utils/session': {
      getAuthSession: () => activeSession,
      isSessionCurrent: gen => activeSession.generation === gen,
      subscribeAuthSession: () => () => {},
    },
  });
  const inboxStore = inboxMod.useInboxStore(createPinia());

  const coreRealtimeExports = {};
  vm.runInNewContext(
    ts.transpileModule(
      fs
        .readFileSync('src/store/realtime.ts', 'utf8')
        .replaceAll('import.meta.env.VITE_APP_NOTICE_SSE', "'true'"),
      { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }
    ).outputText,
    {
      exports: coreRealtimeExports,
      require: name => {
        const deps = {
          vue,
          pinia: { defineStore },
          '@/axios': {
            BladeBusinessError: class extends Error {},
            notifySessionExpired: async () => {},
          },
          '@/api/realtime': {
            openRealtimeStream: async () => ({
              data: new ReadableStream({ start() {} }),
              headers: { 'content-type': 'text/event-stream' },
            }),
          },
          '@/lang': { t: k => k },
          '@/store/inbox': { useInboxStore: () => inboxStore },
          '@/utils/noticeStream': {
            consumeNoticeFrames: async (_stream, _signal, onFrame) => {
              frameHandler = onFrame;
              await new Promise(() => {});
            },
            noticeRetryDelay: () => 1000,
            REALTIME_HIDDEN_GRACE_MS: 60000,
            REALTIME_IDLE_TIMEOUT_MS: 65000,
            REALTIME_MAX_RETRY_ATTEMPTS: 6,
            REALTIME_PEER_HEARTBEAT_MS: 20000,
            REALTIME_PEER_TTL_MS: 60000,
            shouldResetRealtimeAttempt: () => false,
          },
          '@/utils/session': {
            getAuthSession: () => activeSession,
            subscribeAuthSession: () => () => {},
          },
        };
        assert.ok(name in deps, `Unexpected dependency ${name}`);
        return deps[name];
      },
      ReadableStream,
      AbortController,
      Date,
      JSON,
      Set,
      Map,
      Promise,
      setTimeout,
      clearTimeout,
      setInterval: () => 0,
      clearInterval: () => {},
    }
  );
  const realtimeExports = {};
  vm.runInNewContext(
    ts.transpileModule(fs.readFileSync('src/store/noticeRealtime.ts', 'utf8'), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
    }).outputText,
    {
      exports: realtimeExports,
      require: name => {
        if (name === 'pinia') return { defineStore, storeToRefs: vue.toRefs };
        if (name === '@/store/realtime') return coreRealtimeExports;
        throw new Error(`Unexpected dependency ${name}`);
      },
    }
  );

  const realtime = realtimeExports.useNoticeRealtimeStore(createPinia());
  realtime.start();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(summaryHits, 1);

  // 1. 第一次 fetchSummary 在途时 syncSummaryCounts 落地新计数，晚到旧响应不得覆盖
  inboxStore.syncSummaryCounts({ unread_count: 8, open_action_count: 3 });
  assert.equal(inboxStore.unreadCount, 8);
  assert.equal(inboxStore.openCount, 3);
  summaryResolvers[0]({ unread_count: 99, open_action_count: 99 });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(inboxStore.unreadCount, 8);
  assert.equal(inboxStore.openCount, 3);

  // 2. 紧接着 5s TTL 内收到 SSE resync 帧，必须强制绕过 TTL 触发新请求
  frameHandler({ event: 'resync', data: '{}' });
  assert.equal(summaryHits, 2, 'resync 必须绕过 5s TTL 触发新的 summary 拉取');

  // 3. 在第 2 次 fetchSummary 在途期间执行 markRead，晚到旧 fetchSummary 不得覆盖 markRead 结果
  await inboxStore.markRead('msg-1');
  assert.equal(inboxStore.unreadCount, 2);
  assert.equal(inboxStore.openCount, 1);
  summaryResolvers[1]({ unread_count: 77, open_action_count: 66 });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(inboxStore.unreadCount, 2);
  assert.equal(inboxStore.openCount, 1);

  // 4. 5s TTL 内非强制 fetchSummary 仍命中本地最新计数，不发旧请求
  await inboxStore.fetchSummary(true);
  assert.equal(summaryHits, 2);

  // 5. 在途 fetchSummary 被 syncSummaryCounts 打断时 summaryLoading 必须复位为 false，且缺省字段不得覆盖为 0
  const pending3 = inboxStore.fetchSummary(true, { force: true });
  assert.equal(summaryHits, 3);
  assert.equal(inboxStore.summaryLoading, true);
  inboxStore.syncSummaryCounts({ unread_count: 6 });
  assert.equal(inboxStore.summaryLoading, false);
  assert.equal(inboxStore.unreadCount, 6);
  assert.equal(inboxStore.openCount, 1);
  summaryResolvers[2]({ unread_count: 88, open_action_count: 88 });
  await pending3;
  assert.equal(inboxStore.unreadCount, 6);
  assert.equal(inboxStore.openCount, 1);

  realtime.stop();
  inboxStore.$dispose();
});

test('PERF-FE-02: topmenu.vue 强制刷新穿透缓存；GetTopMenu 异常守卫与失败复位 topMenuLoaded', async () => {
  const topmenuSource = fs.readFileSync('src/views/system/topmenu.vue', 'utf8');
  assert.equal(
    /syncTopNavigation[\s\S]*?await\s+userStore\.GetTopMenu\(\{\s*force:\s*true\s*\}\)/.test(topmenuSource),
    true,
    'topmenu.vue syncTopNavigation 必须传 { force: true } 穿透 topMenuLoaded 缓存'
  );

  const pendingTopMenu = [];
  let topMenuCalls = 0;
  const { session } = makeSession();
  const gen = session.beginSessionGeneration();
  session.saveAuthSession(session.createBrowserSession(browserResult(1), gen));

  let timerId = 1;
  const userStore = evaluate(
    'src/store/user.ts',
    {
      pinia: { defineStore },
      '@/lang': mockLang,
      '@/api/session': {
        clearBrowserSessionConfigCache() {},
        getBrowserSessionConfig: async () => ({ data: { data: { enabled: false } } }),
      },
      '@/utils/browserSession': { withBrowserSessionLock: async fn => fn(), finishPendingLogout: async () => {} },
      '@/utils/session': session,
      '@/api/user': { getUserInfo: async () => ({ data: { data: { user: {}, roles: [], permissions: [] } } }) },
      '@/api/email': {},
      '@/api/system/menu': {
        getRoutes: async () => ({ data: { data: { routes: [], buttons: [] } } }),
        getTopMenu: () => {
          topMenuCalls += 1;
          return new Promise((resolve, reject) => {
            pendingTopMenu.push({ resolve, reject });
          });
        },
      },
      '@/api/resource/file': { resourceKey: () => null, resolveResourceLink: async v => v },
      '@/router/menu': { normalizeBackendRoutes: routes => routes },
      '@/router/dynamic-router': { clearDynamicRoutes() {} },
      '@/config/website': { default: { key: 'test' } },
      '@/utils/store': { setStore() {}, removeStore() {} },
      '@/axios': {
        BladeBusinessError: class extends Error {},
        isSessionAuthRejection: () => false,
        notifySessionExpired: async () => {},
        setSessionRefreshHandler() {},
      },
      '@/utils/oidc': { clearOidcLogin() {} },
      '@/utils/oidcStorage': { clearOidcLogin() {} },
      './common': { useCommonStore: () => ({ clearLock() {} }) },
      './tags': { useTagsStore: () => ({ resetTags() {} }) },
    },
    {
      document: { visibilityState: 'visible', addEventListener() {} },
      navigator: { onLine: true },
      setTimeout: () => timerId++,
      clearTimeout: () => {},
      window: { location: { reload() {} }, addEventListener() {} },
    }
  ).useUserStore(createPinia());

  // 1. 并发发起第 1 次与第 2 次（force: true）GetTopMenu；第 2 次先成功设置分组并选中，第 1 次晚到失败不得清空现有状态
  const req1 = userStore.GetTopMenu();
  const req2 = userStore.GetTopMenu({ force: true });
  assert.equal(topMenuCalls, 2);
  pendingTopMenu[1].resolve({ data: { data: [{ id: 'tm-1', name: '工作台' }] } });
  await req2;
  userStore.activeTopMenuId = 'tm-1';
  assert.equal(userStore.topMenuLoaded, true);

  pendingTopMenu[0].reject(new Error('stale topmenu fail'));
  await assert.rejects(req1, err => err instanceof session.StaleSessionError);
  assert.deepEqual(JSON.parse(JSON.stringify(userStore.topMenuGroups)), [{ id: 'tm-1', name: '工作台' }]);
  assert.equal(userStore.activeTopMenuId, 'tm-1');
  assert.equal(userStore.topMenuLoaded, true);

  // 2. GetTopMenu({ force: true }) 网络报错时必须复位 topMenuLoaded=false，后续普通 GetTopMenu() 可重新恢复
  const req3 = userStore.GetTopMenu({ force: true });
  assert.equal(topMenuCalls, 3);
  pendingTopMenu[2].reject(new Error('network fail'));
  await req3;
  assert.deepEqual(JSON.parse(JSON.stringify(userStore.topMenuGroups)), []);
  assert.equal(userStore.topMenuLoaded, false);

  const req4 = userStore.GetTopMenu();
  assert.equal(topMenuCalls, 4);
  pendingTopMenu[3].resolve({ data: { data: [{ id: 'tm-2', name: '系统管理' }] } });
  await req4;
  assert.equal(userStore.topMenuLoaded, true);
  assert.deepEqual(JSON.parse(JSON.stringify(userStore.topMenuGroups)), [{ id: 'tm-2', name: '系统管理' }]);
  userStore.$dispose();
});
