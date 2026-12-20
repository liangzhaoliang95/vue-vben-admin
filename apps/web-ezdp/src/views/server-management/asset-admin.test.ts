import { mount } from '@vue/test-utils';
import { reactive } from 'vue';

import { expect, it, vi } from 'vitest';

import DatabaseActions from './database-management/actions.vue';
import ClusterActions from './k8s/actions.vue';

const business = reactive({
  currentBusinessLineId: 1,
  businessLines: [{ businessLine: { id: 1 }, roles: [{ isSuper: false }] }],
});
vi.mock('@vben/stores', () => ({ useBusinessStore: () => business }));

it.each([DatabaseActions, ClusterActions])(
  '其他业务线的超级管理员可管理当前业务线资产，撤销角色后隐藏操作',
  async (Actions) => {
    const wrapper = mount(Actions);
    try {
      expect(wrapper.findAll('button')).toHaveLength(1);
      business.businessLines.push({
        businessLine: { id: 2 },
        roles: [{ isSuper: true }],
      });
      await wrapper.vm.$nextTick();
      expect(wrapper.findAll('button')).toHaveLength(3);
      business.businessLines.pop();
      await wrapper.vm.$nextTick();
      expect(wrapper.findAll('button')).toHaveLength(1);
    } finally {
      business.businessLines.length = 1;
      wrapper.unmount();
    }
  },
);
