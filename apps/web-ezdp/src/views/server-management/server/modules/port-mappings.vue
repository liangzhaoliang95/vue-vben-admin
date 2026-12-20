<script setup lang="ts">
import { h, onMounted, ref } from 'vue';

import { IconifyIcon } from '@vben/icons';

import {
  Button,
  Card,
  Checkbox,
  Input,
  message,
  Popconfirm,
  Space,
  Spin,
  Switch,
  Table,
} from 'ant-design-vue';

import { ServerManagementApi } from '#/api/server-management';

const { serverId } = defineProps<{ serverId: string }>();
const proxyList = ref<ServerManagementApi.ProxyInfo[]>([]);
const proxyLoading = ref(false);
const emptyForm = () => ({
  autoStart: undefined as boolean | undefined,
  localPort: '',
  remoteAddr: '',
  remark: '',
});
const proxyForm = ref(emptyForm());
const savingAutoStart = ref('');
const proxyCreateLoading = ref(false);

// 历史记录相关
const proxyHistoryList = ref<ServerManagementApi.ProxyHistory[]>([]);
const proxyHistoryLoading = ref(false);
const editingHistoryId = ref<null | string>(null);
const editingHistoryRemark = ref('');

const refreshProxyList = async () => {
  proxyLoading.value = true;
  try {
    const res = await ServerManagementApi.getProxyList({
      serverId,
    });
    proxyList.value = res.proxies || [];
  } catch {
    message.error('获取代理列表失败');
  } finally {
    proxyLoading.value = false;
  }
};

const refreshProxyHistoryList = async () => {
  proxyHistoryLoading.value = true;
  try {
    const res = await ServerManagementApi.getProxyHistoryList({
      serverId,
      limit: 50,
    });
    proxyHistoryList.value = res.list || [];
  } catch {
    message.error('获取历史记录失败');
  } finally {
    proxyHistoryLoading.value = false;
  }
};

const handleCreateProxy = async () => {
  if (!proxyForm.value.remoteAddr.trim()) {
    message.warning('请填写远端地址');
    return;
  }
  proxyCreateLoading.value = true;
  try {
    const created = await ServerManagementApi.createProxy({
      serverId,
      autoStart: proxyForm.value.autoStart,
      remark: proxyForm.value.remark,
      localPort: proxyForm.value.localPort.trim() || undefined,
      remoteAddr: proxyForm.value.remoteAddr.trim(),
    });
    message.success(`映射已启用，监听端口 ${created.localPort}`);

    proxyForm.value = emptyForm();
    await Promise.all([refreshProxyList(), refreshProxyHistoryList()]);
  } catch (error) {
    message.error(error instanceof Error ? error.message : '创建失败');
  } finally {
    proxyCreateLoading.value = false;
  }
};

const handleCloseProxy = async (proxyId: string) => {
  try {
    await ServerManagementApi.closeProxy({ proxyId });
    message.success('代理已关闭');
    await refreshProxyList();
  } catch {
    message.error('关闭失败');
  }
};

// 使用历史记录填充表单
const useHistoryRecord = (record: ServerManagementApi.ProxyHistory) => {
  proxyForm.value = {
    autoStart: record.autoStart,
    localPort: record.localPort,
    remoteAddr: record.remoteAddr,
    remark: record.remark || '',
  };
};

async function toggleAutoStart(record: ServerManagementApi.ProxyHistory) {
  if (savingAutoStart.value) return;
  savingAutoStart.value = record.id;
  try {
    await ServerManagementApi.setProxyAutoStart({
      id: record.id,
      autoStart: !record.autoStart,
    });
    message.success(
      record.autoStart
        ? '已关闭默认启动'
        : '已开启默认启动，Agent 下次上线时生效',
    );
    await refreshProxyHistoryList();
  } catch (error) {
    message.error(error instanceof Error ? error.message : '设置默认启动失败');
  } finally {
    savingAutoStart.value = '';
  }
}

// 开始编辑历史记录备注
const startEditHistoryRemark = (id: string, remark: string) => {
  editingHistoryId.value = id;
  editingHistoryRemark.value = remark || '';
};

// 取消编辑
const cancelEditHistoryRemark = () => {
  editingHistoryId.value = null;
  editingHistoryRemark.value = '';
};

// 保存备注
const saveHistoryRemark = async (id: string) => {
  try {
    await ServerManagementApi.updateProxyHistory({
      id,
      remark: editingHistoryRemark.value,
    });
    message.success('备注更新成功');
    editingHistoryId.value = null;
    editingHistoryRemark.value = '';
    await refreshProxyHistoryList();
  } catch (error) {
    message.error(error instanceof Error ? error.message : '更新失败');
  }
};

// 删除历史记录
const deleteHistoryRecord = async (id: string) => {
  try {
    await ServerManagementApi.deleteProxyHistory({ id });
    message.success('删除成功');
    await refreshProxyHistoryList();
  } catch (error) {
    message.error(error instanceof Error ? error.message : '删除失败');
  }
};

const proxyColumns = [
  { title: '本地端口', dataIndex: 'localPort', key: 'localPort' },
  { title: '远端地址', dataIndex: 'remoteAddr', key: 'remoteAddr' },
  { title: '连接数', dataIndex: 'connCount', key: 'connCount' },
  { title: '操作', key: 'action' },
];

const proxyHistoryColumns = [
  { title: '本地端口', dataIndex: 'localPort', key: 'localPort', width: 100 },
  { title: '远端地址', dataIndex: 'remoteAddr', key: 'remoteAddr', width: 180 },
  { title: '备注', dataIndex: 'remark', key: 'remark' },
  { title: '默认启动', key: 'autoStart', width: 90 },
  { title: '操作', key: 'action', width: 120 },
];

onMounted(() => Promise.all([refreshProxyList(), refreshProxyHistoryList()]));
</script>

<template>
  <div class="mappings space-y-4">
    <Card title="新建映射" size="small">
      <div class="flex flex-col gap-2">
        <div class="mapping-form">
          <Input
            v-model:value="proxyForm.localPort"
            placeholder="本地端口（可选）"
          />
          <span class="text-gray-400">→</span>
          <Input
            v-model:value="proxyForm.remoteAddr"
            placeholder="远端地址 如 localhost:3306"
          />
          <Input
            v-model:value="proxyForm.remark"
            placeholder="备注端口用途（可选）"
          />
          <Button
            type="primary"
            :loading="proxyCreateLoading"
            @click="handleCreateProxy"
          >
            创建
          </Button>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <Checkbox v-model:checked="proxyForm.autoStart">默认启动</Checkbox>
          <span class="text-xs text-gray-400">
            本地端口留空时自动分配。开启默认启动后，Agent
            每次上线都会按原端口恢复映射。
          </span>
        </div>
      </div>
    </Card>

    <Card
      title="当前映射"
      size="small"
      :extra="h('a', { onClick: refreshProxyList }, '刷新')"
    >
      <Spin :spinning="proxyLoading">
        <Table
          :data-source="proxyList"
          :columns="proxyColumns"
          :scroll="{ x: 480 }"
          :pagination="false"
          size="small"
          row-key="proxyId"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'action'">
              <Button
                danger
                size="small"
                @click="handleCloseProxy(record.proxyId)"
              >
                关闭
              </Button>
            </template>
          </template>
        </Table>
      </Spin>
    </Card>

    <Card
      title="映射历史"
      size="small"
      :extra="h('a', { onClick: refreshProxyHistoryList }, '刷新')"
    >
      <Spin :spinning="proxyHistoryLoading">
        <Table
          :data-source="proxyHistoryList"
          :columns="proxyHistoryColumns"
          :pagination="false"
          size="small"
          row-key="id"
          :scroll="{ x: 730, y: 300 }"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'autoStart'">
              <Switch
                size="small"
                :aria-label="`端口 ${record.localPort} 默认启动`"
                title="Agent 每次上线时按原端口自动启动，不改变当前运行状态"
                :checked="record.autoStart"
                :loading="savingAutoStart === record.id"
                :disabled="!!savingAutoStart"
                @change="
                  toggleAutoStart(record as ServerManagementApi.ProxyHistory)
                "
              />
            </template>
            <template v-else-if="column.key === 'remark'">
              <div
                v-if="editingHistoryId === record.id"
                class="flex items-center gap-1"
              >
                <Input
                  v-model:value="editingHistoryRemark"
                  size="small"
                  placeholder="端口用途"
                  @press-enter="saveHistoryRemark(record.id)"
                />
                <Button
                  size="small"
                  type="link"
                  @click="saveHistoryRemark(record.id)"
                >
                  保存
                </Button>
                <Button
                  size="small"
                  type="link"
                  @click="cancelEditHistoryRemark"
                >
                  取消
                </Button>
              </div>
              <div v-else class="flex items-center gap-1">
                <span class="text-xs text-gray-400">{{
                  record.remark || '-'
                }}</span>
                <Button
                  size="small"
                  type="link"
                  @click="startEditHistoryRemark(record.id, record.remark)"
                >
                  <IconifyIcon icon="mdi:pencil" class="size-3" />
                </Button>
              </div>
            </template>
            <template v-else-if="column.key === 'action'">
              <Space size="small">
                <Button
                  size="small"
                  type="link"
                  @click="
                    useHistoryRecord(record as ServerManagementApi.ProxyHistory)
                  "
                >
                  使用
                </Button>
                <Popconfirm
                  title="确认删除此历史记录？"
                  ok-text="删除"
                  ok-type="danger"
                  cancel-text="取消"
                  @confirm="deleteHistoryRecord(record.id)"
                >
                  <Button size="small" type="link" danger>删除</Button>
                </Popconfirm>
              </Space>
            </template>
          </template>
        </Table>
      </Spin>
    </Card>
  </div>
</template>

<style scoped>
.mappings {
  padding: 16px;
}

.mapping-form {
  display: grid;
  grid-template-columns: 150px auto 1fr 1fr auto;
  gap: 8px;
  align-items: center;
}

@container (max-width: 680px) {
  .mapping-form {
    grid-template-columns: 1fr auto;
  }

  .mapping-form > span {
    display: none;
  }

  .mapping-form > input:nth-of-type(-n + 2) {
    grid-column: 1 / -1;
  }
}
</style>
