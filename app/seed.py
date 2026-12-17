import json
import threading
import time
import uuid

from .database import VIDEOS_DIR, get_connection, hash_password, init_db
from .media_gen import (
    generate_avatar_png,
    generate_banner_png,
    generate_motion_video_and_thumb,
    generate_thumbnail_png,
)

_BG_SEED_STARTED = False
_BG_SEED_LOCK = threading.Lock()


def _get_seed_video_specs():
    return [
        {
            "id": "vid_os_launch",
            "channel_id": "ch_core",
            "uploader_id": "user_head",
            "title": "SIGRCMAX OS 4.0 Keynote: Liquid Glass, Dynamic Island & Quantum File Universe",
            "description": "Welcome to the future of web operating systems. In this flagship showcase, we break down how SIGRCMAX OS outperforms legacy mobile and desktop OS architectures with zero-latency liquid glass compositing, Project Capsules, and the new SIGRCMAX Stream social media network.\n\nChapters:\n00:00 Quantum Boot & Architecture\n00:03 Dynamic Island & Smart Shelf\n00:06 SIGRCMAX Stream Ecosystem",
            "category": "SIGRCMAX OS",
            "tags": ["SIGRCMAX OS", "Liquid Glass", "Keynote", "Operating System"],
            "video_type": "standard",
            "file": "sigrcmax_os_keynote.mp4",
            "thumb": "sigrcmax_os_keynote.png",
            "c1": "#06b6d4",
            "c2": "#3b82f6",
            "badge": "4K • OFFICIAL KEYNOTE",
            "duration": 9.0,
            "vertical": False,
            "freq": 196.0,
            "chapters": [{"time": 0, "title": "Quantum Boot & Kernel"}, {"time": 3, "title": "Liquid Glass Compositor"}, {"time": 6, "title": "SIGRCMAX Stream Launch"}],
            "community_id": "com_guild",
            "status": "approved",
            "reviewed_by": "user_head",
            "views": 184200,
            "likes": 19400,
            "dislikes": 112,
            "age": 86400 * 6,
        },
        {
            "id": "vid_neural_ui",
            "channel_id": "ch_nova",
            "uploader_id": "user_nova",
            "title": "Building 120fps Reactive Glassmorphism & Ambient Cinema Shaders",
            "description": "How we engineered real-time Ambilight frame sampling and GPU-accelerated spring physics so every video card and watch canvas feels alive.",
            "category": "Technology",
            "tags": ["UI Engineering", "Shaders", "Motion", "SIGRCMAX"],
            "video_type": "standard",
            "file": "neural_ui_glass.mp4",
            "thumb": "neural_ui_glass.png",
            "c1": "#8b5cf6",
            "c2": "#06b6d4",
            "badge": "TECH DEEP DIVE",
            "duration": 8.0,
            "vertical": False,
            "freq": 246.94,
            "chapters": [{"time": 0, "title": "Color Field Extraction"}, {"time": 4, "title": "60fps Canvas Pipeline"}],
            "community_id": "com_guild",
            "status": "approved",
            "reviewed_by": "user_head",
            "views": 92450,
            "likes": 8720,
            "dislikes": 64,
            "age": 86400 * 4,
        },
        {
            "id": "vid_cyber_horizon",
            "channel_id": "ch_kael",
            "uploader_id": "user_kael",
            "title": "Neon Horizon: A Volumetric Sci-Fi Micro-Film Crafted in SIGRCMAX",
            "description": "Shot and synthesized in collaboration with Flux Synth Audio. Turn on Cinema Ambient Glow and headphones for the full spatial experience.",
            "category": "Cinema",
            "tags": ["Sci-Fi", "Cinema", "Volumetric", "Short Film"],
            "video_type": "standard",
            "file": "neon_horizon_film.mp4",
            "thumb": "neon_horizon_film.png",
            "c1": "#f97316",
            "c2": "#ec4899",
            "badge": "CINEMA PREMIERE",
            "duration": 9.0,
            "vertical": False,
            "freq": 174.61,
            "chapters": [{"time": 0, "title": "Orbital Signal"}, {"time": 5, "title": "Atmospheric Entry"}],
            "community_id": "com_cinema",
            "status": "approved",
            "reviewed_by": "user_nova",
            "views": 67310,
            "likes": 7150,
            "dislikes": 45,
            "age": 86400 * 3,
        },
        {
            "id": "vid_spatial_synth",
            "channel_id": "ch_flux",
            "uploader_id": "user_elena",
            "title": "Harmonic Orbit: Generative Ambient Synthesizer Session [Live Audio]",
            "description": "Pure harmonic synthesis mixed with real-time waveform telemetry. Ideal focus soundtrack for late-night coding inside SIGRCMAX OS.",
            "category": "Music & Audio",
            "tags": ["Synth", "Ambient", "Focus", "Spatial Audio"],
            "video_type": "standard",
            "file": "harmonic_orbit_synth.mp4",
            "thumb": "harmonic_orbit_synth.png",
            "c1": "#10b981",
            "c2": "#0ea5e9",
            "badge": "SPATIAL AUDIO",
            "duration": 10.0,
            "vertical": False,
            "freq": 220.0,
            "chapters": [{"time": 0, "title": "Sub-Harmonic Warmup"}, {"time": 5, "title": "Resonant Bloom"}],
            "community_id": "com_cinema",
            "status": "approved",
            "reviewed_by": "user_nova",
            "views": 41890,
            "likes": 4910,
            "dislikes": 19,
            "age": 86400 * 2,
        },
        {
            "id": "vid_quantum_design",
            "channel_id": "ch_quant",
            "uploader_id": "user_nova",
            "title": "Why SIGRCMAX Design Destroys Legacy Mobile & Desktop Layouts",
            "description": "Comparing spatial affordances, typography scale, capsule workflows, and permission-first creator communities.",
            "category": "Design & 3D",
            "tags": ["UX", "Design System", "SIGRCMAX", "Typography"],
            "video_type": "standard",
            "file": "quantum_design_systems.mp4",
            "thumb": "quantum_design_systems.png",
            "c1": "#3b82f6",
            "c2": "#a855f7",
            "badge": "DESIGN CRAFT",
            "duration": 8.0,
            "vertical": False,
            "freq": 261.63,
            "chapters": [{"time": 0, "title": "Spatial Grid Rules"}, {"time": 4, "title": "Micro-Interactions"}],
            "community_id": "com_guild",
            "status": "approved",
            "reviewed_by": "user_head",
            "views": 53200,
            "likes": 5440,
            "dislikes": 38,
            "age": 86400 * 1.5,
        },
        {
            "id": "vid_mod_ethics",
            "channel_id": "ch_core",
            "uploader_id": "user_head",
            "title": "Inside SIGRCMAX Moderation: Creator-Selected Guardians & Zero-Slop Feeds",
            "description": "Why every single upload on SIGRCMAX Stream passes through our Head-Appointed Moderator Team before going public — preserving high signal and authentic creators.",
            "category": "SIGRCMAX OS",
            "tags": ["Moderation", "Community Safety", "Creators", "Governance"],
            "video_type": "standard",
            "file": "sigrcmax_moderation_manifesto.mp4",
            "thumb": "sigrcmax_moderation_manifesto.png",
            "c1": "#0ea5e9",
            "c2": "#10b981",
            "badge": "GOVERNANCE BRIEF",
            "duration": 8.0,
            "vertical": False,
            "freq": 293.66,
            "chapters": [{"time": 0, "title": "Why Human Moderators"}, {"time": 4, "title": "Head Admin Council"}],
            "community_id": "com_guild",
            "status": "approved",
            "reviewed_by": "user_head",
            "views": 78900,
            "likes": 9120,
            "dislikes": 51,
            "age": 86400 * 1.0,
        },
        {
            "id": "short_1",
            "channel_id": "ch_nova",
            "uploader_id": "user_nova",
            "title": "60-Second Quantum Dock Gesture Trick in SIGRCMAX OS #Shorts",
            "description": "Swipe, snap, and multitask faster than any mobile OS.",
            "category": "SIGRCMAX OS",
            "tags": ["Shorts", "SigmaClips", "Tips"],
            "video_type": "short",
            "file": "short_quantum_dock.mp4",
            "thumb": "short_quantum_dock.png",
            "c1": "#06b6d4",
            "c2": "#a855f7",
            "badge": "SIGMACLIP",
            "duration": 6.0,
            "vertical": True,
            "freq": 329.63,
            "chapters": [],
            "community_id": "com_guild",
            "status": "approved",
            "reviewed_by": "user_head",
            "views": 124500,
            "likes": 15200,
            "dislikes": 89,
            "age": 86400 * 1.2,
        },
        {
            "id": "short_2",
            "channel_id": "ch_kael",
            "uploader_id": "user_kael",
            "title": "Procedural Laser Grid Shader in 15 Lines #Shorts",
            "description": "Quick shader breakdown for our Neural Cinema Collective partners.",
            "category": "Design & 3D",
            "tags": ["Shorts", "Shaders", "Cinema"],
            "video_type": "short",
            "file": "short_laser_shader.mp4",
            "thumb": "short_laser_shader.png",
            "c1": "#f59e0b",
            "c2": "#ef4444",
            "badge": "SIGMACLIP",
            "duration": 6.0,
            "vertical": True,
            "freq": 392.0,
            "chapters": [],
            "community_id": "com_cinema",
            "status": "approved",
            "reviewed_by": "user_nova",
            "views": 89400,
            "likes": 10340,
            "dislikes": 40,
            "age": 3600 * 18,
        },
        {
            "id": "vid_pending_1",
            "channel_id": "ch_kael",
            "uploader_id": "user_kael",
            "title": "Chrono-Shift: Unreleased Episode 2 Preview [Awaiting Mod Approval]",
            "description": "Submitted to the SIGRCMAX Moderator Team for quality and community review before public premiere.",
            "category": "Cinema",
            "tags": ["Preview", "Sci-Fi", "Awaiting Review"],
            "video_type": "standard",
            "file": "pending_chrono_shift.mp4",
            "thumb": "pending_chrono_shift.png",
            "c1": "#ec4899",
            "c2": "#6366f1",
            "badge": "PENDING MODERATION",
            "duration": 7.0,
            "vertical": False,
            "freq": 277.18,
            "chapters": [{"time": 0, "title": "Opening Sequence"}, {"time": 4, "title": "Warp Finale"}],
            "community_id": "com_cinema",
            "status": "pending_review",
            "reviewed_by": None,
            "views": 0,
            "likes": 0,
            "dislikes": 0,
            "age": 1800,
        },
        {
            "id": "vid_pending_2",
            "channel_id": "ch_flux",
            "uploader_id": "user_elena",
            "title": "Sub-Zero Pulse: Spatial Drum & Bass Stem Walkthrough",
            "description": "Full modular patch walkthrough submitted for moderator verification.",
            "category": "Music & Audio",
            "tags": ["Modular", "Audio", "Tutorial"],
            "video_type": "standard",
            "file": "pending_subzero_pulse.mp4",
            "thumb": "pending_subzero_pulse.png",
            "c1": "#14b8a6",
            "c2": "#eab308",
            "badge": "PENDING MODERATION",
            "duration": 7.0,
            "vertical": False,
            "freq": 164.81,
            "chapters": [{"time": 0, "title": "Oscillator Bank"}, {"time": 4, "title": "Reverb Matrix"}],
            "community_id": None,
            "status": "pending_review",
            "reviewed_by": None,
            "views": 0,
            "likes": 0,
            "dislikes": 0,
            "age": 900,
        },
    ]


def ensure_seed_video(filename: str) -> bool:
    """Generate a single seed MP4 on demand if not yet pre-warmed."""
    for spec in _get_seed_video_specs():
        if spec["file"] == filename:
            generate_motion_video_and_thumb(
                video_filename=spec["file"],
                thumb_filename=spec["thumb"],
                title=spec["title"],
                channel_label=spec["channel_id"].replace("ch_", "@"),
                badge=spec["badge"],
                c1_hex=spec["c1"],
                c2_hex=spec["c2"],
                duration_sec=spec["duration"],
                vertical=spec["vertical"],
                base_freq=spec["freq"],
            )
            return True
    return False


def start_background_media_seed() -> None:
    """Pre-warm seed MP4 files in a daemon thread after HTTP server is already live."""
    global _BG_SEED_STARTED
    with _BG_SEED_LOCK:
        if _BG_SEED_STARTED:
            return
        _BG_SEED_STARTED = True

    def _worker() -> None:
        for spec in _get_seed_video_specs():
            target = VIDEOS_DIR / spec["file"]
            if target.exists() and target.stat().st_size > 1024:
                continue
            try:
                ensure_seed_video(spec["file"])
            except Exception:
                pass

    threading.Thread(target=_worker, daemon=True, name="sigrcmax-media-seed").start()


def seed_database() -> None:
    init_db()
    conn = get_connection()
    cur = conn.cursor()

    existing_users = cur.execute("SELECT COUNT(*) FROM users").fetchone()[0]
    if existing_users > 0:
        conn.close()
        return

    now = time.time()

    # Avatars
    av_head = generate_avatar_png("u_head.png", "ΣH", "#06b6d4", "#3b82f6")
    av_nova = generate_avatar_png("u_nova.png", "NV", "#8b5cf6", "#ec4899")
    av_kael = generate_avatar_png("u_kael.png", "KO", "#f59e0b", "#ef4444")
    av_elena = generate_avatar_png("u_elena.png", "EF", "#10b981", "#06b6d4")

    ch_av_core = generate_avatar_png("ch_core.png", "Σ", "#06b6d4", "#6366f1")
    ch_av_nova = generate_avatar_png("ch_nova.png", "NC", "#7c3aed", "#06b6d4")
    ch_av_kael = generate_avatar_png("ch_kael.png", "KC", "#f97316", "#db2777")
    ch_av_flux = generate_avatar_png("ch_flux.png", "FS", "#10b981", "#3b82f6")
    ch_av_quant = generate_avatar_png("ch_quant.png", "QD", "#0ea5e9", "#8b5cf6")

    com_av_guild = generate_avatar_png("com_guild.png", "SG", "#06b6d4", "#8b5cf6")
    com_av_cinema = generate_avatar_png("com_cinema.png", "NC", "#f59e0b", "#ec4899")

    # Banners
    bn_core = generate_banner_png("bn_core.png", "SIGRCMAX CORE", "Official Operating System & Next-Gen Architecture Channel", "#06b6d4", "#3b82f6")
    bn_nova = generate_banner_png("bn_nova.png", "NOVACRAFT AI LABS", "Quantum UI, Neural Interfaces & System Engineering", "#8b5cf6", "#06b6d4")
    bn_kael = generate_banner_png("bn_kael.png", "KAEL CINEMA LAB", "Futuristic Visual Storytelling & Motion Graphics", "#f97316", "#ec4899")
    bn_flux = generate_banner_png("bn_flux.png", "FLUX SYNTH AUDIO", "Spatial Soundtracks, Ambient Synthesis & Creative Code", "#10b981", "#0ea5e9")
    bn_quant = generate_banner_png("bn_quant.png", "QUANTUM DESIGN STUDIO", "Liquid Glass Systems & Holographic Interaction Design", "#3b82f6", "#a855f7")

    com_bn_guild = generate_banner_png("com_bn_guild.png", "SIGRCMAX CREATORS GUILD", "Verified Multi-Channel OS Builders & Pioneers Collective", "#06b6d4", "#6366f1")
    com_bn_cinema = generate_banner_png("com_bn_cinema.png", "NEURAL CINEMA COLLECTIVE", "Collaborative Filmmakers, Sound Designers & 3D Artists", "#f59e0b", "#db2777")

    # 1. Users (Head Admin + Selected Moderator + Independent Creators)
    users = [
        (
            "user_head",
            "sigrcmax_head",
            "founder@sigrcmax.os",
            "SIGRCMAX Founder (Head)",
            hash_password("sigrcmax"),
            av_head,
            "head_admin",
            json.dumps({
                "approve_videos": True,
                "reject_videos": True,
                "moderate_comments": True,
                "review_communities": True,
                "appoint_moderators": True,
            }),
            None,
            now - 86400 * 30,
            "Head of SIGRCMAX OS & SIGRCMAX Stream. Appoints the Moderation Team and shapes platform governance.",
            now - 86400 * 30,
        ),
        (
            "user_nova",
            "novavance",
            "nova@sigrcmax.os",
            "Nova Vance",
            hash_password("nova123"),
            av_nova,
            "moderator",
            json.dumps({
                "approve_videos": True,
                "reject_videos": True,
                "moderate_comments": True,
                "review_communities": True,
            }),
            "user_head",
            now - 86400 * 14,
            "Selected Lead Moderator & Creator of NovaCraft AI Labs.",
            now - 86400 * 25,
        ),
        (
            "user_kael",
            "kaelorion",
            "kael@sigrcmax.os",
            "Kael Orion",
            hash_password("kael123"),
            av_kael,
            "creator",
            json.dumps({}),
            None,
            None,
            "Independent filmmaker & motion designer building on SIGRCMAX Stream.",
            now - 86400 * 20,
        ),
        (
            "user_elena",
            "elenaflux",
            "elena@sigrcmax.os",
            "Elena Flux",
            hash_password("elena123"),
            av_elena,
            "creator",
            json.dumps({}),
            None,
            None,
            "Audio architect & soundscapes creator.",
            now - 86400 * 18,
        ),
    ]
    cur.executemany(
        """
        INSERT INTO users (
            id, username, email, display_name, password_hash, avatar_url,
            role, mod_permissions, appointed_by, appointed_at, bio, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        users,
    )

    # Default Watch Later playlists
    for uid in ("user_head", "user_nova", "user_kael", "user_elena"):
        cur.execute(
            "INSERT INTO playlists (id, user_id, name, is_watch_later, created_at) VALUES (?, ?, ?, 1, ?)",
            (f"wl_{uid}", uid, "Watch Later", now),
        )

    # 2. Channels
    channels = [
        ("ch_core", "user_head", "SIGRCMAX Core", "@sigrcmax_core", "Official SIGRCMAX OS announcements, kernel deep dives, and next-gen desktop computing.", "SIGRCMAX OS", ch_av_core, bn_core, "#06b6d4", 1, 1, 148200, now - 86400 * 29),
        ("ch_nova", "user_nova", "NovaCraft AI", "@novacraft", "Exploring neural interfaces, automated workflows, and high-craft software architecture inside SIGRCMAX OS.", "AI & Science", ch_av_nova, bn_nova, "#8b5cf6", 1, 0, 84500, now - 86400 * 24),
        ("ch_kael", "user_kael", "Kael Cinema Lab", "@kaelcinema", "Cinematic sci-fi shorts, volumetric shaders, and procedural motion design.", "Cinema", ch_av_kael, bn_kael, "#f97316", 1, 0, 52900, now - 86400 * 19),
        ("ch_flux", "user_elena", "Flux Synth Audio", "@fluxsynth", "Modular synthesis, spatial soundtracks, and real-time audio reactive visuals.", "Music & Audio", ch_av_flux, bn_flux, "#10b981", 0, 0, 31400, now - 86400 * 17),
        ("ch_quant", "user_nova", "Quantum Design Studio", "@quantumdesign", "Liquid glass UI motion patterns, typography, and futuristic OS component engineering.", "Design & 3D", ch_av_quant, bn_quant, "#3b82f6", 1, 0, 41200, now - 86400 * 12),
    ]
    cur.executemany(
        """
        INSERT INTO channels (
            id, owner_id, name, handle, description, category, avatar_url, banner_url,
            accent_color, verified, is_official, subscriber_count, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        channels,
    )

    # 3. Communities (Real channel collaboration with permission!)
    communities = [
        (
            "com_guild",
            "SIGRCMAX Creators Guild",
            "@sigrcmax_guild",
            "Official alliance of SIGRCMAX OS builders, interface engineers, and core technical storytellers. Partner channels collaborate with explicit permission.",
            "SIGRCMAX OS",
            "1. Every channel joins by explicit mutual permission.\n2. Respect moderator guidelines on all linked uploads.\n3. Share engineering breakdowns and open feedback.",
            "#06b6d4",
            com_av_guild,
            com_bn_guild,
            "ch_core",
            now - 86400 * 15,
        ),
        (
            "com_cinema",
            "Neural Cinema Collective",
            "@neural_cinema",
            "A cross-channel creative studio uniting visual filmmakers and spatial audio producers to co-release audiovisual experiences.",
            "Cinema & Audio",
            "1. Co-creators must retain original attribution.\n2. All premiere videos require SIGRCMAX moderation approval.\n3. Constructive craft critique only.",
            "#f59e0b",
            com_av_cinema,
            com_bn_cinema,
            "ch_kael",
            now - 86400 * 10,
        ),
    ]
    cur.executemany(
        """
        INSERT INTO communities (
            id, name, handle, description, category, rules, accent_color,
            avatar_url, banner_url, creator_channel_id, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        communities,
    )

    cur.executemany(
        "INSERT INTO community_members (community_id, channel_id, role, joined_at) VALUES (?, ?, ?, ?)",
        [
            ("com_guild", "ch_core", "founder", now - 86400 * 15),
            ("com_guild", "ch_nova", "co_creator", now - 86400 * 13),
            ("com_guild", "ch_quant", "partner", now - 86400 * 11),
            ("com_cinema", "ch_kael", "founder", now - 86400 * 10),
            ("com_cinema", "ch_flux", "co_creator", now - 86400 * 8),
        ],
    )

    # Pending Permission Requests so user can immediately experience accepting/declining!
    cur.executemany(
        """
        INSERT INTO community_permission_requests (
            id, community_id, target_channel_id, requested_by_user_id,
            request_type, proposed_role, message, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)
        """,
        [
            (
                "req_1",
                "com_cinema",
                "ch_nova",
                "user_kael",
                "invite_channel",
                "co_creator",
                "Hey Nova! We'd love NovaCraft AI's permission to co-create inside Neural Cinema Collective for our upcoming AI visual series.",
                now - 7200,
            ),
            (
                "req_2",
                "com_guild",
                "ch_flux",
                "user_elena",
                "join_request",
                "partner",
                "Flux Synth Audio would love permission to join SIGRCMAX Creators Guild and design spatial OS audio packs with the team!",
                now - 3600,
            ),
        ],
    )

    # 4. Generate crisp thumbnails immediately (<0.2s); MP4s encode lazily/in background
    video_specs = _get_seed_video_specs()

    for spec in video_specs:
        t_url, res = generate_thumbnail_png(
            thumb_filename=spec["thumb"],
            title=spec["title"],
            channel_label=spec["channel_id"].replace("ch_", "@"),
            badge=spec["badge"],
            c1_hex=spec["c1"],
            c2_hex=spec["c2"],
            vertical=spec["vertical"],
        )
        v_url = f"/media/videos/{spec['file']}"
        dur = spec["duration"]
        created = now - spec["age"]
        pub = created + 120 if spec["status"] == "approved" else None
        rev_at = pub if spec["status"] == "approved" else None
        mod_note = "Verified & approved by SIGRCMAX Moderation Team." if spec["status"] == "approved" else ""

        cur.execute(
            """
            INSERT INTO videos (
                id, channel_id, uploader_id, title, description, category, tags, video_type,
                video_url, thumbnail_url, duration_sec, resolution, chapters, community_id,
                status, moderation_note, reviewed_by, reviewed_at,
                views, like_count, dislike_count, comment_count, created_at, published_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                spec["id"],
                spec["channel_id"],
                spec["uploader_id"],
                spec["title"],
                spec["description"],
                spec["category"],
                json.dumps(spec["tags"]),
                spec["video_type"],
                v_url,
                t_url,
                dur,
                res,
                json.dumps(spec["chapters"]),
                spec["community_id"],
                spec["status"],
                mod_note,
                spec["reviewed_by"],
                rev_at,
                spec["views"],
                spec["likes"],
                spec["dislikes"],
                0,
                created,
                pub,
            ),
        )

    # 5. Seed Comments (pinned, hearted, replies, timestamps)
    comments = [
        ("c_1", "vid_os_launch", "user_nova", "ch_nova", None, "00:03 The Liquid Glass compositor in SIGRCMAX OS 4.0 looks smoother than anything on desktop or mobile right now!", 428, 1, 1, 0, now - 86400 * 5),
        ("c_2", "vid_os_launch", "user_kael", "ch_kael", "c_1", "Totally agree — and having native SIGRCMAX Stream integration with real creator moderation is a game changer.", 94, 0, 1, 0, now - 86400 * 4.8),
        ("c_3", "vid_os_launch", "user_elena", "ch_flux", None, "00:06 Can't wait to release spatial audio packs through our Creators Guild collaboration!", 152, 0, 0, 0, now - 86400 * 3),
        ("c_4", "vid_neural_ui", "user_head", "ch_core", None, "Brilliant engineering breakdown, Nova. Proud to have NovaCraft AI on the Lead Moderation Team.", 310, 1, 1, 0, now - 86400 * 3.5),
        ("c_5", "vid_cyber_horizon", "user_elena", "ch_flux", None, "00:05 Mixing the spatial synth pulse right at Atmospheric Entry gave me chills!", 87, 1, 1, 0, now - 86400 * 2.5),
    ]
    cur.executemany(
        """
        INSERT INTO comments (
            id, video_id, user_id, channel_id, parent_id, content,
            like_count, is_pinned, is_hearted, is_hidden, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        comments,
    )

    for vid in ("vid_os_launch", "vid_neural_ui", "vid_cyber_horizon"):
        cnt = cur.execute("SELECT COUNT(*) FROM comments WHERE video_id = ? AND is_hidden = 0", (vid,)).fetchone()[0]
        cur.execute("UPDATE videos SET comment_count = ? WHERE id = ?", (cnt, vid))

    # 6. Seed Subscriptions
    cur.executemany(
        "INSERT INTO subscriptions (subscriber_user_id, channel_id, bell_mode, created_at) VALUES (?, ?, ?, ?)",
        [
            ("user_head", "ch_nova", "all", now - 86400 * 10),
            ("user_head", "ch_kael", "all", now - 86400 * 9),
            ("user_nova", "ch_core", "all", now - 86400 * 20),
            ("user_nova", "ch_kael", "personalized", now - 86400 * 7),
            ("user_kael", "ch_core", "all", now - 86400 * 15),
            ("user_kael", "ch_flux", "all", now - 86400 * 10),
        ],
    )

    # 7. Seed Community Posts & Interactive Polls
    poll_1 = json.dumps([
        {"id": "opt_1", "text": "Quantum 3D File Explorer Integration", "votes": 412},
        {"id": "opt_2", "text": "Live Co-Streaming Between Partner Channels", "votes": 589},
        {"id": "opt_3", "text": "Custom Shader Thumbnails Studio", "votes": 276},
    ])
    cur.executemany(
        """
        INSERT INTO community_posts (
            id, community_id, channel_id, author_user_id, title, content,
            linked_video_id, poll_options, like_count, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        [
            (
                "post_1",
                "com_guild",
                "ch_core",
                "user_head",
                "Welcome to the Official SIGRCMAX Creators Guild!",
                "Every channel in this Guild accepted an explicit mutual collaboration invite. What multi-channel OS feature should our partner channels build next?",
                "vid_os_launch",
                poll_1,
                342,
                now - 86400 * 4,
            ),
            (
                "post_2",
                "com_guild",
                "ch_nova",
                "user_nova",
                "New Ambilight Watch Engine Benchmark Results",
                "We just pushed our reactive cinema canvas guide live after passing SIGRCMAX moderation. Drop your custom theme palettes below!",
                "vid_neural_ui",
                None,
                168,
                now - 86400 * 2,
            ),
            (
                "post_3",
                "com_cinema",
                "ch_kael",
                "user_kael",
                "Neon Horizon Behind-the-Scenes Collab with Flux Synth Audio",
                "Asking Flux Synth Audio permission to co-score Episode 1 transformed the entire atmosphere. Episode 2 preview is currently in the Moderator Review Queue!",
                "vid_cyber_horizon",
                None,
                214,
                now - 86400 * 1.5,
            ),
        ],
    )

    # 8. Seed Moderation Audit Logs & Notifications
    cur.executemany(
        """
        INSERT INTO moderation_logs (id, actor_user_id, action, target_type, target_id, details, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        [
            ("log_1", "user_head", "APPOINT_MODERATOR", "user", "user_nova", "Appointed Nova Vance (@novavance) as App Moderator with video, comment & community review permissions.", now - 86400 * 14),
            ("log_2", "user_nova", "APPROVE_VIDEO", "video", "vid_cyber_horizon", "Approved 'Neon Horizon' by @kaelcinema after safety & 1080p audio verification.", now - 86400 * 3),
            ("log_3", "user_head", "APPROVE_VIDEO", "video", "vid_neural_ui", "Approved 'Building 120fps Reactive Glassmorphism' by @novacraft.", now - 86400 * 4),
        ],
    )

    cur.executemany(
        """
        INSERT INTO notifications (id, user_id, type, title, message, link, is_read, created_at)
        VALUES (?, ?, ?, ?, ?, ?, 0, ?)
        """,
        [
            ("n_1", "user_head", "moderation_pending", "2 Videos Awaiting Moderation", "Kael Cinema Lab & Flux Synth Audio uploaded new content pending review.", "#/moderation", now - 900),
            ("n_2", "user_head", "permission_request", "Guild Permission Request", "Flux Synth Audio asked permission to join SIGRCMAX Creators Guild.", "#/communities", now - 3600),
            ("n_3", "user_nova", "permission_invite", "Community Collaboration Invite", "Kael Cinema Lab asked your permission to co-create in Neural Cinema Collective.", "#/communities", now - 7200),
            ("n_4", "user_nova", "moderation_pending", "Moderation Queue Active", "2 creator uploads are waiting for Moderator Team inspection.", "#/moderation", now - 900),
        ],
    )

    conn.commit()
    conn.close()
