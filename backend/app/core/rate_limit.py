"""Small in-memory sliding-window rate limiter.

Good enough for a single Render instance. If the API ever runs on several
instances, move this to Redis so the limits are shared.
"""
import threading
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request, status

_hits: dict[str, deque] = defaultdict(deque)
_lock = threading.Lock()


def client_ip(request: Request) -> str:
    # Render / Cloudflare put the real client first in X-Forwarded-For.
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def allow(key: str, limit: int, window_seconds: int) -> bool:
    """Like enforce(), but returns False instead of raising (for throttling side effects)."""
    try:
        enforce(key, limit, window_seconds, "")
        return True
    except HTTPException:
        return False


def enforce(key: str, limit: int, window_seconds: int, message: str) -> None:
    now = time.monotonic()
    with _lock:
        q = _hits[key]
        while q and q[0] <= now - window_seconds:
            q.popleft()
        if len(q) >= limit:
            retry_after = int(window_seconds - (now - q[0])) + 1
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=message,
                headers={"Retry-After": str(retry_after)},
            )
        q.append(now)
        if len(_hits) > 50_000:  # keep memory bounded
            for k in [k for k, v in _hits.items() if not v][:10_000]:
                del _hits[k]
