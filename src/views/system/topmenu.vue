<template>
  <page-container layout="workspace">
    <el-result v-if="!canList" icon="warning" :title="t('system.topmenu.noPermissionTitle')" />
    <div v-else class="topmenu-management-page">
      <search-panel
        :model="searchForm"
        :loading="loading"
        @search="handleSearch"
        @reset="handleReset"
      >
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('system.topmenu.menuName')">
            <el-input
              v-model="searchForm.name"
              clearable
              :placeholder="t('system.topmenu.menuNamePlaceholder')"
            />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('system.topmenu.menuCode')">
            <el-input
              v-model="searchForm.code"
              clearable
              :placeholder="t('system.topmenu.menuCodePlaceholder')"
            />
          </el-form-item>
        </el-col>
      </search-panel>

      <list-panel :title="t('system.topmenu.listTitle')">
        <template #actions>
          <el-button v-if="canAdd" type="primary" :icon="Plus" @click="openAdd">
            {{ t('common.add') }}
          </el-button>
          <el-button v-if="canDelete" type="danger" plain :icon="Delete" @click="handleBatchDelete">
            {{ t('common.delete') }}
          </el-button>
          <el-button v-if="canSetting" :icon="Setting" @click="openGrantFromSelection">
            {{ t('system.topmenu.menuConfig') }}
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
          @selection-change="handleSelectionChange"
        >
          <el-table-column type="selection" fixed="left" width="48" />
          <el-table-column type="index" label="#" fixed="left" width="60" align="center" />
          <el-table-column
            prop="name"
            :label="t('system.topmenu.menuName')"
            min-width="200"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <i :class="row.source" class="topmenu-icon" />{{ row.name }}
            </template>
          </el-table-column>
          <el-table-column
            prop="source"
            :label="t('system.topmenu.icon')"
            width="80"
            align="center"
          >
            <template #default="{ row }"><i :class="row.source" /></template>
          </el-table-column>
          <el-table-column
            prop="code"
            :label="t('system.topmenu.menuCode')"
            min-width="160"
            show-overflow-tooltip
          />
          <el-table-column prop="sort" :label="t('system.topmenu.menuSort')" min-width="150">
            <template #default="{ row }">
              <el-input-number
                :model-value="row.sort"
                :min="1"
                :max="100"
                size="small"
                controls-position="right"
                :disabled="!canEdit || sortingId !== ''"
                @change="value => handleSortChange(row as TopMenuRecord, value)"
              />
            </template>
          </el-table-column>
          <el-table-column
            prop="path"
            :label="t('system.topmenu.menuRoute')"
            min-width="220"
            show-overflow-tooltip
          />
          <el-table-column :label="t('common.actions')" fixed="right" width="170" align="center">
            <template #default="{ row }">
              <row-actions
                :show-view="canView"
                :show-edit="canEdit"
                :show-delete="canDelete"
                :actions="
                  canSetting
                    ? [{ key: 'setting', label: t('system.topmenu.configureAction'), icon: Setting }]
                    : []
                "
                :disabled="sortingId !== ''"
                @view="openDetail(row as TopMenuRecord, 'view')"
                @edit="openDetail(row as TopMenuRecord, 'edit')"
                @delete="handleRowDelete(row as TopMenuRecord)"
                @action="openGrant(row as TopMenuRecord)"
              />
            </template>
          </el-table-column>
        </el-table>

        <template #footer>
          <list-pagination
            v-model:current-page="page.currentPage"
            v-model:page-size="page.pageSize"
            :total="page.total"
            :disabled="loading || sortingId !== ''"
            @change="handlePageChange"
          />
        </template>
      </list-panel>

      <form-dialog
        v-model="dialogVisible"
        :mode="mode"
        :entity-name="t('system.topmenu.entityName')"
        :submitting="submitting"
        :loading="detailLoading"
        size="md"
        destroy-on-close
        @confirm="handleSubmit"
        @cancel="handleDialogCancel"
      >
        <el-alert v-if="detailFailed" type="error" :closable="false" show-icon>
          <template #title>{{ t('system.topmenu.loadFailed') }}</template>
        </el-alert>
        <el-form
          ref="formRef"
          :model="form"
          :rules="formRules"
          :disabled="mode === 'view' || detailLoading || detailFailed"
          label-width="auto"
        >
          <el-row :gutter="24">
            <el-col :xs="24" :sm="12">
              <el-form-item :label="t('system.topmenu.menuName')" prop="name">
                <el-input v-model="form.name" maxlength="100" />
              </el-form-item>
            </el-col>
            <el-col :xs="24" :sm="12">
              <el-form-item :label="t('system.topmenu.menuCode')" prop="code">
                <el-input v-model="form.code" maxlength="100" />
              </el-form-item>
            </el-col>
            <el-col :xs="24" :sm="12">
              <el-form-item :label="t('system.topmenu.menuIcon')" prop="source">
                <icon-select v-model="form.source" :disabled="mode === 'view'" />
              </el-form-item>
            </el-col>
            <el-col :xs="24" :sm="12">
              <el-form-item :label="t('system.topmenu.menuSort')" prop="sort">
                <el-input-number
                  v-model="form.sort"
                  :min="1"
                  :max="100"
                  controls-position="right"
                />
              </el-form-item>
            </el-col>
            <el-col :span="24">
              <el-form-item :label="t('system.topmenu.menuRoute')" prop="path">
                <el-input
                  v-model="form.path"
                  maxlength="255"
                  :placeholder="t('system.topmenu.menuRoutePlaceholder')"
                />
              </el-form-item>
            </el-col>
          </el-row>
        </el-form>
      </form-dialog>

      <app-dialog
        v-model="grantVisible"
        :title="t('system.topmenu.grantDialogTitle')"
        size="sm"
        :loading="grantLoading"
        :failed="grantFailed"
        :submitting="grantSubmitting"
        @retry="retryGrant"
        @cancel="closeGrant"
      >
        <el-alert
          type="info"
          :closable="false"
          :title="t('system.topmenu.grantAlert')"
          style="margin-bottom: 12px"
        />
        <div class="topmenu-grant-dialog">
          <tree-check-panel
            v-model="grantKeys"
            v-model:linked="grantLinked"
            :data="grantTreeData"
            :loading="grantLoading"
            :disabled="grantSubmitting"
          />
        </div>
        <template #footer="{ cancel }">
          <el-button :disabled="grantSubmitting" @click="cancel">{{ t('common.cancel') }}</el-button>
          <el-button
            type="primary"
            :loading="grantSubmitting"
            :disabled="grantLoading || grantFailed"
            @click="submitGrant"
          >
            {{ t('common.confirm') }}
          </el-button>
        </template>
      </app-dialog>
    </div>
  </page-container>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Delete, Plus, Refresh, Setting } from '@element-plus/icons-vue';
import { ElForm, ElMessage, ElMessageBox, type FormRules, type TableInstance } from 'element-plus';
import { useRouter } from 'vue-router';
import SearchPanel from '@/components/search-panel/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import RowActions from '@/components/row-actions/main.vue';
import FormDialog from '@/components/form-dialog/main.vue';
import AppDialog from '@/components/app-dialog/main.vue';
import { useUserStore } from '@/store/user';
import IconSelect from '@/components/icon-select/main.vue';
import TreeCheckPanel from '@/components/tree-check-panel/main.vue';
import { useCrudPermission } from '@/composables/useCrudPermission';
import { usePagedList } from '@/composables/usePagedList';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import { useTableSelection } from '@/composables/useTableSelection';
import {
  add,
  getDetail,
  getGrantKeys,
  getList,
  grant,
  grantTree,
  remove,
  update,
  type TopMenuQuery,
  type TopMenuRecord,
} from '@/api/system/topmenu';
import { hasActionPermission } from '@/utils/permission';
import type { CrudMode } from '@/types/crud';
import type { PaginationChange } from '@/types/list';
import type { TreeKey, TreeNode } from '@/types/tree';

interface GrantModel {
  tree: TreeNode[];
  keys: TreeKey[];
}

type TopMenuForm = Partial<TopMenuRecord>;
type TopMenuListResponse = Awaited<ReturnType<typeof getList>>;

const createInitialQuery = (): TopMenuQuery => ({});
const createInitialForm = (): TopMenuForm => ({
  name: '',
  source: '',
  code: '',
  sort: 1,
  path: '',
});

const { t } = useI18n();
const router = useRouter();
const userStore = useUserStore();
const canSetting = computed(() =>
  hasActionPermission(userStore.permission, 'topmenu:setting', userStore.isAdmin)
);
const {
  list: canList,
  add: canAdd,
  view: canView,
  edit: canEdit,
  delete: canDelete,
} = useCrudPermission('topmenu', {
  list: 'topmenu:list',
  add: 'topmenu:add',
  view: 'topmenu:list',
  edit: 'topmenu:edit',
  delete: 'topmenu:delete',
});

const searchForm = ref<TopMenuQuery>(createInitialQuery());
const form = ref<TopMenuForm>(createInitialForm());
const mode = ref<CrudMode>('add');
const dialogVisible = ref(false);
const submitting = ref(false);
const sortingId = ref('');
const formRef = ref<InstanceType<typeof ElForm>>();
const tableRef = ref<TableInstance>();

const formRules = computed<FormRules>(() => ({
  name: [{ required: true, message: t('system.topmenu.menuNamePlaceholder'), trigger: 'blur' }],
  source: [{ required: true, message: t('system.topmenu.menuIconRequired'), trigger: 'change' }],
  code: [{ required: true, message: t('system.topmenu.menuCodePlaceholder'), trigger: 'blur' }],
  sort: [{ required: true, message: t('system.topmenu.menuSortRequired'), trigger: 'change' }],
}));

const { data, page, loading, load, search, reset, refresh } = usePagedList<
  TopMenuRecord,
  TopMenuQuery,
  TopMenuListResponse
>({
  fetcher: (current, size, query) => getList(current, size, query),
  resolveResponse: response => ({
    records: response.data.data.records,
    total: response.data.data.total,
  }),
  createInitialQuery,
});
const selection = useTableSelection<TopMenuRecord>();
const { selectedRows, selectedIds, ids, handleSelectionChange, clearSelection } = selection;

const detail = useRemoteDetail<TopMenuRecord, string>(async id => {
  const response = await getDetail(id);
  return response.data.data;
});
const { loading: detailLoading, failed: detailFailed } = detail;

const clearTableSelection = () => {
  clearSelection();
  tableRef.value?.clearSelection();
};
watch(data, clearTableSelection, { flush: 'post' });

const syncTopNavigation = async (deletedIds: string[] = []) => {
  await userStore.GetTopMenu();
  if (deletedIds.length && deletedIds.includes(userStore.activeTopMenuId)) {
    await userStore.GetMenu('');
    router.$dynamicRouter?.formatRoutes(userStore.menuAll, true);
  } else if (userStore.activeTopMenuId) {
    // 当前正在激活某分组，刷新该分组菜单交集
    const activeId = userStore.activeTopMenuId;
    userStore.activeTopMenuId = '__reload__';
    await userStore.GetMenu(activeId);
    router.$dynamicRouter?.formatRoutes(userStore.menuAll, true);
  }
};

const handleSearch = () => void search({ ...searchForm.value });
const handleReset = () => {
  searchForm.value = createInitialQuery();
  void reset();
};
const handlePageChange = (nextPage: PaginationChange) => {
  page.value = { ...page.value, ...nextPage };
  void load();
};

const resetDialogState = () => {
  detail.clear();
  formRef.value?.clearValidate();
};
const openAdd = () => {
  resetDialogState();
  mode.value = 'add';
  form.value = createInitialForm();
  dialogVisible.value = true;
  nextTick(() => formRef.value?.clearValidate());
};
const openDetail = async (row: TopMenuRecord, dialogMode: 'edit' | 'view') => {
  resetDialogState();
  mode.value = dialogMode;
  form.value = createInitialForm();
  dialogVisible.value = true;
  const entity = await detail.load(row.id);
  if (entity) form.value = { ...entity };
  await nextTick();
  formRef.value?.clearValidate();
};
const handleDialogCancel = () => resetDialogState();
const handleSubmit = async () => {
  if (!formRef.value || submitting.value || detailLoading.value || detailFailed.value) return;
  const valid = await formRef.value.validate().catch(() => false);
  if (!valid) return;

  submitting.value = true;
  try {
    const submitFn = mode.value === 'add' ? add : update;
    await submitFn({ ...form.value });
    dialogVisible.value = false;
    resetDialogState();
    clearTableSelection();
    await refresh();
    await syncTopNavigation();
    ElMessage.success(t('system.common.operationSuccess'));
  } catch {
    // Axios 已处理接口错误，保留当前输入供重试。
  } finally {
    submitting.value = false;
  }
};

const confirmDelete = async (deleteIds: string) => {
  const idArray = deleteIds
    .split(',')
    .map(id => id.trim())
    .filter(Boolean);
  try {
    await ElMessageBox.confirm(t('system.common.confirmDelete'), {
      confirmButtonText: t('common.confirm'),
      cancelButtonText: t('common.cancel'),
      type: 'warning',
    });
    await remove(deleteIds);
    clearTableSelection();
    await refresh();
    await syncTopNavigation(idArray);
    ElMessage.success(t('system.common.operationSuccess'));
  } catch {
    // 用户取消或接口失败时保持当前列表状态。
  }
};
const handleRowDelete = (row: TopMenuRecord) => void confirmDelete(row.id);
const handleBatchDelete = () => {
  if (selectedRows.value.length === 0) {
    ElMessage.warning(t('system.common.selectAtLeastOne'));
    return;
  }
  void confirmDelete(ids.value);
};

const handleSortChange = async (row: TopMenuRecord, nextSort?: number) => {
  if (!canEdit.value || sortingId.value || nextSort == null || nextSort === row.sort) return;
  if (nextSort < 1 || nextSort > 100) return;
  sortingId.value = row.id;
  try {
    const latest = (await getDetail(row.id)).data.data;
    await update({ ...latest, sort: nextSort });
    await refresh();
    await syncTopNavigation();
    ElMessage.success(t('system.topmenu.sortUpdated'));
  } catch {
    // 列表实体未做乐观修改，失败后仍显示服务端确认值。
  } finally {
    sortingId.value = '';
  }
};

const grantVisible = ref(false);
const grantSubmitting = ref(false);
const grantTargetIds = ref<TreeKey[]>([]);
const grantTarget = ref<TopMenuRecord>();
const grantTreeData = ref<TreeNode[]>([]);
const grantKeys = ref<TreeKey[]>([]);
const grantLinked = ref(false);
const grantDetail = useRemoteDetail<GrantModel, string>(async topMenuId => {
  const [treeResponse, keysResponse] = await Promise.all([grantTree(), getGrantKeys(topMenuId)]);
  return { tree: treeResponse.data.data.menu, keys: keysResponse.data.data.menu };
});
const { loading: grantLoading, failed: grantFailed } = grantDetail;

const clearGrant = () => {
  grantDetail.clear();
  grantTargetIds.value = [];
  grantTarget.value = undefined;
  grantTreeData.value = [];
  grantKeys.value = [];
  grantLinked.value = false;
};
const loadGrant = async (row: TopMenuRecord) => {
  const result = await grantDetail.load(row.id);
  if (!result) return;
  grantTreeData.value = result.tree;
  grantKeys.value = result.keys;
};
const openGrant = (row: TopMenuRecord) => {
  clearGrant();
  grantTarget.value = row;
  grantTargetIds.value = [row.id];
  grantVisible.value = true;
  void loadGrant(row);
};
const openGrantFromSelection = () => {
  if (selectedRows.value.length !== 1) {
    ElMessage.warning(t('system.topmenu.selectOneToGrant'));
    return;
  }
  openGrant(selectedRows.value[0]);
  grantTargetIds.value = [...selectedIds.value];
};
const retryGrant = () => {
  if (grantTarget.value) void loadGrant(grantTarget.value);
};
const closeGrant = () => {
  if (grantSubmitting.value) return;
  grantVisible.value = false;
  clearGrant();
};
const submitGrant = async () => {
  if (grantSubmitting.value || grantLoading.value || grantFailed.value) return;
  grantSubmitting.value = true;
  try {
    await grant(grantTargetIds.value, grantKeys.value, grantTreeData.value);
    const verifyId = String(grantTargetIds.value[0] || '');
    if (verifyId) {
      await getGrantKeys(verifyId);
    }
    grantVisible.value = false;
    clearGrant();
    await refresh();
    await syncTopNavigation();
    ElMessage.success(t('system.topmenu.grantSaved'));
  } catch {
    // 配置失败时保留勾选状态供重试。
  } finally {
    grantSubmitting.value = false;
  }
};

onMounted(() => {
  if (canList.value) void load();
});
</script>

<style scoped lang="scss">
.topmenu-management-page {
  min-width: 0;
}

.topmenu-icon {
  margin-right: var(--saber-space-2);
}

.topmenu-grant-dialog {
  min-height: 260px;
}

:deep(.el-input-number) {
  width: 100%;
}
</style>
