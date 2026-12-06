import { t } from '@/lang';

export const positiveInt64 = (value: string) =>
  /^[1-9]\d{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n;

export const newRequestId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), byte =>
    byte.toString(16).padStart(2, '0')
  ).join('');

export const parseCardCsv = (bytes: ArrayBuffer) => {
  const lines = new TextDecoder('utf-8', { fatal: true }).decode(bytes).split(/\r?\n/);
  if (lines.at(-1) === '') lines.pop();
  const header = lines.shift() ?? '';
  const expectedHeader = t('commerce.inventory.csvHeader');
  const unquotedHeader =
    header.startsWith('"') && header.endsWith('"') ? header.slice(1, -1) : header;
  const isDefaultHeader = /^(\u5361\u5bc6|"\u5361\u5bc6")$/.test(header);
  if (
    (!isDefaultHeader && unquotedHeader !== expectedHeader) ||
    lines.length < 1 ||
    lines.length > 5000
  ) {
    throw new Error(t('commerce.inventory.csvFormatError', { header: expectedHeader }));
  }
  return lines.map((line, index) => {
    const quoted = /^"((?:[^"\r\n]|"")*)"$/.exec(line);
    if (quoted) return quoted[1].replaceAll('""', '"');
    if (!/[",\r\n]/.test(line)) return line;
    throw new Error(t('commerce.inventory.csvRowError', { row: index + 2 }));
  });
};

export const parseCardLines = (raw: string) => {
  const lines = raw.split(/\r?\n/);
  while (lines.length > 0 && lines[lines.length - 1].trim() === '') {
    lines.pop();
  }
  if (lines.length < 1 || lines.length > 5000) {
    throw new Error(t('commerce.inventory.manualLinesRangeError'));
  }
  return lines;
};

/**
 * 解析 UTF-8 纯文本（.txt）卡密文件：支持可选 BOM，逐行拆解并过滤尾部空行。
 */
export const parseCardTxt = (bytes: ArrayBuffer): string[] => {
  const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  const normalized = decoded.startsWith('\uFEFF') ? decoded.slice(1) : decoded;
  const lines = normalized.split(/\r?\n/);
  while (lines.length > 0 && lines[lines.length - 1].trim() === '') {
    lines.pop();
  }
  if (lines.length < 1 || lines.length > 5000) {
    throw new Error(t('commerce.inventory.txtLinesRangeError'));
  }
  return lines;
};

/**
 * 按文件扩展名自动选择 .txt 或 .csv 解析器（均强制 UTF-8 校验）。
 */
export const parseCardFile = (fileName: string, bytes: ArrayBuffer): string[] => {
  if (fileName.trim().toLowerCase().endsWith('.txt')) {
    return parseCardTxt(bytes);
  }
  return parseCardCsv(bytes);
};
