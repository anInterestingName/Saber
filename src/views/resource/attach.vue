<template>
  <page-container
    layout="workspace"
    :title="t('resource.attach.title')"
    :description="t('resource.attach.description')"
    :show-breadcrumb="false"
  >
    <search-panel
      :model="filters"
      :loading="loading"
      @search="handleSearch"
      @reset="resetSearch"
    >
      <el-col :xs="24" :sm="12" :md="8">
        <el-form-item :label="t('resource.attach.fileName')">
          <el-input v-model="filters.original_name" clearable />
        </el-form-item>
      </el-col>
      <el-col :xs="24" :sm="12" :md="8">
        <el-form-item :label="t('resource.attach.extension')">
          <el-input
            v-model="filters.extension"
            :placeholder="t('resource.attach.extensionPlaceholder')"
            clearable
          />
        </el-form-item>
      </el-col>
    </search-panel>

    <list-panel
      :selected-count="selectedRows.length"
      :failed="listFailed"
      :loading="loading"
      @clear-selection="clearTableSelection"
      @retry="refresh"
    >
      <template #actions>
        <el-button
          v-if="canDelete"
          type="danger"
          plain
          :icon="Delete"
          :loading="deleting"
          :disabled="deleting || selectedIds.length === 0"
          @click="remove(selectedIds.map(String))"
        >
          {{ t('resource.attach.deleteSelected') }}
        </el-button>
      </template>
      <template #tools>
        <el-tooltip :content="t('common.refresh')" placement="top">
          <el-button
            circle
            :icon="Refresh"
            :loading="loading"
            :disabled="deleting"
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
        <el-table-column v-if="canDelete" type="selection" width="48" />
        <el-table-column
          prop="original_name"
          :label="t('resource.attach.fileName')"
          min-width="220"
          show-overflow-tooltip
        >
          <template #default="{ row }">
            <el-button
              v-if="isPreviewable(row as Attachment) && row.storage_state !== 'unbound'"
              type="primary"
              link
              class="attach-name-link"
              @click="openPreview(row as Attachment)"
            >
              {{ row.original_name }}
            </el-button>
            <span v-else>{{ row.original_name }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="extension" :label="t('resource.attach.extension')" min-width="100">
          <template #default="{ row }">
            <span class="saber-mono">{{ row.extension || '—' }}</span>
          </template>
        </el-table-column>
        <el-table-column :label="t('resource.attach.byteSize')" min-width="120">
          <template #default="{ row }">
            <el-tooltip
              :content="`${Number(row.attach_size ?? 0).toLocaleString()} B`"
              placement="top"
            >
              <span class="saber-mono">{{
                formatBytes(row.attach_size != null ? String(row.attach_size) : undefined)
              }}</span>
            </el-tooltip>
          </template>
        </el-table-column>
        <el-table-column
          prop="create_time"
          :label="t('resource.attach.uploadTime')"
          min-width="176"
        >
          <template #default="{ row }">
            <span class="saber-mono">{{ row.create_time || '—' }}</span>
          </template>
        </el-table-column>
        <el-table-column :label="t('resource.attach.storageOwner')" min-width="200">
          <template #default="{ row }">
            <div v-if="row.storage_state === 'config'" class="attach-storage">
              <status-tag tone="success" :dot="false" :label="resolveStorageLabel(row.storage_config_id)" />
            </div>
            <status-tag
              v-else-if="row.storage_state === 'default'"
              tone="neutral"
              :label="t('resource.attach.systemDefault')"
            />
            <status-tag
              v-else
              tone="warning"
              :label="t('resource.attach.unboundStorage')"
            />
          </template>
        </el-table-column>
        <el-table-column :label="t('common.actions')" fixed="right" width="236" align="center">
          <template #default="{ row }">
            <row-actions
              :actions="getRowActions(row as Attachment)"
              :disabled="deleting"
              :max-inline="3"
              @action="key => handleRowAction(key, row as Attachment)"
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
      v-model="bindingVisible"
      mode="edit"
      :entity-name="t('resource.attach.bindingEntity')"
      :subtitle="t('resource.attach.bindingAlert')"
      :submitting="bindingSubmitting"
      :dirty="bindingDirty"
      size="sm"
      destroy-on-close
      @confirm="bind"
      @cancel="resetBinding"
    >
      <el-form ref="bindingFormRef" :model="binding" :rules="bindingRules" label-width="auto">
        <el-form-item :label="t('resource.attach.attachmentLabel')">
          <span>{{ bindingName }}</span>
        </el-form-item>
        <el-form-item :label="t('resource.attach.storageId')" prop="storageId">
          <el-select
            v-model="binding.storageId"
            filterable
            :loading="ossLoading"
            :placeholder="t('resource.attach.storageIdPlaceholder')"
          >
            <el-option :label="t('resource.attach.storageDefaultOption')" value="0" />
            <el-option
              v-for="item in ossOptions"
              :key="item.id"
              :label="
                t('resource.attach.storageOptionFormat', {
                  code: item.oss_code,
                  driver: item.category,
                  id: item.id,
                })
              "
              :value="String(item.id)"
            />
          </el-select>
          <inline-hint
            v-if="ossFailed"
            tone="danger"
            :text="t('resource.attach.storageOptionsLoadFailed')"
            :action-text="t('common.reload')"
            @action="loadOssOptions"
          />
        </el-form-item>
      </el-form>
    </form-dialog>

    <batch-result-dialog
      v-model="batchResultVisible"
      :title="t('resource.attach.partialDeleteWarning')"
      :total="lastBatchTotal"
      :success-count="lastBatchSuccess"
      :items="batchResultItems"
      show-retry
      :retrying="deleting"
      @retry="retryFailedDeletes"
    />

    <app-dialog
      v-model="previewVisible"
      :title="previewName || t('resource.attach.previewTitle')"
      size="lg"
      :loading="previewLoading"
      :failed="previewFailed"
      @retry="retryPreview"
      @close="clearPreview"
    >
      <div class="attach-preview-body">
        <el-image
          v-if="previewKind === 'image' && previewUrl"
          class="attach-preview-image"
          :src="previewUrl"
          fit="contain"
          :preview-src-list="[previewUrl]"
        />
        <iframe
          v-else-if="previewKind === 'pdf' && previewUrl"
          class="attach-preview-frame"
          :title="previewName"
          :src="previewUrl"
        />
        <el-empty v-else :description="t('resource.attach.previewUnsupported')" />
      </div>
      <template #footer="{ close }">
        <el-button @click="close">{{ t('common.close') }}</el-button>
      </template>
    </app-dialog>
  </page-container>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Delete, Download, Link, Refresh, View } from '@element-plus/icons-vue';
import {
  type FormInstance,
  type FormRules,
  type TableInstance,
} from 'element-plus';
import PageContainer from '@/components/page-container/main.vue';
import AppDialog from '@/components/app-dialog/main.vue';
import BatchResultDialog, {
  type BatchResultItem,
} from '@/components/batch-result-dialog/main.vue';
import FormDialog from '@/components/form-dialog/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import SearchPanel from '@/components/search-panel/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import RowActions, { type RowActionItem } from '@/components/row-actions/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { confirmAction, notifyAction, showSuccessMessage } from '@/utils/feedback';
import { useFormDirty } from '@/composables/useFormDirty';
import { usePagedList } from '@/composables/usePagedList';
import { useRemoteOptions } from '@/composables/useRemoteOptions';
import { useTableSelection } from '@/composables/useTableSelection';
import { useCrudPermission } from '@/composables/useCrudPermission';
import {
  getAttachList,
  getOssList,
  removeAttaches,
  bindAttachmentStorage,
  type Attachment,
  type DeleteResult,
  type OssConfig,
} from '@/api/resource/management';
import { resolveResourceLink, resourceLink } from '@/api/resource/file';
import request from '@/axios';
import { formatBytes } from '@/utils/formatBytes';
import { getAuthSession, isSessionCurrent } from '@/utils/session';

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp', 'avif']);

const { t } = useI18n();
const tableRef = ref<TableInstance>();
const filters = ref({ original_name: '', extension: '' });

const {
  data,
  page,
  loading,
  failed: listFailed,
  load,
  search,
  reset,
  refresh,
  handlePageChange,
} = usePagedList({
  fetcher: getAttachList,
  resolveResponse: res => res.data.data,
  createInitialQuery: () => ({ original_name: '', extension: '' }),
});

const { selectedRows, selectedIds, clearSelection, handleSelectionChange } =
  useTableSelection<Attachment>(undefined, tableRef);
const { delete: canDelete } = useCrudPermission('attach', { delete: 'attach:delete' });
const { add: canConfigure } = useCrudPermission('oss', { add: 'oss:add' });
const canBind = computed(() => canDelete.value && canConfigure.value);

const {
  options: ossOptions,
  loading: ossLoading,
  failed: ossFailed,
  load: loadOssOptions,
} = useRemoteOptions<OssConfig>(async () => {
  const res = await getOssList(1, 100, {}, { silentError: true });
  return res.data.data.records;
});

const ossCodeMap = computed(() => {
  const map = new Map<string, string>();
  ossOptions.value.forEach(item => {
    if (item.id) map.set(String(item.id), `${item.oss_code} (${item.category})`);
  });
  return map;
});

const resolveStorageLabel = (configId?: string) => {
  if (!configId) return '—';
  return ossCodeMap.value.get(String(configId)) ?? String(configId);
};

const bindingVisible = ref(false);
const bindingSubmitting = ref(false);
const binding = ref({ id: '', storageId: '' });
const bindingName = ref('');
const bindingFormRef = ref<FormInstance>();

const { dirty: bindingDirty, markClean: markBindingClean } = useFormDirty(binding, {
  enabled: () => bindingVisible.value,
});

const bindingRules = computed<FormRules>(() => ({
  storageId: [
    {
      required: true,
      message: t('resource.attach.storageIdRequired'),
      trigger: 'change',
    },
  ],
}));

const openBinding = (row: Attachment) => {
  binding.value = { id: row.id, storageId: '' };
  bindingName.value = row.original_name;
  markBindingClean();
  bindingVisible.value = true;
  if (ossOptions.value.length === 0) void loadOssOptions();
};

const resetBinding = () => {
  binding.value = { id: '', storageId: '' };
  bindingName.value = '';
  markBindingClean();
  bindingFormRef.value?.clearValidate();
};

const bind = async () => {
  if (bindingSubmitting.value) return;
  if (!(await bindingFormRef.value?.validate().catch(() => false))) return;
  const confirmed = await confirmAction({
    title: t('resource.attach.bindConfirmTitle'),
    message: t('resource.attach.bindConfirmMessage'),
    type: 'warning',
    confirmText: t('common.confirm'),
    cancelText: t('common.cancel'),
  });
  if (!confirmed) return;
  bindingSubmitting.value = true;
  try {
    await bindAttachmentStorage(binding.value.id, binding.value.storageId);
    markBindingClean();
    bindingVisible.value = false;
    resetBinding();
    showSuccessMessage(t('resource.attach.bindSuccess'));
    await refresh();
  } catch {
    /* 保留人工核对输入 */
  } finally {
    bindingSubmitting.value = false;
  }
};

const deleting = ref(false);
const downloadingIds = ref(new Set<string>());
const failures = ref<DeleteResult['results']>([]);
const batchResultVisible = ref(false);
const lastBatchTotal = ref(0);
const lastBatchSuccess = ref(0);
const batchResultItems = computed<BatchResultItem[]>(() =>
  failures.value.map(item => ({ id: item.id, reason: item.message }))
);

const setDownloading = (id: string, active: boolean) => {
  const next = new Set(downloadingIds.value);
  if (active) next.add(id);
  else next.delete(id);
  downloadingIds.value = next;
};

const clearTableSelection = () => {
  clearSelection();
};
watch(data, clearTableSelection, { flush: 'post' });

const remove = async (ids: string[]) => {
  if (deleting.value || !ids.length) return;
  const confirmed = await confirmAction({
    title: t('resource.attach.deleteConfirmTitle'),
    message: t('resource.attach.deleteConfirmMessage', { count: ids.length }),
    type: 'warning',
    confirmText: t('common.delete'),
    cancelText: t('common.cancel'),
    danger: true,
  });
  if (!confirmed) return;
  deleting.value = true;
  try {
    const res = await removeAttaches(ids);
    failures.value = res.data.data.results.filter(
      item => !['deleted', 'already_deleted'].includes(item.state)
    );
    lastBatchTotal.value = ids.length;
    lastBatchSuccess.value = res.data.data.affected;
    if (failures.value.length) {
      notifyAction({
        key: 'attach-batch-delete-result',
        title: t('resource.attach.partialDeleteWarning'),
        message: t('resource.attach.partialDeleteResult', {
          affected: res.data.data.affected,
          failed: failures.value.length,
        }),
        type: 'warning',
        duration: 0,
        actions: [
          {
            label: t('common.viewDetails'),
            onClick: () => {
              batchResultVisible.value = true;
            },
          },
        ],
      });
    } else {
      batchResultVisible.value = false;
      showSuccessMessage(t('resource.attach.deleteDone'));
    }
    if (res.data.data.affected || !failures.value.length) {
      clearTableSelection();
      await refresh();
    }
  } catch {
    /* 统一错误提示，保留选择 */
  } finally {
    deleting.value = false;
  }
};

const retryFailedDeletes = () => {
  const retryIds = failures.value.map(item => item.id).filter(Boolean);
  if (!retryIds.length) return;
  batchResultVisible.value = false;
  void remove(retryIds);
};

const fetchAttachmentBlob = async (row: Attachment) => {
  const generation = getAuthSession()?.generation;
  const link = await resolveResourceLink(resourceLink(row.name));
  const res = await request<Blob>({
    url: link,
    responseType: 'blob',
    withCredentials: false,
    sessionGeneration: generation,
    meta: { isToken: false, skipRefresh: true },
  });
  if (!generation || !isSessionCurrent(generation)) return null;
  return res.data;
};

const download = async (row: Attachment) => {
  if (downloadingIds.value.has(row.id) || deleting.value) return;
  setDownloading(row.id, true);
  try {
    const blob = await fetchAttachmentBlob(row);
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = row.original_name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch {
    /* 失败不打开过期或无权链接 */
  } finally {
    setDownloading(row.id, false);
  }
};

const previewVisible = ref(false);
const previewLoading = ref(false);
const previewFailed = ref(false);
const previewUrl = ref('');
const previewName = ref('');
const previewRow = ref<Attachment>();
let previewSequence = 0;

const getPreviewKind = (row?: Attachment): 'image' | 'pdf' | 'unsupported' => {
  if (!row) return 'unsupported';
  const ext = (row.extension || '').replace(/^\./, '').toLowerCase();
  const contentType = (row.content_type || '').toLowerCase();
  if (IMAGE_EXTENSIONS.has(ext) || contentType.startsWith('image/')) return 'image';
  if (ext === 'pdf' || contentType === 'application/pdf') return 'pdf';
  return 'unsupported';
};

const isPreviewable = (row: Attachment) => getPreviewKind(row) !== 'unsupported';
const previewKind = computed(() => getPreviewKind(previewRow.value));

const revokePreviewUrl = () => {
  if (previewUrl.value) {
    URL.revokeObjectURL(previewUrl.value);
    previewUrl.value = '';
  }
};

const clearPreview = () => {
  previewSequence += 1;
  revokePreviewUrl();
  previewLoading.value = false;
  previewFailed.value = false;
  previewName.value = '';
  previewRow.value = undefined;
};

const isPdfSignature = async (blob: Blob) => {
  if (blob.size < 5) return false;
  const header = new Uint8Array(await blob.slice(0, 5).arrayBuffer());
  return (
    header[0] === 0x25 &&
    header[1] === 0x50 &&
    header[2] === 0x44 &&
    header[3] === 0x46 &&
    header[4] === 0x2d
  );
};

const loadPreviewBlob = async (row: Attachment) => {
  const seq = ++previewSequence;
  revokePreviewUrl();
  previewLoading.value = true;
  previewFailed.value = false;
  try {
    const blob = await fetchAttachmentBlob(row);
    if (seq !== previewSequence || !previewVisible.value) return;
    if (!blob) {
      previewFailed.value = true;
      return;
    }
    let previewBlob = blob;
    if (getPreviewKind(row) === 'pdf') {
      const validPdf = await isPdfSignature(blob);
      if (seq !== previewSequence || !previewVisible.value) return;
      if (!validPdf) {
        previewFailed.value = true;
        return;
      }
      previewBlob = new Blob([blob], { type: 'application/pdf' });
    }
    previewUrl.value = URL.createObjectURL(previewBlob);
  } catch {
    if (seq === previewSequence) previewFailed.value = true;
  } finally {
    if (seq === previewSequence) previewLoading.value = false;
  }
};

const openPreview = (row: Attachment) => {
  clearPreview();
  previewRow.value = row;
  previewName.value = row.original_name;
  previewVisible.value = true;
  if (isPreviewable(row)) void loadPreviewBlob(row);
};

const retryPreview = () => {
  if (previewRow.value) void loadPreviewBlob(previewRow.value);
};

const handleSearch = () => {
  failures.value = [];
  void search({
    original_name: filters.value.original_name.trim(),
    extension: filters.value.extension.trim(),
  });
};

const resetSearch = () => {
  failures.value = [];
  filters.value = { original_name: '', extension: '' };
  clearTableSelection();
  void reset();
};

const getRowActions = (row: Attachment): RowActionItem[] => {
  const actions: RowActionItem[] = [];
  if (isPreviewable(row)) {
    actions.push({
      key: 'preview',
      label: t('resource.attach.actionPreview'),
      icon: View,
      disabled: row.storage_state === 'unbound',
    });
  }
  if (canBind.value && row.storage_state === 'unbound') {
    actions.push({ key: 'bind', label: t('resource.attach.actionBind'), icon: Link });
  }
  actions.push({
    key: 'download',
    label: t('resource.attach.actionDownload'),
    icon: Download,
    loading: downloadingIds.value.has(row.id),
    disabled: row.storage_state === 'unbound',
  });
  if (canDelete.value) {
    actions.push({ key: 'delete', label: t('common.delete'), icon: Delete, danger: true });
  }
  return actions;
};

const handleRowAction = (key: string, row: Attachment) => {
  if (key === 'preview') openPreview(row);
  else if (key === 'bind') openBinding(row);
  else if (key === 'download') void download(row);
  else if (key === 'delete') void remove([row.id]);
};

onMounted(() => {
  void load();
  void loadOssOptions();
});

onBeforeUnmount(() => {
  clearPreview();
});
</script>

<style scoped lang="scss">
.attach-name-link {
  max-width: 100%;
  justify-content: flex-start;
  padding-inline: 0;
}

.attach-storage {
  display: inline-flex;
  align-items: center;
}

:deep(.el-select) {
  width: 100%;
}

.attach-preview-body {
  display: flex;
  min-height: 240px;
  align-items: center;
  justify-content: center;
}

.attach-preview-image {
  width: 100%;
  max-height: 65vh;
}

.attach-preview-frame {
  width: 100%;
  height: 65vh;
  min-height: 360px;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
}
</style>
