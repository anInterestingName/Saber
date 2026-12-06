import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import * as vue from 'vue';

const evaluateTs = (file, imports = {}, globals = {}) => {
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
      assert.ok(name in imports, `Unexpected dependency ${name}`);
      return imports[name];
    },
    Error,
    Map,
    Set,
    Date,
    Math,
    Promise,
    JSON,
    Array,
    Object,
    ...globals,
  });
  return mod.exports;
};

test('clipboard copyText supports Clipboard API, textarea fallback, and empty/failure handling', async () => {
  const messages = [];
  let clipboardWritten = '';
  let execResult = true;
  let appendedTextarea = null;

  const docStub = {
    body: {
      appendChild(el) {
        appendedTextarea = el;
      },
    },
    createElement(tag) {
      assert.equal(tag, 'textarea');
      return {
        value: '',
        style: {},
        attrs: {},
        setAttribute(k, v) {
          this.attrs[k] = v;
        },
        select() {},
        remove() {
          appendedTextarea = null;
        },
      };
    },
    execCommand(cmd) {
      assert.equal(cmd, 'copy');
      return execResult;
    },
  };

  const winStub = { isSecureContext: true };
  const navStub = {
    clipboard: {
      async writeText(text) {
        clipboardWritten = text;
      },
    },
  };

  const { copyText, copyWithToast } = evaluateTs(
    'src/utils/clipboard.ts',
    {
      'element-plus': {
        ElMessage: {
          success: msg => messages.push(['success', msg]),
          error: msg => messages.push(['error', msg]),
        },
      },
      '@/lang': { t: key => key },
    },
    {
      navigator: navStub,
      window: winStub,
      document: docStub,
    }
  );

  assert.equal(await copyText(''), false);
  assert.equal(await copyText(null), false);
  assert.equal(await copyText(undefined), false);

  assert.equal(await copyText('hello-123'), true);
  assert.equal(clipboardWritten, 'hello-123');

  // 非安全上下文走 textarea + execCommand 降级
  winStub.isSecureContext = false;
  assert.equal(await copyWithToast(42, '已拷贝'), true);
  assert.equal(appendedTextarea, null);
  assert.deepEqual(messages.at(-1), ['success', '已拷贝']);

  // 复制失败时弹出错误提示
  execResult = false;
  assert.equal(await copyWithToast('secret', { errorMessage: '失败提示' }), false);
  assert.deepEqual(messages.at(-1), ['error', '失败提示']);
});

test('useFormDirty tracks snapshot changes regardless of key order, marks clean, and resets proxy refs', () => {
  const { useFormDirty } = evaluateTs('src/composables/useFormDirty.ts', { vue });

  const form = vue.ref({ name: 'alpha', meta: { a: 1, b: 2 } });
  const active = vue.ref(true);
  const { dirty, markClean, reset } = useFormDirty(form, {
    enabled: () => active.value,
  });

  assert.equal(dirty.value, false);

  // 同内容不同 key 顺序不误判为脏
  form.value = { meta: { b: 2, a: 1 }, name: 'alpha' };
  assert.equal(dirty.value, false);

  // 真实修改后变脏
  form.value.name = 'beta';
  assert.equal(dirty.value, true);

  // 禁用条件下不报脏
  active.value = false;
  assert.equal(dirty.value, false);
  active.value = true;
  assert.equal(dirty.value, true);

  // reset 回退到最近一次基准快照
  reset();
  assert.equal(form.value.name, 'alpha');
  assert.equal(dirty.value, false);

  // markClean 更新基准快照
  form.value.meta.a = 99;
  assert.equal(dirty.value, true);
  markClean();
  assert.equal(dirty.value, false);

  // reset(newValue) 替换表单并刷新基准
  reset({ name: 'gamma', meta: { a: 0, b: 0 } });
  assert.equal(form.value.name, 'gamma');
  assert.equal(dirty.value, false);
});

test('usePagedList handles failed recovery, handlePageChange, and empty-last-page fallback', async () => {
  const { usePagedList } = evaluateTs('src/composables/usePagedList.ts', { vue });

  const calls = [];
  let mode = 'normal';
  const list = usePagedList({
    fetcher: async (current, size, query) => {
      calls.push({ current, size, query });
      if (mode === 'fail') throw new Error('network error');
      if (mode === 'empty-page-2' && current === 2) {
        return { records: [], total: 10 };
      }
      if (mode === 'always-empty') {
        return { records: [], total: 10 };
      }
      return { records: [{ id: current }], total: 20 };
    },
    resolveResponse: res => res,
    createInitialQuery: () => ({ keyword: '' }),
  });

  // 失败后 failed=true，恢复后 failed=false
  mode = 'fail';
  await list.load();
  assert.equal(list.failed.value, true);
  assert.equal(list.loading.value, false);

  mode = 'normal';
  await list.handlePageChange({ currentPage: 2, pageSize: 20 });
  assert.equal(list.failed.value, false);
  assert.equal(list.page.value.currentPage, 2);
  assert.equal(list.page.value.pageSize, 20);
  assert.deepEqual(list.data.value, [{ id: 2 }]);

  // 删空非首页末页自动退回上一页并重新拉取
  mode = 'empty-page-2';
  await list.refresh();
  assert.equal(list.page.value.currentPage, 1);
  assert.deepEqual(list.data.value, [{ id: 1 }]);

  // 若后台持续返回空列表，最多只回退一次，不死循环
  const beforeCalls = calls.length;
  mode = 'always-empty';
  list.page.value.currentPage = 2;
  await list.load();
  assert.equal(calls.length - beforeCalls, 2);
  assert.equal(list.page.value.currentPage, 1);
  assert.equal(list.loading.value, false);
});

test('useTreeList expandAll, collapseAll, and toggleExpandAll manage expandable keys', async () => {
  const { useTreeList } = evaluateTs('src/composables/useTreeList.ts', { vue });

  const tree = useTreeList({
    fetcher: async () => [
      { id: '1', children: [{ id: '1-1', children: [{ id: '1-1-1' }] }] },
      { id: '2' },
    ],
    resolveResponse: res => res,
    createInitialQuery: () => ({}),
  });

  await tree.load();
  assert.equal(tree.isAllExpanded.value, false);

  tree.expandAll();
  assert.deepEqual(Array.from(tree.expandedRowKeys.value), ['1', '1-1']);
  assert.equal(tree.isAllExpanded.value, true);

  tree.toggleExpandAll();
  assert.deepEqual(Array.from(tree.expandedRowKeys.value), []);
  assert.equal(tree.isAllExpanded.value, false);

  tree.toggleExpandAll();
  assert.deepEqual(Array.from(tree.expandedRowKeys.value), ['1', '1-1']);
});

test('useTableSelection clearSelection clears both state and el-table instance safely', () => {
  const { useTableSelection } = evaluateTs('src/composables/useTableSelection.ts', { vue });

  let tableClearCount = 0;
  const tableRef = vue.ref({
    clearSelection: () => {
      tableClearCount += 1;
    },
  });

  const selection = useTableSelection(row => row.id, tableRef);
  selection.handleSelectionChange([{ id: '1' }, { id: '2' }]);
  assert.equal(selection.ids.value, '1,2');

  // 即使被作为 DOM click handler 传入 PointerEvent 也不报错且能清空关联 tableRef
  selection.clearSelection({ type: 'click' });
  assert.deepEqual(Array.from(selection.selectedRows.value), []);
  assert.equal(tableClearCount, 1);

  let explicitClearCount = 0;
  selection.handleSelectionChange([{ id: '3' }]);
  selection.clearSelection({
    clearSelection: () => {
      explicitClearCount += 1;
    },
  });
  assert.deepEqual(Array.from(selection.selectedRows.value), []);
  assert.equal(explicitClearCount, 1);
});
