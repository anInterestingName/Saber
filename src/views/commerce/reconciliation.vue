<template>
  <page-container
    layout="workspace"
    :title="t('commerce.reconciliation.pageTitle')"
    :description="t('commerce.reconciliation.pageDesc')"
    :tabs="tabs"
    :active-tab="activeTab"
    :show-breadcrumb="false"
    @tab-change="tab => (activeTab = tab as 'ledger' | 'payment')"
  >
    <el-result
      v-if="!canCheck && !canViewPayment"
      icon="warning"
      :title="t('commerce.reconciliation.noPermission')"
    />
    <div v-if="canCheck" v-show="activeTab === 'ledger'" class="reconcile-tab-pane">
      <search-panel
        ref="form"
        class="reconcile-search-panel"
        :model="filters"
        label-width="auto"
        :loading="loading"
        :disabled="loading"
        :submit-text="t('commerce.reconciliation.startReconcile')"
        @search="start"
        @reset="reset"
      >
        <el-col :xs="24" :md="14">
          <el-form-item
            :label="t('commerce.reconciliation.timeRangeLabel')"
            prop="dates"
            :rules="dateRules"
          >
            <el-date-picker
              v-model="filters.dates"
              type="datetimerange"
              :start-placeholder="t('commerce.common.startTime')"
              :end-placeholder="t('commerce.common.endTime')"
              unlink-panels
              class="reconcile-date-range"
              :disabled-date="futureDate"
            />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :md="10">
          <el-form-item
            :label="t('commerce.reconciliation.accountIdOptional')"
            prop="account_id"
            :rules="idRules"
          >
            <el-input
              v-model.trim="filters.account_id"
              maxlength="19"
              :readonly="!!rowAccount"
              clearable
              :placeholder="t('commerce.reconciliation.accountIdPlaceholder')"
            />
          </el-form-item>
        </el-col>
      </search-panel>

      <list-panel
        v-if="(result && scope) || loadFailed"
        :loading="loading"
        :failed="loadFailed"
        :title="t('commerce.reconciliation.resultTitle', { page })"
        @retry="retryReconcile"
      >
        <template v-if="result?.truncated && !loadFailed" #actions>
          <el-tooltip
            :content="
              result.next_cursor
                ? t('commerce.reconciliation.truncatedNext')
                : t('commerce.reconciliation.truncatedNarrow')
            "
            placement="top"
          >
            <status-tag type="warning" :label="t('commerce.reconciliation.truncatedBadge')" />
          </el-tooltip>
        </template>

        <div v-if="result && scope" class="reconcile-result-body">
          <detail-section variant="bordered" :columns="3" :divided="false">
            <field-value
              :label="t('commerce.reconciliation.checkedAtLabel')"
              :value="formatDateTime(result.checked_at)"
              mono
            />
            <field-value
              :label="t('commerce.reconciliation.scannedRootsLabel')"
              :value="formatPoints(result.scanned_roots)"
              mono
            />
            <field-value
              :label="t('commerce.reconciliation.discrepancyCountLabel')"
              :value="formatPoints(result.records.length)"
              mono
            />
            <field-value
              :label="t('commerce.reconciliation.scopeLabel')"
              :value="
                scope.account_id
                  ? t('commerce.reconciliation.scopeAccount', { id: scope.account_id })
                  : t('commerce.reconciliation.scopeAll')
              "
              :mono="Boolean(scope.account_id)"
              :copyable="Boolean(scope.account_id)"
            />
            <field-value
              :label="t('commerce.reconciliation.timeWindowLabel')"
              :value="`${formatDateTime(scope.from_time)} ~ ${formatDateTime(scope.to_time)}`"
              mono
              span="full"
            />
          </detail-section>

          <el-table
            :data="result.records"
            :empty-text="
              result.scanned_roots === 0
                ? t('commerce.reconciliation.emptyNoSubjects')
                : t('commerce.reconciliation.emptyNoDiscrepancies')
            "
          >
            <el-table-column :label="t('commerce.reconciliation.discrepancyType')" min-width="160">
              <template #default="{ row }">
                <status-tag type="warning" :label="kinds[row.kind] || row.kind" />
              </template>
            </el-table-column>
            <el-table-column :label="t('commerce.reconciliation.subjectId')" min-width="210">
              <template #default="{ row }">
                <copy-chip :value="row.subject_id" />
              </template>
            </el-table-column>
            <el-table-column
              prop="message"
              :label="t('commerce.reconciliation.message')"
              min-width="320"
              show-overflow-tooltip
            />
          </el-table>
        </div>

        <template v-if="result?.next_cursor && !loadFailed" #footer>
          <div class="reconcile-footer">
            <el-button :disabled="!sameScope" :loading="loading" @click="nextPage">
              {{ t('commerce.reconciliation.nextPage') }}
            </el-button>
          </div>
        </template>
      </list-panel>
    </div>
    <payment-discrepancies v-if="canViewPayment" v-show="activeTab === 'payment'" />
  </page-container>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import type { FormInstance } from 'element-plus';
import {
  reconcile,
  type ReconcileQuery,
  type ReconcileResult,
} from '@/api/commerce/reconciliation';
import CopyChip from '@/components/copy-chip/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import PageContainer from '@/components/page-container/main.vue';
import SearchPanel from '@/components/search-panel/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useUserStore } from '@/store/user';
import { positiveInt64 } from './adminInput';
import { useCommerceAction } from './adminSupport';
import PaymentDiscrepancies from './components/payment-discrepancies.vue';
import { formatDateTime, formatPoints } from './selfServicePresentation';

const { t } = useI18n();
const canCheck = useCommerceAction('reconcile:view');
const user = useUserStore();
const canViewPayment = computed(() => user.permission['commerce:payment:reconcile:view'] === true);
const tabs = computed(() => {
  const list: Array<{ key: 'ledger' | 'payment'; label: string }> = [];
  if (canCheck.value) {
    list.push({ key: 'ledger', label: t('commerce.reconciliation.pageTitle') });
  }
  if (canViewPayment.value) {
    list.push({ key: 'payment', label: t('commerce.recharge.discrepancies') });
  }
  return list;
});
const activeTab = ref<'ledger' | 'payment'>(canCheck.value ? 'ledger' : 'payment');
watch(
  tabs,
  list => {
    if (!list.length) return;
    if (!list.some(item => item.key === activeTab.value)) {
      activeTab.value = list[0].key;
    }
  },
  { immediate: true }
);
const route = useRoute();
const rowAccount = computed(() => {
  const id = route.query.account_id;
  return typeof id === 'string' && positiveInt64(id) ? id : '';
});
const form = ref<Pick<FormInstance, 'validate' | 'clearValidate'>>();
const loading = ref(false);
const page = ref(1);
const scope = ref<ReconcileQuery>();
const result = ref<ReconcileResult>();
const blank = () => ({ account_id: rowAccount.value, dates: null as [Date, Date] | null });
const filters = ref(blank());
const kinds = computed<Record<string, string>>(() => ({
  ACCOUNT_CHAIN: t('commerce.reconciliation.kindAccountChain'),
  ORDER_SETTLEMENT: t('commerce.reconciliation.kindOrderSettlement'),
  CARD_DELIVERY: t('commerce.reconciliation.kindCardDelivery'),
}));
const futureDate = (date: Date) => date.getTime() > Date.now();
const dateRules = computed(() => [
  {
    required: true,
    validator: (_rule: object, dates: [Date, Date] | null) => {
      if (!dates || dates.length !== 2) return false;
      const [from, to] = dates.map(date => date.getTime());
      return to <= Date.now() && to > from && to - from <= 31 * 86400000;
    },
    message: t('commerce.reconciliation.invalidDateRange'),
  },
]);
const idRules = computed(() => [
  {
    validator: (_rule: object, value: string) => !value || positiveInt64(value),
    message: t('commerce.reconciliation.invalidAccountId'),
  },
]);
const sameScope = computed(() => {
  const dates = filters.value.dates;
  return (
    !!scope.value &&
    !!dates &&
    dates.length === 2 &&
    filters.value.account_id === scope.value.account_id &&
    dates[0].toISOString() === scope.value.from_time &&
    dates[1].toISOString() === scope.value.to_time
  );
});
const reset = () => {
  filters.value = blank();
  scope.value = undefined;
  result.value = undefined;
  loadFailed.value = false;
  lastAction.value = null;
  form.value?.clearValidate();
};
const loadFailed = ref(false);
const lastAction = ref<'start' | 'next' | null>(null);
watch(rowAccount, reset);
const start = async () => {
  if (!canCheck.value || loading.value || !form.value) return;
  lastAction.value = 'start';
  loadFailed.value = false;
  loading.value = true;
  try {
    if (!(await form.value.validate().catch(() => false)) || !filters.value.dates) return;
    const [from, to] = filters.value.dates;
    const query = {
      account_id: filters.value.account_id,
      from_time: from.toISOString(),
      to_time: to.toISOString(),
    };
    const selectedRow = rowAccount.value;
    const next = await reconcile(query);
    if (selectedRow !== rowAccount.value) return;
    result.value = next;
    scope.value = query;
    page.value = 1;
  } catch {
    loadFailed.value = true;
  } finally {
    loading.value = false;
  }
};
const nextPage = async () => {
  if (
    !canCheck.value ||
    loading.value ||
    !sameScope.value ||
    !scope.value ||
    !result.value?.next_cursor
  )
    return;
  lastAction.value = 'next';
  loadFailed.value = false;
  loading.value = true;
  try {
    const currentScope = scope.value;
    const next = await reconcile(currentScope, result.value.next_cursor);
    if (scope.value !== currentScope) return;
    result.value = next;
    page.value++;
  } catch {
    loadFailed.value = true;
  } finally {
    loading.value = false;
  }
};
const retryReconcile = () => {
  if (lastAction.value === 'next' && result.value?.next_cursor) {
    return nextPage();
  }
  return start();
};
</script>

<style scoped>
.reconcile-tab-pane {
  display: grid;
  gap: var(--saber-space-4);
}

.reconcile-search-panel {
  --saber-search-column-width: clamp(280px, 42%, 520px);
}

.reconcile-date-range {
  width: 100%;
}

.reconcile-result-body {
  display: grid;
  gap: var(--saber-space-4);
}

.reconcile-footer {
  display: flex;
  justify-content: flex-end;
}
</style>
