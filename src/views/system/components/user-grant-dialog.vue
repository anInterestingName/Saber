<template>
  <app-dialog
    :model-value="modelValue"
    size="md"
    :title="t('system.user.grantTitle')"
    :subtitle="t('system.user.grantSubtitle', { count: initialCount })"
    :loading="loading"
    :failed="failed"
    :submitting="saving"
    :dirty="isDirty"
    @update:model-value="emit('update:modelValue', $event)"
    @retry="loadGrantData"
    @cancel="resetState"
    @close="resetState"
  >
    <template #failed="{ retry }">
      <el-result
        status="error"
        :title="t('system.user.grantFailed')"
        :sub-title="t('system.user.grantFailedHint')"
      >
        <template #extra>
          <el-button type="primary" :disabled="loading" @click="retry">
            {{ t('common.reload') }}
          </el-button>
        </template>
      </el-result>
    </template>

    <div class="user-grant-dialog">
      <tree-check-panel
        v-model="grantKeys"
        :linked="false"
        :data="roleOptions"
        :disabled="loading || saving || failed"
      />

      <inline-hint tone="warning" :text="t('system.user.grantWarning')" />

      <el-table v-if="grantResults.length" :data="grantResults" class="user-grant-dialog__results">
        <el-table-column prop="id" :label="t('system.user.userId')" min-width="180">
          <template #default="{ row }">
            <span class="saber-mono">{{ row.id }}</span>
          </template>
        </el-table-column>
        <el-table-column :label="t('common.status')" min-width="100">
          <template #default="{ row }">
            <status-tag
              :tone="row.success ? 'success' : 'danger'"
              :label="row.success ? t('system.user.grantSuccessStatus') : t('system.user.grantFailedStatus')"
            />
          </template>
        </el-table-column>
        <el-table-column prop="message" :label="t('system.user.result')" min-width="200" />
      </el-table>
    </div>

    <template #footer="{ close }">
      <el-button :disabled="saving" @click="close">{{ t('common.close') }}</el-button>
      <el-button
        type="primary"
        :loading="saving"
        :disabled="loading || failed || !pendingIds.length"
        @click="saveGrant"
      >
        {{ grantResults.length ? t('system.user.retryFailed') : t('common.save') }}
      </el-button>
    </template>
  </app-dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import AppDialog from '@/components/app-dialog/main.vue';
import TreeCheckPanel from '@/components/tree-check-panel/main.vue';
import InlineHint from '@/components/inline-hint/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useFormDirty } from '@/composables/useFormDirty';
import { showSuccessMessage } from '@/utils/feedback';
import { getRoleTree } from '@/api/system/role';
import { getUser, grant, splitUserIds, type UserGrantResult } from '@/api/system/user';
import type { TreeKey, TreeNode } from '@/types/tree';

interface UserGrantDialogProps {
  modelValue: boolean;
  userIds: string[];
  canGrant: boolean;
  canSelectRoles: boolean;
}

const props = defineProps<UserGrantDialogProps>();

const emit = defineEmits<{
  'update:modelValue': [visible: boolean];
  saved: [];
}>();

const { t } = useI18n();

const loading = ref(false);
const failed = ref(false);
const saving = ref(false);
const roleOptions = ref<TreeNode[]>([]);
const grantKeys = ref<TreeKey[]>([]);
const pendingIds = ref<string[]>([]);
const grantResults = ref<UserGrantResult[]>([]);
const initialCount = computed(() => Math.max(props.userIds.length, grantResults.value.length));
let requestVersion = 0;

const { dirty: isDirty, markClean } = useFormDirty(grantKeys, {
  enabled: () =>
    props.modelValue && !loading.value && !failed.value && pendingIds.value.length > 0,
});

const resetState = () => {
  requestVersion++;
  loading.value = false;
  failed.value = false;
  grantKeys.value = [];
  pendingIds.value = [];
  grantResults.value = [];
  roleOptions.value = [];
  markClean([]);
};

/** 加载角色树并在单人授权时回显原有角色，建立脏状态基线。 */
const loadGrantData = async () => {
  if (!props.modelValue || !props.userIds.length) return;
  const targets = [...props.userIds];
  const version = ++requestVersion;
  grantKeys.value = [];
  grantResults.value = [];
  pendingIds.value = targets;
  failed.value = false;
  loading.value = true;
  markClean([]);

  try {
    const [roles, user] = await Promise.all([
      getRoleTree(),
      targets.length === 1 ? getUser(targets[0]) : Promise.resolve(null),
    ]);
    if (version !== requestVersion || !props.modelValue) return;
    roleOptions.value = roles.data.data;
    const initialKeys = user ? splitUserIds(user.data.data.roleId) : [];
    grantKeys.value = initialKeys;
    markClean([...initialKeys]);
  } catch {
    if (version === requestVersion) {
      failed.value = true;
    }
  } finally {
    if (version === requestVersion) {
      loading.value = false;
    }
  }
};

watch(
  () => [props.modelValue, props.userIds.join(',')] as const,
  ([visible], prev) => {
    if (!visible) return;
    if (!prev?.[0] || prev[1] !== props.userIds.join(',')) {
      void loadGrantData();
    }
  }
);

const saveGrant = async () => {
  if (
    !props.canGrant ||
    !props.canSelectRoles ||
    loading.value ||
    failed.value ||
    saving.value ||
    !pendingIds.value.length
  ) {
    return;
  }
  saving.value = true;
  try {
    const results = await grant(
      pendingIds.value.join(','),
      grantKeys.value.map(String).join(',')
    );
    grantResults.value = [...grantResults.value.filter(row => row.success), ...results];
    pendingIds.value = results.filter(row => !row.success).map(row => row.id);
    if (results.some(row => row.success)) {
      emit('saved');
    }
    if (!pendingIds.value.length) {
      markClean([...grantKeys.value]);
      showSuccessMessage(t('system.user.grantAllSaved'));
    }
  } catch {
    /* 会话失效交由全局拦截处理，保留当前结果。 */
  } finally {
    saving.value = false;
  }
};
</script>

<style scoped lang="scss">
.user-grant-dialog {
  display: flex;
  flex-direction: column;
  gap: var(--saber-space-4);
}

.user-grant-dialog__results {
  width: 100%;
}
</style>
