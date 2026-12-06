<template>
  <section class="list-panel" :class="{ 'list-panel--compact': compact }">
    <div v-if="title || $slots.actions || $slots.tools" class="list-panel__header">
      <h2 v-if="title" class="list-panel__title">{{ title }}</h2>
      <div class="list-panel__toolbar">
        <div v-if="$slots.actions" class="list-panel__actions">
          <slot name="actions" />
        </div>
        <div v-if="$slots.tools" class="list-panel__tools">
          <slot name="tools" />
        </div>
      </div>
    </div>
    <div v-if="$slots.selection || selectedCount > 0" class="list-panel__selection">
      <slot name="selection" :count="selectedCount" :clear="handleClearSelection">
        <span class="list-panel__selection-text">
          {{ t('common.listPanel.selectedCount', { count: selectedCount }) }}
        </span>
        <el-button type="primary" link @click="handleClearSelection">
          {{ t('common.listPanel.clearSelection') }}
        </el-button>
      </slot>
    </div>
    <div class="list-panel__content">
      <slot v-if="!failed" />
      <slot v-else name="failed" :retry="handleRetry">
        <el-result
          status="error"
          :title="errorText || t('common.loadFailed')"
          :sub-title="t('common.loadFailedHint')"
        >
          <template #extra>
            <el-button type="primary" :disabled="loading" @click="handleRetry">
              {{ t('common.reload') }}
            </el-button>
          </template>
        </el-result>
      </slot>
    </div>
    <div v-if="$slots.footer" class="list-panel__footer">
      <slot name="footer" />
    </div>
  </section>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';

interface ListPanelProps {
  title?: string;
  compact?: boolean;
  selectedCount?: number;
  failed?: boolean;
  loading?: boolean;
  errorText?: string;
}

const props = withDefaults(defineProps<ListPanelProps>(), {
  title: undefined,
  compact: false,
  selectedCount: 0,
  failed: false,
  loading: false,
  errorText: undefined,
});

const emit = defineEmits<{
  'clear-selection': [];
  retry: [];
}>();

const { t } = useI18n();

const handleClearSelection = () => emit('clear-selection');
const handleRetry = () => {
  if (!props.loading) emit('retry');
};
</script>

<style scoped lang="scss">
.list-panel {
  min-width: 0;
  padding: var(--saber-space-5) var(--saber-space-6);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface, var(--el-border-radius-base));
  background: var(--saber-surface);
}

.list-panel + .list-panel {
  margin-top: var(--saber-space-4);
}

.list-panel--compact {
  --saber-table-cell-padding-y: var(--saber-table-cell-padding-y-compact);
  --saber-table-header-padding-y: var(--saber-space-2);
  --saber-list-table-bg: var(--saber-compact-table-bg, var(--saber-surface));
  padding: var(--saber-space-3) 0;
  border: 0;
  border-radius: 0;
  background: transparent;
}

.list-panel__header {
  display: flex;
  min-width: 0;
  min-height: var(--saber-control-height);
  margin-bottom: var(--saber-space-4);
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-4);
}

.list-panel__title {
  flex: 0 0 auto;
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-lg);
  font-weight: 600;
  line-height: var(--saber-control-height);
  letter-spacing: 0;
}

.list-panel__toolbar,
.list-panel__actions,
.list-panel__tools {
  display: flex;
  min-width: 0;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: var(--saber-space-2);

  :deep(.el-button + .el-button) {
    margin-left: 0;
  }
}

.list-panel__toolbar {
  margin-left: auto;
}

.list-panel__selection {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
  margin-bottom: var(--saber-space-3);
  padding: var(--saber-space-2) var(--saber-space-3);
  border: 1px solid var(--saber-settings-accent-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-accent-soft);
}

.list-panel__selection-text {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-variant-numeric: tabular-nums;
}

.list-panel__content {
  min-width: 0;
  overflow-x: auto;
  overflow-y: hidden;
  overscroll-behavior-inline: contain;
  scrollbar-width: thin;

  :deep(.el-table) {
    min-width: 100%;
    --el-table-bg-color: var(--saber-list-table-bg, var(--saber-surface));
    --el-table-border-color: var(--saber-border);
    --el-table-header-bg-color: var(--saber-surface-muted);
    --el-table-row-hover-bg-color: var(--saber-surface-muted);
    --el-table-tr-bg-color: var(--saber-list-table-bg, var(--saber-surface));
    color: var(--saber-text-secondary);
  }

  :deep(.el-table::before),
  :deep(.el-table__inner-wrapper::before) {
    display: none;
  }

  :deep(.el-table th.el-table__cell) {
    padding: var(--saber-table-header-padding-y) 0;
    color: var(--saber-text-primary);
    font-weight: 600;
  }

  :deep(.el-table td.el-table__cell) {
    padding: var(--saber-table-cell-padding-y, var(--saber-space-2)) 0;
  }

  :deep(td.el-table-fixed-column--left),
  :deep(td.el-table-fixed-column--right) {
    background: var(--saber-list-table-bg, var(--saber-surface));
  }

  :deep(.el-table__body tr.el-table__row:nth-child(even) > td.el-table__cell:not(.el-table__expanded-cell)),
  :deep(.el-table__body tr.el-table__row:nth-child(even) > td.el-table-fixed-column--left),
  :deep(.el-table__body tr.el-table__row:nth-child(even) > td.el-table-fixed-column--right) {
    background: var(--saber-table-stripe-bg);
  }

  :deep(.el-table__body tr:hover > td.el-table__cell:not(.el-table__expanded-cell)),
  :deep(.el-table__body tr.hover-row > td.el-table__cell:not(.el-table__expanded-cell)),
  :deep(.el-table__body tr:hover > td.el-table-fixed-column--left),
  :deep(.el-table__body tr:hover > td.el-table-fixed-column--right),
  :deep(.el-table__body tr.hover-row > td.el-table-fixed-column--left),
  :deep(.el-table__body tr.hover-row > td.el-table-fixed-column--right) {
    background: var(--saber-surface-muted);
  }

  :deep(.el-table__empty-block) {
    min-height: 160px;
  }

  :deep(.el-table th.is-right + th:not(.is-right) .cell),
  :deep(.el-table td.is-right + td:not(.is-right) .cell) {
    padding-left: var(--saber-space-5);
  }

  > :deep(.list-pagination),
  :deep(.el-tab-pane > .list-pagination) {
    margin-top: var(--saber-space-4);
  }
}

.list-panel__footer {
  min-height: var(--saber-control-height);
  margin-top: var(--saber-space-5);
}

@media (max-width: 767px) {
  .list-panel {
    padding: var(--saber-space-4);
  }

  .list-panel--compact {
    padding: var(--saber-space-3) 0;
  }

  .list-panel__header {
    align-items: flex-start;
    flex-direction: column;
    gap: var(--saber-space-3);
  }

  .list-panel__toolbar,
  .list-panel__actions {
    width: 100%;
    justify-content: flex-start;
    gap: var(--saber-space-2);
  }

  .list-panel__footer {
    margin-top: var(--saber-space-4);
  }
}
</style>
