<script setup lang="ts">
import type { Database, MappingOptions } from '#/api/database-management';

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

import { getMappingOptions, saveDatabase } from '#/api/database-management';

import { engines } from './types';

const props = defineProps<{ asset?: Database; roleId?: null | number }>();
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
const mode = ref<'direct' | 'existing' | 'server'>(
  a?.mappingId ? 'existing' : 'direct',
);
const options = ref<MappingOptions>({ allowed: false });
const mappingId = ref(a?.mappingId || undefined);
const serverId = ref<string>();
const localPort = ref<number>();
const loadingMappings = ref(false);
const mappingChoices = computed(() =>
  (options.value.mappings ?? []).flatMap((m) => {
    const parts = /^(?:\[([^\]]+)\]|([^:]+)):(\d+)$/.exec(m.remoteAddr);
    if (!parts || (!m.id && !m.running)) return [];
    return [
      {
        value: m.id || `active:${m.serverId}:${m.localPort}`,
        mapping: m,
        host: parts[1] || parts[2] || '',
        port: Number(parts[3]),
        label: `${m.serverName || m.serverId} · ${m.localPort} → ${m.remoteAddr} · ${m.running ? '运行中' : '已停止'} ${m.remark || ''}`,
      },
    ];
  }),
);
if (props.roleId) {
  loadingMappings.value = true;
  getMappingOptions(props.roleId)
    .then((data) => {
      options.value = data;
    })
    .catch(() => {
      message.warning('加载端口映射失败，仍可使用直连');
    })
    .finally(() => {
      loadingMappings.value = false;
    });
}
function selectMapping(id: unknown) {
  const selected = mappingChoices.value.find((m) => m.value === id);
  if (selected) {
    row.host = selected.host;
    row.port = selected.port;
  }
}
function changeMode() {
  mappingId.value = undefined;
  serverId.value = undefined;
  localPort.value = undefined;
  row.host = mode.value === 'server' ? '127.0.0.1' : '';
  row.port = engines.find((e) => e.value === row.type)?.port ?? 3306;
  row.password = '';
}
const anonymous = ref(a?.anonymous ?? false);
const optionalAuth = computed(
  () => row.type === 'redis' || row.type === 'mongodb',
);
function changeEngine() {
  if (mode.value !== 'existing')
    row.port = engines.find((item) => item.value === row.type)!.port;
  row.database = '';
  row.username = '';
  row.password = '';
  anonymous.value = false;
}
const busy = ref(false);
async function submit() {
  if (busy.value) return;
  const selected = mappingChoices.value.find(
    (m) => m.value === mappingId.value,
  )?.mapping;
  if (mode.value !== 'direct') {
    if (!options.value.allowed || !options.value.configured) {
      message.warning('请检查服务器权限和 ethIp 配置');
      return;
    }
    if (mode.value === 'existing' && !selected) {
      message.warning('请选择可用的端口映射');
      return;
    }
    if (mode.value === 'server' && !serverId.value) {
      message.warning('请选择服务器');
      return;
    }
  }
  if (
    !row.name.trim() ||
    !row.host ||
    !row.port ||
    (!anonymous.value && row.type !== 'redis' && !row.username.trim()) ||
    (!anonymous.value &&
      !row.password &&
      (!a ||
        a.anonymous ||
        mode.value === 'server' ||
        a.mappingId !== mappingId.value ||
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
      ...(mode.value === 'direct'
        ? {}
        : {
            roleId: props.roleId ?? 0,
            mappingId: selected?.id ?? '',
            serverId: selected?.id
              ? ''
              : (selected?.serverId ?? serverId.value ?? ''),
            localPort: selected?.id
              ? ''
              : (selected?.localPort ?? localPort.value?.toString() ?? ''),
          }),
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
      <Form.Item
        v-if="options.allowed || asset?.mappingId"
        class="col-span-2"
        label="连接方式"
      >
        <Select
          v-model:value="mode"
          :loading="loadingMappings"
          :options="[
            { label: '直接连接', value: 'direct' },
            {
              label: '已有端口映射',
              value: 'existing',
              disabled: !options.configured,
            },
            {
              label: '通过服务器连接',
              value: 'server',
              disabled: !options.configured,
            },
          ]"
          @change="changeMode"
        />
        <div
          v-if="!loadingMappings && !options.configured"
          class="text-muted-foreground mt-1 text-xs"
        >
          {{
            options.allowed
              ? '请先在 EZDP 配置文件中设置 ethIp'
              : '当前角色没有服务器管理权限'
          }}
        </div>
      </Form.Item>
      <Form.Item
        v-if="mode === 'existing'"
        label="本地端口映射"
        required
        class="col-span-2"
      >
        <Select
          v-model:value="mappingId"
          show-search
          option-filter-prop="label"
          :options="mappingChoices"
          placeholder="按服务器、端口或备注搜索"
          @change="selectMapping"
        />
      </Form.Item>
      <template v-if="mode === 'server'">
        <Form.Item label="服务器" required>
          <Select
            v-model:value="serverId"
            show-search
            option-filter-prop="label"
            :options="
              options.servers?.map((s) => ({
                value: s.serverId,
                label: s.serverName || s.serverId,
              }))
            "
            placeholder="选择当前业务线服务器"
          />
        </Form.Item>
        <Form.Item label="本地监听端口（仅首次创建）">
          <InputNumber
            v-model:value="localPort"
            :min="1"
            :max="65535"
            :precision="0"
            style="width: 100%"
            placeholder="留空自动分配"
          />
        </Form.Item>
      </template>
      <div
        v-if="mode !== 'direct'"
        class="text-muted-foreground col-span-2 mb-3 text-xs"
      >
        <template v-if="mode === 'server'">
          同一服务器已有相同目标的映射时，优先复用原端口。
        </template>
        保存或打开数据库时自动启用映射。删除数据库不会删除映射。
      </div>
      <template v-if="mode !== 'existing'">
        <Form.Item
          :label="mode === 'server' ? '远程主机地址' : '主机地址'"
          required
        >
          <Input v-model:value="row.host" placeholder="主机名或 IP" />
        </Form.Item>
        <Form.Item :label="mode === 'server' ? '远程端口' : '端口'" required>
          <InputNumber
            v-model:value="row.port"
            :min="1"
            :max="65535"
            :precision="0"
            style="width: 100%"
          />
        </Form.Item>
      </template>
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
