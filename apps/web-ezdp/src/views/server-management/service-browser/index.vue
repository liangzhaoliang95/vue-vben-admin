<script setup lang="ts">
import { useBusinessStore } from '@vben/stores';

import { Alert, message } from 'ant-design-vue';

import { browser, browserSocket } from '#/api/service-browser';
import VNCPreview from '#/components/vnc-preview/index.vue';
import { $t } from '#/locales';

import PluginFrame from '../plugin-frame.vue';

const business = useBusinessStore();
</script>

<template>
  <PluginFrame
    :key="`${business.currentBusinessLineId}:${business.currentRoleId}`"
    id=""
    :name="$t('serverManagement.serviceBrowser.title')"
    :api="browser"
  >
    <template #default="{ session }">
      <Alert
        type="warning"
        show-icon
        :message="$t('serverManagement.serviceBrowser.sharedDesktop')"
      />
      <div class="min-h-[480px]" style="height: calc(100dvh - 236px)">
        <VNCPreview
          :key="session.session"
          :ws-url="browserSocket(session.path)"
          @error="(reason) => message.error(reason)"
        />
      </div>
    </template>
  </PluginFrame>
</template>
