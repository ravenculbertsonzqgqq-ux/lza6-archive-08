# 纯真 IP 库（qqwry.dat）使用说明

离线兜底数据源：在线数据源全部失败时，用 `public/qqwry.dat` 在本机浏览器内完成归属地查询。库文件随站点同源加载，查询过程不向第三方发送目标 IP。

## 数据来源

- 仓库：[metowolf/qqwry.dat](https://github.com/metowolf/qqwry.dat)（从纯真官方 czdb 社区版每周转换）
- 发布方式：GitHub Releases，tag 为日期（如 `20261125`），资产 `qqwry.dat` 更新于每周二
- 当前版本：`20261125`，27,579,273 字节，1,593,681 条 IP 段记录

注意：GitHub release 资产下载地址（`release-assets.githubusercontent.com`）**不返回 CORS 头**，浏览器无法跨域网关拉取；jsDelivr 的 gh 通道只索引 git 树内文件且限制单文件 ≤20MB。因此数据文件必须随站点同源分发（`public/qqwry.dat`），由 Vite 构建复制进 `dist/`，部署时随 GitHub Pages 一起上线。

## 更新数据（约每月一次即可）

```bash
# 查询最新 tag 并下载（PowerShell）
$tag = "20261125"  # 替换为 https://github.com/metowolf/qqwry.dat/releases 最新 tag
Invoke-WebRequest -Uri "https://github.com/metowolf/qqwry.dat/releases/download/$tag/qqwry.dat" `
  -OutFile "public/qqwry.dat" -TimeoutSec 240
```

版本落后不影响正确性，只是新分配 IP 段会归到上一段。当前文件较大（27.5MB），首次部署后浏览器按 HTTP 缓存策略复用，仅在离线兜底触发时加载。

## 二进制格式（metowolf 打包版）

经典纯真 dat 布局的变体：文件头 → 记录区 → 索引区。

```
[0..3]  第一条索引的绝对偏移 (uint32 LE)
[4..7]  最后一条索引的绝对偏移 (uint32 LE)
记录区（8 起）：
  每条记录 = 4B endIP (uint32 LE) + 记录体
  记录体首字节：
    0x01 → 后跟 3B 偏移，跳转到另一条记录体（去重压缩）
    0x02 → 后跟 3B 国家字符串指针，随后：0x02+3B 地区指针，或地区字面量
    其他 → GBK 国家字符串；结束符 \0 后为地区（0x02 指针或字面量）
索引区（每条 7 字节）：
  4B startIP (uint32 LE) + 3B 记录偏移（指向该记录 endIP 的起始位置）
```

与经典纯真 dat 的差异：每条记录前多了 4 字节 `endIP` 字段，索引偏移指向 endIP 而非字符串区。解析器按此布局实现，国家/地区字符串为 **GBK 编码**，浏览器用 `TextDecoder("gbk")` 解码（Chrome / Edge / Firefox / Safari 均支持）。

## 查询算法

1. 输入 IPv4 转为 uint32；
2. 二分索引找到最后一个 `startIP <= ip` 的条目；
3. 读该记录 `endIP` 校验 `ip <= endIP`，否则视为未收录；
4. 解析记录体（0x01 递归跳转、0x02 双指针、GBK 字符串），得国家与地区。

国家字段以 `–`（en dash）分段：`中国–福建–泉州` / `美国–加利福尼亚州–圣克拉拉–山景城`，首段为国家、次段省州、第三段城市。记录未收录时返回 `null`（不会猜测）。

## 限制

- 仅 IPv4；IPv6 查询直接跳过离线兜底。
- 无经纬度、无风险评分，命中后地图不定位、安全矩阵为空，结果中标注明示。
- 数据为国内库，海外 IP 只有国家/州/城市级粗粒度。
