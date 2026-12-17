import { uploadFile } from '@/api/resource/file';
import { t } from '@/lang';
import type { PageResult } from '@/types/list';
import { commerceRead, commerceWrite, type Versioned } from './admin';
import type { EntitlementVersion } from './fulfillment';
import type {
  CardFormat,
  CardFormatField,
  CardFormatMode,
  NoticeMode,
  SkuCardFormatMode,
  SkuNoticeMode,
  UsageGuideMode,
} from './selfService';

export type {
  CardFormat,
  CardFormatField,
  CardFormatMode,
  SkuCardFormatMode,
  SkuNoticeMode,
  UsageGuideMode,
};

export type ProductHealthLevel = 'OK' | 'WARNING' | 'ERROR';
export type ProductSortBy = '' | 'sort_asc' | 'price_asc' | 'price_desc' | 'stock_asc';

export interface Category extends Versioned {
  parent_id: string;
  name: string;
  sort: number;
  status: number;
  product_count?: number;
}

export interface ProductInput extends Versioned {
  category_id: string;
  code: string;
  name: string;
  delivery_type: 'CARD' | 'FILE' | 'SERVICE';
  description: string;
  cover_attach_id: string;
  sort: number;
  highlights?: string[];
  notice_mode?: NoticeMode;
  exchange_notice?: string;
  usage_button_text?: string;
  redeem_url?: string;
  usage_guide?: string;
  refundable?: boolean;
  card_format?: CardFormat;
}

export interface Product extends ProductInput {
  status: number;
  cover_url?: string;
  effective_exchange_notice?: string;
  sku_count?: number;
  min_points_price?: string;
  max_points_price?: string;
  active_sku_count?: number;
  available_stock_total?: string;
  zero_stock_sku_count?: number;
  low_stock_sku_count?: number;
  unbound_sku_count?: number;
  health_level?: ProductHealthLevel;
  bound_summary?: string;
}

export interface ProductStatusCounts {
  all: number;
  published: number;
  draft: number;
  unpublished: number;
  alert: number;
  total_skus: number;
}

export interface ProductPageResult extends PageResult<Product> {
  status_counts?: ProductStatusCounts;
}

export interface OneStopSkuInput {
  id?: string;
  lock_version?: string;
  code?: string;
  name: string;
  points_price: string;
  status?: number;
  sort?: number;
  provider_code?: string;
  entitlement_version_id?: string;
  attach_id?: string;
  initial_cards?: string[];
  usage_button_text?: string;
  redeem_url?: string;
  usage_guide_mode?: UsageGuideMode;
  usage_guide?: string;
  notice_mode?: SkuNoticeMode;
  exchange_notice?: string;
  card_format_mode?: SkuCardFormatMode;
  card_format?: CardFormat;
  cover_attach_id?: string;
}

export interface OneStopProductInput {
  id?: string;
  lock_version?: string;
  category_id: string;
  code?: string;
  name: string;
  delivery_type: 'CARD' | 'FILE' | 'SERVICE';
  description: string;
  cover_attach_id: string;
  sort: number;
  highlights: string[];
  notice_mode: NoticeMode;
  exchange_notice: string;
  usage_button_text: string;
  redeem_url: string;
  usage_guide: string;
  points_price?: string;
  provider_code?: string;
  entitlement_version_id?: string;
  attach_id?: string;
  initial_cards?: string[];
  publish: boolean;
  skus?: OneStopSkuInput[];
  sku_name?: string;
  removed_skus?: Versioned[];
  refundable?: boolean;
  card_format?: CardFormat;
}

export interface OneStopProductResult extends Versioned {
  sku_id?: string;
  imported_card_count?: number;
  status?: number;
}

export interface DuplicateProductInput {
  id: string;
  lock_version?: string;
  new_name?: string;
}

export interface CoverUploadResult {
  attach_id: string;
  cover_url: string;
  original_name?: string;
  size?: number;
}

export interface UploadProductCoverOptions {
  onProgress?: (percent: number) => void;
  signal?: AbortSignal;
}

export interface SkuInput extends Versioned {
  product_id: string;
  code: string;
  name: string;
  points_price: string;
  status: number;
  sort: number;
  provider_code?: string;
  entitlement_version_id?: string;
  usage_button_text?: string;
  redeem_url?: string;
  usage_guide_mode?: UsageGuideMode;
  usage_guide?: string;
  notice_mode?: SkuNoticeMode;
  exchange_notice?: string;
  card_format_mode?: SkuCardFormatMode;
  card_format?: CardFormat;
  cover_attach_id?: string;
}

export type SaveSkuInput = SkuInput;

export interface Sku extends SkuInput {
  sale_revision: string;
  product_asset_id: string;
  product_asset_name?: string;
  available_stock: string;
  entitlement_version?: EntitlementVersion;
  redeemable?: boolean;
  effective_usage_button_text?: string;
  effective_redeem_url?: string;
  effective_usage_guide?: string;
  effective_exchange_notice?: string;
  effective_card_format?: CardFormat;
  cover_url?: string;
  effective_cover_url?: string;
}

export interface ProductQuery {
  category_id: string;
  keyword: string;
  status: number;
  include_descendants?: boolean;
  delivery_type?: '' | 'CARD' | 'FILE' | 'SERVICE';
  alert_only?: boolean;
  sort_by?: ProductSortBy;
}

export type BatchVersionedItem = Versioned;

export interface BatchProductFailure {
  id: string;
  code: number;
  message: string;
}

export interface BatchProductMutationResult {
  succeeded_count: number;
  failed_count: number;
  succeeded_ids: string[];
  failures: BatchProductFailure[];
}

export const getCategories = () => commerceRead<{ records: Category[] }>('/category/list');
export const saveCategory = (data: Category) => commerceWrite<Versioned>('/category/submit', data);
export const removeCategory = ({ id, lock_version }: Versioned) =>
  commerceWrite<Versioned>('/category/remove', { id, lock_version });
export const getProducts = (current: number, size: number, query: ProductQuery) =>
  commerceRead<ProductPageResult>('/product/list', { current, size, ...query });
export const getProduct = (id: string) =>
  commerceRead<{ product: Product; skus: Sku[] }>('/product/detail', { id });
export const saveProduct = (data: ProductInput) =>
  commerceWrite<Versioned>('/product/submit', data, true);
export const saveProductOneStop = (data: OneStopProductInput) =>
  commerceWrite<OneStopProductResult>('/product/onestop-submit', data, true);
export const duplicateProduct = (data: DuplicateProductInput) =>
  commerceWrite<Versioned>('/product/duplicate', data);
export const uploadProductCover = async (
  file: File,
  options?: UploadProductCoverOptions
): Promise<CoverUploadResult> => {
  const name = (file.name || '').toLowerCase();
  if (!/\.(png|jpe?g|webp)$/.test(name)) {
    throw new Error(t('commerce.product.coverInvalidType'));
  }
  if (!file.size || file.size > 2 * 1024 * 1024) {
    throw new Error(t('commerce.product.coverTooLarge'));
  }
  const uploaded = await uploadFile(file, {
    resolvePreview: false,
    silentError: true,
    onProgress: options?.onProgress,
    signal: options?.signal,
  });
  if (!uploaded.attachId) {
    throw new Error(t('commerce.product.coverUploadFailed'));
  }
  return {
    attach_id: uploaded.attachId,
    cover_url: `/blade-commerce/shop/cover?id=${encodeURIComponent(uploaded.attachId)}`,
    original_name: uploaded.originalName,
    size: uploaded.size,
  };
};
export const setProductStatus = ({ id, lock_version }: Versioned, status: 2 | 3) =>
  commerceWrite<Versioned>('/product/status', { id, lock_version, status });
export const removeProduct = ({ id, lock_version }: Versioned) =>
  commerceWrite<Versioned>('/product/remove', { id, lock_version });
export const batchSetProductStatus = (status: 2 | 3, items: BatchVersionedItem[]) =>
  commerceWrite<BatchProductMutationResult>('/product/batch-status', { status, items });
export const batchMoveProductCategory = (categoryId: string, items: BatchVersionedItem[]) =>
  commerceWrite<BatchProductMutationResult>('/product/batch-category', {
    category_id: categoryId,
    items,
  });
export const batchRemoveProducts = (items: BatchVersionedItem[]) =>
  commerceWrite<BatchProductMutationResult>('/product/batch-remove', { items });
export const saveSku = (data: SkuInput) =>
  commerceWrite<Versioned>('/product/sku/submit', data, true);
export const removeSku = ({ id, lock_version }: Versioned) =>
  commerceWrite<Versioned>('/product/sku/remove', { id, lock_version });
export const bindFile = (sku_id: string, lock_version: string, attach_id: string) =>
  commerceWrite<Versioned>('/product/file/bind', { sku_id, lock_version, attach_id }, true);
