import { flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h, nextTick } from 'vue';
import { createMemoryHistory, createRouter, useRoute } from 'vue-router';

import { useBusinessStore, useTabbarStore } from '@vben/stores';

import { createPinia } from 'pinia';
import { expect, it, vi } from 'vitest';

import PluginFrame from '#/views/server-management/plugin-frame.vue';

import { providePluginTabs, usePluginTab } from './plugin-tabs';

vi.mock('#/components/mfa-verify/index.vue', () => ({
  default: { template: '<div />', methods: { checkMFA: () => true } },
}));

it('切换资产保持 iframe 和心跳，关闭、超时和身份切换释放工作区', async () => {
  const api = {
    open: vi.fn(async (id: string) => ({
      session: id,
      name: id,
      path: 'about:blank',
    })),
    heartbeat: vi.fn(async () => true),
    close: vi.fn(async () => {}),
  };
  const Detail = defineComponent({
    setup() {
      const id = String(useRoute().query.asset || '');
      usePluginTab(id, PluginFrame, { id, api, name: 'DBX' });
      return () => h('div');
    },
  });
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/db', name: 'db', component: Detail }],
  });
  const pinia = createPinia();
  const tabs = useTabbarStore(pinia);
  const business = useBusinessStore(pinia);
  business.currentRoleId = 1;
  async function visit(asset: string) {
    await router.push({ path: '/db', query: { asset } });
    tabs.addTab(router.currentRoute.value);
    await flushPromises();
  }
  await visit('a');
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const wrapper = mount(
    {
      setup: providePluginTabs,
      template: `<div v-for="[path, frame] in frames" v-show="route.fullPath === path" :key="path">
      <component :is="frame.component" v-bind="frame.props"/>
    </div><RouterView :key="route.fullPath"/>`,
    },
    { attachTo: document.body, global: { plugins: [pinia, router] } },
  );
  try {
    await flushPromises();
    const first = wrapper.get('iframe').element;
    await visit('b');
    expect(first.isConnected).toBe(true);
    expect(wrapper.findAll('iframe')).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(25_000);
    expect(api.heartbeat).toHaveBeenCalledTimes(2);
    await visit('a');
    expect(wrapper.get('iframe').element).toBe(first);
    expect(api.open).toHaveBeenCalledTimes(2);
    tabs.tabs.splice(1, 1);
    await nextTick();
    expect(api.close).toHaveBeenCalledWith('b', 'b');
    await visit('c');
    await vi.advanceTimersByTimeAsync(15 * 60_000);
    expect(first.isConnected).toBe(false);
    expect(wrapper.findAll('iframe')).toHaveLength(1);
    await visit('a');
    expect(api.open).toHaveBeenCalledTimes(4);
    business.currentRoleId = 2;
    await flushPromises();
    expect(wrapper.findAll('iframe')).toHaveLength(0);
    expect(router.currentRoute.value.fullPath).toBe('/db');
  } finally {
    wrapper.unmount();
    vi.useRealTimers();
  }
});
