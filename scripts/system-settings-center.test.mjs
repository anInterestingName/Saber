// 统一系统设置中心（REQ-2026-055）全链路前端自动化单测：
// 覆盖外观 delta 优先级、siteConfig 快照防 FOUC、受控 Markdown 防 XSS、
// 功能开关域筛选/高危确认/48302 冲突恢复/只读裁剪、设置文档边界与登录/注册/找回密码联动。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import vm from 'node:vm';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
import { createPinia, defineStore, setActivePinia } from 'pinia';
import ts from 'typescript';
import * as vue from 'vue';

const requireVue = createRequire(import.meta.resolve('vue'));
const { renderToString } = requireVue('@vue/server-renderer');

const read = file => fs.readFileSync(file, 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));
const flush = () => new Promise(resolve => setTimeout(resolve, 0));

class MockBladeBusinessError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'BladeBusinessError';
    this.code = code;
  }
}

class MockStaleSessionError extends Error {
  constructor() {
    super('stale session');
    this.name = 'StaleSessionError';
  }
}

const createMemoryStorage = (initial = {}) => {
  const map = new Map(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    key: idx => [...map.keys()][idx] ?? null,
    getItem: key => (map.has(String(key)) ? map.get(String(key)) : null),
    setItem: (key, value) => {
      map.set(String(key), String(value));
    },
    removeItem: key => {
      map.delete(String(key));
    },
    clear: () => {
      map.clear();
    },
  };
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
      if (name.endsWith('.vue')) return { default: {} };
      throw new Error(`Unexpected dependency ${name} in ${file}`);
    },
    URL,
    URLSearchParams,
    AbortController,
    TextEncoder,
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
    setInterval: () => 1,
    clearInterval: () => {},
    ...globals,
  });
  return mod.exports;
};

const mountSfcSetup = (file, modules = {}, options = {}) => {
  const source = read(file);
  const { descriptor, errors } = parse(source, { filename: file });
  assert.equal(errors.length, 0, `Failed to parse ${file}: ${errors}`);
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
  const unmountHooks = [];
  const emitted = [];
  let exposed = {};
  let leaveGuard;

  const activeVue = {
    ...vue,
    onMounted: cb => mountedHooks.push(cb),
    onBeforeUnmount: cb => unmountHooks.push(cb),
    onUnmounted: cb => unmountHooks.push(cb),
  };

  const mergedModules = {
    vue: activeVue,
    ...modules,
  };

  const scope = vue.effectScope();
  let setupReturn;
  scope.run(() => {
    const mod = { exports: {} };
    vm.runInNewContext(code, {
      exports: mod.exports,
      module: mod,
      require: name => {
        if (name === 'vue-router' && !Object.hasOwn(mergedModules, 'vue-router')) {
          return {
            onBeforeRouteLeave: fn => {
              leaveGuard = fn;
            },
          };
        }
        if (Object.hasOwn(mergedModules, name)) return mergedModules[name];
        if (name.endsWith('.vue')) return { default: {} };
        throw new Error(`Unexpected dependency ${name} in ${file}`);
      },
      URL,
      URLSearchParams,
      AbortController,
      TextEncoder,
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
      setInterval: () => 1,
      clearInterval: () => {},
      ...(options.globals || {}),
    });
    const comp = mod.exports.default || mod.exports;
    setupReturn = comp.setup(options.props || {}, {
      emit: (event, ...args) => emitted.push({ event, args }),
      expose: obj => {
        exposed = obj;
      },
      attrs: {},
      slots: {},
    });
  });

  return {
    descriptor,
    exposed,
    setupReturn,
    emitted,
    leaveGuard,
    runMounted: async () => {
      for (const cb of mountedHooks) await cb();
    },
    runUnmount: () => {
      for (const cb of unmountHooks) cb();
    },
    dispose: () => {
      for (const cb of unmountHooks) cb();
      scope.stop();
    },
  };
};

const renderTemplateHtml = async (file, state, extraComponents = {}) => {
  const source = read(file);
  const template = parse(source, { filename: file }).descriptor.template.content;
  const compiled = compileTemplate({
    source: template,
    filename: file,
    id: `ssr-${file}`,
  });
  assert.equal(compiled.errors.length, 0, `Template compile error in ${file}: ${compiled.errors}`);
  const code = ts.transpileModule(compiled.code, {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, require: () => vue });
  const app = vue.createSSRApp({ setup: () => state, render: exports.render });
  const passthrough = {
    setup:
      (_props, { slots }) =>
      () =>
        vue.h('div', slots.default?.()),
  };
  for (const name of [
    'app-dialog',
    'auth-layout',
    'inline-hint',
    'status-tag',
    'el-empty',
    'el-checkbox',
    'user-login',
    'register-form',
    'forgot-password',
    'legal-doc-dialog',
  ]) {
    app.component(name, passthrough);
  }
  app.component('el-button', {
    props: ['disabled'],
    setup:
      (props, { slots }) =>
      () =>
        vue.h('button', { disabled: props.disabled }, slots.default?.()),
  });
  for (const [name, comp] of Object.entries(extraComponents)) {
    app.component(name, comp);
  }
  return renderToString(app);
};

const themeUtils = evaluateTs('src/utils/theme.ts');
const useFormDirty = evaluateTs('src/composables/useFormDirty.ts', { vue }).useFormDirty;
const validateUtils = evaluateTs('src/utils/validate.ts', { '@/lang': { t: k => k } });

const defaultWebsite = {
  key: 'saber',
  defaultTenantId: '000000',
  tenantMode: true,
  loginTenantVisible: false,
  firstPage: { path: '/wel/index' },
  setting: {
    theme: 'system',
    colorPrimary: '#2563eb',
    sidebarTheme: 'auto',
    layout: 'mix',
    contentWidth: 'fixed',
    sidebar: 'vertical',
    menu: true,
    tag: false,
    debug: false,
    collapse: true,
    search: false,
    lock: true,
    fullscreen: false,
  },
};

// =============================================================================
// Suite 1: useCommonStore 外观 delta 覆盖优先级、历史存储迁移与 resetSetting()
// =============================================================================

test('AC-006: useCommonStore 严格遵守 个人偏好 > 租户默认 > website.setting，迁移历史全量存储且 resetSetting 回退租户默认', () => {
  const storeBag = new Map();
  const snapshotStorage = createMemoryStorage({
    'saber:site-config-snapshot': JSON.stringify({
      schemaVersion: 1,
      tenantId: '000000',
      savedAt: Date.now(),
      config: {
        tenantId: '000000',
        siteName: 'Tenant Portal',
        appearance: {
          theme: 'light',
          colorPrimary: '#059669',
          sidebarTheme: 'dark',
          layout: 'top',
          contentWidth: 'fluid',
          tag: true,
          collapse: false,
          search: true,
        },
      },
    }),
  });

  // 模拟升级前历史全量存储：用户仅手动切过 theme='dark'，layout='mix' 为旧默认值
  storeBag.set('setting', {
    ...defaultWebsite.setting,
    theme: 'dark',
    layout: 'mix',
  });

  const commonMod = evaluateTs(
    'src/store/common.ts',
    {
      pinia: { defineStore },
      dayjs: { __esModule: true, default: { locale() {} } },
      'dayjs/locale/zh-cn': {},
      '@/config/website': { __esModule: true, default: defaultWebsite },
      '@/lang': { setI18nLanguage() {} },
      '@/lang/locale': {
        normalizeLanguage: lang => (lang === 'en' ? 'en' : 'zh-cn'),
        toHtmlLang: lang => (lang === 'en' ? 'en' : 'zh-CN'),
      },
      '@/utils/store': {
        getStore: ({ name }) => storeBag.get(name),
        setStore: ({ name, content }) => storeBag.set(name, content),
        removeStore: ({ name }) => storeBag.delete(name),
      },
      '@/utils/session': {
        getAuthSession: () => ({ tenantId: '000000' }),
      },
      '@/utils/theme': themeUtils,
      '@/utils/util': { SIDEBAR_MOBILE_BREAKPOINT: 992 },
    },
    {
      window: { localStorage: snapshotStorage, innerWidth: 1440 },
      document: { documentElement: { lang: '' } },
    }
  );

  // 1. migrateLegacySettingToOverrides 只提取与 website.setting 不同的差异字段，不锁死旧 layout='mix'
  const migrated = commonMod.migrateLegacySettingToOverrides(
    { ...defaultWebsite.setting, theme: 'dark', layout: 'mix' },
    defaultWebsite.setting
  );
  assert.deepEqual(plain(migrated), { theme: 'dark' });

  // 2. 冷启动自动读取快照租户默认 + 迁移个人覆盖：theme 保持个人 'dark'，layout 跟随租户快照 'top'
  setActivePinia(createPinia());
  const common = commonMod.useCommonStore();
  assert.equal(storeBag.get('settingVersion'), 'delta-v1');
  assert.deepEqual(plain(common.userOverrides), { theme: 'dark' });
  assert.equal(common.setting.theme, 'dark', '个人偏好覆盖租户默认 theme');
  assert.equal(common.setting.layout, 'top', '未改动字段自动跟随冷启动租户快照 layout');
  assert.equal(common.setting.colorPrimary, '#059669');
  assert.equal(common.setting.contentWidth, 'fluid');
  assert.equal(common.hasUserOverrides, true);

  // 3. 租户默认外观动态更新时，未改动字段同步跟随，已显式覆盖的字段不被覆盖
  common.setLayout('side');
  assert.deepEqual(plain(common.userOverrides), { theme: 'dark', layout: 'side' });
  common.applyTenantDefaultAppearance({
    theme: 'light',
    colorPrimary: '#7c3aed',
    sidebarTheme: 'dark',
    layout: 'top',
    contentWidth: 'fixed',
    tag: true,
    collapse: false,
    search: true,
  });
  assert.equal(common.setting.theme, 'dark', '显式 theme 不被租户默认覆盖');
  assert.equal(common.setting.layout, 'side', '显式 layout 不被租户默认覆盖');
  assert.equal(common.setting.colorPrimary, '#7c3aed', '未覆写主色同步更新为租户默认');
  assert.equal(common.setting.contentWidth, 'fixed', '未覆写内容宽度同步更新为租户默认');

  // 4. resetSetting() 清空个人覆盖并回落至当前租户默认外观（而非硬回落 website.setting）
  common.resetSetting();
  assert.deepEqual(plain(common.userOverrides), {});
  assert.equal(common.hasUserOverrides, false);
  assert.equal(common.setting.theme, 'light');
  assert.equal(common.setting.layout, 'top');
  assert.equal(common.setting.colorPrimary, '#7c3aed');

  // 5. 若租户默认外观清空，则回落至 website.setting 静态兜底
  common.applyTenantDefaultAppearance(null);
  assert.equal(common.setting.theme, defaultWebsite.setting.theme);
  assert.equal(common.setting.layout, defaultWebsite.setting.layout);
  assert.equal(common.setting.colorPrimary, defaultWebsite.setting.colorPrimary);

  // 6. 跨租户或缺失 tenantId 的本地快照不得被 commonStore 冷启动复用
  const crossTenantStorage = createMemoryStorage({
    'saber:site-config-snapshot': JSON.stringify({
      schemaVersion: 1,
      tenantId: '999999',
      config: { tenantId: '999999', appearance: { layout: 'top', theme: 'dark' } },
    }),
  });
  const commonCrossMod = evaluateTs(
    'src/store/common.ts',
    {
      pinia: { defineStore },
      dayjs: { __esModule: true, default: { locale() {} } },
      'dayjs/locale/zh-cn': {},
      '@/config/website': { __esModule: true, default: defaultWebsite },
      '@/lang': { setI18nLanguage() {} },
      '@/lang/locale': {
        normalizeLanguage: lang => (lang === 'en' ? 'en' : 'zh-cn'),
        toHtmlLang: lang => (lang === 'en' ? 'en' : 'zh-CN'),
      },
      '@/utils/store': {
        getStore: () => undefined,
        setStore() {},
        removeStore() {},
      },
      '@/utils/session': {
        getAuthSession: () => ({ tenantId: '000000' }),
      },
      '@/utils/theme': themeUtils,
      '@/utils/util': { SIDEBAR_MOBILE_BREAKPOINT: 992 },
    },
    {
      window: { localStorage: crossTenantStorage, innerWidth: 1440 },
      document: { documentElement: { lang: '' } },
    }
  );
  setActivePinia(createPinia());
  const crossCommon = commonCrossMod.useCommonStore();
  assert.equal(crossCommon.setting.layout, defaultWebsite.setting.layout);
  assert.equal(crossCommon.setting.theme, defaultWebsite.setting.theme);
});

// =============================================================================
// Suite 2: useSiteConfigStore 快照防 FOUC、并发去重、失败降级、协议清洗与刷新
// =============================================================================

test('AC-005/AC-006/AC-010: useSiteConfigStore 同步冷启动快照、并发去重、失败降级、协议清洗与 refreshSiteConfig 刷新同步', async () => {
  const storage = createMemoryStorage({
    'saber:site-config-snapshot': JSON.stringify({
      schemaVersion: 1,
      tenantId: '000000',
      savedAt: Date.now(),
      config: {
        tenantId: '000000',
        siteName: 'Snapshot Brand',
        logoUrl: 'javascript:alert(1)',
        icpUrl: 'https://beian.miit.gov.cn',
        appearance: { layout: 'top', theme: 'dark', colorPrimary: '#4f46e5' },
        legal: {
          showLinks: true,
          requireCheckboxOnRegister: true,
          showLoginImplicitNotice: true,
          terms: { mode: 'url', title: 'Terms', version: 'v1', url: 'http://evil.example/t', content: '' },
          privacy: { mode: 'url', title: 'Privacy', version: 'v1', url: 'https://example.com/privacy', content: '' },
        },
        docVersions: { general: '2', legal: '3' },
      },
    }),
  });

  let currentSession = { tenantId: '000000' };
  let fetchCount = 0;
  let pendingResolve;
  let nextFetchBehavior = 'deferred';

  const siteConfigMod = evaluateTs(
    'src/store/siteConfig.ts',
    {
      vue,
      pinia: { defineStore },
      '@/config/website': { __esModule: true, default: defaultWebsite },
      '@/utils/session': { getAuthSession: () => currentSession },
      '@/utils/theme': themeUtils,
      '@/api/system/settingsCenter': {
        getPublicSiteConfig: async tenantId => {
          fetchCount += 1;
          if (nextFetchBehavior === 'fail') {
            throw new Error('network down');
          }
          if (nextFetchBehavior === 'deferred') {
            return await new Promise(resolve => {
              pendingResolve = resolve;
            });
          }
          return {
            tenantId: tenantId || '000000',
            siteName: `Live-${tenantId || '000000'}-${fetchCount}`,
            loginHeadline: 'Hello',
            loginSubtitle: 'Sub',
            logoUrl: 'https://cdn.example.com/live.png',
            supportEmail: 'ops@example.com',
            copyright: '© 2026',
            icpNumber: 'ICP-1',
            icpUrl: 'https://beian.miit.gov.cn',
            appearance: {
              theme: 'light',
              colorPrimary: '#0d9488',
              sidebarTheme: 'auto',
              layout: 'side',
              contentWidth: 'fluid',
              tag: true,
              collapse: false,
              search: true,
            },
            legal: {
              showLinks: true,
              requireCheckboxOnRegister: false,
              showLoginImplicitNotice: true,
              terms: { mode: 'markdown', title: '服务协议', version: 'v2', url: '', content: '# Terms' },
              privacy: { mode: 'url', title: '隐私政策', version: 'v2', url: 'https://example.com/privacy', content: '' },
            },
            docVersions: { general: 4, legal: 5 },
          };
        },
      },
    },
    {
      globalThis: { localStorage: storage },
      window: { location: { hostname: 'console.example.com' } },
    }
  );

  // 1. 损坏、异租户或缺失 tenantId 的快照均安全返回 null
  assert.equal(siteConfigMod.readSiteConfigSnapshot('999999'), null, '异租户快照不得复用于其他租户');
  storage.setItem(
    'saber:site-config-snapshot',
    JSON.stringify({ schemaVersion: 1, config: { siteName: 'MissingTenant' } })
  );
  assert.equal(
    siteConfigMod.readSiteConfigSnapshot('000000'),
    null,
    '缺失 tenantId 的残缺快照不得绕过租户隔离'
  );
  storage.setItem(
    'saber:site-config-snapshot',
    JSON.stringify({
      schemaVersion: 1,
      tenantId: '000000',
      savedAt: Date.now(),
      config: {
        tenantId: '000000',
        siteName: 'Snapshot Brand',
        logoUrl: 'javascript:alert(1)',
        icpUrl: 'https://beian.miit.gov.cn',
        appearance: { layout: 'top', theme: 'dark', colorPrimary: '#4f46e5' },
        legal: {
          showLinks: true,
          requireCheckboxOnRegister: true,
          showLoginImplicitNotice: true,
          terms: { mode: 'url', title: 'Terms', version: 'v1', url: 'http://evil.example/t', content: '' },
          privacy: { mode: 'url', title: 'Privacy', version: 'v1', url: 'https://example.com/privacy', content: '' },
        },
        docVersions: { general: '2', legal: '3' },
      },
    })
  );

  // 2. 构造期同步读取匹配快照防 FOUC，同时清洗危险协议 URL
  setActivePinia(createPinia());
  const store = siteConfigMod.useSiteConfigStore();
  assert.equal(store.fromSnapshot, true);
  assert.equal(store.siteName, 'Snapshot Brand');
  assert.equal(store.config.logoUrl, '', 'javascript: 协议 logoUrl 必须被清洗为空');
  assert.equal(store.config.icpUrl, 'https://beian.miit.gov.cn');
  assert.equal(store.legal.terms.url, '', '非回环环境 http:// 条款外链必须被清洗');
  assert.equal(store.legal.privacy.url, 'https://example.com/privacy');
  assert.equal(store.appearance.layout, 'top');

  // 3. 同一租户并发去重：两次非强制调用共享同一在途请求
  const p1 = store.loadPublicSiteConfig('000000');
  const p2 = store.loadPublicSiteConfig('000000');
  assert.equal(p1, p2);
  assert.equal(fetchCount, 1);

  pendingResolve({
    tenantId: '000000',
    siteName: 'Synced Brand',
    loginHeadline: '',
    loginSubtitle: '',
    logoUrl: 'https://cdn.example.com/synced.png',
    supportEmail: '',
    copyright: '',
    icpNumber: '',
    icpUrl: '',
    appearance: { theme: 'light', colorPrimary: '#059669', sidebarTheme: 'auto', layout: 'mix', contentWidth: 'fixed', tag: false, collapse: true, search: false },
    legal: { showLinks: false, requireCheckboxOnRegister: false, showLoginImplicitNotice: false, terms: { mode: 'markdown', title: '', version: '', url: '', content: '' }, privacy: { mode: 'markdown', title: '', version: '', url: '', content: '' } },
    docVersions: { general: 3, legal: 1 },
  });
  await p1;
  assert.equal(store.loaded, true);
  assert.equal(store.fromSnapshot, false);
  assert.equal(store.siteName, 'Synced Brand');

  // 4. 切租户且请求失败时，静默降级至新租户默认配置且不泄漏旧租户内存数据
  nextFetchBehavior = 'fail';
  const failedTenantConfig = await store.loadPublicSiteConfig('100001');
  assert.equal(failedTenantConfig.tenantId, '100001');
  assert.equal(failedTenantConfig.siteName, '', '切租户失败时不得沿用上一租户 siteName');
  assert.equal(store.loaded, false);

  // 5. refreshSiteConfig() 强制重新拉取并覆盖更新本地快照
  nextFetchBehavior = 'live';
  const refreshed = await store.refreshSiteConfig('000000');
  assert.equal(refreshed.siteName, 'Live-000000-3');
  const persisted = JSON.parse(storage.getItem('saber:site-config-snapshot'));
  assert.equal(persisted.config.siteName, 'Live-000000-3');
  assert.equal(persisted.config.docVersions.general, 4);
});

// =============================================================================
// Suite 3: legal-doc-dialog & safeMarkdown.ts 防 XSS 安全解析与 SSR 渲染核验
// =============================================================================

test('AC-007: legal-doc-dialog 零 v-html，safeMarkdown 将 <script>/onerror=/javascript:/data: 全部转义或阻断', async () => {
  const dialogSrc = read('src/components/legal-doc-dialog/main.vue');
  const legalPageSrc = read('src/views/settings/legal.vue');
  assert.equal(dialogSrc.includes('v-html'), false, 'legal-doc-dialog 严禁使用 v-html');
  assert.equal(legalPageSrc.includes('v-html'), false, 'legal.vue 严禁使用 v-html');

  const siteConfigMod = evaluateTs(
    'src/store/siteConfig.ts',
    {
      vue,
      pinia: { defineStore },
      '@/config/website': { __esModule: true, default: defaultWebsite },
      '@/utils/session': { getAuthSession: () => null },
      '@/utils/theme': themeUtils,
      '@/api/system/settingsCenter': { getPublicSiteConfig: async () => ({}) },
    },
    { window: { location: { hostname: 'console.example.com' } } }
  );

  const safeMd = evaluateTs('src/components/legal-doc-dialog/safeMarkdown.ts', {
    '@/store/siteConfig': siteConfigMod,
  });

  const maliciousMarkdown = [
    '# 服务协议 <script>alert(1)</script>',
    '',
    '请勿执行 <img src=x onerror=alert(1)> 与 [恶意脚本](javascript:alert(1)) 以及 [数据载荷](data:text/html,<script>alert(2)</script>)。',
    '',
    '- 合法链接：[官方网站](https://example.com/terms) 与 **重要条款** 和 `v1.0`',
    '- 明文外链：[非HTTPS](http://evil.example/phish)',
    '',
    '1. 第一条规定',
    '> 引用声明',
    '---',
  ].join('\n');

  const blocks = safeMd.parseSafeLegalMarkdown(maliciousMarkdown, false);
  assert.equal(blocks[0].type, 'heading');
  assert.equal(blocks[0].level, 1);
  assert.equal(blocks[1].type, 'paragraph');
  // 恶意 javascript: 与 data: 链接均降级为普通 text token，不产生任何 link token
  assert.equal(
    blocks[1].lines.flat().some(tok => tok.type === 'link'),
    false,
    'javascript:/data: 链接不得生成 link token'
  );
  // 合法 https 链接保留，非 https 降级为纯文本
  const listBlock = blocks.find(b => b.type === 'unordered-list');
  assert.ok(listBlock);
  const firstListLinks = listBlock.items[0].filter(tok => tok.type === 'link');
  assert.equal(firstListLinks.length, 1);
  assert.equal(firstListLinks[0].href, 'https://example.com/terms');
  const secondListLinks = listBlock.items[1].filter(tok => tok.type === 'link');
  assert.equal(secondListLinks.length, 0, '非 https 链接必须降级纯文本');

  // 通过实际 legal-doc-dialog 模板 SSR 渲染，验证输出 HTML 中原始脚本标签全部被转义且无可执行脚本或事件属性
  const html = await renderTemplateHtml('src/components/legal-doc-dialog/main.vue', {
    t: k => k,
    visible: true,
    dialogTitle: '服务协议',
    dialogSubtitle: 'v1.0',
    versionLabel: 'v1.0',
    isUrlMode: false,
    safeExternalUrl: '',
    blocks,
    openExternalUrl() {},
  });
  assert.equal(html.includes('<script>'), false, '渲染 HTML 绝不能包含原始 <script> 标签');
  assert.equal(html.includes('<img'), false, '渲染 HTML 绝不能包含原始 <img> 标签');
  assert.equal(html.includes('javascript:'), false, '渲染 HTML 绝不能包含 javascript: href');
  assert.equal(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'), true, '原始标签必须转义为纯文本');
  assert.equal(html.includes('&lt;img src=x onerror=alert(1)&gt;'), true);
  assert.equal(html.includes('href="https://example.com/terms"'), true);
  assert.equal(html.includes('rel="noopener noreferrer"'), true);
});

// =============================================================================
// Suite 4: feature-switch-list 域过滤、ⓘ 展开、高危关闭确认、48302 冲突恢复、只读态 & 设置页核验
// =============================================================================

test('AC-001/AC-008/AC-009/AC-011: feature-switch-list 域过滤、ⓘ 展开、高危关闭确认拒绝/通过、48302 冲突权威恢复与只读禁用', async () => {
  const listCalls = [];
  const updateCalls = [];
  const confirmCalls = [];
  const messages = [];
  let nextConfirm = false;
  let nextUpdateError = null;

  let serverItems = [
    {
      key: 'auth.register.enabled',
      domain: 'auth',
      displayName: '允许访客自助注册',
      description: '关闭后访客将无法自助注册账号。',
      enabled: true,
      source: 'tenant',
      version: 2,
      updatedAt: '2026-12-09T01:00:00Z',
      updatedBy: '1001',
      cacheMaxAgeSeconds: 30,
      highRiskClose: true,
      canEdit: true,
    },
    {
      key: 'auth.password_reset.enabled',
      domain: 'auth',
      displayName: '允许自助找回密码',
      description: '控制找回密码入口。',
      enabled: false,
      source: 'default',
      version: 0,
      updatedAt: '',
      updatedBy: '0',
      cacheMaxAgeSeconds: 30,
      highRiskClose: false,
      canEdit: true,
    },
    {
      key: 'vpn.subscription.operator_grant_enabled',
      domain: 'vpn',
      displayName: '允许后台手动开通订阅',
      description: '控制运营手动开通能力。',
      enabled: true,
      source: 'default',
      version: 1,
      updatedAt: '2026-12-09T01:00:00Z',
      updatedBy: '1002',
      cacheMaxAgeSeconds: 30,
      highRiskClose: false,
      canEdit: false,
    },
  ];

  const userStore = vue.reactive({
    tenantId: '000000',
    userInfo: { userId: 'u1', tenantId: '000000' },
    sessionGeneration: 'gen-1',
    permission: {},
  });

  const mounted = mountSfcSetup('src/views/settings/components/feature-switch-list.vue', {
    'vue-i18n': { useI18n: () => ({ t: k => k }) },
    dayjs: {
      __esModule: true,
      default: raw => ({ isValid: () => Boolean(raw), format: () => `FMT(${raw})` }),
    },
    '@element-plus/icons-vue': { InfoFilled: {} },
    '@/axios': { BladeBusinessError: MockBladeBusinessError },
    '@/api/system/settingsCenter': {
      FEATURE_SETTING_DOMAINS: ['auth', 'commerce', 'vpn'],
      SETTINGS_CENTER_ERROR_CODES: { conflict: 48302 },
      getFeatureSettings: async mode => {
        listCalls.push(mode);
        return serverItems.map(item => ({ ...item }));
      },
      updateFeatureSetting: async payload => {
        updateCalls.push(plain(payload));
        if (nextUpdateError) {
          const err = nextUpdateError;
          nextUpdateError = null;
          throw err;
        }
        const current = serverItems.find(item => item.key === payload.key);
        const next = {
          ...current,
          enabled: payload.enabled,
          version: payload.expectedVersion + 1,
          source: 'tenant',
        };
        serverItems = serverItems.map(item => (item.key === payload.key ? next : item));
        const { domain: _d, highRiskClose: _h, canEdit: _c, ...base } = next;
        return base;
      },
    },
    '@/store/user': { useUserStore: () => userStore },
    '@/utils/feedback': {
      confirmAction: async opts => {
        confirmCalls.push(plain(opts));
        return nextConfirm;
      },
      showErrorMessage: msg => messages.push(['error', msg]),
      showSuccessMessage: msg => messages.push(['success', msg]),
    },
    '@/utils/session': {
      getAuthSession: () => ({ generation: 'gen-1' }),
      isSessionCurrent: g => g === 'gen-1',
    },
  });

  await flush();
  const s = mounted.exposed;

  // 1. 域过滤：仅展示服务端返回的可见域（auth、vpn），不暴露未授权 commerce 域
  assert.deepEqual(listCalls, ['cached']);
  assert.deepEqual(plain(s.availableDomains.value), ['auth', 'vpn']);
  assert.equal(s.summary.value.readOnly, false);

  s.selectDomain('vpn');
  await vue.nextTick();
  assert.equal(s.visibleRows.value.length, 1);
  assert.equal(s.summary.value.readOnly, true, '只读域 summary.readOnly 应为 true');

  // 2. canEdit=false 禁用态保护：尝试切换直接阻断且零写请求
  assert.equal(await s.handleToggle('vpn.subscription.operator_grant_enabled', false), false);
  assert.equal(updateCalls.length, 0);

  // 3. ⓘ 详情展开与折叠
  s.selectDomain('auth');
  await vue.nextTick();
  assert.equal(s.isExpanded('auth.register.enabled'), false);
  s.toggleDetails('auth.register.enabled');
  assert.equal(s.isExpanded('auth.register.enabled'), true);
  s.toggleDetails('auth.register.enabled');
  assert.equal(s.isExpanded('auth.register.enabled'), false);

  // 4. 高危关闭二次确认：取消时保持原态不提交；确认时提交保存且开启免确认
  nextConfirm = false;
  assert.equal(await s.handleToggle('auth.register.enabled', false), false);
  assert.equal(confirmCalls.length, 1);
  assert.equal(confirmCalls[0].danger, true);
  assert.equal(updateCalls.length, 0);
  assert.equal(s.rows.value[0].item.enabled, true);

  nextConfirm = true;
  assert.equal(await s.handleToggle('auth.register.enabled', false), true);
  assert.equal(confirmCalls.length, 2);
  assert.equal(updateCalls.length, 1);
  assert.deepEqual(updateCalls[0], {
    key: 'auth.register.enabled',
    enabled: false,
    expectedVersion: 2,
  });
  assert.equal(s.rows.value[0].item.enabled, false);
  assert.equal(s.rows.value[0].item.version, 3);
  assert.equal(s.rows.value[0].item.highRiskClose, true);

  // 开启高危开关无需二次确认
  assert.equal(await s.handleToggle('auth.register.enabled', true), true);
  assert.equal(confirmCalls.length, 2);
  assert.equal(s.rows.value[0].item.enabled, true);

  // 5. 48302 并发冲突：行内标记 conflict，不弹 error toast，点击拉取权威最新值重载恢复
  nextUpdateError = new MockBladeBusinessError(48302, 'version conflict');
  assert.equal(await s.handleToggle('auth.password_reset.enabled', true), false);
  const pwdRow = s.rows.value.find(r => r.item.key === 'auth.password_reset.enabled');
  assert.equal(pwdRow.conflict, true);
  assert.equal(pwdRow.item.enabled, false);
  assert.equal(messages.filter(m => m[0] === 'error').length, 0);

  serverItems = serverItems.map(item =>
    item.key === 'auth.password_reset.enabled' ? { ...item, enabled: true, version: 5 } : item
  );
  assert.equal(await s.handleFetchAuthoritative('auth.password_reset.enabled'), true);
  assert.equal(listCalls.at(-1), 'authoritative');
  const recovered = s.rows.value.find(r => r.item.key === 'auth.password_reset.enabled');
  assert.equal(recovered.conflict, false);
  assert.equal(recovered.item.enabled, true);
  assert.equal(recovered.item.version, 5);

  mounted.dispose();

  // 6. 验证 /vpn/settings -> /settings/features 静态兼容重定向
  const routerMod = evaluateTs('src/router/views/index.ts', {
    '@/page/index/index.vue': { default: {} },
  });
  const legacyVpnRoute = routerMod.default.find(r => r.path === '/vpn/settings');
  assert.ok(legacyVpnRoute);
  assert.equal(legacyVpnRoute.redirect, '/settings/features');
});

test('AC-004/AC-005/AC-008: general.vue 保存触发站点快照刷新与 48309 冲突恢复，security.vue 硬边界拦截越界输入', async () => {
  // 1. general.vue 48309 冲突保留草稿 + authoritative 重载 + 保存刷新 siteConfigStore
  const refreshSiteCalls = [];
  let generalUpdateError = null;
  let generalDoc = {
    group: 'general',
    source: 'default',
    version: 1,
    updatedAt: '',
    updatedBy: '0',
    cacheMaxAgeSeconds: 30,
    payload: {
      siteName: 'Old Site',
      loginHeadline: '',
      loginSubtitle: '',
      logoUrl: '',
      supportEmail: '',
      copyright: '',
      icpNumber: '',
      icpUrl: '',
      appearance: { ...defaultWebsite.setting },
    },
  };
  const generalUser = vue.reactive({
    tenantId: '000000',
    userInfo: { userId: 'u1', tenantId: '000000' },
    sessionGeneration: 'g1',
    permission: {
      'system:settings:general:view': true,
      'system:settings:general:edit': true,
    },
  });
  const generalMounted = mountSfcSetup('src/views/settings/general.vue', {
    'vue-i18n': { useI18n: () => ({ t: k => k }) },
    '@element-plus/icons-vue': { Check: {}, Refresh: {} },
    '@/axios': { BladeBusinessError: MockBladeBusinessError },
    '@/api/system/settingsCenter': {
      SETTINGS_CENTER_PERMISSIONS: {
        generalView: 'system:settings:general:view',
        generalEdit: 'system:settings:general:edit',
      },
      SETTINGS_CENTER_ERROR_CODES: { docInvalid: 48308, docConflict: 48309 },
      getSettingDoc: async () => plain(generalDoc),
      updateSettingDoc: async (_g, data) => {
        if (generalUpdateError) {
          const err = generalUpdateError;
          generalUpdateError = null;
          throw err;
        }
        generalDoc = { ...generalDoc, version: data.expectedVersion + 1, payload: plain(data.payload) };
        return plain(generalDoc);
      },
    },
    '@/composables/useFormDirty': { useFormDirty },
    '@/store/siteConfig': {
      createDefaultAppearanceSetting: () => ({ ...defaultWebsite.setting }),
      isSafeHttpUrl: url => /^https?:\/\//i.test(url),
      useSiteConfigStore: () => ({
        refreshSiteConfig: async () => {
          refreshSiteCalls.push(true);
        },
      }),
    },
    '@/store/user': { useUserStore: () => generalUser },
    '@/utils/feedback': {
      confirmAction: async () => true,
      showErrorMessage: msg => secErrorToasts.push(msg),
      showSuccessMessage() {},
    },
    '@/utils/session': {
      getAuthSession: () => ({ generation: 'g1' }),
      isSessionCurrent: g => g === 'g1',
    },
    '@/utils/theme': themeUtils,
    '@/utils/validate': validateUtils,
  });

  await flush();
  generalMounted.exposed.form.value.siteName = 'Renamed Site';
  await vue.nextTick();
  assert.equal(generalMounted.exposed.dirty.value, true);
  assert.equal(await generalMounted.exposed.handleSave(), true);
  assert.equal(refreshSiteCalls.length, 1);

  generalMounted.exposed.form.value.siteName = 'Local Draft';
  generalUpdateError = new MockBladeBusinessError(48309, 'conflict');
  assert.equal(await generalMounted.exposed.handleSave(), false);
  assert.equal(generalMounted.exposed.conflictDetected.value, true);
  assert.equal(generalMounted.exposed.form.value.siteName, 'Local Draft');

  // 控制字符校验规则拦截换行符
  const subtitleRules = generalMounted.setupReturn.rules.value.loginSubtitle;
  const controlCharValidator = subtitleRules.find(r => typeof r.validator === 'function').validator;
  let subtitleErr;
  controlCharValidator({}, '第一行\n第二行', err => {
    subtitleErr = err;
  });
  assert.ok(subtitleErr instanceof Error);
  assert.equal(subtitleErr.message, 'settings.general.validation.controlCharForbidden');
  generalMounted.dispose();

  // 2. security.vue 越界值（0 / 4）阻断提交，有效值提交成功，48308 单通道报错，组合权限准确计算 isEntirePageReadOnly
  const secUpdates = [];
  const secErrorToasts = [];
  let secUpdateErr = null;
  const secUser = vue.reactive({
    tenantId: '000000',
    userInfo: { userId: 'u1', tenantId: '000000' },
    sessionGeneration: 'g1',
    permission: {
      'system:settings:security:view': true,
      'system:settings:security:edit': true,
      'auth:settings:view': true,
    },
  });
  const secMounted = mountSfcSetup('src/views/settings/security.vue', {
    'vue-i18n': { useI18n: () => ({ t: k => k }) },
    '@element-plus/icons-vue': { Refresh: {} },
    '@/axios': { BladeBusinessError: MockBladeBusinessError },
    '@/api/system/settingsCenter': {
      AUTH_SECURITY_BOUNDS: {
        maxLoginAttempts: { min: 3, max: 20, default: 5 },
        lockDurationMinutes: { min: 5, max: 120, default: 15 },
        passwordMinLength: { min: 8, max: 32, default: 8 },
      },
      SETTINGS_CENTER_PERMISSIONS: {
        securityView: 'system:settings:security:view',
        securityEdit: 'system:settings:security:edit',
        authView: 'auth:settings:view',
      },
      SETTINGS_CENTER_ERROR_CODES: { docInvalid: 48308, docConflict: 48309 },
      getSettingDoc: async () => ({
        group: 'auth_security',
        source: 'default',
        version: 0,
        updatedAt: '',
        updatedBy: '0',
        cacheMaxAgeSeconds: 30,
        payload: { maxLoginAttempts: 5, lockDurationMinutes: 15, passwordMinLength: 8 },
      }),
      updateSettingDoc: async (_g, data) => {
        if (secUpdateErr) {
          const err = secUpdateErr;
          secUpdateErr = null;
          throw err;
        }
        secUpdates.push(plain(data));
        return {
          group: 'auth_security',
          source: 'tenant',
          version: 1,
          updatedAt: '',
          updatedBy: 'u1',
          cacheMaxAgeSeconds: 30,
          payload: plain(data.payload),
        };
      },
    },
    '@/composables/useFormDirty': { useFormDirty },
    '@/store/user': { useUserStore: () => secUser },
    '@/utils/feedback': {
      confirmAction: async () => true,
      showErrorMessage: msg => secErrorToasts.push(msg),
      showSuccessMessage() {},
    },
    '@/utils/session': {
      getAuthSession: () => ({ generation: 'g1' }),
      isSessionCurrent: g => g === 'g1',
    },
  });

  await flush();
  secMounted.exposed.form.value.maxLoginAttempts = 0;
  assert.equal(await secMounted.exposed.handleSave(), false);
  assert.equal(secUpdates.length, 0);

  secMounted.exposed.form.value.maxLoginAttempts = 3;
  secMounted.exposed.form.value.passwordMinLength = 4;
  assert.equal(await secMounted.exposed.handleSave(), false);
  assert.equal(secUpdates.length, 0);

  secMounted.exposed.form.value.lockDurationMinutes = 10;
  secMounted.exposed.form.value.passwordMinLength = 10;
  assert.equal(await secMounted.exposed.handleSave(), true);
  assert.equal(secUpdates.length, 1);
  assert.deepEqual(secUpdates[0].payload, {
    maxLoginAttempts: 3,
    lockDurationMinutes: 10,
    passwordMinLength: 10,
  });

  // 48308 单通道：仅在底部 InlineHint 呈现，不额外弹 showErrorMessage
  secMounted.exposed.form.value.passwordMinLength = 12;
  secUpdateErr = new MockBladeBusinessError(48308, 'invalid bounds');
  assert.equal(await secMounted.exposed.handleSave(), false);
  assert.equal(secMounted.exposed.validationError.value, 'invalid bounds');
  assert.equal(secErrorToasts.length, 0);

  // 组合权限：securityEdit=false 但 auth 开关可编辑时，整页不应误标为只读
  secUser.permission['system:settings:security:edit'] = false;
  secMounted.setupReturn.handleSwitchSummary({
    ...secMounted.setupReturn.switchSummary.value,
    canEditAny: true,
    readOnly: false,
  });
  await vue.nextTick();
  assert.equal(secMounted.exposed.isEntirePageReadOnly.value, false);
  secMounted.setupReturn.handleSwitchSummary({
    ...secMounted.setupReturn.switchSummary.value,
    canEditAny: false,
    readOnly: true,
  });
  await vue.nextTick();
  assert.equal(secMounted.exposed.isEntirePageReadOnly.value, true);
  secMounted.dispose();
});

// =============================================================================
// Suite 5: 登录 / 注册 / 找回密码联动（开关门控、动态密码最小长度、48311/48312 与强勾选条款）
// =============================================================================

test('AC-002/AC-003/AC-007/AC-010: 登录页联动 register/password_reset 开关与条款展示，userlogin 命中 48312 复位保持登录', async () => {
  // 1. login/index.vue 模板：passwordResetEnabled=false 与 registerConfig.enabled=false 禁用入口并显示租户提示，展示条款链接
  const html = await renderTemplateHtml('src/page/login/index.vue', {
    t: k => k,
    mode: 'login',
    copy: { login: { title: 'login.welcome', hint: 'login.welcomeHint' } },
    emailEnabled: true,
    passwordResetEnabled: false,
    emailConfigLoading: false,
    emailConfigFailed: false,
    loginBusy: false,
    loginPrefill: undefined,
    registerConfigLoading: false,
    registerConfigFailed: false,
    registerConfig: { enabled: false, passwordMinLength: 12 },
    legal: {
      showLinks: true,
      requireCheckboxOnRegister: true,
      showLoginImplicitNotice: true,
      terms: { mode: 'markdown', title: '平台服务协议', version: 'v1', url: '', content: '' },
      privacy: { mode: 'markdown', title: '隐私保护政策', version: 'v1', url: '', content: '' },
    },
    activeLegalDoc: null,
    legalDialogVisible: false,
    activeLegalFallbackTitle: '',
    website: defaultWebsite,
    openLegalDoc() {},
    handleRegisterSuccess() {},
    handleResetSuccess() {},
  });
  assert.match(html, /<button disabled[^>]*>login\.forgotPassword<\/button>/);
  assert.match(html, /login\.forgotDisabledByTenant/);
  assert.match(html, /<button disabled[^>]*>login\.register<\/button>/);
  assert.match(html, /login\.registerNotEnabled/);
  assert.match(html, /login\.legalLoginNoticePrefix/);
  assert.match(html, /平台服务协议/);
  assert.match(html, /隐私保护政策/);

  // 2. userlogin.vue 命中 48312 (AuthRememberLoginDisabled) 时复位 rememberLogin = false
  const rememberLoginRef = vue.ref(true);
  const descriptor = parse(read('src/page/login/userlogin.vue'), {
    filename: 'src/page/login/userlogin.vue',
  }).descriptor;
  const code = ts.transpileModule(descriptor.scriptSetup.content, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const scope = vue.effectScope();
  const state = scope.run(() =>
    vm.runInNewContext(`${code}\n({ form, formRef, rememberLogin, handleLogin })`, {
      exports: {},
      Error,
      Promise,
      defineProps: () => ({ active: true }),
      defineEmits: () => () => {},
      withDefaults: fn => fn,
      require: name => {
        const deps = {
          vue: { ...vue, onBeforeUnmount() {} },
          'element-plus': { ElForm: {}, ElMessage: { error() {} } },
          'vue-i18n': { useI18n: () => ({ t: k => k }) },
          'vue-router': { useRouter: () => ({ replace: async () => {} }) },
          '@/config/website': { default: defaultWebsite },
          '@element-plus/icons-vue': { Lock: {}, User: {} },
          '@/components/browser-session-choice/main.vue': { default: {} },
          '@/composables/useRememberLoginPreference': {
            useRememberLoginPreference: () => ({
              rememberLogin: rememberLoginRef,
              bindAccountChoice() {},
              linkAccount() {},
            }),
          },
          '@/store/tags': { useTagsStore: () => ({ homeTag: { path: '/wel/index' } }) },
          '@/store/user': {
            useUserStore: () => ({
              LoginByUsername: async () => {
                throw new MockBladeBusinessError(48312, 'remember login disabled');
              },
            }),
          },
          '@/utils/session': { StaleSessionError: MockStaleSessionError },
          '@/utils/rememberLogin': { getRememberedLoginAccount: () => '' },
          '@/axios': { BladeBusinessError: MockBladeBusinessError },
          '@/config/oidc': { oidcEnabled: false },
          '@/api/oidc': { acceptLoginChallenge: async () => ({}) },
          '@/utils/oidc': { beginOidcLogin: async () => {}, followOidcRedirect() {} },
        };
        assert.ok(name in deps, `Unexpected dep in userlogin.vue: ${name}`);
        return deps[name];
      },
    })
  );
  state.formRef.value = { validate: async () => true };
  state.form.value.username = 'user@example.com';
  state.form.value.password = 'Secret1234';
  assert.equal(state.rememberLogin.value, true);
  await state.handleLogin();
  assert.equal(state.rememberLogin.value, false, '命中 48312 后必须复位保持登录勾选');
  scope.stop();
});

test('AC-004/AC-007/AC-010: register.vue 强制勾选条款拦截未同意提交，并按动态 passwordMinLength 校验密码长度', async () => {
  const descriptor = parse(read('src/page/login/register.vue'), {
    filename: 'src/page/login/register.vue',
  }).descriptor;
  const code = ts.transpileModule(descriptor.scriptSetup.content, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;

  const registered = [];
  const errors = [];
  const scope = vue.effectScope();
  const state = scope.run(() =>
    vm.runInNewContext(
      `${code}\n({ registerForm, formRef, legalAgreed, legalConsentError, requireLegalCheckbox, validatePassword, handleRegister })`,
      {
        exports: {},
        Error,
        Map,
        Date,
        JSON,
        setInterval: () => 1,
        clearInterval() {},
        defineProps: () => ({
          config: {
            enabled: true,
            defaultTenantId: '000000',
            captchaEnabled: true,
            accountMinLength: 4,
            accountMaxLength: 32,
            passwordMinLength: 12,
            passwordMaxLength: 64,
          },
          emailEnabled: true,
          legal: {
            showLinks: true,
            requireCheckboxOnRegister: true,
            showLoginImplicitNotice: false,
            terms: { mode: 'markdown', title: '服务协议', version: 'v1', url: '', content: 'terms' },
            privacy: { mode: 'markdown', title: '隐私政策', version: 'v1', url: '', content: 'privacy' },
          },
        }),
        defineEmits: () => () => {},
        require: name => {
          const deps = {
            vue: { ...vue, onMounted() {}, onBeforeUnmount() {} },
            'element-plus': { ElMessage: { error: m => errors.push(m), success() {} } },
            'vue-i18n': { useI18n: () => ({ t: (k, p) => (p ? `${k}:${JSON.stringify(p)}` : k) }) },
            '@/config/website': { default: defaultWebsite },
            '@element-plus/icons-vue': { Key: {}, Lock: {}, Message: {}, OfficeBuilding: {}, User: {} },
            '@/components/captcha-image/main.vue': { default: {} },
            '@/api/user': {
              getCaptcha: async () => ({ data: { data: { captcha_key: 'k1', image: 'img' } } }),
              sendRegistrationCode: async () => ({
                data: { data: { accepted: true, transaction: 'a'.repeat(64), retryAfterSeconds: 60 } },
              }),
              registerUser: async payload => {
                registered.push(plain(payload));
                return { data: { success: true, data: { tenantId: '000000', account: payload.email } } };
              },
            },
            '@/composables/useRegistrationAvailability': {
              useRegistrationAvailability: () => ({
                fields: vue.reactive({ email: { status: 'available' } }),
                invalidate() {},
                check: async () => true,
              }),
            },
            '@/axios': { BladeBusinessError: MockBladeBusinessError },
          };
          assert.ok(name in deps, `Unexpected dep in register.vue: ${name}`);
          return deps[name];
        },
      }
    )
  );

  // 1. 动态 passwordMinLength=12：10 位密码被拒，12 位含字母数字密码通过
  let shortPwdErr;
  state.validatePassword('Abcdef1234', err => {
    shortPwdErr = err;
  });
  assert.ok(shortPwdErr instanceof Error);
  assert.ok(shortPwdErr.message.includes('"min":12'));

  let validPwdErr;
  state.validatePassword('Abcdef123456', err => {
    validPwdErr = err;
  });
  assert.equal(validPwdErr, undefined);

  // 2. 开启 requireCheckboxOnRegister 且未勾选条款时阻断注册提交
  assert.equal(state.requireLegalCheckbox.value, true);
  state.formRef.value = { validate: async () => true, validateField: async () => true };
  Object.assign(state.registerForm, {
    email: 'newuser@example.com',
    password: 'Abcdef123456',
    confirmPassword: 'Abcdef123456',
    emailCode: '123456',
    transaction: 't'.repeat(64),
  });
  await state.handleRegister();
  assert.equal(registered.length, 0, '未勾选同意条款时不得提交注册');
  assert.equal(state.legalConsentError.value, 'login.legalCheckboxRequired');
  assert.equal(errors.at(-1), 'login.legalCheckboxRequired');

  // 3. 勾选同意条款后提交成功
  state.legalAgreed.value = true;
  await state.handleRegister();
  assert.equal(registered.length, 1);
  assert.equal(state.legalConsentError.value, '');
  scope.stop();
});

test('AC-003/AC-004: forgot-password.vue 遵守 passwordResetEnabled 门控、48311 策略关闭与动态 passwordMinLength', async () => {
  const descriptor = parse(read('src/page/login/forgot-password.vue'), {
    filename: 'src/page/login/forgot-password.vue',
  }).descriptor;
  const code = ts.transpileModule(descriptor.scriptSetup.content, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;

  const createForgot = (props, sendImpl) => {
    let captchaCalls = 0;
    const sent = [];
    const confirmed = [];
    const scope = vue.effectScope();
    const state = scope.run(() =>
      vm.runInNewContext(
        `${code}\n({ email, captchaCode, emailCode, newPassword, confirmPassword, transaction, validationError, emailAvailable, isResetDisabledByPolicy, resetPolicyDisabled, submit })`,
        {
          exports: {},
          Error,
          Date,
          TextEncoder,
          setInterval: () => 1,
          clearInterval() {},
          defineProps: () => props,
          defineEmits: () => () => {},
          require: name => {
            const deps = {
              vue: { ...vue, onMounted: cb => cb(), onBeforeUnmount() {} },
              'element-plus': { ElMessage: { success() {}, error() {} } },
              'vue-i18n': { useI18n: () => ({ t: k => k }) },
              '@/api/user': {
                getCaptcha: async () => {
                  captchaCalls += 1;
                  return { data: { data: { captcha_key: 'cap-1', image: 'img' } } };
                },
              },
              '@/api/email': {
                isMailUnavailableError: err => err?.code === 48401,
                sendPasswordResetCode: async (_t, payload) => {
                  sent.push(payload);
                  if (sendImpl) return sendImpl(payload);
                  return { data: { data: { accepted: true, transaction: 'b'.repeat(64), retryAfterSeconds: 60 } } };
                },
                confirmPasswordReset: async (_t, payload) => {
                  confirmed.push(payload);
                  return { data: { data: { reset: true } } };
                },
              },
            };
            assert.ok(name in deps, `Unexpected dep in forgot-password.vue: ${name}`);
            return deps[name];
          },
        }
      )
    );
    return { state, sent, confirmed, captchaCalls: () => captchaCalls, stop: () => scope.stop() };
  };

  // 1. passwordResetEnabled=false 时直接禁用且不请求验证码
  const disabledFx = createForgot({ tenantId: '000000', emailEnabled: true, passwordResetEnabled: false });
  await flush();
  assert.equal(disabledFx.state.emailAvailable.value, false);
  assert.equal(disabledFx.state.isResetDisabledByPolicy.value, true);
  assert.equal(disabledFx.captchaCalls(), 0);
  disabledFx.stop();

  // 2. 动态 passwordMinLength=12 拦截 10 位密码并提示 login.forgotPasswordMinLengthRule
  const dynFx = createForgot({
    tenantId: '000000',
    emailEnabled: true,
    passwordResetEnabled: true,
    passwordMinLength: 12,
  });
  await flush();
  dynFx.state.email.value = 'alice@example.com';
  dynFx.state.captchaCode.value = '1234';
  await dynFx.state.submit();
  assert.equal(dynFx.state.transaction.value, 'b'.repeat(64));

  dynFx.state.emailCode.value = '123456';
  dynFx.state.newPassword.value = 'Abcdef1234';
  dynFx.state.confirmPassword.value = 'Abcdef1234';
  await dynFx.state.submit();
  assert.equal(dynFx.state.validationError.value, 'login.forgotPasswordMinLengthRule');
  assert.equal(dynFx.confirmed.length, 0);

  dynFx.state.newPassword.value = 'Abcdef123456';
  dynFx.state.confirmPassword.value = 'Abcdef123456';
  await dynFx.state.submit();
  assert.equal(dynFx.confirmed.length, 1);
  dynFx.stop();

  // 3. 发送重置码命中 48311 时切入策略禁用态并清理凭据
  const err48311Fx = createForgot(
    { tenantId: '000000', emailEnabled: true, passwordResetEnabled: true },
    async () => {
      throw new MockBladeBusinessError(48311, 'password reset disabled');
    }
  );
  await flush();
  err48311Fx.state.email.value = 'bob@example.com';
  err48311Fx.state.captchaCode.value = '1234';
  await err48311Fx.state.submit();
  assert.equal(err48311Fx.state.resetPolicyDisabled.value, true);
  assert.equal(err48311Fx.state.emailAvailable.value, false);
  assert.equal(err48311Fx.state.transaction.value, '');
  err48311Fx.stop();
});

// =============================================================================
// Suite 6: legal.vue、settingsCenter.ts、email.ts 与 7 页统一布局/防护防回流验证
// =============================================================================

test('AC-007/AC-008/AC-009: legal.vue 校验/清理残留URL/403/48309 与 settingsCenter.ts/email.ts 契约对齐', async () => {
  const legalErrors = [];
  const legalUpdates = [];
  const refreshSiteCalls = [];
  let legalGetErr = null;
  let legalUpdateErr = null;
  let legalDoc = {
    group: 'legal',
    source: 'tenant',
    version: 2,
    updatedAt: '',
    updatedBy: 'u1',
    cacheMaxAgeSeconds: 30,
    payload: {
      showLinks: false,
      requireCheckboxOnRegister: false,
      showLoginImplicitNotice: false,
      terms: { mode: 'markdown', title: '服务协议', version: 'v1', url: '', content: '初始协议' },
      privacy: { mode: 'markdown', title: '隐私政策', version: 'v1', url: '', content: '初始隐私' },
    },
  };
  const legalUser = vue.reactive({
    tenantId: '000000',
    userInfo: { userId: 'u1', tenantId: '000000' },
    sessionGeneration: 'g1',
    permission: {
      'system:settings:legal:view': true,
      'system:settings:legal:edit': true,
    },
  });

  const legalMounted = mountSfcSetup('src/views/settings/legal.vue', {
    'vue-i18n': { useI18n: () => ({ t: k => k }) },
    '@element-plus/icons-vue': { Refresh: {}, View: {} },
    'element-plus': { ElForm: {} },
    '@/axios': { BladeBusinessError: MockBladeBusinessError },
    '@/api/system/settingsCenter': {
      SETTINGS_CENTER_ERROR_CODES: { docConflict: 48309 },
      SETTINGS_CENTER_PERMISSIONS: {
        legalView: 'system:settings:legal:view',
        legalEdit: 'system:settings:legal:edit',
      },
      getSettingDoc: async () => {
        if (legalGetErr) {
          const err = legalGetErr;
          legalGetErr = null;
          throw err;
        }
        return plain(legalDoc);
      },
      updateSettingDoc: async (_g, data) => {
        if (legalUpdateErr) {
          const err = legalUpdateErr;
          legalUpdateErr = null;
          throw err;
        }
        legalUpdates.push(plain(data));
        legalDoc = { ...legalDoc, version: data.expectedVersion + 1, payload: plain(data.payload) };
        return plain(legalDoc);
      },
    },
    '@/composables/useFormDirty': { useFormDirty },
    '@/store/siteConfig': {
      createDefaultLegalSettingDoc: () => plain(legalDoc.payload),
      isSafeLegalUrl: raw => /^https:\/\//i.test(raw),
      useSiteConfigStore: () => ({
        refreshSiteConfig: async () => {
          refreshSiteCalls.push(true);
        },
      }),
    },
    '@/store/user': { useUserStore: () => legalUser },
    '@/utils/feedback': {
      confirmAction: async () => true,
      showErrorMessage: msg => legalErrors.push(msg),
      showSuccessMessage() {},
    },
    '@/utils/session': {
      getAuthSession: () => ({ generation: 'g1' }),
      isSessionCurrent: g => g === 'g1',
    },
  });

  await flush();
  const l = legalMounted.exposed;
  l.form.value.terms.mode = 'url';
  l.form.value.terms.url = '';
  legalMounted.setupReturn.formRef.value = { validate: async () => true, clearValidate() {} };
  await vue.nextTick();

  // 1. 即使 showLinks=false，mode=url 留空仍须被前置拦截，不发写请求
  assert.equal(await l.handleSave(), false);
  assert.equal(legalErrors.at(-1), 'settings.legal.validation.httpsUrlRequired');
  assert.equal(legalUpdates.length, 0);

  // 2. 在 url 模式填了非法链接后切回 markdown 模式，提交必须自动清空残留 url，成功保存并刷新 siteConfig
  l.form.value.terms.url = 'http://invalid.example/bad';
  l.form.value.terms.mode = 'markdown';
  l.form.value.terms.content = '安全正文内容';
  assert.equal(await l.handleSave(), true);
  assert.equal(legalUpdates.length, 1);
  assert.equal(legalUpdates[0].payload.terms.url, '');
  assert.equal(refreshSiteCalls.length, 1);

  // 3. markdown 含危险脚本标签被拦截
  l.form.value.terms.content = '<script>alert(1)<\/script>';
  assert.equal(await l.handleSave(), false);
  assert.equal(legalErrors.at(-1), 'settings.legal.validation.dangerousContent');

  // 4. 48309 冲突标记与 authoritative 恢复
  l.form.value.terms.content = '恢复正常正文';
  legalUpdateErr = new MockBladeBusinessError(48309, 'conflict');
  assert.equal(await l.handleSave(), false);
  assert.equal(l.conflict.value, true);
  assert.equal(await l.load('authoritative'), true);
  assert.equal(l.conflict.value, false);

  // 5. 403 响应准确置为 forbidden 状态
  legalGetErr = new MockBladeBusinessError(403, 'forbidden');
  assert.equal(await l.load('cached'), false);
  assert.equal(l.forbidden.value, true);

  // 6. 只读角色阻止保存
  legalUser.permission['system:settings:legal:edit'] = false;
  assert.equal(await l.handleSave(), false);
  assert.equal(legalUpdates.length, 1);
  legalMounted.dispose();

  // 7. settingsCenter.ts 5 个接口实跑解包与版本归一化
  const axiosCalls = [];
  const scApi = evaluateTs('src/api/system/settingsCenter.ts', {
    '@/axios': {
      __esModule: true,
      default: async cfg => {
        axiosCalls.push(cfg);
        if (cfg.url === '/blade-settings/features') {
          return {
            data: {
              data: {
                items: [
                  {
                    key: 'auth.register.enabled',
                    domain: 'auth',
                    displayName: 'Register',
                    description: 'Desc',
                    enabled: true,
                    source: 'tenant',
                    version: '4',
                    cacheMaxAgeSeconds: 30,
                    highRiskClose: true,
                    canEdit: true,
                  },
                ],
              },
            },
          };
        }
        if (cfg.url === '/blade-settings/features/item') {
          return { data: { data: { key: 'auth.register.enabled', enabled: false, version: '5' } } };
        }
        if (cfg.url === '/blade-settings/doc/general' && cfg.method === 'get') {
          return {
            data: {
              data: {
                group: 'general',
                source: 'tenant',
                version: '7',
                general: { siteName: 'Acme' },
              },
            },
          };
        }
        if (cfg.url === '/blade-settings/doc/general' && cfg.method === 'post') {
          return {
            data: {
              data: {
                group: 'general',
                source: 'tenant',
                version: '8',
                general: cfg.data.general,
              },
            },
          };
        }
        if (cfg.url === '/blade-system/public/site-config') {
          return {
            data: {
              data: {
                tenantId: '100001',
                siteName: 'Public',
                docVersions: { general: '8', legal: '2' },
              },
            },
          };
        }
        throw new Error(`unexpected url ${cfg.url}`);
      },
    },
  });
  const listOut = await scApi.getFeatureSettings('authoritative', { domain: 'auth' });
  assert.equal(listOut[0].version, 4);
  assert.equal(axiosCalls[0].params.domain, 'auth');
  const updItemOut = await scApi.updateFeatureSetting({ key: 'auth.register.enabled', enabled: false, expectedVersion: 4 });
  assert.equal(updItemOut.version, 5);
  const getDocOut = await scApi.getSettingDoc('general', { mode: 'authoritative' });
  assert.equal(getDocOut.version, 7);
  assert.equal(getDocOut.payload.siteName, 'Acme');
  const updDocOut = await scApi.updateSettingDoc('general', { expectedVersion: 7, payload: { siteName: 'Acme2' } });
  assert.equal(updDocOut.version, 8);
  assert.equal(axiosCalls[3].data.expectedVersion, 7);
  assert.equal(axiosCalls[3].data.general.siteName, 'Acme2');
  const pubOut = await scApi.getPublicSiteConfig('100001');
  assert.equal(pubOut.docVersions.general, 8);
  assert.equal(pubOut.docVersions.legal, 2);

  // 8. email.ts getEmailConfig('100001') 不传 params.tenantId 而走 meta.anonymousTenantId
  const emailCalls = [];
  const emailSrc = read('src/api/email.ts').replaceAll('import.meta.env', '__importMetaEnv');
  const emailCode = ts.transpileModule(emailSrc, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
  }).outputText;
  const emailMod = { exports: {} };
  vm.runInNewContext(emailCode, {
    exports: emailMod.exports,
    module: emailMod,
    __importMetaEnv: {},
    require: name => {
      if (name === '@/axios') {
        return {
          __esModule: true,
          BladeBusinessError: MockBladeBusinessError,
          default: async cfg => {
            emailCalls.push(cfg);
            return { data: { data: { enabled: true } } };
          },
        };
      }
      throw new Error(`Unexpected dep ${name}`);
    },
  });
  await emailMod.exports.getEmailConfig('100001');
  assert.equal(emailCalls[0].params, undefined);
  assert.equal(emailCalls[0].meta.anonymousTenantId, '100001');
});

test('系统设置菜单图标规整：修复 Brush/Open/Cloudy/Operation 默认图标并保留管理员自定义图标', () => {
  const menuMod = evaluateTs('src/router/menu.ts', {
    '@/config/website': {
      __esModule: true,
      default: { ...defaultWebsite, menu: { iconDefault: 'icon-caidan' } },
    },
    '@/lang': { t: k => k },
    './viewRegistry': { resolveMenuComponent: c => c || 'Layout' },
  });

  // 1. 历史遗留值或空值自动升级为统一语义图标
  assert.equal(menuMod.resolveNormalizedMenuIcon('/settings', 'el-icon-Setting'), 'Setting');
  assert.equal(menuMod.resolveNormalizedMenuIcon('/settings/general', 'el-icon-Brush'), 'Brush');
  assert.equal(menuMod.resolveNormalizedMenuIcon('/settings/security', 'el-icon-Lock'), 'Lock');
  assert.equal(
    menuMod.resolveNormalizedMenuIcon('/settings/legal', 'el-icon-DocumentChecked'),
    'DocumentChecked'
  );
  assert.equal(menuMod.resolveNormalizedMenuIcon('/settings/features', 'el-icon-SwitchButton'), 'Open');
  assert.equal(menuMod.resolveNormalizedMenuIcon('/settings/features', ''), 'Open');
  assert.equal(menuMod.resolveNormalizedMenuIcon('/system/mail', 'el-icon-Message'), 'Message');
  assert.equal(menuMod.resolveNormalizedMenuIcon('/resource/oss', 'el-icon-Setting'), 'Cloudy');
  assert.equal(menuMod.resolveNormalizedMenuIcon('/system/param', 'el-icon-setting'), 'Operation');

  // 2. 全部规整图标必须被识别为合法 Element Plus 图标
  for (const icon of ['Setting', 'Brush', 'Lock', 'DocumentChecked', 'Open', 'Message', 'Cloudy', 'Operation']) {
    assert.equal(menuMod.isElementMenuIcon(icon), true, `${icon} 必须已登记在 canonicalElementIcons 中`);
  }

  // 3. 管理员在菜单管理中显式配置的自定义图标不得被覆盖
  assert.equal(menuMod.resolveNormalizedMenuIcon('/settings/features', 'Tools'), 'Tools');
  assert.equal(menuMod.resolveNormalizedMenuIcon('/resource/oss', 'iconfont icon-cloud'), 'iconfont icon-cloud');
  assert.equal(menuMod.resolveNormalizedMenuIcon('/system/param', 'el-icon-Key'), 'Key');

  // 4. normalizeBackendRoutes 构建的树节点保留规整结果
  const tree = menuMod.normalizeBackendRoutes([
    { id: '1500', parent_id: '0', name: '系统设置', code: 'systemSettings', path: '/settings', component: 'Layout', icon: 'el-icon-Setting', sort: 3, category: 1 },
    { id: '1501', parent_id: '1500', name: '通用设置', code: 'settingsGeneral', path: '/settings/general', component: 'views/settings/general', icon: 'el-icon-Brush', sort: 1, category: 1 },
    { id: '1510', parent_id: '1500', name: '功能开关', code: 'settingsFeatures', path: '/settings/features', component: 'views/settings/features', icon: 'el-icon-SwitchButton', sort: 4, category: 1 },
    { id: '377', parent_id: '1500', name: '对象存储', code: 'resource_oss', path: '/resource/oss', component: 'views/resource/oss', icon: 'el-icon-Setting', sort: 6, category: 1 },
    { id: '206', parent_id: '1500', name: '高级参数', code: 'param', path: '/system/param', component: 'views/system/param', icon: 'el-icon-setting', sort: 7, category: 1 },
  ]);
  const childrenByPath = Object.fromEntries(tree[0].children.map(c => [c.path, c.source]));
  assert.equal(tree[0].source, 'Setting');
  assert.equal(childrenByPath['/settings/general'], 'Brush');
  assert.equal(childrenByPath['/settings/features'], 'Open');
  assert.equal(childrenByPath['/resource/oss'], 'Cloudy');
  assert.equal(childrenByPath['/system/param'], 'Operation');
});

test('REQ-2026-055 7 个设置子页回归全局流式/定宽与一致视觉结构防回流检查', () => {
  for (const file of [
    'src/views/settings/general.vue',
    'src/views/settings/security.vue',
    'src/views/settings/legal.vue',
    'src/views/settings/features.vue',
  ]) {
    const src = read(file);
    assert.equal(/max-width:\s*880px/.test(src), false, `${file} 不得写死 880px 孤立宽度`);
    assert.equal(src.includes('layout="content"'), true, `${file} 必须使用 layout="content"`);
  }
  const featuresSrc = read('src/views/settings/features.vue');
  assert.equal(featuresSrc.includes('#tabs'), true, 'features.vue 必须使用 PageContainer #tabs');
  assert.equal(featuresSrc.includes('settings-features-companion'), true);

  const generalSrc = read('src/views/settings/general.vue');
  assert.equal(generalSrc.includes('settings-login-preview'), true, 'general.vue 须保留访客登录实时预览');

  const securitySrc = read('src/views/settings/security.vue');
  assert.equal(securitySrc.includes(':columns="3"'), true, 'security.vue 须启用 3 列横向开关网格');

  const legalSrc = read('src/views/settings/legal.vue');
  assert.equal(legalSrc.includes('settings.common.versionLabel'), false);
  assert.equal(legalSrc.includes('#tabs'), true, 'legal.vue 必须使用 PageContainer #tabs');
  assert.equal(legalSrc.includes('el-segmented'), false, 'legal.vue 不得回退使用 el-segmented');

  const mailSrc = read('src/views/system/mail.vue');
  assert.equal(mailSrc.includes('settings-rail'), false, 'mail.vue 不得再嵌套页内 settings-rail 侧栏');
  assert.equal(mailSrc.includes('#tabs'), true, 'mail.vue 必须使用 PageContainer #tabs');
  assert.equal(read('src/views/system/components/mail-brand-panel.vue').includes('mail-brand-live-preview'), true);

  const ossSrc = read('src/views/resource/oss.vue');
  assert.equal(ossSrc.includes('layout="content"'), true);
  assert.equal(ossSrc.includes('#status'), true);
  const paramSrc = read('src/views/system/param.vue');
  assert.equal(paramSrc.includes('layout="content"'), true);
  assert.equal(paramSrc.includes('#status'), true);
  assert.equal(paramSrc.includes('isProtectedParamKey'), true);
  assert.equal(paramSrc.includes('account.registeruser'), true);

  const zhSystem = evaluateTs('src/lang/locales/zh-cn/system.ts');
  const enSystem = evaluateTs('src/lang/locales/en/system.ts');
  assert.equal(zhSystem.default.system.mail.page.title, '邮件服务');
  assert.equal(enSystem.default.system.mail.page.title, 'Mail Service');
});
