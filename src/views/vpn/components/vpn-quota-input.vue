<template>
  <div class="quota-input">
    <div class="quota-input__controls">
      <el-input
        :model-value="amount"
        :disabled="disabled || unlimited"
        :aria-invalid="error ? 'true' : undefined"
        :aria-describedby="error ? errorId : undefined"
        :aria-label="t('vpn.quotaInput.amountAria')"
        :placeholder="t('vpn.quotaInput.amountPlaceholder')"
        maxlength="19"
        inputmode="numeric"
        @update:model-value="setAmount"
        @blur="touched = true"
      />
      <el-select
        :model-value="unit"
        :disabled="disabled || unlimited"
        :aria-label="t('vpn.quotaInput.unitAria')"
        @update:model-value="setUnit"
      >
        <el-option v-for="option in units" :key="option" :value="option" :label="option" />
      </el-select>
      <el-checkbox
        v-if="allowUnlimited"
        :model-value="unlimited"
        :disabled="disabled"
        class="quota-input__unlimited"
        @change="setUnlimited"
      >
        {{ t('vpn.quotaInput.unlimitedLabel') }}
      </el-checkbox>
    </div>
    <div class="quota-input__presets" role="group" :aria-label="t('vpn.quotaInput.presetsLabel')">
      <span class="quota-input__presets-label">{{ t('vpn.quotaInput.presetsLabel') }}:</span>
      <el-button
        v-for="preset in presets"
        :key="preset.label"
        size="small"
        round
        :type="model === preset.bytes ? 'primary' : 'default'"
        :plain="model !== preset.bytes"
        :disabled="disabled || unlimited"
        @click="applyPreset(preset)"
      >
        {{ preset.label }}
      </el-button>
    </div>
    <div v-if="error" :id="errorId" class="quota-input__error" role="status">{{ error }}</div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useFormDisabled } from 'element-plus';

const model = defineModel<string>({ required: true });
const props = defineProps<{ allowUnlimited?: boolean; disabled?: boolean }>();
const { t } = useI18n();
const scales = { GiB: 1024n ** 3n, MiB: 1024n ** 2n, B: 1n };
type Unit = keyof typeof scales;
const units: Unit[] = ['GiB', 'MiB', 'B'];
const maxBytes = 9223372036854775807n;
const positiveInteger = /^[1-9][0-9]{0,18}$/;
const amount = ref('');
const unit = ref<Unit>('GiB');
const unlimited = ref(false);
const touched = ref(false);
const formDisabled = useFormDisabled();
const disabled = computed(() => Boolean(props.disabled) || formDisabled.value);
const errorId = useId();

const bytes = computed(() =>
  positiveInteger.test(amount.value) ? BigInt(amount.value) * scales[unit.value] : undefined
);
const encoded = computed(() => {
  if (unlimited.value) return '0';
  return bytes.value !== undefined && bytes.value <= maxBytes ? bytes.value.toString() : '';
});
const error = computed(() => {
  if (disabled.value || unlimited.value || encoded.value) return '';
  if (!amount.value) return touched.value ? t('vpn.quotaInput.enterValue') : '';
  if (bytes.value !== undefined) return t('vpn.quotaInput.exceedsMax');
  return props.allowUnlimited
    ? t('vpn.quotaInput.positiveOrUnlimited')
    : t('vpn.quotaInput.positiveInteger');
});

const setAmount = (value: string) => {
  amount.value = value.trim();
  model.value = encoded.value;
};
const setUnit = (value: Unit) => {
  unit.value = value;
  model.value = encoded.value;
};
const setUnlimited = (value: boolean) => {
  unlimited.value = value;
  model.value = encoded.value;
};

interface QuotaPreset {
  label: string;
  amount: string;
  unit: Unit;
  bytes: string;
}

const presets: QuotaPreset[] = [
  { label: '50 GiB', amount: '50', unit: 'GiB', bytes: (50n * scales.GiB).toString() },
  { label: '100 GiB', amount: '100', unit: 'GiB', bytes: (100n * scales.GiB).toString() },
  { label: '200 GiB', amount: '200', unit: 'GiB', bytes: (200n * scales.GiB).toString() },
  { label: '500 GiB', amount: '500', unit: 'GiB', bytes: (500n * scales.GiB).toString() },
  { label: '1 TiB', amount: '1024', unit: 'GiB', bytes: (1024n * scales.GiB).toString() },
];

const applyPreset = (preset: QuotaPreset) => {
  if (disabled.value || unlimited.value) return;
  unit.value = preset.unit;
  amount.value = preset.amount;
  touched.value = true;
  model.value = encoded.value;
};

watch(
  model,
  value => {
    if (value === encoded.value) return;
    touched.value = false;
    unlimited.value = props.allowUnlimited && value === '0';
    if (!positiveInteger.test(value)) {
      amount.value = '';
      unit.value = 'GiB';
      return;
    }
    const total = BigInt(value);
    unit.value = units.find(candidate => total % scales[candidate] === 0n) ?? 'B';
    amount.value = (total / scales[unit.value]).toString();
  },
  { immediate: true }
);
</script>

<style scoped>
.quota-input {
  container-type: inline-size;
  width: 100%;
}

.quota-input__controls {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 5.5rem auto;
  align-items: center;
  gap: var(--saber-space-2);
}

.quota-input__presets {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--saber-space-1);
  margin-top: var(--saber-space-2);
}

.quota-input__presets .el-button + .el-button {
  margin-left: 0;
}

.quota-input__presets-label {
  color: var(--saber-text-tertiary);
  font-size: var(--saber-font-size-xs);
  margin-inline-end: var(--saber-space-1);
}

.quota-input__error {
  margin-top: var(--saber-space-1);
  color: var(--saber-status-danger-text);
  font-size: var(--saber-font-size-xs);
  line-height: var(--saber-line-height-normal);
}

@container (max-width: 280px) {
  .quota-input__controls {
    grid-template-columns: minmax(0, 1fr) 5.5rem;
  }

  .quota-input__unlimited {
    grid-column: 1 / -1;
  }
}
</style>
