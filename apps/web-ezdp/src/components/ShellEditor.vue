<script lang="ts" setup>
import { computed } from 'vue';

import { shell } from '@codemirror/legacy-modes/mode/shell';
import { StreamLanguage } from '@codemirror/language';
import { oneDark } from '@codemirror/theme-one-dark';
import { EditorView, placeholder as cmPlaceholder } from '@codemirror/view';
import { Codemirror } from 'vue-codemirror';

interface Props {
  value?: string;
  placeholder?: string;
  minRows?: number;
  maxRows?: number;
  disabled?: boolean;
}

const props = withDefaults(defineProps<Props>(), {
  value: '',
  placeholder: '',
  minRows: 6,
  maxRows: 20,
  disabled: false,
});

const emit = defineEmits<{
  'update:value': [val: string];
}>();

const lineHeight = 20;

const minHeight = computed(() => `${props.minRows * lineHeight + 16}px`);
const maxHeight = computed(() => `${props.maxRows * lineHeight + 16}px`);

const extensions = computed(() => [
  StreamLanguage.define(shell),
  oneDark,
  cmPlaceholder(props.placeholder),
  EditorView.editable.of(!props.disabled),
  EditorView.theme({
    '&': {
      fontSize: '13px',
      fontFamily: "Consolas, Monaco, 'Courier New', monospace",
      minHeight: minHeight.value,
      maxHeight: maxHeight.value,
    },
    '.cm-scroller': {
      overflow: 'auto',
      lineHeight: `${lineHeight}px`,
      fontFamily: "Consolas, Monaco, 'Courier New', monospace",
    },
    '.cm-content': {
      padding: '8px 12px',
      minHeight: minHeight.value,
    },
    '.cm-focused': { outline: 'none' },
    '.cm-placeholder': { color: '#666' },
  }),
]);

function handleChange(val: string) {
  emit('update:value', val);
}
</script>

<template>
  <div class="shell-editor-wrapper" :class="{ 'is-disabled': disabled }">
    <Codemirror
      :disabled="disabled"
      :extensions="extensions"
      :model-value="value"
      @update:model-value="handleChange"
    />
  </div>
</template>

<style scoped>
.shell-editor-wrapper {
  width: 100%;
  overflow: hidden;
  border: 1px solid #d9d9d9;
  border-radius: 6px;
  transition: border-color 0.2s;
}

.shell-editor-wrapper:focus-within {
  border-color: #1677ff;
  box-shadow: 0 0 0 2px rgb(22 119 255 / 20%);
}

.shell-editor-wrapper.is-disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

/* 覆盖 codemirror 默认边框和圆角 */
.shell-editor-wrapper :deep(.cm-editor) {
  border-radius: 6px;
}

.shell-editor-wrapper :deep(.cm-editor.cm-focused) {
  outline: none;
}
</style>
