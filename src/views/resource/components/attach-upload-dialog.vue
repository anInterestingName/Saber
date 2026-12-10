<template>
  <app-dialog
    v-model="visible"
    :title="t('resource.attach.uploadTitle')"
    :subtitle="t('resource.attach.uploadSubtitle')"
    size="md"
    destroy-on-close
    :dirty="activeUploadCount > 0"
    :confirm-close-title="t('resource.attach.uploadCloseBusyTitle')"
    :confirm-close-message="t('resource.attach.uploadCloseBusyConfirm', { count: activeUploadCount })"
    @cancel="handleDialogCancel"
    @close="handleDialogClosed"
  >
    <template #status>
      <status-tag :tone="isDirectMode ? 'success' : 'neutral'" :label="channelBadgeLabel" />
    </template>

    <div class="attach-upload">
      <inline-hint :tone="hasChannel ? 'info' : 'neutral'" :text="channelHintText" />

      <el-upload
        drag
        multiple
        :auto-upload="false"
        :show-file-list="false"
        :disabled="busy"
        :on-change="handleFileSelect"
      >
        <div class="attach-upload__drop-content">
          <el-icon class="attach-upload__drop-icon" aria-hidden="true">
            <UploadFilled />
          </el-icon>
          <div class="attach-upload__drop-text">{{ t('resource.attach.uploadDropText') }}</div>
          <div class="attach-upload__drop-tip">
            {{
              hasChannel
                ? t('resource.attach.uploadDropTip', { limit: limitLabel })
                : t('resource.attach.uploadDropTipUnknown')
            }}
          </div>
        </div>
      </el-upload>

      <el-form label-position="top">
        <el-form-item :label="t('resource.attach.uploadRemarkLabel')">
          <el-input
            v-model="remark"
            maxlength="500"
            show-word-limit
            clearable
            :disabled="busy"
            :placeholder="t('resource.attach.uploadRemarkPlaceholder')"
          />
        </el-form-item>
      </el-form>

      <div v-if="queue.length > 0" class="attach-upload__queue">
        <div class="attach-upload__queue-header">
          <span class="attach-upload__queue-title">
            {{ t('resource.attach.uploadQueueTitle', { count: queue.length }) }}
          </span>
          <el-button
            v-if="completedCount > 0"
            link
            type="primary"
            size="small"
            :disabled="busy"
            @click="clearCompleted"
          >
            {{ t('resource.attach.uploadClearCompleted') }}
          </el-button>
        </div>

        <ul class="attach-upload__list">
          <li v-for="item in queue" :key="item.uid" class="attach-upload__item">
            <div class="attach-upload__item-top">
              <div class="attach-upload__item-meta">
                <span class="attach-upload__item-name" :title="item.name">{{ item.name }}</span>
                <span class="attach-upload__item-size saber-mono">
                  {{ formatBytes(String(item.size)) }}
                </span>
              </div>
              <div class="attach-upload__item-actions">
                <status-tag :tone="resolveStageTone(item.state)" :label="resolveStageLabel(item)" />
                <el-button
                  v-if="isItemActive(item)"
                  link
                  type="danger"
                  size="small"
                  :disabled="item.state === 'completing'"
                  @click="cancelItem(item)"
                >
                  {{ t('resource.attach.uploadActionCancel') }}
                </el-button>
                <el-button
                  v-else-if="item.state === 'failed' || item.state === 'canceled'"
                  link
                  type="primary"
                  size="small"
                  :disabled="busy"
                  @click="retryItem(item)"
                >
                  {{ t('resource.attach.uploadActionRetry') }}
                </el-button>
                <el-button
                  v-if="!isItemActive(item)"
                  link
                  size="small"
                  :disabled="busy"
                  @click="removeItem(item.uid)"
                >
                  {{ t('resource.attach.uploadActionRemove') }}
                </el-button>
              </div>
            </div>

            <el-progress
              v-if="shouldShowProgress(item)"
              class="attach-upload__progress"
              :percentage="item.percent"
              :status="resolveProgressStatus(item.state)"
              :stroke-width="6"
              :show-text="false"
            />

            <inline-hint
              v-if="item.state === 'failed' && item.errorMessage"
              tone="danger"
              compact
              :text="item.errorMessage"
            />
          </li>
        </ul>
      </div>
    </div>

    <template #footer="{ close }">
      <el-button @click="close">{{ t('common.close') }}</el-button>
      <el-button
        type="primary"
        :loading="busy"
        :disabled="busy || queuedCount === 0"
        @click="startBatchUpload"
      >
        {{ t('resource.attach.uploadStart') }}
      </el-button>
    </template>
  </app-dialog>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import axios from 'axios';
import { UploadFilled } from '@element-plus/icons-vue';
import type { UploadFile } from 'element-plus';
import AppDialog from '@/components/app-dialog/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import type { StatusTone } from '@/types/primitives';
import {
  uploadFile,
  type BladeFile,
  type UploadChannelInfo,
  type UploadStage,
} from '@/api/resource/file';
import type { OssConfig } from '@/api/resource/management';
import { showSuccessMessage } from '@/utils/feedback';
import { formatBytes } from '@/utils/formatBytes';

type QueueItemState = UploadStage | 'queued' | 'done' | 'canceled' | 'failed';

interface UploadQueueItem {
  uid: string;
  file: File;
  name: string;
  size: number;
  state: QueueItemState;
  percent: number;
  errorMessage: string;
  controller: AbortController | null;
}

interface AttachUploadDialogProps {
  modelValue: boolean;
  channel?: UploadChannelInfo | null;
  activeOss?: OssConfig | null;
}

const DEFAULT_DIRECT_MAX_BYTES = 100 * 1024 * 1024;
const MAX_DIRECT_MAX_BYTES = 500 * 1024 * 1024;
const DEFAULT_PROXY_MAX_BYTES = 20 * 1024 * 1024;
const DRIVER_MAP: Record<string, string> = {
  '1': 'minio',
  '2': 's3',
  '3': 'local',
  '4': 'memory',
};

const props = withDefaults(defineProps<AttachUploadDialogProps>(), {
  channel: null,
  activeOss: null,
});

const emit = defineEmits<{
  'update:modelValue': [visible: boolean];
  uploaded: [file?: BladeFile];
}>();

const { t } = useI18n();

const visible = computed({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const normalizeDriver = (value?: string) => (value ? DRIVER_MAP[value] || value : 'local');
const hasChannel = computed(() => Boolean(props.channel || props.activeOss));
const activeDriver = computed(() => {
  if (props.channel) return normalizeDriver(props.channel.storage_driver);
  if (props.activeOss) return normalizeDriver(props.activeOss.category);
  return 'local';
});
const isDirectMode = computed(() => {
  if (props.channel) return props.channel.mode === 'presigned_put';
  if (props.activeOss) return ['s3', 'minio'].includes(activeDriver.value);
  return false;
});
const channelCode = computed(() => {
  if (props.channel) return props.channel.oss_code || t('resource.attach.systemDefault');
  if (props.activeOss) return props.activeOss.oss_code || t('resource.attach.systemDefault');
  return t('resource.attach.systemDefault');
});

const effectiveMaxBytes = computed(() => {
  if (props.channel) {
    const configured = Number(props.channel.max_file_size || 0);
    if (configured > 0) return configured;
    return isDirectMode.value ? DEFAULT_DIRECT_MAX_BYTES : DEFAULT_PROXY_MAX_BYTES;
  }
  if (props.activeOss) {
    if (!isDirectMode.value) return DEFAULT_PROXY_MAX_BYTES;
    const configured = Number(props.activeOss.max_file_size || 0);
    if (configured > 0) return Math.min(configured, MAX_DIRECT_MAX_BYTES);
    return DEFAULT_DIRECT_MAX_BYTES;
  }
  return 0;
});

const limitLabel = computed(() =>
  effectiveMaxBytes.value > 0 ? formatBytes(String(effectiveMaxBytes.value)) : ''
);

const channelBadgeLabel = computed(() => {
  if (!hasChannel.value) {
    return t('resource.attach.channelUnknownBadge');
  }
  if (isDirectMode.value) {
    return t('resource.attach.channelDirectBadge', { code: channelCode.value });
  }
  const explicitCode = props.channel ? props.channel.oss_code : props.activeOss?.oss_code;
  if (explicitCode) {
    return t('resource.attach.channelProxyBadge', { code: explicitCode });
  }
  return t('resource.attach.channelDefaultProxyBadge');
});

const channelHintText = computed(() => {
  if (!hasChannel.value) {
    return t('resource.attach.uploadHintUnknown');
  }
  if (isDirectMode.value) {
    return t('resource.attach.uploadHintDirect', {
      driver: activeDriver.value.toUpperCase(),
      code: channelCode.value,
      limit: limitLabel.value,
    });
  }
  return t('resource.attach.uploadHintProxy', {
    code: channelCode.value,
    limit: limitLabel.value,
  });
});

const remark = ref('');
const queue = ref<UploadQueueItem[]>([]);
const batchRunning = ref(false);
const closingRequested = ref(false);

const isItemActive = (item: UploadQueueItem) =>
  item.state === 'init' ||
  item.state === 'uploading' ||
  item.state === 'completing' ||
  item.state === 'proxy';

const activeUploadCount = computed(() => queue.value.filter(isItemActive).length);
const busy = computed(() => batchRunning.value || activeUploadCount.value > 0);
const queuedCount = computed(() => queue.value.filter(item => item.state === 'queued').length);
const completedCount = computed(() => queue.value.filter(item => item.state === 'done').length);

const handleFileSelect = (uploadItem: UploadFile) => {
  const raw = uploadItem.raw;
  if (!raw) return;
  const uid = String(uploadItem.uid);
  if (queue.value.some(item => item.uid === uid)) return;
  queue.value.push({
    uid,
    file: raw,
    name: raw.name,
    size: raw.size,
    state: 'queued',
    percent: 0,
    errorMessage: '',
    controller: null,
  });
};

const isAbortError = (error: unknown) =>
  axios.isCancel(error) ||
  (error instanceof Error && (error.name === 'AbortError' || error.name === 'CanceledError'));

type QueueRunResult =
  | { outcome: 'done'; file: BladeFile }
  | { outcome: 'canceled' | 'failed' };

const runQueueItem = async (item: UploadQueueItem): Promise<QueueRunResult> => {
  const controller = new AbortController();
  item.controller = controller;
  item.state = 'init';
  item.percent = 0;
  item.errorMessage = '';

  try {
    const uploaded = await uploadFile(item.file, {
      remark: remark.value.trim() || undefined,
      resolvePreview: false,
      signal: controller.signal,
      onStageChange: stage => {
        if (controller.signal.aborted) return;
        item.state = stage;
      },
      onProgress: percent => {
        if (controller.signal.aborted) return;
        item.percent = percent;
      },
    });
    item.state = 'done';
    item.percent = 100;
    return { outcome: 'done', file: uploaded };
  } catch (error) {
    if (controller.signal.aborted || isAbortError(error)) {
      item.state = 'canceled';
      item.errorMessage = '';
      return { outcome: 'canceled' };
    }
    item.state = 'failed';
    item.errorMessage =
      error instanceof Error && error.message
        ? error.message
        : t('resource.attach.uploadStageFailed');
    return { outcome: 'failed' };
  } finally {
    if (item.controller === controller) {
      item.controller = null;
    }
  }
};

const startBatchUpload = async () => {
  if (busy.value) return;
  const pending = queue.value.filter(item => item.state === 'queued');
  if (pending.length === 0) return;

  closingRequested.value = false;
  batchRunning.value = true;
  let doneCount = 0;
  let failedCount = 0;
  let canceledCount = 0;
  let lastUploaded: BladeFile | undefined;

  try {
    for (const item of pending) {
      if (closingRequested.value || !visible.value) break;
      if (item.state !== 'queued') continue;
      const res = await runQueueItem(item);
      if (res.outcome === 'done') {
        doneCount += 1;
        lastUploaded = res.file;
      } else if (res.outcome === 'failed') {
        failedCount += 1;
      } else {
        canceledCount += 1;
      }
    }
    if (doneCount > 0) {
      emit('uploaded', lastUploaded);
    }
    if (!closingRequested.value && doneCount > 0 && failedCount === 0 && canceledCount === 0) {
      showSuccessMessage(t('resource.attach.uploadAllDone', { count: doneCount }));
    }
  } finally {
    batchRunning.value = false;
  }
};

const retryItem = async (item: UploadQueueItem) => {
  if (busy.value || isItemActive(item)) return;
  const res = await runQueueItem(item);
  if (res.outcome === 'done') {
    emit('uploaded', res.file);
    showSuccessMessage(t('resource.attach.uploadStageDone'));
  }
};

const cancelItem = (item: UploadQueueItem) => {
  if (!isItemActive(item) || item.state === 'completing') return;
  item.controller?.abort();
};

const removeItem = (uid: string) => {
  if (busy.value) return;
  queue.value = queue.value.filter(item => item.uid !== uid);
};

const clearCompleted = () => {
  if (busy.value) return;
  queue.value = queue.value.filter(item => item.state !== 'done');
};

const abortAllActive = () => {
  closingRequested.value = true;
  for (const item of queue.value) {
    if (isItemActive(item) && item.state !== 'completing') {
      item.controller?.abort();
    }
  }
};

const handleDialogCancel = () => {
  abortAllActive();
};

const handleDialogClosed = () => {
  abortAllActive();
  queue.value = [];
  remark.value = '';
  batchRunning.value = false;
  closingRequested.value = false;
};

const resolveStageTone = (state: QueueItemState): StatusTone => {
  if (state === 'done') return 'success';
  if (state === 'failed') return 'danger';
  if (state === 'uploading') return 'primary';
  if (state === 'init' || state === 'completing' || state === 'proxy') return 'info';
  return 'neutral';
};

const resolveStageLabel = (item: UploadQueueItem) => {
  switch (item.state) {
    case 'queued':
      return t('resource.attach.uploadStageQueued');
    case 'init':
      return t('resource.attach.uploadStageInit');
    case 'uploading':
      return t('resource.attach.uploadStageUploading', { percent: item.percent });
    case 'proxy':
      return t('resource.attach.uploadStageProxy', { percent: item.percent });
    case 'completing':
      return t('resource.attach.uploadStageCompleting');
    case 'done':
      return t('resource.attach.uploadStageDone');
    case 'canceled':
      return t('resource.attach.uploadStageCanceled');
    case 'failed':
      return t('resource.attach.uploadStageFailed');
  }
};

const shouldShowProgress = (item: UploadQueueItem) =>
  isItemActive(item) || item.state === 'done' || (item.state === 'failed' && item.percent > 0);

const resolveProgressStatus = (state: QueueItemState) => {
  if (state === 'done') return 'success';
  if (state === 'failed') return 'exception';
  return undefined;
};

onBeforeUnmount(() => {
  abortAllActive();
});
</script>

<style scoped lang="scss">
.attach-upload {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
}

.attach-upload__drop-content {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--saber-space-1);
  padding: var(--saber-space-2) 0;
}

.attach-upload__drop-icon {
  color: var(--saber-accent-text);
  font-size: var(--saber-font-size-3xl);
}

.attach-upload__drop-text {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
  font-weight: 500;
}

.attach-upload__drop-tip {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.attach-upload__queue {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
}

.attach-upload__queue-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.attach-upload__queue-title {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  font-weight: 500;
}

.attach-upload__list {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
  margin: 0;
  padding: 0;
  list-style: none;
  max-height: 280px;
  overflow-y: auto;
}

.attach-upload__item {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
}

.attach-upload__item-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
}

.attach-upload__item-meta {
  display: flex;
  min-width: 0;
  flex: 1 1 auto;
  align-items: baseline;
  gap: var(--saber-space-2);
}

.attach-upload__item-name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 500;
}

.attach-upload__item-size {
  flex: 0 0 auto;
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.attach-upload__item-actions {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: var(--saber-space-2);
}

.attach-upload__progress {
  width: 100%;
}

:deep(.el-upload) {
  width: 100%;
}

:deep(.el-upload-dragger) {
  width: 100%;
  padding: var(--saber-space-5) var(--saber-space-4);
}
</style>
