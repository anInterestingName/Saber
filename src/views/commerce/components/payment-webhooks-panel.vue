<template>
  <section class="payment-webhooks-panel" :aria-label="t('commerce.payment.tabs.webhooks')">
    <div class="payment-webhooks-panel__left">
      <article class="payment-webhooks-card">
        <header class="payment-webhooks-card__header">
          <div class="payment-webhooks-card__heading">
            <h2 class="payment-webhooks-card__title">
              {{ t('commerce.payment.webhooks.addressesTitle') }}
            </h2>
            <p class="payment-webhooks-card__desc">{{ t('commerce.payment.addressHint') }}</p>
          </div>
          <span class="payment-webhooks-card__revision saber-mono">
            {{
              t('commerce.payment.revisionBadge', {
                revision: settings.addresses?.revision || '0',
              })
            }}
          </span>
        </header>

        <div class="payment-webhooks-card__body">
          <el-form
            ref="addressFormRef"
            :model="addressDraft"
            :rules="addressRules"
            label-position="top"
            autocomplete="off"
          >
            <form-section :columns="1" :divided="false">
              <el-form-item :label="t('commerce.payment.notifyOrigin')" prop="notify_origin">
                <el-input
                  v-model.trim="addressDraft.notify_origin"
                  class="saber-mono"
                  maxlength="192"
                  placeholder="https://api.example.com"
                  :disabled="!canEdit || busy || reloadRequired || savingAddresses"
                />
              </el-form-item>

              <el-form-item :label="t('commerce.payment.returnUrl')" prop="return_url">
                <el-input
                  v-model.trim="addressDraft.return_url"
                  class="saber-mono"
                  maxlength="1024"
                  placeholder="https://shop.example.com/commerce/my-assets"
                  :disabled="!canEdit || busy || reloadRequired || savingAddresses"
                />
              </el-form-item>
            </form-section>
          </el-form>
        </div>

        <footer v-if="canEdit" class="payment-webhooks-card__footer">
          <el-button
            type="primary"
            size="small"
            :loading="savingAddresses"
            :disabled="!canSaveAddresses"
            @click="submitAddresses"
          >
            {{ t('commerce.payment.webhooks.saveAddresses') }}
          </el-button>
        </footer>
      </article>

      <article class="payment-webhooks-card">
        <header class="payment-webhooks-card__header">
          <div class="payment-webhooks-card__heading">
            <h2 class="payment-webhooks-card__title">
              {{ t('commerce.payment.webhooks.endpointsTitle') }}
            </h2>
            <p class="payment-webhooks-card__desc">
              {{ t('commerce.payment.webhooks.endpointsDesc') }}
            </p>
          </div>
        </header>

        <div class="payment-webhooks-card__body">
          <div v-if="!settings.merchants.length" class="payment-webhooks-empty">
            {{ t('commerce.payment.webhooks.endpointsEmpty') }}
          </div>

          <div v-else-if="!hasAnyMerchantEndpoint" class="payment-webhooks-empty">
            {{ t('commerce.payment.webhooks.endpointsNeedOrigin') }}
          </div>

          <div v-else class="payment-webhooks-endpoints">
            <div
              v-for="merchant in settings.merchants"
              :key="merchant.id"
              class="payment-webhooks-endpoint"
            >
              <div class="payment-webhooks-endpoint__head">
                <div class="payment-webhooks-endpoint__identity">
                  <payment-brand-icon :channel="merchant.channel" size="sm" />
                  <span class="payment-webhooks-endpoint__name">{{ merchant.name }}</span>
                </div>
                <div class="payment-webhooks-endpoint__tags">
                  <el-tag
                    v-if="merchant.notify_url?.trim()"
                    size="small"
                    effect="plain"
                    type="info"
                  >
                    {{ t('commerce.payment.webhooks.customOverrideTag') }}
                  </el-tag>
                  <el-tag size="small" effect="plain" type="info">
                    {{ t(`commerce.payment.channelName.${merchant.channel}`) }}
                  </el-tag>
                  <status-tag
                    :tone="merchant.enabled ? 'success' : 'neutral'"
                    :label="
                      t(merchant.enabled ? 'commerce.payment.enabled' : 'commerce.payment.disabled')
                    "
                  />
                </div>
              </div>

              <detail-section variant="plain" :columns="1" :divided="false">
                <field-value
                  v-if="merchantEndpoint(merchant)"
                  :label="t('commerce.payment.notifyUrl')"
                  :value="merchantEndpoint(merchant)"
                  mono
                  copyable
                />
                <field-value
                  v-else
                  :label="t('commerce.payment.notifyUrl')"
                  :value="t('commerce.payment.webhooks.endpointMissing')"
                />
              </detail-section>
            </div>
          </div>
        </div>
      </article>
    </div>

    <div class="payment-webhooks-panel__right">
      <article class="payment-webhooks-card">
        <header class="payment-webhooks-card__header">
          <div class="payment-webhooks-security__head">
            <span
              class="payment-webhooks-security__icon"
              :class="
                settings.encryption_ready
                  ? 'payment-webhooks-security__icon--ready'
                  : 'payment-webhooks-security__icon--missing'
              "
              aria-hidden="true"
            >
              <el-icon><Lock /></el-icon>
            </span>
            <div class="payment-webhooks-card__heading">
              <h2 class="payment-webhooks-card__title">
                {{ t('commerce.payment.webhooks.securityTitle') }}
              </h2>
              <status-tag
                :tone="settings.encryption_ready ? 'success' : 'warning'"
                :label="
                  t(
                    settings.encryption_ready
                      ? 'commerce.payment.webhooks.encryptionReady'
                      : 'commerce.payment.webhooks.encryptionMissing'
                  )
                "
              />
            </div>
          </div>
        </header>

        <div class="payment-webhooks-card__body">
          <template v-if="!settings.encryption_ready">
            <inline-hint tone="warning">
              <strong>{{ t('commerce.payment.webhooks.encryptionGuideTitle') }}</strong>
              — {{ t('commerce.payment.webhooks.encryptionGuideBody') }}
            </inline-hint>
            <pre class="payment-webhooks-security__code saber-mono">PaymentKeyring:
  Active: k1
  Keys:
    k1: &lt;32-byte-base64-key&gt;</pre>
          </template>

          <detail-section variant="bordered" :columns="1" :divided="false">
            <field-value
              :label="t('commerce.payment.credential')"
              :value="t('commerce.payment.webhooks.policyAes')"
              multiline
            />
            <field-value
              :label="t('commerce.payment.replaceCredential')"
              :value="t('commerce.payment.webhooks.policyRotation')"
              multiline
            />
            <field-value
              :label="t('commerce.payment.gateway')"
              :value="t('commerce.payment.webhooks.policySsrf')"
              multiline
            />
            <field-value
              :label="t('commerce.payment.bindings')"
              :value="t('commerce.payment.webhooks.policySnapshot')"
              multiline
            />
          </detail-section>
        </div>
      </article>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import type { FormInstance, FormRules } from 'element-plus';
import { Lock } from '@element-plus/icons-vue';
import { BladeBusinessError } from '@/axios';
import {
  savePaymentAddresses,
  type PaymentAddresses,
  type PaymentSettings,
} from '@/api/commerce/payment';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import FormSection from '@/components/form-section/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import {
  showErrorMessage,
  showSuccessMessage,
  showWarningMessage,
} from '@/utils/feedback';
import { getAuthSession, isSessionCurrent } from '@/utils/session';
import { versionConflict } from '../adminSupport';
import { buildMerchantNotifyUrl } from '../rechargePresentation';
import PaymentBrandIcon from './payment-brand-icon.vue';

const MAX_NOTIFY_ORIGIN_LENGTH = 192;
const MAX_RETURN_URL_LENGTH = 1024;

const props = defineProps<{
  settings: PaymentSettings;
  canEdit: boolean;
  busy: boolean;
  reloadRequired: boolean;
}>();

const emit = defineEmits<{
  savedAddresses: [settings: PaymentSettings];
  conflict: [];
  'update:dirty': [dirty: boolean];
}>();

const { t } = useI18n();

const addressFormRef = ref<FormInstance>();
const savingAddresses = ref(false);

const createAddressDraft = (addresses?: PaymentAddresses): PaymentAddresses => ({
  notify_origin: addresses?.notify_origin ?? '',
  return_url: addresses?.return_url ?? '',
  revision: addresses?.revision ?? '0',
});

const addressDraft = ref<PaymentAddresses>(createAddressDraft(props.settings.addresses));
const lastSyncedAddressesSnapshot = ref(JSON.stringify(props.settings.addresses ?? null));

watch(
  () => props.settings.addresses,
  next => {
    const serialized = JSON.stringify(next ?? null);
    if (serialized === lastSyncedAddressesSnapshot.value) return;
    lastSyncedAddressesSnapshot.value = serialized;
    addressDraft.value = createAddressDraft(next);
  },
  { deep: true }
);

const savedNotifyOrigin = computed(() => props.settings.addresses?.notify_origin?.trim() ?? '');
const merchantEndpoint = (merchant: PaymentSettings['merchants'][number]) =>
  buildMerchantNotifyUrl(savedNotifyOrigin.value, merchant.channel, merchant.id, merchant.notify_url);
const hasAnyMerchantEndpoint = computed(
  () =>
    Boolean(savedNotifyOrigin.value) ||
    props.settings.merchants.some(merchant => Boolean(merchant.notify_url?.trim()))
);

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

const isValidNotifyOrigin = (raw: string): boolean => {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  const url = parsePublicHttpsUrl(trimmed, MAX_NOTIFY_ORIGIN_LENGTH);
  return Boolean(
    url && !url.search && !trimmed.includes('?') && (url.pathname === '' || url.pathname === '/')
  );
};

const isValidReturnUrl = (raw: string): boolean => {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  return Boolean(parsePublicHttpsUrl(trimmed, MAX_RETURN_URL_LENGTH));
};

const addressRules = computed<FormRules>(() => ({
  notify_origin: [
    { required: true, message: t('commerce.payment.required'), trigger: 'blur' },
    {
      validator: (_rule: object, value: string, callback: (error?: Error) => void) => {
        const raw = value?.trim() ?? '';
        if (!raw) return callback();
        callback(
          isValidNotifyOrigin(raw) ? undefined : new Error(t('commerce.payment.invalidNotifyOrigin'))
        );
      },
      trigger: ['blur', 'change'],
    },
  ],
  return_url: [
    {
      validator: (_rule: object, value: string, callback: (error?: Error) => void) => {
        const raw = value?.trim() ?? '';
        if (!raw) return callback();
        callback(
          isValidReturnUrl(raw) ? undefined : new Error(t('commerce.payment.invalidAddress'))
        );
      },
      trigger: ['blur', 'change'],
    },
  ],
}));

const addressDirty = computed(() => {
  const saved = props.settings.addresses;
  return (
    addressDraft.value.notify_origin.trim() !== (saved?.notify_origin ?? '').trim() ||
    addressDraft.value.return_url.trim() !== (saved?.return_url ?? '').trim()
  );
});
watch(addressDirty, value => emit('update:dirty', value), { immediate: true });

const addressValid = computed(
  () =>
    isValidNotifyOrigin(addressDraft.value.notify_origin) &&
    isValidReturnUrl(addressDraft.value.return_url)
);

const canSaveAddresses = computed(
  () =>
    props.canEdit &&
    !props.busy &&
    !props.reloadRequired &&
    !savingAddresses.value &&
    addressDirty.value &&
    addressValid.value
);

const submitAddresses = async () => {
  const generation = getAuthSession()?.generation;
  if (!canSaveAddresses.value || !addressFormRef.value || !generation) return;
  savingAddresses.value = true;
  try {
    const valid = await addressFormRef.value.validate().catch(() => false);
    if (!valid || !isSessionCurrent(generation)) return;
    const nextSettings = await savePaymentAddresses({
      notify_origin: addressDraft.value.notify_origin.trim(),
      return_url: addressDraft.value.return_url.trim(),
      revision: props.settings.addresses?.revision || '0',
    });
    if (!isSessionCurrent(generation)) return;
    addressDraft.value = createAddressDraft(nextSettings.addresses);
    lastSyncedAddressesSnapshot.value = JSON.stringify(nextSettings.addresses ?? null);
    emit('savedAddresses', nextSettings);
    showSuccessMessage(t('commerce.payment.webhooks.addressesSaved'));
  } catch (error) {
    if (!isSessionCurrent(generation)) return;
    if (
      versionConflict(error as object) ||
      (error instanceof BladeBusinessError && error.code === 48302)
    ) {
      emit('conflict');
      showWarningMessage(t('commerce.payment.versionConflict'));
      return;
    }
    showErrorMessage(
      error instanceof BladeBusinessError ? error.message : t('commerce.payment.saveUnconfirmed')
    );
  } finally {
    savingAddresses.value = false;
  }
};
</script>

<style scoped lang="scss">
@use '@/views/commerce/styles/pay-tokens';

.payment-webhooks-panel {
  display: grid;
  grid-template-columns: minmax(0, 1.25fr) minmax(300px, 0.75fr);
  gap: var(--saber-space-5);
  align-items: start;
  min-width: 0;
}

.payment-webhooks-panel__left,
.payment-webhooks-panel__right {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-5);
  min-width: 0;
}

.payment-webhooks-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-overlay);
  background: var(--saber-surface);
  overflow: hidden;
}

.payment-webhooks-card__header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4) var(--saber-space-5);
  border-bottom: 1px solid var(--saber-border);
}

.payment-webhooks-card__heading {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--saber-space-1);
  min-width: 0;
  flex: 1 1 200px;
}

.payment-webhooks-card__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-md);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.payment-webhooks-card__desc {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.payment-webhooks-card__revision {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.payment-webhooks-card__body {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
  padding: var(--saber-space-4) var(--saber-space-5);
}

.payment-webhooks-card__footer {
  display: flex;
  justify-content: flex-end;
  padding: var(--saber-space-3) var(--saber-space-5);
  border-top: 1px solid var(--saber-border);
  background: var(--saber-surface-muted);
}

.payment-webhooks-empty {
  padding: var(--saber-space-5);
  border: 1px dashed var(--saber-border-strong);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  text-align: center;
}

.payment-webhooks-endpoints {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
}

.payment-webhooks-endpoint {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3) var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
}

.payment-webhooks-endpoint__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.payment-webhooks-endpoint__identity {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
  min-width: 0;
}

.payment-webhooks-endpoint__name {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
}

.payment-webhooks-endpoint__tags {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
}

.payment-webhooks-security__head {
  display: flex;
  align-items: center;
  gap: var(--saber-space-3);
  min-width: 0;
  width: 100%;
}

.payment-webhooks-security__icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  flex-shrink: 0;
  border-radius: var(--saber-radius-surface);
  font-size: var(--saber-font-size-lg);
}

.payment-webhooks-security__icon--ready {
  background: var(--saber-pay-success-soft);
  color: var(--saber-status-success-text);
}

.payment-webhooks-security__icon--missing {
  background: var(--saber-pay-warning-soft);
  color: var(--saber-status-warning-text);
}

.payment-webhooks-security__code {
  margin: 0;
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xs);
  overflow-x: auto;
}

@media (max-width: 1023px) {
  .payment-webhooks-panel {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 640px) {
  .payment-webhooks-card__header,
  .payment-webhooks-card__body,
  .payment-webhooks-card__footer {
    padding-left: var(--saber-space-4);
    padding-right: var(--saber-space-4);
  }
}
</style>
