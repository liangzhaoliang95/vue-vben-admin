import { flushPromises, mount } from '@vue/test-utils';
import { reactive } from 'vue';

import { expect, it, vi } from 'vitest';

import { requestClient } from '#/api/request';

import ServiceBrowser from './index.vue';

const business = reactive({ currentBusinessLineId: 1, currentRoleId: 7 });
vi.mock('@vben/stores', () => ({
  useAccessStore: () => ({ accessToken: 'private-token' }),
  useBusinessStore: () => business,
}));
vi.mock('@vben/preferences', () => ({
  preferences: { app: { locale: 'zh-CN' }, theme: { mode: 'auto' } },
}));
vi.mock('#/api/request', () => ({ requestClient: { post: vi.fn() } }));
vi.mock('#/locales', () => ({ $t: (key: string) => key }));
vi.mock('#/components/mfa-verify/index.vue', () => ({
  default: { template: '<div />', methods: { checkMFA: () => true } },
}));
vi.mock('#/components/vnc-preview/index.vue', () => ({
  default: { props: ['wsUrl'], template: '<div :data-url="wsUrl" />' },
}));

it('切换业务线后关闭原会话并使用新桌面，WebSocket 地址不包含登录令牌', async () => {
  vi.stubGlobal('sessionStorage', { getItem: vi.fn(), setItem: vi.fn() });
  const post = vi.mocked(requestClient.post).mockImplementation(async (url) => {
    const id = business.currentBusinessLineId;
    return url.endsWith('/open')
      ? { name: 'Chrome', path: `/browser/${id}/`, session: `s${id}` }
      : true;
  });
  const wrapper = mount(ServiceBrowser);
  try {
    await flushPromises();
    expect(wrapper.get('[data-url]').attributes('data-url')).toBe(
      `ws://${window.location.host}/browser/1/websockify`,
    );
    business.currentBusinessLineId = 2;
    await flushPromises();
    expect(post).toHaveBeenCalledWith(
      '/vncPreview/close',
      { session: 's1' },
      { timeout: 5000 },
    );
    expect(wrapper.get('[data-url]').attributes('data-url')).toContain(
      '/browser/2/websockify',
    );
  } finally {
    wrapper.unmount();
    vi.unstubAllGlobals();
  }
});
