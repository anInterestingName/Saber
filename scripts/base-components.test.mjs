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

test('RowActions keeps [view, edit, ...safe, ...danger, delete] order and avoids single-item overflow', () => {
  const { component } = loadSfc('src/components/row-actions/main.vue');

  // 场景 1：存在自定义安全动作时，查看依然在编辑前面，且 3 个动作（maxInline=2）直接内联不生成更多菜单
  const threeActions = component.setup(
    {
      showView: true,
      showEdit: true,
      showDelete: false,
      actions: [{ key: 'assign', label: '分配' }],
      maxInline: 2,
    },
    { emit() {}, expose() {} }
  );
  assert.deepEqual(
    Array.from(threeActions.inlineActions.value, a => a.id),
    ['builtin:view', 'builtin:edit', 'custom:assign']
  );
  assert.equal(threeActions.overflowActions.value.length, 0);

  // 场景 2：4 个动作超出 maxInline+1，按序保留前 2 个内联、后 2 个溢出（含危险动作排在最后）
  const fourActions = component.setup(
    {
      showView: true,
      showEdit: true,
      showDelete: true,
      actions: [
        { key: 'assign', label: '分配', disabled: true, disabledReason: '无权限', loading: true },
      ],
      maxInline: 2,
    },
    { emit() {}, expose() {} }
  );
  assert.deepEqual(
    Array.from(fourActions.inlineActions.value, a => a.id),
    ['builtin:view', 'builtin:edit']
  );
  assert.deepEqual(
    Array.from(fourActions.overflowActions.value, a => a.id),
    ['custom:assign', 'builtin:delete']
  );
  assert.equal(fourActions.overflowActions.value[0].disabledReason, '无权限');
  assert.equal(fourActions.overflowActions.value[0].loading, true);

  // 场景 3：显式强制溢出 overflow=true 即使总数<=3 也放入溢出菜单
  const forcedOverflow = component.setup(
    {
      showView: true,
      showEdit: true,
      actions: [{ key: 'reset', label: '重置', overflow: true }],
      maxInline: 2,
    },
    { emit() {}, expose() {} }
  );
  assert.deepEqual(
    Array.from(forcedOverflow.inlineActions.value, a => a.id),
    ['builtin:view', 'builtin:edit']
  );
  assert.deepEqual(
    Array.from(forcedOverflow.overflowActions.value, a => a.id),
    ['custom:reset']
  );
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

test('Shared primitives (StatusTag, CopyChip, StatusTabs, MetricStrip, QrCode, SettingsRail) & ListPanel work cleanly', async () => {
  // StatusTag
  const { component: statusTag } = loadSfc('src/components/status-tag/main.vue');
  const tagState = statusTag.setup({ tone: 'success', type: 'danger' }, { emit() {}, expose() {} });
  assert.equal(tagState.resolvedTone.value, 'success');
  const tagFallback = statusTag.setup({ type: 'warning' }, { emit() {}, expose() {} });
  assert.equal(tagFallback.resolvedTone.value, 'warning');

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
  const { component: settingsRail } = loadSfc('src/components/settings-rail/main.vue');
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
