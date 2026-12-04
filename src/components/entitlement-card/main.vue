<template>
  <article
    class="entitlement-card"
    :class="{
      'entitlement-card--selected': selected,
      'entitlement-card--disabled': disabled,
      'entitlement-card--interactive': isInteractive,
      'entitlement-card--featured': featured,
    }"
    :role="isInteractive ? 'button' : undefined"
    :tabindex="isInteractive ? 0 : undefined"
    @click="handleCardSelect"
    @keydown.enter.space.prevent="handleCardSelect"
  >
    <div v-if="$slots.badge" class="card-badge-row">
      <slot name="badge" />
    </div>
    <header class="card-header">
      <div class="card-heading">
        <h3>{{ title }}</h3>
        <div v-if="$slots.meta" class="card-meta">
          <slot name="meta" />
        </div>
      </div>
      <slot name="status" />
    </header>
    <dl v-if="items.length" class="card-items">
      <div v-for="(item, index) in items" :key="index" class="card-item">
        <dt>{{ item.label }}</dt>
        <dd>{{ item.value }}</dd>
      </div>
    </dl>
    <div v-if="$slots.body" class="card-extra">
      <slot name="body" />
    </div>
    <footer v-if="points || $slots.default" class="card-footer" @click.stop>
      <div v-if="points || $slots.price" class="card-price-block">
        <slot name="price">
          <span v-if="points" class="card-price saber-mono"
            >{{ points }} <small>{{ t('common.entitlementCard.pointsUnit') }}</small></span
          >
        </slot>
      </div>
      <slot />
    </footer>
  </article>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { EntitlementDisplayItem } from '@/api/commerce/fulfillment';

const { t } = useI18n();

const props = defineProps<{
  title: string;
  items: EntitlementDisplayItem[];
  points?: string;
  selected?: boolean;
  disabled?: boolean;
  interactive?: boolean;
  featured?: boolean;
}>();

const emit = defineEmits<{
  select: [];
}>();

const isInteractive = computed(() => Boolean(props.interactive && !props.disabled));

const handleCardSelect = () => {
  if (isInteractive.value) emit('select');
};
</script>

<style scoped>
.entitlement-card {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  color: var(--saber-text-primary);
  transition:
    border-color var(--saber-motion-fast) ease,
    background-color var(--saber-motion-fast) ease,
    box-shadow var(--saber-motion-fast) ease,
    transform var(--saber-motion-fast) ease;
}

.entitlement-card--interactive {
  cursor: pointer;
}

.entitlement-card--interactive:hover {
  border-color: var(--el-color-primary-light-5);
  box-shadow: var(--saber-shadow-card-hover);
  transform: translateY(-2px);
}

.entitlement-card--featured {
  border-color: var(--el-color-primary-light-7);
  box-shadow: var(--saber-shadow);
}

.entitlement-card--selected {
  border-color: var(--el-color-primary);
  background: var(--saber-accent-soft);
}

.entitlement-card--disabled {
  opacity: 0.72;
}

@media (prefers-reduced-motion: reduce) {
  .entitlement-card--interactive:hover {
    transform: none;
  }
}

.card-badge-row,
.card-header,
.card-footer,
.card-item {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.card-heading {
  min-width: 0;
  flex: 1 1 auto;
}

.card-header {
  align-items: flex-start;
}

.card-header h3,
.card-items,
.card-items dd {
  margin: 0;
  overflow-wrap: anywhere;
}

.card-header h3 {
  font-size: var(--saber-font-size-lg);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.card-meta {
  margin-top: var(--saber-space-1);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  line-height: var(--saber-line-height-normal);
}

.card-items {
  display: grid;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-subtle);
}

.card-items dt {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
}

.card-items dd {
  color: var(--saber-text-primary);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}

.card-extra {
  min-width: 0;
}

.card-footer {
  margin-top: auto;
  padding-top: var(--saber-space-2);
  border-top: 1px solid var(--saber-border);
}

.card-price-block {
  min-width: 0;
}

.card-price {
  font-size: var(--saber-font-size-xl);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.card-price small {
  font-size: var(--saber-font-size-xs);
  font-weight: 400;
  color: var(--saber-text-secondary);
}
</style>
