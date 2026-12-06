<template>
  <search-panel :model="filters" :loading="loading" @search="handleFilterSearch" @reset="resetSearch">
    <el-col :xs="24" :md="6">
      <el-form-item :label="t('commerce.recharge.buyerKeywordLabel')">
        <el-input
          v-model.trim="filters.buyer_keyword"
          maxlength="64"
          :placeholder="t('commerce.recharge.buyerKeywordPlaceholder')"
          clearable
        />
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
    <el-col :xs="24" :md="6">
      <el-form-item :label="t('commerce.recharge.orderSceneLabel')">
        <el-select
          v-model="filters.order_scene"
          clearable
          :placeholder="t('commerce.recharge.allScenes')"
        >
          <el-option
            v-for="scene in orderScenes"
            :key="scene"
            :value="scene"
            :label="t(`commerce.recharge.scene.${scene}`)"
          />
        </el-select>
      </el-form-item>
    </el-col>
  </search-panel>

  <list-panel :title="t('commerce.recharge.adminTitle')">
    <status-tabs
      :model-value="sceneFilterTab"
      :items="sceneFilterItems"
      :disabled="loading"
      class="recharge-orders__scene-tabs"
      @update:model-value="handleSceneTabChange"
    />
    <el-table
      v-loading="loading"
      :data="data"
      :row-key="(row: AdminRechargeOrder) => row.order.id"
    >
      <el-table-column :label="t('commerce.recharge.orderId')" min-width="160">
        <template #default="{ row }">
          <el-button type="primary" link class="saber-mono" @click="openOrder(row.order.id)">{{
            row.order.id
          }}</el-button>
        </template>
      </el-table-column>
      <el-table-column :label="t('commerce.recharge.orderSceneLabel')" min-width="145">
        <template #default="{ row }">
          <div class="recharge-orders__scene-cell">
            <status-tag
              :type="isDirectPurchaseOrder(row.order) ? 'primary' : 'info'"
              :label="t(`commerce.recharge.scene.${resolveOrderScene(row.order)}`)"
              :dot="false"
            />
            <el-tag
              v-if="isFallbackCreditedOrder(row.order)"
              size="small"
              type="warning"
              effect="plain"
              class="recharge-orders__promo-tag"
            >
              {{ t('commerce.recharge.directFallbackPendingBadge') }}
            </el-tag>
          </div>
        </template>
      </el-table-column>
      <el-table-column :label="t('commerce.recharge.buyerColumn')" min-width="200">
        <template #default="{ row }">
          <div class="recharge-orders__buyer-cell">
            <div v-if="row.buyer_name || row.buyer_account" class="recharge-orders__buyer-primary">
              <span v-if="row.buyer_name" class="recharge-orders__buyer-name">{{
                row.buyer_name
              }}</span>
              <span
                v-if="row.buyer_account && row.buyer_account !== row.buyer_name"
                class="recharge-orders__buyer-account saber-mono"
              >
                {{ row.buyer_account }}
              </span>
            </div>
            <copy-chip :value="row.buyer_id" size="small" plain />
          </div>
        </template>
      </el-table-column>
      <el-table-column :label="t('commerce.payment.name')" min-width="195">
        <template #default="{ row }">
          <div class="recharge-orders__cell">
            <span>{{ orderTitleLabel(row.order) }}</span>
            <div v-if="isDirectPurchaseOrder(row.order)" class="recharge-orders__direct-meta">
              <span
                v-if="row.order.direct_order_id"
                class="recharge-orders__sub saber-mono"
              >
                {{ t('commerce.recharge.directOrderIdLabel') }}: {{ row.order.direct_order_id }}
              </span>
              <el-tag
                v-else-if="row.order.payment_state === 'PAID'"
                size="small"
                type="warning"
                effect="plain"
                class="recharge-orders__promo-tag"
              >
                {{ t('commerce.recharge.directFallbackPendingBadge') }}
              </el-tag>
            </div>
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
      <el-table-column :label="t('commerce.recharge.creditOutcomeColumn')" min-width="175">
        <template #default="{ row }">
          <div class="recharge-orders__cell">
            <span
              v-if="isFallbackCreditedOrder(row.order)"
              class="recharge-orders__fallback-credit saber-mono"
            >
              {{ creditOutcomeText(row.order) }}
            </span>
            <span
              v-else-if="isDirectPurchaseOrder(row.order)"
              class="recharge-orders__direct-settled"
            >
              {{ creditOutcomeText(row.order) }}
            </span>
            <template v-else>
              <span class="saber-mono">{{ creditOutcomeText(row.order) }}</span>
              <span
                v-if="hasPromoBonusPoints(row.order)"
                class="recharge-orders__promo-delta saber-mono"
              >
                {{
                  t('commerce.promo.checkout.promoBonusBadge', {
                    points: formatBalanceMoney(row.order.promo_bonus_points),
                  })
                }}
              </span>
            </template>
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
      <el-table-column :label="t('common.actions')" width="180" fixed="right" align="center">
        <template #default="{ row }">
          <row-actions
            :actions="getOrderActions(row as AdminRechargeOrder)"
            :max-inline="2"
            @action="key => handleOrderAction(key, row as AdminRechargeOrder)"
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
        <field-value :label="t('commerce.recharge.orderSceneLabel')">
          <status-tag
            :type="isDirectPurchaseOrder(order.order) ? 'primary' : 'info'"
            :label="t(`commerce.recharge.scene.${resolveOrderScene(order.order)}`)"
            :dot="false"
          />
        </field-value>
        <field-value
          v-if="isDirectPurchaseOrder(order.order)"
          :label="t('commerce.recharge.directPurchaseIdLabel')"
          :value="order.order.direct_purchase_id"
          empty-text="—"
          mono
          :copyable="Boolean(order.order.direct_purchase_id)"
        />
        <field-value
          v-if="isDirectPurchaseOrder(order.order)"
          :label="t('commerce.recharge.directOrderIdLabel')"
        >
          <div v-if="order.order.direct_order_id" class="recharge-orders__direct-detail">
            <copy-chip :value="order.order.direct_order_id" size="small" plain />
            <el-button
              v-if="canViewRedemption"
              type="primary"
              link
              size="small"
              @click="jumpToDirectOrder(order.order.direct_order_id)"
            >
              {{ t('commerce.recharge.viewDirectOrder') }}
            </el-button>
          </div>
          <status-tag
            v-else-if="order.order.payment_state === 'PAID'"
            type="warning"
            :label="t('commerce.recharge.directFallbackPendingBadge')"
          />
          <span v-else>—</span>
        </field-value>
        <field-value
          :label="t('commerce.recharge.buyerColumn')"
          :value="order.buyer_id"
          copyable
        >
          <div class="recharge-orders__buyer-cell">
            <div
              v-if="order.buyer_name || order.buyer_account"
              class="recharge-orders__buyer-primary"
            >
              <span v-if="order.buyer_name" class="recharge-orders__buyer-name">{{
                order.buyer_name
              }}</span>
              <span
                v-if="order.buyer_account && order.buyer_account !== order.buyer_name"
                class="recharge-orders__buyer-account saber-mono"
              >
                {{ order.buyer_account }}
              </span>
            </div>
            <span class="recharge-orders__buyer-id saber-mono">{{ order.buyer_id }}</span>
          </div>
        </field-value>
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
          :label="t('commerce.recharge.creditOutcomeColumn')"
          :value="creditOutcomeText(order.order)"
          :mono="!isDirectPurchaseOrder(order.order) || isFallbackCreditedOrder(order.order)"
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
              ? `+${formatBalanceMoney(order.order.promo_bonus_points)}`
              : formatBalanceMoney('0')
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
          :label="t('commerce.payment.price')"
          :value="formatRechargeMoney(refund.amount_fen)"
          mono
        />
        <field-value
          :label="t('commerce.recharge.heldPoints')"
          :value="formatBalanceMoney(refund.held_points)"
          mono
        />
        <field-value
          v-if="effectiveCanViewRefundReview"
          :label="t('commerce.recharge.review.tabLabel')"
        >
          <el-button
            type="primary"
            link
            size="small"
            @click="jumpToRefundReview(refund.id)"
          >
            {{ t('commerce.recharge.review.drawerTitle') }}
          </el-button>
        </field-value>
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
      <el-button
        v-if="isDirectPurchaseOrder(order.order) && order.order.direct_order_id && canViewRedemption"
        type="primary"
        plain
        @click="jumpToDirectOrder(order.order.direct_order_id)"
      >
        {{ t('commerce.recharge.viewDirectOrder') }}
      </el-button>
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
          points: formatBalanceMoney(order.order.points),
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
  type OrderScene,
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
import StatusTabs from '@/components/status-tabs/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { usePagedList } from '@/composables/usePagedList';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import { useUserStore } from '@/store/user';
import type { PaginationChange } from '@/types/list';
import type { StatusTabItem, StatusTone } from '@/types/primitives';
import { getAuthSession, isSessionCurrent } from '@/utils/session';
import { hasPromoApplied, hasPromoBonusPoints, hasPromoDiscount } from '../promoPresentation';
import {
  formatRechargeMoney,
  rechargeStatus,
  refundStateLabelKey,
} from '../rechargePresentation';
import { formatBalanceMoney, formatDateTime } from '../selfServicePresentation';

const props = withDefaults(
  defineProps<{
    canViewDirectOrder?: boolean;
    canViewRefundReview?: boolean;
  }>(),
  {
    canViewDirectOrder: undefined,
    canViewRefundReview: undefined,
  }
);

const emit = defineEmits<{
  'update:loading': [loading: boolean];
  'view-direct-order': [orderId: string];
  'view-refund-review': [refundId: string];
}>();

const { t, te } = useI18n();
const user = useUserStore();
const canRefund = computed(() => user.permission['commerce:payment:refund'] === true);
const canViewRedemption = computed(
  () =>
    props.canViewDirectOrder ??
    (user.permission['commerce:order:view'] === true || user.isAdmin === true)
);
const effectiveCanViewRefundReview = computed(
  () =>
    props.canViewRefundReview ??
    (canRefund.value || user.permission['commerce:payment:recharge:view'] === true || user.isAdmin === true)
);
type RechargeSceneFilterTab = 'ALL' | 'RECHARGE' | 'DIRECT_PURCHASE' | 'FALLBACK';
const paymentStates: RechargePaymentState[] = ['CREATED', 'UNKNOWN', 'PENDING', 'PAID', 'CLOSED'];
const orderScenes: OrderScene[] = ['RECHARGE', 'DIRECT_PURCHASE'];
const sceneFilterTab = ref<RechargeSceneFilterTab>('ALL');
const sceneFilterItems = computed<StatusTabItem[]>(() => [
  { name: 'ALL', label: t('commerce.orders.sceneFilterAll'), tone: 'neutral' },
  { name: 'RECHARGE', label: t('commerce.orders.sceneFilterRecharge'), tone: 'info' },
  { name: 'DIRECT_PURCHASE', label: t('commerce.orders.sceneFilterDirectPay'), tone: 'primary' },
  { name: 'FALLBACK', label: t('commerce.orders.sceneFilterFallback'), tone: 'warning', dot: true },
]);
const emptyFilters = (): AdminRechargeQuery => ({
  buyer_id: '',
  buyer_keyword: '',
  merchant_order_no: '',
  payment_state: '',
  order_scene: '',
  direct_purchase_state: '',
});
const filters = ref(emptyFilters());
const { data, page, loading, load, search, changePage, changeSize } = usePagedList({
  fetcher: getAdminRecharges,
  createInitialQuery: emptyFilters,
  resolveResponse: response => ({ records: response.records, total: Number(response.total) }),
});
const resolveOrderScene = (row: Pick<RechargeOrder, 'order_scene'>): OrderScene =>
  row.order_scene === 'DIRECT_PURCHASE' ? 'DIRECT_PURCHASE' : 'RECHARGE';
const isDirectPurchaseOrder = (row: Pick<RechargeOrder, 'order_scene'>) =>
  resolveOrderScene(row) === 'DIRECT_PURCHASE';
const isFallbackCreditedOrder = (
  row: Pick<RechargeOrder, 'order_scene' | 'payment_state' | 'direct_order_id'>
) => isDirectPurchaseOrder(row) && row.payment_state === 'PAID' && !row.direct_order_id;
const creditOutcomeText = (
  row: Pick<RechargeOrder, 'order_scene' | 'payment_state' | 'direct_order_id' | 'points'>
) => {
  if (isFallbackCreditedOrder(row)) {
    return t('commerce.recharge.creditedToBalanceAmount', {
      amount: formatBalanceMoney(row.points),
    });
  }
  if (isDirectPurchaseOrder(row)) {
    return t('commerce.recharge.directSettledNoBalance');
  }
  return formatBalanceMoney(row.points);
};
const handleSceneTabChange = (next: string) => {
  const target: RechargeSceneFilterTab =
    next === 'RECHARGE' || next === 'DIRECT_PURCHASE' || next === 'FALLBACK' ? next : 'ALL';
  sceneFilterTab.value = target;
  if (target === 'FALLBACK') {
    filters.value.order_scene = 'DIRECT_PURCHASE';
    filters.value.direct_purchase_state = 'FALLBACK_CREDITED';
  } else {
    filters.value.order_scene = target === 'ALL' ? '' : target;
    filters.value.direct_purchase_state = '';
  }
  return search(filters.value);
};
const handleFilterSearch = () => {
  if (!filters.value.order_scene) {
    filters.value.direct_purchase_state = '';
    sceneFilterTab.value = 'ALL';
  } else if (filters.value.order_scene === 'RECHARGE') {
    filters.value.direct_purchase_state = '';
    sceneFilterTab.value = 'RECHARGE';
  } else if (filters.value.direct_purchase_state === 'FALLBACK_CREDITED') {
    sceneFilterTab.value = 'FALLBACK';
  } else {
    filters.value.direct_purchase_state = '';
    sceneFilterTab.value = 'DIRECT_PURCHASE';
  }
  return search(filters.value);
};
const resetSearch = () => {
  sceneFilterTab.value = 'ALL';
  filters.value = emptyFilters();
  return search(filters.value);
};
const paginate = ({ currentPage, pageSize }: PaginationChange) =>
  pageSize === page.value.pageSize ? changePage(currentPage) : changeSize(pageSize);
const orderTitleLabel = (row: Pick<RechargeOrder, 'order_scene' | 'package_name'>) => {
  if (isDirectPurchaseOrder(row)) {
    return row.package_name || t('commerce.recharge.scene.DIRECT_PURCHASE');
  }
  return row.package_name || t('commerce.recharge.customOrderLabel');
};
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
const getOrderActions = (row: AdminRechargeOrder) => {
  const actions: Array<{ key: string; label: string; overflow?: boolean }> = [
    { key: 'view', label: t('commerce.orders.viewDetails') },
  ];
  if (isDirectPurchaseOrder(row.order) && row.order.direct_order_id && canViewRedemption.value) {
    actions.push({ key: 'view-direct-order', label: t('commerce.recharge.viewDirectOrder') });
  }
  if (row.refunds?.length > 0 && effectiveCanViewRefundReview.value) {
    actions.push({
      key: 'view-refund-review',
      label: t('commerce.recharge.review.tabLabel'),
      overflow: true,
    });
  }
  return actions;
};
const jumpToDirectOrder = (directOrderId: string) => {
  if (!directOrderId || !canViewRedemption.value) return;
  drawer.value = false;
  emit('view-direct-order', directOrderId);
};
const jumpToRefundReview = (refundId: string) => {
  if (!refundId || !effectiveCanViewRefundReview.value) return;
  drawer.value = false;
  emit('view-refund-review', refundId);
};
const handleOrderAction = (key: string, row: AdminRechargeOrder) => {
  if (key === 'view-direct-order' && row.order.direct_order_id) {
    jumpToDirectOrder(row.order.direct_order_id);
    return;
  }
  if (key === 'view-refund-review' && row.refunds[0]?.id) {
    jumpToRefundReview(row.refunds[0].id);
    return;
  }
  openOrder(row.order.id);
};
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
defineExpose({ refresh: load, loading, openOrder });
onMounted(load);
</script>

<style scoped>
.recharge-orders__disabled-action {
  display: inline-flex;
}

.recharge-orders__scene-tabs {
  margin-bottom: var(--saber-space-3);
}

.recharge-orders__scene-cell {
  display: grid;
  gap: var(--saber-space-1);
  justify-items: start;
}

.recharge-orders__cell {
  display: grid;
  gap: var(--saber-space-1);
}

.recharge-orders__buyer-cell {
  display: grid;
  gap: var(--saber-space-1);
  min-width: 0;
}

.recharge-orders__buyer-primary {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--saber-space-1);
  min-width: 0;
}

.recharge-orders__buyer-name {
  color: var(--saber-text-primary);
  font-weight: 500;
  overflow-wrap: anywhere;
}

.recharge-orders__buyer-account,
.recharge-orders__buyer-id {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  overflow-wrap: anywhere;
}

.recharge-orders__direct-settled {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.recharge-orders__fallback-credit {
  color: var(--saber-status-warning-text);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
}

.recharge-orders__promo-tag {
  width: fit-content;
}

.recharge-orders__direct-meta,
.recharge-orders__direct-detail {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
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
