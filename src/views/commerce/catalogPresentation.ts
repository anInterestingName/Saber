import type { TagProps } from 'element-plus';
import type { StatusTabItem } from '@/types/primitives';
import type { Product, ProductHealthLevel, ProductStatusCounts, Sku } from '@/api/commerce/catalog';
import { t } from '@/lang';
import { positiveInt64 } from './adminInput';
import { formatBalanceMoney, formatPoints } from './selfServicePresentation';

export const DefaultLowStockThreshold = 5;

const INTEGER_PATTERN = /^-?\d+$/;
const MAX_INT64 = 9223372036854775807n;

const parseBigIntSafe = (raw?: string | number | null): bigint | null => {
  if (raw === null || raw === undefined) return null;
  const text = String(raw).trim();
  if (!INTEGER_PATTERN.test(text)) return null;
  try {
    return BigInt(text);
  } catch {
    return null;
  }
};

const parsePositiveInt64Safe = (raw?: string | number | null): bigint | null => {
  const val = parseBigIntSafe(raw);
  if (val === null || val <= 0n || val > MAX_INT64) return null;
  return val;
};

export type ProductStatusTabKey = 'all' | '2' | '1' | '3' | 'alert';
export type SemanticTone = 'info' | 'success' | 'warning' | 'danger' | 'primary';

export interface ProductStatusTabItem {
  name: ProductStatusTabKey;
  label: string;
  labelKey: string;
  count: number | undefined;
  tone: SemanticTone;
  badgeType: TagProps['type'];
  dotClass: string;
  hasAlert: boolean;
}

const toTabCount = (raw?: number | string | null): number | undefined => {
  if (raw === null || raw === undefined || raw === '') return undefined;
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 ? Math.trunc(raw) : undefined;
  }
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return undefined;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) ? parsed : undefined;
};

export const buildProductStatusTabs = (counts?: ProductStatusCounts): ProductStatusTabItem[] => {
  const alertCount = toTabCount(counts?.alert);
  const hasAlert = (alertCount ?? 0) > 0;
  return [
    {
      name: 'all',
      label: t('commerce.product.tabAll'),
      labelKey: 'commerce.product.tabAll',
      count: toTabCount(counts?.all),
      tone: 'info',
      badgeType: 'info',
      dotClass: '',
      hasAlert: false,
    },
    {
      name: '2',
      label: t('commerce.product.tabPublished'),
      labelKey: 'commerce.product.tabPublished',
      count: toTabCount(counts?.published),
      tone: 'success',
      badgeType: 'info',
      dotClass: 'product-tab-dot--success',
      hasAlert: false,
    },
    {
      name: '1',
      label: t('commerce.product.tabDraft'),
      labelKey: 'commerce.product.tabDraft',
      count: toTabCount(counts?.draft),
      tone: 'info',
      badgeType: 'info',
      dotClass: 'product-tab-dot--info',
      hasAlert: false,
    },
    {
      name: '3',
      label: t('commerce.product.tabUnpublished'),
      labelKey: 'commerce.product.tabUnpublished',
      count: toTabCount(counts?.unpublished),
      tone: 'warning',
      badgeType: 'info',
      dotClass: 'product-tab-dot--warning',
      hasAlert: false,
    },
    {
      name: 'alert',
      label: t('commerce.product.tabAlert'),
      labelKey: 'commerce.product.tabAlert',
      count: alertCount,
      tone: hasAlert ? 'danger' : 'info',
      badgeType: hasAlert ? 'danger' : 'info',
      dotClass: hasAlert ? 'product-tab-dot--danger' : '',
      hasAlert,
    },
  ];
};

export const toProductStatusTabs = (counts?: ProductStatusCounts): StatusTabItem[] =>
  buildProductStatusTabs(counts).map(tab => ({
    name: tab.name,
    label: tab.label,
    count: tab.count,
    tone: tab.tone,
    dot: Boolean(tab.dotClass),
    highlight: tab.hasAlert,
  }));

export interface ProductHealthBadge {
  level: ProductHealthLevel;
  tagType: 'success' | 'warning' | 'danger';
  label: string;
  labelKey: string;
  labelParams?: Record<string, string | number>;
  detail: string;
  detailKey?: string;
  detailParams?: Record<string, string | number>;
  hasAlert: boolean;
}

export type ProductHealthInput = Pick<
  Product,
  | 'delivery_type'
  | 'sku_count'
  | 'active_sku_count'
  | 'available_stock_total'
  | 'zero_stock_sku_count'
  | 'low_stock_sku_count'
  | 'unbound_sku_count'
  | 'health_level'
  | 'bound_summary'
>;

export const resolveProductHealthBadge = (product: ProductHealthInput): ProductHealthBadge => {
  const zeroSkus = product.zero_stock_sku_count ?? 0;
  const lowSkus = product.low_stock_sku_count ?? 0;
  const unboundSkus = product.unbound_sku_count ?? 0;
  const stockBigInt = parseBigIntSafe(product.available_stock_total);
  const summaryOverride = product.bound_summary?.trim() ?? '';
  const noActiveSku =
    product.active_sku_count === 0 ||
    (product.active_sku_count === undefined &&
      product.health_level === undefined &&
      product.sku_count === 0);

  if (noActiveSku) {
    const labelKey = 'commerce.product.healthNoActiveSku';
    const detailKey = 'commerce.product.healthNoActiveSkuDetail';
    return {
      level: 'ERROR',
      tagType: 'danger',
      label: t(labelKey),
      labelKey,
      detail: summaryOverride || t(detailKey),
      detailKey: summaryOverride ? undefined : detailKey,
      hasAlert: true,
    };
  }

  if (product.delivery_type === 'CARD') {
    const isSoldOut =
      product.health_level === 'ERROR' || (stockBigInt !== null && stockBigInt <= 0n);
    if (isSoldOut) {
      const labelKey = 'commerce.product.healthSoldOut';
      const detailKey = 'commerce.product.healthSoldOutDetail';
      return {
        level: 'ERROR',
        tagType: 'danger',
        label: t(labelKey),
        labelKey,
        detail: summaryOverride || t(detailKey),
        detailKey: summaryOverride ? undefined : detailKey,
        hasAlert: true,
      };
    }

    const lowTotalStock =
      stockBigInt !== null && stockBigInt >= 1n && stockBigInt <= BigInt(DefaultLowStockThreshold);
    const stockMissingOrMalformed = stockBigInt === null && product.health_level === undefined;
    const isWarning =
      product.health_level === 'WARNING' ||
      zeroSkus > 0 ||
      lowSkus > 0 ||
      lowTotalStock ||
      stockMissingOrMalformed;

    const formattedStock = stockBigInt !== null ? formatPoints(stockBigInt.toString()) : '';
    const detailKey = formattedStock ? 'commerce.product.healthCardStockDetail' : undefined;
    const detailParams = formattedStock ? { stock: formattedStock } : undefined;
    const detail = summaryOverride || (detailKey ? t(detailKey, detailParams) : '');

    if (isWarning) {
      let labelKey = 'commerce.product.healthAttention';
      let labelParams: Record<string, string | number> | undefined;
      if (zeroSkus > 0) {
        labelKey = 'commerce.product.healthPartialOutOfStock';
        labelParams = { count: zeroSkus };
      } else if (lowSkus > 0) {
        labelKey = 'commerce.product.healthLowStock';
        labelParams = { count: lowSkus };
      } else if (lowTotalStock) {
        labelKey = 'commerce.product.healthLowStock';
        labelParams = { count: Math.max(1, lowSkus || 1) };
      }
      return {
        level: 'WARNING',
        tagType: 'warning',
        label: t(labelKey, labelParams),
        labelKey,
        labelParams,
        detail,
        detailKey: summaryOverride ? undefined : detailKey,
        detailParams: summaryOverride ? undefined : detailParams,
        hasAlert: true,
      };
    }

    const labelKey = 'commerce.product.healthStockOk';
    return {
      level: 'OK',
      tagType: 'success',
      label: t(labelKey),
      labelKey,
      detail,
      detailKey: summaryOverride ? undefined : detailKey,
      detailParams: summaryOverride ? undefined : detailParams,
      hasAlert: false,
    };
  }

  if (product.delivery_type === 'SERVICE') {
    const isWarning = product.health_level === 'WARNING' || unboundSkus > 0;
    if (product.health_level === 'ERROR') {
      const labelKey = 'commerce.product.healthServiceUnbound';
      const labelParams = { count: unboundSkus || 1 };
      const detailKey = 'commerce.product.healthServiceUnboundDetail';
      return {
        level: 'ERROR',
        tagType: 'danger',
        label: t(labelKey, labelParams),
        labelKey,
        labelParams,
        detail: summaryOverride || t(detailKey),
        detailKey: summaryOverride ? undefined : detailKey,
        hasAlert: true,
      };
    }
    if (isWarning) {
      const labelKey = 'commerce.product.healthServiceUnbound';
      const labelParams = { count: unboundSkus || 1 };
      const detailKey = 'commerce.product.healthServiceUnboundDetail';
      return {
        level: 'WARNING',
        tagType: 'warning',
        label: t(labelKey, labelParams),
        labelKey,
        labelParams,
        detail: summaryOverride || t(detailKey),
        detailKey: summaryOverride ? undefined : detailKey,
        hasAlert: true,
      };
    }
    const labelKey = 'commerce.product.healthServiceOk';
    const detailKey = 'commerce.product.healthServiceOkDetail';
    return {
      level: 'OK',
      tagType: 'success',
      label: t(labelKey),
      labelKey,
      detail: summaryOverride || t(detailKey),
      detailKey: summaryOverride ? undefined : detailKey,
      hasAlert: false,
    };
  }

  const isFileWarning = product.health_level === 'WARNING' || unboundSkus > 0;
  if (product.health_level === 'ERROR') {
    const labelKey =
      unboundSkus > 1
        ? 'commerce.product.healthFileMultiUnbound'
        : 'commerce.product.healthFileUnbound';
    const labelParams = unboundSkus > 1 ? { count: unboundSkus } : undefined;
    const detailKey = 'commerce.product.healthFileUnboundDetail';
    return {
      level: 'ERROR',
      tagType: 'danger',
      label: t(labelKey, labelParams),
      labelKey,
      labelParams,
      detail: summaryOverride || t(detailKey),
      detailKey: summaryOverride ? undefined : detailKey,
      hasAlert: true,
    };
  }
  if (isFileWarning) {
    const labelKey =
      unboundSkus > 1
        ? 'commerce.product.healthFileMultiUnbound'
        : 'commerce.product.healthFileUnbound';
    const labelParams = unboundSkus > 1 ? { count: unboundSkus } : undefined;
    const detailKey = 'commerce.product.healthFileUnboundDetail';
    return {
      level: 'WARNING',
      tagType: 'warning',
      label: t(labelKey, labelParams),
      labelKey,
      labelParams,
      detail: summaryOverride || t(detailKey),
      detailKey: summaryOverride ? undefined : detailKey,
      hasAlert: true,
    };
  }
  const labelKey = 'commerce.product.healthFileOk';
  const detailKey = 'commerce.product.healthFileOkDetail';
  return {
    level: 'OK',
    tagType: 'success',
    label: t(labelKey),
    labelKey,
    detail: summaryOverride || t(detailKey),
    detailKey: summaryOverride ? undefined : detailKey,
    hasAlert: false,
  };
};

export interface WorkbenchSkuReadinessInput {
  name?: string;
  points_price?: string;
  status?: number;
  available_stock?: string;
  initial_cards?: string[];
  initialCardsCount?: number;
  provider_code?: string;
  entitlement_version_id?: string;
  provider_sales_enabled?: boolean;
  attach_id?: string;
  product_asset_id?: string;
}

export interface WorkbenchReadinessDraft {
  name?: string;
  category_id?: string;
  delivery_type: 'CARD' | 'FILE' | 'SERVICE';
  skus: WorkbenchSkuReadinessInput[];
}

export type ReadinessStatus = 'pass' | 'warn' | 'fail';

export interface WorkbenchReadinessItem {
  key: 'basicInfo' | 'skuPricing' | 'activeSku' | 'deliveryResource';
  status: ReadinessStatus;
  passed: boolean;
  blocking: boolean;
  label: string;
  labelKey: string;
  labelParams?: Record<string, string | number>;
}

export interface WorkbenchReadinessResult {
  readyToPublish: boolean;
  allClear: boolean;
  hasBlockingIssues: boolean;
  items: WorkbenchReadinessItem[];
}

const VALID_DELIVERY_TYPES = new Set(['CARD', 'FILE', 'SERVICE']);

export const evaluateWorkbenchReadiness = (
  draft: WorkbenchReadinessDraft
): WorkbenchReadinessResult => {
  const basicPassed =
    Boolean(draft.name?.trim()) &&
    Boolean(draft.category_id?.trim()) &&
    VALID_DELIVERY_TYPES.has(draft.delivery_type);
  const basicLabelKey = basicPassed
    ? 'commerce.product.readinessBasicInfo'
    : 'commerce.product.readinessBasicInfoMissing';

  const skus = Array.isArray(draft.skus) ? draft.skus : [];
  const skuPricingPassed =
    skus.length >= 1 &&
    skus.every(sku => Boolean(sku.name?.trim()) && positiveInt64((sku.points_price ?? '').trim()));
  const skuPricingLabelKey = skuPricingPassed
    ? 'commerce.product.readinessSkuPricing'
    : 'commerce.product.readinessSkuPricingInvalid';
  const skuPricingParams = skuPricingPassed ? { count: skus.length } : undefined;

  const activeSkus = skus.filter(sku => (sku.status ?? 1) === 1);
  const activeSkuPassed = activeSkus.length >= 1;
  const activeSkuLabelKey = activeSkuPassed
    ? 'commerce.product.readinessActiveSku'
    : 'commerce.product.readinessNoActiveSku';

  let deliveryItem: WorkbenchReadinessItem;
  if (activeSkus.length === 0) {
    const labelKey = 'commerce.product.readinessDeliveryNeedsActiveSku';
    deliveryItem = {
      key: 'deliveryResource',
      status: 'fail',
      passed: false,
      blocking: true,
      label: t(labelKey),
      labelKey,
    };
  } else if (draft.delivery_type === 'CARD') {
    const threshold = BigInt(DefaultLowStockThreshold);
    const skuStocks = activeSkus.map(sku => {
      const parsedExisting = parseBigIntSafe(sku.available_stock);
      const existing = parsedExisting !== null && parsedExisting > 0n ? parsedExisting : 0n;
      const rawCount = sku.initialCardsCount ?? sku.initial_cards?.length ?? 0;
      const safeCount = Number.isFinite(rawCount) ? Math.max(0, Math.trunc(rawCount)) : 0;
      const incoming = BigInt(safeCount);
      return existing + incoming;
    });
    const totalCardStock = skuStocks.reduce((sum, val) => sum + val, 0n);
    const hasEmptySku = skuStocks.some(stock => stock === 0n);
    const hasLowSku = skuStocks.some(stock => stock >= 1n && stock <= threshold);

    if (totalCardStock === 0n) {
      const labelKey = 'commerce.product.readinessCardEmpty';
      deliveryItem = {
        key: 'deliveryResource',
        status: 'warn',
        passed: false,
        blocking: false,
        label: t(labelKey),
        labelKey,
      };
    } else if (hasEmptySku) {
      const labelKey = 'commerce.product.readinessCardPartialEmpty';
      const labelParams = { stock: formatPoints(totalCardStock.toString()) };
      deliveryItem = {
        key: 'deliveryResource',
        status: 'warn',
        passed: false,
        blocking: false,
        label: t(labelKey, labelParams),
        labelKey,
        labelParams,
      };
    } else if (hasLowSku) {
      const labelKey = 'commerce.product.readinessCardLowStock';
      const labelParams = { stock: formatPoints(totalCardStock.toString()) };
      deliveryItem = {
        key: 'deliveryResource',
        status: 'warn',
        passed: false,
        blocking: false,
        label: t(labelKey, labelParams),
        labelKey,
        labelParams,
      };
    } else {
      const labelKey = 'commerce.product.readinessCardReady';
      const labelParams = { stock: formatPoints(totalCardStock.toString()) };
      deliveryItem = {
        key: 'deliveryResource',
        status: 'pass',
        passed: true,
        blocking: false,
        label: t(labelKey, labelParams),
        labelKey,
        labelParams,
      };
    }
  } else if (draft.delivery_type === 'SERVICE') {
    const allBound = activeSkus.every(
      sku => Boolean(sku.provider_code?.trim()) && Boolean(sku.entitlement_version_id?.trim())
    );
    const anyPaused = activeSkus.some(sku => sku.provider_sales_enabled === false);
    if (!allBound) {
      const labelKey = 'commerce.product.readinessServiceUnbound';
      deliveryItem = {
        key: 'deliveryResource',
        status: 'fail',
        passed: false,
        blocking: true,
        label: t(labelKey),
        labelKey,
      };
    } else if (anyPaused) {
      const labelKey = 'commerce.product.readinessServicePaused';
      deliveryItem = {
        key: 'deliveryResource',
        status: 'fail',
        passed: false,
        blocking: true,
        label: t(labelKey),
        labelKey,
      };
    } else {
      const labelKey = 'commerce.product.readinessServiceReady';
      deliveryItem = {
        key: 'deliveryResource',
        status: 'pass',
        passed: true,
        blocking: false,
        label: t(labelKey),
        labelKey,
      };
    }
  } else {
    const allBound = activeSkus.every(sku => {
      const attachId = (sku.attach_id ?? '').trim();
      if (attachId !== '') {
        return positiveInt64(attachId);
      }
      const assetId = (sku.product_asset_id ?? '').trim();
      return positiveInt64(assetId);
    });
    if (allBound) {
      const labelKey = 'commerce.product.readinessFileReady';
      deliveryItem = {
        key: 'deliveryResource',
        status: 'pass',
        passed: true,
        blocking: false,
        label: t(labelKey),
        labelKey,
      };
    } else {
      const labelKey = 'commerce.product.readinessFileUnbound';
      deliveryItem = {
        key: 'deliveryResource',
        status: 'fail',
        passed: false,
        blocking: true,
        label: t(labelKey),
        labelKey,
      };
    }
  }

  const items: WorkbenchReadinessItem[] = [
    {
      key: 'basicInfo',
      status: basicPassed ? 'pass' : 'fail',
      passed: basicPassed,
      blocking: true,
      label: t(basicLabelKey),
      labelKey: basicLabelKey,
    },
    {
      key: 'skuPricing',
      status: skuPricingPassed ? 'pass' : 'fail',
      passed: skuPricingPassed,
      blocking: true,
      label: t(skuPricingLabelKey, skuPricingParams),
      labelKey: skuPricingLabelKey,
      labelParams: skuPricingParams,
    },
    {
      key: 'activeSku',
      status: activeSkuPassed ? 'pass' : 'fail',
      passed: activeSkuPassed,
      blocking: true,
      label: t(activeSkuLabelKey),
      labelKey: activeSkuLabelKey,
    },
    deliveryItem,
  ];

  const hasBlockingIssues = items.some(item => item.blocking && !item.passed);
  return {
    readyToPublish: !hasBlockingIssues,
    allClear: items.every(item => item.status === 'pass'),
    hasBlockingIssues,
    items,
  };
};

export interface ProductPriceRangeSummary {
  hasPrice: boolean;
  isRange: boolean;
  min: string;
  max: string;
  formatted: string;
  skuCount: number;
  skuCountLabel: string;
}

export const resolveProductPriceRange = (
  product: Pick<Product, 'min_points_price' | 'max_points_price' | 'sku_count'>
): ProductPriceRangeSummary => {
  const minVal = parsePositiveInt64Safe(product.min_points_price);
  const maxVal = parsePositiveInt64Safe(product.max_points_price);
  const skuCount = product.sku_count ?? 0;
  const skuCountLabel =
    skuCount <= 0
      ? t('commerce.product.skuSummaryEmpty')
      : skuCount === 1
      ? t('commerce.product.singleSkuTag')
      : t('commerce.product.multiSkuTotalTag', { count: skuCount });

  if (minVal === null && maxVal === null) {
    return {
      hasPrice: false,
      isRange: false,
      min: '',
      max: '',
      formatted: '—',
      skuCount,
      skuCountLabel,
    };
  }

  if (minVal === null || maxVal === null || minVal === maxVal) {
    const single = (minVal ?? maxVal) as bigint;
    const raw = single.toString();
    return {
      hasPrice: true,
      isRange: false,
      min: raw,
      max: raw,
      formatted: formatBalanceMoney(raw),
      skuCount,
      skuCountLabel,
    };
  }

  const low = minVal <= maxVal ? minVal : maxVal;
  const high = minVal <= maxVal ? maxVal : minVal;
  const lowRaw = low.toString();
  const highRaw = high.toString();
  return {
    hasPrice: true,
    isRange: true,
    min: lowRaw,
    max: highRaw,
    formatted: t('commerce.product.priceRangeOnly', {
      min: formatBalanceMoney(lowRaw),
      max: formatBalanceMoney(highRaw),
    }),
    skuCount,
    skuCountLabel,
  };
};

export interface SkuPriceSummary {
  min_points_price: string;
  max_points_price: string;
  sku_count: number;
  active_sku_count: number;
}

export const summarizeSkuPrices = (
  skus: Array<Pick<Sku, 'points_price' | 'status'>>
): SkuPriceSummary => {
  const activeSkus = skus.filter(sku => (sku.status ?? 1) === 1);
  const collectPrices = (list: Array<Pick<Sku, 'points_price'>>) =>
    list
      .map(sku => parsePositiveInt64Safe(sku.points_price))
      .filter((val): val is bigint => val !== null);

  const activePrices = collectPrices(activeSkus);
  const prices = activePrices.length > 0 ? activePrices : collectPrices(skus);

  if (prices.length === 0) {
    return {
      min_points_price: '',
      max_points_price: '',
      sku_count: skus.length,
      active_sku_count: activeSkus.length,
    };
  }

  let minPrice = prices[0];
  let maxPrice = prices[0];
  for (let i = 1; i < prices.length; i += 1) {
    if (prices[i] < minPrice) minPrice = prices[i];
    if (prices[i] > maxPrice) maxPrice = prices[i];
  }

  return {
    min_points_price: minPrice.toString(),
    max_points_price: maxPrice.toString(),
    sku_count: skus.length,
    active_sku_count: activeSkus.length,
  };
};
