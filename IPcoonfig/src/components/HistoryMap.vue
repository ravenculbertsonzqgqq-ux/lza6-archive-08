<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { m, useReducedMotion } from "motion-v";
import * as L from "leaflet";
import { visitsCsv, type VisitRecord } from "../lib/visits";

const props = defineProps<{ visits: VisitRecord[] }>();
const emit = defineEmits<{ clear: [] }>();

const reduced = useReducedMotion();
const mapEl = ref<HTMLElement | null>(null);
let map: L.Map | null = null;
let layer: L.LayerGroup | null = null;

const osm = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution: "© OpenStreetMap contributors",
});

interface Group {
  key: string;
  label: string;
  count: number;
  lat: number;
  lng: number;
  ips: string[];
}

/** 按国家/地区分组（有代码用代码，否则按国名）：坐标取组内平均 */
function groupVisits(visits: VisitRecord[]): Group[] {
  const byKey = new Map<
    string,
    { label: string; ips: string[]; latSum: number; lngSum: number; n: number }
  >();
  for (const v of visits) {
    if (v.lat === undefined || v.lng === undefined) continue;
    const key = v.code || v.country || "未知";
    const g = byKey.get(key);
    if (g) {
      g.ips.push(v.ip);
      g.latSum += v.lat;
      g.lngSum += v.lng;
      g.n++;
    } else {
      byKey.set(key, {
        label: v.country || "未知",
        ips: [v.ip],
        latSum: v.lat,
        lngSum: v.lng,
        n: 1,
      });
    }
  }
  return [...byKey.entries()].map(([key, g]) => ({
    key,
    label: g.label,
    count: g.ips.length,
    lat: g.latSum / g.n,
    lng: g.lngSum / g.n,
    ips: g.ips,
  }));
}

function escapeHtml(s: string): string {
  return s.replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[c]!,
  );
}

function render() {
  if (!map) return;
  layer?.remove();
  layer = L.layerGroup().addTo(map);
  const groups = groupVisits(props.visits);
  if (!groups.length) return;
  const bounds = L.latLngBounds([]);
  for (const g of groups) {
    const marker = L.circleMarker([g.lat, g.lng], {
      radius: Math.min(6 + g.count * 3, 20),
      weight: 1.5,
      className: "visit-marker",
    }).addTo(layer);
    const shown = g.ips.slice(0, 5).map(escapeHtml).join("<br>");
    marker.bindTooltip(
      `<b>${escapeHtml(g.label)}</b> ×${g.count}<br>${shown}${g.ips.length > 5 ? "<br>…" : ""}`,
    );
    bounds.extend([g.lat, g.lng]);
  }
  map.fitBounds(bounds.pad(0.3), { maxZoom: 8 });
}

onMounted(() => {
  if (!mapEl.value) return;
  map = L.map(mapEl.value, {
    zoomControl: true,
    attributionControl: true,
    scrollWheelZoom: false,
  });
  osm.addTo(map);
  map.setView([25, 105], 3);
  render();
});

watch(
  () => props.visits,
  () => render(),
);

onBeforeUnmount(() => {
  map?.remove();
  map = null;
  layer = null;
});

function exportCsv() {
  const blob = new Blob([visitsCsv(props.visits)], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "ipcoonfig-visits.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
</script>

<template>
  <m.section
    class="panel history-map-panel"
    data-history-map
    :initial="reduced ? false : { opacity: 0, y: 10 }"
    :animate="{ opacity: 1, y: 0 }"
    :transition="{
      duration: reduced ? 0 : 0.32,
      ease: [0.16, 1, 0.3, 1],
    }"
  >
    <div class="panel-head">
      <div class="panel-head-text">
        <span class="eyebrow">Footprint</span>
        <div class="panel-title">查询足迹地图</div>
      </div>
      <div class="history-map-actions">
        <button
          class="copy-btn"
          type="button"
          :disabled="!visits.length"
          @click="exportCsv"
        >
          导出记录
        </button>
        <button
          class="copy-btn"
          type="button"
          :disabled="!visits.length"
          @click="emit('clear')"
        >
          清空
        </button>
      </div>
    </div>
    <div ref="mapEl" class="history-map-wrap"></div>
    <div class="map-meta">
      <span v-if="visits.length"
        >最近 {{ visits.length }} 次查询 ·
        按国家/地区聚合（仅存本机浏览器）</span
      >
      <span v-else>暂无查询记录，查询成功后自动记录</span>
      <span>圆点越大表示该国家/地区查询次数越多</span>
    </div>
  </m.section>
</template>
