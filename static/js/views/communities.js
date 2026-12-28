import { api } from '../api.js';
import { icon } from '../icons.js';
import { navigate, refreshSession, state } from '../state.js';
import {
  bindVideoCardInteractions,
  burstParticles,
  esc,
  formatViews,
  openModal,
  renderVideoCard,
  showToast,
  timeAgo,
} from '../ui.js';
import { openAuthModal, openCreateChannelModal } from '../components/authModal.js';

export async function renderCommunitiesView(container) {
  container.innerHTML = `<div class="muted" style="padding:40px; text-align:center;">Loading Creator Communities...</div>`;

  const [commData, chData, inboxData] = await Promise.all([
    api('/api/communities'),
    api('/api/channels'),
    state.user ? api('/api/communities/permissions/inbox') : Promise.resolve({ incoming: [], outgoing: [] }),
  ]);

  const communities = commData.communities || [];
  const allChannels = chData.channels || [];
  const incoming = inboxData.incoming || [];
  const outgoing = inboxData.outgoing || [];

  container.innerHTML = `
    <div class="animate-page">
      <div style="display:flex; align-items:center; justify-content:space-between; gap:14px; flex-wrap:wrap; margin-bottom:20px;">
        <div>
          <h1 style="margin:0 0 4px; font-family:var(--font-display); font-size:24px;">Creator Communities</h1>
          <p class="muted" style="margin:0; font-size:14px;">Multi-channel alliances built strictly on mutual channel permission. Invite partner channels or ask permission to join.</p>
        </div>
        <button class="btn btn-primary" id="btn-create-community">${icon('plus', 16)} Create Community</button>
      </div>

      ${state.user && (incoming.length || outgoing.length) ? `
        <section class="glass-card" style="padding:18px 20px; margin-bottom:24px; border-color:rgba(6,182,212,0.4);">
          <div style="display:flex; align-items:center; gap:10px; margin-bottom:14px;">
            <span style="color:var(--accent-cyan); display:inline-flex;">${icon('shield', 20)}</span>
            <h2 style="margin:0; font-size:17px; font-family:var(--font-display);">Permission Requests Inbox</h2>
            ${incoming.length ? `<span class="nav-badge warn" style="margin-left:0;">${incoming.length} awaiting your decision</span>` : ''}
          </div>

          <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(320px, 1fr)); gap:12px;">
            ${incoming
              .map(
                (r) => `
                <div class="glass-card" style="padding:14px; border-color:rgba(245,158,11,0.35);">
                  <div style="display:flex; align-items:center; gap:10px; margin-bottom:8px;">
                    <img class="avatar avatar-sm" src="${esc(r.community_avatar)}" alt="${esc(r.community_name)}" />
                    <div style="min-width:0; flex:1;">
                      <div style="font-weight:700; font-size:14px;">${esc(r.community_name)}</div>
                      <div class="muted" style="font-size:12px;">
                        ${r.request_type === 'invite_channel'
                          ? `Inviting your channel <strong>${esc(r.target_channel_name)}</strong> as <strong>${esc(r.proposed_role)}</strong>`
                          : `<strong>${esc(r.target_channel_name)}</strong> (${esc(r.target_channel_handle)}) asks permission to join as <strong>${esc(r.proposed_role)}</strong>`}
                      </div>
                    </div>
                  </div>
                  <p class="muted" style="font-size:12.5px; margin:0 0 12px; line-height:1.45;">"${esc(r.message || 'Let us collaborate together!')}"</p>
                  <div style="display:flex; gap:8px;">
                    <button class="btn btn-sm btn-emerald" data-perm-act="approved" data-req-id="${esc(r.id)}">${icon('check', 14)} Grant Permission</button>
                    <button class="btn btn-sm btn-danger" data-perm-act="declined" data-req-id="${esc(r.id)}">${icon('x', 14)} Decline</button>
                  </div>
                </div>
              `
              )
              .join('')}

            ${outgoing
              .map(
                (r) => `
                <div class="glass-card" style="padding:14px; opacity:0.85;">
                  <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:6px;">
                    <strong>${esc(r.community_name)}</strong>
                    <span class="status-pill status-pending_review">Sent • Pending</span>
                  </div>
                  <div class="muted" style="font-size:12.5px;">
                    ${r.request_type === 'invite_channel'
                      ? `Waiting for ${esc(r.target_channel_name)} to grant permission.`
                      : `Waiting for ${esc(r.community_name)} founders to approve ${esc(r.target_channel_name)}.`}
                  </div>
                </div>
              `
              )
              .join('')}
          </div>
        </section>
      ` : ''}

      <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(340px, 1fr)); gap:18px;">
        ${communities.length
          ? communities
          .map(
            (com) => `
            <article class="glass-card" style="overflow:hidden; display:flex; flex-direction:column;">
              <div style="height:102px; background:url('${esc(com.banner_url)}') center/cover, linear-gradient(135deg, ${esc(com.accent_color)}, #6366f1); position:relative;">
                <div style="position:absolute; inset:0; background:linear-gradient(to top, rgba(6,9,19,0.9), transparent);"></div>
                <span class="thumb-pill" style="position:absolute; top:10px; right:10px;">${esc(com.category)}</span>
              </div>
              <div style="padding:0 18px 18px; margin-top:-26px; position:relative; flex:1; display:flex; flex-direction:column;">
                <div style="display:flex; align-items:flex-end; justify-content:space-between; gap:10px; margin-bottom:10px;">
                  <img class="avatar avatar-lg" src="${esc(com.avatar_url)}" alt="${esc(com.name)}" style="border-width:3px; border-color:var(--bg-base);" />
                  <span class="role-badge role-head_admin">${com.member_count} Partner Channels</span>
                </div>
                <h3 style="margin:0 0 3px; font-family:var(--font-display); font-size:18px; cursor:pointer;" data-open-com="${esc(com.id)}">${esc(com.name)}</h3>
                <div class="muted mono" style="font-size:12px; margin-bottom:10px;">${esc(com.handle)} • Founded by ${esc(com.founder_channel_name)}</div>
                <p class="muted" style="font-size:13px; line-height:1.5; margin:0 0 14px; flex:1;">${esc(com.description)}</p>

                <!-- Partner Channel Avatars Stack -->
                <div style="display:flex; align-items:center; gap:6px; margin-bottom:14px; flex-wrap:wrap;">
                  ${com.members
                    .map(
                      (m) => `
                    <span class="chip" style="padding:3px 9px 3px 4px; font-size:11.5px; display:inline-flex; align-items:center; gap:6px;" onclick="location.hash='#/channel/${esc(m.handle)}'">
                      <img src="${esc(m.avatar_url)}" alt="${esc(m.name)}" style="width:18px; height:18px; border-radius:50%;" />
                      ${esc(m.name)}
                    </span>
                  `
                    )
                    .join('')}
                </div>

                <div style="display:flex; gap:8px; border-top:1px solid var(--border-subtle); padding-top:12px;">
                  <button class="btn btn-primary btn-sm" style="flex:1;" data-open-com="${esc(com.id)}">Open Hub (${com.post_count} posts • ${com.video_count} videos)</button>
                  ${!com.is_member ? `<button class="btn btn-sm" data-ask-join="${esc(com.id)}">Ask Permission</button>` : ''}
                </div>
              </div>
            </article>
          `
          )
          .join('')
          : `<div class="glass-card muted" style="grid-column:1 / -1; padding:48px 24px; text-align:center;">No communities yet. Create a channel and launch the first community!</div>`}
      </div>
    </div>
  `;

  container.querySelectorAll('[data-open-com]').forEach((el) => {
    el.addEventListener('click', () => navigate(`#/community/${el.dataset.openCom}`));
  });

  container.querySelectorAll('[data-perm-act]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const decision = btn.dataset.permAct;
      const reqId = btn.dataset.reqId;
      try {
        await api(`/api/communities/permissions/${reqId}/respond`, {
          method: 'POST',
          body: JSON.stringify({ decision }),
        });
        if (decision === 'approved') burstParticles(btn, '#10b981');
        await refreshSession();
        showToast(decision === 'approved' ? 'Permission granted! Channel joined Community.' : 'Request declined.', decision === 'approved' ? 'success' : 'info');
        renderCommunitiesView(container);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  container.querySelectorAll('[data-ask-join]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const com = communities.find((c) => c.id === btn.dataset.askJoin);
      openAskJoinModal(com, () => renderCommunitiesView(container));
    });
  });

  container.querySelector('#btn-create-community').addEventListener('click', () => {
    if (!state.user) return openAuthModal('login');
    if (!state.channels.length) {
      showToast('Create a channel first before founding a community!', 'info');
      return openCreateChannelModal();
    }

    const otherChannels = allChannels.filter((c) => !state.channels.some((mc) => mc.id === c.id));
    openModal(
      `
      <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:16px;">
        <div>
          <h2 style="margin:0; font-family:var(--font-display); font-size:19px;">Create Collaborative Community</h2>
          <div class="muted" style="font-size:12px;">Found a hub with your channel and ask permission from partner channels</div>
        </div>
        <button class="icon-btn" data-close-modal>${icon('x', 18)}</button>
      </div>
      <form id="create-com-form">
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
          <div class="field">
            <label>Founding Channel</label>
            <select class="select" name="creator_channel_id">
              ${state.channels.map((c) => `<option value="${esc(c.id)}">${esc(c.name)} (${esc(c.handle)})</option>`).join('')}
            </select>
          </div>
          <div class="field">
            <label>Category</label>
            <select class="select" name="category">
              <option>SIGMAX OS</option>
              <option>Technology</option>
              <option>Cinema &amp; Audio</option>
              <option>AI &amp; Science</option>
              <option>Design &amp; 3D</option>
              <option>Gaming</option>
            </select>
          </div>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr 90px; gap:12px;">
          <div class="field"><label>Community Name</label><input class="input" name="name" placeholder="Quantum Builders" required /></div>
          <div class="field"><label>Handle</label><input class="input" name="handle" placeholder="@quantum_builders" /></div>
          <div class="field"><label>Accent</label><input class="input" type="color" name="accent_color" value="#06b6d4" style="height:42px; padding:4px;" /></div>
        </div>
        <div class="field"><label>Description</label><textarea class="textarea" name="description" placeholder="Describe this cross-channel community..."></textarea></div>
        <div class="field"><label>Community Charter / Rules</label><textarea class="textarea" name="rules" style="min-height:66px;">1. All partner channels join by explicit permission.
2. Respect SIGMAX Moderation rules.</textarea></div>

        ${otherChannels.length ? `
          <div class="field">
            <label>Ask Permission from Partner Channels Now (optional — they must accept!)</label>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; max-height:140px; overflow-y:auto; padding:4px;">
              ${otherChannels
                .map(
                  (oc) => `
                <label class="chip" style="display:flex; align-items:center; gap:8px; padding:7px 10px; cursor:pointer;">
                  <input type="checkbox" name="invite_channel_ids" value="${esc(oc.id)}" />
                  <img src="${esc(oc.avatar_url)}" style="width:20px; height:20px; border-radius:50%;" />
                  <span style="overflow:hidden; text-overflow:ellipsis;">${esc(oc.name)}</span>
                </label>
              `
                )
                .join('')}
            </div>
          </div>
        ` : ''}

        <div style="display:flex; justify-content:flex-end; gap:10px; margin-top:10px;">
          <button type="button" class="btn" data-close-modal>Cancel</button>
          <button type="submit" class="btn btn-primary">${icon('sparkles', 16)} Launch Community</button>
        </div>
      </form>
      `,
      {
        wide: true,
        onMount: (panel, close) => {
          panel.querySelector('#create-com-form').addEventListener('submit', async (e) => {
            e.preventDefault();
            const fd = new FormData(e.target);
            const inviteIds = fd.getAll('invite_channel_ids');
            const payload = {
              creator_channel_id: fd.get('creator_channel_id'),
              name: fd.get('name'),
              handle: fd.get('handle'),
              category: fd.get('category'),
              accent_color: fd.get('accent_color'),
              description: fd.get('description'),
              rules: fd.get('rules'),
              invite_channel_ids: inviteIds,
            };
            try {
              const res = await api('/api/communities', {
                method: 'POST',
                body: JSON.stringify(payload),
              });
              close();
              showToast(
                res.invited_count
                  ? `Community launched & ${res.invited_count} permission invite(s) sent!`
                  : 'Community launched!',
                'success'
              );
              navigate(`#/community/${res.community.id}`);
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        },
      }
    );
  });
}

function openAskJoinModal(community, onDone) {
  if (!state.user) return openAuthModal('login');
  if (!state.channels.length) {
    showToast('Create a channel first before asking to join a community!', 'info');
    return openCreateChannelModal();
  }

  openModal(
    `
    <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:14px;">
      <h3 style="margin:0;">Ask Permission to Join ${esc(community.name)}</h3>
      <button class="icon-btn" data-close-modal>${icon('x', 18)}</button>
    </div>
    <form id="ask-join-form">
      <div class="field">
        <label>Which of your real channels is requesting permission?</label>
        <select class="select" name="channel_id">
          ${state.channels.map((c) => `<option value="${esc(c.id)}">${esc(c.name)} (${esc(c.handle)})</option>`).join('')}
        </select>
      </div>
      <div class="field">
        <label>Requested Role</label>
        <select class="select" name="proposed_role">
          <option value="partner">Partner Channel</option>
          <option value="co_creator">Co-Creator</option>
          <option value="contributor">Contributor</option>
        </select>
      </div>
      <div class="field">
        <label>Collaboration Pitch to Community Founder</label>
        <textarea class="textarea" name="message" placeholder="Explain what content or collaboration your channel brings..." required></textarea>
      </div>
      <button type="submit" class="btn btn-primary" style="width:100%;">Send Permission Request</button>
    </form>
    `,
    {
      onMount: (panel, close) => {
        panel.querySelector('#ask-join-form').addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          try {
            await api(`/api/communities/${community.id}/request-join`, {
              method: 'POST',
              body: JSON.stringify(Object.fromEntries(fd.entries())),
            });
            close();
            showToast('Permission request sent to Community Founder!', 'success');
            if (onDone) onDone();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      },
    }
  );
}

export async function renderCommunityDetailView(container, communityId) {
  container.innerHTML = `<div class="muted" style="padding:40px; text-align:center;">Loading Community Hub...</div>`;

  let data;
  try {
    data = await api(`/api/communities/${encodeURIComponent(communityId)}`);
  } catch (err) {
    container.innerHTML = `<div class="glass-card" style="padding:40px; text-align:center;"><h2>Community Not Found</h2><p class="muted">${esc(err.message)}</p></div>`;
    return;
  }

  const { community, members, posts, videos, user_member_channels } = data;
  const isMember = user_member_channels.length > 0;
  const isAdminMember = user_member_channels.some((m) => ['founder', 'co_creator'].includes(m.role));
  let activeTab = 'feed';

  // Interactive SVG Network Topology showing Founder + Permission-Verified Partner Channels
  const buildTopologySvg = () => {
    const w = 520;
    const h = 190;
    const cx = w / 2;
    const cy = h / 2;
    const partners = members.slice(1);
    const lines = partners
      .map((_, i) => {
        const ang = ((Math.PI * 2) / Math.max(1, partners.length)) * i - Math.PI / 2;
        const x = cx + Math.cos(ang) * 165;
        const y = cy + Math.sin(ang) * 66;
        return `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="${esc(community.accent_color)}" stroke-opacity="0.55" stroke-width="2" stroke-dasharray="5 4" />`;
      })
      .join('');

    const nodes = partners
      .map((m, i) => {
        const ang = ((Math.PI * 2) / Math.max(1, partners.length)) * i - Math.PI / 2;
        const x = cx + Math.cos(ang) * 165;
        const y = cy + Math.sin(ang) * 66;
        return `
          <g transform="translate(${x}, ${y})">
            <rect x="-58" y="-17" width="116" height="34" rx="17" fill="rgba(15,23,42,0.9)" stroke="${esc(m.accent_color || '#3b82f6')}" stroke-width="1.5" />
            <text x="0" y="4" text-anchor="middle" fill="#f1f5f9" font-size="11" font-weight="700" font-family="DM Sans, sans-serif">${esc(m.name.slice(0, 15))}</text>
          </g>
        `;
      })
      .join('');

    const founder = members[0];
    return `
      <svg viewBox="0 0 ${w} ${h}" style="width:100%; max-width:520px; height:auto; display:block;">
        ${lines}
        ${nodes}
        ${founder ? `
          <g transform="translate(${cx}, ${cy})">
            <rect x="-72" y="-22" width="144" height="44" rx="22" fill="${esc(community.accent_color)}" />
            <text x="0" y="-1" text-anchor="middle" fill="#060913" font-size="12" font-weight="800">${esc(founder.name.slice(0, 16))}</text>
            <text x="0" y="13" text-anchor="middle" fill="#060913" font-size="9" font-weight="700">FOUNDER CHANNEL</text>
          </g>
        ` : ''}
      </svg>
    `;
  };

  function paint() {
    container.innerHTML = `
      <div class="animate-page">
        <div class="glass-card" style="overflow:hidden; margin-bottom:20px;">
          <div style="height:175px; background:url('${esc(community.banner_url)}') center/cover; position:relative;">
            <div style="position:absolute; inset:0; background:linear-gradient(to top, rgba(6,9,19,0.92), transparent 55%);"></div>
          </div>
          <div style="padding:0 24px 22px; margin-top:-42px; position:relative; display:flex; align-items:flex-end; justify-content:space-between; gap:16px; flex-wrap:wrap;">
            <div style="display:flex; align-items:flex-end; gap:16px; flex-wrap:wrap;">
              <img class="avatar avatar-xl" src="${esc(community.avatar_url)}" alt="${esc(community.name)}" style="border-width:4px; border-color:var(--bg-base);" />
              <div>
                <h1 style="margin:0; font-family:var(--font-display); font-size:25px;">${esc(community.name)}</h1>
                <div class="muted" style="font-size:13.5px; margin-top:4px;">
                  <span class="mono">${esc(community.handle)}</span> • ${members.length} Permitted Partner Channels • ${videos.length} Collab Videos
                </div>
              </div>
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              ${isAdminMember ? `<button class="btn btn-primary" id="com-invite-btn">${icon('plus', 15)} Invite Channel (Ask Permission)</button>` : ''}
              ${!isMember ? `<button class="btn btn-primary" id="com-ask-join-btn">${icon('users', 15)} Ask Permission to Join</button>` : ''}
              <button class="btn" onclick="location.hash='#/communities'">All Communities</button>
            </div>
          </div>
        </div>

        <!-- Channel Alliance Topology & Rules -->
        <div style="display:grid; grid-template-columns:minmax(0, 1.2fr) minmax(0, 1fr); gap:18px; margin-bottom:22px;">
          <div class="glass-card" style="padding:18px;">
            <div style="font-size:12px; font-weight:700; text-transform:uppercase; letter-spacing:0.08em; color:var(--accent-cyan); margin-bottom:10px;">
              Verified Channel Permission Mesh
            </div>
            <div style="display:flex; justify-content:center;">${buildTopologySvg()}</div>
          </div>
          <div class="glass-card" style="padding:18px;">
            <div style="font-size:12px; font-weight:700; text-transform:uppercase; letter-spacing:0.08em; color:var(--accent-cyan); margin-bottom:8px;">
              Partner Channels &amp; Charter
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:12px;">
              ${members
                .map(
                  (m) => `
                  <button class="chip" onclick="location.hash='#/channel/${esc(m.handle)}'" style="display:inline-flex; align-items:center; gap:6px; padding:5px 10px 5px 5px;">
                    <img src="${esc(m.avatar_url)}" style="width:20px; height:20px; border-radius:50%;" />
                    <span>${esc(m.name)}</span>
                    <span class="mono" style="font-size:10px; color:var(--accent-cyan);">${esc(m.role)}</span>
                  </button>
                `
                )
                .join('')}
            </div>
            <div class="muted" style="font-size:13px; white-space:pre-line; line-height:1.5;">${esc(community.rules)}</div>
          </div>
        </div>

        <div class="tabs-row">
          <button class="tab-btn ${activeTab === 'feed' ? 'active' : ''}" data-com-tab="feed">${icon('message', 15)} Community Feed &amp; Polls (${posts.length})</button>
          <button class="tab-btn ${activeTab === 'videos' ? 'active' : ''}" data-com-tab="videos">${icon('video', 15)} Partner Videos (${videos.length})</button>
        </div>

        <div id="com-tab-content"></div>
      </div>
    `;

    const contentHost = container.querySelector('#com-tab-content');
    if (activeTab === 'feed') {
      contentHost.innerHTML = `
        ${isMember ? `
          <form id="com-post-form" class="glass-card" style="padding:18px; margin-bottom:20px;">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; margin-bottom:12px; flex-wrap:wrap;">
              <strong>Publish Collaborative Post or Poll</strong>
              <select class="select" name="channel_id" style="width:auto; padding:6px 10px; font-size:12.5px;">
                ${user_member_channels.map((mc) => `<option value="${esc(mc.id)}">As ${esc(mc.name)} (${esc(mc.role)})</option>`).join('')}
              </select>
            </div>
            <div class="field"><input class="input" name="title" placeholder="Post headline..." required /></div>
            <div class="field"><textarea class="textarea" name="content" placeholder="Share an update, collab milestone, or discussion prompt..." required style="min-height:70px;"></textarea></div>
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-bottom:12px;">
              <input class="input" name="poll_opt_1" placeholder="Optional Poll Option 1" />
              <input class="input" name="poll_opt_2" placeholder="Optional Poll Option 2" />
            </div>
            <button type="submit" class="btn btn-primary btn-sm">${icon('sparkles', 14)} Post to Community</button>
          </form>
        ` : ''}

        <div style="display:flex; flex-direction:column; gap:14px;">
          ${posts.length ? posts.map((p) => renderPostCard(p)).join('') : `<div class="glass-card" style="padding:36px; text-align:center;" class="muted">No community posts yet.</div>`}
        </div>
      `;

      contentHost.querySelector('#com-post-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const pollOptions = [fd.get('poll_opt_1'), fd.get('poll_opt_2')].filter((x) => String(x || '').trim());
        await api(`/api/communities/${community.id}/posts`, {
          method: 'POST',
          body: JSON.stringify({
            channel_id: fd.get('channel_id'),
            title: fd.get('title'),
            content: fd.get('content'),
            poll_options: pollOptions,
          }),
        });
        showToast('Posted to Community!', 'success');
        renderCommunityDetailView(container, communityId);
      });

      contentHost.querySelectorAll('[data-poll-vote]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (!state.user) return openAuthModal('login');
          const res = await api(`/api/community-posts/${btn.dataset.postId}/vote`, {
            method: 'POST',
            body: JSON.stringify({ option_id: btn.dataset.pollVote }),
          });
          const post = posts.find((x) => x.id === btn.dataset.postId);
          if (post) {
            post.poll_options = res.poll_options;
            post.user_vote = res.user_vote;
          }
          paint();
        });
      });

      contentHost.querySelectorAll('[data-post-like]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (!state.user) return openAuthModal('login');
          const res = await api(`/api/community-posts/${btn.dataset.postLike}/like`, { method: 'POST' });
          burstParticles(btn, '#06b6d4');
          btn.querySelector('span').textContent = res.like_count;
        });
      });
    } else {
      contentHost.innerHTML = videos.length
        ? `<div class="video-grid">${videos.map(renderVideoCard).join('')}</div>`
        : `<div class="glass-card" style="padding:36px; text-align:center;" class="muted">No approved videos linked to this Community yet.</div>`;
      bindVideoCardInteractions(contentHost);
    }

    container.querySelectorAll('[data-com-tab]').forEach((b) => {
      b.addEventListener('click', () => {
        activeTab = b.dataset.comTab;
        paint();
      });
    });

    container.querySelector('#com-ask-join-btn')?.addEventListener('click', () => {
      openAskJoinModal(community, () => renderCommunityDetailView(container, communityId));
    });

    container.querySelector('#com-invite-btn')?.addEventListener('click', async () => {
      const chRes = await api('/api/channels');
      const eligible = chRes.channels.filter((c) => !members.some((m) => m.id === c.id));
      openModal(
        `
        <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:14px;">
          <h3 style="margin:0;">Invite Channel (Ask Permission)</h3>
          <button class="icon-btn" data-close-modal>${icon('x', 18)}</button>
        </div>
        ${eligible.length ? `
          <form id="invite-ch-form">
            <div class="field">
              <label>Select Real Channel to Ask Permission</label>
              <select class="select" name="target_channel_id">
                ${eligible.map((c) => `<option value="${esc(c.id)}">${esc(c.name)} (${esc(c.handle)})</option>`).join('')}
              </select>
            </div>
            <div class="field">
              <label>Proposed Role</label>
              <select class="select" name="proposed_role">
                <option value="co_creator">Co-Creator</option>
                <option value="partner">Partner Channel</option>
                <option value="contributor">Contributor</option>
              </select>
            </div>
            <div class="field">
              <label>Permission Request Message</label>
              <textarea class="textarea" name="message" placeholder="Ask this channel's owner for permission to collaborate inside ${esc(community.name)}..." required></textarea>
            </div>
            <button type="submit" class="btn btn-primary" style="width:100%;">Send Permission Invite</button>
          </form>
        ` : `<p class="muted">All existing channels are already in this Community!</p>`}
        `,
        {
          onMount: (panel, close) => {
            panel.querySelector('#invite-ch-form')?.addEventListener('submit', async (e) => {
              e.preventDefault();
              const fd = new FormData(e.target);
              try {
                await api(`/api/communities/${community.id}/invite`, {
                  method: 'POST',
                  body: JSON.stringify(Object.fromEntries(fd.entries())),
                });
                close();
                showToast('Permission invite sent! Waiting for channel owner approval.', 'success');
              } catch (err) {
                showToast(err.message, 'error');
              }
            });
          },
        }
      );
    });
  }

  function renderPostCard(p) {
    const totalVotes = (p.poll_options || []).reduce((acc, o) => acc + Number(o.votes || 0), 0);
    return `
      <div class="glass-card" style="padding:18px;">
        <div style="display:flex; align-items:center; gap:10px; margin-bottom:10px;">
          <img class="avatar" src="${esc(p.channel_avatar)}" alt="${esc(p.channel_name)}" />
          <div>
            <div style="font-weight:700; font-size:14.5px;">${esc(p.channel_name)} <span class="muted mono" style="font-size:12px;">${esc(p.channel_handle)}</span></div>
            <div class="muted" style="font-size:12px;">${timeAgo(p.created_at)}</div>
          </div>
        </div>
        <h3 style="margin:0 0 6px; font-family:var(--font-display); font-size:17px;">${esc(p.title)}</h3>
        <p class="muted" style="margin:0 0 12px; font-size:14px; line-height:1.55;">${esc(p.content)}</p>

        ${p.poll_options ? `
          <div style="display:flex; flex-direction:column; gap:8px; margin-bottom:14px;">
            ${p.poll_options
              .map((opt) => {
                const pct = totalVotes > 0 ? Math.round((opt.votes / totalVotes) * 100) : 0;
                const voted = p.user_vote === opt.id;
                return `
                  <button class="btn" data-post-id="${esc(p.id)}" data-poll-vote="${esc(opt.id)}" style="justify-content:space-between; position:relative; overflow:hidden; border-radius:12px; ${voted ? 'border-color:var(--accent-cyan);' : ''}">
                    <span style="position:absolute; left:0; top:0; bottom:0; width:${pct}%; background:rgba(6,182,212,0.18); z-index:0;"></span>
                    <span style="position:relative; z-index:1;">${voted ? '✓ ' : ''}${esc(opt.text)}</span>
                    <span class="mono" style="position:relative; z-index:1; font-size:12px;">${pct}% (${opt.votes})</span>
                  </button>
                `;
              })
              .join('')}
          </div>
        ` : ''}

        ${p.linked_video_id && p.linked_video_title ? `
          <div class="glass-card" style="padding:10px; display:flex; gap:12px; align-items:center; margin-bottom:12px; cursor:pointer;" onclick="location.hash='#/watch/${esc(p.linked_video_id)}'">
            <img src="${esc(p.linked_video_thumb)}" style="width:110px; aspect-ratio:16/9; object-fit:cover; border-radius:8px;" />
            <div>
              <div style="font-weight:700; font-size:13.5px;">${esc(p.linked_video_title)}</div>
              <div class="muted" style="font-size:12px;">${formatViews(p.linked_video_views)} views • Watch linked video</div>
            </div>
          </div>
        ` : ''}

        <button class="btn btn-sm" data-post-like="${esc(p.id)}">${icon('thumbsUp', 14)} <span>${p.like_count}</span></button>
      </div>
    `;
  }

  paint();
}
