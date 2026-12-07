<template>
  <detail-drawer
    v-model="visible"
    :title="drawerTitle"
    :subtitle="drawerSubtitle"
    size="xl"
    padding="compact"
    :loading="detailLoading"
    :failed="detailFailed"
    destroy-on-close
    @retry="reloadCampaignDetail"
    @close="handleDrawerClose"
  >
    <template v-if="campaign" #status>
      <status-tag
        :type="promoCampaignStateMeta(campaign.campaign_state).tagType"
        :label="promoCampaignStateMeta(campaign.campaign_state).label"
      />
      <status-tag
        v-if="campaign.late_committed_count > 0"
        type="warning"
        :label="
          t('commerce.promo.campaign.lateCommittedBadge', { count: campaign.late_committed_count })
        "
      />
    </template>

    <template v-if="campaign">
      <inline-hint
        v-if="campaign.late_committed_count > 0"
        tone="warning"
        compact
        :text="
          t('commerce.promo.drawer.lateCommittedAlert', { count: campaign.late_committed_count })
        "
      />

      <detail-section
        :title="t('commerce.promo.drawer.summaryTitle')"
        :columns="3"
        variant="bordered"
      >
        <field-value
          :label="t('commerce.promo.campaign.benefitSummaryColumn')"
          :value="formatPromoBenefitSummary(campaign)"
        />
        <field-value
          :label="t('commerce.promo.campaign.scopeColumn')"
          :value="promoPricingModeLabel(campaign.apply_pricing_mode)"
        />
        <field-value
          :label="t('commerce.promo.drawer.thresholdLabel')"
          :value="formatMinOrderThreshold(campaign.min_order_amount_fen)"
        />
        <field-value
          :label="t('commerce.promo.drawer.minPayableLabel')"
          :value="formatMinPayableSummary(campaign.min_payable_fen).label"
          mono
        />
        <field-value
          :label="t('commerce.promo.drawer.totalQuotaLabel')"
          :value="formatCampaignQuota(campaign)"
          mono
        />
        <field-value
          :label="t('commerce.promo.drawer.perUserLimitLabel')"
          :value="
            campaign.per_user_limit > 0
              ? String(campaign.per_user_limit)
              : t('commerce.promo.unlimited')
          "
          mono
        />
        <field-value
          :label="t('commerce.promo.drawer.validWindowLabel')"
          :value="`${formatDateTime(campaign.valid_from)} ~ ${formatDateTime(campaign.valid_to)}`"
          mono
          :span="2"
        />
        <field-value :label="t('commerce.promo.drawer.allowEpayLabel')">
          <div class="promo-drawer__policy-tags">
            <status-tag
              :tone="campaign.allow_stack_tier_bonus ? 'success' : 'neutral'"
              :label="`${t('commerce.promo.drawer.allowStackLabel')}: ${t(
                campaign.allow_stack_tier_bonus
                  ? 'commerce.promo.drawer.allowed'
                  : 'commerce.promo.drawer.disallowed'
              )}`"
            />
            <status-tag
              :tone="campaign.allow_epay ? 'success' : 'warning'"
              :label="`${t('commerce.promo.drawer.allowEpayLabel')}: ${t(
                campaign.allow_epay
                  ? 'commerce.promo.drawer.allowed'
                  : 'commerce.promo.drawer.disallowed'
              )}`"
            />
          </div>
        </field-value>
      </detail-section>

      <div class="promo-drawer__tabs-bar">
        <el-tabs v-model="activeTab" class="promo-drawer__tabs">
          <el-tab-pane name="codes" :label="t('commerce.promo.drawer.tabCodes')" />
          <el-tab-pane name="batches" :label="t('commerce.promo.drawer.tabBatches')" />
          <el-tab-pane name="usages" :label="t('commerce.promo.drawer.tabUsages')" />
        </el-tabs>

        <div class="promo-drawer__tabs-actions">
          <el-button :icon="Refresh" :loading="activeTabLoading" @click="refreshActiveTab">
            {{ t('common.refresh') }}
          </el-button>
          <el-button
            v-if="canGenerate && campaign.campaign_state !== 'ENDED'"
            type="primary"
            :icon="Plus"
            @click="openCreateCodes"
          >
            {{ t('commerce.promo.drawer.createCodesAction') }}
          </el-button>
        </div>
      </div>

      <!-- Tab 1: 优惠码明细 -->
      <section v-if="activeTab === 'codes'" class="promo-drawer__panel">
        <div class="promo-drawer__filters">
          <el-input
            v-model.trim="codeFilters.keyword"
            class="promo-drawer__filter-input"
            maxlength="40"
            clearable
            :placeholder="t('commerce.promo.code.keywordPlaceholder')"
            @keyup.enter="searchCodes"
          />
          <el-select
            v-model="codeFilters.code_state"
            class="promo-drawer__filter-select"
            clearable
            :placeholder="t('commerce.promo.code.stateLabel')"
            @change="searchCodes"
          >
            <el-option :label="t('commerce.common.all')" value="" />
            <el-option value="ACTIVE" :label="promoCodeStateMeta('ACTIVE').label" />
            <el-option value="REVOKED" :label="promoCodeStateMeta('REVOKED').label" />
          </el-select>
          <el-button type="primary" :loading="codeLoading" @click="searchCodes">
            {{ t('common.query') }}
          </el-button>
          <el-button :disabled="codeLoading" @click="resetCodes">
            {{ t('common.reset') }}
          </el-button>
        </div>

        <div v-if="codeFilters.batch_id" class="promo-drawer__batch-chip">
          <el-tag size="small" type="info" effect="plain" class="saber-mono">
            {{ t('commerce.promo.code.filteredByBatch', { id: codeFilters.batch_id }) }}
          </el-tag>
          <el-button link type="primary" @click="clearCodeBatchFilter">
            {{ t('commerce.promo.code.clearBatchFilter') }}
          </el-button>
        </div>

        <list-panel
          title=""
          compact
          :failed="codeFailed"
          :loading="codeLoading"
          @retry="loadCodes"
        >
          <el-table v-loading="codeLoading" :data="codes" row-key="id">
            <el-table-column :label="t('commerce.promo.code.codeColumn')" min-width="190">
              <template #default="{ row }">
                <copy-chip :value="(row as PromoCode).display_code" size="small" />
              </template>
            </el-table-column>

            <el-table-column :label="t('commerce.promo.code.sourceColumn')" min-width="170">
              <template #default="{ row }">
                <div class="promo-drawer__cell">
                  <span class="promo-drawer__cell-primary">
                    {{ (row as PromoCode).source_name }}
                  </span>
                  <copy-chip :value="(row as PromoCode).batch_id" size="small" truncate />
                </div>
              </template>
            </el-table-column>

            <el-table-column :label="t('commerce.promo.code.usageProgressColumn')" min-width="185">
              <template #default="{ row }">
                <div class="promo-drawer__cell">
                  <span class="promo-drawer__cell-primary saber-mono">
                    {{ formatCodeUsage(row as PromoCode) }}
                  </span>
                  <status-tag
                    v-if="(row as PromoCode).late_committed_count > 0"
                    tone="danger"
                    :label="
                      t('commerce.promo.campaign.lateCommittedBadge', {
                        count: (row as PromoCode).late_committed_count,
                      })
                    "
                  />
                </div>
              </template>
            </el-table-column>

            <el-table-column :label="t('commerce.promo.code.perUserLimitColumn')" min-width="145">
              <template #default="{ row }">
                <span class="saber-mono">{{ formatCodePerUserLimit(row as PromoCode) }}</span>
              </template>
            </el-table-column>

            <el-table-column
              :label="t('commerce.promo.code.effectiveExpiresColumn')"
              min-width="170"
            >
              <template #default="{ row }">
                <span class="promo-drawer__time saber-mono">
                  {{ formatDateTime((row as PromoCode).effective_expires_at) }}
                </span>
              </template>
            </el-table-column>

            <el-table-column :label="t('commerce.promo.code.stateColumn')" min-width="105">
              <template #default="{ row }">
                <status-tag
                  :type="promoCodeStateMeta((row as PromoCode).code_state).tagType"
                  :label="promoCodeStateMeta((row as PromoCode).code_state).label"
                />
              </template>
            </el-table-column>

            <el-table-column
              v-if="canGenerate"
              :label="t('common.actions')"
              width="110"
              fixed="right"
              align="center"
            >
              <template #default="{ row }">
                <el-button
                  v-if="(row as PromoCode).code_state === 'ACTIVE'"
                  link
                  type="danger"
                  :loading="revokingCodeId === (row as PromoCode).id"
                  :disabled="Boolean(revokingCodeId)"
                  @click="handleRevokeCode(row as PromoCode)"
                >
                  {{ t('commerce.promo.code.revokeAction') }}
                </el-button>
                <span v-else class="promo-drawer__muted">—</span>
              </template>
            </el-table-column>

            <template #empty>
              <el-empty :description="t('commerce.promo.code.emptyList')" />
            </template>
          </el-table>

          <template #footer>
            <list-pagination
              v-model:current-page="codePage.currentPage"
              v-model:page-size="codePage.pageSize"
              :total="codePage.total"
              :disabled="codeLoading"
              @change="loadCodes"
            />
          </template>
        </list-panel>
      </section>

      <!-- Tab 2: 批次管理 -->
      <section v-else-if="activeTab === 'batches'" class="promo-drawer__panel">
        <div class="promo-drawer__filters">
          <el-select
            v-model="batchFilters.batch_state"
            class="promo-drawer__filter-select"
            clearable
            :placeholder="t('commerce.promo.batch.stateLabel')"
            @change="searchBatches"
          >
            <el-option :label="t('commerce.common.all')" value="" />
            <el-option value="ACTIVE" :label="promoBatchStateMeta('ACTIVE').label" />
            <el-option value="REVOKED" :label="promoBatchStateMeta('REVOKED').label" />
          </el-select>
          <el-button type="primary" :loading="batchLoading" @click="searchBatches">
            {{ t('common.query') }}
          </el-button>
          <el-button :disabled="batchLoading" @click="resetBatches">
            {{ t('common.reset') }}
          </el-button>
        </div>

        <list-panel
          title=""
          compact
          :failed="batchFailed"
          :loading="batchLoading"
          @retry="loadBatches"
        >
          <el-table v-loading="batchLoading" :data="batches" row-key="id">
            <el-table-column :label="t('commerce.promo.batch.sourceColumn')" min-width="180">
              <template #default="{ row }">
                <div class="promo-drawer__cell">
                  <span class="promo-drawer__cell-primary">
                    {{ (row as PromoBatch).source_name }}
                  </span>
                  <copy-chip :value="(row as PromoBatch).id" size="small" truncate />
                </div>
              </template>
            </el-table-column>

            <el-table-column :label="t('commerce.promo.batch.modeColumn')" min-width="125">
              <template #default="{ row }">
                <span>{{ promoBatchCreateModeLabel((row as PromoBatch).create_mode) }}</span>
              </template>
            </el-table-column>

            <el-table-column :label="t('commerce.promo.batch.prefixColumn')" min-width="115">
              <template #default="{ row }">
                <span class="saber-mono">{{ (row as PromoBatch).code_prefix || '—' }}</span>
              </template>
            </el-table-column>

            <el-table-column :label="t('commerce.promo.batch.countColumn')" min-width="95">
              <template #default="{ row }">
                <span class="saber-mono">{{ (row as PromoBatch).code_count }}</span>
              </template>
            </el-table-column>

            <el-table-column :label="t('commerce.promo.batch.activeRevokedColumn')" min-width="130">
              <template #default="{ row }">
                <span class="saber-mono">
                  {{ (row as PromoBatch).active_code_count }} /
                  {{ (row as PromoBatch).revoked_code_count }}
                </span>
              </template>
            </el-table-column>

            <el-table-column :label="t('commerce.promo.batch.stateColumn')" min-width="100">
              <template #default="{ row }">
                <status-tag
                  :type="promoBatchStateMeta((row as PromoBatch).batch_state).tagType"
                  :label="promoBatchStateMeta((row as PromoBatch).batch_state).label"
                />
              </template>
            </el-table-column>

            <el-table-column :label="t('commerce.promo.batch.createdAtColumn')" min-width="170">
              <template #default="{ row }">
                <span class="promo-drawer__time saber-mono">
                  {{ formatDateTime((row as PromoBatch).created_at) }}
                </span>
              </template>
            </el-table-column>

            <el-table-column :label="t('common.actions')" width="240" fixed="right" align="center">
              <template #default="{ row }">
                <row-actions
                  :actions="buildBatchActions(row as PromoBatch)"
                  :max-inline="2"
                  :disabled="Boolean(revokingBatchId || exportingBatchId)"
                  @action="key => handleBatchAction(row as PromoBatch, key)"
                />
              </template>
            </el-table-column>

            <template #empty>
              <el-empty :description="t('commerce.promo.batch.emptyList')" />
            </template>
          </el-table>

          <template #footer>
            <list-pagination
              v-model:current-page="batchPage.currentPage"
              v-model:page-size="batchPage.pageSize"
              :total="batchPage.total"
              :disabled="batchLoading"
              @change="loadBatches"
            />
          </template>
        </list-panel>
      </section>

      <!-- Tab 3: 使用记录 -->
      <section v-else class="promo-drawer__panel">
        <div class="promo-drawer__filters">
          <el-input
            v-model.trim="usageFilters.user_id"
            class="promo-drawer__filter-input"
            maxlength="19"
            clearable
            :placeholder="t('commerce.promo.usage.userIdPlaceholder')"
            @keyup.enter="searchUsages"
          />
          <el-select
            v-model="usageFilters.state"
            class="promo-drawer__filter-select"
            clearable
            :placeholder="t('commerce.promo.usage.stateLabel')"
            @change="searchUsages"
          >
            <el-option :label="t('commerce.common.all')" value="" />
            <el-option value="RESERVED" :label="promoUsageStateMeta('RESERVED').label" />
            <el-option value="COMMITTED" :label="promoUsageStateMeta('COMMITTED').label" />
            <el-option value="RELEASED" :label="promoUsageStateMeta('RELEASED').label" />
            <el-option
              value="LATE_COMMITTED"
              :label="promoUsageStateMeta('LATE_COMMITTED').label"
            />
          </el-select>
          <el-button type="primary" :loading="usageLoading" @click="searchUsages">
            {{ t('common.query') }}
          </el-button>
          <el-button :disabled="usageLoading" @click="resetUsages">
            {{ t('common.reset') }}
          </el-button>
        </div>

        <list-panel
          title=""
          compact
          :failed="usageFailed"
          :loading="usageLoading"
          @retry="loadUsages"
        >
          <el-table v-loading="usageLoading" :data="usages" row-key="id">
            <el-table-column :label="t('commerce.promo.usage.codeColumn')" min-width="160">
              <template #default="{ row }">
                <copy-chip :value="(row as PromoUsage).display_code" size="small" />
              </template>
            </el-table-column>

            <el-table-column :label="t('commerce.promo.usage.userColumn')" min-width="155">
              <template #default="{ row }">
                <copy-chip :value="(row as PromoUsage).user_id" size="small" truncate />
              </template>
            </el-table-column>

            <el-table-column :label="t('commerce.promo.usage.orderColumn')" min-width="165">
              <template #default="{ row }">
                <copy-chip :value="(row as PromoUsage).biz_ref_id" size="small" truncate />
              </template>
            </el-table-column>

            <el-table-column :label="t('commerce.promo.usage.stateColumn')" min-width="135">
              <template #default="{ row }">
                <div class="promo-drawer__state-wrap">
                  <el-tooltip
                    v-if="promoUsageStateMeta((row as PromoUsage).state).hint"
                    :content="promoUsageStateMeta((row as PromoUsage).state).hint"
                    placement="top"
                  >
                    <status-tag
                      :type="promoUsageStateMeta((row as PromoUsage).state).tagType"
                      :label="promoUsageStateMeta((row as PromoUsage).state).label"
                    />
                  </el-tooltip>
                  <status-tag
                    v-else
                    :type="promoUsageStateMeta((row as PromoUsage).state).tagType"
                    :label="promoUsageStateMeta((row as PromoUsage).state).label"
                  />
                </div>
              </template>
            </el-table-column>

            <el-table-column :label="t('commerce.promo.usage.amountsColumn')" min-width="235">
              <template #default="{ row }">
                <span class="promo-drawer__cell-primary saber-mono">
                  {{ formatUsageAmounts(row as PromoUsage) }}
                </span>
              </template>
            </el-table-column>

            <el-table-column :label="t('commerce.promo.usage.promoBonusColumn')" min-width="115">
              <template #default="{ row }">
                <span class="saber-mono">{{ formatUsageBonus(row as PromoUsage) }}</span>
              </template>
            </el-table-column>

            <el-table-column :label="t('commerce.promo.usage.releaseReasonColumn')" min-width="155">
              <template #default="{ row }">
                <span>{{ promoReleaseReasonLabel((row as PromoUsage).release_reason) }}</span>
              </template>
            </el-table-column>

            <el-table-column :label="t('commerce.promo.usage.timeColumn')" min-width="180">
              <template #default="{ row }">
                <div class="promo-drawer__cell saber-mono">
                  <span class="promo-drawer__time">
                    {{ formatDateTime((row as PromoUsage).reserved_at) }}
                  </span>
                  <span
                    v-if="(row as PromoUsage).committed_at || (row as PromoUsage).released_at"
                    class="promo-drawer__time"
                  >
                    {{
                      formatDateTime(
                        (row as PromoUsage).committed_at || (row as PromoUsage).released_at
                      )
                    }}
                  </span>
                </div>
              </template>
            </el-table-column>

            <template #empty>
              <el-empty :description="t('commerce.promo.usage.emptyList')" />
            </template>
          </el-table>

          <template #footer>
            <list-pagination
              v-model:current-page="usagePage.currentPage"
              v-model:page-size="usagePage.pageSize"
              :total="usagePage.total"
              :disabled="usageLoading"
              @change="loadUsages"
            />
          </template>
        </list-panel>
      </section>
    </template>

    <template #footer="{ close }">
      <el-button @click="close">{{ t('common.close') }}</el-button>
    </template>

    <promo-code-create-dialog ref="createCodeDialogRef" @created="handleBatchCreated" />
  </detail-drawer>
</template>

<script setup lang="ts">
import { computed, onScopeDispose, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { Plus, Refresh } from '@element-plus/icons-vue';
import {
  exportPromoBatchCodes,
  getPromoCampaign,
  listPromoBatches,
  listPromoCodes,
  listPromoUsages,
  revokePromoBatch,
  revokePromoCode,
  type PromoBatch,
  type PromoBatchState,
  type PromoCampaign,
  type PromoCode,
  type PromoCodeState,
  type PromoUsage,
  type PromoUsageState,
} from '@/api/commerce/promo';
import { BladeBusinessError } from '@/axios';
import CopyChip from '@/components/copy-chip/main.vue';
import DetailDrawer from '@/components/detail-drawer/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import RowActions from '@/components/row-actions/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useUserStore } from '@/store/user';
import type { PageState } from '@/types/list';
import {
  confirmAction,
  showErrorMessage,
  showSuccessMessage,
  showWarningMessage,
} from '@/utils/feedback';
import { getAuthSession, isSessionCurrent } from '@/utils/session';
import { positiveInt64 } from '../adminInput';
import { useCommerceAction } from '../adminSupport';
import PromoCodeCreateDialog from './promo-code-create-dialog.vue';
import {
  formatMinOrderThreshold,
  formatMinPayableSummary,
  formatPromoBenefitSummary,
  formatPromoPoints,
  formatRechargeMoney,
  parsePromoExportFilename,
  promoBatchCreateModeLabel,
  promoBatchStateMeta,
  promoCampaignStateMeta,
  promoCodeStateMeta,
  promoPricingModeLabel,
  promoReleaseReasonLabel,
  promoUsageStateMeta,
} from '../promoPresentation';
import { formatDateTime } from '../selfServicePresentation';

type DrawerTab = 'codes' | 'batches' | 'usages';

interface BatchActionDescriptor {
  key: string;
  label: string;
  danger?: boolean;
  loading?: boolean;
}

const emit = defineEmits<{
  updated: [];
}>();

const { t } = useI18n();
const user = useUserStore();
const canGenerate = useCommerceAction('promo:code:generate');
const canExport = useCommerceAction('promo:code:export');

const visible = ref(false);
const activeTab = ref<DrawerTab>('codes');
const campaignId = ref('');
const campaign = ref<PromoCampaign | null>(null);
const detailLoading = ref(false);
const detailFailed = ref(false);
const createCodeDialogRef = ref<InstanceType<typeof PromoCodeCreateDialog>>();

// 三个页签各自独立维护数据、分页、筛选、loading 与请求序号
const codes = ref<PromoCode[]>([]);
const codeLoading = ref(false);
const codeFailed = ref(false);
const codePage = ref<PageState>({ currentPage: 1, pageSize: 10, total: 0 });
const codeFilters = ref<{ keyword: string; batch_id: string; code_state: PromoCodeState | '' }>({
  keyword: '',
  batch_id: '',
  code_state: '',
});

const batches = ref<PromoBatch[]>([]);
const batchLoading = ref(false);
const batchFailed = ref(false);
const batchPage = ref<PageState>({ currentPage: 1, pageSize: 10, total: 0 });
const batchFilters = ref<{ batch_state: PromoBatchState | '' }>({ batch_state: '' });

const usages = ref<PromoUsage[]>([]);
const usageLoading = ref(false);
const usageFailed = ref(false);
const usagePage = ref<PageState>({ currentPage: 1, pageSize: 10, total: 0 });
const usageFilters = ref<{ user_id: string; state: PromoUsageState | '' }>({
  user_id: '',
  state: '',
});

const revokingCodeId = ref('');
const revokingBatchId = ref('');
const exportingBatchId = ref('');

let detailSeq = 0;
let codeSeq = 0;
let batchSeq = 0;
let usageSeq = 0;
let detailController: AbortController | undefined;
let codeController: AbortController | undefined;
let batchController: AbortController | undefined;
let usageController: AbortController | undefined;

const drawerTitle = computed(() => campaign.value?.name || t('commerce.promo.drawer.title'));
const drawerSubtitle = computed(() =>
  campaign.value ? formatPromoBenefitSummary(campaign.value) : undefined
);
const activeTabLoading = computed(() =>
  activeTab.value === 'codes'
    ? codeLoading.value
    : activeTab.value === 'batches'
    ? batchLoading.value
    : usageLoading.value
);

const abortAllRequests = () => {
  detailSeq += 1;
  codeSeq += 1;
  batchSeq += 1;
  usageSeq += 1;
  detailController?.abort();
  detailController = undefined;
  codeController?.abort();
  codeController = undefined;
  batchController?.abort();
  batchController = undefined;
  usageController?.abort();
  usageController = undefined;
};

const resetAllTabs = () => {
  codes.value = [];
  codePage.value = { currentPage: 1, pageSize: 10, total: 0 };
  codeFilters.value = { keyword: '', batch_id: '', code_state: '' };
  codeLoading.value = false;
  codeFailed.value = false;

  batches.value = [];
  batchPage.value = { currentPage: 1, pageSize: 10, total: 0 };
  batchFilters.value = { batch_state: '' };
  batchLoading.value = false;
  batchFailed.value = false;

  usages.value = [];
  usagePage.value = { currentPage: 1, pageSize: 10, total: 0 };
  usageFilters.value = { user_id: '', state: '' };
  usageLoading.value = false;
  usageFailed.value = false;
};

const handleDrawerClose = () => {
  abortAllRequests();
  campaignId.value = '';
  campaign.value = null;
  detailLoading.value = false;
  detailFailed.value = false;
  revokingCodeId.value = '';
  revokingBatchId.value = '';
  exportingBatchId.value = '';
  resetAllTabs();
};

const reloadCampaignDetail = async () => {
  const id = campaignId.value;
  if (!id) return;
  const seq = ++detailSeq;
  const generation = getAuthSession()?.generation;
  detailController?.abort();
  const controller = new AbortController();
  detailController = controller;
  detailLoading.value = true;
  detailFailed.value = false;
  try {
    const result = await getPromoCampaign(id, { signal: controller.signal, silentError: true });
    if (
      seq !== detailSeq ||
      controller.signal.aborted ||
      (generation && !isSessionCurrent(generation))
    ) {
      return;
    }
    campaign.value = result;
  } catch {
    if (
      seq !== detailSeq ||
      controller.signal.aborted ||
      (generation && !isSessionCurrent(generation))
    ) {
      return;
    }
    if (!campaign.value) {
      detailFailed.value = true;
    }
  } finally {
    if (seq === detailSeq) {
      detailController = undefined;
      detailLoading.value = false;
    }
  }
};

const loadCodes = async () => {
  const id = campaignId.value;
  if (!id) return;
  const seq = ++codeSeq;
  const generation = getAuthSession()?.generation;
  codeController?.abort();
  const controller = new AbortController();
  codeController = controller;
  codeLoading.value = true;
  codeFailed.value = false;
  try {
    const res = await listPromoCodes(
      codePage.value.currentPage,
      codePage.value.pageSize,
      {
        campaign_id: id,
        batch_id: codeFilters.value.batch_id,
        keyword: codeFilters.value.keyword,
        code_state: codeFilters.value.code_state,
      },
      { signal: controller.signal }
    );
    if (
      seq !== codeSeq ||
      controller.signal.aborted ||
      (generation && !isSessionCurrent(generation))
    ) {
      return;
    }
    codes.value = res.records ?? [];
    codePage.value.total = Number(res.total ?? 0);
  } catch {
    if (
      seq === codeSeq &&
      !controller.signal.aborted &&
      (!generation || isSessionCurrent(generation))
    ) {
      codeFailed.value = true;
    }
  } finally {
    if (seq === codeSeq) {
      codeController = undefined;
      codeLoading.value = false;
    }
  }
};

const loadBatches = async () => {
  const id = campaignId.value;
  if (!id) return;
  const seq = ++batchSeq;
  const generation = getAuthSession()?.generation;
  batchController?.abort();
  const controller = new AbortController();
  batchController = controller;
  batchLoading.value = true;
  batchFailed.value = false;
  try {
    const res = await listPromoBatches(
      batchPage.value.currentPage,
      batchPage.value.pageSize,
      {
        campaign_id: id,
        batch_state: batchFilters.value.batch_state,
      },
      { signal: controller.signal }
    );
    if (
      seq !== batchSeq ||
      controller.signal.aborted ||
      (generation && !isSessionCurrent(generation))
    ) {
      return;
    }
    batches.value = res.records ?? [];
    batchPage.value.total = Number(res.total ?? 0);
  } catch {
    if (
      seq === batchSeq &&
      !controller.signal.aborted &&
      (!generation || isSessionCurrent(generation))
    ) {
      batchFailed.value = true;
    }
  } finally {
    if (seq === batchSeq) {
      batchController = undefined;
      batchLoading.value = false;
    }
  }
};

const loadUsages = async () => {
  const id = campaignId.value;
  if (!id) return;
  const trimmedUserId = usageFilters.value.user_id.trim();
  if (trimmedUserId && !positiveInt64(trimmedUserId)) {
    showWarningMessage(t('commerce.promo.usage.invalidUserId'));
    return;
  }
  const seq = ++usageSeq;
  const generation = getAuthSession()?.generation;
  usageController?.abort();
  const controller = new AbortController();
  usageController = controller;
  usageLoading.value = true;
  usageFailed.value = false;
  try {
    const res = await listPromoUsages(
      usagePage.value.currentPage,
      usagePage.value.pageSize,
      {
        campaign_id: id,
        user_id: trimmedUserId,
        state: usageFilters.value.state,
      },
      { signal: controller.signal }
    );
    if (
      seq !== usageSeq ||
      controller.signal.aborted ||
      (generation && !isSessionCurrent(generation))
    ) {
      return;
    }
    usages.value = res.records ?? [];
    usagePage.value.total = Number(res.total ?? 0);
  } catch {
    if (
      seq === usageSeq &&
      !controller.signal.aborted &&
      (!generation || isSessionCurrent(generation))
    ) {
      usageFailed.value = true;
    }
  } finally {
    if (seq === usageSeq) {
      usageController = undefined;
      usageLoading.value = false;
    }
  }
};

const searchCodes = () => {
  codePage.value.currentPage = 1;
  return loadCodes();
};

const resetCodes = () => {
  codeFilters.value = { keyword: '', batch_id: '', code_state: '' };
  return searchCodes();
};

const clearCodeBatchFilter = () => {
  codeFilters.value.batch_id = '';
  return searchCodes();
};

const searchBatches = () => {
  batchPage.value.currentPage = 1;
  return loadBatches();
};

const resetBatches = () => {
  batchFilters.value = { batch_state: '' };
  return searchBatches();
};

const searchUsages = () => {
  usagePage.value.currentPage = 1;
  return loadUsages();
};

const resetUsages = () => {
  usageFilters.value = { user_id: '', state: '' };
  return searchUsages();
};

const refreshActiveTab = () => {
  if (!campaignId.value) return;
  void reloadCampaignDetail();
  if (activeTab.value === 'codes') return loadCodes();
  if (activeTab.value === 'batches') return loadBatches();
  return loadUsages();
};

const open = (row: PromoCampaign) => {
  abortAllRequests();
  resetAllTabs();
  campaignId.value = row.id;
  campaign.value = row;
  detailFailed.value = false;
  activeTab.value = 'codes';
  visible.value = true;
  void reloadCampaignDetail();
  void loadCodes();
};

watch(activeTab, tab => {
  if (!visible.value || !campaignId.value) return;
  if (tab === 'codes') {
    void loadCodes();
  } else if (tab === 'batches') {
    void loadBatches();
  } else {
    void loadUsages();
  }
});

watch([() => user.tenantId, () => user.userInfo?.userId, () => user.sessionGeneration], () => {
  if (visible.value) {
    visible.value = false;
    handleDrawerClose();
  }
});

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

const formatCodeUsage = (row: PromoCode) =>
  row.max_uses > 0
    ? t('commerce.promo.code.usesLimited', {
        used: row.used_count,
        reserved: row.reserved_count,
        max: row.max_uses,
      })
    : t('commerce.promo.code.usesUnlimited', {
        used: row.used_count,
        reserved: row.reserved_count,
      });

const formatCodePerUserLimit = (row: PromoCode) => {
  const limitText =
    row.effective_per_user_limit > 0
      ? String(row.effective_per_user_limit)
      : t('commerce.promo.unlimited');
  const suffix =
    row.per_user_limit !== undefined
      ? t('commerce.promo.code.perUserOverrideSuffix')
      : t('commerce.promo.code.perUserInheritSuffix');
  return `${limitText}${suffix}`;
};

const formatUsageAmounts = (row: PromoUsage) =>
  t('commerce.promo.usage.amountsSummary', {
    original: formatRechargeMoney(row.original_amount_fen),
    discount: formatRechargeMoney(row.discount_amount_fen),
    payable: formatRechargeMoney(row.payable_amount_fen),
  });

const formatUsageBonus = (row: PromoUsage) =>
  /^[0-9]+$/.test(row.promo_bonus_points) && BigInt(row.promo_bonus_points) > 0n
    ? `+${formatPromoPoints(row.promo_bonus_points)}`
    : '—';

const openCreateCodes = () => {
  if (!canGenerate.value || !campaign.value || campaign.value.campaign_state === 'ENDED') return;
  createCodeDialogRef.value?.open(campaign.value);
};

const triggerExportCsv = async (batchId: string) => {
  if (!canExport.value || exportingBatchId.value) return;
  const generation = getAuthSession()?.generation;
  exportingBatchId.value = batchId;
  try {
    const response = await exportPromoBatchCodes(batchId);
    if (generation && !isSessionCurrent(generation)) return;
    const disposition =
      typeof response.headers['content-disposition'] === 'string'
        ? response.headers['content-disposition']
        : undefined;
    const filename = parsePromoExportFilename(disposition, `promo-batch-${batchId}.csv`);
    const url = URL.createObjectURL(response.data);
    try {
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      anchor.style.display = 'none';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } finally {
      URL.revokeObjectURL(url);
    }
    showSuccessMessage(t('commerce.promo.batch.exportSuccess'));
  } catch (error) {
    if (generation && !isSessionCurrent(generation)) return;
    if (!(error instanceof BladeBusinessError)) {
      showErrorMessage(t('commerce.promo.batch.exportFailed'));
    }
  } finally {
    if (exportingBatchId.value === batchId) {
      exportingBatchId.value = '';
    }
  }
};

const handleRevokeCode = async (row: PromoCode) => {
  if (!canGenerate.value || revokingCodeId.value || row.code_state !== 'ACTIVE') return;
  const generation = getAuthSession()?.generation;
  const activeCampaignId = campaignId.value;
  const accepted = await confirmAction({
    title: t('commerce.common.confirmAction'),
    message: t('commerce.promo.code.confirmRevoke', { code: row.display_code }),
    type: 'warning',
    danger: true,
  });
  if (!accepted || (generation && !isSessionCurrent(generation))) return;
  revokingCodeId.value = row.id;
  try {
    await revokePromoCode(row.id);
    if (generation && !isSessionCurrent(generation)) return;
    showSuccessMessage(t('commerce.promo.code.revokedSuccess'));
    emit('updated');
    if (visible.value && campaignId.value === activeCampaignId) {
      await Promise.all([reloadCampaignDetail(), loadCodes(), loadBatches()]);
    }
  } catch {
    // Axios 统一提示
  } finally {
    if (revokingCodeId.value === row.id) {
      revokingCodeId.value = '';
    }
  }
};

const handleRevokeBatch = async (row: PromoBatch) => {
  if (!canGenerate.value || revokingBatchId.value || row.batch_state !== 'ACTIVE') return;
  const generation = getAuthSession()?.generation;
  const activeCampaignId = campaignId.value;
  const accepted = await confirmAction({
    title: t('commerce.common.confirmAction'),
    message: t('commerce.promo.batch.confirmRevoke', { name: row.source_name }),
    type: 'warning',
    danger: true,
  });
  if (!accepted || (generation && !isSessionCurrent(generation))) return;
  revokingBatchId.value = row.id;
  try {
    const result = await revokePromoBatch(row.id);
    if (generation && !isSessionCurrent(generation)) return;
    showSuccessMessage(t('commerce.promo.batch.revokedSuccess', { count: result.revoked_codes }));
    emit('updated');
    if (visible.value && campaignId.value === activeCampaignId) {
      await Promise.all([reloadCampaignDetail(), loadBatches(), loadCodes()]);
    }
  } catch {
    // Axios 统一提示
  } finally {
    if (revokingBatchId.value === row.id) {
      revokingBatchId.value = '';
    }
  }
};

const buildBatchActions = (row: PromoBatch): BatchActionDescriptor[] => {
  const actions: BatchActionDescriptor[] = [
    {
      key: 'viewCodes',
      label: t('commerce.promo.batch.viewCodesAction'),
    },
  ];
  if (canExport.value) {
    actions.push({
      key: 'exportCsv',
      label: t('commerce.promo.batch.exportCsvAction'),
      loading: exportingBatchId.value === row.id,
    });
  }
  if (canGenerate.value && row.batch_state === 'ACTIVE') {
    actions.push({
      key: 'revokeBatch',
      label: t('commerce.promo.batch.revokeBatchAction'),
      danger: true,
      loading: revokingBatchId.value === row.id,
    });
  }
  return actions;
};

const handleBatchAction = (row: PromoBatch, key: string) => {
  if (key === 'viewCodes') {
    codeFilters.value = { keyword: '', batch_id: row.id, code_state: '' };
    codePage.value.currentPage = 1;
    if (activeTab.value === 'codes') {
      void loadCodes();
    } else {
      activeTab.value = 'codes';
    }
    return;
  }
  if (key === 'exportCsv') {
    void triggerExportCsv(row.id);
    return;
  }
  if (key === 'revokeBatch') {
    void handleRevokeBatch(row);
  }
};

const handleBatchCreated = async (batch: PromoBatch) => {
  emit('updated');
  if (!visible.value || campaignId.value !== batch.campaign_id) return;
  await Promise.all([reloadCampaignDetail(), loadBatches(), loadCodes()]);
  if (!canExport.value || !visible.value || campaignId.value !== batch.campaign_id) return;
  const accepted = await confirmAction({
    title: t('commerce.promo.batch.exportCsvAction'),
    message: t('commerce.promo.code.createdExportPrompt', { count: batch.code_count }),
    type: 'success',
    confirmText: t('commerce.promo.code.exportNowAction'),
    cancelText: t('common.close'),
  });
  if (accepted) {
    await triggerExportCsv(batch.id);
  }
};

onScopeDispose(abortAllRequests);

defineExpose({
  open,
});
</script>

<style scoped lang="scss">
.promo-drawer__policy-tags {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-1);
}

.promo-drawer__tabs-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  margin-top: var(--saber-space-5);
  border-bottom: 1px solid var(--saber-border);
}

.promo-drawer__tabs {
  min-width: 0;
  flex: 1 1 auto;
}

.promo-drawer__tabs-actions {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
  padding-bottom: var(--saber-space-2);
}

.promo-drawer__panel {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-3);
  margin-top: var(--saber-space-4);
  min-width: 0;
}

.promo-drawer__filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.promo-drawer__filter-input {
  flex: 1 1 220px;
  max-width: 280px;
}

.promo-drawer__filter-select {
  flex: 0 1 180px;
}

.promo-drawer__batch-chip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.promo-drawer__cell {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  min-width: 0;
}

.promo-drawer__cell-primary {
  color: var(--saber-text-primary);
  font-weight: 500;
  overflow-wrap: anywhere;
}

.promo-drawer__time {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  white-space: nowrap;
}

.promo-drawer__state-wrap {
  display: inline-flex;
  align-items: center;
}

.promo-drawer__muted {
  color: var(--saber-text-tertiary);
}

@media (max-width: 767px) {
  .promo-drawer__tabs {
    flex: 1 1 100%;
  }

  .promo-drawer__tabs-actions {
    width: 100%;
    justify-content: flex-end;
  }

  .promo-drawer__filter-input,
  .promo-drawer__filter-select {
    flex: 1 1 100%;
    max-width: 100%;
  }
}
</style>
