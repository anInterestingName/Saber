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
const presentation = evaluate(read('src/views/commerce/selfServicePresentation.ts'), {
  dayjs: () => ({ isValid: () => true, format: () => '2026-12-09 12:00:00' }),
  './money': money,
});

test('M3 折抵百分比、倒计时与升降档/拦截原因文本格式化精确', () => {
  assert.equal(presentation.formatBpsPercent(0), '0.00%');
  assert.equal(presentation.formatBpsPercent(4567), '45.67%');
  assert.equal(presentation.formatBpsPercent(10000), '100.00%');
  assert.equal(presentation.formatBpsPercent(15000), '100.00%');
  assert.equal(presentation.formatBpsPercent(undefined), '—');

  assert.equal(presentation.upgradeLimitingFactorText('TIME'), '按剩余时间比例');
  assert.equal(presentation.upgradeLimitingFactorText('traffic'), '按剩余流量比例');
  assert.equal(presentation.upgradeLimitingFactorText('FREE_GRANT'), '免费发放无折抵');
  assert.equal(presentation.upgradeLimitingFactorText('EXHAUSTED'), '剩余额度已耗尽');

  const nowMs = 1_800_000_000_000;
  assert.deepEqual(
    { ...presentation.formatQuoteCountdown(1_800_000_299, nowMs) },
    { expired: false, remainingSeconds: 299, formatted: '04:59' }
  );
  assert.deepEqual(
    { ...presentation.formatQuoteCountdown(1_800_000_000, nowMs) },
    { expired: true, remainingSeconds: 0, formatted: '00:00' }
  );

  assert.equal(presentation.purchaseActionText({ action: 'upgrade' }), '升档换购');
  assert.equal(presentation.purchaseActionText({ action: 'downgrade' }), '下周期降档');
  assert.equal(
    presentation.purchaseReasonText({ reason: 'pending_renewals_must_refund' }),
    '当前存在尚未生效的续期订单，请先在「我的订单」按后进先出顺序退掉未生效续期后，再发起升档换购。'
  );
  assert.equal(
    presentation.purchaseReasonText({ reason: 'downgrade_pending' }),
    '当前已有待生效的降档预约，请先前往「我的订阅」取消后再购买或变更套餐。'
  );
  assert.equal(
    presentation.directPurchaseFallbackReasonText('QUOTE_EXPIRED'),
    '升档报价锁定已过期，实付金额已自动转入余额'
  );
});

test('M3 订单取消动作与阻塞原因兼容大小写后端契约枚举', () => {
  assert.equal(presentation.normalizeVpnCancelAction('cancel_renewal'), 'CANCEL_RENEWAL');
  assert.equal(presentation.normalizeVpnCancelAction('CANCEL_RENEWAL'), 'CANCEL_RENEWAL');
  assert.equal(presentation.normalizeVpnCancelAction('cancel_downgrade'), 'CANCEL_DOWNGRADE');
  assert.equal(presentation.normalizeVpnCancelAction('CANCEL_DOWNGRADE'), 'CANCEL_DOWNGRADE');
  assert.equal(presentation.normalizeVpnCancelAction('unknown'), '');

  assert.equal(
    presentation.vpnCancelBlockedReasonText('MUST_CANCEL_LATEST_FIRST'),
    '请按后进先出顺序先退掉更新的待生效续期订单'
  );
  assert.equal(
    presentation.vpnCancelBlockedReasonText('must_cancel_latest_renewal_first'),
    '请按后进先出顺序先退掉更新的待生效续期订单'
  );
  assert.equal(
    presentation.vpnCancelBlockedReasonText('cancel_downgrade_first'),
    '请先取消待生效降档预约后再退续期'
  );
  assert.equal(
    presentation.vpnCancelBlockedReasonText('UPGRADE_CREDIT_LOCKED'),
    '该订单权益已用于升档折抵锁定，不可取消'
  );
});

test('M3 套餐档位、商城弹窗与订单取消源码结构符合规范与需求约束', () => {
  const plansApi = read('src/api/vpn/plans.ts');
  assert.match(plansApi, /tier\?:\s*number;/);

  const plansVue = read('src/views/vpn/plans.vue');
  assert.match(plansVue, /<el-input-number v-model="fields\.tier" :min="0" :max="1000000" :precision="0"/);
  assert.match(plansVue, /<inline-hint tone="neutral" :text="t\('vpn\.plan\.tierHint'\)"/);

  const subsApi = read('src/api/vpn/subscriptions.ts');
  assert.match(subsApi, /\/mine\/cancel-downgrade/);
  assert.match(subsApi, /'superseded'/);
  assert.match(subsApi, /'cancelled'/);

  const mySubsVue = read('src/views/vpn/my-subscriptions.vue');
  assert.match(mySubsVue, /pending-downgrade-card/);
  assert.doesNotMatch(mySubsVue, /<el-alert/);
  assert.doesNotMatch(mySubsVue, /ElMessageBox\.confirm/);

  const selfServiceApi = read('src/api/commerce/selfService.ts');
  assert.match(selfServiceApi, /\/blade-commerce\/me\/orders\/cancel-vpn/);
  assert.match(selfServiceApi, /interface UpgradeCreditBreakdown/);
  assert.match(selfServiceApi, /previewOnly\?: boolean/);
  assert.match(selfServiceApi, /preview_only: true/);

  const shopVue = read('src/views/commerce/shop.vue');
  assert.match(shopVue, /getVpnPurchasePreview\(sku\.id,\s*\{\s*signal,\s*previewOnly:\s*true\s*\}\)/);
  assert.match(shopVue, /!isZeroPayableUpgrade\.value &&\s*\(settlementChoice\.value === 'WECHAT'/);
  assert.match(shopVue, /balancePayEnabled\.value === true \|\| isZeroPayableUpgrade\.value/);

  const paymentApi = read('src/api/commerce/payment.ts');
  assert.match(paymentApi, /original_points\?: string/);
  assert.match(paymentApi, /vpn_change_action\?: string/);
  assert.match(paymentApi, /quote_expires_at\?: string/);

  const modalVue = read('src/views/commerce/components/shop-redemption-modal.vue');
  assert.match(modalVue, /isPendingRenewalsBlocked/);
  assert.match(modalVue, /isDowngradePendingBlocked/);
  assert.match(modalVue, /isZeroPayableUpgrade/);
  assert.match(modalVue, /upgrade_credit\.time_ratio_bps/);
  assert.match(modalVue, /upgrade_credit\.traffic_ratio_bps/);

  const ordersListVue = read('src/views/commerce/components/orders-list.vue');
  assert.match(ordersListVue, /cancelMyVpnOrder/);
  assert.doesNotMatch(ordersListVue, /ElMessageBox\.confirm/);

  const orderDrawerVue = read('src/views/commerce/components/order-detail-drawer.vue');
  assert.match(orderDrawerVue, /detail\.order\.upgrade_credit/);
  assert.match(orderDrawerVue, /detail\.order\.upgrade_credit_locked/);
  assert.doesNotMatch(orderDrawerVue, /ElMessageBox\.confirm/);
});
