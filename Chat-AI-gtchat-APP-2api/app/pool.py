"""号池：全局配额哨兵 + 账号轮换 + 失效补号。

关键实测结论（决定了这里的架构）：

* 上游限流是 **按出口 IP 的全局滑动窗口**，不是按账号：
  `RateLimit-Limit: 10`，同时 200 响应也带 `RateLimit-Remaining` / `RateLimit-Reset`。
  证据：两个不同 token 在同一出口 IP 上交替并发 16 次，只成功 8 次（配额 10 减去
  2 次建 bot 的开销）——即多开号在同一 IP 下**不会扩容**。
* 因此号池的价值是 **故障隔离**（401/5xx 换号）而不是堆额度；
  真实吞吐天花板由出口 IP 数量决定，要超过 10 RPM 必须多出口（代理池），
  这属于部署层能力，本网关留了 `RateGuard` 这个唯一闸门去做多出口扩展。
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import os
import time

from . import config, upstream

# 上游默认配额（首次响应前用这个值兜底，之后以服务端 header 为准）
RATE_LIMIT = 10
RATE_WINDOW_SEC = 60.0


class NoCapacity(RuntimeError):
    """当前窗口配额已耗尽。"""

    def __init__(self, retry_after: float):
        super().__init__(f"rate window exhausted, retry in {retry_after:.0f}s")
        self.retry_after = retry_after


class RateGuard:
    """全局（按出口 IP）滑动窗口哨兵。

    每次上游响应都会用服务端的 `RateLimit-*` 头做一次校准，
    避免本地估算漂移导致的意外 429。
    """

    def __init__(self) -> None:
        self.limit = RATE_LIMIT
        self.remaining = RATE_LIMIT
        self.reset_at = 0.0

    def _roll(self, now: float) -> None:
        if now >= self.reset_at:
            self.remaining = self.limit
            self.reset_at = now + RATE_WINDOW_SEC

    def try_take(self, now: float) -> bool:
        self._roll(now)
        if self.remaining <= 0:
            return False
        self.remaining -= 1
        return True

    def wait_time(self, now: float) -> float:
        self._roll(now)
        if self.remaining > 0:
            return 0.0
        return max(0.0, self.reset_at - now)

    def sync(self, headers) -> None:
        """用上游响应头校准（200 和 429 都带）。"""
        try:
            limit = headers.get("ratelimit-limit")
            remaining = headers.get("ratelimit-remaining")
            reset = headers.get("ratelimit-reset")
            retry_after = headers.get("retry-after")
        except Exception:  # noqa: BLE001 - 非 httpx.Headers 时直接放弃校准
            return
        now = time.monotonic()
        if limit and str(limit).strip().isdigit():
            self.limit = max(1, int(limit))
        if remaining and str(remaining).strip().isdigit():
            self.remaining = int(remaining)
        elif retry_after and str(retry_after).strip().isdigit() and int(retry_after) > 0:
            # 429 不一定带 remaining，用 Retry-After 反推"窗口内没额度了"
            self.remaining = 0
        reset_sec = None
        for candidate in (reset, retry_after):
            if candidate and str(candidate).strip().isdigit():
                reset_sec = int(candidate)
                break
        if reset_sec is not None:
            self.reset_at = now + max(1, reset_sec)
        elif now >= self.reset_at:
            self.reset_at = now + RATE_WINDOW_SEC

    def stats(self) -> dict:
        now = time.monotonic()
        self._roll(now)
        return {
            "rate_limit": self.limit,
            "rate_remaining": self.remaining,
            "rate_reset_in": round(max(0.0, self.reset_at - now), 1),
        }


class Account:
    __slots__ = ("id", "email", "token", "is_confirmed", "created_at", "inflight", "failures")

    def __init__(self, rec: dict):
        self.id = rec["id"]
        self.email = rec["email"]
        self.token = rec["access_token"]
        self.is_confirmed = rec.get("is_confirmed", False)
        self.created_at = rec.get("created_at", int(time.time()))
        self.inflight = 0
        self.failures = 0

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "email": self.email,
            "access_token": self.token,
            "is_confirmed": self.is_confirmed,
            "created_at": self.created_at,
        }


def _sys_key(prompt_prefix: str) -> str:
    return hashlib.sha1(prompt_prefix.encode("utf-8")).hexdigest()[:16]


class Pool:
    def __init__(self, path: str = config.POOL_FILE):
        self.path = path
        self._accounts: list[Account] = []
        self._cursor = 0
        self._lock = asyncio.Lock()
        self._bots: dict[tuple[int, str], int] = {}
        self.guard = RateGuard()
        self._load()

    # ---------- 持久化 ----------
    def _load(self) -> None:
        if not os.path.exists(self.path):
            return
        try:
            raw = json.loads(open(self.path, encoding="utf-8").read())
        except (OSError, ValueError):
            return
        self._accounts = [Account(a) for a in raw.get("accounts", [])]
        self._bots = {
            (int(k.split("|")[0]), k.split("|")[1]): v for k, v in raw.get("bots", {}).items()
        }

    def _save(self) -> None:
        os.makedirs(os.path.dirname(self.path), exist_ok=True)
        payload = {
            "accounts": [a.to_dict() for a in self._accounts],
            "bots": {f"{aid}|{sk}": bid for (aid, sk), bid in self._bots.items()},
        }
        tmp = self.path + ".tmp"
        with open(tmp, "w", encoding="utf-8") as fh:
            fh.write(json.dumps(payload, ensure_ascii=False, indent=2))
        os.replace(tmp, self.path)

    # ---------- 状态 ----------
    @property
    def size(self) -> int:
        return len(self._accounts)

    def stats(self) -> dict:
        return {
            "accounts": len(self._accounts),
            "bots": len(self._bots),
            "inflight": sum(a.inflight for a in self._accounts),
            **self.guard.stats(),
        }

    # ---------- 账号 ----------
    async def ensure_min(self) -> None:
        target = max(config.POOL_MIN_ACCOUNTS, self.size)
        while self.size < target:
            try:
                rec = await upstream.create_account(self.guard)
            except Exception:
                break
            async with self._lock:
                self._accounts.append(Account(rec))
                self._save()

    async def add_account(self) -> Account:
        async with self._lock:
            if len(self._accounts) >= config.POOL_MAX_ACCOUNTS:
                raise RuntimeError(f"号池已达上限 {config.POOL_MAX_ACCOUNTS}")
        rec = await upstream.create_account(self.guard)
        acc = Account(rec)
        async with self._lock:
            self._accounts.append(acc)
            self._save()
        return acc

    async def acquire(self, max_wait: float = 20.0) -> Account:
        """取号。先过全局配额闸门，再轮询挑一个号（故障隔离用）。"""
        if not self._accounts:
            await self.ensure_min()
        deadline = time.monotonic() + max_wait
        while True:
            async with self._lock:
                now = time.monotonic()
                if self.guard.try_take(now):
                    if not self._accounts:
                        raise NoCapacity(RATE_WINDOW_SEC)
                    acc = self._accounts[self._cursor % len(self._accounts)]
                    self._cursor += 1
                    acc.inflight += 1
                    return acc
                wait = self.guard.wait_time(now)
            if time.monotonic() + wait > deadline:
                raise NoCapacity(wait)
            await asyncio.sleep(min(wait, 2.0) + 0.05)

    async def release(self, acc: Account, ok: bool) -> None:
        async with self._lock:
            acc.inflight = max(0, acc.inflight - 1)
            if ok:
                acc.failures = 0
                return
            acc.failures += 1
            if acc.failures >= 3:
                self._drop_locked(acc)

    def _drop_locked(self, acc: Account) -> None:
        self._accounts = [a for a in self._accounts if a.id != acc.id]
        self._bots = {k: v for k, v in self._bots.items() if k[0] != acc.id}
        self._save()

    async def drop(self, acc: Account) -> None:
        async with self._lock:
            self._drop_locked(acc)

    # ---------- chatbot 槽位 ----------
    async def bot_for(self, acc: Account, prompt_prefix: str) -> int:
        """为 (账号, system prompt) 拿一个 chatbot_id，不存在则创建并复用。"""
        key = (acc.id, _sys_key(prompt_prefix))
        async with self._lock:
            if key in self._bots:
                return self._bots[key]
        bot_id = await upstream.create_chatbot(
            acc.token, "gw-" + _sys_key(prompt_prefix)[:8], prompt_prefix, self.guard
        )
        async with self._lock:
            self._bots[key] = bot_id
            self._save()
        return bot_id


pool = Pool()
