import { onBeforeUnmount, ref, watch } from 'vue';
import request from '@/axios';
import { getAuthSession } from '@/utils/session';
import { resolveSafeCoverUrl } from './selfServicePresentation';

interface CoverCacheEntry {
  objectUrl: string;
  refs: number;
}

const IDLE_CACHE_LIMIT = 64;
const ALLOWED_COVER_MIME = new Set(['image/png', 'image/jpeg', 'image/webp']);

const cacheMap = new Map<string, CoverCacheEntry>();
const inFlightMap = new Map<string, Promise<string>>();
let activeSessionKey = '';

const resolveSessionKey = () => {
  const session = getAuthSession();
  return session ? `${session.generation}:${session.tenantId}` : '';
};

const evictIdleEntries = () => {
  let idleCount = 0;
  for (const entry of cacheMap.values()) {
    if (entry.refs === 0) {
      idleCount += 1;
    }
  }
  if (idleCount <= IDLE_CACHE_LIMIT) return;
  for (const [key, entry] of cacheMap.entries()) {
    if (idleCount <= IDLE_CACHE_LIMIT) break;
    if (entry.refs === 0) {
      URL.revokeObjectURL(entry.objectUrl);
      cacheMap.delete(key);
      idleCount -= 1;
    }
  }
};

/** 清空封面 Blob 缓存并释放全部 Object URL（供会话切换或测试清理调用）。 */
export const clearCommerceCoverCache = () => {
  for (const entry of cacheMap.values()) {
    URL.revokeObjectURL(entry.objectUrl);
  }
  cacheMap.clear();
  inFlightMap.clear();
  activeSessionKey = '';
};

const syncSessionScope = () => {
  const nextKey = resolveSessionKey();
  if (nextKey !== activeSessionKey) {
    clearCommerceCoverCache();
    activeSessionKey = nextKey;
  }
};

const acquireEntry = (key: string): string => {
  const entry = cacheMap.get(key);
  if (!entry) return '';
  entry.refs += 1;
  cacheMap.delete(key);
  cacheMap.set(key, entry);
  return entry.objectUrl;
};

const releaseEntry = (key: string) => {
  const entry = cacheMap.get(key);
  if (!entry) return;
  entry.refs = Math.max(0, entry.refs - 1);
  evictIdleEntries();
};

const fetchAuthenticatedCover = (safeUrl: string, requestSession: string): Promise<string> => {
  const existing = inFlightMap.get(safeUrl);
  if (existing) return existing;

  const task = (async () => {
    try {
      const response = await request<Blob>({
        url: safeUrl,
        method: 'get',
        responseType: 'blob',
        meta: { silentError: true },
      });
      const blob = response?.data;
      if (!(blob instanceof Blob) || blob.size <= 0) {
        throw new Error('Empty cover response');
      }
      const mime = (blob.type || '').split(';')[0].trim().toLowerCase();
      if (!ALLOWED_COVER_MIME.has(mime)) {
        throw new Error('Unsupported cover mime type');
      }
      if (activeSessionKey !== requestSession) {
        throw new Error('Session changed');
      }
      const existingEntry = cacheMap.get(safeUrl);
      if (existingEntry) {
        return existingEntry.objectUrl;
      }
      const objectUrl = URL.createObjectURL(blob);
      cacheMap.set(safeUrl, { objectUrl, refs: 0 });
      evictIdleEntries();
      return objectUrl;
    } finally {
      if (inFlightMap.get(safeUrl) === task) {
        inFlightMap.delete(safeUrl);
      }
    }
  })();

  inFlightMap.set(safeUrl, task);
  return task;
};

/**
 * 解析并加载商品封面图片：
 * - 站内受保护路径（/blade-commerce/*、/blade-resource/*）通过 Axios 携带认证头拉取 Blob 并转为本地 Object URL；
 * - 外部 http(s) 地址直接透传，避免附加平台鉴权头；
 * - 同一会话内复用并发去重与引用计数 LRU 缓存，会话/租户切换时自动释放旧 Object URL。
 */
export const useCommerceCoverUrl = (source: () => string | null | undefined) => {
  const resolvedSrc = ref('');
  const failed = ref(false);
  let heldUrl = '';
  let loadSeq = 0;
  let disposed = false;

  const releaseActive = () => {
    if (heldUrl) {
      releaseEntry(heldUrl);
      heldUrl = '';
    }
  };

  watch(
    source,
    async raw => {
      syncSessionScope();
      const seq = ++loadSeq;
      const safeUrl = resolveSafeCoverUrl(raw);
      if (!safeUrl) {
        releaseActive();
        resolvedSrc.value = '';
        failed.value = false;
        return;
      }
      if (safeUrl.startsWith('http://') || safeUrl.startsWith('https://')) {
        releaseActive();
        resolvedSrc.value = safeUrl;
        failed.value = false;
        return;
      }

      if (heldUrl === safeUrl && cacheMap.has(safeUrl) && resolvedSrc.value) {
        failed.value = false;
        return;
      }

      const cached = acquireEntry(safeUrl);
      if (cached) {
        releaseActive();
        heldUrl = safeUrl;
        resolvedSrc.value = cached;
        failed.value = false;
        return;
      }

      releaseActive();
      resolvedSrc.value = '';
      failed.value = false;
      const requestSession = activeSessionKey;

      try {
        await fetchAuthenticatedCover(safeUrl, requestSession);
        if (disposed || seq !== loadSeq || activeSessionKey !== requestSession) {
          return;
        }
        const objectUrl = acquireEntry(safeUrl);
        if (!objectUrl) {
          failed.value = true;
          return;
        }
        heldUrl = safeUrl;
        resolvedSrc.value = objectUrl;
        failed.value = false;
      } catch {
        if (!disposed && seq === loadSeq) {
          resolvedSrc.value = '';
          failed.value = true;
        }
      }
    },
    { immediate: true }
  );

  onBeforeUnmount(() => {
    disposed = true;
    loadSeq += 1;
    releaseActive();
  });

  return { resolvedSrc, failed };
};
