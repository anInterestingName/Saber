<template>
  <div class="ledger-shell">
    <section class="ledger-hero">
      <div class="ledger-hero__main">
        <div class="ledger-hero__label">{{ t('commerce.asset.availablePoints') }}</div>
        <div class="ledger-hero__value-row">
          <span class="ledger-hero__balance saber-mono">
            {{ formatBalanceMoney(account.available) }}
          </span>
        </div>
        <div class="ledger-hero__chips">
          <span class="ledger-hero__chip">
            <span class="ledger-hero__chip-label">{{ t('commerce.ledger.accountIdPrefix') }}</span>
            <copy-chip
              :value="account.id"
              :label="t('commerce.ledger.accountIdPrefix')"
              truncate
            />
          </span>
          <span class="ledger-hero__chip">
            <span class="ledger-hero__chip-label">UID</span>
            <copy-chip :value="account.owner_id" label="UID" truncate />
          </span>
          <span v-if="account.state_revision" class="ledger-rev-chip saber-mono">
            {{ t('commerce.asset.revisionShort', { revision: account.state_revision }) }}
          </span>
        </div>
      </div>

      <div v-if="canAdjust || canReconcile || canFreeze" class="ledger-hero__actions">
        <el-button
          v-if="canAdjust"
          type="primary"
          size="small"
          :disabled="disabled || adjustDisabled || account.status !== 1"
          @click="emit('adjust')"
        >
          {{ t('commerce.asset.manualAdjust') }}
        </el-button>
        <el-button v-if="canReconcile" size="small" :disabled="disabled" @click="emit('reconcile')">
          {{ t('commerce.asset.reconcile') }}
        </el-button>
        <el-button
          v-if="canFreeze"
          size="small"
          plain
          :type="account.status === 1 ? 'danger' : 'success'"
          :disabled="disabled"
          @click="emit('toggleStatus')"
        >
          {{ account.status === 1 ? t('commerce.asset.actionFreeze') : t('commerce.asset.actionUnfreeze') }}
        </el-button>
      </div>
    </section>

    <div class="ledger-toolbar">
      <div
        class="ledger-toolbar__filters"
        role="group"
        :aria-label="t('commerce.ledger.sourceTypeAria')"
      >
        <el-button
          v-for="tab in sourceTabs"
          :key="tab.value"
          size="small"
          round
          :type="source === tab.value ? 'primary' : 'default'"
          :plain="source !== tab.value"
          :disabled="loading"
          @click="selectSource(tab.value)"
        >
          {{ tab.label }}
        </el-button>
      </div>
      <div class="ledger-toolbar__tools">
        <span v-if="page.total > 0" class="ledger-toolbar__count saber-mono">
          {{ t('commerce.myAssets.totalRecords', { count: page.total }) }}
        </span>
        <el-button size="small" :icon="Refresh" :loading="loading" @click="refresh">
          {{ t('common.refresh') }}
        </el-button>
      </div>
    </div>

    <list-panel title="" compact class="ledger-list-panel" :failed="failed" :loading="loading" @retry="refresh">
      <div class="ledger-table-card">
        <el-table v-loading="loading" :data="entries" row-key="id">
          <el-table-column type="expand" width="40">
            <template #default="{ row }">
              <div class="ledger-expand-box">
                <detail-section variant="bordered" :columns="2" :divided="false">
                  <field-value
                    :label="t('commerce.ledger.entryId')"
                    :value="row.id"
                    mono
                    copyable
                  />
                  <field-value
                    :label="t('commerce.ledger.accountRevision')"
                    :value="row.account_revision"
                    mono
                  />
                  <field-value
                    :label="t('commerce.ledger.sourceId')"
                    :value="row.source_id"
                    empty-text="—"
                    mono
                    :copyable="Boolean(row.source_id)"
                  />
                  <field-value
                    v-if="entryOrderId(row)"
                    :label="t('commerce.ledger.orderIdLabel')"
                    :value="entryOrderId(row)"
                    mono
                    copyable
                  />
                  <field-value
                    :label="t('commerce.ledger.reversalOfId')"
                    :value="row.reversal_of_id"
                    empty-text="—"
                    mono
                    :copyable="Boolean(row.reversal_of_id)"
                  />
                  <field-value
                    :label="t('commerce.ledger.operatorId')"
                    :value="row.create_user"
                    mono
                    copyable
                  />
                  <field-value
                    :label="t('commerce.ledger.createdAt')"
                    :value="formatDateTime(row.create_time)"
                    mono
                  />
                  <field-value
                    :label="t('commerce.ledger.reason')"
                    :value="entryDisplayReason(row)"
                    empty-text="—"
                    multiline
                    span="full"
                  />
                </detail-section>
              </div>
            </template>
          </el-table-column>

          <el-table-column :label="t('commerce.ledger.typeAndReason')" min-width="160">
            <template #default="{ row }">
              <div class="ledger-type-cell">
                <div class="ledger-type-cell__tags">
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
                <span class="ledger-type-cell__reason" :title="entryDisplayReason(row)">
                  {{ entryDisplayReason(row) }}
                </span>
              </div>
            </template>
          </el-table-column>

          <el-table-column :label="t('commerce.ledger.delta')" min-width="96">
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

          <el-table-column :label="t('commerce.ledger.balanceChange')" min-width="140">
            <template #default="{ row }">
              <span class="ledger-balance saber-mono">
                {{ formatBalanceMoney(row.before_value) }} →
                <strong>{{ formatBalanceMoney(row.after_value) }}</strong>
              </span>
            </template>
          </el-table-column>

          <el-table-column :label="t('commerce.ledger.createdAt')" min-width="168">
            <template #default="{ row }">
              <span class="saber-mono ledger-time">{{ formatDateTime(row.create_time) }}</span>
            </template>
          </el-table-column>

          <el-table-column
            v-if="canReverse"
            :label="t('common.actions')"
            width="88"
            align="center"
          >
            <template #default="{ row }">
              <el-button
                v-if="row.source_type === 'MANUAL'"
                link
                type="primary"
                :disabled="disabled || account.status !== 1"
                @click="emit('reverse', row as Entry)"
              >
                {{ t('commerce.ledger.fullReversal') }}
              </el-button>
            </template>
          </el-table-column>

          <template #empty>
            <el-empty
              :description="source ? t('commerce.ledger.emptyFiltered') : t('commerce.ledger.emptyAll')"
            />
          </template>
        </el-table>
      </div>

      <template #footer>
        <list-pagination
          v-model:current-page="page.currentPage"
          v-model:page-size="page.pageSize"
          :total="page.total"
          :disabled="loading"
          @change="refresh"
        />
      </template>
    </list-panel>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { Refresh } from '@element-plus/icons-vue';
import { getEntries, type Account, type Entry, type EntrySource } from '@/api/commerce/asset';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import CopyChip from '@/components/copy-chip/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { usePagedList } from '@/composables/usePagedList';
import { useCommerceAction } from '../adminSupport';
import {
  entrySourceMeta,
  formatBalanceMoney,
  formatDateTime,
  formatSignedBalanceMoney,
  pointsSign,
} from '../selfServicePresentation';

const { t } = useI18n();
const props = withDefaults(
  defineProps<{
    account: Account;
    disabled: boolean;
    personal?: boolean;
    canAdjust?: boolean;
    canReconcile?: boolean;
    canFreeze?: boolean;
    adjustDisabled?: boolean;
  }>(),
  {
    personal: false,
    canAdjust: false,
    canReconcile: false,
    canFreeze: false,
    adjustDisabled: false,
  }
);
const emit = defineEmits<{
  reverse: [entry: Entry];
  adjust: [];
  reconcile: [];
  toggleStatus: [];
}>();
const canReverse = useCommerceAction('asset:reverse');
const entryOrderId = (row: { order_id?: string }): string =>
  typeof row.order_id === 'string' ? row.order_id.trim() : '';

const isFallbackDirectEntry = (row: {
  source_type?: string;
  order_id?: string;
  delta?: string;
}): boolean => row.source_type === 'DIRECT_PAY' && !entryOrderId(row) && pointsSign(row.delta) > 0;

const entryDisplayReason = (row: {
  source_type?: string;
  order_id?: string;
  delta?: string;
  reason?: string;
}): string =>
  isFallbackDirectEntry(row)
    ? t('commerce.ledger.directFallbackEntryDesc', { amount: formatBalanceMoney(row.delta) })
    : row.reason || '—';

const sourceTabs = computed<Array<{ label: string; value: EntrySource | '' }>>(() => [
  { label: t('commerce.myAssets.allSourcesTab'), value: '' },
  { label: t('commerce.entrySource.manual'), value: 'MANUAL' },
  { label: t('commerce.entrySource.redemption'), value: 'REDEMPTION' },
  { label: t('commerce.entrySource.reversal'), value: 'REVERSAL' },
  { label: t('commerce.entrySource.recharge'), value: 'RECHARGE' },
  { label: t('commerce.entrySource.refundHold'), value: 'REFUND_HOLD' },
  { label: t('commerce.entrySource.refundRelease'), value: 'REFUND_RELEASE' },
]);

const source = ref<EntrySource | ''>('');
const {
  data: entries,
  loading,
  failed,
  page,
  search,
  refresh,
} = usePagedList({
  createInitialQuery: () => ({ account_id: props.account.id, source_type: source.value }),
  fetcher: getEntries,
  resolveResponse: result => result,
});
const searchEntries = () => search({ account_id: props.account.id, source_type: source.value });
const selectSource = (value: EntrySource | '') => {
  source.value = value;
  return searchEntries();
};
onMounted(searchEntries);
defineExpose({ refresh });
</script>

<style scoped>
.ledger-shell {
  display: grid;
  gap: var(--saber-space-4);
}

.ledger-shell .ledger-list-panel {
  padding: 0;
}

.ledger-table-card {
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  overflow-x: auto;
  overflow-y: hidden;
  --saber-table-cell-padding-y: var(--saber-space-3);
}

.ledger-expand-box {
  margin: 0 var(--saber-space-3);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
}

.ledger-hero {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-4);
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
}

.ledger-hero__main {
  display: grid;
  gap: var(--saber-space-2);
  min-width: 0;
}

.ledger-hero__label {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.ledger-hero__value-row {
  display: flex;
  align-items: baseline;
  gap: var(--saber-space-1);
}

.ledger-hero__balance {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-2xl);
  font-weight: 700;
  line-height: var(--saber-line-height-tight);
}

.ledger-hero__unit {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.ledger-hero__chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.ledger-hero__chip {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
}

.ledger-hero__chip-label {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.ledger-rev-chip {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
  padding: 0 var(--saber-space-2);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-xs);
  background: var(--saber-surface);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.ledger-hero__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.ledger-hero__actions .el-button + .el-button {
  margin-left: 0;
}

.ledger-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
}

.ledger-toolbar__filters,
.ledger-toolbar__tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.ledger-toolbar__filters .el-button + .el-button {
  margin-left: 0;
}

.ledger-toolbar__count {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.ledger-type-cell {
  display: grid;
  justify-items: start;
  gap: var(--saber-space-1);
  min-width: 0;
}

.ledger-type-cell__tags {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-1);
}

.ledger-type-cell__reason {
  max-width: 100%;
  overflow: hidden;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ledger-delta {
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
}

.ledger-delta--positive {
  color: var(--saber-delta-positive);
}

.ledger-delta--negative {
  color: var(--saber-delta-negative);
}

.ledger-balance {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  white-space: nowrap;
}

.ledger-balance strong {
  color: var(--saber-text-primary);
  font-weight: 600;
}

.ledger-time {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  white-space: nowrap;
}
</style>
