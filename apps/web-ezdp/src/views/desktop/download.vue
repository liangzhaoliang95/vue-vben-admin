<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';

import { Button, message } from 'ant-design-vue';
import {
  Apple,
  ArrowDownToLine,
  ArrowLeft,
  Cpu,
  Gauge,
  GitBranch,
  Network,
  Workflow,
} from 'lucide-vue-next';

import { SystemConfig } from '#/api/system/config';

defineOptions({ name: 'DesktopDownload' });

interface DesktopReleaseManifest {
  version?: string;
  latest?: {
    assets?: Array<{
      arch: string;
      os: string;
      url: string;
    }>;
    version?: string;
  };
}

const router = useRouter();
const config = ref<SystemConfig.ConfigData>();
const release = ref<DesktopReleaseManifest>();
const loading = ref(true);
const version = computed(
  () => release.value?.version || release.value?.latest?.version || '—',
);
const base = computed(() =>
  (config.value?.desktopDownloadBase || '').replace(/\/+$/, ''),
);
const hasMacAsset = (arch: 'amd64' | 'arm64') =>
  release.value?.latest?.assets?.some(
    (asset) => asset.os === 'darwin' && asset.arch === arch,
  ) ?? false;
const downloadUrl = (arch: 'amd64' | 'arm64') =>
  base.value && hasMacAsset(arch)
    ? `${base.value}/EZDP-${version.value}-macos-${arch}.dmg`
    : '';
const appleUrl = computed(() => downloadUrl('arm64'));
const intelUrl = computed(() => downloadUrl('amd64'));
const windowsUrl = computed(() => {
  const available =
    release.value?.latest?.assets?.some(
      (asset) => asset.os === 'windows' && asset.arch === 'amd64',
    ) ?? false;
  return base.value && available
    ? `${base.value}/EZDP-${version.value}-windows-amd64.zip`
    : '';
});

onMounted(async () => {
  try {
    config.value = await SystemConfig.getConfig();
    if (!base.value) throw new Error('未配置桌面客户端下载地址');
    const response = await fetch(`${base.value}/version.json`, {
      cache: 'no-store',
    });
    if (!response.ok) throw new Error('桌面版本清单读取失败');
    const manifest = (await response.json()) as DesktopReleaseManifest;
    const manifestVersion = manifest.version || manifest.latest?.version || '';
    if (!/^\d+\.\d+\.\d+$/.test(manifestVersion)) {
      throw new Error('桌面版本清单中的版本号无效');
    }
    release.value = manifest;
  } catch {
    message.warning('客户端版本清单暂时无法读取，请稍后刷新页面');
  } finally {
    loading.value = false;
  }
});
</script>

<template>
  <main class="desktop-download-page">
    <div class="desktop-download-page__ambient" aria-hidden="true"></div>
    <header class="desktop-download-page__nav">
      <RouterLink class="desktop-download-page__brand" to="/auth/login">
        <img src="/favicon.ico" alt="" />
        <span>EZDP <small>DESKTOP</small></span>
      </RouterLink>
      <Button
        class="desktop-download-page__back"
        @click="router.replace('/auth/login')"
      >
        <ArrowLeft class="mr-1 size-4" /> 返回
      </Button>
    </header>

    <section class="desktop-download-page__hero">
      <div class="desktop-download-page__eyebrow">
        <span></span> DESKTOP RELEASE
      </div>
      <h1>让构建与发布<br /><em>回到你的桌面。</em></h1>
      <p class="desktop-download-page__lead">
        为日常交付准备的原生桌面工作台。构建、管理、发布与自动化工具，在一个安静而顺手的空间里协同工作。
      </p>

      <div class="desktop-download-page__version-line">
        <span class="desktop-download-page__live-dot"></span>
        <span>{{ loading ? '正在检查版本' : `当前版本 ${version}` }}</span>
        <span class="desktop-download-page__divider"></span>
        <span>macOS 13 或更高版本</span>
        <span class="desktop-download-page__divider"></span>
        <span>Apple Silicon 与 Intel</span>
      </div>

      <div class="desktop-download-page__downloads">
        <a
          class="desktop-download-page__download desktop-download-page__download--primary"
          :href="appleUrl || undefined"
          :aria-disabled="!appleUrl"
          :download="!!appleUrl"
        >
          <span class="desktop-download-page__download-icon"><Apple /></span>
          <span class="desktop-download-page__download-copy">
            <strong>下载 Apple 芯片版</strong>
            <small>arm64 · M1 / M2 / M3 / M4 · DMG</small>
          </span>
          <ArrowDownToLine class="desktop-download-page__download-arrow" />
        </a>
        <a
          class="desktop-download-page__download"
          :href="intelUrl || undefined"
          :aria-disabled="!intelUrl"
          :download="!!intelUrl"
        >
          <span class="desktop-download-page__download-icon"><Cpu /></span>
          <span class="desktop-download-page__download-copy">
            <strong>下载 Intel 版</strong>
            <small>x86_64 / amd64 · Intel Mac · DMG</small>
          </span>
          <ArrowDownToLine class="desktop-download-page__download-arrow" />
        </a>
      </div>
      <p class="desktop-download-page__download-hint">
        请在“关于本机”查看芯片类型，再选择对应的 macOS 版本。
      </p>
      <a
        class="desktop-download-page__windows-download"
        :href="windowsUrl || undefined"
        :aria-disabled="!windowsUrl"
        :download="!!windowsUrl"
      >
        <Cpu />
        <span>
          <strong>Windows x64</strong>
          <small>amd64 · ZIP 便携版</small>
        </span>
        <ArrowDownToLine />
      </a>

      <div
        class="desktop-download-page__showcase"
        aria-label="EZDP 桌面端界面示意"
      >
        <div class="desktop-download-page__window">
          <div class="desktop-download-page__window-bar">
            <span class="desktop-download-page__traffic">
              <i></i><i></i><i></i>
            </span>
            <span>EZDP · 构建工作台</span>
            <span class="desktop-download-page__window-state">READY</span>
          </div>
          <div class="desktop-download-page__window-body">
            <aside class="desktop-download-page__rail">
              <div class="desktop-download-page__rail-mark">E</div>
              <Workflow /><GitBranch /><Network />
            </aside>
            <div class="desktop-download-page__workspace">
              <div class="desktop-download-page__workspace-head">
                <div>
                  <small>BUILD / RELEASE</small><strong>交付工作台</strong>
                </div>
                <span>发布流水线 · ⌘ ↵</span>
              </div>
              <div class="desktop-download-page__pipeline">
                <div class="desktop-download-page__pipeline-title">
                  <span>版本构建</span><small>v1.0.148 · production</small>
                </div>
                <div class="desktop-download-page__pipeline-track">
                  <span></span><span></span><span></span><span></span>
                </div>
                <div class="desktop-download-page__pipeline-steps">
                  <span>源代码</span>
                  <span>依赖检查</span>
                  <span>构建产物</span>
                  <span>发布环境</span>
                </div>
              </div>
              <div class="desktop-download-page__terminal">
                <div><i></i><i></i><i></i><small>BUILD OUTPUT</small></div>
                <code><b>✓</b> dependencies resolved <time>0.42s</time></code>
                <code>
                  <b>✓</b> production bundle generated <time>2.18s</time>
                </code>
                <code><b>✓</b> release package ready <time>100%</time></code>
              </div>
            </div>
          </div>
        </div>
        <div class="desktop-download-page__showcase-label">
          <span>EZDP WORKSPACE</span><span>BUILD WITH FOCUS</span>
        </div>
      </div>
    </section>

    <section class="desktop-download-page__features">
      <div class="desktop-download-page__section-intro">
        <span>MADE FOR THE DELIVERY LOOP</span>
        <h2>少一点切换，多一点推进。</h2>
      </div>
      <article>
        <div class="desktop-download-page__feature-icon"><Gauge /></div>
        <h3>原生构建，纵享丝滑</h3>
        <p>
          专为 macOS
          构建的桌面客户端。项目、终端与发布操作响应更直接，日常工作保持连贯。
        </p>
      </article>
      <article>
        <div class="desktop-download-page__feature-icon">
          <ArrowDownToLine />
        </div>
        <h3>专注构建与发布</h3>
        <p>
          从代码分支到构建产物，再到目标环境发布，把交付中频繁使用的动作收进同一工作台。
        </p>
      </article>
      <article>
        <div class="desktop-download-page__feature-icon"><Network /></div>
        <h3>MCP 接入开发工作流</h3>
        <p>
          将桌面端能力接入支持 MCP 的工具，让 AI
          助手能在你的授权下协助处理项目任务。
        </p>
      </article>
    </section>

    <footer class="desktop-download-page__footer">
      <span>EZDP DESKTOP <i>·</i> BUILT FOR DELIVERY</span>
      <RouterLink to="/auth/login">返回 EZDP 网页版 <span>↗</span></RouterLink>
    </footer>
  </main>
</template>

<style scoped>
.desktop-download-page {
  --ink: #e9edf4;
  --muted: #929bab;
  --accent: #75a9ff;
  --line: rgb(211 222 241 / 10%);
  position: relative;
  min-height: 100vh;
  overflow: hidden;
  background: #0b1018;
  color: var(--ink);
  font-family:
    Inter,
    'SF Pro Display',
    -apple-system,
    BlinkMacSystemFont,
    'Segoe UI',
    sans-serif;
}

.desktop-download-page__ambient {
  position: absolute;
  z-index: 0;
  top: -420px;
  left: 50%;
  width: 1150px;
  height: 880px;
  transform: translateX(-50%);
  pointer-events: none;
  background: radial-gradient(
    ellipse,
    rgb(45 100 185 / 22%),
    rgb(11 16 24 / 0%) 68%
  );
}

.desktop-download-page__nav,
.desktop-download-page__hero,
.desktop-download-page__features,
.desktop-download-page__footer {
  position: relative;
  z-index: 1;
  width: min(100% - 48px, 1080px);
  margin-inline: auto;
}

.desktop-download-page__nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 76px;
  border-bottom: 1px solid var(--line);
}

.desktop-download-page__brand {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  color: var(--ink);
  font-size: 0.95rem;
  font-weight: 700;
  letter-spacing: 0.08em;
}

.desktop-download-page__brand img {
  width: 27px;
  height: 27px;
  border-radius: 7px;
}
.desktop-download-page__brand small {
  margin-left: 0.25rem;
  color: #7e899a;
  font-size: 0.6rem;
  letter-spacing: 0.17em;
}
.desktop-download-page__back {
  border-color: var(--line);
  background: transparent;
  color: #bac3d0;
}

.desktop-download-page__hero {
  padding-top: 76px;
  text-align: center;
}
.desktop-download-page__eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  color: #9bbdf3;
  font:
    600 0.68rem/1.4 ui-monospace,
    SFMono-Regular,
    Menlo,
    monospace;
  letter-spacing: 0.19em;
}
.desktop-download-page__eyebrow span,
.desktop-download-page__live-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #73a7ff;
  box-shadow: 0 0 14px #73a7ff;
}
.desktop-download-page__hero h1 {
  margin: 1.25rem 0 0;
  font-size: clamp(2.7rem, 6vw, 5rem);
  font-weight: 640;
  letter-spacing: -0.065em;
  line-height: 1.08;
}
.desktop-download-page__hero h1 em {
  color: #8db7fb;
  font-style: normal;
}
.desktop-download-page__lead {
  max-width: 610px;
  margin: 1.3rem auto 0;
  color: #a5aebb;
  font-size: 1rem;
  line-height: 1.9;
}
.desktop-download-page__version-line {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.7rem;
  margin-top: 1.65rem;
  color: #9da8b8;
  font-size: 0.76rem;
}
.desktop-download-page__live-dot {
  width: 5px;
  height: 5px;
}
.desktop-download-page__divider {
  width: 3px;
  height: 3px;
  border-radius: 50%;
  background: #586272;
}
.desktop-download-page__downloads {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.7rem;
  width: min(100%, 590px);
  margin: 1.65rem auto 0;
}
.desktop-download-page__download {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  min-height: 76px;
  padding: 0.8rem 1rem;
  border: 1px solid rgb(190 206 231 / 14%);
  border-radius: 0.9rem;
  background: rgb(20 28 40 / 82%);
  color: var(--ink);
  text-align: left;
  transition: 180ms ease;
}
.desktop-download-page__download:hover {
  transform: translateY(-2px);
  border-color: rgb(126 173 247 / 62%);
  background: #172337;
}
.desktop-download-page__download:focus-visible,
.desktop-download-page__copy:focus-visible {
  outline: 2px solid #9ac0ff;
  outline-offset: 3px;
}
.desktop-download-page__download[aria-disabled='true'] {
  cursor: wait;
  opacity: 0.6;
}
.desktop-download-page__download.is-recommended {
  border-color: rgb(126 173 247 / 38%);
}
.desktop-download-page__download-icon {
  display: grid;
  width: 38px;
  height: 38px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 0.7rem;
  background: rgb(107 157 236 / 12%);
  color: #9abfff;
}
.desktop-download-page__download-icon svg {
  width: 19px;
  height: 19px;
}
.desktop-download-page__download-copy {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 0.22rem;
}
.desktop-download-page__download-copy strong {
  font-size: 0.85rem;
  font-weight: 600;
}
.desktop-download-page__download-copy small {
  color: #97a3b3;
  font-size: 0.68rem;
}
.desktop-download-page__download-arrow {
  width: 17px;
  height: 17px;
  margin-left: auto;
  color: #95baff;
}
.desktop-download-page__download-hint {
  margin-top: 0.8rem;
  color: #8f9bad;
  font-size: 0.72rem;
}
.desktop-download-page__windows-download {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  margin-top: 0.75rem;
  color: #aab7c9;
  font-size: 0.72rem;
}
.desktop-download-page__windows-download > svg {
  width: 15px;
  height: 15px;
  color: #96b9f4;
}
.desktop-download-page__windows-download span {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.1rem;
}
.desktop-download-page__windows-download strong {
  font-size: 0.72rem;
  font-weight: 600;
}
.desktop-download-page__windows-download small {
  color: #8491a3;
  font-size: 0.62rem;
}

.desktop-download-page__showcase {
  width: min(100%, 850px);
  margin: 3.5rem auto 0;
  padding: 12px;
  border: 1px solid rgb(180 202 236 / 12%);
  border-radius: 1.1rem;
  background: linear-gradient(145deg, rgb(30 43 62 / 85%), rgb(14 20 29 / 95%));
  box-shadow:
    0 30px 100px rgb(0 0 0 / 35%),
    0 0 90px rgb(53 100 168 / 9%);
  text-align: left;
}
.desktop-download-page__window {
  overflow: hidden;
  border: 1px solid rgb(211 222 241 / 12%);
  border-radius: 0.65rem;
  background: #101722;
}
.desktop-download-page__window-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 38px;
  padding: 0 0.8rem;
  border-bottom: 1px solid rgb(211 222 241 / 9%);
  color: #8d99aa;
  font-size: 0.66rem;
}
.desktop-download-page__traffic {
  display: flex;
  gap: 5px;
  width: 85px;
}
.desktop-download-page__traffic i,
.desktop-download-page__terminal > div i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #ee6a65;
}
.desktop-download-page__traffic i:nth-child(2),
.desktop-download-page__terminal > div i:nth-child(2) {
  background: #e4b44f;
}
.desktop-download-page__traffic i:nth-child(3),
.desktop-download-page__terminal > div i:nth-child(3) {
  background: #64bb81;
}
.desktop-download-page__window-state {
  color: #83d0a1;
  font:
    600 0.57rem ui-monospace,
    monospace;
  letter-spacing: 0.1em;
}
.desktop-download-page__window-body {
  display: flex;
  min-height: 296px;
}
.desktop-download-page__rail {
  display: flex;
  width: 58px;
  flex: 0 0 auto;
  flex-direction: column;
  align-items: center;
  gap: 1.2rem;
  padding: 1rem 0;
  border-right: 1px solid rgb(211 222 241 / 8%);
  color: #768397;
}
.desktop-download-page__rail svg {
  width: 15px;
  height: 15px;
}
.desktop-download-page__rail-mark {
  display: grid;
  width: 25px;
  height: 25px;
  margin-bottom: 0.4rem;
  place-items: center;
  border: 1px solid rgb(123 169 241 / 35%);
  border-radius: 7px;
  color: #a8c7fb;
  font-size: 0.7rem;
  font-weight: 700;
}
.desktop-download-page__workspace {
  flex: 1;
  padding: 1.25rem 1.4rem 1.35rem;
}
.desktop-download-page__workspace-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.desktop-download-page__workspace-head div {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}
.desktop-download-page__workspace-head small,
.desktop-download-page__workspace-head > span {
  color: #748298;
  font:
    0.58rem ui-monospace,
    monospace;
  letter-spacing: 0.11em;
}
.desktop-download-page__workspace-head strong {
  color: #e2e8f2;
  font-size: 1rem;
  font-weight: 600;
}
.desktop-download-page__workspace-head > span {
  letter-spacing: 0;
}
.desktop-download-page__pipeline {
  margin-top: 1rem;
  padding: 0.9rem 1rem;
  border: 1px solid rgb(199 216 242 / 10%);
  border-radius: 0.6rem;
  background: rgb(22 31 44 / 80%);
}
.desktop-download-page__pipeline-title {
  display: flex;
  justify-content: space-between;
  color: #d9e2f0;
  font-size: 0.72rem;
}
.desktop-download-page__pipeline-title small {
  color: #8491a3;
  font:
    0.59rem ui-monospace,
    monospace;
}
.desktop-download-page__pipeline-track {
  display: flex;
  gap: 5px;
  margin-top: 0.85rem;
}
.desktop-download-page__pipeline-track span {
  position: relative;
  height: 3px;
  flex: 1;
  overflow: hidden;
  border-radius: 3px;
  background: #293748;
}
.desktop-download-page__pipeline-track span::after {
  position: absolute;
  inset: 0;
  background: linear-gradient(90deg, #6999e8, #9bc2ff);
  content: '';
}
.desktop-download-page__pipeline-steps {
  display: flex;
  justify-content: space-between;
  margin-top: 0.45rem;
  color: #8490a2;
  font-size: 0.57rem;
}
.desktop-download-page__terminal {
  display: flex;
  flex-direction: column;
  gap: 0.68rem;
  margin-top: 0.75rem;
  padding: 0.8rem 0.9rem;
  border: 1px solid rgb(199 216 242 / 9%);
  border-radius: 0.6rem;
  background: #0c121b;
}
.desktop-download-page__terminal > div {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-bottom: 0.15rem;
}
.desktop-download-page__terminal > div i {
  width: 5px;
  height: 5px;
}
.desktop-download-page__terminal > div small {
  margin-left: 0.4rem;
  color: #778499;
  font:
    0.55rem ui-monospace,
    monospace;
  letter-spacing: 0.1em;
}
.desktop-download-page__terminal code {
  display: flex;
  gap: 0.5rem;
  color: #aab6c7;
  font:
    0.61rem ui-monospace,
    SFMono-Regular,
    Menlo,
    monospace;
}
.desktop-download-page__terminal code b {
  color: #82cea1;
  font-weight: 500;
}
.desktop-download-page__terminal time {
  margin-left: auto;
  color: #78869a;
}
.desktop-download-page__showcase-label {
  display: flex;
  justify-content: space-between;
  padding: 0.65rem 0.2rem 0.05rem;
  color: #718096;
  font:
    0.55rem ui-monospace,
    monospace;
  letter-spacing: 0.12em;
}

.desktop-download-page__features {
  display: grid;
  grid-template-columns: 1.15fr repeat(3, 1fr);
  gap: 1rem;
  padding-block: 5.5rem 4.5rem;
  border-bottom: 1px solid var(--line);
}
.desktop-download-page__section-intro {
  padding-right: 1rem;
}
.desktop-download-page__section-intro > span {
  color: #8096b7;
  font:
    0.58rem ui-monospace,
    monospace;
  letter-spacing: 0.12em;
}
.desktop-download-page__section-intro h2 {
  margin-top: 0.7rem;
  color: #e2e8f1;
  font-size: 1.45rem;
  font-weight: 600;
  letter-spacing: -0.04em;
  line-height: 1.35;
}
.desktop-download-page__features article {
  padding: 0.2rem 0.4rem;
}
.desktop-download-page__feature-icon {
  display: grid;
  width: 34px;
  height: 34px;
  place-items: center;
  border: 1px solid rgb(124 167 237 / 18%);
  border-radius: 0.65rem;
  background: rgb(105 150 222 / 9%);
  color: #9bbdf5;
}
.desktop-download-page__feature-icon svg {
  width: 16px;
  height: 16px;
}
.desktop-download-page__features h3 {
  margin-top: 0.85rem;
  color: #e0e6ef;
  font-size: 0.82rem;
  font-weight: 600;
}
.desktop-download-page__features article p {
  margin-top: 0.45rem;
  color: #8d99a9;
  font-size: 0.7rem;
  line-height: 1.8;
}
.desktop-download-page__footer {
  display: flex;
  justify-content: space-between;
  padding-block: 1.3rem 1.8rem;
  color: #748196;
  font:
    0.58rem ui-monospace,
    monospace;
  letter-spacing: 0.06em;
}
.desktop-download-page__footer i {
  padding-inline: 0.25rem;
  color: #52617a;
  font-style: normal;
}
.desktop-download-page__footer a {
  color: #a2b0c2;
  font-family:
    Inter,
    -apple-system,
    BlinkMacSystemFont,
    'Segoe UI',
    sans-serif;
  letter-spacing: 0;
}
.desktop-download-page__footer a span {
  padding-left: 0.2rem;
  color: #8cb4f4;
}

@media (max-width: 760px) {
  .desktop-download-page__nav,
  .desktop-download-page__hero,
  .desktop-download-page__features,
  .desktop-download-page__footer {
    width: min(100% - 32px, 540px);
  }
  .desktop-download-page__hero {
    padding-top: 52px;
  }
  .desktop-download-page__hero h1 {
    font-size: clamp(2.55rem, 12vw, 4rem);
  }
  .desktop-download-page__lead {
    font-size: 0.9rem;
  }
  .desktop-download-page__features {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 1.6rem 1rem;
    padding-block: 3.5rem;
  }
  .desktop-download-page__section-intro {
    grid-column: 1 / -1;
  }
}

@media (max-width: 520px) {
  .desktop-download-page__version-line {
    flex-wrap: wrap;
    gap: 0.45rem;
    font-size: 0.66rem;
  }
  .desktop-download-page__downloads {
    grid-template-columns: 1fr;
  }
  .desktop-download-page__showcase {
    margin-top: 2.5rem;
    padding: 7px;
  }
  .desktop-download-page__window-body {
    min-height: 250px;
  }
  .desktop-download-page__rail {
    width: 42px;
  }
  .desktop-download-page__workspace {
    padding: 0.9rem 0.7rem;
  }
  .desktop-download-page__workspace-head > span {
    display: none;
  }
  .desktop-download-page__pipeline {
    padding: 0.7rem;
  }
  .desktop-download-page__pipeline-steps {
    font-size: 0.48rem;
  }
  .desktop-download-page__terminal {
    padding: 0.7rem;
  }
  .desktop-download-page__terminal code {
    font-size: 0.51rem;
  }
  .desktop-download-page__footer {
    gap: 0.7rem;
    font-size: 0.49rem;
  }
}

@media (prefers-reduced-motion: reduce) {
  .desktop-download-page__download {
    transition: none;
  }
}
</style>
