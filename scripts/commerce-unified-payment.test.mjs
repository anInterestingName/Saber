import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc';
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

let moneyModule;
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
    URL,
    ...globals,
  });
  return exports;
};

moneyModule = evaluate(read('src/views/commerce/money.ts'), {
  '@/utils/money': evaluate(read('src/utils/money.ts')),
});
const selfServicePresentation = evaluate(read('src/views/commerce/selfServicePresentation.ts'), {
  dayjs: () => ({ isValid: () => true, format: () => '2026-12-06 10:00:00' }),
});
const rechargePresentation = evaluate(read('src/views/commerce/rechargePresentation.ts'));
const promoPresentation = evaluate(read('src/views/commerce/promoPresentation.ts'), {
  './rechargePresentation': rechargePresentation,
});
const helpers = evaluate(read('src/views/commerce/adminInput.ts'));
const entitlement = evaluate(read('src/views/commerce/entitlementPresentation.ts'), {
  '@/utils/formatBytes': evaluate(read('src/utils/formatBytes.ts')),
});
const cardUsagePresentation = evaluate(read('src/views/commerce/cardUsagePresentation.ts'));
const catalogPresentation = evaluate(read('src/views/commerce/catalogPresentation.ts'), {
  './adminInput': helpers,
  './selfServicePresentation': selfServicePresentation,
});
const categoryTree = evaluate(read('src/views/commerce/categoryTree.ts'));

const hooks = {
  ...vue,
  onMounted() {},
  onUnmounted() {},
  onBeforeUnmount() {},
  onActivated() {},
  onDeactivated() {},
};

const mountSfc = (filename, modules = {}, options = {}) => {
  const source = read(filename);
  const { descriptor } = parse(source, { filename });
  const { content } = compileScript(descriptor, { id: filename });
  const emitted = [];
  const exposedValues = [];
  const mountedCallbacks = [];
  const activeHooks = {
    ...hooks,
    onMounted: cb => {
      mountedCallbacks.push(cb);
    },
  };
  const elementPlusStub = modules['element-plus'] ?? {
    ElMessage: { info() {}, warning() {}, success() {}, error() {} },
    ElMessageBox: { confirm: async () => 'confirm' },
  };
  const feedbackModule =
    modules['@/utils/feedback'] ??
    evaluate(read('src/utils/feedback.ts'), {
      vue: activeHooks,
      'element-plus': elementPlusStub,
    });
  const { default: component } = evaluate(
    content,
    {
      vue: activeHooks,
      'vue-i18n': { useI18n: () => ({ t }) },
      'element-plus': elementPlusStub,
      '@element-plus/icons-vue': new Proxy({}, { get: () => ({}) }),
      '@/axios': { BladeBusinessError: class BladeBusinessError extends Error {} },
      '@/store/user': { useUserStore: () => ({ tenantId: '000000', permission: {}, isAdmin: false }) },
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
      '@/composables/usePagedList': evaluate(read('src/composables/usePagedList.ts'), { vue }),
      '@/composables/useRemoteDetail': evaluate(read('src/composables/useRemoteDetail.ts'), { vue }),
      '@/composables/useRemoteOptions': evaluate(read('src/composables/useRemoteOptions.ts'), { vue }),
      '@/composables/useFormDirty': evaluate(read('src/composables/useFormDirty.ts'), { vue }),
      '@/composables/useTableSelection': evaluate(read('src/composables/useTableSelection.ts'), { vue }),
      '@/api/commerce/fulfillment': {
        getFulfillmentProviders: async () => [],
        getEntitlementVersions: async () => [],
      },
      '@/api/commerce/selfService': {
        getShopProducts: async () => ({ records: [], total: 0 }),
        getBuyerShopPolicy: async () => ({ default_exchange_notice: '', lock_version: '0' }),
        getMyDelivery: async () => ({ records: [] }),
        getMyDownload: async () => ({ url: '' }),
      },
      '@/api/commerce/settings': {
        getShopPolicy: async () => ({ low_stock_threshold: 5 }),
      },
      '@/utils/clipboard': { copyText: async () => true, copyWithToast: async () => true },
      '@/utils/feedback': feedbackModule,
      '@/utils/permission': { hasActionPermission: () => false },
      '@/utils/session': { getAuthSession: () => ({ generation: 's1' }), isSessionCurrent: () => true },
      './adminInput': helpers,
      '../adminInput': helpers,
      './categoryTree': categoryTree,
      '../categoryTree': categoryTree,
      './selfServicePresentation': selfServicePresentation,
      '../selfServicePresentation': selfServicePresentation,
      './rechargePresentation': rechargePresentation,
      '../rechargePresentation': rechargePresentation,
      './promoPresentation': promoPresentation,
      '../promoPresentation': promoPresentation,
      '@/views/commerce/selfServicePresentation': selfServicePresentation,
      './entitlementPresentation': entitlement,
      '../entitlementPresentation': entitlement,
      './cardUsagePresentation': cardUsagePresentation,
      '../cardUsagePresentation': cardUsagePresentation,
      './catalogPresentation': catalogPresentation,
      '../catalogPresentation': catalogPresentation,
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
      '@/views/commerce/adminSupport': {
        useCommerceAction: () => vue.ref(true),
        useConfirmedAction: () => ({ busy: vue.ref(false) }),
        versionConflict: error => error?.code === 48205,
      },
      ...modules,
    },
    {
      defineProps: () => options.props ?? {},
      withDefaults: (propsFn, defaults = {}) => {
        const provided = (typeof propsFn === 'function' ? propsFn() : propsFn) ?? {};
        return options.props ? provided : { ...defaults, ...provided };
      },
      defineEmits:
        () =>
        (event, ...args) => {
          emitted.push({ event, args });
        },
      defineExpose: value => {
        exposedValues.push(value);
      },
      ...(options.globals ?? {}),
    }
  );
  const state = component.setup(options.props ?? {}, {
    emit: (event, ...args) => {
      emitted.push({ event, args });
    },
    expose: value => {
      exposedValues.push(value);
    },
  });
  if (options.runMounted) {
    for (const cb of mountedCallbacks) cb();
  }
  return {
    state,
    emitted,
    exposed: exposedValues[0],
    template: descriptor.template?.content ?? '',
  };
};

const listFilesRecursive = dir => {
  const results = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      results.push(...listFilesRecursive(full));
    } else {
      results.push(full);
    }
  }
  return results;
};

test('money.ts 纯 BigInt 元分互转与金额格式化精确无浮点漂移', () => {
  assert.equal(moneyModule.yuanTextToFen('0.01'), '1');
  assert.equal(moneyModule.yuanTextToFen('0.29'), '29');
  assert.equal(moneyModule.yuanTextToFen('1.15'), '115');
  assert.equal(moneyModule.yuanTextToFen('19.99'), '1999');
  assert.equal(moneyModule.yuanTextToFen('100.00'), '10000');
  assert.equal(moneyModule.yuanTextToFen('92233720368547758.07'), '9223372036854775807');

  for (const invalid of ['', '0', '0.0', '0.00', '-1', '1.005', '1e2', 'abc', '12.']) {
    assert.equal(
      moneyModule.yuanTextToFen(invalid),
      null,
      `yuanTextToFen 应拒绝: ${JSON.stringify(invalid)}`
    );
  }

  assert.equal(moneyModule.nonNegativeYuanTextToFen('0'), '0');
  assert.equal(moneyModule.nonNegativeYuanTextToFen('0.00'), '0');
  assert.equal(moneyModule.nonNegativeYuanTextToFen('2.5'), '250');
  assert.equal(moneyModule.nonNegativeYuanTextToFen('-0.01'), null);
  assert.equal(moneyModule.nonNegativeYuanTextToFen('1.234'), null);

  assert.equal(moneyModule.fenToYuanInput('1'), '0.01');
  assert.equal(moneyModule.fenToYuanInput('10'), '0.1');
  assert.equal(moneyModule.fenToYuanInput('100'), '1');
  assert.equal(moneyModule.fenToYuanInput('1990'), '19.9');
  assert.equal(moneyModule.fenToYuanInput('9223372036854775807'), '92233720368547758.07');

  assert.equal(moneyModule.formatBalanceMoney('0'), '¥0.00');
  assert.equal(moneyModule.formatBalanceMoney('1999'), '¥19.99');
  assert.equal(moneyModule.formatBalanceMoney('-505'), '-¥5.05');
  assert.equal(moneyModule.formatSignedBalanceMoney('100'), '+¥1.00');
  assert.equal(moneyModule.formatSignedBalanceMoney('-100'), '-¥1.00');
  assert.equal(moneyModule.formatSignedBalanceMoney('0'), '¥0.00');
});

test('shop-product-card 卡片降噪：不渲染站内规则或差额噪声并保留一卡一规格语义', () => {
  const mounted = mountSfc(
    'src/views/commerce/components/shop-product-card.vue',
    {},
    {
      props: {
        product: {
          id: 'p1',
          name: '云盘会员',
          category_id: 'c1',
          delivery_type: 'CARD',
          description: '自动发卡',
        },
        sku: {
          id: 's1',
          code: 'vip-1m',
          name: '月卡',
          points_price: '2990',
          sale_revision: '1',
          available_stock: '8',
        },
        displayTitle: '云盘会员 · 月卡',
        categoryName: '会员卡密',
        balance: { id: 'a1', available: '100', status: 1 },
        canRedeem: true,
        actionDisabled: false,
      },
    }
  );

  assert.equal(mounted.template.includes('shop-card__policy'), false);
  assert.equal(mounted.template.includes('balanceShortfall'), false);
  assert.equal(mounted.state.isUnavailable.value, false);
  assert.equal(mounted.state.activePrice.value, '2990');
  assert.equal(mounted.state.ctaMeta.value.disabled, false);
  assert.equal(Object.hasOwn(mounted.state, 'shortfall'), false);
});

test('shop-redemption-modal 按 ordered_methods 排序渲染、combo_pay_enabled=false 隐藏抵扣且余额支付一步完成', () => {
  const ordered = [
    { method: 'ALIPAY', enabled: true, sort: 10 },
    { method: 'WECHAT', enabled: true, sort: 20 },
    { method: 'BALANCE', enabled: true, sort: 30 },
  ];

  // 1. 组合支付关闭且选中直付：不展示余额抵扣开关，主支付方式遵循 ordered_methods 顺序
  const directMounted = mountSfc(
    'src/views/commerce/components/shop-redemption-modal.vue',
    {
      '@/api/commerce/selfService': {
        getMyDelivery: async () => ({ records: [] }),
        getMyDownload: async () => ({ url: 'https://example.com/file.zip' }),
      },
    },
    {
      props: {
        modelValue: true,
        detail: {
          product: { id: 'p1', name: '卡密商品', delivery_type: 'CARD', refundable: false },
          skus: [],
        },
        selected: { id: 's1', name: '标准版', points_price: '1990', sale_revision: '1' },
        balance: { id: 'a1', available: '500', status: 1 },
        quantity: 1,
        maxQuantity: 10,
        quoteTotal: '1990',
        settlementChoice: 'ALIPAY',
        useBalance: true,
        mixedBreakdown: { balancePoints: '0', cashFen: '1990', mode: 'DIRECT_PAY' },
        orderedMethods: ordered,
        defaultMethod: 'ALIPAY',
        comboPayEnabled: false,
        balancePayEnabled: true,
        canRedeem: true,
        canConfirm: true,
        canDeliver: true,
      },
    }
  );

  assert.deepEqual(
    Array.from(directMounted.state.resolvedPolicy.value.orderedMethods, item => item.method),
    ['ALIPAY', 'WECHAT', 'BALANCE']
  );
  assert.equal(directMounted.state.recommendedMethod.value, 'ALIPAY');
  assert.equal(directMounted.state.comboPayEnabled.value, false);
  assert.equal(directMounted.state.showMixedToggle.value, false);
  assert.equal(directMounted.state.isDirectMethodSelected.value, true);

  // 2. 纯余额结算：一步提交无二次 confirming 状态，按钮文案展示人民币金额
  const balanceMounted = mountSfc(
    'src/views/commerce/components/shop-redemption-modal.vue',
    {
      '@/api/commerce/selfService': {
        getMyDelivery: async () => ({ records: [] }),
        getMyDownload: async () => ({ url: 'https://example.com/file.zip' }),
      },
    },
    {
      props: {
        modelValue: true,
        detail: {
          product: { id: 'p1', name: '卡密商品', delivery_type: 'CARD', refundable: false },
          skus: [],
        },
        selected: { id: 's1', name: '标准版', points_price: '1990', sale_revision: '1' },
        balance: { id: 'a1', available: '5000', status: 1 },
        quantity: 1,
        maxQuantity: 10,
        quoteTotal: '1990',
        settlementChoice: 'BALANCE',
        useBalance: false,
        mixedBreakdown: { balancePoints: '1990', cashFen: '0', mode: 'BALANCE' },
        orderedMethods: ordered,
        defaultMethod: 'BALANCE',
        comboPayEnabled: true,
        balancePayEnabled: true,
        canRedeem: true,
        canConfirm: true,
        canDeliver: true,
      },
    }
  );

  assert.equal(balanceMounted.state.isBalanceMethodSelected.value, true);
  assert.equal(balanceMounted.state.primaryBalancePayLabel.value, '余额支付 ¥19.90');
  assert.equal(balanceMounted.template.includes('v-else-if="isBalanceMethodSelected"'), true);
  assert.equal(balanceMounted.template.includes('confirming'), false);
  assert.equal(Object.hasOwn(balanceMounted.state, 'confirming'), false);
});

test('catalog 就地补卡密自动预选告警规格，且 inventory.vue 保留 ?productId=&action=import 深链兼容', async () => {
  const pushCalls = [];
  const openForProductCalls = [];
  const { state: productState } = mountSfc(
    'src/views/commerce/components/product.vue',
    {
      'vue-router': {
        useRouter: () => ({ push: arg => pushCalls.push(arg), replace() {} }),
        useRoute: () => ({ query: {} }),
      },
      '@/api/commerce/catalog': {
        getCategories: async () => ({ records: [] }),
        getProducts: async () => ({ records: [], total: 0 }),
        getProduct: async () => ({ product: {}, skus: [] }),
      },
      '@/api/commerce/inventory': {
        importCards: async () => ({}),
      },
    },
    { runMounted: false }
  );

  productState.cardImportDialogRef.value = {
    openForProduct: (...args) => openForProductCalls.push(args),
  };
  productState.expandedStates['1001'] = {
    loading: false,
    failed: false,
    detail: {
      product: { id: '1001', delivery_type: 'CARD' },
      skus: [
        { id: '2001', status: 1, available_stock: '12' },
        { id: '2002', status: 1, available_stock: '0' },
      ],
    },
  };
  await productState.handleQuickRestock({ id: '1001', delivery_type: 'CARD' });
  assert.equal(pushCalls.length, 0);
  assert.equal(openForProductCalls.length, 1);
  assert.equal(openForProductCalls[0][0].id, '1001');
  assert.equal(openForProductCalls[0][2], '2002');

  await productState.handleQuickRestock({ id: '1001', delivery_type: 'CARD' }, { id: '2001' });
  assert.equal(openForProductCalls.length, 2);
  assert.equal(openForProductCalls[1][2], '2001');

  // inventory.vue 接收 ?productId=1001&action=import，自动挑出缺货 sku_id=2002 并打开导入弹窗
  const openGlobalCalls = [];
  const replaceCalls = [];
  const route = vue.reactive({ query: { productId: '1001', action: 'import' } });
  const { state: inventoryState } = mountSfc(
    'src/views/commerce/inventory.vue',
    {
      'vue-router': {
        useRouter: () => ({
          push() {},
          replace: arg => {
            replaceCalls.push(JSON.parse(JSON.stringify(arg)));
            route.query = { ...(arg.query ?? {}) };
          },
        }),
        useRoute: () => route,
      },
      '@/api/commerce/inventory': {
        getCards: async () => ({ records: [], total: 0 }),
        getInventorySkuOptions: async () => ({
          records: [
            { sku_id: '2001', product_id: '1001', sku_status: 1, stock_status: 'SUFFICIENT', available_count: 12 },
            { sku_id: '2002', product_id: '1001', sku_status: 1, stock_status: 'OUT_OF_STOCK', available_count: 0 },
          ],
        }),
        getCardBatches: async () => ({ records: [], total: 0 }),
      },
      '@/api/commerce/settings': {
        getShopPolicy: async () => ({ low_stock_threshold: 5 }),
      },
    },
    { runMounted: false }
  );

  inventoryState.importDialogRef.value = {
    openGlobal: skuId => openGlobalCalls.push(skuId),
  };

  await inventoryState.applyRouteQuery(route.query, true);
  assert.equal(inventoryState.filters.value.product_id, '1001');
  assert.equal(inventoryState.filters.value.sku_id, '2002');
  assert.deepEqual(openGlobalCalls, ['2002']);
  assert.ok(replaceCalls.length >= 1);
  assert.equal(Object.hasOwn(replaceCalls.at(-1).query, 'action'), false);
});

test('payment-pricing-panel 锁定 1:1 汇率并按本金+加赠输出分精度；payment-routing-panel 支持排序与组合策略', async () => {
  const saveSettingsCalls = [];
  const savePackageCalls = [];
  const reorderCalls = [];
  const settingsFixture = {
    enabled: true,
    revision: '5',
    direct_pay_enabled: true,
    direct_pay_revision: '2',
    merchants: [
      {
        id: 'm1',
        method: 'ALIPAY',
        name: '支付宝商户',
        channel: 'ALIPAY',
        enabled: true,
        credential_configured: true,
        refund_enabled: true,
      },
    ],
    bindings: [{ method: 'ALIPAY', enabled: true, merchant_id: 'm1', sort: 20, revision: '4' }],
    platform_policy: {
      balance_pay_enabled: true,
      balance_pay_sort: 10,
      combo_pay_enabled: true,
      default_method: 'AUTO',
      revision: '6',
    },
    packages: [
      {
        id: 'pkg1',
        name: '充 100 送 10',
        amount_fen: '10000',
        points: '11000',
        sort: 10,
        enabled: true,
        revision: '2',
        badge: '',
      },
    ],
    addresses: { notify_origin: 'https://api.example.com', return_url: '', revision: '1' },
    encryption_ready: true,
    readiness_issues: [],
    custom_policy: {
      enabled: true,
      points_per_yuan: '100',
      min_amount_fen: '500',
      max_amount_fen: '500000',
      integer_yuan_only: false,
      apply_tier_bonus: true,
      quick_amounts_fen: ['1000', '5000'],
      revision: '3',
    },
  };

  const pricing = mountSfc(
    'src/views/commerce/components/payment-pricing-panel.vue',
    {
      '@/api/commerce/payment': {
        saveRechargePackage: async payload => {
          savePackageCalls.push(JSON.parse(JSON.stringify(payload)));
          return { ...settingsFixture.packages[0], ...payload };
        },
        deleteRechargePackage: async () => ({}),
        saveCustomRechargePolicy: async payload => payload,
      },
    },
    {
      props: {
        settings: settingsFixture,
        canEdit: true,
        busy: false,
        reloadRequired: false,
      },
    }
  );

  assert.equal(pricing.state.computeBonusYuanInput('10000', '11000'), '10');
  pricing.state.packageFormRef.value = { validate: async () => true, clearValidate() {} };
  pricing.state.packageDraft.value = {
    id: '',
    name: '充 19.99 送 2.01',
    yuanInput: '19.99',
    bonusYuanInput: '2.01',
    sort: 20,
    enabled: true,
    revision: '0',
    badge: '',
  };
  await pricing.state.submitPackage();
  assert.equal(savePackageCalls.length, 1);
  assert.equal(savePackageCalls[0].amount_fen, '1999');
  assert.equal(savePackageCalls[0].points, '2200');
  assert.equal(pricing.template.includes('points_per_yuan'), false);

  const routing = mountSfc(
    'src/views/commerce/components/payment-routing-panel.vue',
    {
      '@/api/commerce/payment': {
        savePaymentSettings: async payload => {
          saveSettingsCalls.push(JSON.parse(JSON.stringify(payload)));
          return settingsFixture;
        },
        savePaymentBinding: async payload => payload,
        reorderPaymentMethods: async payload => {
          reorderCalls.push(JSON.parse(JSON.stringify(payload)));
          return {
            platform_policy: { ...settingsFixture.platform_policy, balance_pay_sort: 1, revision: '7' },
            bindings: [{ ...settingsFixture.bindings[0], sort: 0, revision: '5' }],
          };
        },
      },
    },
    {
      props: {
        settings: settingsFixture,
        canEdit: true,
        busy: false,
        reloadRequired: false,
      },
    }
  );

  routing.state.draftPolicy.value.combo_pay_enabled = false;
  routing.state.draftPolicy.value.default_method = 'ALIPAY';
  await routing.state.savePolicy();
  assert.equal(saveSettingsCalls.length, 1);
  assert.equal(saveSettingsCalls[0].scope, 'PLATFORM_POLICY');
  assert.deepEqual(saveSettingsCalls[0].platform_policy, {
    balance_pay_enabled: true,
    balance_pay_sort: 10,
    combo_pay_enabled: false,
    default_method: 'ALIPAY',
    revision: '6',
  });

  await routing.state.moveMethod('BALANCE', 1);
  assert.equal(reorderCalls.length, 1);
  assert.deepEqual(reorderCalls[0].items, [
    { method: 'ALIPAY', sort: 1, revision: '4' },
    { method: 'BALANCE', sort: 2, revision: '6' },
  ]);
});

test('静态文案门禁：zh-cn 词条与商城组件模板不得出现已废弃积分与工程术语', () => {
  const forbidden = /积分商城|商品兑换|我的积分|余额单位|单位：分|权威校对|缓存 30s|lock_version/;
  const localeFiles = [
    'src/lang/locales/zh-cn/commerce.ts',
    'src/lang/locales/zh-cn/route.ts',
    'src/lang/locales/zh-cn/wel.ts',
    'src/lang/locales/zh-cn/common.ts',
  ];
  for (const file of localeFiles) {
    const content = read(file);
    assert.equal(forbidden.test(content), false, `${file} 不应再包含已清理的旧术语`);
  }

  const vueFiles = listFilesRecursive('src/views/commerce').filter(file => file.endsWith('.vue'));
  for (const file of vueFiles) {
    const { descriptor } = parse(read(file), { filename: file });
    const templateContent = descriptor.template?.content ?? '';
    assert.equal(
      forbidden.test(templateContent),
      false,
      `${file} 模板不应再向用户暴露已清理的旧术语`
    );
  }

  assert.equal(t('commerce.directPay.state.FALLBACK_CREDITED'), '未成交已转余额');
  assert.equal(t('route.commerceOps'), '商城运营');
});

test('direct-purchase-list 的 <row-actions> 正确绑定 RowActions 组件，不被同名函数遮蔽', () => {
  const file = 'src/views/commerce/components/direct-purchase-list.vue';
  const { descriptor } = parse(read(file), { filename: file });
  const script = compileScript(descriptor, { id: 'direct-purchase-list-test' });
  const tpl = compileTemplate({
    source: descriptor.template?.content ?? '',
    id: 'direct-purchase-list-test',
    filename: file,
    compilerOptions: { bindingMetadata: script.bindings },
  });

  assert.equal(Object.hasOwn(script.bindings, 'rowActions'), false);
  assert.equal(script.bindings.RowActions, 'setup-const');
  assert.match(tpl.code, /_createVNode\(\$setup\["RowActions"\]/);
  assert.doesNotMatch(tpl.code, /_createVNode\(\$setup\["rowActions"\]/);
});

test('P0-1 回归：4 处金额展示全部输出人民币元（formatBalanceMoney）且无 pointsUnit ×100 放大', () => {
  // 1. wel/index.vue：余额与近期订单金额使用 formatBalanceMoney，移除 pointsUnit
  const welSrc = read('src/views/wel/index.vue');
  const welDesc = parse(welSrc, { filename: 'src/views/wel/index.vue' }).descriptor;
  const welTpl = welDesc.template?.content ?? '';
  assert.equal(welTpl.includes('formatBalanceMoney(assetAccount?.available)'), true);
  assert.equal(welTpl.includes('formatBalanceMoney(order.total_points)'), true);
  assert.equal(welTpl.includes('pointsUnit'), false);
  assert.equal(welSrc.includes('formatPoints'), false);

  // 2. product-buyer-preview.vue：规格胶囊与主预览价格使用 formatBalanceMoney，移除 pointsUnit
  const previewMounted = mountSfc(
    'src/views/commerce/components/product-buyer-preview.vue',
    {},
    {
      props: {
        name: '测试卡密商品',
        categoryName: '会员卡密',
        deliveryType: 'CARD',
        coverUrl: '',
        pointsPrice: '1990',
        description: '',
        highlights: [],
        usageGuide: '',
        redeemUrl: '',
        noticeMode: 'default',
        exchangeNotice: '',
        defaultNotice: '',
        initialCardsCount: 0,
        skus: [{ key: 'sku-1', name: '月卡', pointsPrice: '2990', status: 1 }],
      },
    }
  );
  assert.equal(previewMounted.state.formattedPrice.value, '¥29.90');
  assert.equal(previewMounted.template.includes('formatBalanceMoney(sku.pointsPrice)'), true);
  assert.equal(previewMounted.template.includes('pointsUnit'), false);
  assert.equal(read('src/views/commerce/components/product-buyer-preview.vue').includes('formatPoints'), false);

  // 3. product-preview-dialog.vue：规格下拉项使用 formatBalanceMoney，移除 pointsUnit
  const dialogSrc = read('src/views/commerce/components/product-preview-dialog.vue');
  const dialogTpl = parse(dialogSrc, { filename: 'src/views/commerce/components/product-preview-dialog.vue' }).descriptor.template?.content ?? '';
  assert.equal(dialogTpl.includes('formatBalanceMoney(sku.points_price)'), true);
  assert.equal(dialogTpl.includes('pointsUnit'), false);
  assert.equal(dialogSrc.includes('formatPoints'), false);

  // 4. catalogPresentation.ts + product-card-grid.vue：单价与区间输出人民币元，卡片移除 pointsUnit，库存保留 formatPoints
  const single = catalogPresentation.resolveProductPriceRange({
    min_points_price: '1200',
    max_points_price: '1200',
    sku_count: 1,
  });
  assert.equal(single.formatted, '¥12.00');
  const range = catalogPresentation.resolveProductPriceRange({
    min_points_price: '1200',
    max_points_price: '3550',
    sku_count: 2,
  });
  assert.equal(range.formatted, '¥12.00 ~ ¥35.50');
  const stockHealth = catalogPresentation.resolveProductHealthBadge({
    delivery_type: 'CARD',
    sku_count: 1,
    active_sku_count: 1,
    available_stock_total: '1200',
    health_level: 'OK',
  });
  assert.equal(stockHealth.detail, '可用 1,200 张');
  const gridTpl = parse(read('src/views/commerce/components/product-card-grid.vue'), {
    filename: 'src/views/commerce/components/product-card-grid.vue',
  }).descriptor.template?.content ?? '';
  assert.equal(gridTpl.includes('pointsUnit'), false);
});

test('P0-2 回归：recharge-cashier-panel 直付分支不再使用 commerce.recharge.newOrder 与充值过期文案', () => {
  const src = read('src/views/commerce/components/recharge-cashier-panel.vue');
  const tpl = parse(src, { filename: 'src/views/commerce/components/recharge-cashier-panel.vue' }).descriptor.template?.content ?? '';
  const directEndIdx = tpl.indexOf('<template v-else-if="started">');
  assert.ok(directEndIdx > 0);
  const directSection = tpl.slice(0, directEndIdx);
  const rechargeSection = tpl.slice(directEndIdx);

  assert.equal(directSection.includes('commerce.recharge.newOrder'), false);
  assert.equal(directSection.includes('commerce.recharge.expired'), false);
  assert.equal(directSection.includes('commerce.directPay.checkout.shopMore'), true);
  assert.equal(directSection.includes('commerce.directPay.checkout.chooseAgain'), true);
  assert.equal(directSection.includes('commerce.directPay.checkout.expired'), true);
  assert.equal(rechargeSection.includes('commerce.recharge.newOrder'), true);
});

test('Wave 2 买家体验回归：我的订单 5-Tab / 提示条 / 单状态 Tag / 再次购买 与 我的余额双 Tab / 三向筛选', async () => {
  // 1. toBuyerOrderStatusTabs 5-Tab、权限隐藏与 FE-03 方案 A 色调/零值静默/条件高亮
  const tabsFull = selfServicePresentation.toBuyerOrderStatusTabs({
    counts: { all: 10, delivered: 5, processing: 2, dispatch_pending: 1, uncertain: 1, not_delivered: 1 },
    unpaidDirectCount: 2,
    canDirectPayView: true,
  });
  assert.deepEqual(
    Array.from(tabsFull, item => [item.name, item.label, item.count]),
    [
      ['ALL', '全部', 10],
      ['DIRECT', '待付款', 2],
      ['IN_PROGRESS', '处理中', 4],
      ['DELIVERED', '已完成', 5],
      ['NOT_DELIVERED', '未成功 / 异常', 1],
    ]
  );
  assert.deepEqual(
    Array.from(tabsFull, item => ({
      name: item.name,
      tone: item.tone,
      dot: item.dot,
      highlight: Boolean(item.highlight),
    })),
    [
      { name: 'ALL', tone: 'neutral', dot: false, highlight: false },
      { name: 'DIRECT', tone: 'warning', dot: true, highlight: true },
      { name: 'IN_PROGRESS', tone: 'primary', dot: true, highlight: false },
      { name: 'DELIVERED', tone: 'success', dot: true, highlight: false },
      { name: 'NOT_DELIVERED', tone: 'danger', dot: true, highlight: true },
    ]
  );

  // 零值待付款/处理中/异常时：ALL 与零值 DIRECT 回归 neutral，IN_PROGRESS 隐点，NOT_DELIVERED 不高亮
  const tabsZero = selfServicePresentation.toBuyerOrderStatusTabs({
    counts: { all: 5, delivered: 5, processing: 0, dispatch_pending: 0, uncertain: 0, not_delivered: 0 },
    unpaidDirectCount: 0,
    canDirectPayView: true,
  });
  assert.deepEqual(
    Array.from(tabsZero, item => ({
      name: item.name,
      tone: item.tone,
      dot: item.dot,
      highlight: Boolean(item.highlight),
    })),
    [
      { name: 'ALL', tone: 'neutral', dot: false, highlight: false },
      { name: 'DIRECT', tone: 'neutral', dot: false, highlight: false },
      { name: 'IN_PROGRESS', tone: 'primary', dot: false, highlight: false },
      { name: 'DELIVERED', tone: 'success', dot: true, highlight: false },
      { name: 'NOT_DELIVERED', tone: 'danger', dot: true, highlight: false },
    ]
  );

  const tabsNoDirect = selfServicePresentation.toBuyerOrderStatusTabs({
    counts: { all: 3, delivered: 1, processing: 1, dispatch_pending: 0, uncertain: 0, not_delivered: 1 },
    unpaidDirectCount: 2,
    canDirectPayView: false,
  });
  assert.equal(tabsNoDirect.some(item => item.name === 'DIRECT'), false);

  // 2. my-orders.vue：移除顶部未付款横幅，强化 StatusTabs 待付款高亮计数徽标与零值中性正名
  const myOrdersMounted = mountSfc(
    'src/views/commerce/my-orders.vue',
    {
      'vue-router': {
        useRoute: () => ({ query: {} }),
        useRouter: () => ({ push() {}, replace() {} }),
      },
      '@/api/commerce/payment': {
        listMyDirectPurchases: async () => ({ records: [], total: '0' }),
      },
    },
    { runMounted: false }
  );
  assert.equal(myOrdersMounted.template.includes('<el-alert'), false);
  myOrdersMounted.state.unpaidDirectCount.value = 0;
  const directTabZero = myOrdersMounted.state.statusTabItems.value.find(item => item.name === 'DIRECT');
  assert.equal(directTabZero?.count, 0);
  assert.equal(directTabZero?.tone, 'neutral');
  assert.equal(directTabZero?.highlight, false);
  myOrdersMounted.state.unpaidDirectCount.value = 3;
  const directTab = myOrdersMounted.state.statusTabItems.value.find(item => item.name === 'DIRECT');
  assert.equal(directTab?.count, 3);
  assert.equal(directTab?.highlight, true);
  assert.equal(directTab?.tone, 'warning');
  myOrdersMounted.state.activeTab.value = 'DIRECT';
  assert.equal(myOrdersMounted.state.isDirectView.value, true);
  myOrdersMounted.state.activeTab.value = 'IN_PROGRESS';
  assert.equal(myOrdersMounted.state.activeStatus.value, 'IN_PROGRESS');

  // 3. orders-list.vue：买家态去重退换 Tag、单状态 Tag 与「再次购买」跳转
  const pushCalls = [];
  const ordersListMounted = mountSfc(
    'src/views/commerce/components/orders-list.vue',
    {
      'vue-router': {
        useRoute: () => ({ query: {} }),
        useRouter: () => ({ push: arg => pushCalls.push(arg), replace() {} }),
      },
      '@/api/commerce/selfService': {
        getOrders: async () => ({ records: [], total: 0 }),
        getOrder: async () => null,
        getOrderBuyerOptions: async () => [],
        getMyDelivery: async () => ({ records: [] }),
        getMyDownload: async () => ({ url: '' }),
      },
    },
    { props: { personal: true, status: '' }, runMounted: false }
  );
  assert.equal(ordersListMounted.state.canBuyAgain({ fulfillment_status: 'DELIVERED' }), true);
  assert.equal(ordersListMounted.state.canBuyAgain({ fulfillment_status: 'PROCESSING' }), false);
  ordersListMounted.state.buyAgain({ product_id: 'p-100', sku_id: 's-200' });
  ordersListMounted.state.buyAgain({ product_id: '', sku_id: '' });
  assert.deepEqual(JSON.parse(JSON.stringify(pushCalls)), [
    { path: '/commerce/shop', query: { product: 'p-100', sku: 's-200' } },
    '/commerce/shop',
  ]);
  const ordersListTpl = ordersListMounted.template;
  assert.equal(ordersListTpl.includes('<template v-if="personal">'), true);
  assert.equal(ordersListTpl.includes('class="order-meta-muted"'), true);
  assert.equal(ordersListTpl.includes("t('commerce.orders.buyAgain')"), true);

  // 4. my-assets.vue：双 Tab 与 ALL/INCOME/EXPENSE 方向筛选（固定关闭直付流水透传）
  const entryQueries = [];
  const myAssetsMounted = mountSfc(
    'src/views/commerce/my-assets.vue',
    {
      'vue-router': {
        useRoute: () => ({ query: {} }),
        useRouter: () => ({ push() {}, replace: async () => {} }),
      },
      '@/store/user': { useUserStore: () => ({ permission: { 'commerce:me:recharge': true } }) },
      '@/api/commerce/payment': {
        getMyRecharges: async () => ({ records: [], total: '0', current: 1, size: 10 }),
        cancelMyRecharge: async () => ({}),
        applyMyRefund: async () => ({}),
        cancelMyRefund: async () => ({}),
      },
      '@/api/commerce/selfService': {
        getMyAsset: async () => ({ id: '1', available: '500', status: 1 }),
        getMyEntries: async (current, size, query) => {
          entryQueries.push({ current, size, ...query });
          return { records: [], total: 0 };
        },
      },
    },
    { runMounted: false }
  );
  assert.deepEqual(
    Array.from(myAssetsMounted.state.directionTabs.value, item => item.value),
    ['', 'INCOME', 'EXPENSE']
  );
  await myAssetsMounted.state.selectDirection('EXPENSE');
  assert.deepEqual(entryQueries.at(-1), {
    current: 1,
    size: 10,
    direction: 'EXPENSE',
    include_direct_pass_through: false,
  });
  assert.equal(myAssetsMounted.template.includes('includeDirectPassThrough'), false);
  assert.equal(myAssetsMounted.template.includes("name=\"ledger\""), true);
  assert.equal(myAssetsMounted.template.includes("name=\"recharges\""), true);
});

test('Wave 2 运营体验回归：支付 3 步直付向导、收款记录买家列/去向、库存默认总览与弹窗反查、商品抽屉折叠分级', async () => {
  // 1. payment-settings.vue：FE-04 v0.2 极简页头（移除反向开关按钮，#status 收敛为紧凑点状状态摘要条）
  const paySettingsSrc = read('src/views/commerce/payment-settings.vue');
  const paySettingsDesc = parse(paySettingsSrc, { filename: 'src/views/commerce/payment-settings.vue' }).descriptor;
  const paySettingsTpl = paySettingsDesc.template?.content ?? '';
  const paySettingsCss = paySettingsDesc.styles.map(item => item.content).join('\n');
  assert.equal(paySettingsTpl.includes('revisionBadge'), false);
  assert.equal(paySettingsTpl.includes('payment-settings-status-summary'), true);
  assert.equal(paySettingsTpl.includes('<el-tag'), false);
  assert.equal(paySettingsTpl.includes('previewBuyerCheckout'), true);
  assert.equal(paySettingsTpl.includes('refreshAction'), true);
  assert.equal(paySettingsTpl.includes('enableDirectPayAction'), false);
  assert.equal(paySettingsTpl.includes('disableDirectPayAction'), false);
  assert.equal(paySettingsTpl.includes('openRecharge'), false);
  assert.equal(paySettingsTpl.includes('pauseRecharge'), false);
  assert.equal(paySettingsTpl.includes('changeDirectPayAvailability'), false);
  assert.equal(paySettingsTpl.includes('changeCheckoutAvailability'), false);
  assert.match(paySettingsCss, /\.payment-settings-status-summary\s*\{[^}]*background:\s*var\(--saber-surface\)/);
  assert.match(paySettingsCss, /\.payment-settings-status-summary__dot--warn\s*\{[^}]*background:\s*var\(--saber-status-warning-dot\)/);

  const paySettingsMounted = mountSfc(
    'src/views/commerce/payment-settings.vue',
    {
      'vue-router': {
        useRoute: () => ({ query: {} }),
        useRouter: () => ({ push() {}, replace: async () => {} }),
        onBeforeRouteLeave() {},
      },
      '@/store/user': { useUserStore: () => ({ permission: { 'commerce:payment:settings:view': true } }) },
    },
    { runMounted: false }
  );
  paySettingsMounted.state.handleHeaderState({
    ...paySettingsMounted.state.headerState.value,
    hasSettings: true,
    enabled: true,
    directPayEnabled: true,
    balancePayEnabled: true,
    directPayReadinessCount: 0,
  });
  assert.equal(paySettingsMounted.state.rechargeStatusDot.value, 'ok');
  assert.equal(paySettingsMounted.state.directPayStatusDot.value, 'ok');
  assert.equal(paySettingsMounted.state.balancePayStatusDot.value, 'ok');
  paySettingsMounted.state.handleHeaderState({
    ...paySettingsMounted.state.headerState.value,
    enabled: false,
    directPayEnabled: false,
    balancePayEnabled: false,
    directPayReadinessCount: 2,
  });
  assert.equal(paySettingsMounted.state.rechargeStatusDot.value, 'off');
  assert.equal(paySettingsMounted.state.directPayStatusDot.value, 'warn');
  assert.equal(paySettingsMounted.state.balancePayStatusDot.value, 'off');

  // 2. payment-configuration.vue：3 步直付向导 L2 中性折叠栏、去绿框/去绿中套绿、直付卡 L1/L3 与 pricing Tab 对称「开放余额充值」开关卡
  const payConfigSrc = read('src/views/commerce/components/payment-configuration.vue');
  const payConfigDesc = parse(payConfigSrc, { filename: 'src/views/commerce/components/payment-configuration.vue' }).descriptor;
  const payConfigCss = payConfigDesc.styles.map(item => item.content).join('\n');
  assert.equal(payConfigCss.includes('.launch-wizard--ready'), false);
  assert.equal(payConfigCss.includes('.direct-pay-card--open'), false);
  assert.equal(payConfigCss.includes('.launch-wizard__enc-pill--ok'), false);
  assert.match(payConfigCss, /\.launch-wizard__compact-bar\s*\{[^}]*background:\s*var\(--saber-surface\)/);
  assert.match(payConfigCss, /\.launch-wizard__enc-pill\s*\{[^}]*background:\s*var\(--saber-surface-muted\)/);
  assert.match(
    payConfigCss,
    /\.direct-pay-card__readiness--pending\s*\{[^}]*border:\s*1px solid var\(--saber-border\)[^}]*border-left:\s*3px solid var\(--saber-status-warning-dot\)[^}]*background:\s*var\(--saber-status-warning-soft\)/
  );

  const directOnlyFixture = {
    enabled: false,
    revision: '3',
    direct_pay_enabled: true,
    direct_pay_revision: '1',
    encryption_ready: true,
    readiness_issues: ['RECHARGE_PACKAGE'],
    direct_pay_readiness_issues: [],
    addresses: { notify_origin: 'https://pay.example.com', return_url: '', revision: '1' },
    merchants: [{ id: 'm1', channel: 'ALIPAY', merchant_ref: 'ali', app_ref: 'app', name: '支付宝', enabled: true, credential_configured: true, gateway_url: '', revision: '1', credential_version: '1', wap_enabled: true }],
    bindings: [{ method: 'ALIPAY', merchant_id: 'm1', enabled: true, revision: '1', sort: 1 }],
    packages: [],
    custom_policy: { enabled: false, points_per_yuan: '100', min_amount_fen: '100', max_amount_fen: '10000', integer_yuan_only: false, apply_tier_bonus: false, quick_amounts_fen: [], revision: '1' },
    platform_policy: { balance_pay_enabled: true, balance_pay_sort: 0, combo_pay_enabled: true, default_method: 'AUTO', revision: '1' },
  };
  const payConfigMounted = mountSfc(
    'src/views/commerce/components/payment-configuration.vue',
    {
      '@/store/user': { useUserStore: () => ({ permission: { 'commerce:payment:settings:view': true, 'commerce:payment:settings:edit': true } }) },
      '@/api/commerce/payment': {
        getPaymentSettings: async () => directOnlyFixture,
        savePaymentSettings: async () => directOnlyFixture,
        savePaymentMerchant: async () => directOnlyFixture.merchants[0],
        testPaymentMerchant: async () => ({ healthy: true, latency_ms: 5, checks: [] }),
      },
    },
    { props: { activeTab: 'providers', hideTabs: true }, runMounted: true }
  );
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(
    Array.from(payConfigMounted.state.wizardSteps.value, item => item.id),
    ['CRYPTO_WEBHOOK', 'MERCHANT_CRED', 'PAYMENT_METHOD']
  );
  assert.equal(payConfigMounted.state.allReady.value, true);
  assert.equal(payConfigMounted.state.completedWizardCount.value, 3);
  assert.equal(payConfigMounted.state.headerState.value.toggleDisabled, true);
  assert.equal(payConfigMounted.state.rechargeToggleDisabled.value, true);
  assert.equal(payConfigMounted.template.includes('optionalRechargeNote'), true);
  assert.equal(payConfigMounted.template.includes('<el-tag'), false);
  assert.equal(
    payConfigMounted.template.includes('<inline-hint tone="success" :text="t(\'commerce.payment.directPay.readyHint\')" />'),
    true
  );
  assert.match(
    payConfigMounted.template,
    /v-if="currentTab === 'pricing'"[\s\S]*class="direct-pay-card recharge-availability-card"[\s\S]*commerce\.payment\.openRecharge[\s\S]*changeCheckoutAvailability\(Boolean\(val\)\)/
  );
  assert.equal(
    payConfigMounted.template.includes('<inline-hint tone="success" :text="t(\'commerce.payment.wizard.allReadyTitle\')" />'),
    true
  );

  // pricing Tab 对称「开放余额充值」开关卡片：走 confirmAction 二次确认、取消拦截与并发锁
  let confirmCount = 0;
  let confirmAccepted = true;
  const savedRechargePayloads = [];
  const rechargeReadyFixture = {
    ...directOnlyFixture,
    readiness_issues: [],
    packages: [{ id: 'p1', name: '基础档', amount_fen: '1000', points: '1000', sort: 1, enabled: true, revision: '1', badge: '' }],
  };
  const payConfigPricingMounted = mountSfc(
    'src/views/commerce/components/payment-configuration.vue',
    {
      'element-plus': {
        ElMessage: { info() {}, warning() {}, success() {}, error() {} },
        ElMessageBox: {
          confirm: async () => {
            confirmCount += 1;
            if (!confirmAccepted) throw new Error('cancel');
            return 'confirm';
          },
        },
      },
      '@/store/user': { useUserStore: () => ({ permission: { 'commerce:payment:settings:view': true, 'commerce:payment:settings:edit': true } }) },
      '@/api/commerce/payment': {
        getPaymentSettings: async () => structuredClone(rechargeReadyFixture),
        savePaymentSettings: async payload => {
          savedRechargePayloads.push(payload);
          return { ...structuredClone(rechargeReadyFixture), enabled: payload.enabled, revision: '4' };
        },
        savePaymentMerchant: async () => rechargeReadyFixture.merchants[0],
        testPaymentMerchant: async () => ({ healthy: true, latency_ms: 5, checks: [] }),
      },
    },
    { props: { activeTab: 'pricing', hideTabs: true }, runMounted: true }
  );
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(payConfigPricingMounted.state.rechargeToggleDisabled.value, false);
  await payConfigPricingMounted.state.changeCheckoutAvailability(true);
  assert.equal(confirmCount, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(savedRechargePayloads)), [
    { scope: 'RECHARGE', enabled: true, revision: '3' },
  ]);
  assert.equal(payConfigPricingMounted.state.settings.value?.enabled, true);

  confirmAccepted = false;
  await payConfigPricingMounted.state.changeCheckoutAvailability(false);
  assert.equal(confirmCount, 2);
  assert.equal(savedRechargePayloads.length, 1);
  assert.equal(payConfigPricingMounted.state.settings.value?.enabled, true);

  const payConfigReadOnly = mountSfc(
    'src/views/commerce/components/payment-configuration.vue',
    {
      '@/store/user': { useUserStore: () => ({ permission: { 'commerce:payment:settings:view': true, 'commerce:payment:settings:edit': false } }) },
      '@/api/commerce/payment': {
        getPaymentSettings: async () => structuredClone(rechargeReadyFixture),
        savePaymentSettings: async () => structuredClone(rechargeReadyFixture),
        savePaymentMerchant: async () => rechargeReadyFixture.merchants[0],
        testPaymentMerchant: async () => ({ healthy: true, latency_ms: 5, checks: [] }),
      },
    },
    { props: { activeTab: 'pricing', hideTabs: true }, runMounted: true }
  );
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(payConfigReadOnly.state.rechargeToggleDisabled.value, true);

  // 3. recharge-orders.vue：buyer_keyword 检索与直付成交/转入余额展示
  const rechargeQueries = [];
  const rechargeOrdersMounted = mountSfc(
    'src/views/commerce/components/recharge-orders.vue',
    {
      'vue-i18n': { useI18n: () => ({ t, te: key => t(key) !== key }) },
      '@/api/commerce/payment': {
        getAdminRecharges: async (current, size, query) => {
          rechargeQueries.push({ current, size, ...query });
          return { records: [], total: '0', current, size };
        },
        getAdminRecharge: async () => null,
        refundRecharge: async () => ({}),
      },
    },
    { runMounted: false }
  );
  assert.equal(Object.hasOwn(rechargeOrdersMounted.state.filters.value, 'buyer_keyword'), true);
  rechargeOrdersMounted.state.filters.value.buyer_keyword = 'alice';
  await rechargeOrdersMounted.state.handleFilterSearch();
  assert.equal(rechargeQueries.at(-1).buyer_keyword, 'alice');
  assert.equal(
    rechargeOrdersMounted.state.creditOutcomeText({
      order_scene: 'DIRECT_PURCHASE',
      payment_state: 'PAID',
      direct_order_id: 'ord-1',
      points: '1990',
    }),
    '直付成交（不留余额）'
  );
  assert.equal(
    rechargeOrdersMounted.state.creditOutcomeText({
      order_scene: 'DIRECT_PURCHASE',
      payment_state: 'PAID',
      direct_order_id: '',
      points: '1990',
    }),
    '转入余额 ¥19.90'
  );
  assert.equal(
    rechargeOrdersMounted.state.creditOutcomeText({
      order_scene: 'RECHARGE',
      payment_state: 'PAID',
      direct_order_id: '',
      points: '1000',
    }),
    '¥10.00'
  );
  assert.equal(rechargeOrdersMounted.template.includes('row.buyer_name'), true);

  // 4. inventory.vue：默认 skus Tab、弹窗反查无内联面板
  const inventoryMounted = mountSfc(
    'src/views/commerce/inventory.vue',
    {
      'vue-router': {
        useRouter: () => ({ push() {}, replace: async () => {} }),
        useRoute: () => ({ query: {} }),
      },
      '@/api/commerce/inventory': {
        getCards: async () => ({ records: [], total: 0 }),
        getInventorySkuOptions: async () => ({ records: [] }),
        getCardBatches: async () => ({ records: [], total: 0 }),
      },
    },
    { runMounted: false }
  );
  assert.equal(inventoryMounted.state.tab.value, 'skus');
  assert.equal(inventoryMounted.template.includes('class="lookup-panel"'), false);
  assert.equal(inventoryMounted.template.includes('lookupToolbarBtn'), true);
  assert.equal(inventoryMounted.template.includes('v-model="lookupDialogVisible"'), true);

  // 5. product-editor-drawer.vue：高级选项折叠与动态摘要徽章
  const editorMounted = mountSfc(
    'src/views/commerce/components/product-editor-drawer.vue',
    {
      '@/api/commerce/catalog': {
        getProduct: async () => ({ product: {}, skus: [] }),
        saveProduct: async () => ({}),
        saveSku: async () => ({}),
      },
      '@/api/resource/file': { uploadFile: async () => ({}) },
      '@/api/resource/management': { getAttachList: async () => ({ records: [], total: 0 }) },
      '@/utils/permission': { hasActionPermission: () => true },
    },
    {
      props: {
        modelValue: false,
        productId: '',
        categoryOptions: [],
        providers: [],
      },
      runMounted: false,
    }
  );
  assert.equal(editorMounted.state.advancedConfiguredCount.value, 0);
  editorMounted.state.draft.value.refundable = true;
  editorMounted.state.draft.value.highlights = ['即时发货'];
  editorMounted.state.draft.value.code = 'VIP-CARD';
  assert.ok(editorMounted.state.advancedConfiguredCount.value >= 3);
  assert.equal(editorMounted.template.includes('<el-collapse'), true);
  assert.equal(editorMounted.template.includes('advancedConfiguredBadge'), true);
  assert.equal(editorMounted.template.includes('advancedUnconfiguredBadge'), true);
});

test('payment-routing-panel 回归：未绑定方式重排不产生虚假未保存、保留未保存草稿、直付部分保存同步', async () => {
  const saveBindingCalls = [];
  const saveSettingsCalls = [];
  const reactiveSettings = vue.reactive({
    enabled: true,
    revision: '5',
    direct_pay_enabled: true,
    direct_pay_revision: '2',
    merchants: [
      {
        id: 'm1',
        name: '支付宝商户',
        channel: 'ALIPAY',
        enabled: true,
        credential_configured: true,
        notify_url: 'https://pay.example.com/notify/m1',
        allow_refund: true,
        allow_user_refund: false,
        merchant_ref: 'ali',
        app_ref: 'app1',
        gateway_url: '',
        revision: '1',
        credential_version: '1',
        wap_enabled: true,
        identity_locked: false,
      },
      {
        id: 'm2',
        name: '微信商户',
        channel: 'WECHAT',
        enabled: true,
        credential_configured: true,
        notify_url: 'https://pay.example.com/notify/m2',
        allow_refund: true,
        allow_user_refund: false,
        merchant_ref: 'wx',
        app_ref: 'app2',
        gateway_url: '',
        revision: '1',
        credential_version: '1',
        wap_enabled: true,
        identity_locked: false,
      },
    ],
    bindings: [{ method: 'ALIPAY', enabled: true, merchant_id: 'm1', sort: 20, revision: '4' }],
    platform_policy: {
      balance_pay_enabled: true,
      balance_pay_sort: 10,
      combo_pay_enabled: true,
      default_method: 'AUTO',
      revision: '6',
    },
    packages: [],
    addresses: { notify_origin: 'https://api.example.com', return_url: '', revision: '1' },
    encryption_ready: true,
    readiness_issues: [],
    direct_pay_readiness_issues: [],
    custom_policy: {
      enabled: false,
      points_per_yuan: '100',
      min_amount_fen: '500',
      max_amount_fen: '500000',
      integer_yuan_only: false,
      apply_tier_bonus: false,
      quick_amounts_fen: [],
      revision: '3',
    },
  });

  let rejectPlatformPolicy = false;
  const routing = mountSfc(
    'src/views/commerce/components/payment-routing-panel.vue',
    {
      '@/api/commerce/payment': {
        savePaymentSettings: async payload => {
          saveSettingsCalls.push(JSON.parse(JSON.stringify(payload)));
          if (payload.scope === 'DIRECT_PAY') {
            return {
              ...JSON.parse(JSON.stringify(reactiveSettings)),
              direct_pay_enabled: payload.direct_pay_enabled,
              direct_pay_revision: '3',
            };
          }
          if (rejectPlatformPolicy && payload.scope === 'PLATFORM_POLICY') {
            throw new Error('platform policy error');
          }
          return JSON.parse(JSON.stringify(reactiveSettings));
        },
        savePaymentBinding: async payload => {
          saveBindingCalls.push(JSON.parse(JSON.stringify(payload)));
          return {
            method: payload.method,
            merchant_id: payload.merchant_id,
            enabled: payload.enabled,
            sort: payload.sort ?? 0,
            revision: '1',
          };
        },
        reorderPaymentMethods: async payload => {
          const alipayItem = payload.items.find(item => item.method === 'ALIPAY');
          const balanceItem = payload.items.find(item => item.method === 'BALANCE');
          return {
            platform_policy: {
              ...reactiveSettings.platform_policy,
              balance_pay_sort: balanceItem ? balanceItem.sort : reactiveSettings.platform_policy.balance_pay_sort,
              revision: String(Number(reactiveSettings.platform_policy.revision) + 1),
            },
            bindings: [
              {
                ...reactiveSettings.bindings[0],
                sort: alipayItem ? alipayItem.sort : reactiveSettings.bindings[0].sort,
                revision: String(Number(reactiveSettings.bindings[0].revision) + 1),
              },
            ],
          };
        },
      },
    },
    {
      props: {
        settings: reactiveSettings,
        canEdit: true,
        busy: false,
        reloadRequired: false,
      },
    }
  );

  const applyParentReorder = reply => {
    if (reply.platform_policy) {
      reactiveSettings.platform_policy = reply.platform_policy;
    }
    for (const saved of reply.bindings ?? []) {
      const idx = reactiveSettings.bindings.findIndex(item => item.method === saved.method);
      if (idx === -1) reactiveSettings.bindings.push(saved);
      else reactiveSettings.bindings[idx] = saved;
    }
  };

  // 1. 重排使未绑定的 WECHAT 从 fallback sort=2 变为 local sort=0，不应触发虚假未保存
  await routing.state.moveMethod('BALANCE', 1);
  const firstReorder = routing.emitted.filter(e => e.event === 'reordered').at(-1).args[0];
  applyParentReorder(firstReorder);
  await vue.nextTick();

  assert.equal(routing.state.drafts.value.WECHAT.sort, 0);
  assert.equal(routing.state.panelDirty.value, false);
  assert.equal(routing.emitted.filter(e => e.event === 'update:dirty').at(-1).args[0], false);
  const wechatCardAfterReorder = routing.state.orderedCards.value.find(c => c.method === 'WECHAT');
  assert.equal(routing.state.canSaveCard(wechatCardAfterReorder), false);

  // 2. 为 WECHAT 选择商户后变为脏态并可保存，保存后提交 sort=0 并恢复干净态
  routing.state.drafts.value.WECHAT.merchant_id = 'm2';
  await vue.nextTick();
  assert.equal(routing.state.panelDirty.value, true);
  const wechatCardDirty = routing.state.orderedCards.value.find(c => c.method === 'WECHAT');
  assert.equal(routing.state.canSaveCard(wechatCardDirty), true);

  await routing.state.saveCard('WECHAT');
  assert.equal(saveBindingCalls.length, 1);
  assert.equal(saveBindingCalls[0].method, 'WECHAT');
  assert.equal(saveBindingCalls[0].sort, 0);
  const savedWechat = routing.emitted.filter(e => e.event === 'saved').at(-1).args[0];
  reactiveSettings.bindings.push(savedWechat);
  await vue.nextTick();
  assert.equal(routing.state.panelDirty.value, false);

  // 3. 修改 ALIPAY.enabled 未保存草稿后执行重排，应保留草稿并更新 revision/sort
  routing.state.drafts.value.ALIPAY.enabled = false;
  await vue.nextTick();
  assert.equal(routing.state.panelDirty.value, true);
  await routing.state.moveMethod('ALIPAY', -1);
  const secondReorder = routing.emitted.filter(e => e.event === 'reordered').at(-1).args[0];
  applyParentReorder(secondReorder);
  await vue.nextTick();

  assert.equal(routing.state.drafts.value.ALIPAY.enabled, false);
  assert.equal(routing.state.drafts.value.ALIPAY.revision, secondReorder.bindings[0].revision);
  assert.equal(routing.state.drafts.value.ALIPAY.sort, secondReorder.bindings[0].sort);
  assert.equal(routing.state.panelDirty.value, true);

  // 恢复 ALIPAY.enabled 使绑定干净，验证步骤 4
  routing.state.drafts.value.ALIPAY.enabled = true;
  await vue.nextTick();
  assert.equal(routing.state.panelDirty.value, false);

  // 4. 同时修改直付与平台策略，若 PLATFORM_POLICY 失败，已成功的 DIRECT_PAY 仍立即同步父级
  rejectPlatformPolicy = true;
  routing.state.draftDirectPayEnabled.value = false;
  routing.state.draftPolicy.value.combo_pay_enabled = false;
  await vue.nextTick();
  await routing.state.savePolicy();

  assert.equal(saveSettingsCalls.length, 2);
  assert.equal(saveSettingsCalls[0].scope, 'DIRECT_PAY');
  assert.equal(saveSettingsCalls[1].scope, 'PLATFORM_POLICY');
  const savedSettingsEvents = routing.emitted.filter(e => e.event === 'savedSettings');
  assert.equal(savedSettingsEvents.length, 1);
  assert.equal(savedSettingsEvents[0].args[0].direct_pay_enabled, false);
  assert.equal(savedSettingsEvents[0].args[0].direct_pay_revision, '3');
});

test('WO-01 H1/M3/H3/H5 回归：默认方式按持久化绑定校验、48302 冲突保留、余额未知不禁用、48234 策略感知、FALLBACK 服务端分页', async () => {
  // 1. M3 + H1：isDefaultMethodValid 仅认 serverBindings，且 DIRECT_PAY 成功 + PLATFORM_POLICY 48302 冲突时同步 direct_pay_revision 并保留 reloadRequired
  const baseSettings = {
    enabled: true,
    revision: '5',
    direct_pay_enabled: true,
    direct_pay_revision: '2',
    merchants: [
      {
        id: 'm2',
        name: '微信商户',
        channel: 'WECHAT',
        enabled: true,
        credential_configured: true,
        notify_url: 'https://pay.example.com/notify/m2',
        allow_refund: true,
        allow_user_refund: false,
        merchant_ref: 'wx',
        app_ref: 'app2',
        gateway_url: '',
        revision: '1',
        credential_version: '1',
        wap_enabled: true,
        identity_locked: false,
      },
    ],
    bindings: [],
    platform_policy: {
      balance_pay_enabled: true,
      balance_pay_sort: 10,
      combo_pay_enabled: true,
      default_method: 'AUTO',
      revision: '6',
    },
    packages: [],
    addresses: { notify_origin: 'https://api.example.com', return_url: '', revision: '1' },
    encryption_ready: true,
    readiness_issues: [],
    direct_pay_readiness_issues: [],
    custom_policy: {
      enabled: false,
      points_per_yuan: '100',
      min_amount_fen: '500',
      max_amount_fen: '500000',
      integer_yuan_only: false,
      apply_tier_bonus: false,
      quick_amounts_fen: [],
      revision: '3',
    },
  };
  const reactiveCfg = vue.reactive(JSON.parse(JSON.stringify(baseSettings)));

  const routingPanel = mountSfc(
    'src/views/commerce/components/payment-routing-panel.vue',
    {
      '@/api/commerce/payment': {
        savePaymentSettings: async payload => {
          if (payload.scope === 'DIRECT_PAY') {
            return {
              ...JSON.parse(JSON.stringify(reactiveCfg)),
              direct_pay_enabled: payload.direct_pay_enabled,
              direct_pay_revision: '3',
            };
          }
          throw Object.assign(new Error('conflict'), { response: { data: { code: 48302 } } });
        },
        savePaymentBinding: async payload => payload,
        reorderPaymentMethods: async () => ({ bindings: [] }),
      },
      '../adminSupport': {
        versionConflict: error => error?.response?.data?.code === 48302,
      },
    },
    {
      props: {
        settings: reactiveCfg,
        canEdit: true,
        busy: false,
        reloadRequired: false,
      },
    }
  );

  // 未保存绑定草稿（drafts.WECHAT.enabled=true），serverBindings.WECHAT 仍未绑定启用 -> isDefaultMethodValid 必须为 false
  routingPanel.state.drafts.value.WECHAT.merchant_id = 'm2';
  routingPanel.state.drafts.value.WECHAT.enabled = true;
  routingPanel.state.draftPolicy.value.default_method = 'WECHAT';
  await vue.nextTick();
  assert.equal(routingPanel.state.isDefaultMethodValid.value, false);
  assert.equal(routingPanel.state.canSavePolicy.value, false);
  assert.match(routingPanel.state.defaultMethodErrorText.value, /保存并启用对应渠道绑定/);

  // 持久化绑定后变为合法
  reactiveCfg.bindings.push({
    method: 'WECHAT',
    merchant_id: 'm2',
    enabled: true,
    sort: 20,
    revision: '1',
  });
  await vue.nextTick();
  assert.equal(routingPanel.state.isDefaultMethodValid.value, true);

  // Step 1 DIRECT_PAY 成功，Step 2 PLATFORM_POLICY 报 48302 冲突
  routingPanel.state.draftDirectPayEnabled.value = false;
  routingPanel.state.draftPolicy.value.default_method = 'AUTO';
  routingPanel.state.draftPolicy.value.combo_pay_enabled = false;
  await vue.nextTick();
  await routingPanel.state.savePolicy();
  const savedIdx = routingPanel.emitted.findLastIndex(e => e.event === 'savedSettings');
  const conflictIdx = routingPanel.emitted.findLastIndex(e => e.event === 'conflict');
  assert.ok(savedIdx >= 0);
  assert.ok(conflictIdx > savedIdx, '48302 冲突事件必须在 savedSettings 之后保持 reloadRequired=true');
  assert.equal(routingPanel.emitted[savedIdx].args[0].direct_pay_revision, '3');

  // 2. H3：shop-redemption-modal 余额为 null 时不标余额不足、不禁用 BALANCE
  const unknownBalanceModal = mountSfc(
    'src/views/commerce/components/shop-redemption-modal.vue',
    {
      '@/api/commerce/selfService': {
        getMyDelivery: async () => ({ records: [] }),
        getMyDownload: async () => ({ url: '' }),
      },
    },
    {
      props: {
        modelValue: true,
        detail: {
          product: { id: 'p1', name: '卡密商品', delivery_type: 'CARD', refundable: false },
          skus: [],
        },
        selected: { id: 's1', name: '标准版', points_price: '1990', sale_revision: '1' },
        balance: null,
        quantity: 1,
        maxQuantity: 10,
        quoteTotal: '1990',
        settlementChoice: 'BALANCE',
        orderedMethods: [
          { method: 'BALANCE', enabled: true, sort: 0 },
          { method: 'WECHAT', enabled: true, sort: 1 },
        ],
        defaultMethod: 'BALANCE',
        balancePayEnabled: true,
        comboPayEnabled: true,
        canRedeem: true,
        canConfirm: true,
        canDeliver: true,
      },
    }
  );
  assert.equal(unknownBalanceModal.state.balanceKnown.value, false);
  assert.equal(unknownBalanceModal.state.balanceDefinitelyInsufficient.value, false);
  assert.equal(unknownBalanceModal.state.isMethodOptionDisabled('BALANCE'), false);
  assert.equal(unknownBalanceModal.state.recommendedMethod.value, 'BALANCE');

  // 3. H3：shop.vue 捕获 48234 后先并发刷新余额与支付策略；仅在 balancePayEnabled=true 时切 BALANCE
  class TestBladeBusinessError extends Error {
    constructor(code, message) {
      super(message);
      this.code = code;
    }
  }
  let mockedBalancePayEnabled = false;
  let balanceReadCalls = 0;
  let directOptionsCalls = 0;
  const shopMounted = mountSfc(
    'src/views/commerce/shop.vue',
    {
      'vue-router': {
        useRouter: () => ({ push() {}, replace() {} }),
        useRoute: () => ({ query: {} }),
      },
      '@/axios': { BladeBusinessError: TestBladeBusinessError },
      '@/store/user': {
        useUserStore: () => ({
          tenantId: '000000',
          userInfo: { userId: 'u1' },
          permission: { 'commerce:shop:redeem': true, 'commerce:me:assets': true },
          isAdmin: false,
        }),
      },
      '@/api/commerce/catalog': {
        getProducts: async () => ({ records: [], total: 0 }),
        getProduct: async () => ({ product: {}, skus: [] }),
      },
      '@/api/commerce/payment': {
        getDirectPayOptions: async () => {
          directOptionsCalls += 1;
          return {
            enabled: true,
            methods: ['WECHAT'],
            min_amount_fen: '1',
            max_amount_fen: '100000',
            points_per_yuan: '100',
            balance_pay_enabled: mockedBalancePayEnabled,
            combo_pay_enabled: false,
            default_method: 'WECHAT',
            ordered_methods: [
              { method: 'BALANCE', enabled: mockedBalancePayEnabled, sort: 0 },
              { method: 'WECHAT', enabled: true, sort: 1 },
            ],
          };
        },
        checkoutDirectPurchase: async () => {
          throw new TestBladeBusinessError(48234, '请使用余额或刷新策略');
        },
        getMyDirectPurchase: async () => ({}),
        cancelMyDirectPurchase: async () => ({}),
      },
      '@/api/commerce/selfService': {
        getShopProducts: async () => ({ records: [], total: 0 }),
        getShopCategories: async () => ({ records: [] }),
        getBuyerShopPolicy: async () => ({ default_exchange_notice: '', lock_version: '0' }),
        getShopProduct: async () => ({ product: { id: '1', delivery_type: 'CARD' }, skus: [] }),
        getMyAsset: async () => {
          balanceReadCalls += 1;
          return { id: 'a1', available: '5000', status: 1 };
        },
        getVpnPurchasePreview: async () => null,
        redeem: async () => ({}),
      },
    },
    { runMounted: false }
  );

  // 缺余额且 balancePayEnabled=false：48234 不可切回 BALANCE，应保持有效在线方式 WECHAT 并提示
  shopMounted.state.settlementChoice.value = 'WECHAT';
  await shopMounted.state.submitDirectCheckout(
    {
      productId: '1',
      request: {
        sku_id: '2',
        quantity: 1,
        sale_revision: '1',
        use_balance: false,
        expected_balance_points: '0',
        expected_cash_amount_fen: '1990',
        method: 'WECHAT',
        terminal: 'DESKTOP',
        request_id: 'req-48234-test-1234',
      },
    },
    shopMounted.state.directStorageKey.value
  );
  assert.equal(balanceReadCalls, 1);
  assert.equal(directOptionsCalls, 1);
  assert.equal(shopMounted.state.settlementChoice.value, 'WECHAT');
  assert.equal(shopMounted.state.redeemError.value, '站内余额支付暂未开放，请选择微信或支付宝购买');

  // balancePayEnabled=true 时捕获 48234 切到 BALANCE 并提示余额充足改用余额
  mockedBalancePayEnabled = true;
  await shopMounted.state.submitDirectCheckout(
    {
      productId: '1',
      request: {
        sku_id: '2',
        quantity: 1,
        sale_revision: '1',
        use_balance: false,
        expected_balance_points: '0',
        expected_cash_amount_fen: '1990',
        method: 'WECHAT',
        terminal: 'DESKTOP',
        request_id: 'req-48234-test-5678',
      },
    },
    shopMounted.state.directStorageKey.value
  );
  assert.equal(balanceReadCalls, 2);
  assert.equal(directOptionsCalls, 2);
  assert.equal(shopMounted.state.settlementChoice.value, 'BALANCE');
  assert.equal(
    shopMounted.state.changedQuote.value,
    t('commerce.directPay.checkout.balanceSufficientRedirect')
  );

  // 4. H5：recharge-orders.vue FALLBACK 页签直传 direct_purchase_state: 'FALLBACK_CREDITED'，移除前端假过滤 displayedData
  const h5Queries = [];
  const h5Orders = mountSfc(
    'src/views/commerce/components/recharge-orders.vue',
    {
      'vue-i18n': { useI18n: () => ({ t, te: key => t(key) !== key }) },
      '@/api/commerce/payment': {
        getAdminRecharges: async (current, size, query) => {
          h5Queries.push({ current, size, ...query });
          return { records: [], total: '0', current, size };
        },
        getAdminRecharge: async () => null,
        refundRecharge: async () => ({}),
      },
    },
    { runMounted: false }
  );
  assert.equal(Object.hasOwn(h5Orders.state, 'displayedData'), false);
  assert.equal(h5Orders.template.includes('displayedData'), false);
  assert.equal(h5Orders.template.includes(':data="data"'), true);

  await h5Orders.state.handleSceneTabChange('FALLBACK');
  assert.equal(h5Queries.at(-1).order_scene, 'DIRECT_PURCHASE');
  assert.equal(h5Queries.at(-1).direct_purchase_state, 'FALLBACK_CREDITED');
  assert.equal(h5Queries.at(-1).payment_state, '');

  h5Orders.state.filters.value.buyer_keyword = 'bob';
  await h5Orders.state.handleFilterSearch();
  assert.equal(h5Orders.state.sceneFilterTab.value, 'FALLBACK');
  assert.equal(h5Queries.at(-1).direct_purchase_state, 'FALLBACK_CREDITED');

  await h5Orders.state.handleSceneTabChange('RECHARGE');
  assert.equal(h5Queries.at(-1).order_scene, 'RECHARGE');
  assert.equal(h5Queries.at(-1).direct_purchase_state, '');
});

test('WO-10 M17: product-preview-dialog 与 product.vue 透传全字段预览属性并绑定租户默认须知', async () => {
  const dialogSrc = read('src/views/commerce/components/product-preview-dialog.vue');
  const dialogTpl =
    parse(dialogSrc, { filename: 'src/views/commerce/components/product-preview-dialog.vue' })
      .descriptor.template?.content ?? '';
  assert.equal(dialogTpl.includes(':refundable='), true);
  assert.equal(dialogTpl.includes(':skus='), true);
  assert.equal(dialogTpl.includes(':usage-button-text='), true);
  assert.equal(dialogTpl.includes(':card-format='), true);
  assert.equal(dialogTpl.includes(':default-notice="defaultNotice'), true);
  assert.equal(dialogTpl.includes('detail.product.effective_exchange_notice'), false);

  const mountedDialog = mountSfc(
    'src/views/commerce/components/product-preview-dialog.vue',
    {
      'vue-i18n': { useI18n: () => ({ t, te: key => t(key) !== key }) },
    },
    {
      props: {
        visible: true,
        loading: false,
        failed: false,
        detail: {
          product: {
            id: 'p1',
            name: '商品A',
            category_id: 'c1',
            delivery_type: 'CARD',
            description: 'desc',
            refundable: true,
            usage_button_text: '去使用',
            card_format: { mode: 'structured', delimiter: '|', fields: [] },
            effective_exchange_notice: '已合并须知-不应作为默认须知传入',
          },
          skus: [
            {
              id: 's1',
              code: 'S1',
              name: '月卡',
              points_price: '1200',
              sale_revision: '1',
              usage_button_text: 'SKU按钮',
              card_format_mode: 'custom',
            },
          ],
        },
        skuId: 's1',
        categoryPaths: new Map([['c1', '分类1']]),
        defaultNotice: '租户默认须知',
      },
    }
  );
  assert.equal(mountedDialog.state.previewSkus.value.length, 1);
  assert.equal(mountedDialog.state.previewSkus.value[0].usageButtonText, 'SKU按钮');
  assert.equal(mountedDialog.state.previewSkus.value[0].cardFormatMode, 'custom');

  const productMounted = mountSfc(
    'src/views/commerce/components/product.vue',
    {
      'vue-i18n': { useI18n: () => ({ t, te: key => t(key) !== key }) },
      'vue-router': { useRoute: () => ({ query: {} }), useRouter: () => ({ replace: async () => {} }) },
      '@/store/user': {
        useUserStore: () => ({
          tenantId: '000000',
          permission: { 'commerce:settings:view': true, 'commerce:catalog:view': true },
        }),
      },
      '@/api/commerce/catalog': {
        getCategories: async () => [],
        getProducts: async () => ({ records: [], total: 0 }),
        getProduct: async () => ({
          product: { id: 'p1', name: '商品A', delivery_type: 'CARD', refundable: true },
          skus: [{ id: 's1', name: '标准', points_price: '500', status: 1 }],
        }),
      },
      '@/api/commerce/settings': {
        getShopPolicy: async () => ({
          default_exchange_notice: '租户后台默认须知',
          stock_display_mode: 'exact',
          low_stock_threshold: 5,
        }),
      },
    },
    { runMounted: false }
  );
  await productMounted.state.loadBuyerPreviewDetail('p1');
  assert.equal(productMounted.state.previewDefaultNotice.value, '租户后台默认须知');
});

test('WO-10 M18 & L5: shop.vue cancelDirectPurchaseIntent 校验会话与显式报错，open() 区分下架与网络重试态', async () => {
  class TestBladeBusinessError extends Error {
    constructor(code, message) {
      super(message);
      this.code = code;
    }
  }
  let sessionCurrent = true;
  let activeTenant = '000000';
  let cancelHandler = async () => ({ intent_state: 'CLOSED' });
  let productHandler = async id => ({
    product: { id, name: '卡密商品', delivery_type: 'CARD' },
    skus: [{ id: 'sku-1', name: '默认', points_price: '100', sale_revision: '1', available_stock: '5' }],
  });
  let confirmResult = true;
  const warnings = [];
  const errors = [];
  const replacedQueries = [];
  const userStore = vue.reactive({
    tenantId: activeTenant,
    userInfo: { userId: 'u-1' },
    permission: {
      'commerce:shop:redeem': true,
      'commerce:me:assets': true,
      'commerce:me:delivery': true,
    },
  });

  const shop = mountSfc(
    'src/views/commerce/shop.vue',
    {
      '@/axios': { BladeBusinessError: TestBladeBusinessError },
      'vue-i18n': { useI18n: () => ({ t, te: key => t(key) !== key }) },
      'vue-router': {
        useRoute: () => ({ query: { product: 'p-1' } }),
        useRouter: () => ({
          push: async () => {},
          replace: async arg => replacedQueries.push(arg.query),
        }),
      },
      'element-plus': {
        ElMessage: {
          success() {},
          info() {},
          warning: msg => warnings.push(typeof msg === 'string' ? msg : (msg?.message ?? '')),
          error: msg => errors.push(typeof msg === 'string' ? msg : (msg?.message ?? '')),
        },
        ElMessageBox: {
          confirm: async () => {
            if (!confirmResult) throw new Error('cancelled');
            return true;
          },
        },
      },
      '@/store/user': { useUserStore: () => userStore },
      '@/utils/session': {
        getAuthSession: () => ({ generation: 'gen-1' }),
        isSessionCurrent: () => sessionCurrent,
      },
      '@/api/commerce/selfService': {
        getShopCategories: async () => ({ records: [] }),
        getShopProducts: async () => ({ records: [], total: 0 }),
        getShopProduct: async id => productHandler(id),
        getBuyerShopPolicy: async () => ({ default_exchange_notice: '', lock_version: '0' }),
        getMyAsset: async () => ({ id: 'a1', available: '500', status: 1 }),
        getVpnPurchasePreview: async () => ({}),
      },
      '@/api/commerce/payment': {
        getDirectPayOptions: async () => ({
          enabled: true,
          methods: [{ method: 'WECHAT', enabled: true }],
          min_amount_fen: '1',
          max_amount_fen: '100000000',
          points_per_yuan: '100',
          balance_pay_enabled: true,
          combo_pay_enabled: false,
          default_method: 'AUTO',
        }),
        cancelMyDirectPurchase: async id => cancelHandler(id),
      },
    },
    { runMounted: false }
  );

  // L5: 5xx/网络异常保留弹窗与 detailFailed 重试态，不清空 URL 参数
  productHandler = async () => {
    throw new Error('503 Service Unavailable');
  };
  await shop.state.open('p-network', undefined, true);
  assert.equal(shop.state.visible.value, true);
  assert.equal(shop.state.detailFailed.value, true);
  assert.equal(warnings.length, 0);
  assert.equal(replacedQueries.at(-1).product, 'p-network');

  // L5: 48203（不存在/下架）才关窗、提示下架并清理 URL 参数
  productHandler = async () => {
    throw new TestBladeBusinessError(48203, '商品不存在或已下架');
  };
  await shop.state.open('p-missing', undefined, true);
  assert.equal(shop.state.visible.value, false);
  assert.equal(warnings.at(-1), t('commerce.shop.sharedProductUnavailable'));
  assert.equal(replacedQueries.at(-1).product, undefined);

  // M18: 非 48236/48205 失败显式报错，不再静默吞错
  cancelHandler = async () => {
    throw new TestBladeBusinessError(500, '网关超时，请稍后再试');
  };
  await shop.state.cancelDirectPurchaseIntent({ id: 'intent-1' });
  assert.equal(errors.at(-1), '网关超时，请稍后再试');

  // M18: 确认后会话代际失效则放弃后续请求与状态变更
  let cancelCalls = 0;
  cancelHandler = async () => {
    cancelCalls += 1;
    return { intent_state: 'CLOSED' };
  };
  const errCountBefore = errors.length;
  sessionCurrent = false;
  await shop.state.cancelDirectPurchaseIntent({ id: 'intent-2' });
  assert.equal(cancelCalls, 0);
  assert.equal(errors.length, errCountBefore);
});

test('WO-10 L4: product-editor-drawer 使用 CSS.escape(focusSkuId) 与局部容错，不污染 loadFailed', async () => {
  const escapedCalls = [];
  let capturedSelector = '';
  const drawer = mountSfc(
    'src/views/commerce/components/product-editor-drawer.vue',
    {
      'vue-i18n': { useI18n: () => ({ t, te: key => t(key) !== key }) },
      '@/store/user': {
        useUserStore: () => ({
          tenantId: '000000',
          permission: { 'commerce:settings:view': true, 'commerce:shop:view': true },
        }),
      },
      '@/api/commerce/catalog': {
        getProduct: async id => ({
          product: {
            id,
            lock_version: '1',
            category_id: 'c1',
            code: 'P1',
            name: '商品',
            delivery_type: 'CARD',
          },
          skus: [{ id: 'sku-1', lock_version: '1', code: 'S1', name: '默认', points_price: '100', status: 1 }],
        }),
      },
      '@/api/commerce/settings': {
        getShopPolicy: async () => ({ default_exchange_notice: '默认须知' }),
      },
      '@/api/resource/file': { uploadFile: async () => ({}) },
      '@/api/resource/management': {
        getAttachList: async () => ({ data: { data: { records: [] } } }),
      },
    },
    {
      props: {
        modelValue: true,
        productId: 'p1',
        categories: [{ id: 'c1', name: '分类' }],
        canEdit: true,
        canPublish: true,
        canDelete: true,
        canBind: true,
        canImport: true,
        focusSkuId: 'bad"]sku',
      },
      globals: {
        document: {},
        CSS: {
          escape: val => {
            escapedCalls.push(val);
            return val.replace(/["\\\]]/g, '\\$&');
          },
        },
      },
    }
  );
  drawer.state.skusSectionRef.value = {
    querySelector: selector => {
      capturedSelector = selector;
      throw new SyntaxError('mock querySelector error');
    },
  };
  await drawer.state.loadEditorData();
  assert.deepEqual(escapedCalls, ['bad"]sku']);
  assert.equal(capturedSelector, '[data-sku-id="bad\\"\\]sku"]');
  assert.equal(drawer.state.loadFailed.value, false);
});

test('REQ-2026-049：统一支付场景下 4:3 货架双模式、方案 A 直付/组合付保留与订单封面快照契约', async () => {
  // 1. 货架策略缺省归回 flat，grouped 聚合模式正确生成起价与最多 4 张微缩图
  assert.equal(selfServicePresentation.normalizeShelfDisplayMode(undefined), 'flat');
  assert.equal(selfServicePresentation.normalizeShelfDisplayMode('grouped'), 'grouped');
  const sampleProduct = {
    id: 'p-pay-ux',
    name: '直付多规格卡',
    category_id: 'c1',
    delivery_type: 'CARD',
    description: '支持余额、微信与支付宝直付',
    cover_url: '/blade-commerce/shop/cover?id=700',
    skus: [
      {
        id: 's1',
        code: 'c1',
        name: '标准档',
        points_price: '1000',
        sale_revision: '1',
        available_stock: '12',
        cover_url: '/blade-commerce/shop/cover?id=701',
        effective_cover_url: '/blade-commerce/shop/cover?id=701',
      },
      {
        id: 's2',
        code: 'c2',
        name: '旗舰档',
        points_price: '2500',
        sale_revision: '1',
        available_stock: '6',
        cover_url: '',
        effective_cover_url: '/blade-commerce/shop/cover?id=700',
      },
    ],
  };
  const flatItems = selfServicePresentation.toShopShelfItems([sampleProduct], 'flat');
  const groupedItems = selfServicePresentation.toShopShelfItems([sampleProduct], 'grouped');
  assert.equal(flatItems.length, 2);
  assert.equal(groupedItems.length, 1);
  assert.equal(groupedItems[0].minPriceFen, '1000');
  assert.equal(groupedItems[0].hasPriceRange, true);
  assert.equal(groupedItems[0].skuPreviews.length, 2);
  assert.equal(groupedItems[0].extraSkuCount, 0);

  // 2. 方案 A 弹窗在直付/组合付模式下保持 AppDialog size="lg"、规格联动主图与通栏详情页签
  const modal = mountSfc(
    'src/views/commerce/components/shop-redemption-modal.vue',
    {},
    {
      props: {
        modelValue: true,
        detail: { product: sampleProduct, skus: sampleProduct.skus },
        detailLoading: false,
        detailFailed: false,
        selectedSkuId: 's1',
        selected: sampleProduct.skus[0],
        quantity: 1,
        maxQuantity: 12,
        categoryName: '直付分类',
        defaultNotice: '平台须知',
        balance: { id: 'a1', available: '400', status: 1 },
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
        effectivePrice: '1000',
        totalCost: '1000',
        shortfall: '600',
        projectedBalance: null,
        canSubmit: true,
        directPayOptions: {
          enabled: true,
          methods: ['WECHAT', 'ALIPAY'],
          min_amount_fen: '1',
          max_amount_fen: '100000000',
          points_per_yuan: '100',
          balance_pay_enabled: true,
          combo_pay_enabled: true,
          default_method: 'AUTO',
        },
        settlementChoice: 'WECHAT',
        useBalance: true,
        mixedBreakdown: { balancePoints: '400', cashFen: '600', mode: 'MIXED' },
      },
    }
  );
  assert.equal(modal.state.activeCoverUrl.value, '/blade-commerce/shop/cover?id=701');
  assert.equal(modal.state.activeTab.value, 'detail');

  // 3. 订单详情抽屉兼容历史订单无 cover_url 兜底，并优先消费 item.cover_url 快照
  const drawer = mountSfc(
    'src/views/commerce/components/order-detail-drawer.vue',
    {
      'vue-router': {
        useRouter: () => ({ push() {}, replace() {} }),
        useRoute: () => ({ query: {} }),
      },
      '@/store/user': {
        useUserStore: () => ({
          tenantId: '000000',
          userInfo: { userId: '1' },
          permission: {},
          isAdmin: false,
        }),
      },
      '@/api/commerce/selfService': {
        getOrder: async (_personal, id) =>
          id === 'o-legacy'
            ? {
                order: {
                  id: 'o-legacy',
                  order_no: 'ORD-LEGACY',
                  buyer_id: '1',
                  total_points: '1000',
                  settlement_method: 'DIRECT_PAY',
                  cash_method: 'WECHAT',
                  completed_time: '2026-12-06 10:00:00',
                },
                item: {
                  product_name: '历史订单',
                  sku_name: '默认规格',
                  quantity: 1,
                  points_price: '1000',
                  delivery_type: 'FILE',
                },
                settlement_id: 's-old',
                asset_entry_id: 'e-old',
              }
            : {
                order: {
                  id: 'o-new',
                  order_no: 'ORD-NEW',
                  buyer_id: '1',
                  total_points: '1000',
                  settlement_method: 'MIXED',
                  cash_method: 'ALIPAY',
                  completed_time: '2026-12-07 12:00:00',
                  cover_url: '/blade-commerce/shop/cover?id=700',
                },
                item: {
                  product_name: '直付多规格卡',
                  sku_name: '标准档',
                  quantity: 1,
                  points_price: '1000',
                  delivery_type: 'CARD',
                  cover_url: '/blade-commerce/shop/cover?id=701',
                },
                settlement_id: 's-new',
                asset_entry_id: 'e-new',
              },
        getMyDelivery: async () => ({ records: [] }),
        getMyDownload: async () => ({ url: '' }),
      },
    },
    {
      props: {
        modelValue: true,
        personal: true,
        orderId: 'o-new',
        canDeliver: true,
        canViewSubscriptions: true,
        canReconcile: false,
      },
    }
  );
  await drawer.state.loadDetail('o-new');
  assert.equal(drawer.state.orderCoverUrl.value, '/blade-commerce/shop/cover?id=701');
  await drawer.state.loadDetail('o-legacy');
  assert.equal(drawer.state.orderCoverUrl.value, '');
});
