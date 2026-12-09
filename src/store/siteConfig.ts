import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import {
  getPublicSiteConfig,
  type LegalDocumentItem,
  type LegalDocumentMode,
  type LegalSettingDoc,
  type PublicSiteConfig,
  type PublicSiteDocVersions,
  type TenantAppearanceSetting,
} from '@/api/system/settingsCenter';
import website from '@/config/website';
import type {
  ContentWidthMode,
  LayoutMode,
  SidebarThemeMode,
  ThemeMode,
} from '@/types/setting';
import { getAuthSession } from '@/utils/session';
import { normalizePrimaryColor } from '@/utils/theme';

/** 持久化至 localStorage 的公开站点配置快照键名，用于首屏冷启动防 FOUC 闪烁。 */
export const SITE_CONFIG_SNAPSHOT_KEY = 'saber:site-config-snapshot';

const SNAPSHOT_SCHEMA_VERSION = 1;
const MAX_TENANT_ID_LENGTH = 12;

export interface SiteConfigSnapshot {
  schemaVersion: number;
  tenantId: string;
  savedAt: number;
  config: PublicSiteConfig;
}

export interface LoadSiteConfigOptions {
  force?: boolean;
  signal?: AbortSignal;
}

interface PartialLegalDocumentInput {
  mode?: string;
  title?: string;
  version?: string;
  url?: string;
  content?: string;
}

interface PartialLegalSettingInput {
  showLinks?: boolean;
  requireCheckboxOnRegister?: boolean;
  showLoginImplicitNotice?: boolean;
  terms?: PartialLegalDocumentInput | null;
  privacy?: PartialLegalDocumentInput | null;
}

interface PartialAppearanceInput {
  theme?: string;
  colorPrimary?: string;
  sidebarTheme?: string;
  layout?: string;
  contentWidth?: string;
  tag?: boolean;
  collapse?: boolean;
  search?: boolean;
}

interface PartialDocVersionsInput {
  general?: number | string;
  legal?: number | string;
}

export interface PartialPublicSiteConfigInput {
  tenantId?: string;
  siteName?: string;
  loginHeadline?: string;
  loginSubtitle?: string;
  logoUrl?: string;
  supportEmail?: string;
  copyright?: string;
  icpNumber?: string;
  icpUrl?: string;
  appearance?: PartialAppearanceInput | null;
  legal?: PartialLegalSettingInput | null;
  docVersions?: PartialDocVersionsInput | null;
}

interface StoredSnapshotEnvelope extends PartialPublicSiteConfigInput {
  schemaVersion?: number;
  savedAt?: number;
  config?: PartialPublicSiteConfigInput | null;
}

type PrimitiveOrObject = object | string | number | boolean | null | undefined;

const isPlainObject = (value: PrimitiveOrObject): value is object =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isThemeMode = (value: string | undefined): value is ThemeMode =>
  value === 'light' || value === 'dark' || value === 'system';

const isSidebarThemeMode = (value: string | undefined): value is SidebarThemeMode =>
  value === 'auto' || value === 'dark';

const isLayoutMode = (value: string | undefined): value is LayoutMode =>
  value === 'side' || value === 'top' || value === 'mix';

const isContentWidthMode = (value: string | undefined): value is ContentWidthMode =>
  value === 'fluid' || value === 'fixed';

const isLegalDocumentMode = (value: string | undefined): value is LegalDocumentMode =>
  value === 'markdown' || value === 'url';

const isLoopbackRuntimeHost = (): boolean => {
  if (typeof window === 'undefined' || !window.location) return false;
  const host = (window.location.hostname || '').trim().toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1';
};

/** 仅允许 http:// 或 https:// 且不含内嵌凭据的公开图片/备案链接，阻断 javascript:/data: 等协议。 */
export const isSafeHttpUrl = (raw?: string): boolean => {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      !parsed.username &&
      !parsed.password
    );
  } catch {
    return false;
  }
};

/** 外部协议链接强制使用 https://（本地回环开发环境允许 http://localhost 联调）。 */
export const isSafeLegalUrl = (
  raw?: string,
  allowLoopbackHttp = isLoopbackRuntimeHost()
): boolean => {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password) return false;
    if (parsed.protocol === 'https:') return true;
    if (allowLoopbackHttp && parsed.protocol === 'http:') {
      const host = parsed.hostname.toLowerCase();
      return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' || host === '::1';
    }
    return false;
  } catch {
    return false;
  }
};

const sanitizeString = (value: PrimitiveOrObject): string =>
  typeof value === 'string' ? value.trim() : '';

const sanitizeBodyText = (value: PrimitiveOrObject): string =>
  typeof value === 'string' ? value : '';

const sanitizeTenantId = (value?: string, fallback?: string): string => {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (trimmed && trimmed.length <= MAX_TENANT_ID_LENGTH) {
    return trimmed;
  }
  const fallbackTrimmed = typeof fallback === 'string' ? fallback.trim() : '';
  if (fallbackTrimmed && fallbackTrimmed.length <= MAX_TENANT_ID_LENGTH) {
    return fallbackTrimmed;
  }
  return website.defaultTenantId || '000000';
};

const sanitizeVersion = (value: number | string | undefined): number => {
  const num = typeof value === 'number' ? value : Number(value ?? 0);
  return Number.isFinite(num) && num >= 0 ? Math.trunc(num) : 0;
};

/** 生成与 website.setting 一致的静态兜底默认外观。 */
export const createDefaultAppearanceSetting = (): TenantAppearanceSetting => ({
  theme: isThemeMode(website.setting.theme) ? website.setting.theme : 'system',
  colorPrimary: normalizePrimaryColor(website.setting.colorPrimary),
  sidebarTheme: isSidebarThemeMode(website.setting.sidebarTheme)
    ? website.setting.sidebarTheme
    : 'auto',
  layout: isLayoutMode(website.setting.layout) ? website.setting.layout : 'mix',
  contentWidth: isContentWidthMode(website.setting.contentWidth)
    ? website.setting.contentWidth
    : 'fixed',
  tag: Boolean(website.setting.tag),
  collapse: Boolean(website.setting.collapse),
  search: Boolean(website.setting.search),
});

const createDefaultLegalDocument = (): LegalDocumentItem => ({
  mode: 'markdown',
  title: '',
  version: '',
  url: '',
  content: '',
});

/** 生成未配置条款时的安全静态兜底对象。 */
export const createDefaultLegalSettingDoc = (): LegalSettingDoc => ({
  showLinks: false,
  requireCheckboxOnRegister: false,
  showLoginImplicitNotice: false,
  terms: createDefaultLegalDocument(),
  privacy: createDefaultLegalDocument(),
});

/** 生成静态兜底公开站点配置（冷启动无快照或接口失败时使用）。 */
export const createDefaultPublicSiteConfig = (tenantId?: string): PublicSiteConfig => ({
  tenantId: sanitizeTenantId(tenantId),
  siteName: '',
  loginHeadline: '',
  loginSubtitle: '',
  logoUrl: '',
  supportEmail: '',
  copyright: '',
  icpNumber: '',
  icpUrl: '',
  appearance: createDefaultAppearanceSetting(),
  legal: createDefaultLegalSettingDoc(),
  docVersions: {
    general: 0,
    legal: 0,
  },
});

const normalizeAppearance = (input?: PartialAppearanceInput | null): TenantAppearanceSetting => {
  const fallback = createDefaultAppearanceSetting();
  if (!isPlainObject(input)) return fallback;
  return {
    theme: isThemeMode(input.theme) ? input.theme : fallback.theme,
    colorPrimary:
      typeof input.colorPrimary === 'string' && input.colorPrimary.trim()
        ? normalizePrimaryColor(input.colorPrimary)
        : fallback.colorPrimary,
    sidebarTheme: isSidebarThemeMode(input.sidebarTheme)
      ? input.sidebarTheme
      : fallback.sidebarTheme,
    layout: isLayoutMode(input.layout) ? input.layout : fallback.layout,
    contentWidth: isContentWidthMode(input.contentWidth)
      ? input.contentWidth
      : fallback.contentWidth,
    tag: typeof input.tag === 'boolean' ? input.tag : fallback.tag,
    collapse: typeof input.collapse === 'boolean' ? input.collapse : fallback.collapse,
    search: typeof input.search === 'boolean' ? input.search : fallback.search,
  };
};

const normalizeLegalDocument = (input?: PartialLegalDocumentInput | null): LegalDocumentItem => {
  const fallback = createDefaultLegalDocument();
  if (!isPlainObject(input)) return fallback;
  const rawUrl = sanitizeString(input.url);
  return {
    mode: isLegalDocumentMode(input.mode) ? input.mode : fallback.mode,
    title: sanitizeString(input.title),
    version: sanitizeString(input.version),
    url: isSafeLegalUrl(rawUrl) ? rawUrl : '',
    content: sanitizeBodyText(input.content),
  };
};

const normalizeLegalSetting = (input?: PartialLegalSettingInput | null): LegalSettingDoc => {
  const fallback = createDefaultLegalSettingDoc();
  if (!isPlainObject(input)) return fallback;
  return {
    showLinks: typeof input.showLinks === 'boolean' ? input.showLinks : fallback.showLinks,
    requireCheckboxOnRegister:
      typeof input.requireCheckboxOnRegister === 'boolean'
        ? input.requireCheckboxOnRegister
        : fallback.requireCheckboxOnRegister,
    showLoginImplicitNotice:
      typeof input.showLoginImplicitNotice === 'boolean'
        ? input.showLoginImplicitNotice
        : fallback.showLoginImplicitNotice,
    terms: normalizeLegalDocument(input.terms),
    privacy: normalizeLegalDocument(input.privacy),
  };
};

const normalizeDocVersions = (input?: PartialDocVersionsInput | null): PublicSiteDocVersions => {
  if (!isPlainObject(input)) return { general: 0, legal: 0 };
  return {
    general: sanitizeVersion(input.general),
    legal: sanitizeVersion(input.legal),
  };
};

/** 对服务端响应或本地快照执行完整结构校验与协议清洗，非法字段回落静态默认值。 */
export const normalizePublicSiteConfig = (
  input?: PartialPublicSiteConfigInput | null,
  fallbackTenantId?: string
): PublicSiteConfig => {
  const resolvedTenantId = sanitizeTenantId(input?.tenantId, fallbackTenantId);
  if (!isPlainObject(input)) {
    return createDefaultPublicSiteConfig(resolvedTenantId);
  }
  const rawLogoUrl = sanitizeString(input.logoUrl);
  const rawIcpUrl = sanitizeString(input.icpUrl);

  return {
    tenantId: resolvedTenantId,
    siteName: sanitizeString(input.siteName),
    loginHeadline: sanitizeString(input.loginHeadline),
    loginSubtitle: sanitizeString(input.loginSubtitle),
    logoUrl: isSafeHttpUrl(rawLogoUrl) ? rawLogoUrl : '',
    supportEmail: sanitizeString(input.supportEmail),
    copyright: sanitizeString(input.copyright),
    icpNumber: sanitizeString(input.icpNumber),
    icpUrl: isSafeHttpUrl(rawIcpUrl) ? rawIcpUrl : '',
    appearance: normalizeAppearance(input.appearance),
    legal: normalizeLegalSetting(input.legal),
    docVersions: normalizeDocVersions(input.docVersions),
  };
};

const getSafeLocalStorage = (): Storage | null => {
  try {
    if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
};

const resolveCurrentTenantId = (explicitTenantId?: string): string => {
  const trimmed = explicitTenantId?.trim();
  if (trimmed && trimmed.length <= MAX_TENANT_ID_LENGTH) {
    return trimmed;
  }
  try {
    const sessionTenantId = getAuthSession()?.tenantId?.trim();
    if (sessionTenantId && sessionTenantId.length <= MAX_TENANT_ID_LENGTH) {
      return sessionTenantId;
    }
  } catch {
    // 非浏览器环境或受限存储下忽略会话读取异常，回退默认租户
  }
  return website.defaultTenantId || '000000';
};

/** 同步读取并校验 localStorage 中的公开站点配置快照；损坏或租户不匹配时返回 null。 */
export const readSiteConfigSnapshot = (expectedTenantId?: string): PublicSiteConfig | null => {
  const storage = getSafeLocalStorage();
  if (!storage) return null;
  let raw: string | null = null;
  try {
    raw = storage.getItem(SITE_CONFIG_SNAPSHOT_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;

  let parsed: StoredSnapshotEnvelope | null = null;
  try {
    const value: StoredSnapshotEnvelope | null = JSON.parse(raw);
    if (!isPlainObject(value)) return null;
    parsed = value;
  } catch {
    return null;
  }

  const hasEnvelope = isPlainObject(parsed.config);
  const candidate: PartialPublicSiteConfigInput | null = hasEnvelope
    ? parsed.config ?? null
    : parsed;
  if (!isPlainObject(candidate)) return null;

  // 确认至少存在可识别的站点配置字段，防止任意噪声对象被当作有效快照
  const hasRecognizableField =
    'siteName' in candidate ||
    'appearance' in candidate ||
    'legal' in candidate ||
    'docVersions' in candidate;
  if (!hasRecognizableField) return null;

  const snapshotTenantId = sanitizeString(parsed.tenantId) || sanitizeString(candidate.tenantId);
  const targetTenantId = expectedTenantId?.trim();
  if (targetTenantId && snapshotTenantId !== targetTenantId) {
    return null;
  }

  return normalizePublicSiteConfig(candidate, targetTenantId || snapshotTenantId);
};

/** 将最近一次成功的公开站点配置持久化为防 FOUC 本地快照。 */
export const writeSiteConfigSnapshot = (
  config: PublicSiteConfig,
  tenantId?: string
): boolean => {
  const storage = getSafeLocalStorage();
  if (!storage) return false;
  const resolvedTenantId = sanitizeTenantId(tenantId ?? config.tenantId);
  const normalized = normalizePublicSiteConfig(config, resolvedTenantId);
  const snapshot: SiteConfigSnapshot = {
    schemaVersion: SNAPSHOT_SCHEMA_VERSION,
    tenantId: resolvedTenantId,
    savedAt: Date.now(),
    config: normalized,
  };
  try {
    storage.setItem(SITE_CONFIG_SNAPSHOT_KEY, JSON.stringify(snapshot));
    return true;
  } catch {
    return false;
  }
};

/** 清除本地持久化的公开站点配置快照。 */
export const clearSiteConfigSnapshot = (): void => {
  const storage = getSafeLocalStorage();
  if (!storage) return;
  try {
    storage.removeItem(SITE_CONFIG_SNAPSHOT_KEY);
  } catch {
    // 忽略存储受限异常
  }
};

interface InFlightSiteConfigRequest {
  tenantId: string;
  promise: Promise<PublicSiteConfig>;
}

export const useSiteConfigStore = defineStore('siteConfig', () => {
  const initialTenantId = resolveCurrentTenantId();
  const initialSnapshot = readSiteConfigSnapshot(initialTenantId);

  const tenantId = ref<string>(initialTenantId);
  const config = ref<PublicSiteConfig>(
    initialSnapshot ?? createDefaultPublicSiteConfig(initialTenantId)
  );
  const loaded = ref<boolean>(false);
  const loading = ref<boolean>(false);
  const fromSnapshot = ref<boolean>(initialSnapshot !== null);
  const lastSyncedAt = ref<number>(0);

  let requestSeq = 0;
  let inFlight: InFlightSiteConfigRequest | null = null;

  const siteName = computed(() => config.value.siteName);
  const appearance = computed(() => config.value.appearance);
  const legal = computed(() => config.value.legal);
  const docVersions = computed(() => config.value.docVersions);

  /** 应用已验证的公开站点配置并同步刷新本地快照。 */
  const applyPublicSiteConfig = (
    next: PartialPublicSiteConfigInput,
    explicitTenantId?: string
  ): PublicSiteConfig => {
    const resolvedTenantId = resolveCurrentTenantId(explicitTenantId ?? next.tenantId);
    const normalized = normalizePublicSiteConfig(next, resolvedTenantId);
    tenantId.value = resolvedTenantId;
    config.value = normalized;
    loaded.value = true;
    fromSnapshot.value = false;
    lastSyncedAt.value = Date.now();
    writeSiteConfigSnapshot(normalized, resolvedTenantId);
    return normalized;
  };

  /**
   * 并发去重拉取公开站点配置：
   * - 同一租户的在途非强制请求共享同一个 Promise，避免首屏多组件重复请求；
   * - 失败时静默保持当前租户快照或静态兜底，绝不阻塞登录与启动流程。
   */
  const loadPublicSiteConfig = (
    explicitTenantId?: string,
    options?: LoadSiteConfigOptions
  ): Promise<PublicSiteConfig> => {
    const targetTenantId = resolveCurrentTenantId(explicitTenantId);
    const force = options?.force === true;

    if (!force) {
      if (inFlight && inFlight.tenantId === targetTenantId) {
        return inFlight.promise;
      }
      if (loaded.value && tenantId.value === targetTenantId) {
        return Promise.resolve(config.value);
      }
    }

    const seq = ++requestSeq;
    loading.value = true;

    const currentPromise: Promise<PublicSiteConfig> = (async () => {
      try {
        const raw = await getPublicSiteConfig(targetTenantId, { signal: options?.signal });
        if (seq !== requestSeq) {
          return config.value;
        }
        return applyPublicSiteConfig(raw, targetTenantId);
      } catch {
        if (seq !== requestSeq) {
          return config.value;
        }
        // 切换至另一租户且加载失败时，不得沿用上一租户内存配置
        if (tenantId.value !== targetTenantId) {
          const matchedSnapshot = readSiteConfigSnapshot(targetTenantId);
          tenantId.value = targetTenantId;
          config.value = matchedSnapshot ?? createDefaultPublicSiteConfig(targetTenantId);
          loaded.value = false;
          fromSnapshot.value = matchedSnapshot !== null;
        }
        return config.value;
      } finally {
        if (inFlight?.promise === currentPromise) {
          inFlight = null;
        }
        if (seq === requestSeq) {
          loading.value = false;
        }
      }
    })();

    inFlight = { tenantId: targetTenantId, promise: currentPromise };
    return currentPromise;
  };

  /** 在通用设置或登录条款保存后主动强制拉取最新公开站点配置并更新快照。 */
  const refreshSiteConfig = (explicitTenantId?: string): Promise<PublicSiteConfig> =>
    loadPublicSiteConfig(explicitTenantId, { force: true });

  /** 重置为当前租户的静态兜底配置并清理本地快照。 */
  const resetToFallback = (explicitTenantId?: string): PublicSiteConfig => {
    const targetTenantId = resolveCurrentTenantId(explicitTenantId);
    ++requestSeq;
    inFlight = null;
    clearSiteConfigSnapshot();
    tenantId.value = targetTenantId;
    config.value = createDefaultPublicSiteConfig(targetTenantId);
    loaded.value = false;
    loading.value = false;
    fromSnapshot.value = false;
    lastSyncedAt.value = 0;
    return config.value;
  };

  return {
    tenantId,
    config,
    loaded,
    loading,
    fromSnapshot,
    lastSyncedAt,
    siteName,
    appearance,
    legal,
    docVersions,
    loadPublicSiteConfig,
    refreshSiteConfig,
    applyPublicSiteConfig,
    resetToFallback,
  };
});
