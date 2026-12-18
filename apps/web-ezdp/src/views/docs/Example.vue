<script setup lang="ts">
import { computed, ref } from 'vue';
import { message } from 'ant-design-vue';

const props = defineProps<{ title: string; source: string }>();
const copied = ref(false);
const parts = computed(() =>
  props.source.split(
    /("(?:\\.|[^"\\])*"(?=\s*:)|"(?:\\.|[^"\\])*"|\b(?:true|false|null|\d+(?:\.\d+)?)\b)/g,
  ),
);
async function copy() {
  try {
    await navigator.clipboard.writeText(props.source);
    copied.value = true;
    setTimeout(() => (copied.value = false), 1500);
  } catch {
    message.warning('无法访问剪贴板，请选中示例手动复制');
  }
}
</script>
<template>
  <div class="example">
    <div class="caption">
      <span>{{ title }}</span
      ><button type="button" @click="copy">
        <svg
          viewBox="0 0 20 20"
          width="15"
          height="15"
          fill="none"
          stroke="currentColor"
          stroke-width="1.5"
        >
          <rect x="7" y="7" width="10" height="10" rx="2" />
          <path d="M4 13H3V3h10v1" /></svg
        >{{ copied ? '已复制' : '复制' }}
      </button>
    </div>
    <pre><code><span v-for="(part,i) in parts" :key="i" :class="i%2===0?'':parts[i+1]?.trimStart().startsWith(':')?'key':part.startsWith('&quot;')?'str':'num'">{{part}}</span></code></pre>
  </div>
</template>
<style scoped>
.example {
  overflow: hidden;
  color: var(--ink);
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: 12px;
  box-shadow: 0 5px 14px #1524470a;
}

.caption,
.caption button {
  display: flex;
  gap: 6px;
  align-items: center;
}

.caption {
  justify-content: space-between;
  padding: 12px 17px;
  font: 12px/1.6 var(--mono);
  color: var(--ink);
  border-bottom: 1px solid var(--line);
}

.caption button {
  font: 12px system-ui;
  color: var(--muted);
  white-space: nowrap;
  cursor: pointer;
}

.caption button:hover {
  color: var(--blue);
}

pre {
  max-height: 65dvh;
  padding: 18px;
  margin: 0;
  overflow: auto;
  font: 13px/1.8 var(--mono);
  tab-size: 2;
}

.key {
  color: var(--syntax-key);
}

.str {
  color: var(--syntax-string);
}

.num {
  color: var(--syntax-number);
}
</style>
