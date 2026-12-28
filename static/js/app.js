import { api, setToken } from './api.js';
import { icon } from './icons.js';
import { navigate, refreshSession, state, subscribeState, toggleTheme, updateState } from './state.js';
import { esc, roleBadgeHtml, showToast, timeAgo } from './ui.js';
import { openAuthModal, openCreateChannelModal } from './components/authModal.js';
import { openCommandPalette } from './components/commandPalette.js';
import { renderHomeView } from './views/home.js';
import { cleanupWatchPlayer, renderWatchView } from './views/watch.js';
import { cleanupShortsKeys, renderShortsView } from './views/shorts.js';
import { renderChannelPage, renderChannelsDirectory } from './views/channels.js';
import { renderStudioView } from './views/studio.js';
import { renderCommunitiesView, renderCommunityDetailView } from './views/communities.js';
import { renderModerationView } from './views/moderation.js';
import { renderAdminCouncilView } from './views/admin.js';
import { renderLibraryView, renderSubscriptionsView } from './views/library.js';

let activeDropdown = null; // 'notifications' | 'account' | null

function parseRoute(hashStr) {
  const clean = (hashStr || '#/').replace(/^#/, '');
  const [pathPart, queryPart] = clean.split('?');
  const segments = pathPart.split('/').filter(Boolean);
  const query = {};
  if (queryPart) {
    new URLSearchParams(queryPart).forEach((v, k) => {
      query[k] = v;
    });
  }
  return { segments, query };
}

function renderShell() {
  const root = document.getElementById('app');
  const { segments } = parseRoute(state.route);
  const currentBase = segments[0] || '';
  const isMod = ['head_admin', 'admin', 'moderator'].includes(state.user?.role);
  const isHead = state.user?.role === 'head_admin';

  root.innerHTML = `
    <header class="topbar">
      <div class="topbar-left">
        <button class="icon-btn" id="btn-sidebar-toggle" aria-label="Toggle Menu">${icon('menu', 20)}</button>
        <button class="brand-btn" id="btn-brand-home">
          <span class="brand-logo">Σ</span>
          <span class="brand-text-wrap">
            <span class="brand-name">SIGRCMAX <span class="hide-xs" style="color:var(--accent-cyan);">Stream</span></span>
            <span class="brand-tag">OS Social Video Network</span>
          </span>
        </button>
      </div>

      <div class="topbar-center">
        <form class="search-pill" id="global-search-form">
          <input class="search-input" id="global-search-input" placeholder="Search videos, channels, communities... (Ctrl+K)" value="${esc(state.searchQuery)}" autocomplete="off" />
          <button type="submit" class="search-submit-btn">${icon('search', 16)} <span class="hide-sm">Search</span></button>
        </form>
        <div class="search-suggestions" id="search-suggestions"></div>
      </div>

      <div class="topbar-right">
        <button class="dynamic-island" id="btn-dynamic-island" title="Open SIGRCMAX OS Launcher (Ctrl+K)">
          <span class="island-dot ${isMod && state.pendingModCount ? 'warn' : ''}"></span>
          <span class="island-label">${
            state.miniplayer
              ? `Playing: ${esc(state.miniplayer.video.title.slice(0, 18))}…`
              : isMod && state.pendingModCount
                ? `${state.pendingModCount} Pending Mod`
                : 'SIGRCMAX OS 4.0'
          }</span>
          <span class="island-kbd">Ctrl K</span>
        </button>

        <button class="icon-btn" id="btn-theme-toggle" title="Toggle Dark / Frost Glass Theme">
          ${state.theme === 'dark' ? icon('sun', 18) : icon('moon', 18)}
        </button>

        <button class="btn btn-sm btn-primary" id="btn-top-upload">
          ${icon('upload', 15)} <span class="hide-sm">Create</span>
        </button>

        ${isMod ? `
          <button class="icon-btn" id="btn-top-mod" title="Moderation Command Center">
            ${icon('shield', 19)}
            ${state.pendingModCount ? `<span class="badge-dot" style="background:#f59e0b; color:#060913;">${state.pendingModCount}</span>` : ''}
          </button>
        ` : ''}

        <div style="position:relative;">
          <button class="icon-btn ${state.unreadNotifications ? 'bell-alert-anim' : ''}" id="btn-top-notif" title="Notifications">
            ${icon('bell', 19)}
            ${state.unreadNotifications ? `<span class="badge-dot">${state.unreadNotifications}</span>` : ''}
          </button>
          <div id="notif-popover"></div>
        </div>

        <div style="position:relative;">
          ${
            state.user
              ? `
            <button class="btn btn-sm" id="btn-top-account" style="padding:4px 10px 4px 5px; gap:8px;">
              <img class="avatar avatar-sm" src="${esc(state.user.avatar_url)}" alt="${esc(state.user.display_name)}" />
              <span class="hide-sm" style="max-width:110px; overflow:hidden; text-overflow:ellipsis;">${esc(state.user.display_name)}</span>
            </button>
          `
              : `
            <button class="btn btn-sm" id="btn-top-signin">${icon('users', 15)} Sign In</button>
          `
          }
          <div id="account-popover"></div>
        </div>
      </div>
    </header>

    <div class="workspace-body">
      <aside class="sidebar ${state.sidebarCollapsed ? 'collapsed' : ''} ${state.mobileMenuOpen ? 'mobile-open' : ''}" id="main-sidebar">
        <div class="sidebar-section">
          <button class="nav-item ${currentBase === '' ? 'active' : ''}" data-nav="#/">${icon('home', 19)} <span>Home</span></button>
          <button class="nav-item ${currentBase === 'shorts' ? 'active' : ''}" data-nav="#/shorts">${icon('zap', 19)} <span>SigmaClips</span></button>
          <button class="nav-item ${currentBase === 'subscriptions' ? 'active' : ''}" data-nav="#/subscriptions">${icon('tv', 19)} <span>Subscriptions</span></button>
          <button class="nav-item ${currentBase === 'communities' || currentBase === 'community' ? 'active' : ''}" data-nav="#/communities">
            ${icon('users', 19)} <span>Communities</span>
            ${state.pendingPermissionCount ? `<span class="nav-badge warn">${state.pendingPermissionCount}</span>` : ''}
          </button>
        </div>

        <div class="sidebar-section">
          <div class="sidebar-label">Creator &amp; Library</div>
          <button class="nav-item ${currentBase === 'channels' || currentBase === 'channel' ? 'active' : ''}" data-nav="#/channels">${icon('sparkles', 19)} <span>All Channels</span></button>
          <button class="nav-item ${currentBase === 'studio' ? 'active' : ''}" data-nav="#/studio">${icon('video', 19)} <span>Creator Studio</span></button>
          <button class="nav-item ${currentBase === 'history' ? 'active' : ''}" data-nav="#/history">${icon('history', 19)} <span>History</span></button>
          <button class="nav-item ${currentBase === 'liked' ? 'active' : ''}" data-nav="#/liked">${icon('thumbsUp', 19)} <span>Liked Videos</span></button>
          <button class="nav-item ${currentBase === 'library' ? 'active' : ''}" data-nav="#/library">${icon('bookmark', 19)} <span>Playlists</span></button>
        </div>

        ${
          isMod || isHead
            ? `
          <div class="sidebar-section">
            <div class="sidebar-label">Governance</div>
            ${isMod ? `
              <button class="nav-item ${currentBase === 'moderation' ? 'active' : ''}" data-nav="#/moderation">
                ${icon('shield', 19)} <span>Moderation Hub</span>
                ${state.pendingModCount ? `<span class="nav-badge warn">${state.pendingModCount}</span>` : ''}
              </button>
            ` : ''}
            ${isHead ? `
              <button class="nav-item ${currentBase === 'admin' ? 'active' : ''}" data-nav="#/admin">
                ${icon('crown', 19)} <span>Head Admin</span>
                <span class="nav-badge crown">HEAD</span>
              </button>
            ` : ''}
          </div>
        `
            : ''
        }

        ${
          state.channels.length
            ? `
          <div class="sidebar-section nav-sub-section">
            <div class="sidebar-label">Your Channels</div>
            ${state.channels
              .map(
                (c) => `
              <button class="nav-item" data-nav="#/channel/${esc(c.handle)}">
                <img class="avatar avatar-sm" src="${esc(c.avatar_url)}" alt="${esc(c.name)}" />
                <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${esc(c.name)}</span>
              </button>
            `
              )
              .join('')}
          </div>
        `
            : ''
        }

        <div class="sidebar-footer nav-sub-section">
          <div class="mono" style="font-size:10px; letter-spacing:0.08em; color:var(--accent-cyan); font-weight:700;">SIGRCMAX OS 5.0 • FINAL</div>
          <div class="muted" style="font-size:11px; margin-top:3px;">Created by Ritankar Chakraborty</div>
        </div>
      </aside>

      <main class="main-content" id="view-host"></main>
    </div>

    <nav class="mobile-dock" aria-label="Quick Mobile Navigation">
      <button class="dock-btn ${currentBase === '' ? 'active' : ''}" data-nav="#/">${icon('home', 18)}<span>Home</span></button>
      <button class="dock-btn ${currentBase === 'shorts' ? 'active' : ''}" data-nav="#/shorts">${icon('zap', 18)}<span>Clips</span></button>
      <button class="dock-btn dock-create" data-nav="#/studio">${icon('plus', 19)}<span>Create</span></button>
      <button class="dock-btn ${currentBase === 'communities' || currentBase === 'community' ? 'active' : ''}" data-nav="#/communities">${icon('users', 18)}<span>Guilds</span></button>
      <button class="dock-btn ${currentBase === 'library' ? 'active' : ''}" data-nav="#/library">${icon('bookmark', 18)}<span>Library</span></button>
    </nav>

    <button class="btn btn-sm scroll-top-btn" id="btn-scroll-top" aria-label="Back to top">
      ${icon('arrowUp', 15)} Top
    </button>
  `;

  bindShellEvents();
  routeView();
}

function bindShellEvents() {
  document.getElementById('btn-brand-home').addEventListener('click', () => {
    updateState({ searchQuery: '', selectedCategory: 'All' });
    navigate('#/');
  });

  document.getElementById('btn-sidebar-toggle').addEventListener('click', () => {
    if (window.innerWidth <= 960) {
      updateState({ mobileMenuOpen: !state.mobileMenuOpen });
    } else {
      updateState({ sidebarCollapsed: !state.sidebarCollapsed });
    }
  });

  document.getElementById('btn-dynamic-island')?.addEventListener('click', openCommandPalette);
  document.getElementById('btn-theme-toggle').addEventListener('click', toggleTheme);
  document.getElementById('btn-top-upload').addEventListener('click', () => navigate('#/studio'));
  document.getElementById('btn-top-mod')?.addEventListener('click', () => navigate('#/moderation'));
  document.getElementById('btn-top-signin')?.addEventListener('click', () => openAuthModal('login'));
  document.getElementById('btn-scroll-top')?.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  document.querySelectorAll('[data-nav]').forEach((btn) => {
    btn.addEventListener('click', () => {
      updateState({ mobileMenuOpen: false });
      navigate(btn.dataset.nav);
    });
  });

  // Search + Live Autocomplete
  const searchForm = document.getElementById('global-search-form');
  const searchInput = document.getElementById('global-search-input');
  const sugBox = document.getElementById('search-suggestions');
  let sugTimer = null;

  searchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    sugBox.classList.remove('open');
    updateState({ searchQuery: searchInput.value.trim() });
    if ((window.location.hash || '#/') !== '#/') navigate('#/');
    else routeView();
  });

  searchInput.addEventListener('input', () => {
    clearTimeout(sugTimer);
    const val = searchInput.value.trim();
    if (!val) {
      sugBox.classList.remove('open');
      return;
    }
    sugTimer = setTimeout(async () => {
      try {
        const res = await api(`/api/videos/search/suggestions?q=${encodeURIComponent(val)}`);
        const items = [
          ...res.channels.map(
            (c) => `<div class="suggestion-row" data-sug-nav="#/channel/${esc(c.handle)}"><img class="avatar avatar-sm" src="${esc(c.avatar_url)}" /> <strong>${esc(c.name)}</strong> <span class="muted mono">${esc(c.handle)}</span></div>`
          ),
          ...res.videos.map(
            (v) => `<div class="suggestion-row" data-sug-nav="#/watch/${esc(v.id)}">${icon('search', 14)} <span>${esc(v.title)}</span></div>`
          ),
        ];
        if (items.length) {
          sugBox.innerHTML = items.join('');
          sugBox.classList.add('open');
          sugBox.querySelectorAll('[data-sug-nav]').forEach((el) => {
            el.addEventListener('click', () => {
              sugBox.classList.remove('open');
              navigate(el.dataset.sugNav);
            });
          });
        } else {
          sugBox.classList.remove('open');
        }
      } catch {
        sugBox.classList.remove('open');
      }
    }, 200);
  });

  // Notifications Popover
  document.getElementById('btn-top-notif').addEventListener('click', async (e) => {
    e.stopPropagation();
    const pop = document.getElementById('notif-popover');
    document.getElementById('account-popover').innerHTML = '';
    if (activeDropdown === 'notifications') {
      pop.innerHTML = '';
      activeDropdown = null;
      return;
    }
    if (!state.user) {
      openAuthModal('login');
      return;
    }
    activeDropdown = 'notifications';
    const data = await api('/api/notifications');
    pop.innerHTML = `
      <div class="dropdown-menu">
        <div style="display:flex; align-items:center; justify-content:space-between; padding:6px 8px 10px; border-bottom:1px solid var(--border-subtle); margin-bottom:6px;">
          <strong>Notifications</strong>
          <button class="btn btn-sm" id="mark-all-read">Mark all read</button>
        </div>
        ${
          data.notifications.length
            ? data.notifications
                .map(
                  (n) => `
              <div class="suggestion-row" style="flex-direction:column; align-items:flex-start; gap:3px; ${n.is_read ? 'opacity:0.65;' : ''}" data-notif-link="${esc(n.link || '#/')}">
                <div style="font-weight:700; font-size:13px;">${esc(n.title)}</div>
                <div class="muted" style="font-size:12px;">${esc(n.message)}</div>
                <div class="muted mono" style="font-size:10.5px;">${timeAgo(n.created_at)}</div>
              </div>
            `
                )
                .join('')
            : `<div class="muted" style="padding:20px; text-align:center;">All caught up!</div>`
        }
      </div>
    `;
    pop.querySelector('#mark-all-read')?.addEventListener('click', async () => {
      await api('/api/notifications/read-all', { method: 'POST' });
      await refreshSession();
      pop.innerHTML = '';
      activeDropdown = null;
    });
    pop.querySelectorAll('[data-notif-link]').forEach((el) => {
      el.addEventListener('click', () => {
        pop.innerHTML = '';
        activeDropdown = null;
        navigate(el.dataset.notifLink);
      });
    });
  });

  // Account Popover
  document.getElementById('btn-top-account')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const pop = document.getElementById('account-popover');
    document.getElementById('notif-popover').innerHTML = '';
    if (activeDropdown === 'account') {
      pop.innerHTML = '';
      activeDropdown = null;
      return;
    }
    activeDropdown = 'account';
    pop.innerHTML = `
      <div class="dropdown-menu">
        <div style="padding:10px; border-bottom:1px solid var(--border-subtle); margin-bottom:6px;">
          <div style="display:flex; align-items:center; gap:10px;">
            <img class="avatar avatar-md" src="${esc(state.user.avatar_url)}" />
            <div>
              <div style="font-weight:700;">${esc(state.user.display_name)}</div>
              <div class="muted mono" style="font-size:11.5px;">@${esc(state.user.username)}</div>
              <div style="margin-top:4px;">${roleBadgeHtml(state.user.role) || '<span class="role-badge role-creator">Creator</span>'}</div>
            </div>
          </div>
        </div>
        <button class="suggestion-row" style="width:100%; border:none; background:transparent;" id="acc-create-ch">${icon('plus', 15)} Create New Channel</button>
        <button class="suggestion-row" style="width:100%; border:none; background:transparent;" id="acc-studio">${icon('video', 15)} Creator Studio</button>
        <button class="suggestion-row" style="width:100%; border:none; background:transparent;" id="acc-switch">${icon('users', 15)} Sign In Another Account</button>
        <button class="suggestion-row" style="width:100%; border:none; background:transparent; color:var(--accent-rose);" id="acc-logout">${icon('x', 15)} Sign Out</button>
      </div>
    `;

    pop.querySelector('#acc-create-ch').addEventListener('click', () => {
      pop.innerHTML = '';
      openCreateChannelModal();
    });
    pop.querySelector('#acc-studio').addEventListener('click', () => {
      pop.innerHTML = '';
      navigate('#/studio');
    });
    pop.querySelector('#acc-switch').addEventListener('click', () => {
      pop.innerHTML = '';
      openAuthModal('login');
    });
    pop.querySelector('#acc-logout').addEventListener('click', async () => {
      await api('/api/auth/logout', { method: 'POST' });
      setToken('');
      await refreshSession();
      pop.innerHTML = '';
      showToast('Signed out', 'info');
      navigate('#/');
    });
  });
}

// Register global dismiss listener once so re-renders never stack listeners
document.addEventListener('click', () => {
  const np = document.getElementById('notif-popover');
  const ap = document.getElementById('account-popover');
  const sb = document.getElementById('search-suggestions');
  if (np) np.innerHTML = '';
  if (ap) ap.innerHTML = '';
  document.querySelectorAll('.card-action-menu').forEach((m) => m.remove());
  sb?.classList.remove('open');
  activeDropdown = null;
});

async function routeView() {
  const host = document.getElementById('view-host');
  if (!host) return;
  const { segments, query } = parseRoute(state.route);
  const base = segments[0] || '';

  if (base !== 'watch') cleanupWatchPlayer();
  if (base !== 'shorts') cleanupShortsKeys();

  try {
    if (!base) {
      await renderHomeView(host);
    } else if (base === 'watch' && segments[1]) {
      await renderWatchView(host, segments[1], query);
    } else if (base === 'shorts') {
      await renderShortsView(host, query);
    } else if (base === 'channels') {
      await renderChannelsDirectory(host);
    } else if (base === 'channel' && segments[1]) {
      await renderChannelPage(host, decodeURIComponent(segments[1]));
    } else if (base === 'studio') {
      await renderStudioView(host);
    } else if (base === 'communities') {
      await renderCommunitiesView(host);
    } else if (base === 'community' && segments[1]) {
      await renderCommunityDetailView(host, segments[1]);
    } else if (base === 'moderation') {
      await renderModerationView(host);
    } else if (base === 'admin') {
      await renderAdminCouncilView(host);
    } else if (base === 'subscriptions') {
      await renderSubscriptionsView(host);
    } else if (base === 'history' || base === 'liked' || base === 'library') {
      await renderLibraryView(host, base);
    } else {
      await renderHomeView(host);
    }
  } catch (err) {
    host.innerHTML = `
      <div class="glass-card animate-page" style="padding:48px 24px; text-align:center; max-width:520px; margin:40px auto;">
        <div style="color:var(--accent-rose); margin-bottom:12px;">${icon('alert', 40)}</div>
        <h2 style="margin:0 0 8px; font-family:var(--font-display);">Unable to load view</h2>
        <p class="muted" style="margin:0 0 18px; font-size:14px;">${esc(err?.message || 'A network error occurred.')}</p>
        <button class="btn btn-primary" id="btn-retry-route">Retry</button>
      </div>
    `;
    host.querySelector('#btn-retry-route')?.addEventListener('click', () => routeView());
  }
}

window.addEventListener('hashchange', () => {
  updateState({ route: window.location.hash || '#/' });
});

subscribeState(() => {
  renderShell();
});

async function bootstrap() {
  await refreshSession();
  renderShell();
}

window.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    openCommandPalette();
    return;
  }
  const tag = (document.activeElement?.tagName || '').toLowerCase();
  if (e.key === '/' && tag !== 'input' && tag !== 'textarea' && tag !== 'select') {
    const inp = document.getElementById('global-search-input');
    if (inp) {
      e.preventDefault();
      inp.focus();
      inp.select();
    }
  }
});

window.addEventListener(
  'scroll',
  () => {
    const btn = document.getElementById('btn-scroll-top');
    if (btn) btn.classList.toggle('visible', window.scrollY > 360);
  },
  { passive: true }
);

bootstrap();
