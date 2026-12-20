import type { RouteLocationNormalizedLoaded } from 'vue-router';

import { useTabbarStore } from '@vben/stores';

export function useAssetTab(
  route: RouteLocationNormalizedLoaded,
  key: 'asset' | 'cluster',
) {
  // RouterView 按完整地址缓存实例，后台实例不能跟随当前路由切换资产。
  const path = route.path;
  const id = String(route.query[key] || '');
  const label = key === 'cluster' ? 'K8s' : '数据库';
  const store = useTabbarStore();

  function syncTitles(rows: { id: string; name: string }[]) {
    const names = new Map(rows.map((row) => [row.id, row.name]));
    let changed = false;
    for (const tab of store.tabs) {
      if (tab.path !== path) continue;
      const asset = tab.query?.[key];
      if (typeof asset !== 'string' || !asset) continue;
      const name = names.get(asset);
      if (!name) continue;
      const title = `${label} · ${name}`;
      if (tab.meta.newTabTitle === title) continue;
      tab.meta.newTabTitle = title;
      changed = true;
    }
    if (changed) store.setUpdateTime();
  }

  return {
    id,
    setTitle: (name: string) => syncTitles([{ id, name }]),
    syncTitles,
  };
}
