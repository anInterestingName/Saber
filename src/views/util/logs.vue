<template>
  <page-container layout="content">
    <basic-container>
      <h3>{{ t('utilPages.logs.hint') }}</h3>
      <el-button type="danger" @click="handleNewError">
        {{ t('utilPages.logs.triggerError') }}
      </el-button>
    </basic-container>
  </page-container>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';

const { t } = useI18n();
// 触发一个未定义变量引用错误
const handleNewError = () => {
  // @ts-expect-error -- 本页功能就是引用未定义变量（TS2304），修掉即破坏演示
  console.log(a); // eslint-disable-line
};
</script>
