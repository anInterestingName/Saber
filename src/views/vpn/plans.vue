<template>
  <page-container
    layout="workspace"
    :title="t('route.vpnPlans')"
    :description="t('vpn.plan.pageDesc')"
    :show-breadcrumb="false"
  >
    <template v-if="canView && page.total > 0" #status>
      <el-tag type="info" effect="plain" class="saber-mono">
        {{ t('vpn.plan.totalCountTag', { count: page.total }) }}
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
      <vpn-metric-strip
        v-if="canView"
        :items="metricItems"
        :active-key="statusFilter"
        @select="toggleStatusFilter"
      />

      <list-panel v-if="canView" title="">
        <template #actions>
          <div class="plan-filter-pills" role="group">
            <el-button
              v-for="tab in statusTabs"
              :key="tab.key"
              size="small"
              round
              :type="statusFilter === tab.key ? 'primary' : 'default'"
              :plain="statusFilter !== tab.key"
              @click="statusFilter = tab.key"
            >
              {{ tab.label }}
            </el-button>
          </div>
        </template>
        <template #tools>
          <el-input
            v-model.trim="keyword"
            :prefix-icon="Search"
            :placeholder="t('vpn.plan.searchPlaceholder')"
            clearable
            class="plan-search-input"
          />
          <el-button v-if="hasFilters" @click="clearFilters">
            {{ t('vpn.common.clearFilters') }}
          </el-button>
        </template>

        <el-alert
          v-if="listFailed"
          type="warning"
          :title="t('vpn.plan.listFailed')"
          :closable="false"
        >
          <el-button link type="primary" @click="plans.refresh()">{{
            t('vpn.plan.retry')
          }}</el-button>
        </el-alert>

        <div ref="tableContainer">
          <el-table
            v-loading="listing"
            :data="filteredRows"
            row-key="id"
            :empty-text="
              hasFilters && rows.length > 0 ? t('vpn.common.filterEmpty') : t('vpn.plan.empty')
            "
          >
            <el-table-column :label="t('vpn.plan.planCol')" min-width="210" show-overflow-tooltip>
              <template #default="{ row }">
                <strong class="plan-title">{{
                  (row.published ?? row.draft)?.name || row.code
                }}</strong>
                <div class="plan-code-row">
                  <span class="plan-note saber-mono">{{ row.code }}</span>
                  <el-tooltip :content="t('vpn.common.copy')" placement="top">
                    <el-button
                      link
                      type="primary"
                      size="small"
                      :icon="CopyDocument"
                      :aria-label="
                        t('common.fieldValue.copyAria', { label: t('vpn.plan.codeLabel') })
                      "
                      @click="copyToClipboard(row.code)"
                    />
                  </el-tooltip>
                </div>
              </template>
            </el-table-column>

            <el-table-column :label="t('common.status')" min-width="115">
              <template #default="{ row }">
                <vpn-status-tag
                  :type="stateTones[row.state]"
                  :label="t(`vpn.plan.states.${row.state}`)"
                />
              </template>
            </el-table-column>

            <el-table-column :label="t('vpn.plan.publishedVersionCol')" min-width="210">
              <template #default="{ row }">
                <div v-if="row.published" class="plan-spec-cell">
                  <el-tag size="small" effect="plain" class="saber-mono">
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
                  <el-tag size="small" type="primary" effect="light" class="saber-mono">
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
              :width="actionsColumnWidth"
              fixed="right"
              align="center"
            >
              <template #default="{ row }">
                <row-actions
                  :actions="rowActionItems(row as VpnPlan)"
                  :max-inline="compactRows ? 1 : 3"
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
        <vpn-status-tag
          :type="stateTones[detail.state]"
          :label="t(`vpn.plan.states.${detail.state}`)"
        />
      </template>
      <template v-if="detail">
        <el-alert v-if="detailError" type="warning" :title="detailError" :closable="false">
          <el-button link type="primary" @click="showDetail(detailID)">
            {{ t('vpn.plan.refreshPlan') }}
          </el-button>
        </el-alert>

        <div class="plan-versions">
          <section
            v-for="item in overviewVersions"
            :key="item.key"
            class="plan-version"
            :class="{ 'plan-version--draft': item.key === 'draft' && item.version }"
          >
            <div class="plan-version__top">
              <h3>{{ item.label }}</h3>
              <vpn-status-tag
                v-if="item.version"
                :type="item.key === 'published' ? 'success' : 'primary'"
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
                <el-tag
                  v-if="item.key === 'draft' && quotaDiffText"
                  size="small"
                  type="primary"
                  effect="plain"
                  class="saber-mono"
                >
                  {{ quotaDiffText }}
                </el-tag>
              </div>
            </template>
            <span v-else class="plan-note">{{
              t('vpn.plan.emptyVersionPrefix', { label: item.label })
            }}</span>
          </section>
        </div>

        <list-panel v-if="previewVersion" :title="t('vpn.plan.cardPreviewTitle')" compact>
          <el-radio-group v-model="previewMode" :aria-label="t('vpn.plan.previewModeAria')">
            <el-radio-button v-if="detail.published" value="published">
              {{ t('vpn.plan.publishedVersionLabel') }}
            </el-radio-button>
            <el-radio-button v-if="detail.draft" value="draft">
              {{ t('vpn.plan.draftLabel') }}
            </el-radio-button>
          </el-radio-group>
          <entitlement-card
            class="plan-card-preview"
            :title="previewVersion.name"
            :items="planDisplayItems(previewVersion)"
          />
          <p class="plan-note">
            {{ t('vpn.plan.previewNote', { version: versionLabel(previewVersion) }) }}
          </p>
        </list-panel>

        <list-panel :title="t('vpn.plan.publishedHistoryTitle')" compact>
          <template #tools>
            <el-button :loading="historyLoading" @click="history.refresh()">
              {{ t('vpn.plan.refreshHistory') }}
            </el-button>
          </template>
          <el-alert
            v-if="historyFailed"
            type="warning"
            :title="t('vpn.plan.historyFailed')"
            :closable="false"
          >
            <el-button link type="primary" @click="history.refresh()">
              {{ t('vpn.plan.retry') }}
            </el-button>
          </el-alert>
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
            <el-table-column :label="t('vpn.plan.versionIdCol')" min-width="200">
              <template #default="{ row }">
                <div class="plan-code-row">
                  <span class="saber-mono plan-version-id">{{ row.id }}</span>
                  <el-tooltip :content="t('vpn.common.copy')" placement="top">
                    <el-button
                      link
                      type="primary"
                      size="small"
                      :icon="CopyDocument"
                      :aria-label="
                        t('common.fieldValue.copyAria', { label: t('vpn.plan.versionIdCol') })
                      "
                      @click="copyToClipboard(row.id)"
                    />
                  </el-tooltip>
                </div>
              </template>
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
              :width="historyActionsColumnWidth"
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
          @click="confirmAction('publish', detail)"
        >
          {{ t('vpn.plan.publishDraft') }}
        </el-button>
        <el-button
          v-if="canRetire && detail.published && detail.state !== 'retired'"
          type="danger"
          :disabled="submitting"
          @click="confirmAction('retire', detail)"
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
      :confirm-disabled="editorConflict"
      :loading="reloadingEditor"
      :submitting="submitting"
      destroy-on-close
      @confirm="saveEditor"
    >
      <el-alert
        v-if="editorError"
        class="plan-editor-error"
        type="warning"
        :title="editorError"
        :closable="false"
      >
        <el-button
          v-if="editorConflict && canView"
          link
          type="primary"
          :loading="reloadingEditor"
          @click="reloadEditor"
        >
          {{ t('vpn.plan.reloadLatestKeepInput') }}
        </el-button>
      </el-alert>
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
      </el-form>
    </form-dialog>
  </page-container>
</template>

<script setup lang="ts">
import dayjs from 'dayjs';
import { CopyDocument, Plus, Refresh, Search } from '@element-plus/icons-vue';
import { ElMessage, ElMessageBox, type FormInstance, type FormRules } from 'element-plus';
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
  type PlanTerms,
  type PlanVersion,
  type VpnPlan,
} from '@/api/vpn/plans';
import DetailDrawer from '@/components/detail-drawer/main.vue';
import EntitlementCard from '@/components/entitlement-card/main.vue';
import FormDialog from '@/components/form-dialog/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import RowActions from '@/components/row-actions/main.vue';
import { usePagedList } from '@/composables/usePagedList';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import { useUserStore } from '@/store/user';
import { copyToClipboard, formatBytes, matchesVpnBackendMessage } from './accountPresentation';
import VpnMetricStrip, { type VpnMetricItem } from './components/vpn-metric-strip.vue';
import VpnStatusTag from './components/vpn-status-tag.vue';
import VpnQuotaInput from './vpn-quota-input.vue';
import SubscriptionGrant from './subscription-grant.vue';
import { useVpnListWidth } from './useVpnListWidth';

type PlanFilterKey = 'all' | 'published' | 'has_draft' | 'retired';

const { t, locale } = useI18n();
const { container: tableContainer, width: tableWidth } = useVpnListWidth();
const compactRows = computed(() => tableWidth.value > 0 && tableWidth.value < 640);
const isEnglish = computed(() => locale.value === 'en');
const actionsColumnWidth = computed(() => {
  if (compactRows.value) {
    if (canGrant.value || canEdit.value) return isEnglish.value ? 156 : 136;
    return isEnglish.value ? 104 : 96;
  }
  if (canGrant.value && canEdit.value) return isEnglish.value ? 340 : 250;
  if (canEdit.value) return isEnglish.value ? 240 : 180;
  if (canGrant.value) return isEnglish.value ? 200 : 150;
  return isEnglish.value ? 104 : 96;
});
const historyActionsColumnWidth = computed(() => (isEnglish.value ? 128 : 96));
const stateTones = { draft: 'info', published: 'success', retired: 'warning' } as const;
const versionLabel = (version?: PlanVersion) => (version ? `V${version.number}` : '—');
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
const emptyPage = { records: [], total: 0 };
let planRead: AbortController | undefined;
let historyRead: AbortController | undefined;
const plans = usePagedList({
  createInitialQuery: () => ({}),
  fetcher: async (current, size) => {
    planRead?.abort();
    listFailed.value = false;
    if (!canView.value) return emptyPage;
    const request = new AbortController();
    planRead = request;
    try {
      return (await listPlans(current, size, request.signal)).data.data;
    } catch (error) {
      if (!request.signal.aborted) listFailed.value = true;
      throw error;
    }
  },
  resolveResponse: result => result,
});
const { data: rows, page, loading: listing } = plans;

const statusFilter = ref<PlanFilterKey>('all');
const keyword = ref('');
const hasFilters = computed(() => statusFilter.value !== 'all' || keyword.value !== '');
const clearFilters = () => {
  statusFilter.value = 'all';
  keyword.value = '';
};
const toggleStatusFilter = (key: string) => {
  statusFilter.value = key === 'all' || statusFilter.value === key ? 'all' : (key as PlanFilterKey);
};

const publishedCount = computed(() => rows.value.filter(row => row.state === 'published').length);
const pendingDraftCount = computed(
  () => rows.value.filter(row => row.draft && row.state !== 'retired').length
);
const retiredCount = computed(() => rows.value.filter(row => row.state === 'retired').length);

const metricItems = computed<VpnMetricItem[]>(() => [
  {
    key: 'all',
    label: t('vpn.plan.kpiTotal'),
    value: page.value.total || rows.value.length,
    hint: t('vpn.plan.kpiTotalHint'),
    tone: 'primary',
  },
  {
    key: 'published',
    label: t('vpn.plan.kpiPublished'),
    value: publishedCount.value,
    hint: t('vpn.plan.kpiPublishedHint'),
    tone: 'success',
  },
  {
    key: 'has_draft',
    label: t('vpn.plan.kpiDraft'),
    value: pendingDraftCount.value,
    hint: t('vpn.plan.kpiDraftHint'),
    tone: 'info',
  },
  {
    key: 'retired',
    label: t('vpn.plan.kpiRetired'),
    value: retiredCount.value,
    hint: t('vpn.plan.kpiRetiredHint'),
    tone: 'warning',
  },
]);

const statusTabs = computed(() => [
  { key: 'all' as const, label: t('vpn.plan.filterAll') },
  { key: 'published' as const, label: t('vpn.plan.states.published') },
  { key: 'has_draft' as const, label: t('vpn.plan.filterHasDraft') },
  { key: 'retired' as const, label: t('vpn.plan.states.retired') },
]);

const filteredRows = computed(() => {
  const term = keyword.value.toLowerCase();
  return rows.value.filter(row => {
    if (statusFilter.value === 'published' && row.state !== 'published') return false;
    if (statusFilter.value === 'has_draft' && !(row.draft && row.state !== 'retired')) return false;
    if (statusFilter.value === 'retired' && row.state !== 'retired') return false;
    if (!term) return true;
    const title = (row.published ?? row.draft)?.name || '';
    return `${title} ${row.code}`.toLowerCase().includes(term);
  });
});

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
    if (!id || !canView.value) return emptyPage;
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
const remote = useRemoteDetail(async (id: string) => (await getPlan(id)).data.data);
const { data: detail, loading: detailLoading, failed: detailFailed } = remote;
const previewMode = ref<'draft' | 'published'>('published');
const previewVersion = computed(() => detail.value?.[previewMode.value]);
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
  if (pub.durationDays !== dr.durationDays || pub.name !== dr.name) {
    return t('vpn.plan.specDiffHint');
  }
  return '';
});
watch(detail, plan => {
  previewMode.value = plan?.published ? 'published' : 'draft';
});
const planDisplayItems = (terms: PlanTerms) => [
  {
    label: t('vpn.plan.durationLabel'),
    value: t('vpn.plan.daysValue', { days: terms.durationDays }),
  },
  { label: t('vpn.plan.trafficLabel'), value: formatBytes(terms.quotaBytes) },
];
const detailID = ref('');
const editorOpen = ref(false);
const editing = ref<VpnPlan>();
const editorError = ref('');
const editorConflict = ref(false);
const reloadingEditor = ref(false);
const detailError = ref('');
const editorTitle = computed(() => {
  if (!editing.value) return t('vpn.plan.createButton');
  if (!editing.value.draft) return t('vpn.plan.newDraft');
  return t('vpn.plan.editDraftTitle', { version: versionLabel(editing.value.draft) });
});
const form = ref<FormInstance>();
const fields = reactive({ code: '', name: '', durationDays: 30, quotaBytes: '' });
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
}));
const submitting = ref(false);
let activeWrite: AbortController | undefined;
let session = 0;

const showDetail = (id: string) => {
  if (!id || !canView.value) return;
  if (detailID.value !== id) closeGrant();
  detailID.value = id;
  detailError.value = '';
  versions.value = [];
  historyPage.value.total = 0;
  void remote.load(id);
  void history.search({ id });
};

const closeDetail = (open = false) => {
  if (!open) closeGrant();
  if (open) return;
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
  editorError.value = '';
  editorConflict.value = false;
  const version = plan?.draft ?? plan?.published;
  Object.assign(fields, {
    code: plan?.code ?? '',
    name: version?.name ?? '',
    durationDays: version?.durationDays ?? 30,
    quotaBytes: version?.quotaBytes ?? '',
  });
  editorOpen.value = true;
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
      editorError.value = t('vpn.plan.errors.retiredCannotSave');
      return;
    }
    editing.value = plan;
    editorConflict.value = false;
    editorError.value = t('vpn.plan.errors.latestReloadedHint');
  } catch (error) {
    if (startedIn === session && editorOpen.value && editing.value === previous)
      editorError.value =
        error instanceof BladeBusinessError ? error.message : t('vpn.plan.errors.reloadFailed');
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
    ElMessage.success(message);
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
  const { code, name, durationDays, quotaBytes } = fields;
  const terms: PlanTerms = { name, durationDays, quotaBytes };
  editorError.value = '';
  const saved = await write(
    async signal =>
      (plan
        ? await savePlanDraft({ ...terms, id: plan.id, revision: plan.revision }, signal)
        : await createPlan({ ...terms, code }, signal)
      ).data.data,
    plan ? t('vpn.plan.draftSaved') : t('vpn.plan.created'),
    error => {
      editorError.value = error?.message || t('vpn.plan.errors.saveDraftFailed');
      editorConflict.value = matchesVpnBackendMessage(error?.message, 'planChanged', 'includes');
    }
  );
  if (saved && startedIn === session) editorOpen.value = false;
};

const confirmAction = async (action: 'publish' | 'retire', plan: VpnPlan) => {
  const startedIn = session;
  const publishing = action === 'publish';
  const title = publishing ? t('vpn.plan.publishDraft') : t('vpn.plan.retirePlan');
  const name = plan.published?.name ?? plan.draft?.name ?? plan.code;
  const draft = plan.draft;
  if (submitting.value || (publishing && !draft)) return;
  try {
    await ElMessageBox.confirm(
      publishing && draft
        ? t('vpn.plan.publishConfirmMessage', {
            name,
            version: versionLabel(draft),
            draftName: draft.name,
            days: draft.durationDays,
            quota: formatBytes(draft.quotaBytes),
          })
        : t('vpn.plan.retireConfirmMessage', { name }),
      title,
      {
        type: 'warning',
        confirmButtonText: title,
        confirmButtonType: publishing ? 'primary' : 'danger',
        autofocus: false,
      }
    );
  } catch {
    return;
  }
  if (
    startedIn !== session ||
    detail.value !== plan ||
    !(publishing ? canPublish.value : canRetire.value)
  )
    return;
  const submit = publishing ? publishPlan : retirePlan;
  detailError.value = '';
  void write(
    async signal => (await submit({ id: plan.id, revision: plan.revision }, signal)).data.data,
    publishing ? t('vpn.plan.publishedSuccess') : t('vpn.plan.retiredSuccess'),
    error => (detailError.value = error?.message || t('vpn.plan.errors.actionFailed'))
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
    clearFilters();
    rows.value = [];
    page.value.total = 0;
    void plans.reset();
  },
  { immediate: true, flush: 'sync' }
);
onScopeDispose(() => {
  clearWrite();
  planRead?.abort();
  historyRead?.abort();
});
</script>

<style scoped>
.plan-filter-pills {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.plan-filter-pills .el-button + .el-button {
  margin-left: 0;
}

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

.plan-version-id {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
}

.plan-editor-error {
  margin-bottom: var(--saber-space-3);
}

.plan-card-preview {
  max-width: 360px;
  margin-block: var(--saber-space-3);
}
</style>
