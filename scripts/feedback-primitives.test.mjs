import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import vm from 'node:vm';
import { compileScript, parse } from '@vue/compiler-sfc';
import ts from 'typescript';
import * as vue from 'vue';

const toHost = value => {
  if (Array.isArray(value)) return value.map(toHost);
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) !== null) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, toHost(v)]));
  }
  return value;
};

const loadTsModule = (file, imports = {}, globals = {}) => {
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
      if (name in imports) return imports[name];
      throw new Error(`Unexpected dependency: ${name}`);
    },
    Error,
    Map,
    Set,
    Promise,
    Math,
    String,
    Boolean,
    Array,
    Object,
    Number,
    ...globals,
  });
  return mod.exports;
};

const loadSfc = (filename, extraDeps = {}, globals = {}) => {
  const source = fs.readFileSync(filename, 'utf8');
  const { descriptor } = parse(source, { filename });
  const { content } = compileScript(descriptor, { id: filename });
  const compiled = ts.transpileModule(content, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;

  const deps = {
    vue,
    'vue-i18n': { useI18n: () => ({ t: key => key }) },
    '@element-plus/icons-vue': new Proxy({}, { get: (_, prop) => ({ name: String(prop) }) }),
    ...extraDeps,
  };

  const exports = {};
  vm.runInNewContext(compiled, {
    exports,
    require: name => {
      if (name in deps) return deps[name];
      throw new Error(`Unexpected dependency: ${name}`);
    },
    Set,
    Map,
    Math,
    String,
    Boolean,
    Array,
    Object,
    Number,
    Promise,
    ...globals,
  });
  return { component: exports.default, descriptor, source };
};

test('App.vue configures global ElMessage grouping and max=3 on el-config-provider', () => {
  const { component, descriptor, source } = loadSfc('src/App.vue', {
    'vue-router': { useRouter: () => ({ $dynamicRouter: { refreshTitle() {} } }) },
    '@/lang': { elementLocales: { 'zh-cn': { name: 'zh-cn' }, en: { name: 'en' } } },
    '@/store/common': {
      useCommonStore: () => ({
        language: 'zh-cn',
        setting: {},
        applyTenantDefaultAppearance() {},
      }),
    },
    '@/store/siteConfig': {
      useSiteConfigStore: () => ({
        siteName: 'Saber',
        appearance: {},
        loadPublicSiteConfig: async () => ({}),
      }),
    },
    '@/utils/session': { subscribeAuthSession: () => () => {} },
    '@/utils/theme': { applyTheme() {} },
  });

  assert.match(descriptor.template.content, /<el-config-provider[^>]*:message="messageConfig"/);
  const state = component.setup({}, { emit() {}, expose() {} });
  assert.deepEqual(toHost(state.messageConfig), { grouping: true, max: 3 });
  assert.match(source, /:locale="elLocale"/);
});

test('showErrorMessage / showWarningMessage / showSuccessMessage / showInfoMessage enforce differentiated durations and safe stubs', () => {
  const calls = [];
  const feedback = loadTsModule('src/utils/feedback.ts', {
    vue,
    '@/lang': { t: key => key },
    'element-plus': {
      ElButton: { name: 'ElButton' },
      ElMessage: {
        error: opts => calls.push(['error', opts]),
        warning: opts => calls.push(['warning', opts]),
        success: opts => calls.push(['success', opts]),
        info: opts => calls.push(['info', opts]),
      },
      ElMessageBox: {},
    },
  });

  feedback.showErrorMessage('Network failed');
  feedback.showWarningMessage('Slow response');
  feedback.showSuccessMessage('Saved');
  feedback.showInfoMessage('Synced', { duration: 1500 });

  assert.deepEqual(toHost(calls), [
    ['error', { duration: 5000, showClose: true, message: 'Network failed' }],
    ['warning', { duration: 4000, showClose: true, message: 'Slow response' }],
    ['success', { duration: 3000, message: 'Saved' }],
    ['info', { duration: 1500, message: 'Synced' }],
  ]);

  // 最小化函数形式 ElMessage 与空 stub 均不抛异常
  const fnCalls = [];
  const feedbackFn = loadTsModule('src/utils/feedback.ts', {
    vue,
    '@/lang': { t: key => key },
    'element-plus': {
      ElMessage: opts => fnCalls.push(opts),
      ElMessageBox: {},
    },
  });
  feedbackFn.showErrorMessage('Fallback fn');
  assert.deepEqual(toHost(fnCalls), [
    { duration: 5000, showClose: true, message: 'Fallback fn', type: 'error' },
  ]);

  const feedbackEmpty = loadTsModule('src/utils/feedback.ts', {
    vue,
    '@/lang': { t: key => key },
    'element-plus': { ElMessage: {}, ElMessageBox: {} },
  });
  assert.equal(feedbackEmpty.showErrorMessage('No-op'), undefined);
});

test('confirmAction requires title/message, applies danger class, and resolves boolean without throwing on cancel', async () => {
  const confirmCalls = [];
  let nextBehavior = 'confirm';

  const feedback = loadTsModule('src/utils/feedback.ts', {
    vue,
    '@/lang': { t: key => key },
    'element-plus': {
      ElMessage: {},
      ElMessageBox: {
        confirm: async (message, title, opts) => {
          confirmCalls.push({ message, title, opts });
          if (nextBehavior === 'reject') throw 'cancel';
          if (nextBehavior === 'false') return false;
          return 'confirm';
        },
      },
    },
  });

  await assert.rejects(() => feedback.confirmAction({ title: '   ', message: 'Body' }));
  await assert.rejects(() => feedback.confirmAction({ title: 'Delete item', message: '' }));

  const confirmed = await feedback.confirmAction({
    title: 'Delete record',
    message: 'This action cannot be undone.',
    confirmText: 'Delete now',
    cancelText: 'Keep',
    danger: true,
  });
  assert.equal(confirmed, true);
  assert.deepEqual(toHost(confirmCalls[0]), {
    message: 'This action cannot be undone.',
    title: 'Delete record',
    opts: {
      type: 'warning',
      confirmButtonText: 'Delete now',
      cancelButtonText: 'Keep',
      closeOnClickModal: undefined,
      closeOnPressEscape: undefined,
      distinguishCancelAndClose: undefined,
      dangerouslyUseHTMLString: undefined,
      confirmButtonClass: 'el-button--danger',
    },
  });

  nextBehavior = 'reject';
  assert.equal(await feedback.confirmAction({ title: 'Confirm', message: 'Proceed?' }), false);

  nextBehavior = 'false';
  assert.equal(await feedback.confirmAction({ title: 'Confirm', message: 'Proceed?' }), false);
});

test('notifyConflictReload invokes onReload only when confirmed', async () => {
  let decision = 'confirm';
  const confirmCalls = [];
  const feedback = loadTsModule('src/utils/feedback.ts', {
    vue,
    '@/lang': { t: key => key },
    'element-plus': {
      ElMessage: {},
      ElMessageBox: {
        confirm: async (message, title, opts) => {
          confirmCalls.push({ message, title, opts });
          if (decision === 'cancel') throw 'cancel';
          return 'confirm';
        },
      },
    },
  });

  let reloaded = 0;
  const ok = await feedback.notifyConflictReload({
    onReload: async () => {
      reloaded += 1;
    },
  });
  assert.equal(ok, true);
  assert.equal(reloaded, 1);
  assert.equal(confirmCalls[0].title, 'common.conflictTitle');
  assert.equal(confirmCalls[0].message, 'common.conflictMessage');
  assert.equal(confirmCalls[0].opts.confirmButtonText, 'common.reloadLatest');

  decision = 'cancel';
  const cancelled = await feedback.notifyConflictReload({
    onReload: () => {
      reloaded += 1;
    },
  });
  assert.equal(cancelled, false);
  assert.equal(reloaded, 1);
});

test('notifyAction supports default 6000ms, persistent duration=0, key deduplication, actions, and missing ElNotification fallback', async () => {
  const notifications = [];
  const closedIds = [];
  let seq = 0;

  const feedback = loadTsModule('src/utils/feedback.ts', {
    vue,
    '@/lang': { t: key => key },
    'element-plus': {
      ElButton: { name: 'ElButton' },
      ElMessage: {
        info: () => {},
      },
      ElMessageBox: {},
      ElNotification: opts => {
        const id = ++seq;
        const record = { id, opts };
        notifications.push(record);
        return {
          close: () => {
            closedIds.push(id);
            opts.onClose?.();
          },
        };
      },
    },
  });

  // 默认 6000ms + 同 key 去重
  let clicked = 0;
  const h1 = feedback.notifyAction({
    key: 'batch-job',
    title: 'Batch Done',
    message: '1 failed',
    type: 'warning',
    actions: [
      {
        label: 'View',
        onClick: () => {
          clicked += 1;
        },
      },
    ],
  });
  assert.equal(notifications[0].opts.duration, 6000);
  assert.equal(notifications[0].opts.type, 'warning');
  assert.equal(typeof notifications[0].opts.message, 'object');

  // 点击内联按钮执行回调并自动关闭通知
  const actionContainer = notifications[0].opts.message.children[1];
  const actionButtonVNode = actionContainer.children[0];
  await actionButtonVNode.props.onClick();
  assert.equal(clicked, 1);
  assert.deepEqual(closedIds, [1]);

  // 常驻 duration: 0 且同 key 覆盖旧通知
  const h2 = feedback.notifyAction({
    key: 'dedup-key',
    title: 'First',
    message: 'Msg 1',
    duration: 0,
    type: 'error',
  });
  assert.equal(notifications[1].opts.duration, 0);

  const h3 = feedback.notifyAction({
    key: 'dedup-key',
    title: 'Second',
    message: 'Msg 2',
    duration: 0,
    type: 'error',
  });
  assert.ok(closedIds.includes(2));
  h3.close();
  assert.ok(closedIds.includes(3));
  assert.ok(h1 && h2);

  // 缺失 ElNotification 的测试 stub 安全降级到 ElMessage 而不抛异常
  const degradedMessages = [];
  const feedbackNoNotify = loadTsModule('src/utils/feedback.ts', {
    vue,
    '@/lang': { t: key => key },
    'element-plus': {
      ElMessage: {
        warning: opts => degradedMessages.push(['warning', opts]),
      },
      ElMessageBox: {},
    },
  });
  const degradedHandle = feedbackNoNotify.notifyAction({
    key: 'degraded',
    title: 'Partial Failure',
    message: '2 items failed',
    type: 'warning',
    duration: 0,
  });
  assert.equal(degradedMessages.length, 1);
  assert.deepEqual(toHost(degradedMessages[0]), [
    'warning',
    {
      duration: 0,
      showClose: true,
      message: 'Partial Failure: 2 items failed',
    },
  ]);
  assert.doesNotThrow(() => degradedHandle.close());

  // 连 ElMessage 也是空对象时不报错
  const feedbackBare = loadTsModule('src/utils/feedback.ts', {
    vue,
    '@/lang': { t: key => key },
    'element-plus': { ElMessage: {}, ElMessageBox: {} },
  });
  assert.doesNotThrow(() => {
    const bareHandle = feedbackBare.notifyAction({
      title: 'Bare',
      message: 'No stub methods',
      duration: 0,
    });
    bareHandle.close();
  });
});

test('useOverlayCloseGuard delegates to confirmAction while keeping canClose and confirming backward-compatible', async () => {
  const feedbackCalls = [];
  let confirmResult = true;
  const { useOverlayCloseGuard } = loadTsModule('src/composables/useOverlayCloseGuard.ts', {
    vue,
    '@/lang': { t: key => key },
    '@/utils/feedback': {
      confirmAction: async opts => {
        feedbackCalls.push(opts);
        return confirmResult;
      },
    },
  });

  let isSubmitting = false;
  let isDirty = false;
  const guard = useOverlayCloseGuard({
    submitting: () => isSubmitting,
    dirty: () => isDirty,
  });

  assert.equal(guard.confirming.value, false);
  assert.equal(await guard.canClose(), true);
  assert.equal(feedbackCalls.length, 0);

  isSubmitting = true;
  assert.equal(await guard.canClose(), false);
  isSubmitting = false;

  isDirty = true;
  confirmResult = false;
  assert.equal(await guard.canClose(), false);
  assert.equal(guard.confirming.value, false);
  assert.deepEqual(toHost(feedbackCalls[0]), {
    title: 'common.overlayGuard.title',
    message: 'common.overlayGuard.message',
    type: 'warning',
    confirmText: 'common.overlayGuard.confirm',
    cancelText: 'common.overlayGuard.cancel',
  });

  confirmResult = true;
  assert.equal(await guard.canClose(), true);
  assert.equal(guard.confirming.value, false);
});

test('InlineHint supports neutral/info/success/warning/danger tones, compact #footer-extra conflict mode, and borderless token styles', () => {
  const { component, descriptor, source } = loadSfc('src/components/inline-hint/main.vue');

  const defaultState = component.setup({}, { emit() {}, expose() {} });
  assert.equal(defaultState.resolvedIcon.value.name, 'InfoFilled');

  const neutralState = component.setup({ tone: 'neutral' }, { emit() {}, expose() {} });
  assert.equal(neutralState.resolvedIcon.value.name, 'InfoFilled');

  const infoState = component.setup({ tone: 'info' }, { emit() {}, expose() {} });
  assert.equal(infoState.resolvedIcon.value.name, 'InfoFilled');

  const successState = component.setup({ tone: 'success' }, { emit() {}, expose() {} });
  assert.equal(successState.resolvedIcon.value.name, 'CircleCheckFilled');

  const warnState = component.setup({ tone: 'warning' }, { emit() {}, expose() {} });
  assert.equal(warnState.resolvedIcon.value.name, 'WarningFilled');

  const emitted = [];
  const dangerState = component.setup(
    {
      tone: 'danger',
      compact: true,
      text: 'Conflict detected',
      actionText: 'Load Latest',
    },
    { emit: evt => emitted.push(evt), expose() {} }
  );
  assert.equal(dangerState.resolvedIcon.value.name, 'CircleCloseFilled');
  assert.match(descriptor.template.content, /@click="emit\('action'\)"/);

  // 无底色、无外框、无大圆角 + 12px 次要字色 + scoped + 仅使用 Token
  assert.equal(descriptor.styles[0].scoped, true);
  assert.match(source, /background:\s*transparent;/);
  assert.match(source, /border:\s*0;/);
  assert.match(source, /border-radius:\s*0;/);
  assert.match(source, /var\(--saber-font-size-xs\)/);
  assert.match(source, /var\(--saber-text-secondary\)/);
  assert.match(
    source,
    /\.inline-hint--neutral\s*\{\s*--inline-hint-icon-color:\s*var\(--saber-text-tertiary\);/
  );
  assert.match(
    source,
    /\.inline-hint--success\s*\{\s*--inline-hint-icon-color:\s*var\(--saber-status-success-text\);/
  );
  assert.match(source, /var\(--saber-status-danger-text\)/);
});

test('StatusTag enforces Plan A truth table (auto/minimal/soft/category/plain) and minimal borderless styles', () => {
  const { component, descriptor, source } = loadSfc('src/components/status-tag/main.vue');
  const primitivesSource = fs.readFileSync('src/types/primitives.ts', 'utf8');
  assert.match(
    primitivesSource,
    /export type StatusTagVariant = 'auto' \| 'minimal' \| 'soft' \| 'category';/
  );
  assert.match(primitivesSource, /export interface StatusTagProps\b/);
  assert.match(
    primitivesSource,
    /export type InlineHintTone = 'neutral' \| 'info' \| 'success' \| 'warning' \| 'danger';/
  );

  const evalTag = props => component.setup(props, { emit() {}, expose() {} });

  // Row 1: auto + plain -> plain，按 dot 显隐
  const autoPlain = evalTag({ variant: 'auto', effect: 'plain', tone: 'success', dot: true });
  assert.equal(autoPlain.resolvedVariant.value, 'plain');
  assert.equal(autoPlain.showDot.value, true);
  const autoPlainNoDot = evalTag({ effect: 'plain', tone: 'success', dot: false });
  assert.equal(autoPlainNoDot.resolvedVariant.value, 'plain');
  assert.equal(autoPlainNoDot.showDot.value, false);

  // Row 2: auto + light + dot=false -> soft 无圆点兜底胶囊
  const autoDotFalse = evalTag({ tone: 'success', dot: false });
  assert.equal(autoDotFalse.resolvedVariant.value, 'soft');
  assert.equal(autoDotFalse.showDot.value, false);

  // Row 3: auto + light + dot=true + danger/warning -> soft 保留柔底与圆点
  for (const tone of ['danger', 'warning']) {
    const alertTag = evalTag({ tone });
    assert.equal(alertTag.resolvedVariant.value, 'soft');
    assert.equal(alertTag.showDot.value, true);
  }

  // Row 4: auto + light + dot=true + success/info/primary/neutral -> minimal 方案 A
  for (const tone of ['success', 'info', 'primary', 'neutral']) {
    const minimalTag = evalTag({ tone });
    assert.equal(minimalTag.resolvedVariant.value, 'minimal');
    assert.equal(minimalTag.showDot.value, true);
  }

  // Row 5-7: 显式 variant 优先于 effect="plain"
  const explicitMinimal = evalTag({ variant: 'minimal', effect: 'plain', tone: 'danger', dot: false });
  assert.equal(explicitMinimal.resolvedVariant.value, 'minimal');
  assert.equal(explicitMinimal.showDot.value, true);

  const explicitSoft = evalTag({ variant: 'soft', effect: 'plain', tone: 'success', dot: false });
  assert.equal(explicitSoft.resolvedVariant.value, 'soft');
  assert.equal(explicitSoft.showDot.value, false);

  const explicitCategory = evalTag({
    variant: 'category',
    effect: 'plain',
    tone: 'warning',
    dot: true,
  });
  assert.equal(explicitCategory.resolvedVariant.value, 'category');
  assert.equal(explicitCategory.showDot.value, false);

  assert.equal(descriptor.styles[0].scoped, true);
  assert.match(source, /\.status-tag--variant-plain\s*\{\s*background:\s*transparent;/);
  assert.match(source, /\.status-tag--variant-soft\s*\{\s*--status-border:\s*transparent;/);
  assert.match(
    source,
    /\.status-tag--variant-minimal\s*\{\s*padding:\s*0;\s*border:\s*0;\s*background:\s*transparent;\s*color:\s*var\(--saber-text-primary\);/
  );
  assert.match(
    source,
    /\.status-tag--neutral\.status-tag--variant-minimal\s*\{\s*color:\s*var\(--saber-text-secondary\);/
  );
  assert.match(
    source,
    /\.status-tag--variant-category\s*\{\s*--status-bg:\s*var\(--saber-surface-muted\);\s*--status-border:\s*var\(--saber-border\);\s*--status-text:\s*var\(--saber-text-secondary\);/
  );
});

test('StatusTabs enforces zero-count silence, borderless neutral badges, soft active pill, and conditional highlight', () => {
  const { component, descriptor, source } = loadSfc('src/components/status-tabs/main.vue');
  const state = component.setup(
    {
      modelValue: 'all',
      items: [
        { name: 'all', label: 'All', count: 12, tone: 'neutral' },
        { name: 'unpaid', label: 'Unpaid', count: 0, tone: 'warning', highlight: true },
        { name: 'failed', label: 'Failed', count: '0', tone: 'danger', highlight: true },
        { name: 'alert', label: 'Alert', count: 2, tone: 'danger', highlight: true },
      ],
    },
    { emit() {}, expose() {} }
  );

  // 零值静默（含 0、'0'、' 0 '），空串与 undefined 不误判为零值
  assert.equal(state.isZeroCount({ name: 'a', label: 'A', count: 0 }), true);
  assert.equal(state.isZeroCount({ name: 'a', label: 'A', count: '0' }), true);
  assert.equal(state.isZeroCount({ name: 'a', label: 'A', count: ' 0 ' }), true);
  assert.equal(state.isZeroCount({ name: 'a', label: 'A', count: '' }), false);
  assert.equal(state.isZeroCount({ name: 'a', label: 'A' }), false);
  assert.equal(state.isZeroCount({ name: 'a', label: 'A', count: 2 }), false);

  // 零值自动隐藏圆点，非零语义项显示圆点，neutral 无圆点
  assert.equal(state.showDot({ name: 'unpaid', label: 'Unpaid', count: 0, tone: 'warning' }), false);
  assert.equal(state.showDot({ name: 'failed', label: 'Failed', count: '0', tone: 'danger' }), false);
  assert.equal(state.showDot({ name: 'all', label: 'All', count: 12, tone: 'neutral' }), false);
  assert.equal(state.showDot({ name: 'alert', label: 'Alert', count: 2, tone: 'danger' }), true);
  assert.equal(
    state.showDot({ name: 'alert', label: 'Alert', count: 2, tone: 'danger', dot: false }),
    false
  );

  assert.equal(descriptor.styles[0].scoped, true);
  assert.match(source, /--badge-border:\s*transparent;/);
  assert.match(
    source,
    /\.status-tabs__badge\.is-zero:not\(\.is-active\)\s*\{\s*--badge-text:\s*var\(--saber-text-tertiary\);/
  );
  assert.match(
    source,
    /\.status-tabs__badge\.is-active\s*\{\s*--badge-bg:\s*var\(--saber-accent-soft\);\s*--badge-border:\s*transparent;\s*--badge-text:\s*var\(--saber-accent-text\);/
  );
  assert.match(
    source,
    /\.status-tabs__badge\.is-highlight:not\(\.is-active\):not\(\.is-zero\)\s*\{\s*--badge-bg:\s*var\(--badge-highlight-bg\);\s*--badge-border:\s*transparent;\s*--badge-text:\s*var\(--badge-highlight-text\);/
  );
});

test('SettingsRail pills are borderless and success pill uses muted neutral surface with semantic text', () => {
  const { descriptor, source } = loadSfc('src/components/settings-rail/main.vue');
  assert.equal(descriptor.styles[0].scoped, true);
  assert.match(
    source,
    /\.settings-rail__pill\s*\{[^}]*border:\s*1px solid transparent;/s
  );
  assert.match(
    source,
    /\.settings-rail__pill--success\s*\{\s*background:\s*var\(--saber-surface-muted\);\s*border-color:\s*transparent;\s*color:\s*var\(--saber-status-success-text\);/
  );
  for (const tone of ['warning', 'danger', 'info', 'primary']) {
    assert.match(
      source,
      new RegExp(`\\.settings-rail__pill--${tone}\\s*\\{[^}]*border-color:\\s*transparent;`, 's')
    );
  }
});

test('BatchResultDialog builds on AppDialog size=md, computes summary counts, and handles retry callbacks', async () => {
  const { component, descriptor, source } = loadSfc('src/components/batch-result-dialog/main.vue', {
    '@/components/app-dialog/main.vue': { name: 'AppDialog' },
    '@/components/copy-chip/main.vue': { name: 'CopyChip' },
    '@/components/status-tag/main.vue': { name: 'StatusTag' },
  });

  assert.match(descriptor.template.content, /<app-dialog\b[^>]*size="md"/);
  assert.equal(descriptor.template.content.includes('<el-dialog'), false);
  assert.match(source, /<status-tag\b/);
  assert.match(source, /<copy-chip\b/);
  assert.match(descriptor.template.content, /<slot\s+name="footer"/s);

  const emitted = [];
  let retried = 0;
  const state = component.setup(
    {
      modelValue: true,
      total: 10,
      items: [
        { id: '1001', label: 'file-a.png', reason: 'Permission denied' },
        { id: '1002', reason: 'Not found' },
      ],
      showRetry: true,
      retryHandler: async () => {
        retried += 1;
        throw new Error('retry failed');
      },
    },
    { emit: (evt, val) => emitted.push([evt, val]), expose() {} }
  );

  assert.equal(state.dialogTitle.value, 'common.batchResult.title');
  assert.equal(state.resolvedTotal.value, 10);
  assert.equal(state.resolvedSuccessCount.value, 8);
  assert.equal(state.failedCount.value, 2);
  assert.equal(state.canRetry.value, true);

  await assert.rejects(() => state.handleRetry(), /retry failed/);
  assert.equal(retried, 1);
  assert.equal(state.isRetrying.value, false);
  assert.deepEqual(emitted, [['retry', undefined]]);
});

test('zh-cn and en common locales define required feedback and batchResult keys with matching placeholders', () => {
  const zhCommon = loadTsModule('src/lang/locales/zh-cn/common.ts').default;
  const enCommon = loadTsModule('src/lang/locales/en/common.ts').default;

  for (const key of [
    'readOnly',
    'viewDetails',
    'reloadLatest',
    'conflictTitle',
    'conflictMessage',
  ]) {
    assert.ok(
      typeof zhCommon.common[key] === 'string' && zhCommon.common[key].length > 0,
      `zh common.${key}`
    );
    assert.ok(
      typeof enCommon.common[key] === 'string' && enCommon.common[key].length > 0,
      `en common.${key}`
    );
  }

  for (const key of [
    'title',
    'summaryTotal',
    'summarySuccess',
    'summaryFailed',
    'targetColumn',
    'reasonColumn',
    'empty',
    'retryFailed',
    'retrying',
  ]) {
    assert.ok(
      typeof zhCommon.common.batchResult[key] === 'string' &&
        zhCommon.common.batchResult[key].length > 0,
      `zh common.batchResult.${key}`
    );
    assert.ok(
      typeof enCommon.common.batchResult[key] === 'string' &&
        enCommon.common.batchResult[key].length > 0,
      `en common.batchResult.${key}`
    );
  }

  const rootDir = process.cwd();
  assert.ok(fs.existsSync(path.join(rootDir, 'src/utils/feedback.ts')));
});
