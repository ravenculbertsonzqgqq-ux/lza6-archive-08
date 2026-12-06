/** 数据源超时梯度与源健康追踪（统一入口，各模块不得再散写字面量） */

export const TIMEOUTS = {
  /** 主数据源与信息增强：antping / ip.net.coffee / RDAP / Nominatim */
  primary: 10_000,
  /** 兜底源（ipwho.is / ip-api）：主源已等待 primary，兜底不应再拖满 */
  fallback: 8_000,
  /** 探针类：我的 IP 单源 / STUN */
  probe: 5_000,
  /** 离线库整包下载（约 27MB，不能按查询超时计） */
  bundle: 120_000,
} as const;

export type SourceStatus = "pending" | "ok" | "failed" | "skipped";

export const SOURCE_STATUS_TEXT: Record<SourceStatus, string> = {
  pending: "等待中",
  ok: "正常",
  failed: "失败",
  skipped: "跳过",
};

/** 单源健康追踪：一次查询中每个数据源的状态、耗时与原因 */
export interface SourceTrace {
  id: string;
  label: string;
  /** 主源 / 兜底 / 离线库 */
  role: string;
  status: SourceStatus;
  /** 该源本次调用的实际耗时（毫秒） */
  ms?: number;
  /** 失败原因或跳过原因 */
  detail?: string;
}
