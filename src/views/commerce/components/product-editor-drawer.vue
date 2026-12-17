<template>
  <detail-drawer
    :model-value="modelValue"
    size="xl"
    :title="
      isEdit ? t('commerce.product.oneStopEditTitle') : t('commerce.product.oneStopCreateTitle')
    "
    :subtitle="t('commerce.product.workbenchSubtitle')"
    :loading="loading"
    :failed="loadFailed"
    :dirty="editorDirty"
    :submitting="saving"
    @update:model-value="val => emit('update:modelValue', val)"
    @retry="loadEditorData"
    @close="resetDraft"
  >
    <template #status>
      <status-tag
        v-if="isEdit"
        :tone="currentStatus === 2 ? 'success' : currentStatus === 3 ? 'warning' : 'neutral'"
        :label="statusLabel"
      />
      <status-tag
        variant="category"
        :label="
          multiSkuEnabled
            ? t('commerce.product.workbenchMultiModeBadge', { count: draft.skus.length })
            : t('commerce.product.workbenchSingleModeBadge')
        "
      />
      <status-tag
        v-if="isFormReadOnly"
        tone="neutral"
        :label="t('commerce.settings.readOnlyBadge')"
      />
    </template>

    <nav class="workbench-anchors" :aria-label="t('commerce.product.workbenchAnchorPrefix')">
      <span class="workbench-anchors__label">{{
        t('commerce.product.workbenchAnchorPrefix')
      }}</span>
      <div class="workbench-anchors__buttons">
        <el-button
          size="small"
          :type="activeAnchor === 'basic' ? 'primary' : 'default'"
          :plain="activeAnchor !== 'basic'"
          @click="scrollToSection('basic')"
        >
          {{ t('commerce.product.workbenchAnchorBasic') }}
        </el-button>
        <el-button
          size="small"
          :type="activeAnchor === 'skus' ? 'primary' : 'default'"
          :plain="activeAnchor !== 'skus'"
          @click="scrollToSection('skus')"
        >
          {{ t('commerce.product.workbenchAnchorSkus') }}
        </el-button>
        <el-button
          size="small"
          :type="activeAnchor === 'display' ? 'primary' : 'default'"
          :plain="activeAnchor !== 'display'"
          @click="scrollToSection('display')"
        >
          {{ t('commerce.product.advancedDrawerSectionTitle') }}
        </el-button>
      </div>
    </nav>

    <div class="onestop-layout">
      <el-form
        ref="formRef"
        :model="draft"
        label-position="top"
        :disabled="saving || isFormReadOnly"
        class="onestop-form"
      >
        <div ref="basicSectionRef" class="workbench-section">
          <form-section
            :title="t('commerce.product.workbenchAnchorBasic')"
            :columns="2"
            :divided="false"
          >
            <div class="form-field--full delivery-picker">
              <div class="delivery-picker__label">{{ t('commerce.product.deliveryType') }}</div>
              <div class="delivery-picker__grid" role="radiogroup">
                <button
                  v-for="option in deliveryOptions"
                  :key="option.value"
                  type="button"
                  class="delivery-card"
                  :class="{
                    'delivery-card--active': draft.delivery_type === option.value,
                    'delivery-card--disabled': isEdit && draft.delivery_type !== option.value,
                  }"
                  :disabled="isEdit || saving || isFormReadOnly"
                  @click="selectDeliveryType(option.value)"
                >
                  <div class="delivery-card__head">
                    <el-icon :size="18">
                      <Ticket v-if="option.value === 'CARD'" />
                      <Connection v-else-if="option.value === 'SERVICE'" />
                      <Document v-else />
                    </el-icon>
                    <span class="delivery-card__title">{{ option.label }}</span>
                  </div>
                  <span class="delivery-card__desc">{{ option.desc }}</span>
                </button>
              </div>
              <div v-if="isEdit" class="field-hint">
                {{ t('commerce.product.deliveryLockedHint') }}
              </div>
            </div>

            <el-form-item :label="t('commerce.product.productName')" prop="name" :rules="nameRules">
              <el-input v-model.trim="draft.name" maxlength="200" />
            </el-form-item>

            <el-form-item
              :label="t('commerce.product.categoryLabel')"
              prop="category_id"
              :rules="categoryRules"
            >
              <el-tree-select
                v-model="draft.category_id"
                :data="categoryOptions"
                :placeholder="t('commerce.product.categoryRequired')"
                check-strictly
                filterable
                default-expand-all
                :render-after-expand="false"
              />
            </el-form-item>

            <el-form-item :label="t('commerce.product.description')" class="form-field--full">
              <el-input
                v-model="draft.description"
                type="textarea"
                :rows="3"
                maxlength="20000"
                show-word-limit
                :placeholder="t('commerce.product.descriptionPlaceholder')"
              />
            </el-form-item>

            <div class="form-field--full cover-uploader">
              <div class="cover-uploader__label">{{ t('commerce.product.coverLabel') }}</div>
              <div class="cover-uploader__row">
                <product-cover-thumb
                  :cover-url="coverPreviewUrl"
                  :delivery-type="draft.delivery_type"
                  :alt="draft.name || t('commerce.product.previewSampleName')"
                  size="xl"
                />
                <div class="cover-uploader__controls">
                  <div class="cover-uploader__buttons">
                    <el-upload
                      :show-file-list="false"
                      :disabled="isFormReadOnly || saving"
                      accept=".png,.jpg,.jpeg,.webp"
                      :before-upload="handleCoverBeforeUpload"
                      :http-request="handleCoverUpload"
                    >
                      <el-button
                        size="small"
                        :loading="coverUploading"
                        :disabled="isFormReadOnly || saving"
                        :icon="Upload"
                      >
                        {{
                          coverUploading
                            ? coverUploadPercent > 0
                              ? t('commerce.product.coverUploadingPercent', {
                                  percent: coverUploadPercent,
                                })
                              : t('commerce.product.coverUploading')
                            : safeCoverUrl
                              ? t('commerce.product.coverReplaceBtn')
                              : t('commerce.product.coverUploadBtn')
                        }}
                      </el-button>
                    </el-upload>
                    <el-button
                      v-if="(draft.cover_attach_id || safeCoverUrl) && !isFormReadOnly"
                      size="small"
                      plain
                      :disabled="saving"
                      @click="clearCover"
                    >
                      {{ t('commerce.product.coverRemoveBtn') }}
                    </el-button>
                  </div>
                  <el-progress
                    v-if="coverUploading"
                    class="cover-uploader__progress"
                    :percentage="coverUploadPercent"
                    :stroke-width="4"
                    :show-text="false"
                  />
                  <div class="field-hint">{{ t('commerce.product.coverUploadHint') }}</div>
                </div>
              </div>
            </div>
          </form-section>
        </div>

        <div ref="skusSectionRef" class="workbench-section">
          <form-section
            :description="t('commerce.product.workbenchSectionSkusDesc')"
            :columns="1"
            :divided="false"
          >
            <template #title>
              <div class="sku-section-head">
                <h3 class="sku-section-head__title">
                  {{ t('commerce.product.workbenchSectionSkus') }}
                </h3>
                <div class="sku-section-head__controls">
                  <status-tag
                    v-if="activeSkuCoverProgressLabel"
                    tone="info"
                    class="saber-mono"
                    :label="activeSkuCoverProgressLabel"
                  />
                  <div class="sku-section-head__switch">
                    <span class="sku-section-head__switch-label">
                      {{ t('commerce.product.enableMultiSku') }}
                    </span>
                    <el-switch
                      :model-value="multiSkuEnabled"
                      :disabled="saving || isFormReadOnly"
                      @change="val => handleToggleMultiSku(Boolean(val))"
                    />
                  </div>
                </div>
              </div>
            </template>

            <product-sku-editor-list
              :skus="draft.skus"
              :multi-sku-enabled="multiSkuEnabled"
              :delivery-type="draft.delivery_type"
              :is-edit="isEdit"
              :disabled="saving || isFormReadOnly"
              :require-publish-validation="saveMode === 'publish'"
              :can-edit="canEdit && !isFormReadOnly"
              :can-delete="canDelete"
              :can-bind="canBind"
              :can-import="canImport"
              :can-view-settings="canViewSettings"
              :focus-sku-id="focusSkuId"
              :product-cover-url="coverPreviewUrl"
              :sku-cover-uploading="skuCoverUploading"
              :providers="providers"
              :provider-loading="providerLoading"
              :provider-failed="providerFailed"
              :sku-version-states="skuVersionStates"
              :attach-options="attachOptions"
              :attach-loading="attachLoading"
              :sku-file-uploading="skuFileUploading"
              :product-usage-button-text="draft.usage_button_text"
              :product-redeem-url="draft.redeem_url"
              :product-usage-guide="draft.usage_guide"
              :product-notice-mode="draft.notice_mode"
              :product-exchange-notice="draft.exchange_notice"
              :platform-default-notice="effectiveDefaultNotice"
              :product-card-format="draft.card_format"
              @add-sku="addSku"
              @remove-sku="removeSkuAt"
              @change-provider="changeSkuProvider"
              @choose-version="chooseSkuVersion"
              @load-version-page="loadSkuVersionPage"
              @reload-providers="loadProviders(undefined)"
              @search-attachments="searchAttachments"
              @select-attachment="handleSelectAttachmentForSku"
              @upload-file="handlePrivateFileUploadForSku"
              @upload-sku-cover="handleSkuCoverUpload"
              @clear-sku-cover="handleClearSkuCover"
            />
          </form-section>
        </div>

        <div ref="displaySectionRef" class="workbench-section">
          <el-collapse v-model="advancedOpen" class="advanced-collapse">
            <el-collapse-item name="advanced">
              <template #title>
                <div class="advanced-collapse__header">
                  <span class="advanced-collapse__title">
                    {{ t('commerce.product.advancedDrawerSectionTitle') }}
                  </span>
                  <div class="advanced-collapse__badges">
                    <status-tag
                      variant="category"
                      :label="
                        advancedConfiguredCount > 0
                          ? t('commerce.product.advancedConfiguredBadge', {
                              count: advancedConfiguredCount,
                            })
                          : t('commerce.product.advancedUnconfiguredBadge')
                      "
                    />
                    <status-tag
                      v-for="badge in visibleAdvancedSummaryBadges"
                      :key="badge.key"
                      variant="category"
                      :class="{ 'saber-mono': badge.mono }"
                      :label="badge.label"
                    />
                  </div>
                </div>
              </template>

              <p class="field-hint advanced-collapse__hint">
                {{ t('commerce.product.advancedSettingsHint') }}
              </p>

              <div class="advanced-groups">
                <section v-if="draft.delivery_type === 'CARD'" class="advanced-group">
                  <form-section
                    :title="t('commerce.product.advancedGroupCardTitle')"
                    :description="t('commerce.product.advancedGroupCardHint')"
                    :columns="2"
                    :divided="false"
                  >
                    <inline-hint
                      v-if="multiSkuEnabled"
                      tone="info"
                      class="form-field--full"
                      :text="t('commerce.product.spuDefaultNote')"
                    />

                    <el-form-item
                      :label="t('commerce.product.directRedeemUrlLabel')"
                      prop="redeem_url"
                      :rules="redeemUrlRules"
                    >
                      <div class="url-input-row">
                        <el-input
                          v-model.trim="draft.redeem_url"
                          maxlength="500"
                          :placeholder="t('commerce.product.directRedeemUrlPlaceholder')"
                        />
                        <el-button
                          v-if="testableRedeemUrl"
                          tag="a"
                          :href="testableRedeemUrl"
                          target="_blank"
                          rel="noopener noreferrer"
                          plain
                        >
                          {{ t('commerce.product.testOpenUrl') }}
                        </el-button>
                      </div>
                      <div class="field-hint">{{ t('commerce.product.directRedeemUrlHint') }}</div>
                    </el-form-item>

                    <el-form-item :label="t('commerce.product.usageButtonText')">
                      <el-input
                        v-model.trim="draft.usage_button_text"
                        maxlength="40"
                        :placeholder="t('commerce.product.usageButtonTextPlaceholder')"
                      />
                    </el-form-item>

                    <el-form-item
                      :label="t('commerce.cardFormat.sectionTitle')"
                      class="form-field--full"
                    >
                      <card-format-editor
                        v-model="draft.card_format"
                        :disabled="saving || isFormReadOnly"
                        :existing-stock="
                          !multiSkuEnabled && primarySku?.id ? primarySku.available_stock : undefined
                        "
                      />
                    </el-form-item>
                  </form-section>
                </section>

                <section class="advanced-group">
                  <form-section
                    :title="t('commerce.product.advancedGroupDisplayTitle')"
                    :description="t('commerce.product.advancedGroupDisplayHint')"
                    :columns="1"
                    :divided="false"
                  >
                    <el-form-item :label="t('commerce.product.highlightsLabel')">
                      <div class="highlights-editor">
                        <div class="highlights-editor__input-row">
                          <el-input
                            v-model.trim="highlightInput"
                            maxlength="16"
                            :placeholder="t('commerce.product.highlightsPlaceholder')"
                            @keyup.enter.prevent="submitHighlightInput"
                          />
                          <el-button @click="submitHighlightInput">
                            {{ t('commerce.product.highlightsAddBtn') }}
                          </el-button>
                        </div>

                        <div class="highlights-editor__quick">
                          <span class="field-hint">{{ t('commerce.product.highlightsQuickLabel') }}</span>
                          <el-button
                            v-for="preset in quickHighlightPresets"
                            :key="preset"
                            size="small"
                            round
                            plain
                            :disabled="draft.highlights.includes(preset) || draft.highlights.length >= 6"
                            @click="addHighlight(preset)"
                          >
                            + {{ preset }}
                          </el-button>
                        </div>

                        <div v-if="draft.highlights.length" class="highlights-editor__tags">
                          <el-tag
                            v-for="(tag, idx) in draft.highlights"
                            :key="`${tag}-${idx}`"
                            :closable="!isFormReadOnly"
                            effect="light"
                            type="info"
                            @close="removeHighlight(idx)"
                          >
                            {{ tag }}
                          </el-tag>
                        </div>
                        <div class="field-hint">{{ t('commerce.product.highlightsLimitHint') }}</div>
                      </div>
                    </el-form-item>

                    <el-form-item>
                      <template #label>
                        <div class="label-with-action">
                          <span>{{ t('commerce.product.usageGuideAllLabel') }}</span>
                          <el-button link type="primary" size="small" @click="applyUsageTemplate">
                            {{ t('commerce.product.usageGuideApplyTemplate') }}
                          </el-button>
                        </div>
                      </template>
                      <el-input
                        v-model="draft.usage_guide"
                        type="textarea"
                        :rows="4"
                        maxlength="4000"
                        show-word-limit
                        :placeholder="t('commerce.product.usageGuideAllPlaceholder')"
                      />
                    </el-form-item>
                  </form-section>
                </section>

                <section class="advanced-group">
                  <form-section
                    :title="t('commerce.product.advancedGroupNoticeTitle')"
                    :description="t('commerce.product.advancedGroupNoticeHint')"
                    :columns="1"
                    :divided="false"
                  >
                    <el-form-item :label="t('commerce.product.noticeModeLabel')">
                      <div class="notice-editor">
                        <el-segmented
                          v-model="draft.notice_mode"
                          :options="noticeModeOptions"
                          size="small"
                        />

                        <div
                          v-if="draft.notice_mode === 'default' || draft.notice_mode === 'prepend'"
                          class="notice-default-box"
                        >
                          <div class="notice-default-box__label">
                            {{ t('commerce.product.noticeDefaultReadonlyLabel') }}
                          </div>
                          <pre class="notice-default-box__content">{{ effectiveDefaultNotice }}</pre>
                        </div>

                        <div v-if="draft.notice_mode !== 'default'" class="notice-custom-box">
                          <div class="field-hint">{{ t('commerce.product.noticeCustomLabel') }}</div>
                          <el-input
                            v-model="draft.exchange_notice"
                            type="textarea"
                            :rows="3"
                            maxlength="2000"
                            show-word-limit
                            :placeholder="t('commerce.product.noticeCustomPlaceholder')"
                          />
                        </div>
                      </div>
                    </el-form-item>
                  </form-section>
                </section>

                <section class="advanced-group">
                  <form-section
                    :title="t('commerce.product.advancedGroupCodeSortTitle')"
                    :description="t('commerce.product.advancedGroupCodeSortHint')"
                    :columns="2"
                    :divided="false"
                  >
                    <el-form-item
                      :label="t('commerce.product.refundableLabel')"
                      class="form-field--full"
                    >
                      <div class="refundable-switch-row">
                        <el-switch v-model="draft.refundable" />
                        <status-tag
                          :type="draft.refundable ? 'success' : 'warning'"
                          :label="
                            t(
                              draft.refundable
                                ? 'commerce.product.refundableTag'
                                : 'commerce.product.nonRefundableTag'
                            )
                          "
                        />
                        <span class="field-hint">{{ t('commerce.product.refundableHint') }}</span>
                      </div>
                    </el-form-item>

                    <el-form-item
                      :label="t('commerce.product.productCode')"
                      prop="code"
                      :rules="codeRules"
                    >
                      <el-input
                        v-model.trim="draft.code"
                        :disabled="isEdit"
                        maxlength="64"
                        :placeholder="t('commerce.product.autoCodePlaceholder')"
                      />
                      <div class="field-hint">{{ t('commerce.product.autoCodeHint') }}</div>
                    </el-form-item>

                    <el-form-item :label="t('commerce.common.sort')">
                      <el-input-number
                        v-model="draft.sort"
                        :precision="0"
                        :min="0"
                        :max="2147483647"
                      />
                    </el-form-item>
                  </form-section>
                </section>
              </div>
            </el-collapse-item>
          </el-collapse>
        </div>
      </el-form>

      <product-buyer-preview
        :name="draft.name"
        :category-name="selectedCategoryName"
        :delivery-type="draft.delivery_type"
        :cover-url="coverPreviewUrl"
        :points-price="primarySku?.points_price ?? ''"
        :description="draft.description"
        :highlights="draft.highlights"
        :usage-guide="draft.usage_guide"
        :usage-button-text="draft.usage_button_text"
        :redeem-url="draft.redeem_url"
        :notice-mode="draft.notice_mode"
        :exchange-notice="draft.exchange_notice"
        :default-notice="effectiveDefaultNotice"
        :refundable="draft.refundable"
        :card-format="draft.card_format"
        :initial-cards-count="primaryInitialCardsCount"
        :existing-stock="primarySku?.available_stock"
        :entitlement-version="primarySku?.selected_version"
        :provider-code="primarySku?.provider_code"
        :file-name="primarySku?.file_name"
        :skus="previewSkus"
        :readiness="readiness"
        :stock-display-mode="stockDisplayMode"
        :low-stock-threshold="lowStockThreshold"
      />
    </div>

    <template v-if="conflict" #footer-extra>
      <inline-hint
        tone="danger"
        compact
        :text="t('commerce.product.conflictAlert')"
        :action-text="t('commerce.product.reloadLatest')"
        :action-loading="loading"
        :action-disabled="saving"
        @action="loadEditorData"
      />
    </template>

    <template #footer="{ close }">
      <el-button :disabled="saving" @click="close">
        {{ t('common.cancel') }}
      </el-button>
      <el-button
        v-if="canEdit && (currentStatus === 1 || canPublish)"
        :disabled="saving || conflict || anyCoverUploading"
        :loading="saving && saveMode === 'draft'"
        @click="submitOneStop(false)"
      >
        {{ t('commerce.product.saveDraftBtn') }}
      </el-button>
      <el-button
        v-if="canEdit && canPublish"
        type="primary"
        :disabled="saving || conflict || anyCoverUploading"
        :loading="saving && saveMode === 'publish'"
        @click="submitOneStop(true)"
      >
        {{
          isEdit && currentStatus === 2
            ? t('commerce.product.saveAndKeepPublishedBtn')
            : t('commerce.product.saveAndPublishBtn')
        }}
      </el-button>
    </template>
  </detail-drawer>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import type { FormInstance, UploadRequestOptions } from 'element-plus';
import { Connection, Document, Ticket, Upload } from '@element-plus/icons-vue';
import { BladeBusinessError } from '@/axios';
import type { Versioned } from '@/api/commerce/admin';
import {
  getProduct,
  saveProductOneStop,
  uploadProductCover,
  type Category,
  type OneStopProductInput,
  type OneStopSkuInput,
} from '@/api/commerce/catalog';
import {
  getFulfillmentProviders,
  getFulfillmentVersions,
  type EntitlementVersion,
} from '@/api/commerce/fulfillment';
import {
  getBuyerShopPolicy,
  type CardFormat,
  type NoticeMode,
  type StockDisplayMode,
} from '@/api/commerce/selfService';
import { getShopPolicy } from '@/api/commerce/settings';
import { uploadFile } from '@/api/resource/file';
import { getAttachList, type Attachment } from '@/api/resource/management';
import DetailDrawer from '@/components/detail-drawer/main.vue';
import FormSection from '@/components/form-section/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useFormDirty } from '@/composables/useFormDirty';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import { useUserStore } from '@/store/user';
import { showErrorMessage, showSuccessMessage, showWarningMessage } from '@/utils/feedback';
import { hasActionPermission } from '@/utils/permission';
import type { PageResult } from '@/types/list';
import { positiveInt64 } from '../adminInput';
import { versionConflict } from '../adminSupport';
import { evaluateWorkbenchReadiness } from '../catalogPresentation';
import {
  normalizeCardFormat,
  resolveDirectRedeemUrl,
  validateCardFormat,
  validateCardRedeemUrl,
  type CardFormatValidationReason,
} from '../cardUsagePresentation';
import { buildCategoryTree, toCategorySelectOptions } from '../categoryTree';
import {
  DEFAULT_LOW_STOCK_THRESHOLD,
  DEFAULT_STOCK_DISPLAY_MODE,
  normalizeLowStockThreshold,
  normalizeStockDisplayMode,
  resolveSafeCoverUrl,
} from '../selfServicePresentation';
import CardFormatEditor from './card-format-editor.vue';
import ProductBuyerPreview from './product-buyer-preview.vue';
import ProductCoverThumb from './product-cover-thumb.vue';
import ProductSkuEditorList, {
  type SkuEditorDraft,
  type SkuVersionState,
} from './product-sku-editor-list.vue';

interface OneStopDraft {
  id: string;
  lock_version: string;
  category_id: string;
  code: string;
  name: string;
  delivery_type: 'CARD' | 'FILE' | 'SERVICE';
  description: string;
  cover_attach_id: string;
  sort: number;
  highlights: string[];
  notice_mode: NoticeMode;
  exchange_notice: string;
  usage_button_text: string;
  redeem_url: string;
  usage_guide: string;
  refundable: boolean;
  card_format: CardFormat;
  skus: SkuEditorDraft[];
}

const props = withDefaults(
  defineProps<{
    modelValue: boolean;
    productId?: string;
    defaultCategoryId?: string;
    categories: Category[];
    canEdit: boolean;
    canPublish: boolean;
    canDelete?: boolean;
    canBind?: boolean;
    canImport?: boolean;
    initialFocus?: 'basic' | 'skus';
    initialAction?: 'add-sku';
    focusSkuId?: string;
  }>(),
  {
    productId: '',
    defaultCategoryId: '',
    canDelete: false,
    canBind: false,
    canImport: false,
    initialFocus: 'basic',
    initialAction: undefined,
    focusSkuId: '',
  }
);

const emit = defineEmits<{
  'update:modelValue': [visible: boolean];
  saved: [];
}>();

const { t } = useI18n();
const user = useUserStore();
const canViewSettings = computed(() => user.permission?.['commerce:settings:view'] === true);
const canViewShop = computed(() =>
  hasActionPermission(user.permission ?? {}, 'commerce:shop:view', Boolean(user.isAdmin))
);

let skuLocalKeySeq = 1;
const createSkuLocalKey = () => `sku-draft-${skuLocalKeySeq++}`;

const blankSkuDraft = (overrides: Partial<SkuEditorDraft> = {}): SkuEditorDraft => ({
  local_key: createSkuLocalKey(),
  id: '',
  lock_version: '',
  code: '',
  name: t('commerce.product.defaultSkuNamePlaceholder'),
  points_price: '',
  status: 1,
  sort: 0,
  available_stock: '',
  initial_cards_text: '',
  provider_code: '',
  entitlement_version_id: '',
  selected_version: undefined,
  attach_id: '',
  original_asset_id: '',
  original_file_name: '',
  file_name: '',
  usage_button_text: '',
  redeem_url: '',
  usage_guide_mode: 'inherit',
  usage_guide: '',
  notice_mode: 'inherit',
  exchange_notice: '',
  card_format_mode: 'inherit',
  card_format: { mode: 'plain', delimiter: '', fields: [] },
  cover_attach_id: '',
  cover_url: '',
  ...overrides,
});

const blankDraft = (): OneStopDraft => ({
  id: '',
  lock_version: '',
  category_id: props.defaultCategoryId || '',
  code: '',
  name: '',
  delivery_type: 'CARD',
  description: '',
  cover_attach_id: '',
  sort: 0,
  highlights: [],
  notice_mode: 'default',
  exchange_notice: '',
  usage_button_text: '',
  redeem_url: '',
  usage_guide: '',
  refundable: false,
  card_format: { mode: 'plain', delimiter: '', fields: [] },
  skus: [blankSkuDraft()],
});

const draft = ref<OneStopDraft>(blankDraft());
const multiSkuEnabled = ref(false);
const removedSkus = ref<Versioned[]>([]);
const { dirty: draftDirty, markClean } = useFormDirty(draft);
const coverPreviewUrl = ref('');
const coverUploading = ref(false);
const coverUploadPercent = ref(0);
const skuCoverUploading = reactive<Record<string, boolean>>({});
const skuCoverProgress = reactive<Record<string, number>>({});
const advancedOpen = ref<string[]>([]);
const highlightInput = ref('');
const currentStatus = ref(1);
const loading = ref(false);
const loadFailed = ref(false);
const saving = ref(false);
const saveMode = ref<'draft' | 'publish'>('draft');
const conflict = ref(false);
const platformDefaultNotice = ref('');
const stockDisplayMode = ref<StockDisplayMode>(DEFAULT_STOCK_DISPLAY_MODE);
const lowStockThreshold = ref<number>(DEFAULT_LOW_STOCK_THRESHOLD);
const activeAnchor = ref<'basic' | 'skus' | 'display'>('basic');
const formRef = ref<FormInstance>();
const basicSectionRef = ref<HTMLElement>();
const skusSectionRef = ref<HTMLElement>();
const displaySectionRef = ref<HTMLElement>();

const isEdit = computed(() => Boolean(draft.value.id));
const isFormReadOnly = computed(
  () => !props.canEdit || (isEdit.value && currentStatus.value !== 1 && !props.canPublish)
);
const editorDirty = computed(
  () => !isFormReadOnly.value && (draftDirty.value || removedSkus.value.length > 0)
);
const anyCoverUploading = computed(
  () => coverUploading.value || Object.values(skuCoverUploading).some(Boolean)
);
const activeSkuCoverProgressLabel = computed(() => {
  const uploadingKey = Object.keys(skuCoverUploading).find(key => skuCoverUploading[key]);
  if (!uploadingKey) return '';
  const percent = skuCoverProgress[uploadingKey] ?? 0;
  return percent > 0
    ? t('commerce.product.skuCoverUploadingPercent', { percent })
    : t('commerce.product.coverUploading');
});
const safeCoverUrl = computed(() => resolveSafeCoverUrl(coverPreviewUrl.value));
const testableRedeemUrl = computed(() => resolveDirectRedeemUrl(draft.value.redeem_url));

const categoryTree = computed(() => buildCategoryTree(props.categories));
const categoryOptions = computed(() => toCategorySelectOptions(categoryTree.value.roots));
const selectedCategoryName = computed(
  () => categoryTree.value.pathMap.get(draft.value.category_id) ?? ''
);

const statusLabel = computed(() => {
  if (currentStatus.value === 2) return t('commerce.product.statePublished');
  if (currentStatus.value === 3) return t('commerce.product.stateUnpublished');
  return t('commerce.product.stateDraft');
});

const deliveryOptions = computed(() => [
  {
    value: 'CARD' as const,
    label: t('commerce.product.deliveryCard'),
    desc: t('commerce.product.deliveryCardDesc'),
  },
  {
    value: 'SERVICE' as const,
    label: t('commerce.product.deliveryService'),
    desc: t('commerce.product.deliveryServiceDesc'),
  },
  {
    value: 'FILE' as const,
    label: t('commerce.product.deliveryFile'),
    desc: t('commerce.product.deliveryFileDesc'),
  },
]);

const parseCardLines = (raw: string) => {
  const lines = (raw ?? '')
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

const quickHighlightPresets = computed(() => {
  if (draft.value.delivery_type === 'CARD') {
    return [
      t('commerce.product.quickHighlightCard1'),
      t('commerce.product.quickHighlightCard2'),
      t('commerce.product.quickHighlightCard3'),
      t('commerce.product.quickHighlightCard4'),
    ];
  }
  if (draft.value.delivery_type === 'SERVICE') {
    return [
      t('commerce.product.quickHighlightService1'),
      t('commerce.product.quickHighlightService2'),
      t('commerce.product.quickHighlightService3'),
      t('commerce.product.quickHighlightService4'),
    ];
  }
  return [
    t('commerce.product.quickHighlightFile1'),
    t('commerce.product.quickHighlightFile2'),
    t('commerce.product.quickHighlightFile3'),
    t('commerce.product.quickHighlightFile4'),
  ];
});

const effectiveDefaultNotice = computed(
  () => platformDefaultNotice.value.trim() || t('commerce.shop.defaultNoticeFallback')
);

const noticeModeOptions = computed<Array<{ label: string; value: NoticeMode }>>(() => [
  { value: 'default', label: t('commerce.product.noticeModeDefault') },
  { value: 'prepend', label: t('commerce.product.noticeModePrepend') },
  { value: 'override', label: t('commerce.product.noticeModeOverride') },
]);

interface AdvancedSummaryBadge {
  key: string;
  label: string;
  type: 'primary' | 'success' | 'warning' | 'info';
  mono?: boolean;
}

const advancedSummaryBadges = computed<AdvancedSummaryBadge[]>(() => {
  const badges: AdvancedSummaryBadge[] = [];
  const isCard = draft.value.delivery_type === 'CARD';
  if (isCard && draft.value.card_format.mode === 'structured') {
    badges.push({
      key: 'card_format',
      label: t('commerce.product.structuredFormatBadge', {
        count: draft.value.card_format.fields?.length ?? 0,
      }),
      type: 'primary',
    });
  }
  if (isCard && draft.value.redeem_url.trim()) {
    badges.push({
      key: 'redeem_url',
      label: t('commerce.product.customUrlBadge'),
      type: 'info',
    });
  }
  if (isCard && draft.value.usage_button_text.trim()) {
    badges.push({
      key: 'usage_button_text',
      label: draft.value.usage_button_text.trim(),
      type: 'info',
    });
  }
  if (draft.value.refundable) {
    badges.push({
      key: 'refundable',
      label: t('commerce.product.refundableTag'),
      type: 'success',
    });
  }
  if (draft.value.highlights.length > 0) {
    badges.push({
      key: 'highlights',
      label: draft.value.highlights.slice(0, 2).join(' · '),
      type: 'success',
    });
  }
  if (draft.value.usage_guide.trim()) {
    badges.push({
      key: 'usage_guide',
      label: t('commerce.product.usageGuide'),
      type: 'info',
    });
  }
  if (draft.value.notice_mode !== 'default') {
    badges.push({
      key: 'notice_mode',
      label: t(
        draft.value.notice_mode === 'prepend'
          ? 'commerce.product.noticeModePrepend'
          : 'commerce.product.noticeModeOverride'
      ),
      type: 'warning',
    });
  }
  if (draft.value.code.trim()) {
    badges.push({
      key: 'code',
      label: draft.value.code.trim(),
      type: 'info',
      mono: true,
    });
  }
  if ((draft.value.sort ?? 0) !== 0) {
    badges.push({
      key: 'sort',
      label: t('commerce.product.sortWeight', { sort: draft.value.sort }),
      type: 'info',
      mono: true,
    });
  }
  return badges;
});

const advancedConfiguredCount = computed(() => advancedSummaryBadges.value.length);
const visibleAdvancedSummaryBadges = computed(() => advancedSummaryBadges.value.slice(0, 3));

const submitHighlightInput = () => {
  if (isFormReadOnly.value) return;
  const raw = highlightInput.value;
  highlightInput.value = '';
  addHighlight(raw);
};

const {
  data: providers,
  loading: providerLoading,
  failed: providerFailed,
  load: loadProviders,
} = useRemoteDetail(getFulfillmentProviders);

const skuVersionStates = reactive<Record<string, SkuVersionState>>({});
const versionPageCache = new Map<string, PageResult<EntitlementVersion>>();
const versionSeqByKey = new Map<string, number>();

const ensureSkuVersionState = (localKey: string): SkuVersionState => {
  if (!skuVersionStates[localKey]) {
    skuVersionStates[localKey] = {
      page: 1,
      loading: false,
      failed: false,
      result: null,
    };
  }
  return skuVersionStates[localKey];
};

const clearAllVersionStates = () => {
  versionPageCache.clear();
  versionSeqByKey.clear();
  for (const key of Object.keys(skuVersionStates)) {
    delete skuVersionStates[key];
  }
};

const loadSkuVersionPage = async (index: number, page: number, force = false) => {
  const sku = draft.value.skus[index];
  if (!sku || !sku.provider_code) return;
  const localKey = sku.local_key;
  const provider = sku.provider_code;
  const state = ensureSkuVersionState(localKey);
  state.page = page;
  const cacheKey = `${provider}:${page}`;
  if (!force && versionPageCache.has(cacheKey)) {
    state.failed = false;
    state.loading = false;
    state.result = versionPageCache.get(cacheKey) ?? null;
    return;
  }
  const seq = (versionSeqByKey.get(localKey) ?? 0) + 1;
  versionSeqByKey.set(localKey, seq);
  state.loading = true;
  state.failed = false;
  try {
    const res = await getFulfillmentVersions(provider, page, 20);
    if (
      versionSeqByKey.get(localKey) !== seq ||
      sku.provider_code !== provider ||
      draft.value.delivery_type !== 'SERVICE'
    ) {
      return;
    }
    versionPageCache.set(cacheKey, res);
    state.result = res;
    state.failed = false;
  } catch {
    if (versionSeqByKey.get(localKey) !== seq) return;
    state.result = null;
    state.failed = true;
  } finally {
    if (versionSeqByKey.get(localKey) === seq) {
      state.loading = false;
    }
  }
};

const changeSkuProvider = (index: number, providerCode: string) => {
  const sku = draft.value.skus[index];
  if (!sku) return;
  sku.provider_code = providerCode;
  sku.selected_version = undefined;
  sku.entitlement_version_id = '';
  const state = ensureSkuVersionState(sku.local_key);
  state.page = 1;
  state.failed = false;
  state.result = null;
  if (providerCode) {
    return loadSkuVersionPage(index, 1);
  }
};

const chooseSkuVersion = (index: number, versionId: string) => {
  const sku = draft.value.skus[index];
  if (!sku) return;
  const records = skuVersionStates[sku.local_key]?.result?.records ?? [];
  sku.selected_version = records.find(version => version.version_id === versionId);
};

const attachOptions = ref<Attachment[]>([]);
const attachLoading = ref(false);
const skuFileUploading = reactive<Record<string, boolean>>({});

const searchAttachments = async (keyword: string) => {
  if (!props.canBind) return;
  attachLoading.value = true;
  try {
    const res = await getAttachList(1, 30, keyword ? { original_name: keyword } : {});
    attachOptions.value = res.data.data?.records ?? [];
  } catch {
    attachOptions.value = [];
  } finally {
    attachLoading.value = false;
  }
};

const handleSelectAttachmentForSku = (index: number, id: string) => {
  const sku = draft.value.skus[index];
  if (!sku) return;
  sku.attach_id = id || '';
  if (!id) {
    sku.file_name = sku.original_file_name;
    return;
  }
  const matched = attachOptions.value.find(item => item.id === id);
  sku.file_name = matched?.original_name ?? sku.file_name;
};

const handlePrivateFileUploadForSku = async (index: number, options: UploadRequestOptions) => {
  const sku = draft.value.skus[index];
  if (!sku || !props.canBind) return;
  const localKey = sku.local_key;
  skuFileUploading[localKey] = true;
  try {
    const uploaded = await uploadFile(options.file as File, {
      resolvePreview: false,
      silentError: true,
    });
    await searchAttachments(uploaded.originalName);
    const matched = attachOptions.value.find(
      item => item.name === uploaded.name || item.original_name === uploaded.originalName
    );
    if (matched) {
      sku.attach_id = matched.id;
      sku.file_name = matched.original_name;
      showSuccessMessage(
        t('commerce.product.fileUploadedAndBound', { name: matched.original_name })
      );
    } else {
      showWarningMessage(t('commerce.product.fileUploadFailed'));
    }
  } catch {
    showErrorMessage(t('commerce.product.fileUploadFailed'));
  } finally {
    skuFileUploading[localKey] = false;
  }
};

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

let coverUploadSeq = 0;
let loadRequestSeq = 0;
let coverUploadController: AbortController | null = null;
const skuCoverUploadSeqByKey = new Map<string, number>();
const skuCoverControllers = new Map<string, AbortController>();

const isAbortError = (
  error: { name?: string; code?: string; __CANCEL__?: boolean } | null | undefined,
  signal?: AbortSignal
): boolean => {
  if (signal?.aborted) return true;
  if (!error || typeof error !== 'object') return false;
  return (
    Boolean(error.__CANCEL__) ||
    error.name === 'AbortError' ||
    error.name === 'CanceledError' ||
    error.code === 'ERR_CANCELED'
  );
};

const abortMainCoverUpload = () => {
  coverUploadSeq += 1;
  if (coverUploadController) {
    coverUploadController.abort();
    coverUploadController = null;
  }
  coverUploading.value = false;
  coverUploadPercent.value = 0;
};

const abortSkuCoverUpload = (localKey: string) => {
  skuCoverUploadSeqByKey.set(localKey, (skuCoverUploadSeqByKey.get(localKey) ?? 0) + 1);
  const controller = skuCoverControllers.get(localKey);
  if (controller) {
    controller.abort();
    skuCoverControllers.delete(localKey);
  }
  skuCoverUploading[localKey] = false;
  delete skuCoverProgress[localKey];
};

const abortAllCoverUploads = () => {
  abortMainCoverUpload();
  for (const [key, controller] of skuCoverControllers.entries()) {
    controller.abort();
    skuCoverControllers.delete(key);
  }
  skuCoverUploadSeqByKey.clear();
  for (const key of Object.keys(skuCoverUploading)) {
    delete skuCoverUploading[key];
  }
  for (const key of Object.keys(skuCoverProgress)) {
    delete skuCoverProgress[key];
  }
};

const handleCoverUpload = async (options: UploadRequestOptions) => {
  if (isFormReadOnly.value || saving.value) return;
  coverUploadController?.abort();
  const controller = new AbortController();
  coverUploadController = controller;
  const seq = ++coverUploadSeq;
  const scope = loadRequestSeq;
  coverUploading.value = true;
  coverUploadPercent.value = 0;
  try {
    const res = await uploadProductCover(options.file as File, {
      signal: controller.signal,
      onProgress: percent => {
        if (seq !== coverUploadSeq || scope !== loadRequestSeq || controller.signal.aborted) {
          return;
        }
        coverUploadPercent.value = percent;
      },
    });
    if (seq !== coverUploadSeq || scope !== loadRequestSeq || controller.signal.aborted) {
      return;
    }
    draft.value.cover_attach_id = res.attach_id;
    coverPreviewUrl.value = res.cover_url;
    showSuccessMessage(t('commerce.product.coverUploaded'));
  } catch (err) {
    if (
      seq !== coverUploadSeq ||
      scope !== loadRequestSeq ||
      isAbortError(err, controller.signal)
    ) {
      return;
    }
    showErrorMessage(err instanceof Error ? err.message : t('commerce.product.coverUploadFailed'));
  } finally {
    if (coverUploadController === controller) {
      coverUploadController = null;
    }
    if (seq === coverUploadSeq) {
      coverUploading.value = false;
      coverUploadPercent.value = 0;
    }
  }
};

const clearCover = () => {
  abortMainCoverUpload();
  draft.value.cover_attach_id = '';
  coverPreviewUrl.value = '';
};

const handleSkuCoverUpload = async (index: number, options: UploadRequestOptions) => {
  const target = draft.value.skus[index];
  if (!target || isFormReadOnly.value || saving.value) return;
  const localKey = target.local_key;
  skuCoverControllers.get(localKey)?.abort();
  const controller = new AbortController();
  skuCoverControllers.set(localKey, controller);
  const seq = (skuCoverUploadSeqByKey.get(localKey) ?? 0) + 1;
  skuCoverUploadSeqByKey.set(localKey, seq);
  const scope = loadRequestSeq;
  skuCoverUploading[localKey] = true;
  skuCoverProgress[localKey] = 0;
  try {
    const res = await uploadProductCover(options.file as File, {
      signal: controller.signal,
      onProgress: percent => {
        if (
          skuCoverUploadSeqByKey.get(localKey) !== seq ||
          scope !== loadRequestSeq ||
          controller.signal.aborted
        ) {
          return;
        }
        skuCoverProgress[localKey] = percent;
      },
    });
    if (
      skuCoverUploadSeqByKey.get(localKey) !== seq ||
      scope !== loadRequestSeq ||
      controller.signal.aborted
    ) {
      return;
    }
    const current = draft.value.skus.find(item => item.local_key === localKey);
    if (!current) return;
    current.cover_attach_id = res.attach_id;
    current.cover_url = res.cover_url;
    showSuccessMessage(t('commerce.product.skuCoverUploaded'));
  } catch (err) {
    if (
      skuCoverUploadSeqByKey.get(localKey) !== seq ||
      scope !== loadRequestSeq ||
      isAbortError(err, controller.signal)
    ) {
      return;
    }
    showErrorMessage(err instanceof Error ? err.message : t('commerce.product.coverUploadFailed'));
  } finally {
    if (skuCoverControllers.get(localKey) === controller) {
      skuCoverControllers.delete(localKey);
    }
    if (skuCoverUploadSeqByKey.get(localKey) === seq) {
      skuCoverUploading[localKey] = false;
      delete skuCoverProgress[localKey];
    }
  }
};

const handleClearSkuCover = (index: number) => {
  const target = draft.value.skus[index];
  if (!target || isFormReadOnly.value || saving.value) return;
  abortSkuCoverUpload(target.local_key);
  target.cover_attach_id = '';
  target.cover_url = '';
  showSuccessMessage(t('commerce.product.skuCoverCleared'));
};

const selectDeliveryType = (type: 'CARD' | 'FILE' | 'SERVICE') => {
  if (isEdit.value || isFormReadOnly.value) return;
  if (draft.value.delivery_type === type) return;
  draft.value.delivery_type = type;
  if (type !== 'CARD') {
    draft.value.usage_button_text = '';
    draft.value.redeem_url = '';
    draft.value.card_format = { mode: 'plain', delimiter: '', fields: [] };
  }
  clearAllVersionStates();
  draft.value.skus = draft.value.skus.map(sku => ({
    ...sku,
    initial_cards_text: '',
    provider_code: '',
    entitlement_version_id: '',
    selected_version: undefined,
    attach_id: '',
    original_asset_id: '',
    original_file_name: '',
    file_name: '',
    usage_button_text: '',
    redeem_url: '',
    usage_guide_mode: 'inherit',
    usage_guide: '',
    notice_mode: 'inherit',
    exchange_notice: '',
    card_format_mode: 'inherit',
    card_format: { mode: 'plain', delimiter: '', fields: [] },
  }));
  if (type === 'SERVICE') {
    void loadProviders(undefined);
  } else if (type === 'FILE' && props.canBind) {
    void searchAttachments('');
  }
};

const nextSkuSort = () =>
  draft.value.skus.reduce((max, item) => Math.max(max, item.sort ?? 0), -1) + 1;

const addSku = () => {
  if (isFormReadOnly.value || saving.value) return;
  if (draft.value.skus.length >= 100) {
    showWarningMessage(t('commerce.product.skuLimitReached'));
    return;
  }
  multiSkuEnabled.value = true;
  const inheritedProvider =
    draft.value.delivery_type === 'SERVICE' ? draft.value.skus[0]?.provider_code || '' : '';
  const created = blankSkuDraft({
    name: '',
    sort: nextSkuSort(),
    status: 1,
    provider_code: inheritedProvider,
  });
  draft.value.skus = [...draft.value.skus, created];
  if (inheritedProvider) {
    void loadSkuVersionPage(draft.value.skus.length - 1, 1);
  }
};

const handleToggleMultiSku = (enabled: boolean) => {
  if (isFormReadOnly.value || saving.value) return;
  if (enabled) {
    multiSkuEnabled.value = true;
    if (draft.value.skus.length === 1) {
      addSku();
    }
    return;
  }
  if (draft.value.skus.length > 1) {
    showWarningMessage(
      t('commerce.product.multiSkuCollapseBlocked', { count: draft.value.skus.length })
    );
    multiSkuEnabled.value = true;
    return;
  }
  multiSkuEnabled.value = false;
};

const removeSkuAt = (index: number) => {
  if (isFormReadOnly.value || saving.value) return;
  if (draft.value.skus.length <= 1) {
    showWarningMessage(t('commerce.product.skuMustKeepOne'));
    return;
  }
  const target = draft.value.skus[index];
  if (!target) return;
  if (target.id) {
    if (!props.canDelete) return;
    if (!removedSkus.value.some(item => item.id === target.id)) {
      removedSkus.value = [
        ...removedSkus.value,
        { id: target.id, lock_version: target.lock_version },
      ];
    }
  }
  abortSkuCoverUpload(target.local_key);
  delete skuVersionStates[target.local_key];
  delete skuFileUploading[target.local_key];
  delete skuCoverUploading[target.local_key];
  delete skuCoverProgress[target.local_key];
  versionSeqByKey.delete(target.local_key);
  skuCoverUploadSeqByKey.delete(target.local_key);
  draft.value.skus = draft.value.skus.filter((_, idx) => idx !== index);
};

const addHighlight = (raw: string) => {
  if (isFormReadOnly.value) return;
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return;
  if (Array.from(trimmed).length > 16) {
    showWarningMessage(t('commerce.product.highlightsLenError'));
    return;
  }
  if (draft.value.highlights.includes(trimmed)) {
    return;
  }
  if (draft.value.highlights.length >= 6) {
    showWarningMessage(t('commerce.product.highlightsMaxError'));
    return;
  }
  draft.value.highlights = [...draft.value.highlights, trimmed];
};

const removeHighlight = (index: number) => {
  if (isFormReadOnly.value) return;
  draft.value.highlights = draft.value.highlights.filter((_, idx) => idx !== index);
};

const applyUsageTemplate = () => {
  if (isFormReadOnly.value) return;
  if (draft.value.delivery_type === 'CARD') {
    draft.value.usage_guide = t('commerce.product.usageGuideCardTemplate');
  } else if (draft.value.delivery_type === 'SERVICE') {
    draft.value.usage_guide = t('commerce.product.usageGuideServiceTemplate');
  } else {
    draft.value.usage_guide = t('commerce.product.usageGuideFileTemplate');
  }
};

const primarySku = computed(() => draft.value.skus[0]);
const primaryInitialCardsCount = computed(() =>
  props.canImport && primarySku.value
    ? parseCardLines(primarySku.value.initial_cards_text).unique.length
    : 0
);

const previewSkus = computed(() =>
  draft.value.skus.map(sku => ({
    key: sku.local_key,
    name: sku.name.trim() || t('commerce.product.defaultSkuNamePlaceholder'),
    pointsPrice: sku.points_price,
    status: sku.status,
    existingStock: sku.available_stock,
    initialCardsCount: props.canImport ? parseCardLines(sku.initial_cards_text).unique.length : 0,
    entitlementVersion: sku.selected_version,
    providerCode: sku.provider_code,
    fileName: sku.file_name,
    usageButtonText: sku.usage_button_text,
    redeemUrl: sku.redeem_url,
    usageGuideMode: sku.usage_guide_mode,
    usageGuide: sku.usage_guide,
    noticeMode: sku.notice_mode,
    exchangeNotice: sku.exchange_notice,
    cardFormatMode: sku.card_format_mode,
    cardFormat: sku.card_format,
  }))
);

const readiness = computed(() =>
  evaluateWorkbenchReadiness({
    name: draft.value.name,
    category_id: draft.value.category_id,
    delivery_type: draft.value.delivery_type,
    skus: draft.value.skus.map(sku => ({
      name: sku.name,
      points_price: sku.points_price,
      status: sku.status,
      available_stock: sku.available_stock,
      initialCardsCount: props.canImport ? parseCardLines(sku.initial_cards_text).unique.length : 0,
      provider_code: sku.provider_code,
      entitlement_version_id: sku.entitlement_version_id,
      provider_sales_enabled: providers.value?.find(p => p.code === sku.provider_code)
        ?.sales_enabled,
      attach_id: sku.attach_id,
      product_asset_id: sku.original_asset_id,
    })),
  })
);

const nameRules = computed(() => [
  { required: true, whitespace: true, message: t('commerce.product.nameRequired') },
]);
const categoryRules = computed(() => [
  { required: true, message: t('commerce.product.categoryRequired') },
]);
const codeRules = computed(() => [
  {
    validator: (_rule: object, value: string) => !value || /^[A-Za-z0-9_-]{1,64}$/.test(value),
    message: t('commerce.product.codePattern'),
  },
]);
const redeemUrlRules = computed(() => [
  {
    validator: (_rule: object, value: string) =>
      draft.value.delivery_type !== 'CARD' || validateCardRedeemUrl(value),
    message: t('commerce.product.redeemUrlInvalid'),
  },
]);

let anchorObserver: IntersectionObserver | null = null;
const stopAnchorObserver = () => {
  anchorObserver?.disconnect();
  anchorObserver = null;
};

const startAnchorObserver = () => {
  stopAnchorObserver();
  if (typeof IntersectionObserver === 'undefined') return;
  const targets: Array<[HTMLElement | undefined, 'basic' | 'skus' | 'display']> = [
    [basicSectionRef.value, 'basic'],
    [skusSectionRef.value, 'skus'],
    [displaySectionRef.value, 'display'],
  ];
  const ratios: Record<'basic' | 'skus' | 'display', number> = {
    basic: 0,
    skus: 0,
    display: 0,
  };
  anchorObserver = new IntersectionObserver(
    entries => {
      for (const entry of entries) {
        const match = targets.find(([el]) => el === entry.target);
        if (match) {
          ratios[match[1]] = entry.isIntersecting ? entry.intersectionRatio : 0;
        }
      }
      const best = (['basic', 'skus', 'display'] as const).reduce(
        (acc, key) => (ratios[key] > ratios[acc] ? key : acc),
        'basic' as const
      );
      if (ratios[best] > 0) {
        activeAnchor.value = best;
      }
    },
    { threshold: [0.15, 0.4, 0.7] }
  );
  for (const [el] of targets) {
    if (el) anchorObserver.observe(el);
  }
};

onBeforeUnmount(() => {
  stopAnchorObserver();
  abortAllCoverUploads();
});

const scrollToSection = (section: 'basic' | 'skus' | 'display') => {
  activeAnchor.value = section;
  if (section === 'display' && !advancedOpen.value.includes('advanced')) {
    advancedOpen.value = ['advanced'];
  }
  const target =
    section === 'basic'
      ? basicSectionRef.value
      : section === 'skus'
      ? skusSectionRef.value
      : displaySectionRef.value;
  target?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
};

let policyRequestSeq = 0;

const resetPlatformPolicy = () => {
  policyRequestSeq += 1;
  platformDefaultNotice.value = '';
  stockDisplayMode.value = DEFAULT_STOCK_DISPLAY_MODE;
  lowStockThreshold.value = DEFAULT_LOW_STOCK_THRESHOLD;
};

const resetDraft = () => {
  stopAnchorObserver();
  resetPlatformPolicy();
  abortAllCoverUploads();
  draft.value = blankDraft();
  multiSkuEnabled.value = false;
  removedSkus.value = [];
  coverPreviewUrl.value = '';
  currentStatus.value = 1;
  advancedOpen.value = [];
  highlightInput.value = '';
  activeAnchor.value = 'basic';
  conflict.value = false;
  loadFailed.value = false;
  clearAllVersionStates();
  for (const key of Object.keys(skuFileUploading)) {
    delete skuFileUploading[key];
  }
  markClean();
};

const loadPlatformPolicy = async () => {
  const seq = ++policyRequestSeq;
  const tenantAtStart = user.tenantId;
  if (!canViewSettings.value && !canViewShop.value) {
    platformDefaultNotice.value = '';
    stockDisplayMode.value = DEFAULT_STOCK_DISPLAY_MODE;
    lowStockThreshold.value = DEFAULT_LOW_STOCK_THRESHOLD;
    return;
  }
  try {
    const res = canViewSettings.value ? await getShopPolicy() : await getBuyerShopPolicy();
    if (seq !== policyRequestSeq || user.tenantId !== tenantAtStart) return;
    platformDefaultNotice.value = res?.default_exchange_notice?.trim()
      ? res.default_exchange_notice
      : res?.effective_exchange_notice ?? '';
    stockDisplayMode.value = normalizeStockDisplayMode(res?.stock_display_mode);
    lowStockThreshold.value = normalizeLowStockThreshold(res?.low_stock_threshold);
  } catch {
    if (seq !== policyRequestSeq || user.tenantId !== tenantAtStart) return;
    platformDefaultNotice.value = '';
    stockDisplayMode.value = DEFAULT_STOCK_DISPLAY_MODE;
    lowStockThreshold.value = DEFAULT_LOW_STOCK_THRESHOLD;
  }
};

const scrollToFocusedSku = () => {
  if (!props.focusSkuId || typeof document === 'undefined') return;
  try {
    const escapedId =
      typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(props.focusSkuId)
        : props.focusSkuId.replace(/["\\]/g, '\\$&');
    const focusedEl = skusSectionRef.value?.querySelector<HTMLElement>(
      `[data-sku-id="${escapedId}"]`
    );
    focusedEl?.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
  } catch {
    /* DOM 定位异常不影响编辑数据与草稿状态 */
  }
};

const loadEditorData = async () => {
  const seq = ++loadRequestSeq;
  resetDraft();
  void loadPlatformPolicy();
  const id = props.productId?.trim();
  if (!id) {
    await nextTick();
    if (seq !== loadRequestSeq) return;
    formRef.value?.clearValidate();
    if (props.initialAction === 'add-sku' && !isFormReadOnly.value) {
      handleToggleMultiSku(true);
    }
    markClean();
    startAnchorObserver();
    if (props.initialFocus === 'skus' || props.initialAction === 'add-sku' || props.focusSkuId) {
      scrollToSection('skus');
      scrollToFocusedSku();
    }
    return;
  }
  loading.value = true;
  loadFailed.value = false;
  try {
    const detail = await getProduct(id);
    if (seq !== loadRequestSeq) return;
    const product = detail.product;
    const mappedSkus: SkuEditorDraft[] =
      detail.skus && detail.skus.length > 0
        ? detail.skus.map(sku => ({
            local_key: sku.id || createSkuLocalKey(),
            id: sku.id,
            lock_version: sku.lock_version,
            code: sku.code ?? '',
            name: sku.name ?? '',
            points_price: sku.points_price ?? '',
            status: sku.status ?? 1,
            sort: sku.sort ?? 0,
            available_stock: sku.available_stock ?? '',
            initial_cards_text: '',
            provider_code: sku.provider_code ?? '',
            entitlement_version_id: sku.entitlement_version?.version_id ?? '',
            selected_version: sku.entitlement_version,
            attach_id: '',
            original_asset_id: sku.product_asset_id ?? '',
            original_file_name: sku.product_asset_name ?? '',
            file_name: sku.product_asset_name ?? '',
            usage_button_text: sku.usage_button_text ?? '',
            redeem_url: sku.redeem_url ?? '',
            usage_guide_mode: sku.usage_guide_mode ?? 'inherit',
            usage_guide: sku.usage_guide ?? '',
            notice_mode: sku.notice_mode ?? 'inherit',
            exchange_notice: sku.exchange_notice ?? '',
            card_format_mode: sku.card_format_mode ?? 'inherit',
            card_format: normalizeCardFormat(sku.card_format),
            cover_attach_id: sku.cover_attach_id ?? '',
            cover_url: sku.cover_url ?? '',
          }))
        : [blankSkuDraft({ points_price: product.min_points_price ?? '' })];

    draft.value = {
      id: product.id,
      lock_version: product.lock_version,
      category_id: product.category_id,
      code: product.code,
      name: product.name,
      delivery_type: product.delivery_type,
      description: product.description ?? '',
      cover_attach_id: product.cover_attach_id ?? '',
      sort: product.sort ?? 0,
      highlights: [...(product.highlights ?? [])],
      notice_mode: product.notice_mode ?? 'default',
      exchange_notice: product.exchange_notice ?? '',
      usage_button_text: product.usage_button_text ?? '',
      redeem_url: product.redeem_url ?? '',
      usage_guide: product.usage_guide ?? '',
      refundable: Boolean(product.refundable),
      card_format: normalizeCardFormat(product.card_format),
      skus: mappedSkus,
    };
    coverPreviewUrl.value = product.cover_url ?? '';
    currentStatus.value = product.status;
    multiSkuEnabled.value = mappedSkus.length > 1;

    if (props.initialAction === 'add-sku' && !isFormReadOnly.value) {
      addSku();
    }

    if (product.delivery_type === 'SERVICE') {
      void loadProviders(undefined);
      draft.value.skus.forEach((sku, idx) => {
        if (sku.provider_code) {
          void loadSkuVersionPage(idx, 1);
        }
      });
    } else if (product.delivery_type === 'FILE' && props.canBind) {
      void searchAttachments('');
    }
    await nextTick();
    if (seq !== loadRequestSeq) return;
    formRef.value?.clearValidate();
    markClean();
    startAnchorObserver();
    if (props.initialFocus === 'skus' || props.initialAction === 'add-sku' || props.focusSkuId) {
      scrollToSection('skus');
      scrollToFocusedSku();
    }
  } catch {
    if (seq !== loadRequestSeq) return;
    loadFailed.value = true;
  } finally {
    if (seq === loadRequestSeq) {
      loading.value = false;
    }
  }
};

watch(
  () => [props.modelValue, props.productId] as const,
  ([open]) => {
    if (open) {
      void loadEditorData();
    } else {
      loadRequestSeq += 1;
      resetDraft();
    }
  },
  { immediate: true }
);

const cardFormatErrorMessage = (reason?: CardFormatValidationReason): string => {
  switch (reason) {
    case 'INVALID_DELIMITER':
      return t('commerce.cardFormat.errInvalidDelimiter');
    case 'INVALID_FIELD_COUNT':
      return t('commerce.cardFormat.errInvalidFieldCount');
    case 'EMPTY_FIELD_LABEL':
      return t('commerce.cardFormat.errEmptyFieldLabel');
    case 'FIELD_LABEL_TOO_LONG':
      return t('commerce.cardFormat.errFieldLabelTooLong');
    case 'DUPLICATE_FIELD_LABEL':
      return t('commerce.cardFormat.errDuplicateFieldLabel');
    case 'NO_REQUIRED_FIELD':
      return t('commerce.cardFormat.errNoRequiredField');
    default:
      return t('commerce.inventory.errInvalid');
  }
};

const validateDraftBeforeSubmit = (publish: boolean): boolean => {
  if (!draft.value.name.trim()) {
    showWarningMessage(t('commerce.product.nameRequired'));
    return false;
  }
  if (!draft.value.category_id) {
    showWarningMessage(t('commerce.product.categoryRequired'));
    return false;
  }
  if (draft.value.code.trim() && !/^[A-Za-z0-9_-]{1,64}$/.test(draft.value.code.trim())) {
    advancedOpen.value = ['advanced'];
    showWarningMessage(t('commerce.product.codePattern'));
    return false;
  }
  if (draft.value.delivery_type === 'CARD') {
    if (!validateCardRedeemUrl(draft.value.redeem_url)) {
      advancedOpen.value = ['advanced'];
      showWarningMessage(t('commerce.product.redeemUrlInvalid'));
      return false;
    }
    const formatValidation = validateCardFormat(draft.value.card_format);
    if (!formatValidation.valid) {
      advancedOpen.value = ['advanced'];
      showWarningMessage(cardFormatErrorMessage(formatValidation.reason));
      return false;
    }
  }
  if (draft.value.skus.length < 1) {
    showWarningMessage(t('commerce.product.skuMustKeepOne'));
    return false;
  }
  if (draft.value.skus.length > 100) {
    showWarningMessage(t('commerce.product.skuLimitReached'));
    return false;
  }
  const seenCodes = new Set<string>();
  for (const sku of draft.value.skus) {
    if (!sku.name.trim()) {
      showWarningMessage(t('commerce.product.nameRequired'));
      return false;
    }
    if (!positiveInt64(sku.points_price.trim())) {
      showWarningMessage(t('commerce.common.validPositiveInt'));
      return false;
    }
    const skuCode = sku.code.trim();
    if (skuCode) {
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(skuCode)) {
        showWarningMessage(t('commerce.product.codePattern'));
        return false;
      }
      if (seenCodes.has(skuCode)) {
        showWarningMessage(t('commerce.product.skuDuplicateCodeError', { code: skuCode }));
        return false;
      }
      seenCodes.add(skuCode);
    }
    if (draft.value.delivery_type === 'CARD') {
      if (!validateCardRedeemUrl(sku.redeem_url)) {
        showWarningMessage(t('commerce.product.redeemUrlInvalid'));
        return false;
      }
      if (sku.card_format_mode === 'custom') {
        const skuFormatCheck = validateCardFormat(sku.card_format);
        if (!skuFormatCheck.valid) {
          showWarningMessage(cardFormatErrorMessage(skuFormatCheck.reason));
          return false;
        }
      }
      if (props.canImport && parseCardLines(sku.initial_cards_text).unique.length > 5000) {
        showWarningMessage(t('commerce.inventory.manualLinesRangeError'));
        return false;
      }
    }
    if (draft.value.delivery_type === 'SERVICE') {
      const hasProvider = Boolean(sku.provider_code.trim());
      const hasVersion = Boolean(sku.entitlement_version_id.trim());
      if (hasProvider !== hasVersion) {
        showWarningMessage(
          hasProvider
            ? t('commerce.product.versionRequired')
            : t('commerce.product.providerRequired')
        );
        return false;
      }
      if (publish && sku.status === 1 && (!hasProvider || !hasVersion)) {
        showWarningMessage(t('commerce.product.versionRequired'));
        return false;
      }
    }
    if (draft.value.delivery_type === 'FILE') {
      const nextAttach = sku.attach_id.trim();
      if (nextAttach && !positiveInt64(nextAttach)) {
        showWarningMessage(t('commerce.product.validAttachId'));
        return false;
      }
      if (publish && sku.status === 1 && !nextAttach && !positiveInt64(sku.original_asset_id)) {
        showWarningMessage(t('commerce.product.fileRequired'));
        return false;
      }
    }
  }
  if (publish && !draft.value.skus.some(sku => sku.status === 1)) {
    showWarningMessage(t('commerce.product.readinessNoActiveSku'));
    return false;
  }
  return true;
};

const submitOneStop = async (publish: boolean) => {
  if (isFormReadOnly.value || saving.value || conflict.value || anyCoverUploading.value) return;
  if (publish && !props.canPublish) return;
  saveMode.value = publish ? 'publish' : 'draft';
  await nextTick();
  if (formRef.value) {
    const valid = await formRef.value.validate().catch(() => false);
    if (!valid) {
      const hasAdvancedFieldIssue =
        (draft.value.code.trim() && !/^[A-Za-z0-9_-]{1,64}$/.test(draft.value.code.trim())) ||
        (draft.value.delivery_type === 'CARD' && !validateCardRedeemUrl(draft.value.redeem_url));
      if (hasAdvancedFieldIssue && !advancedOpen.value.includes('advanced')) {
        advancedOpen.value = ['advanced'];
      }
      return;
    }
  }
  if (!validateDraftBeforeSubmit(publish)) return;

  saving.value = true;
  try {
    const isCard = draft.value.delivery_type === 'CARD';
    const isService = draft.value.delivery_type === 'SERVICE';
    const isFile = draft.value.delivery_type === 'FILE';

    const skusPayload: OneStopSkuInput[] = draft.value.skus.map(sku => {
      const item: OneStopSkuInput = {
        name: sku.name.trim(),
        points_price: sku.points_price.trim(),
        status: sku.status === 2 ? 2 : 1,
        sort: sku.sort ?? 0,
        cover_attach_id: (sku.cover_attach_id ?? '').trim(),
      };
      if (sku.id) {
        item.id = sku.id;
        item.lock_version = sku.lock_version;
        if (sku.code.trim()) {
          item.code = sku.code.trim();
        }
      } else if (sku.code.trim()) {
        item.code = sku.code.trim();
      }
      if (isCard) {
        if (props.canImport) {
          const cards = parseCardLines(sku.initial_cards_text).unique;
          if (cards.length > 0) {
            item.initial_cards = cards;
          }
        }
        item.usage_button_text = sku.usage_button_text.trim();
        item.redeem_url = sku.redeem_url.trim();
        item.usage_guide_mode = sku.usage_guide_mode;
        item.usage_guide = sku.usage_guide_mode === 'custom' ? sku.usage_guide.trim() : '';
        item.notice_mode = sku.notice_mode;
        item.exchange_notice =
          sku.notice_mode === 'inherit' ? '' : sku.exchange_notice.trim();
        item.card_format_mode = sku.card_format_mode;
        if (sku.card_format_mode === 'custom') {
          item.card_format = normalizeCardFormat(sku.card_format);
        }
      }
      if (isService && sku.provider_code.trim() && sku.entitlement_version_id.trim()) {
        item.provider_code = sku.provider_code.trim();
        item.entitlement_version_id = sku.entitlement_version_id.trim();
      }
      if (isFile && props.canBind) {
        const nextAttachId = sku.attach_id.trim();
        if (nextAttachId && (!sku.id || nextAttachId !== sku.original_asset_id)) {
          item.attach_id = nextAttachId;
        }
      }
      return item;
    });

    const payload: OneStopProductInput = {
      ...(draft.value.id ? { id: draft.value.id, lock_version: draft.value.lock_version } : {}),
      category_id: draft.value.category_id,
      ...(draft.value.code.trim() ? { code: draft.value.code.trim() } : {}),
      name: draft.value.name.trim(),
      delivery_type: draft.value.delivery_type,
      description: draft.value.description,
      cover_attach_id: draft.value.cover_attach_id,
      sort: draft.value.sort ?? 0,
      highlights: [...draft.value.highlights],
      notice_mode: draft.value.notice_mode,
      exchange_notice:
        draft.value.notice_mode === 'default' ? '' : draft.value.exchange_notice.trim(),
      usage_button_text: isCard ? draft.value.usage_button_text.trim() : '',
      redeem_url: isCard ? draft.value.redeem_url.trim() : '',
      usage_guide: draft.value.usage_guide.trim(),
      refundable: Boolean(draft.value.refundable),
      ...(isCard ? { card_format: normalizeCardFormat(draft.value.card_format) } : {}),
      skus: skusPayload,
      ...(draft.value.id && removedSkus.value.length > 0
        ? {
            removed_skus: removedSkus.value.map(item => ({
              id: item.id,
              lock_version: item.lock_version,
            })),
          }
        : {}),
      publish,
    };

    await saveProductOneStop(payload);
    markClean();
    showSuccessMessage(t('commerce.product.saved'));
    emit('update:modelValue', false);
    emit('saved');
  } catch (error) {
    if (versionConflict(error)) {
      conflict.value = true;
    } else {
      showErrorMessage(
        error instanceof BladeBusinessError ? error.message : t('commerce.product.saveUnconfirmed')
      );
    }
  } finally {
    saving.value = false;
  }
};

defineExpose({
  draft,
  multiSkuEnabled,
  removedSkus,
  currentStatus,
  isEdit,
  isFormReadOnly,
  loading,
  loadFailed,
  saving,
  saveMode,
  conflict,
  activeAnchor,
  coverUploading,
  coverUploadPercent,
  skuCoverUploading,
  skuCoverProgress,
  providers,
  providerLoading,
  providerFailed,
  skuVersionStates,
  attachOptions,
  attachLoading,
  readiness,
  previewSkus,
  stockDisplayMode,
  lowStockThreshold,
  formRef,
  loadEditorData,
  loadPlatformPolicy,
  loadProviders,
  loadSkuVersionPage,
  changeSkuProvider,
  chooseSkuVersion,
  searchAttachments,
  handleSelectAttachmentForSku,
  handleCoverUpload,
  clearCover,
  handleSkuCoverUpload,
  handleClearSkuCover,
  addSku,
  removeSkuAt,
  handleToggleMultiSku,
  selectDeliveryType,
  scrollToSection,
  submitOneStop,
  resetDraft,
});
</script>

<style scoped>
.workbench-anchors {
  position: sticky;
  top: 0;
  z-index: 4;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
  padding: var(--saber-space-2) var(--saber-space-3);
  margin-bottom: var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
}

.workbench-anchors__label {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
}

.workbench-anchors__buttons {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.workbench-anchors__buttons .el-button + .el-button {
  margin-left: 0;
}

.onestop-layout {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr);
  gap: var(--saber-space-5);
  align-items: start;
}

.onestop-form {
  display: grid;
  gap: var(--saber-space-4);
  min-width: 0;
}

.workbench-section + .workbench-section {
  margin-top: var(--saber-space-2);
  padding-top: var(--saber-space-5);
  border-top: 1px solid var(--saber-border);
}

.sku-section-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.sku-section-head__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-md);
  font-weight: 600;
}

.sku-section-head__controls,
.sku-section-head__switch {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-2);
}

.sku-section-head__switch-label {
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
  color: var(--saber-text-secondary);
}

.form-field--full {
  grid-column: 1 / -1;
}

.refundable-switch-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.delivery-picker {
  display: grid;
  gap: var(--saber-space-2);
}

.delivery-picker__label {
  font-size: var(--saber-font-size-sm);
  font-weight: 500;
  color: var(--saber-text-primary);
}

.delivery-picker__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--saber-space-2);
}

.delivery-card {
  display: grid;
  gap: var(--saber-space-1);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
  color: var(--saber-text-primary);
  text-align: left;
  cursor: pointer;
  transition: border-color var(--saber-motion-fast) ease,
    background-color var(--saber-motion-fast) ease;
}

.delivery-card:hover:not(:disabled) {
  border-color: var(--el-color-primary-light-5);
}

.delivery-card--active {
  border-color: var(--el-color-primary);
  background: var(--saber-accent-soft);
}

.delivery-card--disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.delivery-card__head {
  display: flex;
  align-items: center;
  gap: var(--saber-space-1);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
}

.delivery-card--active .delivery-card__head {
  color: var(--saber-accent-text);
}

.delivery-card__desc {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
}

.advanced-collapse {
  border-radius: var(--saber-radius-surface);
}

.advanced-collapse__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  width: 100%;
  min-width: 0;
  padding-right: var(--saber-space-2);
}

.advanced-collapse__title {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-md);
  font-weight: 600;
  white-space: nowrap;
}

.advanced-collapse__badges {
  display: flex;
  align-items: center;
  gap: var(--saber-space-1);
  min-width: 0;
  overflow: hidden;
}

.advanced-collapse__hint {
  margin: 0 0 var(--saber-space-3);
}

.advanced-groups {
  display: grid;
  gap: var(--saber-space-4);
}

.advanced-group {
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
}

.highlights-editor {
  display: grid;
  gap: var(--saber-space-2);
  width: 100%;
}

.highlights-editor__input-row {
  display: flex;
  gap: var(--saber-space-2);
}

.highlights-editor__quick,
.highlights-editor__tags {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-1);
}

.highlights-editor__quick .el-button + .el-button {
  margin-left: 0;
}

.label-with-action {
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.notice-editor {
  display: grid;
  gap: var(--saber-space-3);
  width: 100%;
}

.notice-default-box {
  display: grid;
  gap: var(--saber-space-1);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface);
}

.notice-default-box__label {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
}

.notice-default-box__content {
  margin: 0;
  font-family: inherit;
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
  white-space: pre-wrap;
  line-height: var(--saber-line-height-normal);
}

.notice-custom-box {
  display: grid;
  gap: var(--saber-space-1);
}

.cover-uploader {
  display: grid;
  gap: var(--saber-space-2);
}

.cover-uploader__label {
  font-size: var(--saber-font-size-sm);
  font-weight: 500;
  color: var(--saber-text-primary);
}

.cover-uploader__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-3);
}

.cover-uploader__controls {
  display: grid;
  gap: var(--saber-space-1);
  flex: 1 1 200px;
}

.cover-uploader__buttons {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.cover-uploader__buttons .el-button + .el-button {
  margin-left: 0;
}

.cover-uploader__progress {
  width: 100%;
  max-width: 240px;
}

.url-input-row {
  display: flex;
  width: 100%;
  gap: var(--saber-space-2);
}

.url-input-row .el-button {
  flex-shrink: 0;
  text-decoration: none;
}

.field-hint {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
  line-height: var(--saber-line-height-normal);
}

@media (max-width: 1024px) {
  .onestop-layout {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (max-width: 640px) {
  .delivery-picker__grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .advanced-collapse__badges {
    display: none;
  }
}
</style>
