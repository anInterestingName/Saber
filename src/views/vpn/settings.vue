<template>
  <page-container
    layout="content"
    :title="t('vpn.settings.title')"
    :description="t('vpn.settings.description')"
    :show-breadcrumb="false"
  >
    <runtime-settings-panel
      :title="t('vpn.settings.title')"
      hide-title
      view-permission="vpn:settings:view"
      edit-permission="vpn:settings:edit"
      :api="vpnSettings"
      :groups="groups"
    />
  </page-container>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { vpnSettings } from '@/api/vpn/settings';
import PageContainer from '@/components/page-container/main.vue';
import RuntimeSettingsPanel from '@/components/runtime-settings-panel/main.vue';

const { t } = useI18n();
const groups = computed(() => [
  {
    id: 'subscription',
    title: t('vpn.settings.groups.subscriptionTitle'),
    description: t('vpn.settings.groups.subscriptionDesc'),
    keyPrefix: 'vpn.subscription.',
  },
  {
    id: 'account',
    title: t('vpn.settings.groups.accountTitle'),
    description: t('vpn.settings.groups.accountDesc'),
    keyPrefix: 'vpn.account.',
  },
]);
</script>
