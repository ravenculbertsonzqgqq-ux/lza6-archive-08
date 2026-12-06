<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from "vue";
import { m, useReducedMotion, useSpring } from "motion-v";
import type { MotionValue } from "motion-v";

const reduced = useReducedMotion();
const rx = useSpring(0, { stiffness: 90, damping: 18, mass: 0.7 });
const ry = useSpring(0, { stiffness: 90, damping: 18, mass: 0.7 });
const plateStyle = computed<{
  rotateX: MotionValue<number>;
  rotateY: MotionValue<number>;
  transformPerspective: number;
}>(() => ({
  rotateX: rx,
  rotateY: ry,
  transformPerspective: 1200,
}));

let card: HTMLElement | null = null;

function reset() {
  rx.set(0);
  ry.set(0);
}

function onMove(e: PointerEvent) {
  if (reduced.value || !card) return;
  const r = card.getBoundingClientRect();
  if (
    e.clientX < r.left ||
    e.clientX > r.right ||
    e.clientY < r.top ||
    e.clientY > r.bottom
  )
    return;
  const nx = (e.clientX - r.left) / r.width - 0.5;
  const ny = (e.clientY - r.top) / r.height - 0.5;
  rx.set(-ny * 8);
  ry.set(nx * 6);
}

onMounted(() => {
  card = document.querySelector(".search-card") as HTMLElement | null;
  if (!card || window.matchMedia("(hover: none)").matches) return;
  window.addEventListener("pointermove", onMove, { passive: true });
  card.addEventListener("pointerleave", reset);
});

onBeforeUnmount(() => {
  window.removeEventListener("pointermove", onMove);
  card?.removeEventListener("pointerleave", reset);
});
</script>

<template>
  <m.div
    class="orbital-plate"
    aria-hidden="true"
    :style="reduced ? undefined : plateStyle"
  >
    <div class="orbital-grid"></div>
    <div class="orbital-glow"></div>
    <div class="orbital-glow orbital-glow--cool"></div>
    <div class="orbital-ring"></div>
    <div class="orbital-ring orbital-ring--outer"></div>
    <span class="orbital-node orbital-node--a"></span>
    <span class="orbital-node orbital-node--b"></span>
  </m.div>
</template>
