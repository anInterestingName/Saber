<template>
  <button
    type="button"
    class="captcha-image"
    :class="{ 'captcha-image--large': large }"
    :disabled="disabled || loading"
    :aria-busy="loading"
    :aria-label="t(loading ? 'login.securityLoading' : 'login.refreshCaptcha')"
    :title="t(imageFailed ? 'login.emailCaptchaFailed' : 'login.refreshCaptcha')"
    @click="$emit('refresh')"
  >
    <span class="captcha-image__preview">
      <img
        v-if="src && !loading && !imageFailed"
        :src="src"
        :alt="t('login.securityCodeLabel')"
        @error="imageFailed = true"
      />
      <span v-else class="captcha-image__placeholder">
        {{ t(loading ? 'login.securityLoading' : 'login.refreshCaptcha') }}
      </span>
    </span>
    <span class="captcha-image__refresh" aria-hidden="true">
      <el-icon v-if="loading" class="is-loading"><Loading /></el-icon>
      <el-icon v-else><RefreshRight /></el-icon>
    </span>
  </button>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import { Loading, RefreshRight } from '@element-plus/icons-vue';
import { useI18n } from 'vue-i18n';

const props = withDefaults(
  defineProps<{ src: string; loading?: boolean; disabled?: boolean; large?: boolean }>(),
  { loading: false, disabled: false, large: false }
);
defineEmits<{ refresh: [] }>();
const { t } = useI18n();
const imageFailed = ref(false);
watch(
  () => props.src,
  () => (imageFailed.value = false)
);
</script>

<style scoped>
.captcha-image {
  box-sizing: border-box;
  display: flex;
  width: 156px;
  max-width: 100%;
  height: var(--saber-control-height-large);
  align-items: center;
  padding: 0;
  border: 0;
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
  color: var(--saber-text-secondary);
  font: inherit;
  cursor: pointer;
}
.captcha-image:focus-visible {
  outline: 2px solid var(--saber-focus-ring-color);
  outline-offset: -2px;
}
.captcha-image:disabled {
  cursor: not-allowed;
}
.captcha-image[aria-busy='true'] {
  cursor: wait;
}
.captcha-image__preview {
  display: flex;
  flex: 1;
  min-width: 0;
  height: 100%;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}
.captcha-image__preview img {
  display: block;
  width: 100%;
  max-width: 144px;
  height: auto;
}
.captcha-image__placeholder {
  padding: 0 var(--saber-space-1);
  font-size: 12px;
  line-height: 1.4;
  white-space: normal;
}
.captcha-image__refresh {
  display: flex;
  flex: none;
  width: 32px;
  height: 24px;
  align-items: center;
  justify-content: center;
  border-left: 1px solid var(--saber-border);
  color: var(--saber-text-secondary);
  font-size: 16px;
  transition: color var(--saber-motion-fast);
}
.captcha-image:hover:enabled .captcha-image__refresh,
.captcha-image:focus-visible .captcha-image__refresh {
  color: var(--saber-accent-text);
}
.captcha-image--large {
  width: 100%;
  height: 88px;
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
}
.captcha-image--large .captcha-image__refresh {
  width: 40px;
}
</style>
