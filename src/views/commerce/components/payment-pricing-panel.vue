<template>
  <section class="payment-pricing-panel" :aria-label="t('commerce.payment.tabs.pricing')">
    <div class="payment-pricing-panel__main">
      <article class="payment-policy-card">
        <header class="payment-policy-card__header">
          <div class="payment-policy-card__heading">
            <div class="payment-policy-card__title-row">
              <h2 class="payment-policy-card__title">
                {{ t('commerce.payment.customPolicy.title') }}
              </h2>
              <el-tag
                :type="policyDraft.enabled ? 'success' : 'info'"
                size="small"
                :effect="policyDraft.enabled ? 'light' : 'plain'"
              >
                {{
                  t(policyDraft.enabled ? 'commerce.payment.enabled' : 'commerce.payment.disabled')
                }}
              </el-tag>
            </div>
            <p class="payment-policy-card__desc">{{ t('commerce.payment.customPolicy.desc') }}</p>
          </div>
          <el-switch
            v-model="policyDraft.enabled"
            :disabled="!canEdit || busy || reloadRequired || policySaving"
            :aria-label="t('commerce.payment.customPolicy.enabledLabel')"
          />
        </header>

        <div class="payment-policy-card__body">
          <div class="payment-policy-card__grid">
            <div class="payment-policy-card__field">
              <label class="payment-policy-card__label">
                {{ t('commerce.payment.customPolicy.pointsPerYuan') }}
              </label>
              <el-input
                v-model.trim="policyDraft.points_per_yuan"
                class="saber-mono"
                inputmode="numeric"
                maxlength="8"
                :disabled="!canEdit || busy || reloadRequired || policySaving"
              />
              <span
                v-if="policyValidation.pointsPerYuanError"
                class="payment-policy-card__error"
              >
                {{ policyValidation.pointsPerYuanError }}
              </span>
              <span v-else class="payment-policy-card__hint">
                {{ t('commerce.payment.customPolicy.pointsPerYuanHint') }}
              </span>
            </div>

            <div class="payment-policy-card__field">
              <label class="payment-policy-card__label">
                {{ t('commerce.payment.customPolicy.minAmountYuan') }}
              </label>
              <el-input
                v-model.trim="policyDraft.minYuan"
                class="saber-mono"
                inputmode="decimal"
                maxlength="12"
                :disabled="!canEdit || busy || reloadRequired || policySaving"
              >
                <template #prefix>¥</template>
              </el-input>
              <span v-if="policyValidation.minError" class="payment-policy-card__error">
                {{ policyValidation.minError }}
              </span>
            </div>

            <div class="payment-policy-card__field">
              <label class="payment-policy-card__label">
                {{ t('commerce.payment.customPolicy.maxAmountYuan') }}
              </label>
              <el-input
                v-model.trim="policyDraft.maxYuan"
                class="saber-mono"
                inputmode="decimal"
                maxlength="12"
                :disabled="!canEdit || busy || reloadRequired || policySaving"
              >
                <template #prefix>¥</template>
              </el-input>
              <span v-if="policyValidation.maxError" class="payment-policy-card__error">
                {{ policyValidation.maxError }}
              </span>
            </div>
          </div>

          <div class="payment-policy-card__toggles">
            <div class="payment-policy-card__toggle-box">
              <div class="payment-policy-card__toggle-copy">
                <span class="payment-policy-card__toggle-title">
                  {{ t('commerce.payment.customPolicy.integerYuanOnly') }}
                </span>
                <span class="payment-policy-card__hint">
                  {{ t('commerce.payment.customPolicy.integerYuanOnlyHint') }}
                </span>
              </div>
              <el-switch
                v-model="policyDraft.integer_yuan_only"
                :disabled="!canEdit || busy || reloadRequired || policySaving"
              />
            </div>

            <div class="payment-policy-card__toggle-box">
              <div class="payment-policy-card__toggle-copy">
                <span class="payment-policy-card__toggle-title">
                  {{ t('commerce.payment.customPolicy.applyTierBonus') }}
                </span>
                <span class="payment-policy-card__hint">
                  {{ t('commerce.payment.customPolicy.applyTierBonusHint') }}
                </span>
              </div>
              <el-switch
                v-model="policyDraft.apply_tier_bonus"
                :disabled="!canEdit || busy || reloadRequired || policySaving"
              />
            </div>
          </div>

          <div class="payment-policy-card__quick">
            <div class="payment-policy-card__quick-head">
              <label class="payment-policy-card__label">
                {{ t('commerce.payment.customPolicy.quickAmounts') }}
              </label>
              <span class="payment-policy-card__hint">
                {{ t('commerce.payment.customPolicy.quickAmountsHint') }}
              </span>
            </div>

            <div class="payment-policy-card__quick-pills">
              <el-tag
                v-for="fen in policyDraft.quickAmountsFen"
                :key="fen"
                class="saber-mono"
                :closable="canEdit && !busy && !reloadRequired && !policySaving"
                effect="plain"
                @close="removeQuickAmount(fen)"
              >
                ¥{{ fenToYuanInput(fen) }}
              </el-tag>
              <span v-if="!policyDraft.quickAmountsFen.length" class="payment-policy-card__hint">
                {{ t('common.noData') }}
              </span>
            </div>

            <div v-if="canEdit" class="payment-policy-card__quick-adder">
              <el-input
                v-model.trim="quickAmountInput"
                class="payment-policy-card__quick-input saber-mono"
                inputmode="decimal"
                maxlength="12"
                :placeholder="t('commerce.payment.customPolicy.quickAmountPlaceholder')"
                :disabled="
                  busy ||
                  reloadRequired ||
                  policySaving ||
                  policyDraft.quickAmountsFen.length >= MAX_QUICK_AMOUNTS
                "
                @keyup.enter="addQuickAmount"
              >
                <template #prefix>¥</template>
              </el-input>
              <el-button
                :icon="Plus"
                :disabled="
                  busy ||
                  reloadRequired ||
                  policySaving ||
                  policyDraft.quickAmountsFen.length >= MAX_QUICK_AMOUNTS
                "
                @click="addQuickAmount"
              >
                {{ t('commerce.payment.customPolicy.addQuickAmount') }}
              </el-button>
            </div>

            <span
              v-if="quickAmountError || policyValidation.quickError"
              class="payment-policy-card__error"
            >
              {{ quickAmountError || policyValidation.quickError }}
            </span>
          </div>
        </div>

        <footer v-if="canEdit" class="payment-policy-card__footer">
          <span class="payment-policy-card__revision saber-mono">
            {{
              t('commerce.payment.revisionBadge', {
                revision: settings.custom_policy?.revision || '0',
              })
            }}
          </span>
          <el-button
            type="primary"
            size="small"
            :loading="policySaving"
            :disabled="!canSavePolicy"
            @click="submitPolicy"
          >
            {{ t('commerce.payment.customPolicy.savePolicy') }}
          </el-button>
        </footer>
      </article>

      <list-panel :title="t('commerce.payment.packagePanel.title')">
        <template #actions>
          <el-tag type="info" size="small" effect="plain">
            {{ t('commerce.payment.packagePanel.count', { count: sortedPackages.length }) }}
          </el-tag>
          <el-radio-group v-model="packageView" size="small">
            <el-radio-button value="cards">
              <span class="payment-pricing-panel__view-option">
                <el-icon><Grid /></el-icon>
                <span>{{ t('commerce.payment.packagePanel.viewCard') }}</span>
              </span>
            </el-radio-button>
            <el-radio-button value="table">
              <span class="payment-pricing-panel__view-option">
                <el-icon><List /></el-icon>
                <span>{{ t('commerce.payment.packagePanel.viewTable') }}</span>
              </span>
            </el-radio-button>
          </el-radio-group>
          <el-button
            v-if="canEdit"
            type="primary"
            :icon="Plus"
            :disabled="busy || reloadRequired || Boolean(togglingPackageId)"
            @click="openPackageDialog()"
          >
            {{ t('commerce.payment.addPackage') }}
          </el-button>
        </template>

        <div v-if="!sortedPackages.length" class="payment-packages-empty">
          <p class="payment-packages-empty__text">{{ t('commerce.payment.packagePanel.empty') }}</p>
          <el-button
            v-if="canEdit"
            type="primary"
            :icon="Plus"
            :disabled="busy || reloadRequired"
            @click="openPackageDialog()"
          >
            {{ t('commerce.payment.addPackage') }}
          </el-button>
        </div>

        <div v-else-if="packageView === 'cards'" class="payment-packages-grid">
          <article
            v-for="pkg in sortedPackages"
            :key="pkg.id"
            class="payment-package-card"
            :class="{ 'payment-package-card--disabled': !pkg.enabled }"
          >
            <header class="payment-package-card__head">
              <div class="payment-package-card__title-group">
                <div class="payment-package-card__title-row">
                  <h3 class="payment-package-card__name">{{ pkg.name }}</h3>
                  <el-tag v-if="pkg.badge" type="primary" size="small" effect="light">
                    {{ pkg.badge }}
                  </el-tag>
                </div>
                <span class="payment-package-card__sort saber-mono">
                  {{ t('commerce.common.sort') }} {{ pkg.sort }}
                </span>
              </div>
              <el-switch
                v-if="canEdit"
                :model-value="pkg.enabled"
                :loading="togglingPackageId === pkg.id"
                :disabled="busy || reloadRequired || Boolean(togglingPackageId)"
                @change="value => togglePackageEnabled(pkg, Boolean(value))"
              />
              <el-tag v-else :type="pkg.enabled ? 'success' : 'info'" size="small" effect="plain">
                {{ t(pkg.enabled ? 'commerce.payment.enabled' : 'commerce.payment.disabled') }}
              </el-tag>
            </header>

            <div class="payment-package-card__metrics">
              <div class="payment-package-card__price-block">
                <span class="payment-package-card__yuan saber-mono">
                  {{ formatRechargeMoney(pkg.amount_fen) }}
                </span>
                <span class="payment-package-card__fen saber-mono">
                  {{ t('commerce.payment.packagePanel.underlyingFen', { fen: pkg.amount_fen }) }}
                </span>
              </div>

              <div class="payment-package-card__points-block">
                <span class="payment-package-card__points saber-mono">
                  {{ formatPoints(pkg.points) }} {{ t('commerce.common.pointsUnit') }}
                </span>
                <el-tag
                  v-if="packageBonus(pkg).bonusPoints !== '0'"
                  type="success"
                  size="small"
                  effect="light"
                  class="saber-mono"
                >
                  {{
                    t('commerce.payment.packagePanel.bonusSummary', {
                      points: formatPoints(packageBonus(pkg).bonusPoints),
                      percent: packageBonus(pkg).bonusPercent,
                    })
                  }}
                </el-tag>
                <span v-else class="payment-package-card__rate-note saber-mono">
                  {{
                    t('commerce.payment.packagePanel.baseRateSummary', {
                      rate: effectiveRateLabel(pkg.amount_fen, pkg.points),
                    })
                  }}
                </span>
              </div>
            </div>

            <footer v-if="canEdit" class="payment-package-card__footer">
              <span class="payment-package-card__revision saber-mono">
                {{ t('commerce.payment.revisionBadge', { revision: pkg.revision }) }}
              </span>
              <el-button
                type="primary"
                link
                :icon="Edit"
                :disabled="busy || reloadRequired || Boolean(togglingPackageId)"
                @click="openPackageDialog(pkg)"
              >
                {{ t('common.edit') }}
              </el-button>
            </footer>
          </article>
        </div>

        <el-table v-else :data="sortedPackages" row-key="id">
          <el-table-column :label="t('commerce.payment.name')" min-width="180">
            <template #default="{ row }">
              <div class="payment-packages-table__name">
                <span>{{ row.name }}</span>
                <el-tag v-if="row.badge" type="primary" size="small" effect="light">
                  {{ row.badge }}
                </el-tag>
              </div>
            </template>
          </el-table-column>

          <el-table-column :label="t('commerce.payment.price')" min-width="140">
            <template #default="{ row }">
              <div class="payment-packages-table__stack">
                <span class="saber-mono">{{ formatRechargeMoney(row.amount_fen) }}</span>
                <span class="payment-packages-table__sub saber-mono">
                  {{ t('commerce.payment.packagePanel.underlyingFen', { fen: row.amount_fen }) }}
                </span>
              </div>
            </template>
          </el-table-column>

          <el-table-column :label="t('commerce.payment.points')" min-width="185">
            <template #default="{ row }">
              <div class="payment-packages-table__stack">
                <span class="saber-mono">
                  {{ formatPoints(row.points) }} {{ t('commerce.common.pointsUnit') }}
                </span>
                <el-tag
                  v-if="packageBonus(row as RechargePackage).bonusPoints !== '0'"
                  type="success"
                  size="small"
                  effect="light"
                  class="saber-mono"
                >
                  {{
                    t('commerce.payment.packagePanel.bonusSummary', {
                      points: formatPoints(packageBonus(row as RechargePackage).bonusPoints),
                      percent: packageBonus(row as RechargePackage).bonusPercent,
                    })
                  }}
                </el-tag>
              </div>
            </template>
          </el-table-column>

          <el-table-column :label="t('commerce.common.sort')" min-width="85">
            <template #default="{ row }">
              <span class="saber-mono">{{ row.sort }}</span>
            </template>
          </el-table-column>

          <el-table-column :label="t('common.status')" min-width="105">
            <template #default="{ row }">
              <el-switch
                v-if="canEdit"
                :model-value="row.enabled"
                :loading="togglingPackageId === row.id"
                :disabled="busy || reloadRequired || Boolean(togglingPackageId)"
                @change="value => togglePackageEnabled(row as RechargePackage, Boolean(value))"
              />
              <el-tag v-else :type="row.enabled ? 'success' : 'info'" size="small" effect="plain">
                {{ t(row.enabled ? 'commerce.payment.enabled' : 'commerce.payment.disabled') }}
              </el-tag>
            </template>
          </el-table-column>

          <el-table-column
            v-if="canEdit"
            :label="t('common.actions')"
            width="95"
            fixed="right"
            align="center"
          >
            <template #default="{ row }">
              <el-button
                type="primary"
                link
                :disabled="busy || reloadRequired || Boolean(togglingPackageId)"
                @click="openPackageDialog(row as RechargePackage)"
              >
                {{ t('common.edit') }}
              </el-button>
            </template>
          </el-table-column>
        </el-table>
      </list-panel>
    </div>

    <div class="payment-pricing-panel__preview">
      <payment-buyer-preview :settings="previewSettings" />
    </div>

    <form-dialog
      v-model="packageDialogOpen"
      size="sm"
      :mode="packageDraft.id ? 'edit' : 'add'"
      :entity-name="t('commerce.payment.dialog.package')"
      :submitting="packageSubmitting"
      :dirty="packageDirty"
      :confirm-disabled="reloadRequired"
      destroy-on-close
      @confirm="submitPackage"
    >
      <el-form
        ref="packageFormRef"
        :model="packageDraft"
        :rules="packageRules"
        label-position="top"
        autocomplete="off"
      >
        <form-section :columns="2">
          <el-form-item :label="t('commerce.payment.name')" prop="name">
            <el-input v-model="packageDraft.name" maxlength="100" />
          </el-form-item>

          <el-form-item :label="t('commerce.payment.packagePanel.priceYuan')" prop="yuanInput">
            <el-input
              v-model.trim="packageDraft.yuanInput"
              class="saber-mono"
              inputmode="decimal"
              maxlength="12"
              :placeholder="t('commerce.payment.packagePanel.priceYuanPlaceholder')"
            >
              <template #prefix>¥</template>
            </el-input>
            <span v-if="parsedDialogFen" class="payment-package-dialog__hint saber-mono">
              {{ t('commerce.payment.packagePanel.underlyingFen', { fen: parsedDialogFen }) }}
            </span>
          </el-form-item>

          <el-form-item :label="t('commerce.payment.points')" prop="points">
            <el-input
              v-model.trim="packageDraft.points"
              class="saber-mono"
              inputmode="numeric"
              maxlength="17"
            />
          </el-form-item>

          <el-form-item :label="t('commerce.payment.packagePanel.badge')" prop="badge">
            <el-input
              v-model="packageDraft.badge"
              maxlength="12"
              :placeholder="t('commerce.payment.packagePanel.badgePlaceholder')"
            />
            <span class="payment-package-dialog__hint saber-mono">
              {{ dialogBadgeStats.chars }}/12 · {{ dialogBadgeStats.bytes }}/32 B
            </span>
          </el-form-item>

          <el-form-item :label="t('commerce.common.sort')" prop="sort">
            <el-input-number
              v-model="packageDraft.sort"
              :min="0"
              :max="2147483647"
              :precision="0"
            />
          </el-form-item>

          <el-form-item :label="t('common.status')">
            <el-switch
              v-model="packageDraft.enabled"
              :active-text="
                t(packageDraft.enabled ? 'commerce.payment.enabled' : 'commerce.payment.disabled')
              "
            />
          </el-form-item>
        </form-section>

        <div v-if="dialogCalculation" class="payment-package-dialog__preview">
          <span class="payment-package-dialog__rate saber-mono">
            {{
              t('commerce.payment.packagePanel.baseRateSummary', {
                rate: dialogCalculation.effectiveRate,
              })
            }}
          </span>
          <el-tag
            v-if="dialogCalculation.bonus.bonusPoints !== '0'"
            type="success"
            size="small"
            effect="light"
            class="saber-mono"
          >
            {{
              t('commerce.payment.packagePanel.bonusSummary', {
                points: formatPoints(dialogCalculation.bonus.bonusPoints),
                percent: dialogCalculation.bonus.bonusPercent,
              })
            }}
          </el-tag>
          <span v-else class="payment-package-dialog__no-bonus">
            {{ t('commerce.payment.packagePanel.noBonusHint') }}
          </span>
        </div>
      </el-form>
    </form-dialog>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ElMessage, type FormInstance, type FormRules } from 'element-plus';
import { Edit, Grid, List, Plus } from '@element-plus/icons-vue';
import { BladeBusinessError } from '@/axios';
import {
  saveCustomRechargePolicy,
  saveRechargePackage,
  type CustomRechargePolicy,
  type PaymentSettings,
  type RechargePackage,
} from '@/api/commerce/payment';
import FormDialog from '@/components/form-dialog/main.vue';
import FormSection from '@/components/form-section/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import { getAuthSession, isSessionCurrent } from '@/utils/session';
import { versionConflict } from '../adminSupport';
import {
  MAX_RECHARGE_POINTS,
  calculatePackageBonus,
  fenToYuanInput,
  formatRechargeMoney,
  yuanTextToFen,
} from '../rechargePresentation';
import { formatPoints } from '../selfServicePresentation';
import PaymentBuyerPreview from './payment-buyer-preview.vue';

interface PolicyDraft {
  enabled: boolean;
  points_per_yuan: string;
  minYuan: string;
  maxYuan: string;
  integer_yuan_only: boolean;
  apply_tier_bonus: boolean;
  quickAmountsFen: string[];
}

interface PackageDraft {
  id?: string;
  name: string;
  yuanInput: string;
  points: string;
  badge: string;
  sort: number;
  enabled: boolean;
  revision: string;
}

const MIN_CUSTOM_FEN = 100n;
const MAX_AMOUNT_FEN = 100000000n;
const MAX_POINTS_PER_YUAN = 10000000n;
const MAX_QUICK_AMOUNTS = 6;
const MAX_BADGE_CHARS = 12;
const MAX_BADGE_BYTES = 32;
const POSITIVE_INT_PATTERN = /^[1-9][0-9]*$/;

const props = defineProps<{
  settings: PaymentSettings;
  canEdit: boolean;
  busy: boolean;
  reloadRequired: boolean;
}>();

const emit = defineEmits<{
  savedPolicy: [policy: CustomRechargePolicy];
  savedPackage: [pkg: RechargePackage];
  conflict: [];
}>();

const { t } = useI18n();

const createPolicyDraft = (policy?: CustomRechargePolicy): PolicyDraft => ({
  enabled: policy?.enabled ?? false,
  points_per_yuan: policy?.points_per_yuan || '100',
  minYuan: fenToYuanInput(policy?.min_amount_fen || '500'),
  maxYuan: fenToYuanInput(policy?.max_amount_fen || '500000'),
  integer_yuan_only: policy?.integer_yuan_only ?? true,
  apply_tier_bonus: policy?.apply_tier_bonus ?? true,
  quickAmountsFen: [...(policy?.quick_amounts_fen ?? [])],
});

const policyDraft = ref<PolicyDraft>(createPolicyDraft(props.settings.custom_policy));
const quickAmountInput = ref('');
const quickAmountError = ref('');
const policySaving = ref(false);

const packageView = ref<'cards' | 'table'>('cards');
const togglingPackageId = ref<string | null>(null);
const packageDialogOpen = ref(false);
const packageSubmitting = ref(false);
const packageFormRef = ref<FormInstance>();

const emptyPackageDraft = (): PackageDraft => ({
  name: '',
  yuanInput: '',
  points: '',
  badge: '',
  sort: 0,
  enabled: true,
  revision: '0',
});

const packageDraft = ref<PackageDraft>(emptyPackageDraft());
const initialPackageSnapshot = ref('');
const lastSyncedPolicySnapshot = ref(JSON.stringify(props.settings.custom_policy ?? null));

watch(
  () => props.settings.custom_policy,
  next => {
    const serialized = JSON.stringify(next ?? null);
    if (serialized === lastSyncedPolicySnapshot.value) return;
    lastSyncedPolicySnapshot.value = serialized;
    policyDraft.value = createPolicyDraft(next);
    quickAmountError.value = '';
  },
  { deep: true }
);

watch(packageDialogOpen, opened => {
  if (!opened) {
    packageDraft.value = emptyPackageDraft();
    initialPackageSnapshot.value = '';
  }
});

const sortFenAsc = (values: string[]) =>
  [...values].sort((left, right) => {
    const a = BigInt(left);
    const b = BigInt(right);
    return a < b ? -1 : a > b ? 1 : 0;
  });

const policyValidation = computed(() => {
  const draft = policyDraft.value;
  let pointsPerYuanError = '';
  let minError = '';
  let maxError = '';
  let quickError = '';

  const rateRaw = draft.points_per_yuan.trim();
  const rateValid =
    POSITIVE_INT_PATTERN.test(rateRaw) &&
    BigInt(rateRaw) >= 1n &&
    BigInt(rateRaw) <= MAX_POINTS_PER_YUAN;
  if (!rateValid) {
    pointsPerYuanError = t('commerce.payment.customPolicy.invalidPointsPerYuan');
  }

  const minFen = yuanTextToFen(draft.minYuan);
  if (minFen === null) {
    minError = t('commerce.payment.customPolicy.invalidYuanAmount');
  } else if (BigInt(minFen) < MIN_CUSTOM_FEN) {
    minError = t('commerce.payment.customPolicy.invalidMinAmount');
  } else if (draft.integer_yuan_only && BigInt(minFen) % 100n !== 0n) {
    minError = t('commerce.payment.customPolicy.boundsIntegerRequired');
  }

  const maxFen = yuanTextToFen(draft.maxYuan);
  if (maxFen === null) {
    maxError = t('commerce.payment.customPolicy.invalidYuanAmount');
  } else if (
    BigInt(maxFen) > MAX_AMOUNT_FEN ||
    (minFen !== null && BigInt(maxFen) < BigInt(minFen))
  ) {
    maxError = t('commerce.payment.customPolicy.invalidMaxAmount');
  } else if (draft.integer_yuan_only && BigInt(maxFen) % 100n !== 0n) {
    maxError = t('commerce.payment.customPolicy.boundsIntegerRequired');
  }

  if (draft.quickAmountsFen.length > MAX_QUICK_AMOUNTS) {
    quickError = t('commerce.payment.customPolicy.quickAmountMaxReached');
  } else {
    for (const fen of draft.quickAmountsFen) {
      if (!POSITIVE_INT_PATTERN.test(fen)) {
        quickError = t('commerce.payment.customPolicy.invalidYuanAmount');
        break;
      }
      const value = BigInt(fen);
      if (draft.integer_yuan_only && value % 100n !== 0n) {
        quickError = t('commerce.payment.customPolicy.quickAmountIntegerRequired');
        break;
      }
      if (minFen !== null && maxFen !== null && (value < BigInt(minFen) || value > BigInt(maxFen))) {
        quickError = t('commerce.payment.customPolicy.quickAmountOutOfRange');
        break;
      }
    }
  }

  return {
    valid: !pointsPerYuanError && !minError && !maxError && !quickError,
    minFen,
    maxFen,
    pointsPerYuanError,
    minError,
    maxError,
    quickError,
  };
});

const policyDirty = computed(() => {
  const saved = props.settings.custom_policy;
  const draft = policyDraft.value;
  if (!saved) return true;
  const minFen = policyValidation.value.minFen ?? draft.minYuan;
  const maxFen = policyValidation.value.maxFen ?? draft.maxYuan;
  return (
    draft.enabled !== saved.enabled ||
    draft.points_per_yuan.trim() !== saved.points_per_yuan ||
    minFen !== saved.min_amount_fen ||
    maxFen !== saved.max_amount_fen ||
    draft.integer_yuan_only !== saved.integer_yuan_only ||
    draft.apply_tier_bonus !== saved.apply_tier_bonus ||
    JSON.stringify(draft.quickAmountsFen) !== JSON.stringify(saved.quick_amounts_fen ?? [])
  );
});

const canSavePolicy = computed(
  () =>
    props.canEdit &&
    !props.busy &&
    !props.reloadRequired &&
    !policySaving.value &&
    policyDirty.value &&
    policyValidation.value.valid
);

const activePointsPerYuan = computed(() => {
  if (!policyValidation.value.pointsPerYuanError) {
    return policyDraft.value.points_per_yuan.trim();
  }
  return props.settings.custom_policy?.points_per_yuan || '100';
});

const previewSettings = computed<PaymentSettings>(() => {
  const base = props.settings.custom_policy;
  const draft = policyDraft.value;
  const validation = policyValidation.value;
  const nextPolicy: CustomRechargePolicy = {
    enabled: draft.enabled,
    points_per_yuan: validation.pointsPerYuanError
      ? base?.points_per_yuan || '100'
      : draft.points_per_yuan.trim(),
    min_amount_fen:
      !validation.minError && validation.minFen
        ? validation.minFen
        : base?.min_amount_fen || '500',
    max_amount_fen:
      !validation.maxError && validation.maxFen
        ? validation.maxFen
        : base?.max_amount_fen || '500000',
    integer_yuan_only: draft.integer_yuan_only,
    apply_tier_bonus: draft.apply_tier_bonus,
    quick_amounts_fen: validation.quickError
      ? [...(base?.quick_amounts_fen ?? [])]
      : [...draft.quickAmountsFen],
    revision: base?.revision || '0',
  };
  return {
    ...props.settings,
    custom_policy: nextPolicy,
  };
});

const sortedPackages = computed(() =>
  [...(props.settings.packages ?? [])].sort(
    (left, right) =>
      left.sort - right.sort || left.id.localeCompare(right.id, undefined, { numeric: true })
  )
);

const packageBonus = (pkg: Pick<RechargePackage, 'amount_fen' | 'points'>) =>
  calculatePackageBonus(pkg, activePointsPerYuan.value);

const effectiveRateLabel = (amountFen: string, points: string) => {
  if (!POSITIVE_INT_PATTERN.test(amountFen) || !POSITIVE_INT_PATTERN.test(points)) return '—';
  const fen = BigInt(amountFen);
  const pts = BigInt(points);
  if (fen <= 0n || pts <= 0n) return '—';
  const tenths = (pts * 1000n) / fen;
  const whole = tenths / 10n;
  const rem = tenths % 10n;
  return rem === 0n ? formatPoints(whole.toString()) : `${formatPoints(whole.toString())}.${rem}`;
};

const addQuickAmount = () => {
  quickAmountError.value = '';
  if (policyDraft.value.quickAmountsFen.length >= MAX_QUICK_AMOUNTS) {
    quickAmountError.value = t('commerce.payment.customPolicy.quickAmountMaxReached');
    return;
  }
  const fen = yuanTextToFen(quickAmountInput.value);
  if (fen === null) {
    quickAmountError.value = t('commerce.payment.customPolicy.invalidYuanAmount');
    return;
  }
  const value = BigInt(fen);
  if (policyDraft.value.integer_yuan_only && value % 100n !== 0n) {
    quickAmountError.value = t('commerce.payment.customPolicy.quickAmountIntegerRequired');
    return;
  }
  const minFen = policyValidation.value.minFen;
  const maxFen = policyValidation.value.maxFen;
  if (minFen !== null && maxFen !== null && (value < BigInt(minFen) || value > BigInt(maxFen))) {
    quickAmountError.value = t('commerce.payment.customPolicy.quickAmountOutOfRange');
    return;
  }
  if (policyDraft.value.quickAmountsFen.includes(fen)) {
    quickAmountError.value = t('commerce.payment.customPolicy.quickAmountDuplicate');
    return;
  }
  policyDraft.value.quickAmountsFen = sortFenAsc([...policyDraft.value.quickAmountsFen, fen]);
  quickAmountInput.value = '';
};

const removeQuickAmount = (fen: string) => {
  quickAmountError.value = '';
  policyDraft.value.quickAmountsFen = policyDraft.value.quickAmountsFen.filter(
    item => item !== fen
  );
};

const handleWriteError = (error: object) => {
  if (versionConflict(error) || (error instanceof BladeBusinessError && error.code === 48302)) {
    emit('conflict');
    ElMessage.warning(t('commerce.payment.versionConflict'));
    return;
  }
  ElMessage.error(
    error instanceof BladeBusinessError ? error.message : t('commerce.payment.saveUnconfirmed')
  );
};

const submitPolicy = async () => {
  const generation = getAuthSession()?.generation;
  if (
    !canSavePolicy.value ||
    !policyValidation.value.minFen ||
    !policyValidation.value.maxFen ||
    !generation
  ) {
    return;
  }
  policySaving.value = true;
  try {
    const saved = await saveCustomRechargePolicy({
      enabled: policyDraft.value.enabled,
      points_per_yuan: policyDraft.value.points_per_yuan.trim(),
      min_amount_fen: policyValidation.value.minFen,
      max_amount_fen: policyValidation.value.maxFen,
      integer_yuan_only: policyDraft.value.integer_yuan_only,
      apply_tier_bonus: policyDraft.value.apply_tier_bonus,
      quick_amounts_fen: sortFenAsc(policyDraft.value.quickAmountsFen),
      revision: props.settings.custom_policy?.revision || '0',
    });
    if (!isSessionCurrent(generation)) return;
    policyDraft.value = createPolicyDraft(saved);
    lastSyncedPolicySnapshot.value = JSON.stringify(saved);
    emit('savedPolicy', saved);
    ElMessage.success(t('commerce.payment.customPolicy.policySaved'));
  } catch (error) {
    if (isSessionCurrent(generation)) handleWriteError(error as object);
  } finally {
    policySaving.value = false;
  }
};

const togglePackageEnabled = async (pkg: RechargePackage, nextEnabled: boolean) => {
  const generation = getAuthSession()?.generation;
  if (!props.canEdit || props.busy || props.reloadRequired || togglingPackageId.value || !generation) {
    return;
  }
  togglingPackageId.value = pkg.id;
  try {
    const saved = await saveRechargePackage({
      id: pkg.id,
      name: pkg.name,
      amount_fen: pkg.amount_fen,
      points: pkg.points,
      sort: pkg.sort,
      enabled: nextEnabled,
      revision: pkg.revision,
      badge: pkg.badge,
    });
    if (!isSessionCurrent(generation)) return;
    emit('savedPackage', saved);
    ElMessage.success(t('common.operationSuccess'));
  } catch (error) {
    if (isSessionCurrent(generation)) handleWriteError(error as object);
  } finally {
    togglingPackageId.value = null;
  }
};

const openPackageDialog = (pkg?: RechargePackage) => {
  if (!props.canEdit || props.busy || props.reloadRequired) return;
  const nextDraft: PackageDraft = pkg
    ? {
        id: pkg.id,
        name: pkg.name,
        yuanInput: fenToYuanInput(pkg.amount_fen),
        points: pkg.points,
        badge: pkg.badge ?? '',
        sort: pkg.sort,
        enabled: pkg.enabled,
        revision: pkg.revision,
      }
    : emptyPackageDraft();
  packageDraft.value = nextDraft;
  initialPackageSnapshot.value = JSON.stringify(nextDraft);
  packageDialogOpen.value = true;
};

const packageDirty = computed(
  () =>
    !props.reloadRequired &&
    packageDialogOpen.value &&
    JSON.stringify(packageDraft.value) !== initialPackageSnapshot.value
);

const parsedDialogFen = computed(() => {
  const fen = yuanTextToFen(packageDraft.value.yuanInput);
  if (fen === null || BigInt(fen) > MAX_AMOUNT_FEN) return '';
  return fen;
});

const dialogBadgeStats = computed(() => {
  const trimmed = packageDraft.value.badge.trim();
  return {
    chars: [...trimmed].length,
    bytes: new TextEncoder().encode(trimmed).length,
  };
});

const dialogCalculation = computed(() => {
  const fen = parsedDialogFen.value;
  const pts = packageDraft.value.points.trim();
  if (!fen || !POSITIVE_INT_PATTERN.test(pts) || BigInt(pts) > MAX_RECHARGE_POINTS) return null;
  return {
    effectiveRate: effectiveRateLabel(fen, pts),
    bonus: calculatePackageBonus({ amount_fen: fen, points: pts }, activePointsPerYuan.value),
  };
});

const packageRules = computed<FormRules>(() => {
  const required = { required: true, message: t('commerce.payment.required'), trigger: 'blur' };
  return {
    name: [{ ...required, whitespace: true }],
    yuanInput: [
      required,
      {
        validator: (_rule: object, value: string, callback: (error?: Error) => void) => {
          const raw = value?.trim() ?? '';
          if (!raw) return callback();
          const fen = yuanTextToFen(raw);
          if (fen === null) {
            return callback(new Error(t('commerce.payment.customPolicy.invalidYuanAmount')));
          }
          if (BigInt(fen) > MAX_AMOUNT_FEN) {
            return callback(new Error(t('commerce.payment.invalidPackageLimit')));
          }
          callback();
        },
        trigger: 'blur',
      },
    ],
    points: [
      required,
      {
        validator: (_rule: object, value: string, callback: (error?: Error) => void) => {
          const raw = value?.trim() ?? '';
          if (!raw) return callback();
          if (!POSITIVE_INT_PATTERN.test(raw)) {
            return callback(new Error(t('commerce.common.validPositiveInt')));
          }
          if (BigInt(raw) > MAX_RECHARGE_POINTS) {
            return callback(new Error(t('commerce.payment.invalidPackageLimit')));
          }
          callback();
        },
        trigger: 'blur',
      },
    ],
    badge: [
      {
        validator: (_rule: object, value: string, callback: (error?: Error) => void) => {
          const trimmed = (value ?? '').trim();
          if (!trimmed) return callback();
          const charCount = [...trimmed].length;
          const byteLength = new TextEncoder().encode(trimmed).length;
          // eslint-disable-next-line no-control-regex
          if (charCount > MAX_BADGE_CHARS || byteLength > MAX_BADGE_BYTES || /[\u0000-\u001f\u007f]/.test(trimmed)) {
            return callback(new Error(t('commerce.payment.packagePanel.badgeTooLong')));
          }
          callback();
        },
        trigger: 'blur',
      },
    ],
    sort: [{ ...required, type: 'integer' }],
  };
});

const submitPackage = async () => {
  const generation = getAuthSession()?.generation;
  if (
    !props.canEdit ||
    props.busy ||
    props.reloadRequired ||
    packageSubmitting.value ||
    !packageFormRef.value ||
    !generation
  ) {
    return;
  }
  packageSubmitting.value = true;
  try {
    const valid = await packageFormRef.value.validate().catch(() => false);
    if (!valid || !isSessionCurrent(generation)) return;
    const fen = yuanTextToFen(packageDraft.value.yuanInput);
    if (!fen) return;
    const saved = await saveRechargePackage({
      id: packageDraft.value.id,
      name: packageDraft.value.name.trim(),
      amount_fen: fen,
      points: packageDraft.value.points.trim(),
      sort: packageDraft.value.sort,
      enabled: packageDraft.value.enabled,
      revision: packageDraft.value.revision,
      badge: packageDraft.value.badge.trim(),
    });
    if (!isSessionCurrent(generation)) return;
    packageDialogOpen.value = false;
    emit('savedPackage', saved);
    ElMessage.success(t('common.operationSuccess'));
  } catch (error) {
    if (isSessionCurrent(generation)) handleWriteError(error as object);
  } finally {
    packageSubmitting.value = false;
  }
};
</script>

<style scoped lang="scss">
.payment-pricing-panel {
  display: grid;
  grid-template-columns: minmax(0, 1.2fr) minmax(340px, 0.8fr);
  gap: var(--saber-space-5);
  align-items: start;
  min-width: 0;
}

.payment-pricing-panel__main {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-5);
  min-width: 0;
}

.payment-pricing-panel__preview {
  position: sticky;
  top: var(--saber-space-4);
  min-width: 0;
}

.payment-pricing-panel__view-option {
  display: inline-flex;
  align-items: center;
  gap: var(--saber-space-1);
}

.payment-policy-card {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-overlay);
  background: var(--saber-surface);
  overflow: hidden;
}

.payment-policy-card__header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--saber-space-4);
  padding: var(--saber-space-4) var(--saber-space-5);
  border-bottom: 1px solid var(--saber-border);
}

.payment-policy-card__heading {
  min-width: 0;
}

.payment-policy-card__title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.payment-policy-card__title {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-md);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.payment-policy-card__desc {
  margin: var(--saber-space-1) 0 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.payment-policy-card__body {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
  padding: var(--saber-space-4) var(--saber-space-5);
}

.payment-policy-card__grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--saber-space-3);
}

.payment-policy-card__field {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  min-width: 0;
}

.payment-policy-card__label {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
  font-weight: 500;
}

.payment-policy-card__hint {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.payment-policy-card__error {
  color: var(--el-color-danger);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

.payment-policy-card__toggles {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--saber-space-3);
}

.payment-policy-card__toggle-box {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding: var(--saber-space-3);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
}

.payment-policy-card__toggle-copy {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  min-width: 0;
}

.payment-policy-card__toggle-title {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 500;
}

.payment-policy-card__quick {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-2);
  padding-top: var(--saber-space-3);
  border-top: 1px solid var(--saber-border);
}

.payment-policy-card__quick-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.payment-policy-card__quick-pills {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.payment-policy-card__quick-adder {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.payment-policy-card__quick-input {
  max-width: 200px;
}

.payment-policy-card__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding: var(--saber-space-3) var(--saber-space-5);
  border-top: 1px solid var(--saber-border);
  background: var(--saber-surface-muted);
}

.payment-policy-card__revision {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.payment-packages-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--saber-space-3);
  padding: var(--saber-space-7) var(--saber-space-4);
  border: 1px dashed var(--saber-border-strong);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
  text-align: center;
}

.payment-packages-empty__text {
  margin: 0;
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-sm);
}

.payment-packages-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--saber-space-4);
}

.payment-package-card {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-width: 0;
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface);
  overflow: hidden;
  transition: border-color var(--saber-motion-fast), box-shadow var(--saber-motion-fast);

  &:hover {
    border-color: var(--el-color-primary-light-5);
    box-shadow: var(--saber-shadow);
  }
}

.payment-package-card--disabled {
  background: var(--saber-surface-muted);
  opacity: 0.8;
}

.payment-package-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--saber-space-2);
  padding: var(--saber-space-4) var(--saber-space-4) var(--saber-space-3);
}

.payment-package-card__title-group {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
  min-width: 0;
}

.payment-package-card__title-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.payment-package-card__name {
  margin: 0;
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-base);
  font-weight: 600;
  line-height: var(--saber-line-height-tight);
}

.payment-package-card__sort {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.payment-package-card__metrics {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--saber-space-3);
  padding: var(--saber-space-3) var(--saber-space-4);
  border-top: 1px solid var(--saber-border);
}

.payment-package-card__price-block {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-1);
}

.payment-package-card__yuan {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-2xl);
  font-weight: 700;
  line-height: var(--saber-line-height-tight);
}

.payment-package-card__fen {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.payment-package-card__points-block {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: var(--saber-space-1);
}

.payment-package-card__points {
  color: var(--el-color-primary);
  font-size: var(--saber-font-size-md);
  font-weight: 600;
}

.payment-package-card__rate-note {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.payment-package-card__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  padding: var(--saber-space-2) var(--saber-space-4);
  border-top: 1px solid var(--saber-border);
  background: var(--saber-surface-muted);
}

.payment-package-card__revision {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.payment-packages-table__name {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-2);
}

.payment-packages-table__stack {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--saber-space-1);
}

.payment-packages-table__sub {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.payment-package-dialog__hint {
  display: block;
  flex-basis: 100%;
  margin-top: var(--saber-space-1);
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
}

.payment-package-dialog__preview {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
  margin-top: var(--saber-space-4);
  padding: var(--saber-space-3) var(--saber-space-4);
  border: 1px solid var(--saber-border);
  border-radius: var(--saber-radius-surface);
  background: var(--saber-surface-muted);
}

.payment-package-dialog__rate {
  color: var(--saber-text-primary);
  font-size: var(--saber-font-size-sm);
  font-weight: 600;
}

.payment-package-dialog__no-bonus {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

@media (max-width: 1099px) {
  .payment-pricing-panel {
    grid-template-columns: minmax(0, 1fr);
  }

  .payment-pricing-panel__preview {
    position: static;
  }
}

@media (max-width: 720px) {
  .payment-policy-card__grid,
  .payment-policy-card__toggles,
  .payment-packages-grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
