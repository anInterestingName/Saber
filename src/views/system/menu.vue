<template>
  <page-container layout="workspace">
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

      <list-panel :title="t('system.menu.listTitle')">
        <template #actions>
          <el-button v-if="canAdd" type="primary" :icon="Plus" @click="openAdd">
            {{ t('common.add') }}
          </el-button>
          <el-button v-if="canDelete" type="danger" plain :icon="Delete" @click="handleBatchDelete">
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
            prop="name"
            :label="t('system.menu.menuName')"
            min-width="200"
            show-overflow-tooltip
          />
          <el-table-column prop="icon" :label="t('system.menu.icon')" width="80" align="center">
            <template #default="{ row }"><i :class="row.icon" /></template>
          </el-table-column>
          <el-table-column
            prop="code"
            :label="t('system.menu.menuCode')"
            min-width="160"
            show-overflow-tooltip
          />
          <el-table-column
            prop="path"
            :label="t('system.menu.routePath')"
            min-width="200"
            show-overflow-tooltip
          />
          <el-table-column
            prop="component"
            :label="t('system.menu.component')"
            min-width="150"
            show-overflow-tooltip
          />
          <el-table-column prop="sort" :label="t('system.menu.sort')" min-width="90" />
          <el-table-column :label="t('common.actions')" fixed="right" width="195" align="center">
            <template #default="{ row }">
              <row-actions
                :show-view="canView"
                :show-edit="canEdit"
                :show-delete="canDelete"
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
        size="md"
        destroy-on-close
        @confirm="handleSubmit"
        @cancel="handleDialogCancel"
      >
        <el-alert
          v-if="detailFailed || parentOptionsFailed"
          type="error"
          :closable="false"
          show-icon
        >
          <template #title>{{ t('system.menu.loadFailed') }}</template>
        </el-alert>
        <el-form
          ref="formRef"
          :model="form"
          :rules="formRules"
          :disabled="mode === 'view' || formLoading || detailFailed || parentOptionsFailed"
          label-width="auto"
        >
          <el-row :gutter="24">
            <el-col :xs="24" :sm="12">
              <el-form-item :label="t('system.menu.menuName')" prop="name">
                <el-input v-model="form.name" maxlength="100" />
              </el-form-item>
            </el-col>
            <el-col :xs="24" :sm="12">
              <el-form-item :label="t('system.menu.menuCode')" prop="code">
                <el-input v-model="form.code" maxlength="100" />
              </el-form-item>
            </el-col>
            <el-col :span="24">
              <el-form-item :label="t('system.menu.routePath')" prop="path">
                <el-input v-model="form.path" maxlength="255" />
              </el-form-item>
            </el-col>
            <el-col :xs="24" :sm="12">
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
            </el-col>
            <el-col :xs="24" :sm="12">
              <el-form-item :label="t('system.menu.menuIcon')" prop="icon">
                <icon-select v-model="form.icon" :disabled="mode === 'view'" />
              </el-form-item>
            </el-col>
            <el-col :xs="24" :sm="12">
              <el-form-item :label="t('system.menu.category')" prop="category">
                <el-radio-group v-model="form.category">
                  <el-radio-button :value="1">{{ t('system.menu.categoryMenu') }}</el-radio-button>
                  <el-radio-button :value="2">{{ t('system.menu.categoryButton') }}</el-radio-button>
                </el-radio-group>
              </el-form-item>
            </el-col>
            <el-col :xs="24" :sm="12">
              <el-form-item :label="t('system.menu.component')" prop="component">
                <el-input
                  v-model="form.component"
                  maxlength="100"
                  :placeholder="t('system.menu.componentPlaceholder')"
                />
              </el-form-item>
            </el-col>
            <el-col :span="24">
              <el-form-item :label="t('system.menu.action')" prop="action">
                <el-input
                  v-model="form.action"
                  :placeholder="t('system.menu.actionPlaceholder')"
                />
              </el-form-item>
            </el-col>
            <el-col :xs="24" :sm="12">
              <el-form-item :label="t('system.menu.menuSort')" prop="sort">
                <el-input-number v-model="form.sort" :min="0" controls-position="right" />
              </el-form-item>
            </el-col>
          </el-row>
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
import { storeToRefs } from 'pinia';
import SearchPanel from '@/components/search-panel/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import RowActions from '@/components/row-actions/main.vue';
import FormDialog from '@/components/form-dialog/main.vue';
import IconSelect from '@/components/icon-select/main.vue';
import { useUserStore } from '@/store/user';
import { useCrudPermission } from '@/composables/useCrudPermission';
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
const parentContext = ref<{ parentId: string }>();
const formRef = ref<InstanceType<typeof ElForm>>();
const tableRef = ref<TableInstance>();

const formRules = computed<FormRules>(() => ({
  name: [{ required: true, message: t('system.menu.menuNamePlaceholder'), trigger: 'blur' }],
  code: [{ required: true, message: t('system.menu.menuCodePlaceholder'), trigger: 'blur' }],
  category: [{ required: true, message: t('system.menu.categoryRequired'), trigger: 'change' }],
  sort: [{ required: true, message: t('system.menu.sortPlaceholder'), trigger: 'change' }],
}));

const { data, loading, expandedRowKeys, load, search, reset, refresh, handleExpandChange } =
  useTreeList<MenuEntity, MenuQuery, MenuListResponse>({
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
const tableExpandedRowKeys = computed(() => expandedRowKeys.value.map(String));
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
  parentContext.value = undefined;
  formRef.value?.clearValidate();
};

const openAdd = () => {
  resetDialogState();
  mode.value = 'add';
  form.value = createInitialForm();
  dialogVisible.value = true;
  void parentState.load();
  nextTick(() => formRef.value?.clearValidate());
};

const openChild = (row: MenuEntity) => {
  resetDialogState();
  mode.value = 'add';
  parentContext.value = { parentId: row.id };
  form.value = { ...createInitialForm(), parentId: row.id };
  dialogVisible.value = true;
  void parentState.load();
  nextTick(() => formRef.value?.clearValidate());
};

const openDetail = async (row: MenuEntity, dialogMode: 'edit' | 'view') => {
  resetDialogState();
  mode.value = dialogMode;
  form.value = createInitialForm();
  dialogVisible.value = true;
  const [, entity] = await Promise.all([parentState.load(), detail.load(row.id)]);
  if (entity) {
    const detailForm = { ...entity };
    delete detailForm.children;
    form.value = detailForm;
  }
  await nextTick();
  formRef.value?.clearValidate();
};

const handleDialogCancel = () => resetDialogState();
const handleSubmit = async () => {
  if (
    !canAdd.value ||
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
    dialogVisible.value = false;
    resetDialogState();
    clearTableSelection();
    await refresh();
    ElMessage.success(t('system.common.operationSuccess'));
  } catch (error) {
    if (error instanceof Error && !(error instanceof BladeBusinessError))
      ElMessage.error(error.message);
  } finally {
    submitting.value = false;
  }
};

const confirmDelete = async (deleteIds: string) => {
  if (!canDelete.value || deleting.value || !deleteIds) return;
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
    // 用户取消或接口失败时保持当前列表状态。
  } finally {
    deleting.value = false;
  }
};

const handleRowDelete = (row: MenuEntity) => void confirmDelete(row.id);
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

:deep(.el-input-number),
:deep(.el-tree-select) {
  width: 100%;
}
</style>
