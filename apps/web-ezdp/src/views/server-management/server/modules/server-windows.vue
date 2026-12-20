<script setup lang="ts">
import type { ServerTool } from './server-window.vue';

import type { ServerManagementApi } from '#/api/server-management';

import { onActivated, onDeactivated, ref } from 'vue';

import ServerWindow from './server-window.vue';

interface Panel {
  id: number;
  kind: ServerTool;
  offset: number;
  server: ServerManagementApi.Server;
  zIndex: number;
}

const panels = ref<Panel[]>([]);
const visible = ref(true);
let serial = 0;

function activate(panel: Panel) {
  if (panel.zIndex !== serial) panel.zIndex = ++serial;
}

function open(kind: ServerTool, server: ServerManagementApi.Server) {
  // 只改变层级，不移动 DOM，避免终端和编辑器失去焦点。
  const existing = panels.value.find(
    (panel) => panel.kind === kind && panel.server.serverId === server.serverId,
  );
  if (existing && kind !== 'terminal') {
    activate(existing);
    return;
  }
  panels.value.push({
    id: ++serial,
    kind,
    offset: (panels.value.length % 5) * 28,
    server,
    zIndex: serial,
  });
}

function close(panel: Panel) {
  panels.value = panels.value.filter((item) => item.id !== panel.id);
}

onDeactivated(() => (visible.value = false));
onActivated(() => (visible.value = true));
defineExpose({ open });
</script>

<template>
  <Teleport to="body">
    <div v-show="visible" v-if="panels.length > 0" class="server-windows">
      <ServerWindow
        v-for="panel in panels"
        :key="panel.id"
        :kind="panel.kind"
        :server="panel.server"
        :offset="panel.offset"
        :style="{ zIndex: panel.zIndex }"
        @activate="activate(panel)"
        @close="close(panel)"
      />
    </div>
  </Teleport>
</template>

<style scoped>
/* 将窗口间的置顶限制在独立层内，确保 MFA、覆盖和删除确认始终可操作。 */
.server-windows {
  position: fixed;
  inset: 0;
  z-index: 900;
  pointer-events: none;
}
</style>
