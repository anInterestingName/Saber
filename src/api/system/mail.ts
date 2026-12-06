import request from '@/axios';
import type { BladeResponse } from '@/types/option';

/** 邮件配置中心精确权限标识，对齐迁移 000024 与 mail.proto 契约。 */
export const MAIL_PERMISSIONS = {
  view: 'system:mail:view',
  channelEdit: 'system:mail:channel:edit',
  templateEdit: 'system:mail:template:edit',
  test: 'system:mail:test',
  logView: 'system:mail:log:view',
} as const;

/** 邮件配置中心稳定业务错误码，对齐 pkg/xerr/mail.go (48401..48413)。 */
export const MAIL_ERROR_CODES = {
  unavailable: 48401,
  channelNotFound: 48402,
  channelConflict: 48403,
  channelDeleteForbidden: 48404,
  credentialRequired: 48405,
  keyringUnavailable: 48406,
  ssrfBlocked: 48407,
  templateNotFound: 48408,
  templateInvalid: 48409,
  templateConflict: 48410,
  headerInjection: 48411,
  testRateLimited: 48412,
  deliveryFailed: 48413,
} as const;

/** 编辑通道时表示保持原加密凭据不变的只写掩码占位值。 */
export const MAIL_SECRET_MASK = '******';

export type MailProvider = 'SMTP' | 'RESEND_API';
export type MailSecurityMode = 'STARTTLS' | 'IMPLICIT_TLS' | 'HTTPS';
export type MailChannelMode = 'INHERIT_PLATFORM' | 'CUSTOM' | 'DISABLED';
export type MailEffectiveSource =
  | 'CUSTOM'
  | 'INHERIT_PLATFORM'
  | 'ENV_FALLBACK'
  | 'DISABLED'
  | 'UNCONFIGURED';
export type MailFormat = 'HTML' | 'TEXT';
export type MailEditMode = 'STRUCTURED' | 'CUSTOM_HTML';
export type MailLocale = 'zh-CN' | 'en-US';
export type MailSceneCode =
  | 'auth.login_code'
  | 'auth.register_code'
  | 'auth.bind_email_code'
  | 'auth.reset_password_code'
  | 'system.test_mail';
export type MailPresetCode =
  | 'resend'
  | 'qq_exmail'
  | 'aliyun_dm'
  | 'netease_qiye'
  | 'aws_ses'
  | 'resend_api'
  | 'custom';
export type MailSendStatus = 'SENT' | 'FAILED';
export type MailDiagnosticStage = 'CREDENTIAL' | 'NETWORK_TLS' | 'AUTH' | 'TEST_DELIVERY';
export type MailDiagnosticStepStatus = 'PASSED' | 'FAILED' | 'SKIPPED';

/** 网关 JSON_STRICT 模式对普通 int64 并发版本号同时兼容数字与十进制字符串。 */
export type MailRevisionInput = string | number;

export interface MailRequestOptions {
  silentError?: boolean;
  signal?: AbortSignal;
  timeout?: number;
}

/** 内置主流邮件服务商预设元信息。 */
export interface MailProviderPreset {
  code: MailPresetCode | string;
  label: string;
  provider: MailProvider;
  host: string;
  port: number;
  securityMode: MailSecurityMode;
  hint: string;
}

/** 当前租户实际生效发信路径的只读安全摘要（永不含凭据）。 */
export interface MailEffectiveSummary {
  source: MailEffectiveSource;
  available: boolean;
  channelId: string;
  channelName: string;
  provider: MailProvider | '';
  host: string;
  port: number;
  securityMode: MailSecurityMode | '';
  fromAddress: string;
  fromName: string;
  readOnly: boolean;
  summary: string;
}

/** 当前租户邮件配置总览。 */
export interface MailOverview {
  tenantId: string;
  isPlatformTenant: boolean;
  channelMode: MailChannelMode;
  policyRevision: string;
  effectiveSource: MailEffectiveSource;
  ready: boolean;
  keyringReady: boolean;
  envFallbackConfigured: boolean;
  effectiveSummary?: MailEffectiveSummary;
  presets: MailProviderPreset[];
}

export interface UpdateMailPolicyRequest {
  channelMode: MailChannelMode;
  revision?: MailRevisionInput;
}

/** 脱敏后的发信通道视图（永不返回凭据密文或明文）。 */
export interface MailChannel {
  id: string;
  name: string;
  provider: MailProvider;
  preset: MailPresetCode | string;
  host: string;
  port: number;
  securityMode: MailSecurityMode;
  username: string;
  fromAddress: string;
  fromName: string;
  replyTo: string;
  remark: string;
  isActive: boolean;
  credentialConfigured: boolean;
  credentialVersion: string;
  lastTestedAt: string;
  lastTestOk?: boolean;
  lastTestSummary: string;
  revision: string;
  tenantId: string;
  createTime: string;
  updateTime: string;
}

export interface ListMailChannelsRequest {
  provider?: MailProvider | '';
}

export interface ListMailChannelsResponse {
  records: MailChannel[];
}

export interface SaveMailChannelRequest {
  id?: string;
  name: string;
  provider: MailProvider;
  preset?: MailPresetCode | string;
  host?: string;
  port?: number;
  securityMode?: MailSecurityMode;
  username?: string;
  /** 只写认证凭据：新增必填，编辑留空或传 "******" 保留原密文。 */
  secret?: string;
  fromAddress: string;
  fromName?: string;
  replyTo?: string;
  remark?: string;
  revision?: MailRevisionInput;
}

export interface MailChannelActionRequest {
  id: string;
  revision: MailRevisionInput;
}

export interface DeleteMailChannelRequest {
  id: string;
  revision: MailRevisionInput;
}

export interface DeleteMailChannelResponse {
  id: string;
  deleted: boolean;
}

export interface DiagnoseMailChannelRequest {
  channelId?: string;
  testRecipient?: string;
  locale?: MailLocale | '';
  sceneCode?: MailSceneCode | '';
}

export interface MailDiagnosticStep {
  stage: MailDiagnosticStage;
  status: MailDiagnosticStepStatus;
  errorCode: string;
  message: string;
  suggestion: string;
  latencyMs: number;
}

export interface DiagnoseMailChannelResponse {
  channelId: string;
  channelName: string;
  provider: MailProvider | '';
  ok: boolean;
  failedStage: MailDiagnosticStage | '';
  summary: string;
  providerMessageId: string;
  totalLatencyMs: number;
  testedAt: string;
  steps: MailDiagnosticStep[];
}

/** 当前租户生效的全局邮件品牌外观配置。 */
export interface MailBrandProfile {
  channelMode: MailChannelMode;
  brandName: string;
  logoUrl: string;
  primaryColor: string;
  defaultFromName: string;
  footerText: string;
  supportEmail: string;
  supportUrl: string;
  revision: string;
  isCustomized: boolean;
  updateTime: string;
}

export interface SaveMailBrandProfileRequest {
  brandName: string;
  logoUrl?: string;
  primaryColor: string;
  defaultFromName?: string;
  footerText?: string;
  supportEmail?: string;
  supportUrl?: string;
  revision?: MailRevisionInput;
}

/** 结构化模板编辑模式的可视化文案字段。 */
export interface MailTemplateStructured {
  heading: string;
  intro: string;
  highlightLabel: string;
  bodyNote: string;
  securityNotice: string;
}

/** 单个场景允许使用的模板变量元信息。 */
export interface MailTemplateVariable {
  name: string;
  label: string;
  required: boolean;
  example: string;
}

/** 单个「场景 × 语言」生效模板视图（合并系统默认与租户覆盖）。 */
export interface MailTemplate {
  id: string;
  sceneCode: MailSceneCode | string;
  sceneName: string;
  locale: MailLocale;
  format: MailFormat;
  editMode: MailEditMode;
  subject: string;
  structured?: MailTemplateStructured;
  customHtml: string;
  customText: string;
  isCustomized: boolean;
  revision: string;
  updateTime: string;
  variables: MailTemplateVariable[];
}

export interface ListMailTemplatesRequest {
  sceneCode?: MailSceneCode | '';
  locale?: MailLocale | '';
}

export interface ListMailTemplatesResponse {
  records: MailTemplate[];
}

export interface SaveMailTemplateRequest {
  sceneCode: MailSceneCode | string;
  locale: MailLocale;
  format: MailFormat;
  editMode: MailEditMode;
  subject: string;
  structured?: MailTemplateStructured;
  customHtml?: string;
  customText?: string;
  revision?: MailRevisionInput;
}

export interface PreviewMailTemplateRequest {
  sceneCode: MailSceneCode | string;
  locale: MailLocale;
  format: MailFormat;
  editMode: MailEditMode;
  subject: string;
  structured?: MailTemplateStructured;
  customHtml?: string;
  customText?: string;
  variables?: Record<string, string>;
}

export interface PreviewMailTemplateResponse {
  subject: string;
  htmlBody: string;
  textBody: string;
  format: MailFormat;
  missingRequiredVariables: string[];
  unknownVariables: string[];
}

export interface ResetMailTemplateRequest {
  sceneCode: MailSceneCode | string;
  locale: MailLocale;
  revision?: MailRevisionInput;
}

/** 脱敏后的邮件投递日志记录（严禁包含验证码明文或敏感正文）。 */
export interface MailDeliveryLog {
  id: string;
  channelId: string;
  channelName: string;
  provider: MailProvider | '';
  sceneCode: MailSceneCode | string;
  locale: MailLocale | '';
  format: MailFormat | '';
  recipientMasked: string;
  subjectPreview: string;
  sendStatus: MailSendStatus;
  errorStage: string;
  errorCode: string;
  errorMessage: string;
  providerMessageId: string;
  latencyMs: number;
  traceId: string;
  tenantId: string;
  createTime: string;
}

export interface MailDeliveryLogQuery {
  sceneCode?: MailSceneCode | '';
  sendStatus?: MailSendStatus | '';
  recipientKeyword?: string;
  startTime?: string;
  endTime?: string;
}

export interface ListMailDeliveryLogsRequest extends MailDeliveryLogQuery {
  current?: number;
  size?: number;
}

export interface ListMailDeliveryLogsResponse {
  records: MailDeliveryLog[];
  total: string;
  current: number;
  size: number;
}

const base = '/blade-system/mail';
const DEFAULT_DIAGNOSE_TIMEOUT_MS = 35000;

const buildRequestConfig = (options?: MailRequestOptions) => ({
  ...(options?.signal ? { signal: options.signal } : {}),
  ...(options?.timeout !== undefined ? { timeout: options.timeout } : {}),
  ...(options?.silentError ? { meta: { silentError: true } } : {}),
});

const normalizeStructuredPayload = (
  structured: MailTemplateStructured
): MailTemplateStructured => ({
  heading: structured.heading ?? '',
  intro: structured.intro ?? '',
  highlightLabel: structured.highlightLabel ?? '',
  bodyNote: structured.bodyNote ?? '',
  securityNotice: structured.securityNotice ?? '',
});

/** 查询当前租户邮件发信策略、生效摘要、密钥环状态及内置预设清单。 */
export const getMailOverview = async (options?: MailRequestOptions): Promise<MailOverview> =>
  (
    await request<BladeResponse<MailOverview>>({
      url: `${base}/overview`,
      method: 'get',
      ...buildRequestConfig(options),
    })
  ).data.data;

/** 更新当前租户邮件发信策略（INHERIT_PLATFORM / CUSTOM / DISABLED）。 */
export const updateMailPolicy = async (
  data: UpdateMailPolicyRequest,
  options?: MailRequestOptions
): Promise<MailOverview> =>
  (
    await request<BladeResponse<MailOverview>>({
      url: `${base}/policy/save`,
      method: 'post',
      data: {
        channelMode: data.channelMode,
        ...(data.revision !== undefined ? { revision: data.revision } : {}),
      },
      ...buildRequestConfig(options),
    })
  ).data.data;

/** 查询当前租户脱敏后的发信通道列表（永不返回凭据密文或明文）。 */
export const listMailChannels = async (
  query: ListMailChannelsRequest = {},
  options?: MailRequestOptions
): Promise<ListMailChannelsResponse> =>
  (
    await request<BladeResponse<ListMailChannelsResponse>>({
      url: `${base}/channels/list`,
      method: 'get',
      params: query.provider ? { provider: query.provider } : undefined,
      ...buildRequestConfig(options),
    })
  ).data.data;

/** 新增或编辑发信通道并加密保存凭据（JSON_STRICT 严格对齐 camelCase 字段）。 */
export const saveMailChannel = async (
  data: SaveMailChannelRequest,
  options?: MailRequestOptions
): Promise<MailChannel> => {
  const trimmedId = data.id?.trim();
  const payload: SaveMailChannelRequest = {
    ...(trimmedId && trimmedId !== '0' ? { id: trimmedId } : {}),
    name: data.name,
    provider: data.provider,
    ...(data.preset !== undefined ? { preset: data.preset } : {}),
    ...(data.host !== undefined ? { host: data.host } : {}),
    ...(data.port !== undefined ? { port: Math.trunc(data.port) } : {}),
    ...(data.securityMode !== undefined ? { securityMode: data.securityMode } : {}),
    ...(data.username !== undefined ? { username: data.username } : {}),
    ...(data.secret !== undefined ? { secret: data.secret } : {}),
    fromAddress: data.fromAddress,
    ...(data.fromName !== undefined ? { fromName: data.fromName } : {}),
    ...(data.replyTo !== undefined ? { replyTo: data.replyTo } : {}),
    ...(data.remark !== undefined ? { remark: data.remark } : {}),
    ...(data.revision !== undefined ? { revision: data.revision } : {}),
  };
  return (
    await request<BladeResponse<MailChannel>>({
      url: `${base}/channel/save`,
      method: 'post',
      data: payload,
      ...buildRequestConfig(options),
    })
  ).data.data;
};

/** 在事务内排他启用指定发信通道并停用同租户其他活跃通道。 */
export const activateMailChannel = async (
  data: MailChannelActionRequest,
  options?: MailRequestOptions
): Promise<MailChannel> =>
  (
    await request<BladeResponse<MailChannel>>({
      url: `${base}/channel/activate`,
      method: 'post',
      data: {
        id: data.id,
        revision: data.revision,
      },
      ...buildRequestConfig(options),
    })
  ).data.data;

/** 停用当前活跃的发信通道。 */
export const deactivateMailChannel = async (
  data: MailChannelActionRequest,
  options?: MailRequestOptions
): Promise<MailChannel> =>
  (
    await request<BladeResponse<MailChannel>>({
      url: `${base}/channel/deactivate`,
      method: 'post',
      data: {
        id: data.id,
        revision: data.revision,
      },
      ...buildRequestConfig(options),
    })
  ).data.data;

/** 逻辑删除非活跃发信通道并清理其加密凭据。 */
export const deleteMailChannel = async (
  data: DeleteMailChannelRequest,
  options?: MailRequestOptions
): Promise<DeleteMailChannelResponse> =>
  (
    await request<BladeResponse<DeleteMailChannelResponse>>({
      url: `${base}/channel/delete`,
      method: 'post',
      data: {
        id: data.id,
        revision: data.revision,
      },
      ...buildRequestConfig(options),
    })
  ).data.data;

/** 执行四段连通性诊断与可选测试发信（默认超时 35s，覆盖后端 30s RPC 超时窗口）。 */
export const diagnoseMailChannel = async (
  data: DiagnoseMailChannelRequest = {},
  options?: MailRequestOptions
): Promise<DiagnoseMailChannelResponse> => {
  const trimmedChannelId = data.channelId?.trim();
  const trimmedRecipient = data.testRecipient?.trim();
  const payload: DiagnoseMailChannelRequest = {
    ...(trimmedChannelId && trimmedChannelId !== '0' ? { channelId: trimmedChannelId } : {}),
    ...(trimmedRecipient ? { testRecipient: trimmedRecipient } : {}),
    ...(data.locale ? { locale: data.locale } : {}),
    ...(data.sceneCode ? { sceneCode: data.sceneCode } : {}),
  };
  return (
    await request<BladeResponse<DiagnoseMailChannelResponse>>({
      url: `${base}/channel/diagnose`,
      method: 'post',
      data: payload,
      ...buildRequestConfig({
        ...options,
        timeout: options?.timeout ?? DEFAULT_DIAGNOSE_TIMEOUT_MS,
      }),
    })
  ).data.data;
};

/** 查询当前租户全局邮件品牌外观配置。 */
export const getMailBrandProfile = async (
  options?: MailRequestOptions
): Promise<MailBrandProfile> =>
  (
    await request<BladeResponse<MailBrandProfile>>({
      url: `${base}/brand/detail`,
      method: 'get',
      ...buildRequestConfig(options),
    })
  ).data.data;

/** 保存当前租户全局邮件品牌外观配置。 */
export const saveMailBrandProfile = async (
  data: SaveMailBrandProfileRequest,
  options?: MailRequestOptions
): Promise<MailBrandProfile> => {
  const payload: SaveMailBrandProfileRequest = {
    brandName: data.brandName,
    ...(data.logoUrl !== undefined ? { logoUrl: data.logoUrl } : {}),
    primaryColor: data.primaryColor,
    ...(data.defaultFromName !== undefined ? { defaultFromName: data.defaultFromName } : {}),
    ...(data.footerText !== undefined ? { footerText: data.footerText } : {}),
    ...(data.supportEmail !== undefined ? { supportEmail: data.supportEmail } : {}),
    ...(data.supportUrl !== undefined ? { supportUrl: data.supportUrl } : {}),
    ...(data.revision !== undefined ? { revision: data.revision } : {}),
  };
  return (
    await request<BladeResponse<MailBrandProfile>>({
      url: `${base}/brand/save`,
      method: 'post',
      data: payload,
      ...buildRequestConfig(options),
    })
  ).data.data;
};

/** 查询全部内置场景与语言的生效邮件模板列表。 */
export const listMailTemplates = async (
  query: ListMailTemplatesRequest = {},
  options?: MailRequestOptions
): Promise<ListMailTemplatesResponse> => {
  const params: ListMailTemplatesRequest = {
    ...(query.sceneCode ? { sceneCode: query.sceneCode } : {}),
    ...(query.locale ? { locale: query.locale } : {}),
  };
  return (
    await request<BladeResponse<ListMailTemplatesResponse>>({
      url: `${base}/templates/list`,
      method: 'get',
      params: Object.keys(params).length > 0 ? params : undefined,
      ...buildRequestConfig(options),
    })
  ).data.data;
};

/** 保存当前租户指定场景与语言的自定义邮件模板。 */
export const saveMailTemplate = async (
  data: SaveMailTemplateRequest,
  options?: MailRequestOptions
): Promise<MailTemplate> => {
  const payload: SaveMailTemplateRequest = {
    sceneCode: data.sceneCode,
    locale: data.locale,
    format: data.format,
    editMode: data.editMode,
    subject: data.subject,
    ...(data.structured !== undefined
      ? { structured: normalizeStructuredPayload(data.structured) }
      : {}),
    ...(data.customHtml !== undefined ? { customHtml: data.customHtml } : {}),
    ...(data.customText !== undefined ? { customText: data.customText } : {}),
    ...(data.revision !== undefined ? { revision: data.revision } : {}),
  };
  return (
    await request<BladeResponse<MailTemplate>>({
      url: `${base}/template/save`,
      method: 'post',
      data: payload,
      ...buildRequestConfig(options),
    })
  ).data.data;
};

/** 实时渲染并清洗未保存的邮件模板草稿预览。 */
export const previewMailTemplate = async (
  data: PreviewMailTemplateRequest,
  options?: MailRequestOptions
): Promise<PreviewMailTemplateResponse> => {
  const payload: PreviewMailTemplateRequest = {
    sceneCode: data.sceneCode,
    locale: data.locale,
    format: data.format,
    editMode: data.editMode,
    subject: data.subject,
    ...(data.structured !== undefined
      ? { structured: normalizeStructuredPayload(data.structured) }
      : {}),
    ...(data.customHtml !== undefined ? { customHtml: data.customHtml } : {}),
    ...(data.customText !== undefined ? { customText: data.customText } : {}),
    ...(data.variables !== undefined ? { variables: data.variables } : {}),
  };
  return (
    await request<BladeResponse<PreviewMailTemplateResponse>>({
      url: `${base}/template/preview`,
      method: 'post',
      data: payload,
      ...buildRequestConfig(options),
    })
  ).data.data;
};

/** 清除租户覆盖记录并恢复指定场景与语言模板为系统默认。 */
export const resetMailTemplate = async (
  data: ResetMailTemplateRequest,
  options?: MailRequestOptions
): Promise<MailTemplate> =>
  (
    await request<BladeResponse<MailTemplate>>({
      url: `${base}/template/reset`,
      method: 'post',
      data: {
        sceneCode: data.sceneCode,
        locale: data.locale,
        ...(data.revision !== undefined ? { revision: data.revision } : {}),
      },
      ...buildRequestConfig(options),
    })
  ).data.data;

/** 分页查询当前租户脱敏邮件发送记录。 */
export const listMailDeliveryLogs = async (
  current: number,
  size: number,
  query: MailDeliveryLogQuery = {},
  options?: MailRequestOptions
): Promise<ListMailDeliveryLogsResponse> => {
  const params: ListMailDeliveryLogsRequest = {
    current,
    size,
    ...(query.sceneCode ? { sceneCode: query.sceneCode } : {}),
    ...(query.sendStatus ? { sendStatus: query.sendStatus } : {}),
    ...(query.recipientKeyword?.trim()
      ? { recipientKeyword: query.recipientKeyword.trim() }
      : {}),
    ...(query.startTime?.trim() ? { startTime: query.startTime.trim() } : {}),
    ...(query.endTime?.trim() ? { endTime: query.endTime.trim() } : {}),
  };
  return (
    await request<BladeResponse<ListMailDeliveryLogsResponse>>({
      url: `${base}/logs/list`,
      method: 'get',
      params,
      ...buildRequestConfig(options),
    })
  ).data.data;
};
