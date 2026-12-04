<template>
  <span v-if="!labels.length">—</span>
  <span v-else-if="variant === 'tag'" class="display-label__tags">
    <el-tag
      v-for="(item, index) in labels"
      :key="index"
      size="small"
      :type="typeMap?.[item.value]"
    >
      {{ display(item) }}
    </el-tag>
  </span>
  <span v-else>{{ labels.map(display).join(t('common.displayLabel.separator')) }}</span>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  indexTranslationItems,
  resolveDisplayLabels,
  type DisplayValue,
  type TranslationIndex,
  type TranslationItem,
} from '@/utils/displayLabels';

type TagType = 'primary' | 'success' | 'warning' | 'info' | 'danger';

const props = defineProps<{
  value?: DisplayValue | readonly DisplayValue[] | null;
  items?: readonly TranslationItem[];
  index?: TranslationIndex;
  variant?: 'text' | 'tag';
  typeMap?: Record<string, TagType | undefined>;
  showUnknownValue?: boolean;
}>();

const { t } = useI18n();
const index = computed(() => props.index ?? indexTranslationItems(props.items ?? []));
const labels = computed(() => resolveDisplayLabels(props.value, index.value));
const display = (item: { value: string; label?: string }) =>
  item.label ||
  (props.showUnknownValue
    ? t('common.displayLabel.unavailableWithValue', { value: item.value })
    : t('common.displayLabel.unavailable'));
</script>

<style scoped lang="scss">
.display-label__tags {
  display: inline-flex;
  flex-wrap: wrap;
  gap: var(--saber-space-1);
}
</style>
