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
    :submitting="saving"
    @update:model-value="val => emit('update:modelValue', val)"
    @retry="loadEditorData"
    @close="resetDraft"
  >
    <template #status>
      <commerce-status-tag
        v-if="isEdit"
        :type="currentStatus === 2 ? 'success' : currentStatus === 3 ? 'warning' : 'info'"
        :label="statusLabel"
      />
      <el-tag :type="multiSkuEnabled ? 'primary' : 'info'" size="small" effect="light">
        {{
          multiSkuEnabled
            ? t('commerce.product.workbenchMultiModeBadge', { count: draft.skus.length })
            : t('commerce.product.workbenchSingleModeBadge')
        }}
      </el-tag>
      <el-tag v-if="isFormReadOnly" size="small" type="info" effect="plain">
        {{ t('commerce.settings.readOnlyBadge') }}
      </el-tag>
    </template>

    <el-alert
      v-if="conflict"
      :title="t('commerce.product.conflictAlert')"
      type="warning"
      :closable="false"
      show-icon
    >
      <el-button link type="primary" :loading="saving" @click="loadEditorData">
        {{ t('commerce.product.reloadLatest') }}
      </el-button>
    </el-alert>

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
          {{ t('commerce.product.workbenchAnchorDisplay') }}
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

            <div class="form-field--full cover-uploader">
              <div class="cover-uploader__label">{{ t('commerce.product.coverLabel') }}</div>
              <div class="cover-uploader__row">
                <div class="cover-uploader__preview">
                  <img
                    v-if="safeCoverUrl"
                    :src="safeCoverUrl"
                    :alt="draft.name || t('commerce.product.previewSampleName')"
                    class="cover-uploader__img"
                  />
                  <el-icon v-else :size="22">
                    <Ticket v-if="draft.delivery_type === 'CARD'" />
                    <Connection v-else-if="draft.delivery_type === 'SERVICE'" />
                    <Document v-else />
                  </el-icon>
                </div>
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
                          safeCoverUrl
                            ? t('commerce.product.coverReplaceBtn')
                            : t('commerce.product.coverUploadBtn')
                        }}
                      </el-button>
                    </el-upload>
                    <el-button
                      v-if="(draft.cover_attach_id || safeCoverUrl) && !isFormReadOnly"
                      size="small"
                      plain
                      @click="clearCover"
                    >
                      {{ t('commerce.product.coverRemoveBtn') }}
                    </el-button>
                  </div>
                  <div class="field-hint">{{ t('commerce.product.coverUploadHint') }}</div>
                </div>
              </div>
            </div>

            <el-form-item
              v-if="draft.delivery_type === 'CARD'"
              :label="t('commerce.product.directRedeemUrlLabel')"
              prop="redeem_url"
              :rules="redeemUrlRules"
              class="form-field--full"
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

            <el-form-item :label="t('commerce.product.refundableLabel')" class="form-field--full">
              <div class="refundable-switch-row">
                <el-switch v-model="draft.refundable" />
                <commerce-status-tag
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

            <div class="form-field--full advanced-box">
              <el-collapse v-model="advancedOpen">
                <el-collapse-item
                  :title="t('commerce.product.advancedOptionsToggle')"
                  name="advanced"
                >
                  <div class="advanced-box__grid">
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
                  </div>
                </el-collapse-item>
              </el-collapse>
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
              :providers="providers"
              :provider-loading="providerLoading"
              :provider-failed="providerFailed"
              :sku-version-states="skuVersionStates"
              :attach-options="attachOptions"
              :attach-loading="attachLoading"
              :sku-file-uploading="skuFileUploading"
              @add-sku="addSku"
              @remove-sku="removeSkuAt"
              @change-provider="changeSkuProvider"
              @choose-version="chooseSkuVersion"
              @load-version-page="loadSkuVersionPage"
              @reload-providers="loadProviders(undefined)"
              @search-attachments="searchAttachments"
              @select-attachment="handleSelectAttachmentForSku"
              @upload-file="handlePrivateFileUploadForSku"
            />
          </form-section>
        </div>

        <div ref="displaySectionRef" class="workbench-section">
          <form-section
            :title="t('commerce.product.workbenchAnchorDisplay')"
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
                    @keyup.enter.prevent="addHighlight(highlightInput)"
                  />
                  <el-button @click="addHighlight(highlightInput)">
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
                    type="success"
                    @close="removeHighlight(idx)"
                  >
                    {{ tag }}
                  </el-tag>
                </div>
                <div class="field-hint">{{ t('commerce.product.highlightsLimitHint') }}</div>
              </div>
            </el-form-item>

            <el-form-item :label="t('commerce.product.description')">
              <el-input
                v-model="draft.description"
                type="textarea"
                :rows="4"
                maxlength="20000"
                show-word-limit
                :placeholder="t('commerce.product.descriptionPlaceholder')"
              />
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

            <el-form-item :label="t('commerce.product.noticeModeLabel')">
              <div class="notice-editor">
                <el-radio-group v-model="draft.notice_mode" size="small">
                  <el-radio-button value="default">
                    {{ t('commerce.product.noticeModeDefault') }}
                  </el-radio-button>
                  <el-radio-button value="prepend">
                    {{ t('commerce.product.noticeModePrepend') }}
                  </el-radio-button>
                  <el-radio-button value="override">
                    {{ t('commerce.product.noticeModeOverride') }}
                  </el-radio-button>
                </el-radio-group>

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
        :redeem-url="draft.redeem_url"
        :notice-mode="draft.notice_mode"
        :exchange-notice="draft.exchange_notice"
        :default-notice="effectiveDefaultNotice"
        :initial-cards-count="primaryInitialCardsCount"
        :existing-stock="primarySku?.available_stock"
        :entitlement-version="primarySku?.selected_version"
        :provider-code="primarySku?.provider_code"
        :file-name="primarySku?.file_name"
        :skus="previewSkus"
        :readiness="readiness"
      />
    </div>

    <template #footer="{ close }">
      <el-button :disabled="saving" @click="close">
        {{ t('commerce.shop.cancelRedeem') }}
      </el-button>
      <el-button
        v-if="canEdit && (currentStatus === 1 || canPublish)"
        :disabled="saving || conflict"
        :loading="saving && saveMode === 'draft'"
        @click="submitOneStop(false)"
      >
        {{ t('commerce.product.saveDraftBtn') }}
      </el-button>
      <el-button
        v-if="canEdit && canPublish"
        type="primary"
        :disabled="saving || conflict"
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
import { computed, nextTick, reactive, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ElMessage, type FormInstance, type UploadRequestOptions } from 'element-plus';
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
import type { NoticeMode } from '@/api/commerce/selfService';
import { getShopPolicy } from '@/api/commerce/settings';
import { uploadFile } from '@/api/resource/file';
import { getAttachList, type Attachment } from '@/api/resource/management';
import DetailDrawer from '@/components/detail-drawer/main.vue';
import FormSection from '@/components/form-section/main.vue';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import { useUserStore } from '@/store/user';
import type { PageResult } from '@/types/list';
import { positiveInt64 } from '../adminInput';
import { versionConflict } from '../adminSupport';
import { evaluateWorkbenchReadiness } from '../catalogPresentation';
import { validateCardRedeemUrl, resolveDirectRedeemUrl } from '../cardUsagePresentation';
import { buildCategoryTree, toCategorySelectOptions } from '../categoryTree';
import { resolveSafeCoverUrl } from '../selfServicePresentation';
import CommerceStatusTag from './commerce-status-tag.vue';
import ProductBuyerPreview from './product-buyer-preview.vue';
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
  redeem_url: string;
  usage_guide: string;
  refundable: boolean;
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
const canViewSettings = computed(() => user.permission['commerce:settings:view'] === true);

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
  redeem_url: '',
  usage_guide: '',
  refundable: false,
  skus: [blankSkuDraft()],
});

const draft = ref<OneStopDraft>(blankDraft());
const multiSkuEnabled = ref(false);
const removedSkus = ref<Versioned[]>([]);
const highlightInput = ref('');
const coverPreviewUrl = ref('');
const coverUploading = ref(false);
const advancedOpen = ref<string[]>([]);
const currentStatus = ref(1);
const loading = ref(false);
const loadFailed = ref(false);
const saving = ref(false);
const saveMode = ref<'draft' | 'publish'>('draft');
const conflict = ref(false);
const platformDefaultNotice = ref('');
const activeAnchor = ref<'basic' | 'skus' | 'display'>('basic');
const formRef = ref<FormInstance>();
const basicSectionRef = ref<HTMLElement>();
const skusSectionRef = ref<HTMLElement>();
const displaySectionRef = ref<HTMLElement>();

const isEdit = computed(() => Boolean(draft.value.id));
const isFormReadOnly = computed(
  () => !props.canEdit || (isEdit.value && currentStatus.value !== 1 && !props.canPublish)
);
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
    const uploaded = await uploadFile(options.file as File);
    await searchAttachments(uploaded.originalName);
    const matched = attachOptions.value.find(
      item => item.name === uploaded.name || item.original_name === uploaded.originalName
    );
    if (matched) {
      sku.attach_id = matched.id;
      sku.file_name = matched.original_name;
      ElMessage.success(
        t('commerce.product.fileUploadedAndBound', { name: matched.original_name })
      );
    } else {
      ElMessage.warning(t('commerce.product.fileUploadFailed'));
    }
  } catch {
    ElMessage.error(t('commerce.product.fileUploadFailed'));
  } finally {
    skuFileUploading[localKey] = false;
  }
};

const handleCoverBeforeUpload = (rawFile: File) => {
  const name = (rawFile.name || '').toLowerCase();
  if (!/\.(png|jpe?g|webp)$/.test(name)) {
    ElMessage.error(t('commerce.product.coverInvalidType'));
    return false;
  }
  if (!rawFile.size || rawFile.size > 2 * 1024 * 1024) {
    ElMessage.error(t('commerce.product.coverTooLarge'));
    return false;
  }
  return true;
};

const handleCoverUpload = async (options: UploadRequestOptions) => {
  coverUploading.value = true;
  try {
    const res = await uploadProductCover(options.file as File);
    draft.value.cover_attach_id = res.attach_id;
    coverPreviewUrl.value = res.cover_url;
    ElMessage.success(t('commerce.product.coverUploaded'));
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : t('commerce.product.coverUploadFailed'));
  } finally {
    coverUploading.value = false;
  }
};

const clearCover = () => {
  draft.value.cover_attach_id = '';
  coverPreviewUrl.value = '';
};

const selectDeliveryType = (type: 'CARD' | 'FILE' | 'SERVICE') => {
  if (isEdit.value || isFormReadOnly.value) return;
  if (draft.value.delivery_type === type) return;
  draft.value.delivery_type = type;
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
    ElMessage.warning(t('commerce.product.skuLimitReached'));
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
    ElMessage.warning(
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
    ElMessage.warning(t('commerce.product.skuMustKeepOne'));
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
  delete skuVersionStates[target.local_key];
  delete skuFileUploading[target.local_key];
  versionSeqByKey.delete(target.local_key);
  draft.value.skus = draft.value.skus.filter((_, idx) => idx !== index);
};

const addHighlight = (raw: string) => {
  if (isFormReadOnly.value) return;
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return;
  if (Array.from(trimmed).length > 16) {
    ElMessage.warning(t('commerce.product.highlightsLenError'));
    return;
  }
  if (draft.value.highlights.includes(trimmed)) {
    highlightInput.value = '';
    return;
  }
  if (draft.value.highlights.length >= 6) {
    ElMessage.warning(t('commerce.product.highlightsMaxError'));
    return;
  }
  draft.value.highlights = [...draft.value.highlights, trimmed];
  highlightInput.value = '';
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

const scrollToSection = (section: 'basic' | 'skus' | 'display') => {
  activeAnchor.value = section;
  const target =
    section === 'basic'
      ? basicSectionRef.value
      : section === 'skus'
      ? skusSectionRef.value
      : displaySectionRef.value;
  target?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
};

const resetDraft = () => {
  draft.value = blankDraft();
  multiSkuEnabled.value = false;
  removedSkus.value = [];
  highlightInput.value = '';
  coverPreviewUrl.value = '';
  currentStatus.value = 1;
  advancedOpen.value = [];
  activeAnchor.value = 'basic';
  conflict.value = false;
  loadFailed.value = false;
  clearAllVersionStates();
  for (const key of Object.keys(skuFileUploading)) {
    delete skuFileUploading[key];
  }
};

const loadPlatformPolicy = async () => {
  try {
    const res = await getShopPolicy();
    platformDefaultNotice.value = res?.default_exchange_notice ?? '';
  } catch {
    platformDefaultNotice.value = '';
  }
};

let loadRequestSeq = 0;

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
    if (props.initialFocus === 'skus' || props.initialAction === 'add-sku') {
      scrollToSection('skus');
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
      redeem_url: product.redeem_url ?? '',
      usage_guide: product.usage_guide ?? '',
      refundable: Boolean(product.refundable),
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
    if (props.initialFocus === 'skus' || props.initialAction === 'add-sku') {
      scrollToSection('skus');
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

const validateDraftBeforeSubmit = (publish: boolean): boolean => {
  if (!draft.value.name.trim()) {
    ElMessage.warning(t('commerce.product.nameRequired'));
    return false;
  }
  if (!draft.value.category_id) {
    ElMessage.warning(t('commerce.product.categoryRequired'));
    return false;
  }
  if (draft.value.code.trim() && !/^[A-Za-z0-9_-]{1,64}$/.test(draft.value.code.trim())) {
    ElMessage.warning(t('commerce.product.codePattern'));
    return false;
  }
  if (draft.value.delivery_type === 'CARD' && !validateCardRedeemUrl(draft.value.redeem_url)) {
    ElMessage.warning(t('commerce.product.redeemUrlInvalid'));
    return false;
  }
  if (draft.value.skus.length < 1) {
    ElMessage.warning(t('commerce.product.skuMustKeepOne'));
    return false;
  }
  if (draft.value.skus.length > 100) {
    ElMessage.warning(t('commerce.product.skuLimitReached'));
    return false;
  }
  const seenCodes = new Set<string>();
  for (const sku of draft.value.skus) {
    if (!sku.name.trim()) {
      ElMessage.warning(t('commerce.product.nameRequired'));
      return false;
    }
    if (!positiveInt64(sku.points_price.trim())) {
      ElMessage.warning(t('commerce.common.validPositiveInt'));
      return false;
    }
    const skuCode = sku.code.trim();
    if (skuCode) {
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(skuCode)) {
        ElMessage.warning(t('commerce.product.codePattern'));
        return false;
      }
      if (seenCodes.has(skuCode)) {
        ElMessage.warning(t('commerce.product.skuDuplicateCodeError', { code: skuCode }));
        return false;
      }
      seenCodes.add(skuCode);
    }
    if (draft.value.delivery_type === 'CARD' && props.canImport) {
      if (parseCardLines(sku.initial_cards_text).unique.length > 5000) {
        ElMessage.warning(t('commerce.inventory.manualLinesRangeError'));
        return false;
      }
    }
    if (draft.value.delivery_type === 'SERVICE') {
      const hasProvider = Boolean(sku.provider_code.trim());
      const hasVersion = Boolean(sku.entitlement_version_id.trim());
      if (hasProvider !== hasVersion) {
        ElMessage.warning(
          hasProvider
            ? t('commerce.product.versionRequired')
            : t('commerce.product.providerRequired')
        );
        return false;
      }
      if (publish && sku.status === 1 && (!hasProvider || !hasVersion)) {
        ElMessage.warning(t('commerce.product.versionRequired'));
        return false;
      }
    }
    if (draft.value.delivery_type === 'FILE') {
      const nextAttach = sku.attach_id.trim();
      if (nextAttach && !positiveInt64(nextAttach)) {
        ElMessage.warning(t('commerce.product.validAttachId'));
        return false;
      }
      if (publish && sku.status === 1 && !nextAttach && !positiveInt64(sku.original_asset_id)) {
        ElMessage.warning(t('commerce.product.fileRequired'));
        return false;
      }
    }
  }
  if (publish && !draft.value.skus.some(sku => sku.status === 1)) {
    ElMessage.warning(t('commerce.product.readinessNoActiveSku'));
    return false;
  }
  return true;
};

const submitOneStop = async (publish: boolean) => {
  if (isFormReadOnly.value || saving.value || conflict.value) return;
  if (publish && !props.canPublish) return;
  saveMode.value = publish ? 'publish' : 'draft';
  await nextTick();
  if (formRef.value) {
    const valid = await formRef.value.validate().catch(() => false);
    if (!valid) return;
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
      if (isCard && props.canImport) {
        const cards = parseCardLines(sku.initial_cards_text).unique;
        if (cards.length > 0) {
          item.initial_cards = cards;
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
      usage_button_text: '',
      redeem_url: isCard ? draft.value.redeem_url.trim() : '',
      usage_guide: draft.value.usage_guide.trim(),
      refundable: Boolean(draft.value.refundable),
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
    ElMessage.success(t('commerce.product.saved'));
    emit('update:modelValue', false);
    emit('saved');
  } catch (error) {
    if (versionConflict(error)) {
      conflict.value = true;
    } else {
      ElMessage.error(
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
  providers,
  providerLoading,
  providerFailed,
  skuVersionStates,
  attachOptions,
  attachLoading,
  readiness,
  previewSkus,
  formRef,
  loadEditorData,
  loadProviders,
  loadSkuVersionPage,
  changeSkuProvider,
  chooseSkuVersion,
  searchAttachments,
  handleSelectAttachmentForSku,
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
  color: var(--el-color-primary);
}

.delivery-card__desc {
  font-size: var(--saber-font-size-xs);
  color: var(--saber-text-secondary);
}

.advanced-box__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--saber-space-3);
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

.cover-uploader__preview {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: var(--saber-space-9);
  height: var(--saber-space-9);
  overflow: hidden;
  border: 1px dashed var(--saber-border-strong);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
  color: var(--saber-text-secondary);
}

.cover-uploader__img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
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

.url-input-row {
  display: flex;
  width: 100%;
  gap: var(--saber-space-2);
}

.url-input-row .el-button {
  flex-shrink: 0;
  text-decoration: none;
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
  background: var(--saber-surface-muted);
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
  .delivery-picker__grid,
  .advanced-box__grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
