import request from '@/axios';

export type KnownInboxEventType =
  | 'PAYMENT_REFUND_PENDING'
  | 'PAYMENT_REFUND_RESULT'
  | 'DIRECT_PURCHASE_FALLBACK';
export type InboxEventType = KnownInboxEventType | (string & {});
export type InboxActionStatus = 'OPEN' | 'HANDLED' | 'INFO';
export type InboxHandleResult = 'APPROVED' | 'REJECTED' | 'BUYER_CANCELLED' | '' | (string & {});

export interface InboxItem {
  id: string;
  recipient_user_id: string;
  event_type: InboxEventType;
  biz_type: string;
  biz_id: string;
  title: string;
  summary: string;
  action_url: string;
  action_status: InboxActionStatus;
  handled_by: string;
  handled_by_name: string;
  handled_at: string;
  handle_result: InboxHandleResult;
  is_read: boolean;
  read_time: string;
  create_time: string;
  sync_seq?: string | number;
}

export interface InboxSyncResult {
  items: InboxItem[];
  next_seq: string | number;
  has_more: boolean;
  full_resync_required: boolean;
  unread_count: string | number;
  open_action_count: string | number;
}

export interface MyInboxQuery {
  action_status?: InboxActionStatus | '';
  unread_only?: boolean;
}

export interface MyInboxPage {
  records: InboxItem[];
  total: string | number;
  size: string | number;
  current: string | number;
  unread_count: string | number;
  open_action_count: string | number;
}

export interface InboxSummary {
  unread_count: string | number;
  open_action_count: string | number;
}

export interface MarkInboxReadInput {
  id?: string;
  mark_all?: boolean;
}

export interface MarkInboxReadResult {
  updated_count: string | number;
  unread_count: string | number;
  open_action_count: string | number;
}

export type EmailDigestMode = 'IMMEDIATE' | 'DIGEST_5M' | 'DIGEST_1H';

export interface NotificationPreference {
  event_type: InboxEventType;
  inbox_enabled: boolean;
  email_enabled: boolean;
  email_digest_mode?: EmailDigestMode;
  mandatory?: boolean;
}

export interface NotificationPreferenceList {
  records: NotificationPreference[];
}

export interface SaveNotificationPreferenceInput {
  event_type: InboxEventType;
  inbox_enabled: boolean;
  email_enabled: boolean;
  email_digest_mode?: EmailDigestMode;
}

export interface SaveNotificationPreferenceResult {
  preference: NotificationPreference;
}

const base = '/blade-desk/inbox';

export const listMyInbox = async (
  current: number,
  size: number,
  query: MyInboxQuery = {},
  silentError = false,
  signal?: AbortSignal
) =>
  (
    await request.get<{ data: MyInboxPage }>(`${base}/list`, {
      params: {
        current,
        size,
        ...(query.action_status ? { action_status: query.action_status } : {}),
        ...(query.unread_only !== undefined ? { unread_only: query.unread_only } : {}),
      },
      signal,
      meta: { silentError },
    })
  ).data.data;

export const getMyInboxSummary = async (silentError = true) =>
  (
    await request.get<{ data: InboxSummary }>(`${base}/summary`, {
      meta: { silentError },
    })
  ).data.data;

export const syncMyInbox = async (
  afterSeq: number | string,
  limit = 50,
  silentError = true,
  signal?: AbortSignal
) =>
  (
    await request.get<{ data: InboxSyncResult }>(`${base}/sync`, {
      params: {
        after_seq: afterSeq,
        limit,
      },
      signal,
      meta: { silentError },
    })
  ).data.data;

export const markInboxRead = async (data: MarkInboxReadInput, silentError = false) =>
  (
    await request.post<{ data: MarkInboxReadResult }>(`${base}/read`, data, {
      meta: { silentError },
    })
  ).data.data;

export const getNotificationPreferences = async (silentError = false) =>
  (
    await request.get<{ data: NotificationPreferenceList }>(`${base}/preferences`, {
      meta: { silentError },
    })
  ).data.data;

export const saveNotificationPreference = async (
  data: SaveNotificationPreferenceInput,
  silentError = false
) =>
  (
    await request.post<{ data: SaveNotificationPreferenceResult }>(`${base}/preferences`, data, {
      meta: { silentError },
    })
  ).data.data;
