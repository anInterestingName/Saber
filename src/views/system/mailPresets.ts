import type {
  MailEditMode,
  MailFormat,
  MailLocale,
  MailPresetCode,
  MailProvider,
  MailSceneCode,
  MailSecurityMode,
  MailTemplateStructured,
  MailTemplateVariable,
  SaveMailChannelRequest,
} from '@/api/system/mail';

/** 前端内置主流邮件服务商预设定义，所有展示文本均通过 i18n key 渲染。 */
export interface MailProviderPresetOption {
  code: MailPresetCode;
  labelKey: string;
  provider: MailProvider;
  host: string;
  port: number;
  securityMode: MailSecurityMode;
  apiBaseUrl: string;
  defaultUsername: string;
  hintKey: string;
}

/** 单个内置邮件场景变量元信息。 */
export interface MailSceneVariableMeta {
  name: string;
  labelKey: string;
  required: boolean;
  defaultExample: string;
}

/** 单个内置邮件业务场景元数据。 */
export interface MailSceneMeta {
  sceneCode: MailSceneCode;
  labelKey: string;
  descriptionKey: string;
  ephemeral: boolean;
  requiredVariables: readonly string[];
  optionalVariables: readonly string[];
  variables: readonly MailSceneVariableMeta[];
}

export interface MailSampleVariableOptions {
  brandName?: string;
  supportEmail?: string;
  channelName?: string;
  operatorName?: string;
  sentAt?: string;
  email?: string;
  code?: string;
  expiresMinutes?: string;
  serverVariables?: readonly MailTemplateVariable[];
  overrides?: Record<string, string>;
}

export interface MailTemplateVariableValidationInput {
  sceneCode: MailSceneCode | string;
  format: MailFormat;
  editMode: MailEditMode;
  subject: string;
  structured?: Partial<MailTemplateStructured>;
  customHtml?: string;
  customText?: string;
  allowedVariables?: readonly MailTemplateVariable[];
}

export interface MailTemplateVariableValidationResult {
  valid: boolean;
  usedVariables: string[];
  unknownVariables: string[];
  missingRequiredVariables: string[];
}

export const MAIL_LOCALES: readonly MailLocale[] = ['zh-CN', 'en-US'];

/** 主流邮件服务商预设（Phase 1：6 项主流服务商 + 自定义 SMTP）。 */
export const MAIL_PROVIDER_PRESETS: readonly MailProviderPresetOption[] = [
  {
    code: 'resend',
    labelKey: 'system.mail.presets.resend.label',
    provider: 'SMTP',
    host: 'smtp.resend.com',
    port: 587,
    securityMode: 'STARTTLS',
    apiBaseUrl: '',
    defaultUsername: 'resend',
    hintKey: 'system.mail.presets.resend.hint',
  },
  {
    code: 'resend_api',
    labelKey: 'system.mail.presets.resendApi.label',
    provider: 'RESEND_API',
    host: 'https://api.resend.com',
    port: 443,
    securityMode: 'HTTPS',
    apiBaseUrl: 'https://api.resend.com',
    defaultUsername: '',
    hintKey: 'system.mail.presets.resendApi.hint',
  },
  {
    code: 'qq_exmail',
    labelKey: 'system.mail.presets.qqExmail.label',
    provider: 'SMTP',
    host: 'smtp.exmail.qq.com',
    port: 465,
    securityMode: 'IMPLICIT_TLS',
    apiBaseUrl: '',
    defaultUsername: '',
    hintKey: 'system.mail.presets.qqExmail.hint',
  },
  {
    code: 'aliyun_dm',
    labelKey: 'system.mail.presets.aliyunDm.label',
    provider: 'SMTP',
    host: 'smtpdm.aliyun.com',
    port: 465,
    securityMode: 'IMPLICIT_TLS',
    apiBaseUrl: '',
    defaultUsername: '',
    hintKey: 'system.mail.presets.aliyunDm.hint',
  },
  {
    code: 'netease_qiye',
    labelKey: 'system.mail.presets.neteaseQiye.label',
    provider: 'SMTP',
    host: 'smtphz.qiye.163.com',
    port: 465,
    securityMode: 'IMPLICIT_TLS',
    apiBaseUrl: '',
    defaultUsername: '',
    hintKey: 'system.mail.presets.neteaseQiye.hint',
  },
  {
    code: 'aws_ses',
    labelKey: 'system.mail.presets.awsSes.label',
    provider: 'SMTP',
    host: 'email-smtp.us-east-1.amazonaws.com',
    port: 587,
    securityMode: 'STARTTLS',
    apiBaseUrl: '',
    defaultUsername: '',
    hintKey: 'system.mail.presets.awsSes.hint',
  },
  {
    code: 'custom',
    labelKey: 'system.mail.presets.custom.label',
    provider: 'SMTP',
    host: '',
    port: 587,
    securityMode: 'STARTTLS',
    apiBaseUrl: '',
    defaultUsername: '',
    hintKey: 'system.mail.presets.custom.hint',
  },
];

const presetLookup = new Map<string, MailProviderPresetOption>(
  MAIL_PROVIDER_PRESETS.map(item => [item.code, item])
);

const AUTH_CODE_VARIABLES: readonly MailSceneVariableMeta[] = [
  {
    name: 'code',
    labelKey: 'system.mail.scenes.variables.code',
    required: true,
    defaultExample: '482913',
  },
  {
    name: 'expiresMinutes',
    labelKey: 'system.mail.scenes.variables.expiresMinutes',
    required: false,
    defaultExample: '5',
  },
  {
    name: 'brandName',
    labelKey: 'system.mail.scenes.variables.brandName',
    required: false,
    defaultExample: 'Blade',
  },
  {
    name: 'email',
    labelKey: 'system.mail.scenes.variables.email',
    required: false,
    defaultExample: 'user@example.com',
  },
  {
    name: 'supportEmail',
    labelKey: 'system.mail.scenes.variables.supportEmail',
    required: false,
    defaultExample: 'support@example.com',
  },
];

const TEST_MAIL_VARIABLES: readonly MailSceneVariableMeta[] = [
  {
    name: 'brandName',
    labelKey: 'system.mail.scenes.variables.brandName',
    required: false,
    defaultExample: 'Blade',
  },
  {
    name: 'channelName',
    labelKey: 'system.mail.scenes.variables.channelName',
    required: false,
    defaultExample: 'Primary Mail Channel',
  },
  {
    name: 'sentAt',
    labelKey: 'system.mail.scenes.variables.sentAt',
    required: false,
    defaultExample: '2026-12-06 10:00:00 UTC',
  },
  {
    name: 'operatorName',
    labelKey: 'system.mail.scenes.variables.operatorName',
    required: false,
    defaultExample: 'admin',
  },
];

const AUTH_REQUIRED_VARIABLES: readonly string[] = ['code'];
const AUTH_OPTIONAL_VARIABLES: readonly string[] = [
  'expiresMinutes',
  'brandName',
  'email',
  'supportEmail',
];
const TEST_REQUIRED_VARIABLES: readonly string[] = [];
const TEST_OPTIONAL_VARIABLES: readonly string[] = [
  'brandName',
  'channelName',
  'sentAt',
  'operatorName',
];

/** 内置 5 个事务性邮件场景及变量白名单契约，严格对齐 spec.md §2.2。 */
export const MAIL_SCENES: readonly MailSceneMeta[] = [
  {
    sceneCode: 'auth.login_code',
    labelKey: 'system.mail.scenes.authLoginCode.label',
    descriptionKey: 'system.mail.scenes.authLoginCode.description',
    ephemeral: true,
    requiredVariables: AUTH_REQUIRED_VARIABLES,
    optionalVariables: AUTH_OPTIONAL_VARIABLES,
    variables: AUTH_CODE_VARIABLES,
  },
  {
    sceneCode: 'auth.register_code',
    labelKey: 'system.mail.scenes.authRegisterCode.label',
    descriptionKey: 'system.mail.scenes.authRegisterCode.description',
    ephemeral: true,
    requiredVariables: AUTH_REQUIRED_VARIABLES,
    optionalVariables: AUTH_OPTIONAL_VARIABLES,
    variables: AUTH_CODE_VARIABLES,
  },
  {
    sceneCode: 'auth.bind_email_code',
    labelKey: 'system.mail.scenes.authBindEmailCode.label',
    descriptionKey: 'system.mail.scenes.authBindEmailCode.description',
    ephemeral: true,
    requiredVariables: AUTH_REQUIRED_VARIABLES,
    optionalVariables: AUTH_OPTIONAL_VARIABLES,
    variables: AUTH_CODE_VARIABLES,
  },
  {
    sceneCode: 'auth.reset_password_code',
    labelKey: 'system.mail.scenes.authResetPasswordCode.label',
    descriptionKey: 'system.mail.scenes.authResetPasswordCode.description',
    ephemeral: true,
    requiredVariables: AUTH_REQUIRED_VARIABLES,
    optionalVariables: AUTH_OPTIONAL_VARIABLES,
    variables: AUTH_CODE_VARIABLES,
  },
  {
    sceneCode: 'system.test_mail',
    labelKey: 'system.mail.scenes.systemTestMail.label',
    descriptionKey: 'system.mail.scenes.systemTestMail.description',
    ephemeral: false,
    requiredVariables: TEST_REQUIRED_VARIABLES,
    optionalVariables: TEST_OPTIONAL_VARIABLES,
    variables: TEST_MAIL_VARIABLES,
  },
];

const sceneLookup = new Map<string, MailSceneMeta>(
  MAIL_SCENES.map(scene => [scene.sceneCode, scene])
);

const PLACEHOLDER_REGEX = /\{\{([^{}]*)\}\}/g;
const VARIABLE_NAME_REGEX = /^[a-zA-Z0-9_]+$/;
const HEADER_CONTROL_CHAR_REGEX = /[\r\n\u0000-\u001f\u007f]/;
const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;
const SIMPLE_EMAIL_REGEX = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

/** 根据预设编码获取服务商预设配置。 */
export const getMailProviderPreset = (code?: string): MailProviderPresetOption | undefined =>
  code ? presetLookup.get(code.trim()) : undefined;

/** 按驱动类型返回允许的安全传输模式（生产禁止明文 SMTP）。 */
export const getAllowedSecurityModesForProvider = (provider: MailProvider): MailSecurityMode[] =>
  provider === 'RESEND_API' ? ['HTTPS'] : ['STARTTLS', 'IMPLICIT_TLS'];

/** 按安全传输模式返回推荐默认端口。 */
export const getDefaultPortForSecurityMode = (securityMode: MailSecurityMode): number => {
  if (securityMode === 'IMPLICIT_TLS') return 465;
  if (securityMode === 'HTTPS') return 443;
  return 587;
};

/** 应用服务商预设并生成通道表单连接字段补丁。 */
export const applyMailProviderPreset = (
  code: MailPresetCode | string,
  current?: Partial<SaveMailChannelRequest>
): Pick<
  SaveMailChannelRequest,
  'preset' | 'provider' | 'host' | 'port' | 'securityMode' | 'username'
> => {
  const preset = getMailProviderPreset(code) ?? presetLookup.get('custom')!;
  const currentHost = current?.host?.trim() ?? '';
  const currentUsername = current?.username?.trim() ?? '';

  let nextHost = preset.host || preset.apiBaseUrl;
  if (!nextHost) {
    // 切换至 custom 时，若原值为 HTTP API Origin 则清空以便管理员填写 SMTP 主机名。
    nextHost = /^https?:\/\//i.test(currentHost) ? '' : currentHost;
  }

  let nextUsername = currentUsername;
  if (preset.provider === 'RESEND_API') {
    nextUsername = '';
  } else if (preset.defaultUsername && !currentUsername) {
    nextUsername = preset.defaultUsername;
  }

  return {
    preset: preset.code,
    provider: preset.provider,
    host: nextHost,
    port: preset.port,
    securityMode: preset.securityMode,
    username: nextUsername,
  };
};

/** 根据场景编码获取场景元数据与变量契约。 */
export const getMailSceneMeta = (sceneCode?: string): MailSceneMeta | undefined =>
  sceneCode ? sceneLookup.get(sceneCode.trim()) : undefined;

/** 生成指定场景的安全预览示例变量映射（优先采用服务端返回示例值与显式覆写）。 */
export const buildDefaultSampleVariables = (
  sceneCode: MailSceneCode | string,
  options: MailSampleVariableOptions = {}
): Record<string, string> => {
  const result: Record<string, string> = {};
  const scene = getMailSceneMeta(sceneCode);

  if (scene) {
    for (const variable of scene.variables) {
      result[variable.name] = variable.defaultExample;
    }
  }

  if (options.serverVariables) {
    for (const variable of options.serverVariables) {
      if (variable.name && variable.example) {
        result[variable.name] = variable.example;
      }
    }
  }

  const contextValues: Partial<Record<string, string | undefined>> = {
    code: options.code,
    expiresMinutes: options.expiresMinutes,
    brandName: options.brandName,
    email: options.email,
    supportEmail: options.supportEmail,
    channelName: options.channelName,
    sentAt: options.sentAt,
    operatorName: options.operatorName,
  };

  for (const [key, value] of Object.entries(contextValues)) {
    if (value?.trim() && key in result) {
      result[key] = value.trim();
    }
  }

  if (options.overrides) {
    for (const [key, value] of Object.entries(options.overrides)) {
      if (value !== undefined) {
        result[key] = value;
      }
    }
  }

  return result;
};

/** 校验模板变量标识符是否满足 [a-zA-Z0-9_]+ 规范（严格不允许花括号内出现空白）。 */
export const isValidMailVariableName = (name: string): boolean => VARIABLE_NAME_REGEX.test(name);

/** 从单段模板文本中按首次出现顺序提取去重后的 {{var}} 占位符（与后端 pkg/mail 规则对齐）。 */
export const extractTemplateVariables = (text?: string | null): string[] => {
  if (!text) return [];
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const match of text.matchAll(PLACEHOLDER_REGEX)) {
    const raw = match[1] ?? '';
    const token = isValidMailVariableName(raw) ? raw : raw.trim() || '{}';
    if (seen.has(token)) continue;
    seen.add(token);
    ordered.push(token);
  }
  return ordered;
};

/** 从多段模板文本中合并提取去重后的 {{var}} 占位符名称。 */
export const extractTemplateVariablesFromTexts = (
  texts: ReadonlyArray<string | undefined | null>
): string[] => {
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const text of texts) {
    for (const variable of extractTemplateVariables(text)) {
      if (seen.has(variable)) continue;
      seen.add(variable);
      ordered.push(variable);
    }
  }
  return ordered;
};

const extractStrictTemplateVariables = (
  texts: ReadonlyArray<string | undefined | null>
): { valid: string[]; invalid: string[] } => {
  const seenValid = new Set<string>();
  const seenInvalid = new Set<string>();
  const valid: string[] = [];
  const invalid: string[] = [];

  for (const text of texts) {
    if (!text) continue;
    for (const match of text.matchAll(PLACEHOLDER_REGEX)) {
      const raw = match[1] ?? '';
      if (isValidMailVariableName(raw)) {
        if (!seenValid.has(raw)) {
          seenValid.add(raw);
          valid.push(raw);
        }
      } else {
        const token = raw.trim() || '{}';
        if (!seenInvalid.has(token)) {
          seenInvalid.add(token);
          invalid.push(token);
        }
      }
    }
  }

  return { valid, invalid };
};

const resolveSceneRules = (
  sceneCode: MailSceneCode | string,
  allowedVariables?: readonly MailTemplateVariable[]
): { allowedSet: Set<string>; requiredList: string[] } => {
  const allowedSet = new Set<string>();
  const requiredList: string[] = [];

  if (allowedVariables && allowedVariables.length > 0) {
    for (const variable of allowedVariables) {
      allowedSet.add(variable.name);
      if (variable.required) requiredList.push(variable.name);
    }
  } else {
    const scene = getMailSceneMeta(sceneCode);
    if (scene) {
      for (const variable of scene.variables) {
        allowedSet.add(variable.name);
        if (variable.required) requiredList.push(variable.name);
      }
    }
  }

  return { allowedSet, requiredList };
};

/** 校验一组文本中的占位符是否完全满足指定场景的变量白名单与必选变量要求。 */
export const validateVariablesForScene = (
  sceneCode: MailSceneCode | string,
  texts: ReadonlyArray<string | undefined | null>,
  allowedVariables?: readonly MailTemplateVariable[]
): MailTemplateVariableValidationResult => {
  const { valid: validTokens, invalid: invalidTokens } = extractStrictTemplateVariables(texts);
  const { allowedSet, requiredList } = resolveSceneRules(sceneCode, allowedVariables);

  const usedVariables = [...validTokens];
  for (const token of invalidTokens) {
    if (!usedVariables.includes(token)) usedVariables.push(token);
  }

  const unknownVariables: string[] = [];
  const seenUnknown = new Set<string>();
  for (const token of invalidTokens) {
    if (!seenUnknown.has(token)) {
      seenUnknown.add(token);
      unknownVariables.push(token);
    }
  }
  for (const token of validTokens) {
    if (!allowedSet.has(token) && !seenUnknown.has(token)) {
      seenUnknown.add(token);
      unknownVariables.push(token);
    }
  }

  const presentSet = new Set(validTokens);
  const missingRequiredVariables = requiredList.filter(name => !presentSet.has(name));

  return {
    valid: unknownVariables.length === 0 && missingRequiredVariables.length === 0,
    usedVariables,
    unknownVariables,
    missingRequiredVariables,
  };
};

/** 按当前模板发送格式与编辑模式收集活动文本，执行前端即时变量白名单与必选变量校验（与后端 pkg/mail 对齐）。 */
export const validateMailTemplateVariables = (
  input: MailTemplateVariableValidationInput
): MailTemplateVariableValidationResult => {
  const structuredTexts: Array<string | undefined> = [
    input.structured?.heading,
    input.structured?.intro,
    input.structured?.highlightLabel,
    input.structured?.bodyNote,
    input.structured?.securityNotice,
  ];
  const primaryTexts: Array<string | undefined> = [input.subject];
  const allTexts: Array<string | undefined> = [input.subject];

  if (input.format === 'TEXT') {
    if (input.customText?.trim()) {
      primaryTexts.push(input.customText);
      allTexts.push(input.customText);
    } else {
      primaryTexts.push(...structuredTexts);
      allTexts.push(...structuredTexts);
    }
  } else if (input.editMode === 'CUSTOM_HTML') {
    primaryTexts.push(input.customHtml);
    allTexts.push(input.customHtml);
    if (input.customText?.trim()) {
      allTexts.push(input.customText);
    }
  } else {
    primaryTexts.push(...structuredTexts);
    allTexts.push(...structuredTexts);
    if (input.customText?.trim()) {
      allTexts.push(input.customText);
    }
  }

  const { valid: allValid, invalid: allInvalid } = extractStrictTemplateVariables(allTexts);
  const { valid: primaryValid } = extractStrictTemplateVariables(primaryTexts);
  const { allowedSet, requiredList } = resolveSceneRules(input.sceneCode, input.allowedVariables);

  const usedVariables = [...allValid];
  for (const token of allInvalid) {
    if (!usedVariables.includes(token)) usedVariables.push(token);
  }

  const unknownVariables: string[] = [];
  const seenUnknown = new Set<string>();
  for (const token of allInvalid) {
    if (!seenUnknown.has(token)) {
      seenUnknown.add(token);
      unknownVariables.push(token);
    }
  }
  for (const token of allValid) {
    if (!allowedSet.has(token) && !seenUnknown.has(token)) {
      seenUnknown.add(token);
      unknownVariables.push(token);
    }
  }

  const presentPrimary = new Set(primaryValid);
  const missingRequiredVariables = requiredList.filter(name => !presentPrimary.has(name));

  return {
    valid: unknownVariables.length === 0 && missingRequiredVariables.length === 0,
    usedVariables,
    unknownVariables,
    missingRequiredVariables,
  };
};

/** 构造标准模板变量占位符文本（避免在 i18n 文案中写入原始双花括号）。 */
export const formatMailVariableToken = (name: string): string => `{{${name}}}`;

/** 检测邮件头或主题字段是否包含 CR/LF、NUL 或其他非法 ASCII 控制字符（防头部注入）。 */
export const hasMailHeaderInjection = (value?: string | null): boolean =>
  Boolean(value && HEADER_CONTROL_CHAR_REGEX.test(value));

/** 批量检查键值对象中触发邮件头注入规则的字段名列表。 */
export const findHeaderInjectionFields = (
  fields: Record<string, string | undefined | null>
): string[] =>
  Object.entries(fields)
    .filter(([, value]) => hasMailHeaderInjection(value))
    .map(([key]) => key);

/** 校验品牌主色是否为合法 #RRGGBB 十六进制颜色值。 */
export const isValidMailHexColor = (value?: string | null): boolean =>
  Boolean(value && HEX_COLOR_REGEX.test(value.trim()));

/** 校验可选 HTTPS 地址（允许留空；非空时必须为合法 https:// URL 且不含控制字符）。 */
export const isValidOptionalHttpsUrl = (value?: string | null): boolean => {
  if (hasMailHeaderInjection(value)) return false;
  const trimmed = value?.trim() ?? '';
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && Boolean(parsed.hostname);
  } catch {
    return false;
  }
};

/** 校验邮箱地址基础格式且拒绝邮件头控制字符。 */
export const isValidMailAddress = (value?: string | null): boolean => {
  if (hasMailHeaderInjection(value)) return false;
  const trimmed = value?.trim() ?? '';
  if (!trimmed) return false;
  return SIMPLE_EMAIL_REGEX.test(trimmed);
};
