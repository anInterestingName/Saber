<template>
  <div class="provider-hub">
    <!-- Section A: 已接入服务商网格 -->
    <section class="provider-hub__section">
      <header class="provider-hub__section-header">
        <div class="provider-hub__section-title-group">
          <h2 class="provider-hub__section-title">
            {{ t('commerce.payment.providerHub.configuredTitle') }}
          </h2>
          <el-tag size="small" type="info" effect="plain" class="saber-mono">
            {{
              t('commerce.payment.providerHub.configuredCount', {
                count: settings.merchants.length,
              })
            }}
          </el-tag>
        </div>
        <el-button
          v-if="canEdit"
          type="primary"
          :icon="Plus"
          :disabled="busy || reloadRequired"
          @click="emit('create')"
        >
          {{ t('commerce.payment.addMerchant') }}
        </el-button>
      </header>

      <div v-if="settings.merchants.length === 0" class="provider-hub__empty">
        <el-empty
          :description="t('commerce.payment.providerHub.emptyConfigured')"
          :image-size="64"
        >
          <div v-if="canEdit" class="provider-hub__empty-actions">
            <el-button
              type="primary"
              :icon="Plus"
              :disabled="busy || reloadRequired"
              @click="emit('create', 'ALIPAY')"
            >
              {{ t('commerce.payment.channelName.ALIPAY') }}
            </el-button>
            <el-button
              :icon="Plus"
              :disabled="busy || reloadRequired"
              @click="emit('create', 'EPAY_V2')"
            >
              {{ t('commerce.payment.channelName.EPAY_V2') }}
            </el-button>
            <el-button
              :icon="Plus"
              :disabled="busy || reloadRequired"
              @click="emit('create', 'EPAY')"
            >
              {{ t('commerce.payment.channelName.EPAY') }}
            </el-button>
          </div>
        </el-empty>
      </div>

      <div v-else class="provider-hub__grid">
        <article
          v-for="merchant in settings.merchants"
          :key="merchant.id"
          class="provider-card"
          :class="{ 'provider-card--disabled': !merchant.enabled }"
        >
          <div class="provider-card__body">
            <!-- 头部：品牌图标 + 名称 + 标签 + 行内启停开关 -->
            <div class="provider-card__header">
              <div class="provider-card__identity">
                <payment-brand-icon :channel="merchant.channel" size="md" />
                <div class="provider-card__title-wrap">
                  <h3 class="provider-card__name" :title="merchant.name">
                    {{ merchant.name }}
                  </h3>
                  <div class="provider-card__badges">
                    <el-tag size="small" type="info" effect="plain">
                      {{ t(`commerce.payment.channelName.${merchant.channel}`) }}
                    </el-tag>
                    <el-tag
                      v-if="merchant.credential_configured"
                      size="small"
                      type="success"
                      effect="light"
                      class="saber-mono"
                    >
                      {{
                        t('commerce.payment.credentialVersionBadge', {
                          version: merchant.credential_version || '1',
                        })
                      }}
                    </el-tag>
                    <el-tag v-else size="small" type="warning" effect="light">
                      {{ t('commerce.payment.unconfigured') }}
                    </el-tag>
                    <el-tag v-if="merchant.identity_locked" size="small" type="info" effect="plain">
                      {{ t('commerce.payment.providerHub.identityLockedTag') }}
                    </el-tag>
                  </div>
                </div>
              </div>

              <el-switch
                :model-value="merchant.enabled"
                :loading="togglingMerchantId === merchant.id"
                :disabled="!canEdit || busy || reloadRequired || Boolean(togglingMerchantId)"
                :aria-label="merchant.name"
                @change="val => handleSwitchChange(merchant, Boolean(val))"
              />
            </div>

            <!-- 商户结构化元数据 -->
            <div class="provider-card__details">
              <detail-section variant="plain" :columns="1" :divided="false">
                <field-value
                  :label="
                    t(
                      isEpayChannel(merchant.channel)
                        ? 'commerce.payment.pid'
                        : 'commerce.payment.merchantRef'
                    )
                  "
                  :value="merchant.merchant_ref"
                  mono
                  copyable
                  truncate
                />
                <field-value
                  v-if="!isEpayChannel(merchant.channel)"
                  :label="t('commerce.payment.appRef')"
                  :value="merchant.app_ref"
                  mono
                  copyable
                  truncate
                />
                <field-value
                  :label="t('commerce.payment.gateway')"
                  :value="merchant.gateway_url || t('commerce.payment.officialGateway')"
                  :mono="Boolean(merchant.gateway_url)"
                  :copyable="Boolean(merchant.gateway_url)"
                  truncate
                />
                <field-value
                  v-if="merchantNotifyUrl(merchant)"
                  :label="t('commerce.payment.notifyUrl')"
                  :value="merchantNotifyUrl(merchant)"
                  mono
                  copyable
                  truncate
                />
                <field-value v-else :label="t('commerce.payment.notifyUrl')">
                  <el-button
                    link
                    type="warning"
                    size="small"
                    class="provider-card__origin-link"
                    @click="emit('navigate-webhooks')"
                  >
                    {{ t('commerce.payment.providerHub.notifyOriginMissing') }}
                  </el-button>
                </field-value>
              </detail-section>
            </div>

            <!-- 能力矩阵徽章 -->
            <div class="provider-card__capabilities">
              <span
                v-for="item in merchantCapabilityItems(merchant)"
                :key="item.key"
                class="provider-cap-pill"
                :class="
                  item.active
                    ? 'provider-cap-pill--active'
                    : 'provider-cap-pill--muted'
                "
              >
                <span
                  class="provider-cap-pill__dot"
                  :class="
                    item.active
                      ? 'provider-cap-pill__dot--active'
                      : 'provider-cap-pill__dot--muted'
                  "
                />
                <span>{{ item.label }}</span>
              </span>
            </div>

            <!-- 当前承接支付方式 -->
            <div class="provider-card__serving">
              <span class="provider-card__serving-label">
                {{ t('commerce.payment.capability.servingMethods') }}
              </span>
              <div v-if="servingMethods(merchant.id).length > 0" class="provider-card__serving-tags">
                <el-tag
                  v-for="method in servingMethods(merchant.id)"
                  :key="method"
                  size="small"
                  effect="light"
                >
                  {{ t(`commerce.payment.channelName.${method}`) }}
                </el-tag>
              </div>
              <span v-else class="provider-card__serving-empty">
                {{ t('commerce.payment.capability.noServingMethods') }}
              </span>
            </div>
          </div>

          <footer v-if="canEdit" class="provider-card__footer">
            <el-tooltip
              :disabled="!deleteBlockReason(merchant)"
              :content="deleteBlockReason(merchant)"
              placement="top"
            >
              <span>
                <el-button
                  size="small"
                  type="danger"
                  link
                  :icon="Delete"
                  :loading="deletingMerchantId === merchant.id"
                  :disabled="busy || reloadRequired || Boolean(deleteBlockReason(merchant))"
                  @click="emit('delete', merchant)"
                >
                  {{ t('commerce.payment.providerHub.deleteMerchant') }}
                </el-button>
              </span>
            </el-tooltip>
            <div class="provider-card__actions">
              <el-button
                size="small"
                :icon="Connection"
                :loading="diagnosingMerchantId === merchant.id"
                :disabled="busy || reloadRequired || Boolean(diagnosingMerchantId)"
                @click="emit('diagnose', merchant)"
              >
                {{ t('commerce.payment.providerHub.runDiagnostic') }}
              </el-button>
              <el-button
                size="small"
                type="primary"
                plain
                :icon="Setting"
                :disabled="busy || reloadRequired"
                @click="emit('edit', merchant)"
              >
                {{
                  t(
                    merchant.credential_configured
                      ? 'commerce.payment.providerHub.manageMerchant'
                      : 'commerce.payment.providerHub.configureCredentials'
                  )
                }}
              </el-button>
            </div>
          </footer>
        </article>
      </div>
    </section>

    <!-- Section B: 开放支付通道目录 -->
    <section class="provider-hub__section">
      <header class="provider-hub__directory-header">
        <h2 class="provider-hub__section-title">
          {{ t('commerce.payment.providerHub.directoryTitle') }}
        </h2>
        <p class="provider-hub__section-desc">
          {{ t('commerce.payment.providerHub.directoryDesc') }}
        </p>
      </header>

      <div v-for="group in directoryGroups" :key="group.key" class="provider-directory__group">
        <div class="provider-directory__group-title">
          <span>{{ t(group.titleKey) }}</span>
          <el-tag size="small" type="info" effect="plain">
            {{ t(group.badgeKey) }}
          </el-tag>
        </div>

        <div class="provider-hub__grid">
          <article
            v-for="channel in group.channels"
            :key="channel"
            class="directory-card"
          >
            <div class="directory-card__top">
              <div class="directory-card__identity">
                <payment-brand-icon :channel="channel" size="md" />
                <div class="directory-card__title-wrap">
                  <div class="directory-card__title-row">
                    <h3 class="directory-card__name">
                      {{ t(`commerce.payment.channelName.${channel}`) }}
                    </h3>
                    <el-tag
                      v-if="channelInstanceCount(channel) > 0"
                      size="small"
                      type="primary"
                      effect="light"
                      class="saber-mono"
                    >
                      {{
                        t('commerce.payment.providerHub.configuredCount', {
                          count: channelInstanceCount(channel),
                        })
                      }}
                    </el-tag>
                  </div>
                  <div class="directory-card__methods">
                    <el-tag
                      v-for="method in getChannelCapabilities(channel).methods"
                      :key="method"
                      size="small"
                      type="info"
                      effect="plain"
                    >
                      {{ t(`commerce.payment.channelName.${method}`) }}
                    </el-tag>
                  </div>
                </div>
              </div>
            </div>

            <p class="directory-card__desc">
              {{ t(`commerce.payment.providerHub.channelDesc.${channel}`) }}
            </p>

            <div class="directory-card__footer">
              <div class="directory-card__caps">
                <span
                  v-for="cap in directoryCapabilityItems(channel)"
                  :key="cap.key"
                  class="provider-cap-pill"
                  :class="
                    cap.active ? 'provider-cap-pill--active' : 'provider-cap-pill--muted'
                  "
                >
                  <span
                    class="provider-cap-pill__dot"
                    :class="
                      cap.active
                        ? 'provider-cap-pill__dot--active'
                        : 'provider-cap-pill__dot--muted'
                    "
                  />
                  <span>{{ cap.label }}</span>
                </span>
              </div>

              <el-button
                v-if="canEdit"
                size="small"
                type="primary"
                plain
                :icon="Plus"
                :disabled="busy || reloadRequired"
                @click="emit('create', channel)"
              >
                {{ t('commerce.payment.providerHub.addInstance') }}
              </el-button>
            </div>
          </article>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { ElMessage } from 'element-plus';
import { Connection, Delete, Plus, Setting } from '@element-plus/icons-vue';
import type {
  PaymentChannel,
  PaymentMerchant,
  PaymentMethod,
  PaymentSettings,
} from '@/api/commerce/payment';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import {
  buildMerchantNotifyUrl,
  getChannelCapabilities,
  isEpayChannel,
} from '../rechargePresentation';
import PaymentBrandIcon from './payment-brand-icon.vue';

interface PaymentProviderHubProps {
  settings: PaymentSettings;
  canEdit: boolean;
  busy: boolean;
  reloadRequired: boolean;
  diagnosingMerchantId?: string;
  togglingMerchantId?: string;
  deletingMerchantId?: string;
}

interface CapabilityPill {
  key: string;
  label: string;
  active: boolean;
}

interface DirectoryGroup {
  key: 'direct' | 'aggregator';
  titleKey: string;
  badgeKey: string;
  channels: PaymentChannel[];
}

const props = withDefaults(defineProps<PaymentProviderHubProps>(), {
  diagnosingMerchantId: '',
  togglingMerchantId: '',
  deletingMerchantId: '',
});

const emit = defineEmits<{
  create: [channel?: PaymentChannel];
  edit: [merchant: PaymentMerchant];
  delete: [merchant: PaymentMerchant];
  'toggle-enabled': [merchant: PaymentMerchant, nextEnabled: boolean];
  diagnose: [merchant: PaymentMerchant];
  'navigate-webhooks': [];
}>();

const { t } = useI18n();

const directoryGroups: DirectoryGroup[] = [
  {
    key: 'direct',
    titleKey: 'commerce.payment.providerHub.directGroup',
    badgeKey: 'commerce.payment.capability.directBadge',
    channels: ['ALIPAY', 'WECHAT'],
  },
  {
    key: 'aggregator',
    titleKey: 'commerce.payment.providerHub.aggregatorGroup',
    badgeKey: 'commerce.payment.capability.aggregatorBadge',
    channels: ['EPAY_V2', 'EPAY', 'ALLINPAY'],
  },
];

const merchantNotifyUrl = (merchant: PaymentMerchant) =>
  buildMerchantNotifyUrl(
    props.settings.addresses?.notify_origin,
    merchant.channel,
    merchant.id,
    merchant.notify_url
  );

const servingMethods = (merchantId: string): PaymentMethod[] =>
  props.settings.bindings
    .filter(binding => binding.enabled && binding.merchant_id === merchantId)
    .sort((left, right) => left.sort - right.sort)
    .map(binding => binding.method);

const deleteBlockReason = (merchant: PaymentMerchant): string => {
  if (merchant.identity_locked) {
    return t('commerce.payment.providerHub.deleteDisabledLocked');
  }
  if (servingMethods(merchant.id).length > 0) {
    return t('commerce.payment.providerHub.deleteDisabledServing');
  }
  return '';
};

const channelInstanceCount = (channel: PaymentChannel) =>
  props.settings.merchants.filter(item => item.channel === channel).length;

const merchantCapabilityItems = (merchant: PaymentMerchant): CapabilityPill[] => {
  const cap = getChannelCapabilities(merchant.channel, merchant);
  const mobileLabel =
    merchant.channel === 'ALIPAY'
      ? t(cap.mobile ? 'commerce.payment.capability.h5' : 'commerce.payment.delivery.mobileDisabled')
      : t('commerce.payment.capability.h5');

  const refundCapability = (() => {
    if (!cap.refund) {
      return {
        label: t('commerce.payment.capability.refundUnsupported'),
        active: false,
      };
    }
    if (!merchant.allow_refund) {
      return {
        label: t('commerce.payment.capability.refundDisabled'),
        active: false,
      };
    }
    if (merchant.allow_user_refund) {
      return {
        label: t('commerce.payment.capability.refundAdminAndUser'),
        active: true,
      };
    }
    return {
      label: t('commerce.payment.capability.refundAdminOnly'),
      active: true,
    };
  })();

  const items: CapabilityPill[] = [
    { key: 'pc', label: t('commerce.payment.capability.pc'), active: cap.desktop },
    { key: 'h5', label: mobileLabel, active: cap.mobile },
    {
      key: 'refund',
      label: refundCapability.label,
      active: refundCapability.active,
    },
  ];
  if (merchant.allow_refund && !cap.refundQuery) {
    items.push({
      key: 'refund-manual',
      label: t('commerce.payment.capability.refundManualVerify'),
      active: true,
    });
  }
  items.push({
    key: 'reconcile',
    label: t(
      cap.reconcile
        ? 'commerce.payment.capability.reconcile'
        : 'commerce.payment.capability.reconcileQueryOnly'
    ),
    active: cap.reconcile,
  });
  return items;
};

const directoryCapabilityItems = (channel: PaymentChannel): CapabilityPill[] => {
  const cap = getChannelCapabilities(channel);
  const mobileActive = cap.mobile || cap.mobileConfigurable;
  const mobileLabel = cap.mobileConfigurable
    ? t('commerce.payment.capability.h5Optional')
    : t('commerce.payment.capability.h5');

  const refundLabel = !cap.refund
    ? t('commerce.payment.capability.refundUnsupported')
    : !cap.refundQuery
      ? t('commerce.payment.capability.refundManualVerify')
      : isEpayChannel(channel)
        ? t('commerce.payment.capability.refundAutoQuery')
        : t('commerce.payment.capability.refund');

  const items: CapabilityPill[] = [
    { key: 'pc', label: t('commerce.payment.capability.pc'), active: cap.desktop },
    { key: 'h5', label: mobileLabel, active: mobileActive },
    {
      key: 'refund',
      label: refundLabel,
      active: cap.refund,
    },
  ];
  if (isEpayChannel(channel) && cap.activeClose) {
    items.push({
      key: 'close',
      label: t('commerce.payment.capability.activeClose'),
      active: true,
    });
  }
  items.push({
    key: 'reconcile',
    label: t(
      cap.reconcile
        ? 'commerce.payment.capability.reconcile'
        : 'commerce.payment.capability.reconcileQueryOnly'
    ),
    active: cap.reconcile,
  });
  return items;
};

const handleSwitchChange = (merchant: PaymentMerchant, nextEnabled: boolean) => {
  if (!props.canEdit || props.busy || props.reloadRequired) return;
  if (nextEnabled && !merchant.credential_configured) {
    ElMessage.info(t('commerce.payment.providerHub.enableNeedCredential'));
    emit('edit', merchant);
    return;
  }
  emit('toggle-enabled', merchant, nextEnabled);
};
</script>

<style scoped lang="scss">
.provider-hub {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-6);
}

.provider-hub__section {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
}

.provider-hub__section-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
}

.provider-hub__section-title-group {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.provider-hub__section-title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-md);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.provider-hub__directory-header {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
}

.provider-hub__section-desc {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  line-height: var(--saber-line-height-normal);
}

.provider-hub__empty {
  padding: var(--saber-space-6) var(--saber-space-4);
  border: 1px dashed var(--saber-border-strong);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
}

.provider-hub__empty-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--saber-space-2);
}

.provider-hub__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--saber-space-4);
}

.provider-card {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-width: 0;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  overflow: hidden;
  transition:
    border-color var(--saber-motion-fast),
    box-shadow var(--saber-motion-fast);

  &:hover {
    border-color: var(--saber-border-strong);
    box-shadow: var(--saber-shadow-card-hover);
  }
}

.provider-card--disabled {
  background: var(--saber-surface-muted);
}

.provider-card__body {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4);
}

.provider-card__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--saber-space-3);
}

.provider-card__identity {
  display: flex;
  align-items: flex-start;
  gap: var(--saber-space-3);
  min-width: 0;
  flex: 1 1 auto;
}

.provider-card__title-wrap {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  min-width: 0;
  flex: 1 1 auto;
}

.provider-card__name {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.provider-card__badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-1);
}

.provider-card__details {
  padding: var(--saber-space-2) var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
}

.provider-card--disabled .provider-card__details {
  background: var(--saber-surface);
}

.provider-card__origin-link {
  padding: 0;
  height: auto;
}

.provider-card__capabilities {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-1);
}

.provider-cap-pill {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
  padding: var(--saber-space-1) var(--saber-space-2);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-xs);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
}

.provider-cap-pill--active {
  background: var(--saber-surface);
  color: var(--saber-text-primary);
}

.provider-cap-pill--muted {
  background: var(--saber-surface-subtle);
  color: var(--saber-text-tertiary);
}

.provider-cap-pill__dot {
  width: 6px;
  height: 6px;
  border-radius: var(--saber-radius-round);
  flex-shrink: 0;
}

.provider-cap-pill__dot--active {
  background: var(--el-color-success);
}

.provider-cap-pill__dot--muted {
  background: var(--saber-text-disabled);
}

.provider-card__serving {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
  font-size: var(--saber-font-size-xs);
}

.provider-card__serving-label {
  color: var(--saber-text-secondary);
  font-weight: 500;
}

.provider-card__serving-tags {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-1);
}

.provider-card__serving-empty {
  color: var(--saber-text-tertiary);
}

.provider-card__footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3) var(--saber-space-4);
  border-top: 1px solid var(--saber-border);
  background: var(--saber-surface-muted);
}

.provider-card__actions {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.provider-directory__group {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
}

.provider-directory__group-title {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
}

.directory-card {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: var(--saber-space-3);
  min-width: 0;
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  transition:
    border-color var(--saber-motion-fast),
    box-shadow var(--saber-motion-fast);

  &:hover {
    border-color: var(--saber-border-strong);
    box-shadow: var(--saber-shadow);
  }
}

.directory-card__top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--saber-space-3);
}

.directory-card__identity {
  display: flex;
  align-items: flex-start;
  gap: var(--saber-space-3);
  min-width: 0;
  flex: 1 1 auto;
}

.directory-card__title-wrap {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  min-width: 0;
  flex: 1 1 auto;
}

.directory-card__title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.directory-card__name {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.directory-card__methods {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-1);
}

.directory-card__desc {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-relaxed);
}

.directory-card__footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding-top: var(--saber-space-3);
  border-top: 1px solid var(--saber-border);
}

.directory-card__caps {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-1);
  min-width: 0;
  flex: 1 1 auto;
}

@media (max-width: 900px) {
  .provider-hub__grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
