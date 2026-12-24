<template>
  <page-container
    layout="content"
    :title="t('commerce.myAssets.pageTitle')"
    :description="t('commerce.myAssets.pageDesc')"
    :show-breadcrumb="false"
  >
    <template #actions>
      <el-button v-if="canRecharge" @click="openNewRecharge">
        {{ t('commerce.myAssets.topUpAction') }}
      </el-button>
      <el-button v-if="canViewOrders" @click="goTo('/commerce/my-orders')">
        {{ t('commerce.myAssets.viewMyOrders') }}
      </el-button>
      <el-button v-if="canViewShop" type="primary" @click="goTo('/commerce/shop')">
        {{ t('commerce.myAssets.goToShop') }}
      </el-button>
      <el-button :icon="Refresh" :loading="activeLoading || accountLoading" @click="reload">
        {{ t('common.refresh') }}
      </el-button>
    </template>

    <template v-if="canRecharge" #tabs>
      <el-tabs v-model="activeTab">
        <el-tab-pane :label="t('commerce.myAssets.tabLedger')" name="ledger" />
        <el-tab-pane :label="t('commerce.myAssets.tabRecharges')" name="recharges" />
      </el-tabs>
    </template>

    <div class="points-shell">
      <section v-if="accountFailed" class="points-overview points-overview--failed">
        <el-result
          status="error"
          :title="t('commerce.myAssets.loadFailed')"
          :sub-title="t('common.loadFailedHint')"
        >
          <template #extra>
            <el-button type="primary" :loading="accountLoading" @click="reload">
              {{ t('common.reload') }}
            </el-button>
          </template>
        </el-result>
      </section>

      <section v-else v-loading="accountLoading" class="points-overview">
        <div class="points-overview__main">
          <div class="points-overview__label-row">
            <span class="points-overview__label">{{ t('commerce.myAssets.availablePoints') }}</span>
            <status-tag :type="accountStatusTone" :label="accountStatusText" />
          </div>
          <div class="points-overview__balance-row">
            <span class="points-overview__balance saber-mono">
              {{ formatBalanceMoney(account?.available) }}
            </span>
          </div>
          <p class="points-overview__hint">
            {{ t('commerce.myAssets.hint') }}
          </p>
        </div>

        <div v-if="effectiveTab === 'ledger'" class="points-overview__stats">
          <div class="points-stat">
            <span class="points-stat__label">{{ t('commerce.myAssets.pageIncomeLabel') }}</span>
            <strong class="points-stat__value points-stat__value--positive saber-mono">
              +{{ formatBalanceMoney(pageSummary.income) }}
            </strong>
          </div>
          <div class="points-stat">
            <span class="points-stat__label">{{ t('commerce.myAssets.pageExpenseLabel') }}</span>
            <strong class="points-stat__value points-stat__value--negative saber-mono">
              -{{ formatBalanceMoney(pageSummary.expense) }}
            </strong>
          </div>
          <div class="points-stat">
            <span class="points-stat__label">{{ t('commerce.myAssets.totalCountLabel') }}</span>
            <strong class="points-stat__value saber-mono">
              {{ page.total }}
            </strong>
          </div>
        </div>
      </section>

      <list-panel
        v-if="effectiveTab === 'ledger'"
        :title="t('commerce.myAssets.ledgerTitle')"
        :failed="failed"
        :loading="loading"
        @retry="load"
      >
        <template v-if="page.total > 0" #actions>
          <el-tag type="info" size="small" effect="plain" round class="saber-mono">
            {{ t('commerce.myAssets.totalRecords', { count: page.total }) }}
          </el-tag>
        </template>

        <template #tools>
          <div class="points-ledger__tools-row">
            <div
              class="points-ledger__filters"
              role="group"
              :aria-label="t('commerce.myAssets.directionFilterAria')"
            >
              <el-button
                v-for="tab in directionTabs"
                :key="tab.value"
                size="small"
                round
                :type="directionFilter === tab.value ? 'primary' : 'default'"
                :plain="directionFilter !== tab.value"
                :disabled="loading"
                @click="selectDirection(tab.value)"
              >
                {{ tab.label }}
              </el-button>
            </div>
          </div>
        </template>

        <div class="ledger-table-desktop">
          <el-table v-loading="loading" :data="data" row-key="id">
            <el-table-column :label="t('commerce.myAssets.source')" min-width="150">
              <template #default="{ row }">
                <div class="ledger-source-cell">
                  <status-tag
                    :variant="row.source_type === 'REFUND_HOLD' ? 'soft' : 'category'"
                    :tone="entrySourceMeta(row.source_type).tagType"
                    :label="entrySourceMeta(row.source_type).label"
                  />
                  <status-tag
                    v-if="isFallbackDirectEntry(row)"
                    variant="soft"
                    tone="warning"
                    :label="t('commerce.directPay.state.FALLBACK_CREDITED')"
                  />
                </div>
              </template>
            </el-table-column>

            <el-table-column :label="t('commerce.myAssets.delta')" min-width="130">
              <template #default="{ row }">
                <span
                  class="ledger-delta saber-mono"
                  :class="{
                    'ledger-delta--positive': pointsSign(row.delta) > 0,
                    'ledger-delta--negative': pointsSign(row.delta) < 0,
                  }"
                >
                  {{ formatSignedBalanceMoney(row.delta) }}
                </span>
              </template>
            </el-table-column>

            <el-table-column :label="t('commerce.myAssets.balanceChange')" min-width="180">
              <template #default="{ row }">
                <span class="ledger-balance-change saber-mono">
                  {{ formatBalanceMoney(row.before_value) }} →
                  <strong>{{ formatBalanceMoney(row.after_value) }}</strong>
                </span>
              </template>
            </el-table-column>

            <el-table-column
              :label="t('commerce.myAssets.reason')"
              min-width="260"
              show-overflow-tooltip
            >
              <template #default="{ row }">
                <span>{{ entryDisplayReason(row) }}</span>
              </template>
            </el-table-column>

            <el-table-column :label="t('commerce.myAssets.createdAt')" min-width="180">
              <template #default="{ row }">
                <span class="ledger-time saber-mono">{{ formatDateTime(row.create_time) }}</span>
              </template>
            </el-table-column>

            <el-table-column
              v-if="canRecharge || canViewOrders"
              :label="t('common.actions')"
              width="136"
              fixed="right"
              align="center"
            >
              <template #default="{ row }">
                <el-button
                  v-if="canRecharge && row.source_type === 'RECHARGE'"
                  type="primary"
                  link
                  @click="showRecharge(row.source_id)"
                >
                  {{ t('commerce.recharge.viewOrder') }}
                </el-button>
                <el-button
                  v-else-if="canViewOrders && relatedOrderId(row)"
                  type="primary"
                  link
                  @click="openRelatedOrder(relatedOrderId(row))"
                >
                  {{ t('commerce.ledger.viewRelatedOrder') }}
                </el-button>
                <el-button
                  v-else-if="canViewOrders && isFallbackDirectEntry(row)"
                  type="primary"
                  link
                  @click="openDirectRecords()"
                >
                  {{ t('commerce.directPay.checkout.viewDirectRecords') }}
                </el-button>
                <span v-else class="ledger-action-empty">—</span>
              </template>
            </el-table-column>

            <template #empty>
              <el-empty
                :description="
                  directionFilter
                    ? t('commerce.myAssets.emptyFiltered')
                    : t('commerce.myAssets.emptyAll')
                "
              >
                <el-button v-if="directionFilter" @click="selectDirection('')">
                  {{ t('commerce.myAssets.viewAllSources') }}
                </el-button>
              </el-empty>
            </template>
          </el-table>
        </div>

        <div v-loading="loading" class="ledger-mobile-list">
          <template v-if="data.length">
            <article
              v-for="row in data"
              :key="`m-${row.id}`"
              class="ledger-mobile-card"
              :class="{ 'ledger-mobile-card--fallback': isFallbackDirectEntry(row) }"
            >
              <div class="ledger-mobile-card__top">
                <div class="ledger-source-cell">
                  <status-tag
                    :variant="row.source_type === 'REFUND_HOLD' ? 'soft' : 'category'"
                    :tone="entrySourceMeta(row.source_type).tagType"
                    :label="entrySourceMeta(row.source_type).label"
                  />
                  <status-tag
                    v-if="isFallbackDirectEntry(row)"
                    variant="soft"
                    tone="warning"
                    :label="t('commerce.directPay.state.FALLBACK_CREDITED')"
                  />
                </div>
                <span
                  class="ledger-delta saber-mono"
                  :class="{
                    'ledger-delta--positive': pointsSign(row.delta) > 0,
                    'ledger-delta--negative': pointsSign(row.delta) < 0,
                  }"
                >
                  {{ formatSignedBalanceMoney(row.delta) }}
                </span>
              </div>
              <p class="ledger-mobile-card__reason">{{ entryDisplayReason(row) }}</p>
              <div
                v-if="
                  (canRecharge && row.source_type === 'RECHARGE') ||
                  (canViewOrders && (relatedOrderId(row) || isFallbackDirectEntry(row)))
                "
                class="ledger-mobile-card__actions"
              >
                <el-button
                  v-if="canRecharge && row.source_type === 'RECHARGE'"
                  type="primary"
                  link
                  @click="showRecharge(row.source_id)"
                >
                  {{ t('commerce.recharge.viewOrder') }}
                </el-button>
                <el-button
                  v-else-if="canViewOrders && relatedOrderId(row)"
                  type="primary"
                  link
                  @click="openRelatedOrder(relatedOrderId(row))"
                >
                  {{ t('commerce.ledger.viewRelatedOrder') }}
                </el-button>
                <el-button
                  v-else-if="canViewOrders && isFallbackDirectEntry(row)"
                  type="primary"
                  link
                  @click="openDirectRecords()"
                >
                  {{ t('commerce.directPay.checkout.viewDirectRecords') }}
                </el-button>
              </div>
              <div class="ledger-mobile-card__bottom">
                <span class="ledger-balance-change saber-mono">
                  {{ formatBalanceMoney(row.before_value) }} →
                  <strong>{{ formatBalanceMoney(row.after_value) }}</strong>
                </span>
                <span class="ledger-time saber-mono">{{ formatDateTime(row.create_time) }}</span>
              </div>
            </article>
          </template>
          <el-empty
            v-else-if="!loading"
            :description="
              directionFilter ? t('commerce.myAssets.emptyFiltered') : t('commerce.myAssets.emptyAll')
            "
          >
            <el-button v-if="directionFilter" @click="selectDirection('')">
              {{ t('commerce.myAssets.viewAllSources') }}
            </el-button>
          </el-empty>
        </div>

        <template v-if="page.total > page.pageSize || page.currentPage > 1" #footer>
          <list-pagination
            :current-page="page.currentPage"
            :page-size="page.pageSize"
            :total="page.total"
            @change="paginate"
          />
        </template>
      </list-panel>

      <list-panel
        v-else
        :title="t('commerce.myAssets.rechargeHistoryTitle')"
        :failed="rechargeFailed"
        :loading="rechargeLoading"
        @retry="loadRecharges"
      >
        <template #actions>
          <el-tag
            v-if="rechargePage.total > 0"
            type="info"
            size="small"
            effect="plain"
            round
            class="saber-mono"
          >
            {{ t('commerce.myAssets.totalRecords', { count: rechargePage.total }) }}
          </el-tag>
          <el-button size="small" :icon="Refresh" :loading="rechargeLoading" @click="loadRecharges">
            {{ t('common.refresh') }}
          </el-button>
        </template>

        <recharge-history-panel
          :records="rechargeRecords"
          :loading="rechargeLoading"
          :current-page="rechargePage.currentPage"
          :page-size="rechargePage.pageSize"
          :total="rechargePage.total"
          :cancelling-order-id="cancellingOrderId"
          :cancelling-refund="cancellingRefund"
          :cancelling-refund-id="cancellingRefundId"
          :submitting="false"
          :status-label-of="rechargeStatusLabel"
          :status-tag-type-of="rechargeStatusTagType"
          :can-cancel-order-of="canCancelRechargeOrder"
          :can-continue-pay-of="canContinuePayRecharge"
          @open-detail="showRecharge"
          @cancel-order="cancelRechargeOrder"
          @cancel-refund="cancelRechargeRefund"
          @open-refund-dialog="openRefundDialog"
          @paginate="paginateRecharges"
        />
      </list-panel>
    </div>

    <recharge-dialog
      v-if="canRecharge && rechargeMounted"
      v-model="rechargeOpen"
      :initial-id="activeRechargeId"
      :frozen="isAccountFrozen"
      :available-points="account?.available ?? '0'"
      @credited="reload"
      @refund-updated="reload"
      @select-order="syncRechargeQuery"
    />

    <recharge-refund-drawer
      v-if="canRecharge && refundDrawerMounted"
      ref="refundFormRef"
      v-model="refundDialogOpen"
      :order="refundTargetOrder"
      :draft="refundDraft"
      :submitting="refundSubmitting"
      @update:reason="value => (refundDraft.reason = value)"
      @discard="discardPendingRefund"
      @submit="submitUserRefund"
    />
  </page-container>
</template>

<script setup lang="ts">
import {
  computed,
  defineAsyncComponent,
  nextTick,
  onActivated,
  onDeactivated,
  onMounted,
  onUnmounted,
  ref,
  watch,
} from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import { Refresh } from '@element-plus/icons-vue';
import type { TagProps } from 'element-plus';
import {
  applyMyRefund,
  cancelMyRecharge,
  cancelMyRefund,
  getMyRecharges,
  type ApplyMyRefundInput,
  type RechargeOrder,
} from '@/api/commerce/payment';
import { getMyAsset, getMyEntries, type EntryDirection } from '@/api/commerce/selfService';
import { BladeBusinessError } from '@/axios';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import PageContainer from '@/components/page-container/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { usePagedList } from '@/composables/usePagedList';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import { useMyAssetStore } from '@/store/myAsset';
import { useUserStore } from '@/store/user';
import type { PaginationChange } from '@/types/list';
import {
  confirmAction,
  showErrorMessage,
  showInfoMessage,
  showSuccessMessage,
  showWarningMessage,
} from '@/utils/feedback';
import { getAuthSession, isSessionCurrent } from '@/utils/session';
import { useCommerceAction } from './adminSupport';

const RechargeDialog = defineAsyncComponent(() => import('./components/recharge-dialog.vue'));
const RechargeHistoryPanel = defineAsyncComponent(
  () => import('./components/recharge-history-panel.vue')
);
const RechargeRefundDrawer = defineAsyncComponent(
  () => import('./components/recharge-refund-drawer.vue')
);
import { hasPromoApplied } from './promoPresentation';
import { buyerRechargeStatus } from './rechargePresentation';
import {
  entrySourceMeta,
  formatBalanceMoney,
  formatDateTime,
  formatSignedBalanceMoney,
  pointsSign,
} from './selfServicePresentation';

type AssetsTab = 'ledger' | 'recharges';

const { t } = useI18n();
const router = useRouter();
const route = useRoute();
const user = useUserStore();
const myAssetStore = useMyAssetStore();
const RECHARGE_ID_PATTERN = /^[1-9][0-9]{0,18}$/;
const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;
const parseRechargeId = (value: string | null | (string | null)[] | undefined) =>
  typeof value === 'string' && RECHARGE_ID_PATTERN.test(value) ? value : undefined;
const parseActionQuery = (value: string | null | (string | null)[] | undefined): string => {
  const normalized = Array.isArray(value) ? value[0] : value;
  return typeof normalized === 'string' ? normalized.trim() : '';
};
const parseTabQuery = (value: string | null | (string | null)[] | undefined): AssetsTab => {
  const normalized = Array.isArray(value) ? value[0] : value;
  return normalized === 'recharges' ? 'recharges' : 'ledger';
};

const canRecharge = computed(() => user.permission?.['commerce:me:recharge'] === true);
const activeTab = ref<AssetsTab>('ledger');
const effectiveTab = computed<AssetsTab>(() =>
  canRecharge.value && activeTab.value === 'recharges' ? 'recharges' : 'ledger'
);
const rechargeOpen = ref(false);
const rechargeMounted = ref(false);
const refundDrawerMounted = ref(false);
watch(
  rechargeOpen,
  open => {
    if (open) rechargeMounted.value = true;
  },
  { immediate: true }
);
const activeRechargeId = ref<string | undefined>(undefined);
const returnOrderId = computed(() => parseRechargeId(route.query.recharge_id));
const syncRechargeQuery = (id: string) => {
  const nextId = parseRechargeId(id);
  activeRechargeId.value = nextId;
  if (returnOrderId.value === nextId) return;
  const nextQuery = { ...route.query };
  if (nextId) nextQuery.recharge_id = nextId;
  else delete nextQuery.recharge_id;
  return router.replace({ query: nextQuery });
};
const syncTabQuery = (tab: AssetsTab) => {
  const currentTab = parseTabQuery(route.query.tab);
  if (tab === 'recharges' && canRecharge.value) {
    if (currentTab === 'recharges') return;
    return router.replace({ query: { ...route.query, tab: 'recharges' } });
  }
  if (route.query.tab !== undefined) {
    const nextQuery = { ...route.query };
    delete nextQuery.tab;
    return router.replace({ query: nextQuery });
  }
};
const openNewRecharge = () => {
  activeRechargeId.value = undefined;
  void syncRechargeQuery('');
  rechargeOpen.value = true;
};
const showRecharge = (id: string) => {
  const nextId = parseRechargeId(id);
  if (!nextId) return;
  activeRechargeId.value = nextId;
  rechargeOpen.value = true;
  void syncRechargeQuery(nextId);
};
watch(
  [() => route.query.tab, canRecharge],
  ([rawTab, allowed]) => {
    activeTab.value = allowed && parseTabQuery(rawTab) === 'recharges' ? 'recharges' : 'ledger';
  },
  { immediate: true }
);
let resettingRechargeDialog = false;
watch(
  [canRecharge, returnOrderId],
  ([allowed, id]) => {
    if (parseActionQuery(route.query.action) === 'recharge') return;
    if (allowed && id) {
      activeRechargeId.value = id;
      rechargeOpen.value = true;
    }
  },
  { immediate: true }
);
watch(rechargeOpen, open => {
  if (resettingRechargeDialog) return;
  if (!open) {
    activeRechargeId.value = undefined;
    void syncRechargeQuery('');
  }
});
const canViewShop = useCommerceAction('shop:view');
const canViewOrders = useCommerceAction('me:orders');
const goTo = (path: string) => void router.push(path);

const {
  data: account,
  loading: accountLoading,
  failed: accountFailed,
  load: loadAccount,
} = useRemoteDetail(getMyAsset);
const accountSettled = ref(false);
let assetsDeactivated = false;
const isAccountFrozen = computed(() =>
  Boolean(account.value?.id && account.value.status !== 1)
);
watch(
  account,
  next => {
    if (next && myAssetStore.account !== next) {
      myAssetStore.syncFromAccount(next);
    }
  },
  { flush: 'sync' }
);
watch(
  () => myAssetStore.account,
  next => {
    if (!next) return;
    if (account.value !== next) {
      account.value = next;
    }
    accountFailed.value = false;
    if (!assetsDeactivated) {
      accountSettled.value = true;
    }
  }
);
const reopenNewRecharge = () => {
  activeRechargeId.value = undefined;
  if (!rechargeOpen.value) {
    rechargeOpen.value = true;
    return;
  }
  if (resettingRechargeDialog) return;
  resettingRechargeDialog = true;
  rechargeOpen.value = false;
  void nextTick(() => {
    if (!resettingRechargeDialog) return;
    resettingRechargeDialog = false;
    activeRechargeId.value = undefined;
    rechargeOpen.value = true;
  });
};
const consumeRechargeAction = () => {
  if (parseActionQuery(route.query.action) !== 'recharge') return;
  if (!accountSettled.value || accountLoading.value) return;
  const shouldOpen =
    canRecharge.value &&
    !accountFailed.value &&
    account.value !== null &&
    !isAccountFrozen.value;
  const nextQuery = { ...route.query };
  delete nextQuery.action;
  if (shouldOpen) {
    delete nextQuery.recharge_id;
    reopenNewRecharge();
  }
  void router.replace({ query: nextQuery });
};
watch(
  [() => route.query.action, accountLoading, accountSettled],
  consumeRechargeAction,
  { immediate: true }
);
const loadAccountWithState = async () => {
  const result = await loadAccount(undefined);
  if (!accountLoading.value) {
    accountSettled.value = true;
  }
  return result;
};

const accountStatusText = computed(() => {
  if (!account.value?.id) return t('commerce.myAssets.statusUnopened');
  return account.value.status === 1 ? t('common.normal') : t('commerce.myAssets.statusFrozen');
});
const accountStatusTone = computed(() => {
  if (!account.value?.id) return 'neutral';
  return account.value.status === 1 ? 'success' : 'danger';
});

const directionTabs = computed<Array<{ label: string; value: EntryDirection }>>(() => [
  { label: t('commerce.myAssets.directionAll'), value: '' },
  { label: t('commerce.myAssets.directionIncome'), value: 'INCOME' },
  { label: t('commerce.myAssets.directionExpense'), value: 'EXPENSE' },
]);
const directionFilter = ref<EntryDirection>('');
const ledgerLoaded = ref(false);

const { data, loading, failed, page, search, load, changePage, changeSize } = usePagedList({
  fetcher: getMyEntries,
  createInitialQuery: () => ({
    direction: '' as EntryDirection,
    include_direct_pass_through: false,
  }),
  resolveResponse: result => {
    ledgerLoaded.value = true;
    return result;
  },
});
const pageSummary = computed(() => {
  let income = 0n;
  let expense = 0n;
  for (const row of data.value) {
    if (!/^-?\d+$/.test(row.delta)) continue;
    const val = BigInt(row.delta);
    if (val > 0n) income += val;
    else if (val < 0n) expense += -val;
  }
  return {
    income: income.toString(),
    expense: expense.toString(),
  };
});
const selectDirection = (value: EntryDirection) => {
  directionFilter.value = value;
  return search({
    direction: value,
    include_direct_pass_through: false,
  });
};

const now = ref(Date.now());
let expiryTimer: number | undefined;
const rechargeLoaded = ref(false);
const cancellingOrderId = ref('');
const cancellingRefund = ref(false);
const cancellingRefundId = ref('');
const refundDialogOpen = ref(false);
watch(
  refundDialogOpen,
  open => {
    if (open) refundDrawerMounted.value = true;
  },
  { immediate: true }
);
const refundTargetOrder = ref<RechargeOrder>();
const refundFormRef = ref<{ validate: () => Promise<boolean>; clearValidate: () => void }>();
const refundSubmitting = ref(false);
const refundError = ref('');
const refundDraft = ref<ApplyMyRefundInput>({ recharge_id: '', request_id: '', reason: '' });

const {
  data: rechargeRecords,
  loading: rechargeLoading,
  failed: rechargeFailed,
  page: rechargePage,
  load: loadRecharges,
  changePage: changeRechargePage,
  changeSize: changeRechargeSize,
} = usePagedList({
  fetcher: getMyRecharges,
  createInitialQuery: () => ({}),
  resolveResponse: response => {
    rechargeLoaded.value = true;
    now.value = Date.now();
    return { records: response.records, total: Number(response.total) };
  },
});

const activeLoading = computed(() =>
  effectiveTab.value === 'recharges' ? rechargeLoading.value : loading.value
);

const rechargeStatusLabel = (order: RechargeOrder) =>
  t(`commerce.recharge.status.${buyerRechargeStatus(order)}`);

const rechargeStatusTagType = (order: RechargeOrder): TagProps['type'] => {
  const state = buyerRechargeStatus(order);
  if (state === 'credited') return 'success';
  if (state === 'creditPending') return 'primary';
  if (state === 'paymentPending') return 'warning';
  if (
    state === 'checking' ||
    state === 'closed' ||
    state === 'refund-SUCCEEDED' ||
    state === 'refund-CANCELLED'
  ) {
    return 'info';
  }
  if (state === 'refund-FAILED' || state === 'refund-REJECTED') return 'danger';
  return 'warning';
};

const isUnpaidRechargeOrder = (order: RechargeOrder) =>
  order.credit_state !== 'CREDITED' &&
  order.credit_state !== 'REFUND_HELD' &&
  order.credit_state !== 'CANCELLED' &&
  ['CREATED', 'UNKNOWN', 'PENDING'].includes(order.payment_state);

const isRechargeOrderExpired = (order: RechargeOrder) => {
  if (!isUnpaidRechargeOrder(order)) return false;
  const expiresAt = Date.parse(order.expires_at);
  return Number.isFinite(expiresAt) && expiresAt <= now.value;
};

const canContinuePayRecharge = (order: RechargeOrder) =>
  order.payment_state === 'PENDING' && !isRechargeOrderExpired(order);

const canCancelRechargeOrder = (order: RechargeOrder) => isUnpaidRechargeOrder(order);

const refundStorageKey = (generation: string, rechargeId: string) =>
  `commerce:user-refund:${generation}:${rechargeId}`;

const clearRefundStorage = (generation: string, rechargeId: string) => {
  try {
    sessionStorage.removeItem(refundStorageKey(generation, rechargeId));
  } catch {
    // 忽略会话存储清理异常。
  }
};

const isDeterministicRefundFailure = (cause: object) =>
  cause instanceof BladeBusinessError &&
  !(cause.code >= 500 && cause.code < 600) &&
  cause.code !== 408 &&
  cause.code !== 48201 &&
  cause.code !== 48303;

const cancelRechargeOrder = async (order: RechargeOrder) => {
  const generation = getAuthSession()?.generation;
  if (!generation || !canCancelRechargeOrder(order) || cancellingOrderId.value) return;
  const hadPromo = hasPromoApplied(order);
  const confirmed = await confirmAction({
    title: t('commerce.common.confirmAction'),
    message: t(
      hadPromo
        ? 'commerce.promo.checkout.confirmCancelOrderWithPromo'
        : 'commerce.promo.checkout.confirmCancelOrder'
    ),
    type: 'warning',
    danger: true,
    confirmText: t(
      hadPromo
        ? 'commerce.promo.checkout.cancelOrderWithPromoAction'
        : 'commerce.promo.checkout.cancelOrderAction'
    ),
    cancelText: t('common.cancel'),
  });
  if (!confirmed || !isSessionCurrent(generation)) return;

  cancellingOrderId.value = order.id;
  try {
    await cancelMyRecharge(order.id);
    if (!isSessionCurrent(generation)) return;
    showSuccessMessage(
      t(
        hadPromo
          ? 'commerce.promo.checkout.orderCancelledSuccess'
          : 'commerce.promo.checkout.orderCancelledPlainSuccess'
      )
    );
    await loadRecharges();
  } catch (cause) {
    if (!isSessionCurrent(generation)) return;
    if (cause instanceof BladeBusinessError && cause.code === 48205) {
      showInfoMessage(t('commerce.promo.checkout.orderAlreadyPaidNotice'));
      await reload();
      showRecharge(order.id);
    } else if (cause instanceof BladeBusinessError) {
      showErrorMessage(cause.message);
    } else {
      showErrorMessage(t('commerce.promo.checkout.cancelOrderFailed'));
    }
  } finally {
    if (cancellingOrderId.value === order.id) {
      cancellingOrderId.value = '';
    }
  }
};

const openRefundDialog = (order: RechargeOrder) => {
  if (!order.user_refundable || refundSubmitting.value) return;
  const generation = getAuthSession()?.generation;
  if (!generation) return;
  refundTargetOrder.value = order;
  refundError.value = '';
  refundDraft.value = { recharge_id: order.id, request_id: '', reason: '' };
  try {
    const raw = sessionStorage.getItem(refundStorageKey(generation, order.id));
    if (raw) {
      const saved: ApplyMyRefundInput = JSON.parse(raw);
      if (
        saved &&
        typeof saved === 'object' &&
        saved.recharge_id === order.id &&
        typeof saved.request_id === 'string' &&
        REQUEST_ID_PATTERN.test(saved.request_id) &&
        typeof saved.reason === 'string' &&
        saved.reason.trim().length > 0 &&
        Array.from(saved.reason.trim()).length <= 500
      ) {
        refundDraft.value = {
          recharge_id: order.id,
          request_id: saved.request_id,
          reason: saved.reason.trim(),
        };
        refundError.value = t('commerce.recharge.unconfirmed');
        showWarningMessage(refundError.value);
      }
    }
  } catch {
    refundError.value = t('commerce.shop.sessionStorageError');
    showErrorMessage(refundError.value);
  }
  refundDialogOpen.value = true;
  void nextTick(() => refundFormRef.value?.clearValidate());
};

const discardPendingRefund = () => {
  if (refundSubmitting.value) return;
  const generation = getAuthSession()?.generation;
  if (generation && refundDraft.value.recharge_id) {
    clearRefundStorage(generation, refundDraft.value.recharge_id);
  }
  refundDraft.value = {
    recharge_id: refundDraft.value.recharge_id,
    request_id: '',
    reason: '',
  };
  refundError.value = '';
  void nextTick(() => refundFormRef.value?.clearValidate());
};

const submitUserRefund = async () => {
  const generation = getAuthSession()?.generation;
  if (!generation || refundSubmitting.value || !refundDraft.value.recharge_id) return;
  if (refundFormRef.value) {
    const valid = await refundFormRef.value.validate().catch(() => false);
    if (!valid || !isSessionCurrent(generation)) return;
  }
  const trimmedReason = refundDraft.value.reason.trim();
  const reasonLength = Array.from(trimmedReason).length;
  if (!trimmedReason || reasonLength > 500) {
    refundError.value = t(
      reasonLength > 500
        ? 'commerce.recharge.userRefund.reasonPlaceholder'
        : 'commerce.recharge.userRefund.reasonRequired'
    );
    showErrorMessage(refundError.value);
    return;
  }
  refundSubmitting.value = true;
  refundError.value = '';
  const payload: ApplyMyRefundInput = {
    recharge_id: refundDraft.value.recharge_id,
    request_id: refundDraft.value.request_id || crypto.randomUUID(),
    reason: trimmedReason,
  };
  const key = refundStorageKey(generation, payload.recharge_id);
  try {
    try {
      sessionStorage.setItem(key, JSON.stringify(payload));
      refundDraft.value = payload;
    } catch {
      refundError.value = t('commerce.shop.sessionStorageError');
      showErrorMessage(refundError.value);
      return;
    }
    await applyMyRefund(payload);
    if (!isSessionCurrent(generation)) return;
    clearRefundStorage(generation, payload.recharge_id);
    refundDraft.value = { recharge_id: '', request_id: '', reason: '' };
    refundTargetOrder.value = undefined;
    refundDialogOpen.value = false;
    showSuccessMessage(t('commerce.recharge.userRefund.submitSuccess'));
    await reload();
  } catch (cause) {
    if (!isSessionCurrent(generation)) return;
    if (isDeterministicRefundFailure(cause as object)) {
      clearRefundStorage(generation, payload.recharge_id);
      refundDraft.value = { ...refundDraft.value, request_id: '' };
      refundError.value = (cause as BladeBusinessError).message;
      showErrorMessage(refundError.value);
      await reload();
    } else {
      refundError.value = t('commerce.recharge.unconfirmed');
      showErrorMessage(refundError.value);
    }
  } finally {
    refundSubmitting.value = false;
  }
};

const cancelRechargeRefund = async (order: RechargeOrder) => {
  const generation = getAuthSession()?.generation;
  const ticket = order.user_refund_ticket;
  if (!generation || cancellingRefund.value || !ticket || ticket.state !== 'PENDING_REVIEW') {
    return;
  }
  const confirmed = await confirmAction({
    title: t('commerce.recharge.userRefund.cancelConfirmTitle'),
    message: t('commerce.recharge.userRefund.cancelConfirmMessage'),
    type: 'warning',
    confirmText: t('common.confirm'),
    cancelText: t('common.cancel'),
  });
  if (!confirmed || !isSessionCurrent(generation)) return;
  cancellingRefund.value = true;
  cancellingRefundId.value = ticket.id;
  try {
    await cancelMyRefund({ id: ticket.id, revision: ticket.revision });
    if (!isSessionCurrent(generation)) return;
    clearRefundStorage(generation, order.id);
    showSuccessMessage(t('commerce.recharge.userRefund.cancelSuccess'));
    await reload();
  } catch (cause) {
    if (!isSessionCurrent(generation)) return;
    if (cause instanceof BladeBusinessError && (cause.code === 48205 || cause.code === 48232)) {
      showWarningMessage(cause.message || t('commerce.recharge.review.conflictRefreshed'));
      await reload();
    } else {
      showErrorMessage(
        cause instanceof BladeBusinessError ? cause.message : t('commerce.recharge.unconfirmed')
      );
    }
  } finally {
    cancellingRefund.value = false;
    cancellingRefundId.value = '';
  }
};

const paginateRecharges = ({ currentPage, pageSize }: PaginationChange) =>
  pageSize === rechargePage.value.pageSize
    ? changeRechargePage(currentPage)
    : changeRechargeSize(pageSize);

const stopExpiryTimer = () => {
  if (expiryTimer !== undefined && typeof window !== 'undefined') {
    window.clearInterval(expiryTimer);
  }
  expiryTimer = undefined;
};

const syncExpiryTimer = (tab: AssetsTab) => {
  stopExpiryTimer();
  if (tab === 'recharges') {
    now.value = Date.now();
    if (typeof window !== 'undefined') {
      expiryTimer = window.setInterval(() => {
        now.value = Date.now();
      }, 15000);
    }
  }
};

watch(effectiveTab, next => {
  void syncTabQuery(next);
  syncExpiryTimer(next);
  if (next === 'recharges') {
    void loadRecharges();
    return;
  }
  if (!ledgerLoaded.value) {
    void load();
  }
});

interface EntryRowLike {
  source_type?: string;
  source_id?: string;
  order_id?: string;
  delta?: string;
  reason?: string;
}
const isFallbackDirectEntry = (row: EntryRowLike): boolean =>
  row.source_type === 'DIRECT_PAY' && !row.order_id && pointsSign(row.delta) > 0;
const entryDisplayReason = (row: EntryRowLike): string =>
  isFallbackDirectEntry(row)
    ? t('commerce.ledger.directFallbackEntryDesc', { amount: formatBalanceMoney(row.delta) })
    : row.reason || '—';
const relatedOrderId = (row: EntryRowLike): string => {
  if (typeof row.order_id === 'string' && row.order_id.trim()) return row.order_id.trim();
  if (row.source_type === 'REDEMPTION' && typeof row.source_id === 'string' && row.source_id.trim()) {
    return row.source_id.trim();
  }
  return '';
};
const openRelatedOrder = (orderId: string) => {
  if (!orderId) return;
  void router.push({ path: '/commerce/my-orders', query: { orderId } });
};
const openDirectRecords = () => {
  void router.push({ path: '/commerce/my-orders', query: { view: 'direct' } });
};
const paginate = ({ currentPage, pageSize }: PaginationChange) =>
  pageSize === page.value.pageSize ? changePage(currentPage) : changeSize(pageSize);
const reload = () => {
  const tasks: Promise<unknown>[] = [loadAccountWithState()];
  if (effectiveTab.value === 'recharges') {
    tasks.push(loadRecharges());
    if (ledgerLoaded.value) tasks.push(load());
  } else {
    tasks.push(load());
    if (canRecharge.value && rechargeLoaded.value) tasks.push(loadRecharges());
  }
  return Promise.all(tasks);
};
onMounted(() => {
  syncExpiryTimer(effectiveTab.value);
  void reload();
});
onActivated(() => {
  syncExpiryTimer(effectiveTab.value);
  if (!assetsDeactivated) return;
  assetsDeactivated = false;
  if (parseActionQuery(route.query.action) === 'recharge') {
    void loadAccountWithState();
    return;
  }
  void (async () => {
    const latest = await myAssetStore.ensureLoaded();
    if (latest) {
      if (account.value !== latest) account.value = latest;
      accountFailed.value = false;
      accountSettled.value = true;
      return;
    }
    if (myAssetStore.account) {
      if (account.value !== myAssetStore.account) account.value = myAssetStore.account;
      accountFailed.value = false;
      accountSettled.value = true;
      return;
    }
    await loadAccountWithState();
  })();
});
onDeactivated(() => {
  assetsDeactivated = true;
  accountSettled.value = false;
  stopExpiryTimer();
});
onUnmounted(stopExpiryTimer);
</script>

<style scoped>
.points-shell {
  display: grid;
  gap: var(--saber-space-5);
}

.points-overview {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-4);
  padding: var(--saber-space-5) var(--saber-space-6);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-hero);
}

.points-overview__stats {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-4);
}

.points-stat {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  min-width: 96px;
  padding: var(--saber-space-3) var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
}

.points-stat__label {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.points-stat__value {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-lg);
  font-weight: 600;
}

.points-stat__value--positive {
  color: var(--saber-delta-positive);
}

.points-stat__value--negative {
  color: var(--saber-delta-negative);
}

.points-overview__main {
  min-width: 0;
}

.points-overview__label-row {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
}

.points-overview__label {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
}

.points-overview__balance-row {
  display: flex;
  align-items: baseline;
  gap: var(--saber-space-2);
  margin-top: var(--saber-space-2);
}

.points-overview__balance {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-3xl);
  font-weight: 700;
  line-height: var(--saber-line-height-tight);
  overflow-wrap: anywhere;
}

.points-overview__unit {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
}

.points-overview__hint {
  margin: var(--saber-space-2) 0 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
}

.points-ledger__tools-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  width: 100%;
}

.points-ledger__filters {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.points-ledger__filters .el-button + .el-button {
  margin-left: 0;
}

.ledger-source-cell {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-1);
}

.ledger-action-empty {
  color: var(--saber-text-tertiary);
}

.ledger-mobile-card--fallback {
  border-color: var(--el-color-warning-light-7);
  background: var(--saber-status-warning-soft);
}

.ledger-mobile-card__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.ledger-delta {
  font-weight: 600;
}

.ledger-delta--positive {
  color: var(--saber-delta-positive);
}

.ledger-delta--negative {
  color: var(--saber-delta-negative);
}

.ledger-balance-change,
.ledger-time {
  overflow-wrap: anywhere;
}

.ledger-balance-change strong {
  color: var(--saber-text-primary);
}

.ledger-time {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.ledger-mobile-list {
  display: none;
}

.ledger-mobile-card {
  display: grid;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
}

.ledger-mobile-card__top,
.ledger-mobile-card__bottom {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.ledger-mobile-card__reason {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  overflow-wrap: anywhere;
}

@media (max-width: 767px) {
  .ledger-table-desktop {
    display: none;
  }

  .ledger-mobile-list {
    display: grid;
    gap: var(--saber-space-3);
  }
}

@media (max-width: 640px) {
  .points-overview {
    padding: var(--saber-space-4);
  }

  .points-overview__stats {
    width: 100%;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .points-stat {
    min-width: 0;
    padding: var(--saber-space-2) var(--saber-space-3);
  }
}
</style>
