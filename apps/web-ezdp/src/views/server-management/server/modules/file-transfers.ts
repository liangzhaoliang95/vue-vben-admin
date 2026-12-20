import { computed, ref } from 'vue';

import { message, Modal } from 'ant-design-vue';

import { ServerManagementApi } from '#/api/server-management';

type Entry = ServerManagementApi.FileEntry;

export function childPath(directory: string, name: string) {
  return `${directory.replace(/\/$/, '')}/${name}`;
}

export function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  // 浏览器可能要到下一个任务才开始读取 Blob。
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function useFileTransfers(
  serverId: string,
  refresh: (path: string) => void,
) {
  const transfer = ref<{
    direction: 'download' | 'upload';
    index: number;
    name: string;
    percent: number;
    total: number;
  }>();
  const failures = ref<string[]>([]);
  const busy = computed(() => !!transfer.value);
  const progress = computed(() => {
    const task = transfer.value;
    if (!task) return '';
    if (task.direction === 'download') {
      return task.percent ? `下载中 ${task.percent}%` : '正在从服务器读取';
    }
    return task.percent === 100 ? '正在写入服务器' : `上传中 ${task.percent}%`;
  });

  async function download(entry: Entry) {
    if (busy.value) return;
    failures.value = [];
    transfer.value = {
      direction: 'download',
      index: 1,
      name: entry.name,
      percent: 0,
      total: 1,
    };
    try {
      const blob = await ServerManagementApi.downloadFile(
        { remotePath: entry.path, serverId },
        (percent) => {
          if (transfer.value) transfer.value.percent = percent;
        },
      );
      saveFile(blob, entry.name);
      message.success(`已交给浏览器下载 · ${entry.name}`);
    } catch (error) {
      failures.value = [failureMessage(entry.name, error)];
    } finally {
      transfer.value = undefined;
    }
  }

  async function upload(files: File[], path: string) {
    if (busy.value) return;
    failures.value = [];
    // 每批串行发送，固定最初选定的目录，浏览其他目录不会改变目的地。
    for (const [index, file] of files.entries()) {
      transfer.value = {
        direction: 'upload',
        index: index + 1,
        name: file.name,
        percent: 0,
        total: files.length,
      };
      try {
        await ServerManagementApi.uploadFile(
          serverId,
          childPath(path, file.name),
          file,
          (percent) => {
            if (transfer.value) transfer.value.percent = percent;
          },
        );
      } catch (error) {
        failures.value.push(failureMessage(file.name, error));
      }
    }
    transfer.value = undefined;
    const count = files.length - failures.value.length;
    if (count) {
      message.success(`已上传 ${count} 个文件到 ${path}`);
      refresh(path);
    }
  }

  function selectFiles(files: File[], path: string, entries: Entry[]) {
    if (files.length === 0 || busy.value) return;
    const existing = new Map(entries.map((entry) => [entry.name, entry]));
    const names = new Set(files.map((file) => file.name));
    if (names.size !== files.length) {
      message.warning('所选文件中存在同名文件，请分批上传');
      return;
    }
    const conflicts = files.filter((file) => existing.has(file.name));
    if (conflicts.some((file) => existing.get(file.name)?.isDir)) {
      message.warning('存在同名文件夹，请改名后再上传');
      return;
    }
    if (conflicts.length === 0) {
      void upload(files, path);
      return;
    }
    Modal.confirm({
      title: `覆盖 ${conflicts.length} 个同名文件？`,
      content: `目标目录 ${path} 中的 ${conflicts
        .slice(0, 3)
        .map((file) => file.name)
        .join('、')}${conflicts.length > 3 ? ' 等文件' : ''} 将被替换。`,
      okText: '覆盖并上传',
      okType: 'danger',
      cancelText: '取消',
      onOk: () => {
        void upload(files, path);
      },
    });
  }

  return { busy, download, failures, progress, selectFiles, transfer };
}

function failureMessage(name: string, error: unknown) {
  const reason =
    error && typeof error === 'object' && 'message' in error
      ? String(error.message)
      : '传输失败，请检查连接后重试';
  return `${name} · ${reason}`;
}
