import { commercePage, commerceWrite, type Versioned } from './admin';

export interface CardSummary {
  id: string;
  sku_id: string;
  batch_id: string;
  masked_content: string;
  status: number;
}

export interface BatchSummary {
  id: string;
  sku_id: string;
  source_name: string;
  card_count: number;
  create_time: string;
}

export interface CardPreview {
  valid: boolean;
  count: number;
  error_count: number;
  errors: { row: number; code: string }[];
  preview_digest: string;
}

export interface PreviewInput {
  sku_id: string;
  source_name: string;
  contents: string[];
}

export const getCards = (
  current: number,
  size: number,
  query: { sku_id: string; batch_id: string; status: number }
) => commercePage<CardSummary>('/inventory/card/list', current, size, query);
export const getCardBatches = (current: number, size: number, query: { sku_id: string }) =>
  commercePage<BatchSummary>('/inventory/batch/list', current, size, query);
export const previewCards = (data: PreviewInput, signal: AbortSignal) =>
  commerceWrite<CardPreview>('/inventory/preview', data, true, signal);
export const importCards = (data: PreviewInput, preview_digest: string, request_id: string) =>
  commerceWrite<BatchSummary>('/inventory/import', { ...data, preview_digest, request_id }, true);
export const setCardStatus = (id: string, status: 1 | 3) =>
  commerceWrite<Versioned>('/inventory/card/status', { id, status });
