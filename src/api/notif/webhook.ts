import request from '@/axios';

export type WebhookDriver = 'FEISHU' | 'DINGTALK' | 'WECOM' | 'GENERIC_WEBHOOK';

export const WEBHOOK_STATUS_ENABLED = 1;
export const WEBHOOK_STATUS_DISABLED = 2;
export type WebhookStatus = typeof WEBHOOK_STATUS_ENABLED | typeof WEBHOOK_STATUS_DISABLED;

/** 编辑态传入该掩码或留空表示保留服务端原加密凭据。 */
export const WEBHOOK_SECRET_MASK = '******';

/** 后端定义的 Webhook 相关业务错误码（对齐 pkg/xerr/notification.go）。 */
export const NOTIF_WEBHOOK_NOT_FOUND_CODE = 48707;
export const NOTIF_WEBHOOK_CONFLICT_CODE = 48708;
export const NOTIF_WEBHOOK_SSRF_BLOCKED_CODE = 48709;
export const NOTIF_WEBHOOK_KEYRING_UNAVAILABLE_CODE = 48710;
export const NOTIF_WEBHOOK_TEST_FAILED_CODE = 48711;

export const WEBHOOK_DRIVERS: WebhookDriver[] = [
  'FEISHU',
  'DINGTALK',
  'WECOM',
  'GENERIC_WEBHOOK',
];

/** 支持在 Webhook 通道中按事件订阅的统一事件编码清单（对齐 catalog.go）。 */
export const WEBHOOK_SUBSCRIBABLE_EVENTS = [
  'commerce.refund.pending',
  'commerce.refund.result',
  'commerce.direct_purchase.fallback',
  'security.account.alert',
  'desk.notice.published',
] as const;

export interface WebhookChannel {
  id: string;
  name: string;
  driver: WebhookDriver;
  endpoint_host_masked: string;
  secret_configured: boolean;
  custom_headers_configured: boolean;
  event_codes: string[];
  status: WebhookStatus;
  last_tested_at: string;
  last_test_ok?: boolean;
  last_test_summary: string;
  lock_version: number;
  update_time: string;
}

export interface ListWebhookChannelsQuery {
  driver?: WebhookDriver | '';
  status?: 0 | WebhookStatus;
}

export interface ListWebhookChannelsResponse {
  records: WebhookChannel[];
}

export interface SaveWebhookChannelPayload {
  id?: string;
  name: string;
  driver: WebhookDriver;
  endpoint_url?: string;
  signing_secret?: string;
  custom_headers?: string;
  event_codes: string[];
  status: WebhookStatus;
  lock_version: number;
}

export interface WebhookEditorFormState {
  name: string;
  driver: WebhookDriver;
  endpoint_url: string;
  signing_secret: string;
  custom_headers: string;
  event_codes: string[];
  status: WebhookStatus;
}

export interface DeleteWebhookChannelPayload {
  id: string;
  lock_version: number;
}

export interface DeleteWebhookChannelResponse {
  id: string;
  deleted: boolean;
}

export interface TestWebhookChannelResponse {
  ok: boolean;
  latency_ms: number;
  summary: string;
  tested_at: string;
}

export interface WebhookRequestOptions {
  silentError?: boolean;
  signal?: AbortSignal;
}

const isWebhookDriver = (value: string): value is WebhookDriver =>
  WEBHOOK_DRIVERS.includes(value as WebhookDriver);

const normalizeInt = (raw: number | string | undefined): number => {
  const num = Number(raw ?? 0);
  return Number.isFinite(num) ? Math.trunc(num) : 0;
};

/** 归一化 protojson 返回的 Webhook 通道对象（兼容字符串 int64）。 */
export const normalizeWebhookChannel = (
  raw: Partial<WebhookChannel> & {
    id?: string | number;
    lock_version?: number | string;
    status?: number | string;
  }
): WebhookChannel => {
  const rawDriver = typeof raw.driver === 'string' ? raw.driver : '';
  const statusNum = normalizeInt(raw.status);
  return {
    id: raw.id !== undefined && raw.id !== null ? String(raw.id) : '',
    name: typeof raw.name === 'string' ? raw.name : '',
    driver: isWebhookDriver(rawDriver) ? rawDriver : 'GENERIC_WEBHOOK',
    endpoint_host_masked:
      typeof raw.endpoint_host_masked === 'string' ? raw.endpoint_host_masked : '',
    secret_configured: Boolean(raw.secret_configured),
    custom_headers_configured: Boolean(raw.custom_headers_configured),
    event_codes: Array.isArray(raw.event_codes)
      ? raw.event_codes.filter((item): item is string => typeof item === 'string' && item.length > 0)
      : [],
    status: statusNum === WEBHOOK_STATUS_DISABLED ? WEBHOOK_STATUS_DISABLED : WEBHOOK_STATUS_ENABLED,
    last_tested_at: typeof raw.last_tested_at === 'string' ? raw.last_tested_at : '',
    last_test_ok: typeof raw.last_test_ok === 'boolean' ? raw.last_test_ok : undefined,
    last_test_summary: typeof raw.last_test_summary === 'string' ? raw.last_test_summary : '',
    lock_version: normalizeInt(raw.lock_version),
    update_time: typeof raw.update_time === 'string' ? raw.update_time : '',
  };
};

/** 归一化在线测试诊断结果。 */
export const normalizeWebhookTestResult = (
  raw: Partial<TestWebhookChannelResponse> & { latency_ms?: number | string }
): TestWebhookChannelResponse => ({
  ok: Boolean(raw.ok),
  latency_ms: Math.max(0, normalizeInt(raw.latency_ms)),
  summary: typeof raw.summary === 'string' ? raw.summary : '',
  tested_at: typeof raw.tested_at === 'string' ? raw.tested_at : '',
});

/** 校验 Webhook URL 是否为合法 http/https 地址（不含空白或控制字符）。 */
export const isValidWebhookUrl = (raw: string): boolean => {
  const trimmed = raw.trim();
  if (!trimmed || /[\s\u0000-\u001f\u007f]/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      Boolean(parsed.hostname)
    );
  } catch {
    return false;
  }
};

/** 校验自定义请求头 JSON（留空或掩码表示保留原值；否则须为扁平字符串键值对象）。 */
export const isValidCustomHeadersJson = (raw: string): boolean => {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === WEBHOOK_SECRET_MASK) return true;
  try {
    const parsed: object | null = JSON.parse(trimmed);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false;
    return Object.entries(parsed).every(
      ([key, value]) => key.trim().length > 0 && typeof value === 'string'
    );
  } catch {
    return false;
  }
};

/** 判断敏感输入是否为“留空或掩码保留原值”。 */
export const isMaskedOrEmptySecret = (raw: string): boolean => {
  const trimmed = raw.trim();
  return trimmed === '' || trimmed === WEBHOOK_SECRET_MASK;
};

/** 构造 strict JSON 保存载荷：编辑态留空或 ****** 时省略敏感字段，避免覆盖原密文。 */
export const buildWebhookSavePayload = (
  form: WebhookEditorFormState,
  editingId: string,
  lockVersion: number
): SaveWebhookChannelPayload => {
  const payload: SaveWebhookChannelPayload = {
    name: form.name.trim(),
    driver: form.driver,
    event_codes: [...new Set(form.event_codes.filter(code => code.trim().length > 0))],
    status: form.status === WEBHOOK_STATUS_DISABLED ? WEBHOOK_STATUS_DISABLED : WEBHOOK_STATUS_ENABLED,
    lock_version: normalizeInt(lockVersion),
  };
  if (editingId) {
    payload.id = String(editingId);
  }
  const url = form.endpoint_url.trim();
  if (url && url !== WEBHOOK_SECRET_MASK) {
    payload.endpoint_url = url;
  }
  const secret = form.signing_secret.trim();
  if (secret && secret !== WEBHOOK_SECRET_MASK) {
    payload.signing_secret = secret;
  }
  const headers = form.custom_headers.trim();
  if (headers && headers !== WEBHOOK_SECRET_MASK) {
    payload.custom_headers = headers;
  }
  return payload;
};

/** 查询当前租户 Webhook / IM 机器人通道列表（脱敏视图）。 */
export const listWebhookChannels = async (
  params: ListWebhookChannelsQuery = {},
  options: WebhookRequestOptions = {}
): Promise<WebhookChannel[]> => {
  const query: Record<string, string | number> = {};
  if (params.driver) query.driver = params.driver;
  if (params.status === WEBHOOK_STATUS_ENABLED || params.status === WEBHOOK_STATUS_DISABLED) {
    query.status = params.status;
  }
  const res = await request<{ data: ListWebhookChannelsResponse }>({
    url: '/blade-notif/webhook/list',
    method: 'get',
    params: query,
    signal: options.signal,
    meta: options.silentError ? { silentError: true } : undefined,
  });
  const records = res.data?.data?.records;
  return Array.isArray(records) ? records.map(normalizeWebhookChannel) : [];
};

/** 新增或编辑 Webhook 通道（敏感字段只写不回显）。 */
export const saveWebhookChannel = async (
  payload: SaveWebhookChannelPayload,
  options: WebhookRequestOptions = {}
): Promise<WebhookChannel> => {
  const body: SaveWebhookChannelPayload = {
    name: payload.name.trim(),
    driver: payload.driver,
    event_codes: payload.event_codes,
    status: payload.status,
    lock_version: normalizeInt(payload.lock_version),
  };
  if (payload.id) body.id = String(payload.id);
  if (payload.endpoint_url !== undefined && !isMaskedOrEmptySecret(payload.endpoint_url)) {
    body.endpoint_url = payload.endpoint_url.trim();
  }
  if (payload.signing_secret !== undefined && !isMaskedOrEmptySecret(payload.signing_secret)) {
    body.signing_secret = payload.signing_secret.trim();
  }
  if (payload.custom_headers !== undefined && !isMaskedOrEmptySecret(payload.custom_headers)) {
    body.custom_headers = payload.custom_headers.trim();
  }
  const res = await request<{ data: WebhookChannel }>({
    url: '/blade-notif/webhook/save',
    method: 'post',
    data: body,
    signal: options.signal,
    meta: options.silentError ? { silentError: true } : undefined,
  });
  return normalizeWebhookChannel(res.data.data);
};

/** 逻辑删除指定 Webhook 通道。 */
export const deleteWebhookChannel = async (
  payload: DeleteWebhookChannelPayload,
  options: WebhookRequestOptions = {}
): Promise<DeleteWebhookChannelResponse> => {
  const res = await request<{ data: DeleteWebhookChannelResponse }>({
    url: '/blade-notif/webhook/delete',
    method: 'post',
    data: {
      id: String(payload.id),
      lock_version: normalizeInt(payload.lock_version),
    },
    signal: options.signal,
    meta: options.silentError ? { silentError: true } : undefined,
  });
  return {
    id: String(res.data?.data?.id ?? payload.id),
    deleted: Boolean(res.data?.data?.deleted),
  };
};

/** 执行指定 Webhook 通道连通性在线诊断。 */
export const testWebhookChannel = async (
  id: string,
  options: WebhookRequestOptions = {}
): Promise<TestWebhookChannelResponse> => {
  const res = await request<{ data: TestWebhookChannelResponse }>({
    url: '/blade-notif/webhook/test',
    method: 'post',
    data: {
      id: String(id),
    },
    signal: options.signal,
    meta: options.silentError ? { silentError: true } : undefined,
  });
  return normalizeWebhookTestResult(res.data?.data ?? {});
};
