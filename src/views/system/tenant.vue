<template>
  <page-container layout="workspace">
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

      <list-panel :title="t('system.tenant.listTitle')">
        <template #actions>
          <el-button v-if="canAdd" type="primary" :icon="Plus" @click="openAdd">
            {{ t('common.add') }}
          </el-button>
          <el-button
            v-if="canDelete"
            type="danger"
            plain
            :icon="Delete"
            :disabled="loading"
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
          @selection-change="handleSelectionChange"
        >
          <el-table-column type="selection" fixed="left" width="48" />
          <el-table-column type="index" label="#" fixed="left" width="60" align="center" />
          <el-table-column
            prop="tenantId"
            :label="t('system.tenant.tenantId')"
            min-width="150"
            show-overflow-tooltip
          />
          <el-table-column
            prop="tenantName"
            :label="t('system.tenant.tenantName')"
            min-width="180"
            show-overflow-tooltip
          />
          <el-table-column
            prop="linkman"
            :label="t('system.tenant.linkman')"
            min-width="130"
            show-overflow-tooltip
          />
          <el-table-column
            prop="contactNumber"
            :label="t('system.tenant.contactNumber')"
            min-width="150"
            show-overflow-tooltip
          />
          <el-table-column
            prop="address"
            :label="t('system.tenant.address')"
            min-width="220"
            show-overflow-tooltip
          />
          <el-table-column prop="status" :label="t('common.status')" min-width="100"
            ><template #default="{ row }">{{
              row.status === 1 ? t('common.normal') : t('common.frozen')
            }}</template></el-table-column
          >
          <el-table-column
            v-if="canView || canEdit || canDelete"
            :label="t('common.actions')"
            fixed="right"
            width="170"
            align="center"
          >
            <template #default="{ row }">
              <row-actions
                :show-view="canView"
                :show-edit="canEdit"
                :show-delete="canDelete"
                :disabled="loading || submitting"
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
        destroy-on-close
        @confirm="handleSubmit"
        @cancel="handleDialogCancel"
      >
        <el-alert
          v-if="detailFailed"
          type="error"
          :title="t('system.tenant.loadFailed')"
          :closable="false"
        />
        <el-form
          ref="formRef"
          :model="form"
          :rules="formRules"
          :disabled="mode === 'view' || detailLoading || detailFailed"
          label-width="auto"
        >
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
          <el-form-item :label="t('common.status')"
            ><el-select v-model="form.status"
              ><el-option :label="t('common.normal')" :value="1" /><el-option
                :label="t('common.frozen')"
                :value="2" /></el-select
          ></el-form-item>
          <el-form-item :label="t('system.tenant.address')" prop="address">
            <el-input
              v-model="form.address"
              type="textarea"
              :rows="4"
              :placeholder="t('system.tenant.addressPlaceholder')"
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
import SearchPanel from '@/components/search-panel/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import FormDialog from '@/components/form-dialog/main.vue';
import RowActions from '@/components/row-actions/main.vue';
import { useCrudPermission } from '@/composables/useCrudPermission';
import { usePagedList } from '@/composables/usePagedList';
import { useTableSelection } from '@/composables/useTableSelection';
import { add, getList, info, remove, update } from '@/api/system/tenant';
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
const deleting = ref(false),
  detailLoading = ref(false),
  detailFailed = ref(false);
let detailVersion = 0;
const formRef = ref<InstanceType<typeof ElForm>>();
const tableRef = ref<TableInstance>();

const formRules = computed<FormRules>(() => ({
  tenantName: [
    { required: true, message: t('system.tenant.tenantNamePlaceholder'), trigger: 'blur' },
  ],
  linkman: [{ required: true, message: t('system.tenant.linkmanPlaceholder'), trigger: 'blur' }],
}));

const { data, page, loading, load, search, reset, refresh } = usePagedList<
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

const prepareDialog = (dialogMode: CrudMode, row?: TenantEntity) => {
  mode.value = dialogMode;
  form.value = row ? { ...row } : createInitialForm();
  dialogVisible.value = true;
  nextTick(() => formRef.value?.clearValidate());
};

const openAdd = () => prepareDialog('add');
const openFresh = async (row: TenantEntity, nextMode: CrudMode) => {
  const version = ++detailVersion;
  detailFailed.value = false;
  detailLoading.value = true;
  prepareDialog(nextMode);
  try {
    const current = await info(row.tenantId);
    if (version === detailVersion) form.value = current.data.data;
  } catch {
    if (version === detailVersion) detailFailed.value = true;
  } finally {
    if (version === detailVersion) detailLoading.value = false;
  }
};
const openView = (row: TenantEntity) => void openFresh(row, 'view');
const openEdit = (row: TenantEntity) => {
  if (canEdit.value) void openFresh(row, 'edit');
};

const resetDialogState = () => {
  detailVersion++;
  detailFailed.value = false;
  detailLoading.value = false;
  formRef.value?.clearValidate();
  form.value = createInitialForm();
};

const handleDialogCancel = () => {
  resetDialogState();
};

const handleSubmit = async () => {
  if (
    !canAdd.value ||
    !formRef.value ||
    submitting.value ||
    detailLoading.value ||
    detailFailed.value ||
    mode.value === 'view'
  )
    return;
  const valid = await formRef.value.validate().catch(() => false);
  if (!valid) return;

  submitting.value = true;
  try {
    const payload = { ...form.value };
    const submit = mode.value === 'add' ? add : update;
    await submit(payload);
    dialogVisible.value = false;
    resetDialogState();
    clearTableSelection();
    await refresh();
    ElMessage.success(t('system.common.operationSuccess'));
  } catch {
    // Axios 已处理错误提示，保留弹窗和输入供用户修正后重试。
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
    // 用户取消或接口失败时保留当前列表和选择状态。
  } finally {
    deleting.value = false;
  }
};

const handleRowDelete = (row: TenantEntity) => {
  void confirmDelete(row.id);
};

const handleBatchDelete = () => {
  if (selectedRows.value.length === 0) {
    ElMessage.warning(t('system.common.selectAtLeastOne'));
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
</style>
