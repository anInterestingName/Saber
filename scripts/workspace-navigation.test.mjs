import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import ts from 'typescript';
import * as vue from 'vue';

const read = file => fs.readFileSync(file, 'utf8');

const loadLocaleObject = entryFile => {
  const cache = new Map();
  const loadSync = target => {
    const abs = path.resolve(target);
    if (cache.has(abs)) return cache.get(abs);
    const out = ts.transpileModule(read(abs), {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.CommonJS,
        esModuleInterop: true,
      },
      fileName: abs,
    }).outputText;
    const mod = { exports: {} };
    cache.set(abs, mod.exports);
    vm.runInNewContext(out, {
      exports: mod.exports,
      module: mod,
      require: spec => {
        const base = path.resolve(path.dirname(abs), spec);
        for (const candidate of [base, `${base}.ts`, path.join(base, 'index.ts')]) {
          if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
            return loadSync(candidate);
          }
        }
        throw new Error(`缺少语言包依赖 ${spec}`);
      },
    });
    cache.set(abs, mod.exports);
    return mod.exports;
  };
  const loaded = loadSync(entryFile);
  return loaded.default ?? loaded;
};

const zhLocale = loadLocaleObject('src/lang/locales/zh-cn/index.ts');
const enLocale = loadLocaleObject('src/lang/locales/en/index.ts');

const createTranslator = localeObj => (key, params = {}) => {
  const msg = key.split('.').reduce((acc, part) => acc?.[part], localeObj);
  if (msg === undefined) return key;
  return String(msg).replace(/\{(\w+)\}/g, (_, k) =>
    Object.hasOwn(params, k) ? String(params[k]) : `{${k}}`
  );
};

const tZh = createTranslator(zhLocale);
const tEn = createTranslator(enLocale);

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
      if (name.endsWith('.vue')) return { default: {} };
      throw new Error(`缺少测试依赖 ${name} (in ${file})`);
    },
    URL,
    URLSearchParams,
    Map,
    Set,
    WeakMap,
    WeakSet,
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
    setTimeout,
    clearTimeout,
    ...globals,
  });
  return mod.exports;
};

const workspaceView = evaluateTs('src/utils/workspaceView.ts', {
  '@/lang': {
    messages: { 'zh-cn': zhLocale, en: enLocale },
    t: tZh,
  },
});

const inboxRoute = evaluateTs('src/utils/inboxRoute.ts');

const mountSfcSetup = (file, modules = {}, options = {}) => {
  const source = read(file);
  const { descriptor } = parse(source, { filename: file });
  const { content } = compileScript(descriptor, { id: file });
  const code = ts.transpileModule(content, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
    },
    fileName: file,
  }).outputText;

  const mountedHooks = [];
  const beforeUnmountHooks = [];
  const emitted = [];
  const activeVue = {
    ...vue,
    onMounted: cb => mountedHooks.push(cb),
    onBeforeUnmount: cb => beforeUnmountHooks.push(cb),
    onUnmounted: cb => beforeUnmountHooks.push(cb),
    onActivated: () => {},
    onDeactivated: () => {},
  };

  const mergedModules = {
    vue: activeVue,
    ...modules,
  };

  const scope = vue.effectScope();
  let state;
  scope.run(() => {
    const mod = { exports: {} };
    vm.runInNewContext(code, {
      exports: mod.exports,
      module: mod,
      require: name => {
        if (Object.hasOwn(mergedModules, name)) return mergedModules[name];
        if (name.endsWith('.vue')) return { default: {} };
        throw new Error(`缺少组件测试依赖 ${name} (in ${file})`);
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
      setTimeout,
      clearTimeout,
      window: options.window || { addEventListener() {}, removeEventListener() {} },
      document: options.document || { activeElement: null },
      HTMLElement: options.HTMLElement || class HTMLElementStub {},
      HTMLButtonElement: options.HTMLButtonElement || class HTMLButtonElementStub {},
      ResizeObserver: options.ResizeObserver,
      ...(options.globals || {}),
    });

    const comp = mod.exports.default || mod.exports;
    if (typeof comp.setup === 'function') {
      state = comp.setup(options.props || {}, {
        emit: (event, ...args) => emitted.push({ event, args }),
        expose: () => {},
        attrs: {},
        slots: {},
      });
    } else {
      state = comp;
    }
  });

  return {
    descriptor,
    state,
    emitted,
    runMounted: async () => {
      for (const cb of mountedHooks) await cb();
    },
    runBeforeUnmount: () => {
      for (const cb of beforeUnmountHooks) cb();
    },
    dispose: () => scope.stop(),
  };
};

test('FE-01: workspaceView.isAdminWorkspace 严格按能力集合判定视角且不受顶部导航分组影响', () => {
  const { isAdminWorkspace } = workspaceView;

  // 超管、运营、财务、公告管理员 -> 管理端视角
  assert.equal(isAdminWorkspace({ isAdmin: true, permission: {} }), true);
  assert.equal(isAdminWorkspace({ isAdmin: false, permission: { 'commerce:catalog:view': true } }), true);
  assert.equal(isAdminWorkspace({ isAdmin: false, permission: { 'commerce:order:view': true } }), true);
  assert.equal(isAdminWorkspace({ isAdmin: false, permission: { 'commerce:payment:reconcile:view': true } }), true);
  assert.equal(isAdminWorkspace({ isAdmin: false, permission: { 'commerce:payment:refund': true } }), true);
  assert.equal(isAdminWorkspace({ isAdmin: false, permission: { 'notice:add': true } }), true);
  assert.equal(isAdminWorkspace({ isAdmin: false, permission: { 'notice:delete': true } }), true);
  assert.equal(isAdminWorkspace({ isAdmin: false, permission: { 'vpn:panel:view': true } }), true);
  assert.equal(isAdminWorkspace({ isAdmin: false, permission: { 'vpn:subscription:grant': true } }), true);
  assert.equal(isAdminWorkspace({ isAdmin: false, permission: { 'system:user:view': true } }), true);
  assert.equal(isAdminWorkspace({ isAdmin: false, permission: { '*': true } }), true);

  // 普通用户、买家、VIP、纯读者、显式 false -> 用户端视角
  assert.equal(isAdminWorkspace({ isAdmin: false, permission: {} }), false);
  assert.equal(isAdminWorkspace({ isAdmin: false, permission: null }), false);
  assert.equal(isAdminWorkspace({ isAdmin: false, permission: { 'commerce:shop:view': true, 'commerce:me:assets': true, 'commerce:me:orders': true } }), false);
  assert.equal(isAdminWorkspace({ isAdmin: false, permission: { 'vpn:subscription:self': true, 'vpn:subscription:link': true } }), false);
  assert.equal(isAdminWorkspace({ isAdmin: false, permission: { 'desk:notice:view': true } }), false);
  assert.equal(isAdminWorkspace({ isAdmin: false, permission: { 'system:user:view': false } }), false);

  // 验证函数签名与实现不依赖或读取随顶部分组变化的 menu 状态
  const permSnapshot = { 'commerce:payment:reconcile:view': true };
  assert.equal(isAdminWorkspace({ isAdmin: false, permission: permSnapshot, menu: [] }), true);
  assert.equal(isAdminWorkspace({ isAdmin: false, permission: permSnapshot, menu: [{ id: '1', path: '/commerce/shop' }] }), true);
  assert.equal(read('src/utils/workspaceView.ts').includes('userStore'), false);
});

test('FE-01: prependFixedHomeMenu 固定首位且去重，hasAuthorizedRoute 精确门控无 isAdmin 穿透', () => {
  const {
    WORKSPACE_HOME_PATH,
    isWorkspaceHomePath,
    collectAuthorizedRoutePaths,
    hasExactPermission,
    hasAuthorizedRoute,
    prependFixedHomeMenu,
  } = workspaceView;

  assert.equal(isWorkspaceHomePath('/'), true);
  assert.equal(isWorkspaceHomePath('/wel'), true);
  assert.equal(isWorkspaceHomePath('/wel/'), true);
  assert.equal(isWorkspaceHomePath('/wel/index'), true);
  assert.equal(isWorkspaceHomePath('/wel/index?tab=1#top'), true);
  assert.equal(isWorkspaceHomePath('/wel/other'), false);
  assert.equal(isWorkspaceHomePath(''), false);
  assert.equal(isWorkspaceHomePath(null), false);

  const rawMenus = [
    { id: '0', path: '/wel/index', name: '旧首页' },
    { id: '0b', path: '/wel', name: '重复欢迎页' },
    {
      id: '1',
      path: '/commerce',
      name: '在线商城',
      children: [
        { id: '1-1', path: '/commerce/shop', name: '商城选购' },
        { id: '1-2', path: '/external', name: '外链', meta: { target: '_blank' } },
      ],
    },
  ];
  const userNav = prependFixedHomeMenu(rawMenus, false, tZh);
  assert.equal(userNav.length, 2);
  assert.equal(userNav[0].id, '__workspace_home__');
  assert.equal(userNav[0].path, WORKSPACE_HOME_PATH);
  assert.equal(userNav[0].name, '首页');
  assert.equal(userNav[0].source, 'House');
  assert.equal(userNav[0].meta?.i18n, 'dashboard');
  assert.equal(userNav[1].path, '/commerce');
  assert.equal(rawMenus.length, 3, '不应原地修改原始菜单数组');

  const adminNavEn = prependFixedHomeMenu(rawMenus, true, tEn);
  assert.equal(adminNavEn[0].name, 'Workspace');
  assert.equal(adminNavEn[0].source, 'DataBoard');
  assert.equal(adminNavEn[0].meta?.i18n, 'workspace');

  const paths = collectAuthorizedRoutePaths(rawMenus);
  assert.equal(paths.has('/commerce/shop'), true);
  assert.equal(paths.has('/external'), false);

  // 即使 permission 中带 '*' 或外部有 isAdmin=true，hasExactPermission / hasAuthorizedRoute 也不做穿透
  const wildcardOnly = { '*': true, '*:*': true };
  assert.equal(hasExactPermission(wildcardOnly, 'commerce:shop:view'), false);
  assert.equal(hasAuthorizedRoute(wildcardOnly, paths, 'commerce:shop:view', '/commerce/shop'), false);
  assert.equal(hasAuthorizedRoute({ 'commerce:shop:view': true }, paths, 'commerce:shop:view', '/commerce/shop'), true);
  assert.equal(hasAuthorizedRoute({ 'commerce:shop:view': true }, new Set(), 'commerce:shop:view', '/commerce/shop'), false);
  assert.equal(
    hasAuthorizedRoute(
      { 'commerce:payment:refund': true },
      new Set(['/commerce/orders']),
      ['commerce:payment:recharge:view', 'commerce:payment:refund'],
      '/commerce/orders'
    ),
    true
  );
});

test('FE-01: permission.ts / tags.vue / user-actions.vue / search.vue 首页/工作台命名与跳转统一', () => {
  // 1. permission.ts 浏览器标题双视角对齐
  const userState = vue.reactive({ isAdmin: false, permission: {} });
  const recordedTitles = [];
  let afterEachHook;
  const { setupPermissionGuards } = evaluateTs('src/permission.ts', {
    nprogress: { __esModule: true, default: { configure() {}, start() {}, done() {} } },
    'nprogress/nprogress.css': {},
    '@/store/common': { useCommonStore: () => ({ setSearch() {}, setMenuVisible() {} }) },
    '@/store/tags': { useTagsStore: () => ({ addTag() {} }) },
    '@/store/user': { useUserStore: () => userState },
    '@/utils/auth': { getToken: () => 'tok' },
    '@/router/dynamic-router': { clearDynamicRoutes() {} },
    '@/lang': { t: tZh },
    '@/utils/workspaceView': workspaceView,
    '@/views/commerce/settingsNavigation': { isLegacyPaymentSection: () => false, paymentSectionToTab: () => '' },
  });
  setupPermissionGuards(
    {
      $dynamicRouter: {
        generateTitle: () => '动态路由标题',
        setTitle: title => recordedTitles.push(title),
      },
      beforeEach() {},
      afterEach: fn => {
        afterEachHook = fn;
      },
      onError() {},
    },
    {}
  );

  afterEachHook({ path: '/wel/index', fullPath: '/wel/index', params: {}, query: {}, meta: {}, matched: [{}] }, null, undefined);
  userState.permission = { 'commerce:order:view': true };
  afterEachHook({ path: '/wel/index', fullPath: '/wel/index', params: {}, query: {}, meta: {}, matched: [{}] }, null, undefined);
  afterEachHook({ path: '/system/user', fullPath: '/system/user', params: {}, query: {}, meta: {}, matched: [{}] }, null, undefined);
  assert.deepEqual(recordedTitles, ['首页', '工作台', '动态路由标题']);

  // 2. tags.vue 标签标题双视角对齐
  const tagsUser = vue.reactive({ isAdmin: false, permission: {} });
  const tagsMounted = mountSfcSetup('src/page/index/tags.vue', {
    'vue-i18n': { useI18n: () => ({ t: tZh }) },
    'vue-router': { useRouter: () => ({ push: async () => {}, $dynamicRouter: { generateTitle: item => item.name } }) },
    pinia: {
      storeToRefs: store => {
        if ('tagList' in store) {
          return {
            tagList: vue.ref(store.tagList),
            currentTag: vue.ref(store.currentTag),
            homeTag: vue.ref(store.homeTag),
          };
        }
        if ('setting' in store) {
          return { setting: vue.ref(store.setting) };
        }
        return vue.toRefs(store);
      },
    },
    '@element-plus/icons-vue': { MoreFilled: {}, Refresh: {} },
    '@/store/common': { useCommonStore: () => vue.reactive({ setting: { tag: true }, setRefresh() {}, setSearch() {} }) },
    '@/store/tags': { useTagsStore: () => vue.reactive({ tagList: [], currentTag: null, homeTag: { path: '/wel/index', fullPath: '/wel/index' } }) },
    '@/store/user': { useUserStore: () => tagsUser },
    '@/utils/workspaceView': workspaceView,
  });
  assert.equal(tagsMounted.state.generateTitle({ path: '/wel/index', fullPath: '/wel/index', name: 'dashboard' }), '首页');
  tagsUser.isAdmin = true;
  assert.equal(tagsMounted.state.generateTitle({ path: '/wel/index', fullPath: '/wel/index', name: 'dashboard' }), '工作台');
  assert.equal(tagsMounted.state.generateTitle({ path: '/system/user', fullPath: '/system/user', name: '用户管理' }), '用户管理');
  tagsMounted.dispose();

  // 3. user-actions.vue 头像下拉首页/工作台项与图标切换
  const actionUser = vue.reactive({
    userInfo: { userName: 'Alice' },
    isAdmin: false,
    permission: {},
    menuAll: [],
  });
  const actionMyAsset = vue.reactive({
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
  const pushedPaths = [];
  const actionsMounted = mountSfcSetup('src/page/index/user-actions.vue', {
    pinia: { storeToRefs: store => vue.toRefs(store) },
    'vue-i18n': { useI18n: () => ({ t: tZh }) },
    'vue-router': { useRouter: () => ({ push: p => pushedPaths.push(p), replace: async () => {} }) },
    '@element-plus/icons-vue': {
      ArrowDown: { name: 'ArrowDown' },
      ArrowRight: { name: 'ArrowRight' },
      CircleClose: { name: 'CircleClose' },
      DataBoard: { name: 'DataBoard' },
      House: { name: 'House' },
      Moon: { name: 'Moon' },
      Plus: { name: 'Plus' },
      Search: { name: 'Search' },
      Sunny: { name: 'Sunny' },
      SwitchButton: { name: 'SwitchButton' },
      Tickets: { name: 'Tickets' },
      User: { name: 'User' },
      Wallet: { name: 'Wallet' },
    },
    '@/utils/feedback': { confirmAction: async () => false, showWarningMessage() {} },
    '@/utils/session': { getAuthSession: () => null, StaleSessionError: class extends Error {} },
    '@/utils/rememberLogin': { clearRememberLoginPreference() {} },
    '@/utils/theme': { applyTheme() {}, resolveThemeMode: () => 'light' },
    '@/utils/workspaceView': workspaceView,
    '@/store/common': {
      useCommonStore: () =>
        vue.reactive({
          setting: { search: true, lock: true, debug: false, theme: 'light' },
          layoutMode: 'mix',
          isCollapse: false,
          isMobile: false,
          setSearch() {},
          setSetting() {},
        }),
    },
    '@/store/myAsset': { useMyAssetStore: () => actionMyAsset },
    '@/store/user': { useUserStore: () => actionUser },
    '@/components/user-avatar/main.vue': { default: {} },
    '@/components/status-tag/main.vue': { default: {} },
  });
  assert.equal(actionsMounted.state.homeTitle.value, '首页');
  assert.equal(actionsMounted.state.homeIcon.value.name, 'House');
  actionUser.permission = { 'system:role:view': true };
  assert.equal(actionsMounted.state.homeTitle.value, '工作台');
  assert.equal(actionsMounted.state.homeIcon.value.name, 'DataBoard');
  actionsMounted.state.handleDropdownCommand('dashboard');
  assert.deepEqual(pushedPaths, ['/wel/index']);
  actionsMounted.dispose();

  // 4. search.vue 命令面板跳过重复 /wel/index 菜单项并动态切换标题/关键词/图标
  const searchUser = vue.reactive({
    menu: [
      { id: 'old-home', path: '/wel/index', name: '旧首页' },
      { id: 'shop', path: '/commerce/shop', name: '商城选购' },
    ],
    isAdmin: false,
    permission: {},
  });
  const searchMounted = mountSfcSetup('src/page/index/search.vue', {
    'vue-i18n': { useI18n: () => ({ t: tZh }) },
    'vue-router': {
      useRoute: () => vue.reactive({ path: '/commerce/shop' }),
      useRouter: () => ({ push: () => {}, $dynamicRouter: { generateTitle: n => n.name } }),
    },
    pinia: { storeToRefs: store => vue.toRefs(store) },
    '@element-plus/icons-vue': {
      Clock: { name: 'Clock' },
      DataBoard: { name: 'DataBoard' },
      Document: { name: 'Document' },
      House: { name: 'House' },
      Monitor: { name: 'Monitor' },
      Moon: { name: 'Moon' },
      Search: { name: 'Search' },
      Sunny: { name: 'Sunny' },
      User: { name: 'User' },
    },
    '@/router/menu': { isElementMenuIcon: () => false },
    '@/router/menuIcons': { resolveElementMenuIcon: () => undefined },
    '@/store/common': { useCommonStore: () => vue.reactive({ isSearch: false, setting: { theme: 'light' }, setSearch() {}, setSetting() {} }) },
    '@/store/user': { useUserStore: () => searchUser },
    '@/utils/store': { getStore: () => [], setStore() {} },
    '@/utils/theme': { applyTheme() {} },
    '@/utils/validate': { validateNull: val => !val || (Array.isArray(val) && val.length === 0) },
    '@/utils/workspaceView': workspaceView,
  });
  assert.equal(searchMounted.state.flattenedMenu.value.some(item => item.subtitle === '/wel/index'), false);
  assert.equal(searchMounted.state.homeTitle.value, '首页');
  assert.equal(searchMounted.state.homeIcon.value.name, 'House');
  assert.equal(searchMounted.state.homeMeta.value.searchKeywords.includes('工作台'), true);
  assert.equal(searchMounted.state.homeMeta.value.searchKeywords.includes('首页'), true);
  searchUser.permission = { 'commerce:catalog:view': true };
  assert.equal(searchMounted.state.homeTitle.value, '工作台');
  assert.equal(searchMounted.state.homeIcon.value.name, 'DataBoard');
  searchMounted.dispose();
});

test('FE-02: logo.vue 语义按钮回 /wel/index，sidebar/index.vue 固定首位且不误显空菜单提示', () => {
  // 1. logo.vue 模板与行为校验
  const logoSrc = read('src/page/index/logo.vue');
  const logoTpl = parse(logoSrc, { filename: 'src/page/index/logo.vue' }).descriptor.template?.content ?? '';
  assert.equal(logoTpl.includes('<button'), true);
  assert.equal(logoTpl.includes('type="button"'), true);
  assert.equal(logoTpl.includes(':aria-label="logoAriaLabel"'), true);
  assert.equal(logoTpl.includes('@click="goHome"'), true);

  const logoUser = vue.reactive({ isAdmin: false, permission: {} });
  const logoRoutes = [];
  let mobileClosed = 0;
  const logoMounted = mountSfcSetup('src/page/index/logo.vue', {
    'vue-i18n': { useI18n: () => ({ t: tZh }) },
    'vue-router': { useRouter: () => ({ push: p => logoRoutes.push(p) }) },
    pinia: { storeToRefs: store => vue.toRefs(store) },
    '@/components/brand-mark/main.vue': { default: {} },
    '@/store/common': {
      useCommonStore: () =>
        vue.reactive({
          isCollapse: false,
          isHorizontal: false,
          isMobile: false,
          closeMobileMenu: () => {
            mobileClosed += 1;
          },
        }),
    },
    '@/store/siteConfig': {
      useSiteConfigStore: () =>
        vue.reactive({
          siteName: '',
          config: { logoUrl: '' },
        }),
    },
    '@/store/user': { useUserStore: () => logoUser },
    '@/utils/workspaceView': workspaceView,
  });
  assert.equal(logoMounted.state.logoAriaLabel.value, '返回首页');
  logoUser.isAdmin = true;
  assert.equal(logoMounted.state.logoAriaLabel.value, '返回工作台');
  logoMounted.state.goHome();
  assert.deepEqual(logoRoutes, ['/wel/index']);
  assert.equal(mobileClosed, 1);
  logoMounted.dispose();

  // 2. sidebar/index.vue 固定首页第 1 项与空菜单提示修复
  const sidebarSrc = read('src/page/index/sidebar/index.vue');
  const sidebarTpl = parse(sidebarSrc, { filename: 'src/page/index/sidebar/index.vue' }).descriptor.template?.content ?? '';
  assert.equal(sidebarTpl.includes('<sidebar-item :menu="displayMenu" />'), true);
  assert.equal(sidebarTpl.includes('displayMenu.length === 0 && !isHorizontal'), true);

  const sidebarUser = vue.reactive({ menu: [], isAdmin: false, permission: {} });
  const sidebarMounted = mountSfcSetup('src/page/index/sidebar/index.vue', {
    'vue-i18n': { useI18n: () => ({ t: tZh }) },
    'vue-router': { useRoute: () => vue.reactive({ path: '/wel/index', meta: {} }) },
    pinia: { storeToRefs: store => vue.toRefs(store) },
    '@element-plus/icons-vue': { ArrowLeft: {}, ArrowRight: {} },
    '@/composables/useNavHoverPill': {
      useNavHoverPill: () => ({
        pillClasses: vue.ref({}),
        pillStyle: vue.ref({}),
        hidePill: () => {},
        bindScrollHide: () => {},
      }),
    },
    '@/store/common': {
      useCommonStore: () =>
        vue.reactive({
          isHorizontal: false,
          layoutMode: 'mix',
          setting: { collapse: true },
          sidebarMode: 'vertical',
          isCollapse: false,
          isMobile: false,
        }),
    },
    '@/store/user': { useUserStore: () => sidebarUser },
    '@/utils/workspaceView': workspaceView,
  });
  assert.equal(sidebarMounted.state.displayMenu.value.length, 1);
  assert.equal(sidebarMounted.state.displayMenu.value[0].path, '/wel/index');
  assert.equal(sidebarMounted.state.displayMenu.value[0].name, '首页');
  sidebarUser.permission = { 'system:menu:view': true };
  assert.equal(sidebarMounted.state.displayMenu.value[0].name, '工作台');
  sidebarMounted.dispose();
});

test('FE-02: top-menu.vue 仅在 hasGroups 时渲染并在分组动态变化时重绑滚动监听与悬浮胶囊', async () => {
  const topMenuSrc = read('src/page/index/top/top-menu.vue');
  const topMenuDesc = parse(topMenuSrc, { filename: 'src/page/index/top/top-menu.vue' }).descriptor;
  const topMenuTpl = topMenuDesc.template?.content ?? '';
  assert.equal(topMenuTpl.includes('<div v-if="hasGroups" class="saber-top-menu-shell">'), true);
  assert.equal(topMenuTpl.includes('<template v-else'), false);
  assert.equal(topMenuSrc.includes('menuContainsPath'), false);

  const listeners = new Map();
  const wrapStub = {
    scrollWidth: 300,
    clientWidth: 400,
    scrollLeft: 0,
    addEventListener: (evt, fn) => listeners.set(evt, fn),
    removeEventListener: evt => listeners.delete(evt),
    querySelector: () => null,
  };
  const boundScrollTargets = [];
  let hidePillCount = 0;

  const topUser = vue.reactive({
    topMenuGroups: [],
    activeTopMenuId: '',
    GetTopMenu: async () => {},
    GetMenu: async () => [],
  });

  const mounted = mountSfcSetup('src/page/index/top/top-menu.vue', {
    'vue-i18n': { useI18n: () => ({ t: tZh, te: () => true }) },
    pinia: { storeToRefs: store => vue.toRefs(store) },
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
        hidePill: () => {
          hidePillCount += 1;
        },
        bindScrollHide: target => boundScrollTargets.push(target),
      }),
    },
    '@/router/menu': { isElementMenuIcon: () => false, resolveMenuIcon: () => 'Menu' },
    '@/router/menuIcons': { resolveElementMenuIcon: () => undefined },
    '@/store/user': { useUserStore: () => topUser },
    '@/config/website': { default: { firstPage: { path: '/wel/index' } } },
  });

  mounted.state.menuScrollbar.value = { wrapRef: wrapStub };
  await mounted.runMounted();
  // hasGroups 为 false 时，onMounted 不应绑定滚动监听
  assert.equal(boundScrollTargets.length, 0);

  // 动态变为有顶部分组后，watch(hasGroups) 应重绑滚动监听和悬浮胶囊
  topUser.topMenuGroups = [{ id: 'g1', name: '运营', code: 'commerce' }];
  await vue.nextTick();
  await vue.nextTick();
  assert.equal(listeners.has('scroll'), true);
  assert.equal(vue.toRaw(boundScrollTargets.at(-1)), wrapStub);
  assert.ok(hidePillCount >= 1);

  // 动态清空顶部分组后，应解绑并重置滚动溢出标志
  topUser.topMenuGroups = [];
  await vue.nextTick();
  await vue.nextTick();
  assert.equal(listeners.has('scroll'), false);
  assert.equal(boundScrollTargets.at(-1), null);
  assert.equal(mounted.state.hasOverflow.value, false);
  mounted.dispose();
});

test('FE-03: payment.ts getPaymentDiscrepancies 支持静默第 4 参数 silentError', async () => {
  const calls = [];
  const paymentApi = evaluateTs('src/api/commerce/payment.ts', {
    '@/axios': {
      __esModule: true,
      default: {
        get: async (url, cfg) => {
          calls.push({ url, cfg });
          return { data: { data: { records: [], total: 0 } } };
        },
        post: async () => ({ data: { data: {} } }),
      },
    },
    '@/utils/idempotency': { createIdempotencyKey: () => 'idem-1' },
  });

  await paymentApi.getPaymentDiscrepancies(1, 1, { merchant_id: '', state: 'OPEN' });
  await paymentApi.getPaymentDiscrepancies(1, 1, { merchant_id: '', state: 'OPEN' }, true);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].cfg.meta, undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(calls[1].cfg.meta)), { silentError: true });
});

test('FE-03: wel/index.vue 权限+路由双门控、VIP/管理端零多余请求隔离、inboxRoute 复用与公告抽屉联动', async () => {
  const welSrc = read('src/views/wel/index.vue');
  const welDesc = parse(welSrc, { filename: 'src/views/wel/index.vue' }).descriptor;
  const welTpl = welDesc.template?.content ?? '';

  // 1. 静态约束：移除 useCommerceAction，保留余额元格式且无 pointsUnit / formatPoints
  assert.equal(welSrc.includes('useCommerceAction'), false);
  assert.equal(welTpl.includes(':title="workspaceTitle"'), true);
  assert.equal(welTpl.includes('formatBalanceMoney(assetAccount?.available)'), true);
  assert.equal(welTpl.includes('formatBalanceMoney(order.total_points)'), true);
  assert.equal(welTpl.includes('pointsUnit'), false);
  assert.equal(welSrc.includes('formatPoints'), false);
  assert.equal(welTpl.includes('<notice-reader-drawer'), true);

  const createWelHarness = (initialUser, initialRoutePath = '/wel/index') => {
    const apiCalls = [];
    const setTitles = [];
    const pushedRoutes = [];
    const userState = vue.reactive({
      sessionGeneration: 1,
      userInfo: { userId: 'u1', userName: 'Tester', account: 'tester' },
      tenantId: '000000',
      roles: ['user'],
      isAdmin: false,
      permission: {},
      menu: [],
      menuAll: [],
      ...initialUser,
    });
    const inboxStoreStub = vue.reactive({
      unreadCount: 1,
      openCount: 2,
      fetchSummary: async silent => {
        apiCalls.push({ api: 'fetchSummary', silent });
      },
      syncSummaryCounts: counts => {
        apiCalls.push({ api: 'syncSummaryCounts', counts });
        if (counts.unread_count !== undefined) inboxStoreStub.unreadCount = Number(counts.unread_count);
        if (counts.open_action_count !== undefined) inboxStoreStub.openCount = Number(counts.open_action_count);
      },
      markRead: async id => {
        apiCalls.push({ api: 'markRead', id });
      },
      onMessage: () => () => {},
      onResolved: () => () => {},
    });

    const mounted = mountSfcSetup(
      'src/views/wel/index.vue',
      {
        pinia: { storeToRefs: store => vue.toRefs(store) },
        'vue-i18n': { useI18n: () => ({ t: tZh, te: key => tZh(key) !== key }) },
        'vue-router': {
          useRoute: () => vue.reactive({ path: initialRoutePath }),
          useRouter: () => ({
            push: loc => pushedRoutes.push(loc),
            $dynamicRouter: {
              generateTitle: node => node.name,
              setTitle: title => setTitles.push(title),
            },
          }),
        },
        '@element-plus/icons-vue': {
          Bell: {},
          Connection: {},
          DocumentChecked: {},
          Grid: {},
          Refresh: {},
          ShoppingBag: {},
          Tickets: {},
          User: {},
        },
        '@/api/commerce/payment': {
          listRefundReviews: async (current, size, query, silent) => {
            apiCalls.push({ api: 'listRefundReviews', current, size, query, silent });
            return { pending_count: 4, manual_confirm_count: 1 };
          },
          getPaymentDiscrepancies: async (current, size, query, silent) => {
            apiCalls.push({ api: 'getPaymentDiscrepancies', current, size, query, silent });
            return { total: 3, records: [] };
          },
        },
        '@/api/commerce/selfService': {
          getMyAsset: async silent => {
            apiCalls.push({ api: 'getMyAsset', silent });
            return { id: 'a1', available: '1200', status: 1 };
          },
          getOrders: async (silent, current, size) => {
            apiCalls.push({ api: 'getOrders', silent, current, size });
            return { records: [{ id: 'o1', total_points: '500' }] };
          },
        },
        '@/api/desk/inbox': {
          listMyInbox: async (current, size, query, silent) => {
            apiCalls.push({ api: 'listMyInbox', current, size, query, silent });
            if (!query?.action_status) {
              return { records: [], unread_count: 7, open_action_count: 2 };
            }
            return { records: [] };
          },
        },
        '@/api/desk/notice': {
          getList: async (current, size, query, silent) => {
            apiCalls.push({ api: 'getNoticeList', current, size, query, silent });
            return { data: { data: { records: [{ id: 'n1', title: '系统维护公告', releaseTime: '2026-12-07' }] } } };
          },
          getNoticeUnreadSummary: async () => ({ unread_count: 0 }),
          markAllNoticesRead: async () => ({ unread_count: 0, watermark: '' }),
        },
        '@/api/vpn/subscriptions': {
          listMySubscriptions: async (current, size) => {
            apiCalls.push({ api: 'listMySubscriptions', current, size });
            return { data: { data: { records: [] } } };
          },
        },
        '@/components/page-container/main.vue': { default: {} },
        '@/components/status-tag/main.vue': { default: {} },
        '@/router/menu': { isElementMenuIcon: () => false },
        '@/router/menuIcons': { resolveElementMenuIcon: () => undefined },
        '@/store/inbox': { useInboxStore: () => inboxStoreStub },
        '@/store/myAsset': {
          useMyAssetStore: () => ({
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
            syncFromAccount: next => {
              apiCalls.push({ api: 'syncFromAccount', next });
            },
            reset() {},
          }),
        },
        '@/store/realtime': { useRealtimeStore: () => ({ onEvent: () => () => {} }) },
        '@/store/user': { useUserStore: () => userState },
        '@/utils/feedback': {
          showSuccessMessage() {},
          showWarningMessage() {},
        },
        '@/utils/inboxRoute': inboxRoute,
        '@/utils/validate': { validateNull: v => !v || (Array.isArray(v) && v.length === 0) },
        '@/utils/workspaceView': workspaceView,
        '@/views/commerce/selfServicePresentation': {
          formatBalanceMoney: val => `¥${Number(val || 0) / 100}`,
          formatDateTime: v => v || '',
          orderFulfillmentMeta: () => ({ tagType: 'success', label: '已完成' }),
        },
        '@/views/vpn/accountPresentation': {
          dateText: v => v || '',
          expiryCountdown: () => undefined,
        },
      },
      {
        globals: {
          AbortController: class AbortControllerStub {
            signal = { aborted: false };
            abort() {
              this.signal.aborted = true;
            }
          },
        },
      }
    );

    return { mounted, apiCalls, setTitles, pushedRoutes, userState };
  };

  const flushPromises = () => new Promise(resolve => setTimeout(resolve, 0));

  // 2. 普通无买家权限用户：零渲染、零买家/VIP/管理端多余请求，公告可点击打开只读抽屉
  {
    const { mounted, apiCalls, setTitles } = createWelHarness({
      isAdmin: false,
      permission: { 'desk:notice:view': true },
      menuAll: [],
    });
    await flushPromises();
    assert.equal(mounted.state.workspaceTitle.value, '首页');
    assert.equal(setTitles.at(-1), '首页');
    assert.equal(mounted.state.isAdminView.value, false);
    assert.equal(mounted.state.canViewShop.value, false);
    assert.equal(mounted.state.canViewAssets.value, false);
    assert.equal(mounted.state.canViewOrders.value, false);
    assert.equal(mounted.state.canViewSubscriptions.value, false);
    assert.equal(mounted.state.canManageNotices.value, false);
    assert.equal(apiCalls.some(c => ['getMyAsset', 'listMySubscriptions', 'getOrders', 'listRefundReviews', 'getPaymentDiscrepancies', 'fetchSummary'].includes(c.api)), false);
    assert.deepEqual(
      JSON.parse(JSON.stringify(apiCalls.find(c => c.api === 'syncSummaryCounts')?.counts)),
      { unread_count: 7, open_action_count: 2 }
    );

    // 复用 inboxRoute 且屏蔽无权限路径
    assert.equal(
      mounted.state.resolveAuthorizedInboxTarget({
        event_type: 'PAYMENT_REFUND_PENDING',
        biz_id: 'r1',
        action_url: '/commerce/orders',
      }),
      null
    );
    assert.equal(
      mounted.state.resolveAuthorizedInboxTarget({
        event_type: 'SYSTEM',
        biz_id: 'u1',
        action_url: '/info/index',
      }),
      '/info/index'
    );

    // 点击公告打开 notice-reader-drawer
    mounted.state.openNoticeReader('n1');
    assert.equal(mounted.state.noticeDrawerVisible.value, true);
    assert.equal(mounted.state.selectedNoticeId.value, 'n1');
    mounted.dispose();
  }

  // 3. 非 VIP 买家 vs VIP 用户隔离：仅有权且有菜单才请求对应模块
  {
    const { mounted, apiCalls } = createWelHarness({
      isAdmin: false,
      permission: {
        'commerce:shop:view': true,
        'commerce:me:assets': true,
        'commerce:me:orders': true,
        // 有权限但无菜单路由时，双门控仍必须拦截
        'vpn:subscription:self': true,
      },
      menuAll: [
        { id: '1', path: '/commerce/shop', name: '商城选购' },
        { id: '2', path: '/commerce/my-assets', name: '我的余额' },
        { id: '3', path: '/commerce/my-orders', name: '我的订单' },
      ],
    });
    await flushPromises();
    assert.equal(mounted.state.canViewAssets.value, true);
    assert.equal(mounted.state.canViewOrders.value, true);
    assert.equal(mounted.state.canViewSubscriptions.value, false);
    assert.equal(apiCalls.some(c => c.api === 'getMyAsset' && c.silent === true), true);
    assert.equal(apiCalls.some(c => c.api === 'getOrders' && c.silent === true), true);
    assert.equal(apiCalls.some(c => c.api === 'listMySubscriptions'), false);
    mounted.dispose();
  }

    // 3b. VIP 用户（精确拥有 vpn:subscription:self + /vpn/my-subscriptions）正常拉取订阅
    {
      const vipHarness = createWelHarness({
        isAdmin: false,
        permission: { 'vpn:subscription:self': true },
        menuAll: [{ id: '4', path: '/vpn/my-subscriptions', name: '我的订阅' }],
      });
      await flushPromises();
      assert.equal(vipHarness.mounted.state.isAdminView.value, false);
      assert.equal(vipHarness.mounted.state.canViewSubscriptions.value, true);
      assert.equal(vipHarness.apiCalls.some(c => c.api === 'listMySubscriptions'), true);
      assert.equal(vipHarness.apiCalls.some(c => ['getMyAsset', 'getOrders'].includes(c.api)), false);
      vipHarness.mounted.dispose();
    }

  // 4. 管理端工作台：静默请求退款审核与对账差异计数，绝不发买家个人请求，且无 isAdmin 穿透
  {
    const { mounted, apiCalls, setTitles } = createWelHarness({
      isAdmin: true,
      permission: {
        'commerce:payment:refund': true,
        'commerce:payment:reconcile:view': true,
      },
      menuAll: [
        { id: '10', path: '/commerce/orders', name: '订单与售后' },
        { id: '11', path: '/commerce/reconciliation', name: '账目对账' },
        { id: '12', path: '/desk/notice', name: '通知公告' },
        { id: '13', path: '/commerce/shop', name: '商城选购' },
      ],
    });
    await flushPromises();
    assert.equal(mounted.state.isAdminView.value, true);
    assert.equal(mounted.state.workspaceTitle.value, '工作台');
    assert.equal(setTitles.at(-1), '工作台');
    // 无精确买家权限时，即使 isAdmin=true 且菜单含 /commerce/shop，也绝不穿透
    assert.equal(mounted.state.canViewShop.value, false);
    assert.equal(mounted.state.canViewRefundReviews.value, true);
    assert.equal(mounted.state.canViewPaymentDiscrepancies.value, true);
    assert.equal(mounted.state.canManageNotices.value, true);
    assert.equal(mounted.state.pendingRefundCount.value, 4);
    assert.equal(mounted.state.manualConfirmCount.value, 1);
    assert.equal(mounted.state.openDiscrepancyCount.value, 3);

    const refundCall = apiCalls.find(c => c.api === 'listRefundReviews');
    assert.deepEqual(JSON.parse(JSON.stringify(refundCall)), {
      api: 'listRefundReviews',
      current: 1,
      size: 1,
      query: {},
      silent: true,
    });
    const discrepancyCall = apiCalls.find(c => c.api === 'getPaymentDiscrepancies');
    assert.deepEqual(JSON.parse(JSON.stringify(discrepancyCall)), {
      api: 'getPaymentDiscrepancies',
      current: 1,
      size: 1,
      query: { merchant_id: '', state: 'OPEN' },
      silent: true,
    });
    assert.equal(apiCalls.some(c => ['getMyAsset', 'listMySubscriptions', 'getOrders'].includes(c.api)), false);
    // quickLinks 排除 /wel/index
    assert.equal(mounted.state.quickLinks.value.some(item => item.path === '/wel/index'), false);
    // 已授权 /commerce/orders 时，收件箱深链可正常跳转
    assert.deepEqual(
      JSON.parse(
        JSON.stringify(
          mounted.state.resolveAuthorizedInboxTarget({
            event_type: 'PAYMENT_REFUND_PENDING',
            biz_id: 'r1',
            action_url: '/commerce/orders',
          })
        )
      ),
      { path: '/commerce/orders', query: { tab: 'refund-review', refund_id: 'r1' } }
    );
    mounted.dispose();
  }
});

test('FE-03: notice-reader-drawer.vue 复用 DetailDrawer + useRemoteDetail + getNotice + sanitizeNoticeHtml + NoticeViewer', async () => {
  const drawerSrc = read('src/views/wel/components/notice-reader-drawer.vue');
  const drawerTpl = parse(drawerSrc, { filename: 'src/views/wel/components/notice-reader-drawer.vue' }).descriptor.template?.content ?? '';

  assert.equal(drawerTpl.includes('<detail-drawer'), true);
  assert.equal(drawerTpl.includes('<notice-viewer'), true);
  assert.equal(drawerTpl.includes('<notice-editor'), false);
  assert.equal(drawerTpl.includes('<el-empty'), true);
  assert.equal(drawerTpl.includes('<el-drawer'), false);
  assert.equal(drawerTpl.includes('<el-alert'), false);

  const requestedIds = [];
  const props = vue.reactive({
    modelValue: true,
    noticeId: 'notice-101',
    canManageNotices: true,
  });

  const detailRef = vue.ref(null);
  const loadingRef = vue.ref(false);
  const failedRef = vue.ref(false);
  let noticeContent = '<p>系统将于今晚维护</p><script>alert(1)</script>';

  const mounted = mountSfcSetup(
    'src/views/wel/components/notice-reader-drawer.vue',
    {
      'vue-i18n': { useI18n: () => ({ t: tZh }) },
      '@/api/desk/notice': {
        getNotice: async id => {
          requestedIds.push(id);
          return {
            data: {
              data: {
                id,
                title: '系统维护公告',
                category: 1,
                releaseTime: '2026-12-07 20:00:00',
                content: noticeContent,
              },
            },
          };
        },
        markNoticeRead: async () => ({ unread_count: 0 }),
      },
      '@/store/realtime': {
        useRealtimeStore: () => ({ onEvent: () => () => {} }),
      },
      '@/utils/feedback': {
        showWarningMessage() {},
      },
      '@/composables/useRemoteDetail': {
        useRemoteDetail: fetcher => ({
          data: detailRef,
          loading: loadingRef,
          failed: failedRef,
          load: async id => {
            loadingRef.value = true;
            try {
              detailRef.value = await fetcher(id);
              failedRef.value = false;
            } catch {
              failedRef.value = true;
            } finally {
              loadingRef.value = false;
            }
          },
          clear: () => {
            detailRef.value = null;
          },
        }),
      },
      '@/utils/noticeHtml': {
        sanitizeNoticeHtml: html => String(html || '').replace(/<script[\s\S]*?<\/script>/gi, ''),
        hasNoticeHtmlCompatibilityRisk: html => String(html || '').includes('<script'),
        isNoticeHtmlEmpty: html => !String(html || '').replace(/<[^>]+>/g, '').trim(),
      },
    },
    { props }
  );

  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(requestedIds, ['notice-101']);
  assert.equal(mounted.state.compatibilityRisk.value, true);
  assert.equal(mounted.state.safeHtml.value, '<p>系统将于今晚维护</p>');
  assert.equal(mounted.state.isEmptyContent.value, false);

  // 点击管理公告应先关闭抽屉再派发 manage 事件
  let closeCalls = 0;
  await mounted.state.handleManage(async () => {
    closeCalls += 1;
  });
  assert.equal(closeCalls, 1);
  assert.equal(mounted.emitted.some(e => e.event === 'manage'), true);

  // 空正文场景
  noticeContent = '<p>   </p>';
  mounted.state.handleRetry();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(mounted.state.isEmptyContent.value, true);

  // 关闭清理详情
  props.modelValue = false;
  await vue.nextTick();
  assert.equal(detailRef.value, null);
  mounted.dispose();
});
