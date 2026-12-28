import { icon } from '../icons.js';
import { api } from '../api.js';
import { navigate, updateState } from '../state.js';
import { esc, formatDuration, openModal, showToast } from '../ui.js';

export function mountProPlayer(container, video, { initialTime = 0, onTheaterToggle = null, onEnded = null } = {}) {
  const chapters = Array.isArray(video.chapters) ? video.chapters : [];

  container.innerHTML = `
    <div class="player-stage">
      <canvas class="ambilight-canvas" id="ambilight-canvas" width="64" height="36"></canvas>
      <div class="player-frame paused" id="player-frame">
        <video id="main-video" src="${esc(video.video_url)}" poster="${esc(video.thumbnail_url)}" playsinline preload="metadata"></video>
        <div id="player-fx-layer" style="position:absolute; inset:0; pointer-events:none; z-index:4;"></div>
        <div id="autoplay-host"></div>

        <div class="player-controls-overlay" id="player-overlay">
          <div class="scrub-bar-wrap" id="scrub-wrap">
            <div class="scrub-tooltip" id="scrub-tooltip">0:00</div>
            <div class="scrub-track">
              <div class="scrub-fill" id="scrub-fill" style="width:0%;">
                <div class="scrub-thumb"></div>
              </div>
              <div id="chapter-ticks"></div>
            </div>
          </div>

          <div class="player-bar-row">
            <div class="player-btn-group">
              <button class="player-icon-btn" id="btn-play" title="Play/Pause (K)">${icon('play', 18)}</button>
              <button class="player-icon-btn" id="btn-mute" title="Mute (M)">${icon('volume', 18)}</button>
              <input id="vol-slider" type="range" min="0" max="1" step="0.05" value="0.85" style="width:74px; accent-color:var(--accent-cyan); cursor:pointer;" aria-label="Volume" />
              <span class="mono" id="time-display" style="font-size:12px; margin-left:6px;">0:00 / ${formatDuration(video.duration_sec)}</span>
              <div class="player-eq-bars paused" id="eq-bars" title="Audio Signal">
                <span></span><span></span><span></span>
              </div>
            </div>

            <div class="player-btn-group">
              <button class="btn btn-sm" id="btn-speed" style="background:rgba(255,255,255,0.12); border:none; color:#fff; padding:4px 9px;" title="Playback Speed">1x</button>
              <button class="player-icon-btn" id="btn-loop" title="Loop Video">${icon('repeat', 16)}</button>
              <button class="player-icon-btn" id="btn-snap" title="Capture Frame (PNG)">${icon('camera', 16)}</button>
              <button class="player-icon-btn" id="btn-lights" title="Lights Out Focus Mode">${icon('bulb', 16)}</button>
              <button class="player-icon-btn" id="btn-ambient" title="Toggle Cinema Ambilight" style="color:var(--accent-cyan);">${icon('sparkles', 16)}</button>
              <button class="player-icon-btn" id="btn-kbd" title="Keyboard Shortcuts (?)">${icon('keyboard', 16)}</button>
              <button class="player-icon-btn" id="btn-miniplayer" title="Miniplayer">${icon('pip', 17)}</button>
              <button class="player-icon-btn" id="btn-native-pip" title="Picture-in-Picture">${icon('externalLink', 15)}</button>
              <button class="player-icon-btn" id="btn-theater" title="Theater Mode (T)">${icon('monitor', 17)}</button>
              <button class="player-icon-btn" id="btn-fullscreen" title="Fullscreen (F)">${icon('maximize', 17)}</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  const frame = container.querySelector('#player-frame');
  const videoEl = container.querySelector('#main-video');
  const canvas = container.querySelector('#ambilight-canvas');
  const fxLayer = container.querySelector('#player-fx-layer');
  const autoplayHost = container.querySelector('#autoplay-host');
  const ctx = canvas.getContext('2d');
  const btnPlay = container.querySelector('#btn-play');
  const btnMute = container.querySelector('#btn-mute');
  const volSlider = container.querySelector('#vol-slider');
  const scrubWrap = container.querySelector('#scrub-wrap');
  const scrubTooltip = container.querySelector('#scrub-tooltip');
  const scrubFill = container.querySelector('#scrub-fill');
  const timeDisplay = container.querySelector('#time-display');
  const btnSpeed = container.querySelector('#btn-speed');
  const btnLoop = container.querySelector('#btn-loop');
  const btnSnap = container.querySelector('#btn-snap');
  const btnLights = container.querySelector('#btn-lights');
  const btnAmbient = container.querySelector('#btn-ambient');
  const btnKbd = container.querySelector('#btn-kbd');
  const btnMini = container.querySelector('#btn-miniplayer');
  const btnNativePip = container.querySelector('#btn-native-pip');
  const btnTheater = container.querySelector('#btn-theater');
  const btnFs = container.querySelector('#btn-fullscreen');
  const eqBars = container.querySelector('#eq-bars');
  const ticksHost = container.querySelector('#chapter-ticks');

  let ambientEnabled = true;
  let viewRecorded = false;
  let animRaf = null;
  let lastGlowDraw = 0;
  let clickDelayTimer = null;
  let autoplayCountdownTimer = null;

  const flashCenterIcon = (icName) => {
    const el = document.createElement('div');
    el.className = 'player-center-flash';
    el.innerHTML = icon(icName, 26);
    fxLayer.appendChild(el);
    setTimeout(() => el.remove(), 540);
  };

  const showSeekRipple = (side, label) => {
    const el = document.createElement('div');
    el.className = `player-seek-ripple ${side}`;
    el.innerHTML = `<span>${label}</span>`;
    fxLayer.appendChild(el);
    setTimeout(() => el.remove(), 560);
  };

  const showShortcutsModal = () => {
    openModal(`
      <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:14px;">
        <h3 style="margin:0; font-family:var(--font-display);">SIGRCMAX Pro Player Shortcuts</h3>
        <button class="icon-btn" data-close-modal>${icon('x', 18)}</button>
      </div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
        <div class="glass-card" style="padding:10px 12px; display:flex; justify-content:space-between;"><span>Play / Pause</span><span class="kbd-chip">Space / K</span></div>
        <div class="glass-card" style="padding:10px 12px; display:flex; justify-content:space-between;"><span>Seek -5s / +5s</span><span class="kbd-chip">← / → or J / L</span></div>
        <div class="glass-card" style="padding:10px 12px; display:flex; justify-content:space-between;"><span>Fullscreen</span><span class="kbd-chip">F</span></div>
        <div class="glass-card" style="padding:10px 12px; display:flex; justify-content:space-between;"><span>Theater Mode</span><span class="kbd-chip">T</span></div>
        <div class="glass-card" style="padding:10px 12px; display:flex; justify-content:space-between;"><span>Mute Audio</span><span class="kbd-chip">M</span></div>
        <div class="glass-card" style="padding:10px 12px; display:flex; justify-content:space-between;"><span>OS Launcher</span><span class="kbd-chip">Ctrl + K</span></div>
      </div>
    `);
  };

  videoEl.volume = 0.85;
  if (initialTime > 0) {
    videoEl.addEventListener('loadedmetadata', () => {
      videoEl.currentTime = Math.min(initialTime, Math.max(0, videoEl.duration - 0.5));
    }, { once: true });
  }

  const drawChapterTicks = () => {
    const dur = videoEl.duration || video.duration_sec || 1;
    ticksHost.innerHTML = chapters
      .filter((ch) => Number(ch.time) > 0 && Number(ch.time) < dur)
      .map((ch) => `<span class="chapter-tick" style="left:${(Number(ch.time) / dur) * 100}%" title="${esc(ch.title)}"></span>`)
      .join('');
  };
  drawChapterTicks();

  const updateAmbilight = (now) => {
    if (!ambientEnabled || videoEl.paused || videoEl.ended) return;
    if (now - lastGlowDraw > 110) {
      lastGlowDraw = now;
      try {
        ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
      } catch {
        // ignore cross-frame taint if any
      }
    }
    animRaf = requestAnimationFrame(updateAmbilight);
  };

  const syncPlayUI = () => {
    const paused = videoEl.paused;
    frame.classList.toggle('paused', paused);
    eqBars.classList.toggle('paused', paused);
    btnPlay.innerHTML = paused ? icon('play', 18) : icon('pause', 18);
    if (!paused) animRaf = requestAnimationFrame(updateAmbilight);
    else cancelAnimationFrame(animRaf);
  };

  const togglePlay = () => {
    if (videoEl.paused) {
      videoEl.play().catch(() => {});
      flashCenterIcon('play');
    } else {
      videoEl.pause();
      flashCenterIcon('pause');
    }
  };

  btnPlay.addEventListener('click', togglePlay);
  videoEl.addEventListener('click', (e) => {
    clearTimeout(clickDelayTimer);
    clickDelayTimer = setTimeout(() => {
      togglePlay();
    }, 180);
  });
  videoEl.addEventListener('dblclick', (e) => {
    clearTimeout(clickDelayTimer);
    const rect = videoEl.getBoundingClientRect();
    const isRight = e.clientX - rect.left > rect.width / 2;
    if (isRight) {
      videoEl.currentTime = Math.min(videoEl.duration || 0, videoEl.currentTime + 5);
      showSeekRipple('right', '+5s ⏩');
    } else {
      videoEl.currentTime = Math.max(0, videoEl.currentTime - 5);
      showSeekRipple('left', '⏪ -5s');
    }
  });
  videoEl.addEventListener('play', () => {
    syncPlayUI();
    if (!viewRecorded) {
      viewRecorded = true;
      api(`/api/videos/${video.id}/view`, {
        method: 'POST',
        body: JSON.stringify({ progress_sec: videoEl.currentTime || 0, count_view: true }),
      }).catch(() => {});
    }
  });
  videoEl.addEventListener('pause', syncPlayUI);
  videoEl.addEventListener('ended', () => {
    syncPlayUI();
    if (typeof onEnded === 'function') onEnded();
  });

  videoEl.addEventListener('loadedmetadata', () => {
    drawChapterTicks();
    timeDisplay.textContent = `${formatDuration(videoEl.currentTime)} / ${formatDuration(videoEl.duration)}`;
  });

  videoEl.addEventListener('timeupdate', () => {
    const dur = videoEl.duration || video.duration_sec || 1;
    const pct = Math.min(100, Math.max(0, (videoEl.currentTime / dur) * 100));
    scrubFill.style.width = `${pct}%`;
    timeDisplay.textContent = `${formatDuration(videoEl.currentTime)} / ${formatDuration(dur)}`;
  });

  const seekFromEvent = (e) => {
    const rect = scrubWrap.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const dur = videoEl.duration || video.duration_sec || 1;
    videoEl.currentTime = ratio * dur;
  };
  scrubWrap.addEventListener('click', seekFromEvent);
  scrubWrap.addEventListener('mousemove', (e) => {
    const rect = scrubWrap.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const dur = videoEl.duration || video.duration_sec || 1;
    const hoverSec = ratio * dur;
    const activeCh = [...chapters].reverse().find((ch) => Number(ch.time) <= hoverSec);
    scrubTooltip.style.left = `${ratio * 100}%`;
    scrubTooltip.textContent = activeCh ? `${formatDuration(hoverSec)} • ${activeCh.title}` : formatDuration(hoverSec);
  });

  btnMute.addEventListener('click', () => {
    videoEl.muted = !videoEl.muted;
    btnMute.innerHTML = videoEl.muted || videoEl.volume === 0 ? icon('mute', 18) : icon('volume', 18);
  });

  volSlider.addEventListener('input', () => {
    videoEl.volume = Number(volSlider.value);
    videoEl.muted = videoEl.volume === 0;
    btnMute.innerHTML = videoEl.muted ? icon('mute', 18) : icon('volume', 18);
  });

  const speeds = [0.5, 1, 1.25, 1.5, 2];
  let speedIdx = 1;
  btnSpeed.addEventListener('click', () => {
    speedIdx = (speedIdx + 1) % speeds.length;
    videoEl.playbackRate = speeds[speedIdx];
    btnSpeed.textContent = `${speeds[speedIdx]}x`;
  });

  btnLoop.addEventListener('click', () => {
    videoEl.loop = !videoEl.loop;
    btnLoop.style.color = videoEl.loop ? 'var(--accent-cyan)' : '#f8fafc';
  });

  btnKbd.addEventListener('click', showShortcutsModal);

  btnSnap?.addEventListener('click', () => {
    try {
      const c = document.createElement('canvas');
      c.width = videoEl.videoWidth || 640;
      c.height = videoEl.videoHeight || 360;
      c.getContext('2d').drawImage(videoEl, 0, 0, c.width, c.height);
      const a = document.createElement('a');
      a.href = c.toDataURL('image/png');
      a.download = `sigrcmax_frame_${Math.floor(videoEl.currentTime || 0)}s.png`;
      a.click();
      showToast('Frame captured and downloaded!', 'success');
    } catch {
      showToast('Play the video first to capture a frame.', 'info');
    }
  });

  btnLights?.addEventListener('click', () => {
    const on = document.body.classList.toggle('lights-out');
    btnLights.style.color = on ? 'var(--accent-amber)' : '#f8fafc';
    showToast(on ? 'Cinema Focus Mode enabled' : 'Cinema Focus Mode off', 'info');
  });

  btnNativePip?.addEventListener('click', () => {
    if (document.pictureInPictureElement) {
      document.exitPictureInPicture().catch(() => {});
    } else if (videoEl.requestPictureInPicture) {
      videoEl.requestPictureInPicture().catch(() => showToast('Picture-in-Picture unavailable for this video.', 'info'));
    }
  });

  btnAmbient.addEventListener('click', () => {
    ambientEnabled = !ambientEnabled;
    canvas.style.opacity = ambientEnabled ? '0.58' : '0';
    btnAmbient.style.color = ambientEnabled ? 'var(--accent-cyan)' : '#94a3b8';
  });

  btnTheater.addEventListener('click', () => {
    if (typeof onTheaterToggle === 'function') onTheaterToggle();
  });

  btnFs.addEventListener('click', () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else frame.requestFullscreen().catch(() => {});
  });

  btnMini.addEventListener('click', () => {
    const ct = videoEl.currentTime || 0;
    videoEl.pause();
    mountMiniplayer(video, ct);
    navigate('#/');
  });

  // Auto-start playback smoothly
  videoEl.play().catch(() => {});

  // Keyboard shortcuts while on watch view
  const onKeyDown = (e) => {
    const tag = (document.activeElement?.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (e.key === ' ' || e.key.toLowerCase() === 'k') {
      e.preventDefault();
      togglePlay();
    } else if (e.key.toLowerCase() === 'm') {
      videoEl.muted = !videoEl.muted;
      btnMute.innerHTML = videoEl.muted ? icon('mute', 18) : icon('volume', 18);
    } else if (e.key.toLowerCase() === 'f') {
      btnFs.click();
    } else if (e.key.toLowerCase() === 't') {
      btnTheater.click();
    } else if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'l') {
      videoEl.currentTime = Math.min(videoEl.duration || 0, videoEl.currentTime + 5);
      showSeekRipple('right', '+5s');
    } else if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'j') {
      videoEl.currentTime = Math.max(0, videoEl.currentTime - 5);
      showSeekRipple('left', '-5s');
    } else if (e.key === '?') {
      showShortcutsModal();
    }
  };
  window.addEventListener('keydown', onKeyDown);

  return {
    getCurrentTime() {
      return Number(videoEl.currentTime || 0);
    },
    seekTo(sec) {
      videoEl.currentTime = Number(sec || 0);
      videoEl.play().catch(() => {});
    },
    showAutoplayOverlay(nextVideo, onPlayNow) {
      if (!nextVideo) return;
      clearInterval(autoplayCountdownTimer);
      let secs = 5;
      const drawOverlay = () => {
        autoplayHost.innerHTML = `
          <div class="autoplay-overlay">
            <div class="mono" style="font-size:11px; letter-spacing:0.1em; color:var(--accent-cyan);">UP NEXT IN ${secs}s</div>
            <div style="display:flex; align-items:center; gap:14px; max-width:440px; text-align:left; background:rgba(255,255,255,0.06); padding:10px; border-radius:14px; border:1px solid rgba(255,255,255,0.14);">
              <img src="${esc(nextVideo.thumbnail_url)}" alt="${esc(nextVideo.title)}" style="width:128px; aspect-ratio:16/9; object-fit:cover; border-radius:9px;" />
              <div style="min-width:0;">
                <div style="font-weight:700; font-size:14px; line-height:1.3;">${esc(nextVideo.title)}</div>
                <div class="muted" style="font-size:12px; margin-top:4px;">${esc(nextVideo.channel_name)}</div>
              </div>
            </div>
            <div style="display:flex; gap:10px;">
              <button class="btn btn-primary btn-sm" id="ap-play-now">${icon('play', 14)} Play Now</button>
              <button class="btn btn-sm" id="ap-cancel">${icon('x', 14)} Cancel</button>
            </div>
          </div>
        `;
        autoplayHost.querySelector('#ap-play-now')?.addEventListener('click', () => {
          clearInterval(autoplayCountdownTimer);
          autoplayHost.innerHTML = '';
          onPlayNow();
        });
        autoplayHost.querySelector('#ap-cancel')?.addEventListener('click', () => {
          clearInterval(autoplayCountdownTimer);
          autoplayHost.innerHTML = '';
        });
      };
      drawOverlay();
      autoplayCountdownTimer = setInterval(() => {
        secs -= 1;
        if (secs <= 0) {
          clearInterval(autoplayCountdownTimer);
          autoplayHost.innerHTML = '';
          onPlayNow();
        } else {
          drawOverlay();
        }
      }, 1000);
    },
    destroy() {
      clearTimeout(clickDelayTimer);
      clearInterval(autoplayCountdownTimer);
      cancelAnimationFrame(animRaf);
      window.removeEventListener('keydown', onKeyDown);
      document.body.classList.remove('lights-out');
      videoEl.pause();
    },
  };
}

export function mountMiniplayer(video, startTime = 0) {
  const root = document.getElementById('miniplayer-root');
  if (!root) return;
  updateState({ miniplayer: { video, currentTime: startTime } });

  root.innerHTML = `
    <div class="miniplayer-box">
      <div style="position:relative; aspect-ratio:16/9; background:#000;">
        <video id="mini-vid" src="${esc(video.video_url)}" playsinline controls style="width:100%; height:100%; object-fit:contain;"></video>
        <div style="position:absolute; top:8px; right:8px; display:flex; gap:6px;">
          <button class="icon-btn" id="mini-expand" title="Return to Watch Page" style="width:30px; height:30px; background:rgba(6,9,19,0.82); color:#fff;">${icon('maximize', 14)}</button>
          <button class="icon-btn" id="mini-close" title="Close Miniplayer" style="width:30px; height:30px; background:rgba(6,9,19,0.82); color:#fff;">${icon('x', 14)}</button>
        </div>
      </div>
      <div style="padding:10px 12px; display:flex; align-items:center; justify-content:space-between; gap:8px;">
        <div style="min-width:0;">
          <div style="font-size:13px; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(video.title)}</div>
          <div class="muted" style="font-size:11.5px;">${esc(video.channel_name)}</div>
        </div>
      </div>
    </div>
  `;
  root.classList.add('open');

  const mv = root.querySelector('#mini-vid');
  mv.addEventListener('loadedmetadata', () => {
    if (startTime > 0) mv.currentTime = startTime;
    mv.play().catch(() => {});
  }, { once: true });

  root.querySelector('#mini-expand').addEventListener('click', () => {
    const t = mv.currentTime || 0;
    closeMiniplayer();
    navigate(`#/watch/${video.id}?t=${Math.floor(t)}`);
  });
  root.querySelector('#mini-close').addEventListener('click', closeMiniplayer);
}

export function closeMiniplayer() {
  const root = document.getElementById('miniplayer-root');
  if (!root) return;
  const mv = root.querySelector('#mini-vid');
  if (mv) mv.pause();
  root.classList.remove('open');
  root.innerHTML = '';
  updateState({ miniplayer: null });
}
