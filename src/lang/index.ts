import { reactive } from 'vue';
import { createI18n } from 'vue-i18n';
import type { Language } from 'element-plus/es/locale';
import type { MessageSchema } from './locales/zh-cn';
import { normalizeLanguage, type AppLanguage } from './locale';
import {
  VPN_BACKEND_MATCH_EN,
  VPN_BACKEND_MATCH_ZH,
  WORKSPACE_HOME_KEYWORDS,
} from './vpnBackendMatch';

export { normalizeLanguage, toAcceptLanguage, toHtmlLang, type AppLanguage } from './locale';
export {
  VPN_BACKEND_MATCH_EN,
  VPN_BACKEND_MATCH_ZH,
  WORKSPACE_HOME_KEYWORDS,
  type VpnBackendMatchKey,
} from './vpnBackendMatch';

export const vpnBackendMatch = {
  'zh-cn': VPN_BACKEND_MATCH_ZH,
  en: VPN_BACKEND_MATCH_EN,
} as const;

export const workspaceHomeKeywords = WORKSPACE_HOME_KEYWORDS;

export const elementLocales = reactive<Partial<Record<AppLanguage, Language>>>({});

export const messages = reactive<Partial<Record<AppLanguage, MessageSchema>>>({});

export const i18n = createI18n({
  legacy: false,
  allowComposition: true,
  globalInjection: true,
  locale: 'zh-cn',
  fallbackLocale: false,
  messages: {} as Record<AppLanguage, MessageSchema>,
});

const loadedLocales = new Set<AppLanguage>();
const pendingLocaleLoads = new Map<AppLanguage, Promise<void>>();
let switchSeq = 0;

const importLocaleBundle = async (language: AppLanguage) => {
  if (language === 'en') {
    const [appLocale, epLocale] = await Promise.all([
      import('./locales/en'),
      import('element-plus/es/locale/lang/en'),
    ]);
    return { appMessages: appLocale.default, epLocale: epLocale.default };
  }
  const [appLocale, epLocale] = await Promise.all([
    import('./locales/zh-cn'),
    import('element-plus/es/locale/lang/zh-cn'),
  ]);
  return { appMessages: appLocale.default, epLocale: epLocale.default };
};

export const loadLocaleMessages = async (language: AppLanguage): Promise<void> => {
  const normalized = normalizeLanguage(language);
  if (loadedLocales.has(normalized)) return;

  const existing = pendingLocaleLoads.get(normalized);
  if (existing) return existing;

  const task = importLocaleBundle(normalized)
    .then(({ appMessages, epLocale }) => {
      i18n.global.setLocaleMessage(normalized, appMessages as MessageSchema);
      messages[normalized] = appMessages as MessageSchema;
      elementLocales[normalized] = epLocale;
      loadedLocales.add(normalized);
    })
    .finally(() => {
      pendingLocaleLoads.delete(normalized);
    });

  pendingLocaleLoads.set(normalized, task);
  return task;
};

export const setI18nLanguage = async (language: AppLanguage): Promise<void> => {
  const seq = ++switchSeq;
  const normalized = normalizeLanguage(language);
  await loadLocaleMessages(normalized);
  if (seq !== switchSeq) return;
  i18n.global.locale.value = normalized;
  i18n.global.fallbackLocale.value = normalized;
};

export const getCurrentLocale = (): AppLanguage =>
  normalizeLanguage(i18n.global.locale.value);

export const t = (key: string, params?: Record<string, string | number>): string =>
  params ? i18n.global.t(key, params) : i18n.global.t(key);

export const te = (key: string): boolean => i18n.global.te(key);

export const createAppI18n = async (language: AppLanguage) => {
  await setI18nLanguage(language);
  return i18n;
};

export type AppI18n = typeof i18n;
