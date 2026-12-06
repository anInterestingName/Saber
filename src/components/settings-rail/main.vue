<template>
  <div v-if="groups.length > 0" class="settings-rail">
    <nav class="settings-rail__mobile" :aria-label="resolvedAriaLabel">
      <button
        v-for="item in flatItems"
        :key="item.key"
        type="button"
        class="settings-rail__chip"
        :class="{ 'is-active': activeKeyValue === item.key }"
        :disabled="item.disabled"
        :aria-current="activeKeyValue === item.key ? 'page' : undefined"
        @click="selectItem(item)"
      >
        <el-icon v-if="item.icon" class="settings-rail__chip-icon">
          <component :is="item.icon" />
        </el-icon>
        <span class="settings-rail__chip-label">{{ item.label }}</span>
        <span
          v-if="hasDirtyIndicator(item)"
          class="settings-rail__pill settings-rail__pill--warning"
        >
          {{ dirtyLabel(item) }}
        </span>
        <span
          v-else-if="item.badge"
          class="settings-rail__pill"
          :class="`settings-rail__pill--${item.badge.tone || 'neutral'}`"
        >
          {{ item.badge.text }}
        </span>
      </button>
    </nav>

    <aside class="settings-rail__desktop">
      <nav class="settings-rail__nav" :aria-label="resolvedAriaLabel">
        <div
          v-for="(group, groupIndex) in groups"
          :key="group.id"
          class="settings-rail__group"
          :class="{ 'settings-rail__group--separated': groupIndex > 0 }"
        >
          <div class="settings-rail__group-header">
            <span class="settings-rail__group-title">{{ group.title }}</span>
            <el-tooltip
              v-if="group.tag && group.tagTooltip"
              :content="group.tagTooltip"
              placement="top"
            >
              <span class="settings-rail__tag">{{ group.tag }}</span>
            </el-tooltip>
            <span v-else-if="group.tag" class="settings-rail__tag">{{ group.tag }}</span>
          </div>
          <p v-if="group.description" class="settings-rail__group-scope">{{ group.description }}</p>

          <div class="settings-rail__items">
            <button
              v-for="item in group.items"
              :key="item.key"
              type="button"
              class="settings-rail__item"
              :class="{ 'is-active': activeKeyValue === item.key }"
              :disabled="item.disabled"
              :aria-current="activeKeyValue === item.key ? 'page' : undefined"
              @click="selectItem(item)"
            >
              <div class="settings-rail__item-top">
                <span class="settings-rail__item-main">
                  <el-icon v-if="item.icon" class="settings-rail__item-icon">
                    <component :is="item.icon" />
                  </el-icon>
                  <span class="settings-rail__item-label">{{ item.label }}</span>
                </span>

                <span class="settings-rail__item-badges">
                  <span
                    v-if="hasDirtyIndicator(item)"
                    class="settings-rail__pill settings-rail__pill--warning"
                  >
                    <span class="settings-rail__dirty-dot" aria-hidden="true" />
                    <span>{{ dirtyLabel(item) }}</span>
                  </span>
                  <span
                    v-if="item.badge"
                    class="settings-rail__pill"
                    :class="`settings-rail__pill--${item.badge.tone || 'neutral'}`"
                  >
                    {{ item.badge.text }}
                  </span>
                </span>
              </div>
              <span v-if="item.description" class="settings-rail__item-desc">
                {{ item.description }}
              </span>
            </button>
          </div>
        </div>
      </nav>

      <div v-if="$slots.footer || $slots.snapshot" class="settings-rail__footer">
        <slot name="footer">
          <slot name="snapshot" />
        </slot>
      </div>
    </aside>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { SettingsRailGroup, SettingsRailItem } from '@/types/primitives';

interface SettingsRailProps {
  groups: SettingsRailGroup[];
  modelValue?: string | null;
  activeKey?: string | null;
  ariaLabel?: string;
  unsavedText?: string;
}

const props = withDefaults(defineProps<SettingsRailProps>(), {
  modelValue: undefined,
  activeKey: undefined,
  ariaLabel: undefined,
  unsavedText: undefined,
});

const emit = defineEmits<{
  'update:modelValue': [key: string];
  select: [key: string];
}>();

const { t } = useI18n();
const resolvedAriaLabel = computed(() => props.ariaLabel || t('common.settingsRail.ariaLabel'));
const activeKeyValue = computed(() => props.modelValue ?? props.activeKey ?? null);
const flatItems = computed(() => props.groups.flatMap(group => group.items));

const hasDirtyIndicator = (item: SettingsRailItem) =>
  Boolean(item.dirty || (item.dirtyCount !== undefined && item.dirtyCount > 0));

const dirtyLabel = (item: SettingsRailItem) => {
  if (item.dirtyCount !== undefined && item.dirtyCount > 0) return String(item.dirtyCount);
  return props.unsavedText || t('common.settingsRail.unsaved');
};

const selectItem = (item: SettingsRailItem) => {
  if (item.disabled) return;
  emit('update:modelValue', item.key);
  emit('select', item.key);
};
</script>

<style scoped lang="scss">
@use '@/styles/variables' as vars;

.settings-rail {
  min-width: 0;
}

.settings-rail__mobile {
  display: none;
}

.settings-rail__desktop {
  position: sticky;
  top: var(--saber-space-4);
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
  min-width: 0;
}

.settings-rail__nav {
  background: var(--saber-surface);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  padding: var(--saber-space-3);
}

.settings-rail__group--separated {
  margin-top: var(--saber-space-3);
  padding-top: var(--saber-space-3);
  border-top: 1px solid var(--saber-border);
}

.settings-rail__group-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  padding: 0 var(--saber-space-2);
}

.settings-rail__group-title {
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
  color: var(--saber-text-secondary);
  line-height: var(--saber-line-height-tight);
}

.settings-rail__group-scope {
  margin: var(--saber-space-1) 0 var(--saber-space-2);
  padding: 0 var(--saber-space-2);
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
  line-height: var(--saber-line-height-tight);
}

.settings-rail__tag {
  display: inline-flex;
  align-items: center;
  padding: 0 var(--saber-space-1);
  border: 1px solid var(--saber-border-strong);
  border-radius: var(--saber-radius-xs);
  background: var(--saber-surface-subtle);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
  white-space: nowrap;
}

.settings-rail__items {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  margin-top: var(--saber-space-2);
}

.settings-rail__item {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  padding: var(--saber-space-2);
  border: 1px solid transparent;
  border-radius: var(--saber-radius-control);
  background: transparent;
  color: var(--saber-text-secondary);
  text-align: left;
  cursor: pointer;
  transition:
    background-color var(--saber-motion-fast) ease,
    border-color var(--saber-motion-fast) ease,
    color var(--saber-motion-fast) ease;

  &:hover:not(:disabled) {
    background: var(--saber-surface-muted);
    color: var(--saber-text-primary);
  }

  &.is-active {
    background: var(--saber-settings-rail-active-bg);
    border-color: var(--saber-settings-rail-active-border);
    color: var(--saber-settings-rail-active-text);
  }

  &:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
}

.settings-rail__item-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  min-width: 0;
}

.settings-rail__item-main {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
  min-width: 0;
  flex: 1 1 auto;
}

.settings-rail__item-icon {
  flex: 0 0 auto;
  font-size: var(--saber-font-size-base);
}

.settings-rail__item-label {
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.settings-rail__item-desc {
  padding-left: var(--saber-space-6);
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
  line-height: var(--saber-line-height-tight);
}

.settings-rail__item.is-active .settings-rail__item-desc {
  color: var(--saber-text-secondary);
}

.settings-rail__item-badges {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--saber-space-1);
  flex: 0 0 auto;
}

.settings-rail__pill {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
  padding: 0 var(--saber-space-1);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-xs);
  background: var(--saber-surface-muted);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  font-variant-numeric: tabular-nums;
  line-height: var(--saber-line-height-tight);
  white-space: nowrap;
}

.settings-rail__dirty-dot {
  width: 6px;
  height: 6px;
  border-radius: var(--saber-radius-round);
  background: var(--saber-status-danger-dot);
}

.settings-rail__pill--warning {
  background: var(--saber-status-warning-soft);
  border-color: var(--saber-status-warning-border);
  color: var(--saber-status-warning-text);
  font-weight: 600;
}

.settings-rail__pill--danger {
  background: var(--saber-status-danger-soft);
  border-color: var(--saber-status-danger-border);
  color: var(--saber-status-danger-text);
}

.settings-rail__pill--success {
  background: var(--saber-status-success-soft);
  border-color: var(--saber-status-success-border);
  color: var(--saber-status-success-text);
}

.settings-rail__pill--info {
  background: var(--saber-status-info-soft);
  border-color: var(--saber-status-info-border);
  color: var(--saber-status-info-text);
}

.settings-rail__pill--primary {
  background: var(--saber-settings-accent-soft);
  border-color: var(--saber-settings-accent-border);
  color: var(--saber-settings-accent-text);
}

.settings-rail__footer {
  min-width: 0;
}

@media (max-width: #{vars.$breakpoint_lg - 1px}) {
  .settings-rail__desktop {
    display: none;
  }

  .settings-rail__mobile {
    display: flex;
    align-items: center;
    gap: var(--saber-space-2);
    max-width: 100%;
    overflow-x: auto;
    padding-bottom: var(--saber-space-1);
    scrollbar-width: none;

    &::-webkit-scrollbar {
      display: none;
    }
  }

  .settings-rail__chip {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    gap: var(--saber-space-1);
    padding: var(--saber-space-2) var(--saber-space-3);
    border: 1px solid var(--saber-border);
    border-radius: var(--saber-radius-round);
    background: var(--saber-surface);
    color: var(--saber-text-secondary);
    font-size: var(--saber-font-size-xs);
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;
    transition:
      background-color var(--saber-motion-fast) ease,
      border-color var(--saber-motion-fast) ease,
      color var(--saber-motion-fast) ease;

    &.is-active {
      background: var(--saber-settings-rail-active-bg);
      border-color: var(--saber-settings-rail-active-border);
      color: var(--saber-settings-rail-active-text);
      font-weight: 600;
    }
  }

  .settings-rail__chip-icon {
    font-size: var(--saber-font-size-sm);
  }

  .settings-rail__chip-label {
    line-height: var(--saber-line-height-tight);
  }
}
</style>
