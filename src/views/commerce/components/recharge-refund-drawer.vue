<template>
  <detail-drawer
    v-model="open"
    :title="t('commerce.recharge.userRefund.dialogTitle')"
    size="sm"
    :submitting="submitting"
    :dirty="Boolean(draft.reason.trim()) && !draft.request_id"
    destroy-on-close
  >
    <el-alert
      :title="t('commerce.recharge.userRefund.neutralNotice')"
      type="info"
      show-icon
      :closable="false"
    />
    <el-alert
      v-if="error"
      :title="error"
      type="warning"
      show-icon
      :closable="false"
    />

    <el-alert
      v-if="directPurchase?.fallback_reason"
      :title="
        t('commerce.directPay.list.fallbackAlert', {
          reason: directPurchaseFallbackReasonText(directPurchase.fallback_reason),
          amount: formatRechargeMoney(directPurchase.cash_amount_fen),
        })
      "
      type="warning"
      show-icon
      :closable="false"
      class="refund-fallback-alert"
    />

    <detail-section
      v-if="order"
      :title="t('commerce.recharge.receipt')"
      variant="plain"
      :divided="false"
    >
      <field-value :label="t('commerce.recharge.orderId')" :value="order.id" mono />
      <field-value
        :label="t('commerce.payment.price')"
        :value="formatRechargeMoney(order.amount_fen)"
        mono
      />
      <field-value
        :label="t('commerce.payment.points')"
        :value="formatBalanceMoney(order.points)"
        mono
      />
    </detail-section>

    <detail-section
      v-else-if="directPurchase"
      :title="t('commerce.recharge.receipt')"
      variant="plain"
      :divided="false"
    >
      <field-value
        :label="t('commerce.orders.directPurchaseIdLabel')"
        :value="directPurchase.id"
        mono
      />
      <field-value
        :label="t('commerce.recharge.orderId')"
        :value="directPurchase.recharge_id"
        mono
      />
      <field-value
        :label="t('commerce.directPay.list.colProduct')"
        :value="`${directPurchase.product_name} · ${directPurchase.sku_name}`"
      />
      <field-value
        :label="t('commerce.orders.cashPaidLabel')"
        :value="formatRechargeMoney(directPurchase.cash_amount_fen)"
        mono
      />
      <field-value
        :label="t('commerce.orders.cashMethodLabel')"
        :value="t(`commerce.payment.channelName.${directPurchase.cash_method}`)"
      />
    </detail-section>

    <el-form
      ref="formRef"
      :model="draft"
      :rules="rules"
      label-position="top"
      class="refund-apply-form"
    >
      <el-form-item :label="t('commerce.recharge.userRefund.reasonLabel')" prop="reason">
        <el-input
          :model-value="draft.reason"
          type="textarea"
          :rows="4"
          maxlength="500"
          show-word-limit
          :disabled="Boolean(draft.request_id) || submitting"
          :placeholder="t('commerce.recharge.userRefund.reasonPlaceholder')"
          @update:model-value="value => emit('update:reason', String(value))"
        />
      </el-form-item>
    </el-form>

    <template #footer="{ close }">
      <el-button :disabled="submitting" @click="close">
        {{ t('common.cancel') }}
      </el-button>
      <el-button
        v-if="draft.request_id"
        :disabled="submitting"
        @click="emit('discard')"
      >
        {{ t('common.reset') }}
      </el-button>
      <el-button
        type="primary"
        :loading="submitting"
        :disabled="submitting"
        @click="emit('submit')"
      >
        {{
          draft.request_id
            ? t('commerce.common.retryOriginalRequest')
            : t('commerce.recharge.userRefund.submitButton')
        }}
      </el-button>
    </template>
  </detail-drawer>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import type { FormInstance } from 'element-plus';
import type { ApplyMyRefundInput, DirectPurchase, RechargeOrder } from '@/api/commerce/payment';
import DetailDrawer from '@/components/detail-drawer/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import { formatRechargeMoney } from '../rechargePresentation';
import { directPurchaseFallbackReasonText, formatBalanceMoney } from '../selfServicePresentation';

withDefaults(
  defineProps<{
    order?: RechargeOrder;
    directPurchase?: DirectPurchase;
    draft: ApplyMyRefundInput;
    submitting: boolean;
    error?: string;
  }>(),
  {
    order: undefined,
    directPurchase: undefined,
    error: '',
  }
);

const open = defineModel<boolean>({ required: true });

const emit = defineEmits<{
  'update:reason': [value: string];
  discard: [];
  submit: [];
}>();

const { t } = useI18n();
const formRef = ref<FormInstance>();

const rules = computed(() => ({
  reason: [
    {
      required: true,
      whitespace: true,
      message: t('commerce.recharge.userRefund.reasonRequired'),
      trigger: 'blur',
    },
    {
      validator: (_rule: object, value: string, callback: (err?: Error) => void) => {
        const trimmed = (value ?? '').trim();
        if (!trimmed) {
          callback(new Error(t('commerce.recharge.userRefund.reasonRequired')));
          return;
        }
        if (Array.from(trimmed).length > 500) {
          callback(new Error(t('commerce.recharge.userRefund.reasonPlaceholder')));
          return;
        }
        callback();
      },
      trigger: 'change',
    },
  ],
}));

defineExpose({
  validate: () => formRef.value?.validate() ?? Promise.resolve(true),
  clearValidate: () => formRef.value?.clearValidate(),
});
</script>

<style scoped lang="scss">
.refund-fallback-alert {
  margin-top: var(--saber-space-3);
}

.refund-apply-form {
  margin-top: var(--saber-space-3);
}
</style>
