// 隔离网络与 DOM，验证 notice-viewer.vue 纯文本直出、私有媒体预签名门控、防竞态切换与失败不泄漏未签名链接。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';
import ts from 'typescript';
import * as vue from 'vue';
import { parse } from '@vue/compiler-sfc';

const flush = () => new Promise(resolve => setImmediate(resolve));

class StubMediaElement {
  constructor(tag, attrsText) {
    this.tag = tag;
    this.attrs = new Map();
    const attrRegex = /([a-zA-Z0-9_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    for (let m = attrRegex.exec(attrsText); m; m = attrRegex.exec(attrsText)) {
      this.attrs.set(m[1].toLowerCase(), m[2] ?? m[3] ?? '');
    }
  }

  getAttribute(name) {
    return this.attrs.has(name.toLowerCase()) ? this.attrs.get(name.toLowerCase()) : null;
  }

  setAttribute(name, value) {
    this.attrs.set(name.toLowerCase(), String(value));
  }

  removeAttribute(name) {
    this.attrs.delete(name.toLowerCase());
  }

  toHtml() {
    const serialized = [...this.attrs.entries()]
      .map(([k, v]) => ` ${k}="${v}"`)
      .join('');
    return `<${this.tag}${serialized}>`;
  }
}

class StubDOMParser {
  parseFromString(html) {
    const tokens = [];
    const nodes = [];
    const tagRegex = /<(img|video|source)\b([^>]*)>/gi;
    let lastIndex = 0;
    for (let m = tagRegex.exec(html); m; m = tagRegex.exec(html)) {
      if (m.index > lastIndex) tokens.push(html.slice(lastIndex, m.index));
      const el = new StubMediaElement(m[1].toLowerCase(), m[2]);
      nodes.push(el);
      tokens.push(el);
      lastIndex = tagRegex.lastIndex;
    }
    if (lastIndex < html.length) tokens.push(html.slice(lastIndex));

    return {
      body: {
        querySelectorAll: selector => {
          const wanted = new Set(selector.split(',').map(s => s.trim().toLowerCase()));
          return nodes.filter(node => wanted.has(node.tag));
        },
        get innerHTML() {
          return tokens
            .map(token => (typeof token === 'string' ? token : token.toHtml()))
            .join('');
        },
      },
    };
  }
}

const evaluateResourceKey = () => {
  const code = ts.transpileModule(fs.readFileSync('src/api/resource/file.ts', 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, {
    exports,
    require: name => {
      if (name === '@/axios') return { default: async () => ({ data: { data: {} } }) };
      if (name === '@/config/env') return { baseUrl: '' };
      if (name === '@/lang') return { t: k => k };
      if (name === '@/utils/download') return { downloadBlob: async () => {} };
      if (name === '@/utils/session') {
        return {
          getAuthSession: () => null,
          isSessionCurrent: () => true,
          StaleSessionError: class extends Error {},
        };
      }
      throw new Error(`Unexpected dependency ${name}`);
    },
    URL,
    window: { location: { origin: 'https://saber.example.test' } },
    Error,
    FormData: class {},
  });
  return exports.resourceKey;
};

const realResourceKey = evaluateResourceKey();

const mountNoticeViewer = (initialHtml, resolveImpl) => {
  const descriptor = parse(
    fs.readFileSync('src/views/desk/components/notice-viewer.vue', 'utf8')
  ).descriptor;
  const output = ts.transpileModule(descriptor.scriptSetup.content, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;

  const props = vue.reactive({ modelValue: initialHtml });
  const unmountCallbacks = [];
  const resolveCalls = [];

  const deps = {
    vue: {
      ...vue,
      onBeforeUnmount: cb => unmountCallbacks.push(cb),
    },
    'vue-i18n': { useI18n: () => ({ t: k => k }) },
    '@/api/resource/file': {
      resourceKey: realResourceKey,
      resolveResourceLink: async link => {
        resolveCalls.push(link);
        return resolveImpl(link);
      },
    },
    '@/utils/noticeHtml': {
      sanitizeNoticeHtml: html => String(html || ''),
    },
  };

  const scope = vue.effectScope();
  const state = scope.run(() =>
    vm.runInNewContext(
      `${output}\n({ safeViewerHtml, loadingMedia, mediaLoadFailed, showReloadMedia, refreshMedia })`,
      {
        exports: {},
        require: name => {
          assert.ok(name in deps, `Unexpected dependency ${name}`);
          return deps[name];
        },
        defineProps: () => props,
        DOMParser: StubDOMParser,
        Promise,
        Error,
        Set,
        Map,
      }
    )
  );

  return {
    props,
    state,
    resolveCalls,
    stop: () => {
      unmountCallbacks.forEach(cb => cb());
      scope.stop();
    },
  };
};

test('PERF-FE-01: 纯文本与纯公网媒体立即渲染且不触发私有签名解析', () => {
  const plain = mountNoticeViewer('<p>纯文本系统公告</p>', async () => {
    throw new Error('should not resolve');
  });
  assert.equal(plain.state.safeViewerHtml.value, '<p>纯文本系统公告</p>');
  assert.equal(plain.state.loadingMedia.value, false);
  assert.equal(plain.state.mediaLoadFailed.value, false);
  assert.equal(plain.resolveCalls.length, 0);
  plain.stop();

  const publicMedia = mountNoticeViewer(
    '<p><img src="https://cdn.example.com/banner.png" alt="banner"></p>',
    async () => {
      throw new Error('should not resolve');
    }
  );
  assert.equal(
    publicMedia.state.safeViewerHtml.value,
    '<p><img src="https://cdn.example.com/banner.png" alt="banner"></p>'
  );
  assert.equal(publicMedia.state.loadingMedia.value, false);
  assert.equal(publicMedia.resolveCalls.length, 0);
  publicMedia.stop();
});

test('PERF-FE-01: 私有媒体解析完成前 safeViewerHtml 不包含未签名 URL，解析后输出预签名 URL', async () => {
  const resolvers = new Map();
  const viewer = mountNoticeViewer(
    '<p><img src="/blade-resource/attach/content?key=img1" alt="图"><video poster="/blade-resource/attach/content?key=poster1"><source src="/blade-resource/attach/content?key=vid1" type="video/mp4"></video></p>',
    link =>
      new Promise(resolve => {
        resolvers.set(link, resolve);
      })
  );

  assert.equal(viewer.state.loadingMedia.value, true);
  assert.equal(
    viewer.state.safeViewerHtml.value.includes('/blade-resource/attach/content'),
    false,
    '解析完成前不得将未签名私有地址写入 DOM'
  );
  assert.equal(viewer.state.safeViewerHtml.value, '');
  assert.equal(viewer.resolveCalls.length, 3);

  resolvers.get('/blade-resource/attach/content?key=img1')('https://oss.example.test/signed-img1');
  resolvers.get('/blade-resource/attach/content?key=poster1')(
    'https://oss.example.test/signed-poster1'
  );
  resolvers.get('/blade-resource/attach/content?key=vid1')('https://oss.example.test/signed-vid1');
  await flush();

  assert.equal(viewer.state.loadingMedia.value, false);
  assert.equal(viewer.state.mediaLoadFailed.value, false);
  assert.equal(
    viewer.state.safeViewerHtml.value.includes('/blade-resource/attach/content'),
    false
  );
  assert.equal(
    viewer.state.safeViewerHtml.value.includes('src="https://oss.example.test/signed-img1"'),
    true
  );
  assert.equal(
    viewer.state.safeViewerHtml.value.includes('poster="https://oss.example.test/signed-poster1"'),
    true
  );
  assert.equal(
    viewer.state.safeViewerHtml.value.includes('src="https://oss.example.test/signed-vid1"'),
    true
  );
  viewer.stop();
});

test('PERF-FE-01: 快速切换公告时旧异步解析完成或失败不会覆盖新内容', async () => {
  const resolvers = new Map();
  const rejectors = new Map();
  const viewer = mountNoticeViewer(
    '<p><img src="/blade-resource/attach/content?key=slow1"></p>',
    link =>
      new Promise((resolve, reject) => {
        resolvers.set(link, resolve);
        rejectors.set(link, reject);
      })
  );

  assert.equal(viewer.state.loadingMedia.value, true);
  assert.equal(viewer.state.safeViewerHtml.value, '');

  // 快速切到第二条私有媒体公告
  viewer.props.modelValue = '<p><img src="/blade-resource/attach/content?key=fast2"></p>';
  await flush();
  resolvers.get('/blade-resource/attach/content?key=fast2')('https://oss.example.test/signed-fast2');
  await flush();

  assert.equal(viewer.state.loadingMedia.value, false);
  assert.equal(
    viewer.state.safeViewerHtml.value.includes('https://oss.example.test/signed-fast2'),
    true
  );

  // 第一条迟到失败/成功均不得污染第二条结果
  rejectors.get('/blade-resource/attach/content?key=slow1')(new Error('stale fail'));
  await flush();

  assert.equal(viewer.state.mediaLoadFailed.value, false);
  assert.equal(
    viewer.state.safeViewerHtml.value.includes('https://oss.example.test/signed-fast2'),
    true
  );

  // 再切到纯文本公告
  viewer.props.modelValue = '<p>第三条纯文本</p>';
  await flush();
  assert.equal(viewer.state.safeViewerHtml.value, '<p>第三条纯文本</p>');
  assert.equal(viewer.state.loadingMedia.value, false);
  viewer.stop();
});

test('PERF-FE-01: 私有媒体解析失败置 mediaLoadFailed 并移除未签名属性防止 401，支持点击重载恢复', async () => {
  let shouldFailBad = true;
  const viewer = mountNoticeViewer(
    '<p><img src="/blade-resource/attach/content?key=bad1" alt="bad"><img src="/blade-resource/attach/content?key=ok1" alt="ok"></p>',
    async link => {
      if (link.includes('key=bad1') && shouldFailBad) {
        throw new Error('sign error');
      }
      return `https://oss.example.test/signed-${link.split('key=')[1]}`;
    }
  );
  await flush();

  assert.equal(viewer.state.loadingMedia.value, false);
  assert.equal(viewer.state.mediaLoadFailed.value, true);
  assert.equal(viewer.state.showReloadMedia.value, true);
  assert.equal(
    viewer.state.safeViewerHtml.value.includes('/blade-resource/attach/content'),
    false,
    '失败媒体不得残留未签名 URL'
  );
  assert.equal(
    viewer.state.safeViewerHtml.value.includes('src="https://oss.example.test/signed-ok1"'),
    true
  );

  shouldFailBad = false;
  await viewer.state.refreshMedia(viewer.props.modelValue);
  assert.equal(viewer.state.mediaLoadFailed.value, false);
  assert.equal(
    viewer.state.safeViewerHtml.value.includes('src="https://oss.example.test/signed-bad1"'),
    true
  );
  viewer.stop();
});
