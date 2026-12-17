// 隔离网络与浏览器 DOM，执行真实 src/views/resource/attach.vue 脚本验证纯 S3/MinIO 预签名直链安全预览与防竞态。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';
import ts from 'typescript';
import * as vue from 'vue';
import { parse } from '@vue/compiler-sfc';

const flush = () => new Promise(resolve => setImmediate(resolve));

const setupAttach = getPresignedImpl => {
  const source = fs.readFileSync('src/views/resource/attach.vue', 'utf8');
  const descriptor = parse(source).descriptor;
  assert.ok(!descriptor.template.content.includes('sandbox='), 'PDF iframe 不得加 sandbox');
  assert.equal(source.includes('fetchControlledFileBlob'), false, 'attach.vue 不得残留 fetchControlledFileBlob');
  assert.equal(source.includes('createObjectURL'), false, 'attach.vue 预览不得创建本地 Blob ObjectURL');

  const output = ts.transpileModule(descriptor.scriptSetup.content, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;

  const presignedCalls = [];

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
        url: 'https://oss.example.com/blade/doc.pdf?sig=dl',
        objectKey: 'doc.pdf',
        expires: 900,
        direct: true,
        storageDriver: 'minio',
      }),
      getPresignedDownload: async params => {
        presignedCalls.push(params);
        return getPresignedImpl(params);
      },
      getUploadChannel: async () => ({
        mode: 'presigned_put',
        storage_driver: 'minio',
        oss_code: 'minio-main',
        max_file_size: 100 * 1024 * 1024,
      }),
    },
    '@/utils/formatBytes': { formatBytes: v => String(v) },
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
        Error,
        Set,
        Map,
        Promise,
        setTimeout,
        clearTimeout,
      }
    )
  );
  return { state, presignedCalls, stop: () => scope.stop() };
};

test('REQ-2026-058: 合法 PDF/图片预览统一调用 inline 预签名直链，直接写入 previewUrl', async () => {
  const { state, presignedCalls, stop } = setupAttach(async params => ({
    url: `https://oss.example.com/blade/${params.attachId}.pdf?disposition=${params.disposition}`,
    objectKey: `000000/${params.attachId}.pdf`,
    expires: 900,
    direct: true,
    storageDriver: 'minio',
  }));
  state.openPreview({
    id: '1',
    name: 'doc.pdf',
    original_name: 'doc.pdf',
    extension: 'pdf',
    content_type: 'application/pdf',
  });
  await flush();
  await flush();

  assert.equal(presignedCalls.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(presignedCalls[0])), {
    attachId: '1',
    disposition: 'inline',
  });
  assert.equal(state.previewKind.value, 'pdf');
  assert.equal(state.previewFailed.value, false);
  assert.equal(state.previewLoading.value, false);
  assert.equal(state.previewUrl.value, 'https://oss.example.com/blade/1.pdf?disposition=inline');
  stop();
});

test('REQ-2026-058: 预签名接口失败或返回空 URL 时进入预览失败态且不留脏地址', async () => {
  for (const impl of [
    async () => ({ url: '', objectKey: '', expires: 0, direct: true, storageDriver: 'minio' }),
    async () => {
      throw new Error('presign error');
    },
  ]) {
    const { state, stop } = setupAttach(impl);
    state.openPreview({
      id: '2',
      name: 'doc.pdf',
      original_name: 'doc.pdf',
      extension: 'pdf',
      content_type: 'application/pdf',
    });
    await flush();
    await flush();

    assert.equal(state.previewFailed.value, true);
    assert.equal(state.previewLoading.value, false);
    assert.equal(state.previewUrl.value, '');
    stop();
  }
});

test('REQ-2026-058: 预签名加载期间关闭预览弹窗，晚到响应不倒写 previewUrl', async () => {
  let resolvePresign;
  const pending = new Promise(resolve => {
    resolvePresign = resolve;
  });
  const { state, stop } = setupAttach(() => pending);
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
  resolvePresign({
    url: 'https://oss.example.com/blade/slow.pdf?sig=late',
    objectKey: 'slow.pdf',
    expires: 900,
    direct: true,
    storageDriver: 'minio',
  });
  await flush();
  await flush();

  assert.equal(state.previewUrl.value, '');
  assert.equal(state.previewFailed.value, false);
  stop();
});

test('P0-2: 拒绝 SVG 与伪造 MIME 附件预览，合法 PNG/PDF 允许预览', () => {
  const { state, stop } = setupAttach(async () => ({
    url: 'https://oss.example.com/blade/ok.png?sig=1',
    objectKey: 'ok.png',
    expires: 900,
    direct: true,
    storageDriver: 's3',
  }));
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
