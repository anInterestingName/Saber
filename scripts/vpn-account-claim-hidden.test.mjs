import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as vue from 'vue';
import { parse } from '@vue/compiler-sfc';

const evaluateTs = (file, imports = {}, globals = {}) => {
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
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
    Map,
    Set,
    Promise,
    ...globals,
  });
  return mod.exports;
};

const loadLocaleObject = entryFile => {
  const cache = new Map();
  const loadSync = target => {
    const abs = path.resolve(target);
    if (cache.has(abs)) return cache.get(abs);
    const code = fs.readFileSync(abs, 'utf8');
    const out = ts.transpileModule(code, {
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
        throw new Error(`Unexpected locale dependency: ${spec}`);
      },
    });
    cache.set(abs, mod.exports);
    return mod.exports;
  };
  const loaded = loadSync(entryFile);
  return loaded.default ?? loaded;
};

const setupAccountWorkspace = permission => {
  const descriptor = parse(
    fs.readFileSync('src/views/vpn/components/account-workspace.vue', 'utf8')
  ).descriptor;
  const output = ts.transpileModule(descriptor.scriptSetup.content, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
    },
  }).outputText;

  const openCalls = [];
  const deps = {
    '@element-plus/icons-vue': { Plus: {}, Tickets: {} },
    vue: {
      ...vue,
      withDefaults: (propsDef, defaults) => ({ propsDef, defaults }),
      defineProps: () => ({}),
    },
    'vue-i18n': { useI18n: () => ({ t: key => key, te: () => false }) },
    '@/axios': { BladeBusinessError: class extends Error {} },
    '@/api/vpn/accounts': {
      getAccount: async id => ({ data: { data: { id, username: 'u1', ownerUserId: '1', remoteState: 'available' } } }),
    },
    '@/api/vpn/account-management': {
      deleteAccount: async () => ({ data: { data: {} } }),
      revokeAccountSubscription: async () => ({ data: { data: {} } }),
    },
    '@/components/app-dialog/main.vue': { default: {} },
    '@/components/detail-section/main.vue': { default: {} },
    '@/components/field-value/main.vue': { default: {} },
    '@/components/inline-hint/main.vue': { default: {} },
    '@/components/status-tag/main.vue': { default: {} },
    '@/store/user': { useUserStore: () => ({ permission }) },
    '@/utils/feedback': {
      confirmAction: async () => false,
      showErrorMessage: () => {},
      showSuccessMessage: () => {},
    },
    '../accountPresentation': {
      dateText: () => '—',
      matchesVpnBackendMessage: () => false,
    },
    './account-management.vue': { default: {} },
    './account-records.vue': { default: {} },
  };

  const scope = vue.effectScope();
  const state = scope.run(() =>
    vm.runInNewContext(
      `${output}
      management.value = { open: (...args) => __openCalls.push(args) };
      ({ canView, canCreate, canChangeState, canChangeQuota, canChangeExpiry, canReadOperations, rowActionItems, handleRowAction })`,
      {
        exports: {},
        require: name => {
          assert.ok(name in deps, `Unexpected dependency ${name}`);
          return deps[name];
        },
        AbortController,
        Boolean,
        Error,
        Object,
        Array,
        withDefaults: (propsDef, defaults) => ({ propsDef, defaults }),
        defineProps: () => ({}),
        __openCalls: openCalls,
      }
    )
  );
  return { state, openCalls, stop: () => scope.stop() };
};

test('M1: account-workspace.vue 彻底隐藏存量认领入口并保留既有账户管理操作', () => {
  const source = fs.readFileSync('src/views/vpn/components/account-workspace.vue', 'utf8');
  const { descriptor } = parse(source);
  const template = descriptor.template?.content ?? '';
  const script = descriptor.scriptSetup?.content ?? '';

  // 认领 UI、权限判断与绑定方法均已移除
  for (const forbidden of [
    'vpn:account:bind',
    'canBind',
    'claimButton',
    'claimTitle',
    'claimStep',
    'bindOpen',
    'bindLoading',
    'openBinding',
    'loadPreview',
    'confirmBinding',
    'resetBinding',
    'previewAccount',
    'bindAccount',
  ]) {
    assert.equal(template.includes(forbidden), false, `template 不应包含 ${forbidden}`);
    assert.equal(script.includes(forbidden), false, `script 不应包含 ${forbidden}`);
  }
  assert.equal(template.includes('<el-dialog'), false, 'template 不应直接使用裸 <el-dialog>');

  // 既有账户记录、创建、统一编辑及操作记录入口保留
  for (const required of [
    'account-records',
    'account-management',
    'vpn.accountWorkspace.historyButton',
    'vpn.accountWorkspace.createButton',
    'vpn.accountWorkspace.editButton',
    'vpn.accountWorkspace.revokeButton',
    'vpn.accountWorkspace.deleteButton',
  ]) {
    assert.equal(template.includes(required), true, `template 应保留 ${required}`);
  }

  // 仅持有 vpn:account:bind 时不授予任何操作权限
  const bindOnly = setupAccountWorkspace({ 'vpn:account:bind': true });
  try {
    assert.equal(bindOnly.state.canView.value, false);
    assert.equal(bindOnly.state.canCreate.value, false);
    assert.equal(bindOnly.state.canChangeState.value, false);
    assert.equal(bindOnly.state.canChangeQuota.value, false);
    assert.equal(bindOnly.state.canChangeExpiry.value, false);
    assert.equal(bindOnly.state.canReadOperations.value, false);
    assert.deepEqual(
      Array.from(
        bindOnly.state.rowActionItems({
          id: '1',
          username: 'u1',
          ownerUserId: '1',
          remoteState: 'available',
        })
      ),
      []
    );
  } finally {
    bindOnly.stop();
  }

  // 既有账户管理权限与行操作分派正常
  const operator = setupAccountWorkspace({
    'vpn:account:view': true,
    'vpn:account:create': true,
    'vpn:account:state': true,
    'vpn:account:quota': true,
    'vpn:account:expiry': true,
    'vpn:account:operations': true,
  });
  try {
    const manualAccount = { id: '1', username: 'u1', ownerUserId: '1', remoteState: 'available' };
    const subAccount = { ...manualAccount, id: '2', subscription: { id: 's1' } };
    assert.deepEqual(
      Array.from(operator.state.rowActionItems(manualAccount), item => item.key),
      ['edit', 'revoke']
    );
    assert.deepEqual(
      Array.from(operator.state.rowActionItems(subAccount), item => item.key),
      ['edit', 'revoke']
    );
    operator.state.handleRowAction('edit', subAccount);
    assert.equal(operator.openCalls.length, 1);
    assert.deepEqual(Array.from(operator.openCalls[0]), ['edit', subAccount]);
  } finally {
    operator.stop();
  }
});

test('M1: accounts.ts 保留历史导出并标记 @deprecated，语言包清理死 key 且保持中英一致', () => {
  const apiSource = fs.readFileSync('src/api/vpn/accounts.ts', 'utf8');
  assert.match(apiSource, /@deprecated[\s\S]*export const previewAccount/);
  assert.match(apiSource, /@deprecated[\s\S]*export const bindAccount/);

  const apiMod = evaluateTs('src/api/vpn/accounts.ts', {
    '@/axios': { __esModule: true, default: async () => ({ data: { data: {} } }) },
  });
  assert.equal(typeof apiMod.previewAccount, 'function');
  assert.equal(typeof apiMod.bindAccount, 'function');

  const zh = loadLocaleObject('src/lang/locales/zh-cn/vpn.ts');
  const en = loadLocaleObject('src/lang/locales/en/vpn.ts');

  const activeWorkspaceKeys = [
    'operationDenied',
    'historyButton',
    'createButton',
    'editButton',
    'stateButton',
    'quotaButton',
    'expiryButton',
    'revokeButton',
    'revokeConfirmTitle',
    'revokeConfirmMessage',
    'revokeConfirmButton',
    'revokeSuccess',
    'revokeFailed',
    'deleteButton',
    'deleteBlockedTitle',
    'deleteConfirmTitle',
    'deleteConfirmMessage',
    'deleteConfirmButton',
    'deleteSuccess',
    'deleteGhostSuccess',
    'deleteFailed',
    'forceDeleteTitle',
    'forceDeleteSubtitle',
    'forceDeleteFreezeTip',
    'forceDeletePlanLabel',
    'forceDeleteExpiryLabel',
    'forceDeleteRenewalsLabel',
    'forceDeleteDowngradeLabel',
    'forceDeleteRiskTitle',
    'forceDeleteRiskRemote',
    'forceDeleteRiskSubscriptions',
    'forceDeleteRiskNoRefund',
    'forceDeleteConfirmInputLabel',
    'forceDeleteConfirmInputPlaceholder',
    'forceDeleteConfirmMismatch',
    'forceDeleteConfirmButton',
    'forceDeleteSuccess',
    'inFlightOperationHint',
    'inFlightCommerceHint',
    'inFlightSubscriptionHint',
  ];
  assert.deepEqual(Object.keys(zh.vpn.accountWorkspace).sort(), [...activeWorkspaceKeys].sort());
  assert.deepEqual(Object.keys(en.vpn.accountWorkspace).sort(), [...activeWorkspaceKeys].sort());
  assert.equal(typeof zh.vpn.optionSelect.noClaimableAccounts, 'string');
  assert.equal(typeof en.vpn.optionSelect.noClaimableAccounts, 'string');
});
