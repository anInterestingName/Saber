<template>
  <page-container layout="content">
    <basic-container>
      <div class="capability-page">
        <header class="capability-page__header">
          <div>
            <h2>{{ t('utilPages.data.title') }}</h2>
            <p>{{ t('utilPages.data.subtitle') }}</p>
          </div>
          <el-segmented v-model="activeGroup" :options="groupOptions" />
        </header>

        <div class="capability-page__content">
          <section class="capability-page__table" :aria-label="t('utilPages.data.tableAriaLabel')">
            <el-table :data="visibleItems" row-key="id">
              <el-table-column prop="name" :label="t('utilPages.data.colName')" min-width="180" />
              <el-table-column prop="scope" :label="t('utilPages.data.colScope')" min-width="260" />
              <el-table-column :label="t('utilPages.data.colStatus')" min-width="110">
                <template #default="{ row }">
                  <el-tag :type="statusType[row.status as CapabilityStatus]" effect="light">
                    {{ t(`utilPages.data.statuses.${row.status}`) }}
                  </el-tag>
                </template>
              </el-table-column>
            </el-table>
          </section>

          <aside class="capability-page__summary" :aria-label="t('utilPages.data.summaryAriaLabel')">
            <h3>{{ activeSummary.title }}</h3>
            <el-descriptions :column="1" border>
              <el-descriptions-item :label="t('utilPages.data.purposeLabel')">
                {{ activeSummary.purpose }}
              </el-descriptions-item>
              <el-descriptions-item :label="t('utilPages.data.availableLabel')">
                {{ t('utilPages.data.itemCount', { count: statusCount.available }) }}
              </el-descriptions-item>
              <el-descriptions-item :label="t('utilPages.data.plannedLabel')">
                {{ t('utilPages.data.itemCount', { count: statusCount.planned }) }}
              </el-descriptions-item>
              <el-descriptions-item :label="t('utilPages.data.restrictedLabel')">
                {{ t('utilPages.data.itemCount', { count: statusCount.restricted }) }}
              </el-descriptions-item>
            </el-descriptions>
            <el-alert
              class="capability-page__note"
              :title="activeSummary.note"
              type="info"
              :closable="false"
              show-icon
            />
          </aside>
        </div>
      </div>
    </basic-container>
  </page-container>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import type { TagProps } from 'element-plus';

type CapabilityGroup = 'basic' | 'collaboration' | 'governance';
type CapabilityStatus = 'available' | 'planned' | 'restricted';

interface CapabilityItem {
  id: string;
  group: CapabilityGroup;
  name: string;
  scope: string;
  status: CapabilityStatus;
}

interface CapabilitySummary {
  title: string;
  purpose: string;
  note: string;
}

const { t } = useI18n();
const groupOptions = computed(() => [
  { label: t('utilPages.data.groups.basic'), value: 'basic' as const },
  { label: t('utilPages.data.groups.collaboration'), value: 'collaboration' as const },
  { label: t('utilPages.data.groups.governance'), value: 'governance' as const },
]);
const activeGroup = ref<CapabilityGroup>('basic');
const items = computed<CapabilityItem[]>(() => [
  {
    id: 'dynamicMenu',
    group: 'basic',
    name: t('utilPages.data.items.dynamicMenu.name'),
    scope: t('utilPages.data.items.dynamicMenu.scope'),
    status: 'available',
  },
  {
    id: 'responsiveWorkspace',
    group: 'basic',
    name: t('utilPages.data.items.responsiveWorkspace.name'),
    scope: t('utilPages.data.items.responsiveWorkspace.scope'),
    status: 'available',
  },
  {
    id: 'offlineCache',
    group: 'basic',
    name: t('utilPages.data.items.offlineCache.name'),
    scope: t('utilPages.data.items.offlineCache.scope'),
    status: 'restricted',
  },
  {
    id: 'i18nTitle',
    group: 'collaboration',
    name: t('utilPages.data.items.i18nTitle.name'),
    scope: t('utilPages.data.items.i18nTitle.scope'),
    status: 'available',
  },
  {
    id: 'fileTransfer',
    group: 'collaboration',
    name: t('utilPages.data.items.fileTransfer.name'),
    scope: t('utilPages.data.items.fileTransfer.scope'),
    status: 'available',
  },
  {
    id: 'realtimeCollab',
    group: 'collaboration',
    name: t('utilPages.data.items.realtimeCollab.name'),
    scope: t('utilPages.data.items.realtimeCollab.scope'),
    status: 'planned',
  },
  {
    id: 'buttonPerm',
    group: 'governance',
    name: t('utilPages.data.items.buttonPerm.name'),
    scope: t('utilPages.data.items.buttonPerm.scope'),
    status: 'available',
  },
  {
    id: 'tenantIsolation',
    group: 'governance',
    name: t('utilPages.data.items.tenantIsolation.name'),
    scope: t('utilPages.data.items.tenantIsolation.scope'),
    status: 'available',
  },
  {
    id: 'clientAudit',
    group: 'governance',
    name: t('utilPages.data.items.clientAudit.name'),
    scope: t('utilPages.data.items.clientAudit.scope'),
    status: 'planned',
  },
]);

const summaries = computed<Record<CapabilityGroup, CapabilitySummary>>(() => ({
  basic: {
    title: t('utilPages.data.summaries.basic.title'),
    purpose: t('utilPages.data.summaries.basic.purpose'),
    note: t('utilPages.data.summaries.basic.note'),
  },
  collaboration: {
    title: t('utilPages.data.summaries.collaboration.title'),
    purpose: t('utilPages.data.summaries.collaboration.purpose'),
    note: t('utilPages.data.summaries.collaboration.note'),
  },
  governance: {
    title: t('utilPages.data.summaries.governance.title'),
    purpose: t('utilPages.data.summaries.governance.purpose'),
    note: t('utilPages.data.summaries.governance.note'),
  },
}));

const statusType: Record<CapabilityStatus, TagProps['type']> = {
  available: 'success',
  planned: 'info',
  restricted: 'warning',
};

const visibleItems = computed(() => items.value.filter(item => item.group === activeGroup.value));
const activeSummary = computed(() => summaries.value[activeGroup.value]);
const statusCount = computed(() => ({
  available: visibleItems.value.filter(item => item.status === 'available').length,
  planned: visibleItems.value.filter(item => item.status === 'planned').length,
  restricted: visibleItems.value.filter(item => item.status === 'restricted').length,
}));
</script>

<style scoped lang="scss">
.capability-page {
  min-width: 0;
}

.capability-page__header {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--saber-space-5);
  padding-bottom: var(--saber-space-4);
  border-bottom: 1px solid var(--saber-border);

  h2,
  p {
    margin: 0;
  }

  h2 {
    color: var(--saber-text-primary);
    font-size: 20px;
    line-height: 28px;
  }

  p {
    margin-top: var(--saber-space-1);
    color: var(--saber-text-secondary);
    line-height: 22px;
  }
}

.capability-page__content {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 320px;
  gap: var(--saber-space-6);
  padding-top: var(--saber-space-5);
}

.capability-page__table {
  min-width: 0;
  overflow-x: auto;
}

.capability-page__summary {
  min-width: 0;

  h3 {
    margin: 0 0 var(--saber-space-3);
    color: var(--saber-text-primary);
    font-size: 16px;
    line-height: 24px;
  }
}

.capability-page__note {
  margin-top: var(--saber-space-4);
}

@media (max-width: 1100px) {
  .capability-page__content {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 767px) {
  .capability-page__header {
    align-items: stretch;
    flex-direction: column;
  }

  :deep(.el-segmented) {
    width: 100%;
  }
}
</style>
