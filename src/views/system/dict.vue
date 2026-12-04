<template>
  <page-container
    layout="workspace"
    :title="t('system.dict.title')"
    :description="t('system.dict.description')"
    :show-breadcrumb="false"
  >
    <div class="tree-management-page">
      <search-panel
        :model="searchForm"
        :loading="loading"
        @search="handleSearch"
        @reset="handleReset"
      >
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('system.dict.code')">
            <el-input
              v-model="searchForm.code"
              clearable
              :placeholder="t('system.dict.codePlaceholder')"
            />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('system.dict.nameSearch')">
            <el-input
              v-model="searchForm.dictValue"
              clearable
              :placeholder="t('system.dict.nameSearchPlaceholder')"
            />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('system.dict.remark')">
            <el-input
              v-model="searchForm.remark"
              clearable
              :placeholder="t('system.dict.remarkPlaceholder')"
            />
          </el-form-item>
        </el-col>
      </search-panel>

      <list-panel :title="t('system.dict.listTitle')">
        <template #actions>
          <el-button v-if="canAdd" type="primary" :icon="Plus" @click="openAdd">
            {{ t('common.add') }}
          </el-button>
          <el-button
            v-if="canDelete"
            type="danger"
            plain
            :icon="Delete"
            :loading="deleting"
            @click="handleBatchDelete"
          >
            {{ t('common.delete') }}
          </el-button>
        </template>
        <template #tools>
          <el-tooltip :content="t('common.refresh')" placement="top">
            <el-button
              circle
              :icon="Refresh"
              :loading="loading"
              :aria-label="t('common.refresh')"
              @click="refresh"
            />
          </el-tooltip>
        </template>

        <el-table
          ref="tableRef"
          v-loading="loading"
          :data="data"
          row-key="id"
          :expand-row-keys="tableExpandedRowKeys"
          :tree-props="{ children: 'children' }"
          @expand-change="handleTableExpandChange"
          @selection-change="handleSelectionChange"
        >
          <el-table-column type="selection" width="48" />
          <el-table-column type="index" label="#" width="60" align="center" />
          <el-table-column
            prop="code"
            :label="t('system.dict.code')"
            min-width="180"
            show-overflow-tooltip
          />
          <el-table-column
            prop="dictValue"
            :label="t('system.dict.dictValue')"
            min-width="180"
            show-overflow-tooltip
          />
          <el-table-column
            prop="dictValueEn"
            :label="t('system.dict.dictValueEn')"
            min-width="180"
            show-overflow-tooltip
          />
          <el-table-column prop="dictKey" :label="t('system.dict.dictKey')" min-width="120" />
          <el-table-column prop="sort" :label="t('system.dict.sort')" min-width="110" />
          <el-table-column
            prop="remark"
            :label="t('system.dict.remark')"
            min-width="180"
            show-overflow-tooltip
          />
          <el-table-column :label="t('common.actions')" fixed="right" width="195" align="center">
            <template #default="{ row }">
              <row-actions
                :show-view="true"
                :show-edit="canEdit"
                :show-delete="canDelete"
                :disabled="deleting"
                :actions="
                  canAdd ? [{ key: 'add-child', label: t('system.common.addChild'), icon: Plus }] : []
                "
                @view="openDetail(row as DictEntity, 'view')"
                @edit="openDetail(row as DictEntity, 'edit')"
                @delete="handleRowDelete(row as DictEntity)"
                @action="openChild(row as DictEntity)"
              />
            </template>
          </el-table-column>
        </el-table>
      </list-panel>

      <form-dialog
        v-model="dialogVisible"
        :mode="mode"
        :entity-name="t('system.dict.entityName')"
        :submitting="submitting"
        :loading="formLoading"
        :confirm-disabled="dialogLoadFailed"
        :dirty="dirty"
        :can-edit="canEdit"
        destroy-on-close
        @edit="handleViewEdit"
        @confirm="handleSubmit"
        @cancel="handleDialogCancel"
      >
        <el-alert
          v-if="dialogLoadFailed"
          class="dialog-error-alert"
          type="error"
          :closable="false"
          show-icon
        >
          <template #title>
            <div class="dialog-error-alert__content">
              <span>{{ detailErrorMessage || t('system.dict.loadFailed') }}</span>
              <el-button type="primary" link :disabled="formLoading" @click="retryDialogLoad">
                {{ t('common.reload') }}
              </el-button>
            </div>
          </template>
        </el-alert>
        <el-form
          ref="formRef"
          :model="form"
          :rules="formRules"
          :disabled="mode === 'view' || formLoading || dialogLoadFailed"
          label-width="auto"
        >
          <el-form-item :label="t('system.dict.code')" prop="code">
            <el-input
              v-model="form.code"
              :disabled="Boolean(parentContext)"
              maxlength="100"
              :placeholder="t('system.dict.codePlaceholder')"
            />
          </el-form-item>
          <el-form-item :label="t('system.dict.dictValue')" prop="dictValue">
            <el-input
              v-model="form.dictValue"
              maxlength="100"
              :placeholder="t('system.dict.dictValuePlaceholder')"
            />
          </el-form-item>
          <el-form-item :label="t('system.dict.dictValueEn')" prop="dictValueEn">
            <el-input
              v-model="form.dictValueEn"
              maxlength="255"
              :placeholder="t('system.dict.dictValueEnPlaceholder')"
            />
          </el-form-item>
          <el-form-item :label="t('system.dict.parentDict')" prop="parentId">
            <el-tree-select
              v-model="form.parentId"
              :data="parentOptions"
              :props="parentTreeProps"
              node-key="id"
              check-strictly
              clearable
              filterable
              :disabled="Boolean(parentContext)"
              :placeholder="t('system.dict.parentPlaceholder')"
              @change="handleParentChange"
            />
          </el-form-item>
          <el-row :gutter="24">
            <el-col :xs="24" :sm="12">
              <el-form-item :label="t('system.dict.dictKey')" prop="dictKey">
                <el-input
                  v-model="form.dictKey"
                  maxlength="100"
                  :placeholder="
                    hasParentSelected
                      ? t('system.dict.dictKeyChildPlaceholder')
                      : t('system.dict.dictKeyRootPlaceholder')
                  "
                />
              </el-form-item>
            </el-col>
            <el-col :xs="24" :sm="12">
              <el-form-item :label="t('system.dict.sort')" prop="sort">
                <el-input-number v-model="form.sort" :min="0" controls-position="right" />
              </el-form-item>
            </el-col>
          </el-row>
          <el-form-item :label="t('system.dict.remark')" prop="remark">
            <el-input
              v-model="form.remark"
              type="textarea"
              :rows="4"
              maxlength="500"
              show-word-limit
              :placeholder="t('system.dict.remarkPlaceholder')"
            />
          </el-form-item>
        </el-form>
      </form-dialog>
    </div>
  </page-container>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Delete, Plus, Refresh } from '@element-plus/icons-vue';
import { ElForm, ElMessage, ElMessageBox, type FormRules, type TableInstance } from 'element-plus';
import PageContainer from '@/components/page-container/main.vue';
import SearchPanel from '@/components/search-panel/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import RowActions from '@/components/row-actions/main.vue';
import FormDialog from '@/components/form-dialog/main.vue';
import { useCrudPermission } from '@/composables/useCrudPermission';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import { useRemoteOptions } from '@/composables/useRemoteOptions';
import { useTableSelection } from '@/composables/useTableSelection';
import { useTreeList } from '@/composables/useTreeList';
import {
  add,
  getDictTree,
  getFreshDict,
  getList,
  remove,
  update,
  type DictQuery,
  type DictRecord,
} from '@/api/system/dict';
import type { CrudMode } from '@/types/crud';
import type { TreeNode } from '@/types/tree';

type DictEntity = DictRecord;
type DictForm = Partial<Omit<DictEntity, 'children'>>;
type DictListResponse = Awaited<ReturnType<typeof getList<DictEntity>>>;

const normalizeParentId = (parentId?: string) =>
  parentId && parentId !== '0' ? String(parentId) : undefined;

const serializeSnapshot = (record: Partial<DictRecord>) =>
  JSON.stringify({
    id: record.id ?? '',
    parentId: record.parentId && record.parentId !== '0' ? String(record.parentId) : '0',
    code: record.code ?? '',
    dictKey: String(record.dictKey ?? ''),
    dictValue: record.dictValue ?? '',
    dictValueEn: record.dictValueEn ?? '',
    sort: Number(record.sort ?? 0),
    remark: record.remark ?? '',
  });

const createInitialQuery = (): DictQuery => ({});
const createInitialForm = (): DictForm => ({
  code: '',
  dictValue: '',
  dictValueEn: '',
  parentId: undefined,
  dictKey: '-1',
  sort: 0,
  remark: '',
});

const { t } = useI18n();
const searchForm = ref<DictQuery>(createInitialQuery());
const form = ref<DictForm>(createInitialForm());
const mode = ref<CrudMode>('add');
const dialogVisible = ref(false);
const submitting = ref(false);
const deleting = ref(false);
const dirty = ref(false);
const initialFormSnapshot = ref('');
const loadedRecordSnapshot = ref('');
const detailTarget = ref<{ id: string; code?: string }>();
const detailErrorMessage = ref('');
const parentContext = ref<{ parentId: string; code: string }>();
const formRef = ref<InstanceType<typeof ElForm>>();
const tableRef = ref<TableInstance>();

const hasParentSelected = computed(() =>
  Boolean(parentContext.value?.parentId || normalizeParentId(form.value.parentId))
);

const validateDictKey = (
  _rule: object,
  value: string | number | undefined,
  callback: (error?: Error) => void
) => {
  const normalized = value !== undefined && value !== null ? String(value).trim() : '';
  if (hasParentSelected.value && normalized === '') {
    callback(new Error(t('system.dict.dictKeyRequired')));
    return;
  }
  callback();
};

const formRules = computed<FormRules>(() => ({
  code: [{ required: true, message: t('system.dict.codePlaceholder'), trigger: 'blur' }],
  dictValue: [{ required: true, message: t('system.dict.dictValuePlaceholder'), trigger: 'blur' }],
  dictKey: [{ validator: validateDictKey, trigger: 'blur' }],
  sort: [{ required: true, message: t('system.dict.sortPlaceholder'), trigger: 'change' }],
}));

const { data, loading, expandedRowKeys, load, search, reset, refresh, handleExpandChange } =
  useTreeList<DictEntity, DictQuery, DictListResponse>({
    fetcher: query => getList<DictEntity>(query),
    resolveResponse: response => response.data.data,
    createInitialQuery,
  });

const { selectedRows, ids, handleSelectionChange, clearSelection } =
  useTableSelection<DictEntity>();

const {
  add: canAdd,
  edit: canEdit,
  delete: canDelete,
} = useCrudPermission('dict', {
  add: 'dict:add',
  edit: 'dict:add',
  delete: 'dict:delete',
});

const detail = useRemoteDetail<DictRecord, { id: string; code?: string }>(async target => {
  const record = await getFreshDict(target.id, target.code);
  if (!record) {
    detailErrorMessage.value = t('system.dict.notFound');
    throw new Error(detailErrorMessage.value);
  }
  return record;
});

const parentState = useRemoteOptions<DictRecord>(async () => {
  const response = await getDictTree();
  return response.data.data;
});

const {
  options: parentOptions,
  loading: parentOptionsLoading,
  failed: parentOptionsFailed,
} = parentState;
const { loading: detailLoading, failed: detailFailed } = detail;

const formLoading = computed(() => detailLoading.value || parentOptionsLoading.value);
const dialogLoadFailed = computed(() => detailFailed.value || parentOptionsFailed.value);
const tableExpandedRowKeys = computed(() => expandedRowKeys.value.map(String));

const currentAndDescendantIds = computed(() => {
  const keys = new Set<string>();
  const targetId = form.value.id;
  if (!targetId) return keys;

  const collect = (rows?: DictRecord[]) =>
    rows?.forEach(row => {
      keys.add(row.id);
      collect(row.children);
    });
  const find = (rows: DictRecord[]): DictRecord | undefined => {
    for (const row of rows) {
      if (row.id === targetId) return row;
      const child = find(row.children ?? []);
      if (child) return child;
    }
  };
  const treeSource = parentOptions.value.length > 0 ? parentOptions.value : data.value;
  collect(find(treeSource)?.children);
  keys.add(targetId);
  return keys;
});

const parentTreeProps = computed(() => ({
  children: 'children',
  label: 'title',
  disabled: (node: TreeNode) => currentAndDescendantIds.value.has(String(node.id)),
}));

const clearTableSelection = () => {
  clearSelection();
  tableRef.value?.clearSelection();
};

watch(data, clearTableSelection, { flush: 'post' });
watch(
  form,
  value => {
    dirty.value =
      dialogVisible.value &&
      mode.value !== 'view' &&
      !dialogLoadFailed.value &&
      JSON.stringify(value) !== initialFormSnapshot.value;
  },
  { deep: true }
);

const findNodeById = (rows: DictRecord[], id?: string): DictRecord | undefined => {
  if (!id) return undefined;
  for (const row of rows) {
    if (row.id === id) return row;
    if (row.children?.length) {
      const found = findNodeById(row.children, id);
      if (found) return found;
    }
  }
  return undefined;
};

const handleParentChange = (nextParentId?: string) => {
  if (!nextParentId) {
    if (mode.value === 'add' && !form.value.dictKey) {
      form.value.dictKey = '-1';
    }
    return;
  }
  if (mode.value === 'add' && form.value.dictKey === '-1') {
    form.value.dictKey = '';
  }
  const parentNode = findNodeById(parentOptions.value, nextParentId);
  if (parentNode && !form.value.code) {
    form.value.code = parentNode.code;
  }
};

const handleSearch = () => {
  void search({
    code: searchForm.value.code?.trim() || undefined,
    dictValue: searchForm.value.dictValue?.trim() || undefined,
    remark: searchForm.value.remark?.trim() || undefined,
  });
};

const handleTableExpandChange = (row: DictEntity, expanded: boolean | DictEntity[]) => {
  const isExpanded = Array.isArray(expanded) ? expanded.some(item => item.id === row.id) : expanded;
  handleExpandChange(row, isExpanded);
};

const handleReset = () => {
  searchForm.value = createInitialQuery();
  void reset();
};

const resetDialogState = () => {
  detail.clear();
  parentState.clear();
  detailTarget.value = undefined;
  detailErrorMessage.value = '';
  parentContext.value = undefined;
  dirty.value = false;
  initialFormSnapshot.value = '';
  loadedRecordSnapshot.value = '';
  formRef.value?.clearValidate();
};

const applyDetailEntity = (entity: DictRecord) => {
  form.value = {
    id: entity.id,
    code: entity.code,
    dictValue: entity.dictValue,
    dictValueEn: entity.dictValueEn ?? '',
    parentId: normalizeParentId(entity.parentId),
    dictKey: String(entity.dictKey ?? ''),
    sort: entity.sort,
    remark: entity.remark ?? '',
  };
  initialFormSnapshot.value = JSON.stringify(form.value);
  loadedRecordSnapshot.value = serializeSnapshot(entity);
  dirty.value = false;
};

const loadDialogData = async (target?: { id: string; code?: string }) => {
  detailErrorMessage.value = '';
  if (!target) {
    await parentState.load();
    return;
  }
  const [, entity] = await Promise.all([parentState.load(), detail.load(target)]);
  if (!dialogVisible.value) return;
  if (entity && !parentOptionsFailed.value) {
    applyDetailEntity(entity);
  } else {
    form.value = createInitialForm();
  }
  await nextTick();
  formRef.value?.clearValidate();
};

const retryDialogLoad = () => {
  void loadDialogData(detailTarget.value);
};

const openAdd = () => {
  if (!canAdd.value || deleting.value) return;
  resetDialogState();
  mode.value = 'add';
  form.value = createInitialForm();
  initialFormSnapshot.value = JSON.stringify(form.value);
  dialogVisible.value = true;
  void loadDialogData();
  nextTick(() => formRef.value?.clearValidate());
};

const openChild = (row: DictEntity) => {
  if (!canAdd.value || deleting.value) return;
  resetDialogState();
  mode.value = 'add';
  parentContext.value = { parentId: row.id, code: row.code ?? '' };
  form.value = {
    ...createInitialForm(),
    parentId: row.id,
    code: row.code ?? '',
    dictKey: '',
  };
  initialFormSnapshot.value = JSON.stringify(form.value);
  dialogVisible.value = true;
  void loadDialogData();
  nextTick(() => formRef.value?.clearValidate());
};

const openDetail = async (row: DictEntity, dialogMode: 'edit' | 'view') => {
  if (dialogMode === 'edit' && (!canEdit.value || deleting.value)) return;
  resetDialogState();
  const target = { id: row.id, code: row.code };
  detailTarget.value = target;
  mode.value = dialogMode;
  form.value = createInitialForm();
  initialFormSnapshot.value = JSON.stringify(form.value);
  dialogVisible.value = true;
  await loadDialogData(target);
};

const handleViewEdit = async () => {
  if (!canEdit.value || !detailTarget.value || deleting.value) return;
  await loadDialogData(detailTarget.value);
  if (dialogLoadFailed.value || !dialogVisible.value) return;
  mode.value = 'edit';
  initialFormSnapshot.value = JSON.stringify(form.value);
  dirty.value = false;
  nextTick(() => formRef.value?.clearValidate());
};

const handleDialogCancel = () => resetDialogState();

const handleSubmit = async () => {
  if (
    !formRef.value ||
    submitting.value ||
    deleting.value ||
    formLoading.value ||
    dialogLoadFailed.value ||
    mode.value === 'view'
  ) {
    return;
  }
  if (mode.value === 'add' ? !canAdd.value : !canEdit.value) return;
  if (
    mode.value === 'edit' &&
    form.value.parentId &&
    currentAndDescendantIds.value.has(String(form.value.parentId))
  ) {
    ElMessage.warning(t('system.dict.parentSelfOrChild'));
    return;
  }

  const valid = await formRef.value.validate().catch(() => false);
  if (!valid) return;

  submitting.value = true;
  try {
    if (mode.value === 'edit' && detailTarget.value) {
      const current = await getFreshDict(detailTarget.value.id, detailTarget.value.code);
      if (!current || serializeSnapshot(current) !== loadedRecordSnapshot.value) {
        ElMessage.warning(t('system.dict.staleRecord'));
        return;
      }
    }

    const effectiveParentId = parentContext.value
      ? parentContext.value.parentId
      : normalizeParentId(form.value.parentId);
    const rawDictKey =
      form.value.dictKey !== undefined && form.value.dictKey !== null
        ? String(form.value.dictKey).trim()
        : '';
    const payload: DictForm = {
      ...form.value,
      code: parentContext.value ? parentContext.value.code : form.value.code,
      parentId: effectiveParentId ?? '0',
      dictKey: !effectiveParentId && rawDictKey === '' ? '-1' : rawDictKey,
    };

    const previousCode = detailTarget.value?.code;
    if (mode.value === 'add') await add(payload);
    else await update(payload, previousCode);

    dirty.value = false;
    dialogVisible.value = false;
    resetDialogState();
    clearTableSelection();
    await refresh();
    ElMessage.success(t('system.common.operationSuccess'));
  } catch {
    // Axios 已处理接口错误，保留当前输入供重试。
  } finally {
    submitting.value = false;
  }
};

const confirmDelete = async (deleteIds: string) => {
  if (!canDelete.value || deleting.value || submitting.value || !deleteIds) return;
  deleting.value = true;
  try {
    await ElMessageBox.confirm(t('system.common.confirmDelete'), {
      confirmButtonText: t('common.confirm'),
      cancelButtonText: t('common.cancel'),
      type: 'warning',
    });
    if (!canDelete.value) return;
    await remove(deleteIds);
    clearTableSelection();
    await refresh();
    ElMessage.success(t('system.common.operationSuccess'));
  } catch {
    // 用户取消或接口失败时保持当前列表与选中状态。
  } finally {
    deleting.value = false;
  }
};

const handleRowDelete = (row: DictEntity) => void confirmDelete(row.id);
const handleBatchDelete = () => {
  if (selectedRows.value.length === 0) {
    ElMessage.warning(t('system.common.selectAtLeastOne'));
    return;
  }
  void confirmDelete(ids.value);
};

onMounted(() => void load());
</script>

<style scoped lang="scss">
.tree-management-page {
  min-width: 0;
}

.dialog-error-alert {
  margin-bottom: var(--saber-space-4);
}

.dialog-error-alert__content {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
}

:deep(.el-input-number),
:deep(.el-tree-select) {
  width: 100%;
}
</style>
