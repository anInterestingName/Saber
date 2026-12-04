<template>
  <el-tag :type="type" :size="size" :effect="effect">
    <span class="vpn-status-tag">
      <span
        v-if="dot"
        class="vpn-status-tag__dot"
        :class="`vpn-status-tag__dot--${type || 'info'}`"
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
    size?: TagProps['size'];
  }>(),
  {
    type: 'info',
    dot: true,
    effect: 'light',
    size: 'small',
  }
);
</script>

<style scoped>
.vpn-status-tag {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
}

.vpn-status-tag__dot {
  width: var(--saber-space-2);
  height: var(--saber-space-2);
  flex: 0 0 auto;
  border-radius: var(--saber-radius-round);
  background: var(--saber-text-tertiary);
}

.vpn-status-tag__dot--success {
  background: var(--el-color-success);
}

.vpn-status-tag__dot--primary {
  background: var(--el-color-primary);
}

.vpn-status-tag__dot--warning {
  background: var(--el-color-warning);
}

.vpn-status-tag__dot--danger {
  background: var(--el-color-danger);
}

.vpn-status-tag__dot--info {
  background: var(--el-color-info);
}
</style>
