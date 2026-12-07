// 隔离浏览器 DOM 与存储，验证 WO-11 (M20, L6a, L6b, L6d) 的组件与工具行为。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';
import ts from 'typescript';
import * as vue from 'vue';
import { parse } from '@vue/compiler-sfc';
import { createPinia, defineStore } from 'pinia';

const evaluateTs = (file, imports = {}, globals = {}) => {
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
    Object,
    Array,
    Number,
    String,
    Boolean,
    Reflect,
    setTimeout,
    clearTimeout,
    ...globals,
  });
  return exports;
};

const createStorage = () => {
  const map = new Map();
  return {
    get length() {
      return map.size;
    },
    key: index => Array.from(map.keys())[index] ?? null,
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, val) => map.set(key, String(val)),
    removeItem: key => map.delete(key),
    clear: () => map.clear(),
    _map: map,
  };
};

test('WO-11 M20: tags.vue 在 100ms 刷新窗口内卸载时清理定时器并恢复 commonStore.setRefresh(true)', () => {
  const descriptor = parse(fs.readFileSync('src/page/index/tags.vue', 'utf8')).descriptor;
  const output = ts.transpileModule(descriptor.scriptSetup.content, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;

  const unmountHooks = [];
  const refreshStates = [];
  const timers = new Map();
  let timerId = 1;

  const deps = {
    vue: { ...vue, onMounted() {}, onBeforeUnmount: fn => unmountHooks.push(fn) },
    'vue-i18n': { useI18n: () => ({ t: key => key }) },
    'vue-router': {
      useRoute: () => ({ path: '/wel/index', fullPath: '/wel/index', query: {} }),
      useRouter: () => ({ push: async () => {} }),
    },
    pinia: {
      storeToRefs: store => ({
        tagList: vue.ref(store.tagList || []),
        currentTag: vue.ref(store.currentTag || null),
        homeTag: vue.ref(store.homeTag || { path: '/wel/index', fullPath: '/wel/index' }),
        setting: vue.ref(store.setting || { tag: true }),
        isAdmin: vue.ref(Boolean(store.isAdmin)),
        permission: vue.ref(store.permission || {}),
      }),
    },
    'element-plus': { ElDropdown: {} },
    '@element-plus/icons-vue': { ArrowDown: {}, Close: {}, Refresh: {}, Search: {} },
    '@/config/website': { default: { firstPage: { path: '/wel/index', name: 'dashboard' } } },
    '@/store/common': {
      useCommonStore: () => ({
        setting: { tag: true },
        setRefresh: val => refreshStates.push(val),
        setSearch() {},
      }),
    },
    '@/store/tags': {
      useTagsStore: () => ({
        tagList: [],
        currentTag: null,
        homeTag: { path: '/wel/index', fullPath: '/wel/index' },
      }),
    },
    '@/store/user': {
      useUserStore: () => ({
        isAdmin: false,
        permission: {},
      }),
    },
    '@/utils/workspaceView': {
      isAdminWorkspace: () => false,
      isWorkspaceHomePath: () => false,
      resolveWorkspaceHomeTitle: translate => translate('route.dashboard'),
    },
  };

  const scope = vue.effectScope();
  const state = scope.run(() =>
    vm.runInNewContext(`${output}\n({ handleRefresh, refresh })`, {
      exports: {},
      require: name => {
        assert.ok(name in deps, `Unexpected dependency ${name}`);
        return deps[name];
      },
      window: { addEventListener() {}, removeEventListener() {}, innerWidth: 1440, innerHeight: 900 },
      setTimeout: (fn, delay) => {
        const id = timerId++;
        timers.set(id, { fn, delay });
        return id;
      },
      clearTimeout: id => timers.delete(id),
      Math,
      Number,
      String,
      Set,
      Map,
      defineOptions() {},
    })
  );

  state.handleRefresh();
  assert.deepEqual(refreshStates, [false]);
  assert.equal(timers.size, 2);

  // 100ms 定时器尚未触发即卸载
  for (const fn of unmountHooks) fn();
  assert.equal(timers.size, 0);
  assert.deepEqual(refreshStates, [false, true]);
  scope.stop();
});

test('WO-11 L6a: userStore.setUserInfo(null) 清理 sessionStorage 中的 userInfo', () => {
  const localStorage = createStorage();
  const sessionStorage = createStorage();
  const storeUtil = evaluateTs(
    'src/utils/store.ts',
    {
      'utils/validate': evaluateTs('src/utils/validate.ts', { '@/lang': { t: k => k } }),
      '@/config/website': { default: { key: 'saber' } },
    },
    { window: { localStorage, sessionStorage } }
  );

  const { useUserStore } = evaluateTs(
    'src/store/user.ts',
    {
      pinia: { defineStore },
      '@/api/user': {},
      '@/api/session': {},
      '@/utils/browserSession': { withBrowserSessionLock: async fn => fn(), finishPendingLogout: async () => {} },
      '@/api/email': {},
      '@/api/system/menu': {},
      '@/api/resource/file': {},
      '@/router/menu': {},
      '@/router/dynamic-router': { clearDynamicRoutes() {} },
      '@/config/website': { default: { key: 'saber' } },
      '@/utils/store': storeUtil,
      '@/utils/session': {
        clearAuthSession() {},
        createAuthSession() {},
        createBrowserSession() {},
        beginSessionGeneration: () => 'g1',
        sessionGeneration: () => 'g1',
        currentAuthMethod: () => 'browser',
        logoutIntent: () => null,
        setLogoutIntent() {},
        clearLogoutIntent() {},
        getAuthSession: () => null,
        isSessionCurrent: () => false,
        saveAuthSession() {},
        StaleSessionError: class extends Error {},
        subscribeAuthSession() {},
      },
      '@/axios': { BladeBusinessError: class extends Error {}, notifySessionExpired() {}, setSessionRefreshHandler() {} },
      '@/lang': { t: k => k },
      '@/utils/oidc': { clearOidcLogin() {}, prepareOidcLogout: async () => '' },
      './common': { useCommonStore: () => ({ clearLock() {} }) },
      './tags': { useTagsStore: () => ({ resetTags() {} }) },
    },
    { window: { addEventListener() {} }, localStorage, sessionStorage, navigator: {} }
  );

  const user = useUserStore(createPinia());
  user.setUserInfo({ userId: '42', userName: 'alice' });
  assert.ok(sessionStorage.getItem('saber-userInfo'));
  assert.equal(localStorage.getItem('saber-userInfo'), null);

  user.setUserInfo(null);
  assert.equal(sessionStorage.getItem('saber-userInfo'), null);
  user.$dispose();
});

test('WO-11 L6b: keepAliveNames 返回已匹配组件名或规范路由 name，不返回带斜杠或查询串的 fullPath', () => {
  const tagsModule = evaluateTs('src/store/tags.ts', {
    pinia: { defineStore },
    '@/config/website': { default: { firstPage: { path: '/wel/index', name: 'dashboard' } } },
    '@/utils/store': { getStore: () => undefined, setStore() {}, removeStore() {} },
  });
  const tags = tagsModule.useTagsStore(createPinia());

  tags.addTag({
    name: 'dashboard',
    componentName: 'wel',
    path: '/wel/index',
    fullPath: '/wel/index',
    meta: { keepAlive: true },
  });
  tags.addTag({
    name: '用户管理,101',
    componentName: 'user',
    path: '/system/user',
    fullPath: '/system/user?tab=1',
    meta: { keepAlive: true },
  });
  tags.addTag({
    name: 'RoleManage,102',
    path: '/authority/role',
    fullPath: '/authority/role?dept=2',
    meta: { keepAlive: true },
  });
  tags.addTag({
    name: '/bad/path?q=1',
    path: '/bad/path',
    fullPath: '/bad/path?q=1',
    meta: { keepAlive: true },
  });
  tags.addTag({
    name: 'NotCached',
    componentName: 'notCached',
    path: '/other',
    fullPath: '/other',
    meta: { keepAlive: false },
  });

  assert.deepEqual(JSON.parse(JSON.stringify(tags.keepAliveNames)), ['wel', 'user', 'RoleManage']);
  for (const name of tags.keepAliveNames) {
    assert.ok(!name.includes('/') && !name.includes('?'));
  }

  // 核验 permission.ts afterEach 会提取匹配组件的 name/__name 传入 addTag
  let afterEachHook;
  const recordedTags = [];
  const { setupPermissionGuards } = evaluateTs('src/permission.ts', {
    nprogress: { default: { configure() {}, start() {}, done() {} } },
    'nprogress/nprogress.css': {},
    '@/store/common': { useCommonStore: () => ({ setSearch() {}, setMenuVisible() {} }) },
    '@/store/tags': { useTagsStore: () => ({ addTag: t => recordedTags.push(t) }) },
    '@/store/user': { useUserStore: () => ({}) },
    '@/utils/auth': { getToken: () => 'tok' },
    '@/router/dynamic-router': { clearDynamicRoutes() {} },
    '@/lang': { t: key => key },
    '@/utils/workspaceView': {
      isAdminWorkspace: () => false,
      isWorkspaceHomePath: () => false,
      resolveWorkspaceHomeTitle: translate => translate('route.dashboard'),
    },
    '@/views/commerce/settingsNavigation': { isLegacyPaymentSection: () => false, paymentSectionToTab: () => '' },
  });
  setupPermissionGuards(
    {
      $dynamicRouter: { generateTitle: () => 'User', setTitle() {} },
      beforeEach() {},
      afterEach: fn => {
        afterEachHook = fn;
      },
      onError() {},
    },
    {}
  );
  afterEachHook(
    {
      name: '用户管理,101',
      path: '/system/user',
      fullPath: '/system/user?page=2',
      params: {},
      query: { page: '2' },
      meta: { keepAlive: true },
      matched: [{ components: { default: { __name: 'user' } } }],
    },
    null,
    undefined
  );
  assert.equal(recordedTags[0].componentName, 'user');
  tags.$dispose();
});

test('WO-11 L6d: listenFullscreen 返回清理函数可解除全部 4 个全屏监听；getAllStore 剥离前缀并隔离读写域', () => {
  const listeners = new Map();
  const documentStub = {
    addEventListener: (event, fn) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(fn);
    },
    removeEventListener: (event, fn) => {
      listeners.get(event)?.delete(fn);
    },
  };
  const util = evaluateTs(
    'src/utils/util.ts',
    {
      './validate': evaluateTs('src/utils/validate.ts', { '@/lang': { t: k => k } }),
      'crypto-js/sha256': {},
      'crypto-js/enc-base64': {},
    },
    { document: documentStub }
  );

  let called = 0;
  const unlisten = util.listenFullscreen(() => {
    called++;
  });
  assert.equal(typeof unlisten, 'function');
  for (const evt of [
    'fullscreenchange',
    'mozfullscreenchange',
    'webkitfullscreenchange',
    'msfullscreenchange',
  ]) {
    assert.equal(listeners.get(evt)?.size, 1);
    for (const fn of listeners.get(evt)) fn();
  }
  assert.equal(called, 4);

  unlisten();
  for (const evt of [
    'fullscreenchange',
    'mozfullscreenchange',
    'webkitfullscreenchange',
    'msfullscreenchange',
  ]) {
    assert.equal(listeners.get(evt)?.size, 0);
  }

  // getAllStore 前缀剥离与 session/local 隔离校验
  const localStorage = createStorage();
  const sessionStorage = createStorage();
  const storeUtil = evaluateTs(
    'src/utils/store.ts',
    {
      'utils/validate': evaluateTs('src/utils/validate.ts', { '@/lang': { t: k => k } }),
      '@/config/website': { default: { key: 'saber' } },
    },
    { window: { localStorage, sessionStorage } }
  );

  storeUtil.setStore({ name: 'shared', content: 'from-local' });
  storeUtil.setStore({ name: 'shared', content: 'from-session', type: 'session' });
  storeUtil.setStore({ name: 'onlyLocal', content: 123 });
  localStorage.setItem('external-third-party-key', 'ignored');
  sessionStorage.setItem('external-session-key', 'ignored');

  const localItems = storeUtil.getAllStore();
  assert.deepEqual(JSON.parse(JSON.stringify(localItems)), [
    { name: 'shared', content: 'from-local' },
    { name: 'onlyLocal', content: 123 },
  ]);

  const sessionItems = storeUtil.getAllStore({ type: 'session' });
  assert.deepEqual(JSON.parse(JSON.stringify(sessionItems)), [
    { name: 'shared', content: 'from-session' },
  ]);
});
