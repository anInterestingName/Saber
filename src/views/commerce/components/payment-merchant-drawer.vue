<template>
  <detail-drawer
    v-model="visible"
    size="md"
    :title="drawerTitle"
    :subtitle="
      t(
        identityLocked
          ? 'commerce.payment.merchantDrawer.identityLockedHint'
          : 'commerce.payment.merchantDrawer.identityMutableHint'
      )
    "
    :submitting="submitting"
    :dirty="dirty"
    destroy-on-close
    @close="handleClosed"
  >
    <template #status>
      <div class="payment-merchant-drawer__header-meta">
        <payment-brand-icon :channel="draft.channel" size="sm" />
        <el-tag v-if="identityLocked" size="small" type="info" effect="plain">
          {{ t('commerce.payment.merchantDrawer.identityLockedBadge') }}
        </el-tag>
        <el-tag
          v-if="isEdit && isConfigured"
          size="small"
          type="success"
          effect="light"
          class="saber-mono"
        >
          {{
            t('commerce.payment.credentialVersionBadge', {
              version: currentCredentialVersion,
            })
          }}
        </el-tag>
        <el-tag v-else size="small" type="info" effect="plain">
          {{ t('commerce.payment.merchantDrawer.writeOnlyBadge') }}
        </el-tag>
      </div>
    </template>

    <el-alert
      v-if="reloadRequired"
      :title="t('commerce.payment.versionConflict')"
      type="warning"
      show-icon
      :closable="false"
    >
      <el-button link type="primary" @click="handleReloadFromConflict">
        {{ t('commerce.payment.reloadNow') }}
      </el-button>
    </el-alert>

    <el-form
      ref="formRef"
      :model="draft"
      :rules="rules"
      label-position="top"
      autocomplete="off"
      class="payment-merchant-drawer__form"
    >
      <!-- Section 1: 商户基础标识 -->
      <form-section
        :title="t('commerce.payment.merchantDrawer.sectionIdentity')"
        :columns="2"
        :divided="false"
      >
        <el-form-item :label="t('commerce.payment.name')" prop="name">
          <el-input v-model="draft.name" maxlength="100" />
        </el-form-item>

        <el-form-item :label="t('commerce.payment.channel')" prop="channel">
          <el-select
            v-model="draft.channel"
            :disabled="isEdit"
            class="payment-merchant-drawer__select"
            @change="handleChannelChange"
          >
            <el-option
              v-for="item in channels"
              :key="item"
              :label="channelLabel(item)"
              :value="item"
            >
              <div class="payment-merchant-drawer__channel-option">
                <payment-brand-icon :channel="item" size="sm" />
                <span>{{ channelLabel(item) }}</span>
              </div>
            </el-option>
          </el-select>
        </el-form-item>

        <el-form-item
          :label="t(usesEpayGateway ? 'commerce.payment.pid' : 'commerce.payment.merchantRef')"
          prop="merchant_ref"
        >
          <el-input
            v-model="draft.merchant_ref"
            maxlength="128"
            :disabled="identityLocked"
            class="saber-mono"
            spellcheck="false"
          />
        </el-form-item>

        <el-form-item
          v-if="!usesEpayGateway"
          :label="t('commerce.payment.appRef')"
          prop="app_ref"
        >
          <el-input
            v-model="draft.app_ref"
            maxlength="128"
            :disabled="identityLocked"
            class="saber-mono"
            spellcheck="false"
          />
        </el-form-item>

        <el-form-item v-else :label="t('commerce.payment.gateway')" prop="gateway_url">
          <el-input
            v-model="draft.gateway_url"
            maxlength="512"
            placeholder="https://pay.example.com"
            :disabled="identityLocked"
            class="saber-mono"
            spellcheck="false"
          />
          <span class="payment-merchant-drawer__hint">
            {{ t('commerce.payment.gatewayHint') }}
          </span>
        </el-form-item>

        <el-form-item :label="t('commerce.payment.merchantDrawer.notifyUrlLabel')" prop="notify_url">
          <el-input
            v-model="draft.notify_url"
            maxlength="256"
            clearable
            :placeholder="t('commerce.payment.merchantDrawer.notifyUrlPlaceholder')"
            class="saber-mono"
            spellcheck="false"
          />
          <span class="payment-merchant-drawer__hint">
            {{ t('commerce.payment.merchantDrawer.notifyUrlHint') }}
          </span>
        </el-form-item>
      </form-section>

      <div class="payment-merchant-drawer__webhook-preview">
        <detail-section :columns="1" :divided="false" variant="bordered">
          <field-value
            v-if="webhookPreviewUrl"
            :label="
              draft.notify_url?.trim()
                ? t('commerce.payment.merchantDrawer.webhookPreviewCustomLabel')
                : t('commerce.payment.merchantDrawer.webhookPreviewLabel')
            "
            :value="webhookPreviewUrl"
            mono
            copyable
          />
          <field-value
            v-else-if="isEdit"
            :label="t('commerce.payment.merchantDrawer.webhookPreviewLabel')"
            :value="t('commerce.payment.providerHub.notifyOriginMissing')"
          />
          <field-value
            v-else
            :label="t('commerce.payment.merchantDrawer.webhookPreviewLabel')"
            :value="t('commerce.payment.merchantDrawer.webhookPreviewUnsaved')"
          />
        </detail-section>
      </div>

      <!-- Section 2: 安全密钥与凭据 -->
      <form-section :title="t('commerce.payment.merchantDrawer.sectionCredentials')" :columns="1">
        <div class="payment-merchant-drawer__security-strip">
          <el-icon class="payment-merchant-drawer__security-icon"><Lock /></el-icon>
          <span>{{ t('commerce.payment.merchantDrawer.writeOnlyBadge') }}</span>
        </div>

        <el-alert
          v-if="!encryptionReady"
          :title="t('commerce.payment.merchantDrawer.encryptionUnavailableAlert')"
          type="error"
          show-icon
          :closable="false"
        />

        <div v-if="isConfigured" class="payment-merchant-drawer__rotation-box">
          <p class="payment-merchant-drawer__version-info">
            {{
              t('commerce.payment.merchantDrawer.currentVersionInfo', {
                version: currentCredentialVersion,
              })
            }}
          </p>
          <el-checkbox v-model="replaceCredentials" :disabled="!encryptionReady">
            {{ t('commerce.payment.merchantDrawer.rotateToggle') }}
          </el-checkbox>
        </div>

        <template v-if="replaceCredentials && encryptionReady">
          <el-alert
            :title="
              t(
                isEpayV2
                  ? 'commerce.payment.merchantDrawer.epayV2CredentialsHint'
                  : 'commerce.payment.credentialHint'
              )
            "
            type="info"
            show-icon
            :closable="false"
          />

          <el-form-item
            v-for="field in credentialFields"
            :key="field"
            :label="credentialFieldLabel(field)"
            :prop="`credential_fields.${field}`"
          >
            <el-input
              v-model="draft.credential_fields[field]"
              :type="fieldInputType(field)"
              :show-password="isSecretInput(field)"
              :rows="4"
              autocomplete="new-password"
              spellcheck="false"
              :class="{ 'saber-mono': isMonoField(field) }"
            />

            <!-- PEM 头尾实时格式提示 -->
            <div v-if="field === 'private_key' || field === 'public_key'" class="payment-merchant-drawer__field-meta">
              <span class="payment-merchant-drawer__hint">
                {{
                  t(
                    field === 'private_key'
                      ? 'commerce.payment.merchantDrawer.pemPrivateHint'
                      : 'commerce.payment.merchantDrawer.pemPublicHint'
                  )
                }}
              </span>
              <span
                v-if="hasFieldValue(field)"
                class="payment-merchant-drawer__format-pill"
                :class="
                  isPemValid(field)
                    ? 'payment-merchant-drawer__format-pill--ok'
                    : 'payment-merchant-drawer__format-pill--warn'
                "
              >
                <el-icon>
                  <CircleCheck v-if="isPemValid(field)" />
                  <Warning v-else />
                </el-icon>
                <span>
                  {{
                    t(
                      isPemValid(field)
                        ? 'commerce.payment.merchantDrawer.pemFormatValid'
                        : 'commerce.payment.merchantDrawer.pemFormatInvalid'
                    )
                  }}
                </span>
              </span>
            </div>

            <!-- 微信 API v3 密钥实时 32 字节计数 -->
            <div v-else-if="field === 'api_v3_key'" class="payment-merchant-drawer__field-meta">
              <span
                class="payment-merchant-drawer__byte-counter saber-mono"
                :class="apiV3CounterClass"
              >
                {{
                  t('commerce.payment.merchantDrawer.apiV3ByteCounter', {
                    bytes: apiV3ByteCount,
                  })
                }}
              </span>
            </div>
          </el-form-item>

          <el-alert
            v-if="draft.channel === 'ALIPAY' && isConfigured"
            :title="t('commerce.payment.wapReplaceWarning')"
            type="warning"
            show-icon
            :closable="false"
          />

          <el-form-item
            v-if="draft.channel === 'ALIPAY'"
            :label="t('commerce.payment.field.wap_enabled')"
          >
            <div class="payment-merchant-drawer__switch-row">
              <el-switch
                v-model="draft.credential_fields.wap_enabled"
                active-value="true"
                inactive-value="false"
              />
              <span class="payment-merchant-drawer__hint">
                {{ t('commerce.payment.mobileHint') }}
              </span>
            </div>
          </el-form-item>
        </template>
      </form-section>

      <!-- Section 3: 保存后启用状态 -->
      <form-section :title="t('commerce.payment.merchantDrawer.sectionStatus')" :columns="1">
        <el-form-item :label="t('common.status')">
          <div class="payment-merchant-drawer__switch-row">
            <el-switch
              v-model="draft.enabled"
              :disabled="!canEnableMerchant"
              :active-text="
                t(draft.enabled ? 'commerce.payment.enabled' : 'commerce.payment.disabled')
              "
            />
            <span v-if="!canEnableMerchant" class="payment-merchant-drawer__hint">
              {{ t('commerce.payment.credentialFirst') }}
            </span>
          </div>
        </el-form-item>
      </form-section>

      <!-- Section 4: 退款策略开关 -->
      <form-section :title="t('commerce.payment.merchantDrawer.sectionRefundPolicy')" :columns="1">
        <el-alert
          v-if="isEpayV1"
          :title="t('commerce.payment.merchantDrawer.epayV1RefundWarningTitle')"
          :description="t('commerce.payment.merchantDrawer.epayV1RefundWarning')"
          type="warning"
          show-icon
          :closable="false"
        />
        <el-alert
          v-else-if="isEpayV2"
          :title="t('commerce.payment.merchantDrawer.epayV2RefundHint')"
          type="info"
          show-icon
          :closable="false"
        />

        <el-form-item :label="t('commerce.payment.merchantDrawer.allowRefundLabel')">
          <div class="payment-merchant-drawer__switch-row">
            <el-switch
              v-model="draft.allow_refund"
              @change="val => handleAllowRefundChange(Boolean(val))"
            />
            <span class="payment-merchant-drawer__hint">
              {{ t('commerce.payment.merchantDrawer.allowRefundHint') }}
            </span>
          </div>
        </el-form-item>

        <el-form-item :label="t('commerce.payment.merchantDrawer.allowUserRefundLabel')">
          <div class="payment-merchant-drawer__switch-row">
            <el-switch v-model="draft.allow_user_refund" :disabled="!draft.allow_refund" />
            <span class="payment-merchant-drawer__hint">
              {{ t('commerce.payment.merchantDrawer.allowUserRefundHint') }}
            </span>
          </div>
        </el-form-item>
      </form-section>
    </el-form>

    <template #footer="{ close }">
      <el-button :disabled="submitting" @click="close">
        {{ t('common.cancel') }}
      </el-button>
      <el-button
        type="primary"
        :loading="submitting"
        :disabled="reloadRequired"
        @click="handleSubmit"
      >
        {{ t('commerce.payment.merchantDrawer.saveMerchant') }}
      </el-button>
    </template>
  </detail-drawer>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ElMessage, type FormInstance, type FormRules } from 'element-plus';
import { CircleCheck, Lock, Warning } from '@element-plus/icons-vue';
import { BladeBusinessError } from '@/axios';
import {
  savePaymentMerchant,
  type PaymentChannel,
  type PaymentCredentialField,
  type PaymentCredentialFields,
  type PaymentMerchant,
  type SaveMerchantInput,
} from '@/api/commerce/payment';
import DetailDrawer from '@/components/detail-drawer/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import FormSection from '@/components/form-section/main.vue';
import { getAuthSession, isSessionCurrent } from '@/utils/session';
import { versionConflict } from '../adminSupport';
import {
  PAYMENT_CHANNELS,
  buildMerchantNotifyUrl,
  getChannelCredentialFields,
  isEpayChannel,
  supportsRefundQuery,
} from '../rechargePresentation';
import PaymentBrandIcon from './payment-brand-icon.vue';

interface PaymentMerchantDrawerProps {
  modelValue: boolean;
  merchant?: PaymentMerchant | null;
  initialChannel?: PaymentChannel;
  notifyOrigin?: string;
  encryptionReady: boolean;
  reloadRequired?: boolean;
}

type MerchantDraft = SaveMerchantInput & {
  credential_fields: PaymentCredentialFields;
};

const props = withDefaults(defineProps<PaymentMerchantDrawerProps>(), {
  merchant: null,
  initialChannel: 'ALIPAY',
  notifyOrigin: '',
  reloadRequired: false,
});

const emit = defineEmits<{
  'update:modelValue': [visible: boolean];
  saved: [merchant: PaymentMerchant];
  conflict: [];
  reload: [];
}>();

const channels = PAYMENT_CHANNELS;

const createEmptyDraft = (channel: PaymentChannel = 'ALIPAY'): MerchantDraft => ({
  channel,
  merchant_ref: '',
  app_ref: '',
  gateway_url: '',
  notify_url: '',
  name: '',
  enabled: false,
  allow_refund: false,
  allow_user_refund: false,
  revision: '0',
  credential_fields: { wap_enabled: 'false' },
});

const { t } = useI18n();
const formRef = ref<FormInstance>();
const draft = ref<MerchantDraft>(createEmptyDraft());
const replaceCredentials = ref(false);
const initialSnapshot = ref('');
const submitting = ref(false);

const visible = computed({
  get: () => props.modelValue,
  set: value => emit('update:modelValue', value),
});

const isEdit = computed(() => Boolean(props.merchant?.id));
const usesEpayGateway = computed(() => isEpayChannel(draft.value.channel));
const isEpayV1 = computed(() => !supportsRefundQuery(draft.value.channel));
const isEpayV2 = computed(() => draft.value.channel === 'EPAY_V2');
const identityLocked = computed(() => isEdit.value && Boolean(props.merchant?.identity_locked));
const isConfigured = computed(() => Boolean(props.merchant?.credential_configured));
const currentCredentialVersion = computed(() => props.merchant?.credential_version || '1');

const channelLabel = (channel: PaymentChannel) => t(`commerce.payment.channelName.${channel}`);

const drawerTitle = computed(() =>
  isEdit.value
    ? t('commerce.payment.merchantDrawer.editTitle', { name: props.merchant?.name ?? '' })
    : t('commerce.payment.merchantDrawer.createTitle', { channel: channelLabel(draft.value.channel) })
);

const webhookPreviewUrl = computed(() => {
  const custom = draft.value.notify_url?.trim() ?? '';
  if (custom) return custom;
  return isEdit.value
    ? buildMerchantNotifyUrl(props.notifyOrigin, draft.value.channel, draft.value.id)
    : '';
});

const canEnableMerchant = computed(
  () => isConfigured.value || (replaceCredentials.value && props.encryptionReady)
);

const credentialFields = computed<PaymentCredentialField[]>(() => {
  if (!replaceCredentials.value || !props.encryptionReady) return [];
  return getChannelCredentialFields(draft.value.channel);
});

const credentialFieldLabel = (field: PaymentCredentialField) => {
  if (isEpayV2.value && field === 'private_key') {
    return t('commerce.payment.merchantDrawer.epayV2PrivateKeyLabel');
  }
  if (isEpayV2.value && field === 'public_key') {
    return t('commerce.payment.merchantDrawer.epayV2PublicKeyLabel');
  }
  return t(`commerce.payment.field.${field}`);
};

const snapshotState = () =>
  JSON.stringify({
    draft: draft.value,
    replace: replaceCredentials.value,
  });

const dirty = computed(
  () =>
    visible.value &&
    !props.reloadRequired &&
    initialSnapshot.value !== '' &&
    snapshotState() !== initialSnapshot.value
);

const resetFromProps = () => {
  const target = props.merchant;
  if (target) {
    const allowRefund = Boolean(target.allow_refund);
    const allowUserRefund = allowRefund && Boolean(target.allow_user_refund);
    replaceCredentials.value = !target.credential_configured && props.encryptionReady;
    draft.value = {
      id: target.id,
      channel: target.channel,
      merchant_ref: target.merchant_ref,
      app_ref: target.app_ref,
      gateway_url: target.gateway_url,
      notify_url: target.notify_url ?? '',
      name: target.name,
      enabled: target.enabled,
      allow_refund: allowRefund,
      allow_user_refund: allowUserRefund,
      revision: target.revision,
      credential_fields: {
        wap_enabled: target.wap_enabled ? 'true' : 'false',
      },
    };
  } else {
    replaceCredentials.value = props.encryptionReady;
    draft.value = createEmptyDraft(props.initialChannel ?? 'ALIPAY');
  }
  initialSnapshot.value = snapshotState();
  formRef.value?.clearValidate();
};

const handleAllowRefundChange = (allowed: boolean) => {
  if (!allowed) {
    draft.value.allow_user_refund = false;
  }
};

const handleChannelChange = () => {
  if (isEdit.value) return;
  draft.value.credential_fields = { wap_enabled: 'false' };
  draft.value.allow_refund = false;
  draft.value.allow_user_refund = false;
  if (isEpayChannel(draft.value.channel)) {
    draft.value.app_ref = '';
  } else {
    draft.value.gateway_url = '';
  }
  formRef.value?.clearValidate();
};

const handleClosed = () => {
  // 关闭抽屉时清空内存中的明文凭据，防止残留
  draft.value = createEmptyDraft(props.initialChannel ?? 'ALIPAY');
  replaceCredentials.value = false;
  initialSnapshot.value = '';
};

const handleReloadFromConflict = () => {
  emit('update:modelValue', false);
  emit('reload');
};

const isSecretInput = (field: PaymentCredentialField) =>
  field === 'api_v3_key' || field === 'merchant_key';

const isMonoField = (field: PaymentCredentialField) =>
  field === 'private_key' ||
  field === 'public_key' ||
  field === 'merchant_serial' ||
  field === 'platform_serial' ||
  field === 'org_id';

const fieldInputType = (field: PaymentCredentialField) => {
  if (isSecretInput(field)) return 'password';
  if (field === 'private_key' || field === 'public_key') return 'textarea';
  return 'text';
};

const hasFieldValue = (field: PaymentCredentialField) =>
  Boolean((draft.value.credential_fields[field] ?? '').trim());

const isPemValid = (field: 'private_key' | 'public_key') => {
  const trimmed = (draft.value.credential_fields[field] ?? '').trim();
  if (!trimmed) return false;
  if (field === 'private_key') {
    return (
      /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/.test(trimmed) &&
      /-----END (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/.test(trimmed)
    );
  }
  if (isEpayV2.value) {
    return (
      /-----BEGIN PUBLIC KEY-----/.test(trimmed) && /-----END PUBLIC KEY-----/.test(trimmed)
    );
  }
  return (
    /-----BEGIN (?:[A-Z0-9 ]+ )?(?:PUBLIC KEY|CERTIFICATE)-----/.test(trimmed) &&
    /-----END (?:[A-Z0-9 ]+ )?(?:PUBLIC KEY|CERTIFICATE)-----/.test(trimmed)
  );
};

const apiV3Trimmed = computed(() => (draft.value.credential_fields.api_v3_key ?? '').trim());
const apiV3ByteCount = computed(() => new TextEncoder().encode(apiV3Trimmed.value).length);
const apiV3Valid = computed(() => apiV3Trimmed.value.length === 32 && apiV3ByteCount.value === 32);
const apiV3CounterClass = computed(() => {
  if (!apiV3Trimmed.value) return '';
  return apiV3Valid.value
    ? 'payment-merchant-drawer__byte-counter--ok'
    : 'payment-merchant-drawer__byte-counter--warn';
});

// 严格复用原公网 HTTPS URL 校验（拒绝内网 IP、端口、查询参数与控制字符）
const parsePublicHttpsUrl = (raw: string, maxLength: number): URL | null => {
  // eslint-disable-next-line no-control-regex
  if (!raw || raw.length > maxLength || /[\u0000-\u001f\u007f#\\]/.test(raw)) return null;
  if (!/^https:\/\//i.test(raw)) return null;
  const afterScheme = raw.slice('https://'.length);
  const authorityEnd = afterScheme.search(/[/?#]/);
  const rawAuthority = authorityEnd === -1 ? afterScheme : afterScheme.slice(0, authorityEnd);
  if (!rawAuthority || rawAuthority.includes(':') || rawAuthority.includes('@')) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash) {
      return null;
    }
    const host = url.hostname.toLowerCase();
    if (
      !host ||
      host.startsWith('[') ||
      host.includes(':') ||
      host.startsWith('.') ||
      host.endsWith('.') ||
      host.includes('..')
    ) {
      return null;
    }
    const labels = host.split('.');
    if (labels.length < 2) return null;
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return null;
    if (/^\d+$/.test(labels[labels.length - 1])) return null;
    if (labels.some(label => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) {
      return null;
    }
    return url;
  } catch {
    return null;
  }
};

const rules = computed<FormRules>(() => {
  const required = { required: true, message: t('commerce.payment.required'), trigger: 'blur' };
  const refPattern = {
    pattern: /^[A-Za-z0-9_-]{1,128}$/,
    message: t('commerce.payment.invalidMerchantRef'),
    trigger: 'blur',
  };
  const gatewayUrlRule = {
    validator: (_rule: object, value: string, callback: (error?: Error) => void) => {
      const raw = value?.trim() ?? '';
      if (!raw) return callback();
      const url = parsePublicHttpsUrl(raw, 512);
      if (url && !url.search && !raw.includes('?')) return callback();
      callback(new Error(t('commerce.payment.invalidGateway')));
    },
    trigger: 'blur',
  };

  const notifyUrlRule = {
    validator: (_rule: object, value: string, callback: (error?: Error) => void) => {
      const raw = value?.trim() ?? '';
      if (!raw) return callback();
      const url = parsePublicHttpsUrl(raw, 256);
      if (url && !url.search && !raw.includes('?')) return callback();
      callback(new Error(t('commerce.payment.invalidMerchantNotifyUrl')));
    },
    trigger: 'blur',
  };

  const checks: FormRules = {
    name: [{ ...required, whitespace: true }],
    channel: [{ ...required, trigger: 'change' }],
    merchant_ref: [required, refPattern],
    notify_url: [notifyUrlRule],
  };

  if (usesEpayGateway.value) {
    checks.gateway_url = [required, gatewayUrlRule];
  } else {
    checks.app_ref = [required, refPattern];
  }

  credentialFields.value.forEach(field => {
    if (field === 'api_v3_key') {
      checks[`credential_fields.${field}`] = [
        { ...required, whitespace: true },
        {
          validator: (_rule: object, value: string, callback: (error?: Error) => void) => {
            const raw = value?.trim() ?? '';
            if (!raw) return callback();
            const byteLength = new TextEncoder().encode(raw).length;
            callback(
              raw.length === 32 && byteLength === 32
                ? undefined
                : new Error(t('commerce.payment.invalidApiV3Key'))
            );
          },
          trigger: 'blur',
        },
      ];
    } else if (field !== 'org_id') {
      checks[`credential_fields.${field}`] = [{ ...required, whitespace: true }];
    }
  });

  return checks;
});

const handleSubmit = async () => {
  const generation = getAuthSession()?.generation;
  if (submitting.value || props.reloadRequired || !formRef.value || !generation) return;
  submitting.value = true;
  try {
    const valid = await formRef.value.validate().catch(() => false);
    if (!valid || !isSessionCurrent(generation)) return;

    const current = draft.value;
    const shouldWriteCredentials = replaceCredentials.value && props.encryptionReady;
    const credentialPayload: PaymentCredentialFields = {};
    if (shouldWriteCredentials) {
      for (const key of [...credentialFields.value, 'wap_enabled' as const]) {
        const value = current.credential_fields[key];
        if (value?.trim() && (key !== 'wap_enabled' || current.channel === 'ALIPAY')) {
          credentialPayload[key] = value.trim();
        }
      }
    }

    const allowRefund = Boolean(current.allow_refund);
    const allowUserRefund = allowRefund && Boolean(current.allow_user_refund);
    const epayGateway = isEpayChannel(current.channel);

    const saved = await savePaymentMerchant({
      id: current.id,
      channel: current.channel,
      merchant_ref: current.merchant_ref.trim(),
      app_ref: epayGateway ? '' : current.app_ref.trim(),
      gateway_url: epayGateway ? current.gateway_url.trim() : '',
      notify_url: current.notify_url?.trim() ?? '',
      name: current.name.trim(),
      enabled: canEnableMerchant.value ? current.enabled : false,
      allow_refund: allowRefund,
      allow_user_refund: allowUserRefund,
      revision: current.revision,
      credential_fields: shouldWriteCredentials ? credentialPayload : undefined,
    });

    if (!isSessionCurrent(generation)) return;
    initialSnapshot.value = snapshotState();
    emit('saved', saved);
    emit('update:modelValue', false);
    ElMessage.success(t('common.operationSuccess'));
  } catch (error) {
    if (!isSessionCurrent(generation)) return;
    if (
      versionConflict(error as object) ||
      (error instanceof BladeBusinessError && error.code === 48302)
    ) {
      emit('conflict');
      ElMessage.warning(t('commerce.payment.versionConflict'));
    } else {
      ElMessage.error(
        error instanceof BladeBusinessError ? error.message : t('commerce.payment.saveUnconfirmed')
      );
    }
  } finally {
    submitting.value = false;
  }
};

watch(
  [() => props.modelValue, () => props.merchant, () => props.initialChannel],
  ([opened]) => {
    if (opened) resetFromProps();
  },
  { immediate: true }
);

watch(canEnableMerchant, allowed => {
  if (!allowed) draft.value.enabled = false;
});

watch(
  () => draft.value.allow_refund,
  allowed => {
    if (!allowed) {
      draft.value.allow_user_refund = false;
    }
  }
);
</script>

<style scoped lang="scss">
@use '@/views/commerce/styles/pay-tokens';

.payment-merchant-drawer__header-meta {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.payment-merchant-drawer__form {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
}

.payment-merchant-drawer__select {
  width: 100%;
}

.payment-merchant-drawer__channel-option {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
}

.payment-merchant-drawer__webhook-preview {
  margin-top: var(--saber-space-4);
}

.payment-merchant-drawer__security-strip {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
  padding: var(--saber-space-2) var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
}

.payment-merchant-drawer__security-icon {
  color: var(--el-color-success);
  flex-shrink: 0;
}

.payment-merchant-drawer__rotation-box {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3) var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
}

.payment-merchant-drawer__version-info {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.payment-merchant-drawer__field-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  margin-top: var(--saber-space-1);
  gap: var(--saber-space-2);
}

.payment-merchant-drawer__hint {
  display: block;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.payment-merchant-drawer__format-pill {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
  padding: var(--saber-space-1) var(--saber-space-2);
  border-radius: var(--saber-radius-round);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
  line-height: var(--saber-line-height-tight);
}

.payment-merchant-drawer__format-pill--ok {
  background: var(--saber-pay-success-soft);
  color: var(--el-color-success);
}

.payment-merchant-drawer__format-pill--warn {
  background: var(--saber-pay-warning-soft);
  color: var(--el-color-warning);
}

.payment-merchant-drawer__byte-counter {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
}

.payment-merchant-drawer__byte-counter--ok {
  color: var(--el-color-success);
  font-weight: 600;
}

.payment-merchant-drawer__byte-counter--warn {
  color: var(--el-color-warning);
  font-weight: 600;
}

.payment-merchant-drawer__switch-row {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--saber-space-1);
}
</style>
