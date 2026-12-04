<template>
  <page-container
    layout="workspace"
    :title="t('commerce.inventory.pageTitle')"
    :description="t('commerce.inventory.pageDesc')"
    :show-breadcrumb="false"
  >
    <template v-if="canView" #actions>
      <el-button v-if="canImport" :type="uncertain ? 'warning' : 'primary'" @click="openImport">
        {{ uncertain ? t('commerce.inventory.resumeImport') : t('commerce.inventory.importCards') }}
      </el-button>
      <el-button
        :icon="Refresh"
        :loading="cardLoading || batchLoading"
        @click="tab === 'cards' ? refreshCards() : refreshBatches()"
      >
        {{ t('common.refresh') }}
      </el-button>
    </template>

    <template v-if="canView" #tabs>
      <el-tabs v-model="tab">
        <el-tab-pane name="cards" :label="t('commerce.inventory.cardsTab')" />
        <el-tab-pane name="batches" :label="t('commerce.inventory.batchesTab')" />
      </el-tabs>
    </template>

    <el-result v-if="!canView" icon="warning" :title="t('commerce.inventory.noPermission')" />
    <template v-else>
      <search-panel
        :model="filters"
        :loading="cardLoading || batchLoading"
        @search="search"
        @reset="reset"
      >
        <el-col :xs="24" :sm="8">
          <el-form-item :label="t('commerce.inventory.skuId')">
            <el-input v-model.trim="filters.sku_id" maxlength="19" clearable />
          </el-form-item>
        </el-col>
        <el-col v-if="tab === 'cards'" :xs="24" :sm="8">
          <el-form-item :label="t('commerce.inventory.batchId')">
            <el-input v-model.trim="filters.batch_id" maxlength="19" clearable />
          </el-form-item>
        </el-col>
        <el-col v-if="tab === 'cards'" :xs="24" :sm="8">
          <el-form-item :label="t('commerce.inventory.stockStatus')">
            <el-select v-model="filters.status">
              <el-option :label="t('commerce.common.all')" :value="0" />
              <el-option
                v-for="(label, status) in states"
                :key="status"
                :label="label"
                :value="Number(status)"
              />
            </el-select>
          </el-form-item>
        </el-col>
      </search-panel>

      <list-panel title="">
        <template v-if="tab === 'cards'">
          <el-table v-loading="cardLoading" :data="cards" row-key="id">
            <el-table-column :label="t('commerce.inventory.cardId')" min-width="180">
              <template #default="{ row }">
                <commerce-id-chip :value="row.id" shorten />
              </template>
            </el-table-column>
            <el-table-column :label="t('commerce.inventory.skuId')" min-width="180">
              <template #default="{ row }">
                <commerce-id-chip :value="row.sku_id" shorten />
              </template>
            </el-table-column>
            <el-table-column :label="t('commerce.inventory.batchId')" min-width="180">
              <template #default="{ row }">
                <commerce-id-chip :value="row.batch_id" shorten />
              </template>
            </el-table-column>
            <el-table-column :label="t('commerce.inventory.cardCode')" min-width="100">
              <template #default>
                <span class="saber-mono">******</span>
              </template>
            </el-table-column>
            <el-table-column :label="t('common.status')" min-width="115">
              <template #default="{ row }">
                <commerce-status-tag
                  :type="stateTones[row.status] ?? 'info'"
                  :label="states[row.status] || String(row.status)"
                />
              </template>
            </el-table-column>
            <el-table-column
              v-if="canEdit"
              :label="t('common.actions')"
              width="130"
              fixed="right"
              align="center"
            >
              <template #default="{ row }">
                <el-button
                  v-if="row.status === 1 || row.status === 3"
                  link
                  type="primary"
                  :disabled="busy"
                  @click="toggle(row as CardSummary)"
                >
                  {{
                    row.status === 1
                      ? t('commerce.inventory.disableCard')
                      : t('commerce.inventory.enableCard')
                  }}
                </el-button>
              </template>
            </el-table-column>
            <template #empty>
              <el-empty :description="t('commerce.inventory.emptyCards')" />
            </template>
          </el-table>
        </template>

        <template v-else>
          <el-table v-loading="batchLoading" :data="batches" row-key="id">
            <el-table-column :label="t('commerce.inventory.batchId')" min-width="185">
              <template #default="{ row }">
                <commerce-id-chip :value="row.id" shorten />
              </template>
            </el-table-column>
            <el-table-column :label="t('commerce.inventory.skuId')" min-width="185">
              <template #default="{ row }">
                <commerce-id-chip :value="row.sku_id" shorten />
              </template>
            </el-table-column>
            <el-table-column :label="t('commerce.inventory.importedCount')" min-width="130">
              <template #default="{ row }">
                <span class="saber-mono">{{ formatPoints(row.card_count) }}</span>
              </template>
            </el-table-column>
            <el-table-column :label="t('commerce.inventory.importedAt')" min-width="185">
              <template #default="{ row }">
                <span class="saber-mono inventory-time">{{ formatDateTime(row.create_time) }}</span>
              </template>
            </el-table-column>
            <el-table-column :label="t('common.actions')" width="130" fixed="right" align="center">
              <template #default="{ row }">
                <el-button link type="primary" @click="showBatch(row as BatchSummary)">
                  {{ t('commerce.inventory.viewStock') }}
                </el-button>
              </template>
            </el-table-column>
            <template #empty>
              <el-empty :description="t('commerce.inventory.emptyBatches')" />
            </template>
          </el-table>
        </template>

        <template #footer>
          <list-pagination
            v-if="tab === 'cards'"
            v-model:current-page="cardPage.currentPage"
            v-model:page-size="cardPage.pageSize"
            :total="cardPage.total"
            :disabled="cardLoading"
            @change="refreshCards"
          />
          <list-pagination
            v-else
            v-model:current-page="batchPage.currentPage"
            v-model:page-size="batchPage.pageSize"
            :total="batchPage.total"
            :disabled="batchLoading"
            @change="refreshBatches"
          />
        </template>
      </list-panel>
    </template>

    <card-import-dialog
      ref="importDialogRef"
      @update:uncertain="val => (uncertain = val)"
      @imported="handleImported"
    />
  </page-container>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import { Refresh } from '@element-plus/icons-vue';
import { ElMessage, type TagProps } from 'element-plus';
import {
  getCardBatches,
  getCards,
  setCardStatus,
  type BatchSummary,
  type CardSummary,
} from '@/api/commerce/inventory';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import PageContainer from '@/components/page-container/main.vue';
import SearchPanel from '@/components/search-panel/main.vue';
import { usePagedList } from '@/composables/usePagedList';
import { positiveInt64 } from './adminInput';
import { useCommerceAction, useConfirmedAction } from './adminSupport';
import CardImportDialog from './components/card-import-dialog.vue';
import CommerceIdChip from './components/commerce-id-chip.vue';
import CommerceStatusTag from './components/commerce-status-tag.vue';
import { formatDateTime, formatPoints } from './selfServicePresentation';

const { t } = useI18n();
const route = typeof useRoute === 'function' ? useRoute() : undefined;
const canView = useCommerceAction('inventory:view');
const canEdit = useCommerceAction('inventory:edit');
const canImport = useCommerceAction('inventory:import');
const { busy, run } = useConfirmedAction();
const states = computed<Record<number, string>>(() => ({
  1: t('commerce.inventory.stateAvailable'),
  2: t('commerce.inventory.stateSold'),
  3: t('commerce.inventory.stateDisabled'),
}));
const stateTones: Record<number, TagProps['type']> = { 1: 'success', 2: 'info', 3: 'warning' };
const initialQuery = () => ({ sku_id: '', batch_id: '', status: 0 });
const filters = ref(initialQuery());
const tab = ref('cards');
const {
  data: cards,
  page: cardPage,
  loading: cardLoading,
  search: searchCards,
  refresh: refreshCards,
} = usePagedList({
  createInitialQuery: initialQuery,
  fetcher: getCards,
  resolveResponse: result => result,
});
const {
  data: batches,
  page: batchPage,
  loading: batchLoading,
  search: searchBatches,
  refresh: refreshBatches,
} = usePagedList({
  createInitialQuery: () => ({ sku_id: '' }),
  fetcher: getCardBatches,
  resolveResponse: result => result,
});
const search = () => {
  if (!canView.value) return;
  const { sku_id, batch_id } = filters.value;
  if (
    (sku_id && !positiveInt64(sku_id)) ||
    (tab.value === 'cards' && batch_id && !positiveInt64(batch_id))
  ) {
    ElMessage.warning(t('commerce.inventory.invalidFilterId'));
    return;
  }
  return tab.value === 'cards' ? searchCards(filters.value) : searchBatches({ sku_id });
};
const reset = () => {
  filters.value = initialQuery();
  return search();
};
const showBatch = (batch: BatchSummary) => {
  filters.value = { sku_id: batch.sku_id, batch_id: batch.id, status: 0 };
  tab.value = 'cards';
};
watch(tab, search);
onMounted(search);
const toggle = (card: CardSummary) => {
  if (!canEdit.value || ![1, 3].includes(card.status)) return;
  const next = card.status === 1 ? 3 : 1;
  return run(
    t(
      next === 3 ? 'commerce.inventory.confirmDisableCard' : 'commerce.inventory.confirmEnableCard',
      {
        id: card.id,
      }
    ),
    async () => {
      await setCardStatus(card.id, next);
      await refreshCards();
    }
  );
};

const importDialogRef = ref<InstanceType<typeof CardImportDialog>>();
const uncertain = ref(false);
const openImport = () => {
  if (!canImport.value) return;
  importDialogRef.value?.openGlobal(filters.value.sku_id);
};
const handleImported = () => Promise.all([refreshCards(), refreshBatches()]);

onMounted(() => {
  const rawSkuId = route?.query?.sku_id;
  const skuId = typeof rawSkuId === 'string' ? rawSkuId.trim() : '';
  if (skuId && positiveInt64(skuId)) {
    filters.value.sku_id = skuId;
    if (canView.value) void searchCards({ ...filters.value });
  }
});
</script>

<style scoped>
.inventory-time {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  white-space: nowrap;
}
</style>
