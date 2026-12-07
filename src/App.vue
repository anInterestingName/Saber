<template>
  <el-config-provider :locale="elLocale" :message="messageConfig">
    <router-view />
  </el-config-provider>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { MessageConfigContext } from 'element-plus';
import { elementLocales } from '@/lang';
import { useCommonStore } from '@/store/common';

const commonStore = useCommonStore();
const elLocale = computed(() => elementLocales[commonStore.language]);
const messageConfig: MessageConfigContext = {
  grouping: true,
  max: 3,
};
</script>

<style>
html,
body,
#app {
  width: 100%;
  height: 100%;
}
</style>
