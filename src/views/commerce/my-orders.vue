<template>
  <page-container
    layout="content"
    :title="t('commerce.orders.myOrdersTitle')"
    :description="t('commerce.orders.myOrdersDesc')"
    :show-breadcrumb="false"
  >
    <template #actions>
      <el-button :icon="Refresh" :loading="listLoading" @click="refreshOrders">
        {{ t('common.refresh') }}
      </el-button>
    </template>

    <template #tabs>
      <status-tabs v-model="activeTab" :items="statusTabItems" />
    </template>

    <orders-list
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
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { Refresh } from '@element-plus/icons-vue';
import type { OrderStatusCounts } from '@/api/commerce/selfService';
import PageContainer from '@/components/page-container/main.vue';
import StatusTabs from '@/components/status-tabs/main.vue';
import OrdersList from './components/orders-list.vue';
import { toOrderStatusTabs } from './selfServicePresentation';

const { t } = useI18n();
const activeTab = ref('ALL');
const listLoading = ref(false);
const statusCounts = ref<OrderStatusCounts>();
const statusTabItems = computed(() => toOrderStatusTabs(statusCounts.value));
const ordersListRef = ref<InstanceType<typeof OrdersList>>();

const activeStatus = computed(() => (activeTab.value === 'ALL' ? '' : activeTab.value));
const handleStatusUpdate = (status: string) => {
  activeTab.value = status || 'ALL';
};
const refreshOrders = () => {
  void ordersListRef.value?.refresh();
};
</script>
