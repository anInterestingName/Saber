<template>
  <page-container layout="content">
    <basic-container>
      <div class="dashboard-tiles">
        <basic-block
          v-for="(tile, index) in tiles"
          :key="index"
          :width="tile.width ?? defaultWidth"
          :height="defaultHeight"
          :icon="tile.icon"
          :text="tile.text"
          :time="index + 1"
          :background="tile.background"
          :dept="tile.dept"
          :color="tile.color"
        />
      </div>
    </basic-container>
  </page-container>
</template>

<script setup lang="ts">
import { computed, type Component } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  Bell,
  Collection,
  Connection,
  DataAnalysis,
  Delete,
  Document,
  Download,
  Files,
  Grid,
  House,
  Key,
  Lock,
  Menu,
  Monitor,
  Operation,
  Platform,
  Promotion,
  Setting,
  Tools,
  User,
} from '@element-plus/icons-vue';

interface DashboardTile {
  text: string;
  icon: Component;
  color: string;
  width?: number;
  background?: string;
  dept?: string;
}

const { t } = useI18n();
const defaultWidth = 200;
const defaultHeight = 120;
const tiles = computed<DashboardTile[]>(() => {
  const longDescription = t('wel.dashboard.tileDesc');
  const title = (num: number) => t('wel.dashboard.startMenu', { num });
  return [
    { text: title(1), icon: Platform, color: '#d56259', background: '/img/bg/bg3.jpg' },
    { text: title(2), icon: Monitor, color: '#419ce7', background: '/img/bg/bg2.jpg' },
    { text: title(3), icon: Delete, color: '#56b69b' },
    { text: title(4), icon: Tools, color: '#d44858' },
    { text: title(5), icon: Setting, color: '#3a1f7e' },
    {
      text: title(6),
      icon: Operation,
      color: '#422829',
      width: 410,
      background: '/img/bg/bg1.jpg',
      dept: longDescription,
    },
    { text: title(7), icon: User, color: '#613cbd' },
    { text: title(8), icon: Bell, color: '#da542e' },
    { text: title(9), icon: Collection, color: '#2e8aef' },
    { text: title(10), icon: Connection, color: '#3d17b8' },
    { text: title(11), icon: Document, color: '#e31462' },
    { text: title(12), icon: Files, color: '#d9532d' },
    {
      text: title(13),
      icon: Grid,
      color: '#b72147',
      width: 410,
      dept: longDescription,
    },
    { text: title(14), icon: Key, color: '#18794e' },
    { text: title(15), icon: DataAnalysis, color: '#0c56bf' },
    { text: title(16), icon: Menu, color: '#0098a9' },
    {
      text: title(17),
      icon: Download,
      color: '#209bdf',
      background: '/img/bg/bg2.jpg',
    },
    { text: title(18), icon: House, color: '#603bbc', background: '/img/bg/bg3.jpg' },
    {
      text: title(19),
      icon: Promotion,
      color: '#009bad',
      width: 515,
      dept: longDescription,
    },
    {
      text: title(20),
      icon: Lock,
      color: '#d74e2a',
      width: 515,
      background: '/img/bg/bg4.jpg',
      dept: longDescription,
    },
  ];
});
</script>

<style scoped lang="scss">
.dashboard-tiles {
  display: flex;
  width: min(1100px, 100%);
  margin: 0 auto;
  flex-wrap: wrap;
}

@media (max-width: 767px) {
  .dashboard-tiles {
    justify-content: center;
  }

  :deep(.basic-block) {
    max-width: calc(100vw - 64px);
  }
}
</style>
