<template>
  <form-dialog
    v-model="visible"
    :mode="internalMode"
    :entity-name="t('system.tag.tagEntityName')"
    :loading="detailLoading"
    :failed="dialogFailed"
    :submitting="submitting"
    :confirm-disabled="dialogFailed || !canSaveCurrentMode"
    :dirty="isDirty"
    :can-edit="canEdit"
    size="sm"
    destroy-on-close
    @edit="handleViewEdit"
    @confirm="handleSubmit"
    @cancel="resetDialog"
    @close="resetDialog"
    @retry="handleDialogRetry"
  >
    <template #failed="{ retry }">
      <el-result
        status="error"
        :title="
          !treeReady ? t('system.tag.treeLoadFailedTitle') : t('system.tag.tagLoadFailedTitle')
        "
        :sub-title="
          !treeReady ? t('system.tag.treeNotReadyAlert') : t('system.tag.detailLoadFailedHint')
        "
      >
        <template #extra>
          <el-button
            type="primary"
            :disabled="detailLoading || treeLoading || (treeReady && !localTagId)"
            @click="retry"
          >
            {{ t('common.reload') }}
          </el-button>
        </template>
      </el-result>
    </template>

    <template v-if="internalMode === 'view'">
      <detail-section v-if="detailData" :title="t('system.common.basicInfo')" :columns="2">
        <field-value :label="t('system.tag.tagName')" :value="detailData.tagName" />
        <field-value
          :label="t('system.tag.tagCode')"
          :value="detailData.tagCode"
          mono
          copyable
        />
        <field-value :label="t('system.tag.belongsToCategory')" :value="categoryName" />
        <field-value :label="t('system.tag.parentTag')" :value="parentName" />
        <field-value
          :label="t('system.tag.depth')"
          :value="t('system.tag.depthValue', { depth: detailData.depth })"
        />
        <field-value :label="t('system.tag.sort')" :value="detailData.sort" mono />
        <field-value :label="t('common.status')" :value="detailData.status">
          <status-tag
            :tone="detailData.status === 1 ? 'success' : 'neutral'"
            :label="
              detailData.statusName ||
              (detailData.status === 1 ? t('common.enabled') : t('common.disabled'))
            "
          />
        </field-value>
        <field-value
          :label="t('system.tag.updateTime')"
          :value="formatTime(detailData.updateTime)"
          mono
        />
        <field-value
          :label="t('system.tag.remark')"
          :value="detailData.remark"
          span="full"
          multiline
        />
      </detail-section>
    </template>

    <el-form
      v-else
      ref="formRef"
      :model="form"
      :rules="formRules"
      :disabled="detailLoading || dialogFailed"
      label-width="auto"
      status-icon
    >
      <form-section :title="t('system.common.basicInfo')" :columns="1">
        <el-form-item :label="t('system.tag.belongsToCategory')">
          <el-input :model-value="`${categoryName} (${categoryCode})`" disabled />
        </el-form-item>
        <el-form-item :label="t('system.tag.tagName')" prop="tagName">
          <el-input
            v-model="form.tagName"
            maxlength="100"
            :placeholder="t('system.tag.tagNamePlaceholder')"
          />
        </el-form-item>
        <el-form-item :label="t('system.tag.tagCode')" prop="tagCode">
          <el-input
            v-model="form.tagCode"
            :disabled="internalMode !== 'add'"
            maxlength="64"
            :placeholder="t('system.tag.codeInputPlaceholder')"
            @blur="normalizeCode"
          />
        </el-form-item>
        <el-form-item :label="t('system.tag.parentTag')" prop="parentId">
          <el-tree-select
            v-model="form.parentId"
            :data="parentOptions"
            node-key="value"
            check-strictly
            filterable
            default-expand-all
            :render-after-expand="false"
            :placeholder="t('system.tag.parentTagPlaceholder')"
          />
        </el-form-item>
        <el-form-item :label="t('system.tag.sort')" prop="sort">
          <el-input-number v-model="form.sort" :min="0" :precision="0" controls-position="right" />
        </el-form-item>
        <el-form-item :label="t('system.tag.remark')" prop="remark">
          <el-input
            v-model="form.remark"
            type="textarea"
            :rows="4"
            maxlength="500"
            show-word-limit
            :placeholder="t('system.tag.tagRemarkPlaceholder')"
          />
        </el-form-item>
      </form-section>
    </el-form>

    <template v-if="conflict" #footer-extra>
      <inline-hint
        tone="danger"
        compact
        :text="t('system.tag.tagConflictTitle')"
        :action-text="t('common.reloadLatest')"
        :action-loading="detailLoading"
        @action="loadDetail"
      />
    </template>
  </form-dialog>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import dayjs from 'dayjs';
import { ElForm, type FormRules } from 'element-plus';
import FormDialog from '@/components/form-dialog/main.vue';
import FormSection from '@/components/form-section/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { BladeBusinessError } from '@/axios';
import { showSuccessMessage } from '@/utils/feedback';
import { useFormDirty } from '@/composables/useFormDirty';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import {
  createTag,
  getTagDetail,
  updateTag,
  type TagDetail,
  type TagTreeNode,
} from '@/api/system/tag';
import type { CrudMode } from '@/types/crud';
import { collectDescendantIds, findTagNode, mapTagTreeSelectOptions } from '../tagTree';

interface TagEditorDialogProps {
  modelValue: boolean;
  mode: CrudMode;
  categoryId: string;
  categoryCode: string;
  categoryName: string;
  tagId?: string;
  parentId?: string;
  tree: TagTreeNode[];
  treeReady: boolean;
  treeLoading?: boolean;
  canCreate?: boolean;
  canEdit?: boolean;
}

interface TagForm {
  id?: string;
  parentId: string;
  tagCode: string;
  tagName: string;
  sort: number;
  remark: string;
  lockVersion?: string;
}

const props = withDefaults(defineProps<TagEditorDialogProps>(), {
  tagId: undefined,
  parentId: '0',
  treeLoading: false,
  canCreate: false,
  canEdit: false,
});

const emit = defineEmits<{
  'update:modelValue': [visible: boolean];
  saved: [];
  'retry-tree': [];
}>();

const createInitialForm = (): TagForm => ({
  parentId: props.parentId || '0',
  tagCode: '',
  tagName: '',
  sort: 0,
  remark: '',
});

const { t } = useI18n();
const form = ref<TagForm>(createInitialForm());
const internalMode = ref<CrudMode>('add');
const localTagId = ref('');
const submitting = ref(false);
const conflict = ref(false);
const formRef = ref<InstanceType<typeof ElForm>>();

const visible = computed({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});
const canSaveCurrentMode = computed(() =>
  internalMode.value === 'add' ? props.canCreate : props.canEdit
);
const disabledParentIds = computed(() => {
  const ids = localTagId.value
    ? collectDescendantIds(props.tree, localTagId.value)
    : new Set<string>();
  if (localTagId.value) ids.add(localTagId.value);
  return ids;
});
const parentOptions = computed(() => [
  {
    value: '0',
    label: t('system.tag.topTag'),
    children: mapTagTreeSelectOptions(props.tree, disabledParentIds.value),
  },
]);

const detail = useRemoteDetail<TagDetail, string>(async id => {
  const response = await getTagDetail(id);
  return response.data.data;
});
const { data: detailData, loading: detailLoading, failed: loadFailed } = detail;
const dialogFailed = computed(() => loadFailed.value || !props.treeReady);

const { dirty: isDirty, markClean } = useFormDirty(form, {
  enabled: () =>
    props.modelValue &&
    internalMode.value !== 'view' &&
    !detailLoading.value &&
    !loadFailed.value,
});

const parentName = computed(() => {
  if (!detailData.value || detailData.value.parentId === '0') return t('system.tag.topTag');
  return (
    findTagNode(props.tree, detailData.value.parentId)?.tagName ??
    t('system.tag.unknownParentTag')
  );
});

const validateCode = (_rule: object, value: string, callback: (error?: Error) => void) => {
  if (!value) callback(new Error(t('system.tag.tagCodeRequired')));
  else if (!/^[a-z][a-z0-9_]{0,63}$/.test(value.trim().toLowerCase())) {
    callback(new Error(t('system.tag.codeFormatError')));
  } else callback();
};

const formRules = computed<FormRules>(() => ({
  tagName: [
    { required: true, message: t('system.tag.tagNamePlaceholder'), trigger: 'blur' },
    { max: 100, message: t('system.tag.tagNameMaxLength'), trigger: 'blur' },
  ],
  tagCode: [{ validator: validateCode, trigger: 'blur' }],
  parentId: [{ required: true, message: t('system.tag.parentTagPlaceholder'), trigger: 'change' }],
  sort: [{ required: true, message: t('system.tag.sortRequired'), trigger: 'change' }],
}));

const formatTime = (value?: string) => (value ? dayjs(value).format('YYYY-MM-DD HH:mm:ss') : undefined);
const normalizeCode = () => {
  form.value.tagCode = form.value.tagCode.trim().toLowerCase();
};
const applyDetail = (value: TagDetail) => {
  const next: TagForm = {
    id: value.id,
    parentId: value.parentId || '0',
    tagCode: value.tagCode,
    tagName: value.tagName,
    sort: value.sort,
    remark: value.remark ?? '',
    lockVersion: value.lockVersion,
  };
  form.value = next;
  markClean(next);
};

const loadDetail = async () => {
  if (!localTagId.value) return;
  conflict.value = false;
  const value = await detail.load(localTagId.value);
  if (value) applyDetail(value);
  await nextTick(() => formRef.value?.clearValidate());
};

const handleDialogRetry = () => {
  if (!props.treeReady) {
    emit('retry-tree');
  }
  if (loadFailed.value && localTagId.value) {
    void loadDetail();
  }
};

const handleViewEdit = async () => {
  if (!props.canEdit || !localTagId.value) return;
  await loadDetail();
  if (loadFailed.value || !props.modelValue) return;
  internalMode.value = 'edit';
  markClean(form.value);
  await nextTick(() => formRef.value?.clearValidate());
};

const prepareDialog = () => {
  resetDialog();
  internalMode.value = props.mode;
  localTagId.value = props.tagId ?? '';
  const initial = createInitialForm();
  form.value = initial;
  markClean(initial);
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
  if (!formRef.value || submitting.value || !props.treeReady || !canSaveCurrentMode.value) return;
  form.value.tagName = form.value.tagName.trim();
  normalizeCode();
  const valid = await formRef.value.validate().catch(() => false);
  if (!valid || submitting.value) return;

  submitting.value = true;
  conflict.value = false;
  try {
    const remark = form.value.remark.trim() || undefined;
    if (internalMode.value === 'add') {
      await createTag({
        categoryId: props.categoryId,
        parentId: form.value.parentId || '0',
        tagCode: form.value.tagCode,
        tagName: form.value.tagName,
        sort: form.value.sort,
        remark,
      });
    } else if (form.value.id && form.value.lockVersion) {
      await updateTag({
        id: form.value.id,
        parentId: form.value.parentId || '0',
        tagName: form.value.tagName,
        sort: form.value.sort,
        remark,
        lockVersion: form.value.lockVersion,
      });
    }
    markClean(form.value);
    showSuccessMessage(t('common.saveSuccess'));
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
  const initial = createInitialForm();
  form.value = initial;
  markClean(initial);
  internalMode.value = 'add';
  localTagId.value = '';
  submitting.value = false;
  conflict.value = false;
  formRef.value?.clearValidate();
}
</script>

<style scoped lang="scss">
:deep(.el-input-number),
:deep(.el-tree-select) {
  width: 100%;
}
</style>
