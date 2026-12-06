<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import { useReducedMotion } from "motion-v";
import type { COBEOptions, Globe } from "cobe";

const props = defineProps<{ lat?: number; lng?: number }>();

const SIZE = 120;
const DPR = 2;

const canvas = ref<HTMLCanvasElement | null>(null);
const failed = ref(true);
const reduced = useReducedMotion();

let globe: Globe | null = null;
let darkMedia: MediaQueryList | null = null;
let resizeTimer: number | undefined;
let phi = 0;

function themeColors(dark: boolean) {
  return dark
    ? {
        dark: 1,
        baseColor: [0.32, 0.4, 0.36] as [number, number, number],
        markerColor: [1, 0.54, 0.24] as [number, number, number],
        glowColor: [0.16, 0.28, 0.24] as [number, number, number],
      }
    : {
        dark: 0,
        baseColor: [0.58, 0.52, 0.43] as [number, number, number],
        markerColor: [0.76, 0.25, 0.05] as [number, number, number],
        glowColor: [0.94, 0.92, 0.87] as [number, number, number],
      };
}

function canUseGlobe() {
  const connection = (
    navigator as Navigator & { connection?: { saveData?: boolean } }
  ).connection;
  return (
    window.matchMedia("(min-width: 1100px)").matches &&
    window.matchMedia("(hover: hover) and (pointer: fine)").matches &&
    !reduced.value &&
    !connection?.saveData
  );
}

function buildMarkers() {
  const { lat, lng } = props;
  return lat !== undefined &&
    lng !== undefined &&
    Number.isFinite(lat) &&
    Number.isFinite(lng)
    ? [{ location: [lat, lng] as [number, number], size: 0.07 }]
    : [];
}

async function mountGlobe() {
  if (globe || !canUseGlobe() || !canvas.value) return;
  try {
    const { default: createGlobe } = await import("cobe");
    if (!canvas.value || globe || !canUseGlobe()) return;

    const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const options = {
      devicePixelRatio: DPR,
      width: SIZE * DPR,
      height: SIZE * DPR,
      phi: 0,
      theta: 0.18,
      diffuse: 1.2,
      mapSamples: 16000,
      mapBrightness: 6,
      markers: buildMarkers(),
      ...themeColors(dark),
      onRender: (state: Record<string, number>) => {
        state.phi = phi;
        phi += 0.0035;
      },
    };
    globe = createGlobe(canvas.value, options as unknown as COBEOptions);
    failed.value = false;

    darkMedia = window.matchMedia("(prefers-color-scheme: dark)");
    darkMedia.addEventListener("change", onThemeChange);
  } catch {
    globe = null;
    failed.value = true;
  }
}

function unmountGlobe() {
  darkMedia?.removeEventListener("change", onThemeChange);
  darkMedia = null;
  globe?.destroy();
  globe = null;
}

function onThemeChange(e: MediaQueryListEvent) {
  globe?.update(themeColors(e.matches));
}

function onResize() {
  window.clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => {
    if (canUseGlobe()) {
      mountGlobe();
    } else {
      unmountGlobe();
      failed.value = true;
    }
  }, 200);
}

watch(
  () => [props.lat, props.lng] as const,
  () => globe?.update({ markers: buildMarkers() }),
);

watch(reduced, (isReduced) => {
  if (isReduced) {
    unmountGlobe();
    failed.value = true;
  } else {
    mountGlobe();
  }
});

onMounted(() => {
  mountGlobe();
  window.addEventListener("resize", onResize);
});

onBeforeUnmount(() => {
  window.removeEventListener("resize", onResize);
  window.clearTimeout(resizeTimer);
  unmountGlobe();
});
</script>

<template>
  <div class="hero-globe" aria-hidden="true">
    <canvas
      v-show="!failed"
      ref="canvas"
      class="globe-canvas"
      :width="SIZE * DPR"
      :height="SIZE * DPR"
    ></canvas>
    <svg
      v-if="failed"
      class="globe-fallback"
      viewBox="0 0 200 200"
      fill="none"
      stroke="currentColor"
    >
      <circle cx="100" cy="100" r="56" stroke-opacity=".45" />
      <ellipse cx="100" cy="100" rx="24" ry="56" stroke-opacity=".3" />
      <ellipse cx="100" cy="100" rx="56" ry="22" stroke-opacity=".22" />
      <path d="M44 100h112M100 44v112" stroke-opacity=".18" />
      <circle cx="132" cy="72" r="3.4" fill="currentColor" stroke="none" />
      <circle cx="132" cy="72" r="9" stroke-opacity=".35" />
    </svg>
    <span class="globe-caption">Geosync</span>
  </div>
</template>
