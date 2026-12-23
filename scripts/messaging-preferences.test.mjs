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

const mountTopInbox = ({
  preferences = [],
  savePrefImpl = async input => ({ ...input }),
  getQuietHoursImpl = async () => ({
    quiet_hours_enabled: true,
    quiet_start_min: 1320,
    quiet_end_min: 480,
    timezone: 'Asia/Shanghai',
  }),
  saveQuietHoursImpl = async data => data,
} = {}) => {
  const raw = fs.readFileSync('src/page/index/top/top-inbox.vue', 'utf8');
  const parsed = parse(raw, { filename: 'src/page/index/top/top-inbox.vue' });
  const scriptSetup = parsed.descriptor.scriptSetup?.content ?? '';
  const returnNames = [];
  for (const match of scriptSetup.matchAll(/^(?:const|let|function)\s+([a-zA-Z0-9_$]+)/gm)) {
    returnNames.push(match[1]);
  }
  const uniqueNames = [...new Set(returnNames)];

  const prefRef = vue.ref(preferences);
  const storeState = {
    items: vue.ref([]),
    total: vue.ref(0),
    current: vue.ref(1),
    pageSize: vue.ref(20),
    unreadCount: vue.ref(0),
    openCount: vue.ref(0),
    preferences: prefRef,
    loading: vue.ref(false),
    preferencesLoading: vue.ref(false),
    start() {},
    fetchInbox: async () => null,
    fetchPreferences: async () => prefRef.value,
    savePreference: async input => {
      const saved = await savePrefImpl(input);
      prefRef.value = prefRef.value.map(item =>
        item.event_type === saved.event_type ? { ...item, ...saved } : item
      );
      return saved;
    },
    markRead: async () => null,
    markAllRead: async () => null,
  };

  const successMessages = [];
  const deps = {
    vue: { ...vue, onMounted() {}, onBeforeUnmount() {} },
    pinia: { storeToRefs: s => s },
    'vue-i18n': { useI18n: () => ({ t: (k, params) => (params ? `${k}:${JSON.stringify(params)}` : k), te: () => true }) },
    'vue-router': { useRouter: () => ({ push: async () => {} }) },
    dayjs: { default: v => ({ isValid: () => Boolean(v), format: () => String(v || '') }) },
    '@element-plus/icons-vue': { Bell: {}, Refresh: {} },
    '@/api/notif': {
      getQuietHours: getQuietHoursImpl,
      saveQuietHours: saveQuietHoursImpl,
    },
    '@/components/detail-drawer/main.vue': { default: {} },
    '@/components/inline-hint/main.vue': { default: {} },
    '@/components/status-tag/main.vue': { default: {} },
    '@/store/inbox': { useInboxStore: () => storeState },
    '@/utils/feedback': {
      showSuccessMessage: msg => successMessages.push(msg),
    },
    '@/utils/inboxRoute': { resolveInboxTarget: () => null },
  };

  const scope = vue.effectScope();
  const state = scope.run(() =>
    vm.runInNewContext(`(function(){${transpile(scriptSetup)}\nreturn ({ ${uniqueNames.join(', ')} });})()`, {
      exports: {},
      require: name => {
        assert.ok(name in deps, `Unexpected dependency ${name} in top-inbox.vue`);
        return deps[name];
      },
      defineProps: () => ({ primary: true }),
      withDefaults: (obj, defaults) => ({ ...defaults, ...obj }),
      Intl,
      Date,
      JSON,
      Map,
      Math,
      Number,
      Promise,
      RegExp,
      Set,
      String,
      Array,
      Object,
      Boolean,
      window: { addEventListener() {}, removeEventListener() {} },
    })
  );

  return {
    template: parsed.descriptor.template?.content ?? '',
    state,
    prefRef,
    successMessages,
    dispose: () => scope.stop(),
  };
};

test('MSG-FE-04: notif/index.ts 与 desk/inbox.ts 请求契约严格对齐 MSG-BE-04', async () => {
  const requests = [];
  const requestStub = {
    get: async (url, config) => {
      requests.push({ method: 'get', url, ...config });
      return { data: { data: { quiet_hours_enabled: false, quiet_start_min: 1320, quiet_end_min: 480, timezone: 'Asia/Shanghai' } } };
    },
    post: async (url, data, config) => {
      requests.push({ method: 'post', url, data, ...config });
      return { data: { data } };
    },
  };

  const notifApi = evaluateTs('src/api/notif/index.ts', { '@/axios': { default: requestStub } });
  const inboxApi = evaluateTs('src/api/desk/inbox.ts', { '@/axios': { default: requestStub } });

  await notifApi.getQuietHours(true);
  assert.deepEqual(normalize(requests.at(-1)), {
    method: 'get',
    url: '/blade-notif/preferences/quiet-hours',
    meta: { silentError: true },
  });

  await notifApi.saveQuietHours({
    quiet_hours_enabled: true,
    quiet_start_min: 1320,
    quiet_end_min: 480,
    timezone: 'Asia/Shanghai',
  });
  assert.deepEqual(normalize(requests.at(-1)), {
    method: 'post',
    url: '/blade-notif/preferences/quiet-hours',
    data: {
      quiet_hours_enabled: true,
      quiet_start_min: 1320,
      quiet_end_min: 480,
      timezone: 'Asia/Shanghai',
    },
    meta: { silentError: false },
  });

  await inboxApi.saveNotificationPreference({
    event_type: 'PAYMENT_REFUND_RESULT',
    inbox_enabled: true,
    email_enabled: true,
    email_digest_mode: 'DIGEST_5M',
  });
  assert.deepEqual(normalize(requests.at(-1)), {
    method: 'post',
    url: '/blade-desk/inbox/preferences',
    data: {
      event_type: 'PAYMENT_REFUND_RESULT',
      inbox_enabled: true,
      email_enabled: true,
      email_digest_mode: 'DIGEST_5M',
    },
    meta: { silentError: false },
  });
});

test('MSG-FE-04: top-inbox.vue 支持强触达只读锁、邮件聚合频率与失败回退原态', async () => {
  const savedCalls = [];
  let failNextSave = false;
  const mounted = mountTopInbox({
    preferences: [
      {
        event_type: 'PAYMENT_REFUND_RESULT',
        inbox_enabled: true,
        email_enabled: false,
        email_digest_mode: 'IMMEDIATE',
        mandatory: true,
      },
      {
        event_type: 'PAYMENT_REFUND_PENDING',
        inbox_enabled: true,
        email_enabled: true,
        email_digest_mode: 'DIGEST_5M',
        mandatory: false,
      },
    ],
    savePrefImpl: async input => {
      savedCalls.push(normalize(input));
      if (failNextSave) throw new Error('conflict');
      return input;
    },
  });

  // 模板不再保留禁用预留态，具备强触达 neutral StatusTag 与 InlineHint
  assert.equal(mounted.template.includes('inbox-pref-row--reserved'), false);
  assert.equal(mounted.template.includes('prefEmailReservedHint'), false);
  assert.equal(mounted.template.includes('tone="neutral"'), true);
  assert.equal(mounted.template.includes('<inline-hint'), true);

  // 强触达事件禁止关闭站内信
  mounted.state.handleToggleInboxPref(mounted.prefRef.value[0], false);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(savedCalls.length, 0);

  // 启用邮件通知与切换聚合频率
  mounted.state.handleToggleEmailPref(mounted.prefRef.value[0], true);
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.deepEqual(savedCalls.at(-1), {
    event_type: 'PAYMENT_REFUND_RESULT',
    inbox_enabled: true,
    email_enabled: true,
    email_digest_mode: 'IMMEDIATE',
  });
  assert.equal(mounted.prefRef.value[0].email_enabled, true);

  mounted.state.handleChangeDigestMode(mounted.prefRef.value[0], 'DIGEST_1H');
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(mounted.prefRef.value[0].email_digest_mode, 'DIGEST_1H');

  // 并发失败/报错时保持原值不变且不抛未捕获异常
  failNextSave = true;
  mounted.state.handleToggleInboxPref(mounted.prefRef.value[1], false);
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(mounted.prefRef.value[1].inbox_enabled, true);

  mounted.dispose();
});

test('MSG-FE-04: top-inbox.vue 免打扰跨午夜提示、同时刻禁用与保存契约', async () => {
  const savedQuiet = [];
  const mounted = mountTopInbox({
    getQuietHoursImpl: async () => ({
      quiet_hours_enabled: true,
      quiet_start_min: 1320,
      quiet_end_min: 480,
      timezone: 'Asia/Tokyo',
    }),
    saveQuietHoursImpl: async data => {
      savedQuiet.push(normalize(data));
      return data;
    },
  });

  await mounted.state.loadQuietHours();
  assert.equal(mounted.state.quietStartText.value, '22:00');
  assert.equal(mounted.state.quietEndText.value, '08:00');
  assert.equal(mounted.state.isCrossMidnight.value, true);
  assert.equal(mounted.state.isSameTimeWindow.value, false);
  assert.equal(mounted.state.quietHoursSaveDisabled.value, false);
  assert.equal(mounted.state.timezoneOptions.value.includes('Asia/Tokyo'), true);

  // 非法时间串被安全忽略
  mounted.state.handleQuietStartChange('25:99');
  assert.equal(mounted.state.quietHoursForm.quiet_start_min, 1320);

  // 相同起止时间触发警告并禁用保存
  mounted.state.handleQuietEndChange('22:00');
  assert.equal(mounted.state.isSameTimeWindow.value, true);
  assert.equal(mounted.state.quietHoursSaveDisabled.value, true);

  // 恢复同日窗口并保存
  mounted.state.handleQuietStartChange('09:00');
  mounted.state.handleQuietEndChange('12:30');
  assert.equal(mounted.state.isCrossMidnight.value, false);
  assert.equal(mounted.state.quietHoursSaveDisabled.value, false);

  await mounted.state.handleSaveQuietHours();
  assert.deepEqual(savedQuiet, [
    {
      quiet_hours_enabled: true,
      quiet_start_min: 540,
      quiet_end_min: 750,
      timezone: 'Asia/Tokyo',
    },
  ]);

  mounted.dispose();
});
