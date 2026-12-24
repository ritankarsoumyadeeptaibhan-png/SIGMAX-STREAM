import { api } from '../api.js';
import { icon } from '../icons.js';
import { state } from '../state.js';
import { bindVideoCardInteractions, esc, openModal, renderVideoCard, showToast } from '../ui.js';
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
          : `<div class="glass-card muted" style="padding:42px; text-align:center;">You haven't subscribed to any channels with uploads yet. Explore Channels!</div>`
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
        <div style="display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; margin-bottom:18px;">
          <h1 style="margin:0; font-family:var(--font-display); font-size:24px;">${icon('history', 22)} Watch History</h1>
          ${lib.history.length ? `<button class="btn btn-sm" id="btn-clear-history">${icon('trash', 14)} Clear Watch History</button>` : ''}
        </div>
        ${lib.history.length ? `<div class="video-grid" id="hist-grid">${lib.history.map(renderVideoCard).join('')}</div>` : `<div class="glass-card muted" style="padding:36px; text-align:center;">Your watch history is empty. Watch any video to record progress!</div>`}
      </div>
    `;
    bindVideoCardInteractions(container.querySelector('#hist-grid'));
    container.querySelector('#btn-clear-history')?.addEventListener('click', async () => {
      try {
        await api('/api/library/history', { method: 'DELETE' });
        showToast('Watch history cleared', 'info');
        renderLibraryView(container, 'history');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
    return;
  }

  if (mode === 'liked') {
    container.innerHTML = `
      <div class="animate-page">
        <h1 style="margin:0 0 18px; font-family:var(--font-display); font-size:24px;">${icon('thumbsUp', 22)} Liked Videos</h1>
        ${lib.liked.length ? `<div class="video-grid" id="liked-grid">${lib.liked.map(renderVideoCard).join('')}</div>` : `<div class="glass-card muted" style="padding:36px; text-align:center;">No liked videos yet.</div>`}
      </div>
    `;
    bindVideoCardInteractions(container.querySelector('#liked-grid'));
    return;
  }

  container.innerHTML = `
    <div class="animate-page">
      <div style="display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; margin-bottom:18px;">
        <h1 style="margin:0; font-family:var(--font-display); font-size:24px;">Playlists &amp; Watch Later</h1>
        <button class="btn btn-primary btn-sm" id="btn-new-playlist">${icon('plus', 15)} New Playlist</button>
      </div>
      ${lib.playlists
        .map(
          (pl) => `
          <section style="margin-bottom:28px;">
            <h2 style="margin:0 0 12px; font-size:18px; font-family:var(--font-display);">${esc(pl.name)} <span class="muted">(${pl.videos.length})</span></h2>
            ${pl.videos.length ? `<div class="video-grid">${pl.videos.map(renderVideoCard).join('')}</div>` : `<div class="glass-card muted" style="padding:24px;">Empty playlist. Click the clock or Save button on any video to add it here.</div>`}
          </section>
        `
        )
        .join('')}
    </div>
  `;
  bindVideoCardInteractions(container);
  container.querySelector('#btn-new-playlist')?.addEventListener('click', () => {
    openModal(
      `
      <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:14px;">
        <h3 style="margin:0; font-family:var(--font-display);">Create New Playlist</h3>
        <button class="icon-btn" data-close-modal>${icon('x', 18)}</button>
      </div>
      <form id="lib-new-pl-form">
        <div class="field">
          <label>Playlist Name</label>
          <input class="input" name="name" placeholder="e.g. Quantum UI Inspiration" required />
        </div>
        <button type="submit" class="btn btn-primary" style="width:100%;">Create Playlist</button>
      </form>
      `,
      {
        onMount: (panel, close) => {
          panel.querySelector('#lib-new-pl-form').addEventListener('submit', async (e) => {
            e.preventDefault();
            const name = new FormData(e.target).get('name');
            try {
              await api('/api/playlists', { method: 'POST', body: JSON.stringify({ name }) });
              close();
              showToast(`Playlist "${name}" created!`, 'success');
              renderLibraryView(container, 'library');
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        },
      }
    );
  });
}
