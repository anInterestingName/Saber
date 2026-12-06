<template>
  <page-container
    layout="workspace"
    :title="t('monitor.errorLogTitle')"
    :description="t('monitor.errorLogDesc')"
    :show-breadcrumb="false"
  >
    <system-log kind="error" />
  </page-container>
</template>
<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import PageContainer from '@/components/page-container/main.vue';
import SystemLog from '@/components/system-log/main.vue';

const { t } = useI18n();
</script>
