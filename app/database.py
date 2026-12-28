import json
import os
import sqlite3
import time
import hashlib
import secrets
from pathlib import Path
from typing import Any, Dict, List, Optional

BASE_DIR = Path(__file__).resolve().parent.parent
_default_data = Path(
    os.environ.get("SIGMAX_DATA_DIR")
    or os.environ.get("SIGRCMAX_DATA_DIR")
    or str(BASE_DIR / "data")
)

def _resolve_writable_data_dir(preferred: Path) -> Path:
    try:
        preferred.mkdir(parents=True, exist_ok=True)
        probe = preferred / ".write_test"
        probe.touch()
        probe.unlink(missing_ok=True)
        return preferred
    except OSError:
        fallback = Path("/tmp/sigmax_data")
        fallback.mkdir(parents=True, exist_ok=True)
        return fallback

DATA_DIR = _resolve_writable_data_dir(_default_data)
UPLOADS_DIR = DATA_DIR / "uploads"
VIDEOS_DIR = UPLOADS_DIR / "videos"
THUMBNAILS_DIR = UPLOADS_DIR / "thumbnails"
AVATARS_DIR = UPLOADS_DIR / "avatars"
BANNERS_DIR = UPLOADS_DIR / "banners"

for d in (DATA_DIR, UPLOADS_DIR, VIDEOS_DIR, THUMBNAILS_DIR, AVATARS_DIR, BANNERS_DIR):
    d.mkdir(parents=True, exist_ok=True)

DB_PATH = Path(
    os.environ.get("SIGMAX_DB_PATH")
    or os.environ.get("SIGRCMAX_DB_PATH")
    or str(DATA_DIR / "sigmax_stream.db")
)


def get_connection() -> sqlite3.Connection:
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False, timeout=15.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    conn.execute("PRAGMA busy_timeout=10000;")
    return conn


def hash_password(password: str, salt: Optional[str] = None) -> str:
    salt = salt or secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000)
    return f"{salt}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        salt, hex_digest = stored_hash.split("$", 1)
        dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), 120_000)
        return secrets.compare_digest(dk.hex(), hex_digest)
    except Exception:
        return False


def init_db() -> None:
    conn = get_connection()
    cur = conn.cursor()

    cur.executescript(
        """
        CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            username TEXT UNIQUE NOT NULL,
            email TEXT UNIQUE NOT NULL,
            display_name TEXT NOT NULL,
            password_hash TEXT NOT NULL,
            avatar_url TEXT DEFAULT '',
            role TEXT NOT NULL DEFAULT 'creator',
            mod_permissions TEXT NOT NULL DEFAULT '{}',
            appointed_by TEXT,
            appointed_at REAL,
            bio TEXT DEFAULT '',
            created_at REAL NOT NULL
        );

        CREATE TABLE IF NOT EXISTS sessions (
            token TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            created_at REAL NOT NULL,
            expires_at REAL NOT NULL,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS channels (
            id TEXT PRIMARY KEY,
            owner_id TEXT NOT NULL,
            name TEXT NOT NULL,
            handle TEXT UNIQUE NOT NULL,
            description TEXT DEFAULT '',
            category TEXT NOT NULL DEFAULT 'Technology',
            avatar_url TEXT DEFAULT '',
            banner_url TEXT DEFAULT '',
            accent_color TEXT NOT NULL DEFAULT '#06b6d4',
            verified INTEGER NOT NULL DEFAULT 0,
            is_official INTEGER NOT NULL DEFAULT 0,
            subscriber_count INTEGER NOT NULL DEFAULT 0,
            created_at REAL NOT NULL,
            FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS communities (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            handle TEXT UNIQUE NOT NULL,
            description TEXT DEFAULT '',
            category TEXT NOT NULL DEFAULT 'Creators',
            rules TEXT DEFAULT '',
            accent_color TEXT NOT NULL DEFAULT '#3b82f6',
            avatar_url TEXT DEFAULT '',
            banner_url TEXT DEFAULT '',
            creator_channel_id TEXT NOT NULL,
            created_at REAL NOT NULL,
            FOREIGN KEY (creator_channel_id) REFERENCES channels(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS community_members (
            community_id TEXT NOT NULL,
            channel_id TEXT NOT NULL,
            role TEXT NOT NULL DEFAULT 'partner',
            joined_at REAL NOT NULL,
            PRIMARY KEY (community_id, channel_id),
            FOREIGN KEY (community_id) REFERENCES communities(id) ON DELETE CASCADE,
            FOREIGN KEY (channel_id) REFERENCES channels(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS community_permission_requests (
            id TEXT PRIMARY KEY,
            community_id TEXT NOT NULL,
            target_channel_id TEXT NOT NULL,
            requested_by_user_id TEXT NOT NULL,
            request_type TEXT NOT NULL,
            proposed_role TEXT NOT NULL DEFAULT 'partner',
            message TEXT DEFAULT '',
            status TEXT NOT NULL DEFAULT 'pending',
            responded_by TEXT,
            responded_at REAL,
            created_at REAL NOT NULL,
            FOREIGN KEY (community_id) REFERENCES communities(id) ON DELETE CASCADE,
            FOREIGN KEY (target_channel_id) REFERENCES channels(id) ON DELETE CASCADE,
            FOREIGN KEY (requested_by_user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS videos (
            id TEXT PRIMARY KEY,
            channel_id TEXT NOT NULL,
            uploader_id TEXT NOT NULL,
            title TEXT NOT NULL,
            description TEXT DEFAULT '',
            category TEXT NOT NULL DEFAULT 'Technology',
            tags TEXT NOT NULL DEFAULT '[]',
            video_type TEXT NOT NULL DEFAULT 'standard',
            video_url TEXT NOT NULL,
            thumbnail_url TEXT NOT NULL,
            duration_sec REAL NOT NULL DEFAULT 0,
            resolution TEXT NOT NULL DEFAULT '1080p',
            chapters TEXT NOT NULL DEFAULT '[]',
            community_id TEXT,
            status TEXT NOT NULL DEFAULT 'pending_review',
            moderation_note TEXT DEFAULT '',
            reviewed_by TEXT,
            reviewed_at REAL,
            views INTEGER NOT NULL DEFAULT 0,
            like_count INTEGER NOT NULL DEFAULT 0,
            dislike_count INTEGER NOT NULL DEFAULT 0,
            comment_count INTEGER NOT NULL DEFAULT 0,
            created_at REAL NOT NULL,
            published_at REAL,
            FOREIGN KEY (channel_id) REFERENCES channels(id) ON DELETE CASCADE,
            FOREIGN KEY (uploader_id) REFERENCES users(id) ON DELETE CASCADE,
            FOREIGN KEY (community_id) REFERENCES communities(id) ON DELETE SET NULL
        );

        CREATE TABLE IF NOT EXISTS video_reactions (
            user_id TEXT NOT NULL,
            video_id TEXT NOT NULL,
            reaction TEXT NOT NULL,
            PRIMARY KEY (user_id, video_id),
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
            FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS subscriptions (
            subscriber_user_id TEXT NOT NULL,
            channel_id TEXT NOT NULL,
            bell_mode TEXT NOT NULL DEFAULT 'all',
            created_at REAL NOT NULL,
            PRIMARY KEY (subscriber_user_id, channel_id),
            FOREIGN KEY (subscriber_user_id) REFERENCES users(id) ON DELETE CASCADE,
            FOREIGN KEY (channel_id) REFERENCES channels(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS comments (
            id TEXT PRIMARY KEY,
            video_id TEXT NOT NULL,
            user_id TEXT NOT NULL,
            channel_id TEXT,
            parent_id TEXT,
            content TEXT NOT NULL,
            like_count INTEGER NOT NULL DEFAULT 0,
            is_pinned INTEGER NOT NULL DEFAULT 0,
            is_hearted INTEGER NOT NULL DEFAULT 0,
            is_hidden INTEGER NOT NULL DEFAULT 0,
            created_at REAL NOT NULL,
            FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
            FOREIGN KEY (channel_id) REFERENCES channels(id) ON DELETE SET NULL
        );

        CREATE TABLE IF NOT EXISTS comment_likes (
            user_id TEXT NOT NULL,
            comment_id TEXT NOT NULL,
            PRIMARY KEY (user_id, comment_id),
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
            FOREIGN KEY (comment_id) REFERENCES comments(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS community_posts (
            id TEXT PRIMARY KEY,
            community_id TEXT NOT NULL,
            channel_id TEXT NOT NULL,
            author_user_id TEXT NOT NULL,
            title TEXT NOT NULL,
            content TEXT NOT NULL,
            linked_video_id TEXT,
            poll_options TEXT,
            like_count INTEGER NOT NULL DEFAULT 0,
            created_at REAL NOT NULL,
            FOREIGN KEY (community_id) REFERENCES communities(id) ON DELETE CASCADE,
            FOREIGN KEY (channel_id) REFERENCES channels(id) ON DELETE CASCADE,
            FOREIGN KEY (author_user_id) REFERENCES users(id) ON DELETE CASCADE,
            FOREIGN KEY (linked_video_id) REFERENCES videos(id) ON DELETE SET NULL
        );

        CREATE TABLE IF NOT EXISTS community_poll_votes (
            post_id TEXT NOT NULL,
            user_id TEXT NOT NULL,
            option_id TEXT NOT NULL,
            PRIMARY KEY (post_id, user_id),
            FOREIGN KEY (post_id) REFERENCES community_posts(id) ON DELETE CASCADE,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS playlists (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            name TEXT NOT NULL,
            is_watch_later INTEGER NOT NULL DEFAULT 0,
            created_at REAL NOT NULL,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS playlist_items (
            playlist_id TEXT NOT NULL,
            video_id TEXT NOT NULL,
            position INTEGER NOT NULL DEFAULT 0,
            added_at REAL NOT NULL,
            PRIMARY KEY (playlist_id, video_id),
            FOREIGN KEY (playlist_id) REFERENCES playlists(id) ON DELETE CASCADE,
            FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS watch_history (
            user_id TEXT NOT NULL,
            video_id TEXT NOT NULL,
            progress_sec REAL NOT NULL DEFAULT 0,
            watched_at REAL NOT NULL,
            PRIMARY KEY (user_id, video_id),
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
            FOREIGN KEY (video_id) REFERENCES videos(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS notifications (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            type TEXT NOT NULL,
            title TEXT NOT NULL,
            message TEXT NOT NULL,
            link TEXT DEFAULT '',
            is_read INTEGER NOT NULL DEFAULT 0,
            created_at REAL NOT NULL,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS moderation_logs (
            id TEXT PRIMARY KEY,
            actor_user_id TEXT NOT NULL,
            action TEXT NOT NULL,
            target_type TEXT NOT NULL,
            target_id TEXT NOT NULL,
            details TEXT DEFAULT '',
            created_at REAL NOT NULL,
            FOREIGN KEY (actor_user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS platform_settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_videos_status_pub ON videos(status, published_at DESC);
        CREATE INDEX IF NOT EXISTS idx_videos_channel ON videos(channel_id);
        CREATE INDEX IF NOT EXISTS idx_comments_video ON comments(video_id, created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read, created_at DESC);
        """
    )

    defaults = {
        "require_moderation_all": "true",
        "auto_approve_head_admin": "false",
        "allow_community_collab": "true",
        "platform_name": "SIGRCMAX Stream",
        "os_banner": "SIGRCMAX OS Media Network v4.0",
    }
    for k, v in defaults.items():
        cur.execute("INSERT OR IGNORE INTO platform_settings (key, value) VALUES (?, ?)", (k, v))

    conn.commit()
    conn.close()
