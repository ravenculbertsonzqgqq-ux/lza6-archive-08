"""OpenAI 兼容网关 + 原生接口 + demo 页。

路由：
  POST /v1/chat/completions   OpenAI 兼容（支持 stream=true/false）
  GET  /v1/models
  POST /v2/chat               原生对话（直接给 prompt / system）
  GET  /healthz               健康检查（含号池状态）
  GET  /admin/pool            号池状态
  POST /admin/pool/add        手动补号
  GET  /                      demo 页
"""
from __future__ import annotations

import asyncio
import json
import os
import time
import uuid
from contextlib import asynccontextmanager
from typing import Any, AsyncIterator

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.responses import HTMLResponse, JSONResponse, StreamingResponse
from pydantic import BaseModel, Field

from . import config, pool as pool_mod, upstream

MODEL_NAME = "gtchat-standard"
WEB_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "web")


# --------------------------------------------------------------------------- #
# 生命周期
# --------------------------------------------------------------------------- #
@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        await pool_mod.pool.ensure_min()
    except Exception:
        pass  # 号池初始化失败不阻断启动，首个请求会再试
    yield


app = FastAPI(title="Chat AI (com.chat.gtp) 2API", version="1.0.0", lifespan=lifespan)


# --------------------------------------------------------------------------- #
# 鉴权
# --------------------------------------------------------------------------- #
async def require_key(authorization: str | None = Header(default=None)) -> None:
    if not config.GATEWAY_KEY:
        return
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(401, "missing bearer token")
    if authorization[7:].strip() != config.GATEWAY_KEY:
        raise HTTPException(403, "invalid gateway key")


# --------------------------------------------------------------------------- #
# 请求模型
# --------------------------------------------------------------------------- #
class ChatMessage(BaseModel):
    role: str
    content: Any = None


class ChatCompletionRequest(BaseModel):
    model: str = MODEL_NAME
    messages: list[ChatMessage]
    stream: bool = False
    temperature: float | None = None
    max_tokens: int | None = None
    user: str | None = None


class NativeChatRequest(BaseModel):
    prompt: str
    system: str | None = None
    stream: bool = True


# --------------------------------------------------------------------------- #
# 消息 → 上游 prompt
# --------------------------------------------------------------------------- #
def _text_of(content: Any) -> str:
    """OpenAI content 可以是 str 或 [{"type":"text","text":"..."}] 片段数组。"""
    if content is None:
        return ""
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts = []
        for part in content:
            if isinstance(part, dict) and part.get("type") == "text":
                parts.append(str(part.get("text", "")))
            elif isinstance(part, str):
                parts.append(part)
        return "\n".join(parts)
    return str(content)


DEFAULT_SYSTEM = "You are a helpful assistant."


def split_messages(messages: list[ChatMessage]) -> tuple[str, str]:
    """拆成 (system_prompt_prefix, 单条 prompt 文本)。

    上游没有多轮上下文（每次只收一个 prompt），因此这里把整段对话压平成文本，
    system 消息则落到 chatbot 的 prompt_prefix 上。
    """
    system_parts: list[str] = []
    turns: list[str] = []
    for m in messages:
        text = _text_of(m.content).strip()
        if not text:
            continue
        role = (m.role or "user").lower()
        if role in ("system", "developer"):
            system_parts.append(text)
        elif role == "assistant":
            turns.append(f"Assistant: {text}")
        else:
            turns.append(f"User: {text}")

    system_prompt = "\n\n".join(system_parts).strip() or DEFAULT_SYSTEM
    if len(turns) == 1 and turns[0].startswith("User: "):
        prompt = turns[0][6:]  # 单轮直接发原文，避免污染上游
    else:
        prompt = "\n".join(turns) + "\nAssistant:"
    return system_prompt, prompt


def estimate_tokens(text: str) -> int:
    """上游不返回 usage，按字符数粗估（中文约 1 字 1 token，英文约 4 字符 1 token）。"""
    if not text:
        return 0
    ascii_chars = sum(1 for ch in text if ord(ch) < 128)
    wide_chars = len(text) - ascii_chars
    return max(1, int(ascii_chars / 4 + wide_chars))


# --------------------------------------------------------------------------- #
# 上游调用（带换号重试）
# --------------------------------------------------------------------------- #
async def _open_stream(prompt: str, system_prompt: str) -> AsyncIterator[str]:
    """拿号 + 建/复用 bot + 流式拉取。

    上游实测缺陷与本层的补偿策略：
    - 偶发只回 `[DONE]` 的空响应（约 5%）→ 未吐内容前换号重试。
    - 单账号 10 req/60s 配额，超了回 429 → 本地预限流 + 429 后换号，号不弃。
    - 连接抖动 / 5xx → 退避重试。
    - 401/403 → 号失效，移出号池再试。
    """
    last_exc: Exception | None = None
    for attempt in range(config.UPSTREAM_RETRIES + 1):
        try:
            acc = await pool_mod.pool.acquire(config.RATE_MAX_WAIT)
        except pool_mod.NoCapacity:
            raise
        ok = False
        emitted = False
        try:
            bot_id = await pool_mod.pool.bot_for(acc, system_prompt)
            async for delta, _hist in upstream.stream_completion(
                acc.token, bot_id, prompt, guard=pool_mod.pool.guard
            ):
                if delta:
                    emitted = True
                    yield delta
            if not emitted:
                last_exc = upstream.UpstreamTransient("empty upstream response")
                if attempt < config.UPSTREAM_RETRIES:
                    await asyncio.sleep(0.3 * (attempt + 1))
                    continue
                raise last_exc
            ok = True
            return
        except upstream.UpstreamRateLimited as exc:
            # 配额耗尽：窗口信息已在 guard 里校准过，换号继续；号本身是好的
            last_exc = exc
            ok = True
            if attempt == config.UPSTREAM_RETRIES:
                raise
        except upstream.UpstreamError as exc:
            last_exc = exc
            if exc.status in (401, 403):
                await pool_mod.pool.drop(acc)  # 号废了，直接弃
                ok = True
            else:
                raise
        except upstream.UpstreamTransient as exc:
            last_exc = exc
            if attempt == config.UPSTREAM_RETRIES:
                raise
            await asyncio.sleep(0.4 * (attempt + 1))
        finally:
            await pool_mod.pool.release(acc, ok)
    if last_exc:
        raise last_exc


async def _collect(prompt: str, system_prompt: str) -> str:
    chunks = []
    async for d in _open_stream(prompt, system_prompt):
        chunks.append(d)
    return "".join(chunks)


# --------------------------------------------------------------------------- #
# OpenAI 兼容
# --------------------------------------------------------------------------- #
def _completion_id() -> str:
    return "chatcmpl-" + uuid.uuid4().hex[:24]


def _sse(obj: dict) -> str:
    return "data: " + json.dumps(obj, ensure_ascii=False) + "\n\n"


@app.post("/v1/chat/completions", dependencies=[Depends(require_key)])
async def chat_completions(req: ChatCompletionRequest, request: Request):
    if not req.messages:
        raise HTTPException(400, "messages must not be empty")
    system_prompt, prompt = split_messages(req.messages)
    created = int(time.time())
    cid = _completion_id()

    if not req.stream:
        try:
            text = await _collect(prompt, system_prompt)
        except pool_mod.NoCapacity as exc:
            raise HTTPException(
                429,
                f"号池配额耗尽，请 {int(exc.retry_after)}s 后重试",
                headers={"Retry-After": str(int(exc.retry_after))},
            ) from exc
        except upstream.UpstreamRateLimited as exc:
            raise HTTPException(
                429, "upstream rate limited", headers={"Retry-After": str(int(exc.retry_after))}
            ) from exc
        except upstream.UpstreamError as exc:
            raise HTTPException(502, f"upstream rejected: {exc.status}") from exc
        except upstream.UpstreamTransient as exc:
            raise HTTPException(504, f"upstream unavailable: {exc}") from exc
        pt, ct = estimate_tokens(system_prompt + prompt), estimate_tokens(text)
        return JSONResponse(
            {
                "id": cid,
                "object": "chat.completion",
                "created": created,
                "model": req.model or MODEL_NAME,
                "choices": [
                    {
                        "index": 0,
                        "message": {"role": "assistant", "content": text},
                        "finish_reason": "stop",
                    }
                ],
                "usage": {"prompt_tokens": pt, "completion_tokens": ct, "total_tokens": pt + ct},
            }
        )

    # 流式：先把第一块取出来，这样配额耗尽/上游拒绝还能回真正的 429，而不是 200 + 流内报错
    agen = _open_stream(prompt, system_prompt)
    first: str | None = None
    try:
        first = await agen.__anext__()
    except StopAsyncIteration:
        pass
    except pool_mod.NoCapacity as exc:
        await agen.aclose()
        raise HTTPException(
            429,
            f"号池配额耗尽，请 {int(exc.retry_after)}s 后重试",
            headers={"Retry-After": str(int(exc.retry_after))},
        ) from exc
    except upstream.UpstreamRateLimited as exc:
        await agen.aclose()
        raise HTTPException(
            429, "upstream rate limited", headers={"Retry-After": str(int(exc.retry_after))}
        ) from exc
    except upstream.UpstreamError as exc:
        await agen.aclose()
        raise HTTPException(502, f"upstream rejected: {exc.status}") from exc

    async def gen() -> AsyncIterator[str]:
        yield _sse(
            {
                "id": cid,
                "object": "chat.completion.chunk",
                "created": created,
                "model": req.model or MODEL_NAME,
                "choices": [{"index": 0, "delta": {"role": "assistant"}, "finish_reason": None}],
            }
        )
        finished = False
        try:
            if first:
                yield _sse(
                    {
                        "id": cid,
                        "object": "chat.completion.chunk",
                        "created": created,
                        "model": req.model or MODEL_NAME,
                        "choices": [{"index": 0, "delta": {"content": first}, "finish_reason": None}],
                    }
                )
            async for delta in agen:
                yield _sse(
                    {
                        "id": cid,
                        "object": "chat.completion.chunk",
                        "created": created,
                        "model": req.model or MODEL_NAME,
                        "choices": [{"index": 0, "delta": {"content": delta}, "finish_reason": None}],
                    }
                )
            finished = True
        except Exception as exc:  # 流已开始，只能把错误塞进流里
            yield _sse({"error": {"message": f"upstream error: {exc}", "type": "upstream_error"}})
        finally:
            await agen.aclose()
            if finished:
                yield _sse(
                    {
                        "id": cid,
                        "object": "chat.completion.chunk",
                        "created": created,
                        "model": req.model or MODEL_NAME,
                        "choices": [{"index": 0, "delta": {}, "finish_reason": "stop"}],
                    }
                )
            yield "data: [DONE]\n\n"

    return StreamingResponse(gen(), media_type="text/event-stream", headers={"Cache-Control": "no-cache"})


@app.get("/v1/models", dependencies=[Depends(require_key)])
async def list_models():
    return {
        "object": "list",
        "data": [
            {
                "id": MODEL_NAME,
                "object": "model",
                "created": 1700000000,
                "owned_by": "dataplazma",
            }
        ],
    }


# --------------------------------------------------------------------------- #
# 原生接口
# --------------------------------------------------------------------------- #
@app.post("/v2/chat", dependencies=[Depends(require_key)])
async def native_chat(req: NativeChatRequest):
    system_prompt = (req.system or "").strip() or DEFAULT_SYSTEM
    if not req.stream:
        try:
            text = await _collect(req.prompt, system_prompt)
        except (pool_mod.NoCapacity, upstream.UpstreamRateLimited) as exc:
            raise HTTPException(
                429, "rate limited", headers={"Retry-After": str(int(getattr(exc, "retry_after", 60)))}
            ) from exc
        except upstream.UpstreamError as exc:
            raise HTTPException(502, f"upstream rejected: {exc.status}") from exc
        except upstream.UpstreamTransient as exc:
            raise HTTPException(504, f"upstream unavailable: {exc}") from exc
        return {"text": text}

    async def gen() -> AsyncIterator[str]:
        try:
            async for delta in _open_stream(req.prompt, system_prompt):
                yield delta
        except pool_mod.NoCapacity as exc:
            yield f"\n[gateway: rate limited, retry in {int(exc.retry_after)}s]"
        except Exception as exc:
            yield f"\n[gateway error: {exc}]"

    return StreamingResponse(gen(), media_type="text/plain; charset=utf-8")


# --------------------------------------------------------------------------- #
# 运维
# --------------------------------------------------------------------------- #
@app.get("/healthz")
async def healthz():
    st = pool_mod.pool.stats()
    return {"ok": st["accounts"] > 0, "upstream": config.UPSTREAM_BASE, **st}


@app.get("/admin/pool", dependencies=[Depends(require_key)])
async def pool_status():
    return pool_mod.pool.stats()


@app.post("/admin/pool/add", dependencies=[Depends(require_key)])
async def pool_add():
    try:
        acc = await pool_mod.pool.add_account()
    except Exception as exc:
        raise HTTPException(400, str(exc)) from exc
    return {"added": acc.id, "email": acc.email, "pool_size": pool_mod.pool.size}


# --------------------------------------------------------------------------- #
# demo 页
# --------------------------------------------------------------------------- #
@app.get("/", response_class=HTMLResponse)
async def index():
    path = os.path.join(WEB_DIR, "index.html")
    try:
        return HTMLResponse(open(path, encoding="utf-8").read())
    except OSError:
        return HTMLResponse("<h1>demo page missing</h1>", status_code=500)
