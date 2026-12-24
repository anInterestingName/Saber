import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import dayjs from 'dayjs';
import * as vue from 'vue';
import { parse } from '@vue/compiler-sfc';

const loadPresentation = () => {
  const file = 'src/views/vpn/subscriptionPresentation.ts';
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
      assert.equal(name, '@/lang');
      return { t: key => key, te: () => false };
    },
    URL,
    TextEncoder,
    btoa,
  });
  return mod.exports;
};

test('maskSubscriptionLink masks Marzban path tokens and preserves non-percent-encoded bullets', () => {
  const { maskSubscriptionLink } = loadPresentation();
  const marzban = 'https://panel.example.com/sub/a8K9mP2xQ7vL4nR1zW6cT3yH5bJ8dF0e';
  const masked = maskSubscriptionLink(marzban);
  assert.equal(masked, 'https://panel.example.com/sub/a8K9mP••••••dF0e');
  assert.equal(masked.includes('%E2%80%A2'), false);
  assert.notEqual(masked, marzban);

  const shortPath = 'https://panel.example.com/sub/short123';
  assert.equal(maskSubscriptionLink(shortPath), 'https://panel.example.com/sub/••••••');

  const singleSegment = 'https://panel.example.com/mysecrettoken123456';
  assert.equal(maskSubscriptionLink(singleSegment), 'https://panel.example.com/mysecr••••••3456');
});

test('maskSubscriptionLink masks sensitive query parameters and keeps extra parameters intact', () => {
  const { maskSubscriptionLink } = loadPresentation();
  const queryUrl =
    'https://panel.example.com/api/v1/client/subscribe?flag=clash&token=9f3a8b2c1d4e5f6a7b8c9d0e1f2a3b4c';
  assert.equal(
    maskSubscriptionLink(queryUrl),
    'https://panel.example.com/api/v1/client/subscribe?flag=clash&token=9f3a8b••••••3b4c'
  );
  assert.equal(
    maskSubscriptionLink('https://panel.example.com/sub?key=abcdef1234567890'),
    'https://panel.example.com/sub?key=abcdef••••••7890'
  );
  assert.equal(
    maskSubscriptionLink('https://panel.example.com/sub?secret=short'),
    'https://panel.example.com/sub?secret=••••••'
  );
  assert.equal(
    maskSubscriptionLink('https://panel.example.com/sub?auth=1234567890abcdef'),
    'https://panel.example.com/sub?auth=123456••••••cdef'
  );
});

test('maskSubscriptionLink falls back safely for bare origins, invalid URLs, and empty strings', () => {
  const { maskSubscriptionLink } = loadPresentation();
  assert.equal(maskSubscriptionLink(''), '');

  const bareOrigin = 'https://panel.example.com/';
  const maskedOrigin = maskSubscriptionLink(bareOrigin);
  assert.notEqual(maskedOrigin, bareOrigin);
  assert.equal(maskedOrigin.includes('••••••'), true);

  const nonUrl = 'invalid-raw-subscription-string-12345';
  const maskedRaw = maskSubscriptionLink(nonUrl);
  assert.notEqual(maskedRaw, nonUrl);
  assert.equal(maskedRaw, 'invalid-raw-su••••••-12345');

  assert.equal(maskSubscriptionLink('short-secret'), '••••••');
});

test('buildClientImportUrls generates protocol URIs for all clients with optional UTF-8 plan name', () => {
  const { buildClientImportUrls, encodeBase64Utf8 } = loadPresentation();
  assert.deepEqual(
    { ...buildClientImportUrls('') },
    {
      flclash: '',
      clash: '',
      singbox: '',
      shadowrocket: '',
    }
  );

  const raw = 'https://panel.example.com/sub/a8K9mP2xQ7vL4nR1z';
  const withoutName = buildClientImportUrls(raw);
  assert.equal(withoutName.flclash, `flclash://install-config?url=${encodeURIComponent(raw)}`);
  assert.equal(withoutName.clash, `clash://install-config?url=${encodeURIComponent(raw)}`);
  assert.equal(
    withoutName.singbox,
    `sing-box://import-remote-profile?url=${encodeURIComponent(raw)}`
  );
  assert.equal(withoutName.shadowrocket, `shadowrocket://add/sub://${encodeBase64Utf8(raw)}`);

  const withName = buildClientImportUrls(raw, '标准套餐 V1');
  const encodedPlan = encodeURIComponent('标准套餐 V1');
  assert.equal(withName.flclash, `flclash://install-config?url=${encodeURIComponent(raw)}`);
  assert.equal(
    withName.clash,
    `clash://install-config?url=${encodeURIComponent(raw)}&name=${encodedPlan}`
  );
  assert.equal(
    withName.singbox,
    `sing-box://import-remote-profile?url=${encodeURIComponent(raw)}#${encodedPlan}`
  );
  assert.equal(
    withName.shadowrocket,
    `shadowrocket://add/sub://${encodeBase64Utf8(raw)}?remark=${encodedPlan}`
  );
});

const evaluateTs = (file, imports = {}, globals = {}) => {
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
    },
    fileName: file,
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, {
    exports,
    require: name => {
      assert.ok(name in imports, `Unexpected dependency ${name}`);
      return imports[name];
    },
    Error,
    BigInt,
    Date,
    JSON,
    Map,
    Set,
    Math,
    Number,
    String,
    Boolean,
    Promise,
    AbortController,
    ...globals,
  });
  return exports;
};

const setupMySubscriptions = (
  listMySubscriptionsImpl,
  {
    cancelMyVpnOrderImpl = async () => ({
      order_id: '1',
      cancel_status: 'CANCELLED',
      settlement_status: 'REFUNDED',
      refund_points: '100',
    }),
    cancelMyPendingDowngradeImpl = async () => ({ data: { data: {} } }),
    confirmActionImpl = async () => true,
  } = {}
) => {
  const depsCancelMyVpnOrder = cancelMyVpnOrderImpl;
  const depsCancelMyPendingDowngrade = cancelMyPendingDowngradeImpl;
  const descriptor = parse(fs.readFileSync('src/views/vpn/my-subscriptions.vue', 'utf8')).descriptor;
  const output = ts.transpileModule(descriptor.scriptSetup.content, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
    },
  }).outputText;

  const usePagedListMod = evaluateTs('src/composables/usePagedList.ts', { vue });
  const presentation = loadPresentation();
  const accountPresentation = evaluateTs('src/views/vpn/accountPresentation.ts', {
    dayjs,
    '@/lang': { t: key => key, te: () => false },
    '@/utils/clipboard': { copyWithToast: async () => true },
    '@/utils/formatBytes': { formatBytes: v => String(v) },
  });
  const feedbackCalls = { info: [], success: [], error: [] };

  const deps = {
    '@element-plus/icons-vue': {
      Aim: {},
      ArrowLeft: {},
      Box: {},
      CopyDocument: {},
      Grid: {},
      Hide: {},
      Lightning: {},
      Link: {},
      Refresh: {},
      RefreshRight: {},
      View: {},
    },
    'element-plus': { ElMessage: { success() {}, warning() {}, error() {} } },
    vue: { ...vue, onDeactivated() {} },
    'vue-i18n': { useI18n: () => ({ t: key => key }) },
    'vue-router': { useRouter: () => ({ push: async () => {} }) },
    '@/axios': { BladeBusinessError: class extends Error {} },
    '@/api/commerce/selfService': {
      cancelMyVpnOrder: depsCancelMyVpnOrder,
    },
    '@/api/vpn/subscriptions': {
      listMySubscriptions: listMySubscriptionsImpl,
      getMySubscriptionLink: async () => ({ data: { data: { url: '' } } }),
      cancelMyPendingDowngrade: depsCancelMyPendingDowngrade,
      revokeMySubscriptionLink: async () => ({ data: { data: { url: '' } } }),
    },
    '@/components/app-dialog/main.vue': { default: {} },
    '@/components/detail-section/main.vue': { default: {} },
    '@/components/field-value/main.vue': { default: {} },
    '@/components/inline-hint/main.vue': { default: {} },
    '@/components/list-pagination/main.vue': { default: {} },
    '@/components/list-panel/main.vue': { default: {} },
    '@/components/page-container/main.vue': { default: {} },
    '@/components/qr-code/main.vue': { default: {} },
    '@/components/status-tag/main.vue': { default: {} },
    '@/composables/usePagedList': usePagedListMod,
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
    '@/store/user': {
      useUserStore: () => ({
        permission: { 'vpn:subscription:self': true, 'vpn:subscription:link': true },
        userInfo: { userId: 'u1', tenantId: '100001', roleId: 'r1' },
      }),
    },
    '@/utils/clipboard': { copyText: async () => true },
    '@/utils/feedback': {
      confirmAction: confirmActionImpl,
      showErrorMessage: msg => feedbackCalls.error.push(msg),
      showInfoMessage: msg => feedbackCalls.info.push(msg),
      showSuccessMessage: msg => feedbackCalls.success.push(msg),
    },
    '@/views/commerce/adminSupport': { useCommerceAction: () => vue.ref(false) },
    './accountPresentation': accountPresentation,
    './components/vpn-traffic-meter.vue': { default: {} },
    './subscriptionPresentation': presentation,
  };

  const scope = vue.effectScope();
  const state = scope.run(() =>
    vm.runInNewContext(
      `${output}\n({ featured, summary, rows, page, history, historyTotal, subscriptions, isCurrent, handleCancelPendingDowngrade })`,
      {
        exports: {},
        require: name => {
          assert.ok(name in deps, `Unexpected dependency ${name}`);
          return deps[name];
        },
        Error,
        BigInt,
        Date,
        Math,
        Number,
        String,
        Boolean,
        Promise,
        AbortController,
      }
    )
  );
  return { state, feedbackCalls, stop: () => scope.stop() };
};

test('WO-08 H25: 订阅历史总数 total = k * pageSize + 1 (k=1, 2) 时末页可达且 historyTotal 不随页码回退', async () => {
  const flush = () => new Promise(resolve => setImmediate(resolve));
  const makeRecord = (index, state = 'expired') => ({
    id: `sub-${index}`,
    versionId: `ver-${index}`,
    quotaBytes: '1073741824',
    state,
  });

  for (const k of [1, 2]) {
    const pageSize = 10;
    const total = k * pageSize + 1;
    const allRecords = Array.from({ length: total }, (_, idx) =>
      makeRecord(idx + 1, idx === 0 ? 'active' : 'expired')
    );

    const { state, stop } = setupMySubscriptions(async (current, size) => {
      const start = (current - 1) * size;
      return {
        data: {
          data: {
            records: allRecords.slice(start, start + size),
            total,
            summary: { currentPeriod: allRecords[0] },
          },
        },
      };
    });

    await flush();
    assert.equal(state.featured.value?.id, 'sub-1');
    assert.equal(state.page.value.currentPage, 1);
    assert.equal(state.history.value.length, 9);
    assert.equal(state.historyTotal.value, total);

    const lastPage = k + 1;
    await state.subscriptions.changePage(lastPage);
    assert.equal(state.page.value.currentPage, lastPage);
    assert.equal(state.history.value.length, 1);
    assert.equal(state.history.value[0].id, `sub-${total}`);
    // 末页不含 featured 时，historyTotal 仍维持 total，不跌落为 k * pageSize 导致 el-pagination 回弹上一页
    assert.equal(state.historyTotal.value, total);
    assert.equal(Math.ceil(state.historyTotal.value / state.page.value.pageSize), lastPage);
    stop();
  }

  // 仅 1 条有效订阅（全部为 featured）时不展示历史分页面板
  const singleOnly = makeRecord(1, 'active');
  const { state: singleState, stop: stopSingle } = setupMySubscriptions(async () => ({
    data: {
      data: {
        records: [singleOnly],
        total: 1,
        summary: { currentPeriod: singleOnly },
      },
    },
  }));
  await flush();
  assert.equal(singleState.featured.value?.id, 'sub-1');
  assert.equal(singleState.history.value.length, 0);
  assert.equal(singleState.historyTotal.value, 0);
  stopSingle();
});

test('M3: superseded/cancelled 状态归类、tier/changeType 呈现与取消待生效降档双路径路由', async () => {
  const presentation = loadPresentation();
  assert.equal(presentation.hasOrderBackedDowngrade({ orderId: '9001' }), true);
  assert.equal(presentation.hasOrderBackedDowngrade({ orderId: '0' }), false);
  assert.equal(presentation.hasOrderBackedDowngrade({}), false);
  assert.equal(presentation.subscriptionTierLabel(2), 'vpn.subscription.tierBadge');
  assert.equal(presentation.subscriptionTierLabel(0), '');
  assert.deepEqual(
    { ...presentation.subscriptionCancelOutcome({ cancel_status: 'CANCELLING', settlement_status: 'REFUND_PENDING' }) },
    { tone: 'info', message: 'vpn.subscription.cancelDowngradeProcessing' }
  );
  assert.deepEqual(
    { ...presentation.subscriptionCancelOutcome({ cancel_status: 'CANCELLED', settlement_status: 'REFUNDED' }) },
    { tone: 'success', message: 'vpn.subscription.cancelDowngradeSuccessRefunded' }
  );

  const flush = () => new Promise(resolve => setImmediate(resolve));
  const orderCalls = [];
  const grantCalls = [];
  const { state, feedbackCalls, stop } = setupMySubscriptions(
    async () => ({
      data: {
        data: {
          records: [
            { id: 's-active', versionId: 'v2', quotaBytes: '2048', state: 'active', planTier: 2 },
            { id: 's-super', versionId: 'v1', quotaBytes: '1024', state: 'superseded', planTier: 1 },
            { id: 's-cancel', versionId: 'v1', quotaBytes: '1024', state: 'cancelled', planTier: 1 },
          ],
          total: 3,
          summary: {
            currentPeriod: { id: 's-active', versionId: 'v2', quotaBytes: '2048', state: 'active', planTier: 2 },
            pendingDowngrade: {
              id: 's-down-order',
              versionId: 'v1',
              quotaBytes: '1024',
              state: 'scheduled',
              planName: '基础版',
              planTier: 1,
              startsAt: 1900000000,
              orderId: '888001',
            },
          },
        },
      },
    }),
    {
      cancelMyVpnOrderImpl: async payload => {
        orderCalls.push(payload);
        return { order_id: payload.order_id, cancel_status: 'CANCELLED', settlement_status: 'REFUNDED', refund_points: '100' };
      },
      cancelMyPendingDowngradeImpl: async id => {
        grantCalls.push(id);
        return { data: { data: { id } } };
      },
    }
  );

  await flush();
  assert.equal(state.isCurrent({ state: 'superseded' }), false);
  assert.equal(state.isCurrent({ state: 'cancelled' }), false);
  assert.equal(state.isCurrent({ state: 'active' }), true);

  await state.handleCancelPendingDowngrade(state.summary.value.pendingDowngrade);
  assert.equal(orderCalls.length, 1);
  assert.equal(orderCalls[0].order_id, '888001');
  assert.ok(orderCalls[0].request_id.length >= 16);
  assert.equal(grantCalls.length, 0);
  assert.equal(feedbackCalls.success.length, 1);

  await state.handleCancelPendingDowngrade({
    id: 's-down-free',
    versionId: 'v1',
    quotaBytes: '1024',
    state: 'scheduled',
    orderId: '0',
    startsAt: 1900000000,
  });
  assert.equal(grantCalls.length, 1);
  assert.equal(grantCalls[0], 's-down-free');
  stop();
});
