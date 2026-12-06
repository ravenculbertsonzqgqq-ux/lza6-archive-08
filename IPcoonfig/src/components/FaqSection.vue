<script setup lang="ts">
import site from "../../content/site.json";
</script>

<template>
  <section class="faq" aria-labelledby="faq-title">
    <p class="eyebrow">Field Notes</p>
    <h2 id="faq-title" class="faq-title">IP 查询常见问题</h2>
    <p class="faq-subtitle">归属精度、数据来源、风险评分与 IPv6 支持的说明。</p>
    <div class="faq-grid">
      <details v-for="(item, index) in site.faq" :key="index" class="faq-item">
        <summary>{{ item.q }}</summary>
        <p>{{ item.a }}</p>
      </details>
    </div>
  </section>
</template>
