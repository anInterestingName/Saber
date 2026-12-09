import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';
import ts from 'typescript';
import * as vue from 'vue';
import { parse } from '@vue/compiler-sfc';

const evaluateTs = (filePath, mocks = {}, globals = {}) => {
  const source = fs.readFileSync(filePath, 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
    },
  });
  const mod = { exports: {} };
  vm.runInNewContext(outputText, {
    module: mod,
    exports: mod.exports,
    AbortController,
    AbortSignal,
    Error,
    Promise,
    Set,
    Map,
    WeakMap,
    WeakSet,
    Date,
    Math,
    Number,
    String,
    Array,
    Object,
    Reflect,
    JSON,
    URL,
    setTimeout,
    clearTimeout,
    ...globals,
    require: name => {
      if (name in mocks) return mocks[name];
      throw new Error(`Unexpected require in ${filePath}: ${name}`);
    },
  });
  return mod.exports;
};

test('PERF-FE-06: 4 个核心 Composable 接入 AbortController、shallowRef 与 onScopeDispose 自动中止', async () => {
  const { usePagedList } = evaluateTs('src/composables/usePagedList.ts', { vue });
  const { useTreeList } = evaluateTs('src/composables/useTreeList.ts', { vue });
  const { useRemoteOptions } = evaluateTs('src/composables/useRemoteOptions.ts', { vue });
  const { useRemoteDetail } = evaluateTs('src/composables/useRemoteDetail.ts', { vue });

  const pagedSignals = [];
  const scope1 = vue.effectScope();
  let paged;
  scope1.run(() => {
    paged = usePagedList({
      fetcher: (_c, _s, _q, signal) => {
        pagedSignals.push(signal);
        return new Promise((resolve, reject) => {
          signal?.addEventListener('abort', () => {
            const err = new Error('aborted');
            err.name = 'AbortError';
            reject(err);
          });
          if (pagedSignals.length === 2) {
            resolve({ records: [{ id: '1', nested: { flag: true } }], total: 1 });
          }
        });
      },
      resolveResponse: r => r,
      createInitialQuery: () => ({}),
    });
  });

  const p1 = paged.load();
  const p2 = paged.load();
  await Promise.all([p1, p2]);
  assert.equal(pagedSignals[0].aborted, true, '新请求必须中止旧请求 signal');
  assert.equal(paged.failed.value, false, 'AbortError 不得置 failed=true');
  assert.equal(vue.isReactive(paged.data.value[0]), false, 'paged.data 必须使用 shallowRef');
  scope1.stop();

  // useTreeList onScopeDispose 中止在途请求
  let treeSignal;
  const scope2 = vue.effectScope();
  let tree;
  scope2.run(() => {
    tree = useTreeList({
      fetcher: (_q, signal) => {
        treeSignal = signal;
        return new Promise(() => {});
      },
      resolveResponse: r => r,
      createInitialQuery: () => ({}),
    });
  });
  void tree.load();
  assert.equal(treeSignal.aborted, false);
  scope2.stop();
  assert.equal(treeSignal.aborted, true, '作用域销毁时必须中止树列表请求');

  // useRemoteOptions & useRemoteDetail abort + shallowRef
  let optionSignal;
  let detailSignal;
  const opt = useRemoteOptions((_kw, signal) => {
    optionSignal = signal;
    return Promise.resolve([{ label: 'A', value: '1', meta: { x: 1 } }]);
  });
  await opt.load('k');
  assert.equal(vue.isReactive(opt.options.value[0]), false, 'options 必须使用 shallowRef');

  const optPending = useRemoteOptions((_kw, signal) => {
    optionSignal = signal;
    return new Promise(() => {});
  });
  void optPending.load('pending');
  optPending.clear();
  assert.equal(optionSignal.aborted, true, 'clear() 必须中止在途 options 请求');

  const det = useRemoteDetail((_id, signal) => {
    detailSignal = signal;
    return new Promise(() => {});
  });
  void det.load('9');
  det.clear();
  assert.equal(detailSignal.aborted, true, 'clear() 必须中止在途 detail 请求');
});

test('PERF-FE-06: useDictionary 热缓存命中同步写 result 且不置 loading=true', async () => {
  const dictCalls = [];
  const { useDictionary } = evaluateTs('src/composables/useDictionary.ts', {
    vue,
    '@/store/common': { useCommonStore: () => ({ language: 'zh-cn' }) },
    '@/utils/session': {
      getAuthSession: () => ({ tenantId: '000000', generation: 1 }),
      subscribeAuthSession: () => () => {},
    },
    '@/api/system/dict': {
      registerDictionaryCacheInvalidator: () => () => {},
      getDictionary: async code => {
        dictCalls.push(code);
        return {
          data: {
            code: 200,
            msg: '',
            data: [{ dictKey: '1', dictValue: '启用', dictValueEn: 'Enabled' }],
          },
        };
      },
    },
  });

  const scope1 = vue.effectScope();
  let first;
  scope1.run(() => {
    first = useDictionary('sys_yes_no', 'string');
  });
  assert.equal(first.loading.value, true);
  assert.equal(first.loaded.value, false);
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(first.loading.value, false);
  assert.equal(first.loaded.value, true);
  assert.equal(first.display.value.index.get('1'), '启用');

  // 第二次挂载直接同步命中，loading 从未变 true
  const scope2 = vue.effectScope();
  let second;
  const loadingTransitions = [];
  scope2.run(() => {
    second = useDictionary('sys_yes_no', 'string');
    loadingTransitions.push(second.loading.value);
  });
  assert.deepEqual(loadingTransitions, [false]);
  assert.equal(second.loaded.value, true);
  assert.equal(second.display.value.index.get('1'), '启用');
  assert.equal(dictCalls.length, 1);

  scope1.stop();
  scope2.stop();
});

test('PERF-FE-06: useFormDirty 递归结构对比不依赖 JSON.stringify 且键序无关', () => {
  let stringifyCalls = 0;
  const { useFormDirty } = evaluateTs(
    'src/composables/useFormDirty.ts',
    { vue },
    {
      JSON: {
        ...JSON,
        stringify: (...args) => {
          stringifyCalls += 1;
          return JSON.stringify(...args);
        },
      },
    }
  );

  const form = vue.ref({ b: 2, a: 1, nested: { list: ['x'], empty: undefined } });
  const { dirty, markClean } = useFormDirty(form);
  assert.equal(dirty.value, false);
  form.value = { a: 1, b: 2, nested: { list: ['x'] } };
  assert.equal(dirty.value, false);
  form.value.nested.list[0] = 'y';
  assert.equal(dirty.value, true);
  markClean();
  assert.equal(dirty.value, false);
  assert.equal(stringifyCalls, 0, '默认结构对比不得调用 JSON.stringify');
});

test('PERF-FE-06: applyTheme 对相同主题指纹且无 Pre-Paint 内联变量时幂等短路', () => {
  let setPropertyCalls = 0;
  const inlineVars = new Map([
    ['--saber-canvas', '#f7f8fa'],
    ['--saber-text-primary', '#1f2329'],
  ]);
  const root = {
    classList: { toggle() {} },
    dataset: {},
    style: {
      setProperty: (k, v) => {
        setPropertyCalls += 1;
        inlineVars.set(k, v);
      },
      getPropertyValue: k => inlineVars.get(k) ?? '',
      removeProperty: k => inlineVars.delete(k),
    },
  };
  const { applyTheme } = evaluateTs(
    'src/utils/theme.ts',
    {},
    {
      document: { documentElement: root, body: null, querySelector: () => null },
      window: { matchMedia: () => ({ matches: false }) },
    }
  );

  applyTheme({ theme: 'light', colorPrimary: '#2563eb', sidebarTheme: 'light', layout: 'side' });
  const afterFirst = setPropertyCalls;
  assert.ok(afterFirst > 0);
  // 相同配置再次调用必须直接短路
  applyTheme({ theme: 'light', colorPrimary: '#2563eb', sidebarTheme: 'light', layout: 'side' });
  assert.equal(setPropertyCalls, afterFirst);
  // 切换主色后立即生效
  applyTheme({ theme: 'light', colorPrimary: '#059669', sidebarTheme: 'light', layout: 'side' });
  assert.ok(setPropertyCalls > afterFirst);
});

test('PERF-FE-06: 未开启页签时 addTag(persist: false) 不写 tagList 存储', () => {
  const storeWrites = [];
  const { useTagsStore } = evaluateTs('src/store/tags.ts', {
    pinia: { defineStore: (_id, def) => () => ({ ...def.state(), ...def.actions }) },
    '@/config/website': { default: { firstPage: { label: 'Home', path: '/wel/index' } }, __esModule: true },
    '@/utils/store': {
      getStore: () => undefined,
      setStore: payload => storeWrites.push(payload.name),
      removeStore: () => {},
    },
  });

  const tags = useTagsStore();
  tags.addTag({ name: 'A', path: '/a', fullPath: '/a' }, { persist: false });
  assert.equal(tags.currentTag.fullPath, '/a');
  assert.equal(tags.tagList.length, 0);
  assert.equal(storeWrites.length, 0);
});

test('PERF-FE-06: KeepAlive max=10 与去卡片 backdrop-filter 静态约束', () => {
  for (const layoutFile of ['src/page/index/index.vue', 'src/page/index/layout.vue']) {
    const src = fs.readFileSync(layoutFile, 'utf8');
    assert.match(src, /<keep-alive[^>]*:max="10"/);
  }
  for (const cardFile of [
    'src/views/commerce/components/shop-product-card.vue',
    'src/views/commerce/components/product-card-grid.vue',
  ]) {
    const { descriptor } = parse(fs.readFileSync(cardFile, 'utf8'));
    const style = descriptor.styles.map(s => s.content).join('\n');
    assert.doesNotMatch(style, /backdrop-filter/);
  }
});
