<script setup lang="ts">
import type { KiteSession } from '#/api/k8s-management';

import {
  onActivated,
  onBeforeUnmount,
  onDeactivated,
  onMounted,
  ref,
} from 'vue';

import { useBusinessStore } from '@vben/stores';

import { Alert, Button, Spin } from 'ant-design-vue';

import { closeKite, heartbeatKite, openKite } from '#/api/k8s-management';
import MFAVerify from '#/components/mfa-verify/index.vue';

const props = defineProps<{ id: string }>();
defineEmits(['back']);
const session = ref<KiteSession>();
const loading = ref(false);
const failure = ref('');
const business = useBusinessStore();
let generation = 0;
let timer: ReturnType<typeof setTimeout>;
function disconnect() {
  generation++;
  clearTimeout(timer);
  loading.value = false;
  const old = session.value;
  session.value = undefined;
  if (old) void closeKite(old.session, props.id).catch(() => {});
}
function scheduleHeartbeat(key: string, role: number, current: number) {
  timer = setTimeout(async () => {
    const valid = await heartbeatKite(key, role).catch(() => false);
    if (generation !== current) return;
    if (valid) scheduleHeartbeat(key, role, current);
    else {
      disconnect();
      failure.value = '会话已失效或连接中断，请重新连接。';
    }
  }, 25_000);
}
function prepareKitePreferences() {
  if (!localStorage.getItem('i18nextLng'))
    localStorage.setItem('i18nextLng', 'zh');
  if (!localStorage.getItem('vite-ui-theme'))
    localStorage.setItem('vite-ui-theme', 'system');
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

async function connect() {
  if (loading.value) return;
  disconnect();
  const current = generation;
  const role = business.currentRoleId;
  if (!role) {
    failure.value = '请先选择业务线角色。';
    return;
  }
  loading.value = true;
  failure.value = '';
  try {
    const verified = await mfa.value?.checkMFA();
    if (current !== generation) return;
    if (!verified) {
      failure.value = '需要完成动态验证码验证才能进入集群。';
      return;
    }
    prepareKitePreferences();
    const result = await openKite(props.id, role);
    if (generation === current) {
      session.value = result;
      scheduleHeartbeat(result.session, role, current);
    } else {
      await closeKite(result.session, props.id);
    }
  } catch (error) {
    if (generation !== current) return;
    const response = (error as { response?: { data?: { message?: string } } })
      .response;
    failure.value =
      response?.data?.message || 'Kite 启动失败，请检查 Docker 及集群连接。';
  } finally {
    if (current === generation) loading.value = false;
  }
}
onMounted(connect);
onActivated(() => {
  if (!session.value && !loading.value && !failure.value) void connect();
});
onDeactivated(disconnect);
onBeforeUnmount(disconnect);
const mfa = ref<InstanceType<typeof MFAVerify>>();
</script>
<template>
  <div class="bg-card overflow-hidden rounded-lg">
    <MFAVerify ref="mfa" @open-settings="$router.push('/profile')" />
    <div class="flex items-center gap-3 border-b px-4 py-2">
      <Button @click="$emit('back')">← 集群列表</Button>
      <strong class="mr-auto truncate">{{ session?.name }}</strong>
      <Button :loading="loading" @click="connect">重新连接</Button>
    </div>
    <div v-if="loading" class="flex items-center justify-center gap-3 p-16">
      <Spin />正在启动 Kite…
    </div>
    <Alert v-else-if="failure" type="error" show-icon :message="failure" />
    <iframe
      v-else-if="session"
      :src="session.path"
      :title="`${session.name} · Kite`"
      class="block w-full border-0"
      style="
        height: calc(100dvh - 192px);
        min-height: 480px;
        color-scheme: light dark;
      "
      allow="clipboard-read; clipboard-write"
    ></iframe>
  </div>
</template>
