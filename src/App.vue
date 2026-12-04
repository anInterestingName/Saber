<template>
  <el-config-provider :locale="elLocale">
    <router-view />
  </el-config-provider>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { elementLocales } from '@/lang';
import { useCommonStore } from '@/store/common';

const commonStore = useCommonStore();
const elLocale = computed(() => elementLocales[commonStore.language]);
</script>

<style>
html,
body,
#app {
  width: 100%;
  height: 100%;
}
</style>
