import { computed, isRef, ref, shallowRef, toRaw, type Ref } from 'vue';

export interface UseFormDirtyOptions<T> {
  serialize?: (value: T) => string;
  enabled?: () => boolean;
  onReset?: (baseline: T) => void;
}

const isFormValueEqual = (a: unknown, b: unknown, visited?: WeakMap<object, WeakSet<object>>): boolean => {
  if (Object.is(a, b)) return true;
  if (a == null || b == null) return a === b;
  if (typeof a !== 'object' || typeof b !== 'object') return false;

  const objA = a as object;
  const objB = b as object;
  const tracker = visited ?? new WeakMap<object, WeakSet<object>>();
  const rawA = toRaw(objA);
  const rawB = toRaw(objB);
  let seenForA = tracker.get(rawA);
  if (seenForA?.has(rawB)) return true;
  if (!seenForA) {
    seenForA = new WeakSet<object>();
    tracker.set(rawA, seenForA);
  }
  seenForA.add(rawB);

  if (a instanceof Date || b instanceof Date) {
    if (!(a instanceof Date) || !(b instanceof Date)) return false;
    const timeA = a.getTime();
    const timeB = b.getTime();
    return Number.isNaN(timeA) ? Number.isNaN(timeB) : timeA === timeB;
  }

  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (!isFormValueEqual(a[i], b[i], tracker)) return false;
    }
    return true;
  }

  if (a instanceof Set || b instanceof Set) {
    if (!(a instanceof Set) || !(b instanceof Set) || a.size !== b.size) return false;
    const iterB = b.values();
    for (const itemA of a.values()) {
      const nextB = iterB.next();
      if (nextB.done || !isFormValueEqual(itemA, nextB.value, tracker)) return false;
    }
    return true;
  }

  if (a instanceof Map || b instanceof Map) {
    if (!(a instanceof Map) || !(b instanceof Map) || a.size !== b.size) return false;
    for (const [key, valA] of a.entries()) {
      if (!b.has(key) || !isFormValueEqual(valA, b.get(key), tracker)) return false;
    }
    return true;
  }

  // 直接读取 a 的响应式代理属性以保留 Vue 依赖追踪，不提前 toRaw。
  const keysA = Object.keys(objA);
  const keysB = Object.keys(objB);
  let activeCountB = 0;
  for (let i = 0; i < keysB.length; i += 1) {
    if ((objB as Record<string, unknown>)[keysB[i]] !== undefined) {
      activeCountB += 1;
    }
  }
  let activeCountA = 0;
  for (let i = 0; i < keysA.length; i += 1) {
    const key = keysA[i];
    const valA = (objA as Record<string, unknown>)[key];
    if (valA === undefined) continue;
    activeCountA += 1;
    const valB = (objB as Record<string, unknown>)[key];
    if (!isFormValueEqual(valA, valB, tracker)) return false;
  }
  return activeCountA === activeCountB;
};

const clonePlain = <T>(value: T): T => {
  const raw = toRaw(value);
  if (raw === null || raw === undefined || typeof raw !== 'object') return raw;
  if (raw instanceof Date) return new Date(raw.getTime()) as T;
  if (Array.isArray(raw)) return raw.map(item => clonePlain(item)) as T;
  if (raw instanceof Set) return new Set([...raw].map(item => clonePlain(item))) as T;
  if (raw instanceof Map) {
    return new Map([...raw.entries()].map(([k, v]) => [k, clonePlain(v)])) as T;
  }
  const cloned: Record<string, unknown> = {};
  for (const [key, entryValue] of Object.entries(raw as object)) {
    cloned[key] = clonePlain(entryValue);
  }
  return cloned as T;
};

/** 基于基准快照追踪表单脏状态，提供 markClean 与 reset 能力。 */
export const useFormDirty = <T>(
  source: Ref<T> | (() => T),
  options: UseFormDirtyOptions<T> = {}
) => {
  const customSerialize = options.serialize;
  const readSource = () => (typeof source === 'function' ? source() : source.value);

  const baselineValue = shallowRef(clonePlain(readSource())) as Ref<T>;
  const baselineSnapshot = ref(customSerialize ? customSerialize(baselineValue.value) : '');

  const dirty = computed(() => {
    if (options.enabled && !options.enabled()) return false;
    if (customSerialize) {
      return customSerialize(readSource()) !== baselineSnapshot.value;
    }
    return !isFormValueEqual(readSource(), baselineValue.value);
  });

  const markClean = (nextBaseline?: T) => {
    const target = nextBaseline !== undefined ? nextBaseline : readSource();
    baselineValue.value = clonePlain(target);
    if (customSerialize) {
      baselineSnapshot.value = customSerialize(baselineValue.value);
    }
  };

  const reset = (nextValue?: T) => {
    if (nextValue !== undefined) {
      const cloned = clonePlain(nextValue);
      if (isRef(source)) source.value = cloned;
      else options.onReset?.(cloned);
      markClean(cloned);
      return;
    }

    const restored = clonePlain(baselineValue.value);
    if (isRef(source)) source.value = restored;
    else options.onReset?.(restored);
    if (customSerialize) {
      baselineSnapshot.value = customSerialize(restored);
    }
  };

  return {
    dirty,
    markClean,
    reset,
  };
};
