import { api } from '../api.js';
import { icon } from '../icons.js';
import { navigate, state, updateState } from '../state.js';
import {
  burstParticles,
  esc,
  formatDuration,
  formatViews,
  openModal,
  roleBadgeHtml,
  showToast,
  statusBadgeHtml,
  timeAgo,
} from '../ui.js';
import { closeMiniplayer, mountProPlayer } from '../components/player.js';
import { openAuthModal } from '../components/authModal.js';

let activePlayerHandle = null;

export function cleanupWatchPlayer() {
  if (activePlayerHandle) {
    activePlayerHandle.destroy();
    activePlayerHandle = null;
  }
}

export async function renderWatchView(container, videoId, queryParams = {}) {
  cleanupWatchPlayer();
  closeMiniplayer();

  container.innerHTML = `<div class="muted" style="padding:40px; text-align:center;">Loading Cinema Stream...</div>`;

  let data;
  try {
    data = await api(`/api/videos/${encodeURIComponent(videoId)}`);
  } catch (err) {
    container.innerHTML = `
      <div class="glass-card animate-page" style="padding:48px 24px; text-align:center; max-width:560px; margin:40px auto;">
        <div style="color:var(--accent-amber); margin-bottom:12px;">${icon('shield', 42)}</div>
        <h2 style="margin:0 0 8px;">Video Unavailable</h2>
        <p class="muted" style="margin:0 0 20px;">${esc(err.message)}</p>
        <button class="btn btn-primary" onclick="location.hash='#/'">Back to Home</button>
      </div>
    `;
    return;
  }

  const { video, up_next, comments, saved_playlists } = data;
  let currentReaction = video.user_reaction;
  let likeCount = video.like_count;
  let dislikeCount = video.dislike_count;
  let isSubscribed = video.is_subscribed;
  let subCount = video.channel_subscribers;
  let bellMode = video.bell_mode || 'all';
  let descExpanded = false;

  const initialTime = Number(queryParams.t || 0);

  const likeTotal = Math.max(1, likeCount + dislikeCount);
  const likeRatioPct = Math.round((likeCount / likeTotal) * 100);

  container.innerHTML = `
    <div class="watch-layout animate-page" id="watch-layout">
      <div>
        ${video.status !== 'approved' ? `
          <div class="glass-card" style="padding:12px 16px; margin-bottom:14px; border-color:rgba(245,158,11,0.45); display:flex; align-items:center; justify-content:space-between; gap:12px;">
            <div style="display:flex; align-items:center; gap:10px;">
              ${statusBadgeHtml(video.status)}
              <span class="muted" style="font-size:13px;">Private preview — only visible to the uploader and SIGRCMAX Moderator Team until approved.</span>
            </div>
            ${['head_admin', 'admin', 'moderator'].includes(state.user?.role) ? `<button class="btn btn-sm btn-primary" onclick="location.hash='#/moderation'">Review in Mod Hub</button>` : ''}
          </div>
        ` : ''}

        <div id="watch-player-host"></div>

        <h1 style="margin:8px 0 12px; font-family:var(--font-display); font-size:21px; font-weight:800; line-height:1.3;">
          ${esc(video.title)}
        </h1>

        <div style="display:flex; align-items:center; justify-content:space-between; gap:14px; flex-wrap:wrap; margin-bottom:16px;">
          <!-- Channel Bar -->
          <div style="display:flex; align-items:center; gap:12px; flex-wrap:wrap;">
            <img class="avatar avatar-md" src="${esc(video.channel_avatar)}" alt="${esc(video.channel_name)}" style="cursor:pointer;" id="watch-ch-avatar" />
            <div style="cursor:pointer;" id="watch-ch-meta">
              <div style="display:flex; align-items:center; gap:6px; font-weight:700; font-size:15px;">
                <span>${esc(video.channel_name)}</span>
                ${video.channel_verified ? `<span style="color:var(--accent-cyan); display:inline-flex;">${icon('checkCircle', 15)}</span>` : ''}
                ${roleBadgeHtml(video.owner_role)}
              </div>
              <div class="muted" style="font-size:12.5px;" id="watch-sub-count">${formatViews(subCount)} subscribers</div>
            </div>

            <div style="display:flex; align-items:center; gap:6px; margin-left:8px;">
              <button class="btn ${isSubscribed ? 'btn-subscribed' : 'btn-primary'}" id="btn-subscribe">
                ${isSubscribed ? `${icon('bell', 15)} Subscribed` : `${icon('plus', 15)} Subscribe`}
              </button>
              ${isSubscribed ? `
                <select class="select" id="bell-mode-select" style="width:auto; padding:7px 10px; border-radius:999px; font-size:12.5px;" aria-label="Notification preference">
                  <option value="all" ${bellMode === 'all' ? 'selected' : ''}>All alerts</option>
                  <option value="personalized" ${bellMode === 'personalized' ? 'selected' : ''}>Personalized</option>
                  <option value="none" ${bellMode === 'none' ? 'selected' : ''}>Muted</option>
                </select>
              ` : ''}
            </div>
          </div>

          <!-- Action Buttons -->
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <div style="display:flex; flex-direction:column; gap:3px;">
              <div class="reaction-pill">
                <button class="reaction-seg ${currentReaction === 'like' ? 'active-like' : ''}" id="btn-like">
                  ${icon('thumbsUp', 16)} <span id="like-num">${formatViews(likeCount)}</span>
                </button>
                <div class="reaction-divider"></div>
                <button class="reaction-seg ${currentReaction === 'dislike' ? 'active-dislike' : ''}" id="btn-dislike" aria-label="Dislike">
                  ${icon('thumbsDown', 16)}
                </button>
              </div>
              <div style="height:3px; border-radius:99px; background:rgba(255,255,255,0.1); overflow:hidden;">
                <div id="like-ratio-bar" style="height:100%; width:${likeRatioPct}%; background:var(--accent-cyan); transition:width 0.3s;"></div>
              </div>
            </div>

            <button class="btn" id="btn-share">${icon('share', 16)} Share</button>
            <button class="btn" id="btn-save-playlist">${icon('bookmark', 16)} ${saved_playlists.length ? 'Saved' : 'Save'}</button>
            <div style="display:inline-flex; gap:4px; background:var(--bg-chip); padding:3px 6px; border-radius:var(--radius-pill); border:1px solid var(--border-subtle);" title="Send Live Reaction">
              <button type="button" class="icon-btn" data-live-rx="🔥" style="width:30px; height:30px; font-size:15px;">🔥</button>
              <button type="button" class="icon-btn" data-live-rx="⚡" style="width:30px; height:30px; font-size:15px;">⚡</button>
              <button type="button" class="icon-btn" data-live-rx="👏" style="width:30px; height:30px; font-size:15px;">👏</button>
              <button type="button" class="icon-btn" data-live-rx="❤️" style="width:30px; height:30px; font-size:15px;">❤️</button>
            </div>
            ${video.community_id ? `
              <button class="btn" style="border-color:rgba(6,182,212,0.4);" onclick="location.hash='#/community/${esc(video.community_id)}'">
                ${icon('users', 16)} ${esc(video.community_name)}
              </button>
            ` : ''}
          </div>
        </div>

        <!-- Description & Chapters Box -->
        <div class="glass-card" style="padding:16px 18px; margin-bottom:22px;">
          <div style="display:flex; align-items:center; gap:12px; flex-wrap:wrap; font-size:13.5px; font-weight:700; margin-bottom:8px;">
            <span>${formatViews(video.views)} views</span>
            <span>•</span>
            <span>${timeAgo(video.published_at || video.created_at)}</span>
            <span>•</span>
            <span class="chip" style="padding:3px 10px; font-size:12px;">${esc(video.category)}</span>
            ${video.reviewer_name ? `<span class="status-pill status-approved" style="font-size:11px;">${icon('shield', 12)} Approved by ${esc(video.reviewer_name)}</span>` : ''}
          </div>

          <div id="desc-body" style="font-size:14px; line-height:1.6; color:var(--text-secondary); white-space:pre-line; max-height:68px; overflow:hidden;">
            ${esc(video.description || 'No description provided.')}
          </div>
          <button class="btn btn-sm" id="toggle-desc" style="margin-top:8px;">Show more</button>

          ${video.chapters?.length ? `
            <div style="margin-top:14px; padding-top:12px; border-top:1px solid var(--border-subtle);">
              <div style="font-size:12px; font-weight:700; text-transform:uppercase; letter-spacing:0.08em; color:var(--accent-cyan); margin-bottom:8px;">Interactive Chapters</div>
              <div style="display:flex; gap:8px; flex-wrap:wrap;">
                ${video.chapters
                  .map(
                    (ch) => `<button class="chip" data-seek-sec="${Number(ch.time)}"><span class="mono" style="color:var(--accent-cyan);">${formatDuration(ch.time)}</span> ${esc(ch.title)}</button>`
                  )
                  .join('')}
              </div>
            </div>
          ` : ''}
        </div>

        <!-- Comments Section -->
        <section>
          <div style="display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; margin-bottom:16px;">
            <h2 style="margin:0; font-family:var(--font-display); font-size:18px;">
              <span id="comment-count-num">${comments.length}</span> Comments
            </h2>
            <div style="display:inline-flex; gap:6px;">
              <button type="button" class="chip active" data-comment-sort="top" style="padding:5px 11px; font-size:12px;">Top</button>
              <button type="button" class="chip" data-comment-sort="newest" style="padding:5px 11px; font-size:12px;">Newest</button>
            </div>
          </div>

          <form id="comment-form" class="glass-card" style="padding:14px; margin-bottom:20px;">
            <div style="display:flex; gap:12px; align-items:flex-start;">
              <img class="avatar" src="${esc(state.user?.avatar_url || video.channel_avatar)}" alt="You" />
              <div style="flex:1;">
                <textarea class="textarea" name="content" placeholder="${state.user ? 'Add a comment... Tip: include timestamps like 00:03 to deep-link the video!' : 'Sign in to join the conversation...'}" style="min-height:66px; margin-bottom:10px;"></textarea>
                <div style="display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px;">
                  ${state.channels.length ? `
                    <label style="font-size:12.5px; display:flex; align-items:center; gap:6px;" class="muted">
                      Comment as:
                      <select class="select" name="channel_id" style="width:auto; padding:5px 10px; font-size:12.5px;">
                        <option value="">Personal (${esc(state.user.display_name)})</option>
                        ${state.channels.map((c) => `<option value="${esc(c.id)}">${esc(c.name)} (${esc(c.handle)})</option>`).join('')}
                      </select>
                    </label>
                  ` : '<span class="muted" style="font-size:12px;">Supports timestamps like 00:04</span>'}
                  <div style="display:flex; align-items:center; gap:8px;">
                    <button type="button" class="btn btn-sm" id="btn-insert-ts" title="Insert current video timestamp">${icon('clock', 13)} Timestamp</button>
                    <button type="submit" class="btn btn-primary btn-sm">${icon('message', 14)} Post Comment</button>
                  </div>
                </div>
              </div>
            </div>
          </form>

          <div id="comments-list"></div>
        </section>
      </div>

      <!-- Up Next Queue -->
      <aside class="glass-card" style="padding:16px;">
        <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:14px;">
          <h3 style="margin:0; font-family:var(--font-display); font-size:16px;">Up Next</h3>
          <label style="display:inline-flex; align-items:center; gap:8px; cursor:pointer; font-size:12px;" class="muted">
            <span>Autoplay</span>
            <button type="button" class="switch-btn ${state.autoplayNext ? 'on' : ''}" id="autoplay-switch" aria-pressed="${state.autoplayNext}" aria-label="Toggle Autoplay Next">
              <span class="switch-knob"></span>
            </button>
          </label>
        </div>
        <div style="display:flex; flex-direction:column; gap:12px;" id="up-next-list">
          ${up_next
            .map(
              (u) => `
              <div class="suggestion-row" style="padding:6px; align-items:flex-start;" data-next-id="${esc(u.id)}">
                <div style="position:relative; width:148px; aspect-ratio:16/9; border-radius:9px; overflow:hidden; flex-shrink:0; background:#090d1a;">
                  <img src="${esc(u.thumbnail_url)}" alt="${esc(u.title)}" style="width:100%; height:100%; object-fit:cover;" />
                  <span class="thumb-duration" style="font-size:10px; padding:2px 5px;">${formatDuration(u.duration_sec)}</span>
                </div>
                <div style="min-width:0; flex:1;">
                  <div style="font-size:13px; font-weight:700; line-height:1.3; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden;">${esc(u.title)}</div>
                  <div class="muted" style="font-size:12px; margin-top:4px;">${esc(u.channel_name)}</div>
                  <div class="muted" style="font-size:11.5px;">${formatViews(u.views)} views</div>
                </div>
              </div>
            `
            )
            .join('')}
        </div>
      </aside>
    </div>
  `;

  // Mount Video Player
  const watchLayout = container.querySelector('#watch-layout');
  activePlayerHandle = mountProPlayer(container.querySelector('#watch-player-host'), video, {
    initialTime,
    onTheaterToggle: () => watchLayout.classList.toggle('theater'),
    onEnded: () => {
      if (up_next.length > 0 && state.autoplayNext) {
        activePlayerHandle?.showAutoplayOverlay(up_next[0], () => navigate(`#/watch/${up_next[0].id}`));
      } else if (up_next.length > 0) {
        showToast(`Up next: ${up_next[0].title}`, 'info');
      }
    },
  });

  const apSwitch = container.querySelector('#autoplay-switch');
  apSwitch?.addEventListener('click', () => {
    const next = !state.autoplayNext;
    updateState({ autoplayNext: next }, { silent: true });
    apSwitch.classList.toggle('on', next);
    apSwitch.setAttribute('aria-pressed', String(next));
    showToast(`Autoplay ${next ? 'enabled' : 'disabled'}`, 'info');
  });

  // Channel links
  const openCh = () => navigate(`#/channel/${encodeURIComponent(video.channel_handle)}`);
  container.querySelector('#watch-ch-avatar').addEventListener('click', openCh);
  container.querySelector('#watch-ch-meta').addEventListener('click', openCh);

  // Chapters click
  container.querySelectorAll('[data-seek-sec]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activePlayerHandle?.seekTo(Number(btn.dataset.seekSec));
    });
  });

  // Expand description
  container.querySelector('#toggle-desc').addEventListener('click', (e) => {
    descExpanded = !descExpanded;
    container.querySelector('#desc-body').style.maxHeight = descExpanded ? 'none' : '68px';
    e.target.textContent = descExpanded ? 'Show less' : 'Show more';
  });

  // Up next navigation
  container.querySelectorAll('[data-next-id]').forEach((row) => {
    row.addEventListener('click', () => navigate(`#/watch/${row.dataset.nextId}`));
  });

  // Like / Dislike
  const likeBtn = container.querySelector('#btn-like');
  const dislikeBtn = container.querySelector('#btn-dislike');
  const handleReaction = async (kind, btnEl) => {
    if (!state.user) {
      openAuthModal('login');
      return;
    }
    try {
      const res = await api(`/api/videos/${video.id}/react`, {
        method: 'POST',
        body: JSON.stringify({ reaction: kind }),
      });
      currentReaction = res.user_reaction;
      likeCount = res.like_count;
      dislikeCount = res.dislike_count;
      likeBtn.classList.toggle('active-like', currentReaction === 'like');
      dislikeBtn.classList.toggle('active-dislike', currentReaction === 'dislike');
      container.querySelector('#like-num').textContent = formatViews(likeCount);
      const tot = Math.max(1, likeCount + dislikeCount);
      container.querySelector('#like-ratio-bar').style.width = `${Math.round((likeCount / tot) * 100)}%`;
      if (currentReaction === 'like') burstParticles(btnEl, '#06b6d4');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };
  likeBtn.addEventListener('click', () => handleReaction('like', likeBtn));
  dislikeBtn.addEventListener('click', () => handleReaction('dislike', dislikeBtn));

  container.querySelectorAll('[data-live-rx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      burstParticles(btn, '#06b6d4');
      const stage = container.querySelector('.player-frame');
      if (!stage) return;
      const floater = document.createElement('div');
      floater.textContent = btn.dataset.liveRx;
      floater.style.cssText = `position:absolute; right:${18 + Math.random() * 60}px; bottom:56px; font-size:28px; pointer-events:none; z-index:9; transition:transform 1.1s cubic-bezier(0.22,1,0.36,1), opacity 1.1s ease;`;
      stage.appendChild(floater);
      requestAnimationFrame(() => {
        floater.style.transform = `translateY(-140px) scale(1.4) rotate(${(Math.random() - 0.5) * 26}deg)`;
        floater.style.opacity = '0';
      });
      setTimeout(() => floater.remove(), 1150);
    });
  });

  // Subscribe + Bell
  const subBtn = container.querySelector('#btn-subscribe');
  subBtn.addEventListener('click', async () => {
    if (!state.user) {
      openAuthModal('login');
      return;
    }
    try {
      const res = await api(`/api/channels/${video.channel_id}/subscribe`, {
        method: 'POST',
        body: JSON.stringify({ bell_mode: isSubscribed ? 'unsubscribe' : 'all' }),
      });
      isSubscribed = res.subscribed;
      subCount = res.subscriber_count;
      if (isSubscribed) burstParticles(subBtn, '#3b82f6');
      showToast(isSubscribed ? `Subscribed to ${video.channel_name}!` : 'Unsubscribed', isSubscribed ? 'success' : 'info');
      renderWatchView(container, videoId, queryParams);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  container.querySelector('#bell-mode-select')?.addEventListener('change', async (e) => {
    try {
      await api(`/api/channels/${video.channel_id}/subscribe`, {
        method: 'POST',
        body: JSON.stringify({ bell_mode: e.target.value }),
      });
      showToast(`Notification alerts set to: ${e.target.value}`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  // Share Modal with Optional Timestamp
  container.querySelector('#btn-share').addEventListener('click', () => {
    const curSec = Math.floor(activePlayerHandle?.getCurrentTime?.() || 0);
    const curStamp = formatDuration(curSec);
    const baseUrl = `${window.location.origin}/#/watch/${video.id}`;
    const timedUrl = `${baseUrl}?t=${curSec}`;

    openModal(
      `
      <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:14px;">
        <h3 style="margin:0; font-family:var(--font-display);">Share Video</h3>
        <button class="icon-btn" data-close-modal>${icon('x', 18)}</button>
      </div>
      <div class="field">
        <label>Shareable Link</label>
        <div style="display:flex; gap:8px;">
          <input class="input mono" id="share-url-input" readonly value="${esc(baseUrl)}" style="font-size:12.5px;" />
          <button class="btn btn-primary" id="share-copy-btn">${icon('copy', 15)} Copy</button>
        </div>
      </div>
      <label style="display:flex; align-items:center; gap:9px; font-size:13.5px; cursor:pointer; margin-top:8px;">
        <input type="checkbox" id="share-ts-check" style="accent-color:var(--accent-cyan); width:16px; height:16px;" />
        <span>Start video at <strong class="mono" style="color:var(--accent-cyan);">${curStamp}</strong></span>
      </label>
      `,
      {
        onMount: (panel, close) => {
          const inp = panel.querySelector('#share-url-input');
          const chk = panel.querySelector('#share-ts-check');
          chk.addEventListener('change', () => {
            inp.value = chk.checked ? timedUrl : baseUrl;
          });
          panel.querySelector('#share-copy-btn').addEventListener('click', async () => {
            try {
              await navigator.clipboard.writeText(inp.value);
              showToast('Share link copied to clipboard!', 'success');
              close();
            } catch {
              inp.select();
              showToast('Select and copy the URL', 'info');
            }
          });
        },
      }
    );
  });

  // Save to Playlist Modal
  container.querySelector('#btn-save-playlist').addEventListener('click', async () => {
    if (!state.user) {
      openAuthModal('login');
      return;
    }
    const lib = await api('/api/library');
    openModal(
      `
      <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:14px;">
        <h3 style="margin:0; font-family:var(--font-display);">Save to Playlist</h3>
        <button class="icon-btn" data-close-modal>${icon('x', 18)}</button>
      </div>
      <div id="pl-list" style="display:flex; flex-direction:column; gap:8px; margin-bottom:16px;">
        ${lib.playlists
          .map((pl) => {
            const has = pl.videos.some((x) => x.id === video.id);
            return `
              <button class="btn" style="justify-content:space-between;" data-pl-id="${esc(pl.id)}">
                <span>${esc(pl.name)}</span>
                <span>${has ? `${icon('checkCircle', 16)} Saved` : `${icon('plus', 16)} Add`}</span>
              </button>
            `;
          })
          .join('')}
      </div>
      <form id="new-pl-form" style="display:flex; gap:8px;">
        <input class="input" name="name" placeholder="Create new playlist..." required />
        <button class="btn btn-primary" type="submit">Create</button>
      </form>
      `,
      {
        onMount: (panel, close) => {
          panel.querySelectorAll('[data-pl-id]').forEach((b) => {
            b.addEventListener('click', async () => {
              const res = await api(`/api/playlists/${b.dataset.plId}/items`, {
                method: 'POST',
                body: JSON.stringify({ video_id: video.id }),
              });
              showToast(res.saved ? 'Saved to playlist!' : 'Removed from playlist', 'success');
              close();
            });
          });
          panel.querySelector('#new-pl-form').addEventListener('submit', async (e) => {
            e.preventDefault();
            const name = new FormData(e.target).get('name');
            const created = await api('/api/playlists', {
              method: 'POST',
              body: JSON.stringify({ name }),
            });
            await api(`/api/playlists/${created.playlist.id}/items`, {
              method: 'POST',
              body: JSON.stringify({ video_id: video.id }),
            });
            showToast(`Saved to "${name}"!`, 'success');
            close();
          });
        },
      }
    );
  });

  // Render Threaded Comments with Interactive Timestamp Links & Sorting
  let commentItems = [...comments];
  let commentSort = 'top';
  const renderCommentText = (txt) => {
    const safe = esc(txt);
    return safe.replace(/\b(\d{1,2}:\d{2})\b/g, (m) => {
      const [mm, ss] = m.split(':').map(Number);
      return `<button type="button" class="chip" data-ts-seek="${mm * 60 + ss}" style="padding:1px 7px; font-size:12px; color:var(--accent-cyan); font-family:var(--font-mono);">${m}</button>`;
    });
  };

  container.querySelectorAll('[data-comment-sort]').forEach((btn) => {
    btn.addEventListener('click', () => {
      commentSort = btn.dataset.commentSort;
      container.querySelectorAll('[data-comment-sort]').forEach((b) => b.classList.toggle('active', b === btn));
      paintComments();
    });
  });

  function paintComments() {
    const host = container.querySelector('#comments-list');
    container.querySelector('#comment-count-num').textContent = commentItems.length;
    const roots = commentItems
      .filter((c) => !c.parent_id)
      .sort((a, b) => {
        if ((b.is_pinned ? 1 : 0) !== (a.is_pinned ? 1 : 0)) return (b.is_pinned ? 1 : 0) - (a.is_pinned ? 1 : 0);
        if (commentSort === 'newest') return (b.created_at || 0) - (a.created_at || 0);
        return (b.like_count || 0) - (a.like_count || 0) || (b.created_at || 0) - (a.created_at || 0);
      });
    const repliesMap = new Map();
    commentItems.filter((c) => c.parent_id).forEach((r) => {
      const list = repliesMap.get(r.parent_id) || [];
      list.push(r);
      repliesMap.set(r.parent_id, list);
    });

    const isUploader = state.user && state.user.id === video.uploader_id;
    const isMod = state.user && ['head_admin', 'admin', 'moderator'].includes(state.user.role);

    const renderSingle = (c, isReply = false) => {
      const displayName = c.comment_channel_name || c.author_name;
      const avatar = c.comment_channel_avatar || c.author_avatar;
      const handle = c.comment_channel_handle || `@${c.author_username}`;
      const canDelete = state.user && (state.user.id === c.user_id || isUploader || isMod);

      return `
        <div class="glass-card" style="padding:14px 16px; margin-bottom:10px; ${isReply ? 'margin-left:44px; background:rgba(255,255,255,0.03);' : ''}">
          <div style="display:flex; gap:12px;">
            <img class="avatar ${isReply ? 'avatar-sm' : ''}" src="${esc(avatar)}" alt="${esc(displayName)}" />
            <div style="flex:1; min-width:0;">
              <div style="display:flex; align-items:center; gap:7px; flex-wrap:wrap; margin-bottom:5px;">
                ${c.is_pinned ? `<span class="status-pill status-changes_requested" style="padding:2px 8px; font-size:10px;">${icon('pin', 11)} Pinned</span>` : ''}
                <strong style="font-size:13.5px;">${esc(displayName)}</strong>
                <span class="muted mono" style="font-size:11.5px;">${esc(handle)}</span>
                ${roleBadgeHtml(c.author_role)}
                <span class="muted" style="font-size:11.5px;">• ${timeAgo(c.created_at)}</span>
              </div>
              <div style="font-size:14px; line-height:1.5; margin-bottom:9px;">${renderCommentText(c.content)}</div>
              <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
                <button class="btn btn-sm" data-c-like="${esc(c.id)}" style="${c.user_liked ? 'color:var(--accent-cyan); border-color:rgba(6,182,212,0.45);' : ''}">
                  ${icon('thumbsUp', 13)} ${c.like_count}
                </button>
                ${c.is_hearted ? `<span class="role-badge" style="background:rgba(244,63,94,0.2); color:#fb7185; border-color:rgba(244,63,94,0.4);">${icon('heart', 11)} Creator Heart</span>` : ''}
                ${!isReply ? `<button class="btn btn-sm" data-c-reply="${esc(c.id)}">Reply</button>` : ''}
                ${isUploader ? `<button class="btn btn-sm" data-c-heart="${esc(c.id)}">${icon('heart', 13)} Heart</button>` : ''}
                ${(isUploader || isMod) && !isReply ? `<button class="btn btn-sm" data-c-pin="${esc(c.id)}">${icon('pin', 13)} ${c.is_pinned ? 'Unpin' : 'Pin'}</button>` : ''}
                ${canDelete ? `<button class="btn btn-sm" data-c-del="${esc(c.id)}">${icon('trash', 13)}</button>` : ''}
              </div>
              <div id="reply-box-${esc(c.id)}"></div>
            </div>
          </div>
        </div>
      `;
    };

    host.innerHTML = roots.length
      ? roots
          .map((c) => {
            const reps = repliesMap.get(c.id) || [];
            return renderSingle(c, false) + reps.map((r) => renderSingle(r, true)).join('');
          })
          .join('')
      : `<div class="muted" style="padding:24px; text-align:center;">Be the first to comment on this video!</div>`;

    host.querySelectorAll('[data-ts-seek]').forEach((b) => {
      b.addEventListener('click', () => activePlayerHandle?.seekTo(Number(b.dataset.tsSeek)));
    });

    host.querySelectorAll('[data-c-like]').forEach((b) => {
      b.addEventListener('click', async () => {
        if (!state.user) return openAuthModal('login');
        const cid = b.dataset.cLike;
        const res = await api(`/api/comments/${cid}/like`, { method: 'POST' });
        const target = commentItems.find((x) => x.id === cid);
        if (target) {
          target.user_liked = res.liked;
          target.like_count = res.like_count;
        }
        paintComments();
      });
    });

    host.querySelectorAll('[data-c-pin]').forEach((b) => {
      b.addEventListener('click', async () => {
        const cid = b.dataset.cPin;
        const res = await api(`/api/comments/${cid}/pin`, { method: 'POST' });
        commentItems.forEach((x) => (x.is_pinned = x.id === cid ? (res.is_pinned ? 1 : 0) : 0));
        paintComments();
      });
    });

    host.querySelectorAll('[data-c-heart]').forEach((b) => {
      b.addEventListener('click', async () => {
        const cid = b.dataset.cHeart;
        const res = await api(`/api/comments/${cid}/heart`, { method: 'POST' });
        const target = commentItems.find((x) => x.id === cid);
        if (target) target.is_hearted = res.is_hearted ? 1 : 0;
        paintComments();
      });
    });

    host.querySelectorAll('[data-c-del]').forEach((b) => {
      b.addEventListener('click', async () => {
        const cid = b.dataset.cDel;
        await api(`/api/comments/${cid}`, { method: 'DELETE' });
        commentItems = commentItems.filter((x) => x.id !== cid && x.parent_id !== cid);
        showToast('Comment removed', 'info');
        paintComments();
      });
    });

    host.querySelectorAll('[data-c-reply]').forEach((b) => {
      b.addEventListener('click', () => {
        if (!state.user) return openAuthModal('login');
        const cid = b.dataset.cReply;
        const box = host.querySelector(`#reply-box-${cid}`);
        box.innerHTML = `
          <form style="display:flex; gap:8px; margin-top:10px;">
            <input class="input" name="reply" placeholder="Write a reply..." required />
            <button class="btn btn-primary btn-sm" type="submit">Reply</button>
          </form>
        `;
        box.querySelector('form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const content = new FormData(e.target).get('reply');
          const res = await api(`/api/videos/${video.id}/comments`, {
            method: 'POST',
            body: JSON.stringify({ content, parent_id: cid, channel_id: state.activeChannelId }),
          });
          commentItems.unshift(res.comment);
          paintComments();
        });
      });
    });
  }

  paintComments();

  container.querySelector('#btn-insert-ts')?.addEventListener('click', () => {
    const ta = container.querySelector('#comment-form textarea[name="content"]');
    if (!ta) return;
    const sec = Math.floor(activePlayerHandle?.getCurrentTime?.() || 0);
    const stamp = `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
    const prefix = ta.value && !ta.value.endsWith(' ') ? ' ' : '';
    ta.value += `${prefix}${stamp} `;
    ta.focus();
  });

  container.querySelector('#comment-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.user) return openAuthModal('login');
    const fd = new FormData(e.target);
    const content = String(fd.get('content') || '').trim();
    if (!content) return;
    try {
      const res = await api(`/api/videos/${video.id}/comments`, {
        method: 'POST',
        body: JSON.stringify({ content, channel_id: fd.get('channel_id') || null }),
      });
      commentItems.unshift(res.comment);
      e.target.reset();
      showToast('Comment posted!', 'success');
      paintComments();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}
