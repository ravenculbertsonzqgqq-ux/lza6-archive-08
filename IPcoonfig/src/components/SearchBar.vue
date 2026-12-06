<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { m, useReducedMotion } from "motion-v";
import OrbitalPlate from "./OrbitalPlate.vue";
import GlobeView from "./GlobeView.vue";

const props = defineProps<{
  loading: boolean;
  lat?: number;
  lng?: number;
}>();
const emit = defineEmits<{
  search: [target: string];
  myip: [];
  batch: [];
  /** 历史被清空（用于同步清空足迹记录） */
  cleared: [];
}>();

const HISTORY_KEY = "ipcoonfig:history";
const MAX_HISTORY = 8;

const target = ref("");
const history = ref<string[]>([]);
const inputEl = ref<HTMLInputElement | null>(null);
const inputError = ref("");
const reduced = useReducedMotion();

const enter = {
  initial: reduced.value ? false : { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0 },
  transition: {
    duration: reduced.value ? 0 : 0.32,
    ease: [0.16, 1, 0.3, 1] as const,
  },
};

/** 全局快捷键：/ 聚焦输入框，Esc 清空（isComposing 避免打断中文输入法） */
function onKeydown(e: KeyboardEvent) {
  if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === "/" && document.activeElement !== inputEl.value) {
    e.preventDefault();
    inputEl.value?.focus();
  } else if (e.key === "Escape" && document.activeElement === inputEl.value) {
    target.value = "";
  }
}

onMounted(() => {
  try {
    const raw = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
    history.value = Array.isArray(raw)
      ? raw.filter((h): h is string => typeof h === "string")
      : [];
  } catch {
    history.value = [];
  }
  window.addEventListener("keydown", onKeydown);
});

onBeforeUnmount(() => {
  window.removeEventListener("keydown", onKeydown);
});

function addHistory(value: string) {
  const v = value.trim();
  if (!v) return;
  history.value = [v, ...history.value.filter((h) => h !== v)].slice(
    0,
    MAX_HISTORY,
  );
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history.value));
  } catch {
    /* 存储不可用（隐私模式等）时仅内存保留，不影响查询 */
  }
}

function submit() {
  const v = normalizeTarget(target.value);
  if (!v) {
    inputError.value = "请输入有效的 IP 或域名（URL 会自动提取主机名）";
    return;
  }
  if (props.loading) return;
  inputError.value = "";
  target.value = v;
  emit("search", v);
}

/** 宽松规范化：URL 取 hostname；拒绝空白、路径与超长输入，其余交给上游判定 */
function normalizeTarget(raw: string): string | null {
  const v = raw.trim();
  if (!v || /\s/.test(v) || v.length > 253) return null;
  try {
    const url = new URL(v);
    if (url.hostname) return url.hostname.replace(/^\[|\]$/g, "");
  } catch {
    /* 不是完整 URL，继续按 IP/域名处理 */
  }
  return /^[\p{L}\p{N}._:-]+$/u.test(v) ? v : null;
}

function clearHistory() {
  history.value = [];
  try {
    localStorage.removeItem(HISTORY_KEY);
  } catch {
    /* 存储不可用时仅清内存状态 */
  }
  emit("cleared");
}

function useHistory(value: string) {
  target.value = value;
  submit();
}

function clearInput() {
  target.value = "";
  inputError.value = "";
}

defineExpose({
  addHistory,
  clearHistory,
  setTarget: (v: string) => {
    target.value = v;
    inputError.value = "";
  },
});
</script>

<template>
  <m.section
    class="search-card"
    :class="{ 'is-loading': props.loading }"
    v-bind="enter"
  >
    <OrbitalPlate />
    <GlobeView :lat="props.lat" :lng="props.lng" />
    <p class="eyebrow">Position Report</p>
    <h1 class="search-title">IP 归属地查询与地图定位</h1>
    <p class="search-subtitle">
      输入 IP
      或域名，查询归属地、ASN、运营商、风险评分与代理/服务器识别，并在地图上定位。
    </p>

    <form class="search-row" @submit.prevent="submit">
      <div class="search-input-wrap">
        <span class="search-icon" aria-hidden="true">
          <svg
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
        </span>
        <input
          ref="inputEl"
          v-model="target"
          class="search-input"
          type="text"
          placeholder="输入 IP 地址或域名，如 8.8.8.8、example.com（按 / 聚焦）"
          autocomplete="off"
          spellcheck="false"
          aria-label="IP 地址或域名"
          @input="inputError = ''"
        />
        <button
          v-if="target"
          type="button"
          class="clear-btn"
          aria-label="清空"
          @click="clearInput"
        >
          ✕
        </button>
      </div>
      <button
        type="submit"
        class="btn btn-primary"
        :disabled="props.loading || !target.trim()"
      >
        {{ props.loading ? "查询中…" : "查询" }}
      </button>
      <button
        type="button"
        class="btn"
        :disabled="props.loading"
        @click="emit('myip')"
      >
        我的 IP
      </button>
      <button
        type="button"
        class="btn"
        :disabled="props.loading"
        @click="emit('batch')"
      >
        批量
      </button>
    </form>

    <p v-if="inputError" class="input-error" role="alert">{{ inputError }}</p>

    <div class="search-extras">
      <div class="quick-actions">
        <button
          v-for="ip in ['8.8.8.8', '1.1.1.1', '223.5.5.5', '27.152.22.69']"
          :key="ip"
          class="chip"
          type="button"
          @click="useHistory(ip)"
        >
          {{ ip }}
        </button>
      </div>
      <div v-if="history.length" class="history">
        <span class="history-label">最近：</span>
        <button
          v-for="h in history"
          :key="h"
          class="chip"
          type="button"
          @click="useHistory(h)"
        >
          {{ h }}
        </button>
        <button
          class="chip history-clear"
          type="button"
          aria-label="清空查询历史"
          @click="clearHistory"
        >
          清空
        </button>
      </div>
    </div>
  </m.section>
</template>
