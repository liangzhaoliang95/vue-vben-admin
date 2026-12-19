<script setup lang="ts">
import type { Cluster } from '#/api/k8s-management';

import { ref } from 'vue';

import { Button, Drawer, Form, Input, message } from 'ant-design-vue';

import { saveCluster } from '#/api/k8s-management';

const props = defineProps<{ cluster?: Cluster }>();
const emit = defineEmits(['close', 'saved']);
const name = ref(props.cluster?.name ?? '');
const remark = ref(props.cluster?.remark ?? '');
const config = ref('');
const saving = ref(false);
const reading = ref(false);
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
  saving.value = true;
  try {
    const result = await saveCluster({
      id: props.cluster?.id,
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
          :rows="12"
          spellcheck="false"
          style="font-family: monospace"
          :placeholder="
            cluster
              ? '留空保留原配置，导入或粘贴可替换'
              : '选择文件导入，或在此粘贴 kubeconfig 内容'
          "
        />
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
