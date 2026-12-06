<template>
  <span
    class="payment-brand-icon"
    :class="[`payment-brand-icon--${channel.toLowerCase()}`, `payment-brand-icon--${size}`]"
    aria-hidden="true"
  >
    <svg v-if="channel === 'ALIPAY'" class="payment-brand-icon__svg" viewBox="0 0 24 24">
      <path
        fill="currentColor"
        d="M5.5 4h13A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5v-13A1.5 1.5 0 0 1 5.5 4zm6.4 3.2h-1.8v1.6H6.7v1.4h3.4v1.1H7.5v1.3h5.1c-.4 1-.9 1.8-1.5 2.4-.9-.4-1.9-.6-2.8-.5-1.5.1-2.4 1-2.3 2.2.1 1.1 1 1.9 2.4 1.9 1.4 0 2.7-.7 3.8-1.9 1.6.7 3.6 1.5 5.4 2.1v-1.7c-1.4-.4-3-.9-4.4-1.5.9-1.1 1.6-2.4 2-3.8h-1.6c-.2.7-.6 1.4-1 2-.5-.2-.9-.4-1.4-.5v-1.2h4.2V8.8h-3.5V7.2zm-3.2 9.1c.7 0 1.4.2 2.1.5-.8.8-1.7 1.3-2.5 1.3-.7 0-1.1-.3-1.1-.9 0-.5.5-.9 1.5-.9z"
      />
    </svg>
    <svg v-else-if="channel === 'WECHAT'" class="payment-brand-icon__svg" viewBox="0 0 24 24">
      <path
        fill="currentColor"
        d="M9.6 4.5C5.9 4.5 3 7 3 10.1c0 1.7.9 3.3 2.4 4.3l-.6 2.1 2.2-1.1c.8.2 1.7.4 2.6.4.4 0 .7 0 1.1-.1-.2-.5-.3-1.1-.3-1.7 0-3 2.7-5.4 6.1-5.4h.5C16.3 6.2 13.2 4.5 9.6 4.5zm-2.3 4a.9.9 0 1 1 0 1.8.9.9 0 0 1 0-1.8zm4.6 0a.9.9 0 1 1 0 1.8.9.9 0 0 1 0-1.8zm4.6 1.6c-2.9 0-5.2 2-5.2 4.4s2.3 4.4 5.2 4.4c.7 0 1.4-.1 2.1-.3l1.8.9-.5-1.7c1.2-.8 1.9-2 1.9-3.3 0-2.4-2.4-4.4-5.3-4.4zm-1.8 2.9a.75.75 0 1 1 0 1.5.75.75 0 0 1 0-1.5zm3.6 0a.75.75 0 1 1 0 1.5.75.75 0 0 1 0-1.5z"
      />
    </svg>
    <svg v-else-if="channel === 'EPAY'" class="payment-brand-icon__svg" viewBox="0 0 24 24">
      <path
        fill="currentColor"
        d="M12 3.2L4.2 7.5v9L12 20.8l7.8-4.3v-9L12 3.2zm0 2.1l5.4 3-5.4 3-5.4-3 5.4-3zm-5.9 4.6l5 2.8v5.7l-5-2.8V9.9zm11.8 0v5.7l-5 2.8v-5.7l5-2.8z"
      />
    </svg>
    <svg v-else-if="channel === 'EPAY_V2'" class="payment-brand-icon__svg" viewBox="0 0 24 24">
      <path
        fill="currentColor"
        d="M12 2.5L4.5 5.8v5.8c0 4.9 3.2 9.2 7.5 10.4 4.3-1.2 7.5-5.5 7.5-10.4V5.8L12 2.5zm0 2.2l5.5 2.4v4.5c0 3.7-2.3 7.1-5.5 8.2-3.2-1.1-5.5-4.5-5.5-8.2V7.1L12 4.7zm-3.2 4.1l3.2 6.8 3.2-6.8h-2l-1.2 2.9-1.2-2.9h-2z"
      />
    </svg>
    <svg v-else class="payment-brand-icon__svg" viewBox="0 0 24 24">
      <path
        fill="currentColor"
        d="M4.5 6.5A2.5 2.5 0 0 1 7 4h10a2.5 2.5 0 0 1 2.5 2.5v11A2.5 2.5 0 0 1 17 20H7a2.5 2.5 0 0 1-2.5-2.5v-11zM8 8.5v2h8v-2H8zm0 4v1.8h4.8v-1.8H8zm0 3.3v1.7h8v-1.7H8z"
      />
    </svg>
  </span>
</template>

<script setup lang="ts">
import type { PaymentChannel } from '@/api/commerce/payment';

withDefaults(
  defineProps<{
    channel: PaymentChannel;
    size?: 'sm' | 'md' | 'lg';
  }>(),
  { size: 'md' }
);
</script>

<style scoped lang="scss">
@use '@/views/commerce/styles/pay-tokens';

.payment-brand-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  border-radius: var(--saber-radius-surface);
  transition: background-color var(--saber-motion-fast), color var(--saber-motion-fast);
}

.payment-brand-icon--sm {
  width: 24px;
  height: 24px;
  border-radius: var(--saber-radius-control);
}

.payment-brand-icon--md {
  width: 34px;
  height: 34px;
}

.payment-brand-icon--lg {
  width: 42px;
  height: 42px;
}

.payment-brand-icon__svg {
  width: 64%;
  height: 64%;
  display: block;
}

.payment-brand-icon--alipay {
  background: var(--saber-pay-alipay-soft);
  color: var(--saber-pay-alipay);
}

.payment-brand-icon--wechat {
  background: var(--saber-pay-wechat-soft);
  color: var(--saber-pay-wechat);
}

.payment-brand-icon--epay,
.payment-brand-icon--epay_v2 {
  background: var(--saber-pay-epay-soft);
  color: var(--saber-pay-epay);
}

.payment-brand-icon--allinpay {
  background: var(--saber-pay-allinpay-soft);
  color: var(--saber-pay-allinpay);
}
</style>
