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
      '@/api/resource/file': { resolveResourceLink: async value => value },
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

test('WO-BS: noticeRealtime 在隐藏或离线时暂停并中止连接，恢复可见且联网后重连，stop 清理监听', async () => {
  let connectCount = 0;
  let abortedCount = 0;
  const docListeners = new Map();
  const winListeners = new Map();
  const docState = { visibilityState: 'visible' };
  const navState = { onLine: true };
  let session = { generation: 'g1', tenantId: '100001' };
  const noticeRealtimeCode = fs
    .readFileSync('src/store/noticeRealtime.ts', 'utf8')
    .replaceAll('import.meta.env.VITE_APP_NOTICE_SSE', "'true'");
  const exports = {};
  vm.runInNewContext(
    ts.transpileModule(noticeRealtimeCode, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
    }).outputText,
    {
      exports,
      require: name => {
        const deps = {
          vue,
          pinia: { defineStore },
          '@/axios': { BladeBusinessError: class extends Error {} },
          '@/api/desk/noticeStream': {
            openNoticeStream: async signal => {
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
          },
          '@/utils/session': {
            getAuthSession: () => session,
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
      Promise,
      setTimeout,
      clearTimeout,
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
    }
  );

  const store = exports.useNoticeRealtimeStore(createPinia());
  store.start();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(connectCount, 1);

  docState.visibilityState = 'hidden';
  for (const fn of docListeners.get('visibilitychange') || []) fn();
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
