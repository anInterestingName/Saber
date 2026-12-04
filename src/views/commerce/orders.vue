<template>
  <page-container
    layout="workspace"
    :title="t('commerce.orders.adminPageTitle')"
    :description="t('commerce.orders.adminPageDesc')"
    :show-breadcrumb="false"
  >
    <template v-if="canViewRedemption || canViewRecharge" #actions>
      <el-button :icon="Refresh" :loading="activeLoading" @click="refreshOrders">
        {{ t('common.refresh') }}
      </el-button>
    </template>

    <template v-if="canViewRedemption || canViewRecharge" #tabs>
      <el-tabs v-if="canViewRedemption && canViewRecharge" v-model="orderKind">
        <el-tab-pane :label="t('commerce.recharge.redemptionOrders')" name="redemption" />
        <el-tab-pane :label="t('commerce.recharge.adminTitle')" name="recharge" />
      </el-tabs>
      <orders-status-tabs
        v-if="canViewRedemption && !showRecharge"
        v-model="activeTab"
        :counts="statusCounts"
      />
    </template>

    <orders-list
      v-if="canViewRedemption && !showRecharge"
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
    <el-result v-else icon="warning" :title="t('common.errorPage.forbiddenTitle')" />
  </page-container>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Refresh } from '@element-plus/icons-vue';
import type { OrderStatusCounts } from '@/api/commerce/selfService';
import PageContainer from '@/components/page-container/main.vue';
import { useUserStore } from '@/store/user';
import { useCommerceAction } from './adminSupport';
import OrdersList from './components/orders-list.vue';
import OrdersStatusTabs from './components/orders-status-tabs.vue';
import RechargeOrders from './components/recharge-orders.vue';

const { t } = useI18n();
const user = useUserStore();
const canViewRedemption = useCommerceAction('order:view');
const canViewRecharge = computed(() => user.permission['commerce:payment:recharge:view'] === true);
const orderKind = ref<'redemption' | 'recharge'>(
  !canViewRedemption.value && canViewRecharge.value ? 'recharge' : 'redemption'
);
const showRecharge = computed(
  () => canViewRecharge.value && (orderKind.value === 'recharge' || !canViewRedemption.value)
);
const rechargeOrders = ref<InstanceType<typeof RechargeOrders>>();
const activeTab = ref('ALL');
const ordersLoading = ref(false);
const rechargeLoading = ref(false);
const activeLoading = computed(() =>
  showRecharge.value ? rechargeLoading.value : ordersLoading.value
);
const statusCounts = ref<OrderStatusCounts>();
const ordersListRef = ref<InstanceType<typeof OrdersList>>();

watch([canViewRedemption, canViewRecharge], () => {
  if (orderKind.value === 'redemption' && !canViewRedemption.value && canViewRecharge.value) {
    orderKind.value = 'recharge';
  } else if (orderKind.value === 'recharge' && !canViewRecharge.value && canViewRedemption.value) {
    orderKind.value = 'redemption';
  }
});

watch(showRecharge, isRecharge => {
  if (isRecharge) ordersLoading.value = false;
  else rechargeLoading.value = false;
});

const activeStatus = computed(() => (activeTab.value === 'ALL' ? '' : activeTab.value));
const handleStatusUpdate = (status: string) => {
  activeTab.value = status || 'ALL';
};
const refreshOrders = () => {
  if (activeLoading.value) return;
  if (showRecharge.value) {
    void rechargeOrders.value?.refresh();
    return;
  }
  if (canViewRedemption.value) {
    void ordersListRef.value?.refresh();
  }
};
</script>
