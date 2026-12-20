<script setup lang="ts">
import type { ViewUpdate } from '@codemirror/view';

import type { TextFile } from './file-content';

import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
} from 'vue';
import { Codemirror } from 'vue-codemirror';

import { usePreferences } from '@vben/preferences';

import { oneDark } from '@codemirror/theme-one-dark';
import { EditorView } from '@codemirror/view';
import { Button, message, Modal, Spin } from 'ant-design-vue';
import {
  ArrowLeft,
  Download,
  FileQuestion,
  Pencil,
  RefreshCw,
  Save,
  WrapText,
  ZoomIn,
  ZoomOut,
} from 'lucide-vue-next';

import { ServerManagementApi } from '#/api/server-management';

import { decodeText, encodeText, imageType, maxPreview } from './file-content';
import { languageFor } from './file-language';
import { saveFile as downloadBlob } from './file-transfers';

const props = defineProps<{
  downloading: boolean;
  entry: ServerManagementApi.FileEntry;
  serverId: string;
}>();
const emit = defineEmits<{ back: []; download: []; saved: [] }>();
const { entry, serverId } = props;
const { isDark } = usePreferences();
const original = shallowRef<TextFile>();
const revision = ref('');
const draft = ref('');
const image = ref('');
const fullSize = ref(false);
const dimensions = ref('');
const size = ref(entry.size);
const loading = ref(false);
const editing = ref(false);
const saving = ref(false);
const problem = ref('');
const wrap = ref(false);
const cursor = ref('行 1，列 1');
const editor = shallowRef<EditorView>();
const back = ref<HTMLButtonElement>();
const language = languageFor(entry.name);
const dirty = computed(
  () => !!original.value && draft.value !== original.value.text,
);
const locked = computed(() => saving.value || loading.value);
const readOnlyReason = computed(() => {
  if (!original.value) return '';
  if (original.value.eol === 'mixed') return '文件包含多种换行符，仅支持预览。';
  if (!revision.value)
    return '当前连接仅支持预览，请升级 ServerAgent 后重新打开。';
  return '';
});
const extensions = computed(() => [
  language.extension,
  ...(isDark.value ? [oneDark] : []),
  ...(wrap.value ? [EditorView.lineWrapping] : []),
  EditorView.contentAttributes.of({
    'aria-label': entry.name,
    tabindex: '0',
    spellcheck: 'false',
  }),
]);
const controller = new AbortController();

function describeError(error: unknown, fallback: string) {
  if (error && typeof error === 'object' && 'message' in error && error.message)
    return String(error.message);
  return fallback;
}

async function load() {
  if (locked.value) return;
  if (entry.mode && !entry.mode.startsWith('-')) {
    problem.value = '仅支持预览普通文件，不能直接打开链接或设备。';
    return;
  }
  if (entry.size > maxPreview) {
    problem.value = '文件超过 8 MB，请下载后查看。';
    return;
  }
  loading.value = true;
  problem.value = '';
  try {
    const result = await ServerManagementApi.previewFile(
      { remotePath: entry.path, serverId },
      controller.signal,
    );
    if (result.blob.size > maxPreview)
      throw new Error('文件超过 8 MB，请下载后查看。');
    const bytes = new Uint8Array(await result.blob.arrayBuffer());
    if (controller.signal.aborted) return;
    const mime = imageType(bytes);
    const text = mime ? undefined : decodeText(bytes);
    if (image.value) URL.revokeObjectURL(image.value);
    image.value = mime
      ? URL.createObjectURL(result.blob.slice(0, result.blob.size, mime))
      : '';
    fullSize.value = false;
    dimensions.value = '';
    size.value = bytes.length;
    revision.value = result.revision;
    editing.value = false;
    original.value = text;
    draft.value = text?.text ?? '';
  } catch (error) {
    if (!controller.signal.aborted)
      problem.value = describeError(
        error,
        '读取失败，请检查权限和连接后重试。',
      );
  } finally {
    loading.value = false;
  }
}

function discardThen(action: () => void) {
  if (saving.value) return;
  if (!dirty.value) return action();
  Modal.confirm({
    title: '放弃未保存的修改？',
    content: entry.path,
    okText: '放弃修改',
    okType: 'danger',
    cancelText: '继续编辑',
    onOk: action,
  });
}

function downloadDraft() {
  downloadBlob(new Blob([draft.value]), `${entry.name}.draft`);
}

function requestBack() {
  discardThen(() => emit('back'));
}
defineExpose({ discardThen, requestBack });

function startEdit() {
  editing.value = true;
  nextTick(() => editor.value?.focus());
}

function updateCursor(update: ViewUpdate) {
  const pos = update.state.selection.main.head;
  const line = update.state.doc.lineAt(pos);
  cursor.value = `行 ${line.number}，列 ${pos - line.from + 1}`;
}

async function save() {
  if (
    !original.value ||
    !editing.value ||
    !dirty.value ||
    locked.value ||
    readOnlyReason.value
  )
    return;
  problem.value = '';
  saving.value = true;
  try {
    const file = encodeText(entry.name, original.value, draft.value);
    const submitted = draft.value;
    const result = await ServerManagementApi.saveFile({
      serverId,
      remotePath: entry.path,
      revision: revision.value,
      file,
    });
    original.value = { ...original.value, text: submitted };
    revision.value = result.revision;
    size.value = file.size;
    message.success('已保存到服务器');
    emit('saved');
  } catch (error) {
    problem.value = describeError(
      error,
      '无法确认是否保存成功，请保留草稿并重新读取。',
    );
  } finally {
    saving.value = false;
    nextTick(() => editor.value?.focus());
  }
}

function keydown(event: KeyboardEvent) {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
    event.preventDefault();
    void save();
  }
}

function preventLoss(event: BeforeUnloadEvent) {
  if (dirty.value) {
    event.preventDefault();
    event.returnValue = '';
  }
}

function imageLoaded(event: Event) {
  const el = event.target as HTMLImageElement;
  dimensions.value = `${el.naturalWidth} × ${el.naturalHeight}`;
}

onMounted(() => {
  back.value?.focus();
  window.addEventListener('beforeunload', preventLoss);
  void load();
});
onBeforeUnmount(() => {
  controller.abort();
  window.removeEventListener('beforeunload', preventLoss);
  if (image.value) URL.revokeObjectURL(image.value);
});
</script>

<template>
  <section class="preview" aria-label="文件预览" @keydown.capture="keydown">
    <header>
      <button
        ref="back"
        class="icon"
        aria-label="返回目录"
        title="返回目录"
        :disabled="saving"
        @click="requestBack"
      >
        <ArrowLeft />
      </button>
      <div class="file" :title="entry.path">
        <strong>{{ entry.name }}</strong>
        <span>{{ entry.path }}</span>
      </div>
      <div class="tools">
        <button
          v-if="original"
          class="icon"
          :aria-pressed="wrap"
          aria-label="自动换行"
          title="自动换行"
          @click="wrap = !wrap"
        >
          <WrapText />
        </button>
        <button
          v-if="image"
          class="icon"
          :aria-pressed="fullSize"
          :title="fullSize ? '适应窗口' : '原始尺寸'"
          @click="fullSize = !fullSize"
        >
          <ZoomOut v-if="fullSize" /><ZoomIn v-else />
        </button>
        <button
          class="icon"
          aria-label="重新读取"
          title="重新读取"
          :disabled="locked"
          @click="discardThen(load)"
        >
          <RefreshCw />
        </button>
        <button
          class="icon"
          aria-label="下载服务器文件"
          title="下载服务器文件"
          :disabled="locked || downloading"
          @click="emit('download')"
        >
          <Download />
        </button>
        <template v-if="original && !readOnlyReason">
          <Button
            v-if="!editing"
            type="primary"
            :disabled="locked"
            @click="startEdit"
          >
            <template #icon><Pencil :size="15" /></template>编辑
          </Button>
          <Button
            v-else
            type="primary"
            title="保存到服务器 (Ctrl / ⌘ + S)"
            :loading="saving"
            :disabled="!dirty || locked"
            @click="save"
          >
            <template #icon><Save :size="15" /></template>保存
          </Button>
        </template>
      </div>
    </header>
    <div v-if="problem && (original || image)" class="alert" role="alert">
      <span>{{ problem }}</span>
      <button v-if="dirty" @click="downloadDraft">下载草稿</button>
    </div>
    <div v-if="readOnlyReason" class="reason">{{ readOnlyReason }}</div>
    <div class="canvas" :class="{ editing }">
      <div v-if="loading && !original && !image" class="state">
        <Spin />正在读取文件
      </div>
      <Codemirror
        v-else-if="original"
        v-model="draft"
        :extensions="extensions"
        :disabled="!editing || locked"
        :placeholder="editing ? '输入内容…' : '空文件'"
        @ready="editor = $event.view"
        @update="updateCursor"
      />
      <div v-else-if="image" class="image" :class="{ full: fullSize }">
        <img
          :src="image"
          :alt="entry.name"
          @load="imageLoaded"
          @error="problem = '图片解码失败，请下载原文件查看。'"
        />
      </div>
      <div v-else class="state" role="alert">
        <FileQuestion :size="34" />
        {{ problem }}
        <Button :loading="downloading" @click="emit('download')">
          下载文件
        </Button>
      </div>
    </div>
    <footer>
      <strong role="status" :class="{ dirty }">{{
        loading
          ? '读取中'
          : saving
            ? '保存中'
            : dirty
              ? '未保存'
              : editing
                ? '已同步'
                : '只读预览'
      }}</strong>
      <span>{{ size.toLocaleString() }} B</span>
      <template v-if="original">
        <span>{{ language.label }}</span>
        <span>UTF-8{{ original.bom ? ' BOM' : '' }}</span>
        <span>{{ original.eol === 'mixed' ? '混合换行' : original.eol }}</span>
        <span class="cursor">{{ cursor }}</span>
      </template>
      <span v-if="image">{{ dimensions }}</span>
    </footer>
  </section>
</template>

<style scoped>
.preview {
  --mono: 'SFMono-Regular', consolas, 'Liberation Mono', monospace;
  --quiet: hsl(var(--muted-foreground));
  --brand: hsl(var(--primary));

  display: flex;
  flex-direction: column;
  gap: 10px;
  height: 100%;
  min-height: 320px;
  padding: 12px 16px 14px;
  color: hsl(var(--foreground));
}

header,
.tools,
.tools :deep(.ant-btn),
footer,
.alert {
  display: flex;
  gap: 8px;
  align-items: center;
}

.file {
  flex: 1;
  min-width: 0;
}

.file strong,
.file span {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: pre;
}

.file span {
  margin-top: 3px;
  font: 12px var(--mono);
  color: var(--quiet);
}

.tools {
  gap: 4px;
}

button {
  cursor: pointer;
}

button:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

button:focus-visible {
  outline: 2px solid var(--brand);
  outline-offset: 1px;
}

.icon {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  color: var(--quiet);
  border-radius: 6px;
}

.icon :deep(svg) {
  width: 17px;
  height: 17px;
}

.icon:hover,
.icon[aria-pressed='true'] {
  color: var(--brand);
  background: hsl(var(--primary) / 9%);
}

.canvas {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: hidden;
  border: 1px solid hsl(var(--border));
  border-radius: 9px;
}

.canvas.editing {
  border-color: var(--brand);
}

.canvas :deep(.cm-editor) {
  height: 100%;
  font-size: 13px;
  outline: none;
}

.canvas :deep(.cm-scroller) {
  overscroll-behavior: contain;
  font-family: var(--mono);
  line-height: 1.65;
}

.canvas :deep(.cm-content) {
  padding: 10px 0;
}

.canvas :deep(.cm-line) {
  padding: 0 14px;
}

.canvas :deep(.cm-gutters) {
  color: var(--quiet);
  background: hsl(var(--muted));
  border-color: hsl(var(--border));
}

.canvas :deep(.cm-lineNumbers .cm-gutterElement) {
  min-width: 44px;
  padding: 0 10px;
}

.canvas :deep(.cm-activeLineGutter) {
  color: var(--brand);
  background: hsl(var(--primary) / 12%);
}

.state,
.image {
  display: flex;
  height: 100%;
  overflow: auto;
}

.state {
  flex-direction: column;
  gap: 14px;
  align-items: center;
  justify-content: center;
  padding: 24px;
  color: var(--quiet);
  text-align: center;
}

.image {
  background: repeating-conic-gradient(
      hsl(var(--muted)) 0 25%,
      transparent 0 50%
    )
    0 0/20px 20px;
}

.image img {
  flex: none;
  max-width: 100%;
  max-height: 100%;
  margin: auto;
  object-fit: contain;
}

.image.full img {
  max-width: none;
  max-height: none;
}

footer {
  flex-wrap: wrap;
  gap: 5px 14px;
  font: 12px var(--mono);
  color: var(--quiet);
}

footer strong {
  font-family: var(--font-sans);
  font-weight: 500;
  color: var(--brand);
}

footer strong.dirty {
  color: #bf7913;
}

.cursor {
  margin-left: auto;
}

.reason,
.alert {
  padding: 7px 12px;
  font-size: 13px;
  border-radius: 6px;
}

.reason {
  background: hsl(var(--muted));
}

.alert {
  justify-content: space-between;
  color: #d64b43;
  overflow-wrap: anywhere;
  background: #dc434312;
}

.alert button {
  flex: none;
  text-decoration: underline;
}

@container (max-width: 600px) {
  header {
    flex-wrap: wrap;
  }

  .file {
    flex-basis: calc(100% - 44px);
  }

  .tools {
    margin-left: auto;
  }

  .cursor {
    display: none;
  }
}
</style>
