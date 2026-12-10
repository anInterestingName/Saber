<template>
  <app-dialog
    v-model="visible"
    size="sm"
    :title="t('resource.attach.shareTitle')"
    :subtitle="dialogSubtitle"
    destroy-on-close
    @close="resetState"
  >
    <div class="share-dialog">
      <div class="share-dialog__controls">
        <div class="share-dialog__field">
          <span class="share-dialog__label">{{ t('resource.attach.shareExpiresLabel') }}</span>
          <el-radio-group
            v-model="expires"
            class="share-dialog__group"
            :disabled="generating"
            @change="handleParamChange"
          >
            <el-radio-button v-for="item in EXPIRY_OPTIONS" :key="item.value" :value="item.value">
              {{ t(item.labelKey) }}
            </el-radio-button>
          </el-radio-group>
        </div>

        <div class="share-dialog__field">
          <span class="share-dialog__label">{{ t('resource.attach.shareDispositionLabel') }}</span>
          <el-radio-group
            v-model="disposition"
            class="share-dialog__group"
            :disabled="generating"
            @change="handleParamChange"
          >
            <el-radio-button value="attachment">
              {{ t('resource.attach.shareDispositionAttachment') }}
            </el-radio-button>
            <el-radio-button value="inline">
              {{ t('resource.attach.shareDispositionInline') }}
            </el-radio-button>
          </el-radio-group>
        </div>
      </div>

      <div v-loading="generating" class="share-dialog__result">
        <inline-hint
          v-if="generateFailed"
          tone="danger"
          :text="t('resource.attach.shareGenerateFailed')"
          :action-text="t('resource.attach.shareRegenerate')"
          :action-loading="generating"
          @action="generateLink"
        />

        <template v-else-if="result">
          <detail-section variant="bordered" :columns="2" :divided="false">
            <field-value :label="t('resource.attach.shareChannelLabel')">
              <status-tag
                :tone="result.direct ? 'info' : 'neutral'"
                :dot="!result.direct"
                :label="channelLabel"
              />
            </field-value>
            <field-value
              :label="t('resource.attach.shareValidUntil')"
              :value="expirySummary"
              mono
            />
          </detail-section>

          <div class="share-dialog__url-block">
            <div class="share-dialog__url-header">
              <span class="share-dialog__label">{{ t('resource.attach.shareUrlLabel') }}</span>
              <el-button
                link
                type="primary"
                size="small"
                :icon="Download"
                :loading="testingDownload"
                :disabled="!shareableUrl || generating"
                @click="handleTestDownload"
              >
                {{ t('resource.attach.shareTestDownload') }}
              </el-button>
            </div>
            <el-input
              :model-value="shareableUrl"
              type="textarea"
              :rows="3"
              readonly
              class="share-dialog__url-input saber-mono"
            />
          </div>

          <inline-hint
            v-if="result.direct"
            tone="warning"
            :text="t('resource.attach.shareDirectWarning')"
          />
        </template>
      </div>
    </div>

    <template #footer="{ close }">
      <el-button @click="close">{{ t('common.close') }}</el-button>
      <el-button :icon="Refresh" :loading="generating" @click="generateLink">
        {{ t('resource.attach.shareRegenerate') }}
      </el-button>
      <el-button
        type="primary"
        :icon="CopyDocument"
        :disabled="!shareableUrl || generating"
        @click="handleCopy"
      >
        {{ t('resource.attach.shareCopyUrl') }}
      </el-button>
    </template>
  </app-dialog>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import dayjs from 'dayjs';
import { CopyDocument, Download, Refresh } from '@element-plus/icons-vue';
import AppDialog from '@/components/app-dialog/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import {
  fetchControlledFileBlob,
  getPresignedDownload,
  triggerBrowserDownload,
  type PresignDisposition,
  type PresignedDownloadResult,
} from '@/api/resource/file';
import type { Attachment } from '@/api/resource/management';
import { copyWithToast } from '@/utils/clipboard';
import { downloadBlob } from '@/utils/download';

interface AttachShareLinkDialogProps {
  modelValue: boolean;
  attach?: Attachment | null;
}

const EXPIRY_OPTIONS = [
  { value: 300, labelKey: 'resource.attach.shareExpires5m' },
  { value: 900, labelKey: 'resource.attach.shareExpires15m' },
  { value: 3600, labelKey: 'resource.attach.shareExpires1h' },
  { value: 86400, labelKey: 'resource.attach.shareExpires24h' },
  { value: 604800, labelKey: 'resource.attach.shareExpires7d' },
] as const;

const props = withDefaults(defineProps<AttachShareLinkDialogProps>(), {
  attach: null,
});

const emit = defineEmits<{
  'update:modelValue': [visible: boolean];
}>();

const { t } = useI18n();
const expires = ref<number>(900);
const disposition = ref<PresignDisposition>('attachment');
const generating = ref(false);
const generateFailed = ref(false);
const testingDownload = ref(false);
const result = ref<PresignedDownloadResult | null>(null);
const issuedAt = ref(0);

let latestRequest = 0;
let activeController: AbortController | undefined;

const visible = computed({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const dialogSubtitle = computed(() =>
  props.attach
    ? `${props.attach.original_name} · ${t('resource.attach.shareSubtitle')}`
    : t('resource.attach.shareSubtitle')
);

const shareableUrl = computed(() => {
  const raw = result.value?.url;
  if (!raw) return '';
  try {
    return new URL(raw, window.location.origin).toString();
  } catch {
    return raw;
  }
});

const channelLabel = computed(() => {
  if (!result.value) return '';
  const driver = (result.value.storageDriver || 'storage').toUpperCase();
  return result.value.direct
    ? t('resource.attach.shareChannelDirect', { driver })
    : t('resource.attach.shareChannelProxy', { driver });
});

const expirySummary = computed(() => {
  if (!result.value) return '—';
  const seconds = result.value.expires > 0 ? result.value.expires : expires.value;
  const expiresAt = dayjs(issuedAt.value + seconds * 1000).format('YYYY-MM-DD HH:mm:ss');
  return `${expiresAt} (${t('resource.attach.shareExpiresSeconds', { seconds })})`;
});

const isAbortError = (
  error: { name?: string; code?: string } | null | undefined,
  signal?: AbortSignal
): boolean => {
  if (signal?.aborted) return true;
  if (!error || typeof error !== 'object') return false;
  return (
    error.name === 'AbortError' ||
    error.name === 'CanceledError' ||
    error.code === 'ERR_CANCELED'
  );
};

const abortPending = () => {
  latestRequest += 1;
  activeController?.abort();
  activeController = undefined;
};

const resetState = () => {
  abortPending();
  expires.value = 900;
  disposition.value = 'attachment';
  generating.value = false;
  generateFailed.value = false;
  testingDownload.value = false;
  result.value = null;
  issuedAt.value = 0;
};

const generateLink = async () => {
  if (!props.attach?.id) return;
  activeController?.abort();
  const controller = typeof AbortController === 'function' ? new AbortController() : undefined;
  activeController = controller;
  const requestId = ++latestRequest;
  generating.value = true;
  generateFailed.value = false;

  try {
    const presigned = await getPresignedDownload(
      {
        attachId: props.attach.id,
        disposition: disposition.value,
        expires: expires.value,
      },
      { signal: controller?.signal, silentError: true }
    );
    if (requestId !== latestRequest || controller?.signal.aborted) return;
    result.value = presigned;
    issuedAt.value = Date.now();
  } catch (error) {
    if (requestId === latestRequest && !isAbortError(error, controller?.signal)) {
      result.value = null;
      generateFailed.value = true;
    }
  } finally {
    if (activeController === controller) activeController = undefined;
    if (requestId === latestRequest) generating.value = false;
  }
};

const handleParamChange = () => {
  if (visible.value && props.attach?.id) {
    void generateLink();
  }
};

const handleCopy = async () => {
  if (!shareableUrl.value) return;
  await copyWithToast(shareableUrl.value);
};

const handleTestDownload = async () => {
  if (!result.value?.url || testingDownload.value) return;
  if (disposition.value === 'inline') {
    window.open(shareableUrl.value || result.value.url, '_blank', 'noopener,noreferrer');
    return;
  }
  if (result.value.direct) {
    triggerBrowserDownload(shareableUrl.value || result.value.url, props.attach?.original_name);
    return;
  }

  testingDownload.value = true;
  try {
    const response = await fetchControlledFileBlob(result.value.url);
    if (response) {
      await downloadBlob(response, props.attach?.original_name || 'download');
    }
  } catch {
    /* axios.ts 统一提示错误 */
  } finally {
    testingDownload.value = false;
  }
};

watch(
  [() => props.modelValue, () => props.attach?.id],
  ([open, attachId]) => {
    if (open && attachId) {
      expires.value = 900;
      disposition.value = 'attachment';
      result.value = null;
      generateFailed.value = false;
      void generateLink();
    } else if (!open) {
      resetState();
    }
  },
  { immediate: true }
);

onBeforeUnmount(() => {
  abortPending();
});
</script>

<style scoped lang="scss">
.share-dialog {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
}

.share-dialog__controls {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
}

.share-dialog__field {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
}

.share-dialog__group {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-1);
}

.share-dialog__label {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
}

.share-dialog__result {
  display: flex;
  flex-direction: column;
  min-height: 96px;
  gap: var(--saber-space-3);
}

.share-dialog__url-block {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
}

.share-dialog__url-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.share-dialog__url-input {
  width: 100%;
}
</style>
