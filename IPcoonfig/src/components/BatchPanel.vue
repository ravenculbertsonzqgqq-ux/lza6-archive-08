<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from "vue";
import { queryIp } from "../lib/ipQuery";
import {
  BATCH_MAX,
  batchCsv,
  parseBatchTargets,
  runBatch,
  type BatchResult,
} from "../lib/batch";

const emit = defineEmits<{ close: [] }>();

const input = ref("");
const running = ref(false);
const progress = ref(0);
const results = ref<BatchResult[]>([]);
const targets = computed(() => parseBatchTargets(input.value));
let cancelled = false;

onBeforeUnmount(() => {
  cancelled = true;
});

async function run() {
  if (!targets.value.length || running.value) return;
  running.value = true;
  cancelled = false;
  results.value = [];
  progress.value = 0;
  await runBatch(targets.value, {
    query: queryIp,
    onResult: (result) => {
      results.value.push(result);
      progress.value = results.value.length;
    },
    isCancelled: () => cancelled,
  });
  running.value = false;
}

function cancel() {
  cancelled = true;
}

function exportCsv() {
  const blob = new Blob([batchCsv(results.value)], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "ipcoonfig-batch.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function region(r: BatchResult): string {
  const i = r.info;
  if (!i) return "—";
  return (
    i.address?.replaceAll("/", " / ") ||
    [i.country, i.prov, i.city].filter(Boolean).join(" / ") ||
    "未知"
  );
}
</script>

<template>
  <section class="panel batch-panel" aria-labelledby="batch-title">
    <div class="panel-head">
      <div class="panel-head-text">
        <span class="eyebrow">Bulk Query</span>
        <h2 id="batch-title" class="panel-title">
          批量查询（≤{{ BATCH_MAX }} 条）
        </h2>
      </div>
      <button class="copy-btn" type="button" @click="emit('close')">
        关闭
      </button>
    </div>
    <div class="panel-body">
      <textarea
        v-model="input"
        class="batch-input"
        rows="4"
        :disabled="running"
        placeholder="每行一个 IP/域名，或用逗号分隔；单次最多 50 条，条间隔 500ms"
      ></textarea>
      <div class="batch-actions">
        <button
          class="btn btn-primary"
          type="button"
          :disabled="!targets.length || running"
          @click="run"
        >
          开始{{ targets.length ? `（${targets.length}）` : "" }}
        </button>
        <button class="btn" type="button" :disabled="!running" @click="cancel">
          取消
        </button>
        <button
          class="copy-btn"
          type="button"
          :disabled="!results.length"
          @click="exportCsv"
        >
          导出 CSV
        </button>
        <span class="batch-progress" aria-live="polite">
          {{
            running
              ? `${progress}/${targets.length}`
              : results.length
                ? `完成 ${results.length} 条`
                : "空闲"
          }}
        </span>
      </div>
      <div v-if="results.length" class="sec-scroll">
        <table class="sec-table batch-table">
          <thead>
            <tr>
              <th scope="col">目标</th>
              <th scope="col">归属</th>
              <th scope="col">ASN</th>
              <th scope="col">来源</th>
              <th scope="col">状态</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(r, idx) in results" :key="`${r.target}-${idx}`">
              <td>{{ r.target }}</td>
              <td>{{ region(r) }}</td>
              <td>{{ r.info?.asn || "—" }}</td>
              <td>{{ r.info?.source || "—" }}</td>
              <td>
                <span v-if="r.error" class="tag tag-bad">{{ r.error }}</span>
                <span v-else class="tag tag-good">完成</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </section>
</template>
