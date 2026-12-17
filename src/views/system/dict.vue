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
          <el-form-item :label="t('system.dict.code')" prop="code">
            <el-input
              v-model="searchForm.code"
              clearable
              :placeholder="t('system.dict.codePlaceholder')"
            />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('system.dict.nameSearch')" prop="dictValue">
            <el-input
              v-model="searchForm.dictValue"
              clearable
              :placeholder="t('system.dict.nameSearchPlaceholder')"
            />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('system.dict.remark')" prop="remark">
            <el-input
              v-model="searchForm.remark"
              clearable
              :placeholder="t('system.dict.remarkPlaceholder')"
            />
          </el-form-item>
        </el-col>
      </search-panel>

      <list-panel
        :selected-count="selectedRows.length"
        :failed="failed"
        :loading="loading"
        @clear-selection="clearTableSelection"
        @retry="refresh"
      >
        <template v-if="canAdd" #actions>
          <el-button type="primary" :icon="Plus" @click="openAdd">
            {{ t('common.add') }}
          </el-button>
        </template>
        <template #tools>
          <el-button
            :icon="isAllExpanded ? Fold : Expand"
            :disabled="loading || !data.length"
            @click="toggleExpandAll"
          >
            {{ isAllExpanded ? t('system.common.collapseAll') : t('system.common.expandAll') }}
          </el-button>
          <el-tooltip :content="t('common.refresh')" placement="top">
            <el-button
              circle
              :icon="Refresh"
              :loading="loading"
              :aria-label="t('common.refresh')"
              @click="handleManualRefresh"
            />
          </el-tooltip>
        </template>
        <template v-if="canDelete" #selection>
          <div class="tree-selection-bar">
            <div class="tree-selection-bar__meta">
              <template v-if="selectedRows.length > 0">
                <span class="tree-selection-bar__count saber-mono">
                  {{ t('system.common.selectedCount', { count: selectedRows.length }) }}
                </span>
                <el-button type="primary" link @click="clearTableSelection">
                  {{ t('common.listPanel.clearSelection') }}
                </el-button>
              </template>
              <span v-else class="tree-selection-bar__hint">
                {{ t('system.common.noSelectionHint') }}
              </span>
            </div>
            <el-tooltip
              v-if="selectedRows.length === 0"
              :content="t('system.common.selectAtLeastOne')"
              placement="top"
            >
              <span class="tree-selection-bar__tooltip-wrap">
                <el-button size="small" type="danger" plain :icon="Delete" disabled>
                  {{ t('system.common.batchDelete') }}
                </el-button>
              </span>
            </el-tooltip>
            <el-button
              v-else
              size="small"
              type="danger"
              plain
              :icon="Delete"
              :loading="deleting"
              @click="handleBatchDelete"
            >
              {{ t('system.common.batchDelete') }}
            </el-button>
          </div>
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
          <el-table-column :label="t('system.dict.code')" min-width="180">
            <template #default="{ row }">
              <copy-chip :value="row.code" :label="t('system.dict.code')" plain mono />
            </template>
          </el-table-column>
          <el-table-column :label="t('system.dict.nodeType')" min-width="110">
            <template #default="{ row }">
              <status-tag
                variant="category"
                :label="
                  isRootNode(row.parentId)
                    ? t('system.dict.typeCategory')
                    : t('system.dict.typeItem')
                "
              />
            </template>
          </el-table-column>
          <el-table-column
            prop="dictValue"
            :label="t('system.dict.dictValue')"
            min-width="170"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <button
                type="button"
                class="saber-table-link"
                @click="openDetail(row as DictEntity, 'view')"
              >
                {{ row.dictValue }}
              </button>
            </template>
          </el-table-column>
          <el-table-column
            prop="dictValueEn"
            :label="t('system.dict.dictValueEn')"
            min-width="170"
            show-overflow-tooltip
          />
          <el-table-column :label="t('system.dict.dictKey')" min-width="110">
            <template #default="{ row }">
              <span class="saber-mono">{{ row.dictKey ?? '—' }}</span>
            </template>
          </el-table-column>
          <el-table-column prop="sort" :label="t('system.dict.sort')" min-width="96" />
          <el-table-column
            prop="remark"
            :label="t('system.dict.remark')"
            min-width="170"
            show-overflow-tooltip
          />
          <el-table-column :label="t('common.actions')" fixed="right" width="88" align="center">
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
        :failed="dialogLoadFailed"
        :dirty="dirty"
        :can-edit="canEdit"
        destroy-on-close
        @edit="handleViewEdit"
        @confirm="handleSubmit"
        @cancel="handleDialogCancel"
        @retry="retryDialogLoad"
      >
        <template #failed="{ retry }">
          <el-result
            status="error"
            :title="detailErrorMessage || t('system.dict.loadFailed')"
            :sub-title="t('system.common.loadFailedHint')"
          >
            <template #extra>
              <el-button type="primary" :disabled="formLoading" @click="retry">
                {{ t('common.reload') }}
              </el-button>
            </template>
          </el-result>
        </template>

        <detail-section v-if="mode === 'view'" :title="t('system.common.basicInfo')" :columns="2">
          <field-value :label="t('system.dict.nodeType')" :value="form.parentId">
            <status-tag
              variant="category"
              :label="
                !hasParentSelected ? t('system.dict.typeCategory') : t('system.dict.typeItem')
              "
            />
          </field-value>
          <field-value :label="t('system.dict.code')" :value="form.code" mono copyable />
          <field-value :label="t('system.dict.dictValue')" :value="form.dictValue" />
          <field-value :label="t('system.dict.dictValueEn')" :value="form.dictValueEn" />
          <field-value :label="t('system.dict.parentDict')" :value="parentDictLabel" />
          <field-value :label="t('system.dict.dictKey')" :value="form.dictKey" mono copyable />
          <field-value :label="t('system.dict.sort')" :value="form.sort" mono />
          <field-value
            :label="t('system.dict.remark')"
            :value="form.remark"
            span="full"
            multiline
          />
        </detail-section>

        <el-form
          v-else
          ref="formRef"
          :model="form"
          :rules="formRules"
          :disabled="formLoading || dialogLoadFailed"
          label-width="auto"
        >
          <inline-hint
            v-if="!hasParentSelected"
            class="dict-dialog__hint"
            :text="t('system.dict.dictKeyRootHint')"
          />
          <form-section :title="t('system.common.basicInfo')" :columns="2">
            <el-form-item :label="t('system.dict.code')" prop="code">
              <el-input
                v-model="form.code"
                :disabled="Boolean(parentContext)"
                maxlength="100"
                :placeholder="t('system.dict.codePlaceholder')"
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
            <el-form-item :label="t('system.dict.sort')" prop="sort">
              <el-input-number v-model="form.sort" :min="0" controls-position="right" />
            </el-form-item>
          </form-section>
          <form-section :divided="false" :columns="1">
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
          </form-section>
        </el-form>
      </form-dialog>
    </div>
  </page-container>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Delete, Expand, Fold, Plus, Refresh } from '@element-plus/icons-vue';
import { ElForm, type FormRules, type TableInstance } from 'element-plus';
import PageContainer from '@/components/page-container/main.vue';
import SearchPanel from '@/components/search-panel/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import RowActions from '@/components/row-actions/main.vue';
import FormDialog from '@/components/form-dialog/main.vue';
import FormSection from '@/components/form-section/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import CopyChip from '@/components/copy-chip/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { confirmAction, showSuccessMessage, showWarningMessage } from '@/utils/feedback';
import { useCrudPermission } from '@/composables/useCrudPermission';
import { useFormDirty } from '@/composables/useFormDirty';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import { useRemoteOptions } from '@/composables/useRemoteOptions';
import { useTableSelection } from '@/composables/useTableSelection';
import { useTreeList } from '@/composables/useTreeList';
import {
  add,
  getDictTree,
  getFreshDict,
  getList,
  invalidateDictRecordsCache,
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

const isRootNode = (parentId?: string) => !parentId || parentId === '0';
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

const {
  data,
  loading,
  failed,
  expandedRowKeys,
  isAllExpanded,
  load,
  search,
  reset,
  refresh,
  handleExpandChange,
  toggleExpandAll,
} = useTreeList<DictEntity, DictQuery, DictListResponse>({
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
  // 弹窗同时需要完整父级树，按 id 拉取全量并刷新参考缓存，由后续 parentState 直接复用
  const record = await getFreshDict(target.id);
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

const { dirty, markClean } = useFormDirty(form, {
  enabled: () =>
    dialogVisible.value && mode.value !== 'view' && !formLoading.value && !dialogLoadFailed.value,
});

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

const parentDictLabel = computed(() => {
  const pid = normalizeParentId(form.value.parentId);
  if (!pid) return undefined;
  const source = parentOptions.value.length > 0 ? parentOptions.value : data.value;
  return findNodeById(source, pid)?.dictValue ?? pid;
});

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

const handleManualRefresh = () => {
  invalidateDictRecordsCache();
  void refresh();
};

const resetDialogState = () => {
  detail.clear();
  parentState.clear();
  detailTarget.value = undefined;
  detailErrorMessage.value = '';
  parentContext.value = undefined;
  loadedRecordSnapshot.value = '';
  const initial = createInitialForm();
  form.value = initial;
  markClean(initial);
  formRef.value?.clearValidate();
};

const applyDetailEntity = (entity: DictRecord) => {
  const detailForm: DictForm = {
    id: entity.id,
    code: entity.code,
    dictValue: entity.dictValue,
    dictValueEn: entity.dictValueEn ?? '',
    parentId: normalizeParentId(entity.parentId),
    dictKey: String(entity.dictKey ?? ''),
    sort: entity.sort,
    remark: entity.remark ?? '',
  };
  form.value = detailForm;
  loadedRecordSnapshot.value = serializeSnapshot(entity);
  markClean(detailForm);
};

const loadDialogData = async (target?: { id: string; code?: string }) => {
  detailErrorMessage.value = '';
  if (!target) {
    await parentState.load();
    return;
  }
  const entity = await detail.load(target);
  if (!dialogVisible.value) return;
  if (entity) {
    await parentState.load();
    if (!dialogVisible.value) return;
  }
  if (entity && !parentOptionsFailed.value) {
    applyDetailEntity(entity);
  } else {
    const initial = createInitialForm();
    form.value = initial;
    markClean(initial);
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
  dialogVisible.value = true;
  void loadDialogData();
  nextTick(() => formRef.value?.clearValidate());
};

const openChild = (row: DictEntity) => {
  if (!canAdd.value || deleting.value) return;
  resetDialogState();
  mode.value = 'add';
  parentContext.value = { parentId: row.id, code: row.code ?? '' };
  const initial: DictForm = {
    ...createInitialForm(),
    parentId: row.id,
    code: row.code ?? '',
    dictKey: '',
  };
  form.value = initial;
  markClean(initial);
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
  dialogVisible.value = true;
  await loadDialogData(target);
};

const handleViewEdit = async () => {
  if (!canEdit.value || !detailTarget.value || deleting.value) return;
  await loadDialogData(detailTarget.value);
  if (dialogLoadFailed.value || !dialogVisible.value) return;
  mode.value = 'edit';
  markClean(form.value);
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
    showWarningMessage(t('system.dict.parentSelfOrChild'));
    return;
  }

  const valid = await formRef.value.validate().catch(() => false);
  if (!valid) return;

  submitting.value = true;
  try {
    if (mode.value === 'edit' && detailTarget.value) {
      const current = await getFreshDict(detailTarget.value.id, detailTarget.value.code);
      if (!current || serializeSnapshot(current) !== loadedRecordSnapshot.value) {
        showWarningMessage(t('system.dict.staleRecord'));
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

    markClean(form.value);
    dialogVisible.value = false;
    resetDialogState();
    clearTableSelection();
    await refresh();
    showSuccessMessage(t('system.common.operationSuccess'));
  } catch {
    // Axios 已处理接口错误，保留当前输入供重试。
  } finally {
    submitting.value = false;
  }
};

const confirmDelete = async (deleteIds: string, targetName?: string) => {
  if (!canDelete.value || deleting.value || submitting.value || !deleteIds) return;
  deleting.value = true;
  try {
    const message = targetName
      ? t('system.common.confirmDeleteTreeNode', { name: targetName })
      : t('system.common.confirmBatchDeleteTree', { count: selectedRows.value.length });
    const confirmed = await confirmAction({
      title: targetName
        ? t('system.common.deleteConfirmTitle')
        : t('system.common.batchDeleteConfirmTitle'),
      message,
      type: 'warning',
      danger: true,
      confirmText: t('common.delete'),
    });
    if (!confirmed || !canDelete.value) return;
    await remove(deleteIds);
    clearTableSelection();
    await refresh();
    showSuccessMessage(t('system.common.operationSuccess'));
  } catch {
    // 用户取消或接口失败时保持当前列表与选中状态。
  } finally {
    deleting.value = false;
  }
};

const handleRowDelete = (row: DictEntity) => void confirmDelete(row.id, row.dictValue || row.code);
const handleBatchDelete = () => {
  if (selectedRows.value.length === 0) {
    showWarningMessage(t('system.common.selectAtLeastOne'));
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

.dict-dialog__hint {
  display: flex;
  margin-bottom: var(--saber-space-4);
}

.tree-selection-bar {
  display: flex;
  flex: 1 1 auto;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  width: 100%;
}

.tree-selection-bar__meta {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
}

.tree-selection-bar__count {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
}

.tree-selection-bar__hint {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
}

.tree-selection-bar__tooltip-wrap {
  display: inline-flex;
}

:deep(.el-input-number),
:deep(.el-tree-select) {
  width: 100%;
}
</style>
