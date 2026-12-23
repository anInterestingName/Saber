// Node 隔离测试 MSG-FE-01：axios skipProgress、统一流 404 单次降级、退避重置阈值、选主广播、60s 切页宽限与 session.revoked。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';
import ts from 'typescript';
import * as vue from 'vue';
import { createPinia, defineStore } from 'pinia';

const flush = () => new Promise(resolve => setImmediate(resolve));

const transpileFile = file =>
  ts.transpileModule(
    fs.readFileSync(file, 'utf8').replaceAll('import.meta.env.VITE_APP_NOTICE_SSE', "'true'"),
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }
  ).outputText;

const evaluateModule = (file, deps, globals = {}) => {
  const exports = {};
  vm.runInNewContext(transpileFile(file), {
    exports,
    require: name => {
      assert.ok(name in deps, `Unexpected dependency ${name}`);
      return deps[name];
    },
    ReadableStream,
    TextDecoder,
    TextEncoder,
    AbortController,
    Date,
    JSON,
    Set,
    Map,
    Promise,
    Math,
    Number,
    String,
    Array,
    Object,
    Error,
    Blob,
    ReadableStream,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    atob,
    ...globals,
  });
  return exports;
};

const encodeJwt = payload => {
  const b64 = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64(payload)}.sig`;
};

const createFakeClock = (start = 1_700_000_000_000) => {
  let now = start;
  let nextId = 1;
  const timeouts = new Map();
  const intervals = new Map();
  return {
    get now() {
      return now;
    },
    advance(ms) {
      now += ms;
    },
    Date: class FakeDate extends Date {
      constructor(...args) {
        super(...(args.length ? args : [now]));
      }
      static now() {
        return now;
      }
    },
    setTimeout: (fn, ms = 0) => {
      const id = nextId++;
      timeouts.set(id, { id, fn, ms, at: now + ms });
      return id;
    },
    clearTimeout: id => {
      timeouts.delete(id);
    },
    setInterval: (fn, ms = 0) => {
      const id = nextId++;
      intervals.set(id, { id, fn, ms });
      return id;
    },
    clearInterval: id => {
      intervals.delete(id);
    },
    timeouts,
    intervals,
    runDueTimeouts(deltaMs) {
      now += deltaMs;
      const due = [...timeouts.values()]
        .filter(item => item.at <= now)
        .sort((a, b) => a.at - b.at);
      for (const item of due) {
        if (!timeouts.has(item.id)) continue;
        timeouts.delete(item.id);
        item.fn();
      }
    },
  };
};

const createFakeBroadcastBus = () => {
  const channels = new Map();
  const posted = [];
  class FakeBroadcastChannel {
    constructor(name) {
      this.name = name;
      this.closed = false;
      this.onmessage = null;
      if (!channels.has(name)) channels.set(name, new Set());
      channels.get(name).add(this);
    }
    postMessage(data) {
      if (this.closed) return;
      posted.push({ name: this.name, data: structuredClone(data) });
      const peers = channels.get(this.name);
      if (!peers) return;
      for (const peer of peers) {
        if (peer !== this && !peer.closed && typeof peer.onmessage === 'function') {
          peer.onmessage({ data: structuredClone(data) });
        }
      }
    }
    close() {
      this.closed = true;
      channels.get(this.name)?.delete(this);
    }
  }
  return { FakeBroadcastChannel, posted, channels };
};

const createFakeLockManager = () => {
  const locks = new Map();
  const requestedNames = [];
  const tryGrant = name => {
    const state = locks.get(name);
    if (!state || state.held || state.queue.length === 0) return;
    const next = state.queue.shift();
    if (!next || next.aborted) {
      tryGrant(name);
      return;
    }
    state.held = true;
    Promise.resolve()
      .then(() => next.callback({ name }))
      .then(next.resolve, next.reject)
      .finally(() => {
        state.held = false;
        tryGrant(name);
      });
  };
  const manager = {
    request(name, optionsOrCb, maybeCb) {
      requestedNames.push(name);
      const options = typeof optionsOrCb === 'function' ? {} : optionsOrCb || {};
      const callback = typeof optionsOrCb === 'function' ? optionsOrCb : maybeCb;
      if (!locks.has(name)) locks.set(name, { held: false, queue: [] });
      const state = locks.get(name);
      return new Promise((resolve, reject) => {
        const entry = { callback, resolve, reject, aborted: false };
        if (options.signal) {
          if (options.signal.aborted) {
            reject(new Error('AbortError'));
            return;
          }
          options.signal.addEventListener(
            'abort',
            () => {
              entry.aborted = true;
              const idx = state.queue.indexOf(entry);
              if (idx >= 0) {
                state.queue.splice(idx, 1);
                reject(new Error('AbortError'));
              }
            },
            { once: true }
          );
        }
        state.queue.push(entry);
        tryGrant(name);
      });
    },
  };
  return { manager, requestedNames };
};

test('MSG-FE-01: axios meta.skipProgress 跳过 NProgress.start/done，普通请求正常触发', async () => {
  let reqFulfill;
  let reqReject;
  let resFulfill;
  let resReject;
  const progressCalls = [];

  const axiosStub = {
    defaults: { timeout: 0, validateStatus: null, withCredentials: false },
    interceptors: {
      request: {
        use(onFulfilled, onRejected) {
          reqFulfill = onFulfilled;
          reqReject = onRejected;
        },
      },
      response: {
        use(onFulfilled, onRejected) {
          resFulfill = onFulfilled;
          resReject = onRejected;
        },
      },
    },
    isCancel: err => Boolean(err?.__cancel),
    isAxiosError: err => Boolean(err?.isAxiosError),
    request: async cfg => cfg,
  };

  evaluateModule('src/axios.ts', {
    axios: { default: axiosStub, __esModule: true },
    '@/utils/util': { serialize: v => v },
    'element-plus': { ElMessage: { error() {} } },
    '@/config/website': { default: { Authorization: 'Blade-Auth', statusWhiteList: [] } },
    nprogress: {
      default: {
        configure() {},
        start: () => progressCalls.push('start'),
        done: () => progressCalls.push('done'),
      },
      __esModule: true,
    },
    'nprogress/nprogress.css': {},
    '@/utils/validate': { isURL: () => false },
    '@/config/env': { baseUrl: '' },
    '@/lang': { getCurrentLocale: () => 'zh-cn', t: k => k },
    '@/lang/locale': { toAcceptLanguage: () => 'zh-CN' },
    '@/utils/session': {
      getAuthSession: () => null,
      isSessionCurrent: () => true,
      StaleSessionError: class extends Error {},
    },
  });

  const makeHeaders = () => ({
    values: new Map(),
    set(k, v) {
      this.values.set(k.toLowerCase(), v);
    },
    delete(k) {
      this.values.delete(k.toLowerCase());
    },
    get(k) {
      return this.values.get(k.toLowerCase());
    },
  });

  // skipProgress: true 成功路径与取消/异常路径均不得触发 NProgress
  const skipCfg = {
    url: '/blade-realtime/stream',
    method: 'get',
    headers: makeHeaders(),
    meta: { skipProgress: true, silentError: true },
  };
  await reqFulfill(skipCfg);
  await resFulfill({ config: skipCfg, status: 200, headers: {}, data: { code: 200, data: {} } });
  await assert.rejects(() => reqReject({ isAxiosError: true, config: skipCfg }));
  await assert.rejects(() =>
    resReject({ isAxiosError: true, __cancel: true, config: skipCfg, message: 'canceled' })
  );
  assert.deepEqual(progressCalls, []);

  // 普通请求正常触发 start / done
  const normalCfg = {
    url: '/blade-desk/notice/list',
    method: 'get',
    headers: makeHeaders(),
  };
  await reqFulfill(normalCfg);
  await resFulfill({ config: normalCfg, status: 200, headers: {}, data: { code: 200, data: {} } });
  assert.deepEqual(progressCalls, ['start', 'done']);
});

test('MSG-FE-01: openRealtimeStream 优先 /blade-realtime/stream，404 单次降级旧路径且携带 skipProgress', async () => {
  class FakeBladeBusinessError extends Error {
    constructor(code, msg) {
      super(msg);
      this.code = code;
    }
  }
  const calls = [];
  let behavior = 'ok';
  const api = evaluateModule('src/api/realtime.ts', {
    '@/axios': {
      BladeBusinessError: FakeBladeBusinessError,
      default: async config => {
        calls.push(config);
        if (behavior === 'first-404' && config.url === '/blade-realtime/stream') {
          throw new FakeBladeBusinessError(404, 'not found');
        }
        if (behavior === 'both-404') {
          throw new FakeBladeBusinessError(404, 'not found');
        }
        if (behavior === 'first-403') {
          throw new FakeBladeBusinessError(403, 'forbidden');
        }
        return { data: new ReadableStream({ start() {} }), headers: { 'content-type': 'text/event-stream' } };
      },
      __esModule: true,
    },
  });

  const plain = value => JSON.parse(JSON.stringify(value));
  const controller = new AbortController();
  await api.openRealtimeStream(controller.signal);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/blade-realtime/stream');
  assert.deepEqual(plain(calls[0].meta), { silentError: true, skipProgress: true });

  calls.length = 0;
  behavior = 'first-404';
  await api.openRealtimeStream(controller.signal);
  assert.deepEqual(
    calls.map(item => item.url),
    ['/blade-realtime/stream', '/blade-desk/notice/stream']
  );
  assert.deepEqual(plain(calls[1].meta), { silentError: true, skipProgress: true });

  calls.length = 0;
  behavior = 'both-404';
  await assert.rejects(() => api.openRealtimeStream(controller.signal), err => err.code === 404);
  assert.equal(calls.length, 2, '旧路径也 404 时不得循环降级');

  calls.length = 0;
  behavior = 'first-403';
  await assert.rejects(() => api.openRealtimeStream(controller.signal), err => err.code === 403);
  assert.equal(calls.length, 1, '非 404 错误不得降级请求旧路径');
});

test('MSG-FE-01: noticeStream 常量与退避重置阈值（≥120s 且 ≥2 帧）边界精确', () => {
  const utils = evaluateModule('src/utils/noticeStream.ts', {
    '@/lang': { t: k => k },
  });
  assert.equal(utils.REALTIME_IDLE_TIMEOUT_MS, 65000);
  assert.equal(utils.REALTIME_HIDDEN_GRACE_MS, 60000);
  assert.equal(utils.REALTIME_STABLE_DURATION_MS, 120000);
  assert.equal(utils.REALTIME_STABLE_MIN_FRAMES, 2);
  assert.equal(utils.REALTIME_MAX_RETRY_ATTEMPTS, 6);

  assert.equal(utils.shouldResetRealtimeAttempt(0, 200000, 5), false);
  assert.equal(utils.shouldResetRealtimeAttempt(1000, 120999, 2), false);
  assert.equal(utils.shouldResetRealtimeAttempt(1000, 121000, 1), false);
  assert.equal(utils.shouldResetRealtimeAttempt(1000, 121000, 2), true);
  assert.equal(utils.shouldResetRealtimeAttempt(1000, 300000, 10), true);
});

const createRealtimeTab = ({
  bus,
  locks,
  clock,
  sessionRef,
  docState = { visibilityState: 'visible' },
  navState = { onLine: true },
  onOpenStream,
  onExpired = () => {},
}) => {
  const docListeners = new Map();
  const winListeners = new Map();
  const sessionListeners = new Set();
  const utils = evaluateModule('src/utils/noticeStream.ts', {
    '@/lang': { t: k => k },
  });
  const inbox = {
    start() {},
    fetchSummary: async () => {},
    handleRealtimeMessage() {},
    handleRealtimeResolved() {},
  };
  const navigatorObj = {
    get onLine() {
      return navState.onLine;
    },
    ...(locks ? { locks: locks.manager } : {}),
  };
  const realtimeMod = evaluateModule(
    'src/store/realtime.ts',
    {
      vue,
      pinia: { defineStore },
      '@/axios': {
        BladeBusinessError: class extends Error {
          constructor(code, msg) {
            super(msg);
            this.code = code;
          }
        },
        notifySessionExpired: async () => {
          onExpired();
        },
      },
      '@/api/realtime': {
        openRealtimeStream: onOpenStream,
      },
      '@/lang': { t: k => k },
      '@/store/inbox': { useInboxStore: () => inbox },
      '@/utils/noticeStream': {
        ...utils,
        consumeNoticeFrames: async (stream, signal, onFrame, onActivity, onHeartbeat) => {
          await stream.__driver(signal, onFrame, onActivity, onHeartbeat);
        },
        noticeRetryDelay: () => 500,
      },
      '@/utils/session': {
        getAuthSession: () => sessionRef.current,
        subscribeAuthSession: fn => {
          sessionListeners.add(fn);
          return () => sessionListeners.delete(fn);
        },
      },
    },
    {
      Date: clock.Date,
      setTimeout: clock.setTimeout,
      clearTimeout: clock.clearTimeout,
      setInterval: clock.setInterval,
      clearInterval: clock.clearInterval,
      BroadcastChannel: bus ? bus.FakeBroadcastChannel : undefined,
      navigator: navigatorObj,
      document: {
        get visibilityState() {
          return docState.visibilityState;
        },
        addEventListener: (event, fn) => {
          if (!docListeners.has(event)) docListeners.set(event, new Set());
          docListeners.get(event).add(fn);
        },
        removeEventListener: (event, fn) => {
          docListeners.get(event)?.delete(fn);
        },
      },
      window: {
        addEventListener: (event, fn) => {
          if (!winListeners.has(event)) winListeners.set(event, new Set());
          winListeners.get(event).add(fn);
        },
        removeEventListener: (event, fn) => {
          winListeners.get(event)?.delete(fn);
        },
      },
    }
  );
  const compatMod = evaluateModule('src/store/noticeRealtime.ts', {
    pinia: { defineStore, storeToRefs: vue.toRefs },
    '@/store/realtime': realtimeMod,
  });
  const pinia = createPinia();
  const store = realtimeMod.useRealtimeStore(pinia);
  const compatStore = compatMod.useNoticeRealtimeStore(pinia);
  return {
    store,
    compatStore,
    docState,
    navState,
    emitVisibility: state => {
      docState.visibilityState = state;
      for (const fn of docListeners.get('visibilitychange') || []) fn();
    },
    emitOnline: () => {
      navState.onLine = true;
      for (const fn of winListeners.get('online') || []) fn();
    },
    emitSession: next => {
      sessionRef.current = next;
      for (const fn of sessionListeners) fn(next);
    },
  };
};

const makeStreamResponse = driver => {
  const stream = new ReadableStream({ start() {} });
  stream.__driver = driver;
  return { data: stream, headers: { 'content-type': 'text/event-stream' } };
};

test('MSG-FE-01: 多标签单连接选主、脱敏广播全部事件、Leader 关闭后 Follower 自动接管', async () => {
  const clock = createFakeClock();
  const bus = createFakeBroadcastBus();
  const locks = createFakeLockManager();
  const token = encodeJwt({ tenant_id: '100001', user_id: '9001' });
  const sessionRef = { current: { generation: 'gen-1', tenantId: '100001', accessToken: token } };

  let openCount = 0;
  let activeFrameHandler;
  let activeStreamFinish;
  const openStream = async signal => {
    openCount += 1;
    return makeStreamResponse((_sig, onFrame) => {
      activeFrameHandler = onFrame;
      return new Promise(resolve => {
        activeStreamFinish = resolve;
        signal.addEventListener('abort', () => resolve(), { once: true });
      });
    });
  };

  const tab1 = createRealtimeTab({ bus, locks, clock, sessionRef, onOpenStream: openStream });
  const tab2 = createRealtimeTab({ bus, locks, clock, sessionRef, onOpenStream: openStream });
  const tab1Events = [];
  const tab2Events = [];
  for (const ev of [
    'connected',
    'resync',
    'notice.published',
    'notice.deleted',
    'inbox.message',
    'inbox.resolved',
    'payment.updated',
  ]) {
    tab1.store.onEvent(ev, (payload, meta) => tab1Events.push({ ev, payload, meta }));
    tab2.store.onEvent(ev, (payload, meta) => tab2Events.push({ ev, payload, meta }));
  }

  tab1.store.start();
  await flush();
  await flush();
  tab2.store.start();
  await flush();
  await flush();

  assert.equal(openCount, 1, '双标签页应仅建立 1 条 SSE 连接');
  assert.equal(tab1.store.isLeader, true);
  assert.equal(tab2.store.isLeader, false);
  assert.equal(tab1.compatStore.isLeader, true, '兼容 store 必须共享同一底层单连接实例');
  assert.ok(locks.requestedNames[0].endsWith('saber-realtime-leader:100001:9001'));

  // 首连 connected 帧（reconnect: false）
  activeFrameHandler({ id: '', event: 'connected', data: JSON.stringify({ server_time: 't1' }) });
  assert.equal(tab1.store.status, 'online');
  assert.equal(tab2.store.status, 'online');
  assert.deepEqual(JSON.parse(JSON.stringify(tab1Events[0].payload)), {
    reconnect: false,
    server_time: 't1',
  });
  assert.equal(tab2Events[0].meta.fromBroadcast, true);

  // 分发并广播各类业务帧，跨租户帧被忽略
  activeFrameHandler({
    id: 'p1',
    event: 'payment.updated',
    data: JSON.stringify({
      tenant_id: '100001',
      buyer_id: '9001',
      biz_type: 'RECHARGE',
      biz_id: '555',
      state: 'PAID',
      credit_state: 'CREDITED',
    }),
  });
  activeFrameHandler({
    id: 'p-wrong-tenant',
    event: 'payment.updated',
    data: JSON.stringify({ tenant_id: '999999', biz_type: 'RECHARGE', biz_id: '666', state: 'PAID' }),
  });
  activeFrameHandler({
    id: 'nd1',
    event: 'notice.deleted',
    data: JSON.stringify({ tenant_id: '100001', notice_ids: ['101', '102'] }),
  });
  activeFrameHandler({
    id: 'im1',
    event: 'inbox.message',
    data: JSON.stringify({
      id: 'm1',
      tenant_id: '100001',
      event_type: 'PAYMENT_REFUND_RESULT',
      biz_type: 'PAYMENT_REFUND',
      biz_id: '777',
      title: '退款结果',
      sync_seq: 42,
    }),
  });
  activeFrameHandler({
    id: 'ir1',
    event: 'inbox.resolved',
    data: JSON.stringify({
      tenant_id: '100001',
      biz_type: 'PAYMENT_REFUND',
      biz_id: '777',
      sync_seq: 43,
    }),
  });

  assert.equal(tab1Events.filter(item => item.ev === 'payment.updated').length, 1);
  assert.equal(tab2Events.filter(item => item.ev === 'payment.updated').length, 1);
  assert.deepEqual(tab2Events.find(item => item.ev === 'notice.deleted').payload.notice_ids, [
    '101',
    '102',
  ]);
  assert.equal(tab2Events.find(item => item.ev === 'inbox.message').payload.sync_seq, 42);
  assert.equal(tab2Events.find(item => item.ev === 'inbox.resolved').payload.sync_seq, 43);

  // 严禁在 BroadcastChannel 消息或锁/频道名中出现 Token 明文
  const serializedBus = JSON.stringify(bus.posted);
  assert.equal(serializedBus.includes(token), false);
  assert.equal(serializedBus.includes('accessToken'), false);
  assert.equal(serializedBus.includes('refreshToken'), false);

  // Leader 切后台但 Follower 仍可见时，超过 60s 仍不断流
  tab1.emitVisibility('hidden');
  clock.runDueTimeouts(120_000);
  assert.equal(tab1.store.status, 'online');

  // Leader 关闭后，Follower 自动接管并建连，且接管后的 connected 帧必须标记 reconnect: true 以触发收件箱增量同步
  tab1.store.stop();
  await flush();
  await flush();
  await flush();
  assert.equal(tab2.store.isLeader, true);
  assert.equal(openCount, 2);
  activeFrameHandler({ id: '', event: 'connected', data: JSON.stringify({ server_time: 't2' }) });
  const tab2ConnectedEvents = tab2Events.filter(item => item.ev === 'connected');
  assert.equal(tab2ConnectedEvents.length, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(tab2ConnectedEvents[1].payload)), {
    reconnect: true,
    server_time: 't2',
  });
  activeStreamFinish?.();
  tab2.store.stop();
});

test('MSG-FE-01: Leader 先切后台、Follower 后切后台（或崩溃过期）后均在 60s 宽限期后暂停', async () => {
  const clock = createFakeClock();
  const bus = createFakeBroadcastBus();
  const locks = createFakeLockManager();
  const token = encodeJwt({ tenant_id: '100001', user_id: '9002' });
  const sessionRef = { current: { generation: 'gen-hide', tenantId: '100001', accessToken: token } };

  let activeFrameHandler;
  const openStream = async signal =>
    makeStreamResponse((_sig, onFrame) => {
      activeFrameHandler = onFrame;
      return new Promise(resolve => {
        signal.addEventListener('abort', () => resolve(), { once: true });
      });
    });

  const tab1 = createRealtimeTab({ bus, locks, clock, sessionRef, onOpenStream: openStream });
  const tab2 = createRealtimeTab({ bus, locks, clock, sessionRef, onOpenStream: openStream });

  tab1.store.start();
  await flush();
  await flush();
  tab2.store.start();
  await flush();
  await flush();

  activeFrameHandler({ id: '', event: 'connected', data: '{}' });
  assert.equal(tab1.store.status, 'online');

  // 1) Leader 先切后台：此时 Follower 仍可见，超过 60s 仍保持 online
  tab1.emitVisibility('hidden');
  clock.runDueTimeouts(65_000);
  assert.equal(tab1.store.status, 'online');

  // 2) Follower 后切后台：Leader 立即进入 60s 宽限期，满 60s 后暂停
  tab2.emitVisibility('hidden');
  clock.runDueTimeouts(59_000);
  assert.equal(tab1.store.status, 'online');
  clock.runDueTimeouts(1_000);
  assert.equal(tab1.store.status, 'paused');

  // 3) 独立验证 Follower 崩溃失联（不发 bye、不发新 presence），TTL 过期后由 presenceTimer 复检并启动 60s 宽限暂停
  tab1.store.stop();
  tab2.store.stop();
  const clock2 = createFakeClock();
  const bus2 = createFakeBroadcastBus();
  const locks2 = createFakeLockManager();
  let frameHandler2;
  let activity2;
  const openStream2 = async signal =>
    makeStreamResponse((_sig, onFrame, onActivity) => {
      frameHandler2 = onFrame;
      activity2 = onActivity;
      return new Promise(resolve => {
        signal.addEventListener('abort', () => resolve(), { once: true });
      });
    });
  const leaderTab = createRealtimeTab({
    bus: bus2,
    locks: locks2,
    clock: clock2,
    sessionRef,
    onOpenStream: openStream2,
  });
  leaderTab.store.start();
  await flush();
  await flush();
  frameHandler2({ id: '', event: 'connected', data: '{}' });
  // 注入一个曾可见的远端 Follower 心跳（模拟之后崩溃失联）
  const ghostChannel = new bus2.FakeBroadcastChannel('saber-realtime:100001:9002');
  ghostChannel.postMessage({
    type: 'presence',
    senderId: 'ghost-tab',
    scopeKey: '100001:9002',
    visible: true,
    online: true,
    ts: clock2.now,
  });
  leaderTab.emitVisibility('hidden');
  clock2.advance(61_000); // 超过 60s peer TTL
  activity2(); // 模拟服务端 25s 心跳保持流活跃
  for (const timer of clock2.intervals.values()) {
    if (timer.ms === 20_000) timer.fn();
  }
  clock2.runDueTimeouts(59_000);
  activity2();
  assert.equal(leaderTab.store.status, 'online');
  clock2.runDueTimeouts(1_000);
  assert.equal(leaderTab.store.status, 'paused');
  ghostChannel.close();
  leaderTab.store.stop();
});

test('MSG-FE-01: 退避计数仅在 ≥120s 且 ≥2 帧时重置，连续失败 6 次进入 paused，idleTimer 为 65s', async () => {
  const clock = createFakeClock();
  const sessionRef = {
    current: { generation: 'g-backoff', tenantId: '100001', accessToken: 'opaque-tok' },
  };
  let openCount = 0;
  let currentFinish;
  let currentOnFrame;
  let abortedAt65s = false;
  const connectedEvents = [];

  const tab = createRealtimeTab({
    bus: null,
    locks: null, // 同时验证无 navigator.locks / BroadcastChannel 平滑降级直连
    clock,
    sessionRef,
    onOpenStream: async signal => {
      openCount += 1;
      signal.addEventListener(
        'abort',
        () => {
          abortedAt65s = true;
        },
        { once: true }
      );
      return makeStreamResponse((_sig, onFrame) => {
        currentOnFrame = onFrame;
        return new Promise(resolve => {
          currentFinish = resolve;
          signal.addEventListener('abort', () => resolve(), { once: true });
        });
      });
    },
  });
  tab.store.onEvent('connected', payload => connectedEvents.push(payload));
  tab.store.start();
  await flush();
  assert.equal(tab.store.isLeader, true);
  assert.equal(openCount, 1);

  // 1) idleTimer 在 64s 时不超时，65s 时触发 abort
  clock.runDueTimeouts(64_000);
  assert.equal(abortedAt65s, false);
  clock.runDueTimeouts(1_000);
  assert.equal(abortedAt65s, true);
  await flush();
  clock.runDueTimeouts(500);
  await flush();
  assert.equal(openCount, 2);

  // 2) 存活 150s 但仅 1 帧（只有 connected），断开不重置退避，累计 6 次重试后（第 7 次断流）paused
  for (let i = 0; i < 6; i += 1) {
    currentOnFrame({ id: '', event: 'connected', data: '{}' });
    clock.advance(150_000);
    currentFinish();
    await flush();
    if (i < 5) {
      assert.equal(tab.store.status, 'retrying');
      clock.runDueTimeouts(500);
      await flush();
    }
  }
  assert.equal(tab.store.status, 'paused', '超过 6 次重试且未达稳定阈值后应进入 paused');
  assert.equal(connectedEvents[0].reconnect, false);
  assert.equal(connectedEvents[1].reconnect, true);

  // 3) 手动 retry 后存活 ≥120s 且收到 ≥2 帧，断开后清零 attempt 并回到 retrying（而非 paused）
  tab.store.retry();
  await flush();
  currentOnFrame({ id: '', event: 'connected', data: '{}' });
  currentOnFrame({ id: 'n1', event: 'resync', data: '{}' });
  clock.advance(120_000);
  currentFinish();
  await flush();
  assert.equal(tab.store.status, 'retrying');
  tab.store.stop();
});

test('MSG-FE-01: session.revoked 立即停连、剥离 token_digest、广播并调用 notifySessionExpired，不再重连', async () => {
  const clock = createFakeClock();
  const bus = createFakeBroadcastBus();
  const locks = createFakeLockManager();
  const token = encodeJwt({ tenant_id: '100001', user_id: '777' });
  const sessionRef = { current: { generation: 'gen-r', tenantId: '100001', accessToken: token } };

  let openCount = 0;
  let aborted = false;
  let expiredCalls = 0;
  let frameHandler;
  const tab1 = createRealtimeTab({
    bus,
    locks,
    clock,
    sessionRef,
    onExpired: () => {
      expiredCalls += 1;
    },
    onOpenStream: async signal => {
      openCount += 1;
      signal.addEventListener('abort', () => {
        aborted = true;
      });
      return makeStreamResponse((_sig, onFrame) => {
        frameHandler = onFrame;
        return new Promise(resolve => {
          signal.addEventListener('abort', () => resolve(), { once: true });
        });
      });
    },
  });
  let tab2Expired = 0;
  const tab2 = createRealtimeTab({
    bus,
    locks,
    clock,
    sessionRef,
    onExpired: () => {
      tab2Expired += 1;
    },
    onOpenStream: async () => {
      openCount += 1;
      return makeStreamResponse(() => new Promise(() => {}));
    },
  });

  const revokedPayloads = [];
  tab1.store.onEvent('session.revoked', p => revokedPayloads.push(p));

  tab1.store.start();
  await flush();
  await flush();
  tab2.store.start();
  await flush();
  await flush();

  frameHandler({
    id: 'rev-1',
    event: 'session.revoked',
    data: JSON.stringify({
      tenant_id: '100001',
      user_id: '777',
      reason: 'logout',
      token_digest: 'deadbeef01234567',
    }),
  });
  await flush();

  assert.equal(aborted, true);
  assert.equal(tab1.store.status, 'off');
  assert.equal(tab2.store.status, 'off');
  assert.equal(expiredCalls, 1);
  assert.equal(tab2Expired, 1);
  assert.equal('token_digest' in revokedPayloads[0], false);
  assert.equal(JSON.stringify(bus.posted).includes('deadbeef01234567'), false);

  // 同会话代际下的 retry / visibility / online / session 推送均不得重连
  tab1.store.retry();
  tab1.emitVisibility('visible');
  tab1.emitOnline();
  tab1.emitSession({ generation: 'gen-r', tenantId: '100001', accessToken: token });
  await flush();
  assert.equal(openCount, 1);

  // 切换为新会话代际后恢复建连
  tab1.emitSession({ generation: 'gen-new', tenantId: '100001', accessToken: token });
  await flush();
  await flush();
  assert.equal(openCount, 2);

  tab1.store.stop();
  tab2.store.stop();
});

test('P1-7: consumeNoticeFrames 解析 : heartbeat 触发回调；静默健康流连续 7 次 30m 轮转不永久 paused', async () => {
  // 1) 验证真实 consumeNoticeFrames 对注释心跳触发 onHeartbeat 而不触发 onFrame
  const utils = evaluateModule('src/utils/noticeStream.ts', {
    '@/lang': { t: k => k },
  });
  const encoder = new TextEncoder();
  const frames = [];
  let heartbeats = 0;
  let activities = 0;
  const rawStream = new ReadableStream({
    start(ctrl) {
      ctrl.enqueue(encoder.encode('event: connected\ndata: {}\n\n: heartbeat\n\n: heartbeat\n\n'));
      ctrl.close();
    },
  });
  await utils.consumeNoticeFrames(
    rawStream,
    new AbortController().signal,
    frame => frames.push(frame),
    () => {
      activities += 1;
    },
    () => {
      heartbeats += 1;
    }
  );
  assert.equal(frames.length, 1);
  assert.equal(heartbeats, 2);
  assert.ok(activities >= 1);

  // 2) 静默健康流每 30m 轮转（仅有 connected + : heartbeat，无业务帧）连续 7 次仍保持 retrying 不 paused
  const clock = createFakeClock();
  const sessionRef = {
    current: { generation: 'g-hb', tenantId: '100001', accessToken: 'opaque-hb' },
  };
  let openCount = 0;
  let currentFinish;
  let currentOnFrame;
  let currentOnHeartbeat;
  const tab = createRealtimeTab({
    bus: null,
    locks: null,
    clock,
    sessionRef,
    onOpenStream: async signal => {
      openCount += 1;
      return makeStreamResponse((_sig, onFrame, _onActivity, onHeartbeat) => {
        currentOnFrame = onFrame;
        currentOnHeartbeat = onHeartbeat;
        return new Promise(resolve => {
          currentFinish = resolve;
          signal.addEventListener('abort', () => resolve(), { once: true });
        });
      });
    },
  });
  tab.store.start();
  await flush();
  for (let i = 0; i < 7; i += 1) {
    currentOnFrame({ id: '', event: 'connected', data: '{}' });
    currentOnHeartbeat();
    clock.advance(30 * 60 * 1000);
    currentFinish();
    await flush();
    assert.equal(tab.store.status, 'retrying', `第 ${i + 1} 次静默健康轮转后应清零退避而非 paused`);
    clock.runDueTimeouts(500);
    await flush();
  }
  assert.equal(openCount, 8);
  tab.store.stop();
});

test('P1-8: 退避超 6 次进入 paused 后 controller 已清空，切回前台自动恢复重连', async () => {
  const clock = createFakeClock();
  const sessionRef = {
    current: { generation: 'g-paused', tenantId: '100001', accessToken: 'opaque-p' },
  };
  let openCount = 0;
  let currentFinish;
  const tab = createRealtimeTab({
    bus: null,
    locks: null,
    clock,
    sessionRef,
    onOpenStream: async signal => {
      openCount += 1;
      return makeStreamResponse(() => {
        return new Promise(resolve => {
          currentFinish = resolve;
          signal.addEventListener('abort', () => resolve(), { once: true });
        });
      });
    },
  });
  tab.store.start();
  await flush();
  // 连续 7 次短断流 -> 第 7 次进入 paused
  for (let i = 0; i < 7; i += 1) {
    currentFinish();
    await flush();
    if (i < 6) {
      clock.runDueTimeouts(500);
      await flush();
    }
  }
  assert.equal(tab.store.status, 'paused');
  const countWhenPaused = openCount;

  // 切回前台应能立即自动重连（旧实现因 controller 未置空永不恢复）
  tab.emitVisibility('visible');
  await flush();
  assert.equal(openCount, countWhenPaused + 1);
  tab.store.stop();
});

test('P1-9: Follower 收到相同 latest ID 状态快照不重复触发 watch；抢锁先成 Leader 后仍拦截 session.revoked', async () => {
  const clock = createFakeClock();
  const bus = createFakeBroadcastBus();
  const locks = createFakeLockManager();
  const token = encodeJwt({ tenant_id: '100001', user_id: '888' });
  const sessionRef = { current: { generation: 'g-race', tenantId: '100001', accessToken: token } };

  let openCount = 0;
  let activeFrameHandler;
  let tab2Expired = 0;
  const tab1 = createRealtimeTab({
    bus,
    locks,
    clock,
    sessionRef,
    onOpenStream: async signal => {
      openCount += 1;
      return makeStreamResponse((_sig, onFrame) => {
        activeFrameHandler = onFrame;
        return new Promise(resolve => {
          signal.addEventListener('abort', () => resolve(), { once: true });
        });
      });
    },
  });
  const tab2 = createRealtimeTab({
    bus,
    locks,
    clock,
    sessionRef,
    onExpired: () => {
      tab2Expired += 1;
    },
    onOpenStream: async signal => {
      openCount += 1;
      return makeStreamResponse(() => new Promise(resolve => {
        signal.addEventListener('abort', () => resolve(), { once: true });
      }));
    },
  });

  let latestWatchCount = 0;
  const stopWatch = vue.watch(
    () => tab2.store.latest,
    val => {
      if (val) latestWatchCount += 1;
    }
  );

  tab1.store.start();
  await flush();
  await flush();
  tab2.store.start();
  await flush();
  await flush();

  // P1-9a: 广播公告后，模拟每 20s presence 心跳触发重复 status 快照携带相同 latest ID
  activeFrameHandler({
    id: 'n-1',
    event: 'notice.published',
    data: JSON.stringify({ id: '9001', tenant_id: '100001', title: '系统维护' }),
  });
  await flush();
  assert.equal(latestWatchCount, 1);

  const probe = new bus.FakeBroadcastChannel('saber-realtime:100001:888');
  probe.postMessage({
    type: 'presence',
    senderId: 'probe-tab',
    scopeKey: '100001:888',
    visible: true,
    online: true,
    ts: clock.now,
  });
  probe.postMessage({
    type: 'presence',
    senderId: 'probe-tab',
    scopeKey: '100001:888',
    visible: true,
    online: true,
    ts: clock.now + 20_000,
  });
  await flush();
  assert.equal(latestWatchCount, 1, '相同公告 ID 的 status 快照不得重复触发 latest watch');

  // P1-9b: 模拟 Follower 先抢到释放的锁变成 Leader，随后才收到异步广播的 session.revoked
  tab1.store.stop();
  await flush();
  await flush();
  await flush();
  assert.equal(tab2.store.isLeader, true);
  assert.equal(openCount, 2);

  probe.postMessage({
    type: 'event',
    senderId: 'old-leader',
    scopeKey: '100001:888',
    event: 'session.revoked',
    id: 'rev-late',
    payload: { tenant_id: '100001', user_id: '888', reason: 'logout' },
  });
  await flush();
  assert.equal(tab2.store.status, 'off');
  assert.equal(tab2Expired, 1, '已接管为 Leader 的标签页仍必须拦截异步到达的 session.revoked');

  stopWatch();
  probe.close();
  tab2.store.stop();
});
