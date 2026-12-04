import request from '@/axios';
import type { PageResult } from '@/types/list';

export interface Versioned {
  id: string;
  lock_version: string;
}

export const commerceRead = async <T>(path: string, params?: object) => {
  const response = await request.get<{ data: T }>(`/blade-commerce${path}`, { params });
  return response.data.data;
};

export const commercePage = <T>(path: string, current: number, size: number, query: object) =>
  commerceRead<PageResult<T>>(path, { current, size, ...query });

export const commerceWrite = async <T>(
  path: string,
  data: object,
  silentError = false,
  signal?: AbortSignal
) => {
  const response = await request.post<{ data: T }>(`/blade-commerce${path}`, data, {
    meta: { silentError },
    signal,
  });
  return response.data.data;
};
