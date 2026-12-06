import type { TagProps } from 'element-plus';
import type { RechargeOrder } from '@/api/commerce/payment';
import type {
  PromoBatchCreateMode,
  PromoBatchState,
  PromoBenefitType,
  PromoCampaign,
  PromoCampaignState,
  PromoCodeState,
  PromoPricingModeScope,
  PromoUsageState,
} from '@/api/commerce/promo';
import { t } from '@/lang';
import { fenToYuanInput, formatRechargeMoney, yuanTextToFen } from './rechargePresentation';

export { fenToYuanInput, formatRechargeMoney, yuanTextToFen };

/** 活动最低实付默认建议值（¥1.00 = 100 分）。 */
export const DEFAULT_PROMO_MIN_PAYABLE_FEN = '100';
/** 支付通道硬底线最低实付（¥0.01 = 1 分）。 */
export const MIN_PROMO_MIN_PAYABLE_FEN = '1';
/** 活动最低实付可配置上限（¥1,000,000.00 = 100_000_000 分）。 */
export const MAX_PROMO_MIN_PAYABLE_FEN = '100000000';
/** 现金折扣实付万分比合法区间 [1, 9999]。 */
export const MIN_PROMO_DISCOUNT_BPS = 1;
export const MAX_PROMO_DISCOUNT_BPS = 9999;
/** 比例加赠积分万分比合法区间 [1, 100000]（0.01% ~ 1000%）。 */
export const MIN_PROMO_BONUS_BPS = 1;
export const MAX_PROMO_BONUS_BPS = 100000;
/** 单批随机生成优惠码数量上限。 */
export const MAX_PROMO_GENERATED_COUNT = 5000;
/** 优惠码展示文本（含前缀与分隔横杠）最大长度。 */
export const MAX_PROMO_DISPLAY_LENGTH = 40;

const UNSIGNED_INT_PATTERN = /^[0-9]+$/;
const ZERO_YUAN_PATTERN = /^0+(?:\.0{1,2})?$/;
const FOLD_TEXT_PATTERN = /^(\d{1,2})(?:\.(\d{1,3}))?$/;
const PERCENT_TEXT_PATTERN = /^(\d{1,4})(?:\.(\d{1,2}))?$/;
const NORMALIZED_CODE_PATTERN = /^[A-Z0-9]{4,32}$/;
const CUSTOM_DISPLAY_CODE_PATTERN = /^[A-Z0-9]+(?:-[A-Z0-9]+)*$/;
const PROMO_PREFIX_PATTERN = /^[A-Z0-9]{1,12}-?$/;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_PATTERN = /[\u0000-\u001f\u007f]/g;

export interface PromoStatusMeta {
  label: string;
  tagType: TagProps['type'];
  hint?: string;
}

export interface MinPayableDisplay {
  fen: string;
  amountText: string;
  isDefault: boolean;
  label: string;
  badgeLabel: string;
}

export interface PromoBenefitRule {
  benefit_type: PromoBenefitType;
  discount_fen?: string;
  discount_bps?: number;
  max_discount_fen?: string;
  bonus_points?: string;
  bonus_bps?: number;
  max_bonus_points?: string;
  min_order_amount_fen?: string;
}

const parseNonNegativeBigInt = (raw?: string | number | null): bigint | null => {
  if (raw === null || raw === undefined) return null;
  const trimmed = String(raw).trim();
  if (!UNSIGNED_INT_PATTERN.test(trimmed)) return null;
  try {
    return BigInt(trimmed);
  } catch {
    return null;
  }
};

const hasPositiveBigInt = (raw?: string | number | null): boolean => {
  const val = parseNonNegativeBigInt(raw);
  return val !== null && val > 0n;
};

/**
 * 将人民币「元」文本严格转换为非负整数「分」十进制字符串（允许 0 / 0.00）。
 * 正数部分直接复用 rechargePresentation.ts 的纯 BigInt 转换，杜绝浮点精度丢失。
 */
export const yuanTextToNonNegativeFen = (raw: string): string | null => {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (ZERO_YUAN_PATTERN.test(trimmed)) return '0';
  return yuanTextToFen(trimmed);
};

/**
 * 校验最低实付金额（分）是否位于后端契约允许的 [1, 100000000] 区间。
 */
export const isValidMinPayableFen = (fen?: string | null): boolean => {
  const val = parseNonNegativeBigInt(fen);
  return (
    val !== null &&
    val >= BigInt(MIN_PROMO_MIN_PAYABLE_FEN) &&
    val <= BigInt(MAX_PROMO_MIN_PAYABLE_FEN)
  );
};

/**
 * 以纯 BigInt 将整数「分」格式化为紧凑金额文案：
 * 整元省略小数位（如 10000 -> ¥100），含角分保留两位小数（如 1050 -> ¥10.50、1 -> ¥0.01）。
 */
export const formatPromoAmountCompact = (fen?: string | null): string => {
  const val = parseNonNegativeBigInt(fen);
  if (val === null) return '—';
  const canonical = val.toString();
  if (val % 100n === 0n) {
    return `¥${fenToYuanInput(canonical)}`;
  }
  return formatRechargeMoney(canonical);
};

/**
 * 纯 BigInt 千分位格式化积分数值，避免超过 Number.MAX_SAFE_INTEGER 时精度丢失。
 */
export const formatPromoPoints = (raw?: string | number | null): string => {
  const val = parseNonNegativeBigInt(raw);
  if (val === null) return '—';
  return val.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
};

/**
 * 将中文「折数」文本（如 "8.5"、"8"、"8.85"、"0.001"）严格按整数转换为实付万分比基点 [1, 9999]。
 */
export const discountFoldTextToBps = (raw: string): number | null => {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const match = FOLD_TEXT_PATTERN.exec(trimmed);
  if (!match) return null;
  const whole = Number.parseInt(match[1], 10);
  const frac = Number.parseInt((match[2] ?? '').padEnd(3, '0'), 10);
  const bps = whole * 1000 + frac;
  if (!Number.isInteger(bps) || bps < MIN_PROMO_DISCOUNT_BPS || bps > MAX_PROMO_DISCOUNT_BPS) {
    return null;
  }
  return bps;
};

/**
 * 将实付万分比基点 [1, 9999] 转换为适合表单编辑的标准折数文本（如 8500 -> "8.5"，8000 -> "8"）。
 */
export const discountBpsToFoldText = (bps: number): string => {
  if (!Number.isInteger(bps) || bps < MIN_PROMO_DISCOUNT_BPS || bps > MAX_PROMO_DISCOUNT_BPS) {
    return '';
  }
  const whole = Math.trunc(bps / 1000);
  const rem = bps % 1000;
  if (rem === 0) return String(whole);
  return `${whole}.${String(rem).padStart(3, '0').replace(/0+$/, '')}`;
};

/**
 * 将实付万分比基点格式化为中文习惯折数展示（如 8000 -> "8"，8500 -> "85"，8850 -> "8.85"，500 -> "0.5"）。
 */
export const formatDiscountFoldDisplay = (bps: number): string => {
  if (!Number.isInteger(bps) || bps < MIN_PROMO_DISCOUNT_BPS || bps > MAX_PROMO_DISCOUNT_BPS) {
    return '';
  }
  if (bps % 1000 === 0) return String(Math.trunc(bps / 1000));
  if (bps >= 1000 && bps % 100 === 0) return String(Math.trunc(bps / 100));
  return discountBpsToFoldText(bps);
};

/**
 * 将百分比文本（如 "20"、"12.5"、"0.01"）严格按整数转换为万分比基点（1% = 100 bps）。
 */
export const percentTextToBps = (
  raw: string,
  bounds: { minBps?: number; maxBps?: number } = {}
): number | null => {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const match = PERCENT_TEXT_PATTERN.exec(trimmed);
  if (!match) return null;
  const whole = Number.parseInt(match[1], 10);
  const frac = Number.parseInt((match[2] ?? '').padEnd(2, '0'), 10);
  const bps = whole * 100 + frac;
  const minBps = bounds.minBps ?? MIN_PROMO_BONUS_BPS;
  const maxBps = bounds.maxBps ?? MAX_PROMO_BONUS_BPS;
  if (!Number.isInteger(bps) || bps < minBps || bps > maxBps) {
    return null;
  }
  return bps;
};

/**
 * 将非负整数万分比基点格式化为去尾零百分比文本（如 2000 -> "20"，1250 -> "12.5"，1 -> "0.01"）。
 */
export const bpsToPercentText = (bps: number): string => {
  if (!Number.isInteger(bps) || bps < 0) return '';
  const whole = Math.trunc(bps / 100);
  const rem = bps % 100;
  if (rem === 0) return String(whole);
  return `${whole}.${String(rem).padStart(2, '0').replace(/0+$/, '')}`;
};

/**
 * 将「减免百分比」文本（如 "15" 表示减 15%，即 85 折）严格按整数转换为实付万分比 discount_bps（8500）。
 */
export const discountOffPercentTextToBps = (raw: string): number | null => {
  const offBps = percentTextToBps(raw, {
    minBps: MIN_PROMO_DISCOUNT_BPS,
    maxBps: MAX_PROMO_DISCOUNT_BPS,
  });
  if (offBps === null) return null;
  return 10000 - offBps;
};

/**
 * 将实付万分比 discount_bps 转换为减免百分比文本（如 8500 -> "15"，9999 -> "0.01"）。
 */
export const discountBpsToOffPercentText = (bps: number): string => {
  if (!Number.isInteger(bps) || bps < MIN_PROMO_DISCOUNT_BPS || bps > MAX_PROMO_DISCOUNT_BPS) {
    return '';
  }
  return bpsToPercentText(10000 - bps);
};

/**
 * 按当前语言习惯格式化现金折扣力度（中文如 "85 折"，英文如 "15% off"）。
 */
export const formatDiscountRateLabel = (bps: number): string => {
  if (!Number.isInteger(bps) || bps < MIN_PROMO_DISCOUNT_BPS || bps > MAX_PROMO_DISCOUNT_BPS) {
    return '';
  }
  if (t('commerce.promo.benefit.discountStyle') === 'fold') {
    return t('commerce.promo.benefit.discountFold', {
      value: formatDiscountFoldDisplay(bps),
    });
  }
  return t('commerce.promo.benefit.discountOffPercent', {
    value: discountBpsToOffPercentText(bps),
  });
};

export const promoBenefitTypeLabel = (type?: PromoBenefitType | string): string => {
  if (
    type === 'CASH_OFF' ||
    type === 'CASH_DISCOUNT' ||
    type === 'BONUS_POINTS_FIXED' ||
    type === 'BONUS_POINTS_PCT'
  ) {
    return t(`commerce.promo.benefitType.${type}`);
  }
  return type || '—';
};

export const promoPricingModeLabel = (mode?: PromoPricingModeScope | string): string => {
  if (mode === 'ALL' || mode === 'PACKAGE' || mode === 'CUSTOM') {
    return t(`commerce.promo.pricingMode.${mode}`);
  }
  return mode || '—';
};

export const promoBatchCreateModeLabel = (mode?: PromoBatchCreateMode | string): string => {
  if (mode === 'CUSTOM' || mode === 'GENERATED') {
    return t(`commerce.promo.batchCreateMode.${mode}`);
  }
  return mode || '—';
};

/**
 * 渲染 4 种优惠玩法的可读摘要文案（如“满 ¥100 减 ¥20”“85 折（最高减 ¥30）”“额外加赠 200 积分”“额外加赠 20% 积分”）。
 */
export const formatPromoBenefitSummary = (
  rule:
    | Pick<
        PromoCampaign,
        | 'benefit_type'
        | 'discount_fen'
        | 'discount_bps'
        | 'max_discount_fen'
        | 'bonus_points'
        | 'bonus_bps'
        | 'max_bonus_points'
        | 'min_order_amount_fen'
      >
    | PromoBenefitRule
): string => {
  const hasMin = hasPositiveBigInt(rule.min_order_amount_fen);
  const min = hasMin ? formatPromoAmountCompact(rule.min_order_amount_fen) : '';

  switch (rule.benefit_type) {
    case 'CASH_OFF': {
      if (!hasPositiveBigInt(rule.discount_fen)) return promoBenefitTypeLabel(rule.benefit_type);
      const discount = formatPromoAmountCompact(rule.discount_fen);
      return hasMin
        ? t('commerce.promo.benefit.cashOffWithMin', { min, discount })
        : t('commerce.promo.benefit.cashOff', { discount });
    }
    case 'CASH_DISCOUNT': {
      const rate = formatDiscountRateLabel(rule.discount_bps ?? 0);
      if (!rate) return promoBenefitTypeLabel(rule.benefit_type);
      const hasCap = hasPositiveBigInt(rule.max_discount_fen);
      const cap = hasCap ? formatPromoAmountCompact(rule.max_discount_fen) : '';
      if (hasMin && hasCap) {
        return t('commerce.promo.benefit.cashDiscountWithMinCapped', { min, rate, cap });
      }
      if (hasMin) {
        return t('commerce.promo.benefit.cashDiscountWithMin', { min, rate });
      }
      if (hasCap) {
        return t('commerce.promo.benefit.cashDiscountCapped', { rate, cap });
      }
      return t('commerce.promo.benefit.cashDiscount', { rate });
    }
    case 'BONUS_POINTS_FIXED': {
      if (!hasPositiveBigInt(rule.bonus_points)) return promoBenefitTypeLabel(rule.benefit_type);
      const points = formatPromoPoints(rule.bonus_points);
      return hasMin
        ? t('commerce.promo.benefit.bonusPointsFixedWithMin', { min, points })
        : t('commerce.promo.benefit.bonusPointsFixed', { points });
    }
    case 'BONUS_POINTS_PCT': {
      const bps = rule.bonus_bps ?? 0;
      if (!Number.isInteger(bps) || bps < MIN_PROMO_BONUS_BPS || bps > MAX_PROMO_BONUS_BPS) {
        return promoBenefitTypeLabel(rule.benefit_type);
      }
      const percent = bpsToPercentText(bps);
      const hasCap = hasPositiveBigInt(rule.max_bonus_points);
      const cap = hasCap ? formatPromoPoints(rule.max_bonus_points) : '';
      if (hasMin && hasCap) {
        return t('commerce.promo.benefit.bonusPointsPctWithMinCapped', { min, percent, cap });
      }
      if (hasMin) {
        return t('commerce.promo.benefit.bonusPointsPctWithMin', { min, percent });
      }
      if (hasCap) {
        return t('commerce.promo.benefit.bonusPointsPctCapped', { percent, cap });
      }
      return t('commerce.promo.benefit.bonusPointsPct', { percent });
    }
  }
};

/**
 * 判断最低实付金额是否为默认推荐值（100 分 = ¥1.00）。
 */
export const isDefaultMinPayable = (minPayableFen?: string | null): boolean => {
  const val = parseNonNegativeBigInt(minPayableFen);
  return val === BigInt(DEFAULT_PROMO_MIN_PAYABLE_FEN);
};

/**
 * 生成活动最低实付展示信息，明确区分默认（¥1.00）与自定义（如 ¥0.01 / ¥5.00）。
 */
export const formatMinPayableSummary = (minPayableFen?: string | null): MinPayableDisplay => {
  const parsed = parseNonNegativeBigInt(minPayableFen);
  const fen =
    parsed !== null && parsed >= BigInt(MIN_PROMO_MIN_PAYABLE_FEN)
      ? parsed.toString()
      : DEFAULT_PROMO_MIN_PAYABLE_FEN;
  const amountText = formatRechargeMoney(fen);
  const isDefault = fen === DEFAULT_PROMO_MIN_PAYABLE_FEN;
  return {
    fen,
    amountText,
    isDefault,
    label: isDefault
      ? t('commerce.promo.minPayableDefault', { amount: amountText })
      : t('commerce.promo.minPayableCustom', { amount: amountText }),
    badgeLabel: isDefault
      ? t('commerce.promo.minPayableDefaultTag')
      : t('commerce.promo.minPayableCustomTag'),
  };
};

/**
 * 格式化消费门槛展示文本（0 或空时展示「无门槛」）。
 */
export const formatMinOrderThreshold = (minOrderAmountFen?: string | null): string => {
  if (!hasPositiveBigInt(minOrderAmountFen)) return t('commerce.promo.noThreshold');
  return t('commerce.promo.minOrderThreshold', {
    amount: formatPromoAmountCompact(minOrderAmountFen),
  });
};

/**
 * 格式化触发最低实付托底时的买家提示文案。
 */
export const formatCappedMinPayableHint = (minPayableFen?: string | null): string => {
  const { amountText } = formatMinPayableSummary(minPayableFen);
  return t('commerce.promo.cappedByMinPayableHint', { amount: amountText });
};

export const promoCampaignStateMeta = (state?: PromoCampaignState | string): PromoStatusMeta => {
  switch (state) {
    case 'DRAFT':
      return { label: t('commerce.promo.campaignState.DRAFT'), tagType: 'info' };
    case 'ACTIVE':
      return { label: t('commerce.promo.campaignState.ACTIVE'), tagType: 'success' };
    case 'PAUSED':
      return { label: t('commerce.promo.campaignState.PAUSED'), tagType: 'warning' };
    case 'ENDED':
      return { label: t('commerce.promo.campaignState.ENDED'), tagType: 'info' };
    default:
      return { label: state || '—', tagType: 'info' };
  }
};

export const promoBatchStateMeta = (state?: PromoBatchState | string): PromoStatusMeta => {
  switch (state) {
    case 'ACTIVE':
      return { label: t('commerce.promo.batchState.ACTIVE'), tagType: 'success' };
    case 'REVOKED':
      return { label: t('commerce.promo.batchState.REVOKED'), tagType: 'danger' };
    default:
      return { label: state || '—', tagType: 'info' };
  }
};

export const promoCodeStateMeta = (state?: PromoCodeState | string): PromoStatusMeta => {
  switch (state) {
    case 'ACTIVE':
      return { label: t('commerce.promo.codeState.ACTIVE'), tagType: 'success' };
    case 'REVOKED':
      return { label: t('commerce.promo.codeState.REVOKED'), tagType: 'danger' };
    default:
      return { label: state || '—', tagType: 'info' };
  }
};

export const promoUsageStateMeta = (state?: PromoUsageState | string): PromoStatusMeta => {
  switch (state) {
    case 'RESERVED':
      return { label: t('commerce.promo.usageState.RESERVED'), tagType: 'warning' };
    case 'COMMITTED':
      return { label: t('commerce.promo.usageState.COMMITTED'), tagType: 'success' };
    case 'RELEASED':
      return { label: t('commerce.promo.usageState.RELEASED'), tagType: 'info' };
    case 'LATE_COMMITTED':
      return {
        label: t('commerce.promo.usageState.LATE_COMMITTED'),
        tagType: 'danger',
        hint: t('commerce.promo.usageStateHint.LATE_COMMITTED'),
      };
    default:
      return { label: state || '—', tagType: 'info' };
  }
};

export const promoReleaseReasonLabel = (reason?: string | null): string => {
  const trimmed = (reason ?? '').trim();
  if (!trimmed) return '—';
  if (trimmed === 'BUYER_CANCELLED' || trimmed === 'PAYMENT_CLOSED' || trimmed === 'EPAY_TIMEOUT') {
    return t(`commerce.promo.releaseReason.${trimmed}`);
  }
  return trimmed;
};

/**
 * 优惠码前端输入预处理：去除所有空白（含全角空格）与连字符 '-' 并转为大写。
 * 仅用于体验优化，保留非法字符不静默吞掉，权威规范化与校验由服务端承担。
 */
export const normalizePromoCodeInput = (raw?: string | null): string => {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\s\u3000-]+/g, '').toUpperCase();
};

/**
 * 校验优惠码预处理后是否满足基础长度与字符集要求（4~32 位 ASCII 字母或数字，适用于买家端输入）。
 */
export const isPromoCodeFormatValid = (raw?: string | null): boolean =>
  NORMALIZED_CODE_PATTERN.test(normalizePromoCodeInput(raw));

/**
 * 严格校验管理端自定义指定展示码，与后端 promocode.NormalizeCustomDisplay 保持一致：
 * 仅允许 ASCII [A-Za-z0-9-]、禁止空白字符、不以 '-' 起止、无连续 '--'、
 * 展示长度 <= 40 且去除 '-' 后规范长度在 4~32 之间。
 */
export const isCustomPromoDisplayCodeValid = (raw?: string | null): boolean => {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim().toUpperCase();
  if (!trimmed || trimmed.length > MAX_PROMO_DISPLAY_LENGTH) return false;
  if (!CUSTOM_DISPLAY_CODE_PATTERN.test(trimmed)) return false;
  return NORMALIZED_CODE_PATTERN.test(trimmed.replace(/-/g, ''));
};

/**
 * 随机码前缀输入预处理：去除首尾空白并转大写。
 */
export const normalizePromoPrefixInput = (raw?: string | null): string => {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase();
};

/**
 * 校验随机码前缀（留空合法，否则须为 1~12 位大写字母或数字，末尾允许一个 '-'）。
 */
export const isPromoPrefixValid = (raw?: string | null): boolean => {
  const normalized = normalizePromoPrefixInput(raw);
  return normalized === '' || PROMO_PREFIX_PATTERN.test(normalized);
};

const sanitizeExportFilename = (raw: string): string => {
  const strippedControls = raw.replace(CONTROL_CHARS_PATTERN, '').trim();
  if (!strippedControls) return '';
  const segments = strippedControls.split(/[/\\]+/).filter(Boolean);
  const basename = (segments[segments.length - 1] ?? '')
    .trim()
    .replace(/^"+|"+$/g, '')
    .trim();
  if (!basename || basename === '.' || basename === '..') return '';
  return basename;
};

/**
 * 安全解析 CSV 导出响应的 Content-Disposition 文件名：
 * 优先解析 RFC 5987 filename*=UTF-8''...，次选 filename="..." / filename=...，
 * 过滤路径穿越、控制字符与非法编码，异常时安全回退至 fallback。
 */
export const parsePromoExportFilename = (
  disposition?: string | null,
  fallback = 'promo-codes.csv'
): string => {
  if (typeof disposition !== 'string' || !disposition.trim()) return fallback;

  const extMatch = /(?:^|;\s*)filename\*\s*=\s*([^;\r\n]+)/i.exec(disposition);
  if (extMatch?.[1]) {
    const rawExt = extMatch[1].trim().replace(/^"(.*)"$/, '$1');
    const rfc5987 = /^utf-?8'[^']*'(.*)$/i.exec(rawExt);
    if (rfc5987?.[1]) {
      try {
        const decoded = decodeURIComponent(rfc5987[1]);
        const safe = sanitizeExportFilename(decoded);
        if (safe) return safe;
      } catch {
        // 非法百分号编码时回退至普通 filename 参数或默认文件名
      }
    }
  }

  const plainMatch = /(?:^|;\s*)filename\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^;\r\n]+))/i.exec(
    disposition
  );
  if (plainMatch) {
    const rawPlain =
      plainMatch[1] !== undefined
        ? plainMatch[1].replace(/\\(.)/g, '$1')
        : (plainMatch[2] ?? '').trim();
    const safe = sanitizeExportFilename(rawPlain);
    if (safe) return safe;
  }

  return fallback;
};

export const hasPromoDiscount = (
  order?: Pick<RechargeOrder, 'discount_amount_fen'> | null
): boolean => hasPositiveBigInt(order?.discount_amount_fen);

export const hasPromoBonusPoints = (
  order?: Pick<RechargeOrder, 'promo_bonus_points'> | null
): boolean => hasPositiveBigInt(order?.promo_bonus_points);

export const hasPromoApplied = (
  order?: Pick<RechargeOrder, 'promo_code' | 'discount_amount_fen' | 'promo_bonus_points'> | null
): boolean =>
  Boolean(order?.promo_code?.trim()) || hasPromoDiscount(order) || hasPromoBonusPoints(order);
