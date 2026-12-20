<script setup lang="ts">
import { closeKite, heartbeatKite, openKite } from '#/api/k8s-management';

import PluginFrame from '../plugin-frame.vue';

defineProps<{ id: string }>();
const emit = defineEmits<{ back: []; opened: [name: string] }>();
const api = { open: openKite, heartbeat: heartbeatKite, close: closeKite };
function prepareKitePreferences(locale: string, theme: string) {
  localStorage.setItem('i18nextLng', locale === 'zh-CN' ? 'zh' : 'en');
  localStorage.setItem('vite-ui-theme', theme);
  // The embedded instance has no global settings access. Suppress Kite's
  // overview setup wizard before it requests the four admin endpoints.
  localStorage.setItem('settings-hint-dismissed', 'true');
  const themes = new Set([
    'classic',
    'cyberpunk',
    'github',
    'matrix',
    'monokai',
    'solarized',
  ]);
  for (const key of ['log-viewer-theme', 'terminal-theme']) {
    const saved = localStorage.getItem(key);
    if (!saved || themes.has(saved)) continue;
    if (
      key === 'log-viewer-theme' &&
      !localStorage.getItem('ezdp:log-viewer-theme')
    ) {
      localStorage.setItem('ezdp:log-viewer-theme', saved);
    }
    localStorage.setItem(key, 'classic');
  }
}
</script>
<template>
  <PluginFrame
    :id="id"
    name="Kite"
    :api="api"
    :prepare="prepareKitePreferences"
    @back="emit('back')"
    @opened="emit('opened', $event)"
  />
</template>
