import { createI18n } from 'vue-i18n';
import elementEnLocale from 'element-plus/es/locale/lang/en';
import elementZhLocale from 'element-plus/es/locale/lang/zh-cn';
import { normalizeLanguage, type AppLanguage } from './locale';
import enLocale from './locales/en';
import zhLocale from './locales/zh-cn';

export { normalizeLanguage, toAcceptLanguage, toHtmlLang, type AppLanguage } from './locale';

export const elementLocales = {
  'zh-cn': elementZhLocale,
  en: elementEnLocale,
};

export const messages = {
  'zh-cn': zhLocale,
  en: enLocale,
};

export const i18n = createI18n({
  legacy: false,
  allowComposition: true,
  globalInjection: true,
  locale: 'zh-cn',
  fallbackLocale: 'zh-cn',
  messages,
});

export const setI18nLanguage = (language: AppLanguage) => {
  i18n.global.locale.value = normalizeLanguage(language);
};

export const getCurrentLocale = (): AppLanguage =>
  normalizeLanguage(i18n.global.locale.value);

export const t = (key: string, params?: Record<string, string | number>): string =>
  params ? i18n.global.t(key, params) : i18n.global.t(key);

export const te = (key: string): boolean => i18n.global.te(key);

export const createAppI18n = (language: AppLanguage) => {
  setI18nLanguage(language);
  return i18n;
};

export type AppI18n = typeof i18n;
