import { DOMWrapper, flushPromises, mount } from '@vue/test-utils';

import { EditorView } from '@codemirror/view';
import { message, Modal } from 'ant-design-vue';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { ServerManagementApi } from '#/api/server-management';

import ServerWindows from './server-windows.vue';

vi.mock('@vben/preferences', async (original) => ({
  ...(await original<typeof import('@vben/preferences')>()),
  usePreferences: () => ({ isDark: { value: false } }),
}));
vi.mock('#/locales', () => ({ $t: () => '终端' }));
vi.mock('#/components/web-terminal/index.vue', () => ({
  default: { template: '<div class="session"></div>' },
}));
vi.mock('#/api/server-management', () => ({
  ServerManagementApi: {
    getProxyList: vi.fn(async () => ({ proxies: [] })),
    getProxyHistoryList: vi.fn(async () => ({ list: [] })),
    listDir: vi.fn(async () => ({ path: '/', entries: [] })),
    uploadFile: vi.fn(),
    previewFile: vi.fn(),
  },
}));

const server = (serverId: string) =>
  ({ serverId, serverName: serverId }) as ServerManagementApi.Server;

function setup() {
  const w = mount(ServerWindows, {
    attachTo: document.body,
  });
  const body = new DOMWrapper(document.body);
  return {
    vm: w.vm,
    get: body.get.bind(body),
    find: body.find.bind(body),
    findAll: body.findAll.bind(body),
    unmount: () => w.unmount(),
  };
}

beforeEach(() => {
  vi.stubGlobal('innerWidth', 1440);
  vi.stubGlobal('innerHeight', 960);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

it('同一服务器复用文件和端口窗口，跨服务器隔离表单，终端保留多个会话', async () => {
  const w = setup();
  try {
    w.vm.open('ports', server('one'));
    w.vm.open('files', server('one'));
    w.vm.open('ports', server('two'));
    w.vm.open('terminal', server('one'));
    w.vm.open('terminal', server('one'));
    await flushPromises();
    const first = w.get('[aria-label="端口映射 — one"]');
    const other = w.get('[aria-label="端口映射 — two"]');
    const files = w.get('[aria-label="文件管理 — one"]');
    await first.get('input').setValue('12345');
    await files.get('input[placeholder="搜索当前目录"]').setValue('abc');
    w.vm.open('files', server('one'));
    w.vm.open('ports', server('one'));
    await flushPromises();
    expect(w.findAll('.server-window')).toHaveLength(5);
    expect(w.findAll('.session')).toHaveLength(2);
    expect(ServerManagementApi.listDir).toHaveBeenCalledTimes(1);
    expect(ServerManagementApi.getProxyList).toHaveBeenCalledTimes(2);
    expect(ServerManagementApi.getProxyHistoryList).toHaveBeenLastCalledWith({
      serverId: 'two',
      limit: 50,
    });
    expect((first.get('input').element as HTMLInputElement).value).toBe(
      '12345',
    );
    expect((other.get('input').element as HTMLInputElement).value).toBe('');
    expect(
      (
        files.get('input[placeholder="搜索当前目录"]')
          .element as HTMLInputElement
      ).value,
    ).toBe('abc');
    const z = (el: Element) => Number((el as HTMLElement).style.zIndex);
    expect(z(first.element)).toBeGreaterThan(z(files.element));
    await files.trigger('pointerdown');
    expect(z(files.element)).toBeGreaterThan(z(first.element));
    await first.get('[aria-label="关闭端口映射"]').trigger('click');
    expect(w.find('[aria-label="端口映射 — one"]').exists()).toBe(false);
    expect(w.find('[aria-label="端口映射 — two"]').exists()).toBe(true);
    await w.get('.terminal').trigger('keydown', { key: 'Escape' });
    expect(w.findAll('.session')).toHaveLength(2);
  } finally {
    w.unmount();
  }
});

it.each(['files', 'ports', 'terminal'] as const)(
  '%s 支持标题栏拖动、右下角缩放，视口缩小时仍可关闭',
  async (kind) => {
    const w = setup();
    try {
      w.vm.open(kind, server('one'));
      await flushPromises();
      const win = w.get('.server-window');
      const el = win.element as HTMLElement;
      el.setPointerCapture = vi.fn();
      const pointer = { pointerId: 1, button: 0, clientX: 200, clientY: 100 };
      const x = Number.parseInt(el.style.left, 10);
      await win.get('.window-content').trigger('pointerdown', pointer);
      await win.trigger('pointermove', { ...pointer, clientX: 300 });
      expect(el.style.left).toBe(`${x}px`);
      await win.get('.title-bar').trigger('pointerdown', pointer);
      await win.trigger('pointermove', { ...pointer, clientX: 250 });
      expect(el.style.left).toBe(`${x + 50}px`);
      await win.trigger('pointermove', {
        ...pointer,
        clientX: -999,
        clientY: -999,
      });
      expect(el.style.left).toBe('0px');
      expect(el.style.top).toBe('0px');
      await win.trigger('lostpointercapture', pointer);
      await win.get('.resize-handle').trigger('pointerdown', pointer);
      await win.trigger('pointermove', {
        ...pointer,
        clientX: -999,
        clientY: -999,
      });
      expect(el.style.width).toBe('480px');
      expect(el.style.height).toBe(kind === 'terminal' ? '320px' : '380px');
      await win.trigger('lostpointercapture', pointer);
      await win.trigger('pointermove', { ...pointer, clientX: 800 });
      expect(el.style.width).toBe('480px');
      vi.stubGlobal('innerWidth', 360);
      vi.stubGlobal('innerHeight', 300);
      window.dispatchEvent(new Event('resize'));
      await flushPromises();
      expect(el.style.width).toBe('360px');
      expect(el.style.height).toBe('300px');
      await win.get('.title-bar button').trigger('click');
      expect(w.find('.server-window').exists()).toBe(false);
    } finally {
      w.unmount();
    }
  },
);

it('拖入文件仅上传到目标服务器，传输中关闭仍需确认', async () => {
  const confirm = vi.spyOn(Modal, 'confirm').mockImplementation(vi.fn());
  vi.spyOn(message, 'success').mockImplementation(vi.fn());
  let finish!: () => void;
  vi.mocked(ServerManagementApi.uploadFile).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = () => resolve({ message: 'ok', remotePath: '/test' });
      }),
  );
  const w = setup();
  try {
    w.vm.open('files', server('one'));
    w.vm.open('files', server('two'));
    await flushPromises();
    const win = w.get('[aria-label="文件管理 — two"]');
    const file = new File(['abc'], 'test');
    await win
      .get('.files')
      .trigger('drop', { dataTransfer: { items: [], files: [file] } });
    expect(ServerManagementApi.uploadFile).toHaveBeenCalledExactlyOnceWith(
      'two',
      '/test',
      file,
      expect.any(Function),
    );
    await win.get('.title-bar button').trigger('click');
    expect(confirm.mock.calls[0]?.[0].title).toBe('文件仍在传输');
    expect(w.findAll('.server-window')).toHaveLength(2);
    finish();
    await flushPromises();
    await win.trigger('keydown', { key: 'Escape' });
    expect(w.findAll('.server-window')).toHaveLength(1);
  } finally {
    w.unmount();
  }
});

it('切换窗口保留编辑草稿，关闭文件窗口先确认未保存的修改', async () => {
  const confirm = vi.spyOn(Modal, 'confirm').mockImplementation(vi.fn());
  vi.mocked(ServerManagementApi.listDir).mockResolvedValueOnce({
    path: '/',
    entries: [
      {
        name: 'a.txt',
        path: '/a.txt',
        size: 1,
        isDir: false,
        modTime: 1,
        mode: '-rw-r--r--',
      },
    ],
  });
  vi.mocked(ServerManagementApi.previewFile).mockResolvedValueOnce({
    blob: new Blob(['a']),
    revision: 'rev1',
  });
  const w = setup();
  try {
    w.vm.open('files', server('one'));
    await flushPromises();
    await w.get('.preview-file').trigger('click');
    await vi.waitFor(() => expect(w.find('.cm-content').exists()).toBe(true));
    await w.get('.preview .ant-btn-primary').trigger('click');
    await flushPromises();
    const view = EditorView.findFromDOM(
      w.get('.cm-content').element as HTMLElement,
    );
    if (!view) throw new Error('未找到编辑器');
    view.dispatch({ changes: { from: 1, insert: 'bc' } });
    w.vm.open('ports', server('two'));
    await flushPromises();
    w.vm.open('files', server('one'));
    await flushPromises();
    expect(w.get('.cm-content').text()).toBe('abc');
    await w.get('[aria-label="关闭文件管理"]').trigger('click');
    expect(confirm.mock.calls[0]?.[0].title).toBe('放弃未保存的修改？');
    expect(w.find('.cm-content').exists()).toBe(true);
    confirm.mock.calls[0]?.[0].onOk?.();
    await flushPromises();
    expect(w.find('.files').exists()).toBe(false);
    expect(w.find('.mappings').exists()).toBe(true);
  } finally {
    w.unmount();
  }
});
