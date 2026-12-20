import { requestClient } from '#/api/request';

import { pluginSession } from './plugin-session';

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

export const deleteCluster = (id: string) =>
  requestClient.post(`${base}/delete`, { id });
export const {
  open: openKite,
  close: closeKite,
  heartbeat: heartbeatKite,
} = pluginSession(base, 'kite');
