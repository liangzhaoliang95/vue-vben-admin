import { flushPromises, mount } from '@vue/test-utils';

import { message, Modal } from 'ant-design-vue';
import { afterEach, expect, it, vi } from 'vitest';

import { ServerManagementApi } from '#/api/server-management';

import FileManager from './file-manager.vue';
import { useFileTransfers } from './file-transfers';

vi.mock('#/api/server-management', () => ({
  ServerManagementApi: {
    listDir: vi.fn(),
    uploadFile: vi.fn(),
    downloadFile: vi.fn(),
    previewFile: vi.fn(),
  },
}));

vi.mock('@vben/preferences', async (original) => ({
  ...(await original<typeof import('@vben/preferences')>()),
  usePreferences: () => ({ isDark: { value: false } }),
}));

const sample = {
  name: 'empty.log',
  isDir: false,
  path: '/empty.log',
  size: 0,
  mode: '-rw-------',
  modTime: 1,
};
afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

it('目录优先、空文件大小、筛选、跳转和上级导航', async () => {
  const list = vi.mocked(ServerManagementApi.listDir);
  list.mockImplementation(async ({ path = '/' }) => ({
    path,
    entries:
      path === '/'
        ? [sample, { ...sample, name: 'var', isDir: true, path: '/var' }]
        : [],
  }));
  const wrapper = mount(FileManager, {
    props: {
      server: {
        serverId: 's1',
        serverName: '测试机',
      } as ServerManagementApi.Server,
    },
    global: {
      stubs: {
        AModal: {
          template: '<div v-if="open"><slot /></div>',
          props: { open: Boolean },
        },
      },
    },
  });
  try {
    await flushPromises();
    expect(wrapper.get('tbody tr').text()).toContain('var');
    expect(wrapper.text()).toContain('0 B');
    const search = wrapper.get('input[placeholder="搜索当前目录"]');
    await search.setValue('LOG');
    expect(wrapper.findAll('tbody tr')).toHaveLength(1);
    vi.mocked(ServerManagementApi.previewFile).mockResolvedValue({
      blob: new Blob([]),
      revision: 'test',
    });
    await wrapper.get('.preview-file').trigger('click');
    await vi.waitFor(() =>
      expect(wrapper.find('.cm-content').exists()).toBe(true),
    );
    expect(ServerManagementApi.previewFile).toHaveBeenCalledWith(
      { serverId: 's1', remotePath: sample.path },
      expect.anything(),
    );
    await wrapper.get('[aria-label="返回目录"]').trigger('click');
    expect(wrapper.find('.preview').exists()).toBe(false);
    expect(wrapper.findAll('tbody tr')).toHaveLength(1);
    await search.setValue('');
    await wrapper.get('.folder').trigger('click');
    await flushPromises();
    expect(list).toHaveBeenLastCalledWith({ serverId: 's1', path: '/var' });
    expect(wrapper.text()).toContain('这个目录还是空的');
    await wrapper.get('[title="返回上级"]').trigger('click');
    await flushPromises();
    expect(list).toHaveBeenLastCalledWith({ serverId: 's1', path: '/' });
  } finally {
    wrapper.unmount();
  }
});

it('同名文件需确认，批量上传固定目标目录，失败后继续并刷新一次', async () => {
  const confirm = vi.spyOn(Modal, 'confirm').mockImplementation(vi.fn());
  vi.spyOn(message, 'success').mockImplementation(vi.fn());
  const upload = vi.mocked(ServerManagementApi.uploadFile);
  upload
    .mockRejectedValueOnce(new Error('磁盘空间不足'))
    .mockResolvedValueOnce({ message: 'ok', remotePath: '/数据/二.txt' });
  const refresh = vi.fn();
  const tasks = useFileTransfers('s1', refresh);
  const files = [new File([], sample.name), new File(['abc'], '二.txt')];
  tasks.selectFiles(files, '/数据', [sample]);
  expect(upload).not.toHaveBeenCalled();
  confirm.mock.calls[0]?.[0].onOk?.();
  await flushPromises();
  expect(upload.mock.calls.map((call) => call[1])).toEqual([
    '/数据/empty.log',
    '/数据/二.txt',
  ]);
  expect(tasks.failures.value[0]).toContain('磁盘空间不足');
  expect(refresh).toHaveBeenCalledExactlyOnceWith('/数据');
  expect(tasks.busy.value).toBe(false);
});
