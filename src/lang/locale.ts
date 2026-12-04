export type AppLanguage = 'zh-cn' | 'en';

export const normalizeLanguage = (value?: string | null): AppLanguage =>
  value === 'en' ? 'en' : 'zh-cn';

export const toAcceptLanguage = (language: AppLanguage): 'zh-CN' | 'en-US' =>
  language === 'en' ? 'en-US' : 'zh-CN';

export const toHtmlLang = (language: AppLanguage): 'zh-CN' | 'en-US' =>
  language === 'en' ? 'en-US' : 'zh-CN';
