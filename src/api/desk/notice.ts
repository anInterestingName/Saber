import request from '@/axios';
import type { BladeResponse } from '@/types/option';
import type { PageResult } from '@/types/list';
export interface NoticeRecord {
  id: string;
  title: string;
  category: number;
  releaseTime: string;
  content: string;
  status: number;
  createTime: string;
  tenantId: string;
  is_read?: boolean;
}
export interface NoticeUnreadResult {
  unread_count: string | number;
}
export interface MarkAllNoticesReadResult {
  unread_count: string | number;
  watermark: string;
}
interface NoticeDTO {
  id: string;
  title: string;
  category: number;
  release_time: string;
  content: string;
  status: number;
  create_time: string;
  tenant_id: string;
  is_read?: boolean;
}
const fromDTO = (row: NoticeDTO): NoticeRecord => ({
  id: row.id,
  title: row.title,
  category: row.category,
  releaseTime: row.release_time,
  content: row.content,
  status: row.status,
  createTime: row.create_time,
  tenantId: row.tenant_id,
  ...(row.is_read !== undefined ? { is_read: Boolean(row.is_read) } : {}),
});
export const getList = async (
  current: number,
  size: number,
  params: { title?: string; category?: number },
  silentError = false,
  signal?: AbortSignal
) => {
  const response = await request<BladeResponse<PageResult<NoticeDTO>>>({
    url: '/blade-desk/notice/list',
    method: 'get',
    params: { current, size, title: params.title, category: params.category },
    signal,
    meta: { silentError },
  });
  return {
    ...response,
    data: {
      ...response.data,
      data: { ...response.data.data, records: response.data.data.records.map(fromDTO) },
    },
  };
};
export const getNotice = async (id: string) => {
  const response = await request<BladeResponse<NoticeDTO>>({
    url: '/blade-desk/notice/detail',
    method: 'get',
    params: { id },
  });
  return { ...response, data: { ...response.data, data: fromDTO(response.data.data) } };
};
const submit = (row: Partial<NoticeRecord>) =>
  request({
    url: '/blade-desk/notice/submit',
    method: 'post',
    data: {
      id: row.id,
      title: row.title,
      category: row.category,
      release_time: row.releaseTime,
      content: row.content,
      status: row.status ?? 1,
    },
  });
export const add = submit;
export const update = submit;
export const remove = (ids: string) =>
  request({
    url: '/blade-desk/notice/remove',
    method: 'post',
    data: { ids: ids.split(',').filter(Boolean) },
  });
export const markNoticeRead = async (id: string, silentError = true) =>
  (
    await request.post<BladeResponse<NoticeUnreadResult>>(
      '/blade-desk/notice/read',
      { notice_id: id },
      { meta: { silentError } }
    )
  ).data.data;
export const markAllNoticesRead = async (silentError = false) =>
  (
    await request.post<BladeResponse<MarkAllNoticesReadResult>>(
      '/blade-desk/notice/read-all',
      {},
      { meta: { silentError } }
    )
  ).data.data;
export const getNoticeUnreadSummary = async (silentError = true, signal?: AbortSignal) =>
  (
    await request.get<BladeResponse<NoticeUnreadResult>>('/blade-desk/notice/unread-summary', {
      signal,
      meta: { silentError },
    })
  ).data.data;
