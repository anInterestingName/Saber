import type {
  CardFormat,
  CardFormatField,
  DeliveryUnit,
  NoticeMode,
  OrderDetail,
} from '@/api/commerce/selfService';
import { t } from '@/lang';

const MAX_REDEEM_URL_BYTES = 500;
const MAX_DELIMITER_BYTES = 16;
const MIN_STRUCTURED_FIELDS = 2;
const MAX_STRUCTURED_FIELDS = 8;
const MAX_FIELD_LABEL_CHARS = 32;

export type CardFormatPresetKey =
  | 'plain'
  | 'account_password'
  | 'card_pin'
  | 'finished_account_4';

export type CardFormatValidationReason =
  | 'INVALID_DELIMITER'
  | 'INVALID_FIELD_COUNT'
  | 'EMPTY_FIELD_LABEL'
  | 'FIELD_LABEL_TOO_LONG'
  | 'DUPLICATE_FIELD_LABEL'
  | 'NO_REQUIRED_FIELD';

export interface CardFormatValidationResult {
  valid: boolean;
  reason?: CardFormatValidationReason;
}

export type CardParseFallbackReason =
  | 'PLAIN_FORMAT'
  | 'EMPTY_RAW'
  | 'TOO_FEW_SEGMENTS'
  | 'TOO_MANY_SEGMENTS'
  | 'MISSING_REQUIRED_FIELD';

export interface ParsedCardEntry {
  index: number;
  label: string;
  value: string;
  required: boolean;
  sensitive: boolean;
}

export interface ParsedCardContent {
  structured: boolean;
  entries: ParsedCardEntry[];
  raw: string;
  fallbackReason?: CardParseFallbackReason;
}

export interface CardUsageProgressMeta {
  total: number;
  used: number;
  unused: number;
  percent: number;
  allUsed: boolean;
  tagType: 'info' | 'warning' | 'success';
}

/**
 * 将商品使用说明多行文本拆分为有序步骤，自动清理空行及前置序号。
 */
export const parseCardUsageSteps = (guide?: string): string[] => {
  if (!guide) return [];
  return guide
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
    .map(line => line.replace(/^\d+[.)、]\s*/, '').trim())
    .filter(Boolean);
};

/**
 * 通用分步使用说明解析（全品类商品与订单复用）。
 */
export const parseUsageSteps = parseCardUsageSteps;

/**
 * 将多行兑换须知拆分为条目数组，清理空行及常见列表前缀（- / • / * / 数字序号）。
 */
export const parseNoticeLines = (notice?: string): string[] => {
  if (!notice) return [];
  return notice
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
    .map(line => line.replace(/^(?:[-•·*]|\d+[.)、])\s*/, '').trim())
    .filter(Boolean);
};

/**
 * 按 3 态须知模式合并单品自定义须知与平台默认须知，用于前端即时预览与兜底渲染。
 */
export const composeEffectiveNotice = (
  mode: NoticeMode | undefined,
  customNotice: string | undefined,
  defaultNotice: string
): string => {
  const normalizedDefault = (defaultNotice ?? '').trim();
  const normalizedCustom = (customNotice ?? '').trim();
  if (mode === 'override') {
    return normalizedCustom;
  }
  if (mode === 'prepend') {
    if (!normalizedCustom) return normalizedDefault;
    if (!normalizedDefault) return normalizedCustom;
    return `${normalizedCustom}\n${normalizedDefault}`;
  }
  return normalizedDefault;
};

/**
 * 校验卡密兑换地址：允许留空，非空时仅允许 http/https 绝对地址且 UTF-8 字节长度不超过 500。
 */
export const validateCardRedeemUrl = (raw?: string): boolean => {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return true;
  if (new TextEncoder().encode(trimmed).length > MAX_REDEEM_URL_BYTES) return false;
  try {
    const normalized = trimmed.replace(/\{code\}/gi, 'SAMPLE_CODE');
    const parsed = new URL(normalized);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
};

/**
 * 解析官网直达地址（纯地址模式，不自动拼接 {code} 占位符）；
 * 对历史包含 {code} 占位符的旧地址做安全清洗后返回可用官网地址。
 */
export const resolveDirectRedeemUrl = (raw?: string): string => {
  const trimmed = (raw ?? '').trim();
  if (!trimmed || !validateCardRedeemUrl(trimmed)) return '';
  if (!/\{code\}/i.test(trimmed)) return trimmed;
  try {
    const placeholder = '__BLADE_CODE_TOKEN__';
    const parsed = new URL(trimmed.replace(/\{code\}/gi, placeholder));
    const cleanedParams = new URLSearchParams();
    for (const [key, val] of parsed.searchParams.entries()) {
      if (val === placeholder) continue;
      cleanedParams.append(key, val.replaceAll(placeholder, ''));
    }
    parsed.search = cleanedParams.toString();
    if (parsed.pathname.includes(placeholder)) {
      parsed.pathname = parsed.pathname.replaceAll(placeholder, '').replace(/\/{2,}/g, '/');
    }
    if (parsed.hash.includes(placeholder)) {
      parsed.hash = parsed.hash.replaceAll(placeholder, '');
    }
    return parsed.toString();
  } catch {
    return trimmed.replace(/\{code\}/gi, '');
  }
};

/**
 * 根据卡密内容替换兑换地址中的 {code} 占位符并编码；非法地址返回空字符串。
 */
export const resolveCardRedeemUrl = (raw: string | undefined, cardCode: string): string => {
  const trimmed = (raw ?? '').trim();
  if (!trimmed || !validateCardRedeemUrl(trimmed)) return '';
  return trimmed.replace(/\{code\}/gi, encodeURIComponent(cardCode));
};

/**
 * 对卡密文本做中间掩码脱敏，便于公共环境查看时防止肩窥泄露。
 */
export const maskCardCode = (code: string): string => {
  const trimmed = (code ?? '').trim();
  if (!trimmed) return '••••••••';
  if (trimmed.length <= 6) {
    return '••••••';
  }
  if (trimmed.length <= 10) {
    return `${trimmed.slice(0, 2)}••••${trimmed.slice(-2)}`;
  }
  return `${trimmed.slice(0, 4)} •••• •••• ${trimmed.slice(-4)}`;
};

/**
 * 计算卡密订单的使用进度元数据。
 */
export const cardUsageProgressMeta = (
  totalQuantity: number,
  usedCount = 0
): CardUsageProgressMeta => {
  const total = Math.max(0, Number(totalQuantity) || 0);
  const used = Math.min(total, Math.max(0, Number(usedCount) || 0));
  const unused = Math.max(0, total - used);
  const percent = total > 0 ? Math.round((used / total) * 100) : 0;
  const allUsed = total > 0 && unused === 0;
  const tagType: CardUsageProgressMeta['tagType'] =
    allUsed ? 'success' : used > 0 ? 'warning' : 'info';
  return { total, used, unused, percent, allUsed, tagType };
};

/**
 * 规范化卡密格式模板：plain 模式清空分隔符与字段，structured 模式裁剪标签空白并保留字段顺序。
 */
export const normalizeCardFormat = (format?: Partial<CardFormat> | null): CardFormat => {
  if (!format || format.mode !== 'structured') {
    return { mode: 'plain', delimiter: '', fields: [] };
  }
  const delimiter = stripControlChars(format.delimiter ?? '');
  const fields: CardFormatField[] = (format.fields ?? []).map(field => ({
    label: stripControlChars(field.label ?? '').trim(),
    required: Boolean(field.required),
    sensitive: Boolean(field.sensitive),
  }));
  return { mode: 'structured', delimiter, fields };
};

const stripControlChars = (value: string): string => value.replace(/[\u0000-\u001F\u007F]/g, '');

/**
 * 校验卡密格式模板是否满足服务端契约（分隔符 1~16 字节非纯空、2~8 个唯一标签字段且至少 1 个必填）。
 */
export const validateCardFormat = (
  format?: Partial<CardFormat> | null
): CardFormatValidationResult => {
  if (!format || format.mode !== 'structured') {
    return { valid: true };
  }
  const delimiter = stripControlChars(format.delimiter ?? '');
  if (!delimiter.trim() || new TextEncoder().encode(delimiter).length > MAX_DELIMITER_BYTES) {
    return { valid: false, reason: 'INVALID_DELIMITER' };
  }
  const fields = format.fields ?? [];
  if (fields.length < MIN_STRUCTURED_FIELDS || fields.length > MAX_STRUCTURED_FIELDS) {
    return { valid: false, reason: 'INVALID_FIELD_COUNT' };
  }
  const seenLabels = new Set<string>();
  let hasRequired = false;
  for (const field of fields) {
    const label = stripControlChars(field.label ?? '').trim();
    if (!label) {
      return { valid: false, reason: 'EMPTY_FIELD_LABEL' };
    }
    if (Array.from(label).length > MAX_FIELD_LABEL_CHARS) {
      return { valid: false, reason: 'FIELD_LABEL_TOO_LONG' };
    }
    if (seenLabels.has(label)) {
      return { valid: false, reason: 'DUPLICATE_FIELD_LABEL' };
    }
    seenLabels.add(label);
    if (field.required) hasRequired = true;
  }
  if (!hasRequired) {
    return { valid: false, reason: 'NO_REQUIRED_FIELD' };
  }
  return { valid: true };
};

/**
 * 根据预设键生成标准卡密格式模板（用于格式编辑器一键预设）。
 */
export const getCardFormatPreset = (preset: CardFormatPresetKey): CardFormat => {
  if (preset === 'account_password') {
    return {
      mode: 'structured',
      delimiter: '----',
      fields: [
        { label: t('commerce.cardFormat.fieldAccount'), required: true, sensitive: false },
        { label: t('commerce.cardFormat.fieldPassword'), required: true, sensitive: true },
      ],
    };
  }
  if (preset === 'card_pin') {
    return {
      mode: 'structured',
      delimiter: '----',
      fields: [
        { label: t('commerce.cardFormat.fieldCardNo'), required: true, sensitive: false },
        { label: t('commerce.cardFormat.fieldCardPin'), required: true, sensitive: true },
      ],
    };
  }
  if (preset === 'finished_account_4') {
    return {
      mode: 'structured',
      delimiter: '----',
      fields: [
        { label: t('commerce.cardFormat.fieldAccount'), required: true, sensitive: false },
        { label: t('commerce.cardFormat.fieldPassword'), required: true, sensitive: true },
        { label: t('commerce.cardFormat.fieldBackupEmail'), required: false, sensitive: false },
        { label: t('commerce.cardFormat.fieldTwoFactor'), required: false, sensitive: true },
      ],
    };
  }
  return { mode: 'plain', delimiter: '', fields: [] };
};

/**
 * 生成卡密格式模板的简明只读摘要文案（如 `账号----密码----辅助邮箱` 或单行原样）。
 */
export const formatCardFormatSummary = (format?: Partial<CardFormat> | null): string => {
  if (!format || format.mode !== 'structured' || !format.fields?.length) {
    return t('commerce.cardFormat.modePlain');
  }
  const delimiter = format.delimiter || '----';
  return format.fields
    .map(field => field.label.trim())
    .filter(Boolean)
    .join(delimiter);
};

/**
 * 按模板拆解单条卡密明文；遇到单行模式、段数不齐或必填字段缺失时安全降级返回完整原文，绝不截断。
 */
export const parseCardContent = (
  raw: string,
  format?: Partial<CardFormat> | null
): ParsedCardContent => {
  const rawText = raw ?? '';
  if (
    !format ||
    format.mode !== 'structured' ||
    !format.delimiter ||
    !format.fields ||
    format.fields.length < MIN_STRUCTURED_FIELDS
  ) {
    return {
      structured: false,
      entries: [],
      raw: rawText,
      fallbackReason: 'PLAIN_FORMAT',
    };
  }
  if (!rawText.trim()) {
    return {
      structured: false,
      entries: [],
      raw: rawText,
      fallbackReason: 'EMPTY_RAW',
    };
  }
  const normalizedLine = rawText.replace(/\r?\n$/, '');
  const parts = normalizedLine.split(format.delimiter);
  if (parts.length < MIN_STRUCTURED_FIELDS) {
    return {
      structured: false,
      entries: [],
      raw: rawText,
      fallbackReason: 'TOO_FEW_SEGMENTS',
    };
  }
  if (parts.length > format.fields.length) {
    return {
      structured: false,
      entries: [],
      raw: rawText,
      fallbackReason: 'TOO_MANY_SEGMENTS',
    };
  }
  const entries: ParsedCardEntry[] = [];
  for (let index = 0; index < format.fields.length; index++) {
    const field = format.fields[index];
    const value = (parts[index] ?? '').trim();
    if (field.required && !value) {
      return {
        structured: false,
        entries: [],
        raw: rawText,
        fallbackReason: 'MISSING_REQUIRED_FIELD',
      };
    }
    if (value) {
      entries.push({
        index,
        label: field.label,
        value,
        required: Boolean(field.required),
        sensitive: Boolean(field.sensitive),
      });
    }
  }
  return {
    structured: true,
    entries,
    raw: rawText,
  };
};

/**
 * 生成结构化的卡密交付纯文本内容，用于本地 TXT 导出。
 * 结构化卡密按 `字段名: 值` 分行排版，非标卡密或单行模式保底输出完整原文。
 */
export const buildCardExportText = (
  detail: OrderDetail | null,
  units: DeliveryUnit[],
  steps: string[],
  cardFormat?: Partial<CardFormat> | null
): string => {
  const effectiveFormat = cardFormat ?? detail?.item?.card_format;
  const lines: string[] = [];
  if (detail) {
    lines.push(`Order No: ${detail.order.order_no}`);
    lines.push(`Product: ${detail.item.product_name} (${detail.item.sku_name})`);
    lines.push(`Quantity: ${detail.item.quantity}`);
    if (detail.item.redeem_url) {
      lines.push(`Redeem URL: ${detail.item.redeem_url}`);
    }
    lines.push('');
  }
  lines.push('=== Cards ===');
  for (const unit of units) {
    const statusLabel = unit.buyer_used_time ? `[USED ${unit.buyer_used_time}]` : '[UNUSED]';
    const parsed = parseCardContent(unit.card_content, effectiveFormat);
    if (parsed.structured && parsed.entries.length > 0) {
      lines.push(`#${unit.unit_no} ${statusLabel}`);
      for (const entry of parsed.entries) {
        lines.push(`  ${entry.label}: ${entry.value}`);
      }
    } else {
      lines.push(`#${unit.unit_no} ${statusLabel} ${unit.card_content}`);
    }
  }
  if (steps.length > 0) {
    lines.push('');
    lines.push('=== Usage Guide ===');
    steps.forEach((step, idx) => {
      lines.push(`${idx + 1}. ${step}`);
    });
  }
  return `${lines.join('\n')}\n`;
};
