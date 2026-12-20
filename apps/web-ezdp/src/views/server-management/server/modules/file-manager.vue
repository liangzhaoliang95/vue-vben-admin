<script setup lang="ts">
import {
  computed,
  defineAsyncComponent,
  nextTick,
  onMounted,
  onUnmounted,
  ref,
  watch,
} from 'vue';

import {
  Button,
  Input,
  message,
  Modal,
  Pagination,
  Popconfirm,
  Spin,
} from 'ant-design-vue';
import dayjs from 'dayjs';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  ChevronRight,
  Copy,
  Download,
  Eye,
  EyeOff,
  File,
  FileArchive,
  FileCode2,
  FileImage,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-vue-next';

import { ServerManagementApi } from '#/api/server-management';
import { copyToClipboard } from '#/utils/clipboard';

import { childPath, useFileTransfers } from './file-transfers';

const props = defineProps<{ server: ServerManagementApi.Server }>();
const emit = defineEmits<{ close: [] }>();
const { serverId } = props.server;
const FilePreview = defineAsyncComponent(() => import('./file-preview.vue'));
type Entry = ServerManagementApi.FileEntry;
const preview = ref<Entry>();
const viewer = ref<InstanceType<typeof FilePreview>>();
const lastTrigger = ref<HTMLElement>();
let lastScroll = 0;

const path = ref('/');
const entries = ref<Entry[]>([]);
const loading = ref(false);
const loaded = ref(false);
const failedPath = ref('');
const search = ref('');
const showHidden = ref(true);
const editPath = ref(false);
const draft = ref('');
const pathInput = ref<HTMLInputElement>();
const crumbBar = ref<HTMLElement>();
const fileInput = ref<HTMLInputElement>();
const listing = ref<HTMLElement>();
const creating = ref(false);
const folderName = ref('');
const saving = ref(false);
const dragDepth = ref(0);
const columns = [
  { key: 'name', title: '名称' },
  { key: 'size', title: '大小' },
  { key: 'modTime', title: '修改时间' },
] as const;
type SortKey = (typeof columns)[number]['key'];
const sortKey = ref<SortKey>('name');
const ascending = ref(true);
const collator = new Intl.Collator('zh-CN', {
  numeric: true,
  sensitivity: 'base',
});
const visible = computed(() => {
  const keyword = search.value.trim().toLowerCase();
  return entries.value
    .filter(
      (item) =>
        (showHidden.value || !item.name.startsWith('.')) &&
        item.name.toLowerCase().includes(keyword),
    )
    .sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      const key = sortKey.value;
      const diff = key === 'name' ? 0 : a[key] - b[key];
      return (
        (diff || collator.compare(a.name, b.name)) * (ascending.value ? 1 : -1)
      );
    });
});
const pageSize = 100;
const page = ref(1);
const pageEntries = computed(() => {
  const start = (page.value - 1) * pageSize;
  return visible.value.slice(start, start + pageSize);
});
watch([search, showHidden, sortKey, ascending, path], () => {
  page.value = 1;
});
watch(page, () => {
  if (listing.value) listing.value.scrollTop = 0;
});
watch(visible, (items) => {
  page.value = Math.min(
    page.value,
    Math.max(1, Math.ceil(items.length / pageSize)),
  );
});
const folderCount = computed(
  () => visible.value.filter((item) => item.isDir).length,
);
const crumbs = computed(() => {
  const parts = path.value.split('/').filter(Boolean);
  return parts.map((name, i) => ({
    name,
    path: `/${parts.slice(0, i + 1).join('/')}`,
  }));
});
const parent = computed(() => crumbs.value.at(-2)?.path ?? '/');
const { busy, download, failures, progress, selectFiles, transfer } =
  useFileTransfers(serverId, refresh);
const canChange = computed(
  () => loaded.value && !loading.value && !saving.value && !busy.value,
);

let request = 0;
let closed = false;
onUnmounted(() => {
  closed = true;
  request++;
});
async function browse(target: string, background = false) {
  const id = ++request;
  loading.value = !background;
  editPath.value = false;
  failedPath.value = '';
  try {
    const result = await ServerManagementApi.listDir({
      path: target,
      serverId,
    });
    if (id !== request) return;
    const next = result.path || target;
    const changed = next !== path.value;
    if (changed) search.value = '';
    path.value = next;
    entries.value = result.entries ?? [];
    loaded.value = true;
    await nextTick();
    if (changed && listing.value) listing.value.scrollTop = 0;
    if (crumbBar.value) crumbBar.value.scrollLeft = crumbBar.value.scrollWidth;
  } catch {
    if (id === request) failedPath.value = target;
  } finally {
    if (id === request) loading.value = false;
  }
}

function refresh(target: string) {
  if (!closed && target === path.value && !loading.value) void browse(target);
}

function sort(key: SortKey) {
  ascending.value = sortKey.value === key ? !ascending.value : key === 'name';
  sortKey.value = key;
}

function startEdit() {
  draft.value = path.value;
  editPath.value = true;
  nextTick(() => pathInput.value?.select());
}

function jump() {
  const value = draft.value.trim();
  if (!value.startsWith('/'))
    return message.warning('请输入以 / 开头的绝对路径');
  const parts: string[] = [];
  for (const part of value.split('/')) {
    if (part === '..') parts.pop();
    else if (part && part !== '.') parts.push(part);
  }
  void browse(`/${parts.join('/')}`);
}

async function copy(value: string) {
  try {
    await copyToClipboard(value);
    message.success('路径已复制');
  } catch {
    message.error('复制失败，请检查剪贴板权限');
  }
}

async function mkdir() {
  const name = folderName.value.trim();
  if (saving.value) return;
  if (!name || name === '.' || name === '..' || name.includes('/')) {
    return message.warning('请输入有效的文件夹名称，不能包含 /');
  }
  if (entries.value.some((entry) => entry.name === name)) {
    return message.warning('当前目录已存在同名文件或文件夹');
  }
  saving.value = true;
  const directory = path.value;
  try {
    await ServerManagementApi.mkdir({
      path: childPath(directory, name),
      serverId,
    });
    message.success('文件夹已创建');
    creating.value = false;
    refresh(directory);
  } catch {
    // 请求拦截器已提示失败原因，保留当前目录和输入。
  } finally {
    saving.value = false;
  }
}

async function remove(entry: Entry) {
  const directory = path.value;
  saving.value = true;
  try {
    await ServerManagementApi.deleteFile({
      path: entry.path,
      recursive: entry.isDir,
      serverId,
    });
    message.success(`已删除 ${entry.name}`);
    refresh(directory);
  } catch {
    // 请求拦截器已提示失败原因，保留当前目录和输入。
  } finally {
    saving.value = false;
  }
}

function choose() {
  const input = fileInput.value;
  if (!input?.files || !canChange.value) return;
  selectFiles([...input.files], path.value, entries.value);
  input.value = '';
}

function drop(event: DragEvent) {
  dragDepth.value = 0;
  const data = event.dataTransfer;
  if (!canChange.value || !data) return;
  if ([...data.items].some((item) => item.webkitGetAsEntry?.()?.isDirectory)) {
    message.warning('请拖入文件，文件夹可打包后上传');
    return;
  }
  selectFiles([...data.files], path.value, entries.value);
}

function openPreview(entry: Entry, event: MouseEvent) {
  lastScroll = listing.value?.scrollTop ?? 0;
  lastTrigger.value = event.currentTarget as HTMLElement;
  preview.value = entry;
}

function backToFiles() {
  preview.value = undefined;
  nextTick(() => {
    if (listing.value) listing.value.scrollTop = lastScroll;
    lastTrigger.value?.focus({ preventScroll: true });
  });
}

function escape() {
  if (preview.value) {
    if (viewer.value) viewer.value.requestBack();
    else backToFiles();
    return;
  }
  close();
}

function close() {
  if (viewer.value) viewer.value.discardThen(closeAfterPreview);
  else closeAfterPreview();
}

function closeAfterPreview() {
  if (!busy.value) return emit('close');
  Modal.confirm({
    title: '文件仍在传输',
    content: '关闭窗口后会继续传输。请保持当前页面打开。',
    okText: '关闭窗口',
    cancelText: '查看进度',
    onOk: () => emit('close'),
  });
}

function sizeText(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  const unit = Math.min(4, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** unit).toFixed(1)} ${['B', 'KB', 'MB', 'GB', 'TB'][unit]}`;
}

function fileIcon(name: string) {
  if (/\.(?:zip|gz|tar|rar|7z|xz)$/i.test(name)) return FileArchive;
  if (/\.(?:jpg|jpeg|png|webp|gif|svg)$/i.test(name)) return FileImage;
  if (/\.(?:sh|json|yaml|yml|conf|xml|js|ts|py|go|toml)$/i.test(name))
    return FileCode2;
  if (/\.(?:log|txt|md|csv)$/i.test(name)) return FileText;
  return File;
}

defineExpose({ close, escape });
onMounted(() => browse('/'));
</script>

<template>
  <FilePreview
    v-if="preview"
    ref="viewer"
    :entry="preview"
    :server-id="serverId"
    :downloading="busy"
    @back="backToFiles"
    @saved="browse(path, true)"
    @download="download(preview)"
  />
  <section
    v-show="!preview"
    class="files"
    @dragover.prevent
    @dragenter.prevent="dragDepth++"
    @dragleave.prevent="dragDepth = Math.max(0, dragDepth - 1)"
    @drop.prevent="drop"
  >
    <div class="path-row">
      <button
        class="tool"
        title="返回上级"
        aria-label="返回上级"
        :disabled="path === '/'"
        @click="browse(parent)"
      >
        <ArrowLeft />
      </button>
      <button
        class="tool"
        title="刷新目录"
        aria-label="刷新目录"
        :disabled="loading"
        @click="browse(path)"
      >
        <RefreshCw />
      </button>
      <form
        v-if="editPath"
        class="address editing"
        @submit.prevent="jump"
        @keydown.esc.stop.prevent="editPath = false"
      >
        <input
          ref="pathInput"
          v-model="draft"
          aria-label="绝对路径"
          placeholder="输入绝对路径，按回车跳转"
        />
        <button class="tool" title="跳转" aria-label="跳转"><Check /></button>
        <button
          type="button"
          class="tool"
          title="取消"
          aria-label="取消"
          @click="editPath = false"
        >
          <X />
        </button>
      </form>
      <nav v-else class="address" aria-label="当前目录">
        <div ref="crumbBar" class="crumbs">
          <button title="根目录" @click="browse('/')">/</button>
          <template v-for="crumb in crumbs" :key="crumb.path">
            <ChevronRight :size="13" />
            <button :title="crumb.path" @click="browse(crumb.path)">
              {{ crumb.name }}
            </button>
          </template>
        </div>
        <button
          class="tool"
          title="编辑路径"
          aria-label="编辑路径"
          @click="startEdit"
        >
          <Pencil />
        </button>
      </nav>
      <button
        class="tool"
        title="复制当前路径"
        aria-label="复制当前路径"
        @click="copy(path)"
      >
        <Copy />
      </button>
    </div>
    <div class="actions">
      <Input
        v-model:value="search"
        class="search"
        allow-clear
        placeholder="搜索当前目录"
        aria-label="搜索当前目录"
      >
        <template #prefix><Search :size="15" /></template>
      </Input>
      <button
        class="tool"
        :aria-pressed="showHidden"
        :title="showHidden ? '隐藏点文件' : '显示隐藏文件'"
        aria-label="显示隐藏文件"
        @click="showHidden = !showHidden"
      >
        <Eye v-if="showHidden" /><EyeOff v-else />
      </button>
      <div class="spacer"></div>
      <Button
        :disabled="!canChange"
        @click="
          folderName = '';
          creating = true;
        "
      >
        <template #icon><FolderPlus :size="16" /></template>新建文件夹
      </Button>
      <input ref="fileInput" type="file" hidden multiple @change="choose" />
      <Button type="primary" :disabled="!canChange" @click="fileInput?.click()">
        <template #icon><Upload :size="16" /></template>上传文件
      </Button>
    </div>
    <div v-if="failedPath" class="notice" role="alert">
      <div>无法打开 {{ failedPath }}{{ loaded ? '，仍显示原目录' : '' }}</div>
      <button @click="browse(failedPath)">重试</button>
    </div>
    <div ref="listing" class="listing" :aria-busy="loading">
      <table>
        <thead>
          <tr>
            <th
              v-for="col in columns"
              :key="col.key"
              :class="col.key"
              :aria-sort="
                col.key === sortKey
                  ? ascending
                    ? 'ascending'
                    : 'descending'
                  : 'none'
              "
            >
              <button @click="sort(col.key)">
                {{ col.title }}
                <component
                  :is="ascending ? ArrowUp : ArrowDown"
                  v-if="sortKey === col.key"
                  :size="14"
                  class="primary"
                />
              </button>
            </th>
            <th class="mode">权限</th>
            <th class="ops">操作</th>
          </tr>
        </thead>
        <tbody v-if="!loading">
          <tr v-for="entry in pageEntries" :key="entry.path">
            <td>
              <button
                v-if="entry.isDir"
                class="filename folder"
                :title="entry.name"
                @click="browse(entry.path)"
              >
                <Folder :size="19" /><span>{{ entry.name }}</span>
              </button>
              <button
                v-else
                class="filename preview-file"
                :title="`预览 ${entry.name}`"
                :aria-label="`预览 ${entry.name}`"
                :disabled="!canChange"
                @click="openPreview(entry, $event)"
              >
                <component :is="fileIcon(entry.name)" :size="18" /><span>{{
                  entry.name
                }}</span>
              </button>
            </td>
            <td class="size">
              {{ entry.isDir ? '—' : sizeText(entry.size) }}
            </td>
            <td
              class="modTime"
              :title="dayjs(entry.modTime).format('YYYY-MM-DD HH:mm:ss')"
            >
              {{ dayjs(entry.modTime).format('YYYY-MM-DD HH:mm') }}
            </td>
            <td class="mode">
              <code>{{ entry.mode }}</code>
            </td>
            <td class="ops">
              <div>
                <button
                  v-if="!entry.isDir"
                  class="tool preview-tool"
                  title="预览与编辑"
                  :aria-label="`预览与编辑 ${entry.name}`"
                  :disabled="!canChange"
                  @click="openPreview(entry, $event)"
                >
                  <Eye />
                </button>
                <button
                  v-if="!entry.isDir"
                  class="tool primary"
                  title="下载"
                  :aria-label="`下载 ${entry.name}`"
                  :disabled="busy"
                  @click="download(entry)"
                >
                  <Download />
                </button>
                <button
                  class="tool"
                  title="复制路径"
                  :aria-label="`复制路径 ${entry.name}`"
                  @click="copy(entry.path)"
                >
                  <Copy />
                </button>
                <Popconfirm
                  :title="
                    entry.isDir ? '删除文件夹及其全部内容？' : '删除此文件？'
                  "
                  ok-text="删除"
                  ok-type="danger"
                  cancel-text="取消"
                  @confirm="remove(entry)"
                >
                  <template #description>
                    <span class="confirm-path">{{ entry.path }}</span>
                  </template>
                  <button
                    class="tool delete"
                    title="删除"
                    :aria-label="`删除 ${entry.name}`"
                    :disabled="!canChange"
                  >
                    <Trash2 />
                  </button>
                </Popconfirm>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
      <div v-if="loading" class="empty"><Spin />正在读取目录</div>
      <div v-else-if="loaded && visible.length === 0" class="empty">
        <FolderOpen :size="34" />
        <template v-if="entries.length > 0">
          未找到匹配项
          <button
            class="primary"
            @click="
              search = '';
              showHidden = true;
            "
          >
            清除筛选
          </button>
        </template>
        <template v-else>
          这个目录还是空的
          <button
            class="primary"
            :disabled="!canChange"
            @click="fileInput?.click()"
          >
            选择文件上传
          </button>
        </template>
      </div>
      <div v-if="dragDepth && canChange" class="drop-target">
        <Upload :size="32" />松开以上传到 {{ path }}
      </div>
    </div>
    <div v-if="transfer" class="transfer" role="status">
      <component
        :is="transfer.direction === 'upload' ? Upload : Download"
        :size="16"
      />
      <div v-if="transfer.total > 1">
        {{ transfer.index }}/{{ transfer.total }}
      </div>
      <strong>{{ transfer.name }}</strong>
      <div>{{ progress }}</div>
      <progress max="100" :value="transfer.percent || undefined"></progress>
    </div>
    <div v-if="failures.length > 0" class="notice" role="alert">
      <div>
        <div v-for="reason in failures" :key="reason">{{ reason }}</div>
      </div>
      <button class="tool" aria-label="关闭错误提示" @click="failures = []">
        <X />
      </button>
    </div>
    <footer>
      <div>
        {{ folderCount }} 个文件夹 · {{ visible.length - folderCount }} 个文件
      </div>
      <div v-if="entries.length !== visible.length">
        共 {{ entries.length }} 项
      </div>
      <div class="spacer"></div>
      <Pagination
        v-if="visible.length > pageSize"
        v-model:current="page"
        simple
        :total="visible.length"
        :page-size="pageSize"
        size="small"
      />
      <div v-else class="hint">点击文件名预览 · 可拖入多个文件上传</div>
    </footer>
  </section>
  <Modal
    v-model:open="creating"
    title="新建文件夹"
    :width="410"
    ok-text="创建"
    cancel-text="取消"
    :confirm-loading="saving"
    :ok-button-props="{ disabled: !folderName.trim() }"
    @ok="mkdir"
  >
    <p class="target">{{ path }}</p>
    <Input
      v-model:value="folderName"
      placeholder="文件夹名称"
      @press-enter="mkdir"
    />
  </Modal>
</template>

<style scoped>
.files,
.target {
  --line: hsl(var(--border));
  --quiet: hsl(var(--muted-foreground));
  --brand: hsl(var(--primary));
  --mono: 'SFMono-Regular', consolas, 'Liberation Mono', monospace;
}

.path-row,
.address,
.crumbs,
.actions,
.filename,
.ops div,
.notice,
.transfer,
footer,
.actions :deep(.ant-btn),
th button {
  display: flex;
  gap: 8px;
  align-items: center;
}

.files {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 12px;
  height: 100%;
  min-height: 320px;
  padding: 12px 16px 14px;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
  color: hsl(var(--foreground));
}

.files :deep(svg) {
  flex-shrink: 0;
}

button {
  cursor: pointer;
}

button:disabled {
  cursor: not-allowed;
  opacity: 0.45;
}

button:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: -2px;
}

.primary,
.preview-file:hover,
.folder:hover {
  color: var(--brand);
}

.spacer,
.address,
.crumbs,
.address input,
.transfer strong {
  flex: 1;
  min-width: 0;
}

.path-row,
.ops div,
.crumbs {
  gap: 3px;
}

.tool {
  display: inline-grid;
  flex: none;
  place-items: center;
  width: 32px;
  height: 32px;
  color: var(--quiet);
  border-radius: 6px;
}

.tool :deep(svg) {
  width: 16px;
  height: 16px;
}

.tool.primary,
.tool:not(:disabled):hover,
.crumbs button:last-child {
  color: var(--brand);
}

.tool:not(:disabled):hover,
.crumbs button:hover {
  background: hsl(var(--primary) / 9%);
}

.tool.delete:not(:disabled):hover {
  color: #dc4343;
  background: #dc434314;
}

.address {
  height: 36px;
  padding: 0 2px 0 7px;
  margin: 0 4px;
  font-family: var(--mono);
  background: hsl(var(--muted) / 55%);
  border: 1px solid var(--line);
  border-radius: 8px;
}

.editing {
  border-color: var(--brand);
}

.address input {
  padding-left: 6px;
  outline: none;
  background: transparent;
}

.crumbs {
  overflow: auto;
  scrollbar-width: thin;
}

.crumbs svg,
.search :deep(svg) {
  color: var(--quiet);
}

.crumbs button {
  flex: none;
  padding: 3px 7px;
  white-space: pre;
  border-radius: 4px;
}

.crumbs button:last-child {
  font-weight: 600;
}

.search {
  width: 240px;
}

.listing {
  flex: 1;
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
  border: 1px solid var(--line);
  border-radius: 9px;
}

table {
  width: 100%;
  table-layout: fixed;
  border-spacing: 0;
}

th,
td {
  height: 43px;
  padding: 0 12px;
  text-align: left;
  white-space: nowrap;
}

th {
  position: sticky;
  top: 0;
  z-index: 1;
  height: 38px;
  font-size: 12px;
  font-weight: 500;
  color: var(--quiet);
  background: hsl(var(--muted));
  box-shadow: inset 0 -1px var(--line);
}

th button {
  gap: 4px;
  height: 100%;
}

th:first-child,
td:first-child {
  padding-left: 16px;
}

tbody tr + tr {
  border-top: 1px solid var(--line);
}

tbody tr:hover {
  background: hsl(var(--primary) / 5%);
}

.size {
  width: 110px;
}

.modTime {
  width: 168px;
}

.mode {
  width: 136px;
}

.mode code {
  font: 12px var(--mono);
}

.ops {
  width: 162px;
  padding-right: 18px;
  text-align: right;
}

.ops div {
  justify-content: end;
  margin-right: -7px;
}

td:not(:first-child),
.filename svg,
footer,
.empty,
.target {
  color: var(--quiet);
}

.filename {
  gap: 10px;
  width: 100%;
  text-align: left;
}

.filename span,
.transfer strong {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: pre;
}

.folder {
  font-weight: 500;
}

.folder svg {
  color: #d99428;
  fill: #f6bd55;
}

.empty,
.drop-target {
  display: flex;
  flex-direction: column;
  gap: 10px;
  align-items: center;
  justify-content: center;
  height: calc(100% - 38px);
}

.drop-target {
  position: absolute;
  inset: 0;
  z-index: 2;
  height: auto;
  padding: 16px;
  color: var(--brand);
  overflow-wrap: anywhere;
  pointer-events: none;
  background: hsl(var(--background) / 96%);
  border: 2px dashed var(--brand);
  border-radius: 10px;
}

.notice,
.transfer {
  padding: 8px 12px;
  border-radius: 6px;
}

.notice {
  justify-content: space-between;
  max-height: 84px;
  overflow: auto;
  color: #d84b42;
  overflow-wrap: anywhere;
  background: #dc434312;
}

.notice button {
  flex: none;
}

.transfer {
  color: var(--brand);
  background: hsl(var(--primary) / 8%);
}

.transfer progress {
  width: 20%;
  height: 6px;
  accent-color: var(--brand);
}

footer {
  gap: 12px;
  padding: 0 2px;
  font-size: 12px;
}

.target,
.confirm-path {
  display: block;
  max-width: min(360px, 70vw);
  overflow-wrap: anywhere;
}

.target {
  margin-bottom: 10px;
  font: 13px var(--mono);
}

@container (max-width: 840px) {
  .mode {
    display: none;
  }
}

@container (max-width: 700px) {
  .modTime,
  .hint,
  .actions .spacer {
    display: none;
  }

  .actions {
    flex-wrap: wrap;
  }

  .search {
    width: calc(100% - 40px);
  }

  .actions :deep(.ant-btn) {
    flex: 1;
    justify-content: center;
  }

  .files {
    gap: 8px;
  }

  th,
  td,
  th:first-child,
  td:first-child {
    padding: 0 6px;
  }

  .size {
    width: 76px;
    font-size: 11px;
  }

  .preview-tool {
    display: none;
  }

  .ops {
    width: 102px;
    padding-right: 10px;
  }

  .ops div {
    gap: 0;
  }

  .filename {
    gap: 6px;
  }

  .transfer progress {
    display: none;
  }
}

@container (max-width: 480px) {
  .size {
    display: none;
  }

  footer {
    flex-wrap: wrap;
    gap: 4px;
  }
}
</style>
