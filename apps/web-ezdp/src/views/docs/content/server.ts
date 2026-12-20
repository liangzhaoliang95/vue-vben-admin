function packet(
  code: string,
  schema: string,
  value: null | object,
  direction = '平台 → Agent',
) {
  return { label: `${code} · ${direction}`, schema, value, code };
}
const send = 'Agent → 平台';
const both = '双向';
const sessionId = 'session_1';
const transferId = 'file_1';
const proxyId = 'proxy_1';
const connId = 'conn_1';
const tunnelId = 'tunnel_1';
const remoteAddr = 'localhost:8080';
const data = 'YWJj';
const requestId = 'req_1';
const path = '/srv/export';
const remotePath = `${path}/demo.txt`;
function tcp(
  id: string,
  title: string,
  description: string,
  ...blocks: ReturnType<typeof packet>[]
) {
  return {
    id: `serverAgent-${id}`,
    title,
    description,
    method: 'TCP',
    path: blocks.map((b) => b.code).join(' / '),
    blocks,
  };
}
export const packets = [
  tcp(
    'authentication',
    '注册与鉴权',
    '连接后 10 秒内发送 0x01。为每台主机生成并持久化唯一的 serverId，重连时复用。相同 ID 的新连接会替换旧连接。收到 0x02 后进入在线状态，0xFF 表示错误，鉴权失败时核对环境 Token。',
    packet(
      '0x01',
      'RegisterData',
      {
        serverId: '2d5ff726-449f-4b90-9ed2-0a22293b4976',
        serverName: 'web-01',
        token: '<ENV_TOKEN>',
        hostname: 'web-01',
        os: 'linux',
        osVersion: 'Ubuntu 22.04',
        arch: 'amd64',
        version: '1.0.0',
        fileEdit: true,
        cpuModel: 'x86_64',
        memTotal: 8_589_934_592,
        privateIps: ['10.0.0.8'],
      },
      send,
    ),
    packet('0x02', '', null),
    packet('0xFF', 'ErrorData', {
      code: 'AUTH_FAILED',
      message: '环境凭据无效',
    }),
  ),
  tcp(
    'heartbeat',
    '连接心跳',
    '每 30 秒发送 0x03。平台返回 0x04。两帧都只有长度和类型，以下示例是完整十六进制帧。连接断开后重新建立 TCP 连接并注册。',
    packet('0x03', '', null, send),
    packet('0x04', '', null),
  ),
  tcp(
    'stats',
    '上报主机指标',
    '建议每 30 秒独立上报一次。容量与流量采用字节，百分比为 0 至 100。指标上报不代替连接心跳。',
    packet(
      '0x10',
      'StatsReport',
      {
        timestamp: 1_780_000_000_000,
        cpu: { usagePercent: 25, coreCount: 4 },
        memory: {
          total: 8_000_000_000,
          used: 2_000_000_000,
          free: 6_000_000_000,
          usedPercent: 25,
        },
        disk: [
          {
            path: '/',
            total: 10_000_000_000,
            used: 3_000_000_000,
            free: 7_000_000_000,
            usedPercent: 30,
          },
        ],
        network: {
          bytesSent: 1200,
          bytesRecv: 4800,
          packetsSent: 12,
          packetsRecv: 30,
        },
        loadAvg: { load1: 0.2, load5: 0.3, load15: 0.5 },
        uptime: 3600,
        processCount: 92,
      },
      send,
    ),
  ),
  tcp(
    'command',
    '命令与结果',
    '使用 commandId 关联指令与结果。仅接受本机授权范围内的操作。timeout 为秒，开始和结束时间为 Unix 秒，duration 为毫秒。',
    packet('0x06', 'CommandData', {
      commandId: 'cmd_1',
      command: 'date',
      args: ['-u'],
      timeout: 10,
      workDir: '/tmp',
    }),
    packet(
      '0x07',
      'CommandResult',
      {
        commandId: 'cmd_1',
        exitCode: 0,
        stdout: 'Thu May 28 20:26:40 UTC 2026',
        stderr: '',
        error: '',
        startTime: 1_780_000_000,
        finishTime: 1_780_000_000,
        duration: 12,
      },
      send,
    ),
  ),
  tcp(
    'terminal',
    '终端会话',
    '通过 sessionId 隔离会话。rows 和 cols 的单位为字符，终端输入和输出按字节编码为 Base64。关闭时释放对应会话。',
    packet('0x0B', 'PTYCreateData', {
      sessionId,
      rows: 24,
      cols: 80,
      shell: '/bin/sh',
    }),
    packet('0x0C', 'PTYData', { sessionId, data }, both),
    packet('0x0D', 'PTYResizeData', { sessionId, rows: 40, cols: 120 }),
    packet('0x0E', 'PTYCloseData', { sessionId, reason: 'closed' }, both),
  ),
  tcp(
    'upload',
    '上传到主机',
    '平台发起请求，主机准备完成后返回 0x13，message 为 ready。按 offset 接收数据，最后一块写入完成后再返回 0x13，message 为 done。失败时 status 为 error。注册时声明 fileEdit 的主机支持在线编辑。保存请求的 revision 是预览时原始文件的 SHA-256 十六进制摘要。主机在替换前校验摘要，冲突时保留原文件。',
    packet('0x11', 'FileUploadRequest', {
      transferId,
      remotePath,
      fileSize: 3,
      permissions: '0644',
    }),
    packet(
      '0x13',
      'FileUploadAck',
      { transferId, status: 'ok', message: 'ready', bytesRecv: 0 },
      send,
    ),
    packet('0x12', 'FileUploadData', {
      transferId,
      offset: 0,
      data,
      isLast: true,
    }),
  ),
  tcp(
    'download',
    '从主机下载',
    '主机按 transferId 回传数据，首块包含总字节数，末块设置 isLast。读取失败时通过 error 返回原因。preview 为 true 表示在线预览，只读取 8 MB 以内的普通文件。UTF-8 文本编辑上限为 2 MB。',
    packet('0x14', 'FileDownloadRequest', { transferId, remotePath }),
    packet(
      '0x15',
      'FileDownloadData',
      { transferId, fileSize: 3, offset: 0, data, isLast: true },
      send,
    ),
    packet('0x16', 'FileDownloadAck', { transferId, status: 'ok' }),
  ),
  tcp(
    'directory',
    '目录与文件操作',
    '每次操作分配独立的 requestId，响应原样带回。仅允许访问明确授权的路径，删除前检查 recursive。',
    packet('0x17', 'DirListRequest', { requestId, path }),
    packet(
      '0x18',
      'DirListResult',
      {
        requestId,
        path,
        entries: [
          {
            name: 'demo.txt',
            path: remotePath,
            isDir: false,
            size: 3,
            modTime: 1_780_000_000_000,
            mode: '-rw-r--r--',
          },
        ],
      },
      send,
    ),
    packet('0x19', 'FileDeleteRequest', {
      requestId: 'req_2',
      path: remotePath,
      recursive: false,
    }),
    packet(
      '0x1A',
      'FileDeleteAck',
      { requestId: 'req_2', success: true },
      send,
    ),
    packet('0x1B', 'MkdirRequest', {
      requestId: 'req_3',
      path: `${path}/archive`,
    }),
    packet('0x1C', 'MkdirAck', { requestId: 'req_3', success: true }, send),
  ),
  tcp(
    'tunnel',
    '隧道消息',
    '使用 tunnelId 关联同一条隧道。数据字段使用 Base64，关闭时释放对应连接。',
    packet('0x08', 'NewTunnelData', { tunnelId, remoteAddr }),
    packet('0x09', 'TunnelData', { tunnelId, data }, both),
    packet('0x0A', 'CloseTunnelData', { tunnelId, reason: 'closed' }, both),
  ),
  tcp(
    'proxy',
    '端口代理消息',
    'proxyId 标识代理，connId 区分并发连接。关闭帧省略 connId 表示关闭整个代理。只允许访问授权目标。',
    packet('0x20', 'ProxyCreateData', { proxyId, remoteAddr }),
    packet('0x21', 'ProxyCreateAck', { proxyId, success: true }, send),
    packet('0x24', 'ProxyConnOpenData', { proxyId, connId }),
    packet(
      '0x25',
      'ProxyConnOpenAck',
      { proxyId, connId, success: true },
      send,
    ),
    packet('0x22', 'ProxyData', { proxyId, connId, data }, both),
    packet(
      '0x23',
      'ProxyCloseData',
      { proxyId, connId, reason: 'closed' },
      both,
    ),
  ),
];
