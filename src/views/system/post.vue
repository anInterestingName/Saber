<template>
  <page-container
    layout="workspace"
    :title="t('system.post.title')"
    :description="t('system.post.description')"
    :show-breadcrumb="false"
  >
    <div class="post-management-page">
      <search-panel
        :model="searchForm"
        :loading="loading"
        @search="handleSearch"
        @reset="handleReset"
      >
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('system.post.category')">
            <dict-select
              v-model="searchForm.category"
              code="post_category"
              value-type="number"
              :placeholder="t('system.post.categoryPlaceholder')"
            />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('system.post.postCode')">
            <el-input
              v-model="searchForm.postCode"
              clearable
              :placeholder="t('system.post.postCodePlaceholder')"
            />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('system.post.postName')">
            <el-input
              v-model="searchForm.postName"
              clearable
              :placeholder="t('system.post.postNamePlaceholder')"
            />
          </el-form-item>
        </el-col>
      </search-panel>

      <list-panel :title="t('system.post.listTitle')">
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
            v-if="website.tenantMode"
            prop="tenantId"
            :label="t('system.common.tenant')"
            min-width="160"
            show-overflow-tooltip
          >
            <template #default="{ row }">{{ row.tenantId || '-' }}</template>
          </el-table-column>
          <el-table-column prop="category" :label="t('system.post.category')" min-width="130">
            <template #default="{ row }">
              <dict-tag code="post_category" :value="row.category" value-type="number" />
            </template>
          </el-table-column>
          <el-table-column
            prop="postCode"
            :label="t('system.post.postCode')"
            min-width="160"
            show-overflow-tooltip
          />
          <el-table-column
            prop="postName"
            :label="t('system.post.postName')"
            min-width="180"
            show-overflow-tooltip
          />
          <el-table-column prop="sort" :label="t('system.post.sort')" min-width="110" />
          <el-table-column :label="t('common.actions')" fixed="right" width="200" align="center">
            <template #default="{ row }">
              <el-button
                type="primary"
                link
                :icon="View"
                @click="openDetail(row as PostEntity, 'view')"
              >
                {{ t('common.view') }}
              </el-button>
              <el-button
                v-if="canEdit"
                type="primary"
                link
                :icon="Edit"
                :disabled="deleting"
                @click="openDetail(row as PostEntity, 'edit')"
              >
                {{ t('common.edit') }}
              </el-button>
              <el-button
                v-if="canDelete"
                type="danger"
                link
                :icon="Delete"
                :disabled="deleting"
                @click="handleRowDelete(row as PostEntity)"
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
        :entity-name="t('system.post.entityName')"
        :submitting="submitting"
        :loading="detailLoading"
        :confirm-disabled="detailFailed"
        :dirty="dirty"
        :can-edit="canEdit"
        destroy-on-close
        @edit="handleViewEdit"
        @confirm="handleSubmit"
        @cancel="handleDialogCancel"
      >
        <el-alert
          v-if="detailFailed"
          class="dialog-error-alert"
          type="error"
          :closable="false"
          show-icon
        >
          <template #title>
            <div class="dialog-error-alert__content">
              <span>{{ detailErrorMessage || t('system.post.loadFailed') }}</span>
              <el-button type="primary" link :disabled="detailLoading" @click="retryDetail">
                {{ t('common.reload') }}
              </el-button>
            </div>
          </template>
        </el-alert>
        <el-form
          ref="formRef"
          :model="form"
          :rules="formRules"
          :disabled="mode === 'view' || detailLoading || detailFailed"
          label-width="auto"
        >
          <el-row :gutter="24">
            <el-col v-if="website.tenantMode && mode === 'view'" :xs="24" :sm="12">
              <el-form-item :label="t('system.common.tenant')">
                <el-input :model-value="form.tenantId || '-'" disabled />
              </el-form-item>
            </el-col>
            <el-col :xs="24" :sm="12">
              <el-form-item :label="t('system.post.category')" prop="category">
                <dict-select
                  v-model="form.category"
                  code="post_category"
                  value-type="number"
                  :disabled="mode === 'view' || detailLoading || detailFailed"
                  :placeholder="t('system.post.categoryPlaceholder')"
                />
              </el-form-item>
            </el-col>
            <el-col :xs="24" :sm="12">
              <el-form-item :label="t('system.post.postCode')" prop="postCode">
                <el-input
                  v-model="form.postCode"
                  maxlength="100"
                  :placeholder="t('system.post.postCodePlaceholder')"
                />
              </el-form-item>
            </el-col>
            <el-col :xs="24" :sm="12">
              <el-form-item :label="t('system.post.postName')" prop="postName">
                <el-input
                  v-model="form.postName"
                  maxlength="100"
                  :placeholder="t('system.post.postNamePlaceholder')"
                />
              </el-form-item>
            </el-col>
            <el-col :xs="24" :sm="12">
              <el-form-item :label="t('system.post.sort')" prop="sort">
                <el-input-number
                  v-model="form.sort"
                  :min="0"
                  :max="9999"
                  controls-position="right"
                />
              </el-form-item>
            </el-col>
            <el-col :span="24">
              <el-form-item :label="t('system.post.remark')" prop="remark">
                <el-input
                  v-model="form.remark"
                  type="textarea"
                  :rows="4"
                  maxlength="500"
                  show-word-limit
                  :placeholder="t('system.post.remarkPlaceholder')"
                />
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
import { Delete, Edit, Plus, Refresh, View } from '@element-plus/icons-vue';
import { ElForm, ElMessage, ElMessageBox, type FormRules, type TableInstance } from 'element-plus';
import PageContainer from '@/components/page-container/main.vue';
import SearchPanel from '@/components/search-panel/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import FormDialog from '@/components/form-dialog/main.vue';
import DictSelect from '@/components/dict-select/main.vue';
import DictTag from '@/components/dict-tag/main.vue';
import { useCrudPermission } from '@/composables/useCrudPermission';
import { usePagedList } from '@/composables/usePagedList';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import { useTableSelection } from '@/composables/useTableSelection';
import {
  add,
  getFreshPost,
  getList,
  remove,
  update,
  type PostQuery,
  type PostRecord,
} from '@/api/system/post';
import website from '@/config/website';
import type { CrudMode } from '@/types/crud';
import type { PaginationChange } from '@/types/list';

type PostEntity = PostRecord;
type PostForm = Partial<PostEntity>;
type PostListResponse = Awaited<ReturnType<typeof getList>>;

const serializeSnapshot = (record: Partial<PostRecord>) =>
  JSON.stringify({
    id: record.id ?? '',
    category: Number(record.category ?? 1),
    postCode: record.postCode ?? '',
    postName: record.postName ?? '',
    sort: Number(record.sort ?? 0),
    remark: record.remark ?? '',
    status: Number(record.status ?? 1),
  });

const createInitialQuery = (): PostQuery => ({});
const createInitialForm = (): PostForm => ({
  category: undefined,
  postCode: '',
  postName: '',
  sort: 0,
  remark: '',
  status: 1,
});

const { t } = useI18n();
const searchForm = ref<PostQuery>(createInitialQuery());
const form = ref<PostForm>(createInitialForm());
const mode = ref<CrudMode>('add');
const dialogVisible = ref(false);
const submitting = ref(false);
const deleting = ref(false);
const dirty = ref(false);
const initialFormSnapshot = ref('');
const loadedRecordSnapshot = ref('');
const detailRow = ref<PostRecord>();
const detailErrorMessage = ref('');
const formRef = ref<InstanceType<typeof ElForm>>();
const tableRef = ref<TableInstance>();

const formRules = computed<FormRules>(() => ({
  category: [{ required: true, message: t('system.post.categoryPlaceholder'), trigger: 'change' }],
  postCode: [{ required: true, message: t('system.post.postCodePlaceholder'), trigger: 'blur' }],
  postName: [{ required: true, message: t('system.post.postNamePlaceholder'), trigger: 'blur' }],
  sort: [{ required: true, message: t('system.post.sortPlaceholder'), trigger: 'change' }],
}));

const { data, page, loading, load, search, reset, refresh } = usePagedList<
  PostEntity,
  PostQuery,
  PostListResponse
>({
  fetcher: (current, size, query) => getList(current, size, query),
  resolveResponse: response => ({
    records: response.data.data.records,
    total: response.data.data.total,
  }),
  createInitialQuery,
});

const { selectedRows, ids, handleSelectionChange, clearSelection } =
  useTableSelection<PostEntity>();

const {
  add: canAdd,
  edit: canEdit,
  delete: canDelete,
} = useCrudPermission('post', {
  add: 'post:add',
  edit: 'post:add',
  delete: 'post:delete',
});

const detail = useRemoteDetail<PostRecord, PostRecord>(async row => {
  const record = await getFreshPost(row.id, row.postCode);
  if (!record) {
    detailErrorMessage.value = t('system.post.notFound');
    throw new Error(detailErrorMessage.value);
  }
  return record;
});
const { loading: detailLoading, failed: detailFailed } = detail;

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
      !detailFailed.value &&
      JSON.stringify(value) !== initialFormSnapshot.value;
  },
  { deep: true }
);

const handleSearch = () => {
  void search({
    category: searchForm.value.category,
    postCode: searchForm.value.postCode?.trim() || undefined,
    postName: searchForm.value.postName?.trim() || undefined,
  });
};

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
  detailRow.value = undefined;
  detailErrorMessage.value = '';
  dirty.value = false;
  initialFormSnapshot.value = '';
  loadedRecordSnapshot.value = '';
  formRef.value?.clearValidate();
};

const loadDetail = async (row: PostRecord) => {
  detailErrorMessage.value = '';
  const record = await detail.load(row);
  if (!dialogVisible.value) return;
  if (record) {
    form.value = {
      id: record.id,
      tenantId: record.tenantId,
      category: record.category,
      postCode: record.postCode,
      postName: record.postName,
      sort: record.sort,
      remark: record.remark ?? '',
      status: record.status ?? 1,
    };
    initialFormSnapshot.value = JSON.stringify(form.value);
    loadedRecordSnapshot.value = serializeSnapshot(record);
    dirty.value = false;
  } else {
    form.value = createInitialForm();
  }
  await nextTick();
  formRef.value?.clearValidate();
};

const retryDetail = () => {
  if (detailRow.value) void loadDetail(detailRow.value);
};

const openAdd = () => {
  if (!canAdd.value || deleting.value) return;
  resetDialogState();
  mode.value = 'add';
  form.value = createInitialForm();
  initialFormSnapshot.value = JSON.stringify(form.value);
  dialogVisible.value = true;
  nextTick(() => formRef.value?.clearValidate());
};

const openDetail = async (row: PostEntity, dialogMode: 'edit' | 'view') => {
  if (dialogMode === 'edit' && (!canEdit.value || deleting.value)) return;
  resetDialogState();
  detailRow.value = row;
  mode.value = dialogMode;
  form.value = createInitialForm();
  initialFormSnapshot.value = JSON.stringify(form.value);
  dialogVisible.value = true;
  await loadDetail(row);
};

const handleViewEdit = async () => {
  if (!canEdit.value || !detailRow.value || deleting.value) return;
  await loadDetail(detailRow.value);
  if (detailFailed.value || !dialogVisible.value) return;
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
    detailLoading.value ||
    detailFailed.value ||
    mode.value === 'view'
  ) {
    return;
  }
  if (mode.value === 'add' ? !canAdd.value : !canEdit.value) return;
  const valid = await formRef.value.validate().catch(() => false);
  if (!valid) return;

  submitting.value = true;
  try {
    if (mode.value === 'edit' && detailRow.value) {
      const current = await getFreshPost(detailRow.value.id, detailRow.value.postCode);
      if (!current || serializeSnapshot(current) !== loadedRecordSnapshot.value) {
        ElMessage.warning(t('system.post.staleRecord'));
        return;
      }
    }

    const payload: PostForm = { ...form.value };
    delete payload.tenantId;
    const submit = mode.value === 'add' ? add : update;
    await submit(payload);
    dirty.value = false;
    dialogVisible.value = false;
    resetDialogState();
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
    // 用户取消或接口失败时保持当前列表与选中状态。
  } finally {
    deleting.value = false;
  }
};

const handleRowDelete = (row: PostEntity) => {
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
.post-management-page {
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

:deep(.el-table .el-button + .el-button) {
  margin-left: var(--saber-space-1);
}

:deep(.el-input-number) {
  width: 100%;
}
</style>
