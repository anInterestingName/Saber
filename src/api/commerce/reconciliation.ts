import { commerceWrite } from './admin';

export interface ReconcileQuery {
  account_id: string;
  from_time: string;
  to_time: string;
}

export interface ReconcileResult {
  records: { kind: string; subject_id: string; message: string }[];
  truncated: boolean;
  checked_at: string;
  next_cursor: string;
  scanned_roots: number;
}

export const reconcile = (query: ReconcileQuery, cursor = '') =>
  commerceWrite<ReconcileResult>('/reconciliation/check', { ...query, cursor, page_size: 50 });
