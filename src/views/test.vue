<template>
  <page-container layout="content">
    <basic-container>{{ t('utilPages.test.title') }}</basic-container>
  </page-container>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';

const { t } = useI18n();
</script>

<style></style>
