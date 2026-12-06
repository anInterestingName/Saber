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
        <recharge-offer-picker
          :packages="enabledPackages"
          :package-bonuses="packageBonuses"
          :custom-policy="customPolicy"
          :selected-key="pickerSelectedKey"
          :custom-yuan="customYuan"
          :custom-quote="customQuote"
          :custom-range-label="customRangeLabel"
          :custom-input-placeholder="customInputPlaceholder"
          :custom-bonus-headline="customBonusMessage"
          :base-rate-text="baseRateText"
          :quick-amounts="quickAmounts"
          :columns="2"
          :compact-mobile="previewTerminal === 'MOBILE'"
          input-size="default"
          :empty-text="t('commerce.payment.preview.noOffers')"
          @select-offer="handleSelectOffer"
          @update:custom-yuan="value => (customYuan = value)"
          @apply-quick-amount="applyQuickAmount"
        />

        <recharge-method-picker
          v-model="selectedMethod"
          :methods="methodPickerOptions"
          layout="stack"
          icon-size="sm"
          :empty-text="t('commerce.payment.preview.noMethods')"
        />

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
import { Iphone, Monitor } from '@element-plus/icons-vue';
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
  type PackageBonusSummary,
  type TerminalDeliverySummary,
} from '../rechargePresentation';
import { formatPoints } from '../selfServicePresentation';
import RechargeMethodPicker, { type RechargeMethodOption } from './recharge-method-picker.vue';
import RechargeOfferPicker from './recharge-offer-picker.vue';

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

const packageBonuses = computed<Record<string, PackageBonusSummary>>(() => {
  const result: Record<string, PackageBonusSummary> = {};
  for (const pkg of enabledPackages.value) {
    const summary = calculatePackageBonus(pkg, pointsPerYuan.value);
    if (summary.bonusPoints !== '0') {
      result[pkg.id] = summary;
    }
  }
  return result;
});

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

const methodPickerOptions = computed<RechargeMethodOption[]>(() =>
  availableMethods.value.map(item => ({
    method: item.method,
    deliveryKey: item.delivery.labelKey,
  }))
);

const pickerSelectedKey = computed(() =>
  selectionMode.value === 'CUSTOM' ? 'CUSTOM' : selectedPackageId.value
);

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

const handleSelectOffer = (key: string) => {
  if (key === 'CUSTOM') {
    selectCustom();
    return;
  }
  selectPackage(key);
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
}
</style>
