<template>
  <page-container
    class="param-management-page"
    layout="workspace"
    :title="t('system.param.title')"
    :description="t('system.param.description')"
    :show-breadcrumb="false"
  >
    <el-result
      v-if="!canList"
      icon="warning"
      :title="t('system.param.noPermissionTitle')"
      :sub-title="t('system.param.noPermissionSubTitle')"
    />
    <template v-else>
      <search-panel
        :model="searchForm"
        :loading="loading"
        @search="handleSearch"
        @reset="handleReset"
      >
        <el-col :xs="24" :sm="12" :md="8">
          <el-form-item :label="t('system.param.paramName')">
            <el-input
              v-model="searchForm.paramName"
              clearable
              :placeholder="t('system.param.paramNamePlaceholder')"
            />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12" :md="8">
          <el-form-item :label="t('system.param.paramKey')">
            <el-input
              v-model="searchForm.paramKey"
              clearable
              :placeholder="t('system.param.paramKeyPlaceholder')"
            />
          </el-form-item>
        </el-col>
      </search-panel>

      <list-panel :title="t('system.param.listTitle')">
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
          @selection-change="handleSelectionChange"
        >
          <el-table-column type="selection" fixed="left" width="48" />
          <el-table-column type="index" label="#" fixed="left" width="60" align="center" />
          <el-table-column
            prop="paramName"
            :label="t('system.param.paramName')"
            min-width="200"
            show-overflow-tooltip
          />
          <el-table-column
            prop="paramKey"
            :label="t('system.param.paramKey')"
            min-width="220"
            show-overflow-tooltip
          />
          <el-table-column
            prop="paramValue"
            :label="t('system.param.paramValue')"
            min-width="260"
            show-overflow-tooltip
          />
          <el-table-column
            v-if="canView || canEdit || canDelete"
            :label="t('common.actions')"
            fixed="right"
            width="200"
            align="center"
          >
            <template #default="{ row }">
              <el-button
                v-if="canView"
                type="primary"
                link
                :icon="View"
                @click="openView(row as ParamEntity)"
              >
                {{ t('common.view') }}
              </el-button>
              <el-button
                v-if="canEdit"
                type="primary"
                link
                :icon="Edit"
                @click="openEdit(row as ParamEntity)"
              >
                {{ t('common.edit') }}
              </el-button>
              <el-button
                v-if="canDelete"
                type="danger"
                link
                :icon="Delete"
                @click="handleRowDelete(row as ParamEntity)"
              >
                {{ t('common.delete') }}
              </el-button>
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
        :entity-name="t('system.param.entityName')"
        size="sm"
        :subtitle="
          mode === 'view' ? t('system.param.viewSubtitle') : t('system.param.editSubtitle')
        "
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
        <detail-section v-if="mode === 'view'" :title="t('system.common.basicInfo')" :columns="1">
          <field-value :label="t('system.param.paramName')" :value="form.paramName" />
          <field-value :label="t('system.param.paramKey')" :value="form.paramKey" copyable />
          <field-value :label="t('system.param.paramValue')" :value="form.paramValue" multiline />
        </detail-section>
        <el-form v-else ref="formRef" :model="form" :rules="formRules" label-width="auto">
          <form-section :title="t('system.common.basicInfo')" :columns="1">
            <el-form-item :label="t('system.param.paramName')" prop="paramName">
              <el-input
                v-model="form.paramName"
                maxlength="100"
                :placeholder="t('system.param.paramNamePlaceholder')"
              />
            </el-form-item>
            <el-form-item :label="t('system.param.paramKey')" prop="paramKey">
              <el-input
                v-model="form.paramKey"
                maxlength="100"
                :placeholder="t('system.param.paramKeyPlaceholder')"
              />
            </el-form-item>
            <el-form-item :label="t('system.param.paramValue')" prop="paramValue">
              <el-input
                v-model="form.paramValue"
                type="textarea"
                :rows="4"
                maxlength="1000"
                show-word-limit
                :placeholder="t('system.param.paramValuePlaceholder')"
              />
            </el-form-item>
          </form-section>
        </el-form>
      </form-dialog>
    </template>
  </page-container>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Delete, Edit, Plus, Refresh, View } from '@element-plus/icons-vue';
import { ElForm, ElMessage, ElMessageBox, type FormRules, type TableInstance } from 'element-plus';
import SearchPanel from '@/components/search-panel/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import FormDialog from '@/components/form-dialog/main.vue';
import PageContainer from '@/components/page-container/main.vue';
import FormSection from '@/components/form-section/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import { useCrudPermission } from '@/composables/useCrudPermission';
import { usePagedList } from '@/composables/usePagedList';
import { useTableSelection } from '@/composables/useTableSelection';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import { add, getFreshRecord, getList, remove, update, type ParamRecord } from '@/api/system/param';
import type { CrudMode } from '@/types/crud';
import type { PaginationChange } from '@/types/list';

type ParamEntity = ParamRecord;

interface ParamQuery {
  paramName?: string;
  paramKey?: string;
}

type ParamForm = Partial<ParamEntity>;
type ParamListResponse = Awaited<ReturnType<typeof getList>>;

const createInitialQuery = (): ParamQuery => ({});
const createInitialForm = (): ParamForm => ({
  paramName: '',
  paramKey: '',
  paramValue: '',
});

const { t } = useI18n();
const searchForm = ref<ParamQuery>(createInitialQuery());
const form = ref<ParamForm>(createInitialForm());
const mode = ref<CrudMode>('add');
const dialogVisible = ref(false);
const submitting = ref(false);
const deleting = ref(false);
const dirty = ref(false);
const initialFormSnapshot = ref('');
const formRef = ref<InstanceType<typeof ElForm>>();
const tableRef = ref<TableInstance>();
const detailRow = ref<ParamRecord>();
const detail = useRemoteDetail<ParamRecord, ParamRecord>(async row => {
  const record = await getFreshRecord(row.id, row.paramKey);
  if (!record) throw new Error(t('system.param.notFound'));
  return record;
});
const { loading: detailLoading, failed: detailFailed } = detail;

const formRules = computed<FormRules>(() => ({
  paramName: [
    { required: true, message: t('system.param.paramNamePlaceholder'), trigger: 'blur' },
  ],
  paramKey: [{ required: true, message: t('system.param.paramKeyPlaceholder'), trigger: 'blur' }],
  paramValue: [
    { required: true, message: t('system.param.paramValuePlaceholder'), trigger: 'blur' },
  ],
}));

const { data, page, loading, load, search, reset, refresh } = usePagedList<
  ParamEntity,
  ParamQuery,
  ParamListResponse
>({
  fetcher: (current, size, query) => getList(current, size, query),
  resolveResponse: response => ({
    records: response.data.data.records,
    total: response.data.data.total,
  }),
  createInitialQuery,
});
const { selectedRows, ids, handleSelectionChange, clearSelection } =
  useTableSelection<ParamEntity>();
const {
  list: canList,
  add: canAdd,
  view: canView,
  edit: canEdit,
  delete: canDelete,
} = useCrudPermission('param', {
  list: 'param:list',
  view: 'param:list',
  add: 'param:add',
  // 当前后端新增/修改共享 submit，并统一要求 param:add。
  edit: 'param:add',
  delete: 'param:delete',
});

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
      JSON.stringify(value) !== initialFormSnapshot.value;
  },
  { deep: true }
);

const handleSearch = () => {
  if (!canList.value) return;
  void search({ ...searchForm.value });
};

const handleReset = () => {
  if (!canList.value) return;
  searchForm.value = createInitialQuery();
  void reset();
};

const handlePageChange = (nextPage: PaginationChange) => {
  if (!canList.value) return;
  page.value = { ...page.value, ...nextPage };
  void load();
};

const loadDetail = async (row: ParamRecord) => {
  const record = await detail.load(row);
  if (!record || !dialogVisible.value) return;
  form.value = { ...record };
  initialFormSnapshot.value = JSON.stringify(form.value);
  dirty.value = false;
};

const retryDetail = () => {
  if (detailRow.value) void loadDetail(detailRow.value);
};

const prepareDialog = (dialogMode: CrudMode, row?: ParamEntity) => {
  detail.clear();
  detailRow.value = row;
  mode.value = dialogMode;
  form.value = createInitialForm();
  initialFormSnapshot.value = JSON.stringify(form.value);
  dirty.value = false;
  dialogVisible.value = true;
  nextTick(() => formRef.value?.clearValidate());
  if (row) void loadDetail(row);
};

const openAdd = () => {
  if (canAdd.value && !deleting.value) prepareDialog('add');
};
const openView = (row: ParamEntity) => {
  if (canView.value) prepareDialog('view', row);
};
const openEdit = (row: ParamEntity) => {
  if (canEdit.value && !deleting.value) prepareDialog('edit', row);
};

const handleViewEdit = async () => {
  if (!canEdit.value || !detailRow.value) return;
  await loadDetail(detailRow.value);
  if (detailFailed.value || !dialogVisible.value) return;
  mode.value = 'edit';
  initialFormSnapshot.value = JSON.stringify(form.value);
  dirty.value = false;
  nextTick(() => formRef.value?.clearValidate());
};

const handleDialogCancel = () => {
  detail.clear();
  detailRow.value = undefined;
  dirty.value = false;
  initialFormSnapshot.value = '';
  formRef.value?.clearValidate();
};

const handleSubmit = async () => {
  if (
    !formRef.value ||
    submitting.value ||
    deleting.value ||
    detailLoading.value ||
    detailFailed.value ||
    mode.value === 'view'
  )
    return;
  if (mode.value === 'add' ? !canAdd.value : !canEdit.value) return;
  const valid = await formRef.value.validate().catch(() => false);
  if (!valid) return;

  submitting.value = true;
  try {
    if (mode.value === 'edit' && detailRow.value) {
      const current = await getFreshRecord(detailRow.value.id, detailRow.value.paramKey);
      if (!current || JSON.stringify(current) !== initialFormSnapshot.value) {
        ElMessage.warning(t('system.param.staleRecord'));
        return;
      }
    }
    const submit = mode.value === 'add' ? add : update;
    await submit({ ...form.value });
    dirty.value = false;
    dialogVisible.value = false;
    ElMessage.success(t('system.common.operationSuccess'));
    clearTableSelection();
    await refresh();
  } catch {
    // Axios 已处理错误提示，保留弹窗和输入供用户修正后重试。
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
    // 用户取消或接口失败时保持当前列表状态。
  } finally {
    deleting.value = false;
  }
};

const handleRowDelete = (row: ParamEntity) => {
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
  if (canList.value) void load();
});
watch(canList, allowed => {
  if (allowed) void load();
  else {
    detail.clear();
    data.value = [];
    dialogVisible.value = false;
    clearTableSelection();
  }
});
</script>

<style scoped lang="scss">
.param-management-page {
  min-width: 0;
}

:deep(.el-table .el-button + .el-button) {
  margin-left: var(--saber-space-1);
}
</style>
