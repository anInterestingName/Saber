import request from '@/axios';
import { t } from '@/lang';
import type { BladeResponse, TenantOption } from '@/types/option';
import type { PageResult } from '@/types/list';

export interface TenantRecord {
  id: string;
  tenantId: string;
  tenantName: string;
  linkman: string;
  contactNumber: string;
  address: string;
  status: number;
}
interface TenantDTO {
  id: string;
  tenant_id: string;
  tenant_name: string;
  linkman: string;
  contact_number: string;
  address?: string;
  status: number;
}
export interface TenantQuery {
  tenantId?: string;
  tenantName?: string;
}
const fromDTO = (dto: TenantDTO): TenantRecord => {
  if (typeof dto.id !== 'string') throw new Error(t('errors.api.tenantInvalidId'));
  return {
    id: dto.id,
    tenantId: dto.tenant_id,
    tenantName: dto.tenant_name,
    linkman: dto.linkman,
    contactNumber: dto.contact_number,
    address: dto.address || '',
    status: dto.status,
  };
};
export const getList = async (current: number, size: number, params: TenantQuery = {}) => {
  const response = await request<BladeResponse<PageResult<TenantDTO>>>({
    url: '/blade-system/tenant/list',
    method: 'get',
    params: { current, size, tenant_id: params.tenantId, tenant_name: params.tenantName },
  });
  return {
    ...response,
    data: {
      ...response.data,
      data: {
        ...response.data.data,
        records: response.data.data.records.map(fromDTO),
      },
    },
  };
};
export const remove = (ids: string) =>
  request({
    url: '/blade-system/tenant/remove',
    method: 'post',
    data: { ids: ids.split(',').filter(Boolean) },
  });
const submit = (row: Partial<TenantRecord>) =>
  request({
    url: '/blade-system/tenant/submit',
    method: 'post',
    data: {
      id: row.id,
      tenant_id: row.tenantId,
      tenant_name: row.tenantName,
      linkman: row.linkman,
      contact_number: row.contactNumber,
      address: row.address,
      status: row.status ?? 1,
    },
  });
export const add = submit;
export const update = submit;
/** tenantId 是业务租户编号，查询元数据不会改变认证会话或请求头。 */
export const info = async (tenantId: string) => {
  const response = await request<BladeResponse<TenantDTO>>({
    url: '/blade-system/tenant/info',
    method: 'get',
    params: { tenantId },
  });
  return { ...response, data: { ...response.data, data: fromDTO(response.data.data) } };
};
/** 仅由具有 tenant:list 权限的管理选择器调用，完整翻页。 */
export const getTenantSelect = async () => {
  const options: TenantOption[] = [];
  let current = 1;
  while (true) {
    const response = await getList(current, 200);
    const page = response.data.data;
    options.push(
      ...page.records.map(row => ({ tenantId: row.tenantId, tenantName: row.tenantName }))
    );
    if (!page.records.length || options.length >= page.total) break;
    current++;
  }
  return { data: { code: 200, msg: '', data: options } };
};
