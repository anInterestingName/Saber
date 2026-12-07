<template>
  <app-dialog
    v-model="editorOpen"
    :title="result ? t('vpn.accountManagement.resultTitle') : actionTitle"
    size="sm"
    :close-on-click-modal="false"
    :submitting="submitting"
    :dirty="editorDirty"
    @close="openRequestedHistory"
  >
    <detail-section v-if="result" variant="bordered" :columns="1" :divided="false">
      <field-value :label="t('vpn.accountManagement.actionLabel')" :value="actionTitle" />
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
        <div v-if="result.reason">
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
    <el-form
      v-else
      ref="form"
      :model="fields"
      :rules="rules"
      label-position="top"
      :disabled="submitting || !!payload"
      @submit.prevent
    >
      <el-form-item :label="t('vpn.accountManagement.targetPanelLabel')">
        {{ actualPanel }}
      </el-form-item>
      <el-form-item
        v-if="action === 'create'"
        :label="t('vpn.accountManagement.ownerUserCurrentTenantLabel')"
        prop="ownerUserId"
      >
        <vpn-option-select v-model="ownerUserId" source="create-users" />
      </el-form-item>
      <el-form-item v-else :label="t('vpn.accountManagement.vpnAccountLabel')">
        <span>{{ accountName }}</span>
      </el-form-item>
      <el-form-item v-if="action === 'state'" :label="t('vpn.accountManagement.targetStateLabel')">
        <el-radio-group v-model="targetEnabled">
          <el-radio :value="false">{{ t('vpn.accountManagement.disableRadio') }}</el-radio>
          <el-radio :value="true">{{ t('vpn.accountManagement.restoreRadio') }}</el-radio>
        </el-radio-group>
        <p class="account-hint">
          {{
            targetEnabled
              ? t('vpn.accountManagement.restoreHint')
              : t('vpn.accountManagement.disableHint')
          }}
        </p>
      </el-form-item>
      <el-form-item
        v-if="action === 'quota'"
        :label="t('vpn.accountManagement.currentQuotaLabel')"
      >
        {{ currentQuota }}
      </el-form-item>
      <el-form-item
        v-if="action === 'create' || action === 'quota'"
        :label="
          action === 'create'
            ? t('vpn.accountManagement.initialQuotaLabel')
            : t('vpn.accountManagement.adjustedQuotaLabel')
        "
        prop="quota"
      >
        <vpn-quota-input v-if="editorOpen" v-model="quota" allow-unlimited />
      </el-form-item>
      <el-form-item
        v-if="action === 'expiry'"
        :label="t('vpn.accountManagement.currentExpiryLabel')"
      >
        {{ currentExpiry }}
      </el-form-item>
      <el-form-item
        v-if="action === 'create' || action === 'expiry'"
        :label="
          action === 'create'
            ? t('vpn.accountManagement.expiryLabel')
            : t('vpn.accountManagement.newExpiryLabel')
        "
        prop="expiry"
      >
        <el-checkbox v-model="unlimitedExpiry">{{ t('vpn.common.unlimited') }}</el-checkbox>
        <el-date-picker
          v-if="!unlimitedExpiry"
          v-model="expiry"
          type="datetime"
          :placeholder="t('vpn.accountManagement.selectExpiryPlaceholder')"
        />
      </el-form-item>
    </el-form>
    <template v-if="!result && payload && submitError" #footer-extra>
      <inline-hint tone="warning" compact :text="submitError" />
    </template>
    <template #footer="{ close }">
      <el-button :disabled="submitting" @click="close">
        {{ result || payload ? t('common.close') : t('common.cancel') }}
      </el-button>
      <el-button
        v-if="canReadHistory && (result || (payload && submitError))"
        @click="requestHistory"
      >
        {{ t('vpn.accountManagement.viewHistory') }}
      </el-button>
      <el-button
        v-if="!result"
        :disabled="!valid"
        :loading="submitting"
        :type="action === 'state' && !targetEnabled ? 'danger' : 'primary'"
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
import {
  changeAccount,
  listAccountOperations,
  reconcileAccountOperation,
  type AccountAction,
  type AccountOperation,
  type ChangeInput,
} from '@/api/vpn/account-management';
import { useUserStore } from '@/store/user';
import type { VpnAccount } from '@/api/vpn/accounts';
import AppDialog from '@/components/app-dialog/main.vue';
import DetailDrawer from '@/components/detail-drawer/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useFormDirty } from '@/composables/useFormDirty';
import type { StatusTone } from '@/types/primitives';
import { showErrorMessage } from '@/utils/feedback';
import { dateText, formatQuota, timestampText } from '../accountPresentation';
import VpnOptionSelect from './vpn-option-select.vue';
import VpnQuotaInput from './vpn-quota-input.vue';

const emit = defineEmits<{ refresh: [] }>();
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
const reasonText = (reason: string, fallback: string) =>
  te(`vpn.accountManagement.reasons.${reason}`)
    ? t(`vpn.accountManagement.reasons.${reason}`)
    : fallback;
const action = ref<AccountAction>('create');
const accountId = ref('');
const accountName = ref('');
const accountPanel = ref('');
const currentQuota = ref('');
const currentExpiry = ref('');
const targetEnabled = ref(false);
const ownerUserId = ref('');
const quota = ref('');
const expiry = ref<Date>();
const unlimitedExpiry = ref(false);
const editorOpen = ref(false);
const historyOpen = ref(false);
const submitting = ref(false);
const historyLoading = ref(false);
const reconciling = ref('');
const rowErrors = reactive<Record<string, string>>({});
const submitError = ref('');
const historyError = ref('');
const result = ref<AccountOperation>();
const history = ref<AccountOperation[]>([]);
const payload = ref<ChangeInput>();
const form = ref<FormInstance>();
const fields = reactive({ ownerUserId, quota, expiry });
const { dirty: formDirty, markClean } = useFormDirty(
  () => ({
    ownerUserId: ownerUserId.value,
    targetEnabled: targetEnabled.value,
    quota: quota.value,
    unlimitedExpiry: unlimitedExpiry.value,
    expiry: expiry.value ?? null,
  }),
  { enabled: () => editorOpen.value && !result.value }
);
const editorDirty = computed(
  () => editorOpen.value && !result.value && (formDirty.value || Boolean(payload.value))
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
      required: true,
      validator: (_rule, value: string, callback) => {
        callback(
          validQuota(value) ? undefined : new Error(t('vpn.accountManagement.rules.quotaRequired'))
        );
      },
    },
  ],
  expiry: [
    {
      validator: (_rule, value: Date, callback) => {
        callback(
          unlimitedExpiry.value || validDate(value)
            ? undefined
            : new Error(t('vpn.accountManagement.rules.expiryRequired'))
        );
      },
    },
  ],
}));
let submitRequest: AbortController | undefined;
let historyRequest: AbortController | undefined;
let historyAfterEditor = false;

const allowed = (target: AccountAction) => user.permission[`vpn:account:${target}`] === true;
const canReadHistory = computed(() => user.permission['vpn:account:operations'] === true);
const actualPanel = computed(
  () => accountPanel.value || props.panelName || props.panelKey || t('vpn.common.defaultPanelCode')
);
const actionTitle = computed(() =>
  action.value === 'state'
    ? targetEnabled.value
      ? t('vpn.accountManagement.restoreAccountTitle')
      : t('vpn.accountManagement.disableAccountTitle')
    : t(`vpn.accountManagement.actions.${action.value}`)
);
const confirmText = computed(() => {
  if (action.value === 'state') {
    return targetEnabled.value
      ? t('vpn.accountManagement.confirmRestore')
      : t('vpn.accountManagement.confirmDisable');
  }
  return action.value === 'create'
    ? t('vpn.accountManagement.actions.create')
    : t('vpn.accountManagement.saveAdjustment');
});
const validQuota = (value: string) =>
  /^[0-9]{1,19}$/.test(value) && BigInt(value) <= 9223372036854775807n;
const validDate = (value?: Date) => !!value && Number.isFinite(value.getTime());
const valid = computed(() => {
  if (payload.value) return true;
  if (action.value === 'create' && !/^[1-9][0-9]{0,18}$/.test(ownerUserId.value)) return false;
  if (action.value === 'create' || action.value === 'quota') {
    if (!validQuota(quota.value)) return false;
  }
  if ((action.value === 'create' || action.value === 'expiry') && !unlimitedExpiry.value) {
    return validDate(expiry.value);
  }
  return true;
});

const open = (target: AccountAction, account?: VpnAccount) => {
  if (submitting.value || !allowed(target)) return;
  if (target === 'create' ? props.panelEnabled === false : !account) return;
  if (account?.subscription && (target === 'quota' || target === 'expiry')) return;
  const id = account?.id ?? '';
  if (!payload.value || result.value || target !== action.value || id !== accountId.value) {
    action.value = target;
    accountId.value = id;
    accountName.value = account?.username ?? '';
    accountPanel.value = props.panelName || account?.panelKey || '';
    currentQuota.value = formatQuota(account?.snapshot?.quotaBytes);
    currentExpiry.value = dateText(account?.snapshot?.expiresAt);
    ownerUserId.value = '';
    targetEnabled.value = account?.snapshot?.status === 'disabled';
    quota.value = account?.snapshot?.quotaBytes ?? '';
    const expiresAt = account?.snapshot?.expiresAt;
    expiry.value = expiresAt ? new Date(expiresAt * 1000) : undefined;
    unlimitedExpiry.value = expiresAt === 0;
    result.value = undefined;
    payload.value = undefined;
    submitError.value = '';
    markClean();
  }
  editorOpen.value = true;
};

const submit = async () => {
  if (!valid.value || submitting.value || !editorOpen.value || !allowed(action.value)) return;
  if (action.value === 'create' && props.panelEnabled === false && !payload.value) return;
  const request = new AbortController();
  submitRequest = request;
  submitting.value = true;
  submitError.value = '';
  try {
    if (!payload.value) {
      if (!(await form.value?.validate().catch(() => false)) || request.signal.aborted) return;
      const requestId = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte =>
        byte.toString(16).padStart(2, '0')
      ).join('');
      const input: ChangeInput = { requestId };
      if (action.value === 'create') {
        input.ownerUserId = ownerUserId.value;
        input.panelId = props.panelId;
      } else input.accountId = accountId.value;
      if (action.value === 'state') input.enabled = targetEnabled.value;
      if (action.value === 'create' || action.value === 'quota') input.quotaBytes = quota.value;
      if (action.value === 'create' || action.value === 'expiry')
        input.expiresAt = unlimitedExpiry.value
          ? 0
          : Math.floor((expiry.value?.getTime() ?? 0) / 1000);
      payload.value = input;
    }
    const response = await changeAccount(action.value, payload.value, request.signal);
    if (request.signal.aborted) return;
    result.value = response.data.data;
    if (result.value.state === 'configured') emit('refresh');
  } catch (error) {
    if (!request.signal.aborted) {
      const businessError = error instanceof BladeBusinessError ? error : undefined;
      const message =
        businessError?.code === 48306
          ? t('vpn.accountManagement.errors.tenantPaused')
          : businessError?.message || t('vpn.accountManagement.errors.submitUnconfirmed');
      submitError.value = message;
      showErrorMessage(message);
      if (businessError?.code === 400) payload.value = undefined;
    }
  } finally {
    if (!request.signal.aborted) submitting.value = false;
  }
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

const canReconcile = (action: AccountAction, state: AccountOperation['state']) =>
  canReadHistory.value && allowed(action) && (state === 'pending' || state === 'unverified');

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
    history.value = history.value.map(row => (row.id === updated.id ? updated : row));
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

watch(
  [
    () => user.userInfo?.tenantId,
    () => user.userInfo?.userId,
    () => user.userInfo?.roleId,
    () => props.panelId,
    canReadHistory,
    ...(['create', 'state', 'quota', 'expiry'] as const).map(target => () => allowed(target)),
  ],
  () => {
    submitRequest?.abort();
    submitting.value = false;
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
  submitRequest?.abort();
  historyRequest?.abort();
});

defineExpose({ open, showHistory });
</script>

<style scoped>
.account-hint {
  width: 100%;
  margin: 0;
  color: var(--saber-text-secondary);
  overflow-wrap: anywhere;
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
</style>
