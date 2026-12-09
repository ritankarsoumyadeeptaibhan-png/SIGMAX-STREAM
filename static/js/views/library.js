import { api } from '../api.js';
import { icon } from '../icons.js';
import { state } from '../state.js';
import { bindVideoCardInteractions, esc, renderVideoCard } from '../ui.js';
import { openAuthModal } from '../components/authModal.js';

export async function renderSubscriptionsView(container) {
  if (!state.user) {
    container.innerHTML = `
      <div class="glass-card animate-page" style="padding:48px 24px; text-align:center; max-width:540px; margin:36px auto;">
        <h2>Subscriptions Feed</h2>
        <p class="muted" style="margin-bottom:18px;">Sign in to follow real created channels and never miss their approved uploads.</p>
        <button class="btn btn-primary" id="sub-signin">Sign In</button>
      </div>
    `;
    container.querySelector('#sub-signin').addEventListener('click', () => openAuthModal('login'));
    return;
  }

  container.innerHTML = `<div class="muted" style="padding:40px; text-align:center;">Loading Subscriptions...</div>`;
  const data = await api('/api/videos?subscriptions_only=true&sort=latest');
  const videos = data.videos || [];

  container.innerHTML = `
    <div class="animate-page">
      <div style="margin-bottom:20px;">
        <h1 style="margin:0 0 4px; font-family:var(--font-display); font-size:24px;">Subscriptions</h1>
        <p class="muted" style="margin:0;">Latest moderator-approved uploads from channels you follow.</p>
      </div>
      ${
        videos.length
          ? `<div class="video-grid" id="sub-grid">${videos.map(renderVideoCard).join('')}</div>`
          : `<div class="glass-card" style="padding:42px; text-align:center;" class="muted">You haven't subscribed to any channels with uploads yet. Explore Channels!</div>`
      }
    </div>
  `;
  bindVideoCardInteractions(container.querySelector('#sub-grid'));
}

export async function renderLibraryView(container, mode = 'library') {
  if (!state.user) {
    container.innerHTML = `
      <div class="glass-card animate-page" style="padding:48px 24px; text-align:center; max-width:540px; margin:36px auto;">
        <h2>Your Library</h2>
        <p class="muted" style="margin-bottom:18px;">Sign in to access Watch History, Liked Videos, and Playlists.</p>
        <button class="btn btn-primary" id="lib-signin">Sign In</button>
      </div>
    `;
    container.querySelector('#lib-signin').addEventListener('click', () => openAuthModal('login'));
    return;
  }

  container.innerHTML = `<div class="muted" style="padding:40px; text-align:center;">Loading Library...</div>`;
  const lib = await api('/api/library');

  if (mode === 'history') {
    container.innerHTML = `
      <div class="animate-page">
        <h1 style="margin:0 0 18px; font-family:var(--font-display); font-size:24px;">${icon('history', 22)} Watch History</h1>
        ${lib.history.length ? `<div class="video-grid" id="hist-grid">${lib.history.map(renderVideoCard).join('')}</div>` : `<div class="glass-card" style="padding:36px; text-align:center;" class="muted">Your watch history is empty. Watch any video to record progress!</div>`}
      </div>
    `;
    bindVideoCardInteractions(container.querySelector('#hist-grid'));
    return;
  }

  if (mode === 'liked') {
    container.innerHTML = `
      <div class="animate-page">
        <h1 style="margin:0 0 18px; font-family:var(--font-display); font-size:24px;">${icon('thumbsUp', 22)} Liked Videos</h1>
        ${lib.liked.length ? `<div class="video-grid" id="liked-grid">${lib.liked.map(renderVideoCard).join('')}</div>` : `<div class="glass-card" style="padding:36px; text-align:center;" class="muted">No liked videos yet.</div>`}
      </div>
    `;
    bindVideoCardInteractions(container.querySelector('#liked-grid'));
    return;
  }

  container.innerHTML = `
    <div class="animate-page">
      <h1 style="margin:0 0 18px; font-family:var(--font-display); font-size:24px;">Playlists &amp; Watch Later</h1>
      ${lib.playlists
        .map(
          (pl) => `
          <section style="margin-bottom:28px;">
            <h2 style="margin:0 0 12px; font-size:18px; font-family:var(--font-display);">${esc(pl.name)} <span class="muted">(${pl.videos.length})</span></h2>
            ${pl.videos.length ? `<div class="video-grid">${pl.videos.map(renderVideoCard).join('')}</div>` : `<div class="glass-card" style="padding:24px;" class="muted">Empty playlist. Click the clock or Save button on any video to add it here.</div>`}
          </section>
        `
        )
        .join('')}
    </div>
  `;
  bindVideoCardInteractions(container);
}
