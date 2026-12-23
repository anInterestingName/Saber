import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { parse } from '@vue/compiler-sfc';
import ts from 'typescript';
import * as vue from 'vue';

const transpile = source =>
  ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;

const normalize = value => JSON.parse(JSON.stringify(value));

const evaluateTs = (filePath, deps = {}) => {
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
  });
  return exports;
};

test('MSG-FE-07: delivery.ts 路由契约与 protojson 数值归一化严格对齐 notification.proto', async () => {
  const requests = [];
  const requestStub = {
    get: async (url, config) => {
      requests.push({ method: 'get', url, ...config });
      if (url.endsWith('/list')) {
        return {
          data: {
            data: {
              records: [
                {
                  id: '101',
                  event_record_id: '201',
                  event_code: 'commerce.refund.result',
                  channel: 'EMAIL',
                  target_type: 'USER',
                  target_id: '301',
                  target_masked: 'a***@example.com',
                  delivery_status: 'DEAD_LETTER',
                  suppress_reason: '',
                  retry_count: '3',
                  error_code: 'SMTP_TIMEOUT',
                  error_message: 'timeout',
                  provider_receipt: 'rcpt-1',
                  latency_ms: '1250',
                  trace_id: 'tr-1',
                  last_attempt_at: '2026-12-23 10:00:00',
                  create_time: '2026-12-23 09:59:00',
                },
              ],
              total: '42',
              current: '2',
              size: '20',
            },
          },
        };
      }
      return {
        data: {
          data: {
            id: '101',
            retry_count: '2',
            latency_ms: '340',
            delivery_status: 'FAILED',
          },
        },
      };
    },
    post: async (url, data, config) => {
      requests.push({ method: 'post', url, data, ...config });
      return {
        data: {
          data: {
            succeeded: '1',
            failed: '1',
            results: [
              { id: '101', ok: true, status: 'PENDING', error_message: '' },
              { id: '102', ok: false, status: 'SENT', error_message: 'only FAILED/DEAD_LETTER allowed' },
            ],
          },
        },
      };
    },
  };

  const api = evaluateTs('src/api/notif/delivery.ts', { '@/axios': { default: requestStub } });

  const page = await api.listDeliveryLogs(2, 20, {
    channel: 'EMAIL',
    delivery_status: 'DEAD_LETTER',
    event_code: ' commerce.refund.result ',
    start_time: '2026-12-23 00:00:00',
    end_time: '2026-12-23 23:59:59',
  });
  assert.deepEqual(normalize(requests[0]), {
    method: 'get',
    url: '/blade-notif/delivery/list',
    params: {
      current: 2,
      size: 20,
      event_code: 'commerce.refund.result',
      channel: 'EMAIL',
      delivery_status: 'DEAD_LETTER',
      start_time: '2026-12-23 00:00:00',
      end_time: '2026-12-23 23:59:59',
    },
    meta: { silentError: false },
  });
  assert.equal(page.total, 42);
  assert.equal(page.current, 2);
  assert.equal(page.size, 20);
  assert.equal(page.records[0].retry_count, 3);
  assert.equal(page.records[0].latency_ms, 1250);

  const detail = await api.getDeliveryLog('101', { silentError: true });
  assert.equal(detail.retry_count, 2);
  assert.equal(detail.latency_ms, 340);

  const replayRes = await api.replayDeliveries(['101', '102']);
  assert.deepEqual(normalize(requests.at(-1)), {
    method: 'post',
    url: '/blade-notif/delivery/replay',
    data: { ids: ['101', '102'] },
    meta: { silentError: false },
  });
  assert.equal(replayRes.succeeded, 1);
  assert.equal(replayRes.failed, 1);
  assert.equal(replayRes.results[1].ok, false);
});

test('MSG-FE-07: delivery.vue 与 detail drawer 遵守 Saber 组件安全红线', () => {
  const listSrc = fs.readFileSync('src/views/notif/delivery.vue', 'utf8');
  const drawerSrc = fs.readFileSync('src/views/notif/components/delivery-detail-drawer.vue', 'utf8');

  assert.equal(listSrc.includes('<page-container'), true);
  assert.equal(listSrc.includes('<status-tabs'), true);
  assert.equal(listSrc.includes('<search-panel'), true);
  assert.equal(listSrc.includes('<list-panel'), true);
  assert.equal(listSrc.includes('<list-pagination'), true);
  assert.equal(listSrc.includes('<row-actions'), true);
  assert.equal(listSrc.includes('<batch-result-dialog'), true);
  assert.equal(listSrc.includes('confirmAction'), true);
  assert.equal(listSrc.includes('notifyAction'), true);
  assert.equal(listSrc.includes('hasActionPermission'), false);
  assert.equal(listSrc.includes('eventCodeOptions'), true);
  assert.equal(listSrc.includes('ElMessageBox'), false);
  assert.equal(listSrc.includes('<el-dialog'), false);
  assert.equal(listSrc.includes('<el-drawer'), false);
  assert.equal(listSrc.includes('<el-pagination'), false);
  assert.equal(listSrc.includes('v-html'), false);

  assert.equal(drawerSrc.includes('<detail-drawer'), true);
  assert.equal(drawerSrc.includes('<detail-section'), true);
  assert.equal(drawerSrc.includes('<field-value'), true);
  assert.equal(drawerSrc.includes('<el-descriptions'), false);
  assert.equal(drawerSrc.includes('<el-drawer'), false);
  assert.equal(drawerSrc.includes('v-html'), false);
});

test('MSG-FE-07: delivery.vue 状态筛选、可重放判定与批量部分失败常驻通知/明细重试', async () => {
  const raw = fs.readFileSync('src/views/notif/delivery.vue', 'utf8');
  const parsed = parse(raw, { filename: 'src/views/notif/delivery.vue' });
  const scriptSetup = parsed.descriptor.scriptSetup?.content ?? '';
  const returnNames = [];
  for (const match of scriptSetup.matchAll(/^(?:const|let|function)\s+([a-zA-Z0-9_$]+)/gm)) {
    returnNames.push(match[1]);
  }
  const uniqueNames = [...new Set([...returnNames, 'data', 'page', 'selectedRows'])];

  const rows = [
    {
      id: 'd-sent',
      event_record_id: 'e1',
      event_code: 'commerce.refund.result',
      channel: 'EMAIL',
      target_type: 'USER',
      target_id: 'u1',
      target_masked: 'a***@example.com',
      delivery_status: 'SENT',
      suppress_reason: '',
      retry_count: 1,
      error_code: '',
      error_message: '',
      provider_receipt: 'ok',
      latency_ms: 120,
      trace_id: 't1',
      last_attempt_at: '2026-12-23 10:00:00',
      create_time: '2026-12-23 10:00:00',
    },
    {
      id: 'd-fail',
      event_record_id: 'e2',
      event_code: 'commerce.refund.result',
      channel: 'WEBHOOK',
      target_type: 'WEBHOOK_CHANNEL',
      target_id: 'w1',
      target_masked: 'hooks.example.com',
      delivery_status: 'FAILED',
      suppress_reason: '',
      retry_count: 2,
      error_code: 'HTTP_502',
      error_message: 'bad gateway',
      provider_receipt: '',
      latency_ms: 500,
      trace_id: 't2',
      last_attempt_at: '2026-12-23 10:01:00',
      create_time: '2026-12-23 10:01:00',
    },
    {
      id: 'd-dead',
      event_record_id: 'e3',
      event_code: 'commerce.direct_purchase.fallback',
      channel: 'EMAIL',
      target_type: 'USER',
      target_id: 'u2',
      target_masked: 'b***@example.com',
      delivery_status: 'DEAD_LETTER',
      suppress_reason: '',
      retry_count: 3,
      error_code: 'SMTP_TIMEOUT',
      error_message: 'timeout',
      provider_receipt: '',
      latency_ms: 3000,
      trace_id: 't3',
      last_attempt_at: '2026-12-23 10:02:00',
      create_time: '2026-12-23 10:02:00',
    },
  ];

  const notifyCalls = [];
  const warningCalls = [];
  const successCalls = [];
  const replayCalls = [];
  let replayRound = 0;
  let forceReplayFail = false;
  const userPermissionRef = vue.ref({ 'notif:delivery:view': true, 'notif:delivery:replay': true });
  const userIsAdminRef = vue.ref(false);

  const usePagedList = evaluateTs('src/composables/usePagedList.ts', { vue }).usePagedList;
  const useTableSelection = evaluateTs('src/composables/useTableSelection.ts', { vue }).useTableSelection;
  const deliveryApiMod = evaluateTs('src/api/notif/delivery.ts', {
    '@/axios': {
      default: {
        get: async () => ({
          data: { data: { records: rows, total: 3, current: 1, size: 20 } },
        }),
        post: async (_url, body) => {
          replayCalls.push(normalize(body.ids));
          replayRound += 1;
          if (forceReplayFail) {
            return {
              data: {
                data: {
                  succeeded: 0,
                  failed: body.ids.length,
                  results: body.ids.map(id => ({
                    id,
                    ok: false,
                    status: 'DEAD_LETTER',
                    error_message: 'still failing on retry',
                  })),
                },
              },
            };
          }
          if (replayRound === 1) {
            return {
              data: {
                data: {
                  succeeded: 1,
                  failed: 1,
                  results: [
                    { id: 'd-fail', ok: true, status: 'PENDING', error_message: '' },
                    { id: 'd-dead', ok: false, status: 'DEAD_LETTER', error_message: 'still failing' },
                  ],
                },
              },
            };
          }
          return {
            data: {
              data: {
                succeeded: body.ids.length,
                failed: 0,
                results: body.ids.map(id => ({ id, ok: true, status: 'PENDING', error_message: '' })),
              },
            },
          };
        },
      },
    },
  });

  const deps = {
    vue: { ...vue, onMounted: fn => fn() },
    pinia: { storeToRefs: s => s },
    'vue-i18n': { useI18n: () => ({ t: k => k, te: () => true }) },
    dayjs: {
      default: value => {
        const d = new Date(String(value).replace(' ', 'T') + 'Z');
        return {
          isValid: () => !Number.isNaN(d.getTime()),
          toISOString: () => d.toISOString(),
        };
      },
    },
    '@element-plus/icons-vue': { Refresh: {}, RefreshRight: {}, View: {} },
    '@/api/notif/delivery': deliveryApiMod,
    '@/components/batch-result-dialog/main.vue': { default: {} },
    '@/components/list-pagination/main.vue': { default: {} },
    '@/components/list-panel/main.vue': { default: {} },
    '@/components/page-container/main.vue': { default: {} },
    '@/components/row-actions/main.vue': { default: {} },
    '@/components/search-panel/main.vue': { default: {} },
    '@/components/status-tabs/main.vue': { default: {} },
    '@/components/status-tag/main.vue': { default: {} },
    '@/composables/usePagedList': { usePagedList },
    '@/composables/useTableSelection': { useTableSelection },
    '@/store/user': {
      useUserStore: () => ({
        permission: userPermissionRef,
        isAdmin: userIsAdminRef,
      }),
    },
    '@/utils/feedback': {
      confirmAction: async () => true,
      notifyAction: opts => notifyCalls.push(opts),
      showSuccessMessage: msg => successCalls.push(msg),
      showWarningMessage: msg => warningCalls.push(msg),
    },
    './components/delivery-detail-drawer.vue': { default: {} },
  };

  const scope = vue.effectScope();
  const state = scope.run(() =>
    vm.runInNewContext(`(function(){${transpile(scriptSetup)}\nreturn ({ ${uniqueNames.join(', ')} });})()`, {
      exports: {},
      require: name => {
        assert.ok(name in deps, `Unexpected dependency ${name} in delivery.vue`);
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
    })
  );

  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(state.data.value.length, 3);
  assert.equal(state.isRowSelectable(rows[0]), false);
  assert.equal(state.isRowSelectable(rows[1]), true);
  assert.equal(state.isRowSelectable(rows[2]), true);
  assert.equal(state.buildRowActions(rows[0]).length, 1);
  assert.equal(state.buildRowActions(rows[1]).length, 2);

  // 批量重放部分失败：常驻通知 duration: 0 + 打开 BatchResultDialog
  state.selectedRows.value = [rows[0], rows[1], rows[2]];
  await state.handleBatchReplay();
  assert.deepEqual(replayCalls, [['d-fail', 'd-dead']]);
  assert.equal(state.batchResultVisible.value, true);
  assert.equal(state.batchResultSucceeded.value, 1);
  assert.equal(state.batchFailedItems.value.length, 1);
  assert.equal(state.batchFailedItems.value[0].id, 'd-dead');
  assert.equal(notifyCalls.length, 1);
  assert.equal(notifyCalls[0].duration, 0);

  // 一键重试失败项：全部成功后关闭明细弹窗并提示成功
  state.openDetailDrawer(rows[2]);
  const prevReloadKey = state.detailReloadKey.value;
  await state.handleRetryFailedBatch();
  assert.deepEqual(replayCalls, [['d-fail', 'd-dead'], ['d-dead']]);
  assert.equal(state.batchResultVisible.value, false);
  assert.equal(state.batchFailedItems.value.length, 0);
  assert.equal(state.detailReloadKey.value, prevReloadKey + 1);
  assert.equal(successCalls.length, 1);

  // 重放非当前打开详情记录时不误刷新抽屉
  await state.handleSingleReplay(rows[1]);
  assert.equal(state.detailReloadKey.value, prevReloadKey + 1);

  // P0-2: buildQuery 必须输出严格 RFC3339 时间格式
  state.timeRange.value = ['2026-12-23 00:00:00', '2026-12-23 23:59:59'];
  const builtQuery = state.buildQuery();
  assert.match(builtQuery.start_time, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/);
  assert.match(builtQuery.end_time, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/);

  // P0-1: 即使 isAdmin 为 true，缺少精确权限码仍不得放行
  userIsAdminRef.value = true;
  userPermissionRef.value = {};
  assert.equal(state.canView.value, false);
  assert.equal(state.canReplay.value, false);
  userPermissionRef.value = { 'notif:delivery:view': true, 'notif:delivery:replay': true };
  userIsAdminRef.value = false;

  // P2: 详情抽屉内单条重放失败（succeeded === 0）也必须递增 detailReloadKey
  forceReplayFail = true;
  const beforeFailReloadKey = state.detailReloadKey.value;
  await state.handleSingleReplay(rows[2]);
  assert.equal(state.detailReloadKey.value, beforeFailReloadKey + 1);
  forceReplayFail = false;

  // 超过单批 50 条上限被拦截提示
  const overLimit = Array.from({ length: 51 }, (_, i) => ({
    ...rows[1],
    id: `d-${i}`,
  }));
  state.selectedRows.value = overLimit;
  await state.handleBatchReplay();
  assert.equal(replayCalls.length, 4);
  assert.equal(warningCalls.length, 1);

  scope.stop();
});

test('MSG-FE-07: delivery-detail-drawer 响应 reloadKey 重拉详情以消除陈旧状态', async () => {
  const raw = fs.readFileSync('src/views/notif/components/delivery-detail-drawer.vue', 'utf8');
  const parsed = parse(raw, { filename: 'src/views/notif/components/delivery-detail-drawer.vue' });
  const scriptSetup = parsed.descriptor.scriptSetup?.content ?? '';

  const loadedIds = [];
  const props = vue.reactive({
    modelValue: true,
    deliveryId: 'd-dead',
    canReplay: true,
    replaying: false,
    reloadKey: 0,
  });
  const detailRef = vue.ref(null);
  const deps = {
    vue,
    'vue-i18n': { useI18n: () => ({ t: k => k, te: () => true }) },
    '@element-plus/icons-vue': { RefreshRight: {} },
    '@/api/notif/delivery': {
      getDeliveryLog: async id => {
        loadedIds.push(id);
        return {
          id,
          delivery_status: loadedIds.length === 1 ? 'DEAD_LETTER' : 'PENDING',
        };
      },
      isReplayableDeliveryStatus: s => s === 'FAILED' || s === 'DEAD_LETTER',
    },
    '@/components/detail-drawer/main.vue': { default: {} },
    '@/components/detail-section/main.vue': { default: {} },
    '@/components/field-value/main.vue': { default: {} },
    '@/components/status-tag/main.vue': { default: {} },
    '@/composables/useRemoteDetail': {
      useRemoteDetail: fetcher => ({
        data: detailRef,
        loading: vue.ref(false),
        failed: vue.ref(false),
        load: async id => {
          detailRef.value = await fetcher(id);
        },
        clear: () => {
          detailRef.value = null;
        },
      }),
    },
  };

  const scope = vue.effectScope();
  scope.run(() =>
    vm.runInNewContext(`(function(){${transpile(scriptSetup)}})()`, {
      exports: {},
      require: name => {
        assert.ok(name in deps, `Unexpected dependency ${name}`);
        return deps[name];
      },
      defineProps: () => props,
      withDefaults: obj => obj,
      defineEmits: () => () => {},
      Promise,
    })
  );

  await new Promise(resolve => setTimeout(resolve, 10));
  assert.deepEqual(loadedIds, ['d-dead']);
  assert.equal(detailRef.value.delivery_status, 'DEAD_LETTER');

  props.reloadKey = 1;
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.deepEqual(loadedIds, ['d-dead', 'd-dead']);
  assert.equal(detailRef.value.delivery_status, 'PENDING');

  scope.stop();
});
