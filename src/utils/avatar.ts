export interface AvatarNameSource {
  realName?: string | null;
  nickName?: string | null;
  name?: string | null;
  account?: string | null;
}

export interface AvatarTextOptions {
  /** 紧凑模式（如 22px 侧栏极小头像）：宽字符语种收敛为 1 字。 */
  compact?: boolean;
}

const WIDE_CHAR_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const WIDE_CHARS_GLOBAL_RE =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu;
const TRAILING_NOTE_RE = /\s*(?:\([^()]*\)|（[^（）]*）|\[[^[\]]*\])\s*$/;
const OUTER_WRAPPED_RE = /^(?:\(([^()]*)\)|（([^（）]*)）|\[([^[\]]*)\])$/;
const CAMEL_BOUNDARY_RE = /([\p{Ll}\p{N}])(\p{Lu})/gu;
const NON_ALNUM_SPLIT_RE = /[^\p{L}\p{N}]+/u;
const STARTS_WITH_LETTER_RE = /^\p{L}/u;

const stripEmailDomain = (value: string): string => {
  const atIndex = value.indexOf('@');
  if (atIndex > 0) return value.slice(0, atIndex).trim();
  return value;
};

const normalizeCandidate = (raw: string | null | undefined): string => {
  if (typeof raw !== 'string') return '';
  let text = raw.trim();
  if (!text) return '';

  text = stripEmailDomain(text);
  if (!text) return '';

  // 优先剥离尾部括号备注（如 "李四(Admin)"、"王小明（研发部）"、"John Doe [Ops]"）
  let stripped = text;
  while (TRAILING_NOTE_RE.test(stripped)) {
    const next = stripped.replace(TRAILING_NOTE_RE, '').trim();
    if (!next) break;
    stripped = next;
  }

  // 若整串仅由括号包裹（如 "(测试)"），则解包保留内部有效文本
  if (stripped === text) {
    const wrapped = OUTER_WRAPPED_RE.exec(stripped);
    if (wrapped) {
      const inner = (wrapped[1] ?? wrapped[2] ?? wrapped[3] ?? '').trim();
      if (inner) stripped = inner;
    }
  } else {
    text = stripped;
  }

  if (stripped !== text) return stripped;
  return text;
};

/** 判断文本中是否包含宽字符语种（汉字、日文假名、韩文）。 */
export const isWideAvatarText = (text: string): boolean => WIDE_CHAR_RE.test(text);

/** 按飞书/钉钉双字自适应规则从单个名称文本提取 0~2 个头像显示字符。 */
export const extractAvatarInitials = (
  raw: string | null | undefined,
  options?: AvatarTextOptions
): string => {
  const normalized = normalizeCandidate(raw);
  if (!normalized) return '';

  const compact = Boolean(options?.compact);
  const wideChars = normalized.match(WIDE_CHARS_GLOBAL_RE);

  if (wideChars && wideChars.length > 0) {
    if (compact || wideChars.length === 1) return wideChars[0];
    if (wideChars.length <= 4) return wideChars.slice(-2).join('');
    return wideChars.slice(0, 2).join('');
  }

  const spaced = normalized.replace(CAMEL_BOUNDARY_RE, '$1 $2');
  const tokens = spaced.split(NON_ALNUM_SPLIT_RE).filter(Boolean);
  if (tokens.length === 0) return '';

  const letterTokens = tokens.filter(token => STARTS_WITH_LETTER_RE.test(token));
  const effectiveTokens = letterTokens.length > 0 ? letterTokens : tokens;

  if (effectiveTokens.length >= 2) {
    const first = Array.from(effectiveTokens[0])[0] ?? '';
    const second = Array.from(effectiveTokens[1])[0] ?? '';
    return `${first}${second}`.toUpperCase();
  }

  return Array.from(effectiveTokens[0]).slice(0, 2).join('').toUpperCase();
};

/**
 * 按「真实姓名 → 昵称 → 账号」顺序解析默认文字头像字符。
 * 所有字段均无效时返回空字符串，由展示组件回退为通用用户图标。
 */
export const resolveAvatarText = (
  source: AvatarNameSource | string | null | undefined,
  options?: AvatarTextOptions
): string => {
  if (typeof source === 'string') {
    return extractAvatarInitials(source, options);
  }
  if (!source) return '';

  const candidates = [source.realName, source.nickName, source.name, source.account];
  for (const candidate of candidates) {
    const text = extractAvatarInitials(candidate, options);
    if (text) return text;
  }
  return '';
};
