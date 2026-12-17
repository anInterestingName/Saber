<template>
  <app-dialog
    v-model="editorOpen"
    :title="dialogTitle"
    :subtitle="dialogSubtitle"
    size="md"
    :loading="mode === 'edit' && detailLoading"
    :failed="mode === 'edit' && detailFailed"
    :close-on-click-modal="false"
    :submitting="submitting || resettingUsage"
    :dirty="editorDirty"
    @retry="reloadEditAccount"
    @close="openRequestedHistory"
  >
    <template v-if="mode === 'edit' && detailAccount && !result" #status>
      <status-tag
        :tone="statusTone(detailAccount.remoteState, detailAccount.snapshot, detailAccount.frozen)"
        :label="statusText(detailAccount.remoteState, detailAccount.snapshot, detailAccount.frozen)"
      />
      <status-tag
        v-if="detailAccount.frozen && detailAccount.remoteState !== 'available'"
        tone="neutral"
        :label="t('vpn.accountStatus.frozen')"
      />
    </template>

    <template v-if="result">
      <detail-section variant="bordered" :columns="1" :divided="false">
        <field-value :label="t('vpn.accountManagement.actionLabel')" :value="resultActionTitle" />
        <field-value
          v-if="accountName"
          :label="t('vpn.accountManagement.vpnAccountLabel')"
          :value="accountName"
          mono
        />
        <field-value
          :label="t('vpn.accountManagement.operationIdLabel')"
          :value="result.id"
          mono
          copyable
        />
        <field-value
          :label="t('vpn.accountManagement.accountIdLabel')"
          :value="result.accountId"
          mono
          copyable
        />
        <field-value
          :label="t('vpn.accountManagement.actualPanelLabel')"
          :value="result.panelKey"
          empty-text="—"
          mono
        />
        <field-value :label="t('vpn.accountManagement.panelResultLabel')">
          <status-tag
            :tone="operationTones[result.state]"
            :label="t(`vpn.accountManagement.states.${result.state}`)"
          />
          <div v-if="result.reason && result.reason !== 'expired_or_limited'">
            {{ reasonText(result.reason, t('vpn.accountManagement.fallbackReasonHint')) }}
          </div>
        </field-value>
        <field-value
          :label="t('vpn.accountManagement.xrayLabel')"
          :value="
            result.xrayState === 'unverified'
              ? t('vpn.accountManagement.xrayUnverified')
              : t('vpn.accountManagement.xrayUnknown')
          "
        />
      </detail-section>
      <inline-hint
        v-if="result.reason === 'expired_or_limited'"
        class="operation-result-hint"
        tone="warning"
        :text="t('vpn.accountManagement.reasons.expired_or_limited')"
      />
    </template>

    <el-form
      v-else
      ref="form"
      :model="fields"
      :rules="rules"
      label-position="top"
      :disabled="submitting || resettingUsage || !!payload"
      @submit.prevent
    >
      <template v-if="mode === 'create'">
        <el-form-item :label="t('vpn.accountManagement.targetPanelLabel')">
          <span>{{ actualPanel }}</span>
        </el-form-item>
        <el-form-item
          :label="t('vpn.accountManagement.ownerUserCurrentTenantLabel')"
          prop="ownerUserId"
        >
          <vpn-option-select v-model="ownerUserId" source="create-users" />
        </el-form-item>
        <el-form-item :label="t('vpn.accountManagement.initialQuotaLabel')" prop="quota">
          <vpn-quota-input v-if="editorOpen" v-model="quota" allow-unlimited />
        </el-form-item>
        <el-form-item :label="t('vpn.accountManagement.expiryLabel')" prop="expiry">
          <el-checkbox v-model="unlimitedExpiry">{{ t('vpn.common.unlimited') }}</el-checkbox>
          <el-date-picker
            v-if="!unlimitedExpiry"
            v-model="expiry"
            type="datetime"
            :placeholder="t('vpn.accountManagement.selectExpiryPlaceholder')"
          />
        </el-form-item>
      </template>

      <template v-else-if="detailAccount">
        <div v-if="hasEditHints" class="edit-hints-stack">
          <inline-hint
            v-if="isRemoteMissing"
            tone="warning"
            :text="t('vpn.accountManagement.remoteMissingEditHint')"
          />
          <inline-hint
            v-if="hasInFlightBlock"
            tone="warning"
            :text="t('vpn.accountManagement.inFlightBlockHint')"
          />
          <inline-hint
            v-if="isExpiryDrifted"
            tone="warning"
            :text="t('vpn.accountManagement.expiryDriftedHint')"
          />
          <inline-hint
            v-if="hasTimelineShift"
            tone="info"
            :text="
              pendingRenewalCount > 0
                ? t('vpn.accountManagement.timelineShiftHint', { count: pendingRenewalCount })
                : t('vpn.accountManagement.timelineShiftDowngradeHint')
            "
          />
          <inline-hint
            v-if="showSubscriptionManagedHint"
            tone="neutral"
            :text="t('vpn.accountManagement.subscriptionManagedLimitHint')"
          />
        </div>

        <form-section :title="t('vpn.accountManagement.accountSectionTitle')" :columns="2">
          <el-form-item :label="t('vpn.accountManagement.targetPanelLabel')">
            <span class="saber-mono">{{ actualPanel }}</span>
          </el-form-item>
          <el-form-item :label="t('vpn.accountManagement.vpnAccountLabel')">
            <span class="saber-mono">{{ accountName }}</span>
          </el-form-item>
          <el-form-item
            v-if="canChangeState"
            :label="t('vpn.accountManagement.accountEnabledLabel')"
            class="edit-full-span"
          >
            <div class="edit-switch-stack">
              <el-switch
                v-model="targetEnabled"
                :disabled="isRemoteMissing"
                :active-text="t('vpn.accountManagement.enabledSwitchLabel')"
                :inactive-text="t('vpn.accountManagement.frozenSwitchLabel')"
              />
              <p class="account-hint">
                {{
                  targetEnabled
                    ? t('vpn.accountManagement.restoreHint')
                    : t('vpn.accountManagement.disableHint')
                }}
              </p>
            </div>
          </el-form-item>
          <el-form-item
            v-if="canChangeState && !targetEnabled"
            :label="t('vpn.accountManagement.freezeReasonLabel')"
            prop="reason"
            class="edit-full-span"
          >
            <el-input
              v-model="reason"
              type="textarea"
              :rows="3"
              maxlength="200"
              show-word-limit
              :disabled="isRemoteMissing"
              :placeholder="t('vpn.accountManagement.freezeReasonPlaceholder')"
            />
          </el-form-item>
        </form-section>

        <form-section
          v-if="canChangeQuota"
          :title="t('vpn.accountManagement.quotaSectionTitle')"
          :columns="1"
        >
          <el-form-item :label="t('vpn.accountManagement.usedQuotaLabel')">
            <span class="saber-mono">{{ currentUsedQuotaText }}</span>
          </el-form-item>
          <el-form-item :label="t('vpn.accountManagement.adjustedQuotaLabel')" prop="quota">
            <vpn-quota-input
              v-if="editorOpen"
              v-model="quota"
              :disabled="isRemoteMissing || hasInFlightBlock || resettingUsage"
              :allow-unlimited="!isSubscriptionManaged"
            />
          </el-form-item>
        </form-section>

        <form-section
          v-if="canChangeExpiry"
          :title="t('vpn.accountManagement.expirySectionTitle')"
          :columns="2"
        >
          <el-form-item :label="t('vpn.accountManagement.remotePanelExpiryLabel')">
            <span class="saber-mono">{{ currentRemoteExpiryText }}</span>
          </el-form-item>
          <el-form-item
            v-if="isSubscriptionManaged"
            :label="t('vpn.accountManagement.localServiceExpiryLabel')"
          >
            <span class="saber-mono">{{ currentLocalExpiryText }}</span>
          </el-form-item>
          <el-form-item
            :label="t('vpn.accountManagement.newExpiryLabel')"
            prop="expiry"
            class="edit-full-span"
          >
            <div class="edit-expiry-controls">
              <el-checkbox
                v-if="!isSubscriptionManaged"
                v-model="unlimitedExpiry"
                :disabled="isRemoteMissing || hasInFlightBlock"
              >
                {{ t('vpn.common.unlimited') }}
              </el-checkbox>
              <el-date-picker
                v-if="!unlimitedExpiry || isSubscriptionManaged"
                v-model="expiry"
                type="datetime"
                :disabled="isRemoteMissing || hasInFlightBlock"
                :placeholder="t('vpn.accountManagement.selectExpiryPlaceholder')"
              />
            </div>
          </el-form-item>
          <el-form-item v-if="showAlignDriftedExpiryOption" class="edit-full-span">
            <el-checkbox v-model="alignDriftedExpiry">
              {{ t('vpn.accountManagement.alignDriftedExpiryCheckbox') }}
            </el-checkbox>
          </el-form-item>
        </form-section>
      </template>

      <inline-hint
        v-if="!result && payload && submitError"
        class="edit-submit-error"
        tone="warning"
        compact
        :text="submitError"
      />
    </el-form>

    <template #failed="{ retry }">
      <el-result icon="error" :title="detailError">
        <template #extra>
          <el-button type="primary" :loading="detailLoading" @click="retry">
            {{ t('common.reload') }}
          </el-button>
        </template>
      </el-result>
    </template>

    <template v-if="mode === 'edit' && detailAccount && !result && !detailLoading && !detailFailed" #footer-extra>
      <el-button
        v-if="canChangeQuota"
        plain
        :loading="resettingUsage"
        :disabled="resetUsageDisabled"
        @click="handleResetUsage"
      >
        {{ t('vpn.accountManagement.resetUsageButton') }}
      </el-button>
      <el-button
        v-if="canChangeState"
        plain
        :disabled="isRemoteMissing || submitting || resettingUsage"
        @click="handleFooterRevoke"
      >
        {{ t('vpn.accountWorkspace.revokeButton') }}
      </el-button>
      <el-button
        v-if="canDelete"
        type="danger"
        plain
        :disabled="submitting || resettingUsage"
        @click="handleFooterDelete"
      >
        {{ t('vpn.accountWorkspace.deleteButton') }}
      </el-button>
    </template>

    <template #footer="{ close }">
      <el-button :disabled="submitting || resettingUsage" @click="close">
        {{ result || payload ? t('common.close') : t('common.cancel') }}
      </el-button>
      <el-button
        v-if="canReadHistory && (result || (payload && submitError))"
        @click="requestHistory"
      >
        {{ t('vpn.accountManagement.viewHistory') }}
      </el-button>
      <el-button
        v-if="!result && !(mode === 'edit' && (detailLoading || detailFailed))"
        :disabled="!valid || resettingUsage"
        :loading="submitting"
        :type="submitButtonType"
        @click="submit"
      >
        {{ payload ? t('vpn.accountManagement.retrySameRequest') : confirmText }}
      </el-button>
    </template>
  </app-dialog>

  <detail-drawer
    v-model="historyOpen"
    :title="t('vpn.accountManagement.historyTitle')"
    :subtitle="t('vpn.accountManagement.historySubtitle')"
    size="lg"
    padding="compact"
    :loading="false"
    @update:model-value="value => !value && cancelHistory()"
  >
    <p v-if="panelName" class="account-hint history-entry-hint">
      {{ t('vpn.accountManagement.historyEntryHint', { panel: panelName }) }}
    </p>
    <list-panel
      compact
      :failed="!!historyError"
      :loading="historyLoading"
      :error-text="historyError || t('vpn.accountManagement.historyUnavailable')"
      @retry="loadHistory"
    >
      <el-table
        v-loading="historyLoading"
        :data="history"
        row-key="id"
        :empty-text="t('vpn.accountManagement.historyEmpty')"
      >
        <el-table-column type="expand" width="48">
          <template #default="{ row }">
            <div class="operation-identifiers">
              <detail-section variant="bordered" :columns="2" :divided="false">
                <field-value
                  :label="t('vpn.accountManagement.accountIdLabel')"
                  :value="row.accountId"
                  mono
                  copyable
                />
                <field-value
                  :label="t('vpn.accountManagement.operationIdLabel')"
                  :value="row.id"
                  mono
                  copyable
                />
              </detail-section>
            </div>
          </template>
        </el-table-column>
        <el-table-column :label="t('vpn.accountManagement.actionLabel')" min-width="110">
          <template #default="{ row }">
            {{ t(`vpn.accountManagement.actions.${row.action as AccountAction}`) }}
          </template>
        </el-table-column>
        <el-table-column
          prop="panelKey"
          :label="t('vpn.accountManagement.actualPanelLabel')"
          min-width="120"
          show-overflow-tooltip
        >
          <template #default="{ row }">
            <span class="saber-mono">{{ row.panelKey || '—' }}</span>
          </template>
        </el-table-column>
        <el-table-column :label="t('vpn.accountManagement.operationTimeLabel')" min-width="170">
          <template #default="{ row }">
            <span class="saber-mono">{{ timestampText(row.updatedAt) }}</span>
          </template>
        </el-table-column>
        <el-table-column :label="t('vpn.accountManagement.panelResultLabel')" min-width="180">
          <template #default="{ row }">
            <status-tag
              :tone="operationTones[row.state]"
              :label="t(`vpn.accountManagement.states.${row.state}`)"
            />
            <div v-if="row.reason" class="operation-reason">
              {{ reasonText(row.reason, t('vpn.accountManagement.tableFallbackReasonHint')) }}
            </div>
          </template>
        </el-table-column>
        <el-table-column :label="t('vpn.accountManagement.xrayLabel')" min-width="110">
          <template #default="{ row }">{{
            row.xrayState === 'unverified'
              ? t('vpn.accountManagement.xrayUnverified')
              : t('vpn.accountManagement.xrayUnknown')
          }}</template>
        </el-table-column>
        <el-table-column :label="t('common.actions')" width="135" fixed="right" align="center">
          <template #default="{ row }">
            <el-button
              v-if="canReconcile(row.action, row.state)"
              link
              type="primary"
              :disabled="historyLoading || !!reconciling"
              :loading="reconciling === row.id"
              @click="reconcile(row.id)"
            >
              {{
                row.state === 'pending'
                  ? t('vpn.accountManagement.continueProcess')
                  : t('vpn.accountManagement.verifyResult')
              }}
            </el-button>
            <div v-if="rowErrors[row.id]" class="operation-error" role="status">
              {{ rowErrors[row.id] }}
            </div>
          </template>
        </el-table-column>
      </el-table>
    </list-panel>
    <template #footer>
      <el-button @click="closeHistory">{{ t('common.close') }}</el-button>
      <el-button :loading="historyLoading" :disabled="!!reconciling" @click="loadHistory">
        {{ t('vpn.accountManagement.refreshRecords') }}
      </el-button>
    </template>
  </detail-drawer>
</template>

<script setup lang="ts">
import { computed, onScopeDispose, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import type { FormInstance, FormRules } from 'element-plus';
import { BladeBusinessError } from '@/axios';
import { getAccount, type VpnAccount } from '@/api/vpn/accounts';
import {
  changeAccount,
  listAccountOperations,
  reconcileAccountOperation,
  resetAccountUsage,
  updateAccount,
  type AccountAction,
  type AccountOperation,
  type ChangeInput,
} from '@/api/vpn/account-management';
import { useUserStore } from '@/store/user';
import AppDialog from '@/components/app-dialog/main.vue';
import DetailDrawer from '@/components/detail-drawer/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import FormSection from '@/components/form-section/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useFormDirty } from '@/composables/useFormDirty';
import type { StatusTone } from '@/types/primitives';
import { confirmAction, showErrorMessage, showSuccessMessage } from '@/utils/feedback';
import {
  dateText,
  formatBytes,
  formatQuota,
  isValidFreezeReason,
  matchesVpnBackendMessage,
  statusText,
  statusTone,
  timestampText,
  trimFreezeReason,
} from '../accountPresentation';
import VpnOptionSelect from './vpn-option-select.vue';
import VpnQuotaInput from './vpn-quota-input.vue';

type ManagementMode = 'create' | 'edit';
type EntryTarget = AccountAction | 'edit';

interface EditSnapshot {
  enabled: boolean;
  quota: string;
  expiresAt?: number;
  unlimitedExpiry: boolean;
}

const emit = defineEmits<{
  refresh: [];
  revoke: [account: VpnAccount];
  delete: [account: VpnAccount];
}>();

const props = defineProps<{
  panelId?: string;
  panelName?: string;
  panelKey?: string;
  panelEnabled?: boolean;
}>();

const { t, te } = useI18n();
const user = useUserStore();
const operationTones: Record<AccountOperation['state'], StatusTone> = {
  pending: 'info',
  unverified: 'warning',
  configured: 'success',
  rejected: 'danger',
};

const reasonText = (reasonCode: string, fallback: string) =>
  te(`vpn.accountManagement.reasons.${reasonCode}`)
    ? t(`vpn.accountManagement.reasons.${reasonCode}`)
    : fallback;

const allowed = (target: AccountAction) => user.permission[`vpn:account:${target}`] === true;
const canCreate = computed(() => allowed('create'));
const canChangeState = computed(() => allowed('state'));
const canChangeQuota = computed(() => allowed('quota'));
const canChangeExpiry = computed(() => allowed('expiry'));
const canDelete = computed(() => user.permission['vpn:account:delete'] === true);
const canEdit = computed(() => canChangeState.value || canChangeQuota.value || canChangeExpiry.value);
const canReadHistory = computed(() => user.permission['vpn:account:operations'] === true);

const mode = ref<ManagementMode>('create');
const action = ref<AccountAction>('create');
const accountId = ref('');
const accountName = ref('');
const accountPanel = ref('');
const detailAccount = ref<VpnAccount>();
const detailLoading = ref(false);
const detailFailed = ref(false);
const detailError = ref('');
const targetEnabled = ref(true);
const reason = ref('');
const ownerUserId = ref('');
const quota = ref('');
const expiry = ref<Date>();
const unlimitedExpiry = ref(false);
const alignDriftedExpiry = ref(false);
const initialEdit = ref<EditSnapshot>({
  enabled: true,
  quota: '',
  unlimitedExpiry: false,
});
const editorOpen = ref(false);
const historyOpen = ref(false);
const submitting = ref(false);
const resettingUsage = ref(false);
const historyLoading = ref(false);
const reconciling = ref('');
const rowErrors = reactive<Record<string, string>>({});
const submitError = ref('');
const historyError = ref('');
const result = ref<AccountOperation>();
const history = ref<AccountOperation[]>([]);
const payload = ref<ChangeInput>();
const form = ref<FormInstance>();
const fields = reactive({ ownerUserId, quota, expiry, reason });

let lastSeedAccount: VpnAccount | undefined;
let detailRequest: AbortController | undefined;
let submitRequest: AbortController | undefined;
let resetUsageRequest: AbortController | undefined;
let historyRequest: AbortController | undefined;
let historyAfterEditor = false;
let suppressPayloadClear = false;

const isRemoteMissing = computed(() => detailAccount.value?.remoteState === 'missing');
const isSubscriptionManaged = computed(() =>
  Boolean(detailAccount.value?.lifecycle?.hasActiveSubscription)
);
const showSubscriptionManagedHint = computed(
  () => isSubscriptionManaged.value && (canChangeQuota.value || canChangeExpiry.value)
);
const hasInFlightBlock = computed(() => Boolean(detailAccount.value?.lifecycle?.hasInFlightBlock));
const isExpiryDrifted = computed(() => Boolean(detailAccount.value?.lifecycle?.expiryDrifted));
const pendingRenewalCount = computed(
  () => detailAccount.value?.lifecycle?.pendingRenewalCount ?? 0
);
const hasScheduledDowngrade = computed(() =>
  Boolean(detailAccount.value?.lifecycle?.hasScheduledDowngrade)
);
const hasTimelineShift = computed(
  () => isSubscriptionManaged.value && (pendingRenewalCount.value > 0 || hasScheduledDowngrade.value)
);
const hasEditHints = computed(
  () =>
    isRemoteMissing.value ||
    hasInFlightBlock.value ||
    isExpiryDrifted.value ||
    hasTimelineShift.value ||
    showSubscriptionManagedHint.value
);

const { dirty: formDirty, markClean } = useFormDirty(
  () => ({
    ownerUserId: ownerUserId.value,
    targetEnabled: targetEnabled.value,
    reason: reason.value,
    quota: quota.value,
    unlimitedExpiry: unlimitedExpiry.value,
    expiry: expiry.value ?? null,
    alignDriftedExpiry: alignDriftedExpiry.value,
  }),
  {
    enabled: () =>
      editorOpen.value && !result.value && !(mode.value === 'edit' && (detailLoading.value || detailFailed.value)),
  }
);

const editorDirty = computed(
  () =>
    editorOpen.value &&
    !result.value &&
    !(mode.value === 'edit' && (detailLoading.value || detailFailed.value)) &&
    (formDirty.value || Boolean(payload.value))
);

const actualPanel = computed(
  () => accountPanel.value || props.panelName || props.panelKey || t('vpn.common.defaultPanelCode')
);
const currentUsedQuotaText = computed(() => {
  const used = formatBytes(detailAccount.value?.snapshot?.usedBytes);
  const total = formatQuota(
    detailAccount.value?.subscription?.quotaBytes || detailAccount.value?.snapshot?.quotaBytes
  );
  return `${used} / ${total}`;
});
const currentRemoteExpiryText = computed(() => dateText(detailAccount.value?.snapshot?.expiresAt));
const currentLocalExpiryText = computed(() => {
  const ts = detailAccount.value?.lifecycle?.localServiceExpiresAt;
  return ts ? dateText(ts) : '—';
});

const validQuota = (value: string, allowUnlimited = true) => {
  const pattern = allowUnlimited ? /^[0-9]{1,19}$/ : /^[1-9][0-9]{0,18}$/;
  return pattern.test(value) && BigInt(value) <= 9223372036854775807n;
};
const validDate = (value?: Date) => !!value && Number.isFinite(value.getTime());

const currentExpirySeconds = computed(() =>
  unlimitedExpiry.value
    ? 0
    : expiry.value
      ? Math.floor(expiry.value.getTime() / 1000)
      : undefined
);

const enabledChanged = computed(
  () =>
    mode.value === 'edit' &&
    canChangeState.value &&
    targetEnabled.value !== initialEdit.value.enabled
);
const quotaChanged = computed(
  () =>
    mode.value === 'edit' &&
    canChangeQuota.value &&
    !hasInFlightBlock.value &&
    quota.value !== initialEdit.value.quota
);
const expiryChanged = computed(
  () =>
    mode.value === 'edit' &&
    canChangeExpiry.value &&
    !hasInFlightBlock.value &&
    (unlimitedExpiry.value !== initialEdit.value.unlimitedExpiry ||
      (!unlimitedExpiry.value && currentExpirySeconds.value !== initialEdit.value.expiresAt))
);
const isPureDriftAlign = computed(
  () =>
    mode.value === 'edit' &&
    canChangeExpiry.value &&
    !hasInFlightBlock.value &&
    !isRemoteMissing.value &&
    isExpiryDrifted.value &&
    targetEnabled.value &&
    !enabledChanged.value &&
    !quotaChanged.value &&
    !expiryChanged.value &&
    currentExpirySeconds.value !== undefined &&
    currentExpirySeconds.value > 0
);
const needsDriftAlign = computed(
  () =>
    isPureDriftAlign.value ||
    (mode.value === 'edit' &&
      canChangeExpiry.value &&
      !hasInFlightBlock.value &&
      !isRemoteMissing.value &&
      isExpiryDrifted.value &&
      targetEnabled.value &&
      !expiryChanged.value &&
      alignDriftedExpiry.value &&
      currentExpirySeconds.value !== undefined &&
      currentExpirySeconds.value > 0)
);
const showAlignDriftedExpiryOption = computed(
  () =>
    mode.value === 'edit' &&
    canChangeExpiry.value &&
    !hasInFlightBlock.value &&
    !isRemoteMissing.value &&
    isExpiryDrifted.value &&
    targetEnabled.value &&
    !expiryChanged.value &&
    (enabledChanged.value || quotaChanged.value)
);
const hasEditChanges = computed(
  () => enabledChanged.value || quotaChanged.value || expiryChanged.value || needsDriftAlign.value
);
const isPureStateEdit = computed(
  () =>
    mode.value === 'edit' &&
    enabledChanged.value &&
    !quotaChanged.value &&
    !expiryChanged.value &&
    !needsDriftAlign.value
);

const dialogTitle = computed(() => {
  if (result.value) return t('vpn.accountManagement.resultTitle');
  if (mode.value === 'create') return t('vpn.accountManagement.actions.create');
  return t('vpn.accountManagement.editTitle');
});
const dialogSubtitle = computed(() => {
  if (result.value || mode.value === 'create') return undefined;
  return t('vpn.accountManagement.editSubtitle');
});
const resultActionTitle = computed(() => {
  if (action.value === 'state') {
    return targetEnabled.value
      ? t('vpn.accountManagement.restoreAccountTitle')
      : t('vpn.accountManagement.disableAccountTitle');
  }
  return t(`vpn.accountManagement.actions.${action.value}`);
});
const confirmText = computed(() => {
  if (mode.value === 'create') return t('vpn.accountManagement.actions.create');
  if (isPureStateEdit.value) {
    return targetEnabled.value
      ? t('vpn.accountManagement.confirmRestore')
      : t('vpn.accountManagement.confirmDisable');
  }
  return t('vpn.accountManagement.saveEdit');
});
const submitButtonType = computed(() => {
  if (mode.value === 'edit' && isPureStateEdit.value && !targetEnabled.value) {
    return 'danger';
  }
  return 'primary';
});

const resetUsageDisabled = computed(
  () =>
    !detailAccount.value ||
    detailAccount.value.remoteState === 'missing' ||
    detailAccount.value.snapshot?.status === 'on_hold' ||
    (hasInFlightBlock.value && detailAccount.value.lifecycle?.inFlightBlockCode !== 'retry_reset_usage') ||
    detailLoading.value ||
    detailFailed.value ||
    submitting.value ||
    resettingUsage.value ||
    Boolean(payload.value)
);

const rules = computed<FormRules<typeof fields>>(() => ({
  ownerUserId: [
    {
      required: true,
      pattern: /^[1-9][0-9]{0,18}$/,
      message: t('vpn.accountManagement.rules.ownerUserRequired'),
    },
  ],
  quota: [
    {
      validator: (_rule, value: string, callback) => {
        if (mode.value === 'edit' && (!canChangeQuota.value || hasInFlightBlock.value || !quotaChanged.value)) {
          callback();
          return;
        }
        const allowUnlimited = mode.value === 'create' || !isSubscriptionManaged.value;
        callback(
          validQuota(value, allowUnlimited)
            ? undefined
            : new Error(t('vpn.accountManagement.rules.quotaRequired'))
        );
      },
    },
  ],
  expiry: [
    {
      validator: (_rule, value: Date, callback) => {
        if (
          mode.value === 'edit' &&
          (!canChangeExpiry.value || hasInFlightBlock.value || (!expiryChanged.value && !needsDriftAlign.value))
        ) {
          callback();
          return;
        }
        const allowUnlimited = mode.value === 'create' || !isSubscriptionManaged.value;
        const ok = (allowUnlimited && unlimitedExpiry.value) || validDate(value);
        callback(ok ? undefined : new Error(t('vpn.accountManagement.rules.expiryRequired')));
      },
    },
  ],
  reason: [
    {
      validator: (_rule, value: string, callback) => {
        if (mode.value !== 'edit' || !canChangeState.value || targetEnabled.value) {
          callback();
          return;
        }
        callback(
          isValidFreezeReason(value)
            ? undefined
            : new Error(t('vpn.accountManagement.rules.reasonMaxLength'))
        );
      },
    },
  ],
}));

const valid = computed(() => {
  if (payload.value) return true;
  if (mode.value === 'create') {
    if (!/^[1-9][0-9]{0,18}$/.test(ownerUserId.value)) return false;
    if (!validQuota(quota.value, true)) return false;
    if (!unlimitedExpiry.value && !validDate(expiry.value)) return false;
    return true;
  }
  if (detailLoading.value || detailFailed.value || !detailAccount.value) return false;
  if (isRemoteMissing.value) return false;
  if (!hasEditChanges.value) return false;
  if (canChangeState.value && !targetEnabled.value && !isValidFreezeReason(reason.value)) {
    return false;
  }
  if (
    canChangeQuota.value &&
    !hasInFlightBlock.value &&
    quotaChanged.value &&
    !validQuota(quota.value, !isSubscriptionManaged.value)
  ) {
    return false;
  }
  if (
    canChangeExpiry.value &&
    !hasInFlightBlock.value &&
    (expiryChanged.value || needsDriftAlign.value)
  ) {
    if (isSubscriptionManaged.value) {
      if (unlimitedExpiry.value || !validDate(expiry.value)) return false;
    } else if (!unlimitedExpiry.value && !validDate(expiry.value)) {
      return false;
    }
  }
  return true;
});

const applyAccountToEditForm = (account: VpnAccount, preserveDirty = false) => {
  const managed = Boolean(account.lifecycle?.hasActiveSubscription);
  const initEnabled = !Boolean(account.frozen || account.snapshot?.status === 'disabled');
  const rawSubQuota = account.subscription?.quotaBytes;
  const rawSnapQuota = account.snapshot?.quotaBytes;
  const initQuota = managed
    ? (rawSubQuota && rawSubQuota !== '0' ? rawSubQuota : '') ||
      (rawSnapQuota && rawSnapQuota !== '0' ? rawSnapQuota : '')
    : (rawSnapQuota ?? '');
  const initExpiresAt = managed
    ? account.lifecycle?.localServiceExpiresAt
      ? account.lifecycle.localServiceExpiresAt
      : account.snapshot?.expiresAt ?? undefined
    : account.snapshot?.expiresAt ?? undefined;
  const initUnlimitedExpiry = !managed && initExpiresAt === 0;

  detailAccount.value = account;
  accountId.value = account.id;
  accountName.value = account.username;
  accountPanel.value = props.panelName || account.panelKey || '';
  initialEdit.value = {
    enabled: initEnabled,
    quota: initQuota,
    expiresAt: initExpiresAt,
    unlimitedExpiry: initUnlimitedExpiry,
  };

  if (!preserveDirty) {
    suppressPayloadClear = true;
    targetEnabled.value = initEnabled;
    reason.value = !initEnabled ? (account.freezeReason ?? '') : '';
    quota.value = initQuota;
    unlimitedExpiry.value = initUnlimitedExpiry;
    expiry.value =
      initExpiresAt !== undefined && initExpiresAt > 0
        ? new Date(initExpiresAt * 1000)
        : undefined;
    alignDriftedExpiry.value = false;
    payload.value = undefined;
    submitError.value = '';
    suppressPayloadClear = false;
    markClean();
  }
};

const loadEditAccount = async (seed: VpnAccount) => {
  detailRequest?.abort();
  const request = new AbortController();
  detailRequest = request;
  lastSeedAccount = seed;
  detailLoading.value = true;
  detailFailed.value = false;
  detailError.value = '';
  try {
    const response = await getAccount(seed.id, request.signal);
    if (request.signal.aborted) return;
    applyAccountToEditForm(response.data.data);
  } catch (error) {
    if (request.signal.aborted) return;
    if (
      error instanceof BladeBusinessError &&
      error.code === 404 &&
      matchesVpnBackendMessage(error.message, 'panelAccountMissing')
    ) {
      applyAccountToEditForm({ ...seed, remoteState: 'missing', snapshot: undefined });
      return;
    }
    detailFailed.value = true;
    detailError.value =
      error instanceof BladeBusinessError && error.message.trim()
        ? error.message.trim()
        : t('vpn.accountManagement.editLoadFailed');
  } finally {
    if (detailRequest === request) {
      detailRequest = undefined;
      detailLoading.value = false;
    }
  }
};

const reloadEditAccount = () => {
  if (lastSeedAccount && !detailLoading.value) {
    void loadEditAccount(lastSeedAccount);
  }
};

const open = async (target: EntryTarget, account?: VpnAccount) => {
  if (submitting.value || resettingUsage.value) return;
  if (target === 'create') {
    if (!canCreate.value || props.panelEnabled === false) return;
    detailRequest?.abort();
    mode.value = 'create';
    action.value = 'create';
    accountId.value = '';
    accountName.value = '';
    accountPanel.value = props.panelName || '';
    detailAccount.value = undefined;
    detailLoading.value = false;
    detailFailed.value = false;
    detailError.value = '';
    suppressPayloadClear = true;
    ownerUserId.value = '';
    targetEnabled.value = true;
    reason.value = '';
    quota.value = '';
    expiry.value = undefined;
    unlimitedExpiry.value = false;
    alignDriftedExpiry.value = false;
    result.value = undefined;
    payload.value = undefined;
    submitError.value = '';
    suppressPayloadClear = false;
    markClean();
    editorOpen.value = true;
    return;
  }

  if (!account || !canEdit.value) return;
  mode.value = 'edit';
  action.value = target === 'state' ? 'state' : 'update';
  accountId.value = account.id;
  accountName.value = account.username;
  accountPanel.value = props.panelName || account.panelKey || '';
  alignDriftedExpiry.value = false;
  result.value = undefined;
  payload.value = undefined;
  submitError.value = '';
  editorOpen.value = true;
  await loadEditAccount(account);
};

const resolveManagementError = (error: unknown, fallbackKey: string) => {
  if (error instanceof BladeBusinessError) {
    if (error.code === 48306) return t('vpn.accountManagement.errors.tenantPaused');
    const message = error.message.trim();
    if (message) return message;
    const codeKey = `errors.${error.code}`;
    if (te(codeKey)) return t(codeKey);
  }
  return t(fallbackKey);
};

const generateRequestId = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), byte =>
    byte.toString(16).padStart(2, '0')
  ).join('');

const submit = async () => {
  if (!valid.value || submitting.value || resettingUsage.value || !editorOpen.value) return;
  if (mode.value === 'create') {
    if (!canCreate.value || (props.panelEnabled === false && !payload.value)) return;
  } else if (!canEdit.value) {
    return;
  }

  const request = new AbortController();
  submitRequest = request;
  submitting.value = true;
  submitError.value = '';
  try {
    if (!payload.value) {
      if (!(await form.value?.validate().catch(() => false)) || request.signal.aborted) return;
      const requestId = generateRequestId();
      if (mode.value === 'create') {
        action.value = 'create';
        payload.value = {
          requestId,
          ownerUserId: ownerUserId.value,
          panelId: props.panelId,
          quotaBytes: quota.value,
          expiresAt: unlimitedExpiry.value ? 0 : Math.floor((expiry.value?.getTime() ?? 0) / 1000),
        };
      } else {
        const input: ChangeInput = {
          requestId,
          accountId: accountId.value,
        };
        if (isPureStateEdit.value) {
          action.value = 'state';
          input.enabled = targetEnabled.value;
          const trimmed = trimFreezeReason(reason.value);
          if (!targetEnabled.value && trimmed) input.reason = trimmed;
        } else {
          action.value = 'update';
          const status = detailAccount.value?.snapshot?.status;
          const reactivateExpiredOrLimited =
            canChangeState.value &&
            targetEnabled.value &&
            ((status === 'expired' && expiryChanged.value) ||
              (status === 'limited' && quotaChanged.value));
          if (enabledChanged.value || reactivateExpiredOrLimited) {
            input.enabled = targetEnabled.value;
            const trimmed = trimFreezeReason(reason.value);
            if (!targetEnabled.value && trimmed) input.reason = trimmed;
          }
          if (quotaChanged.value) input.quotaBytes = quota.value;
          if (expiryChanged.value || needsDriftAlign.value) {
            input.expiresAt = currentExpirySeconds.value;
          }
        }
        payload.value = input;
      }
    }

    const response =
      action.value === 'update'
        ? await updateAccount(payload.value, request.signal)
        : await changeAccount(action.value, payload.value, request.signal);
    if (request.signal.aborted) return;
    result.value = response.data.data;
    payload.value = undefined;
    if (result.value.state === 'configured') {
      emit('refresh');
    }
  } catch (error) {
    if (!request.signal.aborted) {
      const businessError = error instanceof BladeBusinessError ? error : undefined;
      const message = resolveManagementError(error, 'vpn.accountManagement.errors.submitUnconfirmed');
      submitError.value = message;
      showErrorMessage(message);
      if (businessError && businessError.code !== 500 && businessError.code !== 503) {
        payload.value = undefined;
      }
    }
  } finally {
    if (submitRequest === request) submitRequest = undefined;
    if (!request.signal.aborted) submitting.value = false;
  }
};

const handleResetUsage = async () => {
  if (!detailAccount.value || !canChangeQuota.value || resetUsageDisabled.value) return;
  const target = detailAccount.value;
  const confirmed = await confirmAction({
    title: t('vpn.accountManagement.resetUsageConfirmTitle'),
    message: t('vpn.accountManagement.resetUsageConfirmMessage', { username: target.username }),
    type: 'warning',
    confirmText: t('vpn.accountManagement.resetUsageConfirmButton'),
    danger: true,
  });
  if (!confirmed || !detailAccount.value || detailAccount.value.id !== target.id) return;

  const request = new AbortController();
  resetUsageRequest = request;
  resettingUsage.value = true;
  try {
    const response = await resetAccountUsage(target.id, request.signal);
    if (request.signal.aborted) return;
    applyAccountToEditForm(response.data.data, formDirty.value);
    showSuccessMessage(t('vpn.accountManagement.resetUsageSuccess'));
    emit('refresh');
  } catch (error) {
    if (!request.signal.aborted) {
      showErrorMessage(resolveManagementError(error, 'vpn.accountManagement.resetUsageFailed'));
    }
  } finally {
    if (resetUsageRequest === request) resetUsageRequest = undefined;
    if (!request.signal.aborted) resettingUsage.value = false;
  }
};

const handleFooterRevoke = () => {
  if (!detailAccount.value || detailAccount.value.remoteState === 'missing') return;
  emit('revoke', detailAccount.value);
};

const handleFooterDelete = () => {
  if (!detailAccount.value) return;
  emit('delete', detailAccount.value);
};

const showHistory = () => {
  if (!canReadHistory.value) return;
  historyOpen.value = true;
  void loadHistory();
};

const requestHistory = () => {
  historyAfterEditor = true;
  editorOpen.value = false;
};

const openRequestedHistory = () => {
  if (!historyAfterEditor) return;
  historyAfterEditor = false;
  showHistory();
};

const loadHistory = async () => {
  if (!canReadHistory.value || !historyOpen.value || historyLoading.value || reconciling.value)
    return;
  const request = new AbortController();
  historyRequest = request;
  historyLoading.value = true;
  historyError.value = '';
  try {
    const response = await listAccountOperations(request.signal);
    if (request.signal.aborted) return;
    history.value = response.data.data;
    Object.keys(rowErrors).forEach(id => delete rowErrors[id]);
  } catch (error) {
    if (!request.signal.aborted) {
      historyError.value =
        error instanceof BladeBusinessError
          ? error.message
          : t('vpn.accountManagement.historyUnavailable');
    }
  } finally {
    if (!request.signal.aborted) historyLoading.value = false;
  }
};

const canReconcile = (opAction: AccountAction, state: AccountOperation['state']) =>
  canReadHistory.value &&
  (opAction === 'update' ? canEdit.value : allowed(opAction)) &&
  (state === 'pending' || state === 'unverified');

const reconcile = async (id: string) => {
  const row = history.value.find(operation => operation.id === id);
  if (
    !row ||
    !historyOpen.value ||
    !canReconcile(row.action, row.state) ||
    historyLoading.value ||
    reconciling.value
  )
    return;
  const request = new AbortController();
  historyRequest = request;
  reconciling.value = id;
  delete rowErrors[id];
  try {
    const response = await reconcileAccountOperation(id, request.signal);
    if (request.signal.aborted) return;
    const updated = response.data.data;
    history.value = history.value.map(item => (item.id === updated.id ? updated : item));
    if (updated.state === 'configured') emit('refresh');
  } catch (error) {
    if (!request.signal.aborted) {
      rowErrors[id] =
        error instanceof BladeBusinessError
          ? error.message
          : t('vpn.accountManagement.errors.reconcileFailed');
    }
  } finally {
    if (!request.signal.aborted) reconciling.value = '';
  }
};

const cancelHistory = () => {
  historyRequest?.abort();
  historyLoading.value = false;
  history.value = [];
  historyError.value = '';
  reconciling.value = '';
  Object.keys(rowErrors).forEach(id => delete rowErrors[id]);
};

const closeHistory = () => {
  historyOpen.value = false;
  cancelHistory();
};

const closeIfMatches = (targetAccountId: string) => {
  if (editorOpen.value && mode.value === 'edit' && accountId.value === targetAccountId) {
    detailRequest?.abort();
    submitRequest?.abort();
    resetUsageRequest?.abort();
    submitting.value = false;
    resettingUsage.value = false;
    payload.value = undefined;
    result.value = undefined;
    submitError.value = '';
    editorOpen.value = false;
  }
};

const reloadIfOpen = (targetAccountId: string) => {
  if (
    editorOpen.value &&
    mode.value === 'edit' &&
    accountId.value === targetAccountId &&
    !submitting.value &&
    !resettingUsage.value &&
    !result.value &&
    detailAccount.value
  ) {
    void loadEditAccount(detailAccount.value);
  }
};

watch(
  targetEnabled,
  enabled => {
    if (!enabled) alignDriftedExpiry.value = false;
    if (enabled) form.value?.clearValidate('reason');
  },
  { flush: 'sync' }
);

watch(
  [expiry, unlimitedExpiry],
  () => {
    if (!suppressPayloadClear) alignDriftedExpiry.value = false;
  },
  { flush: 'sync' }
);

watch([ownerUserId, targetEnabled, reason, quota, expiry, unlimitedExpiry, alignDriftedExpiry], () => {
  if (suppressPayloadClear || submitting.value) return;
  if (payload.value) payload.value = undefined;
  if (submitError.value) submitError.value = '';
});

watch(
  [
    () => user.userInfo?.tenantId,
    () => user.userInfo?.userId,
    () => user.userInfo?.roleId,
    () => props.panelId,
    canReadHistory,
    canCreate,
    canChangeState,
    canChangeQuota,
    canChangeExpiry,
  ],
  () => {
    detailRequest?.abort();
    submitRequest?.abort();
    resetUsageRequest?.abort();
    detailLoading.value = false;
    detailFailed.value = false;
    detailError.value = '';
    submitting.value = false;
    resettingUsage.value = false;
    payload.value = undefined;
    result.value = undefined;
    submitError.value = '';
    historyAfterEditor = false;
    editorOpen.value = false;
    closeHistory();
  },
  { flush: 'sync' }
);

onScopeDispose(() => {
  detailRequest?.abort();
  submitRequest?.abort();
  resetUsageRequest?.abort();
  historyRequest?.abort();
});

defineExpose({
  open,
  showHistory,
  closeIfMatches,
  reloadIfOpen,
  handleResetUsage,
  // 供单元测试直接校验内部状态与提交流程
  mode,
  detailAccount,
  detailLoading,
  detailFailed,
  targetEnabled,
  reason,
  quota,
  expiry,
  unlimitedExpiry,
  alignDriftedExpiry,
  isRemoteMissing,
  isSubscriptionManaged,
  showSubscriptionManagedHint,
  hasInFlightBlock,
  isExpiryDrifted,
  isPureDriftAlign,
  needsDriftAlign,
  showAlignDriftedExpiryOption,
  hasEditChanges,
  isPureStateEdit,
  resetUsageDisabled,
  payload,
  valid,
  result,
  submit,
  reasonText,
});
</script>

<style scoped>
.account-hint {
  width: 100%;
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
  overflow-wrap: anywhere;
}

.edit-hints-stack {
  display: grid;
  gap: var(--saber-space-2);
  margin-bottom: var(--saber-space-4);
}

.edit-full-span {
  grid-column: 1 / -1;
}

.edit-switch-stack {
  display: grid;
  gap: var(--saber-space-2);
}

.edit-expiry-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-3);
}

.edit-submit-error {
  margin-top: var(--saber-space-4);
}

.history-entry-hint {
  margin-bottom: var(--saber-space-3);
}

.operation-identifiers {
  margin-inline: var(--saber-space-4);
  margin-block: var(--saber-space-2);
  overflow-wrap: anywhere;
}

.operation-reason {
  margin-top: var(--saber-space-1);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.operation-error {
  color: var(--saber-status-danger-text);
  font-size: var(--saber-font-size-xs);
  overflow-wrap: anywhere;
}

.operation-result-hint {
  margin-top: var(--saber-space-3);
}
</style>
