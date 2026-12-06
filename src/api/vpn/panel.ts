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
