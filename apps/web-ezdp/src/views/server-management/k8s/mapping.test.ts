import { flushPromises, mount } from '@vue/test-utils';

import { Input, Select } from 'ant-design-vue';
import { expect, it, vi } from 'vitest';

import { saveCluster } from '#/api/k8s-management';

import { readEndpoint } from './endpoint';
import ClusterForm from './form.vue';

const raw = `current-context: current
contexts:
- name: current
  context: {cluster: api}
clusters:
- name: other
  cluster: {server: "https://other.invalid"}
- name: api
  cluster: {server: "https://127.0.0.1:6443"}
`;
vi.mock('#/api/k8s-management', () => ({
  saveCluster: vi.fn().mockResolvedValue({ version: 'v1.32.0' }),
  getClusterMappings: vi.fn().mockResolvedValue({
    allowed: true,
    ethIp: '192.0.2.1',
    servers: [{ serverId: 's', serverName: 'server' }],
    mappings: [
      {
        id: 'map',
        serverId: 's',
        localPort: '45000',
        remoteAddr: '127.0.0.1:6443',
        running: true,
      },
    ],
  }),
}));
it('按 current-context 读取目标，拒绝无效配置', () => {
  expect(readEndpoint(raw)?.server).toBe('https://127.0.0.1:6443');
  expect(
    readEndpoint(
      raw.replace('current-context: current', 'current-context: unknown'),
    ),
  ).toBeUndefined();
  expect(
    readEndpoint(raw.replace('https://127', 'http://127')),
  ).toBeUndefined();
});
it.each(['direct', 'existing', 'server'])('集群连接模式 %s', async (mode) => {
  const w = mount(ClusterForm, {
    props: { roleId: 3 },
    global: { stubs: { ADrawer: { template: '<div><slot/></div>' } } },
  });
  try {
    await flushPromises();
    w.getComponent(Input).vm.$emit('update:value', 'demo');
    await w.get('textarea').setValue(raw);
    await flushPromises();
    const choose = async (index: number, value: string) => {
      const field = w.findAllComponents(Select)[index];
      if (!field) throw new Error('缺少连接选项');
      field.vm.$emit('update:value', value);
      await flushPromises();
    };
    expect(
      w
        .get('input[placeholder="从 kubeconfig 当前上下文读取"]')
        .attributes('value') ??
        (
          w.get('input[placeholder="从 kubeconfig 当前上下文读取"]')
            .element as HTMLInputElement
        ).value,
    ).toBe('https://127.0.0.1:6443');
    if (mode !== 'direct') {
      await choose(0, mode);
      await choose(1, mode === 'existing' ? 'map' : 's');
      expect(
        (
          w.get('input[placeholder="从 kubeconfig 当前上下文读取"]')
            .element as HTMLInputElement
        ).value,
      ).toBe('https://192.0.2.1:45000');
    }
    await w.get('form').trigger('submit');
    await flushPromises();
    expect(saveCluster).toHaveBeenLastCalledWith(
      expect.objectContaining({
        mode,
        kubeconfig: raw,
        roleId: 3,
        ...(mode === 'direct'
          ? {}
          : {
              tlsServerName: '127.0.0.1',
              remoteHost: '127.0.0.1',
              remotePort: 6443,
              ...(mode === 'existing'
                ? { mappingId: 'map' }
                : { serverId: 's' }),
            }),
      }),
    );
  } finally {
    w.unmount();
  }
});
