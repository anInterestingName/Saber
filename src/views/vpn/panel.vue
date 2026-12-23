<template>
  <page-container
    layout="workspace"
    :title="t('route.vpnPanel')"
    :description="t('vpn.panel.pageDesc')"
    :show-breadcrumb="false"
  >
    <template v-if="canView && (statusCounts?.all ?? page.total) > 0" #status>
      <el-tag type="info" effect="plain" class="saber-mono">
        {{ t('vpn.panel.totalCountTag', { count: statusCounts?.all ?? page.total }) }}
      </el-tag>
    </template>
    <template v-if="canView || canEdit" #actions>
      <el-button v-if="canView" :icon="Refresh" :loading="listing" @click="reloadList">
        {{ t('common.refresh') }}
      </el-button>
      <el-button v-if="canEdit" type="primary" :icon="Plus" @click="openEditor()">
        {{ t('vpn.panel.addButton') }}
      </el-button>
    </template>

    <el-result v-if="!canView" icon="warning" :title="t('vpn.panelViewDenied')" />
    <template v-else>
      <metric-strip
        :items="metricItems"
        :active-key="statusFilter"
        @select="toggleStatusFilter"
      />

      <list-panel
        :failed="!!listError"
        :loading="listing"
        :error-text="listError || t('vpn.panel.errors.listUnavailable')"
        @retry="reloadList"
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
            :placeholder="t('vpn.panel.searchPlaceholder')"
            clearable
            class="panel-search-input"
            @keyup.enter="triggerKeywordSearch"
            @clear="triggerKeywordSearch"
          />
          <el-button v-if="hasFilters" @click="clearFilters">
            {{ t('vpn.common.clearFilters') }}
          </el-button>
        </template>

        <div>
          <el-table v-loading="listing" :data="rows" row-key="id">
            <template #empty>
              <span v-if="listing" role="status">{{ t('vpn.panel.loading') }}</span>
              <div v-else-if="hasFilters" class="panel-list-error">
                <span>{{ t('vpn.common.filterEmpty') }}</span>
                <el-button link type="primary" @click="clearFilters">
                  {{ t('vpn.common.clearFilters') }}
                </el-button>
              </div>
              <span v-else>{{ t('vpn.panel.empty') }}</span>
            </template>

            <el-table-column :label="t('vpn.panel.nameCol')" min-width="200">
              <template #default="{ row }">
                <strong class="panel-name">
                  <button
                    type="button"
                    class="saber-table-link"
                    @click="handleRowAction('detail', row as VpnPanel)"
                  >
                    {{ row.name }}
                  </button>
                </strong>
                <div class="panel-key-row">
                  <copy-chip :value="row.key" :label="t('vpn.panel.panelKeyLabel')" plain />
                </div>
              </template>
            </el-table-column>

            <el-table-column
              key="origin"
              :label="t('vpn.panel.originProtocolCol')"
              min-width="230"
            >
              <template #default="{ row }">
                <div class="panel-origin-row">
                  <copy-chip
                    :value="row.origin"
                    :label="t('vpn.panel.httpsOriginLabel')"
                    plain
                    max-width="15rem"
                  />
                </div>
                <div class="panel-meta">
                  <el-tag
                    v-if="row.createProtocol"
                    size="small"
                    type="info"
                    effect="plain"
                    class="saber-mono"
                  >
                    {{ row.createProtocol.toUpperCase() }}
                  </el-tag>
                  <span v-else>{{ t('vpn.panel.unconfigured') }}</span>
                </div>
              </template>
            </el-table-column>

            <el-table-column
              key="enabled"
              :label="t('vpn.panel.configStatusCol')"
              min-width="115"
            >
              <template #default="{ row }">
                <status-tag
                  :tone="row.enabled ? 'success' : 'neutral'"
                  :label="row.enabled ? t('common.enabled') : t('common.disabled')"
                />
              </template>
            </el-table-column>

            <el-table-column :label="t('vpn.panel.connectivityCol')" min-width="185">
              <template #default="{ row }">
                <div class="panel-probe-cell">
                  <status-tag
                    :tone="probing.has(row.id) ? 'primary' : probeTone(row.probe)"
                    :label="probing.has(row.id) ? t('vpn.panel.probing') : probeLabel(row.probe)"
                  />
                  <span v-if="row.probe?.version" class="panel-meta saber-mono">
                    v{{ row.probe.version }}
                  </span>
                  <el-tooltip
                    v-if="probeErrors.has(row.id)"
                    :content="probeErrors.get(row.id)"
                    placement="top"
                  >
                    <status-tag tone="warning" :label="t('vpn.panel.probeFailed')" />
                  </el-tooltip>
                </div>
              </template>
            </el-table-column>

            <el-table-column
              key="sampled"
              :label="t('vpn.panel.sampledAtCol')"
              min-width="175"
            >
              <template #default="{ row }">
                <span class="saber-mono">{{ timestampText(row.probe?.sampledAt) }}</span>
              </template>
            </el-table-column>

            <el-table-column
              :label="t('common.actions')"
              fixed="right"
              align="center"
              width="96"
            >
              <template #default="{ row }">
                <row-actions
                  :actions="rowActionItems(row as VpnPanel)"
                  @action="key => handleRowAction(key, row as VpnPanel)"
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
            :disabled="listing || !!listError"
            @change="reloadList"
          />
        </template>
      </list-panel>
    </template>

    <detail-drawer
      :model-value="!!selected"
      :title="detail?.name || selected?.name || t('vpn.panelDetail')"
      :subtitle="selected ? `${t('vpn.panelDetail')} · ${detail?.key || selected.key}` : undefined"
      size="lg"
      padding="compact"
      :loading="detailLoading"
      :failed="detailFailed"
      @update:model-value="closeDetail"
      @retry="retryDetail"
    >
      <template v-if="detail" #status>
        <status-tag
          :tone="detail.enabled ? 'success' : 'neutral'"
          :label="detail.enabled ? t('common.enabled') : t('common.disabled')"
        />
      </template>
      <el-tabs v-if="detail" v-model="detailTab" class="panel-tabs">
        <el-tab-pane :label="t('vpn.overview')" name="overview">
          <div class="panel-detail-overview">
            <detail-section :title="t('vpn.panel.basicConfigTitle')" variant="bordered" :columns="2">
              <field-value
                :label="t('vpn.panel.httpsOriginLabel')"
                :value="detail.origin"
                empty-text="—"
                mono
                copyable
              />
              <field-value
                :label="t('vpn.panel.createProtocolLabel')"
                :value="detail.createProtocol ? detail.createProtocol.toUpperCase() : ''"
                :empty-text="t('vpn.panel.unconfigured')"
                mono
              />
            </detail-section>
            <detail-section :title="t('vpn.panel.credentialsTitle')" variant="bordered" :columns="2">
              <field-value
                :label="t('vpn.panel.adminAccountLabel')"
                :value="detail.maskedUsername"
                empty-text="—"
                mono
              />
              <field-value :label="t('vpn.panel.credentialsStatusLabel')">
                <status-tag
                  :tone="detail.credentialsSet ? 'success' : 'neutral'"
                  :label="
                    detail.credentialsSet
                      ? t('vpn.panel.credentialsSet')
                      : t('vpn.panel.credentialsUnset')
                  "
                />
              </field-value>
            </detail-section>
            <detail-section :title="t('vpn.panel.recentProbeTitle')" variant="bordered" :columns="2">
              <field-value :label="t('vpn.panel.connectivityCol')">
                <div class="panel-probe-cell">
                  <status-tag
                    :tone="probing.has(detail.id) ? 'primary' : probeTone(detail.probe)"
                    :label="probing.has(detail.id) ? t('vpn.panel.probing') : probeLabel(detail.probe)"
                  />
                  <el-tooltip
                    v-if="probeErrors.has(detail.id)"
                    :content="probeErrors.get(detail.id)"
                    placement="top"
                  >
                    <status-tag tone="warning" :label="t('vpn.panel.probeFailed')" />
                  </el-tooltip>
                </div>
              </field-value>
              <field-value
                :label="t('vpn.panel.panelVersionLabel')"
                :value="detail.probe?.version"
                empty-text="—"
                mono
              />
              <field-value
                :label="t('vpn.panel.sampledAtCol')"
                :value="timestampText(detail.probe?.sampledAt)"
                mono
              />
            </detail-section>
          </div>
        </el-tab-pane>
        <el-tab-pane :label="t('vpn.inbounds.tab')" name="inbounds" lazy>
          <panel-inbounds
            v-if="detailTab === 'inbounds'"
            :key="`${detail.id}:${detail.revision}`"
            :panel-id="detail.id"
            :can-refresh="canProbe"
            :can-edit="canEdit"
          />
        </el-tab-pane>
        <el-tab-pane v-if="canViewBindings" :label="t('vpn.bindings')" name="bindings" lazy>
          <panel-plan-bindings
            :panel-id="detail.id"
            :panel-name="detail.name"
            :panel-enabled="detail.enabled"
          />
        </el-tab-pane>
        <el-tab-pane v-if="canViewAccounts" :label="t('vpn.accounts')" name="accounts" lazy>
          <account-workspace
            :panel-id="detail.id"
            :panel-name="detail.name"
            :panel-key="detail.key"
            :panel-enabled="detail.enabled"
          />
        </el-tab-pane>
      </el-tabs>
      <template #footer="{ close }">
        <div class="panel-detail-actions">
          <el-button @click="close">{{ t('common.close') }}</el-button>
          <template v-if="detail && detailTab === 'overview'">
            <el-button v-if="canEdit" type="danger" plain @click="openDelete(detail)">
              {{ t('common.delete') }}
            </el-button>
            <el-button
              v-if="canProbe"
              :loading="probing.has(detail.id)"
              :aria-busy="probing.has(detail.id)"
              @click="testConnection(detail.id)"
            >
              {{ probing.has(detail.id) ? t('vpn.panel.probing') : t('vpn.panel.testConnection') }}
            </el-button>
            <el-button v-if="canEdit" type="primary" @click="openEditor(detail)">
              {{ t('common.edit') }}
            </el-button>
          </template>
        </div>
      </template>
    </detail-drawer>

    <panel-editor
      v-if="canEdit"
      :key="scopeKey"
      v-model="editorOpen"
      :panel="editTarget"
      @saved="onSaved"
    />

    <app-dialog
      :model-value="!!deleteTarget"
      :title="t('vpn.panel.deleteTitle')"
      size="sm"
      :submitting="deleting"
      :show-close="false"
      :close-on-click-modal="false"
      @update:model-value="closeDelete"
      @open-auto-focus="focusDeleteCancel"
    >
      <p>{{ t('vpn.panel.deleteWarning') }}</p>
      <detail-section variant="bordered" :columns="1" :divided="false">
        <field-value :label="t('vpn.panel.panelNameLabel')" :value="deleteTarget?.name" />
        <field-value :label="t('vpn.panel.panelKeyLabel')" :value="deleteTarget?.key" mono />
      </detail-section>
      <template #footer="{ close }">
        <el-button ref="deleteCancel" :disabled="deleting" @click="close">
          {{ t('common.cancel') }}
        </el-button>
        <el-button type="danger" :loading="deleting" @click="confirmDelete">
          {{ t('vpn.panel.deleteConfirmButton') }}
        </el-button>
      </template>
    </app-dialog>
  </page-container>
</template>

<script setup lang="ts">
import { computed, onScopeDispose, ref, shallowReactive, watch } from 'vue';
import { Plus, Refresh, Search } from '@element-plus/icons-vue';
import type { ButtonInstance } from 'element-plus';
import { useI18n } from 'vue-i18n';
import { BladeBusinessError } from '@/axios';
import {
  deletePanel,
  getPanel,
  listPanels,
  probePanel,
  type PanelListQuery,
  type PanelStatus,
  type PanelStatusCounts,
  type VpnPanel,
} from '@/api/vpn/panel';
import PageContainer from '@/components/page-container/main.vue';
import AppDialog from '@/components/app-dialog/main.vue';
import CopyChip from '@/components/copy-chip/main.vue';
import DetailDrawer from '@/components/detail-drawer/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import MetricStrip from '@/components/metric-strip/main.vue';
import RowActions from '@/components/row-actions/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { usePagedList } from '@/composables/usePagedList';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import { useUserStore } from '@/store/user';
import type { MetricStripItem, StatusTone } from '@/types/primitives';
import { showErrorMessage, showSuccessMessage, showWarningMessage } from '@/utils/feedback';
import { timestampText } from './accountPresentation';
import AccountWorkspace from './components/account-workspace.vue';
import PanelEditor from './components/panel-editor.vue';
import PanelPlanBindings from './components/panel-plan-bindings.vue';
import PanelInbounds from './components/panel-inbounds.vue';

type PanelFilterKey = 'all' | 'connected' | 'alert' | 'disabled';

const probeTones: Record<PanelStatus['status'], StatusTone> = {
  connected: 'success',
  unreachable: 'danger',
  auth_failed: 'danger',
  invalid_response: 'warning',
  disabled: 'info',
  service_unavailable: 'warning',
};

const { t, te } = useI18n();
const probeLabel = (probe?: PanelStatus) =>
  probe && te(`vpn.panel.probeStates.${probe.status}`)
    ? t(`vpn.panel.probeStates.${probe.status}`)
    : t('vpn.panel.probeStates.waiting');
const probeTone = (probe?: PanelStatus): StatusTone => (probe && probeTones[probe.status]) || 'info';
const user = useUserStore();
const canView = computed(() => user.permission['vpn:panel:view'] === true);
const canEdit = computed(() => canView.value && user.permission['vpn:panel:edit'] === true);
const canProbe = computed(() => canView.value && user.permission['vpn:panel:probe'] === true);
const canViewBindings = computed(() => user.permission['vpn:panel:plan-view'] === true);
const canViewAccounts = computed(() => user.permission['vpn:account:view'] === true);
const scopeKey = ref(0);

const probing = shallowReactive(new Map<string, AbortController>());
const probeErrors = shallowReactive(new Map<string, string>());
const probeResults = new Map<string, VpnPanel>();
const withLatestProbe = (row: VpnPanel) => {
  const result = probeResults.get(row.id);
  if (!result) return row;
  if (row.revision !== result.revision) {
    return BigInt(result.revision) > BigInt(row.revision) ? result : row;
  }
  const latest = Date.parse(row.probe?.sampledAt ?? '');
  const sample = Date.parse(result.probe?.sampledAt ?? '');
  if (Number.isFinite(latest) && (!Number.isFinite(sample) || sample < latest)) return row;
  return { ...row, probe: result.probe };
};

const listError = ref('');
const statusCounts = ref<PanelStatusCounts>();
let listRequest: AbortController | undefined;
const panels = usePagedList({
  createInitialQuery: (): PanelListQuery => ({ keyword: '', status: 'all' }),
  fetcher: async (current, size, query) => {
    listRequest?.abort();
    const request = new AbortController();
    listRequest = request;
    listError.value = '';
    try {
      const response = await listPanels(current, size, request.signal, query);
      request.signal.throwIfAborted();
      return response;
    } catch (error) {
      if (!request.signal.aborted) {
        listError.value =
          error instanceof BladeBusinessError && error.code === 403
            ? t('vpn.panelViewDenied')
            : t('vpn.panel.errors.listUnavailable');
      }
      throw error;
    }
  },
  resolveResponse: ({ data }) => {
    statusCounts.value = data.data.statusCounts;
    return {
      ...data.data,
      records: data.data.records.map(withLatestProbe),
    };
  },
});
const { data: rows, page, loading: listing } = panels;
const reloadList = () => {
  if (canView.value) return panels.refresh();
};

const statusFilter = ref<PanelFilterKey>('all');
const keyword = ref('');
let keywordTimer: ReturnType<typeof setTimeout> | undefined;
let suppressKeywordWatch = false;
const hasFilters = computed(() => statusFilter.value !== 'all' || keyword.value !== '');
const searchFilters = () => {
  clearTimeout(keywordTimer);
  if (canView.value) {
    return panels.search({ keyword: keyword.value, status: statusFilter.value });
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
  if (canView.value) return panels.reset();
};
const handleStatusFilterChange = () => {
  void searchFilters();
};
const triggerKeywordSearch = () => {
  void searchFilters();
};
const toggleStatusFilter = (key: string) => {
  statusFilter.value =
    key === 'all' || statusFilter.value === key ? 'all' : (key as PanelFilterKey);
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
    label: t('vpn.panel.kpiTotal'),
    value: statusCounts.value?.all ?? page.value.total,
    hint: t('vpn.panel.kpiTotalHint'),
    tone: 'primary',
  },
  {
    key: 'connected',
    label: t('vpn.panel.kpiConnected'),
    value: statusCounts.value?.connected ?? 0,
    hint: t('vpn.panel.kpiConnectedHint'),
    tone: 'success',
  },
  {
    key: 'alert',
    label: t('vpn.panel.kpiAlert'),
    value: statusCounts.value?.alert ?? 0,
    hint: t('vpn.panel.kpiAlertHint'),
    tone: 'danger',
  },
  {
    key: 'disabled',
    label: t('vpn.panel.kpiDisabled'),
    value: statusCounts.value?.disabled ?? 0,
    hint: t('vpn.panel.kpiDisabledHint'),
    tone: 'info',
  },
]);

const statusTabs = computed(() => [
  { value: 'all' as const, label: t('vpn.panel.filterAll') },
  { value: 'connected' as const, label: t('vpn.panel.filterConnected') },
  { value: 'alert' as const, label: t('vpn.panel.filterAlert') },
  { value: 'disabled' as const, label: t('vpn.panel.filterDisabled') },
]);

const rowActionItems = (row: VpnPanel) => {
  const items: Array<{ key: string; label: string; loading?: boolean }> = [
    { key: 'detail', label: t('vpn.panel.detail') },
  ];
  if (canProbe.value) {
    items.push({
      key: 'probe',
      label: probing.has(row.id) ? t('vpn.panel.probing') : t('vpn.panel.testConnection'),
      loading: probing.has(row.id),
    });
  }
  if (canEdit.value) {
    items.push({ key: 'edit', label: t('common.edit') });
  }
  return items;
};

const handleRowAction = (key: string, row: VpnPanel) => {
  if (key === 'detail') showDetail(row);
  else if (key === 'probe') void testConnection(row.id);
  else if (key === 'edit') openEditor(row);
};

let detailRequest: AbortController | undefined;
const remote = useRemoteDetail(async (id: string) => {
  detailRequest?.abort();
  const request = new AbortController();
  detailRequest = request;
  const { data } = await getPanel(id, request.signal);
  return withLatestProbe(data.data);
});
const { data: detail, loading: detailLoading, failed: detailFailed } = remote;
const selected = ref<VpnPanel>();
const detailTab = ref('overview');
const showDetail = (row: VpnPanel) => {
  if (!canView.value) return;
  if (selected.value?.id !== row.id) detailTab.value = 'overview';
  selected.value = row;
  void remote.load(row.id);
};
const retryDetail = () => {
  if (selected.value) showDetail(selected.value);
};
const closeDetail = (open: boolean) => {
  if (open) return;
  detailRequest?.abort();
  selected.value = undefined;
  remote.clear();
};

const editorOpen = ref(false);
const editTarget = ref<VpnPanel>();
const openEditor = (row?: VpnPanel) => {
  if (!canEdit.value) return;
  editTarget.value = row;
  editorOpen.value = true;
};
const onSaved = (row: VpnPanel) => {
  if (selected.value?.id === row.id) detail.value = withLatestProbe(row);
  probeErrors.delete(row.id);
  void reloadList();
};

const testConnection = async (id: string) => {
  if (!canProbe.value || probing.has(id)) return;
  const request = new AbortController();
  probing.set(id, request);
  probeErrors.delete(id);
  try {
    const { data } = await probePanel(id, request.signal);
    if (request.signal.aborted) return;
    const result = data.data;
    probeResults.set(id, result);
    rows.value = rows.value.map(withLatestProbe);
    if (detail.value?.id === id) detail.value = withLatestProbe(detail.value);
    if (result.probe?.status === 'connected') {
      showSuccessMessage(probeLabel(result.probe));
    } else {
      showWarningMessage(probeLabel(result.probe));
    }
    void reloadList();
  } catch (error) {
    if (request.signal.aborted) return;
    const message =
      error instanceof BladeBusinessError ? error.message : t('vpn.panel.errors.probeUnavailable');
    probeErrors.set(id, message);
    showWarningMessage(message);
  } finally {
    if (!request.signal.aborted) probing.delete(id);
  }
};

const deleteTarget = ref<VpnPanel>();
const deleting = ref(false);
const deleteCancel = ref<ButtonInstance>();
const focusDeleteCancel = () => {
  requestAnimationFrame(() => {
    if (deleteTarget.value && !deleting.value) deleteCancel.value?.ref?.focus();
  });
};
let deleteRequest: AbortController | undefined;
const openDelete = (row: VpnPanel) => {
  if (!canEdit.value || deleting.value) return;
  deleteTarget.value = row;
};
const closeDelete = (open: boolean) => {
  if (!open && !deleting.value) deleteTarget.value = undefined;
};
const confirmDelete = async () => {
  const row = deleteTarget.value;
  if (!canEdit.value || !row || deleting.value) return;
  const request = new AbortController();
  deleteRequest = request;
  deleting.value = true;
  try {
    await deletePanel({ id: row.id, revision: row.revision }, request.signal);
    if (request.signal.aborted) return;
    deleting.value = false;
    closeDelete(false);
    closeDetail(false);
    probing.get(row.id)?.abort();
    probing.delete(row.id);
    probeResults.delete(row.id);
    probeErrors.delete(row.id);
    showSuccessMessage(t('vpn.panel.deleteSuccess'));
    if (rows.value.length === 1 && rows.value[0].id === row.id && page.value.currentPage > 1) {
      page.value.currentPage -= 1;
    }
    await reloadList();
    const lastPage = Math.max(1, Math.ceil(page.value.total / page.value.pageSize));
    if (!request.signal.aborted && !listError.value && page.value.currentPage > lastPage) {
      page.value.currentPage = lastPage;
      await reloadList();
    }
  } catch (error) {
    if (!request.signal.aborted) {
      showErrorMessage(
        error instanceof BladeBusinessError ? error.message : t('vpn.panel.errors.deleteFailed')
      );
    }
  } finally {
    if (!request.signal.aborted) deleting.value = false;
  }
};

const resetEditing = () => {
  deleteRequest?.abort();
  deleting.value = false;
  closeDelete(false);
  editorOpen.value = false;
  editTarget.value = undefined;
};
const resetProbes = () => {
  probing.forEach(request => request.abort());
  probing.clear();
  probeErrors.clear();
  probeResults.clear();
};

watch(canEdit, allowed => {
  if (!allowed) resetEditing();
});
watch(canProbe, allowed => {
  if (!allowed) resetProbes();
});
watch([canViewBindings, canViewAccounts], ([bindings, accounts]) => {
  if (
    (!bindings && detailTab.value === 'bindings') ||
    (!accounts && detailTab.value === 'accounts')
  ) {
    detailTab.value = 'overview';
  }
});
watch(
  [
    canView,
    () => user.userInfo?.userId,
    () => user.userInfo?.tenantId,
    () => user.userInfo?.roleId,
  ],
  ([allowed]) => {
    scopeKey.value++;
    listRequest?.abort();
    closeDetail(false);
    resetEditing();
    resetProbes();
    resetFilterRefs();
    statusCounts.value = undefined;
    rows.value = [];
    page.value.total = 0;
    listError.value = '';
    if (allowed) void panels.reset();
  },
  { immediate: true, flush: 'sync' }
);
onScopeDispose(() => {
  clearTimeout(keywordTimer);
  listRequest?.abort();
  detailRequest?.abort();
  deleteRequest?.abort();
  resetProbes();
});
</script>

<style scoped>
.panel-search-input {
  width: min(16rem, 100%);
}

.panel-name,
.panel-meta {
  display: block;
  overflow-wrap: anywhere;
}

.panel-name {
  color: var(--saber-text-primary);
  font-weight: 600;
}

.panel-key-row,
.panel-origin-row,
.panel-probe-cell {
  display: flex;
  align-items: center;
  gap: var(--saber-space-1);
  flex-wrap: wrap;
}

.panel-meta {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.panel-list-error,
.panel-detail-actions {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
}

.panel-list-error {
  flex-wrap: wrap;
  justify-content: center;
}

.panel-detail-actions .el-button {
  margin-left: 0;
}

.panel-detail-actions {
  flex-wrap: wrap;
  justify-content: flex-end;
}

.panel-tabs {
  --el-tabs-header-height: var(--saber-control-height-small);
}

.panel-detail-overview {
  display: grid;
  gap: var(--saber-space-4);
}
</style>
