// Build-output SEO checks (zero deps). Run after `npm run build`.
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { writeFileSync } from "node:fs";

const root = process.cwd();
const dist = join(root, "dist");
const results = [];

function assert(name, ok, detail = "") {
  results.push({ name, ok: !!ok, detail: String(detail) });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? "  → " + detail : ""}`);
}

const htmlPath = join(dist, "index.html");
const hasHtml = existsSync(htmlPath);
assert("dist/index.html 存在", hasHtml, "dist/index.html");
const html = hasHtml ? readFileSync(htmlPath, "utf8") : "";

assert("构建产物含静态 SEO 壳", html.includes('data-seo-shell'));
assert("静态壳含 H1 关键词", /IP 归属地查询/.test(html));
assert("静态壳含 FAQ 条目", (html.match(/<details>/g) || []).length >= 4);
assert("canonical 指向站点根", html.includes('rel="canonical"') && html.includes("https://lza6.github.io/IPcoonfig/"));
assert("og:image 绝对地址", html.includes('property="og:image"') && html.includes("https://lza6.github.io/IPcoonfig/og.png"));
assert("twitter card 已配置", html.includes('name="twitter:card"') && html.includes("summary_large_image"));
assert("robots meta 允许索引", html.includes('name="robots" content="index, follow"'));

const jsonLdMatches = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
let graph = null;
if (jsonLdMatches.length) {
  try {
    const parsed = JSON.parse(jsonLdMatches[0][1]);
    graph = parsed["@graph"] || [parsed];
  } catch {
    graph = null;
  }
}
assert("JSON-LD 可解析", Array.isArray(graph), jsonLdMatches.length ? "found script" : "missing");
const types = graph ? graph.map((x) => x["@type"]) : [];
assert("JSON-LD 含 WebApplication", types.includes("WebApplication"), types.join(","));
assert("JSON-LD 含 FAQPage", types.includes("FAQPage"), types.join(","));
const faqCount = graph?.find((x) => x["@type"] === "FAQPage")?.mainEntity?.length || 0;
assert("JSON-LD FAQ 条目 ≥ 4", faqCount >= 4, `items=${faqCount}`);

const sitemapPath = join(dist, "sitemap.xml");
assert("dist/sitemap.xml 存在", existsSync(sitemapPath));
if (existsSync(sitemapPath)) {
  const sitemap = readFileSync(sitemapPath, "utf8");
  assert("sitemap 含站点 URL", sitemap.includes("https://lza6.github.io/IPcoonfig/"));
}

const ogPath = join(dist, "og.png");
assert("dist/og.png 存在", existsSync(ogPath));
if (existsSync(ogPath)) {
  const png = readFileSync(ogPath);
  const isPng = png.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const width = isPng ? png.readUInt32BE(16) : 0;
  const height = isPng ? png.readUInt32BE(20) : 0;
  assert("og.png 为 1200×630 PNG", isPng && width === 1200 && height === 630, `${width}x${height}`);
}

const failed = results.filter((r) => !r.ok);
writeFileSync(
  join(root, ".verify", "seo-check-result.json"),
  JSON.stringify(results, null, 2),
);
console.log(`\n=== ${results.length - failed.length}/${results.length} passed ===`);
process.exit(failed.length ? 1 : 0);
