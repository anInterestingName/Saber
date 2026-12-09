import { getCurrentScope, onScopeDispose, ref, type Ref } from 'vue';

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

export const useRemoteDetail = <T, ID>(loader: (id: ID, signal?: AbortSignal) => Promise<T>) => {
  const data = ref(null) as Ref<T | null>;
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

  const load = async (id: ID) => {
    activeController?.abort();
    const controller = typeof AbortController === 'function' ? new AbortController() : undefined;
    activeController = controller;
    const request = ++latestRequest;
    data.value = null;
    failed.value = false;
    loading.value = true;

    try {
      const result = await loader(id, controller?.signal);
      if (request !== latestRequest || controller?.signal.aborted) return null;
      data.value = result;
      return result;
    } catch (error) {
      if (request === latestRequest && !isAbortError(error, controller?.signal)) {
        data.value = null;
        failed.value = true;
      }
      return null;
    } finally {
      if (activeController === controller) {
        activeController = undefined;
      }
      if (request === latestRequest) loading.value = false;
    }
  };

  const clear = () => {
    abort();
    data.value = null;
    loading.value = false;
    failed.value = false;
  };

  return { data, loading, failed, load, clear, abort };
};
