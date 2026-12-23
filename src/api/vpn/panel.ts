import request from '@/axios';
import type { PageResult } from '@/types/list';
import type { BladeResponse } from '@/types/option';

export interface PanelStatus {
  status:
    | 'connected'
    | 'unreachable'
    | 'auth_failed'
    | 'invalid_response'
    | 'disabled'
    | 'service_unavailable';
  version?: string;
  sampledAt?: string;
}

export type PanelProtocol = 'vless' | 'vmess' | 'trojan';

export interface PanelInbound {
  id: string;
  tag: string;
  protocol: string;
  transport: string;
  security: string;
  missing: boolean;
  published: boolean;
  reappeared: boolean;
  isolated: boolean;
}

export interface PanelInboundCatalog {
  syncState: 'NEVER_SYNCED' | 'SYNCED' | 'STALE';
  syncedAt: string;
  attemptedAt: string;
  createProtocol: string;
  revision: string;
  records: PanelInbound[];
}

export interface VpnPanel {
  id: string;
  revision: string;
  key: string;
  name: string;
  origin: string;
  enabled: boolean;
  maskedUsername?: string;
  credentialsSet: boolean;
  createProtocol?: PanelProtocol;
  probe?: PanelStatus;
}

export interface PanelStatusCounts {
  all: number;
  connected: number;
  alert: number;
  disabled: number;
}

export interface PanelPageResult extends PageResult<VpnPanel> {
  statusCounts?: PanelStatusCounts;
}

export interface PanelListQuery {
  keyword?: string;
  status?: string;
}

export interface PanelForm {
  id?: string;
  revision?: string;
  key: string;
  name: string;
  origin: string;
  enabled: boolean;
  username?: string;
  password?: string;
  createProtocol?: PanelProtocol | '';
}

const base = '/blade-vpn/panel';

export const listPanels = (
  current: number,
  size: number,
  signal: AbortSignal,
  query?: PanelListQuery
) =>
  request<BladeResponse<PanelPageResult>>({
    url: `${base}/list`,
    params: {
      current,
      size,
      ...(query?.keyword?.trim() ? { keyword: query.keyword.trim() } : {}),
      ...(query?.status && query.status !== 'all' ? { status: query.status } : {}),
    },
    signal,
    meta: { silentError: true },
  });

export const getPanel = (id: string, signal: AbortSignal) =>
  request<BladeResponse<VpnPanel>>({
    url: `${base}/detail`,
    params: { id },
    signal,
    meta: { silentError: true },
  });

export const savePanel = (data: PanelForm, signal: AbortSignal) =>
  request<BladeResponse<VpnPanel>>({
    url: `${base}/save`,
    method: 'post',
    data,
    signal,
    meta: { silentError: true },
  });

export const deletePanel = (data: Pick<VpnPanel, 'id' | 'revision'>, signal: AbortSignal) =>
  request<BladeResponse<VpnPanel>>({
    url: `${base}/delete`,
    method: 'post',
    data,
    signal,
    meta: { silentError: true },
  });

export const probePanel = (id: string, signal: AbortSignal) =>
  request<BladeResponse<VpnPanel>>({
    url: `${base}/probe`,
    method: 'post',
    data: { id },
    signal,
    meta: { silentError: true },
  });

export const getPanelInbounds = (id: string, signal: AbortSignal) =>
  request<BladeResponse<PanelInboundCatalog>>({
    url: `${base}/inbounds`,
    params: { id },
    signal,
    meta: { silentError: true },
  });

export const refreshPanelInbounds = (id: string, signal: AbortSignal) =>
  request<BladeResponse<PanelInboundCatalog>>({
    url: `${base}/inbounds/refresh`,
    method: 'post',
    data: { id },
    signal,
    meta: { silentError: true },
  });

export type InboundReviewView = 'accounts' | 'versions' | 'orders' | 'history';

export interface InboundReviewRow {
  id: string;
  accountId: string;
  cycleId: string;
  versionId: string;
  orderId: string;
  tenantId: string;
  username: string;
  name: string;
  state: string;
  reason: string;
  observedTags: string[];
  targetTags: string[];
  remoteStatus: string;
  frozen: boolean;
  quotaBytes: string;
  expiresAt: string;
  requestId: string;
  updatedAt: string;
  actorId: string;
  revision: string;
  adoption: boolean;
  legacyOrderMappingAllowed: boolean;
}

export interface InboundReviewRequest {
  panelId: string;
  revision: string;
  accountId: string;
  requestId: string;
  cycleId?: string;
  versionId?: string;
  observedTags?: string[];
  targetTags?: string[];
}

export const listInboundReview = (
  panelId: string,
  view: InboundReviewView,
  afterId: string,
  signal: AbortSignal
) =>
  request<BladeResponse<{ records: InboundReviewRow[]; nextAfterId: string }>>({
    url: `${base}/inbounds/review`,
    params: { panelId, view, ...(afterId !== '0' && { afterId }) },
    signal,
    meta: { silentError: true },
  });

export const applyInboundReview = (data: InboundReviewRequest, signal: AbortSignal) =>
  request<BladeResponse<InboundReviewRow>>({
    url: `${base}/inbounds/review`,
    method: 'post',
    data,
    signal,
    timeout: 45000,
  });

export const setInboundRollout = (
  data: {
    panelId: string;
    inboundId: string;
    revision: string;
    action: 'isolate' | 'publish';
    ingressIsolated: boolean;
    subscriptionHostHidden: boolean;
    externalAccountsChecked: boolean;
    connectivityChecked: boolean;
  },
  signal: AbortSignal
) =>
  request<BladeResponse<PanelInboundCatalog>>({
    url: `${base}/inbounds/rollout`,
    method: 'post',
    data,
    signal,
  });
