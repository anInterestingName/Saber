// REQ-2026-058 商品封面直传、Abort 取消清理、封面/头像纯预签名直链缓存与单次自动重签专项单测
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { compileScript, parse } from '@vue/compiler-sfc';
import { createPinia, defineStore, setActivePinia } from 'pinia';
import ts from 'typescript';
import * as vue from 'vue';

const read = file => fs.readFileSync(file, 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));

const flush = async (ticks = 6) => {
  for (let i = 0; i < ticks; i += 1) {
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
    AbortController,
    AbortSignal,
    DOMException,
    Blob,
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
    setTimeout,
    clearTimeout,
    importMeta: { env: {} },
    ...globals,
  });
  return mod.exports;
};

const mountSfc = (file, extraModules = {}, propsObj = {}, globals = {}) => {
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
  const unmounted = [];
  const emitted = [];
  let exposed = {};
  const modules = {
    vue: {
      ...vue,
      onMounted: fn => mounted.push(fn),
      onBeforeUnmount: fn => unmounted.push(fn),
    },
    'vue-i18n': { useI18n: () => ({ t: (key, params) => (params ? `${key}:${JSON.stringify(params)}` : key) }) },
    '@element-plus/icons-vue': new Proxy({}, { get: (_, prop) => ({ name: String(prop) }) }),
    ...extraModules,
  };

  const mod = { exports: {} };
  vm.runInNewContext(js, {
    exports: mod.exports,
    module: mod,
    require: name => {
      if (Object.hasOwn(modules, name)) return modules[name];
      throw new Error(`Unexpected dependency ${name} in ${file}`);
    },
    URL,
    URLSearchParams,
    AbortController,
    AbortSignal,
    DOMException,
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
    setTimeout,
    clearTimeout,
    importMeta: { env: {} },
    ...globals,
  });

  const component = mod.exports.default;
  const props = vue.reactive(propsObj);
  const scope = vue.effectScope();
  const setupState = scope.run(() =>
    component.setup(props, {
      expose: obj => {
        exposed = obj || {};
      },
      emit: (event, ...args) => emitted.push([event, args]),
    })
  );
  return {
    setupState,
    exposed,
    props,
    emitted,
    template: descriptor.template?.content || '',
    runMounted: () => mounted.forEach(fn => fn()),
    unmount: () => {
      unmounted.forEach(fn => fn());
      scope.stop();
    },
  };
};

test('FE-01: uploadProductCover 前置拦截非法格式与超限体积，委托 uploadFile 直传并返回稳定逻辑路径', async () => {
  const uploadCalls = [];
  let mockUploadResult = {
    attachId: '987654321012345678',
    originalName: 'hero.webp',
    size: 2048,
    name: '000000/20261211/hero.webp',
    link: '/blade-resource/attach/content?key=000000%2F20261211%2Fhero.webp',
    previewLink: '',
  };

  const catalog = evaluateTs('src/api/commerce/catalog.ts', {
    '@/api/resource/file': {
      uploadFile: async (file, options) => {
        uploadCalls.push({ file, options });
        options?.onProgress?.(45);
        options?.onProgress?.(100);
        return mockUploadResult;
      },
    },
    '@/lang': { t: key => key },
    './admin': { commerceRead: async () => ({}), commerceWrite: async () => ({}) },
  });

  // 1. 非 PNG/JPEG/WebP 与空/超 2 MiB 文件前置拦截，零触发 uploadFile
  for (const badName of ['evil.svg', 'anim.gif', 'raw.bmp', 'noext']) {
    await assert.rejects(
      () => catalog.uploadProductCover({ name: badName, size: 1024, type: 'image/png' }),
      err => err && err.message === 'commerce.product.coverInvalidType'
    );
  }
  await assert.rejects(
    () => catalog.uploadProductCover({ name: 'empty.png', size: 0, type: 'image/png' }),
    err => err && err.message === 'commerce.product.coverTooLarge'
  );
  await assert.rejects(
    () =>
      catalog.uploadProductCover({
        name: 'huge.jpg',
        size: 2 * 1024 * 1024 + 1,
        type: 'image/jpeg',
      }),
    err => err && err.message === 'commerce.product.coverTooLarge'
  );
  assert.equal(uploadCalls.length, 0);

  // 2. 合法 2 MiB 边界文件委托 uploadFile({ resolvePreview: false, silentError: true, onProgress, signal })
  const percents = [];
  const ac = new AbortController();
  const boundaryFile = { name: 'HERO.WEBP', size: 2 * 1024 * 1024, type: 'image/webp' };
  const result = await catalog.uploadProductCover(boundaryFile, {
    onProgress: p => percents.push(p),
    signal: ac.signal,
  });

  assert.equal(uploadCalls.length, 1);
  assert.equal(uploadCalls[0].file, boundaryFile);
  assert.equal(uploadCalls[0].options.resolvePreview, false);
  assert.equal(uploadCalls[0].options.silentError, true);
  assert.equal(uploadCalls[0].options.signal, ac.signal);
  assert.deepEqual(percents, [45, 100]);
  assert.deepEqual(plain(result), {
    attach_id: '987654321012345678',
    cover_url: '/blade-commerce/shop/cover?id=987654321012345678',
    original_name: 'hero.webp',
    size: 2048,
  });
  assert.equal(result.cover_url.startsWith('http'), false, '严禁返回预签名 URL 供表单落库');

  // 3. 服务端未返回 attachId 时明确报错
  mockUploadResult = { ...mockUploadResult, attachId: undefined };
  await assert.rejects(
    () => catalog.uploadProductCover({ name: 'ok.png', size: 512, type: 'image/png' }),
    err => err && err.message === 'commerce.product.coverUploadFailed'
  );
});

test('FE-01: uploadFile 与 resolveResourceLink 透传 silentError 且彻底移除 proxy/fetchControlledFileBlob', async () => {
  const axiosCalls = [];
  const xhrRequests = [];
  class MockXMLHttpRequest {
    constructor() {
      this.headers = {};
      this.upload = {};
      xhrRequests.push(this);
    }
    open(method, url) {
      this.method = method;
      this.url = url;
    }
    setRequestHeader(k, v) {
      this.headers[k] = v;
    }
    send(file) {
      this.upload.onprogress?.({ lengthComputable: true, loaded: file.size, total: file.size });
      this.status = 200;
      this.onload?.();
    }
  }

  const fileMod = evaluateTs(
    'src/api/resource/file.ts',
    {
      '@/axios': {
        __esModule: true,
        default: async cfg => {
          axiosCalls.push(cfg);
          if (cfg.url === '/blade-resource/oss/endpoint/direct-upload/init') {
            return {
              data: {
                data: {
                  mode: 'presigned_put',
                  upload_id: 'up-100',
                  upload_url: 'https://oss.example.com/blade/000000/cover.png?sig=put',
                  method: 'PUT',
                  required_headers: {
                    'Content-Type': 'image/png',
                    'Proxy-Connection': 'keep-alive',
                  },
                },
              },
            };
          }
          if (cfg.url === '/blade-resource/oss/endpoint/direct-upload/complete') {
            return {
              data: {
                data: {
                  id: '777',
                  name: '000000/cover.png',
                  original_name: 'cover.png',
                  attach_size: 128,
                },
              },
            };
          }
          if (cfg.url === '/blade-resource/oss/endpoint/presigned-url') {
            return {
              data: {
                data: {
                  url: 'https://oss.example.com/blade/000000/cover.png?sig=get',
                  object_key: '000000/cover.png',
                  expires: 900,
                  direct: true,
                  storage_driver: 'minio',
                },
              },
            };
          }
          throw new Error(`Unexpected request: ${cfg.url}`);
        },
      },
      '@/config/env': { baseUrl: '' },
      '@/lang': { t: key => key },
      '@/utils/session': {
        getAuthSession: () => ({ generation: 'g1', tenantId: '000000' }),
        isSessionCurrent: () => true,
        StaleSessionError: class extends Error {},
      },
    },
    {
      XMLHttpRequest: MockXMLHttpRequest,
      window: { location: { origin: 'https://staratlas.example.com' } },
    }
  );

  assert.equal('fetchControlledFileBlob' in fileMod, false);

  const stages = [];
  const uploaded = await fileMod.uploadFile(
    { name: 'cover.png', size: 128, type: 'image/png' },
    { silentError: true, onStageChange: s => stages.push(s) }
  );
  assert.deepEqual(stages, ['init', 'uploading', 'completing']);
  assert.equal(xhrRequests.length, 1);
  assert.equal(xhrRequests[0].headers['Proxy-Connection'], undefined);
  assert.equal(xhrRequests[0].headers['Content-Type'], 'image/png');
  assert.equal(uploaded.attachId, '777');
  assert.deepEqual(
    axiosCalls.map(c => ({ url: c.url, silent: c.meta?.silentError })),
    [
      { url: '/blade-resource/oss/endpoint/direct-upload/init', silent: true },
      { url: '/blade-resource/oss/endpoint/direct-upload/complete', silent: true },
      { url: '/blade-resource/oss/endpoint/presigned-url', silent: true },
    ]
  );

  // resolveResourceLink 透传 silentError，外部链接直出不请求
  const resolved = await fileMod.resolveResourceLink(
    '/blade-resource/attach/content?key=000000%2Fcover.png',
    { disposition: 'inline', expires: 120, silentError: true }
  );
  assert.equal(resolved, 'https://oss.example.com/blade/000000/cover.png?sig=get');
  assert.equal(axiosCalls.at(-1).meta?.silentError, true);

  const countBeforeExternal = axiosCalls.length;
  const external = await fileMod.resolveResourceLink('https://cdn.example.com/pic.png', {
    silentError: true,
  });
  assert.equal(external, 'https://cdn.example.com/pic.png');
  assert.equal(axiosCalls.length, countBeforeExternal);
});

const createEditorMocks = ({ uploadHandler, errorMessages }) => ({
  '@/axios': { BladeBusinessError: class extends Error {} },
  '@/api/commerce/catalog': {
    getCategories: async () => ({
      records: [{ id: 'cat-1', parent_id: '0', name: '分类', sort: 0, status: 1 }],
    }),
    getProduct: async () => ({
      product: {
        id: 'p-1',
        lock_version: '1',
        category_id: 'cat-1',
        code: 'prod-1',
        name: '商品A',
        delivery_type: 'CARD',
        description: '',
        cover_attach_id: 'orig-main',
        cover_url: '/blade-commerce/shop/cover?id=orig-main',
        sort: 0,
        status: 1,
      },
      skus: [
        {
          id: 's-1',
          lock_version: '1',
          product_id: 'p-1',
          code: 's1',
          name: '规格1',
          points_price: '100',
          status: 1,
          sort: 0,
          available_stock: '5',
          cover_attach_id: 'orig-s1',
          cover_url: '/blade-commerce/shop/cover?id=orig-s1',
        },
        {
          id: 's-2',
          lock_version: '1',
          product_id: 'p-1',
          code: 's2',
          name: '规格2',
          points_price: '200',
          status: 1,
          sort: 1,
          available_stock: '5',
          cover_attach_id: '',
          cover_url: '',
        },
      ],
    }),
    saveProductOneStop: async () => ({ id: 'p-1', lock_version: '2', status: 1 }),
    uploadProductCover: uploadHandler,
  },
  '@/api/commerce/fulfillment': {
    getFulfillmentProviders: async () => [],
    getFulfillmentVersions: async () => ({ records: [], total: 0 }),
  },
  '@/api/commerce/selfService': { getBuyerShopPolicy: async () => ({}) },
  '@/api/commerce/settings': { getShopPolicy: async () => ({}) },
  '@/api/resource/file': { uploadFile: async () => ({}) },
  '@/api/resource/management': { getAttachList: async () => ({ data: { data: { records: [] } } }) },
  '@/components/detail-drawer/main.vue': { default: {} },
  '@/components/form-section/main.vue': { default: {} },
  '@/components/inline-hint/main.vue': { default: {} },
  '@/components/status-tag/main.vue': { default: {} },
  '@/composables/useFormDirty': {
    useFormDirty: () => ({ dirty: vue.ref(false), markClean() {} }),
  },
  '@/composables/useRemoteDetail': {
    useRemoteDetail: () => ({
      data: vue.ref([]),
      loading: vue.ref(false),
      failed: vue.ref(false),
      load: async () => {},
    }),
  },
  '@/store/user': {
    useUserStore: () => ({
      tenantId: '000000',
      userInfo: { userId: '1' },
      permission: {},
      isAdmin: false,
    }),
  },
  '@/utils/feedback': {
    confirmAction: async () => true,
    showErrorMessage: msg => errorMessages.push(msg),
    showSuccessMessage() {},
    showWarningMessage() {},
  },
  '@/utils/permission': { hasActionPermission: () => false },
  '../adminInput': { positiveInt64: () => true },
  '../adminSupport': { versionConflict: () => false },
  '../catalogPresentation': {
    evaluateWorkbenchReadiness: () => ({ readyToPublish: true, items: [] }),
  },
  '../cardUsagePresentation': {
    normalizeCardFormat: v => v || { mode: 'plain', delimiter: '', fields: [] },
    resolveDirectRedeemUrl: () => '',
    validateCardFormat: () => ({ valid: true }),
    validateCardRedeemUrl: () => true,
  },
  '../categoryTree': {
    buildCategoryTree: () => ({ roots: [], pathMap: new Map() }),
    toCategorySelectOptions: () => [],
  },
  '../selfServicePresentation': {
    DEFAULT_LOW_STOCK_THRESHOLD: 5,
    DEFAULT_STOCK_DISPLAY_MODE: 'exact',
    deliveryTypeMeta: () => ({ label: 'CARD' }),
    formatBalanceMoney: v => String(v),
    formatCardStockTagByPolicy: () => ({ label: '充足', type: 'success' }),
    normalizeLowStockThreshold: () => 5,
    normalizeStockDisplayMode: () => 'exact',
    resolveSafeCoverUrl: raw => (raw ? String(raw) : ''),
  },
  './card-format-editor.vue': { default: {} },
  './product-buyer-preview.vue': { default: {} },
  './product-cover-thumb.vue': { default: {} },
  './product-editor-display-section.vue': { default: {} },
  './product-preview-dialog.vue': { default: {} },
  './product-sku-editor-list.vue': { default: {} },
});

const runEditorAbortContractSuite = async (file, initialProps) => {
  const errorMessages = [];
  const activeUploads = [];

  const uploadHandler = (fileObj, options = {}) =>
    new Promise((resolve, reject) => {
      const entry = {
        file: fileObj,
        signal: options.signal,
        onProgress: options.onProgress,
        aborted: false,
        resolve,
        reject,
      };
      activeUploads.push(entry);
      options.signal?.addEventListener(
        'abort',
        () => {
          entry.aborted = true;
          const err = new DOMException('aborted', 'AbortError');
          reject(err);
        },
        { once: true }
      );
    });

  const mounted = mountSfc(file, createEditorMocks({ uploadHandler, errorMessages }), initialProps);
  await flush();

  const api = mounted.exposed;

  // 1. 主图上传进度更新 + 覆盖重传自动 abort 前一次并静默忽略 AbortError
  const pMain1 = api.handleCoverUpload({ file: { name: 'm1.png', size: 100 } });
  const uMain1 = activeUploads.at(-1);
  assert.equal(api.coverUploading.value, true);
  uMain1.onProgress(42);
  assert.equal(api.coverUploadPercent.value, 42);

  const pMain2 = api.handleCoverUpload({ file: { name: 'm2.png', size: 100 } });
  const uMain2 = activeUploads.at(-1);
  assert.equal(uMain1.aborted, true, '覆盖重传主图必须自动 abort 上一次上传');
  await pMain1;
  assert.equal(errorMessages.length, 0, '主图 AbortError 必须静默忽略');
  assert.equal(api.coverUploading.value, true);

  uMain2.onProgress(88);
  assert.equal(api.coverUploadPercent.value, 88);
  uMain2.resolve({ attach_id: 'main-2', cover_url: '/blade-commerce/shop/cover?id=main-2' });
  await pMain2;
  assert.equal(api.coverUploading.value, false);
  assert.equal(api.draft.value.cover_attach_id, 'main-2');

  // 2. 多 SKU 并发独立 AbortController：删除 SKU-0 仅中止 SKU-0，不干扰 SKU-1
  const sku0Key = api.draft.value.skus[0].local_key;
  const sku1Key = api.draft.value.skus[1].local_key;
  const pSku0 = api.handleSkuCoverUpload(0, { file: { name: 's0.png', size: 100 } });
  const uSku0 = activeUploads.at(-1);
  const pSku1 = api.handleSkuCoverUpload(1, { file: { name: 's1.png', size: 100 } });
  const uSku1 = activeUploads.at(-1);
  uSku0.onProgress(30);
  uSku1.onProgress(65);
  assert.equal(api.skuCoverProgress[sku0Key], 30);
  assert.equal(api.skuCoverProgress[sku1Key], 65);

  api.removeSkuAt(0);
  assert.equal(uSku0.aborted, true, '删除正在上传的 SKU 行必须自动 abort 其控制器');
  assert.equal(uSku1.aborted, false, '删除 SKU-0 不得中止 SKU-1 的独立控制器');
  await pSku0;
  assert.equal(errorMessages.length, 0, '删除 SKU 导致的 AbortError 必须静默忽略');

  uSku1.resolve({ attach_id: 'sku-1-ok', cover_url: '/blade-commerce/shop/cover?id=sku-1-ok' });
  await pSku1;
  assert.equal(api.draft.value.skus[0].cover_attach_id, 'sku-1-ok');

  // 3. 普通业务错误应触发 showErrorMessage 并保留原主图
  const pMainFail = api.handleCoverUpload({ file: { name: 'bad.png', size: 100 } });
  const uMainFail = activeUploads.at(-1);
  uMainFail.reject(new Error('network boom'));
  await pMainFail;
  assert.deepEqual(errorMessages, ['network boom']);
  assert.equal(api.draft.value.cover_attach_id, 'main-2');

  // 4. 重置与卸载时自动 abort 主图与全部 SKU 在途上传，且静默忽略 AbortError
  const pResetMain = api.handleCoverUpload({ file: { name: 'r1.png', size: 100 } });
  const uResetMain = activeUploads.at(-1);
  const pResetSku = api.handleSkuCoverUpload(0, { file: { name: 'r2.png', size: 100 } });
  const uResetSku = activeUploads.at(-1);
  api.resetDraft();
  assert.equal(uResetMain.aborted, true, 'resetDraft 必须 abort 主图上传');
  assert.equal(uResetSku.aborted, true, 'resetDraft 必须 abort SKU 上传');
  await Promise.all([pResetMain, pResetSku]);
  assert.equal(errorMessages.length, 1);

  const pUnmountMain = api.handleCoverUpload({ file: { name: 'u1.png', size: 100 } });
  const uUnmountMain = activeUploads.at(-1);
  mounted.unmount();
  assert.equal(uUnmountMain.aborted, true, '组件卸载必须 abort 在途封面上传');
  await pUnmountMain;
  assert.equal(errorMessages.length, 1);
};

test('FE-01: product-editor-workbench 主图/SKU 独立 AbortController、进度百分比与静默取消清理', async () => {
  await runEditorAbortContractSuite(
    'src/views/commerce/components/product-editor-workbench.vue',
    {
      productId: 'p-1',
      categories: [{ id: 'cat-1', parent_id: '0', name: '分类', sort: 0, status: 1 }],
      canEdit: true,
      canPublish: true,
      canDelete: true,
      canBind: true,
      canImport: true,
    }
  );
});

test('FE-01: product-editor-drawer 主图/SKU 独立 AbortController、进度百分比与静默取消清理', async () => {
  await runEditorAbortContractSuite('src/views/commerce/components/product-editor-drawer.vue', {
    modelValue: true,
    productId: 'p-1',
    categories: [{ id: 'cat-1', parent_id: '0', name: '分类', sort: 0, status: 1 }],
    canEdit: true,
    canPublish: true,
    canDelete: true,
    canBind: true,
    canImport: true,
  });
});

test('FE-02: useCommerceCoverUrl 纯直链签发、安全缓冲 TTL（>60s 与 <=60s）、去重/6并发与登出切租户清空', async () => {
  let fakeNow = 1_700_000_000_000;
  class MockDate extends Date {
    static now() {
      return fakeNow;
    }
  }
  let currentSession = { generation: 'g1', tenantId: '000000' };
  const listeners = new Set();
  const presignCalls = [];
  let nextExpires = 900;
  let seq = 0;

  const unmountCallbacks = [];
  const vueStub = { ...vue, onBeforeUnmount: fn => unmountCallbacks.push(fn) };
  const mod = evaluateTs(
    'src/views/commerce/useCommerceCoverUrl.ts',
    {
      vue: vueStub,
      '@/api/resource/file': {
        getPresignedDownload: async (params, config) => {
          presignCalls.push({ params: plain(params), config: plain(config || {}) });
          seq += 1;
          return {
            url: `https://oss.staratlas.example.com/blade/obj-${params.attachId || params.objectKey}?v=${seq}`,
            objectKey: `000000/${params.attachId || params.objectKey}`,
            expires: nextExpires,
            direct: true,
            storageDriver: 'minio',
          };
        },
      },
      '@/utils/session': {
        getAuthSession: () => currentSession,
        subscribeAuthSession: fn => {
          listeners.add(fn);
          return () => listeners.delete(fn);
        },
      },
      './selfServicePresentation': { resolveSafeCoverUrl: raw => (raw ? String(raw).trim() : '') },
    },
    { Date: MockDate }
  );

  // 确认源码彻底移除 Blob / ObjectURL / axios
  const coverUrlSrc = read('src/views/commerce/useCommerceCoverUrl.ts');
  assert.equal(coverUrlSrc.includes('createObjectURL'), false);
  assert.equal(coverUrlSrc.includes('revokeObjectURL'), false);
  assert.equal(coverUrlSrc.includes('ALLOWED_COVER_MIME'), false);
  assert.equal(coverUrlSrc.includes('@/axios'), false);

  assert.equal(mod.parseCommerceCoverAttachId('/blade-commerce/shop/cover?id=888'), '888');
  assert.equal(mod.parseCommerceCoverAttachId('https://cdn.example.com/a.png'), '');

  const scope = vue.effectScope();
  let c1;
  let c2;
  scope.run(() => {
    c1 = mod.useCommerceCoverUrl(vue.ref('/blade-commerce/shop/cover?id=101'));
    c2 = mod.useCommerceCoverUrl(vue.ref('/blade-commerce/shop/cover?id=101'));
  });
  await flush();

  // 同 key 并发去重仅签发 1 次
  assert.equal(presignCalls.length, 1);
  assert.deepEqual(presignCalls[0], {
    params: { attachId: '101', disposition: 'inline' },
    config: { silentError: true },
  });
  assert.equal(c1.resolvedSrc.value, 'https://oss.staratlas.example.com/blade/obj-101?v=1');
  assert.equal(c2.resolvedSrc.value, c1.resolvedSrc.value);

  // expires=900s -> 缓冲 60s（安全 TTL = 840s）
  fakeNow += 839_999;
  const cHit = scope.run(() => mod.useCommerceCoverUrl(vue.ref('/blade-commerce/shop/cover?id=101')));
  await flush();
  assert.equal(presignCalls.length, 1, '839.999s 内必须命中缓存');
  assert.equal(cHit.resolvedSrc.value, 'https://oss.staratlas.example.com/blade/obj-101?v=1');

  // 到达 840s 立即过期淘汰并重签
  fakeNow += 1;
  const cExpired = scope.run(() =>
    mod.useCommerceCoverUrl(vue.ref('/blade-commerce/shop/cover?id=101'))
  );
  await flush();
  assert.equal(presignCalls.length, 2, '达到 840s 安全缓冲线必须重新签发');
  assert.equal(cExpired.resolvedSrc.value, 'https://oss.staratlas.example.com/blade/obj-101?v=2');

  // expires=60s -> 缓冲 5s（安全 TTL = 55s）
  nextExpires = 60;
  const cShort = scope.run(() =>
    mod.useCommerceCoverUrl(vue.ref('/blade-commerce/shop/cover?id=202'))
  );
  await flush();
  assert.equal(presignCalls.length, 3);
  fakeNow += 54_999;
  const cShortHit = scope.run(() =>
    mod.useCommerceCoverUrl(vue.ref('/blade-commerce/shop/cover?id=202'))
  );
  await flush();
  assert.equal(presignCalls.length, 3, 'expires=60s 在 54.999s 内应命中缓存');
  assert.equal(cShortHit.resolvedSrc.value, cShort.resolvedSrc.value);

  fakeNow += 1;
  const cShortExpired = scope.run(() =>
    mod.useCommerceCoverUrl(vue.ref('/blade-commerce/shop/cover?id=202'))
  );
  await flush();
  assert.equal(presignCalls.length, 4, 'expires=60s 到达 55s 必须过期重签');
  assert.notEqual(cShortExpired.resolvedSrc.value, cShort.resolvedSrc.value);

  // invalidateAndRetry 强制淘汰并重签
  const prevUrl = cShortExpired.resolvedSrc.value;
  const refreshed = await cShortExpired.invalidateAndRetry();
  assert.equal(refreshed, true);
  assert.equal(presignCalls.length, 5);
  assert.notEqual(cShortExpired.resolvedSrc.value, prevUrl);

  // 兼容 /blade-resource/attach/content?key= 路径
  const cResource = scope.run(() =>
    mod.useCommerceCoverUrl(vue.ref('/blade-resource/attach/content?key=000000%2Fpic.png'))
  );
  await flush();
  assert.deepEqual(presignCalls.at(-1).params, {
    objectKey: '000000/pic.png',
    disposition: 'inline',
  });
  assert.match(cResource.resolvedSrc.value, /obj-000000\/pic\.png/);

  // 切换租户立即清空全部缓存与活动实例
  currentSession = { generation: 'g2', tenantId: '100001' };
  listeners.forEach(fn => fn(currentSession));
  assert.equal(c1.resolvedSrc.value, '');
  assert.equal(cShortExpired.resolvedSrc.value, '');

  const callsBeforeTenantReload = presignCalls.length;
  scope.run(() => mod.useCommerceCoverUrl(vue.ref('/blade-commerce/shop/cover?id=101')));
  await flush();
  assert.equal(presignCalls.length, callsBeforeTenantReload + 1);

  // 登出广播清空缓存
  currentSession = null;
  listeners.forEach(fn => fn(null));
  assert.equal(cResource.resolvedSrc.value, '');

  // 验证 MAX_CONCURRENT_COVER_FETCHES = 6 并发队列上限
  let inFlight = 0;
  let peakInFlight = 0;
  const pendingResolvers = [];
  const queuedMod = evaluateTs(
    'src/views/commerce/useCommerceCoverUrl.ts',
    {
      vue: vueStub,
      '@/api/resource/file': {
        getPresignedDownload: params => {
          inFlight += 1;
          peakInFlight = Math.max(peakInFlight, inFlight);
          return new Promise(resolve => {
            pendingResolvers.push(() => {
              inFlight -= 1;
              resolve({
                url: `https://oss.example.com/blade/q-${params.attachId}`,
                objectKey: `q-${params.attachId}`,
                expires: 900,
                direct: true,
                storageDriver: 'minio',
              });
            });
          });
        },
      },
      '@/utils/session': {
        getAuthSession: () => ({ generation: 'g3', tenantId: '000000' }),
        subscribeAuthSession: () => () => {},
      },
      './selfServicePresentation': { resolveSafeCoverUrl: raw => (raw ? String(raw).trim() : '') },
    },
    { Date: MockDate }
  );
  const qHandles = [];
  scope.run(() => {
    for (let i = 1; i <= 9; i += 1) {
      qHandles.push(queuedMod.useCommerceCoverUrl(vue.ref(`/blade-commerce/shop/cover?id=${i}`)));
    }
  });
  await Promise.resolve();
  assert.equal(peakInFlight, 6, '在途封面签发并发上限必须严格为 6');
  while (pendingResolvers.length > 0) {
    const batch = pendingResolvers.splice(0, pendingResolvers.length);
    batch.forEach(fn => fn());
    await flush(2);
  }
  assert.equal(qHandles.every(h => h.resolvedSrc.value.startsWith('https://oss.example.com/blade/q-')), true);
  unmountCallbacks.forEach(fn => fn());
  scope.stop();
});

test('FE-02: product-cover-thumb.vue @error 最多自动重签 1 次，二次失败平滑降级且换图复位', async () => {
  const resolvedSrc = vue.ref('https://oss.example.com/blade/cover-1?v=1');
  const failed = vue.ref(false);
  let retryCalls = 0;
  let retryShouldSucceed = true;

  const mounted = mountSfc(
    'src/views/commerce/components/product-cover-thumb.vue',
    {
      '../useCommerceCoverUrl': {
        parseCommerceCoverAttachId: raw => {
          const m = String(raw || '').match(/id=([^&]+)/);
          return m ? m[1] : '';
        },
        useCommerceCoverUrl: () => ({
          resolvedSrc,
          failed,
          invalidateAndRetry: async () => {
            retryCalls += 1;
            if (!retryShouldSucceed) return false;
            resolvedSrc.value = `https://oss.example.com/blade/cover-1?v=${retryCalls + 1}`;
            return true;
          },
        }),
      },
    },
    { coverUrl: '/blade-commerce/shop/cover?id=101', deliveryType: 'CARD' }
  );

  assert.equal(mounted.template.includes('@error="handleImageError"'), true);
  assert.equal(mounted.setupState.loadFailed.value, false);

  // 1. 首次 error 触发 1 次自动重签并恢复
  await mounted.setupState.handleImageError();
  assert.equal(retryCalls, 1);
  assert.equal(mounted.setupState.loadFailed.value, false);
  assert.equal(resolvedSrc.value, 'https://oss.example.com/blade/cover-1?v=2');

  // 2. 同一封面二次 error 禁止再次重签，直接降级兜底占位
  await mounted.setupState.handleImageError();
  assert.equal(retryCalls, 1, '同一封面最多重签 1 次，防止死循环');
  assert.equal(mounted.setupState.loadFailed.value, true);

  // 3. 切换 coverUrl 后复位重试状态，若重签失败直接降级
  mounted.props.coverUrl = '/blade-commerce/shop/cover?id=202';
  await vue.nextTick();
  assert.equal(mounted.setupState.loadFailed.value, false);
  retryShouldSucceed = false;
  await mounted.setupState.handleImageError();
  assert.equal(retryCalls, 2);
  assert.equal(mounted.setupState.loadFailed.value, true);

  // 4. 外部 HTTPS 地址出错直接降级，不调用 invalidateAndRetry
  mounted.props.coverUrl = 'https://cdn.example.com/external.png';
  await vue.nextTick();
  await mounted.setupState.handleImageError();
  assert.equal(retryCalls, 2);
  assert.equal(mounted.setupState.loadFailed.value, true);

  mounted.unmount();
});

test('FE-02: store/user.ts refreshAvatarLink 并发防串号与 user-actions.vue @error 单次自动重签降级', async () => {
  setActivePinia(createPinia());
  let currentSession = {
    generation: 'gen-1',
    tenantId: '000000',
    token: 'tok-1',
    authMethod: 'browser',
    remembered: false,
    expiresAt: Date.now() + 3_600_000,
  };
  const resolveCalls = [];
  const resolveQueue = [];

  const userStoreMod = evaluateTs(
    'src/store/user.ts',
    {
      pinia: { defineStore },
      '@/api/user': {
        loginByUsername: async () => ({}),
        getUserInfo: async () => ({
          data: {
            data: {
              user: {
                id: 'u-1',
                name: 'Alice',
                tenant_id: '000000',
                account: 'alice',
                status: 1,
                avatar: '/blade-resource/attach/content?key=000000%2Favatar-u1.png',
              },
              roles: ['user'],
              permissions: [],
            },
          },
        }),
        logout: async () => ({}),
      },
      '@/api/session': {
        clearBrowserSessionConfigCache() {},
        getBrowserSessionConfig: async () => ({}),
        loginBrowserSession: async () => ({}),
        refreshBrowserSession: async () => ({}),
        logoutBrowserSession: async () => ({}),
      },
      '@/utils/browserSession': {
        finishPendingLogout: async () => {},
        withBrowserSessionLock: fn => fn(),
      },
      '@/api/email': { verifyEmailCode: async () => ({}) },
      '@/api/system/menu': {
        getRoutes: async () => ({ data: { data: [] } }),
        getTopMenu: async () => ({ data: { data: [] } }),
      },
      '@/api/resource/file': {
        resolveResourceLink: (link, opts) => {
          resolveCalls.push({ link, opts: plain(opts || {}) });
          return new Promise((resolve, reject) => {
            resolveQueue.push({ resolve, reject });
          });
        },
        resourceKey: link => {
          const m = String(link || '').match(/key=([^&]+)/);
          return m ? decodeURIComponent(m[1]) : null;
        },
      },
      '@/router/menu': { normalizeBackendRoutes: () => [] },
      '@/router/dynamic-router': { clearDynamicRoutes() {} },
      '@/config/website': { default: { key: 'saber' } },
      '@/utils/store': { setStore() {}, removeStore() {} },
      '@/utils/session': {
        clearAuthSession() {
          currentSession = null;
        },
        createAuthSession: () => currentSession,
        createBrowserSession: () => currentSession,
        beginSessionGeneration: () => 'gen-next',
        sessionGeneration: () => currentSession?.generation || '',
        currentAuthMethod: () => currentSession?.authMethod || 'browser',
        logoutIntent: () => false,
        setLogoutIntent() {},
        clearLogoutIntent() {},
        getAuthSession: () => currentSession,
        isSessionCurrent: gen => currentSession?.generation === gen,
        saveAuthSession: s => {
          currentSession = s;
        },
        subscribeAuthSession: () => () => {},
        StaleSessionError: class extends Error {},
      },
      '@/axios': {
        BladeBusinessError: class extends Error {},
        isSessionAuthRejection: () => false,
        notifySessionExpired() {},
        setSessionRefreshHandler() {},
      },
      '@/lang': { t: k => k },
      '@/utils/oidcStorage': { clearOidcLogin() {} },
      './common': { useCommonStore: () => ({ clearLock() {}, setIsLock() {}, resetSettings() {} }) },
      './tags': { useTagsStore: () => ({ clearTag() {}, delAllTag() {}, resetTags() {} }) },
    },
    {
      window: { location: { origin: 'https://staratlas.example.com' } },
      sessionStorage: { removeItem() {}, getItem: () => null, setItem() {} },
    }
  );

  const userStore = userStoreMod.useUserStore();
  userStore.sessionGeneration = 'gen-1';
  userStore.token = 'tok-1';
  userStore.tenantId = '000000';

  // 1. GetUserInfo 保存 rawAvatar 并以 silentError: true 后台解析直链
  await userStore.GetUserInfo();
  assert.equal(userStore.rawAvatar, '/blade-resource/attach/content?key=000000%2Favatar-u1.png');
  assert.equal(resolveCalls.length, 1);
  assert.equal(resolveCalls[0].opts.silentError, true);
  resolveQueue.shift().resolve('https://oss.example.com/blade/avatar-u1.png?v=1');
  await flush();
  assert.equal(userStore.userInfo.avatar, 'https://oss.example.com/blade/avatar-u1.png?v=1');

  // 2. 并发两次 refreshAvatarLink 仅最新序号胜出，旧慢响应不覆盖新直链
  const slowRefresh = userStore.refreshAvatarLink();
  const fastRefresh = userStore.refreshAvatarLink();
  const slowEntry = resolveQueue.shift();
  const fastEntry = resolveQueue.shift();
  fastEntry.resolve('https://oss.example.com/blade/avatar-u1.png?v=3');
  assert.equal(await fastRefresh, 'https://oss.example.com/blade/avatar-u1.png?v=3');
  slowEntry.resolve('https://oss.example.com/blade/avatar-u1.png?v=2-stale');
  assert.equal(await slowRefresh, '');
  assert.equal(userStore.userInfo.avatar, 'https://oss.example.com/blade/avatar-u1.png?v=3');

  // 3. user-actions.vue @error 最多调用 1 次 refreshAvatarLink，二次 error 降级 brand-mark
  const actionsStore = vue.reactive({
    userInfo: {
      userName: 'Alice',
      account: 'alice',
      avatar: 'https://oss.example.com/blade/avatar-u1.png?v=3',
    },
    rawAvatar: '/blade-resource/attach/content?key=000000%2Favatar-u1.png',
    isAdmin: false,
    permission: {},
    menuAll: [],
    token: 'tok-1',
    tenantId: '000000',
    refreshCalls: 0,
    nextRefreshUrl: 'https://oss.example.com/blade/avatar-u1.png?v=4',
    async refreshAvatarLink() {
      this.refreshCalls += 1;
      if (!this.nextRefreshUrl) return '';
      this.userInfo = { ...this.userInfo, avatar: this.nextRefreshUrl };
      return this.nextRefreshUrl;
    },
  });

  const actionsMyAssetStore = vue.reactive({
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

  const actionsMounted = mountSfc(
    'src/page/index/user-actions.vue',
    {
      pinia: { storeToRefs: s => vue.toRefs(s) },
      'vue-router': { useRouter: () => ({ push: async () => {}, replace: async () => {} }) },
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
      '@/store/myAsset': { useMyAssetStore: () => actionsMyAssetStore },
      '@/store/user': { useUserStore: () => actionsStore },
      '@/components/user-avatar/main.vue': { default: {} },
      '@/components/status-tag/main.vue': { default: {} },
      './top/top-inbox.vue': { default: {} },
      './top/top-lang.vue': { default: {} },
      './top/top-lock.vue': { default: {} },
      './top/top-logs.vue': { default: {} },
      './setting.vue': { default: {} },
    },
    { placement: 'header' }
  );

  // 首次 error 自动重签恢复
  await actionsMounted.setupState.handleAvatarError();
  assert.equal(actionsStore.refreshCalls, 1);
  assert.equal(actionsMounted.setupState.avatarLoadError.value, false);
  assert.equal(
    actionsMounted.setupState.avatarUrl.value,
    'https://oss.example.com/blade/avatar-u1.png?v=4'
  );

  // 同一 rawAvatar 二次 error 不再重签，直接降级 user-avatar 默认文字头像
  await actionsMounted.setupState.handleAvatarError();
  assert.equal(actionsStore.refreshCalls, 1);
  assert.equal(actionsMounted.setupState.avatarLoadError.value, true);

  // 切换 rawAvatar 复位单次重试；若续签返回空则直接降级
  actionsStore.rawAvatar = '/blade-resource/attach/content?key=000000%2Favatar-u2.png';
  actionsStore.nextRefreshUrl = '';
  await vue.nextTick();
  assert.equal(actionsMounted.setupState.avatarLoadError.value, false);
  await actionsMounted.setupState.handleAvatarError();
  assert.equal(actionsStore.refreshCalls, 2);
  assert.equal(actionsMounted.setupState.avatarLoadError.value, true);

  // 4. 会话代际切换后，旧 refreshAvatarLink 晚到响应不得串号写入
  const staleRefresh = userStore.refreshAvatarLink();
  const staleEntry = resolveQueue.shift();
  currentSession = { generation: 'gen-2', tenantId: '100001' };
  userStore.setUserInfo(null);
  assert.equal(userStore.rawAvatar, '');
  staleEntry.resolve('https://oss.example.com/blade/avatar-u1.png?v=leaked');
  assert.equal(await staleRefresh, '');
  assert.equal(userStore.userInfo, null);

  actionsMounted.unmount();
  userStore.clearSession();
  userStore.$dispose();
});

test('user/info.vue: 头像解析失败置空兜底、@error 自动重签 1 次、外链跳过及上传重置重试态', async () => {
  const resolveCalls = [];
  let nextResolveImpl = async () => 'https://oss.example.com/blade/avatar-v1.png';
  let nextUploadResult = {
    link: '/blade-resource/attach/content?key=000000%2Fuploaded-avatar.png',
    previewLink: 'https://oss.example.com/blade/uploaded-avatar.png?sig=1',
  };

  const infoUserStore = vue.reactive({
    roles: ['administrator'],
    sessionGeneration: 'gen-1',
    async GetUserInfo() {},
    async LogOut() {},
  });

  const infoMounted = mountSfc('src/views/user/info.vue', {
    dayjs: () => ({ format: () => '' }),
    pinia: {
      storeToRefs: () => ({
        language: vue.ref('zh-cn'),
        setting: vue.ref({ theme: 'light', colorPrimary: '#409eff' }),
      }),
    },
    'vue-router': {
      onBeforeRouteLeave: () => {},
      useRouter: () => ({ replace: async () => {} }),
    },
    'element-plus': { ElForm: {} },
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
      showErrorMessage() {},
      showInfoMessage() {},
      showSuccessMessage() {},
      showWarningMessage() {},
    },
    '@/composables/useEmailLoginConfig': {
      useEmailLoginConfig: () => ({
        enabled: vue.ref(false),
        loading: vue.ref(false),
        failed: vue.ref(false),
        load: async () => {},
      }),
    },
    '@/api/email': { getEmailBinding: async () => ({ data: { data: { email: '' } } }) },
    '@/api/resource/file': {
      resolveResourceLink: async (link, opts) => {
        resolveCalls.push({ link, opts });
        return await nextResolveImpl(link, opts);
      },
      resourceKey: link => {
        const prefix = '/blade-resource/attach/content?key=';
        return typeof link === 'string' && link.startsWith(prefix)
          ? decodeURIComponent(link.slice(prefix.length))
          : null;
      },
      uploadFile: async () => nextUploadResult,
    },
    '@/api/system/user': {
      getUserInfo: async () => ({ data: { data: {} } }),
      updatePassword: async () => ({}),
      updateUserInfo: async () => ({}),
    },
    '@/store/common': { useCommonStore: () => ({ setSetting() {}, setLanguage() {} }) },
    '@/store/user': { useUserStore: () => infoUserStore },
    '@/utils/session': {
      getAuthSession: () => ({ generation: 'gen-1' }),
      StaleSessionError: class extends Error {},
      subscribeAuthSession: () => () => {},
    },
    '@/utils/clipboard': { copyWithToast: async () => {} },
    '@/utils/theme': {
      applyTheme() {},
      normalizePrimaryColor: c => c || '#409eff',
      primaryColorOptions: [],
      resolvePresetPreviewColor: () => '#409eff',
    },
  });

  // 1. 模板绑定与降级条件校验
  assert.match(infoMounted.template, /<user-avatar/);
  assert.match(infoMounted.template, /:src="avatarPreview"/);
  assert.match(infoMounted.template, /:load-error="avatarLoadError"/);
  assert.match(infoMounted.template, /@error="handleAvatarLoadError"/);

  // 2. applyProfile 解析失败时 avatarPreview 置空（不得回退为已下线逻辑路径）
  const rawAvatar1 = '/blade-resource/attach/content?key=000000%2Favatar-1.png';
  nextResolveImpl = async () => {
    throw new Error('presign failed');
  };
  await infoMounted.setupState.applyProfile({
    id: '1001',
    tenantId: '000000',
    account: 'alice',
    name: 'Alice',
    realName: 'Alice',
    avatar: rawAvatar1,
    phone: '',
    status: 1,
  });
  assert.equal(infoMounted.setupState.avatarPreview.value, '');
  assert.equal(infoMounted.setupState.savedAvatarPreview.value, '');
  assert.equal(resolveCalls[0].opts.silentError, true);

  // 3. applyProfile 成功后再触发首次 @error，自动重签 1 次并同步更新 savedAvatarPreview
  nextResolveImpl = async () => 'https://oss.example.com/blade/avatar-1.png?sig=initial';
  await infoMounted.setupState.applyProfile({
    id: '1001',
    tenantId: '000000',
    account: 'alice',
    name: 'Alice',
    realName: 'Alice',
    avatar: rawAvatar1,
    phone: '',
    status: 1,
  });
  assert.equal(
    infoMounted.setupState.avatarPreview.value,
    'https://oss.example.com/blade/avatar-1.png?sig=initial'
  );

  resolveCalls.length = 0;
  nextResolveImpl = async () => 'https://oss.example.com/blade/avatar-1.png?sig=retried';
  await infoMounted.setupState.handleAvatarLoadError();
  assert.equal(resolveCalls.length, 1);
  assert.equal(resolveCalls[0].link, rawAvatar1);
  assert.equal(resolveCalls[0].opts.silentError, true);
  assert.equal(infoMounted.setupState.avatarLoadError.value, false);
  assert.equal(
    infoMounted.setupState.avatarPreview.value,
    'https://oss.example.com/blade/avatar-1.png?sig=retried'
  );
  assert.equal(
    infoMounted.setupState.savedAvatarPreview.value,
    'https://oss.example.com/blade/avatar-1.png?sig=retried'
  );

  // 4. 同一头像再次 @error 不再请求，直接降级 user-avatar 默认文字头像
  await infoMounted.setupState.handleAvatarLoadError();
  assert.equal(resolveCalls.length, 1);
  assert.equal(infoMounted.setupState.avatarLoadError.value, true);

  // 5. 上传新头像后重置错误态与单次重试状态，新头像 @error 可重签 1 次
  await infoMounted.setupState.handleAvatarUpload({ name: 'new.png', type: 'image/png', size: 128 });
  assert.equal(infoMounted.setupState.avatarLoadError.value, false);
  assert.equal(
    infoMounted.setupState.avatarPreview.value,
    'https://oss.example.com/blade/uploaded-avatar.png?sig=1'
  );
  nextResolveImpl = async () => 'https://oss.example.com/blade/uploaded-avatar.png?sig=2';
  await infoMounted.setupState.handleAvatarLoadError();
  assert.equal(resolveCalls.length, 2);
  assert.equal(
    infoMounted.setupState.avatarPreview.value,
    'https://oss.example.com/blade/uploaded-avatar.png?sig=2'
  );
  // 草稿头像重签不应覆写 savedAvatarPreview
  assert.equal(
    infoMounted.setupState.savedAvatarPreview.value,
    'https://oss.example.com/blade/avatar-1.png?sig=retried'
  );

  // 6. 外链头像 @error 不发起重签，直接降级 user-avatar 默认文字头像
  resolveCalls.length = 0;
  await infoMounted.setupState.applyProfile({
    id: '1001',
    tenantId: '000000',
    account: 'alice',
    name: 'Alice',
    realName: 'Alice',
    avatar: 'https://cdn.example.com/public-avatar.png',
    phone: '',
    status: 1,
  });
  await infoMounted.setupState.handleAvatarLoadError();
  assert.equal(resolveCalls.length, 1);
  assert.equal(infoMounted.setupState.avatarLoadError.value, true);

  infoMounted.unmount();
});
