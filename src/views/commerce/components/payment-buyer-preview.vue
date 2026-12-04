<template>
  <aside class="payment-buyer-preview" :aria-label="t('commerce.payment.preview.title')">
    <header class="payment-buyer-preview__header">
      <div class="payment-buyer-preview__heading">
        <h3 class="payment-buyer-preview__title">{{ t('commerce.payment.preview.title') }}</h3>
        <p class="payment-buyer-preview__hint">{{ t('commerce.payment.preview.hint') }}</p>
      </div>
      <el-radio-group v-model="previewTerminal" size="small">
        <el-radio-button value="DESKTOP">
          <span class="payment-buyer-preview__mode-label">
            <el-icon><Monitor /></el-icon>
            <span>{{ t('commerce.payment.preview.desktopMode') }}</span>
          </span>
        </el-radio-button>
        <el-radio-button value="MOBILE">
          <span class="payment-buyer-preview__mode-label">
            <el-icon><Iphone /></el-icon>
            <span>{{ t('commerce.payment.preview.mobileMode') }}</span>
          </span>
        </el-radio-button>
      </el-radio-group>
    </header>

    <el-alert
      v-if="!settings.enabled"
      :title="t('commerce.payment.preview.closedBanner')"
      type="warning"
      show-icon
      :closable="false"
    />

    <div
      class="payment-buyer-preview__stage"
      :class="{ 'payment-buyer-preview__stage--mobile': previewTerminal === 'MOBILE' }"
    >
      <div class="payment-buyer-preview__viewport">
        <div class="payment-buyer-preview__section">
          <div class="payment-buyer-preview__section-head">
            <span class="payment-buyer-preview__section-title">
              {{ t('commerce.recharge.selectAmountTitle') }}
            </span>
            <span v-if="baseRateText" class="payment-buyer-preview__rate saber-mono">
              {{ baseRateText }}
            </span>
          </div>

          <div v-if="!hasOffers" class="payment-buyer-preview__empty">
            {{ t('commerce.payment.preview.noOffers') }}
          </div>

          <div
            v-else
            class="payment-buyer-preview__offers"
            :class="{ 'payment-buyer-preview__offers--mobile': previewTerminal === 'MOBILE' }"
          >
            <button
              v-for="pkg in enabledPackages"
              :key="pkg.id"
              type="button"
              class="payment-buyer-preview__offer-card"
              :class="{
                'payment-buyer-preview__offer-card--selected':
                  selectionMode === 'PACKAGE' && selectedPackageId === pkg.id,
              }"
              @click="selectPackage(pkg.id)"
            >
              <span v-if="pkg.badge" class="payment-buyer-preview__offer-badge">
                {{ pkg.badge }}
              </span>
              <span class="payment-buyer-preview__offer-name">{{ pkg.name }}</span>
              <span class="payment-buyer-preview__offer-points saber-mono">
                <strong>{{ formatPoints(pkg.points) }}</strong>
                <small>{{ t('commerce.common.pointsUnit') }}</small>
              </span>
              <span class="payment-buyer-preview__offer-footer">
                <span class="payment-buyer-preview__offer-price saber-mono">
                  {{ formatRechargeMoney(pkg.amount_fen) }}
                </span>
                <span
                  v-if="packageBonusText(pkg)"
                  class="payment-buyer-preview__offer-bonus saber-mono"
                >
                  {{ packageBonusText(pkg) }}
                </span>
              </span>
            </button>

            <button
              v-if="customEnabled"
              type="button"
              class="payment-buyer-preview__offer-card payment-buyer-preview__offer-card--custom"
              :class="{
                'payment-buyer-preview__offer-card--selected': selectionMode === 'CUSTOM',
              }"
              @click="selectCustom"
            >
              <span class="payment-buyer-preview__offer-badge">
                {{ t('commerce.recharge.customBadge') }}
              </span>
              <span class="payment-buyer-preview__offer-name">
                {{ t('commerce.recharge.customCardTitle') }}
              </span>
              <span class="payment-buyer-preview__custom-desc">
                {{ t('commerce.recharge.customCardDesc') }}
              </span>
              <span
                v-if="customRangeLabel"
                class="payment-buyer-preview__offer-price saber-mono"
              >
                {{ customRangeLabel }}
              </span>
            </button>
          </div>

          <div
            v-if="customEnabled && selectionMode === 'CUSTOM'"
            class="payment-buyer-preview__custom-panel"
          >
            <div class="payment-buyer-preview__custom-head">
              <label class="payment-buyer-preview__custom-label">
                {{ t('commerce.recharge.customInputLabel') }}
              </label>
              <span v-if="customPolicy?.integer_yuan_only" class="payment-buyer-preview__tag-hint">
                {{ t('commerce.recharge.customIntegerHint') }}
              </span>
            </div>

            <el-input
              v-model="customYuan"
              :placeholder="customInputPlaceholder"
              inputmode="decimal"
              clearable
            >
              <template #prefix>¥</template>
            </el-input>

            <div v-if="quickAmounts.length" class="payment-buyer-preview__quick-row">
              <span class="payment-buyer-preview__quick-label">
                {{ t('commerce.recharge.customQuickLabel') }}
              </span>
              <div class="payment-buyer-preview__quick-pills">
                <button
                  v-for="fen in quickAmounts"
                  :key="fen"
                  type="button"
                  class="payment-buyer-preview__quick-pill saber-mono"
                  :class="{
                    'payment-buyer-preview__quick-pill--active':
                      customAmountFen === fen,
                  }"
                  @click="applyQuickAmount(fen)"
                >
                  ¥{{ fenToYuanInput(fen) }}
                </button>
              </div>
            </div>

            <div
              v-if="customQuote.valid"
              class="payment-buyer-preview__quote"
              :class="{ 'payment-buyer-preview__quote--bonus': customQuote.bonusPoints !== '0' }"
            >
              <div class="payment-buyer-preview__quote-main">
                <span>{{ t('commerce.recharge.quoteTotalLabel') }}</span>
                <strong class="saber-mono">
                  {{ formatPoints(customQuote.totalPoints) }} {{ t('commerce.common.pointsUnit') }}
                </strong>
              </div>
              <div
                v-if="customQuote.bonusPoints !== '0'"
                class="payment-buyer-preview__quote-bonus"
              >
                {{ customBonusMessage }}
              </div>
              <div
                v-if="customQuote.bonusPoints !== '0'"
                class="payment-buyer-preview__quote-breakdown saber-mono"
              >
                {{
                  t('commerce.recharge.quoteBreakdown', {
                    base: formatPoints(customQuote.basePoints),
                    bonus: formatPoints(customQuote.bonusPoints),
                    total: formatPoints(customQuote.totalPoints),
                  })
                }}
              </div>
            </div>
            <div v-else-if="customQuote.errorKey" class="payment-buyer-preview__quote-error">
              {{ t(customQuote.errorKey) }}
            </div>
          </div>
        </div>

        <div class="payment-buyer-preview__section">
          <div class="payment-buyer-preview__section-head">
            <span class="payment-buyer-preview__section-title">
              {{ t('commerce.recharge.selectMethodTitle') }}
            </span>
          </div>

          <div v-if="!availableMethods.length" class="payment-buyer-preview__empty">
            {{ t('commerce.payment.preview.noMethods') }}
          </div>

          <div v-else class="payment-buyer-preview__methods">
            <button
              v-for="item in availableMethods"
              :key="item.method"
              type="button"
              class="payment-buyer-preview__method-item"
              :class="{
                'payment-buyer-preview__method-item--selected': selectedMethod === item.method,
              }"
              @click="selectedMethod = item.method"
            >
              <payment-brand-icon :channel="item.method" size="sm" />
              <span class="payment-buyer-preview__method-body">
                <span class="payment-buyer-preview__method-name">
                  {{ t(`commerce.payment.channelName.${item.method}`) }}
                </span>
                <span class="payment-buyer-preview__method-delivery">
                  {{ t(item.delivery.labelKey) }}
                </span>
              </span>
              <span
                class="payment-buyer-preview__method-check"
                :class="{
                  'payment-buyer-preview__method-check--active': selectedMethod === item.method,
                }"
                aria-hidden="true"
              >
                <el-icon v-if="selectedMethod === item.method"><Check /></el-icon>
              </span>
            </button>
          </div>
        </div>

        <footer class="payment-buyer-preview__footer">
          <div class="payment-buyer-preview__summary">
            <span class="payment-buyer-preview__summary-label">
              {{ t('commerce.recharge.quoteTotalLabel') }}
            </span>
            <span class="payment-buyer-preview__summary-value saber-mono">
              {{
                activeOffer
                  ? `${formatPoints(activeOffer.points)} ${t('commerce.common.pointsUnit')}`
                  : '—'
              }}
            </span>
          </div>
          <el-button
            type="primary"
            class="payment-buyer-preview__cta"
            :disabled="!canPreviewPay"
          >
            {{ previewCtaText }}
          </el-button>
        </footer>
      </div>
    </div>
  </aside>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Check, Iphone, Monitor } from '@element-plus/icons-vue';
import type {
  PaymentMerchant,
  PaymentMethod,
  PaymentSettings,
  RechargePackage,
  RechargeTerminal,
} from '@/api/commerce/payment';
import {
  calculateCustomRechargeQuote,
  calculatePackageBonus,
  fenToYuanInput,
  formatRechargeMoney,
  getTerminalDeliveryInfo,
  yuanTextToFen,
  type TerminalDeliverySummary,
} from '../rechargePresentation';
import { formatPoints } from '../selfServicePresentation';
import PaymentBrandIcon from './payment-brand-icon.vue';

interface PreviewMethodItem {
  method: PaymentMethod;
  merchant: PaymentMerchant;
  delivery: TerminalDeliverySummary;
}

const props = withDefaults(
  defineProps<{
    settings: PaymentSettings;
    initialTerminal?: RechargeTerminal;
  }>(),
  { initialTerminal: 'DESKTOP' }
);

const { t } = useI18n();

const previewTerminal = ref<RechargeTerminal>(props.initialTerminal);
const selectionMode = ref<'PACKAGE' | 'CUSTOM'>('PACKAGE');
const selectedPackageId = ref('');
const customYuan = ref('');
const selectedMethod = ref<PaymentMethod | ''>('');

watch(
  () => props.initialTerminal,
  value => {
    previewTerminal.value = value;
  }
);

const customPolicy = computed(() => props.settings.custom_policy);
const customEnabled = computed(() => Boolean(customPolicy.value?.enabled));
const pointsPerYuan = computed(() => customPolicy.value?.points_per_yuan || '100');

const enabledPackages = computed<RechargePackage[]>(() =>
  [...(props.settings.packages ?? [])]
    .filter(pkg => pkg.enabled)
    .sort(
      (left, right) =>
        left.sort - right.sort ||
        left.id.localeCompare(right.id, undefined, { numeric: true })
    )
);

const hasOffers = computed(() => enabledPackages.value.length > 0 || customEnabled.value);

const baseRateText = computed(() => {
  const rate = customPolicy.value?.points_per_yuan;
  if (!rate || !/^[1-9][0-9]*$/.test(rate)) return '';
  return t('commerce.recharge.baseRateLabel', { rate: formatPoints(rate) });
});

const quickAmounts = computed(() => customPolicy.value?.quick_amounts_fen ?? []);

const customRangeLabel = computed(() => {
  const minFen = customPolicy.value?.min_amount_fen;
  const maxFen = customPolicy.value?.max_amount_fen;
  if (!minFen || !maxFen) return '';
  return t('commerce.recharge.customLimitHint', {
    min: formatRechargeMoney(minFen),
    max: formatRechargeMoney(maxFen),
  });
});

const customInputPlaceholder = computed(() => {
  const minFen = customPolicy.value?.min_amount_fen;
  const maxFen = customPolicy.value?.max_amount_fen;
  if (!minFen || !maxFen) return '';
  return t('commerce.recharge.customInputPlaceholder', {
    min: formatRechargeMoney(minFen),
    max: formatRechargeMoney(maxFen),
  });
});

const customAmountFen = computed(() => yuanTextToFen(customYuan.value) ?? '');

const customQuote = computed(() => {
  const trimmed = customYuan.value.trim();
  const amountInput = trimmed ? (yuanTextToFen(trimmed) ?? 'invalid') : '';
  return calculateCustomRechargeQuote(amountInput, customPolicy.value, enabledPackages.value);
});

const customBonusMessage = computed(() => {
  if (!customQuote.value.valid || customQuote.value.bonusPoints === '0') return '';
  if (customQuote.value.matchedPackageName) {
    return t('commerce.recharge.tierBonusMatched', {
      name: customQuote.value.matchedPackageName,
      percent: customQuote.value.bonusPercent,
      bonus: formatPoints(customQuote.value.bonusPoints),
    });
  }
  return t('commerce.recharge.tierBonusMatchedGeneric', {
    percent: customQuote.value.bonusPercent,
    bonus: formatPoints(customQuote.value.bonusPoints),
  });
});

const packageBonusText = (pkg: RechargePackage) => {
  const summary = calculatePackageBonus(pkg, pointsPerYuan.value);
  if (summary.bonusPoints === '0') return '';
  return t('commerce.recharge.packageBonusTag', { points: formatPoints(summary.bonusPoints) });
};

const availableMethods = computed<PreviewMethodItem[]>(() => {
  const merchantsById = new Map(
    (props.settings.merchants ?? []).map(merchant => [merchant.id, merchant])
  );
  const sortedBindings = [...(props.settings.bindings ?? [])].sort(
    (left, right) =>
      (left.sort ?? 0) - (right.sort ?? 0) || left.method.localeCompare(right.method)
  );
  const items: PreviewMethodItem[] = [];
  for (const binding of sortedBindings) {
    if (!binding.enabled) continue;
    const merchant = merchantsById.get(binding.merchant_id);
    if (!merchant || !merchant.enabled || !merchant.credential_configured) continue;
    const delivery = getTerminalDeliveryInfo(merchant.channel, previewTerminal.value, merchant);
    if (!delivery.supported) continue;
    items.push({ method: binding.method, merchant, delivery });
  }
  return items;
});

const ensureDefaultCustomYuan = () => {
  if (customYuan.value.trim()) return;
  const fallbackFen = quickAmounts.value[0] ?? customPolicy.value?.min_amount_fen;
  if (fallbackFen) customYuan.value = fenToYuanInput(fallbackFen);
};

watch(
  [enabledPackages, customEnabled],
  () => {
    if (selectionMode.value === 'PACKAGE') {
      const stillValid = enabledPackages.value.some(pkg => pkg.id === selectedPackageId.value);
      if (!stillValid) {
        if (enabledPackages.value.length > 0) {
          selectedPackageId.value = enabledPackages.value[0].id;
        } else if (customEnabled.value) {
          selectionMode.value = 'CUSTOM';
          selectedPackageId.value = '';
          ensureDefaultCustomYuan();
        } else {
          selectedPackageId.value = '';
        }
      }
    } else if (!customEnabled.value) {
      selectionMode.value = 'PACKAGE';
      selectedPackageId.value = enabledPackages.value[0]?.id ?? '';
    } else {
      ensureDefaultCustomYuan();
    }
  },
  { immediate: true }
);

watch(
  availableMethods,
  items => {
    if (!items.some(item => item.method === selectedMethod.value)) {
      selectedMethod.value = items[0]?.method ?? '';
    }
  },
  { immediate: true }
);

const selectPackage = (id: string) => {
  selectionMode.value = 'PACKAGE';
  selectedPackageId.value = id;
};

const selectCustom = () => {
  if (!customEnabled.value) return;
  selectionMode.value = 'CUSTOM';
  ensureDefaultCustomYuan();
};

const applyQuickAmount = (fen: string) => {
  selectionMode.value = 'CUSTOM';
  customYuan.value = fenToYuanInput(fen);
};

const activeOffer = computed<{ amountFen: string; points: string } | null>(() => {
  if (selectionMode.value === 'PACKAGE') {
    const pkg = enabledPackages.value.find(item => item.id === selectedPackageId.value);
    if (!pkg) return null;
    return { amountFen: pkg.amount_fen, points: pkg.points };
  }
  if (customEnabled.value && customQuote.value.valid) {
    return {
      amountFen: customQuote.value.amountFen,
      points: customQuote.value.totalPoints,
    };
  }
  return null;
});

const canPreviewPay = computed(
  () => Boolean(activeOffer.value) && availableMethods.value.length > 0 && Boolean(selectedMethod.value)
);

const previewCtaText = computed(() =>
  activeOffer.value
    ? t('commerce.payment.preview.samplePayButton', {
        amount: formatRechargeMoney(activeOffer.value.amountFen),
      })
    : t('commerce.recharge.pay')
);
</script>

<style scoped lang="scss">
.payment-buyer-preview {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
  min-width: 0;
  padding: var(--saber-space-5);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-overlay);
  background: var(--saber-surface);
}

.payment-buyer-preview__header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--saber-space-3);
}

.payment-buyer-preview__heading {
  min-width: 0;
  flex: 1 1 180px;
}

.payment-buyer-preview__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-md);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.payment-buyer-preview__hint {
  margin: var(--saber-space-1) 0 0;
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.payment-buyer-preview__mode-label {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
}

.payment-buyer-preview__stage {
  min-width: 0;
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
}

.payment-buyer-preview__stage--mobile {
  display: flex;
  justify-content: center;
}

.payment-buyer-preview__viewport {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
  width: 100%;
  min-width: 0;
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  box-shadow: var(--saber-shadow);
}

.payment-buyer-preview__stage--mobile .payment-buyer-preview__viewport {
  max-width: 360px;
}

.payment-buyer-preview__section {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
  min-width: 0;
}

.payment-buyer-preview__section-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.payment-buyer-preview__section-title {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
}

.payment-buyer-preview__rate {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.payment-buyer-preview__empty {
  padding: var(--saber-space-4);
  border: 1px dashed var(--saber-border-strong);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  text-align: center;
}

.payment-buyer-preview__offers {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--saber-space-3);
}

.payment-buyer-preview__offers--mobile {
  grid-template-columns: minmax(0, 1fr);
}

.payment-buyer-preview__offer-card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--saber-space-1);
  min-width: 0;
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  color: var(--saber-text-primary);
  text-align: left;
  cursor: pointer;
  transition:
    border-color var(--saber-motion-fast),
    box-shadow var(--saber-motion-fast),
    background-color var(--saber-motion-fast);

  &:hover {
    border-color: var(--el-color-primary-light-5);
  }
}

.payment-buyer-preview__offer-card--custom {
  border-style: dashed;
}

.payment-buyer-preview__offer-card--selected {
  border-style: solid;
  border-color: var(--el-color-primary);
  background: var(--saber-pay-selected-bg);
  box-shadow: var(--saber-pay-selected-shadow);
}

.payment-buyer-preview__offer-badge {
  display: inline-flex;
  align-items: center;
  padding: 0 var(--saber-space-2);
  border-radius: var(--saber-radius-round);
  background: var(--saber-accent-soft);
  color: var(--el-color-primary);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
  line-height: var(--saber-line-height-relaxed);
}

.payment-buyer-preview__offer-name {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
}

.payment-buyer-preview__offer-points {
  display: inline-flex;
  align-items: baseline;
  gap: var(--saber-space-1);
  color: var(--saber-text-primary);

  strong {
    font-size: var(--saber-font-size-xl);
    font-weight: 700;
    line-height: var(--saber-line-height-tight);
  }

  small {
    color: var(--saber-text-tertiary);
    font-size: var(--saber-font-size-xs);
    font-weight: 400;
  }
}

.payment-buyer-preview__custom-desc {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.payment-buyer-preview__offer-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  gap: var(--saber-space-1);
  margin-top: var(--saber-space-1);
}

.payment-buyer-preview__offer-price {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
}

.payment-buyer-preview__offer-bonus {
  padding: 0 var(--saber-space-1);
  border-radius: var(--saber-radius-xs);
  background: var(--saber-pay-success-soft);
  color: var(--el-color-success);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
}

.payment-buyer-preview__custom-panel {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
}

.payment-buyer-preview__custom-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.payment-buyer-preview__custom-label {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
}

.payment-buyer-preview__tag-hint {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.payment-buyer-preview__quick-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.payment-buyer-preview__quick-label {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.payment-buyer-preview__quick-pills {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-1);
}

.payment-buyer-preview__quick-pill {
  padding: var(--saber-space-1) var(--saber-space-2);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-round);
  background: var(--saber-surface);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  cursor: pointer;
  transition:
    border-color var(--saber-motion-fast),
    background-color var(--saber-motion-fast),
    color var(--saber-motion-fast);

  &:hover {
    border-color: var(--el-color-primary);
    color: var(--el-color-primary);
  }
}

.payment-buyer-preview__quick-pill--active {
  border-color: var(--el-color-primary);
  background: var(--saber-accent-soft);
  color: var(--el-color-primary);
  font-weight: 600;
}

.payment-buyer-preview__quote {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
}

.payment-buyer-preview__quote--bonus {
  border-color: var(--el-color-success-light-5);
  background: var(--saber-pay-success-soft);
}

.payment-buyer-preview__quote-main {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--saber-space-2);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);

  strong {
    color: var(--saber-text-primary);
    font-size: var(--saber-font-size-base);
    font-weight: 700;
  }
}

.payment-buyer-preview__quote-bonus {
  color: var(--el-color-success);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
}

.payment-buyer-preview__quote-breakdown {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.payment-buyer-preview__quote-error {
  color: var(--el-color-danger);
  font-size: var(--saber-font-size-xs);
}

.payment-buyer-preview__methods {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
}

.payment-buyer-preview__method-item {
  display: flex;
  align-items: center;
  gap: var(--saber-space-3);
  width: 100%;
  min-width: 0;
  padding: var(--saber-space-2) var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
  color: var(--saber-text-primary);
  text-align: left;
  cursor: pointer;
  transition:
    border-color var(--saber-motion-fast),
    background-color var(--saber-motion-fast);

  &:hover {
    border-color: var(--el-color-primary-light-5);
  }
}

.payment-buyer-preview__method-item--selected {
  border-color: var(--el-color-primary);
  background: var(--saber-accent-soft);
}

.payment-buyer-preview__method-body {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-width: 0;
}

.payment-buyer-preview__method-name {
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.payment-buyer-preview__method-delivery {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.payment-buyer-preview__method-check {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  flex-shrink: 0;
  border: 1px solid var(--saber-border-strong);
  border-radius: var(--saber-radius-round);
  background: var(--saber-surface);
  color: var(--saber-text-on-accent);
  font-size: var(--saber-font-size-xs);
}

.payment-buyer-preview__method-check--active {
  border-color: var(--el-color-primary);
  background: var(--el-color-primary);
}

.payment-buyer-preview__footer {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
  padding-top: var(--saber-space-3);
  border-top: 1px solid var(--saber-border);
}

.payment-buyer-preview__summary {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.payment-buyer-preview__summary-label {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.payment-buyer-preview__summary-value {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-md);
  font-weight: 700;
}

.payment-buyer-preview__cta {
  width: 100%;
  pointer-events: none;
}

@media (max-width: 520px) {
  .payment-buyer-preview {
    padding: var(--saber-space-4);
  }

  .payment-buyer-preview__stage {
    padding: var(--saber-space-3);
  }

  .payment-buyer-preview__offers {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
