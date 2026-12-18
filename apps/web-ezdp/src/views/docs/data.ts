import { events } from './content/build';
import { fields } from './content/fields';
import { buildHttp, deployHttp } from './content/http';
import { packets } from './content/server';
import { showServerAgentDocs } from './visibility';

export interface Block {
  label: string;
  schema: string;
  value: null | object;
  code?: string;
}
export interface Operation {
  id: string;
  title: string;
  description: string;
  method: string;
  path: string;
  blocks: Block[];
}
function overview(id: string, title: string, description: string): Operation {
  return { id, title, description, method: '', path: '', blocks: [] };
}
const buildIntro = overview(
  'buildAgent-overview',
  '构建协议概览',
  '构建节点主动建立 WebSocket 长连接。平台分发任务，节点负责执行、推送日志并提交最终状态。仅需从外部系统触发构建时，直接调用 HTTP 接口即可。',
);
const serverIntro = overview(
  'serverAgent-overview',
  '主机协议概览',
  '受管主机主动连接平台的 TCP 监听地址。先实现注册和心跳，再按需接入主机指标、终端、文件和代理消息。',
);
const deployIntro = overview(
  'deployAgent-overview',
  '部署接口概览',
  '部署客户端通过 HTTP 查询授权环境与版本清单，自行执行部署，再按项目回传结果。所有接口使用同一个部署代理 Token。',
);
const auth = overview(
  'deployAgent-authentication',
  '部署接口鉴权',
  '向平台管理员申请已关联目标环境的部署代理 Token。每次请求均在 JSON 顶层携带 token。首次联调调用 getAgentInfo，确认业务线与目标环境。',
);
const buildAuth = overview(
  'buildAgent-authentication',
  '构建接口鉴权',
  '向平台管理员申请已启用的构建代理 Token。WebSocket 在首条注册消息的 data.token 中传入，HTTP 请求在 JSON 顶层传入 token。每次重连都需要重新注册。',
);
export const guides = [
  {
    name: 'Build Agent',
    label: '构建',
    transport: 'WebSocket',
    intro: buildIntro,
    groups: [
      { title: '开始接入', items: [buildIntro, buildAuth] },
      { title: 'WebSocket 事件', items: events },
      { title: 'HTTP 接口', items: buildHttp },
    ],
    steps: [
      ['event-register', '注册节点', 'register → register_response'],
      ['event-heartbeat', '定期上报状态', 'heartbeat → heartbeat_response'],
      ['event-task-dispatch', '接收平台任务', 'task_dispatch'],
      ['event-log-push', '执行并推送日志', 'log_push'],
      ['event-task-complete', '回传终态', 'task_complete'],
    ],
  },
  {
    visible: showServerAgentDocs,
    name: 'Server Agent',
    label: '主机',
    transport: 'TCP',
    intro: serverIntro,
    groups: [
      { title: '连接协议', items: [serverIntro, ...packets.slice(0, 3)] },
      { title: '主机操作', items: packets.slice(3, 5) },
      { title: '文件管理', items: packets.slice(5, 8) },
      { title: '网络消息', items: packets.slice(8) },
    ],
    steps: [
      ['serverAgent-authentication', '提交环境 Token', '0x01 → 0x02'],
      ['serverAgent-heartbeat', '保持连接', '0x03 → 0x04'],
      ['serverAgent-stats', '发送主机指标', '0x10'],
    ],
  },
  {
    name: 'Deploy Agent',
    label: '部署',
    transport: 'HTTP',
    intro: deployIntro,
    groups: [
      { title: '开始接入', items: [deployIntro, auth] },
      { title: '部署接口', items: deployHttp.slice(0, -1) },
      { title: '兼容接口', items: deployHttp.slice(-1) },
    ],
    steps: [
      ['deployAgent-getAgentInfo', '验证凭据与环境', 'getAgentInfo'],
      ['deployAgent-getBranches', '获取分支 ID', 'getBranches'],
      [
        'deployAgent-getVersionsByBranch',
        '选择构建版本',
        'getVersionsByBranch',
      ],
      [
        'deployAgent-getVersionDetail',
        '读取清单并在本地部署',
        'getVersionDetail',
      ],
      ['deployAgent-submitDeployResult', '提交项目结果', 'submitDeployResult'],
    ],
  },
].filter((guide) => guide.visible !== false);
export const pages = guides.flatMap((guide) =>
  guide.groups.flatMap((group) =>
    group.items.map((item: Operation) => ({ guide, group, item })),
  ),
);
export function resolveDoc(key: unknown) {
  const page = pages.find((p) => p.item.id === key) ?? pages[0];
  if (!page) throw new Error('没有可用的接入文档');
  return page;
}

export function structures(schema: string, kind?: string) {
  const result = new Map<string, (typeof fields)[string]>();
  function walk(type: string) {
    const key = type.replace(/^\[\]/, '');
    if (!fields[key] || result.has(key)) return;
    const rows = fields[key].filter(
      ([name]) =>
        key !== 'TaskDispatchRequest' ||
        !name.endsWith('Config') ||
        name === `${kind}Config`,
    );
    result.set(key, rows);
    for (const [, child] of rows) walk(child);
  }
  walk(schema);
  return [...result.entries()];
}
