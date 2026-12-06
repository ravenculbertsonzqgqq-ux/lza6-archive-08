import { defineConfig, type Plugin } from "vite";
import vue from "@vitejs/plugin-vue";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

type SiteContent = {
  name: string;
  tagline: string;
  url: string;
  description: string;
  sources: string[];
  faq: { q: string; a: string }[];
};

const site = JSON.parse(
  readFileSync(resolve(process.cwd(), "content/site.json"), "utf8"),
) as SiteContent;

const esc = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/**
 * 构建期把可抓取的标题、简介与 FAQ 注入 #app；
 * Vue 挂载时会整段替换，非 JS 抓取器与首帧仍能看到内容。
 */
function seoShell(): Plugin {
  const shell = [
    '<div class="seo-shell" data-seo-shell>',
    '<p class="eyebrow">Position Report</p>',
    "<h1>IP 归属地查询与地图定位</h1>",
    `<p>${esc(site.description)}</p>`,
    `<ul class="seo-sources">${site.sources.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>`,
    "<h2>IP 查询常见问题</h2>",
    ...site.faq.map(
      (item) =>
        `<details><summary>${esc(item.q)}</summary><p>${esc(item.a)}</p></details>`,
    ),
    "</div>",
  ].join("");

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebApplication",
        name: site.name,
        url: site.url,
        description: site.description,
        applicationCategory: "UtilitiesApplication",
        operatingSystem: "All",
        inLanguage: "zh-CN",
        offers: { "@type": "Offer", price: "0", priceCurrency: "CNY" },
      },
      {
        "@type": "FAQPage",
        mainEntity: site.faq.map((item) => ({
          "@type": "Question",
          name: item.q,
          acceptedAnswer: { "@type": "Answer", text: item.a },
        })),
      },
    ],
  };

  return {
    name: "ipcoonfig-seo-shell",
    transformIndexHtml(html) {
      return {
        html: html.replace(
          '<div id="app"></div>',
          `<div id="app">${shell}</div>`,
        ),
        tags: [
          {
            tag: "script",
            attrs: { type: "application/ld+json" },
            children: JSON.stringify(jsonLd).replace(/</g, "\\u003c"),
            injectTo: "head",
          },
        ],
      };
    },
  };
}

export default defineConfig({
  // GitHub Pages 项目页部署在 /IPcoonfig/ 子路径下；本地 dev/build 保持根路径
  base: process.env.GITHUB_ACTIONS ? "/IPcoonfig/" : "/",
  plugins: [vue(), seoShell()],
  server: { port: 5173, open: false },
});
