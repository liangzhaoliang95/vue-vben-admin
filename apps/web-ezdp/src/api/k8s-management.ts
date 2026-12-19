import { requestClient } from '#/api/request';

export interface Cluster {
  id: string;
  name: string;
  server: string;
  remark: string;
  createdAt: number;
  version?: string;
  platform?: string;
  probedAt?: number;
}
const base = '/serverManagement/k8s';
export const probeCluster = (id: string) =>
  requestClient.post<Cluster>(`${base}/probe`, { id });
export const listClusters = () =>
  requestClient.post<Cluster[]>(`${base}/list`, {});
export const saveCluster = (
  data: Pick<Cluster, 'name' | 'remark'> & {
    id?: string;
    kubeconfig: string;
  },
) => {
  const form = new FormData();
  if (data.id) form.append('id', data.id);
  form.append('name', data.name);
  form.append('remark', data.remark);
  form.append('kubeconfig', data.kubeconfig);
  return requestClient.post<Cluster>(
    `${base}/${data.id ? 'update' : 'create'}`,
    form,
    {
      headers: { 'Content-Type': 'multipart/form-data' },
    },
  );
};

export interface KiteSession {
  session: string;
  path: string;
  name: string;
}
export const deleteCluster = (id: string) =>
  requestClient.post(`${base}/delete`, { id });
// A quick return may mount the next page before the previous close completes.
const closing = new Map<string, Promise<unknown>>();
// sessionStorage survives reloads but can also be copied to a newly opened
// tab. Only use the saved handle on the first open after a real reload.
let firstOpen = true;
export const openKite = async (id: string, roleId: number) => {
  await closing.get(id)?.catch(() => {});
  const key = `ezdp:kite:${roleId}:${id}`;
  const navigation = performance.getEntriesByType('navigation')[0] as
    | PerformanceNavigationTiming
    | undefined;
  const previous =
    firstOpen && navigation?.type === 'reload'
      ? sessionStorage.getItem(key)
      : null;
  firstOpen = false;
  const result = await requestClient.post<KiteSession>(
    `${base}/open`,
    { id, roleId, previous: previous ?? undefined },
    { timeout: 55_000 },
  );
  sessionStorage.setItem(key, result.session);
  return result;
};
export const closeKite = async (session: string, id: string) => {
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
export const heartbeatKite = (session: string, roleId: number) =>
  requestClient.post<boolean>(
    `${base}/heartbeat`,
    { session, roleId },
    { timeout: 10_000 },
  );
