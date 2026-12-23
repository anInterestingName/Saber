<template>
  <page-container
    layout="workspace"
    :title="t('route.vpnPlans')"
    :description="t('vpn.plan.pageDesc')"
    :show-breadcrumb="false"
  >
    <template v-if="canView && (statusCounts?.all ?? page.total) > 0" #status>
      <el-tag type="info" effect="plain" class="saber-mono">
        {{ t('vpn.plan.totalCountTag', { count: statusCounts?.all ?? page.total }) }}
      </el-tag>
    </template>
    <template v-if="canView || canCreate" #actions>
      <el-button v-if="canView" :icon="Refresh" :loading="listing" @click="plans.refresh()">
        {{ t('common.refresh') }}
      </el-button>
      <el-button v-if="canCreate" type="primary" :icon="Plus" @click="openEditor()">
        {{ t('vpn.plan.createButton') }}
      </el-button>
    </template>

    <el-result
      v-if="!canView && !canCreate"
      icon="warning"
      :title="t('vpn.plan.operationDenied')"
    />
    <template v-else>
      <metric-strip
        v-if="canView"
        :items="metricItems"
        :active-key="statusFilter"
        @select="toggleStatusFilter"
      />

      <list-panel
        v-if="canView"
        :failed="listFailed"
        :loading="listing"
        :error-text="t('vpn.plan.listFailed')"
        @retry="plans.refresh()"
      >
        <template #actions>
          <el-segmented
            v-model="statusFilter"
            :options="statusTabs"
            @change="handleStatusFilterChange"
          />
        </template>
        <template #tools>
          <el-input
            v-model.trim="keyword"
            :prefix-icon="Search"
            :placeholder="t('vpn.plan.searchPlaceholder')"
            clearable
            class="plan-search-input"
            @keyup.enter="triggerKeywordSearch"
            @clear="triggerKeywordSearch"
          />
          <el-button v-if="hasFilters" @click="clearFilters">
            {{ t('vpn.common.clearFilters') }}
          </el-button>
        </template>

        <div>
          <el-table
            v-loading="listing"
            :data="rows"
            row-key="id"
            :empty-text="hasFilters ? t('vpn.common.filterEmpty') : t('vpn.plan.empty')"
          >
            <el-table-column :label="t('vpn.plan.planCol')" min-width="210" show-overflow-tooltip>
              <template #default="{ row }">
                <strong class="plan-title">
                  <button
                    type="button"
                    class="saber-table-link"
                    @click="handleRowAction('detail', row as VpnPlan)"
                  >
                    {{ (row.published ?? row.draft)?.name || row.code }}
                  </button>
                </strong>
                <div class="plan-code-row">
                  <copy-chip :value="row.code" :label="t('vpn.plan.codeLabel')" plain />
                </div>
              </template>
            </el-table-column>

            <el-table-column :label="t('common.status')" min-width="115">
              <template #default="{ row }">
                <status-tag
                  :tone="stateTones[row.state]"
                  :label="t(`vpn.plan.states.${row.state}`)"
                />
              </template>
            </el-table-column>

            <el-table-column :label="t('vpn.plan.tierCol')" min-width="110">
              <template #default="{ row }">
                <status-tag
                  v-if="planTierValue(row as VpnPlan) > 0"
                  variant="category"
                  :label="t('vpn.plan.tierValue', { tier: planTierValue(row as VpnPlan) })"
                  class="saber-mono"
                />
                <span v-else class="plan-note">{{ t('vpn.plan.tierUnranked') }}</span>
              </template>
            </el-table-column>

            <el-table-column :label="t('vpn.plan.publishedVersionCol')" min-width="210">
              <template #default="{ row }">
                <div v-if="row.published" class="plan-spec-cell">
                  <el-tag size="small" type="info" effect="plain" class="saber-mono">
                    {{ versionLabel(row.published) }}
                  </el-tag>
                  <span class="saber-mono">
                    {{
                      t('vpn.plan.daysAndQuota', {
                        days: row.published.durationDays,
                        quota: formatBytes(row.published.quotaBytes),
                      })
                    }}
                  </span>
                </div>
                <span v-else class="plan-note">—</span>
              </template>
            </el-table-column>

            <el-table-column :label="t('vpn.plan.draftCol')" min-width="210">
              <template #default="{ row }">
                <div v-if="row.draft" class="plan-spec-cell">
                  <el-tag size="small" type="info" effect="plain" class="saber-mono">
                    {{ versionLabel(row.draft) }}
                  </el-tag>
                  <span class="plan-note saber-mono">
                    {{
                      t('vpn.plan.daysAndQuota', {
                        days: row.draft.durationDays,
                        quota: formatBytes(row.draft.quotaBytes),
                      })
                    }}
                  </span>
                </div>
                <span v-else class="plan-note">—</span>
              </template>
            </el-table-column>

            <el-table-column
              :label="t('common.actions')"
              width="96"
              fixed="right"
              align="center"
            >
              <template #default="{ row }">
                <row-actions
                  :actions="rowActionItems(row as VpnPlan)"
                  @action="key => handleRowAction(key, row as VpnPlan)"
                />
              </template>
            </el-table-column>
          </el-table>
        </div>

        <template #footer>
          <list-pagination
            v-model:current-page="page.currentPage"
            v-model:page-size="page.pageSize"
            :page-sizes="[10, 20, 50]"
            :total="page.total"
            :disabled="listing || listFailed"
            @change="plans.load"
          />
        </template>
      </list-panel>
    </template>

    <detail-drawer
      :model-value="!!detailID"
      :title="detail?.published?.name ?? detail?.draft?.name ?? t('vpn.plan.detailTitle')"
      :subtitle="detail?.code"
      size="xl"
      :loading="detailLoading"
      :failed="detailFailed"
      :submitting="submitting"
      @update:model-value="closeDetail"
      @retry="showDetail(detailID)"
    >
      <template v-if="detail" #status>
        <status-tag
          :tone="stateTones[detail.state]"
          :label="t(`vpn.plan.states.${detail.state}`)"
        />
      </template>
      <template v-if="detail">
        <div class="plan-versions">
          <section
            v-for="item in overviewVersions"
            :key="item.key"
            class="plan-version"
            :class="{ 'plan-version--draft': item.key === 'draft' && item.version }"
          >
            <div class="plan-version__top">
              <h3>{{ item.label }}</h3>
              <status-tag
                v-if="item.version"
                :tone="item.key === 'published' ? 'success' : 'primary'"
                :label="versionLabel(item.version)"
              />
            </div>
            <template v-if="item.version">
              <strong class="plan-version__name">{{ item.version.name }}</strong>
              <div class="plan-version__meta">
                <span class="plan-note saber-mono">{{
                  t('vpn.plan.daysAndQuota', {
                    days: item.version.durationDays,
                    quota: formatBytes(item.version.quotaBytes),
                  })
                }}</span>
                <status-tag
                  variant="category"
                  :label="
                    (item.version.tier ?? 0) > 0
                      ? t('vpn.plan.tierValue', { tier: item.version.tier })
                      : t('vpn.plan.tierUnranked')
                  "
                  class="saber-mono"
                />
                <el-tag
                  v-if="item.key === 'draft' && quotaDiffText"
                  size="small"
                  type="info"
                  effect="plain"
                  class="saber-mono"
                >
                  {{ quotaDiffText }}
                </el-tag>
              </div>
              <p class="plan-note">{{ inboundText(item.version) }}</p>
              <p v-if="item.key === 'draft' && inboundDiffText" class="plan-note">
                {{ inboundDiffText }}
              </p>
            </template>
            <span v-else class="plan-note">{{
              t('vpn.plan.emptyVersionPrefix', { label: item.label })
            }}</span>
          </section>
        </div>

        <list-panel
          v-if="previewVersion"
          :title="t('vpn.plan.cardPreviewTitle')"
          compact
          :failed="detailFailed"
          :loading="detailLoading"
          @retry="showDetail(detailID)"
        >
          <el-segmented
            v-if="previewModeOptions.length > 1"
            v-model="previewMode"
            :options="previewModeOptions"
            :aria-label="t('vpn.plan.previewModeAria')"
          />
          <entitlement-card
            class="plan-card-preview"
            :title="previewVersion.name"
            :items="planDisplayItems(previewVersion)"
          />
          <p class="plan-note">
            {{ t('vpn.plan.previewNote', { version: versionLabel(previewVersion) }) }}
          </p>
        </list-panel>

        <list-panel
          :title="t('vpn.plan.publishedHistoryTitle')"
          compact
          :failed="historyFailed"
          :loading="historyLoading"
          :error-text="t('vpn.plan.historyFailed')"
          @retry="history.refresh()"
        >
          <template #tools>
            <el-tooltip :content="t('vpn.plan.refreshHistory')" placement="top">
              <el-button
                circle
                :icon="Refresh"
                :loading="historyLoading"
                :aria-label="t('vpn.plan.refreshHistory')"
                @click="history.refresh()"
              />
            </el-tooltip>
          </template>
          <el-table
            v-loading="historyLoading"
            :data="versions"
            row-key="id"
            :empty-text="t('vpn.plan.emptyHistory')"
          >
            <el-table-column :label="t('vpn.plan.versionCol')" min-width="85">
              <template #default="{ row }">
                <span class="saber-mono">V{{ row.number }}</span>
              </template>
            </el-table-column>
            <el-table-column
              prop="name"
              :label="t('vpn.plan.nameCol')"
              min-width="150"
              show-overflow-tooltip
            />
            <el-table-column :label="t('vpn.plan.durationCol')" min-width="105">
              <template #default="{ row }">
                <span class="saber-mono">{{ row.durationDays }}</span>
              </template>
            </el-table-column>
            <el-table-column :label="t('vpn.plan.trafficCol')" min-width="115">
              <template #default="{ row }">
                <span class="saber-mono">{{ formatBytes(row.quotaBytes) }}</span>
              </template>
            </el-table-column>
            <el-table-column :label="t('vpn.plan.tierCol')" min-width="105">
              <template #default="{ row }">
                <span class="saber-mono">
                  {{
                    (row.tier ?? 0) > 0
                      ? t('vpn.plan.tierValue', { tier: row.tier })
                      : t('vpn.plan.tierUnranked')
                  }}
                </span>
              </template>
            </el-table-column>
            <el-table-column :label="t('vpn.plan.versionIdCol')" min-width="200">
              <template #default="{ row }">
                <copy-chip
                  :value="row.id"
                  :label="t('vpn.plan.versionIdCol')"
                  plain
                  max-width="11rem"
                />
              </template>
            </el-table-column>
            <el-table-column :label="t('vpn.plan.inboundNodes')" min-width="175" show-overflow-tooltip>
              <template #default="{ row }">{{ inboundText(row as PlanVersion) }}</template>
            </el-table-column>
            <el-table-column :label="t('vpn.plan.publishedAtCol')" min-width="175">
              <template #default="{ row }">
                <span class="saber-mono">
                  {{ row.publishedAt ? dayjs(row.publishedAt).format('YYYY-MM-DD HH:mm:ss') : '—' }}
                </span>
              </template>
            </el-table-column>
            <el-table-column
              v-if="canGrant && detail.state === 'published'"
              :label="t('common.actions')"
              width="120"
              fixed="right"
              align="center"
            >
              <template #default="{ row }">
                <el-button link type="primary" @click="showGrant(row.id)">
                  {{ t('vpn.plan.grantAction') }}
                </el-button>
              </template>
            </el-table-column>
          </el-table>
          <template #footer>
            <list-pagination
              v-model:current-page="historyPage.currentPage"
              v-model:page-size="historyPage.pageSize"
              :page-sizes="[10, 20, 50]"
              :total="historyPage.total"
              :disabled="historyLoading || historyFailed"
              @change="history.load"
            />
          </template>
        </list-panel>
      </template>
      <template v-if="detail" #footer="{ close }">
        <el-button :disabled="submitting" @click="close">{{ t('common.close') }}</el-button>
        <el-button
          v-if="canEdit && detail.state !== 'retired'"
          :disabled="submitting"
          @click="openEditor(detail)"
        >
          {{ detail.draft ? t('vpn.plan.editDraft') : t('vpn.plan.newDraft') }}
        </el-button>
        <el-button
          v-if="canPublish && detail.draft && detail.state !== 'retired'"
          type="primary"
          :loading="submitting"
          @click="handlePlanStateAction('publish', detail)"
        >
          {{ t('vpn.plan.publishDraft') }}
        </el-button>
        <el-button
          v-if="canRetire && detail.published && detail.state !== 'retired'"
          type="danger"
          :disabled="submitting"
          @click="handlePlanStateAction('retire', detail)"
        >
          {{ t('vpn.plan.retirePlan') }}
        </el-button>
      </template>
    </detail-drawer>

    <subscription-grant :plan-id="grantPlanId" :version="grantVersion" @close="closeGrant" />

    <form-dialog
      v-model="editorOpen"
      :mode="editing ? 'edit' : 'add'"
      :entity-name="editing ? t('vpn.plan.entityDraft') : t('vpn.plan.entityPlan')"
      :title="editorTitle"
      :subtitle="
        editing
          ? `${editing.code} · ${
              editing.draft
                ? t('vpn.plan.subtitlePendingDraft')
                : t('vpn.plan.subtitleBasedOnPublished')
            }`
          : undefined
      "
      :confirm-text="
        editing ? t('vpn.plan.saveDraftConfirm') : t('vpn.plan.createFirstDraftConfirm')
      "
      :confirm-disabled="editorConflict || editing?.state === 'retired'"
      :loading="reloadingEditor"
      :submitting="submitting"
      :dirty="editorDirty"
      destroy-on-close
      @confirm="saveEditor"
    >
      <el-form ref="form" :model="fields" :rules="rules" label-position="top" @submit.prevent>
        <el-form-item v-if="!editing" :label="t('vpn.plan.codeLabel')" prop="code">
          <el-input v-model.trim="fields.code" maxlength="32" />
        </el-form-item>
        <el-form-item :label="t('vpn.plan.nameLabel')" prop="name">
          <el-input v-model.trim="fields.name" maxlength="80" />
        </el-form-item>
        <el-form-item :label="t('vpn.plan.durationCol')" prop="durationDays">
          <el-input-number v-model="fields.durationDays" :min="1" :max="3650" :precision="0" />
        </el-form-item>
        <el-form-item :label="t('vpn.plan.trafficLabel')" prop="quotaBytes">
          <vpn-quota-input v-if="editorOpen" v-model="fields.quotaBytes" />
        </el-form-item>
        <el-form-item :label="t('vpn.plan.tierLabel')" prop="tier">
          <div class="plan-tier-field">
            <el-input-number v-model="fields.tier" :min="0" :max="1000000" :precision="0" :step="1" />
            <inline-hint tone="neutral" :text="t('vpn.plan.tierHint')" />
          </div>
        </el-form-item>
        <el-form-item v-if="editing && editorOpen" :label="t('vpn.plan.inboundNodes')">
          <plan-inbound-picker
            :key="`${editing.id}:${editing.revision}`"
            v-model="fields.inboundSelection"
            :plan-id="editing.id"
            :saved-scope="(editing.draft ?? editing.published)?.inboundScope"
          />
        </el-form-item>
        <inline-hint v-else :text="t('vpn.plan.inboundCreateHint')" />
      </el-form>
      <template v-if="editorConflict" #footer-extra>
        <inline-hint
          tone="danger"
          compact
          :text="editorConflictMessage"
          :action-text="canView ? t('vpn.plan.reloadLatestKeepInput') : undefined"
          :action-loading="reloadingEditor"
          @action="reloadEditor"
        />
      </template>
    </form-dialog>
  </page-container>
</template>

<script setup lang="ts">
import dayjs from 'dayjs';
import { Plus, Refresh, Search } from '@element-plus/icons-vue';
import type { FormInstance, FormRules } from 'element-plus';
import { computed, onScopeDispose, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import PageContainer from '@/components/page-container/main.vue';
import { BladeBusinessError } from '@/axios';
import {
  createPlan,
  getPlan,
  listPlans,
  listPlanVersions,
  publishPlan,
  retirePlan,
  savePlanDraft,
  type PlanInboundSelection,
  type PlanListQuery,
  type PlanPageResult,
  type PlanStatusCounts,
  type PlanTerms,
  type PlanVersion,
  type VpnPlan,
} from '@/api/vpn/plans';
import CopyChip from '@/components/copy-chip/main.vue';
import DetailDrawer from '@/components/detail-drawer/main.vue';
import EntitlementCard from '@/components/entitlement-card/main.vue';
import FormDialog from '@/components/form-dialog/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import MetricStrip from '@/components/metric-strip/main.vue';
import RowActions from '@/components/row-actions/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useFormDirty } from '@/composables/useFormDirty';
import { usePagedList } from '@/composables/usePagedList';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import { useUserStore } from '@/store/user';
import type { MetricStripItem, StatusTone } from '@/types/primitives';
import {
  confirmAction,
  notifyConflictReload,
  showErrorMessage,
  showInfoMessage,
  showSuccessMessage,
} from '@/utils/feedback';
import { formatBytes, matchesVpnBackendMessage } from './accountPresentation';
import VpnQuotaInput from './components/vpn-quota-input.vue';
import SubscriptionGrant from './components/subscription-grant.vue';
import PlanInboundPicker from './components/plan-inbound-picker.vue';

type PlanFilterKey = 'all' | 'published' | 'has_draft' | 'retired';

const { t } = useI18n();
const stateTones: Record<VpnPlan['state'], StatusTone> = {
  draft: 'neutral',
  published: 'success',
  retired: 'warning',
};
const versionLabel = (version?: PlanVersion) => (version ? `V${version.number}` : '—');
const planTierValue = (plan?: VpnPlan) =>
  plan?.published?.tier ?? plan?.draft?.tier ?? plan?.tier ?? 0;
const user = useUserStore();
const canView = computed(() => user.permission['vpn:plan:view'] === true);
const canCreate = computed(() => user.permission['vpn:plan:create'] === true);
const canEdit = computed(() => user.permission['vpn:plan:edit'] === true);
const canPublish = computed(() => user.permission['vpn:plan:publish'] === true);
const canRetire = computed(() => user.permission['vpn:plan:retire'] === true);
const canGrant = computed(() => user.permission['vpn:subscription:grant'] === true);
const grantPlanId = ref('');
const grantVersion = ref<PlanVersion>();
const closeGrant = () => {
  grantPlanId.value = '';
  grantVersion.value = undefined;
};
const listFailed = ref(false);
const historyFailed = ref(false);
const statusCounts = ref<PlanStatusCounts>();
const emptyPage: PlanPageResult = { records: [], total: 0 };
let planRead: AbortController | undefined;
let historyRead: AbortController | undefined;
const plans = usePagedList({
  createInitialQuery: (): PlanListQuery => ({ keyword: '', status: 'all' }),
  fetcher: async (current, size, query) => {
    planRead?.abort();
    listFailed.value = false;
    if (!canView.value) return emptyPage;
    const request = new AbortController();
    planRead = request;
    try {
      return (await listPlans(current, size, request.signal, query)).data.data;
    } catch (error) {
      if (!request.signal.aborted) listFailed.value = true;
      throw error;
    }
  },
  resolveResponse: result => {
    statusCounts.value = result.statusCounts;
    return result;
  },
});
const { data: rows, page, loading: listing } = plans;

const statusFilter = ref<PlanFilterKey>('all');
const keyword = ref('');
let keywordTimer: ReturnType<typeof setTimeout> | undefined;
let suppressKeywordWatch = false;
const hasFilters = computed(() => statusFilter.value !== 'all' || keyword.value !== '');
const searchFilters = () => {
  clearTimeout(keywordTimer);
  if (canView.value) {
    return plans.search({ keyword: keyword.value, status: statusFilter.value });
  }
};
const resetFilterRefs = () => {
  clearTimeout(keywordTimer);
  suppressKeywordWatch = keyword.value !== '';
  statusFilter.value = 'all';
  keyword.value = '';
};
const clearFilters = () => {
  resetFilterRefs();
  if (canView.value) return plans.reset();
};
const handleStatusFilterChange = () => {
  void searchFilters();
};
const triggerKeywordSearch = () => {
  void searchFilters();
};
const toggleStatusFilter = (key: string) => {
  statusFilter.value = key === 'all' || statusFilter.value === key ? 'all' : (key as PlanFilterKey);
  void searchFilters();
};
watch(keyword, (next, prev) => {
  if (suppressKeywordWatch) {
    suppressKeywordWatch = false;
    return;
  }
  if (next === prev) return;
  clearTimeout(keywordTimer);
  keywordTimer = setTimeout(() => {
    void searchFilters();
  }, 300);
});

const metricItems = computed<MetricStripItem[]>(() => [
  {
    key: 'all',
    label: t('vpn.plan.kpiTotal'),
    value: statusCounts.value?.all ?? page.value.total,
    hint: t('vpn.plan.kpiTotalHint'),
    tone: 'primary',
  },
  {
    key: 'published',
    label: t('vpn.plan.kpiPublished'),
    value: statusCounts.value?.published ?? 0,
    hint: t('vpn.plan.kpiPublishedHint'),
    tone: 'success',
  },
  {
    key: 'has_draft',
    label: t('vpn.plan.kpiDraft'),
    value: statusCounts.value?.hasDraft ?? 0,
    hint: t('vpn.plan.kpiDraftHint'),
    tone: 'info',
  },
  {
    key: 'retired',
    label: t('vpn.plan.kpiRetired'),
    value: statusCounts.value?.retired ?? 0,
    hint: t('vpn.plan.kpiRetiredHint'),
    tone: 'warning',
  },
]);

const statusTabs = computed(() => [
  { value: 'all' as const, label: t('vpn.plan.filterAll') },
  { value: 'published' as const, label: t('vpn.plan.states.published') },
  { value: 'has_draft' as const, label: t('vpn.plan.filterHasDraft') },
  { value: 'retired' as const, label: t('vpn.plan.states.retired') },
]);

const rowActionItems = (row: VpnPlan) => {
  const items: Array<{ key: string; label: string }> = [
    { key: 'detail', label: t('vpn.plan.detail') },
  ];
  if (canGrant.value && row.state === 'published' && row.published) {
    items.push({ key: 'grant', label: t('vpn.plan.grantAction') });
  }
  if (canEdit.value && row.state !== 'retired') {
    items.push({
      key: 'edit',
      label: row.draft ? t('vpn.plan.editDraft') : t('vpn.plan.newDraft'),
    });
  }
  return items;
};

const handleRowAction = (key: string, row: VpnPlan) => {
  if (key === 'detail') showDetail(row.id);
  else if (key === 'grant' && row.published) {
    grantPlanId.value = row.id;
    grantVersion.value = row.published;
  } else if (key === 'edit') {
    openEditor(row);
  }
};

const history = usePagedList({
  createInitialQuery: () => ({ id: '' }),
  fetcher: async (current, size, { id }) => {
    historyRead?.abort();
    historyFailed.value = false;
    if (!id || !canView.value) return { records: [] as PlanVersion[], total: 0 };
    const request = new AbortController();
    historyRead = request;
    try {
      return (await listPlanVersions(id, current, size, request.signal)).data.data;
    } catch (error) {
      if (!request.signal.aborted) historyFailed.value = true;
      throw error;
    }
  },
  resolveResponse: result => result,
});
const { data: versions, page: historyPage, loading: historyLoading } = history;
const showGrant = (versionId: string) => {
  if (
    canView.value &&
    canGrant.value &&
    detail.value?.state === 'published' &&
    !historyLoading.value
  ) {
    const matched = versions.value.find(version => version.id === versionId);
    if (matched) {
      grantPlanId.value = detailID.value;
      grantVersion.value = matched;
    }
  }
};
let detailRequest: AbortController | undefined;
const remote = useRemoteDetail(async (id: string) => {
  detailRequest?.abort();
  const request = new AbortController();
  detailRequest = request;
  return (await getPlan(id, { signal: request.signal })).data.data;
});
const { data: detail, loading: detailLoading, failed: detailFailed } = remote;
const previewMode = ref<'draft' | 'published'>('published');
const previewVersion = computed(() => detail.value?.[previewMode.value]);
const previewModeOptions = computed(() => {
  const options: Array<{ value: 'published' | 'draft'; label: string }> = [];
  if (detail.value?.published) {
    options.push({ value: 'published', label: t('vpn.plan.publishedVersionLabel') });
  }
  if (detail.value?.draft) {
    options.push({ value: 'draft', label: t('vpn.plan.draftLabel') });
  }
  return options;
});
const overviewVersions = computed(() => [
  {
    key: 'published' as const,
    label: t('vpn.plan.publishedVersionLabel'),
    version: detail.value?.published,
  },
  { key: 'draft' as const, label: t('vpn.plan.draftCol'), version: detail.value?.draft },
]);
const quotaDiffText = computed(() => {
  const pub = detail.value?.published;
  const dr = detail.value?.draft;
  if (!pub || !dr) return '';
  if (pub.quotaBytes !== dr.quotaBytes) {
    return t('vpn.plan.specDiffPrefix', {
      from: formatBytes(pub.quotaBytes),
      to: formatBytes(dr.quotaBytes),
    });
  }
  if (
    pub.durationDays !== dr.durationDays ||
    pub.name !== dr.name ||
    (pub.tier ?? 0) !== (dr.tier ?? 0)
  ) {
    return t('vpn.plan.specDiffHint');
  }
  return '';
});
watch(detail, plan => {
  previewMode.value = plan?.published ? 'published' : 'draft';
});
const inboundText = (version: PlanVersion) => {
  const scope = version.inboundScope;
  if (!scope) return t(version.publishedAt ? 'vpn.plan.inboundLegacy' : 'vpn.plan.inboundUnset');
  return `${scope.protocol} · ${scope.nodes.map(node => node.tag).join(', ')}`;
};
const inboundDiffText = computed(() => {
  const draft = detail.value?.draft?.inboundScope;
  const published = detail.value?.published?.inboundScope;
  if (!draft || !published) return '';
  const added = draft.nodes.filter(node => !published.nodes.some(previous => previous.id === node.id));
  const removed = published.nodes.filter(node => !draft.nodes.some(current => current.id === node.id));
  const changes = [];
  if (added.length) changes.push(t('vpn.plan.inboundAdded', { tags: added.map(node => node.tag).join(', ') }));
  if (removed.length) changes.push(t('vpn.plan.inboundRemoved', { tags: removed.map(node => node.tag).join(', ') }));
  return changes.join(' · ');
});
const planDisplayItems = (terms: PlanVersion) => [
  {
    label: t('vpn.plan.durationLabel'),
    value: t('vpn.plan.daysValue', { days: terms.durationDays }),
  },
  { label: t('vpn.plan.trafficLabel'), value: formatBytes(terms.quotaBytes) },
  { label: t('vpn.plan.inboundNodes'), value: inboundText(terms) },
  {
    label: t('vpn.plan.tierLabel'),
    value:
      (terms.tier ?? 0) > 0
        ? t('vpn.plan.tierValue', { tier: terms.tier })
        : t('vpn.plan.tierUnranked'),
  },
];
const detailID = ref('');
const editorOpen = ref(false);
const editing = ref<VpnPlan>();
const editorConflict = ref(false);
const editorConflictMessage = ref('');
const reloadingEditor = ref(false);
const editorTitle = computed(() => {
  if (!editing.value) return t('vpn.plan.createButton');
  if (!editing.value.draft) return t('vpn.plan.newDraft');
  return t('vpn.plan.editDraftTitle', { version: versionLabel(editing.value.draft) });
});
const form = ref<FormInstance>();
const fields = reactive({
  code: '', name: '', durationDays: 30, quotaBytes: '', tier: 0,
  inboundSelection: undefined as PlanInboundSelection | undefined,
});
const { dirty: editorFormDirty, markClean: markEditorClean } = useFormDirty(
  () => ({
    code: fields.code,
    name: fields.name,
    durationDays: fields.durationDays,
    quotaBytes: fields.quotaBytes,
    tier: fields.tier,
    inboundSelection: fields.inboundSelection,
  }),
  { enabled: () => editorOpen.value }
);
const editorDirty = computed(() => editorOpen.value && editorFormDirty.value);
const rules = computed<FormRules<typeof fields>>(() => ({
  code: [
    {
      required: true,
      pattern: /^[a-z][a-z0-9_-]{1,31}$/,
      message: t('vpn.plan.rules.codePattern'),
    },
  ],
  name: [{ required: true, max: 80, message: t('vpn.plan.rules.nameRequired') }],
  durationDays: [
    {
      required: true,
      type: 'integer',
      min: 1,
      max: 3650,
      message: t('vpn.plan.rules.durationRange'),
    },
  ],
  quotaBytes: [
    {
      validator: (_rule, value: string, callback) => {
        const valid =
          /^[1-9][0-9]{0,18}$/.test(value) && (value.length < 19 || value <= '9223372036854775807');
        callback(valid ? undefined : new Error(t('vpn.plan.rules.quotaPositive')));
      },
    },
  ],
  tier: [
    {
      type: 'integer',
      min: 0,
      max: 1000000,
      message: t('vpn.plan.rules.tierRange'),
    },
  ],
}));
const submitting = ref(false);
let activeWrite: AbortController | undefined;
let session = 0;

const showDetail = (id: string) => {
  if (!id || !canView.value) return;
  if (detailID.value !== id) closeGrant();
  detailID.value = id;
  versions.value = [];
  historyPage.value.total = 0;
  void remote.load(id);
  void history.search({ id });
};

const closeDetail = (open = false) => {
  if (!open) closeGrant();
  if (open) return;
  detailRequest?.abort();
  detailID.value = '';
  remote.clear();
  versions.value = [];
  historyPage.value.total = 0;
  void history.reset();
};

const openEditor = (plan?: VpnPlan) => {
  if (submitting.value) return;
  if (plan ? !canEdit.value || plan.state === 'retired' : !canCreate.value) return;
  editing.value = plan;
  editorConflict.value = false;
  editorConflictMessage.value = '';
  const version = plan?.draft ?? plan?.published;
  Object.assign(fields, {
    code: plan?.code ?? '',
    name: version?.name ?? '',
    durationDays: version?.durationDays ?? 30,
    quotaBytes: version?.quotaBytes ?? '',
    tier: version?.tier ?? plan?.tier ?? 0,
    inboundSelection: toInboundSelection(version),
  });
  markEditorClean();
  editorOpen.value = true;
};

const toInboundSelection = (version?: PlanVersion): PlanInboundSelection | undefined => {
  const scope = version?.inboundScope;
  return scope ? { panelId: scope.panelId, inboundIds: scope.nodes.map(node => node.id) } : undefined;
};

const reloadEditor = async () => {
  const previous = editing.value;
  if (!previous || !canView.value || !canEdit.value || reloadingEditor.value) return;
  const startedIn = session;
  reloadingEditor.value = true;
  try {
    const { data } = await getPlan(previous.id, { silentError: true });
    if (startedIn !== session || !editorOpen.value || editing.value !== previous) return;
    const plan = data.data;
    if (detailID.value === plan.id) {
      detail.value = plan;
      void history.refresh();
    }
    if (plan.state === 'retired') {
      editing.value = plan;
      editorConflict.value = false;
      editorConflictMessage.value = '';
      showErrorMessage(t('vpn.plan.errors.retiredCannotSave'));
      return;
    }
    editing.value = plan;
    editorConflict.value = false;
    editorConflictMessage.value = '';
    showInfoMessage(t('vpn.plan.errors.latestReloadedHint'));
    const latestVersion = plan.draft ?? plan.published;
    markEditorClean({
      code: plan.code,
      name: latestVersion?.name ?? '',
      durationDays: latestVersion?.durationDays ?? 30,
      quotaBytes: latestVersion?.quotaBytes ?? '',
      tier: latestVersion?.tier ?? plan.tier ?? 0,
      inboundSelection: toInboundSelection(latestVersion),
    });
  } catch (error) {
    if (startedIn === session && editorOpen.value && editing.value === previous)
      showErrorMessage(
        error instanceof BladeBusinessError ? error.message : t('vpn.plan.errors.reloadFailed')
      );
  } finally {
    if (startedIn === session) reloadingEditor.value = false;
  }
};

const write = async (
  submit: (signal: AbortSignal) => Promise<VpnPlan>,
  message: string,
  reportError: (error?: BladeBusinessError) => void
) => {
  if (submitting.value) return false;
  const request = new AbortController();
  activeWrite = request;
  submitting.value = true;
  try {
    const plan = await submit(request.signal);
    if (activeWrite !== request) return false;
    showSuccessMessage(message);
    void plans.refresh();
    if (detailID.value === plan.id) {
      detail.value = plan;
      void history.refresh();
    }
    return true;
  } catch (error) {
    if (activeWrite === request)
      reportError(error instanceof BladeBusinessError ? error : undefined);
    return false;
  } finally {
    if (activeWrite === request) {
      submitting.value = false;
      activeWrite = undefined;
    }
  }
};

const saveEditor = async () => {
  if (submitting.value || !form.value || editorConflict.value) return;
  const startedIn = session;
  const plan = editing.value;
  if (!(plan ? canEdit.value : canCreate.value)) return;
  const valid = await form.value.validate().catch(() => false);
  if (!valid || startedIn !== session || !editorOpen.value || editing.value !== plan) return;
  const { code, name, durationDays, quotaBytes, tier } = fields;
  const terms: PlanTerms = { name, durationDays, quotaBytes, tier: tier ?? 0 };
  const saved = await write(
    async signal =>
      (plan
        ? await savePlanDraft({ ...terms, id: plan.id, revision: plan.revision, inboundSelection: fields.inboundSelection }, signal)
        : await createPlan({ ...terms, code }, signal)
      ).data.data,
    plan ? t('vpn.plan.draftSaved') : t('vpn.plan.created'),
    error => {
      const msg = error?.message || t('vpn.plan.errors.saveDraftFailed');
      const isConflict = matchesVpnBackendMessage(error?.message, 'planChanged', 'includes');
      editorConflict.value = isConflict;
      if (isConflict) {
        editorConflictMessage.value = msg;
      } else {
        showErrorMessage(msg);
      }
    }
  );
  if (saved && startedIn === session) editorOpen.value = false;
};

const handlePlanStateAction = async (action: 'publish' | 'retire', plan: VpnPlan) => {
  const startedIn = session;
  const publishing = action === 'publish';
  const title = publishing ? t('vpn.plan.publishDraft') : t('vpn.plan.retirePlan');
  const name = plan.published?.name ?? plan.draft?.name ?? plan.code;
  const draft = plan.draft;
  if (submitting.value || (publishing && !draft)) return;
  const confirmed = await confirmAction({
    title,
    message:
      publishing && draft
        ? t('vpn.plan.publishConfirmMessage', {
            name,
            version: versionLabel(draft),
            draftName: draft.name,
            days: draft.durationDays,
            quota: formatBytes(draft.quotaBytes),
          })
        : t('vpn.plan.retireConfirmMessage', { name }),
    type: 'warning',
    confirmText: title,
    danger: !publishing,
  });
  if (!confirmed) return;
  if (
    startedIn !== session ||
    detail.value !== plan ||
    !(publishing ? canPublish.value : canRetire.value)
  )
    return;
  const submit = publishing ? publishPlan : retirePlan;
  void write(
    async signal => (await submit({ id: plan.id, revision: plan.revision }, signal)).data.data,
    publishing ? t('vpn.plan.publishedSuccess') : t('vpn.plan.retiredSuccess'),
    error => {
      const msg = error?.message || t('vpn.plan.errors.actionFailed');
      if (matchesVpnBackendMessage(error?.message, 'planChanged', 'includes')) {
        void notifyConflictReload({
          message: msg,
          onReload: () => {
            showDetail(plan.id);
            void plans.refresh();
          },
        });
      } else {
        showErrorMessage(msg);
      }
    }
  );
};

const clearWrite = () => {
  session += 1;
  activeWrite?.abort();
  activeWrite = undefined;
  submitting.value = false;
  reloadingEditor.value = false;
  editorOpen.value = false;
};

watch(
  [
    canView,
    canCreate,
    canEdit,
    canPublish,
    canRetire,
    () => user.userInfo?.userId,
    () => user.userInfo?.tenantId,
    () => user.userInfo?.roleId,
  ],
  () => {
    clearWrite();
    closeDetail();
    resetFilterRefs();
    statusCounts.value = undefined;
    rows.value = [];
    page.value.total = 0;
    void plans.reset();
  },
  { immediate: true, flush: 'sync' }
);
onScopeDispose(() => {
  clearTimeout(keywordTimer);
  clearWrite();
  planRead?.abort();
  detailRequest?.abort();
  historyRead?.abort();
});
</script>

<style scoped>
.plan-search-input {
  width: min(16rem, 100%);
}

.plan-title {
  color: var(--saber-text-primary);
}

.plan-code-row,
.plan-spec-cell {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
  flex-wrap: wrap;
}

.plan-versions {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr));
  gap: var(--saber-space-3);
  margin-bottom: var(--saber-space-4);
}

.plan-version {
  display: grid;
  gap: var(--saber-space-2);
  min-width: 0;
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  overflow-wrap: anywhere;
}

.plan-version--draft {
  border-color: var(--el-color-primary-light-5);
  background: var(--saber-surface-muted);
}

.plan-version__top,
.plan-version__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.plan-version__name {
  color: var(--saber-text-primary);
}

.plan-version h3,
.plan-note {
  margin: 0;
  color: var(--saber-text-secondary);
}

.plan-version h3 {
  font-size: var(--saber-font-size-sm);
}

.plan-card-preview {
  max-width: 360px;
  margin-block: var(--saber-space-3);
}

.plan-tier-field {
  display: grid;
  gap: var(--saber-space-2);
  width: 100%;
}
</style>
