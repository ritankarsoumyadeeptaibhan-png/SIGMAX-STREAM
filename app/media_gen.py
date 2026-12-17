import math
import os
import subprocess
import threading
import wave
from pathlib import Path
from typing import Dict, Tuple

import imageio_ffmpeg
import numpy as np
from PIL import Image, ImageDraw, ImageFont

from .database import AVATARS_DIR, BANNERS_DIR, THUMBNAILS_DIR, VIDEOS_DIR

_VIDEO_LOCKS: Dict[str, threading.Lock] = {}
_LOCKS_GUARD = threading.Lock()


def _lock_for_video(filename: str) -> threading.Lock:
    with _LOCKS_GUARD:
        if filename not in _VIDEO_LOCKS:
            _VIDEO_LOCKS[filename] = threading.Lock()
        return _VIDEO_LOCKS[filename]


def _get_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidates = [
        # Windows
        "C:/Windows/Fonts/segoeuib.ttf" if bold else "C:/Windows/Fonts/segoeui.ttf",
        "C:/Windows/Fonts/arialbd.ttf" if bold else "C:/Windows/Fonts/arial.ttf",
        # Linux (Render / Ubuntu / Debian)
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
    ]
    for path in candidates:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size=size)
            except Exception:
                pass
    try:
        return ImageFont.load_default(size=size)
    except TypeError:
        return ImageFont.load_default()


def _hex_to_rgb(hex_color: str) -> Tuple[int, int, int]:
    h = hex_color.lstrip("#")
    if len(h) != 6:
        return (6, 182, 212)
    return tuple(int(h[i : i + 2], 16) for i in (0, 2, 4))  # type: ignore


def generate_avatar_png(filename: str, initials: str, primary_hex: str, secondary_hex: str) -> str:
    out_path = AVATARS_DIR / filename
    if out_path.exists():
        return f"/media/avatars/{filename}"

    size = 256
    c1 = np.array(_hex_to_rgb(primary_hex), dtype=np.float32)
    c2 = np.array(_hex_to_rgb(secondary_hex), dtype=np.float32)
    y, x = np.mgrid[0:size, 0:size].astype(np.float32) / size
    t = np.clip((x * 0.65 + y * 0.65) / 1.3, 0.0, 1.0)[..., None]
    arr = (c1 * (1.0 - t) + c2 * t).astype(np.uint8)
    img = Image.fromarray(arr, mode="RGB").convert("RGBA")

    overlay = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)
    draw.ellipse((16, 16, size - 16, size - 16), outline=(255, 255, 255, 95), width=4)
    draw.ellipse((42, 42, size - 42, size - 42), fill=(6, 10, 20, 75))
    img = Image.alpha_composite(img, overlay)

    draw = ImageDraw.Draw(img)
    font = _get_font(92, bold=True)
    bbox = draw.textbbox((0, 0), initials, font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    draw.text(((size - tw) / 2 - bbox[0], (size - th) / 2 - bbox[1]), initials, fill=(255, 255, 255, 245), font=font)
    img.convert("RGB").save(out_path, format="PNG", optimize=True)
    return f"/media/avatars/{filename}"


def generate_banner_png(filename: str, title: str, subtitle: str, c1_hex: str, c2_hex: str) -> str:
    out_path = BANNERS_DIR / filename
    if out_path.exists():
        return f"/media/banners/{filename}"

    w, h = 1280, 320
    c1 = np.array(_hex_to_rgb(c1_hex), dtype=np.float32)
    c2 = np.array(_hex_to_rgb(c2_hex), dtype=np.float32)
    bg_dark = np.array([7, 11, 22], dtype=np.float32)

    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    nx = xx / w
    ny = yy / h

    glow1 = np.exp(-((nx - 0.25) ** 2 / 0.08 + (ny - 0.35) ** 2 / 0.25))[..., None]
    glow2 = np.exp(-((nx - 0.78) ** 2 / 0.09 + (ny - 0.65) ** 2 / 0.25))[..., None]
    arr = np.clip(bg_dark + c1 * glow1 * 0.85 + c2 * glow2 * 0.85, 0, 255).astype(np.uint8)
    img = Image.fromarray(arr, mode="RGB").convert("RGBA")

    draw = ImageDraw.Draw(img)
    for gx in range(0, w, 64):
        draw.line([(gx, 0), (gx, h)], fill=(255, 255, 255, 16), width=1)
    for gy in range(0, h, 64):
        draw.line([(0, gy), (w, gy)], fill=(255, 255, 255, 16), width=1)

    font_title = _get_font(48, bold=True)
    font_sub = _get_font(22, bold=False)
    draw.text((64, 98), title, fill=(248, 250, 252, 245), font=font_title)
    draw.text((64, 164), subtitle, fill=(148, 163, 184, 230), font=font_sub)

    img.convert("RGB").save(out_path, format="PNG", optimize=True)
    return f"/media/banners/{filename}"


def _write_synth_wav(wav_path: Path, duration_sec: float, base_freq: float, tempo_hz: float) -> None:
    sample_rate = 22050
    n_samples = int(sample_rate * duration_sec)
    t = np.linspace(0.0, duration_sec, n_samples, endpoint=False)

    # Smooth ambient harmonic pad + gentle rhythmic pulse
    envelope = np.minimum(1.0, t * 2.0) * np.minimum(1.0, (duration_sec - t) * 2.0)
    pulse = 0.55 + 0.45 * np.sin(2.0 * np.pi * tempo_hz * t)
    chord = (
        0.45 * np.sin(2.0 * np.pi * base_freq * t)
        + 0.30 * np.sin(2.0 * np.pi * (base_freq * 1.25) * t)
        + 0.20 * np.sin(2.0 * np.pi * (base_freq * 1.5) * t)
        + 0.12 * np.sin(2.0 * np.pi * (base_freq * 2.0) * t)
    )
    signal = np.clip(chord * pulse * envelope * 0.28, -0.95, 0.95)
    pcm = (signal * 32767.0).astype(np.int16)

    with wave.open(str(wav_path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(pcm.tobytes())


def _render_motion_frame(
    w: int,
    h: int,
    nx: np.ndarray,
    ny: np.ndarray,
    dark: np.ndarray,
    c1: np.ndarray,
    c2: np.ndarray,
    c1_hex: str,
    c2_hex: str,
    title: str,
    channel_label: str,
    badge: str,
    t: float,
    progress_ratio: float,
    vertical: bool,
    font_title,
    font_sub,
    font_meta,
) -> Image.Image:
    phase = t * 1.35
    cx1 = 0.30 + 0.18 * math.sin(phase)
    cy1 = 0.36 + 0.14 * math.cos(phase * 0.9)
    cx2 = 0.72 + 0.18 * math.cos(phase * 0.75)
    cy2 = 0.65 + 0.15 * math.sin(phase * 1.1)

    g1 = np.exp(-((nx - cx1) ** 2 / 0.10 + (ny - cy1) ** 2 / 0.14))[..., None]
    g2 = np.exp(-((nx - cx2) ** 2 / 0.12 + (ny - cy2) ** 2 / 0.14))[..., None]
    scan = (0.04 * np.sin(ny * 45.0 - t * 6.0))[..., None]

    frame_arr = np.clip(dark + c1 * g1 * 0.9 + c2 * g2 * 0.85 + scan * 255.0, 0, 255).astype(np.uint8)
    img = Image.fromarray(frame_arr, mode="RGB").convert("RGBA")
    draw = ImageDraw.Draw(img)

    cx, cy = w // 2, int(h * (0.44 if vertical else 0.45))
    r = int(min(w, h) * 0.22)
    angle_offset = (t * 60) % 360
    draw.arc((cx - r, cy - r, cx + r, cy + r), start=angle_offset, end=angle_offset + 210, fill=(255, 255, 255, 140), width=3)
    draw.arc((cx - r + 14, cy - r + 14, cx + r - 14, cy + r - 14), start=-angle_offset, end=-angle_offset + 170, fill=(*_hex_to_rgb(c1_hex), 200), width=2)

    bar_count = 20 if vertical else 32
    bar_w = max(4, (w - 80) // (bar_count * 2))
    base_y = h - (84 if vertical else 58)
    start_x = (w - bar_count * bar_w * 2) // 2
    for b in range(bar_count):
        amp = 8 + 28 * abs(math.sin(t * 4.5 + b * 0.42) * math.cos(t * 2.1 + b * 0.15))
        bx = start_x + b * bar_w * 2
        color = (*_hex_to_rgb(c1_hex if b % 2 == 0 else c2_hex), 215)
        draw.rounded_rectangle((bx, base_y - amp, bx + bar_w, base_y), radius=2, fill=color)

    draw.rounded_rectangle((26, 24, 26 + max(130, len(badge) * 9 + 34), 52), radius=12, fill=(15, 23, 42, 185), outline=(*_hex_to_rgb(c1_hex), 190), width=1)
    draw.text((38, 30), badge.upper(), fill=(224, 242, 254, 245), font=font_meta)

    max_chars = 22 if vertical else 38
    short_title = title if len(title) <= max_chars else title[: max_chars - 1] + "…"
    draw.text((26, h - (150 if vertical else 120)), short_title, fill=(255, 255, 255, 250), font=font_title)
    draw.text((26, h - (116 if vertical else 86)), f"{channel_label}  •  SIGRCMAX STREAM", fill=(203, 213, 225, 230), font=font_sub)

    prog_w = int((w - 52) * progress_ratio)
    draw.rectangle((26, h - 18, w - 26, h - 14), fill=(255, 255, 255, 45))
    draw.rectangle((26, h - 18, 26 + prog_w, h - 14), fill=(*_hex_to_rgb(c1_hex), 240))
    return img.convert("RGB")


def generate_thumbnail_png(
    thumb_filename: str,
    title: str,
    channel_label: str,
    badge: str,
    c1_hex: str,
    c2_hex: str,
    vertical: bool = False,
) -> Tuple[str, str]:
    """Fast PNG thumbnail generation (<20ms) so server boot is instantaneous."""
    thumb_path = THUMBNAILS_DIR / thumb_filename
    resolution = "720x1280" if vertical else "720p"
    if thumb_path.exists():
        return f"/media/thumbnails/{thumb_filename}", resolution

    w, h = (360, 640) if vertical else (640, 360)
    c1 = np.array(_hex_to_rgb(c1_hex), dtype=np.float32)
    c2 = np.array(_hex_to_rgb(c2_hex), dtype=np.float32)
    dark = np.array([7, 10, 20], dtype=np.float32)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    font_title = _get_font(22 if vertical else 26, bold=True)
    font_sub = _get_font(13 if vertical else 15, bold=True)
    font_meta = _get_font(11 if vertical else 12, bold=False)

    rgb = _render_motion_frame(
        w, h, xx / w, yy / h, dark, c1, c2, c1_hex, c2_hex,
        title, channel_label, badge, t=1.4, progress_ratio=0.35,
        vertical=vertical, font_title=font_title, font_sub=font_sub, font_meta=font_meta,
    )
    rgb.save(thumb_path, format="PNG", optimize=True)
    return f"/media/thumbnails/{thumb_filename}", resolution


def generate_motion_video_and_thumb(
    video_filename: str,
    thumb_filename: str,
    title: str,
    channel_label: str,
    badge: str,
    c1_hex: str,
    c2_hex: str,
    duration_sec: float = 8.0,
    fps: int = 15,
    vertical: bool = False,
    base_freq: float = 220.0,
) -> Tuple[str, str, float, str]:
    video_path = VIDEOS_DIR / video_filename
    thumb_path = THUMBNAILS_DIR / thumb_filename
    resolution = "720x1280" if vertical else "720p"

    with _lock_for_video(video_filename):
        if video_path.exists() and video_path.stat().st_size > 1024 and thumb_path.exists():
            return (
                f"/media/videos/{video_filename}",
                f"/media/thumbnails/{thumb_filename}",
                duration_sec,
                resolution,
            )

        w, h = (360, 640) if vertical else (640, 360)
        c1 = np.array(_hex_to_rgb(c1_hex), dtype=np.float32)
        c2 = np.array(_hex_to_rgb(c2_hex), dtype=np.float32)
        dark = np.array([7, 10, 20], dtype=np.float32)

        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        nx = xx / w
        ny = yy / h

        ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()
        tmp_wav = VIDEOS_DIR / f"_tmp_{video_filename}.wav"
        tmp_mp4 = VIDEOS_DIR / f"_tmp_{video_filename}"
        _write_synth_wav(tmp_wav, duration_sec, base_freq, tempo_hz=1.5)

        total_frames = int(duration_sec * fps)
        font_title = _get_font(22 if vertical else 26, bold=True)
        font_sub = _get_font(13 if vertical else 15, bold=True)
        font_meta = _get_font(11 if vertical else 12, bold=False)

        cmd = [
            ffmpeg_exe,
            "-y",
            "-f",
            "rawvideo",
            "-vcodec",
            "rawvideo",
            "-s",
            f"{w}x{h}",
            "-pix_fmt",
            "rgb24",
            "-r",
            str(fps),
            "-i",
            "-",
            "-i",
            str(tmp_wav),
            "-c:v",
            "libx264",
            "-preset",
            "ultrafast",
            "-crf",
            "28",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "64k",
            "-shortest",
            "-movflags",
            "+faststart",
            str(tmp_mp4),
        ]

        proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        thumb_saved = thumb_path.exists()

        try:
            for i in range(total_frames):
                t = i / fps
                rgb_frame = _render_motion_frame(
                    w, h, nx, ny, dark, c1, c2, c1_hex, c2_hex,
                    title, channel_label, badge, t=t, progress_ratio=(i + 1) / total_frames,
                    vertical=vertical, font_title=font_title, font_sub=font_sub, font_meta=font_meta,
                )
                if not thumb_saved and i == min(total_frames - 1, int(fps * 1.4)):
                    rgb_frame.save(thumb_path, format="PNG", optimize=True)
                    thumb_saved = True

                if proc.stdin:
                    proc.stdin.write(rgb_frame.tobytes())

            if proc.stdin:
                proc.stdin.close()
            proc.wait(timeout=45)
            if tmp_mp4.exists() and tmp_mp4.stat().st_size > 1024:
                os.replace(tmp_mp4, video_path)
        finally:
            if tmp_wav.exists():
                tmp_wav.unlink(missing_ok=True)
            if tmp_mp4.exists():
                tmp_mp4.unlink(missing_ok=True)

    return (
        f"/media/videos/{video_filename}",
        f"/media/thumbnails/{thumb_filename}",
        duration_sec,
        resolution,
    )


def inspect_video_and_generate_thumbnail(
    video_path: Path,
    thumb_out_path: Path,
    fallback_title: str = "SIGRCMAX Upload",
) -> Tuple[float, str]:
    """Probe real duration & resolution via ffmpeg, and extract a crisp PNG frame if needed."""
    ffmpeg_exe = imageio_ffmpeg.get_ffmpeg_exe()
    duration_sec = 0.0
    resolution = "1080p"

    try:
        res = subprocess.run(
            [ffmpeg_exe, "-i", str(video_path)],
            capture_output=True,
            text=True,
            timeout=15,
        )
        stderr = res.stderr or ""
        for line in stderr.splitlines():
            if "Duration:" in line:
                part = line.split("Duration:")[1].split(",")[0].strip()
                hms = part.split(":")
                if len(hms) == 3:
                    duration_sec = float(hms[0]) * 3600 + float(hms[1]) * 60 + float(hms[2])
            if "Video:" in line:
                import re
                m = re.search(r"(\d{3,4})x(\d{3,4})", line)
                if m:
                    vw, vh = int(m.group(1)), int(m.group(2))
                    if vh >= 2160 or vw >= 3840:
                        resolution = "4K"
                    elif vh >= 1080:
                        resolution = "1080p"
                    elif vh >= 720:
                        resolution = "720p"
                    else:
                        resolution = f"{vh}p"
    except Exception:
        pass

    if not thumb_out_path.exists():
        try:
            seek_t = "00:00:01" if duration_sec >= 2 else "00:00:00"
            subprocess.run(
                [
                    ffmpeg_exe,
                    "-y",
                    "-ss",
                    seek_t,
                    "-i",
                    str(video_path),
                    "-vframes",
                    "1",
                    "-q:v",
                    "2",
                    str(thumb_out_path),
                ],
                capture_output=True,
                timeout=15,
            )
        except Exception:
            pass

    if not thumb_out_path.exists():
        # Guaranteed crisp fallback thumbnail
        img = Image.new("RGB", (854, 480), (11, 17, 32))
        draw = ImageDraw.Draw(img)
        draw.rectangle((0, 0, 854, 6), fill=(6, 182, 212))
        font = _get_font(34, bold=True)
        draw.text((48, 200), fallback_title[:36], fill=(248, 250, 252), font=font)
        img.save(thumb_out_path, format="PNG")

    return max(1.0, round(duration_sec, 1)) if duration_sec > 0 else 12.0, resolution
