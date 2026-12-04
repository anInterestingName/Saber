import { commercePage, commerceWrite } from './admin';

export interface Account {
  id: string;
  owner_id: string;
  owner_account?: string;
  owner_name?: string;
  owner_status?: number;
  available: string;
  status: number;
  state_revision: string;
}

export type EntrySource =
  | 'MANUAL'
  | 'REVERSAL'
  | 'REDEMPTION'
  | 'RECHARGE'
  | 'REFUND_HOLD'
  | 'REFUND_RELEASE';

export interface Entry {
  id: string;
  account_id: string;
  account_revision: string;
  delta: string;
  before_value: string;
  after_value: string;
  source_type: EntrySource;
  source_id: string;
  reason: string;
  reversal_of_id: string;
  create_user: string;
  create_time: string;
}

export const getAccounts = (
  current: number,
  size: number,
  query: { owner_id?: string; keyword?: string; status: number }
) => commercePage<Account>('/asset/account/list', current, size, query);
export const getEntries = (
  current: number,
  size: number,
  query: { account_id: string; source_type: EntrySource | '' }
) => commercePage<Entry>('/asset/entry/list', current, size, query);
export const adjustPoints = (owner_id: string, delta: string, reason: string, request_id: string) =>
  commerceWrite<Entry>(
    '/asset/adjust',
    { owner_id, delta, reason, request_id, asset_type: 'POINTS' },
    true
  );
export const reverseEntry = (entry_id: string, reason: string, request_id: string) =>
  commerceWrite<Entry>('/asset/reverse', { entry_id, reason, request_id }, true);
export const setAccountStatus = ({ id, state_revision }: Account, status: 1 | 2) =>
  commerceWrite('/asset/account/status', { id, state_revision, status });
