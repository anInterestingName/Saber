import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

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

const evaluate = (source, modules = {}) => {
  const code = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;
  const exports = {};
  const mergedModules = { '@/lang': { t }, ...modules };
  runInNewContext(code, {
    exports,
    require: name => {
      if (Object.hasOwn(mergedModules, name)) return mergedModules[name];
      throw new Error(`缺少测试依赖 ${name}`);
    },
    URL,
  });
  return exports;
};

const money = evaluate(read('src/views/commerce/money.ts'), {
  '@/utils/money': evaluate(read('src/utils/money.ts')),
});
const selfServicePresentation = evaluate(read('src/views/commerce/selfServicePresentation.ts'), {
  dayjs: () => ({ isValid: () => true, format: () => '2026-12-06 10:00:00' }),
  './money': money,
});
const rechargePresentation = evaluate(read('src/views/commerce/rechargePresentation.ts'), {
  './money': money,
});

test('formatBalanceMoney 与 formatSignedBalanceMoney 使用纯 BigInt 精确格式化（0 / 1 分 / 负数 / 超大整数）', () => {
  assert.equal(selfServicePresentation.formatBalanceMoney('0'), '¥0.00');
  assert.equal(selfServicePresentation.formatBalanceMoney(0), '¥0.00');
  assert.equal(selfServicePresentation.formatBalanceMoney('1'), '¥0.01');
  assert.equal(selfServicePresentation.formatBalanceMoney('10'), '¥0.10');
  assert.equal(selfServicePresentation.formatBalanceMoney('100'), '¥1.00');
  assert.equal(selfServicePresentation.formatBalanceMoney('1990'), '¥19.90');
  assert.equal(selfServicePresentation.formatBalanceMoney('1234567'), '¥12345.67');
  assert.equal(selfServicePresentation.formatBalanceMoney('-1'), '-¥0.01');
  assert.equal(selfServicePresentation.formatBalanceMoney('-1990'), '-¥19.90');
  // 严格超过 Number.MAX_SAFE_INTEGER (9007199254740991) 不丢精度
  assert.equal(
    selfServicePresentation.formatBalanceMoney('9223372036854775806'),
    '¥92233720368547758.06'
  );
  assert.equal(
    selfServicePresentation.formatBalanceMoney('-9007199254740993'),
    '-¥90071992547409.93'
  );
  assert.equal(selfServicePresentation.formatBalanceMoney(''), '—');
  assert.equal(selfServicePresentation.formatBalanceMoney(null), '—');
  assert.equal(selfServicePresentation.formatBalanceMoney('12.34'), '12.34');

  assert.equal(selfServicePresentation.formatSignedBalanceMoney('0'), '¥0.00');
  assert.equal(selfServicePresentation.formatSignedBalanceMoney('100'), '+¥1.00');
  assert.equal(selfServicePresentation.formatSignedBalanceMoney('-1'), '-¥0.01');
  assert.equal(
    selfServicePresentation.formatSignedBalanceMoney('9007199254740993'),
    '+¥90071992547409.93'
  );
});

test('computeMixedPayBreakdown 准确计算全额余额 / 部分抵扣补差 / 取消抵扣全额直付 / 零余额四场景', () => {
  const clone = obj => ({ ...obj });
  // 1. 余额充足 -> BALANCE
  assert.deepEqual(clone(selfServicePresentation.computeMixedPayBreakdown('1000', '1000', true)), {
    balancePoints: '1000',
    cashFen: '0',
    mode: 'BALANCE',
  });
  assert.deepEqual(clone(selfServicePresentation.computeMixedPayBreakdown('1000', '2500', true)), {
    balancePoints: '1000',
    cashFen: '0',
    mode: 'BALANCE',
  });

  // 2. 部分余额 + 勾选抵扣 -> MIXED
  assert.deepEqual(clone(selfServicePresentation.computeMixedPayBreakdown('1990', '500', true)), {
    balancePoints: '500',
    cashFen: '1490',
    mode: 'MIXED',
  });

  // 3. 部分余额但取消勾选抵扣 -> 全额 DIRECT_PAY
  assert.deepEqual(clone(selfServicePresentation.computeMixedPayBreakdown('1990', '500', false)), {
    balancePoints: '0',
    cashFen: '1990',
    mode: 'DIRECT_PAY',
  });

  // 4. 零余额或负余额 -> DIRECT_PAY
  assert.deepEqual(clone(selfServicePresentation.computeMixedPayBreakdown('1990', '0', true)), {
    balancePoints: '0',
    cashFen: '1990',
    mode: 'DIRECT_PAY',
  });
  assert.deepEqual(clone(selfServicePresentation.computeMixedPayBreakdown('1990', '-50', true)), {
    balancePoints: '0',
    cashFen: '1990',
    mode: 'DIRECT_PAY',
  });
});

test('orderPaymentMethodMeta 兼容 POINTS / BALANCE / DIRECT_PAY / MIXED 并生成完整实付拆分', () => {
  const legacyPoints = selfServicePresentation.orderPaymentMethodMeta({
    settlement_method: 'POINTS',
    total_points: '1990',
  });
  assert.equal(legacyPoints.method, 'BALANCE');
  assert.equal(legacyPoints.label, '余额支付');
  assert.equal(legacyPoints.balanceFen, '1990');
  assert.equal(legacyPoints.cashFen, '0');
  assert.equal(legacyPoints.breakdownText, '余额实扣 ¥19.90');

  const explicitBalance = selfServicePresentation.orderPaymentMethodMeta({
    settlement_method: 'BALANCE',
    total_points: '500',
    balance_points: '500',
    cash_amount_fen: '0',
  });
  assert.equal(explicitBalance.method, 'BALANCE');
  assert.equal(explicitBalance.label, '余额支付');
  assert.equal(explicitBalance.breakdownText, '余额实扣 ¥5.00');

  const directWechat = selfServicePresentation.orderPaymentMethodMeta({
    settlement_method: 'DIRECT_PAY',
    total_points: '1990',
    balance_points: '0',
    cash_amount_fen: '1990',
    cash_method: 'WECHAT',
  });
  assert.equal(directWechat.method, 'DIRECT_PAY');
  assert.equal(directWechat.label, '微信直付');
  assert.equal(directWechat.cashMethodLabel, '微信支付');
  assert.equal(directWechat.breakdownText, '微信支付实付 ¥19.90');

  const mixedAlipay = selfServicePresentation.orderPaymentMethodMeta({
    settlement_method: 'MIXED',
    total_points: '1990',
    balance_points: '500',
    cash_amount_fen: '1490',
    cash_method: 'ALIPAY',
  });
  assert.equal(mixedAlipay.method, 'MIXED');
  assert.equal(mixedAlipay.label, '余额 + 支付宝');
  assert.equal(mixedAlipay.cashMethodLabel, '支付宝');
  assert.equal(mixedAlipay.balanceFen, '500');
  assert.equal(mixedAlipay.cashFen, '1490');
  assert.equal(mixedAlipay.breakdownText, '余额抵扣 ¥5.00 + 支付宝实付 ¥14.90');
});

test('directPurchaseStateMeta 覆盖 5 态标签、兜底原因、取消与原路退款资格及收款场景识别', () => {
  assert.deepEqual(
    {
      label: selfServicePresentation.directPurchaseStateMeta('UNPAID').label,
      tagType: selfServicePresentation.directPurchaseStateMeta('UNPAID').tagType,
    },
    { label: '待支付', tagType: 'warning' }
  );
  assert.equal(selfServicePresentation.directPurchaseStateMeta('CLOSED').label, '已关闭');
  assert.equal(
    selfServicePresentation.directPurchaseStateMeta('PAID_PENDING_FULFILL').label,
    '已付款，处理中'
  );
  assert.equal(selfServicePresentation.directPurchaseStateMeta('COMPLETED').label, '已成交');
  assert.equal(
    selfServicePresentation.directPurchaseStateMeta('FALLBACK_CREDITED').label,
    '未成交已转余额'
  );
  assert.equal(selfServicePresentation.directPurchaseStateMeta().label, '—');
  assert.equal(selfServicePresentation.directPurchaseStateMeta('UNKNOWN_X').label, 'UNKNOWN_X');
  assert.equal(selfServicePresentation.directPurchaseStateMeta('UNKNOWN_X').tagType, 'info');

  assert.equal(
    selfServicePresentation.directPurchaseFallbackReasonText('OUT_OF_STOCK'),
    '商品库存已被抢光'
  );
  assert.equal(
    selfServicePresentation.directPurchaseFallbackReasonText('INSUFFICIENT_BALANCE'),
    '等待付款期间账户余额发生变动，不足以抵扣'
  );
  assert.equal(
    selfServicePresentation.directPurchaseFallbackReasonText('ANY_OTHER'),
    '商品状态变化未能自动成交'
  );

  assert.equal(
    selfServicePresentation.canCancelDirectPurchase({
      intent_state: 'UNPAID',
    }),
    true
  );
  assert.equal(
    selfServicePresentation.canCancelDirectPurchase({
      intent_state: 'CLOSED',
    }),
    false
  );
  assert.equal(
    selfServicePresentation.canCancelDirectPurchase({
      intent_state: 'PAID_PENDING_FULFILL',
    }),
    false
  );

  assert.equal(
    selfServicePresentation.canRequestDirectPurchaseRefund({
      intent_state: 'FALLBACK_CREDITED',
      user_refundable: true,
    }),
    true
  );
  assert.equal(
    selfServicePresentation.canRequestDirectPurchaseRefund({
      intent_state: 'FALLBACK_CREDITED',
      user_refundable: false,
    }),
    false
  );
  assert.equal(
    selfServicePresentation.canRequestDirectPurchaseRefund({
      intent_state: 'COMPLETED',
      user_refundable: true,
    }),
    false
  );

  // 收款业务类型与跳转协议复用
  assert.equal(rechargePresentation.isDirectPurchaseScene({ order_scene: 'DIRECT_PURCHASE' }), true);
  assert.equal(rechargePresentation.isDirectPurchaseScene({ order_scene: 'RECHARGE' }), false);
  assert.equal(
    t(rechargePresentation.rechargeOrderSceneMeta('DIRECT_PURCHASE').labelKey),
    '商品直付'
  );
  assert.equal(t(rechargePresentation.rechargeOrderSceneMeta('RECHARGE').labelKey), '余额充值');
  assert.equal(
    rechargePresentation.rechargeRedirect({
      intent: { id: '1' },
      instruction: { kind: 'REDIRECT', value: 'https://pay.example.com/cashier?id=1' },
    }),
    'https://pay.example.com/cashier?id=1'
  );
});

test('WO-01 契约与默认方式解析：AdminRechargeQuery 携带 direct_purchase_state 且余额未知不阻断 BALANCE 默认推荐', () => {
  const paymentApiSrc = read('src/api/commerce/payment.ts');
  assert.match(paymentApiSrc, /direct_purchase_state\?:\s*DirectPurchaseState\s*\|\s*''/);

  const policyBalanceDefault = selfServicePresentation.resolveCheckoutPaymentPolicy({
    enabled: true,
    methods: ['WECHAT'],
    min_amount_fen: '1',
    max_amount_fen: '100000',
    points_per_yuan: '100',
    balance_pay_enabled: true,
    combo_pay_enabled: true,
    default_method: 'BALANCE',
    ordered_methods: [
      { method: 'BALANCE', enabled: true, sort: 0 },
      { method: 'WECHAT', enabled: true, sort: 1 },
    ],
  });
  // 余额未知时若后端默认推荐 BALANCE，调用方传 balanceCoversAll=true 应选 BALANCE；若 BALANCE 被关闭则退回 WECHAT
  assert.equal(
    selfServicePresentation.resolveDefaultCheckoutMethod(policyBalanceDefault, true),
    'BALANCE'
  );

  const policyBalanceDisabled = selfServicePresentation.resolveCheckoutPaymentPolicy({
    enabled: true,
    methods: ['WECHAT'],
    min_amount_fen: '1',
    max_amount_fen: '100000',
    points_per_yuan: '100',
    balance_pay_enabled: false,
    combo_pay_enabled: false,
    default_method: 'BALANCE',
    ordered_methods: [
      { method: 'BALANCE', enabled: false, sort: 0 },
      { method: 'WECHAT', enabled: true, sort: 1 },
    ],
  });
  assert.equal(policyBalanceDisabled.balancePayEnabled, false);
  assert.equal(
    selfServicePresentation.resolveDefaultCheckoutMethod(policyBalanceDisabled, true),
    'WECHAT'
  );
});
