"""运行期配置。全部走环境变量，禁止硬编码账号/密钥。"""
from __future__ import annotations

import os


def _int(name: str, default: int) -> int:
    try:
        return int(os.environ.get(name, "") or default)
    except ValueError:
        return default


# ---- 上游协议常量（逆向自 com.chat.gtp v2.9.9，见 docs/ANALYSIS.md）----
UPSTREAM_BASE = os.environ.get("GTCHAT_BASE", "https://ai.dataplazma.com").rstrip("/")
UPSTREAM_UA = os.environ.get("GTCHAT_UA", "okhttp/4.12.0")

# 实测唯一存活版本：v2 已下线（401），v3 可用
STREAM_VERSION = os.environ.get("GTCHAT_STREAM_VERSION", "v3")

# 上游请求超时（秒）。App 侧 Retrofit 是 120s，这里取同量级。
UPSTREAM_CONNECT_TIMEOUT = _int("GTCHAT_CONNECT_TIMEOUT", 15)
UPSTREAM_READ_TIMEOUT = _int("GTCHAT_READ_TIMEOUT", 120)

# ---- 网关自身 ----
HOST = os.environ.get("GATEWAY_HOST", "127.0.0.1")
PORT = _int("GATEWAY_PORT", 8907)

# 网关对外鉴权（可选）。设置后 /v1/* 需带 Authorization: Bearer <key>
GATEWAY_KEY = os.environ.get("GATEWAY_KEY", "").strip()

# 号池：登录态 token 的持久化文件。不存在则自动初始化。
POOL_FILE = os.environ.get("POOL_FILE", os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "pool.json"))

# 号池自动补号上限（防止无限造号）
POOL_MIN_ACCOUNTS = _int("POOL_MIN_ACCOUNTS", 1)
POOL_MAX_ACCOUNTS = _int("POOL_MAX_ACCOUNTS", 8)

# 建 bot 时使用的 actor_id（上游要求必填，378 = 默认 Selena actor，实测可用）
DEFAULT_ACTOR_ID = _int("GTCHAT_ACTOR_ID", 378)

# 上游偶发 5xx / 连接抖动时的重试次数（不重试业务 4xx）
UPSTREAM_RETRIES = _int("GTCHAT_RETRIES", 2)

# 配额耗尽时，网关最多替客户端等这么久（秒）；超过就直接回 429 + Retry-After
RATE_MAX_WAIT = _int("RATE_MAX_WAIT", 20)
