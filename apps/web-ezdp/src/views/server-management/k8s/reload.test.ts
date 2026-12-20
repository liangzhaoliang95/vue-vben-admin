import { expect, it, vi } from 'vitest';

const post = vi.hoisted(() => vi.fn());
vi.mock('@vben/stores', () => ({
  useAccessStore: () => ({ accessToken: 'login' }),
  useBusinessStore: () => ({ currentBusinessLineId: 1 }),
}));
vi.mock('#/api/request', () => ({ requestClient: { post } }));

it.each(['navigate', 'reload'])(
  '仅在整页刷新时恢复当前标签的 Kite 会话 (%s)',
  async (type) => {
    vi.resetModules();
    const storage = new Map([['ezdp:kite:7:demo', 'container.old']]);
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => storage.get(key),
      setItem: (key: string, value: string) => storage.set(key, value),
    });
    try {
      const { openKite } = await import('#/api/k8s-management');
      vi.spyOn(performance, 'getEntriesByType').mockReturnValue([
        { type } as PerformanceNavigationTiming,
      ]);
      post.mockResolvedValue({ session: 'container.next' });
      await openKite('demo', 7);
      expect(post.mock.lastCall?.[1].previous).toBe(
        type === 'reload' ? 'container.old' : undefined,
      );
      expect(storage.get('ezdp:kite:7:demo')).toBe('container.next');
      await openKite('demo', 7);
      expect(post.mock.lastCall?.[1].previous).toBeUndefined();
    } finally {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    }
  },
);
