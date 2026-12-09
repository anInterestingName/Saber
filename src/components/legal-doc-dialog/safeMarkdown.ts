import { isSafeLegalUrl } from '@/store/siteConfig';

export type LegalInlineToken =
  | { type: 'text'; text: string }
  | { type: 'strong'; text: string }
  | { type: 'code'; text: string }
  | { type: 'link'; text: string; href: string };

export type LegalMarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3; tokens: LegalInlineToken[] }
  | { type: 'paragraph'; lines: LegalInlineToken[][] }
  | { type: 'unordered-list'; items: LegalInlineToken[][] }
  | { type: 'ordered-list'; items: LegalInlineToken[][] }
  | { type: 'blockquote'; lines: LegalInlineToken[][] }
  | { type: 'divider' };

const INLINE_PATTERN = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\[[^\]\n]+\]\([^)\s\n]+\))/g;
const HEADING_PATTERN = /^(#{1,6})\s+(.+)$/;
const UNORDERED_LIST_PATTERN = /^\s*[-*+]\s+(.+)$/;
const ORDERED_LIST_PATTERN = /^\s*\d+\.\s+(.+)$/;
const BLOCKQUOTE_PATTERN = /^\s*>\s?(.*)$/;
const DIVIDER_PATTERN = /^(-{3,}|\*{3,}|_{3,})$/;

const pushTextToken = (tokens: LegalInlineToken[], text: string) => {
  if (!text) return;
  const previous = tokens[tokens.length - 1];
  if (previous && previous.type === 'text') {
    previous.text += text;
    return;
  }
  tokens.push({ type: 'text', text });
};

/**
 * 解析单行受控 Markdown 行内语法（粗体、行内代码与安全 HTTPS 链接）。
 * 所有原始 HTML 标签与非白名单协议链接（javascript:/data: 等）均降级为纯文本节点，杜绝 XSS。
 */
export const parseSafeInlineMarkdown = (
  line: string,
  allowLoopbackHttp?: boolean
): LegalInlineToken[] => {
  const tokens: LegalInlineToken[] = [];
  if (!line) return tokens;

  INLINE_PATTERN.lastIndex = 0;
  let lastIndex = 0;
  let match: RegExpExecArray | null = INLINE_PATTERN.exec(line);

  while (match !== null) {
    if (match.index > lastIndex) {
      pushTextToken(tokens, line.slice(lastIndex, match.index));
    }
    const raw = match[0];
    if (raw.startsWith('`') && raw.endsWith('`') && raw.length >= 2) {
      tokens.push({ type: 'code', text: raw.slice(1, -1) });
    } else if (raw.startsWith('**') && raw.endsWith('**') && raw.length >= 4) {
      tokens.push({ type: 'strong', text: raw.slice(2, -2) });
    } else if (raw.startsWith('[')) {
      const sepIndex = raw.indexOf('](');
      const label = sepIndex > 0 ? raw.slice(1, sepIndex) : raw;
      const href = sepIndex > 0 ? raw.slice(sepIndex + 2, -1).trim() : '';
      if (label && isSafeLegalUrl(href, allowLoopbackHttp)) {
        tokens.push({ type: 'link', text: label, href });
      } else {
        pushTextToken(tokens, label);
      }
    } else {
      pushTextToken(tokens, raw);
    }
    lastIndex = match.index + raw.length;
    match = INLINE_PATTERN.exec(line);
  }

  if (lastIndex < line.length) {
    pushTextToken(tokens, line.slice(lastIndex));
  }
  return tokens;
};

/**
 * 将条款正文解析为结构化安全 AST 块序列，供模板以纯文本插值渲染（严禁拼接 HTML 或使用 v-html）。
 */
export const parseSafeLegalMarkdown = (
  raw: string,
  allowLoopbackHttp?: boolean
): LegalMarkdownBlock[] => {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  const lines = raw.replace(/\r\n?/g, '\n').split('\n');
  const blocks: LegalMarkdownBlock[] = [];

  let paragraphLines: LegalInlineToken[][] = [];
  let unorderedItems: LegalInlineToken[][] = [];
  let orderedItems: LegalInlineToken[][] = [];
  let quoteLines: LegalInlineToken[][] = [];

  const flushParagraph = () => {
    if (paragraphLines.length > 0) {
      blocks.push({ type: 'paragraph', lines: paragraphLines });
      paragraphLines = [];
    }
  };

  const flushUnordered = () => {
    if (unorderedItems.length > 0) {
      blocks.push({ type: 'unordered-list', items: unorderedItems });
      unorderedItems = [];
    }
  };

  const flushOrdered = () => {
    if (orderedItems.length > 0) {
      blocks.push({ type: 'ordered-list', items: orderedItems });
      orderedItems = [];
    }
  };

  const flushQuote = () => {
    if (quoteLines.length > 0) {
      blocks.push({ type: 'blockquote', lines: quoteLines });
      quoteLines = [];
    }
  };

  const flushAll = () => {
    flushParagraph();
    flushUnordered();
    flushOrdered();
    flushQuote();
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      flushAll();
      continue;
    }

    if (DIVIDER_PATTERN.test(trimmed)) {
      flushAll();
      blocks.push({ type: 'divider' });
      continue;
    }

    const headingMatch = HEADING_PATTERN.exec(trimmed);
    if (headingMatch) {
      flushAll();
      const level = Math.min(3, headingMatch[1].length) as 1 | 2 | 3;
      blocks.push({
        type: 'heading',
        level,
        tokens: parseSafeInlineMarkdown(headingMatch[2].trim(), allowLoopbackHttp),
      });
      continue;
    }

    const unorderedMatch = UNORDERED_LIST_PATTERN.exec(line);
    if (unorderedMatch) {
      flushParagraph();
      flushOrdered();
      flushQuote();
      unorderedItems.push(parseSafeInlineMarkdown(unorderedMatch[1].trim(), allowLoopbackHttp));
      continue;
    }

    const orderedMatch = ORDERED_LIST_PATTERN.exec(line);
    if (orderedMatch) {
      flushParagraph();
      flushUnordered();
      flushQuote();
      orderedItems.push(parseSafeInlineMarkdown(orderedMatch[1].trim(), allowLoopbackHttp));
      continue;
    }

    const quoteMatch = BLOCKQUOTE_PATTERN.exec(line);
    if (quoteMatch) {
      flushParagraph();
      flushUnordered();
      flushOrdered();
      const quoteText = quoteMatch[1].trim();
      if (quoteText) {
        quoteLines.push(parseSafeInlineMarkdown(quoteText, allowLoopbackHttp));
      }
      continue;
    }

    flushUnordered();
    flushOrdered();
    flushQuote();
    paragraphLines.push(parseSafeInlineMarkdown(trimmed, allowLoopbackHttp));
  }

  flushAll();
  return blocks;
};
