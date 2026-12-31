import hashlib
import json
import os
from upstash_redis import Redis
from app.logger import logger
from app.config import settings

_url =settings.UPSTASH_REDIS_REST_URL
_token = settings.UPSTASH_REDIS_REST_TOKEN

redis_client: Redis | None = (
    Redis(url=_url, token=_token) if (_url and _token) else None
)

RATE_LIMIT_PER_MIN = settings.RATE_LIMIT_PER_MIN
CACHE_TTL_SECONDS = settings.CACHE_TTL_SECONDS


def _make_cache_key(query: str, user_role: str, department: str | None) -> str:
    normalized = " ".join(query.lower().strip().split())
    raw = f"{user_role.lower()}|{(department or 'ALL').lower()}|{normalized}"
    digest = hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16]
    return f"rag:cache:{digest}"


def check_rate_limit(client_ip: str) -> bool:
    """Returns True if allowed, False if rate limit exceeded."""
    if redis_client is None:
        return True
    try:
        key = f"rag:rl:{client_ip}"
        count = redis_client.incr(key)
        if count == 1:
            redis_client.expire(key, 60)
        return count <= RATE_LIMIT_PER_MIN
    except Exception as exc:
        logger.warning(f"Redis rate-limit check failed (allowing request): {exc}")
        return True


def get_cached_answer(query: str, user_role: str, department: str | None) -> dict | None:
    if redis_client is None:
        return None
    try:
        key = _make_cache_key(query, user_role, department)
        cached = redis_client.get(key)
        if cached:
            logger.info(f"Cache HIT | key={key}")
            return json.loads(cached) if isinstance(cached, str) else cached
    except Exception as exc:
        logger.warning(f"Redis cache GET failed: {exc}")
    return None


def set_cached_answer(
    query: str, user_role: str, department: str | None, answer: str, sources: list[dict]
) -> None:
    if redis_client is None:
        return
    try:
        key = _make_cache_key(query, user_role, department)
        payload = json.dumps({"answer": answer, "sources": sources})
        redis_client.set(key, payload, ex=CACHE_TTL_SECONDS)
        logger.info(f"Cache SET | key={key} | ttl={CACHE_TTL_SECONDS}s")
    except Exception as exc:
        logger.warning(f"Redis cache SET failed: {exc}")