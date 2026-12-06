<template>
  <section class="recharge-method-picker">
    <h4 class="recharge-method-picker__title">
      {{ t('commerce.recharge.selectMethodTitle') }}
    </h4>

    <div v-if="!methods.length" class="recharge-method-picker__empty">
      {{ emptyText || t('commerce.payment.preview.noMethods') }}
    </div>

    <div
      v-else
      class="method-grid"
      :class="{ 'method-grid--stack': layout === 'stack' }"
    >
      <button
        v-for="item in methods"
        :key="item.method"
        type="button"
        class="method-card"
        :class="{ 'method-card--selected': modelValue === item.method }"
        :aria-pressed="modelValue === item.method"
        @click="emit('update:modelValue', item.method)"
      >
        <payment-brand-icon :channel="item.method" :size="iconSize" />
        <div class="method-card__body">
          <strong class="method-card__name">
            {{ t(`commerce.payment.channelName.${item.method}`) }}
          </strong>
          <span class="method-card__delivery">
            {{ t(item.deliveryKey) }}
          </span>
        </div>
        <span
          class="method-card__radio"
          :class="{ 'method-card__radio--active': modelValue === item.method }"
          aria-hidden="true"
        >
          <el-icon v-if="modelValue === item.method"><Check /></el-icon>
        </span>
      </button>
    </div>
  </section>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { Check } from '@element-plus/icons-vue';
import type { PaymentMethod } from '@/api/commerce/payment';
import PaymentBrandIcon from './payment-brand-icon.vue';

export interface RechargeMethodOption {
  method: PaymentMethod;
  deliveryKey: string;
}

withDefaults(
  defineProps<{
    methods: RechargeMethodOption[];
    modelValue?: PaymentMethod | '';
    layout?: 'grid' | 'stack';
    iconSize?: 'sm' | 'md';
    emptyText?: string;
  }>(),
  {
    modelValue: '',
    layout: 'grid',
    iconSize: 'md',
    emptyText: '',
  }
);

const emit = defineEmits<{
  'update:modelValue': [value: PaymentMethod];
}>();

const { t } = useI18n();
</script>

<style scoped lang="scss">
.recharge-method-picker {
  display: grid;
  gap: var(--saber-space-3);
  min-width: 0;
}

.recharge-method-picker__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.recharge-method-picker__empty {
  padding: var(--saber-space-4);
  border: 1px dashed var(--saber-border-strong);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  text-align: center;
}

.method-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: var(--saber-space-3);
}

.method-grid--stack {
  grid-template-columns: minmax(0, 1fr);
  gap: var(--saber-space-2);
}

.method-card {
  display: flex;
  align-items: center;
  gap: var(--saber-space-3);
  min-width: 0;
  padding: var(--saber-space-3) var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  text-align: left;
  cursor: pointer;
  transition:
    border-color var(--saber-motion-fast),
    background var(--saber-motion-fast),
    box-shadow var(--saber-motion-fast);
}

.method-card:hover {
  border-color: var(--el-color-primary-light-3);
  box-shadow: var(--saber-shadow-card-hover);
}

.method-card:focus-visible {
  outline: none;
  box-shadow: var(--saber-focus-ring);
}

.method-card--selected {
  border-color: var(--el-color-primary);
  background: var(--saber-pay-selected-bg);
  box-shadow: var(--saber-pay-selected-shadow);
}

.method-card__body {
  display: grid;
  gap: var(--saber-space-1);
  flex: 1 1 auto;
  min-width: 0;
}

.method-card__name {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.method-card__delivery {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
}

.method-card__radio {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border: 1px solid var(--saber-border-strong);
  border-radius: var(--saber-radius-round);
  background: var(--saber-surface);
  color: var(--saber-text-on-accent);
  font-size: var(--saber-font-size-xs);
  transition:
    border-color var(--saber-motion-fast),
    background-color var(--saber-motion-fast);
}

.method-card__radio--active {
  border-color: var(--el-color-primary);
  background: var(--el-color-primary);
}

@media (max-width: 640px) {
  .method-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
