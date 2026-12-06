<template>
  <page-container
    layout="workspace"
    :title="t('route.vpnAccounts')"
    :description="t('vpn.accountRecords.pageDesc')"
    :show-breadcrumb="false"
  >
    <account-workspace />
  </page-container>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import PageContainer from '@/components/page-container/main.vue';
import AccountWorkspace from './components/account-workspace.vue';

const { t } = useI18n();
</script>
