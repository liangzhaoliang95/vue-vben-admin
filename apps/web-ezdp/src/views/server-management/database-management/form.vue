<script setup lang="ts">
import type { Database } from '#/api/database-management';

import { computed, reactive, ref } from 'vue';

import {
  Form,
  Input,
  InputNumber,
  message,
  Modal,
  Select,
  Switch,
} from 'ant-design-vue';

import { saveDatabase } from '#/api/database-management';

import { engines } from './types';

const props = defineProps<{ asset?: Database }>();
const emit = defineEmits(['close', 'saved']);
const a = props.asset;
const row = reactive({
  id: a?.id ?? '',
  name: a?.name ?? '',
  type: a?.type ?? 'mysql',
  host: a?.host ?? '',
  port: a?.port ?? 3306,
  username: a?.username ?? '',
  password: '',
  database: a?.database ?? '',
  ssl: a?.ssl ?? false,
  environment: a?.environment ?? '',
  remark: a?.remark ?? '',
});
const anonymous = ref(a?.anonymous ?? false);
const optionalAuth = computed(
  () => row.type === 'redis' || row.type === 'mongodb',
);
function changeEngine() {
  row.port = engines.find((item) => item.value === row.type)!.port;
  row.database = '';
  row.username = '';
  row.password = '';
  anonymous.value = false;
}
const busy = ref(false);
async function submit() {
  if (busy.value) return;
  if (
    !row.name.trim() ||
    !row.host ||
    !row.port ||
    (!anonymous.value && row.type !== 'redis' && !row.username.trim()) ||
    (!anonymous.value &&
      !row.password &&
      (!a ||
        a.anonymous ||
        a.host !== row.host ||
        a.type !== row.type ||
        a.port !== row.port ||
        a.username !== row.username ||
        a.ssl !== row.ssl ||
        a.database !== row.database))
  ) {
    message.warning('请填写必填项，变更连接参数时需重新输入密码');
    return;
  }
  if (
    row.type === 'redis' &&
    row.database &&
    (!/^\d+$/.test(row.database) || Number(row.database) > 4_294_967_295)
  ) {
    message.warning('Redis 库编号须为非负整数');
    return;
  }
  busy.value = true;
  try {
    await saveDatabase({
      ...row,
      anonymous: anonymous.value,
      username: anonymous.value ? '' : row.username,
      password: anonymous.value ? '' : row.password,
    });
    message.success('数据库资产已保存');
    emit('saved');
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <Modal
    open
    :title="asset ? '编辑数据库资产' : '新建数据库资产'"
    :confirm-loading="busy"
    ok-text="保存"
    cancel-text="取消"
    @cancel="emit('close')"
    @ok="submit"
  >
    <Form layout="vertical" autocomplete="off" class="grid grid-cols-2 gap-x-4">
      <Form.Item label="名称" required>
        <Input v-model:value="row.name" :maxlength="100" />
      </Form.Item>
      <Form.Item label="类型" required>
        <Select
          v-model:value="row.type"
          :options="engines"
          @change="changeEngine"
        />
      </Form.Item>
      <Form.Item label="主机地址" required>
        <Input v-model:value="row.host" placeholder="主机名或 IP" />
      </Form.Item>
      <Form.Item label="端口" required>
        <InputNumber
          v-model:value="row.port"
          :min="1"
          :max="65535"
          :precision="0"
          style="width: 100%"
        />
      </Form.Item>
      <Form.Item
        v-if="optionalAuth"
        label="无认证（清除账号和密码）"
        class="col-span-2"
      >
        <Switch v-model:checked="anonymous" />
      </Form.Item>
      <Form.Item
        v-if="!anonymous"
        label="用户名"
        :required="row.type !== 'redis'"
      >
        <Input
          v-model:value="row.username"
          :placeholder="row.type === 'redis' ? '可选，留空使用默认账号' : ''"
          :maxlength="128"
        />
      </Form.Item>
      <Form.Item v-if="!anonymous" label="密码" :required="!asset">
        <Input.Password
          v-model:value="row.password"
          autocomplete="new-password"
          :placeholder="asset ? '连接未变时留空保留原密码' : ''"
        />
      </Form.Item>
      <Form.Item :label="row.type === 'redis' ? '库编号' : '默认数据库'">
        <Input
          v-model:value="row.database"
          :placeholder="
            row.type === 'redis'
              ? '默认 0'
              : row.type === 'mongodb'
                ? '认证库为 admin'
                : ''
          "
          :maxlength="128"
        />
      </Form.Item>
      <Form.Item label="环境">
        <Input
          v-model:value="row.environment"
          :maxlength="50"
          placeholder="例如测试、生产"
        />
      </Form.Item>
      <Form.Item label="使用 SSL">
        <Switch v-model:checked="row.ssl" />
      </Form.Item>
      <Form.Item label="备注">
        <Input v-model:value="row.remark" :maxlength="500" />
      </Form.Item>
    </Form>
  </Modal>
</template>
