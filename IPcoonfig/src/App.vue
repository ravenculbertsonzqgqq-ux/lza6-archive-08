<script setup lang="ts">
import {
  computed,
  defineAsyncComponent,
  defineComponent,
  h,
  onBeforeUnmount,
  onMounted,
  ref,
} from "vue";
import {
  AnimatePresence,
  LazyMotion,
  MotionConfig,
  domAnimation,
  m,
  useReducedMotion,
} from "motion-v";
import SearchBar from "./components/SearchBar.vue";
import ResultPanel from "./components/ResultPanel.vue";
import FaqSection from "./components/FaqSection.vue";
import BatchPanel from "./components/BatchPanel.vue";
import LeakTest from "./components/LeakTest.vue";
import { queryIp, reverseGeocode } from "./lib/ipQuery";
import { getMyIp } from "./lib/myIp";
import { queryRegistry } from "./lib/registry";
import {
  clearVisits,
  readVisits,
  recordVisit,
  type VisitRecord,
} from "./lib/visits";
import type { IpInfo, RegistryInfo } from "./lib/types";

/** Leaflet 与地图组件按需加载，避免阻塞首屏（SEO/Core Web Vitals） */
const MapPlaceholder = defineComponent({
  name: "MapPlaceholder",
  render() {
    return h("div", { class: "panel" }, [
      h("div", { class: "panel-head" }, [
        h("div", { class: "panel-head-text" }, [
          h("span", { class: "eyebrow" }, "Coordinates"),
          h("div", { class: "panel-title" }, "地图定位"),
        ]),
      ]),
      h(
        "div",
        { class: "map-wrap map-placeholder" },
        h("span", null, "地图加载中…"),
      ),
      h("div", { class: "map-meta" }, [
        h("span", null, "暂无坐标数据，无法在地图上定位"),
        h("span", null, "IP 定位精度为区县/城市级，仅供参考"),
      ]),
    ]);
  },
});
const MapView = defineAsyncComponent({
  loader: () => import("./components/MapView.vue"),
  loadingComponent: MapPlaceholder,
  delay: 0,
  timeout: 10000,
});

const HistoryMap = defineAsyncComponent(
  () => import("./components/HistoryMap.vue"),
);

const loading = ref(false);
const error = ref("");
const info = ref<IpInfo | null>(null);
const streetAddress = ref<string | null>(null);
const registry = ref<RegistryInfo | null>(null);
const searchBar = ref<InstanceType<typeof SearchBar> | null>(null);
const lastTarget = ref("");
const showBatch = ref(false);
const reduced = useReducedMotion();
/** 查询足迹（本机）：每次成功查询记录一条摘要，供足迹地图与导出 */
const visits = ref<VisitRecord[]>(readVisits());
/** 「我的 IP」入口的来源与共识状态（普通查询时清空） */
const myIpInfo = ref<{ source: string; verified: boolean } | null>(null);

type ThemeMode = "auto" | "light" | "dark";
const THEME_KEY = "ipcoonfig:theme";
const themeMedia = window.matchMedia("(prefers-color-scheme: dark)");
const themeMode = ref<ThemeMode>(readThemeMode());
const systemDark = ref(themeMedia.matches);
const themeLabel = computed(
  () => ({ auto: "自动", light: "亮", dark: "暗" })[themeMode.value],
);

function readThemeMode(): ThemeMode {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === "light" || v === "dark" ? v : "auto";
  } catch {
    return "auto";
  }
}

function applyTheme() {
  const dark =
    themeMode.value === "dark" ||
    (themeMode.value === "auto" && systemDark.value);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
  const meta = document.querySelector('meta[name="theme-color"]');
  meta?.setAttribute("content", dark ? "#0d1210" : "#f2eee3");
}

function cycleTheme() {
  const order: ThemeMode[] = ["auto", "light", "dark"];
  themeMode.value = order[(order.indexOf(themeMode.value) + 1) % order.length];
  try {
    localStorage.setItem(THEME_KEY, themeMode.value);
  } catch {
    /* 存储不可用时仅本次会话生效 */
  }
  applyTheme();
}

function onSystemTheme() {
  systemDark.value = themeMedia.matches;
  if (themeMode.value === "auto") applyTheme();
}

/** 入场参数：reduced-motion 下直接落到终态，避免 Motion 留下运行中动画 */
function enter(delay = 0) {
  return {
    initial: reduced.value ? false : { opacity: 0, y: 10 },
    animate: { opacity: 1, y: 0 },
    transition: {
      duration: reduced.value ? 0 : 0.32,
      delay: reduced.value ? 0 : delay,
      ease: [0.16, 1, 0.3, 1],
    },
  };
}

async function doSearch(target: string) {
  if (loading.value) return;
  myIpInfo.value = null;
  loading.value = true;
  try {
    await runQuery(target);
  } finally {
    loading.value = false;
  }
}

/** 执行查询主体：loading 守卫由入口函数负责，此处不再短路 */
let querySeq = 0;
async function runQuery(target: string) {
  error.value = "";
  streetAddress.value = null;
  registry.value = null;
  lastTarget.value = target;
  const seq = ++querySeq;
  try {
    const result = await queryIp(target);
    info.value = result;
    visits.value = recordVisit({
      ip: result.ip,
      country: result.country,
      code: result.countryCode?.toUpperCase(),
      lat: result.lat,
      lng: result.lng,
      ts: Date.now(),
    });
    // 查询成功后才改写 URL，失败不留下指向无效目标的深链
    syncUrl(target);
    searchBar.value?.addHistory(target);
    // 注册信息是增强查询，异步加载且不阻塞主结果
    queryRegistry(result.ip).then((r) => {
      if (seq === querySeq) registry.value = r;
    });
    if (result.lat !== undefined && result.lng !== undefined) {
      const { lat, lng } = result;
      reverseGeocode(lat, lng).then((addr) => {
        // 反向地理编码是异步的，只有仍是最后一次查询时才写入
        if (seq === querySeq) streetAddress.value = addr;
      });
    }
  } catch (e) {
    info.value = null;
    error.value = (e as Error).message || "查询失败，请稍后重试";
  }
}

async function queryMyIp() {
  if (loading.value) return;
  loading.value = true;
  error.value = "";
  try {
    const res = await getMyIp();
    myIpInfo.value = { source: res.source, verified: res.verified };
    searchBar.value?.setTarget(res.ip);
    await runQuery(res.ip);
  } catch (e) {
    error.value = (e as Error).message || "无法获取本机 IP";
  } finally {
    loading.value = false;
  }
}

/** SearchBar 自带按钮清空历史时，同步清空足迹记录 */
function onHistoryCleared() {
  visits.value = [];
  clearVisits();
}

/** 足迹面板的「清空」：同时清掉历史 chips 与足迹记录 */
function clearAllHistory() {
  searchBar.value?.clearHistory();
  onHistoryCleared();
}

function retry() {
  if (lastTarget.value && !loading.value) doSearch(lastTarget.value);
}

function syncUrl(target: string) {
  try {
    const url = new URL(location.href);
    url.searchParams.set("ip", target);
    history.replaceState(null, "", url);
  } catch {
    /* URL 同步失败不影响查询 */
  }
}

onMounted(() => {
  applyTheme();
  themeMedia.addEventListener("change", onSystemTheme);
  const initial = new URLSearchParams(location.search).get("ip")?.trim();
  if (initial) {
    searchBar.value?.setTarget(initial);
    doSearch(initial);
  }
});

onBeforeUnmount(() => {
  themeMedia.removeEventListener("change", onSystemTheme);
});
</script>

<template>
  <LazyMotion :features="domAnimation">
    <MotionConfig reduced-motion="user">
      <m.header class="topbar" v-bind="enter(0)">
        <div class="brand">
          <svg class="brand-logo" viewBox="0 0 32 32" aria-hidden="true">
            <circle cx="16" cy="13" r="9" fill="var(--accent)" />
            <path
              d="M16 32C16 32 6 21.5 6 13a10 10 0 1 1 20 0c0 8.5-10 19-10 19z"
              fill="var(--accent)"
              opacity=".18"
            />
            <circle cx="16" cy="13" r="4" fill="#fff" />
          </svg>
          <span class="brand-name">IPcoonfig</span>
          <span class="brand-divider">|</span>
          <span class="brand-sub">IP 归属查询与地图定位</span>
        </div>
        <div class="topbar-actions">
          <div class="topbar-sources">
            <span class="source-chip">主源 antping · ip.net.coffee</span>
            <span class="source-chip">兜底 ipwho.is</span>
            <span class="source-chip">离线库 纯真</span>
          </div>
          <button
            class="btn theme-toggle"
            type="button"
            :aria-label="`切换主题（当前${themeLabel}）`"
            @click="cycleTheme"
          >
            主题：{{ themeLabel }}
          </button>
        </div>
      </m.header>

      <main class="main">
        <SearchBar
          ref="searchBar"
          :loading="loading"
          :lat="info?.lat"
          :lng="info?.lng"
          @search="doSearch"
          @myip="queryMyIp"
          @batch="showBatch = !showBatch"
          @cleared="onHistoryCleared"
        />

        <BatchPanel v-if="showBatch" @close="showBatch = false" />

        <AnimatePresence>
          <m.div
            v-if="error"
            key="error"
            class="alert alert-error"
            role="alert"
            :initial="reduced ? false : { opacity: 0, y: -8 }"
            :animate="{ opacity: 1, y: 0 }"
            :exit="reduced ? undefined : { opacity: 0, y: -8 }"
            :transition="{ duration: reduced ? 0 : 0.16 }"
          >
            <span aria-hidden="true">⚠</span>
            <span>{{ error }}</span>
            <button
              v-if="lastTarget"
              class="alert-retry"
              type="button"
              :disabled="loading"
              @click="retry"
            >
              重试
            </button>
          </m.div>
        </AnimatePresence>

        <div class="result-grid" aria-live="polite">
          <m.div
            v-if="loading && !info"
            key="skeleton"
            class="panel"
            v-bind="enter(0.06)"
          >
            <div class="panel-body">
              <div
                class="skeleton sk-line"
                style="width: 45%; height: 26px"
              ></div>
              <div class="skeleton sk-line" style="width: 70%"></div>
              <div class="skeleton sk-line" style="width: 60%"></div>
              <div class="skeleton sk-line" style="width: 65%"></div>
              <div class="skeleton sk-line" style="width: 50%"></div>
              <div
                class="skeleton sk-line"
                style="width: 80%; margin-top: 24px"
              ></div>
              <div class="skeleton sk-line" style="width: 75%"></div>
              <div class="skeleton sk-line" style="width: 55%"></div>
            </div>
          </m.div>

          <ResultPanel
            v-else-if="info"
            :key="info.ip"
            :info="info"
            :street-address="streetAddress"
            :registry="registry"
            :my-ip="myIpInfo"
          />

          <m.div v-else key="empty" class="panel" v-bind="enter(0.08)">
            <div class="empty-state">
              <svg
                width="44"
                height="44"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.4"
                stroke-linecap="round"
              >
                <circle cx="12" cy="12" r="9" />
                <path
                  d="M3.5 9h17M3.5 15h17M12 3c2.5 2.6 4 5.6 4 9s-1.5 6.4-4 9c-2.5-2.6-4-5.6-4-9s1.5-6.4 4-9Z"
                />
              </svg>
              <div>输入 IP 或域名开始查询</div>
              <div style="font-size: 12px">
                支持 IPv4 / IPv6 / 域名 · 双主源 antping /
                ip.net.coffee，失败自动兜底
              </div>
            </div>
          </m.div>

          <MapView
            :lat="info?.lat"
            :lng="info?.lng"
            :ip="info?.ip"
            :address="info?.address"
          />
        </div>

        <HistoryMap :visits="visits" @clear="clearAllHistory" />

        <LeakTest />

        <FaqSection />
      </main>

      <footer class="footer">
        <span
          >数据来源：<a
            href="https://antping.com"
            target="_blank"
            rel="noopener"
            >antping</a
          >（主）·
          <a href="https://ip.net.coffee" target="_blank" rel="noopener"
            >ip.net.coffee</a
          >
          ·
          <a href="https://ipwho.is" target="_blank" rel="noopener">ipwho.is</a>
          ·
          <a href="https://ip-api.com" target="_blank" rel="noopener">ip-api</a>
          ·
          <a href="https://www.cz88.net" target="_blank" rel="noopener"
            >纯真 IP 库</a
          >（离线兜底）· 地址增强
          <a href="https://www.openstreetmap.org" target="_blank" rel="noopener"
            >OpenStreetMap</a
          ></span
        >
        <span
          >IP 定位为区县级精度，不代表设备真实位置 · 无后端；查询目标会发送至
          antping / ip.net.coffee / ipwho.is / 注册信息（RDAP / RIPEstat）/
          OpenStreetMap，离线库在本机浏览器内查询；「我的
          IP」仅确认本机出口不发送查询目标， 泄漏检测会向 STUN 服务器（Google /
          Cloudflare）发送 UDP 探测、并向「我的
          IP」源请求本机出口用于对比，查询历史、足迹与匿名令牌仅保存在本机浏览器</span
        >
      </footer>
    </MotionConfig>
  </LazyMotion>
</template>
