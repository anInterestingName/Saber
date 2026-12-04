import request from '@/axios';
import { baseUrl } from '@/config/env';
import { t } from '@/lang';
import type { BladeResponse } from '@/types/option';
import { getAuthSession } from '@/utils/session';
export interface BladeFile {
  link: string;
  name: string;
  originalName: string;
  domain?: string;
  previewLink: string;
}
interface FileDTO {
  link: string;
  name: string;
  original_name?: string;
  domain?: string;
}
const contentPath = '/blade-resource/attach/content';
export const resourceLink = (key: string) => contentPath + '?key=' + encodeURIComponent(key);
const withBase = (url: string) =>
  url.startsWith('/blade-resource/') ? (baseUrl || '').replace(/\/$/, '') + url : url;
export const resourceKey = (link: string): string | null => {
  const url = new URL(link, window.location.origin);
  if (url.origin !== window.location.origin) return null;
  const pathname = url.pathname.replace((baseUrl || '').replace(/\/$/, ''), '');
  return pathname === contentPath ? url.searchParams.get('key') : null;
};
/** 为私有图片获取短期对象链接，链接只包含对象签名，不包含登录令牌。 */
export const resolveResourceLink = async (link: string) => {
  const key = resourceKey(link);
  if (!key) return link;
  const response = await request<BladeResponse<{ url: string }>>({
    url: '/blade-resource/oss/endpoint/presigned-url',
    method: 'get',
    params: { method: 'GET', objectKey: key },
  });
  if (!response.data.data.url) throw new Error(t('errors.api.resourceUrlMissing'));
  return withBase(response.data.data.url);
};
export const uploadFile = async (file: File): Promise<BladeFile> => {
  const generation = getAuthSession()?.generation;
  if (!file.size || file.size > 20 * 1024 * 1024)
    throw new Error(t('errors.api.fileSizeRange'));
  const data = new FormData();
  data.append('file', file);
  const response = await request<BladeResponse<FileDTO>>({
    url: '/blade-resource/oss/endpoint/put-file',
    method: 'post',
    data,
  });
  const result = response.data.data;
  if (!result?.name) throw new Error(t('errors.api.resourceUrlMissing'));
  const link = resourceLink(result.name);
  const previewLink = await resolveResourceLink(link);
  // 读取实际文件确认链接可用，避免只凭返回地址宣告上传成功；外部对象请求不携带登录凭据。
  const readable = await request<Blob>({
    url: previewLink,
    method: 'get',
    responseType: 'blob',
    withCredentials: false,
    sessionGeneration: generation,
    meta: { isToken: false, skipRefresh: true },
  });
  if (!(readable.data instanceof Blob) || readable.data.size !== file.size)
    throw new Error(t('errors.api.fileVerifyFailed'));
  return {
    link,
    previewLink,
    name: result.name,
    originalName: result.original_name || file.name,
    domain: result.domain,
  };
};
