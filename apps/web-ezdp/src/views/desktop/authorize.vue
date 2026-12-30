<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { useAccessStore } from '@vben/stores';

import { requestClient } from '#/api/request';

const route = useRoute();
const router = useRouter();
const access = useAccessStore();
const busy = ref(false);
const problem = ref('');
const done = ref(false);
const params = computed(() => {
  const value = (key: string) =>
    typeof route.query[key] === 'string' ? (route.query[key] as string) : '';
  return {
    clientId: value('clientId'),
    redirectUri: value('redirectUri'),
    state: value('state'),
    codeChallenge: value('codeChallenge'),
    codeChallengeMethod: value('codeChallengeMethod'),
  };
});
const valid = computed(() => {
  try {
    const p = params.value;
    const url = new URL(p.redirectUri);
    return (
      p.clientId === 'ezdp-desktop' &&
      p.codeChallengeMethod === 'S256' &&
      /^[\w-]{43}$/.test(p.state) &&
      /^[\w-]{43}$/.test(p.codeChallenge) &&
      url.protocol === 'http:' &&
      url.hostname === '127.0.0.1' &&
      !!url.port &&
      url.pathname === '/oauth/callback' &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash
    );
  } catch {
    return false;
  }
});
async function authorize() {
  if (!valid.value || busy.value) return;
  if (!access.accessToken) {
    await router.push({
      path: '/auth/login',
      query: { redirect: encodeURIComponent(route.fullPath) },
    });
    return;
  }
  busy.value = true;
  problem.value = '';
  try {
    const result = await requestClient.post<{ redirectUrl: string }>(
      '/desktop/authorize',
      params.value,
    );
    const target = new URL(result.redirectUrl);
    const expected = new URL(params.value.redirectUri);
    if (
      target.origin !== expected.origin ||
      target.pathname !== expected.pathname ||
      target.searchParams.get('state') !== params.value.state
    )
      throw new Error('授权回调地址无效');
    done.value = true;
    window.location.assign(target.href);
  } catch (error) {
    problem.value = error instanceof Error ? error.message : '授权失败，请重试';
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <main class="flex min-h-screen items-center justify-center p-6">
    <section
      class="bg-card w-full max-w-md space-y-5 rounded-xl border p-8 shadow-sm"
    >
      <h1 class="text-xl font-semibold">EZDP 客户端授权登录</h1>
      <p v-if="!valid" role="alert">
        授权请求无效，请从 EZDP 客户端重新发起登录。
      </p>
      <template v-else>
        <p>
          确认后，EZDP 桌面客户端将以当前账号登录，并使用该账号已有的访问权限。
        </p>
        <p class="text-muted-foreground text-sm">
          请确认此次请求由你本人在客户端发起。授权将在本机完成回调。
        </p>
        <p v-if="done" role="status">已发起回调，请返回客户端查看登录结果。</p>
        <p v-if="problem" role="alert">{{ problem }}</p>
        <button
          class="bg-primary text-primary-foreground w-full rounded-md px-4 py-2 disabled:opacity-50"
          :disabled="busy || done"
          @click="authorize"
        >
          {{
            busy
              ? '正在授权…'
              : access.accessToken
                ? '确认授权登录'
                : '前往 EZDP 登录'
          }}
        </button>
      </template>
    </section>
  </main>
</template>
