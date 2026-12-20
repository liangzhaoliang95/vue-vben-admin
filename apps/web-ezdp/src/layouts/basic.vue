<script lang="ts" setup>
import { computed, onMounted, ref, watch } from 'vue';

import { AuthenticationLoginExpiredModal, Page } from '@vben/common-ui';
import { useWatermark } from '@vben/hooks';
import { BasicLayout, LockScreen, UserDropdown } from '@vben/layouts';
import { preferences } from '@vben/preferences';
import { updatePreferences } from '@vben/preferences';
import { useAccessStore, useBusinessStore, useUserStore } from '@vben/stores';

import { BarChart2 } from 'lucide-vue-next';
import { Button, Form, Input, message, Modal } from 'ant-design-vue';
import { useRouter } from 'vue-router';

import { updateProfile } from '#/api/system/user';
import { getUserInfoApi } from '#/api/core/user';
import { SystemConfig } from '#/api/system/config';
import LogViewer from '#/components/log-viewer/index.vue';
import MFAVerify from '#/components/mfa-verify/index.vue';
import { $t } from '#/locales';
import { useAuthStore, useMFAStore } from '#/store';
import { useWebSocketStore } from '#/store/websocket';
import LoginForm from '#/views/_core/authentication/login.vue';

import { providePluginTabs } from './plugin-tabs';

const { frames, route } = providePluginTabs();
const userStore = useUserStore();
const authStore = useAuthStore();
const mfaStore = useMFAStore();
const accessStore = useAccessStore();
const businessStore = useBusinessStore();
const wsStore = useWebSocketStore();
const router = useRouter();
const { destroyWatermark, updateWatermark } = useWatermark();

// 个人设置弹窗
const showProfileModal = ref(false);
const profileLoading = ref(false);
const profileForm = ref({
  userName: '',
  avatar: '',
  password: '',
});

function handleOpenProfile() {
  profileForm.value = {
    userName: userStore.userInfo?.realName || '',
    avatar: userStore.userInfo?.avatar || '',
    password: '',
  };
  showProfileModal.value = true;
}

async function handleSaveProfile() {
  // 前端验证
  if (profileForm.value.password && profileForm.value.password.length < 6) {
    message.error($t('system.user.passwordMinLength'));
    return;
  }

  profileLoading.value = true;
  try {
    const data: { userName?: string; avatar?: string; password?: string } = {};
    if (profileForm.value.userName) data.userName = profileForm.value.userName;
    if (profileForm.value.avatar !== undefined)
      data.avatar = profileForm.value.avatar;
    if (profileForm.value.password) data.password = profileForm.value.password;

    await updateProfile(data);
    message.success($t('system.user.updateProfileSuccess'));
    showProfileModal.value = false;

    // 刷新用户信息
    try {
      const userInfo = await getUserInfoApi();
      userStore.setUserInfo(userInfo);
    } catch (e) {
      console.error('刷新用户信息失败:', e);
    }
  } catch (error: any) {
    message.error($t('system.user.updateProfileFailed'));
  } finally {
    profileLoading.value = false;
  }
}

// 实时日志相关 - 已移至 store 统一管理

const menus = computed(() => [
  {
    handler: handleOpenProfile,
    icon: 'lucide:user-cog',
    text: $t('system.user.profileSettings'),
  },
  {
    handler: () => router.push('/profile'),
    icon: 'lucide:shield-check',
    text: $t('system.mfa.title'),
  },
  // 隐藏文档、GitHub、问题&帮助
  // {
  //   handler: () => {
  //     openWindow(VBEN_DOC_URL, {
  //       target: '_blank',
  //     });
  //   },
  //   icon: BookOpenText,
  //   text: $t('ui.widgets.document'),
  // },
  // {
  //   handler: () => {
  //     openWindow(VBEN_GITHUB_URL, {
  //       target: '_blank',
  //     });
  //   },
  //   icon: SvgGithubIcon,
  //   text: 'GitHub',
  // },
  // {
  //   handler: () => {
  //     openWindow(`${VBEN_GITHUB_URL}/issues`, {
  //       target: '_blank',
  //     });
  //   },
  //   icon: CircleHelp,
  //   text: $t('ui.widgets.qa'),
  // },
]);

const avatar = computed(() => {
  return userStore.userInfo?.avatar ?? preferences.app.defaultAvatar;
});

async function handleLogout() {
  await authStore.logout(false);
}

async function openLogViewer() {
  try {
    // 获取当前业务线 ID
    const businessLineId = businessStore.currentBusinessLineId;

    if (businessLineId) {
      // 如果有业务线ID，在后台订阅业务线日志（不等待）
      wsStore.subscribeBusinessLine(businessLineId).catch((error) => {
        console.error('订阅业务线日志失败:', error);
      });
    } else {
      console.warn('未选择业务线，日志查看器将在业务线准备好后自动连接');
    }

    // 立即打开日志查看器（不等待订阅完成）
    wsStore.openGlobalLogViewer();
  } catch (error) {
    console.error('打开日志查看器失败:', error);
  }
}

// 关闭实时日志
function closeLogViewer() {
  wsStore.closeGlobalLogViewer();
}

onMounted(async () => {
  // 获取系统配置，更新版本号到页脚
  try {
    const frontendVersion = import.meta.env.VITE_APP_VERSION;
    if (frontendVersion) {
      updatePreferences({ copyright: { frontendVersion } });
    }
    const config = await SystemConfig.getConfig();
    if (config.appVersion) {
      updatePreferences({ copyright: { appVersion: config.appVersion } });
    }
  } catch {
    // 获取版本号失败不影响主流程
  }

  // 订阅当前业务线的 WebSocket 日志
  const businessLineId = businessStore.currentBusinessLineId;
  if (businessLineId) {
    await wsStore.subscribeBusinessLine(businessLineId);
  }
});

// 监听业务线切换，自动重新订阅
watch(
  () => businessStore.currentBusinessLineId,
  async (newBusinessLineId) => {
    if (newBusinessLineId) {
      await wsStore.subscribeBusinessLine(newBusinessLineId);
    }
  },
);

watch(
  () => ({
    enable: preferences.app.watermark,
    content: preferences.app.watermarkContent,
  }),
  async ({ enable, content }) => {
    if (enable) {
      await updateWatermark({
        content:
          content ||
          `${userStore.userInfo?.username} - ${userStore.userInfo?.realName}`,
      });
    } else {
      destroyWatermark();
    }
  },
  {
    immediate: true,
  },
);
</script>

<template>
  <BasicLayout @clear-preferences-and-logout="handleLogout">
    <template #content-prepend>
      <div
        v-for="[path, frame] in frames"
        v-show="route.fullPath === path"
        :key="path"
      >
        <Page>
          <component :is="frame.component" v-bind="frame.props" />
        </Page>
      </div>
    </template>
    <!-- 实时日志按钮 - 放在搜索框左边 (index=45 < REFERENCE_VALUE=50) -->
    <template #header-right-45>
      <Button
        type="primary"
        class="realtime-log-btn mr-6"
        @click="openLogViewer"
      >
        <BarChart2 class="mr-1 size-4" />
        {{ $t('deploy.packageDeployManagement.projectPackage.realtimeLog') }}
      </Button>
    </template>

    <template #user-dropdown>
      <UserDropdown
        :avatar
        :menus
        :text="userStore.userInfo?.realName"
        description=""
        tag-text="VVVVIP"
        @logout="handleLogout"
      />
    </template>
    <template #extra>
      <AuthenticationLoginExpiredModal
        v-model:open="accessStore.loginExpired"
        :avatar
      >
        <LoginForm />
      </AuthenticationLoginExpiredModal>

      <!-- 个人设置弹窗 -->
      <Modal
        v-model:open="showProfileModal"
        :title="$t('system.user.profileSettingsTitle')"
        :width="600"
        :confirm-loading="profileLoading"
        @ok="handleSaveProfile"
        @cancel="showProfileModal = false"
      >
        <Form :label-col="{ span: 6 }" :wrapper-col="{ span: 16 }" class="mt-4">
          <Form.Item :label="$t('system.user.userName')">
            <Input
              v-model:value="profileForm.userName"
              :placeholder="$t('system.user.userNamePlaceholder')"
            />
          </Form.Item>
          <Form.Item :label="$t('system.user.avatar')">
            <Input
              v-model:value="profileForm.avatar"
              :placeholder="$t('system.user.avatarPlaceholder')"
            />
          </Form.Item>
          <Form.Item :label="$t('system.user.newPassword')">
            <Input.Password
              v-model:value="profileForm.password"
              :placeholder="$t('system.user.newPasswordPlaceholder')"
            />
          </Form.Item>
        </Form>
      </Modal>

      <!-- 实时日志悬浮窗 -->
      <Teleport to="body">
        <div v-if="wsStore.showGlobalLogViewer" class="log-viewer-overlay">
          <div class="log-viewer-container">
            <LogViewer
              v-if="wsStore.globalLogViewerSubscriptionId"
              :key="wsStore.globalLogViewerSubscriptionId"
              :subscription-id="wsStore.globalLogViewerSubscriptionId"
              :title="wsStore.globalLogViewerTitle"
              :task-type="wsStore.globalLogViewerTaskType"
              @close="closeLogViewer"
            />
          </div>
        </div>
      </Teleport>

      <!-- 全局 MFA 验证弹窗（由 request 拦截器触发） -->
      <MFAVerify
        :force-visible="mfaStore.visible"
        @verify-success="mfaStore.onVerifySuccess"
        @verify-cancel="mfaStore.onVerifyCancel"
      />
    </template>
    <template #lock-screen>
      <LockScreen :avatar @to-login="handleLogout" />
    </template>
  </BasicLayout>
</template>

<style scoped>
/* 实时日志按钮 - 简洁样式 */
.realtime-log-btn {
  font-weight: 500;
}

.log-viewer-overlay {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  background: hsl(var(--overlay));
}

.log-viewer-container {
  width: 95%;
  max-width: 1600px;
  height: 80%;
  max-height: 800px;
  overflow: hidden;
  background: hsl(var(--background-deep));
  border-radius: var(--radius);
  box-shadow: 0 4px 20px hsl(0deg 0% 0% / 30%);
}
</style>
