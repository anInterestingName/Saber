<template>
  <aside class="payment-buyer-preview" :aria-label="t('commerce.payment.preview.title')">
    <header class="payment-buyer-preview__header">
      <div class="payment-buyer-preview__heading">
        <h3 class="payment-buyer-preview__title">{{ t('commerce.payment.preview.title') }}</h3>
        <p class="payment-buyer-preview__hint">{{ t('commerce.payment.preview.hint') }}</p>
      </div>
      <div class="payment-buyer-preview__toggles">
        <el-radio-group v-model="previewScene" size="small">
          <el-radio-button value="checkout">
            {{ t('commerce.recharge.scene.DIRECT_PURCHASE') }}
          </el-radio-button>
          <el-radio-button value="recharge">
            {{ t('commerce.recharge.scene.RECHARGE') }}
          </el-radio-button>
        </el-radio-group>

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
      </div>
    </header>

    <el-alert
      v-if="previewScene === 'recharge' && !settings.enabled"
      :title="t('commerce.payment.preview.closedBanner')"
      type="warning"
      show-icon
      :closable="false"
    />

    <div
      class="payment-buyer-preview__stage"
      :class="{ 'payment-buyer-preview__stage--mobile': previewTerminal === 'MOBILE' }"
    >
      <div v-if="previewScene === 'checkout'" class="payment-buyer-preview__viewport">
        <!-- 模拟商品订单与买家余额切换器 -->
        <div class="checkout-sim-bar">
          <div class="checkout-sim-bar__order">
            <span class="checkout-sim-bar__label">
              {{ t('commerce.payment.preview.sampleOrderAmountLabel') }}
            </span>
            <span class="checkout-sim-bar__price saber-mono">
              {{ formatBalanceMoney(SAMPLE_ORDER_FEN) }}
            </span>
          </div>

          <div class="checkout-sim-bar__balance">
            <span class="checkout-sim-bar__label">
              {{ t('commerce.payment.preview.sampleBalanceLabel') }}
            </span>
            <el-radio-group v-model="balanceScenario" size="small">
              <el-radio-button value="ZERO">
                {{ t('commerce.payment.preview.sampleBalanceZero') }}
              </el-radio-button>
              <el-radio-button value="LOW">
                {{ t('commerce.payment.preview.sampleBalanceLow') }}
              </el-radio-button>
              <el-radio-button value="HIGH">
                {{ t('commerce.payment.preview.sampleBalanceHigh') }}
              </el-radio-button>
            </el-radio-group>
          </div>
        </div>

        <!-- 策略提示横幅 -->
        <el-alert
          v-if="!platformPolicy.balance_pay_enabled"
          :title="t('commerce.shop.balanceDisabledHint')"
          type="info"
          show-icon
          :closable="false"
        />

        <!-- 统一排序渲染余额 / 微信 / 支付宝 -->
        <section class="checkout-methods">
          <h4 class="checkout-methods__title">
            {{ t('commerce.directPay.checkout.payMethodLabel') }}
          </h4>

          <div v-if="!visibleCheckoutMethods.length" class="checkout-methods__empty">
            {{ t('commerce.shop.noPaymentMethodsAvailable') }}
          </div>

          <div v-else class="checkout-methods__list">
            <button
              v-for="item in visibleCheckoutMethods"
              :key="item.method"
              type="button"
              class="checkout-method-card"
              :class="{
                'checkout-method-card--selected': selectedCheckoutMethod === item.method,
                'checkout-method-card--disabled': !item.selectable,
              }"
              :disabled="!item.selectable"
              :aria-pressed="selectedCheckoutMethod === item.method"
              @click="item.selectable && (selectedCheckoutMethod = item.method)"
            >
              <span v-if="item.method === 'BALANCE'" class="checkout-method-card__balance-icon">
                <el-icon><Wallet /></el-icon>
              </span>
              <payment-brand-icon v-else :channel="item.method" size="sm" />

              <div class="checkout-method-card__body">
                <div class="checkout-method-card__name-row">
                  <strong class="checkout-method-card__name">
                    {{
                      item.method === 'BALANCE'
                        ? t('commerce.payment.routing.balanceMethodName')
                        : t(`commerce.payment.channelName.${item.method}`)
                    }}
                  </strong>
                  <el-tag
                    v-if="recommendedMethod === item.method"
                    size="small"
                    type="primary"
                    effect="light"
                  >
                    {{ t('commerce.payment.preview.defaultBadge') }}
                  </el-tag>
                  <el-tag
                    v-if="!item.selectable && item.reasonKey"
                    size="small"
                    type="warning"
                    effect="plain"
                  >
                    {{ t(item.reasonKey) }}
                  </el-tag>
                </div>
                <span class="checkout-method-card__desc">
                  {{ item.descText }}
                </span>
              </div>

              <span
                class="checkout-method-card__radio"
                :class="{ 'checkout-method-card__radio--active': selectedCheckoutMethod === item.method }"
                aria-hidden="true"
              >
                <el-icon v-if="selectedCheckoutMethod === item.method"><Check /></el-icon>
              </span>
            </button>
          </div>
        </section>

        <!-- 组合抵扣预览区 -->
        <div v-if="showComboSection" class="checkout-combo-box">
          <el-checkbox v-if="platformPolicy.combo_pay_enabled" v-model="previewUseBalance">
            {{
              t('commerce.payment.preview.comboCheckboxPreview', {
                balance: formatBalanceMoney(simulatedBalanceFen),
                cash: formatBalanceMoney(SAMPLE_ORDER_FEN - simulatedBalanceFen),
              })
            }}
          </el-checkbox>
          <span v-else class="checkout-combo-box__disabled">
            {{
              t('commerce.payment.preview.comboDisabledPreview', {
                amount: formatBalanceMoney(SAMPLE_ORDER_FEN),
              })
            }}
          </span>
        </div>

        <footer class="payment-buyer-preview__footer">
          <div class="payment-buyer-preview__summary">
            <span class="payment-buyer-preview__summary-label">
              {{ t('commerce.shop.estimatedDeductLabel') }}
            </span>
            <span class="payment-buyer-preview__summary-value saber-mono">
              {{ formatBalanceMoney(checkoutPayableFen) }}
            </span>
          </div>
          <el-button
            type="primary"
            class="payment-buyer-preview__cta"
            :disabled="!canPreviewCheckout"
          >
            {{ checkoutCtaText }}
          </el-button>
        </footer>
      </div>

      <div v-else class="payment-buyer-preview__viewport">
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
              {{ activeOffer ? formatBalanceMoney(activeOffer.points) : '—' }}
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
import { Check, Iphone, Monitor, Wallet } from '@element-plus/icons-vue';
import type {
  CheckoutPaymentMethod,
  PaymentMerchant,
  PaymentMethod,
  PaymentPlatformPolicy,
  PaymentSettings,
  RechargePackage,
  RechargeTerminal,
} from '@/api/commerce/payment';
import { formatBalanceMoney } from '../money';
import {
  calculateCustomRechargeQuote,
  calculatePackageBonus,
  fenToYuanInput,
  formatRechargeMoney,
  getBuyerMethodDeliveryKey,
  getTerminalDeliveryInfo,
  yuanTextToFen,
  type PackageBonusSummary,
  type TerminalDeliverySummary,
} from '../rechargePresentation';
import PaymentBrandIcon from './payment-brand-icon.vue';
import RechargeMethodPicker, { type RechargeMethodOption } from './recharge-method-picker.vue';
import RechargeOfferPicker from './recharge-offer-picker.vue';

interface PreviewMethodItem {
  method: PaymentMethod;
  merchant: PaymentMerchant;
  delivery: TerminalDeliverySummary;
}

interface PreviewCheckoutMethodItem {
  method: CheckoutPaymentMethod;
  sort: number;
  enabled: boolean;
  selectable: boolean;
  reasonKey: string;
  descText: string;
}

type BalanceScenario = 'ZERO' | 'LOW' | 'HIGH';

const SAMPLE_ORDER_FEN = 2000n;
const BALANCE_AMOUNTS: Record<BalanceScenario, bigint> = {
  ZERO: 0n,
  LOW: 500n,
  HIGH: 5000n,
};
const METHOD_TIE_ORDER: Record<CheckoutPaymentMethod, number> = {
  BALANCE: 0,
  ALIPAY: 1,
  WECHAT: 2,
};

const props = withDefaults(
  defineProps<{
    settings: PaymentSettings;
    initialTerminal?: RechargeTerminal;
    initialScene?: 'checkout' | 'recharge';
  }>(),
  { initialTerminal: 'DESKTOP', initialScene: 'recharge' }
);

const { t } = useI18n();

const previewTerminal = ref<RechargeTerminal>(props.initialTerminal);
const previewScene = ref<'checkout' | 'recharge'>(props.initialScene);
const balanceScenario = ref<BalanceScenario>('LOW');
const selectedCheckoutMethod = ref<CheckoutPaymentMethod | ''>('');
const previewUseBalance = ref(true);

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

watch(
  () => props.initialScene,
  value => {
    previewScene.value = value;
  }
);

const platformPolicy = computed<PaymentPlatformPolicy>(() => ({
  balance_pay_enabled: props.settings.platform_policy?.balance_pay_enabled ?? true,
  balance_pay_sort: props.settings.platform_policy?.balance_pay_sort ?? 0,
  combo_pay_enabled: props.settings.platform_policy?.combo_pay_enabled ?? true,
  default_method: props.settings.platform_policy?.default_method ?? 'AUTO',
  revision: props.settings.platform_policy?.revision ?? '0',
}));

const simulatedBalanceFen = computed(() => BALANCE_AMOUNTS[balanceScenario.value]);

const visibleCheckoutMethods = computed<PreviewCheckoutMethodItem[]>(() => {
  const merchantsById = new Map(
    (props.settings.merchants ?? []).map(merchant => [merchant.id, merchant])
  );
  const items: PreviewCheckoutMethodItem[] = [];

  if (platformPolicy.value.balance_pay_enabled) {
    const sufficient = simulatedBalanceFen.value >= SAMPLE_ORDER_FEN;
    items.push({
      method: 'BALANCE',
      sort: platformPolicy.value.balance_pay_sort,
      enabled: true,
      selectable: sufficient,
      reasonKey: sufficient ? '' : 'commerce.shop.balanceInsufficientOption',
      descText: t('commerce.payment.routing.balanceMethodDesc'),
    });
  }

  for (const method of ['ALIPAY', 'WECHAT'] as const) {
    const binding = (props.settings.bindings ?? []).find(item => item.method === method);
    if (!props.settings.direct_pay_enabled || !binding?.enabled) continue;
    const merchant = merchantsById.get(binding.merchant_id);
    if (!merchant || !merchant.enabled || !merchant.credential_configured) continue;
    const delivery = getTerminalDeliveryInfo(merchant.channel, previewTerminal.value, merchant);
    if (!delivery.supported) continue;
    items.push({
      method,
      sort: binding.sort ?? METHOD_TIE_ORDER[method],
      enabled: true,
      selectable: true,
      reasonKey: '',
      descText: t(getBuyerMethodDeliveryKey(method, previewTerminal.value)),
    });
  }

  return items.sort(
    (left, right) =>
      left.sort - right.sort || METHOD_TIE_ORDER[left.method] - METHOD_TIE_ORDER[right.method]
  );
});

const recommendedMethod = computed<CheckoutPaymentMethod | ''>(() => {
  const selectable = visibleCheckoutMethods.value.filter(item => item.selectable);
  if (!selectable.length) return '';
  const preferred = platformPolicy.value.default_method;
  if (preferred === 'BALANCE' || preferred === 'WECHAT' || preferred === 'ALIPAY') {
    const matched = selectable.find(item => item.method === preferred);
    if (matched) return matched.method;
  }
  if (preferred === 'AUTO') {
    const balanceOption = selectable.find(item => item.method === 'BALANCE');
    if (balanceOption) return 'BALANCE';
  }
  return selectable[0].method;
});

watch(
  [recommendedMethod, visibleCheckoutMethods],
  ([recommended, methods]) => {
    const currentValid = methods.some(
      item => item.method === selectedCheckoutMethod.value && item.selectable
    );
    if (!currentValid || selectedCheckoutMethod.value === '') {
      selectedCheckoutMethod.value = recommended;
    }
  },
  { immediate: true }
);

watch(recommendedMethod, recommended => {
  if (recommended) {
    selectedCheckoutMethod.value = recommended;
  }
});

const showComboSection = computed(
  () =>
    (selectedCheckoutMethod.value === 'WECHAT' || selectedCheckoutMethod.value === 'ALIPAY') &&
    simulatedBalanceFen.value > 0n &&
    simulatedBalanceFen.value < SAMPLE_ORDER_FEN
);

const checkoutPayableFen = computed(() => {
  if (selectedCheckoutMethod.value === 'BALANCE') return SAMPLE_ORDER_FEN;
  if (showComboSection.value && platformPolicy.value.combo_pay_enabled && previewUseBalance.value) {
    return SAMPLE_ORDER_FEN - simulatedBalanceFen.value;
  }
  return SAMPLE_ORDER_FEN;
});

const canPreviewCheckout = computed(() => {
  if (!selectedCheckoutMethod.value) return false;
  return visibleCheckoutMethods.value.some(
    item => item.method === selectedCheckoutMethod.value && item.selectable
  );
});

const checkoutCtaText = computed(() => {
  const formatted = formatBalanceMoney(checkoutPayableFen.value);
  if (selectedCheckoutMethod.value === 'BALANCE') {
    return t('commerce.shop.payByBalanceBtn', { amount: formatted });
  }
  return t('commerce.payment.preview.samplePayButton', { amount: formatted });
});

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

const baseRateText = computed(() => t('commerce.recharge.baseRateLabel'));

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
      bonus: formatBalanceMoney(customQuote.value.bonusPoints),
    });
  }
  return t('commerce.recharge.tierBonusMatchedGeneric', {
    percent: customQuote.value.bonusPercent,
    bonus: formatBalanceMoney(customQuote.value.bonusPoints),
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

.payment-buyer-preview__toggles {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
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

.checkout-sim-bar {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
}

.checkout-sim-bar__order {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.checkout-sim-bar__balance {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
}

.checkout-sim-bar__label {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
}

.checkout-sim-bar__price {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 700;
}

.checkout-methods {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
}

.checkout-methods__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
}

.checkout-methods__empty {
  padding: var(--saber-space-4);
  border: 1px dashed var(--saber-border-strong);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  text-align: center;
}

.checkout-methods__list {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
}

.checkout-method-card {
  display: flex;
  align-items: center;
  gap: var(--saber-space-3);
  min-width: 0;
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  text-align: left;
  cursor: pointer;
  transition:
    border-color var(--saber-motion-fast),
    background-color var(--saber-motion-fast);

  &:hover:not(:disabled) {
    border-color: var(--el-color-primary-light-3);
  }
}

.checkout-method-card--selected {
  border-color: var(--el-color-primary);
  background: var(--saber-settings-accent-soft);
}

.checkout-method-card--disabled {
  opacity: 0.6;
  cursor: not-allowed;
  background: var(--saber-surface-muted);
}

.checkout-method-card__balance-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  flex-shrink: 0;
  border-radius: var(--saber-radius-control);
  background: var(--saber-settings-accent-soft);
  color: var(--el-color-primary);
}

.checkout-method-card__body {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  flex: 1 1 auto;
  min-width: 0;
}

.checkout-method-card__name-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-1);
}

.checkout-method-card__name {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
}

.checkout-method-card__desc {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
}

.checkout-method-card__radio {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border: 1px solid var(--saber-border-strong);
  border-radius: var(--saber-radius-round);
  background: var(--saber-surface);
  color: var(--saber-text-on-accent);
  font-size: var(--saber-font-size-xs);
}

.checkout-method-card__radio--active {
  border-color: var(--el-color-primary);
  background: var(--el-color-primary);
}

.checkout-combo-box {
  padding: var(--saber-space-2) var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
  font-size: var(--saber-font-size-xs);
}

.checkout-combo-box__disabled {
  color: var(--saber-text-secondary);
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
