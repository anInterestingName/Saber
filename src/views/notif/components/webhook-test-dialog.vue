<template>
  <app-dialog
    :model-value="modelValue"
    size="md"
    :title="t('notif.webhook.test.title')"
    :subtitle="t('notif.webhook.test.subtitle')"
    :submitting="testing"
    destroy-on-close
    @update:model-value="value => emit('update:modelValue', value)"
    @close="handleClose"
  >
    <div class="wh-test">
      <el-empty
        v-if="!channels.length"
        :description="t('notif.webhook.test.noChannel')"
        :image-size="64"
      />

      <template v-else>
        <el-form label-position="top" :disabled="testing">
          <el-form-item :label="t('notif.webhook.test.selectChannelLabel')">
            <el-select
              v-model="selectedChannelId"
              :placeholder="t('notif.webhook.test.selectChannelPlaceholder')"
              class="wh-test__select"
            >
              <el-option
                v-for="item in channels"
                :key="item.id"
                :value="item.id"
                :label="`${item.name} (${item.endpoint_host_masked || item.driver})`"
              />
            </el-select>
          </el-form-item>
        </el-form>

        <inline-hint
          tone="neutral"
          compact
          :text="t('notif.webhook.test.eventHint')"
        />

        <detail-section
          v-if="result"
          :title="t('notif.webhook.test.resultSection')"
          variant="bordered"
          :columns="2"
        >
          <field-value :label="t('notif.webhook.test.statusLabel')">
            <status-tag
              :tone="result.ok ? 'success' : 'danger'"
              :label="
                t(
                  result.ok
                    ? 'notif.webhook.testStatus.ok'
                    : 'notif.webhook.testStatus.failed'
                )
              "
            />
          </field-value>
          <field-value
            :label="t('notif.webhook.test.latencyLabel')"
            :value="t('notif.webhook.test.msValue', { ms: result.latency_ms })"
            mono
          />
          <field-value
            :label="t('notif.webhook.test.testedAtLabel')"
            :value="result.tested_at || '—'"
            mono
          />
          <field-value
            :label="t('notif.webhook.test.summaryLabel')"
            :value="result.summary || '—'"
          />
        </detail-section>
      </template>
    </div>

    <template #footer="{ close }">
      <el-button :disabled="testing" @click="close">
        {{ t('common.close') }}
      </el-button>
      <el-button
        v-if="channels.length"
        type="primary"
        :loading="testing"
        :disabled="!selectedChannelId"
        @click="runTest"
      >
        {{
          testing
            ? t('notif.webhook.test.running')
            : result
              ? t('notif.webhook.test.rerun')
              : t('notif.webhook.test.run')
        }}
      </el-button>
    </template>
  </app-dialog>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { BladeBusinessError } from '@/axios';
import AppDialog from '@/components/app-dialog/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import {
  NOTIF_WEBHOOK_KEYRING_UNAVAILABLE_CODE,
  NOTIF_WEBHOOK_SSRF_BLOCKED_CODE,
  testWebhookChannel,
  type TestWebhookChannelResponse,
  type WebhookChannel,
} from '@/api/notif/webhook';
import { showErrorMessage, showSuccessMessage } from '@/utils/feedback';

const props = defineProps<{
  modelValue: boolean;
  channels: WebhookChannel[];
  initialChannelId?: string;
}>();

const emit = defineEmits<{
  'update:modelValue': [value: boolean];
  tested: [result: TestWebhookChannelResponse];
}>();

const { t } = useI18n();

const selectedChannelId = ref('');
const testing = ref(false);
const result = ref<TestWebhookChannelResponse | null>(null);

const handleClose = () => {
  result.value = null;
};

const runTest = async () => {
  if (testing.value) return;
  if (!selectedChannelId.value) {
    showErrorMessage(t('notif.webhook.test.channelRequired'));
    return;
  }
  testing.value = true;
  result.value = null;
  const startedAt = Date.now();
  try {
    const res = await testWebhookChannel(selectedChannelId.value, { silentError: true });
    result.value = res;
    emit('tested', res);
    if (res.ok) {
      showSuccessMessage(t('notif.webhook.test.success'));
    } else {
      showErrorMessage(res.summary || t('notif.webhook.test.failed'));
    }
  } catch (error) {
    const elapsedMs = Math.max(0, Date.now() - startedAt);
    let errMsg = t('notif.webhook.test.failed');
    if (error instanceof BladeBusinessError) {
      if (error.code === NOTIF_WEBHOOK_SSRF_BLOCKED_CODE) {
        errMsg = t('notif.webhook.security.ssrfBlocked');
      } else if (error.code === NOTIF_WEBHOOK_KEYRING_UNAVAILABLE_CODE) {
        errMsg = t('notif.webhook.editor.keyringUnavailableHint');
      } else if (error.message) {
        errMsg = error.message;
      }
    }
    const failedResult: TestWebhookChannelResponse = {
      ok: false,
      latency_ms: elapsedMs,
      summary: errMsg,
      tested_at: new Date().toISOString(),
    };
    result.value = failedResult;
    emit('tested', failedResult);
    showErrorMessage(errMsg);
  } finally {
    testing.value = false;
  }
};

watch(selectedChannelId, (nextId, prevId) => {
  if (prevId !== undefined && nextId !== prevId) {
    result.value = null;
  }
});

watch(
  () => [props.modelValue, props.initialChannelId, props.channels] as const,
  ([open, initialId, list], prev) => {
    const prevOpen = prev?.[0] ?? false;
    const prevInitialId = prev?.[1];
    if (!open) {
      if (prevOpen) result.value = null;
      return;
    }
    const justOpened = !prevOpen;
    if (justOpened) {
      result.value = null;
    }
    if ((justOpened || initialId !== prevInitialId) && initialId && list.some(item => item.id === initialId)) {
      selectedChannelId.value = initialId;
    } else if (!selectedChannelId.value || !list.some(item => item.id === selectedChannelId.value)) {
      selectedChannelId.value = list[0]?.id ?? '';
    }
  },
  { immediate: true }
);
</script>

<style scoped>
.wh-test {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
}

.wh-test__select {
  width: 100%;
}
</style>
