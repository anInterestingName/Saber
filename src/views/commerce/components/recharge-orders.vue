<template>
  <search-panel :model="filters" :loading="loading" @search="search(filters)" @reset="resetSearch">
    <el-col :xs="24" :md="6">
      <el-form-item :label="t('commerce.recharge.buyerId')">
        <el-input v-model.trim="filters.buyer_id" maxlength="19" clearable />
      </el-form-item>
    </el-col>
    <el-col :xs="24" :md="6">
      <el-form-item :label="t('commerce.recharge.merchantOrderNo')">
        <el-input v-model.trim="filters.merchant_order_no" maxlength="32" clearable />
      </el-form-item>
    </el-col>
    <el-col :xs="24" :md="6">
      <el-form-item :label="t('commerce.recharge.paymentState')">
        <el-select v-model="filters.payment_state" clearable>
          <el-option
            v-for="state in paymentStates"
            :key="state"
            :value="state"
            :label="t(`commerce.recharge.paymentStateName.${state}`)"
          />
        </el-select>
      </el-form-item>
    </el-col>
  </search-panel>

  <list-panel :title="t('commerce.recharge.adminTitle')">
    <el-table v-loading="loading" :data="data" :row-key="(row: AdminRechargeOrder) => row.order.id">
      <el-table-column :label="t('commerce.recharge.orderId')" min-width="160">
        <template #default="{ row }">
          <el-button type="primary" link class="saber-mono" @click="openOrder(row.order.id)">{{
            row.order.id
          }}</el-button>
        </template>
      </el-table-column>
      <el-table-column :label="t('commerce.recharge.buyerId')" min-width="175">
        <template #default="{ row }">
          <copy-chip :value="row.buyer_id" size="small" plain />
        </template>
      </el-table-column>
      <el-table-column :label="t('commerce.payment.name')" min-width="160">
        <template #default="{ row }">
          <div class="recharge-orders__cell">
            <span>{{ row.order.package_name || t('commerce.recharge.customOrderLabel') }}</span>
            <el-tag
              v-if="row.order.promo_code"
              size="small"
              type="primary"
              effect="plain"
              class="recharge-orders__promo-tag saber-mono"
            >
              {{ row.order.promo_code }}
            </el-tag>
          </div>
        </template>
      </el-table-column>
      <el-table-column :label="t('commerce.payment.price')" min-width="140">
        <template #default="{ row }">
          <div class="recharge-orders__cell">
            <span class="saber-mono">{{ formatRechargeMoney(row.order.amount_fen) }}</span>
            <span v-if="hasPromoDiscount(row.order)" class="recharge-orders__sub saber-mono">
              <span class="recharge-orders__strike">
                {{ formatRechargeMoney(row.order.original_amount_fen) }}
              </span>
              <span class="recharge-orders__promo-delta">
                {{
                  t('commerce.promo.checkout.promoDiscountBadge', {
                    amount: formatRechargeMoney(row.order.discount_amount_fen),
                  })
                }}
              </span>
            </span>
          </div>
        </template>
      </el-table-column>
      <el-table-column :label="t('commerce.payment.points')" min-width="140">
        <template #default="{ row }">
          <div class="recharge-orders__cell">
            <span class="saber-mono">{{ formatPoints(row.order.points) }}</span>
            <span
              v-if="hasPromoBonusPoints(row.order)"
              class="recharge-orders__promo-delta saber-mono"
            >
              {{
                t('commerce.promo.checkout.promoBonusBadge', {
                  points: formatPoints(row.order.promo_bonus_points),
                })
              }}
            </span>
          </div>
        </template>
      </el-table-column>
      <el-table-column :label="t('common.status')" min-width="150">
        <template #default="{ row }">
          <status-tag :type="statusTagType(row.order)" :label="status(row.order)" />
        </template>
      </el-table-column>
      <el-table-column :label="t('commerce.myAssets.createdAt')" min-width="175">
        <template #default="{ row }">
          <span class="saber-mono">{{ formatDateTime(row.order.created_at) }}</span>
        </template>
      </el-table-column>
      <el-table-column :label="t('common.actions')" width="130" fixed="right" align="center">
        <template #default="{ row }">
          <row-actions
            :actions="getOrderActions()"
            @action="() => openOrder(row.order.id)"
          />
        </template>
      </el-table-column>
    </el-table>
    <template v-if="page.total > page.pageSize || page.currentPage > 1" #footer>
      <list-pagination
        :current-page="page.currentPage"
        :page-size="page.pageSize"
        :total="page.total"
        @change="paginate"
      />
    </template>
  </list-panel>

  <detail-drawer
    v-model="drawer"
    :title="t('commerce.recharge.receipt')"
    size="lg"
    :loading="detailLoading"
    :failed="detailFailed"
    @retry="loadOrder(orderId)"
  >
    <template v-if="order">
      <el-alert
        v-if="showRefundAction && isRefundBlocked"
        :title="refundBlockMessage"
        type="info"
        show-icon
        :closable="false"
      />
      <detail-section :title="t('commerce.recharge.receipt')" :columns="2">
        <field-value
          :label="t('commerce.recharge.orderId')"
          :value="order.order.id"
          mono
          copyable
        />
        <field-value :label="t('commerce.recharge.buyerId')" :value="order.buyer_id" mono copyable />
        <field-value :label="t('commerce.payment.merchant')" :value="order.merchant_id" mono copyable />
        <field-value
          :label="t('commerce.payment.channel')"
          :value="t(`commerce.payment.channelName.${order.channel}`)"
        />
        <field-value
          :label="t('commerce.recharge.merchantOrderNo')"
          :value="order.merchant_order_no"
          mono
          copyable
        />
        <field-value
          :label="t('commerce.recharge.channelTradeNo')"
          :value="order.channel_trade_no"
          mono
          copyable
        />
        <field-value
          :label="t('commerce.payment.price')"
          :value="formatRechargeMoney(order.order.amount_fen)"
          mono
        />
        <field-value
          :label="t('commerce.payment.points')"
          :value="formatPoints(order.order.points)"
          mono
        />
        <field-value :label="t('common.status')" :value="status(order.order)" />
        <field-value
          :label="t('commerce.recharge.creditEntry')"
          :value="order.order.credit_entry_id"
          mono
          copyable
        />
        <field-value
          v-if="order.credit_failure_code"
          :label="t('commerce.recharge.failure')"
          :value="failure(order.credit_failure_code)"
        />
      </detail-section>
      <detail-section
        v-if="hasPromoApplied(order.order)"
        :title="t('commerce.promo.checkout.promoSnapshotSection')"
        :columns="2"
      >
        <field-value
          v-if="order.order.promo_code"
          :label="t('commerce.promo.checkout.promoCodeSnapshotLabel')"
          :value="order.order.promo_code"
          mono
          copyable
        />
        <field-value
          :label="t('commerce.promo.checkout.originalAmountLabel')"
          :value="formatRechargeMoney(order.order.original_amount_fen)"
          mono
        />
        <field-value
          :label="t('commerce.promo.checkout.discountAmountLabel')"
          :value="
            hasPromoDiscount(order.order)
              ? `-${formatRechargeMoney(order.order.discount_amount_fen)}`
              : formatRechargeMoney('0')
          "
          mono
        />
        <field-value
          :label="t('commerce.promo.checkout.promoBonusLabel')"
          :value="
            hasPromoBonusPoints(order.order)
              ? `+${formatPoints(order.order.promo_bonus_points)} ${t('commerce.common.pointsUnit')}`
              : '0'
          "
          mono
        />
      </detail-section>
      <detail-section
        v-for="refund in order.refunds"
        :key="refund.id"
        :title="t('commerce.recharge.refund')"
        :columns="2"
      >
        <field-value
          :label="t('commerce.recharge.refundNo')"
          :value="refund.merchant_refund_no"
          mono
          copyable
        />
        <field-value
          :label="t('commerce.recharge.channelRefundNo')"
          :value="refund.channel_refund_no"
          mono
          copyable
        />
        <field-value
          :label="t('common.status')"
          :value="t(refundStateLabelKey(refund.state))"
        />
        <field-value
          :label="t('commerce.recharge.heldPoints')"
          :value="formatPoints(refund.held_points)"
          mono
        />
        <field-value
          :label="t('commerce.recharge.holdEntry')"
          :value="refund.hold_entry_id"
          mono
          copyable
        />
        <field-value
          :label="t('commerce.recharge.releaseEntry')"
          :value="refund.release_entry_id"
          mono
          copyable
        />
        <field-value :label="t('commerce.recharge.reason')" :value="refund.reason" />
        <field-value
          v-if="refund.failure_code"
          :label="t('commerce.recharge.failure')"
          :value="failure(refund.failure_code)"
        />
        <field-value
          v-if="refund.manual_resolved_by"
          :label="t('commerce.recharge.review.manualResolvedByLabel')"
          :value="refund.manual_resolved_by"
          mono
          copyable
        />
        <field-value
          v-if="refund.manual_resolved_at"
          :label="t('commerce.recharge.review.manualResolvedAtLabel')"
          :value="formatDateTime(refund.manual_resolved_at)"
          mono
        />
        <field-value
          v-if="refund.manual_resolution_note"
          :label="t('commerce.recharge.review.manualResolutionNoteLabel')"
          :value="refund.manual_resolution_note"
          multiline
          span="full"
        />
      </detail-section>
    </template>
    <template v-if="order" #footer>
      <el-button :loading="detailLoading" @click="loadOrder(orderId)">{{
        t('common.refresh')
      }}</el-button>
      <el-tooltip
        v-if="showRefundAction && isRefundBlocked"
        :content="refundBlockMessage"
        placement="top"
      >
        <span class="recharge-orders__disabled-action">
          <el-button type="danger" disabled>
            {{ t(reviewRefund ? 'commerce.recharge.retryRefund' : 'commerce.recharge.refund') }}
          </el-button>
        </span>
      </el-tooltip>
      <el-button v-else-if="canSubmitRefund" type="danger" @click="openRefund">
        {{ t(reviewRefund ? 'commerce.recharge.retryRefund' : 'commerce.recharge.refund') }}
      </el-button>
    </template>
  </detail-drawer>

  <app-dialog
    v-model="refundOpen"
    :title="t(reviewRefund ? 'commerce.recharge.retryRefund' : 'commerce.recharge.refund')"
    :submitting="saving"
    :dirty="Boolean(draft.reason.trim()) && !draft.request_id && !saving"
    size="sm"
    destroy-on-close
  >
    <el-alert
      v-if="order"
      :title="
        t('commerce.recharge.refundHint', {
          amount: formatRechargeMoney(order.order.amount_fen),
          points: formatPoints(order.order.points),
        })
      "
      type="warning"
      show-icon
      :closable="false"
    />
    <el-alert v-if="submitError" :title="submitError" type="warning" show-icon :closable="false" />
    <el-form ref="form" :model="draft" :rules="rules" label-position="top">
      <el-form-item :label="t('commerce.recharge.reason')" prop="reason">
        <el-input
          v-model="draft.reason"
          :disabled="Boolean(draft.request_id)"
          type="textarea"
          maxlength="500"
          show-word-limit
        />
      </el-form-item>
    </el-form>
    <template #footer="{ close }">
      <el-button :disabled="saving" @click="close">{{ t('common.cancel') }}</el-button>
      <el-button type="danger" :loading="saving" :disabled="saving" @click="submitRefund">
        {{ t('commerce.recharge.confirmRefund') }}
      </el-button>
    </template>
  </app-dialog>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { ElMessage, type FormInstance } from 'element-plus';
import { useI18n } from 'vue-i18n';
import {
  getAdminRecharge,
  getAdminRecharges,
  refundRecharge,
  type AdminRechargeOrder,
  type AdminRechargeQuery,
  type RechargeOrder,
  type RechargePaymentState,
  type RefundRechargeInput,
} from '@/api/commerce/payment';
import { BladeBusinessError } from '@/axios';
import AppDialog from '@/components/app-dialog/main.vue';
import CopyChip from '@/components/copy-chip/main.vue';
import DetailDrawer from '@/components/detail-drawer/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import RowActions from '@/components/row-actions/main.vue';
import SearchPanel from '@/components/search-panel/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { usePagedList } from '@/composables/usePagedList';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import { useUserStore } from '@/store/user';
import type { PaginationChange } from '@/types/list';
import type { StatusTone } from '@/types/primitives';
import { getAuthSession, isSessionCurrent } from '@/utils/session';
import { hasPromoApplied, hasPromoBonusPoints, hasPromoDiscount } from '../promoPresentation';
import {
  formatRechargeMoney,
  rechargeStatus,
  refundStateLabelKey,
} from '../rechargePresentation';
import { formatDateTime, formatPoints } from '../selfServicePresentation';

const emit = defineEmits<{
  'update:loading': [loading: boolean];
}>();

const { t, te } = useI18n();
const user = useUserStore();
const canRefund = computed(() => user.permission['commerce:payment:refund'] === true);
const paymentStates: RechargePaymentState[] = ['CREATED', 'UNKNOWN', 'PENDING', 'PAID', 'CLOSED'];
const emptyFilters = (): AdminRechargeQuery => ({
  buyer_id: '',
  merchant_order_no: '',
  payment_state: '',
});
const filters = ref(emptyFilters());
const { data, page, loading, load, search, changePage, changeSize } = usePagedList({
  fetcher: getAdminRecharges,
  createInitialQuery: emptyFilters,
  resolveResponse: response => ({ records: response.records, total: Number(response.total) }),
});
const resetSearch = () => {
  filters.value = emptyFilters();
  return search(filters.value);
};
const paginate = ({ currentPage, pageSize }: PaginationChange) =>
  pageSize === page.value.pageSize ? changePage(currentPage) : changeSize(pageSize);
const status = (row: RechargeOrder) => t(`commerce.recharge.status.${rechargeStatus(row)}`);
const statusTagType = (row: RechargeOrder): StatusTone => {
  const key = rechargeStatus(row);
  if (key === 'credited') return 'success';
  if (key === 'creditPending') return 'primary';
  if (key === 'paymentPending') return 'warning';
  if (key === 'refund-FAILED' || key === 'refund-REJECTED') return 'danger';
  if (
    key === 'checking' ||
    key === 'closed' ||
    key === 'refund-SUCCEEDED' ||
    key === 'refund-CANCELLED'
  ) {
    return 'info';
  }
  return 'warning';
};
const getOrderActions = () => [{ key: 'view', label: t('commerce.orders.viewDetails') }];
const failure = (code: string) =>
  te(`commerce.recharge.failureName.${code}`) ? t(`commerce.recharge.failureName.${code}`) : code;

const drawer = ref(false);
const orderId = ref('');
const {
  data: order,
  load: loadOrder,
  loading: detailLoading,
  failed: detailFailed,
} = useRemoteDetail(getAdminRecharge);
const openOrder = (id: string) => {
  orderId.value = id;
  drawer.value = true;
  void loadOrder(id);
};
const reviewRefund = computed(() =>
  order.value?.refunds.find(refund => refund.state === 'NEEDS_REVIEW')
);
const refundBlockReason = computed(() => {
  const current = order.value;
  if (!current) return '';
  if (current.refund_block_reason) return current.refund_block_reason;
  if (current.merchant_allow_refund === false) return 'MERCHANT_DISABLED';
  return '';
});
const isRefundBlocked = computed(() => Boolean(refundBlockReason.value));
const refundBlockMessage = computed(() => {
  const code = refundBlockReason.value;
  if (!code) return '';
  const key = `commerce.recharge.blockReason.${code}`;
  return te(key) ? t(key) : t('commerce.recharge.blockReason.MERCHANT_DISABLED');
});
const showRefundAction = computed(
  () =>
    canRefund.value &&
    order.value?.order.payment_state === 'PAID' &&
    (Boolean(reviewRefund.value?.request_id && reviewRefund.value?.reason) ||
      (order.value.refunds.every(refund => refund.state === 'FAILED') &&
        ['PENDING', 'CREDITED'].includes(order.value.order.credit_state)))
);
const canSubmitRefund = computed(() => showRefundAction.value && !isRefundBlocked.value);

const refundOpen = ref(false);
const form = ref<FormInstance>();
const saving = ref(false);
const submitError = ref('');
const draft = ref<RefundRechargeInput>({ recharge_id: '', reason: '', request_id: '' });
const rules = computed(() => ({
  reason: [{ required: true, whitespace: true, message: t('commerce.payment.required') }],
}));
const requestKey = (generation: string, id: string) => `commerce:refund:${generation}:${id}`;
const isDeterministicRefundFailure = (error: object) =>
  error instanceof BladeBusinessError &&
  !(error.code >= 500 && error.code < 600) &&
  error.code !== 408 &&
  error.code !== 48201 &&
  error.code !== 48303;
const openRefund = () => {
  if (!canSubmitRefund.value) return;
  const generation = getAuthSession()?.generation;
  if (!generation) return;
  const id = orderId.value;
  draft.value = {
    recharge_id: id,
    reason: reviewRefund.value?.reason ?? '',
    request_id: reviewRefund.value?.request_id ?? '',
  };
  submitError.value = '';
  if (!draft.value.request_id) {
    try {
      const saved = sessionStorage.getItem(requestKey(generation, id));
      const previous: RefundRechargeInput = saved ? JSON.parse(saved) : null;
      if (
        previous?.recharge_id === id &&
        /^[A-Za-z0-9_-]{16,128}$/.test(previous.request_id) &&
        previous.reason
      )
        draft.value = previous;
    } catch {
      submitError.value = t('commerce.shop.sessionStorageError');
    }
  }
  refundOpen.value = true;
  void nextTick(() => form.value?.clearValidate());
};
const submitRefund = async () => {
  const generation = getAuthSession()?.generation;
  if (!generation || !canSubmitRefund.value || saving.value || !form.value) return;
  saving.value = true;
  submitError.value = '';
  const isRetryingReview = Boolean(reviewRefund.value?.request_id);
  const key = requestKey(generation, draft.value.recharge_id);
  try {
    if (!(await form.value.validate().catch(() => false)) || !isSessionCurrent(generation)) return;
    const payload = {
      ...draft.value,
      reason: draft.value.reason.trim(),
      request_id: draft.value.request_id || crypto.randomUUID(),
    };
    if (!isRetryingReview) {
      try {
        sessionStorage.setItem(key, JSON.stringify(payload));
        draft.value = payload;
      } catch {
        submitError.value = t('commerce.shop.sessionStorageError');
        return;
      }
    }
    const result = await refundRecharge(payload);
    if (!isSessionCurrent(generation)) return;
    try {
      sessionStorage.removeItem(key);
    } catch {
      // 忽略会话存储清理异常。
    }
    refundOpen.value = false;
    if (result.state === 'NEEDS_REVIEW') {
      ElMessage.warning(t('commerce.recharge.refundNeedsReview'));
    } else {
      ElMessage.success(t('commerce.recharge.refundSubmitted'));
    }
    await Promise.all([loadOrder(payload.recharge_id), load()]);
  } catch (cause) {
    if (isSessionCurrent(generation)) {
      if (isDeterministicRefundFailure(cause) && !isRetryingReview) {
        try {
          sessionStorage.removeItem(key);
        } catch {
          // 忽略会话存储清理异常。
        }
        draft.value = { ...draft.value, request_id: '' };
      }
      submitError.value =
        cause instanceof BladeBusinessError ? cause.message : t('commerce.recharge.unconfirmed');
    }
  } finally {
    saving.value = false;
  }
};

watch(loading, value => emit('update:loading', value), { immediate: true });
defineExpose({ refresh: load, loading });
onMounted(load);
</script>

<style scoped>
.recharge-orders__disabled-action {
  display: inline-flex;
}

.recharge-orders__cell {
  display: grid;
  gap: var(--saber-space-1);
}

.recharge-orders__promo-tag {
  width: fit-content;
}

.recharge-orders__sub {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
  font-size: var(--saber-font-size-xs);
}

.recharge-orders__strike {
  color: var(--saber-text-tertiary);
  text-decoration: line-through;
}

.recharge-orders__promo-delta {
  color: var(--el-color-success);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
}
</style>
