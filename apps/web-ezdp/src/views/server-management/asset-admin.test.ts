import { mount } from '@vue/test-utils';
import { reactive } from 'vue';

import { expect, it, vi } from 'vitest';

import DatabaseActions from './database-management/actions.vue';
import ClusterActions from './k8s/actions.vue';

const business = reactive({ availableRoles: [{ isSuper: false }] });
vi.mock('@vben/stores', () => ({ useBusinessStore: () => business }));

it.each([DatabaseActions, ClusterActions])(
  '资产操作随业务线超级管理员角色变更',
  async (Actions) => {
    const wrapper = mount(Actions);
    try {
      expect(wrapper.findAll('button')).toHaveLength(1);
      business.availableRoles.push({ isSuper: true });
      await wrapper.vm.$nextTick();
      expect(wrapper.findAll('button')).toHaveLength(3);
      business.availableRoles.pop();
      await wrapper.vm.$nextTick();
      expect(wrapper.findAll('button')).toHaveLength(1);
    } finally {
      business.availableRoles.length = 1;
      wrapper.unmount();
    }
  },
);
