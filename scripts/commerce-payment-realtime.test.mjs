import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { compileScript, parse } from '@vue/compiler-sfc';
import ts from 'typescript';
import * as vue from 'vue';

const read = filePath => readFileSync(filePath, 'utf8');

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
    runInNewContext(out, {
      exports: mod.exports,
      module: mod,
      require: spec => {
        const base = path.resolve(path.dirname(abs), spec);
        for (const candidate of [base, `${base}.ts`, path.join(base, 'index.ts')]) {
          if (existsSync(candidate) && statSync(candidate).isFile()) {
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
const t = (key, params = {}) => {
  const msg = key.split('.').reduce((acc, part) => acc?.[part], zhLocale);
  if (msg === undefined) return key;
  return String(msg).replace(/\{(\w+)\}/g, (_, k) =>
    Object.hasOwn(params, k) ? String(params[k]) : `{${k}}`
  );
};

const evaluate = (source, modules = {}, globals = {}) => {
  const code = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const exports = {};
  const mergedModules = {
    '@/lang': { t },
    ...modules,
  };
  runInNewContext(code, {
    exports,
    require: name => {
      if (Object.hasOwn(mergedModules, name)) return mergedModules[name];
      if (name.endsWith('.vue')) return { default: {} };
      throw new Error(`缺少测试依赖 ${name}`);
    },
    URL,
    URLSearchParams,
    AbortController,
    setTimeout,
    clearTimeout,
    ...globals,
  });
  return exports;
};

const createFakeTimers = () => {
  let nextId = 1;
  const intervals = new Map();
  const timeouts = new Map();
  return {
    intervals,
    timeouts,
    setInterval(fn, ms) {
      const id = nextId++;
      intervals.set(id, { fn, ms });
      return id;
    },
    clearInterval(id) {
      intervals.delete(id);
    },
    setTimeout(fn, ms) {
      const id = nextId++;
      timeouts.set(id, { fn, ms });
      return id;
    },
    clearTimeout(id) {
      timeouts.delete(id);
    },
    tickIntervals(ms) {
      for (const item of [...intervals.values()]) {
        if (ms === undefined || item.ms === ms) item.fn();
      }
    },
  };
};

const createFakeDoc = () => {
  const listeners = new Map();
  return {
    hidden: false,
    listeners,
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      listeners.get(type)?.delete(fn);
    },
    emit(type) {
      for (const fn of [...(listeners.get(type) ?? [])]) fn();
    },
    listenerCount(type) {
      return listeners.get(type)?.size ?? 0;
    },
  };
};

const createFakeRealtime = (initialStatus = 'online') => {
  const listeners = new Map();
  const store = vue.reactive({
    status: initialStatus,
    onEvent(eventName, listener) {
      if (!listeners.has(eventName)) listeners.set(eventName, new Set());
      listeners.get(eventName).add(listener);
      return () => {
        listeners.get(eventName)?.delete(listener);
      };
    },
  });
  return {
    store,
    emit(eventName, payload, meta = { event: eventName }) {
      for (const fn of [...(listeners.get(eventName) ?? [])]) fn(payload, meta);
    },
    listenerCount(eventName) {
      return listeners.get(eventName)?.size ?? 0;
    },
  };
};

const createMemoryStorage = (seed = {}) => {
  const store = new Map(Object.entries(seed));
  return {
    store,
    api: {
      getItem: key => (store.has(key) ? store.get(key) : null),
      setItem: (key, val) => store.set(key, String(val)),
      removeItem: key => store.delete(key),
    },
  };
};

const flush = async (times = 6) => {
  for (let i = 0; i < times; i++) {
    await vue.nextTick();
    await Promise.resolve();
  }
};

const moneyModule = evaluate(read('src/views/commerce/money.ts'), {
  '@/utils/money': evaluate(read('src/utils/money.ts')),
});
const qrCode = evaluate(read('src/utils/qrCode.ts'));
const rechargePresentation = evaluate(read('src/views/commerce/rechargePresentation.ts'), {
  './money': moneyModule,
});
const promoPresentation = evaluate(read('src/views/commerce/promoPresentation.ts'), {
  './money': moneyModule,
  './rechargePresentation': rechargePresentation,
});
const selfServicePresentation = evaluate(read('src/views/commerce/selfServicePresentation.ts'), {
  dayjs: () => ({ isValid: () => true, format: () => '2026-12-23 10:00:00' }),
  './money': moneyModule,
});
const pagedList = evaluate(read('src/composables/usePagedList.ts'), { vue });
const remoteDetail = evaluate(read('src/composables/useRemoteDetail.ts'), { vue });

class BladeBusinessError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const mountCashierSfc = (relFile, { realtime, timers, doc, paymentApi, selfServiceApi, props = {} }) => {
  const filename = `src/views/commerce/${relFile}`;
  const { content } = compileScript(parse(read(filename), { filename }).descriptor, {
    id: relFile.replace(/[^a-z0-9]/gi, '_'),
  });
  const unmountedHooks = [];
  const emitted = [];
  const vueHooks = {
    ...vue,
    defineAsyncComponent: () => ({}),
    useModel(targetProps, name) {
      return vue.computed({
        get: () => targetProps[name],
        set: val => emitted.push({ event: `update:${name}`, val }),
      });
    },
    onMounted() {},
    onUnmounted(fn) {
      unmountedHooks.push(fn);
    },
    onBeforeUnmount() {},
    onActivated() {},
    onDeactivated() {},
  };
  const session = { generation: 'gen-1', tenantId: '000000' };
  const globals = {
    sessionStorage: createMemoryStorage().api,
    window: {
      setInterval: timers.setInterval,
      clearInterval: timers.clearInterval,
      setTimeout: timers.setTimeout,
      clearTimeout: timers.clearTimeout,
      location: { assign() {} },
      open: () => ({}),
      matchMedia: () => ({ matches: false }),
    },
    document: doc,
    navigator: { userAgent: 'Mozilla/5.0' },
  };
  const realtimeSyncModule = evaluate(
    read('src/views/commerce/composables/usePaymentRealtimeSync.ts'),
    {
      vue: vueHooks,
      '@/store/realtime': { useRealtimeStore: () => realtime.store },
    },
    globals
  );
  const elementPlusStub = {
    ElMessage: { warning() {}, success() {}, error() {}, info() {} },
    ElMessageBox: { confirm: async () => 'confirm' },
  };
  const feedbackModule = evaluate(read('src/utils/feedback.ts'), {
    vue: vueHooks,
    'element-plus': elementPlusStub,
  });
  const userStore = {
    tenantId: '000000',
    userInfo: { userId: 'u1' },
    permission: { 'commerce:me:recharge': true, 'vpn:subscription:self': true },
  };
  const { default: component } = evaluate(
    content,
    {
      vue: vueHooks,
      'vue-i18n': { useI18n: () => ({ t }) },
      'vue-router': {
        useRouter: () => ({ push() {}, replace() {} }),
        useRoute: () => ({ query: {} }),
      },
      '@element-plus/icons-vue': new Proxy({}, { get: () => ({}) }),
      'element-plus': elementPlusStub,
      '@/axios': { BladeBusinessError },
      '@/store/user': { useUserStore: () => userStore },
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
      '@/store/realtime': { useRealtimeStore: () => realtime.store },
      '@/api/commerce/payment': paymentApi,
      '@/api/commerce/promo': { previewRechargePromo: async () => ({}) },
      '@/api/commerce/selfService': selfServiceApi ?? {
        getBuyerShopPolicy: async () => ({}),
        getMyAsset: async () => ({ id: '1', available: '0', status: 1 }),
        getShopCategories: async () => ({ records: [] }),
        getShopProduct: async () => ({ product: { id: '1' }, skus: [] }),
        getShopProducts: async () => ({ records: [], total: 0 }),
        getVpnPurchasePreview: async () => null,
        redeem: async () => ({}),
      },
      '@/composables/usePagedList': pagedList,
      '@/composables/useRemoteDetail': remoteDetail,
      '@/utils/clipboard': { copyText: async () => true, copyWithToast: async () => true },
      '@/utils/feedback': feedbackModule,
      '@/utils/qrCode': qrCode,
      '@/utils/session': {
        getAuthSession: () => session,
        isSessionCurrent: generation => generation === session.generation,
      },
      './adminSupport': { useCommerceAction: () => vue.ref(true) },
      '../adminSupport': { useCommerceAction: () => vue.ref(true) },
      './composables/usePaymentRealtimeSync': realtimeSyncModule,
      '../composables/usePaymentRealtimeSync': realtimeSyncModule,
      './entitlementPresentation': { formatVpnAllowance: () => '100 GiB' },
      '../promoPresentation': promoPresentation,
      './promoPresentation': promoPresentation,
      '../rechargePresentation': rechargePresentation,
      './rechargePresentation': rechargePresentation,
      '../selfServicePresentation': selfServicePresentation,
      './selfServicePresentation': selfServicePresentation,
    },
    globals
  );
  const state = component.setup(props, {
    emit: (event, ...args) => emitted.push({ event, args }),
    expose() {},
  });
  return {
    state,
    emitted,
    unmount: () => unmountedHooks.forEach(fn => fn()),
  };
};

test('usePaymentRealtimeSync：online 零定时轮询 + 命中即刷 + 在途排队补刷 + 离线 8s 兜底 + 恢复停表 + 严防跨单/跨类型/跨租户', async () => {
  const realtime = createFakeRealtime('online');
  const timers = createFakeTimers();
  const doc = createFakeDoc();
  const syncModule = evaluate(
    read('src/views/commerce/composables/usePaymentRealtimeSync.ts'),
    {
      vue,
      '@/store/realtime': { useRealtimeStore: () => realtime.store },
    },
    { window: timers, document: doc }
  );

  assert.equal(syncModule.PAYMENT_FALLBACK_POLL_INTERVAL_MS, 8000);
  assert.equal(syncModule.isFallbackPollingStatus('online'), false);
  assert.equal(syncModule.isFallbackPollingStatus('connecting'), false);
  for (const status of ['off', 'retrying', 'paused', 'unavailable']) {
    assert.equal(syncModule.isFallbackPollingStatus(status), true);
  }

  const active = vue.ref(true);
  const bizId = vue.ref('1001');
  const isLoading = vue.ref(false);
  let refreshCount = 0;
  let pollCount = 0;

  const scope = vue.effectScope();
  const ctrl = scope.run(() =>
    syncModule.usePaymentRealtimeSync({
      bizType: 'RECHARGE',
      bizId: () => bizId.value,
      tenantId: () => '000000',
      active: () => active.value,
      isLoading: () => isLoading.value,
      onRefresh: () => {
        refreshCount += 1;
      },
      onPoll: () => {
        pollCount += 1;
      },
      realtime: realtime.store,
      timerApi: timers,
      docTarget: doc,
    })
  );

  // online 时 0 个兜底定时器且订阅已注册
  assert.equal(timers.intervals.size, 0);
  assert.equal(ctrl.isFallbackPolling.value, false);
  assert.equal(realtime.listenerCount('payment.updated'), 1);

  // 跨订单 / 跨类型 / 跨租户帧均被静默忽略
  realtime.emit('payment.updated', {
    tenant_id: '000000',
    biz_type: 'RECHARGE',
    biz_id: '9999',
    state: 'PAID',
  });
  realtime.emit('payment.updated', {
    tenant_id: '000000',
    biz_type: 'DIRECT_PURCHASE',
    biz_id: '1001',
    state: 'COMPLETED',
  });
  realtime.emit('payment.updated', {
    tenant_id: '999999',
    biz_type: 'RECHARGE',
    biz_id: '1001',
    state: 'PAID',
  });
  assert.equal(refreshCount, 0);

  // 精确命中即刻触发单次权威刷新
  realtime.emit('payment.updated', {
    tenant_id: '000000',
    biz_type: 'RECHARGE',
    biz_id: '1001',
    state: 'PAID',
    credit_state: 'CREDITED',
  });
  assert.equal(refreshCount, 1);

  // 在途请求期间命中事件会排队，请求结束后补刷 1 次
  isLoading.value = true;
  await flush();
  realtime.emit('payment.updated', {
    tenant_id: '000000',
    biz_type: 'RECHARGE',
    biz_id: '1001',
    state: 'PAID',
  });
  assert.equal(refreshCount, 1);
  isLoading.value = false;
  await flush();
  assert.equal(refreshCount, 2);

  // 切回前台触发单次权威校验
  doc.hidden = false;
  doc.emit('visibilitychange');
  assert.equal(refreshCount, 3);

  // connecting 不启动兜底定时器
  realtime.store.status = 'connecting';
  await flush();
  assert.equal(timers.intervals.size, 0);

  // 依次验证 off / retrying / paused / unavailable 均启动 8s 兜底轮询，恢复 online 立即停表并触发 1 次权威补查
  for (const degraded of ['off', 'retrying', 'paused', 'unavailable']) {
    realtime.store.status = degraded;
    await flush();
    assert.equal(timers.intervals.size, 1, `${degraded} 应启动兜底轮询`);
    const interval = [...timers.intervals.values()][0];
    assert.equal(interval.ms, 8000);
    const before = pollCount;
    timers.tickIntervals(8000);
    assert.equal(pollCount, before + 1);

    const beforeRecover = refreshCount;
    realtime.store.status = 'online';
    await flush();
    assert.equal(timers.intervals.size, 0, `${degraded} 恢复 online 应立即停表`);
    assert.equal(refreshCount, beforeRecover + 1, `${degraded} 恢复 online 应立即补刷 1 次权威详情`);
    const afterOnline = pollCount;
    timers.tickIntervals(8000);
    assert.equal(pollCount, afterOnline);
  }

  // P1-10：8s 内短断重连（未触发 8s 定时器）恢复 online 后立即补刷 1 次，且与同拍 connected(reconnect) 去重
  const beforeShortDrop = refreshCount;
  const beforeShortPoll = pollCount;
  realtime.store.status = 'retrying';
  await flush();
  assert.equal(timers.intervals.size, 1);
  realtime.emit('connected', { reconnect: true });
  realtime.store.status = 'online';
  await flush();
  assert.equal(timers.intervals.size, 0);
  assert.equal(pollCount, beforeShortPoll, '短断 8s 内不应发出兜底轮询');
  assert.equal(refreshCount, beforeShortDrop + 1, '短断恢复 online 应恰好补刷 1 次权威详情');

  // resync 事件也触发单次权威补查（首次 connected reconnect=false 不触发）
  await new Promise(resolve => setTimeout(resolve, 120));
  const beforeFirstConnected = refreshCount;
  realtime.emit('connected', { reconnect: false });
  await flush();
  assert.equal(refreshCount, beforeFirstConnected);
  realtime.emit('resync', { reason: 'overflow' });
  await flush();
  assert.equal(refreshCount, beforeFirstConnected + 1);

  // 切到 inactive 立即注销全部监听（payment.updated / connected / resync）、visibilitychange 与定时器
  active.value = false;
  await flush();
  assert.equal(realtime.listenerCount('payment.updated'), 0);
  assert.equal(realtime.listenerCount('connected'), 0);
  assert.equal(realtime.listenerCount('resync'), 0);
  assert.equal(doc.listenerCount('visibilitychange'), 0);
  assert.equal(timers.intervals.size, 0);

  scope.stop();
});

test('recharge-dialog.vue：SSE 在线 0 轮询、命中 payment.updated 仅走权威刷新、离线降级 8s、关闭注销监听', async () => {
  const realtime = createFakeRealtime('online');
  const timers = createFakeTimers();
  const doc = createFakeDoc();
  const future = new Date(Date.now() + 600_000).toISOString();
  let detailCalls = 0;
  let serverOrder = {
    id: '2001',
    package_name: '测试档',
    amount_fen: '1000',
    currency: 'CNY',
    points: '1000',
    method: 'WECHAT',
    payment_state: 'PENDING',
    credit_state: 'UNPAID',
    created_at: new Date().toISOString(),
    expires_at: future,
  };
  const props = vue.reactive({ modelValue: false, initialId: '2001', frozen: false });

  const { state, emitted, unmount } = mountCashierSfc('components/recharge-dialog.vue', {
    realtime,
    timers,
    doc,
    props,
    paymentApi: {
      getRechargeOptions: async () => ({ enabled: true, methods: ['WECHAT'], packages: [] }),
      checkoutRecharge: async () => ({}),
      getMyRecharge: async () => {
        detailCalls += 1;
        return { order: { ...serverOrder } };
      },
      getMyRecharges: async () => ({ records: [], total: '0' }),
    },
  });

  props.modelValue = true;
  await flush();

  // online 下仅有 1 个 1000ms 本地倒计时定时器，0 个网络轮询定时器
  assert.equal(detailCalls, 1);
  assert.equal(realtime.listenerCount('payment.updated'), 1);
  assert.deepEqual(
    [...timers.intervals.values()].map(item => item.ms),
    [1000]
  );

  // 跨订单 / 跨类型帧忽略
  realtime.emit('payment.updated', {
    tenant_id: '000000',
    biz_type: 'RECHARGE',
    biz_id: '9999',
    state: 'PAID',
    credit_state: 'CREDITED',
  });
  realtime.emit('payment.updated', {
    tenant_id: '000000',
    biz_type: 'DIRECT_PURCHASE',
    biz_id: '2001',
    state: 'COMPLETED',
  });
  await flush();
  assert.equal(detailCalls, 1);

  // 若服务端仍返回 UNPAID，前端绝不凭 SSE 帧伪造 CREDITED 终态
  realtime.emit('payment.updated', {
    tenant_id: '000000',
    biz_type: 'RECHARGE',
    biz_id: '2001',
    state: 'PAID',
    credit_state: 'CREDITED',
  });
  await flush();
  assert.equal(detailCalls, 2);
  assert.equal(state.started.value.order.credit_state, 'UNPAID');
  assert.equal(emitted.filter(e => e.event === 'credited').length, 0);

  // 降级为 retrying 时启动 8s 兜底轮询，恢复 online 立即停表并补刷 1 次权威详情
  realtime.store.status = 'retrying';
  await flush();
  assert.deepEqual(
    [...timers.intervals.values()].map(item => item.ms).sort((a, b) => a - b),
    [1000, 8000]
  );
  timers.tickIntervals(8000);
  await flush();
  assert.equal(detailCalls, 3);

  realtime.store.status = 'online';
  await flush();
  assert.deepEqual(
    [...timers.intervals.values()].map(item => item.ms),
    [1000]
  );
  assert.equal(detailCalls, 4);

  // 服务端权威状态转为 CREDITED 后才 emit credited 并停止倒计时
  serverOrder = { ...serverOrder, payment_state: 'PAID', credit_state: 'CREDITED' };
  realtime.emit('payment.updated', {
    tenant_id: '000000',
    biz_type: 'RECHARGE',
    biz_id: '2001',
    state: 'PAID',
    credit_state: 'CREDITED',
  });
  await flush();
  assert.equal(detailCalls, 5);
  assert.equal(state.started.value.order.credit_state, 'CREDITED');
  assert.equal(emitted.filter(e => e.event === 'credited').length, 1);
  assert.equal(timers.intervals.size, 0);

  // 关闭弹窗注销监听器
  props.modelValue = false;
  await flush();
  assert.equal(realtime.listenerCount('payment.updated'), 0);
  unmount();
});

test('shop.vue：SSE 在线 0 定时轮询、命中 DIRECT_PURCHASE 即刷新、离线降级 8s、关闭注销监听', async () => {
  const realtime = createFakeRealtime('online');
  const timers = createFakeTimers();
  const doc = createFakeDoc();
  const future = new Date(Date.now() + 600_000).toISOString();
  let detailCalls = 0;
  let serverIntentState = 'UNPAID';

  const { state, unmount } = mountCashierSfc('shop.vue', {
    realtime,
    timers,
    doc,
    paymentApi: {
      getDirectPayOptions: async () => null,
      getMyDirectPurchase: async id => {
        detailCalls += 1;
        return {
          intent: {
            id,
            intent_state: serverIntentState,
            product_name: '测试商品',
            sku_name: '标准版',
            quantity: 1,
            cash_method: 'WECHAT',
            cash_amount_fen: '1000',
            total_points: '1000',
            expires_at: future,
          },
          instruction: { kind: 'QR', value: 'weixin://wxpay/bizpayurl?pr=shoptest' },
        };
      },
      checkoutDirectPurchase: async () => ({}),
      cancelMyDirectPurchase: async () => ({}),
    },
  });

  state.visible.value = true;
  state.directCheckout.value = {
    intent: {
      id: '3001',
      intent_state: 'UNPAID',
      cash_method: 'WECHAT',
      cash_amount_fen: '1000',
      expires_at: future,
    },
  };
  await flush();

  // online 下 0 个轮询 interval
  assert.equal(timers.intervals.size, 0);
  assert.equal(realtime.listenerCount('payment.updated'), 1);

  // 跨类型 / 跨单号帧忽略
  realtime.emit('payment.updated', {
    tenant_id: '000000',
    biz_type: 'RECHARGE',
    biz_id: '3001',
    state: 'PAID',
  });
  realtime.emit('payment.updated', {
    tenant_id: '000000',
    biz_type: 'DIRECT_PURCHASE',
    biz_id: '3999',
    state: 'COMPLETED',
  });
  await flush();
  assert.equal(detailCalls, 0);

  // 降级为 unavailable 启动 8s 兜底，恢复 online 停表
  realtime.store.status = 'unavailable';
  await flush();
  assert.equal(timers.intervals.size, 1);
  assert.equal([...timers.intervals.values()][0].ms, 8000);
  timers.tickIntervals(8000);
  await flush();
  assert.equal(detailCalls, 1);

  realtime.store.status = 'online';
  await flush();
  assert.equal(timers.intervals.size, 0);
  assert.equal(detailCalls, 2);

  // 匹配帧只触发权威刷新，不直接篡改状态
  realtime.emit('payment.updated', {
    tenant_id: '000000',
    biz_type: 'DIRECT_PURCHASE',
    biz_id: '3001',
    state: 'COMPLETED',
  });
  await flush();
  assert.equal(detailCalls, 3);
  assert.equal(state.directCheckout.value.intent.intent_state, 'UNPAID');

  // 权威返回 CLOSED 后自动停止且关闭弹窗清理监听
  serverIntentState = 'CLOSED';
  realtime.emit('payment.updated', {
    tenant_id: '000000',
    biz_type: 'DIRECT_PURCHASE',
    biz_id: '3001',
    state: 'CLOSED',
  });
  await flush();
  assert.equal(detailCalls, 4);
  assert.equal(state.directCheckout.value.intent.intent_state, 'CLOSED');

  state.visible.value = false;
  await flush();
  assert.equal(realtime.listenerCount('payment.updated'), 0);
  unmount();
});

test('direct-purchase-list.vue：SSE 在线 0 网络轮询仅留倒计时、命中刷新、离线 8s 兜底、关闭清理监听', async () => {
  const realtime = createFakeRealtime('online');
  const timers = createFakeTimers();
  const doc = createFakeDoc();
  const future = new Date(Date.now() + 600_000).toISOString();
  let detailCalls = 0;
  let serverIntentState = 'UNPAID';

  const { state, unmount } = mountCashierSfc('components/direct-purchase-list.vue', {
    realtime,
    timers,
    doc,
    props: { targetId: '' },
    paymentApi: {
      listMyDirectPurchases: async () => ({ records: [], total: '0' }),
      getMyDirectPurchase: async id => {
        detailCalls += 1;
        return {
          intent: {
            id,
            intent_state: serverIntentState,
            product_name: '测试直购',
            sku_name: '月卡',
            quantity: 1,
            cash_method: 'ALIPAY',
            cash_amount_fen: '1500',
            total_points: '1500',
            expires_at: future,
          },
          instruction: { kind: 'QR', value: 'https://qr.alipay.com/test' },
        };
      },
      cancelMyDirectPurchase: async () => ({}),
      applyMyRefund: async () => ({}),
      cancelMyRefund: async () => ({}),
    },
  });

  state.openCashierModal('4001');
  await flush();

  // online 下仅有 1 个 1000ms 本地倒计时，0 个网络轮询定时器
  assert.equal(detailCalls, 1);
  assert.equal(realtime.listenerCount('payment.updated'), 1);
  assert.deepEqual(
    [...timers.intervals.values()].map(item => item.ms),
    [1000]
  );

  // 跨单 / 跨类型帧安全忽略
  realtime.emit('payment.updated', {
    tenant_id: '000000',
    biz_type: 'DIRECT_PURCHASE',
    biz_id: '4999',
    state: 'COMPLETED',
  });
  realtime.emit('payment.updated', {
    tenant_id: '000000',
    biz_type: 'RECHARGE',
    biz_id: '4001',
    state: 'PAID',
  });
  await flush();
  assert.equal(detailCalls, 1);

  // 降级为 paused 时启用 8s 兜底，恢复 online 后立即停表
  realtime.store.status = 'paused';
  await flush();
  assert.deepEqual(
    [...timers.intervals.values()].map(item => item.ms).sort((a, b) => a - b),
    [1000, 8000]
  );
  timers.tickIntervals(8000);
  await flush();
  assert.equal(detailCalls, 2);

  realtime.store.status = 'online';
  await flush();
  assert.deepEqual(
    [...timers.intervals.values()].map(item => item.ms),
    [1000]
  );
  assert.equal(detailCalls, 3);

  // 匹配帧只触发权威刷新；服务端返回 UNPAID 时绝不篡改为 COMPLETED
  realtime.emit('payment.updated', {
    tenant_id: '000000',
    biz_type: 'DIRECT_PURCHASE',
    biz_id: '4001',
    state: 'COMPLETED',
  });
  await flush();
  assert.equal(detailCalls, 4);
  assert.equal(state.cashierCheckout.value.intent.intent_state, 'UNPAID');

  // 服务端确认 PAID_PENDING_FULFILL 后更新状态
  serverIntentState = 'PAID_PENDING_FULFILL';
  realtime.emit('payment.updated', {
    tenant_id: '000000',
    biz_type: 'DIRECT_PURCHASE',
    biz_id: '4001',
    state: 'PAID_PENDING_FULFILL',
  });
  await flush();
  assert.equal(detailCalls, 5);
  assert.equal(state.cashierCheckout.value.intent.intent_state, 'PAID_PENDING_FULFILL');

  // 关闭收银台弹窗立即清理监听与所有定时器
  state.handleCashierClosed();
  await flush();
  assert.equal(realtime.listenerCount('payment.updated'), 0);
  assert.equal(timers.intervals.size, 0);
  unmount();
});
