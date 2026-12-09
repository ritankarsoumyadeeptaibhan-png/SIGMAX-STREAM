# SIGRCMAX Stream — GitHub & Cloud Deployment Guide

## 1. Save to Your Existing GitHub Repository

Open PowerShell in `C:\Users\Admin\.gemini\antigravity\scratch\sigrcmax-stream` and run:

### Option A: Push directly as a branch or commit into your existing repo (keeping existing repo history)
If your existing repository is already on GitHub (replace `YOUR_USERNAME` and `YOUR_REPO` with yours):

```powershell
cd C:\Users\Admin\.gemini\antigravity\scratch\sigrcmax-stream
git init
git checkout -b sigrcmax-stream
git add .
git commit -m "Add SIGRCMAX Stream video platform with upgraded liquid-glass UI"
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO.git
git fetch origin
git push -u origin sigrcmax-stream
```

Then open GitHub and merge the `sigrcmax-stream` branch into `main` (or put it inside a subfolder of your monorepo if preferred).

### Option B: Push straight into an empty or dedicated repository `main`
```powershell
cd C:\Users\Admin\.gemini\antigravity\scratch\sigrcmax-stream
git init
git branch -M main
git add .
git commit -m "SIGRCMAX Stream v4.0"
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO.git
git push -u origin main
```

> `.gitignore` automatically excludes `.venv/`, `__pycache__/`, `*.log`, and `data/` (on first server start, `seed_database()` auto-creates the SQLite DB, avatars, banners, thumbnails, and sample MP4s).

---

## 2. Deploy to Render (Recommended for Full Video Uploads & Persistent SQLite)

Render supports full FastAPI + `uvicorn`, HTTP Range video streaming, large file uploads, and persistent disks.

1. Push your code to GitHub (steps above).
2. Go to [render.com](https://render.com) → **New +** → **Blueprint** (uses `render.yaml`) or **Web Service**.
3. Connect your GitHub repository.
4. Confirm settings (auto-filled by `render.yaml`):
   - **Runtime**: `Python 3`
   - **Build Command**: `pip install -r requirements.txt`
   - **Start Command**: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
   - **Health Check Path**: `/api/health`
5. *(Optional for permanent storage across restarts)*: Add a **Render Disk** mounted at `/var/data` and set environment variable `SIGRCMAX_DATA_DIR=/var/data`.

---

## 3. Deploy to Vercel (`vercel.json` + `api/index.py` Included)

1. Push your code to GitHub.
2. Go to [vercel.com](https://vercel.com) → **Add New Project** → import your GitHub repo.
3. Vercel automatically detects `vercel.json` and `api/index.py`. Click **Deploy**.

### Important Vercel Serverless Caveats
- **Ephemeral `/tmp` storage**: `app/database.py` automatically switches to `/tmp/sigrcmax_data` on read-only filesystems, so demo data resets on cold starts and uploaded videos are not permanently stored.
- **4.5 MB request payload limit & 250 MB function bundle limit**: Large video uploads (> 4.5 MB) and heavy binary Python dependencies (`imageio-ffmpeg`, `numpy`) can hit Vercel serverless limits. Use **Render** for production video hosting and moderation workflows.
