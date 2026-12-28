import { api } from '../api.js';
import { icon } from '../icons.js';
import { navigate, state } from '../state.js';
import {
  bindVideoCardInteractions,
  burstParticles,
  esc,
  formatViews,
  openModal,
  renderVideoCard,
  roleBadgeHtml,
  showToast,
} from '../ui.js';
import { openAuthModal, openCreateChannelModal } from '../components/authModal.js';

export async function renderChannelsDirectory(container) {
  container.innerHTML = `<div class="muted" style="padding:40px; text-align:center;">Loading real creator channels...</div>`;
  const data = await api('/api/channels');
  const channels = data.channels || [];

  container.innerHTML = `
    <div class="animate-page">
      <div style="display:flex; align-items:center; justify-content:space-between; gap:14px; flex-wrap:wrap; margin-bottom:22px;">
        <div>
          <h1 style="margin:0 0 4px; font-family:var(--font-display); font-size:24px;">Creator Channels Directory</h1>
          <p class="muted" style="margin:0; font-size:14px;">Real channels created on SIGMAX Stream. Subscribe, watch, or collaborate in Communities.</p>
        </div>
        <button class="btn btn-primary" id="dir-create-ch">${icon('plus', 16)} Create New Channel</button>
      </div>

      <div style="display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; margin-bottom:18px;">
        <div class="chip-scroll" id="ch-cat-chips">
          ${['All', 'SIGMAX OS', 'Technology', 'AI & Science', 'Cinema', 'Music & Audio', 'Design & 3D']
            .map((cat, idx) => `<button class="chip ${idx === 0 ? 'active' : ''}" data-ch-cat="${esc(cat)}">${esc(cat)}</button>`)
            .join('')}
        </div>
        <input class="input" id="ch-search-input" placeholder="Filter channels..." style="width:220px; padding:7px 12px; font-size:13px;" />
      </div>

      <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(310px, 1fr)); gap:16px;" id="channels-grid">
        ${channels.length
          ? channels
          .map(
            (c) => `
          <div class="glass-card interactive reveal-card" style="overflow:hidden; display:flex; flex-direction:column;">
            <div style="height:86px; background:url('${esc(c.banner_url)}') center/cover, linear-gradient(135deg, ${esc(c.accent_color)}, #3b82f6); position:relative;">
              <div style="position:absolute; inset:0; background:linear-gradient(to top, rgba(6,9,19,0.85), transparent);"></div>
            </div>
            <div style="padding:0 18px 18px; margin-top:-28px; position:relative; flex:1; display:flex; flex-direction:column;">
              <div style="display:flex; align-items:flex-end; justify-content:space-between; gap:10px; margin-bottom:10px;">
                <img class="avatar avatar-lg" src="${esc(c.avatar_url)}" alt="${esc(c.name)}" style="border-width:3px; border-color:var(--bg-base);" />
                <button class="btn btn-sm ${c.is_subscribed ? 'btn-subscribed' : 'btn-primary'}" data-sub-ch="${esc(c.id)}">
                  ${c.is_subscribed ? `${icon('bell', 13)} Subscribed` : `${icon('plus', 13)} Subscribe`}
                </button>
              </div>
              <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                <strong style="font-size:17px; font-family:var(--font-display); cursor:pointer;" data-open-ch="${esc(c.handle)}">${esc(c.name)}</strong>
                ${c.verified ? `<span style="color:var(--accent-cyan); display:inline-flex;">${icon('checkCircle', 15)}</span>` : ''}
                ${roleBadgeHtml(c.owner_role)}
              </div>
              <div class="muted mono" style="font-size:12px; margin:3px 0 8px;">${esc(c.handle)} • ${esc(c.category)}</div>
              <p class="muted" style="font-size:13px; line-height:1.45; margin:0 0 14px; flex:1;">${esc(c.description || 'SIGMAX Stream creator channel.')}</p>
              <div style="display:flex; align-items:center; justify-content:space-between; border-top:1px solid var(--border-subtle); padding-top:12px;">
                <span class="muted" style="font-size:12.5px;"><strong>${formatViews(c.subscriber_count)}</strong> subscribers • <strong>${c.video_count}</strong> videos</span>
                <button class="btn btn-sm" data-open-ch="${esc(c.handle)}">Visit Channel</button>
              </div>
            </div>
          </div>
        `
          )
          .join('')
          : `<div class="glass-card muted" style="grid-column:1 / -1; padding:48px 24px; text-align:center;">No channels yet. Create the first channel on SIGMAX Stream!</div>`}
      </div>
    </div>
  `;

  container.querySelector('#dir-create-ch').addEventListener('click', () => {
    openCreateChannelModal(() => renderChannelsDirectory(container));
  });

  let activeChCat = 'All';
  const applyChannelFilter = () => {
    const q = (container.querySelector('#ch-search-input')?.value || '').trim().toLowerCase();
    container.querySelectorAll('#channels-grid > .glass-card').forEach((card, i) => {
      const ch = channels[i];
      if (!ch) return;
      const matchCat = activeChCat === 'All' || ch.category === activeChCat;
      const matchQ = !q || ch.name.toLowerCase().includes(q) || ch.handle.toLowerCase().includes(q);
      card.style.display = matchCat && matchQ ? 'flex' : 'none';
    });
  };
  container.querySelectorAll('[data-ch-cat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeChCat = btn.dataset.chCat;
      container.querySelectorAll('[data-ch-cat]').forEach((b) => b.classList.toggle('active', b === btn));
      applyChannelFilter();
    });
  });
  container.querySelector('#ch-search-input')?.addEventListener('input', applyChannelFilter);

  container.querySelectorAll('[data-open-ch]').forEach((el) => {
    el.addEventListener('click', () => navigate(`#/channel/${encodeURIComponent(el.dataset.openCh)}`));
  });

  container.querySelectorAll('[data-sub-ch]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!state.user) return openAuthModal('login');
      const cid = btn.dataset.subCh;
      const ch = channels.find((x) => x.id === cid);
      const res = await api(`/api/channels/${cid}/subscribe`, {
        method: 'POST',
        body: JSON.stringify({ bell_mode: ch.is_subscribed ? 'unsubscribe' : 'all' }),
      });
      if (res.subscribed) burstParticles(btn, '#06b6d4');
      showToast(res.subscribed ? `Subscribed to ${ch.name}` : `Unsubscribed from ${ch.name}`, res.subscribed ? 'success' : 'info');
      renderChannelsDirectory(container);
    });
  });
}

export async function renderChannelPage(container, handleOrId) {
  container.innerHTML = `<div class="muted" style="padding:40px; text-align:center;">Loading channel...</div>`;
  let data;
  try {
    data = await api(`/api/channels/${encodeURIComponent(handleOrId)}`);
  } catch (err) {
    container.innerHTML = `<div class="glass-card" style="padding:40px; text-align:center;"><h2>Channel Not Found</h2><p class="muted">${esc(err.message)}</p></div>`;
    return;
  }

  const { channel, videos, communities } = data;
  let activeTab = 'videos';

  function paint() {
    const stdVideos = videos.filter((v) => v.video_type === 'standard');
    const clipVideos = videos.filter((v) => v.video_type === 'short');

    container.innerHTML = `
      <div class="animate-page">
        <div class="glass-card" style="overflow:hidden; margin-bottom:22px;">
          <div style="height:210px; background:url('${esc(channel.banner_url)}') center/cover, linear-gradient(135deg, ${esc(channel.accent_color)}, #3b82f6); position:relative;">
            <div style="position:absolute; inset:0; background:linear-gradient(to top, rgba(6,9,19,0.88), transparent 60%);"></div>
          </div>
          <div style="padding:0 24px 22px; margin-top:-44px; position:relative; display:flex; align-items:flex-end; justify-content:space-between; gap:18px; flex-wrap:wrap;">
            <div style="display:flex; align-items:flex-end; gap:18px; flex-wrap:wrap;">
              <img class="avatar avatar-xl" src="${esc(channel.avatar_url)}" alt="${esc(channel.name)}" style="border-width:4px; border-color:var(--bg-base);" />
              <div>
                <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                  <h1 style="margin:0; font-family:var(--font-display); font-size:26px;">${esc(channel.name)}</h1>
                  ${channel.verified ? `<span style="color:var(--accent-cyan); display:inline-flex;">${icon('checkCircle', 19)}</span>` : ''}
                  ${roleBadgeHtml(channel.owner_role)}
                </div>
                <div class="muted" style="font-size:13.5px; margin-top:4px;">
                  <span class="mono">${esc(channel.handle)}</span> • ${formatViews(channel.subscriber_count)} subscribers • ${videos.length} approved videos • ${formatViews(channel.total_views)} total views
                </div>
              </div>
            </div>

            <div style="display:flex; gap:10px; flex-wrap:wrap;">
              <button class="btn ${channel.is_subscribed ? 'btn-subscribed' : 'btn-primary'}" id="ch-sub-btn">
                ${channel.is_subscribed ? `${icon('bell', 16)} Subscribed` : `${icon('plus', 16)} Subscribe`}
              </button>
              ${channel.is_owner ? `<button class="btn" id="ch-edit-btn">${icon('edit', 16)} Edit Channel</button>` : ''}
              ${channel.is_owner ? `<button class="btn" onclick="location.hash='#/studio'">${icon('upload', 16)} Upload</button>` : ''}
            </div>
          </div>
        </div>

        <div class="tabs-row">
          <button class="tab-btn ${activeTab === 'videos' ? 'active' : ''}" data-ch-tab="videos">${icon('video', 15)} Videos (${stdVideos.length})</button>
          <button class="tab-btn ${activeTab === 'shorts' ? 'active' : ''}" data-ch-tab="shorts">${icon('zap', 15)} SigmaClips (${clipVideos.length})</button>
          <button class="tab-btn ${activeTab === 'communities' ? 'active' : ''}" data-ch-tab="communities">${icon('users', 15)} Communities (${communities.length})</button>
          <button class="tab-btn ${activeTab === 'about' ? 'active' : ''}" data-ch-tab="about">${icon('sparkles', 15)} About</button>
        </div>

        <div id="ch-tab-body"></div>
      </div>
    `;

    const body = container.querySelector('#ch-tab-body');
    if (activeTab === 'videos') {
      body.innerHTML = stdVideos.length
        ? `<div class="video-grid">${stdVideos.map(renderVideoCard).join('')}</div>`
        : `<div class="glass-card muted" style="padding:36px; text-align:center;">No approved videos published on this channel yet.</div>`;
      bindVideoCardInteractions(body);
    } else if (activeTab === 'shorts') {
      body.innerHTML = clipVideos.length
        ? `<div class="shorts-shelf">${clipVideos
            .map(
              (s) => `
              <div class="short-card" onclick="location.hash='#/shorts?id=${esc(s.id)}'">
                <img src="${esc(s.thumbnail_url)}" alt="${esc(s.title)}" />
                <div class="short-card-overlay">
                  <div style="font-weight:700; font-size:14px;">${esc(s.title)}</div>
                  <div class="muted" style="font-size:12px;">${formatViews(s.views)} views</div>
                </div>
              </div>
            `
            )
            .join('')}</div>`
        : `<div class="glass-card muted" style="padding:36px; text-align:center;">No SigmaClips on this channel yet.</div>`;
    } else if (activeTab === 'communities') {
      body.innerHTML = communities.length
        ? `<div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(280px, 1fr)); gap:16px;">
            ${communities
              .map(
                (com) => `
                <div class="glass-card" style="padding:18px; cursor:pointer;" onclick="location.hash='#/community/${esc(com.id)}'">
                  <div style="display:flex; align-items:center; gap:12px; margin-bottom:10px;">
                    <img class="avatar avatar-md" src="${esc(com.avatar_url)}" alt="${esc(com.name)}" />
                    <div>
                      <div style="font-weight:700; font-size:15px;">${esc(com.name)}</div>
                      <div class="muted mono" style="font-size:12px;">Role: ${esc(com.member_role)} • ${com.member_count} partner channels</div>
                    </div>
                  </div>
                  <p class="muted" style="margin:0; font-size:13px;">${esc(com.description)}</p>
                </div>
              `
              )
              .join('')}
          </div>`
        : `<div class="glass-card muted" style="padding:36px; text-align:center;">This channel hasn't joined any Communities yet.</div>`;
    } else {
      body.innerHTML = `
        <div class="glass-card" style="padding:22px; max-width:720px;">
          <h3 style="margin:0 0 10px;">About ${esc(channel.name)}</h3>
          <p style="line-height:1.65; color:var(--text-secondary); white-space:pre-line;">${esc(channel.description || 'No bio yet.')}</p>
          <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(160px, 1fr)); gap:12px; margin-top:18px; padding-top:16px; border-top:1px solid var(--border-subtle);">
            <div><div class="muted" style="font-size:12px;">Owner</div><strong>${esc(channel.owner_name)}</strong></div>
            <div><div class="muted" style="font-size:12px;">Category</div><strong>${esc(channel.category)}</strong></div>
            <div><div class="muted" style="font-size:12px;">Subscribers</div><strong>${formatViews(channel.subscriber_count)}</strong></div>
            <div><div class="muted" style="font-size:12px;">Total Views</div><strong>${formatViews(channel.total_views)}</strong></div>
          </div>
        </div>
      `;
    }

    container.querySelectorAll('[data-ch-tab]').forEach((b) => {
      b.addEventListener('click', () => {
        activeTab = b.dataset.chTab;
        paint();
      });
    });

    container.querySelector('#ch-edit-btn')?.addEventListener('click', () => {
      openModal(
        `
        <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:14px;">
          <h3 style="margin:0; font-family:var(--font-display);">Customize Channel</h3>
          <button class="icon-btn" data-close-modal>${icon('x', 18)}</button>
        </div>
        <form id="edit-ch-form">
          <div class="field">
            <label>Channel Name</label>
            <input class="input" name="name" value="${esc(channel.name)}" required />
          </div>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
            <div class="field">
              <label>Category</label>
              <input class="input" name="category" value="${esc(channel.category)}" />
            </div>
            <div class="field">
              <label>Accent Color</label>
              <input class="input" type="color" name="accent_color" value="${esc(channel.accent_color || '#06b6d4')}" style="height:42px; padding:4px;" />
            </div>
          </div>
          <div class="field">
            <label>Description</label>
            <textarea class="textarea" name="description">${esc(channel.description || '')}</textarea>
          </div>
          <div style="display:flex; justify-content:flex-end; gap:8px;">
            <button type="button" class="btn" data-close-modal>Cancel</button>
            <button type="submit" class="btn btn-primary">Save Changes</button>
          </div>
        </form>
        `,
        {
          onMount: (panel, close) => {
            panel.querySelector('#edit-ch-form').addEventListener('submit', async (e) => {
              e.preventDefault();
              const fd = new FormData(e.target);
              try {
                const res = await api(`/api/channels/${channel.id}`, {
                  method: 'PATCH',
                  body: JSON.stringify(Object.fromEntries(fd.entries())),
                });
                Object.assign(channel, res.channel);
                close();
                showToast('Channel updated!', 'success');
                paint();
              } catch (err) {
                showToast(err.message, 'error');
              }
            });
          },
        }
      );
    });

    container.querySelector('#ch-sub-btn').addEventListener('click', async (e) => {
      if (!state.user) return openAuthModal('login');
      const res = await api(`/api/channels/${channel.id}/subscribe`, {
        method: 'POST',
        body: JSON.stringify({ bell_mode: channel.is_subscribed ? 'unsubscribe' : 'all' }),
      });
      channel.is_subscribed = res.subscribed;
      channel.subscriber_count = res.subscriber_count;
      if (res.subscribed) burstParticles(e.currentTarget, channel.accent_color || '#06b6d4');
      showToast(res.subscribed ? `Subscribed to ${channel.name}` : 'Unsubscribed', res.subscribed ? 'success' : 'info');
      paint();
    });
  }

  paint();
}
