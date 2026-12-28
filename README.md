# SIGRCMAX Stream v5.0 (Final)

**SIGRCMAX Stream** is the flagship social video & creator network built for **SIGRCMAX OS** by **Ritankar Chakraborty** — combining YouTube-familiar video discovery with liquid-glass OS aesthetics, mutual-permission channel communities, and Head-Admin-appointed content moderation.

## Core Features

- **Ambilight Pro Cinema Player**: Real-time canvas ambient glow, interactive chapter ticks & scrub tooltips, double-click `-5s/+5s` seek ripples, playback speed, loop, **Frame Capture (PNG)**, **Lights Out Focus Mode**, **Native Picture-in-Picture**, **Miniplayer**, **Theater Mode**, **Autoplay Up Next countdown**, and keyboard shortcuts (`Space/K`, `←/→`, `J/L`, `F`, `T`, `M`, `?`).
- **Floating Live Reactions & Threaded Comments**: Live animated reaction particles (`🔥`, `⚡`, `👏`, `❤️`) over the player, **1-click Timestamp insertion**, **Top / Newest sorting**, creator hearts, comment pinning, and nested replies.
- **Share at Timestamp**: Share modal with optional `"Start video at MM:SS"` link generation.
- **SigmaClips (Vertical Shorts)**: Full-height vertical clip player with Ambilight halo, `↑/↓` keyboard navigation, Watch Later, Like, Subscribe, and Share.
- **Real Creator Channels**: Create and customize channels (`Edit Channel`), upload avatars/banners, browse with live search & category filters, and manage subscriptions with notification bell modes.
- **Mutual-Permission Creator Communities**: Channels collaborate inside multi-channel guilds strictly by explicit mutual permission (invite / join request inbox), with community feeds, polls, and linked uploads.
- **Creator Studio**: Drag-and-drop video upload with live progress bar, **built-in in-browser WebM studio clip recorder**, approval status tracker, resubmit & delete controls.
- **Moderation Command Center & Head Admin Council**: Every upload passes through the Moderator Team queue before going public. The Head Admin (`head_admin`) appoints/revokes Moderators and Admins, verifies channels, and configures platform moderation policy.
- **OS Navigation**: **Dynamic Island** status pill, **Command Palette (`Ctrl+K`)**, global search (`/`), **Dark Obsidian / Arctic Frost** themes, mobile floating **OS Dock**, and **Watch History / Liked / Playlists** management (`Clear Watch History` & standalone playlist creation).
- **Locked Authentication & Server-Side Role Codes**: Instant 1-click account switching is permanently disabled (`403`). Role codes are verified strictly server-side using constant-time `secrets.compare_digest` (configurable via `SIGRCMAX_CODE_HEAD`, `SIGRCMAX_CODE_ADMIN`, `SIGRCMAX_CODE_MOD`, `SIGRCMAX_CODE_VERIFIED`).

## Local Setup

```powershell
cd C:\Users\Admin\.gemini\antigravity\scratch\sigrcmax-stream
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Open **http://127.0.0.1:8000**. On first start, the database and sample media auto-seed instantly (thumbnails/avatars immediately; MP4 streams pre-warm in the background and generate on demand).

## Run Tests

```powershell
.\.venv\Scripts\python.exe -m pytest tests/ -v
```

## Cloud Deployment

See [DEPLOY.md](./DEPLOY.md) for **GitHub**, **Render** (`render.yaml`, recommended for persistent disk & video uploads), and **Vercel** (`vercel.json`, `api/index.py`) setup instructions.
