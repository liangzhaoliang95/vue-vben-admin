<script lang="ts" setup>
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { onClickOutside } from '@vueuse/core';
import { Page } from '@vben/common-ui';
import { Plus } from '@vben/icons';

import { IconifyIcon } from '@vben/icons';

import {
  Button,
  Modal,
  Space,
  Tag,
  Tooltip,
  message,
  Form,
  FormItem,
  Input,
  Alert,
  Spin,
} from 'ant-design-vue';
import type { Rule } from 'ant-design-vue/es/form';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { ServerManagementApi } from '#/api/server-management';
import { SystemConfig } from '#/api/system/config';
import { $t } from '#/locales';
import { showServerAgentDocs } from '#/views/docs/visibility';
import { copyToClipboard } from '#/utils/clipboard';
import MFAVerify from '#/components/mfa-verify/index.vue';
import { compareVersions, useAgentUpgrades } from './modules/agent-upgrade';
import type { ServerTool } from './modules/server-window.vue';
import MappingOverview from './modules/mapping-overview.vue';
import ServerWindows from './modules/server-windows.vue';
import MonitorModal from './modules/monitor-modal.vue';
import MiniGauge from './modules/mini-gauge.vue';
import { useRouter } from 'vue-router';

import { useAssetAdmin } from '../asset-admin';

const canManage = useAssetAdmin();

defineOptions({
  name: 'ServerList',
});

const router = useRouter();

// MFA验证组件引用
const mfaVerifyRef = ref<InstanceType<typeof MFAVerify> | null>(null);

// 打开个人设置页面
const openPersonalSettings = () => {
  router.push('/profile');
};

// 视图模式：grid | list
const viewMode = ref<'grid' | 'list'>('grid');

// Grid 视图的服务器列表数据
const serverList = ref<ServerManagementApi.Server[]>([]);
const serverListLoading = ref(false);

// 各服务器的实时 stats，key 为 serverId
const serverStatsMap = ref<Record<string, ServerManagementApi.ServerStats>>({});

// ---- 过滤 & 排序 ----
type StatusFilter = 'all' | 'online' | 'offline';
type OsFilter = 'all' | 'linux' | 'darwin' | 'windows' | 'other';
type SortKey = 'default' | 'name' | 'cpu' | 'mem' | 'status';
type SortOrder = 'asc' | 'desc';

const filterStatus = ref<StatusFilter>('all');
const filterOs = ref<OsFilter>('all');
const sortKey = ref<SortKey>('default');
const sortOrder = ref<SortOrder>('asc');
const sortDropdownOpen = ref(false);

const osFilterOptions: { label: string; value: OsFilter; icon: string }[] = [
  { label: '全部', value: 'all', icon: 'mdi:server' },
  { label: 'Linux', value: 'linux', icon: 'simple-icons:linux' },
  { label: 'macOS', value: 'darwin', icon: 'simple-icons:apple' },
  { label: 'Windows', value: 'windows', icon: 'simple-icons:windows' },
  { label: '其他', value: 'other', icon: 'mdi:help-circle-outline' },
];

const sortOptions: { label: string; value: SortKey }[] = [
  { label: '默认', value: 'default' },
  { label: '名称', value: 'name' },
  { label: 'CPU', value: 'cpu' },
  { label: '内存', value: 'mem' },
  { label: '状态', value: 'status' },
];

const getOsCategory = (os: string): OsFilter => {
  const lower = (os || '').toLowerCase();
  if (lower.includes('darwin') || lower.includes('mac')) return 'darwin';
  if (lower.includes('windows')) return 'windows';
  if (
    lower.includes('linux') ||
    lower.includes('ubuntu') ||
    lower.includes('debian') ||
    lower.includes('centos') ||
    lower.includes('fedora') ||
    lower.includes('arch') ||
    lower.includes('alpine') ||
    lower.includes('kylin') ||
    lower.includes('麒麟') ||
    lower.includes('uos') ||
    lower.includes('uniontech') ||
    lower.includes('openeuler') ||
    lower.includes('euler') ||
    lower.includes('anolis') ||
    lower.includes('tencentos') ||
    lower.includes('alinux') ||
    lower.includes('rocky') ||
    lower.includes('opensuse') ||
    lower.includes('suse') ||
    lower.includes('manjaro') ||
    lower.includes('kali')
  )
    return 'linux';
  return 'other';
};

const applySort = (list: ServerManagementApi.Server[]) => {
  if (sortKey.value === 'default') {
    return [...list].sort((a, b) => {
      const ao = a.status === 'online' ? 1 : 0;
      const bo = b.status === 'online' ? 1 : 0;
      return bo - ao;
    });
  }
  return [...list].sort((a, b) => {
    if (sortKey.value === 'name') {
      const cmp = a.serverName.localeCompare(b.serverName);
      return sortOrder.value === 'asc' ? cmp : -cmp;
    }
    let va = 0;
    let vb = 0;
    if (sortKey.value === 'status') {
      va = a.status === 'online' ? 1 : 0;
      vb = b.status === 'online' ? 1 : 0;
    } else if (sortKey.value === 'cpu') {
      va = serverStatsMap.value[a.serverId]?.cpu.usagePercent ?? -1;
      vb = serverStatsMap.value[b.serverId]?.cpu.usagePercent ?? -1;
    } else if (sortKey.value === 'mem') {
      va = serverStatsMap.value[a.serverId]?.memory.usedPercent ?? -1;
      vb = serverStatsMap.value[b.serverId]?.memory.usedPercent ?? -1;
    }
    return sortOrder.value === 'asc' ? vb - va : va - vb;
  });
};

const filteredAndSortedServers = computed(() => {
  let list = serverList.value;
  if (filterStatus.value !== 'all') {
    list = list.filter((s) => s.status === filterStatus.value);
  }
  if (filterOs.value !== 'all') {
    list = list.filter((s) => getOsCategory(s.os) === filterOs.value);
  }
  return applySort(list);
});

const toggleSortOrder = () => {
  sortOrder.value = sortOrder.value === 'asc' ? 'desc' : 'asc';
};

const setSortKey = (key: SortKey) => {
  if (sortKey.value === key) {
    toggleSortOrder();
  } else {
    sortKey.value = key;
    sortOrder.value = 'asc';
  }
  sortDropdownOpen.value = false;
};

// 点击排序下拉框外部时关闭
const sortDropdownRef = ref<HTMLElement | null>(null);
onClickOutside(sortDropdownRef, () => {
  sortDropdownOpen.value = false;
});

// 列表模式下，筛选/排序变化时重新查询
watch([filterStatus, filterOs, sortKey, sortOrder], () => {
  if (viewMode.value === 'list') {
    gridApi.query();
  }
});

const loadServerList = async () => {
  serverListLoading.value = true;
  try {
    const res = await ServerManagementApi.getServerList();
    serverList.value = res.servers || [];
    // 并发拉取所有在线服务器的实时 stats
    const onlineServers = serverList.value.filter((s) => s.status === 'online');
    const results = await Promise.allSettled(
      onlineServers.map((s) =>
        ServerManagementApi.getServerStats({ serverId: s.serverId }),
      ),
    );
    const map: Record<string, ServerManagementApi.ServerStats> = {};
    results.forEach((r, i) => {
      if (r.status === 'fulfilled' && r.value?.stats) {
        map[onlineServers[i]!.serverId] = r.value.stats;
      }
    });
    serverStatsMap.value = map;
  } catch {
    message.error($t('common.operationFailed'));
  } finally {
    serverListLoading.value = false;
  }
};

// 根据 OS 返回对应的 Iconify 图标名
const getOsIcon = (os: string, osVersion?: string): string => {
  const lower = ((osVersion || '') + ' ' + (os || '')).toLowerCase();
  if (
    lower.includes('darwin') ||
    lower.includes('macos') ||
    lower.includes('mac os')
  ) {
    return 'simple-icons:apple';
  }
  if (lower.includes('ubuntu')) return 'simple-icons:ubuntu';
  if (lower.includes('debian')) return 'simple-icons:debian';
  if (lower.includes('rocky')) return 'simple-icons:rockylinux';
  if (lower.includes('centos')) return 'simple-icons:centos';
  if (lower.includes('fedora')) return 'simple-icons:fedora';
  if (lower.includes('arch')) return 'simple-icons:archlinux';
  if (lower.includes('alpine')) return 'simple-icons:alpinelinux';
  if (lower.includes('opensuse') || lower.includes('suse'))
    return 'simple-icons:opensuse';
  if (lower.includes('manjaro')) return 'simple-icons:manjaro';
  if (lower.includes('kali')) return 'simple-icons:kalilinux';
  if (lower.includes('raspberry')) return 'simple-icons:raspberrypi';
  // 国产发行版：麒麟、统信、欧拉等无专属图标，统一用通用 Linux 图标
  if (
    lower.includes('kylin') ||
    lower.includes('麒麟') ||
    lower.includes('uos') ||
    lower.includes('uniontech') ||
    lower.includes('统信') ||
    lower.includes('openeuler') ||
    lower.includes('euler') ||
    lower.includes('anolis') ||
    lower.includes('tencentos') ||
    lower.includes('alibaba') ||
    lower.includes('alinux')
  ) {
    return 'simple-icons:linux';
  }
  if (lower.includes('linux')) return 'simple-icons:linux';
  if (lower.includes('windows')) return 'simple-icons:windows';
  if (lower.includes('freebsd') || lower.includes('bsd'))
    return 'simple-icons:freebsd';
  return 'mdi:server';
};

// 根据 OS 返回图标颜色
const getOsIconColor = (os: string, osVersion?: string): string => {
  const lower = ((osVersion || '') + ' ' + (os || '')).toLowerCase();
  if (lower.includes('darwin') || lower.includes('macos')) return '#a0a0a0';
  if (lower.includes('ubuntu')) return '#e95420';
  if (lower.includes('debian')) return '#a80030';
  if (lower.includes('rocky')) return '#10b981';
  if (lower.includes('centos')) return '#932279';
  if (lower.includes('fedora')) return '#294172';
  if (lower.includes('arch')) return '#1793d1';
  if (lower.includes('alpine')) return '#0d597f';
  if (lower.includes('opensuse') || lower.includes('suse')) return '#73ba25';
  if (lower.includes('manjaro')) return '#35bf5c';
  if (lower.includes('kali')) return '#367bf0';
  if (lower.includes('raspberry')) return '#c51a4a';
  // 国产发行版配色
  if (lower.includes('kylin') || lower.includes('麒麟')) return '#c8232c'; // 麒麟红
  if (
    lower.includes('uos') ||
    lower.includes('uniontech') ||
    lower.includes('统信')
  )
    return '#0050b3'; // 统信蓝
  if (lower.includes('openeuler') || lower.includes('euler')) return '#c7000b'; // 欧拉红
  if (lower.includes('anolis')) return '#ff6a00'; // Anolis 橙
  if (lower.includes('tencentos')) return '#006eff'; // TencentOS 蓝
  if (lower.includes('alibaba') || lower.includes('alinux')) return '#ff6a00'; // Alibaba Cloud Linux 橙
  if (lower.includes('windows')) return '#0078d4';
  if (lower.includes('freebsd')) return '#ab2b28';
  return '#6b7280';
};

const serverWindows = ref<InstanceType<typeof ServerWindows>>();

// 编辑弹窗状态
const editVisible = ref(false);
const editForm = ref({
  id: '',
  serverName: '',
  remark: '',
});

// 新建服务器弹窗状态
const createVisible = ref(false);
const createFormRef = ref();
const createLoading = ref(false);
const createFormData = ref({
  name: '',
  description: '',
});

// Token 结果弹窗状态
const tokenResultVisible = ref(false);
const tokenResultData = ref({
  token: '',
  serverName: '',
  serverAgentAddr: '',
});

const openTool = async (
  kind: ServerTool,
  server: ServerManagementApi.Server,
) => {
  if (server.status !== 'online') {
    Modal.warning({
      title: server.serverName,
      content: $t('serverManagement.server.offline'),
    });
    return;
  }
  if (await mfaVerifyRef.value?.checkMFA()) {
    serverWindows.value?.open(kind, server);
  }
};

// 打开编辑弹窗
const openEdit = async (row: any) => {
  const ok = await mfaVerifyRef.value?.checkMFA();
  if (!ok) return;
  editForm.value = {
    id: row.id,
    serverName: row.serverName,
    remark: row.remark || '',
  };
  editVisible.value = true;
};

// 刷新数据（兼容两种视图）
const refreshData = () => {
  if (viewMode.value === 'list') {
    gridApi.query();
  } else {
    loadServerList();
  }
};

// 保存编辑
const saveEdit = async () => {
  try {
    await ServerManagementApi.updateServer(editForm.value);
    message.success($t('common.updateSuccess'));
    editVisible.value = false;
    refreshData();
  } catch (error) {
    message.error($t('common.operationFailed'));
  }
};

// 删除服务器
const deleteServer = (row: any) => {
  Modal.confirm({
    title: $t('serverManagement.server.deleteConfirm'),
    content: `${$t('serverManagement.server.serverName')}: ${row.serverName}`,
    onOk: async () => {
      try {
        await ServerManagementApi.deleteServer({ id: row.id });
        message.success($t('common.deleteSuccess'));
        refreshData();
      } catch (error) {
        message.error($t('common.operationFailed'));
      }
    },
  });
};

// 打开新建服务器弹窗
const openCreateModal = () => {
  createFormData.value = {
    name: '',
    description: '',
  };
  createVisible.value = true;
};

// 关闭新建服务器弹窗
const closeCreateModal = () => {
  createVisible.value = false;
  createFormData.value = {
    name: '',
    description: '',
  };
};

// 创建服务器
const handleCreateServer = async () => {
  try {
    await createFormRef.value?.validate();
  } catch (error: any) {
    if (error?.errorFields?.length) {
      // 聚焦第一个错误字段
      const firstField = error.errorFields[0]?.name?.[0];
      if (firstField) {
        await nextTick();
        const el = document.querySelector<HTMLElement>(
          `.create-server-modal [name="${firstField}"]`,
        );
        el?.focus();
      }
    }
    return;
  }

  createLoading.value = true;
  try {
    const [result, sysConfig] = await Promise.all([
      ServerManagementApi.createEnvironmentAgent({
        name: createFormData.value.name,
        description: createFormData.value.description,
      }),
      SystemConfig.getConfig().catch(() => null),
    ]);

    message.success($t('serverManagement.environmentAgent.createSuccess'));
    const savedName = createFormData.value.name;
    closeCreateModal();

    if (sysConfig?.agentDownloadBase) {
      agentDownloadBase.value = sysConfig.agentDownloadBase;
    }
    const rawAddr = sysConfig?.serverAgentAddr || '';
    const cleanAddr = rawAddr.replace(/^https?:\/\//i, '');
    tokenResultData.value = {
      token: result.token,
      serverName: savedName,
      serverAgentAddr: cleanAddr,
    };
    tokenResultVisible.value = true;
    refreshData();
  } catch (error: any) {
    message.error(error?.message || $t('common.saveFailed'));
  } finally {
    createLoading.value = false;
  }
};

// 复制Token
const handleCopyToken = async () => {
  try {
    await copyToClipboard(tokenResultData.value.token);
    message.success($t('serverManagement.environmentAgent.copySuccess'));
  } catch {
    message.error($t('common.copyFailed'));
  }
};

// 复制安装命令
const handleCopyInstallCmd = async () => {
  try {
    await copyToClipboard(oneLineInstallCmd.value);
    message.success($t('serverManagement.server.copyInstallCmdSuccess'));
  } catch {
    message.error($t('common.copyFailed'));
  }
};

// 关闭Token结果弹窗
const closeTokenResult = () => {
  tokenResultVisible.value = false;
  tokenResultData.value = {
    token: '',
    serverName: '',
    serverAgentAddr: '',
  };
};

// 格式化时间戳为可读格式
const formatTimestamp = (timestamp: number) => {
  if (!timestamp) return '-';
  return new Date(timestamp).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
};

// 新建表单验证规则
const createRules: Record<string, Rule[]> = {
  name: [
    {
      message: $t('serverManagement.environmentAgent.nameRequired'),
      required: true,
      trigger: 'blur',
    },
  ],
};

const agentDownloadBase = ref('');

// 一行安装命令
const oneLineInstallCmd = computed(() => {
  if (!agentDownloadBase.value) return '';
  const addr =
    tokenResultData.value.serverAgentAddr || 'your-ezdp-server.com:82';
  const token = tokenResultData.value.token || '<TOKEN>';
  const name = tokenResultData.value.serverName || 'my-server';
  const quote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`;
  return `(set -e; script=$(mktemp); trap 'rm -f "$script"' EXIT; curl -fsSL --retry 2 ${quote(`${agentDownloadBase.value}/serverAgent/install.sh`)} -o "$script"; env EZDP_SERVER=${quote(addr)} EZDP_TOKEN=${quote(token)} EZDP_NAME=${quote(name)} bash "$script" install)`;
});

const [Grid, gridApi] = useVbenVxeGrid({
  gridOptions: {
    columns: [
      {
        field: 'serverName',
        title: $t('serverManagement.server.serverName'),
        minWidth: 150,
        slots: {
          default: 'serverName',
        },
      },
      {
        field: 'ip',
        title: $t('serverManagement.server.ip'),
        minWidth: 140,
        slots: {
          default: 'ip',
        },
      },
      {
        field: 'arch',
        title: $t('serverManagement.server.arch'),
        minWidth: 120,
        slots: {
          default: 'arch',
        },
      },
      {
        field: 'os',
        title: $t('serverManagement.server.os'),
        minWidth: 140,
        slots: {
          default: 'os',
        },
      },
      {
        field: 'environmentName',
        title: $t('serverManagement.server.environment'),
        minWidth: 120,
      },
      {
        field: 'status',
        title: $t('serverManagement.server.status'),
        minWidth: 100,
        slots: {
          default: 'status',
        },
      },
      {
        field: 'lastSeenAt',
        title: $t('serverManagement.server.lastSeen'),
        minWidth: 180,
        formatter: ({ cellValue }: { cellValue: number }) => {
          return formatTimestamp(cellValue);
        },
      },
      {
        field: 'actions',
        title: $t('common.action'),
        width: 380,
        fixed: 'right',
        slots: {
          default: 'actions',
        },
      },
    ],
    height: 'auto',
    keepSource: true,
    pagerConfig: { enabled: true },
    proxyConfig: {
      ajax: {
        query: async ({
          page,
        }: {
          page: { currentPage: number; pageSize: number };
        }) => {
          const res = await ServerManagementApi.getServerList();
          let servers = res.servers || [];

          // 状态过滤
          if (filterStatus.value !== 'all') {
            servers = servers.filter((s) => s.status === filterStatus.value);
          }
          // OS 过滤
          if (filterOs.value !== 'all') {
            servers = servers.filter(
              (s) => getOsCategory(s.os) === filterOs.value,
            );
          }
          // 排序
          servers = applySort(servers);

          const start = (page.currentPage - 1) * page.pageSize;
          const end = start + page.pageSize;
          return {
            total: servers.length,
            items: servers.slice(start, end),
          };
        },
      },
    },
    toolbarConfig: {
      refresh: true,
    },
  },
});

function openDocs() {
  const baseUrl =
    window.location.origin + window.location.pathname.replace(/\/$/, '');
  window.open(`${baseUrl}#/docs?doc=serverAgent-overview`, '_blank');
}

const mappingsOpen = ref(false);
async function verifyMapping() {
  return (await mfaVerifyRef.value?.checkMFA()) === true;
}

function onCreate() {
  openCreateModal();
}

// 切换视图模式
const switchViewMode = (mode: 'grid' | 'list') => {
  viewMode.value = mode;
  if (mode === 'grid') {
    loadServerList();
  } else {
    gridApi.query();
  }
};

onMounted(() => {
  loadServerList();
  fetchLatestAgentVersion();
});

// ---- 最新 Agent 版本 ----
const latestAgentVersion = ref('');

const fetchLatestAgentVersion = async () => {
  try {
    const config = await SystemConfig.getConfig();
    if (!config.agentDownloadBase) return;
    agentDownloadBase.value = config.agentDownloadBase;
    const res = await fetch(
      `${agentDownloadBase.value}/serverAgent/version.json?_t=${Date.now()}`,
    );
    const data = await res.json();
    latestAgentVersion.value = data.version || '';
  } catch {
    // 获取失败时静默处理，不影响页面功能
  }
};

const needsUpdate = (server: ServerManagementApi.Server) =>
  server.os === 'linux' &&
  server.arch === 'amd64' &&
  compareVersions(server.version, latestAgentVersion.value) < 0;

const { upgrade, upgradingServers } = useAgentUpgrades((servers) => {
  serverList.value = servers;
  if (viewMode.value === 'list' && upgradingServers.size === 0) {
    gridApi.query();
  }
});

const handleUpgradeAgent = async (server: ServerManagementApi.Server) => {
  if (upgradingServers.has(server.serverId)) return;

  const ok = await mfaVerifyRef.value?.checkMFA();
  if (!ok) return;

  Modal.confirm({
    title: $t('serverManagement.server.upgradeConfirmTitle'),
    content: $t('serverManagement.server.upgradeConfirmContent', {
      name: server.serverName,
      current: server.version,
      latest: latestAgentVersion.value,
    }),
    okText: $t('serverManagement.server.upgradeConfirmOk'),
    cancelText: $t('common.cancel'),
    onOk: () => upgrade(server, latestAgentVersion.value),
  });
};

// ---- 状态监控 ----
const statsVisible = ref(false);
const statsServerId = ref('');
const statsServerName = ref('');
const statsCpuModel = ref('');
const statsMemTotal = ref(0);
const statsServer = ref<ServerManagementApi.Server | null>(null);

const openStats = (row: any) => {
  statsServerId.value = row.serverId;
  statsServerName.value = row.serverName;
  statsCpuModel.value = row.cpuModel || '';
  statsMemTotal.value = row.memTotal || 0;
  statsServer.value = row;
  statsVisible.value = true;
};
</script>

<template>
  <Page auto-content-height>
    <!-- 顶部工具栏（Grid 视图时独立渲染，List 视图时由 Grid 组件渲染） -->
    <div
      v-if="viewMode === 'grid'"
      class="server-page-header mb-3 flex items-center justify-between"
    >
      <h2 class="m-0 text-base font-semibold">
        {{ $t('serverManagement.server.title') }}
      </h2>
      <Space>
        <Button v-if="showServerAgentDocs" type="default" @click="openDocs">
          <IconifyIcon
            icon="mdi:file-document-outline"
            class="mr-1 size-4"
            aria-hidden="true"
          />
          {{ $t('page.docs.title') }}
        </Button>
        <Button @click="mappingsOpen = true">
          <IconifyIcon icon="lucide:network" class="mr-1 size-4" />
          端口映射
        </Button>
        <Button type="primary" @click="onCreate">
          <Plus class="size-5" />
          {{ $t('serverManagement.server.createServer') }}
        </Button>
        <!-- 视图切换 -->
        <div
          class="view-toggle flex overflow-hidden rounded border border-gray-600"
        >
          <button
            class="view-toggle-btn"
            :class="{ active: viewMode === 'grid' }"
            title="卡片视图"
            @click="switchViewMode('grid')"
          >
            <IconifyIcon icon="mdi:view-grid" class="size-4" />
          </button>
          <button
            class="view-toggle-btn"
            title="列表视图"
            @click="switchViewMode('list')"
          >
            <IconifyIcon icon="mdi:view-list" class="size-4" />
          </button>
        </div>
        <Button type="default" @click="loadServerList">
          <IconifyIcon
            icon="mdi:refresh"
            class="size-4"
            :class="{ 'animate-spin': serverListLoading }"
          />
        </Button>
      </Space>
    </div>

    <!-- 筛选栏（Grid / List 视图共用） -->
    <div class="server-filter-bar mb-4">
      <!-- 状态筛选 -->
      <div class="filter-group">
        <button
          v-for="opt in [
            { label: '全部', value: 'all' },
            { label: '在线', value: 'online' },
            { label: '离线', value: 'offline' },
          ]"
          :key="opt.value"
          class="filter-chip"
          :class="{ active: filterStatus === opt.value }"
          @click="filterStatus = opt.value as StatusFilter"
        >
          <span
            v-if="opt.value !== 'all'"
            class="filter-chip__dot"
            :class="opt.value === 'online' ? 'dot-online' : 'dot-offline'"
          />
          {{ opt.label }}
          <span class="filter-chip__count">
            {{
              opt.value === 'all'
                ? serverList.length
                : serverList.filter((s) => s.status === opt.value).length
            }}
          </span>
        </button>
      </div>

      <!-- OS 筛选 -->
      <div class="filter-group">
        <button
          v-for="opt in osFilterOptions"
          :key="opt.value"
          class="filter-chip"
          :class="{ active: filterOs === opt.value }"
          @click="filterOs = opt.value"
        >
          <IconifyIcon :icon="opt.icon" class="size-3.5" />
          {{ opt.label }}
        </button>
      </div>

      <!-- 排序 -->
      <div class="filter-sort-wrap">
        <div ref="sortDropdownRef" class="sort-dropdown-anchor">
          <button
            class="sort-btn"
            @click="sortDropdownOpen = !sortDropdownOpen"
          >
            <IconifyIcon icon="mdi:sort" class="size-4" />
            排序：{{ sortOptions.find((o) => o.value === sortKey)?.label }}
            <IconifyIcon
              :icon="sortOrder === 'asc' ? 'mdi:arrow-up' : 'mdi:arrow-down'"
              class="ml-0.5 size-3.5"
            />
          </button>
          <div v-if="sortDropdownOpen" class="sort-dropdown">
            <div class="sort-dropdown__title">排序方式</div>
            <button
              v-for="opt in sortOptions"
              :key="opt.value"
              class="sort-dropdown__item"
              :class="{ active: sortKey === opt.value }"
              @click="setSortKey(opt.value)"
            >
              <IconifyIcon
                v-if="sortKey === opt.value"
                :icon="sortOrder === 'asc' ? 'mdi:arrow-up' : 'mdi:arrow-down'"
                class="mr-1 size-3.5"
              />
              <span v-else class="mr-1 inline-block size-3.5" />
              {{ opt.label }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Grid 卡片视图 -->
    <div v-if="viewMode === 'grid'">
      <Spin :spinning="serverListLoading">
        <div
          v-if="serverList.length === 0 && !serverListLoading"
          class="empty-state flex flex-col items-center justify-center py-20 text-gray-400"
        >
          <IconifyIcon icon="mdi:server-off" class="mb-4 size-16 opacity-30" />
          <p class="text-sm">暂无服务器，点击「新建服务器」添加</p>
        </div>
        <div
          v-else-if="filteredAndSortedServers.length === 0"
          class="empty-state flex flex-col items-center justify-center py-16 text-gray-400"
        >
          <IconifyIcon
            icon="mdi:filter-off-outline"
            class="mb-3 size-12 opacity-30"
          />
          <p class="text-sm">没有符合条件的服务器</p>
        </div>
        <div v-else class="server-grid">
          <div
            v-for="server in filteredAndSortedServers"
            :key="server.id"
            class="server-card"
            :class="{
              'server-card--online': server.status === 'online',
              'server-card--offline': server.status !== 'online',
            }"
          >
            <!-- 卡片头部：OS logo + 名称 + 状态 -->
            <div class="server-card__header">
              <div class="server-card__os-icon">
                <IconifyIcon
                  :icon="getOsIcon(server.os, server.osVersion)"
                  class="size-10"
                  :style="{
                    color: getOsIconColor(server.os, server.osVersion),
                    filter:
                      server.status === 'online'
                        ? `drop-shadow(0 0 6px ${getOsIconColor(server.os, server.osVersion)}80)`
                        : 'none',
                    transition: 'color 0.3s, filter 0.3s',
                  }"
                />
              </div>
              <div class="server-card__title-area min-w-0 flex-1">
                <Tooltip>
                  <template #title>
                    <div style="padding: 4px">
                      <div>
                        <strong>主机名:</strong> {{ server.hostname || '-' }}
                      </div>
                      <div>
                        <strong>版本:</strong> {{ server.version || '-' }}
                      </div>
                      <div>
                        <strong>CPU:</strong> {{ server.cpuModel || '-' }}
                      </div>
                    </div>
                  </template>
                  <div
                    class="server-card__name truncate"
                    :title="server.serverName"
                  >
                    {{ server.serverName }}
                  </div>
                </Tooltip>
                <div class="server-card__env truncate text-xs text-gray-400">
                  {{ server.environmentName || '-' }}
                </div>
              </div>
              <Tag
                :color="server.status === 'online' ? 'success' : 'default'"
                class="server-card__status-tag shrink-0"
              >
                {{
                  server.status === 'online'
                    ? $t('serverManagement.server.online')
                    : $t('serverManagement.server.offline')
                }}
              </Tag>
              <!-- 版本 tag -->
              <Tooltip
                v-if="server.version"
                :title="
                  upgradingServers.has(server.serverId)
                    ? $t('serverManagement.server.upgrading')
                    : needsUpdate(server)
                      ? server.status === 'online'
                        ? $t(
                            'serverManagement.server.agentUpdateClickToUpgrade',
                            { version: latestAgentVersion },
                          )
                        : $t('serverManagement.server.agentVersionLatest', {
                            version: latestAgentVersion,
                          })
                      : $t('serverManagement.server.agentLatest')
                "
              >
                <div
                  class="agent-version-tag shrink-0"
                  :class="{
                    'agent-version-tag--outdated': needsUpdate(server),
                    'agent-version-tag--upgrading': upgradingServers.has(
                      server.serverId,
                    ),
                    'agent-version-tag--clickable':
                      needsUpdate(server) &&
                      server.status === 'online' &&
                      !upgradingServers.has(server.serverId),
                  }"
                  @click.stop="
                    needsUpdate(server) &&
                    server.status === 'online' &&
                    !upgradingServers.has(server.serverId) &&
                    handleUpgradeAgent(server)
                  "
                >
                  <IconifyIcon
                    v-if="upgradingServers.has(server.serverId)"
                    icon="mdi:loading"
                    class="size-3 animate-spin"
                  />
                  <span class="agent-version-tag__text">{{
                    server.version
                  }}</span>
                  <span
                    v-if="
                      needsUpdate(server) &&
                      !upgradingServers.has(server.serverId)
                    "
                    class="agent-version-tag__dot"
                  />
                </div>
              </Tooltip>
            </div>

            <!-- 卡片信息区 + 迷你图 -->
            <div class="server-card__body">
              <!-- 左侧信息 -->
              <div class="server-card__info">
                <div class="server-card__info-row">
                  <IconifyIcon
                    icon="mdi:ip-network"
                    class="size-3.5 shrink-0 text-gray-400"
                  />
                  <span class="truncate">
                    <span v-if="server.publicIp">{{ server.publicIp }}</span>
                    <span
                      v-if="server.privateIps"
                      class="ml-1 text-xs text-gray-400"
                      >{{ server.privateIps }}</span
                    >
                    <span
                      v-if="!server.publicIp && !server.privateIps"
                      class="text-gray-400"
                      >-</span
                    >
                  </span>
                </div>
                <div v-if="server.ipLocation" class="server-card__info-row">
                  <IconifyIcon
                    icon="mdi:map-marker-outline"
                    class="size-3.5 shrink-0 text-gray-400"
                  />
                  <span class="truncate">{{ server.ipLocation }}</span>
                </div>
                <div v-if="server.remark" class="server-card__info-row">
                  <IconifyIcon
                    icon="mdi:note-text-outline"
                    class="size-3.5 shrink-0 text-gray-400"
                  />
                  <span class="truncate text-xs">{{ server.remark }}</span>
                </div>
                <div class="server-card__info-row">
                  <IconifyIcon
                    icon="mdi:chip"
                    class="size-3.5 shrink-0 text-gray-400"
                  />
                  <span class="truncate font-mono text-xs">{{
                    [server.os, server.arch].filter(Boolean).join('/') || '-'
                  }}</span>
                </div>
                <div class="server-card__info-row">
                  <IconifyIcon
                    icon="mdi:monitor-dashboard"
                    class="size-3.5 shrink-0 text-gray-400"
                  />
                  <span class="truncate">{{
                    server.osVersion || server.os || '-'
                  }}</span>
                </div>
                <div class="server-card__info-row">
                  <IconifyIcon
                    icon="mdi:clock-outline"
                    class="size-3.5 shrink-0 text-gray-400"
                  />
                  <span class="truncate text-xs">{{
                    formatTimestamp(server.lastSeenAt)
                  }}</span>
                </div>
              </div>

              <!-- 右侧迷你图（仅在线且有 stats 时显示） -->
              <div
                v-if="
                  server.status === 'online' && serverStatsMap[server.serverId]
                "
                class="server-card__mini-stats"
              >
                <MiniGauge
                  label="CPU"
                  :value="serverStatsMap[server.serverId]!.cpu.usagePercent"
                />
                <MiniGauge
                  label="MEM"
                  :value="serverStatsMap[server.serverId]!.memory.usedPercent"
                />
              </div>
            </div>

            <!-- 卡片操作区 -->
            <div class="server-card__actions">
              <Button
                type="primary"
                size="small"
                :disabled="server.status !== 'online'"
                style="flex: 1; min-width: 0"
                @click="openTool('terminal', server)"
              >
                <IconifyIcon icon="mdi:console" class="size-3.5" />
                终端
              </Button>
              <Button
                size="small"
                :disabled="server.status !== 'online'"
                @click="openStats(server)"
              >
                <IconifyIcon icon="mdi:chart-line" class="size-3.5" />
              </Button>
              <Button
                size="small"
                :disabled="server.status !== 'online'"
                title="文件管理"
                aria-label="文件管理"
                @click="openTool('files', server)"
              >
                <IconifyIcon icon="mdi:folder-open" class="size-3.5" />
              </Button>
              <Button
                size="small"
                :disabled="server.status !== 'online'"
                title="端口映射"
                aria-label="端口映射"
                @click="openTool('ports', server)"
              >
                <IconifyIcon
                  icon="mdi:transit-connection-variant"
                  class="size-3.5"
                />
              </Button>
              <Button v-if="canManage" size="small" @click="openEdit(server)">
                <IconifyIcon icon="mdi:pencil" class="size-3.5" />
              </Button>
              <Button
                v-if="canManage"
                danger
                size="small"
                @click="deleteServer(server)"
              >
                <IconifyIcon icon="mdi:delete" class="size-3.5" />
              </Button>
            </div>
          </div>
        </div>
      </Spin>
    </div>

    <!-- List 表格视图 -->
    <Grid
      v-if="viewMode === 'list'"
      :table-title="$t('serverManagement.server.title')"
    >
      <template #toolbar-tools>
        <Button
          v-if="showServerAgentDocs"
          type="default"
          class="mr-3"
          @click="openDocs"
        >
          <IconifyIcon
            icon="mdi:file-document-outline"
            class="mr-1 size-4"
            aria-hidden="true"
          />
          {{ $t('page.docs.title') }}
        </Button>
        <Button @click="mappingsOpen = true">
          <IconifyIcon icon="lucide:network" class="mr-1 size-4" />
          端口映射
        </Button>
        <Button type="primary" @click="onCreate">
          <Plus class="size-5" />
          {{ $t('serverManagement.server.createServer') }}
        </Button>
        <!-- 视图切换 -->
        <div
          class="view-toggle ml-3 flex overflow-hidden rounded border border-gray-600"
        >
          <button
            class="view-toggle-btn"
            title="卡片视图"
            @click="switchViewMode('grid')"
          >
            <IconifyIcon icon="mdi:view-grid" class="size-4" />
          </button>
          <button
            class="view-toggle-btn"
            :class="{ active: viewMode === 'list' }"
            title="列表视图"
            @click="switchViewMode('list')"
          >
            <IconifyIcon icon="mdi:view-list" class="size-4" />
          </button>
        </div>
      </template>
      <!-- 服务器名称（带 hover 显示详细信息） -->
      <template #serverName="{ row }">
        <Tooltip>
          <template #title>
            <div style="padding: 8px">
              <div>
                <strong>{{ $t('serverManagement.server.hostname') }}:</strong>
                {{ row.hostname || '-' }}
              </div>
              <div>
                <strong>{{ $t('serverManagement.server.os') }}:</strong>
                {{ row.os || '-' }}
              </div>
              <div>
                <strong>{{ $t('serverManagement.server.arch') }}:</strong>
                {{ row.arch || '-' }}
              </div>
              <div>
                <strong>{{ $t('serverManagement.server.version') }}:</strong>
                {{ row.version || '-' }}
              </div>
            </div>
          </template>
          <span style="cursor: help; border-bottom: 1px dashed #999">{{
            row.serverName
          }}</span>
        </Tooltip>
      </template>

      <!-- 状态标签 -->
      <template #status="{ row }">
        <Tag v-if="row.status === 'online'" color="success">
          {{ $t('serverManagement.server.online') }}
        </Tag>
        <Tag v-else color="default">
          {{ $t('serverManagement.server.offline') }}
        </Tag>
      </template>

      <!-- IP 地址 + 归属地 -->
      <template #ip="{ row }">
        <div class="leading-tight">
          <div v-if="row.publicIp" class="text-sm">
            {{ row.publicIp }}
            <span v-if="row.ipLocation" class="ml-1 text-xs text-gray-400"
              >({{ row.ipLocation }})</span
            >
          </div>
          <!-- 内网 IP -->
          <div v-if="row.privateIps" class="text-xs text-gray-400">
            {{ row.privateIps }}
          </div>
          <div v-if="!row.publicIp && !row.privateIps" class="text-sm">-</div>
        </div>
      </template>

      <!-- 架构：os/arch 格式 -->
      <template #arch="{ row }">
        <span v-if="row.os || row.arch" class="font-mono text-sm">
          {{ [row.os, row.arch].filter(Boolean).join('/') }}
        </span>
        <span v-else class="text-gray-400">-</span>
      </template>

      <!-- 操作系统：显示发行版名称 + logo -->
      <template #os="{ row }">
        <div class="flex items-center gap-1.5">
          <IconifyIcon
            :icon="getOsIcon(row.os, row.osVersion)"
            class="size-4 shrink-0"
            :style="{ color: getOsIconColor(row.os, row.osVersion) }"
          />
          <span class="text-sm">{{ row.osVersion || row.os || '-' }}</span>
        </div>
      </template>

      <!-- 操作按钮 -->
      <template #actions="{ row }">
        <Space :size="4" wrap>
          <Button
            type="primary"
            size="small"
            :disabled="row.status !== 'online'"
            @click="openTool('terminal', row)"
          >
            <IconifyIcon icon="mdi:console" class="size-3.5" />
            终端
          </Button>
          <Button
            size="small"
            :disabled="row.status !== 'online'"
            @click="openStats(row)"
          >
            监控
          </Button>
          <Button
            size="small"
            :disabled="row.status !== 'online'"
            @click="openTool('files', row)"
          >
            文件
          </Button>
          <Button
            size="small"
            :disabled="row.status !== 'online'"
            @click="openTool('ports', row)"
          >
            端口映射
          </Button>
          <Button v-if="canManage" size="small" @click="openEdit(row)">
            {{ $t('common.edit') }}
          </Button>
          <Button
            v-if="canManage"
            danger
            size="small"
            @click="deleteServer(row)"
          >
            {{ $t('common.delete') }}
          </Button>
        </Space>
      </template>
    </Grid>

    <ServerWindows ref="serverWindows" />

    <!-- 编辑弹窗 -->
    <Modal
      v-if="canManage"
      v-model:open="editVisible"
      :title="$t('serverManagement.server.editServer')"
      @ok="saveEdit"
    >
      <Form :label-col="{ span: 6 }" :wrapper-col="{ span: 18 }">
        <FormItem :label="$t('serverManagement.server.serverName')">
          <Input v-model:value="editForm.serverName" />
        </FormItem>
        <FormItem :label="$t('serverManagement.server.remark')">
          <Input.TextArea
            v-model:value="editForm.remark"
            :placeholder="$t('serverManagement.server.remarkPlaceholder')"
            :rows="3"
            :maxlength="512"
            show-count
          />
        </FormItem>
      </Form>
    </Modal>

    <!-- 新建服务器弹窗 -->
    <Modal
      v-model:open="createVisible"
      :title="$t('serverManagement.server.createServer')"
      :width="580"
      :confirm-loading="createLoading"
      :ok-text="$t('serverManagement.server.createAndShowToken')"
      :cancel-text="$t('common.cancel')"
      wrap-class-name="create-server-modal"
      @ok="handleCreateServer"
      @cancel="closeCreateModal"
    >
      <Form
        ref="createFormRef"
        :model="createFormData"
        :rules="createRules"
        layout="vertical"
      >
        <FormItem
          :label="$t('serverManagement.environmentAgent.name')"
          name="name"
        >
          <Input
            v-model:value="createFormData.name"
            name="name"
            autocomplete="off"
            :maxlength="50"
            :placeholder="
              $t('serverManagement.environmentAgent.namePlaceholder')
            "
          />
        </FormItem>

        <FormItem
          :label="$t('serverManagement.environmentAgent.description')"
          name="description"
        >
          <Input.TextArea
            v-model:value="createFormData.description"
            name="description"
            autocomplete="off"
            spellcheck="false"
            :maxlength="200"
            show-count
            :placeholder="
              $t('serverManagement.environmentAgent.descriptionPlaceholder')
            "
            :rows="4"
          />
        </FormItem>
      </Form>

      <Alert
        class="create-server-instruction"
        :message="$t('serverManagement.server.instructionTitle')"
        type="info"
        show-icon
      >
        <template #description>
          <ul class="create-server-instruction-list">
            <li>{{ $t('serverManagement.server.instruction1') }}</li>
            <li>{{ $t('serverManagement.server.instruction2') }}</li>
            <li class="create-server-instruction-warning">
              {{ $t('serverManagement.server.instruction3') }}
            </li>
          </ul>
        </template>
      </Alert>
    </Modal>

    <!-- Token 结果弹窗 -->
    <Modal
      v-model:open="tokenResultVisible"
      :title="$t('serverManagement.server.tokenResult')"
      :width="700"
      :footer="null"
      :mask-closable="false"
    >
      <div class="space-y-4">
        <!-- 警告提示 -->
        <Alert
          :message="$t('serverManagement.environmentAgent.tokenAlertTitle')"
          :description="$t('serverManagement.environmentAgent.tokenWarning')"
          type="warning"
          show-icon
        />

        <!-- Token 显示区域 -->
        <div>
          <div class="mb-2 text-sm font-medium">
            {{ $t('serverManagement.environmentAgent.token') }}
          </div>
          <div class="flex items-center gap-2">
            <Input
              :value="tokenResultData.token"
              readonly
              class="font-mono text-sm"
            />
            <Button type="primary" @click="handleCopyToken">
              {{ $t('serverManagement.environmentAgent.copyToken') }}
            </Button>
          </div>
        </div>

        <!-- 一行安装命令 -->
        <div v-if="oneLineInstallCmd">
          <div class="mb-2 text-sm font-medium">
            {{ $t('serverManagement.server.oneLineInstall') }}
          </div>
          <p class="mb-2 text-xs text-gray-400">
            {{ $t('serverManagement.server.oneLineInstallDesc') }}
          </p>
          <div
            class="relative overflow-x-auto rounded-lg bg-gray-900 p-3 pr-28"
          >
            <pre
              class="whitespace-pre-wrap break-all font-mono text-xs text-gray-100"
              >{{ oneLineInstallCmd }}</pre
            >
            <Button
              type="primary"
              size="small"
              class="absolute right-3 top-3"
              @click="handleCopyInstallCmd"
            >
              {{ $t('serverManagement.server.copyInstallCmd') }}
            </Button>
          </div>
        </div>

        <!-- 重要提示 -->
        <div class="rounded-lg border border-blue-200 bg-blue-50 p-3">
          <div class="mb-2 text-sm font-medium text-blue-900">
            {{ $t('serverManagement.server.importantNote') }}
          </div>
          <ul class="list-inside list-disc space-y-1 text-xs text-blue-800">
            <li>{{ $t('serverManagement.server.note1') }}</li>
            <li>{{ $t('serverManagement.server.note2') }}</li>
            <li>{{ $t('serverManagement.server.note3') }}</li>
          </ul>
        </div>

        <!-- 操作按钮 -->
        <div class="flex justify-end pt-2">
          <Button type="primary" @click="closeTokenResult">
            {{ $t('serverManagement.server.closeAndReturn') }}
          </Button>
        </div>
      </div>
    </Modal>

    <!-- 状态监控弹窗 -->
    <MonitorModal
      v-model:open="statsVisible"
      :server-id="statsServerId"
      :server-name="statsServerName"
      :cpu-model="statsCpuModel"
      :mem-total="statsMemTotal"
      :server="statsServer"
    />

    <MappingOverview
      v-if="mappingsOpen"
      :verify="verifyMapping"
      @close="mappingsOpen = false"
    />

    <!-- MFA验证组件 -->
    <MFAVerify ref="mfaVerifyRef" @open-settings="openPersonalSettings" />
  </Page>
</template>

<style>
/* 新建服务器弹窗样式优化 */
.create-server-modal .ant-modal-header {
  padding: 20px 24px 12px;
}

.create-server-modal .ant-modal-body {
  padding: 12px 24px 8px;
}

.create-server-modal .ant-modal-footer {
  padding: 12px 24px 20px;
}

.create-server-modal .ant-form-item {
  margin-bottom: 16px;
}

.create-server-modal .ant-alert-info {
  background: rgb(255 255 255 / 4%);
  border: 1px solid rgb(255 255 255 / 12%);
}

.create-server-modal .ant-alert-info .ant-alert-message {
  color: rgb(255 255 255 / 92%);
}

.create-server-modal .ant-alert-info .ant-alert-description {
  color: rgb(255 255 255 / 72%);
}

.create-server-modal .ant-alert-info .ant-alert-icon {
  color: #1677ff;
}
</style>

<style scoped>
@keyframes version-dot-pulse {
  0%,
  100% {
    opacity: 1;
    transform: scale(1);
  }

  50% {
    opacity: 0.6;
    transform: scale(0.85);
  }
}

.create-server-instruction {
  margin-top: 16px;
  border-radius: 8px;
}

.create-server-instruction-list {
  padding-left: 20px;
  margin: 0;
  font-size: 13px;
  line-height: 1.8;
  list-style: disc;
}

.create-server-instruction-list li {
  margin-bottom: 4px;
}

/* 视图切换按钮 */
.view-toggle {
  height: 32px;
}

.view-toggle-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 100%;
  padding: 0;
  color: rgb(255 255 255 / 45%);
  cursor: pointer;
  background: transparent;
  border: none;
  transition:
    background 0.2s,
    color 0.2s;
}

.view-toggle-btn:hover {
  color: rgb(255 255 255 / 85%);
  background: rgb(255 255 255 / 8%);
}

.view-toggle-btn.active {
  color: #1677ff;
  background: rgb(22 119 255 / 12%);
}

/* 服务器卡片网格 */
.server-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 16px;
}

.server-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  background: rgb(255 255 255 / 4%);
  border: 1px solid rgb(255 255 255 / 10%);
  border-radius: 10px;
  transition:
    border-color 0.2s,
    box-shadow 0.2s;
}

.server-card:hover {
  border-color: #52c41a;
  border-left-color: #52c41a;
  box-shadow: 0 4px 16px rgb(82 196 26 / 20%);
}

.server-card--online {
  border-left: 3px solid #52c41a;
}

.server-card--offline {
  border-left: 3px solid rgb(255 255 255 / 15%);
  opacity: 0.75;
}

.server-card__header {
  display: flex;
  gap: 12px;
  align-items: flex-start;
}

.server-card__os-icon {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  background: rgb(255 255 255 / 6%);
  border-radius: 10px;
}

.server-card__title-area {
  padding-top: 2px;
}

.server-card__name {
  font-size: 14px;
  font-weight: 600;
  line-height: 1.4;
  color: rgb(255 255 255 / 90%);
}

.server-card__env {
  margin-top: 2px;
  line-height: 1.4;
}

.server-card__status-tag {
  margin-top: 2px;
}

.server-card__body {
  display: flex;
  gap: 8px;
  height: 148px;
  padding: 10px 12px;
  overflow: hidden;
  background: rgb(0 0 0 / 20%);
  border-radius: 6px;
}

.server-card__info {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  overflow: hidden auto;
  scrollbar-color: rgb(255 255 255 / 15%) transparent;
  scrollbar-width: thin;
}

.server-card__info::-webkit-scrollbar {
  width: 3px;
}

.server-card__info::-webkit-scrollbar-track {
  background: transparent;
}

.server-card__info::-webkit-scrollbar-thumb {
  background: rgb(255 255 255 / 15%);
  border-radius: 2px;
}

.server-card__info::-webkit-scrollbar-thumb:hover {
  background: rgb(255 255 255 / 30%);
}

.server-card__mini-stats {
  display: flex;
  flex-shrink: 0;
  flex-direction: column;
  gap: 0;
  align-items: center;
  justify-content: center;
}

.server-card__info-row {
  display: flex;
  gap: 6px;
  align-items: center;
  min-width: 0;
  font-size: 12px;
  color: rgb(255 255 255 / 65%);
}

.server-card__actions {
  display: flex;
  gap: 6px;
  padding-top: 4px;
  margin-top: auto;
}

.server-card__actions :deep(.ant-btn):not(:first-child) {
  flex-shrink: 0;
}

/* 页面头部 */
.server-page-header {
  padding: 0 2px;
}

/* 筛选栏 */
.server-filter-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
}

.filter-group {
  display: flex;
  gap: 4px;
  align-items: center;
  padding: 3px;
  background: rgb(255 255 255 / 4%);
  border: 1px solid rgb(255 255 255 / 8%);
  border-radius: 8px;
}

.filter-chip {
  display: flex;
  gap: 5px;
  align-items: center;
  padding: 4px 10px;
  font-size: 12px;
  color: rgb(255 255 255 / 50%);
  white-space: nowrap;
  cursor: pointer;
  background: transparent;
  border: none;
  border-radius: 6px;
  transition:
    background 0.15s,
    color 0.15s;
}

.filter-chip:hover {
  color: rgb(255 255 255 / 85%);
  background: rgb(255 255 255 / 6%);
}

.filter-chip.active {
  color: #4096ff;
  background: rgb(22 119 255 / 18%);
}

.filter-chip__dot {
  flex-shrink: 0;
  width: 6px;
  height: 6px;
  border-radius: 50%;
}

.dot-online {
  background: #52c41a;
}

.dot-offline {
  background: rgb(255 255 255 / 25%);
}

.filter-chip__count {
  min-width: 14px;
  font-size: 11px;
  text-align: center;
  opacity: 0.6;
}

/* 排序 */
.filter-sort-wrap {
  margin-left: auto;
}

.sort-dropdown-anchor {
  position: relative;
}

.sort-btn {
  display: flex;
  gap: 5px;
  align-items: center;
  padding: 5px 12px;
  font-size: 12px;
  color: rgb(255 255 255 / 65%);
  white-space: nowrap;
  cursor: pointer;
  background: rgb(255 255 255 / 4%);
  border: 1px solid rgb(255 255 255 / 12%);
  border-radius: 8px;
  transition:
    border-color 0.15s,
    color 0.15s;
}

.sort-btn:hover {
  color: rgb(255 255 255 / 90%);
  border-color: rgb(255 255 255 / 25%);
}

.sort-dropdown {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 100;
  min-width: 140px;
  padding: 6px;
  background: #1f1f1f;
  border: 1px solid rgb(255 255 255 / 12%);
  border-radius: 8px;
  box-shadow: 0 8px 24px rgb(0 0 0 / 50%);
}

.sort-dropdown__title {
  padding: 4px 8px 6px;
  font-size: 11px;
  color: rgb(255 255 255 / 30%);
  letter-spacing: 0.05em;
}

.sort-dropdown__item {
  display: flex;
  align-items: center;
  width: 100%;
  padding: 7px 8px;
  font-size: 13px;
  color: rgb(255 255 255 / 65%);
  text-align: left;
  cursor: pointer;
  background: transparent;
  border: none;
  border-radius: 6px;
  transition:
    background 0.12s,
    color 0.12s;
}

.sort-dropdown__item:hover {
  color: rgb(255 255 255 / 90%);
  background: rgb(255 255 255 / 6%);
}

.sort-dropdown__item.active {
  color: #4096ff;
}

.create-server-instruction-warning {
  font-weight: 500;
  color: #d46b08;
}

/* Agent 版本 tag */
.agent-version-tag {
  position: relative;
  display: inline-flex;
  gap: 3px;
  align-items: center;
  padding: 1px 7px;
  font-family: ui-monospace, monospace;
  font-size: 11px;
  line-height: 18px;
  color: rgb(255 255 255 / 45%);
  cursor: default;
  background: rgb(255 255 255 / 6%);
  border: 1px solid rgb(255 255 255 / 15%);
  border-radius: 10px;
  transition:
    border-color 0.2s,
    color 0.2s;
}

.agent-version-tag--outdated {
  color: rgb(255 255 255 / 65%);
  border-color: rgb(255 77 79 / 40%);
}

.agent-version-tag--clickable {
  cursor: pointer;
}

.agent-version-tag--clickable:hover {
  color: #ff7875;
  background: rgb(255 77 79 / 12%);
  border-color: rgb(255 77 79 / 70%);
}

.agent-version-tag--upgrading {
  color: rgb(250 173 20 / 85%);
  cursor: default;
  border-color: rgb(250 173 20 / 50%);
}

.agent-version-tag__dot {
  flex-shrink: 0;
  width: 6px;
  height: 6px;
  background: #ff4d4f;
  border-radius: 50%;
  animation: version-dot-pulse 2s ease-in-out infinite;
}
</style>
