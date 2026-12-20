<script setup lang="ts">
import { Button } from 'ant-design-vue';

import { useAssetAdmin } from '../asset-admin';

defineEmits(['open', 'edit', 'remove']);

const canManage = useAssetAdmin();
</script>
<template>
  <div class="flex gap-2" @click.stop>
    <Button type="primary" size="small" class="grow" @click="$emit('open')">
      进入集群
    </Button>
    <Button v-if="canManage" size="small" @click="$emit('edit')">编辑</Button>
    <Button v-if="canManage" danger size="small" @click="$emit('remove')">
      删除
    </Button>
  </div>
</template>
