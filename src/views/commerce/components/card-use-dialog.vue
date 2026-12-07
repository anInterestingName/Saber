<template>
  <app-dialog
    :model-value="modelValue"
    :title="dialogTitle"
    size="lg"
    :failed="Boolean(orderError) && !orderLoading && !activeOrder"
    @update:model-value="handleVisibleChange"
    @retry="initializeDialog"
    @close="resetSessionState"
  >
    <template #failed="{ retry }">
      <el-result status="error" :title="orderError || t('common.loadFailed')">
        <template #extra>
          <el-button type="primary" :disabled="orderLoading" @click="retry">
            {{ t('commerce.cardUsage.retryLoad') }}
          </el-button>
        </template>
      </el-result>
    </template>

    <div v-if="orderLoading && !activeOrder" class="card-use-loading">
      <el-skeleton :rows="5" animated />
    </div>

    <template v-else-if="activeOrder">
      <section v-if="mode === 'post-order'" class="success-banner">
        <div class="success-banner__main">
          <div class="success-banner__badge">
            <el-icon><Check /></el-icon>
          </div>
          <div class="success-banner__body">
            <div class="success-banner__title">{{ t('commerce.cardUsage.postOrderTitle') }}</div>
            <div class="success-banner__meta">
              <span>{{ activeOrder.item.product_name }} · {{ activeOrder.item.sku_name }}</span>
              <span class="saber-mono">x{{ activeOrder.item.quantity }}</span>
              <span class="saber-mono">{{ formatBalanceMoney(activeOrder.order.total_points) }}</span>
            </div>
            <div class="success-banner__order">
              {{ t('commerce.cardUsage.orderNoLabel') }}:
              <span class="saber-mono">{{ activeOrder.order.order_no }}</span>
            </div>
          </div>
        </div>
      </section>

      <card-use-workspace
        :order="activeOrder"
        :can-deliver="canDeliver"
        :auto-reveal="mode === 'order-use'"
        @usage-updated="payload => emit('usage-updated', payload)"
      />
    </template>

    <template #footer>
      <div class="card-use-footer">
        <el-button v-if="activeOrder" plain @click="handleViewDetail">
          {{ t('commerce.cardUsage.viewOrderDetail') }}
        </el-button>
        <el-button v-if="mode === 'post-order'" plain @click="handleViewOrders">
          {{ t('commerce.shop.viewMyOrders') }}
        </el-button>
        <el-button type="primary" @click="handleVisibleChange(false)">
          {{ mode === 'post-order' ? t('commerce.cardUsage.continueShopping') : t('commerce.cardUsage.closeDialog') }}
        </el-button>
      </div>
    </template>
  </app-dialog>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Check } from '@element-plus/icons-vue';
import AppDialog from '@/components/app-dialog/main.vue';
import { getOrder, type OrderDetail } from '@/api/commerce/selfService';
import { getAuthSession, isSessionCurrent, subscribeAuthSession } from '@/utils/session';
import { formatBalanceMoney } from '../selfServicePresentation';
import CardUseWorkspace from './card-use-workspace.vue';

const props = withDefaults(
  defineProps<{
    modelValue: boolean;
    mode: 'post-order' | 'order-use';
    order?: OrderDetail | null;
    orderId?: string;
    canDeliver: boolean;
  }>(),
  {
    order: null,
    orderId: '',
  }
);

const emit = defineEmits<{
  'update:modelValue': [value: boolean];
  'usage-updated': [payload: { orderId: string; cardUsedCount: number }];
  'view-detail': [orderId: string];
  'view-orders': [];
}>();

const { t } = useI18n();

const fetchedOrder = ref<OrderDetail | null>(null);
const orderLoading = ref(false);
const orderError = ref('');
let requestToken = 0;

const targetOrderId = computed(() => props.order?.order.id || props.orderId || '');
const activeOrder = computed<OrderDetail | null>(() => {
  if (props.order && (!props.orderId || props.order.order.id === props.orderId)) {
    return props.order;
  }
  return fetchedOrder.value;
});

const dialogTitle = computed(() =>
  props.mode === 'post-order'
    ? t('commerce.cardUsage.postOrderDialogTitle')
    : t('commerce.cardUsage.useDialogTitle')
);

const resetSessionState = () => {
  requestToken += 1;
  fetchedOrder.value = null;
  orderLoading.value = false;
  orderError.value = '';
};

const initializeDialog = async () => {
  const id = targetOrderId.value;
  if (!props.modelValue || !id) return;
  resetSessionState();
  const token = requestToken;
  const generation = getAuthSession()?.generation;

  const needsOrderFetch = !(props.order && (!props.orderId || props.order.order.id === props.orderId));
  if (needsOrderFetch) {
    orderLoading.value = true;
    orderError.value = '';
    try {
      const detail = await getOrder(true, id);
      if (token !== requestToken || !isSessionCurrent(generation)) return;
      fetchedOrder.value = detail;
    } catch (err) {
      if (token !== requestToken || !isSessionCurrent(generation)) return;
      orderError.value = err instanceof Error ? err.message : t('commerce.cardUsage.loadFailed');
    } finally {
      if (token === requestToken) {
        orderLoading.value = false;
      }
    }
  }
};

watch(
  () => [props.modelValue, props.orderId, props.order?.order.id, props.mode],
  ([visible]) => {
    if (visible) {
      void initializeDialog();
    } else {
      resetSessionState();
    }
  },
  { immediate: true }
);

const unsubscribe = subscribeAuthSession(session => {
  if (!session) {
    resetSessionState();
    if (props.modelValue) {
      emit('update:modelValue', false);
    }
  }
});

onBeforeUnmount(() => {
  unsubscribe();
  resetSessionState();
});

const handleVisibleChange = (value: boolean) => emit('update:modelValue', value);

const handleViewDetail = () => {
  const id = targetOrderId.value;
  if (!id) return;
  emit('update:modelValue', false);
  emit('view-detail', id);
};

const handleViewOrders = () => {
  emit('update:modelValue', false);
  emit('view-orders');
};
</script>

<style scoped>
.card-use-loading {
  padding: var(--saber-space-4) 0;
}

.success-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4);
  margin-bottom: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
}

.success-banner__main {
  display: flex;
  align-items: flex-start;
  gap: var(--saber-space-3);
  min-width: 0;
}

.success-banner__badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--saber-control-height-small);
  height: var(--saber-control-height-small);
  flex-shrink: 0;
  border-radius: var(--saber-radius-round);
  background: var(--saber-status-success-soft);
  color: var(--saber-status-success-text);
}

.success-banner__body {
  display: grid;
  gap: var(--saber-space-1);
  min-width: 0;
}

.success-banner__title {
  font-size: var(--saber-font-size-base);
  font-weight: 600;
  color: var(--saber-text-primary);
}

.success-banner__meta,
.success-banner__order {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
}

.card-use-footer {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--saber-space-2);
}

.card-use-footer .el-button + .el-button {
  margin-left: 0;
}
</style>
