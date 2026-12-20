<script setup lang="ts">
import type { PluginSession } from '#/api/plugin-session';

import {
  onActivated,
  onBeforeUnmount,
  onDeactivated,
  onMounted,
  ref,
} from 'vue';

import { preferences } from '@vben/preferences';
import { useBusinessStore } from '@vben/stores';

import { Alert, Button, Spin } from 'ant-design-vue';

import MFAVerify from '#/components/mfa-verify/index.vue';

const props = defineProps<{
  api: {
    close: (key: string, id: string) => Promise<void>;
    heartbeat: (key: string, role: number) => Promise<boolean>;
    open: (id: string, role: number) => Promise<PluginSession>;
  };
  id: string;
  name: string;
  prepare?: (locale: string, theme: string) => void;
}>();
const emit = defineEmits<{ back: []; opened: [name: string] }>();
const session = ref<PluginSession & { locale: string; theme: string }>();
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
  if (old) void props.api.close(old.session, props.id).catch(() => {});
}
function scheduleHeartbeat(key: string, role: number, current: number) {
  timer = setTimeout(async () => {
    const valid = await props.api.heartbeat(key, role).catch(() => false);
    if (generation !== current) return;
    if (valid) scheduleHeartbeat(key, role, current);
    else {
      disconnect();
      failure.value = '会话已失效或连接中断，请重新连接。';
    }
  }, 25_000);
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
      failure.value = '需要完成动态验证码验证才能进入管理页面。';
      return;
    }
    // Snapshot once per activation. Changing preferences must not reload an active editor.
    const locale = preferences.app.locale.startsWith('zh') ? 'zh-CN' : 'en';
    const mode = preferences.theme.mode;
    const theme = mode === 'auto' ? 'system' : mode;
    props.prepare?.(locale, theme);
    const result = await props.api.open(props.id, role);
    if (generation === current) {
      emit('opened', result.name);
      session.value = { ...result, locale, theme };
      scheduleHeartbeat(result.session, role, current);
    } else {
      await props.api.close(result.session, props.id);
    }
  } catch (error) {
    if (generation !== current) return;
    const response = (error as { response?: { data?: { message?: string } } })
      .response;
    failure.value =
      response?.data?.message ||
      `${props.name} 启动失败，请检查 Docker 及资产配置。`;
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
      <Button v-if="!$slots.default" @click="$emit('back')">← 返回列表</Button>
      <strong class="mr-auto truncate">{{ session?.name }}</strong>
      <Button :loading="loading" @click="connect">重新连接</Button>
    </div>
    <div v-if="loading" class="flex items-center justify-center gap-3 p-16">
      <Spin />正在启动 {{ name }}…
    </div>
    <Alert v-else-if="failure" type="error" show-icon :message="failure" />
    <slot v-else-if="session" :session="session">
      <iframe
        :data-ezdp-locale="session.locale"
        :data-ezdp-theme="session.theme"
        :src="session.path"
        :title="`${session.name} · ${name}`"
        class="block w-full border-0"
        style="
          height: calc(100dvh - 192px);
          min-height: 480px;
          color-scheme: light dark;
        "
        allow="clipboard-read; clipboard-write"
      ></iframe>
    </slot>
  </div>
</template>
