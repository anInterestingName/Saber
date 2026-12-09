import request from '@/axios';
import type { BladeResponse } from '@/types/option';
import type { PageResult } from '@/types/list';

export interface OssConfig {
  id?: string;
  category: string;
  oss_code: string;
  endpoint: string;
  access_key: string;
  secret_key: string;
  bucket_name: string;
  region: string;
  base_dir: string;
  remark: string;
  status?: number;
  create_time?: string;
}

export interface Attachment {
  id: string;
  name: string;
  original_name: string;
  extension: string;
  attach_size: number;
  content_type: string;
  create_time: string;
  storage_config_id: string;
  storage_state: 'config' | 'default' | 'unbound';
}

export interface DeleteResult {
  affected: number;
  results: {
    id: string;
    state:
      | 'deleted'
      | 'already_deleted'
      | 'not_found'
      | 'object_failed'
      | 'metadata_failed'
      | 'storage_unavailable';
    message: string;
  }[];
}

export const bindAttachmentStorage = (id: string, storageConfigId: string) =>
  request({
    url: '/blade-resource/attach/bind-storage',
    method: 'post',
    data: { id, storage_config_id: storageConfigId },
  });

export const getOssList = (
  current: number,
  size: number,
  params: { oss_code?: string; category?: string },
  config?: { silentError?: boolean; signal?: AbortSignal }
) =>
  request<BladeResponse<PageResult<OssConfig>>>({
    url: '/blade-resource/oss/list',
    signal: config?.signal,
    meta: config?.silentError ? { silentError: true } : undefined,
    params: { current, size, ...params },
  });

export const saveOss = (row: OssConfig) =>
  request<BladeResponse<{ id: string }>>({
    url: '/blade-resource/oss/submit',
    method: 'post',
    data: {
      id: row.id,
      category: row.category,
      oss_code: row.oss_code,
      endpoint: row.endpoint,
      access_key: row.access_key,
      secret_key: row.secret_key,
      bucket_name: row.bucket_name,
      region: row.region,
      base_dir: row.base_dir,
      remark: row.remark,
    },
  });

export const enableOss = (id: string) =>
  request({ url: '/blade-resource/oss/enable', method: 'post', data: { id } });
export const removeOss = (ids: string[]) =>
  request({ url: '/blade-resource/oss/remove', method: 'post', data: { ids } });
export const getAttachList = (
  current: number,
  size: number,
  params: { original_name?: string; extension?: string }
) =>
  request<BladeResponse<PageResult<Attachment>>>({
    url: '/blade-resource/attach/list',
    params: { current, size, ...params },
  });
export const removeAttaches = (ids: string[]) =>
  request<BladeResponse<DeleteResult>>({
    url: '/blade-resource/attach/remove',
    method: 'post',
    data: { ids },
  });
