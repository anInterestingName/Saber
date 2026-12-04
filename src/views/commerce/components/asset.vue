<template>
  <search-panel
    :model="filters"
    label-width="auto"
    :loading="loading"
    @search="searchAccounts"
    @reset="resetFilters"
  >
    <el-col :xs="24" :sm="12" :md="10">
      <el-form-item :label="t('commerce.asset.accountOrEmail')">
        <el-input
          v-model.trim="filters.keyword"
          :placeholder="t('commerce.asset.accountOrEmailPlaceholder')"
          maxlength="254"
          clearable
        />
      </el-form-item>
    </el-col>
  </search-panel>

  <list-panel title="">
    <el-alert
      v-if="lastEntry"
      class="asset-alert"
      type="success"
      show-icon
      @close="lastEntry = undefined"
    >
      <template #title>
        <div class="asset-alert__content">
          <span>
            {{
              t('commerce.asset.lastEntryAlert', {
                id: lastEntry.id,
                before: formatPoints(lastEntry.before_value),
                after: formatPoints(lastEntry.after_value),
                delta: formatSignedPointsGrouped(lastEntry.delta),
              })
            }}
          </span>
          <el-button
            v-if="lastEntryAccount"
            link
            type="primary"
            @click="openLedger(lastEntryAccount)"
          >
            {{ t('commerce.asset.viewLastEntryLedger') }}
          </el-button>
        </div>
      </template>
    </el-alert>

    <el-table v-loading="loading" :data="accounts" row-key="owner_id">
      <el-table-column :label="t('commerce.asset.userColumn')" min-width="280">
        <template #default="{ row }">
          <div class="account-user-cell">
            <span class="account-avatar" aria-hidden="true">{{ ownerAvatar(row as Account) }}</span>
            <div class="account-user-cell__body">
              <div class="account-user-cell__primary">
                <span class="account-user-cell__name">{{ row.owner_name || '—' }}</span>
                <commerce-id-chip
                  :value="row.owner_id"
                  prefix="UID"
                  shorten
                  :tooltip="t('commerce.asset.copyUidTooltip', { uid: row.owner_id })"
                />
              </div>
              <div class="account-user-cell__account saber-mono">
                {{ row.owner_account || row.owner_id }}
              </div>
            </div>
          </div>
        </template>
      </el-table-column>

      <el-table-column :label="t('commerce.asset.availablePoints')" min-width="150">
        <template #default="{ row }">
          <span class="points-amount saber-mono">
            <span
              class="points-amount__value"
              :class="{ 'points-amount__value--zero': pointsSign(row.available) === 0 }"
            >
              {{ formatPoints(row.available) }}
            </span>
            <span class="points-amount__unit">{{ t('commerce.common.pointsUnit') }}</span>
          </span>
        </template>
      </el-table-column>

      <el-table-column :label="t('common.status')" min-width="120">
        <template #default="{ row }">
          <commerce-status-tag
            :type="accountStatusMeta(row as Account).tagType"
            :label="accountStatusMeta(row as Account).label"
          />
        </template>
      </el-table-column>

      <el-table-column :label="t('commerce.asset.stateRevision')" min-width="120">
        <template #default="{ row }">
          <span class="saber-mono revision-text">
            {{
              row.id && row.state_revision
                ? t('commerce.asset.revisionShort', { revision: row.state_revision })
                : '—'
            }}
          </span>
        </template>
      </el-table-column>

      <el-table-column :label="t('common.actions')" width="220" fixed="right" align="center">
        <template #default="{ row }">
          <row-actions
            :actions="getRowActions(row as Account)"
            :disabled="busy"
            :max-inline="3"
            @action="key => handleRowAction(key, row as Account)"
          />
        </template>
      </el-table-column>
    </el-table>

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

  <detail-drawer
    v-model="ledgerVisible"
    :title="t('commerce.asset.ledgerDrawerTitle')"
    :subtitle="selectedAccount ? ledgerDrawerSubtitle(selectedAccount) : undefined"
    size="lg"
    :submitting="submitting"
    @close="clearLedger"
  >
    <template v-if="selectedAccount" #status>
      <commerce-status-tag
        :type="accountStatusMeta(selectedAccount).tagType"
        :label="accountStatusMeta(selectedAccount).label"
      />
    </template>

    <ledger
      v-if="selectedAccount"
      :key="selectedAccount.id"
      ref="ledger"
      :account="selectedAccount"
      :disabled="submitting || busy"
      :can-adjust="canAdjust && canAdjustAccount(selectedAccount)"
      :can-reconcile="canReconcile"
      :can-freeze="canFreeze"
      :adjust-disabled="!!pending"
      @reverse="openReverse"
      @adjust="openAdjust(selectedAccount)"
      @reconcile="goToReconciliation(selectedAccount.id)"
      @toggle-status="toggleStatus(selectedAccount)"
    />

    <template #footer="{ close }">
      <div class="drawer-footer-bar">
        <span class="drawer-footer-bar__hint">{{ t('commerce.ledger.footerHint') }}</span>
        <el-button @click="close">{{ t('common.close') }}</el-button>
      </div>
    </template>
  </detail-drawer>

  <app-dialog
    v-model="visible"
    size="sm"
    :title="targetEntry ? t('commerce.asset.reverseDialogTitle') : t('commerce.asset.adjustDialogTitle')"
    :submitting="submitting"
    @close="clearDraft"
  >
    <el-form ref="form" :model="draft" label-position="top" :disabled="submitting || !!pending">
      <el-form-item :label="t('commerce.asset.targetUser')" prop="owner_id" :rules="ownerRules">
        <div v-if="fixedTarget && targetAccount" class="dialog-account-card">
          <div class="dialog-account-card__user">
            <span class="account-avatar" aria-hidden="true">{{ ownerAvatar(targetAccount) }}</span>
            <div class="dialog-account-card__meta">
              <div class="dialog-account-card__name-row">
                <span class="dialog-account-card__name">{{ accountLabel(targetAccount) }}</span>
                <commerce-status-tag
                  :type="accountStatusMeta(targetAccount).tagType"
                  :label="accountStatusMeta(targetAccount).label"
                />
              </div>
              <span class="dialog-account-card__uid saber-mono">{{ targetAccount.owner_id }}</span>
            </div>
          </div>
          <div class="dialog-account-card__balance">
            <span class="dialog-account-card__balance-label">
              {{ t('commerce.asset.currentAvailableLabel') }}
            </span>
            <span class="dialog-account-card__balance-value saber-mono">
              {{ formatPoints(targetAccount.available) }}
            </span>
          </div>
        </div>
        <template v-else>
          <el-select
            v-model="draft.owner_id"
            class="dialog-user-select"
            filterable
            remote
            clearable
            :value-on-clear="''"
            :remote-method="searchCandidates"
            :loading="candidates.loading.value"
            :no-data-text="
              candidates.failed.value
                ? t('commerce.asset.searchFailed')
                : t('commerce.asset.noMatchingUsers')
            "
            :placeholder="t('commerce.asset.searchUserPlaceholder')"
            @change="selectCandidate"
          >
            <el-option
              v-for="account in candidates.options.value"
              :key="account.owner_id"
              :value="account.owner_id"
              :label="accountLabel(account)"
            />
          </el-select>
          <div v-if="targetAccount" class="dialog-account-card dialog-account-card--inline">
            <div class="dialog-account-card__user">
              <span class="account-avatar" aria-hidden="true">{{ ownerAvatar(targetAccount) }}</span>
              <div class="dialog-account-card__meta">
                <div class="dialog-account-card__name-row">
                  <span class="dialog-account-card__name">{{ accountLabel(targetAccount) }}</span>
                  <commerce-status-tag
                    :type="accountStatusMeta(targetAccount).tagType"
                    :label="accountStatusMeta(targetAccount).label"
                  />
                </div>
                <span class="dialog-account-card__uid saber-mono">{{ targetAccount.owner_id }}</span>
              </div>
            </div>
            <div class="dialog-account-card__balance">
              <span class="dialog-account-card__balance-label">
                {{ t('commerce.asset.currentAvailableLabel') }}
              </span>
              <span class="dialog-account-card__balance-value saber-mono">
                {{ formatPoints(targetAccount.available) }}
              </span>
            </div>
          </div>
        </template>
      </el-form-item>

      <template v-if="targetEntry">
        <div class="reverse-origin-card">
          <div class="reverse-origin-card__header">
            <span class="reverse-origin-card__title">{{ t('commerce.asset.reverseOriginTitle') }}</span>
            <commerce-status-tag
              :type="entrySourceMeta(targetEntry.source_type).tagType"
              :label="entrySourceMeta(targetEntry.source_type).label"
            />
          </div>
          <div class="reverse-origin-card__grid">
            <div class="reverse-origin-card__item">
              <span class="reverse-origin-card__label">{{ t('commerce.ledger.entryId') }}</span>
              <commerce-id-chip :value="targetEntry.id" />
            </div>
            <div class="reverse-origin-card__item">
              <span class="reverse-origin-card__label">
                {{ t('commerce.asset.reverseOriginDeltaLabel') }}
              </span>
              <span class="reverse-origin-card__delta saber-mono">
                <span>{{ formatSignedPointsGrouped(targetEntry.delta) }}</span>
                <span>→</span>
                <strong
                  :class="{
                    'delta-positive': pointsSign(delta) > 0,
                    'delta-negative': pointsSign(delta) < 0,
                  }"
                >
                  {{ formatSignedPointsGrouped(delta) }}
                </strong>
              </span>
            </div>
            <div class="reverse-origin-card__item reverse-origin-card__item--full">
              <span class="reverse-origin-card__label">
                {{ t('commerce.asset.reverseOriginReasonLabel') }}
              </span>
              <span class="reverse-origin-card__reason">{{ targetEntry.reason || '—' }}</span>
            </div>
          </div>
        </div>
        <p class="reverse-notice-text">
          {{
            t('commerce.asset.reverseNotice', {
              id: targetEntry.id,
              delta: targetEntry.delta,
            })
          }}
        </p>
      </template>

      <template v-else>
        <el-form-item :label="t('commerce.asset.adjustType')">
          <el-radio-group v-model="draft.direction">
            <el-radio-button value="grant">{{ t('commerce.asset.grant') }}</el-radio-button>
            <el-radio-button value="deduct">{{ t('commerce.asset.deduct') }}</el-radio-button>
          </el-radio-group>
        </el-form-item>

        <el-form-item prop="amount" :rules="idRules">
          <template #label>
            <div class="form-label-with-chips">
              <span>{{ t('commerce.asset.pointsAmount') }}</span>
              <div class="quick-chips">
                <span class="quick-chips__label">{{ t('commerce.asset.quickAmountLabel') }}</span>
                <el-button
                  v-for="amt in quickAmounts"
                  :key="amt"
                  size="small"
                  :disabled="submitting || !!pending"
                  @click="draft.amount = amt"
                >
                  {{ amt }}
                </el-button>
              </div>
            </div>
          </template>
          <el-input v-model.trim="draft.amount" maxlength="19" inputmode="numeric" />
        </el-form-item>
      </template>

      <div
        v-if="targetAccount"
        class="balance-preview"
        :class="{ 'balance-preview--danger': isEstimatedNegative }"
      >
        <div class="balance-preview__row">
          <span class="balance-preview__label">
            {{
              estimated !== null
                ? t('commerce.asset.balancePreviewLabel')
                : t('commerce.asset.currentAvailableLabel')
            }}
          </span>
          <span class="balance-preview__values saber-mono">
            <span>{{ formatPoints(targetAccount.available) }}</span>
            <template v-if="estimated !== null">
              <span
                class="balance-preview__delta"
                :class="{
                  'delta-positive': pointsSign(delta) > 0,
                  'delta-negative': pointsSign(delta) < 0,
                }"
              >
                {{ formatSignedPointsGrouped(delta) }}
              </span>
              <span>=</span>
              <strong>{{ formatPoints(estimated) }}</strong>
            </template>
          </span>
        </div>
        <div v-if="isEstimatedNegative && estimated !== null" class="balance-preview__hint">
          {{ t('commerce.asset.balancePreviewInsufficient', { estimated: formatPoints(estimated) }) }}
        </div>
        <div v-else class="balance-preview__hint">
          {{
            estimated !== null
              ? t('commerce.asset.availableAtQueryWithEstimate', {
                  available: targetAccount.available,
                  estimated,
                })
              : t('commerce.asset.availableAtQuery', { available: targetAccount.available })
          }}
        </div>
      </div>

      <el-form-item prop="reason" :rules="reasonRules">
        <template #label>
          <div class="form-label-with-chips">
            <span>{{ t('commerce.asset.reason') }}</span>
            <div class="quick-chips">
              <el-button
                v-for="item in quickReasons"
                :key="item"
                size="small"
                :disabled="submitting || !!pending"
                @click="draft.reason = item"
              >
                {{ item }}
              </el-button>
            </div>
          </div>
        </template>
        <el-input v-model.trim="draft.reason" type="textarea" maxlength="500" show-word-limit />
      </el-form-item>
    </el-form>

    <el-alert
      v-if="pending"
      class="dialog-pending-alert"
      :title="t('commerce.asset.pendingAlert')"
      type="warning"
      :closable="false"
      show-icon
    />

    <template #footer="{ cancel }">
      <el-button :disabled="submitting" @click="cancel">{{ t('common.close') }}</el-button>
      <el-button
        type="primary"
        :loading="submitting"
        :disabled="targetEntry ? !canReverse : !canAdjust"
        @click="submit"
      >
        {{ pending ? t('commerce.common.retryOriginalRequest') : t('commerce.asset.confirmContinue') }}
      </el-button>
    </template>
  </app-dialog>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { ElMessage, ElMessageBox, type FormInstance } from 'element-plus';
import { BladeBusinessError } from '@/axios';
import {
  adjustPoints,
  getAccounts,
  reverseEntry,
  setAccountStatus,
  type Account,
  type Entry,
} from '@/api/commerce/asset';
import AppDialog from '@/components/app-dialog/main.vue';
import DetailDrawer from '@/components/detail-drawer/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import RowActions from '@/components/row-actions/main.vue';
import SearchPanel from '@/components/search-panel/main.vue';
import { usePagedList } from '@/composables/usePagedList';
import { useRemoteOptions } from '@/composables/useRemoteOptions';
import { getAuthSession, isSessionCurrent, subscribeAuthSession } from '@/utils/session';
import { newRequestId, positiveInt64 } from '../adminInput';
import { useCommerceAction, useConfirmedAction } from '../adminSupport';
import {
  entrySourceMeta,
  formatPoints,
  formatSignedPointsGrouped,
  pointsSign,
} from '../selfServicePresentation';
import CommerceIdChip from './commerce-id-chip.vue';
import CommerceStatusTag from './commerce-status-tag.vue';
import Ledger from './ledger.vue';

interface PointsHeaderState {
  loading: boolean;
  busy: boolean;
  pending: boolean;
  pendingIsReverse: boolean;
  total: number;
}

const props = withDefaults(
  defineProps<{
    status?: number;
  }>(),
  {
    status: 0,
  }
);

const emit = defineEmits<{
  'update:status': [status: number];
  'update:header-state': [state: PointsHeaderState];
}>();

const { t } = useI18n();
const router = useRouter();
const canView = useCommerceAction('asset:view');
const canAdjust = useCommerceAction('asset:adjust');
const canReverse = useCommerceAction('asset:reverse');
const canFreeze = useCommerceAction('asset:freeze');
const canReconcile = useCommerceAction('reconcile:view');
const { busy, run } = useConfirmedAction();
const initialQuery = () => ({ keyword: '', status: props.status });
const filters = ref(initialQuery());
const {
  data: accounts,
  page,
  loading,
  load,
  search,
  reset,
  refresh,
} = usePagedList({
  createInitialQuery: initialQuery,
  fetcher: getAccounts,
  resolveResponse: result => result,
});
const searchAccounts = () => search(filters.value);
const resetFilters = () => {
  filters.value = { keyword: '', status: 0 };
  if (props.status !== 0) {
    emit('update:status', 0);
  }
  return reset();
};
watch(
  () => props.status,
  nextStatus => {
    if (filters.value.status === nextStatus) return;
    filters.value.status = nextStatus;
    void searchAccounts();
  }
);
onMounted(() => {
  if (canView.value) void load();
});

const ledgerVisible = ref(false);
const selectedAccount = ref<Account>();
const ledger = ref<InstanceType<typeof Ledger>>();
const openLedger = (row: Account) => {
  selectedAccount.value = row;
  ledgerVisible.value = true;
};
const clearLedger = () => {
  if (!ledgerVisible.value) selectedAccount.value = undefined;
};
const toggleStatus = (row: Account) => {
  if (!canFreeze.value) return;
  const status = row.status === 1 ? 2 : 1;
  return run(
    t(status === 2 ? 'commerce.asset.confirmFreeze' : 'commerce.asset.confirmUnfreeze', {
      user: accountLabel(row),
    }),
    async () => {
      await setAccountStatus(row, status);
      if (selectedAccount.value?.id === row.id) selectedAccount.value = { ...row, status };
      await refresh();
    }
  );
};

const form = ref<FormInstance>();
const visible = ref(false);
const submitting = ref(false);
type PointWrite = {
  ownerId: string;
  delta: string;
  reason: string;
  entryId: string;
  requestId: string;
};
const pending = ref<Readonly<PointWrite>>();
const targetAccount = ref<Account>();
const targetEntry = ref<Entry>();
const fixedTarget = ref(false);
const lastEntry = ref<Entry>();
const blank = (owner_id = '') => ({ owner_id, direction: 'grant', amount: '', reason: '' });
const draft = ref(blank());
const quickAmounts = ['50', '100', '500', '1000'];
const quickReasons = computed(() => {
  if (targetEntry.value) {
    return [t('commerce.asset.quickReasonReverse1'), t('commerce.asset.quickReasonReverse2')];
  }
  if (draft.value.direction === 'deduct') {
    return [t('commerce.asset.quickReasonDeduct1')];
  }
  return [
    t('commerce.asset.quickReasonGrant1'),
    t('commerce.asset.quickReasonGrant2'),
    t('commerce.asset.quickReasonGrant3'),
  ];
});

const idRules = computed(() => [
  {
    required: true,
    validator: (_rule: object, value: string) => positiveInt64(value || ''),
    message: t('commerce.common.validPositiveInt'),
  },
]);
const ownerRules = computed(() => [
  { required: true, message: t('commerce.asset.targetUserRequired'), trigger: 'change' },
]);
const reasonRules = computed(() => [
  { required: true, whitespace: true, message: t('commerce.asset.reasonRequired') },
]);
const accountLabel = (row: Account) => {
  const account = row.owner_account || row.owner_id;
  return row.owner_name && row.owner_name !== account
    ? t('commerce.asset.accountLabelWithName', { name: row.owner_name, account })
    : account;
};
const ownerAvatar = (row: Account) => {
  const source = (row.owner_name || row.owner_account || row.owner_id || 'U').trim();
  return source.slice(0, 1).toUpperCase();
};
const accountStatusMeta = (
  row: Account
): { label: string; tagType: 'info' | 'success' | 'danger' } => {
  if (!row.id) return { label: t('commerce.asset.pendingOpen'), tagType: 'info' };
  return row.status === 1
    ? { label: t('common.normal'), tagType: 'success' }
    : { label: t('common.frozen'), tagType: 'danger' };
};
const ledgerDrawerSubtitle = (row: Account) => `${accountLabel(row)} · UID ${row.owner_id}`;

const canAdjustAccount = (row: Account) =>
  row.status === 1 &&
  (row.owner_status === 1 ||
    (row.owner_status === undefined && !row.owner_account && !row.owner_name));
const candidates = useRemoteOptions(async (keyword: string) => {
  const result = await getAccounts(1, 20, { keyword, status: 1 });
  return result.records.filter(canAdjustAccount);
});
const searchCandidates = (keyword: string) => {
  const term = keyword.trim();
  if (term) void candidates.load(term);
  else candidates.clear();
};
const selectCandidate = (ownerId: string) => {
  targetAccount.value = candidates.options.value.find(account => account.owner_id === ownerId);
};
const delta = computed(() => {
  if (targetEntry.value) return (-BigInt(targetEntry.value.delta)).toString();
  if (!positiveInt64(draft.value.amount)) return '';
  return draft.value.direction === 'grant' ? draft.value.amount : `-${draft.value.amount}`;
});
const estimatedBigInt = computed<bigint | null>(() => {
  if (!targetAccount.value || !delta.value) return null;
  try {
    return BigInt(targetAccount.value.available) + BigInt(delta.value);
  } catch {
    return null;
  }
});
const estimated = computed(() =>
  estimatedBigInt.value !== null ? estimatedBigInt.value.toString() : null
);
const isEstimatedNegative = computed(
  () => estimatedBigInt.value !== null && estimatedBigInt.value < 0n
);
const lastEntryAccount = computed(() => {
  const entry = lastEntry.value;
  if (!entry) return undefined;
  return (
    accounts.value.find(item => item.id === entry.account_id) ??
    (selectedAccount.value?.id === entry.account_id ? selectedAccount.value : undefined)
  );
});

const clearDraft = () => {
  if (visible.value || pending.value) return;
  targetAccount.value = undefined;
  targetEntry.value = undefined;
  fixedTarget.value = false;
  candidates.clear();
  draft.value = blank();
};
const openAdjust = (row?: Account) => {
  if (!canAdjust.value || submitting.value) return;
  if (!pending.value) {
    targetEntry.value = undefined;
    targetAccount.value = row;
    fixedTarget.value = !!row;
    candidates.clear();
    draft.value = blank(row?.owner_id);
  }
  visible.value = true;
};
const openPending = () => {
  if (!pending.value) return;
  visible.value = true;
};
const openReverse = (row: Entry) => {
  if (
    !canReverse.value ||
    row.source_type !== 'MANUAL' ||
    submitting.value ||
    selectedAccount.value?.status !== 1
  )
    return;
  if (!pending.value) {
    targetEntry.value = row;
    targetAccount.value = selectedAccount.value;
    fixedTarget.value = true;
    draft.value = blank(selectedAccount.value.owner_id);
  }
  visible.value = true;
};
const submit = async () => {
  const original = targetEntry.value;
  const generation = getAuthSession()?.generation;
  if (
    !generation ||
    submitting.value ||
    !form.value ||
    (original ? !canReverse.value : !canAdjust.value)
  )
    return;
  const retry = !!pending.value;
  submitting.value = true;
  try {
    if (!retry) {
      if (!(await form.value.validate().catch(() => false))) return;
      const payload = {
        ownerId: draft.value.owner_id,
        delta: delta.value,
        reason: draft.value.reason,
        entryId: original?.id ?? '',
      };
      if (!targetAccount.value || targetAccount.value.owner_id !== payload.ownerId) return;
      const target = accountLabel(targetAccount.value);
      const action = original
        ? t('commerce.asset.reverseActionName', { id: original.id })
        : t('commerce.asset.manualAdjust');
      const accepted = await ElMessageBox.confirm(
        t('commerce.asset.confirmPostMessage', {
          user: target,
          action,
          delta: payload.delta,
        }),
        t('commerce.asset.confirmPostTitle'),
        { type: 'warning', confirmButtonText: t('commerce.asset.confirmPostButton') }
      ).then(
        () => true,
        () => false
      );
      if (
        !accepted ||
        !isSessionCurrent(generation) ||
        (original ? !canReverse.value : !canAdjust.value)
      )
        return;
      pending.value = { ...payload, requestId: newRequestId() };
    }
    const { entryId, ownerId, reason, requestId, delta: amount } = pending.value;
    const result = entryId
      ? await reverseEntry(entryId, reason, requestId)
      : await adjustPoints(ownerId, amount, reason, requestId);
    if (!isSessionCurrent(generation)) return;
    pending.value = undefined;
    visible.value = false;
    lastEntry.value = result;
    if (selectedAccount.value?.id === result.account_id)
      selectedAccount.value = { ...selectedAccount.value, available: result.after_value };
    await Promise.all([refresh(), ledger.value?.refresh()]);
  } catch (error) {
    if (!isSessionCurrent(generation)) return;
    if (
      !retry &&
      error instanceof BladeBusinessError &&
      [400, 401, 403, 48203, 48208, 48209, 48212, 48218].includes(error.code)
    ) {
      pending.value = undefined;
      ElMessage.error(error.message);
    } else {
      ElMessage.warning(t('commerce.asset.postUnconfirmedWarning'));
    }
  } finally {
    submitting.value = false;
  }
};
const session = getAuthSession()?.generation;
const unsubscribe = subscribeAuthSession(current => {
  if (current?.generation === session) return;
  pending.value = undefined;
  visible.value = false;
  ledgerVisible.value = false;
  lastEntry.value = undefined;
  clearDraft();
  clearLedger();
});
const getRowActions = (row: Account) => {
  const actions: Array<{ key: string; label: string; disabled?: boolean; danger?: boolean }> = [];
  if (row.id) {
    actions.push({ key: 'ledger', label: t('commerce.asset.actionLedger') });
  }
  if (canAdjust.value && canAdjustAccount(row)) {
    actions.push({
      key: 'adjust',
      label: t('commerce.asset.actionAdjust'),
      disabled: !!pending.value,
    });
  }
  if (row.id && canReconcile.value) {
    actions.push({ key: 'reconcile', label: t('commerce.asset.reconcile') });
  }
  if (canFreeze.value && row.id) {
    actions.push({
      key: 'toggle',
      label:
        row.status === 1 ? t('commerce.asset.actionFreeze') : t('commerce.asset.actionUnfreeze'),
      danger: row.status === 1,
    });
  }
  return actions;
};
const goToReconciliation = (accountId?: string) => {
  void router.push(
    accountId
      ? { path: '/commerce/reconciliation', query: { account_id: accountId } }
      : { path: '/commerce/reconciliation' }
  );
};
const handleRowAction = (key: string, row: Account) => {
  if (key === 'ledger') openLedger(row);
  else if (key === 'adjust') openAdjust(row);
  else if (key === 'reconcile') goToReconciliation(row.id);
  else if (key === 'toggle') void toggleStatus(row);
};

watch(
  () => ({
    loading: loading.value,
    busy: busy.value,
    pending: Boolean(pending.value),
    pendingIsReverse: Boolean(targetEntry.value),
    total: page.value.total,
  }),
  state => emit('update:header-state', state),
  { immediate: true }
);

defineExpose({ openAdjust, openPending, goToReconciliation, refresh });
onUnmounted(unsubscribe);
</script>

<style scoped>
.asset-alert {
  margin-bottom: var(--saber-space-4);
}

.asset-alert__content {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.account-user-cell {
  display: flex;
  align-items: center;
  gap: var(--saber-space-3);
  min-width: 0;
}

.account-avatar {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  border: 1px solid var(--el-color-primary-light-7);
  border-radius: var(--saber-radius-round);
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
}

.account-user-cell__body {
  display: grid;
  gap: var(--saber-space-1);
  min-width: 0;
}

.account-user-cell__primary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.account-user-cell__name {
  color: var(--saber-text-primary);
  font-weight: 600;
}

.account-user-cell__account {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.points-amount {
  display: inline-flex;
  align-items: baseline;
  gap: var(--saber-space-1);
}

.points-amount__value {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
  font-weight: 600;
}

.points-amount__value--zero {
  color: var(--saber-text-tertiary);
  font-weight: 500;
}

.points-amount__unit,
.revision-text {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.drawer-footer-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  width: 100%;
}

.drawer-footer-bar__hint {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.dialog-user-select {
  width: 100%;
}

.dialog-account-card {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  width: 100%;
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
}

.dialog-account-card--inline {
  margin-top: var(--saber-space-2);
}

.dialog-account-card__user {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
  min-width: 0;
  flex: 1 1 auto;
}

.dialog-account-card__meta {
  display: grid;
  gap: var(--saber-space-1);
  min-width: 0;
}

.dialog-account-card__name-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.dialog-account-card__name {
  color: var(--saber-text-primary);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.dialog-account-card__uid {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.dialog-account-card__balance {
  display: grid;
  justify-items: end;
  gap: var(--saber-space-1);
}

.dialog-account-card__balance-label {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  line-height: 1;
}

.dialog-account-card__balance-value {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
  font-weight: 600;
  line-height: 1;
}

.reverse-origin-card {
  display: grid;
  gap: var(--saber-space-3);
  padding: var(--saber-space-3);
  margin-bottom: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
}

.reverse-origin-card__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.reverse-origin-card__title {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
}

.reverse-origin-card__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--saber-space-3);
  padding-top: var(--saber-space-2);
  border-top: 1px solid var(--saber-border);
}

.reverse-origin-card__item {
  display: grid;
  justify-items: start;
  gap: var(--saber-space-1);
}

.reverse-origin-card__item--full {
  grid-column: 1 / -1;
}

.reverse-origin-card__label {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.reverse-origin-card__delta {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
  color: var(--saber-text-secondary);
}

.reverse-origin-card__reason {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
}

.reverse-notice-text {
  margin: 0 0 var(--saber-space-3);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.form-label-with-chips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  width: 100%;
}

.quick-chips {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-1);
}

.quick-chips .el-button + .el-button {
  margin-left: 0;
}

.quick-chips__label {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  font-weight: 400;
}

.balance-preview {
  display: grid;
  gap: var(--saber-space-1);
  padding: var(--saber-space-3);
  margin-bottom: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
}

.balance-preview--danger {
  border-color: var(--el-color-danger-light-5);
  background: var(--el-color-danger-light-9);
}

.balance-preview__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.balance-preview__label {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.balance-preview__values {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
  color: var(--saber-text-secondary);
}

.balance-preview__values strong {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
}

.balance-preview__delta,
.delta-positive,
.delta-negative {
  font-weight: 600;
}

.delta-positive {
  color: var(--el-color-success);
}

.delta-negative {
  color: var(--el-color-danger);
}

.balance-preview__hint {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.balance-preview--danger .balance-preview__hint,
.balance-preview--danger .balance-preview__values strong {
  color: var(--el-color-danger);
}

.dialog-pending-alert {
  margin-top: var(--saber-space-3);
}
</style>
