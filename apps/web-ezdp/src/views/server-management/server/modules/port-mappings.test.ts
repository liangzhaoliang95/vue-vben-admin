import { flushPromises, mount } from '@vue/test-utils';

import { expect, it, vi } from 'vitest';

import { ServerManagementApi } from '#/api/server-management';

import PortMappings from './port-mappings.vue';

vi.mock('@vben/icons', () => ({ IconifyIcon: { template: '<i />' } }));
vi.mock('#/api/server-management', () => ({
  ServerManagementApi: {
    getProxyList: vi.fn(async () => ({ proxies: [] })),
    getProxyHistoryList: vi.fn(async () => ({ list: [] })),
    createProxy: vi.fn(async () => ({
      localPort: '43127',
      remoteAddr: 'localhost:3306',
    })),
    saveProxyHistory: vi.fn(),
    setProxyAutoStart: vi.fn(),
  },
}));

it('留空本地端口时由服务端分配并记录端口', async () => {
  const w = mount(PortMappings, { props: { serverId: 'demo' } });
  try {
    await w.get('input[placeholder^="远端地址"]').setValue('localhost:3306');
    await w.get('.mapping-form button').trigger('click');
    await flushPromises();
    expect(ServerManagementApi.createProxy).toHaveBeenCalledWith({
      serverId: 'demo',
      remoteAddr: 'localhost:3306',
      localPort: undefined,
      remark: '',
    });
    expect(ServerManagementApi.saveProxyHistory).not.toHaveBeenCalled();
  } finally {
    w.unmount();
  }
});

it('可从映射历史关闭默认启动并刷新', async () => {
  const api = ServerManagementApi;
  const row = {
    id: 'saved',
    serverId: 'demo',
    localPort: '43127',
    remoteAddr: 'localhost:3306',
    autoStart: true,
    remark: '',
    businessLineId: 1,
    serverName: 'demo',
    userId: 'user',
    userName: 'user',
    createdAt: 0,
    updatedAt: 0,
  };
  vi.mocked(api.getProxyHistoryList)
    .mockResolvedValueOnce({ count: 1, list: [row] })
    .mockResolvedValue({ count: 1, list: [{ ...row, autoStart: false }] });
  const w = mount(PortMappings, { props: { serverId: 'demo' } });
  try {
    await flushPromises();
    const toggle = () => w.get('tbody [role="switch"]');
    expect(toggle().attributes('aria-checked')).toBe('true');
    await toggle().trigger('click');
    await flushPromises();
    expect(api.setProxyAutoStart).toHaveBeenCalledWith({
      id: 'saved',
      autoStart: false,
    });
    expect(toggle().attributes('aria-checked')).toBe('false');
  } finally {
    w.unmount();
  }
});
