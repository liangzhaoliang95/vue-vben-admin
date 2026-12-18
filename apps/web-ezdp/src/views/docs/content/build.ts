const taskId = 'task_42';
const agentId = 'builder_1';
const taskType = 'codeChangeCheck';
const projectName = 'web';
const projectUrl = 'https://git.example.org/shop/web.git';
const timestamp = 1_780_000_000_000;
const identity = {
  hostname: 'ci-01',
  os: 'linux',
  arch: 'amd64',
  version: '1.0.0',
};
const resources = {
  cpuCores: 4,
  memoryTotal: 8_589_934_592,
  diskTotal: 107_374_182_400,
  privateIps: ['10.0.0.8'],
};
const project = { projectName, projectUrl, branch: 'main', businessLineId: 7 };
function frame(type: string, schema: string, data: object, incoming = false) {
  return {
    label: `${incoming ? '平台 → Agent' : 'Agent → 平台'} · ${type}`,
    schema,
    value: {
      type,
      requestId: type === 'register_response' ? 'msg_02' : 'msg_01',
      timestamp,
      data,
    },
  };
}
function event(
  id: string,
  title: string,
  description: string,
  ...blocks: ReturnType<typeof frame>[]
) {
  const first = blocks[0];
  if (!first) throw new Error(`事件 ${id} 缺少报文示例`);
  return {
    id: `event-${id}`,
    title,
    description,
    method: 'WS',
    path: first.value.type,
    blocks,
  };
}
export const events = [
  event(
    'register',
    '注册与鉴权',
    '连接建立后首先发送 register。仅在 success 为 true 后保存 agentId 并开始心跳。注册响应使用独立的 requestId。收到 Invalid token or agent disabled 时核对凭据与授权，重复注册会返回 Already registered。',
    frame('register', 'RegisterRequest', {
      token: '<BUILD_TOKEN>',
      name: 'builder-01',
      ...identity,
      ...resources,
      maxConcurrentTasks: 2,
      tags: { pool: 'ci' },
    }),
    frame(
      'register_response',
      'RegisterResponse',
      { success: true, agentId, message: 'Registration successful' },
      true,
    ),
    {
      ...frame(
        'register_response',
        'RegisterResponse',
        { success: false, message: 'Invalid token or agent disabled' },
        true,
      ),
      label: '平台 → Agent · 注册失败',
    },
  ),
  event(
    'heartbeat',
    '心跳与资源上报',
    '建议每 30 秒发送一次。使用注册返回的 agentId，按实际负载发送 idle 或 busy。响应沿用本次 requestId。应用心跳和 WebSocket Pong 分别处理。',
    frame('heartbeat', 'HeartbeatRequest', {
      agentId,
      status: 'idle',
      currentTasks: 0,
      ...resources,
      systemInfo: {
        cpuUsage: 1,
        cpuUsagePercent: 25,
        memoryUsage: 2_147_483_648,
        memoryUsagePercent: 25,
        diskUsage: 10_737_418_240,
        diskUsagePercent: 10,
        diskList: [
          {
            path: '/',
            total: 107_374_182_400,
            used: 10_737_418_240,
            free: 96_636_764_160,
            usedPercent: 10,
          },
        ],
      },
    }),
    frame('heartbeat_response', 'HeartbeatResponse', { success: true }, true),
  ),
  event(
    'task-dispatch',
    '接收任务',
    '以 taskId 关联整个执行周期。根据 taskType 读取同名 Config 字段，忽略其余配置。下方示例依次展示变更检测、Shell 构建、Docker 构建和代码发布。仓库与存储凭据必须脱敏。',
    ...Object.entries({
      codeChangeCheck: { ...project, logCommandId: 3, isMonorepo: false },
      shellBuild: {
        ...project,
        version: '1.4.2',
        artifactName: 'web.zip',
        installDependency: true,
        buildScript: 'npm run build',
        uploadScript: '',
        isMonorepo: false,
      },
      dockerBuild: {
        businessLineId: 7,
        branch: 'main',
        version: '1.4.2',
        projectDefine: {
          projectName,
          projectUrl,
          dockerfilePath: 'Dockerfile',
          dockerImageName: 'shop/web',
          bussinesssLineCode: 'shop',
        },
      },
      release: {
        ...project,
        projectId: 'project_web',
        releaseId: 'release_1',
        gitUserName: 'CI',
        gitUserEmail: 'ci@example.org',
      },
    }).map(([kind, config], i) => ({
      ...frame(
        'task_dispatch',
        'TaskDispatchRequest',
        {
          taskId: `task_${42 + i}`,
          taskType: kind,
          [`${kind}Config`]: config,
        },
        true,
      ),
      label: `平台 → Agent · ${kind}`,
    })),
  ),
  event(
    'task-update',
    '上报进度',
    '可选事件。平台仅记录收到进度，不会据此结束任务。任务结束后仍须发送 task_complete。',
    frame('task_update', 'TaskUpdateRequest', {
      taskId,
      status: 'building',
      progress: 40,
      message: '正在检查变更',
    }),
  ),
  event(
    'log-push',
    '推送日志',
    '从任务配置复制 businessLineId，为 0 时日志会被丢弃。logCommandId 为 0 时按任务类型路由，1 表示打包，3 表示预检查。每条日志携带项目名和毫秒时间戳。',
    frame('log_push', 'LogPushRequest', {
      taskId,
      taskType,
      businessLineId: 7,
      logCommandId: 3,
      logs: [
        { timestamp, level: 'info', projectName, message: '检测到代码变更' },
      ],
    }),
  ),
  event(
    'task-complete',
    '提交任务结果',
    '每个任务发送一次终态。变更检测中，success 表示需要构建，skipped 表示无变更，failed 表示检测失败。失败原因通过 log_push 发送。注意 gitCommits[].timestamp 使用秒。',
    frame('task_complete', 'TaskCompleteRequest', {
      taskId,
      status: 'success',
      result: {
        duration: 1200,
        successCount: 1,
        failCount: 0,
        newTag: '',
        gitCommits: [
          {
            hash: 'a1b2c3d',
            author: 'CI',
            message: '修复导航',
            timestamp: 1_780_000_000,
          },
        ],
      },
    }),
  ),
  event(
    'task-cancel',
    '取消任务',
    '按 taskId 停止匹配的执行上下文，释放资源。协议未定义单独的取消确认事件或 cancelled 终态。',
    frame(
      'task_cancel',
      'TaskCancelRequest',
      { taskId, reason: '用户取消' },
      true,
    ),
  ),
  event(
    'upgrade',
    '升级通知',
    '平台通知指定节点升级。第三方客户端应按自己的版本策略处理，避免在任务执行期间中断进程。请勿直接执行未经验证的远程脚本。',
    frame(
      'upgrade_command',
      'Upgrade',
      { agentId, action: 'upgrade', script: 'https://example.org/upgrade.sh' },
      true,
    ),
  ),
];
