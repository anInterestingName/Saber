import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { AxiosHeaders } from 'axios';
import dayjs from 'dayjs';
import { createPinia, defineStore } from 'pinia';
import ts from 'typescript';

const toHost = value => {
  if (Array.isArray(value)) return value.map(toHost);
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) !== null) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, toHost(v)]));
  }
  return value;
};

const loadTsModule = (file, imports = {}, globals = {}, options = {}) => {
  const source = fs.readFileSync(file, 'utf8');
  let code = ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
    },
    fileName: file,
  }).outputText;

  if (options.mockImportMeta) {
    code = code.replace(/\bimport\.meta\b/g, '__importMeta');
  }

  const mod = { exports: {} };
  vm.runInNewContext(code, {
    exports: mod.exports,
    module: mod,
    require: name => {
      if (name in imports) return imports[name];
      throw new Error(`Unexpected dependency "${name}" in ${file}`);
    },
    Error,
    TypeError,
    Map,
    Set,
    WeakMap,
    WeakSet,
    URL,
    Headers,
    Promise,
    Response,
    ReadableStream,
    Blob,
    Date,
    RegExp,
    JSON,
    Math,
    Object,
    Array,
    Number,
    String,
    Boolean,
    console,
    ...globals,
  });
  return mod.exports;
};

const createAxiosHarness = ({ nowRef, toasts }) => {
  let responseFulfilled;
  let responseRejected;
  const fakeAxios = {
    defaults: {},
    interceptors: {
      request: { use: () => {} },
      response: {
        use: (ok, err) => {
          responseFulfilled = ok;
          responseRejected = err;
        },
      },
    },
    isCancel: () => false,
    isAxiosError: err => Boolean(err?.isAxiosError),
    request: async cfg => cfg,
  };

  const exports = loadTsModule(
    'src/axios.ts',
    {
      axios: { __esModule: true, default: fakeAxios },
      '@/utils/util': { serialize: data => data },
      'element-plus': { ElMessage: { error: msg => toasts.push(msg) } },
      '@/config/website': {
        __esModule: true,
        default: { Authorization: 'Blade-Auth', statusWhiteList: [] },
      },
      nprogress: {
        __esModule: true,
        default: { configure: () => {}, start: () => {}, done: () => {} },
      },
      'nprogress/nprogress.css': {},
      '@/utils/validate': { isURL: url => /^https?:\/\//.test(url || '') },
      '@/config/env': { baseUrl: '' },
      '@/lang': { getCurrentLocale: () => 'zh-cn', t: key => key },
      '@/lang/locale': { toAcceptLanguage: () => 'zh-CN' },
      '@/utils/session': {
        getAuthSession: () => null,
        isSessionCurrent: () => true,
        StaleSessionError: class StaleSessionError extends Error {},
      },
    },
    { Date: { now: () => nowRef.now } }
  );

  return { exports, responseFulfilled, responseRejected };
};

const createLogsStoreHarness = ({ nowRef, initialStored = [], locationHref }) => {
  const sentBatches = [];
  let stored = initialStored;
  let sendDeferred = null;

  const mod = loadTsModule(
    'src/store/logs.ts',
    {
      pinia: { defineStore },
      dayjs: { __esModule: true, default: dayjs },
      '@/api/user': {
        sendLogs: async batch => {
          sentBatches.push(toHost(batch));
          if (sendDeferred) await sendDeferred;
        },
      },
      '@/lang': { t: key => key },
      '@/utils/store': {
        getStore: () => stored,
        setStore: ({ content }) => {
          stored = content;
        },
      },
    },
    {
      Date: { now: () => nowRef.now },
      window: { location: { href: locationHref || 'https://app.example/monitor/log/error' } },
    }
  );

  return {
    ...mod,
    sentBatches,
    getStored: () => stored,
    setSendDeferred: promise => {
      sendDeferred = promise;
    },
  };
};

test('formatJsonPretty 格式化合法 JSON 对象/数组并保留非 JSON 原文', () => {
  const { formatJsonPretty } = loadTsModule('src/components/system-log/format.ts', {
    dayjs: { __esModule: true, default: dayjs },
  });

  assert.equal(formatJsonPretty('{"user":"admin","id":1}'), '{\n  "user": "admin",\n  "id": 1\n}');
  assert.equal(formatJsonPretty('[1,2]'), '[\n  1,\n  2\n]');
  assert.equal(formatJsonPretty('plain text'), 'plain text');
  assert.equal(formatJsonPretty('12345'), '12345');
  assert.equal(formatJsonPretty('   '), '');
  assert.equal(formatJsonPretty(null), '');
  assert.equal(formatJsonPretty(undefined), '');
});

test('formatLogTime 与 toLogQueryTime 正确处理 RFC3339 UTC、传统时间及空值/非法时间降级', () => {
  const { formatLogTime, toLogQueryTime } = loadTsModule('src/components/system-log/format.ts', {
    dayjs: { __esModule: true, default: dayjs },
  });

  const rfc3339Utc = '2026-12-07T06:15:00Z';
  assert.equal(formatLogTime(rfc3339Utc), dayjs(rfc3339Utc).format('YYYY-MM-DD HH:mm:ss'));

  const rfc3339Nano = '2026-12-07T06:15:00.123456Z';
  assert.equal(formatLogTime(rfc3339Nano), dayjs(rfc3339Nano).format('YYYY-MM-DD HH:mm:ss'));

  const withOffset = '2026-12-07T14:15:00+08:00';
  assert.equal(formatLogTime(withOffset), dayjs(withOffset).format('YYYY-MM-DD HH:mm:ss'));

  assert.equal(formatLogTime('2026-12-07 14:15:00'), '2026-12-07 14:15:00');
  assert.equal(formatLogTime(''), '—');
  assert.equal(formatLogTime('   '), '—');
  assert.equal(formatLogTime(null), '—');
  assert.equal(formatLogTime(undefined), '—');
  assert.equal(formatLogTime('', ''), '');

  // 非法时间或宽松非日期字符串必须原样降级，不输出 Invalid Date 或误解析日期
  assert.equal(formatLogTime('not-a-date'), 'not-a-date');
  assert.equal(formatLogTime('foo 1'), 'foo 1');
  assert.equal(formatLogTime('2026-99-99T00:00:00Z'), '2026-99-99T00:00:00Z');

  assert.equal(
    toLogQueryTime(new Date('2026-12-07T02:00:00.000Z')),
    '2026-12-07T02:00:00.000Z'
  );
  assert.equal(toLogQueryTime('2026-12-07T10:00:00+08:00'), '2026-12-07T02:00:00.000Z');
  assert.equal(toLogQueryTime(null), undefined);
  assert.equal(toLogQueryTime(undefined), undefined);
  assert.equal(toLogQueryTime('invalid'), undefined);
});

test('getHttpMethodTone / getStatusCodeTone / getDurationTone / getLogLevelTone 语义分级正确', () => {
  const { getHttpMethodTone, getStatusCodeTone, getDurationTone, getLogLevelTone } = loadTsModule(
    'src/components/system-log/format.ts',
    {
      dayjs: { __esModule: true, default: dayjs },
    }
  );

  assert.equal(getHttpMethodTone('get'), 'info');
  assert.equal(getHttpMethodTone('POST'), 'primary');
  assert.equal(getHttpMethodTone('PUT'), 'warning');
  assert.equal(getHttpMethodTone('PATCH'), 'warning');
  assert.equal(getHttpMethodTone('DELETE'), 'danger');
  assert.equal(getHttpMethodTone('HEAD'), 'neutral');

  assert.equal(getStatusCodeTone(503), 'danger');
  assert.equal(getStatusCodeTone(500), 'danger');
  assert.equal(getStatusCodeTone(404), 'warning');
  assert.equal(getStatusCodeTone(302), 'info');
  assert.equal(getStatusCodeTone(200), 'success');
  assert.equal(getStatusCodeTone(undefined), 'neutral');

  assert.equal(getDurationTone(1200), 'danger');
  assert.equal(getDurationTone(350), 'warning');
  assert.equal(getDurationTone(25), 'success');
  assert.equal(getDurationTone(undefined), 'neutral');

  assert.equal(getLogLevelTone('error'), 'danger');
  assert.equal(getLogLevelTone('FATAL'), 'danger');
  assert.equal(getLogLevelTone('warn'), 'warning');
  assert.equal(getLogLevelTone('WARNING'), 'warning');
  assert.equal(getLogLevelTone('INFO'), 'info');
  assert.equal(getLogLevelTone('DEBUG'), 'neutral');
});

test('systemLogs.ts 对齐三类日志查询参数与详情接口 DTO 映射', async () => {
  const requests = [];
  let nextResponseData;
  const { getSystemLogs, getSystemLogDetail, getUsualLogList, getUsualLogDetail } = loadTsModule(
    'src/api/system/systemLogs.ts',
    {
      '@/axios': {
        __esModule: true,
        default: async cfg => {
          requests.push(toHost(cfg));
          return { data: { code: 200, data: nextResponseData } };
        },
      },
    }
  );

  nextResponseData = {
    records: [
      {
        id: '1001',
        tenant_id: '000000',
        service_name: 'service-gateway',
        user_id: '42',
        account: 'admin',
        method: 'POST',
        path: '/blade-system/user/submit',
        status_code: 200,
        duration_ms: 18,
        client_ip: '10.0.1.12',
        trace_id: '4bf92f3577b34da6a3ce929d0e0e4736',
        created_at: '2026-12-07T06:15:00Z',
      },
    ],
    total: 1,
  };

  const apiRes = await getSystemLogs('api', 1, 20, {
    serviceName: ' service-gateway ',
    account: ' admin ',
    method: 'POST',
    path: ' /blade-system/user/submit ',
    traceId: ' 4bf92f3577b34da6a3ce929d0e0e4736 ',
    statusCode: 200,
    errorType: 'IgnoredOnApi',
    startTime: '2026-12-07T00:00:00Z',
    endTime: '2026-12-07T23:59:59Z',
  });

  assert.equal(requests[0].url, '/blade-system/log/api/list');
  assert.deepEqual(requests[0].params, {
    current: 1,
    size: 20,
    service_name: 'service-gateway',
    account: 'admin',
    path: '/blade-system/user/submit',
    method: 'POST',
    trace_id: '4bf92f3577b34da6a3ce929d0e0e4736',
    status_code: 200,
    error_type: undefined,
    start_time: '2026-12-07T00:00:00Z',
    end_time: '2026-12-07T23:59:59Z',
  });
  assert.equal(apiRes.data.data.records[0].serviceName, 'service-gateway');
  assert.equal(apiRes.data.data.records[0].requestBody, '');

  nextResponseData = { records: [], total: 0 };
  await getSystemLogs('error', 2, 10, {
    serviceName: 'service-system',
    account: 'ops',
    statusCode: 500,
    errorType: 'InternalError',
    traceId: 'trace-err-1',
    startTime: '2026-12-07T01:00:00Z',
    endTime: '2026-12-07T02:00:00Z',
  });
  assert.equal(requests[1].url, '/blade-system/log/error/list');
  assert.equal(requests[1].params.service_name, 'service-system');
  assert.equal(requests[1].params.account, 'ops');
  assert.equal(requests[1].params.status_code, 500);
  assert.equal(requests[1].params.error_type, 'InternalError');
  assert.equal(requests[1].params.start_time, '2026-12-07T01:00:00Z');
  assert.equal(requests[1].params.end_time, '2026-12-07T02:00:00Z');

  nextResponseData = {
    id: '2002',
    tenant_id: '000000',
    service_name: 'service-system',
    user_id: '9',
    account: 'ops',
    method: 'POST',
    path: '/blade-system/role/submit',
    query_params: 'tenant=000000',
    request_body: '{"roleName":"auditor"}',
    status_code: 500,
    error_type: 'RuntimeError',
    error_msg: 'boom',
    stack_trace: 'goroutine 1 [running]: ...',
    client_ip: '10.0.1.24',
    trace_id: 'trace-2002',
    created_at: '2026-12-07T06:20:00Z',
  };
  const detailRes = await getSystemLogDetail('error', '2002');
  assert.equal(requests[2].url, '/blade-system/log/error/detail');
  assert.deepEqual(requests[2].params, { id: '2002' });
  assert.equal(detailRes.data.data.requestBody, '{"roleName":"auditor"}');
  assert.equal(detailRes.data.data.stackTrace, 'goroutine 1 [running]: ...');
  assert.equal(detailRes.data.data.errorMsg, 'boom');

  nextResponseData = { records: [], total: 0 };
  await getUsualLogList(1, 20, {
    serviceId: ' saber-web ',
    serverHost: ' app.example ',
    logLevel: 'ERROR',
    logId: ' log-1 ',
    requestUri: ' /monitor ',
    startTime: '2026-12-07T00:00:00Z',
    endTime: '2026-12-07T12:00:00Z',
  });
  assert.equal(requests[3].url, '/blade-system/log/usual/list');
  assert.deepEqual(requests[3].params, {
    current: 1,
    size: 20,
    service_id: 'saber-web',
    server_host: 'app.example',
    log_level: 'ERROR',
    log_id: 'log-1',
    request_uri: '/monitor',
    start_time: '2026-12-07T00:00:00Z',
    end_time: '2026-12-07T12:00:00Z',
  });

  nextResponseData = {
    id: '3003',
    tenant_id: '000000',
    service_id: 'saber-web',
    log_level: 'ERROR',
    log_id: 'trace-3003',
    log_data: '2026-12-07 14:20:00 | boom',
    request_uri: '/monitor/log/error',
    params: '{"traceId":"trace-3003"}',
    create_time: '2026-12-07T06:20:00Z',
  };
  const usualDetail = await getUsualLogDetail('3003');
  assert.equal(requests[4].url, '/blade-system/log/usual/detail');
  assert.equal(usualDetail.data.data.logId, 'trace-3003');
});

test('logs.ts sanitizeText 全面脱敏 Bearer / JWT / URL 查询参数 / KV 与 JSON 敏感字段', () => {
  const nowRef = { now: 100_000 };
  const { sanitizeText } = createLogsStoreHarness({ nowRef });

  const jwt =
    'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U';
  assert.equal(sanitizeText('token Bearer abc.def-123_+/=', 200), 'token Bearer ******');
  assert.doesNotMatch(sanitizeText('Authorization: Bearer secret-xyz', 200), /secret-xyz/);
  assert.equal(sanitizeText(`jwt=${jwt}`, 200), 'jwt=******');
  assert.equal(
    sanitizeText(
      'https://app.example/cb?access_token=tok1&password=pwd1&login_challenge=chal1&page=2',
      200
    ),
    'https://app.example/cb?access_token=******&password=******&login_challenge=******&page=2'
  );
  assert.equal(
    sanitizeText('password=my-secret; access_token: tok-99; ok=1', 200),
    'password=******; access_token:******; ok=1'
  );
  assert.equal(
    sanitizeText(
      '{"password":"secret-1","token":"secret-2","traceId":"4bf92f3577b34da6a3ce929d0e0e4736"}',
      200
    ),
    '{"password":"******","token":"******","traceId":"4bf92f3577b34da6a3ce929d0e0e4736"}'
  );
  assert.equal(sanitizeText('abcdefghij', 5), 'abcde');
});

test('logs.ts 支持 3 秒短窗口防风暴去重、结构化 traceId 写入与超长字段防二次套壳', async () => {
  const nowRef = { now: 100_000 };
  const harness = createLogsStoreHarness({
    nowRef,
    locationHref: 'https://app.example/oidc/cb?access_token=leak1&login_challenge=leak2',
  });
  const { useLogsStore, LOG_DEDUP_WINDOW_MS, sentBatches } = harness;
  assert.equal(LOG_DEDUP_WINDOW_MS, 3000);

  const store = useLogsStore(createPinia());

  // 1. 首次写入成功，脱敏 URL/message/info 并将 traceId 结构化写入 info
  assert.equal(
    store.addLog({
      type: 'error',
      message: 'request failed with Bearer secret-token',
      info: { source: 'unhandledrejection', code: 500, password: 'raw-password' },
      traceId: 'trace-dedup-001',
    }),
    true
  );
  assert.equal(store.logsList.length, 1);
  assert.equal(store.logsList[0].traceId, 'trace-dedup-001');
  assert.equal(store.logsList[0].message, 'request failed with Bearer ******');
  assert.doesNotMatch(store.logsList[0].url, /leak1|leak2/);
  const infoObj = JSON.parse(store.logsList[0].info);
  assert.equal(infoObj.traceId, 'trace-dedup-001');
  assert.equal(infoObj.source, 'unhandledrejection');
  assert.equal(infoObj.code, 500);
  assert.equal(infoObj.password, '******');

  // 2. 3 秒内相同 type + message + info 被去重拦截
  nowRef.now += 2999;
  assert.equal(
    store.addLog({
      type: 'error',
      message: 'request failed with Bearer secret-token',
      info: { source: 'unhandledrejection', code: 500, password: 'raw-password' },
      traceId: 'trace-dedup-001',
    }),
    false
  );
  assert.equal(store.logsList.length, 1);

  // 3. 超过 3 秒窗口后允许再次写入
  nowRef.now += 1;
  assert.equal(
    store.addLog({
      type: 'error',
      message: 'request failed with Bearer secret-token',
      info: { source: 'unhandledrejection', code: 500, password: 'raw-password' },
      traceId: 'trace-dedup-001',
    }),
    true
  );
  assert.equal(store.logsList.length, 2);

  // 4. 超长 filename 与大量引号 detail 预算收敛保持合法 JSON <= 500 且保留 lineno/colno
  const longFilename = `https://cdn.example/assets/app.js?token=secret-url&p=${'a'.repeat(520)}`;
  assert.equal(
    store.addLog({
      type: 'error',
      message: 'long script error',
      info: { source: 'window.error', filename: longFilename, lineno: 42, colno: 7 },
      traceId: 'trace-long-file',
    }),
    true
  );
  const longInfo = store.logsList[2].info;
  assert.ok(longInfo.length <= 500);
  assert.doesNotMatch(longInfo, /secret-url/);
  const parsedLong = JSON.parse(longInfo);
  assert.equal(parsedLong.traceId, 'trace-long-file');
  assert.equal(parsedLong.source, 'window.error');
  assert.equal(parsedLong.lineno, 42);
  assert.equal(parsedLong.colno, 7);

  assert.equal(
    store.addLog({
      type: 'error',
      message: 'escaped quotes',
      info: '"'.repeat(400),
      traceId: 'trace-quotes',
    }),
    true
  );
  assert.ok(store.logsList[3].info.length <= 500);
  assert.equal(JSON.parse(store.logsList[3].info).traceId, 'trace-quotes');

  // 5. 历史截断 JSON 在 SendLogs 中保持幂等，不触发二次套壳
  store.logsList.push({
    type: 'error',
    message: 'legacy truncated',
    stack: '',
    info: '{"traceId":"trace-legacy-1","source":"window.error","filename":"https://truncated',
    traceId: 'trace-legacy-1',
    url: 'https://app.example/',
    time: '2026-12-07 15:00:00',
  });

  await store.SendLogs();
  assert.equal(sentBatches.length, 1);
  assert.equal(sentBatches[0].length, 5);
  assert.equal(JSON.parse(sentBatches[0][0].info).traceId, 'trace-dedup-001');
  assert.equal(sentBatches[0][2].info, longInfo);
  assert.equal(JSON.parse(sentBatches[0][3].info).traceId, 'trace-quotes');
  assert.doesNotMatch(sentBatches[0][4].info, /"detail"/);
  assert.equal(store.logsList.length, 0);

  // 6. clearLogs/SendLogs 成功后去重缓存已清空，立即可再次记录
  assert.equal(
    store.addLog({
      type: 'error',
      message: 'request failed with Bearer secret-token',
      info: { source: 'unhandledrejection', code: 500, password: 'raw-password' },
      traceId: 'trace-dedup-001',
    }),
    true
  );
  assert.equal(store.logsList.length, 1);
});

test('axios.ts 大小写兼容提取 X-Trace-Id、附着 BladeBusinessError.traceId 并控制 5xx 提示', async () => {
  const nowRef = { now: 10_000 };
  const toasts = [];
  const { exports, responseFulfilled, responseRejected } = createAxiosHarness({ nowRef, toasts });
  const {
    extractTraceId,
    BladeBusinessError,
    getLastTraceContext,
    setTraceObserver,
    clearLastTraceContext,
  } = exports;

  assert.equal(extractTraceId(new AxiosHeaders({ 'X-Trace-Id': 'trace-axios-1' })), 'trace-axios-1');
  assert.equal(extractTraceId({ 'x-trace-id': 'trace-lower' }), 'trace-lower');
  assert.equal(extractTraceId({ 'X-Trace-Id': '  trace-mixed  ' }), 'trace-mixed');
  assert.equal(extractTraceId({ 'X-TRACE-ID': ['trace-arr', 'second'] }), 'trace-arr');
  assert.equal(extractTraceId(new Headers({ 'X-Trace-Id': 'trace-headers' })), 'trace-headers');
  assert.equal(extractTraceId(new Map([['X-TRACE-ID', 'trace-map']])), 'trace-map');
  assert.equal(extractTraceId({ 'x-trace-id': '   ' }), undefined);
  assert.equal(extractTraceId(null), undefined);

  const observed = [];
  setTraceObserver(ctx => observed.push(toHost(ctx)));

  await responseFulfilled({
    status: 200,
    headers: { 'X-Trace-Id': 'trace-ok-200', 'Content-Type': 'application/json' },
    config: { url: '/blade-system/user/list' },
    data: { code: 200, data: [] },
  });
  assert.equal(observed.length, 1);
  assert.equal(observed[0].traceId, 'trace-ok-200');
  assert.equal(getLastTraceContext(5000)?.traceId, 'trace-ok-200');
  nowRef.now += 6000;
  assert.equal(getLastTraceContext(5000), null);

  // 4xxxx 业务码不误判为 5xx，保持原业务提示并将 traceId 附着到 BladeBusinessError
  await assert.rejects(
    () =>
      responseFulfilled({
        status: 200,
        headers: { 'X-Trace-Id': 'trace-biz-48205' },
        config: { url: '/blade-commerce/order/submit' },
        data: { code: 48205, msg: '记录已变更' },
      }),
    err => err instanceof BladeBusinessError && err.code === 48205 && err.traceId === 'trace-biz-48205'
  );
  assert.equal(toasts.at(-1), '记录已变更');

  // HTTP 500 含原始堆栈时禁止刷屏，仅展示简洁提示与 Trace ID
  await assert.rejects(
    () =>
      responseRejected({
        isAxiosError: true,
        message: 'Request failed with status code 500',
        config: { url: '/blade-system/log/error/list' },
        response: {
          status: 500,
          headers: { 'X-TRACE-ID': 'trace-http-500' },
          data: { code: 500, msg: 'panic: nil pointer\ngoroutine 1 [running]:\nmain.go:42' },
        },
      }),
    err => err instanceof BladeBusinessError && err.code === 500 && err.traceId === 'trace-http-500'
  );
  assert.equal(toasts.at(-1), 'errors.http.requestFailed (Trace ID: trace-http-500)');

  // silentError 为 true 时不弹提示，仍附着 traceId
  const prevCount = toasts.length;
  await assert.rejects(
    () =>
      responseRejected({
        isAxiosError: true,
        message: 'Request failed with status code 502',
        config: { url: '/blade-system/health', meta: { silentError: true } },
        response: {
          status: 502,
          headers: { 'x-trace-id': 'trace-silent-502' },
          data: '<html><body>502 Bad Gateway</body></html>',
        },
      }),
    err => err instanceof BladeBusinessError && err.code === 502 && err.traceId === 'trace-silent-502'
  );
  assert.equal(toasts.length, prevCount);

  clearLastTraceContext();
  assert.equal(getLastTraceContext(), null);
});

test('error.ts 捕获 window.error 与 unhandledrejection、过滤 ResizeObserver 噪声并防重复绑定', () => {
  const nowRef = { now: 200_000 };
  const listeners = new Map();
  let addCount = 0;
  let removeCount = 0;

  const fakeWindow = {
    location: { href: 'https://app.example/monitor/log/error' },
    addEventListener: (type, fn) => {
      addCount += 1;
      const set = listeners.get(type) ?? new Set();
      set.add(fn);
      listeners.set(type, set);
    },
    removeEventListener: (type, fn) => {
      removeCount += 1;
      listeners.get(type)?.delete(fn);
    },
    dispatch: (type, event) => {
      for (const fn of listeners.get(type) ?? []) fn(event);
    },
  };

  class BladeBusinessError extends Error {
    constructor(code, message, payload, traceId) {
      super(message);
      this.name = 'BladeBusinessError';
      this.code = code;
      this.payload = payload;
      this.traceId = traceId;
    }
  }

  let recentTrace = { traceId: 'recent-trace-001', timestamp: nowRef.now };
  let traceObserver;
  const addedLogs = [];

  const { createErrorPlugin, uninstallGlobalErrorHandlers, isIgnoredRuntimeError } = loadTsModule(
    'src/error.ts',
    {
      '@/axios': {
        BladeBusinessError,
        getLastTraceContext: maxAge => {
          if (!recentTrace) return null;
          if (typeof maxAge === 'number' && nowRef.now - recentTrace.timestamp > maxAge) return null;
          return recentTrace;
        },
        setTraceObserver: fn => {
          traceObserver = fn;
        },
      },
      '@/lang': { t: key => key },
      '@/store/logs': {
        useLogsStore: () => ({
          addLog: payload => {
            addedLogs.push(toHost(payload));
            return true;
          },
        }),
      },
    },
    {
      Date: { now: () => nowRef.now },
      window: fakeWindow,
      __importMeta: { env: { DEV: false }, hot: undefined },
    },
    { mockImportMeta: true }
  );

  assert.equal(
    isIgnoredRuntimeError('ResizeObserver loop completed with undelivered notifications.'),
    true
  );
  assert.equal(isIgnoredRuntimeError('ResizeObserver loop limit exceeded'), true);
  assert.equal(isIgnoredRuntimeError('TypeError: undefined is not a function'), false);

  let unmountCb;
  const fakeApp = {
    config: {},
    onUnmount: cb => {
      unmountCb = cb;
    },
  };
  const plugin = createErrorPlugin({});
  plugin.install(fakeApp);
  plugin.install(fakeApp);
  assert.equal(addCount, 2, '重复 install 不得重复注册 window 监听器');

  // 1. ResizeObserver 噪声不入日志
  fakeWindow.dispatch('error', {
    message: 'ResizeObserver loop completed with undelivered notifications.',
    filename: 'app.js',
    lineno: 1,
    colno: 1,
  });
  assert.equal(addedLogs.length, 0);

  // 2. window.error 提取 filename/lineno/colno 并关联 30 秒内最近 TraceID
  fakeWindow.dispatch('error', {
    message: 'TypeError: x is undefined',
    filename: 'https://app.example/assets/index.js',
    lineno: 88,
    colno: 15,
    error: new TypeError('x is undefined'),
  });
  assert.equal(addedLogs.length, 1);
  assert.equal(addedLogs[0].traceId, 'recent-trace-001');
  assert.deepEqual(addedLogs[0].info, {
    source: 'window.error',
    filename: 'https://app.example/assets/index.js',
    lineno: 88,
    colno: 15,
  });

  // 3. unhandledrejection 对 BladeBusinessError 优先使用直接 traceId，不被并发请求覆盖
  traceObserver?.({ traceId: 'concurrent-other-trace', timestamp: nowRef.now });
  const bizErr = new BladeBusinessError(500, '上游超时', undefined, 'exact-biz-trace-999');
  fakeWindow.dispatch('unhandledrejection', { reason: bizErr });
  assert.equal(addedLogs.length, 2);
  assert.equal(addedLogs[1].traceId, 'exact-biz-trace-999');
  assert.equal(addedLogs[1].message, '上游超时');
  assert.equal(addedLogs[1].info.source, 'unhandledrejection');
  assert.equal(addedLogs[1].info.code, 500);
  assert.ok(addedLogs[1].stack.includes('BladeBusinessError'));

  // 4. 超过 30 秒的旧接口 TraceID 不串用到无关异常
  nowRef.now += 31_000;
  fakeWindow.dispatch('unhandledrejection', { reason: 'plain rejection string' });
  assert.equal(addedLogs.length, 3);
  assert.equal(addedLogs[2].traceId, undefined);
  assert.equal(addedLogs[2].message, 'plain rejection string');

  // 5. Vue errorHandler 正常上报
  fakeApp.config.errorHandler(new Error('vue render boom'), null, 'render function');
  assert.equal(addedLogs.length, 4);
  assert.equal(addedLogs[3].message, 'vue render boom');
  assert.deepEqual(addedLogs[3].info, { source: 'vue', detail: 'render function' });

  // 6. 卸载清理监听器并允许再次注册
  unmountCb();
  assert.equal(removeCount, 2);
  plugin.install(fakeApp);
  assert.equal(addCount, 4);
  uninstallGlobalErrorHandlers();
  assert.equal(removeCount, 4);
});

test('system-log/main.vue 与 monitor/log/usual.vue 接入按需详情、时间范围与 formatLogTime 且无违规 alert', () => {
  const mainSource = fs.readFileSync('src/components/system-log/main.vue', 'utf8');
  const usualSource = fs.readFileSync('src/views/monitor/log/usual.vue', 'utf8');

  assert.match(mainSource, /useRemoteDetail/);
  assert.match(mainSource, /getSystemLogDetail/);
  assert.match(mainSource, /type="datetimerange"/);
  assert.match(mainSource, /formatLogTime/);
  assert.match(mainSource, /:loading="detailLoading"/);
  assert.match(mainSource, /:failed="detailFailed"/);
  assert.match(mainSource, /@retry="retryDetail"/);
  assert.doesNotMatch(mainSource, /<el-alert\b/i);

  assert.match(usualSource, /type="datetimerange"/);
  assert.match(usualSource, /formatLogTime/);
  assert.match(usualSource, /toLogQueryTime/);
});
