// 附件与预签名文件管理及基础增删改查（REQ-2026-057 / REQ-2026-058）前端自动化单测：
// 覆盖 S3/MinIO 单轨原生 XHR 直传（含 Abort 清理、禁止头过滤、silentError 透传）、
// 纯预签名直链下载（triggerBrowserDownload + 会话代际校验，无 fetchControlledFileBlob）、
// 附件 CRUD API（无 base_dir）、48501-48510 错误映射与资源管理页/子组件规范防回流。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { compileScript, parse } from '@vue/compiler-sfc';
import ts from 'typescript';
import * as vue from 'vue';

const flush = async () => {
  for (let i = 0; i < 6; i += 1) {
    await new Promise(resolve => setImmediate(resolve));
  }
};

const read = file => fs.readFileSync(file, 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));

const evaluateTs = (file, modules = {}, globals = {}) => {
  const code = ts.transpileModule(read(file), {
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
      if (Object.hasOwn(modules, name)) return modules[name];
      throw new Error(`Unexpected dependency ${name} in ${file}`);
    },
    URL,
    URLSearchParams,
    AbortController,
    DOMException,
    FormData:
      globals.FormData ||
      class MockFormData {
        constructor() {
          this.fields = [];
        }
        append(k, v) {
          this.fields.push([k, v]);
        }
      },
    Blob,
    Map,
    Set,
    Promise,
    Date,
    Math,
    JSON,
    Object,
    Array,
    Number,
    String,
    Boolean,
    RegExp,
    Error,
    setTimeout,
    clearTimeout,
    ...globals,
  });
  return mod.exports;
};

class MockStaleSessionError extends Error {
  constructor() {
    super('stale session');
    this.name = 'StaleSessionError';
  }
}

const createFileModuleHarness = (options = {}) => {
  const axiosCalls = [];
  const xhrInstances = [];
  const anchors = [];

  class MockXMLHttpRequest {
    constructor() {
      this.method = '';
      this.url = '';
      this.async = true;
      this.withCredentials = true;
      this.headers = {};
      this.status = 200;
      this.upload = { onprogress: null };
      this.onload = null;
      this.onerror = null;
      this.onabort = null;
      this.aborted = false;
      this.sentBody = null;
      xhrInstances.push(this);
    }
    open(method, url, asyncFlag = true) {
      this.method = method;
      this.url = url;
      this.async = asyncFlag;
    }
    setRequestHeader(name, value) {
      this.headers[name] = value;
    }
    abort() {
      this.aborted = true;
      this.onabort?.();
    }
    send(body) {
      this.sentBody = body;
      if (options.onXhrSend) {
        options.onXhrSend(this, body);
        return;
      }
      this.upload.onprogress?.({ lengthComputable: true, loaded: body.size / 2, total: body.size });
      this.status = 200;
      this.onload?.();
    }
  }

  const mockSession = {
    current: options.session ?? { generation: 'gen-1', tenantId: '000000' },
  };

  const mockDocument = {
    body: {
      appendChild: node => anchors.push(node),
    },
    createElement: tag => {
      assert.equal(tag, 'a');
      return {
        tag,
        href: '',
        rel: '',
        download: '',
        style: {},
        clicked: false,
        removed: false,
        click() {
          this.clicked = true;
        },
        remove() {
          this.removed = true;
        },
      };
    },
  };

  const fileMod = evaluateTs(
    'src/api/resource/file.ts',
    {
      '@/axios': {
        __esModule: true,
        default: async cfg => {
          axiosCalls.push(cfg);
          return options.axiosHandler(cfg);
        },
      },
      '@/config/env': { baseUrl: options.baseUrl ?? '' },
      '@/lang': { t: key => key },
      '@/utils/session': {
        getAuthSession: () => mockSession.current,
        isSessionCurrent: gen => mockSession.current?.generation === gen,
        StaleSessionError: MockStaleSessionError,
      },
    },
    {
      XMLHttpRequest: MockXMLHttpRequest,
      document: mockDocument,
      window: { location: { origin: 'https://app.example.com' } },
    }
  );

  return { fileMod, axiosCalls, xhrInstances, anchors, mockSession };
};

test('uploadFile presigned_put 使用原生 XHR 直传，跳过禁止头且不带平台认证头', async () => {
  const stages = [];
  const percents = [];
  const { fileMod, axiosCalls, xhrInstances } = createFileModuleHarness({
    axiosHandler: async cfg => {
      if (cfg.url === '/blade-resource/oss/endpoint/direct-upload/init') {
        assert.equal(cfg.data.original_filename, 'archive.zip');
        assert.equal(cfg.data.size, 4096);
        assert.equal(cfg.data.remark, 'release package');
        return {
          data: {
            data: {
              mode: 'presigned_put',
              upload_id: '9001',
              object_key: '000000/20261210/archive.zip',
              upload_url: 'https://minio.public.example.com/blade/000000/20261210/archive.zip?X-Amz-Signature=abc',
              method: 'PUT',
              required_headers: {
                'content-length': '4096',
                Host: 'minio.public.example.com',
                'Content-Type': 'application/zip',
                'x-amz-meta-source': 'saber',
                'Sec-Fetch-Site': 'cross-site',
                'Proxy-Authorization': 'Basic should-be-stripped',
              },
              expires: 900,
              max_file_size: 104857600,
            },
          },
        };
      }
      if (cfg.url === '/blade-resource/oss/endpoint/direct-upload/complete') {
        assert.deepEqual(plain(cfg.data), { upload_id: '9001' });
        return {
          data: {
            data: {
              id: '555001',
              name: '000000/20261210/archive.zip',
              original_name: 'archive.zip',
              attach_size: 4096,
              content_type: 'application/zip',
              domain: 'https://minio.public.example.com',
            },
          },
        };
      }
      if (cfg.url === '/blade-resource/oss/endpoint/presigned-url') {
        return {
          data: {
            data: {
              url: 'https://minio.public.example.com/blade/000000/20261210/archive.zip?sig=get',
              object_key: '000000/20261210/archive.zip',
              expires: 900,
              direct: true,
              storage_driver: 'minio',
            },
          },
        };
      }
      throw new Error(`Unexpected axios call: ${cfg.url}`);
    },
  });

  const fakeFile = { name: 'archive.zip', size: 4096, type: 'application/zip' };
  const result = await fileMod.uploadFile(fakeFile, {
    remark: 'release package',
    onStageChange: s => stages.push(s),
    onProgress: p => percents.push(p),
  });

  assert.deepEqual(stages, ['init', 'uploading', 'completing']);
  assert.deepEqual(percents, [50, 100]);
  assert.equal(xhrInstances.length, 1);

  const xhr = xhrInstances[0];
  assert.equal(xhr.method, 'PUT');
  assert.equal(xhr.withCredentials, false);
  assert.equal(
    xhr.url,
    'https://minio.public.example.com/blade/000000/20261210/archive.zip?X-Amz-Signature=abc'
  );
  // 禁止注入平台认证头、语言头以及浏览器禁止头 content-length / host / sec-*
  assert.equal(xhr.headers['Blade-Auth'], undefined);
  assert.equal(xhr.headers['Blade-Tenant-Id'], undefined);
  assert.equal(xhr.headers['Accept-Language'], undefined);
  assert.equal(xhr.headers['content-length'], undefined);
  assert.equal(xhr.headers.Host, undefined);
  assert.equal(xhr.headers['Sec-Fetch-Site'], undefined);
  assert.equal(xhr.headers['Proxy-Authorization'], undefined);
  // 仅透传允许的安全签名头
  assert.equal(xhr.headers['Content-Type'], 'application/zip');
  assert.equal(xhr.headers['x-amz-meta-source'], 'saber');

  // 绝不经 Axios 发送 PUT 到 upload_url
  assert.equal(
    axiosCalls.some(c => String(c.url).includes('minio.public.example.com')),
    false
  );
  assert.deepEqual(
    axiosCalls.map(c => c.url),
    [
      '/blade-resource/oss/endpoint/direct-upload/init',
      '/blade-resource/oss/endpoint/direct-upload/complete',
      '/blade-resource/oss/endpoint/presigned-url',
    ]
  );

  assert.equal(result.attachId, '555001');
  assert.equal(result.name, '000000/20261210/archive.zip');
  assert.equal(result.originalName, 'archive.zip');
  assert.equal(result.link, '/blade-resource/attach/content?key=000000%2F20261210%2Farchive.zip');
  assert.equal(
    result.previewLink,
    'https://minio.public.example.com/blade/000000/20261210/archive.zip?sig=get'
  );
});

test('uploadFile 取消 AbortSignal 时中止 XHR 并调用 abortDirectUpload 清理会话', async () => {
  const controller = new AbortController();
  const axiosUrls = [];

  const { fileMod } = createFileModuleHarness({
    onXhrSend: () => {
      controller.abort();
    },
    axiosHandler: async cfg => {
      axiosUrls.push(cfg.url);
      if (cfg.url === '/blade-resource/oss/endpoint/direct-upload/init') {
        return {
          data: {
            data: {
              mode: 'presigned_put',
              upload_id: '9002',
              upload_url: 'https://s3.example.com/bucket/key',
              method: 'PUT',
            },
          },
        };
      }
      if (cfg.url === '/blade-resource/oss/endpoint/direct-upload/abort') {
        assert.deepEqual(plain(cfg.data), { upload_id: '9002' });
        assert.equal(cfg.meta?.silentError, true);
        return { data: { data: { success: true } } };
      }
      throw new Error(`Unexpected call after abort: ${cfg.url}`);
    },
  });

  await assert.rejects(
    () =>
      fileMod.uploadFile(
        { name: 'big.bin', size: 1024, type: 'application/octet-stream' },
        { signal: controller.signal }
      ),
    err => err && err.name === 'AbortError'
  );

  assert.deepEqual(axiosUrls, [
    '/blade-resource/oss/endpoint/direct-upload/init',
    '/blade-resource/oss/endpoint/direct-upload/abort',
  ]);
});

test('REQ-2026-058: uploadFile 拒绝非 presigned_put 模式，并向 init/complete/resolveResourceLink 透传 silentError', async () => {
  const rejectedHarness = createFileModuleHarness({
    axiosHandler: async cfg => {
      if (cfg.url === '/blade-resource/oss/endpoint/direct-upload/init') {
        return { data: { data: { mode: 'proxy' } } };
      }
      throw new Error(`Must not fallback to proxy endpoint: ${cfg.url}`);
    },
  });
  assert.equal('fetchControlledFileBlob' in rejectedHarness.fileMod, false);
  await assert.rejects(
    () =>
      rejectedHarness.fileMod.uploadFile(
        { name: 'avatar.png', size: 1024, type: 'image/png' },
        { silentError: true }
      ),
    err => err && err.message === 'errors.api.resourceUrlMissing'
  );
  assert.equal(rejectedHarness.axiosCalls.length, 1);
  assert.equal(rejectedHarness.axiosCalls[0].meta?.silentError, true);

  const silentHarness = createFileModuleHarness({
    axiosHandler: async cfg => {
      if (cfg.url === '/blade-resource/oss/endpoint/direct-upload/init') {
        return {
          data: {
            data: {
              mode: 'presigned_put',
              upload_id: '9009',
              upload_url: 'https://oss.example.com/blade/avatar.png?sig=put',
              method: 'PUT',
            },
          },
        };
      }
      if (cfg.url === '/blade-resource/oss/endpoint/direct-upload/complete') {
        return {
          data: {
            data: {
              id: '555009',
              name: '000000/20261211/avatar.png',
              original_name: 'avatar.png',
              attach_size: 1024,
            },
          },
        };
      }
      if (cfg.url === '/blade-resource/oss/endpoint/presigned-url') {
        return {
          data: {
            data: {
              url: 'https://oss.example.com/blade/000000/20261211/avatar.png?sig=get',
              object_key: '000000/20261211/avatar.png',
              expires: 900,
              direct: true,
              storage_driver: 'minio',
            },
          },
        };
      }
      throw new Error(`Unexpected call: ${cfg.url}`);
    },
  });

  const uploaded = await silentHarness.fileMod.uploadFile(
    { name: 'avatar.png', size: 1024, type: 'image/png' },
    { silentError: true }
  );
  assert.equal(uploaded.attachId, '555009');
  assert.equal(
    uploaded.previewLink,
    'https://oss.example.com/blade/000000/20261211/avatar.png?sig=get'
  );
  assert.deepEqual(
    silentHarness.axiosCalls.map(c => ({ url: c.url, silent: c.meta?.silentError })),
    [
      { url: '/blade-resource/oss/endpoint/direct-upload/init', silent: true },
      { url: '/blade-resource/oss/endpoint/direct-upload/complete', silent: true },
      { url: '/blade-resource/oss/endpoint/presigned-url', silent: true },
    ]
  );

  const resolved = await silentHarness.fileMod.resolveResourceLink(
    '/blade-resource/attach/content?key=000000%2F20261211%2Favatar.png',
    { disposition: 'inline', expires: 300, silentError: true }
  );
  assert.equal(resolved, 'https://oss.example.com/blade/000000/20261211/avatar.png?sig=get');
  assert.equal(silentHarness.axiosCalls.at(-1).meta?.silentError, true);
  assert.equal(silentHarness.axiosCalls.at(-1).params.disposition, 'inline');
  assert.equal(silentHarness.axiosCalls.at(-1).params.expires, 300);
});

test('REQ-2026-058: downloadPresignedFile 纯走浏览器原生下载并校验会话代际', async () => {
  const s3Harness = createFileModuleHarness({
    axiosHandler: async cfg => {
      assert.equal(cfg.url, '/blade-resource/oss/endpoint/presigned-url');
      assert.equal(cfg.params.attach_id, '7001');
      assert.equal(cfg.params.disposition, 'attachment');
      assert.equal(cfg.meta?.silentError, true);
      return {
        data: {
          data: {
            url: 'https://cdn.example.com/bucket/report.pdf?response-content-disposition=attachment',
            object_key: '000000/report.pdf',
            expires: 900,
            direct: true,
            storage_driver: 's3',
          },
        },
      };
    },
  });

  const s3Result = await s3Harness.fileMod.downloadPresignedFile(
    { attachId: '7001', disposition: 'attachment' },
    'report.pdf',
    { silentError: true }
  );
  assert.equal(s3Result.direct, true);
  assert.equal(s3Result.storageDriver, 's3');
  assert.equal(s3Harness.axiosCalls.length, 1);
  assert.equal(s3Harness.anchors.length, 1);
  assert.equal(s3Harness.anchors[0].rel, 'noopener noreferrer');
  assert.equal(s3Harness.anchors[0].download, 'report.pdf');
  assert.equal(s3Harness.anchors[0].clicked, true);
  assert.equal(s3Harness.anchors[0].removed, true);

  // 会话代际切换必须阻断触发浏览器下载
  const staleHarness = createFileModuleHarness({
    axiosHandler: async cfg => {
      if (cfg.url === '/blade-resource/oss/endpoint/presigned-url') {
        staleHarness.mockSession.current = { generation: 'gen-2', tenantId: '000000' };
        return {
          data: {
            data: {
              url: 'https://cdn.example.com/bucket/doc.pdf?sig=stale',
              direct: true,
              storage_driver: 'minio',
            },
          },
        };
      }
      throw new Error('Unexpected request');
    },
  });
  await assert.rejects(
    () => staleHarness.fileMod.downloadPresignedFile({ attachId: '7003' }, 'doc.pdf'),
    err => err && err.name === 'StaleSessionError'
  );
  assert.equal(staleHarness.anchors.length, 0);
});

test('management.ts 支持多维筛选参数、详情/编辑/启停与 OSS 新字段提交', async () => {
  const requests = [];
  const mgmt = evaluateTs('src/api/resource/management.ts', {
    '@/axios': {
      __esModule: true,
      default: async cfg => {
        requests.push(cfg);
        return { data: { data: {} } };
      },
    },
  });

  const controller = new AbortController();
  await mgmt.getAttachList(
    2,
    20,
    { original_name: 'contract', status: 1, storage_state: 'config' },
    controller.signal
  );
  assert.deepEqual(plain(requests.at(-1).params), {
    current: 2,
    size: 20,
    original_name: 'contract',
    status: 1,
    storage_state: 'config',
  });
  assert.equal(requests.at(-1).signal, controller.signal);

  await mgmt.getAttachDetail('123456', { silentError: true });
  assert.equal(requests.at(-1).url, '/blade-resource/attach/detail');
  assert.deepEqual(plain(requests.at(-1).params), { id: '123456' });
  assert.equal(requests.at(-1).meta?.silentError, true);

  await mgmt.updateAttach({ id: '123456', original_name: 'new-name.pdf', remark: 'note' });
  assert.equal(requests.at(-1).url, '/blade-resource/attach/update');
  assert.deepEqual(plain(requests.at(-1).data), {
    id: '123456',
    original_name: 'new-name.pdf',
    remark: 'note',
  });

  await mgmt.updateAttachStatus('123456', 2);
  assert.equal(requests.at(-1).url, '/blade-resource/attach/status');
  assert.deepEqual(plain(requests.at(-1).data), { id: '123456', status: 2 });

  await mgmt.saveOss({
    category: 'minio',
    oss_code: 'minio-prod',
    endpoint: 'http://10.0.0.10:9000',
    public_endpoint: 'https://oss.example.com',
    use_path_style: 1,
    max_file_size: 104857600,
    access_key: 'ak',
    secret_key: 'sk',
    bucket_name: 'blade',
    region: 'us-east-1',
    remark: 'prod',
  });
  assert.equal(requests.at(-1).url, '/blade-resource/oss/submit');
  assert.equal(requests.at(-1).data.public_endpoint, 'https://oss.example.com');
  assert.equal(requests.at(-1).data.use_path_style, 1);
  assert.equal(requests.at(-1).data.max_file_size, 104857600);
  assert.equal(Object.hasOwn(requests.at(-1).data, 'base_dir'), false);

  await mgmt.getAttachSummary({ silentError: true });
  assert.equal(requests.at(-1).url, '/blade-resource/attach/summary');
  assert.equal(requests.at(-1).meta?.silentError, true);
});

test('P1-6 & P1-4 & P2-1: resolvePreview=false 跳过预签名解析，resolveResourceLink 异常降级，getUploadChannel/getAttachSummary 正确解析字符串计数', async () => {
  const skippedHarness = createFileModuleHarness({
    axiosHandler: async cfg => {
      if (cfg.url === '/blade-resource/oss/endpoint/direct-upload/init') {
        return {
          data: {
            data: {
              mode: 'presigned_put',
              upload_id: '9010',
              upload_url: 'https://oss.example.com/blade/000000/20261210/note.txt?sig=put',
              method: 'PUT',
              max_file_size: 104857600,
            },
          },
        };
      }
      if (cfg.url === '/blade-resource/oss/endpoint/direct-upload/complete') {
        return {
          data: {
            data: {
              id: '555010',
              name: '000000/20261210/note.txt',
              original_name: 'note.txt',
              attach_size: 512,
            },
          },
        };
      }
      if (cfg.url === '/blade-resource/oss/endpoint/upload-channel') {
        return {
          data: {
            data: {
              mode: 'presigned_put',
              storage_driver: 'minio',
              oss_code: 'minio-main',
              max_file_size: '104857600',
            },
          },
        };
      }
      throw new Error(`Unexpected axios call: ${cfg.url}`);
    },
  });

  const noPreview = await skippedHarness.fileMod.uploadFile(
    { name: 'note.txt', size: 512, type: 'text/plain' },
    { resolvePreview: false }
  );
  assert.equal(noPreview.previewLink, '');
  assert.equal(
    skippedHarness.axiosCalls.some(c => c.url === '/blade-resource/oss/endpoint/presigned-url'),
    false
  );

  const channel = await skippedHarness.fileMod.getUploadChannel({ silentError: true });
  assert.deepEqual(plain(channel), {
    mode: 'presigned_put',
    storage_driver: 'minio',
    oss_code: 'minio-main',
    max_file_size: 104857600,
  });

  // resolvePreview 默认 true 且解析失败时降级返回空 previewLink，不误判上传失败
  const degradeHarness = createFileModuleHarness({
    axiosHandler: async cfg => {
      if (cfg.url === '/blade-resource/oss/endpoint/direct-upload/init') {
        return {
          data: {
            data: {
              mode: 'presigned_put',
              upload_id: '9011',
              upload_url: 'https://oss.example.com/blade/000000/20261210/photo.png?sig=put',
              method: 'PUT',
            },
          },
        };
      }
      if (cfg.url === '/blade-resource/oss/endpoint/direct-upload/complete') {
        return {
          data: {
            data: {
              id: '555011',
              name: '000000/20261210/photo.png',
              original_name: 'photo.png',
              attach_size: 1024,
            },
          },
        };
      }
      if (cfg.url === '/blade-resource/oss/endpoint/presigned-url') {
        throw new Error('temporary presign failure');
      }
      throw new Error(`Unexpected axios call: ${cfg.url}`);
    },
  });

  const degraded = await degradeHarness.fileMod.uploadFile({
    name: 'photo.png',
    size: 1024,
    type: 'image/png',
  });
  assert.equal(degraded.attachId, '555011');
  assert.equal(degraded.previewLink, '');

  const mgmt = evaluateTs('src/api/resource/management.ts', {
    '@/axios': {
      __esModule: true,
      default: async () => ({
        data: { data: { all: '12', enabled: '10', disabled: '1', unbound: '1' } },
      }),
    },
  });
  const summaryRes = await mgmt.getAttachSummary({ silentError: true });
  assert.deepEqual(plain(summaryRes.data.data), { all: 12, enabled: 10, disabled: 1, unbound: 1 });
});

const mountSfcScript = (file, extraModules = {}, propsObj = {}, globals = {}) => {
  const source = read(file);
  const { descriptor } = parse(source, { filename: file });
  const { content } = compileScript(descriptor, { id: file });
  const js = ts.transpileModule(content, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
    },
    fileName: file,
  }).outputText;

  const mounted = [];
  const unmounted = [];
  const emitted = [];
  const modules = {
    vue: {
      ...vue,
      onMounted: fn => mounted.push(fn),
      onBeforeUnmount: fn => unmounted.push(fn),
    },
    'vue-i18n': { useI18n: () => ({ t: key => key }) },
    '@element-plus/icons-vue': new Proxy({}, { get: (_, prop) => ({ name: String(prop) }) }),
    ...extraModules,
  };

  const mod = { exports: {} };
  vm.runInNewContext(js, {
    exports: mod.exports,
    module: mod,
    require: name => {
      if (Object.hasOwn(modules, name)) return modules[name];
      throw new Error(`Unexpected dependency ${name} in ${file}`);
    },
    URL,
    URLSearchParams,
    AbortController,
    Set,
    Map,
    Promise,
    Error,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Math,
    JSON,
    RegExp,
    Date,
    setTimeout,
    clearTimeout,
    ...globals,
  });

  const component = mod.exports.default;
  const props = vue.reactive(propsObj);
  const scope = vue.effectScope();
  const setupState = scope.run(() =>
    component.setup(props, {
      expose: () => {},
      emit: (event, ...args) => emitted.push([event, args]),
    })
  );
  return { setupState, props, emitted, mounted, unmounted, stop: () => scope.stop() };
};

test('P1-3 组件交互: attach-share-link-dialog 签发直链复制完整 URL 并纯走原生下载', async () => {
  const copied = [];
  const downloaded = [];
  const { setupState, mounted, stop } = mountSfcScript(
    'src/views/resource/components/attach-share-link-dialog.vue',
    {
      dayjs: () => ({ format: () => '2026-12-10 23:00:00' }),
      '@/components/app-dialog/main.vue': { default: {} },
      '@/components/detail-section/main.vue': { default: {} },
      '@/components/field-value/main.vue': { default: {} },
      '@/components/inline-hint/main.vue': { default: {} },
      '@/components/status-tag/main.vue': { default: {} },
      '@/api/resource/file': {
        getPresignedDownload: async () => ({
          url: 'https://oss.example.com/blade/000000/demo.pdf?X-Amz-Signature=sig',
          objectKey: '000000/demo.pdf',
          expires: 900,
          direct: true,
          storageDriver: 'minio',
        }),
        triggerBrowserDownload: (url, name) => downloaded.push({ url, name }),
      },
      '@/utils/clipboard': {
        copyWithToast: async val => {
          copied.push(val);
          return true;
        },
      },
    },
    {
      modelValue: true,
      attach: { id: '101', original_name: 'demo.pdf', extension: 'pdf' },
    },
    {
      window: { location: { origin: 'https://admin.example.com' } },
    }
  );
  for (const fn of mounted) fn();
  await flush();

  assert.equal(
    setupState.shareableUrl.value,
    'https://oss.example.com/blade/000000/demo.pdf?X-Amz-Signature=sig'
  );
  assert.equal(setupState.channelLabel.value, 'resource.attach.shareChannelDirect');
  await setupState.handleCopy();
  assert.deepEqual(copied, ['https://oss.example.com/blade/000000/demo.pdf?X-Amz-Signature=sig']);
  setupState.handleTestDownload();
  assert.deepEqual(downloaded, [
    { url: 'https://oss.example.com/blade/000000/demo.pdf?X-Amz-Signature=sig', name: 'demo.pdf' },
  ]);
  stop();
});

test('P1-6 & P2-3 组件交互: attach-upload-dialog 合并刷新、resolvePreview=false、busy 互斥锁与 abortAllActive 跳过 completing', async () => {
  const uploadCalls = [];
  let deferredStage = null;
  let deferredResolve = null;

  const { setupState, emitted, stop } = mountSfcScript(
    'src/views/resource/components/attach-upload-dialog.vue',
    {
      axios: { default: { isCancel: () => false } },
      '@/components/app-dialog/main.vue': { default: {} },
      '@/components/inline-hint/main.vue': { default: {} },
      '@/components/status-tag/main.vue': { default: {} },
      '@/utils/feedback': { showSuccessMessage() {} },
      '@/utils/formatBytes': { formatBytes: v => `${v}B` },
      '@/api/resource/file': {
        uploadFile: async (file, opts) => {
          uploadCalls.push({ name: file.name, resolvePreview: opts.resolvePreview });
          if (file.name === 'slow.pdf') {
            opts.onStageChange?.('completing');
            return await new Promise(resolve => {
              deferredStage = opts;
              deferredResolve = () =>
                resolve({
                  link: '/blade-resource/attach/content?key=slow',
                  previewLink: '',
                  name: 'slow',
                  originalName: 'slow.pdf',
                });
            });
          }
          return {
            link: `/blade-resource/attach/content?key=${file.name}`,
            previewLink: '',
            name: file.name,
            originalName: file.name,
          };
        },
      },
    },
    {
      modelValue: true,
      channel: {
        mode: 'presigned_put',
        storage_driver: 'minio',
        oss_code: 'minio-prod',
        max_file_size: 104857600,
      },
    }
  );

  assert.equal(setupState.hasChannel.value, true);
  assert.equal(setupState.effectiveMaxBytes.value, 104857600);

  setupState.handleFileSelect({ uid: 1, raw: { name: 'a.png', size: 100 } });
  setupState.handleFileSelect({ uid: 2, raw: { name: 'b.png', size: 200 } });
  await setupState.startBatchUpload();

  assert.equal(uploadCalls.length, 2);
  assert.deepEqual(
    uploadCalls.map(c => c.resolvePreview),
    [false, false]
  );
  // 批量上传 2 个文件仅 emit 一次 uploaded
  const uploadedEvents = emitted.filter(([name]) => name === 'uploaded');
  assert.equal(uploadedEvents.length, 1);

  // 测试 completing 阶段 abortAllActive 跳过 abort，且 retryItem 受 busy 互斥锁保护
  setupState.queue.value = [
    {
      uid: '3',
      file: { name: 'slow.pdf', size: 300 },
      name: 'slow.pdf',
      size: 300,
      state: 'queued',
      percent: 0,
      errorMessage: '',
      controller: null,
    },
    {
      uid: '4',
      file: { name: 'failed.png', size: 400 },
      name: 'failed.png',
      size: 400,
      state: 'failed',
      percent: 0,
      errorMessage: 'err',
      controller: null,
    },
  ];
  const batchPromise = setupState.startBatchUpload();
  await flush();
  assert.equal(setupState.queue.value[0].state, 'completing');
  assert.equal(setupState.busy.value, true);

  // busy 期间尝试 retryItem 必须被阻止
  await setupState.retryItem(setupState.queue.value[1]);
  assert.equal(uploadCalls.length, 3);

  // abortAllActive 不得中止处于 completing 状态的请求
  setupState.abortAllActive();
  assert.equal(deferredStage.signal.aborted, false);

  deferredResolve();
  await batchPromise;

  // 批量结束后可单独重试失败项并 emit uploaded
  await setupState.retryItem(setupState.queue.value[1]);
  assert.equal(uploadCalls.length, 4);
  assert.equal(emitted.filter(([name]) => name === 'uploaded').length, 3);
  stop();
});

test('P1-5 & P2-3 组件交互: attach-edit-dialog 拒绝修改扩展名、前导点、控制/保留字符与校验备注超长词条', async () => {
  const { setupState, stop } = mountSfcScript(
    'src/views/resource/components/attach-edit-dialog.vue',
    {
      '@/components/copy-chip/main.vue': { default: {} },
      '@/components/form-dialog/main.vue': { default: {} },
      '@/components/inline-hint/main.vue': { default: {} },
      '@/composables/useFormDirty': {
        useFormDirty: () => ({ dirty: vue.ref(false), markClean() {}, reset() {} }),
      },
      '@/api/resource/management': { updateAttach: async () => ({ data: { data: {} } }) },
      '@/utils/feedback': { showSuccessMessage() {} },
    },
    {
      modelValue: true,
      attach: { id: '201', name: 'obj/report.pdf', original_name: 'report.pdf', extension: 'pdf' },
    }
  );

  const runValidator = val =>
    new Promise(resolve => {
      setupState.validateFileName({}, val, err => resolve(err ? err.message : null));
    });

  assert.equal(await runValidator('.hidden.pdf'), 'resource.attach.editFileNameInvalid');
  assert.equal(await runValidator('bad:name.pdf'), 'resource.attach.editFileNameInvalid');
  assert.equal(await runValidator('bad\u0007name.pdf'), 'resource.attach.editFileNameInvalid');
  assert.equal(await runValidator('noext'), 'resource.attach.editFileNameExtRequired');
  assert.equal(await runValidator('noext.'), 'resource.attach.editFileNameExtRequired');
  assert.equal(await runValidator('report.exe'), 'resource.attach.editFileNameExtImmutable');
  assert.equal(await runValidator('Report-2026.PDF'), null);
  assert.equal(setupState.rules.value.remark[0].message, 'resource.attach.editRemarkTooLong');
  stop();
});

test('P1-4 & P2-1 组件交互: attach.vue 无 oss:list 权限零请求 oss/list，调用 getUploadChannel 与单次 getAttachSummary', async () => {
  const descriptor = parse(read('src/views/resource/attach.vue')).descriptor;
  const output = ts.transpileModule(descriptor.scriptSetup.content, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;

  const mounted = [];
  let ossListCalls = 0;
  let attachListCalls = 0;
  let summaryCalls = 0;
  let channelCalls = 0;
  let shouldFailChannel = false;

  const imports = {
    vue: {
      ...vue,
      onMounted: fn => mounted.push(fn),
      onBeforeUnmount() {},
    },
    'vue-i18n': { useI18n: () => ({ t: key => key }) },
    'vue-router': { useRouter: () => ({ push: async () => {} }) },
    '@element-plus/icons-vue': new Proxy({}, { get: (_, prop) => ({ name: String(prop) }) }),
    'element-plus': {},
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
    '@/composables/useFormDirty': {
      useFormDirty: () => ({ dirty: vue.ref(false), markClean() {} }),
    },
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
      useRemoteOptions: loader => {
        const options = vue.ref([]);
        return {
          options,
          loading: vue.ref(false),
          failed: vue.ref(false),
          load: async () => {
            options.value = await loader();
          },
        };
      },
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
      useCrudPermission: resource =>
        resource === 'oss'
          ? { list: vue.ref(false), add: vue.ref(false), edit: vue.ref(false), delete: vue.ref(false) }
          : { list: vue.ref(true), add: vue.ref(true), edit: vue.ref(true), delete: vue.ref(true) },
    },
    '@/api/resource/management': {
      getAttachList: async () => {
        attachListCalls += 1;
        return { data: { data: { records: [], total: 0 } } };
      },
      getAttachSummary: async cfg => {
        summaryCalls += 1;
        assert.equal(cfg?.silentError, true);
        return { data: { data: { all: 8, enabled: 6, disabled: 1, unbound: 1 } } };
      },
      getOssList: async () => {
        ossListCalls += 1;
        return { data: { data: { records: [] } } };
      },
      removeAttaches: async () => ({ data: { data: {} } }),
      bindAttachmentStorage: async () => ({}),
      updateAttachStatus: async () => ({ data: { data: {} } }),
    },
    '@/api/resource/file': {
      downloadPresignedFile: async () => ({}),
      getPresignedDownload: async () => ({}),
      getUploadChannel: async cfg => {
        channelCalls += 1;
        assert.equal(cfg?.silentError, true);
        if (shouldFailChannel) throw new Error('network error');
        return {
          mode: 'presigned_put',
          storage_driver: 's3',
          oss_code: 's3-main',
          max_file_size: 104857600,
        };
      },
    },
    '@/utils/formatBytes': { formatBytes: v => `${v}B` },
  };

  const scope = vue.effectScope();
  const state = scope.run(() =>
    vm.runInNewContext(
      `${output}\n({ uploadChannel, summaryCounts, channelBadgeLabel, channelLimitText, openBinding, refreshAll })`,
      {
        exports: {},
        require: name => imports[name],
        Set,
        Promise,
        Number,
        String,
        Boolean,
        Error,
      }
    )
  );
  for (const fn of mounted) fn();
  await flush();

  assert.equal(ossListCalls, 0, '无 oss:list 权限不得请求 oss/list');
  assert.equal(attachListCalls, 0, 'summary 不得再触发 4 次 getAttachList');
  assert.equal(summaryCalls, 1);
  assert.equal(channelCalls, 1);
  assert.deepEqual(plain(state.summaryCounts.value), { all: 8, enabled: 6, disabled: 1, unbound: 1 });
  assert.equal(state.uploadChannel.value.mode, 'presigned_put');
  assert.equal(state.channelBadgeLabel.value, 'resource.attach.channelDirectBadge');

  state.openBinding({ id: '1', original_name: 'a.pdf' });
  await flush();
  assert.equal(ossListCalls, 0);

  // 通道查询失败时显示中性未确认态，不误报 20 MB 代理
  shouldFailChannel = true;
  await state.refreshAll();
  assert.equal(state.uploadChannel.value, null);
  assert.equal(state.channelBadgeLabel.value, 'resource.attach.channelUnknownBadge');
  assert.equal(state.channelLimitText.value, 'resource.attach.channelUnknownLimit');
  scope.stop();
});

test('资源页面与 4 个子组件遵守 Saber 规范（零禁令组件/硬编码色值/any）与 48501-48510 错误码完备', () => {
  const uiFiles = [
    'src/views/resource/attach.vue',
    'src/views/resource/oss.vue',
    'src/views/resource/components/attach-upload-dialog.vue',
    'src/views/resource/components/attach-detail-drawer.vue',
    'src/views/resource/components/attach-edit-dialog.vue',
    'src/views/resource/components/attach-share-link-dialog.vue',
  ];

  for (const file of uiFiles) {
    const content = read(file);
    const { descriptor, errors } = parse(content, { filename: file });
    assert.equal(errors.length, 0, `${file} SFC parse failed`);
    const compiled = compileScript(descriptor, { id: file });
    assert.ok(compiled.content.length > 0);

    // 禁用原语与危险封装
    assert.equal(/<el-dialog\b/i.test(content), false, `${file} must not use <el-dialog>`);
    assert.equal(/<el-drawer\b/i.test(content), false, `${file} must not use <el-drawer>`);
    assert.equal(
      /<el-descriptions\b/i.test(content),
      false,
      `${file} must not use <el-descriptions>`
    );
    assert.equal(
      /<el-pagination\b/i.test(content),
      false,
      `${file} must not use <el-pagination>`
    );
    assert.equal(/<el-alert\b/i.test(content), false, `${file} must not use <el-alert>`);
    assert.equal(
      /\bElMessageBox\.confirm\b/.test(content),
      false,
      `${file} must not call ElMessageBox.confirm`
    );
    assert.equal(
      /\bwindow\.prompt\b/.test(content),
      false,
      `${file} must not call window.prompt`
    );
    assert.equal(
      /:\s*any\b|\bas\s+any\b|<any>|Record<string,\s*unknown>/.test(content),
      false,
      `${file} must not use any or Record<string, unknown>`
    );

    const styleContent = descriptor.styles.map(s => s.content).join('\n');
    assert.equal(
      /#[0-9a-fA-F]{3,8}\b|\brgba?\(/.test(styleContent),
      false,
      `${file} style must not hardcode colors`
    );
  }

  // 验证 oss.vue 备注 maxlength="255" 对齐表结构，且彻底清理 local/memory/base_dir
  const ossSrc = read('src/views/resource/oss.vue');
  assert.match(ossSrc, /maxlength="255"/);
  assert.match(ossSrc, /resource\.oss\.remarkTooLong/);
  assert.equal(/\bbase_dir\b/.test(ossSrc), false, 'oss.vue 不得残留 base_dir');
  assert.equal(/'local'|'memory'/.test(ossSrc), false, 'oss.vue 不得残留 local/memory 驱动');

  // 验证 attach.vue、file.ts 与 management.ts 彻底移除 proxy/fetchControlledFileBlob/base_dir
  const attachSrc = read('src/views/resource/attach.vue');
  assert.ok(attachSrc.includes('layout="workspace"'));
  assert.ok(attachSrc.includes('<status-tabs'));
  assert.ok(attachSrc.includes('<metric-strip'));
  assert.ok(attachSrc.includes('variant="category"'));
  assert.ok(attachSrc.includes('downloadPresignedFile'));
  assert.ok(attachSrc.includes("tone: 'neutral'"));
  assert.ok(attachSrc.includes('highlight: true'));
  assert.equal(attachSrc.includes('fetchControlledFileBlob'), false);
  assert.equal(attachSrc.includes('channelProxy'), false);

  const fileSrc = read('src/api/resource/file.ts');
  assert.equal(fileSrc.includes('fetchControlledFileBlob'), false);
  assert.equal(fileSrc.includes('DEFAULT_PROXY_MAX_SIZE'), false);
  assert.equal(fileSrc.includes('proxy_url'), false);
  assert.equal(fileSrc.includes("lower.startsWith('proxy-')"), true, '必须保留 HTTP 禁止头 proxy-* 校验');

  const mgmtSrc = read('src/api/resource/management.ts');
  assert.equal(/\bbase_dir\b/.test(mgmtSrc), false);
  assert.match(mgmtSrc, /export type OssDriver = 's3' \| 'minio'/);

  // 验证双语 errors.ts 48501-48510 错误映射
  const zhErrors = evaluateTs('src/lang/locales/zh-cn/errors.ts').default.errors;
  const enErrors = evaluateTs('src/lang/locales/en/errors.ts').default.errors;
  for (let code = 48501; code <= 48510; code += 1) {
    const key = String(code);
    assert.equal(typeof zhErrors[key], 'string', `Missing zh-cn error ${key}`);
    assert.ok(zhErrors[key].trim().length > 0, `Empty zh-cn error ${key}`);
    assert.equal(typeof enErrors[key], 'string', `Missing en error ${key}`);
    assert.ok(enErrors[key].trim().length > 0, `Empty en error ${key}`);
  }
});
