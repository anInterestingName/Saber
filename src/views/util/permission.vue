<template>
  <page-container layout="content">
    <div class="permission-demo">
      <basic-container class="permission-demo__controls">
        <div class="permission-demo__switch-row">
          <span>{{ t('utilPages.permission.showActions') }}</span>
          <el-switch v-model="actionsEnabled" :aria-label="t('utilPages.permission.showActions')" />
          <el-tag :type="actionsEnabled ? 'success' : 'info'" effect="plain">
            {{ actionsEnabled ? t('utilPages.permission.shown') : t('utilPages.permission.hidden') }}
          </el-tag>
        </div>
      </basic-container>

      <list-panel :title="t('utilPages.permission.title')">
        <template v-if="actionsEnabled" #actions>
          <el-button type="primary" :icon="Plus" @click="handleAdd">{{ t('common.add') }}</el-button>
        </template>

        <el-table :data="rows" row-key="id">
          <el-table-column prop="name" :label="t('utilPages.permission.name')" min-width="180" />
          <el-table-column prop="age" :label="t('utilPages.permission.age')" min-width="110" />
          <el-table-column
            v-if="actionsEnabled"
            :label="t('common.actions')"
            width="120"
            align="center"
          >
            <template #default="{ row }">
              <el-button type="danger" link :icon="Delete" @click="handleDelete(row as DemoRow)">
                {{ t('common.delete') }}
              </el-button>
            </template>
          </el-table-column>
        </el-table>
      </list-panel>
    </div>
  </page-container>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { Delete, Plus } from '@element-plus/icons-vue';
import { ElMessage } from 'element-plus';
import ListPanel from '@/components/list-panel/main.vue';

interface DemoRow {
  id: number;
  name: string;
  age: number;
}

const { t } = useI18n();
const actionsEnabled = ref(true);
const rows = computed<DemoRow[]>(() => [
  { id: 1, name: t('utilPages.permission.sampleName1'), age: 28 },
  { id: 2, name: t('utilPages.permission.sampleName2'), age: 32 },
]);

const handleAdd = () => ElMessage.info(t('utilPages.permission.noCreateHint'));
const handleDelete = (row: DemoRow) =>
  ElMessage.info(t('utilPages.permission.noDeleteHint', { name: row.name }));
</script>

<style scoped lang="scss">
.permission-demo,
.permission-demo__controls {
  min-width: 0;
}

.permission-demo__switch-row {
  display: flex;
  min-height: 32px;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--saber-space-3);
  color: var(--saber-text-primary);
}
</style>
