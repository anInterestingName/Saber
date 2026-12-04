<template>
  <page-container layout="content">
    <list-panel :title="t('utilPages.table.title')">
      <el-table :data="pageRows" row-key="id">
        <el-table-column type="index" label="#" width="60" align="center" />
        <el-table-column
          prop="username"
          :label="t('utilPages.table.username')"
          min-width="150"
          show-overflow-tooltip
        />
        <el-table-column
          prop="name"
          :label="t('utilPages.table.name')"
          min-width="130"
          show-overflow-tooltip
        />
        <el-table-column prop="date" :label="t('utilPages.table.date')" min-width="140" />
        <el-table-column
          prop="signature"
          :label="t('utilPages.table.signature')"
          min-width="280"
          show-overflow-tooltip
        />
      </el-table>

      <template #footer>
        <list-pagination
          :current-page="currentPage"
          :page-size="pageSize"
          :page-sizes="[5, 10, 20]"
          :total="rows.length"
          @change="handlePageChange"
        />
      </template>
    </list-panel>
  </page-container>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import type { PaginationChange } from '@/types/list';

interface TableRow {
  id: number;
  username: string;
  name: string;
  date: string;
  signature: string;
}

const { t } = useI18n();
const rows = computed<TableRow[]>(() => [
  {
    id: 1,
    username: 'demo01',
    name: t('utilPages.table.rows.r1.name'),
    date: '2026-08-01',
    signature: t('utilPages.table.rows.r1.signature'),
  },
  {
    id: 2,
    username: 'demo02',
    name: t('utilPages.table.rows.r2.name'),
    date: '2026-08-02',
    signature: t('utilPages.table.rows.r2.signature'),
  },
  {
    id: 3,
    username: 'demo03',
    name: t('utilPages.table.rows.r3.name'),
    date: '2026-08-03',
    signature: t('utilPages.table.rows.r3.signature'),
  },
  {
    id: 4,
    username: 'demo04',
    name: t('utilPages.table.rows.r4.name'),
    date: '2026-08-04',
    signature: t('utilPages.table.rows.r4.signature'),
  },
  {
    id: 5,
    username: 'demo05',
    name: t('utilPages.table.rows.r5.name'),
    date: '2026-08-05',
    signature: t('utilPages.table.rows.r5.signature'),
  },
  {
    id: 6,
    username: 'demo06',
    name: t('utilPages.table.rows.r6.name'),
    date: '2026-08-06',
    signature: t('utilPages.table.rows.r6.signature'),
  },
  {
    id: 7,
    username: 'demo07',
    name: t('utilPages.table.rows.r7.name'),
    date: '2026-08-07',
    signature: t('utilPages.table.rows.r7.signature'),
  },
]);
const currentPage = ref(1);
const pageSize = ref(5);
const pageRows = computed(() => {
  const start = (currentPage.value - 1) * pageSize.value;
  return rows.value.slice(start, start + pageSize.value);
});

const handlePageChange = (page: PaginationChange) => {
  currentPage.value = page.currentPage;
  pageSize.value = page.pageSize;
};
</script>
