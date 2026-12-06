<template>
  <el-result
    v-if="!panelId && !canView && !canBind && !canCreate && !canReadOperations"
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
    <template v-if="canReadOperations || canCreate || canBind" #actions>
      <el-button v-if="canReadOperations" :icon="Tickets" @click="management?.showHistory()">
        {{ t('vpn.accountWorkspace.historyButton') }}
      </el-button>
      <el-button v-if="canBind" :icon="Link" :disabled="panelEnabled === false" @click="openBinding">
        {{ t('vpn.accountWorkspace.claimButton') }}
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
    <template
      v-if="canChangeState || canChangeQuota || canChangeExpiry"
      #detail-actions="{ account }"
    >
      <el-button v-if="canChangeState" @click="management?.open('state', account)">
        {{ t('vpn.accountWorkspace.stateButton') }}
      </el-button>
      <el-button
        v-if="canChangeQuota && !account.subscription"
        @click="management?.open('quota', account)"
        >{{ t('vpn.accountWorkspace.quotaButton') }}</el-button
      >
      <el-button
        v-if="canChangeExpiry && !account.subscription"
        @click="management?.open('expiry', account)"
        >{{ t('vpn.accountWorkspace.expiryButton') }}</el-button
      >
    </template>
  </account-records>
  <template
    v-if="
      canBind ||
      canCreate ||
      canChangeState ||
      canChangeQuota ||
      canChangeExpiry ||
      canReadOperations
    "
  >
    <account-management
      ref="management"
      :panel-id="panelId"
      :panel-name="panelName"
      :panel-key="panelKey"
      :panel-enabled="panelEnabled"
      @refresh="records?.refresh()"
    />
    <app-dialog
      v-model="bindOpen"
      :title="t('vpn.accountWorkspace.claimTitle')"
      destroy-on-close
      size="sm"
      :close-on-click-modal="false"
      :submitting="bindLoading"
      :dirty="bindDirty"
      @close="resetBinding"
    >
      <div class="claim-steps">
        <div class="claim-step" :class="{ 'claim-step--active': !preview, 'claim-step--done': !!preview }">
          <span class="claim-step__num saber-mono">1</span>
          <span>{{ t('vpn.accountWorkspace.claimStep1') }}</span>
        </div>
        <span class="claim-step__divider" aria-hidden="true" />
        <div class="claim-step" :class="{ 'claim-step--active': !!preview }">
          <span class="claim-step__num saber-mono">2</span>
          <span>{{ t('vpn.accountWorkspace.claimStep2') }}</span>
        </div>
      </div>
      <el-alert v-if="bindError" :title="bindError" type="warning" :closable="false" class="claim-alert" />
      <el-form v-show="!preview" label-position="top" :disabled="bindLoading" @submit.prevent>
        <el-form-item :label="t('vpn.accountWorkspace.targetPanelLabel')">
          {{ panelName || t('vpn.common.defaultPanelCode') }}
        </el-form-item>
        <el-form-item :label="t('vpn.accountWorkspace.panelUsernameLabel')" required>
          <vpn-option-select
            v-model="target.username"
            source="panel-accounts"
            :panel-id="panelId"
            :panel-label="panelName || t('vpn.common.defaultPanelCode')"
          />
        </el-form-item>
        <el-form-item :label="t('vpn.accountWorkspace.targetTenantLabel')" required>
          <vpn-option-select
            v-model="target.tenantId"
            source="bind-tenants"
            @change="(_, label) => (tenantLabel = label)"
          />
        </el-form-item>
        <el-form-item :label="t('vpn.accountWorkspace.ownerUserLabel')" required>
          <vpn-option-select
            v-model="target.ownerUserId"
            source="bind-users"
            :tenant-id="target.tenantId"
            @change="(_, label) => (ownerLabel = label)"
          />
        </el-form-item>
      </el-form>
      <detail-section v-if="preview" variant="bordered" :columns="1" :divided="false">
        <field-value
          :label="t('vpn.accountWorkspace.targetPanelLabel')"
          :value="panelName || t('vpn.common.defaultPanelCode')"
        />
        <field-value
          :label="t('vpn.accountWorkspace.panelUsernameLabel')"
          :value="target.username"
          mono
        />
        <field-value
          :label="t('vpn.accountWorkspace.targetTenantLabel')"
          :value="tenantLabel || target.tenantId"
          mono
        />
        <field-value
          :label="t('vpn.accountWorkspace.ownerUserLabel')"
          :value="ownerLabel || target.ownerUserId"
          mono
        />
        <field-value
          :label="t('vpn.accountWorkspace.panelStatusLabel')"
          :value="accountStatusLabel(preview.snapshot.status)"
        />
        <field-value
          :label="t('vpn.accountWorkspace.usedTrafficLabel')"
          :value="formatBytes(preview.snapshot.usedBytes)"
          mono
        />
        <field-value
          :label="t('vpn.accountWorkspace.quotaLabel')"
          :value="formatQuota(preview.snapshot.quotaBytes)"
          mono
        />
        <field-value
          :label="t('vpn.accountWorkspace.expiryLabel')"
          :value="dateText(preview.snapshot.expiresAt)"
          mono
        />
      </detail-section>
      <template #footer="{ close }">
        <el-button v-if="preview" :disabled="bindLoading" @click="preview = undefined">
          {{ t('vpn.accountWorkspace.backToEdit') }}
        </el-button>
        <el-button v-else :disabled="bindLoading" @click="close">
          {{ t('common.cancel') }}
        </el-button>
        <el-button v-if="preview" type="primary" :loading="bindLoading" @click="confirmBinding">
          {{ t('vpn.accountWorkspace.confirmBind') }}
        </el-button>
        <el-button
          v-else
          type="primary"
          :disabled="!validTarget"
          :loading="bindLoading"
          @click="loadPreview"
        >
          {{ t('vpn.accountWorkspace.previewAccount') }}
        </el-button>
      </template>
    </app-dialog>
  </template>
</template>

<script setup lang="ts">
import { Link, Plus, Tickets } from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus';
import { computed, onScopeDispose, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { BladeBusinessError } from '@/axios';
import AppDialog from '@/components/app-dialog/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import type { RowActionItem } from '@/components/row-actions/main.vue';
import {
  bindAccount,
  previewAccount,
  type AccountPreview,
  type AccountTarget,
  type VpnAccount,
} from '@/api/vpn/accounts';
import { useFormDirty } from '@/composables/useFormDirty';
import { useUserStore } from '@/store/user';
import AccountManagement from './account-management.vue';
import AccountRecords from './account-records.vue';
import VpnOptionSelect from './vpn-option-select.vue';
import { accountStatusLabel, dateText, formatBytes, formatQuota } from '../accountPresentation';

const props = withDefaults(
  defineProps<{
    panelId?: string;
    panelName?: string;
    panelKey?: string;
    panelEnabled?: boolean;
  }>(),
  { panelEnabled: true }
);

const { t } = useI18n();
const user = useUserStore();
const canView = computed(() => user.permission['vpn:account:view'] === true);
const canBind = computed(() => user.permission['vpn:account:bind'] === true);
const canCreate = computed(() => user.permission['vpn:account:create'] === true);
const canChangeState = computed(() => user.permission['vpn:account:state'] === true);
const canChangeQuota = computed(() => user.permission['vpn:account:quota'] === true);
const canChangeExpiry = computed(() => user.permission['vpn:account:expiry'] === true);
const canReadOperations = computed(() => user.permission['vpn:account:operations'] === true);
const management = ref<InstanceType<typeof AccountManagement>>();
const records = ref<InstanceType<typeof AccountRecords>>();

const rowActionItems = (account: VpnAccount): RowActionItem[] => {
  const items: RowActionItem[] = [];
  if (canChangeState.value) {
    items.push({ key: 'state', label: t('vpn.accountWorkspace.stateButton') });
  }
  if (canChangeQuota.value && !account.subscription) {
    items.push({ key: 'quota', label: t('vpn.accountWorkspace.quotaButton') });
  }
  if (canChangeExpiry.value && !account.subscription) {
    items.push({ key: 'expiry', label: t('vpn.accountWorkspace.expiryButton') });
  }
  return items;
};

const handleRowAction = (key: string, account: VpnAccount) => {
  if (key === 'state' || key === 'quota' || key === 'expiry') {
    management.value?.open(key, account);
  }
};

const bindOpen = ref(false);
const bindLoading = ref(false);
const bindError = ref('');
const tenantLabel = ref('');
const ownerLabel = ref('');
const preview = ref<AccountPreview>();
const target = reactive<AccountTarget>({ username: '', tenantId: '', ownerUserId: '' });
const { dirty: bindFormDirty, markClean: markBindClean } = useFormDirty(
  () => ({
    username: target.username,
    tenantId: target.tenantId,
    ownerUserId: target.ownerUserId,
    previewVersion: preview.value?.version ?? '',
  }),
  { enabled: () => bindOpen.value }
);
const bindDirty = computed(() => bindOpen.value && bindFormDirty.value);
const validTarget = computed(
  () =>
    /^[A-Za-z0-9_][A-Za-z0-9_@.-]{1,30}[A-Za-z0-9_]$/.test(target.username) &&
    /^[A-Za-z0-9_-]{1,12}$/.test(target.tenantId) &&
    /^[1-9][0-9]{0,18}$/.test(target.ownerUserId)
);

let bindRequest: AbortController | undefined;

const resetBinding = () => {
  bindRequest?.abort();
  bindRequest = undefined;
  bindLoading.value = false;
  bindError.value = '';
  preview.value = undefined;
  Object.assign(target, { username: '', tenantId: '', ownerUserId: '' });
  markBindClean();
};

const openBinding = () => {
  if (!canBind.value || props.panelEnabled === false) return;
  resetBinding();
  bindOpen.value = true;
};

const loadPreview = async () => {
  if (!canBind.value || props.panelEnabled === false || !validTarget.value || bindLoading.value)
    return;
  const request = new AbortController();
  bindRequest = request;
  bindLoading.value = true;
  bindError.value = '';
  try {
    const response = await previewAccount({ ...target, panelId: props.panelId }, request.signal);
    if (!request.signal.aborted) preview.value = response.data.data;
  } catch (error) {
    if (!request.signal.aborted)
      bindError.value =
        error instanceof BladeBusinessError
          ? error.message
          : t('vpn.accountWorkspace.errors.previewFailed');
  } finally {
    if (!request.signal.aborted) bindLoading.value = false;
  }
};

const confirmBinding = async () => {
  if (!canBind.value || props.panelEnabled === false || !preview.value || bindLoading.value) return;
  const request = new AbortController();
  bindRequest = request;
  bindLoading.value = true;
  bindError.value = '';
  try {
    await bindAccount(
      { ...target, panelId: props.panelId, previewVersion: preview.value.version },
      request.signal
    );
    if (request.signal.aborted) return;
    bindOpen.value = false;
    ElMessage.success(t('vpn.accountWorkspace.bindConfirmed'));
    records.value?.refresh();
  } catch (error) {
    if (!request.signal.aborted) {
      preview.value = undefined;
      bindError.value =
        error instanceof BladeBusinessError
          ? t('vpn.accountWorkspace.errors.bindRePreviewWithReason', { message: error.message })
          : t('vpn.accountWorkspace.errors.bindUnconfirmed');
    }
  } finally {
    if (!request.signal.aborted) bindLoading.value = false;
  }
};

watch(
  [
    canBind,
    () => props.panelId,
    () => props.panelEnabled,
    () => user.userInfo?.userId,
    () => user.userInfo?.tenantId,
    () => user.userInfo?.roleId,
  ],
  () => {
    bindOpen.value = false;
    resetBinding();
  },
  { flush: 'sync' }
);

watch(
  () => target.tenantId,
  () => {
    target.ownerUserId = '';
    ownerLabel.value = '';
    tenantLabel.value = '';
  },
  { flush: 'sync' }
);
onScopeDispose(() => bindRequest?.abort());
</script>

<style scoped>
.claim-steps {
  display: flex;
  align-items: center;
  gap: var(--saber-space-3);
  margin-bottom: var(--saber-space-4);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
}

.claim-step {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.claim-step--active {
  color: var(--el-color-primary);
  font-weight: 600;
}

.claim-step--done {
  color: var(--el-color-success);
}

.claim-step__num {
  display: inline-flex;
  width: 20px;
  height: 20px;
  align-items: center;
  justify-content: center;
  border: 1px solid currentColor;
  border-radius: var(--saber-radius-round);
  font-size: var(--saber-font-size-xs);
}

.claim-step__divider {
  flex: 1 1 auto;
  height: 1px;
  background: var(--saber-border);
}

.claim-alert {
  margin-bottom: var(--saber-space-3);
}
</style>
