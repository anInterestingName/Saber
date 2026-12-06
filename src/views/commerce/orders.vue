<template>
  <page-container
    layout="workspace"
    :title="t('commerce.orders.adminPageTitle')"
    :description="t('commerce.orders.adminPageDesc')"
    :show-breadcrumb="false"
  >
    <template v-if="hasAnyAccess" #actions>
      <el-button :icon="Refresh" :loading="activeLoading" @click="refreshOrders">
        {{ t('common.refresh') }}
      </el-button>
    </template>

    <template v-if="hasAnyAccess" #tabs>
      <el-tabs v-if="accessibleTabCount > 1" v-model="orderKind">
        <el-tab-pane
          v-if="canViewRedemption"
          :label="t('commerce.recharge.redemptionOrders')"
          name="redemption"
        />
        <el-tab-pane
          v-if="canViewRecharge"
          :label="t('commerce.recharge.adminTitle')"
          name="recharge"
        />
        <el-tab-pane v-if="canViewRefundReview" name="refund-review">
          <template #label>
            <span class="orders-tab-label">
              <span>{{ t('commerce.recharge.review.tabLabel') }}</span>
              <el-tag
                v-if="pendingReviewCount > 0"
                size="small"
                type="warning"
                :effect="orderKind === 'refund-review' ? 'dark' : 'plain'"
                round
              >
                {{ pendingReviewCount }}
              </el-tag>
              <el-tag
                v-if="manualConfirmCount > 0"
                size="small"
                type="danger"
                :effect="orderKind === 'refund-review' ? 'dark' : 'plain'"
                round
                class="saber-mono"
              >
                {{ t('commerce.recharge.review.manualConfirmBadge', { count: manualConfirmCount }) }}
              </el-tag>
            </span>
          </template>
        </el-tab-pane>
      </el-tabs>
    </template>

    <orders-list
      v-if="showRedemption"
      ref="ordersListRef"
      :personal="false"
      :can-view-recharge="canViewRecharge"
      @update:loading="val => (ordersLoading = val)"
      @view-recharge="handleViewRecharge"
    />
    <recharge-orders
      v-else-if="showRecharge"
      ref="rechargeOrders"
      :can-view-direct-order="canViewRedemption"
      :can-view-refund-review="canViewRefundReview"
      @update:loading="val => (rechargeLoading = val)"
      @view-direct-order="handleViewDirectOrder"
      @view-refund-review="handleViewRefundReview"
    />
    <refund-review-list
      v-else-if="showRefundReview"
      ref="refundReviewListRef"
      :can-decide="canRefund"
      :can-view-recharge="canViewRecharge"
      :can-view-direct-order="canViewRedemption"
      @update:loading="val => (reviewLoading = val)"
      @update:pending-count="count => (pendingReviewCount = count)"
      @update:manual-confirm-count="count => (manualConfirmCount = count)"
      @view-recharge="handleViewRecharge"
      @view-direct-order="handleViewDirectOrder"
      @drawer-close="handleReviewDrawerClose"
    />
    <el-result v-else icon="warning" :title="t('common.errorPage.forbiddenTitle')" />
  </page-container>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import { Refresh } from '@element-plus/icons-vue';
import { listRefundReviews } from '@/api/commerce/payment';
import PageContainer from '@/components/page-container/main.vue';
import { useUserStore } from '@/store/user';
import { useCommerceAction } from './adminSupport';
import OrdersList from './components/orders-list.vue';
import RechargeOrders from './components/recharge-orders.vue';
import RefundReviewList from './components/refund-review-list.vue';

type OrderKind = 'redemption' | 'recharge' | 'refund-review';

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const user = useUserStore();

const canViewRedemption = useCommerceAction('order:view');
const canViewRecharge = computed(() => user.permission['commerce:payment:recharge:view'] === true);
const canRefund = computed(() => user.permission['commerce:payment:refund'] === true);
const canViewRefundReview = computed(() => canViewRecharge.value || canRefund.value);
const hasAnyAccess = computed(
  () => canViewRedemption.value || canViewRecharge.value || canViewRefundReview.value
);
const accessibleTabCount = computed(
  () =>
    Number(canViewRedemption.value) +
    Number(canViewRecharge.value) +
    Number(canViewRefundReview.value)
);

const firstAccessibleKind = (): OrderKind => {
  if (canViewRedemption.value) return 'redemption';
  if (canViewRecharge.value) return 'recharge';
  return 'refund-review';
};

const orderKind = ref<OrderKind>(firstAccessibleKind());
const showRedemption = computed(() => canViewRedemption.value && orderKind.value === 'redemption');
const showRecharge = computed(() => canViewRecharge.value && orderKind.value === 'recharge');
const showRefundReview = computed(
  () => canViewRefundReview.value && orderKind.value === 'refund-review'
);

const ordersListRef = ref<InstanceType<typeof OrdersList>>();
const rechargeOrders = ref<InstanceType<typeof RechargeOrders>>();
const refundReviewListRef = ref<InstanceType<typeof RefundReviewList>>();

const ordersLoading = ref(false);
const rechargeLoading = ref(false);
const reviewLoading = ref(false);
const activeLoading = computed(() => {
  if (showRefundReview.value) return reviewLoading.value;
  if (showRecharge.value) return rechargeLoading.value;
  return ordersLoading.value;
});
const pendingReviewCount = ref(0);
const manualConfirmCount = ref(0);
const pendingOpenOrderId = ref('');
const pendingOpenRechargeId = ref('');
const pendingOpenRefundId = ref('');

const isKindAccessible = (kind: OrderKind) => {
  if (kind === 'redemption') return canViewRedemption.value;
  if (kind === 'recharge') return canViewRecharge.value;
  return canViewRefundReview.value;
};

watch([canViewRedemption, canViewRecharge, canViewRefundReview], () => {
  if (!isKindAccessible(orderKind.value)) {
    orderKind.value = firstAccessibleKind();
  }
});

watch(orderKind, next => {
  if (next !== 'redemption') ordersLoading.value = false;
  if (next !== 'recharge') rechargeLoading.value = false;
  if (next !== 'refund-review') reviewLoading.value = false;
});

const consumePendingOrderDrawer = async () => {
  const id = pendingOpenOrderId.value;
  if (!id || !showRedemption.value || !ordersListRef.value) return;
  pendingOpenOrderId.value = '';
  await nextTick();
  ordersListRef.value?.open(id);
};

const consumePendingRechargeDrawer = async () => {
  const id = pendingOpenRechargeId.value;
  if (!id || !showRecharge.value || !rechargeOrders.value) return;
  pendingOpenRechargeId.value = '';
  await nextTick();
  rechargeOrders.value?.openOrder(id);
};

const consumePendingRefundDrawer = async () => {
  const id = pendingOpenRefundId.value;
  if (!id || !showRefundReview.value || !refundReviewListRef.value) return;
  pendingOpenRefundId.value = '';
  await nextTick();
  refundReviewListRef.value?.openReview(id);
};

const handleViewRecharge = (rechargeId: string) => {
  const id = rechargeId.trim();
  if (!id || !canViewRecharge.value) return;
  orderKind.value = 'recharge';
  pendingOpenRechargeId.value = id;
  void consumePendingRechargeDrawer();
};

const handleViewDirectOrder = (orderId: string) => {
  const id = orderId.trim();
  if (!id || !canViewRedemption.value) return;
  orderKind.value = 'redemption';
  pendingOpenOrderId.value = id;
  void consumePendingOrderDrawer();
};

const handleViewRefundReview = (refundId: string) => {
  const id = refundId.trim();
  if (!id || !canViewRefundReview.value) return;
  orderKind.value = 'refund-review';
  pendingOpenRefundId.value = id;
  void consumePendingRefundDrawer();
};

watch(
  () =>
    [
      route.query.tab,
      route.query.refund_id,
      route.query.recharge_id,
      route.query.orderId,
      canViewRefundReview.value,
      canViewRecharge.value,
      canViewRedemption.value,
    ] as const,
  ([rawTab, rawRefundId, rawRechargeId, rawOrderId, reviewAllowed, rechargeAllowed, orderAllowed]) => {
    const tab = (Array.isArray(rawTab) ? rawTab[0] : rawTab)?.trim() || '';
    const refundId = (Array.isArray(rawRefundId) ? rawRefundId[0] : rawRefundId)?.trim() || '';
    const rechargeId =
      (Array.isArray(rawRechargeId) ? rawRechargeId[0] : rawRechargeId)?.trim() || '';
    const orderId = (Array.isArray(rawOrderId) ? rawOrderId[0] : rawOrderId)?.trim() || '';

    if ((tab === 'refund-review' || (!tab && refundId)) && reviewAllowed) {
      orderKind.value = 'refund-review';
      if (refundId) {
        pendingOpenRefundId.value = refundId;
        void consumePendingRefundDrawer();
      }
      return;
    }
    if ((tab === 'recharge' || (!tab && rechargeId)) && rechargeAllowed) {
      orderKind.value = 'recharge';
      if (rechargeId) {
        pendingOpenRechargeId.value = rechargeId;
        void consumePendingRechargeDrawer();
      }
      return;
    }
    if ((tab === 'redemption' || (!tab && orderId)) && orderAllowed) {
      orderKind.value = 'redemption';
      if (orderId) {
        pendingOpenOrderId.value = orderId;
        void consumePendingOrderDrawer();
      }
    }
  },
  { immediate: true }
);

watch(
  () => [showRedemption.value, ordersListRef.value, pendingOpenOrderId.value] as const,
  ([visible, listRef, id]) => {
    if (visible && listRef && id) {
      void consumePendingOrderDrawer();
    }
  },
  { flush: 'post' }
);

watch(
  () => [showRecharge.value, rechargeOrders.value, pendingOpenRechargeId.value] as const,
  ([visible, listRef, id]) => {
    if (visible && listRef && id) {
      void consumePendingRechargeDrawer();
    }
  },
  { flush: 'post' }
);

watch(
  () => [showRefundReview.value, refundReviewListRef.value, pendingOpenRefundId.value] as const,
  ([visible, listRef, id]) => {
    if (visible && listRef && id) {
      void consumePendingRefundDrawer();
    }
  },
  { flush: 'post' }
);

const handleReviewDrawerClose = () => {
  const rawRefundId = Array.isArray(route.query.refund_id)
    ? route.query.refund_id[0]
    : route.query.refund_id;
  if (!rawRefundId) return;
  const nextQuery = { ...route.query };
  delete nextQuery.refund_id;
  void router.replace({ query: nextQuery });
};

const loadPendingReviewCount = async () => {
  if (!canViewRefundReview.value) {
    pendingReviewCount.value = 0;
    manualConfirmCount.value = 0;
    return;
  }
  try {
    const res = await listRefundReviews(1, 1, { state: 'PENDING_REVIEW' }, true);
    pendingReviewCount.value = Number(res.pending_count ?? 0);
    manualConfirmCount.value = Number(res.manual_confirm_count ?? 0);
  } catch {
    // 角标预取失败不阻断默认页签展示
  }
};

onMounted(() => {
  if (canViewRefundReview.value && !showRefundReview.value) {
    void loadPendingReviewCount();
  }
});

const refreshOrders = () => {
  if (activeLoading.value) return;
  if (showRefundReview.value) {
    void refundReviewListRef.value?.refresh();
    return;
  }
  if (showRecharge.value) {
    void rechargeOrders.value?.refresh();
    return;
  }
  if (canViewRedemption.value) {
    void ordersListRef.value?.refresh();
  }
};
</script>

<style scoped>
.orders-tab-label {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
}
</style>
