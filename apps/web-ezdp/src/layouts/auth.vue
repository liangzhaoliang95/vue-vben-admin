<script lang="ts" setup>
import { computed } from 'vue';

import { AuthPageLayout } from '@vben/layouts';
import { preferences } from '@vben/preferences';

import { ArrowDownToLine, MoveUpRight } from 'lucide-vue-next';

import { $t } from '#/locales';

const appName = computed(() => preferences.app.name);
const logo = computed(() => preferences.logo.source);
const logoDark = computed(() => preferences.logo.sourceDark);
</script>

<template>
  <AuthPageLayout
    :app-name="appName"
    :logo="logo"
    :logo-dark="logoDark"
    :page-description="$t('authentication.pageDesc')"
    :page-title="$t('authentication.pageTitle')"
  >
    <!-- 自定义工具栏 -->
    <!-- <template #toolbar></template> -->
    <template #panel-extra>
      <RouterLink
        class="desktop-login-entry"
        to="/desktop/download"
        target="_blank"
        rel="noopener noreferrer"
      >
        <span class="desktop-login-entry__icon"><ArrowDownToLine /></span>
        <span class="desktop-login-entry__copy">
          <b>下载 EZDP 桌面客户端</b>
          <small>原生构建 · 专注发布 · MCP 接入</small>
        </span>
        <MoveUpRight class="desktop-login-entry__arrow" />
      </RouterLink>
    </template>
  </AuthPageLayout>
</template>

<style scoped>
.desktop-login-entry {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  width: fit-content;
  max-width: min(100%, 340px);
  margin: 1.35rem auto 0;
  padding: 0.55rem 0.7rem;
  border: 1px solid rgb(135 169 218 / 22%);
  border-radius: 0.8rem;
  background: rgb(20 35 57 / 40%);
  color: inherit;
  text-align: left;
  transition:
    border-color 160ms ease,
    background-color 160ms ease;
}

.desktop-login-entry:hover {
  border-color: rgb(135 176 241 / 55%);
  background: rgb(28 48 77 / 62%);
}

.desktop-login-entry:focus-visible {
  outline: 2px solid #9ac0ff;
  outline-offset: 3px;
}

.desktop-login-entry__icon {
  display: grid;
  width: 2rem;
  height: 2rem;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 0.6rem;
  background: rgb(112 158 232 / 15%);
  color: #a8c7fa;
}

.desktop-login-entry__icon svg,
.desktop-login-entry__arrow {
  width: 1rem;
  height: 1rem;
}

.desktop-login-entry__copy {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
}

.desktop-login-entry__copy b {
  font-size: 0.8rem;
  font-weight: 600;
}

.desktop-login-entry__copy small {
  color: #9caabc;
  font-size: 0.66rem;
}

.desktop-login-entry__arrow {
  margin-left: 0.3rem;
  color: #9caabc;
}
</style>
