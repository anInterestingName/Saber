<template>
  <div class="product-workbench">
    <!-- 顶部粘性工作台动作栏 -->
    <div class="workbench-topbar-shell">
      <header class="workbench-topbar">
        <div class="workbench-topbar__left">
          <el-button plain :icon="ArrowLeft" :disabled="saving" @click="handleRequestBack">
            {{ t('commerce.product.workbenchBackToList') }}
          </el-button>
          <span class="workbench-topbar__divider" aria-hidden="true" />
          <h2 class="workbench-topbar__title" :title="liveHeaderTitle">
            {{ liveHeaderTitle }}
          </h2>
          <status-tag
            :type="currentStatus === 2 ? 'success' : currentStatus === 3 ? 'warning' : 'neutral'"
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
          <status-tag
            v-if="editorDirty"
            tone="warning"
            :label="t('commerce.product.workbenchUnsavedBadge')"
          />
        </div>

        <div class="workbench-topbar__actions">
          <el-button
            plain
            :icon="View"
            :disabled="loading || loadFailed"
            @click="openPreviewModal"
          >
            {{ t('commerce.product.workbenchPreviewModalBtn') }}
          </el-button>
          <el-button
            v-if="canEdit && (currentStatus === 1 || canPublish)"
            :disabled="saving || conflict || loading || loadFailed || anyCoverUploading"
            :loading="saving && saveMode === 'draft'"
            @click="submitOneStop(false)"
          >
            {{ t('commerce.product.saveDraftBtn') }}
          </el-button>
          <el-button
            v-if="canEdit && canPublish"
            type="primary"
            :disabled="saving || conflict || loading || loadFailed || anyCoverUploading"
            :loading="saving && saveMode === 'publish'"
            @click="submitOneStop(true)"
          >
            {{
              isEdit && currentStatus === 2
                ? t('commerce.product.saveAndKeepPublishedBtn')
                : t('commerce.product.saveAndPublishBtn')
            }}
          </el-button>
        </div>
      </header>
    </div>

    <div v-if="conflict" class="workbench-conflict-bar">
      <inline-hint
        tone="danger"
        compact
        :text="t('commerce.product.conflictAlert')"
        :action-text="t('commerce.product.reloadLatest')"
        :action-loading="loading"
        :action-disabled="saving"
        @action="loadEditorData"
      />
    </div>

    <!-- 加载态 -->
    <section v-if="loading" class="workbench-state-card">
      <el-skeleton :rows="8" animated />
    </section>

    <!-- 加载失败态（不渲染脏表单） -->
    <section v-else-if="loadFailed" class="workbench-state-card">
      <el-result
        icon="error"
        :title="loadNotFound ? t('commerce.product.workbenchNotFound') : t('common.loadFailed')"
        :sub-title="t('commerce.product.workbenchLoadFailed')"
      >
        <template #extra>
          <div class="workbench-state-card__actions">
            <el-button type="primary" @click="loadEditorData">
              {{ t('commerce.product.workbenchRetryLoad') }}
            </el-button>
            <el-button plain @click="emit('back')">
              {{ t('commerce.product.workbenchBackToList') }}
            </el-button>
          </div>
        </template>
      </el-result>
    </section>

    <!-- 双栏工作台主体（左 ~68% 编辑区 + 右 ~32% 吸顶预览与发售配置栏） -->
    <el-form
      v-else
      ref="formRef"
      :model="draft"
      label-position="top"
      :disabled="saving || isFormReadOnly"
      class="workbench-form"
    >
      <div class="workbench-grid">
        <!-- 左侧 ~68%：三张结构化编辑卡片 -->
        <div class="workbench-main">
          <!-- 卡片 1：基础信息与 4:3 默认主图上传盒 -->
          <section ref="basicSectionRef" class="workbench-card">
            <form-section
              :title="t('commerce.product.workbenchCardBasicTitle')"
              :description="t('commerce.product.workbenchCardBasicDesc')"
              :columns="1"
              :divided="false"
            >
              <div class="delivery-picker">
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

              <div class="basic-info-split">
                <!-- 4:3 商品默认主图上传盒 -->
                <div class="cover-box">
                  <div class="cover-box__label">{{ t('commerce.product.coverLabel') }}</div>
                  <div class="cover-box__stage">
                    <product-cover-thumb
                      :cover-url="coverPreviewUrl"
                      :delivery-type="draft.delivery_type"
                      :alt="draft.name || t('commerce.product.previewSampleName')"
                      size="fluid"
                      ratio="4/3"
                      show-fallback-label
                    >
                      <template #overlay>
                        <div v-if="coverUploading" class="cover-box__uploading">
                          <el-icon class="is-loading"><Loading /></el-icon>
                          <span class="saber-mono">
                            {{
                              coverUploadPercent > 0
                                ? t('commerce.product.coverUploadingPercent', {
                                    percent: coverUploadPercent,
                                  })
                                : t('commerce.product.coverUploading')
                            }}
                          </span>
                          <el-progress
                            class="cover-box__progress"
                            :percentage="coverUploadPercent"
                            :stroke-width="4"
                            :show-text="false"
                          />
                        </div>
                        <div v-else class="cover-box__footer-bar">
                          <span class="cover-box__status-text">
                            {{
                              safeCoverUrl
                                ? t('commerce.product.coverCustomBadge')
                                : t('commerce.product.coverUsingFallback')
                            }}
                          </span>
                          <div v-if="!isFormReadOnly" class="cover-box__actions">
                            <el-upload
                              :show-file-list="false"
                              :disabled="isFormReadOnly || saving || coverUploading"
                              accept=".png,.jpg,.jpeg,.webp"
                              :before-upload="handleCoverBeforeUpload"
                              :http-request="handleCoverUpload"
                            >
                              <el-button
                                size="small"
                                type="primary"
                                :loading="coverUploading"
                                :disabled="isFormReadOnly || saving"
                                :icon="Upload"
                              >
                                {{
                                  safeCoverUrl
                                    ? t('commerce.product.coverReplaceBtn')
                                    : t('commerce.product.coverUploadBtn')
                                }}
                              </el-button>
                            </el-upload>
                            <el-button
                              v-if="draft.cover_attach_id || safeCoverUrl"
                              size="small"
                              plain
                              :disabled="saving || coverUploading"
                              @click="clearCover"
                            >
                              {{ t('commerce.product.coverRemoveBtn') }}
                            </el-button>
                          </div>
                        </div>
                      </template>
                    </product-cover-thumb>
                  </div>
                  <div class="field-hint">{{ t('commerce.product.coverUploadHint') }}</div>
                </div>

                <!-- 名称与类目 -->
                <div class="basic-info-fields">
                  <el-form-item
                    :label="t('commerce.product.productName')"
                    prop="name"
                    :rules="nameRules"
                  >
                    <el-input v-model.trim="draft.name" maxlength="200" />
                  </el-form-item>

                  <el-form-item
                    :label="t('commerce.product.categoryLabel')"
                    prop="category_id"
                    :rules="categoryRules"
                  >
                    <el-tree-select
                      v-model="draft.category_id"
                      class="workbench-full-control"
                      :data="categoryOptions"
                      :placeholder="t('commerce.product.categoryRequired')"
                      check-strictly
                      filterable
                      default-expand-all
                      :render-after-expand="false"
                    />
                  </el-form-item>
                </div>
              </div>
            </form-section>
          </section>

          <!-- 卡片 2：规格与独立配图矩阵 -->
          <section ref="skusSectionRef" class="workbench-card">
            <form-section
              :description="t('commerce.product.workbenchCardSkuDesc')"
              :columns="1"
              :divided="false"
            >
              <template #title>
                <div class="sku-section-head">
                  <h3 class="sku-section-head__title">
                    {{ t('commerce.product.workbenchCardSkuTitle') }}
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
                ref="skuListRef"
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
                :active-preview-sku-key="activePreviewSku?.local_key"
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
                @focus-sku="selectPreviewSku"
              />
            </form-section>
          </section>

          <!-- 卡片 3：卖点、商品说明、使用指引、兑换须知及卡密商品级默认配置 -->
          <section ref="displaySectionRef" class="workbench-card">
            <product-editor-display-section
              :title="t('commerce.product.workbenchCardDisplayTitle')"
              :section-description="t('commerce.product.workbenchCardDisplayDesc')"
              :highlights="draft.highlights"
              :description="draft.description"
              :usage-guide="draft.usage_guide"
              :notice-mode="draft.notice_mode"
              :exchange-notice="draft.exchange_notice"
              :effective-default-notice="effectiveDefaultNotice"
              :quick-highlight-presets="quickHighlightPresets"
              :read-only="isFormReadOnly"
              :multi-sku-enabled="multiSkuEnabled"
              :delivery-type="draft.delivery_type"
              @update:description="val => (draft.description = val)"
              @update:usage-guide="val => (draft.usage_guide = val)"
              @update:notice-mode="val => (draft.notice_mode = val)"
              @update:exchange-notice="val => (draft.exchange_notice = val)"
              @add-highlight="addHighlight"
              @remove-highlight="removeHighlight"
              @apply-usage-template="applyUsageTemplate"
            />

            <div v-if="draft.delivery_type === 'CARD'" class="card-default-section">
              <form-section
                :title="t('commerce.product.advancedGroupCardTitle')"
                :description="t('commerce.product.advancedGroupCardHint')"
                :columns="2"
                :divided="true"
              >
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
                      :disabled="false"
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
            </div>
          </section>
        </div>

        <!-- 右侧 ~32% 吸顶栏：4:3 实时买家预览卡 + 发售配置与上架 checklist -->
        <aside class="workbench-aside">
          <!-- 右栏卡片 1：4:3 实时买家预览卡 -->
          <section class="workbench-card workbench-preview">
            <div class="workbench-preview__head">
              <h3 class="workbench-aside__title">
                {{ t('commerce.product.workbenchCardPreviewTitle') }}
              </h3>
              <status-tag variant="category" :label="previewCoverSourceTag.label" />
            </div>

            <!-- 多规格快速切换胶囊 -->
            <div v-if="draft.skus.length > 1" class="preview-sku-pills" role="tablist">
              <button
                v-for="sku in draft.skus"
                :key="sku.local_key"
                type="button"
                class="preview-sku-pill"
                :class="{
                  'is-active': sku.local_key === activePreviewSku?.local_key,
                  'is-disabled': sku.status === 2,
                }"
                @click="selectPreviewSku(sku.local_key)"
              >
                <span
                  v-if="hasSkuOwnCover(sku)"
                  class="preview-sku-pill__dot"
                  aria-hidden="true"
                />
                <span class="preview-sku-pill__name">
                  {{ sku.name.trim() || t('commerce.product.defaultSkuNamePlaceholder') }}
                </span>
              </button>
            </div>

            <!-- 4:3 买家货架实景卡片 -->
            <div class="preview-stage-card">
              <div class="preview-stage-card__media">
                <product-cover-thumb
                  :cover-url="previewEffectiveCoverUrl"
                  :delivery-type="draft.delivery_type"
                  :alt="previewDisplayTitle"
                  size="fluid"
                  ratio="4/3"
                  interactive
                  frameless
                  show-fallback-label
                >
                  <template #overlay>
                    <span class="preview-stage-card__badge preview-stage-card__badge--left">
                      {{ deliveryTypeMeta(draft.delivery_type).label }}
                    </span>
                    <span class="preview-stage-card__badge preview-stage-card__badge--right">
                      <el-tag
                        :type="previewShelfStatusTag.type"
                        size="small"
                        :effect="previewShelfStatusTag.type === 'danger' ? 'plain' : 'light'"
                      >
                        {{ previewShelfStatusTag.label }}
                      </el-tag>
                    </span>
                  </template>
                </product-cover-thumb>
              </div>

              <div class="preview-stage-card__body">
                <div class="preview-stage-card__category">{{ previewCategoryName }}</div>
                <h4 class="preview-stage-card__title">{{ previewDisplayTitle }}</h4>

                <div v-if="draft.highlights.length" class="preview-stage-card__highlights">
                  <span
                    v-for="(tag, idx) in draft.highlights.slice(0, 3)"
                    :key="`${tag}-${idx}`"
                    class="preview-stage-card__pill"
                  >
                    {{ tag }}
                  </span>
                </div>

                <div class="preview-stage-card__footer">
                  <strong class="preview-stage-card__price saber-mono">
                    {{ previewFormattedPrice }}
                  </strong>
                  <button
                    type="button"
                    class="preview-stage-card__cta"
                    @click="openPreviewModal"
                  >
                    {{ t('commerce.shop.redeemNow') }}
                  </button>
                </div>
              </div>
            </div>
          </section>

          <!-- 右栏卡片 2：发售配置与上架前自检 -->
          <section class="workbench-card workbench-publish">
            <h3 class="workbench-aside__title">
              {{ t('commerce.product.workbenchCardPublishTitle') }}
            </h3>

            <div class="workbench-publish__fields">
              <el-form-item :label="t('commerce.product.refundableLabel')" class="publish-item">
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
                </div>
                <div class="field-hint">{{ t('commerce.product.refundableHint') }}</div>
              </el-form-item>

              <el-form-item
                :label="t('commerce.product.productCode')"
                prop="code"
                :rules="codeRules"
                class="publish-item"
              >
                <el-input
                  v-model.trim="draft.code"
                  :disabled="isEdit"
                  maxlength="64"
                  class="saber-mono"
                  :placeholder="t('commerce.product.autoCodePlaceholder')"
                />
                <div class="field-hint">{{ t('commerce.product.autoCodeHint') }}</div>
              </el-form-item>

              <el-form-item :label="t('commerce.common.sort')" class="publish-item">
                <el-input-number
                  v-model="draft.sort"
                  class="workbench-full-control"
                  :precision="0"
                  :min="0"
                  :max="2147483647"
                />
              </el-form-item>
            </div>

            <div class="workbench-readiness">
              <div class="workbench-readiness__head">
                <span class="workbench-readiness__title">
                  {{ t('commerce.product.readinessTitle') }}
                </span>
              </div>
              <ul class="workbench-readiness__list">
                <li
                  v-for="item in readiness.items"
                  :key="item.key"
                  class="workbench-readiness__item"
                  :class="`is-${item.status}`"
                >
                  <el-icon class="workbench-readiness__icon">
                    <CircleCheckFilled v-if="item.status === 'pass'" />
                    <WarningFilled v-else-if="item.status === 'warn'" />
                    <CircleCloseFilled v-else />
                  </el-icon>
                  <span>{{ item.label }}</span>
                </li>
              </ul>
              <inline-hint
                v-if="readiness.readyToPublish"
                tone="success"
                compact
                :text="t('commerce.product.readinessFooterReady')"
              />
              <div v-else class="workbench-readiness__footer is-pending">
                {{ t('commerce.product.readinessFooterPending') }}
              </div>
            </div>
          </section>
        </aside>
      </div>
    </el-form>

    <!-- 买家端方案 A 弹窗实时预览 -->
    <product-preview-dialog
      v-model:visible="previewDialogVisible"
      v-model:sku-id="previewDialogSkuId"
      :loading="false"
      :failed="false"
      :detail="livePreviewDetail"
      :active-sku="livePreviewActiveSku"
      :category-paths="categoryTree.pathMap"
      :default-notice="effectiveDefaultNotice"
      :stock-display-mode="stockDisplayMode"
      :low-stock-threshold="lowStockThreshold"
      initial-view="modal"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import type { FormInstance, UploadRequestOptions } from 'element-plus';
import {
  ArrowLeft,
  CircleCheckFilled,
  CircleCloseFilled,
  Connection,
  Document,
  Loading,
  Ticket,
  Upload,
  View,
  WarningFilled,
} from '@element-plus/icons-vue';
import { BladeBusinessError } from '@/axios';
import type { Versioned } from '@/api/commerce/admin';
import {
  getCategories,
  getProduct,
  saveProductOneStop,
  uploadProductCover,
  type Category,
  type OneStopProductInput,
  type OneStopSkuInput,
  type Product,
  type Sku,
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
import FormSection from '@/components/form-section/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useFormDirty } from '@/composables/useFormDirty';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import { useUserStore } from '@/store/user';
import {
  confirmAction,
  showErrorMessage,
  showSuccessMessage,
  showWarningMessage,
} from '@/utils/feedback';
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
  deliveryTypeMeta,
  formatBalanceMoney,
  formatCardStockTagByPolicy,
  normalizeLowStockThreshold,
  normalizeStockDisplayMode,
  resolveSafeCoverUrl,
} from '../selfServicePresentation';
import CardFormatEditor from './card-format-editor.vue';
import ProductCoverThumb from './product-cover-thumb.vue';
import ProductEditorDisplaySection from './product-editor-display-section.vue';
import ProductPreviewDialog from './product-preview-dialog.vue';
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
    productId?: string;
    defaultCategoryId?: string;
    categories?: Category[];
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
    categories: () => [],
    canDelete: false,
    canBind: false,
    canImport: false,
    initialFocus: 'basic',
    initialAction: undefined,
    focusSkuId: '',
  }
);

const emit = defineEmits<{
  back: [];
  saved: [payload: { productId: string; isNew: boolean; publish: boolean }];
  'update:dirty': [dirty: boolean];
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
const currentStatus = ref(1);
const loading = ref(false);
const loadFailed = ref(false);
const loadNotFound = ref(false);
const saving = ref(false);
const saveMode = ref<'draft' | 'publish'>('draft');
const conflict = ref(false);
const platformDefaultNotice = ref('');
const stockDisplayMode = ref<StockDisplayMode>(DEFAULT_STOCK_DISPLAY_MODE);
const lowStockThreshold = ref<number>(DEFAULT_LOW_STOCK_THRESHOLD);
const previewSkuKey = ref('');
const previewDialogVisible = ref(false);
const previewDialogSkuId = ref('');
const fallbackCategories = ref<Category[]>([]);

const formRef = ref<FormInstance>();
const skuListRef = ref<InstanceType<typeof ProductSkuEditorList>>();
const basicSectionRef = ref<HTMLElement>();
const skusSectionRef = ref<HTMLElement>();
const displaySectionRef = ref<HTMLElement>();

const isEdit = computed(() => Boolean(draft.value.id));
const isFormReadOnly = computed(
  () => !props.canEdit || (isEdit.value && currentStatus.value !== 1 && !props.canPublish)
);
const editorDirty = computed(
  () =>
    !loading.value &&
    !loadFailed.value &&
    !isFormReadOnly.value &&
    (draftDirty.value || removedSkus.value.length > 0)
);
watch(editorDirty, value => emit('update:dirty', value), { immediate: true });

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

const effectiveCategories = computed(() =>
  props.categories.length > 0 ? props.categories : fallbackCategories.value
);
const categoryTree = computed(() => buildCategoryTree(effectiveCategories.value));
const categoryOptions = computed(() => toCategorySelectOptions(categoryTree.value.roots));
const selectedCategoryName = computed(
  () => categoryTree.value.pathMap.get(draft.value.category_id) ?? ''
);

const liveHeaderTitle = computed(
  () => draft.value.name.trim() || t('commerce.product.previewSampleName')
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
    // 失败时保留上传前原图，不清空 draft.cover_attach_id 与 coverPreviewUrl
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
    previewSkuKey.value = localKey;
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
  previewSkuKey.value = created.local_key;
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
  if (previewSkuKey.value === target.local_key) {
    previewSkuKey.value = draft.value.skus[0]?.local_key || '';
  }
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

// 右栏实时 4:3 买家预览计算
const selectPreviewSku = (localKey: string) => {
  if (!localKey) return;
  previewSkuKey.value = localKey;
};

const activePreviewSku = computed<SkuEditorDraft | undefined>(() => {
  const list = draft.value.skus;
  if (!list.length) return undefined;
  return (
    list.find(sku => sku.local_key === previewSkuKey.value) ??
    list.find(sku => sku.status === 1) ??
    list[0]
  );
});

const hasSkuOwnCover = (sku?: SkuEditorDraft): boolean =>
  Boolean(sku && ((sku.cover_attach_id ?? '').trim() || resolveSafeCoverUrl(sku.cover_url)));

const previewEffectiveCoverUrl = computed(() => {
  const skuCover = resolveSafeCoverUrl(activePreviewSku.value?.cover_url);
  if (skuCover) return skuCover;
  return safeCoverUrl.value || '';
});

const previewCoverSourceTag = computed<{
  label: string;
  type: 'primary' | 'info';
  effect: 'light' | 'plain';
}>(() => {
  if (hasSkuOwnCover(activePreviewSku.value)) {
    return {
      label: t('commerce.product.workbenchPreviewSourceOwn'),
      type: 'primary',
      effect: 'light',
    };
  }
  if (safeCoverUrl.value) {
    return {
      label: t('commerce.product.workbenchPreviewSourceInherit'),
      type: 'info',
      effect: 'plain',
    };
  }
  return {
    label: t('commerce.product.workbenchPreviewSourceFallback'),
    type: 'info',
    effect: 'plain',
  };
});

const previewCategoryName = computed(
  () => selectedCategoryName.value || t('commerce.product.previewCategoryFallback')
);

const previewDisplayTitle = computed(() => {
  const baseName = draft.value.name.trim() || t('commerce.product.previewSampleName');
  const skuName = activePreviewSku.value?.name.trim() || '';
  if (draft.value.skus.length > 1 && skuName) {
    return `${baseName} · ${skuName}`;
  }
  return baseName;
});

const previewFormattedPrice = computed(() =>
  formatBalanceMoney((activePreviewSku.value?.points_price ?? '').trim() || '0')
);

const parseNonNegativeBigInt = (raw?: string | number | null): bigint => {
  if (raw === null || raw === undefined) return 0n;
  const text = String(raw).trim();
  if (!/^-?\d+$/.test(text)) return 0n;
  try {
    const val = BigInt(text);
    return val > 0n ? val : 0n;
  } catch {
    return 0n;
  }
};

const previewShelfStatusTag = computed(() => {
  const sku = activePreviewSku.value;
  if (draft.value.delivery_type === 'CARD') {
    const existing = parseNonNegativeBigInt(sku?.available_stock);
    const incoming =
      props.canImport && sku ? BigInt(parseCardLines(sku.initial_cards_text).unique.length) : 0n;
    return formatCardStockTagByPolicy(
      existing + incoming,
      stockDisplayMode.value,
      lowStockThreshold.value
    );
  }
  if (draft.value.delivery_type === 'SERVICE') {
    return { label: t('commerce.shop.serviceConfiguredTag'), type: 'primary' as const };
  }
  return { label: t('commerce.shop.fileImmediateDownload'), type: 'info' as const };
});

// 构造供 product-preview-dialog（方案 A 弹窗预览）消费的实时草稿数据
const livePreviewDetail = computed<{ product: Product; skus: Sku[] }>(() => {
  const productIdValue = draft.value.id || 'draft-preview';
  const productCover = coverPreviewUrl.value || '';
  const skus: Sku[] = draft.value.skus.map(sku => {
    const skuKey = sku.id || sku.local_key;
    const skuOwnCover = resolveSafeCoverUrl(sku.cover_url);
    const effectiveCover = skuOwnCover || resolveSafeCoverUrl(productCover) || '';
    const existing = parseNonNegativeBigInt(sku.available_stock);
    const incoming = props.canImport
      ? BigInt(parseCardLines(sku.initial_cards_text).unique.length)
      : 0n;
    return {
      id: skuKey,
      lock_version: sku.lock_version || '0',
      product_id: productIdValue,
      code: sku.code || skuKey,
      name: sku.name.trim() || t('commerce.product.defaultSkuNamePlaceholder'),
      points_price: sku.points_price.trim() || '0',
      status: sku.status,
      sort: sku.sort ?? 0,
      sale_revision: '0',
      product_asset_id: sku.attach_id || sku.original_asset_id || '',
      product_asset_name: sku.file_name || sku.original_file_name || '',
      available_stock: (existing + incoming).toString(),
      provider_code: sku.provider_code,
      entitlement_version_id: sku.entitlement_version_id,
      entitlement_version: sku.selected_version,
      usage_button_text: sku.usage_button_text,
      redeem_url: sku.redeem_url,
      usage_guide_mode: sku.usage_guide_mode,
      usage_guide: sku.usage_guide,
      notice_mode: sku.notice_mode,
      exchange_notice: sku.exchange_notice,
      card_format_mode: sku.card_format_mode,
      card_format: sku.card_format,
      cover_attach_id: sku.cover_attach_id || '',
      cover_url: skuOwnCover,
      effective_cover_url: effectiveCover,
    };
  });

  const product: Product = {
    id: productIdValue,
    lock_version: draft.value.lock_version || '0',
    category_id: draft.value.category_id,
    code: draft.value.code || productIdValue,
    name: draft.value.name.trim() || t('commerce.product.previewSampleName'),
    delivery_type: draft.value.delivery_type,
    description: draft.value.description,
    cover_attach_id: draft.value.cover_attach_id,
    cover_url: productCover,
    sort: draft.value.sort ?? 0,
    status: currentStatus.value,
    highlights: [...draft.value.highlights],
    notice_mode: draft.value.notice_mode,
    exchange_notice: draft.value.exchange_notice,
    usage_button_text: draft.value.usage_button_text,
    redeem_url: draft.value.redeem_url,
    usage_guide: draft.value.usage_guide,
    refundable: Boolean(draft.value.refundable),
    card_format: draft.value.card_format,
    min_points_price: skus[0]?.points_price || '0',
    sku_count: skus.length,
  };
  return { product, skus };
});

const livePreviewActiveSku = computed<Sku | undefined>(() => {
  const list = livePreviewDetail.value.skus;
  return list.find(sku => sku.id === previewDialogSkuId.value) ?? list[0];
});

const openPreviewModal = () => {
  const active = activePreviewSku.value;
  previewDialogSkuId.value =
    (active ? active.id || active.local_key : '') || livePreviewDetail.value.skus[0]?.id || '';
  previewDialogVisible.value = true;
};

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

let policyRequestSeq = 0;

const resetPlatformPolicy = () => {
  policyRequestSeq += 1;
  platformDefaultNotice.value = '';
  stockDisplayMode.value = DEFAULT_STOCK_DISPLAY_MODE;
  lowStockThreshold.value = DEFAULT_LOW_STOCK_THRESHOLD;
};

const resetDraft = () => {
  resetPlatformPolicy();
  abortAllCoverUploads();
  draft.value = blankDraft();
  multiSkuEnabled.value = false;
  removedSkus.value = [];
  coverPreviewUrl.value = '';
  currentStatus.value = 1;
  conflict.value = false;
  loadFailed.value = false;
  loadNotFound.value = false;
  previewSkuKey.value = draft.value.skus[0]?.local_key || '';
  previewDialogVisible.value = false;
  clearAllVersionStates();
  for (const key of Object.keys(skuFileUploading)) {
    delete skuFileUploading[key];
  }
  markClean();
};

const ensureCategoriesLoaded = async () => {
  if (props.categories.length > 0 || fallbackCategories.value.length > 0) return;
  if (typeof getCategories !== 'function') return;
  try {
    const res = await getCategories();
    fallbackCategories.value = res?.records ?? [];
  } catch {
    /* 分类树由主目录同步注入，此处仅作直达 URL 刷新兜底 */
  }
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
  void ensureCategoriesLoaded();
  const id = props.productId?.trim();
  if (!id) {
    await nextTick();
    if (seq !== loadRequestSeq) return;
    formRef.value?.clearValidate();
    if (props.initialAction === 'add-sku' && !isFormReadOnly.value) {
      handleToggleMultiSku(true);
    }
    previewSkuKey.value = draft.value.skus[0]?.local_key || '';
    markClean();
    if (props.initialFocus === 'skus' || props.initialAction === 'add-sku') {
      skusSectionRef.value?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    }
    return;
  }

  loading.value = true;
  loadFailed.value = false;
  loadNotFound.value = false;
  try {
    const detail = await getProduct(id);
    if (seq !== loadRequestSeq) return;
    if (!detail?.product?.id) {
      loadNotFound.value = true;
      loadFailed.value = true;
      return;
    }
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

    const focusedSku = props.focusSkuId
      ? mappedSkus.find(item => item.id === props.focusSkuId)
      : undefined;
    previewSkuKey.value =
      focusedSku?.local_key ||
      mappedSkus.find(item => item.status === 1)?.local_key ||
      mappedSkus[0]?.local_key ||
      '';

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
    if (props.initialFocus === 'skus' || props.initialAction === 'add-sku' || props.focusSkuId) {
      skusSectionRef.value?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
      scrollToFocusedSku();
    }
  } catch (error) {
    if (seq !== loadRequestSeq) return;
    loadNotFound.value = error instanceof BladeBusinessError && error.code === 404;
    loadFailed.value = true;
  } finally {
    if (seq === loadRequestSeq) {
      loading.value = false;
    }
  }
};

watch(
  () => [props.productId, props.initialAction, props.focusSkuId] as const,
  () => {
    void loadEditorData();
  },
  { immediate: true }
);

watch(
  () => [user.tenantId, user.userInfo?.userId] as const,
  () => {
    fallbackCategories.value = [];
    void loadEditorData();
  }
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
    showWarningMessage(t('commerce.product.codePattern'));
    return false;
  }
  if (draft.value.delivery_type === 'CARD') {
    if (!validateCardRedeemUrl(draft.value.redeem_url)) {
      showWarningMessage(t('commerce.product.redeemUrlInvalid'));
      return false;
    }
    const formatValidation = validateCardFormat(draft.value.card_format);
    if (!formatValidation.valid) {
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
        skuListRef.value?.expandSku(sku.local_key);
        showWarningMessage(t('commerce.product.redeemUrlInvalid'));
        return false;
      }
      if (sku.card_format_mode === 'custom') {
        const skuFormatCheck = validateCardFormat(sku.card_format);
        if (!skuFormatCheck.valid) {
          skuListRef.value?.expandSku(sku.local_key);
          showWarningMessage(cardFormatErrorMessage(skuFormatCheck.reason));
          return false;
        }
      }
      if (props.canImport && parseCardLines(sku.initial_cards_text).unique.length > 5000) {
        skuListRef.value?.expandSku(sku.local_key);
        showWarningMessage(t('commerce.inventory.manualLinesRangeError'));
        return false;
      }
    }
    if (draft.value.delivery_type === 'SERVICE') {
      const hasProvider = Boolean(sku.provider_code.trim());
      const hasVersion = Boolean(sku.entitlement_version_id.trim());
      if (hasProvider !== hasVersion) {
        skuListRef.value?.expandSku(sku.local_key);
        showWarningMessage(
          hasProvider
            ? t('commerce.product.versionRequired')
            : t('commerce.product.providerRequired')
        );
        return false;
      }
      if (publish && sku.status === 1 && (!hasProvider || !hasVersion)) {
        skuListRef.value?.expandSku(sku.local_key);
        showWarningMessage(t('commerce.product.versionRequired'));
        return false;
      }
    }
    if (draft.value.delivery_type === 'FILE') {
      const nextAttach = sku.attach_id.trim();
      if (nextAttach && !positiveInt64(nextAttach)) {
        skuListRef.value?.expandSku(sku.local_key);
        showWarningMessage(t('commerce.product.validAttachId'));
        return false;
      }
      if (publish && sku.status === 1 && !nextAttach && !positiveInt64(sku.original_asset_id)) {
        skuListRef.value?.expandSku(sku.local_key);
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
      return;
    }
  }
  if (!validateDraftBeforeSubmit(publish)) return;

  saving.value = true;
  const wasNew = !draft.value.id;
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

    const result = await saveProductOneStop(payload);
    markClean();
    removedSkus.value = [];
    emit('update:dirty', false);
    showSuccessMessage(t('commerce.product.saved'));
    emit('saved', {
      productId: result?.id || draft.value.id || '',
      isNew: wasNew,
      publish,
    });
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

const confirmLeaveIfDirty = async (): Promise<boolean> => {
  if (!editorDirty.value) return true;
  return confirmAction({
    title: t('commerce.product.workbenchLeaveConfirmTitle'),
    message: t('commerce.product.workbenchLeaveConfirmMessage'),
    type: 'warning',
    confirmText: t('commerce.product.workbenchLeaveConfirmBtn'),
    cancelText: t('commerce.product.workbenchStayBtn'),
    danger: true,
  });
};

const handleRequestBack = async () => {
  if (saving.value) return;
  const confirmed = await confirmLeaveIfDirty();
  if (!confirmed) return;
  abortAllCoverUploads();
  markClean();
  removedSkus.value = [];
  emit('update:dirty', false);
  emit('back');
};

onBeforeUnmount(() => {
  abortAllCoverUploads();
});

defineExpose({
  draft,
  multiSkuEnabled,
  removedSkus,
  currentStatus,
  isEdit,
  isFormReadOnly,
  editorDirty,
  loading,
  loadFailed,
  saving,
  saveMode,
  conflict,
  previewSkuKey,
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
  livePreviewDetail,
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
  selectPreviewSku,
  openPreviewModal,
  submitOneStop,
  confirmLeaveIfDirty,
  handleRequestBack,
  resetDraft,
});
</script>

<style scoped lang="scss">
.product-workbench {
  display: grid;
  gap: var(--saber-space-4);
  min-width: 0;
}

.workbench-topbar-shell {
  position: sticky;
  top: 0;
  z-index: 12;
  margin: calc(var(--saber-space-3) * -1) calc(var(--saber-space-2) * -1)
    calc(var(--saber-space-2) * -1);
  padding: var(--saber-space-3) var(--saber-space-2) var(--saber-space-2);
  background: var(--saber-canvas);
}

.workbench-topbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding: var(--saber-space-3) var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  box-shadow: var(--saber-shadow);
}

.workbench-topbar__left,
.workbench-topbar__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
  min-width: 0;
}

.workbench-topbar__actions .el-button + .el-button {
  margin-left: 0;
}

.workbench-topbar__divider {
  width: 1px;
  height: var(--saber-space-4);
  background: var(--saber-border);
}

.workbench-topbar__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-md);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
  max-width: 340px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.workbench-conflict-bar {
  padding: var(--saber-space-3) var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-left: 3px solid var(--saber-status-danger-dot);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-status-danger-soft);
}

.workbench-state-card {
  padding: var(--saber-space-6);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
}

.workbench-state-card__actions {
  display: inline-flex;
  flex-wrap: wrap;
  gap: var(--saber-space-2);
}

.workbench-form {
  min-width: 0;
}

.workbench-grid {
  display: grid;
  grid-template-columns: minmax(0, 68fr) minmax(300px, 32fr);
  gap: var(--saber-space-5);
  align-items: start;
  min-width: 0;
}

.workbench-main {
  display: grid;
  gap: var(--saber-space-5);
  min-width: 0;
}

.workbench-aside {
  position: sticky;
  top: calc(var(--saber-space-9) + var(--saber-space-8));
  display: grid;
  gap: var(--saber-space-4);
  min-width: 0;
}

.workbench-card {
  padding: var(--saber-space-5);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  min-width: 0;
}

.workbench-aside__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
}

.workbench-full-control {
  width: 100%;
}

.delivery-picker {
  display: grid;
  gap: var(--saber-space-2);
}

.delivery-picker__label,
.cover-box__label {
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

  &:hover:not(:disabled) {
    border-color: var(--el-color-primary-light-5);
  }

  &:focus-visible {
    outline: none;
    box-shadow: var(--saber-focus-ring);
  }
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

.basic-info-split {
  display: grid;
  grid-template-columns: minmax(220px, 5fr) minmax(0, 7fr);
  gap: var(--saber-space-5);
  align-items: start;
}

.cover-box {
  display: grid;
  gap: var(--saber-space-2);
  min-width: 0;
}

.cover-box__stage {
  position: relative;
  min-width: 0;
}

.cover-box__uploading {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3);
  background: var(--saber-commerce-cover-scrim);
  color: var(--saber-text-on-accent);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
}

.cover-box__progress {
  width: 72%;
}

.cover-box__footer-bar {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  padding: var(--saber-space-2);
  border-top: 1px solid var(--saber-commerce-cover-badge-border);
  background: var(--saber-commerce-cover-badge-bg);
  color: var(--saber-commerce-cover-badge-ink);
  backdrop-filter: blur(8px);
}

.cover-box__status-text {
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cover-box__actions {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
  flex-shrink: 0;
}

.cover-box__actions .el-button + .el-button {
  margin-left: 0;
}

.basic-info-fields {
  display: grid;
  gap: var(--saber-space-4);
  min-width: 0;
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

.card-default-section {
  margin-top: var(--saber-space-5);
}

.form-field--full {
  grid-column: 1 / -1;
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

.workbench-preview {
  display: grid;
  gap: var(--saber-space-3);
}

.workbench-preview__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.preview-sku-pills {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-1);
}

.preview-sku-pill {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
  max-width: 100%;
  padding: var(--saber-space-1) var(--saber-space-2);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-round);
  background: var(--saber-surface-muted);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  cursor: pointer;
  transition: border-color var(--saber-motion-fast) ease,
    background-color var(--saber-motion-fast) ease, color var(--saber-motion-fast) ease;

  &:hover {
    border-color: var(--el-color-primary-light-5);
    color: var(--saber-text-primary);
  }

  &:focus-visible {
    outline: none;
    box-shadow: var(--saber-focus-ring);
  }
}

.preview-sku-pill.is-active {
  border-color: var(--el-color-primary);
  background: var(--saber-accent-soft);
  color: var(--saber-accent-text);
  font-weight: 600;
}

.preview-sku-pill.is-disabled {
  opacity: 0.6;
}

.preview-sku-pill__dot {
  width: var(--saber-space-1);
  height: var(--saber-space-1);
  border-radius: var(--saber-radius-round);
  background: var(--el-color-primary);
  flex-shrink: 0;
}

.preview-sku-pill__name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.preview-stage-card {
  overflow: hidden;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
}

.preview-stage-card__media {
  position: relative;
  border-bottom: 1px solid var(--saber-border);
}

.preview-stage-card__badge {
  position: absolute;
  top: var(--saber-space-2);
  z-index: 2;
}

.preview-stage-card__badge--left {
  left: var(--saber-space-2);
  padding: var(--saber-space-1) var(--saber-space-2);
  border: 1px solid var(--saber-commerce-cover-badge-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-commerce-cover-badge-bg);
  color: var(--saber-commerce-cover-badge-ink);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
  backdrop-filter: blur(8px);
}

.preview-stage-card__badge--right {
  right: var(--saber-space-2);
}

.preview-stage-card__body {
  display: grid;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3);
  background: var(--saber-surface);
}

.preview-stage-card__category {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.preview-stage-card__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
  overflow-wrap: anywhere;
}

.preview-stage-card__highlights {
  display: flex;
  flex-wrap: wrap;
  gap: var(--saber-space-1);
}

.preview-stage-card__pill {
  padding: var(--saber-space-1) var(--saber-space-2);
  border-radius: var(--saber-radius-xs);
  background: var(--saber-surface-muted);
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.preview-stage-card__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  padding-top: var(--saber-space-2);
  border-top: 1px solid var(--saber-border);
}

.preview-stage-card__price {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-lg);
  font-weight: 700;
}

.preview-stage-card__cta {
  padding: var(--saber-space-1) var(--saber-space-3);
  border: 0;
  border-radius: var(--saber-radius-control);
  background: var(--el-color-primary);
  color: var(--saber-text-on-primary);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
  cursor: pointer;
  transition: opacity var(--saber-motion-fast) ease;

  &:hover {
    opacity: 0.9;
  }

  &:focus-visible {
    outline: none;
    box-shadow: var(--saber-focus-ring);
  }
}

.workbench-publish {
  display: grid;
  gap: var(--saber-space-4);
}

.workbench-publish__fields {
  display: grid;
  gap: var(--saber-space-3);
}

.publish-item {
  margin-bottom: 0;
}

.refundable-switch-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.workbench-readiness {
  display: grid;
  gap: var(--saber-space-2);
  padding-top: var(--saber-space-3);
  border-top: 1px solid var(--saber-border);
}

.workbench-readiness__title {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-xs);
  font-weight: 600;
}

.workbench-readiness__list {
  display: grid;
  gap: var(--saber-space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}

.workbench-readiness__item {
  display: flex;
  align-items: flex-start;
  gap: var(--saber-space-2);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
  color: var(--saber-text-secondary);
}

.workbench-readiness__icon {
  margin-top: var(--saber-space-1);
  flex-shrink: 0;
}

.workbench-readiness__item.is-pass .workbench-readiness__icon {
  color: var(--saber-status-success-dot);
}

.workbench-readiness__item.is-warn .workbench-readiness__icon {
  color: var(--saber-status-warning-dot);
}

.workbench-readiness__item.is-fail .workbench-readiness__icon {
  color: var(--saber-status-danger-dot);
}

.workbench-readiness__footer {
  padding: var(--saber-space-2) var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
}

.workbench-readiness__footer.is-pending {
  border-left: 3px solid var(--saber-status-warning-dot);
  background: var(--saber-status-warning-soft);
  color: var(--saber-text-primary);
}

.field-hint {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-tertiary);
  line-height: var(--saber-line-height-normal);
}

@media (max-width: 1200px) {
  .workbench-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .workbench-aside {
    position: static;
  }
}

@media (max-width: 768px) {
  .workbench-topbar {
    padding: var(--saber-space-3);
  }

  .workbench-topbar__divider {
    display: none;
  }

  .workbench-topbar__title {
    max-width: 100%;
  }

  .workbench-topbar__actions {
    width: 100%;
  }

  .workbench-card {
    padding: var(--saber-space-4);
  }

  .delivery-picker__grid,
  .basic-info-split {
    grid-template-columns: minmax(0, 1fr);
  }
}

@media (prefers-reduced-motion: reduce) {
  .delivery-card,
  .preview-sku-pill,
  .preview-stage-card__cta {
    transition: none;
  }
}
</style>
