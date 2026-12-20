import { onScopeDispose, reactive } from 'vue';

import { message } from 'ant-design-vue';

import { ServerManagementApi } from '#/api/server-management';
import { $t } from '#/locales';

type Server = ServerManagementApi.Server;

export function compareVersions(current: string, target: string) {
  const valid = /^v?\d+(?:\.\d+)*$/;
  if (!valid.test(current) || !valid.test(target)) return Number.NaN;
  const parts = (v: string) => v.replace(/^v/, '').split('.').map(Number);
  const a = parts(current);
  const b = parts(target);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const difference = (a[i] ?? 0) - (b[i] ?? 0);
    if (difference) return difference;
  }
  return 0;
}

export function useAgentUpgrades(onRefresh: (servers: Server[]) => void) {
  const upgradingServers = reactive(new Set<string>());
  const waiting = new Map<
    string,
    { deadline: number; name: string; target: string }
  >();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;

  // 所有升级共用一次列表请求，不重复拉取每台服务器的统计信息。
  function schedule() {
    if (!disposed && waiting.size > 0 && timer === undefined) {
      timer = setTimeout(poll, 5000);
    }
  }

  async function poll() {
    let servers: Server[] | undefined;
    try {
      const result = await ServerManagementApi.getServerList();
      servers = result.servers;
    } catch {
      // 短暂请求失败时仍等待下一轮，超时后明确提示结果未知。
    }
    if (disposed) return;
    const online = new Map(servers?.map((s) => [s.serverId, s]));
    for (const [id, task] of waiting) {
      const server = online.get(id);
      if (
        server?.status === 'online' &&
        compareVersions(server.version, task.target) >= 0
      ) {
        message.success(
          $t('serverManagement.server.upgradeSuccess', {
            name: task.name,
            version: server.version,
          }),
        );
      } else if (Date.now() >= task.deadline) {
        message.warning(
          $t('serverManagement.server.upgradeUnconfirmed', {
            name: task.name,
            version: task.target,
          }),
          10,
        );
      } else {
        continue;
      }
      waiting.delete(id);
      upgradingServers.delete(id);
    }
    timer = undefined;
    schedule();
    if (servers) onRefresh(servers);
  }

  async function upgrade(server: Server, target: string) {
    const id = server.serverId;
    if (disposed || upgradingServers.has(id)) return;
    upgradingServers.add(id);
    try {
      await ServerManagementApi.upgradeAgent({ serverId: id });
      if (disposed) return;
      waiting.set(id, {
        deadline: Date.now() + 7 * 60_000,
        name: server.serverName,
        target,
      });
      message.info(
        $t('serverManagement.server.upgradeTriggered', {
          name: server.serverName,
        }),
      );
      schedule();
    } catch {
      // 请求拦截器已显示服务端返回的具体原因。
      upgradingServers.delete(id);
    }
  }

  onScopeDispose(() => {
    disposed = true;
    clearTimeout(timer);
    waiting.clear();
    upgradingServers.clear();
  });
  return { upgrade, upgradingServers };
}
