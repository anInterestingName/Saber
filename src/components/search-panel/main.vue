<template>
  <section class="search-panel">
    <el-form
      ref="formRef"
      class="search-panel__form"
      :model="model"
      :label-width="labelWidth"
      :disabled="disabled"
      @submit.prevent="emit('search')"
    >
      <div ref="contentRef" class="search-panel__content">
        <el-row :gutter="gutter" class="search-panel__row">
          <slot :expanded="expanded" />
          <el-col
            v-bind="actionCol"
            class="search-panel__actions"
            :class="{ 'search-panel__actions--inline': followFields }"
            data-search-panel-actions
          >
            <slot name="extra-actions" :expanded="expanded" />
            <el-button type="primary" :icon="Search" :loading="loading" native-type="submit">
              {{ submitText || t('common.query') }}
            </el-button>
            <el-button :icon="RefreshLeft" :disabled="loading || disabled" @click="emit('reset')">
              {{ t('common.reset') }}
            </el-button>
            <el-button
              v-if="canExpand"
              class="search-panel__toggle"
              type="primary"
              text
              :aria-expanded="expanded"
              @click="toggleExpanded"
            >
              <span>{{ expanded ? t('common.collapse') : t('common.expand') }}</span>
              <span
                v-if="!expanded && resolvedHiddenActiveCount > 0"
                class="search-panel__toggle-badge saber-mono"
                :title="t('common.searchPanel.hiddenActiveBadge', { count: resolvedHiddenActiveCount })"
                :aria-label="
                  t('common.searchPanel.hiddenActiveBadge', { count: resolvedHiddenActiveCount })
                "
              >
                {{ resolvedHiddenActiveCount }}
              </span>
              <el-icon>
                <ArrowUp v-if="expanded" />
                <ArrowDown v-else />
              </el-icon>
            </el-button>
          </el-col>
        </el-row>
      </div>
    </el-form>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import type { FormInstance } from 'element-plus';
import { ArrowDown, ArrowUp, RefreshLeft, Search } from '@element-plus/icons-vue';

interface SearchPanelProps {
  model: object;
  labelWidth?: string | number;
  gutter?: number;
  defaultExpanded?: boolean;
  loading?: boolean;
  disabled?: boolean;
  submitText?: string;
  actionCol?: ResponsiveCol;
  hiddenActiveCount?: number;
}

interface ResponsiveCol {
  xs?: number;
  sm?: number;
  md?: number;
  lg?: number;
  xl?: number;
}

const props = withDefaults(defineProps<SearchPanelProps>(), {
  labelWidth: 'auto',
  gutter: 24,
  defaultExpanded: false,
  loading: false,
  disabled: false,
  submitText: undefined,
  actionCol: () => ({ xs: 24, sm: 12, md: 6 }),
  hiddenActiveCount: undefined,
});

const { t } = useI18n();

const emit = defineEmits<{
  search: [];
  reset: [];
  expandChange: [expanded: boolean];
}>();

const TOGGLE_BUTTON_ESTIMATE = 76;

const formRef = ref<FormInstance>();
const contentRef = ref<HTMLElement>();
const expanded = ref(props.defaultExpanded);
const canExpand = ref(false);
const followFields = ref(false);
const collapsedFieldCount = ref(0);
const measuredHiddenActiveCount = ref(0);
const resolvedHiddenActiveCount = computed(
  () => props.hiddenActiveCount ?? measuredHiddenActiveCount.value
);
let resizeObserver: ResizeObserver | undefined;
let mutationObserver: MutationObserver | undefined;
let animationFrameId: number | undefined;
let unmounted = false;

const parsePx = (value: string) => {
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const isFieldVisible = (field: HTMLElement) => {
  const style = window.getComputedStyle(field);
  return style.display !== 'none' && style.visibility !== 'hidden';
};

const measureActionsWidths = (actions: HTMLElement) => {
  const style = window.getComputedStyle(actions);
  const horizontalPadding = parsePx(style.paddingLeft) + parsePx(style.paddingRight);
  const gapValue = style.columnGap && style.columnGap !== 'normal' ? style.columnGap : style.gap;
  const gap = parsePx(gapValue);
  const children = Array.from(actions.children).filter(
    (element): element is HTMLElement => element instanceof HTMLElement && isFieldVisible(element)
  );
  const toggleEl = children.find(child => child.classList.contains('search-panel__toggle'));
  const baseChildren = children.filter(child => child !== toggleEl);
  const baseContentWidth = baseChildren.reduce(
    (sum, child) => sum + child.getBoundingClientRect().width,
    0
  );
  const baseGaps = baseChildren.length > 1 ? gap * (baseChildren.length - 1) : 0;
  const baseWidth = horizontalPadding + baseContentWidth + baseGaps;
  const toggleWidth = toggleEl ? toggleEl.getBoundingClientRect().width : TOGGLE_BUTTON_ESTIMATE;
  const expandableWidth = baseWidth + (baseChildren.length > 0 ? gap : 0) + toggleWidth;

  return { baseWidth, expandableWidth };
};

const getLayoutElements = () => {
  const row = contentRef.value?.querySelector<HTMLElement>(':scope > .search-panel__row');
  const actions = row?.querySelector<HTMLElement>(':scope > [data-search-panel-actions]');
  const fields = row
    ? Array.from(row.children).filter(
        (element): element is HTMLElement =>
          element instanceof HTMLElement && !element.hasAttribute('data-search-panel-actions')
      )
    : [];

  return { row, actions, fields };
};

const isCollapsedFieldActive = (field: HTMLElement) => {
  if (typeof field.querySelectorAll !== 'function') return false;

  const textControls = field.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
    'input:not(.el-select__input):not([type="checkbox"]):not([type="radio"]), textarea'
  );
  for (const control of textControls) {
    if (control.value && control.value.trim().length > 0) return true;
  }

  const checkedControls = field.querySelectorAll<HTMLInputElement>(
    'input[type="checkbox"]:checked, input[type="radio"]:checked'
  );
  if (checkedControls.length > 0) return true;

  if (field.querySelectorAll('.el-select__selection .el-tag').length > 0) return true;

  const selectedLabels = field.querySelectorAll(
    '.el-select__selected-item.el-select__placeholder:not(.is-transparent)'
  );
  for (const label of selectedLabels) {
    if (label.textContent && label.textContent.trim().length > 0) return true;
  }

  return false;
};

const updateHiddenActiveCount = () => {
  if (!canExpand.value || expanded.value) {
    measuredHiddenActiveCount.value = 0;
    return;
  }
  const { fields } = getLayoutElements();
  const visibleFields = fields.filter(isFieldVisible);
  const collapsedFields = visibleFields.slice(collapsedFieldCount.value);
  measuredHiddenActiveCount.value = collapsedFields.filter(isCollapsedFieldActive).length;
};

const applyFieldVisibility = () => {
  const { fields } = getLayoutElements();
  fields.forEach(field => field.removeAttribute('data-search-panel-collapsed'));

  const visibleFields = fields.filter(isFieldVisible);
  visibleFields.forEach((field, index) => {
    const collapsed = canExpand.value && !expanded.value && index >= collapsedFieldCount.value;
    field.toggleAttribute('data-search-panel-collapsed', collapsed);
  });
  updateHiddenActiveCount();
};

const measureCapacity = () => {
  const { row, actions, fields } = getLayoutElements();
  if (!row || !actions || fields.length === 0) {
    canExpand.value = false;
    followFields.value = false;
    collapsedFieldCount.value = 0;
    return;
  }

  const rowWidth = row.getBoundingClientRect().width;
  if (rowWidth <= 0) return;

  fields.forEach(field => field.removeAttribute('data-search-panel-collapsed'));
  const visibleFields = fields.filter(isFieldVisible);
  if (visibleFields.length === 0) {
    canExpand.value = false;
    followFields.value = false;
    collapsedFieldCount.value = 0;
    return;
  }

  const prevCanExpand = canExpand.value;
  const { baseWidth, expandableWidth } = measureActionsWidths(actions);
  const totalFieldsWidth = visibleFields.reduce(
    (sum, field) => sum + field.getBoundingClientRect().width,
    0
  );
  const allFitWithoutToggle =
    visibleFields.length <= 1 || totalFieldsWidth + baseWidth <= rowWidth + 1;

  if (allFitWithoutToggle) {
    collapsedFieldCount.value = visibleFields.length;
    canExpand.value = false;
    expanded.value = false;
    followFields.value =
      visibleFields.length <= 2 && totalFieldsWidth + baseWidth <= rowWidth + 1;
  } else {
    const availableWidth =
      expandableWidth >= rowWidth - 1 ? rowWidth : rowWidth - expandableWidth;
    let usedWidth = 0;
    let visibleCount = 0;

    for (const field of visibleFields) {
      const fieldWidth = field.getBoundingClientRect().width;
      if (visibleCount > 0 && usedWidth + fieldWidth > availableWidth + 1) break;

      usedWidth += fieldWidth;
      visibleCount += 1;
    }

    collapsedFieldCount.value = Math.max(visibleCount, 1);
    canExpand.value = collapsedFieldCount.value < visibleFields.length;
    followFields.value = false;
    if (!canExpand.value) expanded.value = false;
  }

  if (canExpand.value && !prevCanExpand) {
    void nextTick(scheduleMeasure);
  }

  applyFieldVisibility();
};

const scheduleMeasure = () => {
  if (unmounted) return;
  if (animationFrameId !== undefined) cancelAnimationFrame(animationFrameId);

  animationFrameId = requestAnimationFrame(() => {
    animationFrameId = undefined;
    if (unmounted) return;
    measureCapacity();
  });
};

const toggleExpanded = () => {
  expanded.value = !expanded.value;
  applyFieldVisibility();
  emit('expandChange', expanded.value);
};

onMounted(() => {
  void nextTick(() => {
    if (unmounted) return;
    scheduleMeasure();

    if (contentRef.value) {
      resizeObserver = new ResizeObserver(scheduleMeasure);
      resizeObserver.observe(contentRef.value);
    }

    const { row } = getLayoutElements();
    if (row) {
      mutationObserver = new MutationObserver(mutations => {
        const shouldMeasure = mutations.some(
          mutation =>
            mutation.type === 'childList' ||
            (mutation.target instanceof HTMLElement &&
              mutation.target.parentElement === row &&
              !mutation.target.hasAttribute('data-search-panel-actions'))
        );
        if (shouldMeasure) scheduleMeasure();
      });
      mutationObserver.observe(row, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['class', 'style'],
      });
    }

    window.addEventListener('resize', scheduleMeasure);
  });
});

watch(
  () => [props.gutter, props.actionCol],
  () => void nextTick(scheduleMeasure),
  { deep: true }
);

watch(
  () => props.model,
  () => void nextTick(updateHiddenActiveCount),
  { deep: true }
);

onBeforeUnmount(() => {
  unmounted = true;
  resizeObserver?.disconnect();
  mutationObserver?.disconnect();
  window.removeEventListener('resize', scheduleMeasure);
  if (animationFrameId !== undefined) {
    cancelAnimationFrame(animationFrameId);
    animationFrameId = undefined;
  }
});

defineExpose({
  validate: () => formRef.value?.validate() ?? Promise.resolve(true),
  clearValidate: () => formRef.value?.clearValidate(),
});
</script>

<style scoped lang="scss">
.search-panel {
  padding: var(--saber-space-5) var(--saber-space-6);
  margin-bottom: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface, var(--el-border-radius-base));
  background: var(--saber-surface-muted);
}

.search-panel__row {
  row-gap: var(--saber-space-5);
}

.search-panel__form {
  :deep(.el-form-item) {
    margin-bottom: 0;
  }

  :deep(.el-input__wrapper),
  :deep(.el-select__wrapper) {
    box-shadow: 0 0 0 1px var(--saber-border) inset;
  }

  :deep([data-search-panel-collapsed]) {
    display: none !important;
  }
}

.search-panel__actions {
  display: flex;
  flex-wrap: wrap;
  margin-left: auto;
  justify-content: flex-end;
  align-items: center;
  white-space: nowrap;
  gap: var(--saber-space-2);

  :deep(.el-button + .el-button) {
    margin-left: 0;
  }
}

.search-panel__toggle {
  padding-right: 0;

  .el-icon {
    margin-left: var(--saber-space-1);
  }
}

.search-panel__toggle-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  margin-left: var(--saber-space-1);
  padding: 0 var(--saber-space-1);
  border-radius: var(--saber-radius-round);
  background: var(--saber-accent-soft);
  color: var(--el-color-primary);
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
  line-height: 1;
}

@media (min-width: 768px) {
  .search-panel__row > :deep(.el-col:not([data-search-panel-actions])) {
    flex-basis: min(100%, var(--saber-search-column-width, clamp(224px, 25%, 368px)));
    max-width: 100%;
  }

  .search-panel__row > .search-panel__actions {
    flex: 0 0 auto;
    width: auto;
    max-width: 100%;
  }

  .search-panel__actions--inline {
    margin-left: 0;
    justify-content: flex-start;
  }
}

@media (max-width: 767px) {
  .search-panel {
    padding: var(--saber-space-4);
  }

  .search-panel__actions {
    justify-content: flex-start;
    gap: var(--saber-space-2);
  }
}
</style>
