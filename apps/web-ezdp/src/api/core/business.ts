import type { BusinessLineRoles, MenuTreeNode } from '@vben/stores';

import { requestClient } from '../request';

export function getBusinessLinesApi() {
  return requestClient.get<BusinessLineRoles[]>('/role/businessLines');
}

export function getRoleMenuApi() {
  return requestClient.post<MenuTreeNode[]>('/role/getRoleMenu', {});
}

export function getRoleMenuByRoleIdApi(roleId: number) {
  return requestClient.post<MenuTreeNode[]>('/role/getRoleMenuByRoleId', {
    roleId,
  });
}
