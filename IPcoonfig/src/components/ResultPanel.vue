<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { m, useReducedMotion, useSpring } from "motion-v";
import type { MotionValue } from "motion-v";
import type { IpInfo, RegistryInfo } from "../lib/types";
import { diverseSources } from "../lib/ipQuery";
import { FLAG_LABELS, gradeRisk } from "../lib/risk";
import { SOURCE_STATUS_TEXT } from "../lib/sources";
import { buildReport } from "../lib/report";
import SecurityTable from "./SecurityTable.vue";

const props = defineProps<{
  info: IpInfo;
  streetAddress: string | null;
  registry: RegistryInfo | null;
  /** 「我的 IP」入口的来源与共识状态 */
  myIp?: { source: string; verified: boolean } | null;
}>();

const reduced = useReducedMotion();
const copied = ref("");
const copyStatus = computed(() =>
  copied.value
    ? copied.value.startsWith("fail:")
      ? "复制失败"
      : "已复制"
    : "",
);

const canShare =
  typeof navigator !== "undefined" && typeof navigator.share === "function";

async function share() {
  if (!canShare) return;
  try {
    await navigator.share({
      title: "IPcoonfig · IP 归属查询",
      text: `${props.info.ip} 归属查询`,
      url: location.href,
    });
  } catch {
    /* 用户取消分享或平台不支持，静默 */
  }
}

const targetScore = computed(() => {
  const n = Number(props.info.riskScore);
  return Number.isFinite(n) ? n : null;
});
const displayScore = ref(targetScore.value ?? 0);
let scoreRaf = 0;

watch(
  targetScore,
  (next) => {
    cancelAnimationFrame(scoreRaf);
    if (next === null) return;
    if (reduced.value) {
      displayScore.value = next;
      return;
    }
    const from = displayScore.value;
    const start = performance.now();
    const duration = 600;
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      displayScore.value = Math.round(from + (next - from) * eased);
      if (p < 1) scoreRaf = requestAnimationFrame(tick);
    };
    scoreRaf = requestAnimationFrame(tick);
  },
  { immediate: true },
);

onBeforeUnmount(() => cancelAnimationFrame(scoreRaf));

const risk = computed(() => {
  const raw = props.info.riskScore;
  if (raw === undefined || raw === null || raw === "")
    return { cls: "risk-none", text: "风险未知" };
  const n = Number(raw);
  if (!Number.isFinite(n)) return { cls: "risk-none", text: `风险 ${raw}` };
  const shown = Math.round(displayScore.value);
  if (n < 25) return { cls: "risk-low", text: `风险 ${shown} 分 · 低风险` };
  if (n < 60) return { cls: "risk-mid", text: `风险 ${shown} 分 · 中风险` };
  return { cls: "risk-high", text: `风险 ${shown} 分 · 高风险` };
});

const region = computed(() => {
  const i = props.info;
  if (i.address) return i.address.replaceAll("/", " / ");
  return [i.country, i.prov, i.city].filter(Boolean).join(" / ") || "未知";
});

const coords = computed(() => {
  const { lat, lng } = props.info;
  if (lat === undefined || lng === undefined) return null;
  return `${lng}, ${lat}`;
});

const primarySources = computed(() => diverseSources(props.info.sources));

const riskVerdict = computed(() => gradeRisk(props.info.risk));

/** 10 项类型 flag 矩阵（命中亮色、未命中置灰；源缺失时不渲染） */
const flagMatrix = computed(() => {
  const f = props.info.risk?.flags;
  if (!f) return [];
  return FLAG_LABELS.map((e) => ({ ...e, hit: f[e.key] === true }));
});

const sourceLabel = computed(() => {
  switch (props.info.source) {
    case "antping":
      return "antping";
    case "mixed":
      return "多源合并";
    default:
      return props.info.source;
  }
});

const tiltX = useSpring(0, { stiffness: 120, damping: 20 });
const tiltY = useSpring(0, { stiffness: 120, damping: 20 });
const tiltStyle = computed<{
  rotateX: MotionValue<number>;
  rotateY: MotionValue<number>;
  transformPerspective: number;
}>(() => ({
  rotateX: tiltX,
  rotateY: tiltY,
  transformPerspective: 1200,
}));

function onTiltMove(e: PointerEvent) {
  if (reduced.value || e.pointerType !== "mouse") return;
  const el = e.currentTarget as HTMLElement;
  const r = el.getBoundingClientRect();
  const nx = (e.clientX - r.left) / r.width - 0.5;
  const ny = (e.clientY - r.top) / r.height - 0.5;
  tiltX.set(-ny * 4);
  tiltY.set(nx * 4);
  el.style.setProperty("--glare-x", `${(nx + 0.5) * 100}%`);
  el.style.setProperty("--glare-y", `${(ny + 0.5) * 100}%`);
  el.classList.add("is-tilting");
}

function onTiltLeave(e: PointerEvent) {
  tiltX.set(0);
  tiltY.set(0);
  (e.currentTarget as HTMLElement | null)?.classList.remove("is-tilting");
}

function row(delay: number) {
  return {
    initial: reduced.value ? false : { opacity: 0, y: 4 },
    animate: { opacity: 1, y: 0 },
    transition: {
      duration: reduced.value ? 0 : 0.24,
      delay: reduced.value ? 0 : delay,
      ease: [0.16, 1, 0.3, 1] as const,
    },
  };
}

async function copy(text: string, tag: string) {
  try {
    await navigator.clipboard.writeText(text);
    copied.value = tag;
    setTimeout(() => (copied.value = ""), 1500);
  } catch {
    // 非安全上下文/权限被拒时 clipboard 不可用，给出可见反馈而不是静默失败
    copied.value = "fail:" + tag;
    setTimeout(() => (copied.value = ""), 2500);
  }
}

function copyAll() {
  const i = props.info;
  const lines = [
    `IP: ${i.ip}`,
    `归属: ${region.value}`,
    i.asn ? `ASN: ${i.asn}` : "",
    i.asnOwner ? `运营商: ${i.asnOwner}` : "",
    coords.value ? `坐标: ${coords.value}` : "",
    i.riskScore ? `Scamalytics 风险: ${i.riskScore}` : "",
    props.info.risk
      ? `风险分级: ${riskVerdict.value.grade ?? "不评级"}（${riskVerdict.value.label}${riskVerdict.value.score !== null ? `，信任分 ${riskVerdict.value.score}/100` : ""}）`
      : "",
    props.streetAddress ? `参考地址(OSM): ${props.streetAddress}` : "",
    `数据来源: ${sourceLabel.value}`,
  ].filter(Boolean);
  copy(lines.join("\n"), "all");
}

/** 导出当前查询的完整 Markdown 报告（源健康 / 风险画像 / 注册信息 / 安全表） */
function exportReport() {
  const md = buildReport(props.info, {
    registry: props.registry,
    streetAddress: props.streetAddress,
    myIp: props.myIp ?? null,
  });
  const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `ipcoonfig-report-${props.info.ip.replace(/[^\w.-]+/g, "_")}.md`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
</script>

<template>
  <m.div
    class="panel tilt-panel"
    :style="reduced ? undefined : tiltStyle"
    :initial="reduced ? false : { opacity: 0, y: 10 }"
    :animate="{ opacity: 1, y: 0 }"
    :transition="{
      duration: reduced ? 0 : 0.28,
      ease: [0.16, 1, 0.3, 1],
    }"
    @pointermove="onTiltMove"
    @pointerleave="onTiltLeave"
  >
    <div class="tilt-glare" aria-hidden="true"></div>
    <div class="panel-head">
      <div class="panel-head-text">
        <span class="eyebrow">Target</span>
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
            <path d="M12 21s-7-5.1-7-11a7 7 0 1 1 14 0c0 5.9-7 11-7 11Z" />
            <circle cx="12" cy="10" r="2.6" />
          </svg>
          归属信息
        </div>
      </div>
      <span class="source-chip">数据来源：{{ sourceLabel }}</span>
      <button
        class="copy-btn"
        type="button"
        data-export-report
        @click="exportReport"
      >
        导出报告
      </button>
      <button
        v-if="canShare"
        class="copy-btn share-btn"
        type="button"
        aria-label="分享当前查询"
        @click="share"
      >
        分享
      </button>
    </div>

    <div class="panel-body">
      <span class="sr-only" role="status" aria-live="polite">{{
        copyStatus
      }}</span>
      <div class="ip-headline">
        <div class="ip-address">{{ info.ip }}</div>
        <span class="risk-badge" :class="risk.cls">{{ risk.text }}</span>
      </div>

      <div class="section-label">地理信息</div>
      <div class="info-list">
        <m.div class="info-row" v-bind="row(0.02)">
          <span class="info-label">归属地</span>
          <span class="info-value">{{ region }}</span>
        </m.div>
        <m.div v-if="info.continent" class="info-row" v-bind="row(0.03)">
          <span class="info-label">所在洲</span>
          <span class="info-value"
            >{{ info.flag ? info.flag + " " : "" }}{{ info.continent }}</span
          >
        </m.div>
        <m.div v-if="coords" class="info-row" v-bind="row(0.08)">
          <span class="info-label">经纬度</span>
          <span class="info-value mono">{{ coords }}</span>
          <button
            class="copy-btn"
            type="button"
            @click="copy(coords!, 'coords')"
          >
            {{
              copied === "coords"
                ? "已复制"
                : copied === "fail:coords"
                  ? "复制失败"
                  : "复制"
            }}
          </button>
        </m.div>
        <m.div v-if="streetAddress" class="info-row" v-bind="row(0.1)">
          <span class="info-label">参考地址</span>
          <span class="info-value value-subtle"
            >{{ streetAddress
            }}<span class="value-dim">（OSM 反向地理编码）</span></span
          >
        </m.div>
        <m.div v-if="info.timezone" class="info-row" v-bind="row(0.11)">
          <span class="info-label">时区</span>
          <span class="info-value mono">{{ info.timezone }}</span>
        </m.div>
        <m.div v-if="info.capital" class="info-row" v-bind="row(0.12)">
          <span class="info-label">首都</span>
          <span class="info-value">{{ info.capital }}</span>
        </m.div>
        <m.div v-if="info.callingCode" class="info-row" v-bind="row(0.13)">
          <span class="info-label">国际区号</span>
          <span class="info-value mono">+{{ info.callingCode }}</span>
        </m.div>
        <m.div v-if="info.borders?.length" class="info-row" v-bind="row(0.14)">
          <span class="info-label">相邻国家</span>
          <span class="info-value mono">{{ info.borders.join(" / ") }}</span>
        </m.div>
      </div>

      <div class="section-label">网络信息</div>
      <div class="info-list">
        <m.div v-if="info.asn" class="info-row" v-bind="row(0.04)">
          <span class="info-label">ASN</span>
          <span class="info-value mono">{{ info.asn }}</span>
        </m.div>
        <m.div
          v-if="info.asnOwner || info.isp"
          class="info-row"
          v-bind="row(0.06)"
        >
          <span class="info-label">运营商</span>
          <span class="info-value">{{ info.asnOwner || info.isp }}</span>
        </m.div>
        <m.div v-if="primarySources" class="info-row" v-bind="row(0.07)">
          <span class="info-label">多源归属</span>
          <span class="info-value">{{
            primarySources
              .map((s) =>
                s.source === "antping"
                  ? `antping（默认中国）：${s.country}`
                  : `${s.source}：${s.country}`,
              )
              .join(" / ")
          }}</span>
        </m.div>
      </div>

      <div class="section-label">风险画像</div>
      <div class="risk-block">
        <div class="risk-headline">
          <span
            v-if="riskVerdict.grade"
            class="grade-badge"
            :class="`grade-${riskVerdict.tone}`"
            data-risk-grade
            >{{ riskVerdict.grade }}</span
          >
          <span class="risk-label" data-risk-label>{{
            riskVerdict.label
          }}</span>
          <span
            v-if="riskVerdict.score !== null"
            class="risk-score mono"
            data-risk-score
            >信任分 {{ riskVerdict.score }}/100</span
          >
          <span
            v-if="info.risk?.abuserLevel"
            class="risk-abuser"
            data-risk-abuser
            >滥用等级：{{ info.risk.abuserLevel }}</span
          >
        </div>
        <div v-if="flagMatrix.length" class="flag-matrix" data-flag-matrix>
          <span
            v-for="f in flagMatrix"
            :key="f.key"
            class="flag-chip"
            :class="f.hit ? `flag-${f.tone}` : 'flag-off'"
            >{{ f.label }}</span
          >
        </div>
        <div v-if="info.risk?.threats.length" class="risk-threat">
          威胁情报：{{ info.risk.threats.join(" / ") }}
        </div>
        <div v-for="c in riskVerdict.capped" :key="c" class="risk-cap">
          封顶原因：{{ c }}
        </div>
      </div>

      <div v-if="registry" class="registry-block">
        <div class="security-head">
          <span class="eyebrow">Registry</span>
          <span class="source-chip">{{ registry.rir }}</span>
        </div>
        <div class="info-list">
          <m.div
            v-if="registry.name || registry.handle"
            class="info-row"
            v-bind="row(0.12)"
          >
            <span class="info-label">登记</span>
            <span class="info-value">{{
              [registry.name, registry.handle].filter(Boolean).join(" · ")
            }}</span>
          </m.div>
          <m.div v-if="registry.range" class="info-row" v-bind="row(0.13)">
            <span class="info-label">网段</span>
            <span class="info-value mono">{{ registry.range }}</span>
          </m.div>
          <m.div
            v-if="registry.originAsns?.length"
            class="info-row"
            v-bind="row(0.14)"
          >
            <span class="info-label">BGP 起源</span>
            <span class="info-value mono">{{
              registry.originAsns
                .map((a) => `AS${a.asn}${a.holder ? ` ${a.holder}` : ""}`)
                .join(" / ")
            }}</span>
          </m.div>
          <m.div v-if="registry.abuseEmail" class="info-row" v-bind="row(0.15)">
            <span class="info-label">滥用联系</span>
            <span class="info-value mono">{{ registry.abuseEmail }}</span>
          </m.div>
          <m.div v-if="registry.status" class="info-row" v-bind="row(0.16)">
            <span class="info-label">登记状态</span>
            <span class="info-value">{{ registry.status }}</span>
          </m.div>
        </div>
      </div>

      <div class="notes">
        <div v-for="(n, idx) in info.notes" :key="idx" class="note">
          {{ n }}
        </div>
      </div>

      <div
        v-if="info.traces?.length || myIp"
        class="source-health"
        data-source-health
      >
        <div class="security-head">
          <span class="eyebrow">Source Health</span>
          <span class="source-chip">每源状态与耗时</span>
        </div>
        <div class="source-rows">
          <div v-if="myIp" class="source-row" data-myip-trace>
            <span class="source-name"
              >我的 IP<span class="source-role">来源</span></span
            >
            <span
              class="source-badge"
              :class="myIp.verified ? 'source-ok' : 'source-skipped'"
              >{{ myIp.verified ? "已交叉验证" : "单源未验证" }}</span
            >
            <span class="source-ms mono"></span>
            <span class="source-detail">出口经 {{ myIp.source }} 确认</span>
          </div>
          <div
            v-for="t in info.traces ?? []"
            :key="t.id"
            class="source-row"
            :data-source-id="t.id"
            :data-source-status="t.status"
          >
            <span class="source-name"
              >{{ t.label }}<span class="source-role">{{ t.role }}</span></span
            >
            <span class="source-badge" :class="`source-${t.status}`">{{
              SOURCE_STATUS_TEXT[t.status]
            }}</span>
            <span class="source-ms mono">{{
              t.ms !== undefined ? `${t.ms} ms` : ""
            }}</span>
            <span class="source-detail">{{ t.detail }}</span>
          </div>
        </div>
      </div>

      <div class="security-block">
        <div class="security-head">
          <span class="eyebrow">Security Matrix</span>
          <button class="copy-btn" type="button" @click="copyAll">
            {{
              copied === "all"
                ? "已复制"
                : copied === "fail:all"
                  ? "复制失败"
                  : "复制全部"
            }}
          </button>
        </div>
        <div class="sec-scroll">
          <SecurityTable :entries="info.security" />
        </div>
      </div>
    </div>
  </m.div>
</template>
