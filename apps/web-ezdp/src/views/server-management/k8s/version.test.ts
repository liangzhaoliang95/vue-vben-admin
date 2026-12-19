import { mount } from '@vue/test-utils';

import { expect, it, vi } from 'vitest';

import ClusterVersion from './version.vue';

vi.mock('@vben/icons', () => ({ IconifyIcon: { template: '<span />' } }));
it('区分未探测、失败与已获取版本，点击刷新不进入集群', async () => {
  const cluster = {
    id: 'id',
    name: 'test',
    remark: '',
    server: 'https://example.invalid',
    createdAt: 1,
  };
  const wrapper = mount(ClusterVersion, { props: { cluster, loading: false } });
  try {
    expect(wrapper.text()).toContain('未探测');
    await wrapper.setProps({ cluster: { ...cluster, probedAt: 10 } });
    expect(wrapper.text()).toContain('探测失败');
    await wrapper.setProps({
      cluster: {
        ...cluster,
        version: 'v1.32.1',
        platform: 'linux/amd64',
        probedAt: 20,
      },
    });
    expect(wrapper.text()).toContain('v1.32.1');
    expect(wrapper.text()).toContain('linux/amd64');
    const click = vi.fn();
    wrapper.element.addEventListener('click', click);
    await wrapper.get('button').trigger('click');
    expect(wrapper.emitted('probe')).toHaveLength(1);
    expect(click).not.toHaveBeenCalled();
  } finally {
    wrapper.unmount();
  }
});
