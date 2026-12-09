import { getAuthSession, subscribeAuthSession } from '@/utils/session';

export interface ReferenceCacheLoadOptions {
  force?: boolean;
  signal?: AbortSignal;
}

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const DEFAULT_TTL_MS = 30_000;

const allInvalidators = new Set<() => void>();
let sessionSubscribed = false;
let activeScope = '';

const resolveSessionScope = () => {
  const session = getAuthSession();
  return session ? `${session.tenantId}:${session.generation}` : '';
};

const ensureSessionListener = () => {
  if (sessionSubscribed || typeof subscribeAuthSession !== 'function') return;
  sessionSubscribed = true;
  subscribeAuthSession(() => {
    const nextScope = resolveSessionScope();
    if (nextScope !== activeScope) {
      activeScope = nextScope;
      for (const invalidate of allInvalidators) {
        invalidate();
      }
    }
  });
};

const createAbortError = () => {
  const error = new Error('Aborted');
  error.name = 'AbortError';
  return error;
};

const raceAbortSignal = <T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> => {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(createAbortError());
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(createAbortError());
    };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      value => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      err => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
};

/**
 * 租户级短 TTL + 在途去重缓存，适用于部门树、字典树、岗位列表、角色树等参考数据。
 * 任一写操作或登出/租户切换均立即失效，单调用方 AbortSignal 不会取消共享的在途请求。
 */
export const createReferenceCache = <T>(ttlMs = DEFAULT_TTL_MS) => {
  const entries = new Map<string, CacheEntry<T>>();
  const inFlight = new Map<string, Promise<T>>();
  let generation = 0;

  const invalidate = () => {
    generation += 1;
    entries.clear();
    inFlight.clear();
  };

  allInvalidators.add(invalidate);

  const syncScope = () => {
    ensureSessionListener();
    const nextScope = resolveSessionScope();
    if (nextScope !== activeScope) {
      activeScope = nextScope;
      for (const clear of allInvalidators) {
        clear();
      }
    }
  };

  const getOrLoad = (
    key: string,
    loader: () => Promise<T>,
    options: ReferenceCacheLoadOptions = {}
  ): Promise<T> => {
    syncScope();
    const scopeKey = `${activeScope}\0${key}`;

    if (options.signal?.aborted) {
      return Promise.reject(createAbortError());
    }

    if (!options.force) {
      const cached = entries.get(scopeKey);
      if (cached && cached.expiresAt > Date.now()) {
        return Promise.resolve(cached.value);
      }
      const existing = inFlight.get(scopeKey);
      if (existing) {
        return raceAbortSignal(existing, options.signal);
      }
    }

    const requestGen = generation;
    const requestScope = activeScope;
    const task = loader()
      .then(value => {
        if (generation === requestGen && activeScope === requestScope) {
          entries.set(scopeKey, { value, expiresAt: Date.now() + ttlMs });
        }
        return value;
      })
      .finally(() => {
        if (inFlight.get(scopeKey) === task) {
          inFlight.delete(scopeKey);
        }
      });

    inFlight.set(scopeKey, task);
    return raceAbortSignal(task, options.signal);
  };

  return {
    getOrLoad,
    invalidate,
  };
};
