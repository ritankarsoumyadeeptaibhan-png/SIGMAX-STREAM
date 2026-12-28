import json
import mimetypes
import os
import re
import secrets
import sqlite3
import time
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import (
    Depends,
    FastAPI,
    File,
    Form,
    Header,
    HTTPException,
    Query,
    Request,
    Response,
    UploadFile,
    status,
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .auth import (
    create_session,
    delete_session,
    get_optional_user,
    is_moderator_or_above,
    require_head_admin,
    require_moderator,
    require_user,
)
from .database import (
    AVATARS_DIR,
    BANNERS_DIR,
    THUMBNAILS_DIR,
    VIDEOS_DIR,
    get_connection,
    hash_password,
    init_db,
    verify_password,
)
from .helpers import (
    VIDEO_SELECT_BASE,
    build_user_bundle,
    create_notification,
    get_setting,
    hydrate_video_row,
    initials_from_name,
    log_moderation_action,
    slugify_handle,
)
from .media_gen import (
    generate_avatar_png,
    generate_banner_png,
    inspect_video_and_generate_thumbnail,
)
from .seed import ensure_seed_video, seed_database, start_background_media_seed

BASE_DIR = Path(__file__).resolve().parent.parent
STATIC_DIR = BASE_DIR / "static"


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    seed_database()
    start_background_media_seed()
    yield


app = FastAPI(title="SIGMAX Stream", version="5.0.0", lifespan=lifespan)

app.add_middleware(GZipMiddleware, minimum_size=500)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------- Pydantic Schemas ----------
class RegisterIn(BaseModel):
    username: str = ""
    email: str = ""
    display_name: str = ""
    password: str = ""
    role_code: str = ""
    bio: str = ""


class ChannelUpdateIn(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=80)
    description: Optional[str] = Field(default=None, max_length=2000)
    category: Optional[str] = Field(default=None, max_length=60)
    accent_color: Optional[str] = Field(default=None, max_length=20)


class LoginIn(BaseModel):
    identifier: str
    password: str


class DemoSwitchIn(BaseModel):
    user_id: str


class SubscribeIn(BaseModel):
    bell_mode: str = "all"


class ReactIn(BaseModel):
    reaction: str  # like | dislike | clear


class CommentIn(BaseModel):
    content: str = Field(min_length=1, max_length=2000)
    parent_id: Optional[str] = None
    channel_id: Optional[str] = None


class ViewPingIn(BaseModel):
    progress_sec: float = 0.0
    count_view: bool = True


class PlaylistCreateIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)


class PlaylistItemIn(BaseModel):
    video_id: str


class ModerationDecisionIn(BaseModel):
    decision: str  # approved | changes_requested | rejected
    note: str = ""


class RoleUpdateIn(BaseModel):
    role: str  # creator | moderator | admin
    mod_permissions: Dict[str, bool] = Field(default_factory=dict)


class PlatformSettingsIn(BaseModel):
    require_moderation_all: Optional[bool] = None
    auto_approve_head_admin: Optional[bool] = None


class CommunityCreateIn(BaseModel):
    creator_channel_id: str
    name: str = Field(min_length=2, max_length=80)
    handle: Optional[str] = None
    description: str = ""
    category: str = "Creators"
    rules: str = ""
    accent_color: str = "#06b6d4"
    invite_channel_ids: List[str] = Field(default_factory=list)


class CommunityInviteIn(BaseModel):
    target_channel_id: str
    proposed_role: str = "partner"
    message: str = ""


class CommunityJoinRequestIn(BaseModel):
    channel_id: str
    proposed_role: str = "partner"
    message: str = ""


class PermissionRespondIn(BaseModel):
    decision: str  # approved | declined


class CommunityPostIn(BaseModel):
    channel_id: str
    title: str = Field(min_length=1, max_length=140)
    content: str = Field(min_length=1, max_length=3000)
    linked_video_id: Optional[str] = None
    poll_options: List[str] = Field(default_factory=list)


class PollVoteIn(BaseModel):
    option_id: str


# ---------- HTTP Range Media Streaming ----------
def _stream_file_range(path: Path, range_header: Optional[str]) -> Response:
    if not path.exists() or not path.is_file():
        raise HTTPException(status_code=404, detail="Media file not found")

    file_size = path.stat().st_size
    media_type, _ = mimetypes.guess_type(str(path))
    media_type = media_type or "video/mp4"

    if not range_header:
        return FileResponse(path, media_type=media_type, headers={"Accept-Ranges": "bytes"})

    range_val = range_header.strip().replace("bytes=", "")
    start_str, end_str = (range_val.split("-", 1) + [""])[:2]
    start = int(start_str) if start_str else 0
    end = int(end_str) if end_str else min(start + 1024 * 1024 - 1, file_size - 1)
    end = min(end, file_size - 1)
    if start > end or start >= file_size:
        raise HTTPException(status_code=416, detail="Requested range not satisfiable")

    chunk_len = end - start + 1

    def iter_bytes():
        with open(path, "rb") as f:
            f.seek(start)
            remaining = chunk_len
            while remaining > 0:
                buf = f.read(min(65536, remaining))
                if not buf:
                    break
                remaining -= len(buf)
                yield buf

    headers = {
        "Content-Range": f"bytes {start}-{end}/{file_size}",
        "Accept-Ranges": "bytes",
        "Content-Length": str(chunk_len),
    }
    return StreamingResponse(iter_bytes(), status_code=206, media_type=media_type, headers=headers)


@app.get("/media/videos/{filename}")
def serve_video(filename: str, range: Optional[str] = Header(default=None)):
    safe_name = os.path.basename(filename)
    video_path = VIDEOS_DIR / safe_name
    if not video_path.exists() or video_path.stat().st_size <= 1024:
        ensure_seed_video(safe_name)
    return _stream_file_range(video_path, range)


@app.get("/media/thumbnails/{filename}")
def serve_thumbnail(filename: str):
    path = THUMBNAILS_DIR / os.path.basename(filename)
    if not path.exists():
        raise HTTPException(status_code=404)
    return FileResponse(path, headers={"Cache-Control": "public, max-age=86400"})


@app.get("/media/avatars/{filename}")
def serve_avatar(filename: str):
    path = AVATARS_DIR / os.path.basename(filename)
    if not path.exists():
        raise HTTPException(status_code=404)
    return FileResponse(path, headers={"Cache-Control": "public, max-age=86400"})


@app.get("/media/banners/{filename}")
def serve_banner(filename: str):
    path = BANNERS_DIR / os.path.basename(filename)
    if not path.exists():
        raise HTTPException(status_code=404)
    return FileResponse(path, headers={"Cache-Control": "public, max-age=86400"})


def _resolve_signup_role(password: str, role_code: str) -> tuple[str, Dict[str, Any]]:
    """Verify creator/staff codes server-side using constant-time comparison."""
    head_code = os.environ.get("SIGMAX_CODE_HEAD") or os.environ.get("SIGRCMAX_CODE_HEAD", "PLX-TAIQ-BLZ-DA-LD-SV-KM.RC")
    admin_code = os.environ.get("SIGMAX_CODE_ADMIN") or os.environ.get("SIGRCMAX_CODE_ADMIN", "SIG-ADM-CORE-2026-RC")
    mod_code = os.environ.get("SIGMAX_CODE_MOD") or os.environ.get("SIGRCMAX_CODE_MOD", "SIG-MOD-GUARD-2026-RC")
    verified_code = os.environ.get("SIGMAX_CODE_VERIFIED") or os.environ.get("SIGRCMAX_CODE_VERIFIED", "SIG-CRE-VERIFIED-RC")

    candidates = [c for c in (role_code.strip(), password) if c]
    for candidate in candidates:
        if secrets.compare_digest(candidate, head_code):
            return "head_admin", {
                "approve": True,
                "reject": True,
                "request_changes": True,
                "manage_team": True,
                "verified_creator": True,
                "creator_signature": "Ritankar Chakraborty",
            }
        if secrets.compare_digest(candidate, admin_code):
            return "admin", {"approve": True, "reject": True, "request_changes": True, "verified_creator": True}
        if secrets.compare_digest(candidate, mod_code):
            return "moderator", {"approve": True, "reject": True, "request_changes": True}
        if secrets.compare_digest(candidate, verified_code):
            return "creator", {"verified_creator": True}
    return "creator", {}


# ---------- Auth Endpoints ----------
@app.post("/api/auth/register")
def register(payload: RegisterIn):
    display_name = payload.display_name.strip()
    raw_user = payload.username.strip().lower().lstrip("@")
    username = re.sub(r"[^a-z0-9_.-]+", "_", raw_user).strip("._-")
    email = payload.email.strip().lower()
    password = payload.password

    if len(display_name) < 2:
        raise HTTPException(status_code=400, detail="Display name must be at least 2 characters.")
    if len(username) < 2 or len(username) > 32:
        raise HTTPException(status_code=400, detail="Username must be between 2 and 32 characters (letters, numbers, _ . -).")
    if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", email):
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")
    if len(password) < 4:
        raise HTTPException(status_code=400, detail="Password must be at least 4 characters.")

    conn = get_connection()
    try:
        exists = conn.execute(
            "SELECT username, email FROM users WHERE lower(username) = ? OR lower(email) = ?",
            (username, email),
        ).fetchone()
        if exists:
            if exists["username"].lower() == username:
                raise HTTPException(status_code=400, detail=f"Username '@{username}' is already taken. Try another one.")
            raise HTTPException(status_code=400, detail="An account with this email already exists. Try signing in instead.")

        assigned_role, mod_perms = _resolve_signup_role(password, payload.role_code)

        uid = f"u_{uuid.uuid4().hex[:12]}"
        try:
            av_url = generate_avatar_png(
                f"{uid}.png", initials_from_name(display_name), "#06b6d4", "#8b5cf6"
            )
        except Exception:
            av_url = ""

        now = time.time()
        conn.execute(
            """
            INSERT INTO users (
                id, username, email, display_name, password_hash, avatar_url,
                role, mod_permissions, bio, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                uid,
                username,
                email,
                display_name,
                hash_password(password),
                av_url,
                assigned_role,
                json.dumps(mod_perms),
                payload.bio.strip(),
                now,
            ),
        )
        conn.execute(
            "INSERT INTO playlists (id, user_id, name, is_watch_later, created_at) VALUES (?, ?, 'Watch Later', 1, ?)",
            (f"wl_{uid}", uid, now),
        )
        if assigned_role != "creator" or mod_perms.get("verified_creator"):
            role_title = (
                "App Creator (Head Admin)"
                if assigned_role == "head_admin"
                else "Verified Creator"
                if assigned_role == "creator"
                else assigned_role.replace("_", " ").title()
            )
            create_notification(
                conn,
                uid,
                "role",
                f"Access Verified: {role_title}",
                "Your account was registered with elevated SIGMAX Stream privileges.",
                "#/moderation" if assigned_role in ("head_admin", "admin", "moderator") else "#/studio",
            )
            log_moderation_action(
                conn,
                uid,
                "ROLE_CODE_SIGNUP",
                "user",
                uid,
                f"Registered as {assigned_role} via verified access code",
            )
        conn.commit()
        bundle = build_user_bundle(conn, uid)
    except HTTPException:
        raise
    except sqlite3.IntegrityError:
        raise HTTPException(status_code=400, detail="Username or email already exists.")
    finally:
        conn.close()

    token = create_session(uid)
    return {"token": token, **bundle}


@app.post("/api/auth/login")
def login(payload: LoginIn):
    conn = get_connection()
    ident = payload.identifier.strip().lower().lstrip("@")
    row = conn.execute(
        "SELECT * FROM users WHERE lower(username) = ? OR lower(email) = ?",
        (ident, ident),
    ).fetchone()
    if not row or not verify_password(payload.password, row["password_hash"]):
        conn.close()
        raise HTTPException(status_code=401, detail="Invalid credentials.")

    bundle = build_user_bundle(conn, row["id"])
    conn.close()
    token = create_session(row["id"])
    return {"token": token, **bundle}


@app.post("/api/auth/demo-switch")
def demo_switch(payload: DemoSwitchIn):
    raise HTTPException(
        status_code=403,
        detail="One-click account switching is disabled. Please sign in with your account credentials or sign up with a role code.",
    )


@app.post("/api/auth/logout")
def logout(authorization: Optional[str] = Header(default=None)):
    if authorization:
        token = authorization.split(" ", 1)[-1].strip()
        delete_session(token)
    return {"ok": True}


@app.get("/api/auth/me")
def get_me(user: Optional[Dict[str, Any]] = Depends(get_optional_user)):
    if not user:
        return {"user": None, "channels": [], "unread_notifications": 0, "pending_mod_count": 0, "pending_permission_count": 0}
    conn = get_connection()
    bundle = build_user_bundle(conn, user["id"])
    conn.close()
    return bundle


# ---------- Channels Endpoints ----------
@app.get("/api/channels")
def list_channels(
    q: str = "",
    category: str = "",
    user: Optional[Dict[str, Any]] = Depends(get_optional_user),
):
    conn = get_connection()
    sql = """
        SELECT c.*, u.role AS owner_role, u.display_name AS owner_name,
               (SELECT COUNT(*) FROM videos v WHERE v.channel_id = c.id AND v.status = 'approved') AS video_count
        FROM channels c
        JOIN users u ON u.id = c.owner_id
        WHERE 1=1
    """
    params: List[Any] = []
    if q.strip():
        like_q = f"%{q.strip()}%"
        sql += " AND (c.name LIKE ? OR c.handle LIKE ? OR c.description LIKE ?)"
        params.extend([like_q, like_q, like_q])
    if category.strip() and category != "All":
        sql += " AND c.category = ?"
        params.append(category.strip())
    sql += " ORDER BY c.subscriber_count DESC, c.created_at DESC"

    rows = [dict(r) for r in conn.execute(sql, params).fetchall()]
    if user:
        subs = {
            r["channel_id"]: r["bell_mode"]
            for r in conn.execute(
                "SELECT channel_id, bell_mode FROM subscriptions WHERE subscriber_user_id = ?",
                (user["id"],),
            ).fetchall()
        }
        for r in rows:
            r["is_subscribed"] = r["id"] in subs
            r["bell_mode"] = subs.get(r["id"])
    else:
        for r in rows:
            r["is_subscribed"] = False
            r["bell_mode"] = None

    conn.close()
    return {"channels": rows}


@app.post("/api/channels")
async def create_channel(
    name: str = Form(...),
    handle: str = Form(""),
    description: str = Form(""),
    category: str = Form("Technology"),
    accent_color: str = Form("#06b6d4"),
    avatar_file: Optional[UploadFile] = File(default=None),
    banner_file: Optional[UploadFile] = File(default=None),
    user: Dict[str, Any] = Depends(require_user),
):
    clean_name = name.strip()
    if len(clean_name) < 2:
        raise HTTPException(status_code=400, detail="Channel name must be at least 2 characters.")

    conn = get_connection()
    final_handle = slugify_handle(handle or clean_name)
    if conn.execute("SELECT id FROM channels WHERE lower(handle) = lower(?)", (final_handle,)).fetchone():
        final_handle = f"{final_handle}_{uuid.uuid4().hex[:4]}"

    cid = f"ch_{uuid.uuid4().hex[:10]}"
    av_bytes = await avatar_file.read() if (avatar_file and avatar_file.filename) else b""
    if av_bytes:
        ext = Path(avatar_file.filename).suffix.lower() or ".png"
        av_name = f"{cid}{ext}"
        with open(AVATARS_DIR / av_name, "wb") as f:
            f.write(av_bytes)
        avatar_url = f"/media/avatars/{av_name}"
    else:
        avatar_url = generate_avatar_png(f"{cid}.png", initials_from_name(clean_name), accent_color, "#6366f1")

    bn_bytes = await banner_file.read() if (banner_file and banner_file.filename) else b""
    if bn_bytes:
        ext = Path(banner_file.filename).suffix.lower() or ".png"
        bn_name = f"{cid}{ext}"
        with open(BANNERS_DIR / bn_name, "wb") as f:
            f.write(bn_bytes)
        banner_url = f"/media/banners/{bn_name}"
    else:
        banner_url = generate_banner_png(f"{cid}.png", clean_name.upper(), f"{final_handle} • {category}", accent_color, "#3b82f6")

    raw_perms = user.get("mod_permissions")
    if isinstance(raw_perms, dict):
        perms = raw_perms
    else:
        try:
            perms = json.loads(raw_perms or "{}")
        except Exception:
            perms = {}
    auto_verified = 1 if (user.get("role") == "head_admin" or perms.get("verified_creator")) else 0
    auto_official = 1 if user.get("role") == "head_admin" else 0

    now = time.time()
    conn.execute(
        """
        INSERT INTO channels (
            id, owner_id, name, handle, description, category, avatar_url, banner_url,
            accent_color, verified, is_official, subscriber_count, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
        """,
        (cid, user["id"], clean_name, final_handle, description.strip(), category.strip(), avatar_url, banner_url, accent_color, auto_verified, auto_official, now),
    )
    conn.commit()
    channel = dict(conn.execute("SELECT * FROM channels WHERE id = ?", (cid,)).fetchone())
    conn.close()
    return {"channel": channel}


@app.patch("/api/channels/{channel_id}")
def update_channel(channel_id: str, payload: ChannelUpdateIn, user: Dict[str, Any] = Depends(require_user)):
    conn = get_connection()
    ch = conn.execute("SELECT * FROM channels WHERE id = ?", (channel_id,)).fetchone()
    if not ch:
        conn.close()
        raise HTTPException(status_code=404, detail="Channel not found.")
    if ch["owner_id"] != user["id"] and user["role"] != "head_admin":
        conn.close()
        raise HTTPException(status_code=403, detail="Only the channel owner can edit this channel.")

    new_name = payload.name.strip() if payload.name is not None else ch["name"]
    new_desc = payload.description.strip() if payload.description is not None else ch["description"]
    new_cat = payload.category.strip() if payload.category is not None else ch["category"]
    new_color = payload.accent_color.strip() if payload.accent_color is not None else ch["accent_color"]

    conn.execute(
        "UPDATE channels SET name = ?, description = ?, category = ?, accent_color = ? WHERE id = ?",
        (new_name, new_desc, new_cat, new_color, channel_id),
    )
    conn.commit()
    updated = dict(conn.execute("SELECT * FROM channels WHERE id = ?", (channel_id,)).fetchone())
    conn.close()
    return {"channel": updated}


@app.get("/api/channels/{channel_ref}")
def get_channel(channel_ref: str, user: Optional[Dict[str, Any]] = Depends(get_optional_user)):
    conn = get_connection()
    row = conn.execute(
        """
        SELECT c.*, u.role AS owner_role, u.display_name AS owner_name, u.username AS owner_username
        FROM channels c
        JOIN users u ON u.id = c.owner_id
        WHERE c.id = ? OR lower(c.handle) = lower(?)
        """,
        (channel_ref, channel_ref if channel_ref.startswith("@") else f"@{channel_ref}"),
    ).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Channel not found")

    ch = dict(row)
    is_owner = bool(user and user["id"] == ch["owner_id"])

    if user:
        sub = conn.execute(
            "SELECT bell_mode FROM subscriptions WHERE subscriber_user_id = ? AND channel_id = ?",
            (user["id"], ch["id"]),
        ).fetchone()
        ch["is_subscribed"] = bool(sub)
        ch["bell_mode"] = sub["bell_mode"] if sub else None
    else:
        ch["is_subscribed"] = False
        ch["bell_mode"] = None

    videos_rows = conn.execute(
        f"{VIDEO_SELECT_BASE} WHERE v.channel_id = ? AND v.status = 'approved' ORDER BY v.published_at DESC",
        (ch["id"],),
    ).fetchall()
    videos = [hydrate_video_row(r, user["id"] if user else None, conn) for r in videos_rows]

    communities = [
        dict(r)
        for r in conn.execute(
            """
            SELECT com.*, cm.role AS member_role,
                   (SELECT COUNT(*) FROM community_members cm2 WHERE cm2.community_id = com.id) AS member_count
            FROM community_members cm
            JOIN communities com ON com.id = cm.community_id
            WHERE cm.channel_id = ?
            ORDER BY cm.joined_at DESC
            """,
            (ch["id"],),
        ).fetchall()
    ]

    total_views = conn.execute(
        "SELECT COALESCE(SUM(views), 0) FROM videos WHERE channel_id = ? AND status = 'approved'",
        (ch["id"],),
    ).fetchone()[0]

    ch["total_views"] = total_views
    ch["is_owner"] = is_owner
    conn.close()
    return {"channel": ch, "videos": videos, "communities": communities}


@app.post("/api/channels/{channel_id}/subscribe")
def toggle_subscribe(channel_id: str, payload: SubscribeIn, user: Dict[str, Any] = Depends(require_user)):
    conn = get_connection()
    ch = conn.execute("SELECT * FROM channels WHERE id = ?", (channel_id,)).fetchone()
    if not ch:
        conn.close()
        raise HTTPException(status_code=404, detail="Channel not found")

    existing = conn.execute(
        "SELECT bell_mode FROM subscriptions WHERE subscriber_user_id = ? AND channel_id = ?",
        (user["id"], channel_id),
    ).fetchone()

    if existing and payload.bell_mode == "unsubscribe":
        conn.execute(
            "DELETE FROM subscriptions WHERE subscriber_user_id = ? AND channel_id = ?",
            (user["id"], channel_id),
        )
        conn.execute(
            "UPDATE channels SET subscriber_count = MAX(0, subscriber_count - 1) WHERE id = ?",
            (channel_id,),
        )
        subscribed = False
        bell_mode = None
    elif existing:
        if payload.bell_mode in ("all", "personalized", "none") and payload.bell_mode != existing["bell_mode"]:
            conn.execute(
                "UPDATE subscriptions SET bell_mode = ? WHERE subscriber_user_id = ? AND channel_id = ?",
                (payload.bell_mode, user["id"], channel_id),
            )
            subscribed = True
            bell_mode = payload.bell_mode
        else:
            conn.execute(
                "DELETE FROM subscriptions WHERE subscriber_user_id = ? AND channel_id = ?",
                (user["id"], channel_id),
            )
            conn.execute(
                "UPDATE channels SET subscriber_count = MAX(0, subscriber_count - 1) WHERE id = ?",
                (channel_id,),
            )
            subscribed = False
            bell_mode = None
    else:
        bell = payload.bell_mode if payload.bell_mode in ("all", "personalized", "none") else "all"
        conn.execute(
            "INSERT INTO subscriptions (subscriber_user_id, channel_id, bell_mode, created_at) VALUES (?, ?, ?, ?)",
            (user["id"], channel_id, bell, time.time()),
        )
        conn.execute(
            "UPDATE channels SET subscriber_count = subscriber_count + 1 WHERE id = ?",
            (channel_id,),
        )
        subscribed = True
        bell_mode = bell
        if ch["owner_id"] != user["id"]:
            create_notification(
                conn,
                ch["owner_id"],
                "new_subscriber",
                "New Channel Subscriber",
                f"{user['display_name']} subscribed to {ch['name']}!",
                f"#/channel/{ch['handle']}",
            )

    conn.commit()
    new_count = conn.execute("SELECT subscriber_count FROM channels WHERE id = ?", (channel_id,)).fetchone()[0]
    conn.close()
    return {"subscribed": subscribed, "bell_mode": bell_mode, "subscriber_count": new_count}


# ---------- Videos, Feed, Upload, Reactions & Comments ----------
@app.get("/api/videos")
def list_videos(
    q: str = "",
    category: str = "All",
    video_type: str = "",
    channel_id: str = "",
    community_id: str = "",
    subscriptions_only: bool = False,
    sort: str = "trending",
    user: Optional[Dict[str, Any]] = Depends(get_optional_user),
):
    conn = get_connection()
    sql = f"{VIDEO_SELECT_BASE} WHERE v.status = 'approved'"
    params: List[Any] = []

    if q.strip():
        like_q = f"%{q.strip()}%"
        sql += " AND (v.title LIKE ? OR v.description LIKE ? OR v.tags LIKE ? OR c.name LIKE ? OR c.handle LIKE ?)"
        params.extend([like_q, like_q, like_q, like_q, like_q])
    if category and category != "All":
        sql += " AND v.category = ?"
        params.append(category)
    if video_type in ("standard", "short"):
        sql += " AND v.video_type = ?"
        params.append(video_type)
    if channel_id:
        sql += " AND v.channel_id = ?"
        params.append(channel_id)
    if community_id:
        sql += " AND v.community_id = ?"
        params.append(community_id)
    if subscriptions_only:
        if not user:
            conn.close()
            return {"videos": []}
        sql += " AND v.channel_id IN (SELECT channel_id FROM subscriptions WHERE subscriber_user_id = ?)"
        params.append(user["id"])

    if sort == "latest":
        sql += " ORDER BY v.published_at DESC"
    elif sort == "most_viewed":
        sql += " ORDER BY v.views DESC"
    elif sort == "top_liked":
        sql += " ORDER BY v.like_count DESC"
    else:
        sql += " ORDER BY (v.views * 0.6 + v.like_count * 4.0 + v.comment_count * 12.0) DESC, v.published_at DESC"

    rows = conn.execute(sql, params).fetchall()
    videos = [hydrate_video_row(r, user["id"] if user else None, conn) for r in rows]
    conn.close()
    return {"videos": videos}


@app.get("/api/videos/search/suggestions")
def search_suggestions(q: str = Query(default="", min_length=1)):
    conn = get_connection()
    like_q = f"%{q.strip()}%"
    vid_rows = conn.execute(
        "SELECT id, title, category FROM videos WHERE status = 'approved' AND title LIKE ? ORDER BY views DESC LIMIT 6",
        (like_q,),
    ).fetchall()
    ch_rows = conn.execute(
        "SELECT id, name, handle, avatar_url FROM channels WHERE name LIKE ? OR handle LIKE ? ORDER BY subscriber_count DESC LIMIT 4",
        (like_q, like_q),
    ).fetchall()
    conn.close()
    return {
        "videos": [dict(r) for r in vid_rows],
        "channels": [dict(r) for r in ch_rows],
    }


@app.post("/api/videos/upload")
async def upload_video(
    channel_id: str = Form(...),
    title: str = Form(...),
    description: str = Form(""),
    category: str = Form("Technology"),
    tags: str = Form(""),
    video_type: str = Form("standard"),
    chapters: str = Form("[]"),
    community_id: str = Form(""),
    video_file: UploadFile = File(...),
    thumbnail_file: Optional[UploadFile] = File(default=None),
    user: Dict[str, Any] = Depends(require_user),
):
    conn = get_connection()
    ch = conn.execute("SELECT * FROM channels WHERE id = ?", (channel_id,)).fetchone()
    if not ch or ch["owner_id"] != user["id"]:
        conn.close()
        raise HTTPException(status_code=403, detail="You can only upload to a real channel you own.")

    clean_community_id: Optional[str] = community_id.strip() or None
    if clean_community_id:
        is_member = conn.execute(
            "SELECT 1 FROM community_members WHERE community_id = ? AND channel_id = ?",
            (clean_community_id, channel_id),
        ).fetchone()
        if not is_member:
            conn.close()
            raise HTTPException(
                status_code=403,
                detail="This channel must have granted permission to join the Community before linking uploads.",
            )

    ext = Path(video_file.filename or "video.mp4").suffix.lower()
    if ext not in (".mp4", ".webm", ".mov", ".m4v", ".ogg"):
        ext = ".mp4"

    vid_id = f"vid_{uuid.uuid4().hex[:12]}"
    video_filename = f"{vid_id}{ext}"
    video_path = VIDEOS_DIR / video_filename

    content_bytes = await video_file.read()
    if len(content_bytes) < 64:
        conn.close()
        raise HTTPException(status_code=400, detail="Uploaded video file appears empty.")
    with open(video_path, "wb") as f:
        f.write(content_bytes)

    thumb_filename = f"{vid_id}.png"
    thumb_path = THUMBNAILS_DIR / thumb_filename
    if thumbnail_file and thumbnail_file.filename:
        t_ext = Path(thumbnail_file.filename).suffix.lower() or ".png"
        thumb_filename = f"{vid_id}{t_ext}"
        thumb_path = THUMBNAILS_DIR / thumb_filename
        with open(thumb_path, "wb") as f:
            f.write(await thumbnail_file.read())

    duration_sec, resolution = inspect_video_and_generate_thumbnail(
        video_path, thumb_path, fallback_title=title.strip()
    )

    tag_list = [t.strip() for t in tags.split(",") if t.strip()] if tags else []
    try:
        parsed_chapters = json.loads(chapters) if chapters else []
    except Exception:
        parsed_chapters = []

    require_mod_all = get_setting(conn, "require_moderation_all", "true") == "true"
    auto_head = get_setting(conn, "auto_approve_head_admin", "false") == "true"

    # By policy, every uploaded video requires Moderator / Head Admin approval unless Head Admin turned off strict gate for themselves
    is_auto = (not require_mod_all) or (auto_head and user["role"] == "head_admin")
    initial_status = "approved" if is_auto else "pending_review"
    now = time.time()
    pub_time = now if is_auto else None

    conn.execute(
        """
        INSERT INTO videos (
            id, channel_id, uploader_id, title, description, category, tags, video_type,
            video_url, thumbnail_url, duration_sec, resolution, chapters, community_id,
            status, moderation_note, reviewed_by, reviewed_at, created_at, published_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            vid_id,
            channel_id,
            user["id"],
            title.strip(),
            description.strip(),
            category.strip(),
            json.dumps(tag_list),
            "short" if video_type == "short" else "standard",
            f"/media/videos/{video_filename}",
            f"/media/thumbnails/{thumb_filename}",
            duration_sec,
            resolution,
            json.dumps(parsed_chapters),
            clean_community_id,
            initial_status,
            "Auto-published by Head Admin policy." if is_auto else "",
            user["id"] if is_auto else None,
            pub_time,
            now,
            pub_time,
        ),
    )

    if initial_status == "pending_review":
        mods = conn.execute(
            "SELECT id FROM users WHERE role IN ('head_admin', 'admin', 'moderator')"
        ).fetchall()
        for mod in mods:
            if mod["id"] != user["id"]:
                create_notification(
                    conn,
                    mod["id"],
                    "moderation_pending",
                    "New Video Pending Moderation",
                    f"{ch['name']} uploaded '{title.strip()}' for review.",
                    "#/moderation",
                )

    conn.commit()
    row = conn.execute(f"{VIDEO_SELECT_BASE} WHERE v.id = ?", (vid_id,)).fetchone()
    video = hydrate_video_row(row, user["id"], conn)
    conn.close()
    return {"video": video, "requires_moderation": initial_status == "pending_review"}


@app.post("/api/videos/{video_id}/resubmit")
def resubmit_video(
    video_id: str,
    title: str = Form(...),
    description: str = Form(""),
    category: str = Form("Technology"),
    user: Dict[str, Any] = Depends(require_user),
):
    conn = get_connection()
    row = conn.execute("SELECT * FROM videos WHERE id = ?", (video_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Video not found")
    if row["uploader_id"] != user["id"]:
        conn.close()
        raise HTTPException(status_code=403, detail="Only the uploader can resubmit this video.")

    conn.execute(
        """
        UPDATE videos
        SET title = ?, description = ?, category = ?, status = 'pending_review', moderation_note = ''
        WHERE id = ?
        """,
        (title.strip(), description.strip(), category.strip(), video_id),
    )
    mods = conn.execute("SELECT id FROM users WHERE role IN ('head_admin', 'admin', 'moderator')").fetchall()
    for mod in mods:
        create_notification(
            conn,
            mod["id"],
            "moderation_pending",
            "Revised Video Resubmitted",
            f"'{title.strip()}' was updated and resubmitted for moderation review.",
            "#/moderation",
        )
    conn.commit()
    conn.close()
    return {"ok": True, "status": "pending_review"}


@app.delete("/api/videos/{video_id}")
def delete_video(video_id: str, user: Dict[str, Any] = Depends(require_user)):
    conn = get_connection()
    row = conn.execute("SELECT * FROM videos WHERE id = ?", (video_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Video not found")
    if row["uploader_id"] != user["id"] and user["role"] != "head_admin":
        conn.close()
        raise HTTPException(status_code=403, detail="Not permitted to delete this video.")

    conn.execute("DELETE FROM videos WHERE id = ?", (video_id,))
    conn.commit()
    conn.close()
    return {"ok": True}


@app.get("/api/videos/{video_id}")
def get_video_detail(video_id: str, user: Optional[Dict[str, Any]] = Depends(get_optional_user)):
    conn = get_connection()
    row = conn.execute(f"{VIDEO_SELECT_BASE} WHERE v.id = ?", (video_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Video not found")

    can_view_unapproved = bool(
        user and (user["id"] == row["uploader_id"] or is_moderator_or_above(user))
    )
    if row["status"] != "approved" and not can_view_unapproved:
        conn.close()
        raise HTTPException(
            status_code=403,
            detail="This video is pending SIGMAX Moderator Team approval and is not public yet.",
        )

    video = hydrate_video_row(row, user["id"] if user else None, conn)

    # Up next approved videos
    up_next_rows = conn.execute(
        f"{VIDEO_SELECT_BASE} WHERE v.status = 'approved' AND v.id != ? ORDER BY (v.category = ?) DESC, v.views DESC LIMIT 12",
        (video_id, row["category"]),
    ).fetchall()
    up_next = [hydrate_video_row(r, user["id"] if user else None, conn) for r in up_next_rows]

    # Comments
    comments_rows = conn.execute(
        """
        SELECT c.*, u.display_name AS author_name, u.username AS author_username, u.avatar_url AS author_avatar, u.role AS author_role,
               ch.name AS comment_channel_name, ch.handle AS comment_channel_handle, ch.avatar_url AS comment_channel_avatar, ch.verified AS comment_channel_verified
        FROM comments c
        JOIN users u ON u.id = c.user_id
        LEFT JOIN channels ch ON ch.id = c.channel_id
        WHERE c.video_id = ? AND c.is_hidden = 0
        ORDER BY c.is_pinned DESC, c.created_at DESC
        """,
        (video_id,),
    ).fetchall()

    liked_comment_ids = set()
    if user:
        liked_comment_ids = {
            r["comment_id"]
            for r in conn.execute("SELECT comment_id FROM comment_likes WHERE user_id = ?", (user["id"],)).fetchall()
        }

    comments = []
    for cr in comments_rows:
        cd = dict(cr)
        cd["user_liked"] = cd["id"] in liked_comment_ids
        comments.append(cd)

    saved_playlists = []
    if user:
        saved_playlists = [
            r["playlist_id"]
            for r in conn.execute(
                """
                SELECT pi.playlist_id
                FROM playlist_items pi
                JOIN playlists p ON p.id = pi.playlist_id
                WHERE pi.video_id = ? AND p.user_id = ?
                """,
                (video_id, user["id"]),
            ).fetchall()
        ]

    conn.close()
    return {
        "video": video,
        "up_next": up_next,
        "comments": comments,
        "saved_playlists": saved_playlists,
    }


@app.post("/api/videos/{video_id}/view")
def record_view(
    video_id: str,
    payload: ViewPingIn,
    user: Optional[Dict[str, Any]] = Depends(get_optional_user),
):
    conn = get_connection()
    row = conn.execute("SELECT id, status FROM videos WHERE id = ?", (video_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404)

    if payload.count_view and row["status"] == "approved":
        conn.execute("UPDATE videos SET views = views + 1 WHERE id = ?", (video_id,))

    if user:
        conn.execute(
            """
            INSERT INTO watch_history (user_id, video_id, progress_sec, watched_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(user_id, video_id) DO UPDATE SET progress_sec = excluded.progress_sec, watched_at = excluded.watched_at
            """,
            (user["id"], video_id, payload.progress_sec, time.time()),
        )

    conn.commit()
    views = conn.execute("SELECT views FROM videos WHERE id = ?", (video_id,)).fetchone()[0]
    conn.close()
    return {"views": views}


@app.post("/api/videos/{video_id}/react")
def react_to_video(video_id: str, payload: ReactIn, user: Dict[str, Any] = Depends(require_user)):
    if payload.reaction not in ("like", "dislike", "clear"):
        raise HTTPException(status_code=400, detail="Invalid reaction")

    conn = get_connection()
    vid = conn.execute("SELECT * FROM videos WHERE id = ?", (video_id,)).fetchone()
    if not vid:
        conn.close()
        raise HTTPException(status_code=404, detail="Video not found")

    existing = conn.execute(
        "SELECT reaction FROM video_reactions WHERE user_id = ? AND video_id = ?",
        (user["id"], video_id),
    ).fetchone()
    prev = existing["reaction"] if existing else None

    new_rx: Optional[str] = None if (payload.reaction == "clear" or prev == payload.reaction) else payload.reaction

    if prev == "like":
        conn.execute("UPDATE videos SET like_count = MAX(0, like_count - 1) WHERE id = ?", (video_id,))
    elif prev == "dislike":
        conn.execute("UPDATE videos SET dislike_count = MAX(0, dislike_count - 1) WHERE id = ?", (video_id,))

    if existing:
        conn.execute("DELETE FROM video_reactions WHERE user_id = ? AND video_id = ?", (user["id"], video_id))

    if new_rx == "like":
        conn.execute("INSERT INTO video_reactions (user_id, video_id, reaction) VALUES (?, ?, 'like')", (user["id"], video_id))
        conn.execute("UPDATE videos SET like_count = like_count + 1 WHERE id = ?", (video_id,))
    elif new_rx == "dislike":
        conn.execute("INSERT INTO video_reactions (user_id, video_id, reaction) VALUES (?, ?, 'dislike')", (user["id"], video_id))
        conn.execute("UPDATE videos SET dislike_count = dislike_count + 1 WHERE id = ?", (video_id,))

    conn.commit()
    counts = conn.execute("SELECT like_count, dislike_count FROM videos WHERE id = ?", (video_id,)).fetchone()
    conn.close()
    return {
        "user_reaction": new_rx,
        "like_count": counts["like_count"],
        "dislike_count": counts["dislike_count"],
    }


@app.post("/api/videos/{video_id}/comments")
def post_comment(video_id: str, payload: CommentIn, user: Dict[str, Any] = Depends(require_user)):
    conn = get_connection()
    vid = conn.execute("SELECT * FROM videos WHERE id = ?", (video_id,)).fetchone()
    if not vid:
        conn.close()
        raise HTTPException(status_code=404, detail="Video not found")

    ch_id: Optional[str] = None
    if payload.channel_id:
        ch = conn.execute("SELECT id FROM channels WHERE id = ? AND owner_id = ?", (payload.channel_id, user["id"])).fetchone()
        if ch:
            ch_id = ch["id"]

    cid = f"c_{uuid.uuid4().hex[:12]}"
    conn.execute(
        """
        INSERT INTO comments (id, video_id, user_id, channel_id, parent_id, content, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (cid, video_id, user["id"], ch_id, payload.parent_id, payload.content.strip(), time.time()),
    )
    conn.execute("UPDATE videos SET comment_count = comment_count + 1 WHERE id = ?", (video_id,))
    if vid["uploader_id"] != user["id"]:
        create_notification(
            conn,
            vid["uploader_id"],
            "new_comment",
            "New Comment on Your Video",
            f"{user['display_name']}: {payload.content.strip()[:80]}",
            f"#/watch/{video_id}",
        )
    conn.commit()

    cr = conn.execute(
        """
        SELECT c.*, u.display_name AS author_name, u.username AS author_username, u.avatar_url AS author_avatar, u.role AS author_role,
               ch.name AS comment_channel_name, ch.handle AS comment_channel_handle, ch.avatar_url AS comment_channel_avatar, ch.verified AS comment_channel_verified
        FROM comments c
        JOIN users u ON u.id = c.user_id
        LEFT JOIN channels ch ON ch.id = c.channel_id
        WHERE c.id = ?
        """,
        (cid,),
    ).fetchone()
    conn.close()
    cd = dict(cr)
    cd["user_liked"] = False
    return {"comment": cd}


@app.post("/api/comments/{comment_id}/like")
def like_comment(comment_id: str, user: Dict[str, Any] = Depends(require_user)):
    conn = get_connection()
    c = conn.execute("SELECT id FROM comments WHERE id = ?", (comment_id,)).fetchone()
    if not c:
        conn.close()
        raise HTTPException(status_code=404)

    ex = conn.execute(
        "SELECT 1 FROM comment_likes WHERE user_id = ? AND comment_id = ?",
        (user["id"], comment_id),
    ).fetchone()
    if ex:
        conn.execute("DELETE FROM comment_likes WHERE user_id = ? AND comment_id = ?", (user["id"], comment_id))
        conn.execute("UPDATE comments SET like_count = MAX(0, like_count - 1) WHERE id = ?", (comment_id,))
        liked = False
    else:
        conn.execute("INSERT INTO comment_likes (user_id, comment_id) VALUES (?, ?)", (user["id"], comment_id))
        conn.execute("UPDATE comments SET like_count = like_count + 1 WHERE id = ?", (comment_id,))
        liked = True

    conn.commit()
    like_count = conn.execute("SELECT like_count FROM comments WHERE id = ?", (comment_id,)).fetchone()[0]
    conn.close()
    return {"liked": liked, "like_count": like_count}


@app.post("/api/comments/{comment_id}/pin")
def pin_comment(comment_id: str, user: Dict[str, Any] = Depends(require_user)):
    conn = get_connection()
    row = conn.execute(
        """
        SELECT c.*, v.uploader_id FROM comments c
        JOIN videos v ON v.id = c.video_id
        WHERE c.id = ?
        """,
        (comment_id,),
    ).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404)
    if row["uploader_id"] != user["id"] and not is_moderator_or_above(user):
        conn.close()
        raise HTTPException(status_code=403)

    new_pin = 0 if row["is_pinned"] else 1
    if new_pin == 1:
        conn.execute("UPDATE comments SET is_pinned = 0 WHERE video_id = ?", (row["video_id"],))
    conn.execute("UPDATE comments SET is_pinned = ? WHERE id = ?", (new_pin, comment_id))
    conn.commit()
    conn.close()
    return {"is_pinned": bool(new_pin)}


@app.post("/api/comments/{comment_id}/heart")
def heart_comment(comment_id: str, user: Dict[str, Any] = Depends(require_user)):
    conn = get_connection()
    row = conn.execute(
        """
        SELECT c.*, v.uploader_id FROM comments c
        JOIN videos v ON v.id = c.video_id
        WHERE c.id = ?
        """,
        (comment_id,),
    ).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404)
    if row["uploader_id"] != user["id"]:
        conn.close()
        raise HTTPException(status_code=403, detail="Only the video creator can heart comments.")

    new_heart = 0 if row["is_hearted"] else 1
    conn.execute("UPDATE comments SET is_hearted = ? WHERE id = ?", (new_heart, comment_id))
    conn.commit()
    conn.close()
    return {"is_hearted": bool(new_heart)}


@app.delete("/api/comments/{comment_id}")
def delete_comment(comment_id: str, user: Dict[str, Any] = Depends(require_user)):
    conn = get_connection()
    row = conn.execute(
        "SELECT c.*, v.uploader_id FROM comments c JOIN videos v ON v.id = c.video_id WHERE c.id = ?",
        (comment_id,),
    ).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404)
    if row["user_id"] != user["id"] and row["uploader_id"] != user["id"] and not is_moderator_or_above(user):
        conn.close()
        raise HTTPException(status_code=403)

    conn.execute("UPDATE comments SET is_hidden = 1 WHERE id = ?", (comment_id,))
    conn.execute("UPDATE videos SET comment_count = MAX(0, comment_count - 1) WHERE id = ?", (row["video_id"],))
    if is_moderator_or_above(user) and row["user_id"] != user["id"]:
        log_moderation_action(conn, user["id"], "HIDE_COMMENT", "comment", comment_id, f"Moderated comment on video {row['video_id']}")
    conn.commit()
    conn.close()
    return {"ok": True}


# ---------- Creator Studio & Library ----------
@app.get("/api/studio/overview")
def studio_overview(user: Dict[str, Any] = Depends(require_user)):
    conn = get_connection()
    channels = [
        dict(r)
        for r in conn.execute("SELECT * FROM channels WHERE owner_id = ? ORDER BY created_at ASC", (user["id"],)).fetchall()
    ]
    vid_rows = conn.execute(
        f"{VIDEO_SELECT_BASE} WHERE v.uploader_id = ? ORDER BY v.created_at DESC",
        (user["id"],),
    ).fetchall()
    videos = [hydrate_video_row(r, user["id"], conn) for r in vid_rows]

    totals = {
        "total_views": sum(v["views"] for v in videos if v["status"] == "approved"),
        "total_likes": sum(v["like_count"] for v in videos if v["status"] == "approved"),
        "total_subscribers": sum(c["subscriber_count"] for c in channels),
        "pending_count": sum(1 for v in videos if v["status"] == "pending_review"),
        "approved_count": sum(1 for v in videos if v["status"] == "approved"),
        "changes_count": sum(1 for v in videos if v["status"] == "changes_requested"),
        "rejected_count": sum(1 for v in videos if v["status"] == "rejected"),
    }
    conn.close()
    return {"channels": channels, "videos": videos, "totals": totals}


@app.delete("/api/library/history")
def clear_watch_history(user: Dict[str, Any] = Depends(require_user)):
    conn = get_connection()
    conn.execute("DELETE FROM watch_history WHERE user_id = ?", (user["id"],))
    conn.commit()
    conn.close()
    return {"ok": True}


@app.get("/api/library")
def get_library(user: Dict[str, Any] = Depends(require_user)):
    conn = get_connection()
    history_rows = conn.execute(
        f"""
        SELECT v.*, wh.progress_sec, wh.watched_at,
               c.name AS channel_name, c.handle AS channel_handle, c.avatar_url AS channel_avatar, c.accent_color AS channel_accent,
               c.verified AS channel_verified, c.is_official AS channel_official, c.subscriber_count AS channel_subscribers,
               u.role AS owner_role, u.display_name AS owner_display_name,
               NULL AS community_name, NULL AS community_handle, NULL AS community_accent,
               NULL AS reviewer_name, NULL AS reviewer_role
        FROM watch_history wh
        JOIN videos v ON v.id = wh.video_id
        JOIN channels c ON c.id = v.channel_id
        JOIN users u ON u.id = v.uploader_id
        WHERE wh.user_id = ? AND v.status = 'approved'
        ORDER BY wh.watched_at DESC LIMIT 30
        """,
        (user["id"],),
    ).fetchall()

    liked_rows = conn.execute(
        f"{VIDEO_SELECT_BASE} JOIN video_reactions vr ON vr.video_id = v.id WHERE vr.user_id = ? AND vr.reaction = 'like' AND v.status = 'approved' ORDER BY v.published_at DESC",
        (user["id"],),
    ).fetchall()

    playlists_rows = conn.execute(
        "SELECT * FROM playlists WHERE user_id = ? ORDER BY is_watch_later DESC, created_at ASC",
        (user["id"],),
    ).fetchall()
    playlists = []
    for pr in playlists_rows:
        pd = dict(pr)
        items = conn.execute(
            f"""
            {VIDEO_SELECT_BASE}
            JOIN playlist_items pi ON pi.video_id = v.id
            WHERE pi.playlist_id = ? AND v.status = 'approved'
            ORDER BY pi.added_at DESC
            """,
            (pd["id"],),
        ).fetchall()
        pd["videos"] = [hydrate_video_row(r, user["id"], conn) for r in items]
        playlists.append(pd)

    conn.close()
    return {
        "history": [hydrate_video_row(r, user["id"], conn=None) for r in history_rows],
        "liked": [hydrate_video_row(r, user["id"], conn=None) for r in liked_rows],
        "playlists": playlists,
    }


@app.post("/api/playlists")
def create_playlist(payload: PlaylistCreateIn, user: Dict[str, Any] = Depends(require_user)):
    conn = get_connection()
    pid = f"pl_{uuid.uuid4().hex[:10]}"
    conn.execute(
        "INSERT INTO playlists (id, user_id, name, is_watch_later, created_at) VALUES (?, ?, ?, 0, ?)",
        (pid, user["id"], payload.name.strip(), time.time()),
    )
    conn.commit()
    pl = dict(conn.execute("SELECT * FROM playlists WHERE id = ?", (pid,)).fetchone())
    conn.close()
    return {"playlist": pl}


@app.post("/api/playlists/{playlist_id}/items")
def toggle_playlist_item(playlist_id: str, payload: PlaylistItemIn, user: Dict[str, Any] = Depends(require_user)):
    conn = get_connection()
    pl = conn.execute("SELECT * FROM playlists WHERE id = ? AND user_id = ?", (playlist_id, user["id"])).fetchone()
    if not pl:
        conn.close()
        raise HTTPException(status_code=404, detail="Playlist not found")

    exists = conn.execute(
        "SELECT 1 FROM playlist_items WHERE playlist_id = ? AND video_id = ?",
        (playlist_id, payload.video_id),
    ).fetchone()
    if exists:
        conn.execute(
            "DELETE FROM playlist_items WHERE playlist_id = ? AND video_id = ?",
            (playlist_id, payload.video_id),
        )
        saved = False
    else:
        conn.execute(
            "INSERT INTO playlist_items (playlist_id, video_id, position, added_at) VALUES (?, ?, 0, ?)",
            (playlist_id, payload.video_id, time.time()),
        )
        saved = True
    conn.commit()
    conn.close()
    return {"saved": saved}


# ---------- Communities & Permission System ----------
@app.get("/api/communities")
def list_communities(q: str = "", user: Optional[Dict[str, Any]] = Depends(get_optional_user)):
    conn = get_connection()
    sql = """
        SELECT com.*, c.name AS founder_channel_name, c.handle AS founder_handle, c.avatar_url AS founder_avatar,
               (SELECT COUNT(*) FROM community_members cm WHERE cm.community_id = com.id) AS member_count,
               (SELECT COUNT(*) FROM community_posts cp WHERE cp.community_id = com.id) AS post_count,
               (SELECT COUNT(*) FROM videos v WHERE v.community_id = com.id AND v.status = 'approved') AS video_count
        FROM communities com
        JOIN channels c ON c.id = com.creator_channel_id
        WHERE 1=1
    """
    params: List[Any] = []
    if q.strip():
        like_q = f"%{q.strip()}%"
        sql += " AND (com.name LIKE ? OR com.handle LIKE ? OR com.description LIKE ?)"
        params.extend([like_q, like_q, like_q])
    sql += " ORDER BY member_count DESC, com.created_at DESC"

    communities = []
    user_channel_ids = set()
    if user:
        user_channel_ids = {
            r["id"]
            for r in conn.execute("SELECT id FROM channels WHERE owner_id = ?", (user["id"],)).fetchall()
        }

    for row in conn.execute(sql, params).fetchall():
        cd = dict(row)
        members = [
            dict(m)
            for m in conn.execute(
                """
                SELECT cm.role, cm.joined_at, ch.id, ch.name, ch.handle, ch.avatar_url, ch.accent_color, ch.verified, ch.owner_id
                FROM community_members cm
                JOIN channels ch ON ch.id = cm.channel_id
                WHERE cm.community_id = ?
                ORDER BY CASE cm.role WHEN 'founder' THEN 0 WHEN 'co_creator' THEN 1 WHEN 'partner' THEN 2 ELSE 3 END, cm.joined_at ASC
                """,
                (cd["id"],),
            ).fetchall()
        ]
        cd["members"] = members
        cd["is_member"] = any(m["id"] in user_channel_ids for m in members)
        communities.append(cd)

    conn.close()
    return {"communities": communities}


@app.post("/api/communities")
def create_community(payload: CommunityCreateIn, user: Dict[str, Any] = Depends(require_user)):
    conn = get_connection()
    ch = conn.execute("SELECT * FROM channels WHERE id = ?", (payload.creator_channel_id,)).fetchone()
    if not ch or ch["owner_id"] != user["id"]:
        conn.close()
        raise HTTPException(status_code=403, detail="Select one of your real created channels to found a community.")

    com_id = f"com_{uuid.uuid4().hex[:10]}"
    handle = slugify_handle(payload.handle or payload.name)
    if conn.execute("SELECT id FROM communities WHERE lower(handle) = lower(?)", (handle,)).fetchone():
        handle = f"{handle}_{uuid.uuid4().hex[:4]}"

    av_url = generate_avatar_png(f"{com_id}.png", initials_from_name(payload.name), payload.accent_color, "#8b5cf6")
    bn_url = generate_banner_png(
        f"{com_id}.png",
        payload.name.upper(),
        f"Permission-Verified Multi-Channel Community • Founded by {ch['name']}",
        payload.accent_color,
        "#6366f1",
    )
    now = time.time()
    conn.execute(
        """
        INSERT INTO communities (
            id, name, handle, description, category, rules, accent_color,
            avatar_url, banner_url, creator_channel_id, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            com_id,
            payload.name.strip(),
            handle,
            payload.description.strip(),
            payload.category.strip(),
            payload.rules.strip() or "1. Join by mutual channel permission.\n2. Respect SIGMAX Moderation.",
            payload.accent_color,
            av_url,
            bn_url,
            ch["id"],
            now,
        ),
    )
    conn.execute(
        "INSERT INTO community_members (community_id, channel_id, role, joined_at) VALUES (?, ?, 'founder', ?)",
        (com_id, ch["id"], now),
    )

    # Send permission invites to any selected partner channels!
    invited_count = 0
    for target_cid in payload.invite_channel_ids:
        if target_cid == ch["id"]:
            continue
        target_ch = conn.execute("SELECT * FROM channels WHERE id = ?", (target_cid,)).fetchone()
        if target_ch:
            req_id = f"req_{uuid.uuid4().hex[:10]}"
            conn.execute(
                """
                INSERT INTO community_permission_requests (
                    id, community_id, target_channel_id, requested_by_user_id,
                    request_type, proposed_role, message, status, created_at
                ) VALUES (?, ?, ?, ?, 'invite_channel', 'co_creator', ?, 'pending', ?)
                """,
                (
                    req_id,
                    com_id,
                    target_cid,
                    user["id"],
                    f"{ch['name']} asks your permission to co-create the '{payload.name.strip()}' Community together!",
                    now,
                ),
            )
            create_notification(
                conn,
                target_ch["owner_id"],
                "permission_invite",
                "Community Permission Request",
                f"{ch['name']} invited {target_ch['name']} to co-create '{payload.name.strip()}'.",
                "#/communities",
            )
            invited_count += 1

    conn.commit()
    com = dict(conn.execute("SELECT * FROM communities WHERE id = ?", (com_id,)).fetchone())
    conn.close()
    return {"community": com, "invited_count": invited_count}


@app.get("/api/communities/permissions/inbox")
def permissions_inbox(user: Dict[str, Any] = Depends(require_user)):
    conn = get_connection()
    rows = conn.execute(
        """
        SELECT r.*,
               com.name AS community_name, com.handle AS community_handle, com.avatar_url AS community_avatar, com.accent_color AS community_accent,
               tc.name AS target_channel_name, tc.handle AS target_channel_handle, tc.avatar_url AS target_channel_avatar, tc.owner_id AS target_owner_id,
               ru.display_name AS requester_name, ru.avatar_url AS requester_avatar
        FROM community_permission_requests r
        JOIN communities com ON com.id = r.community_id
        JOIN channels tc ON tc.id = r.target_channel_id
        JOIN users ru ON ru.id = r.requested_by_user_id
        WHERE r.status = 'pending' AND (
            r.requested_by_user_id = ?
            OR tc.owner_id = ?
            OR com.id IN (
                SELECT cm.community_id FROM community_members cm
                JOIN channels mc ON mc.id = cm.channel_id
                WHERE mc.owner_id = ? AND cm.role IN ('founder', 'co_creator')
            )
        )
        ORDER BY r.created_at DESC
        """,
        (user["id"], user["id"], user["id"]),
    ).fetchall()

    founder_communities = {
        r["community_id"]
        for r in conn.execute(
            """
            SELECT cm.community_id FROM community_members cm
            JOIN channels mc ON mc.id = cm.channel_id
            WHERE mc.owner_id = ? AND cm.role IN ('founder', 'co_creator')
            """,
            (user["id"],),
        ).fetchall()
    }

    incoming = []
    outgoing = []
    for r in rows:
        rd = dict(r)
        can_respond = (
            (rd["request_type"] == "invite_channel" and rd["target_owner_id"] == user["id"])
            or (rd["request_type"] == "join_request" and rd["community_id"] in founder_communities)
        )
        rd["can_respond"] = can_respond
        if can_respond:
            incoming.append(rd)
        else:
            outgoing.append(rd)

    conn.close()
    return {"incoming": incoming, "outgoing": outgoing}


@app.get("/api/communities/{community_id}")
def get_community(community_id: str, user: Optional[Dict[str, Any]] = Depends(get_optional_user)):
    conn = get_connection()
    com_row = conn.execute(
        """
        SELECT com.*, fc.name AS founder_channel_name, fc.handle AS founder_handle, fc.avatar_url AS founder_avatar
        FROM communities com
        JOIN channels fc ON fc.id = com.creator_channel_id
        WHERE com.id = ? OR lower(com.handle) = lower(?)
        """,
        (community_id, community_id if community_id.startswith("@") else f"@{community_id}"),
    ).fetchone()
    if not com_row:
        conn.close()
        raise HTTPException(status_code=404, detail="Community not found")

    com = dict(com_row)
    members = [
        dict(m)
        for m in conn.execute(
            """
            SELECT cm.role, cm.joined_at, ch.*
            FROM community_members cm
            JOIN channels ch ON ch.id = cm.channel_id
            WHERE cm.community_id = ?
            ORDER BY CASE cm.role WHEN 'founder' THEN 0 WHEN 'co_creator' THEN 1 WHEN 'partner' THEN 2 ELSE 3 END
            """,
            (com["id"],),
        ).fetchall()
    ]

    posts_rows = conn.execute(
        """
        SELECT cp.*, ch.name AS channel_name, ch.handle AS channel_handle, ch.avatar_url AS channel_avatar, ch.verified AS channel_verified,
               v.title AS linked_video_title, v.thumbnail_url AS linked_video_thumb, v.duration_sec AS linked_video_duration, v.views AS linked_video_views
        FROM community_posts cp
        JOIN channels ch ON ch.id = cp.channel_id
        LEFT JOIN videos v ON v.id = cp.linked_video_id AND v.status = 'approved'
        WHERE cp.community_id = ?
        ORDER BY cp.created_at DESC
        """,
        (com["id"],),
    ).fetchall()

    posts = []
    for pr in posts_rows:
        pd = dict(pr)
        if pd.get("poll_options"):
            try:
                pd["poll_options"] = json.loads(pd["poll_options"])
            except Exception:
                pd["poll_options"] = None
        if user and pd.get("poll_options"):
            vote = conn.execute(
                "SELECT option_id FROM community_poll_votes WHERE post_id = ? AND user_id = ?",
                (pd["id"], user["id"]),
            ).fetchone()
            pd["user_vote"] = vote["option_id"] if vote else None
        else:
            pd["user_vote"] = None
        posts.append(pd)

    videos_rows = conn.execute(
        f"{VIDEO_SELECT_BASE} WHERE v.community_id = ? AND v.status = 'approved' ORDER BY v.published_at DESC",
        (com["id"],),
    ).fetchall()
    videos = [hydrate_video_row(r, user["id"] if user else None, conn) for r in videos_rows]

    user_member_channels = []
    if user:
        user_member_channels = [m for m in members if m["owner_id"] == user["id"]]

    conn.close()
    return {
        "community": com,
        "members": members,
        "posts": posts,
        "videos": videos,
        "user_member_channels": user_member_channels,
    }


@app.post("/api/communities/{community_id}/invite")
def invite_channel_to_community(
    community_id: str,
    payload: CommunityInviteIn,
    user: Dict[str, Any] = Depends(require_user),
):
    conn = get_connection()
    com = conn.execute("SELECT * FROM communities WHERE id = ?", (community_id,)).fetchone()
    if not com:
        conn.close()
        raise HTTPException(status_code=404, detail="Community not found")

    is_admin = conn.execute(
        """
        SELECT 1 FROM community_members cm
        JOIN channels ch ON ch.id = cm.channel_id
        WHERE cm.community_id = ? AND ch.owner_id = ? AND cm.role IN ('founder', 'co_creator')
        """,
        (community_id, user["id"]),
    ).fetchone()
    if not is_admin:
        conn.close()
        raise HTTPException(status_code=403, detail="Only Community founders/co-creators can invite channels.")

    target_ch = conn.execute("SELECT * FROM channels WHERE id = ?", (payload.target_channel_id,)).fetchone()
    if not target_ch:
        conn.close()
        raise HTTPException(status_code=404, detail="Target channel not found")

    already_member = conn.execute(
        "SELECT 1 FROM community_members WHERE community_id = ? AND channel_id = ?",
        (community_id, payload.target_channel_id),
    ).fetchone()
    if already_member:
        conn.close()
        raise HTTPException(status_code=400, detail="That channel is already an approved member of this community.")

    dup_req = conn.execute(
        "SELECT 1 FROM community_permission_requests WHERE community_id = ? AND target_channel_id = ? AND status = 'pending'",
        (community_id, payload.target_channel_id),
    ).fetchone()
    if dup_req:
        conn.close()
        raise HTTPException(status_code=400, detail="A permission request is already pending for this channel.")

    req_id = f"req_{uuid.uuid4().hex[:10]}"
    role = payload.proposed_role if payload.proposed_role in ("co_creator", "partner", "contributor") else "partner"
    conn.execute(
        """
        INSERT INTO community_permission_requests (
            id, community_id, target_channel_id, requested_by_user_id,
            request_type, proposed_role, message, status, created_at
        ) VALUES (?, ?, ?, ?, 'invite_channel', ?, ?, 'pending', ?)
        """,
        (req_id, community_id, target_ch["id"], user["id"], role, payload.message.strip(), time.time()),
    )
    create_notification(
        conn,
        target_ch["owner_id"],
        "permission_invite",
        "Channel Collaboration Permission Request",
        f"{user['display_name']} asked permission for {target_ch['name']} to join '{com['name']}'.",
        "#/communities",
    )
    conn.commit()
    conn.close()
    return {"ok": True, "request_id": req_id}


@app.post("/api/communities/{community_id}/request-join")
def request_join_community(
    community_id: str,
    payload: CommunityJoinRequestIn,
    user: Dict[str, Any] = Depends(require_user),
):
    conn = get_connection()
    com = conn.execute("SELECT * FROM communities WHERE id = ?", (community_id,)).fetchone()
    if not com:
        conn.close()
        raise HTTPException(status_code=404, detail="Community not found")

    ch = conn.execute("SELECT * FROM channels WHERE id = ? AND owner_id = ?", (payload.channel_id, user["id"])).fetchone()
    if not ch:
        conn.close()
        raise HTTPException(status_code=403, detail="Select a real channel you own.")

    already = conn.execute(
        "SELECT 1 FROM community_members WHERE community_id = ? AND channel_id = ?",
        (community_id, ch["id"]),
    ).fetchone()
    if already:
        conn.close()
        raise HTTPException(status_code=400, detail="Your channel is already in this community.")

    dup = conn.execute(
        "SELECT 1 FROM community_permission_requests WHERE community_id = ? AND target_channel_id = ? AND status = 'pending'",
        (community_id, ch["id"]),
    ).fetchone()
    if dup:
        conn.close()
        raise HTTPException(status_code=400, detail="A permission request is already pending.")

    req_id = f"req_{uuid.uuid4().hex[:10]}"
    role = payload.proposed_role if payload.proposed_role in ("co_creator", "partner", "contributor") else "partner"
    conn.execute(
        """
        INSERT INTO community_permission_requests (
            id, community_id, target_channel_id, requested_by_user_id,
            request_type, proposed_role, message, status, created_at
        ) VALUES (?, ?, ?, ?, 'join_request', ?, ?, 'pending', ?)
        """,
        (req_id, community_id, ch["id"], user["id"], role, payload.message.strip(), time.time()),
    )

    founder_owner = conn.execute(
        "SELECT owner_id FROM channels WHERE id = ?", (com["creator_channel_id"],)
    ).fetchone()
    if founder_owner:
        create_notification(
            conn,
            founder_owner["owner_id"],
            "permission_request",
            "Channel Requests Permission to Join",
            f"{ch['name']} ({ch['handle']}) asked permission to join '{com['name']}'.",
            "#/communities",
        )
    conn.commit()
    conn.close()
    return {"ok": True, "request_id": req_id}


@app.post("/api/communities/permissions/{request_id}/respond")
def respond_permission_request(
    request_id: str,
    payload: PermissionRespondIn,
    user: Dict[str, Any] = Depends(require_user),
):
    if payload.decision not in ("approved", "declined"):
        raise HTTPException(status_code=400, detail="Decision must be approved or declined")

    conn = get_connection()
    req = conn.execute(
        """
        SELECT r.*, com.name AS community_name, tc.name AS target_channel_name, tc.owner_id AS target_owner_id
        FROM community_permission_requests r
        JOIN communities com ON com.id = r.community_id
        JOIN channels tc ON tc.id = r.target_channel_id
        WHERE r.id = ?
        """,
        (request_id,),
    ).fetchone()
    if not req:
        conn.close()
        raise HTTPException(status_code=404, detail="Request not found")
    if req["status"] != "pending":
        conn.close()
        raise HTTPException(status_code=400, detail="Request already resolved")

    if req["request_type"] == "invite_channel":
        if req["target_owner_id"] != user["id"]:
            conn.close()
            raise HTTPException(status_code=403, detail="Only the invited channel owner can grant or decline permission.")
    else:
        is_com_admin = conn.execute(
            """
            SELECT 1 FROM community_members cm
            JOIN channels ch ON ch.id = cm.channel_id
            WHERE cm.community_id = ? AND ch.owner_id = ? AND cm.role IN ('founder', 'co_creator')
            """,
            (req["community_id"], user["id"]),
        ).fetchone()
        if not is_com_admin:
            conn.close()
            raise HTTPException(status_code=403, detail="Only Community founders/co-creators can approve join requests.")

    now = time.time()
    conn.execute(
        "UPDATE community_permission_requests SET status = ?, responded_by = ?, responded_at = ? WHERE id = ?",
        (payload.decision, user["id"], now, request_id),
    )
    if payload.decision == "approved":
        conn.execute(
            """
            INSERT OR IGNORE INTO community_members (community_id, channel_id, role, joined_at)
            VALUES (?, ?, ?, ?)
            """,
            (req["community_id"], req["target_channel_id"], req["proposed_role"], now),
        )

    create_notification(
        conn,
        req["requested_by_user_id"],
        "permission_resolved",
        f"Permission {payload.decision.capitalize()}",
        f"{req['target_channel_name']} • '{req['community_name']}' permission was {payload.decision}.",
        f"#/community/{req['community_id']}",
    )
    conn.commit()
    conn.close()
    return {"ok": True, "status": payload.decision}


@app.post("/api/communities/{community_id}/posts")
def create_community_post(
    community_id: str,
    payload: CommunityPostIn,
    user: Dict[str, Any] = Depends(require_user),
):
    conn = get_connection()
    is_member = conn.execute(
        """
        SELECT 1 FROM community_members cm
        JOIN channels ch ON ch.id = cm.channel_id
        WHERE cm.community_id = ? AND cm.channel_id = ? AND ch.owner_id = ?
        """,
        (community_id, payload.channel_id, user["id"]),
    ).fetchone()
    if not is_member:
        conn.close()
        raise HTTPException(status_code=403, detail="Your channel must be a permitted member of this community to post.")

    poll_json = None
    clean_opts = [o.strip() for o in payload.poll_options if o.strip()]
    if len(clean_opts) >= 2:
        poll_json = json.dumps([{"id": f"opt_{i+1}", "text": o, "votes": 0} for i, o in enumerate(clean_opts[:5])])

    pid = f"post_{uuid.uuid4().hex[:10]}"
    conn.execute(
        """
        INSERT INTO community_posts (
            id, community_id, channel_id, author_user_id, title, content,
            linked_video_id, poll_options, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            pid,
            community_id,
            payload.channel_id,
            user["id"],
            payload.title.strip(),
            payload.content.strip(),
            payload.linked_video_id or None,
            poll_json,
            time.time(),
        ),
    )
    conn.commit()
    conn.close()
    return {"ok": True, "post_id": pid}


@app.post("/api/community-posts/{post_id}/vote")
def vote_community_poll(post_id: str, payload: PollVoteIn, user: Dict[str, Any] = Depends(require_user)):
    conn = get_connection()
    post = conn.execute("SELECT * FROM community_posts WHERE id = ?", (post_id,)).fetchone()
    if not post or not post["poll_options"]:
        conn.close()
        raise HTTPException(status_code=404, detail="Poll not found")

    options = json.loads(post["poll_options"])
    existing = conn.execute(
        "SELECT option_id FROM community_poll_votes WHERE post_id = ? AND user_id = ?",
        (post_id, user["id"]),
    ).fetchone()

    if existing:
        for opt in options:
            if opt["id"] == existing["option_id"]:
                opt["votes"] = max(0, opt["votes"] - 1)
        conn.execute(
            "UPDATE community_poll_votes SET option_id = ? WHERE post_id = ? AND user_id = ?",
            (payload.option_id, post_id, user["id"]),
        )
    else:
        conn.execute(
            "INSERT INTO community_poll_votes (post_id, user_id, option_id) VALUES (?, ?, ?)",
            (post_id, user["id"], payload.option_id),
        )

    for opt in options:
        if opt["id"] == payload.option_id:
            opt["votes"] += 1

    conn.execute("UPDATE community_posts SET poll_options = ? WHERE id = ?", (json.dumps(options), post_id))
    conn.commit()
    conn.close()
    return {"poll_options": options, "user_vote": payload.option_id}


@app.post("/api/community-posts/{post_id}/like")
def like_community_post(post_id: str, user: Dict[str, Any] = Depends(require_user)):
    conn = get_connection()
    conn.execute("UPDATE community_posts SET like_count = like_count + 1 WHERE id = ?", (post_id,))
    conn.commit()
    cnt = conn.execute("SELECT like_count FROM community_posts WHERE id = ?", (post_id,)).fetchone()
    conn.close()
    return {"like_count": cnt[0] if cnt else 0}


# ---------- Moderation Command Center & Head Admin Council ----------
@app.get("/api/moderation/queue")
def get_moderation_queue(
    status_filter: str = "pending_review",
    user: Dict[str, Any] = Depends(require_moderator),
):
    conn = get_connection()
    sql = f"{VIDEO_SELECT_BASE}"
    params: List[Any] = []
    if status_filter != "all":
        sql += " WHERE v.status = ?"
        params.append(status_filter)
    sql += " ORDER BY v.created_at DESC"

    videos = [hydrate_video_row(r, user["id"], conn) for r in conn.execute(sql, params).fetchall()]
    counts = {
        row["status"]: row["cnt"]
        for row in conn.execute("SELECT status, COUNT(*) AS cnt FROM videos GROUP BY status").fetchall()
    }
    team = [
        dict(r)
        for r in conn.execute(
            """
            SELECT id, username, display_name, avatar_url, role, mod_permissions, appointed_at
            FROM users WHERE role IN ('head_admin', 'admin', 'moderator')
            ORDER BY CASE role WHEN 'head_admin' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END
            """
        ).fetchall()
    ]
    for member in team:
        try:
            member["mod_permissions"] = json.loads(member.get("mod_permissions") or "{}")
        except Exception:
            member["mod_permissions"] = {}

    conn.close()
    return {"videos": videos, "counts": counts, "team": team}


@app.post("/api/moderation/videos/{video_id}/review")
def review_video(
    video_id: str,
    payload: ModerationDecisionIn,
    user: Dict[str, Any] = Depends(require_moderator),
):
    if payload.decision not in ("approved", "changes_requested", "rejected"):
        raise HTTPException(status_code=400, detail="Invalid moderation decision.")

    conn = get_connection()
    vid = conn.execute(
        "SELECT v.*, c.name AS channel_name, c.handle AS channel_handle FROM videos v JOIN channels c ON c.id = v.channel_id WHERE v.id = ?",
        (video_id,),
    ).fetchone()
    if not vid:
        conn.close()
        raise HTTPException(status_code=404, detail="Video not found")

    now = time.time()
    pub_at = now if payload.decision == "approved" else None
    note = payload.note.strip() or (
        "Verified and published by SIGMAX Moderation Team."
        if payload.decision == "approved"
        else "Reviewed by SIGMAX Moderation Team."
    )

    conn.execute(
        """
        UPDATE videos
        SET status = ?, moderation_note = ?, reviewed_by = ?, reviewed_at = ?,
            published_at = COALESCE(published_at, ?)
        WHERE id = ?
        """,
        (payload.decision, note, user["id"], now, pub_at, video_id),
    )

    action_code = {
        "approved": "APPROVE_VIDEO",
        "changes_requested": "REQUEST_CHANGES",
        "rejected": "REJECT_VIDEO",
    }[payload.decision]
    log_moderation_action(
        conn,
        user["id"],
        action_code,
        "video",
        video_id,
        f"{action_code} '{vid['title']}' ({vid['channel_handle']}) — {note}",
    )

    create_notification(
        conn,
        vid["uploader_id"],
        f"moderation_{payload.decision}",
        f"Video {payload.decision.replace('_', ' ').title()}",
        f"'{vid['title']}' reviewed by {user['display_name']}: {note}",
        f"#/watch/{video_id}" if payload.decision == "approved" else "#/studio",
    )

    # Notify channel subscribers when approved!
    if payload.decision == "approved":
        subs = conn.execute(
            "SELECT subscriber_user_id FROM subscriptions WHERE channel_id = ? AND bell_mode != 'none'",
            (vid["channel_id"],),
        ).fetchall()
        for sub in subs:
            if sub["subscriber_user_id"] != vid["uploader_id"]:
                create_notification(
                    conn,
                    sub["subscriber_user_id"],
                    "new_video",
                    f"New Upload from {vid['channel_name']}",
                    vid["title"],
                    f"#/watch/{video_id}",
                )

    conn.commit()
    conn.close()
    return {"ok": True, "status": payload.decision, "note": note}


@app.get("/api/moderation/logs")
def get_moderation_logs(user: Dict[str, Any] = Depends(require_moderator)):
    conn = get_connection()
    logs = [
        dict(r)
        for r in conn.execute(
            """
            SELECT l.*, u.display_name AS actor_name, u.username AS actor_username, u.role AS actor_role, u.avatar_url AS actor_avatar
            FROM moderation_logs l
            JOIN users u ON u.id = l.actor_user_id
            ORDER BY l.created_at DESC LIMIT 80
            """
        ).fetchall()
    ]
    conn.close()
    return {"logs": logs}


@app.get("/api/admin/team")
def get_head_admin_team(user: Dict[str, Any] = Depends(require_head_admin)):
    conn = get_connection()
    users = [
        dict(r)
        for r in conn.execute(
            """
            SELECT u.id, u.username, u.email, u.display_name, u.avatar_url, u.role, u.mod_permissions, u.appointed_at, u.bio, u.created_at,
                   (SELECT COUNT(*) FROM videos v WHERE v.reviewed_by = u.id AND v.status = 'approved') AS approved_reviews,
                   (SELECT COUNT(*) FROM videos v WHERE v.reviewed_by = u.id AND v.status = 'rejected') AS rejected_reviews
            FROM users u
            ORDER BY CASE u.role WHEN 'head_admin' THEN 0 WHEN 'admin' THEN 1 WHEN 'moderator' THEN 2 ELSE 3 END, u.created_at ASC
            """
        ).fetchall()
    ]
    for u in users:
        try:
            u["mod_permissions"] = json.loads(u.get("mod_permissions") or "{}")
        except Exception:
            u["mod_permissions"] = {}
        u["channels"] = [
            dict(c)
            for c in conn.execute("SELECT id, name, handle, avatar_url, subscriber_count, verified FROM channels WHERE owner_id = ?", (u["id"],)).fetchall()
        ]

    settings = {
        r["key"]: r["value"]
        for r in conn.execute("SELECT key, value FROM platform_settings").fetchall()
    }
    conn.close()
    return {"users": users, "settings": settings}


@app.post("/api/admin/team/{target_user_id}/role")
def appoint_moderator_role(
    target_user_id: str,
    payload: RoleUpdateIn,
    user: Dict[str, Any] = Depends(require_head_admin),
):
    if target_user_id == user["id"]:
        raise HTTPException(status_code=400, detail="Head Admin role cannot be modified here.")
    if payload.role not in ("creator", "moderator", "admin"):
        raise HTTPException(status_code=400, detail="Role must be creator, moderator, or admin.")

    conn = get_connection()
    target = conn.execute("SELECT * FROM users WHERE id = ?", (target_user_id,)).fetchone()
    if not target:
        conn.close()
        raise HTTPException(status_code=404, detail="User not found")

    perms = payload.mod_permissions
    if payload.role in ("moderator", "admin") and not perms:
        perms = {
            "approve_videos": True,
            "reject_videos": True,
            "moderate_comments": True,
            "review_communities": True,
        }
    elif payload.role == "creator":
        perms = {}

    now = time.time()
    conn.execute(
        "UPDATE users SET role = ?, mod_permissions = ?, appointed_by = ?, appointed_at = ? WHERE id = ?",
        (payload.role, json.dumps(perms), user["id"], now if payload.role != "creator" else None, target_user_id),
    )

    action_label = "REVOKE_MODERATOR" if payload.role == "creator" else f"APPOINT_{payload.role.upper()}"
    log_moderation_action(
        conn,
        user["id"],
        action_label,
        "user",
        target_user_id,
        f"Head Admin set {target['display_name']} (@{target['username']}) role to {payload.role}.",
    )
    create_notification(
        conn,
        target_user_id,
        "role_updated",
        "Moderation Team Appointment" if payload.role != "creator" else "Moderation Role Updated",
        f"SIGMAX Head Admin updated your platform role to: {payload.role.upper()}.",
        "#/moderation" if payload.role != "creator" else "#/",
    )
    conn.commit()
    conn.close()
    return {"ok": True, "role": payload.role, "mod_permissions": perms}


@app.patch("/api/admin/settings")
def update_platform_settings(payload: PlatformSettingsIn, user: Dict[str, Any] = Depends(require_head_admin)):
    conn = get_connection()
    if payload.require_moderation_all is not None:
        conn.execute(
            "INSERT OR REPLACE INTO platform_settings (key, value) VALUES ('require_moderation_all', ?)",
            ("true" if payload.require_moderation_all else "false",),
        )
    if payload.auto_approve_head_admin is not None:
        conn.execute(
            "INSERT OR REPLACE INTO platform_settings (key, value) VALUES ('auto_approve_head_admin', ?)",
            ("true" if payload.auto_approve_head_admin else "false",),
        )
    log_moderation_action(conn, user["id"], "UPDATE_POLICY", "settings", "platform", f"Updated moderation policy: {payload.model_dump()}")
    conn.commit()
    settings = {r["key"]: r["value"] for r in conn.execute("SELECT key, value FROM platform_settings").fetchall()}
    conn.close()
    return {"settings": settings}


@app.post("/api/admin/channels/{channel_id}/verify")
def toggle_channel_verification(channel_id: str, user: Dict[str, Any] = Depends(require_head_admin)):
    conn = get_connection()
    ch = conn.execute("SELECT * FROM channels WHERE id = ?", (channel_id,)).fetchone()
    if not ch:
        conn.close()
        raise HTTPException(status_code=404)
    new_v = 0 if ch["verified"] else 1
    conn.execute("UPDATE channels SET verified = ? WHERE id = ?", (new_v, channel_id))
    log_moderation_action(conn, user["id"], "VERIFY_CHANNEL", "channel", channel_id, f"Set verified={bool(new_v)} for {ch['handle']}")
    conn.commit()
    conn.close()
    return {"verified": bool(new_v)}


# ---------- Notifications ----------
@app.get("/api/notifications")
def list_notifications(user: Dict[str, Any] = Depends(require_user)):
    conn = get_connection()
    rows = [
        dict(r)
        for r in conn.execute(
            "SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 40",
            (user["id"],),
        ).fetchall()
    ]
    conn.close()
    return {"notifications": rows}


@app.post("/api/notifications/read-all")
def read_all_notifications(user: Dict[str, Any] = Depends(require_user)):
    conn = get_connection()
    conn.execute("UPDATE notifications SET is_read = 1 WHERE user_id = ?", (user["id"],))
    conn.commit()
    conn.close()
    return {"ok": True}


# ---------- Health & Frontend Static Serving ----------
@app.get("/api/health")
def health():
    return {"status": "ok", "app": "SIGMAX Stream", "version": "5.0.0"}


if STATIC_DIR.exists():
    app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


@app.get("/", response_class=HTMLResponse)
def index_page():
    index_file = STATIC_DIR / "index.html"
    if not index_file.exists():
        return HTMLResponse("<h1>SIGMAX Stream Initializing...</h1>", status_code=200)
    return FileResponse(index_file)
