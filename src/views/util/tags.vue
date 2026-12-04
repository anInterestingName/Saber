<template>
  <page-container layout="content">
    <basic-container>
      <h3>{{ t('utilPages.tags.title') }}</h3>
      <el-button type="primary" @click="$router.push('/test/index')">
        {{ t('utilPages.tags.openPage') }}
      </el-button>
      <el-button type="primary" @click="$router.$dynamicRouter.closeTag('/test/index')">
        {{ t('utilPages.tags.closeOpenedPage') }}
      </el-button>
      <el-button type="primary" @click="$router.$dynamicRouter.closeTag()">
        {{ t('utilPages.tags.closeCurrentTag') }}
      </el-button>
    </basic-container>
  </page-container>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';

const { t } = useI18n();
</script>

<style></style>
