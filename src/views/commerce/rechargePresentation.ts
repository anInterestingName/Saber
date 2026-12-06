import type {
  CustomRechargePolicy,
  DirectPurchaseCheckout,
  OrderScene,
  PaymentChannel,
  PaymentCredentialField,
  PaymentMerchant,
  PaymentMethod,
  RechargeCheckout,
  RechargeOrder,
  RechargePackage,
  RechargeRefundState,
  RechargeTerminal,
  UserRefundTicket,
} from '@/api/commerce/payment';

/** 与后端 BE-03 保持一致的单笔充值积分上限（10_000_000_000_000_000）。 */
export const MAX_RECHARGE_POINTS = 10000000000000000n;

const YUAN_TEXT_PATTERN = /^\d{1,32}(?:\.(\d{1,2}))?$/;
const UNSIGNED_INT_PATTERN = /^[0-9]+$/;
const SIGNED_INT_PATTERN = /^-?[0-9]+$/;

const parsePositiveBigInt = (raw?: string | null): bigint | null => {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!UNSIGNED_INT_PATTERN.test(trimmed)) return null;
  const value = BigInt(trimmed);
  return value > 0n ? value : null;
};

/**
 * 将人民币「元」文本严格转换为正整数「分」十进制字符串。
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
 * 将整数「分」十进制字符串格式化为适合表单输入框编辑的「元」字符串（去除尾部无意义 0）。
 */
export const fenToYuanInput = (fen: string): string => {
  if (typeof fen !== 'string') return '';
  const trimmed = fen.trim();
  if (!SIGNED_INT_PATTERN.test(trimmed)) return '';
  const value = BigInt(trimmed);
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const whole = abs / 100n;
  const rem = abs % 100n;
  const sign = negative ? '-' : '';
  if (rem === 0n) return `${sign}${whole.toString()}`;
  const frac = rem.toString().padStart(2, '0').replace(/0+$/, '');
  return `${sign}${whole.toString()}.${frac}`;
};

export interface CustomRechargeQuote {
  valid: boolean;
  errorKey: string;
  amountFen: string;
  basePoints: string;
  bonusPoints: string;
  bonusPercent: number;
  matchedPackageName: string;
  totalPoints: string;
}

const invalidCustomQuote = (errorKey: string, amountFen = ''): CustomRechargeQuote => ({
  valid: false,
  errorKey,
  amountFen,
  basePoints: '0',
  bonusPoints: '0',
  bonusPercent: 0,
  matchedPackageName: '',
  totalPoints: '0',
});

/**
 * 与后端 BE-03 完全对齐的自定义金额纯整数计价与满额阶梯加赠计算器。
 */
export const calculateCustomRechargeQuote = (
  amountFen: string,
  policy: CustomRechargePolicy | null | undefined,
  packages: readonly RechargePackage[] = []
): CustomRechargeQuote => {
  if (!policy || !policy.enabled) {
    return invalidCustomQuote('commerce.recharge.customDisabled');
  }
  const pointsPerYuan = parsePositiveBigInt(policy.points_per_yuan);
  const minAmountFen = parsePositiveBigInt(policy.min_amount_fen);
  const maxAmountFen = parsePositiveBigInt(policy.max_amount_fen);
  if (
    pointsPerYuan === null ||
    minAmountFen === null ||
    maxAmountFen === null ||
    maxAmountFen < minAmountFen
  ) {
    return invalidCustomQuote('commerce.recharge.customPolicyInvalid');
  }

  const trimmedAmount = typeof amountFen === 'string' ? amountFen.trim() : '';
  if (!trimmedAmount) {
    return invalidCustomQuote('commerce.recharge.customAmountRequired');
  }
  const amount = parsePositiveBigInt(trimmedAmount);
  if (amount === null) {
    return invalidCustomQuote('commerce.recharge.customAmountInvalid');
  }
  const normalizedAmountFen = amount.toString();

  if (amount < minAmountFen) {
    return invalidCustomQuote('commerce.recharge.customBelowMin', normalizedAmountFen);
  }
  if (amount > maxAmountFen) {
    return invalidCustomQuote('commerce.recharge.customAboveMax', normalizedAmountFen);
  }
  if (policy.integer_yuan_only && amount % 100n !== 0n) {
    return invalidCustomQuote('commerce.recharge.customIntegerOnly', normalizedAmountFen);
  }

  const basePoints = (amount * pointsPerYuan) / 100n;
  if (basePoints <= 0n) {
    return invalidCustomQuote('commerce.recharge.customPointsTooSmall', normalizedAmountFen);
  }
  if (basePoints > MAX_RECHARGE_POINTS) {
    return invalidCustomQuote('commerce.recharge.customPointsOverflow', normalizedAmountFen);
  }

  let bestNum = 0n;
  let bestDen = 1n;
  let bestPkgAmount = 0n;
  let matchedPackageName = '';

  if (policy.apply_tier_bonus && Array.isArray(packages)) {
    for (const pkg of packages) {
      if (!pkg || !pkg.enabled) continue;
      const pkgAmount = parsePositiveBigInt(pkg.amount_fen);
      const pkgPoints = parsePositiveBigInt(pkg.points);
      if (pkgAmount === null || pkgPoints === null || pkgAmount > amount) continue;
      const tierBase = (pkgAmount * pointsPerYuan) / 100n;
      if (tierBase <= 0n || pkgPoints <= tierBase) continue;
      const num = pkgPoints - tierBase;
      const den = tierBase;
      // 严格使用交叉乘法比较加赠率；比例完全相同时优先展示更高门槛的档位名称
      const cmp = num * bestDen - bestNum * den;
      if (cmp > 0n || (cmp === 0n && bestNum > 0n && pkgAmount > bestPkgAmount)) {
        bestNum = num;
        bestDen = den;
        bestPkgAmount = pkgAmount;
        matchedPackageName = pkg.name ?? '';
      }
    }
  }

  const bonusPoints = bestNum > 0n ? (basePoints * bestNum) / bestDen : 0n;
  const totalPoints = basePoints + bonusPoints;
  if (totalPoints <= 0n || totalPoints > MAX_RECHARGE_POINTS) {
    return invalidCustomQuote('commerce.recharge.customPointsOverflow', normalizedAmountFen);
  }
  const bonusPercent = bonusPoints > 0n ? Number((bestNum * 1000n) / bestDen) / 10 : 0;

  return {
    valid: true,
    errorKey: '',
    amountFen: normalizedAmountFen,
    basePoints: basePoints.toString(),
    bonusPoints: bonusPoints.toString(),
    bonusPercent,
    matchedPackageName: bonusPoints > 0n ? matchedPackageName : '',
    totalPoints: totalPoints.toString(),
  };
};

export interface PackageBonusSummary {
  basePoints: string;
  bonusPoints: string;
  bonusPercent: number;
}

/**
 * 基于基础兑换汇率计算单个固定档位的基准积分、含赠积分与加赠百分比（纯 BigInt）。
 */
export const calculatePackageBonus = (
  pkg: Pick<RechargePackage, 'amount_fen' | 'points'>,
  pointsPerYuan: string
): PackageBonusSummary => {
  const pkgAmount = parsePositiveBigInt(pkg.amount_fen);
  const pkgPoints = parsePositiveBigInt(pkg.points);
  const rate = parsePositiveBigInt(pointsPerYuan);
  if (pkgAmount === null || pkgPoints === null || rate === null) {
    return { basePoints: '0', bonusPoints: '0', bonusPercent: 0 };
  }
  const basePoints = (pkgAmount * rate) / 100n;
  if (basePoints <= 0n || pkgPoints <= basePoints) {
    return { basePoints: basePoints.toString(), bonusPoints: '0', bonusPercent: 0 };
  }
  const bonusPoints = pkgPoints - basePoints;
  const bonusPercent = Number((bonusPoints * 1000n) / basePoints) / 10;
  return {
    basePoints: basePoints.toString(),
    bonusPoints: bonusPoints.toString(),
    bonusPercent,
  };
};

export type ChannelCategory = 'direct' | 'aggregator';
export type TerminalDeliveryKind = 'QR' | 'REDIRECT' | 'QR_OR_REDIRECT' | 'NONE';
export type ReconcileMode = 'BILL_AND_QUERY' | 'QUERY_ONLY';

export const PAYMENT_CHANNELS: readonly PaymentChannel[] = [
  'ALIPAY',
  'WECHAT',
  'ALLINPAY',
  'EPAY',
  'EPAY_V2',
];

export interface ChannelCapabilities {
  channel: PaymentChannel;
  category: ChannelCategory;
  methods: PaymentMethod[];
  desktop: boolean;
  mobile: boolean;
  mobileConfigurable: boolean;
  desktopDelivery: TerminalDeliveryKind;
  mobileDelivery: TerminalDeliveryKind;
  refund: boolean;
  refundQuery: boolean;
  activeClose: boolean;
  reconcile: boolean;
  reconcileMode: ReconcileMode;
}

export interface TerminalDeliverySummary {
  supported: boolean;
  kind: TerminalDeliveryKind;
  labelKey: string;
  hintKey: string;
}

/**
 * 判断支付通道是否属于易支付系列（V1 或 V2，均采用 PID + 自定义公网 HTTPS 网关）。
 */
export const isEpayChannel = (channel?: PaymentChannel | string | null): boolean =>
  channel === 'EPAY' || channel === 'EPAY_V2';

/**
 * 返回指定支付渠道与商户实例的能力矩阵，严格对齐后端 channel.Supports / SupportsMerchant / SupportsRefundQuery 契约。
 */
export const getChannelCapabilities = (
  channel: PaymentChannel,
  merchant?: Pick<PaymentMerchant, 'wap_enabled'> | null
): ChannelCapabilities => {
  switch (channel) {
    case 'ALIPAY': {
      const mobile = Boolean(merchant?.wap_enabled);
      return {
        channel,
        category: 'direct',
        methods: ['ALIPAY'],
        desktop: true,
        mobile,
        mobileConfigurable: true,
        desktopDelivery: 'REDIRECT',
        mobileDelivery: mobile ? 'REDIRECT' : 'NONE',
        refund: true,
        refundQuery: true,
        activeClose: true,
        reconcile: true,
        reconcileMode: 'BILL_AND_QUERY',
      };
    }
    case 'WECHAT':
      return {
        channel,
        category: 'direct',
        methods: ['WECHAT'],
        desktop: true,
        mobile: false,
        mobileConfigurable: false,
        desktopDelivery: 'QR',
        mobileDelivery: 'NONE',
        refund: true,
        refundQuery: true,
        activeClose: true,
        reconcile: true,
        reconcileMode: 'BILL_AND_QUERY',
      };
    case 'ALLINPAY':
      return {
        channel,
        category: 'aggregator',
        methods: ['ALIPAY', 'WECHAT'],
        desktop: true,
        mobile: false,
        mobileConfigurable: false,
        desktopDelivery: 'QR',
        mobileDelivery: 'NONE',
        refund: true,
        refundQuery: true,
        activeClose: true,
        reconcile: false,
        reconcileMode: 'QUERY_ONLY',
      };
    case 'EPAY':
      return {
        channel,
        category: 'aggregator',
        methods: ['ALIPAY', 'WECHAT'],
        desktop: true,
        mobile: true,
        mobileConfigurable: false,
        desktopDelivery: 'QR_OR_REDIRECT',
        mobileDelivery: 'REDIRECT',
        refund: true,
        refundQuery: false,
        activeClose: false,
        reconcile: false,
        reconcileMode: 'QUERY_ONLY',
      };
    case 'EPAY_V2':
      return {
        channel,
        category: 'aggregator',
        methods: ['ALIPAY', 'WECHAT'],
        desktop: true,
        mobile: true,
        mobileConfigurable: false,
        desktopDelivery: 'QR_OR_REDIRECT',
        mobileDelivery: 'REDIRECT',
        refund: true,
        refundQuery: true,
        activeClose: true,
        reconcile: false,
        reconcileMode: 'QUERY_ONLY',
      };
  }
};

/**
 * 判断支付通道是否支持自动退款查询（EPAY V1 无退款查询，超时需人工核实结案）。
 */
export const supportsRefundQuery = (channel: PaymentChannel): boolean =>
  getChannelCapabilities(channel).refundQuery;

/**
 * 判断指定支付通道是否可承接目标支付方式（用于路由编排过滤，避免散落硬编码）。
 */
export const channelSupportsMethod = (channel: PaymentChannel, method: PaymentMethod): boolean =>
  getChannelCapabilities(channel).methods.includes(method);

/**
 * 返回指定支付通道在凭据配置/轮换表单中需要填写的敏感字段清单。
 */
export const getChannelCredentialFields = (channel: PaymentChannel): PaymentCredentialField[] => {
  switch (channel) {
    case 'EPAY':
      return ['merchant_key'];
    case 'WECHAT':
      return ['merchant_serial', 'platform_serial', 'api_v3_key', 'private_key', 'public_key'];
    case 'ALLINPAY':
      return ['org_id', 'private_key', 'public_key'];
    case 'ALIPAY':
    case 'EPAY_V2':
      return ['private_key', 'public_key'];
  }
};

/**
 * 解析管理端在指定终端（PC / H5）下的渠道支付交付形态与 i18n 文案键。
 */
export const getTerminalDeliveryInfo = (
  channel: PaymentChannel,
  terminal: RechargeTerminal,
  merchant?: Pick<PaymentMerchant, 'wap_enabled'> | null
): TerminalDeliverySummary => {
  switch (channel) {
    case 'ALIPAY':
      if (terminal === 'DESKTOP') {
        return {
          supported: true,
          kind: 'REDIRECT',
          labelKey: 'commerce.payment.delivery.desktopRedirect',
          hintKey: 'commerce.payment.delivery.alipayDesktopHint',
        };
      }
      return merchant?.wap_enabled
        ? {
            supported: true,
            kind: 'REDIRECT',
            labelKey: 'commerce.payment.delivery.mobileRedirect',
            hintKey: 'commerce.payment.delivery.alipayMobileEnabledHint',
          }
        : {
            supported: false,
            kind: 'NONE',
            labelKey: 'commerce.payment.delivery.mobileDisabled',
            hintKey: 'commerce.payment.delivery.alipayMobileDisabledHint',
          };
    case 'WECHAT':
      return terminal === 'DESKTOP'
        ? {
            supported: true,
            kind: 'QR',
            labelKey: 'commerce.payment.delivery.desktopQr',
            hintKey: 'commerce.payment.delivery.wechatDesktopHint',
          }
        : {
            supported: false,
            kind: 'NONE',
            labelKey: 'commerce.payment.delivery.mobileUnsupported',
            hintKey: 'commerce.payment.delivery.wechatMobileUnsupportedHint',
          };
    case 'ALLINPAY':
      return terminal === 'DESKTOP'
        ? {
            supported: true,
            kind: 'QR',
            labelKey: 'commerce.payment.delivery.desktopQr',
            hintKey: 'commerce.payment.delivery.allinpayDesktopHint',
          }
        : {
            supported: false,
            kind: 'NONE',
            labelKey: 'commerce.payment.delivery.mobileUnsupported',
            hintKey: 'commerce.payment.delivery.allinpayMobileUnsupportedHint',
          };
    case 'EPAY':
      return terminal === 'DESKTOP'
        ? {
            supported: true,
            kind: 'QR_OR_REDIRECT',
            labelKey: 'commerce.payment.delivery.desktopQrOrRedirect',
            hintKey: 'commerce.payment.delivery.epayDesktopHint',
          }
        : {
            supported: true,
            kind: 'REDIRECT',
            labelKey: 'commerce.payment.delivery.mobileRedirect',
            hintKey: 'commerce.payment.delivery.epayMobileHint',
          };
    case 'EPAY_V2':
      return terminal === 'DESKTOP'
        ? {
            supported: true,
            kind: 'QR_OR_REDIRECT',
            labelKey: 'commerce.payment.delivery.desktopQrOrRedirect',
            hintKey: 'commerce.payment.delivery.epayV2DesktopHint',
          }
        : {
            supported: true,
            kind: 'REDIRECT',
            labelKey: 'commerce.payment.delivery.mobileRedirect',
            hintKey: 'commerce.payment.delivery.epayV2MobileHint',
          };
  }
};

/**
 * 解析买家端支付方式卡片的终端交互提示文案键（不暴露后端内部通道实现）。
 */
export const getBuyerMethodDeliveryKey = (
  method: PaymentMethod,
  terminal: RechargeTerminal
): string => {
  if (terminal === 'MOBILE') {
    return method === 'ALIPAY'
      ? 'commerce.recharge.methodDelivery.mobileAlipay'
      : 'commerce.recharge.methodDelivery.mobileWechat';
  }
  return method === 'ALIPAY'
    ? 'commerce.recharge.methodDelivery.desktopAlipay'
    : 'commerce.recharge.methodDelivery.desktopWechat';
};

/**
 * 按统一路由契约拼接商户专属异步通知 URL。
 */
export const buildMerchantNotifyUrl = (
  notifyOrigin: string | undefined,
  channel: PaymentChannel,
  merchantId: string | undefined,
  customNotifyUrl?: string
): string => {
  const custom = (customNotifyUrl ?? '').trim();
  if (custom) return custom;
  const origin = (notifyOrigin ?? '').trim().replace(/\/+$/, '');
  const id = (merchantId ?? '').trim();
  if (!origin || !id) return '';
  return `${origin}/blade-commerce/payment/notify/${channel}/${id}`;
};

export type RefundStateTagType = 'success' | 'warning' | 'primary' | 'info' | 'danger';

/**
 * 运营端退款工单状态标签语义色映射（MANUAL_CONFIRM 与待审核/待核实统一标为 warning）。
 */
export const refundStateTagType = (state: RechargeRefundState): RefundStateTagType => {
  if (state === 'SUCCEEDED') return 'success';
  if (state === 'PENDING_REVIEW' || state === 'NEEDS_REVIEW' || state === 'MANUAL_CONFIRM') {
    return 'warning';
  }
  if (state === 'PENDING' || state === 'UNKNOWN' || state === 'RESTORE_PENDING') return 'primary';
  if (state === 'CANCELLED') return 'info';
  return 'danger';
};

/**
 * 运营端退款工单状态文案键（MANUAL_CONFIRM 对应「待人工核实」）。
 */
export const refundStateLabelKey = (state: RechargeRefundState): string =>
  `commerce.recharge.status.refund-${state}`;

/**
 * 将买家侧不可见的通道异常或人工核实退款态统一脱敏映射为处理中态（PENDING）。
 */
export const sanitizeBuyerRefundState = (
  state?: RechargeRefundState
): RechargeRefundState | undefined => {
  if (!state) return undefined;
  if (
    state === 'MANUAL_CONFIRM' ||
    state === 'NEEDS_REVIEW' ||
    state === 'UNKNOWN' ||
    state === 'RESTORE_PENDING'
  ) {
    return 'PENDING';
  }
  return state;
};

export const rechargeStatus = (order: RechargeOrder) => {
  if (order.refund_state && order.refund_state !== 'FAILED') return `refund-${order.refund_state}`;
  if (order.credit_state === 'REFUND_HELD') return 'refund-PENDING';
  if (order.payment_state === 'CLOSED') return 'closed';
  if (order.credit_state === 'CANCELLED') return 'refund-SUCCEEDED';
  if (order.credit_state === 'CREDITED') return 'credited';
  if (order.payment_state === 'PAID') return 'creditPending';
  if (order.payment_state === 'PENDING') return 'paymentPending';
  return 'checking';
};

/**
 * 面向买家端的脱敏充值/退款状态键：将 MANUAL_CONFIRM 等内部态收敛为通用退款处理中态，绝不泄露渠道异常细节。
 */
export const buyerRechargeStatus = (order: RechargeOrder): string => {
  const sanitized = sanitizeBuyerRefundState(order.refund_state ?? order.user_refund_ticket?.state);
  return rechargeStatus({ ...order, refund_state: sanitized });
};

export const formatRechargeMoney = (fen: string) => {
  const negative = fen.startsWith('-');
  const digits = negative ? fen.slice(1) : fen;
  const amount = digits.padStart(3, '0');
  return `${negative ? '-' : ''}¥${amount.slice(0, -2)}.${amount.slice(-2)}`;
};

// 拒绝反斜杠及 ASCII 控制字符（含制表符、换行符、DEL），避免 URL 解析器规范化绕过
// eslint-disable-next-line no-control-regex
const UNSAFE_REDIRECT_CHARS = /[\u0000-\u001f\u007f\\]/;

export const rechargeRedirect = (
  checkout?:
    | RechargeCheckout
    | DirectPurchaseCheckout
    | { instruction?: { kind?: string; value?: string } }
    | null
) => {
  const instruction = checkout?.instruction;
  if (instruction?.kind !== 'REDIRECT') return '';
  const raw = instruction.value;
  if (typeof raw !== 'string' || !raw || raw.trim() !== raw) return '';
  if (UNSAFE_REDIRECT_CHARS.test(raw) || raw.includes('#')) return '';
  try {
    const url = new URL(raw);
    if (
      url.protocol === 'https:' &&
      Boolean(url.hostname) &&
      !url.username &&
      !url.password &&
      !url.hash
    ) {
      return url.href;
    }
  } catch {
    return '';
  }
  return '';
};

const KNOWN_USER_REFUND_DISABLED_REASONS = new Set([
  'NOT_PAID',
  'MERCHANT_REFUND_DISABLED',
  'USER_REFUND_DISABLED',
  'WINDOW_EXPIRED',
  'ACTIVE_REFUND_EXISTS',
  'REJECTED_LIMIT_REACHED',
  'CANCEL_LIMIT_REACHED',
  'ACCOUNT_FROZEN',
  'CREDIT_PENDING_GRACE',
]);

/**
 * 将服务端返回的不可自助退款原因码映射为脱敏后的多语言文案键。
 */
export const getUserRefundDisabledReasonKey = (reason?: string | null): string => {
  const code = (reason ?? '').trim();
  if (!code) return '';
  if (KNOWN_USER_REFUND_DISABLED_REASONS.has(code)) {
    return `commerce.recharge.userDisabledReason.${code}`;
  }
  return 'commerce.recharge.userDisabledReason.USER_REFUND_DISABLED';
};

export type RefundProgressStepStatus = 'finish' | 'process' | 'wait' | 'error';

export interface RefundProgressStep {
  key: string;
  labelKey: string;
  status: RefundProgressStepStatus;
  timestamp?: string;
}

const resolveBuyerRefundProgressState = (
  order?: Pick<RechargeOrder, 'credit_state' | 'refund_state' | 'user_refund_ticket'> | null
): RechargeRefundState | undefined => {
  if (!order) return undefined;
  if (order.user_refund_ticket?.state) {
    return sanitizeBuyerRefundState(order.user_refund_ticket.state);
  }
  if (order.refund_state && order.refund_state !== 'FAILED') {
    return sanitizeBuyerRefundState(order.refund_state);
  }
  if (order.credit_state === 'REFUND_HELD') return 'PENDING';
  if (order.credit_state === 'CANCELLED') return 'SUCCEEDED';
  if (order.refund_state === 'FAILED') return 'FAILED';
  return undefined;
};

/**
 * 为买家端构建脱敏的通用退款工单进度轴（绝不暴露内部异常或积分缺口细节）。
 */
export const buildUserRefundProgress = (
  order?: Pick<RechargeOrder, 'credit_state' | 'refund_state' | 'user_refund_ticket'> | null
): RefundProgressStep[] | null => {
  const state = resolveBuyerRefundProgressState(order);
  if (!state) return null;
  const ticket: Partial<UserRefundTicket> | undefined = order?.user_refund_ticket;

  if (state === 'CANCELLED') {
    return [
      {
        key: 'submitted',
        labelKey: 'commerce.recharge.userRefund.stepSubmitted',
        status: 'finish',
        timestamp: ticket?.created_at,
      },
      {
        key: 'cancelled',
        labelKey: 'commerce.recharge.userRefund.stepCancelled',
        status: 'finish',
        timestamp: ticket?.cancelled_at,
      },
    ];
  }

  if (state === 'REJECTED') {
    return [
      {
        key: 'submitted',
        labelKey: 'commerce.recharge.userRefund.stepSubmitted',
        status: 'finish',
        timestamp: ticket?.created_at,
      },
      {
        key: 'reviewing',
        labelKey: 'commerce.recharge.userRefund.stepReviewing',
        status: 'finish',
        timestamp: ticket?.reviewed_at,
      },
      {
        key: 'rejected',
        labelKey: 'commerce.recharge.userRefund.stepRejected',
        status: 'error',
        timestamp: ticket?.reviewed_at,
      },
    ];
  }

  if (state === 'PENDING_REVIEW') {
    return [
      {
        key: 'submitted',
        labelKey: 'commerce.recharge.userRefund.stepSubmitted',
        status: 'finish',
        timestamp: ticket?.created_at,
      },
      {
        key: 'reviewing',
        labelKey: 'commerce.recharge.userRefund.stepReviewing',
        status: 'process',
      },
      {
        key: 'processing',
        labelKey: 'commerce.recharge.userRefund.stepApprovedProcessing',
        status: 'wait',
      },
      {
        key: 'succeeded',
        labelKey: 'commerce.recharge.userRefund.stepSucceeded',
        status: 'wait',
      },
    ];
  }

  if (state === 'SUCCEEDED') {
    return [
      {
        key: 'submitted',
        labelKey: 'commerce.recharge.userRefund.stepSubmitted',
        status: 'finish',
        timestamp: ticket?.created_at,
      },
      {
        key: 'reviewing',
        labelKey: 'commerce.recharge.userRefund.stepReviewing',
        status: 'finish',
        timestamp: ticket?.reviewed_at,
      },
      {
        key: 'processing',
        labelKey: 'commerce.recharge.userRefund.stepApprovedProcessing',
        status: 'finish',
      },
      {
        key: 'succeeded',
        labelKey: 'commerce.recharge.userRefund.stepSucceeded',
        status: 'finish',
        timestamp: ticket?.refunded_at,
      },
    ];
  }

  if (state === 'FAILED') {
    return [
      {
        key: 'submitted',
        labelKey: 'commerce.recharge.userRefund.stepSubmitted',
        status: 'finish',
        timestamp: ticket?.created_at,
      },
      {
        key: 'reviewing',
        labelKey: 'commerce.recharge.userRefund.stepReviewing',
        status: 'finish',
        timestamp: ticket?.reviewed_at,
      },
      {
        key: 'processing',
        labelKey: 'commerce.recharge.userRefund.stepApprovedProcessing',
        status: 'finish',
      },
      {
        key: 'failed',
        labelKey: 'commerce.recharge.status.refund-FAILED',
        status: 'error',
      },
    ];
  }

  return [
    {
      key: 'submitted',
      labelKey: 'commerce.recharge.userRefund.stepSubmitted',
      status: 'finish',
      timestamp: ticket?.created_at,
    },
    {
      key: 'reviewing',
      labelKey: 'commerce.recharge.userRefund.stepReviewing',
      status: 'finish',
      timestamp: ticket?.reviewed_at,
    },
    {
      key: 'processing',
      labelKey: 'commerce.recharge.userRefund.stepApprovedProcessing',
      status: 'process',
    },
    {
      key: 'succeeded',
      labelKey: 'commerce.recharge.userRefund.stepSucceeded',
      status: 'wait',
    },
  ];
};

/**
 * 仅当存在处于 PENDING_REVIEW 的有效工单时允许买家撤销。
 */
export const canCancelUserRefundTicket = (
  order?: Pick<RechargeOrder, 'user_refund_ticket'> | null
): boolean =>
  Boolean(
    order?.user_refund_ticket &&
      order.user_refund_ticket.state === 'PENDING_REVIEW' &&
      order.user_refund_ticket.id &&
      order.user_refund_ticket.revision
  );

/**
 * 仅在已到账且未进入任何退款工单流程时展示常规到账成功横幅。
 */
export const isUserRechargeCreditedView = (
  order?: Pick<RechargeOrder, 'credit_state' | 'refund_state' | 'user_refund_ticket'> | null
): boolean => Boolean(order && order.credit_state === 'CREDITED' && !buildUserRefundProgress(order));

export interface RechargeOrderSceneMeta {
  scene: OrderScene;
  labelKey: string;
  tagType: 'success' | 'primary';
}

export const isDirectPurchaseScene = (
  order?: Pick<RechargeOrder, 'order_scene'> | null
): boolean => order?.order_scene === 'DIRECT_PURCHASE';

export const rechargeOrderSceneMeta = (
  scene?: OrderScene | string | null
): RechargeOrderSceneMeta =>
  scene === 'DIRECT_PURCHASE'
    ? {
        scene: 'DIRECT_PURCHASE',
        labelKey: 'commerce.recharge.scene.DIRECT_PURCHASE',
        tagType: 'primary',
      }
    : {
        scene: 'RECHARGE',
        labelKey: 'commerce.recharge.scene.RECHARGE',
        tagType: 'success',
      };
