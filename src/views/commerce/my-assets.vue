<template>
  <page-container
    layout="content"
    :title="t('commerce.myAssets.pageTitle')"
    :description="t('commerce.myAssets.pageDesc')"
    :show-breadcrumb="false"
  >
    <template #actions>
      <el-button v-if="canRecharge" @click="openNewRecharge">
        {{ t('commerce.recharge.title') }}
      </el-button>
      <el-button v-if="canViewOrders" @click="goTo('/commerce/my-orders')">
        {{ t('commerce.myAssets.viewMyOrders') }}
      </el-button>
      <el-button v-if="canViewShop" type="primary" @click="goTo('/commerce/shop')">
        {{ t('commerce.myAssets.goToShop') }}
      </el-button>
      <el-button :icon="Refresh" :loading="loading || accountLoading" @click="reload">
        {{ t('common.refresh') }}
      </el-button>
    </template>

    <div class="points-shell">
      <el-alert
        v-if="accountFailed"
        type="error"
        :closable="false"
        show-icon
        :title="t('commerce.myAssets.loadFailed')"
      >
        <template #default>
          <el-button link type="primary" :loading="accountLoading" @click="reload">
            {{ t('common.reload') }}
          </el-button>
        </template>
      </el-alert>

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

        <div class="points-overview__stats">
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

      <list-panel :title="t('commerce.myAssets.ledgerTitle')">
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
              :aria-label="t('commerce.myAssets.sourceFilterAria')"
            >
              <el-button
                v-for="tab in sourceTabs"
                :key="tab.value"
                size="small"
                round
                :type="sourceType === tab.value ? 'primary' : 'default'"
                :plain="sourceType !== tab.value"
                :disabled="loading"
                @click="selectSource(tab.value)"
              >
                {{ tab.label }}
              </el-button>
            </div>
            <el-tooltip :content="t('commerce.ledger.includeDirectPassThroughHint')" placement="top">
              <label class="points-ledger__pass-through">
                <el-switch
                  v-model="includeDirectPassThrough"
                  size="small"
                  :disabled="loading"
                  @change="handlePassThroughChange"
                />
                <span>{{ t('commerce.ledger.includeDirectPassThrough') }}</span>
              </label>
            </el-tooltip>
          </div>
        </template>

        <div class="ledger-table-desktop">
          <el-table v-loading="loading" :data="data" row-key="id">
            <el-table-column :label="t('commerce.myAssets.source')" min-width="150">
              <template #default="{ row }">
                <div class="ledger-source-cell">
                  <status-tag
                    :type="entrySourceMeta(row.source_type).tagType"
                    :label="entrySourceMeta(row.source_type).label"
                  />
                  <status-tag
                    v-if="isFallbackDirectEntry(row)"
                    type="warning"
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
                <div class="ledger-reason-cell">
                  <el-button
                    v-if="canRecharge && row.source_type === 'RECHARGE'"
                    type="primary"
                    link
                    @click="showRecharge(row.source_id)"
                  >
                    {{ t('commerce.recharge.viewOrder') }}
                  </el-button>
                  <template v-else>
                    <span>{{ row.reason || '—' }}</span>
                    <el-button
                      v-if="canViewOrders && relatedOrderId(row)"
                      type="primary"
                      link
                      size="small"
                      @click="openRelatedOrder(relatedOrderId(row))"
                    >
                      {{ t('commerce.ledger.viewRelatedOrder') }}
                    </el-button>
                    <el-button
                      v-else-if="canViewOrders && isFallbackDirectEntry(row)"
                      type="primary"
                      link
                      size="small"
                      @click="openDirectRecords()"
                    >
                      {{ t('commerce.directPay.checkout.viewDirectRecords') }}
                    </el-button>
                  </template>
                </div>
              </template>
            </el-table-column>

            <el-table-column :label="t('commerce.myAssets.createdAt')" min-width="180">
              <template #default="{ row }">
                <span class="ledger-time saber-mono">{{ formatDateTime(row.create_time) }}</span>
              </template>
            </el-table-column>

            <template #empty>
              <el-empty
                :description="
                  sourceType
                    ? t('commerce.myAssets.emptyFiltered')
                    : t('commerce.myAssets.emptyAll')
                "
              >
                <el-button v-if="sourceType" @click="selectSource('')">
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
                    :type="entrySourceMeta(row.source_type).tagType"
                    :label="entrySourceMeta(row.source_type).label"
                  />
                  <status-tag
                    v-if="isFallbackDirectEntry(row)"
                    type="warning"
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
              <el-button
                v-if="canRecharge && row.source_type === 'RECHARGE'"
                type="primary"
                link
                @click="showRecharge(row.source_id)"
              >
                {{ t('commerce.recharge.viewOrder') }}
              </el-button>
              <template v-else>
                <p class="ledger-mobile-card__reason">{{ row.reason || '—' }}</p>
                <div
                  v-if="canViewOrders && (relatedOrderId(row) || isFallbackDirectEntry(row))"
                  class="ledger-mobile-card__actions"
                >
                  <el-button
                    v-if="relatedOrderId(row)"
                    type="primary"
                    link
                    size="small"
                    @click="openRelatedOrder(relatedOrderId(row))"
                  >
                    {{ t('commerce.ledger.viewRelatedOrder') }}
                  </el-button>
                  <el-button
                    v-else-if="isFallbackDirectEntry(row)"
                    type="primary"
                    link
                    size="small"
                    @click="openDirectRecords()"
                  >
                    {{ t('commerce.directPay.checkout.viewDirectRecords') }}
                  </el-button>
                </div>
              </template>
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
              sourceType ? t('commerce.myAssets.emptyFiltered') : t('commerce.myAssets.emptyAll')
            "
          >
            <el-button v-if="sourceType" @click="selectSource('')">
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
    </div>
    <recharge-dialog
      v-if="canRecharge"
      v-model="rechargeOpen"
      :initial-id="activeRechargeId"
      :frozen="Boolean(account?.id && account.status !== 1)"
      :available-points="account?.available ?? '0'"
      @credited="reload"
      @refund-updated="reload"
      @select-order="syncRechargeQuery"
    />
  </page-container>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import { Refresh } from '@element-plus/icons-vue';
import { getMyAsset, getMyEntries } from '@/api/commerce/selfService';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import PageContainer from '@/components/page-container/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { usePagedList } from '@/composables/usePagedList';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import { useUserStore } from '@/store/user';
import type { PaginationChange } from '@/types/list';
import { useCommerceAction } from './adminSupport';
import RechargeDialog from './components/recharge-dialog.vue';
import {
  entrySourceMeta,
  formatBalanceMoney,
  formatDateTime,
  formatSignedBalanceMoney,
  pointsSign,
} from './selfServicePresentation';

const { t } = useI18n();
const router = useRouter();
const route = useRoute();
const user = useUserStore();
const RECHARGE_ID_PATTERN = /^[1-9][0-9]{0,18}$/;
const parseRechargeId = (value: string | null | (string | null)[] | undefined) =>
  typeof value === 'string' && RECHARGE_ID_PATTERN.test(value) ? value : undefined;

const canRecharge = computed(() => user.permission?.['commerce:me:recharge'] === true);
const rechargeOpen = ref(false);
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
  [canRecharge, returnOrderId],
  ([allowed, id]) => {
    if (allowed && id) {
      activeRechargeId.value = id;
      rechargeOpen.value = true;
    }
  },
  { immediate: true }
);
watch(rechargeOpen, open => {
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

const accountStatusText = computed(() => {
  if (!account.value?.id) return t('commerce.myAssets.statusUnopened');
  return account.value.status === 1 ? t('common.normal') : t('commerce.myAssets.statusFrozen');
});
const accountStatusTone = computed(() => {
  if (!account.value?.id) return 'info';
  return account.value.status === 1 ? 'success' : 'danger';
});

const sourceTabs = computed(() => [
  { label: t('commerce.myAssets.allSourcesTab'), value: '' },
  { label: t('commerce.entrySource.recharge'), value: 'RECHARGE' },
  { label: t('commerce.entrySource.directPay'), value: 'DIRECT_PAY' },
  { label: t('commerce.entrySource.refundHold'), value: 'REFUND_HOLD' },
  { label: t('commerce.entrySource.refundRelease'), value: 'REFUND_RELEASE' },
  { label: t('commerce.entrySource.redemption'), value: 'REDEMPTION' },
  { label: t('commerce.entrySource.manual'), value: 'MANUAL' },
  { label: t('commerce.entrySource.reversal'), value: 'REVERSAL' },
]);
const sourceType = ref('');
const includeDirectPassThrough = ref(false);

const { data, loading, page, search, load, changePage, changeSize } = usePagedList({
  fetcher: getMyEntries,
  createInitialQuery: () => ({ source_type: '', include_direct_pass_through: false }),
  resolveResponse: result => result,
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
const selectSource = (value: string) => {
  sourceType.value = value;
  return search({
    source_type: value,
    include_direct_pass_through: includeDirectPassThrough.value,
  });
};
const handlePassThroughChange = (value: boolean | string | number) => {
  includeDirectPassThrough.value = Boolean(value);
  return search({
    source_type: sourceType.value,
    include_direct_pass_through: includeDirectPassThrough.value,
  });
};
interface EntryRowLike {
  source_type?: string;
  source_id?: string;
  order_id?: string;
  delta?: string;
}
const isFallbackDirectEntry = (row: EntryRowLike): boolean =>
  row.source_type === 'DIRECT_PAY' && !row.order_id && pointsSign(row.delta) > 0;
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
const reload = () => Promise.all([loadAccount(undefined), load()]);
onMounted(reload);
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
  color: var(--el-color-success);
}

.points-stat__value--negative {
  color: var(--el-color-danger);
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

.points-ledger__pass-through {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  cursor: pointer;
}

.ledger-source-cell {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-1);
}

.ledger-reason-cell {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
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
  color: var(--el-color-success);
}

.ledger-delta--negative {
  color: var(--el-color-danger);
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
