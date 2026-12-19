<script setup lang="ts">
import type { Cluster } from '#/api/k8s-management';

import { IconifyIcon } from '@vben/icons';

import { Button } from 'ant-design-vue';

defineProps<{ cluster: Cluster; loading: boolean }>();
defineEmits(['probe']);
</script>
<template>
  <div
    class="text-muted-foreground flex min-w-0 items-center gap-1 whitespace-nowrap text-xs"
  >
    <div
      class="flex min-w-0 items-center gap-2"
      :title="
        cluster.probedAt
          ? `${cluster.version || '探测失败'} · 最近探测时间 ${new Date(cluster.probedAt).toLocaleString()}`
          : '尚未探测集群版本'
      "
    >
      <span
        v-if="cluster.version"
        class="truncate font-medium text-blue-600 dark:text-blue-400"
        :aria-label="cluster.version"
      >
        {{ cluster.version }}
      </span>
      <span
        v-else
        :class="{ 'text-amber-600 dark:text-amber-400': cluster.probedAt }"
      >
        {{ cluster.probedAt ? '探测失败' : '未探测' }}
      </span>
      <template v-if="cluster.platform">
        <span
          aria-hidden="true"
          class="size-1 shrink-0 rounded-full bg-current opacity-50"
        ></span>
        <span class="truncate">{{ cluster.platform }}</span>
      </template>
    </div>
    <Button
      type="text"
      size="small"
      class="probe-button shrink-0"
      title="重新探测版本"
      aria-label="重新探测版本"
      :loading="loading"
      @click.stop="$emit('probe')"
    >
      <template #icon>
        <IconifyIcon icon="mdi:refresh" class="size-3.5" />
      </template>
    </Button>
  </div>
</template>

<style scoped>
.probe-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: inherit;
}

.probe-button:hover {
  color: #1677ff;
}
</style>
