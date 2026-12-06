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
    </detail-section>
    <el-alert
      v-if="submitError"
      class="grant-feedback"
      type="warning"
      :title="submitError"
      :closable="false"
    >
      <el-button v-if="bindingChanged" link type="primary" :disabled="loading" @click="loadPanels">
        {{ t('vpn.grant.reQueryPanels') }}
      </el-button>
    </el-alert>
    <detail-section
      v-if="pending"
      variant="bordered"
      :columns="1"
      :divided="false"
      class="grant-feedback"
    >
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
        <el-alert
          v-if="failed"
          type="warning"
          :title="t('vpn.grant.panelsUnavailable')"
          :closable="false"
        >
          <el-button link type="primary" @click="loadPanels">{{ t('vpn.grant.retry') }}</el-button>
        </el-alert>
        <el-alert
          v-else-if="!loading && !panels.length"
          type="info"
          :title="t('vpn.grant.noAvailableBinding')"
          :closable="false"
        />
      </el-form-item>
    </el-form>
  </form-dialog>
</template>

<script setup lang="ts">
import { computed, onScopeDispose, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ElMessage, type FormInstance, type FormRules } from 'element-plus';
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
import { useFormDirty } from '@/composables/useFormDirty';
import { useUserStore } from '@/store/user';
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
}
const pendingAttempts = ref<Record<string, GrantAttempt>>({});
const pending = computed(() => pendingAttempts.value[props.version?.id ?? '']);
const panels = ref<Panel[]>([]);
const loading = ref(false);
const failed = ref(false);
const submitting = ref(false);
const submitError = ref('');
const ownerLabel = ref('');
const deliveredFailure = ref(false);
const bindingChanged = ref(false);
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
    if (bindingChanged.value) submitError.value = '';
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
  submitError.value = '';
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
    delete pendingAttempts.value[versionId];
    if (result.data.data.state === 'not_delivered') {
      deliveredFailure.value = true;
      submitError.value = t('vpn.grant.errors.notDeliveredPrefix', {
        reason: subscriptionFailureText(result.data.data.failureCode),
      });
      return;
    }
    ElMessage.success(t('vpn.grant.success'));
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
      bindingChanged.value = matchesVpnBackendMessage(error.message, 'noValidBinding', 'includes');
      submitError.value = error.code === 48304 ? getGrantPausedMessage() : error.message;
      if (replaying && !bindingChanged.value) void loadPanels();
    } else {
      pendingAttempts.value[versionId] = attempt;
      submitError.value =
        error instanceof BladeBusinessError
          ? `${error.message} ${t('vpn.grant.errors.unknownResult')}`
          : t('vpn.grant.errors.unknownResult');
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
  deliveredFailure.value = false;
  submitError.value = '';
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
    if (pending.value) submitError.value = t('vpn.grant.errors.unknownResult');
    else void loadPanels();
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

.grant-request {
  overflow-wrap: anywhere;
}
</style>
