import request from '@/axios';

export type NotifChannel = 'INBOX' | 'EMAIL' | 'WEBHOOK' | 'NOTICE';
export type NotifLocale = 'zh-CN' | 'en-US';
export type NotifFormat = 'TEXT' | 'MARKDOWN' | 'HTML';

export interface NotificationTemplateVariable {
  name: string;
  label: string;
  required: boolean;
  example: string;
}

export interface NotificationTemplate {
  id: string;
  event_code: string;
  event_name: string;
  channel: NotifChannel;
  locale: NotifLocale;
  title_tpl: string;
  body_tpl: string;
  action_url_tpl: string;
  format: NotifFormat;
  is_customized: boolean;
  mandatory: boolean;
  lock_version: number;
  update_time: string;
  variables: NotificationTemplateVariable[];
}

export interface ListTemplatesQuery {
  event_code?: string;
  channel?: NotifChannel | '';
  locale?: NotifLocale | '';
}

export interface ListTemplatesResponse {
  records: NotificationTemplate[];
}

export interface SaveTemplatePayload {
  event_code: string;
  channel: NotifChannel;
  locale: NotifLocale;
  title_tpl: string;
  body_tpl: string;
  action_url_tpl: string;
  format: NotifFormat;
  lock_version: number;
}

export interface PreviewTemplatePayload {
  event_code: string;
  channel: NotifChannel;
  locale: NotifLocale;
  title_tpl: string;
  body_tpl: string;
  action_url_tpl: string;
  format: NotifFormat;
  variables: Record<string, string>;
}

export interface PreviewTemplateResponse {
  title: string;
  body: string;
  action_url: string;
  format: NotifFormat;
  missing_required_variables: string[];
  unknown_variables: string[];
}

export interface ResetTemplatePayload {
  event_code: string;
  channel: NotifChannel;
  locale: NotifLocale;
  lock_version: number;
}

export interface TemplateRequestOptions {
  silentError?: boolean;
  signal?: AbortSignal;
}

/** 后端定义的模板乐观锁并发冲突错误码。 */
export const NOTIF_TEMPLATE_CONFLICT_CODE = 48706;

const normalizeTemplate = (
  raw: NotificationTemplate & { lock_version?: number | string }
): NotificationTemplate => {
  const versionNum = Number(raw.lock_version ?? 0);
  return {
    ...raw,
    lock_version: Number.isFinite(versionNum) ? Math.trunc(versionNum) : 0,
    variables: Array.isArray(raw.variables) ? raw.variables : [],
  };
};

/** 查询当前租户通知模板列表（合并内置默认与租户覆写）。 */
export const listNotifTemplates = async (
  params: ListTemplatesQuery = {},
  options: TemplateRequestOptions = {}
): Promise<NotificationTemplate[]> => {
  const query: Record<string, string> = {};
  if (params.event_code?.trim()) query.event_code = params.event_code.trim();
  if (params.channel) query.channel = params.channel;
  if (params.locale) query.locale = params.locale;
  const res = await request<{ data: ListTemplatesResponse }>({
    url: '/blade-notif/template/list',
    method: 'get',
    params: query,
    signal: options.signal,
    meta: options.silentError ? { silentError: true } : undefined,
  });
  const records = res.data?.data?.records;
  return Array.isArray(records) ? records.map(normalizeTemplate) : [];
};

/** 新增或覆写租户通知模板（strict JSON 载荷）。 */
export const saveNotifTemplate = async (
  payload: SaveTemplatePayload,
  options: TemplateRequestOptions = {}
): Promise<NotificationTemplate> => {
  const res = await request<{ data: NotificationTemplate }>({
    url: '/blade-notif/template/save',
    method: 'post',
    data: {
      event_code: payload.event_code,
      channel: payload.channel,
      locale: payload.locale,
      title_tpl: payload.title_tpl,
      body_tpl: payload.body_tpl,
      action_url_tpl: payload.action_url_tpl,
      format: payload.format,
      lock_version: Number(payload.lock_version || 0),
    },
    signal: options.signal,
    meta: options.silentError ? { silentError: true } : undefined,
  });
  return normalizeTemplate(res.data.data);
};

/** 沙箱预览通知模板草稿（仅服务端渲染清洗）。 */
export const previewNotifTemplate = async (
  payload: PreviewTemplatePayload,
  options: TemplateRequestOptions = {}
): Promise<PreviewTemplateResponse> => {
  const res = await request<{ data: PreviewTemplateResponse }>({
    url: '/blade-notif/template/preview',
    method: 'post',
    data: {
      event_code: payload.event_code,
      channel: payload.channel,
      locale: payload.locale,
      title_tpl: payload.title_tpl,
      body_tpl: payload.body_tpl,
      action_url_tpl: payload.action_url_tpl,
      format: payload.format,
      variables: payload.variables,
    },
    signal: options.signal,
    meta: options.silentError ? { silentError: true } : undefined,
  });
  return res.data.data;
};

/** 清除租户覆写并恢复为内置默认模板。 */
export const resetNotifTemplate = async (
  payload: ResetTemplatePayload,
  options: TemplateRequestOptions = {}
): Promise<NotificationTemplate> => {
  const res = await request<{ data: NotificationTemplate }>({
    url: '/blade-notif/template/reset',
    method: 'post',
    data: {
      event_code: payload.event_code,
      channel: payload.channel,
      locale: payload.locale,
      lock_version: Number(payload.lock_version || 0),
    },
    signal: options.signal,
    meta: options.silentError ? { silentError: true } : undefined,
  });
  return normalizeTemplate(res.data.data);
};
