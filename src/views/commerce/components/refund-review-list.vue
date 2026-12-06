<template>
  <search-panel
    :model="filters"
    label-width="auto"
    :loading="loading"
    @search="searchReviews"
    @reset="resetSearch"
  >
    <el-col :xs="24" :sm="12" :md="6">
      <el-form-item :label="t('commerce.recharge.review.stateFilter')">
        <el-select v-model="filters.state">
          <el-option value="" :label="t('commerce.recharge.review.allStates')" />
          <el-option
            v-for="item in refundStates"
            :key="item"
            :value="item"
            :label="t(refundStateLabelKey(item))"
          />
        </el-select>
      </el-form-item>
    </el-col>
    <el-col :xs="24" :sm="12" :md="6">
      <el-form-item :label="t('commerce.recharge.review.initiatorFilter')">
        <el-select v-model="filters.initiator_type" clearable :value-on-clear="''">
          <el-option value="" :label="t('commerce.recharge.review.allInitiators')" />
          <el-option value="USER" :label="t('commerce.recharge.review.initiatorUser')" />
          <el-option value="ADMIN" :label="t('commerce.recharge.review.initiatorAdmin')" />
        </el-select>
      </el-form-item>
    </el-col>
    <el-col :xs="24" :sm="12" :md="6">
      <el-form-item :label="t('commerce.recharge.buyerId')">
        <el-input v-model.trim="filters.buyer_id" maxlength="19" clearable />
      </el-form-item>
    </el-col>
    <el-col :xs="24" :sm="12" :md="6">
      <el-form-item :label="t('commerce.recharge.merchantOrderNo')">
        <el-input v-model.trim="filters.merchant_order_no" maxlength="32" clearable />
      </el-form-item>
    </el-col>
  </search-panel>

  <list-panel :title="t('commerce.recharge.review.listTitle')">
    <template v-if="manualConfirmCount > 0" #actions>
      <el-tag type="warning" effect="dark" round class="saber-mono">
        {{ t('commerce.recharge.review.manualConfirmBadge', { count: manualConfirmCount }) }}
      </el-tag>
      <el-button
        v-if="filters.state !== 'MANUAL_CONFIRM'"
        type="warning"
        plain
        size="small"
        @click="filterManualConfirm"
      >
        {{ t('commerce.recharge.review.manualConfirmQuickFilter') }}
      </el-button>
    </template>

    <el-alert
      v-if="manualConfirmCount > 0"
      class="refund-review-alert"
      :title="t('commerce.recharge.review.manualConfirmBanner', { count: manualConfirmCount })"
      type="warning"
      show-icon
      :closable="false"
    />

    <el-table
      v-loading="loading"
      :data="data"
      :row-key="(row: RefundReviewRecord) => row.refund.id"
    >
      <el-table-column :label="t('commerce.recharge.refundNo')" min-width="185">
        <template #default="{ row }">
          <div class="refund-review-cell">
            <el-button
              type="primary"
              link
              class="saber-mono"
              @click="openReview(row.refund.id)"
            >
              {{ row.refund.merchant_refund_no }}
            </el-button>
            <span class="refund-review-cell__sub saber-mono">{{ row.refund.id }}</span>
          </div>
        </template>
      </el-table-column>

      <el-table-column :label="t('commerce.recharge.buyerId')" min-width="145">
        <template #default="{ row }">
          <span class="saber-mono">{{ row.recharge.buyer_id }}</span>
        </template>
      </el-table-column>

      <el-table-column :label="t('commerce.recharge.merchantOrderNo')" min-width="195">
        <template #default="{ row }">
          <div class="refund-review-cell">
            <el-button
              v-if="canViewRecharge"
              type="primary"
              link
              size="small"
              class="refund-review-link saber-mono"
              @click="emit('view-recharge', row.recharge.order.id)"
            >
              {{ row.recharge.merchant_order_no }}
            </el-button>
            <span v-else class="saber-mono">{{ row.recharge.merchant_order_no }}</span>
            <span class="refund-review-cell__sub">{{ row.recharge.order.package_name }}</span>
            <el-tag
              v-if="isDirectFallbackOrder(row as RefundReviewRecord)"
              size="small"
              type="warning"
              effect="plain"
            >
              {{ t('commerce.recharge.directFallbackPendingBadge') }}
            </el-tag>
            <span
              v-if="row.recharge.order.direct_order_id"
              class="refund-review-cell__sub saber-mono"
            >
              {{ t('commerce.recharge.directOrderIdLabel') }}: {{ row.recharge.order.direct_order_id }}
            </span>
          </div>
        </template>
      </el-table-column>

      <el-table-column :label="t('commerce.payment.price')" min-width="140">
        <template #default="{ row }">
          <div class="refund-review-cell">
            <span class="saber-mono">{{ formatRechargeMoney(row.refund.amount_fen) }}</span>
            <span class="refund-review-cell__sub saber-mono">
              {{ formatBalanceMoney(row.recharge.order.points) }}
            </span>
          </div>
        </template>
      </el-table-column>

      <el-table-column :label="t('commerce.recharge.review.initiatorFilter')" min-width="175">
        <template #default="{ row }">
          <div class="refund-review-tags">
            <el-tag
              size="small"
              :type="row.refund.initiator_type === 'USER' ? 'primary' : 'info'"
              effect="light"
            >
              {{
                t(
                  row.refund.initiator_type === 'USER'
                    ? 'commerce.recharge.review.initiatorUser'
                    : 'commerce.recharge.review.initiatorAdmin'
                )
              }}
            </el-tag>
            <el-tag size="small" :type="holdModeTagType(row.refund.hold_mode)" effect="plain">
              {{ holdModeLabel(row.refund.hold_mode) }}
            </el-tag>
          </div>
        </template>
      </el-table-column>

      <el-table-column :label="t('common.status')" min-width="150">
        <template #default="{ row }">
          <status-tag
            :type="refundStateTagType(row.refund.state)"
            :label="t(refundStateLabelKey(row.refund.state))"
          />
        </template>
      </el-table-column>

      <el-table-column :label="t('commerce.recharge.review.createdAtLabel')" min-width="175">
        <template #default="{ row }">
          <span class="saber-mono">{{ formatDateTime(row.refund.created_at) }}</span>
        </template>
      </el-table-column>

      <el-table-column :label="t('common.actions')" width="110" fixed="right" align="center">
        <template #default="{ row }">
          <row-actions
            :actions="getRowActions(row as RefundReviewRecord)"
            :max-inline="1"
            @action="key => handleRowAction(key, row as RefundReviewRecord)"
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

  <refund-review-drawer
    v-model="drawerVisible"
    :refund-id="activeRefundId"
    :can-decide="canDecide"
    @updated="handleUpdated"
    @close="handleDrawerClose"
  />
</template>

<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import type { TagProps } from 'element-plus';
import {
  listRefundReviews,
  type RechargeRefundState,
  type RefundHoldMode,
  type RefundReviewQuery,
  type RefundReviewRecord,
} from '@/api/commerce/payment';
import ListPagination from '@/components/list-pagination/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import RowActions from '@/components/row-actions/main.vue';
import SearchPanel from '@/components/search-panel/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { usePagedList } from '@/composables/usePagedList';
import type { PaginationChange } from '@/types/list';
import {
  formatRechargeMoney,
  refundStateLabelKey,
  refundStateTagType,
} from '../rechargePresentation';
import { formatBalanceMoney, formatDateTime } from '../selfServicePresentation';
import RefundReviewDrawer from './refund-review-drawer.vue';

const props = withDefaults(
  defineProps<{
    canDecide?: boolean;
    canViewRecharge?: boolean;
    canViewDirectOrder?: boolean;
  }>(),
  {
    canDecide: false,
    canViewRecharge: false,
    canViewDirectOrder: false,
  }
);

const emit = defineEmits<{
  'update:loading': [loading: boolean];
  'update:pending-count': [count: number];
  'update:manual-confirm-count': [count: number];
  'view-recharge': [rechargeId: string];
  'view-direct-order': [orderId: string];
  'drawer-close': [];
}>();

const { t } = useI18n();

const refundStates: RechargeRefundState[] = [
  'PENDING_REVIEW',
  'MANUAL_CONFIRM',
  'PENDING',
  'SUCCEEDED',
  'REJECTED',
  'CANCELLED',
  'NEEDS_REVIEW',
  'UNKNOWN',
  'RESTORE_PENDING',
  'FAILED',
];

const emptyFilters = (): RefundReviewQuery => ({
  state: 'PENDING_REVIEW',
  initiator_type: '',
  buyer_id: '',
  merchant_order_no: '',
});

const filters = ref<RefundReviewQuery>(emptyFilters());
const manualConfirmCount = ref(0);

const sanitizeQuery = (input: RefundReviewQuery): RefundReviewQuery => ({
  state: input.state || '',
  initiator_type: input.initiator_type || '',
  buyer_id: (input.buyer_id || '').trim(),
  merchant_order_no: (input.merchant_order_no || '').trim(),
});

const { data, page, loading, load, search, reset, changePage, changeSize } = usePagedList({
  fetcher: (current, size, query) => listRefundReviews(current, size, sanitizeQuery(query)),
  createInitialQuery: emptyFilters,
  resolveResponse: response => {
    const nextPending = Number(response.pending_count ?? 0);
    const nextManualConfirm = Number(response.manual_confirm_count ?? 0);
    manualConfirmCount.value = Number.isFinite(nextManualConfirm) ? nextManualConfirm : 0;
    emit('update:pending-count', Number.isFinite(nextPending) ? nextPending : 0);
    emit('update:manual-confirm-count', manualConfirmCount.value);
    return {
      records: response.records ?? [],
      total: Number(response.total ?? 0),
    };
  },
});

const searchReviews = () => search(sanitizeQuery(filters.value));
const filterManualConfirm = () => {
  filters.value = {
    ...emptyFilters(),
    state: 'MANUAL_CONFIRM',
  };
  return searchReviews();
};
const resetSearch = () => {
  filters.value = emptyFilters();
  return reset();
};
const paginate = ({ currentPage, pageSize }: PaginationChange) =>
  pageSize === page.value.pageSize ? changePage(currentPage) : changeSize(pageSize);

const holdModeLabel = (mode: RefundHoldMode) => {
  if (mode === 'POINTS') return t('commerce.recharge.review.holdModePoints');
  if (mode === 'CREDIT_PAUSE') return t('commerce.recharge.review.holdModeCreditPause');
  return t('commerce.recharge.review.holdModeNone');
};

const holdModeTagType = (mode: RefundHoldMode): TagProps['type'] => {
  if (mode === 'POINTS') return 'success';
  if (mode === 'CREDIT_PAUSE') return 'primary';
  return 'warning';
};

const isDirectFallbackOrder = (row: RefundReviewRecord) =>
  row.recharge.order.order_scene === 'DIRECT_PURCHASE' &&
  row.recharge.order.payment_state === 'PAID' &&
  !row.recharge.order.direct_order_id;

const getRowActions = (row: RefundReviewRecord) => {
  const primary =
    row.refund.state === 'PENDING_REVIEW' && props.canDecide
      ? { key: 'review', label: t('commerce.recharge.review.reviewAction') }
      : row.refund.state === 'MANUAL_CONFIRM' && props.canDecide
      ? { key: 'manual-resolve', label: t('commerce.recharge.review.manualResolveAction') }
      : { key: 'view', label: t('commerce.orders.viewDetails') };
  const actions: Array<{ key: string; label: string; overflow?: boolean }> = [primary];
  if (props.canViewRecharge && row.recharge.order.id) {
    actions.push({
      key: 'view-recharge',
      label: t('commerce.orders.viewRechargeRecord'),
      overflow: true,
    });
  }
  if (props.canViewDirectOrder && row.recharge.order.direct_order_id) {
    actions.push({
      key: 'view-direct-order',
      label: t('commerce.recharge.viewDirectOrder'),
      overflow: true,
    });
  }
  return actions;
};

const handleRowAction = (key: string, row: RefundReviewRecord) => {
  if (key === 'view-recharge' && row.recharge.order.id) {
    emit('view-recharge', row.recharge.order.id);
    return;
  }
  if (key === 'view-direct-order' && row.recharge.order.direct_order_id) {
    emit('view-direct-order', row.recharge.order.direct_order_id);
    return;
  }
  openReview(row.refund.id);
};

const drawerVisible = ref(false);
const activeRefundId = ref('');

const openReview = (id: string) => {
  const normalized = id.trim();
  if (!normalized) return;
  activeRefundId.value = normalized;
  drawerVisible.value = true;
};

const handleUpdated = () => {
  void load();
};

const handleDrawerClose = () => {
  emit('drawer-close');
};

watch(loading, value => emit('update:loading', value), { immediate: true });

onMounted(() => {
  void load();
});

defineExpose({
  refresh: load,
  openReview,
  loading,
  manualConfirmCount,
  filterManualConfirm,
});
</script>

<style scoped lang="scss">
.refund-review-alert {
  margin-bottom: var(--saber-space-4);
}
.refund-review-cell {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--saber-space-1);
  min-width: 0;
}

.refund-review-cell__sub {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
  overflow-wrap: anywhere;
}

.refund-review-tags {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-1);
}

.refund-review-link {
  padding: 0;
  height: auto;
  justify-content: flex-start;
}
</style>
