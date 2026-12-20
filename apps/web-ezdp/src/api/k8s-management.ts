import type { ServerManagementApi } from './server-management';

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
export interface ClusterMappingOptions {
  allowed: boolean;
  ethIp?: string;
  servers?: { serverId: string; serverName: string }[];
  mappings?: ServerManagementApi.BusinessMapping[];
}
export const getClusterMappings = (roleId: number) =>
  requestClient.post<ClusterMappingOptions>(`${base}/mappingOptions`, {
    roleId,
  });
export const probeCluster = (id: string, roleId: null | number) =>
  requestClient.post<Cluster>(`${base}/probe`, { id, roleId });
export const listClusters = () =>
  requestClient.post<Cluster[]>(`${base}/list`, {});
export const saveCluster = (
  data: Pick<Cluster, 'name' | 'remark'> & {
    id?: string;
    kubeconfig: string;
    localPort?: number;
    mappingId?: string;
    mode?: 'direct' | 'existing' | 'server';
    remoteHost?: string;
    remotePort?: number;
    roleId?: number;
    serverId?: string;
    tlsServerName?: string;
  },
) => {
  const form = new FormData();
  for (const [key, value] of Object.entries(data)) {
    if (value !== undefined && value !== null) form.append(key, String(value));
  }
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
