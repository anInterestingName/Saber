import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { compileScript, parse } from '@vue/compiler-sfc';
import ts from 'typescript';
import * as vue from 'vue';

class MockElement {
  constructor({
    width = 0,
    display = 'block',
    visibility = 'visible',
    paddingLeft = '0px',
    paddingRight = '0px',
    columnGap = '8px',
    gap = '8px',
    classes = [],
    attrs = {},
  } = {}) {
    this._width = width;
    this._display = display;
    this._visibility = visibility;
    this._paddingLeft = paddingLeft;
    this._paddingRight = paddingRight;
    this._columnGap = columnGap;
    this._gap = gap;
    this.children = [];
    this.parentElement = null;
    this._classes = new Set(classes);
    this._attrs = new Map(Object.entries(attrs));
    this.classList = {
      contains: cls => this._classes.has(cls),
    };
  }

  appendChild(child) {
    child.parentElement = this;
    this.children.push(child);
    return child;
  }

  removeChild(child) {
    const idx = this.children.indexOf(child);
    if (idx !== -1) {
      this.children.splice(idx, 1);
      child.parentElement = null;
    }
    return child;
  }

  hasAttribute(name) {
    return this._attrs.has(name);
  }

  getAttribute(name) {
    return this._attrs.get(name) ?? null;
  }

  setAttribute(name, value = '') {
    this._attrs.set(name, String(value));
  }

  removeAttribute(name) {
    this._attrs.delete(name);
  }

  toggleAttribute(name, force) {
    const next = force === undefined ? !this._attrs.has(name) : Boolean(force);
    if (next) this._attrs.set(name, '');
    else this._attrs.delete(name);
    return next;
  }

  getBoundingClientRect() {
    return { width: this._width };
  }

  querySelector(selector) {
    if (selector === ':scope > .search-panel__row') {
      return this.children.find(child => child._classes.has('search-panel__row')) ?? null;
    }
    if (selector === ':scope > [data-search-panel-actions]') {
      return this.children.find(child => child.hasAttribute('data-search-panel-actions')) ?? null;
    }
    return null;
  }
}

const createHarness = ({ rowWidth, fieldsConfig, toggleWidth = 76 }) => {
  const filename = 'src/components/search-panel/main.vue';
  const source = readFileSync(filename, 'utf8');
  const { content } = compileScript(parse(source, { filename }).descriptor, {
    id: 'search-panel',
  });
  const compiled = ts.transpileModule(content, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  }).outputText;

  const mountedHooks = [];
  const unmountedHooks = [];
  const frameQueue = new Map();
  let nextFrameId = 1;
  let resizeCallback;
  let mutationCallback;
  let measureCount = 0;

  const contentEl = new MockElement({ width: rowWidth });
  const rowEl = new MockElement({ width: rowWidth, classes: ['search-panel__row'] });
  contentEl.appendChild(rowEl);

  const fields = fieldsConfig.map(config => {
    const field = new MockElement({
      width: config.width,
      display: config.display ?? 'block',
      visibility: config.visibility ?? 'visible',
      attrs: config.prop ? { 'data-prop': config.prop } : {},
    });
    rowEl.appendChild(field);
    return field;
  });

  const actionsEl = new MockElement({
    width: 196,
    columnGap: '8px',
    gap: '8px',
    paddingLeft: '12px',
    paddingRight: '12px',
    attrs: { 'data-search-panel-actions': '' },
  });
  const resetBtn = new MockElement({ width: 82 });
  const submitBtn = new MockElement({ width: 82 });
  const toggleBtn = new MockElement({
    width: toggleWidth,
    classes: ['search-panel__toggle'],
  });
  actionsEl.appendChild(resetBtn);
  actionsEl.appendChild(submitBtn);
  rowEl.appendChild(actionsEl);

  const syncToggleElement = canExpand => {
    const mounted = actionsEl.children.includes(toggleBtn);
    if (canExpand && !mounted) {
      actionsEl.appendChild(toggleBtn);
    } else if (!canExpand && mounted) {
      actionsEl.removeChild(toggleBtn);
    }
  };

  const hooks = {
    ...vue,
    onMounted: fn => mountedHooks.push(fn),
    onBeforeUnmount: fn => unmountedHooks.push(fn),
  };

  class MockResizeObserver {
    constructor(cb) {
      resizeCallback = cb;
    }
    observe() {}
    disconnect() {}
  }

  class MockMutationObserver {
    constructor(cb) {
      mutationCallback = cb;
    }
    observe() {}
    disconnect() {}
  }

  const windowListeners = new Map();
  const windowStub = {
    getComputedStyle: el => ({
      display: el._display,
      visibility: el._visibility,
      paddingLeft: el._paddingLeft,
      paddingRight: el._paddingRight,
      columnGap: el._columnGap,
      gap: el._gap,
    }),
    addEventListener(type, fn) {
      if (!windowListeners.has(type)) windowListeners.set(type, new Set());
      windowListeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      windowListeners.get(type)?.delete(fn);
    },
  };

  const dependencies = {
    vue: hooks,
    'vue-i18n': { useI18n: () => ({ t: key => key }) },
    '@element-plus/icons-vue': {
      ArrowDown: {},
      ArrowUp: {},
      RefreshLeft: {},
      Search: {},
    },
  };

  const exports = {};
  runInNewContext(compiled, {
    exports,
    require: name => {
      if (Object.hasOwn(dependencies, name)) return dependencies[name];
      throw new Error(`缺少测试依赖 ${name}`);
    },
    HTMLElement: MockElement,
    ResizeObserver: MockResizeObserver,
    MutationObserver: MockMutationObserver,
    window: windowStub,
    requestAnimationFrame: cb => {
      const id = nextFrameId++;
      frameQueue.set(id, cb);
      return id;
    },
    cancelAnimationFrame: id => {
      frameQueue.delete(id);
    },
  });

  const component = exports.default;
  const state = component.setup({ model: {} }, { emit() {}, expose() {} });
  state.contentRef.value = contentEl;

  const flush = async () => {
    await vue.nextTick();
    while (frameQueue.size > 0) {
      const entries = Array.from(frameQueue.entries());
      frameQueue.clear();
      for (const [, cb] of entries) {
        measureCount += 1;
        cb();
        syncToggleElement(state.canExpand.value);
        await vue.nextTick();
      }
    }
  };

  const mount = async () => {
    for (const fn of mountedHooks) fn();
    await flush();
  };

  const unmount = () => {
    for (const fn of unmountedHooks) fn();
  };

  return {
    state,
    contentEl,
    rowEl,
    actionsEl,
    fields,
    toggleBtn,
    windowListeners,
    mount,
    unmount,
    flush,
    getMeasureCount: () => measureCount,
    getFrameCount: () => frameQueue.size,
    getObserversActive: () => Boolean(resizeCallback || mutationCallback),
    triggerMountedHooks: () => {
      for (const fn of mountedHooks) fn();
    },
    triggerResize: async entries => {
      resizeCallback?.(entries);
      await flush();
    },
    triggerMutation: async mutations => {
      mutationCallback?.(mutations);
      await flush();
    },
  };
};

test('定宽模式展开左侧类目树且存在隐藏列时，3 个可见筛选项与操作区单行对齐且不误触发展开按钮', async () => {
  const harness = createHarness({
    rowWidth: 1000,
    fieldsConfig: [
      { width: 250 },
      { width: 250, display: 'none' },
      { width: 250 },
      { width: 250 },
    ],
  });

  await harness.mount();

  assert.equal(harness.state.canExpand.value, false);
  assert.equal(harness.state.followFields.value, false);
  assert.equal(harness.state.collapsedFieldCount.value, 3);
  assert.equal(
    harness.fields.some(field => field.hasAttribute('data-search-panel-collapsed')),
    false
  );
  harness.unmount();
});

test('4 个可见字段超出单行时启用折叠，展开/收起仅作用于可见字段并忽略隐藏列', async () => {
  const harness = createHarness({
    rowWidth: 1120,
    fieldsConfig: [
      { width: 280 },
      { width: 280, display: 'none' },
      { width: 280 },
      { width: 280 },
      { width: 280 },
    ],
  });

  await harness.mount();

  assert.equal(harness.state.canExpand.value, true);
  assert.equal(harness.state.collapsedFieldCount.value, 3);
  assert.equal(harness.fields[0].hasAttribute('data-search-panel-collapsed'), false);
  assert.equal(harness.fields[1].hasAttribute('data-search-panel-collapsed'), false);
  assert.equal(harness.fields[2].hasAttribute('data-search-panel-collapsed'), false);
  assert.equal(harness.fields[3].hasAttribute('data-search-panel-collapsed'), false);
  assert.equal(harness.fields[4].hasAttribute('data-search-panel-collapsed'), true);

  harness.state.toggleExpanded();
  assert.equal(harness.state.expanded.value, true);
  assert.equal(harness.fields[4].hasAttribute('data-search-panel-collapsed'), false);
  harness.unmount();
});

test('容器变宽或第 4 字段隐藏后，canExpand 正确恢复为 false 而不受已渲染展开按钮宽度卡死', async () => {
  const harness = createHarness({
    rowWidth: 1120,
    fieldsConfig: [
      { width: 280 },
      { width: 280 },
      { width: 280 },
      { width: 280 },
    ],
  });

  await harness.mount();
  assert.equal(harness.state.canExpand.value, true);
  assert.equal(harness.actionsEl.children.includes(harness.toggleBtn), true);

  // 总字段宽度 4*280=1120，仅基础按钮 196 时，rowWidth=1320 可完整单行放下（但含 toggle 280 时 1120+280>1320）
  harness.rowEl._width = 1320;
  await harness.triggerResize();

  assert.equal(harness.state.canExpand.value, false);
  assert.equal(harness.state.expanded.value, false);
  assert.equal(harness.state.collapsedFieldCount.value, 4);
  assert.equal(harness.actionsEl.children.includes(harness.toggleBtn), false);
  harness.unmount();
});

test('2 个可见字段且总宽度足够时启用行内紧跟布局', async () => {
  const harness = createHarness({
    rowWidth: 1200,
    fieldsConfig: [
      { width: 300 },
      { width: 300 },
    ],
  });

  await harness.mount();

  assert.equal(harness.state.canExpand.value, false);
  assert.equal(harness.state.followFields.value, true);
  assert.equal(harness.state.collapsedFieldCount.value, 2);
  harness.unmount();
});

test('隐藏容器 rowWidth 为 0 时保护现有状态，仅内部表单控件变更不触发多余重算', async () => {
  const harness = createHarness({
    rowWidth: 1120,
    fieldsConfig: [
      { width: 280 },
      { width: 280 },
      { width: 280 },
      { width: 280 },
    ],
  });

  await harness.mount();
  assert.equal(harness.state.canExpand.value, true);
  assert.equal(harness.fields[3].hasAttribute('data-search-panel-collapsed'), true);

  harness.rowEl._width = 0;
  await harness.triggerResize();
  assert.equal(harness.state.canExpand.value, true);
  assert.equal(harness.state.collapsedFieldCount.value, 3);
  assert.equal(harness.fields[3].hasAttribute('data-search-panel-collapsed'), true);

  const countBefore = harness.getMeasureCount();
  const nestedInput = new MockElement();
  harness.fields[0].appendChild(nestedInput);
  await harness.triggerMutation([{ type: 'attributes', target: nestedInput }]);
  assert.equal(harness.getMeasureCount(), countBefore);
  harness.unmount();
});

test('WO-11 M21: 同 tick 卸载时不泄漏 window.resize 监听或未取消的 rAF', async () => {
  const harness = createHarness({
    rowWidth: 1120,
    fieldsConfig: [{ width: 280 }, { width: 280 }],
  });

  harness.triggerMountedHooks();
  harness.unmount();
  await harness.flush();

  assert.equal(harness.windowListeners.get('resize')?.size ?? 0, 0);
  assert.equal(harness.getObserversActive(), false);
  assert.equal(harness.getFrameCount(), 0);
});

test('PERF-FE-03: ResizeObserver 忽略纯高度变化，单次读取字段尺寸，仅监听 childList', async () => {
  const harness = createHarness({
    rowWidth: 1120,
    fieldsConfig: [
      { width: 280, prop: 'a' },
      { width: 280, prop: 'b' },
      { width: 280, prop: 'c' },
      { width: 280, prop: 'd' },
    ],
  });

  let rectReads = 0;
  const origRect = harness.fields[3].getBoundingClientRect.bind(harness.fields[3]);
  harness.fields[3].getBoundingClientRect = () => {
    rectReads += 1;
    return origRect();
  };

  await harness.mount();
  // 首次挂载触发初测（与 canExpand 翻 true 后的二测）：每次 measureCapacity 对每个可见字段只读 1 次 rect
  const readsPerMeasure = rectReads / harness.getMeasureCount();
  assert.equal(readsPerMeasure, 1);

  // ResizeObserver 首次带入当前宽度 1120 -> 触发一次并记录 lastObservedWidth = 1120
  await harness.triggerResize([{ contentRect: { width: 1120, height: 100 } }]);
  const countAfterInitWidth = harness.getMeasureCount();

  // 仅 height 变化而 width 仍为 1120（含浮点微差 1120.2 -> round 1120）不应触发重测
  await harness.triggerResize([{ contentRect: { width: 1120.2, height: 160 } }]);
  assert.equal(harness.getMeasureCount(), countAfterInitWidth);

  // 宽度变化为 1320 时触发重测
  harness.rowEl._width = 1320;
  await harness.triggerResize([{ contentRect: { width: 1320, height: 160 } }]);
  assert.equal(harness.getMeasureCount(), countAfterInitWidth + 1);
  assert.equal(harness.state.canExpand.value, false);

  // MutationObserver 仅 childList 生效；且仅增删 actions 不触发
  const countBeforeActionsMutation = harness.getMeasureCount();
  await harness.triggerMutation([
    { type: 'childList', addedNodes: [harness.actionsEl], removedNodes: [] },
  ]);
  assert.equal(harness.getMeasureCount(), countBeforeActionsMutation);
  harness.unmount();
});

test('PERF-FE-03: SearchPanel hiddenActiveCount 优先消费显式 prop 或纯 JS model 判定', async () => {
  const source = readFileSync('src/components/search-panel/main.vue', 'utf8');
  assert.equal(source.includes("window.addEventListener('resize'"), false);
  assert.equal(source.includes('subtree: true'), false);

  const filename = 'src/components/search-panel/main.vue';
  const { content } = compileScript(parse(source, { filename }).descriptor, { id: 'sp-active' });
  const compiled = ts.transpileModule(content, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;

  const mountedHooks = [];
  const unmountedHooks = [];
  const props = vue.reactive({
    model: { kw: '', status: 'OPEN', extra: '' },
    hiddenActiveCount: undefined,
  });
  const exports = {};
  const rowEl = new MockElement({ width: 800, classes: ['search-panel__row'] });
  const contentEl = new MockElement({ width: 800 });
  contentEl.appendChild(rowEl);
  const f1 = new MockElement({ width: 300, attrs: { 'data-prop': 'kw' } });
  const f2 = new MockElement({ width: 300, attrs: { 'data-prop': 'status' } });
  const f3 = new MockElement({ width: 300, attrs: { 'data-prop': 'extra' } });
  rowEl.appendChild(f1);
  rowEl.appendChild(f2);
  rowEl.appendChild(f3);
  const actionsEl = new MockElement({ width: 196, attrs: { 'data-search-panel-actions': '' } });
  actionsEl.appendChild(new MockElement({ width: 82 }));
  actionsEl.appendChild(new MockElement({ width: 82 }));
  rowEl.appendChild(actionsEl);

  runInNewContext(compiled, {
    exports,
    require: name => {
      if (name === 'vue') return { ...vue, onMounted: fn => mountedHooks.push(fn), onBeforeUnmount: fn => unmountedHooks.push(fn) };
      if (name === 'vue-i18n') return { useI18n: () => ({ t: k => k }) };
      if (name === '@element-plus/icons-vue') return { ArrowDown: {}, ArrowUp: {}, RefreshLeft: {}, Search: {} };
      throw new Error(`Unexpected ${name}`);
    },
    HTMLElement: MockElement,
    ResizeObserver: class { observe() {} disconnect() {} },
    MutationObserver: class { observe() {} disconnect() {} },
    window: { getComputedStyle: el => ({ display: el._display, visibility: el._visibility, paddingLeft: '0px', paddingRight: '0px', columnGap: '8px', gap: '8px' }) },
    requestAnimationFrame: cb => { cb(); return 1; },
    cancelAnimationFrame() {},
  });

  const state = exports.default.setup(props, { emit() {}, expose() {} });
  state.contentRef.value = contentEl;
  for (const fn of mountedHooks) fn();
  await vue.nextTick();
  await vue.nextTick();

  assert.equal(state.canExpand.value, true);
  assert.equal(state.resolvedHiddenActiveCount.value, 1);

  props.model.extra = 'hello';
  await vue.nextTick();
  await vue.nextTick();
  assert.equal(state.resolvedHiddenActiveCount.value, 2);

  props.hiddenActiveCount = 5;
  await vue.nextTick();
  assert.equal(state.resolvedHiddenActiveCount.value, 5);
  for (const fn of unmountedHooks) fn();
});

test('PERF-FE-03: isModelValueActive / hiddenActiveCount 准确判定 Date、有效范围与无效 Date', async () => {
  const filename = 'src/components/search-panel/main.vue';
  const source = readFileSync(filename, 'utf8');
  const { content } = compileScript(parse(source, { filename }).descriptor, { id: 'sp-date' });
  const compiled = ts.transpileModule(content, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;

  const mountedHooks = [];
  const unmountedHooks = [];
  const props = vue.reactive({
    model: {
      kw: '',
      singleDate: null,
      dateRange: null,
    },
  });
  const exports = {};
  const rowEl = new MockElement({ width: 800, classes: ['search-panel__row'] });
  const contentEl = new MockElement({ width: 800 });
  contentEl.appendChild(rowEl);
  const f1 = new MockElement({ width: 300, attrs: { 'data-prop': 'kw' } });
  const f2 = new MockElement({ width: 300, attrs: { 'data-prop': 'singleDate' } });
  const f3 = new MockElement({ width: 300, attrs: { 'data-search-prop': 'dateRange' } });
  rowEl.appendChild(f1);
  rowEl.appendChild(f2);
  rowEl.appendChild(f3);
  const actionsEl = new MockElement({ width: 196, attrs: { 'data-search-panel-actions': '' } });
  actionsEl.appendChild(new MockElement({ width: 82 }));
  actionsEl.appendChild(new MockElement({ width: 82 }));
  rowEl.appendChild(actionsEl);

  runInNewContext(compiled, {
    exports,
    require: name => {
      if (name === 'vue') {
        return {
          ...vue,
          onMounted: fn => mountedHooks.push(fn),
          onBeforeUnmount: fn => unmountedHooks.push(fn),
        };
      }
      if (name === 'vue-i18n') return { useI18n: () => ({ t: k => k }) };
      if (name === '@element-plus/icons-vue') {
        return { ArrowDown: {}, ArrowUp: {}, RefreshLeft: {}, Search: {} };
      }
      throw new Error(`Unexpected ${name}`);
    },
    HTMLElement: MockElement,
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
    MutationObserver: class {
      observe() {}
      disconnect() {}
    },
    window: {
      getComputedStyle: el => ({
        display: el._display,
        visibility: el._visibility,
        paddingLeft: '0px',
        paddingRight: '0px',
        columnGap: '8px',
        gap: '8px',
      }),
    },
    requestAnimationFrame: cb => {
      cb();
      return 1;
    },
    cancelAnimationFrame() {},
  });

  const state = exports.default.setup(props, { emit() {}, expose() {} });
  state.contentRef.value = contentEl;
  for (const fn of mountedHooks) fn();
  await vue.nextTick();
  await vue.nextTick();

  assert.equal(state.canExpand.value, true);
  assert.equal(state.resolvedHiddenActiveCount.value, 0);

  // 单个有效 Date
  props.model.singleDate = new Date('2026-05-01T00:00:00.000Z');
  await vue.nextTick();
  await vue.nextTick();
  assert.equal(state.resolvedHiddenActiveCount.value, 1);

  // 无效 Date 不应计入激活条件
  props.model.singleDate = new Date('invalid');
  await vue.nextTick();
  await vue.nextTick();
  assert.equal(state.resolvedHiddenActiveCount.value, 0);

  // 有效 [Date, Date] 范围应计入 1 个激活条件
  props.model.dateRange = [
    new Date('2026-05-01T00:00:00.000Z'),
    new Date('2026-05-02T23:59:59.000Z'),
  ];
  await vue.nextTick();
  await vue.nextTick();
  assert.equal(state.resolvedHiddenActiveCount.value, 1);

  // 全部为无效 Date 的数组不应计入激活条件
  props.model.dateRange = [new Date('invalid'), new Date('invalid')];
  await vue.nextTick();
  await vue.nextTick();
  assert.equal(state.resolvedHiddenActiveCount.value, 0);

  // 单个 Date 与有效范围同时激活应计为 2
  props.model.singleDate = new Date('2026-05-01T00:00:00.000Z');
  props.model.dateRange = [new Date('invalid'), new Date('2026-05-02T00:00:00.000Z')];
  await vue.nextTick();
  await vue.nextTick();
  assert.equal(state.resolvedHiddenActiveCount.value, 2);

  for (const fn of unmountedHooks) fn();
});

const collectVueFiles = dir => {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectVueFiles(fullPath));
    } else if (entry.name.endsWith('.vue')) {
      files.push(fullPath);
    }
  }
  return files;
};

const findTagCloseIndex = (source, startIndex) => {
  let quote = '';
  for (let i = startIndex; i < source.length; i += 1) {
    const ch = source[i];
    if (quote) {
      if (ch === quote && source[i - 1] !== '\\') quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '>') {
      return i;
    }
  }
  return -1;
};

const extractSearchPanelBlocks = source => {
  const blocks = [];
  const openToken = '<search-panel';
  const closeToken = '</search-panel>';
  let cursor = 0;

  while (cursor < source.length) {
    const openStart = source.indexOf(openToken, cursor);
    if (openStart === -1) break;
    const afterName = source[openStart + openToken.length];
    if (afterName && !/[\s>]/.test(afterName)) {
      cursor = openStart + openToken.length;
      continue;
    }
    const openEnd = findTagCloseIndex(source, openStart + openToken.length);
    if (openEnd === -1) break;
    const attrs = source.slice(openStart + openToken.length, openEnd);
    const closeStart = source.indexOf(closeToken, openEnd + 1);
    if (closeStart === -1) break;
    blocks.push({
      attrs,
      body: source.slice(openEnd + 1, closeStart),
    });
    cursor = closeStart + closeToken.length;
  }

  return blocks;
};

const extractFormItems = body => {
  const items = [];
  const openToken = '<el-form-item';
  let cursor = 0;

  while (cursor < body.length) {
    const openStart = body.indexOf(openToken, cursor);
    if (openStart === -1) break;
    const afterName = body[openStart + openToken.length];
    if (afterName && !/[\s>]/.test(afterName)) {
      cursor = openStart + openToken.length;
      continue;
    }
    const openEnd = findTagCloseIndex(body, openStart + openToken.length);
    if (openEnd === -1) break;
    items.push(body.slice(openStart + openToken.length, openEnd));
    cursor = openEnd + 1;
  }

  return items;
};

test('PERF-FE-03 防回流: 全仓所有 ≥3 条件 <search-panel> 业务页均已声明 prop 或 data-search-prop', () => {
  const vueFiles = collectVueFiles('src');
  const checkedPanels = [];
  const violations = [];

  for (const file of vueFiles) {
    const rel = relative('.', file).replace(/\\/g, '/');
    const source = readFileSync(file, 'utf8');
    const blocks = extractSearchPanelBlocks(source);

    for (const block of blocks) {
      if (/\b:?hidden-active-count\b/.test(block.attrs)) continue;
      const items = extractFormItems(block.body);
      if (items.length < 3) continue;

      checkedPanels.push({ file: rel, count: items.length });
      items.forEach((itemAttrs, idx) => {
        const hasProp = /(?:^|\s):?(?:prop|data-search-prop|data-prop)=/.test(itemAttrs);
        if (!hasProp) {
          violations.push(`${rel} 第 ${idx + 1} 个 <el-form-item> 缺少 prop / data-search-prop`);
        }
      });
    }
  }

  assert.ok(
    checkedPanels.length >= 13,
    `预期至少扫描到 13 个 ≥3 条件 <search-panel>，实际为 ${checkedPanels.length}`
  );
  assert.deepEqual(violations, []);
});
