<template>
  <el-result v-if="!canView" icon="warning" :title="t('vpn.panelBindings.viewDenied')" />
  <list-panel v-else :title="t('vpn.panelBindings.title')" compact>
    <template #actions>
      <el-form :inline="true" class="binding-filter" @submit.prevent="loadTenant">
        <el-form-item :label="t('vpn.panelBindings.targetTenantLabel')">
          <vpn-option-select
            v-model="tenantChoice"
            source="panel-tenants"
            :disabled="submitting"
            class="binding-select"
            @change="loadTenant"
          />
        </el-form-item>
        <el-form-item>
          <el-button native-type="submit" :disabled="submitting || !validTenant" :loading="loading">
            {{ t('common.query') }}
          </el-button>
        </el-form-item>
      </el-form>
    </template>
    <div ref="container" class="binding-content">
      <p class="binding-note">
        {{ t('vpn.panelBindings.currentPanelNote', { panel: panelName || panelId }) }}
      </p>
      <el-alert
        v-if="!canEdit"
        type="info"
        :title="t('vpn.panelBindings.readOnlyAlert')"
        :closable="false"
      />
      <el-alert
        v-if="panelEnabled === false"
        type="info"
        :title="t('vpn.panelBindings.panelDisabledAlert')"
        :closable="false"
      />
      <el-form
        v-if="canEdit && chosenTenant"
        :inline="true"
        class="binding-filter"
        @submit.prevent="enableSelected"
      >
        <el-form-item :label="t('vpn.panelBindings.planLabel')">
          <el-select
            v-model="selectedPlan"
            clearable
            filterable
            class="binding-select"
            :loading="plansLoading"
            :disabled="submitting || panelEnabled === false || plansFailed || plansLoading"
            :placeholder="t('vpn.panelBindings.selectPlanPlaceholder')"
            :no-data-text="t('vpn.panelBindings.noBindablePlans')"
          >
            <el-option
              v-for="plan in planOptions"
              :key="plan.id"
              :value="plan.id"
              :label="
                t('vpn.common.labelWithCode', {
                  label: (plan.published ?? plan.draft)?.name ?? plan.code,
                  code: plan.code,
                })
              "
            />
          </el-select>
        </el-form-item>
        <el-form-item>
          <el-button
            type="primary"
            native-type="submit"
            :loading="submitting && action === 'add'"
            :disabled="
              !selectedPlan || plansLoading || plansFailed || panelEnabled === false || submitting
            "
          >
            {{ t('vpn.panelBindings.bindPlanButton') }}
          </el-button>
        </el-form-item>
      </el-form>
      <el-alert
        v-if="plansFailed"
        type="warning"
        :title="t('vpn.panelBindings.plansLoadFailed')"
        :closable="false"
      >
        <el-button link type="primary" @click="loadPlans">
          {{ t('vpn.panelBindings.retryPlans') }}
        </el-button>
      </el-alert>
      <el-alert
        v-if="listFailed"
        type="warning"
        :title="t('vpn.panelBindings.bindingsLoadFailed')"
        :closable="false"
      >
        <el-button link type="primary" :disabled="submitting" @click="bindings.refresh()">
          {{ t('vpn.panelBindings.retryBindings') }}
        </el-button>
      </el-alert>
      <el-alert v-if="writeError" type="warning" :title="writeError" :closable="false" />
      <el-table v-loading="loading" :data="rows" row-key="planId" :empty-text="emptyText">
        <el-table-column :label="t('vpn.panelBindings.planCol')" min-width="160" show-overflow-tooltip>
          <template #default="{ row }">
            <strong>{{ row.planName || row.planCode }}</strong>
            <div class="binding-note">{{ row.planCode }}</div>
              <div v-if="compactRows" class="binding-statuses">
                <span>{{
                  t('vpn.panelBindings.planStatePrefix', {
                    state: t(`vpn.plan.states.${row.planState}`),
                  })
                }}</span>
                <vpn-status-tag
                  :type="row.enabled ? 'success' : 'info'"
                  :label="
                    row.enabled
                      ? t('vpn.panelBindings.bindingEnabledTag')
                      : t('vpn.panelBindings.bindingDisabledTag')
                  "
                />
                <vpn-status-tag
                  v-if="row.defaultForNew"
                  type="primary"
                  :label="t('vpn.panelBindings.defaultForNewTag')"
                />
              </div>
            </template>
          </el-table-column>
          <el-table-column
            v-if="!compactRows"
            :label="t('vpn.panelBindings.planStateCol')"
            min-width="110"
          >
            <template #default="{ row }">{{ t(`vpn.plan.states.${row.planState}`) }}</template>
          </el-table-column>
          <el-table-column
            v-if="!compactRows"
            :label="t('vpn.panelBindings.bindingStateCol')"
            min-width="110"
          >
            <template #default="{ row }">
              <vpn-status-tag
                :type="row.enabled ? 'success' : 'info'"
                :label="row.enabled ? t('common.enabled') : t('common.disabled')"
              />
            </template>
          </el-table-column>
          <el-table-column
            v-if="!compactRows"
            :label="t('vpn.panelBindings.defaultForNewCol')"
            min-width="155"
          >
            <template #default="{ row }">
              <vpn-status-tag
                v-if="row.defaultForNew"
                type="primary"
                :label="t('vpn.panelBindings.defaultForNewTag')"
              />
              <span v-else>—</span>
            </template>
          </el-table-column>
          <el-table-column
            v-if="canEdit"
            :label="t('common.actions')"
            fixed="right"
            align="center"
            :width="compactRows ? 130 : 210"
          >
            <template #default="{ row }">
              <row-actions
                :actions="bindingActionItems(row as BindingRow)"
                :max-inline="2"
                @action="key => handleBindingAction(key, (row as BindingRow).planId)"
              />
            </template>
          </el-table-column>
      </el-table>
    </div>
    <template v-if="chosenTenant && page.total > 0" #footer>
      <list-pagination
        v-model:current-page="page.currentPage"
        v-model:page-size="page.pageSize"
        :page-sizes="[10, 20, 50]"
        :total="page.total"
        :disabled="submitting"
        @change="bindings.load"
      />
    </template>
  </list-panel>
</template>

<script setup lang="ts">
import { computed, onScopeDispose, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ElMessage, ElMessageBox } from 'element-plus';
import { BladeBusinessError } from '@/axios';
import {
  listPanelPlanBindings,
  listPanelBindablePlans,
  updatePanelPlanBinding,
} from '@/api/vpn/panelPlans';
import type { VpnPlan } from '@/api/vpn/plans';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import RowActions from '@/components/row-actions/main.vue';
import { usePagedList } from '@/composables/usePagedList';
import { useRemoteOptions } from '@/composables/useRemoteOptions';
import { useUserStore } from '@/store/user';
import VpnStatusTag from './components/vpn-status-tag.vue';
import { useVpnListWidth } from './useVpnListWidth';
import VpnOptionSelect from './vpn-option-select.vue';

const props = defineProps<{ panelId: string; panelName?: string; panelEnabled?: boolean }>();
const { t } = useI18n();
const { container, width } = useVpnListWidth();
const compactRows = computed(() => width.value > 0 && width.value < 625);
const user = useUserStore();
const canView = computed(() => user.permission['vpn:panel:plan-view'] === true);
const canEdit = computed(() => user.permission['vpn:panel:plan-edit'] === true);
const tenantChoice = ref('');
const chosenTenant = ref('');
const selectedPlan = ref('');
const changingPlan = ref('');
const action = ref<'add' | 'default' | 'toggle'>();
const submitting = ref(false);
const writeError = ref('');
const validTenant = computed(() => /^[A-Za-z0-9_-]{1,12}$/.test(tenantChoice.value));
const listFailed = ref(false);
const emptyText = computed(() => {
  if (!chosenTenant.value) return t('vpn.panelBindings.emptySelectTenant');
  return listFailed.value
    ? t('vpn.panelBindings.emptyBindingsUnavailable')
    : t('vpn.panelBindings.emptyNoBindings');
});
let write: AbortController | undefined;
let read: AbortController | undefined;
let planRead: AbortController | undefined;

const plans = useRemoteOptions(async (panelId: string, tenantId: string) => {
  planRead?.abort();
  const controller = new AbortController();
  planRead = controller;
  const result: VpnPlan[] = [];
  let current = 1;
  while (true) {
    const { data } = (
      await listPanelBindablePlans(current, 50, { panelId, tenantId }, controller.signal)
    ).data;
    result.push(...data.records);
    if (!data.records.length || result.length >= data.total) return result;
    current++;
  }
});
const { options: planOptions, loading: plansLoading, failed: plansFailed } = plans;
const bindings = usePagedList({
  createInitialQuery: () => ({ panelId: '', tenantId: '' }),
  fetcher: async (current, size, query) => {
    read?.abort();
    listFailed.value = false;
    if (!query.panelId || !query.tenantId || !canView.value) return { records: [], total: 0 };
    const controller = new AbortController();
    read = controller;
    try {
      return (await listPanelPlanBindings(current, size, query, controller.signal)).data.data;
    } catch (error) {
      if (!controller.signal.aborted) listFailed.value = true;
      throw error;
    }
  },
  resolveResponse: result => result,
});
const { data: rows, page, loading } = bindings;

const loadPlans = () => {
  if (canView.value && canEdit.value && chosenTenant.value && props.panelEnabled !== false)
    void plans.load(props.panelId, chosenTenant.value);
};

const loadTenant = () => {
  if (!canView.value || submitting.value) return;
  chosenTenant.value = validTenant.value ? tenantChoice.value : '';
  selectedPlan.value = '';
  writeError.value = '';
  rows.value = [];
  page.value.total = 0;
  planRead?.abort();
  plans.clear();
  if (!chosenTenant.value) {
    void bindings.reset();
    return;
  }
  void bindings.search({ panelId: props.panelId, tenantId: chosenTenant.value });
  loadPlans();
};

const setBinding = async (
  nextAction: NonNullable<typeof action.value>,
  planId: string,
  enabled: boolean,
  defaultForNew?: boolean
) => {
  if (
    !canView.value ||
    !canEdit.value ||
    !chosenTenant.value ||
    submitting.value ||
    (enabled && props.panelEnabled === false)
  )
    return;
  const controller = new AbortController();
  write = controller;
  submitting.value = true;
  writeError.value = '';
  changingPlan.value = planId;
  action.value = nextAction;
  try {
    const { data } = await updatePanelPlanBinding(
      {
        panelId: props.panelId,
        tenantId: chosenTenant.value,
        planId,
        enabled,
        defaultForNew,
      },
      controller.signal
    );
    if (write !== controller) return;
    rows.value = rows.value.map(row => (row.planId === planId ? data.data : row));
    if (nextAction === 'add') selectedPlan.value = '';
    if (defaultForNew === undefined) {
      ElMessage.success(
        enabled
          ? t('vpn.panelBindings.bindingEnabledSuccess')
          : t('vpn.panelBindings.bindingDisabledSuccess')
      );
    } else {
      ElMessage.success(
        defaultForNew
          ? t('vpn.panelBindings.setDefaultSuccess')
          : t('vpn.panelBindings.unsetDefaultSuccess')
      );
    }
    await bindings.refresh();
  } catch (error) {
    if (write === controller)
      writeError.value =
        error instanceof BladeBusinessError ? error.message : t('vpn.panelBindings.saveFailed');
  } finally {
    if (write === controller) {
      write = undefined;
      submitting.value = false;
      changingPlan.value = '';
      action.value = undefined;
    }
  }
};

const enableSelected = () => {
  if (!plansFailed.value && planOptions.value.some(plan => plan.id === selectedPlan.value)) {
    void setBinding('add', selectedPlan.value, true);
  }
};

type BindingRow = {
  planId: string;
  planState: string;
  enabled: boolean;
  defaultForNew: boolean;
};

const bindingActionItems = (row: BindingRow) => {
  const items: Array<{
    key: string;
    label: string;
    danger?: boolean;
    disabled?: boolean;
    loading?: boolean;
  }> = [];
  if (row.enabled && row.planState !== 'retired') {
    items.push({
      key: 'default',
      label: row.defaultForNew
        ? t('vpn.panelBindings.unsetDefault')
        : t('vpn.panelBindings.setDefault'),
      loading: changingPlan.value === row.planId && action.value === 'default',
      disabled: submitting.value || props.panelEnabled === false || loading.value,
    });
  }
  items.push({
    key: 'toggle',
    label: row.enabled ? t('common.disabled') : t('vpn.panelBindings.reEnable'),
    danger: row.enabled,
    loading: changingPlan.value === row.planId && action.value === 'toggle',
    disabled:
      submitting.value ||
      loading.value ||
      (!row.enabled && (row.planState === 'retired' || props.panelEnabled === false)),
  });
  return items;
};

const handleBindingAction = (key: string, planId: string) => {
  if (key === 'default') toggleDefault(planId);
  else if (key === 'toggle') void toggleBinding(planId);
};

const toggleDefault = (planId: string) => {
  const row = rows.value.find(binding => binding.planId === planId);
  if (
    !row?.enabled ||
    row.planState === 'retired' ||
    row.panelId !== props.panelId ||
    row.tenantId !== chosenTenant.value ||
    loading.value
  )
    return;
  void setBinding('default', row.planId, true, !row.defaultForNew);
};

const toggleBinding = async (planId: string) => {
  const row = rows.value.find(binding => binding.planId === planId);
  if (!row) return;
  if (!canEdit.value || submitting.value || loading.value) return;
  if (!row.enabled && row.planState === 'retired') return;
  if (row.enabled) {
    try {
      const baseMessage = t('vpn.panelBindings.disableConfirmMessage', {
        tenantId: row.tenantId,
        plan: row.planName || row.planCode,
        panel: props.panelName || props.panelId,
      });
      await ElMessageBox.confirm(
        row.defaultForNew
          ? `${baseMessage} ${t('vpn.panelBindings.disableConfirmDefaultExtra')}`
          : baseMessage,
        t('vpn.panelBindings.disableConfirmTitle'),
        {
          type: 'warning',
          confirmButtonText: t('vpn.panelBindings.disableConfirmButton'),
          confirmButtonType: 'danger',
          autofocus: false,
        }
      );
    } catch {
      return;
    }
  }
  if (
    row.panelId === props.panelId &&
    row.tenantId === chosenTenant.value &&
    rows.value.includes(row)
  ) {
    void setBinding('toggle', row.planId, !row.enabled);
  }
};

const clearWrite = () => {
  write?.abort();
  write = undefined;
  submitting.value = false;
  changingPlan.value = '';
  writeError.value = '';
  action.value = undefined;
};

watch(
  [
    () => props.panelId,
    canView,
    canEdit,
    () => user.userInfo?.userId,
    () => user.userInfo?.tenantId,
    () => user.userInfo?.roleId,
  ],
  () => {
    clearWrite();
    planRead?.abort();
    plans.clear();
    rows.value = [];
    page.value.total = 0;
    chosenTenant.value = '';
    selectedPlan.value = '';
    tenantChoice.value = '';
    void bindings.reset();
  },
  { immediate: true, flush: 'sync' }
);
watch(
  () => props.panelEnabled,
  enabled => {
    if (enabled !== false && !planOptions.value.length) loadPlans();
  }
);
onScopeDispose(() => {
  clearWrite();
  read?.abort();
  planRead?.abort();
});
</script>

<style scoped>
.binding-content {
  display: grid;
  min-width: 0;
  gap: var(--saber-space-3);
}

.binding-note {
  margin: 0;
  color: var(--saber-text-secondary);
  overflow-wrap: anywhere;
}

.binding-actions,
.binding-statuses {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-1);
}

.binding-actions {
  justify-content: center;
}

.binding-actions .el-button {
  margin: 0;
}

.binding-statuses {
  align-items: center;
  margin-top: var(--saber-space-1);
}

.binding-filter {
  display: flex;
  flex-wrap: wrap;
  gap: 0 var(--saber-space-3);
}

.binding-filter .el-form-item {
  margin-right: 0;
  margin-bottom: 0;
}

.binding-select {
  width: min(14rem, calc(100vw - 8rem));
}

@media (max-width: 480px) {
  .binding-filter {
    gap: var(--saber-space-2);
  }
}
</style>
