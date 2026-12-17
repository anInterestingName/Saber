<template>
  <page-container
    layout="workspace"
    :title="t('system.client.title')"
    :description="t('system.client.description')"
    :show-breadcrumb="false"
  >
    <search-panel
      :model="queryForm"
      :loading="loading"
      @search="search(queryForm)"
      @reset="resetQuery"
    >
      <el-col :xs="24" :sm="12">
        <el-form-item :label="t('system.client.clientId')">
          <el-input v-model="queryForm.clientId" clearable />
        </el-form-item>
      </el-col>
    </search-panel>

    <list-panel :failed="listFailed" :loading="loading" @retry="refresh">
      <template v-if="permission.add.value" #actions>
        <el-button type="primary" :icon="Plus" @click="openCreate">
          {{ t('system.client.addClient') }}
        </el-button>
      </template>
      <template #tools>
        <el-tooltip :content="t('common.refresh')" placement="top">
          <el-button
            circle
            :icon="Refresh"
            :loading="loading"
            :aria-label="t('common.refresh')"
            @click="refresh"
          />
        </el-tooltip>
      </template>

      <inline-hint class="client-scope-notice" :text="t('system.client.scopeNotice')" />

      <el-table v-loading="loading" :data="data" row-key="id">
        <el-table-column :label="t('system.client.clientId')" min-width="210">
          <template #default="{ row }">
            <copy-chip :value="row.clientId" :label="t('system.client.clientId')" plain mono />
          </template>
        </el-table-column>
        <el-table-column
          prop="name"
          :label="t('system.client.name')"
          min-width="150"
          show-overflow-tooltip
        >
          <template #default="{ row }">
            <button
              type="button"
              class="saber-table-link"
              @click="openDetail(row as ClientRecord)"
            >
              {{ row.name }}
            </button>
          </template>
        </el-table-column>
        <el-table-column :label="t('system.client.kind')" min-width="110">
          <template #default="{ row }">
            <status-tag
              :tone="row.kind === 'machine' ? 'info' : 'neutral'"
              :label="kindLabel(row.kind)"
            />
          </template>
        </el-table-column>
        <el-table-column :label="t('system.client.scopes')" min-width="160" show-overflow-tooltip>
          <template #default="{ row }">
            <span class="saber-mono">{{ row.scopes?.join(' ') || '—' }}</span>
          </template>
        </el-table-column>
        <el-table-column :label="t('system.client.state')" min-width="120">
          <template #default="{ row }">
            <status-tag :tone="stateTone(row.state)" :label="stateLabel(row.state)" />
          </template>
        </el-table-column>
        <el-table-column :label="t('common.actions')" width="88" fixed="right" align="center">
          <template #default="{ row }">
            <row-actions
              :show-view="true"
              :show-edit="permission.edit.value && row.state === 'ready'"
              :show-delete="permission.delete.value && row.state === 'ready'"
              :actions="getRowCustomActions(row as ClientRecord)"
              :disabled="busy"
              @view="openDetail(row as ClientRecord)"
              @edit="openDetail(row as ClientRecord, true)"
              @delete="runAction(row as ClientRecord, 'delete')"
              @action="key => handleRowAction(key, row as ClientRecord)"
            />
          </template>
        </el-table-column>
      </el-table>

      <template #footer>
        <list-pagination
          v-model:current-page="page.currentPage"
          v-model:page-size="page.pageSize"
          :total="page.total"
          :disabled="loading || busy"
          @change="changePagination"
        />
      </template>
    </list-panel>

    <form-dialog
      v-model="visible"
      :mode="mode"
      :entity-name="t('system.client.entityName')"
      :subtitle="
        mode === 'view'
          ? t('system.client.viewSubtitle')
          : mode === 'edit'
            ? t('system.client.editSubtitle')
            : undefined
      "
      :submitting="busy"
      :loading="detailLoading"
      :failed="detailFailed"
      :dirty="isDirty"
      :can-edit="permission.edit.value && !pending && viewedClientState === 'ready'"
      size="md"
      @edit="handleViewEdit"
      @confirm="save"
      @cancel="clearDialog"
      @close="clearDialog"
      @retry="retryDetail"
    >
      <template #failed="{ retry }">
        <el-result
          status="error"
          :title="t('system.client.loadFailed')"
          :sub-title="t('system.common.loadFailedHint')"
        >
          <template #extra>
            <el-button type="primary" :disabled="detailLoading" @click="retry">
              {{ t('common.reload') }}
            </el-button>
          </template>
        </el-result>
      </template>

      <template v-if="mode === 'view'">
        <detail-section :title="t('system.common.basicInfo')" :columns="2">
          <field-value :label="t('system.client.name')" :value="form.name" />
          <field-value :label="t('system.client.kind')" :value="form.kind">
            <status-tag
              :tone="form.kind === 'machine' ? 'info' : 'neutral'"
              :label="kindLabel(form.kind)"
            />
          </field-value>
          <field-value
            :label="t('system.client.scopes')"
            :value="form.scopeText"
            mono
            copyable
            span="full"
          />
        </detail-section>

        <detail-section :title="t('system.client.tokenPolicySection')" :columns="2">
          <template v-if="form.kind === 'machine'">
            <field-value
              :label="t('system.client.audiences')"
              :value="form.audienceText"
              mono
              copyable
            />
            <field-value
              :label="t('system.client.allowedTenants')"
              :value="form.tenantText"
              mono
              copyable
            />
          </template>
          <template v-else>
            <field-value
              :label="t('system.client.redirectUris')"
              :value="form.redirectText"
              mono
              multiline
              copyable
              span="full"
            />
            <field-value :label="t('system.client.refreshEnabled')" :value="form.refreshEnabled">
              <status-tag
                :tone="form.refreshEnabled ? 'success' : 'neutral'"
                :label="form.refreshEnabled ? t('common.enabled') : t('common.disabled')"
              />
            </field-value>
            <field-value
              v-if="form.refreshEnabled"
              :label="t('system.client.refreshTokenSeconds')"
              :value="formatSecondsDisplay(form.refreshTokenSeconds)"
              mono
            />
          </template>
          <field-value
            :label="t('system.client.accessTokenSeconds')"
            :value="formatSecondsDisplay(form.accessTokenSeconds)"
            mono
          />
        </detail-section>
      </template>

      <template v-else>
        <el-alert
          v-if="pending"
          class="client-dialog-alert"
          :title="t('system.client.pendingAlert')"
          type="warning"
          :closable="false"
          show-icon
        />
        <el-form
          ref="formRef"
          :model="form"
          :rules="formRules"
          label-width="auto"
          :disabled="busy || detailLoading || detailFailed || !!pending"
          @submit.prevent
        >
          <form-section :title="t('system.common.basicInfo')" :columns="2">
            <el-form-item :label="t('system.client.name')" prop="name">
              <el-input v-model="form.name" maxlength="100" />
            </el-form-item>
            <el-form-item :label="t('system.client.kind')">
              <el-select v-model="form.kind" :disabled="mode !== 'add'" class="client-form-control">
                <el-option :label="t('system.client.kindMachine')" value="machine" />
                <el-option :label="t('system.client.kindWeb')" value="web" />
              </el-select>
            </el-form-item>
          </form-section>

          <form-section :divided="false" :columns="1">
            <el-form-item :label="t('system.client.scopes')" prop="scopeText">
              <el-input
                v-model="form.scopeText"
                :placeholder="t('system.client.scopesPlaceholder')"
              />
            </el-form-item>
          </form-section>

          <form-section :title="t('system.client.tokenPolicySection')" :columns="2">
            <template v-if="form.kind === 'machine'">
              <el-form-item :label="t('system.client.audiences')">
                <el-input
                  v-model="form.audienceText"
                  :placeholder="t('system.client.spaceSeparated')"
                />
              </el-form-item>
              <el-form-item :label="t('system.client.allowedTenants')">
                <el-input
                  v-model="form.tenantText"
                  :placeholder="t('system.client.spaceSeparated')"
                />
              </el-form-item>
            </template>

            <el-form-item :label="t('system.client.accessTokenSeconds')">
              <div class="client-duration-field">
                <el-input-number
                  v-model="form.accessTokenSeconds"
                  :min="0"
                  :max="86400"
                  :precision="0"
                  controls-position="right"
                />
                <span class="client-duration-field__hint saber-mono">
                  {{ formatSecondsHint(form.accessTokenSeconds) }}
                </span>
              </div>
            </el-form-item>

            <template v-if="form.kind === 'web'">
              <el-form-item :label="t('system.client.refreshEnabled')">
                <el-switch v-model="form.refreshEnabled" />
              </el-form-item>
              <el-form-item v-if="form.refreshEnabled" :label="t('system.client.refreshTokenSeconds')">
                <div class="client-duration-field">
                  <el-input-number
                    v-model="form.refreshTokenSeconds"
                    :min="0"
                    :max="31536000"
                    :precision="0"
                    controls-position="right"
                  />
                  <span class="client-duration-field__hint saber-mono">
                    {{ formatSecondsHint(form.refreshTokenSeconds) }}
                  </span>
                </div>
              </el-form-item>
            </template>
          </form-section>

          <form-section v-if="form.kind === 'web'" :divided="false" :columns="1">
            <el-form-item :label="t('system.client.redirectUris')">
              <el-input
                v-model="form.redirectText"
                type="textarea"
                :rows="3"
                :placeholder="t('system.client.redirectPlaceholder')"
              />
            </el-form-item>
          </form-section>
        </el-form>
      </template>
    </form-dialog>

    <app-dialog
      v-model="secretVisible"
      :title="t('system.client.secretDialogTitle')"
      size="sm"
      :close-on-click-modal="false"
      :close-on-press-escape="false"
      :show-close="false"
      @close="resetSecretDialog"
    >
      <div class="client-secret-dialog">
        <el-alert
          :title="t('system.client.secretAlert')"
          type="warning"
          :closable="false"
          show-icon
        />
        <el-input
          class="saber-mono"
          :model-value="secret"
          readonly
          type="textarea"
          :rows="3"
          :aria-label="t('system.client.secretAriaLabel')"
        />
        <el-checkbox v-model="secretAcknowledged">
          {{ t('system.client.secretConfirmCheckbox') }}
        </el-checkbox>
      </div>
      <template #footer>
        <el-button @click="copySecret">{{ t('system.client.copySecret') }}</el-button>
        <el-tooltip
          v-if="!secretAcknowledged"
          :content="t('system.client.secretCloseBlockedHint')"
          placement="top"
        >
          <span class="client-secret-dialog__tooltip-wrap">
            <el-button type="primary" disabled>{{ t('system.client.secretSavedBtn') }}</el-button>
          </span>
        </el-tooltip>
        <el-button v-else type="primary" @click="secretVisible = false">
          {{ t('system.client.secretSavedBtn') }}
        </el-button>
      </template>
    </app-dialog>
  </page-container>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Key, Plus, Refresh, RefreshLeft, Warning } from '@element-plus/icons-vue';
import { ElForm, type FormRules } from 'element-plus';
import { BladeBusinessError } from '@/axios';
import PageContainer from '@/components/page-container/main.vue';
import AppDialog from '@/components/app-dialog/main.vue';
import SearchPanel from '@/components/search-panel/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import FormDialog from '@/components/form-dialog/main.vue';
import FormSection from '@/components/form-section/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import CopyChip from '@/components/copy-chip/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import RowActions, { type RowActionItem } from '@/components/row-actions/main.vue';
import { usePagedList } from '@/composables/usePagedList';
import { useCrudPermission } from '@/composables/useCrudPermission';
import { useFormDirty } from '@/composables/useFormDirty';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import { hasActionPermission } from '@/utils/permission';
import { copyWithToast } from '@/utils/clipboard';
import { confirmAction, showSuccessMessage, showWarningMessage } from '@/utils/feedback';
import { useUserStore } from '@/store/user';
import {
  getList,
  getDetail,
  operateClient,
  type ClientRecord,
  type ClientOperation,
} from '@/api/system/client';
import type { CrudMode } from '@/types/crud';
import type { PaginationChange } from '@/types/list';
import type { StatusTone } from '@/types/primitives';

const { t } = useI18n();
const user = useUserStore();
const permission = useCrudPermission('client', {
  list: 'client:view',
  view: 'client:view',
  add: 'client:create',
  edit: 'client:edit',
  delete: 'client:delete',
});
const canRotate = computed(() =>
  hasActionPermission(user.permission, 'client:rotate', user.isAdmin)
);
const formRules = computed<FormRules>(() => ({
  name: [{ required: true, message: t('system.client.nameRequired'), trigger: 'blur' }],
  scopeText: [{ required: true, message: t('system.client.scopesRequired'), trigger: 'blur' }],
}));
const queryForm = ref({ clientId: '' });
const {
  data,
  page,
  loading,
  failed: listFailed,
  search,
  reset,
  refresh,
  load,
  changePage,
  changeSize,
} = usePagedList({
  fetcher: getList,
  resolveResponse: r => r.data.data,
  createInitialQuery: () => ({ clientId: '' }),
});
const resetQuery = () => {
  queryForm.value = { clientId: '' };
  void reset();
};
const changePagination = (p: PaginationChange) =>
  p.pageSize !== page.value.pageSize ? changeSize(p.pageSize) : changePage(p.currentPage);

const visible = ref(false);
const mode = ref<CrudMode>('add');
const busy = ref(false);
const activeClientId = ref('');
const viewedClientState = ref('');
const formRef = ref<InstanceType<typeof ElForm>>();

const initialForm = () => ({
  id: '',
  revision: 0,
  name: '',
  kind: 'machine' as 'machine' | 'web',
  scopeText: '',
  redirectText: '',
  refreshEnabled: false,
  audienceText: '',
  tenantText: '',
  accessTokenSeconds: 0,
  refreshTokenSeconds: 0,
  hadTokenPolicy: false,
});
const form = ref(initialForm());
const secret = ref('');
const secretVisible = ref(false);
const secretAcknowledged = ref(false);
const pending = ref<ClientOperation>();

const detail = useRemoteDetail<ClientRecord, string>(async id => {
  const response = await getDetail(id);
  return response.data.data;
});
const { loading: detailLoading, failed: detailFailed } = detail;

const { dirty: isDirty, markClean } = useFormDirty(form, {
  enabled: () => visible.value && mode.value !== 'view' && !detailLoading.value && !detailFailed.value,
});

const kindLabel = (kind?: string) =>
  kind === 'machine' ? t('system.client.kindMachineShort') : t('system.client.kindWebShort');

const stateTone = (state?: string): StatusTone => {
  if (state === 'ready') return 'success';
  if (state === 'pending') return 'warning';
  if (state === 'failed') return 'danger';
  return 'neutral';
};

const stateLabel = (state?: string) => {
  if (state === 'ready') return t('system.client.stateReady');
  if (state === 'pending') return t('system.client.statePending');
  if (state === 'failed') return t('system.client.stateFailed');
  return state || '—';
};

const formatDurationText = (seconds: number) => {
  if (seconds >= 86400) {
    const days = Number((seconds / 86400).toFixed(1));
    return t('system.client.durationDaysUnit', { n: days });
  }
  if (seconds >= 3600) {
    const hours = Number((seconds / 3600).toFixed(1));
    return t('system.client.durationHoursUnit', { n: hours });
  }
  if (seconds >= 60) {
    const minutes = Number((seconds / 60).toFixed(1));
    return t('system.client.durationMinutesUnit', { n: minutes });
  }
  return t('system.client.durationSecondsUnit', { n: seconds });
};

const formatSecondsHint = (seconds?: number) => {
  const value = Number(seconds ?? 0);
  if (value <= 0) return t('system.client.durationUnlimited');
  return t('system.client.durationHint', { text: formatDurationText(value) });
};

const formatSecondsDisplay = (seconds?: number) => {
  const value = Number(seconds ?? 0);
  if (value <= 0) return `0 (${t('system.client.durationUnlimited')})`;
  return `${value}s (${formatDurationText(value)})`;
};

const clearDialog = () => {
  detail.clear();
  activeClientId.value = '';
  viewedClientState.value = '';
  const initial = initialForm();
  form.value = initial;
  markClean(initial);
  pending.value = undefined;
  formRef.value?.clearValidate();
};

const applyClientRecord = (c: ClientRecord) => {
  viewedClientState.value = c.state;
  const loaded = {
    id: c.id,
    revision: c.revision,
    name: c.name,
    kind: c.kind,
    scopeText: c.scopes?.join(' ') || '',
    redirectText: c.redirectUris?.join('\n') || '',
    refreshEnabled: c.refreshEnabled,
    audienceText: c.tokenPolicy?.audiences?.join(' ') || '',
    tenantText: c.tokenPolicy?.tenantIds?.join(' ') || '',
    accessTokenSeconds: c.tokenPolicy?.accessTokenSeconds ?? 0,
    refreshTokenSeconds: c.tokenPolicy?.refreshTokenSeconds ?? 0,
    hadTokenPolicy: !!c.tokenPolicy,
  };
  form.value = loaded;
  markClean(loaded);
};

const loadClientDetail = async (id: string) => {
  const tenant = user.tenantId;
  const record = await detail.load(id);
  if (!record || !visible.value || tenant !== user.tenantId) return;
  applyClientRecord(record);
  await nextTick();
  formRef.value?.clearValidate();
};

const retryDetail = () => {
  if (activeClientId.value) void loadClientDetail(activeClientId.value);
};

const openCreate = () => {
  if (busy.value || !permission.add.value) return;
  clearDialog();
  mode.value = 'add';
  visible.value = true;
  nextTick(() => formRef.value?.clearValidate());
};

const openDetail = async (row: ClientRecord, edit = false) => {
  if (busy.value || (edit && !permission.edit.value)) return;
  clearDialog();
  activeClientId.value = row.id;
  mode.value = edit ? 'edit' : 'view';
  visible.value = true;
  await loadClientDetail(row.id);
};

const handleViewEdit = async () => {
  if (!permission.edit.value || !activeClientId.value || pending.value) return;
  await loadClientDetail(activeClientId.value);
  if (detailFailed.value || !visible.value) return;
  mode.value = 'edit';
  markClean(form.value);
  nextTick(() => formRef.value?.clearValidate());
};

const execute = async (op: ClientOperation) => {
  if (busy.value) return;
  busy.value = true;
  const tenant = user.tenantId;
  try {
    const r = await operateClient(op);
    if (tenant !== user.tenantId) return;
    if (r.data.data.secret) {
      secret.value = r.data.data.secret;
      secretAcknowledged.value = false;
      secretVisible.value = true;
    }
    pending.value = undefined;
    markClean(form.value);
    visible.value = false;
    showSuccessMessage(
      r.data.data.replayed
        ? t('system.client.replayedSuccess')
        : t('system.client.actionCompleted')
    );
    await refresh();
  } catch (error) {
    if (
      tenant === user.tenantId &&
      error instanceof BladeBusinessError &&
      [400, 403].includes(error.code)
    ) {
      pending.value = undefined;
    }
    await refresh();
  } finally {
    busy.value = false;
  }
};

const splitValues = (value: string) => Array.from(new Set(value.trim().split(/\s+/).filter(Boolean)));
const save = async () => {
  if (
    busy.value ||
    detailLoading.value ||
    detailFailed.value ||
    !(mode.value === 'add' ? permission.add.value : permission.edit.value)
  ) {
    return;
  }
  if (!(await formRef.value?.validate().catch(() => false))) return;
  if (!pending.value) {
    const isMachine = form.value.kind === 'machine';
    const audiences = isMachine ? splitValues(form.value.audienceText) : [];
    const tenantIds = isMachine ? splitValues(form.value.tenantText) : [];
    if (Boolean(audiences.length) !== Boolean(tenantIds.length)) {
      showWarningMessage(t('system.client.machinePolicyRequired'));
      return;
    }
    const accessTokenSeconds = form.value.accessTokenSeconds ?? 0;
    const refreshTokenSeconds =
      !isMachine && form.value.refreshEnabled ? form.value.refreshTokenSeconds ?? 0 : 0;
    const tokenPolicy =
      form.value.hadTokenPolicy || audiences.length || accessTokenSeconds || refreshTokenSeconds
        ? { audiences, tenantIds, accessTokenSeconds, refreshTokenSeconds }
        : undefined;
    pending.value = {
      action: mode.value === 'add' ? 'create' : 'edit',
      operationKey: crypto.randomUUID(),
      id: form.value.id || undefined,
      revision: form.value.revision,
      name: form.value.name,
      kind: form.value.kind,
      scopes: form.value.scopeText.trim().split(/\s+/),
      redirectUris:
        form.value.kind === 'web'
          ? form.value.redirectText
              .split(/\r?\n/)
              .map(v => v.trim())
              .filter(Boolean)
          : [],
      refreshEnabled: form.value.kind === 'web' && form.value.refreshEnabled,
      tokenPolicy,
    };
  }
  await execute(pending.value);
};

const runAction = async (row: ClientRecord, action: 'rotate' | 'revoke' | 'delete') => {
  if (busy.value || !(action === 'delete' ? permission.delete.value : canRotate.value)) return;
  const confirmed = await confirmAction({
    title:
      action === 'delete'
        ? t('system.client.deleteConfirmTitle')
        : action === 'rotate'
          ? t('system.client.rotateConfirmTitle')
          : t('system.client.revokeConfirmTitle'),
    message:
      action === 'delete'
        ? t('system.client.confirmDeleteMsg')
        : action === 'rotate'
          ? t('system.client.confirmRotateMsg')
          : t('system.client.confirmRevokeMsg'),
    type: 'warning',
    danger: true,
    confirmText:
      action === 'delete'
        ? t('common.delete')
        : action === 'rotate'
          ? t('system.client.rotateSecret')
          : t('system.client.revokeToken'),
  });
  if (!confirmed) return;
  await execute({ action, operationKey: crypto.randomUUID(), id: row.id, revision: row.revision });
};

const recover = async (row: ClientRecord) => {
  if (busy.value) return;
  try {
    const r = await getDetail(row.id);
    const op = r.data.data.recoveryRequest;
    if (!op) {
      await refresh();
      return;
    }
    const confirmed = await confirmAction({
      title: t('system.client.recoverTitle'),
      message: t('system.client.recoverMsg', { action: op.action }),
      type: 'warning',
      confirmText: t('system.client.recoverRetry'),
    });
    if (!confirmed) return;
    await execute(op);
  } catch {
    /* 统一错误和取消由各自入口处理 */
  }
};

const getRowCustomActions = (row: ClientRecord): RowActionItem[] => {
  const actions: RowActionItem[] = [];
  if (row.state === 'ready' && canRotate.value) {
    actions.push({
      key: 'rotate',
      label: t('system.client.rotateSecret'),
      icon: Key,
    });
    actions.push({
      key: 'revoke',
      label: t('system.client.revokeToken'),
      icon: Warning,
    });
  }
  if (row.state === 'pending' || row.state === 'failed') {
    actions.push({
      key: 'recover',
      label: t('system.client.recoverRetry'),
      icon: RefreshLeft,
    });
  }
  return actions;
};

const handleRowAction = (key: string, row: ClientRecord) => {
  if (key === 'rotate' || key === 'revoke') void runAction(row, key);
  else if (key === 'recover') void recover(row);
};

const copySecret = async () => {
  if (!secret.value) return;
  const ok = await copyWithToast(secret.value, t('system.client.secretCopied'));
  if (ok) secretAcknowledged.value = true;
};

const resetSecretDialog = () => {
  secret.value = '';
  secretAcknowledged.value = false;
};

watch(
  () => user.tenantId,
  () => {
    visible.value = false;
    secretVisible.value = false;
    resetSecretDialog();
    clearDialog();
    void reset();
  }
);
onMounted(() => void load());
onBeforeUnmount(() => {
  resetSecretDialog();
  clearDialog();
});
</script>

<style scoped lang="scss">
.client-scope-notice {
  display: flex;
  margin-bottom: var(--saber-space-4);
}

.client-dialog-alert {
  margin-bottom: var(--saber-space-4);
}

.client-form-control {
  width: 100%;
}

.client-duration-field {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  width: 100%;

  :deep(.el-input-number) {
    width: 100%;
  }
}

.client-duration-field__hint {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
}

.client-secret-dialog {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
}

.client-secret-dialog__tooltip-wrap {
  display: inline-flex;
}
</style>
