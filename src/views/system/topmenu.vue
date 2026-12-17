<template>
  <page-container
    layout="workspace"
    :title="t('system.topmenu.title')"
    :description="t('system.topmenu.description')"
    :show-breadcrumb="false"
  >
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
        <template v-if="canDelete || canSetting" #selection>
          <div class="topmenu-selection-bar">
            <div class="topmenu-selection-bar__meta">
              <template v-if="selectedRows.length > 0">
                <span class="topmenu-selection-bar__count saber-mono">
                  {{ t('system.common.selectedCount', { count: selectedRows.length }) }}
                </span>
                <el-button type="primary" link @click="clearTableSelection">
                  {{ t('common.listPanel.clearSelection') }}
                </el-button>
              </template>
              <span v-else class="topmenu-selection-bar__hint">
                {{ t('system.common.noSelectionHint') }}
              </span>
            </div>

            <div class="topmenu-selection-bar__actions">
              <template v-if="canSetting">
                <el-tooltip
                  v-if="selectedRows.length !== 1"
                  :content="t('system.topmenu.selectOneToGrantReason')"
                  placement="top"
                >
                  <span class="topmenu-selection-bar__tooltip-wrap">
                    <el-button size="small" :icon="Setting" disabled>
                      {{ t('system.topmenu.menuConfig') }}
                    </el-button>
                  </span>
                </el-tooltip>
                <el-button v-else size="small" :icon="Setting" @click="openGrantFromSelection">
                  {{ t('system.topmenu.menuConfig') }}
                </el-button>
              </template>

              <template v-if="canDelete">
                <el-tooltip
                  v-if="selectedRows.length === 0"
                  :content="t('system.common.selectAtLeastOne')"
                  placement="top"
                >
                  <span class="topmenu-selection-bar__tooltip-wrap">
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
              </template>
            </div>
          </div>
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
              <i :class="row.source" class="topmenu-icon" /><button
                v-if="canView"
                type="button"
                class="saber-table-link"
                @click="openDetail(row as TopMenuRecord, 'view')"
              >
                {{ row.name }}
              </button>
              <span v-else>{{ row.name }}</span>
            </template>
          </el-table-column>
          <el-table-column :label="t('system.topmenu.menuCode')" min-width="170">
            <template #default="{ row }">
              <copy-chip :value="row.code" :label="t('system.topmenu.menuCode')" plain mono />
            </template>
          </el-table-column>
          <el-table-column prop="sort" :label="t('system.topmenu.menuSort')" min-width="150">
            <template #default="{ row }">
              <el-input-number
                :model-value="pendingSortValues[row.id] ?? row.sort"
                :min="1"
                :max="100"
                size="small"
                controls-position="right"
                :disabled="!canEdit || Boolean(sortingMap[row.id])"
                @change="value => scheduleSortChange(row as TopMenuRecord, value)"
              />
            </template>
          </el-table-column>
          <el-table-column
            prop="path"
            :label="t('system.topmenu.menuRoute')"
            min-width="220"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <span class="saber-mono">{{ row.path || '—' }}</span>
            </template>
          </el-table-column>
          <el-table-column :label="t('common.actions')" fixed="right" width="88" align="center">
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
                :disabled="deleting || Boolean(sortingMap[row.id])"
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
            :disabled="loading"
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
        :failed="detailFailed"
        :dirty="isFormDirty"
        :can-edit="canEdit"
        size="md"
        destroy-on-close
        @edit="handleViewEdit"
        @confirm="handleSubmit"
        @cancel="handleDialogCancel"
        @retry="retryDetail"
      >
        <template #failed="{ retry }">
          <el-result
            status="error"
            :title="t('system.topmenu.loadFailed')"
            :sub-title="t('system.common.loadFailedHint')"
          >
            <template #extra>
              <el-button type="primary" :disabled="detailLoading" @click="retry">
                {{ t('common.reload') }}
              </el-button>
            </template>
          </el-result>
        </template>

        <detail-section v-if="mode === 'view'" :title="t('system.common.basicInfo')" :columns="2">
          <field-value :label="t('system.topmenu.menuName')" :value="form.name" />
          <field-value :label="t('system.topmenu.menuCode')" :value="form.code" mono copyable />
          <field-value :label="t('system.topmenu.menuIcon')" :value="form.source" mono />
          <field-value :label="t('system.topmenu.menuSort')" :value="form.sort" mono />
          <field-value
            :label="t('system.topmenu.menuRoute')"
            :value="form.path"
            mono
            copyable
            span="full"
          />
        </detail-section>

        <el-form
          v-else
          ref="formRef"
          :model="form"
          :rules="formRules"
          :disabled="detailLoading || detailFailed"
          label-width="auto"
        >
          <form-section :title="t('system.common.basicInfo')" :columns="2">
            <el-form-item :label="t('system.topmenu.menuName')" prop="name">
              <el-input v-model="form.name" maxlength="100" />
            </el-form-item>
            <el-form-item :label="t('system.topmenu.menuCode')" prop="code">
              <el-input v-model="form.code" maxlength="100" />
            </el-form-item>
            <el-form-item :label="t('system.topmenu.menuIcon')" prop="source">
              <icon-select v-model="form.source" />
            </el-form-item>
            <el-form-item :label="t('system.topmenu.menuSort')" prop="sort">
              <el-input-number
                v-model="form.sort"
                :min="1"
                :max="100"
                controls-position="right"
              />
            </el-form-item>
          </form-section>
          <form-section :divided="false" :columns="1">
            <el-form-item :label="t('system.topmenu.menuRoute')" prop="path">
              <el-input
                v-model="form.path"
                maxlength="255"
                :placeholder="t('system.topmenu.menuRoutePlaceholder')"
              />
            </el-form-item>
          </form-section>
        </el-form>
      </form-dialog>

      <app-dialog
        v-model="grantVisible"
        :title="t('system.topmenu.grantDialogTitle')"
        :subtitle="
          grantTarget
            ? `${t('system.topmenu.grantTargetSubtitle', { name: grantTarget.name })} — ${t('system.topmenu.grantAlert')}`
            : t('system.topmenu.grantAlert')
        "
        size="sm"
        :loading="grantLoading"
        :failed="grantFailed"
        :submitting="grantSubmitting"
        :dirty="isGrantDirty"
        @retry="retryGrant"
        @cancel="closeGrant"
        @close="clearGrant"
      >
        <template #failed="{ retry }">
          <el-result
            status="error"
            :title="t('system.topmenu.loadFailed')"
            :sub-title="t('system.topmenu.grantFailedHint')"
          >
            <template #extra>
              <el-button type="primary" :disabled="grantLoading" @click="retry">
                {{ t('common.reload') }}
              </el-button>
            </template>
          </el-result>
        </template>

        <div class="topmenu-grant-dialog">
          <tree-check-panel
            v-model="grantKeys"
            v-model:linked="grantLinked"
            :data="grantTreeData"
            :loading="grantLoading"
            :disabled="grantSubmitting"
          />
        </div>
        <template #footer="{ close }">
          <el-button :disabled="grantSubmitting" @click="close">{{ t('common.cancel') }}</el-button>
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
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Delete, Plus, Refresh, Setting } from '@element-plus/icons-vue';
import { ElForm, type FormRules, type TableInstance } from 'element-plus';
import { useRouter } from 'vue-router';
import PageContainer from '@/components/page-container/main.vue';
import SearchPanel from '@/components/search-panel/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import RowActions from '@/components/row-actions/main.vue';
import FormDialog from '@/components/form-dialog/main.vue';
import FormSection from '@/components/form-section/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import CopyChip from '@/components/copy-chip/main.vue';
import AppDialog from '@/components/app-dialog/main.vue';
import IconSelect from '@/components/icon-select/main.vue';
import TreeCheckPanel from '@/components/tree-check-panel/main.vue';
import { useUserStore } from '@/store/user';
import { useCrudPermission } from '@/composables/useCrudPermission';
import { useFormDirty } from '@/composables/useFormDirty';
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
import { confirmAction, showSuccessMessage, showWarningMessage } from '@/utils/feedback';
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
const deleting = ref(false);
const detailTargetId = ref<string>();
const formRef = ref<InstanceType<typeof ElForm>>();
const tableRef = ref<TableInstance>();

const pendingSortValues = ref<Record<string, number>>({});
const sortingMap = ref<Record<string, boolean>>({});
const sortTimers = new Map<string, ReturnType<typeof setTimeout>>();

const formRules = computed<FormRules>(() => ({
  name: [{ required: true, message: t('system.topmenu.menuNamePlaceholder'), trigger: 'blur' }],
  source: [{ required: true, message: t('system.topmenu.menuIconRequired'), trigger: 'change' }],
  code: [{ required: true, message: t('system.topmenu.menuCodePlaceholder'), trigger: 'blur' }],
  sort: [{ required: true, message: t('system.topmenu.menuSortRequired'), trigger: 'change' }],
}));

const { data, page, loading, failed, load, search, reset, refresh } = usePagedList<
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

const { dirty: isFormDirty, markClean: markFormClean } = useFormDirty(form, {
  enabled: () =>
    dialogVisible.value && mode.value !== 'view' && !detailLoading.value && !detailFailed.value,
});

const clearTableSelection = () => {
  clearSelection();
  tableRef.value?.clearSelection();
};
watch(data, clearTableSelection, { flush: 'post' });

const syncTopNavigation = async (deletedIds: string[] = []) => {
  try {
    await userStore.GetTopMenu({ force: true });
    if (deletedIds.length && deletedIds.includes(userStore.activeTopMenuId)) {
      await userStore.GetMenu('', { force: true });
      router.$dynamicRouter?.formatRoutes(userStore.menuAll, true);
    } else if (userStore.activeTopMenuId) {
      // 当前正在激活某分组，刷新该分组菜单交集
      const activeId = userStore.activeTopMenuId;
      await userStore.GetMenu(activeId, { force: true });
      router.$dynamicRouter?.formatRoutes(userStore.menuAll, true);
    }
  } catch {
    showWarningMessage(t('system.topmenu.navRefreshFailed'));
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
  detailTargetId.value = undefined;
  const initial = createInitialForm();
  form.value = initial;
  markFormClean(initial);
  formRef.value?.clearValidate();
};

const loadDetail = async (id: string) => {
  const entity = await detail.load(id);
  if (!dialogVisible.value || !entity) return;
  form.value = { ...entity };
  markFormClean(form.value);
  await nextTick();
  formRef.value?.clearValidate();
};

const retryDetail = () => {
  if (detailTargetId.value) void loadDetail(detailTargetId.value);
};

const openAdd = () => {
  if (!canAdd.value || deleting.value) return;
  resetDialogState();
  mode.value = 'add';
  dialogVisible.value = true;
  nextTick(() => formRef.value?.clearValidate());
};

const openDetail = async (row: TopMenuRecord, dialogMode: 'edit' | 'view') => {
  if (dialogMode === 'edit' && (!canEdit.value || deleting.value)) return;
  resetDialogState();
  detailTargetId.value = row.id;
  mode.value = dialogMode;
  dialogVisible.value = true;
  await loadDetail(row.id);
};

const handleViewEdit = async () => {
  if (!canEdit.value || !detailTargetId.value || deleting.value) return;
  await loadDetail(detailTargetId.value);
  if (detailFailed.value || !dialogVisible.value) return;
  mode.value = 'edit';
  markFormClean(form.value);
  nextTick(() => formRef.value?.clearValidate());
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
    markFormClean(form.value);
    dialogVisible.value = false;
    resetDialogState();
    clearTableSelection();
    await refresh();
    showSuccessMessage(t('system.common.operationSuccess'));
    await syncTopNavigation();
  } catch {
    // Axios 已处理错误提示，保留当前输入供重试。
  } finally {
    submitting.value = false;
  }
};

const confirmDelete = async (deleteIds: string, targetName?: string) => {
  if (!canDelete.value || deleting.value || !deleteIds) return;
  const idArray = deleteIds
    .split(',')
    .map(id => id.trim())
    .filter(Boolean);
  deleting.value = true;
  try {
    const message = targetName
      ? t('system.common.confirmDeleteNamed', { name: targetName })
      : t('system.common.confirmBatchDeleteCount', { count: selectedRows.value.length });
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
    await syncTopNavigation(idArray);
  } catch {
    // 用户取消或接口失败时保持当前列表状态。
  } finally {
    deleting.value = false;
  }
};
const handleRowDelete = (row: TopMenuRecord) => void confirmDelete(row.id, row.name || row.code);
const handleBatchDelete = () => {
  if (selectedRows.value.length === 0) {
    showWarningMessage(t('system.common.selectAtLeastOne'));
    return;
  }
  void confirmDelete(ids.value);
};

/** 防抖并按行隔离提交内联排序变更，避免连点触发请求风暴或整表冻结。 */
const commitSortChange = async (row: TopMenuRecord, nextSort: number) => {
  if (!canEdit.value || sortingMap.value[row.id] || nextSort < 1 || nextSort > 100) {
    delete pendingSortValues.value[row.id];
    return;
  }
  if (nextSort === row.sort) {
    delete pendingSortValues.value[row.id];
    return;
  }
  sortingMap.value[row.id] = true;
  try {
    const latest = (await getDetail(row.id)).data.data;
    await update({ ...latest, sort: nextSort });
    await refresh();
    showSuccessMessage(t('system.topmenu.sortUpdated'));
    await syncTopNavigation();
  } catch {
    showWarningMessage(t('system.topmenu.sortSaveFailed'));
  } finally {
    delete pendingSortValues.value[row.id];
    delete sortingMap.value[row.id];
  }
};

const scheduleSortChange = (row: TopMenuRecord, nextSort?: number) => {
  if (!canEdit.value || sortingMap.value[row.id] || nextSort == null) return;
  pendingSortValues.value[row.id] = nextSort;
  const existing = sortTimers.get(row.id);
  if (existing) clearTimeout(existing);
  const timer = setTimeout(() => {
    sortTimers.delete(row.id);
    void commitSortChange(row, nextSort);
  }, 400);
  sortTimers.set(row.id, timer);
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

const { dirty: isGrantDirty, markClean: markGrantClean } = useFormDirty(grantKeys, {
  enabled: () => grantVisible.value && !grantLoading.value && !grantFailed.value,
});

const clearGrant = () => {
  grantDetail.clear();
  grantTargetIds.value = [];
  grantTarget.value = undefined;
  grantTreeData.value = [];
  grantKeys.value = [];
  grantLinked.value = false;
  markGrantClean([]);
};
const loadGrant = async (row: TopMenuRecord) => {
  const result = await grantDetail.load(row.id);
  if (!result || !grantVisible.value) return;
  grantTreeData.value = result.tree;
  grantKeys.value = result.keys;
  markGrantClean([...result.keys]);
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
    showWarningMessage(t('system.topmenu.selectOneToGrant'));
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
    markGrantClean([...grantKeys.value]);
    grantVisible.value = false;
    clearGrant();
    await refresh();
    showSuccessMessage(t('system.topmenu.grantSaved'));
    await syncTopNavigation();
  } catch {
    // 配置失败时保留勾选状态供重试。
  } finally {
    grantSubmitting.value = false;
  }
};

onMounted(() => {
  if (canList.value) void load();
});

onBeforeUnmount(() => {
  sortTimers.forEach(timer => clearTimeout(timer));
  sortTimers.clear();
});
</script>

<style scoped lang="scss">
.topmenu-management-page {
  min-width: 0;
}

.topmenu-icon {
  margin-right: var(--saber-space-2);
}

.topmenu-selection-bar {
  display: flex;
  flex: 1 1 auto;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  width: 100%;
}

.topmenu-selection-bar__meta {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
}

.topmenu-selection-bar__count {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
}

.topmenu-selection-bar__hint {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
}

.topmenu-selection-bar__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.topmenu-selection-bar__tooltip-wrap {
  display: inline-flex;
}

.topmenu-grant-dialog {
  min-height: 260px;
}

:deep(.el-input-number) {
  width: 100%;
}
</style>
