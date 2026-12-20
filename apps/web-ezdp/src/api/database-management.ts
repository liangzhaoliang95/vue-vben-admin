import { requestClient } from '#/api/request';

import { pluginSession } from './plugin-session';

export interface Database {
  anonymous?: boolean;
  id: string;
  name: string;
  type: string;
  host: string;
  port: number;
  username: string;
  database: string;
  ssl: boolean;
  environment: string;
  remark: string;
  createdAt: number;
}
const base = '/serverManagement/database';
export const dbx = pluginSession(base, 'dbx');
export const listDatabases = () =>
  requestClient.post<Database[]>(`${base}/list`, {});
export const deleteDatabase = (id: string) =>
  requestClient.post(`${base}/delete`, { id });
export const saveDatabase = (
  row: Omit<Database, 'createdAt'> & { password: string },
) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(row))
    data.append(key, String(value));
  return requestClient.post<Database>(
    base + (row.id ? '/update' : '/create'),
    data,
    { headers: { 'Content-Type': 'multipart/form-data' } },
  );
};
