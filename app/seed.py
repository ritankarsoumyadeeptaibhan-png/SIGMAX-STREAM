from .database import get_connection, init_db


def seed_database() -> None:
    """Initialize schema and default platform settings without any preloaded demo data."""
    init_db()
    conn = get_connection()
    conn.executemany(
        "INSERT OR IGNORE INTO platform_settings (key, value) VALUES (?, ?)",
        [
            ("require_moderation_all", "true"),
            ("auto_approve_head_admin", "true"),
        ],
    )
    conn.commit()
    conn.close()


def ensure_seed_video(_filename: str) -> bool:
    """No preloaded seed videos exist in clean SIGMAX Stream."""
    return False


def start_background_media_seed() -> None:
    """No-op: all media is uploaded by real users."""
    return None
