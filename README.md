# SIGMAX Stream

**SIGMAX Stream** is a clean, YouTube-inspired social video & creator platform built by **Ritankar Chakraborty** — starting completely blank with zero preloaded demo content.

## Features

- **Clean Modern UI**: Minimal liquid-glass layout with Dark / Light themes, responsive sidebar, mobile bottom dock, and `Ctrl+K` Command Palette (`/` to search).
- **Real Accounts & Role Access Codes**: No 1-click account switching (`403` locked). Role access codes are verified strictly server-side (`SIGMAX_CODE_HEAD`, `SIGMAX_CODE_ADMIN`, `SIGMAX_CODE_MOD`, `SIGMAX_CODE_VERIFIED`).
- **Real Channels & Editing**: Create channels, upload custom avatars/banners, edit channel details, search/filter the channel directory, and subscribe with notification preferences.
- **Creator Studio & Moderation Queue**: Upload real video files or record WebM clips in-browser; every upload enters the Moderator Queue until approved by the Head Admin or appointed Moderator Team.
- **Pro Player & Engagement**: Ambilight glow, chapters, scrub tooltips, double-click seek ripples, playback speed, loop, Frame Capture (PNG), Lights Out Focus Mode, Native PiP, Miniplayer, Autoplay countdown, floating live reactions, threaded comments with 1-click timestamps & Top/Newest sort, and Share at timestamp.
- **SigmaClips (Shorts)**: Vertical clip player with `↑/↓` keyboard shortcuts, Watch Later, Like, Subscribe, and Share.
- **Mutual-Permission Communities**: Multi-channel alliances with explicit invite / join-request permission workflows, feeds, and polls.
- **Library**: Subscriptions feed, Watch History (with Clear History), Liked Videos, and custom Playlists.

## Run Locally

```powershell
cd C:\Users\Admin\.gemini\antigravity\scratch\sigrcmax-stream
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Open **http://127.0.0.1:8000**.

## Test

```powershell
.\.venv\Scripts\python.exe -m pytest tests/ -v
```
