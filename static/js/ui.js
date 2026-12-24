import { icon } from './icons.js';
import { api } from './api.js';
import { navigate, state } from './state.js';

export function esc(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatViews(n) {
  const num = Number(n || 0);
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(num);
}

export function formatDuration(sec) {
  const s = Math.max(0, Math.round(Number(sec || 0)));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export function timeAgo(ts) {
  if (!ts) return 'just now';
  const diff = Math.max(1, Math.floor(Date.now() / 1000 - Number(ts)));
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 86400 * 30) return `${Math.floor(diff / 86400)}d ago`;
  if (diff < 86400 * 365) return `${Math.floor(diff / (86400 * 30))}mo ago`;
  return `${Math.floor(diff / (86400 * 365))}y ago`;
}

export function roleBadgeHtml(role) {
  if (!role) return '';
  const map = {
    head_admin: { label: 'Head of App', iconName: 'crown', cls: 'role-head_admin' },
    admin: { label: 'Admin', iconName: 'shield', cls: 'role-admin' },
    moderator: { label: 'Moderator', iconName: 'shield', cls: 'role-moderator' },
  };
  const info = map[role];
  if (!info) return '';
  return `<span class="role-badge ${info.cls}">${icon(info.iconName, 11)} ${info.label}</span>`;
}

export function statusBadgeHtml(status) {
  const labels = {
    pending_review: { text: 'Pending Moderation', ic: 'clock' },
    approved: { text: 'Approved & Live', ic: 'checkCircle' },
    changes_requested: { text: 'Revision Requested', ic: 'alert' },
    rejected: { text: 'Rejected', ic: 'xCircle' },
  };
  const item = labels[status] || { text: status, ic: 'clock' };
  return `<span class="status-pill status-${esc(status)}">${icon(item.ic, 12)} ${item.text}</span>`;
}

export function showToast(message, type = 'info') {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  const ic = type === 'success' ? 'checkCircle' : type === 'error' ? 'xCircle' : 'sparkles';
  el.innerHTML = `${icon(ic, 16)} <span>${esc(message)}</span>`;
  root.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(8px)';
    el.style.transition = 'all 0.2s ease';
    setTimeout(() => el.remove(), 220);
  }, 3200);
}

export function burstParticles(targetEl, color = '#06b6d4') {
  const fx = document.getElementById('fx-root');
  if (!fx || !targetEl) return;
  const rect = targetEl.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;

  const ring = document.createElement('div');
  ring.className = 'fx-ring';
  ring.style.left = `${cx}px`;
  ring.style.top = `${cy}px`;
  ring.style.borderColor = color;
  fx.appendChild(ring);
  setTimeout(() => ring.remove(), 600);

  const palette = [color, '#3b82f6', '#8b5cf6', '#f43f5e', '#10b981'];
  for (let i = 0; i < 12; i++) {
    const p = document.createElement('div');
    p.className = 'fx-particle';
    const angle = (Math.PI * 2 * i) / 12 + Math.random() * 0.3;
    const dist = 28 + Math.random() * 34;
    p.style.left = `${cx}px`;
    p.style.top = `${cy}px`;
    p.style.background = palette[i % palette.length];
    p.style.setProperty('--tx', `${Math.cos(angle) * dist}px`);
    p.style.setProperty('--ty', `${Math.sin(angle) * dist}px`);
    fx.appendChild(p);
    setTimeout(() => p.remove(), 750);
  }
}

export function openModal(html, { wide = false, onMount = null } = {}) {
  const root = document.getElementById('modal-root');
  if (!root) return;
  root.innerHTML = `<div class="modal-panel ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">${html}</div>`;
  root.classList.add('open');

  const close = () => closeModal();
  root.onclick = (e) => {
    if (e.target === root) close();
  };
  root.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', close);
  });
  if (typeof onMount === 'function') onMount(root.querySelector('.modal-panel'), close);
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    const root = document.getElementById('modal-root');
    if (root && root.classList.contains('open')) closeModal();
  }
});

export function closeModal() {
  const root = document.getElementById('modal-root');
  if (!root) return;
  root.classList.remove('open');
  root.innerHTML = '';
}

export function renderVideoSkeletons(count = 6) {
  return `
    <div class="video-grid">
      ${Array.from({ length: count })
        .map(
          () => `
        <div class="video-card" style="pointer-events:none;">
          <div class="skeleton-box" style="width:100%; aspect-ratio:16/9;"></div>
          <div class="video-meta-row">
            <div class="skeleton-box" style="width:38px; height:38px; border-radius:50%; flex-shrink:0;"></div>
            <div style="flex:1; display:flex; flex-direction:column; gap:8px;">
              <div class="skeleton-box" style="height:14px; width:88%;"></div>
              <div class="skeleton-box" style="height:12px; width:56%;"></div>
            </div>
          </div>
        </div>
      `
        )
        .join('')}
    </div>
  `;
}

export function renderVideoCard(v, index = 0) {
  const verifiedTick = v.channel_verified
    ? `<span title="Verified Channel" style="color:var(--accent-cyan); display:inline-flex;">${icon('checkCircle', 13)}</span>`
    : '';
  const communityPill = v.community_name
    ? `<span class="thumb-pill" style="border-color:${esc(v.community_accent || '#06b6d4')}55;">${icon('users', 11)} ${esc(v.community_name)}</span>`
    : '';

  return `
    <article class="video-card reveal-card" style="--stagger:${index};" data-video-id="${esc(v.id)}" data-video-url="${esc(v.video_url)}" data-channel-handle="${esc(v.channel_handle)}">
      <div class="thumb-wrap">
        <img class="thumb-img" src="${esc(v.thumbnail_url)}" alt="${esc(v.title)}" loading="lazy" />
        ${communityPill ? `<div class="thumb-badges-top">${communityPill}</div>` : ''}
        <button class="icon-btn thumb-quick-save" data-watch-later="${esc(v.id)}" title="Save to Watch Later" style="background:rgba(6,9,19,0.82); color:#fff; width:32px; height:32px;">
          ${icon('clock', 15)}
        </button>
        <div class="thumb-play-hover">${icon('play', 18)}</div>
        <span class="thumb-duration">${formatDuration(v.duration_sec)}</span>
        <div class="thumb-preview-bar"><div class="thumb-preview-bar-fill"></div></div>
      </div>
      <div class="video-meta-row">
        <img class="avatar" src="${esc(v.channel_avatar)}" alt="${esc(v.channel_name)}" data-nav-channel="${esc(v.channel_handle)}" />
        <div style="flex:1; min-width:0;">
          <h3 class="video-title">${esc(v.title)}</h3>
          <div class="video-channel-line" data-nav-channel="${esc(v.channel_handle)}">
            <span>${esc(v.channel_name)}</span>
            ${verifiedTick}
          </div>
          <div class="video-stats-line">
            <span>${formatViews(v.views)} views</span>
            <span>•</span>
            <span>${timeAgo(v.published_at || v.created_at)}</span>
          </div>
        </div>
        <div style="position:relative;">
          <button class="icon-btn card-more-btn" data-card-menu="${esc(v.id)}" title="More actions" aria-label="Video actions" style="width:30px; height:30px;">
            ${icon('moreVertical', 16)}
          </button>
        </div>
      </div>
    </article>
  `;
}

export function bindVideoCardInteractions(container) {
  if (!container) return;

  container.querySelectorAll('.video-card').forEach((card) => {
    const vidId = card.dataset.videoId;
    const vidUrl = card.dataset.videoUrl;
    let previewTimer = null;

    card.addEventListener('mousemove', (e) => {
      const rect = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${e.clientX - rect.left}px`);
      card.style.setProperty('--my', `${e.clientY - rect.top}px`);
    });

    card.addEventListener('mouseenter', () => {
      previewTimer = setTimeout(() => {
        const wrap = card.querySelector('.thumb-wrap');
        if (!wrap || wrap.querySelector('.thumb-preview-video')) return;
        const vid = document.createElement('video');
        vid.className = 'thumb-preview-video';
        vid.src = vidUrl;
        vid.muted = true;
        vid.loop = true;
        vid.playsInline = true;
        wrap.insertBefore(vid, wrap.querySelector('.thumb-badges-top'));
        vid.play().then(() => card.classList.add('previewing')).catch(() => {});
      }, 340);
    });

    card.addEventListener('mouseleave', () => {
      clearTimeout(previewTimer);
      card.classList.remove('previewing');
      const vid = card.querySelector('.thumb-preview-video');
      if (vid) {
        vid.pause();
        vid.remove();
      }
    });

    card.addEventListener('click', (e) => {
      const menuBtn = e.target.closest('[data-card-menu]');
      if (menuBtn) {
        e.stopPropagation();
        const existing = card.querySelector('.card-action-menu');
        document.querySelectorAll('.card-action-menu').forEach((m) => m.remove());
        if (existing) return;

        const menu = document.createElement('div');
        menu.className = 'card-action-menu dropdown-menu';
        menu.style.cssText = 'width:190px; top:34px; right:0; padding:6px;';
        menu.innerHTML = `
          <button class="suggestion-row" style="width:100%; border:none; background:transparent;" data-cm-wl>${icon('clock', 14)} Save to Watch Later</button>
          <button class="suggestion-row" style="width:100%; border:none; background:transparent;" data-cm-copy>${icon('copy', 14)} Copy Share Link</button>
          <button class="suggestion-row" style="width:100%; border:none; background:transparent;" data-cm-ch>${icon('tv', 14)} Open Channel</button>
        `;
        menu.querySelector('[data-cm-wl]').addEventListener('click', (ev) => {
          ev.stopPropagation();
          menu.remove();
          if (!state.user) return showToast('Sign in to save videos to Watch Later', 'info');
          api(`/api/playlists/wl_${state.user.id}/items`, {
            method: 'POST',
            body: JSON.stringify({ video_id: vidId }),
          })
            .then((res) => showToast(res.saved ? 'Saved to Watch Later' : 'Removed from Watch Later', 'success'))
            .catch((err) => showToast(err.message, 'error'));
        });
        menu.querySelector('[data-cm-copy]').addEventListener('click', async (ev) => {
          ev.stopPropagation();
          menu.remove();
          const url = `${window.location.origin}/#/watch/${vidId}`;
          try {
            await navigator.clipboard.writeText(url);
            showToast('Video link copied!', 'success');
          } catch {
            showToast(url, 'info');
          }
        });
        menu.querySelector('[data-cm-ch]').addEventListener('click', (ev) => {
          ev.stopPropagation();
          menu.remove();
          navigate(`#/channel/${encodeURIComponent(card.dataset.channelHandle || '')}`);
        });
        menuBtn.parentElement.appendChild(menu);
        return;
      }

      const saveBtn = e.target.closest('[data-watch-later]');
      if (saveBtn) {
        e.stopPropagation();
        if (!state.user) {
          showToast('Sign in to save videos to Watch Later', 'info');
          return;
        }
        const wlId = `wl_${state.user.id}`;
        api(`/api/playlists/${wlId}/items`, {
          method: 'POST',
          body: JSON.stringify({ video_id: vidId }),
        })
          .then((res) => {
            burstParticles(saveBtn, '#06b6d4');
            showToast(res.saved ? 'Saved to Watch Later' : 'Removed from Watch Later', 'success');
          })
          .catch((err) => showToast(err.message, 'error'));
        return;
      }

      const chEl = e.target.closest('[data-nav-channel]');
      if (chEl) {
        e.stopPropagation();
        navigate(`#/channel/${encodeURIComponent(chEl.dataset.navChannel)}`);
        return;
      }

      navigate(`#/watch/${vidId}`);
    });
  });
}
