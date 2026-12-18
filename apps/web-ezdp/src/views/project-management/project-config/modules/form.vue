<script lang="ts" setup>
import type { ProjectConfigApi } from '#/api/project-management/project-config';

import { computed, nextTick, ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';
import { useBusinessStore } from '@vben/stores';

import { Button, message } from 'ant-design-vue';

import { useVbenForm } from '#/adapter/form';
import {
  createProjectConfig,
  getProjectConfigDetail,
  getProjectRepoOptions,
  updateProjectConfig,
} from '#/api/project-management/project-config';
import { $t } from '#/locales';

import { useFormSchema } from '../data';

const emits = defineEmits(['success']);

const businessStore = useBusinessStore();

const repos = ref<ProjectConfigApi.RepoOption[]>([]);
const id = ref<string>();
const loading = ref(false);
let requestId = 0;

function getRepo(repoId: string) {
  return repos.value.find((repo) => repo.id === repoId);
}

async function loadRepos(line?: number) {
  const request = ++requestId;
  repos.value = [];
  formApi.updateSchema([
    {
      fieldName: 'gitRepoConfigId',
      componentProps: { options: [], loading: true },
    },
  ]);
  try {
    const items = await getProjectRepoOptions(line);
    if (request !== requestId) return;
    repos.value = items;
    const options = items.map((repo) => ({
      label: `${repo.type === 'github' ? 'GitHub' : 'GitLab'} · ${repo.name} (${repo.baseUrl})`,
      value: repo.id,
    }));
    formApi.updateSchema([
      { fieldName: 'gitRepoConfigId', componentProps: { options } },
    ]);
  } finally {
    if (request === requestId) {
      formApi.updateSchema([
        { fieldName: 'gitRepoConfigId', componentProps: { loading: false } },
      ]);
    }
  }
}

async function changeBusinessLine(line: number) {
  await formApi.setFieldValue('gitRepoConfigId', undefined, false);
  await formApi.setFieldValue('projectId', undefined, false);
  await loadRepos(line);
}

const [Form, formApi] = useVbenForm({
  schema: useFormSchema(getRepo, changeBusinessLine),
  showDefaultActions: false,
  wrapperClass: 'grid grid-cols-12 gap-x-4 gap-y-4',
});

const [Drawer, drawerApi] = useVbenDrawer({
  onConfirm: handleConfirm,
  async onOpenChange(isOpen) {
    if (!isOpen) {
      requestId++;
      return;
    }
    const row = drawerApi.getData<ProjectConfigApi.ProjectConfig>();
    id.value = row?.id;
    loading.value = true;
    try {
      await nextTick();
      await formApi.resetForm();
      const data = row?.id
        ? await getProjectConfigDetail(row.id).catch(() => row)
        : undefined;
      const businessLineId =
        data?.businessLineId ??
        businessStore.currentBusinessLineId ??
        undefined;
      await loadRepos(businessLineId);
      // 旧项目仅在同域名的 GitLab 配置唯一时自动选中。
      const legacy = repos.value.filter(
        (repo) =>
          repo.type === 'gitlab' &&
          data?.projectUrl.startsWith(`git@${new URL(repo.baseUrl).hostname}:`),
      );
      await formApi.setValues({
        businessLineId,
        gitRepoConfigId:
          data?.gitRepoConfigId ||
          (legacy.length === 1 ? legacy[0]?.id : undefined),
        name: data?.name,
        projectUrl: data?.projectUrl,
        type: data?.type,
        buildEnabled: data?.buildEnabled !== false,
      });
      if (data?.projectId) {
        await nextTick();
        await formApi.setFieldValue('projectId', data.projectId);
      }
    } finally {
      loading.value = false;
    }
  },
});

const title = computed(() =>
  id.value
    ? $t('ui.actionTitle.edit', [
        $t('deploy.projectManagement.projectConfig.title'),
      ])
    : $t('ui.actionTitle.create', [
        $t('deploy.projectManagement.projectConfig.title'),
      ]),
);

async function handleConfirm() {
  if (loading.value) return;
  const { valid } = await formApi.validate();
  if (!valid) return;
  const values = await formApi.getValues();

  loading.value = true;

  // 构建提交数据，过滤空字符串的可选字段
  const submitData: any = {
    name: values.name,
    projectUrl: values.projectUrl,
    type: values.type,
  };

  // 业务线ID（如果表单中有，则使用；否则后端会从context自动获取）
  if (values.businessLineId) {
    submitData.businessLineId = values.businessLineId;
  }

  submitData.gitRepoConfigId = values.gitRepoConfigId;
  if (getRepo(values.gitRepoConfigId)?.type === 'gitlab') {
    submitData.projectId = values.projectId;
  }

  // 打包开关
  if (values.buildEnabled !== undefined) {
    submitData.buildEnabled = values.buildEnabled;
  }

  try {
    if (id.value) {
      // 更新
      await updateProjectConfig(id.value, submitData);
      message.success($t('ui.successMessage.update'));
    } else {
      // 创建
      await createProjectConfig(submitData);
      message.success($t('ui.successMessage.create'));
    }

    drawerApi.close();
    emits('success');
  } catch (error: any) {
    console.error('保存失败:', error);
    // 错误信息由全局拦截器处理
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <Drawer :title="title">
    <Form />
    <template #footer>
      <Button @click="drawerApi.close()">{{ $t('common.cancel') }}</Button>
      <Button type="primary" :loading="loading" @click="handleConfirm">
        {{ $t('common.confirm') }}
      </Button>
    </template>
  </Drawer>
</template>
