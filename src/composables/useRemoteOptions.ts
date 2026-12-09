import { getCurrentScope, onScopeDispose, ref, shallowRef, type Ref, type ShallowRef } from 'vue';

type RemoteOptionArgument = string | number | boolean | object | null | undefined;

interface RemoteOptionsReturn<T, Args extends readonly RemoteOptionArgument[]> {
  options: ShallowRef<T[]>;
  loading: Ref<boolean>;
  failed: Ref<boolean>;
  load: (...args: Args) => Promise<void>;
  clear: () => void;
  abort: () => void;
}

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

export function useRemoteOptions<T>(
  loader: (signal?: AbortSignal) => Promise<T[]>
): RemoteOptionsReturn<T, readonly []>;
export function useRemoteOptions<T, A1 extends string | number | boolean | null | undefined>(
  loader: (arg1: A1, signal?: AbortSignal) => Promise<T[]>
): RemoteOptionsReturn<T, readonly [arg1: A1]>;
export function useRemoteOptions<T, Args extends readonly RemoteOptionArgument[] = readonly []>(
  loader: (...args: [...Args, signal?: AbortSignal]) => Promise<T[]>
): RemoteOptionsReturn<T, Args>;
export function useRemoteOptions<T, A1 extends RemoteOptionArgument, A2 extends RemoteOptionArgument>(
  loader: (arg1: A1, arg2: A2, signal?: AbortSignal) => Promise<T[]>
): RemoteOptionsReturn<T, readonly [arg1: A1, arg2: A2]>;
export function useRemoteOptions<T, Args extends readonly RemoteOptionArgument[] = readonly []>(
  loader: (...args: [...Args, AbortSignal?]) => Promise<T[]>
): RemoteOptionsReturn<T, Args> {
  const options = shallowRef([]) as ShallowRef<T[]>;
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

  const load = async (...args: Args) => {
    activeController?.abort();
    const controller = typeof AbortController === 'function' ? new AbortController() : undefined;
    activeController = controller;
    const request = ++latestRequest;
    options.value = [];
    failed.value = false;
    loading.value = true;

    try {
      const result = await loader(...args, controller?.signal);
      if (request === latestRequest && !controller?.signal.aborted) {
        options.value = result;
      }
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

  const clear = () => {
    abort();
    options.value = [];
    loading.value = false;
    failed.value = false;
  };

  return { options, loading, failed, load, clear, abort };
}
