<template>
  <div class="row-actions">
    <el-button
      v-for="action in inlineActions"
      :key="action.id"
      :type="action.danger ? 'danger' : 'primary'"
      link
      :icon="showIcon ? action.icon : undefined"
      :loading="action.loading"
      :disabled="disabled || action.disabled"
      @click="action.handler()"
    >
      {{ action.label }}
    </el-button>
    <el-dropdown v-if="overflowActions.length" trigger="click" :disabled="disabled">
      <el-button type="primary" link :disabled="disabled">
        {{ t('common.more') }}<el-icon class="row-actions__more-icon"><ArrowDown /></el-icon>
      </el-button>
      <template #dropdown>
        <el-dropdown-menu>
          <el-dropdown-item
            v-for="(action, index) in overflowActions"
            :key="action.id"
            :divided="
              action.divided ||
              (Boolean(action.danger) && index > 0 && !overflowActions[index - 1]?.danger)
            "
            :icon="action.icon"
            :disabled="disabled || action.disabled"
            @click="action.handler()"
          >
            <span :class="{ 'row-actions__danger': action.danger }">{{ action.label }}</span>
          </el-dropdown-item>
        </el-dropdown-menu>
      </template>
    </el-dropdown>
  </div>
</template>

<script setup lang="ts">
import { computed, type Component } from 'vue';
import { useI18n } from 'vue-i18n';
import { ArrowDown, Delete, Edit, View } from '@element-plus/icons-vue';

interface RowActionItem {
  key: string;
  label: string;
  icon?: Component;
  danger?: boolean;
  divided?: boolean;
  disabled?: boolean;
  loading?: boolean;
}

interface ResolvedAction {
  id: string;
  label: string;
  icon?: Component;
  danger?: boolean;
  divided?: boolean;
  disabled?: boolean;
  loading?: boolean;
  handler: () => void;
}

interface RowActionsProps {
  showView?: boolean;
  showEdit?: boolean;
  showDelete?: boolean;
  actions?: RowActionItem[];
  maxInline?: number;
  showIcon?: boolean;
  disabled?: boolean;
}

const props = withDefaults(defineProps<RowActionsProps>(), {
  showView: false,
  showEdit: false,
  showDelete: false,
  actions: () => [],
  maxInline: 2,
  showIcon: false,
  disabled: false,
});

const emit = defineEmits<{
  view: [];
  edit: [];
  delete: [];
  action: [key: string];
}>();

const { t } = useI18n();

const allActions = computed<ResolvedAction[]>(() => {
  const safeCustom: ResolvedAction[] = [];
  const dangerCustom: ResolvedAction[] = [];

  for (const item of props.actions) {
    const resolved: ResolvedAction = {
      id: `custom:${item.key}`,
      label: item.label,
      icon: item.icon,
      danger: item.danger,
      divided: item.divided,
      disabled: item.disabled,
      loading: item.loading,
      handler: () => emit('action', item.key),
    };
    if (item.danger) dangerCustom.push(resolved);
    else safeCustom.push(resolved);
  }

  const viewAction: ResolvedAction | null = props.showView
    ? { id: 'builtin:view', label: t('common.view'), icon: View, handler: () => emit('view') }
    : null;
  const editAction: ResolvedAction | null = props.showEdit
    ? { id: 'builtin:edit', label: t('common.edit'), icon: Edit, handler: () => emit('edit') }
    : null;
  const deleteAction: ResolvedAction | null = props.showDelete
    ? {
        id: 'builtin:delete',
        label: t('common.delete'),
        icon: Delete,
        danger: true,
        handler: () => emit('delete'),
      }
    : null;

  const list: ResolvedAction[] = [];
  if (safeCustom.length > 0) {
    if (editAction) list.push(editAction);
    list.push(...safeCustom);
    if (viewAction) list.push(viewAction);
  } else {
    if (viewAction) list.push(viewAction);
    if (editAction) list.push(editAction);
  }
  list.push(...dangerCustom);
  if (deleteAction) list.push(deleteAction);

  return list;
});

const inlineCapacity = computed(() => Math.max(props.maxInline, 0));
const inlineActions = computed(() => allActions.value.slice(0, inlineCapacity.value));
const overflowActions = computed(() => allActions.value.slice(inlineCapacity.value));
</script>

<style scoped lang="scss">
.row-actions {
  display: inline-flex;
  max-width: 100%;
  min-height: 32px;
  align-items: center;
  justify-content: center;
  flex-wrap: nowrap;
  white-space: nowrap;
  gap: var(--saber-space-2);

  :deep(.el-button) {
    flex-shrink: 0;
    height: 32px;
    margin-left: 0;
    padding: var(--saber-space-1);
  }
}

.row-actions__more-icon {
  margin-left: var(--saber-space-1);
}

.row-actions__danger {
  color: var(--el-color-danger);
}
</style>
