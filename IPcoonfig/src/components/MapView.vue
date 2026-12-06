<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { m, useReducedMotion } from "motion-v";
import * as L from "leaflet";
import { outOfChina, wgs84ToGcj02 } from "../lib/geo";

const props = defineProps<{
  lat?: number;
  lng?: number;
  ip?: string;
  address?: string;
}>();

const reduced = useReducedMotion();
const mapEl = ref<HTMLElement | null>(null);
let map: L.Map | null = null;
let marker: L.Marker | null = null;
let activeLayer: L.TileLayer | null = null;

const gaode = L.tileLayer(
  "https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}",
  {
    subdomains: "1234",
    maxZoom: 18,
    attribution: "© 高德地图",
  },
);

const osm = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution: "© OpenStreetMap contributors",
});

/** 高德瓦片为 GCJ-02 口径，打点前做 WGS84 → GCJ-02 */
function displayCoord(): [number, number] | null {
  const lat = props.lat;
  const lng = props.lng;
  if (lat === undefined || lng === undefined) return null;
  if (activeLayer === gaode && !outOfChina(lng, lat)) {
    const [gLng, gLat] = wgs84ToGcj02(lng, lat);
    return [gLat, gLng];
  }
  return [lat, lng];
}

const pinIcon = L.divIcon({
  className: "",
  html: '<div class="map-pin"><span class="map-pin-pulse"></span><span class="map-pin-dot"></span></div>',
  iconSize: [20, 20],
  iconAnchor: [10, 10],
  popupAnchor: [0, -12],
});

function renderMarker(fit: boolean) {
  if (!map) return;
  const coord = displayCoord();
  if (!coord) {
    marker?.remove();
    marker = null;
    return;
  }
  if (!marker) {
    marker = L.marker(coord, { icon: pinIcon }).addTo(map);
  } else {
    marker.setLatLng(coord);
  }
  const lines = [
    props.ip ? `<b>${escapeHtml(props.ip)}</b>` : "",
    props.address ? escapeHtml(props.address.replaceAll("/", " / ")) : "",
    `WGS84: ${props.lng}, ${props.lat}`,
  ].filter(Boolean);
  marker.bindPopup(lines.join("<br>"));
  if (fit) {
    map.setView(coord, Math.max(map.getZoom(), 11));
  }
}

function escapeHtml(s: string): string {
  return s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
}

onMounted(() => {
  if (!mapEl.value) return;
  map = L.map(mapEl.value, { zoomControl: true, attributionControl: true });
  activeLayer = gaode.addTo(map);
  map.setView([35.0, 105.0], 4);

  L.control
    .layers(
      { "高德地图（GCJ-02）": gaode, "OpenStreetMap（WGS-84）": osm },
      {},
      { position: "topright" },
    )
    .addTo(map);

  map.on("baselayerchange", (e: L.LayersControlEvent) => {
    const next = e.layer as L.TileLayer;
    if (activeLayer === next) return;
    if (map!.hasLayer(activeLayer!)) map!.removeLayer(activeLayer!);
    if (!map!.hasLayer(next)) next.addTo(map!);
    activeLayer = next;
    renderMarker(true);
  });

  renderMarker(true);
});

watch(
  () => [props.lat, props.lng, props.ip, props.address],
  // 仅坐标变化时才重新聚焦视野；同坐标的新查询只更新 popup，不打断用户平移/缩放
  (next, prev) => renderMarker(next[0] !== prev[0] || next[1] !== prev[1]),
);

onBeforeUnmount(() => {
  map?.remove();
  map = null;
  marker = null;
});
</script>

<template>
  <m.div
    class="panel"
    :initial="reduced ? false : { opacity: 0, y: 10 }"
    :animate="{ opacity: 1, y: 0 }"
    :transition="{
      duration: reduced ? 0 : 0.32,
      delay: reduced ? 0 : 0.08,
      ease: [0.16, 1, 0.3, 1],
    }"
  >
    <div class="panel-head">
      <div class="panel-head-text">
        <span class="eyebrow">Coordinates</span>
        <div class="panel-title">
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
          >
            <circle cx="12" cy="12" r="9" />
            <path
              d="M3 12h18M12 3c2.5 2.6 4 5.6 4 9s-1.5 6.4-4 9c-2.5-2.6-4-5.6-4-9s1.5-6.4 4-9Z"
            />
          </svg>
          地图定位
        </div>
      </div>
      <span class="source-chip">底图可切换 · 高德 / OSM</span>
    </div>
    <div ref="mapEl" class="map-wrap"></div>
    <div class="map-meta">
      <span v-if="lat !== undefined && lng !== undefined"
        >坐标：{{ lng }}, {{ lat }}（WGS-84）</span
      >
      <span v-else>暂无坐标数据，无法在地图上定位</span>
      <span>IP 定位精度为区县/城市级，仅供参考</span>
    </div>
  </m.div>
</template>
