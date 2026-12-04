<template>
  <page-container layout="content">
    <basic-container>
      <h3>{{ t('utilPages.store.title') }}</h3>
      <el-tag class="title">{{ t('utilPages.store.persistentCrud') }}</el-tag>
      <div class="box">
        <el-button type="primary" @click="setItem({ name: 'username', value: 'saber' })"
          >set('username', 'saber')
        </el-button>

        <el-button type="success" @click="getItem({ name: 'username' })"
          >get('username')
        </el-button>

        <el-button type="danger" @click="delItem({ name: 'username' })"
          >remove('username')
        </el-button>
      </div>
      <el-tag class="title">{{ t('utilPages.store.sessionSetup') }}</el-tag>
      <div class="box">
        <el-button
          type="primary"
          @click="setItem({ name: 'username', value: 'saber', type: 'session' })"
          >set('username', 'saber')
        </el-button>

        <el-button type="success" @click="getItem({ name: 'username', type: 'session' })"
          >get('username')
        </el-button>

        <el-button type="danger" @click="delItem({ name: 'username', type: 'session' })"
          >remove('username')
        </el-button>
      </div>
      <el-tag class="title">{{ t('utilPages.store.getAllTitle') }}</el-tag>
      <div class="box">
        <el-button type="success" @click="getAll()">
          {{ t('utilPages.store.getAllPersistent') }}
        </el-button>
        <el-button type="success" @click="getAll({ type: 'session' })">
          {{ t('utilPages.store.getAllSession') }}
        </el-button>
        <el-button type="danger" @click="clearAll()">
          {{ t('utilPages.store.delAllPersistent') }}
        </el-button>
        <el-button type="danger" @click="clearAll({ type: 'session' })">
          {{ t('utilPages.store.delAllSession') }}
        </el-button>
      </div>
    </basic-container>
  </page-container>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { setStore, getStore, removeStore, clearStore, getAllStore } from '@/utils/store';
import { ElMessage } from 'element-plus';

defineOptions({ name: 'store' });

const { t } = useI18n();

// 存储操作参数
interface StoreParams {
  name?: string;
  value?: string;
  type?: string;
}

// 写入数据（持久化 / session）
const setItem = (params: StoreParams = {}) => {
  const { name, value, type } = params;
  setStore({
    name: name,
    content: value,
    type: type,
  });
  ElMessage(t('utilPages.store.setMessage', { name: name ?? '', value: value ?? '' }));
};

// 读取指定数据
const getItem = (params: StoreParams = {}) => {
  const { name, type } = params;
  const content = getStore({
    name: name,
    type: type,
  });
  ElMessage(t('utilPages.store.getMessage', { name: name ?? '', content: String(content) }));
};

// 删除指定数据
const delItem = (params: StoreParams = {}) => {
  const { name, type } = params;
  removeStore({ name, type });
  ElMessage(t('utilPages.store.delMessage', { name: name ?? '' }));
};

// 获取全部数据并打印到控制台
const getAll = (params: StoreParams = {}) => {
  const list = getAllStore(params);
  console.log(list);
  ElMessage(t('utilPages.store.printedToConsole'));
};

// 清空全部数据
const clearAll = (params: StoreParams = {}) => {
  clearStore(params);
  ElMessage(t('utilPages.store.clearedAll'));
};
</script>

<style lang="scss">
.title {
  margin-bottom: var(--saber-space-2);
}

.box {
  margin-bottom: var(--saber-space-5);
}
</style>
