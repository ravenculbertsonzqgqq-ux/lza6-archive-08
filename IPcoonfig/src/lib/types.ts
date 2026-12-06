export type DataSource =
  "antping" | "ip.net.coffee" | "ipwho.is" | "ip-api" | "qqwry";

import type { SourceTrace } from "./sources";

export interface SecurityEntry {
  source: string;
  isProxy?: boolean | null;
  isServer?: boolean | null;
  isAbuser?: boolean | null;
  ipType?: string;
  score?: string;
}

/** 主源合并时记录的单源国家标注 */
export interface IpSource {
  source: string;
  country?: string;
  /** 国家代码（antping 恒写 CN，ip.net.coffee 用小写 countryCode）；跨语言国名不可比，差异判定只看 code */
  code?: string;
}

/** ip.net.coffee 风险画像原始数据（undefined = 该源未返回，画像不可用） */
export interface IpRiskProfile {
  /** 信任分 0-100，越高越可信 */
  trustScore?: number;
  /** 滥用等级（safe / ...），源缺失时 undefined */
  abuserLevel?: string;
  /** 威胁情报标签（已归一为文本） */
  threats: string[];
  /** 10 项类型 flag；false = 源明确未命中 */
  flags: {
    bogon: boolean;
    datacenter: boolean;
    residential: boolean;
    vpn: boolean;
    proxy: boolean;
    tor: boolean;
    crawler: boolean;
    abuser: boolean;
    mobile: boolean;
    publicService: boolean;
  };
  companyType?: string;
  countryCode?: string;
  registeredCountryCode?: string;
}

export interface IpInfo {
  ip: string;
  source: DataSource | "mixed";
  /** antping 原始归属串：省/市/区/运营商 */
  address?: string;
  country?: string;
  prov?: string;
  city?: string;
  district?: string;
  isp?: string;
  asn?: string;
  asnOwner?: string;
  lat?: number;
  lng?: number;
  /** Scamalytics 0-100，越高风险越大 */
  riskScore?: string;
  /** ipwho.is 兜底源可用：所在洲、旗帜 emoji、IANA 时区 */
  continent?: string;
  flag?: string;
  timezone?: string;
  /** ipwho.is 兜底源补充：首都、国际区号、相邻国家代码 */
  capital?: string;
  callingCode?: string;
  borders?: string[];
  /** ip.net.coffee 风险画像；undefined = 该源未返回（降级时明示不可用，不凑分） */
  risk?: IpRiskProfile;
  /** ip.net.coffee 响应中的国家代码（小写），供多源对照判定 */
  countryCode?: string;
  /** 多源归属对照（主源合并时记录各源的国家标注） */
  sources?: IpSource[];
  security: SecurityEntry[];
  /** 降级、兜底或精度说明 */
  notes: string[];
  /** 本次查询各数据源的健康追踪（状态 / 耗时 / 原因） */
  traces?: SourceTrace[];
}

/** RDAP 注册信息 + RIPEstat BGP 起源（独立增强查询，失败时整体为 null） */
export interface RegistryInfo {
  /** RIR 名称：ARIN / APNIC / RIPE NCC / AFRINIC / LACNIC */
  rir: string;
  handle?: string;
  name?: string;
  /** 网段起止，如 8.8.8.0 – 8.8.8.255 */
  range?: string;
  /** RDAP status，如 active */
  status?: string;
  abuseEmail?: string;
  originAsns?: { asn: number; holder: string }[];
}
