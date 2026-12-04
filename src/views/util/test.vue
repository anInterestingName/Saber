<template>
  <page-container layout="content">
    <basic-container>{{ t('utilPages.test.title') }}</basic-container>
  </page-container>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';

defineOptions({ name: 'wel' });
const { t } = useI18n();
</script>

<style scoped="scoped" lang="scss"></style>
