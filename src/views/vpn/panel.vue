<template>
  <page-container
    layout="workspace"
    :title="t('route.vpnPanel')"
    :description="t('vpn.panel.pageDesc')"
    :show-breadcrumb="false"
  >
    <template v-if="canView && page.total > 0" #status>
      <el-tag type="info" effect="plain" class="saber-mono">
        {{ t('vpn.panel.totalCountTag', { count: page.total }) }}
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
      <vpn-metric-strip
        :items="metricItems"
        :active-key="statusFilter"
        @select="toggleStatusFilter"
      />

      <list-panel title="">
        <template #actions>
          <div class="panel-filter-pills" role="group">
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
            :placeholder="t('vpn.panel.searchPlaceholder')"
            clearable
            class="panel-search-input"
          />
          <el-button v-if="hasFilters" @click="clearFilters">
            {{ t('vpn.common.clearFilters') }}
          </el-button>
        </template>

        <div ref="container">
          <el-table v-loading="listing" :data="listError ? [] : filteredRows" row-key="id">
            <template #empty>
              <span v-if="listing" role="status">{{ t('vpn.panel.loading') }}</span>
              <div v-else-if="listError" class="panel-list-error" role="status">
                <span>{{ listError }}</span>
                <el-button link type="primary" @click="reloadList">
                  {{ t('common.reload') }}
                </el-button>
              </div>
              <div v-else-if="hasFilters && rows.length > 0" class="panel-list-error">
                <span>{{ t('vpn.common.filterEmpty') }}</span>
                <el-button link type="primary" @click="clearFilters">
                  {{ t('vpn.common.clearFilters') }}
                </el-button>
              </div>
              <span v-else>{{ t('vpn.panel.empty') }}</span>
            </template>

            <el-table-column :label="t('vpn.panel.nameCol')" :min-width="compact ? 140 : 200">
              <template #default="{ row }">
                <strong class="panel-name">{{ row.name }}</strong>
                <div class="panel-key-row">
                  <span class="panel-meta saber-mono">{{ row.key }}</span>
                  <el-tooltip :content="t('vpn.common.copy')" placement="top">
                    <el-button
                      link
                      type="primary"
                      size="small"
                      :icon="CopyDocument"
                      :aria-label="t('common.fieldValue.copyAria', { label: t('vpn.panel.panelKeyLabel') })"
                      @click="copyToClipboard(row.key)"
                    />
                  </el-tooltip>
                </div>
                <vpn-status-tag
                  v-if="compact"
                  :type="row.enabled ? 'success' : 'info'"
                  :label="row.enabled ? t('common.enabled') : t('common.disabled')"
                />
              </template>
            </el-table-column>

            <el-table-column
              v-if="!compact"
              key="origin"
              :label="t('vpn.panel.originProtocolCol')"
              min-width="230"
            >
              <template #default="{ row }">
                <div class="panel-origin-row">
                  <el-tooltip :content="row.origin" placement="top">
                    <span class="panel-origin saber-mono">{{ row.origin }}</span>
                  </el-tooltip>
                  <el-tooltip :content="t('vpn.common.copy')" placement="top">
                    <el-button
                      link
                      type="primary"
                      size="small"
                      :icon="CopyDocument"
                      :aria-label="t('common.fieldValue.copyAria', { label: t('vpn.panel.httpsOriginLabel') })"
                      @click="copyToClipboard(row.origin)"
                    />
                  </el-tooltip>
                </div>
                <div class="panel-meta">
                  <el-tag v-if="row.createProtocol" size="small" effect="plain" class="saber-mono">
                    {{ row.createProtocol.toUpperCase() }}
                  </el-tag>
                  <span v-else>{{ t('vpn.panel.unconfigured') }}</span>
                </div>
              </template>
            </el-table-column>

            <el-table-column
              v-if="!compact"
              key="enabled"
              :label="t('vpn.panel.configStatusCol')"
              min-width="115"
            >
              <template #default="{ row }">
                <vpn-status-tag
                  :type="row.enabled ? 'success' : 'info'"
                  :label="row.enabled ? t('common.enabled') : t('common.disabled')"
                />
              </template>
            </el-table-column>

            <el-table-column :label="t('vpn.panel.connectivityCol')" :min-width="compact ? 130 : 185">
              <template #default="{ row }">
                <div class="panel-probe-cell">
                  <vpn-status-tag
                    :type="probing.has(row.id) ? 'primary' : probeTone(row.probe)"
                    :label="probing.has(row.id) ? t('vpn.panel.probing') : probeLabel(row.probe)"
                  />
                  <span v-if="row.probe?.version" class="panel-meta saber-mono">
                    v{{ row.probe.version }}
                  </span>
                </div>
                <span v-if="!wide" class="panel-meta saber-mono">
                  {{ t('vpn.panel.sampledAtPrefix', { time: timestampText(row.probe?.sampledAt) }) }}
                </span>
                <span
                  v-if="probeErrors.has(row.id)"
                  class="panel-meta panel-probe-error"
                  role="status"
                >
                  {{ t('vpn.panel.probeFailed') }}
                </span>
              </template>
            </el-table-column>

            <el-table-column
              v-if="wide"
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
              :width="showRowProbe ? (canEdit ? 210 : 165) : canEdit ? 130 : 90"
            >
              <template #default="{ row }">
                <row-actions
                  :actions="rowActionItems(row as VpnPanel)"
                  :max-inline="3"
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
        <vpn-status-tag
          :type="detail.enabled ? 'success' : 'info'"
          :label="detail.enabled ? t('common.enabled') : t('common.disabled')"
        />
      </template>
      <el-tabs v-if="detail" v-model="detailTab" class="panel-tabs">
        <el-tab-pane :label="t('vpn.overview')" name="overview">
          <div class="panel-detail-overview">
            <div class="panel-health-banner">
              <div class="panel-health-banner__info">
                <vpn-status-tag
                  :type="probing.has(detail.id) ? 'primary' : probeTone(detail.probe)"
                  :label="probing.has(detail.id) ? t('vpn.panel.probing') : probeLabel(detail.probe)"
                />
                <span class="panel-meta saber-mono">
                  {{ detail.probe?.version ? `v${detail.probe.version}` : '—' }} ·
                  {{ timestampText(detail.probe?.sampledAt) }}
                </span>
              </div>
              <el-button
                v-if="canProbe"
                link
                type="primary"
                :loading="probing.has(detail.id)"
                @click="testConnection(detail.id)"
              >
                {{ probing.has(detail.id) ? t('vpn.panel.probing') : t('vpn.panel.probeNow') }}
              </el-button>
            </div>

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
                <vpn-status-tag
                  :type="detail.credentialsSet ? 'success' : 'info'"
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
                <vpn-status-tag :type="probeTone(detail.probe)" :label="probeLabel(detail.probe)" />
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
            <el-alert
              v-if="probeErrors.has(detail.id)"
              type="warning"
              :title="probeErrors.get(detail.id)"
              :closable="false"
              show-icon
            />
          </div>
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
          <el-button size="small" @click="close">{{ t('common.close') }}</el-button>
          <template v-if="detail && detailTab === 'overview'">
            <el-button v-if="canEdit" size="small" type="danger" plain @click="openDelete(detail)">
              {{ t('common.delete') }}
            </el-button>
            <el-button
              v-if="canProbe"
              size="small"
              class="panel-footer-probe"
              :loading="probing.has(detail.id)"
              :aria-busy="probing.has(detail.id)"
              @click="testConnection(detail.id)"
            >
              {{ probing.has(detail.id) ? t('vpn.panel.probing') : t('vpn.panel.testConnection') }}
            </el-button>
            <el-button v-if="canEdit" size="small" type="primary" @click="openEditor(detail)">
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
      <el-alert v-if="deleteError" type="error" :title="deleteError" :closable="false" show-icon />
      <p>{{ t('vpn.panel.deleteWarning') }}</p>
      <detail-section variant="bordered" :columns="1" :divided="false">
        <field-value :label="t('vpn.panel.panelNameLabel')" :value="deleteTarget?.name" />
        <field-value :label="t('vpn.panel.panelKeyLabel')" :value="deleteTarget?.key" mono />
      </detail-section>
      <template #footer="{ cancel }">
        <el-button ref="deleteCancel" :disabled="deleting" @click="cancel">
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
import { CopyDocument, Plus, Refresh, Search } from '@element-plus/icons-vue';
import { ElMessage, type ButtonInstance, type TagProps } from 'element-plus';
import { useI18n } from 'vue-i18n';
import { BladeBusinessError } from '@/axios';
import {
  deletePanel,
  getPanel,
  listPanels,
  probePanel,
  type PanelStatus,
  type VpnPanel,
} from '@/api/vpn/panel';
import PageContainer from '@/components/page-container/main.vue';
import AppDialog from '@/components/app-dialog/main.vue';
import DetailDrawer from '@/components/detail-drawer/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import RowActions from '@/components/row-actions/main.vue';
import { usePagedList } from '@/composables/usePagedList';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import { useUserStore } from '@/store/user';
import { copyToClipboard, timestampText } from './accountPresentation';
import AccountWorkspace from './account-workspace.vue';
import PanelEditor from './panel-editor.vue';
import PanelPlanBindings from './PanelPlanBindings.vue';
import VpnMetricStrip, { type VpnMetricItem } from './components/vpn-metric-strip.vue';
import VpnStatusTag from './components/vpn-status-tag.vue';
import { useVpnListWidth } from './useVpnListWidth';

type PanelFilterKey = 'all' | 'connected' | 'alert' | 'disabled';

const probeTones: Record<PanelStatus['status'], TagProps['type']> = {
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
const probeTone = (probe?: PanelStatus) => (probe && probeTones[probe.status]) || 'info';
const user = useUserStore();
const canView = computed(() => user.permission['vpn:panel:view'] === true);
const canEdit = computed(() => canView.value && user.permission['vpn:panel:edit'] === true);
const canProbe = computed(() => canView.value && user.permission['vpn:panel:probe'] === true);
const canViewBindings = computed(() => user.permission['vpn:panel:plan-view'] === true);
const canViewAccounts = computed(() => user.permission['vpn:account:view'] === true);
const { container, width } = useVpnListWidth();
const compact = computed(() => width.value > 0 && width.value < 535);
const wide = computed(() => width.value === 0 || width.value >= 725);
const showRowProbe = computed(() => canProbe.value && (width.value === 0 || width.value > 460));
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
let listRequest: AbortController | undefined;
const panels = usePagedList({
  createInitialQuery: () => ({}),
  fetcher: async (current, size) => {
    listRequest?.abort();
    const request = new AbortController();
    listRequest = request;
    listError.value = '';
    try {
      const response = await listPanels(current, size, request.signal);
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
  resolveResponse: ({ data }) => ({
    ...data.data,
    records: data.data.records.map(withLatestProbe),
  }),
});
const { data: rows, page, loading: listing } = panels;
const reloadList = () => {
  if (canView.value) return panels.refresh();
};

const statusFilter = ref<PanelFilterKey>('all');
const keyword = ref('');
const hasFilters = computed(() => statusFilter.value !== 'all' || keyword.value !== '');
const clearFilters = () => {
  statusFilter.value = 'all';
  keyword.value = '';
};
const toggleStatusFilter = (key: string) => {
  statusFilter.value =
    key === 'all' || statusFilter.value === key ? 'all' : (key as PanelFilterKey);
};

const isConnectedPanel = (row: VpnPanel) => row.enabled && row.probe?.status === 'connected';
const isAlertPanel = (row: VpnPanel) => row.enabled && row.probe?.status !== 'connected';

const connectedCount = computed(() => rows.value.filter(isConnectedPanel).length);
const alertCount = computed(() => rows.value.filter(isAlertPanel).length);
const disabledCount = computed(() => rows.value.filter(row => !row.enabled).length);

const metricItems = computed<VpnMetricItem[]>(() => [
  {
    key: 'all',
    label: t('vpn.panel.kpiTotal'),
    value: page.value.total || rows.value.length,
    hint: t('vpn.panel.kpiTotalHint'),
    tone: 'primary',
  },
  {
    key: 'connected',
    label: t('vpn.panel.kpiConnected'),
    value: connectedCount.value,
    hint: t('vpn.panel.kpiConnectedHint'),
    tone: 'success',
  },
  {
    key: 'alert',
    label: t('vpn.panel.kpiAlert'),
    value: alertCount.value,
    hint: t('vpn.panel.kpiAlertHint'),
    tone: 'danger',
  },
  {
    key: 'disabled',
    label: t('vpn.panel.kpiDisabled'),
    value: disabledCount.value,
    hint: t('vpn.panel.kpiDisabledHint'),
    tone: 'info',
  },
]);

const statusTabs = computed(() => [
  { key: 'all' as const, label: t('vpn.panel.filterAll') },
  { key: 'connected' as const, label: t('vpn.panel.filterConnected') },
  { key: 'alert' as const, label: t('vpn.panel.filterAlert') },
  { key: 'disabled' as const, label: t('vpn.panel.filterDisabled') },
]);

const filteredRows = computed(() => {
  const term = keyword.value.toLowerCase();
  return rows.value.filter(row => {
    if (statusFilter.value === 'connected' && !isConnectedPanel(row)) return false;
    if (statusFilter.value === 'alert' && !isAlertPanel(row)) return false;
    if (statusFilter.value === 'disabled' && row.enabled) return false;
    if (!term) return true;
    return `${row.name} ${row.key} ${row.origin}`.toLowerCase().includes(term);
  });
});

const rowActionItems = (row: VpnPanel) => {
  const items: Array<{ key: string; label: string; loading?: boolean }> = [
    { key: 'detail', label: t('vpn.panel.detail') },
  ];
  if (showRowProbe.value) {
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
    ElMessage({
      type: result.probe?.status === 'connected' ? 'success' : 'warning',
      message: probeLabel(result.probe),
    });
  } catch (error) {
    if (request.signal.aborted) return;
    const message =
      error instanceof BladeBusinessError ? error.message : t('vpn.panel.errors.probeUnavailable');
    probeErrors.set(id, message);
    ElMessage.warning(message);
  } finally {
    if (!request.signal.aborted) probing.delete(id);
  }
};

const deleteTarget = ref<VpnPanel>();
const deleting = ref(false);
const deleteError = ref('');
const deleteCancel = ref<ButtonInstance>();
const focusDeleteCancel = () => {
  requestAnimationFrame(() => {
    if (deleteTarget.value && !deleting.value) deleteCancel.value?.ref?.focus();
  });
};
let deleteRequest: AbortController | undefined;
const openDelete = (row: VpnPanel) => {
  if (!canEdit.value || deleting.value) return;
  deleteError.value = '';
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
  deleteError.value = '';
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
    ElMessage.success(t('vpn.panel.deleteSuccess'));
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
      deleteError.value =
        error instanceof BladeBusinessError ? error.message : t('vpn.panel.errors.deleteFailed');
    }
  } finally {
    if (!request.signal.aborted) deleting.value = false;
  }
};

const resetEditing = () => {
  deleteRequest?.abort();
  deleting.value = false;
  deleteError.value = '';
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
    clearFilters();
    rows.value = [];
    page.value.total = 0;
    listError.value = '';
    if (allowed) void panels.reset();
  },
  { immediate: true, flush: 'sync' }
);
onScopeDispose(() => {
  listRequest?.abort();
  detailRequest?.abort();
  deleteRequest?.abort();
  resetProbes();
});
</script>

<style scoped>
.panel-filter-pills {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.panel-filter-pills .el-button + .el-button {
  margin-left: 0;
}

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

.panel-origin {
  max-width: 15rem;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xs);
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

.panel-footer-probe {
  min-inline-size: 100px;
}

.panel-probe-error {
  color: var(--el-color-warning);
}

.panel-tabs {
  --el-tabs-header-height: var(--saber-control-height-small);
}

.panel-detail-overview {
  display: grid;
  gap: var(--saber-space-4);
}

.panel-health-banner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding: var(--saber-space-3) var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
}

.panel-health-banner__info {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-3);
}
</style>
