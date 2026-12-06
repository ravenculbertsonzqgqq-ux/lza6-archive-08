<script setup lang="ts">
import type { SecurityEntry } from "../lib/types";

defineProps<{ entries: SecurityEntry[] }>();

function yesNo(v?: boolean | null): string {
  if (v === undefined || v === null) return "—";
  return v ? "是" : "否";
}
</script>

<template>
  <table class="sec-table">
    <thead>
      <tr>
        <th scope="col">来源</th>
        <th scope="col">代理</th>
        <th scope="col">服务器</th>
        <th scope="col">IP 类型</th>
        <th scope="col">滥用</th>
        <th scope="col">评分</th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="(e, idx) in entries" :key="`${e.source}-${idx}`">
        <td>{{ e.source }}</td>
        <td>
          <span class="tag" :class="e.isProxy ? 'tag-bad' : 'tag-good'">{{
            yesNo(e.isProxy)
          }}</span>
        </td>
        <td>
          <span class="tag" :class="e.isServer ? 'tag-bad' : 'tag-good'">{{
            yesNo(e.isServer)
          }}</span>
        </td>
        <td>
          <span class="tag tag-muted">{{ e.ipType || "—" }}</span>
        </td>
        <td>
          <span
            v-if="e.isAbuser === undefined || e.isAbuser === null"
            class="tag tag-muted"
            >—</span
          >
          <span
            v-else
            class="tag"
            :class="e.isAbuser ? 'tag-bad' : 'tag-good'"
            >{{ yesNo(e.isAbuser) }}</span
          >
        </td>
        <td>{{ e.score ?? "—" }}</td>
      </tr>
      <tr v-if="!entries.length">
        <td colspan="6" style="color: var(--text-muted)">
          该数据源未返回安全分析
        </td>
      </tr>
    </tbody>
  </table>
</template>
