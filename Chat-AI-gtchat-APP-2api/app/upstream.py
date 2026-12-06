"""Chat AI (com.chat.gtp) 上游协议客户端。

协议要点（全部为实测结论，证据见 docs/ANALYSIS.md）：

1. 鉴权：所有 /api/v3/* 需要 `Authorization: Bearer <HS256 JWT>`。
2. 发号：`POST /api/v3/auth/google-auth`（form-urlencoded）
   服务端**不校验 Google ID token**，只信任客户端自报的 `google_identifier`，
   并且直接下发 `is_confirmed: true` 的 access_token —— 邮箱验证环节可完全跳过。
   这是整个链路唯一的免人工环节，也是本网关的号池来源。
3. 会话容器：上游没有"模型"概念，只有一个 chatbot 容器，
   `prompt_prefix` 就是 system prompt，模型由服务端固定分配。
4. 对话：`POST /api/v3/completions-stream?is_subscribed=0`（JSON）
   返回 `text/event-stream`，但**不是标准 SSE**：没有 `data:` 前缀，
   是裸文本增量流，以 `[DONE]` 结束，尾部再跟一段 `[HISTORY_ID:<id>]`。
"""
from __future__ import annotations

import codecs
import json
import random
import string
import time
from typing import AsyncIterator

import httpx

from . import config


class UpstreamError(RuntimeError):
    """上游返回了不可恢复的业务错误（401/403/4xx）。"""

    def __init__(self, status: int, body: str):
        super().__init__(f"upstream {status}: {body[:200]}")
        self.status = status
        self.body = body


class UpstreamTransient(RuntimeError):
    """上游 5xx / 连接异常 / 超时，可重试。"""


class UpstreamRateLimited(UpstreamError):
    """上游 429：单账号请求配额耗尽（实测 10 req / 60s）。换号可解，不需要弃号。"""

    def __init__(self, retry_after: float, body: str):
        super().__init__(429, body)
        self.retry_after = retry_after


def _parse_retry_after(headers: httpx.Headers, default: float = 60.0) -> float:
    for name in ("retry-after", "ratelimit-reset"):
        raw = headers.get(name)
        if not raw:
            continue
        try:
            return max(1.0, float(str(raw).strip()))
        except ValueError:
            continue
    return default


def _client() -> httpx.AsyncClient:
    return httpx.AsyncClient(
        base_url=config.UPSTREAM_BASE,
        timeout=httpx.Timeout(
            connect=config.UPSTREAM_CONNECT_TIMEOUT,
            read=config.UPSTREAM_READ_TIMEOUT,
            write=config.UPSTREAM_READ_TIMEOUT,
            pool=config.UPSTREAM_CONNECT_TIMEOUT,
        ),
        headers={"User-Agent": config.UPSTREAM_UA, "Accept": "application/json"},
        follow_redirects=False,
    )


def random_identity() -> tuple[str, str, str]:
    """生成一套可注册身份：邮箱 / 密码 / 伪造的 Google ID。"""
    suffix = "".join(random.choices(string.ascii_lowercase + string.digits, k=10))
    email = f"{suffix}@example.invalid"  # 上游不校验邮箱可达性，只要格式合法
    password = "".join(random.choices(string.ascii_letters + string.digits, k=12)) + "!aA9"
    google_id = "1" + "".join(random.choices(string.digits, k=20))
    return email, password, google_id


async def create_account(guard=None) -> dict:
    """走 google-auth 免验证路径创建一个新账号，返回含 access_token 的 UserData。"""
    email, password, google_id = random_identity()
    payload = {
        "first_name": "gateway",
        "last_name": "pool",
        "email": email,
        "google_identifier": google_id,
    }
    async with _client() as c:
        r = await c.post("/api/v3/auth/google-auth", data=payload)
    if guard is not None:
        guard.sync(r.headers)
    if r.status_code != 200:
        raise UpstreamError(r.status_code, r.text)
    data = r.json()
    if not data.get("access_token"):
        raise UpstreamError(200, f"no access_token in {r.text[:200]}")
    return {
        "id": data["id"],
        "email": email,
        "password": password,
        "google_identifier": google_id,
        "access_token": data["access_token"],
        "is_confirmed": data.get("is_confirmed", False),
        "created_at": int(time.time()),
    }


async def create_chatbot(token: str, name: str, prompt_prefix: str, guard=None) -> int:
    """创建一个 chatbot 容器（= 一个 system prompt 槽位），返回 chatbot_id。"""
    body = {
        "name": name[:40] or "gateway",
        "prompt_prefix": prompt_prefix,
        "actor_id": config.DEFAULT_ACTOR_ID,
    }
    async with _client() as c:
        r = await c.post(
            "/api/v3/chat/chatbots",
            content=json.dumps(body),
            headers={"Content-Type": "application/json", "Authorization": f"Bearer {token}"},
        )
    if guard is not None:
        guard.sync(r.headers)
    if r.status_code in (401, 403):
        raise UpstreamError(r.status_code, r.text)
    if r.status_code == 429:
        raise UpstreamRateLimited(_parse_retry_after(r.headers), r.text)
    if r.status_code >= 500:
        raise UpstreamTransient(f"{r.status_code}: {r.text[:120]}")
    if r.status_code not in (200, 201):
        raise UpstreamError(r.status_code, r.text)
    data = r.json()
    bot_id = data.get("id")
    if not bot_id:
        raise UpstreamError(r.status_code, f"no id in {r.text[:200]}")
    return int(bot_id)


async def list_chatbots(token: str) -> list[dict]:
    async with _client() as c:
        r = await c.get(
            "/api/v3/chat/chatbots",
            headers={"Authorization": f"Bearer {token}"},
        )
    if r.status_code != 200:
        raise UpstreamError(r.status_code, r.text)
    data = r.json()
    return data.get("items") or []


async def chat_history(token: str, chatbot_id: int) -> list[dict]:
    async with _client() as c:
        r = await c.get(
            f"/api/v3/chat/chatbots/{chatbot_id}/history",
            headers={"Authorization": f"Bearer {token}"},
        )
    if r.status_code != 200:
        raise UpstreamError(r.status_code, r.text)
    return r.json().get("items") or []


_DONE = "[DONE]"
_HIST = "[HISTORY_ID:"


def _extract(body: str) -> tuple[str, int | None]:
    """从裸文本流里剥出正文和 HISTORY_ID。

    上游实际报文形如：
        'ok[DONE] \\n\\n[HISTORY_ID:17022898] \\n\\n'
    `[DONE]` 之后还会跟一段空白，必须一起清掉，否则会把尾部换行透给客户端。
    """
    hist = None
    text = body
    pos = text.find(_HIST)
    if pos != -1:
        num = text[pos + len(_HIST):].split("]", 1)[0].strip()
        if num.isdigit():
            hist = int(num)
        text = text[:pos]
    pos = text.find(_DONE)
    if pos != -1:
        text = text[:pos]
    return text.rstrip(), hist


async def stream_completion(
    token: str,
    chatbot_id: int,
    prompt: str,
    is_subscribed: int = 0,
    guard=None,
) -> AsyncIterator[tuple[str, int | None]]:
    """流式对话。逐块 yield (delta_text, None)，最后 yield ("", history_id) 或不 yield。

    上游是裸文本流（非标准 SSE），因此这里直接按字节增量转发。
    """
    url = f"/api/{config.STREAM_VERSION}/completions-stream"
    body = json.dumps({"chatbot_id": chatbot_id, "prompt": prompt})
    headers = {
        "Content-Type": "application/json",
        "Accept": "text/event-stream",
        "Authorization": f"Bearer {token}",
    }
    history_id: int | None = None
    async with _client() as c:
        try:
            async with c.stream(
                "POST", url, params={"is_subscribed": is_subscribed}, content=body, headers=headers
            ) as r:
                if guard is not None:
                    guard.sync(r.headers)
                if r.status_code in (401, 403):
                    await r.aread()
                    raise UpstreamError(r.status_code, r.text)
                if r.status_code == 429:
                    await r.aread()
                    raise UpstreamRateLimited(_parse_retry_after(r.headers), r.text)
                if r.status_code >= 500:
                    await r.aread()
                    raise UpstreamTransient(f"{r.status_code}: {r.text[:120]}")
                if r.status_code != 200:
                    await r.aread()
                    raise UpstreamError(r.status_code, r.text)

                # 增量解码：不能对每个 chunk 单独 decode，否则多字节字符会被切断成替换符
                decoder = codecs.getincrementaldecoder("utf-8")("replace")
                buffer = ""

                def take() -> str:
                    """吐掉安全前缀；尾部可能包含 [DONE]/[HISTORY_ID 的半截，先扣住。"""
                    nonlocal buffer
                    if "[DONE]" in buffer or _HIST in buffer:
                        return ""
                    keep = 16
                    if len(buffer) <= keep:
                        return ""
                    out = buffer[:-keep]
                    buffer = buffer[-keep:]
                    return out

                async for raw in r.aiter_bytes():
                    buffer += decoder.decode(raw)
                    if "[DONE]" in buffer:
                        text, history_id = _extract(buffer)
                        if text:
                            yield text, None
                        buffer = ""
                        break
                    chunk = take()
                    if chunk:
                        yield chunk, None
                buffer += decoder.decode(b"", True)
                if buffer:
                    text, hid = _extract(buffer)
                    if hid is not None:
                        history_id = hid
                    if text:
                        yield text, None
        except httpx.TimeoutException as exc:
            raise UpstreamTransient(f"timeout: {exc}") from exc
        except httpx.HTTPError as exc:
            raise UpstreamTransient(f"transport: {exc}") from exc
    if history_id is not None:
        yield "", history_id
