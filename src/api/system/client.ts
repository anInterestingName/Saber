import request from '@/axios';
import type { BladeResponse } from '@/types/option';
import type { PageResult } from '@/types/list';

export interface ClientTokenPolicy {
  audiences?: string[];
  tenantIds?: string[];
  accessTokenSeconds?: number;
  refreshTokenSeconds?: number;
}

export interface ClientRecord {
  id: string;
  clientId: string;
  name: string;
  kind: 'machine' | 'web';
  scopes: string[];
  redirectUris: string[];
  refreshEnabled: boolean;
  tokenPolicy?: ClientTokenPolicy;
  revision: number;
  state: string;
  operationKey: string;
  operationAction: string;
  recoveryRequest?: ClientOperation;
}
export interface ClientOperation {
  action: 'create' | 'edit' | 'rotate' | 'revoke' | 'delete';
  operationKey: string;
  id?: string;
  revision?: number;
  name?: string;
  kind?: 'machine' | 'web';
  scopes?: string[];
  redirectUris?: string[];
  refreshEnabled?: boolean;
  tokenPolicy?: ClientTokenPolicy;
}
export const getList = (current: number, size: number, params: { clientId?: string }) =>
  request<BladeResponse<PageResult<ClientRecord>>>({
    url: '/blade-auth/client/list',
    params: { ...params, current, size },
  });
export const getDetail = (id: string) =>
  request<BladeResponse<ClientRecord>>({ url: '/blade-auth/client/detail', params: { id } });
export const operateClient = (data: ClientOperation) =>
  request<BladeResponse<{ client: ClientRecord; secret?: string; replayed: boolean }>>({
    url: '/blade-auth/client/operation',
    method: 'post',
    data,
  });
