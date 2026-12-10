<script lang="ts" setup>
import type { BuildAgentApi } from '#/api/deploy-tools/build-agent';

import { onMounted, ref } from 'vue';

import { IconifyIcon } from '@vben/icons';
import { useBusinessStore } from '@vben/stores';

import {
  Button,
  Empty,
  Modal,
  Spin,
  Tag,
  Tooltip,
  message,
} from 'ant-design-vue';

import {
  getSharedAgentCandidates,
  selectSharedAgent,
} from '#/api/deploy-tools/build-agent';
import { $t } from '#/locales';

const emit = defineEmits<{
  (e: 'success'): void;
}>();

const visible = ref(false);
const loading = ref(false);
const submitting = ref(false);
const candidates = ref<BuildAgentApi.BuildAgent[]>([]);
const selectedAgentId = ref<string>('');

const businessStore = useBusinessStore();

function getStatusColor(status: number): string {
  switch (status) {
    case 1:
      return 'success';
    case 2:
      return 'processing';
    case 3:
      return 'default';
    default:
      return 'error';
  }
}

function getStatusText(status: number): string {
  switch (status) {
    case 1:
      return $t('deploy.tools.buildAgent.statusOnline');
    case 2:
      return $t('deploy.tools.buildAgent.statusBusy');
    case 3:
      return $t('deploy.tools.buildAgent.statusDisabled');
    default:
      return $t('deploy.tools.buildAgent.statusOffline');
  }
}

function getOsIcon(os: string): string {
  const lower = (os || '').toLowerCase();
  if (lower.includes('darwin') || lower.includes('mac'))
    return 'simple-icons:apple';
  if (lower.includes('ubuntu')) return 'simple-icons:ubuntu';
  if (lower.includes('linux')) return 'simple-icons:linux';
  if (lower.includes('windows')) return 'simple-icons:windows';
  return 'mdi:cog';
}

async function loadCandidates() {
  loading.value = true;
  try {
    const res = await getSharedAgentCandidates();
    candidates.value = Array.isArray(res) ? res : [];
  } catch {
    message.error($t('common.operationFailed'));
  } finally {
    loading.value = false;
  }
}

function open() {
  visible.value = true;
  selectedAgentId.value = '';
  loadCandidates();
}

async function handleConfirm() {
  if (!selectedAgentId.value) {
    message.warning($t('deploy.tools.buildAgent.selectSharedEmpty'));
    return;
  }
  submitting.value = true;
  try {
    await selectSharedAgent(selectedAgentId.value);
    message.success($t('deploy.tools.buildAgent.selectSharedSuccess'));
    visible.value = false;
    emit('success');
  } catch (error: any) {
    message.error(
      error.message || $t('deploy.tools.buildAgent.selectSharedFailed'),
    );
  } finally {
    submitting.value = false;
  }
}

defineExpose({ open });
</script>

<template>
  <Modal
    v-model:open="visible"
    :title="$t('deploy.tools.buildAgent.selectSharedTitle')"
    :ok-text="$t('deploy.tools.buildAgent.selectSharedConfirm')"
    :cancel-text="$t('common.cancel')"
    :ok-button-props="{ disabled: !selectedAgentId, loading: submitting }"
    width="680px"
    @ok="handleConfirm"
  >
    <p class="mb-4 text-sm text-gray-400">
      {{ $t('deploy.tools.buildAgent.selectSharedDesc') }}
    </p>

    <Spin :spinning="loading">
      <div
        v-if="!loading && candidates.length === 0"
        class="flex flex-col items-center py-10 text-gray-400"
      >
        <Empty :description="$t('deploy.tools.buildAgent.selectSharedEmpty')" />
      </div>

      <div v-else class="candidate-list">
        <div
          v-for="agent in candidates"
          :key="agent.id"
          class="candidate-item"
          :class="{ selected: selectedAgentId === agent.id }"
          @click="selectedAgentId = agent.id"
        >
          <div class="candidate-item__radio">
            <div
              class="radio-dot"
              :class="{ active: selectedAgentId === agent.id }"
            />
          </div>
          <div class="candidate-item__icon">
            <IconifyIcon :icon="getOsIcon(agent.os)" class="size-6 text-gray-400" />
          </div>
          <div class="candidate-item__info min-w-0 flex-1">
            <div class="flex items-center gap-2">
              <span class="font-medium text-white/90">{{ agent.name }}</span>
              <Tag :color="getStatusColor(agent.status)" class="shrink-0">
                {{ getStatusText(agent.status) }}
              </Tag>
            </div>
            <div class="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-gray-400">
              <span v-if="agent.businessLineName">
                {{ $t('deploy.tools.buildAgent.selectSharedOwner') }}：{{ agent.businessLineName }}
              </span>
              <span v-if="agent.hostname">{{ agent.hostname }}</span>
              <span v-if="agent.os">{{ agent.os }}/{{ agent.arch }}</span>
            </div>
          </div>
        </div>
      </div>
    </Spin>
  </Modal>
</template>

<style scoped>
.candidate-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 420px;
  overflow-y: auto;
}

.candidate-item {
  display: flex;
  gap: 12px;
  align-items: center;
  padding: 12px 14px;
  cursor: pointer;
  background: rgb(255 255 255 / 4%);
  border: 1px solid rgb(255 255 255 / 8%);
  border-radius: 8px;
  transition:
    border-color 0.15s,
    background 0.15s;
}

.candidate-item:hover {
  background: rgb(255 255 255 / 7%);
  border-color: rgb(255 255 255 / 20%);
}

.candidate-item.selected {
  background: rgb(22 119 255 / 10%);
  border-color: #1677ff;
}

.candidate-item__radio {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border: 2px solid rgb(255 255 255 / 25%);
  border-radius: 50%;
  transition: border-color 0.15s;
}

.candidate-item.selected .candidate-item__radio {
  border-color: #1677ff;
}

.radio-dot {
  width: 8px;
  height: 8px;
  background: transparent;
  border-radius: 50%;
  transition: background 0.15s;
}

.radio-dot.active {
  background: #1677ff;
}

.candidate-item__icon {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
}
</style>
