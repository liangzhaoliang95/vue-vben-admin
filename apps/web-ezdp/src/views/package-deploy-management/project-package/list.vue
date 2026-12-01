<script lang="ts" setup>
import type { ProjectConfigApi } from '#/api/project-management/project-config';

import { computed, onActivated, onDeactivated, onMounted, ref } from 'vue';

import { Page } from '@vben/common-ui';
import { useBusinessStore } from '@vben/stores';

import {
  Button,
  Card,
  Checkbox,
  message,
  Modal,
  Select,
  Spin,
  Tag,
  Tooltip,
} from 'ant-design-vue';

import VersionCollapseList from '../VersionCollapseList.vue';

import { getBranchManagementList } from '#/api/package-deploy-management/branch-management';
import {
  getBuildTaskList,
  getProjectChangelog,
  startBuildTask,
  triggerPreBuildCheck,
} from '#/api/package-deploy-management/project-package';
import { getProjectConfigList } from '#/api/project-management/project-config';
import { $t } from '#/locales';
import { useWebSocketStore } from '#/store/websocket';
import { copyToClipboard } from '#/utils/clipboard';

// 嵌入模式 props（从 build-modal 传入时使用）
const props = withDefaults(
  defineProps<{
    initialBranchId?: string;
    initialBranchName?: string;
    initialBusinessLineId?: number;
  }>(),
  {
    initialBranchId: undefined,
    initialBranchName: undefined,
    initialBusinessLineId: undefined,
  },
);
const businessStore = useBusinessStore();
const wsStore = useWebSocketStore();

// 是否嵌入模式（有 props 传入时）
const isEmbedded = computed(() => !!props.initialBranchId);

// 筛选条件
const selectedBusinessLineId = ref<number | undefined>();
const selectedBranchId = ref<string | undefined>();

// 所有分支数据（按业务线分组）
const allBranchesMap = ref<Map<number, any[]>>(new Map());

// 版本列表
const versionList = ref<any[]>([]);
const loading = ref(false);
const activeKeys = ref<string[]>([]); // 展开的版本面板

// 单项目构建弹窗
const singleBuildModalOpen = ref(false);
const singleBuildLoading = ref(false);
const singleBuildProjectLoading = ref(false);
const singleBuildProjects = ref<ProjectConfigApi.ProjectConfig[]>([]);
const selectedSingleBuildProjectIds = ref<string[]>([]);
const singleBuildForceRebuild = ref(true); // 是否强制构建（默认勾选）
const singleBuildInstallDependency = ref(false); // 是否安装依赖

// Android 构建配置
const androidConfig = ref({
  webviewVersion: '',
  buildType: 'release' as 'release' | 'debug',
});

// WebView 版本预设列表
const webviewVersionOptions = [
  {
    label: 'WebView 134.0.6998.39',
    value:
      'https://rongke.plaso.cn/package/android/webview/134.0.6998.39_min26_arm64.apk',
  },
  {
    label: 'WebView 113.0.5672.136',
    value:
      'https://rongke.plaso.cn/package/android/webview/113.0.5672.136_min24_arm64.apk',
  },
  { label: '无', value: '' },
];

// 排序模式：version=版本内项目按类型排序，name=版本内项目按名称升序（版本列表本身始终按版本号降序）
const sortMode = ref<'name' | 'version'>('version');
const showImageName = ref(false);

// 组件是否已激活的标记
const isComponentActive = ref(true);
// 是否已经初始化过
const isInitialized = ref(false);
// 是否正在初始化中（防止重复初始化）
const isInitializing = ref(false);

// 是否是超级管理员
const isSuperAdmin = computed(
  () => businessStore.currentRole?.isSuper === true,
);

// 业务线选项
const businessLineOptions = computed(() => {
  return businessStore.businessLines.map((item) => ({
    label: item.businessLine.name,
    value: item.businessLine.id,
  }));
});

// 当前业务线的分支选项
const currentBranchOptions = computed(() => {
  const businessLineId = selectedBusinessLineId.value;
  if (!businessLineId) return [];

  const branches = allBranchesMap.value.get(businessLineId) || [];
  return branches.map((item) => ({
    label: item.name,
    value: item.id,
  }));
});

const backendSingleBuildProjects = computed(() =>
  singleBuildProjects.value
    .filter(
      (project) => project.type !== 'frontend' && project.type !== 'android',
    )
    .sort((a, b) => a.name.localeCompare(b.name)),
);

const frontendSingleBuildProjects = computed(() =>
  singleBuildProjects.value
    .filter((project) => project.type === 'frontend')
    .sort((a, b) => a.name.localeCompare(b.name)),
);

const androidSingleBuildProjects = computed(() =>
  singleBuildProjects.value
    .filter((project) => project.type === 'android')
    .sort((a, b) => a.name.localeCompare(b.name)),
);

// 检测是否选中了 Android 项目
const hasAndroidProjectSelected = computed(() =>
  selectedSingleBuildProjectIds.value.some((id) => {
    const project = singleBuildProjects.value.find((p) => p.id === id);
    return project?.type === 'android';
  }),
);

// 加载指定业务线的分支数据（懒加载）
async function loadBranchesForBusinessLine(
  businessLineId: number,
  force: boolean = false,
) {
  if (!businessLineId) {
    return;
  }

  // 如果该业务线的分支已加载且不是强制刷新，直接返回
  if (!force && allBranchesMap.value.has(businessLineId)) {
    return;
  }

  try {
    const res = await getBranchManagementList({
      page: 1,
      pageSize: 1000,
      businessLineId,
      // 嵌入模式下加载全部分支（含禁用），确保传入的分支能显示名称
      ...(isEmbedded.value ? {} : { onlyEnabled: true }),
    });
    allBranchesMap.value.set(businessLineId, res.items || []);
  } catch (error) {
    console.error(`加载业务线 ${businessLineId} 的分支失败:`, error);
    // 即使失败也设置空数组，避免重复请求
    allBranchesMap.value.set(businessLineId, []);
  }
}

// 加载版本列表
async function loadVersionList() {
  // 检查组件是否仍然激活
  if (!isComponentActive.value) {
    return;
  }

  if (!selectedBranchId.value) {
    versionList.value = [];
    loading.value = false;
    return;
  }

  // 注意：这里不设置 loading.value = true，由调用方控制
  // 这样可以避免在 init() 中出现 loading 闪烁

  try {
    const queryParams: any = {
      pageIndex: 1,
      pageSize: 1000,
      branchId: selectedBranchId.value,
    };

    // 超级管理员可以传业务线ID
    if (isSuperAdmin.value && selectedBusinessLineId.value) {
      queryParams.businessLineId = selectedBusinessLineId.value;
    }

    const res = await getBuildTaskList(queryParams);

    // 加载后对每个版本的 children 进行排序，确保排序顺序稳定
    versionList.value = (res.items || []).map((version) => ({
      ...version,
      children: getSortedProjects(version.children || []),
    }));
  } catch (error) {
    console.error('[项目打包] 加载版本列表失败:', error);
    message.error('加载版本列表失败');
  }
}

// 初始化
async function init() {
  // 如果正在初始化中，直接返回，避免重复调用
  if (isInitializing.value) {
    return;
  }

  // 如果已经初始化过，只刷新版本列表即可
  if (isInitialized.value) {
    loading.value = true;
    try {
      await loadVersionList();
    } finally {
      loading.value = false;
    }
    return;
  }

  try {
    // 设置初始化锁和加载状态
    isInitializing.value = true;
    loading.value = true;

    // 步骤1: 设置默认业务线（仅首次）
    if (!selectedBusinessLineId.value) {
      if (props.initialBusinessLineId) {
        selectedBusinessLineId.value = props.initialBusinessLineId;
      } else if (isSuperAdmin.value) {
        const businessLines = businessStore.businessLines;
        if (businessLines && businessLines.length > 0) {
          selectedBusinessLineId.value = businessLines[0]?.businessLine.id;
        }
      } else {
        selectedBusinessLineId.value =
          businessStore.currentBusinessLineId ?? undefined;
      }
    }

    // 嵌入模式：先预注入传入的分支，确保 Select 立刻能显示名称
    if (
      props.initialBranchId &&
      props.initialBranchName &&
      selectedBusinessLineId.value
    ) {
      const existing =
        allBranchesMap.value.get(selectedBusinessLineId.value) || [];
      if (!existing.some((b: any) => b.id === props.initialBranchId)) {
        allBranchesMap.value.set(selectedBusinessLineId.value, [
          { id: props.initialBranchId, name: props.initialBranchName },
          ...existing,
        ]);
      }
    }

    // 步骤2: 加载当前业务线的分支数据（懒加载策略）
    if (selectedBusinessLineId.value) {
      await loadBranchesForBusinessLine(selectedBusinessLineId.value);
    }

    // 步骤3: 设置默认分支（仅首次）
    if (!selectedBranchId.value) {
      if (props.initialBranchId) {
        selectedBranchId.value = props.initialBranchId;
      } else if (selectedBusinessLineId.value) {
        const branches =
          allBranchesMap.value.get(selectedBusinessLineId.value) || [];
        selectedBranchId.value =
          branches.length > 0 ? branches[0].id : undefined;
      }
    }

    // 步骤4: 只有在分支列表准备好后，才加载版本列表
    await loadVersionList();

    // 订阅当前业务线的 WebSocket 日志
    if (selectedBusinessLineId.value) {
      wsStore.subscribeBusinessLine(selectedBusinessLineId.value);
    }

    // 标记为已初始化
    isInitialized.value = true;
  } finally {
    // 释放初始化锁和加载状态
    isInitializing.value = false;
    loading.value = false;
  }
}

// 业务线变化处理
async function handleBusinessLineChange(newId: number) {
  loading.value = true;
  try {
    // 加载新业务线的分支数据（如果未加载）
    await loadBranchesForBusinessLine(newId);

    const branches = allBranchesMap.value.get(newId) || [];
    selectedBranchId.value = branches.length > 0 ? branches[0].id : undefined;
    await loadVersionList();

    // 订阅新业务线的 WebSocket 日志
    wsStore.subscribeBusinessLine(newId);
  } finally {
    loading.value = false;
  }
}

// 分支变化处理
async function handleBranchChange() {
  loading.value = true;
  try {
    await loadVersionList();
  } finally {
    loading.value = false;
  }
}

// 刷新
async function handleRefresh() {
  if (!selectedBranchId.value) {
    message.warning('请先选择分支');
    return;
  }
  loading.value = true;
  try {
    await loadVersionList();
    message.success(
      $t('deploy.packageDeployManagement.projectPackage.refreshSuccess'),
    );
  } finally {
    loading.value = false;
  }
}

// 全量获取（showAll=true，包含所有分支的最新项目版本）
async function handleShowAll() {
  if (!selectedBranchId.value) {
    message.warning('请先选择分支');
    return;
  }
  loading.value = true;
  try {
    const queryParams: any = {
      pageIndex: 1,
      pageSize: 1000,
      branchId: selectedBranchId.value,
      showAll: true,
    };

    if (isSuperAdmin.value && selectedBusinessLineId.value) {
      queryParams.businessLineId = selectedBusinessLineId.value;
    }

    const res = await getBuildTaskList(queryParams);
    versionList.value = res.items || [];
    message.success(
      $t('deploy.packageDeployManagement.projectPackage.showAllSuccess'),
    );
  } catch (error) {
    console.error('[项目打包] 全量获取失败:', error);
    message.error(
      $t('deploy.packageDeployManagement.projectPackage.showAllFailed'),
    );
  } finally {
    loading.value = false;
  }
}

// 确认对话框
function confirm(content: string, title: string) {
  return new Promise((resolve, reject) => {
    Modal.confirm({
      content,
      onCancel() {
        reject(new Error('已取消'));
      },
      onOk() {
        resolve(true);
      },
      title,
    });
  });
}

// 开始构建
async function handleBuild() {
  if (!selectedBranchId.value) {
    message.warning('请先选择分支');
    return;
  }

  // 检查该分支下是否有进行中的任务
  if (hasRunningTaskInBranch()) {
    message.warning(
      $t('deploy.packageDeployManagement.projectPackage.branchHasRunningTask'),
    );
    return;
  }

  try {
    await confirm(
      $t('deploy.packageDeployManagement.projectPackage.startBuildConfirm'),
      $t('deploy.packageDeployManagement.projectPackage.startBuild'),
    );

    const queryParams: any = {
      branchId: selectedBranchId.value,
    };

    // 超级管理员可以传业务线ID
    if (isSuperAdmin.value && selectedBusinessLineId.value) {
      queryParams.businessLineId = selectedBusinessLineId.value;
    }

    await startBuildTask(queryParams);
    message.success(
      $t('deploy.packageDeployManagement.projectPackage.buildStarted'),
    );

    // 打开全局日志查看器（taskType=1 表示构建日志）
    wsStore.openGlobalLogViewer(1);

    // 延迟刷新列表 - 检查组件是否仍然激活
    setTimeout(() => {
      if (isComponentActive.value) {
        loadVersionList();
      }
    }, 2000);
  } catch (error) {
    if (error instanceof Error && error.message !== '已取消') {
      console.error('启动构建失败:', error);
      message.error(
        $t('deploy.packageDeployManagement.projectPackage.buildStartFailed'),
      );
    }
  }
}

async function loadSingleBuildProjects() {
  if (!selectedBusinessLineId.value && isSuperAdmin.value) {
    message.warning(
      $t(
        'deploy.packageDeployManagement.projectPackage.selectBusinessLineFirst',
      ),
    );
    singleBuildProjects.value = [];
    return;
  }

  singleBuildProjectLoading.value = true;
  try {
    const queryParams: any = {
      page: 1,
      pageSize: 1000,
    };

    if (isSuperAdmin.value && selectedBusinessLineId.value) {
      queryParams.businessLineId = selectedBusinessLineId.value;
    }

    const res = await getProjectConfigList(queryParams);
    singleBuildProjects.value = (res.items || []).filter(
      (project) => project.hasBuildConfig && project.buildEnabled !== false,
    );
  } catch (error) {
    console.error('[项目打包] 加载可构建项目列表失败:', error);
    message.error(
      $t(
        'deploy.packageDeployManagement.projectPackage.singleBuildProjectLoadFailed',
      ),
    );
  } finally {
    singleBuildProjectLoading.value = false;
  }
}

async function handleOpenSingleBuildModal() {
  if (!selectedBranchId.value) {
    message.warning('请先选择分支');
    return;
  }

  if (hasRunningTaskInBranch()) {
    message.warning(
      $t('deploy.packageDeployManagement.projectPackage.branchHasRunningTask'),
    );
    return;
  }

  selectedSingleBuildProjectIds.value = [];
  singleBuildProjects.value = [];
  singleBuildForceRebuild.value = true; // 重置强制构建为 true（默认勾选）
  singleBuildInstallDependency.value = false; // 重置安装依赖
  // 设置 Android 配置默认值：第一个 WebView 版本 + Release 构建
  androidConfig.value = {
    webviewVersion:
      webviewVersionOptions.length > 0 ? webviewVersionOptions[0].value : '',
    buildType: 'release',
  };
  singleBuildModalOpen.value = true;
  await loadSingleBuildProjects();
}

function toggleSingleBuildProject(projectId: string) {
  const selected = new Set(selectedSingleBuildProjectIds.value);
  if (selected.has(projectId)) {
    selected.delete(projectId);
  } else {
    selected.add(projectId);
  }
  selectedSingleBuildProjectIds.value = [...selected];
}

function isSingleBuildProjectChecked(projectId: string) {
  return selectedSingleBuildProjectIds.value.includes(projectId);
}

async function handleSingleBuildSubmit() {
  if (!selectedBranchId.value) {
    message.warning('请先选择分支');
    return;
  }

  if (selectedSingleBuildProjectIds.value.length === 0) {
    message.warning(
      $t('deploy.packageDeployManagement.projectPackage.singleBuildSelectTip'),
    );
    return;
  }

  // 如果选中了 Android 项目，验证配置
  if (hasAndroidProjectSelected.value) {
    if (!androidConfig.value.webviewVersion) {
      message.warning(
        $t(
          'deploy.packageDeployManagement.projectPackage.androidWebviewRequired',
        ),
      );
      return;
    }
  }

  singleBuildLoading.value = true;
  try {
    const queryParams: any = {
      branchId: selectedBranchId.value,
      projectIds: selectedSingleBuildProjectIds.value,
      forceRebuild: singleBuildForceRebuild.value, // 是否强制构建
      installDependency: singleBuildInstallDependency.value, // 是否安装依赖
    };

    // 如果选中了 Android 项目，添加 Android 配置
    if (hasAndroidProjectSelected.value) {
      queryParams.androidConfig = {
        webviewDownloadUrl: androidConfig.value.webviewVersion,
        buildType: androidConfig.value.buildType,
      };
    }

    if (isSuperAdmin.value && selectedBusinessLineId.value) {
      queryParams.businessLineId = selectedBusinessLineId.value;
    }

    await startBuildTask(queryParams);
    message.success(
      $t('deploy.packageDeployManagement.projectPackage.singleBuildStarted'),
    );
    singleBuildModalOpen.value = false;

    wsStore.openGlobalLogViewer(1);

    setTimeout(() => {
      if (isComponentActive.value) {
        loadVersionList();
      }
    }, 2000);
  } catch (error) {
    console.error('启动单项目构建失败:', error);
    message.error(
      $t(
        'deploy.packageDeployManagement.projectPackage.singleBuildStartFailed',
      ),
    );
  } finally {
    singleBuildLoading.value = false;
  }
}

// 强制构建（跳过 tag 和镜像检查）
async function handleForceBuild() {
  if (!selectedBranchId.value) {
    message.warning('请先选择分支');
    return;
  }

  // 检查该分支下是否有进行中的任务
  if (hasRunningTaskInBranch()) {
    message.warning(
      $t('deploy.packageDeployManagement.projectPackage.branchHasRunningTask'),
    );
    return;
  }

  try {
    await confirm(
      $t('deploy.packageDeployManagement.projectPackage.forceBuildConfirm'),
      $t('deploy.packageDeployManagement.projectPackage.forceBuild'),
    );

    const queryParams: any = {
      branchId: selectedBranchId.value,
      forceRebuild: true, // 强制构建标记
    };

    // 超级管理员可以传业务线ID
    if (isSuperAdmin.value && selectedBusinessLineId.value) {
      queryParams.businessLineId = selectedBusinessLineId.value;
    }

    await startBuildTask(queryParams);
    message.success(
      $t('deploy.packageDeployManagement.projectPackage.forceBuildStarted'),
    );

    // 打开全局日志查看器（taskType=1 表示构建日志）
    wsStore.openGlobalLogViewer(1);

    // 延迟刷新列表 - 检查组件是否仍然激活
    setTimeout(() => {
      if (isComponentActive.value) {
        loadVersionList();
      }
    }, 2000);
  } catch (error) {
    if (error instanceof Error && error.message !== '已取消') {
      console.error('启动强制构建失败:', error);
      message.error(
        $t(
          'deploy.packageDeployManagement.projectPackage.forceBuildStartFailed',
        ),
      );
    }
  }
}

// 检查当前分支是否有进行中的任务（pending 或 running）
function hasRunningTaskInBranch(): boolean {
  for (const version of versionList.value) {
    if (version.children && version.children.length > 0) {
      for (const task of version.children) {
        if (task.status === 'pending' || task.status === 'running') {
          return true;
        }
      }
    }
  }
  return false;
}

// 预构建检查
async function handlePreBuildCheck() {
  if (!selectedBranchId.value) {
    message.warning('请先选择分支');
    return;
  }

  // 检查该分支下是否有进行中的任务
  if (hasRunningTaskInBranch()) {
    message.warning(
      $t('deploy.packageDeployManagement.projectPackage.branchHasRunningTask'),
    );
    return;
  }

  try {
    await triggerPreBuildCheck({ branchId: selectedBranchId.value });
    message.success(
      $t('deploy.packageDeployManagement.projectPackage.preBuildCheckStarted'),
    );
    // 打开全局日志查看器（commandId=3 表示预检查日志）
    wsStore.openGlobalLogViewer(3);
  } catch (error) {
    console.error('启动预检查失败:', error);
    message.error(
      $t(
        'deploy.packageDeployManagement.projectPackage.preBuildCheckStartFailed',
      ),
    );
  }
}

// 格式化时间（copyVersionAs* 函数使用）
function formatTime(timestamp: number) {
  if (!timestamp) return '-';
  const date = new Date(timestamp);
  return date.toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// 获取项目类型名称（copyVersionAs* 函数使用）
function getProjectTypeName(type: string) {
  const keyMap: Record<string, string> = {
    backend: 'deploy.packageDeployManagement.projectPackage.projectTypeBackend',
    frontend:
      'deploy.packageDeployManagement.projectPackage.projectTypeFrontend',
    submodule:
      'deploy.packageDeployManagement.projectPackage.projectTypeSubmodule',
  };
  const key = keyMap[type];
  return key
    ? $t(key)
    : type ||
        $t('deploy.packageDeployManagement.projectPackage.projectTypeDefault');
}

// 排序项目列表（copyVersionAs* 函数使用）
function getSortedProjects(projects: any[]) {
  if (!projects || !Array.isArray(projects)) {
    return [];
  }

  if (sortMode.value === 'name') {
    return [...projects].sort((a, b) =>
      (a.projectName || '').localeCompare(b.projectName || ''),
    );
  }

  // 版本号语义化比较函数
  const versionCompare = (v1: string, v2: string) => {
    const parts1 = (v1 || '').split('.').map((x) => parseInt(x, 10) || 0);
    const parts2 = (v2 || '').split('.').map((x) => parseInt(x, 10) || 0);
    const len = Math.max(parts1.length, parts2.length);
    for (let i = 0; i < len; i++) {
      const n1 = parts1[i] ?? 0;
      const n2 = parts2[i] ?? 0;
      if (n1 !== n2) return n2 - n1; // 版本号降序
    }
    return 0;
  };

  return [...projects].sort((a, b) => {
    // 1. 先按项目版本号降序排序
    const versionDiff = versionCompare(a.version, b.version);
    if (versionDiff !== 0) return versionDiff;

    // 2. 项目版本号相同则按项目名称升序排序
    return (a.projectName || '').localeCompare(b.projectName || '', 'zh-CN');
  });
}

// WebSocket 消息处理器
function handleWebSocketMessage(message: any) {
  // 只处理事件类型的消息
  if (message.commandType === 'event' && message.commandId === 1) {
    const { eventType } = message.data;

    // 处理构建完成事件
    if (
      eventType === 'build_completed' && // 刷新版本列表
      isComponentActive.value
    ) {
      loadVersionList();
      message.success('构建已完成，版本列表已更新');
    }
  }
}

// 路由激活时初始化
onActivated(async () => {
  // 标记组件为激活状态
  isComponentActive.value = true;

  try {
    await init();

    // 订阅 WebSocket 事件消息（用于接收构建完成等事件）
    await wsStore.subscribe('build-event-listener', handleWebSocketMessage);
  } catch (error) {
    console.error('onActivated 初始化失败:', error);
  }
});

// 嵌入模式下（Modal 内）用 onMounted 初始化，因为没有 keep-alive
onMounted(async () => {
  if (!isEmbedded.value) return;
  isComponentActive.value = true;
  try {
    await init();
    await wsStore.subscribe(
      'build-event-listener-modal',
      handleWebSocketMessage,
    );
  } catch (error) {
    console.error('onMounted (embedded) 初始化失败:', error);
  }
});

// 复制版本为 Markdown 表格
async function copyVersionAsMarkdown(version: any) {
  if (!version.children || version.children.length === 0) {
    message.warning(
      $t('deploy.packageDeployManagement.projectPackage.noProjectData'),
    );
    return;
  }

  try {
    const versionHeader = `## 版本 ${version.version}\n\n`;
    const versionInfo = `**构建时间:** ${formatTime(version.buildTime)}\n\n`;
    const headers = ['项目名称', '项目类型', '版本号'];
    const separator = ['---', '---', '---'];
    const rows = getSortedProjects(version.children).map((project: any) => {
      return [
        project.projectName || '-',
        getProjectTypeName(project.projectType || ''),
        project.version || '-',
      ];
    });
    const markdownTable = [
      `| ${headers.join(' | ')} |`,
      `| ${separator.join(' | ')} |`,
      ...rows.map((row) => `| ${row.join(' | ')} |`),
    ].join('\n');
    await copyToClipboard(versionHeader + versionInfo + markdownTable);
    message.success(
      $t('deploy.packageDeployManagement.projectPackage.copyAsMarkdownSuccess'),
    );
  } catch (error) {
    console.error('复制失败:', error);
    message.error(
      $t('deploy.packageDeployManagement.projectPackage.copyFailed'),
    );
  }
}

// 复制版本为 JSON
async function copyVersionAsJson(version: any) {
  if (!version.children || version.children.length === 0) {
    message.warning(
      $t('deploy.packageDeployManagement.projectPackage.noProjectData'),
    );
    return;
  }
  try {
    const obj: Record<string, string> = { version: version.version || '' };
    for (const project of getSortedProjects(version.children)) {
      if (project.projectName && project.version) {
        obj[project.projectName] = project.version;
      }
    }
    await copyToClipboard(JSON.stringify(obj, null, 4));
    message.success(
      $t('deploy.packageDeployManagement.projectPackage.copyAsJsonSuccess'),
    );
  } catch {
    message.error(
      $t('deploy.packageDeployManagement.projectPackage.copyFailed'),
    );
  }
}

// 复制版本为 YAML ConfigMap
async function copyVersionAsYaml(version: any) {
  if (!version.children || version.children.length === 0) {
    message.warning(
      $t('deploy.packageDeployManagement.projectPackage.noProjectData'),
    );
    return;
  }
  try {
    const backendProjects = getSortedProjects(version.children).filter(
      (p) => p.projectType !== 'frontend',
    );
    const frontendProjects = getSortedProjects(version.children).filter(
      (p) => p.projectType === 'frontend',
    );

    const lines: string[] = [
      'apiVersion: v1',
      'kind: ConfigMap',
      'metadata:',
      '  name: plaso-version',
      'data:',
      `  version: "${version.version || ''}"`,
    ];

    if (backendProjects.length > 0) {
      lines.push('  # 后端项目');
      for (const p of backendProjects) {
        if (p.projectName && p.version) {
          lines.push(`  ${p.projectName}: "${p.version}"`);
        }
      }
    }
    if (frontendProjects.length > 0) {
      lines.push('  # 前端项目');
      for (const p of frontendProjects) {
        if (p.projectName && p.version) {
          lines.push(`  ${p.projectName}: "${p.version}"`);
        }
      }
    }

    await copyToClipboard(lines.join('\n'));
    message.success(
      $t('deploy.packageDeployManagement.projectPackage.copyAsYamlSuccess'),
    );
  } catch {
    message.error(
      $t('deploy.packageDeployManagement.projectPackage.copyFailed'),
    );
  }
}

// changelog modal 状态
const changelogModalOpen = ref(false);
const changelogVersion = ref<any>(null);
const changelogProject = ref<any>(null);
const changelogLoading = ref(false);

// artifact modal 状态
const artifactModalOpen = ref(false);
const artifactContent = ref('');
const artifactProjectName = ref('');

// 解析 changelog JSON
const changelogCommits = computed(() => {
  if (!changelogProject.value?.changelog) return [];
  try {
    return JSON.parse(changelogProject.value.changelog);
  } catch {
    return [];
  }
});

// 打开 changelog modal
async function openChangelog(version: any, project: any) {
  changelogVersion.value = version;
  changelogProject.value = null;
  changelogModalOpen.value = true;
  changelogLoading.value = true;

  try {
    const result = await getProjectChangelog({
      projectRecordId: project.id,
    });
    changelogProject.value = result;
  } catch (error) {
    console.error('获取 changelog 失败:', error);
    message.error('获取 changelog 失败');
    changelogModalOpen.value = false;
  } finally {
    changelogLoading.value = false;
  }
}

// 打开 artifact modal
function openArtifactModal(project: any) {
  artifactProjectName.value = project.projectName || '-';
  artifactContent.value = project.artifactListFileContent || '';
  artifactModalOpen.value = true;
}

// 格式化 commit 时间
function formatCommitTime(ms: number) {
  if (!ms) return '-';
  return new Date(ms * 1000).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

// 格式化产物内容，将 URL 转换为可点击链接
function formatArtifactContent(content: string) {
  if (!content) return '';
  // 匹配 http:// 或 https:// 开头的 URL
  const urlRegex = /(https?:\/\/[^\s]+)/g;
  return content.replace(
    urlRegex,
    '<a href="$1" target="_blank" style="color: #1890ff; text-decoration: underline;">$1</a>',
  );
}

// 路由切换时清理资源
onDeactivated(() => {
  try {
    // 标记组件为非激活状态
    isComponentActive.value = false;

    // 取消WebSocket订阅（清理全局状态）
    // 取消构建事件监听
    wsStore.unsubscribe('build-event-listener');

    // 注意：不要调用 unsubscribeBusinessLine()
    // WebSocket 连接是全局共享的，其他页面可能还在使用

    // 清空版本列表状态，但保留其他缓存数据（分支等）
    versionList.value = [];
    activeKeys.value = [];

    // 保留 isInitialized 标记，避免重新初始化时重复加载分支数据
  } catch (error) {
    console.error('onDeactivated 清理失败:', error);
  }
});
</script>

<template>
  <component
    :is="isEmbedded ? 'div' : Page"
    v-bind="isEmbedded ? {} : { 'auto-content-height': true }"
  >
    <div class="flex h-full flex-col gap-3">
      <!-- 筛选条件区 -->
      <Card class="compact-toolbar-card flex-shrink-0">
        <!-- 第一行：分支筛选 + 版本号排序、刷新、全量获取 -->
        <div class="flex w-full items-center justify-between gap-2.5">
          <div class="flex flex-wrap items-center gap-2.5">
            <!-- 业务线筛选(仅超级管理员) -->
            <div v-if="isSuperAdmin" class="flex items-center gap-2">
              <span class="filter-label">
                {{ $t('system.businessLine.name') }}:
              </span>
              <Select
                v-model:value="selectedBusinessLineId"
                :options="businessLineOptions"
                :placeholder="$t('system.businessLine.name')"
                class="w-48"
                @change="handleBusinessLineChange"
              />
            </div>

            <!-- 分支筛选 -->
            <div class="flex items-center gap-2">
              <span class="filter-label">
                {{
                  $t('deploy.packageDeployManagement.projectPackage.branch')
                }}:
              </span>
              <Select
                v-model:value="selectedBranchId"
                :options="currentBranchOptions"
                :placeholder="
                  $t(
                    'deploy.packageDeployManagement.projectPackage.branchPlaceholder',
                  )
                "
                class="w-48"
                @change="handleBranchChange"
              />
            </div>
          </div>

          <!-- 右侧：版本号排序、刷新、全量获取 -->
          <div class="flex flex-shrink-0 items-center gap-2">
            <Select
              v-model:value="sortMode"
              class="w-36"
              :options="[
                {
                  label: $t(
                    'deploy.packageDeployManagement.projectPackage.sortOrderVersion',
                  ),
                  value: 'version',
                },
                {
                  label: $t(
                    'deploy.packageDeployManagement.projectPackage.sortOrderName',
                  ),
                  value: 'name',
                },
              ]"
            />
            <Button @click="handleRefresh">
              {{ $t('deploy.packageDeployManagement.projectPackage.refresh') }}
            </Button>
            <Button @click="handleShowAll">
              {{ $t('deploy.packageDeployManagement.projectPackage.showAll') }}
            </Button>
            <Button
              :type="showImageName ? 'primary' : 'default'"
              @click="showImageName = !showImageName"
            >
              {{
                $t('deploy.packageDeployManagement.projectDeploy.showImageName')
              }}
            </Button>
          </div>
        </div>
      </Card>

      <!-- 构建操作区 -->
      <Card class="compact-toolbar-card flex-shrink-0">
        <div class="flex justify-end gap-2">
          <Button
            style="
              color: #d46b08;
              background-color: #fff7e6;
              border-color: #ffd591;
            "
            @click="handlePreBuildCheck"
          >
            {{
              $t('deploy.packageDeployManagement.projectPackage.preBuildCheck')
            }}
          </Button>
          <Button
            type="primary"
            style="background-color: #722ed1; border-color: #722ed1"
            @click="handleOpenSingleBuildModal"
          >
            {{
              $t('deploy.packageDeployManagement.projectPackage.singleBuild')
            }}
          </Button>
          <Button type="primary" @click="handleBuild">
            {{ $t('deploy.packageDeployManagement.projectPackage.startBuild') }}
          </Button>
          <Button danger type="primary" @click="handleForceBuild">
            {{ $t('deploy.packageDeployManagement.projectPackage.forceBuild') }}
          </Button>
        </div>
      </Card>

      <!-- 版本列表 -->
      <Card class="compact-list-card flex-1 overflow-y-auto">
        <VersionCollapseList
          :version-list="versionList"
          :loading="loading"
          :show-image-name="showImageName"
          :sort-mode="sortMode"
          :active-keys="activeKeys"
          @update:active-keys="activeKeys = $event"
          @open-changelog="openChangelog"
          @copy-as-markdown="copyVersionAsMarkdown"
          @copy-as-json="copyVersionAsJson"
          @copy-as-yaml="copyVersionAsYaml"
        >
          <template #project-name-extra="{ project }">
            <Button
              v-if="project.artifactListFileContent"
              size="small"
              type="link"
              class="artifact-btn"
              @click.stop="openArtifactModal(project)"
            >
              产物
            </Button>
          </template>
        </VersionCollapseList>
      </Card>
    </div>
    <!-- end flex container -->

    <!-- Single Build Modal -->
    <Modal
      v-model:open="singleBuildModalOpen"
      :confirm-loading="singleBuildLoading"
      :ok-button-props="{
        disabled: selectedSingleBuildProjectIds.length === 0,
      }"
      :ok-text="
        $t('deploy.packageDeployManagement.projectPackage.singleBuildSubmit')
      "
      :title="
        $t('deploy.packageDeployManagement.projectPackage.singleBuildTitle')
      "
      width="760px"
      @ok="handleSingleBuildSubmit"
    >
      <Spin :spinning="singleBuildProjectLoading">
        <!-- 无可构建项目时显示 -->
        <Empty
          v-if="
            backendSingleBuildProjects.length === 0 &&
            frontendSingleBuildProjects.length === 0 &&
            androidSingleBuildProjects.length === 0
          "
          :description="
            $t(
              'deploy.packageDeployManagement.projectPackage.singleBuildNoProjects',
            )
          "
        />

        <template v-else>
          <!-- 构建参数选项 -->
          <div class="build-options-section">
            <Checkbox v-model:checked="singleBuildForceRebuild">
              {{
                $t('deploy.packageDeployManagement.projectPackage.forceRebuild')
              }}
            </Checkbox>
            <Checkbox v-model:checked="singleBuildInstallDependency">
              {{
                $t(
                  'deploy.packageDeployManagement.projectPackage.installDependency',
                )
              }}
            </Checkbox>
          </div>

          <!-- Android 配置（仅在选中 Android 项目时显示） -->
          <div v-if="hasAndroidProjectSelected" class="android-config-section">
            <div class="android-config-title">
              📱
              {{
                $t(
                  'deploy.packageDeployManagement.projectPackage.androidConfigTitle',
                )
              }}
            </div>
            <div class="android-config-form">
              <div class="android-config-item">
                <span class="android-config-label">
                  {{
                    $t(
                      'deploy.packageDeployManagement.projectPackage.androidWebviewVersion',
                    )
                  }}:
                </span>
                <Select
                  v-model:value="androidConfig.webviewVersion"
                  :options="webviewVersionOptions"
                  :placeholder="
                    $t(
                      'deploy.packageDeployManagement.projectPackage.androidWebviewPlaceholder',
                    )
                  "
                  class="android-config-select"
                />
              </div>
              <div class="android-config-item">
                <span class="android-config-label">
                  {{
                    $t(
                      'deploy.packageDeployManagement.projectPackage.androidBuildType',
                    )
                  }}:
                </span>
                <Select
                  v-model:value="androidConfig.buildType"
                  :options="[
                    { label: 'Release', value: 'release' },
                    { label: 'Debug', value: 'debug' },
                  ]"
                  class="android-config-select"
                />
              </div>
            </div>
          </div>

          <!-- 后端项目 -->
          <div
            v-if="backendSingleBuildProjects.length > 0"
            class="single-build-section"
          >
            <div class="single-build-section-title">
              {{
                $t(
                  'deploy.packageDeployManagement.projectPackage.singleBuildBackendTitle',
                )
              }}
            </div>
            <div class="single-build-grid">
              <Checkbox
                v-for="project in backendSingleBuildProjects"
                :key="project.id"
                :checked="isSingleBuildProjectChecked(project.id)"
                @change="toggleSingleBuildProject(project.id)"
              >
                <Tooltip
                  :title="`${project.name} (${getProjectTypeName(project.type)})`"
                >
                  <span class="single-build-project-name">{{
                    project.name
                  }}</span>
                </Tooltip>
              </Checkbox>
            </div>
          </div>

          <!-- 前端项目 -->
          <div
            v-if="frontendSingleBuildProjects.length > 0"
            class="single-build-section"
          >
            <div class="single-build-section-title">
              {{
                $t(
                  'deploy.packageDeployManagement.projectPackage.singleBuildFrontendTitle',
                )
              }}
            </div>
            <div class="single-build-grid">
              <Checkbox
                v-for="project in frontendSingleBuildProjects"
                :key="project.id"
                :checked="isSingleBuildProjectChecked(project.id)"
                @change="toggleSingleBuildProject(project.id)"
              >
                <Tooltip :title="project.name">
                  <span class="single-build-project-name">{{
                    project.name
                  }}</span>
                </Tooltip>
              </Checkbox>
            </div>
          </div>

          <!-- 安卓项目 -->
          <div
            v-if="androidSingleBuildProjects.length > 0"
            class="single-build-section"
          >
            <div class="single-build-section-title">
              📱
              {{
                $t(
                  'deploy.packageDeployManagement.projectPackage.singleBuildAndroidTitle',
                )
              }}
            </div>
            <div class="single-build-grid">
              <Checkbox
                v-for="project in androidSingleBuildProjects"
                :key="project.id"
                :checked="isSingleBuildProjectChecked(project.id)"
                @change="toggleSingleBuildProject(project.id)"
              >
                <Tooltip :title="project.name">
                  <span class="single-build-project-name">{{
                    project.name
                  }}</span>
                </Tooltip>
              </Checkbox>
            </div>
          </div>
        </template>
      </Spin>
    </Modal>

    <!-- Changelog Modal -->
    <Modal
      v-model:open="changelogModalOpen"
      :title="
        $t('deploy.packageDeployManagement.projectPackage.changelogTitle', [
          changelogVersion?.projectName || changelogVersion?.version,
        ])
      "
      :footer="null"
      width="800px"
    >
      <Spin :spinning="changelogLoading">
        <div
          v-if="!changelogLoading && changelogCommits.length === 0"
          class="py-8 text-center text-gray-400"
        >
          {{
            $t('deploy.packageDeployManagement.projectPackage.changelogEmpty')
          }}
        </div>
        <div v-else class="changelog-list">
          <div
            v-for="commit in changelogCommits"
            :key="commit.id"
            class="changelog-item"
          >
            <span class="commit-title">{{ commit.title }}</span>
            <div class="commit-meta">
              <Tag color="warning" class="commit-id-tag">
                {{ commit.shortId }}
              </Tag>
              <Tag color="blue" class="commit-author-tag">
                {{ commit.authorName }}
              </Tag>
              <Tag class="commit-time-tag">
                {{ formatCommitTime(commit.committedAt) }}
              </Tag>
            </div>
          </div>
        </div>
      </Spin>
    </Modal>

    <!-- Artifact Modal -->
    <Modal
      v-model:open="artifactModalOpen"
      :title="`${artifactProjectName} - 构建产物`"
      :footer="null"
      width="800px"
    >
      <div class="artifact-content">
        <pre v-html="formatArtifactContent(artifactContent)"></pre>
      </div>
    </Modal>
  </component>
</template>

<style scoped>
@import '../project-list-shared.css';

.compact-toolbar-card :deep(.ant-card-body) {
  padding: 10px 16px;
}

.compact-list-card :deep(.ant-card-body) {
  padding: 14px 18px 16px;
}

.compact-toolbar-card :deep(.ant-select-selector),
.compact-toolbar-card :deep(.ant-btn) {
  min-height: 34px;
}

.compact-toolbar-card :deep(.ant-btn) {
  padding-inline: 12px;
}

.compact-toolbar-card .filter-label {
  font-size: 12px;
}

.build-options-section {
  display: flex;
  gap: 24px;
  padding: 16px 20px;
  margin-bottom: 16px;
  background-color: hsl(var(--muted) / 30%);
  border: 1px solid hsl(var(--border));
  border-radius: 6px;
}

.build-options-section :deep(.ant-checkbox-wrapper) {
  margin-inline-start: 0;
}

.android-config-section {
  padding: 16px 20px;
  margin-bottom: 16px;
  background: linear-gradient(
    135deg,
    hsl(var(--primary) / 5%) 0%,
    hsl(var(--primary) / 10%) 100%
  );
  border: 1px solid hsl(var(--primary) / 30%);
  border-radius: 8px;
}

.android-config-title {
  margin-bottom: 14px;
  font-size: 14px;
  font-weight: 600;
  color: hsl(var(--foreground));
}

.android-config-form {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.android-config-item {
  display: flex;
  gap: 12px;
  align-items: center;
}

.android-config-label {
  flex-shrink: 0;
  width: 120px;
  font-size: 13px;
  color: hsl(var(--foreground));
}

.android-config-select {
  flex: 1;
  max-width: 450px;
}

.single-build-section + .single-build-section {
  margin-top: 18px;
}

.single-build-section-title {
  margin-bottom: 10px;
  font-weight: 600;
}

.single-build-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px 12px;
}

.single-build-grid :deep(.ant-checkbox-wrapper) {
  min-width: 0;
  margin-inline-start: 0;
}

.single-build-project-name {
  display: inline-block;
  max-width: 130px;
  overflow: hidden;
  text-overflow: ellipsis;
  vertical-align: bottom;
  white-space: nowrap;
}

/* project-package 专属：列宽含构建时长列 */
:deep(.project-item) {
  grid-template-columns: 1fr 60px 90px 100px auto;
  column-gap: 16px;
}

/* Changelog Modal 样式 */
.changelog-list {
  max-height: 60vh;
  overflow-y: auto;
}

.changelog-item {
  display: flex;
  gap: 12px;
  align-items: center;
  justify-content: space-between;
  padding: 9px 0;
  border-bottom: 1px solid hsl(var(--border));
}

.changelog-item:last-child {
  border-bottom: none;
}

.commit-title {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  font-size: 13px;
  line-height: 1.4;
  color: hsl(var(--foreground));
  white-space: nowrap;
}

.commit-meta {
  display: grid;
  flex-shrink: 0;
  grid-template-columns: 90px 110px 140px;
  gap: 6px;
  align-items: center;
}

.commit-id-tag,
.commit-author-tag,
.commit-time-tag {
  justify-self: start;
  font-size: 11px;
}

/* Artifact Modal 样式 */
.artifact-btn {
  padding: 0 6px;
  font-size: 12px;
  color: #1890ff;
}

.artifact-content {
  max-height: 60vh;
  padding: 12px;
  overflow-y: auto;
  background-color: hsl(var(--muted) / 20%);
  border: 1px solid hsl(var(--border));
  border-radius: 6px;
}

.artifact-content pre {
  margin: 0;
  font-family: Monaco, Menlo, 'Ubuntu Mono', monospace;
  font-size: 13px;
  line-height: 1.6;
  color: hsl(var(--foreground));
  word-wrap: break-word;
  white-space: pre-wrap;
}

.artifact-content pre :deep(a) {
  color: #1890ff;
  text-decoration: underline;
}

.artifact-content pre :deep(a):hover {
  color: #40a9ff;
}
</style>
