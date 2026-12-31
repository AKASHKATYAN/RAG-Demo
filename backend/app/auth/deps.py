import json
from dataclasses import dataclass
from typing import Callable

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.db.supabase import supabase
from app.logger import logger
from app.services.cache import redis_client

_bearer_scheme = HTTPBearer(auto_error=False)
PROFILE_CACHE_TTL_SECONDS = 300  # 5 minutes


@dataclass(frozen=True)
class CurrentUser:
    user_id: str
    email: str
    role: str
    department: str


def _get_cached_profile(user_id: str) -> dict | None:
    if redis_client is None:
        return None
    try:
        raw = redis_client.get(f"rag:profile:{user_id}")
        if raw:
            return json.loads(raw) if isinstance(raw, str) else raw
    except Exception as exc:
        logger.warning(f"Redis profile cache GET failed: {exc}")
    return None


def _set_cached_profile(user_id: str, profile: dict) -> None:
    if redis_client is None:
        return
    try:
        redis_client.set(
            f"rag:profile:{user_id}",
            json.dumps(profile),
            ex=PROFILE_CACHE_TTL_SECONDS,
        )
    except Exception as exc:
        logger.warning(f"Redis profile cache SET failed: {exc}")


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
) -> CurrentUser:
    if credentials is None or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing or invalid Authorization Bearer token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token = credentials.credentials

    # 1. Verify JWT with Supabase Auth
    try:
        auth_response = supabase.auth.get_user(token)
        user = auth_response.user
        if user is None:
            raise ValueError("Empty user in auth response")
    except Exception as exc:
        logger.warning(f"JWT verification failed: {exc}")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user_id = str(user.id)
    email = user.email or ""

    # 2. Fetch RBAC role & department (Redis cache -> Supabase profiles)
    profile = _get_cached_profile(user_id)
    if profile is None:
        try:
            res = (
                supabase.table("profiles")
                .select("role, department")
                .eq("id", user_id)
                .limit(1)
                .execute()
            )
            if res.data:
                profile = {
                    "role": res.data[0].get("role", "employee"),
                    "department": res.data[0].get("department", "ALL"),
                }
            else:
                profile = {"role": "employee", "department": "ALL"}

            _set_cached_profile(user_id, profile)
        except Exception as exc:
            logger.exception(f"Failed to fetch profile for user_id={user_id}: {exc}")
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Unable to load user profile.",
            )

    return CurrentUser(
        user_id=user_id,
        email=email,
        role=profile["role"],
        department=profile["department"],
    )


def require_role(*allowed_roles: str) -> Callable[[CurrentUser], CurrentUser]:
    """FastAPI dependency to restrict routes to specific RBAC roles."""
    allowed = {r.lower() for r in allowed_roles}

    def _checker(current_user: CurrentUser = Depends(get_current_user)) -> CurrentUser:
        if current_user.role.lower() not in allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Insufficient permissions. Required role: {', '.join(sorted(allowed))}.",
            )
        return current_user

    return _checker