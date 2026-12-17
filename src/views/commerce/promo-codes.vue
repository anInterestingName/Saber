<template>
  <page-container
    layout="workspace"
    :title="t('commerce.promo.pageTitle')"
    :description="t('commerce.promo.pageDesc')"
    :show-breadcrumb="false"
  >
    <template v-if="canView && (!canEdit || switchSetting || switchError)" #status>
      <div class="promo-header-status">
        <el-tooltip v-if="!canEdit" :content="t('commerce.promo.readOnlyHint')" placement="top">
          <status-tag tone="neutral" :label="t('common.readOnly')" />
        </el-tooltip>
        <div v-if="switchSetting" class="promo-switch-summary">
          <span class="promo-switch-summary__item">
            <span
              class="promo-switch-summary__dot"
              :class="
                switchSetting.enabled
                  ? 'promo-switch-summary__dot--ok'
                  : 'promo-switch-summary__dot--off'
              "
              aria-hidden="true"
            />
            <span class="promo-switch-summary__label">
              {{
                t(
                  switchSetting.enabled
                    ? 'commerce.promo.switchEnabled'
                    : 'commerce.promo.switchDisabled'
                )
              }}
            </span>
          </span>
          <span class="promo-switch-summary__sep" aria-hidden="true">·</span>
          <span class="promo-switch-summary__version saber-mono">
            {{ t('commerce.promo.switchVersionBadge', { version: switchSetting.version }) }}
          </span>
          <el-switch
            :model-value="Boolean(switchSetting.enabled)"
            size="small"
            :loading="switchSubmitting"
            :disabled="!canEdit || switchLoading || switchSubmitting"
            :aria-label="t('commerce.promo.switchLabel')"
            @change="val => handleToggleMasterSwitch(Boolean(val))"
          />
        </div>
        <inline-hint
          v-if="switchError"
          tone="danger"
          compact
          :text="switchError"
          :action-text="t('commerce.promo.switchRefresh')"
          :action-loading="switchLoading"
          :action-disabled="switchSubmitting"
          @action="loadMasterSwitch('authoritative')"
        />
      </div>
    </template>

    <template v-if="canView" #actions>
      <el-button :icon="Refresh" :loading="loading || switchLoading" @click="handleRefreshAll">
        {{ t('common.refresh') }}
      </el-button>
      <el-button v-if="canEdit" type="primary" :icon="Plus" @click="openCreateCampaign">
        {{ t('commerce.promo.campaign.createAction') }}
      </el-button>
    </template>

    <el-result v-if="!canView" icon="warning" :title="t('commerce.promo.noPermission')" />

    <template v-else>
      <search-panel :model="filters" :loading="loading" @search="handleSearch" @reset="handleReset">
        <el-col :xs="24" :sm="12" :md="8">
          <el-form-item :label="t('commerce.promo.campaign.keywordLabel')" prop="keyword">
            <el-input
              v-model.trim="filters.keyword"
              maxlength="100"
              clearable
              :placeholder="t('commerce.promo.campaign.keywordPlaceholder')"
            />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12" :md="8">
          <el-form-item :label="t('commerce.promo.campaign.stateLabel')" prop="campaign_state">
            <el-select v-model="filters.campaign_state" clearable>
              <el-option :label="t('commerce.common.all')" value="" />
              <el-option
                v-for="item in campaignStateOptions"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12" :md="8">
          <el-form-item :label="t('commerce.promo.campaign.benefitTypeLabel')" prop="benefit_type">
            <el-select v-model="filters.benefit_type" clearable>
              <el-option :label="t('commerce.common.all')" value="" />
              <el-option
                v-for="item in benefitTypeOptions"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>
        </el-col>
      </search-panel>

      <list-panel title="" :failed="failed" :loading="loading" @retry="refreshCampaigns">
        <el-table v-loading="loading" :data="campaigns" row-key="id">
          <el-table-column :label="t('commerce.promo.campaign.nameColumn')" min-width="210">
            <template #default="{ row }">
              <div class="promo-cell">
                <span class="promo-cell__primary">
                  <button
                    type="button"
                    class="saber-table-link"
                    @click="handleRowAction(row as PromoCampaign, 'manage')"
                  >
                    {{ row.name }}
                  </button>
                </span>
                <div class="promo-cell__tags">
                  <status-tag
                    variant="category"
                    :label="promoPricingModeLabel(row.apply_pricing_mode)"
                  />
                  <status-tag
                    v-if="!row.allow_stack_tier_bonus"
                    variant="category"
                    :label="t('commerce.promo.campaign.tierBonusNoStackTag')"
                  />
                  <status-tag
                    v-if="!row.allow_epay"
                    variant="category"
                    :label="t('commerce.promo.campaign.epayDisabledTag')"
                  />
                </div>
              </div>
            </template>
          </el-table-column>

          <el-table-column
            :label="t('commerce.promo.campaign.benefitSummaryColumn')"
            min-width="220"
          >
            <template #default="{ row }">
              <div class="promo-cell">
                <span class="promo-cell__primary">
                  {{ formatPromoBenefitSummary(row as PromoCampaign) }}
                </span>
                <span class="promo-cell__secondary">
                  {{ promoBenefitTypeLabel(row.benefit_type) }}
                </span>
              </div>
            </template>
          </el-table-column>

          <el-table-column
            :label="t('commerce.promo.campaign.thresholdAndFloorColumn')"
            min-width="200"
          >
            <template #default="{ row }">
              <div class="promo-cell">
                <span class="promo-cell__primary">
                  {{ formatMinOrderThreshold(row.min_order_amount_fen) }}
                </span>
                <span class="promo-cell__secondary saber-mono">
                  {{ formatMinPayableSummary(row.min_payable_fen).label }}
                </span>
              </div>
            </template>
          </el-table-column>

          <el-table-column
            :label="t('commerce.promo.campaign.quotaProgressColumn')"
            min-width="210"
          >
            <template #default="{ row }">
              <div class="promo-cell">
                <span class="promo-cell__primary saber-mono">
                  {{ formatCampaignQuota(row as PromoCampaign) }}
                </span>
                <div v-if="row.late_committed_count > 0" class="promo-cell__tags">
                  <status-tag
                    tone="danger"
                    :label="
                      t('commerce.promo.campaign.lateCommittedBadge', {
                        count: row.late_committed_count,
                      })
                    "
                  />
                </div>
              </div>
            </template>
          </el-table-column>

          <el-table-column :label="t('commerce.promo.campaign.validWindowColumn')" min-width="190">
            <template #default="{ row }">
              <div class="promo-cell saber-mono">
                <span class="promo-cell__time">{{ formatDateTime(row.valid_from) }}</span>
                <span class="promo-cell__time">{{ formatDateTime(row.valid_to) }}</span>
              </div>
            </template>
          </el-table-column>

          <el-table-column :label="t('commerce.promo.campaign.stateColumn')" min-width="115">
            <template #default="{ row }">
              <status-tag
                :tone="resolveCampaignTone(row.campaign_state)"
                :label="promoCampaignStateMeta(row.campaign_state).label"
              />
            </template>
          </el-table-column>

          <el-table-column :label="t('common.actions')" width="96" fixed="right" align="center">
            <template #default="{ row }">
              <row-actions
                :actions="buildRowActions(row as PromoCampaign)"
                :disabled="Boolean(stateUpdatingId)"
                @action="key => handleRowAction(row as PromoCampaign, key)"
              />
            </template>
          </el-table-column>

          <template #empty>
            <el-empty :description="t('commerce.promo.campaign.emptyList')" />
          </template>
        </el-table>

        <template #footer>
          <list-pagination
            v-model:current-page="page.currentPage"
            v-model:page-size="page.pageSize"
            :total="page.total"
            :disabled="loading"
            @change="refreshCampaigns"
          />
        </template>
      </list-panel>
    </template>

    <promo-campaign-dialog
      ref="campaignDialogRef"
      @saved="handleCampaignSaved"
      @conflict="refreshCampaigns"
    />

    <promo-campaign-drawer ref="campaignDrawerRef" @updated="refreshCampaigns" />
  </page-container>
</template>

<script setup lang="ts">
import { computed, onScopeDispose, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Plus, Refresh } from '@element-plus/icons-vue';
import {
  PROMO_RECHARGE_ENABLED_KEY,
  listPromoCampaigns,
  promoSettings,
  setPromoCampaignState,
  type PromoBenefitType,
  type PromoCampaign,
  type PromoCampaignQuery,
  type PromoCampaignState,
  type PromoCampaignTargetState,
} from '@/api/commerce/promo';
import type { RuntimeSetting, SettingReadMode } from '@/api/runtimeSettings';
import { BladeBusinessError } from '@/axios';
import InlineHint from '@/components/inline-hint/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import PageContainer from '@/components/page-container/main.vue';
import RowActions from '@/components/row-actions/main.vue';
import SearchPanel from '@/components/search-panel/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { usePagedList } from '@/composables/usePagedList';
import { useUserStore } from '@/store/user';
import type { StatusTone } from '@/types/primitives';
import {
  confirmAction,
  showErrorMessage,
  showSuccessMessage,
  showWarningMessage,
} from '@/utils/feedback';
import { getAuthSession, isSessionCurrent } from '@/utils/session';
import { useCommerceAction, versionConflict } from './adminSupport';
import PromoCampaignDialog from './components/promo-campaign-dialog.vue';
import PromoCampaignDrawer from './components/promo-campaign-drawer.vue';
import {
  formatMinOrderThreshold,
  formatMinPayableSummary,
  formatPromoBenefitSummary,
  promoBenefitTypeLabel,
  promoCampaignStateMeta,
  promoPricingModeLabel,
} from './promoPresentation';
import { formatDateTime } from './selfServicePresentation';

interface SessionSnapshot {
  tenantId: string | undefined;
  userId: string | undefined;
  sessionGeneration: string | undefined;
  authGeneration: string | undefined;
}

interface ActionDescriptor {
  key: string;
  label: string;
  danger?: boolean;
  loading?: boolean;
}

const { t } = useI18n();
const user = useUserStore();
const canView = useCommerceAction('promo:view');
const canEdit = useCommerceAction('promo:edit');

const campaignDialogRef = ref<InstanceType<typeof PromoCampaignDialog>>();
const campaignDrawerRef = ref<InstanceType<typeof PromoCampaignDrawer>>();
const switchSetting = ref<RuntimeSetting | null>(null);
const switchLoading = ref(false);
const switchSubmitting = ref(false);
const switchError = ref('');
const stateUpdatingId = ref('');

let switchReadController: AbortController | undefined;
let switchWriteController: AbortController | undefined;

const captureSessionContext = (): SessionSnapshot => ({
  tenantId: user.tenantId,
  userId: user.userInfo?.userId,
  sessionGeneration: user.sessionGeneration,
  authGeneration: getAuthSession()?.generation,
});

const isSessionContextCurrent = (snapshot: SessionSnapshot) => {
  if (
    snapshot.tenantId !== user.tenantId ||
    snapshot.userId !== user.userInfo?.userId ||
    snapshot.sessionGeneration !== user.sessionGeneration
  ) {
    return false;
  }
  if (snapshot.authGeneration && !isSessionCurrent(snapshot.authGeneration)) {
    return false;
  }
  return true;
};

const createInitialQuery = (): Required<PromoCampaignQuery> => ({
  keyword: '',
  campaign_state: '',
  benefit_type: '',
});

const filters = ref<Required<PromoCampaignQuery>>(createInitialQuery());

const {
  data: campaigns,
  page,
  loading,
  failed,
  search: searchCampaigns,
  refresh: refreshCampaigns,
} = usePagedList({
  createInitialQuery,
  fetcher: (current, size, query) => listPromoCampaigns(current, size, query),
  resolveResponse: result => ({
    records: result.records ?? [],
    total: Number(result.total ?? 0),
    current: result.current,
    size: result.size,
  }),
});

const campaignStateOptions = computed<{ value: PromoCampaignState; label: string }[]>(() => [
  { value: 'DRAFT', label: promoCampaignStateMeta('DRAFT').label },
  { value: 'ACTIVE', label: promoCampaignStateMeta('ACTIVE').label },
  { value: 'PAUSED', label: promoCampaignStateMeta('PAUSED').label },
  { value: 'ENDED', label: promoCampaignStateMeta('ENDED').label },
]);

const benefitTypeOptions = computed<{ value: PromoBenefitType; label: string }[]>(() => [
  { value: 'CASH_OFF', label: promoBenefitTypeLabel('CASH_OFF') },
  { value: 'CASH_DISCOUNT', label: promoBenefitTypeLabel('CASH_DISCOUNT') },
  { value: 'BONUS_POINTS_FIXED', label: promoBenefitTypeLabel('BONUS_POINTS_FIXED') },
  { value: 'BONUS_POINTS_PCT', label: promoBenefitTypeLabel('BONUS_POINTS_PCT') },
]);

const abortSwitchControllers = () => {
  switchReadController?.abort();
  switchReadController = undefined;
  switchWriteController?.abort();
  switchWriteController = undefined;
};

const loadMasterSwitch = async (mode: SettingReadMode = 'cached') => {
  if (!canView.value) return;
  const sessionSnap = captureSessionContext();
  switchReadController?.abort();
  const controller = new AbortController();
  switchReadController = controller;
  switchLoading.value = true;
  switchError.value = '';
  try {
    const res = await promoSettings.list(mode, controller.signal);
    if (
      switchReadController !== controller ||
      controller.signal.aborted ||
      !isSessionContextCurrent(sessionSnap)
    ) {
      return;
    }
    const items = Array.isArray(res?.data?.data) ? res.data.data : [];
    const target = items.find(item => item.key === PROMO_RECHARGE_ENABLED_KEY) ?? null;
    switchSetting.value = target;
    if (!target) {
      switchError.value = t('commerce.promo.switchLoadFailed');
      showErrorMessage(switchError.value);
    }
  } catch (error) {
    if (
      switchReadController !== controller ||
      controller.signal.aborted ||
      !isSessionContextCurrent(sessionSnap)
    ) {
      return;
    }
    switchError.value =
      error instanceof BladeBusinessError ? error.message : t('commerce.promo.switchLoadFailed');
    showErrorMessage(switchError.value);
  } finally {
    if (switchReadController === controller) {
      switchReadController = undefined;
      switchLoading.value = false;
    }
  }
};

const resolveCampaignTone = (state?: PromoCampaignState): StatusTone => {
  const tagType = promoCampaignStateMeta(state).tagType;
  if (
    tagType === 'success' ||
    tagType === 'warning' ||
    tagType === 'danger' ||
    tagType === 'primary'
  ) {
    return tagType;
  }
  return 'neutral';
};

const handleToggleMasterSwitch = async (requestedEnabled?: boolean) => {
  const current = switchSetting.value;
  if (!canEdit.value || !current || switchLoading.value || switchSubmitting.value) return;
  const nextEnabled =
    typeof requestedEnabled === 'boolean' ? requestedEnabled : !current.enabled;
  if (nextEnabled === Boolean(current.enabled)) return;
  const sessionSnap = captureSessionContext();

  const accepted = await confirmAction({
    title: t('commerce.common.confirmAction'),
    message: t(
      nextEnabled ? 'commerce.promo.switchConfirmEnable' : 'commerce.promo.switchConfirmDisable'
    ),
    type: nextEnabled ? 'info' : 'warning',
    danger: !nextEnabled,
  });
  if (!accepted || !isSessionContextCurrent(sessionSnap)) return;

  switchWriteController?.abort();
  const controller = new AbortController();
  switchWriteController = controller;
  switchSubmitting.value = true;
  switchError.value = '';
  try {
    const res = await promoSettings.update(
      {
        key: PROMO_RECHARGE_ENABLED_KEY,
        enabled: nextEnabled,
        expectedVersion: current.version,
      },
      controller.signal
    );
    if (
      switchWriteController !== controller ||
      controller.signal.aborted ||
      !isSessionContextCurrent(sessionSnap)
    ) {
      return;
    }
    switchSetting.value = res.data.data;
    showSuccessMessage(t('commerce.promo.switchUpdated'));
  } catch (error) {
    if (
      switchWriteController !== controller ||
      controller.signal.aborted ||
      !isSessionContextCurrent(sessionSnap)
    ) {
      return;
    }
    if (error instanceof BladeBusinessError && error.code === 48302) {
      showWarningMessage(t('commerce.promo.switchVersionConflict'));
      await loadMasterSwitch('authoritative');
      return;
    }
    showErrorMessage(
      error instanceof BladeBusinessError ? error.message : t('errors.api.saveFailed')
    );
  } finally {
    if (switchWriteController === controller) {
      switchWriteController = undefined;
      switchSubmitting.value = false;
    }
  }
};

const handleSearch = () => {
  if (!canView.value) return;
  return searchCampaigns({ ...filters.value });
};

const handleReset = () => {
  filters.value = createInitialQuery();
  return handleSearch();
};

const handleRefreshAll = () => {
  if (!canView.value) return;
  return Promise.all([loadMasterSwitch('authoritative'), refreshCampaigns()]);
};

const formatCampaignQuota = (row: PromoCampaign) =>
  row.total_quota > 0
    ? t('commerce.promo.campaign.quotaUsedReservedTotal', {
        used: row.used_count,
        reserved: row.reserved_count,
        total: row.total_quota,
      })
    : t('commerce.promo.campaign.quotaUsedReservedUnlimited', {
        used: row.used_count,
        reserved: row.reserved_count,
      });

const openCreateCampaign = () => {
  if (!canEdit.value) return;
  campaignDialogRef.value?.openCreate();
};

const handleCampaignSaved = () => {
  void refreshCampaigns();
};

const buildRowActions = (row: PromoCampaign): ActionDescriptor[] => {
  const actions: ActionDescriptor[] = [
    {
      key: 'manage',
      label: t('commerce.promo.campaign.manageCodesAction'),
    },
  ];
  if (canEdit.value && row.campaign_state !== 'ENDED') {
    actions.push({
      key: 'edit',
      label: t('commerce.promo.campaign.editAction'),
    });
  }
  if (canEdit.value && (row.campaign_state === 'DRAFT' || row.campaign_state === 'PAUSED')) {
    actions.push({
      key: 'activate',
      label: t('commerce.promo.campaign.activateAction'),
      loading: stateUpdatingId.value === `${row.id}:ACTIVE`,
    });
  }
  if (canEdit.value && row.campaign_state === 'ACTIVE') {
    actions.push({
      key: 'pause',
      label: t('commerce.promo.campaign.pauseAction'),
      loading: stateUpdatingId.value === `${row.id}:PAUSED`,
    });
  }
  if (canEdit.value && row.campaign_state !== 'ENDED') {
    actions.push({
      key: 'end',
      label: t('commerce.promo.campaign.endAction'),
      danger: true,
      loading: stateUpdatingId.value === `${row.id}:ENDED`,
    });
  }
  return actions;
};

const transitionCampaignState = async (
  row: PromoCampaign,
  targetState: PromoCampaignTargetState
) => {
  if (!canEdit.value || stateUpdatingId.value) return;
  const confirmKey =
    targetState === 'ACTIVE'
      ? 'commerce.promo.campaign.confirmActivate'
      : targetState === 'PAUSED'
      ? 'commerce.promo.campaign.confirmPause'
      : 'commerce.promo.campaign.confirmEnd';

  const sessionSnap = captureSessionContext();
  const accepted = await confirmAction({
    title: t('commerce.common.confirmAction'),
    message: t(confirmKey, { name: row.name }),
    type: targetState === 'ENDED' ? 'warning' : 'info',
    danger: targetState === 'ENDED',
  });
  if (!accepted || !isSessionContextCurrent(sessionSnap)) return;

  stateUpdatingId.value = `${row.id}:${targetState}`;
  try {
    await setPromoCampaignState(
      {
        id: row.id,
        target_state: targetState,
        lock_version: row.lock_version,
      },
      { silentError: true }
    );
    if (!isSessionContextCurrent(sessionSnap)) return;
    showSuccessMessage(t('commerce.promo.campaign.stateUpdated'));
    await refreshCampaigns();
  } catch (error) {
    if (!isSessionContextCurrent(sessionSnap)) return;
    if (error instanceof BladeBusinessError && versionConflict(error)) {
      showWarningMessage(t('commerce.promo.campaign.versionConflict'));
      await refreshCampaigns();
      return;
    }
    showErrorMessage(
      error instanceof BladeBusinessError ? error.message : t('errors.api.saveFailed')
    );
  } finally {
    stateUpdatingId.value = '';
  }
};

const handleRowAction = (row: PromoCampaign, key: string) => {
  if (key === 'manage') {
    campaignDrawerRef.value?.open(row);
    return;
  }
  if (key === 'edit') {
    campaignDialogRef.value?.openEdit(row);
    return;
  }
  if (key === 'activate') {
    void transitionCampaignState(row, 'ACTIVE');
    return;
  }
  if (key === 'pause') {
    void transitionCampaignState(row, 'PAUSED');
    return;
  }
  if (key === 'end') {
    void transitionCampaignState(row, 'ENDED');
  }
};

watch(
  [() => user.tenantId, () => user.userInfo?.userId, () => user.sessionGeneration, canView],
  () => {
    abortSwitchControllers();
    switchSetting.value = null;
    switchError.value = '';
    if (!canView.value) return;
    void loadMasterSwitch('cached');
    void handleSearch();
  },
  { immediate: true }
);

onScopeDispose(abortSwitchControllers);
</script>

<style scoped lang="scss">
.promo-header-status {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.promo-switch-summary {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
  padding: var(--saber-space-1) var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
}

.promo-switch-summary__item {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
  white-space: nowrap;
}

.promo-switch-summary__dot {
  width: 6px;
  height: 6px;
  border-radius: var(--saber-radius-round);
  flex-shrink: 0;
}

.promo-switch-summary__dot--ok {
  background: var(--saber-status-success-dot);
}

.promo-switch-summary__dot--off {
  background: var(--saber-text-tertiary);
}

.promo-switch-summary__label {
  color: var(--saber-text-secondary);
}

.promo-switch-summary__sep {
  color: var(--saber-text-tertiary);
}

.promo-switch-summary__version {
  color: var(--saber-text-tertiary);
}

.promo-cell {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  min-width: 0;
}

.promo-cell__primary {
  color: var(--saber-text-primary);
  font-weight: 500;
  overflow-wrap: anywhere;
}

.promo-cell__secondary {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.promo-cell__time {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  white-space: nowrap;
}

.promo-cell__tags {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-1);
}
</style>
