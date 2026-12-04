// Node 隔离浏览器存储与网络，执行真实 session v2 和 Pinia action；不模拟原生密码库。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import { test } from 'node:test';
import ts from 'typescript';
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
  const calls = { refresh: 0, login: 0, logout: 0, user: 0 };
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
      '@/api/system/menu': {},
      '@/api/resource/file': {},
      '@/router/menu': {},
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
