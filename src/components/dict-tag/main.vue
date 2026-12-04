<template>
  <span class="dict-tag">
    <el-icon v-if="loading" class="dict-tag__loading is-loading" :aria-label="t('common.loading')">
      <Loading />
    </el-icon>
    <template v-else>
      <display-label
        :value="values"
        :index="display.index"
        :type-map="typeMap"
        variant="tag"
        show-unknown-value
      />
      <el-button
        v-if="failed"
        type="primary"
        link
        :icon="Refresh"
        :aria-label="t('common.reload')"
        @click="load"
      />
    </template>
  </span>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { Loading, Refresh } from '@element-plus/icons-vue';
import DisplayLabel from '@/components/display-label/main.vue';
import {
  normalizeDictionaryValue,
  useDictionary,
  type DictionaryValueType,
} from '@/composables/useDictionary';
import type { DictionaryValue } from '@/types/option';

type DictionaryTagType = 'primary' | 'success' | 'warning' | 'info' | 'danger';

interface DictionaryTagTypeMap {
  [key: string]: DictionaryTagType | undefined;
}

interface DictTagProps {
  code: string;
  value?: DictionaryValue | DictionaryValue[] | null;
  valueType?: DictionaryValueType;
  typeMap?: DictionaryTagTypeMap;
}

const props = withDefaults(defineProps<DictTagProps>(), {
  value: null,
  valueType: 'original',
  typeMap: () => ({}),
});

const { t } = useI18n();
const { display, loading, failed, load } = useDictionary(
  () => props.code,
  () => props.valueType
);
const values = computed(() =>
  (Array.isArray(props.value) ? props.value : props.value == null ? [] : [props.value]).map(value =>
    normalizeDictionaryValue(value, props.valueType)
  )
);

defineExpose({ retry: load });
</script>

<style scoped lang="scss">
.dict-tag {
  display: inline-flex;
  min-height: 24px;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-1);
  color: var(--saber-text-secondary);
}

.dict-tag__loading {
  color: var(--saber-text-tertiary);
}
</style>
