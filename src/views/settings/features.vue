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
          v-if="summary.loaded && !summary.forbidden"
          tone="success"
          :label="
            t('settings.features.enabledSummaryBadge', {
              enabled: summary.enabledCount,
              total: summary.totalCount,
            })
          "
        />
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

    <template v-if="!summary.forbidden && summary.availableDomains.length > 0" #tabs>
      <div class="settings-features-tabs-bar">
        <el-tabs
          :model-value="summary.activeDomain"
          class="settings-features-tabs"
          @update:model-value="handleDomainTabChange"
        >
          <el-tab-pane v-for="tab in domainTabs" :key="tab.key" :name="tab.key">
            <template #label>
              <span class="settings-features-tab-label">
                <span>{{ tab.label }}</span>
                <span class="settings-features-tab-count saber-mono">{{ tab.count }}</span>
              </span>
            </template>
          </el-tab-pane>
        </el-tabs>

        <el-input
          v-model="searchKeyword"
          :prefix-icon="Search"
          clearable
          class="settings-features-search"
          :placeholder="t('settings.features.searchPlaceholder')"
        />
      </div>
    </template>

    <div class="settings-features-body">
      <feature-switch-list
        ref="listRef"
        :show-domain-filter="false"
        :keyword="searchKeyword"
        :columns="2"
        @update:summary="handleSummaryUpdate"
        @clear-keyword="searchKeyword = ''"
      >
        <template #group-extra="{ group }">
          <article
            v-if="group.domain === 'auth' && !searchKeyword.trim() && group.rows.length === 3"
            class="settings-features-companion"
          >
            <div class="settings-features-companion__body">
              <div class="settings-features-companion__heading">
                <h3 class="settings-features-companion__title">
                  {{ t('settings.features.authCompanionTitle') }}
                </h3>
                <status-tag
                  tone="neutral"
                  :dot="false"
                  :label="t('settings.features.authCompanionBadge')"
                />
              </div>
              <p class="settings-features-companion__desc">
                {{ t('settings.features.authCompanionDesc') }}
              </p>
            </div>
            <div v-if="canViewSecurity" class="settings-features-companion__footer">
              <el-button link type="primary" @click="goToSecurity">
                <span>{{ t('settings.features.authCompanionAction') }}</span>
                <el-icon class="settings-features-companion__arrow"><ArrowRight /></el-icon>
              </el-button>
            </div>
          </article>
        </template>
      </feature-switch-list>
    </div>
  </page-container>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { ArrowRight, Refresh, Search } from '@element-plus/icons-vue';
import { SETTINGS_CENTER_PERMISSIONS } from '@/api/system/settingsCenter';
import PageContainer from '@/components/page-container/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useUserStore } from '@/store/user';
import FeatureSwitchList, {
  type ActiveDomainFilter,
  type FeatureSwitchListSummary,
} from './components/feature-switch-list.vue';

const { t } = useI18n();
const router = useRouter();
const userStore = useUserStore();
const listRef = ref<InstanceType<typeof FeatureSwitchList>>();
const searchKeyword = ref('');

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
  domainCounts: {},
  activeDomain: 'all',
});

const tenantLabel = computed(() => userStore.tenantId || userStore.userInfo?.tenantId || '—');
const canViewSecurity = computed(
  () => userStore.permission[SETTINGS_CENTER_PERMISSIONS.securityView] === true
);

const domainTabs = computed(() => [
  {
    key: 'all' as ActiveDomainFilter,
    label: t('settings.features.filterAll'),
    count: summary.value.totalCount,
  },
  ...summary.value.availableDomains.map(domain => ({
    key: domain as ActiveDomainFilter,
    label: t(`settings.features.domains.${domain}`),
    count: summary.value.domainCounts[domain] ?? 0,
  })),
]);

const handleSummaryUpdate = (next: FeatureSwitchListSummary) => {
  summary.value = next;
};

const handleDomainTabChange = (value: string | number) => {
  listRef.value?.selectDomain(String(value) as ActiveDomainFilter);
};

const handleRefresh = () => {
  void listRef.value?.refresh();
};

const goToSecurity = () => {
  void router.push('/settings/security');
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

.settings-features-tabs-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-4);
  min-width: 0;
}

.settings-features-tabs {
  flex: 1 1 auto;
  min-width: 0;
}

.settings-features-tab-label {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
}

.settings-features-tab-count {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.settings-features-search {
  width: 240px;
  flex: 0 0 auto;
  margin-bottom: var(--saber-space-2);
}

.settings-features-body {
  width: 100%;
  min-width: 0;
}

.settings-features-companion {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding: var(--saber-space-5);
  background: var(--saber-surface-muted);
}

.settings-features-companion__body {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
  min-width: 0;
}

.settings-features-companion__heading {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.settings-features-companion__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.settings-features-companion__desc {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
  line-height: var(--saber-line-height-normal);
}

.settings-features-companion__footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
}

.settings-features-companion__arrow {
  margin-left: var(--saber-space-1);
}

@media (max-width: 767px) {
  .settings-features-tabs-bar {
    flex-direction: column;
    align-items: stretch;
    gap: var(--saber-space-2);
  }

  .settings-features-search {
    width: 100%;
    margin-bottom: var(--saber-space-3);
  }

  .settings-features-companion {
    padding: var(--saber-space-4);
  }
}
</style>
