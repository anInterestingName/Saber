<template>
  <el-result
    v-if="!panelId && !canView && !canCreate && !canReadOperations"
    icon="warning"
    :title="t('vpn.accountWorkspace.operationDenied')"
  />
  <account-records
    v-else
    ref="records"
    :panel-id="panelId"
    :panel-name="panelName"
    :panel-key="panelKey"
    :extra-row-actions="rowActionItems"
    @row-action="handleRowAction"
  >
    <template v-if="canReadOperations || canCreate" #actions>
      <el-button v-if="canReadOperations" :icon="Tickets" @click="management?.showHistory()">
        {{ t('vpn.accountWorkspace.historyButton') }}
      </el-button>
      <el-button
        v-if="canCreate"
        :icon="Plus"
        :disabled="panelEnabled === false"
        type="primary"
        @click="management?.open('create')"
        >{{ t('vpn.accountWorkspace.createButton') }}</el-button
      >
    </template>
    <template
      v-if="canChangeState || canChangeQuota || canChangeExpiry"
      #detail-actions="{ account }"
    >
      <el-button v-if="canChangeState" @click="management?.open('state', account)">
        {{ t('vpn.accountWorkspace.stateButton') }}
      </el-button>
      <el-button
        v-if="canChangeQuota && !account.subscription"
        @click="management?.open('quota', account)"
        >{{ t('vpn.accountWorkspace.quotaButton') }}</el-button
      >
      <el-button
        v-if="canChangeExpiry && !account.subscription"
        @click="management?.open('expiry', account)"
        >{{ t('vpn.accountWorkspace.expiryButton') }}</el-button
      >
    </template>
  </account-records>
  <account-management
    v-if="
      canCreate ||
      canChangeState ||
      canChangeQuota ||
      canChangeExpiry ||
      canReadOperations
    "
    ref="management"
    :panel-id="panelId"
    :panel-name="panelName"
    :panel-key="panelKey"
    :panel-enabled="panelEnabled"
    @refresh="records?.refresh()"
  />
</template>

<script setup lang="ts">
import { Plus, Tickets } from '@element-plus/icons-vue';
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import type { RowActionItem } from '@/components/row-actions/main.vue';
import type { VpnAccount } from '@/api/vpn/accounts';
import { useUserStore } from '@/store/user';
import AccountManagement from './account-management.vue';
import AccountRecords from './account-records.vue';

const props = withDefaults(
  defineProps<{
    panelId?: string;
    panelName?: string;
    panelKey?: string;
    panelEnabled?: boolean;
  }>(),
  { panelEnabled: true }
);

const { t } = useI18n();
const user = useUserStore();
const canView = computed(() => user.permission['vpn:account:view'] === true);
const canCreate = computed(() => user.permission['vpn:account:create'] === true);
const canChangeState = computed(() => user.permission['vpn:account:state'] === true);
const canChangeQuota = computed(() => user.permission['vpn:account:quota'] === true);
const canChangeExpiry = computed(() => user.permission['vpn:account:expiry'] === true);
const canReadOperations = computed(() => user.permission['vpn:account:operations'] === true);
const management = ref<InstanceType<typeof AccountManagement>>();
const records = ref<InstanceType<typeof AccountRecords>>();

const rowActionItems = (account: VpnAccount): RowActionItem[] => {
  const items: RowActionItem[] = [];
  if (canChangeState.value) {
    items.push({ key: 'state', label: t('vpn.accountWorkspace.stateButton') });
  }
  if (canChangeQuota.value && !account.subscription) {
    items.push({ key: 'quota', label: t('vpn.accountWorkspace.quotaButton') });
  }
  if (canChangeExpiry.value && !account.subscription) {
    items.push({ key: 'expiry', label: t('vpn.accountWorkspace.expiryButton') });
  }
  return items;
};

const handleRowAction = (key: string, account: VpnAccount) => {
  if (key === 'state' || key === 'quota' || key === 'expiry') {
    management.value?.open(key, account);
  }
};
</script>
