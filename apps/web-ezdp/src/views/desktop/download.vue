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
  Network,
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
const showcaseImage = (name: string) =>
  `${import.meta.env.BASE_URL}desktop-showcase/${name}`;
const showcaseScreens = [
  {
    id: 'release',
    label: '版本发布',
    title: '版本管理与发布',
    description: '查看构建版本并执行增量或全量发布。',
    image: showcaseImage('release.jpg'),
  },
  {
    id: 'logs',
    label: '实时日志',
    title: '实时构建日志',
    description: '聚合任务输出，快速定位构建状态。',
    image: showcaseImage('logs.jpg'),
  },
  {
    id: 'build',
    label: '项目构建',
    title: '项目构建工作台',
    description: '集中执行构建预检、单项目构建与全量构建。',
    image: showcaseImage('build.jpg'),
  },
] as const;
const activeScreenId = ref<(typeof showcaseScreens)[number]['id']>('release');
const activeScreen = computed(
  () => showcaseScreens.find(({ id }) => id === activeScreenId.value)!,
);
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
        aria-label="EZDP 桌面端界面截图"
      >
        <div class="desktop-download-page__showcase-bar">
          <div class="desktop-download-page__traffic">
            <i></i><i></i><i></i>
          </div>
          <div class="desktop-download-page__showcase-tabs">
            <button
              v-for="screen in showcaseScreens"
              :key="screen.id"
              type="button"
              :class="{ 'is-active': activeScreenId === screen.id }"
              @click="activeScreenId = screen.id"
            >
              {{ screen.label }}
            </button>
          </div>
          <span class="desktop-download-page__window-state">EZDP DESKTOP</span>
        </div>
        <figure class="desktop-download-page__screenshot">
          <img :src="activeScreen.image" :alt="activeScreen.title" />
          <figcaption class="desktop-download-page__showcase-label">
            <strong>{{ activeScreen.title }}</strong>
            <span>{{ activeScreen.description }}</span>
          </figcaption>
        </figure>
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
  overflow: hidden;
  border: 1px solid rgb(180 202 236 / 14%);
  border-radius: 1.1rem;
  background: #111925;
  box-shadow:
    0 30px 100px rgb(0 0 0 / 35%),
    0 0 90px rgb(53 100 168 / 9%);
  text-align: left;
}
.desktop-download-page__showcase-bar {
  display: flex;
  min-height: 48px;
  align-items: center;
  gap: 1.1rem;
  padding: 0.45rem 0.85rem;
  border-bottom: 1px solid rgb(211 222 241 / 9%);
}
.desktop-download-page__traffic {
  display: flex;
  flex: 0 0 auto;
  gap: 5px;
}
.desktop-download-page__traffic i {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #ee6a65;
}
.desktop-download-page__traffic i:nth-child(2) {
  background: #e4b44f;
}
.desktop-download-page__traffic i:nth-child(3) {
  background: #64bb81;
}
.desktop-download-page__showcase-tabs {
  display: flex;
  flex: 1;
  gap: 0.3rem;
}
.desktop-download-page__showcase-tabs button {
  border: 0;
  border-radius: 0.45rem;
  background: transparent;
  padding: 0.45rem 0.65rem;
  color: #8996a8;
  font-size: 0.68rem;
  transition:
    background-color 160ms ease,
    color 160ms ease;
}
.desktop-download-page__showcase-tabs button:hover,
.desktop-download-page__showcase-tabs button.is-active {
  background: rgb(127 154 197 / 14%);
  color: #e2e9f4;
}
.desktop-download-page__showcase-tabs button:focus-visible {
  outline: 2px solid #9ac0ff;
  outline-offset: 2px;
}
.desktop-download-page__window-state {
  color: #83d0a1;
  font:
    600 0.57rem ui-monospace,
    monospace;
  letter-spacing: 0.1em;
}
.desktop-download-page__screenshot {
  margin: 0;
  padding: 0.75rem;
}
.desktop-download-page__screenshot img {
  display: block;
  width: 100%;
  height: auto;
  border: 1px solid rgb(211 222 241 / 12%);
  border-radius: 0.55rem;
}
.desktop-download-page__showcase-label {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.7rem 0.15rem 0.1rem;
}
.desktop-download-page__showcase-label strong {
  color: #dfe7f2;
  font-size: 0.7rem;
  font-weight: 600;
}
.desktop-download-page__showcase-label span {
  color: #8592a5;
  font-size: 0.65rem;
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
  .desktop-download-page__showcase-bar {
    gap: 0.55rem;
    padding-inline: 0.6rem;
  }
  .desktop-download-page__showcase-tabs button {
    padding-inline: 0.45rem;
    font-size: 0.62rem;
  }
  .desktop-download-page__window-state {
    display: none;
  }
  .desktop-download-page__screenshot {
    padding: 0.4rem;
  }
  .desktop-download-page__showcase-label {
    flex-direction: column;
    gap: 0.2rem;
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
