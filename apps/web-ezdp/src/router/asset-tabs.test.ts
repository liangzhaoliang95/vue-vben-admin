import { createMemoryHistory, createRouter } from 'vue-router';

import { useTabbarStore } from '@vben/stores';

import { createPinia, setActivePinia } from 'pinia';
import { expect, it } from 'vitest';

import { useAssetTab } from './asset-tabs';

it.each(['asset', 'cluster'] as const)(
  '按 %s 区分资产并复用相同资产的标签',
  async (key) => {
    setActivePinia(createPinia());
    const store = useTabbarStore();
    const path = '/assets';
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path, name: 'assets', component: {} }],
    });
    async function visit(id?: string) {
      await router.push({ path, query: { [key]: id } });
      const route = router.currentRoute.value;
      store.addTab(route);
      return useAssetTab(route, key);
    }
    const list = await visit();
    const first = await visit('a');
    await visit('b');
    list.syncTitles([
      { id: 'a', name: '开发' },
      { id: 'b', name: '测试' },
    ]);
    await visit('a');
    first.setTitle('生产');
    expect(store.tabs).toHaveLength(3);
    expect(store.tabs[0]?.meta.newTabTitle).toBeUndefined();
    expect(store.tabs[1]?.meta.newTabTitle).toContain('生产');
    expect(store.tabs[2]?.meta.newTabTitle).toContain('测试');
  },
);
