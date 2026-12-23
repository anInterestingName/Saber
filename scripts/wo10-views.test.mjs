// 隔离网络与 DOM，验证 WO-10 (M19, M22, M23) 的顶栏菜单、实时通知修订与菜单表单行为。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';
import ts from 'typescript';
import * as vue from 'vue';
import { parse } from '@vue/compiler-sfc';
import { createPinia, defineStore } from 'pinia';

const evaluateTs = (file, imports = {}, globals = {}) => {
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, {
    exports,
    require: name => {
      assert.ok(name in imports, `Unexpected dependency ${name}`);
      return imports[name];
    },
    Error,
    Date,
    JSON,
    Map,
    Set,
    Math,
    Promise,
    Object,
    Array,
    Number,
    String,
    Boolean,
    setTimeout,
    clearTimeout,
    ...globals,
  });
  return exports;
};

const evaluateSfc = (file, imports = {}, globals = {}) => {
  const descriptor = parse(fs.readFileSync(file, 'utf8')).descriptor;
  const code = ts.transpileModule(descriptor.scriptSetup.content, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  return { code, template: descriptor.template?.content ?? '' };
};

test('WO-10 M19: topmenu.vue 移除 __reload__ 哨兵，改用 GetMenu(..., { force: true }) 且先成功提示再独立同步导航', async () => {
  const { code } = evaluateSfc('src/views/system/topmenu.vue');
  assert.equal(code.includes('__reload__'), false);

  const messages = [];
  const getMenuCalls = [];
  let topMenuShouldFail = false;

  const usePagedList = evaluateTs('src/composables/usePagedList.ts', { vue }).usePagedList;
  const useRemoteDetail = evaluateTs('src/composables/useRemoteDetail.ts', { vue }).useRemoteDetail;
  const useFormDirty = evaluateTs('src/composables/useFormDirty.ts', { vue }).useFormDirty;
  const useTableSelection = evaluateTs('src/composables/useTableSelection.ts', { vue }).useTableSelection;

  const userStore = vue.reactive({
    activeTopMenuId: 'tm-1',
    menuAll: [],
    permission: {
      topmenu_view: true,
      topmenu_add: true,
      topmenu_edit: true,
      topmenu_delete: true,
      topmenu_setting: true,
    },
    GetTopMenu: async () => {
      if (topMenuShouldFail) throw new Error('topmenu sync failed');
      return [];
    },
    GetMenu: async (id, options) => {
      getMenuCalls.push({ id, options });
      return [];
    },
  });

  const extractMessage = arg => (typeof arg === 'string' ? arg : arg?.message);
  const elementPlusStub = {
    ElForm: {},
    ElMessage: {
      success: msg => messages.push(['success', extractMessage(msg)]),
      warning: msg => messages.push(['warning', extractMessage(msg)]),
      error: msg => messages.push(['error', extractMessage(msg)]),
    },
    ElMessageBox: { confirm: async () => true },
  };
  const feedback = evaluateTs('src/utils/feedback.ts', {
    vue,
    'element-plus': elementPlusStub,
    '@/lang': { t: k => k },
  });

  const deps = {
    vue: { ...vue, onMounted() {}, onBeforeUnmount() {} },
    'vue-i18n': { useI18n: () => ({ t: k => k }) },
    'vue-router': {
      useRouter: () => ({
        $dynamicRouter: { formatRoutes() {} },
      }),
    },
    '@element-plus/icons-vue': { Delete: {}, Plus: {}, Refresh: {}, Setting: {} },
    'element-plus': elementPlusStub,
    '@/components/app-dialog/main.vue': { default: {} },
    '@/components/page-container/main.vue': { default: {} },
    '@/components/search-panel/main.vue': { default: {} },
    '@/components/list-panel/main.vue': { default: {} },
    '@/components/list-pagination/main.vue': { default: {} },
    '@/components/row-actions/main.vue': { default: {} },
    '@/components/tree-check-panel/main.vue': { default: {} },
    '@/components/icon-select/main.vue': { default: {} },
    '@/components/detail-section/main.vue': { default: {} },
    '@/components/field-value/main.vue': { default: {} },
    '@/composables/useCrudPermission': {
      useCrudPermission: () => ({
        view: vue.ref(true),
        add: vue.ref(true),
        edit: vue.ref(true),
        delete: vue.ref(true),
      }),
    },
    '@/composables/useFormDirty': { useFormDirty },
    '@/composables/usePagedList': { usePagedList },
    '@/composables/useRemoteDetail': { useRemoteDetail },
    '@/composables/useTableSelection': { useTableSelection },
    '@/store/user': { useUserStore: () => userStore },
    '@/utils/feedback': feedback,
    '@/utils/permission': { hasActionPermission: () => true },
    '@/api/system/topmenu': {
      getList: async () => ({ data: { data: { records: [], total: 0 } } }),
      getDetail: async id => ({ data: { data: { id, name: 'N1', code: 'C1', sort: 1 } } }),
      add: async () => ({}),
      update: async () => ({}),
      remove: async () => ({}),
      grant: async () => ({}),
      grantTree: async () => ({ data: { data: { menu: [] } } }),
      getGrantKeys: async () => ({ data: { data: { menu: [] } } }),
    },
  };

  const scope = vue.effectScope();
  const state = scope.run(() =>
    vm.runInNewContext(
      `${code}\n({ formRef, dialogVisible, form, grantVisible, grantTargetIds, grantKeys, handleSubmit, confirmDelete, commitSortChange, submitGrant })`,
      {
        exports: {},
        require: name => {
          assert.ok(name in deps, `Unexpected dependency ${name}`);
          return deps[name];
        },
        Error,
        Set,
        Map,
        Promise,
        setTimeout,
        clearTimeout,
      }
    )
  );

  // 1. 正常路径使用 GetMenu(activeId, { force: true })
  state.formRef.value = { validate: async () => true, clearValidate() {} };
  state.form.value = { name: 'Top', code: 'top', source: 'Menu', sort: 1 };
  await state.handleSubmit();
  assert.deepEqual(JSON.parse(JSON.stringify(getMenuCalls.at(-1))), {
    id: 'tm-1',
    options: { force: true },
  });
  assert.deepEqual(messages.at(-1), ['success', 'system.common.operationSuccess']);

  // 2. 导航同步失败时不覆盖写成功提示，排序不误报 sortSaveFailed
  topMenuShouldFail = true;
  messages.length = 0;
  await state.commitSortChange({ id: 'tm-1', name: 'N1', code: 'C1', sort: 1 }, 5);
  assert.deepEqual(messages, [
    ['success', 'system.topmenu.sortUpdated'],
    ['warning', 'system.topmenu.navRefreshFailed'],
  ]);

  messages.length = 0;
  await state.confirmDelete('tm-2', 'Group2');
  assert.deepEqual(messages, [
    ['success', 'system.common.operationSuccess'],
    ['warning', 'system.topmenu.navRefreshFailed'],
  ]);

  messages.length = 0;
  state.grantTargetIds.value = ['tm-1'];
  state.grantKeys.value = ['m1'];
  await state.submitGrant();
  assert.deepEqual(messages, [
    ['success', 'system.topmenu.grantSaved'],
    ['warning', 'system.topmenu.navRefreshFailed'],
  ]);

  scope.stop();
});

test('WO-10 M22: noticeRealtime 拆分 noticeRevision，notice.vue 不因重连或站内信事件误弹横幅', async () => {
  let frameHandler;
  const inbox = {
    start() {},
    fetchSummary: async () => {},
    handleRealtimeMessage() {},
    handleRealtimeResolved() {},
  };
  const coreRealtimeExports = {};
  vm.runInNewContext(
    ts.transpileModule(
      fs
        .readFileSync('src/store/realtime.ts', 'utf8')
        .replaceAll('import.meta.env.VITE_APP_NOTICE_SSE', "'true'"),
      { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }
    ).outputText,
    {
      exports: coreRealtimeExports,
      require: name => {
        const deps = {
          vue,
          pinia: { defineStore },
          '@/axios': {
            BladeBusinessError: class extends Error {},
            notifySessionExpired: async () => {},
          },
          '@/api/realtime': {
            openRealtimeStream: async () => ({
              data: new ReadableStream({ start() {} }),
              headers: { 'content-type': 'text/event-stream' },
            }),
          },
          '@/lang': { t: k => k },
          '@/store/inbox': { useInboxStore: () => inbox },
          '@/utils/noticeStream': {
            consumeNoticeFrames: async (_stream, _signal, onFrame) => {
              frameHandler = onFrame;
              await new Promise(() => {});
            },
            noticeRetryDelay: () => 1000,
            REALTIME_HIDDEN_GRACE_MS: 60000,
            REALTIME_IDLE_TIMEOUT_MS: 65000,
            REALTIME_MAX_RETRY_ATTEMPTS: 6,
            REALTIME_PEER_HEARTBEAT_MS: 20000,
            REALTIME_PEER_TTL_MS: 60000,
            shouldResetRealtimeAttempt: () => false,
          },
          '@/utils/session': {
            getAuthSession: () => ({ generation: 'g1', tenantId: '000000', accessToken: 'tok-1' }),
            subscribeAuthSession: () => () => {},
          },
        };
        assert.ok(name in deps, `Unexpected dependency ${name}`);
        return deps[name];
      },
      ReadableStream,
      AbortController,
      Date,
      JSON,
      Set,
      Map,
      Promise,
      setTimeout,
      clearTimeout,
      setInterval: () => 0,
      clearInterval: () => {},
    }
  );
  const realtimeExports = {};
  vm.runInNewContext(
    ts.transpileModule(fs.readFileSync('src/store/noticeRealtime.ts', 'utf8'), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
    }).outputText,
    {
      exports: realtimeExports,
      require: name => {
        if (name === 'pinia') return { defineStore, storeToRefs: vue.toRefs };
        if (name === '@/store/realtime') return coreRealtimeExports;
        throw new Error(`Unexpected dependency ${name}`);
      },
    }
  );

  const pinia = createPinia();
  const realtime = realtimeExports.useNoticeRealtimeStore(pinia);
  realtime.start();
  await new Promise(resolve => setImmediate(resolve));

  // notice.vue 使用 noticeRevision 初始化 dismissedRevision
  const { code: noticeCode } = evaluateSfc('src/views/desk/notice.vue');
  const usePagedList = evaluateTs('src/composables/usePagedList.ts', { vue }).usePagedList;
  const useRemoteDetail = evaluateTs('src/composables/useRemoteDetail.ts', { vue }).useRemoteDetail;
  const useFormDirty = evaluateTs('src/composables/useFormDirty.ts', { vue }).useFormDirty;
  const useTableSelection = evaluateTs('src/composables/useTableSelection.ts', { vue }).useTableSelection;
  const noticeDeps = {
    vue: { ...vue, onMounted() {} },
    'vue-i18n': { useI18n: () => ({ t: k => k }) },
    '@element-plus/icons-vue': { Check: {}, Delete: {}, Edit: {}, Plus: {}, Refresh: {}, View: {} },
    'element-plus': { ElForm: {}, ElMessage: { success() {}, warning() {}, error() {} }, ElMessageBox: { confirm: async () => true } },
    '@/components/app-dialog/main.vue': { default: {} },
    '@/components/detail-drawer/main.vue': { default: {} },
    '@/components/detail-section/main.vue': { default: {} },
    '@/components/field-value/main.vue': { default: {} },
    '@/components/form-section/main.vue': { default: {} },
    '@/components/page-container/main.vue': { default: {} },
    '@/components/search-panel/main.vue': { default: {} },
    '@/components/list-panel/main.vue': { default: {} },
    '@/components/list-pagination/main.vue': { default: {} },
    '@/components/row-actions/main.vue': { default: {} },
    '@/components/dict-select/main.vue': { default: {} },
    '@/components/dict-tag/main.vue': { default: {} },
    '@/components/inline-hint/main.vue': { default: {} },
    '@/components/status-tag/main.vue': { default: {} },
    '@/utils/feedback': {
      confirmAction: async () => true,
      notifyAction: () => ({ close() {} }),
      showSuccessMessage() {},
      showWarningMessage() {},
    },
    '@/views/desk/components/notice-viewer.vue': { default: {} },
    '@/composables/useCrudPermission': {
      useCrudPermission: () => ({
        add: vue.ref(true),
        view: vue.ref(true),
        edit: vue.ref(true),
        delete: vue.ref(true),
      }),
    },
    '@/composables/useFormDirty': { useFormDirty },
    '@/composables/usePagedList': { usePagedList },
    '@/composables/useRemoteDetail': { useRemoteDetail },
    '@/composables/useTableSelection': { useTableSelection },
    '@/store/noticeRealtime': { useNoticeRealtimeStore: () => realtime },
    '@/api/desk/notice': {
      add: async () => ({}),
      getList: async () => ({ data: { data: { records: [], total: 0 } } }),
      getNotice: async () => ({ data: { data: {} } }),
      getNoticeUnreadSummary: async () => ({ unread_count: 0 }),
      markAllNoticesRead: async () => ({ unread_count: 0, watermark: '' }),
      markNoticeRead: async () => ({ unread_count: 0 }),
      remove: async () => ({}),
      update: async () => ({}),
    },
    '@/utils/noticeHtml': {
      extractNoticeText: () => '',
      hasNoticeHtmlCompatibilityRisk: () => false,
      isNoticeHtmlEmpty: () => true,
      sanitizeNoticeHtml: v => v || '',
    },
  };
  const noticeScope = vue.effectScope();
  const noticeState = noticeScope.run(() =>
    vm.runInNewContext(
      `${noticeCode}\n({ dismissedRevision, showUpdatedBanner, load, refresh })`,
      {
        exports: {},
        require: name => {
          assert.ok(name in noticeDeps, `Unexpected dependency ${name}`);
          return noticeDeps[name];
        },
        JSON,
        Promise,
      }
    )
  );

  // 1. connected 与 inbox.message/inbox.resolved 只递增 revision，不递增 noticeRevision，不误弹横幅
  assert.equal(noticeState.dismissedRevision.value, 0);
  frameHandler({ event: 'connected', data: '{}' });
  frameHandler({
    id: 'f1',
    event: 'inbox.message',
    data: JSON.stringify({
      tenant_id: '000000',
      title: '站内信',
      event_type: 'notice',
      biz_type: 'order',
      biz_id: '1',
    }),
  });
  frameHandler({
    id: 'f2',
    event: 'inbox.resolved',
    data: JSON.stringify({ tenant_id: '000000', biz_type: 'order', biz_id: '1' }),
  });
  assert.equal(realtime.revision, 3);
  assert.equal(realtime.noticeRevision, 0);
  assert.equal(noticeState.showUpdatedBanner.value, false);

  // 2. notice.published 递增 noticeRevision，显示横幅；成功 load()/refresh() 后同步 dismissedRevision
  frameHandler({
    id: 'f3',
    event: 'notice.published',
    data: JSON.stringify({ id: 'n1', tenant_id: '000000', title: '新公告' }),
  });
  assert.equal(realtime.noticeRevision, 1);
  assert.equal(noticeState.showUpdatedBanner.value, true);

  await noticeState.refresh();
  assert.equal(noticeState.dismissedRevision.value, 1);
  assert.equal(noticeState.showUpdatedBanner.value, false);

  realtime.stop();
  noticeScope.stop();
});

test('WO-10 M23: menu.vue 回填根菜单详情时将 parentId === "0" 规范化为 undefined', async () => {
  const { code } = evaluateSfc('src/views/system/menu.vue');
  const usePagedList = evaluateTs('src/composables/usePagedList.ts', { vue }).usePagedList;
  const useTreeList = evaluateTs('src/composables/useTreeList.ts', { vue }).useTreeList;
  const useRemoteDetail = evaluateTs('src/composables/useRemoteDetail.ts', { vue }).useRemoteDetail;
  const useRemoteOptions = evaluateTs('src/composables/useRemoteOptions.ts', { vue }).useRemoteOptions;
  const useFormDirty = evaluateTs('src/composables/useFormDirty.ts', { vue }).useFormDirty;
  const useTableSelection = evaluateTs('src/composables/useTableSelection.ts', { vue }).useTableSelection;

  const menuElementPlusStub = {
    ElForm: {},
    ElMessage: { success() {}, warning() {}, error() {} },
    ElMessageBox: { confirm: async () => true },
  };
  const menuFeedback = evaluateTs('src/utils/feedback.ts', {
    vue,
    'element-plus': menuElementPlusStub,
    '@/lang': { t: k => k },
  });

  let detailPayload = { id: 'm-root', name: 'Root', parentId: '0', category: 1 };
  const deps = {
    vue: { ...vue, onMounted() {} },
    pinia: { storeToRefs: store => ({ isAdmin: vue.ref(Boolean(store.isAdmin)) }) },
    'vue-i18n': { useI18n: () => ({ t: k => k }) },
    '@element-plus/icons-vue': { Plus: {}, Delete: {}, Expand: {}, Fold: {}, Refresh: {} },
    'element-plus': menuElementPlusStub,
    '@/axios': { BladeBusinessError: class extends Error {} },
    '@/store/user': { useUserStore: () => ({ isAdmin: true }) },
    '@/utils/feedback': menuFeedback,
    '@/utils/session': { getAuthSession: () => ({ generation: 'g1', tenantId: '000000' }) },
    '@/components/app-dialog/main.vue': { default: {} },
    '@/components/page-container/main.vue': { default: {} },
    '@/components/search-panel/main.vue': { default: {} },
    '@/components/list-panel/main.vue': { default: {} },
    '@/components/row-actions/main.vue': { default: {} },
    '@/components/dict-select/main.vue': { default: {} },
    '@/components/dict-tag/main.vue': { default: {} },
    '@/components/icon-select/main.vue': { default: {} },
    '@/components/detail-section/main.vue': { default: {} },
    '@/components/field-value/main.vue': { default: {} },
    '@/components/form-section/main.vue': { default: {} },
    '@/components/status-tag/main.vue': { default: {} },
    '@/composables/useCrudPermission': {
      useCrudPermission: () => ({
        view: vue.ref(true),
        add: vue.ref(true),
        edit: vue.ref(true),
        delete: vue.ref(true),
      }),
    },
    '@/composables/useFormDirty': { useFormDirty },
    '@/composables/usePagedList': { usePagedList },
    '@/composables/useTreeList': { useTreeList },
    '@/composables/useRemoteDetail': { useRemoteDetail },
    '@/composables/useRemoteOptions': { useRemoteOptions },
    '@/composables/useTableSelection': { useTableSelection },
    '@/api/system/menuManagement': {
      add: async () => ({}),
      getList: async () => ({ data: { data: [] } }),
      getMenu: async () => ({ data: { data: detailPayload } }),
      getParentOptions: async () => ({ data: { data: [] } }),
      remove: async () => ({}),
      update: async () => ({}),
      MENU_ACTION_KEYS: [],
      MENU_COMPONENT_OPTIONS: [],
    },
  };

  const scope = vue.effectScope();
  const state = scope.run(() =>
    vm.runInNewContext(`${code}\n({ dialogVisible, form, dirty, openDetail })`, {
      exports: {},
      require: name => {
        assert.ok(name in deps, `Unexpected dependency ${name}`);
        return deps[name];
      },
      Error,
      Promise,
    })
  );

  await state.openDetail({ id: 'm-root', name: 'Root' }, 'edit');
  assert.equal(state.form.value.parentId, undefined);
  assert.equal(state.dirty.value, false);

  detailPayload = { id: 'm-child', name: 'Child', parentId: 'm-root', category: 1 };
  await state.openDetail({ id: 'm-child', name: 'Child' }, 'edit');
  assert.equal(state.form.value.parentId, 'm-root');
  scope.stop();
});
