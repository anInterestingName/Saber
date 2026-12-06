import type { CardFormat } from '@/api/commerce/selfService';

export type CleanerDelimiterSource =
  | 'pipe'
  | 'double_dash'
  | 'tab'
  | 'spaces'
  | 'comma'
  | 'semicolon'
  | (string & {});

export interface CardMappingFieldItem {
  index: number;
  label: string;
  value: string;
  required: boolean;
  sensitive: boolean;
  missing: boolean;
}

export interface CardFormatMappingPreview {
  hasSample: boolean;
  sampleLine: string;
  structured: boolean;
  segmentCount: number;
  expectedMin: number;
  expectedMax: number;
  mappings: CardMappingFieldItem[];
  extraSegments: string[];
  valid: boolean;
  fallbackReason?: 'TOO_FEW_SEGMENTS' | 'TOO_MANY_SEGMENTS' | 'MISSING_REQUIRED_FIELD';
}

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const buildDelimiterRegex = (source: CleanerDelimiterSource): RegExp | null => {
  if (source === 'pipe' || source === '|') {
    return /\s*[|｜]\s*/g;
  }
  if (source === 'double_dash' || source === '--') {
    return /\s*(?<!-)--(?!-)\s*/g;
  }
  if (source === 'tab' || source === '\t') {
    return /[ \t]*\t+[ \t]*/g;
  }
  if (source === 'spaces' || source === ' ') {
    return /[ \t]+/g;
  }
  if (source === 'comma' || source === ',') {
    return /\s*[,，]\s*/g;
  }
  if (source === 'semicolon' || source === ';') {
    return /\s*[;；]\s*/g;
  }
  const literal = String(source ?? '');
  if (!literal) return null;
  return new RegExp(escapeRegExp(literal), 'g');
};

/**
 * 将非标分隔符（`|`、`｜`、`--`、Tab、连续空格、`,`、`;` 或自定义分隔符）统一替换为目标标准分隔符。
 */
export const cleanReplaceDelimiter = (
  raw: string,
  source: CleanerDelimiterSource,
  targetDelimiter: string
): string => {
  if (!raw) return '';
  const regex = buildDelimiterRegex(source);
  if (!regex || !targetDelimiter) return raw;
  return raw
    .split(/\r?\n/)
    .map(line => (line.trim() ? line.replace(regex, targetDelimiter) : line))
    .join('\n');
};

const LINE_NUMBER_PREFIX_REGEX = /^\s*(?:\(\d{1,4}\)|\[\d{1,4}\]|#\d{1,4}|\d{1,4}[.)、])\s*/;

// 使用正则字面量匹配常见中英文键值前缀（避免在非 lang TS 中出现中文字符串字面量，并排除 http/https URL）
const GENERIC_KV_PREFIX_REGEX =
  /^(?!https?:\/\/)(?:账号|账户|用户名|邮箱|密码|登录密码|辅助邮箱|备用邮箱|卡号|卡密|兑换码|激活码|密钥|安全码|2FA|2FA密钥|验证码|备注|account|user|username|email|mail|pass|password|pwd|card|code|key|pin|token|secret|2fa|note)\s*[:：=]\s*/i;

const stripSegmentKeyPrefix = (segment: string, customPrefixRegex: RegExp | null): string => {
  const trimmed = segment.trim();
  if (!trimmed || /^https?:\/\//i.test(trimmed)) return trimmed;
  if (customPrefixRegex && customPrefixRegex.test(trimmed)) {
    return trimmed.replace(customPrefixRegex, '').trim();
  }
  return trimmed.replace(GENERIC_KV_PREFIX_REGEX, '').trim();
};

const SPLIT_COMMON_DELIMITERS_REGEX = /(\s*[|｜]\s*|----+|\s*(?<!-)--(?!-)\s*|\t+)/;

/**
 * 清理行首序号（如 `1. `、`1、`、`(1) `）及常见键值前缀（如 `账号:`、`密码:`），支持按指定分隔符或常见分隔符逐段剥离。
 */
export const cleanStripLinePrefixes = (
  raw: string,
  delimiter?: string,
  fieldLabels?: string[]
): string => {
  if (!raw) return '';
  const validLabels = (fieldLabels ?? []).map(item => item.trim()).filter(Boolean);
  const customPrefixRegex =
    validLabels.length > 0
      ? new RegExp(
          `^(?!https?://)(?:${validLabels.map(escapeRegExp).join('|')})\\s*[:：=]\\s*`,
          'i'
        )
      : null;

  return raw
    .split(/\r?\n/)
    .map(line => {
      if (!line.trim()) return line;
      const withoutNumber = line.replace(LINE_NUMBER_PREFIX_REGEX, '');
      if (delimiter && withoutNumber.includes(delimiter)) {
        return withoutNumber
          .split(delimiter)
          .map(part => stripSegmentKeyPrefix(part, customPrefixRegex))
          .join(delimiter);
      }
      const tokens = withoutNumber.split(SPLIT_COMMON_DELIMITERS_REGEX);
      if (tokens.length > 1) {
        return tokens
          .map((token, idx) =>
            idx % 2 === 0 ? stripSegmentKeyPrefix(token, customPrefixRegex) : token
          )
          .join('');
      }
      return stripSegmentKeyPrefix(withoutNumber, customPrefixRegex);
    })
    .join('\n');
};

/**
 * 将按空行分隔的多行块文本（每块若干行对应一条复合卡密）合并为逐条单行文本。
 */
export const cleanMergeBlankBlocks = (raw: string, targetDelimiter: string): string => {
  if (!raw) return '';
  const joiner = targetDelimiter || '----';
  const blocks = raw
    .trim()
    .split(/\r?\n(?:\s*\r?\n)+/)
    .map(block =>
      block
        .split(/\r?\n/)
        .map(line => line.trim())
        .filter(Boolean)
    )
    .filter(lines => lines.length > 0);
  return blocks.map(lines => lines.join(joiner)).join('\n');
};

/**
 * 提取第 1 条非空记录并按当前卡密格式模板执行分段映射预览，用于导入前核对列序与必填项。
 */
export const previewCardFormatMapping = (
  rawOrLines: string | string[],
  format?: Partial<CardFormat> | null
): CardFormatMappingPreview => {
  const lines = Array.isArray(rawOrLines) ? rawOrLines : rawOrLines.split(/\r?\n/);
  const sampleLine = lines.find(line => line.trim() !== '') ?? '';
  if (!sampleLine) {
    return {
      hasSample: false,
      sampleLine: '',
      structured: Boolean(format && format.mode === 'structured'),
      segmentCount: 0,
      expectedMin: format?.mode === 'structured' ? 2 : 1,
      expectedMax: format?.mode === 'structured' ? format.fields?.length ?? 0 : 1,
      mappings: [],
      extraSegments: [],
      valid: false,
    };
  }
  if (!format || format.mode !== 'structured' || !format.delimiter || !format.fields?.length) {
    return {
      hasSample: true,
      sampleLine,
      structured: false,
      segmentCount: 1,
      expectedMin: 1,
      expectedMax: 1,
      mappings: [],
      extraSegments: [],
      valid: true,
    };
  }

  const parts = sampleLine.split(format.delimiter);
  const fields = format.fields;
  const mappings: CardMappingFieldItem[] = fields.map((field, index) => {
    const value = (parts[index] ?? '').trim();
    return {
      index,
      label: field.label,
      value,
      required: Boolean(field.required),
      sensitive: Boolean(field.sensitive),
      missing: Boolean(field.required) && !value,
    };
  });
  const extraSegments = parts.length > fields.length ? parts.slice(fields.length) : [];
  let fallbackReason: CardFormatMappingPreview['fallbackReason'];
  if (parts.length < 2) {
    fallbackReason = 'TOO_FEW_SEGMENTS';
  } else if (parts.length > fields.length) {
    fallbackReason = 'TOO_MANY_SEGMENTS';
  } else if (mappings.some(item => item.missing)) {
    fallbackReason = 'MISSING_REQUIRED_FIELD';
  }

  return {
    hasSample: true,
    sampleLine,
    structured: true,
    segmentCount: parts.length,
    expectedMin: 2,
    expectedMax: fields.length,
    mappings,
    extraSegments,
    valid: !fallbackReason,
    fallbackReason,
  };
};
