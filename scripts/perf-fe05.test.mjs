import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';
import ts from 'typescript';
import * as vue from 'vue';
import { parse } from '@vue/compiler-sfc';

const evaluateTs = (filePath, mocks = {}, globals = {}) => {
  const source = fs.readFileSync(filePath, 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
    },
  });
  const mod = { exports: {} };
  vm.runInNewContext(outputText, {
    module: mod,
    exports: mod.exports,
    AbortController,
    AbortSignal,
    Error,
    Promise,
    Set,
    Map,
    Date,
    Math,
    Number,
    String,
    Array,
    Object,
    URL,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    ...globals,
    require: name => {
      if (name in mocks) return mocks[name];
      throw new Error(`Unexpected require in ${filePath}: ${name}`);
    },
  });
  return mod.exports;
};

test('PERF-FE-05: referenceCache 支持在途去重、强刷、单方取消隔离与租户切换失效', async () => {
  let currentSession = { tenantId: '000000', generation: 1 };
  const listeners = new Set();
  const { createReferenceCache } = evaluateTs('src/utils/referenceCache.ts', {
    '@/utils/session': {
      getAuthSession: () => currentSession,
      subscribeAuthSession: fn => {
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
    },
  });

  const cache = createReferenceCache(30_000);
  let loadCount = 0;
  let resolveFirst;
  const loader = () => {
    loadCount += 1;
    if (loadCount === 1) {
      return new Promise(resolve => {
        resolveFirst = resolve;
      });
    }
    return Promise.resolve(`v${loadCount}`);
  };

  // 并发在途去重 + 单个调用方 abort 不中断共享请求
  const ac = new AbortController();
  const p1 = cache.getOrLoad('tree', loader, { signal: ac.signal });
  const p2 = cache.getOrLoad('tree', loader);
  assert.equal(loadCount, 1);
  ac.abort();
  await assert.rejects(p1, { name: 'AbortError' });
  resolveFirst('v1');
  assert.equal(await p2, 'v1');

  // 热命中直接复用，不增加请求
  assert.equal(await cache.getOrLoad('tree', loader), 'v1');
  assert.equal(loadCount, 1);

  // force: true 强刷并更新缓存
  assert.equal(await cache.getOrLoad('tree', loader, { force: true }), 'v2');
  assert.equal(loadCount, 2);
  assert.equal(await cache.getOrLoad('tree', loader), 'v2');
  assert.equal(loadCount, 2);

  // 租户切换广播触发自动失效
  currentSession = { tenantId: '100001', generation: 2 };
  listeners.forEach(fn => fn(currentSession));
  assert.equal(await cache.getOrLoad('tree', loader), 'v3');
  assert.equal(loadCount, 3);

  // invalidate() 主动清缓存
  cache.invalidate();
  assert.equal(await cache.getOrLoad('tree', loader), 'v4');
  assert.equal(loadCount, 4);
});

test('PERF-FE-05: 部门/岗位/角色参考 API 在未过滤时复用缓存且写后即失效', async () => {
  const sessionMock = {
    getAuthSession: () => ({ tenantId: '000000', generation: 1 }),
    subscribeAuthSession: () => () => {},
  };
  const { createReferenceCache } = evaluateTs('src/utils/referenceCache.ts', {
    '@/utils/session': sessionMock,
  });

  let deptRequests = 0;
  const deptMod = evaluateTs('src/api/system/dept.ts', {
    '@/lang': { t: key => key },
    '@/utils/referenceCache': { createReferenceCache },
    '@/axios': {
      default: async req => {
        deptRequests += 1;
        if (req.url === '/blade-system/dept/tree') {
          return {
            data: {
              code: 200,
              data: [{ id: '1', tenant_id: '000000', parent_id: '0', dept_name: '总部', full_name: '总部', sort: 1 }],
              msg: '',
            },
          };
        }
        return { data: { code: 200, data: { id: '1' }, msg: '' } };
      },
      __esModule: true,
    },
  });

  await Promise.all([deptMod.getDeptTree(), deptMod.getDeptTree()]);
  assert.equal(deptRequests, 1);
  await deptMod.getFreshDept('1');
  assert.equal(deptRequests, 2);
  // getFreshDept 已刷新缓存，紧接着 getDeptTree() 零请求命中
  await deptMod.getDeptTree();
  assert.equal(deptRequests, 2);
  await deptMod.add({ deptName: '新增', fullName: '新增部门' });
  await deptMod.getDeptTree();
  assert.equal(deptRequests, 4);

  let postRequests = 0;
  const postMod = evaluateTs('src/api/system/post.ts', {
    '@/lang': { t: key => key },
    '@/utils/referenceCache': { createReferenceCache },
    '@/axios': {
      default: async req => {
        postRequests += 1;
        if (req.url === '/blade-system/post/list') {
          return {
            data: {
              data: {
                records: [{ id: '10', tenant_id: '000000', category: 1, post_code: 'CEO', post_name: 'CEO', sort: 1 }],
                total: 1,
                size: 200,
              },
            },
          };
        }
        return { data: { code: 200, data: {}, msg: '' } };
      },
      __esModule: true,
    },
  });
  await Promise.all([postMod.getPostList(), postMod.getPostList()]);
  assert.equal(postRequests, 1);
  await postMod.remove('10');
  await postMod.getPostList();
  assert.equal(postRequests, 3);
});

test('PERF-FE-05: CountdownText 支持单次触发 expired 与 deactivated 清理定时器', () => {
  const source = fs.readFileSync('src/components/countdown-text/main.vue', 'utf8');
  const { descriptor } = parse(source);
  assert.ok(descriptor.scriptSetup, 'CountdownText 必须使用 script setup');
  const scriptContent = descriptor.scriptSetup.content;
  assert.match(scriptContent, /onActivated/);
  assert.match(scriptContent, /onDeactivated/);
  assert.match(scriptContent, /onScopeDispose/);
  assert.match(scriptContent, /clearInterval/);
  assert.match(scriptContent, /emittedExpired/);
});

test('PERF-FE-05: useCommerceCoverUrl 纯预签名直链模式限制并发上限为 6 且登出立即清空缓存', async () => {
  let currentSession = { tenantId: '000000', generation: 1 };
  const listeners = new Set();
  let inFlight = 0;
  let peakInFlight = 0;
  let callCount = 0;
  const resolvers = [];

  const { useCommerceCoverUrl } = evaluateTs('src/views/commerce/useCommerceCoverUrl.ts', {
    vue,
    '@/api/resource/file': {
      getPresignedDownload: (params, config) => {
        assert.equal(params.disposition, 'inline');
        assert.equal(config?.silentError, true);
        callCount += 1;
        inFlight += 1;
        peakInFlight = Math.max(peakInFlight, inFlight);
        return new Promise(resolve => {
          resolvers.push(() => {
            inFlight -= 1;
            resolve({
              url: `https://oss.example.com/blade/cover-${params.attachId}?sig=${callCount}`,
              objectKey: `000000/cover-${params.attachId}.png`,
              expires: 900,
              direct: true,
              storageDriver: 'minio',
            });
          });
        });
      },
    },
    '@/utils/session': {
      getAuthSession: () => currentSession,
      subscribeAuthSession: fn => {
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
    },
    './selfServicePresentation': {
      resolveSafeCoverUrl: raw => raw,
    },
  });

  const scope = vue.effectScope();
  const handles = [];
  scope.run(() => {
    for (let i = 1; i <= 10; i += 1) {
      handles.push(useCommerceCoverUrl(vue.ref(`/blade-commerce/shop/cover?id=${i}`)));
    }
  });
  await Promise.resolve();
  assert.equal(peakInFlight, 6, '在途封面预签名并发上限必须为 6');
  while (resolvers.length > 0) {
    const batch = resolvers.splice(0, resolvers.length);
    batch.forEach(fn => fn());
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  assert.equal(
    handles.filter(h => h.resolvedSrc.value.startsWith('https://oss.example.com/blade/cover-')).length,
    10
  );

  // 登出广播必须立刻清空直链缓存并重置活动实例 src
  currentSession = null;
  listeners.forEach(fn => fn(null));
  assert.equal(handles.every(h => h.resolvedSrc.value === ''), true);

  // 登出后再次登录访问同封面必须重新签发，证明缓存已彻底清空
  currentSession = { tenantId: '000000', generation: 2 };
  const afterRelogin = scope.run(() =>
    useCommerceCoverUrl(vue.ref('/blade-commerce/shop/cover?id=1'))
  );
  await Promise.resolve();
  while (resolvers.length > 0) {
    const batch = resolvers.splice(0, resolvers.length);
    batch.forEach(fn => fn());
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  assert.equal(callCount, 11);
  assert.match(afterRelogin.resolvedSrc.value, /^https:\/\/oss\.example\.com\/blade\/cover-1\?sig=/);
  scope.stop();
});
