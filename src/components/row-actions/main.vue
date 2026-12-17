<template>
  <div class="row-actions">
    <template v-for="action in inlineActions" :key="action.id">
      <el-tooltip
        v-if="isActionDisabled(action) && action.disabledReason"
        :content="action.disabledReason"
        placement="top"
      >
        <span class="row-actions__tooltip-wrap">
          <el-button
            :type="action.danger ? 'danger' : 'primary'"
            link
            :icon="showIcon ? action.icon : undefined"
            :loading="action.loading"
            disabled
          >
            {{ action.label }}
          </el-button>
        </span>
      </el-tooltip>
      <el-button
        v-else
        :type="action.danger ? 'danger' : 'primary'"
        link
        :icon="showIcon ? action.icon : undefined"
        :loading="action.loading"
        :disabled="isActionDisabled(action)"
        @click="action.handler()"
      >
        {{ action.label }}
      </el-button>
    </template>
    <el-dropdown
      v-if="overflowActions.length"
      trigger="click"
      placement="bottom-end"
      :disabled="disabled"
    >
      <el-button
        class="row-actions__more-trigger"
        text
        :loading="hasOverflowLoading"
        :disabled="disabled"
        :aria-label="t('common.more')"
        :title="t('common.more')"
      >
        <el-icon v-if="!hasOverflowLoading" :size="16"><MoreFilled /></el-icon>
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
            :icon="action.loading ? Loading : action.icon"
            :disabled="isActionDisabled(action) || Boolean(action.loading)"
            @click="action.handler()"
          >
            <el-tooltip
              v-if="isActionDisabled(action) && action.disabledReason"
              :content="action.disabledReason"
              placement="left"
            >
              <span
                class="row-actions__dropdown-label"
                :class="{ 'row-actions__danger': action.danger }"
              >
                {{ action.label }}
              </span>
            </el-tooltip>
            <span
              v-else
              class="row-actions__dropdown-label"
              :class="{ 'row-actions__danger': action.danger }"
            >
              {{ action.label }}
            </span>
          </el-dropdown-item>
        </el-dropdown-menu>
      </template>
    </el-dropdown>
  </div>
</template>

<script setup lang="ts">
import { computed, type Component } from 'vue';
import { useI18n } from 'vue-i18n';
import { Delete, Edit, Loading, MoreFilled, View } from '@element-plus/icons-vue';

export interface RowActionItem {
  key: string;
  label: string;
  icon?: Component;
  danger?: boolean;
  divided?: boolean;
  disabled?: boolean;
  disabledReason?: string;
  loading?: boolean;
  overflow?: boolean;
}

interface ResolvedAction {
  id: string;
  label: string;
  icon?: Component;
  danger?: boolean;
  divided?: boolean;
  disabled?: boolean;
  disabledReason?: string;
  loading?: boolean;
  overflow?: boolean;
  handler: () => void;
}

interface RowActionsProps {
  showView?: boolean;
  showEdit?: boolean;
  showDelete?: boolean;
  viewDisabled?: boolean;
  viewDisabledReason?: string;
  viewLoading?: boolean;
  editDisabled?: boolean;
  editDisabledReason?: string;
  editLoading?: boolean;
  deleteDisabled?: boolean;
  deleteDisabledReason?: string;
  deleteLoading?: boolean;
  actions?: RowActionItem[];
  maxInline?: number;
  strictMaxInline?: boolean;
  showIcon?: boolean;
  disabled?: boolean;
}

const props = withDefaults(defineProps<RowActionsProps>(), {
  showView: false,
  showEdit: false,
  showDelete: false,
  viewDisabled: false,
  viewDisabledReason: undefined,
  viewLoading: false,
  editDisabled: false,
  editDisabledReason: undefined,
  editLoading: false,
  deleteDisabled: false,
  deleteDisabledReason: undefined,
  deleteLoading: false,
  actions: () => [],
  maxInline: 1,
  strictMaxInline: false,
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

const isActionDisabled = (action: ResolvedAction) => Boolean(props.disabled || action.disabled);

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
      disabledReason: item.disabledReason,
      loading: item.loading,
      overflow: item.overflow,
      handler: () => emit('action', item.key),
    };
    if (item.danger) dangerCustom.push(resolved);
    else safeCustom.push(resolved);
  }

  const viewAction: ResolvedAction | null = props.showView
    ? {
        id: 'builtin:view',
        label: t('common.view'),
        icon: View,
        disabled: props.viewDisabled,
        disabledReason: props.viewDisabledReason,
        loading: props.viewLoading,
        handler: () => emit('view'),
      }
    : null;
  const editAction: ResolvedAction | null = props.showEdit
    ? {
        id: 'builtin:edit',
        label: t('common.edit'),
        icon: Edit,
        disabled: props.editDisabled,
        disabledReason: props.editDisabledReason,
        loading: props.editLoading,
        handler: () => emit('edit'),
      }
    : null;
  const deleteAction: ResolvedAction | null = props.showDelete
    ? {
        id: 'builtin:delete',
        label: t('common.delete'),
        icon: Delete,
        danger: true,
        disabled: props.deleteDisabled,
        disabledReason: props.deleteDisabledReason,
        loading: props.deleteLoading,
        handler: () => emit('delete'),
      }
    : null;

  const list: ResolvedAction[] = [];
  if (viewAction) list.push(viewAction);
  if (editAction) list.push(editAction);
  list.push(...safeCustom, ...dangerCustom);
  if (deleteAction) list.push(deleteAction);

  return list;
});

const inlineCapacity = computed(() => Math.max(props.maxInline, 0));
const splitActions = computed(() => {
  const forcedOverflow = allActions.value.filter(action => action.overflow);
  const candidates = allActions.value.filter(action => !action.overflow);
  if (inlineCapacity.value === 0) {
    return {
      inline: [] as ResolvedAction[],
      overflow: allActions.value,
    };
  }
  if (inlineCapacity.value === 1) {
    if (allActions.value.length === 1 && forcedOverflow.length === 0) {
      return {
        inline: allActions.value,
        overflow: [] as ResolvedAction[],
      };
    }
    return {
      inline: [] as ResolvedAction[],
      overflow: allActions.value,
    };
  }
  const effectiveInlineCount =
    !props.strictMaxInline &&
    forcedOverflow.length === 0 &&
    candidates.length === inlineCapacity.value + 1
      ? inlineCapacity.value + 1
      : inlineCapacity.value;

  return {
    inline: candidates.slice(0, effectiveInlineCount),
    overflow: [...candidates.slice(effectiveInlineCount), ...forcedOverflow],
  };
});

const inlineActions = computed(() => splitActions.value.inline);
const overflowActions = computed(() => splitActions.value.overflow);
const hasOverflowLoading = computed(() =>
  overflowActions.value.some(action => Boolean(action.loading))
);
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

  :deep(.el-button:not(.row-actions__more-trigger)) {
    flex-shrink: 0;
    height: 32px;
    margin-left: 0;
    padding: var(--saber-space-1);
  }
}

.row-actions__tooltip-wrap,
.row-actions__dropdown-label {
  display: inline-flex;
  align-items: center;
}

.row-actions__more-trigger {
  flex-shrink: 0;
  width: 32px;
  height: 32px;
  margin-left: 0;
  padding: 0;
  border-radius: var(--saber-radius-control);
  color: var(--saber-text-secondary);
  --el-button-text-color: var(--saber-text-secondary);
  --el-button-hover-text-color: var(--saber-text-primary);
  --el-button-active-text-color: var(--saber-text-primary);
}

.row-actions__danger {
  color: var(--saber-status-danger-text);
}
</style>
