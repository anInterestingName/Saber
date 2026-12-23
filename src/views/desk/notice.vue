<template>
  <page-container
    layout="workspace"
    :title="t('desk.notice.pageTitle')"
    :description="t('desk.notice.pageDescription')"
    :show-breadcrumb="false"
  >
    <template #status>
      <div class="notice-realtime-status">
        <status-tag :tone="realtimeTone" :label="realtime.label" />
        <status-tag
          v-if="noticeUnreadCount > 0"
          tone="primary"
          :dot="false"
          :label="t('desk.notice.unreadBadge', { count: noticeUnreadCount })"
        />
        <el-switch
          :model-value="realtime.enabled"
          size="small"
          :active-text="t('desk.notice.liveNotifications')"
          @change="realtime.setEnabled(Boolean($event))"
        />
        <el-button
          v-if="realtime.enabled && ['paused', 'unavailable'].includes(realtime.status)"
          link
          type="primary"
          size="small"
          @click="realtime.retry"
        >
          {{ t('common.noticeRealtime.retry') }}
        </el-button>
      </div>
    </template>

    <template #actions>
      <el-button v-if="canAdd" type="primary" :icon="Plus" @click="openAdd">
        {{ t('common.add') }}
      </el-button>
    </template>

    <div class="notice-management-page">
      <search-panel
        :model="searchForm"
        :loading="loading"
        @search="handleSearch"
        @reset="handleReset"
      >
        <el-col :xs="24" :sm="12" :md="8">
          <el-form-item :label="t('desk.notice.title')">
            <el-input
              v-model="searchForm.title"
              clearable
              :placeholder="t('desk.notice.titlePlaceholder')"
            />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12" :md="8">
          <el-form-item :label="t('desk.notice.category')">
            <dict-select
              v-model="searchForm.category"
              code="notice"
              value-type="number"
              :placeholder="t('desk.notice.categoryPlaceholder')"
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
            :icon="Check"
            :loading="markingAllRead"
            :disabled="loading || noticeUnreadCount === 0"
            @click="handleMarkAllRead"
          >
            {{ t('desk.notice.markAllRead') }}
          </el-button>
          <el-button
            v-if="canDelete"
            type="danger"
            plain
            :icon="Delete"
            :disabled="loading || selectedRows.length === 0"
            @click="handleBatchDelete"
          >
            {{ t('common.delete') }}
          </el-button>
        </template>
        <template #tools>
          <el-tooltip
            :content="showUpdatedBanner ? t('desk.notice.updatedBanner') : t('common.refresh')"
            placement="top"
          >
            <el-badge :is-dot="showUpdatedBanner">
              <el-button
                circle
                :icon="Refresh"
                :loading="loading"
                :aria-label="t('common.refresh')"
                @click="refresh"
              />
            </el-badge>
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
            prop="title"
            :label="t('desk.notice.title')"
            min-width="220"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <div class="notice-title-cell">
                <span
                  v-if="row.is_read === false"
                  class="notice-unread-dot"
                  :aria-label="t('desk.notice.unread')"
                />
                <el-button
                  v-if="canView"
                  type="primary"
                  link
                  class="notice-title-link"
                  @click="openViewDrawer(row as NoticeListItem)"
                >
                  {{ row.title }}
                </el-button>
                <span v-else>{{ row.title }}</span>
                <status-tag
                  v-if="row.is_read === false"
                  tone="info"
                  :label="t('desk.notice.unread')"
                />
              </div>
            </template>
          </el-table-column>
          <el-table-column prop="category" :label="t('desk.notice.category')" min-width="130">
            <template #default="{ row }">
              <dict-tag code="notice" :value="row.category" value-type="number" />
            </template>
          </el-table-column>
          <el-table-column
            prop="releaseTime"
            :label="t('desk.notice.releaseTime')"
            min-width="180"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <span class="saber-mono">{{ row.releaseTime || '—' }}</span>
            </template>
          </el-table-column>
          <el-table-column
            prop="contentSummary"
            :label="t('desk.notice.content')"
            min-width="280"
            show-overflow-tooltip
          >
            <template #default="{ row }">{{ row.contentSummary || '—' }}</template>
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
                :disabled="loading || submitting"
                @view="openViewDrawer(row as NoticeListItem)"
                @edit="openEditDialog(row as NoticeListItem)"
                @delete="handleRowDelete(row as NoticeListItem)"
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

      <detail-drawer
        v-model="viewDrawerVisible"
        :title="t('desk.notice.viewTitle')"
        size="lg"
        :loading="viewDetailLoading"
        :failed="viewDetailFailed"
        @retry="retryViewDetail"
        @close="resetViewDrawer"
      >
        <article v-if="viewDetailData" class="notice-article">
          <header class="notice-article__header">
            <h2 class="notice-article__title">{{ viewDetailData.title || '—' }}</h2>
            <div class="notice-article__meta">
              <dict-tag code="notice" :value="viewDetailData.category" value-type="number" />
              <status-tag
                v-if="viewDetailData.is_read !== undefined"
                :tone="viewDetailData.is_read ? 'neutral' : 'info'"
                :label="viewDetailData.is_read ? t('desk.notice.read') : t('desk.notice.unread')"
              />
              <span class="notice-article__time saber-mono">
                {{ viewDetailData.releaseTime || viewDetailData.createTime || '—' }}
              </span>
            </div>
          </header>

          <inline-hint
            v-if="viewCompatibilityRisk"
            tone="warning"
            :text="t('desk.notice.compatibilityRisk')"
          />

          <div class="notice-article__body">
            <notice-viewer :model-value="viewSafeHtml" />
          </div>
        </article>

        <template #footer="{ close }">
          <el-button @click="close">{{ t('common.close') }}</el-button>
          <el-button
            v-if="canEdit && viewDetailData"
            type="primary"
            :icon="Edit"
            @click="switchViewToEdit"
          >
            {{ t('common.edit') }}
          </el-button>
        </template>
      </detail-drawer>

      <form-dialog
        v-model="dialogVisible"
        :mode="mode"
        :entity-name="t('desk.notice.entityName')"
        :submitting="submitting"
        :loading="detailLoading"
        :failed="formDialogFailed"
        :dirty="formDirty"
        :confirm-disabled="formUnavailable"
        size="lg"
        destroy-on-close
        @retry="retryFormDialog"
        @confirm="handleSubmit"
        @cancel="handleDialogCancel"
      >
        <el-form ref="formRef" :model="form" :rules="formRules" label-width="auto">
          <form-section :columns="2" :divided="false">
            <el-form-item
              class="notice-form-span-full"
              :label="t('desk.notice.title')"
              prop="title"
            >
              <el-input v-model="form.title" :placeholder="t('desk.notice.titlePlaceholder')" />
            </el-form-item>
            <el-form-item :label="t('desk.notice.category')" prop="category">
              <dict-select
                v-model="form.category"
                code="notice"
                value-type="number"
                :placeholder="t('desk.notice.categoryPlaceholder')"
              />
            </el-form-item>
            <el-form-item :label="t('desk.notice.releaseTime')" prop="releaseTime">
              <el-date-picker
                v-model="form.releaseTime"
                type="datetime"
                format="YYYY-MM-DD HH:mm:ss"
                value-format="YYYY-MM-DD HH:mm:ss"
                :placeholder="t('desk.notice.releaseTimePlaceholder')"
              />
            </el-form-item>
            <el-form-item class="notice-form-span-full" :label="t('desk.notice.content')">
              <div v-if="contentCompatibilityRisk" class="notice-management-page__editor-hint">
                <inline-hint tone="warning" :text="t('desk.notice.compatibilityRisk')" />
              </div>
              <notice-editor
                v-if="dialogVisible && (mode === 'add' || detailData)"
                ref="noticeEditorRef"
                :key="editorVersion"
                v-model="form.content"
                :disabled="detailLoading"
                :rows="3"
                @ready="handleEditorReady"
                @error="handleEditorError"
                @uploading="handleEditorUploading"
              />
            </el-form-item>
          </form-section>
        </el-form>
      </form-dialog>
    </div>
  </page-container>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onMounted, onScopeDispose, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Check, Delete, Edit, Plus, Refresh } from '@element-plus/icons-vue';
import { ElForm, type FormRules, type TableInstance } from 'element-plus';
import SearchPanel from '@/components/search-panel/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import FormDialog from '@/components/form-dialog/main.vue';
import FormSection from '@/components/form-section/main.vue';
import DetailDrawer from '@/components/detail-drawer/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import RowActions from '@/components/row-actions/main.vue';
import DictSelect from '@/components/dict-select/main.vue';
import DictTag from '@/components/dict-tag/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import NoticeViewer from '@/views/desk/components/notice-viewer.vue';
import {
  confirmAction,
  notifyAction,
  showSuccessMessage,
  showWarningMessage,
} from '@/utils/feedback';
import { useCrudPermission } from '@/composables/useCrudPermission';
import { useFormDirty } from '@/composables/useFormDirty';
import { usePagedList } from '@/composables/usePagedList';
import { useNoticeRealtimeStore, type NoticeDeletedPayload } from '@/store/noticeRealtime';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import { useTableSelection } from '@/composables/useTableSelection';
import {
  add,
  getList,
  getNotice,
  getNoticeUnreadSummary,
  markAllNoticesRead,
  markNoticeRead,
  remove,
  update,
} from '@/api/desk/notice';
import type { CrudMode } from '@/types/crud';
import type { StatusTone } from '@/types/primitives';
import {
  extractNoticeText,
  hasNoticeHtmlCompatibilityRisk,
  isNoticeHtmlEmpty,
  sanitizeNoticeHtml,
} from '@/utils/noticeHtml';

interface NoticeEntity {
  id: string;
  title?: string;
  category?: number;
  categoryName?: string;
  releaseTime?: string;
  createTime?: string;
  content?: string;
  status?: number;
  is_read?: boolean;
}

type NoticeListItem = Omit<NoticeEntity, 'content'> & { contentSummary: string };

interface NoticeQuery {
  title?: string;
  category?: number;
}

interface NoticeForm {
  id?: string;
  title: string;
  category?: number;
  releaseTime: string;
  content: string;
  status: number;
}

type NoticeListResponse = Awaited<ReturnType<typeof getList>>;
type NoticeListFetchResult = { response: NoticeListResponse; revAtFetch: number };

const createInitialQuery = (): NoticeQuery => ({});
const createInitialForm = (): NoticeForm => ({
  title: '',
  category: undefined,
  releaseTime: '',
  content: '',
  status: 1,
});
const toForm = (entity: NoticeEntity): NoticeForm => ({
  id: entity.id,
  status: entity.status ?? 1,
  title: entity.title ?? '',
  category: entity.category === undefined ? undefined : Number(entity.category),
  releaseTime: entity.releaseTime ?? '',
  content: sanitizeNoticeHtml(entity.content),
});
const toListItem = (entity: NoticeEntity): NoticeListItem => {
  const { content, ...item } = entity;
  return { ...item, contentSummary: extractNoticeText(content) };
};

const { t } = useI18n();
const searchForm = ref<NoticeQuery>(createInitialQuery());
const realtime = useNoticeRealtimeStore();
const dismissedRevision = ref(realtime.noticeRevision);
const form = ref<NoticeForm>(createInitialForm());
const mode = ref<CrudMode>('add');
const dialogVisible = ref(false);
const submitting = ref(false);
const detailId = ref<string>();
const editorReady = ref(false);
const editorFailed = ref(false);
const editorUploading = ref(false);
const editorVersion = ref(0);
const contentCompatibilityRisk = ref(false);
const formRef = ref<InstanceType<typeof ElForm>>();
const tableRef = ref<TableInstance>();
const noticeEditorRef = ref<{ flush?: () => void }>();

const viewDrawerVisible = ref(false);
const viewDetailId = ref<string>();
const noticeUnreadCount = ref(0);
const markingAllRead = ref(false);
const markingNoticeIds = new Set<string>();

const toUnreadCount = (value: string | number | undefined): number => {
  const num = Number(value ?? 0);
  return Number.isFinite(num) && num > 0 ? Math.trunc(num) : 0;
};

const fetchUnreadSummary = async () => {
  try {
    const res = await getNoticeUnreadSummary(true);
    noticeUnreadCount.value = toUnreadCount(res?.unread_count);
  } catch {
    // 静默失败不干扰列表主流程。
  }
};

const ensureNoticeMarkedRead = async (id: string, rowIsRead?: boolean) => {
  const detail = viewDetailData.value;
  if (!detail || detail.id !== id || markingNoticeIds.has(id)) return;
  const shouldMark =
    detail.is_read === false || (rowIsRead === false && detail.is_read !== true);
  if (!shouldMark) return;
  markingNoticeIds.add(id);
  try {
    const res = await markNoticeRead(id, true);
    noticeUnreadCount.value = toUnreadCount(res?.unread_count);
    data.value = data.value.map(item => (item.id === id ? { ...item, is_read: true } : item));
    if (viewDetailData.value?.id === id) {
      viewDetailData.value = { ...viewDetailData.value, is_read: true };
    }
  } catch {
    // 标记已读失败时静默降级，不阻塞公告阅读。
  } finally {
    markingNoticeIds.delete(id);
  }
};

const handleMarkAllRead = async () => {
  if (markingAllRead.value || noticeUnreadCount.value === 0) return;
  markingAllRead.value = true;
  try {
    const res = await markAllNoticesRead(false);
    noticeUnreadCount.value = toUnreadCount(res?.unread_count);
    data.value = data.value.map(item => (item.is_read === false ? { ...item, is_read: true } : item));
    if (viewDetailData.value && viewDetailData.value.is_read === false) {
      viewDetailData.value = { ...viewDetailData.value, is_read: true };
    }
    showSuccessMessage(t('desk.notice.markAllReadSuccess'));
  } catch {
    // Axios 已统一提示错误。
  } finally {
    markingAllRead.value = false;
  }
};

const { dirty: formDirty, markClean } = useFormDirty(form, {
  enabled: () => dialogVisible.value,
  serialize: value =>
    JSON.stringify({
      id: value.id ?? '',
      title: value.title ?? '',
      category: value.category ?? null,
      releaseTime: value.releaseTime ?? '',
      content: isNoticeHtmlEmpty(value.content) ? '' : value.content,
      status: value.status,
    }),
});

const realtimeTone = computed<StatusTone>(() => {
  if (!realtime.enabled) return 'neutral';
  if (realtime.status === 'online') return 'success';
  if (realtime.status === 'connecting' || realtime.status === 'retrying') return 'warning';
  if (realtime.status === 'paused' || realtime.status === 'unavailable') return 'danger';
  return 'info';
});

const showUpdatedBanner = computed(() => realtime.noticeRevision > dismissedRevision.value);

const formRules = computed<FormRules>(() => ({
  title: [{ required: true, message: t('desk.notice.titleRequired'), trigger: 'blur' }],
  category: [{ required: true, message: t('desk.notice.categoryRequired'), trigger: 'change' }],
  releaseTime: [
    { required: true, message: t('desk.notice.releaseTimeRequired'), trigger: 'change' },
  ],
}));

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
} = usePagedList<NoticeListItem, NoticeQuery, NoticeListFetchResult>({
  fetcher: async (current, size, query) => {
    const revAtFetch = realtime.noticeRevision;
    const response = await getList(current, size, query);
    return { response, revAtFetch };
  },
  resolveResponse: ({ response, revAtFetch }) => {
    dismissedRevision.value = Math.max(dismissedRevision.value, revAtFetch);
    return {
      records: response.data.data.records.map((item: NoticeEntity) => toListItem(item)),
      total: response.data.data.total,
    };
  },
  createInitialQuery,
});

const { selectedRows, ids, handleSelectionChange, clearSelection } =
  useTableSelection<NoticeListItem>(undefined, tableRef);
const {
  add: canAdd,
  view: canView,
  edit: canEdit,
  delete: canDelete,
} = useCrudPermission('notice', {
  add: 'notice:add',
  edit: 'notice:add',
  view: 'desk:notice:view',
  delete: 'notice:delete',
});

const {
  data: detailData,
  loading: detailLoading,
  failed: detailFailed,
  load: loadDetail,
  clear: clearDetail,
} = useRemoteDetail<NoticeEntity, string>(async id => {
  const response = await getNotice(id);
  return response.data.data;
});

const {
  data: viewDetailData,
  loading: viewDetailLoading,
  failed: viewDetailFailed,
  load: loadViewDetail,
  clear: clearViewDetail,
} = useRemoteDetail<NoticeEntity, string>(async id => {
  const response = await getNotice(id);
  return response.data.data;
});

const viewCompatibilityRisk = computed(() =>
  viewDetailData.value ? hasNoticeHtmlCompatibilityRisk(viewDetailData.value.content) : false
);
const viewSafeHtml = computed(() => sanitizeNoticeHtml(viewDetailData.value?.content));

const formDialogFailed = computed(() => detailFailed.value || editorFailed.value);
const formUnavailable = computed(
  () =>
    detailLoading.value ||
    detailFailed.value ||
    contentCompatibilityRisk.value ||
    !editorReady.value ||
    editorFailed.value ||
    editorUploading.value
);

const resetEditorState = () => {
  editorReady.value = false;
  editorFailed.value = false;
  editorUploading.value = false;
  contentCompatibilityRisk.value = false;
};

const handleEditorReady = () => {
  editorReady.value = true;
  editorFailed.value = false;
};

const handleEditorError = () => {
  editorReady.value = false;
  editorFailed.value = true;
};

const NoticeEditor = defineAsyncComponent({
  loader: () => import('./components/notice-editor.vue'),
  onError(_error, _retry, fail) {
    handleEditorError();
    fail();
  },
});

const handleEditorUploading = (uploading: boolean) => {
  editorUploading.value = uploading;
};

const retryEditor = () => {
  editorReady.value = false;
  editorFailed.value = false;
  editorUploading.value = false;
  editorVersion.value += 1;
};

const clearTableSelection = () => {
  clearSelection();
};

watch(data, clearTableSelection, { flush: 'post' });

const handleRefreshFromBanner = async () => {
  dismissedRevision.value = realtime.noticeRevision;
  await refresh();
};

const handleSearch = () => {
  void search({ ...searchForm.value });
};

const handleReset = () => {
  searchForm.value = createInitialQuery();
  void reset();
};

const openViewDrawer = async (row: NoticeListItem) => {
  clearViewDetail();
  viewDetailId.value = row.id;
  viewDrawerVisible.value = true;
  await loadViewDetail(row.id);
  if (viewDrawerVisible.value && viewDetailId.value === row.id) {
    void ensureNoticeMarkedRead(row.id, row.is_read);
  }
};

const retryViewDetail = async () => {
  const id = viewDetailId.value;
  if (!id) return;
  await loadViewDetail(id);
  if (viewDrawerVisible.value && viewDetailId.value === id) {
    const rowIsRead = data.value.find(item => item.id === id)?.is_read;
    void ensureNoticeMarkedRead(id, rowIsRead);
  }
};

const resetViewDrawer = () => {
  clearViewDetail();
  viewDetailId.value = undefined;
};

const switchViewToEdit = () => {
  if (!canEdit.value || !viewDetailData.value) return;
  const target = viewDetailData.value;
  viewDrawerVisible.value = false;
  openEditDialog({ ...target, contentSummary: '' });
};

const openAdd = () => {
  clearDetail();
  resetEditorState();
  detailId.value = undefined;
  mode.value = 'add';
  form.value = createInitialForm();
  markClean();
  dialogVisible.value = true;
  void nextTick(() => formRef.value?.clearValidate());
};

const requestDetail = async () => {
  if (!detailId.value) return;
  form.value = createInitialForm();
  markClean();
  const detail = await loadDetail(detailId.value);
  if (!detail) return;
  contentCompatibilityRisk.value = hasNoticeHtmlCompatibilityRisk(detail.content);
  form.value = toForm(detail);
  markClean();
  await nextTick();
  formRef.value?.clearValidate();
};

const openEditDialog = (row: NoticeListItem) => {
  clearDetail();
  resetEditorState();
  detailId.value = row.id;
  mode.value = 'edit';
  form.value = createInitialForm();
  markClean();
  dialogVisible.value = true;
  void requestDetail();
};

const retryDetail = () => {
  void requestDetail();
};

const retryFormDialog = () => {
  if (detailFailed.value) retryDetail();
  else if (editorFailed.value) retryEditor();
};

const resetDialogState = () => {
  formRef.value?.clearValidate();
  clearDetail();
  detailId.value = undefined;
  form.value = createInitialForm();
  markClean();
  resetEditorState();
};

const handleDialogCancel = () => {
  resetDialogState();
};

const handleSubmit = async () => {
  if (
    !formRef.value ||
    submitting.value ||
    detailLoading.value ||
    detailFailed.value ||
    contentCompatibilityRisk.value ||
    !editorReady.value ||
    editorFailed.value ||
    editorUploading.value ||
    (mode.value !== 'add' && !detailData.value)
  ) {
    return;
  }
  noticeEditorRef.value?.flush?.();
  const valid = await formRef.value.validate().catch(() => false);
  if (!valid) return;

  submitting.value = true;
  try {
    const submitFn = mode.value === 'add' ? add : update;
    const content = isNoticeHtmlEmpty(form.value.content)
      ? ''
      : sanitizeNoticeHtml(form.value.content);
    await submitFn({ ...form.value, content });
    markClean();
    dialogVisible.value = false;
    resetDialogState();
    clearTableSelection();
    await refresh();
    showSuccessMessage(t('common.operationSuccess'));
  } catch {
    // Axios 已处理错误提示，保留标题、时间和富文本内容供用户重试。
  } finally {
    submitting.value = false;
  }
};

const confirmDelete = async (deleteIds: string) => {
  const confirmed = await confirmAction({
    title: t('desk.notice.confirmDeleteTitle'),
    message: t('common.confirmDelete'),
    type: 'warning',
    confirmText: t('common.delete'),
    cancelText: t('common.cancel'),
    danger: true,
  });
  if (!confirmed) return;
  try {
    await remove(deleteIds);
    clearTableSelection();
    await refresh();
    showSuccessMessage(t('common.operationSuccess'));
  } catch {
    // 接口失败时保留当前列表和选择状态。
  }
};

const handleRowDelete = (row: NoticeListItem) => {
  void confirmDelete(row.id);
};

const handleBatchDelete = () => {
  if (selectedRows.value.length === 0) {
    showWarningMessage(t('desk.notice.selectAtLeastOne'));
    return;
  }
  void confirmDelete(ids.value);
};

watch(
  () => realtime.noticeRevision,
  (next, prev) => {
    if (next > (prev ?? 0)) {
      void fetchUnreadSummary();
    }
  }
);

watch(showUpdatedBanner, updated => {
  if (!updated) return;
  notifyAction({
    key: 'desk-notice-updated',
    title: t('common.noticeRealtime.updatedTitle'),
    message: t('desk.notice.updatedBanner'),
    type: 'info',
    duration: 6000,
    actions: [
      {
        label: t('desk.notice.refreshNow'),
        onClick: handleRefreshFromBanner,
      },
    ],
  });
});

const handleNoticeDeleted = (payload: NoticeDeletedPayload) => {
  const deletedIds = Array.isArray(payload?.notice_ids) ? payload.notice_ids.map(String) : [];
  if (deletedIds.length === 0) return;
  const deletedSet = new Set(deletedIds);
  const before = data.value.length;
  const next = data.value.filter(item => !deletedSet.has(item.id));
  const removedCount = before - next.length;
  if (removedCount > 0) {
    data.value = next;
    page.value.total = Math.max(0, page.value.total - removedCount);
  }
  if (viewDrawerVisible.value && viewDetailId.value && deletedSet.has(viewDetailId.value)) {
    viewDrawerVisible.value = false;
    resetViewDrawer();
    showWarningMessage(t('desk.notice.deletedNoticeHint'));
  }
  void fetchUnreadSummary();
};

const unsubNoticeDeleted =
  typeof realtime.onEvent === 'function'
    ? realtime.onEvent<NoticeDeletedPayload>('notice.deleted', handleNoticeDeleted)
    : () => {};

onScopeDispose(() => {
  unsubNoticeDeleted();
});

onMounted(() => {
  void load();
  void fetchUnreadSummary();
});
</script>

<style scoped lang="scss">
.notice-management-page {
  min-width: 0;
}

.notice-realtime-status {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.notice-title-cell {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
  max-width: 100%;
  min-width: 0;
}

.notice-unread-dot {
  flex: none;
  width: 6px;
  height: 6px;
  border-radius: var(--saber-radius-round);
  background: var(--el-color-primary);
}

.notice-title-link {
  max-width: 100%;
  justify-content: flex-start;
  padding-inline: 0;
}

.notice-form-span-full {
  grid-column: 1 / -1;
}

.notice-management-page__editor-hint {
  width: 100%;
  margin-bottom: var(--saber-space-2);
}

.notice-article {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
}

.notice-article__header {
  padding-bottom: var(--saber-space-4);
  border-bottom: 1px solid var(--saber-border);
}

.notice-article__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xl);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.notice-article__meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-3);
  margin-top: var(--saber-space-2);
}

.notice-article__time {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.notice-article__body {
  min-width: 0;
}

:deep(.el-date-editor.el-input),
:deep(.el-select) {
  width: 100%;
}
</style>
