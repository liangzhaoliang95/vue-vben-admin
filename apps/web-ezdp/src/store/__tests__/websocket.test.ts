// @vitest-environment node

import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useWebSocketStore } from '../websocket';

vi.mock('@vben/hooks', () => ({
  useAppConfig: () => ({ apiURL: '/server/ezdp' }),
}));

vi.mock('@vben/stores', () => ({
  useAccessStore: () => ({ accessToken: 'test-token', accessMenus: [] }),
}));

class MockWebSocket extends EventTarget {
  static readonly CLOSED = 3;
  static readonly CONNECTING = 0;
  static instances: MockWebSocket[] = [];
  static readonly OPEN = 1;

  readyState = MockWebSocket.CONNECTING;
  sent: unknown[][] = [];

  constructor() {
    super();
    MockWebSocket.instances.push(this);
  }

  close() {
    this.readyState = MockWebSocket.CLOSED;
    // 关闭事件可晚于下一次连接。
  }

  finishClose() {
    this.close();
    this.dispatchEvent(new Event('close'));
  }

  open() {
    this.readyState = MockWebSocket.OPEN;
    this.dispatchEvent(new Event('open'));
  }

  receive(message: unknown[]) {
    this.dispatchEvent(
      new MessageEvent('message', { data: JSON.stringify(message) }),
    );
  }

  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
}

function latestSocket() {
  const socket = MockWebSocket.instances.at(-1);
  if (!socket) throw new Error('WebSocket was not created');
  return socket;
}

describe('websocket store', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('WebSocket', MockWebSocket);
    vi.stubGlobal('window', {
      location: { host: 'localhost', protocol: 'http:' },
      setInterval,
      setTimeout,
    });
    MockWebSocket.instances = [];
    setActivePinia(createPinia());
  });

  afterEach(() => {
    useWebSocketStore().disconnectAll();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('retains the latest 10,000 logs in arrival order and still dispatches events', async () => {
    const store = useWebSocketStore();
    const subscription = store.subscribeBusinessLine(1);
    const socket = latestSocket();
    socket.open();
    await subscription;

    const listener = vi.fn();
    for (let index = 0; index < 25_000; index++) {
      socket.receive(['log', 1, index]);
    }
    await store.subscribe('build-event-listener', listener);
    socket.receive(['event', 1, { eventType: 'build_completed' }]);

    const logs = store.getCachedLogs(1);
    expect(logs.map((message) => message.data)).toEqual(
      Array.from({ length: 10_000 }, (_, index) => index + 15_000),
    );
    expect(listener).toHaveBeenCalledOnce();
    store.clearLogCache(1);
    expect(store.getCachedLogs(1)).toEqual([]);
  });

  it('shares the connection attempt and drops listeners removed during it', async () => {
    const store = useWebSocketStore();
    const staleListener = vi.fn();
    const activeListener = vi.fn();
    const stale = store.subscribe('build-dialog', staleListener);
    const active = store.subscribe('build-dialog', activeListener);
    store.unsubscribe('build-dialog', staleListener);

    expect(MockWebSocket.instances).toHaveLength(1);
    latestSocket().open();
    const [disposeStale] = await Promise.all([stale, active]);
    disposeStale();
    latestSocket().receive(['event', 1, {}]);
    expect(staleListener).not.toHaveBeenCalled();
    expect(activeListener).toHaveBeenCalledOnce();
  });

  it('switches business lines without receiving late messages from the old socket', async () => {
    const store = useWebSocketStore();
    const first = store.subscribeBusinessLine(1);
    const oldSocket = latestSocket();
    oldSocket.open();
    await first;
    oldSocket.receive(['log', 1, 'business line 1']);

    const second = store.subscribeBusinessLine(2);
    const currentSocket = latestSocket();
    expect(oldSocket.readyState).toBe(MockWebSocket.CLOSED);
    currentSocket.open();
    await second;
    oldSocket.receive(['log', 1, 'old history']);
    oldSocket.finishClose();
    currentSocket.receive(['log', 1, 'business line 2']);

    expect(store.connectionStatus).toBe(true);
    expect(
      store
        .getCachedLogs(1)
        .filter((message) => message.commandType === 'log')
        .map((message) => message.data),
    ).toEqual(['business line 1']);
    expect(
      store
        .getCachedLogs(2)
        .filter((message) => message.commandType === 'log')
        .map((message) => message.data),
    ).toEqual(['business line 2']);
    expect(
      currentSocket.sent.filter(([command]) => command === 'subscribe'),
    ).toEqual([['subscribe', 0, { businessLineId: 2 }]]);
    await store.subscribeBusinessLine(2);
    expect(MockWebSocket.instances).toHaveLength(2);
  });

  it('reconnects after missed heartbeats and restores the current business line', async () => {
    const store = useWebSocketStore();
    const first = store.subscribeBusinessLine(2);
    const oldSocket = latestSocket();
    oldSocket.open();
    await first;

    await vi.advanceTimersByTimeAsync(59_999);
    expect(oldSocket.readyState).toBe(MockWebSocket.OPEN);
    await vi.advanceTimersByTimeAsync(1);
    expect(oldSocket.readyState).toBe(MockWebSocket.CLOSED);
    await vi.advanceTimersByTimeAsync(3000);
    const newSocket = latestSocket();
    expect(newSocket).not.toBe(oldSocket);
    newSocket.open();
    oldSocket.finishClose();
    expect(newSocket.sent).toContainEqual([
      'subscribe',
      0,
      { businessLineId: 2 },
    ]);
    expect(store.connectionStatus).toBe(true);
  });

  it('times out a stalled connection and removes its failed subscription', async () => {
    const store = useWebSocketStore();
    const listener = vi.fn();
    const pending = store.subscribe('log-viewer', listener);
    const rejected = expect(pending).rejects.toThrow('WebSocket 连接超时');

    await vi.advanceTimersByTimeAsync(10_000);
    await rejected;
    latestSocket().finishClose();
    await vi.advanceTimersByTimeAsync(3000);
    expect(MockWebSocket.instances).toHaveLength(1);

    const connection = store.connect();
    latestSocket().open();
    await connection;
    latestSocket().receive(['log', 1, 'after reconnect']);
    expect(listener).not.toHaveBeenCalled();
  });

  it('releases logs and cancels pending reconnects on logout', async () => {
    const store = useWebSocketStore();
    const first = store.subscribeBusinessLine(1);
    const socket = latestSocket();
    socket.open();
    await first;
    socket.receive(['log', 1, 'previous session']);
    socket.finishClose();
    expect(store.reconnectingStatus).toBe(true);

    store.disconnectAll();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(MockWebSocket.instances).toHaveLength(1);
    expect(store.connectionStatus).toBe(false);
    expect(store.currentBusinessLineId).toBeNull();
    expect(store.getCachedLogs(1)).toEqual([]);
  });
});
