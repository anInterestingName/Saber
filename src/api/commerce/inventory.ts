import type { PageResult } from '@/types/list';
import { commercePage, commerceRead, commerceWrite, type Versioned } from './admin';
import type { CardFormat, StockStatus } from './selfService';

export interface CardSummary {
  id: string;
  sku_id: string;
  batch_id: string;
  masked_content: string;
  status: number;
  order_item_id?: string;
  product_id?: string;
  product_name?: string;
  sku_name?: string;
  sku_code?: string;
  batch_source_name?: string;
  order_id?: string;
  order_no?: string;
  create_time?: string;
  sold_time?: string;
}

export interface CardStatusCounts {
  all: number;
  available: number;
  sold: number;
  disabled: number;
}

export interface CardPageResult extends PageResult<CardSummary> {
  status_counts?: CardStatusCounts;
}

export interface CardListQuery {
  product_id?: string;
  sku_id?: string;
  batch_id?: string;
  status?: number;
  order_no?: string;
  from_time?: string;
  to_time?: string;
}

export interface BatchSummary {
  id: string;
  sku_id: string;
  source_name: string;
  card_count: number;
  create_time: string;
  product_id?: string;
  product_name?: string;
  sku_name?: string;
  sku_code?: string;
  available_count?: number;
  sold_count?: number;
  disabled_count?: number;
}

export interface CardBatchListQuery {
  product_id?: string;
  sku_id?: string;
}

export interface InventorySkuOption {
  product_id: string;
  product_name: string;
  product_code: string;
  product_status: number;
  sku_id: string;
  sku_code: string;
  sku_name: string;
  sku_status: number;
  points_price?: string;
  available_count: number;
  sold_count: number;
  disabled_count: number;
  stock_status?: StockStatus;
  effective_usage_button_text?: string;
  effective_redeem_url?: string;
  effective_card_format?: CardFormat;
  has_custom_delivery?: boolean;
  has_custom_format?: boolean;
}

export interface InventorySkuOptionsResult {
  records: InventorySkuOption[];
  total_skus?: number;
  total_available?: number;
  total_sold?: number;
  total_disabled?: number;
  alert_sku_count?: number;
  low_stock_threshold?: number;
  zero_stock_skus?: number;
  low_stock_skus?: number;
}

export interface CardPreview {
  valid: boolean;
  count: number;
  error_count: number;
  errors: { row: number; code: string; message?: string }[];
  preview_digest: string;
  accepted_count?: number;
  skipped_duplicate_count?: number;
  skipped_exists_count?: number;
  relaxed_fallback_count?: number;
}

export interface PreviewInput {
  sku_id: string;
  source_name: string;
  contents: string[];
  skip_duplicates?: boolean;
  strict_format?: boolean;
}

export interface LookupCardInput {
  card_content: string;
  product_id?: string;
  sku_id?: string;
}

export interface LookupCardResult {
  records: CardSummary[];
}

export interface BatchCardFailure {
  id: string;
  code: string;
  message: string;
}

export interface BatchCardOperationResult {
  succeeded_count: number;
  skipped_count: number;
  skipped_sold_count: number;
  failed_count: number;
  succeeded_ids?: string[];
  transfer_batch_id?: string;
  failures?: BatchCardFailure[];
  skipped_ids?: string[];
  target_sku_id?: string;
  source_name?: string;
}

export type CardScopeAction =
  | 'disable_available'
  | 'enable_disabled'
  | 'delete_unsold'
  | 'delete_disabled';

export interface ScopeCardActionInput {
  action: CardScopeAction;
  batch_id?: string;
  sku_id?: string;
}

export interface TransferCardsInput {
  ids: string[];
  target_sku_id: string;
  source_name?: string;
}

/**
 * 聚合查询当前租户权限内全部卡密商品、SKU 生效配置及各状态库存分布。
 */
export const getInventorySkuOptions = (query?: { only_alert?: boolean; product_id?: string }) =>
  commerceRead<InventorySkuOptionsResult>('/inventory/sku-options', query);

/**
 * 分页查询掩码卡密库存列表及状态分布统计。
 */
export const getCards = (current: number, size: number, query: CardListQuery) =>
  commerceRead<CardPageResult>('/inventory/card/list', { current, size, ...query });

/**
 * 分页查询卡密导入批次列表及批次消耗分布。
 */
export const getCardBatches = (current: number, size: number, query: CardBatchListQuery) =>
  commercePage<BatchSummary>('/inventory/batch/list', current, size, query);

/**
 * 通过 POST 请求体传递卡密原文并在服务端计算 HMAC 盲索引精准定位（零明文回显）。
 */
export const lookupCardByContent = (data: LookupCardInput, silentError = false) =>
  commerceWrite<LookupCardResult>('/inventory/card/lookup', data, silentError);

/**
 * 在服务端内存预校验导入卡密列表并生成摘要凭据。
 */
export const previewCards = (data: PreviewInput, signal?: AbortSignal) =>
  commerceWrite<CardPreview>('/inventory/preview', data, true, signal);

/**
 * 提交经预览摘要锁定的卡密批次入库。
 */
export const importCards = (data: PreviewInput, preview_digest: string, request_id: string) =>
  commerceWrite<BatchSummary>('/inventory/import', { ...data, preview_digest, request_id }, true);

/**
 * 切换单张未售卡密的可售/停用状态。
 */
export const setCardStatus = (id: string, status: 1 | 3) =>
  commerceWrite<Versioned>('/inventory/card/status', { id, status });

/**
 * 批量切换勾选的未售卡密可售/停用状态（单次 1~200 条）。
 */
export const batchSetCardStatus = (ids: string[], status: 1 | 3) =>
  commerceWrite<BatchCardOperationResult>('/inventory/card/batch-status', { ids, status });

/**
 * 批量逻辑删除勾选的未售卡密（服务端硬性保护已售卡密）。
 */
export const batchDeleteCards = (ids: string[]) =>
  commerceWrite<BatchCardOperationResult>('/inventory/card/batch-delete', { ids });

/**
 * 按批次或规格范围整批停用、启用或清理未售/已停用卡密。
 */
export const batchOperateCardsByScope = (data: ScopeCardActionInput) =>
  commerceWrite<BatchCardOperationResult>('/inventory/card/scope-action', data);

/**
 * 将勾选的未售卡密在事务内解密校验并重加密转移至目标规格。
 */
export const transferCards = (data: TransferCardsInput) =>
  commerceWrite<BatchCardOperationResult>('/inventory/card/transfer', data);
