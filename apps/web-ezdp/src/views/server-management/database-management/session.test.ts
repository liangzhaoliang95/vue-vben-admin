import { expect, it, vi } from 'vitest';

import { dbx, saveDatabase } from '#/api/database-management';
import { requestClient } from '#/api/request';

vi.mock('@vben/stores', () => ({
  useAccessStore: () => ({ accessToken: 'login' }),
  useBusinessStore: () => ({ currentBusinessLineId: 1 }),
}));
vi.mock('#/api/request', () => ({ requestClient: { post: vi.fn() } }));

it('刷新时仅恢复当前角色的 DBX 页面，不使用同资产 ID 的 Kite 会话', async () => {
  const storage = new Map([
    ['ezdp:dbx:7:demo', 'dbx.old'],
    ['ezdp:kite:7:demo', 'kite.old'],
  ]);
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => storage.get(key),
    setItem: (key: string, value: string) => storage.set(key, value),
  });
  try {
    vi.spyOn(performance, 'getEntriesByType').mockReturnValue([
      { type: 'reload' } as PerformanceNavigationTiming,
    ]);
    const post = vi
      .mocked(requestClient.post)
      .mockResolvedValue({ session: 'dbx.next' });
    await dbx.open('demo', 7);
    expect(post.mock.lastCall?.slice(0, 2)).toEqual([
      '/serverManagement/database/open',
      { id: 'demo', roleId: 7, previous: 'dbx.old' },
    ]);
    expect(storage.get('ezdp:kite:7:demo')).toBe('kite.old');
    await dbx.open('demo', 7);
    expect(post.mock.lastCall?.[1]).toEqual({
      id: 'demo',
      roleId: 7,
      previous: undefined,
    });
  } finally {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});

it('创建数据库通过表单传输密码', async () => {
  await saveDatabase({
    id: '',
    name: 'demo',
    type: 'postgres',
    host: 'db.example.com',
    port: 5432,
    username: 'demo',
    password: 'example',
    database: 'db',
    ssl: true,
    environment: 'test',
    remark: '',
  });
  const [url, body] = vi.mocked(requestClient.post).mock.lastCall ?? [];
  expect(url).toBe('/serverManagement/database/create');
  expect((body as FormData).get('password')).toBe('example');
  expect((body as FormData).get('ssl')).toBe('true');
});

it('同页并发进入只启动一次，旧组件卸载不会关闭新组件的会话', async () => {
  const post = vi
    .mocked(requestClient.post)
    .mockReset()
    .mockResolvedValue({ session: 'demo.concurrent' });
  vi.stubGlobal('sessionStorage', { setItem: vi.fn() });
  try {
    const [one, two] = await Promise.all([
      dbx.open('asset', 7),
      dbx.open('asset', 7),
    ]);
    expect(post).toHaveBeenCalledTimes(1);
    await dbx.close(one.session, 'asset');
    expect(post).toHaveBeenCalledTimes(1);
    await dbx.close(two.session, 'asset');
    expect(post).toHaveBeenCalledTimes(2);
    expect(post.mock.lastCall?.[0]).toBe('/serverManagement/database/close');
  } finally {
    vi.unstubAllGlobals();
  }
});
