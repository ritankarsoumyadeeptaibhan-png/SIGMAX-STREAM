import { api, setToken } from '../api.js';
import { icon } from '../icons.js';
import { navigate, refreshSession, state, updateState } from '../state.js';
import { bindVideoCardInteractions, esc, formatDuration, formatViews, renderVideoCard, renderVideoSkeletons, showToast } from '../ui.js';
import { openCreateChannelModal } from '../components/authModal.js';

const CATEGORIES = [
  { name: 'All', ic: 'sparkles' },
  { name: 'SIGRCMAX OS', ic: 'monitor' },
  { name: 'Technology', ic: 'sliders' },
  { name: 'AI & Science', ic: 'zap' },
  { name: 'Cinema', ic: 'film' },
  { name: 'Music & Audio', ic: 'volume' },
  { name: 'Design & 3D', ic: 'grid' },
  { name: 'Tutorials', ic: 'video' },
  { name: 'Gaming', ic: 'play' },
];

export async function renderHomeView(container) {
  container.innerHTML = `
    <div class="animate-page">
      <div class="chip-bar">
        <div class="chip-scroll" id="home-chips">
          ${CATEGORIES.map(
            (cat) => `<button class="chip ${state.selectedCategory === cat.name ? 'active' : ''}" data-cat="${esc(cat.name)}" style="display:inline-flex; align-items:center; gap:6px;">${icon(cat.ic, 13)} ${esc(cat.name)}</button>`
          ).join('')}
        </div>
        <div style="display:flex; align-items:center; gap:8px;">
          <div style="display:inline-flex; gap:4px; background:var(--bg-chip); padding:3px; border-radius:var(--radius-sm); border:1px solid var(--border-subtle);" role="group" aria-label="Feed Layout">
            <button class="chip ${state.feedLayout === 'grid' ? 'active' : ''}" data-layout="grid" title="Standard Grid" style="padding:4px 9px; font-size:12px;">${icon('grid', 13)}</button>
            <button class="chip ${state.feedLayout === 'compact' ? 'active' : ''}" data-layout="compact" title="Compact Grid" style="padding:4px 9px; font-size:12px;">Compact</button>
            <button class="chip ${state.feedLayout === 'list' ? 'active' : ''}" data-layout="list" title="List Feed" style="padding:4px 9px; font-size:12px;">${icon('list', 13)}</button>
          </div>
          <select class="select" id="home-sort" style="padding:7px 12px; width:auto; font-size:13px;">
            <option value="trending" ${state.sortBy === 'trending' ? 'selected' : ''}>Trending</option>
            <option value="latest" ${state.sortBy === 'latest' ? 'selected' : ''}>Latest Uploads</option>
            <option value="most_viewed" ${state.sortBy === 'most_viewed' ? 'selected' : ''}>Most Viewed</option>
            <option value="top_liked" ${state.sortBy === 'top_liked' ? 'selected' : ''}>Top Liked</option>
          </select>
        </div>
      </div>

      ${!state.searchQuery ? `
      <section class="os-hero">
        <div style="position:relative; z-index:1;">
          <div style="display:inline-flex; align-items:center; gap:8px; padding:4px 10px; border-radius:999px; background:rgba(6,182,212,0.16); border:1px solid rgba(6,182,212,0.35); color:var(--accent-cyan); font-size:11px; font-weight:700; font-family:var(--font-mono); margin-bottom:10px;">
            ${icon('sparkles', 13)} SIGRCMAX OS NATIVE CREATOR NETWORK
          </div>
          <h1 style="margin:0 0 8px; font-family:var(--font-display); font-size:25px; font-weight:800; letter-spacing:-0.02em; line-height:1.2;">
            Watch, Create Channels, Collaborate &amp; Publish With Verified Moderation
          </h1>
          <p class="muted" style="margin:0 0 16px; font-size:14px; line-height:1.5;">
            Every public video is reviewed by SIGRCMAX's Head-Appointed Moderator Team. Partner with fellow creator channels via mutual permission communities.
          </p>
          <div class="hero-telemetry-row" id="hero-telemetry">
            <span class="telemetry-pill"><span style="color:var(--accent-cyan); display:inline-flex;">${icon('shield', 12)}</span> 100% Mod-Verified Feed</span>
            <span class="telemetry-pill"><span style="color:var(--accent-emerald); display:inline-flex;">${icon('users', 12)}</span> Permission Communities</span>
            <span class="telemetry-pill"><span style="color:var(--accent-violet); display:inline-flex;">${icon('command', 12)}</span> Ctrl+K Launcher</span>
          </div>
          <div style="display:flex; gap:10px; flex-wrap:wrap;">
            <button class="btn btn-primary" id="hero-upload-btn">${icon('upload', 16)} Upload Video</button>
            <button class="btn" id="hero-channel-btn">${icon('tv', 16)} Create Channel</button>
            <button class="btn" id="hero-comm-btn">${icon('users', 16)} Communities</button>
          </div>
          ${!state.user ? `
            <div class="quick-persona-bar">
              <span class="muted" style="font-size:11.5px; font-weight:700;">1-Click Try:</span>
              <button class="btn btn-sm" data-quick-persona="user_head">${icon('crown', 12)} Head Admin</button>
              <button class="btn btn-sm" data-quick-persona="user_nova">${icon('shield', 12)} Moderator</button>
              <button class="btn btn-sm" data-quick-persona="user_kael">${icon('film', 12)} Creator</button>
            </div>
          ` : ''}
        </div>
        <div id="hero-spotlight-host">
          <div class="skeleton-box" style="width:100%; aspect-ratio:16/9;"></div>
        </div>
      </section>
      <div id="home-channels-strip" class="channel-pill-strip" style="display:none;"></div>
      ` : `
      <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:18px;">
        <h2 style="margin:0; font-family:var(--font-display); font-size:20px;">Search results for "${esc(state.searchQuery)}"</h2>
        <button class="btn btn-sm" id="clear-search-btn">${icon('x', 14)} Clear search</button>
      </div>
      `}

      <div id="home-videos-section">
        ${renderVideoSkeletons(6)}
      </div>

      <section id="home-shorts-section" style="margin-top:34px; display:none;">
        <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:14px;">
          <h2 style="margin:0; font-family:var(--font-display); font-size:19px; display:flex; align-items:center; gap:9px;">
            <span style="color:var(--accent-cyan); display:inline-flex;">${icon('zap', 20)}</span> SigmaClips (Shorts)
          </h2>
          <button class="btn btn-sm" id="view-all-shorts">Open Clips Player ${icon('chevronRight', 15)}</button>
        </div>
        <div class="shorts-shelf" id="shorts-shelf-grid"></div>
      </section>
    </div>
  `;

  container.querySelector('#hero-upload-btn')?.addEventListener('click', () => navigate('#/studio'));
  container.querySelector('#hero-channel-btn')?.addEventListener('click', () => openCreateChannelModal());
  container.querySelector('#hero-comm-btn')?.addEventListener('click', () => navigate('#/communities'));
  container.querySelectorAll('[data-quick-persona]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        const res = await api('/api/auth/demo-switch', {
          method: 'POST',
          body: JSON.stringify({ user_id: btn.dataset.quickPersona }),
        });
        setToken(res.token);
        await refreshSession();
        showToast(`Signed in as ${res.user.display_name}`, 'success');
        updateState({ route: window.location.hash || '#/' });
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
  container.querySelector('#clear-search-btn')?.addEventListener('click', () => {
    updateState({ searchQuery: '' });
    renderHomeView(container);
  });

  container.querySelectorAll('[data-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      updateState({ selectedCategory: btn.dataset.cat });
      renderHomeView(container);
    });
  });

  container.querySelector('#home-sort').addEventListener('change', (e) => {
    updateState({ sortBy: e.target.value }, { silent: true });
    loadFeed();
  });

  container.querySelectorAll('[data-layout]').forEach((btn) => {
    btn.addEventListener('click', () => {
      updateState({ feedLayout: btn.dataset.layout }, { silent: true });
      container.querySelectorAll('[data-layout]').forEach((b) => b.classList.toggle('active', b === btn));
      const grid = container.querySelector('#home-video-grid');
      if (grid) {
        grid.className = `video-grid ${state.feedLayout === 'compact' ? 'compact' : state.feedLayout === 'list' ? 'list-view' : ''}`;
      }
    });
  });

  async function loadFeed() {
    const params = new URLSearchParams({
      category: state.selectedCategory,
      sort: state.sortBy,
    });
    if (state.searchQuery.trim()) params.set('q', state.searchQuery.trim());

    const [stdData, shortData, chData] = await Promise.all([
      api(`/api/videos?${params.toString()}&video_type=standard`),
      api(`/api/videos?${params.toString()}&video_type=short`),
      api('/api/channels'),
    ]);

    const chStrip = container.querySelector('#home-channels-strip');
    if (chStrip && chData?.channels?.length && !state.searchQuery) {
      chStrip.style.display = 'flex';
      chStrip.innerHTML = chData.channels
        .map(
          (c) => `
          <div class="channel-mini-card" data-strip-ch="${esc(c.handle)}">
            <img class="avatar avatar-sm" src="${esc(c.avatar_url)}" alt="${esc(c.name)}" />
            <div>
              <div style="font-size:13px; font-weight:700; display:flex; align-items:center; gap:4px;">
                <span>${esc(c.name)}</span>
                ${c.verified ? `<span style="color:var(--accent-cyan); display:inline-flex;">${icon('checkCircle', 12)}</span>` : ''}
              </div>
              <div class="muted" style="font-size:11px;">${formatViews(c.subscriber_count)} subs</div>
            </div>
          </div>
        `
        )
        .join('');
      chStrip.querySelectorAll('[data-strip-ch]').forEach((el) => {
        el.addEventListener('click', () => navigate(`#/channel/${encodeURIComponent(el.dataset.stripCh)}`));
      });
    }

    const spotlightHost = container.querySelector('#hero-spotlight-host');
    if (spotlightHost) {
      const top = stdData.videos[0];
      if (top) {
        spotlightHost.innerHTML = `
          <div class="os-hero-spotlight" id="hero-featured-card">
            <div class="os-hero-spotlight-media">
              <img src="${esc(top.thumbnail_url)}" alt="${esc(top.title)}" />
              <div class="os-hero-play-fab">${icon('play', 22)}</div>
              <span class="thumb-pill" style="position:absolute; top:10px; left:10px; border-color:rgba(6,182,212,0.5); color:#67e8f9;">${icon('sparkles', 11)} SPOTLIGHT</span>
              <span class="thumb-duration">${formatDuration(top.duration_sec)}</span>
            </div>
            <div style="padding:12px 14px;">
              <div style="font-family:var(--font-display); font-weight:700; font-size:13.5px; line-height:1.3; margin-bottom:4px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(top.title)}</div>
              <div class="muted" style="font-size:12px;">${esc(top.channel_name)} • ${formatViews(top.views)} views</div>
            </div>
          </div>
        `;
        spotlightHost.querySelector('#hero-featured-card')?.addEventListener('click', () => navigate(`#/watch/${top.id}`));
      } else {
        spotlightHost.innerHTML = '';
      }
    }

    const feedHost = container.querySelector('#home-videos-section');
    if (!feedHost) return;

    if (!stdData.videos.length) {
      feedHost.innerHTML = `
        <div class="glass-card" style="padding:48px 24px; text-align:center;">
          <div style="font-size:34px; margin-bottom:10px;">🎬</div>
          <h3 style="margin:0 0 6px;">No approved videos match this filter yet</h3>
          <p class="muted" style="margin:0 0 18px;">Upload a video to your channel and have the Moderator Team approve it!</p>
          <button class="btn btn-primary" onclick="location.hash='#/studio'">Upload Now</button>
        </div>
      `;
    } else {
      const layoutCls = state.feedLayout === 'compact' ? 'compact' : state.feedLayout === 'list' ? 'list-view' : '';
      feedHost.innerHTML = `<div class="video-grid ${layoutCls}" id="home-video-grid">${stdData.videos.map((v, i) => renderVideoCard(v, i)).join('')}</div>`;
      bindVideoCardInteractions(feedHost);
    }

    const shortsSec = container.querySelector('#home-shorts-section');
    const shortsGrid = container.querySelector('#shorts-shelf-grid');
    if (shortData.videos.length && shortsSec && shortsGrid) {
      shortsSec.style.display = 'block';
      shortsGrid.innerHTML = shortData.videos
        .map(
          (s, i) => `
          <div class="short-card reveal-card" style="--stagger:${i};" data-short-id="${esc(s.id)}">
            <img src="${esc(s.thumbnail_url)}" alt="${esc(s.title)}" loading="lazy" />
            <div class="short-card-overlay">
              <span class="thumb-pill" style="align-self:flex-start; margin-bottom:auto;">${icon('zap', 11)} CLIP</span>
              <div style="font-weight:700; font-size:14px; line-height:1.3; margin-bottom:6px;">${esc(s.title)}</div>
              <div class="muted" style="font-size:12px;">${esc(s.channel_name)} • ${formatViews(s.views)} views</div>
            </div>
          </div>
        `
        )
        .join('');

      shortsGrid.querySelectorAll('[data-short-id]').forEach((el) => {
        el.addEventListener('click', () => navigate(`#/shorts?id=${el.dataset.shortId}`));
      });
      container.querySelector('#view-all-shorts')?.addEventListener('click', () => navigate('#/shorts'));
    }
  }

  await loadFeed();
}
