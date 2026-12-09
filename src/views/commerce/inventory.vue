<template>
  <page-container
    layout="workspace"
    :title="t('commerce.inventory.pageTitle')"
    :description="t('commerce.inventory.pageDesc')"
    :show-breadcrumb="false"
  >
    <template v-if="canView" #actions>
      <el-button :icon="Search" @click="openLookupDialog">
        {{ t('commerce.inventory.lookupToolbarBtn') }}
      </el-button>
      <el-button v-if="canImport" :type="uncertain ? 'warning' : 'primary'" @click="openImport">
        {{ uncertain ? t('commerce.inventory.resumeImport') : t('commerce.inventory.importCards') }}
      </el-button>
      <el-button
        :icon="Refresh"
        :loading="activeLoading"
        @click="refreshActiveTab"
      >
        {{ t('common.refresh') }}
      </el-button>
    </template>

    <template v-if="canView" #tabs>
      <el-tabs v-model="tab">
        <el-tab-pane name="skus" :label="t('commerce.inventory.skusTab')" />
        <el-tab-pane name="cards" :label="t('commerce.inventory.cardsTab')" />
        <el-tab-pane name="batches" :label="t('commerce.inventory.batchesTab')" />
      </el-tabs>
    </template>

    <el-result v-if="!canView" icon="warning" :title="t('commerce.inventory.noPermission')" />
    <template v-else>
      <metric-strip
        v-if="tab === 'skus'"
        :items="skuKpiItems"
        :interactive="false"
        :columns="4"
      />

      <search-panel
        :model="searchPanelModel"
        :loading="activeLoading"
        @search="search"
        @reset="reset"
      >
        <el-col :xs="24" :sm="8">
          <el-form-item :label="t('commerce.inventory.filterProduct')" prop="product_id">
            <el-select
              v-model="filters.product_id"
              filterable
              clearable
              :value-on-clear="''"
              :placeholder="t('commerce.inventory.allProducts')"
              :loading="skuOptionsLoading"
              @change="handleProductFilterChange"
            >
              <el-option
                v-for="prod in productFilterOptions"
                :key="prod.product_id"
                :value="prod.product_id"
                :label="prod.product_code ? `${prod.product_name} (${prod.product_code})` : prod.product_name"
              />
            </el-select>
          </el-form-item>
        </el-col>

        <el-col v-if="tab !== 'skus'" :xs="24" :sm="8">
          <el-form-item :label="t('commerce.inventory.filterSku')" prop="sku_id">
            <el-select
              v-model="filters.sku_id"
              filterable
              clearable
              :value-on-clear="''"
              :placeholder="t('commerce.inventory.allSkus')"
              :loading="skuOptionsLoading"
              @change="handleSkuFilterChange"
            >
              <el-option-group
                v-for="group in groupedSkuFilterOptions"
                :key="group.product_id"
                :label="group.product_code ? `${group.product_name} (${group.product_code})` : group.product_name"
              >
                <el-option
                  v-for="opt in group.options"
                  :key="opt.sku_id"
                  :value="opt.sku_id"
                  :label="`${opt.sku_name} (${opt.sku_code})`"
                >
                  <div class="filter-sku-option">
                    <span class="filter-sku-option__name">{{ opt.sku_name }} ({{ opt.sku_code }})</span>
                    <span class="filter-sku-option__stock saber-mono">
                      {{ t('commerce.inventory.skuStockCount', { count: formatPoints(opt.available_count) }) }}
                    </span>
                  </div>
                </el-option>
              </el-option-group>
            </el-select>
          </el-form-item>
        </el-col>

        <el-col v-if="tab === 'skus'" :xs="24" :sm="8">
          <el-form-item :label="t('commerce.inventory.onlyAlertSkus')" prop="onlyAlertSkus">
            <el-switch v-model="onlyAlertSkus" />
          </el-form-item>
        </el-col>

        <el-col v-if="tab === 'cards'" :xs="24" :sm="8">
          <el-form-item :label="t('commerce.inventory.filterBatch')" prop="batch_id">
            <el-select
              v-model="filters.batch_id"
              filterable
              clearable
              :value-on-clear="''"
              :placeholder="t('commerce.inventory.allBatches')"
              :loading="batchOptionsLoading"
            >
              <el-option
                v-for="batch in batchFilterOptions"
                :key="batch.id"
                :value="batch.id"
                :label="batch.source_name ? `${batch.source_name} (${shortenSnowflakeId(batch.id)})` : batch.id"
              />
            </el-select>
          </el-form-item>
        </el-col>

        <el-col v-if="tab === 'cards'" :xs="24" :sm="8">
          <el-form-item :label="t('commerce.inventory.filterOrderNo')" prop="order_no">
            <el-input
              v-model.trim="filters.order_no"
              maxlength="64"
              clearable
              :placeholder="t('commerce.inventory.filterOrderNoPlaceholder')"
            />
          </el-form-item>
        </el-col>

        <el-col v-if="tab === 'cards'" :xs="24" :sm="8">
          <el-form-item :label="t('commerce.inventory.filterTimeRange')" prop="dates">
            <el-date-picker
              v-model="dates"
              type="datetimerange"
              :start-placeholder="t('commerce.common.startTime')"
              :end-placeholder="t('commerce.common.endTime')"
              class="inventory-date-range"
            />
          </el-form-item>
        </el-col>
      </search-panel>

      <list-panel
        title=""
        :failed="activeFailed"
        :loading="activeLoading"
        :selected-count="tab === 'cards' && canEdit ? selectedRows.length : 0"
        @retry="refreshActiveTab"
        @clear-selection="clearCardSelection()"
      >
        <template v-if="tab === 'cards' && canEdit && selectedRows.length > 0" #selection>
          <div class="batch-selection-bar">
            <div class="batch-selection-bar__info">
              <span class="batch-selection-bar__count saber-mono">
                {{ t('commerce.inventory.selectedCount', { count: selectedRows.length }) }}
              </span>
              <span class="batch-selection-bar__hint">
                {{ t('commerce.inventory.batchLimitHint') }}
              </span>
            </div>
            <div class="batch-selection-bar__actions">
              <el-button
                size="small"
                :disabled="busy || selectedAvailableIds.length === 0"
                @click="runBatchDisable"
              >
                {{ t('commerce.inventory.batchDisable') }}
              </el-button>
              <el-button
                size="small"
                :disabled="busy || selectedDisabledIds.length === 0"
                @click="runBatchEnable"
              >
                {{ t('commerce.inventory.batchEnable') }}
              </el-button>
              <el-button
                size="small"
                type="primary"
                plain
                :disabled="busy || selectedUnsoldIds.length === 0"
                @click="openTransferForSelection"
              >
                {{ t('commerce.inventory.batchTransfer') }}
              </el-button>
              <el-button
                size="small"
                type="danger"
                plain
                :disabled="busy || selectedUnsoldIds.length === 0"
                @click="runBatchDelete"
              >
                {{ t('commerce.inventory.batchDelete') }}
              </el-button>
              <el-button size="small" link @click="clearCardSelection()">
                {{ t('commerce.inventory.batchClearSelection') }}
              </el-button>
            </div>
          </div>
        </template>

        <template v-if="tab === 'cards'">
          <div class="cards-toolbar-head">
            <status-tabs
              :model-value="String(filters.status)"
              :items="cardStatusTabItems"
              :disabled="cardLoading"
              @update:model-value="handleStatusTabChange"
            />
          </div>

          <el-table
            ref="cardTableRef"
            v-loading="cardLoading"
            :data="cards"
            row-key="id"
            @selection-change="handleCardSelectionChange"
          >
            <el-table-column
              v-if="canEdit"
              type="selection"
              width="46"
              :selectable="isCardSelectable"
            />

            <el-table-column :label="t('commerce.inventory.cardId')" min-width="175">
              <template #default="{ row }">
                <copy-chip :value="row.id" size="small" truncate />
              </template>
            </el-table-column>

            <el-table-column :label="t('commerce.inventory.colProduct')" min-width="210">
              <template #default="{ row }">
                <div v-if="row.product_name || row.sku_name" class="inventory-entity-cell">
                  <span class="inventory-entity-cell__primary">{{ row.product_name || '—' }}</span>
                  <div class="inventory-entity-cell__sub">
                    <el-button
                      link
                      type="primary"
                      size="small"
                      @click="lockSkuFilter(row as CardSummary)"
                    >
                      {{ row.sku_name || shortenSnowflakeId(row.sku_id) }}
                    </el-button>
                    <span v-if="row.sku_code" class="inventory-code-chip saber-mono">
                      {{ row.sku_code }}
                    </span>
                  </div>
                </div>
                <copy-chip v-else :value="row.sku_id" size="small" truncate />
              </template>
            </el-table-column>

            <el-table-column :label="t('commerce.inventory.filterBatch')" min-width="185">
              <template #default="{ row }">
                <div class="inventory-entity-cell">
                  <el-button
                    v-if="row.batch_source_name"
                    link
                    type="primary"
                    size="small"
                    class="inventory-batch-link"
                    @click="lockBatchFilter(row as CardSummary)"
                  >
                    {{ row.batch_source_name }}
                  </el-button>
                  <copy-chip :value="row.batch_id" size="small" truncate />
                </div>
              </template>
            </el-table-column>

            <el-table-column :label="t('commerce.inventory.cardCode')" min-width="96">
              <template #default>
                <span class="saber-mono">******</span>
              </template>
            </el-table-column>

            <el-table-column :label="t('common.status')" min-width="105">
              <template #default="{ row }">
                <status-tag
                  :type="stateTones[row.status] ?? 'neutral'"
                  :label="states[row.status] || String(row.status)"
                />
              </template>
            </el-table-column>

            <el-table-column :label="t('commerce.inventory.colOrderNo')" min-width="190">
              <template #default="{ row }">
                <div v-if="row.order_no" class="inventory-order-cell">
                  <el-button
                    v-if="row.order_id && canViewOrder"
                    link
                    type="primary"
                    class="saber-mono"
                    @click="openOrderDrawer(row.order_id)"
                  >
                    {{ row.order_no }}
                  </el-button>
                  <copy-chip v-else :value="row.order_no" size="small" />
                </div>
                <span v-else class="inventory-muted">—</span>
              </template>
            </el-table-column>

            <el-table-column :label="t('commerce.inventory.colCreateTime')" min-width="185">
              <template #default="{ row }">
                <div class="inventory-time-cell">
                  <span class="saber-mono inventory-time">{{ formatDateTime(row.create_time) }}</span>
                  <span v-if="row.sold_time" class="saber-mono inventory-time">
                    {{ t('commerce.inventory.colSoldTime') }}: {{ formatDateTime(row.sold_time) }}
                  </span>
                </div>
              </template>
            </el-table-column>

            <el-table-column
              v-if="canEdit || canViewOrder"
              :label="t('common.actions')"
              width="165"
              fixed="right"
              align="center"
            >
              <template #default="{ row }">
                <row-actions
                  :show-edit="false"
                  :show-delete="false"
                  :max-inline="2"
                  :disabled="busy"
                  :actions="cardRowActions(row as CardSummary)"
                  @action="key => handleCardRowAction(key, row as CardSummary)"
                />
              </template>
            </el-table-column>

            <template #empty>
              <el-empty :description="t('commerce.inventory.emptyCards')" />
            </template>
          </el-table>
        </template>

        <template v-else-if="tab === 'batches'">
          <el-table v-loading="batchLoading" :data="batches" row-key="id">
            <el-table-column :label="t('commerce.inventory.batchId')" min-width="175">
              <template #default="{ row }">
                <copy-chip :value="row.id" size="small" truncate />
              </template>
            </el-table-column>

            <el-table-column :label="t('commerce.inventory.colSourceName')" min-width="175">
              <template #default="{ row }">
                <span>{{ row.source_name || '—' }}</span>
              </template>
            </el-table-column>

            <el-table-column :label="t('commerce.inventory.colProduct')" min-width="210">
              <template #default="{ row }">
                <div v-if="row.product_name || row.sku_name" class="inventory-entity-cell">
                  <span class="inventory-entity-cell__primary">{{ row.product_name || '—' }}</span>
                  <div class="inventory-entity-cell__sub">
                    <span>{{ row.sku_name || shortenSnowflakeId(row.sku_id) }}</span>
                    <span v-if="row.sku_code" class="inventory-code-chip saber-mono">
                      {{ row.sku_code }}
                    </span>
                  </div>
                </div>
                <copy-chip v-else :value="row.sku_id" size="small" truncate />
              </template>
            </el-table-column>

            <el-table-column :label="t('commerce.inventory.colBatchProgress')" min-width="250">
              <template #default="{ row }">
                <div class="batch-progress-cell">
                  <div class="batch-progress-cell__counts saber-mono">
                    <span>{{ formatPoints(row.card_count) }}</span>
                    <span class="batch-progress-cell__sep">·</span>
                    <span class="batch-progress-cell__avail">
                      {{ t('commerce.inventory.colAvailableCount') }} {{ formatPoints(row.available_count ?? 0) }}
                    </span>
                    <span class="batch-progress-cell__sold">
                      {{ t('commerce.inventory.colSoldCount') }} {{ formatPoints(row.sold_count ?? 0) }}
                    </span>
                    <span class="batch-progress-cell__disabled">
                      {{ t('commerce.inventory.colDisabledCount') }} {{ formatPoints(row.disabled_count ?? 0) }}
                    </span>
                  </div>
                  <div v-if="row.card_count > 0" class="batch-progress-bar">
                    <span
                      class="batch-progress-bar__seg batch-progress-bar__seg--avail"
                      :style="{ width: batchPercent(row.available_count ?? 0, row.card_count) }"
                    />
                    <span
                      class="batch-progress-bar__seg batch-progress-bar__seg--sold"
                      :style="{ width: batchPercent(row.sold_count ?? 0, row.card_count) }"
                    />
                    <span
                      class="batch-progress-bar__seg batch-progress-bar__seg--disabled"
                      :style="{ width: batchPercent(row.disabled_count ?? 0, row.card_count) }"
                    />
                  </div>
                </div>
              </template>
            </el-table-column>

            <el-table-column :label="t('commerce.inventory.importedAt')" min-width="175">
              <template #default="{ row }">
                <span class="saber-mono inventory-time">{{ formatDateTime(row.create_time) }}</span>
              </template>
            </el-table-column>

            <el-table-column :label="t('common.actions')" width="190" fixed="right" align="center">
              <template #default="{ row }">
                <row-actions
                  :show-edit="false"
                  :show-delete="false"
                  :max-inline="2"
                  :disabled="busy"
                  :actions="batchRowActions(row as BatchSummary)"
                  @action="key => handleBatchRowAction(key, row as BatchSummary)"
                />
              </template>
            </el-table-column>

            <template #empty>
              <el-empty :description="t('commerce.inventory.emptyBatches')" />
            </template>
          </el-table>
        </template>

        <template v-else>
          <el-table v-loading="skuOptionsLoading" :data="filteredSkuTableRows" row-key="sku_id">
            <el-table-column :label="t('commerce.inventory.colProduct')" min-width="235">
              <template #default="{ row }">
                <div class="inventory-entity-cell">
                  <div class="inventory-entity-cell__head">
                    <span class="inventory-entity-cell__primary">{{ row.product_name }}</span>
                    <span v-if="row.product_code" class="inventory-code-chip saber-mono">
                      {{ row.product_code }}
                    </span>
                  </div>
                  <div class="inventory-entity-cell__sub">
                    <span>{{ row.sku_name }}</span>
                    <span v-if="row.sku_code" class="inventory-code-chip saber-mono">
                      {{ row.sku_code }}
                    </span>
                    <status-tag
                      v-if="row.sku_status !== 1"
                      tone="warning"
                      :label="t('commerce.inventory.skuDisabledTag')"
                    />
                  </div>
                  <copy-chip :value="row.sku_id" size="small" truncate />
                </div>
              </template>
            </el-table-column>

            <el-table-column :label="t('commerce.inventory.colDeliveryFormat')" min-width="240">
              <template #default="{ row }">
                <div class="sku-delivery-cell">
                  <div class="sku-delivery-cell__badges">
                    <status-tag
                      variant="category"
                      :label="
                        row.effective_card_format?.mode === 'structured'
                          ? t('commerce.product.structuredFormatBadge', {
                              count: row.effective_card_format.fields?.length ?? 0,
                            })
                          : t('commerce.product.plainFormatBadge')
                      "
                    />
                    <status-tag
                      v-if="row.has_custom_delivery || row.has_custom_format"
                      variant="category"
                      :label="t('commerce.product.customUrlBadge')"
                    />
                  </div>
                  <span class="sku-delivery-cell__format saber-mono">
                    {{ formatCardFormatSummary(row.effective_card_format) }}
                  </span>
                  <span v-if="row.effective_redeem_url" class="sku-delivery-cell__url saber-mono">
                    {{ row.effective_redeem_url }}
                  </span>
                </div>
              </template>
            </el-table-column>

            <el-table-column :label="t('commerce.inventory.colAvailableCount')" min-width="110">
              <template #default="{ row }">
                <status-tag
                  :type="skuAvailableTone(row as InventorySkuOption)"
                  :label="formatPoints(row.available_count)"
                />
              </template>
            </el-table-column>

            <el-table-column :label="t('commerce.inventory.colSoldCount')" min-width="95">
              <template #default="{ row }">
                <span class="saber-mono">{{ formatPoints(row.sold_count) }}</span>
              </template>
            </el-table-column>

            <el-table-column :label="t('commerce.inventory.colDisabledCount')" min-width="95">
              <template #default="{ row }">
                <span class="saber-mono">{{ formatPoints(row.disabled_count) }}</span>
              </template>
            </el-table-column>

            <el-table-column :label="t('common.actions')" width="210" fixed="right" align="center">
              <template #default="{ row }">
                <row-actions
                  :show-edit="false"
                  :show-delete="false"
                  :max-inline="2"
                  :disabled="busy"
                  :actions="skuRowActions(row as InventorySkuOption)"
                  @action="key => handleSkuRowAction(key, row as InventorySkuOption)"
                />
              </template>
            </el-table-column>

            <template #empty>
              <el-empty :description="t('commerce.inventory.skuOptionsEmpty')" />
            </template>
          </el-table>
        </template>

        <template v-if="tab !== 'skus'" #footer>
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

    <app-dialog
      v-model="lookupDialogVisible"
      size="md"
      :title="t('commerce.inventory.lookupDialogTitle')"
      :subtitle="t('commerce.inventory.lookupSecurityHint')"
      destroy-on-close
      @close="handleLookupDialogClose"
    >
      <div class="lookup-dialog">
        <div class="lookup-dialog__controls">
          <el-input
            v-model="lookupText"
            class="lookup-dialog__input"
            autocomplete="off"
            spellcheck="false"
            clearable
            :placeholder="t('commerce.inventory.lookupPlaceholder')"
            @keyup.enter="runLookup"
            @clear="clearLookup"
          />
          <el-button
            type="primary"
            :icon="Search"
            :loading="lookupLoading"
            @click="runLookup"
          >
            {{ t('commerce.inventory.lookupAction') }}
          </el-button>
          <el-button v-if="lookupActive || lookupText" @click="clearLookup">
            {{ t('commerce.inventory.lookupClear') }}
          </el-button>
        </div>

        <div v-if="lookupActive" class="lookup-dialog__summary">
          <status-tag
            :type="lookupResults.length > 0 ? 'success' : 'neutral'"
            :label="
              lookupResults.length > 0
                ? t('commerce.inventory.lookupMatchBadge', { count: lookupResults.length })
                : t('commerce.inventory.lookupEmptyResult')
            "
          />
        </div>

        <el-table
          v-if="lookupActive && lookupResults.length > 0"
          v-loading="lookupLoading"
          :data="lookupResults"
          row-key="id"
        >
          <el-table-column :label="t('commerce.inventory.cardId')" min-width="155">
            <template #default="{ row }">
              <copy-chip :value="row.id" size="small" truncate />
            </template>
          </el-table-column>

          <el-table-column :label="t('commerce.inventory.colProduct')" min-width="180">
            <template #default="{ row }">
              <div v-if="row.product_name || row.sku_name" class="inventory-entity-cell">
                <span class="inventory-entity-cell__primary">{{ row.product_name || '—' }}</span>
                <div class="inventory-entity-cell__sub">
                  <el-button
                    link
                    type="primary"
                    size="small"
                    @click="jumpToSkuFromLookup(row as CardSummary)"
                  >
                    {{ row.sku_name || shortenSnowflakeId(row.sku_id) }}
                  </el-button>
                  <span v-if="row.sku_code" class="inventory-code-chip saber-mono">
                    {{ row.sku_code }}
                  </span>
                </div>
              </div>
              <el-button
                v-else
                link
                type="primary"
                size="small"
                class="saber-mono"
                @click="jumpToSkuFromLookup(row as CardSummary)"
              >
                {{ row.sku_id }}
              </el-button>
            </template>
          </el-table-column>

          <el-table-column :label="t('commerce.inventory.filterBatch')" min-width="155">
            <template #default="{ row }">
              <div class="inventory-entity-cell">
                <el-button
                  v-if="row.batch_source_name"
                  link
                  type="primary"
                  size="small"
                  class="inventory-batch-link"
                  @click="jumpToBatchFromLookup(row as CardSummary)"
                >
                  {{ row.batch_source_name }}
                </el-button>
                <el-button
                  v-else
                  link
                  type="primary"
                  size="small"
                  class="inventory-batch-link saber-mono"
                  @click="jumpToBatchFromLookup(row as CardSummary)"
                >
                  {{ shortenSnowflakeId(row.batch_id) }}
                </el-button>
                <copy-chip :value="row.batch_id" size="small" truncate />
              </div>
            </template>
          </el-table-column>

          <el-table-column :label="t('commerce.inventory.cardCode')" min-width="88">
            <template #default>
              <span class="saber-mono">******</span>
            </template>
          </el-table-column>

          <el-table-column :label="t('common.status')" min-width="95">
            <template #default="{ row }">
              <status-tag
                :type="stateTones[row.status] ?? 'info'"
                :label="states[row.status] || String(row.status)"
              />
            </template>
          </el-table-column>

          <el-table-column :label="t('commerce.inventory.colOrderNo')" min-width="165">
            <template #default="{ row }">
              <div v-if="row.order_no" class="inventory-order-cell">
                <el-button
                  v-if="row.order_id && canViewOrder"
                  link
                  type="primary"
                  class="saber-mono"
                  @click="openOrderDrawer(row.order_id)"
                >
                  {{ row.order_no }}
                </el-button>
                <copy-chip v-else :value="row.order_no" size="small" />
              </div>
              <span v-else class="inventory-muted">—</span>
            </template>
          </el-table-column>

          <el-table-column :label="t('commerce.inventory.colCreateTime')" min-width="165">
            <template #default="{ row }">
              <div class="inventory-time-cell">
                <span class="saber-mono inventory-time">{{ formatDateTime(row.create_time) }}</span>
                <span v-if="row.sold_time" class="saber-mono inventory-time">
                  {{ t('commerce.inventory.colSoldTime') }}: {{ formatDateTime(row.sold_time) }}
                </span>
              </div>
            </template>
          </el-table-column>

          <el-table-column
            v-if="canEdit || canViewOrder"
            :label="t('common.actions')"
            width="135"
            fixed="right"
            align="center"
          >
            <template #default="{ row }">
              <row-actions
                :show-edit="false"
                :show-delete="false"
                :max-inline="1"
                :disabled="busy"
                :actions="cardRowActions(row as CardSummary)"
                @action="key => handleCardRowAction(key, row as CardSummary)"
              />
            </template>
          </el-table-column>
        </el-table>
      </div>

      <template #footer="{ close }">
        <el-button @click="close">{{ t('common.close') }}</el-button>
      </template>
    </app-dialog>

    <inventory-transfer-dialog
      v-model="transferVisible"
      :card-ids="transferCardIds"
      :source-sku-ids="transferSourceSkuIds"
      :sku-options="skuOptions"
      @transferred="handleTransferred"
    />

    <order-detail-drawer
      v-model="orderDrawerVisible"
      :personal="false"
      :order-id="activeOrderId"
      :can-deliver="false"
      :can-view-subscriptions="false"
      :can-reconcile="canReconcile"
      @refreshed="refreshCards"
    />
  </page-container>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  useRoute,
  useRouter,
  type LocationQuery,
  type LocationQueryValue,
} from 'vue-router';
import { Refresh, Search } from '@element-plus/icons-vue';
import type { TableInstance } from 'element-plus';
import {
  batchDeleteCards,
  batchOperateCardsByScope,
  batchSetCardStatus,
  getCardBatches,
  getCards,
  getInventorySkuOptions,
  lookupCardByContent,
  setCardStatus,
  type BatchSummary,
  type CardStatusCounts,
  type CardSummary,
  type InventorySkuOption,
  type InventorySkuOptionsResult,
} from '@/api/commerce/inventory';
import AppDialog from '@/components/app-dialog/main.vue';
import CopyChip from '@/components/copy-chip/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import MetricStrip from '@/components/metric-strip/main.vue';
import PageContainer from '@/components/page-container/main.vue';
import RowActions, { type RowActionItem } from '@/components/row-actions/main.vue';
import SearchPanel from '@/components/search-panel/main.vue';
import StatusTabs from '@/components/status-tabs/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { usePagedList } from '@/composables/usePagedList';
import { useTableSelection } from '@/composables/useTableSelection';
import { useUserStore } from '@/store/user';
import type { MetricStripItem, StatusTabItem, StatusTone } from '@/types/primitives';
import { showSuccessMessage, showWarningMessage } from '@/utils/feedback';
import { positiveInt64 } from './adminInput';
import { useCommerceAction, useConfirmedAction } from './adminSupport';
import { formatCardFormatSummary } from './cardUsagePresentation';
import CardImportDialog from './components/card-import-dialog.vue';
import InventoryTransferDialog from './components/inventory-transfer-dialog.vue';
import OrderDetailDrawer from './components/order-detail-drawer.vue';
import { formatDateTime, formatPoints, shortenSnowflakeId } from './selfServicePresentation';

type InventoryTab = 'cards' | 'batches' | 'skus';

const MAX_BATCH_SELECTION = 200;

const { t } = useI18n();
const route = typeof useRoute === 'function' ? useRoute() : undefined;
const router = typeof useRouter === 'function' ? useRouter() : undefined;
const user = useUserStore();

const canView = useCommerceAction('inventory:view');
const canEdit = useCommerceAction('inventory:edit');
const canImport = useCommerceAction('inventory:import');
const canEditCatalog = useCommerceAction('catalog:edit');
const canViewOrder = useCommerceAction('order:view');
const canReconcile = useCommerceAction('reconcile:view');
const { busy, run } = useConfirmedAction();

const states = computed<Record<number, string>>(() => ({
  1: t('commerce.inventory.stateAvailable'),
  2: t('commerce.inventory.stateSold'),
  3: t('commerce.inventory.stateDisabled'),
}));
const stateTones: Record<number, StatusTone> = { 1: 'success', 2: 'neutral', 3: 'warning' };

const initialQuery = () => ({
  product_id: '',
  sku_id: '',
  batch_id: '',
  status: 0,
  order_no: '',
});
const filters = ref(initialQuery());
const dates = ref<[Date, Date] | null>(null);
const onlyAlertSkus = ref(false);
const searchPanelModel = computed(() => ({
  ...filters.value,
  onlyAlertSkus: onlyAlertSkus.value,
  dates: dates.value,
}));
const tab = ref<InventoryTab>('skus');

const statusCounts = ref<CardStatusCounts>();
const skuOptionsResult = ref<InventorySkuOptionsResult | null>(null);
const skuOptionsLoading = ref(false);
const skuOptionsFailed = ref(false);
const batchOptions = ref<BatchSummary[]>([]);
const batchOptionsLoading = ref(false);
let skuOptionsSeq = 0;
let batchOptionsSeq = 0;

const skuOptions = computed(() => skuOptionsResult.value?.records ?? []);

const productFilterOptions = computed(() => {
  const seen = new Map<
    string,
    { product_id: string; product_name: string; product_code: string }
  >();
  for (const item of skuOptions.value) {
    if (!seen.has(item.product_id)) {
      seen.set(item.product_id, {
        product_id: item.product_id,
        product_name: item.product_name,
        product_code: item.product_code,
      });
    }
  }
  return Array.from(seen.values());
});

const groupedSkuFilterOptions = computed(() => {
  const targetProductId = filters.value.product_id;
  const map = new Map<
    string,
    { product_id: string; product_name: string; product_code: string; options: InventorySkuOption[] }
  >();
  for (const item of skuOptions.value) {
    if (targetProductId && item.product_id !== targetProductId) continue;
    let group = map.get(item.product_id);
    if (!group) {
      group = {
        product_id: item.product_id,
        product_name: item.product_name,
        product_code: item.product_code,
        options: [],
      };
      map.set(item.product_id, group);
    }
    group.options.push(item);
  }
  return Array.from(map.values());
});

const batchFilterOptions = computed(() => {
  const list = [...batchOptions.value];
  const currentId = filters.value.batch_id;
  if (currentId && !list.some(item => item.id === currentId)) {
    list.unshift({
      id: currentId,
      sku_id: filters.value.sku_id || '',
      source_name: '',
      card_count: 0,
      create_time: '',
    });
  }
  return list;
});

const loadSkuOptions = async () => {
  if (!canView.value || typeof getInventorySkuOptions !== 'function') return;
  const seq = ++skuOptionsSeq;
  skuOptionsLoading.value = true;
  skuOptionsFailed.value = false;
  try {
    const result = await getInventorySkuOptions();
    if (seq !== skuOptionsSeq) return;
    skuOptionsResult.value = result;
    if (filters.value.sku_id && !filters.value.product_id) {
      const matched = result.records.find(item => item.sku_id === filters.value.sku_id);
      if (matched) filters.value.product_id = matched.product_id;
    }
  } catch {
    if (seq === skuOptionsSeq) skuOptionsFailed.value = true;
  } finally {
    if (seq === skuOptionsSeq) skuOptionsLoading.value = false;
  }
};

const loadBatchOptions = async () => {
  if (!canView.value || typeof getCardBatches !== 'function') return;
  const seq = ++batchOptionsSeq;
  batchOptionsLoading.value = true;
  try {
    const res = await getCardBatches(1, 100, {
      product_id: filters.value.product_id || undefined,
      sku_id: filters.value.sku_id || undefined,
    });
    if (seq !== batchOptionsSeq) return;
    batchOptions.value = res?.records ?? [];
  } catch {
    if (seq === batchOptionsSeq) batchOptions.value = [];
  } finally {
    if (seq === batchOptionsSeq) batchOptionsLoading.value = false;
  }
};

const {
  data: cards,
  page: cardPage,
  loading: cardLoading,
  failed: cardFailed,
  search: searchCards,
  refresh: refreshCards,
} = usePagedList({
  createInitialQuery: () => ({
    ...initialQuery(),
    from_time: '',
    to_time: '',
  }),
  fetcher: getCards,
  resolveResponse: result => {
    if (result?.status_counts) {
      statusCounts.value = result.status_counts;
    }
    return result;
  },
});

const {
  data: batches,
  page: batchPage,
  loading: batchLoading,
  failed: batchFailed,
  search: searchBatches,
  refresh: refreshBatches,
} = usePagedList({
  createInitialQuery: () => ({ product_id: '', sku_id: '' }),
  fetcher: getCardBatches,
  resolveResponse: result => result,
});

const activeLoading = computed(() => {
  if (tab.value === 'cards') return cardLoading.value;
  if (tab.value === 'batches') return batchLoading.value;
  return skuOptionsLoading.value;
});

const activeFailed = computed(() => {
  if (tab.value === 'cards') return cardFailed.value;
  if (tab.value === 'batches') return batchFailed.value;
  return skuOptionsFailed.value;
});

const cardStatusTabItems = computed<StatusTabItem[]>(() => [
  {
    name: '0',
    label: t('commerce.inventory.tabAll'),
    count: statusCounts.value?.all,
    tone: 'neutral',
  },
  {
    name: '1',
    label: t('commerce.inventory.tabAvailable'),
    count: statusCounts.value?.available,
    tone: 'success',
    dot: true,
  },
  {
    name: '2',
    label: t('commerce.inventory.tabSold'),
    count: statusCounts.value?.sold,
    tone: 'neutral',
  },
  {
    name: '3',
    label: t('commerce.inventory.tabDisabled'),
    count: statusCounts.value?.disabled,
    tone: 'warning',
    dot: true,
  },
]);

const lowStockThreshold = computed(() => skuOptionsResult.value?.low_stock_threshold ?? 5);

const skuSummary = computed(() => {
  const result = skuOptionsResult.value;
  const rows = result?.records ?? [];
  const totalSkus = result?.total_skus ?? rows.length;
  const totalAvailable =
    result?.total_available ?? rows.reduce((sum, item) => sum + (item.available_count || 0), 0);
  const totalSold =
    result?.total_sold ?? rows.reduce((sum, item) => sum + (item.sold_count || 0), 0);
  const totalDisabled =
    result?.total_disabled ?? rows.reduce((sum, item) => sum + (item.disabled_count || 0), 0);
  const zeroStockSkus =
    result?.zero_stock_skus ?? rows.filter(item => (item.available_count || 0) === 0).length;
  const lowStockSkus =
    result?.low_stock_skus ??
    rows.filter(
      item =>
        (item.available_count || 0) > 0 && (item.available_count || 0) <= lowStockThreshold.value
    ).length;
  return {
    totalSkus,
    totalAvailable,
    totalSold,
    totalDisabled,
    zeroStockSkus,
    lowStockSkus,
  };
});

const skuKpiItems = computed<MetricStripItem[]>(() => [
  {
    key: 'skus',
    label: t('commerce.inventory.kpiTotalSkus'),
    value: formatPoints(skuSummary.value.totalSkus),
    hint: `${t('commerce.inventory.kpiZeroStockSkus')}: ${skuSummary.value.zeroStockSkus} · ${t('commerce.inventory.kpiLowStockSkus')}: ${skuSummary.value.lowStockSkus}`,
  },
  {
    key: 'available',
    label: t('commerce.inventory.kpiTotalAvailable'),
    value: formatPoints(skuSummary.value.totalAvailable),
    tone: 'success',
  },
  {
    key: 'sold',
    label: t('commerce.inventory.kpiTotalSold'),
    value: formatPoints(skuSummary.value.totalSold),
    tone: 'neutral',
  },
  {
    key: 'disabled',
    label: t('commerce.inventory.kpiTotalDisabled'),
    value: formatPoints(skuSummary.value.totalDisabled),
    tone: 'warning',
  },
]);

const filteredSkuTableRows = computed(() => {
  const prodId = filters.value.product_id;
  return skuOptions.value.filter(item => {
    if (prodId && item.product_id !== prodId) return false;
    if (onlyAlertSkus.value) {
      const avail = item.available_count || 0;
      return avail === 0 || avail <= lowStockThreshold.value;
    }
    return true;
  });
});

const skuAvailableTone = (row: InventorySkuOption): StatusTone => {
  if (row.stock_status === 'OUT_OF_STOCK' || (row.available_count || 0) <= 0) return 'danger';
  if (row.stock_status === 'LOW' || (row.available_count || 0) <= lowStockThreshold.value)
    return 'warning';
  return 'success';
};

const syncRouteQuery = () => {
  if (!router || typeof router.replace !== 'function') return;
  const nextQuery: Record<string, string> = {};
  if (tab.value !== 'skus') nextQuery.tab = tab.value;
  if (filters.value.product_id) nextQuery.product_id = filters.value.product_id;
  if (filters.value.sku_id) nextQuery.sku_id = filters.value.sku_id;
  if (filters.value.batch_id) nextQuery.batch_id = filters.value.batch_id;
  void router.replace({ query: nextQuery });
};

const cardTableRef = ref<TableInstance>();
const {
  selectedRows,
  handleSelectionChange,
  clearSelection: clearCardSelection,
} = useTableSelection<CardSummary>(row => row.id, cardTableRef);

const selectedIdSet = computed(() => new Set(selectedRows.value.map(row => row.id)));
const selectedAvailableIds = computed(() =>
  selectedRows.value.filter(row => row.status === 1).map(row => row.id)
);
const selectedDisabledIds = computed(() =>
  selectedRows.value.filter(row => row.status === 3).map(row => row.id)
);
const selectedUnsoldIds = computed(() =>
  selectedRows.value.filter(row => row.status !== 2).map(row => row.id)
);

const isCardSelectable = (row: CardSummary) =>
  row.status !== 2 &&
  (selectedIdSet.value.has(row.id) || selectedRows.value.length < MAX_BATCH_SELECTION);

const handleCardSelectionChange = (rows: CardSummary[]) => {
  const unsold = rows.filter(row => row.status !== 2);
  if (unsold.length > MAX_BATCH_SELECTION) {
    showWarningMessage(t('commerce.inventory.batchLimitHint'));
    handleSelectionChange(unsold.slice(0, MAX_BATCH_SELECTION));
    return;
  }
  handleSelectionChange(unsold);
};

// 盲索引反查弹窗状态（严禁写入 URL 或持久化）
const lookupDialogVisible = ref(false);
const lookupText = ref('');
const lookupLoading = ref(false);
const lookupActive = ref(false);
const lookupResults = ref<CardSummary[]>([]);
let lookupSeq = 0;

const runLookup = async () => {
  if (!canView.value || lookupLoading.value) return;
  const content = lookupText.value.trim();
  if (!content) {
    showWarningMessage(t('commerce.inventory.lookupInputRequired'));
    return;
  }
  if (typeof lookupCardByContent !== 'function') return;
  const seq = ++lookupSeq;
  lookupLoading.value = true;
  clearCardSelection();
  try {
    const res = await lookupCardByContent({
      card_content: content,
      product_id: filters.value.product_id || undefined,
      sku_id: filters.value.sku_id || undefined,
    });
    if (seq !== lookupSeq) return;
    lookupResults.value = res?.records ?? [];
    lookupActive.value = true;
  } catch {
    // 异常由 Axios 统一提示
  } finally {
    if (seq === lookupSeq) lookupLoading.value = false;
  }
};

const clearLookup = () => {
  lookupSeq += 1;
  lookupText.value = '';
  lookupActive.value = false;
  lookupResults.value = [];
  clearCardSelection();
};

const openLookupDialog = () => {
  if (!canView.value) return;
  clearLookup();
  lookupDialogVisible.value = true;
};

const handleLookupDialogClose = () => {
  clearLookup();
};

const jumpToSkuFromLookup = (card: CardSummary) => {
  lookupDialogVisible.value = false;
  filters.value = {
    product_id: card.product_id || filters.value.product_id,
    sku_id: card.sku_id,
    batch_id: '',
    status: 0,
    order_no: '',
  };
  dates.value = null;
  void loadBatchOptions();
  if (tab.value === 'cards') {
    void search();
  } else {
    tab.value = 'cards';
  }
};

const jumpToBatchFromLookup = (card: CardSummary) => {
  lookupDialogVisible.value = false;
  filters.value = {
    product_id: card.product_id || filters.value.product_id,
    sku_id: card.sku_id,
    batch_id: card.batch_id,
    status: 0,
    order_no: '',
  };
  dates.value = null;
  void loadBatchOptions();
  if (tab.value === 'cards') {
    void search();
  } else {
    tab.value = 'cards';
  }
};

const buildCardSearchParams = () => ({
  ...filters.value,
  from_time: dates.value?.[0]?.toISOString() ?? '',
  to_time: dates.value?.[1]?.toISOString() ?? '',
});

const search = () => {
  if (!canView.value) return;
  const { product_id, sku_id, batch_id } = filters.value;
  if (
    (product_id && !positiveInt64(product_id)) ||
    (sku_id && !positiveInt64(sku_id)) ||
    (tab.value === 'cards' && batch_id && !positiveInt64(batch_id))
  ) {
    showWarningMessage(t('commerce.inventory.invalidFilterId'));
    return;
  }
  clearCardSelection();
  if (tab.value === 'cards') {
    syncRouteQuery();
    return searchCards(buildCardSearchParams());
  }
  if (tab.value === 'batches') {
    syncRouteQuery();
    return searchBatches({ product_id, sku_id });
  }
  syncRouteQuery();
  return loadSkuOptions();
};

const reset = () => {
  filters.value = initialQuery();
  dates.value = null;
  onlyAlertSkus.value = false;
  void loadBatchOptions();
  return search();
};

const handleProductFilterChange = () => {
  const prodId = filters.value.product_id;
  if (prodId && filters.value.sku_id) {
    const matched = skuOptions.value.find(item => item.sku_id === filters.value.sku_id);
    if (matched && matched.product_id !== prodId) {
      filters.value.sku_id = '';
      filters.value.batch_id = '';
    }
  } else if (!prodId) {
    filters.value.batch_id = '';
  }
  void loadBatchOptions();
};

const handleSkuFilterChange = () => {
  const skuId = filters.value.sku_id;
  if (skuId) {
    const matched = skuOptions.value.find(item => item.sku_id === skuId);
    if (matched && filters.value.product_id !== matched.product_id) {
      filters.value.product_id = matched.product_id;
    }
  }
  filters.value.batch_id = '';
  void loadBatchOptions();
};

const handleStatusTabChange = (nextStatus: string) => {
  filters.value.status = Number(nextStatus) || 0;
  clearCardSelection();
  if (tab.value === 'cards') {
    void searchCards(buildCardSearchParams());
  }
};

const lockSkuFilter = (card: CardSummary) => {
  filters.value.product_id = card.product_id || filters.value.product_id;
  filters.value.sku_id = card.sku_id;
  filters.value.batch_id = '';
  void loadBatchOptions();
  void search();
};

const lockBatchFilter = (card: CardSummary) => {
  filters.value.product_id = card.product_id || filters.value.product_id;
  filters.value.sku_id = card.sku_id;
  filters.value.batch_id = card.batch_id;
  void search();
};

const showBatch = (batch: BatchSummary) => {
  filters.value = {
    product_id: batch.product_id || '',
    sku_id: batch.sku_id,
    batch_id: batch.id,
    status: 0,
    order_no: '',
  };
  dates.value = null;
  clearLookup();
  if (tab.value === 'cards') {
    void search();
  } else {
    tab.value = 'cards';
  }
};

const refreshActiveTab = () => {
  if (!canView.value) return;
  if (tab.value === 'cards') {
    return Promise.all([refreshCards(), loadSkuOptions()]);
  }
  if (tab.value === 'batches') {
    return Promise.all([refreshBatches(), loadSkuOptions()]);
  }
  return loadSkuOptions();
};

watch(tab, () => {
  clearCardSelection();
  void search();
});

const refreshAllViews = async () => {
  await Promise.all([refreshCards(), refreshBatches(), loadSkuOptions(), loadBatchOptions()]);
  if (lookupDialogVisible.value && lookupActive.value && lookupText.value.trim()) {
    await runLookup();
  }
};

const toggle = (card: CardSummary) => {
  if (!canEdit.value || ![1, 3].includes(card.status)) return;
  const next = card.status === 1 ? 3 : 1;
  return run(
    t(
      next === 3 ? 'commerce.inventory.confirmDisableCard' : 'commerce.inventory.confirmEnableCard',
      { id: card.id }
    ),
    async () => {
      await setCardStatus(card.id, next);
      await refreshAllViews();
    }
  );
};

const deleteSingleCard = (card: CardSummary) => {
  if (!canEdit.value || card.status === 2) return;
  return run(t('commerce.inventory.confirmBatchDelete', { count: 1 }), async () => {
    const res = await batchDeleteCards([card.id]);
    showSuccessMessage(
      t('commerce.inventory.batchActionResult', {
        succeeded: res.succeeded_count,
        skipped: res.skipped_count,
      })
    );
    clearCardSelection();
    await refreshAllViews();
  });
};

const runBatchDisable = () => {
  const ids = selectedAvailableIds.value;
  if (!canEdit.value || ids.length === 0) return;
  return run(t('commerce.inventory.confirmBatchDisable', { count: ids.length }), async () => {
    const res = await batchSetCardStatus(ids, 3);
    showSuccessMessage(
      t('commerce.inventory.batchActionResult', {
        succeeded: res.succeeded_count,
        skipped: res.skipped_count,
      })
    );
    clearCardSelection();
    await refreshAllViews();
  });
};

const runBatchEnable = () => {
  const ids = selectedDisabledIds.value;
  if (!canEdit.value || ids.length === 0) return;
  return run(t('commerce.inventory.confirmBatchEnable', { count: ids.length }), async () => {
    const res = await batchSetCardStatus(ids, 1);
    showSuccessMessage(
      t('commerce.inventory.batchActionResult', {
        succeeded: res.succeeded_count,
        skipped: res.skipped_count,
      })
    );
    clearCardSelection();
    await refreshAllViews();
  });
};

const runBatchDelete = () => {
  const ids = selectedUnsoldIds.value;
  if (!canEdit.value || ids.length === 0) return;
  return run(t('commerce.inventory.confirmBatchDelete', { count: ids.length }), async () => {
    const res = await batchDeleteCards(ids);
    showSuccessMessage(
      t('commerce.inventory.batchActionResult', {
        succeeded: res.succeeded_count,
        skipped: res.skipped_count,
      })
    );
    clearCardSelection();
    await refreshAllViews();
  });
};

// 跨规格转移弹窗
const transferVisible = ref(false);
const transferCardIds = ref<string[]>([]);
const transferSourceSkuIds = ref<string[]>([]);

const openTransferForSelection = () => {
  if (!canEdit.value || selectedUnsoldIds.value.length === 0) return;
  const rows = selectedRows.value.filter(row => row.status !== 2);
  transferCardIds.value = rows.map(row => row.id);
  transferSourceSkuIds.value = rows.map(row => row.sku_id);
  transferVisible.value = true;
};

const openTransferForSingle = (card: CardSummary) => {
  if (!canEdit.value || card.status === 2) return;
  transferCardIds.value = [card.id];
  transferSourceSkuIds.value = [card.sku_id];
  transferVisible.value = true;
};

const handleTransferred = async () => {
  clearCardSelection();
  await refreshAllViews();
};

const cardRowActions = (row: CardSummary): RowActionItem[] => {
  const list: RowActionItem[] = [];
  if (canEdit.value) {
    if (row.status === 1) {
      list.push({ key: 'toggle', label: t('commerce.inventory.disableCard') });
    } else if (row.status === 3) {
      list.push({ key: 'toggle', label: t('commerce.inventory.enableCard') });
    }
    if (row.status !== 2) {
      list.push({
        key: 'transfer',
        label: t('commerce.inventory.batchTransfer'),
        overflow: true,
      });
      list.push({
        key: 'delete',
        label: t('common.delete'),
        danger: true,
        overflow: true,
      });
    }
  }
  if (row.status === 2 && row.order_id && canViewOrder.value) {
    list.push({
      key: 'order',
      label: t('commerce.inventory.viewOrderSnapshot'),
    });
  }
  return list;
};

const handleCardRowAction = (key: string, row: CardSummary) => {
  if (key === 'toggle') void toggle(row);
  else if (key === 'transfer') openTransferForSingle(row);
  else if (key === 'delete') void deleteSingleCard(row);
  else if (key === 'order' && row.order_id) openOrderDrawer(row.order_id);
};

const batchPercent = (part: number, total: number) => {
  if (!total || total <= 0 || !part || part <= 0) return '0%';
  return `${Math.min(100, Math.round((part / total) * 100))}%`;
};

const batchRowActions = (row: BatchSummary): RowActionItem[] => {
  const list: RowActionItem[] = [
    { key: 'view', label: t('commerce.inventory.viewStock') },
  ];
  if (canEdit.value) {
    const hasCounts = row.available_count !== undefined && row.disabled_count !== undefined;
    list.push({
      key: 'disableAvailable',
      label: t('commerce.inventory.scopeDisableAvailable'),
      disabled: hasCounts && (row.available_count ?? 0) === 0,
      overflow: true,
    });
    list.push({
      key: 'enableDisabled',
      label: t('commerce.inventory.scopeEnableDisabled'),
      disabled: hasCounts && (row.disabled_count ?? 0) === 0,
      overflow: true,
    });
    list.push({
      key: 'deleteUnsold',
      label: t('commerce.inventory.scopeDeleteUnsold'),
      danger: true,
      disabled: hasCounts && (row.available_count ?? 0) + (row.disabled_count ?? 0) === 0,
      overflow: true,
    });
  }
  return list;
};

const runScopeOperation = (
  prompt: string,
  payload: Parameters<typeof batchOperateCardsByScope>[0]
) =>
  run(prompt, async () => {
    const res = await batchOperateCardsByScope(payload);
    showSuccessMessage(
      t('commerce.inventory.scopeActionResult', {
        succeeded: res.succeeded_count,
        skipped: res.skipped_sold_count || res.skipped_count || 0,
      })
    );
    await refreshAllViews();
  });

const handleBatchRowAction = (key: string, row: BatchSummary) => {
  if (key === 'view') {
    showBatch(row);
    return;
  }
  const batchLabel = row.source_name || row.id;
  if (key === 'disableAvailable') {
    void runScopeOperation(
      t('commerce.inventory.confirmScopeDisableAvailable', { name: batchLabel }),
      { action: 'disable_available', batch_id: row.id }
    );
  } else if (key === 'enableDisabled') {
    void runScopeOperation(
      t('commerce.inventory.confirmScopeEnableDisabled', { name: batchLabel }),
      { action: 'enable_disabled', batch_id: row.id }
    );
  } else if (key === 'deleteUnsold') {
    void runScopeOperation(
      t('commerce.inventory.confirmScopeDeleteUnsold', { name: batchLabel }),
      { action: 'delete_unsold', batch_id: row.id }
    );
  }
};

const skuRowActions = (row: InventorySkuOption): RowActionItem[] => {
  const list: RowActionItem[] = [
    { key: 'details', label: t('commerce.inventory.viewCardDetails') },
  ];
  if (canImport.value) {
    list.push({ key: 'restock', label: t('commerce.inventory.quickRestockAction') });
  }
  if (canEditCatalog.value) {
    list.push({
      key: 'edit',
      label: t('commerce.inventory.editSkuCatalog'),
      overflow: true,
    });
  }
  if (canEdit.value) {
    list.push({
      key: 'deleteDisabled',
      label: t('commerce.inventory.scopeDeleteDisabled'),
      danger: true,
      disabled: (row.disabled_count || 0) <= 0,
      overflow: true,
    });
  }
  return list;
};

const handleSkuRowAction = (key: string, row: InventorySkuOption) => {
  if (key === 'details') {
    filters.value = {
      product_id: row.product_id,
      sku_id: row.sku_id,
      batch_id: '',
      status: 0,
      order_no: '',
    };
    dates.value = null;
    clearLookup();
    void loadBatchOptions();
    tab.value = 'cards';
  } else if (key === 'restock') {
    importDialogRef.value?.openGlobal(row.sku_id);
  } else if (key === 'edit' && router && typeof router.push === 'function') {
    void router.push({
      path: '/commerce/catalog',
      query: { editProductId: row.product_id, skuId: row.sku_id },
    });
  } else if (key === 'deleteDisabled') {
    void runScopeOperation(
      t('commerce.inventory.confirmScopeDeleteDisabled', {
        name: `${row.product_name} / ${row.sku_name}`,
      }),
      { action: 'delete_disabled', sku_id: row.sku_id }
    );
  }
};

// 订单快照抽屉联动
const orderDrawerVisible = ref(false);
const activeOrderId = ref('');

const openOrderDrawer = (orderId: string) => {
  if (!canViewOrder.value || !orderId) return;
  activeOrderId.value = orderId;
  orderDrawerVisible.value = true;
};

// 导入弹窗联动
const importDialogRef = ref<InstanceType<typeof CardImportDialog>>();
const uncertain = ref(false);
const openImport = () => {
  if (!canImport.value) return;
  importDialogRef.value?.openGlobal(filters.value.sku_id);
};
const handleImported = () =>
  Promise.all([refreshCards(), refreshBatches(), loadSkuOptions(), loadBatchOptions()]);

let mountedReady = false;
let routeActionSeq = 0;

const readQueryStr = (val: LocationQueryValue | LocationQueryValue[] | undefined) => {
  if (typeof val === 'string') return val.trim();
  if (Array.isArray(val) && typeof val[0] === 'string') return val[0].trim();
  return '';
};

const clearRouteActionQuery = () => {
  if (!router || typeof router.replace !== 'function' || !route?.query) return;
  if (!readQueryStr(route.query.action)) return;
  const nextQuery = { ...route.query };
  delete nextQuery.action;
  void router.replace({ query: nextQuery });
};

const resolveAlertSkuIdForProduct = (productId: string): string => {
  const candidates = skuOptions.value.filter(item => item.product_id === productId);
  if (candidates.length === 0) return '';
  const outOfStock = candidates.find(
    item => item.stock_status === 'OUT_OF_STOCK' || (item.available_count || 0) <= 0
  );
  if (outOfStock) return outOfStock.sku_id;
  const lowStock = candidates.find(
    item => item.stock_status === 'LOW' || (item.available_count || 0) <= lowStockThreshold.value
  );
  if (lowStock) return lowStock.sku_id;
  return candidates.find(item => item.sku_status === 1)?.sku_id || candidates[0].sku_id;
};

const applyRouteQuery = async (query: LocationQuery | undefined, isInitial: boolean) => {
  const rawTab = readQueryStr(query?.tab);
  const rawProductId = readQueryStr(query?.productId) || readQueryStr(query?.product_id);
  const rawSkuId = readQueryStr(query?.skuId) || readQueryStr(query?.sku_id);
  const rawBatchId = readQueryStr(query?.batchId) || readQueryStr(query?.batch_id);
  const rawAction = readQueryStr(query?.action);

  const explicitTab: InventoryTab | '' =
    rawTab === 'cards' || rawTab === 'batches' || rawTab === 'skus' ? rawTab : '';
  const nextProductId = rawProductId && positiveInt64(rawProductId) ? rawProductId : '';
  const nextSkuId = rawSkuId && positiveInt64(rawSkuId) ? rawSkuId : '';
  const nextBatchId = rawBatchId && positiveInt64(rawBatchId) ? rawBatchId : '';
  const wantsImport = rawAction === 'import';
  const nextTab: InventoryTab | '' =
    explicitTab || (nextSkuId || nextBatchId ? 'cards' : '');

  const filterChanged =
    (nextTab && nextTab !== tab.value) ||
    (nextProductId && nextProductId !== filters.value.product_id) ||
    (nextSkuId && nextSkuId !== filters.value.sku_id) ||
    (nextBatchId && nextBatchId !== filters.value.batch_id);

  if (!isInitial && !filterChanged && !wantsImport) return;

  if (nextProductId) {
    if (filters.value.product_id !== nextProductId) {
      filters.value.sku_id = '';
      filters.value.batch_id = '';
    }
    filters.value.product_id = nextProductId;
  }
  if (nextSkuId) {
    filters.value.sku_id = nextSkuId;
  }
  if (nextBatchId) {
    filters.value.batch_id = nextBatchId;
  }
  if (nextTab) tab.value = nextTab;

  let skuOptionsTask: Promise<void> = Promise.resolve();
  if (canView.value && (isInitial || filterChanged || wantsImport)) {
    if (tab.value !== 'skus' || (wantsImport && !filters.value.sku_id && Boolean(filters.value.product_id))) {
      skuOptionsTask = loadSkuOptions();
    }
    void loadBatchOptions();
    if (!wantsImport) {
      void search();
    }
  }

  if (wantsImport) {
    const seq = ++routeActionSeq;
    clearRouteActionQuery();
    if (!canImport.value) {
      if (canView.value) void search();
      return;
    }
    if (!filters.value.sku_id && filters.value.product_id) {
      await skuOptionsTask;
      if (seq !== routeActionSeq) return;
      const pickedSkuId = resolveAlertSkuIdForProduct(filters.value.product_id);
      if (pickedSkuId) {
        filters.value.sku_id = pickedSkuId;
      }
    }
    if (canView.value) {
      void search();
    }
    await nextTick();
    if (seq !== routeActionSeq) return;
    importDialogRef.value?.openGlobal(filters.value.sku_id);
  }
};

watch(
  () => route?.query,
  nextQuery => {
    if (!mountedReady) return;
    void applyRouteQuery(nextQuery, false);
  }
);

watch(
  () => [user.tenantId, user.userInfo?.userId],
  () => {
    lookupDialogVisible.value = false;
    clearLookup();
    clearCardSelection();
    orderDrawerVisible.value = false;
    activeOrderId.value = '';
    transferVisible.value = false;
    skuOptionsResult.value = null;
    batchOptions.value = [];
    statusCounts.value = undefined;
    filters.value = initialQuery();
    dates.value = null;
    onlyAlertSkus.value = false;
    if (canView.value) {
      void loadSkuOptions();
      void loadBatchOptions();
      void search();
    }
  }
);

onMounted(() => {
  mountedReady = true;
  void applyRouteQuery(route?.query, true);
});

onUnmounted(() => {
  lookupText.value = '';
  lookupResults.value = [];
});
</script>

<style scoped>
.filter-sku-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  min-width: 0;
}

.filter-sku-option__name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.filter-sku-option__stock {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  flex-shrink: 0;
}

.inventory-date-range {
  width: 100%;
}

.cards-toolbar-head {
  margin-bottom: var(--saber-space-3);
}

.lookup-dialog {
  display: grid;
  gap: var(--saber-space-3);
}

.lookup-dialog__controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.lookup-dialog__input {
  flex: 1 1 280px;
  min-width: 0;
}

.batch-selection-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  gap: var(--saber-space-3);
}

.batch-selection-bar__info {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--saber-space-2);
}

.batch-selection-bar__count {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
}

.batch-selection-bar__hint {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.batch-selection-bar__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.inventory-entity-cell {
  display: grid;
  gap: var(--saber-space-1);
  min-width: 0;
}

.inventory-entity-cell__head,
.inventory-entity-cell__sub {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-1);
  min-width: 0;
}

.inventory-entity-cell__primary {
  color: var(--saber-text-primary);
  font-weight: 500;
  overflow-wrap: anywhere;
}

.inventory-code-chip {
  padding: 0 var(--saber-space-1);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-xs);
  background: var(--saber-surface-muted);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.inventory-batch-link {
  justify-content: flex-start;
  padding: 0;
}

.inventory-order-cell {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
}

.inventory-time-cell {
  display: grid;
  gap: var(--saber-space-1);
}

.inventory-time {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  white-space: nowrap;
}

.inventory-muted {
  color: var(--saber-text-tertiary);
}

.batch-progress-cell {
  display: grid;
  gap: var(--saber-space-1);
}

.batch-progress-cell__counts {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-1);
  font-size: var(--saber-font-size-xs);
}

.batch-progress-cell__sep {
  color: var(--saber-text-tertiary);
}

.batch-progress-cell__avail {
  color: var(--saber-status-success-text);
}

.batch-progress-cell__sold {
  color: var(--saber-text-secondary);
}

.batch-progress-cell__disabled {
  color: var(--saber-status-warning-text);
}

.batch-progress-bar {
  display: flex;
  width: 100%;
  height: var(--saber-space-1);
  overflow: hidden;
  border-radius: var(--saber-radius-round);
  background: var(--saber-surface-subtle);
}

.batch-progress-bar__seg {
  display: block;
  height: 100%;
}

.batch-progress-bar__seg--avail {
  background: var(--el-color-success);
}

.batch-progress-bar__seg--sold {
  background: var(--el-color-info);
}

.batch-progress-bar__seg--disabled {
  background: var(--el-color-warning);
}

.sku-delivery-cell {
  display: grid;
  gap: var(--saber-space-1);
  min-width: 0;
}

.sku-delivery-cell__badges {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-1);
}

.sku-delivery-cell__format {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  overflow-wrap: anywhere;
}

.sku-delivery-cell__url {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.lookup-dialog__summary {
  display: flex;
  align-items: center;
}
</style>
