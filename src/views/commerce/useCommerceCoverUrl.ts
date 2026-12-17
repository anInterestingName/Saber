import { onBeforeUnmount, ref, watch, type Ref } from 'vue';
import { getPresignedDownload } from '@/api/resource/file';
import { getAuthSession, subscribeAuthSession } from '@/utils/session';
import { resolveSafeCoverUrl } from './selfServicePresentation';

interface CoverCacheEntry {
  url: string;
  expiresAt: number;
  refs: number;
}

const IDLE_CACHE_LIMIT = 64;
const MAX_CONCURRENT_COVER_FETCHES = 6;
const COMMERCE_COVER_PATH = '/blade-commerce/shop/cover';
const RESOURCE_CONTENT_PATH = '/blade-resource/attach/content';
const LOCAL_PARSE_ORIGIN = 'http://saber.local';

const cacheMap = new Map<string, CoverCacheEntry>();
const inFlightMap = new Map<string, Promise<string>>();
const activeInstances = new Set<() => void>();
const fetchQueue: Array<() => void> = [];
let activeFetchCount = 0;
let activeSessionKey = '';
let sessionSubscribed = false;

const resolveSessionKey = () => {
  const session = getAuthSession();
  return session ? `${session.generation}:${session.tenantId}` : '';
};

const computeSafeExpiresAt = (expiresSeconds: number, now = Date.now()): number => {
  const expires = Number.isFinite(expiresSeconds) && expiresSeconds > 0 ? expiresSeconds : 0;
  return expires > 60 ? now + (expires - 60) * 1000 : now + Math.max(0, expires - 5) * 1000;
};

const isEntryFresh = (
  entry: CoverCacheEntry | undefined,
  now = Date.now()
): entry is CoverCacheEntry => Boolean(entry && entry.url && now < entry.expiresAt);

/** 从站内商品封面逻辑路径解析 attachId（/blade-commerce/shop/cover?id=<attachId>）。 */
export const parseCommerceCoverAttachId = (safeUrl?: string | null): string => {
  const trimmed = (safeUrl ?? '').trim();
  if (!trimmed.startsWith('/')) return '';
  try {
    const parsed = new URL(trimmed, LOCAL_PARSE_ORIGIN);
    if (parsed.origin !== LOCAL_PARSE_ORIGIN || parsed.pathname !== COMMERCE_COVER_PATH) {
      return '';
    }
    return (parsed.searchParams.get('id') || '').trim();
  } catch {
    return '';
  }
};

const parseResourceObjectKey = (safeUrl?: string | null): string => {
  const trimmed = (safeUrl ?? '').trim();
  if (!trimmed.startsWith('/')) return '';
  try {
    const parsed = new URL(trimmed, LOCAL_PARSE_ORIGIN);
    if (parsed.origin !== LOCAL_PARSE_ORIGIN || parsed.pathname !== RESOURCE_CONTENT_PATH) {
      return '';
    }
    return (parsed.searchParams.get('key') || '').trim();
  } catch {
    return '';
  }
};

const resolvePresignedCoverParams = (safeUrl: string) => {
  const attachId = parseCommerceCoverAttachId(safeUrl);
  if (attachId) {
    return { attachId, disposition: 'inline' as const };
  }
  const objectKey = parseResourceObjectKey(safeUrl);
  if (objectKey) {
    return { objectKey, disposition: 'inline' as const };
  }
  return null;
};

const enqueueCoverFetch = <T>(runner: () => Promise<T>): Promise<T> => {
  if (activeFetchCount < MAX_CONCURRENT_COVER_FETCHES) {
    activeFetchCount += 1;
    return runner().finally(() => {
      activeFetchCount -= 1;
      const next = fetchQueue.shift();
      if (next) next();
    });
  }
  return new Promise<T>((resolve, reject) => {
    fetchQueue.push(() => {
      activeFetchCount += 1;
      runner()
        .then(resolve, reject)
        .finally(() => {
          activeFetchCount -= 1;
          const next = fetchQueue.shift();
          if (next) next();
        });
    });
  });
};

const evictIdleEntries = () => {
  const now = Date.now();
  let idleCount = 0;
  for (const [key, entry] of cacheMap.entries()) {
    if (!isEntryFresh(entry, now)) {
      cacheMap.delete(key);
      continue;
    }
    if (entry.refs === 0) {
      idleCount += 1;
    }
  }
  if (idleCount <= IDLE_CACHE_LIMIT) return;
  for (const [key, entry] of cacheMap.entries()) {
    if (idleCount <= IDLE_CACHE_LIMIT) break;
    if (entry.refs === 0) {
      cacheMap.delete(key);
      idleCount -= 1;
    }
  }
};

/** 清空封面预签名直链缓存并重置活动实例（供会话切换、登出或测试清理调用）。 */
export const clearCommerceCoverCache = () => {
  cacheMap.clear();
  inFlightMap.clear();
  activeSessionKey = '';
  for (const resetInstance of activeInstances) {
    resetInstance();
  }
};

const ensureSessionSubscription = () => {
  if (sessionSubscribed || typeof subscribeAuthSession !== 'function') return;
  sessionSubscribed = true;
  subscribeAuthSession(() => {
    const nextKey = resolveSessionKey();
    if (nextKey !== activeSessionKey) {
      clearCommerceCoverCache();
      activeSessionKey = nextKey;
    }
  });
};

const syncSessionScope = () => {
  ensureSessionSubscription();
  const nextKey = resolveSessionKey();
  if (nextKey !== activeSessionKey) {
    clearCommerceCoverCache();
    activeSessionKey = nextKey;
  }
};

const acquireEntry = (key: string): CoverCacheEntry | null => {
  const entry = cacheMap.get(key);
  if (!entry) return null;
  if (!isEntryFresh(entry)) {
    cacheMap.delete(key);
    return null;
  }
  entry.refs += 1;
  cacheMap.delete(key);
  cacheMap.set(key, entry);
  return entry;
};

const releaseEntry = (key: string, expectedEntry: CoverCacheEntry | null) => {
  const entry = cacheMap.get(key);
  if (!entry || (expectedEntry && entry !== expectedEntry)) return;
  entry.refs = Math.max(0, entry.refs - 1);
  evictIdleEntries();
};

const fetchPresignedCover = (safeUrl: string, requestSession: string): Promise<string> => {
  const existing = inFlightMap.get(safeUrl);
  if (existing) return existing;

  const params = resolvePresignedCoverParams(safeUrl);
  if (!params) {
    return Promise.reject(new Error('Unsupported commerce cover url'));
  }

  const task = enqueueCoverFetch(async () => {
    if (activeSessionKey !== requestSession) {
      throw new Error('Session changed');
    }
    const result = await getPresignedDownload(params, { silentError: true });
    const url = (result?.url || '').trim();
    if (!url) {
      throw new Error('Empty presigned cover url');
    }
    if (activeSessionKey !== requestSession) {
      throw new Error('Session changed');
    }
    const now = Date.now();
    const expiresAt = computeSafeExpiresAt(result.expires, now);
    if (expiresAt > now) {
      const existingEntry = cacheMap.get(safeUrl);
      cacheMap.set(safeUrl, {
        url,
        expiresAt,
        refs: existingEntry ? existingEntry.refs : 0,
      });
      evictIdleEntries();
    } else {
      cacheMap.delete(safeUrl);
    }
    return url;
  }).finally(() => {
    if (inFlightMap.get(safeUrl) === task) {
      inFlightMap.delete(safeUrl);
    }
  });

  inFlightMap.set(safeUrl, task);
  return task;
};

/**
 * 解析并加载商品封面图片：
 * - 站内逻辑路径（/blade-commerce/shop/cover?id=<attachId> 等）通过 GetPresignedURL(inline) 换取对象存储预签名直链；
 * - 外部 http(s) 地址直接透传，不发起平台预签名请求；
 * - 同一会话内复用并发去重（上限 6 并发）与带安全缓冲 TTL 的引用计数 LRU 缓存，登出或租户切换时立即清空全部缓存；
 * - 导出 invalidateAndRetry() 支持图片加载失败时强制淘汰缓存并重签一次。
 */
export const useCommerceCoverUrl = (
  source: (() => string | null | undefined) | Ref<string | null | undefined>
) => {
  const resolvedSrc = ref('');
  const failed = ref(false);
  let heldUrl = '';
  let heldEntry: CoverCacheEntry | null = null;
  let loadSeq = 0;
  let disposed = false;

  const readSource = (): string | null | undefined =>
    typeof source === 'function' ? source() : source.value;

  const releaseActive = () => {
    if (heldUrl) {
      releaseEntry(heldUrl, heldEntry);
      heldUrl = '';
      heldEntry = null;
    }
  };

  const resetOnCacheClear = () => {
    loadSeq += 1;
    heldUrl = '';
    heldEntry = null;
    resolvedSrc.value = '';
    failed.value = false;
  };
  activeInstances.add(resetOnCacheClear);

  const loadCover = async (
    raw: string | null | undefined,
    options?: { forceRefresh?: boolean }
  ): Promise<boolean> => {
    if (disposed) return false;
    syncSessionScope();
    const seq = ++loadSeq;
    const safeUrl = resolveSafeCoverUrl(raw);
    if (!safeUrl) {
      releaseActive();
      resolvedSrc.value = '';
      failed.value = false;
      return false;
    }
    if (safeUrl.startsWith('http://') || safeUrl.startsWith('https://')) {
      releaseActive();
      resolvedSrc.value = safeUrl;
      failed.value = false;
      return false;
    }

    if (options?.forceRefresh) {
      if (heldUrl === safeUrl) {
        heldUrl = '';
        heldEntry = null;
      } else {
        releaseActive();
      }
      cacheMap.delete(safeUrl);
    } else {
      if (
        heldUrl === safeUrl &&
        heldEntry &&
        cacheMap.get(safeUrl) === heldEntry &&
        isEntryFresh(heldEntry) &&
        resolvedSrc.value
      ) {
        failed.value = false;
        return true;
      }

      const cached = acquireEntry(safeUrl);
      if (cached) {
        releaseActive();
        heldUrl = safeUrl;
        heldEntry = cached;
        resolvedSrc.value = cached.url;
        failed.value = false;
        return true;
      }

      releaseActive();
    }

    resolvedSrc.value = '';
    failed.value = false;
    const requestSession = activeSessionKey;

    try {
      const fetchedUrl = await fetchPresignedCover(safeUrl, requestSession);
      if (disposed || seq !== loadSeq || activeSessionKey !== requestSession) {
        return false;
      }
      const cached = acquireEntry(safeUrl);
      if (cached) {
        heldUrl = safeUrl;
        heldEntry = cached;
        resolvedSrc.value = cached.url;
        failed.value = false;
        return true;
      }
      heldUrl = '';
      heldEntry = null;
      resolvedSrc.value = fetchedUrl;
      failed.value = false;
      return true;
    } catch {
      if (!disposed && seq === loadSeq) {
        resolvedSrc.value = '';
        failed.value = true;
      }
      return false;
    }
  };

  const invalidateAndRetry = () => loadCover(readSource(), { forceRefresh: true });

  watch(
    source,
    raw => {
      void loadCover(raw);
    },
    { immediate: true }
  );

  onBeforeUnmount(() => {
    disposed = true;
    loadSeq += 1;
    activeInstances.delete(resetOnCacheClear);
    releaseActive();
  });

  return { resolvedSrc, failed, invalidateAndRetry };
};
