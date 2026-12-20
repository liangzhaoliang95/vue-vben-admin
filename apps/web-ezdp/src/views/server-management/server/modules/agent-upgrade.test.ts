import { effectScope } from 'vue';

import { message } from 'ant-design-vue';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { ServerManagementApi } from '#/api/server-management';

import { compareVersions, useAgentUpgrades } from './agent-upgrade';

vi.mock('#/api/server-management', () => ({
  ServerManagementApi: { getServerList: vi.fn(), upgradeAgent: vi.fn() },
}));
vi.mock('#/locales', () => ({ $t: (key: string) => key }));
vi.mock('ant-design-vue', () => ({
  message: { info: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

const server = {
  serverId: 'a',
  serverName: 'web',
  version: '1.0.9',
  status: 'online',
} as ServerManagementApi.Server;
const list = vi.mocked(ServerManagementApi.getServerList);
const submit = vi.mocked(ServerManagementApi.upgradeAgent);
let scope: ReturnType<typeof effectScope>;
beforeEach(() => {
  vi.useFakeTimers();
  scope = effectScope();
  submit.mockResolvedValue({ message: '', status: 'upgrading' });
});
afterEach(() => {
  scope.stop();
  vi.useRealTimers();
  vi.resetAllMocks();
});

it('按数字比较版本，未知版本不能确认成功', () => {
  expect(compareVersions('1.0.9', 'v1.0.10')).toBeLessThan(0);
  expect(compareVersions('v1.2', '1.2.0')).toBe(0);
  expect(compareVersions('dev', '1.2.0')).toBeNaN();
  expect(compareVersions('', '1.2.0')).toBeNaN();
});

it('多台服务器共享轮询，重复点击只提交一次，离线和旧版本均不算成功', async () => {
  const refresh = vi.fn();
  const state = scope.run(() =>
    useAgentUpgrades(refresh),
  );
  if (!state) throw new Error('升级测试作用域未激活');
  const { upgrade, upgradingServers } = state;
  const updated = { ...server, version: '1.0.10' };
  const other = { ...server, serverId: 'b' };
  list
    .mockRejectedValueOnce(new Error('network'))
    .mockResolvedValueOnce({
      count: 2,
      servers: [{ ...updated, status: 'offline' }, other],
    })
    .mockResolvedValueOnce({
      count: 2,
      servers: [updated, { ...other, version: '1.0.11' }],
    });
  await Promise.all([
    upgrade(server, '1.0.10'),
    upgrade(server, '1.0.10'),
    upgrade(other, '1.0.10'),
  ]);
  expect(submit).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(list).toHaveBeenCalledTimes(2);
  expect(message.success).not.toHaveBeenCalled();
  expect(upgradingServers.size).toBe(2);
  await vi.advanceTimersByTimeAsync(5000);
  expect(upgradingServers.size).toBe(0);
  expect(message.success).toHaveBeenCalledTimes(2);
  expect(refresh).toHaveBeenCalledTimes(2);
  expect(vi.getTimerCount()).toBe(0);
});

it('提交失败可重试，超时只提示未确认，离开页面停止轮询', async () => {
  const state = scope.run(() =>
    useAgentUpgrades(vi.fn()),
  );
  if (!state) throw new Error('升级测试作用域未激活');
  const { upgrade, upgradingServers } = state;
  list.mockResolvedValue({ count: 1, servers: [server] });
  submit.mockRejectedValueOnce(new Error('offline'));
  await upgrade(server, '1.0.10');
  expect(upgradingServers.size).toBe(0);
  await upgrade(server, '1.0.10');
  await vi.advanceTimersByTimeAsync(7 * 60_000);
  expect(message.success).not.toHaveBeenCalled();
  expect(message.warning).toHaveBeenCalledOnce();
  expect(upgradingServers.size).toBe(0);
  await upgrade(server, '1.0.10');
  scope.stop();
  expect(vi.getTimerCount()).toBe(0);
});
