<template>
  <el-tabs v-model="activeTab">
    <el-tab-pane v-for="tab in statusTabs" :key="tab.name" :name="tab.name">
      <template #label>
        <span class="order-tab-label">
          <span v-if="tab.dotClass" class="order-tab-dot" :class="tab.dotClass" />
          <span>{{ tab.label }}</span>
          <el-tag
            v-if="tab.count !== undefined"
            size="small"
            :type="tab.badgeType"
            :effect="activeTab === tab.name ? 'dark' : 'plain'"
            round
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
import type { OrderStatusCounts } from '@/api/commerce/selfService';
import { buildOrderStatusTabs } from '../selfServicePresentation';

const props = defineProps<{
  modelValue: string;
  counts?: OrderStatusCounts;
}>();

const emit = defineEmits<{
  'update:modelValue': [value: string];
}>();

const activeTab = computed({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const statusTabs = computed(() => buildOrderStatusTabs(props.counts));
</script>

<style scoped>
.order-tab-label {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
}

.order-tab-dot {
  width: var(--saber-space-2);
  height: var(--saber-space-2);
  border-radius: var(--saber-radius-round);
}

.order-tab-dot--success {
  background: var(--el-color-success);
}

.order-tab-dot--primary {
  background: var(--el-color-primary);
}

.order-tab-dot--info {
  background: var(--el-color-info);
}

.order-tab-dot--warning {
  background: var(--el-color-warning);
}

.order-tab-dot--danger {
  background: var(--el-color-danger);
}
</style>
