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
import { normalizePrimaryColor } from '@/utils/theme';
import { SIDEBAR_MOBILE_BREAKPOINT } from '@/utils/util';

export type { AppLanguage };

const layoutSetting: Record<LayoutMode, Pick<AppSetting, 'sidebar' | 'menu'>> = {
  side: { sidebar: 'vertical', menu: false },
  top: { sidebar: 'horizontal', menu: false },
  mix: { sidebar: 'vertical', menu: true },
};

const isSetting = (
  value: object | string | number | boolean | null | undefined
): value is Partial<AppSetting> => {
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

export const createSetting = (
  storedSetting?: object | string | number | boolean | null
): AppSetting => {
  const stored = isSetting(storedSetting) ? storedSetting : {};
  const legacyLayout: LayoutMode =
    stored.sidebar === 'horizontal' ? 'top' : stored.menu === false ? 'side' : 'mix';
  const layout = isLayoutMode(stored.layout) ? stored.layout : legacyLayout;
  const theme = isThemeMode(stored.theme) ? stored.theme : website.setting.theme;
  const sidebarTheme = isSidebarThemeMode(stored.sidebarTheme)
    ? stored.sidebarTheme
    : (website.setting.sidebarTheme ?? 'auto');
  const contentWidth = isContentWidthMode(stored.contentWidth)
    ? stored.contentWidth
    : website.setting.contentWidth;

  return {
    ...website.setting,
    ...stored,
    theme,
    colorPrimary: normalizePrimaryColor(stored.colorPrimary),
    sidebarTheme,
    layout,
    contentWidth,
    ...layoutSetting[layout],
  };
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

export const useCommonStore = defineStore('common', {
  state: () => ({
    language: getStoredLanguage(),
    setting: createSetting(getStore({ name: 'setting' })),
    isCollapse: false,
    isMobile: getInitialViewportWidth() <= SIDEBAR_MOBILE_BREAKPOINT,
    isMobileMenuOpen: false,
    isFullscreen: false,
    isMenu: true,
    isSearch: false,
    isRefresh: true,
    isLock: getStore({ name: 'isLock' }) === true,
    lockPassword: getStoredString('lockPasswd'),
  }),
  getters: {
    layoutMode: state => state.setting.layout,
    isHorizontal: state => state.setting.layout === 'top',
    isMixed: state => state.setting.layout === 'mix',
    sidebarMode: state => layoutSetting[state.setting.layout].sidebar,
  },
  actions: {
    setLanguage(language: AppLanguage) {
      const normalized = normalizeLanguage(language);
      this.language = normalized;
      setStore({ name: 'language', content: normalized });
      setI18nLanguage(normalized);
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
    setSetting(setting: Partial<AppSetting>) {
      this.setting = createSetting({ ...this.setting, ...setting });
      if (!this.setting.collapse) {
        this.isCollapse = false;
        this.isMobileMenuOpen = false;
      }
      setStore({ name: 'setting', content: this.setting });
    },
    setLayout(layout: LayoutMode) {
      this.setting = createSetting({ ...this.setting, layout });
      this.isMobileMenuOpen = false;
      setStore({ name: 'setting', content: this.setting });
    },
    resetSetting() {
      this.setting = createSetting();
      this.isMobileMenuOpen = false;
      setStore({ name: 'setting', content: this.setting });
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
