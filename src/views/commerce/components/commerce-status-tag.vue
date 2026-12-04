<template>
  <el-tag :type="type" size="small" :effect="effect">
    <span class="commerce-status-tag">
      <span
        v-if="dot"
        class="commerce-status-tag__dot"
        :class="`commerce-status-tag__dot--${type || 'info'}`"
      />
      <span>{{ label }}</span>
    </span>
  </el-tag>
</template>

<script setup lang="ts">
import type { TagProps } from 'element-plus';

withDefaults(
  defineProps<{
    type?: TagProps['type'];
    label: string;
    dot?: boolean;
    effect?: TagProps['effect'];
  }>(),
  {
    type: 'info',
    dot: true,
    effect: 'light',
  }
);
</script>

<style scoped>
.commerce-status-tag {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
}

.commerce-status-tag__dot {
  width: var(--saber-space-2);
  height: var(--saber-space-2);
  border-radius: var(--saber-radius-round);
  background: var(--saber-text-tertiary);
}

.commerce-status-tag__dot--success {
  background: var(--el-color-success);
}

.commerce-status-tag__dot--primary {
  background: var(--el-color-primary);
}

.commerce-status-tag__dot--warning {
  background: var(--el-color-warning);
}

.commerce-status-tag__dot--danger {
  background: var(--el-color-danger);
}

.commerce-status-tag__dot--info {
  background: var(--el-color-info);
}
</style>
