import type { AxiosResponse } from 'axios';
import request from '@/axios';
import { baseUrl } from '@/config/env';
import { t } from '@/lang';
import { downloadBlob } from '@/utils/download';
import { getAuthSession, isSessionCurrent, StaleSessionError } from '@/utils/session';
import type { BladeResponse } from '@/types/option';
import type { Attachment } from './management';

const DEFAULT_PROXY_MAX_SIZE = 20 * 1024 * 1024;
const contentPath = '/blade-resource/attach/content';

const FORBIDDEN_XHR_HEADERS = new Set([
  'content-length',
  'host',
  'connection',
  'cookie',
  'origin',
  'referer',
  'user-agent',
  'accept-encoding',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'via',
]);

const isForbiddenXhrHeader = (name: string) => {
  const lower = name.trim().toLowerCase();
  return (
    !lower ||
    FORBIDDEN_XHR_HEADERS.has(lower) ||
    lower.startsWith('sec-') ||
    lower.startsWith('proxy-')
  );
};

export type UploadStage = 'init' | 'uploading' | 'completing' | 'proxy';
export type PresignDisposition = 'attachment' | 'inline';

export interface BladeFile {
  link: string;
  name: string;
  originalName: string;
  domain?: string;
  previewLink: string;
  attachId?: string;
  size?: number;
  contentType?: string;
}

export interface UploadFileOptions {
  remark?: string;
  ossCode?: string;
  resolvePreview?: boolean;
  onProgress?: (percent: number) => void;
  onStageChange?: (stage: UploadStage) => void;
  signal?: AbortSignal;
}

export interface UploadChannelInfo {
  mode: 'presigned_put' | 'proxy';
  storage_driver: string;
  oss_code: string;
  max_file_size: number;
}

interface UploadChannelDTO {
  mode?: 'presigned_put' | 'proxy';
  storage_driver?: string;
  oss_code?: string;
  max_file_size?: number | string;
}

export interface DirectUploadInitPayload {
  original_filename: string;
  size: number;
  content_type?: string;
  remark?: string;
  oss_code?: string;
}

export interface DirectUploadInitResult {
  mode: 'presigned_put' | 'proxy';
  upload_id?: string;
  object_key?: string;
  upload_url?: string;
  method?: string;
  required_headers?: Record<string, string>;
  expires?: number;
  max_file_size?: number;
  proxy_url?: string;
}

export interface PresignedDownloadParams {
  attachId?: string;
  objectKey?: string;
  disposition?: PresignDisposition;
  expires?: number;
}

export interface PresignedDownloadResult {
  url: string;
  objectKey: string;
  expires: number;
  direct: boolean;
  storageDriver: string;
}

interface FileDTO {
  id?: string;
  link?: string;
  name: string;
  original_name?: string;
  domain?: string;
  attach_size?: number;
  size?: number;
  content_type?: string;
}

interface CompleteDirectUploadDTO {
  attach?: Attachment;
}

interface PresignedUrlDTO {
  url?: string;
  object_key?: string;
  objectKey?: string;
  expires?: number;
  direct?: boolean;
  storage_driver?: string;
  storageDriver?: string;
}

export const resourceLink = (key: string) => contentPath + '?key=' + encodeURIComponent(key);

const withBase = (url: string) =>
  url.startsWith('/blade-resource/') ? (baseUrl || '').replace(/\/$/, '') + url : url;

export const resourceKey = (link: string): string | null => {
  const url = new URL(link, window.location.origin);
  if (url.origin !== window.location.origin) return null;
  const pathname = url.pathname.replace((baseUrl || '').replace(/\/$/, ''), '');
  return pathname === contentPath ? url.searchParams.get('key') : null;
};

/** 获取带有效期与打开方式（attachment/inline）的预签名下载或预览链接。 */
export const getPresignedDownload = async (
  params: PresignedDownloadParams,
  config?: { signal?: AbortSignal; silentError?: boolean }
): Promise<PresignedDownloadResult> => {
  const query: {
    method: 'GET';
    attach_id?: string;
    objectKey?: string;
    disposition?: PresignDisposition;
    expires?: number;
  } = { method: 'GET' };
  if (params.attachId) query.attach_id = params.attachId;
  if (params.objectKey) query.objectKey = params.objectKey;
  if (params.disposition) query.disposition = params.disposition;
  if (typeof params.expires === 'number' && params.expires > 0) query.expires = params.expires;

  const response = await request<BladeResponse<PresignedUrlDTO>>({
    url: '/blade-resource/oss/endpoint/presigned-url',
    method: 'get',
    signal: config?.signal,
    meta: config?.silentError ? { silentError: true } : undefined,
    params: query,
  });
  const dto = response.data.data;
  if (!dto?.url) throw new Error(t('errors.api.resourceUrlMissing'));
  return {
    url: withBase(dto.url),
    objectKey: dto.object_key ?? dto.objectKey ?? params.objectKey ?? '',
    expires: Number(dto.expires ?? params.expires ?? 0),
    direct: Boolean(dto.direct),
    storageDriver: dto.storage_driver ?? dto.storageDriver ?? '',
  };
};

/** 为私有图片或附件获取短期对象链接，链接只包含对象签名，不包含登录令牌。 */
export const resolveResourceLink = async (
  link: string,
  options?: { disposition?: PresignDisposition; expires?: number }
) => {
  const key = resourceKey(link);
  if (!key) return link;
  const result = await getPresignedDownload({
    objectKey: key,
    disposition: options?.disposition,
    expires: options?.expires,
  });
  return result.url;
};

/** 触发浏览器原生下载（用于 S3/MinIO 预签名直链，避免拉入 JS Blob 内存）。 */
export const triggerBrowserDownload = (url: string, filename?: string) => {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.rel = 'noopener noreferrer';
  if (filename) anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
};

/** 通过受控站内签名流拉取文件 Blob，并严格校对会话代际防止跨账号/登出串流。 */
export const fetchControlledFileBlob = async (
  url: string,
  config?: { signal?: AbortSignal; silentError?: boolean }
): Promise<AxiosResponse<Blob> | null> => {
  const generation = getAuthSession()?.generation;
  const response = await request<Blob>({
    url,
    responseType: 'blob',
    withCredentials: false,
    signal: config?.signal,
    sessionGeneration: generation,
    meta: {
      isToken: false,
      skipRefresh: true,
      ...(config?.silentError ? { silentError: true } : {}),
    },
  });
  if (generation && !isSessionCurrent(generation)) {
    return null;
  }
  return response;
};

/** 根据 direct 标记分流下载：直链走浏览器原生下载，本地签名代理走受控 Blob 下载。 */
export const downloadPresignedFile = async (
  params: PresignedDownloadParams,
  fallbackFilename?: string,
  config?: { signal?: AbortSignal }
): Promise<PresignedDownloadResult> => {
  const generation = getAuthSession()?.generation;
  const presigned = await getPresignedDownload(params, { signal: config?.signal });
  if (generation && !isSessionCurrent(generation)) {
    throw new StaleSessionError();
  }
  if (presigned.direct) {
    triggerBrowserDownload(presigned.url, fallbackFilename);
    return presigned;
  }
  const response = await fetchControlledFileBlob(presigned.url, { signal: config?.signal });
  if (!response) {
    throw new StaleSessionError();
  }
  await downloadBlob(response, fallbackFilename || 'download');
  return presigned;
};

/** 查询当前租户生效的上传通道与单文件上限（仅返回脱敏摘要，不依赖 oss:list）。 */
export const getUploadChannel = async (config?: {
  signal?: AbortSignal;
  silentError?: boolean;
}): Promise<UploadChannelInfo> => {
  const response = await request<BladeResponse<UploadChannelDTO>>({
    url: '/blade-resource/oss/endpoint/upload-channel',
    method: 'get',
    signal: config?.signal,
    meta: config?.silentError ? { silentError: true } : undefined,
  });
  const dto = response.data.data;
  if (!dto || (dto.mode !== 'presigned_put' && dto.mode !== 'proxy')) {
    throw new Error(t('errors.api.resourceUrlMissing'));
  }
  return {
    mode: dto.mode,
    storage_driver: dto.storage_driver || 'local',
    oss_code: dto.oss_code || '',
    max_file_size: Math.max(0, Number(dto.max_file_size || 0) || 0),
  };
};

/** 申请直传或获取代理降级指引。 */
export const initDirectUpload = async (
  payload: DirectUploadInitPayload,
  config?: { signal?: AbortSignal; silentError?: boolean }
): Promise<DirectUploadInitResult> => {
  const response = await request<BladeResponse<DirectUploadInitResult>>({
    url: '/blade-resource/oss/endpoint/direct-upload/init',
    method: 'post',
    data: payload,
    signal: config?.signal,
    meta: config?.silentError ? { silentError: true } : undefined,
  });
  return response.data.data;
};

/** 确认直传完成，触发服务端 StatObject、512B 魔数嗅探及元数据落库。 */
export const completeDirectUpload = async (
  uploadId: string,
  config?: { signal?: AbortSignal; silentError?: boolean }
): Promise<Attachment> => {
  const response = await request<BladeResponse<Attachment | CompleteDirectUploadDTO>>({
    url: '/blade-resource/oss/endpoint/direct-upload/complete',
    method: 'post',
    data: { upload_id: uploadId },
    signal: config?.signal,
    meta: config?.silentError ? { silentError: true } : undefined,
  });
  const data = response.data.data;
  if (data && typeof data === 'object' && 'attach' in data && data.attach) {
    return data.attach;
  }
  return data as Attachment;
};

/** 中止直传会话并尽最大努力清理远端未确认对象。 */
export const abortDirectUpload = async (
  uploadId: string,
  config?: { silentError?: boolean }
): Promise<void> => {
  await request<BladeResponse<{ success?: boolean }>>({
    url: '/blade-resource/oss/endpoint/direct-upload/abort',
    method: 'post',
    data: { upload_id: uploadId },
    meta: config?.silentError ? { silentError: true } : undefined,
  });
};

const createAbortError = () => {
  if (typeof DOMException !== 'undefined') {
    return new DOMException(t('errors.api.directUploadAborted'), 'AbortError');
  }
  const error = new Error(t('errors.api.directUploadAborted'));
  error.name = 'AbortError';
  return error;
};

const safeAbortDirectUpload = async (uploadId: string) => {
  if (!uploadId) return;
  try {
    await abortDirectUpload(uploadId, { silentError: true });
  } catch {
    // 中止清理为尽力而为，不覆盖原始取消/上传异常
  }
};

/**
 * 使用独立原生 XMLHttpRequest 直传对象存储（严禁走全局 Axios 拦截器），
 * 避免注入 Blade-Auth / Blade-Tenant-Id / Accept-Language 触发 CORS 拦截或 10s 短超时。
 */
const putViaNativeXhr = (
  initResult: DirectUploadInitResult,
  file: File,
  options: UploadFileOptions
): Promise<void> =>
  new Promise((resolve, reject) => {
    if (!initResult.upload_url) {
      reject(new Error(t('errors.api.resourceUrlMissing')));
      return;
    }
    if (options.signal?.aborted) {
      reject(createAbortError());
      return;
    }

    const xhr = new XMLHttpRequest();
    const method = (initResult.method || 'PUT').toUpperCase();
    xhr.open(method, initResult.upload_url, true);
    xhr.withCredentials = false;

    if (initResult.required_headers) {
      for (const [headerName, headerValue] of Object.entries(initResult.required_headers)) {
        // 浏览器自动发送真实 Content-Length 与 Host，禁止通过 XHR 手动设置
        if (isForbiddenXhrHeader(headerName) || headerValue == null) continue;
        xhr.setRequestHeader(headerName, headerValue);
      }
    }

    let settled = false;
    const cleanup = () => {
      options.signal?.removeEventListener('abort', onAbort);
    };
    const onAbort = () => {
      if (!settled) xhr.abort();
    };
    options.signal?.addEventListener('abort', onAbort, { once: true });

    xhr.upload.onprogress = event => {
      if (!options.onProgress) return;
      const total = event.lengthComputable && event.total > 0 ? event.total : file.size;
      if (total > 0) {
        const percent = Math.min(100, Math.max(0, Math.round((event.loaded / total) * 100)));
        options.onProgress(percent);
      }
    };

    xhr.onload = () => {
      if (settled) return;
      settled = true;
      cleanup();
      if (xhr.status >= 200 && xhr.status < 300) {
        options.onProgress?.(100);
        resolve();
      } else {
        reject(new Error(t('errors.api.directUploadFailed')));
      }
    };

    xhr.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(t('errors.api.directUploadFailed')));
    };

    xhr.onabort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(createAbortError());
    };

    xhr.send(file);
  });

const toBladeFile = async (
  result: FileDTO,
  file: File,
  resolvePreview = true
): Promise<BladeFile> => {
  if (!result?.name) throw new Error(t('errors.api.resourceUrlMissing'));
  const link = resourceLink(result.name);
  let previewLink = '';
  if (resolvePreview) {
    try {
      previewLink = await resolveResourceLink(link);
    } catch {
      previewLink = '';
    }
  }
  return {
    link,
    previewLink,
    name: result.name,
    originalName: result.original_name || file.name,
    domain: result.domain,
    attachId: result.id ? String(result.id) : undefined,
    size: result.attach_size ?? result.size ?? file.size,
    contentType: result.content_type || file.type || undefined,
  };
};

/** 双模上传文件：优先向服务端申请直传（S3/MinIO 走原生 XHR PUT），Local/Memory 自动回落代理上传。 */
export const uploadFile = async (
  file: File,
  options: UploadFileOptions = {}
): Promise<BladeFile> => {
  if (!file || !file.size) {
    throw new Error(t('errors.api.fileSizeRange'));
  }
  if (options.signal?.aborted) {
    throw createAbortError();
  }

  options.onStageChange?.('init');
  const initResult = await initDirectUpload(
    {
      original_filename: file.name,
      size: file.size,
      content_type: file.type || 'application/octet-stream',
      ...(options.remark !== undefined && options.remark !== '' ? { remark: options.remark } : {}),
      ...(options.ossCode ? { oss_code: options.ossCode } : {}),
    },
    { signal: options.signal }
  );

  const resolvePreview = options.resolvePreview ?? true;

  if (initResult.mode === 'presigned_put') {
    const uploadId = initResult.upload_id || '';
    if (!uploadId || !initResult.upload_url) {
      throw new Error(t('errors.api.resourceUrlMissing'));
    }
    options.onStageChange?.('uploading');
    try {
      await putViaNativeXhr(initResult, file, options);
    } catch (error) {
      await safeAbortDirectUpload(uploadId);
      throw error;
    }
    if (options.signal?.aborted) {
      await safeAbortDirectUpload(uploadId);
      throw createAbortError();
    }
    options.onStageChange?.('completing');
    const attached = await completeDirectUpload(uploadId, { signal: options.signal });
    return toBladeFile(attached, file, resolvePreview);
  }

  const maxProxySize =
    initResult.max_file_size && initResult.max_file_size > 0
      ? initResult.max_file_size
      : DEFAULT_PROXY_MAX_SIZE;
  if (file.size > maxProxySize) {
    throw new Error(t('errors.api.fileSizeRange'));
  }

  options.onStageChange?.('proxy');
  const data = new FormData();
  data.append('file', file);
  if (options.ossCode) data.append('code', options.ossCode);
  if (options.remark) data.append('remark', options.remark);

  const response = await request<BladeResponse<FileDTO>>({
    url: initResult.proxy_url || '/blade-resource/oss/endpoint/put-file',
    method: 'post',
    data,
    signal: options.signal,
    onUploadProgress: event => {
      if (!options.onProgress) return;
      const total = event.total || file.size;
      if (total > 0) {
        const percent = Math.min(100, Math.max(0, Math.round((event.loaded / total) * 100)));
        options.onProgress(percent);
      }
    },
  });
  options.onProgress?.(100);
  return toBladeFile(response.data.data, file, resolvePreview);
};
