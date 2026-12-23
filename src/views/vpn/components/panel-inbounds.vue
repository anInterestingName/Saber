<template>
  <list-panel
    :loading="loading && !catalog"
    :failed="!!error && !catalog"
    :error-text="error"
    @retry="load()"
  >
    <template v-if="canRefresh" #actions>
      <el-button :icon="Refresh" :loading="loading" @click="load(true)">
        {{ t('vpn.inbounds.refresh') }}
      </el-button>
    </template>
    <el-skeleton v-if="loading && !catalog" animated :rows="3" />
    <template v-else-if="catalog">
      <p class="inbound-summary">
        {{ t('vpn.inbounds.createProtocol', { protocol: catalog.createProtocol || '—' }) }}
        · {{ t('vpn.inbounds.lastSync', { time: timestampText(catalog.syncedAt) }) }}
      </p>
      <inline-hint v-if="error || catalog.syncState === 'STALE'" role="status" tone="warning">
        {{ error || t(catalog.syncedAt ? 'vpn.inbounds.stale' : 'vpn.inbounds.syncFailed') }}
      </inline-hint>
      <inline-hint v-else-if="catalog.records.length && catalog.records.every(row => row.missing)">
        {{ t('vpn.inbounds.empty') }}
      </inline-hint>
      <el-table :data="catalog.records" row-key="id" :empty-text="emptyText">
        <el-table-column prop="tag" :label="t('vpn.inbounds.tag')" min-width="130" />
        <el-table-column :label="t('vpn.inbounds.protocol')" min-width="150">
          <template #default="{ row }">
            {{ row.protocol }}
            <el-tag v-if="row.protocol === catalog.createProtocol" size="small" effect="plain">
              {{ t('vpn.inbounds.configuredProtocol') }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="transport" :label="t('vpn.inbounds.transport')" min-width="90" />
        <el-table-column prop="security" :label="t('vpn.inbounds.security')" min-width="90" />
        <el-table-column :label="t('vpn.inbounds.status')" min-width="110">
          <template #default="{ row }">
            <status-tag v-if="row.missing" tone="danger" :label="t('vpn.inbounds.missing')" />
            <status-tag
              v-else-if="row.published"
              tone="success"
              :label="t('vpn.inbounds.published')"
            />
            <status-tag v-else tone="neutral" :label="t('vpn.inbounds.discovered')" />
            <p v-if="row.reappeared && !row.missing && !row.published">
              {{ t('vpn.inbounds.reappeared') }}
            </p>
          </template>
        </el-table-column>
        <el-table-column v-if="canEdit" :label="t('vpn.inbounds.rollout')" min-width="150">
          <template #default="{ row }">
            <el-button
              v-if="!row.published && !row.missing && row.protocol === catalog.createProtocol"
              link
              type="primary"
              :disabled="loading || catalog.syncState !== 'SYNCED'"
              @click="openRollout(row.id)"
            >
              {{ t(row.isolated ? 'vpn.inbounds.publish' : 'vpn.inbounds.isolate') }}
            </el-button>
          </template>
        </el-table-column>
      </el-table>
      <panel-inbound-review v-if="canEdit" :panel-id="panelId" :catalog="catalog" />
    </template>
  </list-panel>
  <app-dialog
    v-model="rolloutOpen"
    :title="t('vpn.inbounds.rollout')"
    size="sm"
    :submitting="saving"
  >
    <p>{{ rolloutNode?.tag }}</p>
    <el-space direction="vertical" alignment="start">
      <el-checkbox v-model="isolated">{{ t('vpn.inbounds.isolatedConfirm') }}</el-checkbox>
      <el-checkbox v-model="hidden">{{ t('vpn.inbounds.hostConfirm') }}</el-checkbox>
      <template v-if="rolloutNode?.isolated">
        <el-checkbox v-model="external">{{ t('vpn.inbounds.accountsConfirm') }}</el-checkbox>
        <el-checkbox v-model="connectivity">{{
          t('vpn.inbounds.connectivityConfirm')
        }}</el-checkbox>
      </template>
    </el-space>
    <template #footer>
      <el-button :disabled="saving" @click="rolloutOpen = false">{{
        t('common.cancel')
      }}</el-button>
      <el-button type="primary" :loading="saving" :disabled="!canConfirm" @click="saveRollout">
        {{ t(rolloutNode?.isolated ? 'vpn.inbounds.publish' : 'vpn.inbounds.isolate') }}
      </el-button>
    </template>
  </app-dialog>
</template>

<script setup lang="ts">
import { Refresh } from '@element-plus/icons-vue';
import {
  getPanelInbounds,
  refreshPanelInbounds,
  setInboundRollout,
  type PanelInbound,
  type PanelInboundCatalog,
} from '@/api/vpn/panel';
import InlineHint from '@/components/inline-hint/main.vue';
import AppDialog from '@/components/app-dialog/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { computed, onScopeDispose, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { timestampText } from '../accountPresentation';
import PanelInboundReview from './panel-inbound-review.vue';

const props = defineProps<{ panelId: string; canRefresh: boolean; canEdit: boolean }>();
const { t } = useI18n();
const catalog = ref<PanelInboundCatalog>();
const loading = ref(false);
const error = ref('');
let request: AbortController | undefined;
const writes = new AbortController();
const emptyText = computed(() =>
  t(catalog.value?.syncedAt ? 'vpn.inbounds.empty' : 'vpn.inbounds.neverSynced')
);
const rolloutOpen = ref(false);
const rolloutNode = ref<PanelInbound>();
const isolated = ref(false);
const hidden = ref(false);
const external = ref(false);
const connectivity = ref(false);
const saving = ref(false);
const canConfirm = computed(
  () =>
    isolated.value &&
    hidden.value &&
    (!rolloutNode.value?.isolated || (external.value && connectivity.value))
);

const openRollout = (id: string) => {
  const row = catalog.value?.records.find(node => node.id === id);
  if (!row) return;
  rolloutNode.value = row;
  isolated.value = hidden.value = external.value = connectivity.value = false;
  rolloutOpen.value = true;
};

const saveRollout = async () => {
  if (!catalog.value || !rolloutNode.value || !canConfirm.value || saving.value) return;
  saving.value = true;
  try {
    const { data } = await setInboundRollout(
      {
        panelId: props.panelId,
        inboundId: rolloutNode.value.id,
        revision: catalog.value.revision,
        action: rolloutNode.value.isolated ? 'publish' : 'isolate',
        ingressIsolated: isolated.value,
        subscriptionHostHidden: hidden.value,
        externalAccountsChecked: external.value,
        connectivityChecked: connectivity.value,
      },
      writes.signal
    );
    catalog.value = data.data;
    rolloutOpen.value = false;
  } catch {
    // 请求层展示面板或授权核对未完成的原因。
  } finally {
    saving.value = false;
  }
};

const load = async (refresh = false) => {
  if (loading.value || (refresh && !props.canRefresh)) return;
  const controller = new AbortController();
  request = controller;
  error.value = '';
  loading.value = true;
  try {
    const fetchCatalog = refresh ? refreshPanelInbounds : getPanelInbounds;
    const { data } = await fetchCatalog(props.panelId, controller.signal);
    if (!controller.signal.aborted) catalog.value = data.data;
  } catch {
    if (!controller.signal.aborted) {
      error.value = t(refresh ? 'vpn.inbounds.refreshFailed' : 'vpn.inbounds.loadFailed');
    }
  } finally {
    if (!controller.signal.aborted) loading.value = false;
  }
};

void load();
onScopeDispose(() => {
  request?.abort();
  writes.abort();
});
</script>

<style scoped>
.inbound-summary {
  margin: 0 0 var(--saber-space-3);
  color: var(--saber-text-secondary);
  overflow-wrap: anywhere;
}
</style>
