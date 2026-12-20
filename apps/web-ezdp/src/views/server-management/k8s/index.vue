<script setup lang="ts">
import type { Cluster } from '#/api/k8s-management';

import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { Page } from '@vben/common-ui';
import { IconifyIcon, Plus } from '@vben/icons';
import { useBusinessStore } from '@vben/stores';

import {
  Alert,
  Button,
  Card,
  Empty,
  Input,
  message,
  Modal,
  Pagination,
  Spin,
  Table,
} from 'ant-design-vue';

import {
  deleteCluster,
  listClusters,
  probeCluster,
} from '#/api/k8s-management';
import MFAVerify from '#/components/mfa-verify/index.vue';
import { usePluginTab } from '#/layouts/plugin-tabs';
import { useAssetTab } from '#/router/asset-tabs';

import Actions from './actions.vue';
import ClusterForm from './form.vue';
import Kite from './kite.vue';
import ClusterVersion from './version.vue';

const route = useRoute();
const router = useRouter();
const business = useBusinessStore();
const { id, setTitle, syncTitles } = useAssetTab(route, 'cluster');
const listPath = route.path;
usePluginTab(id, Kite, {
  id,
  onOpened: setTitle,
  onBack: () => router.push({ path: listPath }),
});
const rows = ref<Cluster[]>([]);
const keyword = ref('');
const page = ref(1);
const mode = ref(
  localStorage.getItem('asset-k8s-mode') === 'grid' ? 'grid' : 'list',
);
const probing = ref(new Set<string>());
async function probe(row: Cluster) {
  if (probing.value.has(row.id)) return;
  probing.value.add(row.id);
  try {
    if (!(await mfa.value?.checkMFA())) return;
    const updated = await probeCluster(row.id, business.currentRoleId);
    const target = rows.value.find((item) => item.id === row.id);
    if (!target) return;
    Object.assign(target, updated);
    if (updated.version) message.success('已更新集群版本');
    else message.warning('探测失败，请检查集群连接及版本读取权限。');
  } finally {
    probing.value.delete(row.id);
  }
}
const editing = ref<Cluster>();
const creating = ref(false);
const loading = ref(false);
const failed = ref(false);
const filtered = computed(() =>
  rows.value.filter((row) =>
    [row.name, row.server, row.remark, row.version || '', row.platform || '']
      .join(' ')
      .toLowerCase()
      .includes(keyword.value.trim().toLowerCase()),
  ),
);
const visible = computed(() =>
  filtered.value.slice((page.value - 1) * 12, page.value * 12),
);
let sequence = 0;
async function load() {
  const current = ++sequence;
  loading.value = true;
  failed.value = false;
  try {
    const data = await listClusters();
    if (sequence === current) {
      rows.value = data;
      syncTitles(data);
      page.value = Math.min(
        page.value,
        Math.max(1, Math.ceil(filtered.value.length / 12)),
      );
    }
  } catch {
    if (sequence === current) failed.value = true;
  } finally {
    if (sequence === current) loading.value = false;
  }
}
watch(mode, (value) => localStorage.setItem('asset-k8s-mode', value));
watch(keyword, () => (page.value = 1));
watch(
  [() => business.currentBusinessLineId, () => business.currentRoleId],
  () => {
    sequence++;
    rows.value = [];
    creating.value = false;
    if (!id) load();
  },
);
if (!id) void load();
function saved() {
  creating.value = false;
  keyword.value = '';
  load();
}

async function edit(row?: Cluster) {
  if (!(await mfa.value?.checkMFA())) return;
  editing.value = row;
  creating.value = true;
}
function enter(row: Cluster) {
  router.push({ path: route.path, query: { cluster: row.id } });
}
async function remove(row: Cluster) {
  if (!(await mfa.value?.checkMFA())) return;
  Modal.confirm({
    title: `删除集群「${row.name}」？`,
    content:
      '将移除本业务线保存的连接配置，关闭关联的 Kite 会话。实际 Kubernetes 集群及其资源不受影响。',
    okType: 'danger',
    okText: '删除',
    cancelText: '取消',
    async onOk() {
      await deleteCluster(row.id);
      message.success('集群已删除');
      await load();
    },
  });
}
const rowEvents = (row: Cluster) => ({
  onClick: () => enter(row),
  style: { cursor: 'pointer' },
});
const mfa = ref<InstanceType<typeof MFAVerify>>();
</script>
<template>
  <Page v-if="!id">
    <Card :body-style="{ padding: '18px' }">
      <div class="mb-4 flex flex-wrap items-center gap-3">
        <h2 class="mr-auto flex items-center gap-2 text-base font-semibold">
          K8s 集群
          <span class="bg-muted text-muted-foreground rounded px-2 text-xs">{{
            rows.length
          }}</span>
        </h2>
        <Input
          v-model:value="keyword"
          allow-clear
          placeholder="搜索名称、地址、版本或备注"
          style="width: 230px"
        >
          <template #prefix>
            <IconifyIcon
              icon="mdi:magnify"
              class="text-muted-foreground size-4"
            />
          </template>
        </Input>
        <Button title="刷新" :loading="loading" @click="load">
          <template #icon>
            <IconifyIcon icon="mdi:refresh" class="size-4" />
          </template>
        </Button>
        <Button type="primary" @click="edit()">
          <Plus class="mr-1 size-4" />新建集群
        </Button>
        <div class="flex overflow-hidden rounded border">
          <button
            v-for="v in ['grid', 'list']"
            :key="v"
            class="toggle"
            :aria-pressed="mode === v"
            :title="v === 'grid' ? '卡片视图' : '列表视图'"
            @click="mode = v"
          >
            <IconifyIcon :icon="`mdi:view-${v}`" class="size-4" />
          </button>
        </div>
      </div>
      <Spin :spinning="loading">
        <Alert
          v-if="failed"
          type="error"
          message="集群列表加载失败，请刷新重试"
        />
        <Empty
          v-else-if="visible.length === 0"
          class="py-12"
          :description="
            loading
              ? '加载中…'
              : keyword
                ? '没有匹配的集群'
                : '当前业务线暂无集群，请新建集群导入 kubeconfig'
          "
        />
        <Table
          v-else-if="mode === 'list'"
          :data-source="visible"
          row-key="id"
          :pagination="false"
          :custom-row="rowEvents"
          :scroll="{ x: 1180 }"
          size="middle"
          bordered
        >
          <Table.Column title="集群名称" :width="215">
            <template #default="{ record }">
              <button
                class="flex w-full items-center gap-2 text-left font-medium"
              >
                <IconifyIcon icon="logos:kubernetes" class="size-6 shrink-0" />
                <span class="break-all">{{ record.name }}</span>
              </button>
            </template>
          </Table.Column>
          <Table.Column title="版本 / 平台" :width="250">
            <template #default="{ record }">
              <ClusterVersion
                :cluster="record"
                :loading="probing.has(record.id)"
                @probe="probe(record)"
              />
            </template>
          </Table.Column>
          <Table.Column title="API Server" data-index="server" ellipsis />
          <Table.Column title="备注" :width="170" ellipsis>
            <template #default="{ record }">
              {{ record.remark || '—' }}
            </template>
          </Table.Column>
          <Table.Column title="创建时间" :width="185">
            <template #default="{ record }">
              {{ new Date(record.createdAt).toLocaleString() }}
            </template>
          </Table.Column>
          <Table.Column title="操作" fixed="right" :width="215">
            <template #default="{ record }">
              <Actions
                @open="enter(record)"
                @edit="edit(record)"
                @remove="remove(record)"
              />
            </template>
          </Table.Column>
        </Table>
        <div v-else class="cluster-grid">
          <article
            v-for="row in visible"
            :key="row.id"
            class="cluster-card"
            @click="enter(row)"
          >
            <div class="flex items-center gap-3">
              <IconifyIcon icon="logos:kubernetes" class="size-10 shrink-0" />
              <div class="min-w-0 flex-1">
                <button
                  class="block w-full truncate text-left text-base font-semibold"
                  :title="row.name"
                  @click.stop="enter(row)"
                >
                  {{ row.name }}
                </button>
                <ClusterVersion
                  :cluster="row"
                  :loading="probing.has(row.id)"
                  @probe="probe(row)"
                />
              </div>
              <IconifyIcon
                icon="mdi:chevron-right"
                class="text-muted-foreground size-5 shrink-0"
              />
            </div>
            <div class="info">
              <IconifyIcon icon="mdi:ip-network-outline" />
              <code class="truncate" :title="row.server">
                {{ row.server }}
              </code>
            </div>
            <div class="info">
              <IconifyIcon icon="mdi:note-text-outline" />
              <span class="truncate" :title="row.remark">
                {{ row.remark || '暂无备注' }}
              </span>
            </div>
            <div class="info">
              <IconifyIcon icon="mdi:clock-outline" />{{
                new Date(row.createdAt).toLocaleString()
              }}
            </div>
            <div class="mt-1 border-t pt-3">
              <Actions
                @open="enter(row)"
                @edit="edit(row)"
                @remove="remove(row)"
              />
            </div>
          </article>
        </div>
      </Spin>
      <Pagination
        v-model:current="page"
        class="mt-5 text-right"
        hide-on-single-page
        :page-size="12"
        :show-size-changer="false"
        :total="filtered.length"
      />
    </Card>
    <ClusterForm
      v-if="creating"
      :cluster="editing"
      :role-id="business.currentRoleId"
      @close="creating = false"
      @saved="saved"
    />
    <MFAVerify ref="mfa" @open-settings="router.push('/profile')" />
  </Page>
  <div v-else hidden></div>
</template>
<style scoped>
.toggle {
  display: grid;
  place-items: center;
  width: 32px;
  height: 30px;
  cursor: pointer;
}

.toggle:hover,
.toggle[aria-pressed='true'] {
  color: #1677ff;
  background: rgb(22 119 255 / 12%);
}

.cluster-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 310px), 1fr));
  gap: 16px;
}

.cluster-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-width: 0;
  padding: 16px;
  cursor: pointer;
  border: 1px solid hsl(var(--border));
  border-left: 3px solid #326ce5;
  border-radius: 10px;
  transition:
    border-color 0.2s,
    box-shadow 0.2s;
}

.cluster-card:hover,
.cluster-card:focus-within {
  border-color: #326ce5;
  box-shadow: 0 4px 16px rgb(50 108 229 / 14%);
}

.info {
  display: flex;
  gap: 8px;
  align-items: center;
  font-size: 13px;
  color: hsl(var(--muted-foreground));
}

.info :deep(svg) {
  flex-shrink: 0;
  width: 16px;
  height: 16px;
}
</style>
