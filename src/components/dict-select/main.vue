<template>
  <el-select
    v-bind="$attrs"
    class="dict-select"
    :model-value="modelValue"
    :placeholder="resolvedPlaceholder"
    :clearable="clearable"
    :disabled="disabled"
    :multiple="multiple"
    :filterable="filterable"
    :loading="loading"
    @update:model-value="handleChange"
  >
    <el-option
      v-for="item in normalizedItems"
      :key="String(item.dictKey)"
      :label="item.label"
      :value="item.dictKey"
    />
    <template #empty>
      <el-button v-if="failed" type="primary" link :icon="Refresh" @click="load">
        {{ t('common.reload') }}
      </el-button>
      <span v-else>{{ t('common.noData') }}</span>
    </template>
  </el-select>
</template>

<script setup lang="ts">
import { computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Refresh } from '@element-plus/icons-vue';
import { useDictionary, type DictionaryValueType } from '@/composables/useDictionary';
import type { DictionaryValue } from '@/types/option';

defineOptions({ inheritAttrs: false });

type DictionaryModelValue = DictionaryValue | DictionaryValue[] | null | undefined;

interface DictSelectProps {
  modelValue?: DictionaryModelValue;
  code: string;
  placeholder?: string;
  clearable?: boolean;
  disabled?: boolean;
  multiple?: boolean;
  filterable?: boolean;
  valueType?: DictionaryValueType;
}

const props = withDefaults(defineProps<DictSelectProps>(), {
  modelValue: undefined,
  placeholder: '',
  clearable: true,
  disabled: false,
  multiple: false,
  filterable: false,
  valueType: 'original',
});

const emit = defineEmits<{
  'update:modelValue': [value: DictionaryModelValue];
  loadError: [code: string];
  loadSuccess: [code: string];
}>();

const { t } = useI18n();
const resolvedPlaceholder = computed(() => props.placeholder || t('common.pleaseSelect'));

const { display, loading, failed, loaded, load } = useDictionary(
  () => props.code,
  () => props.valueType
);
const normalizedItems = computed(() => display.value.options);

const handleChange = (value: DictionaryModelValue) => {
  emit('update:modelValue', value);
};

watch(
  [() => props.code, loading, failed, loaded],
  ([code, isLoading, hasFailed, isLoaded]) => {
    if (isLoading || !code?.trim()) return;
    if (hasFailed) emit('loadError', code);
    else if (isLoaded) emit('loadSuccess', code);
  },
  { immediate: true }
);

defineExpose({ retry: load });
</script>

<style scoped lang="scss">
.dict-select {
  width: 100%;
}
</style>
