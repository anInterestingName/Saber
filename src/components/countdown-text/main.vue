<template>
  <span class="countdown-text">
    <slot :formatted="formatted" :expired="isExpired" :remaining-seconds="remainingSeconds">
      {{ isExpired ? expiredText : formatted }}
    </slot>
  </span>
</template>

<script setup lang="ts">
import { computed, onActivated, onDeactivated, onScopeDispose, ref, watch } from 'vue';

const props = withDefaults(
  defineProps<{
    /** 到期时间：number 支持秒/毫秒时间戳（由 unit 指定）；string 按 ISO 日期解析。 */
    expiresAt?: number | string | null;
    unit?: 's' | 'ms';
    active?: boolean;
    expiredText?: string;
    showHoursWhenZero?: boolean;
  }>(),
  {
    expiresAt: 0,
    unit: 's',
    active: true,
    expiredText: '00:00',
    showHoursWhenZero: false,
  }
);

const emit = defineEmits<{
  expired: [];
}>();

const now = ref(Date.now());
let timer: ReturnType<typeof setInterval> | undefined;
let emittedExpired = false;
let deactivated = false;

const targetMs = computed(() => {
  if (typeof props.expiresAt === 'string') {
    const trimmed = props.expiresAt.trim();
    if (!trimmed) return 0;
    const parsed = Date.parse(trimmed);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }
  if (typeof props.expiresAt === 'number' && Number.isFinite(props.expiresAt) && props.expiresAt > 0) {
    return props.unit === 'ms' ? props.expiresAt : props.expiresAt * 1000;
  }
  return 0;
});

const remainingSeconds = computed(() => {
  if (targetMs.value <= 0) return 0;
  return Math.max(0, Math.floor((targetMs.value - now.value) / 1000));
});

const isExpired = computed(() => targetMs.value > 0 && remainingSeconds.value <= 0);

const formatted = computed(() => {
  const total = remainingSeconds.value;
  if (targetMs.value <= 0) return '';
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (val: number) => String(val).padStart(2, '0');
  if (hours > 0 || props.showHoursWhenZero) {
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
});

const stopTimer = () => {
  if (timer) {
    clearInterval(timer);
    timer = undefined;
  }
};

const syncTimer = () => {
  stopTimer();
  now.value = Date.now();
  if (targetMs.value > 0 && now.value >= targetMs.value) {
    if (!emittedExpired) {
      emittedExpired = true;
      emit('expired');
    }
    return;
  }
  if (deactivated || !props.active || targetMs.value <= 0 || typeof setInterval !== 'function') {
    return;
  }
  timer = setInterval(() => {
    now.value = Date.now();
    if (now.value >= targetMs.value) {
      stopTimer();
      if (!emittedExpired) {
        emittedExpired = true;
        emit('expired');
      }
    }
  }, 1000);
};

watch(
  [() => props.active, targetMs],
  ([active, target], oldVal) => {
    if (!oldVal || target !== oldVal[1]) {
      emittedExpired = false;
    }
    if (active && target > 0) {
      syncTimer();
    } else {
      stopTimer();
    }
  },
  { immediate: true }
);

onDeactivated(() => {
  deactivated = true;
  stopTimer();
});

onActivated(() => {
  deactivated = false;
  syncTimer();
});

onScopeDispose(() => {
  stopTimer();
});
</script>

<style scoped>
.countdown-text {
  font-variant-numeric: tabular-nums;
}
</style>
