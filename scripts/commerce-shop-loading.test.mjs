import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { compileScript, parse } from '@vue/compiler-sfc';
import ts from 'typescript';
import * as vue from 'vue';

const read = filePath => readFileSync(filePath, 'utf8');

const evaluate = (source, modules = {}, globals = {}) => {
  const code = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const exports = {};
  runInNewContext(code, {
    exports,
    require: name => {
      if (Object.hasOwn(modules, name)) return modules[name];
      if (name.endsWith('.vue')) return { default: {} };
      throw new Error(`缺少测试依赖 ${name}`);
    },
    TextDecoder,
    TextEncoder,
    URL,
    URLSearchParams,
    AbortController,
    crypto: webcrypto,
    ...globals,
  });
  return exports;
};

const createFakeTimers = () => {
  let nextId = 1;
  const timers = new Map();
  return {
    setTimeout(fn, delay) {
      const id = nextId++;
      timers.set(id, { fn, delay });
      return id;
    },
    clearTimeout(id) {
      timers.delete(id);
    },
    async flushAll() {
      for (const [id, entry] of [...timers.entries()]) {
        timers.delete(id);
        entry.fn();
        await Promise.resolve();
      }
    },
    get pendingCount() {
      return timers.size;
    },
  };
};

const mountShopSfc = ({ getShopProducts, getShopCategories, getMyAsset } = {}) => {
  const fakeTimers = createFakeTimers();
  const scopeDisposers = [];
  const vueHooks = {
    ...vue,
    onMounted() {},
    onActivated() {},
    onDeactivated() {},
    onScopeDispose(fn) {
      scopeDisposers.push(fn);
    },
  };
  const pagedList = evaluate(read('src/composables/usePagedList.ts'), { vue: vueHooks });
  const remoteDetail = evaluate(read('src/composables/useRemoteDetail.ts'), { vue: vueHooks });
  const moneyModule = evaluate(read('src/views/commerce/money.ts'), {
    '@/utils/money': evaluate(read('src/utils/money.ts')),
  });
  const selfServicePresentation = evaluate(read('src/views/commerce/selfServicePresentation.ts'), {
    './money': moneyModule,
    '@/lang': { t: key => key },
    dayjs: () => ({ isValid: () => true, format: () => '2026-12-11 12:00:00' }),
  });
  const rechargePresentation = evaluate(read('src/views/commerce/rechargePresentation.ts'), {
    './money': moneyModule,
    '@/lang': { t: key => key },
  });
  const entitlementPresentation = evaluate(read('src/views/commerce/entitlementPresentation.ts'), {
    '@/utils/formatBytes': evaluate(read('src/utils/formatBytes.ts')),
    '@/lang': { t: key => key },
  });

  const sfc = read('src/views/commerce/shop.vue');
  const { descriptor } = parse(sfc, { filename: 'shop.vue' });
  const { content } = compileScript(descriptor, {
    id: 'shop-loading-test',
    inlineTemplate: false,
  });

  const deps = {
    vue: vueHooks,
    'vue-i18n': { useI18n: () => ({ t: key => key }) },
    'vue-router': {
      useRoute: () => ({ query: {} }),
      useRouter: () => ({ push() {}, replace() {} }),
    },
    '@element-plus/icons-vue': new Proxy({}, { get: () => ({}) }),
    'element-plus': {
      ElMessage: { info() {}, warning() {}, success() {}, error() {} },
      ElMessageBox: { confirm: async () => {} },
    },
    '@/axios': { BladeBusinessError: class BladeBusinessError extends Error {} },
    '@/api/commerce/payment': {
      cancelMyDirectPurchase: async () => ({}),
      checkoutDirectPurchase: async () => ({}),
      getDirectPayOptions: async () => ({ enabled: false, methods: [] }),
      getMyDirectPurchase: async () => ({}),
    },
    '@/api/commerce/selfService': {
      getBuyerShopPolicy: async () => ({ default_exchange_notice: '', lock_version: '0' }),
      getMyAsset: getMyAsset ?? (async () => ({ id: '1', available: '12800', status: 1 })),
      getShopCategories: getShopCategories ?? (async () => ({ records: [] })),
      getShopProduct: async () => ({ product: {}, skus: [] }),
      getShopProducts: getShopProducts ?? (async () => ({ records: [], total: 0 })),
      getVpnPurchasePreview: async () => ({}),
      redeem: async () => ({}),
    },
    './entitlementPresentation': entitlementPresentation,
    './rechargePresentation': rechargePresentation,
    './selfServicePresentation': selfServicePresentation,
    '@/composables/usePagedList': pagedList,
    '@/composables/useRemoteDetail': remoteDetail,
    '@/store/user': {
      useUserStore: () => ({
        tenantId: '000000',
        userInfo: { userId: '1' },
        permission: { 'commerce:me:recharge': true },
      }),
    },
    '@/utils/feedback': {
      confirmAction: async () => {},
      notifyAction() {},
      showErrorMessage() {},
      showInfoMessage() {},
      showSuccessMessage() {},
      showWarningMessage() {},
    },
    '@/utils/session': {
      getAuthSession: () => ({ generation: 1 }),
      isSessionCurrent: () => true,
    },
    './adminSupport': { useCommerceAction: () => vue.ref(true) },
    '@/store/myAsset': {
      useMyAssetStore: () => ({
        account: vue.ref(null),
        loading: vue.ref(false),
        failed: vue.ref(false),
        isFrozen: vue.computed(() => false),
        isUnopened: vue.computed(() => false),
        displayAmount: vue.computed(() => '—'),
        startRealtimeSync() {},
        stopRealtimeSync() {},
        ensureLoaded: async () => null,
        refresh: async () => null,
        syncFromAccount() {},
        reset() {},
      }),
    },
    '@/store/realtime': {
      useRealtimeStore: () => ({
        status: 'off',
        onEvent: () => () => {},
      }),
    },
    './composables/usePaymentRealtimeSync': {
      PAYMENT_FALLBACK_POLL_INTERVAL_MS: 8000,
      usePaymentRealtimeSync: () => ({
        isOnline: vue.ref(false),
        isFallbackPolling: vue.ref(false),
        stop() {},
        reconcileFallbackTimer() {},
      }),
    },
  };

  const { default: component } = evaluate(content, deps, {
    window: {
      setTimeout: fakeTimers.setTimeout,
      clearTimeout: fakeTimers.clearTimeout,
      matchMedia: () => ({ matches: false }),
    },
    sessionStorage: {
      getItem: () => null,
      setItem() {},
      removeItem() {},
    },
  });

  const state = component.setup({}, { emit() {}, expose() {} });
  return {
    state,
    fakeTimers,
    unmount: () => scopeDisposers.forEach(fn => fn()),
  };
};

test('shop-product-skeleton 采用纯几何流光骨架，1:1 对齐真实卡片比例并支持暗黑与降动效', () => {
  const skeletonSrc = read('src/views/commerce/components/shop-product-skeleton.vue');
  assert.doesNotMatch(skeletonSrc, /<el-skeleton\b|<el-skeleton-item\b|variant=["']image["']/);
  assert.match(skeletonSrc, /aspect-ratio:\s*4\s*\/\s*3/);
  assert.match(skeletonSrc, /var\(--saber-control-height-small\)/);
  assert.match(skeletonSrc, /\.shop-skeleton-grid--fade/);
  assert.match(skeletonSrc, /:global\(html\.dark\)\s+\.shop-skeleton-bone::after/);
  assert.match(skeletonSrc, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
});

test('shop.vue 使用专属流光骨架、Tab 占位、双控件平齐余额、轻量刷新与失败重试态', () => {
  const shopSrc = read('src/views/commerce/shop.vue');
  assert.match(shopSrc, /<shop-product-skeleton\b/);
  assert.doesNotMatch(shopSrc, /<el-skeleton\b|<el-skeleton-item\b/);
  assert.doesNotMatch(shopSrc, /class="shop-product-grid"[^>]*v-loading="loading"/);
  assert.match(shopSrc, /class="shop-refresh-bar"/);
  assert.match(shopSrc, /class="shop-balance-chip"/);
  assert.match(
    shopSrc,
    /class="balance-pill__actions"[\s\S]*v-if="canRecharge"[\s\S]*@click="openRecharge"[\s\S]*commerce\.recharge\.pay/
  );
  assert.match(
    shopSrc,
    /\.shop-balance-chip\s*\{[\s\S]*?height:\s*var\(--saber-control-height\)/
  );
  assert.match(
    shopSrc,
    /\.shop-recharge-btn\s*\{[\s\S]*?height:\s*var\(--saber-control-height\)/
  );
  assert.match(shopSrc, /class="shop-tab-skeleton-pill"/);
  assert.match(shopSrc, /class="shop-error-state"[\s\S]*<el-result[\s\S]*status="error"[\s\S]*@click="reload"/);
  assert.doesNotMatch(shopSrc, /class="shop-delivery-segmented"[\s\S]*?:disabled="loading"/);
  assert.doesNotMatch(shopSrc, /v-model="onlyRedeemable"[\s\S]*?:disabled="loading"/);
  assert.doesNotMatch(shopSrc, /class="shop-sort-select"[\s\S]*?:disabled="loading"/);
});

test('shop.vue 180ms 防闪烁延时、极速返回跳过骨架与失败态恢复逻辑正确', async () => {
  let resolveProducts;
  let rejectNext = false;
  const { state, fakeTimers, unmount } = mountShopSfc({
    getShopProducts: () =>
      new Promise((resolve, reject) => {
        if (rejectNext) {
          reject(new Error('network error'));
          return;
        }
        resolveProducts = resolve;
      }),
  });

  try {
    // 1. 挂起首屏请求：0ms 不显示骨架，超过 180ms 后展示骨架
    const firstLoad = state.load();
    await vue.nextTick();
    assert.equal(state.loading.value, true);
    assert.equal(state.showInitialSkeleton.value, false);

    await fakeTimers.flushAll();
    assert.equal(state.showInitialSkeleton.value, true);

    resolveProducts({ records: [{ id: 'p1', name: 'A', category_id: 'c1', delivery_type: 'CARD', skus: [] }], total: 1 });
    await firstLoad;
    assert.equal(state.loading.value, false);
    assert.equal(state.showInitialSkeleton.value, false);

    // 2. 清空列表后模拟极速返回（定时器未触发前完成）：始终跳过骨架
    state.data.value = [];
    const fastLoad = state.load();
    await vue.nextTick();
    assert.equal(state.showInitialSkeleton.value, false);
    resolveProducts({ records: [{ id: 'p2', name: 'B', category_id: 'c1', delivery_type: 'CARD', skus: [] }], total: 1 });
    await fastLoad;
    assert.equal(state.showInitialSkeleton.value, false);

    // 3. 模拟首屏加载失败与重试恢复
    state.data.value = [];
    rejectNext = true;
    await state.reload();
    assert.equal(state.failed.value, true);
    assert.equal(state.loading.value, false);
    assert.equal(state.showInitialSkeleton.value, false);

    rejectNext = false;
    const retryPromise = state.reload();
    await vue.nextTick();
    assert.equal(state.failed.value, false);
    resolveProducts({ records: [{ id: 'p3', name: 'C', category_id: 'c1', delivery_type: 'CARD', skus: [] }], total: 1 });
    await retryPromise;
    assert.equal(state.failed.value, false);
    assert.equal(state.data.value.length, 1);
  } finally {
    unmount();
    assert.equal(fakeTimers.pendingCount, 0);
  }
});
