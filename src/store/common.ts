import { defineStore } from 'pinia';
import dayjs from 'dayjs';
import 'dayjs/locale/zh-cn';
import website from '@/config/website';
import { setI18nLanguage } from '@/lang';
import { normalizeLanguage, toHtmlLang, type AppLanguage } from '@/lang/locale';
import type {
  AppSetting,
  ContentWidthMode,
  LayoutMode,
  SidebarThemeMode,
  ThemeMode,
} from '@/types/setting';
import { getStore, removeStore, setStore } from '@/utils/store';
import { getAuthSession } from '@/utils/session';
import { normalizePrimaryColor } from '@/utils/theme';
import { SIDEBAR_MOBILE_BREAKPOINT } from '@/utils/util';

export type { AppLanguage };

const SETTING_STORE_NAME = 'setting';
const SETTING_VERSION_STORE_NAME = 'settingVersion';
const SETTING_DELTA_VERSION = 'delta-v1';
const SITE_CONFIG_SNAPSHOT_KEY = 'saber:site-config-snapshot';

const layoutSetting: Record<LayoutMode, Pick<AppSetting, 'sidebar' | 'menu'>> = {
  side: { sidebar: 'vertical', menu: false },
  top: { sidebar: 'horizontal', menu: false },
  mix: { sidebar: 'vertical', menu: true },
};

type PrimitiveOrObject = object | string | number | boolean | null | undefined;

type BooleanPreferenceKey = 'tag' | 'debug' | 'collapse' | 'search' | 'lock' | 'fullscreen';

const BOOLEAN_PREFERENCE_KEYS: readonly BooleanPreferenceKey[] = [
  'tag',
  'debug',
  'collapse',
  'search',
  'lock',
  'fullscreen',
];

const isSetting = (value: PrimitiveOrObject): value is Partial<AppSetting> => {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
};

const isLayoutMode = (value: string | undefined): value is LayoutMode => {
  return value === 'side' || value === 'top' || value === 'mix';
};

const isContentWidthMode = (value: string | undefined): value is ContentWidthMode => {
  return value === 'fluid' || value === 'fixed';
};

const isThemeMode = (value: string | undefined): value is ThemeMode => {
  return value === 'light' || value === 'dark' || value === 'system';
};

export const isSidebarThemeMode = (value: string | undefined): value is SidebarThemeMode => {
  return value === 'auto' || value === 'dark';
};

const resolveLayerLayout = (layer?: Partial<AppSetting>): LayoutMode | undefined => {
  if (!layer) return undefined;
  if (isLayoutMode(layer.layout)) return layer.layout;
  if (layer.sidebar === 'horizontal') return 'top';
  if (layer.menu === false) return 'side';
  return undefined;
};

/** 仅抽取并归一化显式出现的有效外观/偏好字段，防止非法值污染覆盖层。 */
const sanitizeSettingLayer = (raw?: PrimitiveOrObject): Partial<AppSetting> => {
  if (!isSetting(raw)) return {};
  const out: Partial<AppSetting> = {};
  if (isThemeMode(raw.theme)) out.theme = raw.theme;
  if (typeof raw.colorPrimary === 'string' && raw.colorPrimary.trim()) {
    out.colorPrimary = normalizePrimaryColor(raw.colorPrimary);
  }
  if (isSidebarThemeMode(raw.sidebarTheme)) out.sidebarTheme = raw.sidebarTheme;
  const resolvedLayout = resolveLayerLayout(raw);
  if (resolvedLayout) out.layout = resolvedLayout;
  if (isContentWidthMode(raw.contentWidth)) out.contentWidth = raw.contentWidth;
  for (const key of BOOLEAN_PREFERENCE_KEYS) {
    if (typeof raw[key] === 'boolean') {
      out[key] = raw[key];
    }
  }
  return out;
};

/**
 * 将历史全量存储的 `setting` 平稳迁移为仅包含差异项的 `userOverrides` delta，
 * 避免升级前未曾修改过的旧默认值（如 `layout: 'mix'`）锁死租户新配置的默认布局。
 */
export const migrateLegacySettingToOverrides = (
  storedSetting?: PrimitiveOrObject,
  baseSetting: AppSetting = website.setting
): Partial<AppSetting> => {
  const sanitized = sanitizeSettingLayer(storedSetting);
  const baseNormalizedColor = normalizePrimaryColor(baseSetting.colorPrimary);
  const baseSidebarTheme: SidebarThemeMode = isSidebarThemeMode(baseSetting.sidebarTheme)
    ? baseSetting.sidebarTheme
    : 'auto';
  const overrides: Partial<AppSetting> = {};

  if (sanitized.theme !== undefined && sanitized.theme !== baseSetting.theme) {
    overrides.theme = sanitized.theme;
  }
  if (sanitized.colorPrimary !== undefined && sanitized.colorPrimary !== baseNormalizedColor) {
    overrides.colorPrimary = sanitized.colorPrimary;
  }
  if (sanitized.sidebarTheme !== undefined && sanitized.sidebarTheme !== baseSidebarTheme) {
    overrides.sidebarTheme = sanitized.sidebarTheme;
  }
  if (sanitized.layout !== undefined && sanitized.layout !== baseSetting.layout) {
    overrides.layout = sanitized.layout;
  }
  if (sanitized.contentWidth !== undefined && sanitized.contentWidth !== baseSetting.contentWidth) {
    overrides.contentWidth = sanitized.contentWidth;
  }
  for (const key of BOOLEAN_PREFERENCE_KEYS) {
    if (sanitized[key] !== undefined && sanitized[key] !== baseSetting[key]) {
      overrides[key] = sanitized[key];
    }
  }
  return overrides;
};

/**
 * 按优先级合并最终生效设置：
 * `用户个人偏好 (userOverrides) > 租户通用设置默认外观 (tenantDefaults) > 前端静态兜底 (website.setting)`。
 * 同时兼容历史单参数调用 `createSetting(storedSetting)`。
 */
export function createSetting(storedSetting?: PrimitiveOrObject): AppSetting;
export function createSetting(
  tenantDefaults: PrimitiveOrObject,
  userOverrides: PrimitiveOrObject
): AppSetting;
export function createSetting(
  baseSetting: AppSetting,
  tenantDefaults: PrimitiveOrObject,
  userOverrides: PrimitiveOrObject
): AppSetting;
export function createSetting(
  first?: PrimitiveOrObject,
  second?: PrimitiveOrObject,
  third?: PrimitiveOrObject
): AppSetting {
  let base: AppSetting = website.setting;
  let tenantLayer: Partial<AppSetting> = {};
  let userLayer: Partial<AppSetting> = {};

  if (arguments.length >= 3) {
    base = isSetting(first) ? ({ ...website.setting, ...first } as AppSetting) : website.setting;
    tenantLayer = sanitizeSettingLayer(second);
    userLayer = sanitizeSettingLayer(third);
  } else if (arguments.length === 2) {
    tenantLayer = sanitizeSettingLayer(first);
    userLayer = sanitizeSettingLayer(second);
  } else {
    userLayer = sanitizeSettingLayer(first);
  }

  const baseSidebarTheme: SidebarThemeMode = isSidebarThemeMode(base.sidebarTheme)
    ? base.sidebarTheme
    : 'auto';
  const merged = {
    ...base,
    ...tenantLayer,
    ...userLayer,
  };
  const layout =
    userLayer.layout ??
    tenantLayer.layout ??
    (isLayoutMode(base.layout) ? base.layout : website.setting.layout);
  const theme =
    userLayer.theme ??
    tenantLayer.theme ??
    (isThemeMode(base.theme) ? base.theme : website.setting.theme);
  const sidebarTheme = userLayer.sidebarTheme ?? tenantLayer.sidebarTheme ?? baseSidebarTheme;
  const contentWidth =
    userLayer.contentWidth ??
    tenantLayer.contentWidth ??
    (isContentWidthMode(base.contentWidth) ? base.contentWidth : website.setting.contentWidth);
  const colorPrimary = normalizePrimaryColor(
    userLayer.colorPrimary ?? tenantLayer.colorPrimary ?? base.colorPrimary
  );

  return {
    ...merged,
    theme,
    colorPrimary,
    sidebarTheme,
    layout,
    contentWidth,
    ...layoutSetting[layout],
  };
}

const persistUserOverrides = (overrides: Partial<AppSetting>) => {
  setStore({ name: SETTING_STORE_NAME, content: { ...overrides } });
  setStore({ name: SETTING_VERSION_STORE_NAME, content: SETTING_DELTA_VERSION });
};

const loadInitialUserOverrides = (): Partial<AppSetting> => {
  const version = getStore({ name: SETTING_VERSION_STORE_NAME });
  const stored = getStore({ name: SETTING_STORE_NAME });
  if (version === SETTING_DELTA_VERSION) {
    return sanitizeSettingLayer(stored);
  }
  if (!isSetting(stored)) {
    return {};
  }
  const migrated = migrateLegacySettingToOverrides(stored, website.setting);
  persistUserOverrides(migrated);
  return migrated;
};

interface SnapshotAppearanceEnvelope {
  tenantId?: string;
  config?: {
    tenantId?: string;
    appearance?: PrimitiveOrObject;
  } | null;
  appearance?: PrimitiveOrObject;
}

/** 同步读取本地公开站点快照中的租户默认外观，避免冷启动首帧布局与主题闪烁。 */
const readInitialTenantAppearance = (): Partial<AppSetting> => {
  try {
    const storage = typeof window !== 'undefined' ? window.localStorage : undefined;
    const raw = storage?.getItem(SITE_CONFIG_SNAPSHOT_KEY);
    if (!raw) return {};
    const parsed: SnapshotAppearanceEnvelope | null = JSON.parse(raw);
    if (!isSetting(parsed)) return {};
    const expectedTenantId =
      getAuthSession()?.tenantId?.trim() || website.defaultTenantId || '000000';
    const snapshotTenantId =
      typeof parsed.tenantId === 'string' && parsed.tenantId.trim()
        ? parsed.tenantId.trim()
        : isSetting(parsed.config) && typeof parsed.config.tenantId === 'string'
          ? parsed.config.tenantId.trim()
          : '';
    if (snapshotTenantId !== expectedTenantId) return {};
    const appearance = isSetting(parsed.config) ? parsed.config.appearance : parsed.appearance;
    return sanitizeSettingLayer(appearance);
  } catch {
    return {};
  }
};

const getStoredString = (name: string, fallback = '') => {
  const value = getStore({ name });
  return typeof value === 'string' ? value : fallback;
};

/** 同步 HTML 根元素 lang 属性与 dayjs 语种，保证全局排版与日期本地化一致。 */
export const applyDocumentLanguage = (language: AppLanguage) => {
  const normalized = normalizeLanguage(language);
  if (typeof document !== 'undefined') {
    document.documentElement.lang = toHtmlLang(normalized);
  }
  dayjs.locale(normalized === 'en' ? 'en' : 'zh-cn');
};

const getInitialViewportWidth = () => {
  return typeof window === 'undefined' ? SIDEBAR_MOBILE_BREAKPOINT + 1 : window.innerWidth;
};

const getStoredLanguage = (): AppLanguage => {
  return normalizeLanguage(getStoredString('language', 'zh-cn'));
};

let languageSwitchSeq = 0;

export const useCommonStore = defineStore('common', {
  state: () => {
    const userOverrides = loadInitialUserOverrides();
    const tenantDefaultAppearance = readInitialTenantAppearance();
    return {
      language: getStoredLanguage(),
      userOverrides,
      tenantDefaultAppearance,
      setting: createSetting(website.setting, tenantDefaultAppearance, userOverrides),
      isCollapse: false,
      isMobile: getInitialViewportWidth() <= SIDEBAR_MOBILE_BREAKPOINT,
      isMobileMenuOpen: false,
      isFullscreen: false,
      isMenu: true,
      isSearch: false,
      isRefresh: true,
      isLock: getStore({ name: 'isLock' }) === true,
      lockPassword: getStoredString('lockPasswd'),
    };
  },
  getters: {
    layoutMode: state => state.setting.layout,
    isHorizontal: state => state.setting.layout === 'top',
    isMixed: state => state.setting.layout === 'mix',
    sidebarMode: state => layoutSetting[state.setting.layout].sidebar,
    hasUserOverrides: state => Object.keys(state.userOverrides).length > 0,
  },
  actions: {
    async setLanguage(language: AppLanguage) {
      const seq = ++languageSwitchSeq;
      const normalized = normalizeLanguage(language);
      await setI18nLanguage(normalized);
      if (seq !== languageSwitchSeq) return;
      this.language = normalized;
      setStore({ name: 'language', content: normalized });
      applyDocumentLanguage(normalized);
    },
    toggleCollapse() {
      this.isCollapse = !this.isCollapse;
    },
    toggleMobileMenu() {
      this.isMobileMenuOpen = !this.isMobileMenuOpen;
    },
    closeMobileMenu() {
      this.isMobileMenuOpen = false;
    },
    setViewportWidth(width: number) {
      const isMobile = width <= SIDEBAR_MOBILE_BREAKPOINT;
      if (isMobile === this.isMobile) return;
      this.isMobile = isMobile;
      this.isMobileMenuOpen = false;
    },
    toggleFullscreen() {
      this.isFullscreen = !this.isFullscreen;
    },
    setMenuVisible(visible: boolean) {
      this.isMenu = visible;
    },
    setSearch(search: boolean) {
      this.isSearch = search;
    },
    setRefresh(refresh: boolean) {
      this.isRefresh = refresh;
    },
    /** 同步租户通用设置默认外观，不覆盖用户已显式保存的个人偏好（userOverrides）。 */
    applyTenantDefaultAppearance(appearance?: Partial<AppSetting> | null) {
      this.tenantDefaultAppearance = sanitizeSettingLayer(appearance);
      this.setting = createSetting(
        website.setting,
        this.tenantDefaultAppearance,
        this.userOverrides
      );
      if (!this.setting.collapse) {
        this.isCollapse = false;
        this.isMobileMenuOpen = false;
      }
      return this.setting;
    },
    setSetting(setting: Partial<AppSetting>) {
      const patch = sanitizeSettingLayer(setting);
      this.userOverrides = { ...this.userOverrides, ...patch };
      this.setting = createSetting(
        website.setting,
        this.tenantDefaultAppearance,
        this.userOverrides
      );
      if (!this.setting.collapse) {
        this.isCollapse = false;
        this.isMobileMenuOpen = false;
      }
      persistUserOverrides(this.userOverrides);
    },
    setLayout(layout: LayoutMode) {
      if (!isLayoutMode(layout)) return;
      this.userOverrides = { ...this.userOverrides, layout };
      this.setting = createSetting(
        website.setting,
        this.tenantDefaultAppearance,
        this.userOverrides
      );
      this.isMobileMenuOpen = false;
      persistUserOverrides(this.userOverrides);
    },
    /** 清空个人差异覆盖，立即回落至当前租户通用设置默认外观（未配置时回落 website.setting）。 */
    resetSetting() {
      this.userOverrides = {};
      this.setting = createSetting(website.setting, this.tenantDefaultAppearance, {});
      this.isMobileMenuOpen = false;
      if (!this.setting.collapse) {
        this.isCollapse = false;
      }
      persistUserOverrides(this.userOverrides);
    },
    lock() {
      this.isLock = true;
      setStore({ name: 'isLock', content: true, type: 'session' });
    },
    setLockPassword(password: string) {
      this.lockPassword = password;
      setStore({ name: 'lockPasswd', content: password, type: 'session' });
    },
    clearLock() {
      this.isLock = false;
      this.lockPassword = '';
      removeStore({ name: 'lockPasswd', type: 'session' });
      removeStore({ name: 'isLock', type: 'session' });
    },
  },
});
