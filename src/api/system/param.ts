import request from '@/axios';
import { t } from '@/lang';
import type { BladeResponse } from '@/types/option';
import type { PageResult } from '@/types/list';

export interface ParamRecord {
  id: string;
  tenantId?: string;
  paramName: string;
  paramKey: string;
  paramValue: string;
  remark?: string;
}

export interface ParamQuery {
  paramName?: string;
  paramKey?: string;
}

interface ParamDTO {
  id: string;
  tenant_id: string;
  param_name: string;
  param_key: string;
  param_value: string;
  remark?: string;
}

const fromDTO = (dto: ParamDTO): ParamRecord => {
  if (typeof dto.id !== 'string') throw new Error(t('errors.api.paramInvalidId'));
  return {
    id: dto.id,
    tenantId: dto.tenant_id,
    paramName: dto.param_name,
    paramKey: dto.param_key,
    paramValue: dto.param_value,
    remark: dto.remark,
  };
};

export const getList = async (current: number, size: number, params: ParamQuery = {}) => {
  const response = await request<BladeResponse<PageResult<ParamDTO>>>({
    url: '/blade-system/param/list',
    method: 'get',
    params: {
      current,
      size,
      param_name: params.paramName?.trim(),
      param_key: params.paramKey?.trim(),
    },
  });
  return {
    ...response,
    data: {
      ...response.data,
      data: { ...response.data.data, records: response.data.data.records.map(fromDTO) },
    },
  };
};

/** 后端暂无参数详情端点，按键筛选后完整翻页，并始终按字符串 ID 精确定位。 */
export const getFreshRecord = async (id: string, paramKey: string) => {
  let current = 1;
  let scanned = 0;
  while (true) {
    const response = await getList(current, 100, { paramKey });
    const page = response.data.data;
    const found = page.records.find(row => row.id === id);
    if (found) return found;
    scanned += page.records.length;
    if (!page.records.length || scanned >= page.total) return null;
    current += 1;
  }
};

export const remove = (ids: string) =>
  request<BladeResponse<{ affected: number }>>({
    url: '/blade-system/param/remove',
    method: 'post',
    params: { ids },
  });

const submit = (row: Partial<ParamRecord>) =>
  request<BladeResponse<{ id: string }>>({
    url: '/blade-system/param/submit',
    method: 'post',
    data: {
      id: row.id,
      param_name: row.paramName?.trim(),
      param_key: row.paramKey?.trim(),
      param_value: row.paramValue,
      remark: row.remark,
    },
  });

export const add = submit;
export const update = submit;
