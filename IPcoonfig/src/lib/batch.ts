import type { IpInfo } from "./types";

export const BATCH_MAX = 50;

export interface BatchResult {
  target: string;
  info?: IpInfo;
  error?: string;
}

/** 多行/逗号/空格分隔，去重、截断到上限；明显非法项直接丢弃 */
export function parseBatchTargets(input: string, max = BATCH_MAX): string[] {
  const out: string[] = [];
  for (const raw of input.split(/[\n,;]+/)) {
    const v = raw.trim();
    if (!v || v.length > 253) continue;
    if (!/^[\p{L}\p{N}._:-]+$/u.test(v)) continue;
    if (!out.includes(v)) out.push(v);
    if (out.length >= max) break;
  }
  return out;
}

export interface BatchRunOptions {
  query: (target: string) => Promise<IpInfo>;
  onResult: (result: BatchResult) => void;
  isCancelled: () => boolean;
  sleep?: (ms: number) => Promise<void>;
  intervalMs?: number;
  maxConsecutiveErrors?: number;
}

/** 顺序执行批量查询：条间隔、连续失败停止、取消在下一个目标前生效 */
export async function runBatch(
  targets: string[],
  {
    query,
    onResult,
    isCancelled,
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    intervalMs = 500,
    maxConsecutiveErrors = 3,
  }: BatchRunOptions,
): Promise<void> {
  let consecutiveErrors = 0;
  for (let i = 0; i < targets.length; i++) {
    if (isCancelled()) return;
    try {
      onResult({ target: targets[i], info: await query(targets[i]) });
      consecutiveErrors = 0;
    } catch (e) {
      onResult({ target: targets[i], error: (e as Error).message });
      consecutiveErrors++;
      if (consecutiveErrors >= maxConsecutiveErrors) return;
    }
    if (i < targets.length - 1 && !isCancelled()) await sleep(intervalMs);
  }
}

/** CSV 导出（带 BOM，Excel 直接识别 UTF-8） */ export function batchCsv(
  rows: BatchResult[],
): string {
  const header = [
    "IP/域名",
    "归属",
    "ASN",
    "运营商",
    "风险",
    "来源",
    "备注",
    "错误",
  ];
  const lines = rows.map((r) => {
    const i = r.info;
    const region = i
      ? i.address?.replaceAll("/", " / ") ||
        [i.country, i.prov, i.city].filter(Boolean).join(" / ")
      : "";
    return [
      r.target,
      region,
      i?.asn ?? "",
      i?.asnOwner || i?.isp || "",
      i?.riskScore ?? "",
      i?.source ?? "",
      i?.notes.join(" | ") ?? "",
      r.error ?? "",
    ];
  });
  return (
    "﻿" +
    [header, ...lines]
      .map((row) =>
        row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(","),
      )
      .join("\r\n")
  );
}
