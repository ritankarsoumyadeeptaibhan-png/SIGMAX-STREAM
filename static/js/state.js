import { api, getToken, setToken } from './api.js';

const THEME_KEY = 'sigrcmax_stream_theme';
const LAYOUT_KEY = 'sigrcmax_stream_layout';
const AUTOPLAY_KEY = 'sigrcmax_stream_autoplay';

export const state = {
  user: null,
  channels: [],
  activeChannelId: null,
  unreadNotifications: 0,
  pendingModCount: 0,
  pendingPermissionCount: 0,
  theme: localStorage.getItem(THEME_KEY) || 'dark',
  feedLayout: localStorage.getItem(LAYOUT_KEY) || 'grid',
  autoplayNext: localStorage.getItem(AUTOPLAY_KEY) !== 'false',
  sidebarCollapsed: window.innerWidth < 1180,
  mobileMenuOpen: false,
  searchQuery: '',
  selectedCategory: 'All',
  sortBy: 'trending',
  miniplayer: null, // { video, currentTime }
  route: window.location.hash || '#/',
};

const listeners = new Set();

export function subscribeState(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function updateState(patch, { silent = false } = {}) {
  Object.assign(state, patch);
  if (patch.theme) {
    document.documentElement.setAttribute('data-theme', patch.theme);
    localStorage.setItem(THEME_KEY, patch.theme);
  }
  if (patch.feedLayout) {
    localStorage.setItem(LAYOUT_KEY, patch.feedLayout);
  }
  if (typeof patch.autoplayNext === 'boolean') {
    localStorage.setItem(AUTOPLAY_KEY, String(patch.autoplayNext));
  }
  if (!silent) {
    listeners.forEach((fn) => fn(state));
  }
}

export function toggleTheme() {
  updateState({ theme: state.theme === 'dark' ? 'light' : 'dark' });
}

export async function refreshSession() {
  if (!getToken()) {
    updateState({
      user: null,
      channels: [],
      activeChannelId: null,
      unreadNotifications: 0,
      pendingModCount: 0,
      pendingPermissionCount: 0,
    });
    return null;
  }
  try {
    const data = await api('/api/auth/me');
    const activeChannelId =
      data.channels.find((c) => c.id === state.activeChannelId)?.id ||
      data.channels[0]?.id ||
      null;
    updateState({
      user: data.user,
      channels: data.channels || [],
      activeChannelId,
      unreadNotifications: data.unread_notifications || 0,
      pendingModCount: data.pending_mod_count || 0,
      pendingPermissionCount: data.pending_permission_count || 0,
    });
    return data;
  } catch {
    setToken('');
    updateState({ user: null, channels: [], activeChannelId: null });
    return null;
  }
}

export function navigate(hash) {
  if (window.location.hash !== hash) {
    window.location.hash = hash;
  } else {
    updateState({ route: hash, mobileMenuOpen: false });
  }
}

document.documentElement.setAttribute('data-theme', state.theme);
