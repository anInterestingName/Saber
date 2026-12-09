import request from '@/axios';
import { baseUrl } from '@/config/env';
import { t } from '@/lang';
import type { BladeResponse } from '@/types/option';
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
  return {
    link,
    previewLink,
    name: result.name,
    originalName: result.original_name || file.name,
    domain: result.domain,
  };
};
