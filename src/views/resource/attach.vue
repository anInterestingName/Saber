<template>
  <page-container
    layout="workspace"
    :title="t('resource.attach.title')"
    :description="t('resource.attach.description')"
    :show-breadcrumb="false"
  >
    <template #status>
      <div class="attach-page-status">
        <status-tag :tone="isDirectChannel ? 'success' : 'neutral'" :label="channelBadgeLabel" />
        <el-tag type="info" effect="plain" class="saber-mono">
          {{ channelLimitText }}
        </el-tag>
      </div>
    </template>

    <template #actions>
      <el-button v-if="canAdd" type="primary" :icon="Upload" @click="uploadVisible = true">
        {{ t('resource.attach.actionUpload') }}
      </el-button>
      <el-button :icon="Refresh" :loading="loading" :disabled="deleting" @click="refreshAll">
        {{ t('common.refresh') }}
      </el-button>
    </template>

    <template #tabs>
      <status-tabs
        v-model="activeTab"
        :items="statusTabItems"
        :disabled="loading"
        @change="handleTabChange"
      />
    </template>

    <metric-strip
      :items="metricItems"
      :model-value="activeMetricKey"
      @select="handleMetricSelect"
    />

    <search-panel
      :model="filters"
      :loading="loading"
      @search="handleSearch"
      @reset="resetSearch"
    >
      <el-col :xs="24" :sm="12" :md="6">
        <el-form-item :label="t('resource.attach.fileName')" prop="original_name">
          <el-input
            v-model="filters.original_name"
            :placeholder="t('resource.attach.keywordPlaceholder')"
            clearable
          />
        </el-form-item>
      </el-col>
      <el-col :xs="24" :sm="12" :md="6">
        <el-form-item :label="t('resource.attach.extension')" prop="extension">
          <el-input
            v-model="filters.extension"
            :placeholder="t('resource.attach.extensionPlaceholder')"
            clearable
          />
        </el-form-item>
      </el-col>
      <el-col :xs="24" :sm="12" :md="6">
        <el-form-item :label="t('resource.attach.status')" prop="status">
          <el-select
            v-model="filters.status"
            :placeholder="t('resource.attach.statusPlaceholder')"
            clearable
          >
            <el-option :label="t('resource.attach.statusEnabled')" :value="1" />
            <el-option :label="t('resource.attach.statusDisabled')" :value="2" />
          </el-select>
        </el-form-item>
      </el-col>
      <el-col :xs="24" :sm="12" :md="6">
        <el-form-item :label="t('resource.attach.storageOwner')" prop="storage_state">
          <el-select
            v-model="filters.storage_state"
            :placeholder="t('resource.attach.storageStatePlaceholder')"
            clearable
          >
            <el-option :label="t('resource.attach.storageConfigOwner')" value="config" />
            <el-option :label="t('resource.attach.systemDefault')" value="default" />
            <el-option :label="t('resource.attach.unboundStorage')" value="unbound" />
          </el-select>
        </el-form-item>
      </el-col>
    </search-panel>

    <list-panel
      :selected-count="selectedRows.length"
      :failed="listFailed"
      :loading="loading"
      @clear-selection="clearTableSelection"
      @retry="refreshAll"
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
              type="primary"
              link
              class="attach-name-link"
              @click="openDetail(row as Attachment)"
            >
              {{ row.original_name }}
            </el-button>
          </template>
        </el-table-column>
        <el-table-column prop="extension" :label="t('resource.attach.extension')" min-width="96">
          <template #default="{ row }">
            <status-tag
              variant="category"
              :label="row.extension ? String(row.extension).toUpperCase() : '—'"
            />
          </template>
        </el-table-column>
        <el-table-column :label="t('resource.attach.byteSize')" min-width="116">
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
        <el-table-column :label="t('resource.attach.status')" min-width="108">
          <template #default="{ row }">
            <status-tag
              :tone="row.status === 2 ? 'neutral' : 'success'"
              :label="
                row.status === 2
                  ? t('resource.attach.statusDisabled')
                  : t('resource.attach.statusEnabled')
              "
            />
          </template>
        </el-table-column>
        <el-table-column :label="t('resource.attach.storageOwner')" min-width="180">
          <template #default="{ row }">
            <status-tag
              v-if="row.storage_state === 'config'"
              tone="success"
              :label="resolveStorageLabel(row.storage_config_id)"
            />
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
        <el-table-column
          prop="remark"
          :label="t('resource.attach.remark')"
          min-width="160"
          show-overflow-tooltip
        >
          <template #default="{ row }">
            <span>{{ row.remark || '—' }}</span>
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
        <el-table-column :label="t('common.actions')" fixed="right" width="236" align="center">
          <template #default="{ row }">
            <row-actions
              :actions="getRowActions(row as Attachment)"
              :disabled="deleting || statusBusyId === row.id"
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

    <attach-upload-dialog
      v-model="uploadVisible"
      :channel="uploadChannel"
      @uploaded="handleUploaded"
    />

    <attach-detail-drawer
      v-model="detailVisible"
      :attach-id="detailAttachId"
      :storage-label-map="storageLabelMap"
      @preview="openPreview"
      @edit="openEdit"
      @share="openShare"
      @status-changed="refreshAll"
    />

    <attach-edit-dialog
      v-model="editVisible"
      :attach="editingAttach"
      @saved="handleAttachSaved"
    />

    <attach-share-link-dialog v-model="shareVisible" :attach="sharingAttach" />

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
                  driver: normalizeDriver(item.category),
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
            @action="loadPermittedOssOptions"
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
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import {
  CircleCheck,
  CircleClose,
  Delete,
  Download,
  Edit,
  InfoFilled,
  Link,
  Refresh,
  Share,
  Upload,
  View,
} from '@element-plus/icons-vue';
import type { FormInstance, FormRules, TableInstance } from 'element-plus';
import PageContainer from '@/components/page-container/main.vue';
import AppDialog from '@/components/app-dialog/main.vue';
import BatchResultDialog, {
  type BatchResultItem,
} from '@/components/batch-result-dialog/main.vue';
import FormDialog from '@/components/form-dialog/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import MetricStrip from '@/components/metric-strip/main.vue';
import SearchPanel from '@/components/search-panel/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import RowActions, { type RowActionItem } from '@/components/row-actions/main.vue';
import StatusTabs from '@/components/status-tabs/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import type { MetricStripItem, StatusTabItem } from '@/types/primitives';
import { confirmAction, notifyAction, showSuccessMessage } from '@/utils/feedback';
import { useFormDirty } from '@/composables/useFormDirty';
import { usePagedList } from '@/composables/usePagedList';
import { useRemoteOptions } from '@/composables/useRemoteOptions';
import { useTableSelection } from '@/composables/useTableSelection';
import { useCrudPermission } from '@/composables/useCrudPermission';
import {
  bindAttachmentStorage,
  getAttachList,
  getAttachSummary,
  getOssList,
  removeAttaches,
  updateAttachStatus,
  type AttachListQuery,
  type AttachStatus,
  type Attachment,
  type DeleteResult,
  type OssConfig,
} from '@/api/resource/management';
import {
  downloadPresignedFile,
  fetchControlledFileBlob,
  getPresignedDownload,
  getUploadChannel,
  type UploadChannelInfo,
} from '@/api/resource/file';
import { formatBytes } from '@/utils/formatBytes';
import AttachUploadDialog from './components/attach-upload-dialog.vue';
import AttachDetailDrawer from './components/attach-detail-drawer.vue';
import AttachEditDialog from './components/attach-edit-dialog.vue';
import AttachShareLinkDialog from './components/attach-share-link-dialog.vue';

type AttachTabName = 'all' | 'enabled' | 'disabled' | 'unbound';

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'avif']);
const SAFE_IMAGE_CONTENT_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/gif',
  'image/webp',
  'image/bmp',
  'image/avif',
]);
const DEFAULT_DIRECT_MAX_BYTES = 100 * 1024 * 1024;
const DEFAULT_PROXY_MAX_BYTES = 20 * 1024 * 1024;
const DRIVER_MAP: Record<string, string> = {
  '1': 'minio',
  '2': 's3',
  '3': 'local',
  '4': 'memory',
};

const { t } = useI18n();
const router = useRouter();
const tableRef = ref<TableInstance>();
const activeTab = ref<AttachTabName>('all');
const filters = ref<AttachListQuery>({
  original_name: '',
  extension: '',
  status: '',
  storage_state: '',
});

const normalizeDriver = (value?: string) => (value ? DRIVER_MAP[value] || value : 'local');
const isUsable = (row: Attachment) => row.status !== 2 && row.storage_state !== 'unbound';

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
} = usePagedList<Attachment, AttachListQuery, Awaited<ReturnType<typeof getAttachList>>>({
  fetcher: getAttachList,
  resolveResponse: res => res.data.data,
  createInitialQuery: () => ({
    original_name: '',
    extension: '',
    status: '',
    storage_state: '',
  }),
});

const { selectedRows, selectedIds, clearSelection, handleSelectionChange } =
  useTableSelection<Attachment>(undefined, tableRef);

const {
  add: canAdd,
  edit: canEdit,
  delete: canDelete,
} = useCrudPermission('attach', {
  add: 'attach:add',
  edit: 'attach:edit',
  delete: 'attach:delete',
});
const { list: canListOss, add: canConfigure } = useCrudPermission('oss', {
  list: 'oss:list',
  add: 'oss:add',
});
const canBind = computed(() => canDelete.value && canConfigure.value);
const canOpenOssPage = computed(() => canListOss.value || canConfigure.value);

const {
  options: ossOptions,
  loading: ossLoading,
  failed: ossFailed,
  load: loadOssOptions,
} = useRemoteOptions<OssConfig>(async () => {
  if (!canListOss.value) return [];
  const res = await getOssList(1, 100, {}, { silentError: true });
  return res.data.data.records;
});

const loadPermittedOssOptions = () => {
  if (!canListOss.value) return Promise.resolve();
  return loadOssOptions();
};

const uploadChannel = ref<UploadChannelInfo | null>(null);
let channelSequence = 0;

const loadUploadChannel = async () => {
  const seq = ++channelSequence;
  try {
    const channel = await getUploadChannel({ silentError: true });
    if (seq !== channelSequence) return;
    uploadChannel.value = channel;
  } catch {
    if (seq === channelSequence) uploadChannel.value = null;
  }
};

const isDirectChannel = computed(() => uploadChannel.value?.mode === 'presigned_put');
const channelCode = computed(
  () => uploadChannel.value?.oss_code || t('resource.attach.systemDefault')
);

const effectiveMaxBytes = computed(() => {
  if (!uploadChannel.value) return 0;
  const configured = Number(uploadChannel.value.max_file_size || 0);
  if (configured > 0) return configured;
  return isDirectChannel.value ? DEFAULT_DIRECT_MAX_BYTES : DEFAULT_PROXY_MAX_BYTES;
});

const channelLimitLabel = computed(() =>
  effectiveMaxBytes.value > 0 ? formatBytes(String(effectiveMaxBytes.value)) : ''
);

const channelBadgeLabel = computed(() => {
  if (!uploadChannel.value) {
    return t('resource.attach.channelUnknownBadge');
  }
  if (isDirectChannel.value) {
    return t('resource.attach.channelDirectBadge', { code: channelCode.value });
  }
  if (uploadChannel.value.oss_code) {
    return t('resource.attach.channelProxyBadge', { code: uploadChannel.value.oss_code });
  }
  return t('resource.attach.channelDefaultProxyBadge');
});

const channelLimitText = computed(() => {
  if (!uploadChannel.value) {
    return t('resource.attach.channelUnknownLimit');
  }
  return isDirectChannel.value
    ? t('resource.attach.channelDirectLimit', { limit: channelLimitLabel.value })
    : t('resource.attach.channelProxyLimit', { limit: channelLimitLabel.value });
});

const storageLabelMap = computed<Record<string, string>>(() => {
  const map: Record<string, string> = {};
  ossOptions.value.forEach(item => {
    if (item.id) {
      map[String(item.id)] = `${item.oss_code} (${normalizeDriver(item.category)})`;
    }
  });
  return map;
});

const resolveStorageLabel = (configId?: string) => {
  if (!configId) return '—';
  return storageLabelMap.value[String(configId)] ?? String(configId);
};

const summaryCounts = ref({
  all: 0,
  enabled: 0,
  disabled: 0,
  unbound: 0,
});
let summarySequence = 0;

const loadSummaryCounts = async () => {
  const seq = ++summarySequence;
  try {
    const res = await getAttachSummary({ silentError: true });
    if (seq !== summarySequence) return;
    const summary = res.data.data;
    summaryCounts.value = {
      all: Number(summary?.all ?? 0) || 0,
      enabled: Number(summary?.enabled ?? 0) || 0,
      disabled: Number(summary?.disabled ?? 0) || 0,
      unbound: Number(summary?.unbound ?? 0) || 0,
    };
  } catch {
    /* 计数加载失败不阻塞主列表 */
  }
};

const pageTotalBytes = computed(() =>
  data.value.reduce((acc, item) => acc + Math.max(0, Number(item.attach_size ?? 0)), 0)
);

const statusTabItems = computed<StatusTabItem[]>(() => [
  {
    name: 'all',
    label: t('resource.attach.tabAll'),
    count: summaryCounts.value.all,
    tone: 'neutral',
  },
  {
    name: 'enabled',
    label: t('resource.attach.tabEnabled'),
    count: summaryCounts.value.enabled,
    tone: 'neutral',
  },
  {
    name: 'disabled',
    label: t('resource.attach.tabDisabled'),
    count: summaryCounts.value.disabled,
    tone: 'neutral',
  },
  {
    name: 'unbound',
    label: t('resource.attach.tabUnbound'),
    count: summaryCounts.value.unbound,
    tone: 'warning',
    highlight: true,
  },
]);

const metricItems = computed<MetricStripItem[]>(() => {
  const attentionCount = summaryCounts.value.unbound + summaryCounts.value.disabled;
  let attentionTrend = t('resource.attach.metricHealthy');
  let attentionTrendTone: MetricStripItem['trendTone'] = 'success';
  if (summaryCounts.value.unbound > 0) {
    attentionTrend = t('resource.attach.metricUnboundCount', {
      count: summaryCounts.value.unbound,
    });
    attentionTrendTone = 'warning';
  } else if (summaryCounts.value.disabled > 0) {
    attentionTrend = t('resource.attach.metricDisabledCount', {
      count: summaryCounts.value.disabled,
    });
    attentionTrendTone = 'neutral';
  }

  return [
    {
      key: 'all',
      label: t('resource.attach.metricTotalFiles'),
      value: summaryCounts.value.all,
      hint: t('resource.attach.metricTotalDesc'),
      tone: 'primary',
    },
    {
      key: 'pageSize',
      label: t('resource.attach.metricPageSize'),
      value: formatBytes(String(pageTotalBytes.value)),
      hint: t('resource.attach.metricPageSizeDesc'),
      tone: 'info',
      disabled: true,
    },
    {
      key: 'channel',
      label: t('resource.attach.metricChannel'),
      value: !uploadChannel.value
        ? t('resource.attach.metricChannelUnknown')
        : isDirectChannel.value
          ? t('resource.attach.metricChannelDirect')
          : t('resource.attach.metricChannelProxy'),
      trend: channelLimitLabel.value,
      trendTone: isDirectChannel.value ? 'success' : 'neutral',
      hint: canOpenOssPage.value
        ? t('resource.attach.metricChannelManage')
        : uploadChannel.value
          ? channelCode.value
          : t('resource.attach.channelUnknownLimit'),
      tone: isDirectChannel.value ? 'success' : 'neutral',
      disabled: !canOpenOssPage.value,
    },
    {
      key: 'attention',
      label: t('resource.attach.metricAttention'),
      value: attentionCount,
      trend: attentionTrend,
      trendTone: attentionTrendTone,
      tone: summaryCounts.value.unbound > 0 ? 'warning' : 'neutral',
    },
  ];
});

const activeMetricKey = computed(() => {
  if (activeTab.value === 'all') return 'all';
  if (activeTab.value === 'unbound' || activeTab.value === 'disabled') return 'attention';
  return '';
});

const applyTabToFilters = (tab: AttachTabName) => {
  if (tab === 'enabled') {
    filters.value.status = 1;
    filters.value.storage_state = '';
  } else if (tab === 'disabled') {
    filters.value.status = 2;
    filters.value.storage_state = '';
  } else if (tab === 'unbound') {
    filters.value.status = '';
    filters.value.storage_state = 'unbound';
  } else {
    filters.value.status = '';
    filters.value.storage_state = '';
  }
};

const executeFilterSearch = () => {
  failures.value = [];
  void search({
    original_name: filters.value.original_name?.trim() || '',
    extension: filters.value.extension?.trim() || '',
    status: filters.value.status ?? '',
    storage_state: filters.value.storage_state ?? '',
  });
};

const handleTabChange = (tab: string) => {
  const nextTab = (tab as AttachTabName) || 'all';
  activeTab.value = nextTab;
  applyTabToFilters(nextTab);
  executeFilterSearch();
};

const handleMetricSelect = (key: string) => {
  if (key === 'all') {
    handleTabChange('all');
    return;
  }
  if (key === 'channel' && canOpenOssPage.value) {
    void router.push('/resource/oss');
    return;
  }
  if (key === 'attention') {
    if (summaryCounts.value.unbound > 0) handleTabChange('unbound');
    else if (summaryCounts.value.disabled > 0) handleTabChange('disabled');
    else handleTabChange('all');
  }
};

const refreshAll = async () => {
  await Promise.all([refresh(), loadSummaryCounts(), loadUploadChannel()]);
};

const uploadVisible = ref(false);
const detailVisible = ref(false);
const detailAttachId = ref<string | null>(null);
const editVisible = ref(false);
const editingAttach = ref<Attachment | null>(null);
const shareVisible = ref(false);
const sharingAttach = ref<Attachment | null>(null);

const handleUploaded = () => {
  void refreshAll();
};

const openDetail = (row: Attachment) => {
  detailAttachId.value = row.id;
  detailVisible.value = true;
};

const openEdit = (row: Attachment) => {
  editingAttach.value = row;
  editVisible.value = true;
};

const openShare = (row: Attachment) => {
  if (!isUsable(row)) return;
  sharingAttach.value = row;
  shareVisible.value = true;
};

const handleAttachSaved = (updated: Attachment) => {
  void refreshAll();
  if (detailVisible.value && detailAttachId.value === updated.id) {
    const targetId = updated.id;
    detailAttachId.value = null;
    void nextTick(() => {
      detailAttachId.value = targetId;
    });
  }
};

const statusBusyId = ref<string | null>(null);

const toggleStatus = async (row: Attachment) => {
  if (statusBusyId.value || deleting.value) return;
  const enabling = row.status === 2;
  const nextStatus: AttachStatus = enabling ? 1 : 2;

  const confirmed = await confirmAction({
    title: enabling
      ? t('resource.attach.enableConfirmTitle')
      : t('resource.attach.disableConfirmTitle'),
    message: enabling
      ? t('resource.attach.enableConfirmMessage', { name: row.original_name })
      : t('resource.attach.disableConfirmMessage', { name: row.original_name }),
    type: 'warning',
    confirmText: enabling ? t('resource.attach.actionEnable') : t('resource.attach.actionDisable'),
    cancelText: t('common.cancel'),
    danger: !enabling,
  });
  if (!confirmed) return;

  statusBusyId.value = row.id;
  try {
    await updateAttachStatus(row.id, nextStatus);
    showSuccessMessage(
      enabling ? t('resource.attach.enableSuccess') : t('resource.attach.disableSuccess')
    );
    await refreshAll();
  } catch {
    /* axios.ts 统一提示错误 */
  } finally {
    statusBusyId.value = null;
  }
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
  if (canListOss.value && ossOptions.value.length === 0) void loadOssOptions();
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
    await refreshAll();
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
      await refreshAll();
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

const download = async (row: Attachment) => {
  if (!isUsable(row) || downloadingIds.value.has(row.id) || deleting.value) return;
  setDownloading(row.id, true);
  try {
    await downloadPresignedFile(
      { attachId: row.id, disposition: 'attachment' },
      row.original_name
    );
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
  const mime = (row.content_type || '').split(';')[0].trim().toLowerCase();
  if (mime && mime !== 'application/octet-stream') {
    if (SAFE_IMAGE_CONTENT_TYPES.has(mime)) {
      return !ext || IMAGE_EXTENSIONS.has(ext) ? 'image' : 'unsupported';
    }
    if (mime === 'application/pdf') {
      return !ext || ext === 'pdf' ? 'pdf' : 'unsupported';
    }
    return 'unsupported';
  }
  if (IMAGE_EXTENSIONS.has(ext)) return 'image';
  if (ext === 'pdf') return 'pdf';
  return 'unsupported';
};

const isPreviewable = (row: Attachment) => getPreviewKind(row) !== 'unsupported';
const previewKind = computed(() => getPreviewKind(previewRow.value));

const revokePreviewUrl = () => {
  if (previewUrl.value.startsWith('blob:')) {
    URL.revokeObjectURL(previewUrl.value);
  }
  previewUrl.value = '';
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

const loadPreview = async (row: Attachment) => {
  const seq = ++previewSequence;
  revokePreviewUrl();
  previewLoading.value = true;
  previewFailed.value = false;
  try {
    const presigned = await getPresignedDownload({
      attachId: row.id,
      disposition: 'inline',
    });
    if (seq !== previewSequence || !previewVisible.value) return;

    if (presigned.direct) {
      previewUrl.value = presigned.url;
      return;
    }

    const res = await fetchControlledFileBlob(presigned.url);
    if (seq !== previewSequence || !previewVisible.value) return;
    const blob = res?.data;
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
  if (!isUsable(row)) return;
  clearPreview();
  previewRow.value = row;
  previewName.value = row.original_name;
  previewVisible.value = true;
  if (isPreviewable(row)) void loadPreview(row);
};

const retryPreview = () => {
  if (previewRow.value) void loadPreview(previewRow.value);
};

const syncTabWithFilters = () => {
  if (filters.value.storage_state === 'unbound' && !filters.value.status) {
    activeTab.value = 'unbound';
  } else if (filters.value.status === 1 && !filters.value.storage_state) {
    activeTab.value = 'enabled';
  } else if (filters.value.status === 2 && !filters.value.storage_state) {
    activeTab.value = 'disabled';
  } else {
    activeTab.value = 'all';
  }
};

const handleSearch = () => {
  syncTabWithFilters();
  executeFilterSearch();
};

const resetSearch = () => {
  failures.value = [];
  activeTab.value = 'all';
  filters.value = { original_name: '', extension: '', status: '', storage_state: '' };
  clearTableSelection();
  void reset();
};

const getRowActions = (row: Attachment): RowActionItem[] => {
  const usable = isUsable(row);
  const actions: RowActionItem[] = [
    {
      key: 'download',
      label: t('resource.attach.actionDownload'),
      icon: Download,
      loading: downloadingIds.value.has(row.id),
      disabled: !usable,
    },
    {
      key: 'share',
      label: t('resource.attach.actionShareLink'),
      icon: Share,
      disabled: !usable,
    },
    {
      key: 'detail',
      label: t('resource.attach.actionDetail'),
      icon: InfoFilled,
    },
  ];

  if (isPreviewable(row)) {
    actions.push({
      key: 'preview',
      label: t('resource.attach.actionPreview'),
      icon: View,
      disabled: !usable,
      overflow: true,
    });
  }
  if (canEdit.value) {
    actions.push({
      key: 'edit',
      label: t('resource.attach.actionEdit'),
      icon: Edit,
      overflow: true,
    });
    const enabling = row.status === 2;
    actions.push({
      key: 'toggleStatus',
      label: enabling ? t('resource.attach.actionEnable') : t('resource.attach.actionDisable'),
      icon: enabling ? CircleCheck : CircleClose,
      overflow: true,
    });
  }
  if (canBind.value && row.storage_state === 'unbound') {
    actions.push({
      key: 'bind',
      label: t('resource.attach.actionBind'),
      icon: Link,
      overflow: true,
    });
  }
  if (canDelete.value) {
    actions.push({
      key: 'delete',
      label: t('common.delete'),
      icon: Delete,
      danger: true,
      overflow: true,
    });
  }
  return actions;
};

const handleRowAction = (key: string, row: Attachment) => {
  if (key === 'download') void download(row);
  else if (key === 'share') openShare(row);
  else if (key === 'detail') openDetail(row);
  else if (key === 'preview') openPreview(row);
  else if (key === 'edit') openEdit(row);
  else if (key === 'toggleStatus') void toggleStatus(row);
  else if (key === 'bind') openBinding(row);
  else if (key === 'delete') void remove([row.id]);
};

onMounted(() => {
  void load();
  void loadSummaryCounts();
  void loadUploadChannel();
  if (canListOss.value) {
    void loadOssOptions();
  }
});

onBeforeUnmount(() => {
  clearPreview();
});
</script>

<style scoped lang="scss">
.attach-page-status {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.attach-name-link {
  max-width: 100%;
  justify-content: flex-start;
  padding-inline: 0;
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
