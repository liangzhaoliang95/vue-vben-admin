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
