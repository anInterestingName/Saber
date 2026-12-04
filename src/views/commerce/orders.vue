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
            </span>
          </template>
        </el-tab-pane>
      </el-tabs>
      <orders-status-tabs
        v-if="showRedemption"
        v-model="activeTab"
        :counts="statusCounts"
      />
    </template>

    <orders-list
      v-if="showRedemption"
      ref="ordersListRef"
      :personal="false"
      :status="activeStatus"
      @update:status="handleStatusUpdate"
      @update:status-counts="counts => (statusCounts = counts)"
      @update:loading="val => (ordersLoading = val)"
    />
    <recharge-orders
      v-else-if="showRecharge"
      ref="rechargeOrders"
      @update:loading="val => (rechargeLoading = val)"
    />
    <refund-review-list
      v-else-if="showRefundReview"
      ref="refundReviewListRef"
      :can-decide="canRefund"
      @update:loading="val => (reviewLoading = val)"
      @update:pending-count="count => (pendingReviewCount = count)"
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
import type { OrderStatusCounts } from '@/api/commerce/selfService';
import PageContainer from '@/components/page-container/main.vue';
import { useUserStore } from '@/store/user';
import { useCommerceAction } from './adminSupport';
import OrdersList from './components/orders-list.vue';
import OrdersStatusTabs from './components/orders-status-tabs.vue';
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

const activeTab = ref('ALL');
const ordersLoading = ref(false);
const rechargeLoading = ref(false);
const reviewLoading = ref(false);
const activeLoading = computed(() => {
  if (showRefundReview.value) return reviewLoading.value;
  if (showRecharge.value) return rechargeLoading.value;
  return ordersLoading.value;
});
const statusCounts = ref<OrderStatusCounts>();
const pendingReviewCount = ref(0);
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

const consumePendingRefundDrawer = async () => {
  const id = pendingOpenRefundId.value;
  if (!id || !showRefundReview.value || !refundReviewListRef.value) return;
  pendingOpenRefundId.value = '';
  await nextTick();
  refundReviewListRef.value?.openReview(id);
};

watch(
  () => [route.query.tab, route.query.refund_id, canViewRefundReview.value] as const,
  ([rawTab, rawRefundId, reviewAllowed]) => {
    const tab = (Array.isArray(rawTab) ? rawTab[0] : rawTab)?.trim() || '';
    const refundId = (Array.isArray(rawRefundId) ? rawRefundId[0] : rawRefundId)?.trim() || '';

    if ((tab === 'refund-review' || (!tab && refundId)) && reviewAllowed) {
      orderKind.value = 'refund-review';
      if (refundId) {
        pendingOpenRefundId.value = refundId;
        void consumePendingRefundDrawer();
      }
      return;
    }
    if (tab === 'recharge' && canViewRecharge.value) {
      orderKind.value = 'recharge';
      return;
    }
    if (tab === 'redemption' && canViewRedemption.value) {
      orderKind.value = 'redemption';
    }
  },
  { immediate: true }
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
    return;
  }
  try {
    const res = await listRefundReviews(1, 1, { state: 'PENDING_REVIEW' });
    pendingReviewCount.value = Number(res.pending_count ?? 0);
  } catch {
    // 角标预取失败不阻断默认页签展示
  }
};

onMounted(() => {
  if (canViewRefundReview.value && !showRefundReview.value) {
    void loadPendingReviewCount();
  }
});

const activeStatus = computed(() => (activeTab.value === 'ALL' ? '' : activeTab.value));
const handleStatusUpdate = (status: string) => {
  activeTab.value = status || 'ALL';
};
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
