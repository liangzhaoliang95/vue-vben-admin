<script setup lang="ts">
import type { WebSocketMessage } from '#/store/websocket';

import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';

import { FitAddon } from '@xterm/addon-fit';
import { SearchAddon } from '@xterm/addon-search';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { Button, Checkbox, Input, Select, Space, Switch } from 'ant-design-vue';
import { Terminal } from 'xterm';

import { $t } from '#/locales';
import { useWebSocketStore } from '#/store/websocket';

import 'xterm/css/xterm.css';

interface Props {
  subscriptionId: string;
  title?: string;
  taskType?: 1 | 2 | 3; // 1=构建日志, 2=部署日志, 3=预检查日志, undefined=全部
}

const props = withDefaults(defineProps<Props>(), {
  title: '实时日志',
});

const emit = defineEmits<{
  close: [];
}>();

// 日志级别定义
const LOG_LEVELS = ['DEBUG', 'INFO', 'WARNING', 'ERROR', 'SUCCESS'] as const;
type LogLevel = (typeof LOG_LEVELS)[number];

// 日志字段定义
const LOG_FIELDS = [
  { key: 'timestamp', label: '时间戳', default: true },
  { key: 'level', label: '级别', default: true },
  { key: 'logFrom', label: '来源', default: true },
  { key: 'logName', label: '项目', default: true },
  { key: 'message', label: '消息', default: true },
  { key: 'runningTime', label: '运行时间', default: false },
] as const;

const terminalRef = ref<HTMLDivElement>();
const searchInputRef = ref<InstanceType<typeof Input>>();
let terminal: null | Terminal = null;
let fitAddon: FitAddon | null = null;
let searchAddon: null | SearchAddon = null;
let unsubscribe: (() => void) | null = null;
let hasOnlyWaitingMessage = true;
let resizeObserver: null | ResizeObserver = null;
let wheelHandler: ((e: WheelEvent) => void) | null = null;

// 状态
const isConnected = ref(false);
const totalLines = ref(0);
const autoScroll = ref(true);
const searchKeyword = ref('');
const showSearch = ref(false);
const showFilterPanel = ref(false);
const searchResultCount = ref(0);
const currentSearchIndex = ref(0);

// 过滤配置
const levelFilters = ref<LogLevel[]>(Array.from(LOG_LEVELS));
const visibleFields = ref<string[]>(
  LOG_FIELDS.filter((f) => f.default).map((f) => f.key),
);

const wsStore = useWebSocketStore();

// 连接状态
const connectionStatus = computed(() => wsStore.connectionStatus);

// 监听连接状态变化
watch(
  connectionStatus,
  (connected) => {
    isConnected.value = connected;
  },
  { immediate: true },
);

// 级别选项
const levelOptions = [
  { label: '调试', value: 'DEBUG' },
  { label: '信息', value: 'INFO' },
  { label: '警告', value: 'WARNING' },
  { label: '错误', value: 'ERROR' },
  { label: '成功', value: 'SUCCESS' },
];

// 级别中文映射
const LEVEL_CHINESE: Record<LogLevel, string> = {
  DEBUG: '调试',
  INFO: '信息',
  WARNING: '警告',
  ERROR: '错误',
  SUCCESS: '成功',
};

// 字段选项
const fieldOptions = LOG_FIELDS.map((field) => ({
  label: field.label,
  value: field.key,
}));

// 级别颜色映射
const LEVEL_COLORS: Record<LogLevel, string> = {
  DEBUG: '\u001B[36m', // Cyan
  INFO: '\u001B[97m', // Bright White
  WARNING: '\u001B[33m', // Yellow
  ERROR: '\u001B[31m', // Red
  SUCCESS: '\u001B[92m', // Bright Green
};

// 来源颜色映射（统一使用深蓝色）
function getLogFromColor(logFrom: string): string {
  return '\u001B[94m'; // Bright Blue - 统一颜色
}

// 主题定义
const TERMINAL_THEMES = {
  default: {
    name: '默认（暗色）',
    theme: {
      background: '#000000',
      foreground: '#d4d4d4',
      cursor: '#aeafad',
      black: '#000000',
      red: '#cd3131',
      green: '#0dbc79',
      yellow: '#e5e510',
      blue: '#2472c8',
      magenta: '#bc3fbc',
      cyan: '#11a8cd',
      white: '#e5e5e5',
      brightBlack: '#666666',
      brightRed: '#f14c4c',
      brightGreen: '#23d18b',
      brightYellow: '#f5f543',
      brightBlue: '#3b8eea',
      brightMagenta: '#d670d6',
      brightCyan: '#29b8db',
      brightWhite: '#e5e5e5',
    },
  },
  monokai: {
    name: 'Monokai（暗色）',
    theme: {
      background: '#272822',
      foreground: '#f8f8f2',
      cursor: '#f8f8f0',
      black: '#272822',
      red: '#f92672',
      green: '#a6e22e',
      yellow: '#f4bf75',
      blue: '#66d9ef',
      magenta: '#ae81ff',
      cyan: '#a1efe4',
      white: '#f8f8f2',
      brightBlack: '#75715e',
      brightRed: '#f92672',
      brightGreen: '#a6e22e',
      brightYellow: '#f4bf75',
      brightBlue: '#66d9ef',
      brightMagenta: '#ae81ff',
      brightCyan: '#a1efe4',
      brightWhite: '#f9f8f5',
    },
  },
  dracula: {
    name: '德古拉（暗色）',
    theme: {
      background: '#282a36',
      foreground: '#f8f8f2',
      cursor: '#f8f8f2',
      black: '#21222c',
      red: '#ff5555',
      green: '#50fa7b',
      yellow: '#f1fa8c',
      blue: '#bd93f9',
      magenta: '#ff79c6',
      cyan: '#8be9fd',
      white: '#f8f8f2',
      brightBlack: '#6272a4',
      brightRed: '#ff6e6e',
      brightGreen: '#69ff94',
      brightYellow: '#ffffa5',
      brightBlue: '#d6acff',
      brightMagenta: '#ff92df',
      brightCyan: '#a4ffff',
      brightWhite: '#ffffff',
    },
  },
  solarizedDark: {
    name: '日晒（暗色）',
    theme: {
      background: '#002b36',
      foreground: '#839496',
      cursor: '#839496',
      black: '#073642',
      red: '#dc322f',
      green: '#859900',
      yellow: '#b58900',
      blue: '#268bd2',
      magenta: '#d33682',
      cyan: '#2aa198',
      white: '#eee8d5',
      brightBlack: '#002b36',
      brightRed: '#cb4b16',
      brightGreen: '#586e75',
      brightYellow: '#657b83',
      brightBlue: '#839496',
      brightMagenta: '#6c71c4',
      brightCyan: '#93a1a1',
      brightWhite: '#fdf6e3',
    },
  },
  nord: {
    name: '北欧（暗色）',
    theme: {
      background: '#2e3440',
      foreground: '#d8dee9',
      cursor: '#d8dee9',
      black: '#3b4252',
      red: '#bf616a',
      green: '#a3be8c',
      yellow: '#ebcb8b',
      blue: '#81a1c1',
      magenta: '#b48ead',
      cyan: '#88c0d0',
      white: '#e5e9f0',
      brightBlack: '#4c566a',
      brightRed: '#bf616a',
      brightGreen: '#a3be8c',
      brightYellow: '#ebcb8b',
      brightBlue: '#81a1c1',
      brightMagenta: '#b48ead',
      brightCyan: '#8fbcbb',
      brightWhite: '#eceff4',
    },
  },
  gruvboxDark: {
    name: '复古木纹（暗色）',
    theme: {
      background: '#282828',
      foreground: '#ebdbb2',
      cursor: '#ebdbb2',
      black: '#282828',
      red: '#cc241d',
      green: '#98971a',
      yellow: '#d79921',
      blue: '#458588',
      magenta: '#b16286',
      cyan: '#689d6a',
      white: '#a89984',
      brightBlack: '#928374',
      brightRed: '#fb4934',
      brightGreen: '#b8bb26',
      brightYellow: '#fabd2f',
      brightBlue: '#83a598',
      brightMagenta: '#d3869b',
      brightCyan: '#8ec07c',
      brightWhite: '#ebdbb2',
    },
  },
  oneDark: {
    name: '原子（暗色）',
    theme: {
      background: '#282c34',
      foreground: '#abb2bf',
      cursor: '#528bff',
      black: '#282c34',
      red: '#e06c75',
      green: '#98c379',
      yellow: '#e5c07b',
      blue: '#61afef',
      magenta: '#c678dd',
      cyan: '#56b6c2',
      white: '#abb2bf',
      brightBlack: '#5c6370',
      brightRed: '#e06c75',
      brightGreen: '#98c379',
      brightYellow: '#e5c07b',
      brightBlue: '#61afef',
      brightMagenta: '#c678dd',
      brightCyan: '#56b6c2',
      brightWhite: '#ffffff',
    },
  },
  tokyoNight: {
    name: '东京之夜（暗色）',
    theme: {
      background: '#1a1b26',
      foreground: '#c0caf5',
      cursor: '#c0caf5',
      black: '#15161e',
      red: '#f7768e',
      green: '#9ece6a',
      yellow: '#e0af68',
      blue: '#7aa2f7',
      magenta: '#bb9af7',
      cyan: '#7dcfff',
      white: '#a9b1d6',
      brightBlack: '#414868',
      brightRed: '#f7768e',
      brightGreen: '#9ece6a',
      brightYellow: '#e0af68',
      brightBlue: '#7aa2f7',
      brightMagenta: '#bb9af7',
      brightCyan: '#7dcfff',
      brightWhite: '#c0caf5',
    },
  },
  catppuccinMocha: {
    name: '拿铁猫（暗色）',
    theme: {
      background: '#1e1e2e',
      foreground: '#cdd6f4',
      cursor: '#f5e0dc',
      black: '#45475a',
      red: '#f38ba8',
      green: '#a6e3a1',
      yellow: '#f9e2af',
      blue: '#89b4fa',
      magenta: '#f5c2e7',
      cyan: '#94e2d5',
      white: '#bac2de',
      brightBlack: '#585b70',
      brightRed: '#f38ba8',
      brightGreen: '#a6e3a1',
      brightYellow: '#f9e2af',
      brightBlue: '#89b4fa',
      brightMagenta: '#f5c2e7',
      brightCyan: '#94e2d5',
      brightWhite: '#a6adc8',
    },
  },
  github: {
    name: 'GitHub（暗色）',
    theme: {
      background: '#0d1117',
      foreground: '#c9d1d9',
      cursor: '#c9d1d9',
      black: '#484f58',
      red: '#ff7b72',
      green: '#3fb950',
      yellow: '#d29922',
      blue: '#58a6ff',
      magenta: '#bc8cff',
      cyan: '#39c5cf',
      white: '#b1bac4',
      brightBlack: '#6e7681',
      brightRed: '#ffa198',
      brightGreen: '#56d364',
      brightYellow: '#e3b341',
      brightBlue: '#79c0ff',
      brightMagenta: '#d2a8ff',
      brightCyan: '#56d4dd',
      brightWhite: '#f0f6fc',
    },
  },
};

// 主题选项
const themeOptions = Object.entries(TERMINAL_THEMES).map(([key, value]) => ({
  label: value.name,
  value: key,
}));

// 从 localStorage 读取保存的主题
const THEME_STORAGE_KEY = 'log-viewer-theme';
const savedTheme = localStorage.getItem(THEME_STORAGE_KEY) || 'default';
const selectedTheme = ref<keyof typeof TERMINAL_THEMES>(
  (savedTheme in TERMINAL_THEMES
    ? savedTheme
    : 'default') as keyof typeof TERMINAL_THEMES,
);

// 当前主题的背景色和前景色，用于同步整个容器样式
const themeBackground = computed(
  () => TERMINAL_THEMES[selectedTheme.value].theme.background,
);
const themeForeground = computed(
  () => TERMINAL_THEMES[selectedTheme.value].theme.foreground,
);
const LIGHT_THEMES = new Set<string>();
const themeBorderColor = computed(() =>
  LIGHT_THEMES.has(selectedTheme.value) ? '#c8c8c8' : '#3a3d41',
);

// 监听主题变化
watch(selectedTheme, (newTheme) => {
  // 保存到 localStorage
  localStorage.setItem(THEME_STORAGE_KEY, newTheme);

  // 应用主题到终端
  if (terminal) {
    terminal.options.theme = TERMINAL_THEMES[newTheme].theme;
  }
});

const RESET_COLOR = '\u001B[0m';

onMounted(async () => {
  if (!terminalRef.value) return;

  // 创建终端实例
  terminal = new Terminal({
    fontSize: 14,
    fontFamily:
      '"JetBrainsMono Nerd Font", Menlo, Monaco, "Courier New", "PingFang SC", "Microsoft YaHei", "Noto Sans SC", monospace',
    fontWeight: '500',
    fontWeightBold: '700',
    cursorBlink: true,
    cursorStyle: 'block',
    scrollback: 10_000,
    theme: TERMINAL_THEMES[selectedTheme.value].theme,
  });

  // 添加插件
  fitAddon = new FitAddon();
  terminal.loadAddon(fitAddon);
  terminal.loadAddon(new WebLinksAddon());
  searchAddon = new SearchAddon();
  terminal.loadAddon(searchAddon);

  // 打开终端
  terminal.open(terminalRef.value);

  // 自适应大小
  fitAddon.fit();

  // 监听窗口大小变化
  resizeObserver = new ResizeObserver(() => {
    fitAddon?.fit();
  });
  resizeObserver.observe(terminalRef.value);

  // 监听滚动事件
  terminal.onScroll(() => {
    if (!terminal || isReRendering) return;
    const viewportY = terminal.buffer.active.viewportY;
    const baseY = terminal.buffer.active.baseY;
    if (viewportY === baseY) {
      autoScroll.value = true;
    }
  });

  // 监听鼠标滚轮向上滚动
  wheelHandler = (e: WheelEvent) => {
    if (e.deltaY < 0) {
      autoScroll.value = false;
    }
  };
  terminalRef.value.addEventListener('wheel', wheelHandler, { passive: true });

  // 清除 terminal 内容
  terminal.clear();
  totalLines.value = 0;

  // 加载缓存的历史日志
  const cachedLogs = wsStore.getCachedLogs(wsStore.currentBusinessLineId);
  if (cachedLogs && cachedLogs.length > 0) {
    hasOnlyWaitingMessage = false;
    cachedLogs.forEach((message) => {
      renderLogMessage(message);
    });
    if (autoScroll.value) {
      terminal.scrollToBottom();
    }
  } else {
    hasOnlyWaitingMessage = true;
    terminal.writeln(
      `\u001B[90m${$t(
        'deploy.packageDeployManagement.projectPackage.logViewer.waitingForData',
      )}\u001B[0m`,
    );
  }

  // 订阅 WebSocket 消息
  try {
    unsubscribe = await wsStore.subscribe(props.subscriptionId, handleMessage);
    isConnected.value = wsStore.isConnected();
  } catch (error) {
    console.error('订阅 WebSocket 消息失败:', error);
  }
});

// 组件卸载时清理资源
onBeforeUnmount(() => {
  if (resizeObserver) {
    resizeObserver.disconnect();
    resizeObserver = null;
  }

  if (wheelHandler && terminalRef.value) {
    terminalRef.value.removeEventListener('wheel', wheelHandler);
    wheelHandler = null;
  }

  if (unsubscribe) {
    unsubscribe();
    unsubscribe = null;
  }

  if (terminal) {
    terminal.dispose();
    terminal = null;
  }
});

/**
 * 格式化时间戳
 */
function formatTimestamp(timestamp: number): string {
  const date = new Date(timestamp);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const seconds = String(date.getSeconds()).padStart(2, '0');
  return `${month}/${day} ${hours}:${minutes}:${seconds}`;
}

/**
 * 格式化运行时间
 */
function formatRunningTime(ms: number): string {
  if (ms < 1000) {
    return `${ms}ms`;
  }
  const seconds = (ms / 1000).toFixed(2);
  return `${seconds}s`;
}

/**
 * 检查日志是否应该显示
 */
function shouldShowLog(data: any): boolean {
  // 检查级别过滤
  if (data.level && !levelFilters.value.includes(data.level as LogLevel)) {
    return false;
  }

  return true;
}

/**
 * 渲染结构化日志
 */
function renderStructuredLog(data: any) {
  if (!terminal) return;

  // 检查是否应该显示
  if (!shouldShowLog(data)) {
    return;
  }

  const parts: string[] = [];

  // 时间戳
  if (visibleFields.value.includes('timestamp') && data.timestamp) {
    parts.push(`\u001B[96m[${formatTimestamp(data.timestamp)}]\u001B[0m`);
  }

  // 级别（带颜色，居中对齐，显示中文）
  if (visibleFields.value.includes('level') && data.level) {
    const color = LEVEL_COLORS[data.level as LogLevel] || '';
    const chineseLevel = LEVEL_CHINESE[data.level as LogLevel] || data.level;
    // 所有中文级别都是2个字符，不需要填充
    parts.push(`${color}[${chineseLevel}]${RESET_COLOR}`);
  }

  // 来源（带颜色）
  if (visibleFields.value.includes('logFrom') && data.logFrom) {
    const color = getLogFromColor(data.logFrom);
    parts.push(`${color}[${data.logFrom}]${RESET_COLOR}`);
  }

  // 项目名称
  if (visibleFields.value.includes('logName') && data.logName) {
    parts.push(`\u001B[96m[${data.logName}]\u001B[0m`);
  }

  // 运行时间
  if (visibleFields.value.includes('runningTime') && data.runningTime) {
    parts.push(`\u001B[35m[${formatRunningTime(data.runningTime)}]\u001B[0m`);
  }

  // 消息内容（颜色与级别一致，允许空消息）
  if (visibleFields.value.includes('message')) {
    const color = LEVEL_COLORS[data.level as LogLevel] || '';
    if (data.message) {
      // 确保 emoji 后面有空格（如果没有的话自动添加）
      const message = data.message.replace(
        /([\u{1F300}-\u{1F9FF}])([一-龥a-zA-Z])/gu,
        '$1 $2',
      );
      parts.push(`${color}${message}${RESET_COLOR}`);
    }
    // 如果消息为空但有其他字段，不添加消息部分，但仍然渲染这一行
  }

  // 拼接所有部分（用空格分隔）
  // 即使 parts 为空（空消息且所有字段都隐藏），也渲染一个空行
  terminal.writeln(parts.join(' '));
  totalLines.value++;
}

/**
 * 渲染旧版日志（兼容）
 */
function renderLegacyLog(content: string) {
  if (!terminal) return;
  terminal.writeln(content);
  totalLines.value++;
}

/**
 * 渲染日志消息到终端
 */
function renderLogMessage(message: WebSocketMessage) {
  if (!terminal) return;

  // 处理系统消息
  if (message.commandType === 'system') {
    const systemMessage = message.data?.message || '';
    terminal.writeln(`\u001B[33m${systemMessage}\u001B[0m`);
    totalLines.value++;
    return;
  }

  if (message.commandType === 'log') {
    // taskType 过滤
    if (props.taskType !== undefined && message.commandId !== props.taskType) {
      return;
    }

    const data = message.data;
    if (!data) return;

    // 优先使用新的结构化日志格式（允许空消息用于空行）
    if (data.timestamp && data.level) {
      renderStructuredLog(data);
    } else if (data.content) {
      // 兼容旧版本
      renderLegacyLog(data.content);
    }
  }
}

function handleMessage(message: WebSocketMessage) {
  if (!terminal) return;

  // 清除等待提示
  if (hasOnlyWaitingMessage) {
    terminal.clear();
    hasOnlyWaitingMessage = false;
    totalLines.value = 0;
  }

  // 渲染日志消息
  renderLogMessage(message);

  // 自动滚动
  if (autoScroll.value) {
    terminal.scrollToBottom();
  }
}

function handleClose() {
  emit('close');
}

function clearLog() {
  if (terminal) {
    terminal.clear();
    totalLines.value = 0;
    hasOnlyWaitingMessage = true;
    terminal.writeln(
      `\u001B[90m${$t(
        'deploy.packageDeployManagement.projectPackage.logViewer.waitingForData',
      )}\u001B[0m`,
    );
    wsStore.clearLogCache(wsStore.currentBusinessLineId);
  }
}

function toggleAutoScroll(checked: boolean | string | number) {
  autoScroll.value = !!checked;
  if (autoScroll.value && terminal) {
    terminal.scrollToBottom();
  }
}

function toggleSearch() {
  showSearch.value = !showSearch.value;
  if (showSearch.value) {
    nextTick(() => {
      // @ts-ignore - Ant Design Vue Input focus method
      searchInputRef.value?.focus();
    });
  } else {
    searchKeyword.value = '';
    searchResultCount.value = 0;
    currentSearchIndex.value = 0;
    if (searchAddon) {
      searchAddon.clearDecorations();
    }
  }
}

function toggleFilterPanel() {
  showFilterPanel.value = !showFilterPanel.value;
}

function handleSearch() {
  if (!searchAddon || !searchKeyword.value.trim()) {
    searchResultCount.value = 0;
    currentSearchIndex.value = 0;
    return;
  }

  const results = searchAddon.findNext(searchKeyword.value, {
    regex: false,
    wholeWord: false,
    caseSensitive: false,
  });

  currentSearchIndex.value = results ? currentSearchIndex.value + 1 : 0;
}

function handleSearchKeydown(event: KeyboardEvent) {
  if (event.key === 'Enter') {
    if (event.shiftKey) {
      searchPrev();
    } else {
      searchNext();
    }
  } else if (event.key === 'Escape') {
    toggleSearch();
  }
}

function searchNext() {
  if (!searchAddon || !searchKeyword.value.trim()) return;
  searchAddon.findNext(searchKeyword.value, {
    regex: false,
    wholeWord: false,
    caseSensitive: false,
  });
}

function searchPrev() {
  if (!searchAddon || !searchKeyword.value.trim()) return;
  searchAddon.findPrevious(searchKeyword.value, {
    regex: false,
    wholeWord: false,
    caseSensitive: false,
  });
}

let isReRendering = false;

/**
 * 重新渲染所有日志（应用过滤器），渲染完后恢复滚动位置
 */
function reRenderLogs() {
  if (!terminal) return;

  // 渲染前快照滚动状态
  // terminal.clear() 会触发 onScroll（viewportY===baseY===0），必须先快照再 clear
  const viewportY = terminal.buffer.active.viewportY;
  const baseY = terminal.buffer.active.baseY;
  const isAtBottom = viewportY >= baseY;
  const wasAutoScroll = autoScroll.value;
  const distanceFromBottom = baseY - viewportY;

  isReRendering = true;
  terminal.clear();
  totalLines.value = 0;
  isReRendering = false;

  const cachedLogs = wsStore.getCachedLogs(wsStore.currentBusinessLineId);
  if (!cachedLogs || cachedLogs.length === 0) return;

  // 把最后一条日志单独拿出来，利用 writeln 的 callback 确认 xterm parser 处理完毕后再恢复位置
  const restLogs = cachedLogs.slice(0, -1);
  const lastLog = cachedLogs[cachedLogs.length - 1];

  restLogs.forEach((message) => {
    renderLogMessage(message);
  });

  // 临时 patch terminal.writeln 以拦截最后一行的 callback
  const origWriteln = terminal.writeln.bind(terminal);
  let callbackFired = false;

  const restoreScroll = () => {
    if (callbackFired || !terminal) return;
    callbackFired = true;
    if (isAtBottom || wasAutoScroll) {
      terminal.scrollToBottom();
    } else {
      const newBaseY = terminal.buffer.active.baseY;
      const targetViewportY = Math.max(0, newBaseY - distanceFromBottom);
      terminal.scrollToLine(targetViewportY);
    }
  };

  // 渲染最后一条，回调里恢复位置
  // renderLogMessage 内部调用 terminal.writeln，这里直接在最后写一个空串触发 callback
  renderLogMessage(lastLog);
  terminal.write('', () => {
    if (!terminal) return;
    // parser 处理完，但 xterm 渲染在下一个 RAF 才完成，再多等一帧确保 viewport 稳定
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        restoreScroll();
      });
    });
  });
}

// 监听搜索关键词变化
watch(searchKeyword, () => {
  if (searchKeyword.value.trim()) {
    handleSearch();
  } else {
    searchResultCount.value = 0;
    currentSearchIndex.value = 0;
    if (searchAddon) {
      searchAddon.clearDecorations();
    }
  }
});

// 监听过滤器变化，重新渲染
watch([levelFilters, visibleFields], reRenderLogs, {
  deep: true,
});
</script>

<template>
  <div
    class="log-viewer"
    :style="{
      '--theme-bg': themeBackground,
      '--theme-fg': themeForeground,
      '--theme-border': themeBorderColor,
    }"
  >
    <!-- 头部 -->
    <div class="log-viewer-header">
      <div class="log-viewer-header-left">
        <span class="log-viewer-title">{{ title }}</span>
        <div class="log-viewer-status">
          <span
            class="status-dot"
            :class="{ connected: isConnected, disconnected: !isConnected }"
          ></span>
          <span class="status-text">
            {{
              isConnected
                ? $t(
                    'deploy.packageDeployManagement.projectPackage.logViewer.connected',
                  )
                : $t(
                    'deploy.packageDeployManagement.projectPackage.logViewer.disconnected',
                  )
            }}
          </span>
        </div>
        <span class="log-viewer-lines">
          {{
            $t(
              'deploy.packageDeployManagement.projectPackage.logViewer.totalLines',
            )
          }}: {{ totalLines }}
        </span>
      </div>
      <div class="log-viewer-header-right">
        <!-- 日志级别过滤器 -->
        <div class="level-filter-inline">
          <Checkbox.Group
            v-model:value="levelFilters"
            :options="levelOptions"
          />
        </div>
        <!-- 主题选择器 -->
        <div class="theme-selector">
          <Select
            v-model:value="selectedTheme"
            :options="themeOptions"
            size="small"
            style="width: 150px"
          />
        </div>
        <Button size="small" @click="toggleFilterPanel">
          {{ showFilterPanel ? '隐藏过滤器' : '显示过滤器' }}
        </Button>
        <Button size="small" @click="toggleSearch">
          {{
            $t('deploy.packageDeployManagement.projectPackage.logViewer.search')
          }}
        </Button>
        <Button size="small" @click="clearLog">
          {{
            $t(
              'deploy.packageDeployManagement.projectPackage.logViewer.clearLog',
            )
          }}
        </Button>
        <div class="auto-scroll-switch">
          <span class="switch-label">{{
            $t(
              'deploy.packageDeployManagement.projectPackage.logViewer.autoScroll',
            )
          }}</span>
          <Switch
            v-model:checked="autoScroll"
            size="small"
            @change="toggleAutoScroll"
          />
        </div>
        <button class="log-viewer-close" @click="handleClose">×</button>
      </div>
    </div>

    <!-- 过滤面板 -->
    <div v-if="showFilterPanel" class="log-viewer-filter">
      <Space direction="vertical" style="width: 100%" :size="12">
        <div class="filter-row">
          <span class="filter-label">显示字段：</span>
          <Checkbox.Group
            v-model:value="visibleFields"
            :options="fieldOptions"
          />
        </div>
      </Space>
    </div>

    <!-- 搜索栏 -->
    <div v-if="showSearch" class="log-viewer-search">
      <Input
        ref="searchInputRef"
        v-model:value="searchKeyword"
        :placeholder="
          $t(
            'deploy.packageDeployManagement.projectPackage.logViewer.searchPlaceholder',
          )
        "
        class="search-input"
        @keydown="handleSearchKeydown"
      />
      <div class="search-actions">
        <Button
          size="small"
          :disabled="!searchKeyword.trim()"
          @click="searchPrev"
        >
          {{
            $t(
              'deploy.packageDeployManagement.projectPackage.logViewer.searchPrev',
            )
          }}
        </Button>
        <Button
          size="small"
          :disabled="!searchKeyword.trim()"
          @click="searchNext"
        >
          {{
            $t(
              'deploy.packageDeployManagement.projectPackage.logViewer.searchNext',
            )
          }}
        </Button>
        <Button size="small" @click="toggleSearch"> 关闭 </Button>
      </div>
    </div>

    <!-- 终端 -->
    <div ref="terminalRef" class="log-viewer-terminal"></div>
  </div>
</template>

<style scoped>
.log-viewer {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
  background: var(--theme-bg, #000);
  border-radius: 4px;
  transition: background 0.2s;
}

.log-viewer-header {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: space-between;
  padding: 12px 16px;
  background: color-mix(in srgb, var(--theme-bg, #000) 70%, #fff 30%);
  border-bottom: 1px solid var(--theme-border, #3a3d41);
  transition:
    background 0.2s,
    border-color 0.2s;
}

.log-viewer-header-left {
  display: flex;
  gap: 16px;
  align-items: center;
}

.log-viewer-title {
  font-size: 14px;
  font-weight: 500;
  color: var(--theme-fg, #d4d4d4);
}

.log-viewer-status {
  display: flex;
  gap: 6px;
  align-items: center;
}

.status-dot {
  flex-shrink: 0;
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.status-dot.connected {
  background: #0dbc79;
  box-shadow: 0 0 4px rgb(13 188 121 / 50%);
}

.status-dot.disconnected {
  background: #cd3131;
}

.status-text {
  font-size: 12px;
  color: var(--theme-fg, #d4d4d4);
}

.log-viewer-lines {
  font-size: 12px;
  color: color-mix(in srgb, var(--theme-fg, #858585) 60%, transparent);
}

.log-viewer-header-right {
  display: flex;
  gap: 12px;
  align-items: center;
}

.level-filter-inline {
  display: flex;
  gap: 8px;
  align-items: center;
}

.level-filter-inline :deep(.ant-checkbox-group) {
  display: flex;
  gap: 12px;
  align-items: center;
}

.level-filter-inline :deep(.ant-checkbox-wrapper) {
  display: flex;
  align-items: center;
  margin: 0 !important;
  font-size: 12px;
  line-height: 1;
  color: var(--theme-fg, #d4d4d4);
}

.level-filter-inline :deep(.ant-checkbox) {
  top: 0;
  margin-top: 0;
}

.level-filter-inline :deep(.ant-checkbox-wrapper span) {
  padding-right: 0;
  padding-left: 4px;
  line-height: 1;
}

.theme-selector {
  display: flex;
  gap: 8px;
  align-items: center;
}

.theme-label {
  font-size: 12px;
  color: var(--theme-fg, #d4d4d4);
  white-space: nowrap;
}

.auto-scroll-switch {
  display: flex;
  gap: 8px;
  align-items: center;
}

.switch-label {
  font-size: 12px;
  color: var(--theme-fg, #d4d4d4);
}

.log-viewer-close {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 4px;
  font-size: 16px;
  color: var(--theme-fg, #d4d4d4);
  cursor: pointer;
  background: none;
  border: none;
  border-radius: 4px;
  transition: color 0.2s;
}

.log-viewer-close:hover {
  color: #fff;
  background: rgb(255 255 255 / 10%);
}

.log-viewer-filter {
  flex-shrink: 0;
  padding: 12px 16px;
  background: color-mix(in srgb, var(--theme-bg, #000) 80%, #fff 20%);
  border-bottom: 1px solid var(--theme-border, #3a3d41);
  transition:
    background 0.2s,
    border-color 0.2s;
}

.filter-row {
  display: flex;
  gap: 12px;
  align-items: center;
}

.filter-label {
  flex-shrink: 0;
  min-width: 80px;
  font-size: 12px;
  color: var(--theme-fg, #d4d4d4);
}

.log-viewer-search {
  display: flex;
  flex-shrink: 0;
  gap: 12px;
  align-items: center;
  padding: 12px 16px;
  background: color-mix(in srgb, var(--theme-bg, #000) 80%, #fff 20%);
  border-bottom: 1px solid var(--theme-border, #3a3d41);
  transition:
    background 0.2s,
    border-color 0.2s;
}

.search-input {
  flex: 1;
  max-width: 300px;
}

.search-actions {
  display: flex;
  gap: 8px;
}

.log-viewer-terminal {
  position: relative;
  flex: 1;
  min-height: 0;
  padding: 8px;
  overflow: hidden;
}

/* xterm.js 样式覆盖 */
:deep(.xterm) {
  height: 100%;
  font-family:
    'JetBrainsMono Nerd Font', Menlo, Monaco, 'Courier New', 'PingFang SC',
    'Microsoft YaHei', 'Noto Sans SC', monospace;
  line-height: 1.8;
  letter-spacing: 1px;
}

:deep(.xterm-viewport) {
  overflow-y: auto !important;
  background: var(--theme-bg, #000) !important;
}

:deep(.xterm-screen) {
  background: var(--theme-bg, #000) !important;
}

:deep(.xterm-viewport)::-webkit-scrollbar {
  width: 8px;
}

:deep(.xterm-viewport)::-webkit-scrollbar-track {
  background: #1e1e1e;
}

:deep(.xterm-viewport)::-webkit-scrollbar-thumb {
  background: #4a4a4a;
  border-radius: 4px;
}

:deep(.xterm-viewport)::-webkit-scrollbar-thumb:hover {
  background: #5a5a5a;
}

/* Checkbox 样式适配暗色主题 */
:deep(.ant-checkbox-wrapper) {
  color: #d4d4d4;
}

:deep(.ant-checkbox-group) {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
</style>

<style>
@font-face {
  font-family: 'JetBrainsMono Nerd Font';
  font-style: normal;
  font-weight: normal;
  src: url('https://www.rkclass.cn/cdn/fonts/JetBrainsMonoNerdFont-Regular.ttf')
    format('truetype');
  font-display: swap;
}
</style>
