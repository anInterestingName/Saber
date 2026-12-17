<template>
  <page-container
    layout="workspace"
    :title="t('system.tenant.title')"
    :description="t('system.tenant.description')"
    :show-breadcrumb="false"
  >
    <div class="tenant-management-page">
      <search-panel
        :model="searchForm"
        :loading="loading"
        @search="handleSearch"
        @reset="handleReset"
      >
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('system.tenant.tenantId')">
            <el-input
              v-model="searchForm.tenantId"
              clearable
              :placeholder="t('system.tenant.tenantIdPlaceholder')"
            />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('system.tenant.tenantName')">
            <el-input
              v-model="searchForm.tenantName"
              clearable
              :placeholder="t('system.tenant.tenantNamePlaceholder')"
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
        <template v-if="canDelete" #selection>
          <div class="tenant-selection-bar">
            <div class="tenant-selection-bar__meta">
              <template v-if="selectedRows.length > 0">
                <span class="tenant-selection-bar__count saber-mono">
                  {{ t('system.common.selectedCount', { count: selectedRows.length }) }}
                </span>
                <el-button type="primary" link @click="clearTableSelection">
                  {{ t('common.listPanel.clearSelection') }}
                </el-button>
              </template>
              <span v-else class="tenant-selection-bar__hint">
                {{ t('system.common.noSelectionHint') }}
              </span>
            </div>
            <el-tooltip
              v-if="selectedRows.length === 0"
              :content="t('system.common.selectAtLeastOne')"
              placement="top"
            >
              <span class="tenant-selection-bar__tooltip-wrap">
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
              :disabled="loading"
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
          @selection-change="handleSelectionChange"
        >
          <el-table-column type="selection" fixed="left" width="48" />
          <el-table-column type="index" label="#" fixed="left" width="60" align="center" />
          <el-table-column :label="t('system.tenant.tenantId')" min-width="150">
            <template #default="{ row }">
              <copy-chip :value="row.tenantId" :label="t('system.tenant.tenantId')" plain mono />
            </template>
          </el-table-column>
          <el-table-column
            prop="tenantName"
            :label="t('system.tenant.tenantName')"
            min-width="180"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <button
                v-if="canView"
                type="button"
                class="saber-table-link"
                @click="openView(row as TenantEntity)"
              >
                {{ row.tenantName }}
              </button>
              <span v-else>{{ row.tenantName }}</span>
            </template>
          </el-table-column>
          <el-table-column
            prop="linkman"
            :label="t('system.tenant.linkman')"
            min-width="130"
            show-overflow-tooltip
          />
          <el-table-column :label="t('system.tenant.contactNumber')" min-width="150">
            <template #default="{ row }">
              <copy-chip
                :value="row.contactNumber"
                :label="t('system.tenant.contactNumber')"
                plain
                mono
              />
            </template>
          </el-table-column>
          <el-table-column
            prop="address"
            :label="t('system.tenant.address')"
            min-width="220"
            show-overflow-tooltip
          />
          <el-table-column prop="status" :label="t('common.status')" min-width="100">
            <template #default="{ row }">
              <status-tag
                :tone="row.status === 1 ? 'success' : 'danger'"
                :label="row.status === 1 ? t('common.normal') : t('common.frozen')"
              />
            </template>
          </el-table-column>
          <el-table-column
            v-if="canView || canEdit || canDelete"
            :label="t('common.actions')"
            fixed="right"
            width="88"
            align="center"
          >
            <template #default="{ row }">
              <row-actions
                :show-view="canView"
                :show-edit="canEdit"
                :show-delete="canDelete"
                :disabled="loading || submitting || deleting"
                @view="openView(row as TenantEntity)"
                @edit="openEdit(row as TenantEntity)"
                @delete="handleRowDelete(row as TenantEntity)"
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
        :entity-name="t('system.tenant.entityName')"
        :submitting="submitting"
        :loading="detailLoading"
        :failed="detailFailed"
        :dirty="dirty"
        :can-edit="canEdit"
        destroy-on-close
        @edit="handleViewEdit"
        @confirm="handleSubmit"
        @cancel="handleDialogCancel"
        @retry="retryDetail"
      >
        <template #failed="{ retry }">
          <el-result
            status="error"
            :title="t('system.tenant.loadFailed')"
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
          <field-value
            :label="t('system.tenant.tenantCode')"
            :value="form.tenantId"
            mono
            copyable
          />
          <field-value :label="t('system.tenant.tenantName')" :value="form.tenantName" />
          <field-value :label="t('system.tenant.linkman')" :value="form.linkman" />
          <field-value
            :label="t('system.tenant.contactNumber')"
            :value="form.contactNumber"
            mono
            copyable
          />
          <field-value :label="t('common.status')" :value="form.status">
            <status-tag
              :tone="form.status === 1 ? 'success' : 'danger'"
              :label="form.status === 1 ? t('common.normal') : t('common.frozen')"
            />
          </field-value>
          <field-value
            :label="t('system.tenant.address')"
            :value="form.address"
            span="full"
            multiline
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
            <el-form-item :label="t('system.tenant.tenantCode')">
              <el-input
                v-model="form.tenantId"
                :disabled="mode !== 'add'"
                :placeholder="t('system.tenant.tenantCodePlaceholder')"
              />
            </el-form-item>
            <el-form-item :label="t('system.tenant.tenantName')" prop="tenantName">
              <el-input
                v-model="form.tenantName"
                :placeholder="t('system.tenant.tenantNamePlaceholder')"
              />
            </el-form-item>
            <el-form-item :label="t('system.tenant.linkman')" prop="linkman">
              <el-input v-model="form.linkman" :placeholder="t('system.tenant.linkmanPlaceholder')" />
            </el-form-item>
            <el-form-item :label="t('system.tenant.contactNumber')" prop="contactNumber">
              <el-input
                v-model="form.contactNumber"
                :placeholder="t('system.tenant.contactNumberPlaceholder')"
              />
            </el-form-item>
            <el-form-item :label="t('common.status')">
              <el-select v-model="form.status" class="tenant-form-control">
                <el-option :label="t('common.normal')" :value="1" />
                <el-option :label="t('common.frozen')" :value="2" />
              </el-select>
            </el-form-item>
          </form-section>
          <form-section :divided="false" :columns="1">
            <el-form-item :label="t('system.tenant.address')" prop="address">
              <el-input
                v-model="form.address"
                type="textarea"
                :rows="4"
                :placeholder="t('system.tenant.addressPlaceholder')"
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
import { Delete, Plus, Refresh } from '@element-plus/icons-vue';
import { ElForm, type FormRules, type TableInstance } from 'element-plus';
import PageContainer from '@/components/page-container/main.vue';
import SearchPanel from '@/components/search-panel/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import FormDialog from '@/components/form-dialog/main.vue';
import FormSection from '@/components/form-section/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import CopyChip from '@/components/copy-chip/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import RowActions from '@/components/row-actions/main.vue';
import { useCrudPermission } from '@/composables/useCrudPermission';
import { useFormDirty } from '@/composables/useFormDirty';
import { usePagedList } from '@/composables/usePagedList';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import { useTableSelection } from '@/composables/useTableSelection';
import { add, getList, info, remove, update } from '@/api/system/tenant';
import { confirmAction, showSuccessMessage, showWarningMessage } from '@/utils/feedback';
import type { CrudMode } from '@/types/crud';
import type { PaginationChange } from '@/types/list';

interface TenantEntity {
  id: string;
  tenantId?: string;
  tenantName?: string;
  linkman?: string;
  contactNumber?: string;
  address?: string;
  status?: number;
}

interface TenantQuery {
  tenantId?: string;
  tenantName?: string;
  linkman?: string;
}

type TenantForm = Partial<TenantEntity>;
type TenantListResponse = Awaited<ReturnType<typeof getList>>;

const createInitialQuery = (): TenantQuery => ({});
const createInitialForm = (): TenantForm => ({
  tenantName: '',
  linkman: '',
  contactNumber: '',
  address: '',
  status: 1,
});

const { t } = useI18n();
const searchForm = ref<TenantQuery>(createInitialQuery());
const form = ref<TenantForm>(createInitialForm());
const mode = ref<CrudMode>('add');
const dialogVisible = ref(false);
const submitting = ref(false);
const deleting = ref(false);
const detailTargetTenantId = ref<string>();
const formRef = ref<InstanceType<typeof ElForm>>();
const tableRef = ref<TableInstance>();

const detail = useRemoteDetail<TenantEntity, string>(async tenantId => {
  const response = await info(tenantId);
  return response.data.data as TenantEntity;
});
const { loading: detailLoading, failed: detailFailed } = detail;

const { dirty, markClean } = useFormDirty(form, {
  enabled: () =>
    dialogVisible.value && mode.value !== 'view' && !detailLoading.value && !detailFailed.value,
});

const formRules = computed<FormRules>(() => ({
  tenantName: [
    { required: true, message: t('system.tenant.tenantNamePlaceholder'), trigger: 'blur' },
  ],
  linkman: [{ required: true, message: t('system.tenant.linkmanPlaceholder'), trigger: 'blur' }],
}));

const { data, page, loading, failed, load, search, reset, refresh } = usePagedList<
  TenantEntity,
  TenantQuery,
  TenantListResponse
>({
  fetcher: (current, size, query) => getList(current, size, query),
  resolveResponse: response => ({
    records: response.data.data.records,
    total: response.data.data.total,
  }),
  createInitialQuery,
});
const { selectedRows, ids, handleSelectionChange, clearSelection } =
  useTableSelection<TenantEntity>();
const {
  add: canAdd,
  view: canView,
  edit: canEdit,
  delete: canDelete,
} = useCrudPermission('tenant', {
  add: 'tenant:add',
  edit: 'tenant:add',
  view: 'tenant:list',
  delete: 'tenant:delete',
});

const clearTableSelection = () => {
  clearSelection();
  tableRef.value?.clearSelection();
};

watch(data, clearTableSelection, { flush: 'post' });

const handleSearch = () => {
  void search({ ...searchForm.value });
};

const handleReset = () => {
  searchForm.value = createInitialQuery();
  void reset();
};

const handlePageChange = (nextPage: PaginationChange) => {
  page.value = { ...page.value, ...nextPage };
  void load();
};

const loadDetail = async (tenantId: string) => {
  const record = await detail.load(tenantId);
  if (!dialogVisible.value || !record) return;
  form.value = { ...record };
  markClean(form.value);
  await nextTick();
  formRef.value?.clearValidate();
};

const retryDetail = () => {
  if (detailTargetTenantId.value) void loadDetail(detailTargetTenantId.value);
};

const resetDialogState = () => {
  detail.clear();
  detailTargetTenantId.value = undefined;
  const initial = createInitialForm();
  form.value = initial;
  markClean(initial);
  formRef.value?.clearValidate();
};

const openAdd = () => {
  if (!canAdd.value) return;
  resetDialogState();
  mode.value = 'add';
  dialogVisible.value = true;
  nextTick(() => formRef.value?.clearValidate());
};

const openFresh = async (row: TenantEntity, nextMode: CrudMode) => {
  if (!row.tenantId) return;
  resetDialogState();
  detailTargetTenantId.value = row.tenantId;
  mode.value = nextMode;
  dialogVisible.value = true;
  await loadDetail(row.tenantId);
};

const openView = (row: TenantEntity) => {
  if (canView.value) void openFresh(row, 'view');
};

const openEdit = (row: TenantEntity) => {
  if (canEdit.value) void openFresh(row, 'edit');
};

const handleViewEdit = async () => {
  if (!canEdit.value || !detailTargetTenantId.value) return;
  await loadDetail(detailTargetTenantId.value);
  if (detailFailed.value || !dialogVisible.value) return;
  mode.value = 'edit';
  markClean(form.value);
  nextTick(() => formRef.value?.clearValidate());
};

const handleDialogCancel = () => {
  resetDialogState();
};

const handleSubmit = async () => {
  const hasSubmitPermission = mode.value === 'add' ? canAdd.value : canEdit.value;
  if (
    !hasSubmitPermission ||
    !formRef.value ||
    submitting.value ||
    detailLoading.value ||
    detailFailed.value ||
    mode.value === 'view'
  ) {
    return;
  }
  const valid = await formRef.value.validate().catch(() => false);
  if (!valid) return;

  submitting.value = true;
  try {
    const payload = { ...form.value };
    const submit = mode.value === 'add' ? add : update;
    await submit(payload);
    markClean(form.value);
    dialogVisible.value = false;
    resetDialogState();
    clearTableSelection();
    await refresh();
    showSuccessMessage(t('system.common.operationSuccess'));
  } catch {
    // Axios 已处理错误提示，保留弹窗和输入供用户修正后重试。
  } finally {
    submitting.value = false;
  }
};

const confirmDelete = async (deleteIds: string, targetName?: string) => {
  if (!canDelete.value || deleting.value || !deleteIds) return;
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
  } catch {
    // 用户取消或接口失败时保留当前列表和选择状态。
  } finally {
    deleting.value = false;
  }
};

const handleRowDelete = (row: TenantEntity) => {
  void confirmDelete(row.id, row.tenantName || row.tenantId);
};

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
.tenant-management-page {
  min-width: 0;
}

.tenant-selection-bar {
  display: flex;
  flex: 1 1 auto;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  width: 100%;
}

.tenant-selection-bar__meta {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
}

.tenant-selection-bar__count {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
}

.tenant-selection-bar__hint {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
}

.tenant-selection-bar__tooltip-wrap {
  display: inline-flex;
}

.tenant-form-control {
  width: 100%;
}
</style>
