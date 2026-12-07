import request from '@/axios';
import { t } from '@/lang';
import type { BladeResponse } from '@/types/option';
export interface RegionRecord {
  code: string;
  parentCode: string;
  name: string;
  level: number;
  sort: number;
  remark: string;
  provinceCode?: string;
  provinceName?: string;
  cityCode?: string;
  cityName?: string;
  districtCode?: string;
  districtName?: string;
  ancestors?: string;
}
interface RegionDTO {
  code: string;
  parent_code: string;
  name: string;
  region_level: number;
  sort: number;
  remark?: string;
  province_code?: string;
  province_name?: string;
  city_code?: string;
  city_name?: string;
  district_code?: string;
  district_name?: string;
  ancestors?: string;
  children?: RegionDTO[];
}
const fromDTO = (row: RegionDTO): RegionRecord => ({
  code: row.code,
  parentCode: row.parent_code,
  name: row.name,
  level: row.region_level,
  sort: row.sort,
  remark: row.remark || '',
  ancestors: row.ancestors,
  provinceCode: row.province_code,
  provinceName: row.province_name,
  cityCode: row.city_code,
  cityName: row.city_name,
  districtCode: row.district_code,
  districtName: row.district_name,
});
/** 非分页接口，返回数组，不构造服务端 total。 */
export const getList = async (
  params: { parentCode?: string; code?: string; name?: string } = {},
  config?: { silentError?: boolean }
) => {
  const response = await request<BladeResponse<RegionDTO[]>>({
    url: '/blade-system/region/list',
    method: 'get',
    meta: config?.silentError ? { silentError: true } : undefined,
    params: { parent_code: params.parentCode, code: params.code, name: params.name },
  });
  return { ...response, data: { ...response.data, data: response.data.data.map(fromDTO) } };
};
export function getLazyTree<T>(
  parentCode: string,
  config?: { silentError?: boolean }
): Promise<{ data: BladeResponse<T[]> }>;
export async function getLazyTree(parentCode: string, config?: { silentError?: boolean }) {
  const response = await request<BladeResponse<RegionDTO[]>>({
    url: '/blade-system/region/tree',
    method: 'get',
    meta: config?.silentError ? { silentError: true } : undefined,
    params: { parent_code: parentCode },
  });
  return {
    ...response,
    data: {
      ...response.data,
      data: response.data.data.map(row => ({
        ...fromDTO(row),
        id: row.code,
        title: row.name,
        parentId: row.parent_code,
        hasChildren: !!row.children?.length,
      })),
    },
  };
}
export function getDetail<T = RegionRecord>(
  code: string,
  config?: { silentError?: boolean }
): Promise<{ data: BladeResponse<T> }>;
export async function getDetail(code: string, config?: { silentError?: boolean }) {
  const response = await getList({ code }, config);
  const row = response.data.data.find(item => item.code === code);
  if (!row) throw new Error(t('errors.api.regionNotFound'));
  return { ...response, data: { ...response.data, data: row } };
}
export function getRegionOptions<T>(code: string): Promise<{ data: BladeResponse<T[]> }>;
export async function getRegionOptions(code: string) {
  return getList({ parentCode: code });
}
export const remove = (code: string) =>
  request({ url: '/blade-system/region/remove', method: 'post', data: { code } });
export const submit = (row: RegionRecord) =>
  request({
    url: '/blade-system/region/submit',
    method: 'post',
    data: {
      code: row.code,
      parent_code: row.parentCode,
      name: row.name,
      region_level: row.level,
      sort: row.sort,
      remark: row.remark,
      province_code: row.provinceCode,
      province_name: row.provinceName,
      city_code: row.cityCode,
      city_name: row.cityName,
      district_code: row.districtCode,
      district_name: row.districtName,
    },
  });
