<template>
  <form-dialog
    :model-value="modelValue"
    :mode="mode"
    :entity-name="t('system.user.entityName')"
    :size="mode === 'view' ? 'lg' : 'md'"
    :loading="detailLoading"
    :failed="detailFailed"
    :submitting="saving"
    :dirty="isDirty"
    :can-edit="canEdit && mode === 'view'"
    @update:model-value="emit('update:modelValue', $event)"
    @edit="handleSwitchToEdit"
    @retry="loadFormData"
    @confirm="save"
    @cancel="clearForm"
    @close="clearForm"
  >
    <template #failed="{ retry }">
      <el-result
        status="error"
        :title="t('system.user.loadFailed')"
        :sub-title="t('system.user.loadFailedHint')"
      >
        <template #extra>
          <el-button type="primary" :disabled="detailLoading" @click="retry">
            {{ t('common.reload') }}
          </el-button>
        </template>
      </el-result>
    </template>

    <template v-if="mode === 'view' && viewedUser">
      <detail-section :title="t('system.user.basicSectionTitle')" :columns="2">
        <field-value
          :label="t('system.user.currentTenant')"
          :value="viewedUser.tenantId"
          mono
          copyable
        />
        <field-value
          :label="t('system.user.account')"
          :value="viewedUser.account"
          mono
          copyable
        />
        <field-value :label="t('system.user.nickname')" :value="viewedUser.name" />
        <field-value :label="t('system.user.realName')" :value="viewedUser.realName" />
        <field-value
          :label="t('system.user.email')"
          :value="viewedUser.email"
          mono
          copyable
        />
        <field-value
          :label="t('system.user.phone')"
          :value="viewedUser.phone"
          mono
          copyable
        />
        <field-value :label="t('system.user.accountStatus')" :value="userStatusLabel(viewedUser.status)">
          <status-tag
            :tone="viewedUser.status === 1 ? 'success' : 'danger'"
            :label="userStatusLabel(viewedUser.status)"
          />
        </field-value>
      </detail-section>

      <detail-section :title="t('system.user.orgSectionTitle')" :columns="2">
        <field-value
          v-for="field in viewedRelations"
          :key="field.key"
          :label="field.label"
          :value="field.raw"
          copyable
        >
          <display-label
            :value="field.value"
            :items="viewedUser.translations?.[field.key]?.items"
          />
        </field-value>
      </detail-section>
    </template>

    <el-form
      v-else-if="mode !== 'view'"
      ref="formRef"
      :model="form"
      :rules="rules"
      label-position="top"
      :disabled="detailLoading || detailFailed"
    >
      <form-section :title="t('system.user.basicSectionTitle')" :columns="2">
        <el-form-item :label="t('system.user.currentTenant')">
          <el-input :model-value="form.tenantId || sessionTenant" disabled />
        </el-form-item>
        <el-form-item
          v-if="mode === 'add'"
          :label="t('system.user.password')"
        >
          <el-input
            v-model="form.password"
            type="password"
            show-password
            autocomplete="new-password"
            :placeholder="t('system.user.passwordPlaceholder')"
          />
        </el-form-item>
        <el-form-item
          v-else
          :label="t('system.user.account')"
        >
          <el-input :model-value="form.account" disabled />
        </el-form-item>
        <el-form-item :label="t('system.user.nickname')" prop="name">
          <el-input v-model="form.name" />
        </el-form-item>
        <el-form-item :label="t('system.user.realName')">
          <el-input v-model="form.realName" />
        </el-form-item>
        <el-form-item :label="t('system.user.email')" :prop="mode === 'add' ? 'email' : undefined">
          <el-input
            v-model.trim="form.email"
            :disabled="mode !== 'add'"
            maxlength="254"
            inputmode="email"
          />
        </el-form-item>
        <el-form-item :label="t('system.user.phone')">
          <el-input v-model="form.phone" />
        </el-form-item>
      </form-section>

      <form-section :title="t('system.user.orgSectionTitle')" :columns="2">
        <el-form-item :label="t('system.user.dept')">
          <el-tree-select
            v-model="form.deptId"
            class="user-form-dialog__control"
            :data="deptOptions"
            node-key="id"
            :props="treeProps"
            check-strictly
            clearable
          />
        </el-form-item>
        <el-form-item :label="t('system.user.post')">
          <el-select
            v-model="form.postId"
            class="user-form-dialog__control"
            multiple
            clearable
            filterable
          >
            <el-option
              v-for="post in postOptions"
              :key="post.id"
              :label="post.postName"
              :value="post.id"
            />
          </el-select>
        </el-form-item>
        <el-form-item :label="t('system.user.role')">
          <el-tree-select
            v-if="canSelectRoles"
            v-model="form.roleId"
            class="user-form-dialog__control"
            :data="roleOptions"
            node-key="id"
            :props="treeProps"
            multiple
            check-strictly
            show-checkbox
            clearable
          />
          <el-input v-else :model-value="splitUserIds(form.roleId).join(',')" disabled />
        </el-form-item>
        <el-form-item :label="t('system.user.accountStatus')">
          <el-select v-model="form.status" class="user-form-dialog__control">
            <el-option :label="t('common.normal')" :value="1" />
            <el-option :label="t('common.frozen')" :value="2" />
          </el-select>
        </el-form-item>
      </form-section>
    </el-form>
  </form-dialog>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { ElMessage, type ElForm, type FormRules } from 'element-plus';
import FormDialog from '@/components/form-dialog/main.vue';
import FormSection from '@/components/form-section/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import DisplayLabel from '@/components/display-label/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import { useFormDirty } from '@/composables/useFormDirty';
import {
  add,
  getUser,
  splitUserIds,
  update,
  type UserInput,
  type UserRecord,
} from '@/api/system/user';
import { getDeptTree } from '@/api/system/dept';
import { getRoleTree } from '@/api/system/role';
import { getPostList, type PostRecord } from '@/api/system/post';
import { getAuthSession } from '@/utils/session';
import type { TreeNode } from '@/types/tree';
import type { CrudMode } from '@/types/crud';

interface UserFormDialogProps {
  modelValue: boolean;
  mode: CrudMode;
  userId?: string;
  defaultDeptId?: string;
  deptTree?: TreeNode[];
  canAdd: boolean;
  canEdit: boolean;
  canSelectRoles: boolean;
}

interface FormData {
  user: UserRecord | null;
  depts: TreeNode[];
  posts: PostRecord[];
  roles: TreeNode[];
}

const props = defineProps<UserFormDialogProps>();

const emit = defineEmits<{
  'update:modelValue': [visible: boolean];
  'switch-mode': [mode: CrudMode];
  saved: [];
}>();

const { t } = useI18n();
const sessionTenant = computed(() => getAuthSession()?.tenantId ?? '');

const form = ref<UserInput & { tenantId?: string }>({});
const formRef = ref<InstanceType<typeof ElForm>>();
const saving = ref(false);
const deptOptions = ref<TreeNode[]>([]);
const roleOptions = ref<TreeNode[]>([]);
const postOptions = ref<PostRecord[]>([]);

const treeProps = {
  label: 'title',
  children: 'children',
};

const rules = computed<FormRules>(() => ({
  name: [{ required: true, message: t('system.user.nicknameRequired') }],
  email: [
    {
      validator: (_rule, value, callback) => {
        if (props.mode === 'add' && !value) {
          return callback(new Error(t('system.user.emailRequired')));
        }
        callback();
      },
    },
    { type: 'email', max: 254, message: t('system.user.emailInvalid') },
  ],
}));

const detail = useRemoteDetail<FormData, { id?: string; mode: CrudMode }>(async ({ id, mode }) => {
  if (mode === 'view' && id) {
    const user = (await getUser(id)).data.data;
    return { user, depts: [], posts: [], roles: [] };
  }
  const deptsPromise = props.deptTree?.length
    ? Promise.resolve({ data: { data: props.deptTree } })
    : getDeptTree();
  const [depts, posts, roles, user] = await Promise.all([
    deptsPromise,
    getPostList(),
    props.canSelectRoles ? getRoleTree() : Promise.resolve(null),
    id ? getUser(id) : Promise.resolve(null),
  ]);
  return {
    depts: depts.data.data,
    posts: posts.data.data,
    roles: roles?.data.data || [],
    user: user?.data.data || null,
  };
});

const { loading: detailLoading, failed: detailFailed } = detail;
const viewedUser = computed(() => detail.data.value?.user ?? null);

const { dirty: isDirty, markClean } = useFormDirty(form, {
  enabled: () =>
    props.modelValue && props.mode !== 'view' && !detailLoading.value && !detailFailed.value,
});

const departmentReference = (id: string) => (id === '0' ? undefined : id);
const userStatusLabel = (status: number) => t(status === 1 ? 'common.normal' : 'common.frozen');

const viewedRelations = computed(() => {
  const user = viewedUser.value;
  if (!user) return [];
  const dept = departmentReference(user.deptId);
  return [
    { key: 'dept_id', label: t('system.user.dept'), raw: dept, value: dept },
    {
      key: 'role_id',
      label: t('system.user.role'),
      raw: user.roleId,
      value: splitUserIds(user.roleId),
    },
    {
      key: 'post_id',
      label: t('system.user.post'),
      raw: user.postId,
      value: splitUserIds(user.postId),
    },
  ];
});

const clearForm = () => {
  detail.clear();
  form.value = {};
  deptOptions.value = [];
  postOptions.value = [];
  roleOptions.value = [];
  markClean({});
};

/** 加载用户详情与部门/岗位/角色关联选项，并重置脏检查基线。 */
const loadFormData = async () => {
  if (!props.modelValue) return;
  detail.clear();
  deptOptions.value = [];
  postOptions.value = [];
  roleOptions.value = [];
  const baseline: UserInput & { tenantId?: string } = {
    status: 1,
    deptId: props.mode === 'add' ? props.defaultDeptId || undefined : undefined,
    roleId: [],
    postId: [],
  };
  form.value = baseline;
  markClean(baseline);

  const loaded = await detail.load({ id: props.userId, mode: props.mode });
  if (!loaded || !props.modelValue || props.mode === 'view') return;

  deptOptions.value = loaded.depts;
  postOptions.value = loaded.posts;
  roleOptions.value = loaded.roles;
  const user = loaded.user;
  if (props.userId && user) {
    form.value = {
      ...user,
      deptId: user.deptId === '0' ? undefined : user.deptId,
      roleId: splitUserIds(user.roleId),
      postId: splitUserIds(user.postId),
    };
  }
  await nextTick();
  formRef.value?.clearValidate();
  markClean(form.value);
};

watch(
  () => [props.modelValue, props.mode, props.userId] as const,
  ([visible, nextMode], prev) => {
    if (!visible) return;
    if (!prev?.[0] || prev[1] !== nextMode || prev[2] !== props.userId) {
      void loadFormData();
    }
  }
);

const handleSwitchToEdit = () => {
  if (!props.canEdit || !props.userId) return;
  emit('switch-mode', 'edit');
};

const save = async () => {
  if (
    saving.value ||
    detailLoading.value ||
    detailFailed.value ||
    props.mode === 'view' ||
    (props.mode === 'add' ? !props.canAdd : !props.canEdit)
  ) {
    return;
  }
  if (!(await formRef.value?.validate().catch(() => false))) return;
  saving.value = true;
  try {
    if (props.mode === 'add') {
      await add({ ...form.value, email: form.value.email?.toLowerCase() });
    } else {
      const { account: _account, email: _email, ...profile } = form.value;
      await update(profile);
    }
    markClean(form.value);
    emit('update:modelValue', false);
    clearForm();
    emit('saved');
    ElMessage.success(t('common.saveSuccess'));
  } catch {
    /* 保留用户输入以便重试。 */
  } finally {
    saving.value = false;
  }
};
</script>

<style scoped lang="scss">
.user-form-dialog__control {
  width: 100%;
}
</style>
