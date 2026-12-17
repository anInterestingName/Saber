<template>
  <page-container
    layout="workspace"
    :title="t('system.menu.title')"
    :description="t('system.menu.description')"
    :show-breadcrumb="false"
  >
    <template v-if="!globalAdmin" #status>
      <el-tooltip :content="t('system.menu.readonlyAlert')" placement="bottom">
        <status-tag tone="neutral" :label="t('common.readOnly')" />
      </el-tooltip>
    </template>

    <div class="tree-management-page">

      <search-panel
        :model="searchForm"
        :loading="loading"
        @search="handleSearch"
        @reset="handleReset"
      >
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('system.menu.menuName')">
            <el-input
              v-model="searchForm.name"
              clearable
              :placeholder="t('system.menu.menuNamePlaceholder')"
            />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('system.menu.menuCode')">
            <el-input
              v-model="searchForm.code"
              clearable
              :placeholder="t('system.menu.menuCodePlaceholder')"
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
              @click="refresh"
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
            prop="name"
            :label="t('system.menu.menuName')"
            min-width="200"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <button
                v-if="canView"
                type="button"
                class="saber-table-link"
                @click="openDetail(row as MenuEntity, 'view')"
              >
                {{ row.name }}
              </button>
              <span v-else>{{ row.name }}</span>
            </template>
          </el-table-column>
          <el-table-column prop="icon" :label="t('system.menu.icon')" width="72" align="center">
            <template #default="{ row }"><i :class="row.icon" /></template>
          </el-table-column>
          <el-table-column :label="t('system.menu.category')" min-width="100">
            <template #default="{ row }">
              <status-tag
                variant="category"
                :label="
                  row.category === 2 ? t('system.menu.categoryButton') : t('system.menu.categoryMenu')
                "
              />
            </template>
          </el-table-column>
          <el-table-column :label="t('system.menu.menuCode')" min-width="160">
            <template #default="{ row }">
              <copy-chip :value="row.code" :label="t('system.menu.menuCode')" plain mono />
            </template>
          </el-table-column>
          <el-table-column
            prop="path"
            :label="t('system.menu.routePath')"
            min-width="190"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <span class="saber-mono">{{ row.path || '—' }}</span>
            </template>
          </el-table-column>
          <el-table-column
            prop="component"
            :label="t('system.menu.component')"
            min-width="150"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <span class="saber-mono">{{ row.component || '—' }}</span>
            </template>
          </el-table-column>
          <el-table-column prop="sort" :label="t('system.menu.sort')" min-width="72" />
          <el-table-column :label="t('common.actions')" fixed="right" width="88" align="center">
            <template #default="{ row }">
              <row-actions
                :show-view="canView"
                :show-edit="canEdit"
                :show-delete="canDelete"
                :disabled="deleting"
                :actions="
                  canAdd ? [{ key: 'add-child', label: t('system.common.addChild'), icon: Plus }] : []
                "
                @view="openDetail(row as MenuEntity, 'view')"
                @edit="openDetail(row as MenuEntity, 'edit')"
                @delete="handleRowDelete(row as MenuEntity)"
                @action="openChild(row as MenuEntity)"
              />
            </template>
          </el-table-column>
        </el-table>
      </list-panel>

      <form-dialog
        v-model="dialogVisible"
        :mode="mode"
        :entity-name="t('system.menu.entityName')"
        :submitting="submitting"
        :loading="formLoading"
        :failed="dialogLoadFailed"
        :dirty="dirty"
        :can-edit="canEdit"
        size="md"
        destroy-on-close
        @edit="handleViewEdit"
        @confirm="handleSubmit"
        @cancel="handleDialogCancel"
        @retry="retryDialogLoad"
      >
        <template #failed="{ retry }">
          <el-result
            status="error"
            :title="t('system.menu.loadFailed')"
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
          <field-value :label="t('system.menu.menuName')" :value="form.name" />
          <field-value :label="t('system.menu.menuCode')" :value="form.code" mono copyable />
          <field-value :label="t('system.menu.category')" :value="form.category">
            <status-tag
              variant="category"
              :label="
                form.category === 2
                  ? t('system.menu.categoryButton')
                  : t('system.menu.categoryMenu')
              "
            />
          </field-value>
          <field-value :label="t('system.menu.parentMenu')" :value="parentMenuLabel" />
          <field-value :label="t('system.menu.routePath')" :value="form.path" mono copyable />
          <field-value :label="t('system.menu.component')" :value="form.component" mono copyable />
          <field-value :label="t('system.menu.action')" :value="form.action" mono copyable />
          <field-value :label="t('system.menu.menuIcon')" :value="form.icon" mono />
          <field-value :label="t('system.menu.menuSort')" :value="form.sort" mono />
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
            <el-form-item :label="t('system.menu.menuName')" prop="name">
              <el-input v-model="form.name" maxlength="100" />
            </el-form-item>
            <el-form-item :label="t('system.menu.menuCode')" prop="code">
              <el-input v-model="form.code" maxlength="100" />
            </el-form-item>
            <el-form-item :label="t('system.menu.parentMenu')" prop="parentId">
              <el-tree-select
                v-model="form.parentId"
                :data="parentOptions"
                :props="parentTreeProps"
                node-key="id"
                check-strictly
                clearable
                filterable
                :disabled="Boolean(parentContext)"
              />
            </el-form-item>
            <el-form-item :label="t('system.menu.menuIcon')" prop="icon">
              <icon-select v-model="form.icon" />
            </el-form-item>
            <el-form-item :label="t('system.menu.category')" prop="category">
              <el-radio-group v-model="form.category">
                <el-radio-button :value="1">{{ t('system.menu.categoryMenu') }}</el-radio-button>
                <el-radio-button :value="2">{{ t('system.menu.categoryButton') }}</el-radio-button>
              </el-radio-group>
            </el-form-item>
            <el-form-item :label="t('system.menu.component')" prop="component">
              <el-input
                v-model="form.component"
                maxlength="100"
                :placeholder="t('system.menu.componentPlaceholder')"
              />
            </el-form-item>
            <el-form-item :label="t('system.menu.menuSort')" prop="sort">
              <el-input-number v-model="form.sort" :min="0" controls-position="right" />
            </el-form-item>
          </form-section>
          <form-section :divided="false" :columns="1">
            <el-form-item :label="t('system.menu.routePath')" prop="path">
              <el-input v-model="form.path" maxlength="255" />
            </el-form-item>
            <el-form-item :label="t('system.menu.action')" prop="action">
              <el-input
                v-model="form.action"
                :placeholder="t('system.menu.actionPlaceholder')"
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
import { storeToRefs } from 'pinia';
import PageContainer from '@/components/page-container/main.vue';
import SearchPanel from '@/components/search-panel/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import RowActions from '@/components/row-actions/main.vue';
import FormDialog from '@/components/form-dialog/main.vue';
import FormSection from '@/components/form-section/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import CopyChip from '@/components/copy-chip/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import IconSelect from '@/components/icon-select/main.vue';
import { useUserStore } from '@/store/user';
import { useCrudPermission } from '@/composables/useCrudPermission';
import { useFormDirty } from '@/composables/useFormDirty';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import { useRemoteOptions } from '@/composables/useRemoteOptions';
import { useTableSelection } from '@/composables/useTableSelection';
import { useTreeList } from '@/composables/useTreeList';
import {
  saveMenu as add,
  saveMenu as update,
  getList,
  getMenu,
  getParentOptions as getMenuTree,
  remove,
  type MenuRecord,
} from '@/api/system/menuManagement';
import { getAuthSession } from '@/utils/session';
import {
  confirmAction,
  showErrorMessage,
  showSuccessMessage,
  showWarningMessage,
} from '@/utils/feedback';
import { BladeBusinessError } from '@/axios';
import type { CrudMode } from '@/types/crud';
import type { TreeNode } from '@/types/tree';

type MenuEntity = MenuRecord;

interface MenuQuery {
  name?: string;
  code?: string;
}

type MenuForm = Partial<Omit<MenuEntity, 'children'>>;
type MenuListResponse = Awaited<ReturnType<typeof getList>>;

const createInitialQuery = (): MenuQuery => ({});
const createInitialForm = (): MenuForm => ({
  name: '',
  path: '',
  parentId: undefined,
  icon: '',
  code: '',
  category: 1,
  component: 'Layout',
  action: '',
  sort: undefined,
});

const { t } = useI18n();
const { isAdmin } = storeToRefs(useUserStore());
const searchForm = ref<MenuQuery>(createInitialQuery());
const form = ref<MenuForm>(createInitialForm());
const mode = ref<CrudMode>('add');
const dialogVisible = ref(false);
const submitting = ref(false);
const detailTargetId = ref<string>();
const parentContext = ref<{ parentId: string }>();
const formRef = ref<InstanceType<typeof ElForm>>();
const tableRef = ref<TableInstance>();

const formRules = computed<FormRules>(() => ({
  name: [{ required: true, message: t('system.menu.menuNamePlaceholder'), trigger: 'blur' }],
  code: [{ required: true, message: t('system.menu.menuCodePlaceholder'), trigger: 'blur' }],
  category: [{ required: true, message: t('system.menu.categoryRequired'), trigger: 'change' }],
  sort: [{ required: true, message: t('system.menu.sortPlaceholder'), trigger: 'change' }],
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
} = useTreeList<MenuEntity, MenuQuery, MenuListResponse>({
  fetcher: query => getList(query),
  resolveResponse: response => response.data.data,
  createInitialQuery,
});
const { selectedRows, ids, handleSelectionChange, clearSelection } =
  useTableSelection<MenuEntity>();
const perms = useCrudPermission('menu', {
  view: 'menu:list',
  add: 'menu:add',
  edit: 'menu:add',
  delete: 'menu:delete',
});
const canView = perms.view;
const globalAdmin = computed(() => isAdmin.value && getAuthSession()?.tenantId === '000000');
const canAdd = computed(() => globalAdmin.value && perms.add.value);
const canEdit = computed(() => globalAdmin.value && perms.edit.value);
const canDelete = computed(() => globalAdmin.value && perms.delete.value);
const deleting = ref(false);
const detail = useRemoteDetail<MenuEntity, string>(async id => {
  const response = await getMenu(id);
  return response.data.data as MenuEntity;
});
const parentState = useRemoteOptions<TreeNode>(async () => {
  const response = await getMenuTree();
  return response.data.data;
});
const { options: parentOptions, loading: parentLoading, failed: parentOptionsFailed } = parentState;
const { loading: detailLoading, failed: detailFailed } = detail;
const formLoading = computed(() => detailLoading.value || parentLoading.value);
const dialogLoadFailed = computed(() => detailFailed.value || parentOptionsFailed.value);
const tableExpandedRowKeys = computed(() => expandedRowKeys.value.map(String));

const { dirty, markClean } = useFormDirty(form, {
  enabled: () =>
    dialogVisible.value && mode.value !== 'view' && !formLoading.value && !dialogLoadFailed.value,
});

const findNodeLabel = (rows: TreeNode[], id?: string): string | undefined => {
  if (!id || id === '0') return undefined;
  for (const row of rows) {
    if (String(row.id) === String(id)) return String(row.title ?? row.id);
    if (row.children?.length) {
      const found = findNodeLabel(row.children, id);
      if (found) return found;
    }
  }
  return undefined;
};

const parentMenuLabel = computed(() => {
  const pid = form.value.parentId;
  if (!pid || pid === '0') return undefined;
  return findNodeLabel(parentOptions.value, pid) ?? pid;
});

const currentAndDescendantIds = computed(() => {
  const keys = new Set<string>();
  const collect = (rows?: MenuEntity[]) =>
    rows?.forEach(row => {
      keys.add(row.id);
      collect(row.children);
    });
  const find = (rows: MenuEntity[]): MenuEntity | undefined => {
    for (const row of rows) {
      if (row.id === form.value.id) return row;
      const child = find(row.children ?? []);
      if (child) return child;
    }
  };
  collect(find(parentOptions.value as MenuEntity[])?.children);
  if (form.value.id) keys.add(form.value.id);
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

const handleSearch = () => void search({ ...searchForm.value });
const handleReset = () => {
  searchForm.value = createInitialQuery();
  void reset();
};
const handleTableExpandChange = (row: MenuEntity, expanded: boolean | MenuEntity[]) => {
  const isExpanded = Array.isArray(expanded) ? expanded.some(item => item.id === row.id) : expanded;
  handleExpandChange(row, isExpanded);
};

const resetDialogState = () => {
  detail.clear();
  parentState.clear();
  detailTargetId.value = undefined;
  parentContext.value = undefined;
  const initial = createInitialForm();
  form.value = initial;
  markClean(initial);
  formRef.value?.clearValidate();
};

const loadDialogData = async (targetId?: string) => {
  if (!targetId) {
    await parentState.load();
    return;
  }
  const [, entity] = await Promise.all([parentState.load(), detail.load(targetId)]);
  if (!dialogVisible.value) return;
  if (entity && !parentOptionsFailed.value) {
    const detailForm = { ...entity };
    delete detailForm.children;
    if (detailForm.parentId === '0') detailForm.parentId = undefined;
    form.value = detailForm;
    markClean(detailForm);
  }
  await nextTick();
  formRef.value?.clearValidate();
};

const retryDialogLoad = () => {
  void loadDialogData(detailTargetId.value);
};

const openAdd = () => {
  if (!canAdd.value) return;
  resetDialogState();
  mode.value = 'add';
  dialogVisible.value = true;
  void loadDialogData();
  nextTick(() => formRef.value?.clearValidate());
};

const openChild = (row: MenuEntity) => {
  if (!canAdd.value) return;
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

const openDetail = async (row: MenuEntity, dialogMode: 'edit' | 'view') => {
  if (dialogMode === 'view' ? !canView.value : !canEdit.value) return;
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
  const hasSubmitPermission = mode.value === 'add' ? canAdd.value : canEdit.value;
  if (
    !hasSubmitPermission ||
    mode.value === 'view' ||
    !formRef.value ||
    submitting.value ||
    detailFailed.value ||
    formLoading.value ||
    parentOptionsFailed.value
  )
    return;
  const valid = await formRef.value.validate().catch(() => false);
  if (!valid) return;

  submitting.value = true;
  try {
    const submit = mode.value === 'add' ? add : update;
    await submit({ ...form.value });
    markClean(form.value);
    dialogVisible.value = false;
    resetDialogState();
    clearTableSelection();
    await refresh();
    showSuccessMessage(t('system.common.operationSuccess'));
  } catch (error) {
    if (error instanceof Error && !(error instanceof BladeBusinessError))
      showErrorMessage(error.message);
  } finally {
    submitting.value = false;
  }
};

const confirmDelete = async (deleteIds: string, targetName?: string) => {
  if (!canDelete.value || deleting.value || !deleteIds) return;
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
    // 用户取消或接口失败时保持当前列表状态。
  } finally {
    deleting.value = false;
  }
};

const handleRowDelete = (row: MenuEntity) => void confirmDelete(row.id, row.name || row.code);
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
