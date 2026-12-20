import type { Component, InjectionKey } from 'vue';

import {
  inject,
  onActivated,
  onBeforeUnmount,
  onMounted,
  provide,
  shallowReactive,
  watch,
} from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { preferences } from '@vben/preferences';
import { useAccessStore, useBusinessStore, useTabbarStore } from '@vben/stores';

interface Workspace {
  component: Component;
  props: Record<string, unknown>;
  expiry?: ReturnType<typeof setTimeout>;
}
const register: InjectionKey<(path: string, workspace: Workspace) => void> =
  Symbol('plugin-tabs');

export function usePluginTab(
  id: string,
  component: Component,
  props: Record<string, unknown>,
) {
  const open = inject(register);
  const route = useRoute();
  const path = route.fullPath;
  function activate() {
    if (id && path === route.fullPath) open?.(path, { component, props });
  }
  onMounted(activate);
  onActivated(activate);
}

// KeepAlive 会把页面移出文档，导致浏览器丢弃 iframe。工作区始终挂在布局内。
export function providePluginTabs() {
  const route = useRoute();
  const router = useRouter();
  const tabs = useTabbarStore();
  const access = useAccessStore();
  const business = useBusinessStore();
  const frames = shallowReactive(new Map<string, Workspace>());
  function remove(path: string) {
    clearTimeout(frames.get(path)?.expiry);
    frames.delete(path);
  }
  function clear() {
    for (const path of frames.keys()) remove(path);
  }
  provide(register, (path, workspace) => {
    if (!frames.has(path)) frames.set(path, workspace);
  });
  watch(
    [
      () => route.fullPath,
      () => tabs.tabs.map((tab) => tab.fullPath),
      () => tabs.renderRouteView,
      () => preferences.tabbar.enable,
    ],
    () => {
      const opened = new Set(tabs.tabs.map((tab) => tab.fullPath));
      for (const [path, frame] of frames) {
        if (path === route.fullPath && tabs.renderRouteView) {
          clearTimeout(frame.expiry);
          frame.expiry = undefined;
        } else if (
          path === route.fullPath ||
          !preferences.tabbar.enable ||
          !opened.has(path)
        ) {
          remove(path);
        } else {
          frame.expiry ??= setTimeout(() => remove(path), 15 * 60_000);
        }
      }
    },
  );
  watch(
    [
      () => business.currentBusinessLineId,
      () => business.currentRoleId,
      () => access.loginExpired,
      () => !!access.accessToken,
    ],
    () => {
      const active = frames.has(route.fullPath);
      clear();
      if (active) void router.replace({ path: route.path });
    },
    { flush: 'sync' },
  );
  onBeforeUnmount(clear);
  return { frames, route };
}
