import { flushPromises, mount } from '@vue/test-utils';

import { expect, it, vi } from 'vitest';

import { requestClient } from '#/api/request';

import ClusterForm from './form.vue';

vi.mock('#/api/request', () => ({
  requestClient: { post: vi.fn().mockResolvedValue({}) },
}));

const raw = JSON.stringify({
  'current-context': 'demo',
  contexts: [{ name: 'demo', context: { cluster: 'demo' } }],
  clusters: [{ name: 'demo', cluster: { server: 'https://example.invalid' } }],
});
it('点击创建提交集群配置，无需指定命名空间', async () => {
  const wrapper = mount(ClusterForm, {
    attachTo: document.body,
    global: { stubs: { ADrawer: { template: '<div><slot /></div>' } } },
  });
  try {
    await wrapper
      .get('input[placeholder="例如 production-east"]')
      .setValue('demo');
    await wrapper.get('textarea').setValue(raw);
    await wrapper.get('button[type="submit"]').trigger('click');
    await flushPromises();
    expect(requestClient.post).toHaveBeenCalledTimes(1);
    const [url, body] = vi.mocked(requestClient.post).mock.calls[0] ?? [];
    expect(url).toBe('/serverManagement/k8s/create');
    expect(Object.fromEntries(body as FormData)).toEqual({
      name: 'demo',
      kubeconfig: raw,
      mode: 'direct',
      remark: '',
    });
    expect(wrapper.emitted('saved')).toHaveLength(1);
  } finally {
    wrapper.unmount();
  }
});

it('编辑仅提交修改后的元数据，留空配置时保留已有凭据', async () => {
  vi.clearAllMocks();
  const cluster = {
    id: '012345678901234567890123',
    name: 'demo',
    remark: 'old',
    createdAt: 1,
    server: 'https://example.invalid',
  };
  const wrapper = mount(ClusterForm, {
    props: { cluster },
    attachTo: document.body,
    global: { stubs: { ADrawer: { template: '<div><slot /></div>' } } },
  });
  try {
    await wrapper
      .get('input[placeholder="例如 production-east"]')
      .setValue('renamed');
    await wrapper.get('button[type="submit"]').trigger('click');
    await flushPromises();
    const [url, body] = vi.mocked(requestClient.post).mock.calls[0] ?? [];
    expect(url).toBe('/serverManagement/k8s/update');
    expect(Object.fromEntries(body as FormData)).toEqual({
      id: cluster.id,
      name: 'renamed',
      remark: 'old',
      kubeconfig: '',
    });
    expect(wrapper.emitted('saved')).toHaveLength(1);
  } finally {
    wrapper.unmount();
  }
});
