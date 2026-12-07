<template>
  <detail-drawer
    v-model="visible"
    size="lg"
    :title="isEdit ? t('system.mail.channels.editTitle') : t('system.mail.channels.createTitle')"
    :subtitle="
      isEdit ? t('system.mail.channels.editSubtitle') : t('system.mail.channels.createSubtitle')
    "
    :submitting="submitting"
    :loading="reloading"
    :dirty="isDirty"
    :confirm-close-title="t('system.mail.page.unsavedTitle')"
    :confirm-close-message="t('system.mail.page.unsavedLeaveConfirm')"
    destroy-on-close
    @close="handleClosed"
  >
    <template v-if="isEdit && activeChannel" #status>
      <status-tag
        :tone="activeChannel.isActive ? 'success' : 'neutral'"
        :label="
          activeChannel.isActive
            ? t('system.mail.channels.active')
            : t('system.mail.channels.inactive')
        "
      />
      <el-tag type="info" effect="plain" class="saber-mono">
        {{ t('system.mail.brand.revisionBadge', { revision: currentRevision }) }}
      </el-tag>
    </template>

    <el-alert
      v-if="!keyringReady"
      type="warning"
      :closable="false"
      show-icon
      :title="t('system.mail.policy.keyringNotReadyTitle')"
      :description="t('system.mail.policy.keyringNotReadyDesc')"
    />

    <el-form
      ref="formRef"
      :model="form"
      :rules="formRules"
      :disabled="submitting || reloading"
      label-position="top"
      class="mail-channel-drawer__form"
    >
      <form-section
        :title="t('system.mail.channels.sectionPreset')"
        :columns="1"
        :divided="false"
      >
        <div class="mail-channel-drawer__preset-grid">
          <button
            v-for="preset in MAIL_PROVIDER_PRESETS"
            :key="preset.code"
            type="button"
            class="mail-channel-drawer__preset-card"
            :class="{ 'is-selected': form.preset === preset.code }"
            :disabled="submitting || reloading"
            @click="handleSelectPreset(preset.code)"
          >
            <span class="mail-channel-drawer__preset-label">
              {{ t(preset.labelKey) }}
            </span>
            <span class="mail-channel-drawer__preset-meta saber-mono">
              {{ presetMetaSummary(preset) }}
            </span>
          </button>
        </div>
        <p v-if="selectedPresetHint" class="mail-channel-drawer__hint">
          {{ selectedPresetHint }}
        </p>
      </form-section>

      <form-section :title="t('system.mail.channels.sectionBasic')" :columns="2">
        <el-form-item :label="t('system.mail.channels.name')" prop="name">
          <el-input
            v-model="form.name"
            maxlength="100"
            :placeholder="t('system.mail.channels.namePlaceholder')"
          />
        </el-form-item>

        <el-form-item :label="t('system.mail.channels.provider')" prop="provider">
          <el-select
            v-model="form.provider"
            class="mail-channel-drawer__full-control"
            @change="handleProviderChange"
          >
            <el-option :label="t('system.mail.providers.SMTP')" value="SMTP" />
            <el-option :label="t('system.mail.providers.RESEND_API')" value="RESEND_API" />
          </el-select>
        </el-form-item>
      </form-section>

      <form-section :title="t('system.mail.channels.sectionConnection')" :columns="2">
        <template v-if="form.provider === 'SMTP'">
          <el-form-item :label="t('system.mail.channels.host')" prop="host">
            <el-input
              v-model="form.host"
              maxlength="255"
              :placeholder="t('system.mail.channels.hostPlaceholder')"
            />
          </el-form-item>

          <el-form-item :label="t('system.mail.channels.port')" prop="port">
            <el-input-number
              v-model="form.port"
              class="mail-channel-drawer__full-control"
              :min="1"
              :max="65535"
              :precision="0"
              controls-position="right"
              :placeholder="t('system.mail.channels.portPlaceholder')"
            />
          </el-form-item>

          <el-form-item :label="t('system.mail.channels.securityMode')" prop="securityMode">
            <el-select
              v-model="form.securityMode"
              class="mail-channel-drawer__full-control"
              @change="handleSecurityModeChange"
            >
              <el-option
                v-for="mode in allowedSecurityModes"
                :key="mode"
                :label="t(`system.mail.securityModes.${mode}`)"
                :value="mode"
              />
            </el-select>
          </el-form-item>

          <el-form-item :label="t('system.mail.channels.username')" prop="username">
            <el-input
              v-model="form.username"
              maxlength="200"
              autocomplete="off"
              :placeholder="t('system.mail.channels.usernamePlaceholder')"
            />
          </el-form-item>
        </template>

        <template v-else>
          <el-form-item
            :label="t('system.mail.channels.apiBaseUrl')"
            prop="host"
            class="mail-channel-drawer__span-full"
          >
            <el-input
              v-model="form.host"
              maxlength="255"
              :placeholder="t('system.mail.channels.apiBaseUrlPlaceholder')"
            />
          </el-form-item>

          <el-form-item :label="t('system.mail.channels.securityMode')">
            <el-input :model-value="t('system.mail.securityModes.HTTPS')" disabled />
          </el-form-item>

          <el-form-item :label="t('system.mail.channels.port')">
            <el-input :model-value="String(443)" disabled class="saber-mono" />
          </el-form-item>
        </template>

        <p class="mail-channel-drawer__hint mail-channel-drawer__span-full">
          {{
            form.provider === 'RESEND_API'
              ? t('system.mail.channels.securityHintHttps')
              : t('system.mail.channels.securityHintSmtp')
          }}
        </p>
      </form-section>

      <form-section :title="t('system.mail.channels.sectionCredential')" :columns="1">
        <div v-if="isEdit && activeChannel" class="mail-channel-drawer__credential-badge">
          <status-tag
            :tone="activeChannel.credentialConfigured ? 'success' : 'warning'"
            :label="
              activeChannel.credentialConfigured
                ? t('system.mail.channels.credentialConfigured', {
                    version: activeChannel.credentialVersion || '1',
                  })
                : t('system.mail.channels.credentialMissing')
            "
          />
        </div>

        <el-form-item :label="secretFieldLabel" prop="secret">
          <el-input
            v-model="form.secret"
            type="password"
            show-password
            autocomplete="new-password"
            :disabled="!keyringReady"
            :placeholder="
              isEdit
                ? t('system.mail.channels.secretEditPlaceholder')
                : t('system.mail.channels.secretCreatePlaceholder')
            "
          />
        </el-form-item>

        <p class="mail-channel-drawer__hint">
          {{ t('system.mail.channels.secretKeepHint') }}
        </p>
      </form-section>

      <form-section :title="t('system.mail.channels.sectionSender')" :columns="2">
        <el-form-item :label="t('system.mail.channels.fromAddress')" prop="fromAddress">
          <el-input
            v-model="form.fromAddress"
            maxlength="200"
            :placeholder="t('system.mail.channels.fromAddressPlaceholder')"
          />
        </el-form-item>

        <el-form-item :label="t('system.mail.channels.fromName')" prop="fromName">
          <el-input
            v-model="form.fromName"
            maxlength="120"
            :placeholder="t('system.mail.channels.fromNamePlaceholder')"
          />
        </el-form-item>

        <el-form-item
          :label="t('system.mail.channels.replyTo')"
          prop="replyTo"
          class="mail-channel-drawer__span-full"
        >
          <el-input
            v-model="form.replyTo"
            maxlength="200"
            :placeholder="t('system.mail.channels.replyToPlaceholder')"
          />
        </el-form-item>

        <el-form-item
          :label="t('system.mail.channels.remark')"
          prop="remark"
          class="mail-channel-drawer__span-full"
        >
          <el-input
            v-model="form.remark"
            type="textarea"
            :rows="2"
            maxlength="500"
            show-word-limit
            :placeholder="t('system.mail.channels.remarkPlaceholder')"
          />
        </el-form-item>

        <p class="mail-channel-drawer__hint mail-channel-drawer__span-full">
          {{ t('system.mail.channels.spfDkimHint') }}
        </p>
      </form-section>
    </el-form>

    <template v-if="conflictDetected" #footer-extra>
      <inline-hint
        tone="danger"
        compact
        :text="t('system.mail.channels.conflictPrompt')"
        :action-text="t('common.reloadLatest')"
        :action-loading="reloading"
        @action="handleReloadLatest"
      />
    </template>

    <template #footer="{ close }">
      <el-button :disabled="submitting" @click="close()">
        {{ t('common.cancel') }}
      </el-button>
      <el-button
        type="primary"
        :loading="submitting"
        :disabled="reloading || (!isEdit && !keyringReady)"
        @click="handleSubmit"
      >
        {{ t('common.save') }}
      </el-button>
    </template>
  </detail-drawer>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ElForm, type FormRules } from 'element-plus';
import DetailDrawer from '@/components/detail-drawer/main.vue';
import FormSection from '@/components/form-section/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { BladeBusinessError } from '@/axios';
import { useFormDirty } from '@/composables/useFormDirty';
import { showSuccessMessage } from '@/utils/feedback';
import {
  listMailChannels,
  MAIL_ERROR_CODES,
  saveMailChannel,
  type MailChannel,
  type MailPresetCode,
  type MailProvider,
  type MailSecurityMode,
  type SaveMailChannelRequest,
} from '@/api/system/mail';
import {
  applyMailProviderPreset,
  getAllowedSecurityModesForProvider,
  getDefaultPortForSecurityMode,
  getMailProviderPreset,
  hasMailHeaderInjection,
  isValidMailAddress,
  isValidOptionalHttpsUrl,
  MAIL_PROVIDER_PRESETS,
  type MailProviderPresetOption,
} from '../mailPresets';

interface MailChannelDrawerProps {
  modelValue: boolean;
  channel?: MailChannel | null;
  keyringReady?: boolean;
}

interface MailChannelFormState {
  preset: MailPresetCode | string;
  name: string;
  provider: MailProvider;
  host: string;
  port: number;
  securityMode: MailSecurityMode;
  username: string;
  secret: string;
  fromAddress: string;
  fromName: string;
  replyTo: string;
  remark: string;
}

const props = withDefaults(defineProps<MailChannelDrawerProps>(), {
  channel: null,
  keyringReady: true,
});

const emit = defineEmits<{
  'update:modelValue': [visible: boolean];
  saved: [channel: MailChannel];
  reloaded: [channel: MailChannel];
}>();

const { t } = useI18n();
const formRef = ref<InstanceType<typeof ElForm>>();
const submitting = ref(false);
const reloading = ref(false);
const conflictDetected = ref(false);
const activeChannel = ref<MailChannel | null>(null);

const createEmptyForm = (): MailChannelFormState => ({
  preset: 'custom',
  name: '',
  provider: 'SMTP',
  host: '',
  port: 587,
  securityMode: 'STARTTLS',
  username: '',
  secret: '',
  fromAddress: '',
  fromName: '',
  replyTo: '',
  remark: '',
});

const mapChannelToForm = (channel: MailChannel): MailChannelFormState => ({
  preset: channel.preset || (channel.provider === 'RESEND_API' ? 'resend_api' : 'custom'),
  name: channel.name || '',
  provider: channel.provider || 'SMTP',
  host: channel.host || '',
  port: channel.port || getDefaultPortForSecurityMode(channel.securityMode || 'STARTTLS'),
  securityMode:
    channel.securityMode || (channel.provider === 'RESEND_API' ? 'HTTPS' : 'STARTTLS'),
  username: channel.username || '',
  // 安全红线：编辑态永远不回显已保存凭据。
  secret: '',
  fromAddress: channel.fromAddress || '',
  fromName: channel.fromName || '',
  replyTo: channel.replyTo || '',
  remark: channel.remark || '',
});

const form = ref<MailChannelFormState>(createEmptyForm());

const visible = computed({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const isEdit = computed(() => Boolean(activeChannel.value?.id));
const currentRevision = computed(() => activeChannel.value?.revision ?? '0');

const { dirty: isDirty, markClean } = useFormDirty(form, {
  enabled: () => visible.value,
});

const allowedSecurityModes = computed<MailSecurityMode[]>(() =>
  getAllowedSecurityModesForProvider(form.value.provider)
);

const selectedPresetHint = computed(() => {
  const preset = getMailProviderPreset(form.value.preset);
  return preset ? t(preset.hintKey) : '';
});

const secretFieldLabel = computed(() =>
  form.value.provider === 'RESEND_API'
    ? t('system.mail.channels.secretApiKey')
    : t('system.mail.channels.secretPassword')
);

const presetMetaSummary = (preset: MailProviderPresetOption) => {
  if (preset.provider === 'RESEND_API') return 'HTTPS · 443';
  if (preset.host) return `${preset.host}:${preset.port}`;
  return `${preset.securityMode} · ${preset.port}`;
};

const validateNoHeaderInjection = (value?: string) => !hasMailHeaderInjection(value);

const formRules = computed<FormRules<MailChannelFormState>>(() => ({
  name: [
    {
      required: true,
      whitespace: true,
      message: t('system.mail.channels.validation.nameRequired'),
      trigger: 'blur',
    },
    {
      validator: (_rule, value: string, callback) => {
        if (!validateNoHeaderInjection(value)) {
          callback(new Error(t('system.mail.channels.validation.headerInjection')));
          return;
        }
        callback();
      },
      trigger: ['blur', 'change'],
    },
  ],
  host: [
    {
      required: true,
      whitespace: true,
      message: t('system.mail.channels.validation.hostRequired'),
      trigger: 'blur',
    },
    {
      validator: (_rule, value: string, callback) => {
        const trimmed = (value || '').trim();
        if (!trimmed) {
          callback();
          return;
        }
        if (!validateNoHeaderInjection(trimmed)) {
          callback(new Error(t('system.mail.channels.validation.headerInjection')));
          return;
        }
        if (form.value.provider === 'RESEND_API' && !isValidOptionalHttpsUrl(trimmed)) {
          callback(new Error(t('system.mail.channels.validation.apiBaseUrlInvalid')));
          return;
        }
        callback();
      },
      trigger: ['blur', 'change'],
    },
  ],
  port: [
    {
      validator: (_rule, value: number, callback) => {
        if (form.value.provider === 'RESEND_API') {
          callback();
          return;
        }
        if (!Number.isInteger(value) || value < 1 || value > 65535) {
          callback(new Error(t('system.mail.channels.validation.portRange')));
          return;
        }
        callback();
      },
      trigger: ['blur', 'change'],
    },
  ],
  username: [
    {
      validator: (_rule, value: string, callback) => {
        if (form.value.provider !== 'SMTP') {
          callback();
          return;
        }
        const trimmed = (value || '').trim();
        if (!trimmed) {
          callback(new Error(t('system.mail.channels.validation.usernameRequired')));
          return;
        }
        if (!validateNoHeaderInjection(trimmed)) {
          callback(new Error(t('system.mail.channels.validation.headerInjection')));
          return;
        }
        callback();
      },
      trigger: ['blur', 'change'],
    },
  ],
  secret: [
    {
      validator: (_rule, value: string, callback) => {
        const raw = value || '';
        if (!isEdit.value && !raw.trim()) {
          callback(new Error(t('system.mail.channels.validation.secretRequired')));
          return;
        }
        if (raw && !validateNoHeaderInjection(raw)) {
          callback(new Error(t('system.mail.channels.validation.headerInjection')));
          return;
        }
        callback();
      },
      trigger: ['blur', 'change'],
    },
  ],
  fromAddress: [
    {
      required: true,
      whitespace: true,
      message: t('system.mail.channels.validation.fromAddressRequired'),
      trigger: 'blur',
    },
    {
      validator: (_rule, value: string, callback) => {
        const trimmed = (value || '').trim();
        if (!trimmed) {
          callback();
          return;
        }
        if (!validateNoHeaderInjection(trimmed)) {
          callback(new Error(t('system.mail.channels.validation.headerInjection')));
          return;
        }
        if (!isValidMailAddress(trimmed)) {
          callback(new Error(t('system.mail.channels.validation.emailInvalid')));
          return;
        }
        callback();
      },
      trigger: ['blur', 'change'],
    },
  ],
  fromName: [
    {
      validator: (_rule, value: string, callback) => {
        if (value && !validateNoHeaderInjection(value)) {
          callback(new Error(t('system.mail.channels.validation.headerInjection')));
          return;
        }
        callback();
      },
      trigger: ['blur', 'change'],
    },
  ],
  replyTo: [
    {
      validator: (_rule, value: string, callback) => {
        const trimmed = (value || '').trim();
        if (!trimmed) {
          callback();
          return;
        }
        if (!validateNoHeaderInjection(trimmed)) {
          callback(new Error(t('system.mail.channels.validation.headerInjection')));
          return;
        }
        if (!isValidMailAddress(trimmed)) {
          callback(new Error(t('system.mail.channels.validation.emailInvalid')));
          return;
        }
        callback();
      },
      trigger: ['blur', 'change'],
    },
  ],
}));

const hydrateFromChannel = (channel: MailChannel | null) => {
  activeChannel.value = channel ? { ...channel } : null;
  conflictDetected.value = false;
  form.value = channel ? mapChannelToForm(channel) : createEmptyForm();
  markClean(form.value);
  void nextTick(() => formRef.value?.clearValidate());
};

watch(
  () => [props.modelValue, props.channel] as const,
  ([open, channel]) => {
    if (open) hydrateFromChannel(channel ?? null);
  },
  { immediate: true }
);

const handleSelectPreset = (code: MailPresetCode) => {
  const patch = applyMailProviderPreset(code, form.value);
  form.value.preset = patch.preset ?? code;
  form.value.provider = patch.provider;
  form.value.host = patch.host ?? '';
  form.value.port = patch.port ?? getDefaultPortForSecurityMode(patch.securityMode ?? 'STARTTLS');
  form.value.securityMode = patch.securityMode ?? 'STARTTLS';
  form.value.username = patch.username ?? '';
  void nextTick(() =>
    formRef.value?.clearValidate(['host', 'port', 'securityMode', 'username', 'secret'])
  );
};

const handleProviderChange = (nextProvider: MailProvider) => {
  const modes = getAllowedSecurityModesForProvider(nextProvider);
  const nextSecurityMode = modes[0];
  form.value.securityMode = nextSecurityMode;
  form.value.port = getDefaultPortForSecurityMode(nextSecurityMode);
  if (nextProvider === 'RESEND_API') {
    form.value.preset = 'resend_api';
    form.value.username = '';
    if (!isValidOptionalHttpsUrl(form.value.host) || !form.value.host.trim()) {
      form.value.host = 'https://api.resend.com';
    }
  } else {
    if (form.value.preset === 'resend_api') {
      form.value.preset = 'custom';
    }
    if (/^https?:\/\//i.test(form.value.host.trim())) {
      form.value.host = '';
    }
  }
  void nextTick(() => formRef.value?.clearValidate(['host', 'port', 'securityMode', 'username']));
};

const handleSecurityModeChange = (nextMode: MailSecurityMode) => {
  if ([587, 465, 443].includes(form.value.port) || !form.value.port) {
    form.value.port = getDefaultPortForSecurityMode(nextMode);
  }
};

const handleReloadLatest = async () => {
  const targetId = activeChannel.value?.id;
  if (!targetId || reloading.value) return;
  reloading.value = true;
  try {
    const response = await listMailChannels();
    const latest = (response.records || []).find(item => item.id === targetId);
    if (!latest) {
      visible.value = false;
      return;
    }
    hydrateFromChannel(latest);
    emit('reloaded', latest);
  } catch {
    // 错误提示由 axios.ts 统一展示。
  } finally {
    reloading.value = false;
  }
};

const handleSubmit = async () => {
  if (submitting.value || reloading.value) return;
  if (!isEdit.value && !props.keyringReady) return;
  try {
    await formRef.value?.validate();
  } catch {
    return;
  }

  const payload: SaveMailChannelRequest = {
    ...(isEdit.value && activeChannel.value ? { id: activeChannel.value.id } : {}),
    name: form.value.name.trim(),
    provider: form.value.provider,
    preset: form.value.preset || 'custom',
    host: form.value.host.trim(),
    port: form.value.provider === 'RESEND_API' ? 443 : Math.trunc(form.value.port),
    securityMode: form.value.provider === 'RESEND_API' ? 'HTTPS' : form.value.securityMode,
    username: form.value.provider === 'RESEND_API' ? '' : form.value.username.trim(),
    ...(!isEdit.value || form.value.secret.length > 0 ? { secret: form.value.secret } : {}),
    fromAddress: form.value.fromAddress.trim(),
    fromName: form.value.fromName.trim(),
    replyTo: form.value.replyTo.trim(),
    remark: form.value.remark.trim(),
    revision: isEdit.value && activeChannel.value ? activeChannel.value.revision : 0,
  };

  submitting.value = true;
  try {
    const saved = await saveMailChannel(payload);
    conflictDetected.value = false;
    form.value.secret = '';
    markClean(form.value);
    showSuccessMessage(t('system.mail.channels.saveSuccess'));
    emit('saved', saved);
    visible.value = false;
  } catch (error) {
    if (error instanceof BladeBusinessError && error.code === MAIL_ERROR_CODES.channelConflict) {
      conflictDetected.value = true;
    }
  } finally {
    submitting.value = false;
  }
};

const handleClosed = () => {
  form.value.secret = '';
  conflictDetected.value = false;
  activeChannel.value = null;
  markClean(form.value);
};
</script>

<style scoped lang="scss">
.mail-channel-drawer__form {
  min-width: 0;
}

.mail-channel-drawer__preset-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(168px, 1fr));
  gap: var(--saber-space-2);
}

.mail-channel-drawer__preset-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--saber-space-1);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
  color: var(--saber-text-primary);
  text-align: left;
  cursor: pointer;
  transition:
    border-color var(--saber-motion-fast) ease,
    background-color var(--saber-motion-fast) ease;

  &:hover:not(:disabled) {
    border-color: var(--saber-border-strong);
    background: var(--saber-surface-muted);
  }

  &.is-selected {
    border-color: var(--saber-settings-accent-border);
    background: var(--saber-settings-accent-soft);
  }

  &:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
}

.mail-channel-drawer__preset-label {
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.mail-channel-drawer__preset-meta {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
}

.mail-channel-drawer__hint {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.mail-channel-drawer__credential-badge {
  display: flex;
  align-items: center;
}

.mail-channel-drawer__full-control {
  width: 100%;
}

.mail-channel-drawer__span-full {
  grid-column: 1 / -1;
}
</style>
