import { api } from '../api.js';
import { icon } from '../icons.js';
import { navigate, state, updateState } from '../state.js';
import { bindVideoCardInteractions, esc, formatViews, renderVideoCard, renderVideoSkeletons } from '../ui.js';
import { openCreateChannelModal } from '../components/authModal.js';

const CATEGORIES = [
  { name: 'All', ic: 'sparkles' },
  { name: 'SIGMAX OS', ic: 'monitor' },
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
            <button class="chip ${state.feedLayout === 'grid' ? 'active' : ''}" data-layout="grid" title="Grid" style="padding:4px 9px; font-size:12px;">${icon('grid', 13)}</button>
            <button class="chip ${state.feedLayout === 'compact' ? 'active' : ''}" data-layout="compact" title="Compact" style="padding:4px 9px; font-size:12px;">Compact</button>
            <button class="chip ${state.feedLayout === 'list' ? 'active' : ''}" data-layout="list" title="List" style="padding:4px 9px; font-size:12px;">${icon('list', 13)}</button>
          </div>
          <select class="select" id="home-sort" style="padding:7px 12px; width:auto; font-size:13px;">
            <option value="trending" ${state.sortBy === 'trending' ? 'selected' : ''}>Trending</option>
            <option value="latest" ${state.sortBy === 'latest' ? 'selected' : ''}>Latest</option>
            <option value="most_viewed" ${state.sortBy === 'most_viewed' ? 'selected' : ''}>Most Viewed</option>
            <option value="top_liked" ${state.sortBy === 'top_liked' ? 'selected' : ''}>Top Liked</option>
          </select>
        </div>
      </div>

      ${state.searchQuery ? `
      <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:18px;">
        <h2 style="margin:0; font-family:var(--font-display); font-size:19px;">Results for "${esc(state.searchQuery)}"</h2>
        <button class="btn btn-sm" id="clear-search-btn">${icon('x', 14)} Clear</button>
      </div>
      ` : ''}

      <div id="home-channels-strip" class="channel-pill-strip" style="display:none;"></div>

      <div id="home-videos-section">
        ${renderVideoSkeletons(6)}
      </div>

      <section id="home-shorts-section" style="margin-top:34px; display:none;">
        <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:14px;">
          <h2 style="margin:0; font-family:var(--font-display); font-size:18px; display:flex; align-items:center; gap:8px;">
            <span style="color:var(--accent-cyan); display:inline-flex;">${icon('zap', 19)}</span> SigmaClips
          </h2>
          <button class="btn btn-sm" id="view-all-shorts">View all ${icon('chevronRight', 15)}</button>
        </div>
        <div class="shorts-shelf" id="shorts-shelf-grid"></div>
      </section>
    </div>
  `;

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
    if (chStrip) {
      if (chData?.channels?.length && !state.searchQuery) {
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
      } else {
        chStrip.style.display = 'none';
      }
    }

    const feedHost = container.querySelector('#home-videos-section');
    if (!feedHost) return;

    if (!stdData.videos.length) {
      feedHost.innerHTML = `
        <div class="glass-card" style="max-width:520px; margin:56px auto; padding:44px 28px; text-align:center;">
          <div style="width:52px; height:52px; margin:0 auto 14px; border-radius:16px; background:rgba(6,182,212,0.12); border:1px solid rgba(6,182,212,0.28); color:var(--accent-cyan); display:flex; align-items:center; justify-content:center;">
            ${icon('film', 24)}
          </div>
          <h2 style="margin:0 0 8px; font-family:var(--font-display); font-size:20px;">
            ${state.searchQuery || state.selectedCategory !== 'All' ? 'No matching videos' : 'Welcome to SIGMAX Stream'}
          </h2>
          <p class="muted" style="margin:0 0 22px; font-size:14px; line-height:1.5;">
            ${state.searchQuery || state.selectedCategory !== 'All'
              ? 'Try another search term or switch back to All categories.'
              : 'No videos published yet. Create a channel and upload the first video.'}
          </p>
          <div style="display:flex; gap:10px; justify-content:center; flex-wrap:wrap;">
            <button class="btn btn-primary" id="empty-create-ch">${icon('tv', 16)} Create Channel</button>
            <button class="btn" id="empty-upload">${icon('upload', 16)} Upload Video</button>
          </div>
        </div>
      `;
      feedHost.querySelector('#empty-create-ch')?.addEventListener('click', () => openCreateChannelModal());
      feedHost.querySelector('#empty-upload')?.addEventListener('click', () => navigate('#/studio'));
    } else {
      const layoutCls = state.feedLayout === 'compact' ? 'compact' : state.feedLayout === 'list' ? 'list-view' : '';
      feedHost.innerHTML = `<div class="video-grid ${layoutCls}" id="home-video-grid">${stdData.videos.map((v, i) => renderVideoCard(v, i)).join('')}</div>`;
      bindVideoCardInteractions(feedHost);
    }

    const shortsSec = container.querySelector('#home-shorts-section');
    const shortsGrid = container.querySelector('#shorts-shelf-grid');
    if (shortsSec && shortsGrid) {
      if (shortData.videos.length) {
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
      } else {
        shortsSec.style.display = 'none';
      }
    }
  }

  await loadFeed();
}
