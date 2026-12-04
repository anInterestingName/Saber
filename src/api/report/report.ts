import request from '@/axios';
import type { BladeResponse } from '@/types/option';
import type { PageResult } from '@/types/list';
export interface ReportRecord {
  id: string;
  name: string;
  revision: number;
  state: string;
  operationKey: string;
}
export interface ReportDesign {
  session: string;
  expiresAt: string;
  report: ReportRecord;
  content: string;
  pendingContent: string;
  pendingName: string;
}
export interface ReportSave {
  id?: string;
  name: string;
  content: string;
  revision: number;
  operationKey: string;
  session?: string;
}
export const getList = (current: number, size: number, params: { name?: string }) =>
  request<BladeResponse<PageResult<ReportRecord>>>({
    url: '/blade-report/report/list',
    params: { ...params, current, size },
  });
export const saveReport = (data: ReportSave) =>
  request<BladeResponse<ReportRecord>>({ url: '/blade-report/report/save', method: 'post', data });
export const remove = (row: ReportRecord) =>
  request<BladeResponse<ReportRecord>>({
    url: '/blade-report/report/remove',
    method: 'post',
    data: { id: row.id, revision: row.revision },
  });
export const openDesign = (id: string) =>
  request<BladeResponse<ReportDesign>>({
    url: '/blade-report/report/design/open',
    method: 'post',
    data: { id },
  });
export const readDesign = (session: string) =>
  request<BladeResponse<ReportDesign>>({
    url: '/blade-report/report/design/read',
    method: 'post',
    data: { session },
  });
export const previewReport = (id: string, month: string) =>
  request<BladeResponse<{ html: string; revision: number }>>({
    url: '/blade-report/report/preview',
    method: 'post',
    data: { id, month },
  });
