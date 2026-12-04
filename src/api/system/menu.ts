import request from '@/axios';
import type { BladeResponse } from '@/types/option';
import type { TreeKey, TreeNode } from '@/types/tree';
import type { BackendMenuRoutes } from '@/types/menu';

export const getList = <T extends TreeNode>(params: object) =>
  request<BladeResponse<T[]>>({
    url: '/blade-system/menu/list',
    method: 'get',
    params,
  });

export const remove = (ids: string) =>
  request({
    url: '/blade-system/menu/remove',
    method: 'post',
    params: { ids },
  });

export const add = (row: object) =>
  request({
    url: '/blade-system/menu/submit',
    method: 'post',
    data: row,
  });

export const update = (row: object) =>
  request({
    url: '/blade-system/menu/submit',
    method: 'post',
    data: row,
  });

export const getMenu = (id: string) =>
  request({
    url: '/blade-system/menu/detail',
    method: 'get',
    params: { id },
  });

export const getMenuTree = <T extends TreeNode = TreeNode>() =>
  request<BladeResponse<T[]>>({
    url: '/blade-system/menu/tree',
    method: 'get',
  });

export const getLazyMenuList = <T extends TreeNode = TreeNode>(
  parentId: TreeKey,
  params?: object
) =>
  request<BladeResponse<T[]>>({
    url: '/blade-system/menu/lazy-menu-list',
    method: 'get',
    params: {
      ...params,
      parentId,
    },
  });

export interface TopMenuGroupItem {
  id: string;
  tenant_id?: string;
  code: string;
  name: string;
  source: string;
  path: string;
  sort: number;
}

export const getRoutes = (topMenuId?: string | number) =>
  request<BladeResponse<BackendMenuRoutes>>({
    url: '/blade-system/menu/routes',
    method: 'get',
    params:
      topMenuId != null && String(topMenuId).trim() && String(topMenuId).trim() !== '0'
        ? { topMenuId: String(topMenuId).trim() }
        : undefined,
  });

export const getTopMenu = () =>
  request<BladeResponse<TopMenuGroupItem[]>>({
    url: '/blade-system/menu/top-menu',
    method: 'get',
  });
