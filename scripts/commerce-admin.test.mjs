import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { compileScript, parse } from '@vue/compiler-sfc';
import ts from 'typescript';
import * as vue from 'vue';

const read = path => readFileSync(path, 'utf8');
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
const langModule = { t };
let moneyModule;
const evaluate = (source, modules = {}, globals = {}) => {
  const code = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const exports = {};
  const mergedModules = {
    '@/lang': langModule,
    ...(moneyModule ? { './money': moneyModule, '../money': moneyModule } : {}),
    ...modules,
  };
  runInNewContext(code, {
    exports,
    require: name => {
      if (Object.hasOwn(mergedModules, name)) return mergedModules[name];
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
moneyModule = evaluate(read('src/views/commerce/money.ts'), {
  '@/utils/money': evaluate(read('src/utils/money.ts')),
});
const helpers = evaluate(read('src/views/commerce/adminInput.ts'));
const categoryTree = evaluate(read('src/views/commerce/categoryTree.ts'));
const entitlement = evaluate(read('src/views/commerce/entitlementPresentation.ts'), {
  '@/utils/formatBytes': evaluate(read('src/utils/formatBytes.ts')),
});
const selfServicePresentation = evaluate(read('src/views/commerce/selfServicePresentation.ts'), {
  dayjs: () => ({ isValid: () => true, format: () => '2026-11-25 00:00:00' }),
});
const rechargePresentation = evaluate(read('src/views/commerce/rechargePresentation.ts'));
const promoPresentation = evaluate(read('src/views/commerce/promoPresentation.ts'), {
  './rechargePresentation': rechargePresentation,
});
const cardUsagePresentation = evaluate(read('src/views/commerce/cardUsagePresentation.ts'));
const cardImportCleaner = evaluate(read('src/views/commerce/cardImportCleaner.ts'));
const settingsNavigation = evaluate(read('src/views/commerce/settingsNavigation.ts'));
const catalogPresentation = evaluate(read('src/views/commerce/catalogPresentation.ts'), {
  './adminInput': helpers,
  './selfServicePresentation': selfServicePresentation,
});
const hooks = {
  ...vue,
  onMounted() {},
  onUnmounted() {},
  onBeforeUnmount() {},
  onActivated() {},
  onDeactivated() {},
};
const pagedList = evaluate(read('src/composables/usePagedList.ts'), { vue });
const remoteDetail = evaluate(read('src/composables/useRemoteDetail.ts'), { vue });
const remoteOptions = evaluate(read('src/composables/useRemoteOptions.ts'), { vue });
const formDirty = evaluate(read('src/composables/useFormDirty.ts'), { vue });
const tableSelection = evaluate(read('src/composables/useTableSelection.ts'), { vue });
const clipboardUtilStub = { copyText: async () => true, copyWithToast: async () => true };
const createFeedbackStub = (elementPlusStub = {}) => {
  const elMsg = elementPlusStub?.ElMessage;
  const elBox = elementPlusStub?.ElMessageBox;
  const elNotify = elementPlusStub?.ElNotification;
  const emitMsg = (type, message) => {
    const fn = elMsg?.[type];
    if (typeof fn === 'function') return fn(message);
    if (typeof elMsg === 'function') return elMsg({ message, type });
    return undefined;
  };
  return {
    showErrorMessage: message => emitMsg('error', message),
    showWarningMessage: message => emitMsg('warning', message),
    showSuccessMessage: message => emitMsg('success', message),
    showInfoMessage: message => emitMsg('info', message),
    confirmAction: async options => {
      if (typeof elBox?.confirm !== 'function') return false;
      try {
        await elBox.confirm(options.message, options.title, {
          type: options.type ?? 'warning',
          confirmButtonText: options.confirmText,
          cancelButtonText: options.cancelText,
        });
        return true;
      } catch {
        return false;
      }
    },
    notifyConflictReload: () => {},
    notifyAction: options => {
      if (typeof elNotify === 'function') return elNotify(options);
      emitMsg(options?.type ?? 'info', options?.message ?? '');
      return { close() {} };
    },
  };
};
const emptyPage = async () => ({ records: [], total: 0 });
const accepted = { valid: true, count: 1, error_count: 0, errors: [], preview_digest: 'digest' };
const csv = text => new TextEncoder().encode(text).buffer;
const select = (state, text) =>
  state.selectFile({ raw: { size: csv(text).byteLength, arrayBuffer: async () => csv(text) } });
class BladeBusinessError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

test('商城后台和买家按钮使用相同的角色和通配权限规则', () => {
  const user = vue.reactive({ permission: {}, isAdmin: false });
  const { useCommerceAction } = evaluate(read('src/views/commerce/adminSupport.ts'), {
    vue,
    '@/utils/feedback': createFeedbackStub(),
    '@/axios': { BladeBusinessError },
    '@/store/user': { useUserStore: () => user },
    '@/utils/permission': evaluate(read('src/utils/permission.ts')),
    '@/utils/session': {},
  });
  const canEdit = useCommerceAction('catalog:edit');
  const canRedeem = useCommerceAction('shop:redeem');
  assert.equal(canEdit.value, false);
  assert.equal(canRedeem.value, false);
  user.permission = { 'commerce:shop:redeem': true };
  assert.equal(canEdit.value, false);
  assert.equal(canRedeem.value, true);
  user.permission = { '*:*:*': true };
  assert.equal(canEdit.value, true);
  assert.equal(canRedeem.value, true);
  user.permission = {};
  user.isAdmin = true;
  assert.equal(canEdit.value, true);
  assert.equal(canRedeem.value, true);
});

const view = (name, modules, globals, props = {}) => {
  const relPath = existsSync(`src/views/commerce/${name}.vue`)
    ? `${name}.vue`
    : `components/${name}.vue`;
  const filename = `src/views/commerce/${relPath}`;
  const { content } = compileScript(parse(read(filename), { filename }).descriptor, { id: name });
  const granted = new Map();
  const action = name => {
    if (!granted.has(name)) granted.set(name, vue.ref(true));
    return granted.get(name);
  };
  let session = { generation: 'session-a' };
  let listener;
  const adminSupportStub = {
    useCommerceAction: action,
    useConfirmedAction: () => ({ busy: vue.ref(false) }),
    versionConflict: error => error?.code === 48205,
  };
  const dependencies = {
    vue: hooks,
    'vue-i18n': { useI18n: () => ({ t }) },
    'vue-router': {
      useRouter: () => ({ push() {}, replace() {} }),
      useRoute: () => ({ query: {} }),
      onBeforeRouteLeave() {},
    },
    '@element-plus/icons-vue': {
      Box: {},
      Refresh: {},
      Search: {},
      CopyDocument: {},
      Filter: {},
      CircleCheck: {},
      Document: {},
      Lock: {},
      Upload: {},
      Plus: {},
      View: {},
      Connection: {},
      Ticket: {},
      Download: {},
      Share: {},
      Check: {},
    },
    'element-plus': {
      ElMessage: { info() {}, warning() {}, success() {}, error() {} },
      ElMessageBox: { confirm: async () => {} },
    },
    dayjs: Object.assign(() => ({ isValid: () => true, format: () => '12:00:00' }), {
      default: () => ({ isValid: () => true, format: () => '12:00:00' }),
    }),
    '@/axios': { BladeBusinessError },
    '@/composables/usePagedList': pagedList,
    '@/composables/useRemoteDetail': remoteDetail,
    '@/composables/useRemoteOptions': remoteOptions,
    '@/composables/useFormDirty': formDirty,
    '@/composables/useTableSelection': tableSelection,
    '@/utils/clipboard': clipboardUtilStub,
    '@/store/user': { useUserStore: () => ({ permission: {} }) },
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
    '../composables/usePaymentRealtimeSync': {
      PAYMENT_FALLBACK_POLL_INTERVAL_MS: 8000,
      usePaymentRealtimeSync: () => ({
        isOnline: vue.ref(false),
        isFallbackPolling: vue.ref(false),
        stop() {},
        reconcileFallbackTimer() {},
      }),
    },
    '@/utils/permission': { hasActionPermission: () => false },
    '@/utils/session': {
      getAuthSession: () => session,
      isSessionCurrent: generation => generation === session?.generation,
      subscribeAuthSession: callback => {
        listener = callback;
        return () => {};
      },
    },
    '@/api/system/user': {},
    '@/api/commerce/catalog': {
      getProducts: emptyPage,
      getProduct: async () => ({ product: {}, skus: [] }),
    },
    '@/api/commerce/payment': {
      getDirectPayOptions: async () => ({
        enabled: false,
        methods: [],
        min_amount_fen: '1',
        max_amount_fen: '100000000',
        points_per_yuan: '100',
      }),
      checkoutDirectPurchase: async () => ({}),
      getMyDirectPurchase: async () => ({}),
      cancelMyDirectPurchase: async () => ({}),
      getMyRecharges: emptyPage,
      cancelMyRecharge: async () => ({}),
      applyMyRefund: async () => ({}),
      cancelMyRefund: async () => ({}),
    },
    '@/api/commerce/selfService': {
      getBuyerShopPolicy: async () => ({
        default_exchange_notice: '',
        lock_version: '0',
        effective_exchange_notice: '',
        stock_display_mode: 'exact',
        low_stock_threshold: 5,
      }),
    },
    '@/api/commerce/settings': {
      getShopPolicy: async () => ({
        default_exchange_notice: '',
        lock_version: '0',
        stock_display_mode: 'exact',
        low_stock_threshold: 5,
      }),
      saveShopPolicy: async data => ({
        default_exchange_notice: data?.default_exchange_notice ?? '',
        lock_version: '1',
        stock_display_mode: 'exact',
        low_stock_threshold: 5,
      }),
      saveShopStockDisplayPolicy: async data => ({
        default_exchange_notice: '',
        lock_version: '1',
        stock_display_mode: data?.stock_display_mode ?? 'exact',
        low_stock_threshold: data?.low_stock_threshold ?? 5,
      }),
    },
    './adminInput': helpers,
    '../adminInput': helpers,
    './categoryTree': categoryTree,
    '../categoryTree': categoryTree,
    './entitlementPresentation': entitlement,
    '../entitlementPresentation': entitlement,
    './catalogPresentation': catalogPresentation,
    '../catalogPresentation': catalogPresentation,
    './selfServicePresentation': selfServicePresentation,
    '../selfServicePresentation': selfServicePresentation,
    './rechargePresentation': rechargePresentation,
    '../rechargePresentation': rechargePresentation,
    './promoPresentation': promoPresentation,
    '../promoPresentation': promoPresentation,
    './cardUsagePresentation': cardUsagePresentation,
    '../cardUsagePresentation': cardUsagePresentation,
    './cardImportCleaner': cardImportCleaner,
    '../cardImportCleaner': cardImportCleaner,
    './settingsNavigation': settingsNavigation,
    '../settingsNavigation': settingsNavigation,
    './adminSupport': adminSupportStub,
    '../adminSupport': adminSupportStub,
    ...modules,
    ...(!modules['@/utils/feedback']
      ? { '@/utils/feedback': createFeedbackStub(modules['element-plus']) }
      : {}),
  };
  const { default: component } = evaluate(content, dependencies, globals);
  const state = component.setup(props, { emit() {}, expose() {} });
  if (state.form) state.form.value = { validate: async () => true, clearValidate() {} };
  return {
    state,
    action,
    signOut: () => {
      session = null;
      listener?.(session);
    },
  };
};

const shopSku = {
  id: '7',
  name: '测试套餐',
  points_price: '20',
  sale_revision: '1',
  redeemable: true,
  entitlement_version: { max_quantity: 1 },
};
const shopView = ({
  available = '20',
  redeem,
  preview,
  skus = [shopSku],
  sessionStorage = new Map(),
} = {}) => {
  const messages = [];
  const recordMessage = message => messages.push(message);
  const { state } = view(
    'shop',
    {
      'element-plus': {
        ElMessage: { warning: recordMessage, error: recordMessage, info: recordMessage, success: recordMessage },
        ElMessageBox: { confirm: async () => {} },
      },
      '@/store/user': { useUserStore: () => ({ tenantId: '000000', userInfo: { userId: '5' } }) },
      '@/api/commerce/selfService': {
        getShopProducts: emptyPage,
        getShopCategories: emptyPage,
        getShopProduct: async id => ({
          product: { id, delivery_type: 'SERVICE' },
          skus,
        }),
        getBuyerShopPolicy: async () => ({ default_exchange_notice: '', lock_version: '0' }),
        getVpnPurchasePreview: preview,
        getMyAsset: async () => ({ available, status: 1 }),
        redeem,
      },
    },
    {
      sessionStorage: {
        getItem: key => sessionStorage.get(key),
        setItem: (key, value) => sessionStorage.set(key, value),
        removeItem: key => sessionStorage.delete(key),
      },
    }
  );
  return { state, messages, sessionStorage };
};

test('VPN 预览切换规格丢弃迟到响应，冲突无提交', async () => {
  let finish;
  const earlier = new Promise(resolve => {
    finish = resolve;
  });
  let requests = 0;
  const { state } = shopView({
    skus: [
      { ...shopSku, vpn_purchase_preview: true },
      { ...shopSku, id: '8', vpn_purchase_preview: true },
    ],
    preview: id =>
      id === '7'
        ? earlier
        : Promise.resolve({ reason: 'plan_conflict', committed_until: 1800000000 }),
    redeem: async () => requests++,
  });
  await state.open('3');
  const slow = state.selectSku('7');
  await state.selectSku('8');
  finish({ action: 'renew', points_price: '20', sale_revision: '1', confirmation: 'a'.repeat(64) });
  await slow;
  assert.equal(state.selected.value.id, '8');
  assert.equal(state.vpnQuote.value.reason, 'plan_conflict');
  await state.confirm();
  assert.equal(requests, 0);
});

test('VPN 报价变化重新确认，回查复用新报价和原请求标识', async () => {
  const sent = [];
  const { state } = shopView({
    available: '80',
    skus: [{ ...shopSku, vpn_purchase_preview: true }],
    preview: async () => {
      const revised = sent.length > 0;
      return {
        action: 'renew',
        points_price: revised ? '25' : '20',
        sale_revision: revised ? '2' : '1',
        confirmation: (revised ? 'b' : 'a').repeat(64),
        expires_at: 1800000000 + (revised ? 86400 : 0),
      };
    },
    redeem: async request => {
      sent.push(request);
      if (sent.length === 1) throw new BladeBusinessError(48206, '购买条件已变化');
      throw new Error('timeout');
    },
  });
  await state.openServiceQuote('3', '7');
  await state.confirm();
  assert.equal(state.quoteTotal.value, '25');
  assert.match(state.changedQuote.value, /重新确认/);
  assert.equal(sent.length, 1);
  await state.confirm();
  assert.equal(sent[1].sale_revision, '2');
  assert.equal(sent[1].confirmation, 'b'.repeat(64));
  assert.notEqual(sent[1].request_id, sent[0].request_id);
  await state.retryPending();
  assert.deepEqual(sent[2], sent[1]);
});

test('余额为 0、套餐需 20 积分时明确显示差额，并且不发送请求', async () => {
  let requests = 0;
  const { state, sessionStorage, messages } = shopView({
    available: '0',
    redeem: async () => {
      requests++;
    },
  });
  await state.openServiceQuote('3', '7');
  await state.confirm();
  assert.equal(requests, 0);
  assert.match(state.pointsFeedback.value, /余额不足.*¥0\.20/);
  assert.equal(sessionStorage.size, 0);
  assert.deepEqual(messages, []);
});

test('提交中不提示回查，明确的业务失败保留规格并以内联文案提示', async () => {
  let reject;
  const response = new Promise((_, rejectResponse) => {
    reject = rejectResponse;
  });
  const { state, sessionStorage, messages } = shopView({ redeem: () => response });
  await state.openServiceQuote('3', '7');
  const submit = state.confirm();
  assert.equal(sessionStorage.size, 1);
  assert.equal(state.needsRecovery.value, false);
  reject(new BladeBusinessError(48209, '积分账户已冻结'));
  await submit;
  assert.equal(sessionStorage.size, 0);
  assert.equal(state.selected.value.id, '7');
  assert.match(state.redeemError.value, /余额账户已冻结/);
  assert.deepEqual(messages, []);
});

test('超时后保留原兑换凭据，刷新和再次回查都复用完整请求', async () => {
  const sent = [];
  const first = shopView({
    redeem: async payload => {
      sent.push(JSON.stringify(payload));
      throw new Error('timeout');
    },
  });
  await first.state.openServiceQuote('3', '7');
  await first.state.confirm();
  assert.equal(first.state.needsRecovery.value, true);
  assert.deepEqual(first.messages, []);
  let resolve;
  const response = new Promise(resolveResponse => {
    resolve = resolveResponse;
  });
  const restored = shopView({
    sessionStorage: first.sessionStorage,
    redeem: payload => {
      sent.push(JSON.stringify(payload));
      return response;
    },
  });
  assert.equal(restored.state.needsRecovery.value, true);
  const retry = restored.state.retryPending();
  assert.equal(restored.state.needsRecovery.value, true);
  assert.equal(sent.length, 2);
  assert.equal(sent[0], sent[1]);
  resolve({
    order: { order_no: 'P1', settlement_status: 'REFUNDED' },
    item: { delivery_type: 'SERVICE' },
  });
  await retry;
  assert.equal(restored.state.completedOrder.value, 'P1');
  assert.equal(restored.state.completedRefundMeta.value.label, '余额已退还');
  assert.equal(restored.state.needsRecovery.value, false);
  assert.equal(restored.sessionStorage.size, 0);
});

test('订单区分退款待入账和已到账', () => {
  assert.equal(selfServicePresentation.settlementRefundMeta('SETTLED'), undefined);
  assert.equal(selfServicePresentation.settlementRefundMeta('REFUND_PENDING').label, '余额待退还');
  assert.equal(selfServicePresentation.settlementRefundMeta('REFUND_PENDING').tagType, 'warning');
  assert.equal(selfServicePresentation.settlementRefundMeta('REFUNDED').label, '余额已退还');
  assert.match(selfServicePresentation.settlementRefundMeta('REFUNDED').hint, /退回原余额账户/);
});

test('VPN 权益使用统一流量单位，历史快照与其他交付方原值保持不变', () => {
  const items = [
    { label: '期限', value: '30 天' },
    { label: '流量', value: '107374182400 字节' },
  ];
  const version = { max_quantity: 1, display_items: items };
  assert.equal(entitlement.entitlementItems(version, 'vpn')[1].value, '100 GiB');
  assert.equal(entitlement.entitlementItems(version)[1].value, '100 GiB');
  assert.equal(items[1].value, '107374182400 字节');
  assert.equal(entitlement.entitlementItems(version, 'other'), items);
  assert.equal(entitlement.entitlementItems({ ...version, max_quantity: 2 }), items);
  const maxItems = [items[0], { label: '流量', value: '9223372036854775807 字节' }];
  assert.equal(
    entitlement.entitlementItems({ ...version, display_items: maxItems })[1].value,
    '7.99 EiB'
  );
  const overflow = [items[0], { label: '流量', value: '9223372036854775808 字节' }];
  assert.equal(
    entitlement.entitlementItems({ ...version, display_items: overflow })[1],
    overflow[1]
  );
});

test('CSV 支持 BOM 和引号并保留行序，错误不回显原文；积分支持完整 int64', () => {
  assert.deepEqual(
    Array.from(helpers.parseCardCsv(csv('\uFEFF"卡密"\r\n"A,B"\r\n\r\n"C""D"\r\n'))),
    ['A,B', '', 'C"D']
  );
  assert.throws(
    () => helpers.parseCardCsv(csv('卡密\n隐私值,额外列')),
    error => {
      assert.match(error.message, /第 2 行/);
      return !error.message.includes('隐私值');
    }
  );
  assert.throws(() => helpers.parseCardCsv(new Uint8Array([0xff]).buffer));
  assert.equal(helpers.positiveInt64('9223372036854775807'), true);
  for (const invalid of ['9223372036854775808', '0', '01', '1.2', '1e3', '-1']) {
    assert.equal(helpers.positiveInt64(invalid), false);
  }
});

test('卡密失败、未授权及换文件不提交；超时重试复用原请求，成功或退出后清理', async () => {
  const sent = [];
  let preview = { ...accepted, valid: false, error_count: 1, errors: [{ row: 1, code: 'EXISTS' }] };
  const { state, action, signOut } = view('card-import-dialog', {
    '@/api/commerce/inventory': {
      previewCards: async () => preview,
      importCards: async (...args) => {
        sent.push(args);
        if (sent.length === 1) throw new Error('timeout');
        return { id: '4', card_count: 1 };
      },
    },
  });
  state.openGlobal();
  state.draft.value.sku_id = '1';
  select(state, '卡密\n合成卡密');
  await state.runPreview();
  await state.confirmImport();
  assert.equal(state.preview.value.valid, false);
  preview = accepted;
  await state.runPreview();
  action('inventory:import').value = false;
  await state.confirmImport();
  action('inventory:import').value = true;
  select(state, '卡密\n变更后的合成卡密');
  await state.confirmImport();
  assert.equal(sent.length, 0);
  await state.runPreview();
  await Promise.all([state.confirmImport(), state.confirmImport()]);
  assert.equal(sent.length, 1);
  assert.equal(state.uncertain.value, true);
  assert.ok(state.file.value);
  await state.confirmImport();
  assert.equal(sent.length, 2);
  assert.deepEqual(sent[0], sent[1]);
  assert.equal(state.file.value, undefined);
  assert.equal(state.prepared, undefined);
  assert.equal(state.preview.value, undefined);
  state.openGlobal();
  state.draft.value.sku_id = '1';
  select(state, '卡密\n合成卡密');
  await state.runPreview();
  signOut();
  await state.confirmImport();
  assert.equal(sent.length, 2);
  assert.equal(state.file.value, undefined);
});

test('取消确认不记账，非手工流水不可冲正；超时重试的金额和幂等号不可变', async () => {
  const adjustments = [];
  let cancel = true;
  const { state } = view('asset', {
    'element-plus': {
      ElMessage: { warning() {}, error() {} },
      ElMessageBox: {
        confirm: async () => {
          if (cancel) throw new Error('cancel');
        },
      },
    },
    '@/api/commerce/asset': {
      getAccounts: emptyPage,
      adjustPoints: async (...args) => {
        adjustments.push(args);
        if (adjustments.length === 1) throw new Error('timeout');
        return { id: '8', before_value: '0', after_value: args[1] };
      },
    },
  });
  const account = { id: '3', owner_id: '9223372036854775807', available: '0', status: 1 };
  state.openLedger(account);
  state.openReverse({ id: '5', source_type: 'REDEMPTION' });
  assert.equal(state.visible.value, false);
  state.openAdjust(account);
  state.draft.value.amount = '92233720368547758.06';
  state.draft.value.reason = '合成测试';
  await state.submit();
  assert.equal(adjustments.length, 0);
  cancel = false;
  await Promise.all([state.submit(), state.submit()]);
  assert.equal(adjustments.length, 1);
  assert.ok(state.pending.value);
  state.draft.value.amount = '0.01';
  await state.submit();
  assert.deepEqual(adjustments[1], adjustments[0]);
  assert.deepEqual(adjustments[0].slice(0, 3), [
    account.owner_id,
    '9223372036854775806',
    '合成测试',
  ]);
  assert.equal(state.pending.value, undefined);
  assert.equal(state.lastEntry.value.id, '8');
});

test('工作台编辑 CAS 版本冲突保留全部用户输入，必须显式载入新版，且提交统一 skus[] 不混传顶层旧字段', async () => {
  const product = {
    id: '3',
    lock_version: '5',
    category_id: '10',
    code: 'PROD-3',
    name: '合成商品',
    delivery_type: 'CARD',
    status: 1,
    sort: 0,
    highlights: [],
    notice_mode: 'default',
    exchange_notice: '',
    redeem_url: '',
    usage_guide: '',
  };
  let sku = {
    id: '4',
    product_id: product.id,
    code: 'sku',
    name: '合成规格',
    points_price: '10',
    status: 1,
    sort: 0,
    lock_version: '1',
    sale_revision: '1',
    available_stock: '9',
    product_asset_id: '',
  };
  const writes = [];
  const { exposed } = mountSfc(
    'src/views/commerce/components/product-editor-drawer.vue',
    {
      '@/api/commerce/catalog': {
        getProduct: async () => ({ product, skus: [sku] }),
        saveProductOneStop: async payload => {
          writes.push(JSON.parse(JSON.stringify(payload)));
          if (writes.length === 1) throw Object.assign(new BladeBusinessError(), { code: 48205 });
          return { id: product.id, lock_version: '6' };
        },
        uploadProductCover: async () => ({ attach_id: '', cover_url: '' }),
      },
    },
    {
      props: {
        modelValue: true,
        productId: product.id,
        categories: [
          { id: '10', parent_id: '0', name: '分类', sort: 0, status: 1, lock_version: '1' },
        ],
        canEdit: true,
        canPublish: true,
        canDelete: true,
        canBind: true,
        canImport: true,
      },
    }
  );
  await exposed.loadEditorData();
  exposed.draft.value.skus[0].points_price = '20';
  await exposed.submitOneStop(false);
  assert.equal(exposed.conflict.value, true);
  assert.equal(exposed.draft.value.skus[0].points_price, '20');
  await exposed.submitOneStop(false);
  assert.equal(writes.length, 1);

  sku = { ...sku, lock_version: '2', sale_revision: '2', points_price: '15' };
  product.lock_version = '6';
  await exposed.loadEditorData();
  assert.equal(exposed.conflict.value, false);
  assert.equal(exposed.draft.value.skus[0].points_price, '15');
  exposed.draft.value.skus[0].points_price = '25';
  await exposed.submitOneStop(false);
  assert.equal(writes.length, 2);
  assert.equal(writes[1].lock_version, '6');
  assert.equal(writes[1].skus.length, 1);
  assert.equal(writes[1].skus[0].id, '4');
  assert.equal(writes[1].skus[0].lock_version, '2');
  assert.equal(writes[1].skus[0].points_price, '25');
  for (const forbidden of [
    'points_price',
    'provider_code',
    'entitlement_version_id',
    'attach_id',
    'initial_cards',
    'sku_name',
  ]) {
    assert.equal(Object.hasOwn(writes[1], forbidden), false);
  }
  assert.equal(Object.hasOwn(writes[1].skus[0], 'sale_revision'), false);
  assert.equal(Object.hasOwn(writes[1].skus[0], 'available_stock'), false);
});

test('只读核对下一页绑定原始范围，翻页失败时保留已核对结果', async () => {
  const requests = [];
  const { state } = view('reconciliation', {
    '@/api/commerce/reconciliation': {
      reconcile: async (query, cursor) => {
        requests.push({ query, cursor });
        if (requests.length === 2) throw new Error('timeout');
        return { records: [], scanned_roots: 1, next_cursor: cursor ? '' : 'next' };
      },
    },
  });
  state.filters.value.dates = [new Date('2020-01-01T00:00:00Z'), new Date('2020-01-02T00:00:00Z')];
  await state.start();
  state.filters.value.account_id = '25';
  await state.nextPage();
  assert.equal(requests.length, 1);
  state.filters.value.account_id = '';
  await state.nextPage();
  assert.equal(state.page.value, 1);
  assert.equal(state.result.value.next_cursor, 'next');
  await state.nextPage();
  assert.equal(state.page.value, 2);
  assert.equal(requests[2].cursor, 'next');
  assert.equal(requests[2].query, requests[1].query);
});

test('履约选品区分查询失败、当前租户无交付方和无可开通版本', async () => {
  const product = {
    id: '3',
    lock_version: '1',
    category_id: '10',
    code: 'SVC-3',
    name: '合成商品',
    delivery_type: 'SERVICE',
    status: 1,
    sort: 0,
  };
  const version = { version_id: 'v2', title: '可开通套餐' };
  let providerResponse = new Error('provider query failed');
  let versionResponse = new Error('version query failed');
  const respond = value => {
    if (value instanceof Error) throw value;
    return value;
  };
  const { exposed } = mountSfc(
    'src/views/commerce/components/product-editor-drawer.vue',
    {
      '@/api/commerce/catalog': {
        getProduct: async () => ({
          product,
          skus: [
            {
              id: '4',
              product_id: product.id,
              code: 'sku-svc',
              name: '历史规格',
              points_price: '20',
              status: 1,
              sort: 0,
              lock_version: '1',
              provider_code: 'vpn',
              entitlement_version: { version_id: 'v1', title: '历史绑定套餐' },
            },
          ],
        }),
        saveProductOneStop: async () => ({}),
        uploadProductCover: async () => ({ attach_id: '', cover_url: '' }),
      },
      '@/api/commerce/fulfillment': {
        getFulfillmentProviders: async () => respond(providerResponse),
        getFulfillmentVersions: async () => respond(versionResponse),
      },
    },
    {
      props: {
        modelValue: true,
        productId: product.id,
        categories: [],
        canEdit: true,
        canPublish: true,
      },
    }
  );
  await exposed.loadEditorData();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(exposed.providerFailed.value, true);
  assert.equal(exposed.providers.value, null);
  providerResponse = [];
  await exposed.loadProviders(undefined);
  assert.equal(exposed.providerFailed.value, false);
  assert.equal(exposed.providers.value.length, 0);
  providerResponse = [{ code: 'vpn', name: 'VPN', sales_enabled: false }];
  await exposed.loadProviders(undefined);
  await exposed.changeSkuProvider(0, 'vpn');
  const skuKey = exposed.draft.value.skus[0].local_key;
  assert.equal(exposed.skuVersionStates[skuKey].failed, true);
  assert.equal(exposed.skuVersionStates[skuKey].result, null);
  versionResponse = { records: [], total: 0 };
  await exposed.loadSkuVersionPage(0, 1, true);
  assert.equal(exposed.skuVersionStates[skuKey].failed, false);
  assert.equal(exposed.skuVersionStates[skuKey].result.total, 0);
  versionResponse = { records: [version], total: 1 };
  await exposed.loadEditorData();
  await new Promise(resolve => setTimeout(resolve, 0));
  const reloadedKey = exposed.draft.value.skus[0].local_key;
  assert.equal(exposed.draft.value.skus[0].entitlement_version_id, 'v1');
  assert.equal(exposed.draft.value.skus[0].selected_version.version_id, 'v1');
  assert.deepEqual(
    Array.from(exposed.skuVersionStates[reloadedKey].result.records, row => row.version_id),
    ['v2']
  );
  const skuListTemplate = read('src/views/commerce/components/product-sku-editor-list.vue');
  assert.match(skuListTemplate, /t\('commerce\.product\.noProvidersAvailable'\)/);
  assert.match(skuListTemplate, /t\('commerce\.product\.checkPanelBindingHint'\)/);
  assert.match(t('commerce.product.noProvidersAvailable'), /当前租户暂无可用的服务提供方/);
  assert.match(t('commerce.product.checkPanelBindingHint'), /请同时检查可开通面板绑定/);
});

test('空组件商城根仅保留授权子菜单，并有国际化标题', () => {
  const { normalizeBackendRoutes } = evaluate(read('src/router/menu.ts'), {
    '@/config/website': { default: { menu: { iconDefault: 'icon-default' } } },
    './viewRegistry': {
      resolveMenuComponent: path =>
        path === 'Layout' || existsSync(`src/${path}.vue`) ? path : undefined,
    },
  });
  const root = {
    id: '1',
    parent_id: '0',
    path: '/commerce',
    component: '',
    category: 1,
    code: 'commerce',
  };
  assert.equal(normalizeBackendRoutes([root]).length, 0);
  const leaves = [
    { code: 'catalog', icon: 'el-icon-Box' },
    { code: 'inventory', icon: 'el-icon-Key' },
    { code: 'points', icon: 'el-icon-Wallet' },
    { code: 'orders', icon: 'el-icon-List' },
    { code: 'reconciliation', icon: 'el-icon-DocumentChecked' },
    { code: 'settings', icon: 'el-icon-Setting' },
  ].map(({ code, icon }, index) => ({
    id: String(index + 2),
    parent_id: '1',
    path: `/commerce/${code}`,
    component: `views/commerce/${code}`,
    category: 1,
    sort: index,
    code,
    icon,
  }));
  const [group] = normalizeBackendRoutes([{ ...root, icon: 'el-icon-Shop' }, ...leaves]);
  assert.equal(group.component, 'Layout');
  assert.equal(group.source, 'Shop');
  assert.deepEqual(
    Array.from(group.children, child => child.path),
    leaves.map(leaf => leaf.path)
  );
  assert.equal(group.children[0].meta.i18n, 'commerceCatalog');
  assert.equal(group.children[5].meta.i18n, 'commerceSettings');
  assert.deepEqual(
    Array.from(group.children, child => child.source),
    ['Box', 'Key', 'Wallet', 'List', 'DocumentChecked', 'Setting']
  );

  const userLeaves = [
    {
      id: '20',
      parent_id: '1',
      path: '/commerce/shop',
      component: 'views/commerce/shop',
      category: 1,
      sort: 10,
      code: 'shop',
      icon: 'el-icon-ShoppingBag',
    },
    {
      id: '21',
      parent_id: '1',
      path: '/commerce/my-assets',
      component: 'views/commerce/my-assets',
      category: 1,
      sort: 11,
      code: 'my-assets',
      icon: 'el-icon-Coin',
    },
    {
      id: '22',
      parent_id: '1',
      path: '/commerce/my-orders',
      component: 'views/commerce/my-orders',
      category: 1,
      sort: 12,
      code: 'my-orders',
      icon: 'el-icon-Tickets',
    },
  ];
  const [userGroup] = normalizeBackendRoutes([root, ...userLeaves]);
  assert.deepEqual(
    Array.from(userGroup.children, child => child.meta.i18n),
    ['commerceShop', 'commerceMyAssets', 'commerceMyOrders']
  );
  assert.deepEqual(
    Array.from(userGroup.children, child => child.source),
    ['ShoppingBag', 'Coin', 'Tickets']
  );
});

test('商城展示工具支持大数积分与枚举中文标签，不丢精度', () => {
  assert.equal(selfServicePresentation.entrySourceMeta('REDEMPTION').label, '商品购买');
  for (const source of [
    'RECHARGE',
    'DIRECT_PAY',
    'REFUND_RELEASE',
    'REDEMPTION',
    'MANUAL',
    'REVERSAL',
  ]) {
    assert.equal(selfServicePresentation.entrySourceMeta(source).tagType, 'info');
  }
  assert.equal(selfServicePresentation.entrySourceMeta('REFUND_HOLD').tagType, 'warning');
  const orderTabsZero = selfServicePresentation.toOrderStatusTabs({
    all: 5,
    delivered: 5,
    processing: 0,
    dispatch_pending: 0,
    uncertain: 0,
    not_delivered: 0,
  });
  assert.equal(orderTabsZero.find(item => item.name === 'ALL')?.tone, 'neutral');
  assert.equal(orderTabsZero.find(item => item.name === 'DISPATCH_PENDING')?.tone, 'neutral');
  assert.equal(orderTabsZero.find(item => item.name === 'UNCERTAIN')?.highlight, false);
  assert.equal(orderTabsZero.find(item => item.name === 'NOT_DELIVERED')?.highlight, false);
  const orderTabsAlert = selfServicePresentation.toOrderStatusTabs({
    all: 7,
    delivered: 5,
    processing: 0,
    dispatch_pending: 0,
    uncertain: 1,
    not_delivered: 1,
  });
  assert.equal(orderTabsAlert.find(item => item.name === 'UNCERTAIN')?.highlight, true);
  assert.equal(orderTabsAlert.find(item => item.name === 'NOT_DELIVERED')?.highlight, true);
  assert.equal(selfServicePresentation.fulfillmentStatusMeta('PROCESSING').label, '开通中');
  assert.equal(selfServicePresentation.fulfillmentStatusMeta('NOT_DELIVERED').tagType, 'danger');
  assert.equal(selfServicePresentation.fulfillmentStatusMeta().label, '已完成');
  for (const status of ['FUTURE_STATE', 'toString']) {
    const meta = selfServicePresentation.fulfillmentStatusMeta(status);
    assert.equal(meta.label, '未知交付状态');
    assert.equal(meta.tagType, 'info');
  }
  assert.equal(selfServicePresentation.formatSignedPoints('9007199254740993'), '+9007199254740993');
  assert.equal(selfServicePresentation.formatSignedPoints('-20'), '-20');
  assert.equal(
    selfServicePresentation.formatPoints('9223372036854775806'),
    '9,223,372,036,854,775,806'
  );
  assert.equal(selfServicePresentation.formatPoints('-1000'), '-1,000');
  assert.equal(selfServicePresentation.formatPoints(''), '—');
  assert.equal(selfServicePresentation.formatSignedPointsGrouped('1000'), '+1,000');
  assert.equal(selfServicePresentation.formatSignedPointsGrouped('-20'), '-20');
  assert.equal(selfServicePresentation.formatSignedPointsGrouped('0'), '0');
  assert.equal(selfServicePresentation.shortenSnowflakeId('1123598821738675201'), '112359…5201');
  assert.equal(selfServicePresentation.shortenSnowflakeId('123456'), '123456');
  assert.equal(selfServicePresentation.pointsSign('-9007199254740993'), -1);
  assert.equal(
    selfServicePresentation.pointsShortfall('9007199254740995', '9007199254740993'),
    '2'
  );
  assert.equal(selfServicePresentation.remainingPoints('120', '20'), '100');
});

test('我的积分来源筛选和我的订单状态筛选严格透传参数', async () => {
  const entryQueries = [];
  const { state: assetsState } = view('my-assets', {
    '@/api/commerce/selfService': {
      getMyAsset: async () => ({ id: '1', available: '120', status: 1 }),
      getMyEntries: async (current, size, query) => {
        entryQueries.push({ current, size, ...query });
        return { records: [], total: 0 };
      },
    },
  });
  await assetsState.selectDirection('INCOME');
  assert.deepEqual(entryQueries.at(-1), {
    current: 1,
    size: 10,
    direction: 'INCOME',
    include_direct_pass_through: false,
  });

  const orderQueries = [];
  const { state: ordersState } = view(
    'orders-list',
    {
      '@/api/commerce/selfService': {
        getOrders: async (personal, current, size, query) => {
          orderQueries.push({ personal, current, size, ...query });
          return {
            records: [],
            total: 0,
            status_counts: {
              all: 3,
              delivered: 1,
              processing: 1,
              dispatch_pending: 0,
              uncertain: 0,
              not_delivered: 1,
            },
          };
        },
        getOrder: async () => null,
        getOrderBuyerOptions: async () => [],
        getMyDelivery: async () => ({ records: [] }),
        getMyDownload: async () => ({ url: '' }),
      },
    },
    undefined,
    { personal: true, status: '' }
  );
  await ordersState.selectStatus('PROCESSING');
  assert.equal(orderQueries.at(-1).fulfillment_status, 'PROCESSING');
  assert.equal(ordersState.statusCounts.value.not_delivered, 1);

  const adminQueries = [];
  const { state: adminOrdersState } = view(
    'orders-list',
    {
      '@/api/commerce/selfService': {
        getOrders: async (personal, current, size, query) => {
          adminQueries.push({ personal, current, size, ...query });
          return { records: [], total: 0 };
        },
        getOrder: async () => null,
        getOrderBuyerOptions: async () => [],
        getMyDelivery: async () => ({ records: [] }),
        getMyDownload: async () => ({ url: '' }),
      },
    },
    undefined,
    { personal: false, status: '' }
  );
  await adminOrdersState.filterByBuyer({
    id: '101',
    order_no: 'P101',
    buyer_id: '1123598821738675201',
    buyer_account: 'linxm',
    translations: { buyer_id: { items: [{ value: '1123598821738675201', label: '林晓明' }] } },
    total_points: '20',
    completed_time: '2026-11-25T21:40:01Z',
  });
  assert.equal(adminQueries.at(-1).buyer_id, '1123598821738675201');
  assert.equal(adminOrdersState.filters.value.buyer_id, '1123598821738675201');
});

test('订单详情支持管理端排障文案与排障摘要格式化', () => {
  assert.match(
    selfServicePresentation.fulfillmentStatusMeta('NOT_DELIVERED', false).hint,
    /故障码/
  );
  assert.match(selfServicePresentation.fulfillmentStatusMeta('NOT_DELIVERED', true).hint, /管理员/);
  const summary = selfServicePresentation.formatTroubleshootSummary(
    {
      order: {
        id: '101',
        order_no: 'P2125615500233932800',
        buyer_id: '1123598821738675201',
        buyer_account: 'linxm',
        translations: { buyer_id: { items: [{ value: '1123598821738675201', label: '林晓明' }] } },
        total_points: '20',
        completed_time: '2026-11-25T21:40:01Z',
        fulfillment_status: 'NOT_DELIVERED',
      },
      item: {
        product_name: '测试套餐',
        sku_name: 'vpn测试商品',
        quantity: 1,
        points_price: '20',
        delivery_type: 'SERVICE',
      },
      settlement_id: '2125615500271681536',
      asset_entry_id: '2125615500263292928',
      fulfillment: {
        id: '2125615500280070144',
        status: 'NOT_DELIVERED',
        entitlement_version: {
          version_id: 'v1',
          title: '测试套餐',
          display_items: [],
          max_quantity: 1,
        },
        failure_code: 'PANEL_QUOTA_EXCEEDED',
      },
    },
    '确认未交付'
  );
  assert.match(summary, /P2125615500233932800/);
  assert.match(summary, /林晓明/);
  assert.match(summary, /PANEL_QUOTA_EXCEEDED/);
  assert.match(summary, /2125615500271681536/);
  assert.match(summary, /2125615500263292928/);
});

test('多行卡密按换行拆分且不限制格式，末尾空行忽略、超限或全空不回显原文', () => {
  assert.deepEqual(
    Array.from(helpers.parseCardLines('IOS-QGEVYNKG7K9RXEJ\r\nA,B\n\n"C""D"\n中文卡密\n   \r\n')),
    ['IOS-QGEVYNKG7K9RXEJ', 'A,B', '', '"C""D"', '中文卡密']
  );
  for (const empty of ['', '   ', '\r\n\n  ']) {
    assert.throws(
      () => helpers.parseCardLines(empty),
      error => /1–5000/.test(error.message)
    );
  }
  const over = Array.from({ length: 5001 }, (_, i) => `SECRET-${i}`).join('\n');
  assert.throws(
    () => helpers.parseCardLines(over),
    error => /1–5000/.test(error.message) && !error.message.includes('SECRET-')
  );
});

test('卡密支持手动多行输入预览与入库，修改或退出后清理旧预览与原文', async () => {
  const previews = [];
  const sent = [];
  const { state, signOut } = view('card-import-dialog', {
    '@/api/commerce/inventory': {
      previewCards: async input => {
        previews.push(input);
        return { ...accepted, count: input.contents.length };
      },
      importCards: async (...args) => {
        sent.push(args);
        return { id: '9', card_count: args[0].contents.length };
      },
    },
  });
  state.openGlobal();
  assert.equal(state.importMode.value, 'manual');
  state.draft.value.sku_id = '12345';
  state.manualText.value = 'IOS-QGEVYNKG7K9RXEJ\nCARD,02\n';
  await state.runPreview();
  assert.deepEqual(JSON.parse(JSON.stringify(previews[0])), {
    sku_id: '12345',
    contents: ['IOS-QGEVYNKG7K9RXEJ', 'CARD,02'],
    source_name: '12:00:00 批次补货',
    skip_duplicates: true,
    strict_format: true,
  });
  assert.equal(state.preview.value.valid, true);

  state.manualText.value = 'IOS-CHANGED';
  state.invalidate();
  await state.confirmImport();
  assert.equal(sent.length, 0);

  state.importMode.value = 'csv';
  state.invalidate();
  state.importMode.value = 'manual';
  state.invalidate();
  state.manualText.value = 'IOS-QGEVYNKG7K9RXEJ\nIOS-SECOND';
  await state.runPreview();
  await state.confirmImport();
  assert.equal(sent.length, 1);
  assert.deepEqual(Array.from(sent[0][0].contents), ['IOS-QGEVYNKG7K9RXEJ', 'IOS-SECOND']);
  assert.equal(state.manualText.value, '');
  assert.equal(state.preview.value, undefined);

  state.openGlobal();
  state.draft.value.sku_id = '12345';
  state.manualText.value = 'IOS-SECRET-BEFORE-SIGNOUT';
  await state.runPreview();
  signOut();
  await state.confirmImport();
  assert.equal(sent.length, 1);
  assert.equal(state.manualText.value, '');
});

test('卡密导入弹窗自动加载卡密 SKU 分组下拉，支持过滤、失败重试与无目录权限降级', async () => {
  const optionCalls = [];
  let detailCalls = 0;
  let shouldFail = false;
  const flush = () => new Promise(resolve => setTimeout(resolve, 0));
  const { state, action, signOut } = view('card-import-dialog', {
    '@/api/commerce/inventory': {
      getInventorySkuOptions: async query => {
        optionCalls.push(query ?? {});
        if (shouldFail) throw new Error('sku options failed');
        return {
          records: [
            {
              product_id: '200',
              product_code: 'IOS-GIFT',
              product_name: '苹果充值卡',
              product_status: 2,
              sku_id: '201',
              sku_code: 'IOS-50',
              sku_name: '50元面值',
              sku_status: 1,
              available_count: 12,
              sold_count: 0,
              disabled_count: 0,
            },
            {
              product_id: '200',
              product_code: 'IOS-GIFT',
              product_name: '苹果充值卡',
              product_status: 2,
              sku_id: '202',
              sku_code: 'IOS-100',
              sku_name: '100元面值',
              sku_status: 2,
              available_count: 0,
              sold_count: 0,
              disabled_count: 0,
            },
          ],
        };
      },
      previewCards: async () => accepted,
      importCards: async () => ({ id: '1', card_count: 1 }),
    },
    '@/api/commerce/catalog': {
      getProduct: async () => {
        detailCalls += 1;
        return { product: {}, skus: [] };
      },
    },
  });

  state.openGlobal();
  await flush();
  assert.equal(optionCalls.length, 1);
  assert.equal(detailCalls, 0);
  assert.equal(state.skuGroups.value.length, 1);
  assert.equal(state.skuGroups.value[0].options.length, 2);

  state.filterSkuOptions('ios-100');
  assert.deepEqual(
    Array.from(state.filteredSkuGroups.value[0].options, opt => opt.id),
    ['202']
  );
  state.filterSkuOptions('50元');
  assert.deepEqual(
    Array.from(state.filteredSkuGroups.value[0].options, opt => opt.id),
    ['201']
  );
  state.filterSkuOptions('202');
  assert.deepEqual(
    Array.from(state.filteredSkuGroups.value[0].options, opt => opt.id),
    ['202']
  );
  state.filterSkuOptions('');
  assert.equal(state.filteredSkuGroups.value[0].options.length, 2);

  shouldFail = true;
  await state.loadSkuOptions();
  assert.equal(state.skuOptionsFailed.value, true);
  assert.equal(state.skuGroups.value.length, 0);

  shouldFail = false;
  await state.loadSkuOptions();
  assert.equal(state.skuOptionsFailed.value, false);
  assert.equal(state.skuGroups.value.length, 1);

  action('inventory:view').value = false;
  action('catalog:view').value = false;
  state.openGlobal();
  await flush();
  assert.equal(optionCalls.length, 3);

  signOut();
  assert.equal(state.skuGroups.value.length, 0);
});

test('卡密使用表现层辅助函数能正确拆分步骤、校验跳转链接、脱敏与生成导出文本', () => {
  assert.deepEqual(
    Array.from(
      cardUsagePresentation.parseCardUsageSteps('1. 打开官网\n\n2) 输入卡密\n3、点击兑换')
    ),
    ['打开官网', '输入卡密', '点击兑换']
  );
  assert.equal(cardUsagePresentation.validateCardRedeemUrl(''), true);
  assert.equal(
    cardUsagePresentation.validateCardRedeemUrl('https://redeem.example.com?code={code}'),
    true
  );
  assert.equal(cardUsagePresentation.validateCardRedeemUrl('javascript:alert(1)'), false);
  assert.equal(cardUsagePresentation.validateCardRedeemUrl('/relative/path'), false);
  assert.equal(
    cardUsagePresentation.resolveCardRedeemUrl('https://redeem.example.com?code={code}', 'AB CD+1'),
    'https://redeem.example.com?code=AB%20CD%2B1'
  );
  assert.equal(cardUsagePresentation.resolveCardRedeemUrl('javascript:alert(1)', 'CODE'), '');
  assert.equal(cardUsagePresentation.maskCardCode('ABCD1234EFGH5678'), 'ABCD •••• •••• 5678');
  assert.equal(cardUsagePresentation.maskCardCode('123456'), '••••••');

  const partial = JSON.parse(JSON.stringify(cardUsagePresentation.cardUsageProgressMeta(3, 1)));
  assert.deepEqual(partial, {
    total: 3,
    used: 1,
    unused: 2,
    percent: 33,
    allUsed: false,
    tagType: 'warning',
  });
  assert.equal(cardUsagePresentation.cardUsageProgressMeta(2, 5).allUsed, true);

  const exported = cardUsagePresentation.buildCardExportText(
    {
      order: { order_no: 'ORD-001' },
      item: {
        product_name: '加速卡',
        sku_name: '月卡',
        quantity: 2,
        redeem_url: 'https://x.test/r',
      },
    },
    [
      { unit_no: 1, card_content: 'KEY-1', buyer_used_time: '2026-11-30 10:00:00' },
      { unit_no: 2, card_content: 'KEY-2', buyer_used_time: '' },
    ],
    ['登录账号', '粘贴兑换']
  );
  assert.match(exported, /Order No: ORD-001/);
  assert.match(exported, /#1 \[USED 2026-11-30 10:00:00\] KEY-1/);
  assert.match(exported, /#2 \[UNUSED\] KEY-2/);
  assert.match(exported, /1\. 登录账号/);
});

test('商城兑换 CARD 商品时在同弹窗原位切入步骤 3 立即使用；离线关闭弹窗后仍可唤起卡密弹窗', async () => {
  const createStorage = () => {
    const map = new Map();
    return {
      getItem: key => map.get(key) ?? null,
      setItem: (key, value) => map.set(key, value),
      removeItem: key => map.delete(key),
    };
  };
  const cardOrder = {
    order: { id: '9001', order_no: 'P9001', fulfillment_status: 'DELIVERED', total_points: '20' },
    item: {
      product_name: '月卡',
      sku_name: '30天',
      quantity: 1,
      delivery_type: 'CARD',
      redeem_url: 'https://redeem.example.com/',
    },
  };
  const cardShop = view(
    'shop',
    {
      '@/store/user': { useUserStore: () => ({ tenantId: '000000', userInfo: { userId: '5' } }) },
      '@/api/commerce/selfService': {
        getShopProducts: emptyPage,
        getShopCategories: emptyPage,
        getBuyerShopPolicy: async () => ({ default_exchange_notice: '', lock_version: '0' }),
        getShopProduct: async id => ({
          product: { id, delivery_type: 'CARD' },
          skus: [{ ...shopSku, available_stock: '5' }],
        }),
        getMyAsset: async () => ({ available: '40', status: 1 }),
        redeem: async () => cardOrder,
      },
    },
    { sessionStorage: createStorage() }
  );
  await cardShop.state.open('3');
  await cardShop.state.selectSku('7');
  await cardShop.state.confirm();
  assert.equal(cardShop.state.visible.value, true);
  assert.equal(cardShop.state.inModalCompletedOrder.value.order.order_no, 'P9001');
  assert.equal(cardShop.state.completedCardOrder.value, true);

  const fileOrder = {
    order: { id: '9002', order_no: 'P9002', fulfillment_status: 'DELIVERED', total_points: '20' },
    item: { product_name: '资料包', sku_name: 'PDF', quantity: 1, delivery_type: 'FILE' },
  };
  const fileShop = view(
    'shop',
    {
      '@/store/user': { useUserStore: () => ({ tenantId: '000000', userInfo: { userId: '5' } }) },
      '@/api/commerce/selfService': {
        getShopProducts: emptyPage,
        getShopCategories: emptyPage,
        getBuyerShopPolicy: async () => ({ default_exchange_notice: '', lock_version: '0' }),
        getShopProduct: async id => ({
          product: { id, delivery_type: 'FILE' },
          skus: [shopSku],
        }),
        getMyAsset: async () => ({ available: '40', status: 1 }),
        redeem: async () => fileOrder,
      },
    },
    { sessionStorage: createStorage() }
  );
  await fileShop.state.open('3');
  await fileShop.state.selectSku('7');
  await fileShop.state.confirm();
  assert.equal(fileShop.state.visible.value, true);
  assert.equal(fileShop.state.inModalCompletedOrder.value.order.order_no, 'P9002');
  assert.equal(fileShop.state.cardDialogVisible.value, false);
  assert.equal(fileShop.state.completedCardOrder.value, false);
});

test('统一工作台多规格编辑支持全品类保存使用说明，并仅在 CARD 类型保留兑换链接', async () => {
  const saved = [];
  const { exposed } = mountSfc(
    'src/views/commerce/components/product-editor-drawer.vue',
    {
      '@/api/commerce/catalog': {
        getProduct: async () => ({ product: {}, skus: [] }),
        saveProductOneStop: async data => {
          saved.push(JSON.parse(JSON.stringify(data)));
          return { id: String(saved.length), lock_version: '1' };
        },
        uploadProductCover: async () => ({ attach_id: '', cover_url: '' }),
      },
    },
    {
      props: {
        modelValue: true,
        categories: [
          { id: '1', parent_id: '0', name: '测试类目', sort: 0, status: 1, lock_version: '1' },
        ],
        canEdit: true,
        canPublish: true,
        canDelete: true,
        canBind: true,
        canImport: true,
      },
    }
  );

  await exposed.loadEditorData();
  exposed.draft.value.category_id = '1';
  exposed.draft.value.code = 'CARD-DEMO';
  exposed.draft.value.name = '卡密商品';
  exposed.selectDeliveryType('CARD');
  exposed.draft.value.redeem_url = '  https://redeem.example.com?code={code}  ';
  exposed.draft.value.usage_guide = '  1. 复制卡密\n2. 粘贴兑换  ';
  exposed.draft.value.skus[0].name = '月卡';
  exposed.draft.value.skus[0].points_price = '100';
  exposed.addSku();
  exposed.draft.value.skus[1].name = '年卡';
  exposed.draft.value.skus[1].points_price = '900';
  await exposed.submitOneStop(false);

  assert.equal(saved[0].redeem_url, 'https://redeem.example.com?code={code}');
  assert.equal(saved[0].usage_guide, '1. 复制卡密\n2. 粘贴兑换');
  assert.equal(saved[0].skus.length, 2);

  await exposed.loadEditorData();
  exposed.draft.value.category_id = '1';
  exposed.draft.value.code = 'FILE-DEMO';
  exposed.draft.value.name = '文件商品';
  exposed.selectDeliveryType('FILE');
  exposed.draft.value.redeem_url = 'https://redeem.example.com';
  exposed.draft.value.usage_guide = '  1. 下载资料\n2. 解压查看  ';
  exposed.draft.value.skus[0].name = '标准版';
  exposed.draft.value.skus[0].points_price = '50';
  exposed.draft.value.skus[0].attach_id = '888';
  await exposed.submitOneStop(false);

  assert.equal(saved[1].redeem_url, '');
  assert.equal(saved[1].usage_guide, '1. 下载资料\n2. 解压查看');
  assert.equal(saved[1].skus[0].attach_id, '888');
});

test('商城去规格货架将历史多 SKU 自动平铺直出，并保持单 SKU 商品单卡展示', async () => {
  const storage = new Map();
  const { state } = view(
    'shop',
    {
      '@/store/user': { useUserStore: () => ({ tenantId: '000000', userInfo: { userId: '5' } }) },
      '@/api/commerce/selfService': {
        getShopCategories: async () => ({ records: [{ id: 'c1', name: '会员权益' }] }),
        getBuyerShopPolicy: async () => ({ default_exchange_notice: '', lock_version: '0' }),
        getShopProducts: async () => ({
          total: 2,
          records: [
            {
              id: 'p1',
              name: '视频卡密',
              category_id: 'c1',
              delivery_type: 'CARD',
              description: '',
              highlights: ['秒级发货', '官方正品'],
              skus: [
                {
                  id: 's1',
                  code: 'k1',
                  name: '年卡',
                  points_price: '900',
                  sale_revision: '1',
                  available_stock: '0',
                },
                {
                  id: 's2',
                  code: 'k2',
                  name: '季卡',
                  points_price: '260',
                  sale_revision: '1',
                  available_stock: '4',
                },
              ],
            },
            {
              id: 'p2',
              name: '单品资料',
              category_id: 'c1',
              delivery_type: 'FILE',
              description: '',
              skus: [
                {
                  id: 's3',
                  code: 'k3',
                  name: '默认规格',
                  points_price: '100',
                  sale_revision: '1',
                  available_stock: '0',
                },
              ],
            },
          ],
        }),
        getShopProduct: async () => ({ product: { id: 'p1', delivery_type: 'CARD' }, skus: [] }),
        getVpnPurchasePreview: async () => ({}),
        getMyAsset: async () => ({ available: '500', status: 1 }),
        redeem: async () => ({}),
      },
    },
    {
      sessionStorage: {
        getItem: key => storage.get(key) ?? null,
        setItem: (key, value) => storage.set(key, value),
        removeItem: key => storage.delete(key),
      },
      window: { setTimeout, clearTimeout },
    }
  );
  await state.reload();
  assert.equal(state.shelfItems.value.length, 3);
  assert.equal(state.shelfItems.value[0].displayTitle, '视频卡密 · 年卡');
  assert.equal(state.shelfItems.value[1].displayTitle, '视频卡密 · 季卡');
  assert.equal(state.shelfItems.value[2].displayTitle, '单品资料');
  assert.equal(state.shelfItems.value[2].isMultiSkuFlattened, false);
});

test('商城支持交付类型透传筛选与仅看可兑换客户端过滤', async () => {
  const storage = new Map();
  const calls = [];
  const allProducts = [
    {
      id: 'p_card',
      name: '咖啡券',
      category_id: 'c1',
      delivery_type: 'CARD',
      description: '',
      skus: [
        {
          id: 's_c',
          code: 'c1',
          name: '30元',
          points_price: '120',
          sale_revision: '1',
          available_stock: '3',
        },
      ],
    },
    {
      id: 'p_expensive',
      name: '高价资料',
      category_id: 'c1',
      delivery_type: 'FILE',
      description: '',
      skus: [
        {
          id: 's_f',
          code: 'f1',
          name: '全套',
          points_price: '800',
          sale_revision: '1',
          available_stock: '0',
        },
      ],
    },
    {
      id: 'p_soldout',
      name: '缺货卡密',
      category_id: 'c1',
      delivery_type: 'CARD',
      description: '',
      skus: [
        {
          id: 's_o',
          code: 'o1',
          name: '月卡',
          points_price: '50',
          sale_revision: '1',
          available_stock: '0',
        },
      ],
    },
  ];
  const { state } = view(
    'shop',
    {
      '@/store/user': { useUserStore: () => ({ tenantId: '000000', userInfo: { userId: '5' } }) },
      '@/api/commerce/selfService': {
        getShopCategories: async () => ({ records: [] }),
        getBuyerShopPolicy: async () => ({ default_exchange_notice: '', lock_version: '0' }),
        getShopProducts: async (_cur, _size, query) => {
          calls.push({ ...query });
          let records = query.delivery_type
            ? allProducts.filter(item => item.delivery_type === query.delivery_type)
            : allProducts;
          if (query.only_redeemable) {
            records = records.filter(item => item.id === 'p_card');
          }
          return { total: records.length, records };
        },
        getShopProduct: async () => ({
          product: { id: 'p_card', delivery_type: 'CARD' },
          skus: [],
        }),
        getVpnPurchasePreview: async () => ({}),
        getMyAsset: async () => ({ available: '200', status: 1 }),
        redeem: async () => ({}),
      },
    },
    {
      sessionStorage: {
        getItem: key => storage.get(key) ?? null,
        setItem: (key, value) => storage.set(key, value),
        removeItem: key => storage.delete(key),
      },
      window: { setTimeout, clearTimeout },
    }
  );

  await state.reload();
  assert.equal(state.visibleShelfItems.value.length, 3);

  await state.handleOnlyRedeemableChange(true);
  assert.equal(calls.at(-1).only_redeemable, true);
  assert.deepEqual(Array.from(state.visibleShelfItems.value.map(item => item.product.id)), [
    'p_card',
  ]);

  await state.selectDeliveryType('FILE');
  assert.equal(calls.at(-1).delivery_type, 'FILE');
  assert.equal(calls.at(-1).only_redeemable, true);
  assert.equal(state.visibleShelfItems.value.length, 0);

  await state.resetFilters();
  assert.equal(state.onlyRedeemable.value, false);
  assert.equal(calls.at(-1).delivery_type, '');
  assert.equal(calls.at(-1).only_redeemable, false);
  assert.equal(state.visibleShelfItems.value.length, 3);
});

test('商城通过 openCheckout 联调 URL 参数、同窗完成步骤 3 交付并清理路由参数', async () => {
  const storage = new Map();
  const redeemed = [];
  const routeReplaceCalls = [];
  const { state } = view(
    'shop',
    {
      'vue-router': {
        useRouter: () => ({
          push() {},
          replace(payload) {
            routeReplaceCalls.push(JSON.parse(JSON.stringify(payload.query ?? {})));
          },
        }),
        useRoute: () => ({ query: {} }),
      },
      '@/store/user': { useUserStore: () => ({ tenantId: '000000', userInfo: { userId: '5' } }) },
      '@/api/commerce/selfService': {
        getShopCategories: async () => ({ records: [] }),
        getBuyerShopPolicy: async () => ({
          default_exchange_notice: '默认须知',
          lock_version: '1',
        }),
        getShopProducts: emptyPage,
        getShopProduct: async id => ({
          product: { id, name: '咖啡券', delivery_type: 'CARD', usage_guide: '1. 复制\n2. 兑换' },
          skus: [
            {
              id: 's1',
              code: 'c1',
              name: '10元券',
              points_price: '50',
              sale_revision: '2',
              available_stock: '1',
            },
            {
              id: 's2',
              code: 'c2',
              name: '30元券',
              points_price: '120',
              sale_revision: '3',
              available_stock: '5',
            },
          ],
        }),
        getVpnPurchasePreview: async () => ({}),
        getMyAsset: async () => ({ available: '500', status: 1 }),
        redeem: async payload => {
          redeemed.push(payload);
          return {
            order: {
              id: '101',
              order_no: 'ORD-CARD-3',
              fulfillment_status: 'DELIVERED',
              total_points: '360',
            },
            item: {
              product_name: '咖啡券',
              sku_name: '30元券',
              quantity: 3,
              delivery_type: 'CARD',
            },
          };
        },
      },
    },
    {
      sessionStorage: {
        getItem: key => storage.get(key) ?? null,
        setItem: (key, value) => storage.set(key, value),
        removeItem: key => storage.delete(key),
      },
      window: { setTimeout, clearTimeout },
    }
  );

  await state.openCheckout('p_coffee', 's2');
  assert.equal(state.visible.value, true);
  assert.equal(state.selected.value?.id, 's2');
  assert.deepEqual(routeReplaceCalls.at(-1), { product: 'p_coffee', sku: 's2' });

  state.quantity.value = 3;
  assert.equal(state.quoteTotal.value, '360');
  assert.equal(state.projectedBalance.value, '140');

  await state.confirm();
  assert.equal(redeemed.length, 1);
  assert.equal(redeemed[0].sku_id, 's2');
  assert.equal(redeemed[0].quantity, 3);
  assert.equal(redeemed[0].sale_revision, '3');
  assert.equal(state.visible.value, true);
  assert.equal(state.completedOrder.value, 'ORD-CARD-3');
  assert.equal(state.inModalCompletedOrder.value?.order.order_no, 'ORD-CARD-3');
  assert.deepEqual(routeReplaceCalls.at(-1), {});
});

test('v2 辅助函数支持纯官网直达清洗、三态须知合并、列表解析及复制商品与默认须知并发冲突', async () => {
  assert.equal(
    cardUsagePresentation.resolveDirectRedeemUrl('https://redeem.example.com/activate'),
    'https://redeem.example.com/activate'
  );
  assert.equal(
    cardUsagePresentation.resolveDirectRedeemUrl(
      'https://redeem.example.com/redeem?code={code}&from=shop'
    ),
    'https://redeem.example.com/redeem?from=shop'
  );
  assert.equal(cardUsagePresentation.resolveDirectRedeemUrl('javascript:alert(1)'), '');

  assert.deepEqual(
    Array.from(
      cardUsagePresentation.parseNoticeLines(
        '- 虚拟商品不支持退换\n2. 请在 30 天内兑换\n\n• 仅限本人使用'
      )
    ),
    ['虚拟商品不支持退换', '请在 30 天内兑换', '仅限本人使用']
  );

  assert.equal(
    cardUsagePresentation.composeEffectiveNotice('default', '忽略内容', '默认条款'),
    '默认条款'
  );
  assert.equal(
    cardUsagePresentation.composeEffectiveNotice('prepend', '首行补充', '默认条款'),
    '首行补充\n默认条款'
  );
  assert.equal(
    cardUsagePresentation.composeEffectiveNotice('override', '完全覆盖', '默认条款'),
    '完全覆盖'
  );

  const duplicated = [];
  const pushedRoutes = [];
  const { state: prodState } = view('product', {
    'vue-router': {
      useRoute: () => ({ path: '/commerce/catalog', query: {} }),
      useRouter: () => ({
        push: loc => pushedRoutes.push(loc),
        replace() {},
      }),
    },
    '@/api/commerce/fulfillment': {
      getFulfillmentProviders: async () => [],
      getFulfillmentVersions: emptyPage,
    },
    '@/api/commerce/catalog': {
      getCategories: async () => [],
      getProducts: emptyPage,
      getProduct: async () => ({ product: {}, skus: [] }),
      duplicateProduct: async payload => {
        duplicated.push(payload);
        return { id: '888', lock_version: '1' };
      },
    },
  });
  await prodState.handleDuplicateProduct({ id: '777', name: '热销月卡', lock_version: '3' });
  assert.deepEqual(JSON.parse(JSON.stringify(duplicated)), [{ id: '777', lock_version: '3' }]);
  assert.equal(prodState.oneStopProductId.value, '888');
  assert.equal(pushedRoutes.length, 1);
  assert.equal(pushedRoutes[0].path, '/commerce/catalog');
  assert.equal(pushedRoutes[0].query.view, 'editor');
  assert.equal(pushedRoutes[0].query.id, '888');

  let policySaveCalls = 0;
  const { state: policyState } = view(
    'commerce-exchange-policy',
    {
      '@/api/commerce/settings': {
        commerceSettings: {},
        getShopPolicy: async () => ({ default_exchange_notice: '旧条款', lock_version: '2' }),
        saveShopPolicy: async () => {
          policySaveCalls += 1;
          throw Object.assign(new BladeBusinessError(48205, 'conflict'), { code: 48205 });
        },
      },
    },
    undefined,
    { canEdit: true }
  );
  await policyState.loadPolicy();
  assert.equal(policyState.savedNotice.value, '旧条款');
  policyState.draftNotice.value = '新条款';
  assert.equal(policyState.policyDirty.value, true);
  await policyState.submitPolicy();
  assert.equal(policySaveCalls, 1);
  assert.equal(policyState.policyConflict.value, true);
});

test('catalog.ts 强类型批量接口与扩展列表查询正确透传契约字段', async () => {
  const calls = [];
  const axiosMock = {
    default: {
      get: async (url, config) => {
        calls.push({ method: 'GET', url, params: config?.params });
        return {
          data: {
            data: {
              records: [{ id: '100', name: '测试卡', health_level: 'OK' }],
              total: 1,
              status_counts: {
                all: 10,
                published: 6,
                draft: 2,
                unpublished: 2,
                alert: 3,
                total_skus: 18,
              },
            },
          },
        };
      },
      post: async (url, data, config) => {
        calls.push({ method: 'POST', url, data, config });
        return {
          data: {
            data: {
              succeeded_count: 1,
              failed_count: 1,
              succeeded_ids: ['101'],
              failures: [{ id: '102', code: 48205, message: '版本冲突' }],
            },
          },
        };
      },
    },
  };
  const adminApi = evaluate(read('src/api/commerce/admin.ts'), { '@/axios': axiosMock });
  const catalogApi = evaluate(read('src/api/commerce/catalog.ts'), {
    '@/api/resource/file': { uploadFile: async () => ({}) },
    './admin': adminApi,
  });

  const page = await catalogApi.getProducts(1, 20, {
    category_id: '10',
    keyword: 'vip',
    status: 0,
    alert_only: true,
    sort_by: 'stock_asc',
  });
  assert.equal(calls[0].method, 'GET');
  assert.equal(calls[0].url, '/blade-commerce/product/list');
  assert.equal(calls[0].params.alert_only, true);
  assert.equal(calls[0].params.sort_by, 'stock_asc');
  assert.equal(page.status_counts?.alert, 3);
  assert.equal(page.status_counts?.total_skus, 18);

  const items = [
    { id: '101', lock_version: '1' },
    { id: '102', lock_version: '2' },
  ];
  const statusResult = await catalogApi.batchSetProductStatus(2, items);
  assert.equal(calls[1].url, '/blade-commerce/product/batch-status');
  assert.deepEqual(JSON.parse(JSON.stringify(calls[1].data)), { status: 2, items });
  assert.equal(statusResult.succeeded_count, 1);
  assert.equal(statusResult.failures[0].id, '102');

  await catalogApi.batchMoveProductCategory('9007199254740993', items);
  assert.equal(calls[2].url, '/blade-commerce/product/batch-category');
  assert.deepEqual(JSON.parse(JSON.stringify(calls[2].data)), {
    category_id: '9007199254740993',
    items,
  });

  await catalogApi.batchRemoveProducts(items);
  assert.equal(calls[3].url, '/blade-commerce/product/batch-remove');
  assert.deepEqual(JSON.parse(JSON.stringify(calls[3].data)), { items });

  await catalogApi.saveProductOneStop({
    category_id: '10',
    name: '多规格会员',
    delivery_type: 'CARD',
    description: '',
    cover_attach_id: '',
    sort: 1,
    highlights: [],
    notice_mode: 'default',
    exchange_notice: '',
    usage_button_text: '',
    redeem_url: '',
    usage_guide: '',
    publish: false,
    skus: [
      { name: '月卡', points_price: '100', status: 1, sort: 1, initial_cards: ['CODE-1'] },
      { name: '年卡', points_price: '9007199254740993', status: 1, sort: 2 },
    ],
    removed_skus: [{ id: '55', lock_version: '3' }],
  });
  assert.equal(calls[4].url, '/blade-commerce/product/onestop-submit');
  assert.equal(calls[4].data.skus.length, 2);
  assert.equal(calls[4].data.skus[1].points_price, '9007199254740993');
  assert.equal(calls[4].data.removed_skus[0].id, '55');
});

test('catalogPresentation.ts 状态分段、履约健康度、大整数库存与单/多规格就绪度纯函数校验完整', () => {
  const catalogPresentation = evaluate(read('src/views/commerce/catalogPresentation.ts'), {
    './adminInput': helpers,
    './selfServicePresentation': selfServicePresentation,
  });

  assert.equal(catalogPresentation.DefaultLowStockThreshold, 5);

  const emptyTabs = catalogPresentation.buildProductStatusTabs();
  assert.deepEqual(Array.from(emptyTabs.map(tab => tab.name)), ['all', '2', '1', '3', 'alert']);
  assert.equal(emptyTabs[0].count, undefined);
  assert.equal(emptyTabs[0].tone, 'neutral');
  assert.equal(emptyTabs[2].tone, 'neutral');
  assert.equal(emptyTabs[4].badgeType, 'info');
  assert.equal(emptyTabs[4].tone, 'neutral');
  assert.equal(emptyTabs[4].hasAlert, false);

  const zeroAlertTabs = catalogPresentation.buildProductStatusTabs({
    all: 8,
    published: 5,
    draft: 2,
    unpublished: 1,
    alert: 0,
    total_skus: 12,
  });
  assert.equal(zeroAlertTabs[0].tone, 'neutral');
  assert.equal(zeroAlertTabs[1].count, 5);
  assert.equal(zeroAlertTabs[2].tone, 'neutral');
  assert.equal(zeroAlertTabs[4].badgeType, 'info');
  assert.equal(zeroAlertTabs[4].tone, 'neutral');
  assert.equal(zeroAlertTabs[4].hasAlert, false);

  const activeAlertTabs = catalogPresentation.buildProductStatusTabs({
    all: 8,
    published: 5,
    draft: 2,
    unpublished: 1,
    alert: 3,
    total_skus: 12,
  });
  assert.equal(activeAlertTabs[4].count, 3);
  assert.equal(activeAlertTabs[4].badgeType, 'danger');
  assert.equal(activeAlertTabs[4].tone, 'danger');
  assert.equal(activeAlertTabs[4].dotClass, 'product-tab-dot--danger');
  assert.equal(activeAlertTabs[4].hasAlert, true);

  const productStatusTabItems = catalogPresentation.toProductStatusTabs({
    all: 8,
    published: 5,
    draft: 2,
    unpublished: 1,
    alert: 0,
    total_skus: 12,
  });
  assert.equal(productStatusTabItems.find(item => item.name === 'all')?.tone, 'neutral');
  assert.equal(productStatusTabItems.find(item => item.name === '1')?.tone, 'neutral');
  assert.equal(productStatusTabItems.find(item => item.name === 'alert')?.tone, 'neutral');
  assert.equal(productStatusTabItems.find(item => item.name === 'alert')?.highlight, false);

  const noSkuBadge = catalogPresentation.resolveProductHealthBadge({
    delivery_type: 'CARD',
    active_sku_count: 0,
    available_stock_total: '0',
  });
  assert.equal(noSkuBadge.level, 'ERROR');
  assert.equal(noSkuBadge.tagType, 'danger');
  assert.equal(noSkuBadge.hasAlert, true);

  const soldOutBadge = catalogPresentation.resolveProductHealthBadge({
    delivery_type: 'CARD',
    active_sku_count: 1,
    available_stock_total: '0',
    zero_stock_sku_count: 1,
  });
  assert.equal(soldOutBadge.level, 'ERROR');
  assert.equal(soldOutBadge.tagType, 'danger');
  assert.equal(soldOutBadge.label, '已售罄');

  const lowBoundaryBadge = catalogPresentation.resolveProductHealthBadge({
    delivery_type: 'CARD',
    active_sku_count: 1,
    available_stock_total: '5',
    low_stock_sku_count: 1,
  });
  assert.equal(lowBoundaryBadge.level, 'WARNING');
  assert.equal(lowBoundaryBadge.tagType, 'warning');
  assert.equal(lowBoundaryBadge.detail, '可用 5 张');

  const okBoundaryBadge = catalogPresentation.resolveProductHealthBadge({
    delivery_type: 'CARD',
    active_sku_count: 1,
    available_stock_total: '6',
    zero_stock_sku_count: 0,
    low_stock_sku_count: 0,
  });
  assert.equal(okBoundaryBadge.level, 'OK');
  assert.equal(okBoundaryBadge.tagType, 'success');
  assert.equal(okBoundaryBadge.hasAlert, false);
  assert.equal(okBoundaryBadge.detail, '可用 6 张');

  const partialZeroBadge = catalogPresentation.resolveProductHealthBadge({
    delivery_type: 'CARD',
    active_sku_count: 3,
    available_stock_total: '20',
    zero_stock_sku_count: 2,
  });
  assert.equal(partialZeroBadge.level, 'WARNING');
  assert.equal(partialZeroBadge.label, '2 规格缺货');

  const bigIntCardBadge = catalogPresentation.resolveProductHealthBadge({
    delivery_type: 'CARD',
    active_sku_count: 1,
    available_stock_total: '9007199254740993',
    health_level: 'OK',
  });
  assert.equal(bigIntCardBadge.level, 'OK');
  assert.equal(bigIntCardBadge.detail, '可用 9,007,199,254,740,993 张');

  const serviceWarn = catalogPresentation.resolveProductHealthBadge({
    delivery_type: 'SERVICE',
    active_sku_count: 2,
    unbound_sku_count: 1,
    bound_summary: '未绑定权益版本',
  });
  assert.equal(serviceWarn.level, 'WARNING');
  assert.equal(serviceWarn.detail, '未绑定权益版本');

  const serviceOk = catalogPresentation.resolveProductHealthBadge({
    delivery_type: 'SERVICE',
    active_sku_count: 2,
    unbound_sku_count: 0,
  });
  assert.equal(serviceOk.level, 'OK');

  const fileMultiWarn = catalogPresentation.resolveProductHealthBadge({
    delivery_type: 'FILE',
    active_sku_count: 3,
    unbound_sku_count: 2,
  });
  assert.equal(fileMultiWarn.level, 'WARNING');
  assert.equal(fileMultiWarn.label, '2 规格未绑附件');

  const fileOk = catalogPresentation.resolveProductHealthBadge({
    delivery_type: 'FILE',
    active_sku_count: 1,
    unbound_sku_count: 0,
  });
  assert.equal(fileOk.level, 'OK');

  const emptyCardReadiness = catalogPresentation.evaluateWorkbenchReadiness({
    name: '月卡',
    category_id: '10',
    delivery_type: 'CARD',
    skus: [{ name: '默认规格', points_price: '100', status: 1, available_stock: '0' }],
  });
  assert.equal(emptyCardReadiness.readyToPublish, true);
  assert.equal(emptyCardReadiness.allClear, false);
  assert.equal(emptyCardReadiness.hasBlockingIssues, false);
  assert.equal(emptyCardReadiness.items[3].status, 'warn');

  const lowCardReadiness = catalogPresentation.evaluateWorkbenchReadiness({
    name: '月卡',
    category_id: '10',
    delivery_type: 'CARD',
    skus: [{ name: '默认规格', points_price: '100', status: 1, available_stock: '5' }],
  });
  assert.equal(lowCardReadiness.readyToPublish, true);
  assert.equal(lowCardReadiness.allClear, false);
  assert.equal(lowCardReadiness.items[3].status, 'warn');
  assert.equal(lowCardReadiness.items[3].labelKey, 'commerce.product.readinessCardLowStock');

  const bigIntCardReadiness = catalogPresentation.evaluateWorkbenchReadiness({
    name: '企业大包',
    category_id: '10',
    delivery_type: 'CARD',
    skus: [
      {
        name: '基础档',
        points_price: '100',
        status: 1,
        available_stock: '9007199254740993',
      },
      {
        name: '追加档',
        points_price: '200',
        status: 1,
        available_stock: '4',
        initial_cards: ['C1', 'C2'],
      },
    ],
  });
  assert.equal(bigIntCardReadiness.readyToPublish, true);
  assert.equal(bigIntCardReadiness.allClear, true);
  assert.equal(bigIntCardReadiness.items[3].status, 'pass');
  assert.equal(bigIntCardReadiness.items[3].labelParams?.stock, '9,007,199,254,740,999');

  const disabledOnlyReadiness = catalogPresentation.evaluateWorkbenchReadiness({
    name: '全停用商品',
    category_id: '10',
    delivery_type: 'CARD',
    skus: [{ name: '默认规格', points_price: '100', status: 2, available_stock: '10' }],
  });
  assert.equal(disabledOnlyReadiness.readyToPublish, false);
  assert.equal(disabledOnlyReadiness.hasBlockingIssues, true);
  assert.equal(disabledOnlyReadiness.items[2].status, 'fail');

  const servicePausedReadiness = catalogPresentation.evaluateWorkbenchReadiness({
    name: '自动服务',
    category_id: '10',
    delivery_type: 'SERVICE',
    skus: [
      {
        name: 'VIP',
        points_price: '300',
        status: 1,
        provider_code: 'vpn',
        entitlement_version_id: 'v1',
        provider_sales_enabled: false,
      },
    ],
  });
  assert.equal(servicePausedReadiness.readyToPublish, false);
  assert.equal(servicePausedReadiness.items[3].labelKey, 'commerce.product.readinessServicePaused');

  const serviceReadyReadiness = catalogPresentation.evaluateWorkbenchReadiness({
    name: '自动服务',
    category_id: '10',
    delivery_type: 'SERVICE',
    skus: [
      {
        name: 'VIP',
        points_price: '300',
        status: 1,
        provider_code: 'vpn',
        entitlement_version_id: 'v1',
        provider_sales_enabled: true,
      },
    ],
  });
  assert.equal(serviceReadyReadiness.readyToPublish, true);
  assert.equal(serviceReadyReadiness.allClear, true);

  const fileUnboundReadiness = catalogPresentation.evaluateWorkbenchReadiness({
    name: '电子书',
    category_id: '10',
    delivery_type: 'FILE',
    skus: [{ name: 'PDF', points_price: '50', status: 1 }],
  });
  assert.equal(fileUnboundReadiness.readyToPublish, false);
  assert.equal(fileUnboundReadiness.items[3].status, 'fail');

  const fileBoundReadiness = catalogPresentation.evaluateWorkbenchReadiness({
    name: '电子书',
    category_id: '10',
    delivery_type: 'FILE',
    skus: [{ name: 'PDF', points_price: '50', status: 1, product_asset_id: '9001' }],
  });
  assert.equal(fileBoundReadiness.readyToPublish, true);
  assert.equal(fileBoundReadiness.allClear, true);

  const singlePrice = catalogPresentation.resolveProductPriceRange({
    min_points_price: '1200',
    max_points_price: '1200',
    sku_count: 1,
  });
  assert.equal(singlePrice.hasPrice, true);
  assert.equal(singlePrice.isRange, false);
  assert.equal(singlePrice.formatted, '¥12.00');
  assert.equal(singlePrice.skuCountLabel, '单规格');

  const bigIntRange = catalogPresentation.resolveProductPriceRange({
    min_points_price: '9007199254740993',
    max_points_price: '9007199254740999',
    sku_count: 3,
  });
  assert.equal(bigIntRange.isRange, true);
  assert.equal(bigIntRange.formatted, '¥90071992547409.93 ~ ¥90071992547409.99');
  assert.equal(bigIntRange.skuCountLabel, '共 3 个规格');

  const emptyPrice = catalogPresentation.resolveProductPriceRange({ sku_count: 0 });
  assert.equal(emptyPrice.hasPrice, false);
  assert.equal(emptyPrice.formatted, '—');

  const summarized = catalogPresentation.summarizeSkuPrices([
    { points_price: '9007199254740999', status: 1 },
    { points_price: '9007199254740993', status: 1 },
    { points_price: '10', status: 2 },
  ]);
  assert.equal(summarized.min_points_price, '9007199254740993');
  assert.equal(summarized.max_points_price, '9007199254740999');
  assert.equal(summarized.sku_count, 3);
  assert.equal(summarized.active_sku_count, 2);
});

test('catalogPresentation.ts 边界防御：FILE 附件 ID 校验、负/异常/小数库存、价格越界与就绪度差异化提示', () => {
  const catalogPresentation = evaluate(read('src/views/commerce/catalogPresentation.ts'), {
    './adminInput': helpers,
    './selfServicePresentation': selfServicePresentation,
  });

  // Defect 1: FILE attach_id / product_asset_id must satisfy positiveInt64
  for (const invalidId of ['0', 'abc', '-1', '9223372036854775808']) {
    const badAttach = catalogPresentation.evaluateWorkbenchReadiness({
      name: '电子资料',
      category_id: '10',
      delivery_type: 'FILE',
      skus: [{ name: 'PDF', points_price: '50', status: 1, attach_id: invalidId }],
    });
    assert.equal(badAttach.readyToPublish, false);
    assert.equal(badAttach.hasBlockingIssues, true);
    assert.equal(badAttach.items[3].status, 'fail');
    assert.equal(badAttach.items[3].blocking, true);
    assert.equal(badAttach.items[3].labelKey, 'commerce.product.readinessFileUnbound');

    const badOverrideAsset = catalogPresentation.evaluateWorkbenchReadiness({
      name: '电子资料',
      category_id: '10',
      delivery_type: 'FILE',
      skus: [
        {
          name: 'PDF',
          points_price: '50',
          status: 1,
          attach_id: invalidId,
          product_asset_id: '123',
        },
      ],
    });
    assert.equal(badOverrideAsset.readyToPublish, false);
    assert.equal(badOverrideAsset.items[3].labelKey, 'commerce.product.readinessFileUnbound');

    const badAsset = catalogPresentation.evaluateWorkbenchReadiness({
      name: '电子资料',
      category_id: '10',
      delivery_type: 'FILE',
      skus: [{ name: 'PDF', points_price: '50', status: 1, product_asset_id: invalidId }],
    });
    assert.equal(badAsset.readyToPublish, false);
    assert.equal(badAsset.items[3].labelKey, 'commerce.product.readinessFileUnbound');
  }

  for (const validId of ['123', '9223372036854775807']) {
    const validAttach = catalogPresentation.evaluateWorkbenchReadiness({
      name: '电子资料',
      category_id: '10',
      delivery_type: 'FILE',
      skus: [{ name: 'PDF', points_price: '50', status: 1, attach_id: validId }],
    });
    assert.equal(validAttach.readyToPublish, true);
    assert.equal(validAttach.allClear, true);
    assert.equal(validAttach.items[3].labelKey, 'commerce.product.readinessFileReady');
  }

  // Defect 2: non-integer/NaN initialCardsCount, negative/malformed stock, multi-SKU low-stock fallback
  const floatCardsReadiness = catalogPresentation.evaluateWorkbenchReadiness({
    name: '月卡',
    category_id: '10',
    delivery_type: 'CARD',
    skus: [{ name: '默认规格', points_price: '100', status: 1, initialCardsCount: 1.5 }],
  });
  assert.equal(floatCardsReadiness.items[3].status, 'warn');
  assert.equal(floatCardsReadiness.items[3].labelKey, 'commerce.product.readinessCardLowStock');
  assert.equal(floatCardsReadiness.items[3].labelParams?.stock, '1');

  const nanCardsReadiness = catalogPresentation.evaluateWorkbenchReadiness({
    name: '月卡',
    category_id: '10',
    delivery_type: 'CARD',
    skus: [{ name: '默认规格', points_price: '100', status: 1, initialCardsCount: Number.NaN }],
  });
  assert.equal(nanCardsReadiness.items[3].status, 'warn');
  assert.equal(nanCardsReadiness.items[3].labelKey, 'commerce.product.readinessCardEmpty');

  const negativeStockReadiness = catalogPresentation.evaluateWorkbenchReadiness({
    name: '月卡',
    category_id: '10',
    delivery_type: 'CARD',
    skus: [{ name: '默认规格', points_price: '100', status: 1, available_stock: '-5' }],
  });
  assert.equal(negativeStockReadiness.items[3].status, 'warn');
  assert.equal(negativeStockReadiness.items[3].labelKey, 'commerce.product.readinessCardEmpty');

  const negativeStockBadge = catalogPresentation.resolveProductHealthBadge({
    delivery_type: 'CARD',
    active_sku_count: 1,
    available_stock_total: '-5',
  });
  assert.equal(negativeStockBadge.level, 'ERROR');
  assert.equal(negativeStockBadge.labelKey, 'commerce.product.healthSoldOut');
  assert.equal(negativeStockBadge.hasAlert, true);

  for (const malformedStock of ['abc', '', undefined]) {
    const badStockBadge = catalogPresentation.resolveProductHealthBadge({
      delivery_type: 'CARD',
      active_sku_count: 1,
      available_stock_total: malformedStock,
    });
    assert.equal(badStockBadge.level, 'WARNING');
    assert.equal(badStockBadge.labelKey, 'commerce.product.healthAttention');
    assert.equal(badStockBadge.hasAlert, true);
  }

  const multiSkuLowFallback = catalogPresentation.resolveProductHealthBadge({
    delivery_type: 'CARD',
    active_sku_count: 2,
    available_stock_total: '3',
  });
  assert.equal(multiSkuLowFallback.level, 'WARNING');
  assert.equal(multiSkuLowFallback.labelKey, 'commerce.product.healthLowStock');
  assert.equal(multiSkuLowFallback.labelParams?.count, 1);
  assert.equal(multiSkuLowFallback.detail, '可用 3 张');
  assert.equal(multiSkuLowFallback.hasAlert, true);

  // Defect 3: resolveProductPriceRange & summarizeSkuPrices enforce (0, MAX_INT64]
  for (const invalidPrice of ['0', '-1', '9223372036854775808']) {
    const invalidRange = catalogPresentation.resolveProductPriceRange({
      min_points_price: invalidPrice,
      max_points_price: invalidPrice,
      sku_count: 1,
    });
    assert.equal(invalidRange.hasPrice, false);
    assert.equal(invalidRange.isRange, false);
    assert.equal(invalidRange.min, '');
    assert.equal(invalidRange.max, '');
    assert.equal(invalidRange.formatted, '—');

    const invalidSummarized = catalogPresentation.summarizeSkuPrices([
      { points_price: invalidPrice, status: 1 },
    ]);
    assert.equal(invalidSummarized.min_points_price, '');
    assert.equal(invalidSummarized.max_points_price, '');
  }

  const validMaxRange = catalogPresentation.resolveProductPriceRange({
    min_points_price: '0',
    max_points_price: '9223372036854775807',
    sku_count: 1,
  });
  assert.equal(validMaxRange.hasPrice, true);
  assert.equal(validMaxRange.isRange, false);
  assert.equal(validMaxRange.min, '9223372036854775807');
  assert.equal(validMaxRange.max, '9223372036854775807');

  // Defect 4: distinct deliveryResource labelKey when 0 active SKUs & partial-empty multi-SKU CARD
  const zeroActiveReadiness = catalogPresentation.evaluateWorkbenchReadiness({
    name: '全停用商品',
    category_id: '10',
    delivery_type: 'CARD',
    skus: [{ name: '默认规格', points_price: '100', status: 2, available_stock: '10' }],
  });
  assert.equal(zeroActiveReadiness.items[2].labelKey, 'commerce.product.readinessNoActiveSku');
  assert.equal(
    zeroActiveReadiness.items[3].labelKey,
    'commerce.product.readinessDeliveryNeedsActiveSku'
  );
  assert.notEqual(zeroActiveReadiness.items[2].labelKey, zeroActiveReadiness.items[3].labelKey);

  const partialEmptyCardReadiness = catalogPresentation.evaluateWorkbenchReadiness({
    name: '多规格卡密',
    category_id: '10',
    delivery_type: 'CARD',
    skus: [
      { name: '月卡', points_price: '100', status: 1, available_stock: '0' },
      { name: '年卡', points_price: '900', status: 1, available_stock: '10' },
    ],
  });
  assert.equal(partialEmptyCardReadiness.readyToPublish, true);
  assert.equal(partialEmptyCardReadiness.allClear, false);
  assert.equal(partialEmptyCardReadiness.items[3].status, 'warn');
  assert.equal(
    partialEmptyCardReadiness.items[3].labelKey,
    'commerce.product.readinessCardPartialEmpty'
  );
  assert.equal(partialEmptyCardReadiness.items[3].labelParams?.stock, '10');
});

const mountSfc = (
  filename,
  modules = {},
  { props = {}, globals = {}, runMounted = false } = {}
) => {
  const { descriptor } = parse(read(filename), { filename });
  const { content } = compileScript(descriptor, { id: path.basename(filename, '.vue') });
  const emitted = [];
  let exposed = {};
  const vueStub = {
    ...hooks,
    onMounted: runMounted ? fn => fn() : () => {},
  };
  const baseDeps = {
    vue: vueStub,
    'vue-i18n': { useI18n: () => ({ t }) },
    'vue-router': {
      useRouter: () => ({ push() {}, replace() {} }),
      useRoute: () => ({ query: {} }),
      onBeforeRouteLeave() {},
    },
    '@element-plus/icons-vue': {
      ArrowRight: {},
      Box: {},
      Check: {},
      CircleCheck: {},
      CircleCheckFilled: {},
      CircleCloseFilled: {},
      Coin: {},
      Connection: {},
      CopyDocument: {},
      CreditCard: {},
      Delete: {},
      Document: {},
      Download: {},
      Grid: {},
      Lock: {},
      Plus: {},
      Refresh: {},
      Share: {},
      Sort: {},
      Ticket: {},
      Upload: {},
      View: {},
      WarningFilled: {},
    },
    'element-plus': {
      ElMessage: { info() {}, warning() {}, success() {}, error() {} },
      ElMessageBox: { confirm: async () => 'confirm' },
    },
    dayjs: Object.assign(() => ({ isValid: () => true, format: () => '12:00:00' }), {
      default: () => ({ isValid: () => true, format: () => '12:00:00' }),
    }),
    '@/axios': { BladeBusinessError },
    '@/composables/usePagedList': pagedList,
    '@/composables/useRemoteDetail': remoteDetail,
    '@/composables/useRemoteOptions': remoteOptions,
    '@/composables/useFormDirty': formDirty,
    '@/composables/useTableSelection': tableSelection,
    '@/utils/clipboard': clipboardUtilStub,
    '@/store/user': {
      useUserStore: () => ({ tenantId: '000000', permission: {}, isAdmin: false }),
    },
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
    '../composables/usePaymentRealtimeSync': {
      PAYMENT_FALLBACK_POLL_INTERVAL_MS: 8000,
      usePaymentRealtimeSync: () => ({
        isOnline: vue.ref(false),
        isFallbackPolling: vue.ref(false),
        stop() {},
        reconcileFallbackTimer() {},
      }),
    },
    '@/utils/permission': evaluate(read('src/utils/permission.ts')),
    '@/utils/session': {
      getAuthSession: () => ({ generation: 'session-1' }),
      isSessionCurrent: generation => generation === 'session-1',
      subscribeAuthSession: () => () => {},
    },
    '@/api/commerce/catalog': {
      getProduct: async () => ({ product: {}, skus: [] }),
      saveProductOneStop: async () => ({}),
      uploadProductCover: async () => ({ attach_id: '', cover_url: '' }),
    },
    '@/api/commerce/fulfillment': {
      getFulfillmentProviders: async () => [],
      getFulfillmentVersions: emptyPage,
    },
    '@/api/commerce/selfService': {
      getBuyerShopPolicy: async () => ({
        default_exchange_notice: '',
        lock_version: '0',
        effective_exchange_notice: '',
        stock_display_mode: 'exact',
        low_stock_threshold: 5,
      }),
      getMyDelivery: async () => ({ records: [] }),
      getMyDownload: async () => ({ url: '' }),
    },
    '@/api/commerce/settings': {
      getShopPolicy: async () => ({
        default_exchange_notice: '',
        lock_version: '0',
        stock_display_mode: 'exact',
        low_stock_threshold: 5,
      }),
      saveShopPolicy: async data => ({
        default_exchange_notice: data?.default_exchange_notice ?? '',
        lock_version: '1',
        stock_display_mode: 'exact',
        low_stock_threshold: 5,
      }),
      saveShopStockDisplayPolicy: async data => ({
        default_exchange_notice: '',
        lock_version: '1',
        stock_display_mode: data?.stock_display_mode ?? 'exact',
        low_stock_threshold: data?.low_stock_threshold ?? 5,
      }),
    },
    '@/api/resource/file': {
      uploadFile: async () => ({ name: '', originalName: '' }),
    },
    '@/api/resource/management': {
      getAttachList: async () => ({ data: { data: { records: [] } } }),
    },
    './adminSupport': {
      useCommerceAction: () => vue.ref(true),
      useConfirmedAction: () => ({ busy: vue.ref(false) }),
      versionConflict: error => error?.code === 48205,
    },
    '../adminSupport': {
      useCommerceAction: () => vue.ref(true),
      useConfirmedAction: () => ({ busy: vue.ref(false) }),
      versionConflict: error => error?.code === 48205,
    },
    './adminInput': helpers,
    '../adminInput': helpers,
    './catalogPresentation': catalogPresentation,
    '../catalogPresentation': catalogPresentation,
    './categoryTree': categoryTree,
    '../categoryTree': categoryTree,
    './entitlementPresentation': entitlement,
    '../entitlementPresentation': entitlement,
    './catalogPresentation': catalogPresentation,
    '../catalogPresentation': catalogPresentation,
    './selfServicePresentation': selfServicePresentation,
    '../selfServicePresentation': selfServicePresentation,
    './rechargePresentation': rechargePresentation,
    '../rechargePresentation': rechargePresentation,
    './promoPresentation': promoPresentation,
    '../promoPresentation': promoPresentation,
    './cardUsagePresentation': cardUsagePresentation,
    '../cardUsagePresentation': cardUsagePresentation,
    './cardImportCleaner': cardImportCleaner,
    '../cardImportCleaner': cardImportCleaner,
    './settingsNavigation': settingsNavigation,
    '../settingsNavigation': settingsNavigation,
    ...modules,
    ...(!modules['@/utils/feedback']
      ? { '@/utils/feedback': createFeedbackStub(modules['element-plus']) }
      : {}),
    ...(modules['vue-router']
      ? { 'vue-router': { onBeforeRouteLeave() {}, ...modules['vue-router'] } }
      : {}),
  };
  const { default: component } = evaluate(content, baseDeps, globals);
  const state = component.setup(props, {
    emit: (event, ...args) => emitted.push({ event, args }),
    expose: obj => {
      exposed = obj;
    },
  });
  return { state, emitted, exposed, template: descriptor.template?.content ?? '' };
};

test('统一商城设置中心权限矩阵（5 种组合）与 settingsNavigation 纯函数校验', () => {
  const matrix = {
    full: {
      canViewGeneral: true,
      canEditGeneral: true,
      canViewPayment: true,
      canEditPayment: true,
    },
    generalOnly: {
      canViewGeneral: true,
      canEditGeneral: true,
      canViewPayment: false,
      canEditPayment: false,
    },
    paymentOnly: {
      canViewGeneral: false,
      canEditGeneral: false,
      canViewPayment: true,
      canEditPayment: true,
    },
    readOnly: {
      canViewGeneral: true,
      canEditGeneral: false,
      canViewPayment: true,
      canEditPayment: false,
    },
    none: {
      canViewGeneral: false,
      canEditGeneral: false,
      canViewPayment: false,
      canEditPayment: false,
    },
  };

  // 1. 全权（settingsNavigation 收敛为通用运营设置 4 项，支付独立迁移至 payment-settings）
  const fullGroups = settingsNavigation.resolveAccessibleGroups(matrix.full);
  assert.deepEqual(
    Array.from(fullGroups, g => g.id),
    ['general']
  );
  assert.deepEqual(
    Array.from(
      fullGroups.flatMap(g => g.items),
      i => i.section
    ),
    ['general-sales', 'general-policy', 'general-stock', 'general-shelf']
  );
  assert.equal(settingsNavigation.resolveSection(undefined, matrix.full), 'general-sales');
  assert.equal(settingsNavigation.resolveSection('general-stock', matrix.full), 'general-stock');
  assert.equal(settingsNavigation.resolveSection('general-shelf', matrix.full), 'general-shelf');
  assert.equal(
    settingsNavigation.resolveSection('payment-pricing', matrix.full),
    'general-sales'
  );
  assert.equal(
    settingsNavigation.resolveSection(['general-policy', 'general-sales'], matrix.full),
    'general-policy'
  );

  // 2. 仅通用运营
  const generalGroups = settingsNavigation.resolveAccessibleGroups(matrix.generalOnly);
  assert.deepEqual(
    Array.from(generalGroups, g => g.id),
    ['general']
  );
  assert.equal(generalGroups[0].items.length, 4);
  assert.equal(settingsNavigation.getSectionGroup('general-stock'), 'general');
  assert.equal(settingsNavigation.getSectionGroup('general-shelf'), 'general');
  assert.equal(settingsNavigation.isSectionAccessible('general-stock', matrix.paymentOnly), false);
  assert.equal(settingsNavigation.isSectionAccessible('general-shelf', matrix.paymentOnly), false);
  assert.equal(
    settingsNavigation.resolveSection('general-stock', matrix.readOnly),
    'general-stock'
  );
  assert.equal(
    settingsNavigation.resolveSection('general-shelf', matrix.readOnly),
    'general-shelf'
  );
  assert.equal(
    settingsNavigation.isSectionAccessible('payment-providers', matrix.generalOnly),
    false
  );
  assert.equal(
    settingsNavigation.resolveSection('payment-providers', matrix.generalOnly),
    'general-sales'
  );

  // 3. 仅支付配置（settings 通用导航返回空，payment-settings 独立承载 4 Tab）
  const paymentGroups = settingsNavigation.resolveAccessibleGroups(matrix.paymentOnly);
  assert.equal(paymentGroups.length, 0);
  assert.equal(settingsNavigation.isSectionAccessible('general-sales', matrix.paymentOnly), false);
  assert.equal(settingsNavigation.resolveSection('general-sales', matrix.paymentOnly), null);

  // 4. 双域只读
  const readOnlyGroups = settingsNavigation.resolveAccessibleGroups(matrix.readOnly);
  assert.deepEqual(
    Array.from(readOnlyGroups, g => [g.id, g.canEdit]),
    [['general', false]]
  );
  assert.equal(
    settingsNavigation.resolveSection('general-policy', matrix.readOnly),
    'general-policy'
  );

  // 5. 无权限
  assert.equal(settingsNavigation.resolveAccessibleGroups(matrix.none).length, 0);
  assert.equal(settingsNavigation.resolveSection(undefined, matrix.none), null);
  assert.equal(settingsNavigation.resolveSection('general-sales', matrix.none), null);
  assert.equal(settingsNavigation.getSectionGroup(null), null);

  // 历史支付 section -> payment-settings tab 兼容映射
  assert.equal(settingsNavigation.isLegacyPaymentSection('payment-providers'), true);
  assert.equal(settingsNavigation.isLegacyPaymentSection('general-sales'), false);
  for (const tab of ['providers', 'routing', 'pricing', 'webhooks']) {
    assert.equal(settingsNavigation.paymentSectionToTab(`payment-${tab}`), tab);
  }
  assert.equal(settingsNavigation.paymentSectionToTab('unknown'), 'providers');
  assert.equal(settingsNavigation.getSectionGroup('general-policy'), 'general');

  // 真实 settings.vue + payment-settings.vue 权限组合矩阵断言
  const comboPermissions = [
    {
      name: 'full',
      perm: {
        'commerce:settings:view': true,
        'commerce:settings:edit': true,
        'commerce:payment:settings:view': true,
        'commerce:payment:settings:edit': true,
      },
      expectedGroups: ['general'],
      expectedSection: 'general-sales',
      canEditGeneral: true,
      canViewPayment: true,
      canEditPayment: true,
    },
    {
      name: 'general-only',
      perm: {
        'commerce:settings:view': true,
        'commerce:settings:edit': true,
      },
      expectedGroups: ['general'],
      expectedSection: 'general-sales',
      canEditGeneral: true,
      canViewPayment: false,
      canEditPayment: false,
    },
    {
      name: 'payment-only',
      perm: {
        'commerce:payment:settings:view': true,
        'commerce:payment:settings:edit': true,
      },
      expectedGroups: [],
      expectedSection: null,
      canEditGeneral: false,
      canViewPayment: true,
      canEditPayment: true,
    },
    {
      name: 'read-only',
      perm: {
        'commerce:settings:view': true,
        'commerce:payment:settings:view': true,
      },
      expectedGroups: ['general'],
      expectedSection: 'general-sales',
      canEditGeneral: false,
      canViewPayment: true,
      canEditPayment: false,
    },
    {
      name: 'none',
      perm: {},
      expectedGroups: [],
      expectedSection: null,
      canEditGeneral: false,
      canViewPayment: false,
      canEditPayment: false,
    },
  ];

  for (const combo of comboPermissions) {
    const userStore = vue.reactive({
      tenantId: '000000',
      permission: combo.perm,
      isAdmin: false,
      userInfo: { userId: '10' },
      sessionGeneration: 'session-1',
    });
    const adminSupportReal = evaluate(read('src/views/commerce/adminSupport.ts'), {
      vue,
      '@/utils/feedback': createFeedbackStub(),
      '@/axios': { BladeBusinessError },
      '@/store/user': { useUserStore: () => userStore },
      '@/utils/permission': evaluate(read('src/utils/permission.ts')),
      '@/utils/session': {
        getAuthSession: () => ({ generation: 'session-1' }),
        isSessionCurrent: () => true,
      },
    });
    const { state } = mountSfc('src/views/commerce/settings.vue', {
      '@/store/user': { useUserStore: () => userStore },
      './adminSupport': adminSupportReal,
      'vue-router': {
        useRouter: () => ({ push() {}, replace() {} }),
        useRoute: () => ({ query: {} }),
      },
    });
    const { state: payState } = mountSfc('src/views/commerce/payment-settings.vue', {
      '@/store/user': { useUserStore: () => userStore },
      'vue-router': {
        useRouter: () => ({ push() {}, replace() {} }),
        useRoute: () => ({ query: {} }),
      },
    });
    const { state: payConfigState } = mountSfc(
      'src/views/commerce/components/payment-configuration.vue',
      {
        '@/store/user': { useUserStore: () => userStore },
        '@/api/commerce/payment': {},
        '../adminSupport': adminSupportReal,
      },
      { props: { activeTab: 'providers', hideTabs: true }, runMounted: false }
    );
    assert.deepEqual(
      Array.from(state.accessibleGroups.value, g => g.id),
      combo.expectedGroups,
      `${combo.name} accessibleGroups`
    );
    assert.equal(state.activeSection.value, combo.expectedSection, `${combo.name} activeSection`);
    assert.equal(state.canEditGeneral.value, combo.canEditGeneral, `${combo.name} canEditGeneral`);
    assert.equal(state.canViewPayment.value, combo.canViewPayment, `${combo.name} settings canViewPayment`);
    assert.equal(payState.canView.value, combo.canViewPayment, `${combo.name} pay canView`);
    // v0.2 ITEM-001 精简移除 payment-settings 页头反向开关按钮，编辑权限收敛至 payment-configuration
    assert.equal(payState.canEdit, undefined, `${combo.name} pay header has no reverse toggle canEdit`);
    assert.equal(payConfigState.canEdit.value, combo.canEditPayment, `${combo.name} payConfig canEdit`);
  }

  // REQ-2026-054：commerce-settings-rail 无硬框轻灰底与 settings.vue 只读 neutral 回归
  const commerceRailSource = read('src/views/commerce/components/commerce-settings-rail.vue');
  assert.match(commerceRailSource, /\.settings-rail__pill\s*\{[\s\S]*?border:\s*1px solid transparent;/);
  assert.match(
    commerceRailSource,
    /\.settings-rail__pill--success\s*\{[\s\S]*?background:\s*var\(--saber-surface-muted\);[\s\S]*?border-color:\s*transparent;[\s\S]*?color:\s*var\(--saber-status-success-text\);/
  );
  assert.match(
    commerceRailSource,
    /\.settings-rail__sensitive-badge\s*\{[\s\S]*?border:\s*1px solid transparent;/
  );
  const settingsSource = read('src/views/commerce/settings.vue');
  assert.match(
    settingsSource,
    /<status-tag[\s\S]*?v-if="!canEditGeneral"[\s\S]*?tone="neutral"[\s\S]*?commerce\.settings\.readOnlyBadge/
  );
});

test('统一商城设置中心非法或无权 ?section= 自动回退并严格零越权请求', async () => {
  const runScenario = async ({ perm, initialQuery }) => {
    const replaceCalls = [];
    const apiCalls = {
      settingsList: 0,
      getShopPolicy: 0,
      saveShopPolicy: 0,
      getPaymentSettings: 0,
    };
    const userStore = vue.reactive({
      tenantId: '000000',
      permission: perm,
      isAdmin: false,
      userInfo: { userId: '10' },
      sessionGeneration: 'session-1',
    });
    const route = vue.reactive({ query: { ...initialQuery } });
    const adminSupportReal = evaluate(read('src/views/commerce/adminSupport.ts'), {
      vue,
      '@/utils/feedback': createFeedbackStub(),
      '@/axios': { BladeBusinessError },
      '@/store/user': { useUserStore: () => userStore },
      '@/utils/permission': evaluate(read('src/utils/permission.ts')),
      '@/utils/session': {
        getAuthSession: () => ({ generation: 'session-1' }),
        isSessionCurrent: () => true,
      },
    });

    const { state: settingsState, template } = mountSfc('src/views/commerce/settings.vue', {
      '@/store/user': { useUserStore: () => userStore },
      './adminSupport': adminSupportReal,
      'vue-router': {
        useRouter: () => ({
          push() {},
          replace(payload) {
            replaceCalls.push(JSON.parse(JSON.stringify(payload)));
            route.query = { ...(payload.query ?? {}) };
          },
        }),
        useRoute: () => route,
      },
    });

    // 验证模板级 v-if 严格门控
    assert.match(template, /v-if="!canViewGeneral"/);
    assert.match(template, /<div v-else class="commerce-settings-shell">/);

    const settingsApiStub = {
      commerceSettings: {
        list: async () => {
          apiCalls.settingsList += 1;
          return { data: { data: [] } };
        },
        update: async () => ({ data: { data: {} } }),
      },
      getShopPolicy: async () => {
        apiCalls.getShopPolicy += 1;
        return { default_exchange_notice: '', lock_version: '0' };
      },
      saveShopPolicy: async () => {
        apiCalls.saveShopPolicy += 1;
        return { default_exchange_notice: '', lock_version: '1' };
      },
    };
    const paymentApiStub = {
      getPaymentSettings: async () => {
        apiCalls.getPaymentSettings += 1;
        return {
          enabled: false,
          revision: '1',
          merchants: [],
          bindings: [],
          packages: [],
          addresses: { notify_origin: '', return_url: '', revision: '0' },
          encryption_ready: false,
          readiness_issues: [],
          custom_policy: {
            enabled: false,
            points_per_yuan: '100',
            min_amount_fen: '100',
            max_amount_fen: '100000',
            integer_yuan_only: true,
            apply_tier_bonus: false,
            quick_amounts_fen: [],
            revision: '0',
          },
        };
      },
      savePaymentSettings: async () => ({}),
      savePaymentMerchant: async () => ({}),
      testPaymentMerchant: async () => ({}),
    };

    // 仅当 settings.vue 具备通用权限时挂载通用子组件；payment-settings 单独以 canView 门控
    if (settingsState.canViewGeneral.value) {
      mountSfc(
        'src/views/commerce/components/commerce-sales-switches.vue',
        {
          '@/store/user': { useUserStore: () => userStore },
          '@/api/commerce/settings': settingsApiStub,
        },
        {
          props: {
            canEdit: settingsState.canEditGeneral.value,
            canViewPayment: settingsState.canViewPayment.value,
          },
          runMounted: true,
        }
      );
      mountSfc(
        'src/views/commerce/components/commerce-exchange-policy.vue',
        {
          '@/store/user': { useUserStore: () => userStore },
          '@/api/commerce/settings': settingsApiStub,
          '../adminSupport': adminSupportReal,
        },
        { props: { canEdit: settingsState.canEditGeneral.value }, runMounted: true }
      );
    }

    const { state: paySettingsState } = mountSfc('src/views/commerce/payment-settings.vue', {
      '@/store/user': { useUserStore: () => userStore },
      'vue-router': {
        useRouter: () => ({ push() {}, replace() {} }),
        useRoute: () => ({ query: {} }),
      },
    });
    if (paySettingsState.canView.value) {
      mountSfc(
        'src/views/commerce/components/payment-configuration.vue',
        {
          '@/store/user': { useUserStore: () => userStore },
          '@/api/commerce/payment': paymentApiStub,
          '../adminSupport': adminSupportReal,
        },
        {
          props: {
            activeTab: paySettingsState.activeTab.value,
            hideTabs: true,
          },
          runMounted: true,
        }
      );
    }

    await new Promise(resolve => setTimeout(resolve, 0));
    return { settingsState, paySettingsState, replaceCalls, apiCalls };
  };

  // 1. 仅通用运营访问 payment-providers -> 回退 general-sales，保留兄弟参数，0 支付请求
  const generalVisitedPayment = await runScenario({
    perm: { 'commerce:settings:view': true, 'commerce:settings:edit': true },
    initialQuery: { section: 'payment-providers', from: 'bookmark' },
  });
  assert.equal(generalVisitedPayment.settingsState.activeSection.value, 'general-sales');
  assert.deepEqual(generalVisitedPayment.replaceCalls, [
    { query: { section: 'general-sales', from: 'bookmark' } },
  ]);
  assert.equal(generalVisitedPayment.apiCalls.getPaymentSettings, 0);
  assert.equal(generalVisitedPayment.apiCalls.settingsList, 1);
  assert.equal(generalVisitedPayment.apiCalls.getShopPolicy, 1);

  // 2. 仅支付配置访问 settings.vue?section=payment-routing -> 跳转到 /commerce/payment-settings?tab=routing，0 通用请求
  const paymentVisitedLegacy = await runScenario({
    perm: { 'commerce:payment:settings:view': true, 'commerce:payment:settings:edit': true },
    initialQuery: { section: 'payment-routing', trace: '1' },
  });
  assert.deepEqual(paymentVisitedLegacy.replaceCalls, [
    { path: '/commerce/payment-settings', query: { tab: 'routing' } },
  ]);
  assert.equal(paymentVisitedLegacy.apiCalls.settingsList, 0);
  assert.equal(paymentVisitedLegacy.apiCalls.getShopPolicy, 0);
  assert.equal(paymentVisitedLegacy.apiCalls.saveShopPolicy, 0);
  assert.equal(paymentVisitedLegacy.apiCalls.getPaymentSettings, 1);

  // 3. 无权访问 -> activeSection === null 且 paySettingsState.canView === false，0 API 请求
  const noPerm = await runScenario({
    perm: {},
    initialQuery: { section: 'general-sales' },
  });
  assert.equal(noPerm.settingsState.activeSection.value, null);
  assert.equal(noPerm.paySettingsState.canView.value, false);
  assert.equal(noPerm.replaceCalls.length, 0);
  assert.deepEqual(noPerm.apiCalls, {
    settingsList: 0,
    getShopPolicy: 0,
    saveShopPolicy: 0,
    getPaymentSettings: 0,
  });

  // 4. 非法 section -> 回退至 general-sales
  const bogusSection = await runScenario({
    perm: {
      'commerce:settings:view': true,
      'commerce:payment:settings:view': true,
    },
    initialQuery: { section: 'bogus' },
  });
  assert.equal(bogusSection.settingsState.activeSection.value, 'general-sales');
  assert.deepEqual(bogusSection.replaceCalls, [{ query: { section: 'general-sales' } }]);

  // 5. 验证 /commerce/settings 与 /commerce/payment-settings 在 tagsStore 中各自保持单标签去重
  const storeMap = new Map();
  const piniaStub = {
    defineStore: (_id, options) => () => {
      const stateObj = options.state();
      for (const [k, fn] of Object.entries(options.actions)) {
        stateObj[k] = fn.bind(stateObj);
      }
      return stateObj;
    },
  };
  const { useTagsStore } = evaluate(read('src/store/tags.ts'), {
    pinia: piniaStub,
    '@/config/website': { default: { firstPage: { path: '/wel/index', name: '首页' } } },
    '@/utils/store': {
      getStore: ({ name }) => storeMap.get(name),
      setStore: ({ name, content }) => storeMap.set(name, content),
      removeStore: ({ name }) => storeMap.delete(name),
    },
  });
  const tags = useTagsStore();
  tags.addTag({
    path: '/commerce/settings',
    fullPath: '/commerce/settings?section=general-sales',
    name: '商城设置',
  });
  tags.addTag({
    path: '/commerce/settings',
    fullPath: '/commerce/settings?section=general-policy',
    name: '商城设置',
  });
  assert.equal(tags.tagList.filter(item => item.path === '/commerce/settings').length, 1);
  assert.equal(tags.currentTag.fullPath, '/commerce/settings?section=general-policy');
});

test('独立路由 /commerce/payment-settings 移除静态重定向且商品页设置链接核验', () => {
  const { default: staticRoutes } = evaluate(read('src/router/views/index.ts'));
  const legacyRoute = staticRoutes.find(route => route.path === '/commerce/payment-settings');
  assert.equal(legacyRoute, undefined);

  // /commerce/payment-settings 作为独立动态菜单页存在，孤立 SKU 抽屉保持清理，工作台保留 /commerce/settings 跳转链接
  assert.equal(existsSync('src/views/commerce/payment-settings.vue'), true);
  assert.equal(existsSync('src/views/commerce/components/sku-drawer-content.vue'), false);
  const skuListTemplate = read('src/views/commerce/components/product-sku-editor-list.vue');
  assert.match(
    skuListTemplate,
    /<router-link\s+v-if="selectedProviderFor\([^)]+\)\?\.code === 'vpn' && canViewSettings"\s+to="\/commerce\/settings">/
  );
});

test('销售与履约开关面板支持双读模式加载、草稿还原、保存、48302 冲突恢复、只读保护与支付跳板卡门控', async () => {
  const listCalls = [];
  const updateCalls = [];
  let serverSetting = {
    key: 'commerce.fulfillment.vpn.sales_enabled',
    displayName: 'VPN 商品销售开关',
    description: '控制买家端 VPN 商品展示与新兑换',
    enabled: true,
    version: 1,
    source: 'default',
    cacheMaxAgeSeconds: 30,
  };
  let nextUpdateBehavior = 'ok';

  const makeSettingsApi = () => ({
    commerceSettings: {
      list: async mode => {
        listCalls.push(mode);
        return { data: { data: [{ ...serverSetting }] } };
      },
      update: async payload => {
        updateCalls.push(JSON.parse(JSON.stringify(payload)));
        if (nextUpdateBehavior === 'conflict') {
          throw new BladeBusinessError(48302, '配置版本冲突');
        }
        serverSetting = {
          ...serverSetting,
          enabled: payload.enabled,
          version: serverSetting.version + 1,
          source: 'tenant',
        };
        return { data: { data: { ...serverSetting } } };
      },
    },
  });

  const userStore = vue.reactive({
    tenantId: '000000',
    permission: {},
    isAdmin: false,
    userInfo: { userId: '10' },
    sessionGeneration: 'session-1',
  });

  const { state, exposed, template } = mountSfc(
    'src/views/commerce/components/commerce-sales-switches.vue',
    {
      '@/store/user': { useUserStore: () => userStore },
      '@/api/commerce/settings': makeSettingsApi(),
    },
    { props: { canEdit: true, canViewPayment: false } }
  );

  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(listCalls, ['cached']);
  assert.equal(exposed.items.value.length, 1);
  assert.equal(exposed.dirtyCount.value, 0);
  assert.equal(state.summaryState.value.enabledCount, 1);
  assert.equal(state.summaryState.value.lastSyncMode, 'cached');

  // 切换草稿并验证影响矩阵预览与还原
  exposed.items.value[0].draftEnabled = false;
  assert.equal(exposed.dirtyCount.value, 1);
  const previewCells = state.getImpactCells(exposed.items.value[0]);
  assert.equal(previewCells.length, 4);
  assert.equal(previewCells[0].tone, 'warning');
  assert.equal(previewCells[1].tone, 'warning');

  exposed.revertAll();
  assert.equal(exposed.dirtyCount.value, 0);
  assert.equal(exposed.items.value[0].draftEnabled, true);

  // 保存成功并递增版本号
  exposed.items.value[0].draftEnabled = false;
  await exposed.saveItem('commerce.fulfillment.vpn.sales_enabled');
  assert.equal(updateCalls.length, 1);
  assert.deepEqual(updateCalls[0], {
    key: 'commerce.fulfillment.vpn.sales_enabled',
    enabled: false,
    expectedVersion: 1,
  });
  assert.equal(exposed.items.value[0].value.version, 2);
  assert.equal(exposed.items.value[0].value.enabled, false);
  assert.equal(exposed.dirtyCount.value, 0);

  // 48302 版本冲突保留用户输入并阻止重复提交，refreshAuthoritative 解除冲突
  nextUpdateBehavior = 'conflict';
  exposed.items.value[0].draftEnabled = true;
  await exposed.saveItem('commerce.fulfillment.vpn.sales_enabled');
  assert.equal(exposed.hasConflict.value, true);
  assert.equal(exposed.items.value[0].conflict, true);
  assert.equal(exposed.items.value[0].draftEnabled, true);

  await exposed.saveItem('commerce.fulfillment.vpn.sales_enabled');
  assert.equal(updateCalls.length, 2);

  serverSetting = { ...serverSetting, enabled: false, version: 3 };
  await exposed.refreshAuthoritative('commerce.fulfillment.vpn.sales_enabled');
  assert.equal(listCalls.at(-1), 'authoritative');
  assert.equal(exposed.hasConflict.value, false);
  assert.equal(exposed.items.value[0].value.version, 3);
  assert.equal(state.summaryState.value.lastSyncMode, 'authoritative');

  // M2：支付跳板卡模板严格门控 canViewPayment，移除 paymentSummary 依赖并直达 /commerce/payment-settings
  assert.match(template, /v-if="canViewPayment"/);
  assert.equal(template.includes('paymentSummary'), false);
  assert.match(template, /@click="goToPaymentSettings"/);

  // 只读权限阻断保存请求
  const { exposed: readOnlyExposed } = mountSfc(
    'src/views/commerce/components/commerce-sales-switches.vue',
    {
      '@/store/user': { useUserStore: () => userStore },
      '@/api/commerce/settings': makeSettingsApi(),
    },
    { props: { canEdit: false, canViewPayment: true } }
  );
  await new Promise(resolve => setTimeout(resolve, 0));
  readOnlyExposed.items.value[0].draftEnabled = true;
  await readOnlyExposed.saveAll();
  assert.equal(updateCalls.length, 2);
});

test('默认兑换须知支持快捷模板追加、2000 字拦截、留空兜底预览、lock_version 保存与 48205 冲突恢复', async () => {
  const warnings = [];
  const successes = [];
  const saveCalls = [];
  let serverPolicy = { default_exchange_notice: '已存平台须知', lock_version: '3' };
  let failConflict = false;

  const userStore = vue.reactive({
    tenantId: '000000',
    permission: {},
    isAdmin: false,
    userInfo: { userId: '10' },
    sessionGeneration: 'session-1',
  });
  const adminSupportReal = evaluate(read('src/views/commerce/adminSupport.ts'), {
    vue,
    '@/utils/feedback': createFeedbackStub(),
    '@/axios': { BladeBusinessError },
    '@/store/user': { useUserStore: () => userStore },
    '@/utils/permission': evaluate(read('src/utils/permission.ts')),
    '@/utils/session': {
      getAuthSession: () => ({ generation: 'session-1' }),
      isSessionCurrent: () => true,
    },
  });

  const { state, exposed } = mountSfc(
    'src/views/commerce/components/commerce-exchange-policy.vue',
    {
      'element-plus': {
        ElMessage: {
          warning: msg => warnings.push(msg),
          success: msg => successes.push(msg),
          error() {},
        },
      },
      '@/store/user': { useUserStore: () => userStore },
      '../adminSupport': adminSupportReal,
      '@/api/commerce/settings': {
        commerceSettings: {},
        getShopPolicy: async () => ({ ...serverPolicy }),
        saveShopPolicy: async payload => {
          saveCalls.push(JSON.parse(JSON.stringify(payload)));
          if (failConflict) {
            throw new BladeBusinessError(48205, 'version conflict');
          }
          serverPolicy = {
            default_exchange_notice: payload.default_exchange_notice,
            lock_version: String(Number(payload.lock_version) + 1),
          };
          return { ...serverPolicy };
        },
      },
    },
    { props: { canEdit: true }, runMounted: true }
  );

  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(exposed.savedNotice.value, '已存平台须知');
  assert.equal(exposed.lockVersion.value, '3');
  assert.equal(state.isUsingFallback.value, false);

  // 追加快捷条款模板
  exposed.appendTemplate('nonRefundable');
  exposed.appendTemplate('instantDelivery');
  assert.equal(exposed.policyDirty.value, true);
  assert.equal(state.draftLineCount.value, 3);
  assert.match(exposed.draftNotice.value, /虚拟商品及卡密类权益一经发放不支持退换/);

  // 2000 字上限拦截：不截断、不破坏已有草稿
  const nearLimit = 'x'.repeat(1990);
  exposed.draftNotice.value = nearLimit;
  exposed.appendTemplate('supportGuide');
  assert.equal(exposed.draftNotice.value, nearLimit);
  assert.equal(warnings.length, 1);

  // 清空触发系统兜底条款预览
  exposed.clearDraft();
  assert.equal(exposed.draftNotice.value, '');
  assert.equal(state.isUsingFallback.value, true);
  assert.equal(state.effectivePreviewText.value, t('commerce.shop.defaultNoticeFallback'));
  assert.ok(state.previewLines.value.length >= 3);

  // 正常保存并递增 lock_version
  exposed.draftNotice.value = '  新平台须知  ';
  await exposed.submitPolicy();
  assert.equal(saveCalls.length, 1);
  assert.deepEqual(saveCalls[0], { default_exchange_notice: '新平台须知', lock_version: '3' });
  assert.equal(exposed.lockVersion.value, '4');
  assert.equal(exposed.policyDirty.value, false);

  // 48205 冲突保留用户输入，重新 loadPolicy 解除冲突并更新版本
  failConflict = true;
  exposed.draftNotice.value = '并发修改内容';
  await exposed.submitPolicy();
  assert.equal(exposed.policyConflict.value, true);
  assert.equal(exposed.draftNotice.value, '并发修改内容');

  failConflict = false;
  serverPolicy = { default_exchange_notice: '他人已更新须知', lock_version: '5' };
  await exposed.loadPolicy();
  assert.equal(exposed.policyConflict.value, false);
  assert.equal(exposed.lockVersion.value, '5');
  assert.equal(exposed.savedNotice.value, '他人已更新须知');

  // 只读态禁止模板追加与提交
  const { exposed: readOnlyPolicy } = mountSfc(
    'src/views/commerce/components/commerce-exchange-policy.vue',
    {
      '@/store/user': { useUserStore: () => userStore },
      '../adminSupport': adminSupportReal,
      '@/api/commerce/settings': {
        commerceSettings: {},
        getShopPolicy: async () => ({ ...serverPolicy }),
        saveShopPolicy: async payload => saveCalls.push(payload),
      },
    },
    { props: { canEdit: false }, runMounted: true }
  );
  await new Promise(resolve => setTimeout(resolve, 0));
  readOnlyPolicy.appendTemplate('nonRefundable');
  await readOnlyPolicy.submitPolicy();
  assert.equal(readOnlyPolicy.draftNotice.value, '他人已更新须知');
  assert.equal(saveCalls.length, 2);
});

test('payment-configuration.vue 受控模式隐藏内层页签、向导与子面板联动并上报 Rail 汇总指标', async () => {
  const userStore = vue.reactive({
    tenantId: '000000',
    permission: {
      'commerce:payment:settings:view': true,
      'commerce:payment:settings:edit': true,
    },
    isAdmin: false,
    userInfo: { userId: '10' },
    sessionGeneration: 'session-1',
  });
  const paymentFixture = {
    enabled: false,
    revision: '7',
    encryption_ready: true,
    readiness_issues: [],
    addresses: {
      notify_origin: 'https://pay.example.com',
      return_url: 'https://shop.example.com/commerce/my-assets',
      revision: '2',
    },
    merchants: [
      {
        id: 'm1',
        channel: 'ALIPAY',
        merchant_ref: 'ali-1',
        app_ref: 'app-1',
        name: '支付宝主商户',
        enabled: true,
        revision: '1',
        credential_configured: true,
        gateway_url: '',
        credential_version: '1',
        wap_enabled: true,
      },
      {
        id: 'm2',
        channel: 'WECHAT',
        merchant_ref: 'wx-1',
        app_ref: 'app-2',
        name: '微信待配商户',
        enabled: false,
        revision: '1',
        credential_configured: false,
        gateway_url: '',
        credential_version: '0',
        wap_enabled: false,
      },
    ],
    bindings: [
      { method: 'ALIPAY', merchant_id: 'm1', enabled: true, revision: '1', sort: 1 },
      { method: 'WECHAT', merchant_id: 'm2', enabled: true, revision: '1', sort: 2 },
    ],
    packages: [
      {
        id: 'p1',
        name: '基础档',
        amount_fen: '1000',
        points: '1000',
        sort: 1,
        enabled: true,
        revision: '1',
        badge: '热门',
      },
      {
        id: 'p2',
        name: '停用档',
        amount_fen: '2000',
        points: '2200',
        sort: 2,
        enabled: false,
        revision: '1',
        badge: '',
      },
    ],
    custom_policy: {
      enabled: true,
      points_per_yuan: '100',
      min_amount_fen: '500',
      max_amount_fen: '50000',
      integer_yuan_only: true,
      apply_tier_bonus: true,
      quick_amounts_fen: ['1000', '5000'],
      revision: '3',
    },
  };

  const { state, emitted, exposed, template } = mountSfc(
    'src/views/commerce/components/payment-configuration.vue',
    {
      '@/store/user': { useUserStore: () => userStore },
      '@/api/commerce/payment': {
        getPaymentSettings: async () => paymentFixture,
        savePaymentSettings: async () => paymentFixture,
        savePaymentMerchant: async () => paymentFixture.merchants[0],
        testPaymentMerchant: async () => ({ healthy: true, latency_ms: 10, checks: [] }),
      },
    },
    { props: { activeTab: 'providers', hideTabs: true }, runMounted: true }
  );

  await new Promise(resolve => setTimeout(resolve, 0));

  // 支付配置面板移除不可达的 payment-tabs，保留向导与子面板切换及草稿保留（v-show）
  assert.doesNotMatch(template, /class="payment-tabs"/);
  assert.match(template, /v-if="currentTab === 'providers'"\s+class="launch-wizard"/);
  assert.match(template, /v-show="currentTab === 'routing'"/);
  assert.match(template, /@navigate-webhooks="selectTab\('webhooks'\)"/);
  assert.match(template, /@navigate-providers="selectTab\('providers'\)"/);

  // 校验 headerState 汇总指标（供 Settings Rail 与跳板卡展示）
  const latestHeader = emitted
    .filter(e => e.event === 'update:headerState')
    .map(e => e.args[0])
    .at(-1);
  assert.ok(latestHeader);
  assert.equal(latestHeader.hasSettings, true);
  assert.equal(latestHeader.enabled, false);
  assert.equal(latestHeader.revision, '7');
  assert.equal(latestHeader.merchantCount, 2);
  assert.equal(latestHeader.boundMethodCount, 1);
  assert.equal(latestHeader.totalMethodCount, 2);
  assert.equal(latestHeader.activePackageCount, 1);
  assert.equal(latestHeader.customRechargeEnabled, true);
  assert.equal(latestHeader.wizardDoneCount, 3);
  assert.equal(latestHeader.wizardTotalCount, 3);
  assert.equal(latestHeader.webhookReady, true);
  assert.equal(latestHeader.encryptionReady, true);

  // 向导步骤点击与子面板跳转驱动 update:activeTab
  state.handleWizardStepClick('CRYPTO_WEBHOOK');
  state.handleWizardStepClick('PAYMENT_METHOD');
  state.handleWizardStepClick('MERCHANT_CRED');
  state.selectTab('pricing');
  assert.deepEqual(
    emitted.filter(e => e.event === 'update:activeTab').map(e => e.args[0]),
    ['webhooks', 'routing', 'providers', 'pricing']
  );

  // 保留对外暴露方法与预览弹窗开关
  assert.equal(typeof exposed.load, 'function');
  assert.equal(typeof exposed.changeCheckoutAvailability, 'function');
  assert.equal(typeof exposed.openPreview, 'function');
  exposed.openPreview();
  assert.equal(state.previewDialogOpen.value, true);
});

test('CardImportDialog 上下文锁定模式零全量拉取、支持单多规格切换与 uncertain 防覆盖', async () => {
  let getProductsCalls = 0;
  let getProductCalls = 0;
  const previews = [];
  const imports = [];
  const successes = [];
  const warnings = [];
  let failImportOnce = true;

  const { state, emitted, exposed } = mountSfc(
    'src/views/commerce/components/card-import-dialog.vue',
    {
      'element-plus': {
        ElMessage: {
          warning: msg => warnings.push(msg),
          success: msg => successes.push(msg),
          error() {},
        },
      },
      '../adminSupport': {
        useCommerceAction: key => vue.ref(key === 'inventory:import'),
        useConfirmedAction: () => ({ busy: vue.ref(false) }),
        versionConflict: error => error?.code === 48205,
      },
      '@/api/commerce/catalog': {
        getProducts: async () => {
          getProductsCalls += 1;
          return { records: [], total: 0 };
        },
        getProduct: async () => {
          getProductCalls += 1;
          return { product: {}, skus: [] };
        },
      },
      '@/api/commerce/inventory': {
        previewCards: async input => {
          previews.push(JSON.parse(JSON.stringify(input)));
          return { ...accepted, count: input.contents.length };
        },
        importCards: async (input, digest, reqId) => {
          imports.push({ input: JSON.parse(JSON.stringify(input)), digest, reqId });
          if (failImportOnce) {
            failImportOnce = false;
            throw new Error('network timeout');
          }
          return {
            id: '9001',
            sku_id: input.sku_id,
            source_name: input.source_name,
            card_count: input.contents.length,
            create_time: '2026-12-03 08:00:00',
          };
        },
      },
    }
  );
  state.form.value = { validate: async () => true, clearValidate() {} };

  const singleProduct = {
    id: '301',
    name: '网易云黑胶月卡',
    code: 'NCM-MONTH',
    delivery_type: 'CARD',
  };
  const singleSku = [
    {
      id: '3001',
      product_id: '301',
      code: 'NCM-1M',
      name: '月卡兑换码',
      points_price: '200',
      status: 1,
      sort: 0,
      lock_version: '1',
      sale_revision: '1',
      product_asset_id: '',
      available_stock: '3',
    },
  ];

  // 单规格上下文锁定：即使无 catalog:view 权限也能直接锁定展示，且零 getProducts 调用
  exposed.openForProduct(singleProduct, singleSku);
  assert.equal(state.visible.value, true);
  assert.equal(state.isProductLocked.value, true);
  assert.equal(state.singleLockedSku.value?.id, '3001');
  assert.equal(state.draft.value.sku_id, '3001');
  assert.equal(state.dialogTitle.value, t('commerce.inventory.quickRestockTitle'));
  assert.equal(
    state.dialogSubtitle.value,
    t('commerce.inventory.quickRestockProductMeta', { name: '网易云黑胶月卡', code: 'NCM-MONTH' })
  );
  assert.equal(getProductsCalls, 0);
  assert.equal(getProductCalls, 0);

  // 空编码商品副标题优雅降级为商品名
  exposed.openForProduct(
    { id: '302', name: '无编码卡密', code: '', delivery_type: 'CARD' },
    singleSku
  );
  assert.equal(state.dialogSubtitle.value, '无编码卡密');

  // 多规格上下文锁定：默认优先首个启用规格，支持 initialSkuId 与切换规格时 invalidate()
  const multiProduct = {
    id: '401',
    name: 'Steam 充值卡',
    code: 'STEAM-CARD',
    delivery_type: 'CARD',
  };
  const multiSkus = [
    {
      id: '4001',
      product_id: '401',
      code: 'STEAM-30',
      name: '30 元面值',
      points_price: '300',
      status: 2,
      sort: 1,
      lock_version: '1',
      sale_revision: '1',
      product_asset_id: '',
      available_stock: '0',
    },
    {
      id: '4002',
      product_id: '401',
      code: 'STEAM-50',
      name: '50 元面值',
      points_price: '500',
      status: 1,
      sort: 2,
      lock_version: '1',
      sale_revision: '1',
      product_asset_id: '',
      available_stock: '12',
    },
    {
      id: '4003',
      product_id: '401',
      code: 'STEAM-100',
      name: '100 元面值',
      points_price: '1000',
      status: 1,
      sort: 3,
      lock_version: '1',
      sale_revision: '1',
      product_asset_id: '',
      available_stock: '4',
    },
  ];
  exposed.openForProduct(multiProduct, multiSkus);
  assert.equal(state.singleLockedSku.value, undefined);
  assert.equal(state.draft.value.sku_id, '4002');
  exposed.openForProduct(multiProduct, multiSkus, '4003');
  assert.equal(state.draft.value.sku_id, '4003');

  state.manualText.value = 'STEAM-AAA\nSTEAM-BBB';
  await state.runPreview();
  assert.equal(state.preview.value?.valid, true);
  assert.equal(previews.at(-1).sku_id, '4003');

  // 切换规格触发 invalidate，清除旧预检
  state.draft.value.sku_id = '4002';
  state.invalidate();
  assert.equal(state.preview.value, undefined);
  await state.runPreview();
  assert.equal(previews.at(-1).sku_id, '4002');

  // 提交超时进入 uncertain，禁止后续 openForProduct / openGlobal 覆盖待确认现场
  await state.confirmImport();
  assert.equal(exposed.uncertain.value, true);
  assert.equal(imports.length, 1);
  assert.equal(emitted.filter(e => e.event === 'update:uncertain').at(-1)?.args[0], true);

  // 关闭弹窗再被另一个商品/全局模式呼起时，必须保留原产品/规格/requestId
  state.visible.value = false;
  state.clearImport();
  exposed.openForProduct(singleProduct, singleSku);
  assert.equal(state.visible.value, true);
  assert.equal(state.lockedProduct.value?.id, '401');
  assert.equal(state.draft.value.sku_id, '4002');
  exposed.openGlobal('9999');
  assert.equal(state.lockedProduct.value?.id, '401');
  assert.equal(state.draft.value.sku_id, '4002');

  // 原请求幂等重试成功：复用原 requestId，清空锁定态并触发 imported + quickRestockSuccess
  await state.confirmImport();
  assert.equal(imports.length, 2);
  assert.deepEqual(imports[0], imports[1]);
  assert.equal(exposed.uncertain.value, false);
  assert.equal(state.visible.value, false);
  assert.equal(state.lockedProduct.value, null);
  assert.equal(getProductsCalls, 0);
  assert.equal(emitted.filter(e => e.event === 'update:uncertain').at(-1)?.args[0], false);
  const importedPayload = emitted.find(e => e.event === 'imported')?.args[0];
  assert.deepEqual(JSON.parse(JSON.stringify(importedPayload)), {
    productId: '401',
    skuId: '4002',
    batch: {
      id: '9001',
      sku_id: '4002',
      source_name: '12:00:00 批次补货',
      card_count: 2,
      create_time: '2026-12-03 08:00:00',
    },
  });
  assert.equal(
    successes.at(-1),
    t('commerce.inventory.quickRestockSuccess', { name: 'Steam 充值卡', count: 2 })
  );

  // 空规格告警拦截
  exposed.openForProduct(singleProduct, []);
  assert.equal(warnings.at(-1), t('commerce.inventory.quickRestockNoCardSku'));
});

test('inventory.vue 复用 CardImportDialog 保留路由 sku_id 预填、uncertain 同步与入库后双表刷新', async () => {
  const cardCalls = [];
  const batchCalls = [];
  const globalCalls = [];

  const { state } = mountSfc(
    'src/views/commerce/inventory.vue',
    {
      'vue-router': {
        useRouter: () => ({ push() {}, replace() {} }),
        useRoute: () => ({ query: { sku_id: '555' } }),
      },
      '@/api/commerce/inventory': {
        getInventorySkuOptions: async () => ({ records: [] }),
        getCards: async (current, size, query) => {
          cardCalls.push({ current, size, ...JSON.parse(JSON.stringify(query)) });
          return { records: [], total: 0 };
        },
        getCardBatches: async (current, size, query) => {
          batchCalls.push({ current, size, ...JSON.parse(JSON.stringify(query)) });
          return { records: [], total: 0 };
        },
        lookupCardByContent: async () => ({ records: [] }),
        setCardStatus: async () => ({}),
        batchSetCardStatus: async () => ({ succeeded_count: 0, skipped_count: 0, skipped_sold_count: 0, failed_count: 0 }),
        batchDeleteCards: async () => ({ succeeded_count: 0, skipped_count: 0, skipped_sold_count: 0, failed_count: 0 }),
        batchOperateCardsByScope: async () => ({ succeeded_count: 0, skipped_count: 0, skipped_sold_count: 0, failed_count: 0 }),
        transferCards: async () => ({ succeeded_count: 0, skipped_count: 0, skipped_sold_count: 0, failed_count: 0 }),
      },
    },
    { runMounted: true }
  );

  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(state.filters.value.sku_id, '555');
  assert.equal(cardCalls.at(-1)?.sku_id, '555');

  state.importDialogRef.value = {
    openGlobal: skuId => globalCalls.push(skuId),
  };
  state.openImport();
  assert.deepEqual(globalCalls, ['555']);

  const cardsBefore = cardCalls.length;
  const batchesBefore = batchCalls.length;
  await state.handleImported();
  assert.equal(cardCalls.length, cardsBefore + 1);
  assert.ok(batchCalls.length > batchesBefore);
});

test('product.vue 原地补卡密闭环与 FE-03 收敛项验证（缓存/懒加载/并发锁/预警刷新/重载清理）', async () => {
  const openForProductCalls = [];
  let resumeCalls = 0;
  const warnings = [];
  const listCalls = [];
  const getProductCalls = [];
  let alertCount = 2;
  let listRecords = [
    {
      id: 'p1',
      code: 'CARD-1',
      name: '腾讯月卡',
      delivery_type: 'CARD',
      status: 2,
      sku_count: 1,
      available_stock_total: '0',
      health_level: 'ERROR',
      lock_version: '1',
    },
    {
      id: 'p2',
      code: 'SVC-1',
      name: '自动服务',
      delivery_type: 'SERVICE',
      status: 2,
      sku_count: 1,
      health_level: 'OK',
      lock_version: '1',
    },
  ];
  let p1Stock = '0';
  let detailShouldFail = false;
  let resolveDeferredGetProduct;

  const userStore = vue.reactive({
    tenantId: '000000',
    permission: {},
    isAdmin: false,
    userInfo: { userId: '10' },
  });

  const { state, action } = view('product', {
    '@/store/user': { useUserStore: () => userStore },
    'element-plus': {
      ElMessage: {
        warning: msg => warnings.push(msg),
        success() {},
        error() {},
      },
      ElMessageBox: { confirm: async () => 'confirm' },
    },
    '@/api/commerce/fulfillment': {
      getFulfillmentProviders: async () => [],
      getFulfillmentVersions: emptyPage,
    },
    '@/api/commerce/catalog': {
      getCategories: async () => ({ records: [] }),
      getProducts: async (current, size, query) => {
        listCalls.push({ current, size, ...JSON.parse(JSON.stringify(query)) });
        return {
          records: listRecords,
          total: alertCount === 0 && query.alert_only ? 1 : listRecords.length,
          status_counts: {
            all: 2,
            published: 2,
            draft: 0,
            unpublished: 0,
            alert: alertCount,
            total_skus: 2,
          },
        };
      },
      getProduct: async id => {
        getProductCalls.push(id);
        if (detailShouldFail) {
          throw new Error('detail failed');
        }
        if (id === 'p-defer') {
          return new Promise(resolve => {
            resolveDeferredGetProduct = resolve;
          });
        }
        if (id === 'p-empty') {
          return {
            product: { id: 'p-empty', name: '空规格卡密', delivery_type: 'CARD' },
            skus: [],
          };
        }
        return {
          product: { id, code: 'CARD-1', name: '腾讯月卡', delivery_type: 'CARD' },
          skus: [
            {
              id: 'sku-1',
              product_id: id,
              code: 'QQ-1M',
              name: '月卡',
              points_price: '100',
              status: 1,
              sort: 0,
              lock_version: '2',
              sale_revision: '1',
              product_asset_id: '',
              available_stock: p1Stock,
            },
          ],
        };
      },
    },
  });

  state.cardImportDialogRef.value = {
    openForProduct: (product, skus, skuId) => openForProductCalls.push({ product, skus, skuId }),
    resumePending: () => {
      resumeCalls += 1;
    },
  };

  // 1. RowActions 仅对 CARD 且有导入权限展示「补卡密」
  assert.equal(state.productRowActions(listRecords[0])[0].key, 'restock');
  assert.notEqual(state.productRowActions(listRecords[1])[0].key, 'restock');
  action('inventory:import').value = false;
  assert.notEqual(state.productRowActions(listRecords[0])[0].key, 'restock');
  await state.handleQuickRestock(listRecords[0]);
  assert.equal(getProductCalls.length, 0);
  action('inventory:import').value = true;

  // 非 CARD 商品禁止触发补卡密
  await state.handleQuickRestock(listRecords[1]);
  assert.equal(getProductCalls.length, 0);

  // 2. 主表行未展开时按需调用 getProduct 并回填 expandedStates
  await state.handleQuickRestock(listRecords[0]);
  assert.deepEqual(getProductCalls, ['p1']);
  assert.equal(openForProductCalls.length, 1);
  assert.equal(openForProductCalls[0].product.id, 'p1');
  assert.equal(openForProductCalls[0].skus[0].id, 'sku-1');
  assert.equal(openForProductCalls[0].skuId, 'sku-1');
  assert.equal(state.expandedStates.p1.detail.skus.length, 1);

  // 3. 已缓存 expandedStates 时直接复用，零额外 getProduct 请求并带入指定 sku.id
  await state.handleQuickRestock(listRecords[0], { id: 'sku-1' });
  assert.equal(getProductCalls.length, 1);
  assert.equal(openForProductCalls.length, 2);
  assert.equal(openForProductCalls[1].skuId, 'sku-1');

  // 4. 空 SKU 提示并阻断弹窗
  await state.handleQuickRestock({ id: 'p-empty', name: '空规格卡密', delivery_type: 'CARD' });
  assert.equal(warnings.at(-1), t('commerce.inventory.quickRestockNoCardSku'));
  assert.equal(openForProductCalls.length, 2);

  // 5. uncertain 恢复态下禁止新开，直接 resumePending
  state.restockUncertain.value = true;
  await state.handleQuickRestock(listRecords[0]);
  assert.equal(resumeCalls, 1);
  assert.equal(openForProductCalls.length, 2);
  state.restockUncertain.value = false;

  // 6. 并发点击锁 + RowActions loading 反馈 + 租户切换自动取消旧请求
  const pendingPromise = state.handleQuickRestock({
    id: 'p-defer',
    name: '并发测试卡',
    delivery_type: 'CARD',
  });
  assert.equal(state.restockPreparingId.value, 'p-defer');
  assert.equal(
    state.productRowActions({ id: 'p-defer', delivery_type: 'CARD', sku_count: 1 })[0].loading,
    true
  );
  // 并发二次点击被防重入守卫拦截
  await state.handleQuickRestock({ id: 'p1', delivery_type: 'CARD' });
  assert.equal(openForProductCalls.length, 2);
  // 切换租户使在途请求失效并复位锁
  userStore.tenantId = '000001';
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(state.restockPreparingId.value, '');
  resolveDeferredGetProduct({
    product: { id: 'p-defer', name: '并发测试卡', delivery_type: 'CARD' },
    skus: [{ id: 's-def', available_stock: '1' }],
  });
  await pendingPromise;
  assert.equal(openForProductCalls.length, 2);

  // 7. 入库成功回调同步刷新主表库存、statusCounts.alert、已展开行明细，并支持预警页末页空集回退
  await state.loadExpandedDetail('p1', true);
  state.expandedRowKeys.value = ['p1'];
  await state.selectStatusTab('alert');
  state.page.value.currentPage = 2;
  p1Stock = '10';
  alertCount = 0;
  listRecords = [];
  const listBeforeImport = listCalls.length;
  const detailBeforeImport = getProductCalls.length;
  await state.handleCardImported({
    productId: 'p1',
    skuId: 'sku-1',
    batch: { id: 'b1', sku_id: 'sku-1', source_name: '手动录入', card_count: 10, create_time: '' },
  });
  assert.equal(state.expandedStates.p1.detail.skus[0].available_stock, '10');
  assert.equal(state.statusCounts.value?.alert, 0);
  assert.equal(state.page.value.currentPage, 1);
  assert.equal(listCalls.length, listBeforeImport + 2);
  assert.equal(getProductCalls.length, detailBeforeImport + 1);

  // 8. FE-03 打磨项验证：reload 清理折叠缓存并刷新已展开行；handleReloadExpandSku 失败时不误清冲突；展开列 fixed="right"
  state.expandedStates.collapsedOld = {
    loading: false,
    failed: false,
    detail: { product: {}, skus: [] },
  };
  state.expandedRowKeys.value = ['p1'];
  const detailBeforeReload = getProductCalls.length;
  await state.reload();
  assert.equal(Object.hasOwn(state.expandedStates, 'collapsedOld'), false);
  assert.equal(getProductCalls.length, detailBeforeReload + 1);

  state.skuPriceConflict['sku-1'] = true;
  detailShouldFail = true;
  await state.handleReloadExpandSku({ id: 'p1' }, { id: 'sku-1' });
  assert.equal(state.expandedStates.p1.failed, true);
  assert.equal(state.skuPriceConflict['sku-1'], true);
  detailShouldFail = false;
  await state.handleReloadExpandSku({ id: 'p1' }, { id: 'sku-1' });
  assert.equal(state.skuPriceConflict['sku-1'], false);

  const expandTemplate = read('src/views/commerce/components/product-sku-expand.vue');
  assert.match(
    expandTemplate,
    /<el-table-column\s+v-if="hasAnySkuAction"\s+:label="t\('common\.actions'\)"\s+width="104"\s+fixed="right"\s+align="center"/
  );
  const summarySection = expandTemplate.slice(
    expandTemplate.indexOf('commerce.product.skuDeliverySummary'),
    expandTemplate.indexOf('common.status')
  );
  assert.equal(summarySection.includes('<el-button'), false);
  assert.equal(summarySection.includes('quick-restock'), false);

  const healthCellTemplate = read('src/views/commerce/components/product-health-cell.vue');
  assert.equal(healthCellTemplate.includes('<el-button'), false);
  assert.equal(healthCellTemplate.includes('quick-restock'), false);
  assert.equal(healthCellTemplate.includes('<el-tag'), false);
  assert.match(healthCellTemplate, /<status-tag\s+variant="category"\s+:label="deliveryLabel"\s*\/>/);
  assert.match(
    healthCellTemplate,
    /<status-tag\s+:tone="health\.tagType"\s+:label="health\.label"\s*\/>/
  );

  // REQ-2026-054：买家流水分类中性化与订单链接/次动作降噪回归
  const ledgerSource = read('src/views/commerce/components/ledger.vue');
  assert.equal(ledgerSource.includes('<el-tag'), false);
  assert.match(ledgerSource, /variant="row\.source_type === 'REFUND_HOLD' \? 'soft' : 'category'"/);
  const assetSource = read('src/views/commerce/components/asset.vue');
  assert.match(assetSource, /variant="targetEntry\.source_type === 'REFUND_HOLD' \? 'soft' : 'category'"/);
  const ordersListDenoiseSource = read('src/views/commerce/components/orders-list.vue');
  assert.match(ordersListDenoiseSource, /order-no-link--quiet/);
  assert.match(ordersListDenoiseSource, /orders-row-actions--personal/);

  const { state: cardExpandState } = view(
    'product-sku-expand',
    {},
    {},
    {
      product: { id: 'p1', delivery_type: 'CARD' },
      skus: [],
      canEdit: true,
      canBind: false,
      canImport: true,
      canViewInventory: true,
    }
  );
  assert.equal(cardExpandState.hasAnySkuAction.value, true);
  assert.deepEqual(
    JSON.parse(JSON.stringify(cardExpandState.skuRowActions({ id: 's1' }).map(item => item.key))),
    ['restock', 'view-inventory']
  );

  const { state: readonlyCardExpandState } = view(
    'product-sku-expand',
    {},
    {},
    {
      product: { id: 'p1', delivery_type: 'CARD' },
      skus: [],
      canEdit: false,
      canBind: false,
      canImport: false,
      canViewInventory: false,
    }
  );
  assert.equal(readonlyCardExpandState.hasAnySkuAction.value, false);
});

test('FE-05 product.vue 统一入口收口与老旧 FormDialog / SkuDrawerContent / 抽屉编辑器退役', () => {
  const pushed = [];
  const { state } = view('product', {
    'vue-router': {
      useRoute: () => ({ path: '/commerce/catalog', query: {} }),
      useRouter: () => ({
        push: loc => pushed.push(loc),
        replace() {},
      }),
    },
    '@/api/commerce/catalog': {
      getCategories: async () => ({ records: [] }),
      getProducts: emptyPage,
      getProduct: async () => ({ product: {}, skus: [] }),
    },
  });

  state.openProduct();
  assert.equal(state.oneStopProductId.value, '');
  assert.equal(pushed.at(-1).path, '/commerce/catalog');
  assert.equal(pushed.at(-1).query.view, 'create');

  state.openProduct({ id: 'p-single', sku_count: 1 });
  assert.equal(state.oneStopProductId.value, 'p-single');
  assert.equal(pushed.at(-1).query.view, 'editor');
  assert.equal(pushed.at(-1).query.id, 'p-single');
  assert.equal(pushed.at(-1).query.focus, undefined);

  state.openProduct({ id: 'p-multi', sku_count: 4 });
  assert.equal(state.oneStopProductId.value, 'p-multi');
  assert.equal(pushed.at(-1).query.view, 'editor');
  assert.equal(pushed.at(-1).query.id, 'p-multi');

  state.openOneStopEdit('p-multi', 'skus', 'add-sku', 'sku-2');
  assert.equal(state.oneStopProductId.value, 'p-multi');
  assert.equal(pushed.at(-1).query.view, 'editor');
  assert.equal(pushed.at(-1).query.id, 'p-multi');
  assert.equal(pushed.at(-1).query.focus, 'skus');
  assert.equal(pushed.at(-1).query.action, 'add-sku');
  assert.equal(pushed.at(-1).query.skuId, 'sku-2');

  assert.equal(existsSync('src/views/commerce/components/sku-drawer-content.vue'), false);
  const productSource = read('src/views/commerce/components/product.vue');
  assert.equal(productSource.includes('sku-drawer-content'), false);
  assert.equal(productSource.includes('SkuDrawerContent'), false);
  assert.equal(productSource.includes('product-editor-drawer'), false);
  assert.equal(productSource.includes('openLegacyProductForm'), false);
  assert.equal(productSource.includes('<form-dialog'), false);
  assert.equal(productSource.includes('<detail-drawer'), false);
  assert.match(
    productSource,
    /@add-sku="product => openOneStopEdit\(product\.id, 'skus', 'add-sku'\)"/
  );
  assert.match(productSource, /@open-workbench="id => openOneStopEdit\(id, 'skus'\)"/);
  assert.match(
    productSource,
    /@edit-sku="\(product, sku\) => openOneStopEdit\(product\.id, 'skus', undefined, sku\.id\)"/
  );
  assert.match(
    productSource,
    /@bind-file="\s*\(product, sku\) => openOneStopEdit\(product\.id, 'skus', undefined, sku\.id\)\s*"/
  );
});

test('FE-05 工作台单/多规格切换、上限与删除保护、FILE 资产区分与权限隔离', async () => {
  const warnings = [];
  const errors = [];
  const savedPayloads = [];
  let failWith48216 = false;
  let mockDetail = {
    product: {
      id: '101',
      lock_version: '3',
      category_id: '10',
      code: 'FILE-PROD',
      name: '私有资料包',
      delivery_type: 'FILE',
      status: 2,
      sort: 1,
      highlights: ['即时下载'],
      notice_mode: 'default',
      exchange_notice: '',
      redeem_url: '',
      usage_guide: '1. 点击下载',
    },
    skus: [
      {
        id: '201',
        product_id: '101',
        lock_version: '4',
        code: 'SKU-STD',
        name: '标准版',
        points_price: '120',
        status: 1,
        sort: 0,
        product_asset_id: '9001',
        product_asset_name: 'manual-v1.pdf',
        available_stock: '0',
      },
      {
        id: '202',
        product_id: '101',
        lock_version: '5',
        code: 'SKU-PRO',
        name: '专业版',
        points_price: '240',
        status: 1,
        sort: 1,
        product_asset_id: '9002',
        product_asset_name: 'manual-pro.pdf',
        available_stock: '0',
      },
    ],
  };

  const makeDrawer = (extraProps = {}) =>
    mountSfc(
      'src/views/commerce/components/product-editor-drawer.vue',
      {
        'element-plus': {
          ElMessage: {
            warning: msg => warnings.push(msg),
            success() {},
            error: msg => errors.push(msg),
          },
        },
        '@/api/commerce/catalog': {
          getProduct: async () => JSON.parse(JSON.stringify(mockDetail)),
          saveProductOneStop: async payload => {
            savedPayloads.push(JSON.parse(JSON.stringify(payload)));
            if (failWith48216) {
              throw new BladeBusinessError(48216, '存在业务引用，不能删除');
            }
            return { id: payload.id || '999', lock_version: '4' };
          },
          uploadProductCover: async () => ({ attach_id: '', cover_url: '' }),
        },
      },
      {
        props: {
          modelValue: true,
          productId: '101',
          categories: [
            { id: '10', parent_id: '0', name: '电子资料', sort: 0, status: 1, lock_version: '1' },
          ],
          canEdit: true,
          canPublish: true,
          canDelete: true,
          canBind: false,
          canImport: false,
          ...extraProps,
        },
      }
    );

  // 1. FILE 商品在无 canBind 权限时，回显 product_asset_name 且保存不透传 attach_id（不把 product_asset_id 当 attach_id）
  const noBindDrawer = makeDrawer({ canBind: false });
  await noBindDrawer.exposed.loadEditorData();
  assert.equal(noBindDrawer.exposed.multiSkuEnabled.value, true);
  assert.equal(noBindDrawer.exposed.draft.value.skus[0].original_asset_id, '9001');
  assert.equal(noBindDrawer.exposed.draft.value.skus[0].file_name, 'manual-v1.pdf');
  assert.equal(noBindDrawer.exposed.draft.value.skus[0].attach_id, '');
  assert.equal(noBindDrawer.exposed.readiness.value.readyToPublish, true);

  // 多规格下关闭开关被阻断，保持 multiSkuEnabled === true
  noBindDrawer.exposed.handleToggleMultiSku(false);
  assert.equal(noBindDrawer.exposed.multiSkuEnabled.value, true);
  assert.equal(warnings.at(-1), t('commerce.product.multiSkuCollapseBlocked', { count: 2 }));

  // 移除既有 SKU 记录 removed_skus，48216 失败后保留草稿与 removedSkus
  failWith48216 = true;
  noBindDrawer.exposed.removeSkuAt(1);
  assert.equal(noBindDrawer.exposed.draft.value.skus.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(noBindDrawer.exposed.removedSkus.value)), [
    { id: '202', lock_version: '5' },
  ]);
  await noBindDrawer.exposed.submitOneStop(true);
  assert.equal(errors.at(-1), '存在业务引用，不能删除');
  assert.equal(noBindDrawer.exposed.removedSkus.value.length, 1);
  assert.equal(savedPayloads[0].publish, true);
  assert.equal(Object.hasOwn(savedPayloads[0].skus[0], 'attach_id'), false);

  // 现在仅剩 1 条 SKU，允许切回单规格视角
  failWith48216 = false;
  noBindDrawer.exposed.handleToggleMultiSku(false);
  assert.equal(noBindDrawer.exposed.multiSkuEnabled.value, false);
  await noBindDrawer.exposed.submitOneStop(true);
  assert.deepEqual(savedPayloads[1].removed_skus, [{ id: '202', lock_version: '5' }]);

  // 2. 新建单规格 -> 开启多规格自动追加第 2 条 SKU -> 上限 100 守卫 + CARD 首批卡密按 canImport 隔离
  const createDrawer = makeDrawer({
    productId: '',
    canBind: true,
    canImport: true,
    initialFocus: 'skus',
    initialAction: 'add-sku',
  });
  await createDrawer.exposed.loadEditorData();
  assert.equal(createDrawer.exposed.multiSkuEnabled.value, true);
  assert.equal(createDrawer.exposed.draft.value.skus.length, 2);
  assert.equal(createDrawer.exposed.activeAnchor.value, 'skus');
  createDrawer.exposed.draft.value.category_id = '10';
  createDrawer.exposed.draft.value.name = '多规格卡密';
  createDrawer.exposed.draft.value.skus[0].points_price = '50';
  createDrawer.exposed.draft.value.skus[0].initial_cards_text = 'CODE-1\nCODE-1\nCODE-2';
  createDrawer.exposed.draft.value.skus[1].name = '季卡';
  createDrawer.exposed.draft.value.skus[1].points_price = '130';
  await createDrawer.exposed.submitOneStop(false);
  const created = savedPayloads.at(-1);
  assert.equal(created.publish, false);
  assert.equal(created.skus.length, 2);
  assert.deepEqual(created.skus[0].initial_cards, ['CODE-1', 'CODE-2']);
  assert.equal(Object.hasOwn(created, 'removed_skus'), false);

  for (let i = 2; i < 100; i += 1) {
    createDrawer.exposed.addSku();
  }
  assert.equal(createDrawer.exposed.draft.value.skus.length, 100);
  createDrawer.exposed.addSku();
  assert.equal(createDrawer.exposed.draft.value.skus.length, 100);
  assert.equal(warnings.at(-1), t('commerce.product.skuLimitReached'));

  // 3. 已上架商品在无 canPublish 时自动进入只读态，无 canDelete 时禁止删除既有 SKU
  const restrictedDrawer = makeDrawer({ canPublish: false, canDelete: false });
  await restrictedDrawer.exposed.loadEditorData();
  assert.equal(restrictedDrawer.exposed.isFormReadOnly.value, true);
  const beforeLen = restrictedDrawer.exposed.draft.value.skus.length;
  restrictedDrawer.exposed.removeSkuAt(0);
  assert.equal(restrictedDrawer.exposed.draft.value.skus.length, beforeLen);

  // 4. 模板规范检查：saveAndKeepPublishedBtn 与无原始 el-drawer
  const drawerSource = read('src/views/commerce/components/product-editor-drawer.vue');
  assert.match(drawerSource, /saveAndKeepPublishedBtn/);
  assert.equal(drawerSource.includes('<el-drawer'), false);
});

test('FE-05 product-buyer-preview 多规格胶囊切换与上架就绪度自检清单渲染', () => {
  const readiness = catalogPresentation.evaluateWorkbenchReadiness({
    name: '企业版会员',
    category_id: '10',
    delivery_type: 'CARD',
    skus: [
      { name: '月卡', points_price: '100', status: 1, available_stock: '8' },
      { name: '年卡', points_price: '880', status: 1, available_stock: '2' },
    ],
  });
  const { exposed, template } = mountSfc(
    'src/views/commerce/components/product-buyer-preview.vue',
    {},
    {
      props: {
        name: '企业版会员',
        categoryName: '会员权益',
        deliveryType: 'CARD',
        coverUrl: '',
        pointsPrice: '100',
        description: '测试说明',
        highlights: ['秒级发货'],
        usageGuide: '1. 复制兑换',
        redeemUrl: 'https://redeem.example.com',
        noticeMode: 'default',
        exchangeNotice: '',
        defaultNotice: '平台默认须知',
        initialCardsCount: 0,
        skus: [
          { key: 'sku-1', name: '月卡', pointsPrice: '100', status: 1, existingStock: '8' },
          { key: 'sku-2', name: '年卡', pointsPrice: '880', status: 1, existingStock: '2' },
        ],
        readiness,
      },
    }
  );

  assert.equal(exposed.hasMultiSkus.value, true);
  assert.equal(exposed.selectedSkuKey.value, 'sku-1');
  assert.equal(exposed.activeSku.value?.pointsPrice, '100');

  exposed.selectSku('sku-2');
  assert.equal(exposed.selectedSkuKey.value, 'sku-2');
  assert.equal(exposed.activeSku.value?.pointsPrice, '880');
  assert.equal(exposed.activeSku.value?.existingStock, '2');

  assert.match(template, /previewSkuSelectorLabel/);
  assert.doesNotMatch(template, /preview-modal__sku-pills/);
  assert.match(template, /readinessTitle/);
  assert.match(template, /readinessFooterReady/);
  assert.match(template, /readinessFooterPending/);
});

test('FE-02 状态分栏 Tabs 切换、catalog.vue KPI 预警跳板联动与切换清理', async () => {
  const listCalls = [];
  const countsPayload = {
    all: 5,
    published: 2,
    draft: 1,
    unpublished: 2,
    alert: 3,
    total_skus: 9,
  };
  const { state } = view('product', {
    '@/api/commerce/catalog': {
      getCategories: async () => ({ records: [] }),
      getProducts: async (current, size, query) => {
        listCalls.push({ current, size, ...JSON.parse(JSON.stringify(query)) });
        return {
          records: [
            { id: 'p1', name: '商品1', delivery_type: 'CARD', status: 2, lock_version: '1' },
          ],
          total: 1,
          status_counts: countsPayload,
        };
      },
      getProduct: async () => ({ product: {}, skus: [] }),
    },
  });

  state.selectedRows.value = [{ id: 'p1', name: '商品1', lock_version: '1' }];
  state.batchFailureSummary.value = { title: '旧失败', items: [{ id: 'p1', text: '旧错误' }] };

  await state.selectStatusTab('2');
  assert.equal(listCalls.at(-1).status, 2);
  assert.equal(listCalls.at(-1).alert_only, false);
  assert.equal(state.selectedRows.value.length, 0);
  assert.equal(state.batchFailureSummary.value, null);
  assert.deepEqual(JSON.parse(JSON.stringify(state.statusCounts.value)), countsPayload);

  await state.selectStatusTab('1');
  assert.equal(listCalls.at(-1).status, 1);
  assert.equal(listCalls.at(-1).alert_only, false);

  await state.selectStatusTab('3');
  assert.equal(listCalls.at(-1).status, 3);
  assert.equal(listCalls.at(-1).alert_only, false);

  await state.selectStatusTab('alert');
  assert.equal(listCalls.at(-1).status, 0);
  assert.equal(listCalls.at(-1).alert_only, true);

  await state.selectStatusTab('all');
  assert.equal(listCalls.at(-1).status, 0);
  assert.equal(listCalls.at(-1).alert_only, false);

  // catalog.vue KPI 接收与预警按钮跳转联动
  const catalogMounted = mountSfc('src/views/commerce/catalog.vue', {
    '@element-plus/icons-vue': { Refresh: {} },
    './adminSupport': {
      useCommerceAction: () => vue.ref(true),
      useConfirmedAction: () => ({ busy: vue.ref(false) }),
      versionConflict: () => false,
    },
  });
  const jumpedTabs = [];
  catalogMounted.state.productStatusCounts.value = countsPayload;
  catalogMounted.state.productRef.value = {
    selectStatusTab: tab => jumpedTabs.push(tab),
  };
  catalogMounted.state.handleJumpToAlert();
  assert.deepEqual(jumpedTabs, ['alert']);
  assert.match(
    catalogMounted.template,
    /@update:status-counts="val => \(productStatusCounts = val\)"/
  );
  assert.match(catalogMounted.template, /@click="handleJumpToAlert"/);
  assert.match(catalogMounted.template, /:disabled="currentBusy"/);
});

test('FE-02 防抖搜索 300ms、Enter/Clear 去重、交付胶囊、4 模排序与类目重置', async () => {
  const listCalls = [];
  let timerSeq = 0;
  const timers = new Map();
  const fakeSetTimeout = (fn, delay) => {
    const id = ++timerSeq;
    timers.set(id, { fn, delay });
    return id;
  };
  const fakeClearTimeout = id => {
    timers.delete(id);
  };

  const { state } = view(
    'product',
    {
      '@/api/commerce/catalog': {
        getCategories: async () => ({
          records: [
            { id: 'c1', parent_id: '0', name: '会员卡', status: 1, sort: 0, lock_version: '1' },
          ],
        }),
        getProducts: async (current, size, query) => {
          listCalls.push({ current, size, ...JSON.parse(JSON.stringify(query)) });
          return { records: [], total: 0 };
        },
        getProduct: async () => ({ product: {}, skus: [] }),
      },
    },
    {
      setTimeout: fakeSetTimeout,
      clearTimeout: fakeClearTimeout,
      queueMicrotask,
    }
  );

  // 1. 300ms 防抖合并
  state.filters.value.keyword = '  vip  ';
  state.handleKeywordInput('  v  ');
  state.handleKeywordInput('  vip  ');
  assert.equal(listCalls.length, 0);
  assert.equal(timers.size, 1);
  const [[onlyTimerId, onlyTimer]] = [...timers.entries()];
  assert.equal(onlyTimer.delay, 300);
  timers.delete(onlyTimerId);
  onlyTimer.fn();
  await Promise.resolve();
  assert.equal(listCalls.length, 1);
  assert.equal(listCalls[0].keyword, 'vip');

  // 2. Enter 立即搜索并取消待执行定时器
  state.filters.value.keyword = 'card';
  state.handleKeywordInput('card');
  assert.equal(timers.size, 1);
  state.handleKeywordImmediate();
  assert.equal(timers.size, 0);
  await Promise.resolve();
  assert.equal(listCalls.length, 2);
  assert.equal(listCalls[1].keyword, 'card');

  // 3. @clear 与紧随其后的 @input('') 去重，仅发送 1 次请求
  state.filters.value.keyword = '';
  state.handleKeywordClear();
  state.handleKeywordInput('');
  assert.equal(timers.size, 0);
  assert.equal(listCalls.length, 3);
  assert.equal(listCalls[2].keyword, '');

  // 4. 交付类型分段胶囊（同值不重复发请求）
  state.selectDeliveryType('CARD');
  state.selectDeliveryType('CARD');
  state.selectDeliveryType('SERVICE');
  state.selectDeliveryType('FILE');
  state.selectDeliveryType('');
  assert.deepEqual(
    listCalls.slice(3).map(item => item.delivery_type),
    ['CARD', 'SERVICE', 'FILE', '']
  );

  // 5. 4 模排序与类目筛选 / 重置
  for (const sortMode of ['', 'price_asc', 'price_desc', 'stock_asc']) {
    state.filters.value.sort_by = sortMode;
    await state.runSearch();
  }
  assert.deepEqual(
    listCalls.slice(7, 11).map(item => item.sort_by),
    ['', 'price_asc', 'price_desc', 'stock_asc']
  );

  await state.selectCategory('c1');
  assert.equal(listCalls.at(-1).category_id, 'c1');
  assert.equal(listCalls.at(-1).include_descendants, true);
  await state.toggleIncludeDescendants(false);
  assert.equal(listCalls.at(-1).include_descendants, false);

  await state.resetFilters();
  assert.equal(state.statusTab.value, 'all');
  assert.equal(state.filters.value.category_id, '');
  assert.equal(state.filters.value.delivery_type, '');
  assert.equal(state.filters.value.sort_by, '');
  assert.equal(state.filters.value.alert_only, false);
  assert.equal(state.filters.value.include_descendants, true);
});

test('FE-02 批量上下架/改类目/删除、局部失败重选与 batchBusy 并发守卫', async () => {
  const warnings = [];
  const statusCalls = [];
  const moveCalls = [];
  const removeCalls = [];
  let confirmShouldReject = false;
  let nextStatusResult = {
    succeeded_count: 1,
    failed_count: 0,
    succeeded_ids: ['p1'],
    failures: [],
  };
  let nextRemoveShouldThrow = false;
  let refreshedP2LockVersion = '1';
  let currentListCalls = 0;

  const { state, action } = view('product', {
    'element-plus': {
      ElMessage: {
        warning: msg => warnings.push(msg),
        success() {},
        error() {},
      },
      ElMessageBox: {
        confirm: async () => {
          if (confirmShouldReject) throw new Error('cancel');
          return 'confirm';
        },
      },
    },
    '@/api/commerce/catalog': {
      getCategories: async () => ({
        records: [
          { id: 'c2', parent_id: '0', name: '新分类', status: 1, sort: 0, lock_version: '1' },
        ],
      }),
      getProducts: async () => {
        currentListCalls += 1;
        return {
          records: [
            { id: 'p1', name: '商品A', lock_version: '2', status: 2, delivery_type: 'CARD' },
            {
              id: 'p2',
              name: '自动服务',
              lock_version: refreshedP2LockVersion,
              status: 1,
              delivery_type: 'SERVICE',
            },
          ],
          total: 2,
        };
      },
      getProduct: async () => ({ product: {}, skus: [] }),
      batchSetProductStatus: async (status, items) => {
        statusCalls.push({ status, items });
        return nextStatusResult;
      },
      batchMoveProductCategory: async (categoryId, items) => {
        moveCalls.push({ categoryId, items });
        return {
          succeeded_count: items.length,
          failed_count: 0,
          succeeded_ids: items.map(i => i.id),
          failures: [],
        };
      },
      batchRemoveProducts: async items => {
        removeCalls.push(items);
        if (nextRemoveShouldThrow) throw new Error('network error');
        return {
          succeeded_count: items.length,
          failed_count: 0,
          succeeded_ids: items.map(i => i.id),
          failures: [],
        };
      },
    },
  });

  const clearedCount = { value: 0 };
  const toggledRows = [];
  state.tableRef.value = {
    clearSelection: () => {
      clearedCount.value += 1;
    },
    toggleRowSelection: (row, selected) => {
      toggledRows.push({ id: row.id, lock_version: row.lock_version, selected });
    },
  };
  await state.loadCategories();

  // 1. 取消确认不发请求
  state.selectedRows.value = [{ id: 'p1', name: '商品A', lock_version: '1' }];
  confirmShouldReject = true;
  await state.executeBatchStatus(2);
  assert.equal(statusCalls.length, 0);
  confirmShouldReject = false;

  // 2. 超 50 条拦截
  state.selectedRows.value = Array.from({ length: 51 }, (_, i) => ({
    id: `p-${i}`,
    name: `商品${i}`,
    lock_version: '1',
  }));
  await state.executeBatchStatus(2);
  assert.equal(statusCalls.length, 0);
  assert.equal(warnings.at(-1), t('commerce.product.batchLimitWarning'));

  // 3. 无发布权限阻断批量上下架
  state.selectedRows.value = [{ id: 'p1', name: '商品A', lock_version: '1' }];
  action('catalog:publish').value = false;
  await state.executeBatchStatus(2);
  assert.equal(statusCalls.length, 0);
  action('catalog:publish').value = true;

  // 4. batchBusy 期间阻断 runSearch / reload，且模板保护多选与分页
  state.batchBusy.value = true;
  const listBeforeBusy = currentListCalls;
  state.runSearch();
  state.reload();
  assert.equal(currentListCalls, listBeforeBusy);
  state.batchBusy.value = false;

  const productTemplate = read('src/views/commerce/components/product.vue');
  assert.match(productTemplate, /:selectable="\(\) => !batchBusy"/);
  assert.match(productTemplate, /:disabled="loading \|\| batchBusy"/);

  // 5. 部分失败：展示失败明细并仅重选刷新了 lock_version 的失败行
  state.selectedRows.value = [
    { id: 'p1', name: '商品A', lock_version: '1' },
    { id: 'p2', name: '自动服务', lock_version: '1' },
  ];
  refreshedP2LockVersion = '9';
  nextStatusResult = {
    succeeded_count: 1,
    failed_count: 1,
    succeeded_ids: ['p1'],
    failures: [{ id: 'p2', code: 48205, message: '版本冲突' }],
  };
  await state.executeBatchStatus(2);
  assert.equal(statusCalls.length, 1);
  assert.equal(state.batchFailureSummary.value?.items.length, 1);
  assert.match(state.batchFailureSummary.value.items[0].text, /自动服务/);
  assert.match(state.batchFailureSummary.value.items[0].text, /版本冲突/);
  assert.deepEqual(
    state.selectedRows.value.map(r => ({ id: r.id, lock_version: r.lock_version })),
    [{ id: 'p2', lock_version: '9' }]
  );
  assert.deepEqual(toggledRows.at(-1), { id: 'p2', lock_version: '9', selected: true });

  // 6. 批量迁移类目
  state.openBatchMoveDialog();
  assert.equal(state.moveCategoryVisible.value, true);
  state.moveTargetCategoryId.value = 'c2';
  await state.executeBatchMoveCategory();
  assert.equal(moveCalls.length, 1);
  assert.equal(moveCalls[0].categoryId, 'c2');
  assert.equal(state.moveCategoryVisible.value, false);

  // 7. 批量删除同步清理已展开行，网络异常时保留选择与恢复 batchBusy
  state.expandedRowKeys.value = ['p1', 'p2'];
  state.expandedStates.p1 = { loading: false, failed: false, detail: { product: {}, skus: [] } };
  state.selectedRows.value = [{ id: 'p1', name: '商品A', lock_version: '2' }];
  await state.executeBatchDelete();
  assert.equal(removeCalls.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(state.expandedRowKeys.value)), ['p2']);
  assert.equal(Object.hasOwn(state.expandedStates, 'p1'), false);

  state.selectedRows.value = [{ id: 'p2', name: '自动服务', lock_version: '9' }];
  nextRemoveShouldThrow = true;
  await state.executeBatchDelete();
  assert.equal(state.batchBusy.value, false);
  assert.equal(state.selectedRows.value.length, 1);
  assert.equal(state.selectedRows.value[0].id, 'p2');
});

test('FE-03 product-inline-price 组件与 product.vue 主表/展开行改价及 48205 冲突恢复', async () => {
  // Part A: product-inline-price.vue 组件交互
  const inlineProps = vue.reactive({
    pointsPrice: '100',
    editable: true,
    disabled: false,
    saving: false,
    conflict: false,
    saveSeq: 0,
    reloadSeq: 0,
    size: 'small',
  });
  const inlineMounted = mountSfc(
    'src/views/commerce/components/product-inline-price.vue',
    {
      '@element-plus/icons-vue': { Check: {}, Close: {}, Edit: {} },
    },
    { props: inlineProps }
  );

  await inlineMounted.state.startEdit();
  assert.equal(inlineMounted.state.editing.value, true);
  assert.equal(inlineMounted.state.draft.value, '1');

  // 非正金额拦截
  inlineMounted.state.draft.value = '0';
  inlineMounted.state.confirmEdit();
  assert.ok(inlineMounted.state.validationError.value.length > 0);
  assert.equal(inlineMounted.emitted.filter(e => e.event === 'save').length, 0);

  // 未变更且无冲突直接收起
  inlineMounted.state.draft.value = '1.00';
  inlineMounted.state.confirmEdit();
  assert.equal(inlineMounted.state.editing.value, false);
  assert.equal(inlineMounted.emitted.filter(e => e.event === 'save').length, 0);

  // 有效改价（元转分）发出 save 并在 saveSeq 递增后收起
  await inlineMounted.state.startEdit();
  inlineMounted.state.draft.value = '2.50';
  inlineMounted.state.confirmEdit();
  assert.deepEqual(
    inlineMounted.emitted.filter(e => e.event === 'save').map(e => e.args),
    [['250']]
  );
  assert.equal(inlineMounted.state.editing.value, true);
  inlineProps.saveSeq += 1;
  await vue.nextTick();
  assert.equal(inlineMounted.state.editing.value, false);

  // Esc 取消与冲突重载后保留编辑态并重置草稿
  await inlineMounted.state.startEdit();
  inlineMounted.state.cancelEdit();
  assert.equal(inlineMounted.state.editing.value, false);

  await inlineMounted.state.startEdit();
  inlineMounted.state.draft.value = '3.00';
  inlineProps.conflict = true;
  inlineProps.pointsPrice = '180';
  inlineProps.reloadSeq += 1;
  await vue.nextTick();
  assert.equal(inlineMounted.state.editing.value, true);
  assert.equal(inlineMounted.state.draft.value, '1.8');
  assert.equal(inlineMounted.state.validationError.value, '');

  // editable 变为 false 时自动收起
  inlineProps.editable = false;
  await vue.nextTick();
  assert.equal(inlineMounted.state.editing.value, false);

  // Part B: product.vue 主表与展开行行内改价及 CAS 冲突
  const saveSkuCalls = [];
  const getProductCalls = [];
  let should48205 = false;
  let svcVersionLock = '4';

  const { state } = view('product', {
    'element-plus': {
      ElMessage: { warning() {}, success() {}, error() {} },
      ElMessageBox: { confirm: async () => 'confirm' },
    },
    '@/api/commerce/catalog': {
      getCategories: async () => ({ records: [] }),
      getProducts: emptyPage,
      getProduct: async id => {
        getProductCalls.push(id);
        return {
          product: { id, name: 'VPN 月卡服务', delivery_type: 'SERVICE', status: 2, sku_count: 1 },
          skus: [
            {
              id: 'sku-svc-1',
              product_id: id,
              code: 'VPN-1M',
              name: '1个月',
              points_price: '120',
              status: 1,
              sort: 0,
              lock_version: svcVersionLock,
              sale_revision: '99',
              available_stock: '0',
              provider_code: 'vpn-a',
              entitlement_version: { version_id: 'ver-1' },
            },
          ],
        };
      },
      saveSku: async payload => {
        saveSkuCalls.push(JSON.parse(JSON.stringify(payload)));
        if (should48205) {
          throw new BladeBusinessError(48205, '并发版本冲突');
        }
        return payload;
      },
    },
  });

  const svcRow = { id: 'p-svc', name: 'VPN 月卡服务', delivery_type: 'SERVICE', sku_count: 1 };
  // 懒加载 getProduct 并保留 SERVICE 绑定字段、剔除只读字段（保存成功后 syncAfterSkuMutation 同步刷新详情缓存）
  await state.handleSaveMainRowPrice(svcRow, '250');
  assert.deepEqual(getProductCalls, ['p-svc', 'p-svc']);
  assert.equal(saveSkuCalls.length, 1);
  assert.equal(saveSkuCalls[0].points_price, '250');
  assert.equal(saveSkuCalls[0].provider_code, 'vpn-a');
  assert.equal(saveSkuCalls[0].entitlement_version_id, 'ver-1');
  assert.equal(Object.hasOwn(saveSkuCalls[0], 'sale_revision'), false);
  assert.equal(Object.hasOwn(saveSkuCalls[0], 'available_stock'), false);
  assert.equal(state.inlinePriceSaveSeq['p:p-svc'], 1);

  // 48205 冲突保持编辑并支持 reload-latest 刷新版本
  should48205 = true;
  await state.handleSaveMainRowPrice(svcRow, '280');
  assert.equal(state.inlinePriceConflict['p:p-svc'], true);
  assert.equal(state.inlinePriceSaveSeq['p:p-svc'], 1);

  svcVersionLock = '5';
  await state.handleReloadMainRowPrice(svcRow);
  assert.equal(state.inlinePriceConflict['p:p-svc'], false);
  assert.equal(state.inlinePriceReloadSeq['p:p-svc'], 1);
  assert.equal(state.expandedStates['p-svc'].detail.skus[0].lock_version, '5');

  // 展开行 SKU 原地改价
  should48205 = false;
  await state.handleSaveExpandSkuPrice(svcRow, state.expandedStates['p-svc'].detail.skus[0], '310');
  assert.equal(saveSkuCalls.at(-1).points_price, '310');
  assert.equal(saveSkuCalls.at(-1).lock_version, '5');
  assert.equal(state.skuPriceSaveSeq['sku-svc-1'], 1);
});

test('FE-03 快捷上下架开关、展开行 SKU 启停与 RowActions 按频率重排', async () => {
  const warnings = [];
  const statusMutations = [];
  const saveSkuCalls = [];
  const getProductCalls = [];
  let confirmReject = false;
  let toggle48205 = false;

  const { state, action } = view('product', {
    'element-plus': {
      ElMessage: {
        warning: msg => warnings.push(msg),
        success() {},
        error() {},
      },
      ElMessageBox: {
        confirm: async () => {
          if (confirmReject) throw new Error('cancel');
          return 'confirm';
        },
      },
    },
    '@/api/commerce/catalog': {
      getCategories: async () => ({ records: [] }),
      getProducts: emptyPage,
      getProduct: async id => {
        getProductCalls.push(id);
        return { product: { id, delivery_type: 'CARD' }, skus: [] };
      },
      setProductStatus: async (row, status) => {
        statusMutations.push({ id: row.id, status });
        return {};
      },
      saveSku: async payload => {
        saveSkuCalls.push(payload);
        if (toggle48205) throw new BladeBusinessError(48205, '冲突');
        return payload;
      },
    },
  });

  // 1. 无启用规格或未绑资源时拦截快捷上架
  await state.handleQuickPublishSwitch(
    { id: 'p-no-sku', name: '无规格', delivery_type: 'CARD', status: 1, active_sku_count: 0 },
    true
  );
  await state.handleQuickPublishSwitch(
    {
      id: 'p-unbound',
      name: '未绑服务',
      delivery_type: 'SERVICE',
      status: 1,
      active_sku_count: 1,
      unbound_sku_count: 1,
    },
    true
  );
  assert.equal(statusMutations.length, 0);
  assert.equal(warnings.length, 2);

  // 2. 快捷下架需二次确认（取消不提交，确认下架为 3）
  const pubRow = {
    id: 'p-pub',
    name: '已上架卡',
    delivery_type: 'CARD',
    status: 2,
    lock_version: '3',
  };
  confirmReject = true;
  await state.handleQuickPublishSwitch(pubRow, false);
  assert.equal(statusMutations.length, 0);
  confirmReject = false;
  await state.handleQuickPublishSwitch(pubRow, false);
  assert.deepEqual(statusMutations, [{ id: 'p-pub', status: 3 }]);

  // 3. 展开行 SKU 启停开关与 48205 冲突自动重载详情
  state.expandedRowKeys.value = ['p-card'];
  const skuItem = {
    id: 'sku-1',
    product_id: 'p-card',
    code: 'C1',
    name: '月卡',
    points_price: '50',
    status: 1,
    lock_version: '2',
  };
  await state.handleToggleSkuStatus({ id: 'p-card', delivery_type: 'CARD' }, skuItem, false);
  assert.equal(saveSkuCalls[0].status, 2);

  toggle48205 = true;
  const detailCallsBefore = getProductCalls.length;
  await state.handleToggleSkuStatus({ id: 'p-card', delivery_type: 'CARD' }, skuItem, false);
  assert.equal(getProductCalls.length, detailCallsBefore + 1);

  // 4. productRowActions 按频率重排与发布删守卫
  action('commerce:inventory:import');
  const cardActions = state.productRowActions({
    id: 'p1',
    delivery_type: 'CARD',
    status: 2,
    sku_count: 1,
  });
  assert.equal(cardActions[0].key, 'restock');
  assert.equal(cardActions.at(-1).key, 'delete');
  assert.equal(cardActions.at(-1).disabled, true);
  assert.equal(cardActions.at(-1).label, t('commerce.product.publishedDisabledDelete'));
  assert.equal(
    cardActions.some(a => a.key === 'preview'),
    true
  );

  const multiSvcActions = state.productRowActions({
    id: 'p2',
    delivery_type: 'SERVICE',
    status: 1,
    sku_count: 3,
  });
  assert.equal(multiSvcActions[0].key, 'expand');
  assert.equal(multiSvcActions.at(-1).disabled, false);

  const singleFileActions = state.productRowActions({
    id: 'p3',
    delivery_type: 'FILE',
    status: 1,
    sku_count: 1,
  });
  assert.equal(singleFileActions[0].key, 'preview');
});

test('FE-04/FE-05/M7 边界打磨：SERVICE 多规格继承与并发切品丢弃、CardImport 摘要校验、BigInt 预览与末页回退', async () => {
  // 1. ProductEditorDrawer SERVICE 多规格 addSku 继承 provider_code 与 loadRequestSeq 丢弃过期响应
  const versionCalls = [];
  const savedPayloads = [];
  let resolveSlow;
  let resolveFast;
  const drawerProps = vue.reactive({
    modelValue: true,
    productId: 'slow-1',
    categories: [{ id: '10', parent_id: '0', name: '服务', sort: 0, status: 1, lock_version: '1' }],
    canEdit: true,
    canPublish: true,
    canDelete: true,
    canBind: true,
    canImport: false,
  });

  const drawer = mountSfc(
    'src/views/commerce/components/product-editor-drawer.vue',
    {
      '@/api/commerce/fulfillment': {
        getFulfillmentProviders: async () => [
          { code: 'vpn-a', name: 'VPN-A', sales_enabled: true },
        ],
        getFulfillmentVersions: async (providerCode, current) => {
          versionCalls.push({ providerCode, current });
          return {
            records: [{ version_id: 'ver-1', title: 'VIP 1个月', status: 1 }],
            total: 1,
          };
        },
      },
      '@/api/commerce/catalog': {
        getProduct: async id => {
          if (id === 'slow-1') {
            return new Promise(resolve => {
              resolveSlow = resolve;
            });
          }
          return new Promise(resolve => {
            resolveFast = resolve;
          });
        },
        saveProductOneStop: async payload => {
          savedPayloads.push(JSON.parse(JSON.stringify(payload)));
          return { id: payload.id || 'fast-2', lock_version: '2' };
        },
        uploadProductCover: async () => ({ attach_id: '', cover_url: '' }),
      },
    },
    { props: drawerProps }
  );

  // watch(..., { immediate: true }) 已触发 slow-1 的加载；切换到 fast-2 后由 watch 自动触发并发请求
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(typeof resolveSlow, 'function');
  drawerProps.productId = 'fast-2';
  await vue.nextTick();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(typeof resolveFast, 'function');
  resolveFast({
    product: {
      id: 'fast-2',
      lock_version: '1',
      category_id: '10',
      code: 'SVC-FAST',
      name: '快速服务商品',
      delivery_type: 'SERVICE',
      status: 1,
      sort: 0,
      highlights: [],
      notice_mode: 'default',
      exchange_notice: '',
      redeem_url: '',
      usage_guide: '',
    },
    skus: [
      {
        id: 'sku-fast-1',
        product_id: 'fast-2',
        lock_version: '1',
        code: 'S1',
        name: '基础版',
        points_price: '100',
        status: 1,
        sort: 0,
        provider_code: 'vpn-a',
        entitlement_version: { version_id: 'ver-1', title: 'VIP 1个月' },
      },
    ],
  });
  await new Promise(resolve => setTimeout(resolve, 0));
  resolveSlow({
    product: {
      id: 'slow-1',
      lock_version: '1',
      category_id: '10',
      code: 'SVC-SLOW',
      name: '过期服务商品',
      delivery_type: 'CARD',
      status: 1,
      sort: 0,
    },
    skus: [],
  });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(drawer.exposed.draft.value.id, 'fast-2');
  assert.equal(drawer.exposed.draft.value.name, '快速服务商品');

  const versionsBeforeAdd = versionCalls.length;
  drawer.exposed.addSku();
  assert.equal(drawer.exposed.draft.value.skus.length, 2);
  const addedSku = drawer.exposed.draft.value.skus[1];
  assert.equal(addedSku.provider_code, 'vpn-a');
  // 命中同服务商版本分页缓存，新增规格即时获得可选版本列表而无需重复请求
  assert.equal(versionCalls.length, versionsBeforeAdd);
  assert.equal(drawer.exposed.skuVersionStates[addedSku.local_key]?.result?.records?.length, 1);
  drawer.exposed.draft.value.skus[1].name = '旗舰版';
  drawer.exposed.draft.value.skus[1].points_price = '200';
  drawer.exposed.draft.value.skus[1].entitlement_version_id = 'ver-1';
  await drawer.exposed.submitOneStop(false);
  assert.equal(savedPayloads.at(-1).skus[1].provider_code, 'vpn-a');
  assert.equal(savedPayloads.at(-1).skus[1].entitlement_version_id, 'ver-1');

  // 2. CardImportDialog previewDigestMissing 拦截与锁定模式 48203 拒绝恢复
  const importDialog = mountSfc('src/views/commerce/components/card-import-dialog.vue', {
    '../adminSupport': {
      useCommerceAction: key => vue.ref(key === 'inventory:import'),
      useConfirmedAction: () => ({ busy: vue.ref(false) }),
      versionConflict: () => false,
    },
    '@/api/commerce/catalog': {
      getProducts: emptyPage,
      getProduct: async () => ({ product: {}, skus: [] }),
    },
    '@/api/commerce/payment': {
      getDirectPayOptions: async () => ({
        enabled: false,
        methods: [],
        min_amount_fen: '1',
        max_amount_fen: '100000000',
        points_per_yuan: '100',
      }),
      checkoutDirectPurchase: async () => ({}),
      getMyDirectPurchase: async () => ({}),
      cancelMyDirectPurchase: async () => ({}),
      getMyRecharges: emptyPage,
      cancelMyRecharge: async () => ({}),
      applyMyRefund: async () => ({}),
      cancelMyRefund: async () => ({}),
    },
    '@/api/commerce/inventory': {
      previewCards: async () => ({
        valid: true,
        count: 1,
        error_count: 0,
        errors: [],
        preview_digest: '',
      }),
      importCards: async () => {
        throw new BladeBusinessError(48203, 'SKU locked');
      },
    },
  });
  importDialog.state.form.value = { validate: async () => true, clearValidate() {} };
  importDialog.exposed.openForProduct(
    { id: 'p-card', name: '锁定卡', delivery_type: 'CARD' },
    [
      {
        id: 'sku-card-1',
        name: '月卡',
        code: 'C1',
        available_stock: '0',
        points_price: '10',
        status: 1,
      },
    ],
    'sku-card-1'
  );
  importDialog.state.importMode.value = 'manual';
  importDialog.state.manualText.value = 'CARD-AAA';
  await importDialog.state.runPreview();
  assert.equal(importDialog.state.message.value, t('commerce.inventory.previewDigestMissing'));
  assert.equal(importDialog.state.preview.value, undefined);

  // 模拟有有效摘要但入库返回 48203 拒绝：不进入 uncertain，清理旧预览
  const importDialogReject = mountSfc('src/views/commerce/components/card-import-dialog.vue', {
    '../adminSupport': {
      useCommerceAction: key => vue.ref(key === 'inventory:import'),
      useConfirmedAction: () => ({ busy: vue.ref(false) }),
      versionConflict: () => false,
    },
    '@/api/commerce/catalog': {
      getProducts: emptyPage,
      getProduct: async () => ({ product: {}, skus: [] }),
    },
    '@/api/commerce/payment': {
      getDirectPayOptions: async () => ({
        enabled: false,
        methods: [],
        min_amount_fen: '1',
        max_amount_fen: '100000000',
        points_per_yuan: '100',
      }),
      checkoutDirectPurchase: async () => ({}),
      getMyDirectPurchase: async () => ({}),
      cancelMyDirectPurchase: async () => ({}),
      getMyRecharges: emptyPage,
      cancelMyRecharge: async () => ({}),
      applyMyRefund: async () => ({}),
      cancelMyRefund: async () => ({}),
    },
    '@/api/commerce/inventory': {
      previewCards: async () => accepted,
      importCards: async () => {
        throw new BladeBusinessError(48203, 'SKU locked');
      },
    },
  });
  importDialogReject.state.form.value = { validate: async () => true, clearValidate() {} };
  importDialogReject.exposed.openForProduct(
    { id: 'p-card', name: '锁定卡', delivery_type: 'CARD' },
    [
      {
        id: 'sku-card-1',
        name: '月卡',
        code: 'C1',
        available_stock: '0',
        points_price: '10',
        status: 1,
      },
    ],
    'sku-card-1'
  );
  importDialogReject.state.importMode.value = 'manual';
  importDialogReject.state.manualText.value = 'CARD-BBB';
  await importDialogReject.state.runPreview();
  await importDialogReject.state.confirmImport();
  assert.equal(importDialogReject.state.uncertain.value, false);
  assert.equal(importDialogReject.state.message.value, t('commerce.inventory.importRejected'));
  assert.equal(importDialogReject.state.preview.value, undefined);

  // 3. product-buyer-preview.vue BigInt CARD 库存不失真
  const bigPreview = mountSfc(
    'src/views/commerce/components/product-buyer-preview.vue',
    {},
    {
      props: {
        name: '大库存卡',
        categoryName: '卡密',
        deliveryType: 'CARD',
        coverUrl: '',
        pointsPrice: '100',
        description: '',
        highlights: [],
        usageGuide: '',
        redeemUrl: '',
        noticeMode: 'default',
        exchangeNotice: '',
        defaultNotice: '默认须知',
        initialCardsCount: 2,
        existingStock: '9007199254740993',
      },
    }
  );
  assert.equal(
    bigPreview.exposed.shelfStatusTag.value.label,
    t('commerce.shop.stockRemaining', { count: '9,007,199,254,740,995' })
  );

  // 4. product.vue handleOneStopSaved 末页空集自动回退前一页
  let listPageCall = 0;
  const pageCalls = [];
  const productFallback = view('product', {
    '@/api/commerce/catalog': {
      getCategories: async () => ({ records: [] }),
      getProducts: async current => {
        listPageCall += 1;
        pageCalls.push(current);
        return listPageCall === 1
          ? { records: [], total: 1 }
          : { records: [{ id: 'p1' }], total: 1 };
      },
      getProduct: async () => ({ product: {}, skus: [] }),
    },
  });
  productFallback.state.page.value.currentPage = 2;
  await productFallback.state.handleOneStopSaved();
  assert.deepEqual(pageCalls, [2, 1]);
  assert.equal(productFallback.state.page.value.currentPage, 1);
});

test('货架排序透传与复位及 BigInt 稳定次序衔接', async () => {
  const presentation = selfServicePresentation;
  const rawItems = presentation.flattenShopShelfItems([
    {
      id: 'p_sold',
      name: '售罄低价卡',
      category_id: 'c1',
      delivery_type: 'CARD',
      description: '',
      skus: [
        {
          id: 's_sold',
          code: 'k_sold',
          name: '月卡',
          points_price: '9007199254740993',
          sale_revision: '1',
          available_stock: '0',
        },
      ],
    },
    {
      id: 'p_big_a',
      name: '大额高价卡',
      category_id: 'c1',
      delivery_type: 'CARD',
      description: '',
      skus: [
        {
          id: 's_big_a',
          code: 'k_a',
          name: '年卡',
          points_price: '9007199254740995',
          sale_revision: '1',
          available_stock: '2',
        },
      ],
    },
    {
      id: 'p_big_b',
      name: '大额中价资料',
      category_id: 'c1',
      delivery_type: 'FILE',
      description: '',
      skus: [
        {
          id: 's_big_b',
          code: 'k_b',
          name: 'PDF',
          points_price: '9007199254740994',
          sale_revision: '1',
          available_stock: '0',
        },
      ],
    },
  ]);

  const isAvail = item =>
    item.product.delivery_type !== 'CARD' || (Number(item.sku?.available_stock) || 0) > 0;
  const priceOf = item => item.sku?.points_price;

  // default：可兑商品按原序排前，售罄卡密沉底
  assert.deepEqual(
    Array.from(
      presentation.sortShopShelfItems(rawItems, 'default', priceOf, isAvail).map(i => i.product.id)
    ),
    ['p_big_a', 'p_big_b', 'p_sold']
  );
  // BigInt 精确升序（超出 Number.MAX_SAFE_INTEGER 仍精确区分 993 < 994 < 995）
  assert.deepEqual(
    Array.from(
      presentation.sortShopShelfItems(rawItems, 'price_asc', priceOf, isAvail).map(i => i.product.id)
    ),
    ['p_sold', 'p_big_b', 'p_big_a']
  );
  // BigInt 精确降序
  assert.deepEqual(
    Array.from(
      presentation
        .sortShopShelfItems(rawItems, 'price_desc', priceOf, isAvail)
        .map(i => i.product.id)
    ),
    ['p_big_a', 'p_big_b', 'p_sold']
  );

  const storage = new Map();
  const calls = [];
  const { state } = view(
    'shop',
    {
      '@/store/user': { useUserStore: () => ({ tenantId: '000000', userInfo: { userId: '5' } }) },
      '@/api/commerce/selfService': {
        getShopCategories: async () => ({
          records: [
            { id: 'c1', name: 'VPN', product_count: 2 },
            { id: 'c2', name: '资料', product_count: 1 },
          ],
        }),
        getBuyerShopPolicy: async () => ({ default_exchange_notice: '', lock_version: '0' }),
        getShopProducts: async (cur, _size, query) => {
          calls.push({ cur, ...query });
          return { total: 3, records: [] };
        },
        getShopProduct: async () => ({ product: { id: 'p1', delivery_type: 'CARD' }, skus: [] }),
        getVpnPurchasePreview: async () => ({}),
        getMyAsset: async () => ({ available: '500', status: 1 }),
        redeem: async () => ({}),
      },
    },
    {
      sessionStorage: {
        getItem: key => storage.get(key) ?? null,
        setItem: (key, value) => storage.set(key, value),
        removeItem: key => storage.delete(key),
      },
      window: { setTimeout, clearTimeout },
    }
  );

  await state.reload();
  assert.equal(state.allCategoryCount.value, 3);
  state.page.value.currentPage = 2;

  await state.selectSort('price_asc');
  assert.equal(calls.at(-1).cur, 1);
  assert.equal(calls.at(-1).sort_by, 'price_asc');

  await state.selectSort('price_desc');
  assert.equal(calls.at(-1).sort_by, 'price_desc');

  await state.resetFilters();
  assert.equal(state.filters.value.sort_by, 'default');
  assert.equal(calls.at(-1).sort_by, 'default');
});

test('货架分类计数降级与已选条件标签条单维移除', async () => {
  const presentation = selfServicePresentation;
  assert.equal(
    presentation.resolveCategoryTotalCount([
      { id: 'c1', name: 'A', product_count: 2 },
      { id: 'c2', name: 'B', product_count: 0 },
    ]),
    2
  );
  assert.equal(
    presentation.resolveCategoryTotalCount([
      { id: 'c1', name: 'A', product_count: 2 },
      { id: 'c2', name: 'B' },
    ]),
    undefined
  );
  assert.equal(presentation.resolveCategoryTotalCount([]), undefined);

  const storage = new Map();
  const calls = [];
  const { state } = view(
    'shop',
    {
      '@/store/user': { useUserStore: () => ({ tenantId: '000000', userInfo: { userId: '5' } }) },
      '@/api/commerce/selfService': {
        getShopCategories: async () => ({
          records: [{ id: 'c1', name: 'ChatGpt' }],
        }),
        getBuyerShopPolicy: async () => ({ default_exchange_notice: '', lock_version: '0' }),
        getShopProducts: async (_cur, _size, query) => {
          calls.push({ ...query });
          return { total: 0, records: [] };
        },
        getShopProduct: async () => ({ product: { id: 'p1', delivery_type: 'CARD' }, skus: [] }),
        getVpnPurchasePreview: async () => ({}),
        getMyAsset: async () => ({ available: '500', status: 1 }),
        redeem: async () => ({}),
      },
    },
    {
      sessionStorage: {
        getItem: key => storage.get(key) ?? null,
        setItem: (key, value) => storage.set(key, value),
        removeItem: key => storage.delete(key),
      },
      window: { setTimeout, clearTimeout },
    }
  );

  await state.reload();
  assert.equal(state.allCategoryCount.value, undefined);

  await state.selectCategory('c1');
  await state.selectDeliveryType('CARD');
  state.onlyRedeemable.value = true;
  state.filters.value.keyword = 'Plus';

  assert.deepEqual(
    Array.from(state.activeFilterChips.value.map(c => c.key)),
    ['category', 'delivery', 'redeemable', 'keyword']
  );

  // 移除「仅看可兑换」会触发服务端重查并重置筛选标签
  const countBefore = calls.length;
  await state.removeActiveFilter('redeemable');
  assert.equal(state.onlyRedeemable.value, false);
  assert.equal(calls.length, countBefore + 1);
  assert.equal(calls.at(-1).only_redeemable, false);
  assert.deepEqual(
    Array.from(state.activeFilterChips.value.map(c => c.key)),
    ['category', 'delivery', 'keyword']
  );

  // 移除分类，保留交付类型与关键词
  await state.removeActiveFilter('category');
  assert.equal(state.filters.value.category_id, '');
  assert.equal(state.filters.value.delivery_type, 'CARD');
  assert.equal(state.filters.value.keyword, 'Plus');

  // 移除交付类型，保留关键词
  await state.removeActiveFilter('delivery');
  assert.equal(state.filters.value.delivery_type, '');
  assert.equal(state.filters.value.keyword, 'Plus');

  // 移除关键词，同步触发即时查询且清空所有标签
  await state.removeActiveFilter('keyword');
  assert.equal(state.filters.value.keyword, '');
  assert.equal(calls.at(-1).keyword, '');
  assert.equal(state.activeFilterChips.value.length, 0);
});

test('商品卡片售罄与不可兑态渲染中性提示而不误显积分充足', () => {
  const soldOutCard = mountSfc(
    'src/views/commerce/components/shop-product-card.vue',
    {},
    {
      props: {
        product: {
          id: 'p_card_0',
          name: 'ChatGpt Plus',
          category_id: 'c1',
          delivery_type: 'CARD',
          description: '',
        },
        sku: {
          id: 's_0',
          code: 'c0',
          name: '月卡',
          points_price: '150',
          sale_revision: '1',
          available_stock: '0',
        },
        displayTitle: 'ChatGpt Plus',
        categoryName: 'ChatGpt',
        balance: { id: 'a1', available: '450', status: 1 },
        canRedeem: true,
        actionDisabled: false,
      },
    }
  );
  assert.equal(soldOutCard.state.isUnavailable.value, true);
  assert.equal(
    soldOutCard.state.unavailableBalanceHint.value,
    t('commerce.shop.soldOutBalanceHint')
  );
  assert.equal(soldOutCard.state.ctaMeta.value.disabled, true);

  const blockedService = mountSfc(
    'src/views/commerce/components/shop-product-card.vue',
    {},
    {
      props: {
        product: {
          id: 'p_svc_0',
          name: 'VPN 月卡',
          category_id: 'c2',
          delivery_type: 'SERVICE',
          description: '',
        },
        sku: {
          id: 's_svc',
          code: 'sv0',
          name: '月卡',
          points_price: '20',
          sale_revision: '1',
          available_stock: '0',
          vpn_purchase_preview: true,
          redeemable: true,
        },
        quote: {
          points_price: '20',
          sale_revision: '1',
          reason: 'plan_conflict',
        },
        displayTitle: 'VPN 月卡',
        categoryName: 'vpn套餐',
        balance: { id: 'a1', available: '450', status: 1 },
        canRedeem: true,
        actionDisabled: false,
      },
    }
  );
  assert.equal(blockedService.state.isUnavailable.value, true);
  assert.equal(
    blockedService.state.unavailableBalanceHint.value,
    t('commerce.shop.unavailableBalanceHint')
  );
  assert.equal(blockedService.state.ctaMeta.value.disabled, true);

  const availableCard = mountSfc(
    'src/views/commerce/components/shop-product-card.vue',
    {},
    {
      props: {
        product: {
          id: 'p_ok',
          name: 'VPN 月卡',
          category_id: 'c2',
          delivery_type: 'SERVICE',
          description: '',
        },
        sku: {
          id: 's_ok',
          code: 'sv1',
          name: '月卡',
          points_price: '20',
          sale_revision: '1',
          available_stock: '0',
          redeemable: true,
        },
        displayTitle: 'VPN 月卡',
        categoryName: 'vpn套餐',
        balance: { id: 'a1', available: '450', status: 1 },
        canRedeem: true,
        actionDisabled: false,
      },
    }
  );
  assert.equal(availableCard.state.isUnavailable.value, false);
  assert.equal(availableCard.state.activePrice.value, '20');
  assert.equal(availableCard.state.ctaMeta.value.disabled, false);
  assert.equal(availableCard.template.includes('shop-card__policy'), false);
});

test('orders.vue 第三页签退款审核权限、pending_count 角标与 ?tab=refund-review&refund_id 深链联动', async () => {
  const rechargePresentation = evaluate(read('src/views/commerce/rechargePresentation.ts'));
  const promoPresentation = evaluate(read('src/views/commerce/promoPresentation.ts'), {
    '@/lang': { t },
    './rechargePresentation': rechargePresentation,
  });
  const route = vue.reactive({ query: { tab: 'refund-review', refund_id: '9001' } });
  const replaced = [];
  const opened = [];
  const listCalls = [];
  const { state } = mountSfc(
    'src/views/commerce/orders.vue',
    {
      'vue-i18n': { useI18n: () => ({ t, te: key => t(key) !== key }) },
      'vue-router': {
        useRoute: () => route,
        useRouter: () => ({
          push() {},
          replace: arg => {
            replaced.push(arg);
            route.query = { ...arg.query };
          },
        }),
      },
      '@/store/user': {
        useUserStore: () => ({
          permission: { 'commerce:payment:recharge:view': true, 'commerce:payment:refund': true },
          isAdmin: false,
        }),
      },
      '@/api/commerce/payment': {
        listRefundReviews: async (...args) => {
          listCalls.push(args);
          return { records: [], total: '0', pending_count: 3 };
        },
      },
      '../promoPresentation': promoPresentation,
      '../rechargePresentation': rechargePresentation,
      './rechargePresentation': rechargePresentation,
    },
    { runMounted: true }
  );

  assert.equal(state.canViewRefundReview.value, true);
  assert.equal(state.orderKind.value, 'refund-review');
  assert.equal(state.pendingOpenRefundId.value, '9001');
  assert.equal(listCalls.length, 0);

  state.refundReviewListRef.value = {
    openReview: id => opened.push(id),
    refresh: async () => {},
  };
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(opened, ['9001']);

  // 同页面再次点击另一条通知，query.refund_id 变化自动触发打开
  route.query = { tab: 'refund-review', refund_id: '9002' };
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(opened, ['9001', '9002']);

  // 关闭抽屉清理 refund_id，保留 tab
  state.handleReviewDrawerClose();
  assert.equal(replaced.length, 1);
  assert.equal(route.query.refund_id, undefined);
  assert.equal(route.query.tab, 'refund-review');
});

test('refund-review-list.vue 默认 PENDING_REVIEW 筛选、重置与 pending_count 更新', async () => {
  const rechargePresentation = evaluate(read('src/views/commerce/rechargePresentation.ts'));
  const promoPresentation = evaluate(read('src/views/commerce/promoPresentation.ts'), {
    '@/lang': { t },
    './rechargePresentation': rechargePresentation,
  });
  const calls = [];
  const { state, emitted, exposed } = mountSfc(
    'src/views/commerce/components/refund-review-list.vue',
    {
      'vue-i18n': { useI18n: () => ({ t, te: key => t(key) !== key }) },
      '@/api/commerce/payment': {
        listRefundReviews: async (current, size, query) => {
          calls.push({ current, size, ...query });
          return { records: [], total: '0', current, size, pending_count: 4 };
        },
      },
      '../promoPresentation': promoPresentation,
      '../rechargePresentation': rechargePresentation,
      '../selfServicePresentation': {
        ...selfServicePresentation,
        formatDateTime: value => (value ? String(value) : '—'),
      },
    },
    { runMounted: true }
  );

  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].state, 'PENDING_REVIEW');
  assert.deepEqual(
    emitted.filter(item => item.event === 'update:pending-count').map(item => item.args[0]),
    [4]
  );

  state.filters.value.state = '';
  state.filters.value.initiator_type = 'USER';
  state.filters.value.buyer_id = ' 1001 ';
  await state.searchReviews();
  assert.equal(calls[1].state, '');
  assert.equal(calls[1].initiator_type, 'USER');
  assert.equal(calls[1].buyer_id, '1001');

  await state.resetSearch();
  assert.equal(calls[2].state, 'PENDING_REVIEW');
  assert.equal(calls[2].buyer_id, '');

  exposed.openReview('777');
  assert.equal(state.drawerVisible.value, true);
  assert.equal(state.activeRefundId.value, '777');
});

test('refund-review-drawer.vue 一屏抽屉：余额不足/冻结硬禁用通过、消费留痕与 48232 并发刷新', async () => {
  const rechargePresentation = evaluate(read('src/views/commerce/rechargePresentation.ts'));
  const promoPresentation = evaluate(read('src/views/commerce/promoPresentation.ts'), {
    '@/lang': { t },
    './rechargePresentation': rechargePresentation,
  });
  const warnings = [];
  const successes = [];
  let ctxResponse = {
    refund: {
      id: '5001',
      recharge_id: '3001',
      state: 'PENDING_REVIEW',
      amount_fen: '1000',
      held_points: '0',
      merchant_refund_no: 'R5001',
      initiator_type: 'USER',
      hold_mode: 'NONE',
      revision: '1',
      reason: '买错了',
      created_at: '2026-12-05T00:00:00Z',
    },
    recharge: {
      order: {
        id: '3001',
        package_name: '1000积分',
        amount_fen: '1000',
        currency: 'CNY',
        points: '1000',
        method: 'WECHAT',
        payment_state: 'PAID',
        credit_state: 'CREDITED',
        created_at: '2026-12-05T00:00:00Z',
        expires_at: '2026-12-05T00:30:00Z',
        paid_at: '2026-12-05T00:01:00Z',
        pricing_mode: 'PACKAGE',
        bonus_points: '0',
        user_refundable: false,
      },
      buyer_id: '2001',
      merchant_id: '1001',
      channel: 'WECHAT',
      merchant_order_no: 'M3001',
      refunds: [],
      merchant_allow_refund: true,
      merchant_allow_user_refund: true,
    },
    account: {
      account_status: 1,
      available_points: '300',
      required_points: '1000',
      held_points: '0',
      shortfall_points: '700',
    },
    post_paid_orders: [
      {
        order_id: '4001',
        order_no: 'ORD-4001',
        product_name: '卡密商品',
        sku_name: '默认',
        delivery_type: 'CARD',
        quantity: 1,
        total_points: '700',
        completed_time: '2026-12-05T00:02:00Z',
        settlement_status: 'SETTLED',
        fulfillment_status: 'DELIVERED',
        refundable: false,
        first_viewed_at: '2026-12-05T00:03:00Z',
        viewed_card_count: 1,
        download_count: 0,
        entitlement_status: 0,
      },
    ],
  };

  let approveCalls = 0;
  let rejectCalls = 0;
  let throwConflictOnApprove = false;

  const { state, exposed, emitted } = mountSfc(
    'src/views/commerce/components/refund-review-drawer.vue',
    {
      'vue-i18n': { useI18n: () => ({ t, te: key => t(key) !== key }) },
      'element-plus': {
        ElMessage: {
          warning: msg => warnings.push(msg),
          success: msg => successes.push(msg),
          error() {},
        },
        ElMessageBox: { confirm: async () => 'confirm' },
      },
      '@/api/commerce/payment': {
        getRefundReviewContext: async () => JSON.parse(JSON.stringify(ctxResponse)),
        approveRefundReview: async () => {
          approveCalls += 1;
          if (throwConflictOnApprove) {
            throw new BladeBusinessError(48232, '该退款申请已被处理');
          }
          return { ...ctxResponse.refund, state: 'PENDING', revision: '2' };
        },
        rejectRefundReview: async payload => {
          rejectCalls += 1;
          return { ...ctxResponse.refund, state: 'REJECTED', revision: '2', review_note: payload.reason };
        },
      },
      '../promoPresentation': promoPresentation,
      '../rechargePresentation': rechargePresentation,
      '../selfServicePresentation': {
        ...selfServicePresentation,
        formatDateTime: value => (value ? String(value) : '—'),
      },
    },
    {
      props: {
        modelValue: true,
        refundId: '5001',
        canDecide: true,
      },
    }
  );

  await new Promise(resolve => setTimeout(resolve, 0));
  // 1. hold_mode=NONE 且余额不足 -> 硬禁用通过并提示 ¥7.00 缺口
  assert.match(exposed.approveBlockedReason.value, /¥7\.00/);
  await exposed.handleApprove();
  assert.equal(approveCalls, 0);

  // 消费留痕标注
  const cardTrace = state.consumptionTraceMeta(ctxResponse.post_paid_orders[0]);
  assert.equal(cardTrace.tagType, 'danger');
  assert.match(cardTrace.label, /已查看卡密/);

  // 2. hold_mode=NONE 且账户冻结 -> 硬禁用通过
  ctxResponse.account = {
    account_status: 2,
    available_points: '1000',
    required_points: '1000',
    held_points: '0',
    shortfall_points: '0',
  };
  await exposed.reloadContext();
  assert.equal(exposed.approveBlockedReason.value, t('commerce.recharge.review.accountFrozenAlert'));

  // 3. hold_mode=POINTS 已占分 -> 不再因 available_points < required_points 阻塞，且支持审批与 48232 并发刷新
  ctxResponse.refund.hold_mode = 'POINTS';
  ctxResponse.account = {
    account_status: 1,
    available_points: '0',
    required_points: '1000',
    held_points: '1000',
    shortfall_points: '0',
  };
  await exposed.reloadContext();
  assert.equal(exposed.approveBlockedReason.value, '');

  throwConflictOnApprove = true;
  ctxResponse.refund.state = 'REJECTED';
  ctxResponse.refund.revision = '2';
  await exposed.handleApprove();
  assert.equal(approveCalls, 1);
  assert.equal(warnings[0], t('commerce.recharge.review.conflictRefreshed'));
  assert.equal(exposed.context.value.refund.state, 'REJECTED');
  assert.ok(emitted.some(item => item.event === 'updated'));

  // 4. 驳回必填校验与提交
  ctxResponse.refund.state = 'PENDING_REVIEW';
  ctxResponse.refund.revision = '1';
  await exposed.reloadContext();
  exposed.openRejectDialog();
  exposed.rejectFormRef.value = { validate: async () => true, clearValidate() {} };
  exposed.rejectDraft.value.reason = '卡密已查看，拒绝退款';
  await exposed.submitReject();
  assert.equal(rejectCalls, 1);
  assert.equal(exposed.rejectDialogOpen.value, false);
  assert.equal(successes.at(-1), t('commerce.recharge.review.rejectSuccess'));
});

test('recharge-orders.vue 按服务端 refund_block_reason 区分 EPAY_UNSUPPORTED 与 MERCHANT_DISABLED', async () => {
  const rechargePresentation = evaluate(read('src/views/commerce/rechargePresentation.ts'));
  const promoPresentation = evaluate(read('src/views/commerce/promoPresentation.ts'), {
    '@/lang': { t },
    './rechargePresentation': rechargePresentation,
  });
  let detailResponse = {
    order: {
      id: '301',
      package_name: '100积分',
      amount_fen: '100',
      currency: 'CNY',
      points: '100',
      method: 'ALIPAY',
      payment_state: 'PAID',
      credit_state: 'CREDITED',
      created_at: '2026-12-05T00:00:00Z',
      expires_at: '2026-12-05T00:30:00Z',
      pricing_mode: 'PACKAGE',
      bonus_points: '0',
      user_refundable: false,
    },
    buyer_id: '101',
    merchant_id: '201',
    channel: 'EPAY',
    merchant_order_no: 'MEPAY1',
    refunds: [],
    merchant_allow_refund: false,
    merchant_allow_user_refund: false,
    refund_block_reason: 'EPAY_UNSUPPORTED',
  };

  const { state } = mountSfc(
    'src/views/commerce/components/recharge-orders.vue',
    {
      'vue-i18n': { useI18n: () => ({ t, te: key => t(key) !== key }) },
      '@/store/user': {
        useUserStore: () => ({
          permission: { 'commerce:payment:refund': true },
          isAdmin: false,
        }),
      },
      '@/api/commerce/payment': {
        getAdminRecharges: emptyPage,
        getAdminRecharge: async () => detailResponse,
        refundRecharge: async () => ({}),
      },
      '../promoPresentation': promoPresentation,
      '../rechargePresentation': rechargePresentation,
      '../selfServicePresentation': {
        ...selfServicePresentation,
        formatDateTime: value => (value ? String(value) : '—'),
      },
    },
    { runMounted: false }
  );

  await state.loadOrder('301');
  assert.equal(state.isRefundBlocked.value, true);
  assert.equal(state.canSubmitRefund.value, false);
  assert.equal(state.refundBlockMessage.value, t('commerce.recharge.blockReason.EPAY_UNSUPPORTED'));

  detailResponse = {
    ...detailResponse,
    channel: 'WECHAT',
    merchant_allow_refund: false,
    refund_block_reason: 'MERCHANT_DISABLED',
  };
  await state.loadOrder('302');
  assert.equal(state.isRefundBlocked.value, true);
  assert.equal(state.canSubmitRefund.value, false);
  assert.equal(
    state.refundBlockMessage.value,
    t('commerce.recharge.blockReason.MERCHANT_DISABLED')
  );

  detailResponse = {
    ...detailResponse,
    channel: 'WECHAT',
    merchant_allow_refund: true,
    refund_block_reason: '',
  };
  await state.loadOrder('303');
  assert.equal(state.isRefundBlocked.value, false);
  assert.equal(state.canSubmitRefund.value, true);
});

test('工单10：product-editor-drawer 脏状态防误关、锚点吸顶与 category-tree-panel 键盘/触屏可达性', async () => {
  const productPayload = {
    product: {
      id: '101',
      lock_version: '2',
      category_id: '10',
      code: 'P-101',
      name: '初始商品',
      delivery_type: 'CARD',
      status: 1,
      sort: 0,
      highlights: [],
      notice_mode: 'default',
      exchange_notice: '',
      redeem_url: '',
      usage_guide: '',
      refundable: false,
    },
    skus: [
      {
        id: '1001',
        lock_version: '1',
        code: 'S-1',
        name: '标准版',
        points_price: '100',
        status: 1,
        sort: 0,
        available_stock: '3',
      },
    ],
  };

  let saveCount = 0;
  const { exposed, template } = mountSfc(
    'src/views/commerce/components/product-editor-drawer.vue',
    {
      '@/api/commerce/catalog': {
        getProduct: async () => productPayload,
        saveProductOneStop: async () => {
          saveCount += 1;
          return {};
        },
        uploadProductCover: async () => ({ attach_id: '', cover_url: '' }),
      },
    },
    {
      props: {
        modelValue: true,
        productId: '101',
        categories: [],
        canEdit: true,
        canPublish: true,
        canDelete: true,
      },
    }
  );

  await exposed.loadEditorData();
  assert.match(template, /:dirty="editorDirty"/);

  const drawerStyle = read('src/views/commerce/components/product-editor-drawer.vue');
  assert.match(drawerStyle, /\.workbench-anchors\s*\{[\s\S]*position:\s*sticky;/);

  exposed.draft.value.name = '已修改商品名';
  await vue.nextTick();
  assert.equal(saveCount, 0);
  await exposed.submitOneStop(false);
  assert.equal(saveCount, 1);

  exposed.resetDraft();
  assert.equal(exposed.removedSkus.value.length, 0);

  const treePanelSource = read('src/views/commerce/components/category-tree-panel.vue');
  assert.doesNotMatch(treePanelSource, /\.category-tree-panel__node-ops\s*\{[^}]*display:\s*none/);
  assert.match(treePanelSource, /\.category-tree-panel__node:focus-within\s+\.category-tree-panel__node-ops/);
  assert.match(treePanelSource, /@media\s*\(hover:\s*none\)/);
});

test('工单10：reconciliation 页签切换与 orders / orders-list 单层页签及 ?orderId= 清理', async () => {
  const reconciliationSource = read('src/views/commerce/reconciliation.vue');
  assert.match(reconciliationSource, /:tabs="tabs"/);
  assert.match(reconciliationSource, /:active-tab="activeTab"/);

  const ordersSource = read('src/views/commerce/orders.vue');
  assert.doesNotMatch(ordersSource, /<status-tabs/);

  const route = vue.reactive({ query: { orderId: '8801', keep: '1' } });
  const replaced = [];
  const { state, template } = mountSfc(
    'src/views/commerce/components/orders-list.vue',
    {
      'vue-router': {
        useRoute: () => route,
        useRouter: () => ({
          push() {},
          replace: arg => {
            replaced.push(arg);
            route.query = { ...arg.query };
          },
        }),
        onBeforeRouteLeave() {},
      },
      '@/api/commerce/selfService': {
        getOrders: async () => ({ records: [], total: 0 }),
        getOrderBuyerOptions: async () => [],
        getMyDelivery: async () => ({ records: [] }),
        getMyDownload: async () => ({ url: '' }),
      },
    },
    { props: { personal: true }, runMounted: true }
  );

  assert.match(template, /<status-tabs/);
  assert.match(template, /<row-actions/);
  assert.equal(state.visible.value, true);
  assert.equal(state.selectedId.value, '8801');

  await vue.nextTick();
  state.visible.value = false;
  await vue.nextTick();
  assert.equal(replaced.length, 1);
  assert.equal(route.query.orderId, undefined);
  assert.equal(route.query.keep, '1');
});

test('工单10：settings.vue 与 payment-settings.vue 跨子面板脏状态汇总与路由离开拦截', async () => {
  let settingsLeaveHook = null;
  let paymentLeaveHook = null;
  let confirmCalls = 0;
  const confirmStub = {
    'element-plus': {
      ElMessage: { warning() {}, success() {}, error() {} },
      ElMessageBox: {
        confirm: async () => {
          confirmCalls += 1;
          return 'confirm';
        },
      },
    },
  };
  const { state: settingsState } = mountSfc(
    'src/views/commerce/settings.vue',
    {
      'vue-router': {
        useRoute: () => ({ query: {} }),
        useRouter: () => ({ push() {}, replace() {} }),
        onBeforeRouteLeave: cb => {
          settingsLeaveHook = cb;
        },
      },
      ...confirmStub,
    },
    { runMounted: false }
  );

  assert.equal(typeof settingsLeaveHook, 'function');
  assert.equal(await settingsLeaveHook(), true);
  assert.equal(confirmCalls, 0);

  settingsState.handlePolicySummary({
    loaded: true,
    loading: false,
    saving: false,
    dirty: true,
    customized: true,
    lockVersion: '1',
    hasConflict: false,
  });
  assert.equal(settingsState.dirtySections.value['general-policy'], true);
  assert.equal(await settingsLeaveHook(), true);
  assert.equal(confirmCalls, 1);

  const { state: payState } = mountSfc(
    'src/views/commerce/payment-settings.vue',
    {
      'vue-router': {
        useRoute: () => ({ query: {} }),
        useRouter: () => ({ push() {}, replace() {} }),
        onBeforeRouteLeave: cb => {
          paymentLeaveHook = cb;
        },
      },
      ...confirmStub,
    },
    { runMounted: false }
  );

  assert.equal(typeof paymentLeaveHook, 'function');
  assert.equal(await paymentLeaveHook(), true);
  assert.equal(confirmCalls, 1);

  payState.handleHeaderState({
    ...payState.headerState.value,
    routingDirty: true,
  });
  assert.equal(payState.dirtyByTab.value.routing, true);
  assert.equal(await paymentLeaveHook(), true);
  assert.equal(confirmCalls, 2);
});

test('REQ-2026-044：selfServicePresentation 库存展示模式、阈值归一化、三档状态与防反推纯函数全边界', () => {
  // 1. 模式与阈值归一化边界
  assert.equal(selfServicePresentation.normalizeStockDisplayMode('level'), 'level');
  assert.equal(selfServicePresentation.normalizeStockDisplayMode('exact'), 'exact');
  assert.equal(selfServicePresentation.normalizeStockDisplayMode('LEVEL'), 'exact');
  assert.equal(selfServicePresentation.normalizeStockDisplayMode(''), 'exact');
  assert.equal(selfServicePresentation.normalizeStockDisplayMode(undefined), 'exact');
  assert.equal(selfServicePresentation.normalizeStockDisplayMode(null), 'exact');

  assert.equal(selfServicePresentation.normalizeLowStockThreshold(1), 1);
  assert.equal(selfServicePresentation.normalizeLowStockThreshold(5), 5);
  assert.equal(selfServicePresentation.normalizeLowStockThreshold(999999), 999999);
  assert.equal(selfServicePresentation.normalizeLowStockThreshold(0), 5);
  assert.equal(selfServicePresentation.normalizeLowStockThreshold(-3), 5);
  assert.equal(selfServicePresentation.normalizeLowStockThreshold(1000000), 5);
  assert.equal(selfServicePresentation.normalizeLowStockThreshold(3.5), 5);
  assert.equal(selfServicePresentation.normalizeLowStockThreshold(Number.NaN), 5);
  assert.equal(selfServicePresentation.normalizeLowStockThreshold(Number.POSITIVE_INFINITY), 5);
  assert.equal(selfServicePresentation.normalizeLowStockThreshold(undefined), 5);

  // 2. resolveCardStockStatus 与 isCardSkuInStock（含 level 脱敏与旧数据缺字段兼容）
  assert.equal(
    selfServicePresentation.resolveCardStockStatus({ stock_status: 'SUFFICIENT', available_stock: '' }),
    'SUFFICIENT'
  );
  assert.equal(
    selfServicePresentation.resolveCardStockStatus({ stock_status: 'LOW', available_stock: '' }),
    'LOW'
  );
  assert.equal(
    selfServicePresentation.resolveCardStockStatus({
      stock_status: 'OUT_OF_STOCK',
      available_stock: '12',
    }),
    'OUT_OF_STOCK'
  );
  assert.equal(selfServicePresentation.resolveCardStockStatus({ available_stock: '0' }), 'OUT_OF_STOCK');
  assert.equal(selfServicePresentation.resolveCardStockStatus({ available_stock: '1' }), 'LOW');
  assert.equal(selfServicePresentation.resolveCardStockStatus({ available_stock: '5' }), 'LOW');
  assert.equal(selfServicePresentation.resolveCardStockStatus({ available_stock: '6' }), 'SUFFICIENT');
  assert.equal(selfServicePresentation.resolveCardStockStatus({ available_stock: '10' }, 10), 'LOW');
  assert.equal(
    selfServicePresentation.resolveCardStockStatus({ available_stock: '11' }, 10),
    'SUFFICIENT'
  );
  assert.equal(
    selfServicePresentation.resolveCardStockStatus({ available_stock: '9007199254740995' }),
    'SUFFICIENT'
  );
  assert.equal(selfServicePresentation.resolveCardStockStatus(null), 'OUT_OF_STOCK');

  assert.equal(
    selfServicePresentation.isCardSkuInStock({ stock_status: 'LOW', available_stock: '' }),
    true
  );
  assert.equal(
    selfServicePresentation.isCardSkuInStock({ stock_status: 'SUFFICIENT' }),
    true
  );
  assert.equal(
    selfServicePresentation.isCardSkuInStock({ stock_status: 'OUT_OF_STOCK', available_stock: '' }),
    false
  );
  assert.equal(selfServicePresentation.isCardSkuInStock({ available_stock: '0' }), false);
  assert.equal(selfServicePresentation.isCardSkuInStock({ available_stock: '3' }), true);

  // 3. resolveCardMaxQuantity：level 模式有货恒为 100（消除步进器与限购 1 份侧信道）
  assert.equal(
    selfServicePresentation.resolveCardMaxQuantity({
      stock_status: 'LOW',
      stock_display_mode: 'level',
      available_stock: '',
    }),
    100
  );
  assert.equal(
    selfServicePresentation.resolveCardMaxQuantity({
      stock_status: 'LOW',
      stock_display_mode: 'level',
      available_stock: '1',
    }),
    100
  );
  assert.equal(
    selfServicePresentation.resolveCardMaxQuantity({
      stock_status: 'SUFFICIENT',
      stock_display_mode: 'level',
    }),
    100
  );
  assert.equal(
    selfServicePresentation.resolveCardMaxQuantity({
      stock_status: 'OUT_OF_STOCK',
      stock_display_mode: 'level',
      available_stock: '',
    }),
    0
  );
  assert.equal(
    selfServicePresentation.resolveCardMaxQuantity({
      stock_status: 'LOW',
      stock_display_mode: 'exact',
      available_stock: '1',
    }),
    1
  );
  assert.equal(
    selfServicePresentation.resolveCardMaxQuantity({
      stock_status: 'LOW',
      stock_display_mode: 'exact',
      available_stock: '8',
    }),
    8
  );
  assert.equal(
    selfServicePresentation.resolveCardMaxQuantity({
      stock_status: 'SUFFICIENT',
      stock_display_mode: 'exact',
      available_stock: '150',
    }),
    100
  );
  assert.equal(
    selfServicePresentation.resolveCardMaxQuantity({ available_stock: '9007199254740995' }),
    100
  );

  // 4. formatCardStockTag 与 formatCardStockTagByPolicy（三档色标与 BigInt 精度）
  const plainTag = v => ({ label: v.label, type: v.type });
  assert.deepEqual(
    plainTag(
      selfServicePresentation.formatCardStockTag({
        stock_status: 'OUT_OF_STOCK',
        stock_display_mode: 'level',
      })
    ),
    { label: t('commerce.shop.stockZero'), type: 'danger' }
  );
  assert.deepEqual(
    plainTag(
      selfServicePresentation.formatCardStockTag({
        stock_status: 'LOW',
        stock_display_mode: 'level',
        available_stock: '',
      })
    ),
    { label: t('commerce.shop.stockLevelLow'), type: 'warning' }
  );
  assert.deepEqual(
    plainTag(
      selfServicePresentation.formatCardStockTag({
        stock_status: 'SUFFICIENT',
        stock_display_mode: 'level',
        available_stock: '',
      })
    ),
    { label: t('commerce.shop.stockLevelSufficient'), type: 'success' }
  );
  assert.deepEqual(
    plainTag(
      selfServicePresentation.formatCardStockTag({
        stock_status: 'LOW',
        stock_display_mode: 'exact',
        available_stock: '8',
      })
    ),
    { label: t('commerce.shop.stockLow', { count: '8' }), type: 'warning' }
  );
  assert.deepEqual(
    plainTag(
      selfServicePresentation.formatCardStockTag({
        stock_status: 'SUFFICIENT',
        stock_display_mode: 'exact',
        available_stock: '15',
      })
    ),
    { label: t('commerce.shop.stockRemaining', { count: '15' }), type: 'success' }
  );
  // 异常降级：exact 但缺 available_stock 时不误显「仅剩 0 件」
  assert.deepEqual(
    plainTag(
      selfServicePresentation.formatCardStockTag({
        stock_status: 'LOW',
        stock_display_mode: 'exact',
        available_stock: '',
      })
    ),
    { label: t('commerce.shop.stockLevelLow'), type: 'warning' }
  );
  // 旧数据缺字段兼容
  assert.deepEqual(
    plainTag(selfServicePresentation.formatCardStockTag({ available_stock: '4' })),
    { label: t('commerce.shop.stockLow', { count: '4' }), type: 'warning' }
  );

  assert.deepEqual(
    plainTag(selfServicePresentation.formatCardStockTagByPolicy(0, 'exact', 10)),
    { label: t('commerce.shop.stockZero'), type: 'danger' }
  );
  assert.deepEqual(
    plainTag(selfServicePresentation.formatCardStockTagByPolicy(10, 'exact', 10)),
    { label: t('commerce.shop.stockLow', { count: '10' }), type: 'warning' }
  );
  assert.deepEqual(
    plainTag(selfServicePresentation.formatCardStockTagByPolicy(11, 'exact', 10)),
    { label: t('commerce.shop.stockRemaining', { count: '11' }), type: 'success' }
  );
  assert.deepEqual(
    plainTag(selfServicePresentation.formatCardStockTagByPolicy(8, 'level', 10)),
    { label: t('commerce.shop.stockLevelLow'), type: 'warning' }
  );
  assert.deepEqual(
    plainTag(selfServicePresentation.formatCardStockTagByPolicy(15, 'level', 10)),
    { label: t('commerce.shop.stockLevelSufficient'), type: 'success' }
  );
  assert.deepEqual(
    plainTag(selfServicePresentation.formatCardStockTagByPolicy(9007199254740995n, 'exact', 5)),
    { label: t('commerce.shop.stockRemaining', { count: '9,007,199,254,740,995' }), type: 'success' }
  );
});

test('REQ-2026-044：commerce-stock-display.vue 加载失败阻断、阈值校验、48205 冲突、只读与三档实时预览', async () => {
  let failLoad = true;
  let nextSaveError = null;
  let serverPolicy = {
    default_exchange_notice: '平台原有须知',
    lock_version: '2',
    stock_display_mode: 'exact',
    low_stock_threshold: 5,
  };
  const saveCalls = [];
  const settingsApi = {
    getShopPolicy: async () => {
      if (failLoad) throw new Error('network down');
      return { ...serverPolicy };
    },
    saveShopStockDisplayPolicy: async payload => {
      saveCalls.push(payload);
      if (nextSaveError) {
        const err = nextSaveError;
        nextSaveError = null;
        throw err;
      }
      serverPolicy = {
        ...serverPolicy,
        stock_display_mode: payload.stock_display_mode,
        low_stock_threshold: payload.low_stock_threshold,
        lock_version: String(Number(serverPolicy.lock_version) + 1),
      };
      return { ...serverPolicy };
    },
  };

  // 1. 首次加载失败：锁死编辑与提交，防止基于伪 lock_version: '0' 提交
  const mounted = mountSfc(
    'src/views/commerce/components/commerce-stock-display.vue',
    { '@/api/commerce/settings': settingsApi },
    { props: { canEdit: true }, runMounted: true }
  );
  for (let i = 0; i < 5; i++) await Promise.resolve();
  assert.equal(mounted.exposed.policyLoaded.value, false);
  assert.equal(mounted.exposed.policyLoadError.value, true);
  assert.equal(mounted.exposed.controlsDisabled.value, true);
  assert.equal(mounted.exposed.canSubmit.value, false);
  mounted.exposed.selectMode('level');
  assert.equal(mounted.exposed.draftMode.value, 'exact');
  mounted.exposed.restoreDefaultDraft();
  await mounted.exposed.submitPolicy();
  assert.equal(saveCalls.length, 0);

  // 2. 重新加载成功：解锁并反映服务端配置
  failLoad = false;
  await mounted.exposed.loadPolicy();
  assert.equal(mounted.exposed.policyLoaded.value, true);
  assert.equal(mounted.exposed.policyLoadError.value, false);
  assert.equal(mounted.exposed.controlsDisabled.value, false);
  assert.equal(mounted.exposed.lockVersion.value, '2');

  // 3. 切换 level + 阈值 10 -> 脏态与三档预览联动；非法阈值拦截保存
  mounted.exposed.selectMode('level');
  mounted.exposed.draftThreshold.value = 10;
  assert.equal(mounted.exposed.policyDirty.value, true);
  assert.equal(mounted.exposed.canSubmit.value, true);
  const levelSamples = mounted.exposed.previewSamples.value;
  assert.equal(levelSamples[0].tag.label, t('commerce.shop.stockLevelSufficient'));
  assert.equal(levelSamples[0].tag.type, 'success');
  assert.equal(levelSamples[1].tag.label, t('commerce.shop.stockLevelLow'));
  assert.equal(levelSamples[1].tag.type, 'warning');
  assert.equal(levelSamples[2].tag.label, t('commerce.shop.stockZero'));
  assert.equal(levelSamples[2].tag.type, 'danger');

  // 极大阈值 999999 下充足样例恒大于阈值
  mounted.exposed.draftThreshold.value = 999999;
  assert.equal(mounted.exposed.thresholdValid.value, true);
  assert.equal(mounted.exposed.previewSamples.value[0].stock, 1000000);
  assert.equal(mounted.exposed.previewSamples.value[0].tag.type, 'success');

  // 非法阈值（0 / 1000000 / undefined / 小数）拦截提交
  for (const bad of [0, 1000000, undefined, 2.5]) {
    mounted.exposed.draftThreshold.value = bad;
    assert.equal(mounted.exposed.thresholdValid.value, false);
    assert.equal(mounted.exposed.canSubmit.value, false);
    await mounted.exposed.submitPolicy();
  }
  assert.equal(saveCalls.length, 0);

  // 4. 合法保存推进 lock_version 并派发 saved 事件
  mounted.exposed.draftThreshold.value = 10;
  await mounted.exposed.submitPolicy();
  assert.equal(saveCalls.length, 1);
  assert.deepEqual({ ...saveCalls[0] }, {
    stock_display_mode: 'level',
    low_stock_threshold: 10,
    lock_version: '2',
  });
  assert.equal(mounted.exposed.lockVersion.value, '3');
  assert.equal(mounted.exposed.policyDirty.value, false);
  const savedEvent = mounted.emitted.find(item => item.event === 'saved');
  assert.ok(savedEvent);
  assert.equal(savedEvent.args[0].lock_version, '3');

  // 5. 48205 CAS 冲突保留草稿并阻断提交，重载后恢复
  mounted.exposed.draftThreshold.value = 18;
  nextSaveError = new BladeBusinessError(48205, '记录已变更');
  await mounted.exposed.submitPolicy();
  assert.equal(mounted.exposed.policyConflict.value, true);
  assert.equal(mounted.exposed.draftThreshold.value, 18);
  assert.equal(mounted.exposed.canSubmit.value, false);
  await mounted.exposed.loadPolicy();
  assert.equal(mounted.exposed.policyConflict.value, false);
  assert.equal(mounted.exposed.draftThreshold.value, 10);

  // 6. 只读视角锁定全部操作
  const ro = mountSfc(
    'src/views/commerce/components/commerce-stock-display.vue',
    { '@/api/commerce/settings': settingsApi },
    { props: { canEdit: false }, runMounted: true }
  );
  for (let i = 0; i < 5; i++) await Promise.resolve();
  assert.equal(ro.exposed.controlsDisabled.value, true);
  assert.equal(ro.exposed.canSubmit.value, false);
});

test('REQ-2026-044：settings.vue 双面板 lock_version 双向静默同步、脏草稿保护与 general-stock 离开拦截', async () => {
  let leaveHook = null;
  let confirmCalls = 0;
  let serverPolicy = {
    default_exchange_notice: '初始平台须知',
    lock_version: '2',
    stock_display_mode: 'exact',
    low_stock_threshold: 5,
  };
  const noticeSaves = [];
  const stockSaves = [];
  const settingsApi = {
    getShopPolicy: async () => ({ ...serverPolicy }),
    saveShopPolicy: async payload => {
      noticeSaves.push(payload);
      serverPolicy = {
        ...serverPolicy,
        default_exchange_notice: payload.default_exchange_notice,
        lock_version: String(Number(serverPolicy.lock_version) + 1),
      };
      return { ...serverPolicy };
    },
    saveShopStockDisplayPolicy: async payload => {
      stockSaves.push(payload);
      serverPolicy = {
        ...serverPolicy,
        stock_display_mode: payload.stock_display_mode,
        low_stock_threshold: payload.low_stock_threshold,
        lock_version: String(Number(serverPolicy.lock_version) + 1),
      };
      return { ...serverPolicy };
    },
  };
  const userStore = vue.reactive({
    tenantId: '000000',
    userInfo: { userId: '1' },
    sessionGeneration: 'g1',
    permission: { 'commerce:settings:view': true, 'commerce:settings:edit': true },
    isAdmin: false,
  });

  const settingsView = mountSfc(
    'src/views/commerce/settings.vue',
    {
      '@/store/user': { useUserStore: () => userStore },
      'vue-router': {
        useRoute: () => ({ query: { section: 'general-stock' } }),
        useRouter: () => ({ push() {}, replace() {} }),
        onBeforeRouteLeave: cb => {
          leaveHook = cb;
        },
      },
      'element-plus': {
        ElMessage: { info() {}, warning() {}, success() {}, error() {} },
        ElMessageBox: {
          confirm: async () => {
            confirmCalls += 1;
            return 'confirm';
          },
        },
      },
    },
    { runMounted: false }
  );

  const policyPanel = mountSfc(
    'src/views/commerce/components/commerce-exchange-policy.vue',
    { '@/store/user': { useUserStore: () => userStore }, '@/api/commerce/settings': settingsApi },
    { props: { canEdit: true }, runMounted: true }
  );
  const stockPanel = mountSfc(
    'src/views/commerce/components/commerce-stock-display.vue',
    { '@/store/user': { useUserStore: () => userStore }, '@/api/commerce/settings': settingsApi },
    { props: { canEdit: true }, runMounted: true }
  );
  for (let i = 0; i < 6; i++) await Promise.resolve();

  settingsView.state.exchangePolicyRef.value = policyPanel.exposed;
  settingsView.state.stockDisplayRef.value = stockPanel.exposed;
  const syncSummaries = () => {
    const latestPolicySummary = [...policyPanel.emitted]
      .reverse()
      .find(item => item.event === 'update:summary')?.args[0];
    const latestStockSummary = [...stockPanel.emitted]
      .reverse()
      .find(item => item.event === 'update:summary')?.args[0];
    if (latestPolicySummary) settingsView.state.handlePolicySummary(latestPolicySummary);
    if (latestStockSummary) settingsView.state.handleStockSummary(latestStockSummary);
  };
  syncSummaries();

  assert.equal(settingsView.state.activeSection.value, 'general-stock');
  assert.equal(settingsView.state.healthSnapshot.value.stockLoaded, true);
  assert.equal(settingsView.state.healthSnapshot.value.stockDisplayMode, 'exact');
  assert.equal(settingsView.state.healthSnapshot.value.lowStockThreshold, 5);
  assert.equal(
    settingsView.state.sectionBadges.value['general-stock']?.text,
    t('commerce.settings.rail.stockExactBadge', { threshold: 5 })
  );

  // 修改库存展示触发 general-stock 脏态与路由离开确认
  stockPanel.exposed.selectMode('level');
  stockPanel.exposed.draftThreshold.value = 12;
  await Promise.resolve();
  syncSummaries();
  assert.equal(settingsView.state.dirtySections.value['general-stock'], true);
  assert.equal(settingsView.state.sectionBadges.value['general-stock']?.tone, 'warning');
  assert.equal(await leaveHook(), true);
  assert.equal(confirmCalls, 1);

  // 保存库存展示后静默同步干净的兑换须知面板至 v3，随后直接保存兑换须知无假 48205 冲突
  await stockPanel.exposed.submitPolicy();
  const stockSavedEv = [...stockPanel.emitted].reverse().find(item => item.event === 'saved');
  assert.ok(stockSavedEv);
  syncSummaries();
  settingsView.state.handleStockDisplaySaved(stockSavedEv.args[0]);
  assert.equal(policyPanel.exposed.lockVersion.value, '3');
  assert.equal(policyPanel.exposed.savedNotice.value, '初始平台须知');

  policyPanel.exposed.draftNotice.value = '更新后的平台须知';
  await policyPanel.exposed.submitPolicy();
  assert.equal(noticeSaves.length, 1);
  assert.equal(noticeSaves[0].lock_version, '3');
  assert.equal(policyPanel.exposed.lockVersion.value, '4');

  // 反向同步：当库存面板干净时静默更新至 v4；当库存面板有未保存草稿时保留草稿与旧版本号
  const policySavedEv = [...policyPanel.emitted].reverse().find(item => item.event === 'saved');
  settingsView.state.handlePolicySaved(policySavedEv.args[0]);
  assert.equal(stockPanel.exposed.lockVersion.value, '4');

  stockPanel.exposed.draftThreshold.value = 30;
  await Promise.resolve();
  syncSummaries();
  settingsView.state.handlePolicySaved({
    default_exchange_notice: '又一次更新',
    lock_version: '5',
    stock_display_mode: 'exact',
    low_stock_threshold: 5,
  });
  assert.equal(stockPanel.exposed.lockVersion.value, '4');
  assert.equal(stockPanel.exposed.draftThreshold.value, 30);
});

test('REQ-2026-044：买家货架/卡片/弹窗防反推与 48210 静默刷新 + 管理端预览三档与权限降级矩阵', async () => {
  // 1. shop-product-card.vue：level 模式 available_stock='' 不误判售罄且展示三档文案
  const cardProduct = {
    id: 'p-card',
    name: '测试礼品卡',
    category_id: 'c1',
    description: '',
    delivery_type: 'CARD',
    refundable: false,
  };
  const levelLowCard = mountSfc(
    'src/views/commerce/components/shop-product-card.vue',
    {},
    {
      props: {
        product: cardProduct,
        sku: {
          id: 's1',
          code: 'C1',
          name: '默认',
          points_price: '100',
          sale_revision: '1',
          available_stock: '',
          stock_status: 'LOW',
          stock_display_mode: 'level',
        },
        displayTitle: '测试礼品卡',
        categoryName: '卡密',
        balance: { id: 'a1', available: '500', status: 1 },
        canRedeem: true,
        actionDisabled: false,
      },
    }
  );
  assert.equal(levelLowCard.state.isUnavailable.value, false);
  assert.equal(levelLowCard.state.statusTagMeta.value?.label, t('commerce.shop.stockLevelLow'));
  assert.equal(levelLowCard.state.statusTagMeta.value?.type, 'warning');
  assert.equal(levelLowCard.state.ctaMeta.value.disabled, false);

  const levelOutCard = mountSfc(
    'src/views/commerce/components/shop-product-card.vue',
    {},
    {
      props: {
        product: cardProduct,
        sku: {
          id: 's2',
          code: 'C2',
          name: '默认',
          points_price: '100',
          sale_revision: '1',
          available_stock: '',
          stock_status: 'OUT_OF_STOCK',
          stock_display_mode: 'level',
        },
        displayTitle: '测试礼品卡',
        categoryName: '卡密',
        balance: { id: 'a1', available: '500', status: 1 },
        canRedeem: true,
        actionDisabled: false,
      },
    }
  );
  assert.equal(levelOutCard.state.isUnavailable.value, true);
  assert.equal(levelOutCard.state.statusTagMeta.value?.label, t('commerce.shop.stockZero'));
  assert.equal(levelOutCard.state.statusTagMeta.value?.type, 'danger');
  assert.equal(levelOutCard.state.ctaMeta.value.disabled, true);

  // 2. shop-redemption-modal.vue：level 模式有货（maxQuantity=100）保持步进器不退化限购 1 份
  const levelModal = mountSfc(
    'src/views/commerce/components/shop-redemption-modal.vue',
    {},
    {
      props: {
        modelValue: true,
        detail: {
          product: cardProduct,
          skus: [
            {
              id: 's1',
              code: 'C1',
              name: '默认',
              points_price: '100',
              sale_revision: '1',
              available_stock: '',
              stock_status: 'LOW',
              stock_display_mode: 'level',
            },
          ],
        },
        detailLoading: false,
        detailFailed: false,
        selected: {
          id: 's1',
          code: 'C1',
          name: '默认',
          points_price: '100',
          sale_revision: '1',
          available_stock: '',
          stock_status: 'LOW',
          stock_display_mode: 'level',
        },
        categoryName: '卡密',
        defaultNotice: '',
        quantity: 1,
        maxQuantity: 100,
        activeUnitPrice: '100',
        quoteTotal: '100',
        projectedBalance: '400',
        balance: { id: 'a1', available: '500', status: 1 },
        balanceLoading: false,
        canViewBalance: true,
        canRedeem: true,
        canDeliver: true,
        canViewSubscriptions: false,
        isVpnPurchase: false,
        vpnQuote: null,
        vpnQuoteLoading: false,
        vpnQuoteFailed: false,
        pointsFeedback: '',
        redeemError: '',
        changedQuote: '',
        pending: false,
        needsRecovery: false,
        submitting: false,
        canConfirm: true,
        completedOrder: null,
      },
    }
  );
  assert.equal(levelModal.state.showQuantityStepper.value, true);
  assert.equal(levelModal.state.availabilityTag.value?.label, t('commerce.shop.stockLevelLow'));
  assert.equal(levelModal.state.availabilityTag.value?.type, 'warning');

  // 3. shop.vue：level 模式 maxQuantity=100 且捕获 48210 后保错静默刷新详情并切换售罄态
  let detailCalls = 0;
  let listCalls = 0;
  const levelSkuInitial = {
    id: 'sku-level-1',
    code: 'L1',
    name: '默认',
    points_price: '50',
    sale_revision: '1',
    available_stock: '',
    stock_status: 'LOW',
    stock_display_mode: 'level',
  };
  const levelSkuSoldOut = { ...levelSkuInitial, stock_status: 'OUT_OF_STOCK' };
  const storeMap = new Map();
  const shopLevel = view(
    'shop',
    {
      '@/store/user': {
        useUserStore: () => ({
          tenantId: '000000',
          userInfo: { userId: 'u1' },
          permission: {},
          isAdmin: false,
        }),
      },
      '@/api/commerce/selfService': {
        getShopCategories: async () => ({ records: [] }),
        getShopProducts: async () => {
          listCalls += 1;
          return { records: [{ ...cardProduct, skus: [detailCalls >= 2 ? levelSkuSoldOut : levelSkuInitial] }], total: 1 };
        },
        getShopProduct: async () => {
          detailCalls += 1;
          return {
            product: cardProduct,
            skus: [detailCalls >= 2 ? levelSkuSoldOut : levelSkuInitial],
          };
        },
        getBuyerShopPolicy: async () => ({
          effective_exchange_notice: '买家生效须知',
          stock_display_mode: 'level',
          low_stock_threshold: 10,
        }),
        getVpnPurchasePreview: async () => ({}),
        getMyAsset: async () => ({ id: 'a1', available: '10000', status: 1 }),
        redeem: async () => {
          throw new BladeBusinessError(48210, '可用库存不足');
        },
      },
    },
    {
      sessionStorage: {
        getItem: k => storeMap.get(k) ?? null,
        setItem: (k, v) => storeMap.set(k, v),
        removeItem: k => storeMap.delete(k),
      },
    }
  );
  await shopLevel.state.open('p-card', 'sku-level-1', false);
  for (let i = 0; i < 4; i++) await Promise.resolve();
  assert.equal(shopLevel.state.maxQuantity.value, 100);
  shopLevel.state.quantity.value = 20;
  await shopLevel.state.confirm();
  for (let i = 0; i < 4; i++) await Promise.resolve();
  assert.equal(detailCalls, 2);
  assert.equal(listCalls, 1);
  assert.equal(shopLevel.state.redeemError.value, t('commerce.shop.errInsufficientStock'));
  assert.equal(shopLevel.state.selected.value?.stock_status, 'OUT_OF_STOCK');
  assert.equal(shopLevel.state.maxQuantity.value, 0);

  // exact 模式 48210 缩量钳位但保留错误提示
  let exactDetailCalls = 0;
  const exactStoreMap = new Map();
  const shopExact = view(
    'shop',
    {
      '@/store/user': {
        useUserStore: () => ({
          tenantId: '000000',
          userInfo: { userId: 'u2' },
          permission: {},
          isAdmin: false,
        }),
      },
      '@/api/commerce/selfService': {
        getShopCategories: async () => ({ records: [] }),
        getShopProducts: emptyPage,
        getShopProduct: async () => {
          exactDetailCalls += 1;
          return {
            product: cardProduct,
            skus: [
              {
                id: 'sku-exact-1',
                code: 'E1',
                name: '默认',
                points_price: '50',
                sale_revision: '1',
                available_stock: exactDetailCalls >= 2 ? '2' : '5',
                stock_status: 'LOW',
                stock_display_mode: 'exact',
              },
            ],
          };
        },
        getBuyerShopPolicy: async () => ({
          effective_exchange_notice: '',
          stock_display_mode: 'exact',
          low_stock_threshold: 5,
        }),
        getVpnPurchasePreview: async () => ({}),
        getMyAsset: async () => ({ id: 'a2', available: '10000', status: 1 }),
        redeem: async () => {
          throw new BladeBusinessError(48210, '可用库存不足');
        },
      },
    },
    {
      sessionStorage: {
        getItem: k => exactStoreMap.get(k) ?? null,
        setItem: (k, v) => exactStoreMap.set(k, v),
        removeItem: k => exactStoreMap.delete(k),
      },
    }
  );
  await shopExact.state.open('p-card', 'sku-exact-1', false);
  for (let i = 0; i < 4; i++) await Promise.resolve();
  shopExact.state.quantity.value = 4;
  await shopExact.state.confirm();
  for (let i = 0; i < 4; i++) await Promise.resolve();
  assert.equal(shopExact.state.maxQuantity.value, 2);
  assert.equal(shopExact.state.quantity.value, 2);
  assert.equal(shopExact.state.redeemError.value, t('commerce.shop.errInsufficientStock'));

  // 4. product-buyer-preview.vue：按策略渲染三档标签（含黄色 warning 低库存与 BigInt）
  const previewLevelLow = mountSfc(
    'src/views/commerce/components/product-buyer-preview.vue',
    {},
    {
      props: {
        name: '卡密预览',
        categoryName: '卡密',
        deliveryType: 'CARD',
        coverUrl: '',
        pointsPrice: '100',
        description: '',
        highlights: [],
        usageGuide: '',
        redeemUrl: '',
        noticeMode: 'default',
        exchangeNotice: '',
        defaultNotice: '',
        initialCardsCount: 3,
        existingStock: '5',
        stockDisplayMode: 'level',
        lowStockThreshold: 10,
      },
    }
  );
  assert.equal(previewLevelLow.exposed.shelfStatusTag.value.label, t('commerce.shop.stockLevelLow'));
  assert.equal(previewLevelLow.exposed.shelfStatusTag.value.type, 'warning');

  const previewExactLow = mountSfc(
    'src/views/commerce/components/product-buyer-preview.vue',
    {},
    {
      props: {
        name: '卡密预览',
        categoryName: '卡密',
        deliveryType: 'CARD',
        coverUrl: '',
        pointsPrice: '100',
        description: '',
        highlights: [],
        usageGuide: '',
        redeemUrl: '',
        noticeMode: 'default',
        exchangeNotice: '',
        defaultNotice: '',
        initialCardsCount: 0,
        existingStock: '8',
        stockDisplayMode: 'exact',
        lowStockThreshold: 10,
      },
    }
  );
  assert.equal(
    previewExactLow.exposed.shelfStatusTag.value.label,
    t('commerce.shop.stockLow', { count: '8' })
  );
  assert.equal(previewExactLow.exposed.shelfStatusTag.value.type, 'warning');

  // 5. product-editor-drawer.vue 与 product.vue 四组权限降级矩阵（无 403 噪音）
  const policyPermMatrix = [
    {
      name: 'exact settings:view -> getShopPolicy',
      user: { tenantId: '000000', permission: { 'commerce:settings:view': true }, isAdmin: false },
      expectSettings: 1,
      expectBuyer: 0,
      expectMode: 'level',
      expectThreshold: 12,
    },
    {
      name: 'shop:view only -> getBuyerShopPolicy',
      user: { tenantId: '000000', permission: { 'commerce:shop:view': true }, isAdmin: false },
      expectSettings: 0,
      expectBuyer: 1,
      expectMode: 'level',
      expectThreshold: 9,
    },
    {
      name: 'isAdmin without exact settings:view -> getBuyerShopPolicy',
      user: { tenantId: '000000', permission: {}, isAdmin: true },
      expectSettings: 0,
      expectBuyer: 1,
      expectMode: 'level',
      expectThreshold: 9,
    },
    {
      name: 'catalog:view only -> 0 policy requests, fallback exact/5',
      user: { tenantId: '000000', permission: { 'commerce:catalog:view': true }, isAdmin: false },
      expectSettings: 0,
      expectBuyer: 0,
      expectMode: 'exact',
      expectThreshold: 5,
    },
  ];
  const realPermUtil = evaluate(read('src/utils/permission.ts'));

  for (const tc of policyPermMatrix) {
    let settingsCalls = 0;
    let buyerCalls = 0;
    const settingsStub = {
      getShopPolicy: async () => {
        settingsCalls += 1;
        return {
          default_exchange_notice: '管理端须知',
          lock_version: '2',
          stock_display_mode: 'level',
          low_stock_threshold: 12,
        };
      },
    };
    const buyerStub = {
      getBuyerShopPolicy: async () => {
        buyerCalls += 1;
        return {
          effective_exchange_notice: '买家端须知',
          stock_display_mode: 'level',
          low_stock_threshold: 9,
        };
      },
    };

    const drawer = mountSfc(
      'src/views/commerce/components/product-editor-drawer.vue',
      {
        '@/store/user': { useUserStore: () => tc.user },
        '@/utils/permission': realPermUtil,
        '@/api/commerce/settings': settingsStub,
        '@/api/commerce/selfService': buyerStub,
      },
      { props: { modelValue: false, categories: [], canEdit: true } }
    );
    await drawer.state.loadPlatformPolicy();
    assert.equal(settingsCalls, tc.expectSettings, `drawer settings calls: ${tc.name}`);
    assert.equal(buyerCalls, tc.expectBuyer, `drawer buyer calls: ${tc.name}`);
    assert.equal(drawer.state.stockDisplayMode.value, tc.expectMode, `drawer mode: ${tc.name}`);
    assert.equal(
      drawer.state.lowStockThreshold.value,
      tc.expectThreshold,
      `drawer threshold: ${tc.name}`
    );

    settingsCalls = 0;
    buyerCalls = 0;
    const prod = view('product', {
      '@/store/user': { useUserStore: () => tc.user },
      '@/utils/permission': realPermUtil,
      '@/api/commerce/settings': settingsStub,
      '@/api/commerce/selfService': buyerStub,
      '@/api/commerce/catalog': {
        getCategories: async () => ({ records: [] }),
        getProducts: emptyPage,
        getProduct: async () => ({ product: cardProduct, skus: [] }),
      },
    });
    await prod.state.loadBuyerPreviewPolicy();
    assert.equal(settingsCalls, tc.expectSettings, `product settings calls: ${tc.name}`);
    assert.equal(buyerCalls, tc.expectBuyer, `product buyer calls: ${tc.name}`);
    assert.equal(
      prod.state.previewStockDisplayMode.value,
      tc.expectMode,
      `product mode: ${tc.name}`
    );
    assert.equal(
      prod.state.previewLowStockThreshold.value,
      tc.expectThreshold,
      `product threshold: ${tc.name}`
    );
  }
});

test('REQ-2026-047 FE-01：复合卡密解析降级、结构化导出、格式校验与本地清洗纯函数完整覆盖', () => {
  const fourFieldFormat = cardUsagePresentation.getCardFormatPreset('finished_account_4');
  assert.equal(fourFieldFormat.mode, 'structured');
  assert.equal(fourFieldFormat.delimiter, '----');
  assert.equal(fourFieldFormat.fields.length, 4);
  assert.equal(cardUsagePresentation.validateCardFormat(fourFieldFormat).valid, true);
  assert.equal(
    cardUsagePresentation.formatCardFormatSummary(fourFieldFormat),
    '账号----密码----辅助邮箱----2FA密钥'
  );
  assert.equal(cardUsagePresentation.formatCardFormatSummary({ mode: 'plain' }), '单行原样');

  assert.deepEqual(
    JSON.parse(
      JSON.stringify(
        cardUsagePresentation.validateCardFormat({
          mode: 'structured',
          delimiter: '   ',
          fields: fourFieldFormat.fields,
        })
      )
    ),
    { valid: false, reason: 'INVALID_DELIMITER' }
  );
  assert.equal(
    cardUsagePresentation.validateCardFormat({
      mode: 'structured',
      delimiter: '----',
      fields: [{ label: '账号', required: true, sensitive: false }],
    }).reason,
    'INVALID_FIELD_COUNT'
  );
  assert.equal(
    cardUsagePresentation.validateCardFormat({
      mode: 'structured',
      delimiter: '----',
      fields: [
        { label: '账号', required: true, sensitive: false },
        { label: '账号', required: false, sensitive: false },
      ],
    }).reason,
    'DUPLICATE_FIELD_LABEL'
  );
  assert.equal(
    cardUsagePresentation.validateCardFormat({
      mode: 'structured',
      delimiter: '----',
      fields: [
        { label: '账号', required: false, sensitive: false },
        { label: '密码', required: false, sensitive: true },
      ],
    }).reason,
    'NO_REQUIRED_FIELD'
  );

  const fullParsed = cardUsagePresentation.parseCardContent(
    'alice@x.test----Pass123----backup@x.test----TOTP99',
    fourFieldFormat
  );
  assert.equal(fullParsed.structured, true);
  assert.equal(fullParsed.entries.length, 4);
  assert.equal(fullParsed.entries[1].sensitive, true);
  assert.equal(fullParsed.entries[3].value, 'TOTP99');

  const partialParsed = cardUsagePresentation.parseCardContent(
    'bob@x.test----Pass456--------',
    fourFieldFormat
  );
  assert.equal(partialParsed.structured, true);
  assert.deepEqual(
    Array.from(partialParsed.entries, e => e.label),
    ['账号', '密码']
  );

  const tooFew = cardUsagePresentation.parseCardContent('PLAIN-RAW-CODE-ONLY', fourFieldFormat);
  assert.equal(tooFew.structured, false);
  assert.equal(tooFew.fallbackReason, 'TOO_FEW_SEGMENTS');
  assert.equal(tooFew.raw, 'PLAIN-RAW-CODE-ONLY');

  const tooMany = cardUsagePresentation.parseCardContent(
    'a----b----c----d----extra-segment-never-dropped',
    fourFieldFormat
  );
  assert.equal(tooMany.structured, false);
  assert.equal(tooMany.fallbackReason, 'TOO_MANY_SEGMENTS');
  assert.equal(tooMany.raw, 'a----b----c----d----extra-segment-never-dropped');

  const missingReq = cardUsagePresentation.parseCardContent(
    'alice@x.test--------backup@x.test',
    fourFieldFormat
  );
  assert.equal(missingReq.structured, false);
  assert.equal(missingReq.fallbackReason, 'MISSING_REQUIRED_FIELD');
  assert.equal(missingReq.raw, 'alice@x.test--------backup@x.test');

  const exported = cardUsagePresentation.buildCardExportText(
    {
      order: { order_no: 'ORD-V2-001' },
      item: {
        product_name: '成品号',
        sku_name: '四件套',
        quantity: 2,
        redeem_url: 'https://login.example.com',
        card_format: fourFieldFormat,
      },
    },
    [
      { unit_no: 1, card_content: 'alice@x.test----Pass123----backup@x.test----', buyer_used_time: '' },
      { unit_no: 2, card_content: 'LEGACY_RAW_LINE_NO_DELIM', buyer_used_time: '2026-12-06 10:00:00' },
    ],
    ['复制账号密码登录']
  );
  assert.match(exported, /#1 \[UNUSED\]\n {2}账号: alice@x\.test\n {2}密码: Pass123\n {2}辅助邮箱: backup@x\.test/);
  assert.match(exported, /#2 \[USED 2026-12-06 10:00:00\] LEGACY_RAW_LINE_NO_DELIM/);

  assert.equal(cardUsagePresentation.validateCardRedeemUrl('https://redeem.test/a'), true);
  assert.equal(cardUsagePresentation.validateCardRedeemUrl(`https://a.test/${'x'.repeat(500)}`), false);
  assert.equal(cardUsagePresentation.validateCardRedeemUrl('ftp://a.test/file'), false);

  assert.equal(
    cardImportCleaner.cleanReplaceDelimiter('a | b ｜ c\nx----y', 'pipe', '----'),
    'a----b----c\nx----y'
  );
  assert.equal(
    cardImportCleaner.cleanReplaceDelimiter('a--b--c\nx----y', 'double_dash', '----'),
    'a----b----c\nx----y'
  );
  assert.equal(
    cardImportCleaner.cleanReplaceDelimiter('a\tb\tc', 'tab', '----'),
    'a----b----c'
  );
  assert.equal(
    cardImportCleaner.cleanStripLinePrefixes(
      '1. 账号:alice@x.test | 密码:Pass123 | 辅助邮箱:https://mail.x.test/login',
      undefined,
      ['账号', '密码', '辅助邮箱']
    ),
    'alice@x.test | Pass123 | https://mail.x.test/login'
  );
  assert.equal(
    cardImportCleaner.cleanMergeBlankBlocks('a1\np1\n\na2\np2\nb2\n', '----'),
    'a1----p1\na2----p2----b2'
  );

  const previewOk = cardImportCleaner.previewCardFormatMapping(
    'alice@x.test----Pass123----backup@x.test',
    fourFieldFormat
  );
  assert.equal(previewOk.valid, true);
  assert.equal(previewOk.segmentCount, 3);
  assert.equal(previewOk.mappings[2].value, 'backup@x.test');

  const previewBad = cardImportCleaner.previewCardFormatMapping('only-one-part', fourFieldFormat);
  assert.equal(previewBad.valid, false);
  assert.equal(previewBad.fallbackReason, 'TOO_FEW_SEGMENTS');

  assert.deepEqual(
    Array.from(helpers.parseCardFile('cards.txt', csv('\uFEFFline1\r\nline2\r\n\r\n'))),
    ['line1', 'line2']
  );
  assert.throws(() => helpers.parseCardTxt(new Uint8Array([0xff]).buffer));
});

test('REQ-2026-047 FE-02~FE-05：格式编辑器、取货分项遮罩降级、库存工作台三视角/盲索引/批量与导入清洗全链路回归', async () => {
  const fmtEditor = mountSfc(
    'src/views/commerce/components/card-format-editor.vue',
    {},
    {
      props: {
        modelValue: { mode: 'plain', delimiter: '', fields: [] },
        existingStockCount: 5,
      },
    }
  );
  fmtEditor.state.applyPreset('finished_account_4');
  const lastFmt = fmtEditor.emitted.filter(e => e.event === 'update:modelValue').at(-1)?.args[0];
  assert.equal(lastFmt.mode, 'structured');
  assert.equal(lastFmt.fields.length, 4);

  const fourFormat = cardUsagePresentation.getCardFormatPreset('finished_account_4');
  const workspace = mountSfc(
    'src/views/commerce/components/card-use-workspace.vue',
    {
      '@/api/commerce/selfService': {
        getMyDelivery: async () => ({
          records: [
            {
              unit_no: 1,
              delivery_type: 'CARD',
              card_content: 'u1@x.test----SecretPass----rec@x.test----2FAKEY',
              entitlement_id: '',
              buyer_used_time: '',
            },
            {
              unit_no: 2,
              delivery_type: 'CARD',
              card_content: 'MALFORMED_SINGLE_LINE_MUST_NOT_TRUNCATE',
              entitlement_id: '',
              buyer_used_time: '',
            },
          ],
        }),
        markMyDeliveryUsed: async (_id, unitNo, used) => ({
          order_id: 'ord-1',
          unit_no: unitNo,
          buyer_used_time: used ? '2026-12-06T10:00:00Z' : '',
          card_used_count: used ? 1 : 0,
        }),
      },
    },
    {
      props: {
        order: {
          order: { id: 'ord-1', order_no: 'P-ORD-1', card_used_count: 0 },
          item: {
            product_name: 'AI 成品号',
            sku_name: '四件套',
            quantity: 2,
            points_price: '500',
            delivery_type: 'CARD',
            redeem_url: 'https://ai.example.com',
            usage_button_text: '前往登录',
            card_format: fourFormat,
          },
          settlement_id: 's1',
          asset_entry_id: 'e1',
        },
        canDeliver: true,
        autoReveal: true,
      },
    }
  );
  await workspace.state.revealCards();
  const parsed1 = workspace.state.parsedUnitFor(workspace.state.units.value[0]);
  const parsed2 = workspace.state.parsedUnitFor(workspace.state.units.value[1]);
  assert.equal(parsed1.structured, true);
  assert.equal(parsed1.entries[0].sensitive, false);
  assert.equal(parsed1.entries[1].sensitive, true);
  assert.equal(parsed2.structured, false);
  assert.equal(parsed2.raw, 'MALFORMED_SINGLE_LINE_MUST_NOT_TRUNCATE');

  const routeReplacements = [];
  const lookupCalls = [];
  const batchDeleteCalls = [];
  const scopeCalls = [];
  const inv = mountSfc(
    'src/views/commerce/inventory.vue',
    {
      './adminSupport': {
        useCommerceAction: () => vue.ref(true),
        useConfirmedAction: () => ({
          busy: vue.ref(false),
          run: async (_prompt, fn) => await fn(),
        }),
        versionConflict: error => error?.code === 48205,
      },
      'vue-router': {
        useRouter: () => ({
          push() {},
          replace: arg => routeReplacements.push(arg),
        }),
        useRoute: () => ({ query: { product_id: '10', sku_id: '101' } }),
      },
      '@/api/commerce/inventory': {
        getInventorySkuOptions: async () => ({
          records: [
            {
              product_id: '10',
              product_code: 'P10',
              product_name: '卡密商品',
              product_status: 2,
              sku_id: '101',
              sku_code: 'S101',
              sku_name: '美区',
              sku_status: 1,
              available_count: 2,
              sold_count: 1,
              disabled_count: 1,
              stock_status: 'LOW',
              effective_card_format: fourFormat,
            },
          ],
          total_skus: 1,
          total_available: 2,
          total_sold: 1,
          total_disabled: 1,
          low_stock_threshold: 5,
        }),
        getCards: async () => ({
          records: [
            { id: 'c1', sku_id: '101', batch_id: 'b1', masked_content: '******', status: 1 },
            { id: 'c2', sku_id: '101', batch_id: 'b1', masked_content: '******', status: 2, order_id: 'ord-1', order_no: 'P-ORD-1' },
          ],
          total: 2,
          status_counts: { all: 2, available: 1, sold: 1, disabled: 0 },
        }),
        getCardBatches: async () => ({
          records: [
            {
              id: 'b1',
              sku_id: '101',
              source_name: '采购批1',
              card_count: 3,
              available_count: 1,
              sold_count: 1,
              disabled_count: 1,
              create_time: '2026-12-06T08:00:00Z',
            },
          ],
          total: 1,
        }),
        lookupCardByContent: async payload => {
          lookupCalls.push(payload);
          return {
            records: [
              { id: 'c2', sku_id: '101', batch_id: 'b1', masked_content: '******', status: 2, order_no: 'P-ORD-1' },
            ],
          };
        },
        batchDeleteCards: async ids => {
          batchDeleteCalls.push(ids);
          return { succeeded_count: ids.length, skipped_count: 0, skipped_sold_count: 0, failed_count: 0 };
        },
        batchOperateCardsByScope: async payload => {
          scopeCalls.push(payload);
          return { succeeded_count: 1, skipped_count: 1, skipped_sold_count: 1, failed_count: 0 };
        },
        batchSetCardStatus: async () => ({ succeeded_count: 0, skipped_count: 0, skipped_sold_count: 0, failed_count: 0 }),
        setCardStatus: async () => ({}),
        transferCards: async () => ({ succeeded_count: 1, skipped_count: 0, skipped_sold_count: 0, failed_count: 0 }),
      },
    },
    { runMounted: true }
  );
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(inv.state.isCardSelectable({ id: 'c2', status: 2 }), false);
  assert.equal(inv.state.isCardSelectable({ id: 'c1', status: 1 }), true);

  inv.state.lookupText.value = 'TOP-SECRET-CARD-PLAINTEXT';
  await inv.state.runLookup();
  assert.equal(inv.state.lookupActive.value, true);
  assert.equal(lookupCalls.at(-1).card_content, 'TOP-SECRET-CARD-PLAINTEXT');
  for (const r of routeReplacements) {
    assert.equal(JSON.stringify(r).includes('TOP-SECRET-CARD-PLAINTEXT'), false);
  }

  inv.state.handleCardSelectionChange([
    { id: 'c1', sku_id: '101', status: 1 },
    { id: 'c2', sku_id: '101', status: 2 },
  ]);
  await inv.state.runBatchDelete();
  assert.deepEqual(Array.from(batchDeleteCalls[0]), ['c1']);

  inv.state.handleBatchRowAction('deleteUnsold', { id: 'b1', source_name: '采购批1' });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(JSON.parse(JSON.stringify(scopeCalls[0])), {
    action: 'delete_unsold',
    batch_id: 'b1',
  });

  const v2Previews = [];
  const impV2 = mountSfc('src/views/commerce/components/card-import-dialog.vue', {
    '@/api/commerce/inventory': {
      getInventorySkuOptions: async () => ({
        records: [
          {
            product_id: '10',
            product_code: 'P10',
            product_name: 'AI 成品号',
            product_status: 2,
            sku_id: '101',
            sku_code: 'S101',
            sku_name: '四件套',
            sku_status: 1,
            available_count: 0,
            sold_count: 0,
            disabled_count: 0,
            effective_card_format: fourFormat,
          },
        ],
      }),
      previewCards: async input => {
        v2Previews.push(JSON.parse(JSON.stringify(input)));
        return {
          valid: true,
          count: input.contents.length,
          accepted_count: 1,
          skipped_duplicate_count: 1,
          skipped_exists_count: 0,
          relaxed_fallback_count: input.strict_format ? 0 : 1,
          error_count: 0,
          errors: [],
          preview_digest: 'd-v2',
        };
      },
      importCards: async () => ({ id: 'b-new', card_count: 1 }),
    },
  });
  impV2.state.form.value = { validate: async () => true, clearValidate() {} };
  impV2.exposed.openGlobal('101');
  await new Promise(resolve => setTimeout(resolve, 0));
  impV2.state.manualText.value = '1. 账号:a@x.test | 密码:p1\n2. 账号:a@x.test | 密码:p1';
  impV2.state.cleanerSourceDelimiter.value = 'pipe';
  await impV2.state.applyReplaceDelimiter();
  await impV2.state.applyStripPrefixes();
  assert.equal(impV2.state.manualText.value, 'a@x.test----p1\na@x.test----p1');
  impV2.state.strictFormat.value = false;
  impV2.state.skipDuplicates.value = true;
  await impV2.state.runPreview();
  assert.equal(v2Previews.at(-1).skip_duplicates, true);
  assert.equal(v2Previews.at(-1).strict_format, false);
  assert.equal(impV2.state.preview.value.skipped_duplicate_count, 1);
  assert.equal(impV2.state.preview.value.relaxed_fallback_count, 1);
});

test('H4 + M2 回归：全局路由守卫重定向纯支付管理员旧书签，且商城设置页精简跳板卡不额外请求支付接口', async () => {
  // 1. router/views/index.ts 不得静态注册 /commerce/settings，settings.vue 保留组件内跳转兜底
  const staticRoutesSrc = read('src/router/views/index.ts');
  assert.equal(staticRoutesSrc.includes('/commerce/settings'), false);
  const settingsSrc = read('src/views/commerce/settings.vue');
  assert.equal(settingsSrc.includes('isLegacyPaymentSection(currentRaw) && perms.canViewPayment'), true);
  assert.equal(settingsSrc.includes('paymentSummary'), false);
  assert.equal(settingsSrc.includes('getPaymentSettings'), false);

  // 2. permission.ts 守卫：纯支付管理员访问 /commerce/settings?section=payment-routing 直接重定向到 /commerce/payment-settings?tab=routing
  let beforeEachGuard;
  const routerStub = {
    $dynamicRouter: {
      isMenuInstalled: () => true,
      formatRoutes() {},
      generateTitle: () => 'title',
      setTitle() {},
    },
    beforeEach(fn) {
      beforeEachGuard = fn;
    },
    afterEach() {},
    onError() {},
  };
  const userStore = {
    hasUserInfo: true,
    menusLoaded: true,
    menuAll: [],
    permission: { 'commerce:payment:settings:view': true },
    EnsureSession: async () => {},
    GetUserInfo: async () => {},
    GetMenu: async () => {},
  };
  const { setupPermissionGuards } = evaluate(read('src/permission.ts'), {
    nprogress: { default: { configure() {}, start() {}, done() {} } },
    'nprogress/nprogress.css': {},
    '@/store/common': { useCommonStore: () => ({ isLock: false, setMenuVisible() {}, setSearch() {} }) },
    '@/store/tags': { useTagsStore: () => ({ addTag() {} }) },
    '@/store/user': { useUserStore: () => userStore },
    '@/utils/auth': { getToken: () => 'token-1' },
    '@/router/dynamic-router': { clearDynamicRoutes() {} },
    '@/utils/workspaceView': {
      isAdminWorkspace: () => false,
      isWorkspaceHomePath: () => false,
      resolveWorkspaceHomeTitle: translate => translate('route.dashboard'),
    },
    '@/views/commerce/settingsNavigation': settingsNavigation,
  });
  setupPermissionGuards(routerStub, {});

  const redirected = await beforeEachGuard({
    path: '/commerce/settings',
    query: { section: 'payment-routing' },
    meta: {},
    matched: [],
  });
  assert.deepEqual(JSON.parse(JSON.stringify(redirected)), {
    path: '/commerce/payment-settings',
    query: { tab: 'routing' },
    replace: true,
  });

  // 非支付旧 section（无匹配动态路由）落入 /404
  const nonPayment = await beforeEachGuard({
    path: '/commerce/settings',
    query: { section: 'general-sales' },
    meta: {},
    matched: [],
  });
  assert.deepEqual(JSON.parse(JSON.stringify(nonPayment)), { path: '/404', replace: true });

  // 无 commerce:payment:settings:view 权限访问旧书签落入 /404
  userStore.permission = {};
  const noPerm = await beforeEachGuard({
    path: '/commerce/settings',
    query: { section: 'payment-providers' },
    meta: {},
    matched: [],
  });
  assert.deepEqual(JSON.parse(JSON.stringify(noPerm)), { path: '/404', replace: true });
});

test('WO-07 H21: recharge-orders.vue 严格对齐 exact_permission 移除 isAdmin 放开，listRefundReviews 支持静默预取', async () => {
  const rechargePresentation = evaluate(read('src/views/commerce/rechargePresentation.ts'));
  const promoPresentation = evaluate(read('src/views/commerce/promoPresentation.ts'), {
    '@/lang': { t },
    './rechargePresentation': rechargePresentation,
  });

  // 1. 仅 isAdmin=true 但无精准权限码时 effectiveCanViewRefundReview 必须为 false
  const userState = vue.reactive({ permission: {}, isAdmin: true });
  const { state: rechargeState } = mountSfc(
    'src/views/commerce/components/recharge-orders.vue',
    {
      'vue-i18n': { useI18n: () => ({ t, te: key => t(key) !== key }) },
      '@/store/user': { useUserStore: () => userState },
      '@/api/commerce/payment': {
        getAdminRecharges: emptyPage,
        getAdminRecharge: async () => null,
        refundRecharge: async () => ({}),
      },
      '../promoPresentation': promoPresentation,
      '../rechargePresentation': rechargePresentation,
      '../selfServicePresentation': {
        ...selfServicePresentation,
        formatDateTime: value => (value ? String(value) : '—'),
      },
    },
    { runMounted: false }
  );
  assert.equal(rechargeState.effectiveCanViewRefundReview.value, false);

  userState.isAdmin = false;
  userState.permission = { 'commerce:payment:refund': true };
  assert.equal(rechargeState.effectiveCanViewRefundReview.value, true);

  userState.permission = { 'commerce:payment:recharge:view': true };
  assert.equal(rechargeState.effectiveCanViewRefundReview.value, true);

  // 2. payment.ts listRefundReviews(..., true) 透传 quiet silentError
  const getCalls = [];
  const paymentApi = evaluate(read('src/api/commerce/payment.ts'), {
    '@/axios': {
      default: {
        get: async (url, config) => {
          getCalls.push({ url, config });
          return { data: { data: { records: [], total: '0' } } };
        },
        post: async () => ({ data: { data: {} } }),
      },
    },
  });
  await paymentApi.listRefundReviews(1, 1, { state: 'PENDING_REVIEW' }, true);
  assert.deepEqual(JSON.parse(JSON.stringify(getCalls[0].config)), {
    params: { current: 1, size: 1, state: 'PENDING_REVIEW' },
    meta: { silentError: true },
  });
});

test('商品封面预签名直链加载 useCommerceCoverUrl、product-cover-thumb 与 product-editor-drawer 集成回归', async () => {
  const requests = [];
  let urlSeq = 0;
  let currentSession = { generation: 'gen-1', tenantId: '000000' };
  let responder = async (params, config) => {
    requests.push({ params, config });
    urlSeq += 1;
    return {
      url: `https://oss.example.com/blade/cover-${params.attachId || params.objectKey}?v=${urlSeq}`,
      objectKey: `000000/cover-${params.attachId || params.objectKey}.png`,
      expires: 900,
      direct: true,
      storageDriver: 'minio',
    };
  };
  const unmountCallbacks = [];
  const vueWithUnmount = {
    ...hooks,
    onBeforeUnmount: fn => unmountCallbacks.push(fn),
  };

  const coverUrlModule = evaluate(read('src/views/commerce/useCommerceCoverUrl.ts'), {
    vue: vueWithUnmount,
    '@/api/resource/file': {
      getPresignedDownload: async (params, config) => responder(params, config),
    },
    '@/utils/session': {
      getAuthSession: () => currentSession,
      subscribeAuthSession: () => () => {},
    },
    './selfServicePresentation': selfServicePresentation,
  });
  const { useCommerceCoverUrl, clearCommerceCoverCache } = coverUrlModule;
  clearCommerceCoverCache();

  // 1. 同会话并发加载同一 /blade-commerce/shop/cover 路径仅发 1 次预签名直链请求
  const srcA = vue.ref('/blade-commerce/shop/cover?id=123');
  const srcB = vue.ref('/blade-commerce/shop/cover?id=123');
  const resA = useCommerceCoverUrl(() => srcA.value);
  const resB = useCommerceCoverUrl(() => srcB.value);
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(requests.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(requests[0].params)), {
    attachId: '123',
    disposition: 'inline',
  });
  assert.equal(requests[0].config?.silentError, true);
  assert.equal(resA.resolvedSrc.value, 'https://oss.example.com/blade/cover-123?v=1');
  assert.equal(resB.resolvedSrc.value, resA.resolvedSrc.value);
  assert.equal(resA.failed.value, false);

  // 2. 外部 HTTPS 图片直出，不触发预签名请求
  srcA.value = 'https://cdn.example.com/icon.png';
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(requests.length, 1);
  assert.equal(resA.resolvedSrc.value, 'https://cdn.example.com/icon.png');
  assert.equal(resA.failed.value, false);

  // 3. 签发失败或返回空 URL 不写入缓存，后续重试可恢复
  responder = async (params, config) => {
    requests.push({ params, config });
    return { url: '', objectKey: '', expires: 0, direct: true, storageDriver: 'minio' };
  };
  const srcErr = vue.ref('/blade-commerce/shop/cover?id=404');
  const resErr = useCommerceCoverUrl(() => srcErr.value);
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(resErr.resolvedSrc.value, '');
  assert.equal(resErr.failed.value, true);

  responder = async (params, config) => {
    requests.push({ params, config });
    urlSeq += 1;
    return {
      url: `https://oss.example.com/blade/cover-${params.attachId}?v=${urlSeq}`,
      objectKey: `000000/cover-${params.attachId}.webp`,
      expires: 900,
      direct: true,
      storageDriver: 'minio',
    };
  };
  srcErr.value = '';
  await new Promise(resolve => setTimeout(resolve, 0));
  srcErr.value = '/blade-commerce/shop/cover?id=404';
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(resErr.resolvedSrc.value, 'https://oss.example.com/blade/cover-404?v=2');
  assert.equal(resErr.failed.value, false);

  // 4. 会话/租户切换时清空旧缓存并重新签发
  currentSession = { generation: 'gen-2', tenantId: '100001' };
  srcB.value = '/blade-commerce/shop/cover?id=999';
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(resB.resolvedSrc.value, 'https://oss.example.com/blade/cover-999?v=3');
  const prevReqCount = requests.length;
  srcA.value = '/blade-commerce/shop/cover?id=123';
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(requests.length, prevReqCount + 1, '切租户后旧会话封面缓存必须清空并重签');
  unmountCallbacks.forEach(fn => fn());
  clearCommerceCoverCache();

  // 5. product-cover-thumb.vue 使用 useCommerceCoverUrl 渲染与失败降级
  const thumbSuccess = mountSfc(
    'src/views/commerce/components/product-cover-thumb.vue',
    {
      '../useCommerceCoverUrl': {
        parseCommerceCoverAttachId: coverUrlModule.parseCommerceCoverAttachId,
        useCommerceCoverUrl: () => ({
          resolvedSrc: vue.ref('https://oss.example.com/blade/thumb-ok.png?sig=1'),
          failed: vue.ref(false),
          invalidateAndRetry: async () => true,
        }),
      },
    },
    { props: { coverUrl: '/blade-commerce/shop/cover?id=1', size: 'xl' } }
  );
  assert.equal(thumbSuccess.state.resolvedSrc.value, 'https://oss.example.com/blade/thumb-ok.png?sig=1');
  assert.equal(thumbSuccess.state.fetchFailed.value, false);
  assert.equal(thumbSuccess.state.iconSize.value, 24);
  assert.match(thumbSuccess.template, /resolvedSrc && !loadFailed && !fetchFailed/);

  const thumbFailed = mountSfc(
    'src/views/commerce/components/product-cover-thumb.vue',
    {
      '../useCommerceCoverUrl': {
        parseCommerceCoverAttachId: coverUrlModule.parseCommerceCoverAttachId,
        useCommerceCoverUrl: () => ({
          resolvedSrc: vue.ref(''),
          failed: vue.ref(true),
          invalidateAndRetry: async () => false,
        }),
      },
    },
    { props: { coverUrl: '/blade-commerce/shop/cover?id=1', size: 'md' } }
  );
  assert.equal(thumbFailed.state.resolvedSrc.value, '');
  assert.equal(thumbFailed.state.fetchFailed.value, true);

  // 6. product-editor-drawer.vue 复用 product-cover-thumb 且不再裸用 :src="safeCoverUrl"
  const drawerSource = read('src/views/commerce/components/product-editor-drawer.vue');
  assert.match(drawerSource, /<product-cover-thumb/);
  assert.equal(drawerSource.includes(':src="safeCoverUrl"'), false);
});

test('REQ-2026-049 (FE-01/FE-02)：货架模式归一化、有效封面回退、分组聚合与 4:3 封面原语', async () => {
  const presentation = selfServicePresentation;
  assert.equal(presentation.DEFAULT_SHELF_DISPLAY_MODE, 'flat');
  assert.equal(presentation.normalizeShelfDisplayMode(undefined), 'flat');
  assert.equal(presentation.normalizeShelfDisplayMode(''), 'flat');
  assert.equal(presentation.normalizeShelfDisplayMode('legacy'), 'flat');
  assert.equal(presentation.normalizeShelfDisplayMode('flat'), 'flat');
  assert.equal(presentation.normalizeShelfDisplayMode('grouped'), 'grouped');

  // 有效封面优先级：SKU effective_cover_url -> SKU cover_url -> Product cover_url -> 空串，且过滤非法协议
  assert.equal(
    presentation.resolveEffectiveSkuCover(
      {
        effective_cover_url: '/blade-commerce/shop/cover?id=20',
        cover_url: '/blade-commerce/shop/cover?id=19',
      },
      { cover_url: '/blade-commerce/shop/cover?id=10' }
    ),
    '/blade-commerce/shop/cover?id=20'
  );
  assert.equal(
    presentation.resolveEffectiveSkuCover(
      { effective_cover_url: '', cover_url: '' },
      { cover_url: '/blade-commerce/shop/cover?id=10' }
    ),
    '/blade-commerce/shop/cover?id=10'
  );
  assert.equal(
    presentation.resolveEffectiveSkuCover(
      { effective_cover_url: 'javascript:alert(1)', cover_url: 'data:image/svg+xml,bad' },
      { cover_url: 'https://cdn.example.com/spu.webp' }
    ),
    'https://cdn.example.com/spu.webp'
  );

  // toShopShelfItems 双模式（含 BigInt 价格区间、6 规格收口 4+2 与首个可售 defaultSku）
  const multiSkuProduct = {
    id: 'p-stream',
    name: '云端流媒体会员',
    category_id: 'c1',
    delivery_type: 'CARD',
    description: '',
    cover_url: '/blade-commerce/shop/cover?id=100',
    skus: [
      {
        id: 's1',
        code: 'us-soldout',
        name: '美区售罄档',
        points_price: '9007199254740993',
        sale_revision: '1',
        available_stock: '0',
        cover_url: '/blade-commerce/shop/cover?id=101',
        effective_cover_url: '/blade-commerce/shop/cover?id=101',
      },
      {
        id: 's2',
        code: 'jp-30d',
        name: '日区月卡',
        points_price: '9007199254740995',
        sale_revision: '1',
        available_stock: '8',
        cover_url: '/blade-commerce/shop/cover?id=102',
        effective_cover_url: '/blade-commerce/shop/cover?id=102',
      },
      {
        id: 's3',
        code: 'hk-90d',
        name: '港区季卡',
        points_price: '9007199254740999',
        sale_revision: '1',
        available_stock: '5',
        cover_url: '',
        effective_cover_url: '/blade-commerce/shop/cover?id=100',
      },
      {
        id: 's4',
        code: 'sg-180d',
        name: '新坡半年卡',
        points_price: '9007199254741005',
        sale_revision: '1',
        available_stock: '3',
        cover_url: '',
        effective_cover_url: '/blade-commerce/shop/cover?id=100',
      },
      {
        id: 's5',
        code: 'eu-365d',
        name: '欧区年卡',
        points_price: '9007199254741010',
        sale_revision: '1',
        available_stock: '2',
      },
      {
        id: 's6',
        code: 'uk-vip',
        name: '英区尊享卡',
        points_price: '9007199254741020',
        sale_revision: '1',
        available_stock: '1',
      },
    ],
  };

  const flatItems = presentation.toShopShelfItems([multiSkuProduct], 'flat');
  assert.equal(flatItems.length, 6);
  assert.equal(flatItems[0].mode, 'flat');
  assert.equal(flatItems[0].coverUrl, '/blade-commerce/shop/cover?id=101');
  assert.equal(flatItems[2].coverUrl, '/blade-commerce/shop/cover?id=100');
  assert.equal(flatItems[0].skuPreviews.length, 0);

  const defaultItems = presentation.toShopShelfItems([multiSkuProduct], undefined);
  assert.equal(defaultItems.length, 6);

  const groupedItems = presentation.toShopShelfItems([multiSkuProduct], 'grouped');
  assert.equal(groupedItems.length, 1);
  const grouped = groupedItems[0];
  assert.equal(grouped.mode, 'grouped');
  assert.equal(grouped.key, 'p-stream');
  assert.equal(grouped.coverUrl, '/blade-commerce/shop/cover?id=100');
  assert.equal(grouped.defaultSku.id, 's2');
  assert.equal(grouped.sku.id, 's2');
  assert.equal(grouped.minPriceFen, '9007199254740993');
  assert.equal(grouped.maxPriceFen, '9007199254741020');
  assert.equal(grouped.hasPriceRange, true);
  assert.equal(grouped.skuPreviews.length, 4);
  assert.equal(grouped.extraSkuCount, 2);
  assert.equal(grouped.skuPreviews[0].hasOwnCover, true);
  assert.equal(grouped.skuPreviews[2].hasOwnCover, false);

  // saveShopShelfDisplayPolicy API 契约校验
  const postCalls = [];
  const settingsApiModule = evaluate(read('src/api/commerce/settings.ts'), {
    '@/axios': {
      default: {
        get: async () => ({ data: { data: {} } }),
        post: async (url, data, config) => {
          postCalls.push({ url, data, config });
          return {
            data: {
              data: {
                default_exchange_notice: '',
                lock_version: '4',
                shelf_display_mode: data.shelf_display_mode,
              },
            },
          };
        },
      },
    },
    '@/api/runtimeSettings': { runtimeSettingsAPI: () => ({}) },
  });
  const savedShelf = await settingsApiModule.saveShopShelfDisplayPolicy({
    shelf_display_mode: 'grouped',
    lock_version: '3',
  });
  assert.equal(postCalls.length, 1);
  assert.equal(postCalls[0].url, '/blade-commerce/settings/shelf-display');
  assert.equal(postCalls[0].data.shelf_display_mode, 'grouped');
  assert.equal(postCalls[0].data.lock_version, '3');
  assert.equal(postCalls[0].config?.meta?.silentError, true);
  assert.equal(savedShelf.shelf_display_mode, 'grouped');

  // FE-02 product-cover-thumb.vue：默认 4:3、fluid 大图兜底文案、interactive 与 reduced-motion
  const fluidFallback = mountSfc(
    'src/views/commerce/components/product-cover-thumb.vue',
    {
      '../useCommerceCoverUrl': {
        useCommerceCoverUrl: () => ({
          resolvedSrc: vue.ref(''),
          failed: vue.ref(false),
        }),
      },
    },
    {
      props: {
        coverUrl: '',
        deliveryType: 'SERVICE',
        size: 'fluid',
        interactive: true,
        frameless: true,
        showFallbackLabel: true,
      },
    }
  );
  assert.equal(fluidFallback.state.ratioClass.value, 'wide');
  assert.equal(fluidFallback.state.toneClass.value, 'service');
  assert.equal(fluidFallback.state.iconSize.value, 28);
  assert.equal(fluidFallback.state.hasImage.value, false);
  assert.match(fluidFallback.state.resolvedFallbackLabel.value, /默认封面/);
  const thumbSource = read('src/views/commerce/components/product-cover-thumb.vue');
  assert.match(thumbSource, /aspect-ratio:\s*4\s*\/\s*3/);
  assert.match(thumbSource, /prefers-reduced-motion:\s*reduce/);
  assert.match(thumbSource, /scale\(1\.03\)/);
  assert.match(thumbSource, /<slot name="overlay"/);
});

test('REQ-2026-049 (FE-03)：commerce-shelf-display.vue 默认 flat、48205 冲突与 settings.vue 三面板静默版本同步', async () => {
  let failLoad = true;
  let nextSaveError = null;
  let serverPolicy = {
    default_exchange_notice: '初始平台须知',
    lock_version: '2',
    stock_display_mode: 'exact',
    low_stock_threshold: 5,
    shelf_display_mode: undefined,
  };
  const noticeSaves = [];
  const stockSaves = [];
  const shelfSaves = [];
  const conflictNotifications = [];
  const settingsApi = {
    getShopPolicy: async () => {
      if (failLoad) throw new Error('network failed');
      return { ...serverPolicy };
    },
    saveShopPolicy: async payload => {
      noticeSaves.push(payload);
      serverPolicy = {
        ...serverPolicy,
        default_exchange_notice: payload.default_exchange_notice,
        lock_version: String(Number(serverPolicy.lock_version) + 1),
      };
      return { ...serverPolicy };
    },
    saveShopStockDisplayPolicy: async payload => {
      stockSaves.push(payload);
      serverPolicy = {
        ...serverPolicy,
        stock_display_mode: payload.stock_display_mode,
        low_stock_threshold: payload.low_stock_threshold,
        lock_version: String(Number(serverPolicy.lock_version) + 1),
      };
      return { ...serverPolicy };
    },
    saveShopShelfDisplayPolicy: async payload => {
      if (nextSaveError) {
        const err = nextSaveError;
        nextSaveError = null;
        throw err;
      }
      shelfSaves.push(payload);
      serverPolicy = {
        ...serverPolicy,
        shelf_display_mode: payload.shelf_display_mode,
        lock_version: String(Number(serverPolicy.lock_version) + 1),
      };
      return { ...serverPolicy };
    },
  };

  // 1. 独立面板：加载失败阻断、缺省归回 flat、保存成功、48205 冲突、只读锁定
  const standalone = mountSfc(
    'src/views/commerce/components/commerce-shelf-display.vue',
    {
      '@/api/commerce/settings': settingsApi,
      '@/utils/feedback': {
        ...createFeedbackStub(),
        notifyConflictReload: opts => conflictNotifications.push(opts),
      },
    },
    { props: { canEdit: true }, runMounted: true }
  );
  for (let i = 0; i < 4; i++) await Promise.resolve();
  assert.equal(standalone.exposed.policyLoadError.value, true);
  assert.equal(standalone.exposed.controlsDisabled.value, true);
  assert.equal(standalone.exposed.canSubmit.value, false);

  failLoad = false;
  await standalone.exposed.loadPolicy();
  assert.equal(standalone.exposed.policyLoadError.value, false);
  assert.equal(standalone.exposed.savedMode.value, 'flat');
  assert.equal(standalone.exposed.draftMode.value, 'flat');
  assert.equal(standalone.exposed.hasDirtyDraft(), false);

  standalone.exposed.selectMode('grouped');
  assert.equal(standalone.exposed.hasDirtyDraft(), true);
  assert.equal(standalone.exposed.canSubmit.value, true);

  standalone.exposed.restoreDefaultDraft();
  assert.equal(standalone.exposed.draftMode.value, 'flat');
  assert.equal(standalone.exposed.hasDirtyDraft(), false);

  standalone.exposed.selectMode('grouped');
  nextSaveError = new BladeBusinessError(48205, 'conflict');
  await standalone.exposed.submitPolicy();
  assert.equal(standalone.exposed.policyConflict.value, true);
  assert.equal(conflictNotifications.length, 1);

  await standalone.exposed.loadPolicy();
  assert.equal(standalone.exposed.policyConflict.value, false);
  standalone.exposed.selectMode('grouped');
  await standalone.exposed.submitPolicy();
  assert.equal(shelfSaves.length, 1);
  assert.equal(shelfSaves[0].shelf_display_mode, 'grouped');
  assert.equal(shelfSaves[0].lock_version, '2');
  assert.equal(standalone.exposed.savedMode.value, 'grouped');
  assert.equal(standalone.exposed.lockVersion.value, '3');
  assert.equal(standalone.exposed.hasDirtyDraft(), false);

  const ro = mountSfc(
    'src/views/commerce/components/commerce-shelf-display.vue',
    { '@/api/commerce/settings': settingsApi },
    { props: { canEdit: false }, runMounted: true }
  );
  for (let i = 0; i < 4; i++) await Promise.resolve();
  assert.equal(ro.exposed.controlsDisabled.value, true);
  assert.equal(ro.exposed.canSubmit.value, false);

  // 2. settings.vue 三面板联动：general-shelf 角标/健康快照/离开拦截与三向 lock_version 静默同步
  let leaveHook = null;
  let confirmCalls = 0;
  const userStore = vue.reactive({
    tenantId: '000000',
    userInfo: { userId: '1' },
    sessionGeneration: 'g1',
    permission: { 'commerce:settings:view': true, 'commerce:settings:edit': true },
    isAdmin: false,
  });
  const settingsView = mountSfc(
    'src/views/commerce/settings.vue',
    {
      '@/store/user': { useUserStore: () => userStore },
      'vue-router': {
        useRoute: () => ({ query: { section: 'general-shelf' } }),
        useRouter: () => ({ push() {}, replace() {} }),
        onBeforeRouteLeave: cb => {
          leaveHook = cb;
        },
      },
      'element-plus': {
        ElMessage: { info() {}, warning() {}, success() {}, error() {} },
        ElMessageBox: {
          confirm: async () => {
            confirmCalls += 1;
            return 'confirm';
          },
        },
      },
    },
    { runMounted: false }
  );

  const policyPanel = mountSfc(
    'src/views/commerce/components/commerce-exchange-policy.vue',
    { '@/store/user': { useUserStore: () => userStore }, '@/api/commerce/settings': settingsApi },
    { props: { canEdit: true }, runMounted: true }
  );
  const stockPanel = mountSfc(
    'src/views/commerce/components/commerce-stock-display.vue',
    { '@/store/user': { useUserStore: () => userStore }, '@/api/commerce/settings': settingsApi },
    { props: { canEdit: true }, runMounted: true }
  );
  const shelfPanel = mountSfc(
    'src/views/commerce/components/commerce-shelf-display.vue',
    { '@/store/user': { useUserStore: () => userStore }, '@/api/commerce/settings': settingsApi },
    { props: { canEdit: true }, runMounted: true }
  );
  for (let i = 0; i < 6; i++) await Promise.resolve();

  settingsView.state.exchangePolicyRef.value = policyPanel.exposed;
  settingsView.state.stockDisplayRef.value = stockPanel.exposed;
  settingsView.state.shelfDisplayRef.value = shelfPanel.exposed;
  const syncSummaries = () => {
    const latestPolicy = [...policyPanel.emitted]
      .reverse()
      .find(item => item.event === 'update:summary')?.args[0];
    const latestStock = [...stockPanel.emitted]
      .reverse()
      .find(item => item.event === 'update:summary')?.args[0];
    const latestShelf = [...shelfPanel.emitted]
      .reverse()
      .find(item => item.event === 'update:summary')?.args[0];
    if (latestPolicy) settingsView.state.handlePolicySummary(latestPolicy);
    if (latestStock) settingsView.state.handleStockSummary(latestStock);
    if (latestShelf) settingsView.state.handleShelfSummary(latestShelf);
  };
  syncSummaries();

  assert.equal(settingsView.state.activeSection.value, 'general-shelf');
  assert.equal(settingsView.state.healthSnapshot.value.shelfLoaded, true);
  assert.equal(settingsView.state.healthSnapshot.value.shelfDisplayMode, 'grouped');
  assert.equal(
    settingsView.state.sectionBadges.value['general-shelf']?.text,
    t('commerce.settings.rail.shelfGroupedBadge')
  );

  // 修改货架模式触发脏离开拦截
  shelfPanel.exposed.selectMode('flat');
  await Promise.resolve();
  syncSummaries();
  assert.equal(settingsView.state.dirtySections.value['general-shelf'], true);
  assert.equal(settingsView.state.sectionBadges.value['general-shelf']?.tone, 'warning');
  assert.equal(await leaveHook(), true);
  assert.equal(confirmCalls, 1);

  // 保存货架模式后静默同步干净的 policy 与 stock 面板至 v4
  await shelfPanel.exposed.submitPolicy();
  const shelfSavedEv = [...shelfPanel.emitted].reverse().find(item => item.event === 'saved');
  assert.ok(shelfSavedEv);
  syncSummaries();
  settingsView.state.handleShelfDisplaySaved(shelfSavedEv.args[0]);
  assert.equal(policyPanel.exposed.lockVersion.value, '4');
  assert.equal(stockPanel.exposed.lockVersion.value, '4');

  // 反向同步：stock 保存推进至 v5 时同步干净的 shelf 面板；当 shelf 有脏草稿时保留草稿与旧版本
  stockPanel.exposed.selectMode('level');
  await stockPanel.exposed.submitPolicy();
  const stockSavedEv = [...stockPanel.emitted].reverse().find(item => item.event === 'saved');
  syncSummaries();
  settingsView.state.handleStockDisplaySaved(stockSavedEv.args[0]);
  assert.equal(shelfPanel.exposed.lockVersion.value, '5');
  assert.equal(policyPanel.exposed.lockVersion.value, '5');

  shelfPanel.exposed.selectMode('grouped');
  await Promise.resolve();
  syncSummaries();
  settingsView.state.handlePolicySaved({
    default_exchange_notice: '再次更新',
    lock_version: '6',
    shelf_display_mode: 'flat',
  });
  assert.equal(shelfPanel.exposed.lockVersion.value, '5');
  assert.equal(shelfPanel.exposed.draftMode.value, 'grouped');
});

test('REQ-2026-049 (FE-04)：catalog.vue 路由 Query 工作台切换、兼容 editProductId 规整与脏离开拦截', async () => {
  const routeState = vue.reactive({
    path: '/commerce/catalog',
    query: { editProductId: 'p-legacy', skuId: 'sku-9' },
  });
  const replaced = [];
  let leaveHook = null;
  let updateHook = null;
  let confirmResult = false;
  let confirmCalls = 0;

  const catalogView = mountSfc(
    'src/views/commerce/catalog.vue',
    {
      '@/store/user': {
        useUserStore: () => ({
          tenantId: '000000',
          permission: {
            'commerce:catalog:view': true,
            'commerce:catalog:edit': true,
            'commerce:catalog:publish': true,
          },
          isAdmin: false,
        }),
      },
      'vue-router': {
        useRoute: () => routeState,
        useRouter: () => ({
          push: loc => {
            routeState.query = loc.query ?? {};
          },
          replace: loc => {
            replaced.push(loc);
            routeState.query = loc.query ?? {};
          },
        }),
        onBeforeRouteLeave: cb => {
          leaveHook = cb;
        },
        onBeforeRouteUpdate: cb => {
          updateHook = cb;
        },
      },
      '@/utils/feedback': {
        ...createFeedbackStub(),
        confirmAction: async () => {
          confirmCalls += 1;
          return confirmResult;
        },
      },
    },
    { runMounted: false }
  );

  // 旧版 ?editProductId=p-legacy&skuId=sku-9 自动规整为 ?view=editor&id=p-legacy&focus=skus
  assert.equal(replaced.length, 1);
  assert.equal(replaced[0].query.view, 'editor');
  assert.equal(replaced[0].query.id, 'p-legacy');
  assert.equal(replaced[0].query.focus, 'skus');
  assert.equal(replaced[0].query.editProductId, undefined);
  assert.equal(catalogView.state.isWorkbenchView.value, true);
  assert.equal(catalogView.state.workbenchMode.value, 'editor');
  assert.equal(catalogView.state.workbenchProductId.value, 'p-legacy');
  assert.equal(catalogView.state.workbenchFocusSkuId.value, 'sku-9');

  // 干净态离开与路由更新直接放行
  assert.equal(await leaveHook(), true);
  assert.equal(confirmCalls, 0);

  // 脏改态触发 onBeforeRouteLeave 与 onBeforeRouteUpdate 离开确认
  catalogView.state.workbenchDirty.value = true;
  confirmResult = false;
  assert.equal(await leaveHook(), false);
  assert.equal(confirmCalls, 1);
  assert.equal(await updateHook({ query: {} }), false);
  assert.equal(confirmCalls, 2);

  confirmResult = true;
  assert.equal(await updateHook({ query: {} }), true);
  assert.equal(confirmCalls, 3);

  // 切入 create 工作台与返回列表态
  routeState.query = { view: 'create', categoryId: 'cat-2' };
  await Promise.resolve();
  assert.equal(catalogView.state.workbenchMode.value, 'create');
  assert.equal(catalogView.state.workbenchDefaultCategoryId.value, 'cat-2');

  routeState.query = {};
  await Promise.resolve();
  assert.equal(catalogView.state.isWorkbenchView.value, false);
  assert.equal(catalogView.state.workbenchDirty.value, false);
});

test('REQ-2026-049 (FE-04)：工作台 SKU 独立封面上传/失败保底/清除沿用、buildSkuSavePayload 防误清与卡片/展开行 4:3 状态', async () => {
  // 1. product.vue buildSkuSavePayload 强制透传 cover_attach_id，防止行内改价/启停清空 SKU 独立封面
  const { state: prodState } = view('product', {
    '@/api/commerce/catalog': {
      getCategories: async () => ({ records: [] }),
      getProducts: emptyPage,
      getProduct: async () => ({ product: {}, skus: [] }),
    },
  });
  const cardProduct = { id: 'p-1', delivery_type: 'CARD' };
  const skuWithCover = {
    id: 's-1',
    lock_version: '4',
    product_id: 'p-1',
    code: 'sku-us',
    name: '美区月卡',
    points_price: '6800',
    status: 1,
    sort: 2,
    cover_attach_id: '900123456789012345',
    cover_url: '/blade-commerce/shop/cover?id=900123456789012345',
    effective_cover_url: '/blade-commerce/shop/cover?id=900123456789012345',
  };
  const pricePayload = prodState.buildSkuSavePayload(cardProduct, skuWithCover, {
    points_price: '7900',
  });
  assert.equal(pricePayload.ok, true);
  assert.equal(pricePayload.payload.points_price, '7900');
  assert.equal(pricePayload.payload.cover_attach_id, '900123456789012345');
  assert.equal('cover_url' in pricePayload.payload, false);
  assert.equal('effective_cover_url' in pricePayload.payload, false);

  const togglePayload = prodState.buildSkuSavePayload(cardProduct, skuWithCover, { status: 2 });
  assert.equal(togglePayload.ok, true);
  assert.equal(togglePayload.payload.status, 2);
  assert.equal(togglePayload.payload.cover_attach_id, '900123456789012345');

  const skuInherited = { ...skuWithCover, cover_attach_id: '' };
  const inheritPayload = prodState.buildSkuSavePayload(cardProduct, skuInherited, { status: 1 });
  assert.equal(inheritPayload.ok, true);
  assert.equal(inheritPayload.payload.cover_attach_id, '');

  // 2. product-editor-workbench.vue：SKU 独立封面上传隔离、失败保留原图、清除恢复沿用与提交透传 cover_attach_id
  const submittedPayloads = [];
  let uploadBehavior = async file => ({
    attach_id: file.name === 'sku1.png' ? '501' : '502',
    cover_url: `/blade-commerce/shop/cover?id=${file.name === 'sku1.png' ? '501' : '502'}`,
  });
  const wb = mountSfc(
    'src/views/commerce/components/product-editor-workbench.vue',
    {
      '@/store/user': {
        useUserStore: () => ({
          tenantId: '000000',
          userInfo: { userId: '1' },
          permission: { 'commerce:settings:view': true, 'commerce:shop:view': true },
          isAdmin: false,
        }),
      },
      '@/api/commerce/catalog': {
        getCategories: async () => ({
          records: [{ id: 'c1', parent_id: '0', name: '会员', sort: 0, status: 1 }],
        }),
        getProduct: async () => ({
          product: {
            id: 'p-100',
            lock_version: '2',
            category_id: 'c1',
            code: 'stream',
            name: '流媒体会员',
            delivery_type: 'CARD',
            description: '官方直充',
            cover_attach_id: '400',
            cover_url: '/blade-commerce/shop/cover?id=400',
            sort: 1,
            status: 1,
          },
          skus: [
            {
              id: 's-1',
              lock_version: '1',
              product_id: 'p-100',
              code: 'us-30d',
              name: '美区月卡',
              points_price: '6800',
              status: 1,
              sort: 0,
              available_stock: '10',
              cover_attach_id: '401',
              cover_url: '/blade-commerce/shop/cover?id=401',
              effective_cover_url: '/blade-commerce/shop/cover?id=401',
            },
            {
              id: 's-2',
              lock_version: '1',
              product_id: 'p-100',
              code: 'jp-90d',
              name: '日区季卡',
              points_price: '18800',
              status: 1,
              sort: 1,
              available_stock: '4',
              cover_attach_id: '',
              cover_url: '',
              effective_cover_url: '/blade-commerce/shop/cover?id=400',
            },
          ],
        }),
        saveProductOneStop: async payload => {
          submittedPayloads.push(payload);
          return { id: 'p-100', lock_version: '3', status: 1 };
        },
        uploadProductCover: async file => uploadBehavior(file),
      },
      '@/api/commerce/settings': {
        getShopPolicy: async () => ({
          default_exchange_notice: '默认须知',
          lock_version: '1',
          stock_display_mode: 'exact',
          low_stock_threshold: 5,
        }),
      },
      '@/api/commerce/selfService': {
        getBuyerShopPolicy: async () => ({}),
      },
      '@/api/resource/file': { uploadFile: async () => ({}) },
      '@/api/resource/management': {
        getAttachList: async () => ({ data: { data: { records: [] } } }),
      },
    },
    {
      props: {
        productId: 'p-100',
        categories: [{ id: 'c1', parent_id: '0', name: '会员', sort: 0, status: 1 }],
        canEdit: true,
        canPublish: true,
        canDelete: true,
        canBind: true,
        canImport: true,
      },
      runMounted: false,
    }
  );
  for (let i = 0; i < 6; i++) await Promise.resolve();
  assert.equal(wb.state.draft.value.skus.length, 2);
  assert.equal(wb.state.draft.value.skus[0].cover_attach_id, '401');
  assert.equal(wb.state.draft.value.skus[1].cover_attach_id, '');
  assert.equal(wb.state.previewEffectiveCoverUrl.value, '/blade-commerce/shop/cover?id=401');
  assert.equal(
    wb.state.previewCoverSourceTag.value.label,
    t('commerce.product.workbenchPreviewSourceOwn')
  );

  // 切到 SKU 2 预览应沿用商品主图
  wb.state.selectPreviewSku(wb.state.draft.value.skus[1].local_key);
  assert.equal(wb.state.previewEffectiveCoverUrl.value, '/blade-commerce/shop/cover?id=400');
  assert.equal(
    wb.state.previewCoverSourceTag.value.label,
    t('commerce.product.workbenchPreviewSourceInherit')
  );

  // SKU 2 上传专属封面成功；SKU 1 上传失败时保留原图 401
  await wb.state.handleSkuCoverUpload(1, { file: { name: 'sku2.png', size: 1024 } });
  assert.equal(wb.state.draft.value.skus[1].cover_attach_id, '502');
  assert.equal(wb.state.draft.value.skus[1].cover_url, '/blade-commerce/shop/cover?id=502');

  uploadBehavior = async () => {
    throw new Error('upload failed');
  };
  await wb.state.handleSkuCoverUpload(0, { file: { name: 'fail.png', size: 1024 } });
  assert.equal(wb.state.draft.value.skus[0].cover_attach_id, '401');
  assert.equal(wb.state.draft.value.skus[0].cover_url, '/blade-commerce/shop/cover?id=401');

  // 清除 SKU 1 专属封面恢复沿用，再提交验证 payload 准确透传 cover_attach_id
  wb.state.handleClearSkuCover(0);
  assert.equal(wb.state.draft.value.skus[0].cover_attach_id, '');
  assert.equal(wb.state.draft.value.skus[0].cover_url, '');

  await wb.state.submitOneStop(false);
  assert.equal(submittedPayloads.length, 1);
  assert.equal(submittedPayloads[0].cover_attach_id, '400');
  assert.equal(submittedPayloads[0].skus[0].cover_attach_id, '');
  assert.equal(submittedPayloads[0].skus[1].cover_attach_id, '502');

  // 3. product-card-grid.vue 多规格配图覆盖统计与 product-sku-expand.vue 4:3 首列封面
  const grid = mountSfc(
    'src/views/commerce/components/product-card-grid.vue',
    {},
    {
      props: {
        products: [
          { id: 'p-part', name: '部分配图', delivery_type: 'CARD', sku_count: 2 },
          { id: 'p-all', name: '全独立图', delivery_type: 'CARD', sku_count: 2 },
          { id: 'p-none', name: '全沿用', delivery_type: 'CARD', sku_count: 2 },
        ],
        categoryPaths: new Map(),
        skusByProductId: {
          'p-part': [
            { id: 'a1', cover_attach_id: '11', cover_url: '/blade-commerce/shop/cover?id=11' },
            { id: 'a2', cover_attach_id: '', cover_url: '' },
          ],
          'p-all': [
            { id: 'b1', cover_attach_id: '21' },
            { id: 'b2', cover_attach_id: '22' },
          ],
          'p-none': [
            { id: 'c1', cover_attach_id: '' },
            { id: 'c2', cover_attach_id: '' },
          ],
        },
        selectedIds: new Set(),
        canEdit: true,
        canImport: true,
        hasActiveFilters: false,
      },
    }
  );
  assert.equal(
    grid.state.skuCoverCoverageOf({ id: 'p-part', sku_count: 2 }).label,
    t('commerce.product.skuCoverCoverageTag', { custom: 1, total: 2 })
  );
  assert.equal(
    grid.state.skuCoverCoverageOf({ id: 'p-all', sku_count: 2 }).label,
    t('commerce.product.skuCoverAllCustomTag')
  );
  assert.equal(
    grid.state.skuCoverCoverageOf({ id: 'p-none', sku_count: 2 }).label,
    t('commerce.product.skuCoverAllInheritedTag')
  );
  assert.match(read('src/views/commerce/components/product-sku-expand.vue'), /resolveEffectiveSkuCover/);
  assert.match(read('src/views/commerce/components/product-sku-expand.vue'), /ratio="4\/3"/);
});

test('REQ-2026-049 (FE-05/FE-06)：货架双模式与微缩图切图、方案 A 弹窗联动及订单 4:3 冻结快照封面', async () => {
  // 1. shop.vue 并发读取 getBuyerShopPolicy 并在 flat / grouped 双模式下正确渲染与排序
  const policyResponse = {
    default_exchange_notice: '',
    lock_version: '1',
    shelf_display_mode: 'grouped',
  };
  const groupedProducts = [
    {
      id: 'p-alpha',
      name: 'Alpha 会员卡',
      category_id: 'c1',
      delivery_type: 'CARD',
      description: 'desc',
      cover_url: '/blade-commerce/shop/cover?id=300',
      skus: [
        {
          id: 's-a1',
          code: 'a1',
          name: '月卡',
          points_price: '6800',
          sale_revision: '1',
          available_stock: '5',
          cover_url: '/blade-commerce/shop/cover?id=301',
          effective_cover_url: '/blade-commerce/shop/cover?id=301',
        },
        {
          id: 's-a2',
          code: 'a2',
          name: '季卡',
          points_price: '18800',
          sale_revision: '1',
          available_stock: '3',
          cover_url: '/blade-commerce/shop/cover?id=302',
          effective_cover_url: '/blade-commerce/shop/cover?id=302',
        },
      ],
    },
    {
      id: 'p-beta',
      name: 'Beta 专线',
      category_id: 'c1',
      delivery_type: 'SERVICE',
      description: 'vpn',
      skus: [
        {
          id: 's-b1',
          code: 'b1',
          name: '标准版',
          points_price: '3900',
          sale_revision: '1',
          redeemable: true,
          vpn_purchase_preview: true,
        },
      ],
    },
  ];
  const shopView = mountSfc(
    'src/views/commerce/shop.vue',
    {
      '@/store/user': {
        useUserStore: () => ({
          tenantId: '000000',
          userInfo: { userId: '9' },
          permission: { 'commerce:shop:view': true, 'commerce:shop:redeem': true },
          isAdmin: false,
        }),
      },
      '@/api/commerce/selfService': {
        getShopCategories: async () => ({ records: [] }),
        getShopProducts: async () => ({ records: groupedProducts, total: groupedProducts.length }),
        getShopProduct: async () => ({ product: groupedProducts[0], skus: groupedProducts[0].skus }),
        getBuyerShopPolicy: async () => policyResponse,
        getMyAsset: async () => ({ id: 'a1', available: '50000', status: 1 }),
        getVpnPurchasePreview: async () => ({
          points_price: '2900',
          sale_revision: '1',
          action: 'activate',
        }),
      },
      '@/api/commerce/payment': {
        getDirectPayOptions: async () => ({ enabled: false, methods: [], balance_pay_enabled: true }),
      },
    },
    { runMounted: true }
  );
  for (let i = 0; i < 8; i++) await Promise.resolve();
  assert.equal(shopView.state.shelfDisplayMode.value, 'grouped');
  assert.equal(shopView.state.shelfItems.value.length, 2);
  shopView.state.filters.value.sort_by = 'price_asc';
  await Promise.resolve();
  assert.equal(shopView.state.visibleShelfItems.value[0].product.id, 'p-beta');

  // 切回 flat（或未配置缺省）应平铺为 3 张卡片
  shopView.state.shopPolicy.value = { default_exchange_notice: '', lock_version: '1' };
  await Promise.resolve();
  assert.equal(shopView.state.shelfDisplayMode.value, 'flat');
  assert.equal(shopView.state.shelfItems.value.length, 3);

  // 2. shop-product-card.vue：grouped 模式下 4:3 微缩图 hover/click 实时切换主图与价格，并携带高亮 SKU 打开弹窗
  const groupedItem = selfServicePresentation.toShopShelfItems(
    [
      {
        ...groupedProducts[0],
        skus: [
          ...groupedProducts[0].skus,
          {
            id: 's-a3',
            code: 'a3',
            name: '半年卡',
            points_price: '32800',
            sale_revision: '1',
            available_stock: '4',
          },
          {
            id: 's-a4',
            code: 'a4',
            name: '年卡',
            points_price: '59800',
            sale_revision: '1',
            available_stock: '4',
          },
          {
            id: 's-a5',
            code: 'a5',
            name: '两年卡',
            points_price: '99800',
            sale_revision: '1',
            available_stock: '4',
          },
        ],
      },
    ],
    'grouped'
  )[0];
  const card = mountSfc(
    'src/views/commerce/components/shop-product-card.vue',
    {},
    {
      props: {
        product: groupedItem.product,
        sku: groupedItem.defaultSku,
        displayTitle: groupedItem.displayTitle,
        categoryName: '会员',
        mode: 'grouped',
        coverUrl: groupedItem.coverUrl,
        skus: groupedItem.skus,
        skuPreviews: groupedItem.skuPreviews,
        extraSkuCount: groupedItem.extraSkuCount,
        minPriceFen: groupedItem.minPriceFen,
        hasPriceRange: groupedItem.hasPriceRange,
        canRedeem: true,
        actionDisabled: false,
      },
    }
  );
  assert.equal(card.state.activeCoverUrl.value, '/blade-commerce/shop/cover?id=300');
  assert.equal(card.state.showPriceRangeSuffix.value, true);
  assert.equal(groupedItem.extraSkuCount, 1);

  card.state.hoveredSkuId.value = 's-a2';
  await Promise.resolve();
  assert.equal(card.state.activeCoverUrl.value, '/blade-commerce/shop/cover?id=302');
  assert.equal(card.state.activePrice.value, '18800');
  assert.equal(card.state.showOwnCoverBadge.value, true);

  card.state.hoveredSkuId.value = '';
  card.state.pinnedSkuId.value = 's-a2';
  card.state.handlePrimaryAction();
  const openEv = card.emitted.find(e => e.event === 'open');
  assert.ok(openEv);
  assert.equal(openEv.args[0].productId, 'p-alpha');
  assert.equal(openEv.args[0].skuId, 's-a2');

  // 3. shop-redemption-modal.vue 方案 A：AppDialog size="lg" + 上左 4:3 规格联动主图 + 下通栏三页签
  const modalSource = read('src/views/commerce/components/shop-redemption-modal.vue');
  assert.match(modalSource, /<app-dialog[\s\S]*?size="lg"/);
  assert.match(modalSource, /<el-tabs[\s\S]*?v-model="activeTab"/);
  assert.match(modalSource, /vpnQuoteFailed \|\| vpnQuote\?\.reason/);

  const modalWithOwn = mountSfc(
    'src/views/commerce/components/shop-redemption-modal.vue',
    {},
    {
      props: {
        modelValue: true,
        detail: { product: groupedProducts[0], skus: groupedProducts[0].skus },
        detailLoading: false,
        detailFailed: false,
        selectedSkuId: 's-a2',
        selected: groupedProducts[0].skus[1],
        quantity: 1,
        maxQuantity: 3,
        categoryName: '会员',
        defaultNotice: '平台默认须知',
        balance: { id: 'a1', available: '50000', status: 1 },
        balanceLoading: false,
        balanceFailed: false,
        canViewBalance: true,
        canRedeem: true,
        redeeming: false,
        hasPending: false,
        vpnQuote: null,
        vpnQuoteLoading: false,
        vpnQuoteFailed: false,
        completedOrder: null,
        effectivePrice: '18800',
        totalCost: '18800',
        shortfall: '',
        projectedBalance: '31200',
        canSubmit: true,
      },
    }
  );
  assert.equal(modalWithOwn.state.activeCoverUrl.value, '/blade-commerce/shop/cover?id=302');
  assert.equal(modalWithOwn.state.activeSkuHasOwnCover.value, true);

  // 4. product-buyer-preview.vue & product-preview-dialog.vue 4:3 联动图与方案 A 对齐
  const buyerPreview = mountSfc(
    'src/views/commerce/components/product-buyer-preview.vue',
    {},
    {
      props: {
        name: '流媒体会员',
        categoryName: '会员',
        deliveryType: 'CARD',
        coverUrl: '/blade-commerce/shop/cover?id=300',
        pointsPrice: '6800',
        description: '官方直充',
        highlights: ['自动秒发'],
        usageGuide: '第一步',
        redeemUrl: '',
        noticeMode: 'default',
        exchangeNotice: '',
        defaultNotice: '平台默认须知',
        initialCardsCount: 0,
        skus: [
          {
            key: 's1',
            name: '美区月卡',
            pointsPrice: '6800',
            coverUrl: '/blade-commerce/shop/cover?id=301',
            effectiveCoverUrl: '/blade-commerce/shop/cover?id=301',
          },
          {
            key: 's2',
            name: '港区年卡',
            pointsPrice: '49800',
            coverUrl: '',
            effectiveCoverUrl: '/blade-commerce/shop/cover?id=300',
          },
        ],
        activeSkuKey: 's1',
      },
    }
  );
  assert.equal(buyerPreview.state.activeCoverUrl.value, '/blade-commerce/shop/cover?id=301');
  assert.equal(buyerPreview.state.activeSkuHasOwnCover.value, true);
  buyerPreview.state.selectedSkuKey.value = 's2';
  await Promise.resolve();
  assert.equal(buyerPreview.state.activeCoverUrl.value, '/blade-commerce/shop/cover?id=300');
  assert.equal(buyerPreview.state.activeSkuHasOwnCover.value, false);
  assert.match(read('src/views/commerce/components/product-preview-dialog.vue'), /size="lg"/);

  // 5. order-detail-drawer.vue 与 orders-list.vue 4:3 冻结快照封面与历史空图兜底
  const drawerWithSnapshot = mountSfc(
    'src/views/commerce/components/order-detail-drawer.vue',
    {
      '@/api/commerce/selfService': {
        getOrder: async () => ({
          order: {
            id: 'o-1',
            order_no: 'ORD-001',
            buyer_id: '9',
            total_points: '6800',
            completed_time: '2026-12-07 12:00:00',
            cover_url: '/blade-commerce/shop/cover?id=300',
          },
          item: {
            product_name: 'Alpha 会员卡',
            sku_name: '月卡',
            quantity: 1,
            points_price: '6800',
            delivery_type: 'CARD',
            cover_url: '/blade-commerce/shop/cover?id=301',
          },
          settlement_id: 'st-1',
          asset_entry_id: 'ae-1',
        }),
        getMyDelivery: async () => ({ records: [] }),
        getMyDownload: async () => ({ url: '' }),
      },
    },
    {
      props: {
        modelValue: true,
        personal: true,
        orderId: 'o-1',
        canDeliver: true,
        canViewSubscriptions: true,
        canReconcile: false,
      },
    }
  );
  await drawerWithSnapshot.state.loadDetail('o-1');
  assert.equal(drawerWithSnapshot.state.orderCoverUrl.value, '/blade-commerce/shop/cover?id=301');

  const ordersListSource = read('src/views/commerce/components/orders-list.vue');
  assert.match(ordersListSource, /<product-cover-thumb/);
  assert.match(ordersListSource, /cover_url/);
});

test('工作台粘性顶栏防穿帮与 SKU 矩阵列宽及文档流校验回归保护', () => {
  const commonScss = read('src/styles/common.scss');
  assert.match(commonScss, /#saber-view\s*\{[\s\S]*?padding:\s*0;/);
  assert.match(
    commonScss,
    /\.saber-view__content\s*\{[\s\S]*?padding:\s*var\(--saber-page-gutter-x\);/
  );
  assert.match(
    commonScss,
    /\.saber-view__content--fixed\s*\{[\s\S]*?max-width:\s*calc\(var\(--saber-content-max-width\)\s*\+\s*var\(--saber-page-gutter-x\)\s*\*\s*2\);/
  );

  const workbenchSource = read('src/views/commerce/components/product-editor-workbench.vue');
  assert.match(
    workbenchSource,
    /<div class="workbench-topbar-shell">\s*<header class="workbench-topbar">/
  );
  assert.match(
    workbenchSource,
    /\.workbench-topbar-shell\s*\{[\s\S]*?position:\s*sticky;\s*top:\s*0;[\s\S]*?background:\s*var\(--saber-canvas\);/
  );
  assert.match(
    workbenchSource,
    /\.workbench-aside\s*\{[\s\S]*?top:\s*calc\(var\(--saber-space-9\)\s*\+\s*var\(--saber-space-8\)\);/
  );

  const skuListSource = read('src/views/commerce/components/product-sku-editor-list.vue');
  assert.doesNotMatch(
    skuListSource,
    /grid-template-columns:\s*96px\s+minmax\(140px,\s*1\.7fr\)\s+108px\s+108px\s+auto;/
  );
  assert.match(
    skuListSource,
    /class="sku-matrix"\s*:class="\{\s*'sku-matrix--with-remove':\s*hasRemoveAction\s*\}"/
  );
  assert.match(
    skuListSource,
    /\.sku-matrix__head\s*\{[\s\S]*?grid-template-columns:\s*120px\s+minmax\(156px,\s*1\.4fr\)\s+minmax\(156px,\s*0\.95fr\)\s+minmax\(104px,\s*0\.6fr\)\s+104px;/
  );
  assert.match(
    skuListSource,
    /\.sku-matrix--with-remove\s+\.sku-matrix__head,\s*\.sku-matrix--with-remove\s+\.sku-matrix__row\s*\{[\s\S]*?grid-template-columns:\s*120px\s+minmax\(156px,\s*1\.4fr\)\s+minmax\(156px,\s*0\.95fr\)\s+minmax\(104px,\s*0\.6fr\)\s+140px;/
  );
  assert.match(skuListSource, /\.sku-matrix__row\s*\{[\s\S]*?align-items:\s*start;/);
  assert.equal((skuListSource.match(/#error="\{\s*error\s*\}"/g) ?? []).length, 3);
  assert.equal((skuListSource.match(/class="sku-matrix__field-error"/g) ?? []).length, 3);

  const enLocale = loadLocaleObject('src/lang/locales/en/commerce.ts');
  assert.equal(t('commerce.product.pointsPricePlaceholder'), '例如 19.80');
  assert.equal(enLocale.commerce.product.pointsPricePlaceholder, 'e.g. 19.80');
});
