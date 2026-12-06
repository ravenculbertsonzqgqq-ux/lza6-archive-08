// Generate public/og.png (1200x630) with headless Chrome from the local template.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const root = process.cwd();
const template = resolve(root, "scripts/og-template.html");
const output = resolve(root, "public/og.png");
const profile = mkdtempSync(join(tmpdir(), "ipcoonfig-og-"));

if (!existsSync(CHROME)) {
  console.error("Chrome not found:", CHROME);
  process.exit(1);
}

const fileUrl = new URL(`file:///${template.replaceAll("\\", "/")}`).toString();

const args = [
  "--headless=new",
  "--disable-gpu",
  "--hide-scrollbars",
  "--force-device-scale-factor=1",
  "--window-size=1200,630",
  "--virtual-time-budget=3000",
  `--user-data-dir=${profile}`,
  `--screenshot=${output}`,
  fileUrl,
];

const result = spawnSync(CHROME, args, { stdio: "inherit" });
rmSync(profile, { recursive: true, force: true, maxRetries: 5 });

if (result.status !== 0 || !existsSync(output)) {
  console.error("OG screenshot failed");
  process.exit(1);
}
console.log(`OG image written: ${output} (${statSync(output).size} bytes)`);
