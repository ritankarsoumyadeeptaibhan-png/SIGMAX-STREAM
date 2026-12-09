import json
import secrets
import time
from typing import Any, Dict, Optional

from fastapi import Depends, Header, HTTPException, status

from .database import get_connection

SESSION_TTL_SECONDS = 60 * 60 * 24 * 14  # 14 days


def create_session(user_id: str) -> str:
    token = secrets.token_urlsafe(32)
    now = time.time()
    conn = get_connection()
    conn.execute(
        "INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
        (token, user_id, now, now + SESSION_TTL_SECONDS),
    )
    conn.commit()
    conn.close()
    return token


def delete_session(token: str) -> None:
    conn = get_connection()
    conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
    conn.commit()
    conn.close()


def _hydrate_user(row: Any) -> Dict[str, Any]:
    d = dict(row)
    d.pop("password_hash", None)
    try:
        d["mod_permissions"] = json.loads(d.get("mod_permissions") or "{}")
    except Exception:
        d["mod_permissions"] = {}
    return d


def get_optional_user(authorization: Optional[str] = Header(default=None)) -> Optional[Dict[str, Any]]:
    if not authorization:
        return None
    parts = authorization.split(" ", 1)
    token = parts[1].strip() if len(parts) == 2 and parts[0].lower() == "bearer" else authorization.strip()
    if not token:
        return None

    conn = get_connection()
    row = conn.execute(
        """
        SELECT u.*
        FROM sessions s
        JOIN users u ON u.id = s.user_id
        WHERE s.token = ? AND s.expires_at > ?
        """,
        (token, time.time()),
    ).fetchone()
    conn.close()
    if not row:
        return None
    return _hydrate_user(row)


def require_user(user: Optional[Dict[str, Any]] = Depends(get_optional_user)) -> Dict[str, Any]:
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required.")
    return user


def is_moderator_or_above(user: Optional[Dict[str, Any]]) -> bool:
    return bool(user and user.get("role") in ("head_admin", "admin", "moderator"))


def require_moderator(user: Dict[str, Any] = Depends(require_user)) -> Dict[str, Any]:
    if not is_moderator_or_above(user):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Moderator or Administrator privileges required.",
        )
    return user


def require_head_admin(user: Dict[str, Any] = Depends(require_user)) -> Dict[str, Any]:
    if user.get("role") != "head_admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the Head of SIGRCMAX Stream (Head Admin) can perform this action.",
        )
    return user
