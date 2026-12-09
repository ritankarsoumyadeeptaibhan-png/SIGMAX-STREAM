import json
import re
import time
import uuid
from typing import Any, Dict, List, Optional

from .database import get_connection


def slugify_handle(raw: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9_]", "", raw.strip().lstrip("@").lower().replace(" ", "_"))
    if not cleaned:
        cleaned = f"channel_{uuid.uuid4().hex[:6]}"
    return f"@{cleaned[:28]}"


def initials_from_name(name: str) -> str:
    parts = [p for p in re.split(r"\s+", name.strip()) if p]
    if not parts:
        return "Σ"
    if len(parts) == 1:
        return parts[0][:2].upper()
    return (parts[0][0] + parts[1][0]).upper()


def create_notification(
    conn: Any,
    user_id: str,
    notif_type: str,
    title: str,
    message: str,
    link: str = "",
) -> None:
    conn.execute(
        """
        INSERT INTO notifications (id, user_id, type, title, message, link, is_read, created_at)
        VALUES (?, ?, ?, ?, ?, ?, 0, ?)
        """,
        (f"n_{uuid.uuid4().hex[:12]}", user_id, notif_type, title, message, link, time.time()),
    )


def log_moderation_action(
    conn: Any,
    actor_user_id: str,
    action: str,
    target_type: str,
    target_id: str,
    details: str,
) -> None:
    conn.execute(
        """
        INSERT INTO moderation_logs (id, actor_user_id, action, target_type, target_id, details, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (f"log_{uuid.uuid4().hex[:12]}", actor_user_id, action, target_type, target_id, details, time.time()),
    )


def get_setting(conn: Any, key: str, default: str = "") -> str:
    row = conn.execute("SELECT value FROM platform_settings WHERE key = ?", (key,)).fetchone()
    return row["value"] if row else default


def hydrate_video_row(row: Any, current_user_id: Optional[str] = None, conn: Optional[Any] = None) -> Dict[str, Any]:
    d = dict(row)
    for field, fallback in (("tags", []), ("chapters", [])):
        try:
            d[field] = json.loads(d.get(field) or "[]")
        except Exception:
            d[field] = fallback

    if conn is not None:
        if current_user_id:
            rx = conn.execute(
                "SELECT reaction FROM video_reactions WHERE user_id = ? AND video_id = ?",
                (current_user_id, d["id"]),
            ).fetchone()
            d["user_reaction"] = rx["reaction"] if rx else None

            sub = conn.execute(
                "SELECT bell_mode FROM subscriptions WHERE subscriber_user_id = ? AND channel_id = ?",
                (current_user_id, d["channel_id"]),
            ).fetchone()
            d["is_subscribed"] = bool(sub)
            d["bell_mode"] = sub["bell_mode"] if sub else None
        else:
            d["user_reaction"] = None
            d["is_subscribed"] = False
            d["bell_mode"] = None

    return d


def build_user_bundle(conn: Any, user_id: str) -> Dict[str, Any]:
    user_row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    user = dict(user_row)
    user.pop("password_hash", None)
    try:
        user["mod_permissions"] = json.loads(user.get("mod_permissions") or "{}")
    except Exception:
        user["mod_permissions"] = {}

    channels = [
        dict(r)
        for r in conn.execute(
            "SELECT * FROM channels WHERE owner_id = ? ORDER BY created_at ASC",
            (user_id,),
        ).fetchall()
    ]
    unread_notifications = conn.execute(
        "SELECT COUNT(*) FROM notifications WHERE user_id = ? AND is_read = 0",
        (user_id,),
    ).fetchone()[0]

    pending_mod_count = 0
    if user["role"] in ("head_admin", "admin", "moderator"):
        pending_mod_count = conn.execute(
            "SELECT COUNT(*) FROM videos WHERE status = 'pending_review'"
        ).fetchone()[0]

    # Pending community permission requests requiring this user's action
    pending_perm_count = conn.execute(
        """
        SELECT COUNT(*) FROM community_permission_requests r
        LEFT JOIN channels tc ON tc.id = r.target_channel_id
        LEFT JOIN community_members cm ON cm.community_id = r.community_id
        LEFT JOIN channels mc ON mc.id = cm.channel_id
        WHERE r.status = 'pending' AND (
            (r.request_type = 'invite_channel' AND tc.owner_id = ?)
            OR (r.request_type = 'join_request' AND cm.role IN ('founder', 'co_creator') AND mc.owner_id = ?)
        )
        """,
        (user_id, user_id),
    ).fetchone()[0]

    return {
        "user": user,
        "channels": channels,
        "unread_notifications": unread_notifications,
        "pending_mod_count": pending_mod_count,
        "pending_permission_count": pending_perm_count,
    }


VIDEO_SELECT_BASE = """
SELECT
    v.*,
    c.name AS channel_name,
    c.handle AS channel_handle,
    c.avatar_url AS channel_avatar,
    c.accent_color AS channel_accent,
    c.verified AS channel_verified,
    c.is_official AS channel_official,
    c.subscriber_count AS channel_subscribers,
    u.role AS owner_role,
    u.display_name AS owner_display_name,
    com.name AS community_name,
    com.handle AS community_handle,
    com.accent_color AS community_accent,
    rev.display_name AS reviewer_name,
    rev.role AS reviewer_role
FROM videos v
JOIN channels c ON c.id = v.channel_id
JOIN users u ON u.id = v.uploader_id
LEFT JOIN communities com ON com.id = v.community_id
LEFT JOIN users rev ON rev.id = v.reviewed_by
"""
