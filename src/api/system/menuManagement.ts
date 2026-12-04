import request from '@/axios';
import { getMenuTree } from '@/api/system/menu';
import { t } from '@/lang';
import type { BackendMenuNode } from '@/types/menu';
import type { TreeNode } from '@/types/tree';
import { resolveMenuComponent } from '@/router/viewRegistry';

export interface MenuRecord extends TreeNode {
  id: string;
  parentId: string;
  name: string;
  title: string;
  code: string;
  path: string;
  component: string;
  icon: string;
  category: number;
  action: string;
  sort: number;
  children?: MenuRecord[];
}
export interface MenuQuery {
  name?: string;
  code?: string;
}
export const MENU_ACTIONS = [
  'user:list',
  'user:add',
  'user:edit',
  'user:delete',
  'user:reset',
  'user:export',
  'role:list',
  'role:add',
  'role:delete',
  'role:grant',
  'menu:list',
  'menu:add',
  'menu:delete',
  'dept:add',
  'dept:delete',
  'dict:add',
  'dict:delete',
  'post:add',
  'post:delete',
  'param:list',
  'param:add',
  'param:delete',
  'tenant:list',
  'tenant:add',
  'tenant:delete',
  'region:add',
  'region:delete',
  'notice:add',
  'notice:delete',
  'desk:notice:view',
  'log:api:list',
  'log:error:list',
  'log:usual:list',
  'topmenu:list',
  'topmenu:add',
  'topmenu:edit',
  'topmenu:delete',
  'topmenu:setting',
  'attach:delete',
  'oss:list',
  'oss:add',
  'oss:delete',
] as const;
const toRecord = (dto: BackendMenuNode): MenuRecord => {
  if (typeof dto.id !== 'string' || typeof dto.parent_id !== 'string')
    throw new Error(t('errors.menu.invalidId'));
  return {
    id: dto.id,
    parentId: dto.parent_id,
    name: dto.name,
    title: dto.name,
    code: dto.code,
    path: dto.path,
    component: dto.component,
    icon: dto.icon,
    category: dto.category,
    action: dto.action || '',
    sort: dto.sort || 0,
  };
};
export const buildMenuTree = (records: MenuRecord[]) => {
  const nodes = new Map(records.map(row => [row.id, { ...row, children: [] as MenuRecord[] }]));
  const roots: MenuRecord[] = [];
  for (const node of nodes.values()) {
    const seen = new Set([node.id]);
    let parent = nodes.get(node.parentId);
    while (parent) {
      if (seen.has(parent.id)) throw new Error(t('errors.menu.cycleDetected'));
      seen.add(parent.id);
      parent = nodes.get(parent.parentId);
    }
    const owner = nodes.get(node.parentId);
    if (owner) owner.children.push(node);
    else roots.push(node);
  }
  return roots;
};
export const getList = async (query: MenuQuery = {}) => {
  const response = await getMenuTree<BackendMenuNode>();
  const filter = (rows: MenuRecord[]): MenuRecord[] =>
    rows.flatMap(row => {
      const children = filter(row.children || []);
      return (row.name.includes(query.name || '') && row.code.includes(query.code || '')) ||
        children.length
        ? [{ ...row, children }]
        : [];
    });
  return {
    ...response,
    data: { ...response.data, data: filter(buildMenuTree(response.data.data.map(toRecord))) },
  };
};
export const getMenu = async (id: string) => {
  const response = await getMenuTree<BackendMenuNode>();
  const dto = response.data.data.find(row => row.id === id);
  if (!dto) throw new Error(t('errors.menu.notFound'));
  return { ...response, data: { ...response.data, data: toRecord(dto) } };
};
export const getParentOptions = () => getList();
export const saveMenu = (row: Partial<MenuRecord>) => {
  if (row.category === 1) {
    if (!row.path?.trim() || !resolveMenuComponent(row.component || ''))
      throw new Error(t('errors.menu.invalidComponentOrPath'));
  } else if (row.category === 2) {
    if (!MENU_ACTIONS.some(action => action === row.action))
      throw new Error(t('errors.menu.invalidAction'));
  } else throw new Error(t('errors.menu.invalidCategory'));
  return request({
    url: '/blade-system/menu/submit',
    method: 'post',
    data: {
      id: row.id,
      parent_id: row.parentId || '0',
      name: row.name,
      code: row.code,
      category: row.category,
      action: row.category === 2 ? row.action : '',
      path: row.category === 1 ? row.path : '',
      component: row.category === 1 ? row.component : '',
      icon: row.icon || '',
      sort: row.sort || 0,
    },
  });
};
export const remove = (ids: string) =>
  request({
    url: '/blade-system/menu/remove',
    method: 'post',
    data: { ids: ids.split(',').filter(Boolean) },
  });
