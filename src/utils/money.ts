const YUAN_TEXT_PATTERN = /^\d{1,32}(?:\.(\d{1,2}))?$/;
const ZERO_YUAN_PATTERN = /^0+(?:\.0{1,2})?$/;
const INTEGER_PATTERN = /^-?\d+$/;

/**
 * 安全解析整数分值为 BigInt，拒绝小数、非安全浮点及非法字符串。
 */
export const parseBigIntSafe = (raw?: string | number | bigint | null): bigint | null => {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'bigint') return raw;
  if (typeof raw === 'number') {
    if (!Number.isSafeInteger(raw)) return null;
    return BigInt(raw);
  }
  const text = raw.trim();
  if (!INTEGER_PATTERN.test(text)) return null;
  try {
    return BigInt(text);
  } catch {
    return null;
  }
};

/**
 * 将人民币「元」文本严格转换为正整数「分」十进制字符串（最多 2 位小数，禁止 0 或负数）。
 * 全程使用字符串与 BigInt 运算，避免 parseFloat * 100 的浮点精度丢失。
 */
export const yuanTextToFen = (raw: string): string | null => {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const match = YUAN_TEXT_PATTERN.exec(trimmed);
  if (!match) return null;
  const dotIndex = trimmed.indexOf('.');
  const wholePart = dotIndex === -1 ? trimmed : trimmed.slice(0, dotIndex);
  const fracPart = match[1] ? match[1].padEnd(2, '0') : '00';
  const totalFen = BigInt(wholePart) * 100n + BigInt(fracPart);
  if (totalFen <= 0n) return null;
  return totalFen.toString();
};

/**
 * 将人民币「元」文本严格转换为非负整数「分」十进制字符串（允许 0 / 0.0 / 0.00，最多 2 位小数）。
 */
export const nonNegativeYuanTextToFen = (raw: string): string | null => {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (ZERO_YUAN_PATTERN.test(trimmed)) return '0';
  return yuanTextToFen(trimmed);
};

/**
 * 将整数「分」格式化为适合表单输入框编辑的人民币「元」文本（去除尾部无意义 0）。
 * 例："1980" -> "19.8"，"5000" -> "50"，"0" -> "0"。
 */
export const fenToYuanInput = (fen: string | number | bigint | null | undefined): string => {
  const value = parseBigIntSafe(fen);
  if (value === null) return '';
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const whole = abs / 100n;
  const rem = abs % 100n;
  const sign = negative ? '-' : '';
  if (rem === 0n) return `${sign}${whole.toString()}`;
  const frac = rem.toString().padStart(2, '0').replace(/0+$/, '');
  return `${sign}${whole.toString()}.${frac}`;
};

/**
 * 纯 BigInt 整数分→人民币展示格式化（固定两位小数，100 分 = ¥1.00）。
 * 例："100" -> "¥1.00"，"1" -> "¥0.01"，"-5" -> "-¥0.05"。
 */
export const formatBalanceMoney = (raw?: string | number | bigint | null): string => {
  const val = parseBigIntSafe(raw);
  if (val === null) return raw !== undefined && raw !== null && raw !== '' ? String(raw) : '—';
  const negative = val < 0n;
  const abs = negative ? -val : val;
  const yuan = abs / 100n;
  const fen = abs % 100n;
  return `${negative ? '-' : ''}¥${yuan.toString()}.${fen.toString().padStart(2, '0')}`;
};

/**
 * 带正负号的纯 BigInt 人民币展示格式化（正数前缀 +¥，0 为 ¥0.00，负数前缀 -¥）。
 */
export const formatSignedBalanceMoney = (raw?: string | number | bigint | null): string => {
  const val = parseBigIntSafe(raw);
  if (val === null) return raw !== undefined && raw !== null && raw !== '' ? String(raw) : '—';
  return val > 0n ? `+${formatBalanceMoney(val)}` : formatBalanceMoney(val);
};
