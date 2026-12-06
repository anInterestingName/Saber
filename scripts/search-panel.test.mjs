import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
    triggerResize: async () => {
      resizeCallback?.();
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
