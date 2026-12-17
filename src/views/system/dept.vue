<template>
  <page-container
    layout="workspace"
    :title="t('system.dept.title')"
    :description="t('system.dept.description')"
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
          <el-form-item :label="t('system.dept.deptName')">
            <el-input
              v-model="searchForm.deptName"
              clearable
              :placeholder="t('system.dept.deptNamePlaceholder')"
            />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('system.dept.fullName')">
            <el-input
              v-model="searchForm.fullName"
              clearable
              :placeholder="t('system.dept.fullNamePlaceholder')"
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
          <el-table-column
            prop="deptName"
            :label="t('system.dept.deptName')"
            min-width="200"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <button
                type="button"
                class="saber-table-link"
                @click="openDetail(row as DeptEntity, 'view')"
              >
                {{ row.deptName }}
              </button>
            </template>
          </el-table-column>
          <el-table-column
            v-if="website.tenantMode"
            prop="tenantId"
            :label="t('system.common.tenant')"
            min-width="150"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <span class="saber-mono">{{ row.tenantId || '—' }}</span>
            </template>
          </el-table-column>
          <el-table-column
            prop="fullName"
            :label="t('system.dept.fullName')"
            min-width="220"
            show-overflow-tooltip
          />
          <el-table-column prop="sort" :label="t('system.dept.sort')" min-width="100" />
          <el-table-column
            prop="remark"
            :label="t('system.dept.remark')"
            min-width="180"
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
                @view="openDetail(row as DeptEntity, 'view')"
                @edit="openDetail(row as DeptEntity, 'edit')"
                @delete="handleRowDelete(row as DeptEntity)"
                @action="openChild(row as DeptEntity)"
              />
            </template>
          </el-table-column>
        </el-table>
      </list-panel>

      <form-dialog
        v-model="dialogVisible"
        :mode="mode"
        :entity-name="t('system.dept.entityName')"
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
            :title="detailErrorMessage || t('system.dept.loadFailed')"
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
          <field-value :label="t('system.dept.deptName')" :value="form.deptName" />
          <field-value
            v-if="website.tenantMode"
            :label="t('system.common.tenant')"
            :value="form.tenantId"
            mono
          />
          <field-value :label="t('system.dept.fullName')" :value="form.fullName" />
          <field-value :label="t('system.dept.parentDept')" :value="parentDeptLabel" />
          <field-value :label="t('system.dept.sort')" :value="form.sort" mono />
          <field-value
            :label="t('system.dept.remark')"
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
          <form-section :title="t('system.common.basicInfo')" :columns="2">
            <el-form-item :label="t('system.dept.deptName')" prop="deptName">
              <el-input
                v-model="form.deptName"
                maxlength="100"
                :placeholder="t('system.dept.deptNamePlaceholder')"
              />
            </el-form-item>
            <el-form-item :label="t('system.dept.fullName')" prop="fullName">
              <el-input
                v-model="form.fullName"
                maxlength="200"
                :placeholder="t('system.dept.fullNamePlaceholder')"
              />
            </el-form-item>
            <el-form-item :label="t('system.dept.parentDept')" prop="parentId">
              <el-tree-select
                v-model="form.parentId"
                :data="parentOptions"
                :props="parentTreeProps"
                node-key="id"
                check-strictly
                clearable
                filterable
                :disabled="Boolean(parentContext)"
                :placeholder="t('system.dept.parentPlaceholder')"
              />
            </el-form-item>
            <el-form-item :label="t('system.dept.sort')" prop="sort">
              <el-input-number v-model="form.sort" :min="0" controls-position="right" />
            </el-form-item>
          </form-section>
          <form-section :divided="false" :columns="1">
            <el-form-item :label="t('system.dept.remark')" prop="remark">
              <el-input
                v-model="form.remark"
                type="textarea"
                :rows="4"
                maxlength="500"
                show-word-limit
                :placeholder="t('system.dept.remarkPlaceholder')"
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
import { useCrudPermission } from '@/composables/useCrudPermission';
import { useFormDirty } from '@/composables/useFormDirty';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import { useRemoteOptions } from '@/composables/useRemoteOptions';
import { useTableSelection } from '@/composables/useTableSelection';
import { useTreeList } from '@/composables/useTreeList';
import {
  add,
  getDeptTree,
  getFreshDept,
  getList,
  invalidateDeptTreeCache,
  remove,
  update,
  type DeptQuery,
  type DeptRecord,
} from '@/api/system/dept';
import website from '@/config/website';
import { confirmAction, showSuccessMessage, showWarningMessage } from '@/utils/feedback';
import type { CrudMode } from '@/types/crud';
import type { TreeNode } from '@/types/tree';

type DeptEntity = DeptRecord;
type DeptForm = Partial<Omit<DeptEntity, 'children'>>;
type DeptListResponse = Awaited<ReturnType<typeof getList<DeptEntity>>>;

const normalizeParentId = (parentId?: string) =>
  parentId && parentId !== '0' ? String(parentId) : undefined;

const serializeSnapshot = (record: Partial<DeptRecord>) =>
  JSON.stringify({
    id: record.id ?? '',
    parentId: record.parentId && record.parentId !== '0' ? String(record.parentId) : '0',
    deptName: record.deptName ?? '',
    fullName: record.fullName ?? '',
    sort: Number(record.sort ?? 0),
    remark: record.remark ?? '',
  });

const createInitialQuery = (): DeptQuery => ({});
const createInitialForm = (): DeptForm => ({
  deptName: '',
  fullName: '',
  parentId: undefined,
  sort: 0,
  remark: '',
});

const { t } = useI18n();
const searchForm = ref<DeptQuery>(createInitialQuery());
const form = ref<DeptForm>(createInitialForm());
const mode = ref<CrudMode>('add');
const dialogVisible = ref(false);
const submitting = ref(false);
const deleting = ref(false);
const loadedRecordSnapshot = ref('');
const detailTargetId = ref<string>();
const detailErrorMessage = ref('');
const parentContext = ref<{ parentId: string }>();
const formRef = ref<InstanceType<typeof ElForm>>();
const tableRef = ref<TableInstance>();

const formRules = computed<FormRules>(() => ({
  deptName: [{ required: true, message: t('system.dept.deptNamePlaceholder'), trigger: 'blur' }],
  fullName: [{ required: true, message: t('system.dept.fullNamePlaceholder'), trigger: 'blur' }],
  sort: [{ required: true, message: t('system.dept.sortPlaceholder'), trigger: 'change' }],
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
} = useTreeList<DeptEntity, DeptQuery, DeptListResponse>({
  fetcher: query => getList<DeptEntity>(query),
  resolveResponse: response => response.data.data,
  createInitialQuery,
});

const { selectedRows, ids, handleSelectionChange, clearSelection } =
  useTableSelection<DeptEntity>();

const {
  add: canAdd,
  edit: canEdit,
  delete: canDelete,
} = useCrudPermission('dept', {
  list: 'dept:list',
  view: 'dept:list',
  add: 'dept:add',
  edit: 'dept:add',
  delete: 'dept:delete',
});

const detail = useRemoteDetail<DeptRecord, string>(async id => {
  const record = await getFreshDept(id);
  if (!record) {
    detailErrorMessage.value = t('system.dept.notFound');
    throw new Error(detailErrorMessage.value);
  }
  return record;
});

const parentState = useRemoteOptions<DeptRecord>(async () => {
  const response = await getDeptTree();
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

const findDeptName = (rows: DeptRecord[], id?: string): string | undefined => {
  if (!id || id === '0') return undefined;
  for (const row of rows) {
    if (row.id === id) return row.deptName || row.title;
    if (row.children?.length) {
      const found = findDeptName(row.children, id);
      if (found) return found;
    }
  }
  return undefined;
};

const parentDeptLabel = computed(() => {
  const pid = form.value.parentId;
  if (!pid || pid === '0') return undefined;
  const source = parentOptions.value.length > 0 ? parentOptions.value : data.value;
  return findDeptName(source, pid) ?? pid;
});

const currentAndDescendantIds = computed(() => {
  const keys = new Set<string>();
  const targetId = form.value.id;
  if (!targetId) return keys;

  const collect = (rows?: DeptRecord[]) =>
    rows?.forEach(row => {
      keys.add(row.id);
      collect(row.children);
    });
  const find = (rows: DeptRecord[]): DeptRecord | undefined => {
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

const handleSearch = () => {
  void search({
    deptName: searchForm.value.deptName?.trim() || undefined,
    fullName: searchForm.value.fullName?.trim() || undefined,
  });
};

const handleTableExpandChange = (row: DeptEntity, expanded: boolean | DeptEntity[]) => {
  const isExpanded = Array.isArray(expanded) ? expanded.some(item => item.id === row.id) : expanded;
  handleExpandChange(row, isExpanded);
};

const handleReset = () => {
  searchForm.value = createInitialQuery();
  void reset();
};

const handleManualRefresh = () => {
  invalidateDeptTreeCache();
  void refresh();
};

const resetDialogState = () => {
  detail.clear();
  parentState.clear();
  detailTargetId.value = undefined;
  detailErrorMessage.value = '';
  parentContext.value = undefined;
  loadedRecordSnapshot.value = '';
  const initial = createInitialForm();
  form.value = initial;
  markClean(initial);
  formRef.value?.clearValidate();
};

const applyDetailEntity = (entity: DeptRecord) => {
  const detailForm: DeptForm = {
    id: entity.id,
    tenantId: entity.tenantId,
    deptName: entity.deptName,
    fullName: entity.fullName,
    parentId: normalizeParentId(entity.parentId),
    sort: entity.sort,
    remark: entity.remark ?? '',
  };
  form.value = detailForm;
  loadedRecordSnapshot.value = serializeSnapshot(entity);
  markClean(detailForm);
};

const loadDialogData = async (targetId?: string) => {
  detailErrorMessage.value = '';
  if (!targetId) {
    await parentState.load();
    return;
  }
  // getFreshDept 强制拉取一次最新树并刷新参考缓存，parentState 随后命中缓存避免重复请求
  const entity = await detail.load(targetId);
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
  void loadDialogData(detailTargetId.value);
};

const openAdd = () => {
  if (!canAdd.value || deleting.value) return;
  resetDialogState();
  mode.value = 'add';
  dialogVisible.value = true;
  void loadDialogData();
  nextTick(() => formRef.value?.clearValidate());
};

const openChild = (row: DeptEntity) => {
  if (!canAdd.value || deleting.value) return;
  resetDialogState();
  mode.value = 'add';
  parentContext.value = { parentId: row.id };
  const initial = { ...createInitialForm(), parentId: row.id };
  form.value = initial;
  markClean(initial);
  dialogVisible.value = true;
  void loadDialogData();
  nextTick(() => formRef.value?.clearValidate());
};

const openDetail = async (row: DeptEntity, dialogMode: 'edit' | 'view') => {
  if (dialogMode === 'edit' && (!canEdit.value || deleting.value)) return;
  resetDialogState();
  detailTargetId.value = row.id;
  mode.value = dialogMode;
  dialogVisible.value = true;
  await loadDialogData(row.id);
};

const handleViewEdit = async () => {
  if (!canEdit.value || !detailTargetId.value || deleting.value) return;
  await loadDialogData(detailTargetId.value);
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
    showWarningMessage(t('system.dept.parentSelfOrChild'));
    return;
  }

  const valid = await formRef.value.validate().catch(() => false);
  if (!valid) return;

  submitting.value = true;
  try {
    if (mode.value === 'edit' && detailTargetId.value) {
      const current = await getFreshDept(detailTargetId.value);
      if (!current || serializeSnapshot(current) !== loadedRecordSnapshot.value) {
        showWarningMessage(t('system.dept.staleRecord'));
        return;
      }
    }

    const payload: DeptForm = {
      ...form.value,
      parentId: parentContext.value ? parentContext.value.parentId : form.value.parentId,
    };
    delete payload.tenantId;
    const submit = mode.value === 'add' ? add : update;
    await submit(payload);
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
    // 用户取消或接口失败时保留当前列表与选中状态。
  } finally {
    deleting.value = false;
  }
};

const handleRowDelete = (row: DeptEntity) => void confirmDelete(row.id, row.deptName);
const handleBatchDelete = () => {
  if (selectedRows.value.length === 0) {
    showWarningMessage(t('system.common.selectAtLeastOne'));
    return;
  }
  void confirmDelete(ids.value);
};

onMounted(() => {
  void load();
});
</script>

<style scoped lang="scss">
.tree-management-page {
  min-width: 0;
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
