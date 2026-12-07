import request from '@/axios';
import type { BladeResponse } from '@/types/option';
import type { PageResult } from '@/types/list';

export type SystemLogKind = 'api' | 'error';
export interface LogQuery {
  serviceName?: string;
  account?: string;
  path?: string;
  method?: string;
  traceId?: string;
  statusCode?: number;
  errorType?: string;
  startTime?: string;
  endTime?: string;
}
export interface SystemLogRecord {
  id: string;
  tenantId: string;
  serviceName: string;
  userId: string;
  account: string;
  method: string;
  path: string;
  queryParams: string;
  requestBody: string;
  statusCode: number;
  clientIp: string;
  traceId: string;
  createdAt: string;
  durationMs?: number;
  errorType?: string;
  errorMsg?: string;
  stackTrace?: string;
}
interface SystemLogDTO {
  id: string;
  tenant_id: string;
  service_name: string;
  user_id: string;
  account: string;
  method: string;
  path: string;
  query_params?: string;
  request_body?: string;
  status_code: number;
  client_ip: string;
  trace_id: string;
  created_at: string;
  duration_ms?: number;
  error_type?: string;
  error_msg?: string;
  stack_trace?: string;
}
const fromDTO = (row: SystemLogDTO): SystemLogRecord => ({
  id: String(row.id || ''),
  tenantId: row.tenant_id || '',
  serviceName: row.service_name || '',
  userId: String(row.user_id || ''),
  account: row.account || '',
  method: row.method || '',
  path: row.path || '',
  queryParams: row.query_params || '',
  requestBody: row.request_body || '',
  statusCode: row.status_code,
  clientIp: row.client_ip || '',
  traceId: row.trace_id || '',
  createdAt: row.created_at || '',
  durationMs: row.duration_ms,
  errorType: row.error_type,
  errorMsg: row.error_msg,
  stackTrace: row.stack_trace,
});
export const getSystemLogs = async (
  kind: SystemLogKind,
  current: number,
  size: number,
  params: LogQuery = {}
) => {
  const response = await request<BladeResponse<PageResult<SystemLogDTO>>>({
    url: `/blade-system/log/${kind}/list`,
    method: 'get',
    params: {
      current,
      size,
      service_name: params.serviceName?.trim() || undefined,
      account: params.account?.trim() || undefined,
      path: params.path?.trim() || undefined,
      method: params.method?.trim() || undefined,
      trace_id: params.traceId?.trim() || undefined,
      status_code: params.statusCode,
      error_type: kind === 'error' ? params.errorType?.trim() || undefined : undefined,
      start_time: params.startTime?.trim() || undefined,
      end_time: params.endTime?.trim() || undefined,
    },
  });
  return {
    ...response,
    data: {
      ...response.data,
      data: {
        ...response.data.data,
        records: (response.data.data.records || []).map(fromDTO),
      },
    },
  };
};

export const getSystemLogDetail = async (kind: SystemLogKind, id: string) => {
  const response = await request<BladeResponse<SystemLogDTO>>({
    url: `/blade-system/log/${kind}/detail`,
    method: 'get',
    params: { id },
  });
  return {
    ...response,
    data: {
      ...response.data,
      data: fromDTO(response.data.data),
    },
  };
};

export interface UsualLogQuery {
  serviceId?: string;
  serverHost?: string;
  logLevel?: string;
  logId?: string;
  requestUri?: string;
  startTime?: string;
  endTime?: string;
}

export interface UsualLogRecord {
  id: string;
  tenantId: string;
  serviceId: string;
  serverHost: string;
  serverIp: string;
  env: string;
  logLevel: string;
  logId: string;
  logData: string;
  method: string;
  requestUri: string;
  userAgent: string;
  params: string;
  createUser: string;
  account: string;
  createTime: string;
}

interface UsualLogDTO {
  id: string;
  tenant_id: string;
  service_id: string;
  server_host?: string;
  server_ip?: string;
  env?: string;
  log_level?: string;
  log_id?: string;
  log_data?: string;
  method?: string;
  request_uri?: string;
  user_agent?: string;
  params?: string;
  create_user?: string;
  account?: string;
  create_time: string;
}

const fromUsualDTO = (row: UsualLogDTO): UsualLogRecord => ({
  id: String(row.id || ''),
  tenantId: row.tenant_id || '',
  serviceId: row.service_id || '',
  serverHost: row.server_host || '',
  serverIp: row.server_ip || '',
  env: row.env || '',
  logLevel: row.log_level || 'INFO',
  logId: row.log_id || '',
  logData: row.log_data || row.create_time || '',
  method: row.method || '',
  requestUri: row.request_uri || '',
  userAgent: row.user_agent || '',
  params: row.params || '',
  createUser: String(row.create_user || '0'),
  account: row.account || '',
  createTime: row.create_time || '',
});

export const getUsualLogList = async (
  current: number,
  size: number,
  params: UsualLogQuery = {}
) => {
  const response = await request<BladeResponse<PageResult<UsualLogDTO>>>({
    url: '/blade-system/log/usual/list',
    method: 'get',
    params: {
      current,
      size,
      service_id: params.serviceId?.trim() || undefined,
      server_host: params.serverHost?.trim() || undefined,
      log_level: params.logLevel?.trim() || undefined,
      log_id: params.logId?.trim() || undefined,
      request_uri: params.requestUri?.trim() || undefined,
      start_time: params.startTime?.trim() || undefined,
      end_time: params.endTime?.trim() || undefined,
    },
  });
  return {
    ...response,
    data: {
      ...response.data,
      data: {
        ...response.data.data,
        records: (response.data.data.records || []).map(fromUsualDTO),
      },
    },
  };
};

export const getUsualLogDetail = async (id: string) => {
  const response = await request<BladeResponse<UsualLogDTO>>({
    url: '/blade-system/log/usual/detail',
    method: 'get',
    params: { id },
  });
  return {
    ...response,
    data: {
      ...response.data,
      data: fromUsualDTO(response.data.data),
    },
  };
};
