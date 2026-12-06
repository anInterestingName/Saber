<template>
  <form-dialog
    v-model="visible"
    :mode="draft.id ? 'edit' : 'add'"
    :entity-name="t('commerce.category.entityName')"
    :submitting="saving"
    :dirty="dirty"
    :confirm-disabled="!canEdit"
    @confirm="submit"
  >
    <el-form ref="form" :model="draft" label-position="top" :disabled="saving">
      <el-form-item :label="t('commerce.category.formName')" prop="name" :rules="nameRules">
        <el-input v-model.trim="draft.name" maxlength="100" />
      </el-form-item>
      <el-form-item :label="t('commerce.category.parent')">
        <el-tree-select
          v-model="draft.parent_id"
          :data="parentOptions"
          :placeholder="t('commerce.category.rootOption')"
          check-strictly
          filterable
          clearable
          default-expand-all
          :render-after-expand="false"
        />
      </el-form-item>
      <el-form-item :label="t('commerce.common.sort')">
        <el-input-number v-model="draft.sort" :precision="0" :min="0" :max="2147483647" />
      </el-form-item>
      <el-form-item :label="t('common.status')">
        <el-radio-group v-model="draft.status">
          <el-radio :value="1">{{ t('common.enabled') }}</el-radio>
          <el-radio :value="2">{{ t('common.disabled') }}</el-radio>
        </el-radio-group>
      </el-form-item>
    </el-form>
  </form-dialog>
</template>

<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { ElMessage, type FormInstance } from 'element-plus';
import { saveCategory, type Category } from '@/api/commerce/catalog';
import FormDialog from '@/components/form-dialog/main.vue';
import { useFormDirty } from '@/composables/useFormDirty';
import {
  buildCategoryTree,
  collectCategorySubtreeIds,
  toCategorySelectOptions,
} from '../categoryTree';

const props = defineProps<{
  categories: Category[];
  canEdit: boolean;
}>();

const emit = defineEmits<{
  saved: [];
}>();

const { t } = useI18n();
const visible = ref(false);
const saving = ref(false);
const form = ref<FormInstance>();

const blank = (parentId = ''): Category => ({
  id: '',
  parent_id: parentId,
  name: '',
  sort: 0,
  status: 1,
  lock_version: '',
});

const draft = ref<Category>(blank());
const { dirty, markClean } = useFormDirty(draft);

const nameRules = computed(() => [
  { required: true, whitespace: true, message: t('commerce.category.nameRequired') },
]);

const parentOptions = computed(() => {
  const { roots } = buildCategoryTree(props.categories);
  const disabled = draft.value.id
    ? collectCategorySubtreeIds(props.categories, draft.value.id)
    : new Set<string>();
  return toCategorySelectOptions(roots, disabled);
});

const open = async (row?: Category, parentId = '') => {
  if (!props.canEdit) return;
  draft.value = row ? { ...row } : blank(parentId);
  markClean();
  visible.value = true;
  await nextTick();
  form.value?.clearValidate();
};

const submit = async () => {
  if (!props.canEdit || saving.value || !form.value) return;
  saving.value = true;
  try {
    if (!(await form.value.validate().catch(() => false))) return;
    await saveCategory({
      ...draft.value,
      parent_id: draft.value.parent_id || '',
      sort: draft.value.sort ?? 0,
    });
    visible.value = false;
    ElMessage.success(t('commerce.category.saved'));
    emit('saved');
  } catch {
  } finally {
    saving.value = false;
  }
};

defineExpose({ open });
</script>
