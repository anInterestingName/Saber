import { computed, getCurrentScope, onScopeDispose, ref, shallowRef, type Ref, type ShallowRef } from 'vue';
import type { TreeKey, TreeListOptions, TreeNode } from '@/types/tree';

const isAbortError = (error: unknown, signal?: AbortSignal): boolean => {
  if (signal?.aborted) return true;
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { name?: string; code?: string };
  return (
    candidate.name === 'AbortError' ||
    candidate.name === 'CanceledError' ||
    candidate.code === 'ERR_CANCELED'
  );
};

const collectTreeKeys = <T extends TreeNode>(
  rows: T[],
  getRowKey: (row: T) => TreeKey,
  keys = new Set<TreeKey>()
) => {
  rows.forEach(row => {
    keys.add(getRowKey(row));
    if (row.children?.length) collectTreeKeys(row.children as T[], getRowKey, keys);
  });
  return keys;
};

const collectExpandableKeys = <T extends TreeNode>(
  rows: T[],
  getRowKey: (row: T) => TreeKey,
  keys = new Set<TreeKey>()
) => {
  rows.forEach(row => {
    if (row.children?.length) {
      keys.add(getRowKey(row));
      collectExpandableKeys(row.children as T[], getRowKey, keys);
    }
  });
  return keys;
};

export const useTreeList = <T extends TreeNode, Q extends object, R>(
  options: TreeListOptions<T, Q, R>
) => {
  const data = shallowRef([]) as ShallowRef<T[]>;
  const query = ref(options.createInitialQuery()) as Ref<Q>;
  const loading = ref(false);
  const failed = ref(false);
  const expandedRowKeys = ref<TreeKey[]>([]);
  const getRowKey = options.getRowKey ?? ((row: T) => row.id);
  let latestRequest = 0;
  let activeController: AbortController | undefined;

  const abort = () => {
    latestRequest += 1;
    activeController?.abort();
    activeController = undefined;
  };

  if (getCurrentScope()) {
    onScopeDispose(abort);
  }

  const isAllExpanded = computed(() => {
    const expandable = collectExpandableKeys(data.value, getRowKey);
    if (expandable.size === 0) return false;
    const expandedSet = new Set(expandedRowKeys.value);
    return [...expandable].every(key => expandedSet.has(key));
  });

  const load = async (clearBeforeLoad = false) => {
    activeController?.abort();
    const controller = typeof AbortController === 'function' ? new AbortController() : undefined;
    activeController = controller;
    const request = ++latestRequest;
    if (clearBeforeLoad) data.value = [];
    failed.value = false;
    loading.value = true;

    try {
      const response = await options.fetcher({ ...query.value }, controller?.signal);
      if (request !== latestRequest || controller?.signal.aborted) return;

      const rows = options.resolveResponse(response);
      const availableKeys = collectTreeKeys(rows, getRowKey);
      data.value = rows;
      expandedRowKeys.value = expandedRowKeys.value.filter(key => availableKeys.has(key));
    } catch (error) {
      if (request === latestRequest && !isAbortError(error, controller?.signal)) {
        failed.value = true;
      }
    } finally {
      if (activeController === controller) {
        activeController = undefined;
      }
      if (request === latestRequest) loading.value = false;
    }
  };

  const search = (nextQuery: Q) => {
    query.value = { ...nextQuery };
    return load(true);
  };

  const reset = () => {
    query.value = options.createInitialQuery();
    return load(true);
  };

  const refresh = () => load();

  const handleExpandChange = (row: T, expanded: boolean) => {
    const rowKey = getRowKey(row);
    const keys = new Set(expandedRowKeys.value);
    if (expanded) keys.add(rowKey);
    else keys.delete(rowKey);
    expandedRowKeys.value = [...keys];
  };

  const expandAll = () => {
    expandedRowKeys.value = [...collectExpandableKeys(data.value, getRowKey)];
  };

  const collapseAll = () => {
    expandedRowKeys.value = [];
  };

  const toggleExpandAll = () => {
    if (isAllExpanded.value) collapseAll();
    else expandAll();
  };

  return {
    data,
    query,
    loading,
    failed,
    expandedRowKeys,
    isAllExpanded,
    load,
    search,
    reset,
    refresh,
    handleExpandChange,
    expandAll,
    collapseAll,
    toggleExpandAll,
    abort,
  };
};
