<script setup lang="ts">
import { h, onMounted, ref } from 'vue';

import { IconifyIcon } from '@vben/icons';

import {
  Button,
  Card,
  Input,
  message,
  Popconfirm,
  Space,
  Spin,
  Table,
} from 'ant-design-vue';

import { ServerManagementApi } from '#/api/server-management';

const { serverId } = defineProps<{ serverId: string }>();
const proxyList = ref<ServerManagementApi.ProxyInfo[]>([]);
const proxyLoading = ref(false);
const proxyForm = ref({ localPort: '', remoteAddr: '', remark: '' });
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
  if (!proxyForm.value.localPort || !proxyForm.value.remoteAddr) {
    message.warning('请填写本地端口和远端地址');
    return;
  }
  proxyCreateLoading.value = true;
  try {
    await ServerManagementApi.createProxy({
      serverId,
      localPort: proxyForm.value.localPort,
      remoteAddr: proxyForm.value.remoteAddr,
    });
    message.success('代理创建成功');

    // 保存到历史记录
    if (proxyForm.value.remark) {
      try {
        await ServerManagementApi.saveProxyHistory({
          serverId,
          localPort: proxyForm.value.localPort,
          remoteAddr: proxyForm.value.remoteAddr,
          remark: proxyForm.value.remark,
        });
      } catch {
        // 历史记录保存失败不影响主流程
      }
    }

    proxyForm.value = { localPort: '', remoteAddr: '', remark: '' };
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
    localPort: record.localPort,
    remoteAddr: record.remoteAddr,
    remark: record.remark || '',
  };
};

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
            placeholder="本地端口 如 13306"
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
        <div class="text-xs text-gray-400">
          服务端监听本地端口，流量通过 Agent 转发到远端目标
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
          :scroll="{ x: 640, y: 300 }"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'remark'">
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
