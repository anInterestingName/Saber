<template>
  <div class="session-choice">
    <div class="session-choice__row">
      <el-checkbox
        :model-value="Boolean(config?.enabled && coordinated && modelValue)"
        :disabled="!config?.enabled || !coordinated || disabled"
        @update:model-value="value => emit('update:modelValue', value === true)"
      >
        {{ t('login.rememberSession', { days: config?.rememberedDays || 30 }) }}
      </el-checkbox>
      <el-tooltip :content="t('login.passwordManagerHint')" placement="top" :show-after="150">
        <button
          type="button"
          class="session-choice__help"
          :aria-label="t('login.passwordManagerTitle')"
        >
          <el-icon><QuestionFilled /></el-icon>
        </button>
      </el-tooltip>
    </div>
    <p v-if="config?.enabled && !coordinated" class="auth-field-hint">
      {{ t('login.sessionCoordinationUnavailable') }}
    </p>
    <p v-if="failed" class="auth-field-hint" role="status">
      {{ t('login.sessionConfigUnavailable') }}
    </p>
    <p v-else-if="!config" class="auth-field-hint" role="status">
      {{ t('login.sessionConfigLoading') }}
    </p>
    <p v-else-if="!config.enabled" class="auth-field-hint" role="status">
      {{ t('login.sessionNotEnabled') }}
    </p>
  </div>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { QuestionFilled } from '@element-plus/icons-vue';
import { getBrowserSessionConfig, type BrowserSessionConfig } from '@/api/session';
const props = defineProps<{ modelValue: boolean; disabled?: boolean }>();
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>();
const { t } = useI18n();
const coordinated = Boolean(navigator.locks);
const config = ref<BrowserSessionConfig>();
const failed = ref(false);
onMounted(async () => {
  try {
    config.value = (await getBrowserSessionConfig()).data.data;
    if (!config.value?.enabled && props.modelValue) {
      emit('update:modelValue', false);
    }
  } catch {
    failed.value = true;
  }
});
</script>

<style scoped>
.session-choice {
  margin-bottom: var(--saber-space-3);
}

.session-choice__row {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
  min-height: 28px;
}
.session-choice__help {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: var(--saber-radius-xs);
  background: transparent;
  color: var(--auth-muted, var(--el-text-color-secondary));
  cursor: help;
}
.session-choice__help:hover,
.session-choice__help:focus-visible {
  color: var(--saber-accent-text);
}
.session-choice__help:focus-visible {
  outline: 2px solid var(--auth-accent, var(--el-color-primary));
  outline-offset: 2px;
}
.session-choice p {
  margin: var(--saber-space-1) 0;
  font-size: var(--saber-font-size-xs);
  color: var(--auth-muted, var(--el-text-color-secondary));
  line-height: 1.5;
}
.auth-field-hint {
  margin: var(--saber-space-2) 0 0;
  color: var(--auth-muted, var(--saber-text-secondary));
  font-size: var(--saber-font-size-xs);
  line-height: 1.6;
  overflow-wrap: anywhere;
}
</style>
