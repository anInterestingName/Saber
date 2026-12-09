<template>
  <div class="sku-editor-list">
    <inline-hint tone="info" :text="t('commerce.product.skuDrawerNote')" />

    <div class="sku-matrix-scroll">
      <div class="sku-matrix" :class="{ 'sku-matrix--with-remove': hasRemoveAction }">
        <div class="sku-matrix__head" aria-hidden="true">
        <span>{{ t('commerce.product.skuMatrixColCover') }}</span>
        <span>{{ t('commerce.product.skuMatrixColNameCode') }}</span>
        <span>{{ t('commerce.product.skuMatrixColPrice') }}</span>
        <span>{{ t('commerce.product.skuMatrixColStatus') }}</span>
        <span class="sku-matrix__head-actions">{{ t('commerce.product.skuMatrixColActions') }}</span>
      </div>

      <article
        v-for="(sku, index) in skus"
        :key="sku.local_key"
        :data-sku-id="sku.id || sku.local_key"
        class="sku-matrix__item"
        :class="{
          'sku-matrix__item--focused': Boolean(focusSkuId && sku.id === focusSkuId),
          'sku-matrix__item--previewing': Boolean(
            activePreviewSkuKey && activePreviewSkuKey === sku.local_key
          ),
          'sku-matrix__item--disabled': sku.status === 2,
        }"
        @click="emit('focus-sku', sku.local_key)"
      >
        <div class="sku-matrix__row">
          <!-- 列 1：4:3 规格独立封面 + 悬停换图/清除恢复沿用 -->
          <div class="sku-matrix__cover-cell" @click.stop>
            <div class="sku-cover-trigger">
              <el-tooltip
                :content="t('commerce.product.skuCoverUploadTooltip')"
                placement="top"
                :disabled="disabled || !canEdit || isCoverUploading(sku)"
              >
                <el-upload
                  class="sku-cover-upload"
                  :show-file-list="false"
                  :disabled="disabled || !canEdit || isCoverUploading(sku)"
                  accept=".png,.jpg,.jpeg,.webp"
                  :before-upload="handleCoverBeforeUpload"
                  :http-request="opts => handleSkuCoverUpload(index, opts)"
                >
                  <div class="sku-cover-upload__box">
                    <product-cover-thumb
                      :cover-url="effectiveCoverFor(sku)"
                      :delivery-type="deliveryType"
                      :alt="sku.name || t('commerce.product.defaultSkuNamePlaceholder')"
                      size="md"
                      ratio="4/3"
                      :interactive="!disabled && canEdit && !isCoverUploading(sku)"
                    >
                      <template #overlay>
                        <div v-if="isCoverUploading(sku)" class="sku-cover-overlay is-uploading">
                          <el-icon class="is-loading"><Loading /></el-icon>
                        </div>
                        <div
                          v-else-if="!disabled && canEdit"
                          class="sku-cover-overlay sku-cover-overlay--hover"
                        >
                          <span>{{ t('commerce.product.skuCoverUploadAction') }}</span>
                        </div>
                      </template>
                    </product-cover-thumb>
                  </div>
                </el-upload>
              </el-tooltip>

              <el-tooltip
                v-if="hasOwnCover(sku) && !disabled && canEdit && !isCoverUploading(sku)"
                :content="t('commerce.product.skuCoverClearTooltip')"
                placement="top"
              >
                <button
                  type="button"
                  class="sku-cover-clear-btn"
                  :aria-label="t('commerce.product.skuCoverClearTooltip')"
                  @click.stop="emit('clear-sku-cover', index)"
                >
                  <el-icon :size="12"><Close /></el-icon>
                </button>
              </el-tooltip>
            </div>

            <status-tag
              variant="category"
              class="sku-cover-source-tag"
              :label="
                hasOwnCover(sku)
                  ? t('commerce.product.skuCoverOwnShort')
                  : t('commerce.product.skuCoverInheritShort')
              "
            />
          </div>

          <!-- 列 2：规格名称、编码与配置摘要徽标 -->
          <div class="sku-matrix__name-cell">
            <el-form-item
              :prop="`skus.${index}.name`"
              :rules="skuNameRules"
              class="sku-matrix__form-item"
            >
              <el-input
                v-model.trim="sku.name"
                maxlength="200"
                :placeholder="
                  multiSkuEnabled
                    ? t('commerce.product.skuNamePlaceholder')
                    : t('commerce.product.defaultSkuNamePlaceholder')
                "
                @focus="emit('focus-sku', sku.local_key)"
              />
              <template #error="{ error }">
                <div class="sku-matrix__field-error">{{ error }}</div>
              </template>
            </el-form-item>

            <div class="sku-matrix__submeta">
              <copy-chip v-if="sku.id && sku.code" :value="sku.code" size="small" />
              <el-form-item
                v-else-if="!sku.id && multiSkuEnabled"
                :prop="`skus.${index}.code`"
                :rules="skuCodeRules(index)"
                class="sku-matrix__code-item"
              >
                <el-input
                  v-model.trim="sku.code"
                  size="small"
                  maxlength="64"
                  class="saber-mono"
                  :placeholder="t('commerce.product.skuCodePlaceholder')"
                  @focus="emit('focus-sku', sku.local_key)"
                />
                <template #error="{ error }">
                  <div class="sku-matrix__field-error">{{ error }}</div>
                </template>
              </el-form-item>
              <span v-else-if="!sku.id" class="sku-matrix__auto-code">
                {{ t('commerce.product.skuAutoGeneratedCode') }}
              </span>

              <status-tag
                v-if="deliveryType === 'CARD' && sku.redeem_url?.trim()"
                variant="category"
                :label="t('commerce.product.customUrlBadge')"
              />
              <status-tag
                v-if="
                  deliveryType === 'CARD' &&
                  sku.card_format_mode === 'custom' &&
                  sku.card_format?.mode === 'structured'
                "
                variant="category"
                :label="
                  t('commerce.product.structuredFormatBadge', {
                    count: sku.card_format.fields?.length ?? 0,
                  })
                "
              />
              <status-tag
                v-if="deliveryType === 'CARD' && cardStatsFor(sku).unique.length > 0"
                variant="category"
                class="saber-mono"
                :label="`+${cardStatsFor(sku).unique.length}`"
              />
              <status-tag
                v-if="deliveryType === 'SERVICE' && sku.selected_version"
                tone="success"
                :label="sku.selected_version.title"
              />
              <status-tag
                v-else-if="deliveryType === 'SERVICE' && !sku.entitlement_version_id"
                tone="warning"
                :label="t('commerce.product.unbound')"
              />
              <status-tag
                v-if="
                  deliveryType === 'FILE' && (sku.file_name || sku.original_asset_id || sku.attach_id)
                "
                tone="success"
                class="sku-matrix__file-chip"
                :label="sku.file_name || sku.attach_id || sku.original_asset_id"
              />
              <status-tag
                v-else-if="deliveryType === 'FILE'"
                tone="warning"
                :label="t('commerce.product.unbound')"
              />
            </div>
          </div>

          <!-- 列 3：售价（人民币元） -->
          <div class="sku-matrix__price-cell">
            <el-form-item
              required
              :prop="`skus.${index}.points_price`"
              :rules="pointsPriceRules(sku)"
              class="sku-matrix__form-item"
            >
              <el-input
                :model-value="yuanPriceInputFor(sku)"
                class="saber-mono"
                inputmode="decimal"
                maxlength="14"
                :placeholder="t('commerce.product.pointsPricePlaceholder')"
                @focus="emit('focus-sku', sku.local_key)"
                @update:model-value="val => updateSkuYuanPrice(sku, String(val ?? ''))"
              >
                <template #prefix>¥</template>
              </el-input>
              <template #error="{ error }">
                <div class="sku-matrix__field-error">{{ error }}</div>
              </template>
            </el-form-item>
          </div>

          <!-- 列 4：库存 / 状态 -->
          <div class="sku-matrix__status-cell" @click.stop>
            <status-tag
              v-if="deliveryType === 'CARD' && sku.id"
              :tone="cardStockTagType(sku.available_stock)"
              class="saber-mono"
              :label="
                t('commerce.product.stockCountUnit', {
                  count: formatPoints(sku.available_stock || '0'),
                })
              "
            />
            <div class="sku-status-toggle">
              <el-switch
                size="small"
                :model-value="sku.status === 1"
                :disabled="disabled"
                :aria-label="sku.name || t('commerce.product.defaultSkuNamePlaceholder')"
                @change="val => setSkuStatus(index, Boolean(val))"
              />
              <span class="sku-status-toggle__label">
                {{
                  sku.status === 1
                    ? t('commerce.product.skuStatusEnabledShort')
                    : t('commerce.product.skuStatusDisabledShort')
                }}
              </span>
            </div>
          </div>

          <!-- 列 5：高级展开与移除操作 -->
          <div class="sku-matrix__actions-cell" @click.stop>
            <el-button
              size="small"
              :type="isRowExpanded(sku) ? 'primary' : 'default'"
              plain
              :disabled="false"
              class="sku-expand-btn"
              @click="toggleRowExpanded(sku.local_key)"
            >
              <span>
                {{
                  isRowExpanded(sku)
                    ? t('commerce.product.skuAdvancedCollapse')
                    : t('commerce.product.skuAdvancedExpand')
                }}
              </span>
              <span
                v-if="hasRowAttentionDot(sku)"
                class="sku-expand-btn__dot"
                :class="{ 'is-warning': isRowUnbound(sku) }"
                :title="t('commerce.product.skuAdvancedConfiguredDot')"
              />
              <el-icon class="sku-expand-btn__icon" :class="{ 'is-open': isRowExpanded(sku) }">
                <ArrowDown />
              </el-icon>
            </el-button>

            <el-button
              v-if="multiSkuEnabled && canEdit"
              size="small"
              type="danger"
              plain
              :icon="Delete"
              :disabled="disabled || skus.length <= 1 || (Boolean(sku.id) && !canDelete)"
              :title="
                skus.length <= 1
                  ? t('commerce.product.skuMustKeepOne')
                  : t('commerce.product.skuRemoveBtn')
              "
              :aria-label="t('commerce.product.skuRemoveBtn')"
              @click="emit('remove-sku', index)"
            />
          </div>
        </div>

        <!-- 行内展开：规格二级高级配置区 -->
        <div v-if="isRowExpanded(sku)" class="sku-matrix__advanced" @click.stop>
          <div class="sku-advanced__top-bar">
            <div class="sku-advanced__cover-bar">
              <span class="sku-advanced__meta-label">
                {{ t('commerce.product.skuDefaultCoverSourceLabel') }}:
              </span>
              <status-tag
                variant="category"
                :label="
                  hasOwnCover(sku)
                    ? t('commerce.product.skuCoverOwnBadge')
                    : t('commerce.product.skuCoverInheritBadge')
                "
              />
              <el-upload
                v-if="canEdit && !disabled"
                :show-file-list="false"
                :disabled="disabled || !canEdit || isCoverUploading(sku)"
                accept=".png,.jpg,.jpeg,.webp"
                :before-upload="handleCoverBeforeUpload"
                :http-request="opts => handleSkuCoverUpload(index, opts)"
              >
                <el-button size="small" plain :loading="isCoverUploading(sku)" :icon="Upload">
                  {{ t('commerce.product.skuManageCoverBtn') }}
                </el-button>
              </el-upload>
              <el-button
                v-if="hasOwnCover(sku) && canEdit && !disabled"
                size="small"
                link
                type="primary"
                :disabled="isCoverUploading(sku)"
                @click="emit('clear-sku-cover', index)"
              >
                {{ t('commerce.product.skuClearCoverBtn') }}
              </el-button>
            </div>

            <div class="sku-advanced__sort-bar">
              <el-form-item :label="t('commerce.common.sort')" class="sku-advanced__sort-item">
                <el-input-number
                  v-model="sku.sort"
                  size="small"
                  :precision="0"
                  :min="0"
                  :max="2147483647"
                />
              </el-form-item>
            </div>
          </div>

          <div class="sku-delivery-panel">
            <!-- CARD 交付高级配置 -->
            <template v-if="deliveryType === 'CARD'">
              <div v-if="sku.id" class="sku-delivery-panel__stock">
                <el-tag type="info" effect="light" class="saber-mono">
                  {{
                    t('commerce.product.skuCardCurrentStock', {
                      count: formatPoints(sku.available_stock || '0'),
                    })
                  }}
                </el-tag>
              </div>

              <el-form-item
                v-if="canImport"
                :label="t('commerce.product.skuCardAppendLabel')"
                :prop="`skus.${index}.initial_cards_text`"
                :rules="initialCardsRules"
              >
                <el-input
                  v-model="sku.initial_cards_text"
                  type="textarea"
                  :rows="3"
                  :placeholder="t('commerce.product.initialCardsPlaceholder')"
                />
                <div v-if="cardStatsFor(sku).total > 0" class="field-hint saber-mono">
                  {{
                    t('commerce.product.skuCardAppendStats', {
                      valid: cardStatsFor(sku).unique.length,
                      dup: cardStatsFor(sku).duplicates,
                    })
                  }}
                </div>
              </el-form-item>

              <div class="sku-override-box">
                <div class="sku-override-box__head">
                  <div>
                    <div class="sku-override-box__title">
                      {{ t('commerce.product.skuDeliveryTitle') }}
                    </div>
                    <div class="field-hint">{{ t('commerce.product.skuDeliveryOverrideHint') }}</div>
                  </div>
                  <div class="sku-override-box__actions">
                    <el-button
                      size="small"
                      plain
                      :disabled="disabled"
                      @click="copyAllFromProduct(index)"
                    >
                      {{ t('commerce.product.copyAllFromProduct') }}
                    </el-button>
                    <el-button
                      size="small"
                      link
                      type="primary"
                      :disabled="disabled || !hasAnySkuDeliveryOverride(sku)"
                      @click="restoreAllInherit(index)"
                    >
                      {{ t('commerce.product.restoreAllInherit') }}
                    </el-button>
                  </div>
                </div>

                <div class="sku-override-box__grid">
                  <el-form-item
                    :label="t('commerce.product.directRedeemUrlLabel')"
                    :prop="`skus.${index}.redeem_url`"
                    :rules="skuRedeemUrlRules"
                  >
                    <div class="url-inline-row">
                      <el-input
                        v-model.trim="sku.redeem_url"
                        maxlength="500"
                        :placeholder="
                          productRedeemUrl || t('commerce.product.directRedeemUrlPlaceholder')
                        "
                      />
                      <el-button
                        v-if="testableUrlFor(sku)"
                        tag="a"
                        :href="testableUrlFor(sku)"
                        target="_blank"
                        rel="noopener noreferrer"
                        plain
                        :disabled="false"
                      >
                        {{ t('commerce.product.testOpenUrl') }}
                      </el-button>
                    </div>
                    <div class="field-hint">
                      {{
                        t('commerce.product.effectiveUrlHint', {
                          url: effectiveUrlFor(sku) || '—',
                        })
                      }}
                    </div>
                  </el-form-item>

                  <el-form-item :label="t('commerce.product.usageButtonText')">
                    <el-input
                      v-model.trim="sku.usage_button_text"
                      maxlength="40"
                      :placeholder="
                        productUsageButtonText || t('commerce.product.usageButtonTextPlaceholder')
                      "
                    />
                    <div class="field-hint">
                      {{
                        t('commerce.product.effectiveButtonHint', {
                          text: effectiveButtonFor(sku) || t('commerce.cardUsage.copyOnly'),
                        })
                      }}
                    </div>
                  </el-form-item>
                </div>

                <el-form-item :label="t('commerce.product.usageGuide')">
                  <div class="sku-override-stack">
                    <el-segmented
                      v-model="sku.usage_guide_mode"
                      :options="guideModeOptions"
                      size="small"
                      :disabled="disabled"
                    />
                    <el-input
                      v-if="sku.usage_guide_mode === 'custom'"
                      v-model="sku.usage_guide"
                      type="textarea"
                      :rows="3"
                      maxlength="4000"
                      show-word-limit
                      :placeholder="t('commerce.product.usageGuideAllPlaceholder')"
                    />
                    <div class="field-hint">
                      {{
                        t('commerce.product.effectiveGuideHint', {
                          count: parseUsageSteps(effectiveGuideFor(sku)).length,
                        })
                      }}
                    </div>
                  </div>
                </el-form-item>

                <el-form-item :label="t('commerce.product.noticeModeLabel')">
                  <div class="sku-override-stack">
                    <el-segmented
                      v-model="sku.notice_mode"
                      :options="noticeModeOptions"
                      size="small"
                      :disabled="disabled"
                    />
                    <el-input
                      v-if="sku.notice_mode !== 'inherit'"
                      v-model="sku.exchange_notice"
                      type="textarea"
                      :rows="3"
                      maxlength="2000"
                      show-word-limit
                      :placeholder="t('commerce.product.noticeCustomPlaceholder')"
                    />
                    <div class="field-hint">
                      {{
                        t('commerce.product.effectiveNoticeHint', {
                          count: parseNoticeLines(effectiveNoticeFor(sku)).length,
                        })
                      }}
                    </div>
                  </div>
                </el-form-item>

                <el-form-item :label="t('commerce.cardFormat.sectionTitle')">
                  <div class="sku-override-stack">
                    <el-segmented
                      v-model="sku.card_format_mode"
                      :options="formatModeOptions"
                      size="small"
                      :disabled="disabled"
                    />
                    <card-format-editor
                      v-if="sku.card_format_mode === 'custom'"
                      v-model="sku.card_format"
                      :disabled="disabled"
                      :existing-stock="sku.id ? sku.available_stock : undefined"
                      compact
                    />
                    <div class="field-hint">
                      {{
                        t('commerce.product.effectiveFormatHint', {
                          summary: formatCardFormatSummary(effectiveFormatFor(sku)),
                        })
                      }}
                    </div>
                  </div>
                </el-form-item>
              </div>
            </template>

            <!-- SERVICE 交付绑定 -->
            <template v-else-if="deliveryType === 'SERVICE'">
              <div class="sku-delivery-panel__grid">
                <el-form-item
                  :label="t('commerce.product.provider')"
                  :prop="`skus.${index}.provider_code`"
                  :rules="serviceProviderRules(sku)"
                >
                  <el-select
                    :model-value="sku.provider_code"
                    clearable
                    :loading="providerLoading"
                    :placeholder="t('commerce.product.selectProvider')"
                    @change="val => emit('change-provider', index, String(val || ''))"
                  >
                    <el-option
                      v-for="provider in providers ?? []"
                      :key="provider.code"
                      :label="provider.name"
                      :value="provider.code"
                    />
                  </el-select>
                  <div v-if="providerFailed" class="field-hint" role="status">
                    {{ t('commerce.product.providerQueryFailed') }}
                    <el-button link @click="emit('reload-providers')">
                      {{ t('commerce.common.retry') }}
                    </el-button>
                  </div>
                  <div v-else-if="providers?.length === 0" class="field-hint" role="status">
                    {{ t('commerce.product.noProvidersAvailable') }}
                  </div>
                </el-form-item>

                <el-form-item
                  :label="t('commerce.product.entitlementVersion')"
                  :prop="`skus.${index}.entitlement_version_id`"
                  :rules="serviceVersionRules(sku)"
                >
                  <el-select
                    v-model="sku.entitlement_version_id"
                    :disabled="!sku.provider_code"
                    :loading="versionStateFor(sku).loading"
                    :placeholder="t('commerce.product.selectVersion')"
                    @change="val => emit('choose-version', index, String(val || ''))"
                  >
                    <el-option
                      v-if="unlistedVersionFor(sku)"
                      :label="`${unlistedVersionFor(sku)?.title} · ${
                        unlistedVersionFor(sku)?.version_id
                      }${t('commerce.product.currentBindingSuffix')}`"
                      :value="unlistedVersionFor(sku)?.version_id || ''"
                      disabled
                    />
                    <el-option
                      v-for="version in selectableVersionsFor(sku)"
                      :key="version.version_id"
                      :label="`${version.title} · ${version.version_id}`"
                      :value="version.version_id"
                    />
                  </el-select>
                  <div v-if="versionStateFor(sku).failed" class="field-hint" role="status">
                    {{ t('commerce.product.versionQueryFailed') }}
                    <el-button
                      link
                      @click="emit('load-version-page', index, versionStateFor(sku).page)"
                    >
                      {{ t('commerce.common.retry') }}
                    </el-button>
                  </div>
                  <div
                    v-else-if="versionStateFor(sku).result?.total === 0"
                    class="field-hint"
                    role="status"
                  >
                    {{ t('commerce.product.noVersionsAvailable') }}
                    <template v-if="sku.provider_code === 'vpn'">
                      {{ t('commerce.product.checkPanelBindingHint') }}
                    </template>
                  </div>
                  <list-pagination
                    v-if="(versionStateFor(sku).result?.total ?? 0) > 20"
                    small
                    layout="prev, pager, next"
                    :current-page="versionStateFor(sku).page"
                    :page-size="20"
                    :total="versionStateFor(sku).result?.total ?? 0"
                    @change="p => emit('load-version-page', index, p.currentPage)"
                  />
                </el-form-item>
              </div>

              <inline-hint
                v-if="selectedProviderFor(sku) && !selectedProviderFor(sku)?.sales_enabled"
                tone="warning"
                :text="t('commerce.product.providerSalesPaused')"
              >
                <template
                  v-if="selectedProviderFor(sku)?.code === 'vpn' && canViewSettings"
                  #action
                >
                  <!-- prettier-ignore -->
                  <router-link v-if="selectedProviderFor(sku)?.code === 'vpn' && canViewSettings" to="/commerce/settings">
                    {{ t('commerce.product.goToSettings') }}
                  </router-link>
                </template>
              </inline-hint>

              <entitlement-card
                v-if="sku.selected_version"
                :title="sku.selected_version.title"
                :items="entitlementItems(sku.selected_version, sku.provider_code)"
                :points="positiveInt64(sku.points_price) ? formatBalanceMoney(sku.points_price) : ''"
              >
                <template #price>
                  <span v-if="positiveInt64(sku.points_price)" class="saber-mono">
                    {{ formatBalanceMoney(sku.points_price) }}
                  </span>
                </template>
              </entitlement-card>
            </template>

            <!-- FILE 交付绑定 -->
            <template v-else>
              <el-form-item
                :label="t('commerce.product.fileResourceLabel')"
                :prop="`skus.${index}.attach_id`"
                :rules="fileAttachRules(sku)"
              >
                <div v-if="canBind" class="file-picker">
                  <div v-if="sku.file_name || sku.original_asset_id" class="file-picker__bound">
                    <status-tag
                      tone="success"
                      :label="
                        t('commerce.product.skuBoundFileLabel', {
                          name: sku.file_name || sku.original_asset_id,
                        })
                      "
                    />
                  </div>
                  <div class="file-picker__row">
                    <el-select
                      :model-value="sku.attach_id"
                      filterable
                      remote
                      clearable
                      :remote-method="kw => emit('search-attachments', kw)"
                      :loading="attachLoading"
                      :placeholder="
                        sku.file_name
                          ? t('commerce.product.skuBoundFileLabel', { name: sku.file_name })
                          : t('commerce.product.fileSelectPlaceholder')
                      "
                      class="file-picker__select"
                      @change="val => emit('select-attachment', index, String(val || ''))"
                    >
                      <el-option
                        v-if="sku.attach_id && !attachOptions.some(item => item.id === sku.attach_id)"
                        :label="sku.file_name ? `${sku.file_name} (${sku.attach_id})` : sku.attach_id"
                        :value="sku.attach_id"
                      />
                      <el-option
                        v-for="item in attachOptions"
                        :key="item.id"
                        :label="`${item.original_name} (${item.id})`"
                        :value="item.id"
                      />
                    </el-select>

                    <el-upload
                      :show-file-list="false"
                      :http-request="opts => handleUploadRequest(index, opts)"
                    >
                      <el-button :loading="Boolean(skuFileUploading[sku.local_key])" :icon="Upload">
                        {{ t('commerce.product.fileUploadNewBtn') }}
                      </el-button>
                    </el-upload>

                    <el-button :loading="attachLoading" plain @click="emit('search-attachments', '')">
                      {{ t('commerce.product.fileRefreshListBtn') }}
                    </el-button>
                  </div>

                  <div class="file-picker__manual">
                    <el-button
                      link
                      type="primary"
                      size="small"
                      @click="toggleManualAttach(sku.local_key)"
                    >
                      {{ t('commerce.product.fileManualToggle') }}
                    </el-button>
                    <el-input
                      v-if="manualAttachOpen[sku.local_key]"
                      v-model.trim="sku.attach_id"
                      maxlength="19"
                      :placeholder="t('commerce.product.fileManualPlaceholder')"
                    />
                  </div>
                </div>

                <div v-else class="file-readonly-box">
                  <status-tag
                    v-if="sku.file_name || sku.original_asset_id"
                    tone="success"
                    :label="
                      t('commerce.product.skuBoundFileLabel', {
                        name: sku.file_name || sku.original_asset_id,
                      })
                    "
                  />
                  <span v-else class="field-hint">{{ t('commerce.product.unboundFileHint') }}</span>
                </div>
              </el-form-item>
            </template>
          </div>
        </div>
      </article>
      </div>
    </div>

    <div v-if="multiSkuEnabled" class="sku-matrix-footer">
      <el-button
        v-if="canEdit"
        plain
        :icon="Plus"
        :disabled="disabled || skus.length >= 100"
        @click="handleAddSku"
      >
        {{ t('commerce.product.skuAddBtn') }}
      </el-button>
      <span v-if="skus.length >= 100" class="field-hint">
        {{ t('commerce.product.skuLimitReached') }}
      </span>
    </div>

    <inline-hint
      v-if="isEdit && multiSkuEnabled"
      tone="info"
      :text="t('commerce.product.skuRemoveExistingHint')"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import type { UploadRequestOptions } from 'element-plus';
import { ArrowDown, Close, Delete, Loading, Plus, Upload } from '@element-plus/icons-vue';
import type { EntitlementVersion, FulfillmentProvider } from '@/api/commerce/fulfillment';
import type { Attachment } from '@/api/resource/management';
import type { PageResult } from '@/types/list';
import type {
  CardFormat,
  NoticeMode,
  SkuCardFormatMode,
  SkuNoticeMode,
  UsageGuideMode,
} from '@/api/commerce/selfService';
import CopyChip from '@/components/copy-chip/main.vue';
import EntitlementCard from '@/components/entitlement-card/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { showErrorMessage, showSuccessMessage, showWarningMessage } from '@/utils/feedback';
import { positiveInt64 } from '../adminInput';
import {
  composeEffectiveNotice,
  formatCardFormatSummary,
  normalizeCardFormat,
  parseNoticeLines,
  parseUsageSteps,
  resolveDirectRedeemUrl,
  validateCardRedeemUrl,
} from '../cardUsagePresentation';
import { DefaultLowStockThreshold } from '../catalogPresentation';
import { entitlementItems } from '../entitlementPresentation';
import { fenToYuanInput, formatBalanceMoney, yuanTextToFen } from '../money';
import { formatPoints, resolveSafeCoverUrl } from '../selfServicePresentation';
import CardFormatEditor from './card-format-editor.vue';
import ProductCoverThumb from './product-cover-thumb.vue';

export interface SkuEditorDraft {
  local_key: string;
  id: string;
  lock_version: string;
  code: string;
  name: string;
  points_price: string;
  status: number;
  sort: number;
  available_stock: string;
  initial_cards_text: string;
  provider_code: string;
  entitlement_version_id: string;
  selected_version?: EntitlementVersion;
  attach_id: string;
  original_asset_id: string;
  original_file_name: string;
  file_name: string;
  usage_button_text: string;
  redeem_url: string;
  usage_guide_mode: UsageGuideMode;
  usage_guide: string;
  notice_mode: SkuNoticeMode;
  exchange_notice: string;
  card_format_mode: SkuCardFormatMode;
  card_format: CardFormat;
  cover_attach_id?: string;
  cover_url?: string;
}

export interface SkuVersionState {
  page: number;
  loading: boolean;
  failed: boolean;
  result: PageResult<EntitlementVersion> | null;
}

const props = withDefaults(
  defineProps<{
    skus: SkuEditorDraft[];
    multiSkuEnabled: boolean;
    deliveryType: 'CARD' | 'FILE' | 'SERVICE';
    isEdit: boolean;
    disabled: boolean;
    requirePublishValidation: boolean;
    canEdit: boolean;
    canDelete: boolean;
    canBind: boolean;
    canImport: boolean;
    canViewSettings: boolean;
    focusSkuId?: string;
    activePreviewSkuKey?: string;
    productCoverUrl?: string;
    skuCoverUploading?: Record<string, boolean>;
    providers?: FulfillmentProvider[] | null;
    providerLoading?: boolean;
    providerFailed?: boolean;
    skuVersionStates?: Record<string, SkuVersionState>;
    attachOptions?: Attachment[];
    attachLoading?: boolean;
    skuFileUploading?: Record<string, boolean>;
    productUsageButtonText?: string;
    productRedeemUrl?: string;
    productUsageGuide?: string;
    productNoticeMode?: NoticeMode;
    productExchangeNotice?: string;
    platformDefaultNotice?: string;
    productCardFormat?: CardFormat;
  }>(),
  {
    focusSkuId: '',
    activePreviewSkuKey: '',
    productCoverUrl: '',
    skuCoverUploading: () => ({}),
    providers: null,
    providerLoading: false,
    providerFailed: false,
    skuVersionStates: () => ({}),
    attachOptions: () => [],
    attachLoading: false,
    skuFileUploading: () => ({}),
    productUsageButtonText: '',
    productRedeemUrl: '',
    productUsageGuide: '',
    productNoticeMode: 'default',
    productExchangeNotice: '',
    platformDefaultNotice: '',
    productCardFormat: undefined,
  }
);

const emit = defineEmits<{
  'add-sku': [];
  'remove-sku': [index: number];
  'change-provider': [index: number, providerCode: string];
  'choose-version': [index: number, versionId: string];
  'load-version-page': [index: number, page: number];
  'reload-providers': [];
  'search-attachments': [keyword: string];
  'select-attachment': [index: number, attachId: string];
  'upload-file': [index: number, options: UploadRequestOptions];
  'upload-sku-cover': [index: number, options: UploadRequestOptions];
  'clear-sku-cover': [index: number];
  'focus-sku': [localKey: string];
}>();

const { t } = useI18n();
const hasRemoveAction = computed(() => props.multiSkuEnabled && props.canEdit);
const manualAttachOpen = reactive<Record<string, boolean>>({});
const expandedRows = reactive<Record<string, boolean>>({});
const touchedExpandKeys = new Set<string>();
const MAX_INT64 = 9223372036854775807n;
const yuanPriceInputs = reactive<Record<string, string>>({});
const lastSyncedFenByKey = new Map<string, string>();

const isRowExpanded = (sku: SkuEditorDraft): boolean => Boolean(expandedRows[sku.local_key]);

const toggleRowExpanded = (localKey: string) => {
  touchedExpandKeys.add(localKey);
  expandedRows[localKey] = !expandedRows[localKey];
};

const expandSku = (localKey: string) => {
  if (!localKey) return;
  touchedExpandKeys.add(localKey);
  expandedRows[localKey] = true;
};

const hasOwnCover = (sku: SkuEditorDraft): boolean =>
  Boolean((sku.cover_attach_id ?? '').trim() || resolveSafeCoverUrl(sku.cover_url));

const effectiveCoverFor = (sku: SkuEditorDraft): string =>
  resolveSafeCoverUrl(sku.cover_url) || resolveSafeCoverUrl(props.productCoverUrl) || '';

const isCoverUploading = (sku: SkuEditorDraft): boolean =>
  Boolean(props.skuCoverUploading?.[sku.local_key]);

const handleCoverBeforeUpload = (rawFile: File) => {
  const name = (rawFile.name || '').toLowerCase();
  if (!/\.(png|jpe?g|webp)$/.test(name)) {
    showErrorMessage(t('commerce.product.coverInvalidType'));
    return false;
  }
  if (!rawFile.size || rawFile.size > 2 * 1024 * 1024) {
    showErrorMessage(t('commerce.product.coverTooLarge'));
    return false;
  }
  return true;
};

const handleSkuCoverUpload = (index: number, options: UploadRequestOptions): Promise<void> => {
  emit('upload-sku-cover', index, options);
  return Promise.resolve();
};

const isRowUnbound = (sku: SkuEditorDraft): boolean => {
  if (props.deliveryType === 'SERVICE') {
    return !sku.provider_code?.trim() || !sku.entitlement_version_id?.trim();
  }
  if (props.deliveryType === 'FILE') {
    return !sku.attach_id?.trim() && !positiveInt64((sku.original_asset_id ?? '').trim());
  }
  return false;
};

const hasRowAttentionDot = (sku: SkuEditorDraft): boolean => {
  if (isRowUnbound(sku)) return true;
  if (props.deliveryType === 'CARD') {
    return hasAnySkuDeliveryOverride(sku) || cardStatsFor(sku).unique.length > 0;
  }
  return false;
};

const cardStockTagType = (raw?: string): 'success' | 'warning' | 'danger' => {
  const text = (raw ?? '').trim();
  if (!/^-?\d+$/.test(text)) return 'danger';
  try {
    const stock = BigInt(text);
    if (stock <= 0n) return 'danger';
    if (stock <= BigInt(DefaultLowStockThreshold)) return 'warning';
    return 'success';
  } catch {
    return 'danger';
  }
};

const parseYuanToValidFen = (raw: string): string | null => {
  const fen = yuanTextToFen(raw);
  if (!fen) return null;
  return BigInt(fen) <= MAX_INT64 ? fen : null;
};

const syncYuanInputsFromSkus = (list: SkuEditorDraft[]) => {
  const activeKeys = new Set<string>();
  for (const sku of list) {
    activeKeys.add(sku.local_key);
    const currentFen = (sku.points_price ?? '').trim();
    if (
      !lastSyncedFenByKey.has(sku.local_key) ||
      lastSyncedFenByKey.get(sku.local_key) !== currentFen
    ) {
      lastSyncedFenByKey.set(sku.local_key, currentFen);
      yuanPriceInputs[sku.local_key] = positiveInt64(currentFen)
        ? fenToYuanInput(currentFen)
        : currentFen;
    }
    if (!touchedExpandKeys.has(sku.local_key)) {
      if (props.focusSkuId && sku.id === props.focusSkuId) {
        expandedRows[sku.local_key] = true;
      } else if (!props.multiSkuEnabled && list.length === 1 && props.deliveryType !== 'CARD') {
        expandedRows[sku.local_key] = true;
      }
    }
  }
  for (const key of Object.keys(yuanPriceInputs)) {
    if (!activeKeys.has(key)) {
      delete yuanPriceInputs[key];
      lastSyncedFenByKey.delete(key);
      delete expandedRows[key];
      delete manualAttachOpen[key];
      touchedExpandKeys.delete(key);
    }
  }
};

watch(() => props.skus, syncYuanInputsFromSkus, { immediate: true, deep: true });

watch(
  () => [props.focusSkuId, props.deliveryType, props.multiSkuEnabled] as const,
  ([focusId, deliveryType, multi]) => {
    if (focusId) {
      const target = props.skus.find(sku => sku.id === focusId);
      if (target) {
        expandedRows[target.local_key] = true;
      }
    }
    if (!multi && props.skus.length === 1 && deliveryType !== 'CARD') {
      const first = props.skus[0];
      if (first && !touchedExpandKeys.has(first.local_key)) {
        expandedRows[first.local_key] = true;
      }
    }
  },
  { immediate: true }
);

const yuanPriceInputFor = (sku: SkuEditorDraft): string =>
  yuanPriceInputs[sku.local_key] ??
  (positiveInt64((sku.points_price ?? '').trim()) ? fenToYuanInput(sku.points_price) : '');

const updateSkuYuanPrice = (sku: SkuEditorDraft, raw: string) => {
  const trimmed = raw.trim();
  yuanPriceInputs[sku.local_key] = trimmed;
  const fen = parseYuanToValidFen(trimmed);
  const nextFen = fen ?? '';
  lastSyncedFenByKey.set(sku.local_key, nextFen);
  sku.points_price = nextFen;
};

const guideModeOptions = computed<Array<{ label: string; value: UsageGuideMode }>>(() => [
  { value: 'inherit', label: t('commerce.product.inheritMode') },
  { value: 'custom', label: t('commerce.product.customMode') },
]);

const noticeModeOptions = computed<Array<{ label: string; value: SkuNoticeMode }>>(() => [
  { value: 'inherit', label: t('commerce.product.noticeInheritMode') },
  { value: 'prepend', label: t('commerce.product.noticePrependMode') },
  { value: 'override', label: t('commerce.product.noticeOverrideMode') },
]);

const formatModeOptions = computed<Array<{ label: string; value: SkuCardFormatMode }>>(() => [
  { value: 'inherit', label: t('commerce.product.inheritMode') },
  { value: 'custom', label: t('commerce.product.customMode') },
]);

const productEffectiveNotice = computed(() =>
  composeEffectiveNotice(
    props.productNoticeMode,
    props.productExchangeNotice,
    props.platformDefaultNotice || t('commerce.shop.defaultNoticeFallback')
  )
);

const hasAnySkuDeliveryOverride = (sku: SkuEditorDraft): boolean =>
  Boolean(sku.usage_button_text?.trim()) ||
  Boolean(sku.redeem_url?.trim()) ||
  sku.usage_guide_mode === 'custom' ||
  sku.notice_mode !== 'inherit' ||
  sku.card_format_mode === 'custom';

const effectiveUrlFor = (sku: SkuEditorDraft): string =>
  sku.redeem_url?.trim() || props.productRedeemUrl?.trim() || '';

const testableUrlFor = (sku: SkuEditorDraft): string =>
  resolveDirectRedeemUrl(effectiveUrlFor(sku));

const effectiveButtonFor = (sku: SkuEditorDraft): string =>
  sku.usage_button_text?.trim() || props.productUsageButtonText?.trim() || '';

const effectiveGuideFor = (sku: SkuEditorDraft): string =>
  sku.usage_guide_mode === 'custom'
    ? sku.usage_guide ?? ''
    : props.productUsageGuide ?? '';

const effectiveNoticeFor = (sku: SkuEditorDraft): string => {
  if (sku.notice_mode === 'override') {
    return (sku.exchange_notice ?? '').trim();
  }
  if (sku.notice_mode === 'prepend') {
    return composeEffectiveNotice('prepend', sku.exchange_notice, productEffectiveNotice.value);
  }
  return productEffectiveNotice.value;
};

const effectiveFormatFor = (sku: SkuEditorDraft): CardFormat =>
  sku.card_format_mode === 'custom'
    ? normalizeCardFormat(sku.card_format)
    : normalizeCardFormat(props.productCardFormat);

const copyAllFromProduct = (index: number) => {
  const target = props.skus[index];
  if (!target || props.disabled) return;
  target.usage_button_text = (props.productUsageButtonText ?? '').trim();
  target.redeem_url = (props.productRedeemUrl ?? '').trim();
  target.usage_guide_mode = 'custom';
  target.usage_guide = props.productUsageGuide ?? '';
  target.notice_mode = 'override';
  target.exchange_notice =
    props.productNoticeMode === 'default'
      ? productEffectiveNotice.value
      : props.productExchangeNotice ?? '';
  target.card_format_mode = 'custom';
  target.card_format = normalizeCardFormat(props.productCardFormat);
  showSuccessMessage(t('commerce.product.copiedFromProductToast'));
};

const restoreAllInherit = (index: number) => {
  const target = props.skus[index];
  if (!target || props.disabled) return;
  target.usage_button_text = '';
  target.redeem_url = '';
  target.usage_guide_mode = 'inherit';
  target.usage_guide = '';
  target.notice_mode = 'inherit';
  target.exchange_notice = '';
  target.card_format_mode = 'inherit';
  target.card_format = { mode: 'plain', delimiter: '', fields: [] };
  showSuccessMessage(t('commerce.product.restoredInheritToast'));
};

const toggleManualAttach = (key: string) => {
  manualAttachOpen[key] = !manualAttachOpen[key];
};

const handleUploadRequest = (index: number, options: UploadRequestOptions): Promise<void> => {
  emit('upload-file', index, options);
  return Promise.resolve();
};

const setSkuStatus = (index: number, enabled: boolean) => {
  const target = props.skus[index];
  if (!target || props.disabled) return;
  target.status = enabled ? 1 : 2;
};

const handleAddSku = () => {
  if (props.skus.length >= 100) {
    showWarningMessage(t('commerce.product.skuLimitReached'));
    return;
  }
  emit('add-sku');
};

const cardStatsFor = (sku: SkuEditorDraft) => {
  const lines = (sku.initial_cards_text ?? '')
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean);
  const unique = Array.from(new Set(lines));
  return {
    total: lines.length,
    unique,
    duplicates: lines.length - unique.length,
  };
};

const emptyVersionState: SkuVersionState = {
  page: 1,
  loading: false,
  failed: false,
  result: null,
};

const versionStateFor = (sku: SkuEditorDraft): SkuVersionState =>
  props.skuVersionStates[sku.local_key] ?? emptyVersionState;

const selectableVersionsFor = (sku: SkuEditorDraft): EntitlementVersion[] =>
  versionStateFor(sku).result?.records ?? [];

const unlistedVersionFor = (sku: SkuEditorDraft): EntitlementVersion | undefined => {
  const current = sku.selected_version;
  if (!current) return undefined;
  return selectableVersionsFor(sku).some(version => version.version_id === current.version_id)
    ? undefined
    : current;
};

const selectedProviderFor = (sku: SkuEditorDraft): FulfillmentProvider | undefined =>
  props.providers?.find(provider => provider.code === sku.provider_code);

const skuRedeemUrlRules = computed(() => [
  {
    validator: (_rule: object, value: string) =>
      props.deliveryType !== 'CARD' || validateCardRedeemUrl(value),
    message: t('commerce.product.redeemUrlInvalid'),
  },
]);

const skuNameRules = computed(() => [
  { required: true, whitespace: true, message: t('commerce.product.nameRequired') },
]);

const pointsPriceRules = (sku: SkuEditorDraft) => [
  {
    validator: (_rule: object, _value: string) => {
      const raw = (yuanPriceInputs[sku.local_key] ?? yuanPriceInputFor(sku)).trim();
      return Boolean(raw) && parseYuanToValidFen(raw) !== null;
    },
    message: t('commerce.payment.customPolicy.invalidYuanAmount'),
  },
];

const skuCodeRules = (index: number) => [
  {
    validator: (_rule: object, value: string) => {
      const code = (value ?? '').trim();
      return !code || /^[A-Za-z0-9_-]{1,64}$/.test(code);
    },
    message: t('commerce.product.codePattern'),
  },
  {
    validator: (_rule: object, value: string) => {
      const code = (value ?? '').trim();
      if (!code) return true;
      return !props.skus.some((other, idx) => idx !== index && other.code.trim() === code);
    },
    message: t('commerce.product.skuDuplicateCodeError', {
      code: props.skus[index]?.code?.trim() || '',
    }),
  },
];

const initialCardsRules = computed(() => [
  {
    validator: (_rule: object, value: string) => {
      if (props.deliveryType !== 'CARD' || !props.canImport) return true;
      const lines = (value ?? '')
        .split(/\r?\n/)
        .map(line => line.trim())
        .filter(Boolean);
      return new Set(lines).size <= 5000;
    },
    message: t('commerce.inventory.manualLinesRangeError'),
  },
]);

const serviceProviderRules = (sku: SkuEditorDraft) => [
  {
    validator: (_rule: object, value: string) => {
      if (props.deliveryType !== 'SERVICE') return true;
      const hasProvider = Boolean((value ?? '').trim());
      const hasVersion = Boolean(sku.entitlement_version_id.trim());
      if (hasVersion && !hasProvider) return false;
      if (props.requirePublishValidation && sku.status === 1 && !hasProvider) return false;
      return true;
    },
    message: t('commerce.product.providerRequired'),
  },
];

const serviceVersionRules = (sku: SkuEditorDraft) => [
  {
    validator: (_rule: object, value: string) => {
      if (props.deliveryType !== 'SERVICE') return true;
      const hasProvider = Boolean(sku.provider_code.trim());
      const hasVersion = Boolean((value ?? '').trim());
      if (hasProvider && !hasVersion) return false;
      if (props.requirePublishValidation && sku.status === 1 && !hasVersion) return false;
      return true;
    },
    message: t('commerce.product.versionRequired'),
  },
];

const fileAttachRules = (sku: SkuEditorDraft) => [
  {
    validator: (_rule: object, value: string) => {
      if (props.deliveryType !== 'FILE') return true;
      const nextAttach = (value ?? '').trim();
      if (nextAttach) return positiveInt64(nextAttach);
      if (props.requirePublishValidation && sku.status === 1) {
        return positiveInt64((sku.original_asset_id ?? '').trim());
      }
      return true;
    },
    message: t('commerce.product.fileRequired'),
  },
];

defineExpose({
  expandSku,
  toggleRowExpanded,
  expandedRows,
});
</script>

<style scoped lang="scss">
@use '@/views/commerce/styles/cover-tokens';

.sku-editor-list {
  display: grid;
  gap: var(--saber-space-3);
  width: 100%;
  min-width: 0;
}

.sku-matrix-scroll {
  width: 100%;
  max-width: 100%;
  min-width: 0;
  overflow-x: auto;
}

.sku-matrix {
  display: grid;
  gap: var(--saber-space-2);
  width: 100%;
  min-width: 672px;
}

.sku-matrix--with-remove {
  min-width: 708px;
}

.sku-matrix__head {
  display: grid;
  grid-template-columns: 120px minmax(156px, 1.4fr) minmax(156px, 0.95fr) minmax(104px, 0.6fr) 104px;
  gap: var(--saber-space-2);
  align-items: center;
  padding: var(--saber-space-2) var(--saber-space-3);
  border: 1px solid transparent;
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
}

.sku-matrix__head-actions {
  text-align: right;
  min-width: 0;
}

.sku-matrix__item {
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  overflow: hidden;
  transition: border-color var(--saber-motion-fast) ease, box-shadow var(--saber-motion-fast) ease;

  &:hover {
    border-color: var(--el-color-primary-light-5);
  }
}

.sku-matrix__item--previewing {
  border-color: var(--el-color-primary);
}

.sku-matrix__item--focused {
  border-color: var(--el-color-primary);
  box-shadow: var(--saber-focus-ring);
}

.sku-matrix__item--disabled {
  background: var(--saber-surface-muted);
}

.sku-matrix__row {
  display: grid;
  grid-template-columns: 120px minmax(156px, 1.4fr) minmax(156px, 0.95fr) minmax(104px, 0.6fr) 104px;
  gap: var(--saber-space-2);
  align-items: start;
  padding: var(--saber-space-3);
}

.sku-matrix--with-remove .sku-matrix__head,
.sku-matrix--with-remove .sku-matrix__row {
  grid-template-columns: 120px minmax(156px, 1.4fr) minmax(156px, 0.95fr) minmax(104px, 0.6fr) 140px;
}

.sku-matrix__cover-cell {
  display: flex;
  align-items: center;
  gap: var(--saber-space-1);
  min-width: 0;
}

.sku-cover-trigger {
  position: relative;
  display: inline-flex;
  flex-shrink: 0;
}

.sku-cover-upload {
  display: inline-flex;
}

.sku-cover-upload__box {
  display: inline-flex;
  cursor: pointer;
}

.sku-cover-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--saber-commerce-cover-scrim);
  color: var(--saber-text-on-accent);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
  transition: opacity var(--saber-motion-fast) ease;
}

.sku-cover-overlay--hover {
  opacity: 0;
}

.sku-cover-upload__box:hover .sku-cover-overlay--hover,
.sku-cover-upload__box:focus-within .sku-cover-overlay--hover {
  opacity: 1;
}

.sku-cover-overlay.is-uploading {
  opacity: 1;
}

.sku-cover-clear-btn {
  position: absolute;
  top: calc(var(--saber-space-1) * -1);
  right: calc(var(--saber-space-1) * -1);
  z-index: 2;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--saber-space-5);
  height: var(--saber-space-5);
  padding: 0;
  border: 1px solid var(--saber-border-strong);
  border-radius: var(--saber-radius-round);
  background: var(--saber-surface);
  color: var(--saber-text-secondary);
  cursor: pointer;
  opacity: 0;
  transition: opacity var(--saber-motion-fast) ease, color var(--saber-motion-fast) ease,
    border-color var(--saber-motion-fast) ease;

  &:hover {
    color: var(--saber-status-danger-text);
    border-color: var(--saber-status-danger-border);
  }

  &:focus-visible {
    opacity: 1;
    outline: none;
    box-shadow: var(--saber-focus-ring);
  }
}

.sku-cover-trigger:hover .sku-cover-clear-btn,
.sku-cover-trigger:focus-within .sku-cover-clear-btn {
  opacity: 1;
}

.sku-cover-source-tag {
  flex-shrink: 0;
}

.sku-matrix__name-cell {
  display: grid;
  gap: var(--saber-space-1);
  min-width: 0;
}

.sku-matrix__form-item {
  margin-bottom: 0;
}

.sku-matrix__field-error {
  flex: 0 0 100%;
  width: 100%;
  margin-top: var(--saber-space-1);
  color: var(--saber-status-danger-text);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-tight);
  overflow-wrap: anywhere;
}

.sku-matrix__code-item {
  margin-bottom: 0;
  width: 156px;
  max-width: 100%;
}

.sku-matrix__submeta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-1);
  min-width: 0;
}

.sku-matrix__auto-code {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.sku-matrix__file-chip {
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sku-matrix__price-cell {
  min-width: 0;
}

.sku-matrix__status-cell {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  align-content: center;
  gap: var(--saber-space-1) var(--saber-space-2);
  min-width: 0;
  min-height: var(--saber-control-height);
}

.sku-status-toggle {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
}

.sku-status-toggle__label {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
  white-space: nowrap;
}

.sku-matrix__actions-cell {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: var(--saber-space-1);
  min-width: 0;
  min-height: var(--saber-control-height);
  flex-shrink: 0;
}

.sku-matrix__actions-cell .el-button + .el-button {
  margin-left: 0;
}

.sku-expand-btn__dot {
  display: inline-block;
  width: var(--saber-space-1);
  height: var(--saber-space-1);
  margin-left: var(--saber-space-1);
  border-radius: var(--saber-radius-round);
  background: var(--el-color-primary);
}

.sku-expand-btn__dot.is-warning {
  background: var(--saber-status-warning-dot);
}

.sku-expand-btn__icon {
  margin-left: var(--saber-space-1);
  transition: transform var(--saber-motion-fast) ease;
}

.sku-expand-btn__icon.is-open {
  transform: rotate(180deg);
}

.sku-matrix__advanced {
  display: grid;
  gap: var(--saber-space-3);
  padding: var(--saber-space-3) var(--saber-space-4);
  border-top: 1px solid var(--saber-border);
  background: var(--saber-surface-muted);
}

.sku-advanced__top-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
}

.sku-advanced__cover-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.sku-advanced__meta-label {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.sku-advanced__sort-bar {
  display: flex;
  align-items: center;
}

.sku-advanced__sort-item {
  margin-bottom: 0;
}

.sku-delivery-panel {
  display: grid;
  gap: var(--saber-space-3);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
}

.sku-delivery-panel__stock {
  display: flex;
  align-items: center;
  gap: var(--saber-space-2);
}

.sku-delivery-panel__grid,
.sku-override-box__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--saber-space-3);
}

.sku-matrix-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.file-picker {
  display: grid;
  gap: var(--saber-space-2);
  width: 100%;
}

.file-picker__bound,
.file-readonly-box {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.file-picker__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.file-picker__select {
  flex: 1 1 220px;
}

.file-picker__manual {
  display: grid;
  gap: var(--saber-space-2);
  justify-items: start;
}

.field-hint {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
  line-height: var(--saber-line-height-normal);
}

.sku-override-box {
  display: grid;
  gap: var(--saber-space-3);
  padding-top: var(--saber-space-3);
  border-top: 1px dashed var(--saber-border-strong);
}

.sku-override-box__head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.sku-override-box__title {
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
  color: var(--saber-text-primary);
}

.sku-override-box__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.sku-override-box__actions .el-button + .el-button {
  margin-left: 0;
}

.sku-override-stack {
  display: grid;
  gap: var(--saber-space-2);
  width: 100%;
}

.url-inline-row {
  display: flex;
  width: 100%;
  gap: var(--saber-space-2);
}

.url-inline-row .el-button {
  flex-shrink: 0;
  text-decoration: none;
}

@media (hover: none) {
  .sku-cover-clear-btn {
    opacity: 1;
  }
}

@media (max-width: 768px) {
  .sku-matrix,
  .sku-matrix--with-remove {
    min-width: 0;
  }

  .sku-matrix__head {
    display: none;
  }

  .sku-matrix__row,
  .sku-matrix--with-remove .sku-matrix__row {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--saber-space-2);
  }

  .sku-matrix__status-cell,
  .sku-matrix__actions-cell {
    min-height: auto;
  }

  .sku-matrix__actions-cell {
    justify-content: flex-start;
  }

  .sku-delivery-panel__grid,
  .sku-override-box__grid {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (prefers-reduced-motion: reduce) {
  .sku-matrix__item,
  .sku-cover-overlay,
  .sku-cover-clear-btn,
  .sku-expand-btn__icon {
    transition: none;
  }
}
</style>
