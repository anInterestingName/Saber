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
          <el-form-item :label="t('system.post.category')" prop="category">
            <dict-select
              v-model="searchForm.category"
              code="post_category"
              value-type="number"
              :placeholder="t('system.post.categoryPlaceholder')"
            />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('system.post.postCode')" prop="postCode">
            <el-input
              v-model="searchForm.postCode"
              clearable
              :placeholder="t('system.post.postCodePlaceholder')"
            />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('system.post.postName')" prop="postName">
            <el-input
              v-model="searchForm.postName"
              clearable
              :placeholder="t('system.post.postNamePlaceholder')"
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
          <div class="post-selection-bar">
            <div class="post-selection-bar__meta">
              <template v-if="selectedRows.length > 0">
                <span class="post-selection-bar__count saber-mono">
                  {{ t('system.common.selectedCount', { count: selectedRows.length }) }}
                </span>
                <el-button type="primary" link @click="clearTableSelection">
                  {{ t('common.listPanel.clearSelection') }}
                </el-button>
              </template>
              <span v-else class="post-selection-bar__hint">
                {{ t('system.common.noSelectionHint') }}
              </span>
            </div>
            <el-tooltip
              v-if="selectedRows.length === 0"
              :content="t('system.common.selectAtLeastOne')"
              placement="top"
            >
              <span class="post-selection-bar__tooltip-wrap">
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
          @selection-change="handleSelectionChange"
        >
          <el-table-column type="selection" fixed="left" width="48" />
          <el-table-column type="index" label="#" fixed="left" width="60" align="center" />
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
          <el-table-column prop="category" :label="t('system.post.category')" min-width="130">
            <template #default="{ row }">
              <dict-tag code="post_category" :value="row.category" value-type="number" />
            </template>
          </el-table-column>
          <el-table-column :label="t('system.post.postCode')" min-width="160">
            <template #default="{ row }">
              <copy-chip :value="row.postCode" :label="t('system.post.postCode')" plain mono />
            </template>
          </el-table-column>
          <el-table-column
            prop="postName"
            :label="t('system.post.postName')"
            min-width="180"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <button
                type="button"
                class="saber-table-link"
                @click="openDetail(row as PostEntity, 'view')"
              >
                {{ row.postName }}
              </button>
            </template>
          </el-table-column>
          <el-table-column prop="sort" :label="t('system.post.sort')" min-width="110" />
          <el-table-column :label="t('common.actions')" fixed="right" width="88" align="center">
            <template #default="{ row }">
              <row-actions
                :show-view="true"
                :show-edit="canEdit"
                :show-delete="canDelete"
                :disabled="deleting"
                @view="openDetail(row as PostEntity, 'view')"
                @edit="openDetail(row as PostEntity, 'edit')"
                @delete="handleRowDelete(row as PostEntity)"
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
        :entity-name="t('system.post.entityName')"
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
            :title="detailErrorMessage || t('system.post.loadFailed')"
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
            v-if="website.tenantMode"
            :label="t('system.common.tenant')"
            :value="form.tenantId"
            mono
          />
          <field-value :label="t('system.post.category')" :value="form.category">
            <dict-tag code="post_category" :value="form.category" value-type="number" />
          </field-value>
          <field-value :label="t('system.post.postCode')" :value="form.postCode" mono copyable />
          <field-value :label="t('system.post.postName')" :value="form.postName" />
          <field-value :label="t('system.post.sort')" :value="form.sort" mono />
          <field-value
            :label="t('system.post.remark')"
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
          :disabled="detailLoading || detailFailed"
          label-width="auto"
        >
          <form-section :title="t('system.common.basicInfo')" :columns="2">
            <el-form-item :label="t('system.post.category')" prop="category">
              <dict-select
                v-model="form.category"
                code="post_category"
                value-type="number"
                :disabled="detailLoading || detailFailed"
                :placeholder="t('system.post.categoryPlaceholder')"
              />
            </el-form-item>
            <el-form-item :label="t('system.post.postCode')" prop="postCode">
              <el-input
                v-model="form.postCode"
                maxlength="100"
                :placeholder="t('system.post.postCodePlaceholder')"
              />
            </el-form-item>
            <el-form-item :label="t('system.post.postName')" prop="postName">
              <el-input
                v-model="form.postName"
                maxlength="100"
                :placeholder="t('system.post.postNamePlaceholder')"
              />
            </el-form-item>
            <el-form-item :label="t('system.post.sort')" prop="sort">
              <el-input-number
                v-model="form.sort"
                :min="0"
                :max="9999"
                controls-position="right"
              />
            </el-form-item>
          </form-section>
          <form-section :divided="false" :columns="1">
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
import RowActions from '@/components/row-actions/main.vue';
import DictSelect from '@/components/dict-select/main.vue';
import DictTag from '@/components/dict-tag/main.vue';
import { useCrudPermission } from '@/composables/useCrudPermission';
import { useFormDirty } from '@/composables/useFormDirty';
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
import { confirmAction, showSuccessMessage, showWarningMessage } from '@/utils/feedback';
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

const { data, page, loading, failed, load, search, reset, refresh } = usePagedList<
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

const { dirty, markClean } = useFormDirty(form, {
  enabled: () =>
    dialogVisible.value && mode.value !== 'view' && !detailLoading.value && !detailFailed.value,
});

const clearTableSelection = () => {
  clearSelection();
  tableRef.value?.clearSelection();
};

watch(data, clearTableSelection, { flush: 'post' });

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
  loadedRecordSnapshot.value = '';
  const initial = createInitialForm();
  form.value = initial;
  markClean(initial);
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
    loadedRecordSnapshot.value = serializeSnapshot(record);
    markClean(form.value);
  } else {
    const initial = createInitialForm();
    form.value = initial;
    markClean(initial);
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
  dialogVisible.value = true;
  nextTick(() => formRef.value?.clearValidate());
};

const openDetail = async (row: PostEntity, dialogMode: 'edit' | 'view') => {
  if (dialogMode === 'edit' && (!canEdit.value || deleting.value)) return;
  resetDialogState();
  detailRow.value = row;
  mode.value = dialogMode;
  dialogVisible.value = true;
  await loadDetail(row);
};

const handleViewEdit = async () => {
  if (!canEdit.value || !detailRow.value || deleting.value) return;
  await loadDetail(detailRow.value);
  if (detailFailed.value || !dialogVisible.value) return;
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
        showWarningMessage(t('system.post.staleRecord'));
        return;
      }
    }

    const payload: PostForm = { ...form.value };
    delete payload.tenantId;
    const submit = mode.value === 'add' ? add : update;
    await submit(payload);
    markClean(form.value);
    dialogVisible.value = false;
    resetDialogState();
    showSuccessMessage(t('system.common.operationSuccess'));
    clearTableSelection();
    await refresh();
  } catch {
    // Axios 已处理错误提示，保留弹窗和输入供用户修正后重试。
  } finally {
    submitting.value = false;
  }
};

const confirmDelete = async (deleteIds: string, targetName?: string) => {
  if (!canDelete.value || deleting.value || submitting.value || !deleteIds) return;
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
    // 用户取消或接口失败时保持当前列表与选中状态。
  } finally {
    deleting.value = false;
  }
};

const handleRowDelete = (row: PostEntity) => {
  void confirmDelete(row.id, row.postName || row.postCode);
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
.post-management-page {
  min-width: 0;
}

.post-selection-bar {
  display: flex;
  flex: 1 1 auto;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  width: 100%;
}

.post-selection-bar__meta {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
}

.post-selection-bar__count {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
}

.post-selection-bar__hint {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
}

.post-selection-bar__tooltip-wrap {
  display: inline-flex;
}

:deep(.el-input-number) {
  width: 100%;
}
</style>
