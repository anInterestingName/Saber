import request from '@/axios';
import { t } from '@/lang';
import type { PageResult } from '@/types/list';
import type { BackendMenuNode } from '@/types/menu';
import type { BladeResponse } from '@/types/option';
import type { TreeKey, TreeNode } from '@/types/tree';
import { createReferenceCache, type ReferenceCacheLoadOptions } from '@/utils/referenceCache';

export type DataScopeType = 1 | 2 | 3 | 4 | 5;

export interface DataScopeTypeOption {
  value: DataScopeType;
  label: string;
  description: string;
  tagType: 'primary' | 'success' | 'warning' | 'info' | 'danger';
}

export const DATA_SCOPE_TYPES: readonly DataScopeTypeOption[] = [
  {
    value: 1,
    get label() {
      return t('authority.dataScope.allLabel');
    },
    get description() {
      return t('authority.dataScope.allDesc');
    },
    tagType: 'danger',
  },
  {
    value: 2,
    get label() {
      return t('authority.dataScope.customLabel');
    },
    get description() {
      return t('authority.dataScope.customDesc');
    },
    tagType: 'warning',
  },
  {
    value: 3,
    get label() {
      return t('authority.dataScope.ownDeptLabel');
    },
    get description() {
      return t('authority.dataScope.ownDeptDesc');
    },
    tagType: 'primary',
  },
  {
    value: 4,
    get label() {
      return t('authority.dataScope.ownAndSubLabel');
    },
    get description() {
      return t('authority.dataScope.ownAndSubDesc');
    },
    tagType: 'success',
  },
  {
    value: 5,
    get label() {
      return t('authority.dataScope.selfLabel');
    },
    get description() {
      return t('authority.dataScope.selfDesc');
    },
    tagType: 'info',
  },
] as const;

export const getDataScopeTypeOption = (type?: number): DataScopeTypeOption =>
  DATA_SCOPE_TYPES.find(item => item.value === Number(type)) ?? DATA_SCOPE_TYPES[0];

export const splitDeptIds = (raw?: string | TreeKey[] | null): string[] => {
  if (!raw) return [];
  const list = Array.isArray(raw) ? raw.map(item => String(item)) : String(raw).split(',');
  const seen = new Set<string>();
  const result: string[] = [];
  list.forEach(item => {
    const trimmed = item.trim();
    if (!trimmed || trimmed === '0' || !/^\d+$/.test(trimmed) || seen.has(trimmed)) return;
    seen.add(trimmed);
    result.push(trimmed);
  });
  return result;
};

export interface RoleRecord extends TreeNode {
  id: string;
  tenantId: string;
  parentId: string;
  roleName: string;
  roleAlias: string;
  sort: number;
  dataScopeType: number;
  dataScopeDeptIds: string;
  title: string;
  label: string;
  value: string;
  children?: RoleRecord[];
}

export interface RoleQuery {
  roleName?: string;
  roleAlias?: string;
}

export interface MenuGrantTreeNode extends TreeNode {
  id: string;
  parentId: string;
  title: string;
  code?: string;
  category?: number;
  action?: string;
  sort?: number;
  children?: MenuGrantTreeNode[];
}

interface RoleDTO {
  id: string;
  tenant_id?: string;
  parent_id?: string;
  role_name: string;
  role_alias: string;
  sort?: number;
  data_scope_type?: number;
  data_scope_dept_ids?: string;
}

interface RoleMenuKeysDTO {
  menu_ids?: string[];
}

const isValidDataScopeType = (value: number): value is DataScopeType =>
  Number.isInteger(value) && value >= 1 && value <= 5;

const fromDTO = (dto: RoleDTO): RoleRecord => {
  if (typeof dto.id !== 'string' || !dto.id.trim()) {
    throw new Error(t('errors.api.roleInvalidId'));
  }
  const id = dto.id.trim();
  const parentId =
    typeof dto.parent_id === 'string' && dto.parent_id.trim() ? dto.parent_id.trim() : '0';
  const roleName = dto.role_name ?? '';
  const rawScopeType = Number(dto.data_scope_type ?? 1);
  const dataScopeType = isValidDataScopeType(rawScopeType) ? rawScopeType : 1;
  return {
    id,
    tenantId: dto.tenant_id ?? '',
    parentId,
    roleName,
    roleAlias: dto.role_alias ?? '',
    sort: Number(dto.sort ?? 0),
    dataScopeType,
    dataScopeDeptIds: dto.data_scope_dept_ids ?? '',
    title: roleName,
    label: roleName,
    value: id,
  };
};

export const getList = async (current: number, size: number, params: RoleQuery = {}) => {
  const response = await request<BladeResponse<PageResult<RoleDTO>>>({
    url: '/blade-system/role/list',
    method: 'get',
    params: {
      current,
      size,
      role_name: params.roleName?.trim() || undefined,
      role_alias: params.roleAlias?.trim() || undefined,
    },
  });
  const pageData = response.data?.data;
  const records = Array.isArray(pageData?.records) ? pageData.records.map(fromDTO) : [];
  const total = Number(pageData?.total ?? records.length);
  const effectiveSize = Number(pageData?.size) > 0 ? Number(pageData?.size) : size;
  return {
    ...response,
    data: {
      ...response.data,
      data: {
        records,
        total,
        size: effectiveSize,
      },
    },
  };
};

export const fetchAllRoles = async (params: RoleQuery = {}): Promise<RoleRecord[]> => {
  const size = 200;
  let current = 1;
  let scanned = 0;
  const all: RoleRecord[] = [];
  const seen = new Set<string>();

  while (true) {
    const response = await getList(current, size, params);
    const page = response.data.data;
    scanned += page.records.length;
    page.records.forEach(record => {
      if (!seen.has(record.id)) {
        seen.add(record.id);
        all.push(record);
      }
    });
    const effectiveSize = Number(page.size) > 0 ? Number(page.size) : size;
    if (!page.records.length || scanned >= page.total || page.records.length < effectiveSize) {
      break;
    }
    current += 1;
  }

  return all;
};

const compareBySortAndId = (
  a: { sort?: number; id: string },
  b: { sort?: number; id: string }
): number => {
  const sortDiff = Number(a.sort ?? 0) - Number(b.sort ?? 0);
  if (sortDiff !== 0) return sortDiff;
  if (/^\d+$/.test(a.id) && /^\d+$/.test(b.id) && a.id.length !== b.id.length) {
    return a.id.length - b.id.length;
  }
  return a.id.localeCompare(b.id);
};

export const buildRoleTree = (records: RoleRecord[]): RoleRecord[] => {
  const nodeMap = new Map<string, RoleRecord>();
  const sorted = [...records].sort(compareBySortAndId);

  sorted.forEach(record => {
    nodeMap.set(record.id, {
      ...record,
      title: record.roleName,
      label: record.roleName,
      value: record.id,
      children: undefined,
    });
  });

  const roots: RoleRecord[] = [];

  const createsCycle = (nodeId: string, parentId: string): boolean => {
    const visited = new Set<string>([nodeId]);
    let currentId: string | undefined = parentId;
    while (currentId && currentId !== '0') {
      if (visited.has(currentId)) return true;
      visited.add(currentId);
      currentId = nodeMap.get(currentId)?.parentId;
    }
    return false;
  };

  sorted.forEach(record => {
    const node = nodeMap.get(record.id);
    if (!node) return;
    const parentId = record.parentId && record.parentId !== '0' ? record.parentId : '0';
    const parent = parentId !== '0' ? nodeMap.get(parentId) : undefined;
    if (parent && !createsCycle(node.id, parent.id)) {
      if (!parent.children) parent.children = [];
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  });

  return roots;
};

const roleTreeCache = createReferenceCache<RoleRecord[]>();

export const getRoleTree = async <T extends TreeNode = RoleRecord>(
  _tenantId?: string,
  config?: ReferenceCacheLoadOptions
) => {
  const tree = await roleTreeCache.getOrLoad(
    _tenantId?.trim() || 'role:tree',
    async () => {
      const records = await fetchAllRoles();
      return buildRoleTree(records);
    },
    config
  );
  return {
    data: {
      code: 200,
      success: true,
      msg: '',
      data: tree as (RoleRecord & T)[],
    },
  };
};

export const getFreshRole = async (id: string): Promise<RoleRecord | null> => {
  if (!id) return null;
  const records = await fetchAllRoles();
  return records.find(row => row.id === id) ?? null;
};

export const getDetail = async (id: string) => {
  const role = await getFreshRole(id);
  if (!role) {
    throw new Error(t('errors.api.roleNotFound'));
  }
  return {
    data: {
      code: 200,
      success: true,
      msg: '',
      data: role,
    },
  };
};

const submit = async (row: Partial<RoleRecord>) => {
  const response = await request<BladeResponse<{ id: string }>>({
    url: '/blade-system/role/submit',
    method: 'post',
    data: {
      id: row.id || undefined,
      parent_id: row.parentId && row.parentId !== '0' ? String(row.parentId) : '0',
      role_name: row.roleName?.trim(),
      role_alias: row.roleAlias?.trim(),
      sort: Number(row.sort ?? 0),
    },
  });
  roleTreeCache.invalidate();
  return response;
};

export const add = submit;
export const update = submit;

export const remove = async (ids: string) => {
  const response = await request<BladeResponse<{ affected: number }>>({
    url: '/blade-system/role/remove',
    method: 'post',
    params: { ids },
  });
  roleTreeCache.invalidate();
  return response;
};

export const buildMenuGrantTree = (rows: BackendMenuNode[] = []): MenuGrantTreeNode[] => {
  const nodeMap = new Map<string, MenuGrantTreeNode>();
  const validRows = rows.filter(row => {
    if (!row || typeof row.id !== 'string' || !row.id.trim() || row.id === '0') {
      throw new Error(t('errors.api.menuNodeInvalidId'));
    }
    return true;
  });

  const sorted = [...validRows].sort(compareBySortAndId);
  sorted.forEach(row => {
    const id = row.id.trim();
    const parentId =
      typeof row.parent_id === 'string' && row.parent_id.trim() ? row.parent_id.trim() : '0';
    const title =
      row.category === 2 && row.action ? `${row.name} (${row.action})` : row.name || row.code || id;
    nodeMap.set(id, {
      id,
      parentId,
      title,
      code: row.code,
      category: row.category,
      action: row.action,
      sort: Number(row.sort ?? 0),
      children: undefined,
    });
  });

  const roots: MenuGrantTreeNode[] = [];
  sorted.forEach(row => {
    const id = row.id.trim();
    const node = nodeMap.get(id);
    if (!node) return;
    const parent = node.parentId !== '0' ? nodeMap.get(node.parentId) : undefined;
    if (parent && parent.id !== node.id) {
      if (!parent.children) parent.children = [];
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  });

  return roots;
};

export const getMenuGrantTree = async (): Promise<MenuGrantTreeNode[]> => {
  const response = await request<BladeResponse<BackendMenuNode[]>>({
    url: '/blade-system/menu/tree',
    method: 'get',
  });
  const rows = response.data?.data;
  if (!Array.isArray(rows)) {
    throw new Error(t('errors.api.menuTreeInvalidFormat'));
  }
  return buildMenuGrantTree(rows);
};

export const getRoleMenuKeys = async (roleId: string): Promise<string[]> => {
  const normalizedRoleId = String(roleId ?? '').trim();
  if (!normalizedRoleId) {
    throw new Error(t('errors.api.roleIdRequired'));
  }
  const response = await request<BladeResponse<RoleMenuKeysDTO>>({
    url: '/blade-system/role/menu-keys',
    method: 'get',
    params: { role_id: normalizedRoleId },
  });
  const rawIds = response.data?.data?.menu_ids;
  if (!Array.isArray(rawIds)) {
    throw new Error(t('errors.api.roleMenuKeysInvalidFormat'));
  }
  const seen = new Set<string>();
  const result: string[] = [];
  rawIds.forEach(item => {
    if (typeof item !== 'string' || !item.trim()) {
      throw new Error(t('errors.api.roleMenuKeysInvalidId'));
    }
    const id = item.trim();
    if (!seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  });
  return result;
};

/**
 * 收集所选菜单/按钮节点及其在候选树中的全部祖先菜单 ID，
 * 确保勾选二级菜单或按钮时父级 Layout 菜单一并持久化到 blade_role_menu。
 */
export const expandMenuKeysWithAncestors = (
  tree: TreeNode[],
  selectedKeys: TreeKey[]
): string[] => {
  const parentMap = new Map<string, string>();
  const walk = (nodes: TreeNode[], parentId?: string) => {
    nodes.forEach(node => {
      const id = String(node.id);
      if (parentId) parentMap.set(id, parentId);
      if (node.children?.length) walk(node.children, id);
    });
  };
  walk(tree);

  const result = new Set<string>();
  selectedKeys.forEach(rawKey => {
    let current: string | undefined = String(rawKey ?? '').trim();
    while (current && current !== '0' && !result.has(current)) {
      result.add(current);
      current = parentMap.get(current);
    }
  });
  return [...result];
};

export const grantRoleMenus = (roleIds: TreeKey[], menuIds: TreeKey[]) => {
  const uniqueRoleIds = [
    ...new Set(roleIds.map(id => String(id ?? '').trim()).filter(Boolean)),
  ];
  if (uniqueRoleIds.length === 0) {
    throw new Error(t('errors.api.selectRoleToGrant'));
  }
  const uniqueMenuIds = [
    ...new Set(menuIds.map(id => String(id ?? '').trim()).filter(Boolean)),
  ];
  return request<BladeResponse<null>>({
    url: '/blade-system/role/grant',
    method: 'post',
    data: {
      role_id: uniqueRoleIds[0],
      role_ids: uniqueRoleIds,
      menu_ids: uniqueMenuIds,
    },
  });
};

export const grantRoleDataScope = async (
  roleId: string,
  dataScopeType: number,
  deptIds: TreeKey[] = []
) => {
  const normalizedRoleId = String(roleId ?? '').trim();
  if (!normalizedRoleId) {
    throw new Error(t('errors.api.roleIdRequired'));
  }
  const normalizedType = Number(dataScopeType);
  if (!isValidDataScopeType(normalizedType)) {
    throw new Error(t('errors.api.dataScopeTypeInvalid'));
  }
  const normalizedDeptIds = normalizedType === 2 ? splitDeptIds(deptIds) : [];
  if (normalizedType === 2 && normalizedDeptIds.length === 0) {
    throw new Error(t('errors.api.dataScopeCustomDeptRequired'));
  }
  const response = await request<BladeResponse<null>>({
    url: '/blade-system/role/grant-datascope',
    method: 'post',
    data: {
      role_id: normalizedRoleId,
      data_scope_type: normalizedType,
      dept_ids: normalizedDeptIds,
    },
  });
  roleTreeCache.invalidate();
  return response;
};
