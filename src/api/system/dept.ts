import request from '@/axios';
import { t } from '@/lang';
import type { BladeResponse } from '@/types/option';
import type { TreeNode } from '@/types/tree';
import { createReferenceCache } from '@/utils/referenceCache';

export interface DeptRecord extends TreeNode {
  id: string;
  tenantId?: string;
  parentId: string;
  deptName: string;
  fullName: string;
  sort: number;
  remark?: string;
  title: string;
  label: string;
  value: string;
  children?: DeptRecord[];
}

export interface DeptQuery {
  deptName?: string;
  fullName?: string;
}

interface DeptDTO {
  id: string;
  tenant_id: string;
  parent_id: string;
  dept_name: string;
  full_name: string;
  sort: number;
  remark?: string;
  children?: DeptDTO[];
}

const fromDTO = (dto: DeptDTO): DeptRecord => {
  if (typeof dto.id !== 'string' || !dto.id) {
    throw new Error(t('errors.api.deptInvalidId'));
  }
  const deptName = dto.dept_name ?? '';
  const record: DeptRecord = {
    id: dto.id,
    tenantId: dto.tenant_id,
    parentId: dto.parent_id && dto.parent_id !== '0' ? dto.parent_id : '0',
    deptName,
    fullName: dto.full_name ?? '',
    sort: Number(dto.sort ?? 0),
    remark: dto.remark,
    title: deptName,
    label: deptName,
    value: dto.id,
  };
  if (Array.isArray(dto.children) && dto.children.length > 0) {
    record.children = dto.children.map(fromDTO);
  }
  return record;
};

const filterDeptTree = (
  nodes: DeptRecord[],
  deptNameKeyword: string,
  fullNameKeyword: string
): DeptRecord[] => {
  if (!deptNameKeyword && !fullNameKeyword) return nodes;
  const result: DeptRecord[] = [];
  for (const node of nodes) {
    const filteredChildren = node.children
      ? filterDeptTree(node.children, deptNameKeyword, fullNameKeyword)
      : [];
    const matchDeptName = !deptNameKeyword || node.deptName.toLowerCase().includes(deptNameKeyword);
    const matchFullName = !fullNameKeyword || node.fullName.toLowerCase().includes(fullNameKeyword);
    const selfMatched = matchDeptName && matchFullName;
    if (selfMatched || filteredChildren.length > 0) {
      const cloned: DeptRecord = { ...node };
      if (filteredChildren.length > 0) {
        cloned.children = filteredChildren;
      } else {
        delete cloned.children;
      }
      result.push(cloned);
    }
  }
  return result;
};

interface DeptTreeCachePayload {
  metaResponse: {
    data: Omit<BladeResponse<DeptDTO[]>, 'data'>;
    [key: string]: unknown;
  };
  rawTree: DeptRecord[];
}

const deptTreeCache = createReferenceCache<DeptTreeCachePayload>();

export const invalidateDeptTreeCache = () => {
  deptTreeCache.invalidate();
};

export interface DeptTreeRequestConfig {
  silentError?: boolean;
  force?: boolean;
  signal?: AbortSignal;
}

export function getDeptTree<T extends TreeNode = DeptRecord>(
  params?: DeptQuery | string,
  config?: DeptTreeRequestConfig
): Promise<{ data: BladeResponse<T[]> }>;
export async function getDeptTree(
  params?: DeptQuery | string,
  config?: DeptTreeRequestConfig
) {
  const query: DeptQuery = typeof params === 'object' && params !== null ? params : {};
  const deptNameKeyword = query.deptName?.trim().toLowerCase() ?? '';
  const fullNameKeyword = query.fullName?.trim().toLowerCase() ?? '';

  if (!deptNameKeyword && !fullNameKeyword) {
    const cached = await deptTreeCache.getOrLoad(
      'dept:tree',
      async () => {
        const response = await request<BladeResponse<DeptDTO[]>>({
          url: '/blade-system/dept/tree',
          method: 'get',
          ...(config?.silentError ? { meta: { silentError: true } } : {}),
        });
        const rawTree = Array.isArray(response.data.data) ? response.data.data.map(fromDTO) : [];
        const { data: _rawData, ...restData } = response.data;
        const { data: _respData, ...restResponse } = response;
        return {
          metaResponse: { ...restResponse, data: restData },
          rawTree,
        };
      },
      { force: config?.force, signal: config?.signal }
    );

    const filteredTree = filterDeptTree(cached.rawTree, '', '');
    return {
      ...cached.metaResponse,
      data: {
        ...cached.metaResponse.data,
        data: filteredTree,
      },
    };
  }

  const response = await request<BladeResponse<DeptDTO[]>>({
    url: '/blade-system/dept/tree',
    method: 'get',
    signal: config?.signal,
    params: {
      dept_name: query.deptName?.trim() || undefined,
    },
    ...(config?.silentError ? { meta: { silentError: true } } : {}),
  });

  const rawTree = Array.isArray(response.data.data) ? response.data.data.map(fromDTO) : [];
  const filteredTree = filterDeptTree(rawTree, deptNameKeyword, fullNameKeyword);

  return {
    ...response,
    data: {
      ...response.data,
      data: filteredTree,
    },
  };
}

export const getList = getDeptTree;

const findDeptInTree = (nodes: DeptRecord[], id: string): DeptRecord | null => {
  for (const node of nodes) {
    if (node.id === id) {
      const cloned: DeptRecord = { ...node };
      delete cloned.children;
      return cloned;
    }
    if (node.children?.length) {
      const found = findDeptInTree(node.children, id);
      if (found) return found;
    }
  }
  return null;
};

/** 后端无独立部门详情接口，拉取完整最新部门树并按字符串 ID 精确定位。 */
export const getFreshDept = async (id: string): Promise<DeptRecord | null> => {
  const response = await getDeptTree(undefined, { force: true });
  return findDeptInTree(response.data.data, id);
};

export function getDept<T = DeptRecord>(id: string): Promise<{ data: BladeResponse<T> }>;
export async function getDept(id: string) {
  const record = await getFreshDept(id);
  if (!record) {
    throw new Error(t('errors.api.deptNotFound'));
  }
  return {
    data: {
      code: 200,
      data: record,
      msg: '',
    },
  };
}

const submit = async (row: Partial<DeptRecord>) => {
  const response = await request<BladeResponse<{ id: string }>>({
    url: '/blade-system/dept/submit',
    method: 'post',
    data: {
      id: row.id,
      parent_id: row.parentId && row.parentId !== '0' ? String(row.parentId) : '0',
      dept_name: row.deptName?.trim(),
      full_name: row.fullName?.trim(),
      sort: Number(row.sort ?? 0),
      remark: row.remark?.trim(),
    },
  });
  deptTreeCache.invalidate();
  return response;
};

export const add = submit;
export const update = submit;

export const remove = async (ids: string) => {
  const response = await request<BladeResponse<{ affected: number }>>({
    url: '/blade-system/dept/remove',
    method: 'post',
    params: { ids },
  });
  deptTreeCache.invalidate();
  return response;
};
