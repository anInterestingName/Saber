import request from '@/axios';
import type {
  RuntimeSetting,
  RuntimeSettingUpdate,
  SettingReadMode,
} from '@/api/runtimeSettings';
import type { BladeResponse } from '@/types/option';
import type {
  ContentWidthMode,
  LayoutMode,
  SidebarThemeMode,
  ThemeMode,
} from '@/types/setting';

export type { RuntimeSetting, RuntimeSettingUpdate, SettingReadMode };

/** 系统设置中心精确权限标识，对齐迁移 000033 与 settings.proto 契约。 */
export const SETTINGS_CENTER_PERMISSIONS = {
  generalView: 'system:settings:general:view',
  generalEdit: 'system:settings:general:edit',
  securityView: 'system:settings:security:view',
  securityEdit: 'system:settings:security:edit',
  legalView: 'system:settings:legal:view',
  legalEdit: 'system:settings:legal:edit',
  authView: 'auth:settings:view',
  authEdit: 'auth:settings:edit',
  commerceView: 'commerce:settings:view',
  commerceEdit: 'commerce:settings:edit',
  paymentView: 'commerce:payment:settings:view',
  paymentEdit: 'commerce:payment:settings:edit',
  promoView: 'commerce:promo:view',
  promoEdit: 'commerce:promo:edit',
  vpnView: 'vpn:settings:view',
  vpnEdit: 'vpn:settings:edit',
} as const;

/** 系统设置中心稳定业务错误码，对齐 pkg/xerr/settings.go (48301..48312)。 */
export const SETTINGS_CENTER_ERROR_CODES = {
  invalidData: 48301,
  conflict: 48302,
  unavailable: 48303,
  vpnOperatorGrantDisabled: 48304,
  vpnSubscriptionLinkDisabled: 48305,
  vpnAccountManualWriteDisabled: 48306,
  docNotFound: 48307,
  docInvalid: 48308,
  docConflict: 48309,
  authRegisterDisabled: 48310,
  authPasswordResetDisabled: 48311,
  authRememberLoginDisabled: 48312,
} as const;

/** 安全认证数值策略硬边界，与后端 System/Auth 双重校验保持一致。 */
export const AUTH_SECURITY_BOUNDS = {
  maxLoginAttempts: { min: 3, max: 20, default: 5 },
  lockDurationMinutes: { min: 5, max: 120, default: 15 },
  passwordMinLength: { min: 8, max: 32, default: 8 },
} as const;

export const FEATURE_SETTING_DOMAINS = ['auth', 'commerce', 'vpn'] as const;
export type FeatureSettingDomain = (typeof FEATURE_SETTING_DOMAINS)[number];
export type FeatureSettingSource = 'default' | 'tenant';

export const SETTING_DOC_GROUPS = ['general', 'legal', 'auth_security'] as const;
export type SettingDocGroup = (typeof SETTING_DOC_GROUPS)[number];

/** 功能开关聚合项：按用户实时 RBAC 权限裁剪返回。 */
export interface FeatureSettingItem extends RuntimeSetting {
  domain: FeatureSettingDomain;
  highRiskClose: boolean;
  canEdit: boolean;
}

export type UpdateFeatureSettingPayload = RuntimeSettingUpdate;

/** 单个开关更新响应：兼容 UpdateManagedSetting 返回基础或扩展元数据。 */
export interface UpdatedFeatureSetting extends RuntimeSetting {
  domain?: FeatureSettingDomain;
  highRiskClose?: boolean;
  canEdit?: boolean;
}

/** 租户通用设置中的默认外观与布局配置。 */
export interface TenantAppearanceSetting {
  theme: ThemeMode;
  colorPrimary: string;
  sidebarTheme: SidebarThemeMode;
  layout: LayoutMode;
  contentWidth: ContentWidthMode;
  tag: boolean;
  collapse: boolean;
  search: boolean;
}

/** 结构化设置文档：通用设置（general）。 */
export interface GeneralSettingDoc {
  siteName: string;
  loginHeadline: string;
  loginSubtitle: string;
  logoUrl: string;
  supportEmail: string;
  copyright: string;
  icpNumber: string;
  icpUrl: string;
  appearance: TenantAppearanceSetting;
}

export type LegalDocumentMode = 'markdown' | 'url';

/** 单份法律协议文档配置（服务协议 / 隐私政策）。 */
export interface LegalDocumentItem {
  mode: LegalDocumentMode;
  title: string;
  version: string;
  url: string;
  content: string;
}

/** 结构化设置文档：登录条款（legal）。 */
export interface LegalSettingDoc {
  showLinks: boolean;
  requireCheckboxOnRegister: boolean;
  showLoginImplicitNotice: boolean;
  terms: LegalDocumentItem;
  privacy: LegalDocumentItem;
}

/** 结构化设置文档：安全认证数值策略（auth_security）。 */
export interface AuthSecuritySettingDoc {
  maxLoginAttempts: number;
  lockDurationMinutes: number;
  passwordMinLength: number;
}

/** 设置文档组键到强类型载荷的静态映射。 */
export interface SettingDocMap {
  general: GeneralSettingDoc;
  legal: LegalSettingDoc;
  auth_security: AuthSecuritySettingDoc;
}

/** 管理端读取/保存结构化设置文档的统一封装记录。 */
export interface SettingDocRecord<G extends SettingDocGroup = SettingDocGroup> {
  group: G;
  payload: SettingDocMap[G];
  source: FeatureSettingSource;
  version: number;
  updatedAt: string;
  updatedBy: string;
  cacheMaxAgeSeconds: number;
}

/** 管理端更新结构化设置文档请求体（乐观并发版本锁）。 */
export interface UpdateSettingDocPayload<G extends SettingDocGroup = SettingDocGroup> {
  expectedVersion: number;
  payload: SettingDocMap[G];
}

/** 匿名公开站点配置中携带的文档版本摘要。 */
export interface PublicSiteDocVersions {
  general: number;
  legal: number;
}

/** 匿名公开站点配置白名单响应（GET /blade-system/public/site-config）。 */
export interface PublicSiteConfig {
  tenantId?: string;
  siteName: string;
  loginHeadline: string;
  loginSubtitle: string;
  logoUrl: string;
  supportEmail: string;
  copyright: string;
  icpNumber: string;
  icpUrl: string;
  appearance: TenantAppearanceSetting;
  legal: LegalSettingDoc;
  docVersions: PublicSiteDocVersions;
}

export interface SettingRequestOptions {
  signal?: AbortSignal;
}

export interface FeatureSettingsReadOptions extends SettingRequestOptions {
  domain?: FeatureSettingDomain;
}

export interface SettingDocReadOptions extends SettingRequestOptions {
  mode?: SettingReadMode;
}

interface FeatureSettingsListEnvelope {
  items?: FeatureSettingItem[];
  records?: FeatureSettingItem[];
}

type FeatureSettingsListData = FeatureSettingItem[] | FeatureSettingsListEnvelope;

type NumericVersionLike = number | string | undefined;

interface RawFeatureSettingItem extends Omit<FeatureSettingItem, 'version'> {
  version: NumericVersionLike;
}

interface RawUpdatedFeatureSetting extends Omit<UpdatedFeatureSetting, 'version'> {
  version: NumericVersionLike;
}

interface RawSettingDocRecord<G extends SettingDocGroup> {
  group?: G;
  source?: string;
  version?: NumericVersionLike;
  updatedAt?: string;
  updatedBy?: string | number;
  cacheMaxAgeSeconds?: number | string;
  general?: GeneralSettingDoc;
  legal?: LegalSettingDoc;
  authSecurity?: AuthSecuritySettingDoc;
  payload?: SettingDocMap[G];
}

interface RawPublicSiteDocVersions {
  general?: NumericVersionLike;
  legal?: NumericVersionLike;
}

interface RawPublicSiteConfig extends Omit<PublicSiteConfig, 'docVersions'> {
  docVersions?: RawPublicSiteDocVersions;
}

type UpdateSettingDocWireBody =
  | { expectedVersion: number; general: GeneralSettingDoc }
  | { expectedVersion: number; legal: LegalSettingDoc }
  | { expectedVersion: number; authSecurity: AuthSecuritySettingDoc };

const FEATURES_BASE = '/blade-settings/features';
const SETTING_DOC_BASE = '/blade-settings/doc';
const PUBLIC_SITE_CONFIG_URL = '/blade-system/public/site-config';

const toVersionNumber = (value: NumericVersionLike): number => {
  const num = typeof value === 'number' ? value : Number(value ?? 0);
  return Number.isFinite(num) && num >= 0 ? Math.trunc(num) : 0;
};

const toNonNegativeInt = (value: NumericVersionLike): number => {
  const num = typeof value === 'number' ? value : Number(value ?? 0);
  return Number.isFinite(num) && num >= 0 ? Math.trunc(num) : 0;
};

const buildUpdateSettingDocWireBody = <G extends SettingDocGroup>(
  group: G,
  expectedVersion: number,
  payload: SettingDocMap[G]
): UpdateSettingDocWireBody => {
  if (group === 'general') {
    return { expectedVersion, general: payload as GeneralSettingDoc };
  }
  if (group === 'legal') {
    return { expectedVersion, legal: payload as LegalSettingDoc };
  }
  return { expectedVersion, authSecurity: payload as AuthSecuritySettingDoc };
};

const extractSettingDocPayload = <G extends SettingDocGroup>(
  group: G,
  record: RawSettingDocRecord<G>
): SettingDocMap[G] => {
  if (group === 'general' && record.general !== undefined) {
    return record.general as SettingDocMap[G];
  }
  if (group === 'legal' && record.legal !== undefined) {
    return record.legal as SettingDocMap[G];
  }
  if (group === 'auth_security' && record.authSecurity !== undefined) {
    return record.authSecurity as SettingDocMap[G];
  }
  return record.payload as SettingDocMap[G];
};

const normalizeFeatureItem = (item: RawFeatureSettingItem): FeatureSettingItem => ({
  ...item,
  version: toVersionNumber(item.version),
  updatedAt: item.updatedAt ?? '',
  updatedBy: String(item.updatedBy ?? '0'),
  cacheMaxAgeSeconds: toNonNegativeInt(item.cacheMaxAgeSeconds),
  highRiskClose: Boolean(item.highRiskClose),
  canEdit: Boolean(item.canEdit),
});

const normalizeUpdatedFeatureItem = (item: RawUpdatedFeatureSetting): UpdatedFeatureSetting => ({
  ...item,
  version: toVersionNumber(item.version),
  updatedAt: item.updatedAt ?? '',
  updatedBy: String(item.updatedBy ?? '0'),
  cacheMaxAgeSeconds: toNonNegativeInt(item.cacheMaxAgeSeconds),
  ...(item.highRiskClose !== undefined ? { highRiskClose: Boolean(item.highRiskClose) } : {}),
  ...(item.canEdit !== undefined ? { canEdit: Boolean(item.canEdit) } : {}),
});

const normalizeSettingDocRecord = <G extends SettingDocGroup>(
  group: G,
  record: RawSettingDocRecord<G>
): SettingDocRecord<G> => ({
  group: record.group ?? group,
  payload: extractSettingDocPayload(group, record),
  source: record.source === 'tenant' ? 'tenant' : 'default',
  version: toVersionNumber(record.version),
  updatedAt: record.updatedAt ?? '',
  updatedBy: String(record.updatedBy ?? '0'),
  cacheMaxAgeSeconds: toNonNegativeInt(record.cacheMaxAgeSeconds),
});

const normalizePublicSiteConfigResponse = (raw: RawPublicSiteConfig): PublicSiteConfig => ({
  ...raw,
  docVersions: {
    general: toVersionNumber(raw.docVersions?.general),
    legal: toVersionNumber(raw.docVersions?.legal),
  },
});

/** 查询当前用户在当前租户下有权查看的全部业务域功能开关。 */
export const getFeatureSettings = async (
  mode: SettingReadMode = 'cached',
  options?: FeatureSettingsReadOptions
): Promise<FeatureSettingItem[]> => {
  const response = await request<BladeResponse<FeatureSettingsListData>>({
    url: FEATURES_BASE,
    method: 'get',
    params: {
      mode,
      ...(options?.domain ? { domain: options.domain } : {}),
    },
    signal: options?.signal,
    meta: { silentError: true },
  });
  const raw = response.data.data;
  const list: RawFeatureSettingItem[] = Array.isArray(raw)
    ? raw
    : Array.isArray(raw?.items)
    ? raw.items
    : Array.isArray(raw?.records)
    ? raw.records
    : [];
  return list.map(normalizeFeatureItem);
};

/** 带乐观版本锁提交单个功能开关更新（冲突返回 48302）。 */
export const updateFeatureSetting = async (
  data: UpdateFeatureSettingPayload,
  options?: SettingRequestOptions
): Promise<UpdatedFeatureSetting> => {
  const response = await request<BladeResponse<RawUpdatedFeatureSetting>>({
    url: `${FEATURES_BASE}/item`,
    method: 'post',
    data: {
      key: data.key,
      enabled: Boolean(data.enabled),
      expectedVersion: Math.max(0, Math.trunc(data.expectedVersion)),
    },
    signal: options?.signal,
    meta: { silentError: true },
  });
  return normalizeUpdatedFeatureItem(response.data.data);
};

/** 读取当前租户指定设置组的结构化文档（general / legal / auth_security）。 */
export const getSettingDoc = async <G extends SettingDocGroup>(
  group: G,
  options?: SettingDocReadOptions
): Promise<SettingDocRecord<G>> => {
  const response = await request<BladeResponse<RawSettingDocRecord<G>>>({
    url: `${SETTING_DOC_BASE}/${group}`,
    method: 'get',
    params: options?.mode ? { mode: options.mode } : undefined,
    signal: options?.signal,
    meta: { silentError: true },
  });
  return normalizeSettingDocRecord(group, response.data.data);
};

/** 带乐观版本锁保存指定设置组的结构化文档（越界返回 48308，冲突返回 48309）。 */
export const updateSettingDoc = async <G extends SettingDocGroup>(
  group: G,
  data: UpdateSettingDocPayload<G>,
  options?: SettingRequestOptions
): Promise<SettingDocRecord<G>> => {
  const expectedVersion = Math.max(0, Math.trunc(data.expectedVersion));
  const response = await request<BladeResponse<RawSettingDocRecord<G>>>({
    url: `${SETTING_DOC_BASE}/${group}`,
    method: 'post',
    data: buildUpdateSettingDocWireBody(group, expectedVersion, data.payload),
    signal: options?.signal,
    meta: { silentError: true },
  });
  return normalizeSettingDocRecord(group, response.data.data);
};

/** 匿名或已登录状态下读取指定租户的脱敏公开站点配置（品牌、默认外观与登录条款）。 */
export const getPublicSiteConfig = async (
  tenantId?: string,
  options?: SettingRequestOptions
): Promise<PublicSiteConfig> => {
  const trimmedTenantId = tenantId?.trim();
  const response = await request<BladeResponse<RawPublicSiteConfig>>({
    url: PUBLIC_SITE_CONFIG_URL,
    method: 'get',
    params: trimmedTenantId ? { tenantId: trimmedTenantId } : undefined,
    signal: options?.signal,
    meta: {
      isToken: false,
      skipRefresh: true,
      skipUnauthorized: true,
      silentError: true,
    },
  });
  return normalizePublicSiteConfigResponse(response.data.data);
};
