<script lang="ts" setup>
import { ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';
import { useBusinessStore } from '@vben/stores';

import { Button, message, Spin, Transfer } from 'ant-design-vue';

import {
  getDeployEnvironmentBlacklist,
  getDeployEnvironmentBlacklistUsers,
  saveDeployEnvironmentBlacklist,
} from '#/api/project-management/deploy-environment';
import { $t } from '#/locales';

const emits = defineEmits(['success']);
const businessStore = useBusinessStore();

interface UserItem {
  id: string;
  loginName: string;
  userName: string;
  key: string;
  title: string;
  description: string;
}

const environmentId = ref('');
const environmentName = ref('');
const dataSource = ref<UserItem[]>([]);
const targetKeys = ref<string[]>([]);
const loading = ref(false);
const saving = ref(false);

const [Drawer, drawerApi] = useVbenDrawer({
  onOpenChange(isOpen) {
    if (isOpen) {
      const data = drawerApi.getData<{
        id: string;
        name: string;
        businessLineId?: number;
      }>();
      environmentId.value = data?.id ?? '';
      environmentName.value = data?.name ?? '';
      // 先清空上次数据，让抽屉立即弹出，再异步加载
      dataSource.value = [];
      targetKeys.value = [];
      setTimeout(() => loadData(data?.businessLineId), 0);
    }
  },
});

async function loadData(businessLineId?: number) {
  loading.value = true;
  try {
    const blId =
      businessLineId ??
      (businessStore.currentBusinessLineId as number | undefined);
    const [usersRes, blacklistRes] = await Promise.all([
      getDeployEnvironmentBlacklistUsers(blId),
      getDeployEnvironmentBlacklist(environmentId.value),
    ]);
    dataSource.value = (usersRes.items ?? []).map((u) => ({
      ...u,
      key: u.id,
      title: u.userName,
      description: u.loginName,
    }));
    targetKeys.value = blacklistRes.userIds ?? [];
  } catch (e: any) {
    message.error(e?.message ?? '加载数据失败');
  } finally {
    loading.value = false;
  }
}

function handleChange(nextTargetKeys: string[]) {
  targetKeys.value = nextTargetKeys;
}

async function handleConfirm() {
  saving.value = true;
  try {
    await saveDeployEnvironmentBlacklist(environmentId.value, targetKeys.value);
    message.success(
      $t(
        'deploy.packageDeployManagement.environmentConfig.accessBlacklist.saveSuccess',
      ),
    );
    emits('success');
    drawerApi.close();
  } catch (e: any) {
    message.error(e?.message ?? '保存失败');
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <Drawer
    :title="`${$t('deploy.packageDeployManagement.environmentConfig.accessBlacklist.title')} — ${environmentName}`"
    content-class="flex flex-col overflow-hidden"
  >
    <Spin :spinning="loading" class="bl-spin">
      <div class="bl-wrap">
        <div class="bl-tip">
          <span class="bl-tip-icon">🚫</span>
          {{
            $t(
              'deploy.packageDeployManagement.environmentConfig.accessBlacklist.desc',
            )
          }}
        </div>

        <Transfer
          v-model:target-keys="targetKeys"
          :data-source="dataSource"
          :titles="[
            $t(
              'deploy.packageDeployManagement.environmentConfig.accessBlacklist.transferLeft',
            ),
            $t(
              'deploy.packageDeployManagement.environmentConfig.accessBlacklist.transferRight',
            ),
          ]"
          :render="(item) => `${item.title}（${item.description}）`"
          :list-style="{ flex: 1, height: 'calc(100vh - 240px)' }"
          show-search
          :filter-option="
            (inputValue, item) =>
              item.title.toLowerCase().includes(inputValue.toLowerCase()) ||
              item.description.toLowerCase().includes(inputValue.toLowerCase())
          "
          class="bl-transfer"
          @change="handleChange"
        />
      </div>
    </Spin>

    <template #footer>
      <div class="flex justify-end gap-2">
        <Button @click="drawerApi.close()">{{ $t('common.cancel') }}</Button>
        <Button type="primary" :loading="saving" @click="handleConfirm">
          {{ $t('common.confirm') }}
        </Button>
      </div>
    </template>
  </Drawer>
</template>

<style scoped>
/* Spin 需要撑满高度 */
.bl-spin {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}

.bl-spin :deep(.ant-spin-container) {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
}

.bl-wrap {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 16px;
  min-height: 0;
}

.bl-tip {
  display: flex;
  flex-shrink: 0;
  gap: 8px;
  align-items: flex-start;
  padding: 10px 12px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--ant-color-warning-text, #d46b08);
  background: var(--ant-color-warning-bg, #fff7e6);
  border: 1px solid var(--ant-color-warning-border, #ffd591);
  border-radius: 6px;
}

.bl-tip-icon {
  flex-shrink: 0;
  margin-top: 1px;
}

/* Transfer 撑满剩余高度 */
.bl-transfer {
  flex: 1;
  min-height: 0;
}

.bl-transfer :deep(.ant-transfer) {
  display: flex;
  flex: 1;
  align-items: stretch;
  min-height: 0;
}

.bl-transfer :deep(.ant-transfer-list) {
  flex: 1;
  min-height: 0;
  border-radius: 6px;
}

.bl-transfer :deep(.ant-transfer-list-body) {
  flex: 1;
  overflow-y: auto;
}

.bl-transfer :deep(.ant-transfer-list-header) {
  border-radius: 6px 6px 0 0;
}
</style>
