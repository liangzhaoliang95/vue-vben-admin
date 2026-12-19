import { flushPromises, mount } from '@vue/test-utils';

import { expect, it, vi } from 'vitest';

import { closeKite, openKite } from '#/api/k8s-management';

import Kite from './kite.vue';

const checkMFA = vi.hoisted(() => vi.fn().mockResolvedValue(true));
vi.mock('#/components/mfa-verify/index.vue', () => ({
  default: { template: '<div />', methods: { checkMFA } },
}));
vi.mock('@vben/stores', () => ({
  useBusinessStore: () => ({ currentRoleId: 7 }),
}));
vi.mock('#/api/k8s-management', () => ({
  openKite: vi
    .fn()
    .mockResolvedValue({ session: 'test', name: 'dev', path: '/kite/test/' }),
  closeKite: vi.fn().mockResolvedValue(true),
  heartbeatKite: vi.fn().mockResolvedValue(false),
}));

it.each([
  ['zh', 'system'],
  ['en', 'dark'],
  ['zh', 'light'],
])(
  'kite 默认中文并跟随系统，保留已有偏好，会话失效时卸载 iframe (%s, %s)',
  async (lang, theme) => {
    vi.useFakeTimers();
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key),
      setItem: (key: string, value: string) => storage.set(key, value),
    });
    if (lang === 'en') localStorage.setItem('i18nextLng', lang);
    if (theme !== 'system') localStorage.setItem('vite-ui-theme', theme);
    const legacy = theme === 'system' ? 'dracula' : 'github';
    storage.set('log-viewer-theme', legacy);
    storage.set('terminal-theme', theme === 'dark' ? 'matrix' : 'default');
    const wrapper = mount(Kite, { props: { id: 'dev' } });
    try {
      await flushPromises();
      expect(openKite).toHaveBeenCalledWith('dev', 7);
      expect(localStorage.getItem('i18nextLng')).toBe(lang);
      expect(localStorage.getItem('vite-ui-theme')).toBe(theme);
      expect(storage.get('settings-hint-dismissed')).toBe('true');
      expect(storage.get('log-viewer-theme')).toBe(
        legacy === 'dracula' ? 'classic' : 'github',
      );
      if (legacy === 'dracula')
        expect(storage.get('ezdp:log-viewer-theme')).toBe('dracula');
      expect(storage.get('terminal-theme')).toBe(
        theme === 'dark' ? 'matrix' : 'classic',
      );
      expect(wrapper.find('iframe').exists()).toBe(true);
      await vi.advanceTimersByTimeAsync(25_000);
      expect(wrapper.find('iframe').exists()).toBe(false);
      expect(closeKite).toHaveBeenCalledWith('test', 'dev');
    } finally {
      wrapper.unmount();
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  },
);

it('取消 OTP 时不打开集群', async () => {
  vi.clearAllMocks();
  checkMFA.mockResolvedValueOnce(false);
  const wrapper = mount(Kite, { props: { id: 'dev' } });
  await flushPromises();
  expect(openKite).not.toHaveBeenCalled();
  expect(wrapper.find('iframe').exists()).toBe(false);
  wrapper.unmount();
});
