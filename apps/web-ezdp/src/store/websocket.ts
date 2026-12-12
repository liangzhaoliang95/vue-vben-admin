/**
 * WebSocket 全局管理器 Store
 * 管理全局 WebSocket 连接，所有业务共用一个连接
 */

import { ref, shallowRef } from 'vue';

import { useAppConfig } from '@vben/hooks';
import { useAccessStore } from '@vben/stores';

import { defineStore } from 'pinia';

const getApiURL = () => {
  const { apiURL } = useAppConfig(import.meta.env, import.meta.env.PROD);
  return apiURL;
};

export interface WebSocketMessage {
  commandType: string;
  commandId: number;
  data: any;
}

export type WebSocketMessageHandler = (message: WebSocketMessage) => void;

interface Subscription {
  handlers: Set<WebSocketMessageHandler>;
}

interface LogCache {
  messages: WebSocketMessage[];
  nextIndex: number;
}

const maxCachedLogs = 10_000;

interface WebSocketConnection {
  ws: WebSocket;
  connectionTimeoutTimer: number;
  reconnectTimer: null | number;
  heartbeatTimer: null | number;
  heartbeatTimeoutTimer: null | number; // 心跳超时检测定时器
  reconnectAttempts: number;
  isConnected: boolean;
  keepAliveTimer: null | number; // 保持连接定时器（当没有订阅者时延迟断开）
  connectingPromise: null | Promise<void>; // 正在连接中的 Promise
}

export const useWebSocketStore = defineStore('websocket', () => {
  // 全局唯一连接
  const connection = shallowRef<null | WebSocketConnection>(null);

  // 连接状态（独立的响应式状态，用于触发 UI 更新）
  const connectionStatus = ref(false);

  // 重连状态（独立的响应式状态，用于触发 UI 更新）
  const reconnectingStatus = ref(false);

  // 重连次数（独立的响应式状态，用于触发 UI 更新）
  const reconnectCount = ref(0);

  // 订阅者：key 为订阅者 ID
  const subscriptions = new Map<string, Subscription>();

  // 全局初始化标记，防止重复初始化
  let isGlobalInitialized = false;

  // 当前订阅的业务线ID
  const currentBusinessLineId = ref<null | number>(null);

  // 当前订阅的日志类型信息
  const subscribedLogTypes = ref<{
    build: boolean; // 是否订阅构建日志
    deploy: boolean; // 是否订阅发布日志
    release: boolean; // 是否订阅Release日志
  }>({
    build: false,
    deploy: false,
    release: false,
  });

  // 全局日志查看器控制
  const showGlobalLogViewer = ref(false);
  const globalLogViewerTaskType = ref<1 | 2 | 3 | undefined>(undefined); // 1=构建, 2=部署, 3=预检查, undefined=全部
  const globalLogViewerSubscriptionId = ref<string>('');
  const globalLogViewerTitle = ref<string>('');

  // 日志缓存（按业务线ID存储）
  const logCaches = new Map<number, LogCache>();

  // 重连配置
  const initialReconnectDelay = 3000; // 初始重连延迟 3秒
  const maxReconnectDelay = 30_000; // 最大重连延迟 30秒
  const reconnectDelayMultiplier = 2; // 重连延迟倍数
  const connectionTimeout = 10_000;
  const heartbeatInterval = 10_000; // 心跳间隔 10秒
  const heartbeatTimeout = 60_000; // 心跳超时时间 60秒
  const keepAliveDelay = 5 * 60 * 1000; // 5分钟，没有订阅者时保持连接的时间

  /**
   * 构建 WebSocket URL（只需要 token）
   */
  function buildWebSocketURL(): string {
    const accessStore = useAccessStore();
    const token = accessStore.accessToken || '';
    if (!token) {
      throw new Error('未获取到 token');
    }

    const apiURL = getApiURL();

    // 将 http/https URL 转换为 ws/wss URL
    let wsURL: string;
    if (apiURL.startsWith('http://')) {
      wsURL = apiURL.replace('http://', 'ws://');
    } else if (apiURL.startsWith('https://')) {
      wsURL = apiURL.replace('https://', 'wss://');
    } else {
      // 相对路径，使用当前页面的协议和 host
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const host = window.location.host;
      const path = apiURL.startsWith('/') ? apiURL : `/${apiURL}`;
      wsURL = `${protocol}//${host}${path}`;
    }

    // 确保路径不以 / 结尾
    if (wsURL.endsWith('/')) {
      wsURL = wsURL.slice(0, -1);
    }

    return `${wsURL}/ws?token=${encodeURIComponent(token)}`;
  }

  /**
   * 发送心跳
   */
  function sendHeartbeat(conn: WebSocketConnection) {
    if (conn.ws && conn.ws.readyState === WebSocket.OPEN) {
      const heartbeat: [string, number, any] = [
        'hearbeat',
        0,
        { time: Date.now() },
      ];
      const heartbeatStr = JSON.stringify(heartbeat);
      // console.warn(`[WebSocket] 发送心跳: ${heartbeatStr}`);
      conn.ws.send(heartbeatStr);

      // 启动心跳超时检测
      if (conn.heartbeatTimeoutTimer === null) {
        startHeartbeatTimeout(conn);
      }
    } else {
      console.warn(
        `[WebSocket] 无法发送心跳，连接状态: readyState=${conn.ws?.readyState}`,
      );
      // 连接异常，触发重连
      handleConnectionError(conn);
    }
  }

  /**
   * 启动心跳超时检测
   */
  function startHeartbeatTimeout(conn: WebSocketConnection) {
    // 设置新的超时定时器
    conn.heartbeatTimeoutTimer = window.setTimeout(() => {
      console.warn(
        `[WebSocket] 心跳超时 (${heartbeatTimeout}ms)，主动断开连接并重连`,
      );
      // 心跳超时，主动关闭连接触发重连
      handleConnectionError(conn);
    }, heartbeatTimeout);
  }

  /**
   * 停止心跳超时检测
   */
  function stopHeartbeatTimeout(conn: WebSocketConnection) {
    if (conn.heartbeatTimeoutTimer) {
      clearTimeout(conn.heartbeatTimeoutTimer);
      conn.heartbeatTimeoutTimer = null;
    }
  }

  /**
   * 处理连接错误（主动触发重连）
   */
  function handleConnectionError(conn: WebSocketConnection) {
    // 标记为未连接
    conn.isConnected = false;
    connectionStatus.value = false;

    // 停止心跳
    stopHeartbeat(conn);
    // 如果 WebSocket 还在连接状态，关闭它
    if (conn.ws && conn.ws.readyState !== WebSocket.CLOSED) {
      try {
        conn.ws.close();
      } catch (error) {
        console.error('[WebSocket] 关闭连接失败:', error);
      }
    }

    // 触发重连
    attemptReconnect(conn);
  }

  /**
   * 开始心跳
   */
  function startHeartbeat(conn: WebSocketConnection) {
    stopHeartbeat(conn);
    conn.heartbeatTimer = window.setInterval(() => {
      sendHeartbeat(conn);
    }, heartbeatInterval);
    sendHeartbeat(conn);
  }

  /**
   * 停止心跳
   */
  function stopHeartbeat(conn: WebSocketConnection) {
    if (conn.heartbeatTimer) {
      clearInterval(conn.heartbeatTimer);
      conn.heartbeatTimer = null;
    }
    stopHeartbeatTimeout(conn);
  }

  /**
   * 缓存日志消息
   */
  function cacheLogMessage(
    businessLineId: null | number,
    message: WebSocketMessage,
  ) {
    if (businessLineId === null) return;

    let cache = logCaches.get(businessLineId);
    if (!cache) {
      cache = { messages: [], nextIndex: 0 };
      logCaches.set(businessLineId, cache);
    }

    // 缓存满后直接覆盖最旧消息，避免为每条新日志移动整个数组。
    cache.messages[cache.nextIndex] = message;
    cache.nextIndex = (cache.nextIndex + 1) % maxCachedLogs;
  }

  /**
   * 获取缓存的日志
   */
  function getCachedLogs(businessLineId: null | number): WebSocketMessage[] {
    if (businessLineId === null) return [];
    const cache = logCaches.get(businessLineId);
    if (!cache) return [];

    const { messages, nextIndex } = cache;
    if (messages.length < maxCachedLogs) return [...messages];
    return [...messages.slice(nextIndex), ...messages.slice(0, nextIndex)];
  }

  /**
   * 清除指定业务线的日志缓存
   */
  function clearLogCache(businessLineId: null | number) {
    if (businessLineId !== null) logCaches.delete(businessLineId);
  }

  /**
   * 处理消息
   */
  function handleMessage(conn: WebSocketConnection, event: MessageEvent) {
    try {
      const message = JSON.parse(event.data) as [string, number, any];
      const wsMessage: WebSocketMessage = {
        commandType: message[0],
        commandId: message[1],
        data: message[2],
      };

      // console.warn(`[WebSocket] 收到消息:`, wsMessage);

      // 处理心跳响应
      if (wsMessage.commandType === 'hearbeat' && wsMessage.commandId === 1) {
        // console.warn(`[WebSocket] 收到心跳响应:`, wsMessage.data);
        // 收到心跳响应，取消超时检测
        stopHeartbeatTimeout(conn);
        return;
      }

      if (
        wsMessage.commandType === 'log' ||
        wsMessage.commandType === 'system'
      ) {
        cacheLogMessage(currentBusinessLineId.value, wsMessage);
      }

      // 通知所有订阅者
      for (const { handlers } of subscriptions.values()) {
        for (const handler of handlers) {
          try {
            handler(wsMessage);
          } catch (error) {
            console.error('WebSocket 消息处理失败:', error);
          }
        }
      }
    } catch (error) {
      console.error('解析 WebSocket 消息失败:', error);
    }
  }

  function hasSubscribers() {
    return subscriptions.size > 0 || currentBusinessLineId.value !== null;
  }

  /**
   * 有订阅时按指数退避重连。
   */
  function attemptReconnect(conn: WebSocketConnection) {
    if (
      connection.value !== conn ||
      conn.connectingPromise ||
      conn.reconnectTimer
    )
      return;
    if (!hasSubscribers()) {
      reconnectingStatus.value = false;
      return;
    }

    conn.reconnectAttempts++;
    reconnectCount.value = conn.reconnectAttempts;
    reconnectingStatus.value = true;

    const delay = Math.min(
      initialReconnectDelay *
        reconnectDelayMultiplier ** (conn.reconnectAttempts - 1),
      maxReconnectDelay,
    );

    conn.reconnectTimer = window.setTimeout(() => {
      conn.reconnectTimer = null;
      if (connection.value !== conn || !hasSubscribers()) return;

      connect().catch((error) => {
        console.error('[WebSocket] 重连失败:', error);
        attemptReconnect(conn);
      });
    }, delay);
  }

  function stopReconnect(conn: WebSocketConnection) {
    if (conn.reconnectTimer) {
      clearTimeout(conn.reconnectTimer);
      conn.reconnectTimer = null;
    }
  }

  async function connect(): Promise<void> {
    const previousConn = connection.value;
    if (
      previousConn?.isConnected &&
      previousConn.ws.readyState === WebSocket.OPEN
    )
      return;
    if (previousConn?.connectingPromise) return previousConn.connectingPromise;

    const ws = new WebSocket(buildWebSocketURL());
    let resolveConnection: () => void;
    let rejectConnection: (error: unknown) => void;
    const connectingPromise = new Promise<void>((resolve, reject) => {
      resolveConnection = resolve;
      rejectConnection = reject;
    });

    const connectionTimeoutTimer = window.setTimeout(() => {
      rejectConnection(new Error('WebSocket 连接超时'));
      ws.close();
    }, connectionTimeout);
    const conn: WebSocketConnection = {
      ws,
      connectionTimeoutTimer,
      reconnectTimer: null,
      heartbeatTimer: null,
      heartbeatTimeoutTimer: null,
      reconnectAttempts: previousConn?.reconnectAttempts ?? 0,
      isConnected: false,
      keepAliveTimer: null,
      connectingPromise,
    };
    connection.value = conn;

    if (previousConn) {
      clearTimeout(previousConn.connectionTimeoutTimer);
      stopHeartbeat(previousConn);
      stopKeepAlive(previousConn);
      stopReconnect(previousConn);
      previousConn.ws.close();
    }

    ws.addEventListener('open', () => {
      clearTimeout(connectionTimeoutTimer);
      if (connection.value !== conn) return;

      conn.isConnected = true;
      conn.connectingPromise = null;
      conn.reconnectAttempts = 0;
      connectionStatus.value = true;
      reconnectingStatus.value = false;
      reconnectCount.value = 0;
      startHeartbeat(conn);

      const businessLineId = currentBusinessLineId.value;
      if (businessLineId !== null) {
        send(['subscribe', 0, { businessLineId }]);
      }

      resolveConnection();
    });

    ws.addEventListener('message', (event) => {
      if (connection.value === conn) handleMessage(conn, event);
    });

    ws.addEventListener('close', () => {
      clearTimeout(connectionTimeoutTimer);
      conn.connectingPromise = null;
      rejectConnection(new Error('WebSocket 连接已关闭'));
      if (connection.value !== conn) return;

      conn.isConnected = false;
      connectionStatus.value = false;
      stopHeartbeat(conn);
      stopKeepAlive(conn);

      if (hasSubscribers()) {
        attemptReconnect(conn);
      } else {
        disconnect();
      }
    });

    return connectingPromise;
  }

  /**
   * 停止保持连接定时器
   */
  function stopKeepAlive(conn: WebSocketConnection) {
    if (conn.keepAliveTimer) {
      clearTimeout(conn.keepAliveTimer);
      conn.keepAliveTimer = null;
    }
  }

  /**
   * 最后一个订阅移除后延迟断开。
   */
  function startKeepAlive(conn: WebSocketConnection) {
    stopKeepAlive(conn);
    stopReconnect(conn);
    reconnectingStatus.value = false;
    conn.keepAliveTimer = window.setTimeout(() => {
      if (connection.value === conn && !hasSubscribers()) disconnect();
    }, keepAliveDelay);
  }

  function disconnect() {
    const conn = connection.value;
    connection.value = null;
    connectionStatus.value = false;
    reconnectingStatus.value = false;
    reconnectCount.value = 0;
    if (!conn) return;

    clearTimeout(conn.connectionTimeoutTimer);
    stopHeartbeat(conn);
    stopKeepAlive(conn);
    stopReconnect(conn);
    conn.ws.close();
  }

  async function subscribe(
    subscriptionId: string,
    handler: WebSocketMessageHandler,
  ): Promise<() => void> {
    let subscription = subscriptions.get(subscriptionId);
    if (!subscription) {
      subscription = { handlers: new Set() };
      subscriptions.set(subscriptionId, subscription);
    }
    subscription.handlers.add(handler);

    const dispose = () => {
      if (subscriptions.get(subscriptionId) === subscription) {
        unsubscribe(subscriptionId, handler);
      }
    };

    try {
      await connect();
      const conn = connection.value;
      if (conn && hasSubscribers()) stopKeepAlive(conn);
      return dispose;
    } catch (error) {
      dispose();
      throw error;
    }
  }

  function unsubscribe(
    subscriptionId: string,
    handler?: WebSocketMessageHandler,
  ) {
    const subscription = subscriptions.get(subscriptionId);
    if (!subscription) return;

    if (handler) {
      subscription.handlers.delete(handler);
      if (subscription.handlers.size > 0) return;
    }

    subscriptions.delete(subscriptionId);
    const conn = connection.value;
    if (conn && !hasSubscribers()) startKeepAlive(conn);
  }

  /**
   * 检查连接状态（返回响应式状态）
   */
  function isConnected(): boolean {
    // 先检查实际连接状态
    const conn = connection.value;
    const actualStatus =
      conn?.isConnected === true && conn.ws?.readyState === WebSocket.OPEN;

    // 如果状态不一致，更新响应式状态
    if (connectionStatus.value !== actualStatus) {
      connectionStatus.value = actualStatus;
    }

    return connectionStatus.value;
  }

  /**
   * 登出时停止连接并释放当前会话的数据。
   */
  function disconnectAll() {
    disconnect();
    subscriptions.clear();
    logCaches.clear();
    currentBusinessLineId.value = null;
    subscribedLogTypes.value = { build: false, deploy: false, release: false };
    closeGlobalLogViewer();
    isGlobalInitialized = false;
  }

  function initGlobalWebSocket() {
    if (isGlobalInitialized || !useAccessStore().accessToken) return;

    isGlobalInitialized = true;
    connect().catch((error) => {
      console.error('全局 WebSocket 连接失败:', error);
    });
  }

  /**
   * 发送消息到WebSocket
   * @param message 消息数组 [commandType, commandId, data]
   */
  function send(message: any[]) {
    const conn = connection.value;
    if (!conn || !conn.ws || conn.ws.readyState !== WebSocket.OPEN) {
      console.warn('WebSocket 未连接，无法发送消息');
      return;
    }

    try {
      const messageStr = JSON.stringify(message);
      conn.ws.send(messageStr);
      // console.warn('发送WebSocket消息:', message);
    } catch (error) {
      console.error('发送WebSocket消息失败:', error);
    }
  }

  /**
   * 检查用户是否有指定菜单权限
   */
  function hasMenuPermission(menuPath: string): boolean {
    const accessStore = useAccessStore();
    const menus = accessStore.accessMenus;

    function findMenuByPath(menus: any[], targetPath: string): boolean {
      for (const menu of menus) {
        if (menu.path === targetPath) {
          return true;
        }
        if (
          menu.children &&
          menu.children.length > 0 &&
          findMenuByPath(menu.children, targetPath)
        ) {
          return true;
        }
      }
      return false;
    }

    return findMenuByPath(menus, menuPath);
  }

  /**
   * 订阅业务线日志（一个连接只能订阅一个业务线）
   * 切换业务线时会自动取消旧订阅
   * 根据菜单权限订阅对应的日志类型
   */
  async function subscribeBusinessLine(businessLineId: number) {
    const previousBusinessLineId = currentBusinessLineId.value;
    if (previousBusinessLineId === businessLineId) return connect();

    // 日志帧没有业务线 ID，换连接才能隔离旧业务线已排队的历史日志。
    if (previousBusinessLineId !== null && isConnected()) disconnect();

    // 检查菜单权限，确定订阅哪些日志类型
    const hasBuildPermission = hasMenuPermission(
      '/package-deploy-management/project-package',
    );
    const hasDeployPermission = hasMenuPermission(
      '/package-deploy-management/project-deploy',
    );
    const hasReleasePermission = hasMenuPermission(
      '/project-management/project-release',
    );

    // 更新订阅的日志类型信息
    subscribedLogTypes.value = {
      build: hasBuildPermission,
      deploy: hasDeployPermission,
      release: hasReleasePermission,
    };

    // 构建订阅日志信息消息
    const logTypesText: string[] = [];
    if (hasBuildPermission) logTypesText.push('构建日志');
    if (hasDeployPermission) logTypesText.push('发布日志');
    if (hasReleasePermission) logTypesText.push('项目Release日志');

    const subscriptionInfo: WebSocketMessage = {
      commandType: 'system',
      commandId: 0,
      data: {
        message:
          logTypesText.length > 0
            ? `✓ 已订阅：${logTypesText.join('、')}`
            : '⚠ 无可订阅的日志类型（缺少菜单权限）',
        timestamp: Date.now(),
      },
    };

    // 添加订阅信息到日志缓存
    cacheLogMessage(businessLineId, subscriptionInfo);

    console.warn(
      `[WebSocket] 订阅业务线 ${businessLineId}，日志类型：${logTypesText.join('、') || '无'}`,
    );

    currentBusinessLineId.value = businessLineId;

    if (showGlobalLogViewer.value) {
      globalLogViewerSubscriptionId.value = String(businessLineId);
    }

    const conn = connection.value;
    if (conn?.isConnected && conn.ws.readyState === WebSocket.OPEN) {
      send(['subscribe', 0, { businessLineId }]);
      stopKeepAlive(conn);
    } else {
      await connect();
    }
  }

  function unsubscribeBusinessLine() {
    const businessLineId = currentBusinessLineId.value;
    if (businessLineId === null) return;

    const conn = connection.value;
    if (conn?.ws.readyState === WebSocket.OPEN) {
      send(['unsubscribe', 0, { businessLineId }]);
    }
    currentBusinessLineId.value = null;
    if (conn && !hasSubscribers()) startKeepAlive(conn);
  }

  /**
   * 打开全局日志查看器
   * @param taskType 任务类型：1=构建, 2=部署, 3=预检查, undefined=全部
   */
  function openGlobalLogViewer(taskType?: 1 | 2 | 3) {
    // 设置任务类型
    globalLogViewerTaskType.value = taskType;

    // 设置订阅ID为当前业务线ID
    // 即使 currentBusinessLineId 为 null，也设置一个默认值，避免弹框显示但组件不渲染
    // 如果当前没有业务线ID，使用特殊值 "pending" 表示等待状态，LogViewer 组件会显示"等待数据"提示
    globalLogViewerSubscriptionId.value =
      currentBusinessLineId.value === null
        ? 'pending'
        : String(currentBusinessLineId.value);

    // 根据任务类型设置标题
    switch (taskType) {
      case 1: {
        globalLogViewerTitle.value = '构建日志';

        break;
      }
      case 2: {
        globalLogViewerTitle.value = '部署日志';

        break;
      }
      case 3: {
        globalLogViewerTitle.value = '预检查日志';

        break;
      }
      default: {
        globalLogViewerTitle.value = '实时日志';
      }
    }

    // 显示日志查看器
    showGlobalLogViewer.value = true;
  }

  /**
   * 关闭全局日志查看器
   */
  function closeGlobalLogViewer() {
    showGlobalLogViewer.value = false;
  }

  return {
    subscribe,
    unsubscribe,
    connect,
    disconnect,
    disconnectAll,
    isConnected,
    initGlobalWebSocket,
    send,
    subscribeBusinessLine,
    unsubscribeBusinessLine,
    currentBusinessLineId, // 暴露当前订阅的业务线ID
    connectionStatus, // 暴露连接状态，供组件直接使用
    reconnectingStatus, // 暴露重连状态，供组件直接使用
    reconnectCount, // 暴露重连次数，供组件直接使用
    getCachedLogs, // 获取缓存的日志
    clearLogCache, // 清除日志缓存
    subscribedLogTypes, // 暴露订阅的日志类型信息
    showGlobalLogViewer, // 全局日志查看器显示状态
    globalLogViewerTaskType, // 全局日志查看器任务类型
    globalLogViewerSubscriptionId, // 全局日志查看器订阅ID
    globalLogViewerTitle, // 全局日志查看器标题
    openGlobalLogViewer, // 打开全局日志查看器
    closeGlobalLogViewer, // 关闭全局日志查看器
  };
});
