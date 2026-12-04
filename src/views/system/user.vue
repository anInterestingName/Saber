<template>
  <page-container layout="workspace"
    ><div class="user-management-page">
      <search-panel
        :model="searchForm"
        :loading="loading"
        @search="handleSearch"
        @reset="handleReset"
      >
        <el-col :xs="24" :sm="12"
          ><el-form-item :label="t('system.user.account')"
            ><el-input v-model="searchForm.account" clearable /></el-form-item
        ></el-col>
        <el-col :xs="24" :sm="12"
          ><el-form-item :label="t('system.user.realName')"
            ><el-input v-model="searchForm.realName" clearable /></el-form-item
        ></el-col>
      </search-panel>
      <list-panel :title="t('system.user.listTitle')">
        <template #actions>
          <el-button v-if="canAdd" type="primary" :disabled="busy" @click="openForm()">{{
            t('common.add')
          }}</el-button>
          <el-button v-if="canDelete" type="danger" plain :disabled="busy" @click="deleteUsers(ids)">{{
            t('common.delete')
          }}</el-button>
          <el-button v-if="canGrant" :disabled="busy || !canSelectRoles" @click="openGrant">{{
            t('system.user.roleConfig')
          }}</el-button>
          <el-button v-if="canReset" :disabled="busy" @click="resetSelected">{{
            t('system.user.resetPassword')
          }}</el-button>
          <el-button v-if="canUnlock" :disabled="busy" @click="unlockSelected">{{
            t('system.user.unlockAccount')
          }}</el-button>
          <el-button
            v-if="userStore.isAdmin && emailSenderReady"
            :disabled="busy || selectedRows.length !== 1"
            @click="openEmailRecovery"
            >{{ t('system.user.recoverEmail') }}</el-button
          >
          <el-button v-if="canImport" :disabled="busy" @click="openImport">{{
            t('system.user.importCsv')
          }}</el-button>
          <el-button v-if="canExport" :loading="exporting" :disabled="busy" @click="exportSelected">{{
            t('system.user.exportCsv')
          }}</el-button>
        </template>
        <template #tools
          ><el-button :loading="loading" @click="refresh">{{
            t('common.refresh')
          }}</el-button></template
        >
        <el-table
          ref="tableRef"
          v-loading="loading"
          :data="data"
          row-key="id"
          @selection-change="handleSelectionChange"
        >
          <el-table-column type="selection" width="48" />
          <el-table-column prop="account" :label="t('system.user.account')" min-width="140" />
          <el-table-column prop="name" :label="t('system.user.nickname')" min-width="130" />
          <el-table-column prop="realName" :label="t('system.user.realName')" min-width="130" />
          <el-table-column :label="t('system.user.dept')" min-width="190" show-overflow-tooltip>
            <template #default="{ row }">
              <display-label
                :value="departmentReference(row.deptId)"
                :items="row.translations?.dept_id?.items"
              />
            </template>
          </el-table-column>
          <el-table-column
            :label="t('system.user.role')"
            min-width="190"
            show-overflow-tooltip
          >
            <template #default="{ row }">
              <display-label
                :value="splitUserIds(row.roleId)"
                :items="row.translations?.role_id?.items"
              />
            </template>
          </el-table-column>
          <el-table-column prop="phone" :label="t('system.user.phone')" min-width="140" />
          <el-table-column :label="t('common.status')" min-width="90">
            <template #default="{ row }">{{ userStatusLabel(row.status) }}</template>
          </el-table-column>
          <el-table-column :label="t('common.actions')" fixed="right" width="170" align="center"
            ><template #default="{ row }">
              <row-actions
                :show-view="canView"
                :show-edit="canEdit"
                :show-delete="canDelete"
                :disabled="busy"
                @view="openForm(row.id, 'view')"
                @edit="openForm(row.id, 'edit')"
                @delete="deleteUsers(row.id)"
              /> </template
          ></el-table-column>
        </el-table>
        <template #footer
          ><list-pagination
            v-model:current-page="page.currentPage"
            v-model:page-size="page.pageSize"
            :total="page.total"
            :disabled="loading || busy"
            @change="changePage"
        /></template>
      </list-panel>
      <email-recovery-dialog v-model="emailRecoveryVisible" :user-id="emailRecoveryUser" />
      <form-dialog
        v-model="dialogVisible"
        :mode="mode"
        :entity-name="t('system.user.entityName')"
        :loading="detailLoading"
        :submitting="saving"
        @confirm="save"
        @cancel="clearForm"
      >
        <el-alert
          v-if="detailFailed"
          type="error"
          :title="t('system.user.loadFailed')"
          :closable="false"
        />
        <detail-section v-else-if="mode === 'view' && viewedUser">
          <field-value :label="t('system.user.currentTenant')" :value="viewedUser.tenantId" />
          <field-value :label="t('system.user.account')" :value="viewedUser.account" />
          <field-value :label="t('system.user.nickname')" :value="viewedUser.name" />
          <field-value :label="t('system.user.realName')" :value="viewedUser.realName" />
          <field-value :label="t('system.user.email')" :value="viewedUser.email" />
          <field-value :label="t('system.user.phone')" :value="viewedUser.phone" />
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
          <field-value
            :label="t('system.user.accountStatus')"
            :value="userStatusLabel(viewedUser.status)"
          />
        </detail-section>
        <el-form
          v-if="mode !== 'view'"
          ref="formRef"
          :model="form"
          :rules="rules"
          label-width="auto"
          :disabled="detailLoading || detailFailed"
        >
          <el-form-item :label="t('system.user.currentTenant')"
            ><el-input :model-value="form.tenantId || sessionTenant" disabled
          /></el-form-item>
          <el-form-item v-if="mode === 'add'" :label="t('system.user.password')"
            ><el-input
              v-model="form.password"
              type="password"
              show-password
              autocomplete="new-password"
              :placeholder="t('system.user.passwordPlaceholder')"
          /></el-form-item>
          <el-form-item :label="t('system.user.nickname')" prop="name"
            ><el-input v-model="form.name"
          /></el-form-item>
          <el-form-item :label="t('system.user.realName')"
            ><el-input v-model="form.realName"
          /></el-form-item>
          <el-form-item :label="t('system.user.email')" :prop="mode === 'add' ? 'email' : undefined">
            <el-input
              v-model.trim="form.email"
              :disabled="mode !== 'add'"
              maxlength="254"
              inputmode="email"
            />
          </el-form-item>
          <el-form-item :label="t('system.user.phone')"
            ><el-input v-model="form.phone"
          /></el-form-item>
          <el-form-item :label="t('system.user.dept')"
            ><el-tree-select
              v-model="form.deptId"
              :data="deptOptions"
              node-key="id"
              :props="{ label: 'title', children: 'children' }"
              check-strictly
              clearable
          /></el-form-item>
          <el-form-item :label="t('system.user.post')"
            ><el-select v-model="form.postId" multiple clearable filterable
              ><el-option
                v-for="post in postOptions"
                :key="post.id"
                :label="post.postName"
                :value="post.id" /></el-select
          ></el-form-item>
          <el-form-item :label="t('system.user.role')">
            <el-tree-select
              v-if="canSelectRoles"
              v-model="form.roleId"
              :data="roleOptions"
              node-key="id"
              :props="{ label: 'title', children: 'children' }"
              multiple
              check-strictly
              show-checkbox
              clearable
            />
            <el-input v-else :model-value="splitUserIds(form.roleId).join(',')" disabled />
          </el-form-item>
          <el-form-item :label="t('system.user.accountStatus')"
            ><el-select v-model="form.status"
              ><el-option :label="t('common.normal')" :value="1" /><el-option
                :label="t('common.frozen')"
                :value="2" /></el-select
          ></el-form-item>
        </el-form>
      </form-dialog>
      <app-dialog
        v-model="grantVisible"
        :title="t('system.user.grantTitle')"
        :loading="grantLoading"
        :submitting="grantSaving"
        @cancel="closeGrant"
      >
        <el-alert
          type="warning"
          :closable="false"
          :title="t('system.user.grantWarning')"
        />
        <el-alert
          v-if="grantFailed"
          type="error"
          :title="t('system.user.grantFailed')"
          :closable="false"
        />
        <tree-check-panel
          v-model="grantKeys"
          :linked="false"
          :data="roleOptions"
          :disabled="grantLoading || grantSaving || grantFailed"
        />
        <el-table v-if="grantResults.length" :data="grantResults"
          ><el-table-column prop="id" :label="t('system.user.userId')" min-width="160" /><el-table-column
            prop="message"
            :label="t('system.user.result')"
            min-width="200"
        /></el-table>
        <template #footer
          ><el-button :disabled="grantSaving" @click="closeGrant">{{ t('common.close') }}</el-button
          ><el-button
            type="primary"
            :loading="grantSaving"
            :disabled="grantLoading || grantFailed || !pendingGrantIds.length"
            @click="saveGrant"
            >{{ grantResults.length ? t('system.user.retryFailed') : t('common.save') }}</el-button
          ></template
        >
      </app-dialog>
      <app-dialog
        v-model="importVisible"
        :title="t('system.user.importTitle')"
        :submitting="importing"
        @cancel="closeImport"
      >
        <el-alert type="info" :closable="false" :title="t('system.user.importInfo')" />
        <el-upload
          v-model:file-list="importFiles"
          accept=".csv"
          :limit="1"
          :auto-upload="false"
          :disabled="importing"
          @change="importResult = undefined"
          ><el-button>{{ t('system.user.selectCsv') }}</el-button></el-upload
        >
        <el-button @click="templateDownload">{{ t('system.user.downloadTemplate') }}</el-button>
        <template v-if="importResult"
          ><p>
            {{
              t('system.user.importSummary', {
                imported: importResult.imported,
                failed: importResult.errors.length,
              })
            }}
          </p>
          <p v-if="importResult.ids.length">
            {{ t('system.user.successIds', { ids: importResult.ids.join(', ') }) }}
          </p>
          <el-table :data="importResult.errors"
            ><el-table-column
              prop="row"
              :label="t('system.user.importRowNumber')"
              min-width="120"
            /><el-table-column
              prop="message"
              :label="t('system.user.importReason')"
              min-width="200"
          /></el-table>
        </template>
        <template #footer
          ><el-button :disabled="importing" @click="closeImport">{{ t('common.close') }}</el-button
          ><el-button
            type="primary"
            :loading="importing"
            :disabled="!importFiles.length || !!importResult"
            @click="startImport"
            >{{ t('system.user.startImport') }}</el-button
          ></template
        >
      </app-dialog>
    </div></page-container
  >
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  ElForm,
  ElMessage,
  ElMessageBox,
  type FormRules,
  type TableInstance,
  type UploadUserFile,
} from 'element-plus';
import SearchPanel from '@/components/search-panel/main.vue';
import EmailRecoveryDialog from '@/components/email-recovery-dialog/main.vue';
import { useEmailLoginConfig } from '@/composables/useEmailLoginConfig';
import ListPanel from '@/components/list-panel/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import FormDialog from '@/components/form-dialog/main.vue';
import DetailSection from '@/components/detail-section/main.vue';
import FieldValue from '@/components/field-value/main.vue';
import DisplayLabel from '@/components/display-label/main.vue';
import AppDialog from '@/components/app-dialog/main.vue';
import RowActions from '@/components/row-actions/main.vue';
import TreeCheckPanel from '@/components/tree-check-panel/main.vue';
import { usePagedList } from '@/composables/usePagedList';
import { useRemoteDetail } from '@/composables/useRemoteDetail';
import { useTableSelection } from '@/composables/useTableSelection';
import {
  getList,
  getUser,
  add,
  update,
  remove,
  grant,
  resetPassword,
  unlock,
  importUsers,
  exportUsers,
  downloadUserTemplate,
  splitUserIds,
  type UserRecord,
  type UserInput,
  type UserQuery,
  type UserImportResult,
  type UserGrantResult,
} from '@/api/system/user';
import { getDeptTree } from '@/api/system/dept';
import { getRoleTree } from '@/api/system/role';
import { getPostList, type PostRecord } from '@/api/system/post';
import { useUserStore } from '@/store/user';
import { hasActionPermission } from '@/utils/permission';
import { getAuthSession } from '@/utils/session';
import { downloadBlob } from '@/utils/download';
import type { TreeNode, TreeKey } from '@/types/tree';
import type { CrudMode } from '@/types/crud';
import type { PaginationChange } from '@/types/list';

const { t } = useI18n();
const userStore = useUserStore();
const { enabled: emailSenderReady } =
  useEmailLoginConfig();
const emailRecoveryVisible = ref(false);
const emailRecoveryUser = ref('');
const openEmailRecovery = () => {
  if (!userStore.isAdmin || selectedRows.value.length !== 1) return;
  emailRecoveryUser.value = String(selectedRows.value[0].id);
  emailRecoveryVisible.value = true;
};
const allowed = (action: string) =>
  hasActionPermission(userStore.permission, action, userStore.isAdmin);
const canAdd = computed(() => allowed('user:add'));
const canEdit = computed(() => allowed('user:edit'));
const canView = computed(() => allowed('user:list') || canEdit.value);
const canDelete = computed(() => allowed('user:delete'));
const canReset = computed(() => allowed('user:reset'));
const canUnlock = computed(() => canEdit.value || canReset.value);
const canImport = canAdd;
const canExport = computed(() => allowed('user:export'));
const canGrant = computed(() => canEdit.value && allowed('role:grant'));
const canSelectRoles = computed(() => allowed('role:grant') && allowed('role:list'));
const sessionTenant = getAuthSession()?.tenantId;
const searchForm = ref<UserQuery>({});
const { data, query, page, loading, load, search, reset, refresh } = usePagedList<
  UserRecord,
  UserQuery,
  Awaited<ReturnType<typeof getList>>
>({
  fetcher: getList,
  resolveResponse: res => res.data.data,
  createInitialQuery: () => ({}),
});
const { ids, selectedRows, handleSelectionChange, clearSelection } =
  useTableSelection<UserRecord>();
const tableRef = ref<TableInstance>();
watch(data, () => {
  clearSelection();
  tableRef.value?.clearSelection();
});
const handleSearch = () => void search({ ...searchForm.value });
const handleReset = () => {
  searchForm.value = {};
  void reset();
};
const changePage = (value: PaginationChange) => {
  page.value = { ...page.value, ...value };
  void load();
};
const saving = ref(false),
  deleting = ref(false),
  resetting = ref(false),
  unlocking = ref(false),
  exporting = ref(false);
const grantSaving = ref(false),
  importing = ref(false);
const busy = computed(
  () =>
    saving.value ||
    deleting.value ||
    resetting.value ||
    unlocking.value ||
    exporting.value ||
    grantSaving.value ||
    importing.value
);
const dialogVisible = ref(false),
  mode = ref<CrudMode>('add');
const form = ref<UserInput & { tenantId?: string }>({});
const formRef = ref<InstanceType<typeof ElForm>>();
const rules = computed<FormRules>(() => ({
  name: [{ required: true, message: t('system.user.nicknameRequired') }],
  email: [
    {
      validator: (_rule, value, callback) => {
        if (mode.value === 'add' && !value) return callback(new Error(t('system.user.emailRequired')));
        callback();
      },
    },
    { type: 'email', max: 254, message: t('system.user.emailInvalid') },
  ],
}));
const deptOptions = ref<TreeNode[]>([]),
  roleOptions = ref<TreeNode[]>([]),
  postOptions = ref<PostRecord[]>([]);
interface FormData {
  user: UserRecord | null;
  depts: TreeNode[];
  posts: PostRecord[];
  roles: TreeNode[];
}
const detail = useRemoteDetail<FormData, { id?: string; mode: CrudMode }>(async ({ id, mode }) => {
  if (mode === 'view' && id) {
    const user = (await getUser(id)).data.data;
    return { user, depts: [], posts: [], roles: [] };
  }
  const [depts, posts, roles, user] = await Promise.all([
    getDeptTree(),
    getPostList(),
    canSelectRoles.value ? getRoleTree() : Promise.resolve(null),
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
const viewedUser = computed(() => detail.data.value?.user);
const departmentReference = (id: string) => (id === '0' ? undefined : id);
const userStatusLabel = (status: number) => t(status === 1 ? 'common.normal' : 'common.frozen');
const viewedRelations = computed(() => {
  const user = viewedUser.value;
  if (!user) return [];
  const dept = departmentReference(user.deptId);
  return [
    { key: 'dept_id', label: t('system.user.dept'), raw: dept, value: dept },
    { key: 'role_id', label: t('system.user.role'), raw: user.roleId, value: splitUserIds(user.roleId) },
    { key: 'post_id', label: t('system.user.post'), raw: user.postId, value: splitUserIds(user.postId) },
  ];
});
const clearForm = () => {
  detail.clear();
  form.value = {};
  deptOptions.value = [];
  postOptions.value = [];
  roleOptions.value = [];
};
const openForm = async (id?: string, nextMode: CrudMode = 'add') => {
  if (
    busy.value ||
    (nextMode === 'add' ? !canAdd.value : nextMode === 'edit' ? !canEdit.value : !id || !canView.value)
  )
    return;
  clearForm();
  mode.value = nextMode;
  dialogVisible.value = true;
  form.value = { status: 1, deptId: undefined, roleId: [], postId: [] };
  const loaded = await detail.load({ id, mode: nextMode });
  if (!loaded || !dialogVisible.value || nextMode === 'view') return;
  deptOptions.value = loaded.depts;
  postOptions.value = loaded.posts;
  roleOptions.value = loaded.roles;
  const user = loaded.user;
  if (id && user)
    form.value = {
      ...user,
      deptId: user.deptId === '0' ? undefined : user.deptId,
      roleId: splitUserIds(user.roleId),
      postId: splitUserIds(user.postId),
    };
  await nextTick();
  formRef.value?.clearValidate();
};
const save = async () => {
  if (
    busy.value ||
    detailLoading.value ||
    detailFailed.value ||
    mode.value === 'view' ||
    (mode.value === 'add' ? !canAdd.value : !canEdit.value)
  )
    return;
  if (!(await formRef.value?.validate().catch(() => false))) return;
  saving.value = true;
  try {
    if (mode.value === 'add') {
      await add({ ...form.value, email: form.value.email?.toLowerCase() });
    } else {
      const { account: _account, email: _email, ...profile } = form.value;
      await update(profile);
    }
    dialogVisible.value = false;
    clearForm();
    await refresh();
    ElMessage.success(t('common.saveSuccess'));
  } catch {
    /* 保留输入供重试。 */
  } finally {
    saving.value = false;
  }
};
const deleteUsers = async (targetIds: string) => {
  if (!canDelete.value || busy.value || !targetIds) return;
  deleting.value = true;
  try {
    await ElMessageBox.confirm(t('system.user.confirmDeleteMsg'), t('tip'), { type: 'warning' });
    if (!canDelete.value) return;
    await remove(targetIds);
    await refresh();
    ElMessage.success(t('common.deleteSuccess'));
  } catch {
    /* 取消或失败保留选择。 */
  } finally {
    deleting.value = false;
  }
};
const resetSelected = async () => {
  if (!canReset.value || busy.value || !ids.value) return;
  const targetIds = ids.value;
  resetting.value = true;
  try {
    await ElMessageBox.confirm(t('system.user.confirmResetPwdMsg'), t('tip'), { type: 'warning' });
    if (!canReset.value) return;
    const result = await resetPassword(targetIds);
    ElMessage.success(t('system.user.resetPwdSuccess', { affected: result.data.data.affected }));
  } catch {
    /* 保留选择供重试。 */
  } finally {
    resetting.value = false;
  }
};
const unlockSelected = async () => {
  if (!canUnlock.value || busy.value) return;
  if (!ids.value) {
    ElMessage.warning(t('system.user.selectUnlockUser'));
    return;
  }
  const targetIds = ids.value;
  unlocking.value = true;
  try {
    await ElMessageBox.confirm(
      t('system.user.confirmUnlockMsg'),
      t('system.user.unlockConfirmTitle'),
      { type: 'warning' }
    );
    if (!canUnlock.value) return;
    const result = await unlock(targetIds);
    const { affected, unlocked, frozenIds } = result.data.data;
    const frozenNote = frozenIds.length
      ? t('system.user.unlockFrozenNote', { count: frozenIds.length })
      : '';
    if (unlocked > 0) {
      ElMessage.success(
        t('system.user.unlockSuccessMsg', { affected, unlocked, frozenNote })
      );
    } else {
      ElMessage.info(t('system.user.unlockNoneMsg', { affected, frozenNote }));
    }
  } catch {
    /* 取消或失败时保留当前选择供重试。 */
  } finally {
    unlocking.value = false;
  }
};
const grantVisible = ref(false),
  grantLoading = ref(false),
  grantFailed = ref(false);
const grantKeys = ref<TreeKey[]>([]),
  pendingGrantIds = ref<string[]>([]),
  grantResults = ref<UserGrantResult[]>([]);
let grantVersion = 0;
const closeGrant = () => {
  if (grantSaving.value) return;
  grantVersion++;
  grantVisible.value = false;
  grantKeys.value = [];
  pendingGrantIds.value = [];
  grantResults.value = [];
};
const openGrant = async () => {
  if (!canGrant.value || !canSelectRoles.value || busy.value || !selectedRows.value.length) return;
  const targets = selectedRows.value.map(row => row.id);
  const version = ++grantVersion;
  grantKeys.value = [];
  grantResults.value = [];
  pendingGrantIds.value = targets;
  grantVisible.value = true;
  grantFailed.value = false;
  grantLoading.value = true;
  try {
    const [roles, user] = await Promise.all([
      getRoleTree(),
      targets.length === 1 ? getUser(targets[0]) : Promise.resolve(null),
    ]);
    if (version !== grantVersion) return;
    roleOptions.value = roles.data.data;
    grantKeys.value = user ? splitUserIds(user.data.data.roleId) : [];
  } catch {
    if (version === grantVersion) grantFailed.value = true;
  } finally {
    if (version === grantVersion) grantLoading.value = false;
  }
};
const saveGrant = async () => {
  if (!canGrant.value || grantLoading.value || grantFailed.value || busy.value) return;
  grantSaving.value = true;
  try {
    const results = await grant(
      pendingGrantIds.value.join(','),
      grantKeys.value.map(String).join(',')
    );
    grantResults.value = [...grantResults.value.filter(row => row.success), ...results];
    pendingGrantIds.value = results.filter(row => !row.success).map(row => row.id);
    await refresh();
    if (!pendingGrantIds.value.length) ElMessage.success(t('system.user.grantAllSaved'));
  } catch {
    /* 会话失效交由全局处理，保留逐项结果。 */
  } finally {
    grantSaving.value = false;
  }
};
const importVisible = ref(false),
  importFiles = ref<UploadUserFile[]>([]),
  importResult = ref<UserImportResult>();
const openImport = () => {
  importFiles.value = [];
  importResult.value = undefined;
  importVisible.value = true;
};
const closeImport = () => {
  if (!importing.value) importVisible.value = false;
};
const startImport = async () => {
  const file = importFiles.value[0]?.raw;
  if (!canImport.value || busy.value || importResult.value || !file) return;
  if (!/\.csv$/i.test(file.name)) {
    ElMessage.warning(t('system.user.selectCsvWarning'));
    return;
  }
  importing.value = true;
  try {
    importResult.value = await importUsers(file);
    importFiles.value = [];
    if (importResult.value.imported) await refresh();
  } catch {
    /* 请求失败可重试，收到行级结果后禁止整批重放。 */
  } finally {
    importing.value = false;
  }
};
const templateDownload = async () => {
  await downloadBlob(await downloadUserTemplate(), t('system.user.importTemplateFileName'));
};
const exportSelected = async () => {
  if (!canExport.value || busy.value) return;
  exporting.value = true;
  try {
    await ElMessageBox.confirm(t('system.user.confirmExportMsg'), t('tip'));
    if (!canExport.value) return;
    await downloadBlob(await exportUsers(query.value), t('system.user.exportFileName'));
  } catch {
    /* 取消或统一错误提示。 */
  } finally {
    exporting.value = false;
  }
};
onMounted(() => void load());
</script>
<style scoped lang="scss">
.user-management-page {
  min-width: 0;
}
:deep(.el-select),
:deep(.el-tree-select) {
  width: 100%;
}
p {
  overflow-wrap: anywhere;
}
</style>
