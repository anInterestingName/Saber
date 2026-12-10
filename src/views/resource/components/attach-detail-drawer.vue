<template>
  <detail-drawer
    v-model="visible"
    size="md"
    :title="t('resource.attach.detailTitle')"
    :subtitle="detail?.original_name"
    :loading="loading"
    :failed="failed"
    :submitting="statusSubmitting"
    destroy-on-close
    @retry="handleRetry"
    @close="handleClose"
  >
    <template v-if="detail" #status>
      <status-tag
        :tone="isDisabled ? 'neutral' : 'success'"
        :label="isDisabled ? t('resource.attach.statusDisabled') : t('resource.attach.statusEnabled')"
      />
      <status-tag
        v-if="isUnbound"
        tone="warning"
        :label="t('resource.attach.unboundStorage')"
      />
    </template>

    <template v-if="detail">
      <div v-if="canQuickPreview" class="attach-detail-preview-bar">
        <div class="attach-detail-preview-bar__info">
          <span class="attach-detail-preview-bar__name">{{ detail.original_name }}</span>
          <span class="attach-detail-preview-bar__meta saber-mono">
            {{ formattedSize }} · {{ detail.content_type || detail.extension || '—' }}
          </span>
        </div>
        <el-button
          type="primary"
          plain
          size="small"
          :icon="View"
          :disabled="statusSubmitting"
          @click="emit('preview', detail)"
        >
          {{ t('resource.attach.actionPreview') }}
        </el-button>
      </div>

      <detail-section
        :title="t('resource.attach.detailBasicSection')"
        variant="bordered"
        :columns="2"
        :divided="false"
      >
        <field-value :label="t('resource.attach.fileName')" :value="detail.original_name" :span="2" />
        <field-value :label="t('resource.attach.byteSize')" :value="formattedSize" mono />
        <field-value :label="t('resource.attach.extension')">
          <status-tag variant="category" :label="detail.extension || '—'" />
        </field-value>
        <field-value :label="t('resource.attach.detailContentType')" :value="detail.content_type" mono />
        <field-value
          :label="t('resource.attach.detailUploader')"
          :value="detail.create_user"
          mono
          copyable
        />
        <field-value :label="t('resource.attach.remark')" :value="detail.remark" multiline :span="2" />
      </detail-section>

      <detail-section
        :title="t('resource.attach.detailStorageSection')"
        variant="bordered"
        :columns="2"
      >
        <field-value :label="t('resource.attach.detailAttachId')">
          <copy-chip :value="detail.id" :label="t('resource.attach.detailAttachId')" />
        </field-value>
        <field-value :label="t('resource.attach.detailStorageConfigId')">
          <copy-chip
            :value="detail.storage_config_id"
            :label="t('resource.attach.detailStorageConfigId')"
          />
        </field-value>
        <field-value :label="t('resource.attach.storageOwner')">
          <status-tag
            :tone="storageTone"
            :dot="detail.storage_state !== 'config'"
            :label="resolvedStorageLabel"
          />
        </field-value>
        <field-value :label="t('resource.attach.status')">
          <status-tag
            :tone="isDisabled ? 'neutral' : 'success'"
            :label="
              isDisabled ? t('resource.attach.statusDisabled') : t('resource.attach.statusEnabled')
            "
          />
        </field-value>
        <field-value
          :label="t('resource.attach.detailObjectKey')"
          :value="detail.name"
          mono
          copyable
          :span="2"
        />
        <field-value :label="t('resource.attach.uploadTime')" :value="detail.create_time" mono />
        <field-value :label="t('resource.attach.updateTime')" :value="detail.update_time" mono />
      </detail-section>
    </template>

    <template #failed="{ retry }">
      <el-result
        status="error"
        :title="t('resource.attach.detailLoadFailed')"
        :sub-title="t('common.loadFailedHint')"
      >
        <template #extra>
          <el-button type="primary" :disabled="loading" @click="retry">
            {{ t('common.reload') }}
          </el-button>
        </template>
      </el-result>
    </template>

    <template #footer="{ close }">
      <el-button :disabled="statusSubmitting" @click="close">
        {{ t('common.close') }}
      </el-button>
      <template v-if="detail && !loading && !failed">
        <el-button
          v-if="canEdit"
          :icon="Edit"
          :disabled="statusSubmitting"
          @click="emit('edit', detail)"
        >
          {{ t('resource.attach.actionEdit') }}
        </el-button>
        <el-button
          v-if="canEdit"
          :type="isDisabled ? 'success' : 'warning'"
          plain
          :loading="statusSubmitting"
          @click="handleToggleStatus"
        >
          {{ isDisabled ? t('resource.attach.actionEnable') : t('resource.attach.actionDisable') }}
        </el-button>
        <el-button
          :icon="Link"
          :disabled="!isUsable || statusSubmitting"
          @click="emit('share', detail)"
        >
          {{ t('resource.attach.actionShareLink') }}
        </el-button>
        <el-button
          type="primary"
          :icon="Download"
          :loading="downloading"
          :disabled="!isUsable || statusSubmitting"
          @click="handleDownload"
        >
          {{ t('resource.attach.actionDownload') }}
        </el-button>
      </template>
    </template>
  </detail-drawer>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Download, Edit, Link, View } from '@element-plus/icons-vue';
import CopyChip from '@/components/copy-chip/main.vue';
import DetailDrawer from '@/components/detail-drawer/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useCrudPermission } from '@/composables/useCrudPermission';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import { downloadPresignedFile } from '@/api/resource/file';
import {
  getAttachDetail,
  updateAttachStatus,
  type AttachStatus,
  type Attachment,
} from '@/api/resource/management';
import { confirmAction, showSuccessMessage } from '@/utils/feedback';
import { formatBytes } from '@/utils/formatBytes';
import type { StatusTone } from '@/types/primitives';

interface AttachDetailDrawerProps {
  modelValue: boolean;
  attachId?: string | null;
  storageLabelMap?: Record<string, string>;
}

const props = withDefaults(defineProps<AttachDetailDrawerProps>(), {
  attachId: null,
  storageLabelMap: undefined,
});

const emit = defineEmits<{
  'update:modelValue': [visible: boolean];
  preview: [attach: Attachment];
  edit: [attach: Attachment];
  share: [attach: Attachment];
  'status-changed': [attach: Attachment];
  downloaded: [attach: Attachment];
}>();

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

const { t } = useI18n();
const { edit: canEdit } = useCrudPermission('attach', { edit: 'attach:edit' });

const visible = computed({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const {
  data: detail,
  loading,
  failed,
  load,
  clear,
} = useRemoteDetail<Attachment, string>(async (id, signal) => {
  const res = await getAttachDetail(id, { silentError: true, signal });
  return res.data.data;
});

const statusSubmitting = ref(false);
const downloading = ref(false);

const isDisabled = computed(() => detail.value?.status === 2);
const isUnbound = computed(() => detail.value?.storage_state === 'unbound');
const isUsable = computed(() => Boolean(detail.value) && !isDisabled.value && !isUnbound.value);

const isPreviewable = computed(() => {
  if (!detail.value) return false;
  const ext = (detail.value.extension || '').replace(/^\./, '').toLowerCase();
  const mime = (detail.value.content_type || '').split(';')[0].trim().toLowerCase();
  if (mime && mime !== 'application/octet-stream') {
    if (SAFE_IMAGE_CONTENT_TYPES.has(mime)) return !ext || IMAGE_EXTENSIONS.has(ext);
    if (mime === 'application/pdf') return !ext || ext === 'pdf';
    return false;
  }
  return IMAGE_EXTENSIONS.has(ext) || ext === 'pdf';
});

const canQuickPreview = computed(() => isUsable.value && isPreviewable.value);

const formattedSize = computed(() => {
  if (!detail.value) return '—';
  const rawSize = detail.value.attach_size ?? detail.value.size;
  if (rawSize == null) return '—';
  return `${formatBytes(String(rawSize))} (${Number(rawSize).toLocaleString()} B)`;
});

const storageTone = computed<StatusTone>(() => {
  if (!detail.value) return 'neutral';
  if (detail.value.storage_state === 'config') return 'success';
  if (detail.value.storage_state === 'unbound') return 'warning';
  return 'neutral';
});

const resolvedStorageLabel = computed(() => {
  if (!detail.value) return '—';
  if (detail.value.storage_state === 'default') return t('resource.attach.systemDefault');
  if (detail.value.storage_state === 'unbound') return t('resource.attach.unboundStorage');
  const configId = detail.value.storage_config_id ? String(detail.value.storage_config_id) : '';
  return (
    (configId && props.storageLabelMap?.[configId]) ||
    configId ||
    t('resource.attach.storageConfigOwner')
  );
});

watch(
  [() => props.modelValue, () => props.attachId],
  ([open, id]) => {
    if (open && id) {
      void load(id);
    } else if (!open) {
      clear();
    }
  },
  { immediate: true }
);

const handleRetry = () => {
  if (props.attachId) void load(props.attachId);
};

const handleClose = () => {
  clear();
};

const handleToggleStatus = async () => {
  if (!detail.value || statusSubmitting.value) return;
  const target = detail.value;
  const enabling = target.status === 2;
  const nextStatus: AttachStatus = enabling ? 1 : 2;

  const confirmed = await confirmAction({
    title: enabling
      ? t('resource.attach.enableConfirmTitle')
      : t('resource.attach.disableConfirmTitle'),
    message: enabling
      ? t('resource.attach.enableConfirmMessage', { name: target.original_name })
      : t('resource.attach.disableConfirmMessage', { name: target.original_name }),
    type: 'warning',
    confirmText: enabling ? t('resource.attach.actionEnable') : t('resource.attach.actionDisable'),
    cancelText: t('common.cancel'),
    danger: !enabling,
  });
  if (!confirmed) return;

  statusSubmitting.value = true;
  try {
    const res = await updateAttachStatus(target.id, nextStatus);
    const updated = res.data.data ?? { ...target, status: nextStatus };
    detail.value = updated;
    showSuccessMessage(
      enabling ? t('resource.attach.enableSuccess') : t('resource.attach.disableSuccess')
    );
    emit('status-changed', updated);
  } catch {
    /* axios.ts 统一提示错误 */
  } finally {
    statusSubmitting.value = false;
  }
};

const handleDownload = async () => {
  if (!detail.value || downloading.value || !isUsable.value) return;
  const target = detail.value;
  downloading.value = true;
  try {
    await downloadPresignedFile(
      { attachId: target.id, disposition: 'attachment' },
      target.original_name
    );
    emit('downloaded', target);
  } catch {
    /* axios.ts 统一提示错误 */
  } finally {
    downloading.value = false;
  }
};
</script>

<style scoped lang="scss">
.attach-detail-preview-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  margin-bottom: var(--saber-space-4);
  padding: var(--saber-space-3) var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
}

.attach-detail-preview-bar__info {
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: var(--saber-space-1);
}

.attach-detail-preview-bar__name {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.attach-detail-preview-bar__meta {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}
</style>
