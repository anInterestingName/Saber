<template>
  <section class="payment-routing-panel" :aria-label="t('commerce.payment.routing.title')">
    <div class="payment-routing-panel__main">
      <header class="payment-routing-panel__head">
        <h2 class="payment-routing-panel__title">{{ t('commerce.payment.routing.title') }}</h2>
        <p class="payment-routing-panel__desc">{{ t('commerce.payment.routing.desc') }}</p>
      </header>

      <section
        class="payment-routing-direct-pay"
        :class="{ 'payment-routing-direct-pay--open': settings.direct_pay_enabled }"
        :aria-label="t('commerce.payment.directPay.title')"
      >
        <div class="payment-routing-direct-pay__head">
          <div class="payment-routing-direct-pay__title-row">
            <h3 class="payment-routing-direct-pay__title">
              {{ t('commerce.payment.directPay.title') }}
            </h3>
            <el-tag
              size="small"
              :type="settings.direct_pay_enabled ? 'success' : 'info'"
              effect="light"
              round
            >
              {{
                t(
                  settings.direct_pay_enabled
                    ? 'commerce.payment.directPay.statusOpen'
                    : 'commerce.payment.directPay.statusClosed'
                )
              }}
            </el-tag>
          </div>
          <p class="payment-routing-direct-pay__desc">
            {{ t('commerce.payment.directPay.desc') }}
          </p>
        </div>

        <div
          v-if="directPayReadinessIssues.length > 0"
          class="payment-routing-direct-pay__issues-box"
        >
          <span class="payment-routing-direct-pay__issues-title">
            {{ t('commerce.payment.directPay.readinessTitle') }}
          </span>
          <ul class="payment-routing-direct-pay__issues">
            <li v-for="code in directPayReadinessIssues" :key="code">
              {{ directPayIssueText(code) }}
            </li>
          </ul>
        </div>
        <p v-else class="payment-routing-direct-pay__ready">
          {{ t('commerce.payment.directPay.readyHint') }}
        </p>
      </section>

      <div class="payment-routing-panel__cards">
        <article
          v-for="(item, index) in orderedCards"
          :key="item.method"
          class="payment-routing-card"
        >
          <header class="payment-routing-card__header">
            <div class="payment-routing-card__identity">
              <payment-brand-icon :channel="item.method" size="md" />
              <div class="payment-routing-card__meta">
                <div class="payment-routing-card__title-row">
                  <h3 class="payment-routing-card__name">
                    {{ t(`commerce.payment.channelName.${item.method}`) }}
                  </h3>
                  <el-tag
                    :type="item.effectiveVisible ? 'success' : 'info'"
                    size="small"
                    :effect="item.effectiveVisible ? 'light' : 'plain'"
                  >
                    {{
                      t(
                        item.effectiveVisible
                          ? 'commerce.payment.routing.visibleTag'
                          : 'commerce.payment.routing.hiddenTag'
                      )
                    }}
                  </el-tag>
                  <span class="payment-routing-card__order saber-mono">
                    {{ t('commerce.payment.routing.sortOrder', { order: index + 1 }) }}
                  </span>
                </div>
              </div>
            </div>

            <div class="payment-routing-card__controls">
              <div v-if="canEdit" class="payment-routing-card__sort-group">
                <el-tooltip :content="t('commerce.payment.routing.moveUp')" placement="top">
                  <el-button
                    size="small"
                    :icon="ArrowUp"
                    :disabled="
                      index === 0 || busy || reloadRequired || Boolean(savingMethod) || sorting
                    "
                    :aria-label="t('commerce.payment.routing.moveUp')"
                    @click="moveBinding(item.method, -1)"
                  />
                </el-tooltip>
                <el-tooltip :content="t('commerce.payment.routing.moveDown')" placement="top">
                  <el-button
                    size="small"
                    :icon="ArrowDown"
                    :disabled="
                      index === orderedCards.length - 1 ||
                      busy ||
                      reloadRequired ||
                      Boolean(savingMethod) ||
                      sorting
                    "
                    :aria-label="t('commerce.payment.routing.moveDown')"
                    @click="moveBinding(item.method, 1)"
                  />
                </el-tooltip>
              </div>

              <el-switch
                v-model="drafts[item.method].enabled"
                :disabled="
                  !canEdit ||
                  busy ||
                  reloadRequired ||
                  Boolean(savingMethod) ||
                  sorting ||
                  (!drafts[item.method].enabled && !isMerchantActivatable(item.boundMerchant))
                "
                :aria-label="t(`commerce.payment.channelName.${item.method}`)"
              />
            </div>
          </header>

          <div class="payment-routing-card__body">
            <div class="payment-routing-card__field">
              <label class="payment-routing-card__label">
                {{ t('commerce.payment.routing.primaryMerchant') }}
              </label>

              <div v-if="!item.eligibleMerchants.length" class="payment-routing-card__empty-merchants">
                <span>{{ t('commerce.payment.routing.noEligibleMerchants') }}</span>
                <el-button type="primary" link @click="emit('navigateProviders')">
                  {{ t('commerce.payment.wizard.goConfigure') }}
                </el-button>
              </div>

              <template v-else>
                <el-select
                  v-model="drafts[item.method].merchant_id"
                  class="payment-routing-card__select"
                  :placeholder="t('commerce.payment.routing.selectMerchantPlaceholder')"
                  :disabled="!canEdit || busy || reloadRequired || Boolean(savingMethod) || sorting"
                  filterable
                >
                  <el-option
                    v-for="merchant in item.eligibleMerchants"
                    :key="merchant.id"
                    :label="merchantOptionLabel(merchant)"
                    :value="merchant.id"
                    :disabled="drafts[item.method].enabled && !isMerchantActivatable(merchant)"
                  >
                    <div class="payment-routing-card__option">
                      <span class="payment-routing-card__option-name">{{ merchant.name }}</span>
                      <span class="payment-routing-card__option-tags">
                        <el-tag size="small" effect="plain" type="info">
                          {{ t(`commerce.payment.channelName.${merchant.channel}`) }}
                        </el-tag>
                        <el-tag
                          v-if="!isMerchantActivatable(merchant)"
                          size="small"
                          effect="light"
                          type="warning"
                        >
                          {{ t('commerce.payment.unconfigured') }}
                        </el-tag>
                      </span>
                    </div>
                  </el-option>
                </el-select>

                <p
                  v-if="drafts[item.method].enabled && !isMerchantActivatable(item.boundMerchant)"
                  class="payment-routing-card__error"
                >
                  {{ t('commerce.payment.bindingMerchantDisabled') }}
                </p>
                <p
                  v-else-if="item.boundMerchant && isEpayChannel(item.boundMerchant.channel)"
                  class="payment-routing-card__hint"
                >
                  {{ t('commerce.payment.routing.epayMethodsHint') }}
                </p>
              </template>
            </div>

            <div class="payment-routing-card__traffic">
              <div class="payment-routing-card__traffic-head">
                <span class="payment-routing-card__traffic-title">
                  {{ t('commerce.payment.routing.trafficPathTitle') }}
                </span>
                <div class="payment-routing-card__flow">
                  <span class="payment-routing-card__flow-chip">
                    {{ t(`commerce.payment.channelName.${item.method}`) }}
                  </span>
                  <el-icon class="payment-routing-card__flow-arrow"><Right /></el-icon>
                  <span
                    class="payment-routing-card__flow-chip"
                    :class="
                      item.boundMerchant && isMerchantActivatable(item.boundMerchant)
                        ? 'payment-routing-card__flow-chip--ready'
                        : 'payment-routing-card__flow-chip--warn'
                    "
                  >
                    {{
                      item.boundMerchant
                        ? item.boundMerchant.name
                        : t('commerce.payment.routing.unboundMerchant')
                    }}
                  </span>
                </div>
              </div>

              <div v-if="item.boundMerchant" class="payment-routing-card__terminals">
                <div class="payment-routing-card__terminal-row">
                  <div class="payment-routing-card__terminal-head">
                    <span class="payment-routing-card__terminal-name">
                      <el-icon><Monitor /></el-icon>
                      <span>{{ t('commerce.payment.capability.pc') }}</span>
                    </span>
                    <el-tag
                      :type="item.desktopDelivery.supported ? 'success' : 'warning'"
                      size="small"
                      effect="light"
                    >
                      {{ t(item.desktopDelivery.labelKey) }}
                    </el-tag>
                  </div>
                  <p class="payment-routing-card__terminal-hint">
                    {{ t(item.desktopDelivery.hintKey) }}
                  </p>
                </div>

                <div class="payment-routing-card__terminal-row">
                  <div class="payment-routing-card__terminal-head">
                    <span class="payment-routing-card__terminal-name">
                      <el-icon><Iphone /></el-icon>
                      <span>{{ t('commerce.payment.capability.h5') }}</span>
                    </span>
                    <el-tag
                      :type="item.mobileDelivery.supported ? 'success' : 'warning'"
                      size="small"
                      effect="light"
                    >
                      {{ t(item.mobileDelivery.labelKey) }}
                    </el-tag>
                  </div>
                  <p class="payment-routing-card__terminal-hint">
                    {{ t(item.mobileDelivery.hintKey) }}
                  </p>
                </div>
              </div>
            </div>
          </div>

          <footer v-if="canEdit" class="payment-routing-card__footer">
            <span class="payment-routing-card__revision saber-mono">
              {{ t('commerce.payment.revisionBadge', { revision: item.serverBinding.revision }) }}
            </span>
            <el-button
              type="primary"
              size="small"
              :loading="savingMethod === item.method"
              :disabled="!canSaveCard(item)"
              @click="saveCard(item.method)"
            >
              {{ t('commerce.payment.routing.saveRouting') }}
            </el-button>
          </footer>
        </article>
      </div>
    </div>

    <div class="payment-routing-panel__preview">
      <payment-buyer-preview :settings="previewSettings" />
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ElMessage } from 'element-plus';
import { ArrowDown, ArrowUp, Iphone, Monitor, Right } from '@element-plus/icons-vue';
import { BladeBusinessError } from '@/axios';
import {
  savePaymentBinding,
  type PaymentBinding,
  type PaymentMerchant,
  type PaymentMethod,
  type PaymentSettings,
} from '@/api/commerce/payment';
import { getAuthSession, isSessionCurrent } from '@/utils/session';
import { versionConflict } from '../adminSupport';
import {
  channelSupportsMethod,
  getTerminalDeliveryInfo,
  isEpayChannel,
  type TerminalDeliverySummary,
} from '../rechargePresentation';
import PaymentBrandIcon from './payment-brand-icon.vue';
import PaymentBuyerPreview from './payment-buyer-preview.vue';

interface RoutingCardView {
  method: PaymentMethod;
  draft: PaymentBinding;
  serverBinding: PaymentBinding;
  eligibleMerchants: PaymentMerchant[];
  boundMerchant?: PaymentMerchant;
  effectiveVisible: boolean;
  dirty: boolean;
  desktopDelivery: TerminalDeliverySummary;
  mobileDelivery: TerminalDeliverySummary;
}

const METHODS: PaymentMethod[] = ['ALIPAY', 'WECHAT'];

const props = defineProps<{
  settings: PaymentSettings;
  canEdit: boolean;
  busy: boolean;
  reloadRequired: boolean;
}>();

const emit = defineEmits<{
  saved: [binding: PaymentBinding];
  conflict: [];
  navigateProviders: [];
  'update:dirty': [dirty: boolean];
}>();

const { t, te } = useI18n();

const savingMethod = ref<PaymentMethod | null>(null);
const sorting = ref(false);

const buildServerBindings = (bindings: PaymentBinding[]): Record<PaymentMethod, PaymentBinding> => {
  const result = {} as Record<PaymentMethod, PaymentBinding>;
  METHODS.forEach((method, idx) => {
    const found = bindings.find(item => item.method === method);
    result[method] = found
      ? { ...found, sort: typeof found.sort === 'number' ? found.sort : idx }
      : { method, merchant_id: '', enabled: false, revision: '0', sort: idx };
  });
  return result;
};

const serverBindings = computed(() => buildServerBindings(props.settings.bindings ?? []));

const drafts = ref<Record<PaymentMethod, PaymentBinding>>(
  buildServerBindings(props.settings.bindings ?? [])
);

const lastSyncedSnapshots = ref<Record<PaymentMethod, string>>({
  ALIPAY: '',
  WECHAT: '',
});

watch(
  serverBindings,
  nextMap => {
    for (const method of METHODS) {
      const serialized = JSON.stringify(nextMap[method]);
      if (serialized !== lastSyncedSnapshots.value[method]) {
        drafts.value[method] = { ...nextMap[method] };
        lastSyncedSnapshots.value[method] = serialized;
      }
    }
  },
  { immediate: true }
);

const isMerchantActivatable = (merchant?: PaymentMerchant) =>
  Boolean(merchant && merchant.enabled && merchant.credential_configured);

const directPayReadinessIssues = computed<string[]>(() => {
  if (Array.isArray(props.settings.direct_pay_readiness_issues)) {
    return props.settings.direct_pay_readiness_issues.filter(
      code => code !== 'RECHARGE_PACKAGE'
    );
  }
  const issues: string[] = [];
  if (!props.settings.encryption_ready) issues.push('ENCRYPTION');
  const activeMerchants = new Map<string, PaymentMerchant>();
  for (const merchant of props.settings.merchants ?? []) {
    if (isMerchantActivatable(merchant)) {
      activeMerchants.set(merchant.id, merchant);
    }
  }
  const activeBindings = (props.settings.bindings ?? []).filter(
    binding => binding.enabled && activeMerchants.has(binding.merchant_id)
  );
  const hasGlobalOrigin = Boolean(props.settings.addresses?.notify_origin?.trim());
  const missingBoundNotify = activeBindings.some(
    binding => !activeMerchants.get(binding.merchant_id)?.notify_url?.trim()
  );
  if (!hasGlobalOrigin && (activeBindings.length === 0 || missingBoundNotify)) {
    issues.push('NOTIFY_ORIGIN');
  }
  if (activeBindings.length === 0) {
    issues.push('PAYMENT_METHOD');
  }
  return issues;
});

const directPayIssueText = (code: string) => {
  const key = `commerce.payment.issue.${code}`;
  return te(key) ? t(key) : code;
};

const isBindingDirty = (method: PaymentMethod) => {
  const current = drafts.value[method];
  const saved = serverBindings.value[method];
  return (
    current.merchant_id !== saved.merchant_id ||
    current.enabled !== saved.enabled ||
    current.sort !== saved.sort
  );
};

const panelDirty = computed(() => METHODS.some(method => isBindingDirty(method)));
watch(panelDirty, value => emit('update:dirty', value), { immediate: true });

const orderedCards = computed<RoutingCardView[]>(() => {
  const allMerchants = props.settings.merchants ?? [];
  const items = METHODS.map(method => {
    const draft = drafts.value[method];
    const serverBinding = serverBindings.value[method];
    const eligibleMerchants = allMerchants.filter(merchant =>
      channelSupportsMethod(merchant.channel, method)
    );
    const boundMerchant = allMerchants.find(merchant => merchant.id === draft.merchant_id);
    const fallbackChannel = boundMerchant?.channel ?? method;
    return {
      method,
      draft,
      serverBinding,
      eligibleMerchants,
      boundMerchant,
      effectiveVisible: draft.enabled && isMerchantActivatable(boundMerchant),
      dirty: isBindingDirty(method),
      desktopDelivery: getTerminalDeliveryInfo(fallbackChannel, 'DESKTOP', boundMerchant),
      mobileDelivery: getTerminalDeliveryInfo(fallbackChannel, 'MOBILE', boundMerchant),
    };
  });
  return items.sort(
    (left, right) =>
      left.draft.sort - right.draft.sort || left.method.localeCompare(right.method)
  );
});

const previewSettings = computed<PaymentSettings>(() => ({
  ...props.settings,
  bindings: orderedCards.value.map(item => ({ ...item.draft })),
}));

const merchantOptionLabel = (merchant: PaymentMerchant) => {
  const channelText = t(`commerce.payment.channelName.${merchant.channel}`);
  const suffix = isMerchantActivatable(merchant)
    ? ''
    : t('commerce.payment.routing.merchantNotReadySuffix');
  return `${merchant.name} · ${channelText}${suffix}`;
};

const canSaveCard = (item: RoutingCardView) => {
  if (!props.canEdit || props.busy || props.reloadRequired || sorting.value) return false;
  if (savingMethod.value !== null) return false;
  if (!item.dirty) return false;
  if (!item.draft.merchant_id) return false;
  if (item.draft.enabled && !isMerchantActivatable(item.boundMerchant)) return false;
  return true;
};

const handleWriteError = (error: object) => {
  if (versionConflict(error) || (error instanceof BladeBusinessError && error.code === 48302)) {
    emit('conflict');
    ElMessage.warning(t('commerce.payment.versionConflict'));
    return;
  }
  ElMessage.error(
    error instanceof BladeBusinessError ? error.message : t('commerce.payment.saveUnconfirmed')
  );
};

const saveCard = async (method: PaymentMethod) => {
  const card = orderedCards.value.find(item => item.method === method);
  const generation = getAuthSession()?.generation;
  if (!card || !canSaveCard(card) || !generation) return;
  savingMethod.value = method;
  try {
    const saved = await savePaymentBinding({
      method,
      merchant_id: card.draft.merchant_id,
      enabled: card.draft.enabled,
      revision: card.serverBinding.revision,
      sort: card.draft.sort,
    });
    if (!isSessionCurrent(generation)) return;
    drafts.value[method] = { ...saved };
    lastSyncedSnapshots.value[method] = JSON.stringify(saved);
    emit('saved', saved);
    ElMessage.success(t('commerce.payment.routing.routingSaved'));
  } catch (error) {
    if (isSessionCurrent(generation)) handleWriteError(error as object);
  } finally {
    savingMethod.value = null;
  }
};

const moveBinding = async (method: PaymentMethod, delta: -1 | 1) => {
  const generation = getAuthSession()?.generation;
  if (
    !props.canEdit ||
    props.busy ||
    props.reloadRequired ||
    savingMethod.value !== null ||
    sorting.value ||
    !generation
  ) {
    return;
  }
  const list = [...orderedCards.value];
  const index = list.findIndex(item => item.method === method);
  const targetIndex = index + delta;
  if (index === -1 || targetIndex < 0 || targetIndex >= list.length) return;

  const swapped = [...list];
  [swapped[index], swapped[targetIndex]] = [swapped[targetIndex], swapped[index]];
  const desiredOrder = swapped.map((item, nextSort) => ({
    method: item.method,
    nextSort,
    serverBinding: item.serverBinding,
  }));

  const persistTargets = desiredOrder.filter(
    entry => Boolean(entry.serverBinding.merchant_id) && entry.serverBinding.sort !== entry.nextSort
  );

  if (!persistTargets.length) {
    desiredOrder.forEach(entry => {
      drafts.value[entry.method] = {
        ...drafts.value[entry.method],
        sort: entry.nextSort,
      };
    });
    return;
  }

  sorting.value = true;
  try {
    for (const entry of desiredOrder) {
      if (!entry.serverBinding.merchant_id) {
        drafts.value[entry.method] = {
          ...drafts.value[entry.method],
          sort: entry.nextSort,
        };
        continue;
      }
      if (entry.serverBinding.sort === entry.nextSort) continue;
      const saved = await savePaymentBinding({
        method: entry.method,
        merchant_id: entry.serverBinding.merchant_id,
        enabled: entry.serverBinding.enabled,
        revision: entry.serverBinding.revision,
        sort: entry.nextSort,
      });
      if (!isSessionCurrent(generation)) return;
      drafts.value[entry.method] = {
        ...drafts.value[entry.method],
        revision: saved.revision,
        sort: saved.sort,
      };
      lastSyncedSnapshots.value[entry.method] = JSON.stringify(saved);
      emit('saved', saved);
    }
    if (isSessionCurrent(generation)) {
      ElMessage.success(t('commerce.payment.routing.sortSaved'));
    }
  } catch (error) {
    if (isSessionCurrent(generation)) handleWriteError(error as object);
  } finally {
    sorting.value = false;
  }
};
</script>

<style scoped lang="scss">
@use '@/views/commerce/styles/pay-tokens';

.payment-routing-panel {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(340px, 0.85fr);
  gap: var(--saber-space-5);
  align-items: start;
  min-width: 0;
}

.payment-routing-panel__main {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
  min-width: 0;
}

.payment-routing-panel__head {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
}

.payment-routing-panel__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-lg);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.payment-routing-panel__desc {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  line-height: var(--saber-line-height-normal);
}

.payment-routing-direct-pay {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
  padding: var(--saber-space-3) var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
}

.payment-routing-direct-pay--open {
  border-color: var(--el-color-success-light-5);
}

.payment-routing-direct-pay__head {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
}

.payment-routing-direct-pay__title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.payment-routing-direct-pay__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
}

.payment-routing-direct-pay__desc {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.payment-routing-direct-pay__issues-box {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  padding: var(--saber-space-2) var(--saber-space-3);
  border: 1px solid var(--el-color-warning-light-5);
  border-radius: var(--saber-radius-control);
  background: var(--saber-pay-warning-soft);
  font-size: var(--saber-font-size-xs);
}

.payment-routing-direct-pay__issues-title {
  color: var(--saber-text-primary);
  font-weight: 600;
}

.payment-routing-direct-pay__issues {
  margin: 0;
  padding-left: var(--saber-space-4);
  color: var(--saber-text-secondary);
}

.payment-routing-direct-pay__ready {
  margin: 0;
  padding: var(--saber-space-2) var(--saber-space-3);
  border: 1px solid var(--el-color-success-light-5);
  border-radius: var(--saber-radius-control);
  background: var(--saber-pay-success-soft);
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xs);
}

.payment-routing-panel__cards {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
}

.payment-routing-panel__preview {
  position: sticky;
  top: var(--saber-space-4);
  min-width: 0;
}

.payment-routing-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-overlay);
  background: var(--saber-surface);
  overflow: hidden;
}

.payment-routing-card__header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4) var(--saber-space-5);
  border-bottom: 1px solid var(--saber-border);
}

.payment-routing-card__identity {
  display: flex;
  align-items: center;
  gap: var(--saber-space-3);
  min-width: 0;
}

.payment-routing-card__meta {
  min-width: 0;
}

.payment-routing-card__title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.payment-routing-card__name {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-md);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.payment-routing-card__order {
  padding: 0 var(--saber-space-2);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-xs);
  background: var(--saber-surface-muted);
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-relaxed);
}

.payment-routing-card__controls {
  display: flex;
  align-items: center;
  gap: var(--saber-space-3);
  flex-shrink: 0;
}

.payment-routing-card__sort-group {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
}

.payment-routing-card__body {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
  padding: var(--saber-space-4) var(--saber-space-5);
}

.payment-routing-card__field {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
}

.payment-routing-card__label {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  font-weight: 500;
}

.payment-routing-card__select {
  width: 100%;
}

.payment-routing-card__option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  width: 100%;
}

.payment-routing-card__option-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.payment-routing-card__option-tags {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
  flex-shrink: 0;
}

.payment-routing-card__empty-merchants {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3);
  border: 1px dashed var(--saber-border-strong);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.payment-routing-card__error {
  margin: 0;
  color: var(--el-color-danger);
  font-size: var(--saber-font-size-xs);
}

.payment-routing-card__hint {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.payment-routing-card__traffic {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
  padding: var(--saber-space-3) var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
}

.payment-routing-card__traffic-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.payment-routing-card__traffic-title {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
}

.payment-routing-card__flow {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.payment-routing-card__flow-chip {
  padding: var(--saber-space-1) var(--saber-space-2);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
}

.payment-routing-card__flow-chip--ready {
  border-color: var(--el-color-success-light-5);
  background: var(--saber-pay-success-soft);
  color: var(--el-color-success);
}

.payment-routing-card__flow-chip--warn {
  border-color: var(--el-color-warning-light-5);
  background: var(--saber-pay-warning-soft);
  color: var(--el-color-warning);
}

.payment-routing-card__flow-arrow {
  color: var(--saber-text-tertiary);
}

.payment-routing-card__terminals {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--saber-space-3);
}

.payment-routing-card__terminal-row {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  min-width: 0;
  padding: var(--saber-space-2) var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
}

.payment-routing-card__terminal-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.payment-routing-card__terminal-name {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
}

.payment-routing-card__terminal-hint {
  margin: 0;
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.payment-routing-card__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding: var(--saber-space-3) var(--saber-space-5);
  border-top: 1px solid var(--saber-border);
  background: var(--saber-surface-muted);
}

.payment-routing-card__revision {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

@media (max-width: 1099px) {
  .payment-routing-panel {
    grid-template-columns: minmax(0, 1fr);
  }

  .payment-routing-panel__preview {
    position: static;
  }
}

@media (max-width: 640px) {
  .payment-routing-card__header,
  .payment-routing-card__body,
  .payment-routing-card__footer {
    padding-left: var(--saber-space-4);
    padding-right: var(--saber-space-4);
  }

  .payment-routing-card__terminals {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
