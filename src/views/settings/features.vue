<template>
  <page-container
    class="settings-features-page"
    layout="content"
    :title="t('settings.features.title')"
    :description="t('settings.features.description')"
    :show-breadcrumb="false"
  >
    <template #status>
      <div class="settings-features-status">
        <el-tag type="info" effect="plain" class="saber-mono">
          {{ t('settings.common.tenantBadge', { tenant: tenantLabel }) }}
        </el-tag>
        <status-tag
          v-if="summary.readOnly"
          tone="neutral"
          :label="t('settings.common.readOnlyBadge')"
        />
      </div>
    </template>

    <template v-if="!summary.forbidden" #actions>
      <el-button
        :icon="Refresh"
        :loading="summary.loading"
        :disabled="summary.loading || summary.saving"
        @click="handleRefresh"
      >
        {{ t('settings.common.refresh') }}
      </el-button>
    </template>

    <div class="settings-features-body">
      <feature-switch-list ref="listRef" @update:summary="handleSummaryUpdate" />
    </div>
  </page-container>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { Refresh } from '@element-plus/icons-vue';
import PageContainer from '@/components/page-container/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useUserStore } from '@/store/user';
import FeatureSwitchList, {
  type FeatureSwitchListSummary,
} from './components/feature-switch-list.vue';

const { t } = useI18n();
const userStore = useUserStore();
const listRef = ref<InstanceType<typeof FeatureSwitchList>>();

const summary = ref<FeatureSwitchListSummary>({
  loaded: false,
  loading: false,
  saving: false,
  activeReadMode: null,
  totalCount: 0,
  visibleCount: 0,
  enabledCount: 0,
  editableCount: 0,
  visibleEditableCount: 0,
  canEditAny: false,
  readOnly: false,
  hasConflict: false,
  forbidden: false,
  loadError: '',
  availableDomains: [],
  activeDomain: 'all',
});

const tenantLabel = computed(() => userStore.tenantId || userStore.userInfo?.tenantId || '—');

const handleSummaryUpdate = (next: FeatureSwitchListSummary) => {
  summary.value = next;
};

const handleRefresh = () => {
  void listRef.value?.refresh();
};
</script>

<style scoped lang="scss">
.settings-features-page {
  width: 100%;
  min-width: 0;
}

.settings-features-status {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.settings-features-body {
  width: 100%;
  min-width: 0;
}
</style>
