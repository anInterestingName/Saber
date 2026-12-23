<template>
  <el-divider />
  <list-panel :loading="loading" :failed="!!error" :error-text="error" @retry="load()">
    <template #actions>
      <el-space wrap>
        <el-select
          v-model="view"
          :aria-label="t('vpn.inboundReview.title')"
          :disabled="busy"
          @change="openView"
        >
          <el-option
            v-for="item in views"
            :key="item"
            :value="item"
            :label="t(`vpn.inboundReview.${item}`)"
          />
        </el-select>
        <el-button :disabled="busy" @click="load()">{{ t('vpn.inboundReview.preview') }}</el-button>
        <el-button
          v-if="view === 'accounts'"
          type="primary"
          :loading="busy"
          :disabled="!canApply || !selected.length"
          @click="reviewSelected"
        >
          {{ t('vpn.inboundReview.reviewSelected', { count: selected.length }) }}
        </el-button>
      </el-space>
    </template>
    <inline-hint v-if="summary" role="status">{{ summary }}</inline-hint>
    <el-table :data="rows" row-key="id" @selection-change="selectRows">
      <el-table-column
        v-if="view === 'accounts'"
        type="selection"
        :selectable="reviewable"
        width="48"
      />
      <el-table-column :label="t('vpn.inboundReview.subject')" min-width="165">
        <template #default="{ row }">
          <div>{{ row.username || row.name || row.id }}</div>
          <small
            >{{ row.tenantId
            }}<template v-if="hasID(row.accountId)"> · {{ row.accountId }}</template></small
          >
        </template>
      </el-table-column>
      <el-table-column :label="t('vpn.inboundReview.source')" min-width="185">
        <template #default="{ row }">
          <div v-if="hasID(row.versionId)">
            {{ t('vpn.inboundReview.versionId', { id: row.versionId }) }}
          </div>
          <div v-if="hasID(row.orderId)">
            {{ t('vpn.inboundReview.orderId', { id: row.orderId }) }}
          </div>
          <small v-if="row.updatedAt">{{ timestampText(row.updatedAt) }} · {{ row.actorId }}</small>
          <div v-if="row.requestId">
            <small :title="row.requestId">{{ row.requestId.slice(0, 36) }}</small>
          </div>
        </template>
      </el-table-column>
      <el-table-column :label="t('vpn.inboundReview.observed')" min-width="130">
        <template #default="{ row }">{{ row.observedTags?.join('、') || '—' }}</template>
      </el-table-column>
      <el-table-column :label="t('vpn.inboundReview.target')" min-width="130">
        <template #default="{ row }">{{ row.targetTags?.join('、') || '—' }}</template>
      </el-table-column>
      <el-table-column :label="t('vpn.inboundReview.result')" min-width="185">
        <template #default="{ row }">
          <div>
            {{ label(row.state) }}<template v-if="row.reason"> · {{ label(row.reason) }}</template>
          </div>
          <small v-if="row.frozen || row.remoteStatus">
            <template v-if="row.frozen">{{ t('vpn.inboundReview.frozen') }}</template>
            <template v-if="row.frozen && row.remoteStatus"> · </template>
            <template v-if="row.remoteStatus">{{ label(row.remoteStatus) }}</template>
          </small>
        </template>
      </el-table-column>
      <el-table-column
        v-if="view === 'accounts' || view === 'history' || view === 'orders'"
        :label="t('vpn.inboundReview.action')"
        min-width="115"
      >
        <template #default="{ row }">
          <el-button
            v-if="view === 'accounts' && row.state === 'adoptable'"
            link
            type="primary"
            :disabled="!canApply"
            @click="openAdoption(row.id)"
          >
            {{ t('vpn.inboundReview.adopt') }}
          </el-button>
          <el-button
            v-if="view === 'history' && row.state === 'pending'"
            link
            type="primary"
            :disabled="busy"
            @click="resume(row.id)"
          >
            {{ t('vpn.inboundReview.retry') }}
          </el-button>
          <el-button
            v-if="view === 'orders' && row.legacyOrderMappingAllowed"
            link
            type="primary"
            :disabled="!canApply"
            @click="openAdoption(row.id)"
          >
            {{ t('vpn.inboundReview.mapOrder') }}
          </el-button>
        </template>
      </el-table-column>
    </el-table>
    <el-space wrap>
      <el-button :disabled="busy || loading || !pageStack.length" @click="previousPage">{{
        t('vpn.inboundReview.previous')
      }}</el-button>
      <el-button :disabled="busy || loading || !hasID(nextAfter)" @click="nextPage">{{
        t('vpn.inboundReview.next')
      }}</el-button>
    </el-space>
  </list-panel>

  <app-dialog
    v-model="adoptionOpen"
    :title="
      t(
        candidate?.legacyOrderMappingAllowed
          ? 'vpn.inboundReview.mapOrder'
          : 'vpn.inboundReview.adopt'
      )
    "
    size="sm"
    :submitting="busy"
  >
    <template v-if="candidate">
      <p>{{ candidate.tenantId }} · {{ candidate.username || candidate.name }}</p>
      <p>
        {{ t('vpn.inboundReview.versionId', { id: candidate.versionId }) }} ·
        {{ t('vpn.inboundReview.cycleId', { id: candidate.cycleId }) }}
      </p>
      <p v-if="!candidate.legacyOrderMappingAllowed">
        {{ t('vpn.inboundReview.observed') }} · {{ candidate.observedTags.join('、') }}
      </p>
      <p v-if="!candidate.legacyOrderMappingAllowed">
        {{
          t('vpn.inboundReview.snapshot', {
            expires: dateText(Number(candidate.expiresAt)),
            quota: formatQuota(candidate.quotaBytes),
          })
        }}
      </p>
      <inline-hint>{{ t('vpn.inboundReview.mappingHelp') }}</inline-hint>
      <el-form label-position="top" @submit.prevent="adopt">
        <el-form-item :label="t('vpn.inboundReview.target')">
          <el-select v-model="targetTags" multiple filterable :disabled="busy">
            <el-option
              v-for="node in adoptionOptions"
              :key="node.id"
              :value="node.tag"
              :label="node.tag"
            />
          </el-select>
        </el-form-item>
      </el-form>
    </template>
    <template #footer>
      <el-button :disabled="busy" @click="adoptionOpen = false">{{ t('common.cancel') }}</el-button>
      <el-button
        type="primary"
        :loading="busy"
        :disabled="!canApply || !targetTags.length"
        @click="adopt"
      >
        {{ t('vpn.inboundReview.confirmAdoption') }}
      </el-button>
    </template>
  </app-dialog>
</template>

<script setup lang="ts">
import { computed, onScopeDispose, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import InlineHint from '@/components/inline-hint/main.vue';
import AppDialog from '@/components/app-dialog/main.vue';
import ListPanel from '@/components/list-panel/main.vue';
import {
  applyInboundReview,
  listInboundReview,
  type InboundReviewRequest,
  type InboundReviewRow,
  type InboundReviewView,
  type PanelInboundCatalog,
} from '@/api/vpn/panel';
import { dateText, formatQuota, timestampText } from '../accountPresentation';

const props = defineProps<{ panelId: string; catalog: PanelInboundCatalog }>();
const { t, te } = useI18n();
const views: InboundReviewView[] = ['accounts', 'versions', 'orders', 'history'];
const view = ref<InboundReviewView>('accounts');
const rows = ref<InboundReviewRow[]>([]);
const selected = ref<InboundReviewRow[]>([]);
const busy = ref(false);
const loading = ref(false);
const error = ref('');
const summary = ref('');
const after = ref('0');
const nextAfter = ref('0');
const pageStack = ref<string[]>([]);
const adoptionOpen = ref(false);
const candidate = ref<InboundReviewRow>();
const targetTags = ref<string[]>([]);
const writes = new AbortController();
let search: AbortController | undefined;
const requestKeys = new Map<string, string>();

const canApply = computed(
  () =>
    !busy.value &&
    !loading.value &&
    props.catalog.syncState === 'SYNCED' &&
    hasID(props.catalog.revision)
);
const adoptionOptions = computed(() =>
  props.catalog.records.filter(
    node =>
      node.protocol === props.catalog.createProtocol &&
      !node.missing &&
      (node.published || (!node.reappeared && candidate.value?.observedTags?.includes(node.tag)))
  )
);
const hasID = (id?: string) => Boolean(id && id !== '0');
const label = (value: string) =>
  te(`vpn.inboundReview.labels.${value}`) ? t(`vpn.inboundReview.labels.${value}`) : value;
const reviewable = (row: InboundReviewRow) => row.state === 'ready' || row.state === 'drift';
const selectRows = (selection: InboundReviewRow[]) => {
  selected.value = selection;
};

const load = async () => {
  search?.abort();
  const controller = new AbortController();
  search = controller;
  loading.value = true;
  error.value = '';
  try {
    const { data } = await listInboundReview(
      props.panelId,
      view.value,
      after.value,
      controller.signal
    );
    if (controller.signal.aborted) return;
    rows.value = data.data.records;
    nextAfter.value = data.data.nextAfterId;
    selected.value = [];
  } catch {
    if (!controller.signal.aborted) error.value = t('vpn.inboundReview.loadFailed');
  } finally {
    if (!controller.signal.aborted) loading.value = false;
  }
};

const openView = () => {
  rows.value = [];
  selected.value = [];
  after.value = nextAfter.value = '0';
  pageStack.value = [];
  void load();
};
const previousPage = () => {
  after.value = pageStack.value.pop() ?? '0';
  void load();
};
const nextPage = () => {
  pageStack.value.push(after.value);
  after.value = nextAfter.value;
  void load();
};

const payload = (row: InboundReviewRow, mapping?: string[]): InboundReviewRequest => {
  const req = {
    panelId: props.panelId,
    revision: props.catalog.revision,
    accountId: row.accountId,
  };
  const adoption = mapping
    ? {
        versionId: row.versionId,
        cycleId: row.cycleId,
        targetTags: mapping,
        observedTags: row.observedTags,
      }
    : {};
  return { ...req, ...adoption, requestId: '' };
};

const run = async (requests: InboundReviewRequest[]) => {
  if (busy.value || !requests.length) return;
  busy.value = true;
  let verified = 0;
  let pending = 0;
  let failed = 0;
  summary.value = '';
  const batch = Array.from(crypto.getRandomValues(new Uint8Array(16)), value =>
    value.toString(16).padStart(2, '0')
  ).join('');
  try {
    for (const [index, req] of requests.entries()) {
      if (writes.signal.aborted) return;
      const key = JSON.stringify(req);
      req.requestId ||= requestKeys.get(key) ?? `${batch}-${index + 1}`;
      requestKeys.set(key, req.requestId);
      try {
        const { data } = await applyInboundReview(req, writes.signal);
        if (data.data.state === 'verified') verified++;
        else if (data.data.state === 'pending') pending++;
        else failed++;
        if (data.data.state !== 'pending') requestKeys.delete(key);
      } catch {
        failed++;
      }
    }
    summary.value = t('vpn.inboundReview.summary', { verified, pending, failed });
    await load();
  } finally {
    busy.value = false;
  }
};

const reviewSelected = () => {
  if (canApply.value) void run(selected.value.map(row => payload(row)));
};
const openAdoption = (id: string) => {
  const row = rows.value.find(item => item.id === id);
  if (!row) return;
  candidate.value = row;
  targetTags.value = [];
  adoptionOpen.value = true;
};
const adopt = async () => {
  if (!canApply.value || !candidate.value || !targetTags.value.length) return;
  const req = payload(candidate.value, [...targetTags.value].sort());
  adoptionOpen.value = false;
  await run([req]);
};
const resume = (id: string) => {
  const row = rows.value.find(item => item.id === id);
  if (!row) return;
  const req = payload(row, row.adoption ? row.targetTags : undefined);
  void run([{ ...req, revision: row.revision, requestId: row.requestId }]);
};

watch(() => `${props.catalog.revision}:${props.catalog.attemptedAt}`, openView);
void load();
onScopeDispose(() => {
  search?.abort();
  writes.abort();
});
</script>
