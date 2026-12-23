<template>
  <detail-drawer
    :model-value="modelValue"
    size="lg"
    :title="drawerTitle"
    :subtitle="drawerSubtitle"
    :dirty="dirty"
    :submitting="saving || reloading"
    destroy-on-close
    @update:model-value="value => emit('update:modelValue', value)"
    @close="handleClose"
  >
    <template #status>
      <div class="wh-drawer__status">
        <status-tag variant="category" :label="driverLabel(form.driver)" />
        <status-tag
          v-if="isEdit"
          :tone="form.status === WEBHOOK_STATUS_ENABLED ? 'success' : 'neutral'"
          :label="
            t(
              form.status === WEBHOOK_STATUS_ENABLED
                ? 'notif.webhook.status.enabled'
                : 'notif.webhook.status.disabled'
            )
          "
        />
        <el-tag v-if="isEdit" type="info" effect="plain" class="saber-mono">
          v{{ activeLockVersion }}
        </el-tag>
        <status-tag
          v-if="!canEdit"
          tone="neutral"
          :label="t('notif.webhook.readOnlyBadge')"
        />
      </div>
    </template>

    <el-form
      ref="formRef"
      :model="form"
      :rules="rules"
      label-position="top"
      :disabled="!canEdit || saving || reloading"
      class="wh-drawer__form"
    >
      <form-section :title="t('notif.webhook.editor.basicSection')">
        <el-form-item :label="t('notif.webhook.editor.nameLabel')" prop="name">
          <el-input
            v-model="form.name"
            maxlength="80"
            show-word-limit
            :placeholder="t('notif.webhook.editor.namePlaceholder')"
          />
        </el-form-item>

        <el-form-item :label="t('notif.webhook.editor.driverLabel')" prop="driver">
          <el-radio-group v-model="form.driver" size="small" class="wh-drawer__drivers">
            <el-radio-button v-for="driver in WEBHOOK_DRIVERS" :key="driver" :value="driver">
              {{ driverLabel(driver) }}
            </el-radio-button>
          </el-radio-group>
          <inline-hint
            tone="info"
            compact
            class="wh-drawer__hint"
            :text="driverHint(form.driver)"
          />
        </el-form-item>

        <el-form-item :label="t('notif.webhook.editor.statusLabel')" prop="status">
          <el-switch
            v-model="form.status"
            :active-value="WEBHOOK_STATUS_ENABLED"
            :inactive-value="WEBHOOK_STATUS_DISABLED"
            :active-text="t('notif.webhook.status.enabled')"
            :inactive-text="t('notif.webhook.status.disabled')"
          />
        </el-form-item>
      </form-section>

      <form-section :title="t('notif.webhook.editor.credentialsSection')">
        <div class="wh-drawer__security-hints">
          <inline-hint
            tone="neutral"
            compact
            :text="t('notif.webhook.security.writeOnlyHint')"
          />
          <inline-hint
            v-if="isEdit"
            tone="info"
            compact
            :text="t('notif.webhook.security.preserveSentinelHint')"
          />
        </div>

        <el-form-item
          :label="t('notif.webhook.editor.endpointUrlLabel')"
          prop="endpoint_url"
        >
          <template #label>
            <div class="wh-drawer__field-head">
              <span>{{ t('notif.webhook.editor.endpointUrlLabel') }}</span>
              <span v-if="isEdit && activeChannel?.endpoint_host_masked" class="saber-mono wh-drawer__masked-host">
                {{ activeChannel.endpoint_host_masked }}
              </span>
            </div>
          </template>
          <el-input
            v-model="form.endpoint_url"
            type="password"
            show-password
            autocomplete="new-password"
            :placeholder="
              isEdit
                ? t('notif.webhook.editor.endpointUrlPlaceholderEdit')
                : t('notif.webhook.editor.endpointUrlPlaceholderCreate')
            "
          />
        </el-form-item>

        <el-form-item
          :label="t('notif.webhook.editor.signingSecretLabel')"
          prop="signing_secret"
        >
          <template #label>
            <div class="wh-drawer__field-head">
              <span>{{ t('notif.webhook.editor.signingSecretLabel') }}</span>
              <status-tag
                v-if="isEdit"
                tone="neutral"
                :dot="false"
                :label="
                  t(
                    activeChannel?.secret_configured
                      ? 'notif.webhook.security.secretConfigured'
                      : 'notif.webhook.security.secretNotConfigured'
                  )
                "
              />
            </div>
          </template>
          <el-input
            v-model="form.signing_secret"
            type="password"
            show-password
            autocomplete="new-password"
            :placeholder="
              isEdit
                ? t('notif.webhook.editor.signingSecretPlaceholderEdit')
                : t('notif.webhook.editor.signingSecretPlaceholderCreate')
            "
          />
        </el-form-item>

        <el-form-item
          :label="t('notif.webhook.editor.customHeadersLabel')"
          prop="custom_headers"
        >
          <template #label>
            <div class="wh-drawer__field-head">
              <span>{{ t('notif.webhook.editor.customHeadersLabel') }}</span>
              <status-tag
                v-if="isEdit"
                tone="neutral"
                :dot="false"
                :label="
                  t(
                    activeChannel?.custom_headers_configured
                      ? 'notif.webhook.security.headersConfigured'
                      : 'notif.webhook.security.headersNotConfigured'
                  )
                "
              />
            </div>
          </template>
          <el-input
            v-model="form.custom_headers"
            type="textarea"
            :rows="3"
            autocomplete="off"
            class="saber-mono"
            :placeholder="t('notif.webhook.editor.customHeadersPlaceholder')"
          />
        </el-form-item>
      </form-section>

      <form-section :title="t('notif.webhook.editor.eventsSection')">
        <el-form-item :label="t('notif.webhook.editor.eventCodesLabel')" prop="event_codes">
          <el-checkbox-group v-model="form.event_codes" class="wh-drawer__events">
            <el-checkbox
              v-for="eventCode in WEBHOOK_SUBSCRIBABLE_EVENTS"
              :key="eventCode"
              :value="eventCode"
            >
              <span class="wh-drawer__event-item">
                <span>{{ t(`notif.webhook.eventNames.${eventCode}`) }}</span>
                <span class="wh-drawer__event-code saber-mono">{{ eventCode }}</span>
              </span>
            </el-checkbox>
          </el-checkbox-group>
          <inline-hint
            tone="neutral"
            compact
            class="wh-drawer__hint"
            :text="t('notif.webhook.editor.eventCodesHint')"
          />
        </el-form-item>
      </form-section>
    </el-form>

    <template v-if="conflict" #footer-extra>
      <div class="wh-drawer__conflict">
        <inline-hint
          tone="danger"
          compact
          :text="t('notif.webhook.editor.conflictHint')"
        />
        <el-button
          link
          type="primary"
          :loading="reloading"
          :disabled="saving"
          @click="reloadLatest"
        >
          {{ t('common.reloadLatest') }}
        </el-button>
      </div>
    </template>

    <template #footer="{ close }">
      <el-button :disabled="saving" @click="close">
        {{ t('common.cancel') }}
      </el-button>
      <el-button
        v-if="canEdit"
        type="primary"
        :loading="saving"
        :disabled="reloading"
        @click="handleSave"
      >
        {{ t('notif.webhook.editor.save') }}
      </el-button>
    </template>
  </detail-drawer>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import type { FormInstance, FormRules } from 'element-plus';
import { BladeBusinessError } from '@/axios';
import DetailDrawer from '@/components/detail-drawer/main.vue';
import FormSection from '@/components/form-section/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useFormDirty } from '@/composables/useFormDirty';
import {
  buildWebhookSavePayload,
  isMaskedOrEmptySecret,
  isValidCustomHeadersJson,
  isValidWebhookUrl,
  listWebhookChannels,
  NOTIF_WEBHOOK_CONFLICT_CODE,
  NOTIF_WEBHOOK_KEYRING_UNAVAILABLE_CODE,
  NOTIF_WEBHOOK_SSRF_BLOCKED_CODE,
  saveWebhookChannel,
  WEBHOOK_DRIVERS,
  WEBHOOK_STATUS_DISABLED,
  WEBHOOK_STATUS_ENABLED,
  WEBHOOK_SUBSCRIBABLE_EVENTS,
  type WebhookChannel,
  type WebhookDriver,
  type WebhookEditorFormState,
} from '@/api/notif/webhook';
import { showErrorMessage, showSuccessMessage } from '@/utils/feedback';

const props = defineProps<{
  modelValue: boolean;
  channel: WebhookChannel | null;
  canEdit: boolean;
}>();

const emit = defineEmits<{
  'update:modelValue': [value: boolean];
  saved: [channel: WebhookChannel];
}>();

const { t } = useI18n();

const formRef = ref<FormInstance>();
const activeChannel = ref<WebhookChannel | null>(null);
const activeLockVersion = ref(0);
const saving = ref(false);
const reloading = ref(false);
const conflict = ref(false);

const createEmptyForm = (): WebhookEditorFormState => ({
  name: '',
  driver: 'FEISHU',
  endpoint_url: '',
  signing_secret: '',
  custom_headers: '',
  event_codes: [],
  status: WEBHOOK_STATUS_ENABLED,
});

const form = reactive<WebhookEditorFormState>(createEmptyForm());
const { dirty, markClean } = useFormDirty(() => ({
  name: form.name,
  driver: form.driver,
  endpoint_url: form.endpoint_url,
  signing_secret: form.signing_secret,
  custom_headers: form.custom_headers,
  event_codes: [...form.event_codes].sort(),
  status: form.status,
}));

const isEdit = computed(() => Boolean(activeChannel.value?.id));

const drawerTitle = computed(() => {
  if (!props.canEdit) return t('notif.webhook.editor.titleView');
  return isEdit.value
    ? t('notif.webhook.editor.titleEdit')
    : t('notif.webhook.editor.titleCreate');
});

const drawerSubtitle = computed(() =>
  activeChannel.value
    ? `${activeChannel.value.name} · ${activeChannel.value.endpoint_host_masked || '—'}`
    : undefined
);

const driverLabel = (driver: WebhookDriver): string => {
  const map: Record<WebhookDriver, string> = {
    FEISHU: t('notif.webhook.drivers.FEISHU'),
    DINGTALK: t('notif.webhook.drivers.DINGTALK'),
    WECOM: t('notif.webhook.drivers.WECOM'),
    GENERIC_WEBHOOK: t('notif.webhook.drivers.GENERIC_WEBHOOK'),
  };
  return map[driver] || driver;
};

const driverHint = (driver: WebhookDriver): string => {
  const map: Record<WebhookDriver, string> = {
    FEISHU: t('notif.webhook.driverHints.FEISHU'),
    DINGTALK: t('notif.webhook.driverHints.DINGTALK'),
    WECOM: t('notif.webhook.driverHints.WECOM'),
    GENERIC_WEBHOOK: t('notif.webhook.driverHints.GENERIC_WEBHOOK'),
  };
  return map[driver] || '';
};

const rules = computed<FormRules<WebhookEditorFormState>>(() => ({
  name: [
    { required: true, message: t('notif.webhook.editor.nameRequired'), trigger: 'blur' },
  ],
  driver: [
    { required: true, message: t('notif.webhook.editor.driverRequired'), trigger: 'change' },
  ],
  endpoint_url: [
    {
      validator: (_rule, value: string, callback) => {
        const raw = typeof value === 'string' ? value : '';
        if (!isEdit.value && isMaskedOrEmptySecret(raw)) {
          callback(new Error(t('notif.webhook.editor.endpointUrlRequired')));
          return;
        }
        if (!isMaskedOrEmptySecret(raw) && !isValidWebhookUrl(raw)) {
          callback(new Error(t('notif.webhook.editor.endpointUrlInvalid')));
          return;
        }
        callback();
      },
      trigger: 'blur',
    },
  ],
  custom_headers: [
    {
      validator: (_rule, value: string, callback) => {
        const raw = typeof value === 'string' ? value : '';
        if (!isValidCustomHeadersJson(raw)) {
          callback(new Error(t('notif.webhook.editor.customHeadersInvalid')));
          return;
        }
        callback();
      },
      trigger: 'blur',
    },
  ],
}));

/** 严禁明文凭据残留在组件状态中。 */
const wipeSecrets = () => {
  form.endpoint_url = '';
  form.signing_secret = '';
  form.custom_headers = '';
};

const syncFromChannel = (channel: WebhookChannel | null) => {
  activeChannel.value = channel ? { ...channel, event_codes: [...channel.event_codes] } : null;
  activeLockVersion.value = channel?.lock_version ?? 0;
  conflict.value = false;
  form.name = channel?.name ?? '';
  form.driver = channel?.driver ?? 'FEISHU';
  form.status = channel?.status ?? WEBHOOK_STATUS_ENABLED;
  form.event_codes = channel ? [...channel.event_codes] : [];
  wipeSecrets();
  markClean();
  void nextTick(() => formRef.value?.clearValidate());
};

const handleClose = () => {
  conflict.value = false;
  wipeSecrets();
  markClean();
};

const handleSave = async () => {
  if (!props.canEdit || saving.value || reloading.value) return;
  const valid = await formRef.value?.validate().catch(() => false);
  if (!valid) return;

  const editingId = activeChannel.value?.id ?? '';
  const payload = buildWebhookSavePayload(form, editingId, activeLockVersion.value);

  saving.value = true;
  try {
    const saved = await saveWebhookChannel(payload, { silentError: true });
    conflict.value = false;
    syncFromChannel(saved);
    emit('saved', saved);
    showSuccessMessage(
      t(editingId ? 'notif.webhook.editor.saveSuccess' : 'notif.webhook.editor.createSuccess')
    );
    emit('update:modelValue', false);
  } catch (error) {
    if (error instanceof BladeBusinessError) {
      if (error.code === NOTIF_WEBHOOK_CONFLICT_CODE) {
        if (editingId) {
          conflict.value = true;
        } else {
          showErrorMessage(t('notif.webhook.editor.nameConflictHint'));
        }
        return;
      }
      if (error.code === NOTIF_WEBHOOK_SSRF_BLOCKED_CODE) {
        showErrorMessage(t('notif.webhook.security.ssrfBlocked'));
        return;
      }
      if (error.code === NOTIF_WEBHOOK_KEYRING_UNAVAILABLE_CODE) {
        showErrorMessage(t('notif.webhook.editor.keyringUnavailableHint'));
        return;
      }
      showErrorMessage(error.message);
      return;
    }
    showErrorMessage(t('common.operationFailed'));
  } finally {
    saving.value = false;
  }
};

const reloadLatest = async () => {
  const id = activeChannel.value?.id;
  if (!id || reloading.value) return;
  reloading.value = true;
  try {
    const list = await listWebhookChannels({}, { silentError: true });
    const latest = list.find(item => item.id === id);
    if (!latest) {
      showErrorMessage(t('notif.webhook.editor.reloadFailed'));
      return;
    }
    syncFromChannel(latest);
    emit('saved', latest);
    showSuccessMessage(t('notif.webhook.editor.reloadSuccess'));
  } catch {
    showErrorMessage(t('notif.webhook.editor.reloadFailed'));
  } finally {
    reloading.value = false;
  }
};

watch(
  () => [props.modelValue, props.channel] as const,
  ([open, nextChannel]) => {
    if (open) {
      syncFromChannel(nextChannel);
    } else {
      wipeSecrets();
    }
  },
  { immediate: true }
);

onBeforeUnmount(() => {
  wipeSecrets();
});
</script>

<style scoped>
.wh-drawer__status {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.wh-drawer__form {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
}

.wh-drawer__drivers {
  display: flex;
  flex-wrap: wrap;
}

.wh-drawer__hint {
  margin-top: var(--saber-space-2);
}

.wh-drawer__security-hints {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
  margin-bottom: var(--saber-space-3);
}

.wh-drawer__field-head {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.wh-drawer__masked-host {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
}

.wh-drawer__events {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: var(--saber-space-2);
  width: 100%;
}

.wh-drawer__event-item {
  display: inline-flex;
  flex-direction: column;
  gap: var(--saber-space-1);
}

.wh-drawer__event-code {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
}

.wh-drawer__conflict {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}
</style>
