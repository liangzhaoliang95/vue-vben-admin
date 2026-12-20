import { flushPromises, mount } from '@vue/test-utils';

import { Input, InputNumber, Modal, Select } from 'ant-design-vue';
import { expect, it, vi } from 'vitest';

import { saveDatabase } from '#/api/database-management';

import DatabaseForm from './form.vue';

vi.mock('#/api/database-management', () => ({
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
