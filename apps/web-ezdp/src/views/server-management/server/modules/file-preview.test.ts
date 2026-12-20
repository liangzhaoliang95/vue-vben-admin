import { flushPromises, mount } from '@vue/test-utils';

import { EditorView } from '@codemirror/view';
import { message, Modal } from 'ant-design-vue';
import { afterEach, expect, it, vi } from 'vitest';

import { ServerManagementApi } from '#/api/server-management';

import {
  decodeText,
  encodeText,
  imageType,
  maxPreview,
  maxText,
} from './file-content';
import FilePreview from './file-preview.vue';

vi.mock('#/api/server-management', () => ({
  ServerManagementApi: { previewFile: vi.fn(), saveFile: vi.fn() },
}));
vi.mock('@vben/preferences', () => ({
  usePreferences: () => ({ isDark: { value: false } }),
}));

const entry = {
  name: '测试.yaml',
  path: '/var/测试.yaml',
  size: 7,
  mode: '-rw-r--r--',
  isDir: false,
  modTime: 1,
};
const read = vi.mocked(ServerManagementApi.previewFile);
const save = vi.mocked(ServerManagementApi.saveFile);
const open = (changes = {}) =>
  mount(FilePreview, {
    props: {
      entry: { ...entry, ...changes },
      serverId: 's1',
      downloading: false,
    },
  });
afterEach(() => {
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

it('保留 UTF-8 BOM、换行和末尾空行，拒绝无法无损编辑的文件', async () => {
  const bytes = new TextEncoder().encode('\uFEFF配置\r\n\r\n');
  const original = decodeText(bytes);
  expect(original).toEqual({ bom: true, eol: 'CRLF', text: '配置\n\n' });
  const file = encodeText('a', original, original.text);
  expect(new Uint8Array(await file.arrayBuffer())).toEqual(bytes);
  expect(decodeText(new Uint8Array()).text).toBe('');
  expect(decodeText(new TextEncoder().encode('1\n2\r\n')).eol).toBe('mixed');
  expect(() => decodeText(Uint8Array.of(255))).toThrow(/UTF-8/);
  expect(() => decodeText(Uint8Array.of(0))).toThrow(/UTF-8/);
  expect(() => encodeText('a', original, '中'.repeat(maxText / 2))).toThrow(
    '2 MB',
  );
  expect(imageType(new TextEncoder().encode('<svg>'))).toBe('');
});

it('真实编辑器默认只读，编辑后快捷键保存，冲突保留草稿并在返回前确认', async () => {
  vi.spyOn(message, 'success').mockImplementation(vi.fn());
  const confirm = vi.spyOn(Modal, 'confirm').mockImplementation(vi.fn());
  read.mockResolvedValue({ blob: new Blob(['a: 1\r\n']), revision: 'rev1' });
  save
    .mockResolvedValueOnce({ revision: 'rev2' })
    .mockRejectedValueOnce(new Error('远端已修改'));
  const w = open();
  try {
    await flushPromises();
    const view = EditorView.findFromDOM(
      w.get('.cm-content').element as HTMLElement,
    );
    if (!view) throw new Error('编辑器未加载');
    expect(view.state.readOnly).toBe(true);
    expect(view.state.doc.toString()).toBe('a: 1\n');
    await w.get('.ant-btn-primary').trigger('click');
    await flushPromises();
    expect(view.state.readOnly).toBe(false);
    view.dispatch({ changes: { from: 3, to: 4, insert: '2' } });
    await w.get('.cm-content').trigger('keydown', { key: 's', ctrlKey: true });
    await flushPromises();
    expect(save.mock.calls[0]?.[0]).toMatchObject({
      serverId: 's1',
      remotePath: entry.path,
      revision: 'rev1',
    });
    expect(await save.mock.calls[0]?.[0].file.text()).toBe('a: 2\r\n');
    expect(w.emitted('saved')).toHaveLength(1);
    view.dispatch({ changes: { from: 0, to: 5, insert: '' } });
    await w.get('.cm-content').trigger('keydown', { key: 's', metaKey: true });
    await flushPromises();
    expect(save.mock.calls[1]?.[0].revision).toBe('rev2');
    expect(save.mock.calls[1]?.[0].file.size).toBe(0);
    expect(w.text()).toContain('远端已修改');
    expect(w.text()).toContain('未保存');
    await w.get('[aria-label="返回目录"]').trigger('click');
    expect(w.emitted('back')).toBeUndefined();
    confirm.mock.calls[0]?.[0].onOk?.();
    expect(w.emitted('back')).toHaveLength(1);
  } finally {
    w.unmount();
  }
});

it('旧 Agent 可以查看源码，不能保存或执行 HTML', async () => {
  read.mockResolvedValue({
    blob: new Blob(['<img src="test">']),
    revision: '',
  });
  const w = open({ name: 'index.html' });
  try {
    await flushPromises();
    expect(w.text()).toContain('请升级');
    expect(w.find('img').exists()).toBe(false);
    expect(w.find('.ant-btn-primary').exists()).toBe(false);
    expect(w.get('.cm-content').text()).toContain('<img');
  } finally {
    w.unmount();
  }
});

it('过大文件不发起预览请求', async () => {
  const w = open({ size: maxPreview + 1 });
  try {
    await flushPromises();
    expect(w.text()).toContain('8 MB');
    expect(read).not.toHaveBeenCalled();
  } finally {
    w.unmount();
  }
});

it('按文件头预览图片，关闭即释放对象地址', async () => {
  const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test');
  const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(vi.fn());
  read.mockResolvedValue({
    blob: new Blob([Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10)]),
    revision: 'hash',
  });
  const w = open();
  try {
    await flushPromises();
    expect(create.mock.calls[0]?.[0]).toMatchObject({ type: 'image/png' });
    expect(w.get('img').attributes('src')).toBe('blob:test');
    expect(w.find('.ant-btn-primary').exists()).toBe(false);
  } finally {
    w.unmount();
  }
  expect(revoke).toHaveBeenCalledWith('blob:test');
});
