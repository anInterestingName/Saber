<template>
  <page-container
    layout="content"
    :title="t('commerce.orders.myOrdersTitle')"
    :description="t('commerce.orders.myOrdersDesc')"
    :show-breadcrumb="false"
  >
    <template #actions>
      <el-button :icon="Refresh" :loading="activeLoading" @click="refreshOrders">
        {{ t('common.refresh') }}
      </el-button>
    </template>

    <template #tabs>
      <status-tabs v-model="activeTab" :items="statusTabItems" />
    </template>

    <el-alert
      v-if="showUnpaidBanner"
      type="warning"
      show-icon
      :closable="false"
      :title="t('commerce.orders.unpaidBannerTitle', { count: unpaidDirectCount })"
      class="my-orders-unpaid-banner"
    >
      <template #default>
        <el-button link type="primary" @click="goToUnpaidTab">
          {{ t('commerce.orders.unpaidBannerAction') }}
        </el-button>
      </template>
    </el-alert>

    <direct-purchase-list
      v-if="isDirectView"
      ref="directPurchaseListRef"
      :target-id="targetDirectId"
      @update:loading="val => (directLoading = val)"
      @update:unpaid-count="count => (unpaidDirectCount = count)"
      @clear-target="clearDirectTarget"
    />

    <orders-list
      v-else
      ref="ordersListRef"
      personal
      :status="activeStatus"
      @update:status="handleStatusUpdate"
      @update:status-counts="counts => (statusCounts = counts)"
      @update:loading="val => (listLoading = val)"
    />
  </page-container>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import { Refresh } from '@element-plus/icons-vue';
import { listMyDirectPurchases } from '@/api/commerce/payment';
import type { OrderStatusCounts } from '@/api/commerce/selfService';
import PageContainer from '@/components/page-container/main.vue';
import StatusTabs from '@/components/status-tabs/main.vue';
import { useUserStore } from '@/store/user';
import { getAuthSession, isSessionCurrent } from '@/utils/session';
import { useCommerceAction } from './adminSupport';
import DirectPurchaseList from './components/direct-purchase-list.vue';
import OrdersList from './components/orders-list.vue';
import { toBuyerOrderStatusTabs } from './selfServicePresentation';

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const user = useUserStore();

const canDirectPayView = useCommerceAction('shop:redeem');
const activeTab = ref('ALL');
const targetDirectId = ref('');
const listLoading = ref(false);
const directLoading = ref(false);
const statusCounts = ref<OrderStatusCounts>();
const unpaidDirectCount = ref<number>();
const ordersListRef = ref<InstanceType<typeof OrdersList>>();
const directPurchaseListRef = ref<InstanceType<typeof DirectPurchaseList>>();

const isDirectView = computed(() => canDirectPayView.value && activeTab.value === 'DIRECT');
const activeLoading = computed(() => (isDirectView.value ? directLoading.value : listLoading.value));
const showUnpaidBanner = computed(
  () => canDirectPayView.value && activeTab.value === 'ALL' && (unpaidDirectCount.value ?? 0) > 0
);

const statusTabItems = computed(() =>
  toBuyerOrderStatusTabs({
    counts: statusCounts.value,
    unpaidDirectCount: unpaidDirectCount.value,
    canDirectPayView: canDirectPayView.value,
  })
);

const goToUnpaidTab = () => {
  if (!canDirectPayView.value) return;
  activeTab.value = 'DIRECT';
};

const activeStatus = computed(() =>
  activeTab.value === 'ALL' || activeTab.value === 'DIRECT' ? '' : activeTab.value
);

const handleStatusUpdate = (status: string) => {
  if (activeTab.value === 'DIRECT') return;
  activeTab.value = status || 'ALL';
};

const prefetchUnpaidDirectCount = async () => {
  if (!canDirectPayView.value) {
    unpaidDirectCount.value = undefined;
    return;
  }
  const generation = getAuthSession()?.generation;
  if (!generation) return;
  try {
    const res = await listMyDirectPurchases(1, 50, { intent_state: 'UNPAID' });
    if (!isSessionCurrent(generation)) return;
    const nowMs = Date.now();
    unpaidDirectCount.value = (res.records ?? []).filter(item => {
      const expiresAt = Date.parse(item.expires_at);
      return !Number.isFinite(expiresAt) || expiresAt > nowMs;
    }).length;
  } catch {
    // 预取未过期待支付计数失败不阻断订单列表
  }
};

const clearDirectRouteQuery = (clearView: boolean) => {
  const hasView = Boolean(route.query.view);
  const hasId = Boolean(route.query.id);
  if ((!clearView || !hasView) && !hasId) return;
  const nextQuery = { ...route.query };
  if (clearView) delete nextQuery.view;
  delete nextQuery.id;
  void router.replace({ query: nextQuery });
};

const clearDirectTarget = () => {
  targetDirectId.value = '';
  clearDirectRouteQuery(false);
};

watch(
  () => [route.query.view, route.query.id, canDirectPayView.value] as const,
  ([rawView, rawId, allowed]) => {
    const view = (Array.isArray(rawView) ? rawView[0] : rawView)?.trim() || '';
    const id = (Array.isArray(rawId) ? rawId[0] : rawId)?.trim() || '';
    if (view === 'direct' && allowed) {
      activeTab.value = 'DIRECT';
      targetDirectId.value = id;
    }
  },
  { immediate: true }
);

watch(activeTab, next => {
  if (next === 'DIRECT') {
    directLoading.value = false;
    return;
  }
  targetDirectId.value = '';
  clearDirectRouteQuery(true);
});

watch(
  () => [user.tenantId, user.userInfo?.userId, canDirectPayView.value],
  () => {
    void prefetchUnpaidDirectCount();
  }
);

onMounted(() => {
  if (!isDirectView.value) {
    void prefetchUnpaidDirectCount();
  }
});

const refreshOrders = () => {
  if (isDirectView.value) {
    void directPurchaseListRef.value?.refresh();
    return;
  }
  void ordersListRef.value?.refresh();
  void prefetchUnpaidDirectCount();
};
</script>

<style scoped>
.my-orders-unpaid-banner {
  margin-bottom: var(--saber-space-4);
}
</style>
