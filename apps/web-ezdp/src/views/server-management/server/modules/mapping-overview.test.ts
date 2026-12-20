import { flushPromises, mount } from '@vue/test-utils';

import { Popconfirm, Select } from 'ant-design-vue';
import { expect, it, vi } from 'vitest';

import { ServerManagementApi } from '#/api/server-management';

import MappingOverview from './mapping-overview.vue';

vi.mock('@vben/icons', () => ({ IconifyIcon: { template: '<i />' } }));
vi.mock('@vben/stores', () => ({
  useBusinessStore: () => ({ currentBusinessLineId: 1 }),
}));
vi.mock('#/api/server-management', () => ({
  ServerManagementApi: {
    getServerList: vi.fn(),
    getBusinessMappings: vi.fn(),
    createProxy: vi.fn(),
    setProxyAutoStart: vi.fn(),
    closeProxy: vi.fn(),
    getProxyList: vi.fn(),
    deleteProxyHistory: vi.fn(),
  },
}));
it('按服务器和端口排列，验证通过后启用并刷新状态', async () => {
  const row = {
    id: 'history',
    serverName: 'app2',
    serverId: 's2',
    localPort: '80',
    remoteAddr: 'localhost:80',
    remark: '',
    running: false,
  };
  const api = ServerManagementApi;
  vi.mocked(api.getBusinessMappings)
    .mockResolvedValueOnce({
      list: [
        { ...row, serverId: 's10', serverName: 'app10' },
        { ...row, localPort: '443' },
        row,
      ],
    })
    .mockResolvedValueOnce({
      list: [{ ...row, running: true, proxyId: 'live' }],
    })
    .mockResolvedValueOnce({ list: [row] })
    .mockResolvedValue({ list: [] });
  const verify = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
  const w = mount(MappingOverview, {
    props: { verify },
    global: {
      stubs: { IconifyIcon: true, AModal: { template: '<div><slot/></div>' } },
    },
  });
  try {
    await flushPromises();
    expect(w.findAll('tbody code').map((n) => n.text())).toEqual([
      '80',
      '443',
      '80',
    ]);
    await w.get('tbody button.ant-btn').trigger('click');
    await flushPromises();
    expect(api.createProxy).not.toHaveBeenCalled();
    await w.get('tbody button.ant-btn').trigger('click');
    await flushPromises();
    expect(api.createProxy).toHaveBeenCalledWith({
      serverId: 's2',
      localPort: '80',
      remoteAddr: 'localhost:80',
    });
    expect(w.text()).toContain('运行中');
    const buttons = w.findAll('tbody button.ant-btn');
    expect(buttons.map((b) => b.text())).toEqual(['启动', '停止', '删除']);
    expect(buttons[0]?.attributes('disabled')).toBeDefined();
    expect(buttons[2]?.attributes('disabled')).toBeDefined();
    await w.get('tbody button.ant-btn:nth-child(2)').trigger('click');
    await flushPromises();
    expect(api.closeProxy).toHaveBeenCalledWith({ proxyId: 'live' });
    expect(
      w.get('tbody button.ant-btn:nth-child(2)').attributes('disabled'),
    ).toBeDefined();
    expect(w.getComponent(Popconfirm).props('disabled')).toBe(false);
    w.getComponent(Popconfirm).vm.$emit('confirm');
    await flushPromises();
    expect(api.deleteProxyHistory).toHaveBeenCalledWith({ id: 'history' });
    expect(w.find('tbody code').exists()).toBe(false);
    expect(verify).toHaveBeenCalledTimes(4);
  } finally {
    w.unmount();
  }
});

it('没有历史记录时也可从主页可见的在线服务器快速新建，验证通过才启用并刷新', async () => {
  const api = ServerManagementApi;
  vi.mocked(api.createProxy).mockClear().mockResolvedValue({
    localPort: '45123',
    remoteAddr: 'localhost:80',
    proxyId: 'proxy',
  });
  vi.mocked(api.getBusinessMappings)
    .mockResolvedValueOnce({ list: [] })
    .mockResolvedValue({
      list: [
        {
          serverId: 's',
          serverName: 'app',
          localPort: '45123',
          remoteAddr: 'localhost:80',
          remark: 'web',
          running: true,
        },
      ],
    });
  vi.mocked(api.getServerList).mockResolvedValue({
    count: 2,
    servers: [
      { serverId: 's', serverName: 'app', businessLineId: 2, status: 'online' },
      { serverId: 'y', businessLineId: 2, status: 'offline' },
    ] as ServerManagementApi.Server[],
  });
  const verify = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
  const w = mount(MappingOverview, {
    props: { verify },
    global: {
      stubs: { IconifyIcon: true, AModal: { template: '<div><slot/></div>' } },
    },
  });
  try {
    await flushPromises();
    await w.get('button.ant-btn-primary').trigger('click');
    await flushPromises();
    expect(api.getServerList).toHaveBeenCalledWith();
    expect(w.getComponent(Select).props('options')).toEqual([
      { label: 'app', value: 's' },
    ]);
    const target = w.get('input[placeholder="127.0.0.1:3306"]');
    await target.setValue('localhost:99999');
    await w.get('form').trigger('submit');
    await flushPromises();
    expect(verify).not.toHaveBeenCalled();
    await target.setValue('localhost:80');
    await w.get('input[placeholder="选填，如 MySQL"]').setValue('web');
    await w.get('form input[type="checkbox"]').setValue(true);
    await w.get('form').trigger('submit');
    await flushPromises();
    expect(api.createProxy).not.toHaveBeenCalled();
    await w.get('form').trigger('submit');
    await flushPromises();
    expect(api.createProxy).toHaveBeenCalledWith({
      serverId: 's',
      remoteAddr: 'localhost:80',
      remark: 'web',
      autoStart: true,
      localPort: undefined,
    });
    expect(w.get('tbody code').text()).toBe('45123');
    expect(w.find('form').exists()).toBe(false);
  } finally {
    w.unmount();
  }
});

it.each([true, false])(
  '运行中缺少 proxyId 时，只有完整匹配才停止，匹配结果 %s',
  async (found) => {
    const api = ServerManagementApi;
    const row = {
      serverId: 's',
      serverName: 'app',
      localPort: '65072',
      remoteAddr: '192.168.10.12:6379',
      remark: 'redis',
      running: true,
    };
    vi.mocked(api.getBusinessMappings).mockResolvedValue({ list: [row] });
    vi.mocked(api.closeProxy).mockClear();
    const proxy = { ...row, proxyId: 'live', connCount: 0 };
    vi.mocked(api.getProxyList).mockResolvedValue({
      proxies: [
        { ...proxy, proxyId: 'other', remoteAddr: 'localhost:80' },
        { ...proxy, proxyId: 'another', localPort: '1234' },
        ...(found ? [proxy] : []),
      ],
    });
    const w = mount(MappingOverview, {
      props: { verify: vi.fn().mockResolvedValue(true) },
      global: {
        stubs: {
          IconifyIcon: true,
          AModal: { template: '<div><slot/></div>' },
        },
      },
    });
    try {
      await flushPromises();
      const stop = w.get('tbody button.ant-btn:nth-child(2)');
      expect(stop.attributes('disabled')).toBeUndefined();
      await stop.trigger('click');
      await flushPromises();
      expect(api.getProxyList).toHaveBeenCalledWith({ serverId: 's' });
      if (found)
        expect(api.closeProxy).toHaveBeenCalledWith({ proxyId: 'live' });
      else expect(api.closeProxy).not.toHaveBeenCalled();
    } finally {
      w.unmount();
    }
  },
);

it('默认启动通过验证后才保存，开关不改变当前运行状态', async () => {
  const api = ServerManagementApi;
  const row = {
    id: 'saved',
    serverId: 's',
    serverName: 'app',
    localPort: '45000',
    remoteAddr: 'localhost:80',
    remark: '',
    autoStart: false,
    running: false,
  };
  vi.mocked(api.getBusinessMappings)
    .mockResolvedValueOnce({ list: [row] })
    .mockResolvedValue({ list: [{ ...row, autoStart: true }] });
  vi.mocked(api.createProxy).mockClear();
  const verify = vi.fn().mockResolvedValueOnce(false).mockResolvedValue(true);
  const w = mount(MappingOverview, {
    props: { verify },
    global: { stubs: { AModal: { template: '<div><slot/></div>' } } },
  });
  try {
    await flushPromises();
    const toggle = () => w.get('tbody [role="switch"]');
    await toggle().trigger('click');
    await flushPromises();
    expect(api.setProxyAutoStart).not.toHaveBeenCalled();
    await toggle().trigger('click');
    await flushPromises();
    expect(api.setProxyAutoStart).toHaveBeenCalledWith({
      id: 'saved',
      autoStart: true,
    });
    expect(toggle().attributes('aria-checked')).toBe('true');
    expect(w.text()).toContain('已停止');
    expect(api.createProxy).not.toHaveBeenCalled();
  } finally {
    w.unmount();
  }
});
