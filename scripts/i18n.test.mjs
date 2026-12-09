import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as vue from 'vue';

const evaluateTs = (file, imports = {}, globals = {}) => {
  const source = fs.readFileSync(file, 'utf8');
  const code = ts.transpileModule(source, {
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
      assert.ok(name in imports, `Unexpected dependency ${name}`);
      return imports[name];
    },
    Error,
    Map,
    Set,
    URL,
    Promise,
    Response,
    ReadableStream,
    Blob,
    ...globals,
  });
  return mod.exports;
};

const flushDictionary = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

const dictionaryFixture = () => {
  const session = { tenantId: '100001', generation: 'one' };
  const language = vue.reactive({ language: 'zh-cn' });
  const calls = [];
  let notifySession, invalidate;
  let now = 0;
  const { useDictionary } = evaluateTs('src/composables/useDictionary.ts', {
    vue,
    '@/api/system/dict': {
      getDictionary: code => new Promise((resolve, reject) => {
        calls.push({ code, resolve: items => resolve({ data: { data: items } }), reject });
      }),
      registerDictionaryCacheInvalidator: callback => { invalidate = callback; },
    },
    '@/store/common': { useCommonStore: () => language },
    '@/utils/session': {
      getAuthSession: () => session,
      subscribeAuthSession: callback => { notifySession = callback; },
    },
  }, { Date: { now: () => now } });
  const scope = vue.effectScope();
  return {
    language,
    calls,
    use: (code, type) => scope.run(() => useDictionary(code, type)),
    invalidate: codes => invalidate(codes),
    changeSession: next => notifySession(next),
    advance: elapsed => { now += elapsed; },
    stop: () => scope.stop(),
  };
};

test('display labels preserve original order, precision, zero and partial fallback', () => {
  const { resolveDisplayLabels, indexTranslationItems } = evaluateTs('src/utils/displayLabels.ts');
  const raw = '1123598814738675001';
  const labels = indexTranslationItems([{ value: '001', label: 'Leading zero' }, { value: raw, label: 'Department' }]);
  const displayed = resolveDisplayLabels([raw, '1', '001', 0, '', null], labels);
  assert.deepEqual(Array.from(displayed, item => item.value), [raw, '1', '001', '0']);
  assert.deepEqual(Array.from(displayed, item => item.label), ['Department', undefined, 'Leading zero', undefined]);
  assert.equal(resolveDisplayLabels(undefined, labels).length, 0);
  assert.equal(resolveDisplayLabels(raw, new Map())[0].label, undefined);
});

test('dictionary shares bilingual indexes, refreshes mounted consumers and discards stale loads', async () => {
  const fixture = dictionaryFixture();
  try {
    const first = fixture.use('notice');
    const second = fixture.use('notice', 'number');
    assert.deepEqual(fixture.calls.map(call => call.code), ['notice']);
    fixture.calls[0].resolve([
      { dictKey: '01', dictValue: '通知', dictValueEn: 'Notice' },
      { dictKey: '0', dictValue: '普通' },
    ]);
    await flushDictionary();
    assert.equal(first.display.value.index.get('01'), '通知');
    assert.equal(first.display.value.index.has('1'), false);
    assert.equal(second.display.value.options[0].dictKey, 1);
    assert.equal(second.display.value.options[1].dictKey, 0);
    fixture.language.language = 'en';
    assert.equal(first.display.value.index.get('01'), 'Notice');
    assert.equal(first.display.value.index.get('0'), '普通');
    assert.equal(fixture.calls.length, 1);
    fixture.invalidate(['notice', 'previous-code']);
    assert.equal(fixture.calls.length, 2);
    fixture.changeSession({ tenantId: '100002', generation: 'two' });
    assert.equal(fixture.calls.length, 3);
    fixture.calls[2].resolve([{ dictKey: '01', dictValue: '当前会话' }]);
    await flushDictionary();
    fixture.calls[1].reject(new Error('old request failed'));
    await flushDictionary();
    assert.equal(first.display.value.index.get('01'), '当前会话');
    assert.equal(second.failed.value, false);
    const third = fixture.use('notice');
    await flushDictionary();
    assert.equal(third.display.value.index.get('01'), '当前会话');
    assert.equal(fixture.calls.length, 3);

    fixture.advance(5 * 60_000);
    void first.load();
    assert.equal(fixture.calls.length, 4);
    fixture.calls[3].reject(new Error('current request failed'));
    await flushDictionary();
    assert.equal(first.failed.value, true);
    void first.load();
    fixture.calls[4].resolve([{ dictKey: '01', dictValue: '恢复' }]);
    await flushDictionary();
    assert.equal(first.display.value.index.get('01'), '恢复');
  } finally {
    fixture.stop();
  }
});

test('dictionary cache evicts the oldest completed group at capacity', async () => {
  const fixture = dictionaryFixture();
  try {
    for (let i = 0; i <= 64; i++) {
      fixture.use(`group-${i}`);
      fixture.calls[i].resolve([]);
      await flushDictionary();
    }
    fixture.use('group-64');
    assert.equal(fixture.calls.length, 65);
    fixture.use('group-0');
    assert.equal(fixture.calls.length, 66);
  } finally {
    fixture.stop();
  }
});

test('dictionary option API enables exact lookup and still filters an old gateway response', async () => {
  const requests = [];
  const { getDictionary } = evaluateTs('src/api/system/dict.ts', {
    '@/lang': { t: key => key },
    '@/utils/referenceCache': {
      createReferenceCache: () => ({
        getOrLoad: (_key, loader) => loader(),
        invalidate: () => {},
      }),
    },
    '@/axios': { default: async request => {
      requests.push(request);
      const row = { code: 'notice', parent_id: '1', dict_key: '01', dict_value: '通知', sort: 1 };
      const records = [
        { ...row, id: '1', parent_id: '0', dict_key: '-1' },
        { ...row, id: '2' },
        { ...row, id: '3', dict_key: '0' },
        { ...row, id: '4', code: 'notice_other' },
        { ...row, id: '5', dict_key: '-1' },
      ];
      return { data: { data: { records, total: records.length, size: 200 } } };
    }, __esModule: true },
  });
  const options = await getDictionary(' notice ');
  assert.equal(requests.length, 1);
  assert.equal(requests[0].params.exact_code, true);
  assert.equal(requests[0].params.code, 'notice');
  assert.deepEqual(Array.from(options.data.data, item => item.dictKey), ['01', '0']);
});

test('remote user detail keeps the current row after a previous response arrives', async () => {
  const { useRemoteDetail } = evaluateTs('src/composables/useRemoteDetail.ts', { vue });
  const pending = new Map();
  const detail = useRemoteDetail(id => new Promise(resolve => pending.set(id, resolve)));
  const first = detail.load('older');
  const second = detail.load('current');
  pending.get('current')({ deptId: '1123598814738675001' });
  await second;
  pending.get('older')({ deptId: '1' });
  assert.equal(await first, null);
  assert.equal(detail.data.value.deptId, '1123598814738675001');
});

const loadLocaleObject = entryFile => {
  const cache = new Map();
  const loadSync = target => {
    const abs = path.resolve(target);
    if (cache.has(abs)) return cache.get(abs);
    const code = fs.readFileSync(abs, 'utf8');
    const out = ts.transpileModule(code, {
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
        for (const candidate of [
          base,
          `${base}.ts`,
          path.join(base, 'index.ts'),
        ]) {
          if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
            return loadSync(candidate);
          }
        }
        throw new Error(`Unexpected locale dependency: ${spec}`);
      },
    });
    cache.set(abs, mod.exports);
    return mod.exports;
  };
  const loaded = loadSync(entryFile);
  return loaded.default ?? loaded;
};

test('normalizeLanguage 与 toAcceptLanguage 正确处理中英及历史 ja 回退', () => {
  const locale = evaluateTs('src/lang/locale.ts');
  assert.equal(locale.normalizeLanguage('en'), 'en');
  assert.equal(locale.normalizeLanguage('zh-cn'), 'zh-cn');
  assert.equal(locale.normalizeLanguage('ja'), 'zh-cn');
  assert.equal(locale.normalizeLanguage('fr'), 'zh-cn');
  assert.equal(locale.normalizeLanguage(undefined), 'zh-cn');
  assert.equal(locale.toAcceptLanguage('zh-cn'), 'zh-CN');
  assert.equal(locale.toAcceptLanguage('en'), 'en-US');
  assert.equal(locale.toHtmlLang('zh-cn'), 'zh-CN');
  assert.equal(locale.toHtmlLang('en'), 'en-US');
});

test('normalizeBackendRoutes 按 menuTitles 或 row.code 映射 meta.i18n，自定义菜单回退 row.name', () => {
  const zh = loadLocaleObject('src/lang/locales/zh-cn/index.ts');
  const en = loadLocaleObject('src/lang/locales/en/index.ts');
  const { normalizeBackendRoutes } = evaluateTs('src/router/menu.ts', {
    '@/config/website': { __esModule: true, default: { menu: { iconDefault: 'icon-caidan' } } },
    '@/lang': { t: key => key },
    './viewRegistry': { resolveMenuComponent: component => component || 'Layout' },
  });

  const tree = normalizeBackendRoutes([
    {
      id: '1',
      parent_id: '0',
      name: '系统管理',
      code: 'system',
      path: '/system',
      component: 'Layout',
      icon: 'Setting',
      category: 1,
      sort: 1,
    },
    {
      id: '2',
      parent_id: '1',
      name: '用户管理',
      code: 'user',
      path: '/system/user',
      component: 'views/system/user',
      icon: 'User',
      category: 1,
      sort: 1,
    },
    {
      id: '3',
      parent_id: '1',
      name: '自定义模块',
      code: 'custom_module_x',
      path: '/system/custom-x',
      component: 'views/system/param',
      icon: 'Menu',
      category: 1,
      sort: 2,
    },
    {
      id: '4',
      parent_id: '0',
      name: '资源管理',
      code: 'resource_management',
      path: '/resource',
      component: 'Layout',
      category: 1,
      sort: 2,
    },
    {
      id: '5',
      parent_id: '4',
      name: '附件管理',
      code: 'resource_attach',
      path: '/resource/attach',
      component: 'views/resource/attach',
      category: 1,
      sort: 1,
    },
  ]);

  assert.equal(tree.length, 2);
  assert.equal(tree[0].meta?.i18n, 'system');
  assert.equal(tree[0].children?.[0].meta?.i18n, 'user');
  assert.equal(tree[0].children?.[1].meta?.i18n, 'custom_module_x');
  assert.equal(en.route[tree[0].meta.i18n], 'System');
  assert.equal(en.route[tree[0].children[0].meta.i18n], 'Users');
  assert.equal(zh.route[tree[0].children[0].meta.i18n], '用户管理');
  assert.equal(en.route[tree[0].children[1].meta.i18n], undefined);
  assert.equal(en.route[tree[1].meta.i18n], 'Resources');
  assert.equal(en.route[tree[1].children[0].meta.i18n], 'Attachments');
});

test('axios 请求拦截器按当前语言动态注入 Accept-Language', async () => {
  let currentLang = 'zh-cn';
  let requestHandler;
  const fakeAxios = {
    defaults: {},
    interceptors: {
      request: {
        use: onFulfilled => {
          requestHandler = onFulfilled;
        },
      },
      response: {
        use: () => {},
      },
    },
    isCancel: () => false,
    isAxiosError: () => false,
    request: async cfg => cfg,
  };

  evaluateTs('src/axios.ts', {
    axios: { __esModule: true, default: fakeAxios },
    '@/utils/util': { serialize: d => d },
    'element-plus': { ElMessage: { error: () => {} } },
    '@/config/website': {
      __esModule: true,
      default: { Authorization: 'Blade-Auth', statusWhiteList: [] },
    },
    nprogress: {
      __esModule: true,
      default: { configure: () => {}, start: () => {}, done: () => {} },
    },
    'nprogress/nprogress.css': {},
    '@/utils/validate': { isURL: url => /^https?:\/\//.test(url || '') },
    '@/config/env': { baseUrl: '' },
    '@/lang': { getCurrentLocale: () => currentLang, t: key => key },
    '@/lang/locale': evaluateTs('src/lang/locale.ts'),
    '@/utils/session': {
      getAuthSession: () => null,
      isSessionCurrent: () => true,
      StaleSessionError: class extends Error {},
    },
  });

  const makeHeaders = () => {
    const map = new Map();
    return {
      set: (k, v) => map.set(k, v),
      delete: k => map.delete(k),
      get: k => map.get(k),
    };
  };

  const zhCfg = await requestHandler({
    url: '/blade-system/user/list',
    method: 'get',
    headers: makeHeaders(),
  });
  assert.equal(zhCfg.headers.get('Accept-Language'), 'zh-CN');

  currentLang = 'en';
  const enCfg = await requestHandler({
    url: '/blade-system/user/list',
    method: 'get',
    headers: makeHeaders(),
  });
  assert.equal(enCfg.headers.get('Accept-Language'), 'en-US');
});
