import type { PermissionMap } from '@/store/user';

/** 权限使用完整后端 action，不把冒号与下划线、不同前缀自动视为等价。 */
export const hasActionPermission = (permissions: PermissionMap, action: string, isAdmin = false) =>
  isAdmin ||
  permissions[action] === true ||
  permissions['*'] === true ||
  permissions['*:*:*'] === true;
