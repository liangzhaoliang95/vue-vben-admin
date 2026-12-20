<script setup lang="ts">
import type { Database } from '#/api/database-management';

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

import { dbx, deleteDatabase, listDatabases } from '#/api/database-management';
import MFAVerify from '#/components/mfa-verify/index.vue';
import { usePluginTab } from '#/layouts/plugin-tabs';
import { useAssetTab } from '#/router/asset-tabs';

import PluginFrame from '../plugin-frame.vue';
import Actions from './actions.vue';
import DatabaseForm from './form.vue';
import { engineIcon, engineName } from './types';

const route = useRoute();
const router = useRouter();
const business = useBusinessStore();
const { id, setTitle, syncTitles } = useAssetTab(route, 'asset');
const listPath = route.path;
usePluginTab(id, PluginFrame, {
  id,
  name: 'DBX',
  api: dbx,
  onOpened: setTitle,
  onBack: () => router.push({ path: listPath }),
});
const rows = ref<Database[]>([]);
const keyword = ref('');
const page = ref(1);
const mode = ref(
  localStorage.getItem('asset-database-mode') === 'grid' ? 'grid' : 'list',
);
const editing = ref<Database>();
const creating = ref(false);
const loading = ref(false);
const failed = ref(false);
const filtered = computed(() =>
  rows.value.filter((row) =>
    [
      row.name,
      row.host,
      row.port,
      row.username,
      engineName(row.type),
      row.database,
      row.environment,
      row.remark,
    ]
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
    const data = await listDatabases();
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
watch(mode, (value) => localStorage.setItem('asset-database-mode', value));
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

async function edit(row?: Database) {
  if (!(await mfa.value?.checkMFA())) return;
  editing.value = row;
  creating.value = true;
}
function enter(row: Database) {
  router.push({ path: route.path, query: { asset: row.id } });
}
async function remove(row: Database) {
  if (!(await mfa.value?.checkMFA())) return;
  Modal.confirm({
    title: `删除数据库「${row.name}」？`,
    content:
      '将移除本业务线保存的连接配置，关闭关联的 DBX 会话。实际数据库及其数据不受影响。',
    okType: 'danger',
    okText: '删除',
    cancelText: '取消',
    async onOk() {
      await deleteDatabase(row.id);
      message.success('数据库已删除');
      await load();
    },
  });
}
const rowEvents = (row: Database) => ({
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
          数据库资产
          <span class="bg-muted text-muted-foreground rounded px-2 text-xs">{{
            rows.length
          }}</span>
        </h2>
        <Input
          v-model:value="keyword"
          allow-clear
          placeholder="搜索名称、地址、账号或备注"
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
          <Plus class="mr-1 size-4" />新建数据库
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
          message="数据库列表加载失败，请刷新重试"
        />
        <Empty
          v-else-if="visible.length === 0"
          class="py-12"
          :description="
            loading
              ? '加载中…'
              : keyword
                ? '没有匹配的数据库'
                : '当前业务线暂无数据库，请新建数据库连接'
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
          <Table.Column title="数据库名称" :width="215">
            <template #default="{ record }">
              <button
                class="flex w-full items-center gap-2 text-left font-medium"
              >
                <IconifyIcon
                  :icon="engineIcon(record.type)"
                  class="size-6 shrink-0"
                />
                <span class="break-all">{{ record.name }}</span>
              </button>
            </template>
          </Table.Column>
          <Table.Column title="类型" :width="125">
            <template #default="{ record }">
              {{ engineName(record.type) }}
            </template>
          </Table.Column>
          <Table.Column title="连接地址" ellipsis>
            <template #default="{ record }">
              {{ record.mappingId ? '映射 · ' : '' }}{{ record.host }}:{{
                record.port
              }}
            </template>
          </Table.Column>
          <Table.Column title="账号" data-index="username" ellipsis />
          <Table.Column title="默认库" data-index="database" ellipsis />
          <Table.Column title="环境" data-index="environment" ellipsis />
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
        <div v-else class="asset-grid">
          <article
            v-for="row in visible"
            :key="row.id"
            class="asset-card"
            @click="enter(row)"
          >
            <div class="flex items-center gap-3">
              <IconifyIcon
                :icon="engineIcon(row.type)"
                class="size-10 shrink-0"
              />
              <div class="min-w-0 flex-1">
                <button
                  class="block w-full truncate text-left text-base font-semibold"
                  :title="row.name"
                  @click.stop="enter(row)"
                >
                  {{ row.name }}
                </button>
                <div class="text-muted-foreground truncate">
                  {{ engineName(row.type) }} ·
                  {{ row.environment || '未标记环境' }}
                  {{ row.ssl ? '· SSL' : '' }}
                </div>
              </div>
              <IconifyIcon
                icon="mdi:chevron-right"
                class="text-muted-foreground size-5 shrink-0"
              />
            </div>
            <div class="info">
              <IconifyIcon icon="mdi:ip-network-outline" />
              <code class="truncate" :title="row.host">
                {{ row.mappingId ? '映射 · ' : '' }}{{ row.host }}:{{
                  row.port
                }}
                · {{ row.username || '—' }} /
                {{ row.database || '默认库' }}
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
    <DatabaseForm
      v-if="creating"
      :asset="editing"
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

.asset-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 310px), 1fr));
  gap: 16px;
}

.asset-card {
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

.asset-card:hover,
.asset-card:focus-within {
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
