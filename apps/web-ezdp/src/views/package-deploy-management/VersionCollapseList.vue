<script lang="ts" setup>
import { computed } from 'vue';

import {
  Badge,
  Button,
  Collapse,
  CollapsePanel,
  Empty,
  message,
  Spin,
  Tag,
  Tooltip,
} from 'ant-design-vue';
import { FolderOpen, Monitor, Package, ServerCrash } from 'lucide-vue-next';

import { $t } from '#/locales';
import { copyToClipboard } from '#/utils/clipboard';

const props = defineProps<{
  versionList: any[];
  loading: boolean;
  showImageName: boolean;
  sortMode: 'name' | 'version';
  activeKeys: string[];
  currentVersionId?: null | string;
}>();

const emit = defineEmits<{
  'update:activeKeys': [keys: string[]];
  openChangelog: [version: any, project: any];
  copyAsMarkdown: [version: any];
  copyAsJson: [version: any];
  copyAsYaml: [version: any];
}>();

const sortedVersionList = computed(() => {
  return [...props.versionList].sort((a, b) => {
    const parts1 = (a.version || '').split('.').map(Number);
    const parts2 = (b.version || '').split('.').map(Number);
    const len = Math.max(parts1.length, parts2.length);
    for (let i = 0; i < len; i++) {
      const n1 = parts1[i] ?? 0;
      const n2 = parts2[i] ?? 0;
      if (n1 !== n2) return n2 - n1;
    }
    return 0;
  });
});

function getSortedProjects(projects: any[]) {
  if (!projects || !Array.isArray(projects)) return [];
  if (props.sortMode === 'name') {
    return [...projects].sort((a, b) =>
      (a.projectName || '').localeCompare(b.projectName || ''),
    );
  }
  const versionCompare = (v1: string, v2: string) => {
    const parts1 = (v1 || '').split('.').map((x) => parseInt(x, 10) || 0);
    const parts2 = (v2 || '').split('.').map((x) => parseInt(x, 10) || 0);
    const len = Math.max(parts1.length, parts2.length);
    for (let i = 0; i < len; i++) {
      const n1 = parts1[i] ?? 0;
      const n2 = parts2[i] ?? 0;
      if (n1 !== n2) return n2 - n1;
    }
    return 0;
  };
  return [...projects].sort((a, b) => {
    const versionDiff = versionCompare(a.version, b.version);
    if (versionDiff !== 0) return versionDiff;
    return (a.projectName || '').localeCompare(b.projectName || '', 'zh-CN');
  });
}

function getProjectTypeIcon(type: string) {
  const iconMap: Record<string, any> = {
    backend: ServerCrash,
    frontend: Monitor,
    submodule: Package,
  };
  return iconMap[type] || FolderOpen;
}

function getProjectTypeName(type: string) {
  const keyMap: Record<string, string> = {
    backend: 'deploy.packageDeployManagement.projectPackage.projectTypeBackend',
    frontend:
      'deploy.packageDeployManagement.projectPackage.projectTypeFrontend',
    submodule:
      'deploy.packageDeployManagement.projectPackage.projectTypeSubmodule',
  };
  const key = keyMap[type];
  return key
    ? $t(key)
    : type ||
        $t('deploy.packageDeployManagement.projectPackage.projectTypeDefault');
}

function getStatusConfig(status: string) {
  const map: Record<string, { color: string; text: string }> = {
    pending: {
      color: 'default',
      text: $t('deploy.packageDeployManagement.projectPackage.status.pending'),
    },
    building: {
      color: 'processing',
      text: $t('deploy.packageDeployManagement.projectPackage.status.building'),
    },
    running: {
      color: 'processing',
      text: $t('deploy.packageDeployManagement.projectPackage.status.running'),
    },
    success: {
      color: 'success',
      text: $t('deploy.packageDeployManagement.projectPackage.status.success'),
    },
    failed: {
      color: 'error',
      text: $t('deploy.packageDeployManagement.projectPackage.status.failed'),
    },
    skipped: {
      color: 'warning',
      text: $t('deploy.packageDeployManagement.projectPackage.status.skipped'),
    },
  };
  return map[status] || map.pending;
}

function getVersionStatusConfig(status: string) {
  const map: Record<string, { color: string; text: string }> = {
    building: {
      color: 'processing',
      text: $t(
        'deploy.packageDeployManagement.projectPackage.versionStatus.building',
      ),
    },
    success: {
      color: 'success',
      text: $t(
        'deploy.packageDeployManagement.projectPackage.versionStatus.success',
      ),
    },
    failed: {
      color: 'error',
      text: $t(
        'deploy.packageDeployManagement.projectPackage.versionStatus.failed',
      ),
    },
  };
  return map[status] || map.building;
}

function formatTime(timestamp: number) {
  if (!timestamp) return '-';
  return new Date(timestamp).toLocaleString('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDuration(ms: number) {
  if (!ms || ms <= 0) return '';
  const totalSeconds = Math.floor(ms / 1000);
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  if (h > 0)
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
</script>

<template>
  <Spin :spinning="loading">
    <div
      v-if="versionList.length === 0"
      class="flex items-center justify-center py-20"
    >
      <Empty :description="$t('common.noData')" />
    </div>

    <Collapse
      v-else
      :active-key="activeKeys"
      :bordered="false"
      expand-icon-position="start"
      class="version-collapse"
      @update:active-key="emit('update:activeKeys', $event as string[])"
    >
      <CollapsePanel v-for="version in sortedVersionList" :key="version.id">
        <template #header>
          <div class="version-header-content">
            <div class="version-header-main">
              <Tag
                v-if="currentVersionId && version.id === currentVersionId"
                color="green"
                class="current-version-tag"
              >
                ✓
                {{
                  $t(
                    'deploy.packageDeployManagement.projectDeploy.currentVersion',
                  )
                }}
              </Tag>
              <Badge
                :count="version.children?.length || 0"
                :overflow-count="99"
                :number-style="{ backgroundColor: '#52c41a' }"
              >
                <div class="version-title">{{ version.version }}</div>
              </Badge>
              <Tag
                :color="
                  getVersionStatusConfig(
                    (version && version.status) || 'building',
                  ).color
                "
                class="version-status-tag"
              >
                {{
                  getVersionStatusConfig(
                    (version && version.status) || 'building',
                  ).text
                }}
              </Tag>
              <span class="version-time">{{
                formatTime(version.buildTime)
              }}</span>
            </div>

            <div class="version-header-actions">
              <div class="flex items-center gap-1">
                <Tooltip
                  :title="
                    $t(
                      'deploy.packageDeployManagement.projectPackage.copyAsMarkdown',
                    )
                  "
                >
                  <Button
                    size="small"
                    type="text"
                    @click.stop="emit('copyAsMarkdown', version)"
                  >
                    <template #icon>
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                      >
                        <path
                          d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"
                        />
                        <polyline points="14 2 14 8 20 8" />
                        <line x1="8" y1="13" x2="10" y2="11" />
                        <polyline points="8 17 10 15 12 17 14 15 16 17" />
                        <line x1="16" y1="13" x2="14" y2="11" />
                      </svg>
                    </template>
                  </Button>
                </Tooltip>
                <Tooltip
                  :title="
                    $t(
                      'deploy.packageDeployManagement.projectPackage.copyAsJson',
                    )
                  "
                >
                  <Button
                    size="small"
                    type="text"
                    @click.stop="emit('copyAsJson', version)"
                  >
                    <template #icon>
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                      >
                        <path
                          d="M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5c0 1.1.9 2 2 2h1"
                        />
                        <path
                          d="M16 21h1a2 2 0 0 0 2-2v-5c0-1.1.9-2 2-2a2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1"
                        />
                      </svg>
                    </template>
                  </Button>
                </Tooltip>
                <Tooltip
                  :title="
                    $t(
                      'deploy.packageDeployManagement.projectPackage.copyAsYaml',
                    )
                  "
                >
                  <Button
                    size="small"
                    type="text"
                    @click.stop="emit('copyAsYaml', version)"
                  >
                    <template #icon>
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                      >
                        <line x1="4" y1="6" x2="20" y2="6" />
                        <line x1="8" y1="10" x2="20" y2="10" />
                        <line x1="8" y1="14" x2="20" y2="14" />
                        <line x1="4" y1="18" x2="20" y2="18" />
                      </svg>
                    </template>
                  </Button>
                </Tooltip>
              </div>
              <slot name="version-header-extra" :version="version" />
            </div>
          </div>
        </template>

        <!-- 两列项目布局 -->
        <div
          class="project-list-columns"
          :class="{
            'project-list-columns--single':
              getSortedProjects(version.children).filter(
                (p) => p.projectType !== 'frontend',
              ).length === 0 ||
              getSortedProjects(version.children).filter(
                (p) => p.projectType === 'frontend',
              ).length === 0,
          }"
        >
          <!-- 服务端列 -->
          <div
            v-if="
              getSortedProjects(version.children).some(
                (p) => p.projectType !== 'frontend',
              )
            "
            class="project-column"
          >
            <div class="project-column-body">
              <template
                v-for="project in getSortedProjects(version.children).filter(
                  (p) => p.projectType !== 'frontend',
                )"
                :key="project.id"
              >
                <div
                  class="project-item"
                  :class="[`project-type-${project.projectType || 'default'}`]"
                >
                  <div class="project-name-col">
                    <div class="project-name-wrapper">
                      <span class="project-name">{{
                        project.projectName || '-'
                      }}</span>
                      <span
                        v-if="
                          project.version && project.version === version.version
                        "
                        class="new-badge"
                        >NEW</span
                      >
                      <slot
                        name="project-name-extra"
                        :project="project"
                        :version="version"
                      />
                    </div>
                    <span
                      v-if="showImageName && project.imageName"
                      class="project-image-name"
                    >
                      {{ project.imageName
                      }}{{ project.imageTag ? `:${project.imageTag}` : '' }}
                    </span>
                  </div>
                  <span
                    v-if="project.duration && project.duration > 0"
                    class="duration-text"
                  >
                    {{ formatDuration(project.duration) }}
                  </span>
                  <span v-else class="duration-text"></span>
                  <Tag color="blue" class="project-type-tag">
                    <span class="project-type-tag-inner">
                      <component
                        :is="getProjectTypeIcon(project.projectType || '')"
                        :size="15"
                        class="project-type-icon"
                        :class="`project-type-icon--${project.projectType || 'default'}`"
                      />
                      {{ getProjectTypeName(project.projectType || '') }}
                    </span>
                  </Tag>
                  <Tag
                    color="red"
                    class="version-tag version-tag--copyable"
                    :title="project.version ? '点击复制版本号' : undefined"
                    @click.stop="
                      project.version &&
                      copyToClipboard(project.version).then(() =>
                        message.success(`已复制：${project.version}`),
                      )
                    "
                  >
                    {{ project.version || '-' }}
                  </Tag>
                  <div class="project-actions">
                    <Tag
                      v-if="(project && project.status) !== 'success'"
                      :color="
                        getStatusConfig(
                          (project && project.status) || 'pending',
                        ).color
                      "
                      class="status-tag"
                    >
                      {{
                        getStatusConfig(
                          (project && project.status) || 'pending',
                        ).text
                      }}
                    </Tag>
                    <span
                      class="changelog-btn"
                      @click.stop="emit('openChangelog', version, project)"
                    >
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="11"
                        height="11"
                        viewBox="0 0 92 92"
                        fill="currentColor"
                        style="flex-shrink: 0"
                      >
                        <path
                          d="M90.156 41.965L50.036 1.848a5.918 5.918 0 0 0-8.372 0l-8.328 8.332 10.566 10.566a7.03 7.03 0 0 1 7.23 1.684 7.043 7.043 0 0 1 1.672 7.277l10.183 10.184a7.026 7.026 0 0 1 7.278 1.672 7.04 7.04 0 0 1 0 9.957 7.045 7.045 0 0 1-9.961 0 7.038 7.038 0 0 1-1.532-7.66L49.73 33.516v27.085a7.03 7.03 0 0 1 1.86 1.297 7.04 7.04 0 0 1 0 9.957 7.045 7.045 0 0 1-9.961 0 7.04 7.04 0 0 1 0-9.957 7.074 7.074 0 0 1 2.304-1.539V33.035a7.07 7.07 0 0 1-2.304-1.535 7.047 7.047 0 0 1-1.516-7.7L29.945 13.234 1.734 41.445a5.918 5.918 0 0 0 0 8.371l40.12 40.121a5.918 5.918 0 0 0 8.372 0l39.93-39.934a5.925 5.925 0 0 0 0-8.038z"
                        />
                      </svg>
                      {{
                        $t(
                          'deploy.packageDeployManagement.projectPackage.commitLog',
                        )
                      }}
                    </span>
                  </div>
                  <slot
                    name="project-row-actions"
                    :project="project"
                    :version="version"
                  />
                </div>
              </template>
            </div>
          </div>
          <!-- 前端列 -->
          <div
            v-if="
              getSortedProjects(version.children).some(
                (p) => p.projectType === 'frontend',
              )
            "
            class="project-column"
          >
            <div class="project-column-body">
              <template
                v-for="project in getSortedProjects(version.children).filter(
                  (p) => p.projectType === 'frontend',
                )"
                :key="project.id"
              >
                <div
                  class="project-item"
                  :class="[`project-type-${project.projectType || 'default'}`]"
                >
                  <div class="project-name-col">
                    <div class="project-name-wrapper">
                      <span class="project-name">{{
                        project.projectName || '-'
                      }}</span>
                      <span
                        v-if="
                          project.version && project.version === version.version
                        "
                        class="new-badge"
                        >NEW</span
                      >
                      <slot
                        name="project-name-extra"
                        :project="project"
                        :version="version"
                      />
                    </div>
                    <span
                      v-if="showImageName && project.imageName"
                      class="project-image-name"
                    >
                      {{ project.imageName
                      }}{{ project.imageTag ? `:${project.imageTag}` : '' }}
                    </span>
                  </div>
                  <span
                    v-if="project.duration && project.duration > 0"
                    class="duration-text"
                  >
                    {{ formatDuration(project.duration) }}
                  </span>
                  <span v-else class="duration-text"></span>
                  <Tag color="blue" class="project-type-tag">
                    <span class="project-type-tag-inner">
                      <component
                        :is="getProjectTypeIcon(project.projectType || '')"
                        :size="15"
                        class="project-type-icon"
                        :class="`project-type-icon--${project.projectType || 'default'}`"
                      />
                      {{ getProjectTypeName(project.projectType || '') }}
                    </span>
                  </Tag>
                  <Tag
                    color="red"
                    class="version-tag version-tag--copyable"
                    :title="project.version ? '点击复制版本号' : undefined"
                    @click.stop="
                      project.version &&
                      copyToClipboard(project.version).then(() =>
                        message.success(`已复制：${project.version}`),
                      )
                    "
                  >
                    {{ project.version || '-' }}
                  </Tag>
                  <div class="project-actions">
                    <Tag
                      v-if="(project && project.status) !== 'success'"
                      :color="
                        getStatusConfig(
                          (project && project.status) || 'pending',
                        ).color
                      "
                      class="status-tag"
                    >
                      {{
                        getStatusConfig(
                          (project && project.status) || 'pending',
                        ).text
                      }}
                    </Tag>
                    <span
                      class="changelog-btn"
                      @click.stop="emit('openChangelog', version, project)"
                    >
                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        width="11"
                        height="11"
                        viewBox="0 0 92 92"
                        fill="currentColor"
                        style="flex-shrink: 0"
                      >
                        <path
                          d="M90.156 41.965L50.036 1.848a5.918 5.918 0 0 0-8.372 0l-8.328 8.332 10.566 10.566a7.03 7.03 0 0 1 7.23 1.684 7.043 7.043 0 0 1 1.672 7.277l10.183 10.184a7.026 7.026 0 0 1 7.278 1.672 7.04 7.04 0 0 1 0 9.957 7.045 7.045 0 0 1-9.961 0 7.038 7.038 0 0 1-1.532-7.66L49.73 33.516v27.085a7.03 7.03 0 0 1 1.86 1.297 7.04 7.04 0 0 1 0 9.957 7.045 7.045 0 0 1-9.961 0 7.04 7.04 0 0 1 0-9.957 7.074 7.074 0 0 1 2.304-1.539V33.035a7.07 7.07 0 0 1-2.304-1.535 7.047 7.047 0 0 1-1.516-7.7L29.945 13.234 1.734 41.445a5.918 5.918 0 0 0 0 8.371l40.12 40.121a5.918 5.918 0 0 0 8.372 0l39.93-39.934a5.925 5.925 0 0 0 0-8.038z"
                        />
                      </svg>
                      {{
                        $t(
                          'deploy.packageDeployManagement.projectPackage.commitLog',
                        )
                      }}
                    </span>
                  </div>
                  <slot
                    name="project-row-actions"
                    :project="project"
                    :version="version"
                  />
                </div>
              </template>
            </div>
          </div>
        </div>
      </CollapsePanel>
    </Collapse>
  </Spin>
</template>

<style scoped>
@import './project-list-shared.css';

@keyframes pulse {
  0%,
  100% {
    opacity: 1;
  }

  50% {
    opacity: 0.7;
  }
}

.current-version-tag {
  flex-shrink: 0;
  font-size: 14px;
  font-weight: 600;
  animation: pulse 2s ease-in-out infinite;
}

.version-header-content {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  min-width: 0;
  padding-right: 16px;
  gap: 16px;
}

.version-header-main {
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  min-width: 0;
  gap: 16px;
}

.version-header-actions {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 8px;
}

.version-tag--copyable {
  cursor: pointer;
  user-select: none;
}

.version-tag--copyable:hover {
  opacity: 0.8;
}

.project-actions {
  display: flex;
  gap: 5px;
  align-items: center;
  justify-content: flex-end;
  justify-self: end;
}

.duration-text {
  font-size: 13px;
  color: hsl(var(--muted-foreground));
  white-space: nowrap;
  cursor: default;
}

.project-type-tag-inner {
  display: inline-flex;
  gap: 5px;
  align-items: center;
}

:deep(.project-type-icon--backend) {
  color: #69b1ff;
}

:deep(.project-type-icon--frontend) {
  color: #95de64;
}

:deep(.project-type-icon--submodule) {
  color: #ffd666;
}

:deep(.project-type-icon--default) {
  color: #d9d9d9;
}

.changelog-btn {
  display: inline-flex;
  flex-shrink: 0;
  gap: 4px;
  align-items: center;
  justify-content: center;
  height: 24px;
  padding: 0 8px;
  font-size: 11px;
  color: #f05033;
  white-space: nowrap;
  cursor: pointer;
  border: 1px solid #f05033;
  border-radius: 4px;
  opacity: 0.85;
  transition:
    opacity 0.15s,
    background-color 0.15s;
}

.changelog-btn:hover {
  background-color: rgb(240 80 51 / 8%);
  opacity: 1;
}

.project-name-wrapper {
  display: inline-flex;
  gap: 5px;
  align-items: center;
  min-width: 0;
  overflow: hidden;
}

.new-badge {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  height: 16px;
  padding: 0 5px;
  font-size: 10px;
  font-weight: 700;
  line-height: 1;
  color: #fff;
  letter-spacing: 0.5px;
  background: #52c41a;
  border-radius: 3px;
}

:deep(.ant-btn-text) svg {
  transition: all 0.2s ease;
}

:deep(.ant-btn-text):hover svg {
  color: hsl(var(--primary));
  transform: scale(1.1);
}
</style>
