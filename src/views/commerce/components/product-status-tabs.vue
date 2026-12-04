<template>
  <el-tabs v-model="activeTab" class="product-status-tabs">
    <el-tab-pane v-for="tab in statusTabs" :key="tab.name" :name="tab.name" :disabled="disabled">
      <template #label>
        <span class="product-tab-label">
          <span v-if="tab.dotClass" class="product-tab-dot" :class="tab.dotClass" />
          <span>{{ tab.label }}</span>
          <el-tag
            v-if="tab.count !== undefined"
            size="small"
            :type="tab.badgeType"
            :effect="activeTab === tab.name ? 'dark' : 'plain'"
            round
            class="saber-mono"
          >
            {{ tab.count }}
          </el-tag>
        </span>
      </template>
    </el-tab-pane>
  </el-tabs>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { ProductStatusCounts } from '@/api/commerce/catalog';
import { buildProductStatusTabs, type ProductStatusTabKey } from '../catalogPresentation';

const props = defineProps<{
  modelValue: ProductStatusTabKey;
  counts?: ProductStatusCounts;
  disabled?: boolean;
}>();

const emit = defineEmits<{
  'update:modelValue': [value: ProductStatusTabKey];
}>();

const activeTab = computed({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const statusTabs = computed(() => buildProductStatusTabs(props.counts));
</script>

<style scoped>
.product-status-tabs {
  min-width: 0;
  max-width: 100%;
}

.product-tab-label {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
}

.product-tab-dot {
  width: var(--saber-space-2);
  height: var(--saber-space-2);
  border-radius: var(--saber-radius-round);
}

.product-tab-dot--success {
  background: var(--el-color-success);
}

.product-tab-dot--primary {
  background: var(--el-color-primary);
}

.product-tab-dot--info {
  background: var(--el-color-info);
}

.product-tab-dot--warning {
  background: var(--el-color-warning);
}

.product-tab-dot--danger {
  background: var(--el-color-danger);
}
</style>
