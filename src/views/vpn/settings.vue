<template>
  <page-container
    layout="content"
    :title="t('vpn.settings.title')"
    :description="t('vpn.settings.description')"
    :show-breadcrumb="false"
  >
    <template v-if="summary.canView" #status>
      <div class="vpn-settings-status">
        <el-tag type="info" effect="plain" class="saber-mono">
          {{ t('common.runtimeSettings.tenantLabel', { tenant: summary.tenantLabel }) }}
        </el-tag>
        <status-tag
          v-if="!summary.canEdit"
          tone="warning"
          :label="t('vpn.settings.readOnlyBadge')"
        />
        <status-tag
          v-else-if="summary.loaded"
          :tone="summary.dirtyCount > 0 ? 'warning' : 'success'"
          :label="
            summary.dirtyCount > 0
              ? t('common.runtimeSettings.pendingCount', { count: summary.dirtyCount })
              : t('common.runtimeSettings.enabledCount', { count: summary.enabledCount })
          "
        />
      </div>
    </template>

    <template v-if="summary.canView" #actions>
      <el-tooltip :content="t('common.runtimeSettings.authoritativeTooltip')" placement="bottom">
        <el-button
          plain
          :icon="RefreshRight"
          :loading="summary.loading && summary.activeReadMode === 'authoritative'"
          :disabled="summary.loading || summary.saving"
          @click="panelRef?.load('authoritative')"
        >
          {{ t('common.runtimeSettings.authoritativeRefresh') }}
        </el-button>
      </el-tooltip>
      <el-button
        :icon="Refresh"
        :loading="summary.loading && summary.activeReadMode === 'cached'"
        :disabled="summary.loading || summary.saving"
        @click="panelRef?.load('cached')"
      >
        {{ t('common.runtimeSettings.refresh') }}
      </el-button>
    </template>

    <runtime-settings-panel
      ref="panelRef"
      :title="t('vpn.settings.title')"
      :description="t('vpn.settings.description')"
      view-permission="vpn:settings:view"
      edit-permission="vpn:settings:edit"
      :api="vpnSettings"
      :groups="groups"
      @update:summary="handleSummaryUpdate"
    />
  </page-container>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { onBeforeRouteLeave } from 'vue-router';
import { Refresh, RefreshRight } from '@element-plus/icons-vue';
import { ElMessageBox } from 'element-plus';
import { vpnSettings } from '@/api/vpn/settings';
import PageContainer from '@/components/page-container/main.vue';
import RuntimeSettingsPanel, {
  type RuntimeSettingsSummary,
} from '@/components/runtime-settings-panel/main.vue';
import StatusTag from '@/components/status-tag/main.vue';

const { t } = useI18n();
const panelRef = ref<InstanceType<typeof RuntimeSettingsPanel>>();
const summary = ref<RuntimeSettingsSummary>({
  canView: false,
  canEdit: false,
  loaded: false,
  loading: false,
  saving: false,
  activeReadMode: null,
  lastSyncMode: null,
  lastSyncAt: '',
  cacheWindowSeconds: 0,
  totalCount: 0,
  enabledCount: 0,
  disabledCount: 0,
  dirtyCount: 0,
  hasConflict: false,
  loadError: '',
  tenantLabel: '—',
});

const handleSummaryUpdate = (next: RuntimeSettingsSummary) => {
  summary.value = next;
};

const groups = computed(() => [
  {
    id: 'subscription',
    title: t('vpn.settings.groups.subscriptionTitle'),
    description: t('vpn.settings.groups.subscriptionDesc'),
    keyPrefix: 'vpn.subscription.',
  },
  {
    id: 'account',
    title: t('vpn.settings.groups.accountTitle'),
    description: t('vpn.settings.groups.accountDesc'),
    keyPrefix: 'vpn.account.',
  },
]);

onBeforeRouteLeave(async () => {
  if (!summary.value.canEdit || summary.value.dirtyCount === 0) return true;
  try {
    await ElMessageBox.confirm(t('common.overlayGuard.message'), t('common.overlayGuard.title'), {
      type: 'warning',
      confirmButtonText: t('common.overlayGuard.confirm'),
      cancelButtonText: t('common.overlayGuard.cancel'),
    });
    return true;
  } catch {
    return false;
  }
});
</script>

<style scoped lang="scss">
.vpn-settings-status {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}
</style>
