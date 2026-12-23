<template>
  <form-dialog
    :model-value="open"
    mode="add"
    :entity-name="t('vpn.grant.entityName')"
    :title="t('vpn.grant.title')"
    :confirm-text="pending ? t('vpn.grant.retrySameRequest') : t('vpn.grant.confirmGrant')"
    :confirm-disabled="
      deliveredFailure || (!pending && (loading || failed || bindingChanged || !panels.length))
    "
    :submitting="submitting"
    :dirty="grantDirty"
    destroy-on-close
    @update:model-value="value => !value && emit('close')"
    @confirm="submit"
  >
    <detail-section v-if="version" variant="bordered" :columns="1" :divided="false">
      <field-value
        :label="t('vpn.grant.planLabel')"
        :value="`${version.name} · V${version.number}`"
      />
      <field-value
        :label="t('vpn.grant.durationTrafficLabel')"
        :value="
          t('vpn.grant.daysAndQuota', {
            days: version.durationDays,
            quota: formatBytes(version.quotaBytes),
          })
        "
        mono
      />
      <field-value
        v-if="version.inboundScope"
        :label="t('vpn.plan.inboundNodes')"
        :value="version.inboundScope.nodes.map(node => node.tag).join(', ')"
      />
    </detail-section>
    <el-result
      v-if="deliveredFailure"
      status="error"
      :title="deliveredFailureMessage"
      class="grant-feedback"
    />
    <detail-section
      v-if="pending"
      variant="bordered"
      :columns="1"
      :divided="false"
      class="grant-feedback"
    >
      <field-value v-if="pending.reason" :label="t('vpn.inbounds.status')" :value="pending.reason" />
      <field-value
        :label="t('vpn.grant.prevUserLabel')"
        :value="pending.ownerLabel || pending.payload.ownerUserId"
      />
      <field-value :label="t('vpn.grant.prevPanelLabel')" :value="pending.panelLabel" />
      <field-value
        :label="t('vpn.grant.prevRequestIdLabel')"
        :value="pending.payload.requestId"
        mono
        copyable
      />
    </detail-section>
    <el-form
      v-show="!pending && !deliveredFailure"
      ref="form"
      :model="fields"
      :rules="rules"
      label-position="top"
      @submit.prevent
    >
      <el-form-item prop="ownerUserId" :label="t('vpn.grant.userLabel')">
        <vpn-option-select
          v-if="open"
          v-model="fields.ownerUserId"
          source="grant-users"
          :disabled="submitting"
          @change="(_, label) => (ownerLabel = label)"
        />
      </el-form-item>
      <el-form-item prop="panelId" :label="t('vpn.grant.panelLabel')">
        <el-select
          v-model="fields.panelId"
          :loading="loading"
          :disabled="submitting || loading || !panels.length"
          :no-data-text="t('vpn.grant.noAvailableBinding')"
        >
          <el-option
            v-for="panel in panels"
            :key="panel.id"
            :value="panel.id"
            :label="
              panel.key
                ? t('vpn.common.labelWithCode', { label: panel.name, code: panel.key })
                : panel.name
            "
          />
        </el-select>
        <inline-hint
          v-if="failed"
          class="grant-field-hint"
          tone="warning"
          compact
          :text="t('vpn.grant.panelsUnavailable')"
          :action-text="t('vpn.grant.retry')"
          :action-loading="loading"
          @action="loadPanels"
        />
        <inline-hint
          v-else-if="!loading && !panels.length"
          class="grant-field-hint"
          tone="info"
          compact
          :text="t('vpn.grant.noAvailableBinding')"
        />
      </el-form-item>
    </el-form>
    <template v-if="bindingChanged || pending" #footer-extra>
      <inline-hint
        v-if="bindingChanged"
        tone="danger"
        compact
        :text="bindingChangedMessage"
        :action-text="t('vpn.grant.reQueryPanels')"
        :action-loading="loading"
        @action="loadPanels"
      />
      <inline-hint
        v-else-if="pending"
        tone="warning"
        compact
        :text="t('vpn.grant.errors.unknownResult')"
      />
    </template>
  </form-dialog>
</template>

<script setup lang="ts">
import { computed, onScopeDispose, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import type { FormInstance, FormRules } from 'element-plus';
import { BladeBusinessError } from '@/axios';
import type { PlanVersion } from '@/api/vpn/plans';
import {
  grantSubscription,
  listProvisioningPanels,
  type SubscriptionGrant,
} from '@/api/vpn/subscriptions';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import FormDialog from '@/components/form-dialog/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import { useFormDirty } from '@/composables/useFormDirty';
import { useUserStore } from '@/store/user';
import { showErrorMessage, showSuccessMessage } from '@/utils/feedback';
import { formatBytes, matchesVpnBackendMessage } from '../accountPresentation';
import { getGrantPausedMessage, subscriptionFailureText } from '../subscriptionPresentation';
import VpnOptionSelect from './vpn-option-select.vue';

const props = defineProps<{ planId: string; version?: PlanVersion }>();
const emit = defineEmits<{ close: [] }>();
const { t } = useI18n();
const user = useUserStore();
const canGrant = computed(() => user.permission['vpn:subscription:grant'] === true);
const open = computed(() => !!props.version && canGrant.value);
const form = ref<FormInstance>();
const fields = reactive({ ownerUserId: '', panelId: '' });
const { dirty: grantFormDirty, markClean: markGrantClean } = useFormDirty(
  () => ({ ownerUserId: fields.ownerUserId, panelId: fields.panelId }),
  { enabled: () => open.value && !deliveredFailure.value }
);
const grantDirty = computed(
  () => open.value && !deliveredFailure.value && (grantFormDirty.value || Boolean(pending.value))
);
const rules = computed<FormRules<typeof fields>>(() => ({
  ownerUserId: [{ required: true, message: t('vpn.grant.rules.userRequired') }],
  panelId: [{ required: true, message: t('vpn.grant.rules.panelRequired') }],
}));
type Panel = Awaited<ReturnType<typeof listProvisioningPanels>>['data']['data'][number];
interface GrantAttempt {
  payload: SubscriptionGrant;
  ownerLabel: string;
  panelLabel: string;
  reason?: string;
}
const pendingAttempts = ref<Record<string, GrantAttempt>>({});
const pending = computed(() => pendingAttempts.value[props.version?.id ?? '']);
const panels = ref<Panel[]>([]);
const loading = ref(false);
const failed = ref(false);
const submitting = ref(false);
const ownerLabel = ref('');
const deliveredFailure = ref(false);
const deliveredFailureMessage = ref('');
const bindingChanged = ref(false);
const bindingChangedMessage = ref('');
let reading: AbortController | undefined;
let writing: AbortController | undefined;

const loadPanels = async () => {
  const versionId = props.version?.id;
  if (!open.value || !versionId) return;
  reading?.abort();
  const controller = new AbortController();
  reading = controller;
  loading.value = true;
  failed.value = false;
  panels.value = [];
  const previousPanel = fields.panelId;
  fields.panelId = '';
  try {
    const result = await listProvisioningPanels(props.planId, versionId, controller.signal);
    if (reading !== controller) return;
    panels.value = result.data.data;
    const initialAutoSelect = !previousPanel && !fields.ownerUserId;
    fields.panelId = panels.value.some(panel => panel.id === previousPanel)
      ? previousPanel
      : panels.value.length === 1
      ? panels.value[0].id
      : '';
    if (initialAutoSelect) markGrantClean();
    if (bindingChanged.value) bindingChangedMessage.value = '';
    bindingChanged.value = false;
  } catch {
    if (reading === controller) failed.value = true;
  } finally {
    if (reading === controller) loading.value = false;
  }
};

const submit = async () => {
  const versionId = props.version?.id;
  if (submitting.value || !open.value || !versionId || deliveredFailure.value) return;
  const controller = new AbortController();
  writing = controller;
  submitting.value = true;
  deliveredFailureMessage.value = '';
  let attempt = pending.value;
  try {
    if (!attempt) {
      if (loading.value || failed.value || bindingChanged.value || !form.value) return;
      if (!(await form.value.validate().catch(() => false)) || writing !== controller) return;
      const { ownerUserId, panelId } = fields;
      const panel = panels.value.find(item => item.id === panelId);
      if (!panel) return;
      const requestId = Array.from(crypto.getRandomValues(new Uint8Array(16)), byte =>
        byte.toString(16).padStart(2, '0')
      ).join('');
      attempt = {
        payload: { requestId, ownerUserId, panelId, versionId },
        ownerLabel: ownerLabel.value,
        panelLabel: panel.name,
      };
    }
    const result = await grantSubscription(attempt.payload, controller.signal);
    if (writing !== controller) return;
    const subscription = result.data.data;
    if (props.version?.inboundScope && ['processing', 'uncertain'].includes(subscription.state)) {
      pendingAttempts.value[versionId] = {
        ...attempt,
        reason: subscription.failureCode
          ? subscriptionFailureText(subscription.failureCode)
          : t('vpn.grant.inboundGrantPending'),
      };
      return;
    }
    delete pendingAttempts.value[versionId];
    if (result.data.data.state === 'not_delivered') {
      deliveredFailure.value = true;
      const reasonMsg = t('vpn.grant.errors.notDeliveredPrefix', {
        reason: subscriptionFailureText(result.data.data.failureCode),
      });
      deliveredFailureMessage.value = reasonMsg;
      showErrorMessage(reasonMsg);
      return;
    }
    showSuccessMessage(t('vpn.grant.success'));
    emit('close');
  } catch (error) {
    if (writing !== controller || !attempt) return;
    if (
      error instanceof BladeBusinessError &&
      (error.code === 48304 ||
        (error.code >= 400 && error.code < 500) ||
        matchesVpnBackendMessage(error.message, 'operatorGrantConfig', 'includes'))
    ) {
      const replaying = !!pending.value;
      delete pendingAttempts.value[versionId];
      fields.ownerUserId = attempt.payload.ownerUserId;
      fields.panelId = attempt.payload.panelId;
      ownerLabel.value = attempt.ownerLabel;
      const changed = matchesVpnBackendMessage(error.message, 'noValidBinding', 'includes');
      bindingChanged.value = changed;
      const msg = error.code === 48304 ? getGrantPausedMessage() : error.message;
      bindingChangedMessage.value = changed ? msg : '';
      showErrorMessage(msg);
      if (replaying && !changed) void loadPanels();
    } else {
      pendingAttempts.value[versionId] = attempt;
      showErrorMessage(
        error instanceof BladeBusinessError
          ? `${error.message} ${t('vpn.grant.errors.unknownResult')}`
          : t('vpn.grant.errors.unknownResult')
      );
    }
  } finally {
    if (writing === controller) {
      writing = undefined;
      submitting.value = false;
    }
  }
};

const reset = () => {
  reading?.abort();
  writing?.abort();
  reading = undefined;
  writing = undefined;
  loading.value = false;
  submitting.value = false;
  failed.value = false;
  bindingChanged.value = false;
  bindingChangedMessage.value = '';
  deliveredFailure.value = false;
  deliveredFailureMessage.value = '';
  ownerLabel.value = '';
  fields.ownerUserId = '';
  fields.panelId = '';
  panels.value = [];
  markGrantClean();
};

watch(
  [open, () => props.planId, () => props.version?.id],
  () => {
    reset();
    if (!open.value) return;
    if (!pending.value) void loadPanels();
  },
  { immediate: true }
);
watch(
  [
    canGrant,
    () => user.userInfo?.userId,
    () => user.userInfo?.tenantId,
    () => user.userInfo?.roleId,
  ],
  () => {
    pendingAttempts.value = {};
    reset();
    emit('close');
  },
  { flush: 'sync' }
);
onScopeDispose(reset);
</script>

<style scoped>
.grant-feedback {
  margin-block: var(--saber-space-3);
}

.grant-field-hint {
  margin-top: var(--saber-space-1);
}

.grant-request {
  overflow-wrap: anywhere;
}
</style>
