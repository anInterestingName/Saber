import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import dayjs from 'dayjs';
import * as vue from 'vue';
import { parse } from '@vue/compiler-sfc';

const read = filePath => fs.readFileSync(filePath, 'utf8');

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
    vm.runInNewContext(out, {
      exports: mod.exports,
      module: mod,
      require: spec => {
        const base = path.resolve(path.dirname(abs), spec);
        for (const candidate of [base, `${base}.ts`, path.join(base, 'index.ts')]) {
          if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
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

const createTranslator = locale => {
  const lookup = key => key.split('.').reduce((acc, part) => acc?.[part], locale);
  const t = (key, params = {}) => {
    const msg = lookup(key);
    if (msg === undefined) return key;
    return String(msg).replace(/\{(\w+)\}/g, (_, k) =>
      Object.hasOwn(params, k) ? String(params[k]) : `{${k}}`
    );
  };
  const te = key => lookup(key) !== undefined;
  return { t, te };
};

const zhI18n = createTranslator(zhLocale);

const evaluateTs = (file, imports = {}, globals = {}) => {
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
    Array,
    Object,
    Promise,
    AbortController,
    ...globals,
  });
  return mod.exports;
};

class MockBladeBusinessError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
    this.name = 'BladeBusinessError';
  }
}

test('FE-01: accountPresentation 统一 disabled/frozen 方案 A 色调并校验 200 字符冻结原因', () => {
  const presentation = evaluateTs('src/views/vpn/accountPresentation.ts', {
    dayjs,
    '@/lang': { ...zhI18n, vpnBackendMatch: { 'zh-cn': {}, en: {} } },
    '@/utils/clipboard': { copyWithToast: async () => true },
    '@/utils/formatBytes': { formatBytes: v => String(v ?? '0 B') },
  });

  // disabled 与 frozen 在方案 A 下均使用一致的中性色调 neutral
  assert.equal(presentation.statusTone('available', { status: 'disabled', usedBytes: '0', quotaBytes: null, expiresAt: null }), 'neutral');
  assert.equal(presentation.statusTone('available', { status: 'active', usedBytes: '0', quotaBytes: null, expiresAt: null }, true), 'neutral');
  assert.equal(presentation.statusText('available', { status: 'active', usedBytes: '0', quotaBytes: null, expiresAt: null }, true), '已冻结');
  assert.equal(presentation.statusTone('missing', undefined, true), 'warning');
  assert.equal(presentation.statusText('missing', undefined, true), '面板账户不存在');
  assert.equal(presentation.statusTone('available', { status: 'active', usedBytes: '0', quotaBytes: null, expiresAt: null }, false), 'success');

  // 冻结原因裁剪后 <= 200 字符校验（按 Unicode 码点计数）
  assert.equal(presentation.isValidFreezeReason(''), true);
  assert.equal(presentation.isValidFreezeReason('  违规滥用  '), true);
  assert.equal(presentation.isValidFreezeReason(`  ${'测'.repeat(200)}  `), true);
  assert.equal(presentation.isValidFreezeReason('测'.repeat(201)), false);
  assert.equal(presentation.trimFreezeReason('  恶意刷流  '), '恶意刷流');
});

test('FE-01: VPN API 模块正确导出冻结、吊销与受控删除接口契约', async () => {
  const requests = [];
  const fakeRequest = async cfg => {
    requests.push(cfg);
    return { data: { data: {} } };
  };

  const mgmtApi = evaluateTs('src/api/vpn/account-management.ts', {
    '@/axios': { __esModule: true, default: fakeRequest },
  });
  const subsApi = evaluateTs('src/api/vpn/subscriptions.ts', {
    '@/axios': { __esModule: true, default: fakeRequest },
  });
  const accountsApi = evaluateTs('src/api/vpn/accounts.ts', {
    '@/axios': { __esModule: true, default: fakeRequest },
  });

  const controller = new AbortController();
  await accountsApi.listAccounts(1, 20, controller.signal, { status: 'frozen' });
  await mgmtApi.changeAccount(
    'state',
    { requestId: '1234567890abcdef', accountId: '1001', enabled: false, reason: '风控冻结' },
    controller.signal
  );
  await mgmtApi.revokeAccountSubscription('1001', controller.signal);
  await mgmtApi.deleteAccount('1001', false, controller.signal);
  await mgmtApi.deleteAccount('1001', true, controller.signal);
  await mgmtApi.updateAccount(
    {
      requestId: '1234567890abcdef',
      accountId: '1001',
      enabled: true,
      quotaBytes: '2147483648',
    },
    controller.signal
  );
  await mgmtApi.resetAccountUsage('1001', controller.signal);
  await subsApi.revokeMySubscriptionLink(controller.signal);

  assert.equal(requests.length, 8);
  assert.equal(requests[0].url, '/blade-vpn/accounts/list');
  assert.equal(requests[0].params.status, 'frozen');
  assert.equal(requests[1].url, '/blade-vpn/accounts/manage/state');
  assert.equal(requests[1].data.reason, '风控冻结');
  assert.equal(requests[2].url, '/blade-vpn/accounts/manage/revoke');
  assert.equal(requests[2].method, 'post');
  assert.deepEqual({ ...requests[2].data }, { accountId: '1001' });
  assert.equal(requests[3].url, '/blade-vpn/accounts/manage/delete');
  assert.equal(requests[3].method, 'post');
  assert.deepEqual({ ...requests[3].data }, { accountId: '1001' });
  assert.equal(requests[4].url, '/blade-vpn/accounts/manage/delete');
  assert.equal(requests[4].method, 'post');
  assert.deepEqual({ ...requests[4].data }, { accountId: '1001', force: true });
  assert.equal(requests[5].url, '/blade-vpn/accounts/manage/update');
  assert.equal(requests[5].method, 'post');
  assert.equal(requests[5].data.quotaBytes, '2147483648');
  assert.equal(requests[6].url, '/blade-vpn/accounts/manage/reset-usage');
  assert.equal(requests[6].method, 'post');
  assert.deepEqual({ ...requests[6].data }, { accountId: '1001' });
  assert.equal(requests[7].url, '/blade-vpn/subscriptions/mine/revoke-link');
  assert.equal(requests[7].method, 'post');
});

test('FE-01: 双语词条完整包含 48246-48247 / 48601-48604 错误码及冻结/吊销/编辑/重置/强删词条', () => {
  for (const code of ['48246', '48247', '48601', '48602', '48603', '48604']) {
    assert.ok(zhLocale.errors[code]?.trim(), `zh-cn 缺少错误码 ${code}`);
    assert.ok(enLocale.errors[code]?.trim(), `en 缺少错误码 ${code}`);
  }
  assert.ok(zhLocale.vpn.accountStatus.frozen);
  assert.ok(enLocale.vpn.accountStatus.frozen);
  assert.ok(zhLocale.vpn.accountManagement.actions.update);
  assert.ok(enLocale.vpn.accountManagement.actions.update);
  assert.ok(zhLocale.vpn.accountManagement.resetUsageButton);
  assert.ok(enLocale.vpn.accountManagement.resetUsageButton);
  assert.ok(zhLocale.vpn.accountWorkspace.forceDeleteTitle);
  assert.ok(enLocale.vpn.accountWorkspace.forceDeleteTitle);
  assert.ok(zhLocale.vpn.subscription.adminAccountDeletedHint);
  assert.ok(enLocale.vpn.subscription.adminAccountDeletedHint);
  assert.ok(zhLocale.vpn.accountManagement.reasons.expired_or_limited);
  assert.ok(enLocale.vpn.accountManagement.reasons.expired_or_limited);
  assert.ok(zhLocale.vpn.accountManagement.alignDriftedExpiryCheckbox);
  assert.ok(enLocale.vpn.accountManagement.alignDriftedExpiryCheckbox);
  assert.ok(zhLocale.vpn.accountManagement.remoteMissingEditHint);
  assert.ok(enLocale.vpn.accountManagement.remoteMissingEditHint);
  assert.ok(zhLocale.vpn.accountWorkspace.deleteBlockedTitle);
  assert.ok(enLocale.vpn.accountWorkspace.deleteBlockedTitle);
  assert.ok(zhLocale.commerce.renewal.accountFrozen);
  assert.ok(enLocale.commerce.renewal.accountFrozen);
});

const setupAccountManagement = ({
  permission = {
    'vpn:account:state': true,
    'vpn:account:quota': true,
    'vpn:account:expiry': true,
    'vpn:account:delete': true,
    'vpn:account:operations': true,
  },
  getAccountImpl,
  changeAccountImpl,
  updateAccountImpl,
  resetUsageImpl,
  confirmResult = true,
} = {}) => {
  const descriptor = parse(read('src/views/vpn/components/account-management.vue')).descriptor;
  const output = ts.transpileModule(descriptor.scriptSetup.content, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
    },
  }).outputText;

  const accountPresentation = evaluateTs('src/views/vpn/accountPresentation.ts', {
    dayjs,
    '@/lang': { ...zhI18n, vpnBackendMatch: { 'zh-cn': {}, en: {} } },
    '@/utils/clipboard': { copyWithToast: async () => true },
    '@/utils/formatBytes': { formatBytes: v => String(v ?? '0 B') },
  });
  const errorsShown = [];
  const successShown = [];
  const confirmCalls = [];
  const emitted = [];
  let randomSeed = 1;

  const deps = {
    vue,
    'vue-i18n': { useI18n: () => zhI18n },
    '@/axios': { BladeBusinessError: MockBladeBusinessError },
    '@/api/vpn/accounts': {
      getAccount:
        getAccountImpl ??
        (async id => ({
          data: {
            data: {
              id,
              username: 'u1',
              ownerUserId: '1',
              remoteState: 'available',
              frozen: false,
              snapshot: { status: 'active', usedBytes: '0', quotaBytes: null, expiresAt: null },
            },
          },
        })),
    },
    '@/api/vpn/account-management': {
      changeAccount:
        changeAccountImpl ??
        (async () => ({
          data: {
            data: {
              id: 'op1',
              accountId: '1',
              action: 'state',
              state: 'configured',
              xrayState: 'unverified',
              updatedAt: '',
            },
          },
        })),
      updateAccount:
        updateAccountImpl ??
        (async payload => ({
          data: {
            data: {
              id: 'op-update',
              accountId: payload.accountId,
              action: 'update',
              state: 'configured',
              xrayState: 'unverified',
              updatedAt: '',
            },
          },
        })),
      resetAccountUsage:
        resetUsageImpl ??
        (async id => ({
          data: {
            data: {
              id,
              username: 'u1',
              ownerUserId: '1',
              remoteState: 'available',
              snapshot: { status: 'active', usedBytes: '0', quotaBytes: '1073741824', expiresAt: 1900000000 },
            },
          },
        })),
      listAccountOperations: async () => ({ data: { data: [] } }),
      reconcileAccountOperation: async () => ({ data: { data: {} } }),
    },
    '@/store/user': {
      useUserStore: () => ({
        userInfo: { tenantId: '000000', userId: '1', roleId: '1' },
        permission,
      }),
    },
    '@/components/app-dialog/main.vue': { default: {} },
    '@/components/detail-drawer/main.vue': { default: {} },
    '@/components/detail-section/main.vue': { default: {} },
    '@/components/field-value/main.vue': { default: {} },
    '@/components/form-section/main.vue': { default: {} },
    '@/components/inline-hint/main.vue': { default: {} },
    '@/components/list-panel/main.vue': { default: {} },
    '@/components/status-tag/main.vue': { default: {} },
    '@/composables/useFormDirty': evaluateTs('src/composables/useFormDirty.ts', { vue }),
    '@/utils/feedback': {
      confirmAction: async opts => {
        confirmCalls.push(opts);
        return confirmResult;
      },
      showErrorMessage: msg => errorsShown.push(msg),
      showSuccessMessage: msg => successShown.push(msg),
    },
    '../accountPresentation': accountPresentation,
    './vpn-option-select.vue': { default: {} },
    './vpn-quota-input.vue': { default: {} },
  };

  const scope = vue.effectScope();
  const state = scope.run(() =>
    vm.runInNewContext(
      `${output}
      form.value = { validate: async () => true, clearValidate: () => {} };
      ({
        open,
        submit,
        handleResetUsage,
        mode,
        detailAccount,
        targetEnabled,
        reason,
        quota,
        expiry,
        unlimitedExpiry,
        alignDriftedExpiry,
        isRemoteMissing,
        isSubscriptionManaged,
        showSubscriptionManagedHint,
        hasInFlightBlock,
        isExpiryDrifted,
        isPureDriftAlign,
        needsDriftAlign,
        showAlignDriftedExpiryOption,
        hasEditChanges,
        isPureStateEdit,
        resetUsageDisabled,
        editorDirty,
        payload,
        valid,
        result,
        reasonText,
      })`,
      {
        exports: {},
        require: name => {
          assert.ok(name in deps, `Unexpected dependency ${name}`);
          return deps[name];
        },
        defineEmits: () => (ev, ...args) => emitted.push([ev, ...args]),
        defineProps: () => ({}),
        defineExpose: () => {},
        crypto: { getRandomValues: arr => arr.fill(randomSeed++) },
        Error,
        BigInt,
        Date,
        Map,
        Set,
        Math,
        Number,
        String,
        Boolean,
        Array,
        Object,
        Promise,
        AbortController,
      }
    )
  );
  return { state, errorsShown, successShown, confirmCalls, emitted, descriptor, stop: () => scope.stop() };
};

test('FE-02: account-management 统一编辑（纯冻结/解冻、订阅托管双写、漂移对齐、重置流量与在途守卫）', async () => {
  const stateCalls = [];
  const updateCalls = [];
  const resetCalls = [];
  const accMap = new Map([
    [
      'acc-active',
      {
        id: 'acc-active',
        username: 'u1',
        ownerUserId: '1',
        remoteState: 'available',
        frozen: false,
        snapshot: { status: 'active', usedBytes: '0', quotaBytes: null, expiresAt: null },
      },
    ],
    [
      'acc-frozen',
      {
        id: 'acc-frozen',
        username: 'u1',
        ownerUserId: '1',
        remoteState: 'available',
        frozen: true,
        snapshot: { status: 'expired', usedBytes: '0', quotaBytes: null, expiresAt: 1000 },
      },
    ],
    [
      'acc-sub-drifted',
      {
        id: 'acc-sub-drifted',
        username: 'sub_user',
        ownerUserId: '2',
        remoteState: 'available',
        frozen: false,
        snapshot: { status: 'active', usedBytes: '1048576', quotaBytes: '10737418240', expiresAt: 1900000000 },
        subscription: { id: 'sub-1', versionId: 'v1', planName: '专业版', versionNo: 1, quotaBytes: '10737418240', state: 'active' },
        lifecycle: {
          hasActiveSubscription: true,
          activeSubscriptionCount: 1,
          pendingRenewalCount: 2,
          hasScheduledDowngrade: true,
          localServiceExpiresAt: 1950000000,
          currentCycleExpiresAt: 1900000000,
          expiryDrifted: true,
          hasInFlightBlock: false,
        },
      },
    ],
    [
      'acc-inflight',
      {
        id: 'acc-inflight',
        username: 'busy_user',
        ownerUserId: '3',
        remoteState: 'available',
        frozen: false,
        snapshot: { status: 'active', usedBytes: '500', quotaBytes: '1073741824', expiresAt: 1950000000 },
        lifecycle: {
          hasActiveSubscription: true,
          activeSubscriptionCount: 1,
          pendingRenewalCount: 0,
          hasScheduledDowngrade: false,
          localServiceExpiresAt: 1950000000,
          currentCycleExpiresAt: 1950000000,
          expiryDrifted: false,
          hasInFlightBlock: true,
          inFlightBlockCode: 'commerce_pending',
        },
      },
    ],
  ]);

  const { state, successShown, confirmCalls, emitted, descriptor, stop } = setupAccountManagement({
    getAccountImpl: async id => ({ data: { data: accMap.get(id) } }),
    changeAccountImpl: async (action, payload) => {
      stateCalls.push({ action, payload });
      return {
        data: {
          data: {
            id: 'op1',
            accountId: payload.accountId,
            action,
            state: 'configured',
            reason: payload.enabled ? 'expired_or_limited' : '',
            xrayState: 'unverified',
            updatedAt: '2026-12-15T00:00:00Z',
          },
        },
      };
    },
    updateAccountImpl: async payload => {
      updateCalls.push(payload);
      return {
        data: {
          data: {
            id: 'op2',
            accountId: payload.accountId,
            action: 'update',
            state: 'configured',
            xrayState: 'unverified',
            updatedAt: '2026-12-15T00:00:00Z',
          },
        },
      };
    },
    resetUsageImpl: async id => {
      resetCalls.push(id);
      return {
        data: {
          data: {
            ...accMap.get(id),
            snapshot: { ...accMap.get(id).snapshot, usedBytes: '0' },
          },
        },
      };
    },
  });

  try {
    const template = descriptor.template?.content ?? '';
    assert.doesNotMatch(template, /<el-dialog/);
    assert.doesNotMatch(template, /<el-drawer/);
    assert.doesNotMatch(template, /<el-alert/);
    assert.match(template, /<app-dialog[\s\S]*size="md"/);
    assert.match(template, /<form-section/);
    assert.match(template, /expired_or_limited/);
    assert.match(template, /maxlength="200"/);
    assert.match(template, /resetUsageButton/);

    // 1. 活跃手动账户进入 edit 模式：初始 targetEnabled=true，仅切换为冻结走 state，超长 reason 阻断
    await state.open('state', accMap.get('acc-active'));
    assert.equal(state.mode.value, 'edit');
    assert.equal(state.targetEnabled.value, true);
    assert.equal(state.valid.value, false);

    state.targetEnabled.value = false;
    state.reason.value = '超'.repeat(201);
    assert.equal(state.valid.value, false);
    await state.submit();
    assert.equal(stateCalls.length, 0);

    state.reason.value = '  违规分享节点  ';
    assert.equal(state.isPureStateEdit.value, true);
    assert.equal(state.valid.value, true);
    await state.submit();
    assert.equal(stateCalls.length, 1);
    assert.equal(stateCalls[0].action, 'state');
    assert.equal(stateCalls[0].payload.enabled, false);
    assert.equal(stateCalls[0].payload.reason, '违规分享节点');

    // 2. 已冻结账户默认 targetEnabled=false，切换解冻返回 expired_or_limited
    await state.open('edit', accMap.get('acc-frozen'));
    assert.equal(state.targetEnabled.value, false);
    state.targetEnabled.value = true;
    await state.submit();
    assert.equal(stateCalls.length, 2);
    assert.equal(stateCalls[1].payload.enabled, true);
    assert.equal(stateCalls[1].payload.reason, undefined);
    assert.equal(state.result.value.reason, 'expired_or_limited');
    assert.match(state.reasonText('expired_or_limited', 'fallback'), /未自动恢复节点连通/);

    // 3. 订阅托管账户 + 漂移对齐：禁用不限流量/永久有效，默认回填 localServiceExpiresAt 并在保存时自动对齐
    await state.open('edit', accMap.get('acc-sub-drifted'));
    assert.equal(state.isSubscriptionManaged.value, true);
    assert.equal(state.isExpiryDrifted.value, true);
    assert.equal(Math.floor(state.expiry.value.getTime() / 1000), 1950000000);
    assert.equal(state.hasEditChanges.value, true);
    assert.equal(state.valid.value, true);

    // 不允许置为不限流量或永久有效
    state.quota.value = '0';
    assert.equal(state.valid.value, false);
    state.quota.value = '10737418240';
    state.unlimitedExpiry.value = true;
    assert.equal(state.valid.value, false);
    state.unlimitedExpiry.value = false;

    // 仅对齐漂移保存 -> 调 updateAccount 且仅携带 expiresAt
    await state.submit();
    assert.equal(updateCalls.length, 1);
    assert.equal(updateCalls[0].expiresAt, 1950000000);
    assert.equal(updateCalls[0].quotaBytes, undefined);
    assert.equal(updateCalls[0].enabled, undefined);

    // 4. 立即重置流量：危险确认后调 resetAccountUsage 并原地刷新快照为 0 B
    await state.open('edit', accMap.get('acc-sub-drifted'));
    assert.equal(state.resetUsageDisabled.value, false);
    await state.handleResetUsage();
    assert.equal(confirmCalls.length, 1);
    assert.equal(confirmCalls[0].danger, true);
    assert.deepEqual(resetCalls, ['acc-sub-drifted']);
    assert.equal(state.detailAccount.value.snapshot.usedBytes, '0');
    assert.equal(successShown[0], zhLocale.vpn.accountManagement.resetUsageSuccess);
    assert.ok(emitted.some(([ev]) => ev === 'refresh'));

    // 5. 存在在途任务时禁用重置流量并忽略配额/到期改动，但仍允许紧急冻结切换
    await state.open('edit', accMap.get('acc-inflight'));
    assert.equal(state.hasInFlightBlock.value, true);
    assert.equal(state.resetUsageDisabled.value, true);
    state.targetEnabled.value = false;
    assert.equal(state.isPureStateEdit.value, true);
    await state.submit();
    assert.equal(stateCalls.length, 3);
    assert.equal(stateCalls[2].action, 'state');
    assert.equal(stateCalls[2].payload.enabled, false);
  } finally {
    stop();
  }
});

test('FE-02: account-management 业务错误清除 payload 改字段生成新 requestId，网络超时保留 payload 重试', async () => {
  const calls = [];
  let attempt = 0;
  const { state, errorsShown, stop } = setupAccountManagement({
    getAccountImpl: async id => ({
      data: {
        data: {
          id,
          username: 'u-retry',
          ownerUserId: '1',
          remoteState: 'available',
          frozen: false,
          snapshot: { status: 'active', usedBytes: '0', quotaBytes: '1073741824', expiresAt: 1900000000 },
        },
      },
    }),
    updateAccountImpl: async payload => {
      calls.push(payload);
      attempt += 1;
      if (attempt === 1) throw new Error('network timeout');
      if (attempt === 2) return { data: { data: { id: 'op1', accountId: payload.accountId, action: 'update', state: 'configured', xrayState: 'unverified', updatedAt: '' } } };
      if (attempt === 3) throw new MockBladeBusinessError(48602, '存在在途操作');
      return { data: { data: { id: 'op2', accountId: payload.accountId, action: 'update', state: 'configured', xrayState: 'unverified', updatedAt: '' } } };
    },
  });

  try {
    await state.open('edit', { id: 'acc-r', username: 'u-retry', ownerUserId: '1', remoteState: 'available' });
    state.quota.value = '2147483648';
    await state.submit();
    assert.equal(calls.length, 1);
    assert.ok(state.payload.value, '网络超时应保留 payload 供幂等重试');
    const firstRequestId = calls[0].requestId;

    // 原请求重试应复用相同 requestId
    await state.submit();
    assert.equal(calls.length, 2);
    assert.equal(calls[1].requestId, firstRequestId);

    // 业务报错后清除 payload，重新编辑字段必须生成新的 requestId
    await state.open('edit', { id: 'acc-r', username: 'u-retry', ownerUserId: '1', remoteState: 'available' });
    state.quota.value = '4294967296';
    await state.submit();
    assert.equal(calls.length, 3);
    assert.equal(errorsShown.at(-1), '存在在途操作');
    assert.equal(state.payload.value, undefined);

    state.quota.value = '8589934592';
    await state.submit();
    assert.equal(calls.length, 4);
    assert.notEqual(calls[3].requestId, calls[2].requestId);
  } finally {
    stop();
  }
});

const setupAccountWorkspace = ({
  permission,
  confirmResult = true,
  getAccountImpl,
  revokeImpl,
  deleteImpl,
}) => {
  const descriptor = parse(read('src/views/vpn/components/account-workspace.vue')).descriptor;
  const output = ts.transpileModule(descriptor.scriptSetup.content, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
    },
  }).outputText;

  const accountPresentation = evaluateTs('src/views/vpn/accountPresentation.ts', {
    dayjs,
    '@/lang': { ...zhI18n, vpnBackendMatch: { 'zh-cn': {}, en: {} } },
    '@/utils/clipboard': { copyWithToast: async () => true },
    '@/utils/formatBytes': { formatBytes: v => String(v ?? '0 B') },
  });

  const confirmCalls = [];
  const feedbackCalls = { success: [], error: [], notify: [] };
  const recordCalls = { refresh: 0, closedIds: [] };
  const managementCalls = { closedIds: [], reloadedIds: [], showHistoryCount: 0 };

  const deps = {
    '@element-plus/icons-vue': { Plus: {}, Tickets: {} },
    vue,
    'vue-i18n': { useI18n: () => zhI18n },
    '@/axios': { BladeBusinessError: MockBladeBusinessError },
    '@/api/vpn/accounts': {
      getAccount:
        getAccountImpl ??
        (async id => ({
          data: {
            data: {
              id,
              username: 'alice',
              ownerUserId: 'u-1',
              remoteState: 'available',
            },
          },
        })),
    },
    '@/api/vpn/account-management': {
      revokeAccountSubscription: revokeImpl ?? (async id => ({ data: { data: { id } } })),
      deleteAccount: deleteImpl ?? (async () => ({ data: { data: { deleted: true } } })),
    },
    '@/components/app-dialog/main.vue': { default: {} },
    '@/components/detail-section/main.vue': { default: {} },
    '@/components/field-value/main.vue': { default: {} },
    '@/components/inline-hint/main.vue': { default: {} },
    '@/components/status-tag/main.vue': { default: {} },
    '@/store/user': {
      useUserStore: () => ({
        permission,
        userInfo: { tenantId: '000000', userId: '1', roleId: '1' },
      }),
    },
    '@/utils/feedback': {
      confirmAction: async opts => {
        confirmCalls.push(opts);
        return confirmResult;
      },
      notifyAction: opts => {
        feedbackCalls.notify.push(opts);
        return { close: () => {} };
      },
      showSuccessMessage: msg => feedbackCalls.success.push(msg),
      showErrorMessage: msg => feedbackCalls.error.push(msg),
    },
    '../accountPresentation': accountPresentation,
    './account-management.vue': { default: {} },
    './account-records.vue': { default: {} },
  };

  const scope = vue.effectScope();
  const state = scope.run(() =>
    vm.runInNewContext(
      `${output}
      records.value = {
        refresh: () => { __recordCalls.refresh += 1; },
        closeDetailIfMatches: id => { __recordCalls.closedIds.push(id); },
      };
      management.value = {
        closeIfMatches: id => { __managementCalls.closedIds.push(id); },
        reloadIfOpen: id => { __managementCalls.reloadedIds.push(id); },
        showHistory: () => { __managementCalls.showHistoryCount += 1; },
      };
      ({
        canChangeState,
        canDelete,
        canEdit,
        rowActionItems,
        handleRowAction,
        handleRevoke,
        handleDelete,
        forceDeleteOpen,
        forceDeleteTarget,
        forceDeleteConfirmInput,
        canSubmitForceDelete,
        submitForceDelete,
      })`,
      {
        exports: {},
        require: name => {
          assert.ok(name in deps, `Unexpected dependency ${name}`);
          return deps[name];
        },
        withDefaults: (propsDef, defaults) => ({ propsDef, defaults }),
        defineProps: () => ({ panelEnabled: true }),
        __recordCalls: recordCalls,
        __managementCalls: managementCalls,
        Error,
        Boolean,
        Array,
        Object,
        Promise,
        AbortController,
      }
    )
  );
  return {
    state,
    confirmCalls,
    feedbackCalls,
    recordCalls,
    managementCalls,
    descriptor,
    stop: () => scope.stop(),
  };
};

test('FE-02: 统一编辑行操作、吊销订阅链接及分级强制删除（48602 透传 / 48604 兜底 / 输入账户名确认）', async () => {
  const sampleAccount = { id: 'acc-99', username: 'alice', ownerUserId: 'u-1', remoteState: 'available' };
  const subAccount = { ...sampleAccount, subscription: { id: 'sub-1', planName: '标准版', versionNo: 1 } };

  // 1. 无 vpn:account:delete 时隐藏删除入口，有订阅账户仍保留 edit 入口
  const noDelete = setupAccountWorkspace({
    permission: { 'vpn:account:view': true, 'vpn:account:state': true, 'vpn:account:quota': true },
  });
  try {
    assert.equal(noDelete.state.canDelete.value, false);
    assert.equal(noDelete.state.canEdit.value, true);
    assert.deepEqual(
      Array.from(noDelete.state.rowActionItems(subAccount), i => i.key),
      ['edit', 'revoke']
    );
  } finally {
    noDelete.stop();
  }

  // 2. 吊销订阅链接：危险确认后调 revokeAccountSubscription 并同步刷新记录与编辑弹窗
  const revokedIds = [];
  const revokeFlow = setupAccountWorkspace({
    permission: { 'vpn:account:view': true, 'vpn:account:state': true, 'vpn:account:delete': true },
    confirmResult: true,
    revokeImpl: async id => {
      revokedIds.push(id);
      return { data: { data: { id } } };
    },
  });
  try {
    assert.equal(revokeFlow.state.canDelete.value, true);
    assert.deepEqual(
      Array.from(revokeFlow.state.rowActionItems(sampleAccount), i => i.key),
      ['edit', 'revoke', 'delete']
    );
    await revokeFlow.state.handleRevoke(sampleAccount);
    assert.equal(revokeFlow.confirmCalls.length, 1);
    assert.equal(revokeFlow.confirmCalls[0].danger, true);
    assert.deepEqual(revokedIds, ['acc-99']);
    assert.equal(revokeFlow.feedbackCalls.success.length, 1);
    assert.equal(revokeFlow.recordCalls.refresh, 1);
    assert.deepEqual(revokeFlow.managementCalls.reloadedIds, ['acc-99']);
  } finally {
    revokeFlow.stop();
  }

  // 3a. 情况 A（预检发现 hasInFlightBlock）：直接提示精确原因，不发删除请求
  let preflightDeleteCalls = 0;
  const inFlightWorkspace = setupAccountWorkspace({
    permission: { 'vpn:account:view': true, 'vpn:account:delete': true },
    getAccountImpl: async id => ({
      data: {
        data: {
          ...sampleAccount,
          id,
          lifecycle: { hasInFlightBlock: true, inFlightBlockCode: 'operation_pending' },
        },
      },
    }),
    deleteImpl: async () => {
      preflightDeleteCalls += 1;
      return { data: { data: { deleted: true } } };
    },
  });
  try {
    await inFlightWorkspace.state.handleDelete(sampleAccount);
    assert.equal(preflightDeleteCalls, 0);
    assert.equal(inFlightWorkspace.confirmCalls.length, 0);
    assert.equal(inFlightWorkspace.feedbackCalls.error[0], zhLocale.vpn.accountWorkspace.inFlightOperationHint);
  } finally {
    inFlightWorkspace.stop();
  }

  // 3b. 删除拦截 48602：优先透传后端精准原因，仅 message 为空时回退 errors.48602
  const blockedDelete = setupAccountWorkspace({
    permission: { 'vpn:account:view': true, 'vpn:account:delete': true },
    confirmResult: true,
    deleteImpl: async () => {
      throw new MockBladeBusinessError(48602, '存在未完结管理操作，暂不可删除');
    },
  });
  try {
    await blockedDelete.state.handleDelete(sampleAccount);
    assert.equal(blockedDelete.confirmCalls[0].danger, true);
    assert.equal(blockedDelete.feedbackCalls.error[0], '存在未完结管理操作，暂不可删除');
    assert.equal(blockedDelete.recordCalls.closedIds.length, 0);
    assert.equal(blockedDelete.recordCalls.refresh, 0);
  } finally {
    blockedDelete.stop();
  }

  // 3c. 情况 C：存在生效订阅/续费/降档 -> 拉起高危强确认弹窗，必须输入准确 username 才能提交 force: true
  const forcePayloads = [];
  const forceWorkspace = setupAccountWorkspace({
    permission: { 'vpn:account:view': true, 'vpn:account:delete': true },
    getAccountImpl: async id => ({
      data: {
        data: {
          ...subAccount,
          id,
          lifecycle: {
            hasActiveSubscription: true,
            activeSubscriptionCount: 1,
            pendingRenewalCount: 2,
            hasScheduledDowngrade: true,
            localServiceExpiresAt: 1950000000,
          },
        },
      },
    }),
    deleteImpl: async (id, force) => {
      forcePayloads.push({ id, force });
      return {
        data: {
          data: {
            accountId: id,
            deleted: true,
            remoteStatus: 'deleted',
            ghostCleaned: false,
            terminatedSubscriptions: 4,
          },
        },
      };
    },
  });
  try {
    await forceWorkspace.state.handleDelete(subAccount);
    assert.equal(forceWorkspace.confirmCalls.length, 0);
    assert.equal(forceWorkspace.state.forceDeleteOpen.value, true);
    assert.equal(forceWorkspace.state.canSubmitForceDelete.value, false);

    forceWorkspace.state.forceDeleteConfirmInput.value = 'wrong_name';
    assert.equal(forceWorkspace.state.canSubmitForceDelete.value, false);
    await forceWorkspace.state.submitForceDelete();
    assert.equal(forcePayloads.length, 0);

    forceWorkspace.state.forceDeleteConfirmInput.value = 'alice';
    assert.equal(forceWorkspace.state.canSubmitForceDelete.value, true);
    await forceWorkspace.state.submitForceDelete();
    assert.deepEqual(forcePayloads, [{ id: 'acc-99', force: true }]);
    assert.equal(forceWorkspace.state.forceDeleteOpen.value, false);
    assert.deepEqual(forceWorkspace.managementCalls.closedIds, ['acc-99']);
    assert.deepEqual(forceWorkspace.recordCalls.closedIds, ['acc-99']);
    assert.equal(forceWorkspace.recordCalls.refresh, 1);
    assert.match(forceWorkspace.feedbackCalls.success[0], /4/);
  } finally {
    forceWorkspace.stop();
  }

  // 3d. 普通删除遇到后端返回 48604 时自动兜底切换至高危强确认弹窗
  let fallbackCalls = 0;
  const fallback48604 = setupAccountWorkspace({
    permission: { 'vpn:account:view': true, 'vpn:account:delete': true },
    confirmResult: true,
    deleteImpl: async (_id, force) => {
      fallbackCalls += 1;
      if (!force) throw new MockBladeBusinessError(48604, '请强确认');
      return { data: { data: { accountId: 'acc-99', deleted: true, remoteStatus: 'deleted', ghostCleaned: false, terminatedSubscriptions: 1 } } };
    },
  });
  try {
    await fallback48604.state.handleDelete(sampleAccount);
    assert.equal(fallbackCalls, 1);
    assert.equal(fallback48604.feedbackCalls.error.length, 0);
    assert.equal(fallback48604.state.forceDeleteOpen.value, true);
  } finally {
    fallback48604.stop();
  }

  // 4. 删除成功（幽灵清理）：关闭匹配详情/弹窗并刷新列表
  const deletedPayloads = [];
  const successDelete = setupAccountWorkspace({
    permission: { 'vpn:account:view': true, 'vpn:account:delete': true },
    confirmResult: true,
    deleteImpl: async (id, force) => {
      deletedPayloads.push({ id, force });
      return {
        data: {
          data: {
            accountId: id,
            deleted: true,
            remoteStatus: 'identity_mismatch_skipped',
            ghostCleaned: true,
          },
        },
      };
    },
  });
  try {
    await successDelete.state.handleDelete(sampleAccount);
    assert.deepEqual(deletedPayloads, [{ id: 'acc-99', force: false }]);
    assert.deepEqual(successDelete.managementCalls.closedIds, ['acc-99']);
    assert.deepEqual(successDelete.recordCalls.closedIds, ['acc-99']);
    assert.equal(successDelete.recordCalls.refresh, 1);
    assert.equal(successDelete.feedbackCalls.success[0], zhLocale.vpn.accountWorkspace.deleteGhostSuccess);
  } finally {
    successDelete.stop();
  }

  // 5. 幽灵账户（remoteState === 'missing'）禁用吊销入口且 handleRevoke 不触发请求，同时保留删除可用
  let ghostRevokeCalls = 0;
  const ghostDeletedIds = [];
  const ghostWorkspace = setupAccountWorkspace({
    permission: { 'vpn:account:view': true, 'vpn:account:state': true, 'vpn:account:delete': true },
    confirmResult: true,
    revokeImpl: async () => {
      ghostRevokeCalls += 1;
      return { data: { data: {} } };
    },
    deleteImpl: async id => {
      ghostDeletedIds.push(id);
      return {
        data: {
          data: {
            accountId: id,
            deleted: true,
            remoteStatus: 'missing',
            ghostCleaned: true,
          },
        },
      };
    },
  });
  try {
    const ghostAccount = {
      id: 'acc-ghost',
      username: 'ghost_user',
      ownerUserId: 'u-2',
      remoteState: 'missing',
    };
    const template = ghostWorkspace.descriptor.template?.content ?? '';
    assert.match(
      template,
      /:disabled="[\s\S]*account\.remoteState === 'missing'[\s\S]*"[\s\S]*@click="handleRevoke\(account\)"/
    );

    const actions = ghostWorkspace.state.rowActionItems(ghostAccount);
    const revokeAction = actions.find(i => i.key === 'revoke');
    const deleteAction = actions.find(i => i.key === 'delete');
    assert.equal(revokeAction?.disabled, true);
    assert.equal(deleteAction?.disabled, false);

    await ghostWorkspace.state.handleRevoke(ghostAccount);
    assert.equal(ghostWorkspace.confirmCalls.length, 0);
    assert.equal(ghostRevokeCalls, 0);

    await ghostWorkspace.state.handleDelete(ghostAccount);
    assert.equal(ghostWorkspace.confirmCalls.length, 1);
    assert.deepEqual(ghostDeletedIds, ['acc-ghost']);
    assert.equal(
      ghostWorkspace.feedbackCalls.success[0],
      zhLocale.vpn.accountWorkspace.deleteGhostSuccess
    );
  } finally {
    ghostWorkspace.stop();
  }

  // 6. 确认取消时不发请求
  const cancelledDelete = setupAccountWorkspace({
    permission: { 'vpn:account:view': true, 'vpn:account:state': true, 'vpn:account:delete': true },
    confirmResult: false,
    deleteImpl: async () => {
      throw new Error('should not delete');
    },
    revokeImpl: async () => {
      throw new Error('should not revoke');
    },
  });
  try {
    await cancelledDelete.state.handleRevoke(sampleAccount);
    await cancelledDelete.state.handleDelete(sampleAccount);
    assert.equal(cancelledDelete.feedbackCalls.error.length, 0);
  } finally {
    cancelledDelete.stop();
  }
});

test('FE-01: account-records 支持 frozen 筛选、详情冻结与生命周期排期/漂移提示且遵循共享原语', () => {
  const source = read('src/views/vpn/components/account-records.vue');
  const { descriptor } = parse(source);
  const template = descriptor.template?.content ?? '';
  const script = descriptor.scriptSetup?.content ?? '';

  assert.match(script, /'frozen'/);
  assert.match(template, /detail\.frozen/);
  assert.match(template, /detail\.freezeReason/);
  assert.match(template, /detail\.lifecycle\?\.hasActiveSubscription/);
  assert.match(template, /detail\.lifecycle\.localServiceExpiresAt/);
  assert.match(template, /detail\.lifecycle\.pendingRenewalCount/);
  assert.match(template, /detail\.lifecycle\.hasScheduledDowngrade/);
  assert.match(template, /<inline-hint[\s\S]*detail\.lifecycle\?\.expiryDrifted[\s\S]*tone="warning"/);
  assert.doesNotMatch(source, /<el-dialog|<el-drawer|<el-descriptions|ElMessageBox\.confirm/);
});

const setupMySubscriptionsLifecycle = ({
  listImpl,
  revokeImpl,
  cancelOrderImpl,
  confirmResult = true,
  permission = { 'vpn:subscription:self': true, 'vpn:subscription:link': true },
}) => {
  const descriptor = parse(read('src/views/vpn/my-subscriptions.vue')).descriptor;
  const output = ts.transpileModule(descriptor.scriptSetup.content, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
    },
  }).outputText;

  const usePagedListMod = evaluateTs('src/composables/usePagedList.ts', { vue });
  const subPresentation = evaluateTs('src/views/vpn/subscriptionPresentation.ts', {
    '@/lang': zhI18n,
  });
  const accountPresentation = evaluateTs('src/views/vpn/accountPresentation.ts', {
    dayjs,
    '@/lang': { ...zhI18n, vpnBackendMatch: { 'zh-cn': {}, en: {} } },
    '@/utils/clipboard': { copyWithToast: async () => true },
    '@/utils/formatBytes': { formatBytes: v => String(v ?? '0 B') },
  });

  const confirmCalls = [];
  const feedbackCalls = { info: [], success: [], error: [] };
  const deps = {
    '@element-plus/icons-vue': {
      Aim: {},
      ArrowLeft: {},
      Box: {},
      Grid: {},
      Hide: {},
      Lightning: {},
      Link: {},
      Refresh: {},
      RefreshRight: {},
      View: {},
    },
    vue: { ...vue, onDeactivated() {} },
    'vue-i18n': { useI18n: () => zhI18n },
    'vue-router': { useRouter: () => ({ push: async () => {} }) },
    '@/axios': { BladeBusinessError: MockBladeBusinessError },
    '@/api/commerce/selfService': { cancelMyVpnOrder: cancelOrderImpl ?? (async () => ({})) },
    '@/api/vpn/subscriptions': {
      listMySubscriptions: listImpl,
      getMySubscriptionLink: async () => ({ data: { data: { url: '' } } }),
      cancelMyPendingDowngrade: async () => ({ data: { data: {} } }),
      revokeMySubscriptionLink: revokeImpl ?? (async () => ({ data: { data: { url: 'https://panel.example/sub/new-token' } } })),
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
        permission,
        userInfo: { userId: 'u1', tenantId: '000000', roleId: 'r1' },
      }),
    },
    '@/utils/clipboard': { copyText: async () => true },
    '@/utils/feedback': {
      confirmAction: async opts => {
        confirmCalls.push(opts);
        return confirmResult;
      },
      showErrorMessage: msg => feedbackCalls.error.push(msg),
      showInfoMessage: msg => feedbackCalls.info.push(msg),
      showSuccessMessage: msg => feedbackCalls.success.push(msg),
    },
    '@/views/commerce/adminSupport': { useCommerceAction: () => vue.ref(true) },
    './accountPresentation': accountPresentation,
    './components/vpn-traffic-meter.vue': { default: {} },
    './subscriptionPresentation': subPresentation,
  };

  const scope = vue.effectScope();
  const state = scope.run(() =>
    vm.runInNewContext(
      `${output}
      ({ featured, summary, isFeaturedFrozen, isAdminDeletedSubscription, frozenHintText, canGetLink, canResetLink, link, linkTarget, selfLinkPaused, handleResetLink, handleCancelPendingDowngrade, goToShop })`,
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
        Array,
        Object,
        Promise,
        AbortController,
      }
    )
  );
  return { state, confirmCalls, feedbackCalls, descriptor, stop: () => scope.stop() };
};

test('FE-02: my-subscriptions 冻结态 InlineHint 展示与取链/重置/续期按钮禁用', async () => {
  const flush = () => new Promise(resolve => setImmediate(resolve));
  const frozenSub = {
    id: 'sub-frozen',
    versionId: 'v1',
    quotaBytes: '1073741824',
    state: 'disabled',
    freezeReason: '违规共享账号',
  };

  const frozen = setupMySubscriptionsLifecycle({
    listImpl: async () => ({
      data: {
        data: {
          records: [frozenSub],
          total: 1,
          summary: { currentPeriod: frozenSub },
        },
      },
    }),
  });
  try {
    await flush();
    const template = frozen.descriptor.template?.content ?? '';
    assert.match(template, /<inline-hint[\s\S]*isFeaturedFrozen/);
    assert.match(template, /:disabled="isFeaturedFrozen"/);
    assert.doesNotMatch(template, /ElMessageBox\.confirm/);

    assert.equal(frozen.state.isFeaturedFrozen.value, true);
    assert.match(frozen.state.frozenHintText(frozenSub), /违规共享账号/);
    assert.equal(frozen.state.canGetLink(frozenSub), false);
    assert.equal(frozen.state.canResetLink(frozenSub), false);

    // 无 freezeReason 时展示默认引导文案
    const noReasonText = frozen.state.frozenHintText({ ...frozenSub, freezeReason: '' });
    assert.equal(noReasonText, zhLocale.vpn.subscription.frozenNotice);
  } finally {
    frozen.stop();
  }
});

test('FE-02: my-subscriptions 自助重置订阅链接确认流、刷新新链及 48603/48305/48601 错误反馈', async () => {
  const flush = () => new Promise(resolve => setImmediate(resolve));
  const activeSub = {
    id: 'sub-active',
    versionId: 'v1',
    planName: '标准版',
    quotaBytes: '1073741824',
    state: 'active',
  };
  const makeList = () => async () => ({
    data: {
      data: {
        records: [activeSub],
        total: 1,
        summary: { currentPeriod: activeSub },
      },
    },
  });

  // 1. 缺少 vpn:subscription:link 时禁止重置
  const noLinkPerm = setupMySubscriptionsLifecycle({
    listImpl: makeList(),
    permission: { 'vpn:subscription:self': true },
  });
  try {
    await flush();
    assert.equal(noLinkPerm.state.canResetLink(activeSub), false);
  } finally {
    noLinkPerm.stop();
  }

  // 2. 确认重置并刷新新链接（不日志打印明文 URL）
  let revokeCalls = 0;
  const resetOk = setupMySubscriptionsLifecycle({
    listImpl: makeList(),
    confirmResult: true,
    revokeImpl: async () => {
      revokeCalls += 1;
      return { data: { data: { url: 'https://panel.example.com/sub/rotatedToken123456' } } };
    },
  });
  try {
    await flush();
    assert.equal(resetOk.state.canResetLink(activeSub), true);
    await resetOk.state.handleResetLink(activeSub);
    assert.equal(resetOk.confirmCalls.length, 1);
    assert.equal(resetOk.confirmCalls[0].danger, true);
    assert.equal(revokeCalls, 1);
    assert.equal(resetOk.state.linkTarget.value, 'sub-active');
    assert.equal(resetOk.state.link.value, 'https://panel.example.com/sub/rotatedToken123456');
    assert.equal(resetOk.feedbackCalls.success[0], zhLocale.vpn.subscription.resetLinkSuccess);
  } finally {
    resetOk.stop();
  }

  // 3. 24h 超过 3 次触发 48603 限流友好提示
  const rateLimited = setupMySubscriptionsLifecycle({
    listImpl: makeList(),
    confirmResult: true,
    revokeImpl: async () => {
      throw new MockBladeBusinessError(48603, 'rate limited');
    },
  });
  try {
    await flush();
    await rateLimited.state.handleResetLink(activeSub);
    assert.equal(rateLimited.feedbackCalls.error[0], zhLocale.errors['48603']);
  } finally {
    rateLimited.stop();
  }

  // 4. SelfLinkEnabled 关闭触发 48305 后同步禁用重置入口并提示
  const paused = setupMySubscriptionsLifecycle({
    listImpl: makeList(),
    confirmResult: true,
    revokeImpl: async () => {
      throw new MockBladeBusinessError(48305, 'paused');
    },
  });
  try {
    await flush();
    await paused.state.handleResetLink(activeSub);
    assert.equal(paused.state.selfLinkPaused.value, true);
    assert.equal(paused.state.canResetLink(activeSub), false);
    assert.equal(paused.feedbackCalls.error[0], zhLocale.vpn.subscription.errors.linkPaused);
  } finally {
    paused.stop();
  }
});

test('FE-02: Commerce 商城对 account_frozen 与 48246 冻结拦截展示友好提示并阻断支付', () => {
  const money = evaluateTs('src/views/commerce/money.ts', {
    '@/utils/money': evaluateTs('src/utils/money.ts'),
  });
  const presentation = evaluateTs('src/views/commerce/selfServicePresentation.ts', {
    dayjs: () => ({ isValid: () => true, format: () => '2026-12-15 12:00:00' }),
    '@/lang': zhI18n,
    './money': money,
  });
  assert.equal(
    presentation.purchaseReasonText({ reason: 'account_frozen' }),
    zhLocale.commerce.renewal.accountFrozen
  );

  const modalSrc = read('src/views/commerce/components/shop-redemption-modal.vue');
  assert.match(modalSrc, /isVpnAccountFrozenBlocked/);
  assert.match(modalSrc, /props\.vpnQuote\?\.reason === 'account_frozen' \|\| props\.redeemErrorCode === 48246/);
  assert.match(modalSrc, /t\('commerce\.renewal\.accountFrozen'\)/);

  const shopSrc = read('src/views/commerce/shop.vue');
  assert.match(shopSrc, /48246:\s*t\('commerce\.renewal\.accountFrozen'\)/);
  assert.match(shopSrc, /redeemErrorCode\.value !== 48246/);
  const matches48246 = shopSrc.match(/error\.code === 48246/g) ?? [];
  assert.equal(matches48246.length, 2, 'submit 与 submitDirectCheckout 均应显式拦截 48246');
});

test('FE-03: my-subscriptions 渲染 admin_account_deleted 终止提示并禁用取链/取消，48247 刷新并展示双语提示', async () => {
  const flush = () => new Promise(resolve => setImmediate(resolve));
  const adminDeletedSub = {
    id: 'sub-admin-deleted',
    versionId: 'v1',
    planName: '标准版',
    quotaBytes: '1073741824',
    state: 'cancelled',
    cancelReason: 'admin_account_deleted',
  };
  const buyerCancelledSub = {
    id: 'sub-buyer-cancelled',
    versionId: 'v1',
    planName: '标准版',
    quotaBytes: '1073741824',
    state: 'cancelled',
    cancelReason: 'buyer_cancelled',
  };

  let listCalls = 0;
  const deletedView = setupMySubscriptionsLifecycle({
    listImpl: async () => {
      listCalls += 1;
      return {
        data: {
          data: {
            records: [adminDeletedSub, buyerCancelledSub],
            total: 2,
            summary: {
              currentPeriod: adminDeletedSub,
              pendingDowngrade: {
                id: 'sub-down',
                versionId: 'v1',
                planName: '基础版',
                quotaBytes: '1073741824',
                state: 'scheduled',
                startsAt: 1900000000,
                orderId: '777001',
              },
            },
          },
        },
      };
    },
    confirmResult: true,
    cancelOrderImpl: async () => {
      throw new MockBladeBusinessError(48247, '原账户已删除');
    },
  });

  try {
    await flush();
    const template = deletedView.descriptor.template?.content ?? '';
    assert.match(template, /isAdminDeletedSubscription\(featured\)/);
    assert.match(template, /isAdminDeletedSubscription\(row\)/);
    assert.match(template, /vpn\.subscription\.adminAccountDeletedHint/);

    assert.equal(deletedView.state.isAdminDeletedSubscription(adminDeletedSub), true);
    assert.equal(deletedView.state.isAdminDeletedSubscription(buyerCancelledSub), false);
    assert.equal(deletedView.state.canGetLink(adminDeletedSub), false);
    assert.equal(deletedView.state.canResetLink(adminDeletedSub), false);

    // 取消降档遭遇 48247 时展示 errors.48247 并触发列表刷新
    const callsBeforeCancel = listCalls;
    await deletedView.state.handleCancelPendingDowngrade(deletedView.state.summary.value.pendingDowngrade);
    await flush();
    assert.equal(deletedView.feedbackCalls.error[0], zhLocale.errors['48247']);
    assert.ok(listCalls > callsBeforeCancel, '48247 后应刷新订阅列表');
  } finally {
    deletedView.stop();
  }
});

test('FE-03: Commerce 我的订单/详情抽屉及阻塞文案对 48247 与 admin_account_deleted 准确反馈并刷新', () => {
  const money = evaluateTs('src/views/commerce/money.ts', {
    '@/utils/money': evaluateTs('src/utils/money.ts'),
  });
  const presentation = evaluateTs('src/views/commerce/selfServicePresentation.ts', {
    dayjs: () => ({ isValid: () => true, format: () => '2026-12-16 12:00:00' }),
    '@/lang': zhI18n,
    './money': money,
  });
  assert.equal(presentation.vpnCancelBlockedReasonText('account_deleted'), zhLocale.errors['48247']);
  assert.equal(presentation.vpnCancelBlockedReasonText('admin_account_deleted'), zhLocale.errors['48247']);

  const ordersListSrc = read('src/views/commerce/components/orders-list.vue');
  assert.match(ordersListSrc, /businessError\?\.code === 48247[\s\S]*t\('errors\.48247'\)/);
  assert.match(ordersListSrc, /catch[\s\S]*await load\(\)/);

  const drawerSrc = read('src/views/commerce/components/order-detail-drawer.vue');
  assert.match(drawerSrc, /businessError\?\.code === 48247[\s\S]*t\('errors\.48247'\)/);
  assert.match(drawerSrc, /catch[\s\S]*await loadDetail\(order\.id\)/);
});

test('FE-FIX #1: 漂移账户冻结/解冻/仅改配额不劫持为改到期，仅纯保存或显式勾选才对齐', async () => {
  const stateCalls = [];
  const updateCalls = [];
  const activeDrifted = {
    id: 'acc-drift-active',
    username: 'drift_active',
    ownerUserId: '10',
    remoteState: 'available',
    frozen: false,
    snapshot: { status: 'active', usedBytes: '0', quotaBytes: '10737418240', expiresAt: 1900000000 },
    subscription: { id: 'sub-1', versionId: 'v1', planName: '专业版', versionNo: 1, quotaBytes: '10737418240', state: 'active' },
    lifecycle: {
      hasActiveSubscription: true,
      activeSubscriptionCount: 1,
      pendingRenewalCount: 0,
      hasScheduledDowngrade: false,
      localServiceExpiresAt: 1950000000,
      currentCycleExpiresAt: 1900000000,
      expiryDrifted: true,
      hasInFlightBlock: false,
    },
  };
  const frozenDrifted = {
    ...activeDrifted,
    id: 'acc-drift-frozen',
    username: 'drift_frozen',
    frozen: true,
    freezeReason: '风控冻结',
    snapshot: { status: 'disabled', usedBytes: '0', quotaBytes: '10737418240', expiresAt: 1900000000 },
  };
  const accMap = new Map([
    [activeDrifted.id, activeDrifted],
    [frozenDrifted.id, frozenDrifted],
  ]);

  const { state, descriptor, stop } = setupAccountManagement({
    getAccountImpl: async id => ({ data: { data: accMap.get(id) } }),
    changeAccountImpl: async (action, payload) => {
      stateCalls.push({ action, payload });
      return { data: { data: { id: 'op-state', accountId: payload.accountId, action, state: 'configured', xrayState: 'unverified', updatedAt: '' } } };
    },
    updateAccountImpl: async payload => {
      updateCalls.push(payload);
      return { data: { data: { id: 'op-update', accountId: payload.accountId, action: 'update', state: 'configured', xrayState: 'unverified', updatedAt: '' } } };
    },
  });

  try {
    const template = descriptor.template?.content ?? '';
    assert.match(template, /showAlignDriftedExpiryOption/);
    assert.match(template, /alignDriftedExpiryCheckbox/);

    // 1. 漂移账户直接点保存（无其他变更）：isPureDriftAlign=true -> update 带 localServiceExpiresAt
    await state.open('edit', activeDrifted);
    assert.equal(state.alignDriftedExpiry.value, false);
    assert.equal(state.isPureDriftAlign.value, true);
    assert.equal(state.needsDriftAlign.value, true);
    assert.equal(state.showAlignDriftedExpiryOption.value, false);
    assert.equal(state.isPureStateEdit.value, false);
    await state.submit();
    assert.equal(updateCalls.length, 1);
    assert.equal(updateCalls[0].expiresAt, 1950000000);
    assert.equal(updateCalls[0].quotaBytes, undefined);
    assert.equal(updateCalls[0].enabled, undefined);

    // 2. 漂移账户仅拨动冻结开关：isPureDriftAlign=false, needsDriftAlign=false -> POST /manage/state
    await state.open('edit', activeDrifted);
    state.targetEnabled.value = false;
    assert.equal(state.isPureDriftAlign.value, false);
    assert.equal(state.needsDriftAlign.value, false);
    assert.equal(state.isPureStateEdit.value, true);
    assert.equal(state.showAlignDriftedExpiryOption.value, false);
    await state.submit();
    assert.equal(stateCalls.length, 1);
    assert.equal(stateCalls[0].action, 'state');
    assert.equal(stateCalls[0].payload.enabled, false);
    assert.equal(stateCalls[0].payload.expiresAt, undefined);

    // 3. 漂移账户仅改配额（未勾选对齐）：update 仅传 quotaBytes，不带 expiresAt
    await state.open('edit', activeDrifted);
    state.quota.value = '21474836480';
    assert.equal(state.isPureDriftAlign.value, false);
    assert.equal(state.needsDriftAlign.value, false);
    assert.equal(state.showAlignDriftedExpiryOption.value, true);
    await state.submit();
    assert.equal(updateCalls.length, 2);
    assert.equal(updateCalls[1].quotaBytes, '21474836480');
    assert.equal(updateCalls[1].expiresAt, undefined);

    // 4. 漂移账户改配额且显式勾选 alignDriftedExpiry：同时传 quotaBytes 与 expiresAt；切冻结或手动改 expiry 时重置
    await state.open('edit', activeDrifted);
    state.quota.value = '21474836480';
    state.alignDriftedExpiry.value = true;
    assert.equal(state.needsDriftAlign.value, true);
    state.targetEnabled.value = false;
    assert.equal(state.alignDriftedExpiry.value, false);
    assert.equal(state.needsDriftAlign.value, false);
    state.targetEnabled.value = true;
    state.alignDriftedExpiry.value = true;
    state.expiry.value = new Date(1960000000 * 1000);
    assert.equal(state.alignDriftedExpiry.value, false);

    await state.open('edit', activeDrifted);
    state.quota.value = '21474836480';
    state.alignDriftedExpiry.value = true;
    await state.submit();
    assert.equal(updateCalls.length, 3);
    assert.equal(updateCalls[2].quotaBytes, '21474836480');
    assert.equal(updateCalls[2].expiresAt, 1950000000);

    // 5. 已冻结漂移账户仅解冻：走 POST /manage/state
    await state.open('edit', frozenDrifted);
    assert.equal(state.targetEnabled.value, false);
    state.targetEnabled.value = true;
    assert.equal(state.isPureDriftAlign.value, false);
    assert.equal(state.needsDriftAlign.value, false);
    assert.equal(state.isPureStateEdit.value, true);
    await state.submit();
    assert.equal(stateCalls.length, 2);
    assert.equal(stateCalls[1].action, 'state');
    assert.equal(stateCalls[1].payload.enabled, true);
  } finally {
    stop();
  }
});

test('FE-FIX #5: vpn-quota-input.vue 声明 disabled prop 并联动 useFormDisabled 禁用全套控件', () => {
  const source = read('src/views/vpn/components/vpn-quota-input.vue');
  const { descriptor } = parse(source);
  const template = descriptor.template?.content ?? '';
  const script = descriptor.scriptSetup?.content ?? '';

  assert.match(script, /defineProps<\{[^}]*disabled\?:\s*boolean/);
  assert.match(template, /<el-input[\s\S]*?:disabled="disabled \|\| unlimited"/);
  assert.match(template, /<el-select[\s\S]*?:disabled="disabled \|\| unlimited"/);
  assert.match(template, /<el-checkbox[\s\S]*?:disabled="disabled"/);
  assert.match(template, /<el-button[\s\S]*?:disabled="disabled \|\| unlimited"/);

  const output = ts.transpileModule(script, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
    },
  }).outputText;

  const runQuotaInput = ({ propDisabled, formDisabled }) => {
    const modelRef = vue.ref('1073741824');
    const deps = {
      vue,
      'vue-i18n': { useI18n: () => zhI18n },
      'element-plus': { useFormDisabled: () => vue.ref(formDisabled) },
    };
    const scope = vue.effectScope();
    const state = scope.run(() =>
      vm.runInNewContext(
        `${output}
        ({ disabled, applyPreset, presets, model, error })`,
        {
          exports: {},
          require: name => {
            assert.ok(name in deps, `Unexpected dependency ${name}`);
            return deps[name];
          },
          defineModel: () => modelRef,
          defineProps: () => ({ allowUnlimited: true, disabled: propDisabled }),
          BigInt,
          Error,
        }
      )
    );
    return { state, stop: () => scope.stop() };
  };

  const propLocked = runQuotaInput({ propDisabled: true, formDisabled: false });
  try {
    assert.equal(propLocked.state.disabled.value, true);
    propLocked.state.applyPreset(propLocked.state.presets[0]);
    assert.equal(propLocked.state.model.value, '1073741824');
    assert.equal(propLocked.state.error.value, '');
  } finally {
    propLocked.stop();
  }

  const formLocked = runQuotaInput({ propDisabled: false, formDisabled: true });
  try {
    assert.equal(formLocked.state.disabled.value, true);
  } finally {
    formLocked.stop();
  }

  const unlocked = runQuotaInput({ propDisabled: false, formDisabled: false });
  try {
    assert.equal(unlocked.state.disabled.value, false);
    unlocked.state.applyPreset(unlocked.state.presets[0]);
    assert.equal(unlocked.state.model.value, unlocked.state.presets[0].bytes);
  } finally {
    unlocked.stop();
  }
});

test('FE-FIX #7.1/#7.2/#7.3/#7.4: 幽灵账户边界、operation_pending 操作记录通知、freezeReason 回填与去重提示', async () => {
  // 1. account-workspace: 幽灵历史订阅（expired/cancelled/superseded）不误拉进强删确认；operation_pending 直达操作记录
  const deletedPlain = [];
  const ghostHistorySubWorkspace = setupAccountWorkspace({
    permission: { 'vpn:account:view': true, 'vpn:account:delete': true, 'vpn:account:operations': true },
    confirmResult: true,
    getAccountImpl: async id => ({
      data: {
        data: {
          id,
          username: 'ghost_old_sub',
          ownerUserId: 'u-1',
          remoteState: 'missing',
          subscription: { id: 'sub-old', versionId: 'v1', planName: '月度版', quotaBytes: '1073741824', state: 'expired' },
        },
      },
    }),
    deleteImpl: async (id, force) => {
      deletedPlain.push({ id, force });
      return { data: { data: { accountId: id, deleted: true, remoteStatus: 'missing', ghostCleaned: true } } };
    },
  });
  try {
    await ghostHistorySubWorkspace.state.handleDelete({ id: 'acc-ghost-expired', username: 'ghost_old_sub', ownerUserId: 'u-1', remoteState: 'missing' });
    assert.equal(ghostHistorySubWorkspace.state.forceDeleteOpen.value, false);
    assert.equal(ghostHistorySubWorkspace.confirmCalls.length, 1);
    assert.deepEqual(deletedPlain, [{ id: 'acc-ghost-expired', force: false }]);
  } finally {
    ghostHistorySubWorkspace.stop();
  }

  // lifecycle 缺失但 subscription.state 处于生效态时仍需强删确认
  const ghostActiveSubWorkspace = setupAccountWorkspace({
    permission: { 'vpn:account:view': true, 'vpn:account:delete': true },
    getAccountImpl: async id => ({
      data: {
        data: {
          id,
          username: 'ghost_active_sub',
          ownerUserId: 'u-2',
          remoteState: 'missing',
          subscription: { id: 'sub-active', versionId: 'v1', planName: '年度版', quotaBytes: '1073741824', state: 'active' },
        },
      },
    }),
  });
  try {
    await ghostActiveSubWorkspace.state.handleDelete({ id: 'acc-ghost-active', username: 'ghost_active_sub', ownerUserId: 'u-2', remoteState: 'missing' });
    assert.equal(ghostActiveSubWorkspace.state.forceDeleteOpen.value, true);
  } finally {
    ghostActiveSubWorkspace.stop();
  }

  // #7.2: operation_pending 且有操作记录权限时使用 notifyAction(duration: 0, type: 'warning') 并可直达 showHistory
  const pendingNotifyWorkspace = setupAccountWorkspace({
    permission: { 'vpn:account:view': true, 'vpn:account:delete': true, 'vpn:account:operations': true },
    getAccountImpl: async id => ({
      data: {
        data: {
          id,
          username: 'pending_acc',
          ownerUserId: 'u-3',
          remoteState: 'available',
          lifecycle: { hasInFlightBlock: true, inFlightBlockCode: 'operation_pending' },
        },
      },
    }),
  });
  try {
    await pendingNotifyWorkspace.state.handleDelete({ id: 'acc-op-pending', username: 'pending_acc', ownerUserId: 'u-3', remoteState: 'available' });
    assert.equal(pendingNotifyWorkspace.feedbackCalls.error.length, 0);
    assert.equal(pendingNotifyWorkspace.feedbackCalls.notify.length, 1);
    const notice = pendingNotifyWorkspace.feedbackCalls.notify[0];
    assert.equal(notice.type, 'warning');
    assert.equal(notice.duration, 0);
    assert.equal(notice.actions.length, 1);
    assert.equal(notice.actions[0].label, zhLocale.vpn.accountManagement.viewHistory);
    await notice.actions[0].onClick();
    assert.equal(pendingNotifyWorkspace.managementCalls.showHistoryCount, 1);
  } finally {
    pendingNotifyWorkspace.stop();
  }

  // 2. account-management: #7.1 幽灵账户禁用控件且 valid=false；#7.3 回填 freezeReason 且不脏；#7.4 去重提示
  const ghostDetail = {
    id: 'acc-missing-1',
    username: 'ghost_edit',
    ownerUserId: 'u-4',
    remoteState: 'missing',
    frozen: false,
    subscription: { id: 'sub-1', versionId: 'v1', planName: '标准版', quotaBytes: '1073741824', state: 'active' },
    lifecycle: {
      hasActiveSubscription: true,
      activeSubscriptionCount: 1,
      pendingRenewalCount: 0,
      hasScheduledDowngrade: false,
      localServiceExpiresAt: 1950000000,
      currentCycleExpiresAt: 1900000000,
      expiryDrifted: true,
      hasInFlightBlock: false,
    },
  };
  const frozenWithReason = {
    id: 'acc-frozen-reason',
    username: 'frozen_acc',
    ownerUserId: 'u-5',
    remoteState: 'available',
    frozen: true,
    freezeReason: '违规共享订阅链接',
    snapshot: { status: 'disabled', usedBytes: '0', quotaBytes: '1073741824', expiresAt: 1950000000 },
  };
  const detailMap = new Map([
    [ghostDetail.id, ghostDetail],
    [frozenWithReason.id, frozenWithReason],
  ]);

  const mgmt = setupAccountManagement({
    getAccountImpl: async id => ({ data: { data: detailMap.get(id) } }),
  });
  try {
    const template = mgmt.descriptor.template?.content ?? '';
    assert.match(template, /remoteMissingEditHint/);
    assert.match(template, /<el-switch[\s\S]*?:disabled="isRemoteMissing"/);
    assert.match(template, /<el-input[\s\S]*?:disabled="isRemoteMissing"/);
    assert.match(template, /<vpn-quota-input[\s\S]*?:disabled="isRemoteMissing \|\| hasInFlightBlock \|\| resettingUsage"/);
    assert.match(template, /<el-date-picker[\s\S]*?:disabled="isRemoteMissing \|\| hasInFlightBlock"/);

    // #7.4 subscriptionManagedLimitHint 在 .edit-hints-stack 中仅出现一次
    const hintMatches = template.match(/subscriptionManagedLimitHint/g) ?? [];
    assert.equal(hintMatches.length, 1);

    // #7.1 remoteState === 'missing' 时 valid 为 false，resetUsageDisabled 为 true，仅底部删除可用
    await mgmt.state.open('edit', ghostDetail);
    assert.equal(mgmt.state.isRemoteMissing.value, true);
    assert.equal(mgmt.state.isPureDriftAlign.value, false);
    assert.equal(mgmt.state.needsDriftAlign.value, false);
    assert.equal(mgmt.state.valid.value, false);
    assert.equal(mgmt.state.resetUsageDisabled.value, true);
    assert.equal(mgmt.state.showSubscriptionManagedHint.value, true);

    // #7.3 已冻结账户回填原 freezeReason 且 markClean 后不视为脏表单
    await mgmt.state.open('edit', frozenWithReason);
    assert.equal(mgmt.state.targetEnabled.value, false);
    assert.equal(mgmt.state.reason.value, '违规共享订阅链接');
    assert.equal(mgmt.state.editorDirty.value, false);
  } finally {
    mgmt.stop();
  }
});
