<template>
  <search-panel
    v-if="!personal"
    :model="searchPanelModel"
    label-width="auto"
    :loading="loading"
    @search="searchOrders"
    @reset="resetOrders"
  >
    <el-col :xs="24" :sm="12" :md="6">
      <el-form-item :label="t('commerce.orders.orderNo')" prop="order_no">
        <el-input
          v-model.trim="filters.order_no"
          :placeholder="t('commerce.orders.orderNoPlaceholder')"
          clearable
        />
      </el-form-item>
    </el-col>
    <el-col :xs="24" :sm="12" :md="6">
      <el-form-item :label="t('commerce.orders.buyer')" prop="buyer_id">
        <el-select
          v-model="filters.buyer_id"
          :placeholder="t('commerce.orders.buyerSearch')"
          :loading="buyerOptionsLoading"
          :no-data-text="
            buyerOptionsFailed ? t('commerce.orders.buyerSearchUnavailable') : undefined
          "
          :remote-method="searchBuyers"
          filterable
          remote
          clearable
          default-first-option
        >
          <el-option
            v-for="item in buyerOptions"
            :key="item.value"
            :value="item.value"
            :label="item.label"
          />
        </el-select>
      </el-form-item>
    </el-col>
    <el-col :xs="24" :sm="12" :md="6">
      <el-form-item :label="t('commerce.orders.paymentMethodLabel')" prop="settlement_method">
        <el-select
          v-model="filters.settlement_method"
          :placeholder="t('commerce.orders.allPaymentMethods')"
          clearable
        >
          <el-option
            v-for="item in settlementMethodOptions"
            :key="item.value"
            :value="item.value"
            :label="item.label"
          />
        </el-select>
      </el-form-item>
    </el-col>
    <el-col :xs="24" :sm="12" :md="6">
      <el-form-item :label="t('commerce.orders.completedTime')" prop="dates">
        <el-date-picker
          v-model="dates"
          type="datetimerange"
          :shortcuts="dateShortcuts"
          :start-placeholder="t('commerce.common.startTime')"
          :end-placeholder="t('commerce.common.endTime')"
          class="orders-date-range"
        />
      </el-form-item>
    </el-col>
  </search-panel>

  <list-panel title="" :failed="failed" :loading="loading" @retry="load">
    <status-tabs
      v-if="!personal"
      :model-value="statusTabValue"
      :items="orderStatusTabItems"
      class="orders-list-status-tabs"
      @update:model-value="handleStatusTabChange"
    />
    <div v-if="personal" class="personal-orders-shell">
      <section class="personal-orders-filters" :aria-label="t('commerce.orders.filterAria')">
        <div class="time-presets" role="group" :aria-label="t('commerce.orders.timeRangeAria')">
          <el-button
            v-for="preset in timePresets"
            :key="preset.value"
            size="small"
            round
            :type="timePreset === preset.value ? 'primary' : 'default'"
            :plain="timePreset !== preset.value"
            :disabled="loading"
            @click="selectTimePreset(preset.value)"
          >
            {{ preset.label }}
          </el-button>
          <el-date-picker
            v-if="timePreset === 'custom'"
            v-model="dates"
            type="datetimerange"
            size="small"
            :start-placeholder="t('commerce.common.startTime')"
            :end-placeholder="t('commerce.common.endTime')"
            @change="searchOrders"
          />
        </div>
        <div class="personal-orders-head__tools">
          <el-input
            v-model.trim="filters.order_no"
            :prefix-icon="Search"
            :placeholder="t('commerce.orders.orderNoSearchPlaceholder')"
            clearable
            class="orders-search-input"
            @keyup.enter="searchOrders"
            @clear="searchOrders"
          />
          <el-button type="primary" :loading="loading" @click="searchOrders">
            {{ t('common.query') }}
          </el-button>
        </div>
      </section>
    </div>

    <div v-if="activeFilterChips.length" class="active-filter-bar">
      <span class="active-filter-bar__label">{{ t('commerce.orders.activeFiltersLabel') }}</span>
      <el-tag
        v-for="chip in activeFilterChips"
        :key="chip.key"
        size="small"
        type="primary"
        effect="light"
        closable
        @close="clearFilterChip(chip.key)"
      >
        {{ chip.label }}
      </el-tag>
    </div>

    <div class="orders-table-meta">
      <span class="orders-table-meta__count saber-mono">
        {{ t('commerce.orders.totalCountSummary', { count: page.total }) }}
      </span>
      <span class="orders-table-meta__hint">{{ t('commerce.orders.clickRowHint') }}</span>
    </div>

    <div class="orders-table-desktop" :class="{ 'orders-table-desktop--personal': personal }">
      <el-table
        ref="tableRef"
        v-loading="loading"
        :data="data"
        row-key="id"
        highlight-current-row
        :current-row-key="visible ? selectedId : undefined"
        @row-click="handleRowClick"
      >
      <el-table-column :label="t('commerce.orders.orderInfoColumn')" min-width="245">
        <template #default="{ row }">
          <div class="order-info-cell">
            <div class="order-no-cell">
              <el-button
                link
                :type="personal ? 'default' : 'primary'"
                class="saber-mono"
                :class="{ 'order-no-link--quiet': personal }"
                @click.stop="open(row.id)"
              >
                {{ row.order_no }}
              </el-button>
              <el-tooltip :content="t('common.copy')" placement="top">
                <el-button
                  link
                  :icon="CopyDocument"
                  size="small"
                  :aria-label="t('common.copy')"
                  @click.stop="copyOrderNo(row.order_no)"
                />
              </el-tooltip>
            </div>
            <div class="order-tags-row">
              <template v-if="personal">
                <span v-if="row.delivery_type" class="order-meta-muted">
                  {{ deliveryTypeMeta(row.delivery_type).label }}
                </span>
              </template>
              <template v-else>
                <status-tag
                  v-if="row.delivery_type"
                  variant="category"
                  :label="deliveryTypeMeta(row.delivery_type).label"
                />
                <status-tag
                  :type="row.refundable ? 'success' : 'warning'"
                  :label="
                    t(
                      row.refundable
                        ? 'commerce.orders.refundableTag'
                        : 'commerce.orders.nonRefundableTag'
                    )
                  "
                />
                <status-tag
                  v-if="row.failure_code"
                  tone="danger"
                  :dot="false"
                  :label="row.failure_code"
                  class="saber-mono"
                />
              </template>
            </div>
          </div>
        </template>
      </el-table-column>

      <el-table-column
        :label="t('commerce.orders.productAndSku')"
        min-width="240"
      >
        <template #default="{ row }">
          <div v-if="row.product_name" class="order-summary-cell">
            <product-cover-thumb
              :cover-url="row.cover_url"
              :delivery-type="row.delivery_type"
              :alt="t('commerce.orders.coverSnapshotAlt', { product: row.product_name })"
              size="xs"
              ratio="4/3"
              class="order-summary-cell__cover"
            />
            <div class="order-summary-cell__info">
              <span class="order-summary-cell__name" :title="row.product_name">
                {{ row.product_name }}
              </span>
              <span class="order-summary-cell__meta">
                <span
                  class="order-summary-cell__sku"
                  :title="row.sku_name || t('commerce.orders.defaultSku')"
                >
                  {{ row.sku_name || t('commerce.orders.defaultSku') }}
                </span>
                <span v-if="row.quantity" class="qty-pill saber-mono">× {{ row.quantity }}</span>
              </span>
            </div>
          </div>
          <span v-else>—</span>
        </template>
      </el-table-column>

      <el-table-column v-if="!personal" prop="buyer_id" :label="t('commerce.orders.buyer')" min-width="225">
        <template #default="{ row }">
          <div class="buyer-cell">
            <div class="buyer-cell__primary">
              <display-label :value="row.buyer_id" :items="row.translations?.buyer_id?.items" />
              <span
                v-if="row.buyer_account && row.buyer_account !== row.translations?.buyer_id?.items?.[0]?.label"
                class="buyer-cell__account saber-mono"
              >
                {{ row.buyer_account }}
              </span>
            </div>
            <div class="buyer-cell__secondary">
              <span class="buyer-cell__id saber-mono">{{ row.buyer_id }}</span>
              <el-tooltip :content="t('common.copy')" placement="top">
                <el-button
                  link
                  :icon="CopyDocument"
                  size="small"
                  :aria-label="t('common.copy')"
                  @click.stop="copyBuyerId(row.buyer_id)"
                />
              </el-tooltip>
              <el-tooltip :content="t('commerce.orders.filterByBuyer')" placement="top">
                <el-button
                  link
                  type="primary"
                  :icon="Filter"
                  size="small"
                  :aria-label="t('commerce.orders.filterByBuyer')"
                  @click.stop="filterByBuyer(row as Order)"
                />
              </el-tooltip>
            </div>
          </div>
        </template>
      </el-table-column>

      <el-table-column :label="t('commerce.orders.paidPoints')" :min-width="personal ? 185 : 230">
        <template #default="{ row }">
          <div class="payment-cell">
            <div class="payment-cell__top">
              <span class="payment-cell__amount saber-mono">
                {{ formatBalanceMoney(row.total_points) }}
              </span>
              <span v-if="personal" class="order-meta-muted">
                {{ orderPaymentMethodMeta(row as Order).label }}
              </span>
              <status-tag
                v-else
                variant="category"
                :label="orderPaymentMethodMeta(row as Order).label"
              />
            </div>
            <div
              v-if="!personal || orderPaymentMethodMeta(row as Order).method !== 'BALANCE'"
              class="payment-cell__breakdown saber-mono"
            >
              {{ orderPaymentMethodMeta(row as Order).breakdownText }}
            </div>
            <div v-if="!personal && row.recharge_id" class="payment-cell__recharge">
              <span class="payment-cell__recharge-label">
                {{ t('commerce.orders.rechargeIdLabel') }}:
              </span>
              <span class="saber-mono payment-cell__recharge-id">{{ row.recharge_id }}</span>
            </div>
          </div>
        </template>
      </el-table-column>

      <el-table-column :label="t('commerce.orders.fulfillmentStatus')" min-width="140">
        <template #default="{ row }">
          <status-tag
            :type="orderFulfillmentMeta(row, personal).tagType"
            :label="orderFulfillmentMeta(row, personal).label"
          />
          <div
            v-if="row.renewal_status === 'RESERVED' && row.reservation"
            class="fulfillment-subtext saber-mono"
          >
            {{ formatEpoch(row.reservation.starts_at) }}
          </div>
          <div v-else-if="row.renewed_expires_at" class="fulfillment-subtext saber-mono">
            {{ formatEpoch(row.renewed_expires_at) }}
          </div>
          <div
            v-if="personal && row.vpn_change_action && vpnChangeActionLabel(row.vpn_change_action)"
            class="fulfillment-subtext"
          >
            {{ vpnChangeActionLabel(row.vpn_change_action) }}
          </div>
          <div
            v-if="personal && !row.cancelable && row.cancel_blocked_reason && (row.delivery_type === 'SERVICE' || row.vpn_change_action)"
            class="fulfillment-subtext"
          >
            {{ vpnCancelBlockedReasonText(row.cancel_blocked_reason) }}
          </div>
          <div
            v-if="!personal && settlementRefundMeta(row.settlement_status)"
            class="fulfillment-subtext"
          >
            <status-tag
              :type="settlementRefundMeta(row.settlement_status)?.tagType"
              :label="settlementRefundMeta(row.settlement_status)?.label"
            />
          </div>
          <div
            v-else-if="personal && settlementRefundMeta(row.settlement_status)"
            class="fulfillment-subtext"
          >
            {{ settlementRefundMeta(row.settlement_status)?.label }}
          </div>
          <div
            v-if="personal && row.delivery_type === 'CARD' && row.fulfillment_status === 'DELIVERED'"
            class="fulfillment-subtext saber-mono"
          >
            {{
              cardUsageProgressMeta(row.quantity, row.card_used_count).allUsed
                ? t('commerce.orders.cardAllUsed')
                : t('commerce.orders.cardUsageProgress', {
                    used: cardUsageProgressMeta(row.quantity, row.card_used_count).used,
                    total: cardUsageProgressMeta(row.quantity, row.card_used_count).total,
                  })
            }}
          </div>
        </template>
      </el-table-column>

      <el-table-column :label="t('commerce.orders.completedTime')" min-width="175">
        <template #default="{ row }">
          <span class="saber-mono">{{ formatDateTime(row.completed_time) }}</span>
        </template>
      </el-table-column>

        <el-table-column
          :label="t('common.actions')"
          :width="personal ? 116 : 96"
          fixed="right"
          align="center"
        >
          <template #default="{ row }">
            <div :class="{ 'orders-row-actions--personal': personal }" @click.stop>
              <row-actions
                :show-edit="false"
                :show-delete="false"
                :actions="orderRowActions(row as Order)"
                @action="key => handleOrderRowAction(key, row as Order)"
              />
            </div>
          </template>
        </el-table-column>

        <template #empty>
          <el-empty
            :description="
              hasActiveFilters ? t('commerce.orders.emptyFiltered') : t('commerce.orders.emptyAll')
            "
          >
            <el-button v-if="hasActiveFilters" @click="resetOrders">
              {{ t('commerce.orders.clearFilters') }}
            </el-button>
          </el-empty>
        </template>
      </el-table>
    </div>

    <div v-if="personal" v-loading="loading" class="personal-order-cards">
      <template v-if="data.length">
        <article
          v-for="row in data"
          :key="`card-${row.id}`"
          class="personal-order-card"
          role="button"
          tabindex="0"
          @click="open(row.id)"
          @keydown.enter.space.prevent="open(row.id)"
        >
          <div class="personal-order-card__top">
            <div class="order-no-cell">
              <span class="personal-order-card__no saber-mono">{{ row.order_no }}</span>
              <el-button
                link
                :icon="CopyDocument"
                size="small"
                :aria-label="t('common.copy')"
                @click.stop="copyOrderNo(row.order_no)"
              />
            </div>
            <status-tag
              :type="orderFulfillmentMeta(row, true).tagType"
              :label="orderFulfillmentMeta(row, true).label"
            />
          </div>

          <div class="personal-order-card__body">
            <div class="personal-order-card__product-row">
              <product-cover-thumb
                :cover-url="row.cover_url"
                :delivery-type="row.delivery_type"
                :alt="
                  t('commerce.orders.coverSnapshotAlt', {
                    product: row.product_name || row.order_no,
                  })
                "
                size="sm"
                ratio="4/3"
                class="personal-order-card__cover"
              />
              <div class="personal-order-card__product-info">
                <strong class="personal-order-card__product">
                  {{ row.product_name || row.order_no }}
                </strong>
                <div class="personal-order-card__meta">
                  <span v-if="row.delivery_type">{{ deliveryTypeMeta(row.delivery_type).label }}</span>
                  <span>{{ row.sku_name || t('commerce.orders.defaultSku') }}</span>
                  <span v-if="row.quantity" class="qty-pill saber-mono">× {{ row.quantity }}</span>
                </div>
              </div>
            </div>
            <div
              v-if="
                settlementRefundMeta(row.settlement_status) ||
                (row.delivery_type === 'CARD' && row.fulfillment_status === 'DELIVERED') ||
                (!row.cancelable && row.cancel_blocked_reason && (row.delivery_type === 'SERVICE' || row.vpn_change_action))
              "
              class="personal-order-card__subtext"
            >
              <span v-if="settlementRefundMeta(row.settlement_status)">
                {{ settlementRefundMeta(row.settlement_status)?.label }}
              </span>
              <span
                v-if="!row.cancelable && row.cancel_blocked_reason && (row.delivery_type === 'SERVICE' || row.vpn_change_action)"
              >
                {{ vpnCancelBlockedReasonText(row.cancel_blocked_reason) }}
              </span>
              <span
                v-if="row.delivery_type === 'CARD' && row.fulfillment_status === 'DELIVERED'"
                class="saber-mono"
              >
                {{
                  cardUsageProgressMeta(row.quantity, row.card_used_count).allUsed
                    ? t('commerce.orders.cardAllUsed')
                    : t('commerce.orders.cardUsageProgress', {
                        used: cardUsageProgressMeta(row.quantity, row.card_used_count).used,
                        total: cardUsageProgressMeta(row.quantity, row.card_used_count).total,
                      })
                }}
              </span>
            </div>
          </div>

          <div class="personal-order-card__footer">
            <div class="personal-order-card__summary">
              <div class="personal-order-card__payment">
                <span class="payment-cell__amount saber-mono">
                  {{ formatBalanceMoney(row.total_points) }}
                </span>
                <span class="order-meta-muted">{{ orderPaymentMethodMeta(row).label }}</span>
              </div>
              <span
                v-if="orderPaymentMethodMeta(row).method !== 'BALANCE'"
                class="payment-cell__breakdown saber-mono"
              >
                {{ orderPaymentMethodMeta(row).breakdownText }}
              </span>
              <span class="personal-order-card__time saber-mono">{{
                formatDateTime(row.completed_time)
              }}</span>
            </div>
            <div class="personal-order-card__actions" @click.stop>
              <el-button
                v-if="isPersonalCardDelivered(row)"
                type="primary"
                size="small"
                @click="openCardUse(row.id)"
              >
                {{
                  cardUsageProgressMeta(row.quantity, row.card_used_count).allUsed
                    ? t('commerce.orders.viewCardAction')
                    : t('commerce.orders.useCardAction')
                }}
              </el-button>
              <el-button
                v-else-if="
                  canViewSubscriptions &&
                  row.delivery_type === 'SERVICE' &&
                  row.fulfillment_status === 'DELIVERED'
                "
                link
                type="primary"
                size="small"
                @click="goToSubscriptions"
              >
                {{ t('commerce.orders.goToVpnSubscriptionsShort') }}
              </el-button>
              <el-button
                v-else-if="isPersonalFileDelivered(row)"
                type="primary"
                size="small"
                :loading="Boolean(downloadingOrderMap[row.id])"
                @click="downloadOrderFile(row.id)"
              >
                {{ t('commerce.orders.downloadFile') }}
              </el-button>
              <el-button
                v-if="row.cancelable && normalizeVpnCancelAction(row.cancel_action)"
                type="danger"
                plain
                size="small"
                :loading="Boolean(cancellingOrderMap[row.id])"
                @click="handleCancelVpnOrder(row)"
              >
                {{
                  normalizeVpnCancelAction(row.cancel_action) === 'CANCEL_DOWNGRADE'
                    ? t('commerce.orders.cancelVpnDowngrade')
                    : t('commerce.orders.cancelVpnRenewal')
                }}
              </el-button>
              <el-button
                v-if="canBuyAgain(row)"
                :type="hasPersonalPrimaryAction(row) ? 'default' : 'primary'"
                :plain="!hasPersonalPrimaryAction(row)"
                size="small"
                @click="buyAgain(row)"
              >
                {{ t('commerce.orders.buyAgain') }}
              </el-button>
              <el-button
                :type="hasPersonalPrimaryAction(row) || canBuyAgain(row) ? 'default' : 'primary'"
                :plain="!(hasPersonalPrimaryAction(row) || canBuyAgain(row))"
                size="small"
                @click="open(row.id)"
              >
                {{ t('commerce.orders.detailAction') }}
              </el-button>
            </div>
          </div>
        </article>
      </template>

      <el-empty
        v-else-if="!loading"
        :description="
          hasActiveFilters ? t('commerce.orders.emptyFiltered') : t('commerce.orders.emptyAll')
        "
      >
        <el-button v-if="hasActiveFilters" @click="resetOrders">
          {{ t('commerce.orders.clearFilters') }}
        </el-button>
      </el-empty>
    </div>

    <template #footer>
      <list-pagination
        :current-page="page.currentPage"
        :page-size="page.pageSize"
        :total="page.total"
        @change="paginate"
      />
    </template>
  </list-panel>

  <order-detail-drawer
    v-model="visible"
    :personal="personal"
    :order-id="selectedId"
    :can-deliver="canDeliver"
    :can-view-subscriptions="canViewSubscriptions"
    :can-reconcile="canReconcile"
    :can-view-recharge="effectiveCanViewRecharge"
    @refreshed="load"
    @open-card-use="openCardUseFromDrawer"
    @view-recharge="id => emit('view-recharge', id)"
  />

  <card-use-dialog
    v-if="personal"
    v-model="cardDialogVisible"
    mode="order-use"
    :order-id="cardDialogOrderId"
    :can-deliver="canDeliver"
    @usage-updated="handleCardUsageUpdated"
    @view-detail="open"
  />
</template>

<script setup lang="ts">
import { computed, onDeactivated, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import { CopyDocument, Filter, Search } from '@element-plus/icons-vue';
import type { TableInstance } from 'element-plus';
import { BladeBusinessError } from '@/axios';
import {
  cancelMyVpnOrder,
  getMyDelivery,
  getMyDownload,
  getOrderBuyerOptions,
  getOrders,
  type Order,
  type OrderStatusCounts,
  type SettlementMethod,
} from '@/api/commerce/selfService';
import DisplayLabel from '@/components/display-label/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import RowActions, { type RowActionItem } from '@/components/row-actions/main.vue';
import SearchPanel from '@/components/search-panel/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { usePagedList } from '@/composables/usePagedList';
import { useRemoteOptions } from '@/composables/useRemoteOptions';
import { useMyAssetStore } from '@/store/myAsset';
import { useUserStore } from '@/store/user';
import type { PaginationChange } from '@/types/list';
import { copyText } from '@/utils/clipboard';
import {
  confirmAction,
  showErrorMessage,
  showInfoMessage,
  showSuccessMessage,
} from '@/utils/feedback';
import type { TranslationItem } from '@/utils/displayLabels';
import { useCommerceAction } from '../adminSupport';
import {
  deliveryTypeMeta,
  formatBalanceMoney,
  formatDateTime,
  normalizeVpnCancelAction,
  orderFulfillmentMeta,
  orderPaymentMethodMeta,
  formatEpoch,
  settlementRefundMeta,
  toOrderStatusTabs,
  vpnCancelBlockedReasonText,
  vpnChangeActionLabel,
} from '../selfServicePresentation';
import StatusTabs from '@/components/status-tabs/main.vue';
import { cardUsageProgressMeta } from '../cardUsagePresentation';
import CardUseDialog from './card-use-dialog.vue';
import OrderDetailDrawer from './order-detail-drawer.vue';
import ProductCoverThumb from './product-cover-thumb.vue';

const props = withDefaults(
  defineProps<{
    personal: boolean;
    status?: string;
    canViewRecharge?: boolean;
  }>(),
  {
    status: '',
    canViewRecharge: undefined,
  }
);

const emit = defineEmits<{
  'update:status': [status: string];
  'update:statusCounts': [counts: OrderStatusCounts | undefined];
  'update:loading': [loading: boolean];
  'view-recharge': [rechargeId: string];
}>();

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const user = useUserStore();
const myAssetStore = useMyAssetStore();
const hasDeliveryAccess = useCommerceAction('me:delivery');
const canDeliver = computed(() => props.personal && hasDeliveryAccess.value);
const canReconcile = useCommerceAction('reconcile:view');
const effectiveCanViewRecharge = computed(
  () =>
    !props.personal &&
    (props.canViewRecharge ?? user.permission?.['commerce:payment:recharge:view'] === true)
);
const canViewSubscriptions = computed(() => user.permission?.['vpn:subscription:self'] === true);
const canViewShop = useCommerceAction('shop:view');
const goToSubscriptions = () => void router.push('/vpn/my-subscriptions');
const canBuyAgain = (row: Pick<Order, 'fulfillment_status'>) =>
  props.personal && canViewShop.value && row.fulfillment_status === 'DELIVERED';
const buyAgain = (row: Pick<Order, 'product_id' | 'sku_id'>) => {
  if (!canViewShop.value) return;
  const productId = row.product_id?.trim();
  if (!productId) {
    void router.push('/commerce/shop');
    return;
  }
  const skuId = row.sku_id?.trim();
  void router.push({
    path: '/commerce/shop',
    query: skuId ? { product: productId, sku: skuId } : { product: productId },
  });
};

type TimePreset = 'all' | 'today' | '7d' | '30d' | 'custom';
const timePresets = computed<Array<{ value: TimePreset; label: string }>>(() => [
  { value: 'all', label: t('commerce.orders.presetAll') },
  { value: 'today', label: t('commerce.orders.presetToday') },
  { value: '7d', label: t('commerce.orders.preset7d') },
  { value: '30d', label: t('commerce.orders.preset30d') },
  { value: 'custom', label: t('commerce.orders.presetCustom') },
]);

const buildShortcutRange = (days: number): [Date, Date] => {
  const end = new Date();
  const start = new Date();
  if (days === 0) {
    start.setHours(0, 0, 0, 0);
  } else {
    start.setTime(end.getTime() - days * 24 * 60 * 60 * 1000);
  }
  return [start, end];
};

const dateShortcuts = computed(() => [
  { text: t('commerce.orders.presetToday'), value: () => buildShortcutRange(0) },
  { text: t('commerce.orders.preset7d'), value: () => buildShortcutRange(7) },
  { text: t('commerce.orders.preset30d'), value: () => buildShortcutRange(30) },
]);

const settlementMethodOptions = computed<Array<{ value: SettlementMethod; label: string }>>(() => [
  { value: 'BALANCE', label: t('commerce.orders.paymentFilter.BALANCE') },
  { value: 'DIRECT_PAY', label: t('commerce.orders.paymentFilter.DIRECT_PAY') },
  { value: 'MIXED', label: t('commerce.orders.paymentFilter.MIXED') },
]);

const newFilters = () => ({
  order_no: '',
  buyer_id: '',
  fulfillment_status: props.status || '',
  settlement_method: '' as SettlementMethod | '',
});
const filters = ref(newFilters());
const buyerSearchText = ref('');
const pinnedBuyerOption = ref<TranslationItem | null>(null);
const {
  options: remoteBuyers,
  loading: buyerOptionsLoading,
  failed: buyerOptionsFailed,
  load: loadBuyerOptions,
  clear: clearBuyerOptions,
} = useRemoteOptions(getOrderBuyerOptions);

const buyerOptions = computed(() => {
  const merged = [...remoteBuyers.value];
  if (
    pinnedBuyerOption.value &&
    !merged.some(item => item.value === pinnedBuyerOption.value?.value)
  ) {
    merged.unshift(pinnedBuyerOption.value);
  }
  const value = buyerSearchText.value;
  if (
    /^[1-9]\d{0,18}$/.test(value) &&
    (value.length < 19 || value <= '9223372036854775807') &&
    !merged.some(item => item.value === value)
  ) {
    merged.push({ value, label: t('commerce.orders.buyerIdFilterChip', { value }) });
  }
  return merged;
});

const searchBuyers = (keyword: string) => {
  buyerSearchText.value = keyword.trim();
  if (buyerSearchText.value) return loadBuyerOptions(buyerSearchText.value);
  clearBuyerOptions();
};

const timePreset = ref<TimePreset>('all');
const dates = ref<[Date, Date] | null>(null);
const searchPanelModel = computed(() => ({
  ...filters.value,
  dates: dates.value,
}));
const statusCounts = ref<OrderStatusCounts>();

const resolveTimeRange = () => {
  if (timePreset.value === 'today') {
    const [start, end] = buildShortcutRange(0);
    return { from_time: start.toISOString(), to_time: end.toISOString() };
  }
  if (timePreset.value === '7d' || timePreset.value === '30d') {
    const days = timePreset.value === '7d' ? 7 : 30;
    const [start, end] = buildShortcutRange(days);
    return { from_time: start.toISOString(), to_time: end.toISOString() };
  }
  return {
    from_time: dates.value?.[0]?.toISOString() ?? '',
    to_time: dates.value?.[1]?.toISOString() ?? '',
  };
};

const hasActiveFilters = computed(
  () =>
    filters.value.order_no !== '' ||
    filters.value.buyer_id !== '' ||
    filters.value.fulfillment_status !== '' ||
    filters.value.settlement_method !== '' ||
    timePreset.value !== 'all' ||
    dates.value !== null
);

type FilterChipKey = 'order_no' | 'buyer_id' | 'settlement_method' | 'time';
const activeFilterChips = computed<Array<{ key: FilterChipKey; label: string }>>(() => {
  const chips: Array<{ key: FilterChipKey; label: string }> = [];
  if (filters.value.order_no) {
    chips.push({
      key: 'order_no',
      label: t('commerce.orders.orderNoFilterChip', { value: filters.value.order_no }),
    });
  }
  if (!props.personal && filters.value.buyer_id) {
    const matched = buyerOptions.value.find(item => item.value === filters.value.buyer_id);
    chips.push({
      key: 'buyer_id',
      label: t('commerce.orders.buyerFilterChip', {
        value: matched?.label || filters.value.buyer_id,
      }),
    });
  }
  if (!props.personal && filters.value.settlement_method) {
    const matched = settlementMethodOptions.value.find(
      item => item.value === filters.value.settlement_method
    );
    chips.push({
      key: 'settlement_method',
      label: `${t('commerce.orders.paymentMethodLabel')}：${matched?.label || filters.value.settlement_method}`,
    });
  }
  if (timePreset.value !== 'all' || dates.value !== null) {
    const presetLabel = timePresets.value.find(p => p.value === timePreset.value)?.label;
    const value =
      timePreset.value !== 'all' && timePreset.value !== 'custom' && presetLabel
        ? presetLabel
        : dates.value
          ? `${formatDateTime(dates.value[0].toISOString())} ~ ${formatDateTime(dates.value[1].toISOString())}`
          : '';
    if (value) {
      chips.push({
        key: 'time',
        label: t('commerce.orders.timeFilterChip', { value }),
      });
    }
  }
  return chips;
});

const { data, page, loading, failed, search, load, reset, changePage, changeSize } = usePagedList({
  createInitialQuery: () => ({
    order_no: '',
    buyer_id: '',
    fulfillment_status: props.status || '',
    settlement_method: '' as SettlementMethod | '',
    from_time: '',
    to_time: '',
  }),
  fetcher: (current, size, query) => getOrders(props.personal, current, size, query),
  resolveResponse: result => {
    statusCounts.value = result.status_counts;
    return result;
  },
});

const searchOrders = () =>
  search({
    ...filters.value,
    ...resolveTimeRange(),
  });

const selectStatus = (status: string) => {
  filters.value.fulfillment_status = status;
  emit('update:status', status);
  return searchOrders();
};

const statusTabValue = computed(() => filters.value.fulfillment_status || 'ALL');
const orderStatusTabItems = computed(() => toOrderStatusTabs(statusCounts.value));
const handleStatusTabChange = (tab: string) => {
  const next = tab === 'ALL' ? '' : tab;
  if (next === filters.value.fulfillment_status) return;
  void selectStatus(next);
};

const selectTimePreset = (preset: TimePreset) => {
  timePreset.value = preset;
  if (preset !== 'custom') {
    dates.value = null;
    return searchOrders();
  }
  return undefined;
};

const clearFilterChip = (key: FilterChipKey) => {
  if (key === 'order_no') {
    filters.value.order_no = '';
  } else if (key === 'buyer_id') {
    filters.value.buyer_id = '';
    pinnedBuyerOption.value = null;
  } else if (key === 'settlement_method') {
    filters.value.settlement_method = '';
  } else if (key === 'time') {
    timePreset.value = 'all';
    dates.value = null;
  }
  return searchOrders();
};

const resetOrders = () => {
  filters.value = { order_no: '', buyer_id: '', fulfillment_status: '', settlement_method: '' };
  pinnedBuyerOption.value = null;
  searchBuyers('');
  timePreset.value = 'all';
  dates.value = null;
  emit('update:status', '');
  return reset();
};

const paginate = ({ currentPage, pageSize }: PaginationChange) =>
  pageSize === page.value.pageSize ? changePage(currentPage) : changeSize(pageSize);

const tableRef = ref<TableInstance>();
const visible = ref(false);
const selectedId = ref('');
const cardDialogVisible = ref(false);
const cardDialogOrderId = ref('');

const isPersonalCardDelivered = (row: Pick<Order, 'delivery_type' | 'fulfillment_status'>) =>
  props.personal &&
  canDeliver.value &&
  row.delivery_type === 'CARD' &&
  row.fulfillment_status === 'DELIVERED';

const isPersonalFileDelivered = (row: Pick<Order, 'delivery_type' | 'fulfillment_status'>) =>
  props.personal &&
  canDeliver.value &&
  row.delivery_type === 'FILE' &&
  row.fulfillment_status === 'DELIVERED';

const hasPersonalPrimaryAction = (
  row: Pick<Order, 'delivery_type' | 'fulfillment_status'>
): boolean =>
  isPersonalCardDelivered(row) ||
  isPersonalFileDelivered(row) ||
  (props.personal &&
    canViewSubscriptions.value &&
    row.delivery_type === 'SERVICE' &&
    row.fulfillment_status === 'DELIVERED');

const downloadingOrderMap = ref<Record<string, boolean>>({});
const cancellingOrderMap = ref<Record<string, boolean>>({});

const generateVpnCancelRequestId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const timePart = Date.now().toString(36);
  const randPart = Math.random().toString(36).slice(2, 14);
  return `cvpn_${timePart}_${randPart}`.padEnd(16, '0').slice(0, 64);
};

const handleCancelVpnOrder = async (row: Order) => {
  if (!props.personal || !row?.id || cancellingOrderMap.value[row.id]) return;
  const action = normalizeVpnCancelAction(row.cancel_action);
  if (!row.cancelable || !action) return;
  const isDowngrade = action === 'CANCEL_DOWNGRADE';
  const confirmed = await confirmAction({
    title: isDowngrade
      ? t('commerce.orders.cancelVpnDowngradeConfirmTitle')
      : t('commerce.orders.cancelVpnRenewalConfirmTitle'),
    message: isDowngrade
      ? t('commerce.orders.cancelVpnDowngradeConfirmMessage', {
          orderNo: row.order_no,
          amount: formatBalanceMoney(row.total_points),
        })
      : t('commerce.orders.cancelVpnRenewalConfirmMessage', {
          orderNo: row.order_no,
          amount: formatBalanceMoney(row.total_points),
        }),
    type: 'warning',
    confirmText: isDowngrade
      ? t('commerce.orders.cancelVpnDowngrade')
      : t('commerce.orders.cancelVpnRenewal'),
    cancelText: t('common.cancel'),
    danger: true,
  });
  if (!confirmed) return;
  cancellingOrderMap.value = { ...cancellingOrderMap.value, [row.id]: true };
  try {
    const result = await cancelMyVpnOrder({
      order_id: row.id,
      request_id: generateVpnCancelRequestId(),
    });
    if (result.cancel_status === 'CANCELLING' || result.settlement_status === 'REFUND_PENDING') {
      showInfoMessage(t('commerce.orders.cancelVpnPendingToast'));
    } else {
      showSuccessMessage(
        t('commerce.orders.cancelVpnRefundedToast', {
          amount: formatBalanceMoney(result.refund_points || row.total_points),
        })
      );
    }
    void myAssetStore.refresh();
    await load();
  } catch (error) {
    const businessError = error instanceof BladeBusinessError ? error : undefined;
    showErrorMessage(
      businessError?.code === 48247
        ? t('errors.48247')
        : businessError?.message.trim() || t('commerce.orders.cancelVpnFailed')
    );
    await load();
  } finally {
    const rest = { ...cancellingOrderMap.value };
    delete rest[row.id];
    cancellingOrderMap.value = rest;
  }
};
const downloadOrderFile = async (orderId: string) => {
  if (!canDeliver.value || downloadingOrderMap.value[orderId]) return;
  downloadingOrderMap.value = { ...downloadingOrderMap.value, [orderId]: true };
  try {
    const delivery = await getMyDelivery(orderId);
    const unit = delivery.records?.find(item => item.entitlement_id);
    if (!unit?.entitlement_id) {
      showErrorMessage(t('commerce.orders.deliveryLoadFailed'));
      return;
    }
    const res = await getMyDownload(unit.entitlement_id);
    const parsed = new URL(res.url, window.location.origin);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      window.open(parsed.href, '_blank', 'noopener,noreferrer');
    } else {
      showErrorMessage(t('commerce.orders.invalidDownloadUrl'));
    }
  } catch {
    return;
  } finally {
    const rest = { ...downloadingOrderMap.value };
    delete rest[orderId];
    downloadingOrderMap.value = rest;
  }
};

const openCardUse = (id: string) => {
  cardDialogOrderId.value = id;
  cardDialogVisible.value = true;
};

const openCardUseFromDrawer = (id: string) => {
  visible.value = false;
  openCardUse(id);
};

const handleCardUsageUpdated = ({ orderId, cardUsedCount }: { orderId: string; cardUsedCount: number }) => {
  data.value = data.value.map(item =>
    item.id === orderId ? { ...item, card_used_count: cardUsedCount } : item
  );
};

const clearDrawer = () => {
  visible.value = false;
  selectedId.value = '';
  cardDialogVisible.value = false;
  cardDialogOrderId.value = '';
  tableRef.value?.setCurrentRow(undefined);
};

const orderRowActions = (row: Order): RowActionItem[] => {
  const actions: RowActionItem[] = [];
  if (isPersonalCardDelivered(row)) {
    actions.push({
      key: 'use-card',
      label: cardUsageProgressMeta(row.quantity, row.card_used_count).allUsed
        ? t('commerce.orders.viewCardAction')
        : t('commerce.orders.useCardAction'),
    });
  } else if (
    props.personal &&
    canViewSubscriptions.value &&
    row.delivery_type === 'SERVICE' &&
    row.fulfillment_status === 'DELIVERED'
  ) {
    actions.push({
      key: 'subscriptions',
      label: t('commerce.orders.goToVpnSubscriptionsShort'),
    });
  } else if (isPersonalFileDelivered(row)) {
    actions.push({
      key: 'download',
      label: t('commerce.orders.downloadFile'),
      loading: Boolean(downloadingOrderMap.value[row.id]),
    });
  }
  if (props.personal && row.cancelable) {
    const cancelAction = normalizeVpnCancelAction(row.cancel_action);
    if (cancelAction) {
      actions.push({
        key: 'cancel-vpn',
        label:
          cancelAction === 'CANCEL_DOWNGRADE'
            ? t('commerce.orders.cancelVpnDowngrade')
            : t('commerce.orders.cancelVpnRenewal'),
        danger: true,
        loading: Boolean(cancellingOrderMap.value[row.id]),
      });
    }
  }
  if (canBuyAgain(row)) {
    actions.push({
      key: 'buy-again',
      label: t('commerce.orders.buyAgain'),
    });
  }
  actions.push({
    key: 'detail',
    label: t('commerce.orders.detailAction'),
  });
  if (!props.personal && effectiveCanViewRecharge.value && row.recharge_id) {
    actions.push({
      key: 'view-recharge',
      label: t('commerce.orders.viewRechargeRecord'),
    });
  }
  return actions;
};

const handleOrderRowAction = (key: string, row: Order) => {
  if (key === 'use-card') openCardUse(row.id);
  else if (key === 'subscriptions') goToSubscriptions();
  else if (key === 'download') void downloadOrderFile(row.id);
  else if (key === 'buy-again') buyAgain(row);
  else if (key === 'cancel-vpn') void handleCancelVpnOrder(row);
  else if (key === 'detail') open(row.id);
  else if (key === 'view-recharge' && row.recharge_id) emit('view-recharge', row.recharge_id);
};

const open = (id: string) => {
  selectedId.value = id;
  visible.value = true;
  tableRef.value?.setCurrentRow(data.value.find(item => item.id === id));
};

const clearRouteOrderId = () => {
  const rawOrderId = Array.isArray(route.query.orderId)
    ? route.query.orderId[0]
    : route.query.orderId;
  if (!rawOrderId) return;
  const nextQuery = { ...route.query };
  delete nextQuery.orderId;
  void router.replace({ query: nextQuery });
};

watch(visible, isOpen => {
  if (!isOpen) {
    selectedId.value = '';
    tableRef.value?.setCurrentRow(undefined);
    if (props.personal) {
      clearRouteOrderId();
    }
  }
});

watch(
  () => route.query.orderId,
  rawOrderId => {
    if (!props.personal) return;
    const queryOrderId = (Array.isArray(rawOrderId) ? rawOrderId[0] : rawOrderId)?.trim() || '';
    if (queryOrderId && queryOrderId !== selectedId.value) {
      open(queryOrderId);
    }
  }
);

const handleRowClick = (row: Order) => {
  if (row?.id) open(row.id);
};

const copyOrderNo = async (orderNo: string) => {
  const copied = await copyText(orderNo);
  if (copied) {
    showSuccessMessage(t('commerce.orders.orderNoCopied'));
  } else {
    showErrorMessage(t('commerce.orders.clipboardUnavailable'));
  }
};

const copyBuyerId = async (buyerId: string) => {
  const copied = await copyText(buyerId);
  if (copied) {
    showSuccessMessage(t('commerce.orders.buyerIdCopied'));
  } else {
    showErrorMessage(t('commerce.orders.clipboardUnavailable'));
  }
};

const filterByBuyer = (row: Order) => {
  const displayName = row.translations?.buyer_id?.items?.[0]?.label || row.buyer_name || '';
  const account = row.buyer_account || '';
  const label =
    displayName && account && displayName !== account
      ? `${displayName} · ${account}`
      : displayName || account || row.buyer_id;
  pinnedBuyerOption.value = { value: row.buyer_id, label };
  filters.value.buyer_id = row.buyer_id;
  showSuccessMessage(t('commerce.orders.filterByBuyerApplied', { buyer: label }));
  return searchOrders();
};

watch(
  () => props.status,
  nextStatus => {
    const normalized = nextStatus ?? '';
    if (normalized !== filters.value.fulfillment_status) {
      filters.value.fulfillment_status = normalized;
      void searchOrders();
    }
  }
);

watch(loading, value => emit('update:loading', value), { immediate: true });
watch(statusCounts, value => emit('update:statusCounts', value), { immediate: true });

watch(
  () => [user.tenantId, user.userInfo?.userId],
  () => {
    clearDrawer();
    data.value = [];
    page.value.total = 0;
    statusCounts.value = undefined;
    void resetOrders();
  }
);

onMounted(() => {
  void load();
  const queryOrderId = typeof route.query.orderId === 'string' ? route.query.orderId.trim() : '';
  if (props.personal && queryOrderId) {
    open(queryOrderId);
  }
});
onDeactivated(() => {
  clearDrawer();
  searchBuyers('');
});
onUnmounted(clearDrawer);

defineExpose({
  refresh: load,
  selectStatus,
  open,
  openOrder: open,
  statusCounts,
});
</script>

<style scoped>
.orders-list-status-tabs {
  margin-bottom: var(--saber-space-3);
}

.orders-date-range {
  width: 100%;
}

.personal-orders-shell {
  display: grid;
  gap: var(--saber-space-3);
  margin-bottom: var(--saber-space-4);
}

.personal-orders-filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
}

.time-presets {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.time-presets .el-button + .el-button {
  margin-left: 0;
}

.personal-orders-head__tools {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: nowrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.personal-orders-head__tools .el-button {
  flex-shrink: 0;
}

.personal-orders-head__tools .el-button + .el-button {
  margin-left: 0;
}

.orders-search-input {
  flex: 0 0 220px;
  width: 220px;
}

.active-filter-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
  margin-bottom: var(--saber-space-3);
  padding: var(--saber-space-2) var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
}

.active-filter-bar__label {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.orders-table-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  margin-bottom: var(--saber-space-3);
}

.orders-table-meta__count {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
}

.orders-table-meta__hint {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.order-info-cell,
.buyer-cell {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
}

.order-no-cell,
.order-tags-row,
.buyer-cell__primary,
.buyer-cell__secondary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-1);
}

.order-no-link--quiet {
  --el-button-text-color: var(--saber-text-primary);
  --el-button-hover-link-text-color: var(--saber-accent-text);
  --el-button-hover-text-color: var(--saber-accent-text);
  --el-button-active-text-color: var(--saber-accent-text);
  color: var(--saber-text-primary);
}

.order-no-link--quiet:hover,
.order-no-link--quiet:focus-visible {
  color: var(--saber-accent-text);
  text-decoration: underline;
}

.orders-row-actions--personal :deep(.row-actions > .el-button:not(:first-child)),
.orders-row-actions--personal :deep(.row-actions > .row-actions__tooltip-wrap:not(:first-child) .el-button),
.orders-row-actions--personal :deep(.row-actions > .el-dropdown .el-button) {
  --el-button-text-color: var(--saber-text-secondary);
  --el-button-hover-link-text-color: var(--saber-accent-text);
  --el-button-hover-text-color: var(--saber-accent-text);
  --el-button-active-text-color: var(--saber-accent-text);
  color: var(--saber-text-secondary);
}

.orders-row-actions--personal :deep(.row-actions > .el-button:not(:first-child):not(.is-disabled):hover),
.orders-row-actions--personal :deep(.row-actions > .el-button:not(:first-child):not(.is-disabled):focus-visible),
.orders-row-actions--personal :deep(.row-actions > .el-dropdown .el-button:not(.is-disabled):hover),
.orders-row-actions--personal :deep(.row-actions > .el-dropdown .el-button:not(.is-disabled):focus-visible) {
  color: var(--saber-accent-text);
}

.buyer-cell__account,
.buyer-cell__id {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  overflow-wrap: anywhere;
}

.order-meta-muted,
.fulfillment-subtext,
.personal-order-card__subtext {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.fulfillment-subtext {
  margin-top: var(--saber-space-1);
}

.personal-order-card__subtext {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.order-summary-cell {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
  min-width: 0;
}

.order-summary-cell__cover {
  flex-shrink: 0;
}

.order-summary-cell__info {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  min-width: 0;
  flex: 1 1 auto;
}

.order-summary-cell__name {
  color: var(--saber-text-primary);
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.order-summary-cell__meta {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-1);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  min-width: 0;
}

.order-summary-cell__sku {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.qty-pill {
  padding: 0 var(--saber-space-1);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-xs);
  background: var(--saber-surface-muted);
  color: var(--saber-text-primary);
}

.payment-cell {
  display: grid;
  gap: var(--saber-space-1);
}

.payment-cell__top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.payment-cell__amount {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
  font-weight: 600;
}

.payment-cell__breakdown {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.payment-cell__recharge {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-1);
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.payment-cell__recharge-label {
  color: var(--saber-text-tertiary);
}

.payment-cell__recharge-id {
  color: var(--saber-text-secondary);
}

.personal-order-card__payment {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.personal-order-cards {
  display: none;
}

.personal-order-card {
  display: grid;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  cursor: pointer;
  transition: border-color var(--saber-motion-fast), background-color var(--saber-motion-fast);
}

.personal-order-card:hover {
  border-color: var(--el-color-primary-light-5);
}

.personal-order-card__top,
.personal-order-card__footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.personal-order-card__no {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.personal-order-card__body {
  display: grid;
  gap: var(--saber-space-2);
}

.personal-order-card__product-row {
  display: flex;
  align-items: center;
  gap: var(--saber-space-3);
  min-width: 0;
}

.personal-order-card__cover {
  flex-shrink: 0;
}

.personal-order-card__product-info {
  display: grid;
  gap: var(--saber-space-1);
  min-width: 0;
  flex: 1 1 auto;
}

.personal-order-card__product {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-md);
  font-weight: 600;
  overflow-wrap: anywhere;
}

.personal-order-card__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.personal-order-card__footer {
  padding-top: var(--saber-space-2);
  border-top: 1px solid var(--saber-border);
}

.personal-order-card__summary {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
}

.personal-order-card__time {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.personal-order-card__actions {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
}

@media (max-width: 767px) {
  .orders-table-desktop--personal {
    display: none;
  }

  .personal-order-cards {
    display: grid;
    gap: var(--saber-space-3);
  }
}

@media (max-width: 640px) {
  .personal-orders-head__tools {
    width: 100%;
    flex-wrap: wrap;
  }

  .orders-search-input {
    flex: 1 1 100%;
    width: 100%;
  }

  .orders-table-meta__hint {
    display: none;
  }
}
</style>
