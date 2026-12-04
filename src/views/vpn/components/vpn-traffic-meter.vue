<template>
  <div class="vpn-traffic-meter" :class="{ 'vpn-traffic-meter--compact': compact }">
    <div class="vpn-traffic-meter__header saber-mono">
      <span>{{ usedLabel }} / {{ quotaLabel }}</span>
      <span v-if="percent !== undefined" class="vpn-traffic-meter__percent">{{ percent }}%</span>
    </div>
    <el-progress
      v-if="percent !== undefined"
      :percentage="percent"
      :status="progressStatus"
      :stroke-width="compact ? 6 : 8"
      :show-text="false"
      :aria-label="ariaLabel || t('vpn.subscription.progressAria')"
    />
    <div v-else class="vpn-traffic-meter__track" aria-hidden="true" />
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { formatBytes, formatQuota, usagePercent } from '../accountPresentation';

const props = withDefaults(
  defineProps<{
    usedBytes?: string | null;
    quotaBytes?: string | null;
    unavailable?: boolean;
    compact?: boolean;
    ariaLabel?: string;
  }>(),
  {
    usedBytes: undefined,
    quotaBytes: undefined,
    unavailable: false,
    compact: false,
    ariaLabel: undefined,
  }
);

const { t } = useI18n();

const usedLabel = computed(() =>
  props.unavailable || props.usedBytes == null
    ? t('vpn.subscription.usageUnavailable')
    : formatBytes(props.usedBytes)
);

const quotaLabel = computed(() => formatQuota(props.quotaBytes));

const percent = computed(() =>
  props.unavailable ? undefined : usagePercent(props.usedBytes, props.quotaBytes)
);

const progressStatus = computed(() => {
  if (percent.value === undefined) return '';
  if (percent.value >= 95) return 'exception';
  if (percent.value >= 75) return 'warning';
  return '';
});
</script>

<style scoped>
.vpn-traffic-meter {
  display: grid;
  min-width: 0;
  gap: var(--saber-space-2);
}

.vpn-traffic-meter--compact {
  gap: var(--saber-space-1);
}

.vpn-traffic-meter__header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--saber-space-2);
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
}

.vpn-traffic-meter__percent {
  flex: 0 0 auto;
  color: var(--saber-text-secondary);
}

.vpn-traffic-meter__track {
  height: 6px;
  border-radius: var(--saber-radius-round);
  background: var(--saber-surface-subtle);
}
</style>
