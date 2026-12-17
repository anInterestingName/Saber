<template>
  <el-result
    v-if="!panelId && !canView && !canCreate && !canReadOperations"
    icon="warning"
    :title="t('vpn.accountWorkspace.operationDenied')"
  />
  <account-records
    v-else
    ref="records"
    :panel-id="panelId"
    :panel-name="panelName"
    :panel-key="panelKey"
    :extra-row-actions="rowActionItems"
    @row-action="handleRowAction"
  >
    <template v-if="canReadOperations || canCreate" #actions>
      <el-button v-if="canReadOperations" :icon="Tickets" @click="management?.showHistory()">
        {{ t('vpn.accountWorkspace.historyButton') }}
      </el-button>
      <el-button
        v-if="canCreate"
        :icon="Plus"
        :disabled="panelEnabled === false"
        type="primary"
        @click="management?.open('create')"
        >{{ t('vpn.accountWorkspace.createButton') }}</el-button
      >
    </template>
    <template v-if="canEdit || canChangeState || canDelete" #detail-actions="{ account }">
      <el-button v-if="canEdit" @click="management?.open('edit', account)">
        {{ t('vpn.accountWorkspace.editButton') }}
      </el-button>
      <el-button
        v-if="canChangeState"
        :loading="revokingId === account.id"
        :disabled="
          account.remoteState === 'missing' || Boolean(busyAccountId && revokingId !== account.id)
        "
        @click="handleRevoke(account)"
      >
        {{ t('vpn.accountWorkspace.revokeButton') }}
      </el-button>
      <el-button
        v-if="canDelete"
        type="danger"
        plain
        :loading="deletingId === account.id"
        :disabled="Boolean(busyAccountId && deletingId !== account.id)"
        @click="handleDelete(account)"
      >
        {{ t('vpn.accountWorkspace.deleteButton') }}
      </el-button>
    </template>
  </account-records>

  <account-management
    v-if="canCreate || canEdit || canReadOperations"
    ref="management"
    :panel-id="panelId"
    :panel-name="panelName"
    :panel-key="panelKey"
    :panel-enabled="panelEnabled"
    @refresh="records?.refresh()"
    @revoke="handleRevoke"
    @delete="handleDelete"
  />

  <app-dialog
    v-model="forceDeleteOpen"
    :title="t('vpn.accountWorkspace.forceDeleteTitle')"
    :subtitle="t('vpn.accountWorkspace.forceDeleteSubtitle')"
    size="sm"
    :close-on-click-modal="false"
    :submitting="forceDeleting"
    @close="resetForceDeleteState"
  >
    <div v-if="forceDeleteTarget" class="force-delete-body">
      <detail-section variant="bordered" :columns="1" :divided="false">
        <field-value
          :label="t('vpn.accountManagement.vpnAccountLabel')"
          :value="forceDeleteTarget.username"
          mono
        />
        <field-value
          :label="t('vpn.accountWorkspace.forceDeletePlanLabel')"
          :value="forceDeletePlanText"
        />
        <field-value
          :label="t('vpn.accountWorkspace.forceDeleteExpiryLabel')"
          :value="forceDeleteExpiryText"
          mono
        />
        <field-value
          :label="t('vpn.accountWorkspace.forceDeleteRenewalsLabel')"
          :value="
            t('vpn.accountRecords.pendingRenewalsValue', {
              count: forceDeleteTarget.lifecycle?.pendingRenewalCount ?? 0,
            })
          "
          mono
        />
        <field-value :label="t('vpn.accountWorkspace.forceDeleteDowngradeLabel')">
          <status-tag
            :tone="forceDeleteTarget.lifecycle?.hasScheduledDowngrade ? 'info' : 'neutral'"
            :label="
              forceDeleteTarget.lifecycle?.hasScheduledDowngrade
                ? t('vpn.accountRecords.scheduledDowngradeYes')
                : t('vpn.accountRecords.scheduledDowngradeNo')
            "
          />
        </field-value>
      </detail-section>

      <inline-hint tone="info" :text="t('vpn.accountWorkspace.forceDeleteFreezeTip')" />

      <div class="force-delete-risks" role="note">
        <p class="force-delete-risks__title">{{ t('vpn.accountWorkspace.forceDeleteRiskTitle') }}</p>
        <ul class="force-delete-risks__list">
          <li>{{ t('vpn.accountWorkspace.forceDeleteRiskRemote') }}</li>
          <li>
            {{
              t('vpn.accountWorkspace.forceDeleteRiskSubscriptions', {
                renewals: forceDeleteTarget.lifecycle?.pendingRenewalCount ?? 0,
              })
            }}
          </li>
          <li>{{ t('vpn.accountWorkspace.forceDeleteRiskNoRefund') }}</li>
        </ul>
      </div>

      <div class="force-delete-confirm">
        <label class="force-delete-confirm__label" for="force-delete-username-input">
          {{
            t('vpn.accountWorkspace.forceDeleteConfirmInputLabel', {
              username: forceDeleteTarget.username,
            })
          }}
        </label>
        <el-input
          id="force-delete-username-input"
          v-model.trim="forceDeleteConfirmInput"
          :disabled="forceDeleting"
          :placeholder="t('vpn.accountWorkspace.forceDeleteConfirmInputPlaceholder')"
          autocomplete="off"
        />
        <inline-hint
          v-if="forceDeleteConfirmInput && !canSubmitForceDelete"
          tone="danger"
          compact
          :text="t('vpn.accountWorkspace.forceDeleteConfirmMismatch')"
        />
      </div>
    </div>

    <template #footer="{ close }">
      <el-button :disabled="forceDeleting" @click="close">{{ t('common.cancel') }}</el-button>
      <el-button
        type="danger"
        :loading="forceDeleting"
        :disabled="!canSubmitForceDelete || forceDeleting"
        @click="submitForceDelete"
      >
        {{ t('vpn.accountWorkspace.forceDeleteConfirmButton') }}
      </el-button>
    </template>
  </app-dialog>
</template>

<script setup lang="ts">
import { Plus, Tickets } from '@element-plus/icons-vue';
import { computed, onScopeDispose, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { BladeBusinessError } from '@/axios';
import { getAccount, type VpnAccount } from '@/api/vpn/accounts';
import { deleteAccount, revokeAccountSubscription } from '@/api/vpn/account-management';
import AppDialog from '@/components/app-dialog/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import type { RowActionItem } from '@/components/row-actions/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useUserStore } from '@/store/user';
import { confirmAction, notifyAction, showErrorMessage, showSuccessMessage } from '@/utils/feedback';
import { dateText, matchesVpnBackendMessage } from '../accountPresentation';
import AccountManagement from './account-management.vue';
import AccountRecords from './account-records.vue';

const props = withDefaults(
  defineProps<{
    panelId?: string;
    panelName?: string;
    panelKey?: string;
    panelEnabled?: boolean;
  }>(),
  { panelEnabled: true }
);

const { t, te } = useI18n();
const user = useUserStore();
const canView = computed(() => user.permission['vpn:account:view'] === true);
const canCreate = computed(() => user.permission['vpn:account:create'] === true);
const canChangeState = computed(() => user.permission['vpn:account:state'] === true);
const canChangeQuota = computed(() => user.permission['vpn:account:quota'] === true);
const canChangeExpiry = computed(() => user.permission['vpn:account:expiry'] === true);
const canEdit = computed(() => canChangeState.value || canChangeQuota.value || canChangeExpiry.value);
const canDelete = computed(() => user.permission['vpn:account:delete'] === true);
const canReadOperations = computed(() => user.permission['vpn:account:operations'] === true);
const management = ref<InstanceType<typeof AccountManagement>>();
const records = ref<InstanceType<typeof AccountRecords>>();
const revokingId = ref('');
const deletingId = ref('');
const forceDeleteOpen = ref(false);
const forceDeleteTarget = ref<VpnAccount>();
const forceDeleteConfirmInput = ref('');
const forceDeleting = ref(false);
const busyAccountId = computed(() => revokingId.value || deletingId.value);

let revokeRequest: AbortController | undefined;
let deletePrecheckRequest: AbortController | undefined;
let deleteRequest: AbortController | undefined;

const canSubmitForceDelete = computed(
  () =>
    Boolean(forceDeleteTarget.value) &&
    forceDeleteConfirmInput.value === forceDeleteTarget.value?.username
);

const forceDeletePlanText = computed(() => {
  const sub = forceDeleteTarget.value?.subscription;
  if (!sub) return t('vpn.accountRecords.noSubscription');
  return sub.versionNo ? `${sub.planName} · V${sub.versionNo}` : sub.planName || '—';
});

const forceDeleteExpiryText = computed(() => {
  const target = forceDeleteTarget.value;
  if (!target) return '—';
  const ts = target.lifecycle?.localServiceExpiresAt || target.snapshot?.expiresAt;
  return dateText(ts);
});

const resolveActionError = (error: unknown, fallbackKey: string) => {
  if (error instanceof BladeBusinessError) {
    const message = error.message.trim();
    if (message) return message;
    const codeKey = `errors.${error.code}`;
    if (te(codeKey)) return t(codeKey);
  }
  return t(fallbackKey);
};

const resolveInFlightBlockMessage = (code?: string) => {
  if (code === 'operation_pending') return t('vpn.accountWorkspace.inFlightOperationHint');
  if (code === 'commerce_pending') return t('vpn.accountWorkspace.inFlightCommerceHint');
  if (code === 'subscription_pending') return t('vpn.accountWorkspace.inFlightSubscriptionHint');
  return t('errors.48602');
};

const needsForceDeleteConfirmation = (account: VpnAccount): boolean => {
  const lc = account.lifecycle;
  if (lc) {
    return (
      lc.hasActiveSubscription ||
      lc.activeSubscriptionCount > 0 ||
      lc.pendingRenewalCount > 0 ||
      lc.hasScheduledDowngrade
    );
  }
  const subState = account.subscription?.state;
  return Boolean(subState && ['active', 'scheduled', 'disabled', 'limited'].includes(subState));
};

const rowActionItems = (account: VpnAccount): RowActionItem[] => {
  const items: RowActionItem[] = [];
  if (canEdit.value) {
    items.push({ key: 'edit', label: t('vpn.accountWorkspace.editButton') });
  }
  if (canChangeState.value) {
    items.push({
      key: 'revoke',
      label: t('vpn.accountWorkspace.revokeButton'),
      danger: true,
      loading: revokingId.value === account.id,
      disabled:
        account.remoteState === 'missing' ||
        Boolean(busyAccountId.value && revokingId.value !== account.id),
    });
  }
  if (canDelete.value) {
    items.push({
      key: 'delete',
      label: t('vpn.accountWorkspace.deleteButton'),
      danger: true,
      loading: deletingId.value === account.id,
      disabled: Boolean(busyAccountId.value && deletingId.value !== account.id),
    });
  }
  return items;
};

const handleRevoke = async (account: VpnAccount) => {
  if (account.remoteState === 'missing') return;
  if (!canChangeState.value || busyAccountId.value) return;
  const confirmed = await confirmAction({
    title: t('vpn.accountWorkspace.revokeConfirmTitle'),
    message: t('vpn.accountWorkspace.revokeConfirmMessage', { username: account.username }),
    type: 'warning',
    confirmText: t('vpn.accountWorkspace.revokeConfirmButton'),
    danger: true,
  });
  if (!confirmed || busyAccountId.value) return;
  const controller = new AbortController();
  revokeRequest = controller;
  revokingId.value = account.id;
  try {
    await revokeAccountSubscription(account.id, controller.signal);
    if (controller.signal.aborted) return;
    showSuccessMessage(t('vpn.accountWorkspace.revokeSuccess'));
    records.value?.refresh();
    management.value?.reloadIfOpen(account.id);
  } catch (error) {
    if (!controller.signal.aborted) {
      showErrorMessage(resolveActionError(error, 'vpn.accountWorkspace.revokeFailed'));
    }
  } finally {
    if (revokeRequest === controller) {
      revokeRequest = undefined;
      revokingId.value = '';
    }
  }
};

const openForceDeleteDialog = (account: VpnAccount) => {
  forceDeleteTarget.value = account;
  forceDeleteConfirmInput.value = '';
  forceDeleting.value = false;
  forceDeleteOpen.value = true;
};

const resetForceDeleteState = () => {
  if (forceDeleting.value) return;
  forceDeleteTarget.value = undefined;
  forceDeleteConfirmInput.value = '';
};

const fetchLatestAccountForDelete = async (account: VpnAccount): Promise<VpnAccount> => {
  deletePrecheckRequest?.abort();
  const controller = new AbortController();
  deletePrecheckRequest = controller;
  try {
    const response = await getAccount(account.id, controller.signal);
    controller.signal.throwIfAborted();
    return response.data.data;
  } catch (error) {
    if (controller.signal.aborted) throw error;
    if (
      error instanceof BladeBusinessError &&
      error.code === 404 &&
      matchesVpnBackendMessage(error.message, 'panelAccountMissing')
    ) {
      return { ...account, remoteState: 'missing', snapshot: undefined, lifecycle: undefined };
    }
    return account;
  } finally {
    if (deletePrecheckRequest === controller) deletePrecheckRequest = undefined;
  }
};

const executeDelete = async (account: VpnAccount, force: boolean) => {
  const controller = new AbortController();
  deleteRequest = controller;
  deletingId.value = account.id;
  if (force) forceDeleting.value = true;
  try {
    const response = await deleteAccount(account.id, force, controller.signal);
    if (controller.signal.aborted) return;
    const data = response.data.data;
    const msg = data?.ghostCleaned
      ? t('vpn.accountWorkspace.deleteGhostSuccess')
      : force || (data?.terminatedSubscriptions ?? 0) > 0
        ? t('vpn.accountWorkspace.forceDeleteSuccess', {
            count: data?.terminatedSubscriptions ?? 0,
          })
        : t('vpn.accountWorkspace.deleteSuccess');
    forceDeleting.value = false;
    forceDeleteOpen.value = false;
    forceDeleteTarget.value = undefined;
    forceDeleteConfirmInput.value = '';
    showSuccessMessage(msg);
    management.value?.closeIfMatches(account.id);
    records.value?.closeDetailIfMatches(account.id);
    records.value?.refresh();
  } catch (error) {
    if (!controller.signal.aborted) {
      if (!force && error instanceof BladeBusinessError && error.code === 48604) {
        deletingId.value = '';
        const latest = await fetchLatestAccountForDelete(account).catch(() => account);
        if (!controller.signal.aborted) {
          openForceDeleteDialog(latest);
        }
        return;
      }
      showErrorMessage(resolveActionError(error, 'vpn.accountWorkspace.deleteFailed'));
    }
  } finally {
    if (deleteRequest === controller) {
      deleteRequest = undefined;
      deletingId.value = '';
      forceDeleting.value = false;
    }
  }
};

const handleDelete = async (account: VpnAccount) => {
  if (!canDelete.value || busyAccountId.value) return;
  deletingId.value = account.id;
  let latest: VpnAccount;
  try {
    latest = await fetchLatestAccountForDelete(account);
  } catch {
    deletingId.value = '';
    return;
  }
  deletingId.value = '';
  if (busyAccountId.value) return;

  if (latest.lifecycle?.hasInFlightBlock && latest.lifecycle.inFlightBlockCode !== 'retry_delete') {
    if (
      latest.lifecycle.inFlightBlockCode === 'operation_pending' &&
      canReadOperations.value
    ) {
      notifyAction({
        key: `vpn-account-delete-pending-${latest.id}`,
        title: t('vpn.accountWorkspace.deleteBlockedTitle'),
        message: resolveInFlightBlockMessage(latest.lifecycle.inFlightBlockCode),
        type: 'warning',
        duration: 0,
        actions: [
          {
            label: t('vpn.accountManagement.viewHistory'),
            onClick: () => {
              management.value?.showHistory();
            },
          },
        ],
      });
    } else {
      showErrorMessage(resolveInFlightBlockMessage(latest.lifecycle.inFlightBlockCode));
    }
    return;
  }

  if (needsForceDeleteConfirmation(latest)) {
    openForceDeleteDialog(latest);
    return;
  }

  const confirmed = await confirmAction({
    title: t('vpn.accountWorkspace.deleteConfirmTitle'),
    message: t('vpn.accountWorkspace.deleteConfirmMessage', { username: latest.username }),
    type: 'warning',
    confirmText: t('vpn.accountWorkspace.deleteConfirmButton'),
    danger: true,
  });
  if (!confirmed || busyAccountId.value) return;
  await executeDelete(latest, false);
};

const submitForceDelete = async () => {
  if (!forceDeleteTarget.value || !canSubmitForceDelete.value || forceDeleting.value) return;
  await executeDelete(forceDeleteTarget.value, true);
};

const handleRowAction = (key: string, account: VpnAccount) => {
  if (key === 'edit' || key === 'state' || key === 'quota' || key === 'expiry') {
    management.value?.open(key, account);
  } else if (key === 'revoke') {
    void handleRevoke(account);
  } else if (key === 'delete') {
    void handleDelete(account);
  }
};

const abortPendingActions = () => {
  revokeRequest?.abort();
  deletePrecheckRequest?.abort();
  deleteRequest?.abort();
  revokeRequest = undefined;
  deletePrecheckRequest = undefined;
  deleteRequest = undefined;
  revokingId.value = '';
  deletingId.value = '';
  forceDeleting.value = false;
  forceDeleteOpen.value = false;
  forceDeleteTarget.value = undefined;
  forceDeleteConfirmInput.value = '';
};

watch(
  [
    () => user.userInfo?.tenantId,
    () => user.userInfo?.userId,
    () => user.userInfo?.roleId,
    () => props.panelId,
    canChangeState,
    canEdit,
    canDelete,
  ],
  abortPendingActions,
  { flush: 'sync' }
);

onScopeDispose(abortPendingActions);
</script>

<style scoped>
.force-delete-body {
  display: grid;
  gap: var(--saber-space-4);
}

.force-delete-risks {
  display: grid;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3) var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-inline-start: var(--saber-space-1) solid var(--saber-status-danger-text);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-status-danger-soft);
}

.force-delete-risks__title {
  margin: 0;
  color: var(--saber-status-danger-text);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
}

.force-delete-risks__list {
  display: grid;
  gap: var(--saber-space-1);
  padding-inline-start: var(--saber-space-4);
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.force-delete-confirm {
  display: grid;
  gap: var(--saber-space-2);
}

.force-delete-confirm__label {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 500;
}
</style>
