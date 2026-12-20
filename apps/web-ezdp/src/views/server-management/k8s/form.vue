<script setup lang="ts">
import type { Cluster, ClusterMappingOptions } from '#/api/k8s-management';

import { computed, ref, watch } from 'vue';

import {
  Button,
  Drawer,
  Form,
  Input,
  InputNumber,
  message,
  Select,
} from 'ant-design-vue';

import { getClusterMappings, saveCluster } from '#/api/k8s-management';

import { readEndpoint } from './endpoint';

const props = defineProps<{ cluster?: Cluster; roleId?: null | number }>();
const emit = defineEmits(['close', 'saved']);
const name = ref(props.cluster?.name ?? '');
const remark = ref(props.cluster?.remark ?? '');
const config = ref('');
const saving = ref(false);
const reading = ref(false);
const endpoint = computed(() => readEndpoint(config.value));
const keeping = computed(() => !!props.cluster && !config.value.trim());
const mode = ref<'direct' | 'existing' | 'server'>('direct');
const options = ref<ClusterMappingOptions>({ allowed: false });
const loading = ref(false);
const serverId = ref<string>();
const mappingId = ref<string>();
const localPort = ref<number>();
const remoteHost = ref('');
const remotePort = ref<number>();
const tlsName = ref('127.0.0.1');
watch(endpoint, (value, old) => {
  if (value?.server !== old?.server) {
    remoteHost.value = value?.host ?? '';
    remotePort.value = value?.port;
  }
});
if (props.roleId) {
  loading.value = true;
  getClusterMappings(props.roleId)
    .then((data) => {
      options.value = data;
    })
    .catch(() => message.warning('无法加载映射选项，仍可直连'))
    .finally(() => {
      loading.value = false;
    });
}
const choices = computed(() =>
  (options.value.mappings ?? []).flatMap((m) => {
    const parts = /^(?:\[([^\]]+)\]|([^:]+)):(\d+)$/.exec(m.remoteAddr);
    if (!m.id || !parts) return [];
    return [
      {
        value: m.id,
        serverId: m.serverId,
        running: m.running,
        host: parts[1] || parts[2],
        port: Number(parts[3]),
        local: m.localPort,
        label: `${m.serverName || m.serverId} · ${m.localPort} → ${m.remoteAddr} · ${m.running ? '运行中' : '已停止'}`,
      },
    ];
  }),
);
const selected = computed(() =>
  choices.value.find((m) => m.value === mappingId.value),
);
const mapped = computed(() => !keeping.value && mode.value !== 'direct');
const preview = computed(() => {
  if (keeping.value) return props.cluster?.server;
  if (!mapped.value) return endpoint.value?.server;
  const ip = options.value.ethIp;
  if (!ip) return '';
  const matches = choices.value.filter(
    (m) =>
      m.serverId === serverId.value &&
      m.host === remoteHost.value.trim() &&
      m.port === remotePort.value,
  );
  const reused =
    matches.find((m) => m.running && m.local === String(localPort.value)) ??
    matches.find((m) => m.running) ??
    matches[0];
  const port =
    mode.value === 'existing'
      ? selected.value?.local
      : (reused?.local ?? localPort.value);
  return `https://${ip.includes(':') ? `[${ip}]` : ip}:${port || (mode.value === 'existing' ? '待选择' : '保存时确定')}${endpoint.value?.path ?? ''}`;
});
async function readFile(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  if (file.size > 65_535) {
    message.error('文件不能超过 65535 字节');
    return;
  }
  reading.value = true;
  try {
    config.value = await file.text();
  } catch {
    message.error('读取文件失败，请重新选择');
  } finally {
    reading.value = false;
  }
}
async function save() {
  if (saving.value || reading.value) return;
  if (!name.value.trim() || (!props.cluster && !config.value.trim())) {
    message.warning(
      props.cluster ? '请填写集群名称' : '请填写集群名称和 kubeconfig',
    );
    return;
  }
  if (!keeping.value && !endpoint.value)
    return message.warning(
      '请检查 kubeconfig 的 current-context 和 HTTPS 地址',
    );
  if (mapped.value) {
    if (!options.value.allowed || !options.value.ethIp)
      return message.warning('请检查服务器权限和 ethIp 配置');
    if (mode.value === 'existing' && !selected.value)
      return message.warning('请选择端口映射');
    if (
      mode.value === 'server' &&
      (!serverId.value || !remoteHost.value.trim() || !remotePort.value)
    )
      return message.warning('请选择服务器并填写远程主机和端口');
  }
  saving.value = true;
  try {
    const result = await saveCluster({
      id: props.cluster?.id,
      roleId: props.roleId ?? undefined,
      mode: keeping.value ? undefined : mode.value,
      ...(mapped.value
        ? {
            tlsServerName: tlsName.value.trim() || '127.0.0.1',
            ...(mode.value === 'existing'
              ? {
                  mappingId: mappingId.value,
                  remoteHost: selected.value?.host,
                  remotePort: selected.value?.port,
                }
              : {
                  serverId: serverId.value,
                  remoteHost: remoteHost.value.trim(),
                  remotePort: remotePort.value,
                  localPort: localPort.value,
                }),
          }
        : {}),
      name: name.value.trim(),
      remark: remark.value.trim(),
      kubeconfig: config.value.trim() ? config.value : '',
    });
    if (result.version)
      message.success(props.cluster ? '集群已更新' : '集群已添加');
    else
      message.warning(
        '配置已保存，暂时无法获取 Kubernetes 版本，可稍后重新探测。',
      );
    emit('saved');
  } finally {
    saving.value = false;
  }
}
</script>
<template>
  <Drawer
    open
    :title="cluster ? '编辑 K8s 集群' : '新建 K8s 集群'"
    width="min(560px, 100vw)"
    :closable="!saving"
    :mask-closable="!saving"
    @close="emit('close')"
  >
    <Form layout="vertical" @submit="save">
      <Form.Item label="集群名称" required>
        <Input
          v-model:value="name"
          :maxlength="100"
          placeholder="例如 production-east"
        />
      </Form.Item>
      <Form.Item
        label="Kubeconfig"
        :required="!cluster"
        extra="使用 current-context 指向的 HTTPS 集群。请使用内嵌证书或 Token，不支持本地路径和认证插件。"
      >
        <input
          class="mb-3 block w-full"
          type="file"
          aria-label="导入 kubeconfig 文件"
          :disabled="reading || saving"
          @change="readFile"
        />
        <Input.TextArea
          v-model:value="config"
          :disabled="reading"
          :rows="6"
          spellcheck="false"
          style="font-family: monospace"
          :placeholder="
            cluster
              ? '留空保留原配置，导入或粘贴可替换'
              : '选择文件导入，或在此粘贴 kubeconfig 内容'
          "
        />
      </Form.Item>
      <Form.Item label="连接模式">
        <Input v-if="keeping" readonly value="保留原连接配置" />
        <Select
          v-else
          v-model:value="mode"
          :loading="loading"
          :options="[
            { value: 'direct', label: '直接连接' },
            {
              value: 'existing',
              label: '已有端口映射',
              disabled: !options.ethIp,
            },
            {
              value: 'server',
              label: '通过服务器连接',
              disabled: !options.ethIp,
            },
          ]"
        />
        <div class="text-muted-foreground mt-1 text-xs" v-if="keeping">
          更改连接方式请重新导入原始 kubeconfig。
        </div>
        <div
          class="text-muted-foreground mt-1 text-xs"
          v-else-if="!loading && !options.ethIp"
        >
          {{
            options.allowed
              ? '请配置 ethIp 后使用映射。'
              : '使用映射需要当前角色具备服务器管理权限。'
          }}
        </div>
      </Form.Item>
      <Form.Item
        v-if="mapped && mode === 'existing'"
        label="本地端口映射"
        required
      >
        <Select
          v-model:value="mappingId"
          show-search
          option-filter-prop="label"
          :options="choices"
          placeholder="选择服务器及映射端口"
        />
      </Form.Item>
      <template v-if="mapped && mode === 'server'">
        <div class="grid grid-cols-2 gap-x-3">
          <Form.Item label="服务器" required>
            <Select
              v-model:value="serverId"
              show-search
              option-filter-prop="label"
              placeholder="选择当前业务线服务器"
              :options="
                options.servers?.map((s) => ({
                  label: s.serverName || s.serverId,
                  value: s.serverId,
                }))
              "
            />
          </Form.Item>
          <Form.Item label="本地端口（首次创建）">
            <InputNumber
              v-model:value="localPort"
              :min="1"
              :max="65535"
              :precision="0"
              style="width: 100%"
              placeholder="留空自动分配"
            />
          </Form.Item>
          <Form.Item label="远程主机" required>
            <Input v-model:value="remoteHost" placeholder="127.0.0.1" />
          </Form.Item>
          <Form.Item label="远程端口" required>
            <InputNumber
              v-model:value="remotePort"
              :min="1"
              :max="65535"
              :precision="0"
              style="width: 100%"
            />
          </Form.Item>
        </div>
        <p class="text-muted-foreground mb-3 text-xs">
          相同目标优先复用已有映射，实际监听端口以保存结果为准。
        </p>
      </template>
      <Form.Item label="server">
        <Input
          readonly
          :value="preview"
          placeholder="从 kubeconfig 当前上下文读取"
        />
      </Form.Item>
      <Form.Item
        v-if="mapped"
        label="tls-server-name"
        :extra="
          endpoint?.insecure
            ? '原配置已跳过 TLS 校验，填写校验名不会重新开启校验。'
            : '请使用 API Server 证书包含的名称或 IP。'
        "
      >
        <Input v-model:value="tlsName" placeholder="127.0.0.1" />
      </Form.Item>
      <Form.Item v-else-if="endpoint?.tlsName" label="tls-server-name">
        <Input readonly :value="endpoint?.tlsName" />
      </Form.Item>
      <Form.Item label="备注">
        <Input
          v-model:value="remark"
          :maxlength="500"
          placeholder="可填写环境、用途或负责人"
        />
      </Form.Item>
      <div class="flex justify-end gap-2">
        <Button :disabled="saving" @click="emit('close')">取消</Button>
        <Button
          html-type="submit"
          type="primary"
          :loading="saving"
          :disabled="reading"
        >
          {{ cluster ? '保存修改' : '创建集群' }}
        </Button>
      </div>
    </Form>
  </Drawer>
</template>
