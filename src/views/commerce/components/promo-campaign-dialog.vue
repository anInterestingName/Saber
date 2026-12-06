<template>
  <form-dialog
    v-model="visible"
    :mode="mode"
    :entity-name="t('commerce.promo.campaign.listTitle')"
    :title="dialogTitle"
    size="md"
    :submitting="submitting"
    :dirty="isDirty"
    destroy-on-close
    @confirm="handleSubmit"
    @cancel="handleCloseReset"
  >
    <el-alert
      v-if="submitError"
      :title="submitError"
      type="error"
      show-icon
      :closable="false"
      class="promo-campaign-form__alert"
    />

    <el-form
      ref="formRef"
      :model="form"
      :rules="rules"
      label-position="top"
      class="promo-campaign-form"
      @submit.prevent="handleSubmit"
    >
      <form-section :title="t('commerce.promo.campaign.sectionBasic')" :columns="2">
        <el-form-item
          prop="name"
          :label="t('commerce.promo.campaign.nameLabel')"
          class="promo-campaign-form__full"
        >
          <el-input
            v-model.trim="form.name"
            maxlength="100"
            show-word-limit
            :placeholder="t('commerce.promo.campaign.namePlaceholder')"
          />
        </el-form-item>

        <el-form-item
          prop="validRange"
          :label="t('commerce.promo.campaign.validRangeLabel')"
          class="promo-campaign-form__full"
        >
          <el-date-picker
            v-model="form.validRange"
            type="datetimerange"
            class="promo-campaign-form__date-range"
            :start-placeholder="t('commerce.promo.campaign.validFromPlaceholder')"
            :end-placeholder="t('commerce.promo.campaign.validToPlaceholder')"
            format="YYYY-MM-DD HH:mm:ss"
          />
        </el-form-item>

        <el-form-item prop="total_quota" :label="t('commerce.promo.campaign.totalQuotaLabel')">
          <el-input-number
            v-model="form.total_quota"
            class="promo-campaign-form__full-input"
            :min="0"
            :max="2147483647"
            :step="1"
            :precision="0"
            controls-position="right"
          />
          <p class="promo-campaign-form__hint">{{ t('commerce.promo.campaign.totalQuotaHint') }}</p>
        </el-form-item>

        <el-form-item prop="per_user_limit" :label="t('commerce.promo.campaign.perUserLimitLabel')">
          <el-input-number
            v-model="form.per_user_limit"
            class="promo-campaign-form__full-input"
            :min="0"
            :max="2147483647"
            :step="1"
            :precision="0"
            controls-position="right"
          />
          <p class="promo-campaign-form__hint">
            {{ t('commerce.promo.campaign.perUserLimitHint') }}
          </p>
        </el-form-item>
      </form-section>

      <form-section :title="t('commerce.promo.campaign.sectionBenefit')" :columns="2">
        <el-form-item
          prop="benefit_type"
          :label="t('commerce.promo.campaign.benefitTypeLabel')"
          class="promo-campaign-form__full"
        >
          <el-select
            v-model="form.benefit_type"
            class="promo-campaign-form__full-input"
            :disabled="benefitTypeLocked"
            @change="handleBenefitTypeChange"
          >
            <el-option
              v-for="item in benefitTypeOptions"
              :key="item.value"
              :label="item.label"
              :value="item.value"
            />
          </el-select>
          <p
            v-if="benefitTypeLocked"
            class="promo-campaign-form__hint promo-campaign-form__hint--warn"
          >
            {{ t('commerce.promo.campaign.benefitTypeLockedHint') }}
          </p>
        </el-form-item>

        <template v-if="form.benefit_type === 'CASH_OFF'">
          <el-form-item
            prop="discountYuan"
            :label="t('commerce.promo.campaign.discountYuanLabel')"
            class="promo-campaign-form__full"
          >
            <el-input
              v-model.trim="form.discountYuan"
              class="saber-mono"
              inputmode="decimal"
              maxlength="14"
              :placeholder="t('commerce.promo.campaign.discountYuanPlaceholder')"
            >
              <template #prefix>¥</template>
            </el-input>
          </el-form-item>
        </template>

        <template v-else-if="form.benefit_type === 'CASH_DISCOUNT'">
          <el-form-item prop="discountFold" :label="t('commerce.promo.campaign.discountFoldLabel')">
            <el-input
              v-model.trim="form.discountFold"
              class="saber-mono"
              inputmode="decimal"
              :placeholder="t('commerce.promo.campaign.discountFoldPlaceholder')"
            />
            <p class="promo-campaign-form__hint">
              {{ t('commerce.promo.campaign.discountFoldHint') }}
            </p>
          </el-form-item>

          <el-form-item
            prop="maxDiscountYuan"
            :label="t('commerce.promo.campaign.maxDiscountYuanLabel')"
          >
            <el-input
              v-model.trim="form.maxDiscountYuan"
              class="saber-mono"
              inputmode="decimal"
              maxlength="14"
              :placeholder="t('commerce.promo.campaign.maxDiscountYuanPlaceholder')"
            >
              <template #prefix>¥</template>
            </el-input>
          </el-form-item>
        </template>

        <template v-else-if="form.benefit_type === 'BONUS_POINTS_FIXED'">
          <el-form-item
            prop="bonusYuan"
            :label="t('commerce.promo.campaign.bonusPointsLabel')"
            class="promo-campaign-form__full"
          >
            <el-input
              v-model.trim="form.bonusYuan"
              class="saber-mono"
              inputmode="decimal"
              maxlength="14"
              :placeholder="t('commerce.promo.campaign.bonusPointsPlaceholder')"
            >
              <template #prefix>¥</template>
            </el-input>
          </el-form-item>
        </template>

        <template v-else-if="form.benefit_type === 'BONUS_POINTS_PCT'">
          <el-form-item prop="bonusPercent" :label="t('commerce.promo.campaign.bonusPercentLabel')">
            <el-input
              v-model.trim="form.bonusPercent"
              class="saber-mono"
              inputmode="decimal"
              :placeholder="t('commerce.promo.campaign.bonusPercentPlaceholder')"
            />
            <p class="promo-campaign-form__hint">
              {{ t('commerce.promo.campaign.bonusPercentHint') }}
            </p>
          </el-form-item>

          <el-form-item
            prop="maxBonusYuan"
            :label="t('commerce.promo.campaign.maxBonusPointsLabel')"
          >
            <el-input
              v-model.trim="form.maxBonusYuan"
              class="saber-mono"
              inputmode="decimal"
              maxlength="14"
              :placeholder="t('commerce.promo.campaign.maxBonusPointsPlaceholder')"
            >
              <template #prefix>¥</template>
            </el-input>
          </el-form-item>
        </template>

        <el-form-item prop="minOrderYuan" :label="t('commerce.promo.campaign.minOrderYuanLabel')">
          <el-input
            v-model.trim="form.minOrderYuan"
            class="saber-mono"
            inputmode="decimal"
            maxlength="14"
            :placeholder="t('commerce.promo.campaign.minOrderYuanPlaceholder')"
          >
            <template #prefix>¥</template>
          </el-input>
        </el-form-item>

        <el-form-item
          prop="minPayableYuan"
          :label="t('commerce.promo.campaign.minPayableYuanLabel')"
        >
          <el-input
            v-model.trim="form.minPayableYuan"
            class="saber-mono"
            inputmode="decimal"
            maxlength="14"
            :placeholder="t('commerce.promo.campaign.minPayableYuanPlaceholder')"
          >
            <template #prefix>¥</template>
          </el-input>
          <p class="promo-campaign-form__hint">
            {{ t('commerce.promo.campaign.minPayableHint') }}
          </p>
        </el-form-item>

        <div class="promo-campaign-form__preview promo-campaign-form__full">
          <span class="promo-campaign-form__preview-label">
            {{ t('commerce.promo.campaign.previewLabel') }}
          </span>
          <div class="promo-campaign-form__preview-values">
            <span class="promo-campaign-form__preview-summary">{{ liveBenefitSummary }}</span>
            <el-tag
              size="small"
              :type="liveMinPayable.isDefault ? 'info' : 'warning'"
              effect="plain"
              class="saber-mono"
            >
              {{ liveMinPayable.label }}
            </el-tag>
          </div>
        </div>
      </form-section>

      <form-section :title="t('commerce.promo.campaign.sectionScope')" :columns="2">
        <el-form-item
          prop="apply_pricing_mode"
          :label="t('commerce.promo.campaign.applyPricingModeLabel')"
          class="promo-campaign-form__full"
        >
          <el-radio-group
            v-model="form.apply_pricing_mode"
            class="promo-campaign-form__radio-group"
          >
            <el-radio-button
              v-for="item in pricingModeOptions"
              :key="item.value"
              :value="item.value"
            >
              {{ item.label }}
            </el-radio-button>
          </el-radio-group>
        </el-form-item>

        <el-form-item
          prop="allow_stack_tier_bonus"
          :label="t('commerce.promo.campaign.allowStackTierBonusLabel')"
        >
          <div class="promo-campaign-form__switch-row">
            <el-switch v-model="form.allow_stack_tier_bonus" />
          </div>
          <p class="promo-campaign-form__hint">
            {{ t('commerce.promo.campaign.allowStackTierBonusHint') }}
          </p>
        </el-form-item>

        <el-form-item prop="allow_epay" :label="t('commerce.promo.campaign.allowEpayLabel')">
          <div class="promo-campaign-form__switch-row">
            <el-switch v-model="form.allow_epay" />
          </div>
          <p class="promo-campaign-form__hint">
            {{ t('commerce.promo.campaign.allowEpayHint') }}
          </p>
        </el-form-item>
      </form-section>
    </el-form>
  </form-dialog>
</template>

<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { ElMessage, type FormInstance, type FormRules } from 'element-plus';
import {
  savePromoCampaign,
  type PromoBenefitType,
  type PromoCampaign,
  type PromoPricingModeScope,
  type SavePromoCampaignInput,
} from '@/api/commerce/promo';
import { BladeBusinessError } from '@/axios';
import FormDialog from '@/components/form-dialog/main.vue';
import FormSection from '@/components/form-section/main.vue';
import type { CrudMode } from '@/types/crud';
import { getAuthSession, isSessionCurrent } from '@/utils/session';
import { versionConflict } from '../adminSupport';
import { fenToYuanInput, nonNegativeYuanTextToFen, yuanTextToFen } from '../money';
import { MAX_RECHARGE_POINTS } from '../rechargePresentation';
import {
  DEFAULT_PROMO_MIN_PAYABLE_FEN,
  MAX_PROMO_MIN_PAYABLE_FEN,
  bpsToPercentText,
  discountBpsToFoldText,
  discountFoldTextToBps,
  formatMinPayableSummary,
  formatPromoBenefitSummary,
  isValidMinPayableFen,
  percentTextToBps,
  promoBenefitTypeLabel,
  promoPricingModeLabel,
} from '../promoPresentation';

interface CampaignFormState {
  id: string;
  lock_version: string;
  name: string;
  benefit_type: PromoBenefitType;
  apply_pricing_mode: PromoPricingModeScope;
  discountYuan: string;
  discountFold: string;
  maxDiscountYuan: string;
  bonusYuan: string;
  bonusPercent: string;
  maxBonusYuan: string;
  minOrderYuan: string;
  minPayableYuan: string;
  allow_stack_tier_bonus: boolean;
  allow_epay: boolean;
  total_quota: number;
  per_user_limit: number;
  validRange: [Date, Date] | null;
}

const UNSIGNED_INT_PATTERN = /^[0-9]+$/;
const MAX_AMOUNT_FEN = BigInt(MAX_PROMO_MIN_PAYABLE_FEN);

const emit = defineEmits<{
  saved: [campaign: PromoCampaign];
  conflict: [];
}>();

const { t } = useI18n();

const visible = ref(false);
const mode = ref<CrudMode>('add');
const submitting = ref(false);
const submitError = ref('');
const editingCampaign = ref<PromoCampaign | null>(null);
const formRef = ref<FormInstance>();

const createEmptyForm = (): CampaignFormState => ({
  id: '',
  lock_version: '',
  name: '',
  benefit_type: 'CASH_OFF',
  apply_pricing_mode: 'ALL',
  discountYuan: '',
  discountFold: '',
  maxDiscountYuan: '',
  bonusYuan: '',
  bonusPercent: '',
  maxBonusYuan: '',
  minOrderYuan: '',
  minPayableYuan: '1.00',
  allow_stack_tier_bonus: true,
  allow_epay: true,
  total_quota: 0,
  per_user_limit: 1,
  validRange: null,
});

const form = ref<CampaignFormState>(createEmptyForm());
const initialSnapshot = ref('');

const snapshotForm = (state: CampaignFormState) =>
  JSON.stringify({
    ...state,
    validRange: state.validRange
      ? [state.validRange[0]?.getTime() ?? null, state.validRange[1]?.getTime() ?? null]
      : null,
  });

const isDirty = computed(() => visible.value && snapshotForm(form.value) !== initialSnapshot.value);

const dialogTitle = computed(() =>
  mode.value === 'edit'
    ? t('commerce.promo.campaign.dialogEditTitle')
    : t('commerce.promo.campaign.dialogCreateTitle')
);

const occupiedQuota = computed(() => {
  const row = editingCampaign.value;
  if (!row) return 0;
  return (row.reserved_count || 0) + (row.used_count || 0);
});

const benefitTypeLocked = computed(() => {
  const row = editingCampaign.value;
  if (mode.value !== 'edit' || !row) return false;
  return (
    row.has_codes || row.reserved_count > 0 || row.used_count > 0 || row.late_committed_count > 0
  );
});

const benefitTypeOptions = computed<{ value: PromoBenefitType; label: string }[]>(() => [
  { value: 'CASH_OFF', label: promoBenefitTypeLabel('CASH_OFF') },
  { value: 'CASH_DISCOUNT', label: promoBenefitTypeLabel('CASH_DISCOUNT') },
  { value: 'BONUS_POINTS_FIXED', label: promoBenefitTypeLabel('BONUS_POINTS_FIXED') },
  { value: 'BONUS_POINTS_PCT', label: promoBenefitTypeLabel('BONUS_POINTS_PCT') },
]);

const pricingModeOptions = computed<{ value: PromoPricingModeScope; label: string }[]>(() => [
  { value: 'ALL', label: promoPricingModeLabel('ALL') },
  { value: 'PACKAGE', label: promoPricingModeLabel('PACKAGE') },
  { value: 'CUSTOM', label: promoPricingModeLabel('CUSTOM') },
]);

const liveMinPayable = computed(() => {
  const parsedFen = yuanTextToFen(form.value.minPayableYuan);
  return formatMinPayableSummary(
    parsedFen && isValidMinPayableFen(parsedFen) ? parsedFen : DEFAULT_PROMO_MIN_PAYABLE_FEN
  );
});

const liveBenefitSummary = computed(() => {
  const minOrderFen = form.value.minOrderYuan.trim()
    ? nonNegativeYuanTextToFen(form.value.minOrderYuan) ?? '0'
    : '0';
  return formatPromoBenefitSummary({
    benefit_type: form.value.benefit_type,
    discount_fen:
      form.value.benefit_type === 'CASH_OFF' ? yuanTextToFen(form.value.discountYuan) ?? '0' : '0',
    discount_bps:
      form.value.benefit_type === 'CASH_DISCOUNT'
        ? discountFoldTextToBps(form.value.discountFold) ?? 0
        : 0,
    max_discount_fen:
      form.value.benefit_type === 'CASH_DISCOUNT' && form.value.maxDiscountYuan.trim()
        ? nonNegativeYuanTextToFen(form.value.maxDiscountYuan) ?? '0'
        : '0',
    bonus_points:
      form.value.benefit_type === 'BONUS_POINTS_FIXED'
        ? yuanTextToFen(form.value.bonusYuan) ?? '0'
        : '0',
    bonus_bps:
      form.value.benefit_type === 'BONUS_POINTS_PCT'
        ? percentTextToBps(form.value.bonusPercent) ?? 0
        : 0,
    max_bonus_points:
      form.value.benefit_type === 'BONUS_POINTS_PCT' && form.value.maxBonusYuan.trim()
        ? nonNegativeYuanTextToFen(form.value.maxBonusYuan) ?? '0'
        : '0',
    min_order_amount_fen: minOrderFen,
  });
});

const rules = computed<FormRules<CampaignFormState>>(() => ({
  name: [
    {
      required: true,
      message: t('commerce.promo.campaign.validation.nameRequired'),
      trigger: 'blur',
    },
  ],
  validRange: [
    {
      validator: (_rule, value: [Date, Date] | null, callback) => {
        if (!Array.isArray(value) || value.length !== 2 || !value[0] || !value[1]) {
          callback(new Error(t('commerce.promo.campaign.validation.validRangeRequired')));
          return;
        }
        if (value[1].getTime() <= value[0].getTime()) {
          callback(new Error(t('commerce.promo.campaign.validation.validRangeInvalid')));
          return;
        }
        callback();
      },
      trigger: 'change',
    },
  ],
  total_quota: [
    {
      validator: (_rule, value: number, callback) => {
        if (!Number.isInteger(value) || value < 0) {
          callback(new Error(t('commerce.promo.campaign.validation.totalQuotaInvalid')));
          return;
        }
        if (value > 0 && value < occupiedQuota.value) {
          callback(
            new Error(
              t('commerce.promo.campaign.validation.totalQuotaBelowOccupied', {
                occupied: occupiedQuota.value,
              })
            )
          );
          return;
        }
        callback();
      },
      trigger: 'change',
    },
  ],
  per_user_limit: [
    {
      validator: (_rule, value: number, callback) => {
        if (!Number.isInteger(value) || value < 0) {
          callback(new Error(t('commerce.promo.campaign.validation.perUserLimitInvalid')));
          return;
        }
        callback();
      },
      trigger: 'change',
    },
  ],
  discountYuan: [
    {
      validator: (_rule, value: string, callback) => {
        if (form.value.benefit_type !== 'CASH_OFF') {
          callback();
          return;
        }
        const fen = yuanTextToFen(value);
        if (!fen) {
          callback(new Error(t('commerce.promo.campaign.validation.discountAmountInvalid')));
          return;
        }
        if (BigInt(fen) > MAX_AMOUNT_FEN) {
          callback(new Error(t('commerce.promo.campaign.validation.amountExceedsMax')));
          return;
        }
        callback();
      },
      trigger: 'blur',
    },
  ],
  discountFold: [
    {
      validator: (_rule, value: string, callback) => {
        if (form.value.benefit_type !== 'CASH_DISCOUNT') {
          callback();
          return;
        }
        if (discountFoldTextToBps(value) === null) {
          callback(new Error(t('commerce.promo.campaign.validation.discountFoldInvalid')));
          return;
        }
        callback();
      },
      trigger: 'blur',
    },
  ],
  maxDiscountYuan: [
    {
      validator: (_rule, value: string, callback) => {
        if (form.value.benefit_type !== 'CASH_DISCOUNT' || !value.trim()) {
          callback();
          return;
        }
        const fen = nonNegativeYuanTextToFen(value);
        if (fen === null) {
          callback(new Error(t('commerce.promo.campaign.validation.maxDiscountInvalid')));
          return;
        }
        if (BigInt(fen) > MAX_AMOUNT_FEN) {
          callback(new Error(t('commerce.promo.campaign.validation.amountExceedsMax')));
          return;
        }
        callback();
      },
      trigger: 'blur',
    },
  ],
  bonusYuan: [
    {
      validator: (_rule, value: string, callback) => {
        if (form.value.benefit_type !== 'BONUS_POINTS_FIXED') {
          callback();
          return;
        }
        const fen = yuanTextToFen(value);
        if (!fen) {
          callback(new Error(t('commerce.promo.campaign.validation.bonusPointsInvalid')));
          return;
        }
        if (BigInt(fen) > MAX_RECHARGE_POINTS) {
          callback(new Error(t('commerce.promo.campaign.validation.pointsExceedsMax')));
          return;
        }
        callback();
      },
      trigger: 'blur',
    },
  ],
  bonusPercent: [
    {
      validator: (_rule, value: string, callback) => {
        if (form.value.benefit_type !== 'BONUS_POINTS_PCT') {
          callback();
          return;
        }
        if (percentTextToBps(value) === null) {
          callback(new Error(t('commerce.promo.campaign.validation.bonusPercentInvalid')));
          return;
        }
        callback();
      },
      trigger: 'blur',
    },
  ],
  maxBonusYuan: [
    {
      validator: (_rule, value: string, callback) => {
        if (form.value.benefit_type !== 'BONUS_POINTS_PCT' || !value.trim()) {
          callback();
          return;
        }
        const fen = nonNegativeYuanTextToFen(value);
        if (fen === null) {
          callback(new Error(t('commerce.promo.campaign.validation.maxBonusPointsInvalid')));
          return;
        }
        if (BigInt(fen) > MAX_RECHARGE_POINTS) {
          callback(new Error(t('commerce.promo.campaign.validation.pointsExceedsMax')));
          return;
        }
        callback();
      },
      trigger: 'blur',
    },
  ],
  minOrderYuan: [
    {
      validator: (_rule, value: string, callback) => {
        if (!value.trim()) {
          callback();
          return;
        }
        const fen = nonNegativeYuanTextToFen(value);
        if (fen === null) {
          callback(new Error(t('commerce.promo.campaign.validation.minOrderInvalid')));
          return;
        }
        if (BigInt(fen) > MAX_AMOUNT_FEN) {
          callback(new Error(t('commerce.promo.campaign.validation.amountExceedsMax')));
          return;
        }
        callback();
      },
      trigger: 'blur',
    },
  ],
  minPayableYuan: [
    {
      validator: (_rule, value: string, callback) => {
        const fen = yuanTextToFen(value);
        if (!fen || !isValidMinPayableFen(fen)) {
          callback(new Error(t('commerce.promo.campaign.validation.minPayableInvalid')));
          return;
        }
        callback();
      },
      trigger: 'blur',
    },
  ],
}));

const handleBenefitTypeChange = () => {
  form.value.discountYuan = '';
  form.value.discountFold = '';
  form.value.maxDiscountYuan = '';
  form.value.bonusYuan = '';
  form.value.bonusPercent = '';
  form.value.maxBonusYuan = '';
  formRef.value?.clearValidate([
    'discountYuan',
    'discountFold',
    'maxDiscountYuan',
    'bonusYuan',
    'bonusPercent',
    'maxBonusYuan',
  ]);
};

const handleCloseReset = () => {
  editingCampaign.value = null;
  submitError.value = '';
  form.value = createEmptyForm();
  initialSnapshot.value = snapshotForm(form.value);
  formRef.value?.clearValidate();
};

const openCreate = () => {
  mode.value = 'add';
  editingCampaign.value = null;
  submitError.value = '';
  form.value = createEmptyForm();
  initialSnapshot.value = snapshotForm(form.value);
  visible.value = true;
  void nextTick(() => formRef.value?.clearValidate());
};

const openEdit = (campaign: PromoCampaign) => {
  mode.value = 'edit';
  editingCampaign.value = campaign;
  submitError.value = '';
  const startDate = new Date(campaign.valid_from);
  const endDate = new Date(campaign.valid_to);
  const validRange: [Date, Date] | null =
    Number.isFinite(startDate.getTime()) && Number.isFinite(endDate.getTime())
      ? [startDate, endDate]
      : null;

  const isPositiveStr = (raw: string) => UNSIGNED_INT_PATTERN.test(raw) && BigInt(raw) > 0n;

  form.value = {
    id: campaign.id,
    lock_version: campaign.lock_version,
    name: campaign.name,
    benefit_type: campaign.benefit_type,
    apply_pricing_mode: campaign.apply_pricing_mode,
    discountYuan:
      campaign.benefit_type === 'CASH_OFF' && isPositiveStr(campaign.discount_fen)
        ? fenToYuanInput(campaign.discount_fen)
        : '',
    discountFold:
      campaign.benefit_type === 'CASH_DISCOUNT' && campaign.discount_bps > 0
        ? discountBpsToFoldText(campaign.discount_bps)
        : '',
    maxDiscountYuan:
      campaign.benefit_type === 'CASH_DISCOUNT' && isPositiveStr(campaign.max_discount_fen)
        ? fenToYuanInput(campaign.max_discount_fen)
        : '',
    bonusYuan:
      campaign.benefit_type === 'BONUS_POINTS_FIXED' && isPositiveStr(campaign.bonus_points)
        ? fenToYuanInput(campaign.bonus_points)
        : '',
    bonusPercent:
      campaign.benefit_type === 'BONUS_POINTS_PCT' && campaign.bonus_bps > 0
        ? bpsToPercentText(campaign.bonus_bps)
        : '',
    maxBonusYuan:
      campaign.benefit_type === 'BONUS_POINTS_PCT' && isPositiveStr(campaign.max_bonus_points)
        ? fenToYuanInput(campaign.max_bonus_points)
        : '',
    minOrderYuan: isPositiveStr(campaign.min_order_amount_fen)
      ? fenToYuanInput(campaign.min_order_amount_fen)
      : '',
    minPayableYuan: fenToYuanInput(campaign.min_payable_fen) || '1.00',
    allow_stack_tier_bonus: campaign.allow_stack_tier_bonus,
    allow_epay: campaign.allow_epay,
    total_quota: campaign.total_quota,
    per_user_limit: campaign.per_user_limit,
    validRange,
  };
  initialSnapshot.value = snapshotForm(form.value);
  visible.value = true;
  void nextTick(() => formRef.value?.clearValidate());
};

const buildSubmitPayload = (): SavePromoCampaignInput | null => {
  const range = form.value.validRange;
  const minPayableFen = yuanTextToFen(form.value.minPayableYuan);
  if (!range || !minPayableFen || !isValidMinPayableFen(minPayableFen)) return null;

  const minOrderFen = form.value.minOrderYuan.trim()
    ? nonNegativeYuanTextToFen(form.value.minOrderYuan)
    : '0';
  if (minOrderFen === null) return null;

  const payload: SavePromoCampaignInput = {
    ...(mode.value === 'edit' ? { id: form.value.id, lock_version: form.value.lock_version } : {}),
    name: form.value.name.trim(),
    benefit_type: form.value.benefit_type,
    apply_pricing_mode: form.value.apply_pricing_mode,
    min_order_amount_fen: minOrderFen,
    min_payable_fen: minPayableFen,
    allow_stack_tier_bonus: form.value.allow_stack_tier_bonus,
    allow_epay: form.value.allow_epay,
    total_quota: form.value.total_quota,
    per_user_limit: form.value.per_user_limit,
    valid_from: range[0].toISOString(),
    valid_to: range[1].toISOString(),
  };

  switch (form.value.benefit_type) {
    case 'CASH_OFF': {
      const discountFen = yuanTextToFen(form.value.discountYuan);
      if (!discountFen) return null;
      payload.discount_fen = discountFen;
      break;
    }
    case 'CASH_DISCOUNT': {
      const discountBps = discountFoldTextToBps(form.value.discountFold);
      if (discountBps === null) return null;
      payload.discount_bps = discountBps;
      if (form.value.maxDiscountYuan.trim()) {
        const capFen = nonNegativeYuanTextToFen(form.value.maxDiscountYuan);
        if (capFen === null) return null;
        payload.max_discount_fen = capFen;
      }
      break;
    }
    case 'BONUS_POINTS_FIXED': {
      const bonusFen = yuanTextToFen(form.value.bonusYuan);
      if (!bonusFen || BigInt(bonusFen) > MAX_RECHARGE_POINTS) return null;
      payload.bonus_points = bonusFen;
      break;
    }
    case 'BONUS_POINTS_PCT': {
      const bonusBps = percentTextToBps(form.value.bonusPercent);
      if (bonusBps === null) return null;
      payload.bonus_bps = bonusBps;
      if (form.value.maxBonusYuan.trim()) {
        const capFen = nonNegativeYuanTextToFen(form.value.maxBonusYuan);
        if (capFen === null || BigInt(capFen) > MAX_RECHARGE_POINTS) return null;
        payload.max_bonus_points = capFen;
      }
      break;
    }
  }

  return payload;
};

const handleSubmit = async () => {
  if (submitting.value || !formRef.value) return;
  submitError.value = '';
  try {
    await formRef.value.validate();
  } catch {
    return;
  }

  const payload = buildSubmitPayload();
  if (!payload) return;

  const generation = getAuthSession()?.generation;
  submitting.value = true;
  try {
    const saved = await savePromoCampaign(payload, { silentError: true });
    if (generation && !isSessionCurrent(generation)) return;
    ElMessage.success(t('commerce.promo.campaign.saved'));
    visible.value = false;
    handleCloseReset();
    emit('saved', saved);
  } catch (error) {
    if (generation && !isSessionCurrent(generation)) return;
    if (error instanceof BladeBusinessError && versionConflict(error)) {
      submitError.value = t('commerce.promo.campaign.versionConflict');
      emit('conflict');
      return;
    }
    submitError.value =
      error instanceof BladeBusinessError ? error.message : t('errors.api.saveFailed');
  } finally {
    submitting.value = false;
  }
};

defineExpose({
  openCreate,
  openEdit,
});
</script>

<style scoped lang="scss">
.promo-campaign-form__alert {
  margin-bottom: var(--saber-space-4);
}

.promo-campaign-form__full {
  grid-column: 1 / -1;
}

.promo-campaign-form__full-input,
.promo-campaign-form__date-range {
  width: 100%;
  max-width: 100%;
  box-sizing: border-box;
}

.promo-campaign-form__radio-group {
  display: flex;
  flex-wrap: wrap;
  max-width: 100%;
}

.promo-campaign-form__hint {
  margin: var(--saber-space-1) 0 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.promo-campaign-form__hint--warn {
  color: var(--el-color-warning);
}

.promo-campaign-form__switch-row {
  display: flex;
  align-items: center;
  min-height: var(--saber-control-height);
}

.promo-campaign-form__preview {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
  padding: var(--saber-space-3) var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-control);
  background: var(--saber-surface-muted);
}

.promo-campaign-form__preview-label {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
}

.promo-campaign-form__preview-values {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.promo-campaign-form__preview-summary {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
  font-weight: 600;
}
</style>
