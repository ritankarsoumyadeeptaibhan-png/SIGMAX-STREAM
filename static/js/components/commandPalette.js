import { api, setToken } from '../api.js';
import { icon } from '../icons.js';
import { navigate, refreshSession, state, toggleTheme, updateState } from '../state.js';
import { esc, openModal, showToast } from '../ui.js';
import { openCreateChannelModal } from './authModal.js';

export function openCommandPalette() {
  const isMod = ['head_admin', 'admin', 'moderator'].includes(state.user?.role);
  const isHead = state.user?.role === 'head_admin';

  const baseActions = [
    { id: 'home', label: 'Go to Home Feed', hint: '#/', ic: 'home', run: () => navigate('#/') },
    { id: 'shorts', label: 'Open SigmaClips (Vertical Shorts)', hint: '#/shorts', ic: 'zap', run: () => navigate('#/shorts') },
    { id: 'studio', label: 'Creator Studio — Upload & Record', hint: '#/studio', ic: 'upload', run: () => navigate('#/studio') },
    { id: 'communities', label: 'Communities & Permission Inbox', hint: '#/communities', ic: 'users', run: () => navigate('#/communities') },
    { id: 'channels', label: 'Browse All Creator Channels', hint: '#/channels', ic: 'tv', run: () => navigate('#/channels') },
    { id: 'library', label: 'Playlists & Watch Later', hint: '#/library', ic: 'bookmark', run: () => navigate('#/library') },
    { id: 'new_channel', label: 'Create a New Channel', hint: 'Modal', ic: 'plus', run: () => openCreateChannelModal() },
    { id: 'theme', label: `Switch to ${state.theme === 'dark' ? 'Frost Light' : 'Quantum Dark'} Theme`, hint: 'Theme', ic: state.theme === 'dark' ? 'sun' : 'moon', run: () => toggleTheme() },
  ];

  if (isMod) {
    baseActions.push({ id: 'mod', label: 'Open Moderation Hub', hint: '#/moderation', ic: 'shield', run: () => navigate('#/moderation') });
  }
  if (isHead) {
    baseActions.push({ id: 'admin', label: 'Open Head Admin Council', hint: '#/admin', ic: 'crown', run: () => navigate('#/admin') });
  }

  openModal(
    `
    <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:12px;">
      <div style="display:flex; align-items:center; gap:8px;">
        <span style="color:var(--accent-cyan); display:inline-flex;">${icon('command', 18)}</span>
        <strong style="font-family:var(--font-display); font-size:15px;">SIGRCMAX OS Launcher</strong>
      </div>
      <div style="display:flex; align-items:center; gap:6px;">
        <span class="kbd-chip">ESC</span>
        <button class="icon-btn" data-close-modal style="width:30px; height:30px;">${icon('x', 16)}</button>
      </div>
    </div>

    <div class="cmd-input-row">
      <span style="color:var(--accent-cyan); display:inline-flex;">${icon('search', 18)}</span>
      <input id="cmd-search-input" placeholder="Type to search videos, channels, actions, or switch persona..." autocomplete="off" />
    </div>

    <div id="cmd-results" style="max-height:360px; overflow-y:auto; display:flex; flex-direction:column; gap:4px;"></div>

    <div style="margin-top:14px; padding-top:12px; border-top:1px solid var(--border-subtle); display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:8px;">
      <span class="muted" style="font-size:11.5px;">Quick Persona Switch:</span>
      <div style="display:flex; gap:6px; flex-wrap:wrap;">
        <button class="btn btn-sm" data-cmd-persona="user_head">${icon('crown', 12)} Founder</button>
        <button class="btn btn-sm" data-cmd-persona="user_nova">${icon('shield', 12)} Nova (Mod)</button>
        <button class="btn btn-sm" data-cmd-persona="user_kael">${icon('film', 12)} Kael</button>
        <button class="btn btn-sm" data-cmd-persona="user_elena">${icon('zap', 12)} Elena</button>
      </div>
    </div>
    `,
    {
      onMount: (panel, close) => {
        const input = panel.querySelector('#cmd-search-input');
        const listEl = panel.querySelector('#cmd-results');
        let timer = null;

        const paint = (queryText = '', remote = { videos: [], channels: [] }) => {
          const q = queryText.trim().toLowerCase();
          const filteredActions = baseActions.filter((a) => !q || a.label.toLowerCase().includes(q) || a.hint.toLowerCase().includes(q));
          const rows = [];

          remote.channels.forEach((c) => {
            rows.push(`
              <button class="cmd-row" data-cmd-nav="#/channel/${esc(c.handle)}">
                <span style="display:flex; align-items:center; gap:10px;">
                  <img class="avatar avatar-sm" src="${esc(c.avatar_url)}" alt="${esc(c.name)}" />
                  <span><strong>${esc(c.name)}</strong> <span class="muted mono">${esc(c.handle)}</span></span>
                </span>
                <span class="kbd-chip">Channel</span>
              </button>
            `);
          });

          remote.videos.forEach((v) => {
            rows.push(`
              <button class="cmd-row" data-cmd-nav="#/watch/${esc(v.id)}">
                <span style="display:flex; align-items:center; gap:10px;">
                  <span style="color:var(--accent-cyan); display:inline-flex;">${icon('play', 15)}</span>
                  <span>${esc(v.title)}</span>
                </span>
                <span class="kbd-chip">${esc(v.category)}</span>
              </button>
            `);
          });

          filteredActions.forEach((a) => {
            rows.push(`
              <button class="cmd-row" data-cmd-action="${esc(a.id)}">
                <span style="display:flex; align-items:center; gap:10px;">
                  <span style="color:var(--accent-cyan); display:inline-flex;">${icon(a.ic, 16)}</span>
                  <span>${esc(a.label)}</span>
                </span>
                <span class="kbd-chip">${esc(a.hint)}</span>
              </button>
            `);
          });

          listEl.innerHTML = rows.length
            ? rows.join('')
            : `<div class="muted" style="padding:20px; text-align:center;">No matching commands or videos</div>`;

          listEl.querySelectorAll('[data-cmd-nav]').forEach((btn) => {
            btn.addEventListener('click', () => {
              close();
              navigate(btn.dataset.cmdNav);
            });
          });
          listEl.querySelectorAll('[data-cmd-action]').forEach((btn) => {
            btn.addEventListener('click', () => {
              const act = baseActions.find((x) => x.id === btn.dataset.cmdAction);
              close();
              act?.run();
            });
          });
        };

        paint();
        setTimeout(() => input.focus(), 30);

        input.addEventListener('input', () => {
          const val = input.value.trim();
          paint(val);
          clearTimeout(timer);
          if (val.length >= 2) {
            timer = setTimeout(async () => {
              try {
                const res = await api(`/api/videos/search/suggestions?q=${encodeURIComponent(val)}`);
                paint(val, res);
              } catch {
                // ignore
              }
            }, 160);
          }
        });

        panel.querySelectorAll('[data-cmd-persona]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            try {
              const res = await api('/api/auth/demo-switch', {
                method: 'POST',
                body: JSON.stringify({ user_id: btn.dataset.cmdPersona }),
              });
              setToken(res.token);
              await refreshSession();
              close();
              showToast(`Switched persona to ${res.user.display_name}`, 'success');
              updateState({ route: window.location.hash || '#/' });
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        });
      },
    }
  );
}
