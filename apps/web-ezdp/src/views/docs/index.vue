<script setup lang="ts">
import type { Block, Operation } from './data';
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { preferences } from '@vben/preferences';
import { useLocalStorage } from '@vueuse/core';
import { useRoute } from 'vue-router';
import { message } from 'ant-design-vue';

import { SystemConfig } from '#/api/system/config';
import { guides, pages, resolveDoc, structures } from './data';
import { deployHttp } from './content/http';
import Example from './Example.vue';

defineOptions({ name: 'DocCenter' });
const dark = useLocalStorage('ezdp-docs-dark', true);
const themeLabel = computed(() =>
  dark.value ? '切换到亮色主题' : '切换到暗色主题',
);
const route = useRoute();
const page = computed(() => resolveDoc(route.query.doc));
const guide = computed(() => page.value.guide);
const doc = computed(() => page.value.item);
const isTcp = computed(() => guide.value.transport === 'TCP');
const isBuild = computed(() => guide.value.transport === 'WebSocket');
const search = ref('');
const open = ref(false);
const reader = ref<HTMLElement>();
const config = ref<SystemConfig.ConfigData>();
const ready = ref(false);
const index = ref(0);
const block = computed(
  () => doc.value.blocks[index.value] ?? doc.value.blocks[0],
);
const schema = computed(() => {
  const b = block.value;
  if (!b) return [];
  const data = (b.value as { data?: { taskType?: string } } | null)?.data;
  return structures(b.schema, data?.taskType);
});
const links = computed(() =>
  guide.value.groups.flatMap((g) => g.items as Operation[]),
);
const following = computed(
  () => links.value[links.value.indexOf(doc.value) + 1],
);
const matches = computed(() =>
  pages.filter(({ guide: g, item }) =>
    [
      g.name,
      g.label,
      item.title,
      item.path,
      item.description,
      ...item.blocks.flatMap((b) => [
        b.label,
        JSON.stringify(b.value),
        ...structures(b.schema).flat(3),
      ]),
    ]
      .join(' ')
      .toLowerCase()
      .includes(search.value.trim().toLowerCase()),
  ),
);
const api = computed(() => {
  const domain = (config.value?.platformDomain || location.origin).replace(
    /\/+$/,
    '',
  );
  const prefix = (config.value?.apiPrefix ?? '/server/ezdp').replace(
    /^\/+|\/+$/g,
    '',
  );
  return domain + (prefix ? '/' + prefix : '');
});
const endpoint = computed(() => {
  if (isTcp.value)
    return (
      config.value?.serverAgentAddr
        ?.replace(/^\w+:\/\//, '')
        .replace(/\/+$/, '') || 'HOST:PORT'
    );
  if (doc.value.method === 'POST') return api.value + doc.value.path;
  return isBuild.value
    ? api.value.replace(/^http/i, 'ws') + '/ws/agent'
    : api.value + '/nc/deployAgent';
});
const example = computed(() => {
  const b = block.value;
  if (!b) return '';
  return b.value === null
    ? '00 00 00 01 ' + b.code?.slice(2)
    : JSON.stringify(b.value, null, 2);
});
function href(id: string) {
  return { path: '/docs', query: { doc: id } };
}
function close() {
  open.value = false;
  search.value = '';
}
async function reset() {
  close();
  index.value = 0;
  await nextTick();
  reader.value?.scrollTo(0, 0);
  reader.value?.parentElement
    ?.querySelector('a[aria-current="page"].entry')
    ?.scrollIntoView({ block: 'nearest' });
}
watch(() => doc.value.id, reset);
onMounted(async () => {
  await reset();
  try {
    config.value = await SystemConfig.getConfig();
  } catch {
    message.warning('平台地址读取失败，请向管理员确认接入地址');
  } finally {
    ready.value = true;
  }
});
async function copyAddress() {
  try {
    await navigator.clipboard.writeText(endpoint.value);
    message.success('地址已复制');
  } catch {
    message.warning('请手动复制地址');
  }
}
function typeName(type: string): string {
  if (type.startsWith('[]')) return typeName(type.slice(2)) + '[]';
  return type === 'map'
    ? 'Record<string, string>'
    : type === 'base64'
      ? 'string (Base64)'
      : type;
}
function blockTitle(b: Block) {
  if (!b.schema) return '完整帧 · HEX';
  if (isTcp.value) return '帧载荷 · JSON';
  return doc.value.method === 'POST' ? b.label + ' · JSON' : '完整消息 · JSON';
}
</script>

<template>
  <div
    class="ez-manual"
    :data-theme="dark ? 'dark' : 'light'"
    @keydown.esc="close"
  >
    <header>
      <button class="menu" aria-label="打开目录" @click="open = !open">
        ☰
      </button>
      <div class="wordmark">
        <img
          :src="
            (dark && preferences.logo.sourceDark) || preferences.logo.source
          "
          alt=""
          width="32"
          height="32"
        />EZDP <span>开发者文档</span>
      </div>
      <nav>
        <RouterLink
          v-for="g in guides"
          :key="g.name"
          :aria-current-value="g === guide ? 'page' : 'false'"
          :class="{ selected: g === guide }"
          :to="href(g.intro.id)"
          @click="close"
          >{{ g.name }}</RouterLink
        >
      </nav>
      <button
        class="theme-toggle"
        :title="themeLabel"
        :aria-label="themeLabel"
        @click="dark = !dark"
      >
        <svg
          viewBox="0 0 24 24"
          width="19"
          height="19"
          fill="none"
          stroke="currentColor"
          stroke-width="1.7"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <g v-if="dark">
            <circle cx="12" cy="12" r="4" />
            <path
              d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"
            />
          </g>
          <path v-else d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10Z" />
        </svg>
      </button>
    </header>
    <div class="workspace">
      <button
        v-if="open"
        class="scrim"
        aria-label="关闭目录"
        @click="close"
      ></button>
      <aside :class="{ open }">
        <label class="search"
          ><svg
            width="17"
            height="17"
            viewBox="0 0 20 20"
            fill="none"
            stroke="currentColor"
            stroke-width="1.7"
          >
            <circle cx="8" cy="8" r="6" />
            <path d="m13 13 5 5" /></svg
          ><input
            v-model="search"
            type="search"
            aria-label="搜索接口和字段"
            placeholder="搜索接口、事件或字段"
        /></label>
        <template v-if="search.trim()">
          <h3>全部协议 · {{ matches.length }} 个结果</h3>
          <RouterLink
            v-for="p in matches"
            :key="p.item.id"
            class="entry"
            aria-current-value="false"
            :to="href(p.item.id)"
            @click="close"
            >{{ p.item.title }} <small>{{ p.guide.label }}</small></RouterLink
          >
          <p v-if="!matches.length">未找到匹配项，试试 token</p>
        </template>
        <template v-else>
          <div v-for="group in guide.groups" :key="group.title">
            <h3>{{ group.title }}</h3>
            <RouterLink
              v-for="item in group.items"
              :key="item.id"
              class="entry"
              :aria-current-value="item.id === doc.id ? 'page' : 'false'"
              :to="href(item.id)"
              @click="close"
            >
              {{ item.title }}
              <small :class="item.method">{{
                item.method === 'TCP' ? item.path.split(' ')[0] : item.method
              }}</small>
            </RouterLink>
          </div>
        </template>
      </aside>
      <main ref="reader">
        <article>
          <div class="crumb">
            {{ guide.name }} <span>/</span> {{ page.group.title }}
          </div>
          <h1>{{ doc.title }}</h1>
          <p class="summary">{{ doc.description }}</p>
          <div class="address">
            <b :class="doc.method">{{ doc.method || guide.transport }}</b>
            <code>{{ endpoint }}</code>
            <button
              type="button"
              aria-label="复制接入地址"
              title="复制接入地址"
              @click="copyAddress"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                stroke-width="1.5"
              >
                <rect x="7" y="7" width="10" height="10" rx="2" />
                <path d="M4 13H3V3h10v1" />
              </svg>
            </button>
          </div>
          <p
            v-if="
              ready &&
              (isTcp ? !config?.serverAgentAddr : !config?.platformDomain)
            "
            class="hint"
          >
            示例地址仅供参考，请向平台管理员确认实际接入地址。
          </p>
          <template v-if="!block">
            <div class="columns intro">
              <div>
                <h2>接入顺序</h2>
                <RouterLink
                  v-for="([id, label, operation], n) in guide.steps"
                  :key="id"
                  :to="href(id!)"
                  class="step"
                >
                  <i>{{ n + 1 }}</i>
                  <div>
                    {{ label }}<code>{{ operation }}</code>
                  </div>
                  <span>→</span>
                </RouterLink>
              </div>
              <div class="spec">
                <template v-if="isTcp">
                  <h2>TCP 帧结构</h2>
                  <div class="bytes">
                    <span>长度<small>4 字节</small></span
                    ><span>类型<small>1 字节</small></span
                    ><span>载荷<small>N 字节</small></span>
                  </div>
                  <p>
                    先读 4 字节大端无符号整数 L，再读满 L 字节。L = 1 +
                    载荷字节数，合法范围为 1 至 33,554,432。按 UTF-8
                    字节数计算长度，处理拆包和粘包。
                  </p>
                  <p>
                    类型为单字节，非空载荷使用 UTF-8 JSON，二进制字段用
                    Base64。空载荷不写入 null 或花括号。
                  </p>
                  <Example title="心跳帧 · HEX" source="00 00 00 01 03" />
                  <p>
                    向管理员申请环境 Token 和 TCP
                    地址。连接本身不加密，请使用可信专网或加密隧道。
                  </p>
                </template>
                <template v-else-if="isBuild">
                  <h2>WebSocket 消息结构</h2>
                  <Example
                    title="注册消息 · JSON"
                    :source="
                      JSON.stringify(
                        {
                          type: 'register',
                          requestId: 'msg_01',
                          timestamp: 1780000000000,
                          data: {
                            name: 'builder-01',
                            token: '<BUILD_TOKEN>',
                            maxConcurrentTasks: 1,
                          },
                        },
                        null,
                        2,
                      )
                    "
                  />
                  <p>
                    以 JSON 文本帧传输。type 指定事件，requestId
                    是消息标识，timestamp 为 Unix 毫秒，data
                    携带事件字段。向管理员申请构建代理 Token，使用 WSS
                    保护凭据。
                  </p>
                  <p>
                    平台每 30 秒发送 Ping，客户端应及时返回 Pong。90 秒未收到
                    Pong 可能断开。重连后重新注册。
                  </p>
                </template>
                <template v-else>
                  <h2>请求与错误处理</h2>
                  <Example
                    title="验证凭据 · cURL"
                    :source="`curl -sS '${endpoint}/getAgentInfo' \\\n  -H 'Content-Type: application/json' \\\n  -d '{&quot;token&quot;:&quot;&lt;DEPLOY_TOKEN&gt;&quot;}'`"
                  />
                  <p>
                    向管理员申请部署 Token，替换占位符。所有请求使用
                    POST，凭据置于 JSON 请求体。请通过 HTTPS
                    传输，避免在日志中记录凭据。
                  </p>
                  <p>
                    先检查 HTTP 状态和响应格式，再检查业务码。code 为 0 时读取
                    data，非 0 时读取
                    msg。凭据无效或代理禁用时暂停请求并核对授权。
                  </p>
                </template>
              </div>
            </div>
            <section v-if="doc.id === 'deployAgent-overview'" class="api-index">
              <h2>全部部署接口（{{ deployHttp.length }}）</h2>
              <RouterLink
                v-for="apiItem in deployHttp"
                :key="apiItem.id"
                class="step"
                :to="href(apiItem.id)"
              >
                <div>
                  {{ apiItem.title
                  }}<code>{{ apiItem.method }} {{ apiItem.path }}</code>
                </div>
                <span>→</span>
              </RouterLink>
            </section>
          </template>
          <template v-else>
            <div class="tabs">
              <button
                v-for="(b, n) in doc.blocks"
                :key="b.label"
                :aria-pressed="n === index"
                @click="index = n"
              >
                {{ b.label }}
              </button>
            </div>
            <div class="columns">
              <div>
                <h2>
                  {{
                    !block.schema
                      ? '空载荷'
                      : isTcp
                        ? '载荷字段'
                        : doc.method === 'WS'
                          ? 'data 字段'
                          : index
                            ? '响应 data' +
                              (block.schema.startsWith('[]') ? ' 数组项' : '')
                            : '请求字段'
                  }}
                </h2>
                <p class="hint" v-if="!block.schema">
                  长度为 1，只写入类型字节。
                </p>
                <p class="hint" v-else-if="doc.method === 'POST'">
                  {{
                    index
                      ? 'code 为 0 时解析 data，非 0 时读取 msg。示例仅列出主要字段。'
                      : 'Content-Type: application/json · 在请求体中传入 token。'
                  }}
                </p>
                <p v-else class="hint">
                  示例展示主要字段，未标注约束的字段按实际数据填写。
                </p>
                <template v-for="([name, rows], n) in schema" :key="name">
                  <h3 v-if="n" class="object">{{ name }}</h3>
                  <div
                    v-for="[field, type, flag, note] in rows"
                    :key="field"
                    class="field"
                  >
                    <div>
                      <code>{{ field }}</code
                      ><em>{{ typeName(type) }}</em
                      ><small
                        v-if="flag"
                        :class="{ required: flag === '必填' }"
                        >{{ flag }}</small
                      >
                    </div>
                    <p>{{ note }}</p>
                  </div>
                </template>
              </div>
              <div class="sample">
                <Example
                  :key="doc.id + index"
                  :title="blockTitle(block)"
                  :source="example"
                />
              </div>
            </div>
          </template>
          <RouterLink v-if="following" class="next" :to="href(following.id)"
            >下一节　{{ following.title }} →</RouterLink
          >
        </article>
      </main>
    </div>
  </div>
</template>
<style scoped src="./manual.css"></style>
