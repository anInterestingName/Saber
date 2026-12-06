import { computed, isRef, ref, toRaw, type Ref } from 'vue';

export interface UseFormDirtyOptions<T> {
  serialize?: (value: T) => string;
  enabled?: () => boolean;
  onReset?: (baseline: T) => void;
}

const normalizeForSerialize = (value: unknown): unknown => {
  if (value === null || value === undefined) return value;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(item => normalizeForSerialize(item));
  if (value instanceof Set) return [...value].map(item => normalizeForSerialize(item));
  if (value instanceof Map) {
    return [...value.entries()]
      .sort(([a], [b]) => String(a).localeCompare(String(b)))
      .map(([k, v]) => [k, normalizeForSerialize(v)]);
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value as object)
      .filter(([, entryValue]) => entryValue !== undefined)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, entryValue]) => [key, normalizeForSerialize(entryValue)]);
    return Object.fromEntries(entries);
  }
  return value;
};

const defaultSerialize = <T>(value: T) => JSON.stringify(normalizeForSerialize(value)) ?? '';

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
  const serialize = options.serialize ?? defaultSerialize;
  const readSource = () => (typeof source === 'function' ? source() : source.value);

  const baselineValue = ref(clonePlain(readSource())) as Ref<T>;
  const baselineSnapshot = ref(serialize(baselineValue.value));

  const dirty = computed(() => {
    if (options.enabled && !options.enabled()) return false;
    return serialize(readSource()) !== baselineSnapshot.value;
  });

  const markClean = (nextBaseline?: T) => {
    const target = nextBaseline !== undefined ? nextBaseline : readSource();
    baselineValue.value = clonePlain(target);
    baselineSnapshot.value = serialize(baselineValue.value);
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
    baselineSnapshot.value = serialize(restored);
  };

  return {
    dirty,
    markClean,
    reset,
  };
};
