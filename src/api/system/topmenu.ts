import request from '@/axios';
import { buildMenuGrantTree, expandMenuKeysWithAncestors } from '@/api/system/role';
import { t } from '@/lang';
import type { BackendMenuNode } from '@/types/menu';
import type { PageResult } from '@/types/list';
import type { BladeResponse } from '@/types/option';
import type { TreeKey, TreeNode } from '@/types/tree';

export interface TopMenuRecord {
  id: string;
  tenantId: string;
  code: string;
  name: string;
  source: string;
  path: string;
  sort: number;
}

export interface TopMenuQuery {
  name?: string;
  code?: string;
}

interface TopMenuDTO {
  id: string;
  tenant_id?: string;
  code: string;
  name: string;
  source?: string;
  path?: string;
  sort?: number;
}

interface TopMenuGrantTreeDTO {
  menu?: BackendMenuNode[];
}

interface TopMenuGrantKeysDTO {
  menu?: string[];
  menu_ids?: string[];
}

const fromDTO = (dto: TopMenuDTO): TopMenuRecord => {
  if (typeof dto.id !== 'string' || !dto.id.trim()) {
    throw new Error(t('errors.api.topMenuInvalidId'));
  }
  return {
    id: dto.id.trim(),
    tenantId: dto.tenant_id || '',
    code: dto.code || '',
    name: dto.name || '',
    source: dto.source || '',
    path: dto.path || '',
    sort: Number(dto.sort ?? 1),
  };
};

export const getList = async (current: number, size: number, params: TopMenuQuery = {}) => {
  const response = await request<BladeResponse<PageResult<TopMenuDTO>>>({
    url: '/blade-system/topmenu/list',
    method: 'get',
    params: {
      current,
      size,
      name: params.name?.trim() || undefined,
      code: params.code?.trim() || undefined,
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

export const getDetail = async (id: string) => {
  const response = await request<BladeResponse<TopMenuDTO>>({
    url: '/blade-system/topmenu/detail',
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

const submit = (row: Partial<TopMenuRecord>) =>
  request<BladeResponse<{ id: string }>>({
    url: '/blade-system/topmenu/submit',
    method: 'post',
    data: {
      id: row.id || undefined,
      code: row.code?.trim(),
      name: row.name?.trim(),
      source: row.source?.trim(),
      path: row.path?.trim() || '',
      sort: Number(row.sort ?? 1),
    },
  });

export const add = submit;
export const update = submit;

export const remove = (ids: string) =>
  request<BladeResponse<{ affected: number }>>({
    url: '/blade-system/topmenu/remove',
    method: 'post',
    data: {
      ids: ids
        .split(',')
        .map(id => id.trim())
        .filter(Boolean),
    },
  });

export const grantTree = async () => {
  const response = await request<BladeResponse<TopMenuGrantTreeDTO>>({
    url: '/blade-system/menu/grant-top-tree',
    method: 'get',
  });
  const rows = Array.isArray(response.data?.data?.menu) ? response.data.data.menu : [];
  const tree: TreeNode[] = buildMenuGrantTree(rows);
  return {
    ...response,
    data: {
      ...response.data,
      data: { menu: tree },
    },
  };
};

export const getTopTree = async (topMenuIds: string) => {
  const response = await request<BladeResponse<TopMenuGrantKeysDTO>>({
    url: '/blade-system/menu/top-tree-keys',
    method: 'get',
    params: { topMenuIds },
  });
  const raw = response.data?.data?.menu_ids ?? response.data?.data?.menu ?? [];
  const keys = Array.isArray(raw) ? raw.map(k => String(k).trim()).filter(Boolean) : [];
  return {
    ...response,
    data: {
      ...response.data,
      data: { menu: keys },
    },
  };
};

export const getGrantKeys = getTopTree;

export const grant = (
  topMenuIds: TreeKey[],
  menuIds: TreeKey[],
  candidateTree: TreeNode[] = []
) => {
  const normalizedTopIds = [
    ...new Set(topMenuIds.map(id => String(id ?? '').trim()).filter(Boolean)),
  ];
  const expandedMenuIds = candidateTree.length
    ? expandMenuKeysWithAncestors(candidateTree, menuIds)
    : [...new Set(menuIds.map(id => String(id ?? '').trim()).filter(Boolean))];
  return request<BladeResponse<{ success: boolean }>>({
    url: '/blade-system/topmenu/grant',
    method: 'post',
    data: {
      top_menu_ids: normalizedTopIds,
      menu_ids: expandedMenuIds,
    },
  });
};
