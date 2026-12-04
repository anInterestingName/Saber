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
      <el-col :xs="24" :sm="12"
        ><el-form-item :label="t('system.client.clientId')"
          ><el-input v-model="queryForm.clientId" clearable /></el-form-item
      ></el-col>
    </search-panel>
    <list-panel :title="t('system.client.listTitle')">
      <template #actions
        ><el-button v-if="permission.add.value" type="primary" @click="openCreate">{{
          t('system.client.addClient')
        }}</el-button></template
      >
      <template #tools
        ><el-button :loading="loading" @click="refresh">{{ t('common.refresh') }}</el-button></template
      >
      <el-alert :title="t('system.client.scopeNotice')" type="info" :closable="false" />
      <el-table v-loading="loading" :data="data" row-key="id">
        <el-table-column prop="clientId" :label="t('system.client.clientId')" min-width="220" />
        <el-table-column prop="name" :label="t('system.client.name')" min-width="150" />
        <el-table-column prop="kind" :label="t('system.client.kind')" min-width="110" />
        <el-table-column :label="t('system.client.scopes')" min-width="160"
          ><template #default="{ row }">{{ row.scopes?.join(' ') }}</template></el-table-column
        >
        <el-table-column prop="state" :label="t('system.client.state')" min-width="120" />
        <el-table-column :label="t('common.actions')" width="340" fixed="right" align="center"
          ><template #default="{ row }">
            <el-button link @click="openDetail(row as ClientRecord)">{{
              t('system.client.details')
            }}</el-button>
            <el-button
              v-if="permission.edit.value && row.state === 'ready'"
              link
              @click="openDetail(row as ClientRecord, true)"
              >{{ t('common.edit') }}</el-button
            >
            <el-button
              v-if="canRotate && row.state === 'ready'"
              link
              @click="runAction(row as ClientRecord, 'rotate')"
              >{{ t('system.client.rotateSecret') }}</el-button
            >
            <el-button
              v-if="canRotate && row.state === 'ready'"
              link
              @click="runAction(row as ClientRecord, 'revoke')"
              >{{ t('system.client.revokeToken') }}</el-button
            >
            <el-button
              v-if="permission.delete.value && row.state === 'ready'"
              link
              type="danger"
              @click="runAction(row as ClientRecord, 'delete')"
              >{{ t('common.delete') }}</el-button
            >
            <el-button
              v-if="row.state === 'pending' || row.state === 'failed'"
              link
              :disabled="busy"
              @click="recover(row as ClientRecord)"
              >{{ t('system.client.recoverRetry') }}</el-button
            >
          </template></el-table-column
        >
      </el-table>
      <list-pagination
        :current-page="page.currentPage"
        :page-size="page.pageSize"
        :total="page.total"
        @change="changePagination"
      />
    </list-panel>
    <form-dialog
      v-model="visible"
      :mode="mode"
      :entity-name="t('system.client.entityName')"
      :submitting="busy"
      :loading="detailLoading"
      :failed="detailFailed"
      @confirm="save"
      @cancel="clearDialog"
    >
      <el-alert
        v-if="pending"
        :title="t('system.client.pendingAlert')"
        type="warning"
        :closable="false"
      />
      <el-form
        ref="formRef"
        :model="form"
        :rules="formRules"
        label-width="auto"
        :disabled="mode === 'view' || busy || detailLoading || detailFailed || !!pending"
        @submit.prevent
      >
        <el-form-item :label="t('system.client.name')" prop="name"
          ><el-input v-model="form.name" maxlength="100"
        /></el-form-item>
        <el-form-item :label="t('system.client.kind')"
          ><el-select v-model="form.kind" :disabled="mode !== 'add'"
            ><el-option :label="t('system.client.kindMachine')" value="machine" /><el-option
              :label="t('system.client.kindWeb')"
              value="web" /></el-select
        ></el-form-item>
        <el-form-item :label="t('system.client.scopes')" prop="scopeText"
          ><el-input
            v-model="form.scopeText"
            :placeholder="t('system.client.scopesPlaceholder')"
        /></el-form-item>
        <template v-if="form.kind === 'machine'">
          <el-form-item :label="t('system.client.audiences')">
            <el-input v-model="form.audienceText" :placeholder="t('system.client.spaceSeparated')" />
          </el-form-item>
          <el-form-item :label="t('system.client.allowedTenants')">
            <el-input v-model="form.tenantText" :placeholder="t('system.client.spaceSeparated')" />
          </el-form-item>
        </template>
        <el-form-item :label="t('system.client.accessTokenSeconds')">
          <el-input-number v-model="form.accessTokenSeconds" :min="0" :max="86400" :precision="0" />
        </el-form-item>
        <template v-if="form.kind === 'web'">
          <el-form-item :label="t('system.client.redirectUris')"
            ><el-input
              v-model="form.redirectText"
              type="textarea"
              :rows="3"
              :placeholder="t('system.client.redirectPlaceholder')"
          /></el-form-item>
          <el-form-item :label="t('system.client.refreshEnabled')"
            ><el-switch v-model="form.refreshEnabled"
          /></el-form-item>
          <el-form-item v-if="form.refreshEnabled" :label="t('system.client.refreshTokenSeconds')">
            <el-input-number v-model="form.refreshTokenSeconds" :min="0" :max="31536000" :precision="0" />
          </el-form-item>
        </template>
      </el-form>
    </form-dialog>
    <app-dialog
      v-model="secretVisible"
      :title="t('system.client.secretDialogTitle')"
      size="sm"
      :close-on-click-modal="false"
      @close="secret = ''"
    >
      <el-alert :title="t('system.client.secretAlert')" type="warning" :closable="false" />
      <el-input
        class="saber-mono"
        :model-value="secret"
        readonly
        type="textarea"
        :rows="3"
        :aria-label="t('system.client.secretAriaLabel')"
      />
      <template #footer="{ cancel }">
        <el-button @click="copySecret">{{ t('system.client.copySecret') }}</el-button>
        <el-button type="primary" @click="cancel">{{ t('system.client.secretSavedBtn') }}</el-button>
      </template>
    </app-dialog>
  </page-container>
</template>
<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ElForm, ElMessage, ElMessageBox, type FormRules } from 'element-plus';
import { BladeBusinessError } from '@/axios';
import PageContainer from '@/components/page-container/main.vue';
import AppDialog from '@/components/app-dialog/main.vue';
import SearchPanel from '@/components/search-panel/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import FormDialog from '@/components/form-dialog/main.vue';
import { usePagedList } from '@/composables/usePagedList';
import { useCrudPermission } from '@/composables/useCrudPermission';
import { hasActionPermission } from '@/utils/permission';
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
const { data, page, loading, search, reset, refresh, load, changePage, changeSize } = usePagedList({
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
const visible = ref(false),
  mode = ref<CrudMode>('add'),
  busy = ref(false),
  detailLoading = ref(false),
  detailFailed = ref(false);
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
const secret = ref(''),
  secretVisible = ref(false);
const pending = ref<ClientOperation>();
let detailSequence = 0;
const clearDialog = () => {
  ++detailSequence;
  detailLoading.value = false;
  form.value = initialForm();
  pending.value = undefined;
};
const openCreate = () => {
  if (busy.value || !permission.add.value) return;
  clearDialog();
  mode.value = 'add';
  detailFailed.value = false;
  visible.value = true;
};
const openDetail = async (row: ClientRecord, edit = false) => {
  if (busy.value || (edit && !permission.edit.value)) return;
  clearDialog();
  const sequence = ++detailSequence;
  const tenant = user.tenantId;
  mode.value = edit ? 'edit' : 'view';
  visible.value = true;
  detailLoading.value = true;
  detailFailed.value = false;
  try {
    const r = await getDetail(row.id);
    if (sequence !== detailSequence || tenant !== user.tenantId) return;
    const c = r.data.data;
    form.value = {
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
  } catch {
    if (sequence === detailSequence) detailFailed.value = true;
  } finally {
    if (sequence === detailSequence) detailLoading.value = false;
  }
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
      secretVisible.value = true;
    }
    pending.value = undefined;
    visible.value = false;
    ElMessage.success(
      r.data.data.replayed
        ? t('system.client.replayedSuccess')
        : t('system.client.actionCompleted')
    );
    await refresh();
  } catch (error) {
    if (tenant === user.tenantId && error instanceof BladeBusinessError && [400, 403].includes(error.code)) {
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
    detailFailed.value ||
    !(mode.value === 'add' ? permission.add.value : permission.edit.value)
  )
    return;
  if (!(await formRef.value?.validate().catch(() => false))) return;
  if (!pending.value) {
    const isMachine = form.value.kind === 'machine';
    const audiences = isMachine ? splitValues(form.value.audienceText) : [];
    const tenantIds = isMachine ? splitValues(form.value.tenantText) : [];
    if (Boolean(audiences.length) !== Boolean(tenantIds.length)) {
      ElMessage.warning(t('system.client.machinePolicyRequired'));
      return;
    }
    const accessTokenSeconds = form.value.accessTokenSeconds ?? 0;
    const refreshTokenSeconds = !isMachine && form.value.refreshEnabled ? form.value.refreshTokenSeconds ?? 0 : 0;
    const tokenPolicy = form.value.hadTokenPolicy || audiences.length || accessTokenSeconds || refreshTokenSeconds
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
  try {
    await ElMessageBox.confirm(
      action === 'delete'
        ? t('system.client.confirmDeleteMsg')
        : action === 'rotate'
        ? t('system.client.confirmRotateMsg')
        : t('system.client.confirmRevokeMsg'),
      t('system.client.confirmTitle'),
      { type: 'warning' }
    );
  } catch {
    return;
  }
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
    await ElMessageBox.confirm(
      t('system.client.recoverMsg', { action: op.action }),
      t('system.client.recoverTitle'),
      {
        type: 'warning',
      }
    );
    await execute(op);
  } catch {
    /* 统一错误和取消由各自入口处理 */
  }
};
const copySecret = async () => {
  if (!secret.value) return;
  try {
    await navigator.clipboard?.writeText(secret.value);
    ElMessage.success(t('system.client.secretCopied'));
  } catch {
    ElMessage.warning(t('system.client.copySecretManual'));
  }
};

watch(
  () => user.tenantId,
  () => {
    visible.value = false;
    secretVisible.value = false;
    secret.value = '';
    clearDialog();
    void reset();
  }
);
onMounted(() => void load());
onBeforeUnmount(() => {
  secret.value = '';
  pending.value = undefined;
  ++detailSequence;
});
</script>
