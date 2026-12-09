import { getCurrentScope, onScopeDispose, ref, shallowRef, type Ref, type ShallowRef } from 'vue';
import type { PageListOptions, PageState, PaginationChange } from '@/types/list';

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

export const usePagedList = <T, Q extends object, R>(options: PageListOptions<T, Q, R>) => {
  const data = shallowRef([]) as ShallowRef<T[]>;
  const query = ref(options.createInitialQuery()) as Ref<Q>;
  const page = ref<PageState>({
    currentPage: 1,
    pageSize: options.initialPageSize ?? 10,
    total: 0,
  });
  const loading = ref(false);
  const failed = ref(false);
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

  const fetchPage = async (allowEmptyFallback: boolean) => {
    activeController?.abort();
    const controller = typeof AbortController === 'function' ? new AbortController() : undefined;
    activeController = controller;
    const request = ++latestRequest;
    failed.value = false;
    loading.value = true;

    try {
      const response = await options.fetcher(
        page.value.currentPage,
        page.value.pageSize,
        { ...query.value },
        controller?.signal
      );
      if (request !== latestRequest || controller?.signal.aborted) return;

      const result = options.resolveResponse(response);
      if (
        allowEmptyFallback &&
        result.records.length === 0 &&
        page.value.currentPage > 1 &&
        result.total > 0
      ) {
        const maxPage = Math.max(1, Math.ceil(result.total / Math.max(page.value.pageSize, 1)));
        const fallbackPage = Math.min(page.value.currentPage - 1, maxPage);
        if (fallbackPage !== page.value.currentPage) {
          page.value.currentPage = fallbackPage;
          page.value.total = result.total;
          await fetchPage(false);
          return;
        }
      }

      data.value = result.records;
      page.value.total = result.total;
    } catch (error) {
      // 取消请求或过期响应不计入失败态；普通请求错误已由 Axios 统一提示。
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

  const load = () => fetchPage(true);

  const search = (nextQuery: Q) => {
    query.value = { ...nextQuery };
    page.value.currentPage = 1;
    return load();
  };

  const reset = () => {
    query.value = options.createInitialQuery();
    page.value.currentPage = 1;
    return load();
  };

  const refresh = () => load();

  const changePage = (currentPage: number) => {
    page.value.currentPage = currentPage;
    return load();
  };

  const changeSize = (pageSize: number) => {
    page.value.pageSize = pageSize;
    page.value.currentPage = 1;
    return load();
  };

  const handlePageChange = (change: PaginationChange) => {
    page.value.currentPage = change.currentPage;
    page.value.pageSize = change.pageSize;
    return load();
  };

  return {
    data,
    query,
    page,
    loading,
    failed,
    load,
    search,
    reset,
    refresh,
    changePage,
    changeSize,
    handlePageChange,
    abort,
  };
};
