import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { parse } from '@vue/compiler-sfc';
import { createPinia, defineStore } from 'pinia';
import ts from 'typescript';
import * as vue from 'vue';

const transpile = source =>
  ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;

const evaluateTs = (filePath, deps = {}, globals = {}) => {
  const exports = {};
  const source = fs.readFileSync(filePath, 'utf8');
  vm.runInNewContext(transpile(source), {
    exports,
    require: name => {
      assert.ok(name in deps, `Unexpected dependency ${name} in ${filePath}`);
      return deps[name];
    },
    Date,
    JSON,
    Map,
    Math,
    Number,
    Promise,
    Set,
    String,
    Array,
    Object,
    Boolean,
    atob: str => Buffer.from(str, 'base64').toString('utf8'),
    ...globals,
  });
  return exports;
};

const makeJwt = payload => {
  const header = Buffer.from(JSON.stringify({ alg: 'none' })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${header}.${body}.sig`;
};

const mountSfcSetup = (filePath, deps = {}, { props = {}, globals = {}, expose = [] } = {}) => {
  const raw = fs.readFileSync(filePath, 'utf8');
  const parsed = parse(raw, { filename: filePath });
  const scriptSetup = parsed.descriptor.scriptSetup?.content ?? '';
  const emitted = [];
  const scope = vue.effectScope();

  const returnNames = [...expose];
  for (const match of scriptSetup.matchAll(/^(?:const|let|function)\s+([a-zA-Z0-9_$]+)/gm)) {
    returnNames.push(match[1]);
  }
  const uniqueNames = [...new Set(returnNames)];

  const allDeps = {
    vue,
    pinia: { storeToRefs: s => vue.toRefs(s) },
    '@/components/detail-drawer/main.vue': { default: {} },
    '@/components/dict-tag/main.vue': { default: {} },
    '@/components/inline-hint/main.vue': { default: {} },
    '@/components/status-tag/main.vue': { default: {} },
    '@/views/desk/components/notice-viewer.vue': { default: {} },
    '@/components/page-container/main.vue': { default: {} },
    '@/components/search-panel/main.vue': { default: {} },
    '@/components/list-panel/main.vue': { default: {} },
    '@/components/list-pagination/main.vue': { default: {} },
    '@/components/form-dialog/main.vue': { default: {} },
    '@/components/form-section/main.vue': { default: {} },
    '@/components/row-actions/main.vue': { default: {} },
    '@/components/dict-select/main.vue': { default: {} },
    ...deps,
  };

  const wrapped = `${transpile(scriptSetup)}\nreturn ({ ${uniqueNames.join(', ')} });`;
  const state = scope.run(() =>
    vm.runInNewContext(`(function(){${wrapped}})()`, {
      exports: {},
      require: name => {
        assert.ok(name in allDeps, `Unexpected dependency ${name} in ${filePath}`);
        return allDeps[name];
      },
      defineProps: () => props,
      withDefaults: (obj, defaults) => {
        for (const [k, v] of Object.entries(defaults)) {
          if (obj[k] === undefined) obj[k] = v;
        }
        return obj;
      },
      defineEmits: () => (event, ...args) => emitted.push({ event, args }),
      defineOptions: () => {},
      Date,
      JSON,
      Map,
      Math,
      Number,
      Promise,
      Set,
      String,
      Array,
      Object,
      Boolean,
      CustomEvent: class {
        constructor(type) {
          this.type = type;
        }
      },
      window: { dispatchEvent() {} },
      setTimeout,
      clearTimeout,
      ...globals,
    })
  );

  return {
    state,
    emitted,
    dispose: () => scope.stop(),
  };
};

test('MSG-FE-03: inbox & notice API 路径与参数契约严格对齐 desk.proto', async () => {
  const requests = [];
  const requestStub = async config => {
    requests.push(config);
    return {
      data: {
        data: {
          records: [
            {
              id: 'n1',
              title: '公告1',
              category: 1,
              release_time: '2026-12-23',
              content: '<p>ok</p>',
              status: 1,
              create_time: '2026-12-23',
              tenant_id: '000000',
              is_read: false,
            },
          ],
          total: 1,
        },
      },
    };
  };
  requestStub.get = async (url, config) => {
    requests.push({ method: 'get', url, ...config });
    return { data: { data: { ok: true } } };
  };
  requestStub.post = async (url, data, config) => {
    requests.push({ method: 'post', url, data, ...config });
    return { data: { data: { unread_count: 2 } } };
  };

  const inboxApi = evaluateTs('src/api/desk/inbox.ts', { '@/axios': { default: requestStub } });
  const noticeApi = evaluateTs('src/api/desk/notice.ts', { '@/axios': { default: requestStub } });

  const normalize = value => JSON.parse(JSON.stringify(value));

  await inboxApi.syncMyInbox(12, 30, true);
  assert.deepEqual(normalize(requests.at(-1)), {
    method: 'get',
    url: '/blade-desk/inbox/sync',
    params: { after_seq: 12, limit: 30 },
    meta: { silentError: true },
  });

  const listRes = await noticeApi.getList(1, 10, {});
  assert.equal(listRes.data.data.records[0].is_read, false);

  await noticeApi.markNoticeRead('n-42');
  assert.deepEqual(normalize(requests.at(-1)), {
    method: 'post',
    url: '/blade-desk/notice/read',
    data: { notice_id: 'n-42' },
    meta: { silentError: true },
  });

  await noticeApi.markAllNoticesRead();
  assert.deepEqual(normalize(requests.at(-1)), {
    method: 'post',
    url: '/blade-desk/notice/read-all',
    data: {},
    meta: { silentError: false },
  });

  await noticeApi.getNoticeUnreadSummary(true);
  assert.deepEqual(normalize(requests.at(-1)), {
    method: 'get',
    url: '/blade-desk/notice/unread-summary',
    meta: { silentError: true },
  });
});

test('MSG-FE-03: useInboxStore lastSyncSeq 增量合并、full_resync_required 回退与会话切换清零', async () => {
  let activeSession = {
    generation: 'g1',
    tenantId: '000000',
    accessToken: makeJwt({ user_id: 'u100' }),
  };
  let sessionListener;
  const calls = [];
  let syncQueue = [];
  let listResponse = {
    records: [
      {
        id: 'i1',
        recipient_user_id: 'u100',
        event_type: 'PAYMENT_REFUND_PENDING',
        biz_type: 'REFUND',
        biz_id: 'r1',
        title: '待审1',
        summary: '',
        action_url: '',
        action_status: 'OPEN',
        handled_by: '',
        handled_by_name: '',
        handled_at: '',
        handle_result: '',
        is_read: false,
        read_time: '',
        create_time: '2026-12-23T01:00:00Z',
        sync_seq: '10',
      },
    ],
    total: 1,
    current: 1,
    size: 20,
    unread_count: 1,
    open_action_count: 1,
  };

  const inboxMod = evaluateTs('src/store/inbox.ts', {
    vue,
    pinia: { defineStore },
    '@/api/desk/inbox': {
      getMyInboxSummary: async () => {
        calls.push({ api: 'summary' });
        return { unread_count: 0, open_action_count: 0 };
      },
      getNotificationPreferences: async () => ({ records: [] }),
      listMyInbox: async (page, size, query) => {
        calls.push({ api: 'list', page, size, query });
        return listResponse;
      },
      markInboxRead: async () => ({ updated_count: 1, unread_count: 0, open_action_count: 0 }),
      saveNotificationPreference: async () => ({ preference: {} }),
      syncMyInbox: async (afterSeq, limit) => {
        calls.push({ api: 'sync', afterSeq, limit });
        return syncQueue.shift();
      },
    },
    '@/utils/session': {
      getAuthSession: () => activeSession,
      isSessionCurrent: gen => activeSession?.generation === gen,
      subscribeAuthSession: cb => {
        sessionListener = cb;
        return () => {};
      },
    },
  });

  const store = inboxMod.useInboxStore(createPinia());

  // 1. lastSyncSeq === 0 时 resync 平滑回退到 summary（列表尚未加载时）
  store.handleRealtimeResync();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls.filter(c => c.api === 'sync').length, 0);
  assert.equal(calls.filter(c => c.api === 'summary').length, 1);

  // 2. 首次 fetchInbox 初始化 lastSyncSeq
  await store.fetchInbox(1, 20, {});
  assert.equal(store.lastSyncSeq, 10);

  // 3. connected(reconnect: false) 不触发 sync；inbox.message / inbox.resolved 推进 lastSyncSeq
  store.handleRealtimeConnected({ reconnect: false });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls.filter(c => c.api === 'sync').length, 0);

  store.handleRealtimeMessage({
    id: 'i2',
    tenant_id: '000000',
    recipient_user_id: 'u100',
    event_type: 'PAYMENT_REFUND_RESULT',
    biz_type: 'REFUND',
    biz_id: 'r2',
    title: '已通过',
    sync_seq: 14,
  });
  assert.equal(store.lastSyncSeq, 14);

  // 他人 sync_seqs 不得错误跳越本地游标
  store.handleRealtimeResolved({
    tenant_id: '000000',
    biz_type: 'REFUND',
    biz_id: 'r999',
    sync_seqs: { u999: 99 },
  });
  assert.equal(store.lastSyncSeq, 14);

  // 命中当前用户 u100 的 sync_seqs 应推进游标
  store.handleRealtimeResolved({
    tenant_id: '000000',
    biz_type: 'REFUND',
    biz_id: 'r1',
    handle_result: 'APPROVED',
    sync_seqs: { u100: '18', u999: 99 },
  });
  assert.equal(store.lastSyncSeq, 18);

  // 4. 重连触发 syncMyInbox 并支持 has_more 连续翻页增量合并
  const messageEvents = [];
  store.onMessage(item => messageEvents.push(item.id));
  syncQueue = [
    {
      items: [
        {
          id: 'i3',
          recipient_user_id: 'u100',
          event_type: 'PAYMENT_REFUND_PENDING',
          biz_type: 'REFUND',
          biz_id: 'r3',
          title: '增量3',
          summary: '',
          action_url: '',
          action_status: 'OPEN',
          handled_by: '',
          handled_by_name: '',
          handled_at: '',
          handle_result: '',
          is_read: false,
          read_time: '',
          create_time: '2026-12-23T02:00:00Z',
          sync_seq: 20,
        },
      ],
      next_seq: 20,
      has_more: true,
      full_resync_required: false,
      unread_count: 3,
      open_action_count: 1,
    },
    {
      items: [
        {
          id: 'i2',
          recipient_user_id: 'u100',
          event_type: 'PAYMENT_REFUND_RESULT',
          biz_type: 'REFUND',
          biz_id: 'r2',
          title: '已通过',
          summary: '已更新',
          action_url: '',
          action_status: 'INFO',
          handled_by: '',
          handled_by_name: '',
          handled_at: '',
          handle_result: '',
          is_read: true,
          read_time: '2026-12-23T02:01:00Z',
          create_time: '2026-12-23T01:30:00Z',
          sync_seq: 22,
        },
      ],
      next_seq: 22,
      has_more: false,
      full_resync_required: false,
      unread_count: 2,
      open_action_count: 1,
    },
  ];
  store.handleRealtimeConnected({ reconnect: true });
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.deepEqual(
    calls.filter(c => c.api === 'sync').map(c => c.afterSeq),
    [18, 20]
  );
  assert.equal(store.lastSyncSeq, 22);
  assert.equal(store.unreadCount, 2);
  assert.equal(store.openCount, 1);
  assert.equal(store.items.some(i => i.id === 'i3'), true);
  assert.equal(store.items.find(i => i.id === 'i2')?.is_read, true);
  assert.deepEqual(messageEvents, ['i3']);

  // 5. full_resync_required === true 时清零并回退全量 listMyInbox
  listResponse = {
    ...listResponse,
    records: [{ ...listResponse.records[0], id: 'i-full', sync_seq: '50' }],
    unread_count: 1,
    open_action_count: 1,
  };
  syncQueue = [
    {
      items: [],
      next_seq: 0,
      has_more: false,
      full_resync_required: true,
      unread_count: 1,
      open_action_count: 1,
    },
  ];
  const listBefore = calls.filter(c => c.api === 'list').length;
  store.handleRealtimeResync();
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(calls.filter(c => c.api === 'list').length, listBefore + 1);
  assert.equal(store.lastSyncSeq, 50);
  assert.equal(store.items[0].id, 'i-full');

  // 6. 会话代际变更/租户切换与登出必须将 lastSyncSeq 清零
  activeSession = {
    generation: 'g2',
    tenantId: '100002',
    accessToken: makeJwt({ user_id: 'u200' }),
  };
  sessionListener(activeSession);
  assert.equal(store.lastSyncSeq, 0);
  assert.equal(store.items.length, 0);

  activeSession = null;
  sessionListener(null);
  assert.equal(store.lastSyncSeq, 0);
  store.$dispose();
});

test('MSG-FE-03: notice-reader-drawer 自动标已读、去重并响应 notice.deleted', async () => {
  const marked = [];
  const listeners = new Map();
  const detailRef = vue.ref(null);
  const loadingRef = vue.ref(false);
  const failedRef = vue.ref(false);
  let serverRecord = {
    id: 'n-unread',
    title: '未读公告',
    category: 1,
    releaseTime: '2026-12-23',
    content: '<p>内容</p>',
    is_read: false,
  };
  const props = vue.reactive({
    modelValue: true,
    noticeId: 'n-unread',
    canManageNotices: false,
    isRead: false,
  });

  const mounted = mountSfcSetup(
    'src/views/wel/components/notice-reader-drawer.vue',
    {
      'vue-i18n': { useI18n: () => ({ t: k => k }) },
      '@/api/desk/notice': {
        getNotice: async () => ({ data: { data: serverRecord } }),
        markNoticeRead: async id => {
          marked.push(id);
          return { unread_count: 3 };
        },
      },
      '@/composables/useRemoteDetail': {
        useRemoteDetail: fetcher => ({
          data: detailRef,
          loading: loadingRef,
          failed: failedRef,
          load: async id => {
            detailRef.value = await fetcher(id);
          },
          clear: () => {
            detailRef.value = null;
          },
        }),
      },
      '@/store/realtime': {
        useRealtimeStore: () => ({
          onEvent: (event, cb) => {
            listeners.set(event, cb);
            return () => listeners.delete(event);
          },
        }),
      },
      '@/utils/feedback': {
        showWarningMessage() {},
      },
      '@/utils/noticeHtml': {
        sanitizeNoticeHtml: h => h || '',
        hasNoticeHtmlCompatibilityRisk: () => false,
        isNoticeHtmlEmpty: () => false,
      },
    },
    { props }
  );

  await new Promise(resolve => setTimeout(resolve, 10));
  assert.deepEqual(marked, ['n-unread']);
  assert.equal(mounted.state.resolvedIsRead.value, true);
  assert.deepEqual(JSON.parse(JSON.stringify(mounted.emitted.find(e => e.event === 'read')?.args)), [
    { id: 'n-unread', unreadCount: 3 },
  ]);

  // 重复打开同一公告不得重复发 markNoticeRead
  props.modelValue = false;
  await vue.nextTick();
  props.modelValue = true;
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.deepEqual(marked, ['n-unread']);

  // 已读公告不发 markNoticeRead
  serverRecord = { ...serverRecord, id: 'n-read', is_read: true };
  props.noticeId = 'n-read';
  props.isRead = true;
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.deepEqual(marked, ['n-unread']);

  // 收到 notice.deleted 命中当前打开公告时自动关闭并派发 deleted
  listeners.get('notice.deleted')({ tenant_id: '000000', notice_ids: ['n-read'] });
  assert.deepEqual(
    mounted.emitted.find(e => e.event === 'update:modelValue')?.args,
    [false]
  );
  assert.deepEqual(mounted.emitted.find(e => e.event === 'deleted')?.args, ['n-read']);

  mounted.dispose();
});

test('MSG-FE-03: notice.vue 支持全部已读与 notice.deleted 实时移除', async () => {
  const listeners = new Map();
  let unreadSummaryHits = 0;
  let markAllHits = 0;
  const rows = [
    { id: 'n1', title: 'A', category: 1, releaseTime: '2026-12-23', is_read: false, content: '' },
    { id: 'n2', title: 'B', category: 1, releaseTime: '2026-12-23', is_read: false, content: '' },
  ];
  const usePagedList = evaluateTs('src/composables/usePagedList.ts', { vue }).usePagedList;
  const useRemoteDetail = evaluateTs('src/composables/useRemoteDetail.ts', { vue }).useRemoteDetail;
  const useFormDirty = evaluateTs('src/composables/useFormDirty.ts', { vue }).useFormDirty;
  const useTableSelection = evaluateTs('src/composables/useTableSelection.ts', { vue }).useTableSelection;
  const realtime = vue.reactive({
    enabled: true,
    status: 'online',
    label: '在线',
    noticeRevision: 0,
    retry() {},
    setEnabled() {},
    onEvent: (event, cb) => {
      listeners.set(event, cb);
      return () => listeners.delete(event);
    },
  });

  const mounted = mountSfcSetup(
    'src/views/desk/notice.vue',
    {
      vue: { ...vue, onMounted: fn => fn() },
      'vue-i18n': { useI18n: () => ({ t: k => k }) },
      '@element-plus/icons-vue': { Check: {}, Delete: {}, Edit: {}, Plus: {}, Refresh: {} },
      'element-plus': { ElForm: {} },
      '@/utils/feedback': {
        confirmAction: async () => true,
        notifyAction: () => ({ close() {} }),
        showSuccessMessage() {},
        showWarningMessage() {},
      },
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
        getList: async () => ({ data: { data: { records: rows, total: 2 } } }),
        getNotice: async id => ({ data: { data: rows.find(r => r.id === id) || {} } }),
        getNoticeUnreadSummary: async () => {
          unreadSummaryHits += 1;
          return { unread_count: 2 };
        },
        markAllNoticesRead: async () => {
          markAllHits += 1;
          return { unread_count: 0, watermark: '2026-12-23T03:00:00Z' };
        },
        markNoticeRead: async () => ({ unread_count: 1 }),
        remove: async () => ({}),
        update: async () => ({}),
      },
      '@/utils/noticeHtml': {
        extractNoticeText: () => '',
        hasNoticeHtmlCompatibilityRisk: () => false,
        isNoticeHtmlEmpty: () => true,
        sanitizeNoticeHtml: v => v || '',
      },
    },
    { expose: ['data', 'page'] }
  );

  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(mounted.state.noticeUnreadCount.value, 2);
  assert.equal(mounted.state.data.value.length, 2);

  // 全部已读
  await mounted.state.handleMarkAllRead();
  assert.equal(markAllHits, 1);
  assert.equal(mounted.state.noticeUnreadCount.value, 0);
  assert.equal(mounted.state.data.value.every(item => item.is_read === true), true);

  // notice.deleted 移除行并刷新未读计数
  const beforeSummary = unreadSummaryHits;
  listeners.get('notice.deleted')({ tenant_id: '000000', notice_ids: ['n1'] });
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.deepEqual(
    mounted.state.data.value.map(item => item.id),
    ['n2']
  );
  assert.equal(mounted.state.page.value.total, 1);
  assert.equal(unreadSummaryHits, beforeSummary + 1);

  // P2: showUpdatedBanner 已为 true 时连续收到 notice.published（noticeRevision 递增）仍须刷新未读计数
  const beforePubSummary = unreadSummaryHits;
  realtime.noticeRevision = 1;
  await vue.nextTick();
  realtime.noticeRevision = 2;
  await vue.nextTick();
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(unreadSummaryHits, beforePubSummary + 2);

  mounted.dispose();
});

test('MSG-FE-03 P1-11: applySyncDelta 不将旧已读/已办误弹 Toast 且无论是否命中当前页均派发 resolvedListeners', async () => {
  const activeSession = {
    generation: 'g-p111',
    tenantId: '000000',
    accessToken: makeJwt({ user_id: 'u100' }),
  };
  let syncPayload;
  const inboxMod = evaluateTs('src/store/inbox.ts', {
    vue,
    pinia: { defineStore },
    '@/api/desk/inbox': {
      getMyInboxSummary: async () => ({ unread_count: 1, open_action_count: 1 }),
      getNotificationPreferences: async () => ({ records: [] }),
      listMyInbox: async () => ({
        records: [
          {
            id: 'i-cur',
            recipient_user_id: 'u100',
            event_type: 'PAYMENT_REFUND_PENDING',
            biz_type: 'REFUND',
            biz_id: 'r-cur',
            title: '当前项',
            summary: '',
            action_url: '',
            action_status: 'OPEN',
            handled_by: '',
            handled_by_name: '',
            handled_at: '',
            handle_result: '',
            is_read: false,
            read_time: '',
            create_time: '2026-12-23T01:00:00Z',
            sync_seq: 10,
          },
        ],
        total: 1,
        current: 1,
        size: 20,
        unread_count: 1,
        open_action_count: 1,
      }),
      markInboxRead: async () => ({ updated_count: 1, unread_count: 0, open_action_count: 0 }),
      saveNotificationPreference: async () => ({ preference: {} }),
      syncMyInbox: async () => syncPayload,
    },
    '@/utils/session': {
      getAuthSession: () => activeSession,
      isSessionCurrent: gen => activeSession.generation === gen,
      subscribeAuthSession: () => () => {},
    },
  });

  const store = inboxMod.useInboxStore(createPinia());
  await store.fetchInbox(1, 20, {});

  const msgEvents = [];
  const resolvedEvents = [];
  store.onMessage(item => msgEvents.push(item.id));
  store.onResolved(ev => resolvedEvents.push({ biz_id: ev.biz_id, item_ids: ev.item_ids }));

  syncPayload = {
    items: [
      {
        id: 'i-old-read',
        recipient_user_id: 'u100',
        event_type: 'DIRECT_PURCHASE_FALLBACK',
        biz_type: 'DIRECT_PURCHASE',
        biz_id: 'd1',
        title: '旧已读消息',
        summary: '',
        action_url: '',
        action_status: 'INFO',
        handled_by: '',
        handled_by_name: '',
        handled_at: '',
        handle_result: '',
        is_read: true,
        read_time: '2026-12-23T01:05:00Z',
        create_time: '2026-12-23T00:01:00Z',
        sync_seq: 12,
      },
      {
        id: 'i-offpage-handled',
        recipient_user_id: 'u100',
        event_type: 'PAYMENT_REFUND_PENDING',
        biz_type: 'REFUND',
        biz_id: 'r-offpage',
        title: '别页已办待办',
        summary: '',
        action_url: '',
        action_status: 'HANDLED',
        handled_by: 'u2',
        handled_by_name: 'Admin',
        handled_at: '2026-12-23T01:06:00Z',
        handle_result: 'APPROVED',
        is_read: true,
        read_time: '2026-12-23T01:06:00Z',
        create_time: '2026-12-23T00:02:00Z',
        sync_seq: 13,
      },
      {
        id: 'i-brand-new',
        recipient_user_id: 'u100',
        event_type: 'PAYMENT_REFUND_PENDING',
        biz_type: 'REFUND',
        biz_id: 'r-new',
        title: '真正新消息',
        summary: '',
        action_url: '',
        action_status: 'OPEN',
        handled_by: '',
        handled_by_name: '',
        handled_at: '',
        handle_result: '',
        is_read: false,
        read_time: '',
        create_time: '2026-12-23T02:00:00Z',
        sync_seq: 14,
      },
    ],
    next_seq: 14,
    has_more: false,
    full_resync_required: false,
    unread_count: 2,
    open_action_count: 2,
  };

  await store.syncIncremental();
  assert.deepEqual(msgEvents, ['i-brand-new']);
  assert.deepEqual(JSON.parse(JSON.stringify(resolvedEvents)), [
    { biz_id: 'r-offpage', item_ids: ['i-offpage-handled'] },
  ]);
  assert.equal(store.items.some(i => i.id === 'i-old-read'), false);
  assert.equal(store.items.some(i => i.id === 'i-offpage-handled'), false);
  assert.equal(store.items.some(i => i.id === 'i-brand-new'), true);
  assert.equal(store.lastSyncSeq, 14);

  store.$dispose();
});

test('MSG-FE-03: notice.vue 详情加载失败重试成功后自动补标已读', async () => {
  let detailAttempts = 0;
  const markedIds = [];
  const rows = [
    { id: 'n-retry', title: '待重试公告', category: 1, releaseTime: '2026-12-23', is_read: false, content: '' },
  ];
  const usePagedList = evaluateTs('src/composables/usePagedList.ts', { vue }).usePagedList;
  const useRemoteDetail = evaluateTs('src/composables/useRemoteDetail.ts', { vue }).useRemoteDetail;
  const useFormDirty = evaluateTs('src/composables/useFormDirty.ts', { vue }).useFormDirty;
  const useTableSelection = evaluateTs('src/composables/useTableSelection.ts', { vue }).useTableSelection;
  const realtime = vue.reactive({
    enabled: true,
    status: 'online',
    label: '在线',
    noticeRevision: 0,
    retry() {},
    setEnabled() {},
    onEvent: () => () => {},
  });

  const mounted = mountSfcSetup(
    'src/views/desk/notice.vue',
    {
      vue: { ...vue, onMounted: fn => fn() },
      'vue-i18n': { useI18n: () => ({ t: k => k }) },
      '@element-plus/icons-vue': { Check: {}, Delete: {}, Edit: {}, Plus: {}, Refresh: {} },
      'element-plus': { ElForm: {} },
      '@/utils/feedback': {
        confirmAction: async () => true,
        notifyAction: () => ({ close() {} }),
        showSuccessMessage() {},
        showWarningMessage() {},
      },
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
        getList: async () => ({ data: { data: { records: rows, total: 1 } } }),
        getNotice: async id => {
          detailAttempts += 1;
          if (detailAttempts === 1) throw new Error('network error');
          return { data: { data: { ...rows[0], id, is_read: false } } };
        },
        getNoticeUnreadSummary: async () => ({ unread_count: 1 }),
        markAllNoticesRead: async () => ({ unread_count: 0, watermark: '' }),
        markNoticeRead: async id => {
          markedIds.push(id);
          return { unread_count: 0 };
        },
        remove: async () => ({}),
        update: async () => ({}),
      },
      '@/utils/noticeHtml': {
        extractNoticeText: () => '',
        hasNoticeHtmlCompatibilityRisk: () => false,
        isNoticeHtmlEmpty: () => true,
        sanitizeNoticeHtml: v => v || '',
      },
    },
    { expose: ['data', 'page'] }
  );

  await new Promise(resolve => setTimeout(resolve, 10));
  await mounted.state.openViewDrawer(rows[0]);
  assert.equal(detailAttempts, 1);
  assert.deepEqual(markedIds, []);

  await mounted.state.retryViewDetail();
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(detailAttempts, 2);
  assert.deepEqual(markedIds, ['n-retry']);
  assert.equal(mounted.state.data.value[0].is_read, true);
  assert.equal(mounted.state.noticeUnreadCount.value, 0);

  mounted.dispose();
});

test('MSG-FE-03: wel/index.vue 与 notice-reader-drawer 在 notice.deleted 时无重复提示与重复汇总请求', async () => {
  const warningHits = [];
  const summaryHits = { count: 0 };
  const listeners = new Map();
  const userState = vue.reactive({
    isAdmin: false,
    permission: {},
    menuAll: [],
    menu: [],
    roles: [],
    tenantId: '000000',
    sessionGeneration: 'g1',
    userInfo: { userId: 'u1', userName: 'Alice' },
  });
  const inboxStoreStub = {
    unreadCount: vue.ref(0),
    openCount: vue.ref(0),
    syncSummaryCounts() {},
    markRead: async () => null,
    onMessage: () => () => {},
    onResolved: () => () => {},
  };

  const mounted = mountSfcSetup(
    'src/views/wel/index.vue',
    {
      'vue-i18n': { useI18n: () => ({ t: k => k, te: () => true }) },
      'vue-router': {
        useRoute: () => ({ path: '/wel/index' }),
        useRouter: () => ({ push: async () => {}, $dynamicRouter: { setTitle() {}, generateTitle: () => '' } }),
      },
      '@element-plus/icons-vue': {
        Bell: {},
        Connection: {},
        DocumentChecked: {},
        Grid: {},
        Refresh: {},
        ShoppingBag: {},
        Tickets: {},
        User: {},
      },
      '@/api/commerce/payment': {
        getPaymentDiscrepancies: async () => ({ total: 0 }),
        listRefundReviews: async () => ({ pending_count: 0, manual_confirm_count: 0 }),
      },
      '@/api/commerce/selfService': {
        getMyAsset: async () => ({}),
        getOrders: async () => ({ records: [] }),
      },
      '@/api/desk/inbox': {
        listMyInbox: async () => ({ records: [], unread_count: 0, open_action_count: 0 }),
      },
      '@/api/desk/notice': {
        getList: async () => ({
          data: {
            data: {
              records: [
                { id: 'n1', title: '公告1', releaseTime: '2026-12-23', is_read: false },
                { id: 'n2', title: '公告2', releaseTime: '2026-12-23', is_read: true },
              ],
            },
          },
        }),
        getNoticeUnreadSummary: async () => {
          summaryHits.count += 1;
          return { unread_count: 1 };
        },
        markAllNoticesRead: async () => ({ unread_count: 0, watermark: '' }),
      },
      '@/api/vpn/subscriptions': {
        listMySubscriptions: async () => ({ data: { data: { records: [] } } }),
      },
      '@/router/menu': { isElementMenuIcon: () => false },
      '@/router/menuIcons': { resolveElementMenuIcon: () => undefined },
      '@/store/inbox': { useInboxStore: () => inboxStoreStub },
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
          onEvent: (event, cb) => {
            listeners.set(event, cb);
            return () => listeners.delete(event);
          },
        }),
      },
      '@/store/user': { useUserStore: () => userState },
      '@/utils/feedback': {
        showSuccessMessage() {},
        showWarningMessage: msg => warningHits.push(msg),
      },
      '@/utils/inboxRoute': { resolveInboxTarget: () => null },
      '@/utils/validate': { validateNull: v => !v || (Array.isArray(v) && v.length === 0) },
      '@/utils/workspaceView': {
        collectAuthorizedRoutePaths: () => new Set(),
        hasAuthorizedRoute: () => false,
        isAdminWorkspace: () => false,
        isWorkspaceHomePath: p => p === '/wel/index',
        resolveWorkspaceHomeTitle: () => '首页',
      },
      '@/views/commerce/selfServicePresentation': {
        formatBalanceMoney: v => String(v ?? 0),
        formatDateTime: v => v || '',
        orderFulfillmentMeta: () => ({ tagType: 'success', label: '' }),
      },
      '@/views/vpn/accountPresentation': {
        dateText: v => v || '',
        expiryCountdown: () => undefined,
      },
      '@/views/vpn/components/vpn-traffic-meter.vue': { default: {} },
      '@/views/wel/components/notice-reader-drawer.vue': { default: {} },
    },
    {
      globals: {
        AbortController: class AbortControllerStub {
          signal = { aborted: false };
          abort() {
            this.signal.aborted = true;
          }
        },
      },
    }
  );

  await new Promise(resolve => setTimeout(resolve, 10));
  mounted.state.openNoticeReader({ id: 'n1', is_read: false });
  const beforeDeletedSummary = summaryHits.count;

  // 模拟 notice.deleted 分发 + drawer emit deleted
  listeners.get('notice.deleted')({ tenant_id: '000000', notice_ids: ['n1'] });
  mounted.state.handleNoticeReaderDeleted('n1');
  await new Promise(resolve => setTimeout(resolve, 10));

  assert.equal(warningHits.length, 0);
  assert.equal(summaryHits.count, beforeDeletedSummary + 1);
  assert.deepEqual(
    mounted.state.notices.value.map(item => item.id),
    ['n2']
  );

  mounted.dispose();
});
