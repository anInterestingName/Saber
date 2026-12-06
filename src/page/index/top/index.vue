<template>
  <div class="saber-top" :class="{ 'saber-top--mixed': isMixed }">
    <logo v-if="isMixed" force-expanded />
    <div class="top-bar__left">
      <sidebar-toggle v-if="isMobile && sidebarVisible" variant="header" />
    </div>
    <div class="top-bar__title">
      <top-menu v-if="isMixed" />
    </div>
    <user-actions placement="header" />
  </div>
</template>

<script setup lang="ts">
import { storeToRefs } from 'pinia';
import { useCommonStore } from '@/store/common';
import topMenu from './top-menu.vue';
import logo from '../logo.vue';
import userActions from '../user-actions.vue';
import sidebarToggle from '../sidebar/toggle.vue';

defineOptions({
  name: 'top',
});

withDefaults(
  defineProps<{
    sidebarVisible?: boolean;
  }>(),
  {
    sidebarVisible: true,
  }
);

const { isMixed, isMobile } = storeToRefs(useCommonStore());
</script>

<style lang="scss" scoped></style>
