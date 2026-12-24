// REQ-2026-061 导航栏余额展示与全站余额实时同步专项单测（覆盖 FE-01~FE-04 全链路与反向同步回归）
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { createPinia, setActivePinia } from 'pinia';
import { compileScript, parse } from '@vue/compiler-sfc';
import ts from 'typescript';
import * as vue from 'vue';

const read = file => fs.readFileSync(file, 'utf8');

const flush = async (ticks = 6) => {
  for (let i = 0; i < ticks; i += 1) {
    await Promise.resolve();
    await new Promise(resolve => setImmediate(resolve));
  }
};

const evaluateTs = (file, modules = {}, globals = {}) => {
  const code = ts.transpileModule(read(file), {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
    },
    fileName: file,
  }).outputText;
  const mod = { exports: {} };
  vm.runInNewContext(code, {
    exports: mod.exports,
    module: mod,
    require: name => {
      if (Object.hasOwn(modules, name)) return modules[name];
      throw new Error(`Unexpected dependency ${name} in ${file}`);
    },
    URL,
    URLSearchParams,
    Map,
    Set,
    Promise,
    Date,
    Math,
    JSON,
    Object,
    Array,
    Number,
    String,
    Boolean,
    RegExp,
    Error,
    BigInt,
    atob: str => Buffer.from(str, 'base64').toString('binary'),
    setTimeout,
    clearTimeout,
    ...globals,
  });
  return mod.exports;
};

const makeJwt = payload => {
  const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.sig`;
};

const createStorageSpy = () => {
  const writes = [];
  const data = new Map();
  return {
    writes,
    getItem: key => (data.has(key) ? data.get(key) : null),
    setItem: (key, val) => {
      writes.push({ key, val });
      data.set(key, String(val));
    },
    removeItem: key => {
      data.delete(key);
    },
    clear: () => data.clear(),
  };
};

const createMyAssetHarness = ({
  session = {
    generation: 'gen-1',
    tenantId: '000000',
    accessToken: makeJwt({ user_id: 'u-100' }),
    refreshToken: '',
    expiresAt: Date.now() + 3_600_000,
  },
  permission = { 'commerce:me:assets': true },
  menuAll = [{ path: '/commerce/my-assets', name: '我的余额' }],
  userInfo = { userId: 'u-100' },
  getMyAssetImpl = async () => ({ id: 'acc-1', available: '12850', status: 1 }),
  nowFn = () => 1_700_000_000_000,
} = {}) => {
  const pinia = createPinia();
  setActivePinia(pinia);

  let currentSession = session;
  const sessionListeners = new Set();
  const realtimeListeners = new Map();
  const assetCalls = [];
  const localStorageSpy = createStorageSpy();
  const sessionStorageSpy = createStorageSpy();

  class MockDate extends Date {
    static now() {
      return nowFn();
    }
  }

  const userStore = {
    permission,
    menuAll,
    userInfo,
  };

  const realtimeStore = {
    onEvent(eventName, listener) {
      let bucket = realtimeListeners.get(eventName);
      if (!bucket) {
        bucket = new Set();
        realtimeListeners.set(eventName, bucket);
      }
      bucket.add(listener);
      return () => {
        bucket.delete(listener);
        if (bucket.size === 0) realtimeListeners.delete(eventName);
      };
    },
  };

  const moneyMod = evaluateTs('src/utils/money.ts');
  const workspaceViewMod = evaluateTs('src/utils/workspaceView.ts', {
    '@/lang': {
      messages: { 'zh-cn': { route: { dashboard: '首页', workspace: '工作台' } } },
      t: k => k,
      workspaceHomeKeywords: ['首页', '工作台'],
    },
  });

  const myAssetMod = evaluateTs(
    'src/store/myAsset.ts',
    {
      vue,
      pinia: { defineStore: (awaitPiniaId, setup) => () => {
        // 每次 harness 单例缓存，真实贴近 Pinia store 行为
        if (!myAssetMod.__instance) {
          const scope = vue.effectScope();
          myAssetMod.__scope = scope;
          myAssetMod.__instance = scope.run(() => setup());
        }
        return myAssetMod.__instance;
      } },
      '@/api/commerce/selfService': {
        getMyAsset: (...args) => {
          assetCalls.push(args);
          return getMyAssetImpl(...args);
        },
      },
      '@/store/realtime': { useRealtimeStore: () => realtimeStore },
      '@/store/user': { useUserStore: () => userStore },
      '@/utils/money': moneyMod,
      '@/utils/session': {
        getAuthSession: () => currentSession,
        isSessionCurrent: generation => Boolean(currentSession && currentSession.generation === generation),
        subscribeAuthSession: listener => {
          sessionListeners.add(listener);
          return () => sessionListeners.delete(listener);
        },
      },
      '@/utils/workspaceView': workspaceViewMod,
    },
    {
      Date: MockDate,
      localStorage: localStorageSpy,
      sessionStorage: sessionStorageSpy,
    }
  );

  const store = myAssetMod.useMyAssetStore();

  return {
    store,
    userStore,
    assetCalls,
    localStorageSpy,
    sessionStorageSpy,
    setSession(next) {
      currentSession = next;
      for (const listener of [...sessionListeners]) listener(next, false);
    },
    emitRealtime(eventName, payload) {
      const bucket = realtimeListeners.get(eventName);
      if (!bucket) return;
      for (const listener of [...bucket]) listener(payload, { event: eventName });
    },
    realtimeListenerCount(eventName) {
      return realtimeListeners.get(eventName)?.size ?? 0;
    },
    sessionListenerCount() {
      return sessionListeners.size;
    },
    dispose() {
      store.stopRealtimeSync();
      myAssetMod.__scope?.stop();
    },
  };
};

test('FE-01: src/utils/money.ts 与 src/views/commerce/money.ts 兼容重导出及 BigInt 精度', () => {
  const utilsMoney = evaluateTs('src/utils/money.ts');
  const compatMoney = evaluateTs('src/views/commerce/money.ts', {
    '@/utils/money': utilsMoney,
  });

  const expectedExports = [
    'parseBigIntSafe',
    'yuanTextToFen',
    'nonNegativeYuanTextToFen',
    'fenToYuanInput',
    'formatBalanceMoney',
    'formatSignedBalanceMoney',
  ];
  for (const name of expectedExports) {
    assert.equal(typeof utilsMoney[name], 'function');
    assert.equal(compatMoney[name], utilsMoney[name], `${name} 应通过兼容重导出原样透出`);
  }

  assert.equal(compatMoney.formatBalanceMoney('0'), '¥0.00');
  assert.equal(compatMoney.formatBalanceMoney('1'), '¥0.01');
  assert.equal(compatMoney.formatBalanceMoney('12845000'), '¥128450.00');
  assert.equal(compatMoney.formatBalanceMoney('-5'), '-¥0.05');
  assert.equal(compatMoney.formatBalanceMoney('9223372036854775807'), '¥92233720368547758.07');
  assert.equal(compatMoney.formatBalanceMoney(null), '—');
  assert.equal(compatMoney.formatBalanceMoney(''), '—');
  assert.equal(compatMoney.formatSignedBalanceMoney('100'), '+¥1.00');
  assert.equal(compatMoney.formatSignedBalanceMoney('0'), '¥0.00');
  assert.equal(compatMoney.formatSignedBalanceMoney('-100'), '-¥1.00');
  assert.equal(compatMoney.yuanTextToFen('19.99'), '1999');
  assert.equal(compatMoney.yuanTextToFen('0'), null);
  assert.equal(compatMoney.nonNegativeYuanTextToFen('0.00'), '0');
  assert.equal(compatMoney.fenToYuanInput('1980'), '19.8');
  assert.equal(compatMoney.parseBigIntSafe(1.5), null);
});

test('FE-01: shouldShowNavBalance 双重精确门控（不区分视角，零 isAdmin/通配符穿透）', () => {
  const workspaceView = evaluateTs('src/utils/workspaceView.ts', {
    '@/lang': {
      messages: { 'zh-cn': { route: { dashboard: '首页', workspace: '工作台' } } },
      t: k => k,
      workspaceHomeKeywords: ['首页', '工作台'],
    },
  });

  const authorizedPaths = workspaceView.collectAuthorizedRoutePaths([
    { path: '/commerce/my-assets', name: '我的余额' },
    { path: '/external', name: '外链', meta: { target: '_blank' } },
  ]);
  assert.equal(authorizedPaths.has('/commerce/my-assets'), true);
  assert.equal(authorizedPaths.has('/external'), false);

  // 普通用户或显式授权的管理员均放行
  assert.equal(
    workspaceView.shouldShowNavBalance({
      permission: { 'commerce:me:assets': true },
      authorizedPaths,
    }),
    true
  );
  assert.equal(
    workspaceView.shouldShowNavBalance({
      permission: { 'system:user:list': true, 'commerce:me:assets': true },
      authorizedPaths,
    }),
    true
  );

  // 通配符 / 管理员权限缺失精确码时严格拒绝
  assert.equal(
    workspaceView.shouldShowNavBalance({
      permission: { '*': true, '*:*': true, '*:*:*': true, 'commerce:asset:read': true },
      authorizedPaths,
    }),
    false
  );

  // 缺路由路径时严格拒绝
  assert.equal(
    workspaceView.shouldShowNavBalance({
      permission: { 'commerce:me:assets': true },
      authorizedPaths: new Set(['/commerce/shop']),
    }),
    false
  );

  // 外链同名路由不算授权
  const externalOnly = workspaceView.collectAuthorizedRoutePaths([
    { path: '/commerce/my-assets', name: '外链资产', meta: { target: '_blank' } },
  ]);
  assert.equal(
    workspaceView.shouldShowNavBalance({
      permission: { 'commerce:me:assets': true },
      authorizedPaths: externalOnly,
    }),
    false
  );

  // 缺权限对象或空权限拒绝
  assert.equal(workspaceView.shouldShowNavBalance({ permission: null, authorizedPaths }), false);
  assert.equal(workspaceView.shouldShowNavBalance({ permission: {}, authorizedPaths }), false);
});

test('useMyAssetStore: 未登录/未授权零请求，状态计算属性与零本地存储写入', async () => {
  const noSession = createMyAssetHarness({ session: null });
  assert.equal(await noSession.store.ensureLoaded(), null);
  assert.equal(noSession.assetCalls.length, 0);
  noSession.dispose();

  const noPerm = createMyAssetHarness({ permission: { '*': true } });
  assert.equal(await noPerm.store.ensureLoaded(), null);
  assert.equal(noPerm.assetCalls.length, 0);
  noPerm.dispose();

  const noRoute = createMyAssetHarness({ menuAll: [{ path: '/commerce/shop', name: '商城' }] });
  assert.equal(await noRoute.store.ensureLoaded(), null);
  assert.equal(noRoute.assetCalls.length, 0);
  noRoute.dispose();

  // 未开户与冻结状态判断
  const unopened = createMyAssetHarness({
    getMyAssetImpl: async () => ({ id: '', available: '0', status: 0 }),
  });
  await unopened.store.ensureLoaded();
  assert.equal(unopened.store.isUnopened.value, true);
  assert.equal(unopened.store.isFrozen.value, false);
  assert.equal(unopened.store.displayAmount.value, '¥0.00');
  assert.equal(unopened.assetCalls[0][0], true, '必须传 silentError=true');
  assert.equal(unopened.localStorageSpy.writes.length, 0);
  assert.equal(unopened.sessionStorageSpy.writes.length, 0);
  unopened.dispose();

  const frozen = createMyAssetHarness({
    getMyAssetImpl: async () => ({ id: 'acc-9', available: '500', status: 2 }),
  });
  await frozen.store.ensureLoaded();
  assert.equal(frozen.store.isUnopened.value, false);
  assert.equal(frozen.store.isFrozen.value, true);
  assert.equal(frozen.store.displayAmount.value, '¥5.00');
  assert.equal(frozen.localStorageSpy.writes.length, 0);
  assert.equal(frozen.sessionStorageSpy.writes.length, 0);
  frozen.dispose();
});

test('useMyAssetStore: 并发单飞去重、5000ms TTL 复用与 force 丢弃旧在途响应', async () => {
  let fakeNow = 1_700_000_000_000;
  const pending = [];
  const harness = createMyAssetHarness({
    nowFn: () => fakeNow,
    getMyAssetImpl: () =>
      new Promise((resolve, reject) => {
        pending.push({ resolve, reject });
      }),
  });

  // 1. 并发非 force 调用合并为 1 次请求
  const p1 = harness.store.ensureLoaded();
  const p2 = harness.store.ensureLoaded();
  const p3 = harness.store.ensureLoaded();
  assert.equal(harness.assetCalls.length, 1);
  assert.equal(harness.store.loading.value, true);

  pending[0].resolve({ id: 'a1', available: '1000', status: 1 });
  const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
  assert.equal(r1.available, '1000');
  assert.equal(r2.available, '1000');
  assert.equal(r3.available, '1000');
  assert.equal(harness.store.loading.value, false);
  assert.equal(harness.store.failed.value, false);

  // 2. 5000ms TTL 内复用缓存
  fakeNow += 4999;
  const cached = await harness.store.ensureLoaded();
  assert.equal(cached.available, '1000');
  assert.equal(harness.assetCalls.length, 1);

  // 3. 到达 5000ms 过期，且 force refresh 丢弃旧在途响应
  fakeNow += 1;
  const staleReq = harness.store.ensureLoaded();
  const freshReq = harness.store.refresh();
  assert.equal(harness.assetCalls.length, 3);

  pending[2].resolve({ id: 'a1', available: '2500', status: 1 });
  assert.equal((await freshReq).available, '2500');
  assert.equal(harness.store.displayAmount.value, '¥25.00');

  // 旧请求后到达，不得回滚覆盖
  pending[1].resolve({ id: 'a1', available: '999', status: 1 });
  assert.equal(await staleReq, null);
  assert.equal(harness.store.account.value.available, '2500');
  assert.equal(harness.store.displayAmount.value, '¥25.00');

  // 4. 失败保留既有 account 且不抛异常
  const failReq = harness.store.refresh();
  pending[3].reject(new Error('network error'));
  assert.equal(await failReq, null);
  assert.equal(harness.store.failed.value, true);
  assert.equal(harness.store.loading.value, false);
  assert.equal(harness.store.account.value.available, '2500');

  harness.dispose();
});

test('useMyAssetStore: 会话清空/切换租户立即 reset 并丢弃旧纪元在途响应', async () => {
  const pending = [];
  const harness = createMyAssetHarness({
    getMyAssetImpl: () =>
      new Promise(resolve => {
        pending.push(resolve);
      }),
  });

  const oldReq = harness.store.ensureLoaded();
  assert.equal(harness.assetCalls.length, 1);

  // 切租户 B
  harness.setSession({
    generation: 'gen-2',
    tenantId: '100001',
    accessToken: makeJwt({ user_id: 'u-200' }),
    refreshToken: '',
    expiresAt: Date.now() + 3_600_000,
  });
  assert.equal(harness.store.account.value, null);
  assert.equal(harness.store.loading.value, false);
  assert.equal(harness.store.failed.value, false);

  // 旧会话响应到达必须丢弃
  pending[0]({ id: 'old-acc', available: '8888', status: 1 });
  assert.equal(await oldReq, null);
  assert.equal(harness.store.account.value, null);

  // 新会话拉取成功
  const newReq = harness.store.ensureLoaded();
  pending[1]({ id: 'new-acc', available: '300', status: 1 });
  await newReq;
  assert.equal(harness.store.account.value.id, 'new-acc');

  // 登出清空
  harness.setSession(null);
  assert.equal(harness.store.account.value, null);
  assert.equal(harness.store.displayAmount.value, '—');

  harness.dispose();
});

test('useMyAssetStore: SSE payment.updated 按 buyer_id 过滤、resync 与重连 connected 刷新', async () => {
  const harness = createMyAssetHarness({
    userInfo: { userId: '' }, // 验证从 JWT user_id 回退解析
    session: {
      generation: 'gen-1',
      tenantId: '000000',
      accessToken: makeJwt({ user_id: 'u-100' }),
      refreshToken: '',
      expiresAt: Date.now() + 3_600_000,
    },
    getMyAssetImpl: async () => ({ id: 'acc-1', available: '1000', status: 1 }),
  });

  // startRealtimeSync 幂等绑定
  harness.store.startRealtimeSync();
  harness.store.startRealtimeSync();
  assert.equal(harness.realtimeListenerCount('payment.updated'), 1);
  assert.equal(harness.realtimeListenerCount('resync'), 1);
  assert.equal(harness.realtimeListenerCount('connected'), 1);

  // 他人 buyer_id -> 忽略，零请求
  harness.emitRealtime('payment.updated', { buyer_id: 'u-other' });
  await flush();
  assert.equal(harness.assetCalls.length, 0);

  // 本人 buyer_id（JWT 解析）-> 刷新
  harness.emitRealtime('payment.updated', { buyer_id: 'u-100' });
  await flush();
  assert.equal(harness.assetCalls.length, 1);

  // 空 buyer_id -> 刷新
  harness.emitRealtime('payment.updated', {});
  await flush();
  assert.equal(harness.assetCalls.length, 2);

  // userInfo.userId 优先匹配
  harness.userStore.userInfo = { userId: 'u-override' };
  harness.emitRealtime('payment.updated', { buyer_id: 'u-100' });
  await flush();
  assert.equal(harness.assetCalls.length, 2);
  harness.emitRealtime('payment.updated', { buyer_id: 'u-override' });
  await flush();
  assert.equal(harness.assetCalls.length, 3);

  // 运行时数字型 userInfo.userId 与 string/number buyer_id 兼容匹配
  harness.userStore.userInfo = { userId: 900719 };
  harness.emitRealtime('payment.updated', { buyer_id: '900718' });
  await flush();
  assert.equal(harness.assetCalls.length, 3);
  harness.emitRealtime('payment.updated', { buyer_id: '900719' });
  await flush();
  assert.equal(harness.assetCalls.length, 4);

  // resync -> 刷新
  harness.emitRealtime('resync', {});
  await flush();
  assert.equal(harness.assetCalls.length, 5);

  // connected: reconnect=false 忽略，reconnect=true 刷新
  harness.emitRealtime('connected', { reconnect: false });
  await flush();
  assert.equal(harness.assetCalls.length, 5);
  harness.emitRealtime('connected', { reconnect: true });
  await flush();
  assert.equal(harness.assetCalls.length, 6);

  // 非标准 JWT 且 userInfo 为空时，非空 buyer_id 安全忽略
  harness.userStore.userInfo = { userId: '' };
  harness.setSession({
    generation: 'gen-2',
    tenantId: '000000',
    accessToken: 'opaque-token',
    refreshToken: '',
    expiresAt: Date.now() + 3_600_000,
  });
  harness.emitRealtime('payment.updated', { buyer_id: 'u-unknown' });
  await flush();
  assert.equal(harness.assetCalls.length, 6);

  // stopRealtimeSync 注销全部监听
  harness.store.stopRealtimeSync();
  assert.equal(harness.realtimeListenerCount('payment.updated'), 0);
  assert.equal(harness.realtimeListenerCount('resync'), 0);
  assert.equal(harness.realtimeListenerCount('connected'), 0);
  assert.equal(harness.sessionListenerCount(), 0);
});

test('useMyAssetStore: syncFromAccount 回写阻断旧在途覆盖并支持 null 清空', async () => {
  const pending = [];
  const harness = createMyAssetHarness({
    getMyAssetImpl: () =>
      new Promise(resolve => {
        pending.push(resolve);
      }),
  });

  const inFlight = harness.store.ensureLoaded();
  harness.store.syncFromAccount({ id: 'acc-sync', available: '7777', status: 1 });
  assert.equal(harness.store.account.value.id, 'acc-sync');
  assert.equal(harness.store.displayAmount.value, '¥77.77');
  assert.equal(harness.store.loading.value, false);
  assert.equal(harness.store.failed.value, false);

  pending[0]({ id: 'acc-old', available: '1', status: 1 });
  assert.equal(await inFlight, null);
  assert.equal(harness.store.account.value.id, 'acc-sync');

  harness.store.syncFromAccount(null);
  assert.equal(harness.store.account.value, null);
  assert.equal(harness.store.displayAmount.value, '—');

  assert.equal(harness.localStorageSpy.writes.length, 0);
  assert.equal(harness.sessionStorageSpy.writes.length, 0);
  harness.dispose();
});

const mountSfcSetup = (file, modules = {}, propsObj = {}, globals = {}) => {
  const source = read(file);
  const { descriptor } = parse(source, { filename: file });
  const { content } = compileScript(descriptor, { id: file });
  const js = ts.transpileModule(content.replaceAll('import.meta', 'importMeta'), {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
    },
    fileName: file,
  }).outputText;

  const mounted = [];
  const activated = [];
  const deactivated = [];
  const unmounted = [];
  const emitted = [];
  const baseVue = {
    ...vue,
    onMounted: fn => mounted.push(fn),
    onActivated: fn => activated.push(fn),
    onDeactivated: fn => deactivated.push(fn),
    onBeforeUnmount: fn => unmounted.push(fn),
    onUnmounted: fn => unmounted.push(fn),
  };
  const resolvedModules = {
    vue: baseVue,
    'vue-i18n': {
      useI18n: () => ({
        t: (key, params) => (params ? `${key}:${JSON.stringify(params)}` : key),
        te: () => true,
      }),
    },
    '@element-plus/icons-vue': new Proxy({}, { get: (_, prop) => ({ name: String(prop) }) }),
    ...modules,
  };
  const mod = { exports: {} };
  vm.runInNewContext(js, {
    exports: mod.exports,
    module: mod,
    require: name => {
      if (Object.hasOwn(resolvedModules, name)) return resolvedModules[name];
      throw new Error(`Unexpected dependency ${name} in ${file}`);
    },
    URL,
    URLSearchParams,
    AbortController,
    AbortSignal,
    Map,
    Set,
    Promise,
    Date,
    Math,
    JSON,
    Object,
    Array,
    Number,
    String,
    Boolean,
    RegExp,
    Error,
    BigInt,
    atob: str => Buffer.from(str, 'base64').toString('binary'),
    crypto: { randomUUID: () => '11111111-1111-4111-8111-111111111111' },
    setTimeout,
    clearTimeout,
    importMeta: { env: {} },
    ...globals,
  });

  const props = vue.reactive(propsObj);
  const scope = vue.effectScope();
  const state = scope.run(() =>
    mod.exports.default.setup(props, {
      expose() {},
      emit: (event, ...args) => emitted.push([event, args]),
    })
  );
  return {
    state,
    props,
    emitted,
    template: descriptor.template?.content || '',
    runMounted: () => mounted.forEach(fn => fn()),
    runActivated: () => activated.forEach(fn => fn()),
    runDeactivated: () => deactivated.forEach(fn => fn()),
    unmount: () => {
      unmounted.forEach(fn => fn());
      scope.stop();
    },
  };
};

const createUserActionsHarness = ({
  placement = 'header',
  isCollapse = false,
  isMobile = false,
  layoutMode = 'mix',
  permission = { 'commerce:me:assets': true, 'commerce:me:recharge': true },
  menu = [],
  menuAll = [{ path: '/commerce/my-assets', name: '我的余额' }],
  isAdmin = false,
  account = { id: 'acc-1', available: '12845000', status: 1 },
  failed = false,
  loading = false,
} = {}) => {
  const pushCalls = [];
  const startSyncCalls = [];
  const ensureLoadedCalls = [];
  const deactivateCalls = [];
  const dropdownCloses = [];

  const userState = {
    userInfo: vue.ref({ userId: 'u-1', userName: 'Tester', account: 'tester', avatar: '' }),
    isAdmin: vue.ref(isAdmin),
    permission: vue.ref(permission),
    menu: vue.ref(menu),
    menuAll: vue.ref(menuAll),
    rawAvatar: '',
    token: 'tok',
    tenantId: '000000',
    refreshAvatarLink: async () => '',
    LogOut: async () => {},
  };
  const commonState = vue.reactive({
    setting: { search: true, lock: true, debug: false, theme: 'light' },
    isCollapse,
    isMobile,
    layoutMode,
    setSearch() {},
    setSetting(patch) {
      Object.assign(commonState.setting, patch);
    },
  });
  const assetState = {
    account: vue.ref(account),
    loading: vue.ref(loading),
    failed: vue.ref(failed),
    isFrozen: vue.computed(() => Boolean(assetState.account.value?.id && assetState.account.value.status !== 1)),
    isUnopened: vue.computed(() => Boolean(assetState.account.value && !assetState.account.value.id)),
    displayAmount: vue.computed(() => {
      const val = assetState.account.value?.available;
      if (!assetState.account.value) return '—';
      const n = BigInt(val);
      const neg = n < 0n;
      const abs = neg ? -n : n;
      return `${neg ? '-' : ''}¥${(abs / 100n).toString()}.${(abs % 100n).toString().padStart(2, '0')}`;
    }),
    startRealtimeSync: () => startSyncCalls.push(Date.now()),
    deactivate: () => {
      deactivateCalls.push(Date.now());
      assetState.account.value = null;
      assetState.failed.value = false;
      assetState.loading.value = false;
    },
    ensureLoaded: async () => {
      ensureLoadedCalls.push(Date.now());
      return assetState.account.value;
    },
  };
  const workspaceViewMod = evaluateTs('src/utils/workspaceView.ts', {
    '@/lang': {
      messages: { 'zh-cn': { route: { dashboard: '首页', workspace: '工作台' } } },
      t: k => k,
      workspaceHomeKeywords: ['首页', '工作台'],
    },
  });

  const mounted = mountSfcSetup(
    'src/page/index/user-actions.vue',
    {
      pinia: { storeToRefs: store => store },
      'vue-router': { useRouter: () => ({ push: target => pushCalls.push(target), replace: async () => {} }) },
      '@/utils/feedback': { confirmAction: async () => false, showWarningMessage() {} },
      '@/utils/session': {
        getAuthSession: () => ({ generation: 'g1', remembered: false }),
        StaleSessionError: class StaleSessionError extends Error {},
      },
      '@/utils/rememberLogin': { clearRememberLoginPreference() {} },
      '@/utils/theme': { applyTheme() {}, resolveThemeMode: () => 'light' },
      '@/utils/workspaceView': workspaceViewMod,
      '@/store/common': { useCommonStore: () => commonState },
      '@/store/myAsset': { useMyAssetStore: () => assetState },
      '@/store/user': { useUserStore: () => userState },
      '@/components/user-avatar/main.vue': { default: {} },
      '@/components/status-tag/main.vue': { default: {} },
      './top/top-inbox.vue': { default: {} },
      './top/top-lang.vue': { default: {} },
      './top/top-lock.vue': { default: {} },
      './top/top-logs.vue': { default: {} },
      './setting.vue': { default: {} },
    },
    { placement }
  );

  mounted.state.dropdownRef.value = { handleClose: () => dropdownCloses.push(true) };
  return {
    ...mounted,
    userState,
    commonState,
    assetState,
    pushCalls,
    startSyncCalls,
    ensureLoadedCalls,
    deactivateCalls,
    dropdownCloses,
  };
};

test('FE-02: user-actions.vue 门控、零权限零请求、方案 A 展开/折叠与首次失败降级', async () => {
  // 1. 仅 isAdmin + 通配符但缺失精确权限码 -> 隐藏入口且零请求
  const adminDenied = createUserActionsHarness({
    isAdmin: true,
    permission: { '*': true, '*:*': true, 'commerce:asset:read': true },
  });
  assert.equal(adminDenied.state.showBalance.value, false);
  assert.equal(adminDenied.state.showBalanceTrigger.value, false);
  assert.equal(adminDenied.state.canRecharge.value, false);
  assert.equal(adminDenied.startSyncCalls.length, 0);
  assert.equal(adminDenied.ensureLoadedCalls.length, 0);
  adminDenied.unmount();

  // 2. 管理员显式获得精确权限与路由 -> 正常展示并触发同步加载
  const adminAllowed = createUserActionsHarness({
    isAdmin: true,
    permission: { 'system:user:list': true, 'commerce:me:assets': true },
  });
  assert.equal(adminAllowed.state.showBalance.value, true);
  assert.equal(adminAllowed.state.showBalanceTrigger.value, true);
  assert.equal(adminAllowed.state.canRecharge.value, false);
  assert.equal(adminAllowed.startSyncCalls.length, 1);
  assert.equal(adminAllowed.ensureLoadedCalls.length, 1);
  assert.equal(adminAllowed.state.displayAmount.value, '¥128450.00');
  assert.equal(adminAllowed.state.balanceTooltip.value, 'layout.balanceTooltip:{"amount":"¥128450.00"}');
  adminAllowed.unmount();

  // 3. side 展开态 vs 折叠态（方案 A：展开 tooltip=top / 折叠 tooltip=right 且 dropdown=right-end）
  const sideExpanded = createUserActionsHarness({
    placement: 'sidebar',
    layoutMode: 'side',
    isCollapse: false,
  });
  assert.equal(sideExpanded.state.isCollapsedSidebar.value, false);
  assert.equal(sideExpanded.state.tooltipPlacement.value, 'top');
  assert.equal(sideExpanded.state.dropdownPlacement.value, 'top-start');
  assert.match(sideExpanded.template, /v-if="placement === 'sidebar' && showBalanceTrigger"/);
  assert.match(sideExpanded.template, /class="nav-user-actions__balance-bar"/);
  sideExpanded.unmount();

  const sideCollapsed = createUserActionsHarness({
    placement: 'sidebar',
    layoutMode: 'side',
    isCollapse: true,
  });
  assert.equal(sideCollapsed.state.isCollapsedSidebar.value, true);
  assert.equal(sideCollapsed.state.tooltipPlacement.value, 'right');
  assert.equal(sideCollapsed.state.dropdownPlacement.value, 'right-end');
  sideCollapsed.unmount();

  // 4. 首次失败降级（account=null && failed=true）：隐藏胶囊/侧栏条，下拉卡片显示 — 且状态徽标为空
  const failedView = createUserActionsHarness({ account: null, failed: true });
  assert.equal(failedView.state.showBalance.value, true);
  assert.equal(failedView.state.showBalanceTrigger.value, false);
  assert.equal(failedView.state.displayAmount.value, '—');
  assert.equal(failedView.state.balanceStatusMeta.value, null);
  failedView.unmount();

  // 5. 未开户、正常、冻结（status=2 与 status=0）状态徽标与操作
  const unopened = createUserActionsHarness({ account: { id: '', available: '0', status: 0 } });
  assert.deepEqual(
    { ...unopened.state.balanceStatusMeta.value },
    { label: 'layout.balanceStatusUnopened', tone: 'neutral' }
  );
  unopened.state.openRecharge();
  assert.equal(unopened.pushCalls.length, 1);
  assert.deepEqual(
    JSON.parse(JSON.stringify(unopened.pushCalls[0])),
    { path: '/commerce/my-assets', query: { action: 'recharge' } }
  );
  assert.equal(unopened.dropdownCloses.length, 1);
  unopened.unmount();

  for (const frozenStatus of [0, 2]) {
    const frozen = createUserActionsHarness({
      account: { id: 'acc-f', available: '500', status: frozenStatus },
    });
    assert.equal(frozen.state.isFrozen.value, true);
    assert.deepEqual(
      { ...frozen.state.balanceStatusMeta.value },
      { label: 'layout.balanceStatusFrozen', tone: 'danger' }
    );
    assert.equal(
      frozen.state.balanceTooltip.value,
      'layout.balanceFrozenTooltip:{"amount":"¥5.00"}'
    );
    frozen.state.openRecharge();
    assert.equal(frozen.pushCalls.length, 0, `冻结态 status=${frozenStatus} 不得跳转充值`);
    frozen.state.handleDropdownCommand('assets');
    assert.equal(frozen.pushCalls[0], '/commerce/my-assets');
    assert.equal(frozen.dropdownCloses.length, 1);
    frozen.unmount();
  }

  // 6. 校验 header 胶囊结构位于 tools 与 identity 之间，aria-label/语义 button 齐备
  const tpl = adminAllowed.template;
  assert.ok(tpl.indexOf('nav-user-actions__tools') < tpl.indexOf('nav-user-actions__balance-pill'));
  assert.ok(tpl.indexOf('nav-user-actions__balance-pill') < tpl.indexOf('nav-user-actions__identity'));
  assert.match(tpl, /type="button"[\s\S]*nav-user-actions__balance-pill[\s\S]*:aria-label="balanceTooltip"/);
  assert.match(tpl, /type="button"[\s\S]*nav-user-actions__balance-bar[\s\S]*:aria-label="balanceTooltip"/);
  assert.match(tpl, /class="nav-user-actions__balance-action nav-user-actions__balance-action--primary"[\s\S]*:disabled="isFrozen"/);
  assert.match(read('src/styles/variables.scss'), /\$breakpoint_xs:\s*480px/);
  assert.match(
    read('src/styles/media.scss'),
    /@media screen and \(max-width: vars\.\$breakpoint_xs\)[\s\S]*\.nav-user-actions__balance-wrap\s*\{\s*display:\s*none;/
  );
  assert.match(read('src/styles/sidebar.scss'), /data-sidebar-tone='dark'/);
});

const createMyAssetsHarness = ({
  query = {},
  permission = { 'commerce:me:assets': true, 'commerce:me:recharge': true },
  getMyAssetImpl = async () => ({ id: 'acc-1', available: '2000', status: 1 }),
} = {}) => {
  const route = vue.reactive({ query: { ...query } });
  const replaceCalls = [];
  const syncCalls = [];
  const sharedAccount = vue.ref(null);
  const router = {
    push: async () => {},
    replace: target => {
      replaceCalls.push(target);
      if (target && typeof target === 'object' && 'query' in target) {
        route.query = { ...target.query };
      }
      return Promise.resolve();
    },
  };
  const moneyMod = evaluateTs('src/utils/money.ts');
  const selfServicePresentation = evaluateTs('src/views/commerce/selfServicePresentation.ts', {
    dayjs: () => ({ isValid: () => true, format: () => '2026-12-23 12:00:00' }),
    '@/lang': { t: k => k },
    './money': moneyMod,
  });
  const rechargePresentation = evaluateTs('src/views/commerce/rechargePresentation.ts', {
    '@/lang': { t: k => k },
    './money': moneyMod,
  });
  const promoPresentation = evaluateTs('src/views/commerce/promoPresentation.ts', {
    '@/lang': { t: k => k },
    './money': moneyMod,
    './rechargePresentation': rechargePresentation,
  });
  const pagedList = evaluateTs('src/composables/usePagedList.ts', { vue });
  const remoteDetail = evaluateTs('src/composables/useRemoteDetail.ts', { vue });

  const mounted = mountSfcSetup('src/views/commerce/my-assets.vue', {
    'vue-router': { useRoute: () => route, useRouter: () => router },
    '@/api/commerce/payment': {
      applyMyRefund: async () => ({}),
      cancelMyRecharge: async () => ({}),
      cancelMyRefund: async () => ({}),
      getMyRecharges: async () => ({ records: [], total: 0 }),
    },
    '@/api/commerce/selfService': {
      getMyAsset: getMyAssetImpl,
      getMyEntries: async () => ({ records: [], total: 0 }),
    },
    '@/axios': { BladeBusinessError: class BladeBusinessError extends Error {} },
    '@/components/list-panel/main.vue': { default: {} },
    '@/components/list-pagination/main.vue': { default: {} },
    '@/components/page-container/main.vue': { default: {} },
    '@/components/status-tag/main.vue': { default: {} },
    '@/composables/usePagedList': pagedList,
    '@/composables/useRemoteDetail': remoteDetail,
    '@/store/myAsset': {
      useMyAssetStore: () => ({
        get account() {
          return sharedAccount.value;
        },
        syncFromAccount: next => {
          syncCalls.push(next);
          sharedAccount.value = next;
        },
        ensureLoaded: async () => sharedAccount.value,
      }),
    },
    '@/store/user': {
      useUserStore: () => ({
        permission,
        tenantId: '000000',
        userInfo: { userId: 'u-1' },
      }),
    },
    '@/utils/feedback': {
      confirmAction: async () => true,
      showErrorMessage() {},
      showInfoMessage() {},
      showSuccessMessage() {},
      showWarningMessage() {},
    },
    '@/utils/session': {
      getAuthSession: () => ({ generation: 'g1' }),
      isSessionCurrent: () => true,
    },
    './adminSupport': { useCommerceAction: () => vue.ref(true) },
    './promoPresentation': promoPresentation,
    './rechargePresentation': rechargePresentation,
    './selfServicePresentation': selfServicePresentation,
  });

  return { ...mounted, route, replaceCalls, syncCalls, sharedAccount };
};

test('FE-03: my-assets.vue ?action=recharge 一次性打开/清理 query、冻结/无权/失败拦截与 syncFromAccount', async () => {
  // 1. 冷启动 ?action=recharge&recharge_id=12345 + 额外 query：加载完成前不得抢先打开旧订单，完成后打开新充值窗并保留其他 query
  let resolveColdAsset;
  const ok = createMyAssetsHarness({
    query: { action: 'recharge', recharge_id: '12345', from: 'nav' },
    getMyAssetImpl: () =>
      new Promise(resolve => {
        resolveColdAsset = resolve;
      }),
  });
  // setup 阶段即核验未抢弹旧订单
  assert.equal(ok.state.rechargeOpen.value, false);
  assert.equal(ok.state.activeRechargeId.value, undefined);
  ok.runMounted();
  await flush();
  assert.equal(ok.state.rechargeOpen.value, false);
  resolveColdAsset({ id: 'acc-1', available: '2000', status: 1 });
  await flush();
  assert.equal(ok.state.rechargeOpen.value, true);
  assert.equal(ok.state.activeRechargeId.value, undefined);
  assert.equal(ok.route.query.action, undefined);
  assert.equal(ok.route.query.recharge_id, undefined);
  assert.equal(ok.route.query.from, 'nav');
  assert.equal(ok.syncCalls.length, 1);
  assert.equal(ok.syncCalls[0].available, '2000');

  // 1b. 页内已打开旧订单详情弹窗时再次触发 ?action=recharge：产生 true -> false -> true 重置脉冲且不产生竞争 router.replace
  ok.state.showRecharge('999');
  await flush();
  assert.equal(ok.state.rechargeOpen.value, true);
  assert.equal(ok.state.activeRechargeId.value, '999');
  const openTransitions = [];
  const stopTransitionWatch = vue.watch(
    ok.state.rechargeOpen,
    val => openTransitions.push(val),
    { flush: 'sync' }
  );
  const replaceCountBefore = ok.replaceCalls.length;
  ok.route.query = { ...ok.route.query, action: 'recharge' };
  await flush();
  stopTransitionWatch();
  assert.deepEqual(openTransitions, [false, true], '已开弹窗再次触发 ?action=recharge 应经历 false -> true 重置');
  assert.equal(ok.state.rechargeOpen.value, true);
  assert.equal(ok.state.activeRechargeId.value, undefined);
  assert.equal(ok.route.query.action, undefined);
  assert.equal(ok.route.query.recharge_id, undefined);
  assert.equal(ok.replaceCalls.length, replaceCountBefore + 1, 'resettingRechargeDialog 守卫应防止竞态双 replace');
  ok.unmount();

  // 2. 冻结账户（status=0 与 status=2）带 recharge_id 访问 ?action=recharge 同样不抢弹且清理 action
  for (const status of [0, 2]) {
    const frozen = createMyAssetsHarness({
      query: { action: 'recharge', recharge_id: '12345', keep: '1' },
      getMyAssetImpl: async () => ({ id: 'acc-f', available: '500', status }),
    });
    assert.equal(frozen.state.rechargeOpen.value, false);
    frozen.runMounted();
    await flush();
    assert.equal(frozen.state.isAccountFrozen.value, true);
    assert.equal(frozen.state.rechargeOpen.value, false);
    assert.equal(frozen.route.query.action, undefined);
    assert.equal(frozen.route.query.keep, '1');
    frozen.unmount();
  }

  // 3. 无 commerce:me:recharge 权限拦截弹窗且清理 action
  const noPerm = createMyAssetsHarness({
    query: { action: 'recharge' },
    permission: { 'commerce:me:assets': true },
  });
  noPerm.runMounted();
  await flush();
  assert.equal(noPerm.state.rechargeOpen.value, false);
  assert.equal(noPerm.route.query.action, undefined);
  noPerm.unmount();

  // 4. 账户拉取失败拦截弹窗且清理 action，不调用 syncFromAccount(null)
  const failed = createMyAssetsHarness({
    query: { action: 'recharge' },
    getMyAssetImpl: async () => {
      throw new Error('boom');
    },
  });
  failed.runMounted();
  await flush();
  assert.equal(failed.state.rechargeOpen.value, false);
  assert.equal(failed.route.query.action, undefined);
  assert.equal(failed.syncCalls.length, 0);
  failed.unmount();
});

test('FE-03: wel/index.vue、shop.vue 与 vpn/my-subscriptions.vue 余额联动契约核验', () => {
  const welSrc = read('src/views/wel/index.vue');
  assert.match(welSrc, /useMyAssetStore/);
  assert.match(welSrc, /getMyAsset\(true, signal\)[\s\S]*if \(!isStale\(\)\)[\s\S]*myAssetStore\.syncFromAccount\(data\)/);

  const shopSrc = read('src/views/commerce/shop.vue');
  assert.match(shopSrc, /useMyAssetStore/);
  assert.match(shopSrc, /watch\(\s*balance,[\s\S]*myAssetStore\.syncFromAccount\(next\)/);
  assert.match(shopSrc, /@refresh-balance="readBalance"/);
  assert.match(
    shopSrc,
    /<recharge-dialog[\s\S]*@credited="handleRechargeCredited"[\s\S]*@refund-updated="handleRechargeCredited"/
  );

  const subSrc = read('src/views/vpn/my-subscriptions.vue');
  assert.match(subSrc, /useMyAssetStore/);
  assert.match(subSrc, /cancelMyVpnOrder\([\s\S]*myAssetStore\.refresh\(\)/);

  // /commerce/my-orders 3 个子组件取消/退款成功路径主动刷新余额
  const ordersListSrc = read('src/views/commerce/components/orders-list.vue');
  assert.match(ordersListSrc, /useMyAssetStore/);
  assert.match(ordersListSrc, /cancelMyVpnOrder\([\s\S]*myAssetStore\.refresh\(\)/);

  const orderDrawerSrc = read('src/views/commerce/components/order-detail-drawer.vue');
  assert.match(orderDrawerSrc, /useMyAssetStore/);
  assert.match(orderDrawerSrc, /cancelMyVpnOrder\([\s\S]*myAssetStore\.refresh\(\)/);

  const directListSrc = read('src/views/commerce/components/direct-purchase-list.vue');
  assert.match(directListSrc, /useMyAssetStore/);
  assert.match(directListSrc, /applyMyRefund\([\s\S]*isSessionCurrent\(generation\)[\s\S]*myAssetStore\.refresh\(\)/);
  assert.match(directListSrc, /cancelMyRefund\([\s\S]*isSessionCurrent\(generation\)[\s\S]*myAssetStore\.refresh\(\)/);
});

test('收口回归: menuAll || menu 回退、权限撤销 deactivate()、侧栏折叠态顺序与展开态冻结圆点', async () => {
  // 1. useMyAssetStore 在 menuAll 为空时回退 menu
  const storeHarness = createMyAssetHarness({
    menuAll: [],
  });
  storeHarness.userStore.menu = [{ path: '/commerce/my-assets', name: '我的余额' }];
  storeHarness.store.startRealtimeSync();
  const loaded = await storeHarness.store.ensureLoaded();
  assert.equal(loaded?.available, '12850');
  assert.equal(storeHarness.realtimeListenerCount('payment.updated'), 1);
  assert.equal(storeHarness.sessionListenerCount(), 1);

  // deactivate() 清空余额并解除 SSE 监听，但保留 subscribeAuthSession
  storeHarness.store.deactivate();
  assert.equal(storeHarness.store.account.value, null);
  assert.equal(storeHarness.store.failed.value, false);
  assert.equal(storeHarness.realtimeListenerCount('payment.updated'), 0);
  assert.equal(storeHarness.realtimeListenerCount('resync'), 0);
  assert.equal(storeHarness.realtimeListenerCount('connected'), 0);
  assert.equal(storeHarness.sessionListenerCount(), 1);

  // 权限恢复后可再次 startRealtimeSync 并加载
  storeHarness.store.startRealtimeSync();
  assert.equal(storeHarness.realtimeListenerCount('payment.updated'), 1);
  storeHarness.dispose();

  // 2. menuAll 与 menu 均无路径时仍严格拒绝
  const deniedHarness = createMyAssetHarness({ menuAll: [] });
  deniedHarness.userStore.menu = [];
  assert.equal(await deniedHarness.store.ensureLoaded(), null);
  assert.equal(deniedHarness.assetCalls.length, 0);
  deniedHarness.dispose();

  // 3. user-actions.vue menu 回退 + 同会话权限由 true -> false 触发 deactivate()
  const nav = createUserActionsHarness({
    placement: 'sidebar',
    layoutMode: 'side',
    menuAll: [],
    menu: [{ path: '/commerce/my-assets', name: '我的余额' }],
  });
  assert.equal(nav.state.showBalance.value, true);
  assert.equal(nav.startSyncCalls.length, 1);
  assert.equal(nav.ensureLoadedCalls.length, 1);
  assert.equal(nav.deactivateCalls.length, 0);

  nav.userState.permission.value = {};
  await flush();
  assert.equal(nav.state.showBalance.value, false);
  assert.equal(nav.deactivateCalls.length, 1);
  assert.equal(nav.assetState.account.value, null);

  // 恢复权限后重新订阅并拉取
  nav.userState.permission.value = { 'commerce:me:assets': true };
  await flush();
  assert.equal(nav.state.showBalance.value, true);
  assert.equal(nav.startSyncCalls.length, 2);
  assert.equal(nav.ensureLoadedCalls.length, 2);

  // 初始化即无权限时不误调用 deactivate()
  const initDenied = createUserActionsHarness({ permission: {} });
  assert.equal(initDenied.state.showBalance.value, false);
  assert.equal(initDenied.deactivateCalls.length, 0);
  initDenied.unmount();

  // 4. 展开态冻结圆点位于 lead 内，折叠态 order 顺序 tools(0) -> balance-wrap(1) -> identity(2)
  assert.match(
    nav.template,
    /class="nav-user-actions__balance-lead"[\s\S]*nav-user-actions__balance-icon[\s\S]*nav-user-actions__balance-dot[\s\S]*nav-user-actions__balance-label/
  );
  const sidebarScss = read('src/styles/sidebar.scss');
  const expandedBlock = sidebarScss.slice(
    sidebarScss.indexOf('.nav-user-actions__balance-bar'),
    sidebarScss.indexOf('.saber-shell--collapsed .nav-user-actions--sidebar')
  );
  assert.doesNotMatch(expandedBlock, /\.nav-user-actions__balance-dot\s*\{\s*display:\s*none;/);
  const collapsedBlock = sidebarScss.slice(
    sidebarScss.indexOf('.saber-shell--collapsed .nav-user-actions--sidebar')
  );
  assert.match(collapsedBlock, /\.nav-user-actions__bar\s*\{\s*display:\s*contents;/);
  assert.match(collapsedBlock, /\.nav-user-actions__tools\s*\{[\s\S]*order:\s*0;/);
  assert.match(collapsedBlock, /\.nav-user-actions__balance-wrap\s*\{[\s\S]*order:\s*1;/);
  assert.match(collapsedBlock, /\.nav-user-actions__identity\s*\{[\s\S]*order:\s*2;/);
  nav.unmount();
});

test('收口回归: 三业务页反向同步 myAssetStore.account 与 <keep-alive> 冻结态拦截', async () => {
  // 1. my-assets.vue 反向同步 + <keep-alive> 失活后远端冻结再携带 ?action=recharge 激活拦截
  let serverAccount = { id: 'acc-1', available: '5000', status: 1 };
  let assetFetchCount = 0;
  let resolveFrozen;
  let holdFrozen = false;
  const assets = createMyAssetsHarness({
    getMyAssetImpl: () => {
      assetFetchCount += 1;
      if (holdFrozen) {
        return new Promise(resolve => {
          resolveFrozen = resolve;
        });
      }
      return Promise.resolve(serverAccount);
    },
  });
  assets.runMounted();
  await flush();
  assert.equal(assets.state.account.value.available, '5000');
  assert.equal(assets.state.isAccountFrozen.value, false);
  assert.equal(assets.syncCalls.length, 1);

  // 同屏 SSE 更新 store.account -> 页面正文实时反向同步且不回环调用 syncFromAccount
  const sseUpdated = { id: 'acc-1', available: '9900', status: 1 };
  assets.sharedAccount.value = sseUpdated;
  await flush();
  assert.equal(assets.state.account.value.available, '9900');
  assert.equal(assets.syncCalls.length, 1, '反向同步不得回环触发 syncFromAccount');

  // 进入 <keep-alive> 缓存后，远端账户被冻结，再次携带 ?action=recharge 激活页面
  assets.runDeactivated();
  holdFrozen = true;
  serverAccount = { id: 'acc-1', available: '9900', status: 2 };
  assets.route.query = { ...assets.route.query, action: 'recharge' };
  assets.runActivated();
  await flush();
  assert.equal(assetFetchCount, 2, '携带 ?action=recharge 重新激活应重新拉取账户');
  assert.equal(assets.state.rechargeOpen.value, false, '等待最新账户期间不得使用旧正常缓存放行弹窗');
  resolveFrozen(serverAccount);
  await flush();
  assert.equal(assets.state.isAccountFrozen.value, true);
  assert.equal(assets.state.rechargeOpen.value, false, '远端冻结后必须拦截充值弹窗');
  assert.equal(assets.route.query.action, undefined, '拦截后仍须清理 action query');
  assets.unmount();

  // 2. wel/index.vue 与 shop.vue 反向同步及 onActivated 校准源码契约
  const welSrc = read('src/views/wel/index.vue');
  assert.match(welSrc, /watch\(\s*\(\) => myAssetStore\.account,[\s\S]*if \(assetAccount\.value !== next\)[\s\S]*assetAccount\.value = next;/);
  assert.match(welSrc, /onDeactivated\(\(\) => \{\s*welDeactivated = true;\s*\}\);/);
  assert.match(welSrc, /onActivated\(\(\) => \{[\s\S]*myAssetStore\.ensureLoaded\(\)/);

  const shopSrc = read('src/views/commerce/shop.vue');
  assert.match(shopSrc, /watch\(\s*balance,[\s\S]*myAssetStore\.account !== next[\s\S]*myAssetStore\.syncFromAccount\(next\)/);
  assert.match(shopSrc, /watch\(\s*\(\) => myAssetStore\.account,[\s\S]*cachedBalance\.value = next;[\s\S]*if \(balance\.value !== next\)[\s\S]*balance\.value = next;/);
  assert.match(shopSrc, /onDeactivated\(\(\) => \{\s*shopDeactivated = true;/);
  assert.match(shopSrc, /onActivated\(\(\) => \{[\s\S]*myAssetStore\.ensureLoaded\(\)/);
});
