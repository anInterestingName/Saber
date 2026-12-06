<template>
  <el-select
    :key="selectKey"
    v-model="value"
    filterable
    remote
    remote-show-suffix
    automatic-dropdown
    clearable
    fit-input-width
    :value-on-clear="''"
    :disabled="disabled"
    :loading="loading"
    :remote-method="search"
    :placeholder="placeholder"
    class="vpn-option-select"
    @change="selectOption"
    @keydown.ctrl.enter.capture.stop.prevent="runFooterAction"
  >
    <el-option
      v-for="option in options"
      :key="option.value"
      :label="optionLabel(option)"
      :value="option.value"
    >
      <div class="vpn-option">
        <span class="vpn-option__name">{{ option.name }}</span>
        <span v-if="identifier(option)" class="vpn-option__identifier">
          {{ identifier(option) }}
        </span>
      </div>
    </el-option>
    <template #loading>
      <span role="status">{{ t('vpn.optionSelect.searching') }}</span>
    </template>
    <template #empty>
      <span role="status">{{ emptyText }}</span>
    </template>
    <template v-if="failed || nextOffset !== undefined" #footer>
      <div class="vpn-option-footer">
        <span v-if="failed && nextOffset !== undefined" role="status">
          {{ t('vpn.optionSelect.loadNextFailed') }}
        </span>
        <el-button
          link
          type="primary"
          :loading="loadingMore"
          aria-keyshortcuts="Control+Enter"
          @mousedown.prevent
          @click="runFooterAction"
        >
          {{ footerLabel }}<kbd>Ctrl+Enter</kbd>
        </el-button>
      </div>
    </template>
  </el-select>
</template>

<script setup lang="ts">
import { computed, onScopeDispose, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useFormDisabled } from 'element-plus';
import { searchVpnOptions, type VpnOptionSource } from '@/api/vpn/options';
import { useUserStore } from '@/store/user';

const value = defineModel<string>({ required: true });
const props = withDefaults(
  defineProps<{
    source: VpnOptionSource;
    tenantId?: string;
    panelId?: string;
    panelLabel?: string;
    disabled?: boolean;
  }>(),
  { disabled: undefined }
);
const emit = defineEmits<{ change: [value: string, label: string] }>();
const { t } = useI18n();
const user = useUserStore();
const formDisabled = useFormDisabled();
const needsTenant = computed(() => props.source === 'bind-users' && !props.tenantId);
const disabled = computed(() => props.disabled || formDisabled.value || needsTenant.value);
const placeholder = computed(() => {
  if (needsTenant.value) return t('vpn.optionSelect.selectTenantFirst');
  if (props.source === 'panel-accounts') return t('vpn.optionSelect.searchPanelUsername');
  return props.source.endsWith('-users')
    ? t('vpn.optionSelect.searchUser')
    : t('vpn.optionSelect.searchTenant');
});

type Option = Awaited<ReturnType<typeof searchVpnOptions>>['options'][number];
const selectKey = ref(0);
const options = ref<Option[]>([]);
const nextOffset = ref<number>();
const loading = ref(false);
const loadingMore = ref(false);
const failed = ref(false);
const searched = ref(false);
let keyword = '';
let request: AbortController | undefined;

const identifier = (option: Option) => option.identifier || props.panelLabel;
const optionLabel = (option: Option) => {
  const metadata = identifier(option);
  return metadata
    ? t('vpn.common.labelWithCode', { label: option.name, code: metadata })
    : option.name;
};
const selectOption = (value: string) => {
  const option = options.value.find(item => item.value === value);
  emit('change', value, option ? optionLabel(option) : '');
};
const emptyText = computed(() => {
  if (failed.value && nextOffset.value === undefined) return t('vpn.optionSelect.loadFailed');
  if (!searched.value) return placeholder.value;
  if (nextOffset.value !== undefined) return t('vpn.optionSelect.emptyWithMore');
  if (props.source === 'panel-accounts' && !keyword) {
    return t('vpn.optionSelect.noClaimableAccounts');
  }
  return t('vpn.optionSelect.noMatches');
});
const footerLabel = computed(() => {
  if (nextOffset.value === undefined) return t('vpn.optionSelect.retry');
  return failed.value ? t('vpn.optionSelect.retryLoadMore') : t('vpn.optionSelect.loadMore');
});

const load = async (offset?: number) => {
  if (disabled.value) return;
  request?.abort();
  const current = new AbortController();
  request = current;
  loading.value = offset === undefined;
  loadingMore.value = offset !== undefined;
  failed.value = false;
  try {
    const page = await searchVpnOptions(
      props.source,
      { tenantId: props.tenantId, panelId: props.panelId, keyword, offset },
      current.signal
    );
    if (current.signal.aborted) return;
    const merged = new Map(options.value.map(option => [option.value, option]));
    for (const option of page.options) merged.set(option.value, option);
    options.value = [...merged.values()];
    nextOffset.value = page.nextOffset;
    searched.value = true;
  } catch {
    if (!current.signal.aborted) failed.value = true;
  } finally {
    if (!current.signal.aborted) {
      loading.value = false;
      loadingMore.value = false;
    }
  }
};

const search = (term: string) => {
  if (disabled.value) return;
  keyword = term.trim();
  options.value = [];
  nextOffset.value = undefined;
  void load();
};

const runFooterAction = () => {
  if (loading.value || loadingMore.value) return;
  if (failed.value || nextOffset.value !== undefined) void load(nextOffset.value);
};

const reset = () => {
  request?.abort();
  keyword = '';
  options.value = [];
  nextOffset.value = undefined;
  loading.value = false;
  loadingMore.value = false;
  failed.value = false;
  searched.value = false;
};

watch(
  [
    () => props.source,
    () => props.tenantId,
    () => props.panelId,
    () => user.userInfo?.userId,
    () => user.userInfo?.tenantId,
    () => user.userInfo?.roleId,
  ],
  () => {
    reset();
    value.value = '';
    selectKey.value++;
  },
  { flush: 'sync' }
);
watch(
  disabled,
  isDisabled => {
    if (isDisabled) reset();
  },
  { flush: 'sync' }
);
onScopeDispose(reset);
</script>

<style scoped>
.vpn-option-select {
  width: 100%;
}

.vpn-option {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.vpn-option__name,
.vpn-option__identifier {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.vpn-option__identifier,
.vpn-option-footer kbd {
  color: var(--saber-text-secondary);
  font-size: var(--saber-font-size-xs);
}

.vpn-option-footer {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--saber-space-2);
}

.vpn-option-footer kbd {
  margin-inline-start: var(--saber-space-2);
}
</style>
