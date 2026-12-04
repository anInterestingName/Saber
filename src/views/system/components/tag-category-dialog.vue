<template>
  <form-dialog
    v-model="visible"
    :mode="internalMode"
    :entity-name="t('system.tag.categoryEntityName')"
    :loading="detailLoading"
    :submitting="submitting"
    :confirm-disabled="loadFailed || !canSaveCurrentMode"
    :size="internalMode === 'view' ? 'lg' : 'sm'"
    destroy-on-close
    @confirm="handleSubmit"
    @cancel="resetDialog"
  >
    <el-result
      v-if="loadFailed"
      icon="error"
      :title="t('system.tag.categoryLoadFailedTitle')"
      :sub-title="t('system.tag.detailLoadFailedHint')"
    >
      <template #extra>
        <el-button type="primary" :disabled="!localCategoryId" @click="loadDetail">
          {{ t('common.reload') }}
        </el-button>
      </template>
    </el-result>

    <template v-else-if="internalMode === 'view'">
      <section
        v-if="detailData"
        class="tag-category-detail"
        :aria-label="t('system.tag.categoryDetailAria')"
      >
        <dl class="tag-category-detail__grid">
          <div class="tag-category-detail__item">
            <dt>{{ t('system.tag.categoryName') }}</dt>
            <dd>{{ detailData.categoryName }}</dd>
          </div>
          <div class="tag-category-detail__item">
            <dt>{{ t('system.tag.categoryCode') }}</dt>
            <dd>
              <code>{{ detailData.categoryCode }}</code>
            </dd>
          </div>
          <div class="tag-category-detail__item">
            <dt>{{ t('system.tag.selectionRule') }}</dt>
            <dd>{{ selectionRuleText }}</dd>
          </div>
          <div class="tag-category-detail__item">
            <dt>{{ t('common.status') }}</dt>
            <dd>
              <el-tag :type="detailData.status === 1 ? 'success' : 'info'" effect="light">
                {{
                  detailData.statusName ||
                  (detailData.status === 1 ? t('common.enabled') : t('common.disabled'))
                }}
              </el-tag>
            </dd>
          </div>
          <div class="tag-category-detail__item">
            <dt>{{ t('system.tag.tagCount') }}</dt>
            <dd>{{ detailData.tagCount }}</dd>
          </div>
          <div class="tag-category-detail__item">
            <dt>{{ t('system.tag.sort') }}</dt>
            <dd>{{ detailData.sort }}</dd>
          </div>
          <div class="tag-category-detail__item">
            <dt>{{ t('system.tag.createTime') }}</dt>
            <dd>{{ formatTime(detailData.createTime) }}</dd>
          </div>
          <div class="tag-category-detail__item">
            <dt>{{ t('system.tag.updateTime') }}</dt>
            <dd>{{ formatTime(detailData.updateTime) }}</dd>
          </div>
          <div class="tag-category-detail__item tag-category-detail__item--remark">
            <dt>{{ t('system.tag.remark') }}</dt>
            <dd>{{ detailData.remark || '-' }}</dd>
          </div>
        </dl>
      </section>
    </template>

    <el-form
      v-else
      ref="formRef"
      :model="form"
      :rules="formRules"
      :disabled="detailLoading || loadFailed"
      label-width="auto"
      status-icon
    >
      <el-alert
        v-if="conflict"
        class="tag-category-dialog__alert"
        type="error"
        :title="t('system.tag.categoryConflictTitle')"
        :closable="false"
        show-icon
      >
        <template #default>
          {{ t('system.tag.conflictHint') }}
          <el-button type="primary" link @click="loadDetail">{{
            t('system.tag.reloadLatestDetail')
          }}</el-button>
        </template>
      </el-alert>

      <el-form-item :label="t('system.tag.categoryName')" prop="categoryName">
        <el-input
          v-model="form.categoryName"
          maxlength="100"
          :placeholder="t('system.tag.filterNamePlaceholder')"
        />
      </el-form-item>
      <el-form-item :label="t('system.tag.categoryCode')" prop="categoryCode">
        <el-input
          v-model="form.categoryCode"
          :disabled="internalMode !== 'add'"
          maxlength="64"
          :placeholder="t('system.tag.codeInputPlaceholder')"
          @blur="normalizeCode"
        />
      </el-form-item>
      <el-form-item :label="t('system.tag.selectionMode')" prop="selectionMode">
        <el-segmented v-model="form.selectionMode" :options="selectionOptions" />
      </el-form-item>
      <el-row :gutter="16">
        <el-col :xs="24" :sm="12">
          <el-form-item :label="t('system.tag.maxSelectCount')" prop="maxSelectCount">
            <el-input-number
              v-model="form.maxSelectCount"
              :min="1"
              :max="100"
              :precision="0"
              :disabled="form.selectionMode === 1"
              controls-position="right"
            />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12">
          <el-form-item :label="t('system.tag.sort')" prop="sort">
            <el-input-number
              v-model="form.sort"
              :min="0"
              :precision="0"
              controls-position="right"
            />
          </el-form-item>
        </el-col>
      </el-row>
      <el-form-item :label="t('system.tag.remark')" prop="remark">
        <el-input
          v-model="form.remark"
          type="textarea"
          :rows="4"
          maxlength="500"
          show-word-limit
          :placeholder="t('system.tag.remarkPlaceholder')"
        />
      </el-form-item>
    </el-form>
  </form-dialog>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import dayjs from 'dayjs';
import { ElForm, ElMessage, type FormRules } from 'element-plus';
import FormDialog from '@/components/form-dialog/main.vue';
import { BladeBusinessError } from '@/axios';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import {
  createTagCategory,
  getTagCategoryDetail,
  updateTagCategory,
  type TagCategoryDetail,
  type TagSelectionMode,
} from '@/api/system/tag';
import type { CrudMode } from '@/types/crud';

interface TagCategoryDialogProps {
  modelValue: boolean;
  mode: CrudMode;
  categoryId?: string;
  canCreate?: boolean;
  canEdit?: boolean;
}

interface CategoryForm {
  id?: string;
  categoryCode: string;
  categoryName: string;
  selectionMode: TagSelectionMode;
  maxSelectCount: number;
  sort: number;
  remark: string;
  lockVersion?: string;
}

const props = withDefaults(defineProps<TagCategoryDialogProps>(), {
  categoryId: undefined,
  canCreate: false,
  canEdit: false,
});

const emit = defineEmits<{
  'update:modelValue': [visible: boolean];
  saved: [];
}>();

const createInitialForm = (): CategoryForm => ({
  categoryCode: '',
  categoryName: '',
  selectionMode: 1,
  maxSelectCount: 1,
  sort: 0,
  remark: '',
});

const { t } = useI18n();
const form = ref<CategoryForm>(createInitialForm());
const internalMode = ref<CrudMode>('add');
const localCategoryId = ref('');
const submitting = ref(false);
const conflict = ref(false);
const formRef = ref<InstanceType<typeof ElForm>>();
const selectionOptions = computed(() => [
  { label: t('system.tag.singleSelect'), value: 1 },
  { label: t('system.tag.multiSelect'), value: 2 },
]);

const visible = computed({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});
const canSaveCurrentMode = computed(() =>
  internalMode.value === 'add' ? props.canCreate : props.canEdit
);

const detail = useRemoteDetail<TagCategoryDetail, string>(async id => {
  const response = await getTagCategoryDetail(id);
  return response.data.data;
});
const { data: detailData, loading: detailLoading, failed: loadFailed } = detail;
const selectionRuleText = computed(() => {
  if (!detailData.value) return '-';
  return detailData.value.selectionMode === 1
    ? t('system.tag.singleSelect')
    : t('system.tag.multiSelectLimit', { count: detailData.value.maxSelectCount });
});

const validateCode = (_rule: object, value: string, callback: (error?: Error) => void) => {
  if (!value) callback(new Error(t('system.tag.categoryCodeRequired')));
  else if (!/^[a-z][a-z0-9_]{0,63}$/.test(value.trim().toLowerCase())) {
    callback(new Error(t('system.tag.codeFormatError')));
  } else callback();
};

const formRules = computed<FormRules>(() => ({
  categoryName: [
    { required: true, message: t('system.tag.filterNamePlaceholder'), trigger: 'blur' },
    { max: 100, message: t('system.tag.categoryNameMaxLength'), trigger: 'blur' },
  ],
  categoryCode: [{ validator: validateCode, trigger: 'blur' }],
  selectionMode: [
    { required: true, message: t('system.tag.selectionModeRequired'), trigger: 'change' },
  ],
  maxSelectCount: [
    { required: true, message: t('system.tag.maxSelectCountRequired'), trigger: 'change' },
  ],
  sort: [{ required: true, message: t('system.tag.sortRequired'), trigger: 'change' }],
}));

watch(
  () => form.value.selectionMode,
  selectionMode => {
    if (selectionMode === 1) form.value.maxSelectCount = 1;
  }
);

const formatTime = (value?: string) => (value ? dayjs(value).format('YYYY-MM-DD HH:mm:ss') : '-');
const normalizeCode = () => {
  form.value.categoryCode = form.value.categoryCode.trim().toLowerCase();
};
const applyDetail = (value: TagCategoryDetail) => {
  form.value = {
    id: value.id,
    categoryCode: value.categoryCode,
    categoryName: value.categoryName,
    selectionMode: value.selectionMode,
    maxSelectCount: value.maxSelectCount,
    sort: value.sort,
    remark: value.remark ?? '',
    lockVersion: value.lockVersion,
  };
};

const loadDetail = async () => {
  if (!localCategoryId.value) return;
  conflict.value = false;
  const value = await detail.load(localCategoryId.value);
  if (value) applyDetail(value);
  await nextTick(() => formRef.value?.clearValidate());
};

const prepareDialog = () => {
  resetDialog();
  internalMode.value = props.mode;
  localCategoryId.value = props.categoryId ?? '';
  if (internalMode.value !== 'add') void loadDetail();
  else void nextTick(() => formRef.value?.clearValidate());
};

watch(
  () => props.modelValue,
  value => {
    if (value) prepareDialog();
    else resetDialog();
  }
);

const handleSubmit = async () => {
  if (!formRef.value || submitting.value || !canSaveCurrentMode.value) return;
  form.value.categoryName = form.value.categoryName.trim();
  normalizeCode();
  const valid = await formRef.value.validate().catch(() => false);
  if (!valid || submitting.value) return;

  submitting.value = true;
  conflict.value = false;
  try {
    const remark = form.value.remark.trim() || undefined;
    if (internalMode.value === 'add') {
      await createTagCategory({
        categoryCode: form.value.categoryCode,
        categoryName: form.value.categoryName,
        selectionMode: form.value.selectionMode,
        maxSelectCount: form.value.maxSelectCount,
        sort: form.value.sort,
        remark,
      });
    } else if (form.value.id && form.value.lockVersion) {
      await updateTagCategory({
        id: form.value.id,
        categoryName: form.value.categoryName,
        selectionMode: form.value.selectionMode,
        maxSelectCount: form.value.maxSelectCount,
        sort: form.value.sort,
        remark,
        lockVersion: form.value.lockVersion,
      });
    }
    ElMessage.success(t('common.saveSuccess'));
    emit('saved');
    visible.value = false;
  } catch (error) {
    if (error instanceof BladeBusinessError && error.code === 48112) conflict.value = true;
  } finally {
    submitting.value = false;
  }
};

function resetDialog() {
  detail.clear();
  form.value = createInitialForm();
  internalMode.value = 'add';
  localCategoryId.value = '';
  submitting.value = false;
  conflict.value = false;
  formRef.value?.clearValidate();
}
</script>

<style scoped lang="scss">
.tag-category-dialog__alert {
  margin-bottom: var(--saber-space-5);
}

.tag-category-detail__grid {
  display: grid;
  padding: 0;
  margin: 0;
  gap: var(--saber-space-3) var(--saber-space-4);
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.tag-category-detail__item {
  display: grid;
  min-height: 64px;
  overflow: hidden;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
  grid-template-columns: 112px minmax(0, 1fr);

  dt,
  dd {
    display: flex;
    min-width: 0;
    align-items: center;
    padding: var(--saber-space-3) var(--saber-space-4);
    margin: 0;
    line-height: 1.6;
  }

  dt {
    border-right: 1px solid var(--saber-border);
    color: var(--saber-text-secondary);
    background: var(--saber-surface-muted);
    font-weight: 600;
  }

  dd {
    color: var(--saber-text-primary);
    overflow-wrap: anywhere;
  }

  code {
    color: var(--saber-text-primary);
  }
}

.tag-category-detail__item--remark {
  min-height: 112px;
  grid-column: 1 / -1;
  grid-template-columns: 1fr;

  dt {
    padding-bottom: var(--saber-space-2);
    border-right: 0;
  }

  dd {
    align-items: flex-start;
    padding-top: var(--saber-space-3);
    white-space: pre-wrap;
  }
}

:deep(.el-input-number),
:deep(.el-segmented) {
  width: 100%;
}

@media (max-width: 767px) {
  .tag-category-detail__grid {
    grid-template-columns: 1fr;
  }

  .tag-category-detail__item--remark {
    grid-column: auto;
  }
}

@media (max-width: 479px) {
  .tag-category-detail__item {
    grid-template-columns: 96px minmax(0, 1fr);

    dt,
    dd {
      padding-right: var(--saber-space-3);
      padding-left: var(--saber-space-3);
    }
  }

  .tag-category-detail__item--remark {
    grid-template-columns: 1fr;
  }
}
</style>
