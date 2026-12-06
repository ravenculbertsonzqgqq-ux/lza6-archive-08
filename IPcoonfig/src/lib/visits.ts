/** 查询足迹：每次成功查询的结果摘要（仅存本机浏览器，供足迹地图与导出使用） */

export interface VisitRecord {
  ip: string;
  country?: string;
  /** 国家/地区代码（大写，来自 ip.net.coffee）；缺失时按 country 名分组 */
  code?: string;
  lat?: number;
  lng?: number;
  /** 查询时间戳（毫秒） */
  ts: number;
}

const VISITS_KEY = "ipcoonfig:visits";
export const VISITS_MAX = 20;

export function readVisits(): VisitRecord[] {
  try {
    const raw = JSON.parse(localStorage.getItem(VISITS_KEY) || "[]");
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (v): v is VisitRecord =>
        !!v && typeof v.ip === "string" && typeof v.ts === "number",
    );
  } catch {
    return [];
  }
}

/** 记录一次成功查询：同 IP 去重移前，超上限淘汰最旧；返回最新列表 */
export function recordVisit(rec: VisitRecord): VisitRecord[] {
  const next = [rec, ...readVisits().filter((v) => v.ip !== rec.ip)].slice(
    0,
    VISITS_MAX,
  );
  try {
    localStorage.setItem(VISITS_KEY, JSON.stringify(next));
  } catch {
    /* 存储不可用时仅本次会话内可见 */
  }
  return next;
}

export function clearVisits(): void {
  try {
    localStorage.removeItem(VISITS_KEY);
  } catch {
    /* 忽略 */
  }
}

/** 足迹 CSV（与批量导出一致：BOM + 全引号 + CRLF） */
export function visitsCsv(visits: VisitRecord[]): string {
  const round = (n?: number) => (n === undefined ? "" : n.toFixed(4));
  const rows = [
    ["IP", "国家/地区", "代码", "纬度", "经度", "查询时间"],
    ...visits.map((v) => [
      v.ip,
      v.country ?? "",
      v.code ?? "",
      round(v.lat),
      round(v.lng),
      new Date(v.ts).toISOString(),
    ]),
  ];
  return (
    "﻿" +
    rows
      .map((row) =>
        row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(","),
      )
      .join("\r\n")
  );
}
