import { flushPromises, mount } from '@vue/test-utils';

import { expect, it, vi } from 'vitest';

import PluginFrame from '../plugin-frame.vue';

const preferences = vi.hoisted(() => ({
  app: { locale: 'zh-CN' },
  theme: { mode: 'auto' },
}));
vi.mock('@vben/preferences', () => ({ preferences }));
vi.mock('@vben/stores', () => ({
  useBusinessStore: () => ({ currentRoleId: 7 }),
}));
vi.mock('#/components/mfa-verify/index.vue', () => ({
  default: { template: '<div />', methods: { checkMFA: async () => true } },
}));

it('dBX 仅在打开和重新连接时同步语言和主题', async () => {
  const api = {
    open: vi
      .fn()
      .mockResolvedValue({ session: 's', name: 'demo', path: '/dbx/test/' }),
    close: vi.fn().mockResolvedValue(true),
    heartbeat: vi.fn().mockResolvedValue(true),
  };
  const wrapper = mount(PluginFrame, {
    props: { id: 'demo', name: 'DBX', api },
  });
  try {
    await flushPromises();
    const frame = wrapper.get('iframe');
    expect(frame.attributes('data-ezdp-locale')).toBe('zh-CN');
    expect(frame.attributes('data-ezdp-theme')).toBe('system');
    preferences.app.locale = 'en-US';
    preferences.theme.mode = 'dark';
    await flushPromises();
    expect(wrapper.get('iframe').element).toBe(frame.element);
    expect(frame.attributes('data-ezdp-theme')).toBe('system');
    expect(api.open).toHaveBeenCalledTimes(1);
    await wrapper.findAll('button').at(-1)?.trigger('click');
    await flushPromises();
    expect(wrapper.get('iframe').attributes('data-ezdp-locale')).toBe('en');
    expect(wrapper.get('iframe').attributes('data-ezdp-theme')).toBe('dark');
  } finally {
    wrapper.unmount();
  }
});
