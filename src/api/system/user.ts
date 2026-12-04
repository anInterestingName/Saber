import request, { BladeBusinessError } from '@/axios';
import { AxiosHeaders } from 'axios';
import { t } from '@/lang';
import type { BladeResponse } from '@/types/option';
import type { PageResult } from '@/types/list';
import type { Translations } from '@/utils/displayLabels';
import { getAuthSession, isSessionCurrent, StaleSessionError } from '@/utils/session';

export interface UserRecord {
  id: string;
  tenantId: string;
  account: string;
  name: string;
  realName: string;
  avatar: string;
  email: string;
  phone: string;
  deptId: string;
  postId: string;
  roleId: string;
  status: number;
  statusName: string;
  translations?: Translations;
}
interface UserDTO {
  id: string;
  tenant_id: string;
  account: string;
  name: string;
  real_name: string;
  avatar?: string;
  email: string;
  phone: string;
  dept_id: string;
  post_id: string;
  role_id: string;
  status: number;
  translations?: Translations;
}
export interface UserQuery {
  account?: string;
  realName?: string;
  deptId?: string;
}
export interface UserInput {
  id?: string;
  account?: string;
  password?: string;
  name?: string;
  realName?: string;
  avatar?: string;
  email?: string;
  phone?: string;
  deptId?: string | string[];
  postId?: string | string[];
  roleId?: string | string[];
  status?: number;
}
export interface SelfUserInfoInput {
  name: string;
  realName?: string;
  avatar?: string;
  email?: string;
  phone?: string;
}
export interface UserUnlockResult {
  affected: number;
  unlocked: number;
  frozenIds: string[];
}
export interface UserImportResult {
  imported: number;
  ids: string[];
  errors: { row: number; message: string }[];
}
export interface UserGrantResult {
  id: string;
  success: boolean;
  message: string;
}
export const splitUserIds = (value?: string | string[]) => [
  ...new Set(
    (Array.isArray(value) ? value : (value || '').split(',')).map(id => id.trim()).filter(Boolean)
  ),
];
const fromDTO = (dto: UserDTO): UserRecord => {
  if (typeof dto.id !== 'string' || typeof dto.dept_id !== 'string')
    throw new Error(t('errors.api.userOrDeptInvalidId'));
  return {
    id: dto.id,
    tenantId: dto.tenant_id,
    account: dto.account,
    name: dto.name,
    realName: dto.real_name,
    avatar: dto.avatar || '',
    email: dto.email,
    phone: dto.phone,
    deptId: dto.dept_id,
    postId: dto.post_id || '',
    roleId: dto.role_id || '',
    status: dto.status,
    translations: dto.translations,
    statusName: dto.status === 1 ? t('common.normal') : t('common.frozen'),
  };
};
export const getList = async (current: number, size: number, params: UserQuery = {}) => {
  const response = await request<BladeResponse<PageResult<UserDTO>>>({
    url: '/blade-system/user/list',
    method: 'get',
    params: {
      current,
      size,
      account: params.account,
      real_name: params.realName,
      dept_id: params.deptId,
    },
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
export const getUser = async (id: string) => {
  const response = await request<BladeResponse<UserDTO>>({
    url: '/blade-system/user/detail',
    method: 'get',
    params: { id },
  });
  return { ...response, data: { ...response.data, data: fromDTO(response.data.data) } };
};
export const getUserInfo = async () => {
  const response = await request<BladeResponse<{ user: UserDTO }>>({
    url: '/blade-system/user/info',
    method: 'get',
  });
  return { ...response, data: { ...response.data, data: fromDTO(response.data.data.user) } };
};
const submit = (row: UserInput) => {
  if (
    row.id &&
    ['name', 'realName', 'phone', 'deptId', 'postId', 'roleId', 'status'].some(
      field => !(field in row)
    )
  ) {
    throw new Error(t('errors.api.userReadFullRequired'));
  }
  const depts = splitUserIds(row.deptId);
  if (depts.length > 1) throw new Error(t('errors.api.userSingleDeptOnly'));
  return request<BladeResponse<{ id: string }>>({
    url: '/blade-system/user/submit',
    method: 'post',
    data: {
      id: row.id,
      account: row.account,
      name: row.name,
      real_name: row.realName,
      avatar: row.avatar,
      email: row.email,
      phone: row.phone,
      dept_id: depts[0] || '0',
      post_id: splitUserIds(row.postId).join(','),
      role_id: splitUserIds(row.roleId).join(','),
      status: row.status ?? 1,
      ...(row.id ? {} : { password: row.password }),
    },
  });
};
export const add = submit;
export const update = submit;
export const updateUserInfo = async (payload: SelfUserInfoInput) => {
  const response = await request<BladeResponse<UserDTO>>({
    url: '/blade-system/user/update-info',
    method: 'post',
    data: {
      name: payload.name.trim(),
      real_name: payload.realName?.trim() || '',
      avatar: payload.avatar?.trim() || '',
      email: payload.email?.trim() || '',
      phone: payload.phone?.trim() || '',
    },
  });
  return { ...response, data: { ...response.data, data: fromDTO(response.data.data) } };
};
export const unlock = async (ids: string) => {
  const response = await request<
    BladeResponse<{ affected: number; unlocked: number; frozen_ids?: string[] }>
  >({
    url: '/blade-system/user/unlock',
    method: 'post',
    data: { ids: splitUserIds(ids) },
  });
  const d = response.data.data;
  return {
    ...response,
    data: {
      ...response.data,
      data: {
        affected: Number(d?.affected ?? 0),
        unlocked: Number(d?.unlocked ?? 0),
        frozenIds: Array.isArray(d?.frozen_ids) ? d.frozen_ids : [],
      } satisfies UserUnlockResult,
    },
  };
};
export const remove = (ids: string) =>
  request({ url: '/blade-system/user/remove', method: 'post', data: { ids: splitUserIds(ids) } });
export const resetPassword = (ids: string) =>
  request<BladeResponse<{ affected: number }>>({
    url: '/blade-system/user/reset-password',
    method: 'post',
    data: { ids: splitUserIds(ids) },
  });
export const updatePassword = (oldPassword: string, newPassword: string, confirmation: string) => {
  if (newPassword !== confirmation) throw new Error(t('errors.api.passwordMismatch'));
  return request({
    url: '/blade-system/user/update-password',
    method: 'post',
    data: { old_password: oldPassword, new_password: newPassword },
  });
};
/** 每个目标精确回读完整资料后提交，仅重试失败目标，服务端仍校验分配权限。 */
export const grant = async (userIds: string, roleIds: string): Promise<UserGrantResult[]> => {
  const results: UserGrantResult[] = [];
  const generation = getAuthSession()?.generation;
  for (const id of splitUserIds(userIds)) {
    if (!generation || !isSessionCurrent(generation)) throw new StaleSessionError();
    try {
      const before = (await getUser(id)).data.data;
      await update({ ...before, roleId: roleIds });
      const after = (await getUser(id)).data.data;
      if (splitUserIds(after.roleId).sort().join(',') !== splitUserIds(roleIds).sort().join(','))
        throw new Error(t('errors.api.roleReadbackMismatch'));
      results.push({ id, success: true, message: t('errors.api.roleGrantSaved') });
    } catch (error) {
      if (error instanceof StaleSessionError) throw error;
      results.push({
        id,
        success: false,
        message: error instanceof Error ? error.message : t('errors.api.saveFailed'),
      });
    }
  }
  return results;
};
export const importUsers = async (file: File): Promise<UserImportResult> => {
  const data = new FormData();
  data.append('file', file);
  try {
    return (
      await request<BladeResponse<UserImportResult>>({
        url: '/blade-system/user/import',
        method: 'post',
        data,
      })
    ).data.data;
  } catch (error) {
    if (
      error instanceof BladeBusinessError &&
      error.payload &&
      'imported' in error.payload &&
      'ids' in error.payload &&
      'errors' in error.payload
    ) {
      const result = error.payload as UserImportResult;
      if (
        typeof result.imported === 'number' &&
        Array.isArray(result.ids) &&
        Array.isArray(result.errors)
      )
        return result;
    }
    throw error;
  }
};
export const exportUsers = (params: UserQuery) =>
  request<Blob>({
    url: '/blade-system/user/export',
    method: 'get',
    responseType: 'blob',
    params: { account: params.account, real_name: params.realName, dept_id: params.deptId },
  });
/** 导入九列 CSV 模板与十一列导出契约独立。 */
export const downloadUserTemplate = async () => ({
  data: new Blob(
    [`\uFEFF${t('common.userImportTemplateHeaders')}\r\n`],
    { type: 'text/csv;charset=utf-8' }
  ),
  headers: { 'content-type': 'text/csv;charset=utf-8' },
  status: 200,
  statusText: 'OK',
  config: { headers: new AxiosHeaders() },
});
