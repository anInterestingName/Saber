import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { compileScript, parse } from '@vue/compiler-sfc';
import ts from 'typescript';
import * as vue from 'vue';

const read = filePath => readFileSync(filePath, 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));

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
const enLocale = loadLocaleObject('src/lang/locales/en/index.ts');

const makeTranslator =
  localeObj =>
  (key, params = {}) => {
    const msg = key.split('.').reduce((acc, part) => acc?.[part], localeObj);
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
  const mod = { exports: {} };
  runInNewContext(code, {
    exports: mod.exports,
    module: mod,
    require: name => {
      if (Object.hasOwn(modules, name)) return modules[name];
      throw new Error(`缺少测试依赖 ${name}`);
    },
    ...globals,
  });
  return mod.exports;
};

const money = evaluate(read('src/views/commerce/money.ts'), {
  '@/utils/money': evaluate(read('src/utils/money.ts')),
});
const rechargePresentation = evaluate(read('src/views/commerce/rechargePresentation.ts'), {
  './money': money,
});

const loadPromoPresentation = localeObj =>
  evaluate(read('src/views/commerce/promoPresentation.ts'), {
    '@/lang': { t: makeTranslator(localeObj) },
    './money': money,
    './rechargePresentation': rechargePresentation,
  });

const zhPromo = loadPromoPresentation(zhLocale);
const enPromo = loadPromoPresentation(enLocale);

test('万分比基点与折数/百分比严格整型互转，规避浮点误差与非法边界', () => {
  // 折数 <-> discount_bps [1, 9999]
  const foldCases = [
    ['8', 8000, '8', '8'],
    ['8.5', 8500, '8.5', '85'],
    ['9.5', 9500, '9.5', '95'],
    ['8.85', 8850, '8.85', '8.85'],
    ['9.95', 9950, '9.95', '9.95'],
    ['0.5', 500, '0.5', '0.5'],
    ['0.001', 1, '0.001', '0.001'],
    ['9.999', 9999, '9.999', '9.999'],
    ['  08.500 ', 8500, '8.5', '85'],
  ];
  for (const [input, expectedBps, expectedFoldText, expectedZhDisplay] of foldCases) {
    assert.equal(zhPromo.discountFoldTextToBps(input), expectedBps);
    assert.equal(zhPromo.discountBpsToFoldText(expectedBps), expectedFoldText);
    assert.equal(zhPromo.formatDiscountFoldDisplay(expectedBps), expectedZhDisplay);
  }

  for (const bad of [
    '',
    '   ',
    '0',
    '0.000',
    '10',
    '10.0',
    '-8.5',
    '8.5555',
    '8.5.1',
    '1e1',
    'abc',
  ]) {
    assert.equal(
      zhPromo.discountFoldTextToBps(bad),
      null,
      `应拒绝非法折数输入: ${JSON.stringify(bad)}`
    );
  }
  for (const badBps of [0, -1, 10000, 8500.5, Number.NaN]) {
    assert.equal(zhPromo.discountBpsToFoldText(badBps), '');
    assert.equal(zhPromo.formatDiscountFoldDisplay(badBps), '');
    assert.equal(zhPromo.discountBpsToOffPercentText(badBps), '');
  }

  // 百分比 <-> bonus_bps [1, 100000]，覆盖经典 IEEE 754 浮点陷阱值 0.29 / 1.15 / 19.99
  const pctCases = [
    ['0.01', 1, '0.01'],
    ['0.29', 29, '0.29'],
    ['1.15', 115, '1.15'],
    ['12.5', 1250, '12.5'],
    ['19.99', 1999, '19.99'],
    ['20', 2000, '20'],
    ['100', 10000, '100'],
    ['1000', 100000, '1000'],
  ];
  for (const [input, expectedBps, expectedText] of pctCases) {
    assert.equal(zhPromo.percentTextToBps(input), expectedBps);
    assert.equal(zhPromo.bpsToPercentText(expectedBps), expectedText);
  }
  assert.equal(zhPromo.bpsToPercentText(0), '0');
  for (const bad of ['', '0', '0.00', '-10', '1000.01', '12.345', '1e2', 'abc']) {
    assert.equal(
      zhPromo.percentTextToBps(bad),
      null,
      `应拒绝非法百分比输入: ${JSON.stringify(bad)}`
    );
  }

  // 减免百分比 <-> 实付 discount_bps
  assert.equal(zhPromo.discountOffPercentTextToBps('15'), 8500);
  assert.equal(zhPromo.discountOffPercentTextToBps('0.01'), 9999);
  assert.equal(zhPromo.discountOffPercentTextToBps('99.99'), 1);
  assert.equal(zhPromo.discountOffPercentTextToBps('0'), null);
  assert.equal(zhPromo.discountOffPercentTextToBps('100'), null);
  assert.equal(zhPromo.discountBpsToOffPercentText(8500), '15');
  assert.equal(zhPromo.discountBpsToOffPercentText(8850), '11.5');
  assert.equal(zhPromo.discountBpsToOffPercentText(9999), '0.01');
});

test('元分非负转换复用 BigInt 精确算术，避免浮点精度丢失', () => {
  assert.equal(zhPromo.yuanTextToNonNegativeFen('0'), '0');
  assert.equal(zhPromo.yuanTextToNonNegativeFen('0.0'), '0');
  assert.equal(zhPromo.yuanTextToNonNegativeFen('0.00'), '0');
  assert.equal(zhPromo.yuanTextToNonNegativeFen('0.01'), '1');
  assert.equal(zhPromo.yuanTextToNonNegativeFen('0.29'), '29');
  assert.equal(zhPromo.yuanTextToNonNegativeFen('19.99'), '1999');
  assert.equal(zhPromo.yuanTextToNonNegativeFen('92233720368547758.07'), '9223372036854775807');
  assert.equal(zhPromo.yuanTextToNonNegativeFen(''), null);
  assert.equal(zhPromo.yuanTextToNonNegativeFen('-1'), null);
  assert.equal(zhPromo.yuanTextToNonNegativeFen('1.005'), null);

  assert.equal(zhPromo.formatPromoAmountCompact('10000'), '¥100');
  assert.equal(zhPromo.formatPromoAmountCompact('1050'), '¥10.50');
  assert.equal(zhPromo.formatPromoAmountCompact('1'), '¥0.01');
  assert.equal(zhPromo.formatPromoAmountCompact('0'), '¥0');
  assert.equal(zhPromo.formatPromoAmountCompact('invalid'), '—');
  assert.equal(zhPromo.formatPromoPoints('9007199254740993'), '9,007,199,254,740,993');
});

test('4 种优惠玩法摘要在中英文下准确渲染门槛与封顶组合', () => {
  // 1. CASH_OFF
  assert.equal(
    zhPromo.formatPromoBenefitSummary({
      benefit_type: 'CASH_OFF',
      discount_fen: '2000',
      min_order_amount_fen: '10000',
    }),
    '满 ¥100 减 ¥20'
  );
  assert.equal(
    zhPromo.formatPromoBenefitSummary({
      benefit_type: 'CASH_OFF',
      discount_fen: '990',
      min_order_amount_fen: '0',
    }),
    '立减 ¥9.90'
  );
  assert.equal(
    enPromo.formatPromoBenefitSummary({
      benefit_type: 'CASH_OFF',
      discount_fen: '2000',
      min_order_amount_fen: '10000',
    }),
    '¥20 off orders ¥100+'
  );

  // 2. CASH_DISCOUNT
  assert.equal(
    zhPromo.formatPromoBenefitSummary({
      benefit_type: 'CASH_DISCOUNT',
      discount_bps: 8500,
      max_discount_fen: '3000',
      min_order_amount_fen: '0',
    }),
    '85 折（最高减 ¥30）'
  );
  assert.equal(
    zhPromo.formatPromoBenefitSummary({
      benefit_type: 'CASH_DISCOUNT',
      discount_bps: 8000,
      max_discount_fen: '0',
      min_order_amount_fen: '5000',
    }),
    '满 ¥50 享 8 折'
  );
  assert.equal(
    zhPromo.formatPromoBenefitSummary({
      benefit_type: 'CASH_DISCOUNT',
      discount_bps: 8850,
      max_discount_fen: '3000',
      min_order_amount_fen: '5000',
    }),
    '满 ¥50 享 8.85 折（最高减 ¥30）'
  );
  assert.equal(
    enPromo.formatPromoBenefitSummary({
      benefit_type: 'CASH_DISCOUNT',
      discount_bps: 8500,
      max_discount_fen: '3000',
      min_order_amount_fen: '0',
    }),
    '15% off (up to ¥30)'
  );
  assert.equal(
    enPromo.formatPromoBenefitSummary({
      benefit_type: 'CASH_DISCOUNT',
      discount_bps: 8500,
      max_discount_fen: '3000',
      min_order_amount_fen: '5000',
    }),
    '15% off on orders ¥50+ (up to ¥30)'
  );

  // 3. BONUS_POINTS_FIXED
  assert.equal(
    zhPromo.formatPromoBenefitSummary({
      benefit_type: 'BONUS_POINTS_FIXED',
      bonus_points: '200',
      min_order_amount_fen: '0',
    }),
    '额外加赠 ¥2'
  );
  assert.equal(
    zhPromo.formatPromoBenefitSummary({
      benefit_type: 'BONUS_POINTS_FIXED',
      bonus_points: '1500',
      min_order_amount_fen: '10000',
    }),
    '满 ¥100 额外加赠 ¥15'
  );
  assert.equal(
    enPromo.formatPromoBenefitSummary({
      benefit_type: 'BONUS_POINTS_FIXED',
      bonus_points: '200',
      min_order_amount_fen: '0',
    }),
    '+¥2 bonus'
  );

  // 4. BONUS_POINTS_PCT
  assert.equal(
    zhPromo.formatPromoBenefitSummary({
      benefit_type: 'BONUS_POINTS_PCT',
      bonus_bps: 2000,
      max_bonus_points: '0',
      min_order_amount_fen: '0',
    }),
    '额外加赠 20% 余额'
  );
  assert.equal(
    zhPromo.formatPromoBenefitSummary({
      benefit_type: 'BONUS_POINTS_PCT',
      bonus_bps: 1250,
      max_bonus_points: '5000',
      min_order_amount_fen: '10000',
    }),
    '满 ¥100 额外加赠 12.5% 余额（最高赠 ¥50）'
  );
  assert.equal(
    enPromo.formatPromoBenefitSummary({
      benefit_type: 'BONUS_POINTS_PCT',
      bonus_bps: 2000,
      max_bonus_points: '1000',
      min_order_amount_fen: '0',
    }),
    '+20% bonus balance (up to ¥10)'
  );

  // 规则未填全时优雅降级为玩法名称
  assert.equal(zhPromo.formatPromoBenefitSummary({ benefit_type: 'CASH_OFF' }), '现金满减');
  assert.equal(zhPromo.formatPromoBenefitSummary({ benefit_type: 'CASH_DISCOUNT' }), '现金折扣');
});

test('最低实付默认/定制展示、边界校验与消费门槛文案准确', () => {
  assert.equal(zhPromo.isValidMinPayableFen('1'), true);
  assert.equal(zhPromo.isValidMinPayableFen('100'), true);
  assert.equal(zhPromo.isValidMinPayableFen('100000000'), true);
  assert.equal(zhPromo.isValidMinPayableFen('0'), false);
  assert.equal(zhPromo.isValidMinPayableFen('100000001'), false);
  assert.equal(zhPromo.isValidMinPayableFen('-1'), false);

  const defaultZh = zhPromo.formatMinPayableSummary('100');
  assert.deepEqual(plain(defaultZh), {
    fen: '100',
    amountText: '¥1.00',
    isDefault: true,
    label: '最低实付 ¥1.00（默认）',
    badgeLabel: '默认',
  });
  assert.equal(zhPromo.isDefaultMinPayable('100'), true);
  assert.equal(zhPromo.isDefaultMinPayable('1'), false);

  const customOneCentZh = zhPromo.formatMinPayableSummary('1');
  assert.deepEqual(plain(customOneCentZh), {
    fen: '1',
    amountText: '¥0.01',
    isDefault: false,
    label: '最低实付 ¥0.01（自定义）',
    badgeLabel: '自定义',
  });

  const customFiveYuanEn = enPromo.formatMinPayableSummary('500');
  assert.deepEqual(plain(customFiveYuanEn), {
    fen: '500',
    amountText: '¥5.00',
    isDefault: false,
    label: 'Min payable ¥5.00 (Custom)',
    badgeLabel: 'Custom',
  });

  // 空值或 0 时回落到默认 ¥1.00
  assert.equal(zhPromo.formatMinPayableSummary('').isDefault, true);
  assert.equal(zhPromo.formatMinPayableSummary('0').fen, '100');

  assert.equal(zhPromo.formatCappedMinPayableHint('100'), '已按活动最低实付 ¥1.00 自动封底');
  assert.equal(enPromo.formatCappedMinPayableHint('1'), 'Capped at campaign minimum payable ¥0.01');
  assert.equal(zhPromo.formatMinOrderThreshold('0'), '无门槛');
  assert.equal(zhPromo.formatMinOrderThreshold('10000'), '满 ¥100 可用');
  assert.equal(enPromo.formatMinOrderThreshold('10000'), 'Orders ¥100+');
});

test('优惠码输入规范化、前缀校验与状态标签映射覆盖全状态', () => {
  assert.equal(zhPromo.normalizePromoCodeInput('  vip-2026 \t '), 'VIP2026');
  assert.equal(zhPromo.normalizePromoCodeInput('ab\u3000cd--ef'), 'ABCDEF');
  // 非法符号不被静默吞掉，以便后续格式校验或服务端明确拒绝
  assert.equal(zhPromo.normalizePromoCodeInput('vip@2026'), 'VIP@2026');
  assert.equal(zhPromo.isPromoCodeFormatValid('vip-2026'), true);
  assert.equal(zhPromo.isPromoCodeFormatValid('abc'), false);
  assert.equal(zhPromo.isPromoCodeFormatValid('A'.repeat(33)), false);
  assert.equal(zhPromo.isPromoCodeFormatValid('vip@2026'), false);

  // 管理端自定义展示码严格校验，对齐后端 promocode.NormalizeCustomDisplay
  assert.equal(zhPromo.isCustomPromoDisplayCodeValid('VIP2026'), true);
  assert.equal(zhPromo.isCustomPromoDisplayCodeValid('  vip-2026  '), true);
  assert.equal(zhPromo.isCustomPromoDisplayCodeValid('A-B-C-D'), true);
  assert.equal(
    zhPromo.isCustomPromoDisplayCodeValid('A-B-C-D-E-F-G-H-I-J-K-L-M-N-O-P-Q-R-S-T'),
    true
  ); // 展示 39 字符 <= 40，规范 20 字符
  for (const badDisplay of [
    '',
    '   ',
    'VIP 2026',
    'VIP\t2026',
    '-VIP2026',
    'VIP2026-',
    'VIP--2026',
    'A-B-C', // 规范长度 3 < 4
    'A'.repeat(33), // 规范长度 33 > 32
    'A-B-C-D-E-F-G-H-I-J-K-L-M-N-O-P-Q-R-S-T-U', // 展示长度 41 > 40
    'VIP_2026',
    'VIP@2026',
    '优惠码-2026',
  ]) {
    assert.equal(
      zhPromo.isCustomPromoDisplayCodeValid(badDisplay),
      false,
      `应拒绝非法自定义展示码: ${JSON.stringify(badDisplay)}`
    );
  }

  assert.equal(zhPromo.normalizePromoPrefixInput(' vip- '), 'VIP-');
  assert.equal(zhPromo.isPromoPrefixValid(''), true);
  assert.equal(zhPromo.isPromoPrefixValid('VIP2026-'), true);
  assert.equal(zhPromo.isPromoPrefixValid('A'.repeat(12) + '-'), true);
  assert.equal(zhPromo.isPromoPrefixValid('A'.repeat(13)), false);
  assert.equal(zhPromo.isPromoPrefixValid('VIP--'), false);
  assert.equal(zhPromo.isPromoPrefixValid('VIP_1'), false);

  assert.equal(zhPromo.promoCampaignStateMeta('DRAFT').tagType, 'info');
  assert.equal(zhPromo.promoCampaignStateMeta('ACTIVE').tagType, 'success');
  assert.equal(zhPromo.promoCampaignStateMeta('PAUSED').tagType, 'warning');
  assert.equal(zhPromo.promoCampaignStateMeta('ENDED').tagType, 'info');
  assert.equal(zhPromo.promoBatchStateMeta('ACTIVE').tagType, 'success');
  assert.equal(zhPromo.promoBatchStateMeta('REVOKED').tagType, 'danger');
  assert.equal(zhPromo.promoCodeStateMeta('ACTIVE').tagType, 'success');
  assert.equal(zhPromo.promoCodeStateMeta('REVOKED').tagType, 'danger');

  const lateMeta = zhPromo.promoUsageStateMeta('LATE_COMMITTED');
  assert.equal(lateMeta.tagType, 'danger');
  assert.equal(lateMeta.label, '迟到核销');
  assert.ok(lateMeta.hint && lateMeta.hint.length > 0);
  assert.equal(zhPromo.promoReleaseReasonLabel('EPAY_TIMEOUT'), '易支付 30 分钟超时释放');
  assert.equal(zhPromo.promoReleaseReasonLabel(''), '—');

  assert.equal(zhPromo.hasPromoDiscount({ discount_amount_fen: '0' }), false);
  assert.equal(zhPromo.hasPromoDiscount({ discount_amount_fen: '500' }), true);
  assert.equal(zhPromo.hasPromoBonusPoints({ promo_bonus_points: '0' }), false);
  assert.equal(zhPromo.hasPromoBonusPoints({ promo_bonus_points: '100' }), true);
  assert.equal(
    zhPromo.hasPromoApplied({ promo_code: '', discount_amount_fen: '0', promo_bonus_points: '0' }),
    false
  );
  assert.equal(
    zhPromo.hasPromoApplied({
      promo_code: 'VIP2026',
      discount_amount_fen: '0',
      promo_bonus_points: '0',
    }),
    true
  );
});

test('CSV Content-Disposition 文件名解析覆盖 RFC 5987、引号转义、路径穿越与异常回退', () => {
  assert.equal(zhPromo.parsePromoExportFilename(undefined), 'promo-codes.csv');
  assert.equal(zhPromo.parsePromoExportFilename('', 'custom.csv'), 'custom.csv');
  assert.equal(
    zhPromo.parsePromoExportFilename('attachment; filename="promo-batch-1001.csv"'),
    'promo-batch-1001.csv'
  );
  assert.equal(
    zhPromo.parsePromoExportFilename('attachment; filename=promo-batch-1001.csv'),
    'promo-batch-1001.csv'
  );
  // RFC 5987 UTF-8 优先于普通 filename
  assert.equal(
    zhPromo.parsePromoExportFilename(
      'attachment; filename="fallback.csv"; filename*=UTF-8\'\'%E5%8F%8C11%E4%BC%98%E6%83%A0%E7%A0%81.csv'
    ),
    '双11优惠码.csv'
  );
  assert.equal(
    zhPromo.parsePromoExportFilename("attachment; filename*=utf-8'zh-CN'promo%20batch%201.csv"),
    'promo batch 1.csv'
  );
  // 非法百分号编码时回退至普通 filename，而不是抛异常
  assert.equal(
    zhPromo.parsePromoExportFilename(
      'attachment; filename*=UTF-8\'\'%E0%A4%A.csv; filename="safe-fallback.csv"'
    ),
    'safe-fallback.csv'
  );
  assert.equal(
    zhPromo.parsePromoExportFilename("attachment; filename*=UTF-8''%E0%A4%A.csv", 'default.csv'),
    'default.csv'
  );
  // 引号内含分号与转义引号
  assert.equal(
    zhPromo.parsePromoExportFilename('attachment; filename="batch;vip\\"2026.csv"'),
    'batch;vip"2026.csv'
  );
  // 忽略前缀相似参数名
  assert.equal(
    zhPromo.parsePromoExportFilename('attachment; otherfilename="evil.csv"; filename="real.csv"'),
    'real.csv'
  );
  // 路径穿越与控制字符清洗
  assert.equal(
    zhPromo.parsePromoExportFilename('attachment; filename="../../etc/codes.csv"'),
    'codes.csv'
  );
  assert.equal(
    zhPromo.parsePromoExportFilename('attachment; filename="C:\\\\temp\\\\codes.csv"'),
    'codes.csv'
  );
  assert.equal(zhPromo.parsePromoExportFilename('attachment; filename="a\r\nb.csv"'), 'ab.csv');
  assert.equal(
    zhPromo.parsePromoExportFilename('attachment; filename=".."', 'fallback.csv'),
    'fallback.csv'
  );
  assert.equal(
    zhPromo.parsePromoExportFilename('attachment; filename=""', 'fallback.csv'),
    'fallback.csv'
  );
});

test('promo.ts 与 payment.ts 严格对齐后端 snake_case 契约与 Blob 鉴权边界', async () => {
  const calls = [];
  const fakeBlob = new Blob(['code\nVIP2026\n'], { type: 'text/csv' });
  const fakeRequest = Object.assign(
    async config => {
      calls.push({
        method: (config.method || 'GET').toUpperCase(),
        url: config.url,
        data: config.data,
        config,
      });
      return { data: { data: [] } };
    },
    {
      get: async (url, config) => {
        calls.push({ method: 'GET', url, config });
        if (config?.responseType === 'blob') {
          return {
            data: fakeBlob,
            headers: { 'content-disposition': 'attachment; filename="batch-1.csv"' },
          };
        }
        return { data: { data: { ok: true } } };
      },
      post: async (url, data, config) => {
        calls.push({ method: 'POST', url, data, config });
        return { data: { data: { ok: true } } };
      },
    }
  );

  const runtimeSettingsModule = evaluate(read('src/api/runtimeSettings.ts'), {
    '@/axios': { __esModule: true, default: fakeRequest },
  });
  const promoApi = evaluate(read('src/api/commerce/promo.ts'), {
    '@/axios': { __esModule: true, default: fakeRequest },
    '@/api/runtimeSettings': runtimeSettingsModule,
  });
  const paymentApi = evaluate(read('src/api/commerce/payment.ts'), {
    '@/axios': { __esModule: true, default: fakeRequest },
  });

  await promoApi.listPromoCampaigns(1, 20, {
    keyword: ' 双11 ',
    campaign_state: 'ACTIVE',
    benefit_type: '',
  });
  await promoApi.getPromoCampaign('1001');
  await promoApi.savePromoCampaign({
    name: '双11活动',
    benefit_type: 'CASH_OFF',
    apply_pricing_mode: 'ALL',
    discount_fen: '2000',
    min_order_amount_fen: '10000',
    min_payable_fen: '100',
    allow_stack_tier_bonus: true,
    allow_epay: true,
    valid_from: '2026-11-01T00:00:00Z',
    valid_to: '2026-11-12T00:00:00Z',
  });
  await promoApi.setPromoCampaignState({ id: '1001', target_state: 'ACTIVE', lock_version: '1' });
  await promoApi.createPromoCodes({
    campaign_id: '1001',
    source_name: '社群活动',
    create_mode: 'CUSTOM',
    custom_code: 'VIP2026',
    max_uses: 100,
    request_id: 'req-1234567890abcdef',
  });
  await promoApi.listPromoBatches(1, 10, { campaign_id: '1001', batch_state: '' });
  await promoApi.revokePromoBatch('2001');
  const exportRes = await promoApi.exportPromoBatchCodes('2001');
  await promoApi.listPromoCodes(1, 20, {
    campaign_id: '1001',
    batch_id: '2001',
    keyword: ' VIP ',
    code_state: 'ACTIVE',
  });
  await promoApi.revokePromoCode('3001');
  await promoApi.listPromoUsages(1, 20, { campaign_id: '1001', state: 'LATE_COMMITTED' });
  await promoApi.previewRechargePromo({
    pricing_mode: 'PACKAGE',
    package_id: '501',
    amount_fen: '9999', // PACKAGE 模式下不得透传互斥字段 amount_fen
    promo_code: 'VIP2026',
    method: 'ALIPAY',
  });
  await promoApi.previewRechargePromo({
    pricing_mode: 'CUSTOM',
    package_id: '501', // CUSTOM 模式下不得透传互斥字段 package_id
    amount_fen: '10000',
    promo_code: 'VIP2026',
  });
  await paymentApi.cancelMyRecharge('9001');
  const ac = new AbortController();
  await promoApi.promoSettings.list('authoritative', ac.signal);
  await promoApi.promoSettings.update(
    {
      key: promoApi.PROMO_RECHARGE_ENABLED_KEY,
      enabled: true,
      expectedVersion: 2,
    },
    ac.signal
  );

  assert.equal(calls.length, 16);
  assert.deepEqual(plain(calls[0].config.params), {
    current: 1,
    size: 20,
    keyword: '双11',
    campaign_state: 'ACTIVE',
  });
  assert.equal(calls[1].url, '/blade-commerce/promo/campaign/detail');
  assert.deepEqual(plain(calls[1].config.params), { id: '1001' });
  assert.equal(calls[2].url, '/blade-commerce/promo/campaign/submit');
  assert.equal(calls[3].url, '/blade-commerce/promo/campaign/state');
  assert.equal(calls[4].url, '/blade-commerce/promo/code/create');
  assert.equal(calls[5].url, '/blade-commerce/promo/batch/list');
  assert.deepEqual(plain(calls[5].config.params), { current: 1, size: 10, campaign_id: '1001' });
  assert.equal(calls[6].url, '/blade-commerce/promo/batch/revoke');
  assert.deepEqual(plain(calls[6].data), { batch_id: '2001' });

  // CSV 导出使用 responseType: 'blob'，不向 URL 拼 Token
  assert.equal(calls[7].url, '/blade-commerce/promo/batch/export');
  assert.equal(calls[7].config.responseType, 'blob');
  assert.deepEqual(plain(calls[7].config.params), { batch_id: '2001' });
  assert.equal(calls[7].url.includes('token'), false);
  assert.equal(exportRes.data, fakeBlob);

  assert.equal(calls[8].url, '/blade-commerce/promo/code/list');
  assert.deepEqual(plain(calls[8].config.params), {
    current: 1,
    size: 20,
    campaign_id: '1001',
    batch_id: '2001',
    keyword: 'VIP',
    code_state: 'ACTIVE',
  });
  assert.equal(calls[9].url, '/blade-commerce/promo/code/revoke');
  assert.deepEqual(plain(calls[9].data), { code_id: '3001' });
  assert.equal(calls[10].url, '/blade-commerce/promo/usage/list');
  assert.deepEqual(plain(calls[10].config.params), {
    current: 1,
    size: 20,
    campaign_id: '1001',
    state: 'LATE_COMMITTED',
  });

  // 买家试算严格传参且静默错误交由内联展示
  assert.equal(calls[11].url, '/blade-commerce/promo/preview');
  assert.deepEqual(plain(calls[11].data), {
    pricing_mode: 'PACKAGE',
    package_id: '501',
    promo_code: 'VIP2026',
    method: 'ALIPAY',
  });
  assert.equal(calls[11].config.meta.silentError, true);
  assert.equal(Object.hasOwn(calls[11].data, 'client_ip'), false);

  assert.deepEqual(plain(calls[12].data), {
    pricing_mode: 'CUSTOM',
    amount_fen: '10000',
    promo_code: 'VIP2026',
  });

  // 买家主动取消未支付充值单
  assert.equal(calls[13].url, '/blade-commerce/me/recharge/cancel');
  assert.deepEqual(plain(calls[13].data), { recharge_id: '9001' });
  assert.equal(calls[13].config.meta.silentError, true);

  // 充值优惠码专属受管开关路径（对齐 commerce:promo:view / edit 权限）
  assert.equal(calls[14].method, 'GET');
  assert.equal(calls[14].url, '/blade-commerce/promo/settings/list');
  assert.deepEqual(plain(calls[14].config.params), { mode: 'authoritative' });
  assert.equal(calls[14].config.meta.silentError, true);

  assert.equal(calls[15].method, 'POST');
  assert.equal(calls[15].url, '/blade-commerce/promo/settings/item');
  assert.deepEqual(plain(calls[15].data), {
    key: 'commerce.promo.recharge_enabled',
    enabled: true,
    expectedVersion: 2,
  });
  assert.equal(calls[15].config.meta.silentError, true);
});

test('REQ-2026-054 FE-04/FE-05 回归：promo-codes.vue 页头精简联排开关与方案 A 收口、catalog.vue 状态条迁至 StatusTag', async () => {
  // 1. promo-codes.vue 模板与样式静态核验
  const promoSrc = read('src/views/commerce/promo-codes.vue');
  const promoDesc = parse(promoSrc, { filename: 'src/views/commerce/promo-codes.vue' }).descriptor;
  const promoTpl = promoDesc.template?.content ?? '';
  const promoCss = promoDesc.styles.map(item => item.content).join('\n');

  const statusSlotMatch = promoTpl.match(/<template[^>]*#status>([\s\S]*?)<\/template>/);
  const actionsSlotMatch = promoTpl.match(/<template[^>]*#actions>([\s\S]*?)<\/template>/);
  assert.ok(statusSlotMatch, 'promo-codes.vue 应存在 #status 插槽');
  assert.ok(actionsSlotMatch, 'promo-codes.vue 应存在 #actions 插槽');

  const statusSlot = statusSlotMatch[1];
  const actionsSlot = actionsSlotMatch[1];

  // #actions 精简移除页头反向总开关按钮，仅留刷新与新建活动
  assert.equal(promoTpl.includes('switchDisableAction'), false);
  assert.equal(promoTpl.includes('switchEnableAction'), false);
  assert.equal(actionsSlot.includes('handleToggleMasterSwitch'), false);
  assert.equal(actionsSlot.includes("t('common.refresh')"), true);
  assert.equal(actionsSlot.includes("t('commerce.promo.campaign.createAction')"), true);

  // #status 只读标签正名为 neutral，包含紧凑点状摘要与受控内联 <el-switch>
  assert.equal(statusSlot.includes('<status-tag tone="neutral" :label="t(\'common.readOnly\')" />'), true);
  assert.equal(statusSlot.includes('class="promo-switch-summary"'), true);
  assert.equal(statusSlot.includes('class="promo-switch-summary__dot"'), true);
  assert.match(
    statusSlot,
    /<el-switch[\s\S]*?:model-value="Boolean\(switchSetting\.enabled\)"[\s\S]*?:disabled="!canEdit \|\| switchLoading \|\| switchSubmitting"[\s\S]*?@change="val => handleToggleMasterSwitch\(Boolean\(val\)\)"/
  );
  assert.match(
    promoCss,
    /\.promo-switch-summary\s*\{[^}]*border:\s*1px solid var\(--saber-border\)[^}]*background:\s*var\(--saber-surface\)/
  );
  assert.match(
    promoCss,
    /\.promo-switch-summary__dot--ok\s*\{[^}]*background:\s*var\(--saber-status-success-dot\)/
  );

  // 全模板 0 裸 <el-tag>，分类标签走 variant="category"，异常告警走 tone="danger"，活动状态经 resolveCampaignTone 正名
  assert.equal(promoTpl.includes('<el-tag'), false);
  assert.match(
    promoTpl,
    /<status-tag\s+variant="category"\s+:label="promoPricingModeLabel\(row\.apply_pricing_mode\)"\s*\/>/
  );
  assert.match(
    promoTpl,
    /<status-tag\s+v-if="!row\.allow_stack_tier_bonus"\s+variant="category"\s+:label="t\('commerce\.promo\.campaign\.tierBonusNoStackTag'\)"\s*\/>/
  );
  assert.match(
    promoTpl,
    /<status-tag\s+v-if="!row\.allow_epay"\s+variant="category"\s+:label="t\('commerce\.promo\.campaign\.epayDisabledTag'\)"\s*\/>/
  );
  assert.match(promoTpl, /<status-tag\s+tone="danger"\s+:label="[\s\S]*?lateCommittedBadge/);
  assert.match(promoTpl, /:tone="resolveCampaignTone\(row\.campaign_state\)"/);

  // 2. promo-codes.vue 运行态校验：DRAFT/ENDED 正名 neutral、内联总开关复用 confirmAction 与只读保护
  const mountPromoCodes = ({ canEdit, confirmImpl, updateImpl }) => {
    const { content } = compileScript(promoDesc, { id: 'src/views/commerce/promo-codes.vue' });
    const elementPlusStub = {
      ElMessage: { info() {}, warning() {}, success() {}, error() {} },
      ElMessageBox: { confirm: confirmImpl },
    };
    const zhT = makeTranslator(zhLocale);
    const feedbackStub = evaluate(read('src/utils/feedback.ts'), {
      vue,
      'element-plus': elementPlusStub,
      '@/lang': { t: zhT },
    });
    const usePagedListModule = evaluate(read('src/composables/usePagedList.ts'), { vue });
    const { default: component } = evaluate(
      content,
      {
        vue: { ...vue, onScopeDispose() {} },
        'vue-i18n': { useI18n: () => ({ t: zhT }) },
        '@element-plus/icons-vue': new Proxy({}, { get: () => ({}) }),
        '@/axios': { BladeBusinessError: class BladeBusinessError extends Error {} },
        '@/api/commerce/promo': {
          PROMO_RECHARGE_ENABLED_KEY: 'commerce.promo.recharge_enabled',
          listPromoCampaigns: async () => ({ records: [], total: 0, current: 1, size: 10 }),
          promoSettings: {
            list: async () => ({
              data: {
                data: [{ key: 'commerce.promo.recharge_enabled', enabled: true, version: 3 }],
              },
            }),
            update: updateImpl,
          },
          setPromoCampaignState: async () => ({}),
        },
        '@/components/inline-hint/main.vue': { default: {} },
        '@/components/list-panel/main.vue': { default: {} },
        '@/components/list-pagination/main.vue': { default: {} },
        '@/components/page-container/main.vue': { default: {} },
        '@/components/row-actions/main.vue': { default: {} },
        '@/components/search-panel/main.vue': { default: {} },
        '@/components/status-tag/main.vue': { default: {} },
        '@/composables/usePagedList': usePagedListModule,
        '@/store/user': {
          useUserStore: () => ({
            tenantId: '000000',
            userInfo: { userId: '1' },
            sessionGeneration: 's1',
          }),
        },
        '@/utils/feedback': feedbackStub,
        '@/utils/session': {
          getAuthSession: () => ({ generation: 's1' }),
          isSessionCurrent: () => true,
        },
        './adminSupport': {
          useCommerceAction: action => vue.ref(action === 'promo:view' ? true : canEdit),
          versionConflict: () => false,
        },
        './components/promo-campaign-dialog.vue': { default: {} },
        './components/promo-campaign-drawer.vue': { default: {} },
        './promoPresentation': zhPromo,
        './selfServicePresentation': { formatDateTime: value => value || '—' },
      },
      { AbortController }
    );
    return component.setup({}, { emit() {}, expose() {} });
  };

  let confirmCalls = 0;
  let acceptConfirm = true;
  const updateCalls = [];
  const promoState = mountPromoCodes({
    canEdit: true,
    confirmImpl: async () => {
      confirmCalls += 1;
      if (!acceptConfirm) throw new Error('cancel');
      return 'confirm';
    },
    updateImpl: async payload => {
      updateCalls.push(plain(payload));
      return { data: { data: { key: payload.key, enabled: payload.enabled, version: 4 } } };
    },
  });
  await new Promise(resolve => setTimeout(resolve, 0));

  assert.equal(promoState.resolveCampaignTone('DRAFT'), 'neutral');
  assert.equal(promoState.resolveCampaignTone('ENDED'), 'neutral');
  assert.equal(promoState.resolveCampaignTone('ACTIVE'), 'success');
  assert.equal(promoState.resolveCampaignTone('PAUSED'), 'warning');

  assert.equal(promoState.switchSetting.value?.enabled, true);
  await promoState.handleToggleMasterSwitch(false);
  assert.equal(confirmCalls, 1);
  assert.deepEqual(updateCalls, [
    { key: 'commerce.promo.recharge_enabled', enabled: false, expectedVersion: 3 },
  ]);
  assert.equal(promoState.switchSetting.value?.enabled, false);

  // 取消确认不发请求且保持当前开关状态
  acceptConfirm = false;
  await promoState.handleToggleMasterSwitch(true);
  assert.equal(confirmCalls, 2);
  assert.equal(updateCalls.length, 1);
  assert.equal(promoState.switchSetting.value?.enabled, false);

  // 只读权限下触发总开关直接拦截，不弹确认框也不发请求
  let roConfirmCalls = 0;
  let roUpdateCalls = 0;
  const promoReadOnlyState = mountPromoCodes({
    canEdit: false,
    confirmImpl: async () => {
      roConfirmCalls += 1;
      return 'confirm';
    },
    updateImpl: async () => {
      roUpdateCalls += 1;
      return { data: { data: null } };
    },
  });
  await new Promise(resolve => setTimeout(resolve, 0));
  await promoReadOnlyState.handleToggleMasterSwitch(false);
  assert.equal(roConfirmCalls, 0);
  assert.equal(roUpdateCalls, 0);

  // 3. catalog.vue #status 指标条迁至 <status-tag> 方案 A
  const catalogSrc = read('src/views/commerce/catalog.vue');
  const catalogTpl =
    parse(catalogSrc, { filename: 'src/views/commerce/catalog.vue' }).descriptor.template?.content ??
    '';
  const catalogStatusMatch = catalogTpl.match(/<template[\s\S]*?#status\s*>([\s\S]*?)<\/template>/);
  assert.ok(catalogStatusMatch, 'catalog.vue 应存在 #status 插槽');
  const catalogStatus = catalogStatusMatch[1];

  assert.equal(catalogStatus.includes('<el-tag'), false);
  assert.match(
    catalogStatus,
    /<status-tag[\s\S]*?tone="success"[\s\S]*?commerce\.catalog\.kpiPublished/
  );
  assert.match(
    catalogStatus,
    /<status-tag[\s\S]*?variant="category"[\s\S]*?commerce\.catalog\.kpiTotalSkus/
  );
  assert.match(
    catalogStatus,
    /<status-tag[\s\S]*?tone="danger"[\s\S]*?commerce\.catalog\.kpiAlert/
  );
  assert.match(
    catalogStatus,
    /<status-tag[\s\S]*?tone="neutral"[\s\S]*?commerce\.catalog\.kpiAllZeroAlert/
  );
});
