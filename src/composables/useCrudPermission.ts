import { computed } from 'vue';
import { storeToRefs } from 'pinia';
import { useUserStore } from '@/store/user';
import { hasActionPermission } from '@/utils/permission';

type CrudAction = 'list' | 'add' | 'view' | 'edit' | 'delete';
export type CrudPermissionActions = Partial<Record<CrudAction, string>>;

/** 已迁移页面显式提供后端 action，未迁移页面保留原有下划线码且不自动扩权。 */
export const useCrudPermission = (moduleName: string, actions: CrudPermissionActions = {}) => {
  const { permission, isAdmin } = storeToRefs(useUserStore());
  const hasPermission = (action: CrudAction) =>
    computed(() =>
      hasActionPermission(
        permission.value,
        actions[action] ?? `${moduleName}_${action}`,
        isAdmin.value
      )
    );

  return {
    list: hasPermission('list'),
    add: hasPermission('add'),
    view: hasPermission('view'),
    edit: hasPermission('edit'),
    delete: hasPermission('delete'),
  };
};
