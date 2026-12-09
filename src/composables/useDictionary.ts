import {
  computed,
  getCurrentScope,
  onScopeDispose,
  ref,
  shallowRef,
  toValue,
  watch,
  type MaybeRefOrGetter,
} from 'vue';
import { getDictionary, registerDictionaryCacheInvalidator } from '@/api/system/dict';
import { useCommonStore } from '@/store/common';
import { getAuthSession, subscribeAuthSession } from '@/utils/session';
import type { DictionaryItem, DictionaryValue } from '@/types/option';

export type DictionaryValueType = 'original' | 'string' | 'number';

export const normalizeDictionaryValue = (
  value: DictionaryValue,
  type: DictionaryValueType
): DictionaryValue => {
  if (type === 'string') return String(value);
  if (type === 'number' && value !== '') {
    const numeric = Number(value);
    if (!Number.isNaN(numeric)) return numeric;
  }
  return value;
};

const projectGroup = (items: DictionaryItem[], english: boolean, type: DictionaryValueType) => {
  const index = new Map<string, string>();
  const options = items.map(item => {
    const dictKey = normalizeDictionaryValue(item.dictKey, type);
    const label = english ? item.dictValueEn || item.dictValue : item.dictValue;
    if (!index.has(String(dictKey))) index.set(String(dictKey), label);
    return { ...item, dictKey, label };
  });
  return { index, options };
};

type DisplayGroup = ReturnType<typeof projectGroup>;
type DictionaryGroup = {
  display: (english: boolean, type: DictionaryValueType) => DisplayGroup;
};
type CacheEntry = { promise: Promise<DictionaryGroup>; group?: DictionaryGroup; expiresAt: number };

const ttl = 5 * 60_000;
const maxGroups = 64;
const cache = new Map<string, CacheEntry>();
const pending = new Map<string, CacheEntry>();
const emptyGroup = projectGroup([], false, 'original');
const sessionScope = (session: ReturnType<typeof getAuthSession>) =>
  session ? `${session.tenantId}\0${session.generation}` : '';
const scope = shallowRef(sessionScope(getAuthSession()));
const invalidated = shallowRef<{ codes?: readonly string[] }>();
const cacheKey = (scopeValue: string, code: string) => `${scopeValue}\0${code}`;

const getCachedDictionary = (code: string, currentScope: string): DictionaryGroup | undefined => {
  const key = cacheKey(currentScope, code);
  const cached = cache.get(key);
  if (cached && cached.group && Date.now() < cached.expiresAt) {
    cache.delete(key);
    cache.set(key, cached);
    return cached.group;
  }
  return undefined;
};

registerDictionaryCacheInvalidator(codes => {
  if (codes) {
    for (const code of codes) {
      const key = cacheKey(scope.value, code.trim());
      cache.delete(key);
      pending.delete(key);
    }
  } else {
    cache.clear();
    pending.clear();
  }
  invalidated.value = { codes };
});

subscribeAuthSession(session => {
  const next = sessionScope(session);
  if (next !== scope.value) {
    cache.clear();
    pending.clear();
    scope.value = next;
  }
});

const requestDictionary = (code: string, currentScope: string) => {
  const key = cacheKey(currentScope, code);
  const cached = cache.get(key);
  if (cached && Date.now() < cached.expiresAt) {
    cache.delete(key);
    cache.set(key, cached);
    return cached.promise;
  }
  cache.delete(key);
  const current = pending.get(key);
  if (current) return current.promise;

  const entry: CacheEntry = {
    expiresAt: 0,
    promise: getDictionary(code)
      .then(response => {
        const items = response.data.data;
        const projections = new Map<string, DisplayGroup>();
        const group: DictionaryGroup = {
          display(english, type) {
            const projectionKey = `${english}:${type}`;
            const stored = projections.get(projectionKey);
            if (stored) return stored;
            const next = projectGroup(items, english, type);
            projections.set(projectionKey, next);
            return next;
          },
        };
        if (pending.get(key) === entry) {
          entry.group = group;
          entry.expiresAt = Date.now() + ttl;
          if (cache.size >= maxGroups) {
            const oldest = cache.keys().next();
            if (!oldest.done) cache.delete(oldest.value);
          }
          cache.set(key, entry);
        }
        return group;
      })
      .finally(() => {
        if (pending.get(key) === entry) pending.delete(key);
      }),
  };
  pending.set(key, entry);
  return entry.promise;
};

export const useDictionary = (
  code: MaybeRefOrGetter<string>,
  valueType: MaybeRefOrGetter<DictionaryValueType> = 'original'
) => {
  const commonStore = useCommonStore();
  const result = shallowRef<DictionaryGroup>();
  const display = computed(
    () => result.value?.display(commonStore.language === 'en', toValue(valueType)) ?? emptyGroup
  );
  const loading = ref(false);
  const failed = ref(false);
  const loaded = computed(() => result.value !== undefined);
  let latestRequest = 0;
  const groupCode = computed(() => toValue(code)?.trim() ?? '');

  const load = async () => {
    const currentCode = groupCode.value;
    const currentScope = scope.value;
    const request = ++latestRequest;
    failed.value = false;
    if (!currentCode || !currentScope) {
      result.value = undefined;
      loading.value = false;
      return;
    }

    // 热命中直接同步回填 result 并保持 loading=false，避免表格 <dict-tag> 闪挂载 spinner。
    const cachedGroup = getCachedDictionary(currentCode, currentScope);
    if (cachedGroup) {
      result.value = cachedGroup;
      loading.value = false;
      return;
    }

    result.value = undefined;
    loading.value = true;

    const isCurrent = () =>
      request === latestRequest && scope.value === currentScope && groupCode.value === currentCode;
    try {
      const group = await requestDictionary(currentCode, currentScope);
      if (isCurrent()) result.value = group;
    } catch {
      if (isCurrent()) failed.value = true;
    } finally {
      if (isCurrent()) loading.value = false;
    }
  };

  watch([groupCode, scope], load, { immediate: true, flush: 'sync' });
  watch(invalidated, change => {
    if (!change?.codes || change.codes.includes(groupCode.value)) void load();
  }, { flush: 'sync' });
  if (getCurrentScope()) {
    onScopeDispose(() => {
      latestRequest += 1;
    });
  }

  return { display, loading, failed, loaded, load };
};
