<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';

import { IconifyIcon } from '@vben/icons';
import { useBusinessStore } from '@vben/stores';

import {
  Alert,
  Button,
  Checkbox,
  Form,
  Input,
  InputNumber,
  message,
  Modal,
  Popconfirm,
  Select,
  Switch,
  Table,
  Tag,
} from 'ant-design-vue';

import { ServerManagementApi } from '#/api/server-management';

type Mapping = ServerManagementApi.BusinessMapping;
const props = defineProps<{ verify: () => Promise<boolean> }>();
const emit = defineEmits<{ close: [] }>();
const business = useBusinessStore();
const rows = ref<Mapping[]>([]);
const query = ref('');
const pending = ref('');
const failed = ref(false);
const loading = ref(true);
const collator = new Intl.Collator('zh-CN', { numeric: true });
const keyOf = (r: Mapping) =>
  JSON.stringify([r.serverId, r.localPort, r.remoteAddr]);
const visible = computed(() => {
  const term = query.value.trim().toLowerCase();
  return rows.value.filter((r) =>
    [r.serverName, r.serverId, r.remark, r.localPort, r.remoteAddr].some((v) =>
      v?.toLowerCase().includes(term),
    ),
  );
});
const columns = [
  { title: '服务器', dataIndex: 'serverName', width: 180 },
  { title: '备注', dataIndex: 'remark', ellipsis: true },
  { title: '监听端口', dataIndex: 'localPort', width: 105 },
  { title: '目标地址', dataIndex: 'remoteAddr', width: 220, ellipsis: true },
  { title: '默认启动', dataIndex: 'autoStart', width: 100 },
  { title: '当前状态', dataIndex: 'running', width: 104 },
  { title: '操作', key: 'action', width: 175, fixed: 'right' as const },
];
let version = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let closed = false;
async function refresh() {
  if (closed) return;
  clearTimeout(timer);
  const current = ++version;
  try {
    const { list } = await ServerManagementApi.getBusinessMappings();
    if (current !== version) return;
    rows.value = list.sort(
      (a, b) =>
        collator.compare(
          a.serverName || a.serverId,
          b.serverName || b.serverId,
        ) ||
        a.serverId.localeCompare(b.serverId) ||
        Number(a.localPort) - Number(b.localPort) ||
        a.remoteAddr.localeCompare(b.remoteAddr),
    );
    failed.value = false;
  } catch {
    if (current === version) failed.value = true;
  } finally {
    if (current === version) {
      loading.value = false;
      timer = setTimeout(refresh, 10_000);
    }
  }
}
function close() {
  closed = true;
  version++;
  clearTimeout(timer);
  emit('close');
}
watch(() => business.currentBusinessLineId, close);
onUnmounted(() => {
  closed = true;
  version++;
  clearTimeout(timer);
});
const creating = ref(false);
const fetching = ref(false);
const servers = ref<{ label: string; value: string }[]>([]);
const draft = ref<{
  autoStart?: boolean;
  localPort?: number;
  remark: string;
  remoteAddr: string;
  serverId?: string;
}>({ remoteAddr: '', remark: '' });
async function openCreate() {
  if (!business.currentBusinessLineId || fetching.value || pending.value)
    return;
  fetching.value = true;
  try {
    const data = await ServerManagementApi.getServerList();
    if (closed) return;
    servers.value = (data.servers ?? [])
      .filter((s) => s.status === 'online')
      .map((s) => ({ label: s.serverName || s.serverId, value: s.serverId }))
      .sort((a, b) => collator.compare(a.label, b.label));
    draft.value = {
      serverId:
        servers.value.length === 1 ? servers.value[0]?.value : undefined,
      remoteAddr: '',
      remark: '',
    };
    creating.value = true;
  } catch {
    message.error('加载服务器失败，请重试');
  } finally {
    fetching.value = false;
  }
}
async function create() {
  if (pending.value || closed) return;
  const { serverId, localPort, remark, autoStart } = draft.value;
  const remoteAddr = draft.value.remoteAddr.trim();
  if (!serverId) return message.warning('请选择在线服务器');
  const target = /^(?:\[[^\]\s]+\]|[^:\s/]+):(\d{1,5})$/.exec(remoteAddr);
  if (!target || !Number(target[1]) || Number(target[1]) > 65_535)
    return message.warning('请输入有效的目标地址，例如 127.0.0.1:3306');
  if (
    localPort !== undefined &&
    localPort !== null &&
    (localPort < 1 || localPort > 65_535 || !Number.isInteger(localPort))
  )
    return message.warning('监听端口范围为 1–65535');
  pending.value = 'create';
  try {
    if (!(await props.verify()) || closed) return;
    const result = await ServerManagementApi.createProxy({
      serverId,
      remoteAddr,
      localPort: localPort?.toString(),
      remark: remark.trim(),
      autoStart,
    });
    if (closed) return;
    message.success(`映射已启用，监听端口 ${result.localPort}`);
    creating.value = false;
    query.value = '';
    await refresh();
  } catch (error) {
    message.error(error instanceof Error ? error.message : '新建端口映射失败');
  } finally {
    pending.value = '';
  }
}
type Action = '停止' | '删除' | '启动' | '默认启动';
async function operate(row: Mapping, action: Action) {
  if (closed || pending.value || failed.value) return;
  const { serverId, localPort, remoteAddr, id } = row;
  if (action !== '默认启动' && (action === '停止' ? !row.running : row.running))
    return;
  if ((action === '删除' || action === '默认启动') && !id) return;
  pending.value = action + keyOf(row);
  let attempted = false;
  try {
    if (!(await props.verify()) || closed) return;
    attempted = true;
    switch (action) {
      case '停止': {
        let proxyId = row.proxyId;
        // 兼容仅返回 running 的汇总接口，按完整映射信息定位运行实例。
        if (!proxyId) {
          const { proxies } = await ServerManagementApi.getProxyList({
            serverId,
          });
          if (closed) return;
          const matches = (proxies ?? []).filter(
            (p) =>
              p.serverId === serverId &&
              p.localPort === localPort &&
              p.remoteAddr === remoteAddr,
          );
          if (matches.length === 1) proxyId = matches[0]?.proxyId;
          if (!proxyId) {
            message.warning('未找到唯一匹配的运行实例，请刷新后重试');
            return;
          }
        }
        await ServerManagementApi.closeProxy({ proxyId });
        break;
      }
      case '删除': {
        if (id) await ServerManagementApi.deleteProxyHistory({ id });
        break;
      }
      case '启动': {
        await ServerManagementApi.createProxy({
          serverId,
          localPort,
          remoteAddr,
        });
        break;
      }
      case '默认启动': {
        if (!id) return;
        await ServerManagementApi.setProxyAutoStart({
          id,
          autoStart: !row.autoStart,
        });
        message.success(
          row.autoStart
            ? '已关闭默认启动'
            : '已开启默认启动，Agent 下次上线时生效',
        );
        return;
      }
    }
    message.success(`端口映射已${action}`);
  } catch (error) {
    message.error(
      error instanceof Error ? error.message : `${action}端口映射失败`,
    );
  } finally {
    if (attempted) await refresh();
    pending.value = '';
  }
}
void refresh();
</script>
<template>
  <Modal open title="端口映射" :width="1140" :footer="null" @cancel="close">
    <div class="mb-4 mt-4 flex flex-wrap items-center gap-2">
      <div class="text-muted-foreground mr-auto text-sm">
        共 {{ rows.length }} 条，运行中
        {{ rows.filter((r) => r.running).length }} 条
      </div>
      <Input
        v-model:value="query"
        allow-clear
        placeholder="搜索服务器、备注、端口或地址"
        style="width: 260px"
      />
      <Button aria-label="刷新端口映射" @click="refresh">
        <IconifyIcon icon="lucide:refresh-cw" />
      </Button>
      <Button
        v-if="!creating"
        type="primary"
        :loading="fetching"
        :disabled="!!pending"
        @click="openCreate"
      >
        <IconifyIcon icon="lucide:plus" class="mr-1 size-4" />新建映射
      </Button>
    </div>
    <Form
      v-if="creating"
      layout="vertical"
      class="mb-4 rounded-lg border p-4"
      :disabled="!!pending"
      :model="draft"
      @finish="create"
    >
      <div class="grid gap-x-3 sm:grid-cols-2 lg:grid-cols-4">
        <Form.Item label="服务器" required>
          <Select
            v-model:value="draft.serverId"
            show-search
            option-filter-prop="label"
            :options="servers"
            placeholder="选择在线服务器"
            not-found-content="暂无在线服务器"
          />
        </Form.Item>
        <Form.Item label="目标地址" required>
          <Input
            v-model:value="draft.remoteAddr"
            :maxlength="256"
            placeholder="127.0.0.1:3306"
          />
        </Form.Item>
        <Form.Item label="本地监听端口">
          <InputNumber
            v-model:value="draft.localPort"
            :min="1"
            :max="65535"
            :precision="0"
            style="width: 100%"
            placeholder="留空自动分配"
          />
        </Form.Item>
        <Form.Item label="备注">
          <Input
            v-model:value="draft.remark"
            :maxlength="512"
            placeholder="选填，如 MySQL"
          />
        </Form.Item>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <Checkbox v-model:checked="draft.autoStart">默认启动</Checkbox>
        <span class="text-muted-foreground mr-auto text-xs">{{
          servers.length > 0
            ? '目标地址从所选服务器访问，本地端口在 EZDP 主机监听。'
            : '暂无在线服务器，请先检查 Agent 连接。'
        }}</span>
        <Button @click="creating = false">取消</Button>
        <Button
          type="primary"
          html-type="submit"
          :loading="pending === 'create'"
          :disabled="!draft.serverId || !draft.remoteAddr.trim()"
        >
          创建并启用
        </Button>
      </div>
    </Form>
    <Alert
      v-if="failed"
      class="mb-3"
      type="warning"
      message="状态刷新失败，请刷新后再启用"
      show-icon
    />
    <Table
      class="mapping-table"
      :columns="columns"
      :data-source="visible"
      :row-key="keyOf"
      :loading="loading"
      :pagination="false"
      :scroll="{ x: 1045, y: '55vh' }"
      size="middle"
      :locale="{
        emptyText: query ? '没有匹配的映射' : '暂无端口映射记录',
      }"
    >
      <template #bodyCell="{ column, record }">
        <template v-if="column.dataIndex === 'serverName'">
          <span class="font-medium">{{
            record.serverName || record.serverId
          }}</span>
        </template>
        <template v-else-if="column.dataIndex === 'remark'">
          {{ record.remark || '—' }}
        </template>
        <template v-else-if="column.dataIndex === 'localPort'">
          <code>{{ record.localPort }}</code>
        </template>
        <template v-else-if="column.dataIndex === 'autoStart'">
          <Switch
            v-if="record.id"
            size="small"
            :aria-label="`端口 ${record.localPort} 默认启动`"
            title="Agent 每次上线时按原端口自动启动，不改变当前运行状态"
            :checked="!!record.autoStart"
            :loading="pending === `默认启动${keyOf(record as Mapping)}`"
            :disabled="failed || !!pending"
            @change="operate(record as Mapping, '默认启动')"
          />
          <span v-else>—</span>
        </template>
        <template v-else-if="column.dataIndex === 'running'">
          <Tag :color="!failed && record.running ? 'success' : 'default'">
            {{ failed ? '未知' : record.running ? '运行中' : '已停止' }}
          </Tag>
        </template>
        <template v-else-if="column.key === 'action'">
          <div class="flex whitespace-nowrap">
            <Button
              type="link"
              size="small"
              :loading="pending === `启动${keyOf(record as Mapping)}`"
              :disabled="failed || record.running || !!pending"
              @click="operate(record as Mapping, '启动')"
            >
              启动
            </Button>
            <Button
              type="link"
              size="small"
              :loading="pending === `停止${keyOf(record as Mapping)}`"
              :disabled="failed || !record.running || !!pending"
              @click="operate(record as Mapping, '停止')"
            >
              停止
            </Button>
            <Popconfirm
              :title="`删除监听端口 ${record.localPort} 的映射记录？`"
              ok-text="删除"
              cancel-text="取消"
              :disabled="failed || record.running || !record.id || !!pending"
              @confirm="operate(record as Mapping, '删除')"
            >
              <Button
                type="link"
                danger
                size="small"
                :title="record.running ? '请先停止映射' : undefined"
                :loading="pending === `删除${keyOf(record as Mapping)}`"
                :disabled="failed || record.running || !record.id || !!pending"
              >
                删除
              </Button>
            </Popconfirm>
          </div>
        </template>
      </template>
    </Table>
  </Modal>
</template>

<style scoped>
.mapping-table {
  --mapping-body-height: min(32vh, 280px);
}

.mapping-table :deep(.ant-table-body) {
  min-height: var(--mapping-body-height);
}

.mapping-table :deep(.ant-table-placeholder > td) {
  height: var(--mapping-body-height);
  vertical-align: middle;
}
</style>
