<template>
  <search-panel
    ref="searchForm"
    :model="filters"
    :loading="loading"
    @search="submitSearch"
    @reset="resetSearch"
  >
    <el-col :xs="24" :md="8">
      <el-form-item
        :label="t('commerce.payment.merchant')"
        prop="merchant_id"
        :rules="merchantIdRules"
      >
        <el-input v-model.trim="filters.merchant_id" maxlength="19" clearable />
      </el-form-item>
    </el-col>
    <el-col :xs="24" :md="8">
      <el-form-item :label="t('common.status')">
        <el-select v-model="filters.state" clearable>
          <el-option value="OPEN" :label="t('commerce.recharge.discrepancyOpen')" />
          <el-option value="RESOLVED" :label="t('commerce.recharge.discrepancyResolved')" />
        </el-select>
      </el-form-item>
    </el-col>
  </search-panel>
  <list-panel
    :title="t('commerce.recharge.discrepancies')"
    :failed="failed"
    :loading="loading"
    @retry="load"
  >
    <template #actions>
      <el-button :loading="loading" @click="load">{{ t('common.refresh') }}</el-button>
    </template>
    <el-table v-loading="loading" :data="data" row-key="id">
      <el-table-column :label="t('commerce.recharge.discrepancyType')" min-width="155">
        <template #default="{ row }">
          <status-tag type="warning" :label="t(`commerce.recharge.discrepancyKind.${row.kind}`)" />
        </template>
      </el-table-column>
      <el-table-column :label="t('commerce.payment.merchant')" min-width="160">
        <template #default="{ row }">
          <copy-chip :value="row.merchant_id" size="small" plain />
        </template>
      </el-table-column>
      <el-table-column :label="t('commerce.recharge.orderId')" min-width="180">
        <template #default="{ row }">
          <copy-chip :value="row.recharge_id" size="small" plain />
        </template>
      </el-table-column>
      <el-table-column
        :label="t('commerce.recharge.reference')"
        min-width="160"
        show-overflow-tooltip
      >
        <template #default="{ row }">
          <span class="saber-mono">{{ row.reference || '—' }}</span>
        </template>
      </el-table-column>
      <el-table-column :label="t('common.status')" min-width="115">
        <template #default="{ row }">
          <status-tag
            :type="row.state === 'OPEN' ? 'warning' : 'success'"
            :label="
              t(
                row.state === 'OPEN'
                  ? 'commerce.recharge.discrepancyOpen'
                  : 'commerce.recharge.discrepancyResolved'
              )
            "
          />
        </template>
      </el-table-column>
      <el-table-column
        prop="resolution"
        :label="t('commerce.recharge.resolution')"
        min-width="150"
        show-overflow-tooltip
      />
      <el-table-column :label="t('commerce.recharge.updatedAt')" min-width="175">
        <template #default="{ row }">
          <span class="saber-mono">{{ formatDateTime(row.updated_at) }}</span>
        </template>
      </el-table-column>
      <el-table-column
        v-if="canResolve"
        :label="t('common.actions')"
        width="130"
        fixed="right"
        align="center"
      >
        <template #default="{ row }">
          <row-actions
            v-if="row.state === 'OPEN'"
            :actions="[{ key: 'resolve', label: t('commerce.recharge.resolve') }]"
            @action="() => openResolution(row as PaymentDiscrepancy)"
          />
        </template>
      </el-table-column>
    </el-table>
    <template v-if="page.total > page.pageSize || page.currentPage > 1" #footer>
      <list-pagination
        :current-page="page.currentPage"
        :page-size="page.pageSize"
        :total="page.total"
        @change="paginate"
      />
    </template>
  </list-panel>

  <form-dialog
    v-model="visible"
    :entity-name="t('commerce.recharge.discrepancies')"
    :title="t('commerce.recharge.resolve')"
    :submitting="saving"
    :dirty="dirty && !saving"
    size="sm"
    mode="edit"
    destroy-on-close
    @confirm="submit"
  >
    <el-form ref="form" :model="draft" :rules="rules" label-position="top">
      <el-form-item :label="t('commerce.recharge.resolution')" prop="resolution">
        <el-input v-model.trim="draft.resolution" type="textarea" maxlength="500" show-word-limit />
      </el-form-item>
    </el-form>
  </form-dialog>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from 'vue';
import type { FormInstance } from 'element-plus';
import { useI18n } from 'vue-i18n';
import {
  getPaymentDiscrepancies,
  resolvePaymentDiscrepancy,
  type PaymentDiscrepancy,
  type PaymentDiscrepancyQuery,
} from '@/api/commerce/payment';
import CopyChip from '@/components/copy-chip/main.vue';
import FormDialog from '@/components/form-dialog/main.vue';
import ListPagination from '@/components/list-pagination/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import RowActions from '@/components/row-actions/main.vue';
import SearchPanel from '@/components/search-panel/main.vue';
import StatusTag from '@/components/status-tag/main.vue';
import { useFormDirty } from '@/composables/useFormDirty';
import { usePagedList } from '@/composables/usePagedList';
import { useUserStore } from '@/store/user';
import type { PaginationChange } from '@/types/list';
import { showSuccessMessage } from '@/utils/feedback';
import { getAuthSession, isSessionCurrent } from '@/utils/session';
import { positiveInt64 } from '../adminInput';
import { formatDateTime } from '../selfServicePresentation';

const { t } = useI18n();
const user = useUserStore();
const canResolve = computed(() => user.permission['commerce:payment:reconcile:resolve'] === true);
const searchForm = ref<Pick<FormInstance, 'validate' | 'clearValidate'>>();
const blank = (): PaymentDiscrepancyQuery => ({ merchant_id: '', state: 'OPEN' });
const filters = ref(blank());
const merchantIdRules = computed(() => [
  {
    validator: (_rule: object, value: string) => !value || positiveInt64(value),
    message: t('commerce.common.validPositiveInt'),
    trigger: 'blur',
  },
]);
const { data, page, loading, failed, load, search, changePage, changeSize } = usePagedList({
  fetcher: (current, size, query, signal) =>
    getPaymentDiscrepancies(current, size, query, false, signal),
  createInitialQuery: blank,
  resolveResponse: response => ({ records: response.records, total: Number(response.total) }),
});
const submitSearch = async () => {
  if (!(await searchForm.value?.validate().catch(() => false))) return;
  await search(filters.value);
};
const resetSearch = () => {
  filters.value = blank();
  searchForm.value?.clearValidate();
  return search(filters.value);
};
const paginate = ({ currentPage, pageSize }: PaginationChange) =>
  pageSize === page.value.pageSize ? changePage(currentPage) : changeSize(pageSize);
const visible = ref(false);
const form = ref<FormInstance>();
const saving = ref(false);
const draft = ref({ id: '', resolution: '' });
const { dirty, markClean } = useFormDirty(draft);
const rules = computed(() => ({
  resolution: [{ required: true, whitespace: true, message: t('commerce.payment.required') }],
}));
const openResolution = (row: PaymentDiscrepancy) => {
  if (!canResolve.value || row.state !== 'OPEN') return;
  draft.value = { id: row.id, resolution: '' };
  markClean();
  visible.value = true;
  void nextTick(() => form.value?.clearValidate());
};
const submit = async () => {
  const generation = getAuthSession()?.generation;
  if (!generation || saving.value || !canResolve.value || !form.value) return;
  saving.value = true;
  try {
    if (!(await form.value.validate().catch(() => false)) || !isSessionCurrent(generation)) return;
    await resolvePaymentDiscrepancy(draft.value);
    if (isSessionCurrent(generation)) {
      visible.value = false;
      showSuccessMessage(t('common.operationSuccess'));
      await load();
    }
  } catch {
    // Axios 展示错误，保留说明供再次提交。
  } finally {
    saving.value = false;
  }
};

onMounted(load);
defineExpose({ refresh: load, loading });
</script>
