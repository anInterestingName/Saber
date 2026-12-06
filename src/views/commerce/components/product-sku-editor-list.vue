<template>
  <div class="sku-editor-list">
    <el-alert
      :title="t('commerce.product.skuDrawerNote')"
      type="info"
      :closable="false"
      show-icon
    />

    <div v-if="!multiSkuEnabled && skus.length === 1" class="sku-single-box">
      <div class="sku-single-box__grid">
        <el-form-item
          :label="t('commerce.product.defaultSkuNameLabel')"
          prop="skus.0.name"
          :rules="skuNameRules"
        >
          <el-input
            v-model.trim="skus[0].name"
            maxlength="200"
            :placeholder="t('commerce.product.defaultSkuNamePlaceholder')"
          />
        </el-form-item>

        <el-form-item
          required
          :label="t('commerce.product.pointsPrice')"
          prop="skus.0.points_price"
          :rules="pointsPriceRules(skus[0])"
        >
          <el-input
            :model-value="yuanPriceInputFor(skus[0])"
            class="saber-mono"
            inputmode="decimal"
            maxlength="14"
            :placeholder="t('commerce.product.pointsPricePlaceholder')"
            @update:model-value="val => updateSkuYuanPrice(skus[0], String(val ?? ''))"
          >
            <template #prefix>¥</template>
          </el-input>
        </el-form-item>

        <el-form-item v-if="isEdit" :label="t('common.status')" class="sku-single-box__status">
          <div class="sku-status-toggle">
            <el-switch
              :model-value="skus[0].status === 1"
              :disabled="disabled"
              @change="val => setSkuStatus(0, Boolean(val))"
            />
            <span class="sku-status-toggle__label">
              {{ skus[0].status === 1 ? t('common.enabled') : t('common.disabled') }}
            </span>
          </div>
        </el-form-item>
      </div>

      <div class="sku-delivery-panel">
        <template v-if="deliveryType === 'CARD'">
          <div v-if="skus[0].id" class="sku-delivery-panel__stock">
            <el-tag type="info" effect="light" class="saber-mono">
              {{
                t('commerce.product.skuCardCurrentStock', {
                  count: formatPoints(skus[0].available_stock || '0'),
                })
              }}
            </el-tag>
          </div>
          <el-form-item
            v-if="canImport"
            :label="t('commerce.product.skuCardAppendLabel')"
            prop="skus.0.initial_cards_text"
            :rules="initialCardsRules"
          >
            <el-input
              v-model="skus[0].initial_cards_text"
              type="textarea"
              :rows="4"
              :placeholder="t('commerce.product.initialCardsPlaceholder')"
            />
            <div v-if="cardStatsFor(skus[0]).total > 0" class="field-hint saber-mono">
              {{
                t('commerce.product.skuCardAppendStats', {
                  valid: cardStatsFor(skus[0]).unique.length,
                  dup: cardStatsFor(skus[0]).duplicates,
                })
              }}
            </div>
          </el-form-item>

          <div v-if="hasAnySkuDeliveryOverride(skus[0])" class="sku-override-box">
            <div class="sku-override-box__head">
              <div>
                <div class="sku-override-box__title">{{ t('commerce.product.skuDeliveryTitle') }}</div>
                <div class="field-hint">{{ t('commerce.product.skuDeliveryOverrideHint') }}</div>
              </div>
              <div class="sku-override-box__actions">
                <el-button size="small" plain :disabled="disabled" @click="copyAllFromProduct(0)">
                  {{ t('commerce.product.copyAllFromProduct') }}
                </el-button>
                <el-button size="small" link type="primary" :disabled="disabled" @click="restoreAllInherit(0)">
                  {{ t('commerce.product.restoreAllInherit') }}
                </el-button>
              </div>
            </div>

            <div class="sku-override-box__grid">
              <el-form-item
                :label="t('commerce.product.directRedeemUrlLabel')"
                prop="skus.0.redeem_url"
                :rules="skuRedeemUrlRules"
              >
                <div class="url-inline-row">
                  <el-input
                    v-model.trim="skus[0].redeem_url"
                    maxlength="500"
                    :placeholder="productRedeemUrl || t('commerce.product.directRedeemUrlPlaceholder')"
                  />
                  <el-button
                    v-if="testableUrlFor(skus[0])"
                    tag="a"
                    :href="testableUrlFor(skus[0])"
                    target="_blank"
                    rel="noopener noreferrer"
                    plain
                  >
                    {{ t('commerce.product.testOpenUrl') }}
                  </el-button>
                </div>
                <div class="field-hint">
                  {{ t('commerce.product.effectiveUrlHint', { url: effectiveUrlFor(skus[0]) || '—' }) }}
                </div>
              </el-form-item>

              <el-form-item :label="t('commerce.product.usageButtonText')">
                <el-input
                  v-model.trim="skus[0].usage_button_text"
                  maxlength="40"
                  :placeholder="productUsageButtonText || t('commerce.product.usageButtonTextPlaceholder')"
                />
                <div class="field-hint">
                  {{
                    t('commerce.product.effectiveButtonHint', {
                      text: effectiveButtonFor(skus[0]) || t('commerce.cardUsage.copyOnly'),
                    })
                  }}
                </div>
              </el-form-item>
            </div>

            <el-form-item :label="t('commerce.product.usageGuide')">
              <div class="sku-override-stack">
                <el-segmented
                  v-model="skus[0].usage_guide_mode"
                  :options="guideModeOptions"
                  size="small"
                  :disabled="disabled"
                />
                <el-input
                  v-if="skus[0].usage_guide_mode === 'custom'"
                  v-model="skus[0].usage_guide"
                  type="textarea"
                  :rows="3"
                  maxlength="4000"
                  show-word-limit
                  :placeholder="t('commerce.product.usageGuideAllPlaceholder')"
                />
                <div class="field-hint">
                  {{
                    t('commerce.product.effectiveGuideHint', {
                      count: parseUsageSteps(effectiveGuideFor(skus[0])).length,
                    })
                  }}
                </div>
              </div>
            </el-form-item>

            <el-form-item :label="t('commerce.product.noticeModeLabel')">
              <div class="sku-override-stack">
                <el-segmented
                  v-model="skus[0].notice_mode"
                  :options="noticeModeOptions"
                  size="small"
                  :disabled="disabled"
                />
                <el-input
                  v-if="skus[0].notice_mode !== 'inherit'"
                  v-model="skus[0].exchange_notice"
                  type="textarea"
                  :rows="3"
                  maxlength="2000"
                  show-word-limit
                  :placeholder="t('commerce.product.noticeCustomPlaceholder')"
                />
                <div class="field-hint">
                  {{
                    t('commerce.product.effectiveNoticeHint', {
                      count: parseNoticeLines(effectiveNoticeFor(skus[0])).length,
                    })
                  }}
                </div>
              </div>
            </el-form-item>

            <el-form-item :label="t('commerce.cardFormat.sectionTitle')">
              <div class="sku-override-stack">
                <el-segmented
                  v-model="skus[0].card_format_mode"
                  :options="formatModeOptions"
                  size="small"
                  :disabled="disabled"
                />
                <card-format-editor
                  v-if="skus[0].card_format_mode === 'custom'"
                  v-model="skus[0].card_format"
                  :disabled="disabled"
                  :existing-stock="skus[0].id ? skus[0].available_stock : undefined"
                  compact
                />
                <div class="field-hint">
                  {{
                    t('commerce.product.effectiveFormatHint', {
                      summary: formatCardFormatSummary(effectiveFormatFor(skus[0])),
                    })
                  }}
                </div>
              </div>
            </el-form-item>
          </div>
        </template>

        <template v-else-if="deliveryType === 'SERVICE'">
          <div class="sku-delivery-panel__grid">
            <el-form-item
              :label="t('commerce.product.provider')"
              prop="skus.0.provider_code"
              :rules="serviceProviderRules(skus[0])"
            >
              <el-select
                :model-value="skus[0].provider_code"
                clearable
                :loading="providerLoading"
                :placeholder="t('commerce.product.selectProvider')"
                @change="val => emit('change-provider', 0, String(val || ''))"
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
              prop="skus.0.entitlement_version_id"
              :rules="serviceVersionRules(skus[0])"
            >
              <el-select
                v-model="skus[0].entitlement_version_id"
                :disabled="!skus[0].provider_code"
                :loading="versionStateFor(skus[0]).loading"
                :placeholder="t('commerce.product.selectVersion')"
                @change="val => emit('choose-version', 0, String(val || ''))"
              >
                <el-option
                  v-if="unlistedVersionFor(skus[0])"
                  :label="`${unlistedVersionFor(skus[0])?.title} · ${
                    unlistedVersionFor(skus[0])?.version_id
                  }${t('commerce.product.currentBindingSuffix')}`"
                  :value="unlistedVersionFor(skus[0])?.version_id || ''"
                  disabled
                />
                <el-option
                  v-for="version in selectableVersionsFor(skus[0])"
                  :key="version.version_id"
                  :label="`${version.title} · ${version.version_id}`"
                  :value="version.version_id"
                />
              </el-select>
              <div v-if="versionStateFor(skus[0]).failed" class="field-hint" role="status">
                {{ t('commerce.product.versionQueryFailed') }}
                <el-button
                  link
                  @click="emit('load-version-page', 0, versionStateFor(skus[0]).page)"
                >
                  {{ t('commerce.common.retry') }}
                </el-button>
              </div>
              <div
                v-else-if="versionStateFor(skus[0]).result?.total === 0"
                class="field-hint"
                role="status"
              >
                {{ t('commerce.product.noVersionsAvailable') }}
                <template v-if="skus[0].provider_code === 'vpn'">
                  {{ t('commerce.product.checkPanelBindingHint') }}
                </template>
              </div>
              <list-pagination
                v-if="(versionStateFor(skus[0]).result?.total ?? 0) > 20"
                small
                layout="prev, pager, next"
                :current-page="versionStateFor(skus[0]).page"
                :page-size="20"
                :total="versionStateFor(skus[0]).result?.total ?? 0"
                @change="p => emit('load-version-page', 0, p.currentPage)"
              />
            </el-form-item>
          </div>

          <el-alert
            v-if="selectedProviderFor(skus[0]) && !selectedProviderFor(skus[0])?.sales_enabled"
            :title="t('commerce.product.providerSalesPaused')"
            type="warning"
            :closable="false"
          >
            <!-- prettier-ignore -->
            <router-link v-if="selectedProviderFor(skus[0])?.code === 'vpn' && canViewSettings" to="/commerce/settings">
              {{ t('commerce.product.goToSettings') }}
            </router-link>
          </el-alert>

          <entitlement-card
            v-if="skus[0].selected_version"
            :title="skus[0].selected_version.title"
            :items="entitlementItems(skus[0].selected_version, skus[0].provider_code)"
            :points="positiveInt64(skus[0].points_price) ? formatBalanceMoney(skus[0].points_price) : ''"
          >
            <template #price>
              <span v-if="positiveInt64(skus[0].points_price)" class="saber-mono">
                {{ formatBalanceMoney(skus[0].points_price) }}
              </span>
            </template>
          </entitlement-card>
        </template>

        <template v-else>
          <el-form-item
            :label="t('commerce.product.fileResourceLabel')"
            prop="skus.0.attach_id"
            :rules="fileAttachRules(skus[0])"
          >
            <div v-if="canBind" class="file-picker">
              <div v-if="skus[0].file_name || skus[0].original_asset_id" class="file-picker__bound">
                <el-tag type="success" size="small" effect="light">
                  {{
                    t('commerce.product.skuBoundFileLabel', {
                      name: skus[0].file_name || skus[0].original_asset_id,
                    })
                  }}
                </el-tag>
              </div>
              <div class="file-picker__row">
                <el-select
                  :model-value="skus[0].attach_id"
                  filterable
                  remote
                  clearable
                  :remote-method="kw => emit('search-attachments', kw)"
                  :loading="attachLoading"
                  :placeholder="
                    skus[0].file_name
                      ? t('commerce.product.skuBoundFileLabel', { name: skus[0].file_name })
                      : t('commerce.product.fileSelectPlaceholder')
                  "
                  class="file-picker__select"
                  @change="val => emit('select-attachment', 0, String(val || ''))"
                >
                  <el-option
                    v-if="
                      skus[0].attach_id &&
                      !attachOptions.some(item => item.id === skus[0].attach_id)
                    "
                    :label="
                      skus[0].file_name
                        ? `${skus[0].file_name} (${skus[0].attach_id})`
                        : skus[0].attach_id
                    "
                    :value="skus[0].attach_id"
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
                  :http-request="opts => handleUploadRequest(0, opts)"
                >
                  <el-button :loading="Boolean(skuFileUploading[skus[0].local_key])" :icon="Upload">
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
                  @click="toggleManualAttach(skus[0].local_key)"
                >
                  {{ t('commerce.product.fileManualToggle') }}
                </el-button>
                <el-input
                  v-if="manualAttachOpen[skus[0].local_key]"
                  v-model.trim="skus[0].attach_id"
                  maxlength="19"
                  :placeholder="t('commerce.product.fileManualPlaceholder')"
                />
              </div>
            </div>

            <div v-else class="file-readonly-box">
              <el-tag
                v-if="skus[0].file_name || skus[0].original_asset_id"
                type="success"
                effect="light"
              >
                {{
                  t('commerce.product.skuBoundFileLabel', {
                    name: skus[0].file_name || skus[0].original_asset_id,
                  })
                }}
              </el-tag>
              <span v-else class="field-hint">{{ t('commerce.product.unboundFileHint') }}</span>
            </div>
          </el-form-item>
        </template>
      </div>
    </div>

    <div v-else class="sku-cards-stack">
      <article
        v-for="(sku, index) in skus"
        :key="sku.local_key"
        :data-sku-id="sku.id || sku.local_key"
        class="sku-edit-card"
        :class="{ 'sku-edit-card--focused': Boolean(focusSkuId && sku.id === focusSkuId) }"
      >
        <header class="sku-edit-card__header">
          <div class="sku-edit-card__title-group">
            <span class="sku-edit-card__heading">
              {{ t('commerce.product.skuCardHeading', { index: index + 1 }) }}
            </span>
            <copy-chip v-if="sku.id && sku.code" :value="sku.code" size="small" />
            <el-tag v-else-if="sku.code" size="small" effect="plain" class="saber-mono">
              {{ sku.code }}
            </el-tag>
            <span v-else class="sku-edit-card__auto-code">
              {{ t('commerce.product.skuAutoGeneratedCode') }}
            </span>
          </div>

          <div class="sku-edit-card__controls">
            <div class="sku-status-toggle">
              <el-switch
                size="small"
                :model-value="sku.status === 1"
                :disabled="disabled"
                @change="val => setSkuStatus(index, Boolean(val))"
              />
              <span class="sku-status-toggle__label">
                {{ sku.status === 1 ? t('common.enabled') : t('common.disabled') }}
              </span>
            </div>

            <el-button
              v-if="canEdit"
              size="small"
              type="danger"
              plain
              :icon="Delete"
              :disabled="disabled || skus.length <= 1 || (Boolean(sku.id) && !canDelete)"
              :title="skus.length <= 1 ? t('commerce.product.skuMustKeepOne') : undefined"
              @click="emit('remove-sku', index)"
            >
              {{ t('commerce.product.skuRemoveBtn') }}
            </el-button>
          </div>
        </header>

        <div class="sku-edit-card__grid">
          <el-form-item
            :label="t('commerce.product.skuFormName')"
            :prop="`skus.${index}.name`"
            :rules="skuNameRules"
          >
            <el-input v-model.trim="sku.name" maxlength="200" />
          </el-form-item>

          <el-form-item
            :label="t('commerce.product.skuFormCode')"
            :prop="`skus.${index}.code`"
            :rules="skuCodeRules(index)"
          >
            <el-input
              v-model.trim="sku.code"
              :disabled="Boolean(sku.id) || disabled"
              maxlength="64"
              :placeholder="t('commerce.product.autoCodePlaceholder')"
            />
            <div v-if="!sku.id" class="field-hint">
              {{ t('commerce.product.skuAutoGeneratedCode') }}
            </div>
          </el-form-item>

          <el-form-item
            required
            :label="t('commerce.product.pointsPrice')"
            :prop="`skus.${index}.points_price`"
            :rules="pointsPriceRules(sku)"
          >
            <el-input
              :model-value="yuanPriceInputFor(sku)"
              class="saber-mono"
              inputmode="decimal"
              maxlength="14"
              :placeholder="t('commerce.product.pointsPricePlaceholder')"
              @update:model-value="val => updateSkuYuanPrice(sku, String(val ?? ''))"
            >
              <template #prefix>¥</template>
            </el-input>
          </el-form-item>

          <el-form-item :label="t('commerce.common.sort')">
            <el-input-number v-model="sku.sort" :precision="0" :min="0" :max="2147483647" />
          </el-form-item>
        </div>

        <div class="sku-delivery-panel">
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
                  <div class="sku-override-box__title">{{ t('commerce.product.skuDeliveryTitle') }}</div>
                  <div class="field-hint">{{ t('commerce.product.skuDeliveryOverrideHint') }}</div>
                </div>
                <div class="sku-override-box__actions">
                  <el-button size="small" plain :disabled="disabled" @click="copyAllFromProduct(index)">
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
                      :placeholder="productRedeemUrl || t('commerce.product.directRedeemUrlPlaceholder')"
                    />
                    <el-button
                      v-if="testableUrlFor(sku)"
                      tag="a"
                      :href="testableUrlFor(sku)"
                      target="_blank"
                      rel="noopener noreferrer"
                      plain
                    >
                      {{ t('commerce.product.testOpenUrl') }}
                    </el-button>
                  </div>
                  <div class="field-hint">
                    {{ t('commerce.product.effectiveUrlHint', { url: effectiveUrlFor(sku) || '—' }) }}
                  </div>
                </el-form-item>

                <el-form-item :label="t('commerce.product.usageButtonText')">
                  <el-input
                    v-model.trim="sku.usage_button_text"
                    maxlength="40"
                    :placeholder="productUsageButtonText || t('commerce.product.usageButtonTextPlaceholder')"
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

            <el-alert
              v-if="selectedProviderFor(sku) && !selectedProviderFor(sku)?.sales_enabled"
              :title="t('commerce.product.providerSalesPaused')"
              type="warning"
              :closable="false"
            >
              <!-- prettier-ignore -->
              <router-link v-if="selectedProviderFor(sku)?.code === 'vpn' && canViewSettings" to="/commerce/settings">
                {{ t('commerce.product.goToSettings') }}
              </router-link>
            </el-alert>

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

          <template v-else>
            <el-form-item
              :label="t('commerce.product.fileResourceLabel')"
              :prop="`skus.${index}.attach_id`"
              :rules="fileAttachRules(sku)"
            >
              <div v-if="canBind" class="file-picker">
                <div v-if="sku.file_name || sku.original_asset_id" class="file-picker__bound">
                  <el-tag type="success" size="small" effect="light">
                    {{
                      t('commerce.product.skuBoundFileLabel', {
                        name: sku.file_name || sku.original_asset_id,
                      })
                    }}
                  </el-tag>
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
                <el-tag v-if="sku.file_name || sku.original_asset_id" type="success" effect="light">
                  {{
                    t('commerce.product.skuBoundFileLabel', {
                      name: sku.file_name || sku.original_asset_id,
                    })
                  }}
                </el-tag>
                <span v-else class="field-hint">{{ t('commerce.product.unboundFileHint') }}</span>
              </div>
            </el-form-item>
          </template>
        </div>
      </article>

      <div class="sku-cards-stack__footer">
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

      <el-alert
        v-if="isEdit"
        :title="t('commerce.product.skuRemoveExistingHint')"
        type="info"
        :closable="false"
        show-icon
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ElMessage, type UploadRequestOptions } from 'element-plus';
import { Delete, Plus, Upload } from '@element-plus/icons-vue';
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
import ListPagination from '@/components/list-pagination/main.vue';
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
import { entitlementItems } from '../entitlementPresentation';
import { fenToYuanInput, formatBalanceMoney, yuanTextToFen } from '../money';
import { formatPoints } from '../selfServicePresentation';
import CardFormatEditor from './card-format-editor.vue';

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
}>();

const { t } = useI18n();
const manualAttachOpen = reactive<Record<string, boolean>>({});
const MAX_INT64 = 9223372036854775807n;
const yuanPriceInputs = reactive<Record<string, string>>({});
const lastSyncedFenByKey = new Map<string, string>();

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
  }
  for (const key of Object.keys(yuanPriceInputs)) {
    if (!activeKeys.has(key)) {
      delete yuanPriceInputs[key];
      lastSyncedFenByKey.delete(key);
    }
  }
};

watch(() => props.skus, syncYuanInputsFromSkus, { immediate: true, deep: true });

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
  ElMessage.success(t('commerce.product.copiedFromProductToast'));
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
  ElMessage.success(t('commerce.product.restoredInheritToast'));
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
    ElMessage.warning(t('commerce.product.skuLimitReached'));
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
</script>

<style scoped lang="scss">
.sku-editor-list {
  display: grid;
  gap: var(--saber-space-3);
  width: 100%;
  min-width: 0;
}

.sku-single-box,
.sku-edit-card {
  display: grid;
  gap: var(--saber-space-3);
  padding: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
}

.sku-edit-card--focused {
  border-color: var(--el-color-primary);
  box-shadow: var(--saber-focus-ring);
}

.sku-single-box__grid,
.sku-edit-card__grid,
.sku-delivery-panel__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--saber-space-3);
}

.sku-single-box__status {
  grid-column: 1 / -1;
}

.sku-edit-card__header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  padding-bottom: var(--saber-space-2);
  border-bottom: 1px solid var(--saber-border);
}

.sku-edit-card__title-group,
.sku-edit-card__controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.sku-edit-card__heading {
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
  color: var(--saber-text-primary);
}

.sku-edit-card__auto-code {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
}

.sku-status-toggle {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
}

.sku-status-toggle__label {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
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

.sku-cards-stack {
  display: grid;
  gap: var(--saber-space-3);
}

.sku-cards-stack__footer {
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

.sku-override-box__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--saber-space-3);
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

@media (max-width: 640px) {
  .sku-single-box__grid,
  .sku-edit-card__grid,
  .sku-delivery-panel__grid,
  .sku-override-box__grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
