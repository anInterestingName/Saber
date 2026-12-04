<template>
  <div class="saber-logo" :class="{ 'saber-logo--compact': isCompact }">
    <div class="saber-logo_brand" :aria-label="t('brandTitle')">
      <brand-mark class="saber-logo_mark" />
      <span class="saber-logo_title">{{ t('brandTitle') }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { storeToRefs } from 'pinia';
import BrandMark from '@/components/brand-mark/main.vue';
import { useCommonStore } from '@/store/common';

const { t } = useI18n();

const props = withDefaults(
  defineProps<{
    forceExpanded?: boolean;
  }>(),
  {
    forceExpanded: false,
  }
);

const { isCollapse, isHorizontal, isMobile } = storeToRefs(useCommonStore());
const isCompact = computed(() => {
  return !props.forceExpanded && !isHorizontal.value && !isMobile.value && isCollapse.value;
});
</script>
