<template>
  <page-container
    layout="workspace"
    :title="t('commerce.points.pageTitle')"
    :description="t('commerce.points.pageDesc')"
    :show-breadcrumb="false"
  >
    <template v-if="canView && headerState.total > 0" #status>
      <el-tag type="info" size="small" effect="plain" round class="points-total-tag">
        {{ t('commerce.asset.totalAccountsTag', { count: headerState.total }) }}
      </el-tag>
    </template>

    <template v-if="canView" #actions>
      <el-button
        v-if="headerState.pending && (headerState.pendingIsReverse ? canReverse : canAdjust)"
        type="warning"
        @click="assetRef?.openPending()"
      >
        {{ t('commerce.asset.resumePending') }}
      </el-button>
      <el-button
        v-else-if="canAdjust"
        type="primary"
        :disabled="headerState.busy || headerState.pending"
        @click="assetRef?.openAdjust()"
      >
        {{ t('commerce.asset.manualAdjust') }}
      </el-button>
      <el-button v-if="canReconcile" @click="assetRef?.goToReconciliation()">
        {{ t('commerce.asset.reconcile') }}
      </el-button>
      <el-button :icon="Refresh" :loading="headerState.loading" @click="assetRef?.refresh()">
        {{ t('common.refresh') }}
      </el-button>
    </template>

    <template v-if="canView" #tabs>
      <el-tabs v-model="activeStatusTab">
        <el-tab-pane v-for="tab in statusTabs" :key="tab.name" :name="tab.name">
          <template #label>
            <span class="points-tab-label">
              <span v-if="tab.dotClass" class="points-tab-dot" :class="tab.dotClass" />
              <span>{{ tab.label }}</span>
            </span>
          </template>
        </el-tab-pane>
      </el-tabs>
    </template>

    <asset
      v-if="canView"
      ref="assetRef"
      :status="activeStatus"
      @update:status="handleStatusUpdate"
      @update:header-state="handleHeaderStateUpdate"
    />
    <el-result v-else icon="warning" :title="t('commerce.points.noPermission')" />
  </page-container>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { Refresh } from '@element-plus/icons-vue';
import PageContainer from '@/components/page-container/main.vue';
import { useCommerceAction } from './adminSupport';
import Asset from './components/asset.vue';

interface PointsHeaderState {
  loading: boolean;
  busy: boolean;
  pending: boolean;
  pendingIsReverse: boolean;
  total: number;
}

const { t } = useI18n();
const canView = useCommerceAction('asset:view');
const canAdjust = useCommerceAction('asset:adjust');
const canReverse = useCommerceAction('asset:reverse');
const canReconcile = useCommerceAction('reconcile:view');

const activeStatusTab = ref('0');
const assetRef = ref<InstanceType<typeof Asset>>();
const headerState = ref<PointsHeaderState>({
  loading: false,
  busy: false,
  pending: false,
  pendingIsReverse: false,
  total: 0,
});

const activeStatus = computed(() => Number(activeStatusTab.value) || 0);
const statusTabs = computed(() => [
  { name: '0', label: t('commerce.common.all'), dotClass: '' },
  { name: '1', label: t('common.normal'), dotClass: 'points-tab-dot--success' },
  { name: '2', label: t('common.frozen'), dotClass: 'points-tab-dot--danger' },
]);

const handleStatusUpdate = (status: number) => {
  activeStatusTab.value = String(status);
};

const handleHeaderStateUpdate = (nextState: PointsHeaderState) => {
  headerState.value = nextState;
};
</script>

<style scoped>
.points-total-tag {
  font-variant-numeric: tabular-nums;
}

.points-tab-label {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
}

.points-tab-dot {
  width: var(--saber-space-2);
  height: var(--saber-space-2);
  border-radius: var(--saber-radius-round);
  background: var(--saber-text-tertiary);
}

.points-tab-dot--success {
  background: var(--el-color-success);
}

.points-tab-dot--danger {
  background: var(--el-color-danger);
}
</style>
