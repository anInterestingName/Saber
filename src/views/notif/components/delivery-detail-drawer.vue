<template>
  <detail-drawer
    v-model="visible"
    :title="t('notif.delivery.detail.title')"
    size="md"
    :loading="loading"
    :failed="failed"
    @retry="handleRetry"
    @close="handleClose"
  >
    <template v-if="detail" #status>
      <status-tag :tone="statusTone(detail.delivery_status)" :label="statusLabel(detail.delivery_status)" />
    </template>

    <div v-if="detail" class="delivery-detail">
      <detail-section :title="t('notif.delivery.detail.basicSection')" variant="bordered" :columns="2">
        <field-value :label="t('notif.delivery.detail.id')" :value="detail.id" mono copyable />
        <field-value
          :label="t('notif.delivery.detail.eventRecordId')"
          :value="detail.event_record_id"
          mono
          copyable
        />
        <field-value
          :label="t('notif.delivery.detail.eventCode')"
          :value="detail.event_code"
          mono
          copyable
        />
        <field-value :label="t('notif.delivery.detail.channel')">
          <status-tag variant="category" :label="channelLabel(detail.channel)" />
        </field-value>
        <field-value :label="t('notif.delivery.detail.targetType')">
          <status-tag variant="category" :label="targetTypeLabel(detail.target_type)" />
        </field-value>
        <field-value
          :label="t('notif.delivery.detail.targetMasked')"
          :value="detail.target_masked"
          mono
        />
      </detail-section>

      <detail-section
        :title="t('notif.delivery.detail.executionSection')"
        variant="bordered"
        :columns="2"
      >
        <field-value
          :label="t('notif.delivery.detail.traceId')"
          :value="detail.trace_id"
          mono
          copyable
        />
        <field-value
          :label="t('notif.delivery.detail.retryCount')"
          :value="String(detail.retry_count)"
          mono
        />
        <field-value
          :label="t('notif.delivery.detail.latency')"
          :value="detail.latency_ms > 0 ? `${detail.latency_ms} ms` : '—'"
          mono
        />
        <field-value
          :label="t('notif.delivery.detail.providerReceipt')"
          :value="detail.provider_receipt"
          mono
          copyable
        />
        <field-value
          :label="t('notif.delivery.detail.lastAttemptAt')"
          :value="detail.last_attempt_at"
          mono
        />
        <field-value
          :label="t('notif.delivery.detail.createTime')"
          :value="detail.create_time"
          mono
        />
      </detail-section>

      <detail-section
        :title="t('notif.delivery.detail.diagnosticSection')"
        variant="bordered"
        :columns="1"
      >
        <field-value
          :label="t('notif.delivery.detail.suppressReason')"
          :value="suppressReasonLabel(detail.suppress_reason)"
        />
        <field-value
          :label="t('notif.delivery.detail.errorCode')"
          :value="detail.error_code"
          mono
        />
        <field-value
          :label="t('notif.delivery.detail.errorMessage')"
          :value="detail.error_message"
        />
      </detail-section>
    </div>

    <template #footer="{ close }">
      <el-button @click="close">{{ t('common.close') }}</el-button>
      <el-button
        v-if="canReplay && detail && isReplayableDeliveryStatus(detail.delivery_status)"
        type="primary"
        :icon="RefreshRight"
        :loading="replaying"
        @click="emit('replay', detail)"
      >
        {{ t('notif.delivery.actions.replay') }}
      </el-button>
    </template>
  </detail-drawer>
</template>

<script setup lang="ts">
import { computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { RefreshRight } from '@element-plus/icons-vue';
import {
  getDeliveryLog,
  isReplayableDeliveryStatus,
  type DeliveryLog,
} from '@/api/notif/delivery';
import DetailDrawer from '@/components/detail-drawer/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import type { StatusTone } from '@/types/primitives';

interface DeliveryDetailDrawerProps {
  modelValue: boolean;
  deliveryId?: string;
  canReplay?: boolean;
  replaying?: boolean;
  reloadKey?: number;
}

const props = withDefaults(defineProps<DeliveryDetailDrawerProps>(), {
  deliveryId: undefined,
  canReplay: false,
  replaying: false,
  reloadKey: 0,
});

const emit = defineEmits<{
  'update:modelValue': [visible: boolean];
  replay: [record: DeliveryLog];
}>();

const { t, te } = useI18n();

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
} = useRemoteDetail<DeliveryLog, string>(id => getDeliveryLog(id, { silentError: true }));

const statusTone = (status: string): StatusTone => {
  if (status === 'SENT') return 'success';
  if (status === 'FAILED') return 'warning';
  if (status === 'DEAD_LETTER') return 'danger';
  if (status === 'PENDING') return 'info';
  return 'neutral';
};

const statusLabel = (status: string): string => {
  const key = `notif.delivery.statuses.${status}`;
  return te(key) ? t(key) : status || '—';
};

const channelLabel = (channel: string): string => {
  const key = `notif.delivery.channels.${channel}`;
  return te(key) ? t(key) : channel || '—';
};

const targetTypeLabel = (targetType: string): string => {
  const key = `notif.delivery.targetTypes.${targetType}`;
  return te(key) ? t(key) : targetType || '—';
};

const suppressReasonLabel = (reason: string): string => {
  if (!reason) return '—';
  const key = `notif.delivery.suppressReasons.${reason}`;
  return te(key) ? `${t(key)} (${reason})` : reason;
};

watch(
  [() => props.modelValue, () => props.deliveryId, () => props.reloadKey],
  ([isOpen, id]) => {
    if (isOpen && id) {
      void load(id);
    } else if (!isOpen) {
      clear();
    }
  },
  { immediate: true }
);

const handleRetry = () => {
  if (props.deliveryId) {
    void load(props.deliveryId);
  }
};

const handleClose = () => {
  clear();
};
</script>

<style scoped>
.delivery-detail {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
}
</style>
