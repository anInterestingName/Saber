import request from '@/axios';
import type { BladeResponse } from '@/types/option';
import type { PageResult } from '@/types/list';

export type AttachStorageState = 'config' | 'default' | 'unbound';
export type AttachStatus = 1 | 2;
export type OssDriver = 's3' | 'minio';

export interface OssConfig {
  id?: string;
  category: OssDriver;
  oss_code: string;
  endpoint: string;
  public_endpoint?: string;
  use_path_style?: number;
  max_file_size?: number;
  access_key: string;
  secret_key: string;
  bucket_name: string;
  region: string;
  remark: string;
  status?: number;
  create_time?: string;
}

export interface Attachment {
  id: string;
  tenant_id?: string;
  link?: string;
  domain?: string;
  name: string;
  original_name: string;
  extension: string;
  attach_size: number;
  size?: number;
  content_type: string;
  status?: number;
  remark?: string;
  create_user?: string;
  create_dept?: string;
  create_time: string;
  update_time?: string;
  storage_config_id: string;
  storage_state: AttachStorageState;
}

export interface AttachListQuery {
  original_name?: string;
  extension?: string;
  status?: AttachStatus | '' | number;
  storage_state?: AttachStorageState | '';
}

export interface UpdateAttachPayload {
  id: string;
  original_name: string;
  remark: string;
}

export interface AttachSummary {
  all: number;
  enabled: number;
  disabled: number;
  unbound: number;
}

interface AttachSummaryDTO {
  all?: number | string;
  enabled?: number | string;
  disabled?: number | string;
  unbound?: number | string;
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
  params: { oss_code?: string; category?: OssDriver | '' },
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
      public_endpoint: row.public_endpoint,
      use_path_style: row.use_path_style,
      max_file_size: row.max_file_size,
      access_key: row.access_key,
      secret_key: row.secret_key,
      bucket_name: row.bucket_name,
      region: row.region,
      remark: row.remark,
    },
  });

export const enableOss = (id: string) =>
  request({ url: '/blade-resource/oss/enable', method: 'post', data: { id } });

export const removeOss = (ids: string[]) =>
  request({ url: '/blade-resource/oss/remove', method: 'post', data: { ids } });

/** 分页查询附件元数据列表，支持文件名/备注、扩展名、状态与存储归属筛选。 */
export const getAttachList = (
  current: number,
  size: number,
  params: AttachListQuery = {},
  config?: AbortSignal | { silentError?: boolean; signal?: AbortSignal }
) => {
  const options =
    config && typeof (config as AbortSignal).aborted === 'boolean'
      ? { signal: config as AbortSignal }
      : (config as { silentError?: boolean; signal?: AbortSignal } | undefined);
  const query: {
    current: number;
    size: number;
    original_name?: string;
    extension?: string;
    status?: number;
    storage_state?: AttachStorageState;
  } = { current, size };
  if (params.original_name) query.original_name = params.original_name;
  if (params.extension) query.extension = params.extension;
  if (typeof params.status === 'number' && params.status > 0) query.status = params.status;
  if (params.storage_state) query.storage_state = params.storage_state;
  return request<BladeResponse<PageResult<Attachment>>>({
    url: '/blade-resource/attach/list',
    signal: options?.signal,
    meta: options?.silentError ? { silentError: true } : undefined,
    params: query,
  });
};

/** 单次聚合查询附件概览计数（全部/正常/已停用/待关联存储）。 */
export const getAttachSummary = async (config?: {
  silentError?: boolean;
  signal?: AbortSignal;
}) => {
  const res = await request<BladeResponse<AttachSummaryDTO>>({
    url: '/blade-resource/attach/summary',
    method: 'get',
    signal: config?.signal,
    meta: config?.silentError ? { silentError: true } : undefined,
  });
  const dto = res.data.data;
  const normalized: AttachSummary = {
    all: Number(dto?.all ?? 0) || 0,
    enabled: Number(dto?.enabled ?? 0) || 0,
    disabled: Number(dto?.disabled ?? 0) || 0,
    unbound: Number(dto?.unbound ?? 0) || 0,
  };
  return {
    ...res,
    data: {
      ...res.data,
      data: normalized,
    },
  };
};

/** 查询单条附件完整元数据（排除商城私有资产）。 */
export const getAttachDetail = (
  id: string,
  config?: { silentError?: boolean; signal?: AbortSignal }
) =>
  request<BladeResponse<Attachment>>({
    url: '/blade-resource/attach/detail',
    method: 'get',
    signal: config?.signal,
    meta: config?.silentError ? { silentError: true } : undefined,
    params: { id },
  });

/** 更新附件展示文件名与备注（不修改底层对象 Key）。 */
export const updateAttach = (payload: UpdateAttachPayload) =>
  request<BladeResponse<Attachment>>({
    url: '/blade-resource/attach/update',
    method: 'post',
    data: {
      id: payload.id,
      original_name: payload.original_name,
      remark: payload.remark,
    },
  });

/** 切换附件启用（1）或停用（2）状态。 */
export const updateAttachStatus = (id: string, status: AttachStatus) =>
  request<BladeResponse<Attachment>>({
    url: '/blade-resource/attach/status',
    method: 'post',
    data: { id, status },
  });

export const removeAttaches = (ids: string[]) =>
  request<BladeResponse<DeleteResult>>({
    url: '/blade-resource/attach/remove',
    method: 'post',
    data: { ids },
  });
