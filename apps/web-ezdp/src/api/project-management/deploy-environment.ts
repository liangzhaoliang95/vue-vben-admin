import type { Recordable } from '@vben/types';

import { requestClient } from '#/api/request';

export namespace DeployEnvironmentApi {
  export interface DeployEnvironment {
    id: string;
    businessLineId: number;
    name: string;
    description?: string;
    frontendStorageId?: string;
    frontendBaseUrl?: string;
    cdnConfigIds?: string[];
    backendSecretId?: string;
    backendNamespace?: string;
    remoteServer?: string;
    remoteDeployPath?: string;
    isAgentDeploy: boolean;
    envVars?: Record<string, string>;
    sortOrder: number;
    createdAt: number;
    updatedAt: number;
  }

  export interface OrderItem {
    id: string;
    sortOrder: number;
  }

  export interface EnvironmentProjectVersion {
    projectConfigId: string;
    projectName: string;
    projectType: string;
    version: string;
    deployedAt: number;
    deployedBy: string;
  }
}

/**
 * 获取发布环境配置列表数据
 */
async function getDeployEnvironmentList(params: Recordable<any>) {
  return requestClient.post<{
    items: DeployEnvironmentApi.DeployEnvironment[];
    total: number;
  }>('/projectManagement/deployEnvironment/list', params);
}

/**
 * 创建发布环境配置
 * @param data 发布环境配置数据
 */
async function createDeployEnvironment(
  data: Omit<
    DeployEnvironmentApi.DeployEnvironment,
    'createdAt' | 'id' | 'updatedAt'
  >,
) {
  return requestClient.post(
    '/projectManagement/deployEnvironment/create',
    data,
  );
}

/**
 * 更新发布环境配置
 *
 * @param id 发布环境配置 ID
 * @param data 发布环境配置数据
 */
async function updateDeployEnvironment(
  id: number | string,
  data: Partial<
    Omit<
      DeployEnvironmentApi.DeployEnvironment,
      'createdAt' | 'id' | 'updatedAt'
    >
  >,
) {
  return requestClient.post('/projectManagement/deployEnvironment/update', {
    id: String(id),
    ...data,
  });
}

/**
 * 删除发布环境配置
 *
 * @param id 发布环境配置 ID
 */
async function deleteDeployEnvironment(id: number | string) {
  return requestClient.post('/projectManagement/deployEnvironment/delete', {
    id: String(id),
  });
}

/**
 * 获取发布环境配置详情
 *
 * @param id 发布环境配置 ID
 */
async function getDeployEnvironmentDetail(id: number | string) {
  return requestClient.post<DeployEnvironmentApi.DeployEnvironment>(
    '/projectManagement/deployEnvironment/detail',
    { id: String(id) },
  );
}

/**
 * 更新发布环境配置排序
 *
 * @param orders 排序列表
 */
async function updateDeployEnvironmentOrder(
  orders: DeployEnvironmentApi.OrderItem[],
) {
  return requestClient.post(
    '/projectManagement/deployEnvironment/updateOrder',
    {
      orders,
    },
  );
}

/**
 * 获取环境项目版本列表
 *
 * @param deployEnvironmentId 环境ID
 */
async function getEnvironmentProjectVersions(deployEnvironmentId: string) {
  return requestClient.post<{
    list: DeployEnvironmentApi.EnvironmentProjectVersion[];
  }>('/deploy/getEnvironmentProjectVersions', {
    deployEnvironmentId,
  });
}

/**
 * 更新发布环境变量
 */
async function updateDeployEnvironmentEnvVars(
  id: string,
  envVars: Record<string, string>,
) {
  return requestClient.post(
    '/projectManagement/deployEnvironment/updateEnvVars',
    {
      id,
      envVars,
    },
  );
}

/**
 * 获取发布环境黑名单用户ID列表
 */
async function getDeployEnvironmentBlacklist(deployEnvironmentId: string) {
  return requestClient.post<{ userIds: string[] }>(
    '/projectManagement/deployEnvironment/blacklist/get',
    { deployEnvironmentId },
  );
}

/**
 * 保存发布环境黑名单
 */
async function saveDeployEnvironmentBlacklist(
  deployEnvironmentId: string,
  userIds: string[],
) {
  return requestClient.post(
    '/projectManagement/deployEnvironment/blacklist/save',
    { deployEnvironmentId, userIds },
  );
}

/**
 * 获取业务线下的用户列表（用于黑名单选择）
 */
async function getDeployEnvironmentBlacklistUsers(businessLineId?: number) {
  return requestClient.post<{
    items: Array<{ id: string; loginName: string; userName: string }>;
  }>('/projectManagement/deployEnvironment/blacklist/users', {
    businessLineId,
  });
}

/**
 * 获取当前用户可访问的发布环境列表（发布页面用，含黑名单过滤，仅返回 id/name）
 */
async function getAccessibleDeployEnvironmentList(params: Recordable<any>) {
  return requestClient.post<{
    items: Array<{ id: string; name: string }>;
    total: number;
  }>('/projectManagement/deployEnvironment/listAccessible', params);
}

export {
  createDeployEnvironment,
  deleteDeployEnvironment,
  getAccessibleDeployEnvironmentList,
  getDeployEnvironmentBlacklist,
  getDeployEnvironmentBlacklistUsers,
  getDeployEnvironmentDetail,
  getDeployEnvironmentList,
  getEnvironmentProjectVersions,
  saveDeployEnvironmentBlacklist,
  updateDeployEnvironment,
  updateDeployEnvironmentEnvVars,
  updateDeployEnvironmentOrder,
};
