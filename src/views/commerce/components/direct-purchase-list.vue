<template>
  <section v-if="targetId && (focusedLoading || focusedFailed || focusedCheckout)" class="direct-spotlight">
    <el-skeleton v-if="focusedLoading && !focusedCheckout" :rows="3" animated />
    <el-result
      v-else-if="focusedFailed && !focusedCheckout"
      status="warning"
      :title="t('commerce.recharge.detailFailed')"
    >
      <template #extra>
        <el-button type="primary" size="small" @click="loadTargetDetail(targetId)">
          {{ t('common.reload') }}
        </el-button>
        <el-button size="small" @click="dismissTarget">
          {{ t('commerce.orders.close') }}
        </el-button>
      </template>
    </el-result>
    <template v-else-if="focusedCheckout">
      <div class="direct-spotlight__head">
        <div class="direct-spotlight__title-group">
          <strong class="direct-spotlight__title">
            {{ focusedCheckout.intent.product_name }} · {{ focusedCheckout.intent.sku_name }}
          </strong>
          <status-tag
            v-if="focusedCheckout.intent.delivery_type"
            variant="category"
            :label="deliveryTypeMeta(focusedCheckout.intent.delivery_type).label"
          />
          <span class="qty-pill saber-mono">× {{ focusedCheckout.intent.quantity }}</span>
          <status-tag
            :type="directPurchaseStateMeta(focusedCheckout.intent.intent_state).tagType"
            :label="directPurchaseStateMeta(focusedCheckout.intent.intent_state).label"
          />
        </div>
        <el-button link :icon="Close" :aria-label="t('commerce.orders.close')" @click="dismissTarget" />
      </div>

      <detail-section variant="plain" :columns="3" :divided="false">
        <field-value
          :label="t('commerce.orders.directPurchaseIdLabel')"
          :value="focusedCheckout.intent.id"
          mono
          copyable
        />
        <field-value
          :label="t('commerce.orders.paidPoints')"
          :value="formatBalanceMoney(focusedCheckout.intent.total_points)"
          mono
        />
        <field-value
          :label="t('commerce.directPay.list.colComposition')"
          :value="formatComposition(focusedCheckout.intent)"
          mono
        />
      </detail-section>

      <inline-hint
        v-if="focusedCheckout.intent.intent_state === 'FALLBACK_CREDITED'"
        tone="warning"
        class="direct-spotlight__fallback"
        :text="
          t('commerce.directPay.list.fallbackAlert', {
            reason: directPurchaseFallbackReasonText(focusedCheckout.intent.fallback_reason),
            amount: formatBalanceMoney(
              focusedCheckout.intent.cash_amount_fen || focusedCheckout.intent.cash_points
            ),
          })
        "
      />

      <div class="direct-spotlight__actions">
        <el-button
          v-if="canContinuePayIntent(focusedCheckout.intent)"
          type="primary"
          size="small"
          @click="openCashierModal(focusedCheckout.intent.id)"
        >
          {{ t('commerce.directPay.list.continuePay') }}
        </el-button>
        <el-button
          v-if="canCancelDirectPurchase(focusedCheckout.intent)"
          type="warning"
          plain
          size="small"
          :loading="cancellingId === focusedCheckout.intent.id"
          @click="cancelDirectOrder(focusedCheckout.intent)"
        >
          {{ t('commerce.directPay.list.cancelOrder') }}
        </el-button>
        <el-button
          v-if="focusedCheckout.intent.intent_state === 'PAID_PENDING_FULFILL'"
          type="primary"
          size="small"
          @click="openCashierModal(focusedCheckout.intent.id)"
        >
          {{ t('commerce.orders.refreshStatusShort') }}
        </el-button>
        <el-button
          v-if="focusedCheckout.intent.intent_state === 'COMPLETED' && focusedCheckout.intent.order_id"
          type="primary"
          size="small"
          @click="openOrderDetail(focusedCheckout.intent.order_id)"
        >
          {{ t('commerce.directPay.list.viewOrder') }}
        </el-button>
        <template v-if="focusedCheckout.intent.intent_state === 'FALLBACK_CREDITED'">
          <el-button v-if="canViewShop" type="primary" size="small" @click="goTo('/commerce/shop')">
            {{ t('commerce.directPay.list.shopAgain') }}
          </el-button>
          <el-button
            v-if="canCancelIntentRefund(focusedCheckout.intent)"
            type="warning"
            plain
            size="small"
            :loading="cancellingRefundId === focusedCheckout.intent.refund_ticket?.id"
            @click="cancelRefundTicket(focusedCheckout.intent)"
          >
            {{ t('commerce.directPay.list.cancelRefund') }}
          </el-button>
          <el-button
            v-else-if="canRequestDirectPurchaseRefund(focusedCheckout.intent)"
            plain
            size="small"
            @click="openRefundDrawer(focusedCheckout.intent)"
          >
            {{ t('commerce.directPay.list.applyRefund') }}
          </el-button>
          <el-button v-if="canViewBalance" link type="primary" size="small" @click="goTo('/commerce/my-assets')">
            {{ t('commerce.directPay.list.goToBalance') }}
          </el-button>
        </template>
      </div>
    </template>
  </section>

  <list-panel title="" :failed="failed" :loading="loading" @retry="load">
    <div class="direct-filters">
      <div
        class="direct-state-pills"
        role="group"
        :aria-label="t('commerce.directPay.list.tabLabel')"
      >
        <el-button
          v-for="item in stateFilterOptions"
          :key="item.value || 'ALL'"
          size="small"
          round
          :type="stateFilter === item.value ? 'primary' : 'default'"
          :plain="stateFilter !== item.value"
          :disabled="loading"
          @click="selectStateFilter(item.value)"
        >
          {{ item.label }}
        </el-button>
      </div>
      <span class="direct-filters__count saber-mono">
        {{ t('commerce.orders.totalCountSummary', { count: page.total }) }}
      </span>
    </div>

    <div class="direct-table-desktop">
      <el-table
        v-loading="loading"
        :data="data"
        row-key="id"
        highlight-current-row
        :current-row-key="targetId || undefined"
      >
        <el-table-column :label="t('commerce.directPay.list.colProduct')" min-width="235">
          <template #default="{ row }">
            <div class="direct-product-cell">
              <div class="direct-product-cell__title">
                <span class="direct-product-cell__name">{{ row.product_name }}</span>
                <span class="qty-pill saber-mono">× {{ row.quantity }}</span>
              </div>
              <div class="direct-product-cell__meta">
                <status-tag
                  v-if="row.delivery_type"
                  variant="category"
                  :label="deliveryTypeMeta(row.delivery_type).label"
                />
                <span>{{ row.sku_name }}</span>
              </div>
              <div class="direct-product-cell__id saber-mono">
                {{ row.id }}
              </div>
            </div>
          </template>
        </el-table-column>

        <el-table-column :label="t('commerce.directPay.list.colComposition')" min-width="215">
          <template #default="{ row }">
            <div class="direct-composition-cell">
              <span class="direct-composition-cell__total saber-mono">
                {{ formatBalanceMoney(row.total_points) }}
              </span>
              <span class="direct-composition-cell__detail saber-mono">
                {{ formatComposition(row as DirectPurchase) }}
              </span>
            </div>
          </template>
        </el-table-column>

        <el-table-column :label="t('commerce.directPay.list.colState')" min-width="265">
          <template #default="{ row }">
            <div class="direct-state-cell">
              <div class="direct-state-cell__tags">
                <status-tag
                  :type="directPurchaseStateMeta(row.intent_state).tagType"
                  :label="directPurchaseStateMeta(row.intent_state).label"
                />
                <el-tag
                  v-if="row.intent_state === 'UNPAID' && isIntentExpired(row as DirectPurchase)"
                  type="info"
                  size="small"
                  effect="plain"
                >
                  {{ t('commerce.recharge.expired') }}
                </el-tag>
                <status-tag
                  v-if="row.refund_ticket"
                  :type="refundTicketTagType(row.refund_ticket.state)"
                  :label="
                    t('commerce.directPay.list.refundTicketStatus', {
                      status: refundTicketStatusLabel(row.refund_ticket.state),
                    })
                  "
                />
              </div>

              <p
                v-if="row.intent_state === 'FALLBACK_CREDITED'"
                class="direct-state-cell__fallback"
              >
                {{
                  t('commerce.directPay.list.fallbackAlert', {
                    reason: directPurchaseFallbackReasonText(row.fallback_reason),
                    amount: formatBalanceMoney(row.cash_amount_fen || row.cash_points),
                  })
                }}
              </p>

              <p
                v-if="
                  row.intent_state === 'FALLBACK_CREDITED' &&
                  !row.user_refundable &&
                  row.user_refund_disabled_reason &&
                  !(row.user_refund_disabled_reason === 'ACTIVE_REFUND_EXISTS' && row.refund_ticket)
                "
                class="direct-state-cell__hint"
              >
                {{ t(getUserRefundDisabledReasonKey(row.user_refund_disabled_reason)) }}
              </p>

              <p
                v-if="row.refund_ticket?.state === 'REJECTED' && row.refund_ticket.review_note"
                class="direct-state-cell__reject"
              >
                {{ t('commerce.recharge.userRefund.reviewNoteLabel') }}：{{
                  row.refund_ticket.review_note
                }}
              </p>
            </div>
          </template>
        </el-table-column>

        <el-table-column :label="t('commerce.directPay.list.colTime')" min-width="190">
          <template #default="{ row }">
            <div class="direct-time-cell saber-mono">
              <span>{{ formatDateTime(row.created_at) }}</span>
              <span
                v-if="row.intent_state === 'UNPAID' && row.expires_at"
                class="direct-time-cell__expires"
              >
                {{ t('commerce.directPay.list.expiresAtLabel', { time: formatDateTime(row.expires_at) }) }}
              </span>
            </div>
          </template>
        </el-table-column>

        <el-table-column :label="t('common.actions')" width="104" fixed="right" align="center">
          <template #default="{ row }">
            <row-actions
              :show-edit="false"
              :show-delete="false"
              :actions="buildRowActions(row as DirectPurchase)"
              @action="key => handleRowAction(key, row as DirectPurchase)"
            />
          </template>
        </el-table-column>

        <template #empty>
          <el-empty
            :description="
              stateFilter === 'UNPAID'
                ? t('commerce.directPay.list.emptyUnpaid')
                : t('commerce.directPay.list.emptyList')
            "
          >
            <el-button v-if="stateFilter" @click="selectStateFilter('')">
              {{ t('commerce.directPay.list.allStates') }}
            </el-button>
          </el-empty>
        </template>
      </el-table>
    </div>

    <div v-loading="loading" class="direct-mobile-cards">
      <template v-if="data.length">
        <article
          v-for="row in data"
          :key="`direct-card-${row.id}`"
          class="direct-mobile-card"
          :class="{ 'direct-mobile-card--focused': targetId === row.id }"
        >
          <div class="direct-mobile-card__top">
            <span class="direct-product-cell__id saber-mono">{{ row.id }}</span>
            <status-tag
              :type="directPurchaseStateMeta(row.intent_state).tagType"
              :label="directPurchaseStateMeta(row.intent_state).label"
            />
          </div>

          <div class="direct-mobile-card__body">
            <div class="direct-product-cell__title">
              <strong class="direct-product-cell__name">{{ row.product_name }}</strong>
              <span class="qty-pill saber-mono">× {{ row.quantity }}</span>
            </div>
            <div class="direct-product-cell__meta">
              <status-tag
                v-if="row.delivery_type"
                variant="category"
                :label="deliveryTypeMeta(row.delivery_type).label"
              />
              <span>{{ row.sku_name }}</span>
            </div>
          </div>

          <p v-if="row.intent_state === 'FALLBACK_CREDITED'" class="direct-state-cell__fallback">
            {{
              t('commerce.directPay.list.fallbackAlert', {
                reason: directPurchaseFallbackReasonText(row.fallback_reason),
                amount: formatBalanceMoney(row.cash_amount_fen || row.cash_points),
              })
            }}
          </p>

          <div class="direct-mobile-card__footer">
            <div class="direct-composition-cell">
              <span class="direct-composition-cell__total saber-mono">
                {{ formatBalanceMoney(row.total_points) }}
              </span>
              <span class="direct-composition-cell__detail saber-mono">
                {{ formatComposition(row) }}
              </span>
              <span class="direct-time-cell__expires saber-mono">
                {{ formatDateTime(row.created_at) }}
              </span>
            </div>
            <div class="direct-mobile-card__actions">
              <el-button
                v-for="(action, actionIndex) in buildRowActions(row)"
                :key="action.key"
                :type="action.danger ? 'danger' : actionIndex === 0 ? 'primary' : 'default'"
                :plain="actionIndex !== 0 || Boolean(action.danger)"
                size="small"
                :loading="action.loading"
                @click="handleRowAction(action.key, row)"
              >
                {{ action.label }}
              </el-button>
            </div>
          </div>
        </article>
      </template>

      <el-empty
        v-else-if="!loading"
        :description="
          stateFilter === 'UNPAID'
            ? t('commerce.directPay.list.emptyUnpaid')
            : t('commerce.directPay.list.emptyList')
        "
      >
        <el-button v-if="stateFilter" @click="selectStateFilter('')">
          {{ t('commerce.directPay.list.allStates') }}
        </el-button>
      </el-empty>
    </div>

    <template v-if="page.total > page.pageSize || page.currentPage > 1" #footer>
      <list-pagination
        :current-page="page.currentPage"
        :page-size="page.pageSize"
        :total="page.total"
        @change="paginate"
      />
    </template>
  </list-panel>

  <app-dialog
    v-model="cashierOpen"
    size="md"
    :title="t('commerce.directPay.checkout.cashierTitle')"
    :subtitle="
      cashierIntentId
        ? t('commerce.directPay.checkout.cashierSubtitle', { id: cashierIntentId })
        : undefined
    "
    :loading="cashierLoading && !cashierCheckout"
    :failed="cashierFailed"
    :submitting="Boolean(cancellingId)"
    @retry="refreshCashier(false)"
    @close="handleCashierClosed"
  >
    <recharge-cashier-panel
      v-if="cashierCheckout"
      mode="direct"
      :direct-checkout="cashierCheckout"
      :has-qr="Boolean(cashierQr)"
      :qr-value="cashierUsableInstruction?.kind === 'QR' ? cashierUsableInstruction.value : ''"
      :redirect-url="cashierRedirect"
      :qr-unavailable="cashierQrUnavailable"
      :is-expired="cashierExpired"
      :poll-failed="pollFailed"
      :poll-paused="pollPaused"
      :auto-polling="shouldPollCashier"
      :formatted-countdown="formattedCashierCountdown"
      :can-cancel-order="canCancelDirectPurchase(cashierCheckout.intent) && !cashierExpired"
      :cancelling-order="cancellingId === cashierCheckout.intent.id"
      :submitting="false"
      :status-type="directPurchaseStateMeta(cashierCheckout.intent.intent_state).tagType || 'info'"
      :status-label="directPurchaseStateMeta(cashierCheckout.intent.intent_state).label"
      @open-cashier="openCashierRedirect"
      @cancel-direct-purchase="cancelDirectOrder"
      @refresh-status="refreshCashier(false)"
      @view-direct-records="handleViewDirectRecords"
      @reset="cashierOpen = false"
      @copy-order-id="copyId"
    />

    <template #footer="{ close }">
      <el-button
        v-if="cashierCheckout?.intent.intent_state === 'COMPLETED' && cashierCheckout.intent.order_id"
        type="primary"
        @click="openCompletedOrderFromCashier(cashierCheckout.intent.order_id)"
      >
        {{ t('commerce.directPay.list.viewOrder') }}
      </el-button>
      <template v-else-if="cashierCheckout?.intent.intent_state === 'FALLBACK_CREDITED'">
        <el-button
          v-if="canViewShop"
          type="primary"
          @click="goTo('/commerce/shop')"
        >
          {{ t('commerce.directPay.list.shopAgain') }}
        </el-button>
        <el-button
          v-if="canRequestDirectPurchaseRefund(cashierCheckout.intent)"
          plain
          @click="openRefundFromCashier(cashierCheckout.intent)"
        >
          {{ t('commerce.directPay.list.applyRefund') }}
        </el-button>
      </template>
      <el-button @click="close">
        {{ t('commerce.orders.close') }}
      </el-button>
    </template>
  </app-dialog>

  <recharge-refund-drawer
    ref="refundFormRef"
    v-model="refundDrawerOpen"
    :direct-purchase="refundTargetIntent"
    :draft="refundDraft"
    :submitting="refundSubmitting"
    @update:reason="value => (refundDraft.reason = value)"
    @discard="discardPendingRefund"
    @submit="submitUserRefund"
  />

  <order-detail-drawer
    v-model="orderDrawerOpen"
    personal
    :order-id="orderDrawerId"
    :can-deliver="canDeliver"
    :can-view-subscriptions="canViewSubscriptions"
    :can-reconcile="false"
    @open-card-use="openCardUseFromDrawer"
  />

  <card-use-dialog
    v-model="cardDialogVisible"
    mode="order-use"
    :order-id="cardDialogOrderId"
    :can-deliver="canDeliver"
    @view-detail="openOrderDetail"
  />
</template>

<script setup lang="ts">
import { computed, nextTick, onActivated, onDeactivated, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { Close } from '@element-plus/icons-vue';
import {
  applyMyRefund,
  cancelMyDirectPurchase,
  cancelMyRefund,
  getMyDirectPurchase,
  listMyDirectPurchases,
  type ApplyMyRefundInput,
  type DirectPurchase,
  type DirectPurchaseCheckout,
  type DirectPurchaseState,
  type RechargeRefundState,
} from '@/api/commerce/payment';
import { BladeBusinessError } from '@/axios';
import AppDialog from '@/components/app-dialog/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import RowActions, { type RowActionItem } from '@/components/row-actions/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { usePagedList } from '@/composables/usePagedList';
import { useMyAssetStore } from '@/store/myAsset';
import { useUserStore } from '@/store/user';
import type { PaginationChange } from '@/types/list';
import { copyText } from '@/utils/clipboard';
import {
  confirmAction,
  showErrorMessage,
  showInfoMessage,
  showSuccessMessage,
  showWarningMessage,
} from '@/utils/feedback';
import { generateQrMatrix } from '@/utils/qrCode';
import { getAuthSession, isSessionCurrent } from '@/utils/session';
import { useCommerceAction } from '../adminSupport';
import {
  getUserRefundDisabledReasonKey,
  rechargeRedirect,
  refundStateTagType,
  sanitizeBuyerRefundState,
} from '../rechargePresentation';
import {
  canCancelDirectPurchase,
  canRequestDirectPurchaseRefund,
  deliveryTypeMeta,
  directPurchaseFallbackReasonText,
  directPurchaseStateMeta,
  formatBalanceMoney,
  formatDateTime,
} from '../selfServicePresentation';
import {
  PAYMENT_FALLBACK_POLL_INTERVAL_MS,
  usePaymentRealtimeSync,
} from '../composables/usePaymentRealtimeSync';
import CardUseDialog from './card-use-dialog.vue';
import OrderDetailDrawer from './order-detail-drawer.vue';
import RechargeCashierPanel from './recharge-cashier-panel.vue';
import RechargeRefundDrawer from './recharge-refund-drawer.vue';

const COUNTDOWN_TICK_MS = 1000;
const MAX_AUTO_POLLS = 300;
const POLL_FAILURE_THRESHOLD = 3;
const POSITIVE_INT_PATTERN = /^[1-9][0-9]{0,18}$/;
const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

const props = withDefaults(
  defineProps<{
    targetId?: string;
  }>(),
  {
    targetId: '',
  }
);

const emit = defineEmits<{
  'update:loading': [loading: boolean];
  'update:unpaidCount': [count: number];
  'clear-target': [];
}>();

const { t } = useI18n();
const router = useRouter();
const user = useUserStore();
const myAssetStore = useMyAssetStore();

const canDeliver = useCommerceAction('me:delivery');
const canViewSubscriptions = computed(() => user.permission?.['vpn:subscription:self'] === true);
const canViewShop = useCommerceAction('shop:view');
const canViewBalance = useCommerceAction('me:assets');

const stateFilter = ref<DirectPurchaseState | ''>('');
const now = ref(Date.now());

const stateFilterOptions = computed<Array<{ value: DirectPurchaseState | ''; label: string }>>(() => [
  { value: '', label: t('commerce.directPay.list.allStates') },
  { value: 'UNPAID', label: t('commerce.directPay.state.UNPAID') },
  { value: 'PAID_PENDING_FULFILL', label: t('commerce.directPay.state.PAID_PENDING_FULFILL') },
  { value: 'COMPLETED', label: t('commerce.directPay.state.COMPLETED') },
  { value: 'FALLBACK_CREDITED', label: t('commerce.directPay.state.FALLBACK_CREDITED') },
  { value: 'CLOSED', label: t('commerce.directPay.state.CLOSED') },
]);

const { data, loading, failed, page, search, load, changePage, changeSize } = usePagedList({
  fetcher: (current, size, query) => listMyDirectPurchases(current, size, query),
  createInitialQuery: () => ({ intent_state: '' as DirectPurchaseState | '' }),
  resolveResponse: result => ({
    records: result.records ?? [],
    total: Number(result.total ?? 0),
  }),
});

const isIntentExpired = (intent: Pick<DirectPurchase, 'intent_state' | 'expires_at'>) => {
  if (intent.intent_state !== 'UNPAID') return false;
  const expiresAt = Date.parse(intent.expires_at);
  return Number.isFinite(expiresAt) && expiresAt <= now.value;
};

const canContinuePayIntent = (intent: DirectPurchase) =>
  intent.intent_state === 'UNPAID' && !isIntentExpired(intent);

const canCancelIntentRefund = (intent: DirectPurchase) =>
  intent.refund_ticket?.state === 'PENDING_REVIEW';

const refreshUnpaidCount = async () => {
  const generation = getAuthSession()?.generation;
  if (!generation) return;
  try {
    const res = await listMyDirectPurchases(1, 50, { intent_state: 'UNPAID' });
    if (!isSessionCurrent(generation)) return;
    const count = (res.records ?? []).filter(item => !isIntentExpired(item)).length;
    emit('update:unpaidCount', count);
  } catch {
    // 计数角标刷新失败不阻断列表展示
  }
};

const selectStateFilter = (state: DirectPurchaseState | '') => {
  stateFilter.value = state;
  return search({ intent_state: state });
};

const paginate = ({ currentPage, pageSize }: PaginationChange) =>
  pageSize === page.value.pageSize ? changePage(currentPage) : changeSize(pageSize);

const hasNonZeroBalance = (raw?: string | null) => {
  if (!raw || !/^-?\d+$/.test(raw.trim())) return false;
  try {
    return BigInt(raw.trim()) > 0n;
  } catch {
    return false;
  }
};

const formatComposition = (row: DirectPurchase) => {
  const method = t(`commerce.payment.channelName.${row.cash_method}`);
  if (row.use_balance && hasNonZeroBalance(row.expected_balance_points)) {
    return t('commerce.directPay.list.mixedBreakdown', {
      balance: formatBalanceMoney(row.expected_balance_points),
      method,
      cash: formatBalanceMoney(row.cash_amount_fen),
    });
  }
  return t('commerce.directPay.list.directBreakdown', {
    method,
    cash: formatBalanceMoney(row.cash_amount_fen),
  });
};

const refundTicketTagType = (state: RechargeRefundState) => {
  const sanitized = sanitizeBuyerRefundState(state) ?? state;
  return refundStateTagType(sanitized);
};

const refundTicketStatusLabel = (state: RechargeRefundState) => {
  const sanitized = sanitizeBuyerRefundState(state) ?? state;
  return t(`commerce.recharge.status.refund-${sanitized}`);
};

const focusedCheckout = ref<DirectPurchaseCheckout>();
const focusedLoading = ref(false);
const focusedFailed = ref(false);
let targetSeq = 0;

const loadTargetDetail = async (id: string) => {
  const trimmed = id.trim();
  if (!POSITIVE_INT_PATTERN.test(trimmed)) {
    focusedCheckout.value = undefined;
    focusedFailed.value = false;
    return;
  }
  const generation = getAuthSession()?.generation;
  if (!generation) return;
  const seq = ++targetSeq;
  focusedLoading.value = true;
  focusedFailed.value = false;
  try {
    const res = await getMyDirectPurchase(trimmed);
    if (seq !== targetSeq || !isSessionCurrent(generation)) return;
    focusedCheckout.value = res;
  } catch {
    if (seq !== targetSeq || !isSessionCurrent(generation)) return;
    focusedFailed.value = true;
  } finally {
    if (seq === targetSeq) {
      focusedLoading.value = false;
    }
  }
};

const dismissTarget = () => {
  focusedCheckout.value = undefined;
  focusedFailed.value = false;
  emit('clear-target');
};

const cashierOpen = ref(false);
const cashierIntentId = ref('');
const cashierCheckout = ref<DirectPurchaseCheckout>();
const cashierLoading = ref(false);
const cashierFailed = ref(false);
const autoPollCount = ref(0);
const pollPaused = ref(false);
const pollFailureCount = ref(0);
const pollFailed = ref(false);
let cashierSeq = 0;
let countdownTimer: number | undefined;

const resetPollingState = () => {
  autoPollCount.value = 0;
  pollPaused.value = false;
  pollFailureCount.value = 0;
  pollFailed.value = false;
};

const cashierExpired = computed(() =>
  Boolean(cashierCheckout.value && isIntentExpired(cashierCheckout.value.intent))
);

const shouldPollCashier = computed(() => {
  const intent = cashierCheckout.value?.intent;
  if (!intent) return false;
  if (intent.intent_state === 'PAID_PENDING_FULFILL') return true;
  if (intent.intent_state === 'UNPAID' && !isIntentExpired(intent)) return true;
  return false;
});

const cashierRemainingSeconds = computed(() => {
  const intent = cashierCheckout.value?.intent;
  if (!intent || intent.intent_state !== 'UNPAID') return 0;
  const expiresAt = Date.parse(intent.expires_at);
  if (!Number.isFinite(expiresAt)) return 0;
  return Math.max(0, Math.ceil((expiresAt - now.value) / 1000));
});

const formattedCashierCountdown = computed(() => {
  const total = cashierRemainingSeconds.value;
  if (total <= 0) return '';
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  return hours > 0 ? `${String(hours).padStart(2, '0')}:${mm}:${ss}` : `${mm}:${ss}`;
});

const cashierUsableInstruction = computed(() => {
  const res = cashierCheckout.value;
  if (!res || res.intent.intent_state !== 'UNPAID' || isIntentExpired(res.intent)) return undefined;
  return res.instruction;
});

const cashierRedirect = computed(() =>
  cashierUsableInstruction.value ? rechargeRedirect(cashierCheckout.value) : ''
);

const cashierQr = computed(() => {
  if (cashierUsableInstruction.value?.kind !== 'QR') return false;
  return Boolean(generateQrMatrix(cashierUsableInstruction.value.value));
});

const cashierQrUnavailable = computed(
  () => cashierUsableInstruction.value?.kind === 'QR' && !cashierQr.value
);

const stopTimers = () => {
  if (countdownTimer !== undefined && typeof window !== 'undefined') {
    window.clearInterval(countdownTimer);
  }
  countdownTimer = undefined;
};

const syncFocusedIfSame = (res: DirectPurchaseCheckout) => {
  if (focusedCheckout.value?.intent.id === res.intent.id) {
    focusedCheckout.value = res;
  }
};

const refreshCashier = async (background = false) => {
  const id = cashierIntentId.value;
  const generation = getAuthSession()?.generation;
  if (!id || !generation || cashierLoading.value) return;
  const seq = ++cashierSeq;
  const prevState = cashierCheckout.value?.intent.intent_state;
  cashierLoading.value = true;
  if (!background) {
    cashierFailed.value = false;
    resetPollingState();
  }
  try {
    const res = await getMyDirectPurchase(id);
    if (seq !== cashierSeq || !isSessionCurrent(generation)) return;
    pollFailureCount.value = 0;
    pollFailed.value = false;
    cashierCheckout.value = res;
    syncFocusedIfSame(res);
    if (res.intent.intent_state !== prevState) {
      void load();
      void refreshUnpaidCount();
    }
  } catch {
    if (seq !== cashierSeq || !isSessionCurrent(generation)) return;
    if (background) {
      pollFailureCount.value += 1;
      if (pollFailureCount.value >= POLL_FAILURE_THRESHOLD) {
        pollFailed.value = true;
      }
    } else {
      cashierFailed.value = true;
    }
  } finally {
    if (seq === cashierSeq) {
      cashierLoading.value = false;
    }
  }
};

const tickCashierPoll = () => {
  now.value = Date.now();
  const isHidden = typeof document !== 'undefined' && document.hidden;
  if (!cashierOpen.value || isHidden || cashierLoading.value || pollPaused.value) return;
  if (!shouldPollCashier.value) return;
  if (autoPollCount.value >= MAX_AUTO_POLLS) {
    pollPaused.value = true;
    return;
  }
  autoPollCount.value += 1;
  if (autoPollCount.value >= MAX_AUTO_POLLS) {
    pollPaused.value = true;
  }
  void refreshCashier(true);
};

const startCashierTimers = () => {
  stopTimers();
  now.value = Date.now();
  if (typeof window === 'undefined') return;
  countdownTimer = window.setInterval(() => {
    now.value = Date.now();
  }, COUNTDOWN_TICK_MS);
};

usePaymentRealtimeSync({
  bizType: 'DIRECT_PURCHASE',
  bizId: () => cashierIntentId.value,
  tenantId: () => getAuthSession()?.tenantId ?? '',
  active: () => Boolean(cashierOpen.value && cashierIntentId.value),
  shouldPoll: () => Boolean(shouldPollCashier.value && !pollPaused.value),
  isLoading: () => cashierLoading.value,
  onRefresh: () => refreshCashier(true),
  onPoll: tickCashierPoll,
  fallbackIntervalMs: PAYMENT_FALLBACK_POLL_INTERVAL_MS,
});

const openCashierModal = (id: string) => {
  if (!POSITIVE_INT_PATTERN.test(id)) return;
  cashierSeq += 1;
  cashierIntentId.value = id;
  cashierCheckout.value = undefined;
  cashierLoading.value = false;
  cashierFailed.value = false;
  resetPollingState();
  cashierOpen.value = true;
  startCashierTimers();
  void refreshCashier(false);
};

const handleCashierClosed = () => {
  stopTimers();
  cashierSeq += 1;
  cashierIntentId.value = '';
  cashierCheckout.value = undefined;
  cashierLoading.value = false;
  cashierFailed.value = false;
  resetPollingState();
};

const openCashierRedirect = () => {
  if (cashierRedirect.value) {
    window.location.assign(cashierRedirect.value);
  }
};

const handleViewDirectRecords = (intent: DirectPurchase) => {
  cashierOpen.value = false;
  if (focusedCheckout.value?.intent.id === intent.id) {
    focusedCheckout.value = { intent };
  }
  void refreshAll();
};

const cancellingId = ref('');

const cancelDirectOrder = async (intent: DirectPurchase) => {
  const generation = getAuthSession()?.generation;
  if (!generation || !canCancelDirectPurchase(intent) || cancellingId.value) return;
  const confirmed = await confirmAction({
    title: t('commerce.common.confirmAction'),
    message: t('commerce.directPay.checkout.confirmCancel'),
    type: 'warning',
    danger: true,
    confirmText: t('commerce.directPay.list.cancelOrder'),
    cancelText: t('common.cancel'),
  });
  if (!confirmed || !isSessionCurrent(generation)) return;

  cancellingId.value = intent.id;
  try {
    const closed = await cancelMyDirectPurchase(intent.id);
    if (!isSessionCurrent(generation)) return;
    showSuccessMessage(t('commerce.directPay.checkout.cancelSuccess'));
    if (cashierCheckout.value?.intent.id === intent.id) {
      cashierCheckout.value = { intent: closed };
    }
    if (focusedCheckout.value?.intent.id === intent.id) {
      focusedCheckout.value = { intent: closed };
    }
    await Promise.all([load(), refreshUnpaidCount()]);
  } catch (cause) {
    if (!isSessionCurrent(generation)) return;
    if (cause instanceof BladeBusinessError && cause.code === 48205) {
      showInfoMessage(t('commerce.directPay.checkout.cancelAlreadyPaid'));
      if (cashierOpen.value && cashierIntentId.value === intent.id) {
        await refreshCashier(false);
      }
      if (props.targetId === intent.id) {
        await loadTargetDetail(intent.id);
      }
      await Promise.all([load(), refreshUnpaidCount()]);
    } else if (cause instanceof BladeBusinessError) {
      showErrorMessage(cause.message);
    }
  } finally {
    if (cancellingId.value === intent.id) {
      cancellingId.value = '';
    }
  }
};

const refundDrawerOpen = ref(false);
const refundTargetIntent = ref<DirectPurchase>();
const refundFormRef = ref<InstanceType<typeof RechargeRefundDrawer>>();
const refundSubmitting = ref(false);
const refundError = ref('');
const refundDraft = ref<ApplyMyRefundInput>({ recharge_id: '', request_id: '', reason: '' });
const cancellingRefundId = ref('');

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

const openRefundDrawer = (intent: DirectPurchase) => {
  if (!canRequestDirectPurchaseRefund(intent) || !intent.recharge_id || refundSubmitting.value) {
    return;
  }
  const generation = getAuthSession()?.generation;
  if (!generation) return;
  refundTargetIntent.value = intent;
  refundError.value = '';
  refundDraft.value = { recharge_id: intent.recharge_id, request_id: '', reason: '' };
  try {
    const raw = sessionStorage.getItem(refundStorageKey(generation, intent.recharge_id));
    if (raw) {
      const saved: ApplyMyRefundInput = JSON.parse(raw);
      if (
        saved &&
        typeof saved === 'object' &&
        saved.recharge_id === intent.recharge_id &&
        typeof saved.request_id === 'string' &&
        REQUEST_ID_PATTERN.test(saved.request_id) &&
        typeof saved.reason === 'string' &&
        saved.reason.trim().length > 0 &&
        Array.from(saved.reason.trim()).length <= 500
      ) {
        refundDraft.value = {
          recharge_id: intent.recharge_id,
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
  refundDrawerOpen.value = true;
  void nextTick(() => refundFormRef.value?.clearValidate());
};

const openRefundFromCashier = (intent: DirectPurchase) => {
  cashierOpen.value = false;
  openRefundDrawer(intent);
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
    void myAssetStore.refresh();
    clearRefundStorage(generation, payload.recharge_id);
    refundDraft.value = { recharge_id: '', request_id: '', reason: '' };
    refundTargetIntent.value = undefined;
    refundDrawerOpen.value = false;
    showSuccessMessage(t('commerce.recharge.userRefund.submitSuccess'));
    await refreshAll();
  } catch (cause) {
    if (!isSessionCurrent(generation)) return;
    if (isDeterministicRefundFailure(cause as object)) {
      clearRefundStorage(generation, payload.recharge_id);
      refundDraft.value = { ...refundDraft.value, request_id: '' };
      refundError.value = (cause as BladeBusinessError).message;
      showErrorMessage(refundError.value);
      void refreshAll();
    } else {
      refundError.value = t('commerce.recharge.unconfirmed');
      showErrorMessage(refundError.value);
    }
  } finally {
    refundSubmitting.value = false;
  }
};

const cancelRefundTicket = async (intent: DirectPurchase) => {
  const generation = getAuthSession()?.generation;
  const ticket = intent.refund_ticket;
  if (!generation || cancellingRefundId.value || !ticket || ticket.state !== 'PENDING_REVIEW') {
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
  cancellingRefundId.value = ticket.id;
  try {
    await cancelMyRefund({ id: ticket.id, revision: ticket.revision });
    if (!isSessionCurrent(generation)) return;
    void myAssetStore.refresh();
    clearRefundStorage(generation, intent.recharge_id);
    showSuccessMessage(t('commerce.recharge.userRefund.cancelSuccess'));
    await refreshAll();
  } catch (cause) {
    if (!isSessionCurrent(generation)) return;
    if (cause instanceof BladeBusinessError && (cause.code === 48205 || cause.code === 48232)) {
      showWarningMessage(cause.message || t('commerce.recharge.review.conflictRefreshed'));
      await refreshAll();
    } else {
      showErrorMessage(
        cause instanceof BladeBusinessError ? cause.message : t('commerce.recharge.unconfirmed')
      );
    }
  } finally {
    cancellingRefundId.value = '';
  }
};

const orderDrawerOpen = ref(false);
const orderDrawerId = ref('');
const cardDialogVisible = ref(false);
const cardDialogOrderId = ref('');

const openOrderDetail = (orderId: string) => {
  if (!orderId) return;
  orderDrawerId.value = orderId;
  orderDrawerOpen.value = true;
};

const openCompletedOrderFromCashier = (orderId: string) => {
  cashierOpen.value = false;
  openOrderDetail(orderId);
};

const openCardUseFromDrawer = (orderId: string) => {
  orderDrawerOpen.value = false;
  cardDialogOrderId.value = orderId;
  cardDialogVisible.value = true;
};

const goTo = (path: string) => {
  cashierOpen.value = false;
  void router.push(path);
};

const copyId = async (id: string) => {
  if (await copyText(id)) {
    showSuccessMessage(t('commerce.recharge.orderIdCopied'));
  } else {
    showErrorMessage(t('commerce.orders.clipboardUnavailable'));
  }
};

const buildRowActions = (row: DirectPurchase): RowActionItem[] => {
  const actions: RowActionItem[] = [];
  if (row.intent_state === 'UNPAID') {
    if (!isIntentExpired(row)) {
      actions.push({
        key: 'continue-pay',
        label: t('commerce.directPay.list.continuePay'),
      });
    }
    if (canCancelDirectPurchase(row)) {
      actions.push({
        key: 'cancel',
        label: t('commerce.directPay.list.cancelOrder'),
        danger: true,
        loading: cancellingId.value === row.id,
      });
    }
  } else if (row.intent_state === 'PAID_PENDING_FULFILL') {
    actions.push({
      key: 'inspect',
      label: t('commerce.orders.refreshStatusShort'),
    });
  } else if (row.intent_state === 'COMPLETED') {
    if (row.order_id) {
      actions.push({
        key: 'view-order',
        label: t('commerce.directPay.list.viewOrder'),
      });
    }
  } else if (row.intent_state === 'FALLBACK_CREDITED') {
    if (canViewShop.value) {
      actions.push({
        key: 'go-shop',
        label: t('commerce.directPay.list.shopAgain'),
      });
    }
    if (canCancelIntentRefund(row)) {
      actions.push({
        key: 'cancel-refund',
        label: t('commerce.directPay.list.cancelRefund'),
        danger: true,
        loading: cancellingRefundId.value === row.refund_ticket?.id,
      });
    } else if (canRequestDirectPurchaseRefund(row)) {
      actions.push({
        key: 'apply-refund',
        label: t('commerce.directPay.list.applyRefund'),
      });
    }
    if (canViewBalance.value) {
      actions.push({
        key: 'go-balance',
        label: t('commerce.directPay.list.goToBalance'),
      });
    }
  }
  return actions;
};

const handleRowAction = (key: string, row: DirectPurchase) => {
  if (key === 'continue-pay' || key === 'inspect') {
    openCashierModal(row.id);
  } else if (key === 'cancel') {
    void cancelDirectOrder(row);
  } else if (key === 'view-order' && row.order_id) {
    openOrderDetail(row.order_id);
  } else if (key === 'go-shop') {
    goTo('/commerce/shop');
  } else if (key === 'go-balance') {
    goTo('/commerce/my-assets');
  } else if (key === 'apply-refund') {
    openRefundDrawer(row);
  } else if (key === 'cancel-refund') {
    void cancelRefundTicket(row);
  }
};

const refreshAll = async () => {
  const tasks: Promise<unknown>[] = [load(), refreshUnpaidCount()];
  if (props.targetId) {
    tasks.push(loadTargetDetail(props.targetId));
  }
  await Promise.all(tasks);
};

watch(loading, value => emit('update:loading', value), { immediate: true });

watch(
  () => props.targetId,
  nextId => {
    const trimmed = (nextId ?? '').trim();
    if (!trimmed) {
      focusedCheckout.value = undefined;
      focusedFailed.value = false;
      return;
    }
    if (stateFilter.value !== '') {
      stateFilter.value = '';
      void search({ intent_state: '' });
    }
    void loadTargetDetail(trimmed);
  },
  { immediate: true }
);

watch(
  () => [user.tenantId, user.userInfo?.userId],
  () => {
    cashierOpen.value = false;
    refundDrawerOpen.value = false;
    orderDrawerOpen.value = false;
    cardDialogVisible.value = false;
    focusedCheckout.value = undefined;
    stateFilter.value = '';
    void refreshAll();
  }
);

onMounted(() => {
  void refreshAll();
});

onActivated(() => {
  if (cashierOpen.value) {
    startCashierTimers();
  }
});

onDeactivated(() => {
  stopTimers();
});

onUnmounted(() => {
  stopTimers();
});

defineExpose({
  refresh: refreshAll,
});
</script>

<style scoped>
.direct-spotlight {
  display: grid;
  gap: var(--saber-space-3);
  margin-bottom: var(--saber-space-4);
  padding: var(--saber-space-4);
  border: 1px solid var(--el-color-warning-light-5);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
}

.direct-spotlight__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.direct-spotlight__title-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.direct-spotlight__title {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-md);
  font-weight: 600;
}

.direct-spotlight__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.direct-spotlight__actions .el-button + .el-button {
  margin-left: 0;
}

.direct-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  margin-bottom: var(--saber-space-3);
}

.direct-state-pills {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.direct-state-pills .el-button + .el-button {
  margin-left: 0;
}

.direct-filters__count {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
}

.direct-product-cell,
.direct-composition-cell,
.direct-state-cell,
.direct-time-cell {
  display: grid;
  gap: var(--saber-space-1);
}

.direct-product-cell__title,
.direct-product-cell__meta,
.direct-state-cell__tags {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.direct-product-cell__name {
  color: var(--saber-text-primary);
  font-weight: 600;
}

.direct-product-cell__meta {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.direct-product-cell__id {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.qty-pill {
  padding: 0 var(--saber-space-1);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-xs);
  background: var(--saber-surface-muted);
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xs);
}

.direct-composition-cell__total {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
  font-weight: 600;
}

.direct-composition-cell__detail,
.direct-time-cell__expires {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.direct-state-cell__fallback {
  margin: 0;
  padding: var(--saber-space-2) var(--saber-space-3);
  border: 1px solid var(--el-color-warning-light-7);
  border-radius: var(--saber-radius-control);
  background: var(--el-color-warning-light-9);
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.direct-state-cell__hint {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.direct-state-cell__reject {
  margin: 0;
  padding: var(--saber-space-2) var(--saber-space-3);
  border-radius: var(--saber-radius-control);
  background: var(--saber-status-danger-soft);
  color: var(--saber-status-danger-text);
  font-size: var(--saber-font-size-xs);
}

.direct-mobile-cards {
  display: none;
}

.direct-mobile-card {
  display: grid;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
}

.direct-mobile-card--focused {
  border-color: var(--el-color-warning);
}

.direct-mobile-card__top,
.direct-mobile-card__footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.direct-mobile-card__body {
  display: grid;
  gap: var(--saber-space-1);
}

.direct-mobile-card__footer {
  padding-top: var(--saber-space-2);
  border-top: 1px solid var(--saber-border);
}

.direct-mobile-card__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.direct-mobile-card__actions .el-button + .el-button {
  margin-left: 0;
}

@media (max-width: 767px) {
  .direct-table-desktop {
    display: none;
  }

  .direct-mobile-cards {
    display: grid;
    gap: var(--saber-space-3);
  }
}
</style>
