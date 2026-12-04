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
