<template>
  <div class="plan-inbound-picker">
    <el-select
      :model-value="selection?.panelId"
      :aria-label="t('vpn.plan.inboundPanel')"
      :placeholder="t('vpn.plan.inboundPanel')"
      :loading="loading"
      @update:model-value="selectPanel"
    >
      <el-option
        v-for="item in panels"
        :key="item.scope.panelId"
        :label="`${item.name} · ${item.scope.protocol}`"
        :value="item.scope.panelId"
      />
    </el-select>
    <el-select
      v-if="selection"
      :model-value="selection.inboundIds"
      :aria-label="t('vpn.plan.inboundNodes')"
      :placeholder="t('vpn.plan.inboundNodes')"
      :disabled="!selectedPanel?.synced"
      multiple
      filterable
      @update:model-value="selectNodes"
    >
      <el-option v-for="node in nodes" :key="node.id" :label="node.tag" :value="node.id" />
    </el-select>
    <inline-hint
      v-if="failed"
      tone="danger"
      :text="t('vpn.plan.inboundOptionsFailed')"
      :action-text="t('common.reload')"
      :action-loading="loading"
      @action="load"
    />
    <inline-hint v-else-if="!loading && hint" :text="hint" tone="warning" />
  </div>
</template>

<script setup lang="ts">
import { computed, onScopeDispose, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  listPlanInboundOptions,
  type PlanInboundPanel,
  type PlanInboundScope,
  type PlanInboundSelection,
} from '@/api/vpn/plans';
import InlineHint from '@/components/inline-hint/main.vue';

const props = defineProps<{ planId: string; savedScope?: PlanInboundScope }>();
const selection = defineModel<PlanInboundSelection>();
const { t } = useI18n();
const panels = ref<PlanInboundPanel[]>([]);
const loading = ref(false);
const failed = ref(false);
let request: AbortController | undefined;
const selectedPanel = computed(() =>
  panels.value.find(item => item.scope.panelId === selection.value?.panelId)
);
const nodes = computed(() => selectedPanel.value?.scope.nodes ?? []);
const hint = computed(() => {
  if (!panels.value.length) return t('vpn.plan.inboundNeedsBinding');
  if (selection.value && !selectedPanel.value) return t('vpn.plan.inboundNeedsBinding');
  if (selectedPanel.value && !selectedPanel.value.synced) return t('vpn.plan.inboundNeedsRefresh');
  if (selectedPanel.value && !nodes.value.length) return t('vpn.plan.inboundNonePublished');
  const unavailable = selection.value?.inboundIds.filter(
    id => !nodes.value.some(node => node.id === id)
  );
  if (unavailable?.length) {
    const tags = unavailable.map(
      id => props.savedScope?.nodes.find(node => node.id === id)?.tag ?? id
    );
    return t('vpn.plan.inboundUnavailable', { tags: tags.join(', ') });
  }
  return '';
});

const selectPanel = (panelId: string) => {
  if (panelId !== selection.value?.panelId) selection.value = { panelId, inboundIds: [] };
};
const selectNodes = (inboundIds: string[]) => {
  if (selection.value) selection.value = { ...selection.value, inboundIds };
};

const load = async () => {
  request?.abort();
  const controller = new AbortController();
  request = controller;
  loading.value = true;
  failed.value = false;
  try {
    const { data } = await listPlanInboundOptions(props.planId, controller.signal);
    if (!controller.signal.aborted) panels.value = data.data.panels;
  } catch {
    if (!controller.signal.aborted) failed.value = true;
  } finally {
    if (!controller.signal.aborted) loading.value = false;
  }
};

void load();
onScopeDispose(() => request?.abort());
</script>

<style scoped>
.plan-inbound-picker {
  display: grid;
  gap: var(--saber-space-2);
  width: 100%;
}
</style>
