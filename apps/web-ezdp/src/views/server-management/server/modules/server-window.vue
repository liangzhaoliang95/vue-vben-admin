<script setup lang="ts">
import type { ServerManagementApi } from '#/api/server-management';

import { computed, onMounted, reactive, ref } from 'vue';

import { useEventListener } from '@vueuse/core';
import { FolderOpen, Network, X } from 'lucide-vue-next';

import WebTerminal from '#/components/web-terminal/index.vue';
import { $t } from '#/locales';

import FileManager from './file-manager.vue';
import PortMappings from './port-mappings.vue';

const props = defineProps<{
  kind: ServerTool;
  offset: number;
  server: ServerManagementApi.Server;
}>();
const emit = defineEmits<{ activate: []; close: [] }>();
const panel = ref<HTMLElement>();
const files = ref<InstanceType<typeof FileManager>>();
const host = computed(
  () =>
    props.server.serverName || props.server.hostname || props.server.serverId,
);
const title = computed(
  () =>
    ({
      files: '文件管理',
      ports: '端口映射',
      terminal: $t('serverManagement.server.terminal'),
    })[props.kind],
);

const defaults = {
  files: { width: 1040, height: 760 },
  ports: { width: 900, height: 680 },
  terminal: { width: 900, height: 600 },
}[props.kind];

const minHeight = props.kind === 'terminal' ? 320 : 380;
const width = clamp(window.innerWidth - 64, 480, defaults.width);
const height = clamp(window.innerHeight - 96, minHeight, defaults.height);
const bounds = reactive({
  width,
  height,
  x: Math.round((window.innerWidth - width) / 2) + props.offset,
  y: Math.round((window.innerHeight - height) / 2) + props.offset,
});

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function fit() {
  bounds.width = clamp(bounds.width, 480, window.innerWidth);
  bounds.height = clamp(bounds.height, minHeight, window.innerHeight);
  bounds.x = clamp(bounds.x, 0, window.innerWidth - bounds.width);
  bounds.y = clamp(bounds.y, 0, window.innerHeight - bounds.height);
}

let gesture:
  | undefined
  | {
      initial: typeof bounds;
      pointerId: number;
      resize: boolean;
      startX: number;
      startY: number;
    };

function start(event: PointerEvent, resize = false) {
  if (event.button !== 0 || gesture) return;
  event.preventDefault();
  if (!panel.value?.contains(document.activeElement)) {
    panel.value?.focus({ preventScroll: true });
  }
  panel.value?.setPointerCapture(event.pointerId);
  gesture = {
    initial: { ...bounds },
    pointerId: event.pointerId,
    resize,
    startX: event.clientX,
    startY: event.clientY,
  };
}

function move(event: PointerEvent) {
  if (!gesture || event.pointerId !== gesture.pointerId) return;
  const { initial, resize, startX, startY } = gesture;
  const dx = event.clientX - startX;
  const dy = event.clientY - startY;
  if (resize) {
    bounds.width = clamp(initial.width + dx, 480, window.innerWidth - bounds.x);
    bounds.height = clamp(
      initial.height + dy,
      minHeight,
      window.innerHeight - bounds.y,
    );
  } else {
    bounds.x = clamp(initial.x + dx, 0, window.innerWidth - bounds.width);
    bounds.y = clamp(initial.y + dy, 0, window.innerHeight - bounds.height);
  }
}

function stop() {
  gesture = undefined;
}

fit();
useEventListener(window, 'resize', () => {
  stop();
  fit();
});
useEventListener(window, 'blur', stop);
onMounted(() => {
  if (props.kind !== 'terminal') panel.value?.focus({ preventScroll: true });
});

function close() {
  if (files.value) files.value.close();
  else emit('close');
}

function escape(event: KeyboardEvent) {
  if (
    props.kind !== 'terminal' &&
    !event.defaultPrevented &&
    !event.isComposing
  ) {
    if (files.value) files.value.escape();
    else emit('close');
  }
}
</script>

<script lang="ts">
export type ServerTool = 'files' | 'ports' | 'terminal';
</script>

<template>
  <section
    ref="panel"
    role="dialog"
    tabindex="-1"
    :aria-label="`${title} — ${host}`"
    class="server-window"
    :class="{ terminal: kind === 'terminal' }"
    :style="{
      left: `${bounds.x}px`,
      top: `${bounds.y}px`,
      width: `${bounds.width}px`,
      height: `${bounds.height}px`,
    }"
    @pointerdown.capture="emit('activate')"
    @focusin="emit('activate')"
    @pointermove="move"
    @lostpointercapture.self="stop"
    @keydown.esc="escape"
  >
    <header class="title-bar" @pointerdown="start($event)">
      <span v-if="kind === 'terminal'" class="lights" aria-hidden="true"></span>
      <FolderOpen v-else-if="kind === 'files'" :size="18" />
      <Network v-else :size="18" />
      <strong>{{ title }}</strong>
      <span class="host" :title="host">{{ host }}</span>
      <button
        type="button"
        :aria-label="`关闭${title}`"
        title="关闭"
        @pointerdown.stop
        @click="close"
      >
        <X :size="16" />
      </button>
    </header>
    <div class="window-content">
      <WebTerminal
        v-if="kind === 'terminal'"
        :server-id="server.serverId"
        :title="host"
        @close="emit('close')"
      />
      <FileManager
        v-else-if="kind === 'files'"
        ref="files"
        :server="server"
        @close="emit('close')"
      />
      <PortMappings v-else :server-id="server.serverId" />
    </div>
    <div class="resize-handle" @pointerdown="start($event, true)"></div>
  </section>
</template>

<style scoped>
.server-window {
  position: absolute;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  color: hsl(var(--foreground));
  pointer-events: auto;
  outline: none;
  background: hsl(var(--background));
  border: 1px solid hsl(var(--border));
  border-radius: 10px;
  box-shadow: 0 10px 38px rgb(0 0 0 / 23%);
}

.title-bar {
  display: flex;
  flex: none;
  gap: 10px;
  align-items: center;
  padding: 7px 10px 7px 16px;
  font-size: 14px;
  white-space: nowrap;
  touch-action: none;
  cursor: move;
  user-select: none;
  background: hsl(var(--muted) / 55%);
  border-bottom: 1px solid hsl(var(--border));
}

.title-bar > svg {
  flex: none;
  color: hsl(var(--primary));
}

.host {
  min-width: 0;
  padding-left: 10px;
  overflow: hidden;
  text-overflow: ellipsis;
  font:
    13px SFMono-Regular,
    consolas,
    monospace;
  color: hsl(var(--muted-foreground));
  border-left: 1px solid hsl(var(--border));
}

.title-bar button {
  display: grid;
  flex: none;
  place-items: center;
  width: 28px;
  height: 28px;
  margin-left: auto;
  cursor: pointer;
  border-radius: 5px;
}

.title-bar button:hover {
  color: white;
  background: #df4545;
}

.window-content {
  flex: 1;
  min-height: 0;
  container-type: inline-size;
  overflow: auto;
  overscroll-behavior: contain;
}

.terminal {
  color: #d4d4d4;
  background: #1e1e1e;
  border-color: #3e3e3e;

  .title-bar {
    background: #2d2d2d;
    border-color: #3e3e3e;
  }

  .host {
    color: inherit;
    border-color: #555;
  }

  .window-content {
    overflow: hidden;
  }
}

.lights {
  flex: none;
  width: 12px;
  height: 12px;
  margin: 0 38px 0 0;
  background: #ff5f57;
  border-radius: 50%;
  box-shadow:
    18px 0 #febc2e,
    36px 0 #28c840;
}

.resize-handle {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 20px;
  height: 20px;
  touch-action: none;
  cursor: se-resize;
  background: linear-gradient(
    135deg,
    transparent 56%,
    currentcolor 56% 62%,
    transparent 62% 72%,
    currentcolor 72% 78%,
    transparent 78%
  );
  opacity: 0.45;
}
</style>
