import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { compileScript, parse } from '@vue/compiler-sfc';
import ts from 'typescript';
import * as vue from 'vue';

const loadSfc = (filename, extraDeps = {}, globals = {}) => {
  const source = fs.readFileSync(filename, 'utf8');
  const { content } = compileScript(parse(source, { filename }).descriptor, {
    id: filename,
  });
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
      throw new Error(`Missing test dependency: ${name}`);
    },
    Set,
    Map,
    Math,
    String,
    Boolean,
    Array,
    Object,
    Number,
    setTimeout,
    clearTimeout,
    ...globals,
  });
  return { component: exports.default, source };
};

test('RowActions keeps [view, edit, ...safe, ...danger, delete] order, renders single action inline, and collapses 2+ actions into overflow', () => {
  const { component } = loadSfc('src/components/row-actions/main.vue');

  // 默认 maxInline=1
  assert.equal(component.props.maxInline.default, 1);

  // 场景 1：仅 1 个动作（且未强制溢出）时直接内联展示，不生成更多菜单
  const singleAction = component.setup(
    {
      showView: true,
      actions: [],
      maxInline: 1,
    },
    { emit() {}, expose() {} }
  );
  assert.deepEqual(
    Array.from(singleAction.inlineActions.value, a => a.id),
    ['builtin:view']
  );
  assert.equal(singleAction.overflowActions.value.length, 0);
  assert.equal(singleAction.hasOverflowLoading.value, false);

  // 场景 2：1 个动作但显式 overflow=true 时收入更多菜单
  const singleForcedOverflow = component.setup(
    {
      actions: [{ key: 'reset', label: '重置', overflow: true }],
      maxInline: 1,
    },
    { emit() {}, expose() {} }
  );
  assert.equal(singleForcedOverflow.inlineActions.value.length, 0);
  assert.deepEqual(
    Array.from(singleForcedOverflow.overflowActions.value, a => a.id),
    ['custom:reset']
  );

  // 场景 3：存在 2 个动作时整体收入更多菜单，避免文字与图标混排
  const twoActions = component.setup(
    {
      showView: true,
      showEdit: true,
      actions: [],
      maxInline: 1,
    },
    { emit() {}, expose() {} }
  );
  assert.equal(twoActions.inlineActions.value.length, 0);
  assert.deepEqual(
    Array.from(twoActions.overflowActions.value, a => a.id),
    ['builtin:view', 'builtin:edit']
  );

  // 场景 4：4 个动作在默认模式下全部按序收敛到更多菜单，保留 disabledReason 与 loading 汇总
  const fourDefaultActions = component.setup(
    {
      showView: true,
      showEdit: true,
      showDelete: true,
      actions: [
        { key: 'assign', label: '分配', disabled: true, disabledReason: '无权限', loading: true },
      ],
      maxInline: 1,
    },
    { emit() {}, expose() {} }
  );
  assert.equal(fourDefaultActions.inlineActions.value.length, 0);
  assert.deepEqual(
    Array.from(fourDefaultActions.overflowActions.value, a => a.id),
    ['builtin:view', 'builtin:edit', 'custom:assign', 'builtin:delete']
  );
  assert.equal(fourDefaultActions.overflowActions.value[2].disabledReason, '无权限');
  assert.equal(fourDefaultActions.overflowActions.value[2].loading, true);
  assert.equal(fourDefaultActions.hasOverflowLoading.value, true);

  // 场景 5：maxInline=0 时即使只有 1 个动作也收入更多菜单
  const zeroInline = component.setup(
    {
      showView: true,
      actions: [],
      maxInline: 0,
    },
    { emit() {}, expose() {} }
  );
  assert.equal(zeroInline.inlineActions.value.length, 0);
  assert.deepEqual(
    Array.from(zeroInline.overflowActions.value, a => a.id),
    ['builtin:view']
  );

  // 场景 6：显式传 maxInline=2 兼容多内联模式，3 个动作直接内联不生成单条更多菜单
  const threeInlineCompat = component.setup(
    {
      showView: true,
      showEdit: true,
      actions: [{ key: 'assign', label: '分配' }],
      maxInline: 2,
    },
    { emit() {}, expose() {} }
  );
  assert.deepEqual(
    Array.from(threeInlineCompat.inlineActions.value, a => a.id),
    ['builtin:view', 'builtin:edit', 'custom:assign']
  );
  assert.equal(threeInlineCompat.overflowActions.value.length, 0);
});

test('FieldValue uses em-dash emptyText, masks/reveals value, resets reveal on value change, and copies raw value', async () => {
  const copiedValues = [];
  const { component } = loadSfc('src/components/field-value/main.vue', {
    '@/utils/clipboard': {
      copyWithToast: async value => {
        copiedValues.push(value);
        return true;
      },
    },
  });

  // 空值默认占位符为 '—'
  assert.equal(component.props.emptyText.default, '—');
  const emptyState = component.setup(
    { label: 'Secret', value: '', emptyText: component.props.emptyText.default },
    { emit() {}, expose() {} }
  );
  assert.equal(emptyState.displayValue.value, '—');

  // masked 支持局部脱敏、显隐切换、值变更后自动重遮罩、复制原值
  const props = vue.reactive({
    label: 'API Key',
    value: 'sk_live_1234567890abcdef',
    masked: true,
    copyable: true,
  });
  const maskedState = component.setup(props, { emit() {}, expose() {} });
  assert.equal(maskedState.isMasked.value, true);
  assert.equal(maskedState.displayValue.value, 'sk_l••••••cdef');

  maskedState.toggleReveal();
  assert.equal(maskedState.isMasked.value, false);
  assert.equal(maskedState.displayValue.value, 'sk_live_1234567890abcdef');

  maskedState.copyValue();
  assert.deepEqual(copiedValues, ['sk_live_1234567890abcdef']);

  // 切换记录值时自动恢复遮罩，防止泄露上一条明文
  props.value = '123456';
  await vue.nextTick();
  assert.equal(maskedState.revealed.value, false);
  assert.equal(maskedState.displayValue.value, '••••••');
});

test('DetailDrawer resolves size="xs" to --saber-drawer-size-xs and SearchPanel keeps fixed [query, reset] button order', () => {
  const { component: drawer } = loadSfc('src/components/detail-drawer/main.vue', {
    '@/composables/useOverlayCloseGuard': {
      useOverlayCloseGuard: () => ({ canClose: async () => true }),
    },
  });
  const drawerState = drawer.setup({ modelValue: true, title: 'Settings', size: 'xs' }, { emit() {}, expose() {} });
  assert.equal(drawerState.drawerSize.value, 'var(--saber-drawer-size-xs)');

  const searchSource = fs.readFileSync('src/components/search-panel/main.vue', 'utf8');
  const queryIdx = searchSource.indexOf("submitText || t('common.query')");
  const resetIdx = searchSource.indexOf("t('common.reset')");
  assert.ok(queryIdx > 0 && resetIdx > queryIdx, 'SearchPanel 按钮顺序应固定为 [查询, 重置]');
  assert.equal(searchSource.includes('v-if="followFields"'), false, '不再根据 followFields 反转按钮顺序');
});

test('TreeCheckPanel retains only fully covered branches when switching to linked mode', () => {
  const { component } = loadSfc('src/components/tree-check-panel/main.vue', {
    'element-plus': { ElTree: {} },
  });

  const treeData = [
    {
      nodeId: 'p1',
      name: 'Parent 1',
      items: [
        { nodeId: 'c1', name: 'Child 1' },
        { nodeId: 'c2', name: 'Child 2' },
      ],
    },
    {
      nodeId: 'p2',
      name: 'Parent 2',
      items: [
        { nodeId: 'c3', name: 'Child 3' },
        { nodeId: 'c4', name: 'Child 4' },
      ],
    },
  ];

  const state = component.setup(
    {
      modelValue: ['p1', 'c1', 'p2', 'c3', 'c4'],
      linked: false,
      data: treeData,
      nodeKey: 'nodeId',
      props: { label: 'name', children: 'items' },
    },
    { emit() {}, expose() {} }
  );

  // p1 仅勾选了 c1，切换为联动时不应保留 p1 导致误全选 c2；p2 子项全选保留叶子 c3, c4 即可自然全选 p2
  assert.deepEqual(
    Array.from(state.retainLinkedKeys(treeData, ['p1', 'c1', 'p2', 'c3', 'c4'])),
    ['c1', 'c3', 'c4']
  );
  assert.equal(state.filterNode('child 1', treeData[0].items[0]), true);
  assert.equal(state.filterNode('missing', treeData[0].items[0]), false);
});

test('TreeCheckPanel toggling props.disabled does not re-trigger setCheckedKeys', async () => {
  const { component } = loadSfc('src/components/tree-check-panel/main.vue', {
    'element-plus': { ElTree: {} },
  });

  let setCheckedCalls = 0;
  const reactiveProps = vue.reactive({
    modelValue: ['c1'],
    linked: true,
    disabled: false,
    data: [
      {
        nodeId: 'p1',
        name: 'Parent 1',
        items: [
          { nodeId: 'c1', name: 'Child 1' },
          { nodeId: 'c2', name: 'Child 2' },
        ],
      },
    ],
    nodeKey: 'nodeId',
    props: { label: 'name', children: 'items' },
  });

  const state = component.setup(reactiveProps, { emit() {}, expose() {} });
  state.treeRef.value = {
    setCheckedKeys: () => {
      setCheckedCalls += 1;
    },
    filter() {},
  };

  await new Promise(resolve => setImmediate(resolve));
  const initialCalls = setCheckedCalls;
  assert.equal(initialCalls, 1);

  reactiveProps.disabled = true;
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(setCheckedCalls, initialCalls, '切换 props.disabled 不得重跑 setCheckedKeys');
});

test('Shared primitives (StatusTag, CopyChip, StatusTabs, MetricStrip, QrCode, SettingsRail) & ListPanel work cleanly', async () => {
  // StatusTag
  const { component: statusTag, source: statusTagSource } = loadSfc(
    'src/components/status-tag/main.vue'
  );
  const tagState = statusTag.setup({ tone: 'success', type: 'danger' }, { emit() {}, expose() {} });
  assert.equal(tagState.resolvedTone.value, 'success');
  assert.equal(tagState.resolvedVariant.value, 'minimal');
  assert.equal(tagState.showDot.value, true);
  const tagFallback = statusTag.setup({ type: 'warning' }, { emit() {}, expose() {} });
  assert.equal(tagFallback.resolvedTone.value, 'warning');
  assert.equal(tagFallback.resolvedVariant.value, 'soft');
  assert.equal(tagFallback.showDot.value, true);

  // 方案 A 真值表：常规态 minimal 无底无框、异常态 danger/warning soft 柔底、:dot="false" 自动回退 soft、effect="plain"、显式 variant 优先
  for (const tone of ['success', 'info', 'primary', 'neutral']) {
    const s = statusTag.setup({ tone }, { emit() {}, expose() {} });
    assert.equal(s.resolvedVariant.value, 'minimal');
    assert.equal(s.showDot.value, true);
  }
  for (const tone of ['danger', 'warning']) {
    const s = statusTag.setup({ tone }, { emit() {}, expose() {} });
    assert.equal(s.resolvedVariant.value, 'soft');
    assert.equal(s.showDot.value, true);
  }
  const tagDotFalse = statusTag.setup({ tone: 'success', dot: false }, { emit() {}, expose() {} });
  assert.equal(tagDotFalse.resolvedVariant.value, 'soft');
  assert.equal(tagDotFalse.showDot.value, false);

  const tagAutoPlain = statusTag.setup(
    { tone: 'info', effect: 'plain', dot: true },
    { emit() {}, expose() {} }
  );
  assert.equal(tagAutoPlain.resolvedVariant.value, 'plain');
  assert.equal(tagAutoPlain.showDot.value, true);
  const tagAutoPlainNoDot = statusTag.setup(
    { tone: 'info', effect: 'plain', dot: false },
    { emit() {}, expose() {} }
  );
  assert.equal(tagAutoPlainNoDot.resolvedVariant.value, 'plain');
  assert.equal(tagAutoPlainNoDot.showDot.value, false);

  const tagCategory = statusTag.setup(
    { variant: 'category', tone: 'warning', dot: true, effect: 'plain' },
    { emit() {}, expose() {} }
  );
  assert.equal(tagCategory.resolvedVariant.value, 'category');
  assert.equal(tagCategory.showDot.value, false);

  const tagExplicitSoft = statusTag.setup(
    { variant: 'soft', tone: 'success', dot: false, effect: 'plain' },
    { emit() {}, expose() {} }
  );
  assert.equal(tagExplicitSoft.resolvedVariant.value, 'soft');
  assert.equal(tagExplicitSoft.showDot.value, false);

  const tagExplicitMinimal = statusTag.setup(
    { variant: 'minimal', tone: 'danger', dot: false, effect: 'plain' },
    { emit() {}, expose() {} }
  );
  assert.equal(tagExplicitMinimal.resolvedVariant.value, 'minimal');
  assert.equal(tagExplicitMinimal.showDot.value, true);

  assert.match(statusTagSource, /\.status-tag--variant-plain\s*\{\s*background:\s*transparent;/);
  assert.match(statusTagSource, /\.status-tag--variant-soft\s*\{\s*--status-border:\s*transparent;/);
  assert.match(
    statusTagSource,
    /\.status-tag--variant-minimal\s*\{\s*padding:\s*0;\s*border:\s*0;\s*background:\s*transparent;\s*color:\s*var\(--saber-text-primary\);/
  );
  assert.match(
    statusTagSource,
    /\.status-tag--neutral\.status-tag--variant-minimal\s*\{\s*color:\s*var\(--saber-text-secondary\);/
  );
  assert.match(
    statusTagSource,
    /\.status-tag--variant-category\s*\{\s*--status-bg:\s*var\(--saber-surface-muted\);\s*--status-border:\s*var\(--saber-border\);\s*--status-text:\s*var\(--saber-text-secondary\);/
  );

  // StatusTabs（零值静默、无框灰角标、柔主色选中态、条件高亮）
  const tabEvents = [];
  const { component: statusTabs, source: statusTabsSource } = loadSfc(
    'src/components/status-tabs/main.vue'
  );
  const tabsState = statusTabs.setup(
    {
      modelValue: 'all',
      items: [
        { name: 'all', label: '全部', count: 10, tone: 'neutral' },
        { name: 'unpaid', label: '待付款', count: 0, tone: 'warning', highlight: true },
        { name: 'zeroStr', label: '异常零值', count: '0', tone: 'danger', highlight: true },
        { name: 'failed', label: '未成功', count: 2, tone: 'danger', highlight: true },
      ],
    },
    { emit: (evt, val) => tabEvents.push([evt, val]), expose() {} }
  );
  assert.equal(tabsState.isZeroCount({ name: 'unpaid', label: '待付款', count: 0 }), true);
  assert.equal(tabsState.isZeroCount({ name: 'zeroStr', label: '异常零值', count: '0' }), true);
  assert.equal(tabsState.isZeroCount({ name: 'blank', label: '空串', count: '' }), false);
  assert.equal(tabsState.isZeroCount({ name: 'none', label: '无计数' }), false);
  assert.equal(tabsState.isZeroCount({ name: 'failed', label: '未成功', count: 2 }), false);

  assert.equal(
    tabsState.showDot({ name: 'unpaid', label: '待付款', count: 0, tone: 'warning' }),
    false
  );
  assert.equal(
    tabsState.showDot({ name: 'zeroStr', label: '异常零值', count: '0', tone: 'danger' }),
    false
  );
  assert.equal(
    tabsState.showDot({ name: 'all', label: '全部', count: 10, tone: 'neutral' }),
    false
  );
  assert.equal(
    tabsState.showDot({ name: 'failed', label: '未成功', count: 2, tone: 'danger' }),
    true
  );
  assert.equal(
    tabsState.showDot({ name: 'failed', label: '未成功', count: 2, tone: 'danger', dot: false }),
    false
  );
  tabsState.activeTab.value = 'failed';
  assert.deepEqual(tabEvents, [
    ['update:modelValue', 'failed'],
    ['change', 'failed'],
  ]);

  assert.match(statusTabsSource, /--badge-border:\s*transparent;/);
  assert.match(
    statusTabsSource,
    /\.status-tabs__badge\.is-zero:not\(\.is-active\)\s*\{\s*--badge-text:\s*var\(--saber-text-tertiary\);/
  );
  assert.match(
    statusTabsSource,
    /\.status-tabs__badge\.is-active\s*\{\s*--badge-bg:\s*var\(--saber-accent-soft\);\s*--badge-border:\s*transparent;\s*--badge-text:\s*var\(--saber-accent-text\);/
  );
  assert.match(
    statusTabsSource,
    /\.status-tabs__badge\.is-highlight:not\(\.is-active\):not\(\.is-zero\)\s*\{\s*--badge-bg:\s*var\(--badge-highlight-bg\);\s*--badge-border:\s*transparent;\s*--badge-text:\s*var\(--badge-highlight-text\);/
  );

  // CopyChip
  const unmountHooks = [];
  const copied = [];
  const { component: copyChip } = loadSfc('src/components/copy-chip/main.vue', {
    vue: { ...vue, onBeforeUnmount: fn => unmountHooks.push(fn) },
    '@/utils/clipboard': {
      copyText: async v => {
        copied.push(['raw', v]);
        return true;
      },
      copyWithToast: async v => {
        copied.push(['toast', v]);
        return true;
      },
    },
  });
  const chipEmpty = copyChip.setup({ value: '' }, { emit() {}, expose() {} });
  assert.equal(chipEmpty.hasValue.value, false);
  const chipValid = copyChip.setup(
    { value: 'ORD-001', toast: true },
    { emit() {}, expose() {} }
  );
  await chipValid.handleCopy();
  assert.deepEqual(copied, [['toast', 'ORD-001']]);
  assert.equal(chipValid.copied.value, true);
  for (const fn of unmountHooks) fn();

  // QrCode
  const { component: qrCode } = loadSfc('src/components/qr-code/main.vue', {
    '@/utils/qrCode': {
      generateQrMatrix: val =>
        val
          ? [
              [true, false],
              [false, true],
            ]
          : undefined,
    },
  });
  const qrState = qrCode.setup({ value: 'https://example.com', size: 200, quietZone: 4 }, { emit() {}, expose() {} });
  assert.equal(qrState.viewSize.value, 10);
  assert.deepEqual({ ...qrState.svgStyle.value }, { width: '200px', height: '200px' });
  assert.equal(qrState.pathData.value, 'M4,4h1v1h-1zM5,5h1v1h-1z');

  // MetricStrip
  const metricEvents = [];
  const { component: metricStrip } = loadSfc('src/components/metric-strip/main.vue');
  const metricState = metricStrip.setup(
    {
      items: [
        { key: 'all', label: '全部', value: 10 },
        { key: 'paid', label: '已支付', value: 8 },
        { key: 'pending', label: '待处理', value: 2 },
      ],
      modelValue: 'all',
      interactive: true,
    },
    { emit: (evt, val) => metricEvents.push([evt, val]), expose() {} }
  );
  assert.equal(metricState.stripStyle.value['--metric-strip-columns'], '3');
  metricState.handleSelect({ key: 'paid', label: '已支付', value: 8 });
  assert.deepEqual(metricEvents, [
    ['update:modelValue', 'paid'],
    ['select', 'paid'],
  ]);

  // SettingsRail
  const railEvents = [];
  const { component: settingsRail, source: settingsRailSource } = loadSfc(
    'src/components/settings-rail/main.vue'
  );
  const railState = settingsRail.setup(
    {
      groups: [
        {
          id: 'g1',
          title: 'General',
          items: [{ key: 'sales', label: 'Sales', dirty: true }],
        },
      ],
      modelValue: 'sales',
    },
    { emit: (evt, val) => railEvents.push([evt, val]), expose() {} }
  );
  assert.equal(railState.hasDirtyIndicator({ key: 'sales', label: 'Sales', dirty: true }), true);
  railState.selectItem({ key: 'sales', label: 'Sales' });
  assert.deepEqual(railEvents, [
    ['update:modelValue', 'sales'],
    ['select', 'sales'],
  ]);
  assert.match(settingsRailSource, /\.settings-rail__pill\s*\{[^}]*border:\s*1px solid transparent;/s);
  assert.match(
    settingsRailSource,
    /\.settings-rail__pill--success\s*\{\s*background:\s*var\(--saber-surface-muted\);\s*border-color:\s*transparent;\s*color:\s*var\(--saber-status-success-text\);/
  );

  // ListPanel optional title + selection + retry
  const listEvents = [];
  const { component: listPanel } = loadSfc('src/components/list-panel/main.vue');
  assert.equal(listPanel.props.title.required, false);
  const listState = listPanel.setup(
    { selectedCount: 2, failed: true, loading: false },
    { emit: evt => listEvents.push(evt), expose() {} }
  );
  listState.handleClearSelection();
  listState.handleRetry();
  assert.deepEqual(listEvents, ['clear-selection', 'retry']);
});

test('WO-11 L6c: TreeCheckPanel 并发 syncCheckedKeys 使用 syncSeq 守卫，旧同步不会提前清锁或覆盖新选择', async () => {
  const { component } = loadSfc('src/components/tree-check-panel/main.vue', {
    'element-plus': { ElTree: {} },
  });

  const setCalls = [];
  const emitted = [];
  const state = component.setup(
    {
      modelValue: ['a'],
      linked: false,
      data: [
        { id: 'a', title: 'A' },
        { id: 'b', title: 'B' },
      ],
      nodeKey: 'id',
      props: { label: 'title', children: 'children' },
    },
    { emit: (evt, val) => emitted.push([evt, val]), expose() {} }
  );

  let checkedKeys = ['a'];
  state.treeRef.value = {
    setCheckedKeys: keys => {
      setCalls.push(keys);
      checkedKeys = keys;
    },
    getCheckedKeys: () => checkedKeys,
  };

  // 立即并发触发两次同步：第一次仅推进到首拍 nextTick，第二次接管同步序号
  const p1 = state.syncCheckedKeys(['a']);
  const p2 = state.syncCheckedKeys(['b']);
  await vue.nextTick();
  // p1 被跳过且在 p2 未结束前 syncing 仍为 true，树事件不应触发回写
  state.handleCheck();
  assert.equal(emitted.length, 0);
  assert.equal(state.syncing.value, true);

  await Promise.all([p1, p2]);
  assert.equal(state.syncing.value, false);
  assert.deepEqual(setCalls, [['b']]);

  state.handleCheck();
  assert.deepEqual(emitted, [['update:modelValue', ['b']]]);
});

test('PERF-FE-03: TreeCheckPanel 去深拷贝、拦截自身回环 setCheckedKeys 并对 filterText 做 180ms 防抖', async () => {
  const unmountHooks = [];
  const { component, source } = loadSfc('src/components/tree-check-panel/main.vue', {
    vue: { ...vue, onBeforeUnmount: fn => unmountHooks.push(fn) },
    'element-plus': { ElTree: {} },
  });
  assert.equal(source.includes('deep: true'), false, 'TreeCheckPanel 不应保留 deep: true watcher');

  const rawNode = { id: 'a', title: 'Alpha', children: [{ id: 'a1', title: 'Child' }] };
  const props = vue.reactive({
    modelValue: ['a1'],
    linked: false,
    data: [rawNode],
    nodeKey: 'id',
    props: { label: 'title', children: 'children' },
    disabled: false,
  });

  const setCalls = [];
  const filterCalls = [];
  let checkedKeys = ['a1'];
  const state = component.setup(props, {
    emit: (evt, val) => {
      if (evt === 'update:modelValue') props.modelValue = val;
    },
    expose() {},
  });

  // 1. displayData 复用原始节点引用，不做无谓深拷贝
  assert.equal(vue.toRaw(state.displayData.value[0]), rawNode);
  assert.equal(state.treeProps.value.disabled(rawNode), false);
  props.disabled = true;
  assert.equal(state.treeProps.value.disabled(rawNode), true);
  props.disabled = false;

  await new Promise(resolve => setImmediate(resolve));
  state.treeRef.value = {
    setCheckedKeys: keys => {
      setCalls.push([...keys]);
      checkedKeys = keys;
    },
    getCheckedKeys: () => checkedKeys,
    filter: value => filterCalls.push(value),
  };

  setCalls.length = 0;
  // 2. 自身勾选引发父级回写 modelValue，不应再次调用 setCheckedKeys
  checkedKeys = ['a', 'a1'];
  state.handleCheck();
  await vue.nextTick();
  await vue.nextTick();
  assert.equal(setCalls.length, 0);

  // 外部变更 modelValue 仍正常同步 setCheckedKeys
  props.modelValue = ['a'];
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(setCalls, [['a']]);

  // 3. filterText 180ms 防抖
  state.filterText.value = 'Al';
  state.filterText.value = 'Alpha';
  await vue.nextTick();
  assert.equal(filterCalls.length, 0);
  await new Promise(resolve => setTimeout(resolve, 220));
  assert.deepEqual(filterCalls, ['Alpha']);

  // 卸载清理挂起 timer
  state.filterText.value = 'Pending';
  await vue.nextTick();
  for (const fn of unmountHooks) fn();
  await new Promise(resolve => setTimeout(resolve, 220));
  assert.deepEqual(filterCalls, ['Alpha']);
});

test('PERF-FE-03: uploadFile 移除全量 GET Blob 二次下载，UserDeptTree 180ms 防抖且断点对齐 1023px', async () => {
  // 1. uploadFile 不再触发 GET previewLink 下载校验
  const requests = [];
  let xhrPutCount = 0;
  class MockXMLHttpRequest {
    constructor() {
      this.upload = {};
    }
    open() {}
    setRequestHeader() {}
    send() {
      xhrPutCount += 1;
      this.status = 200;
      this.onload?.();
    }
  }
  const fileCode = ts.transpileModule(fs.readFileSync('src/api/resource/file.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const fileExports = {};
  vm.runInNewContext(fileCode, {
    exports: fileExports,
    require: name => {
      if (name === '@/axios') {
        return {
          default: async cfg => {
            requests.push({ url: cfg.url, method: cfg.method, responseType: cfg.responseType });
            if (cfg.url.includes('direct-upload/init')) {
              return {
                data: {
                  data: {
                    mode: 'presigned_put',
                    upload_id: 'u-1',
                    upload_url: 'https://oss.example.com/blade/obj/a.png?sig=put',
                    method: 'PUT',
                    max_file_size: 100 * 1024 * 1024,
                  },
                },
              };
            }
            if (cfg.url.includes('direct-upload/complete')) {
              return {
                data: {
                  data: { id: '1001', name: 'obj/a.png', original_name: 'a.png', domain: 'oss' },
                },
              };
            }
            if (cfg.url.includes('presigned-url')) {
              return { data: { data: { url: 'https://cdn.example.com/a.png?sig=1', direct: true } } };
            }
            throw new Error(`Unexpected request: ${cfg.url}`);
          },
        };
      }
      if (name === '@/config/env') return { baseUrl: '' };
      if (name === '@/lang') return { t: k => k };
      if (name === '@/utils/session') {
        return {
          getAuthSession: () => null,
          isSessionCurrent: () => true,
          StaleSessionError: class extends Error {},
        };
      }
      throw new Error(`Unexpected dep ${name}`);
    },
    XMLHttpRequest: MockXMLHttpRequest,
    URL,
    Error,
    Promise,
    Set,
    Object,
    Number,
    Math,
    window: { location: { origin: 'https://app.example.com' } },
  });

  const uploaded = await fileExports.uploadFile({ size: 1024, name: 'a.png' });
  assert.equal(xhrPutCount, 1);
  assert.equal(uploaded.previewLink, 'https://cdn.example.com/a.png?sig=1');
  assert.equal(requests.length, 3);
  assert.equal(requests.some(r => r.responseType === 'blob'), false);

  // 2. UserDeptTree 180ms 防抖 + matchMedia('(max-width: 1023px)') 监听与销毁
  const deptSrc = fs.readFileSync('src/views/system/components/user-dept-tree.vue', 'utf8');
  assert.match(deptSrc, /v-if="!isCompactViewport"/);
  assert.match(deptSrc, /v-else class="user-dept-tree__mobile"/);

  let mediaMatches = true;
  let mediaListener;
  let removedListener;
  const mql = {
    get matches() {
      return mediaMatches;
    },
    addEventListener: (_evt, fn) => {
      mediaListener = fn;
    },
    removeEventListener: (_evt, fn) => {
      removedListener = fn;
    },
  };
  const mountedHooks = [];
  const unmountHooks = [];
  const { component: deptComp } = loadSfc(
    'src/views/system/components/user-dept-tree.vue',
    {
      vue: {
        ...vue,
        onMounted: fn => mountedHooks.push(fn),
        onBeforeUnmount: fn => unmountHooks.push(fn),
      },
      'element-plus': { ElTree: {} },
      '@/api/system/dept': { getDeptTree: async () => ({ data: { data: [] } }) },
    },
    {
      window: {
        matchMedia: query => {
          assert.equal(query, '(max-width: 1023px)');
          return mql;
        },
      },
    }
  );
  const deptState = deptComp.setup({}, { emit() {}, expose() {} });
  assert.equal(deptState.isCompactViewport.value, true);
  for (const fn of mountedHooks) fn();
  await new Promise(resolve => setImmediate(resolve));
  mediaMatches = false;
  mediaListener({ matches: false });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(deptState.isCompactViewport.value, false);

  const deptFilters = [];
  deptState.treeRef.value = { setCurrentKey() {}, filter: v => deptFilters.push(v) };
  deptState.filterText.value = '研';
  deptState.filterText.value = '研发';
  await vue.nextTick();
  assert.equal(deptFilters.length, 0);
  await new Promise(resolve => setTimeout(resolve, 220));
  assert.deepEqual(deptFilters, ['研发']);

  for (const fn of unmountHooks) fn();
  assert.equal(removedListener, mediaListener);
});

test('PageContainer unifies transparent typography baseline, 22px title, tertiary subtitles, and resolvedEyebrow derivation', () => {
  const pageContainerSrc = fs.readFileSync('src/components/page-container/main.vue', 'utf8');
  assert.match(pageContainerSrc, /background:\s*transparent;/);
  assert.match(pageContainerSrc, /border-bottom:\s*1px solid var\(--saber-border\);/);
  assert.doesNotMatch(pageContainerSrc, /--saber-surface-hero/);
  assert.doesNotMatch(pageContainerSrc, /50vw/);
  assert.match(pageContainerSrc, /\.page-container__title\s*\{[\s\S]*?font-size:\s*22px;/);
  assert.doesNotMatch(pageContainerSrc, /\.page-container--content\s+\.page-container__title/);
  assert.match(
    pageContainerSrc,
    /\.page-container__description\s*\{[\s\S]*?color:\s*var\(--saber-text-tertiary\);[\s\S]*?font-size:\s*var\(--saber-font-size-sm\);/
  );
  assert.match(pageContainerSrc, /\.page-container__header:has\(\.page-container__tabs > \*\)/);
  assert.match(pageContainerSrc, /&:empty\s*\{\s*display:\s*none;\s*\}/);

  const bridgeSrc = fs.readFileSync('src/styles/theme/element-bridge.scss', 'utf8');
  assert.match(
    bridgeSrc,
    /\.page-container__tabs\s+\.el-tabs__nav-wrap::after\s*\{\s*display:\s*none;\s*\}/
  );

  for (const [file, selector] of [
    ['src/components/form-section/main.vue', '.form-section__description'],
    ['src/components/detail-section/main.vue', '.detail-section__description'],
    ['src/components/app-dialog/main.vue', '.app-dialog__subtitle'],
    ['src/components/detail-drawer/main.vue', '.detail-drawer__subtitle'],
  ]) {
    const src = fs.readFileSync(file, 'utf8');
    const escaped = selector.replace('.', '\\.');
    assert.match(
      src,
      new RegExp(`${escaped}\\s*\\{[\\s\\S]*?color:\\s*var\\(--saber-text-tertiary\\);`),
      `${file} ${selector} should use --saber-text-tertiary`
    );
  }

  let activePinia = { installed: true };
  let routeState = {
    path: '/system/user/',
    name: '用户管理,101',
    query: {},
    meta: { i18n: 'user' },
    matched: [],
  };
  const userStoreState = {
    menuAll: [
      {
        id: '1',
        name: 'System',
        path: '/system',
        meta: { i18n: 'system' },
        children: [
          {
            id: '101',
            name: 'User',
            path: '/system/user',
            meta: { i18n: 'user' },
          },
        ],
      },
      {
        id: '2',
        name: '权限管理',
        path: '/authority',
        meta: {},
        children: [
          {
            id: '201',
            name: '高级配置',
            path: '/authority/advanced',
            meta: {},
            children: [
              {
                id: '202',
                name: '数据权限',
                path: '/authority/datascope',
                meta: {},
              },
            ],
          },
        ],
      },
    ],
    menu: [],
  };
  const routeLabels = {
    'route.system': '系统管理',
    'route.user': '用户管理',
  };

  const { component } = loadSfc('src/components/page-container/main.vue', {
    vue: { ...vue, useSlots: () => ({}) },
    'vue-i18n': {
      useI18n: () => ({
        t: key => routeLabels[key] ?? key,
        te: key => key in routeLabels,
      }),
    },
    pinia: {
      getActivePinia: () => activePinia,
    },
    'vue-router': {
      useRoute: () => routeState,
    },
    '@/store/user': {
      useUserStore: () => userStoreState,
    },
  });

  // 1. 单级父菜单 + i18n 映射与末尾斜杠归一化
  const singleLevel = component.setup(
    { layout: 'workspace', showBreadcrumb: false },
    { emit() {}, expose() {} }
  );
  assert.equal(singleLevel.resolvedTitle.value, '用户管理');
  assert.equal(singleLevel.resolvedEyebrow.value, '系统管理');

  // 2. 多级菜单树路径自动用 " / " 连接
  routeState = {
    path: '/authority/datascope',
    name: '数据权限,202',
    query: {},
    meta: {},
    matched: [],
  };
  const multiLevel = component.setup(
    { layout: 'content', showBreadcrumb: false },
    { emit() {}, expose() {} }
  );
  assert.equal(multiLevel.resolvedEyebrow.value, '权限管理 / 高级配置');

  // 3. 回退到 route.matched 时过滤内部 menu-shell:* 名称与重复标题
  userStoreState.menuAll = [];
  routeState = {
    path: '/commerce/orders',
    name: '订单与售后',
    query: {},
    meta: {},
    matched: [
      { path: '/commerce-ops', name: 'menu-shell:300', meta: {}, children: [{}] },
      { path: '/commerce', name: '商城运营', meta: {}, children: [{}] },
      { path: '/commerce/orders', name: '订单与售后', meta: {}, children: [] },
    ],
  };
  const fallbackMatched = component.setup(
    { layout: 'workspace', title: '订单与售后', showBreadcrumb: false },
    { emit() {}, expose() {} }
  );
  assert.equal(fallbackMatched.resolvedEyebrow.value, '商城运营');

  // 4. 显式 eyebrow 覆写与空字符串关闭
  const explicitEyebrow = component.setup(
    { layout: 'content', eyebrow: ' 自定义分组 ', showBreadcrumb: false },
    { emit() {}, expose() {} }
  );
  assert.equal(explicitEyebrow.resolvedEyebrow.value, '自定义分组');

  const disabledEyebrow = component.setup(
    { layout: 'content', eyebrow: '', showBreadcrumb: false },
    { emit() {}, expose() {} }
  );
  assert.equal(disabledEyebrow.resolvedEyebrow.value, '');

  // 5. 未激活 Pinia 时安全降级而不抛错
  activePinia = undefined;
  routeState = {
    path: '/wel/index',
    name: '工作台',
    query: {},
    meta: {},
    matched: [{ path: '/wel/index', name: '工作台', meta: {}, children: [] }],
  };
  const withoutPinia = component.setup(
    { layout: 'content', showBreadcrumb: false },
    { emit() {}, expose() {} }
  );
  assert.equal(withoutPinia.resolvedEyebrow.value, '');
});
