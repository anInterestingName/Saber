<template>
  <app-dialog
    v-model="visible"
    :title="t('commerce.recharge.title')"
    size="md"
    :submitting="submitting || cancellingRefund"
    :dirty="dialogDirty"
  >
    <template v-if="pending && !detailId && tab === 'checkout'" #status>
      <status-tag type="warning" :label="t('commerce.recharge.pendingSummary')" />
    </template>

    <div class="recharge-dialog">
      <div
        class="recharge-tabs"
        role="tablist"
        :aria-label="t('commerce.recharge.title')"
      >
        <button
          type="button"
          role="tab"
          class="recharge-tabs__item"
          :class="{ 'recharge-tabs__item--active': tab === 'checkout' }"
          :aria-selected="tab === 'checkout'"
          :tabindex="tab === 'checkout' ? 0 : -1"
          :disabled="submitting"
          @click="switchTab('checkout')"
          @keydown.right.prevent="switchTab('history')"
          @keydown.left.prevent="switchTab('history')"
        >
          <el-icon class="recharge-tabs__icon"><Wallet /></el-icon>
          <span>{{ t('commerce.recharge.title') }}</span>
        </button>
        <button
          type="button"
          role="tab"
          class="recharge-tabs__item"
          :class="{ 'recharge-tabs__item--active': tab === 'history' }"
          :aria-selected="tab === 'history'"
          :tabindex="tab === 'history' ? 0 : -1"
          :disabled="submitting"
          @click="switchTab('history')"
          @keydown.left.prevent="switchTab('checkout')"
          @keydown.right.prevent="switchTab('checkout')"
        >
          <el-icon class="recharge-tabs__icon"><Tickets /></el-icon>
          <span>{{ t('commerce.myAssets.rechargeHistoryTitle') }}</span>
        </button>
      </div>

      <div
        v-if="tab === 'checkout'"
        v-loading="optionsLoading || (detailLoading && !started)"
        class="recharge-dialog__content"
        role="tabpanel"
      >
        <recharge-cashier-panel
          v-if="started"
          :started="started"
          :is-credited="isCredited"
          :has-qr="Boolean(qr)"
          :qr-value="usableInstruction?.kind === 'QR' ? usableInstruction.value : ''"
          :redirect-url="redirect"
          :qr-unavailable="qrUnavailable"
          :is-expired="isExpired"
          :poll-failed="pollFailed"
          :poll-paused="pollPaused"
          :auto-polling="shouldAutoPoll(started)"
          :formatted-countdown="formattedCountdown"
          :refund-progress="refundProgress"
          :can-cancel-refund="canCancelRefund"
          :cancelling-refund="cancellingRefund"
          :submitting="submitting"
          :status-type="statusTagType(started.order)"
          :status-label="statusLabel(started.order)"
          @copy-order-id="copyOrderId"
          @reset="reset"
          @open-cashier="goToPayment"
          @cancel-refund="cancelRefund"
        />

        <template v-else-if="pending && !detailId">
          <detail-section
            :title="t('commerce.recharge.receipt')"
            variant="plain"
            :divided="false"
          >
            <field-value v-if="pendingDisplay.packageName" :label="t('commerce.payment.name')">
              <span class="field-inline">
                <span>{{ pendingDisplay.packageName }}</span>
                <el-tag
                  v-if="pendingDisplay.isCustom"
                  size="small"
                  type="primary"
                  effect="plain"
                >
                  {{ t('commerce.recharge.customBadge') }}
                </el-tag>
              </span>
            </field-value>
            <field-value
              v-else-if="pending.package_id"
              :label="t('commerce.payment.packages')"
              :value="pending.package_id"
              mono
            />
            <field-value v-if="pendingDisplay.amountFen" :label="t('commerce.payment.price')" mono>
              <span class="field-inline">
                <span class="saber-mono">{{ formatRechargeMoney(pendingDisplay.amountFen) }}</span>
                <span
                  v-if="
                    hasBonusText(pendingDisplay.discountAmountFen) &&
                    pendingDisplay.originalAmountFen
                  "
                  class="promo-strike saber-mono"
                >
                  {{
                    t('commerce.promo.checkout.promoOriginalPriceLabel', {
                      amount: formatRechargeMoney(pendingDisplay.originalAmountFen),
                    })
                  }}
                </span>
                <el-tag
                  v-if="hasBonusText(pendingDisplay.discountAmountFen)"
                  size="small"
                  type="success"
                  effect="light"
                >
                  {{
                    t('commerce.promo.checkout.promoDiscountBadge', {
                      amount: formatRechargeMoney(pendingDisplay.discountAmountFen),
                    })
                  }}
                </el-tag>
              </span>
            </field-value>
            <field-value v-if="pendingDisplay.points" :label="t('commerce.payment.points')" mono>
              <span class="field-inline">
                <span class="saber-mono">
                  {{ formatBalanceMoney(pendingDisplay.points) }}
                </span>
                <el-tag
                  v-if="hasBonusText(pendingDisplay.bonusPoints)"
                  size="small"
                  type="success"
                  effect="light"
                >
                  {{
                    t('commerce.recharge.bonusIncludedNote', {
                      bonus: formatBalanceMoney(pendingDisplay.bonusPoints),
                    })
                  }}
                </el-tag>
                <el-tag
                  v-if="hasBonusText(pendingDisplay.promoBonusPoints)"
                  size="small"
                  type="success"
                  effect="light"
                >
                  {{
                    t('commerce.promo.checkout.promoBonusBadge', {
                      points: formatBalanceMoney(pendingDisplay.promoBonusPoints),
                    })
                  }}
                </el-tag>
              </span>
            </field-value>
            <field-value
              v-if="pendingDisplay.promoCode"
              :label="t('commerce.promo.checkout.promoCodeSnapshotLabel')"
              :value="pendingDisplay.promoCode"
              mono
              copyable
            />
            <field-value :label="t('commerce.payment.method')">
              <span class="field-inline">
                <payment-brand-icon :channel="pending.method" size="sm" />
                <span>{{ methodLabel(pending.method) }}</span>
              </span>
            </field-value>
          </detail-section>
        </template>

        <template v-else-if="!pending && !detailId">
          <el-alert
            v-if="frozen"
            :title="t('commerce.myAssets.statusFrozen')"
            type="warning"
            show-icon
            :closable="false"
          />

          <section class="balance-hero">
            <div class="balance-hero__top">
              <span class="balance-hero__label">{{ t('commerce.recharge.currentBalance') }}</span>
              <span v-if="basePointsPerYuan" class="balance-hero__rate saber-mono">
                {{
                  t('commerce.recharge.baseRateLabel', {
                    rate: basePointsPerYuan,
                  })
                }}
              </span>
            </div>
            <div class="balance-hero__main">
              <div class="balance-hero__value-group">
                <strong class="balance-hero__balance saber-mono">
                  {{ formatBalanceMoney(props.availablePoints) }}
                </strong>
              </div>
              <span
                v-if="projectedAfterPoints"
                class="balance-hero__delta saber-mono"
                :title="
                  t('commerce.recharge.afterRechargePreview', {
                    points: formatBalanceMoney(projectedAfterPoints),
                  })
                "
              >
                +{{ formatBalanceMoney(previewDeltaPoints) }} →
                {{ formatBalanceMoney(projectedAfterPoints) }}
              </span>
            </div>
            <p class="balance-hero__disclaimer">
              {{ t('commerce.recharge.previewDisclaimer') }}
            </p>
          </section>

          <el-empty
            v-if="!optionsLoading && !hasOffers"
            :description="t('commerce.recharge.unavailable')"
          />

          <template v-if="hasOffers && options">
            <recharge-offer-picker
              :packages="options.packages"
              :package-bonuses="packageBonuses"
              :custom-policy="options.custom_policy"
              :selected-key="selectedKey"
              :custom-selection-key="CUSTOM_SELECTION_ID"
              :custom-yuan="customYuanInput"
              :custom-quote="customQuote"
              :custom-range-label="customRangeLabel"
              :custom-input-placeholder="customInputPlaceholder"
              :custom-bonus-headline="customBonusHeadline"
              :quick-amounts="quickAmounts"
              @select-offer="selectOffer"
              @update:custom-yuan="value => (customYuanInput = value)"
              @apply-quick-amount="applyQuickAmount"
            />

            <recharge-method-picker
              v-model="method"
              :methods="methodPickerOptions"
            />

            <recharge-promo-panel
              v-if="promoEnabled"
              v-model:expanded="promoExpanded"
              v-model:promo-input="promoInput"
              :applied-promo-code="appliedPromoCode"
              :loading="promoLoading"
              :out-of-sync="isPromoOutOfSync"
              :preview="activePromoPreview"
              :tier-stack-notice="promoTierStackNotice"
              :points-breakdown-text="promoPointsBreakdownText"
              :error="promoError"
              :reserve-conflict="promoReserveConflict"
              :can-apply="Boolean(baseSelection)"
              :disabled="submitting"
              @apply="applyPromoCode"
              @clear="clearPromo()"
              @go-to-history="goToHistory"
            />
          </template>
        </template>
      </div>

      <recharge-history-panel
        v-else
        :records="history"
        :loading="historyLoading"
        :current-page="page.currentPage"
        :page-size="page.pageSize"
        :total="page.total"
        :cancelling-order-id="cancellingOrderId"
        :cancelling-refund="cancellingRefund"
        :cancelling-refund-id="cancellingRefundId"
        :submitting="submitting"
        :status-label-of="statusLabel"
        :status-tag-type-of="statusTagType"
        :can-cancel-order-of="canCancelOrder"
        :can-continue-pay-of="canContinuePay"
        @open-detail="openDetail"
        @cancel-order="cancelOrder"
        @cancel-refund="cancelRefund"
        @open-refund-dialog="openRefundDialog"
        @paginate="paginate"
      />
    </div>

    <template #footer>
      <div class="recharge-dialog__footer-actions">
        <el-button v-if="tab === 'history'" :loading="historyLoading" @click="loadHistory">
          {{ t('common.refresh') }}
        </el-button>
        <template v-else-if="detailId">
          <template v-if="isCredited">
            <el-button :loading="detailLoading" @click="refreshDetail()">
              {{ t('common.refresh') }}
            </el-button>
            <el-button
              v-if="started?.order.user_refundable"
              plain
              @click="openRefundDialog(started.order)"
            >
              {{ t('commerce.recharge.userRefund.applyButton') }}
            </el-button>
            <el-tooltip
              v-else-if="detailDisabledReasonKey && started"
              :content="t(detailDisabledReasonKey)"
              placement="top"
            >
              <span>
                <el-button plain disabled>
                  {{ t('commerce.recharge.userRefund.applyButton') }}
                </el-button>
              </span>
            </el-tooltip>
            <el-button type="primary" :disabled="submitting" @click="reset">
              {{ t('commerce.recharge.rechargeAgain') }}
            </el-button>
          </template>
          <template v-else>
            <el-button :disabled="submitting || cancellingRefund" @click="reset">
              {{ t('commerce.recharge.newOrder') }}
            </el-button>
            <el-button
              v-if="started && canCancelOrder(started.order)"
              type="danger"
              plain
              :loading="cancellingOrderId === started.order.id"
              :disabled="
                submitting || Boolean(cancellingOrderId && cancellingOrderId !== started.order.id)
              "
              @click="cancelOrder(started.order)"
            >
              {{
                t(
                  hasPromoApplied(started.order)
                    ? 'commerce.promo.checkout.cancelOrderWithPromoAction'
                    : 'commerce.promo.checkout.cancelOrderAction'
                )
              }}
            </el-button>
            <el-button :loading="detailLoading" @click="refreshDetail()">
              {{ t('commerce.recharge.refreshStatus') }}
            </el-button>
            <el-button
              v-if="canCancelRefund && started"
              type="warning"
              plain
              :loading="cancellingRefund"
              @click="cancelRefund(started.order)"
            >
              {{ t('commerce.recharge.userRefund.cancelButton') }}
            </el-button>
            <el-button
              v-else-if="started?.order.user_refundable"
              plain
              @click="openRefundDialog(started.order)"
            >
              {{ t('commerce.recharge.userRefund.applyButton') }}
            </el-button>
            <el-tooltip
              v-else-if="detailDisabledReasonKey && started"
              :content="t(detailDisabledReasonKey)"
              placement="top"
            >
              <span>
                <el-button plain disabled>
                  {{ t('commerce.recharge.userRefund.applyButton') }}
                </el-button>
              </span>
            </el-tooltip>
            <el-button v-if="redirect" type="primary" @click="goToPayment">
              {{ t('commerce.recharge.openCashier') }}
            </el-button>
          </template>
        </template>
        <template v-else-if="pending">
          <el-button :disabled="submitting" @click="discardPending">
            {{ t('commerce.recharge.discardPending') }}
          </el-button>
          <el-button type="primary" :loading="submitting" @click="submit(pending)">
            {{ t('commerce.common.retryOriginalRequest') }}
          </el-button>
        </template>
        <template v-else>
          <el-button :loading="optionsLoading" @click="refreshOptions()">
            {{ t('common.refresh') }}
          </el-button>
          <el-button type="primary" :disabled="!canSubmit" :loading="submitting" @click="confirm">
            {{ submitButtonLabel }}
          </el-button>
        </template>
      </div>
    </template>
  </app-dialog>

  <recharge-refund-drawer
    ref="refundFormRef"
    v-model="refundDialogOpen"
    :order="refundTargetOrder"
    :draft="refundDraft"
    :submitting="refundSubmitting"
    @update:reason="value => (refundDraft.reason = value)"
    @discard="discardPendingRefund"
    @submit="submitUserRefund"
  />
</template>

<script setup lang="ts">
import { computed, nextTick, onActivated, onDeactivated, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Tickets, Wallet } from '@element-plus/icons-vue';
import type { TagProps } from 'element-plus';
import {
  applyMyRefund,
  cancelMyRecharge,
  cancelMyRefund,
  checkoutRecharge,
  getMyRecharge,
  getMyRecharges,
  getRechargeOptions,
  type ApplyMyRefundInput,
  type CheckoutRechargeInput,
  type PaymentMethod,
  type PaymentPricingMode,
  type RechargeCheckout,
  type RechargeOptions,
  type RechargeOrder,
  type RechargeTerminal,
} from '@/api/commerce/payment';
import { previewRechargePromo, type RechargePromoPreview } from '@/api/commerce/promo';
import { BladeBusinessError } from '@/axios';
import AppDialog from '@/components/app-dialog/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { usePagedList } from '@/composables/usePagedList';
import type { PaginationChange } from '@/types/list';
import { copyText } from '@/utils/clipboard';
import {
  confirmAction,
  notifyAction,
  showErrorMessage,
  showInfoMessage,
  showSuccessMessage,
  showWarningMessage,
} from '@/utils/feedback';
import { generateQrMatrix } from '@/utils/qrCode';
import { getAuthSession, isSessionCurrent } from '@/utils/session';
import PaymentBrandIcon from './payment-brand-icon.vue';
import RechargeCashierPanel from './recharge-cashier-panel.vue';
import RechargeHistoryPanel from './recharge-history-panel.vue';
import RechargeMethodPicker, { type RechargeMethodOption } from './recharge-method-picker.vue';
import RechargeOfferPicker from './recharge-offer-picker.vue';
import RechargePromoPanel from './recharge-promo-panel.vue';
import RechargeRefundDrawer from './recharge-refund-drawer.vue';
import {
  PAYMENT_FALLBACK_POLL_INTERVAL_MS,
  usePaymentRealtimeSync,
} from '../composables/usePaymentRealtimeSync';
import { hasPromoApplied, hasPromoBonusPoints, normalizePromoCodeInput } from '../promoPresentation';
import {
  buildUserRefundProgress,
  buyerRechargeStatus,
  calculateCustomRechargeQuote,
  calculatePackageBonus,
  canCancelUserRefundTicket,
  fenToYuanInput,
  formatRechargeMoney,
  getBuyerMethodDeliveryKey,
  getUserRefundDisabledReasonKey,
  isUserRechargeCreditedView,
  rechargeRedirect,
  yuanTextToFen,
  type PackageBonusSummary,
} from '../rechargePresentation';
import { formatBalanceMoney } from '../selfServicePresentation';

interface PendingRechargeMeta {
  pricing_mode?: PaymentPricingMode;
  package_name?: string;
  amount_fen?: string;
  original_amount_fen?: string;
  discount_amount_fen?: string;
  points?: string;
  bonus_points?: string;
  promo_bonus_points?: string;
  promo_code?: string;
}

interface StoredPendingRecharge extends CheckoutRechargeInput {
  meta?: PendingRechargeMeta;
}

interface LoadOptionsConfig {
  autoSelectOffer?: boolean;
  preserveCustom?: boolean;
}

const CUSTOM_SELECTION_ID = 'CUSTOM';
const COUNTDOWN_TICK_MS = 1000;
const PROMO_DEBOUNCE_MS = 250;
const MAX_AUTO_POLLS = 180;
const POLL_FAILURE_THRESHOLD = 3;
const PROMO_BUSINESS_CODES = new Set([48222, 48223, 48224, 48225, 48226, 48227]);
const TERMINAL_BUSINESS_CODES = new Set([
  48201, 48205, 48206, 48209, 48211, 48214, 48221, 48222, 48223, 48224, 48225, 48226, 48227,
]);
const POSITIVE_INT_PATTERN = /^[1-9][0-9]{0,18}$/;
const SIGNED_INT_PATTERN = /^-?[0-9]+$/;
const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

const props = withDefaults(
  defineProps<{
    initialId?: string;
    frozen: boolean;
    availablePoints?: string;
  }>(),
  {
    initialId: undefined,
    availablePoints: '0',
  }
);
const visible = defineModel<boolean>({ required: true });
const emit = defineEmits<{ credited: []; refundUpdated: []; selectOrder: [id: string] }>();
const { t } = useI18n();

const tab = ref<'checkout' | 'history'>('checkout');
const options = ref<RechargeOptions>();
const optionsLoading = ref(false);
const optionsTerminal = ref<RechargeTerminal>('DESKTOP');
const selectedKey = ref('');
const customYuanInput = ref('');
const method = ref<PaymentMethod>();
const detailId = ref('');
const detailLoading = ref(false);
const started = ref<RechargeCheckout>();
const submitting = ref(false);
const cancellingOrderId = ref('');
const error = ref('');
const activeReserveConflict = ref(false);
const pending = ref<CheckoutRechargeInput>();
const pendingMeta = ref<PendingRechargeMeta>();
const promoExpanded = ref(false);
const promoInput = ref('');
const appliedPromoCode = ref('');
const promoPreview = ref<RechargePromoPreview>();
const promoPreviewKey = ref('');
const promoLoading = ref(false);
const promoError = ref('');
const promoReserveConflict = ref(false);
const now = ref(Date.now());
const autoPollCount = ref(0);
const pollPaused = ref(false);
const pollFailureCount = ref(0);
const pollFailed = ref(false);
const creditedOrders = new Set<string>();
let requestSequence = 0;
let promoPreviewSeq = 0;
let promoAbortController: AbortController | undefined;
let promoDebounceTimer: ReturnType<typeof setTimeout> | number | undefined;
let suppressPromoWatch = false;
let countdownTimer: number | undefined;

const scheduleTimeout = (fn: () => void, ms: number) =>
  typeof window !== 'undefined' && typeof window.setTimeout === 'function'
    ? window.setTimeout(fn, ms)
    : setTimeout(fn, ms);

const cancelTimeout = (id: ReturnType<typeof setTimeout> | number | undefined) => {
  if (id === undefined) return;
  if (typeof window !== 'undefined' && typeof window.clearTimeout === 'function') {
    window.clearTimeout(id as number);
  } else {
    clearTimeout(id as ReturnType<typeof setTimeout>);
  }
};

const parseSignedBigInt = (raw?: string | null): bigint | null => {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!SIGNED_INT_PATTERN.test(trimmed)) return null;
  try {
    return BigInt(trimmed);
  } catch {
    return null;
  }
};

const isValidMethod = (value?: string): value is PaymentMethod =>
  value === 'ALIPAY' || value === 'WECHAT';

const isValidTerminal = (value?: string): value is RechargeTerminal =>
  value === 'DESKTOP' || value === 'MOBILE';

const hasBonusText = (raw?: string | null): boolean => {
  const val = parseSignedBigInt(raw);
  return val !== null && val > 0n;
};

const statusLabel = (order: RechargeOrder) =>
  t(`commerce.recharge.status.${buyerRechargeStatus(order)}`);

const statusTagType = (order: RechargeOrder): TagProps['type'] => {
  const state = buyerRechargeStatus(order);
  if (state === 'credited') return 'success';
  if (state === 'creditPending') return 'primary';
  if (state === 'paymentPending') return 'warning';
  if (
    state === 'checking' ||
    state === 'closed' ||
    state === 'refund-SUCCEEDED' ||
    state === 'refund-CANCELLED'
  ) {
    return 'info';
  }
  if (state === 'refund-FAILED' || state === 'refund-REJECTED') return 'danger';
  return 'warning';
};

const methodLabel = (value: PaymentMethod) => t(`commerce.payment.channelName.${value}`);

const isUnpaidOrder = (order: RechargeOrder) =>
  order.credit_state !== 'CREDITED' &&
  order.credit_state !== 'REFUND_HELD' &&
  order.credit_state !== 'CANCELLED' &&
  ['CREATED', 'UNKNOWN', 'PENDING'].includes(order.payment_state);

const isOrderExpired = (order: RechargeOrder) => {
  if (!isUnpaidOrder(order)) return false;
  const expiresAt = Date.parse(order.expires_at);
  return Number.isFinite(expiresAt) && expiresAt <= now.value;
};

const canContinuePay = (order: RechargeOrder) =>
  order.payment_state === 'PENDING' && !isOrderExpired(order);

const canCancelOrder = (order: RechargeOrder) => isUnpaidOrder(order);

const methodPickerOptions = computed<RechargeMethodOption[]>(() =>
  (options.value?.methods ?? []).map(item => ({
    method: item,
    deliveryKey: getBuyerMethodDeliveryKey(item, optionsTerminal.value),
  }))
);

const customEnabled = computed(() => Boolean(options.value?.custom_policy?.enabled));
const promoEnabled = computed(() => Boolean(options.value?.promo_enabled));

const basePointsPerYuan = computed(() => {
  const val = parseSignedBigInt(options.value?.custom_policy?.points_per_yuan);
  return val !== null && val > 0n ? val.toString() : '';
});

const hasOffers = computed(() =>
  Boolean(
    options.value?.enabled &&
      options.value.methods.length &&
      (options.value.packages.length || customEnabled.value)
  )
);

const isCustomMode = computed(
  () => selectedKey.value === CUSTOM_SELECTION_ID && customEnabled.value
);

const selectedPackage = computed(() =>
  isCustomMode.value
    ? undefined
    : options.value?.packages.find(item => item.id === selectedKey.value)
);

const customAmountFenInput = computed(() => {
  const raw = customYuanInput.value.trim();
  if (!raw) return '';
  return yuanTextToFen(raw) ?? 'INVALID';
});

const customQuote = computed(() =>
  calculateCustomRechargeQuote(
    customAmountFenInput.value,
    options.value?.custom_policy,
    options.value?.packages ?? []
  )
);

const quickAmounts = computed(() =>
  (options.value?.custom_policy?.quick_amounts_fen ?? []).filter(fen =>
    POSITIVE_INT_PATTERN.test(fen)
  )
);

const customRangeLabel = computed(() => {
  const policy = options.value?.custom_policy;
  if (!policy) return '';
  return t('commerce.recharge.customLimitHint', {
    min: formatRechargeMoney(policy.min_amount_fen),
    max: formatRechargeMoney(policy.max_amount_fen),
  });
});

const customInputPlaceholder = computed(() => {
  const policy = options.value?.custom_policy;
  if (!policy) return '';
  return t('commerce.recharge.customInputPlaceholder', {
    min: formatRechargeMoney(policy.min_amount_fen),
    max: formatRechargeMoney(policy.max_amount_fen),
  });
});

const customBonusHeadline = computed(() => {
  const quote = customQuote.value;
  if (!quote.valid || !hasBonusText(quote.bonusPoints)) return '';
  if (quote.matchedPackageName) {
    return t('commerce.recharge.tierBonusMatched', {
      name: quote.matchedPackageName,
      percent: quote.bonusPercent,
      bonus: formatBalanceMoney(quote.bonusPoints),
    });
  }
  return t('commerce.recharge.tierBonusMatchedGeneric', {
    percent: quote.bonusPercent,
    bonus: formatBalanceMoney(quote.bonusPoints),
  });
});

const packageBonuses = computed<Record<string, PackageBonusSummary>>(() => {
  const result: Record<string, PackageBonusSummary> = {};
  const rate = basePointsPerYuan.value;
  if (!rate || !options.value?.packages.length) return result;
  for (const pkg of options.value.packages) {
    const summary = calculatePackageBonus(pkg, rate);
    if (hasBonusText(summary.bonusPoints)) {
      result[pkg.id] = summary;
    }
  }
  return result;
});

const baseSelection = computed(() => {
  if (isCustomMode.value) {
    return customQuote.value.valid
      ? {
          pricingMode: 'CUSTOM' as const,
          amountFen: customQuote.value.amountFen,
          basePoints: customQuote.value.basePoints,
          tierBonusPoints: customQuote.value.bonusPoints,
          totalPoints: customQuote.value.totalPoints,
        }
      : null;
  }
  const pkg = selectedPackage.value;
  return pkg
    ? {
        pricingMode: 'PACKAGE' as const,
        packageId: pkg.id,
        amountFen: pkg.amount_fen,
        basePoints: pkg.points,
        tierBonusPoints: '0',
        totalPoints: pkg.points,
      }
    : null;
});

const promoSelectionKey = computed(() => {
  if (!promoEnabled.value) return 'DISABLED';
  const base = baseSelection.value;
  if (!base) {
    return `INVALID:${selectedKey.value}:${customAmountFenInput.value}:${method.value ?? ''}`;
  }
  if (base.pricingMode === 'PACKAGE') {
    const rev = selectedPackage.value?.revision ?? '';
    return `PACKAGE:${base.packageId}:${method.value ?? ''}:${rev}`;
  }
  const rev = options.value?.custom_policy?.revision ?? '';
  return `CUSTOM:${base.amountFen}:${method.value ?? ''}:${rev}`;
});

const isPromoOutOfSync = computed(
  () =>
    Boolean(appliedPromoCode.value) &&
    (!promoPreview.value || promoPreviewKey.value !== promoSelectionKey.value)
);

const activePromoPreview = computed(() =>
  promoEnabled.value && !isPromoOutOfSync.value ? promoPreview.value : undefined
);

const promoTierStackNotice = computed(() => {
  const preview = activePromoPreview.value;
  if (!preview || !isCustomMode.value || !hasBonusText(customQuote.value.bonusPoints)) return '';
  if (preview.tier_bonus_stacked && hasBonusText(preview.tier_bonus_points)) {
    return t('commerce.promo.checkout.tierBonusStackedNote', {
      points: formatBalanceMoney(preview.tier_bonus_points),
    });
  }
  if (!preview.tier_bonus_stacked) {
    return t('commerce.promo.checkout.tierBonusNotStackedNote');
  }
  return '';
});

const promoPointsBreakdownText = computed(() => {
  const preview = activePromoPreview.value;
  if (!preview) return '';
  const hasTier = hasBonusText(preview.tier_bonus_points);
  const hasPromoBonus = hasPromoBonusPoints(preview);
  if (hasTier && hasPromoBonus) {
    return t('commerce.promo.checkout.pointsBreakdownWithPromo', {
      base: formatBalanceMoney(preview.base_points),
      tier: formatBalanceMoney(preview.tier_bonus_points),
      promo: formatBalanceMoney(preview.promo_bonus_points),
      total: formatBalanceMoney(preview.final_points),
    });
  }
  if (hasPromoBonus) {
    return t('commerce.promo.checkout.pointsBreakdownSimple', {
      base: formatBalanceMoney(preview.base_points),
      promo: formatBalanceMoney(preview.promo_bonus_points),
      total: formatBalanceMoney(preview.final_points),
    });
  }
  return '';
});

const activeSelection = computed(() => {
  const base = baseSelection.value;
  if (!base) return null;
  const preview = activePromoPreview.value;
  if (preview) {
    return {
      amountFen: preview.payable_amount_fen,
      totalPoints: preview.final_points,
    };
  }
  return {
    amountFen: base.amountFen,
    totalPoints: base.totalPoints,
  };
});

const currentAvailableBigInt = computed(() => parseSignedBigInt(props.availablePoints) ?? 0n);

const previewDeltaPoints = computed(() => activeSelection.value?.totalPoints ?? '');

const projectedAfterPoints = computed(() => {
  const delta = parseSignedBigInt(previewDeltaPoints.value);
  if (delta === null || delta <= 0n) return '';
  return (currentAvailableBigInt.value + delta).toString();
});

const submitButtonLabel = computed(() =>
  activeSelection.value
    ? t('commerce.recharge.payNowButton', {
        amount: formatRechargeMoney(activeSelection.value.amountFen),
      })
    : t('commerce.recharge.confirm')
);

const canSubmit = computed(() => {
  if (
    !hasOffers.value ||
    !options.value ||
    !method.value ||
    !options.value.methods.includes(method.value) ||
    props.frozen ||
    optionsLoading.value ||
    submitting.value ||
    pending.value ||
    promoLoading.value ||
    isPromoOutOfSync.value
  ) {
    return false;
  }
  if (appliedPromoCode.value && !activePromoPreview.value) {
    return false;
  }
  if (isCustomMode.value) {
    return Boolean(
      customQuote.value.valid &&
        POSITIVE_INT_PATTERN.test(options.value.custom_policy?.revision ?? '')
    );
  }
  return Boolean(selectedPackage.value);
});

const pendingDisplay = computed(() => {
  const req = pending.value;
  if (!req) {
    return {
      isCustom: false,
      packageName: '',
      amountFen: '',
      originalAmountFen: '',
      discountAmountFen: '',
      points: '',
      bonusPoints: '',
      promoBonusPoints: '',
      promoCode: '',
    };
  }
  if (req.pricing_mode === 'CUSTOM') {
    return {
      isCustom: true,
      packageName: pendingMeta.value?.package_name || t('commerce.recharge.customOrderLabel'),
      amountFen: req.expected_amount_fen || pendingMeta.value?.amount_fen || req.amount_fen || '',
      originalAmountFen: pendingMeta.value?.original_amount_fen || req.amount_fen || '',
      discountAmountFen: pendingMeta.value?.discount_amount_fen || '',
      points: req.expected_points || pendingMeta.value?.points || '',
      bonusPoints: pendingMeta.value?.bonus_points || '',
      promoBonusPoints: pendingMeta.value?.promo_bonus_points || '',
      promoCode: req.promo_code || pendingMeta.value?.promo_code || '',
    };
  }
  const pkg = options.value?.packages.find(item => item.id === req.package_id);
  return {
    isCustom: false,
    packageName: pendingMeta.value?.package_name || pkg?.name || '',
    amountFen: req.expected_amount_fen || pendingMeta.value?.amount_fen || pkg?.amount_fen || '',
    originalAmountFen: pendingMeta.value?.original_amount_fen || pkg?.amount_fen || '',
    discountAmountFen: pendingMeta.value?.discount_amount_fen || '',
    points: req.expected_points || pendingMeta.value?.points || pkg?.points || '',
    bonusPoints: '',
    promoBonusPoints: pendingMeta.value?.promo_bonus_points || '',
    promoCode: req.promo_code || pendingMeta.value?.promo_code || '',
  };
});

const isCredited = computed(() => isUserRechargeCreditedView(started.value?.order));
const userRefundTicket = computed(() => started.value?.order.user_refund_ticket);
const refundProgress = computed(() => buildUserRefundProgress(started.value?.order));
const canCancelRefund = computed(() => canCancelUserRefundTicket(started.value?.order));
const detailDisabledReasonKey = computed(() => {
  const order = started.value?.order;
  if (!order || order.payment_state !== 'PAID' || order.user_refundable) return '';
  if (!order.user_refund_disabled_reason) return '';
  if (order.user_refund_disabled_reason === 'ACTIVE_REFUND_EXISTS' && refundProgress.value) {
    return '';
  }
  return getUserRefundDisabledReasonKey(order.user_refund_disabled_reason);
});
const isExpired = computed(() => Boolean(started.value && isOrderExpired(started.value.order)));

const remainingSeconds = computed(() => {
  const order = started.value?.order;
  if (!order || !isUnpaidOrder(order)) return 0;
  const expiresAt = Date.parse(order.expires_at);
  if (!Number.isFinite(expiresAt)) return 0;
  return Math.max(0, Math.ceil((expiresAt - now.value) / 1000));
});

const formattedCountdown = computed(() => {
  const total = remainingSeconds.value;
  if (total <= 0) return '';
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  return hours > 0 ? `${String(hours).padStart(2, '0')}:${mm}:${ss}` : `${mm}:${ss}`;
});

const needsCountdown = computed(() =>
  Boolean(
    visible.value &&
      tab.value === 'checkout' &&
      started.value &&
      isUnpaidOrder(started.value.order) &&
      remainingSeconds.value > 0
  )
);

const usableInstruction = computed(() => {
  const result = started.value;
  if (!result || result.order.payment_state !== 'PENDING') return undefined;
  const expiresAt = Date.parse(result.order.expires_at);
  return Number.isFinite(expiresAt) && expiresAt > now.value ? result.instruction : undefined;
});

const redirect = computed(() => (usableInstruction.value ? rechargeRedirect(started.value) : ''));

const qr = computed(() => {
  if (usableInstruction.value?.kind !== 'QR') return;
  const matrix = generateQrMatrix(usableInstruction.value.value);
  if (!matrix) return;
  const quietZone = 4;
  const segments: string[] = [];
  matrix.forEach((row, y) =>
    row.forEach((cell, x) => {
      if (cell) segments.push(`M${x + quietZone},${y + quietZone}h1v1h-1z`);
    })
  );
  return { size: matrix.length + quietZone * 2, path: segments.join('') };
});

const qrUnavailable = computed(() => usableInstruction.value?.kind === 'QR' && !qr.value);

const shouldAutoPoll = (checkout?: RechargeCheckout) => {
  if (!checkout || isOrderExpired(checkout.order)) return false;
  const state = buyerRechargeStatus(checkout.order);
  return ['checking', 'paymentPending', 'creditPending'].includes(state);
};

const resetPollingState = () => {
  autoPollCount.value = 0;
  pollPaused.value = false;
  pollFailureCount.value = 0;
  pollFailed.value = false;
};

const stopCountdownTimer = () => {
  if (countdownTimer !== undefined && typeof window !== 'undefined') {
    window.clearInterval(countdownTimer);
  }
  countdownTimer = undefined;
};

const startCountdownTimer = () => {
  stopCountdownTimer();
  now.value = Date.now();
  if (typeof window !== 'undefined') {
    countdownTimer = window.setInterval(() => {
      now.value = Date.now();
    }, COUNTDOWN_TICK_MS);
  }
};

const {
  data: history,
  loading: historyLoading,
  page,
  load: loadHistory,
  changePage,
  changeSize,
} = usePagedList({
  fetcher: getMyRecharges,
  createInitialQuery: () => ({}),
  resolveResponse: response => ({ records: response.records, total: Number(response.total) }),
});

const paginate = ({ currentPage, pageSize }: PaginationChange) =>
  pageSize === page.value.pageSize ? changePage(currentPage) : changeSize(pageSize);

const storageKey = (generation: string) => `commerce:recharge:${generation}`;

const terminal = (): RechargeTerminal =>
  (typeof navigator !== 'undefined' && /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)) ||
  (typeof matchMedia === 'function' && matchMedia('(max-width: 640px)').matches)
    ? 'MOBILE'
    : 'DESKTOP';

const switchTab = (next: 'checkout' | 'history') => {
  if (submitting.value || tab.value === next) return;
  tab.value = next;
};

const goToHistory = () => {
  if (submitting.value) return;
  error.value = '';
  activeReserveConflict.value = false;
  if (tab.value === 'history') {
    void loadHistory();
  } else {
    tab.value = 'history';
  }
};

const cancelPendingPromoRequest = () => {
  cancelTimeout(promoDebounceTimer);
  promoDebounceTimer = undefined;
  if (promoAbortController) {
    promoAbortController.abort();
    promoAbortController = undefined;
  }
};

const clearPromo = (cfg?: {
  keepInput?: boolean;
  keepExpanded?: boolean;
  errorText?: string;
  reserveConflict?: boolean;
}) => {
  cancelPendingPromoRequest();
  promoPreviewSeq += 1;
  appliedPromoCode.value = '';
  promoPreview.value = undefined;
  promoPreviewKey.value = '';
  promoLoading.value = false;
  promoError.value = cfg?.errorText ?? '';
  promoReserveConflict.value = Boolean(cfg?.reserveConflict);
  if (!cfg?.keepInput) {
    promoInput.value = '';
  }
  if (!cfg?.keepExpanded && !cfg?.errorText && !cfg?.keepInput) {
    promoExpanded.value = false;
  }
};

const runPromoPreview = async (
  rawCode: string,
  mode: 'manual' | 'recalc' = 'manual'
): Promise<boolean> => {
  const generation = getAuthSession()?.generation;
  if (!generation || !promoEnabled.value) return false;
  const normalized = normalizePromoCodeInput(rawCode);
  if (!normalized) {
    promoError.value = t('commerce.promo.checkout.enterCodeRequired');
    promoReserveConflict.value = false;
    return false;
  }
  const base = baseSelection.value;
  if (!base) {
    if (mode === 'manual') {
      promoError.value = t('commerce.promo.checkout.selectOfferFirst');
      promoReserveConflict.value = false;
    } else {
      promoPreview.value = undefined;
      promoPreviewKey.value = '';
      promoLoading.value = false;
    }
    return false;
  }

  cancelPendingPromoRequest();
  const seq = ++promoPreviewSeq;
  const targetKey = promoSelectionKey.value;
  const controller = new AbortController();
  promoAbortController = controller;
  promoLoading.value = true;
  promoError.value = '';
  promoReserveConflict.value = false;
  promoExpanded.value = true;

  try {
    const result = await previewRechargePromo(
      {
        pricing_mode: base.pricingMode,
        package_id: base.pricingMode === 'PACKAGE' ? base.packageId : undefined,
        amount_fen: base.pricingMode === 'CUSTOM' ? base.amountFen : undefined,
        promo_code: normalized,
        method: method.value,
      },
      controller.signal
    );
    if (
      controller.signal.aborted ||
      seq !== promoPreviewSeq ||
      !isSessionCurrent(generation) ||
      targetKey !== promoSelectionKey.value
    ) {
      return false;
    }
    promoPreview.value = result;
    promoPreviewKey.value = targetKey;
    appliedPromoCode.value = result.display_code || normalized;
    promoInput.value = result.display_code || normalized;
    promoError.value = '';
    promoReserveConflict.value = false;
    activeReserveConflict.value = false;
    return true;
  } catch (cause) {
    if (controller.signal.aborted || seq !== promoPreviewSeq || !isSessionCurrent(generation)) {
      return false;
    }
    appliedPromoCode.value = '';
    promoPreview.value = undefined;
    promoPreviewKey.value = '';
    if (cause instanceof BladeBusinessError) {
      if (cause.code === 48226) {
        promoReserveConflict.value = true;
        promoError.value = t('commerce.promo.checkout.activeReserveConflict');
      } else if (cause.code === 48224 && mode === 'recalc') {
        promoError.value = t('commerce.promo.checkout.codeClearedOnAmountChange');
      } else {
        promoError.value = cause.message;
      }
    } else {
      promoError.value = t('commerce.promo.checkout.previewFailed');
    }
    return false;
  } finally {
    if (seq === promoPreviewSeq) {
      promoLoading.value = false;
      if (promoAbortController === controller) {
        promoAbortController = undefined;
      }
    }
  }
};

const applyPromoCode = () => {
  if (submitting.value || promoLoading.value) return;
  void runPromoPreview(promoInput.value, 'manual');
};

const schedulePromoRecalc = (delayMs: number) => {
  cancelPendingPromoRequest();
  if (!appliedPromoCode.value || !promoEnabled.value) return;
  promoPreview.value = undefined;
  promoPreviewKey.value = '';
  promoError.value = '';
  promoReserveConflict.value = false;
  if (!baseSelection.value) return;
  const code = appliedPromoCode.value;
  if (delayMs <= 0) {
    void runPromoPreview(code, 'recalc');
    return;
  }
  promoDebounceTimer = scheduleTimeout(() => {
    promoDebounceTimer = undefined;
    if (
      appliedPromoCode.value === code &&
      visible.value &&
      tab.value === 'checkout' &&
      !detailId.value &&
      !pending.value
    ) {
      void runPromoPreview(code, 'recalc');
    }
  }, delayMs);
};

const selectOffer = (key: string) => {
  selectedKey.value = key;
};

const applyQuickAmount = (fen: string) => {
  if (customEnabled.value) {
    selectedKey.value = CUSTOM_SELECTION_ID;
  }
  customYuanInput.value = fenToYuanInput(fen);
};

const copyOrderId = async (id: string) => {
  const ok = await copyText(id);
  if (ok) showSuccessMessage(t('commerce.recharge.orderIdCopied'));
  else showErrorMessage(t('common.copyFailed'));
};

const readPending = () => {
  pending.value = undefined;
  pendingMeta.value = undefined;
  try {
    const generation = getAuthSession()?.generation;
    const stored = generation && sessionStorage.getItem(storageKey(generation));
    if (!stored) return;
    const data: StoredPendingRecharge = JSON.parse(stored);
    if (
      !data ||
      typeof data !== 'object' ||
      typeof data.request_id !== 'string' ||
      !REQUEST_ID_PATTERN.test(data.request_id) ||
      !isValidMethod(data.method) ||
      !isValidTerminal(data.terminal)
    ) {
      return;
    }

    const rawPromo = typeof data.promo_code === 'string' ? data.promo_code.trim() : '';
    const hasPromo = rawPromo.length > 0;
    if (hasPromo) {
      if (
        rawPromo.length > 64 ||
        typeof data.expected_amount_fen !== 'string' ||
        !POSITIVE_INT_PATTERN.test(data.expected_amount_fen) ||
        typeof data.expected_points !== 'string' ||
        !POSITIVE_INT_PATTERN.test(data.expected_points)
      ) {
        return;
      }
    } else if (data.expected_amount_fen !== undefined && data.expected_amount_fen !== '') {
      return;
    }

    if (data.pricing_mode === 'CUSTOM') {
      if (
        typeof data.amount_fen === 'string' &&
        POSITIVE_INT_PATTERN.test(data.amount_fen) &&
        typeof data.policy_revision === 'string' &&
        POSITIVE_INT_PATTERN.test(data.policy_revision) &&
        typeof data.expected_points === 'string' &&
        POSITIVE_INT_PATTERN.test(data.expected_points)
      ) {
        pending.value = {
          pricing_mode: 'CUSTOM',
          amount_fen: data.amount_fen,
          policy_revision: data.policy_revision,
          expected_points: data.expected_points,
          ...(hasPromo
            ? {
                promo_code: rawPromo,
                expected_amount_fen: data.expected_amount_fen,
              }
            : {}),
          method: data.method,
          terminal: data.terminal,
          request_id: data.request_id,
        };
      }
    } else if (
      (!data.pricing_mode || data.pricing_mode === 'PACKAGE') &&
      typeof data.package_id === 'string' &&
      POSITIVE_INT_PATTERN.test(data.package_id) &&
      typeof data.package_revision === 'string' &&
      POSITIVE_INT_PATTERN.test(data.package_revision)
    ) {
      pending.value = {
        pricing_mode: data.pricing_mode === 'PACKAGE' ? 'PACKAGE' : undefined,
        package_id: data.package_id,
        package_revision: data.package_revision,
        ...(hasPromo
          ? {
              promo_code: rawPromo,
              expected_amount_fen: data.expected_amount_fen,
              expected_points: data.expected_points,
            }
          : {}),
        method: data.method,
        terminal: data.terminal,
        request_id: data.request_id,
      };
    }

    if (pending.value && data.meta && typeof data.meta === 'object') {
      pendingMeta.value = {
        pricing_mode:
          data.meta.pricing_mode === 'CUSTOM' || data.meta.pricing_mode === 'PACKAGE'
            ? data.meta.pricing_mode
            : pending.value.pricing_mode,
        package_name: typeof data.meta.package_name === 'string' ? data.meta.package_name : '',
        amount_fen: typeof data.meta.amount_fen === 'string' ? data.meta.amount_fen : '',
        original_amount_fen:
          typeof data.meta.original_amount_fen === 'string' ? data.meta.original_amount_fen : '',
        discount_amount_fen:
          typeof data.meta.discount_amount_fen === 'string' ? data.meta.discount_amount_fen : '',
        points: typeof data.meta.points === 'string' ? data.meta.points : '',
        bonus_points: typeof data.meta.bonus_points === 'string' ? data.meta.bonus_points : '',
        promo_bonus_points:
          typeof data.meta.promo_bonus_points === 'string' ? data.meta.promo_bonus_points : '',
        promo_code: typeof data.meta.promo_code === 'string' ? data.meta.promo_code : '',
      };
    }
  } catch {
    return;
  }
};

const applySelectionAfterLoad = (result: RechargeOptions, cfg?: LoadOptionsConfig) => {
  const autoSelectOffer = cfg?.autoSelectOffer ?? true;
  const preserveCustom = cfg?.preserveCustom ?? false;

  if (!method.value || !result.methods.includes(method.value)) {
    method.value = result.methods[0];
  }

  const customAllowed = Boolean(result.custom_policy?.enabled);
  if (selectedKey.value === CUSTOM_SELECTION_ID) {
    if (customAllowed) return;
    selectedKey.value = '';
    if (preserveCustom) return;
  } else if (selectedKey.value && result.packages.some(item => item.id === selectedKey.value)) {
    return;
  } else {
    selectedKey.value = '';
  }

  if (!autoSelectOffer) return;

  if (result.packages.length > 0) {
    selectedKey.value = result.packages[0].id;
  } else if (customAllowed) {
    selectedKey.value = CUSTOM_SELECTION_ID;
  }
};

const loadOptions = async (cfg?: LoadOptionsConfig): Promise<boolean> => {
  const generation = getAuthSession()?.generation;
  if (!generation || optionsLoading.value) return false;
  optionsLoading.value = true;
  error.value = '';
  try {
    const currentTerminal = terminal();
    const result = await getRechargeOptions(currentTerminal);
    if (isSessionCurrent(generation)) {
      optionsTerminal.value = currentTerminal;
      options.value = result;
      applySelectionAfterLoad(result, cfg);
      if (!result.promo_enabled) {
        clearPromo();
      }
      return true;
    }
    return false;
  } catch {
    if (isSessionCurrent(generation)) {
      options.value = undefined;
      error.value = t('commerce.recharge.optionsFailed');
      showErrorMessage(error.value);
    }
    return false;
  } finally {
    optionsLoading.value = false;
  }
};

const refreshOptions = async () => {
  const code = appliedPromoCode.value;
  suppressPromoWatch = true;
  try {
    const loaded = await loadOptions();
    if (loaded && code && options.value?.promo_enabled && baseSelection.value) {
      await runPromoPreview(code, 'recalc');
    }
  } finally {
    suppressPromoWatch = false;
  }
};

const showCheckout = (result: RechargeCheckout) => {
  started.value = result;
  if (result.order.credit_state === 'CREDITED' && !creditedOrders.has(result.order.id)) {
    creditedOrders.add(result.order.id);
    emit('credited');
  }
};

const refreshDetail = async (background = false) => {
  const generation = getAuthSession()?.generation;
  const id = detailId.value;
  if (!id || !generation || detailLoading.value) return;
  const sequence = ++requestSequence;
  detailLoading.value = true;
  if (!background) {
    error.value = '';
    resetPollingState();
  }
  try {
    const result = await getMyRecharge(id);
    if (sequence === requestSequence && isSessionCurrent(generation)) {
      pollFailureCount.value = 0;
      pollFailed.value = false;
      showCheckout(result);
      if (tab.value === 'history') void loadHistory();
    }
  } catch {
    if (sequence === requestSequence && isSessionCurrent(generation)) {
      if (background) {
        pollFailureCount.value += 1;
        if (pollFailureCount.value >= POLL_FAILURE_THRESHOLD) {
          pollFailed.value = true;
        }
      } else {
        error.value = t('commerce.recharge.detailFailed');
        showErrorMessage(error.value);
      }
    }
  } finally {
    if (sequence === requestSequence) detailLoading.value = false;
  }
};

const tickPoll = () => {
  now.value = Date.now();
  const isHidden = typeof document !== 'undefined' && document.hidden;
  if (!visible.value || tab.value !== 'checkout' || isHidden || !started.value) return;
  if (detailLoading.value || pollPaused.value || !shouldAutoPoll(started.value)) return;
  if (autoPollCount.value >= MAX_AUTO_POLLS) {
    pollPaused.value = true;
    return;
  }
  autoPollCount.value += 1;
  if (autoPollCount.value >= MAX_AUTO_POLLS) {
    pollPaused.value = true;
  }
  void refreshDetail(true);
};

usePaymentRealtimeSync({
  bizType: 'RECHARGE',
  bizId: () => detailId.value || started.value?.order.id || '',
  tenantId: () => getAuthSession()?.tenantId ?? '',
  active: () =>
    Boolean(visible.value && tab.value === 'checkout' && (detailId.value || started.value?.order.id)),
  shouldPoll: () => Boolean(started.value && shouldAutoPoll(started.value) && !pollPaused.value),
  isLoading: () => detailLoading.value,
  onRefresh: () => refreshDetail(true),
  onPoll: tickPoll,
  fallbackIntervalMs: PAYMENT_FALLBACK_POLL_INTERVAL_MS,
});

const openDetail = (id: string, updateRoute = true) => {
  if (!POSITIVE_INT_PATTERN.test(id)) return;
  if (detailId.value !== id) {
    requestSequence += 1;
    started.value = undefined;
    detailLoading.value = false;
    refundDialogOpen.value = false;
    refundTargetOrder.value = undefined;
    refundError.value = '';
    cancellingRefundId.value = '';
    resetPollingState();
  }
  detailId.value = id;
  tab.value = 'checkout';
  if (updateRoute) emit('selectOrder', id);
  void refreshDetail();
};

const reset = () => {
  requestSequence += 1;
  detailId.value = '';
  detailLoading.value = false;
  started.value = undefined;
  error.value = '';
  activeReserveConflict.value = false;
  refundDialogOpen.value = false;
  refundTargetOrder.value = undefined;
  refundError.value = '';
  selectedKey.value = '';
  customYuanInput.value = '';
  method.value = undefined;
  clearPromo();
  resetPollingState();
  emit('selectOrder', '');
  if (!pending.value) void loadOptions();
};

const finishAttempt = (generation: string) => {
  pending.value = undefined;
  pendingMeta.value = undefined;
  try {
    sessionStorage.removeItem(storageKey(generation));
  } catch {
    // 已确定的请求即使仍留在存储中，也只会重读原单。
  }
};

const discardPending = () => {
  if (submitting.value) return;
  const generation = getAuthSession()?.generation;
  if (generation) {
    finishAttempt(generation);
  } else {
    pending.value = undefined;
    pendingMeta.value = undefined;
  }
  error.value = '';
  activeReserveConflict.value = false;
  selectedKey.value = '';
  customYuanInput.value = '';
  method.value = undefined;
  clearPromo();
  void loadOptions();
};

const cancelOrder = async (order: RechargeOrder) => {
  const generation = getAuthSession()?.generation;
  if (!generation || !canCancelOrder(order) || cancellingOrderId.value || submitting.value) {
    return;
  }
  const hadPromo = hasPromoApplied(order);
  const confirmed = await confirmAction({
    title: t('commerce.common.confirmAction'),
    message: t(
      hadPromo
        ? 'commerce.promo.checkout.confirmCancelOrderWithPromo'
        : 'commerce.promo.checkout.confirmCancelOrder'
    ),
    type: 'warning',
    danger: true,
    confirmText: t(
      hadPromo
        ? 'commerce.promo.checkout.cancelOrderWithPromoAction'
        : 'commerce.promo.checkout.cancelOrderAction'
    ),
    cancelText: t('common.cancel'),
  });
  if (!confirmed || !isSessionCurrent(generation)) return;

  cancellingOrderId.value = order.id;
  error.value = '';
  try {
    const closedOrder = await cancelMyRecharge(order.id);
    if (!isSessionCurrent(generation)) return;
    if (promoReserveConflict.value) promoError.value = '';
    activeReserveConflict.value = false;
    promoReserveConflict.value = false;
    showSuccessMessage(
      t(
        hadPromo
          ? 'commerce.promo.checkout.orderCancelledSuccess'
          : 'commerce.promo.checkout.orderCancelledPlainSuccess'
      )
    );
    if (detailId.value === order.id && started.value) {
      started.value = { order: closedOrder };
      resetPollingState();
    }
    if (tab.value === 'history') {
      await loadHistory();
    }
  } catch (cause) {
    if (!isSessionCurrent(generation)) return;
    if (cause instanceof BladeBusinessError && cause.code === 48205) {
      activeReserveConflict.value = false;
      promoReserveConflict.value = false;
      showInfoMessage(t('commerce.promo.checkout.orderAlreadyPaidNotice'));
      if (detailId.value === order.id) {
        await refreshDetail(false);
      } else {
        openDetail(order.id);
      }
      if (tab.value === 'history') {
        void loadHistory();
      }
    } else if (cause instanceof BladeBusinessError) {
      error.value = cause.message;
      showErrorMessage(error.value);
    } else {
      error.value = t('commerce.promo.checkout.cancelOrderFailed');
      showErrorMessage(error.value);
    }
  } finally {
    if (cancellingOrderId.value === order.id) {
      cancellingOrderId.value = '';
    }
  }
};

const isTerminalSubmitError = (cause: BladeBusinessError) =>
  TERMINAL_BUSINESS_CODES.has(cause.code) ||
  (cause.code >= 400 && cause.code < 500 && cause.code !== 408);

const submit = async (data: CheckoutRechargeInput) => {
  const generation = getAuthSession()?.generation;
  if (!generation || submitting.value) return;
  submitting.value = true;
  error.value = '';
  activeReserveConflict.value = false;
  try {
    const result = await checkoutRecharge(data);
    if (!isSessionCurrent(generation)) return;
    finishAttempt(generation);
    clearPromo();
    resetPollingState();
    detailId.value = result.order.id;
    showCheckout(result);
    emit('selectOrder', result.order.id);
  } catch (cause) {
    if (!isSessionCurrent(generation)) return;
    if (cause instanceof BladeBusinessError && isTerminalSubmitError(cause)) {
      finishAttempt(generation);
      const wasCustom = data.pricing_mode === 'CUSTOM';
      const hadPromo = Boolean(data.promo_code?.trim());
      if (cause.code === 48226) {
        activeReserveConflict.value = true;
        clearPromo({
          keepInput: hadPromo,
          keepExpanded: hadPromo,
          errorText: hadPromo ? t('commerce.promo.checkout.activeReserveConflict') : '',
          reserveConflict: hadPromo,
        });
        if (!options.value) await loadOptions();
        error.value = t('commerce.promo.checkout.activeReserveConflict');
        notifyAction({
          key: 'commerce-recharge-reserve-conflict',
          type: 'warning',
          title: t('commerce.recharge.title'),
          message: error.value,
          duration: 0,
          actions: [
            {
              label: t('commerce.promo.checkout.goToHistoryAction'),
              onClick: () => goToHistory(),
            },
          ],
        });
      } else if (cause.code === 48206 && hadPromo) {
        suppressPromoWatch = true;
        try {
          if (wasCustom) {
            if (!customYuanInput.value.trim() && data.amount_fen) {
              customYuanInput.value = fenToYuanInput(data.amount_fen);
            }
            selectedKey.value = CUSTOM_SELECTION_ID;
          } else if (data.package_id) {
            selectedKey.value = data.package_id;
          }
          if (isValidMethod(data.method)) {
            method.value = data.method;
          }
          const loaded = await loadOptions({
            preserveCustom: wasCustom,
            autoSelectOffer: false,
          });
          const codeToRetry = data.promo_code?.trim() ?? '';
          promoInput.value = codeToRetry;
          promoExpanded.value = Boolean(codeToRetry);
          if (loaded && options.value?.promo_enabled && codeToRetry && baseSelection.value) {
            await runPromoPreview(codeToRetry, 'recalc');
          } else {
            clearPromo({
              keepInput: Boolean(codeToRetry),
              keepExpanded: Boolean(codeToRetry),
            });
          }
          if (loaded) {
            error.value = t('commerce.promo.checkout.quoteChangedPromo');
            showWarningMessage(error.value);
          }
        } finally {
          suppressPromoWatch = false;
        }
      } else if (PROMO_BUSINESS_CODES.has(cause.code)) {
        clearPromo({
          keepInput: cause.code !== 48222 && hadPromo,
          keepExpanded: cause.code !== 48222 && hadPromo,
          errorText: cause.code !== 48222 ? cause.message : '',
        });
        if (cause.code === 48222 || !options.value) {
          await loadOptions();
        }
        error.value = cause.message;
        showErrorMessage(error.value);
      } else if (cause.code === 48206 || cause.code === 48221 || cause.code === 48205) {
        if (wasCustom && cause.code === 48206) {
          if (!customYuanInput.value.trim() && data.amount_fen) {
            customYuanInput.value = fenToYuanInput(data.amount_fen);
          }
          selectedKey.value = CUSTOM_SELECTION_ID;
          const loaded = await loadOptions({ preserveCustom: true });
          if (loaded) {
            error.value = t('commerce.recharge.quoteChangedCustom');
            showWarningMessage(error.value);
          }
        } else {
          selectedKey.value = '';
          const loaded = await loadOptions({ autoSelectOffer: cause.code !== 48206 });
          if (loaded) {
            error.value =
              cause.code === 48206
                ? wasCustom
                  ? t('commerce.recharge.quoteChangedCustom')
                  : t('commerce.recharge.quoteChanged')
                : cause.message;
            if (cause.code === 48206) {
              showWarningMessage(error.value);
            } else {
              showErrorMessage(error.value);
            }
          }
        }
      } else {
        if (!options.value) await loadOptions();
        error.value = cause.message;
        showErrorMessage(error.value);
      }
    } else {
      error.value = t('commerce.recharge.unconfirmed');
      showWarningMessage(error.value);
    }
  } finally {
    submitting.value = false;
  }
};

const confirm = () => {
  const generation = getAuthSession()?.generation;
  if (!generation || !canSubmit.value || !method.value) return;
  try {
    const preview = activePromoPreview.value;
    let data: CheckoutRechargeInput;
    let meta: PendingRechargeMeta;
    if (isCustomMode.value) {
      const policy = options.value?.custom_policy;
      const quote = customQuote.value;
      if (!policy || !quote.valid) return;
      data = {
        pricing_mode: 'CUSTOM',
        amount_fen: quote.amountFen,
        policy_revision: policy.revision,
        expected_points: preview ? preview.final_points : quote.totalPoints,
        ...(preview
          ? {
              promo_code: preview.display_code,
              expected_amount_fen: preview.payable_amount_fen,
            }
          : {}),
        method: method.value,
        terminal: optionsTerminal.value,
        request_id: crypto.randomUUID(),
      };
      meta = {
        pricing_mode: 'CUSTOM',
        package_name: t('commerce.recharge.customOrderLabel'),
        amount_fen: preview ? preview.payable_amount_fen : quote.amountFen,
        original_amount_fen: preview ? preview.original_amount_fen : quote.amountFen,
        discount_amount_fen: preview ? preview.discount_amount_fen : '0',
        points: preview ? preview.final_points : quote.totalPoints,
        bonus_points: preview ? preview.tier_bonus_points : quote.bonusPoints,
        promo_bonus_points: preview ? preview.promo_bonus_points : '0',
        promo_code: preview ? preview.display_code : '',
      };
    } else {
      const pkg = selectedPackage.value;
      if (!pkg) return;
      data = {
        pricing_mode: 'PACKAGE',
        package_id: pkg.id,
        package_revision: pkg.revision,
        ...(preview
          ? {
              promo_code: preview.display_code,
              expected_amount_fen: preview.payable_amount_fen,
              expected_points: preview.final_points,
            }
          : {}),
        method: method.value,
        terminal: optionsTerminal.value,
        request_id: crypto.randomUUID(),
      };
      meta = {
        pricing_mode: 'PACKAGE',
        package_name: pkg.name,
        amount_fen: preview ? preview.payable_amount_fen : pkg.amount_fen,
        original_amount_fen: preview ? preview.original_amount_fen : pkg.amount_fen,
        discount_amount_fen: preview ? preview.discount_amount_fen : '0',
        points: preview ? preview.final_points : pkg.points,
        bonus_points: '0',
        promo_bonus_points: preview ? preview.promo_bonus_points : '0',
        promo_code: preview ? preview.display_code : '',
      };
    }
    const stored: StoredPendingRecharge = { ...data, meta };
    sessionStorage.setItem(storageKey(generation), JSON.stringify(stored));
    pending.value = data;
    pendingMeta.value = meta;
    void submit(data);
  } catch {
    error.value = t('commerce.shop.sessionStorageError');
    showErrorMessage(error.value);
  }
};

const goToPayment = () => {
  if (redirect.value) window.location.assign(redirect.value);
};

const refundDialogOpen = ref(false);
const refundTargetOrder = ref<RechargeOrder>();
const refundFormRef = ref<InstanceType<typeof RechargeRefundDrawer>>();
const refundSubmitting = ref(false);
const refundError = ref('');
const refundDraft = ref<ApplyMyRefundInput>({ recharge_id: '', request_id: '', reason: '' });
const cancellingRefund = ref(false);
const cancellingRefundId = ref('');

const dialogDirty = computed(() => {
  if (tab.value !== 'checkout') return false;
  if (!detailId.value && !pending.value) {
    return Boolean(
      (isCustomMode.value && customYuanInput.value.trim()) ||
        promoInput.value.trim() ||
        appliedPromoCode.value
    );
  }
  return Boolean(
    detailId.value &&
      started.value &&
      !isCredited.value &&
      !isExpired.value &&
      isUnpaidOrder(started.value.order)
  );
});

const refundStorageKey = (generation: string, rechargeId: string) =>
  `commerce:user-refund:${generation}:${rechargeId}`;

const clearRefundStorage = (generation: string, rechargeId: string) => {
  try {
    sessionStorage.removeItem(refundStorageKey(generation, rechargeId));
  } catch {
    // 忽略会话存储清理异常。
  }
};

const isDeterministicRefundFailure = (cause: object) =>
  cause instanceof BladeBusinessError &&
  !(cause.code >= 500 && cause.code < 600) &&
  cause.code !== 408 &&
  cause.code !== 48201 &&
  cause.code !== 48303;

const openRefundDialog = (order: RechargeOrder) => {
  if (!order.user_refundable || refundSubmitting.value) return;
  const generation = getAuthSession()?.generation;
  if (!generation) return;
  refundTargetOrder.value = order;
  refundError.value = '';
  refundDraft.value = { recharge_id: order.id, request_id: '', reason: '' };
  try {
    const raw = sessionStorage.getItem(refundStorageKey(generation, order.id));
    if (raw) {
      const saved: ApplyMyRefundInput = JSON.parse(raw);
      if (
        saved &&
        typeof saved === 'object' &&
        saved.recharge_id === order.id &&
        typeof saved.request_id === 'string' &&
        REQUEST_ID_PATTERN.test(saved.request_id) &&
        typeof saved.reason === 'string' &&
        saved.reason.trim().length > 0 &&
        Array.from(saved.reason.trim()).length <= 500
      ) {
        refundDraft.value = {
          recharge_id: order.id,
          request_id: saved.request_id,
          reason: saved.reason.trim(),
        };
        refundError.value = t('commerce.recharge.unconfirmed');
        showWarningMessage(refundError.value);
      }
    }
  } catch {
    refundError.value = t('commerce.shop.sessionStorageError');
    showErrorMessage(refundError.value);
  }
  refundDialogOpen.value = true;
  void nextTick(() => refundFormRef.value?.clearValidate());
};

const discardPendingRefund = () => {
  if (refundSubmitting.value) return;
  const generation = getAuthSession()?.generation;
  if (generation && refundDraft.value.recharge_id) {
    clearRefundStorage(generation, refundDraft.value.recharge_id);
  }
  refundDraft.value = {
    recharge_id: refundDraft.value.recharge_id,
    request_id: '',
    reason: '',
  };
  refundError.value = '';
  void nextTick(() => refundFormRef.value?.clearValidate());
};

const submitUserRefund = async () => {
  const generation = getAuthSession()?.generation;
  if (!generation || refundSubmitting.value || !refundDraft.value.recharge_id) return;
  if (refundFormRef.value) {
    const valid = await refundFormRef.value.validate().catch(() => false);
    if (!valid || !isSessionCurrent(generation)) return;
  }
  const trimmedReason = refundDraft.value.reason.trim();
  const reasonLength = Array.from(trimmedReason).length;
  if (!trimmedReason || reasonLength > 500) {
    refundError.value = t(
      reasonLength > 500
        ? 'commerce.recharge.userRefund.reasonPlaceholder'
        : 'commerce.recharge.userRefund.reasonRequired'
    );
    showErrorMessage(refundError.value);
    return;
  }
  refundSubmitting.value = true;
  refundError.value = '';
  const payload: ApplyMyRefundInput = {
    recharge_id: refundDraft.value.recharge_id,
    request_id: refundDraft.value.request_id || crypto.randomUUID(),
    reason: trimmedReason,
  };
  const key = refundStorageKey(generation, payload.recharge_id);
  try {
    try {
      sessionStorage.setItem(key, JSON.stringify(payload));
      refundDraft.value = payload;
    } catch {
      refundError.value = t('commerce.shop.sessionStorageError');
      showErrorMessage(refundError.value);
      return;
    }
    await applyMyRefund(payload);
    if (!isSessionCurrent(generation)) return;
    clearRefundStorage(generation, payload.recharge_id);
    refundDraft.value = { recharge_id: '', request_id: '', reason: '' };
    refundTargetOrder.value = undefined;
    refundDialogOpen.value = false;
    showSuccessMessage(t('commerce.recharge.userRefund.submitSuccess'));
    emit('refundUpdated');
    if (detailId.value === payload.recharge_id) {
      await refreshDetail();
    } else if (tab.value === 'history') {
      openDetail(payload.recharge_id);
      void loadHistory();
    }
  } catch (cause) {
    if (!isSessionCurrent(generation)) return;
    if (isDeterministicRefundFailure(cause as object)) {
      clearRefundStorage(generation, payload.recharge_id);
      refundDraft.value = { ...refundDraft.value, request_id: '' };
      refundError.value = (cause as BladeBusinessError).message;
      showErrorMessage(refundError.value);
      if (detailId.value === payload.recharge_id) {
        void refreshDetail();
      } else if (tab.value === 'history') {
        void loadHistory();
      }
    } else {
      refundError.value = t('commerce.recharge.unconfirmed');
      showErrorMessage(refundError.value);
    }
  } finally {
    refundSubmitting.value = false;
  }
};

const cancelRefund = async (order: RechargeOrder) => {
  const generation = getAuthSession()?.generation;
  const ticket = order.user_refund_ticket;
  if (!generation || cancellingRefund.value || !ticket || ticket.state !== 'PENDING_REVIEW') {
    return;
  }
  const confirmed = await confirmAction({
    title: t('commerce.recharge.userRefund.cancelConfirmTitle'),
    message: t('commerce.recharge.userRefund.cancelConfirmMessage'),
    type: 'warning',
    confirmText: t('common.confirm'),
    cancelText: t('common.cancel'),
  });
  if (!confirmed || !isSessionCurrent(generation)) return;
  cancellingRefund.value = true;
  cancellingRefundId.value = ticket.id;
  error.value = '';
  try {
    await cancelMyRefund({ id: ticket.id, revision: ticket.revision });
    if (!isSessionCurrent(generation)) return;
    clearRefundStorage(generation, order.id);
    showSuccessMessage(t('commerce.recharge.userRefund.cancelSuccess'));
    emit('refundUpdated');
    if (detailId.value === order.id) {
      await refreshDetail();
    } else if (tab.value === 'history') {
      await loadHistory();
    }
  } catch (cause) {
    if (!isSessionCurrent(generation)) return;
    if (cause instanceof BladeBusinessError && (cause.code === 48205 || cause.code === 48232)) {
      showWarningMessage(cause.message || t('commerce.recharge.review.conflictRefreshed'));
      emit('refundUpdated');
      if (detailId.value === order.id) {
        await refreshDetail();
      } else if (tab.value === 'history') {
        await loadHistory();
      }
    } else {
      showErrorMessage(
        cause instanceof BladeBusinessError ? cause.message : t('commerce.recharge.unconfirmed')
      );
    }
  } finally {
    cancellingRefund.value = false;
    cancellingRefundId.value = '';
  }
};

watch(needsCountdown, active => {
  if (active) startCountdownTimer();
  else stopCountdownTimer();
});

watch(
  () => props.initialId,
  id => {
    if (visible.value && id && (id !== detailId.value || tab.value !== 'checkout')) {
      openDetail(id, false);
    }
  }
);

watch(
  visible,
  open => {
    if (!open) {
      stopCountdownTimer();
      cancelPendingPromoRequest();
      refundDialogOpen.value = false;
      refundTargetOrder.value = undefined;
      refundError.value = '';
      return;
    }
    now.value = Date.now();
    readPending();
    if (props.initialId) {
      openDetail(props.initialId, false);
    } else {
      reset();
      tab.value = 'checkout';
    }
  },
  { immediate: true }
);

watch(promoSelectionKey, () => {
  if (suppressPromoWatch) return;
  if (!promoEnabled.value) {
    if (appliedPromoCode.value || promoPreview.value || promoInput.value || promoError.value) {
      clearPromo();
    }
    return;
  }
  if (!visible.value || tab.value !== 'checkout' || detailId.value || pending.value) return;
  if (!appliedPromoCode.value) return;
  if (promoPreview.value && promoPreviewKey.value === promoSelectionKey.value) return;
  if (!baseSelection.value) {
    cancelPendingPromoRequest();
    promoPreview.value = undefined;
    promoPreviewKey.value = '';
    promoLoading.value = false;
    promoError.value = '';
    promoReserveConflict.value = false;
    return;
  }
  schedulePromoRecalc(isCustomMode.value ? PROMO_DEBOUNCE_MS : 0);
});

watch(tab, value => {
  if (value === 'history') {
    cancelPendingPromoRequest();
    if (promoLoading.value) {
      promoLoading.value = false;
    }
    if (visible.value) void loadHistory();
    return;
  }
  if (
    visible.value &&
    !detailId.value &&
    !pending.value &&
    appliedPromoCode.value &&
    promoEnabled.value &&
    baseSelection.value
  ) {
    schedulePromoRecalc(0);
  }
});

onActivated(() => {
  if (needsCountdown.value) startCountdownTimer();
});

onDeactivated(() => {
  stopCountdownTimer();
});

onUnmounted(() => {
  stopCountdownTimer();
  cancelPendingPromoRequest();
  requestSequence += 1;
  promoPreviewSeq += 1;
});
</script>

<style scoped lang="scss">
@use '@/views/commerce/styles/pay-tokens';

.recharge-dialog {
  display: grid;
  gap: var(--saber-space-4);
}

.recharge-tabs {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--saber-space-1);
  padding: var(--saber-space-1);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
}

.recharge-tabs__item {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--saber-space-2);
  min-height: var(--saber-control-height);
  padding: var(--saber-space-2) var(--saber-space-3);
  border: 1px solid transparent;
  border-radius: var(--saber-radius-control);
  background: transparent;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  font-weight: 500;
  cursor: pointer;
  transition:
    background-color var(--saber-motion-fast),
    color var(--saber-motion-fast),
    border-color var(--saber-motion-fast),
    box-shadow var(--saber-motion-fast);
}

.recharge-tabs__item:hover:not(:disabled) {
  color: var(--saber-text-primary);
}

.recharge-tabs__item:focus-visible {
  outline: none;
  box-shadow: var(--saber-focus-ring);
}

.recharge-tabs__item:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.recharge-tabs__item--active {
  border-color: var(--saber-border);
  background: var(--saber-surface);
  color: var(--saber-text-primary);
  font-weight: 600;
  box-shadow: var(--saber-shadow);
}

.recharge-tabs__icon {
  font-size: var(--saber-font-size-base);
}

.recharge-dialog__content {
  display: grid;
  gap: var(--saber-space-5);
}

.balance-hero {
  display: grid;
  gap: var(--saber-space-2);
  padding: var(--saber-space-4) var(--saber-space-5);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-pay-hero-bg);
}

.balance-hero__top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.balance-hero__label {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  font-weight: 500;
}

.balance-hero__rate {
  padding: var(--saber-space-1) var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-round);
  background: var(--saber-surface);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.balance-hero__main {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--saber-space-3);
}

.balance-hero__value-group {
  display: inline-flex;
  align-items: baseline;
  gap: var(--saber-space-2);
  min-width: 0;
}

.balance-hero__balance {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-3xl);
  font-weight: 700;
  line-height: var(--saber-line-height-tight);
  overflow-wrap: anywhere;
}

.balance-hero__unit {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
}

.balance-hero__delta {
  display: inline-flex;
  align-items: center;
  padding: var(--saber-space-1) var(--saber-space-3);
  border-radius: var(--saber-radius-round);
  background: var(--saber-pay-success-soft);
  color: var(--saber-delta-positive);
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.balance-hero__disclaimer {
  margin: 0;
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
}

.field-inline {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.promo-strike {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  text-decoration: line-through;
}

.recharge-dialog__footer-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: var(--saber-space-2);
  max-width: 100%;
}

.recharge-dialog__footer-actions .el-button + .el-button {
  margin-left: 0;
}

@media (max-width: 640px) {
  .balance-hero {
    padding: var(--saber-space-3) var(--saber-space-4);
  }

  .balance-hero__balance {
    font-size: var(--saber-font-size-2xl);
  }
}
</style>
