import { api } from '../api.js';
import { icon } from '../icons.js';
import { navigate, state } from '../state.js';
import { burstParticles, esc, formatViews, showToast } from '../ui.js';
import { openAuthModal } from '../components/authModal.js';

let activeKeyHandler = null;

export function cleanupShortsKeys() {
  if (activeKeyHandler) {
    window.removeEventListener('keydown', activeKeyHandler);
    activeKeyHandler = null;
  }
}

export async function renderShortsView(container, query = {}) {
  cleanupShortsKeys();
  container.innerHTML = `<div class="muted" style="padding:40px; text-align:center;">Loading SigmaClips...</div>`;
  const data = await api('/api/videos?video_type=short&sort=latest');
  const shorts = data.videos || [];

  if (!shorts.length) {
    container.innerHTML = `
      <div class="glass-card animate-page" style="padding:48px; text-align:center; max-width:520px; margin:30px auto;">
        <div style="color:var(--accent-cyan); margin-bottom:12px;">${icon('zap', 40)}</div>
        <h2 style="margin:0 0 8px;">No SigmaClips Published Yet</h2>
        <p class="muted" style="margin:0 0 18px;">Upload a Short in Creator Studio and have the Moderator Team approve it!</p>
        <button class="btn btn-primary" onclick="location.hash='#/studio'">Upload SigmaClip</button>
      </div>
    `;
    return;
  }

  let idx = Math.max(0, shorts.findIndex((s) => s.id === query.id));

  function draw() {
    const s = shorts[idx];
    container.innerHTML = `
      <div class="animate-page" style="display:flex; justify-content:center; align-items:center; gap:20px; min-height:calc(100vh - 130px); flex-wrap:wrap;">
        <div style="display:flex; align-items:center; gap:18px; position:relative;">
          <div style="position:relative;">
            <div class="short-stage-halo"></div>
            <div class="short-stage" style="position:relative; z-index:1;">
              <video id="short-video" src="${esc(s.video_url)}" poster="${esc(s.thumbnail_url)}" autoplay loop playsinline controls style="width:100%; height:100%; object-fit:cover;"></video>
              <div style="position:absolute; left:0; right:0; bottom:52px; padding:16px; background:linear-gradient(to top, rgba(3,6,15,0.92), transparent); pointer-events:none;">
                <div style="display:flex; align-items:center; gap:8px; margin-bottom:8px; pointer-events:auto;">
                  <img class="avatar avatar-sm" src="${esc(s.channel_avatar)}" alt="${esc(s.channel_name)}" style="cursor:pointer;" id="short-ch-img" />
                  <strong style="font-size:13.5px; cursor:pointer;" id="short-ch-name">${esc(s.channel_handle)}</strong>
                  <button class="btn btn-sm ${s.is_subscribed ? 'btn-subscribed' : 'btn-primary'}" id="short-sub-btn" style="padding:4px 10px; font-size:11.5px;">
                    ${s.is_subscribed ? 'Subscribed' : 'Subscribe'}
                  </button>
                </div>
                <div style="font-weight:700; font-size:14.5px; line-height:1.3;">${esc(s.title)}</div>
              </div>
            </div>
          </div>

          <div style="display:flex; flex-direction:column; gap:12px; align-items:center; position:relative; z-index:2;">
            <button class="icon-btn glass-card" id="short-prev" title="Previous Clip (↑)" style="width:44px; height:44px;" ${idx === 0 ? 'disabled' : ''}>${icon('chevronUp', 20)}</button>
            <button class="icon-btn glass-card" id="short-like" title="Like" style="width:48px; height:48px; flex-direction:column; gap:2px; ${s.user_reaction === 'like' ? 'color:var(--accent-cyan); border-color:var(--accent-cyan);' : ''}">
              ${icon('thumbsUp', 18)}
              <span style="font-size:10px; font-weight:700;">${formatViews(s.like_count)}</span>
            </button>
            <button class="icon-btn glass-card" id="short-watch" title="Comments &amp; Full View" style="width:48px; height:48px;">${icon('message', 18)}</button>
            <button class="icon-btn glass-card" id="short-save" title="Save to Watch Later" style="width:48px; height:48px;">${icon('bookmark', 18)}</button>
            <button class="icon-btn glass-card" id="short-share" title="Copy Clip Link" style="width:48px; height:48px;">${icon('share', 18)}</button>
            <button class="icon-btn glass-card" id="short-next" title="Next Clip (↓)" style="width:44px; height:44px;" ${idx >= shorts.length - 1 ? 'disabled' : ''}>${icon('chevronDown', 20)}</button>
            <div class="mono muted" style="font-size:11px;">${idx + 1} / ${shorts.length}</div>
          </div>
        </div>
      </div>
    `;

    api(`/api/videos/${s.id}/view`, {
      method: 'POST',
      body: JSON.stringify({ progress_sec: 0, count_view: true }),
    }).catch(() => {});

    const openCh = () => navigate(`#/channel/${encodeURIComponent(s.channel_handle)}`);
    container.querySelector('#short-ch-img').addEventListener('click', openCh);
    container.querySelector('#short-ch-name').addEventListener('click', openCh);
    container.querySelector('#short-watch').addEventListener('click', () => navigate(`#/watch/${s.id}`));

    container.querySelector('#short-prev').addEventListener('click', () => {
      if (idx > 0) {
        idx--;
        draw();
      }
    });
    container.querySelector('#short-next').addEventListener('click', () => {
      if (idx < shorts.length - 1) {
        idx++;
        draw();
      }
    });

    container.querySelector('#short-save').addEventListener('click', async (e) => {
      if (!state.user) return openAuthModal('login');
      try {
        const res = await api(`/api/playlists/wl_${state.user.id}/items`, {
          method: 'POST',
          body: JSON.stringify({ video_id: s.id }),
        });
        burstParticles(e.currentTarget, '#06b6d4');
        showToast(res.saved ? 'Clip saved to Watch Later' : 'Removed from Watch Later', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    container.querySelector('#short-share').addEventListener('click', async () => {
      const url = `${window.location.origin}/#/shorts?id=${s.id}`;
      try {
        await navigator.clipboard.writeText(url);
        showToast('Clip link copied!', 'success');
      } catch {
        showToast(url, 'info');
      }
    });

    container.querySelector('#short-like').addEventListener('click', async (e) => {
      if (!state.user) return openAuthModal('login');
      try {
        const res = await api(`/api/videos/${s.id}/react`, {
          method: 'POST',
          body: JSON.stringify({ reaction: 'like' }),
        });
        s.user_reaction = res.user_reaction;
        s.like_count = res.like_count;
        if (s.user_reaction === 'like') burstParticles(e.currentTarget, '#06b6d4');
        draw();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    container.querySelector('#short-sub-btn').addEventListener('click', async (e) => {
      if (!state.user) return openAuthModal('login');
      try {
        const res = await api(`/api/channels/${s.channel_id}/subscribe`, {
          method: 'POST',
          body: JSON.stringify({ bell_mode: s.is_subscribed ? 'unsubscribe' : 'all' }),
        });
        s.is_subscribed = res.subscribed;
        if (s.is_subscribed) burstParticles(e.currentTarget, '#3b82f6');
        showToast(s.is_subscribed ? `Subscribed to ${s.channel_name}` : 'Unsubscribed', 'success');
        draw();
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  activeKeyHandler = (e) => {
    const tag = (document.activeElement?.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (e.key === 'ArrowDown' && idx < shorts.length - 1) {
      e.preventDefault();
      idx++;
      draw();
    } else if (e.key === 'ArrowUp' && idx > 0) {
      e.preventDefault();
      idx--;
      draw();
    }
  };
  window.addEventListener('keydown', activeKeyHandler);

  draw();
}
