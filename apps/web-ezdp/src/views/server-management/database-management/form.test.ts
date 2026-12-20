import { flushPromises, mount } from '@vue/test-utils';

import { Input, InputNumber, Modal, Select, Switch } from 'ant-design-vue';
import { expect, it, vi } from 'vitest';

import { getMappingOptions, saveDatabase } from '#/api/database-management';

import DatabaseForm from './form.vue';

vi.mock('#/api/database-management', () => ({
  getMappingOptions: vi.fn(),
  saveDatabase: vi.fn().mockResolvedValue({}),
}));
it.each([
  ['redis', 6379],
  ['mongodb', 27_017],
] as const)('切换到 %s 设置默认端口并清除旧凭据', async (type, port) => {
  const wrapper = mount(DatabaseForm, {
    props: {
      asset: {
        id: 'id',
        name: 'demo',
        type: 'mysql',
        username: 'old',
        port: 3306,
        database: 'old',
        host: 'demo',
        ssl: false,
        remark: '',
        environment: '',
        createdAt: 1,
      },
    },
  });
  try {
    await flushPromises();
    const select = wrapper.getComponent(Select);
    select.vm.$emit('update:value', type);
    select.vm.$emit('change', type);
    await flushPromises();
    expect(wrapper.getComponent(InputNumber).props('value')).toBe(port);
    expect(
      wrapper.findAllComponents(Input).some((i) => i.props('value') === 'old'),
    ).toBe(false);
  } finally {
    wrapper.unmount();
  }
});
it('编辑无认证 MongoDB 资产保留无认证状态', async () => {
  const wrapper = mount(DatabaseForm, {
    props: {
      asset: {
        id: 'id',
        name: 'demo',
        type: 'mongodb',
        username: '',
        anonymous: true,
        port: 27_017,
        database: 'app',
        host: 'demo',
        ssl: false,
        remark: '',
        environment: '',
        createdAt: 1,
      },
    },
  });
  try {
    wrapper.getComponent(Modal).vm.$emit('ok');
    await flushPromises();
    expect(saveDatabase).toHaveBeenCalledWith(
      expect.objectContaining({ anonymous: true, username: '', password: '' }),
    );
  } finally {
    wrapper.unmount();
  }
});

it.each(['existing', 'server', 'denied'])('映射连接方式 %s', async (mode) => {
  vi.mocked(getMappingOptions).mockResolvedValueOnce({
    allowed: mode !== 'denied',
    configured: true,
    servers: [{ serverId: 's', serverName: 'demo' }],
    mappings: [
      {
        id: 'm',
        serverId: 's',
        serverName: 'demo',
        remoteAddr: 'db.internal:6380',
        localPort: '45000',
        running: false,
        remark: '',
      },
    ],
  });
  const wrapper = mount(DatabaseForm, { props: { roleId: 2 } });
  try {
    await flushPromises();
    expect(getMappingOptions).toHaveBeenCalledWith(2);
    const selects = () => wrapper.findAllComponents(Select);
    if (mode === 'denied') {
      expect(selects()).toHaveLength(1);
      return;
    }
    async function choose(index: number, value: string) {
      const item = selects()[index];
      if (!item) throw new Error('未找到连接选项');
      item.vm.$emit('update:value', value);
      item.vm.$emit('change', value);
      await flushPromises();
    }
    await choose(0, 'redis');
    await choose(1, mode);
    await choose(2, mode === 'existing' ? 'm' : 's');
    wrapper.getComponent(Input).vm.$emit('update:value', 'demo');
    wrapper.getComponent(Switch).vm.$emit('update:checked', true);
    wrapper.getComponent(Modal).vm.$emit('ok');
    await flushPromises();
    expect(saveDatabase).toHaveBeenLastCalledWith(
      expect.objectContaining({
        roleId: 2,
        localPort: '',
        ...(mode === 'existing'
          ? { mappingId: 'm', host: 'db.internal', port: 6380 }
          : { serverId: 's', host: '127.0.0.1', port: 6379 }),
      }),
    );
  } finally {
    wrapper.unmount();
  }
});
