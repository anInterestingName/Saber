import type { DeliveryUnit, NoticeMode, OrderDetail } from '@/api/commerce/selfService';

const MAX_REDEEM_URL_BYTES = 500;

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
 * 生成结构化的卡密交付纯文本内容，用于本地 TXT 导出。
 */
export const buildCardExportText = (
  detail: OrderDetail | null,
  units: DeliveryUnit[],
  steps: string[]
): string => {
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
    lines.push(`#${unit.unit_no} ${statusLabel} ${unit.card_content}`);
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
