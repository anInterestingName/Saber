// 隔离网络与浏览器 DOM，执行真实 src/views/resource/attach.vue 脚本验证 PDF 魔数校验与安全预览。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';
import ts from 'typescript';
import * as vue from 'vue';
import { parse } from '@vue/compiler-sfc';

const flush = () => new Promise(resolve => setImmediate(resolve));

const setupAttach = fetchBlobImpl => {
  const descriptor = parse(fs.readFileSync('src/views/resource/attach.vue', 'utf8')).descriptor;
  assert.ok(!descriptor.template.content.includes('sandbox='), 'PDF iframe 不得加 sandbox');
  const output = ts.transpileModule(descriptor.scriptSetup.content, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;

  const createdUrls = [];
  const revokedUrls = [];
  let urlCounter = 0;

  const imports = {
    vue: { ...vue, onMounted() {}, onBeforeUnmount() {} },
    'vue-i18n': { useI18n: () => ({ t: key => key }) },
    'vue-router': { useRouter: () => ({ push: async () => {} }) },
    '@element-plus/icons-vue': {
      CircleCheck: {},
      CircleClose: {},
      Delete: {},
      Download: {},
      Edit: {},
      InfoFilled: {},
      Link: {},
      Refresh: {},
      Share: {},
      Upload: {},
      View: {},
    },
    'element-plus': {
      ElMessage: { success() {}, warning() {}, error() {} },
      ElMessageBox: { confirm: async () => true },
    },
    '@/components/page-container/main.vue': { default: {} },
    '@/components/app-dialog/main.vue': { default: {} },
    '@/components/batch-result-dialog/main.vue': { default: {} },
    '@/components/form-dialog/main.vue': { default: {} },
    '@/components/inline-hint/main.vue': { default: {} },
    '@/components/metric-strip/main.vue': { default: {} },
    '@/components/search-panel/main.vue': { default: {} },
    '@/components/list-panel/main.vue': { default: {} },
    '@/components/list-pagination/main.vue': { default: {} },
    '@/components/row-actions/main.vue': { default: {} },
    '@/components/status-tabs/main.vue': { default: {} },
    '@/components/status-tag/main.vue': { default: {} },
    './components/attach-upload-dialog.vue': { default: {} },
    './components/attach-detail-drawer.vue': { default: {} },
    './components/attach-edit-dialog.vue': { default: {} },
    './components/attach-share-link-dialog.vue': { default: {} },
    '@/utils/feedback': {
      confirmAction: async () => true,
      notifyAction: () => ({ close() {} }),
      showSuccessMessage() {},
    },
    '@/composables/useFormDirty': { useFormDirty: () => ({ dirty: vue.ref(false), markSaved() {}, markClean() {} }) },
    '@/composables/usePagedList': {
      usePagedList: () => ({
        data: vue.ref([]),
        page: vue.ref({ currentPage: 1, pageSize: 10, total: 0 }),
        loading: vue.ref(false),
        failed: vue.ref(false),
        load: async () => {},
        search: async () => {},
        reset: async () => {},
        refresh: async () => {},
        handlePageChange() {},
      }),
    },
    '@/composables/useRemoteOptions': {
      useRemoteOptions: () => ({
        options: vue.ref([]),
        loading: vue.ref(false),
        failed: vue.ref(false),
        load: async () => {},
      }),
    },
    '@/composables/useTableSelection': {
      useTableSelection: () => ({
        selectedRows: vue.ref([]),
        selectedIds: vue.ref([]),
        clearSelection() {},
        handleSelectionChange() {},
      }),
    },
    '@/composables/useCrudPermission': {
      useCrudPermission: () => ({
        list: vue.ref(true),
        add: vue.ref(true),
        edit: vue.ref(true),
        delete: vue.ref(true),
      }),
    },
    '@/api/resource/management': {
      getAttachList: async () => ({ data: { data: { records: [], total: 0 } } }),
      getAttachSummary: async () => ({ data: { data: { all: 0, enabled: 0, disabled: 0, unbound: 0 } } }),
      getOssList: async () => ({ data: { data: { records: [] } } }),
      removeAttaches: async () => ({ data: { data: {} } }),
      bindAttachmentStorage: async () => ({}),
      updateAttachStatus: async () => ({ data: { data: {} } }),
    },
    '@/api/resource/file': {
      downloadPresignedFile: async () => ({
        url: '',
        objectKey: '',
        expires: 900,
        direct: false,
        storageDriver: 'local',
      }),
      getPresignedDownload: async () => ({
        url: '/blade-resource/attach/content?key=signed',
        objectKey: 'signed',
        expires: 900,
        direct: false,
        storageDriver: 'local',
      }),
      getUploadChannel: async () => ({
        mode: 'proxy',
        storage_driver: 'local',
        oss_code: '',
        max_file_size: 20 * 1024 * 1024,
      }),
      fetchControlledFileBlob: async url => ({ data: await fetchBlobImpl({ url }) }),
    },
    '@/axios': {
      default: async config => ({ data: await fetchBlobImpl(config) }),
    },
    '@/utils/formatBytes': { formatBytes: v => String(v) },
    '@/utils/session': {
      getAuthSession: () => ({ generation: 'gen-1' }),
      isSessionCurrent: generation => generation === 'gen-1',
    },
  };

  const scope = vue.effectScope();
  const state = scope.run(() =>
    vm.runInNewContext(
      `${output}\n({ previewVisible, previewLoading, previewFailed, previewUrl, previewKind, getPreviewKind, openPreview, clearPreview })`,
      {
        exports: {},
        require: name => {
          assert.ok(name in imports, `Unexpected dependency ${name}`);
          return imports[name];
        },
        Blob,
        Uint8Array,
        URL: {
          createObjectURL: blob => {
            const url = `blob:test-${++urlCounter}`;
            createdUrls.push({ url, type: blob.type, size: blob.size });
            return url;
          },
          revokeObjectURL: url => revokedUrls.push(url),
        },
        Error,
        Set,
        Map,
        Promise,
        setTimeout,
        clearTimeout,
      }
    )
  );
  return { state, createdUrls, revokedUrls, stop: () => scope.stop() };
};

test('WO-03 C2: 合法 %PDF- 文件封装为 application/pdf Blob 并安全预览', async () => {
  const { state, createdUrls, stop } = setupAttach(
    async () => new Blob(['%PDF-1.7\n1 0 obj\n'], { type: 'application/octet-stream' })
  );
  state.openPreview({
    id: '1',
    name: 'doc.pdf',
    original_name: 'doc.pdf',
    extension: 'pdf',
    content_type: 'application/pdf',
  });
  await flush();
  await flush();

  assert.equal(state.previewKind.value, 'pdf');
  assert.equal(state.previewFailed.value, false);
  assert.equal(state.previewLoading.value, false);
  assert.equal(state.previewUrl.value, 'blob:test-1');
  assert.equal(createdUrls.length, 1);
  assert.equal(createdUrls[0].type, 'application/pdf');
  stop();
});

test('WO-03 C2: 伪造 PDF（如 text/html XSS 载荷或过短内容）拒绝创建 blob URL 并置失败态', async () => {
  for (const badBlob of [
    new Blob(['<script>alert(1)</script>'], { type: 'text/html' }),
    new Blob(['%PDF'], { type: 'application/pdf' }),
  ]) {
    const { state, createdUrls, stop } = setupAttach(async () => badBlob);
    state.openPreview({
      id: '2',
      name: 'evil.pdf',
      original_name: 'evil.pdf',
      extension: 'pdf',
      content_type: 'application/pdf',
    });
    await flush();
    await flush();

    assert.equal(state.previewFailed.value, true);
    assert.equal(state.previewLoading.value, false);
    assert.equal(state.previewUrl.value, '');
    assert.equal(createdUrls.length, 0);
    stop();
  }
});

test('WO-03 C2: 魔数校验期间关闭弹窗不会泄漏创建 blob URL', async () => {
  let resolveFetch;
  const pendingFetch = new Promise(resolve => {
    resolveFetch = resolve;
  });
  const { state, createdUrls, stop } = setupAttach(async () => pendingFetch);
  state.openPreview({
    id: '3',
    name: 'slow.pdf',
    original_name: 'slow.pdf',
    extension: 'pdf',
    content_type: 'application/pdf',
  });
  await flush();
  state.clearPreview();
  state.previewVisible.value = false;
  resolveFetch(new Blob(['%PDF-1.7\n'], { type: 'application/pdf' }));
  await flush();
  await flush();

  assert.equal(createdUrls.length, 0);
  assert.equal(state.previewUrl.value, '');
  stop();
});

test('P0-2: 拒绝 SVG 与伪造 MIME 附件预览，合法 PNG/PDF 允许预览', () => {
  const { state, stop } = setupAttach(async () => new Blob([]));
  assert.equal(
    state.getPreviewKind({ extension: 'svg', content_type: 'image/svg+xml' }),
    'unsupported'
  );
  assert.equal(state.getPreviewKind({ extension: 'svg', content_type: '' }), 'unsupported');
  assert.equal(
    state.getPreviewKind({ extension: 'png', content_type: 'text/html' }),
    'unsupported'
  );
  assert.equal(
    state.getPreviewKind({ extension: 'png', content_type: 'image/svg+xml' }),
    'unsupported'
  );
  assert.equal(state.getPreviewKind({ extension: 'png', content_type: 'image/png' }), 'image');
  assert.equal(
    state.getPreviewKind({ extension: 'png', content_type: 'application/octet-stream' }),
    'image'
  );
  assert.equal(
    state.getPreviewKind({ extension: 'pdf', content_type: 'application/pdf' }),
    'pdf'
  );
  stop();
});
