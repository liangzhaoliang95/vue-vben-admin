import { useAccessStore, useBusinessStore } from '@vben/stores';

import { requestClient } from '#/api/request';

export interface PluginSession {
  session: string;
  path: string;
  name: string;
}
export function pluginSession(base: string, kind: string) {
  // A quick return may mount the next page before the previous close completes.
  const closing = new Map<string, Promise<unknown>>();
  // sessionStorage survives reloads but can also be copied to a newly opened
  // tab. Only use the saved handle on the first open after a real reload.
  let firstOpen = true;
  const start = async (id: string, roleId: number) => {
    await closing.get(id)?.catch(() => {});
    const key = `ezdp:${kind}:${roleId}:${id}`;
    const navigation = performance.getEntriesByType('navigation')[0] as
      | PerformanceNavigationTiming
      | undefined;
    const previous =
      firstOpen && navigation?.type === 'reload'
        ? sessionStorage.getItem(key)
        : null;
    firstOpen = false;
    const result = await requestClient.post<PluginSession>(
      `${base}/open`,
      { id, roleId, previous: previous ?? undefined },
      { timeout: 55_000 },
    );
    sessionStorage.setItem(key, result.session);
    return result;
  };
  // One browser document can mount the same route twice during a keep-alive
  // transition. Share the pending request, and release only its last consumer.
  const pending = new Map<string, Promise<PluginSession>>();
  const consumers = new Map<string, number>();
  const open = async (id: string, roleId: number) => {
    const key = JSON.stringify([
      useAccessStore().accessToken,
      useBusinessStore().currentBusinessLineId,
      roleId,
      id,
    ]);
    let request = pending.get(key);
    if (!request) {
      request = start(id, roleId);
      pending.set(key, request);
    }
    try {
      const result = await request;
      consumers.set(result.session, (consumers.get(result.session) ?? 0) + 1);
      return result;
    } finally {
      if (pending.get(key) === request) pending.delete(key);
    }
  };
  const close = async (session: string, id: string) => {
    const count = consumers.get(session) ?? 1;
    if (count > 1) {
      consumers.set(session, count - 1);
      return;
    }
    consumers.delete(session);
    const request = requestClient.post(
      `${base}/close`,
      { session },
      { timeout: 5000 },
    );
    closing.set(id, request);
    try {
      await request;
    } finally {
      if (closing.get(id) === request) closing.delete(id);
    }
  };
  const heartbeat = (session: string, roleId: number) =>
    requestClient.post<boolean>(
      `${base}/heartbeat`,
      { session, roleId },
      { timeout: 10_000 },
    );
  return { open, close, heartbeat };
}
