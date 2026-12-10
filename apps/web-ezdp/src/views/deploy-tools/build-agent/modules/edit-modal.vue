<script lang="ts" setup>
import type { BuildAgentApi } from '#/api/deploy-tools/build-agent';

import { ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { message } from 'ant-design-vue';

import { useVbenForm } from '#/adapter/form';
import { updateBuildAgent } from '#/api/deploy-tools/build-agent';
import { $t } from '#/locales';

const emits = defineEmits(['success']);

const agentId = ref<string>('');

// 将 sharedEnabled/partialShared 转为 shareMode 值
function getShareMode(data: BuildAgentApi.BuildAgent): string {
  if (data.sharedEnabled) return 'global';
  if (data.partialShared) return 'partial';
  return 'none';
}

const [Form, formApi] = useVbenForm({
  schema: [
    {
      component: 'Input',
      componentProps: {
        placeholder: $t('deploy.tools.buildAgent.namePlaceholder'),
      },
      fieldName: 'name',
      label: $t('deploy.tools.buildAgent.name'),
      rules: 'required',
    },
    {
      component: 'Textarea',
      componentProps: {
        placeholder: $t('deploy.tools.buildAgent.descriptionPlaceholder'),
        rows: 3,
      },
      fieldName: 'description',
      label: $t('deploy.tools.buildAgent.description'),
    },
    {
      component: 'InputNumber',
      componentProps: {
        min: 1,
        max: 10,
        placeholder: $t('deploy.tools.buildAgent.maxConcurrentTasksPlaceholder'),
        style: { width: '100%' },
      },
      fieldName: 'maxConcurrentTasks',
      label: $t('deploy.tools.buildAgent.maxConcurrentTasks'),
    },
    {
      component: 'RadioGroup',
      componentProps: {
        options: [
          { label: $t('deploy.tools.buildAgent.shareModeNone'), value: 'none' },
          { label: $t('deploy.tools.buildAgent.shareModeGlobal'), value: 'global' },
          { label: $t('deploy.tools.buildAgent.shareModePartial'), value: 'partial' },
        ],
        optionType: 'button',
        buttonStyle: 'solid',
      },
      fieldName: 'shareMode',
      label: $t('deploy.tools.buildAgent.sharedEnabled'),
      help: $t('deploy.tools.buildAgent.sharedEnabledHelp'),
    },
  ],
  showDefaultActions: false,
});

const [Modal, modalApi] = useVbenModal({
  async onConfirm() {
    const { valid } = await formApi.validate();
    if (!valid) return;
    const values = await formApi.getValues();
    modalApi.lock();
    try {
      const shareMode = values.shareMode ?? 'none';
      await updateBuildAgent(agentId.value, {
        name: values.name,
        description: values.description || '',
        maxConcurrentTasks: values.maxConcurrentTasks,
        sharedEnabled: shareMode === 'global',
        partialShared: shareMode === 'partial',
      });
      message.success($t('common.updateSuccess'));
      emits('success');
      modalApi.close();
    } catch (error: any) {
      message.error(error.message || $t('common.operationFailed'));
      modalApi.unlock();
    }
  },

  async onOpenChange(isOpen) {
    if (isOpen) {
      const data = modalApi.getData<BuildAgentApi.BuildAgent>();
      if (data) {
        agentId.value = data.id;
        await formApi.setValues({
          name: data.name,
          description: data.description,
          maxConcurrentTasks: data.maxConcurrentTasks,
          shareMode: getShareMode(data),
        });
      }
    }
  },
});

defineExpose({ modalApi });
</script>

<template>
  <Modal :title="$t('deploy.tools.buildAgent.edit')">
    <Form />
  </Modal>
</template>
