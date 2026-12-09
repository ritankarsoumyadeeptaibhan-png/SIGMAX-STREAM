import { api } from '../api.js';
import { icon } from '../icons.js';
import { refreshSession, state } from '../state.js';
import {
  burstParticles,
  esc,
  formatDuration,
  roleBadgeHtml,
  showToast,
  statusBadgeHtml,
  timeAgo,
} from '../ui.js';

export async function renderModerationView(container) {
  const role = state.user?.role;
  if (!['head_admin', 'admin', 'moderator'].includes(role)) {
    container.innerHTML = `
      <div class="glass-card animate-page" style="padding:48px 24px; text-align:center; max-width:580px; margin:36px auto;">
        <div style="color:var(--accent-amber); margin-bottom:12px;">${icon('shield', 44)}</div>
        <h2 style="margin:0 0 8px;">SIGRCMAX Moderation Command Center</h2>
        <p class="muted" style="margin:0 0 18px; line-height:1.55;">
          Only the <strong>Head of the App</strong> and <strong>Selected Content Creator Moderators / Administrators</strong> appointed by the Head Admin can inspect and approve uploaded videos before they go public.
        </p>
        <p class="muted" style="font-size:13px;">Tip: Open the account menu in the top-right to switch to <strong>SIGRCMAX Founder (Head)</strong> or <strong>Nova Vance (Moderator)</strong>.</p>
      </div>
    `;
    return;
  }

  let statusFilter = 'pending_review';
  let activeTab = 'queue';
  let selectedVideoId = null;

  async function loadAndPaint() {
    container.innerHTML = `<div class="muted" style="padding:40px; text-align:center;">Loading Moderation Queue...</div>`;
    const [qData, logData] = await Promise.all([
      api(`/api/moderation/queue?status_filter=${statusFilter}`),
      api('/api/moderation/logs'),
    ]);
    const videos = qData.videos || [];
    const counts = qData.counts || {};
    const team = qData.team || [];
    const logs = logData.logs || [];

    if (!selectedVideoId || !videos.some((v) => v.id === selectedVideoId)) {
      selectedVideoId = videos[0]?.id || null;
    }
    const activeVid = videos.find((v) => v.id === selectedVideoId);

    container.innerHTML = `
      <div class="animate-page">
        <div style="display:flex; align-items:center; justify-content:space-between; gap:14px; flex-wrap:wrap; margin-bottom:18px;">
          <div>
            <div style="display:flex; align-items:center; gap:10px;">
              <h1 style="margin:0; font-family:var(--font-display); font-size:24px;">Moderation Command Center</h1>
              ${roleBadgeHtml(state.user.role)}
            </div>
            <p class="muted" style="margin:4px 0 0; font-size:14px;">Every creator upload enters this gate. Inspect the real video stream before approving it for the public network.</p>
          </div>
          ${state.user.role === 'head_admin' ? `<button class="btn btn-primary" onclick="location.hash='#/admin'">${icon('crown', 16)} Manage Moderator Team</button>` : ''}
        </div>

        <div class="stats-grid">
          <div class="stat-card"><div class="muted" style="font-size:12px;">Pending Review</div><div class="stat-value" style="color:var(--accent-amber);">${counts.pending_review || 0}</div></div>
          <div class="stat-card"><div class="muted" style="font-size:12px;">Approved &amp; Live</div><div class="stat-value" style="color:var(--accent-emerald);">${counts.approved || 0}</div></div>
          <div class="stat-card"><div class="muted" style="font-size:12px;">Revision Requested</div><div class="stat-value" style="color:var(--accent-blue);">${counts.changes_requested || 0}</div></div>
          <div class="stat-card"><div class="muted" style="font-size:12px;">Rejected</div><div class="stat-value" style="color:var(--accent-rose);">${counts.rejected || 0}</div></div>
        </div>

        <div class="tabs-row">
          <button class="tab-btn ${activeTab === 'queue' ? 'active' : ''}" data-mod-tab="queue">${icon('shield', 15)} Video Review Workbench</button>
          <button class="tab-btn ${activeTab === 'team' ? 'active' : ''}" data-mod-tab="team">${icon('users', 15)} Selected Moderator Team (${team.length})</button>
          <button class="tab-btn ${activeTab === 'logs' ? 'active' : ''}" data-mod-tab="logs">${icon('list', 15)} Moderation Audit Log (${logs.length})</button>
        </div>

        <div id="mod-body"></div>
      </div>
    `;

    const body = container.querySelector('#mod-body');
    if (activeTab === 'queue') {
      body.innerHTML = `
        <div class="chip-scroll" style="margin-bottom:16px;">
          ${[
            ['pending_review', `Pending (${counts.pending_review || 0})`],
            ['changes_requested', `Revision (${counts.changes_requested || 0})`],
            ['approved', `Approved (${counts.approved || 0})`],
            ['rejected', `Rejected (${counts.rejected || 0})`],
            ['all', 'All Uploads'],
          ]
            .map(([k, lbl]) => `<button class="chip ${statusFilter === k ? 'active' : ''}" data-st-filter="${k}">${lbl}</button>`)
            .join('')}
        </div>

        <div style="display:grid; grid-template-columns:340px minmax(0, 1fr); gap:18px; align-items:start;">
          <!-- Queue List -->
          <div class="glass-card" style="padding:12px; display:flex; flex-direction:column; gap:8px; max-height:70vh; overflow-y:auto;">
            ${
              videos.length
                ? videos
                    .map(
                      (v) => `
                  <button class="glass-card" data-pick-vid="${esc(v.id)}" style="text-align:left; padding:10px; cursor:pointer; display:flex; gap:10px; border-color:${v.id === selectedVideoId ? 'var(--accent-cyan)' : 'var(--border-subtle)'}; background:${v.id === selectedVideoId ? 'rgba(6,182,212,0.12)' : 'transparent'};">
                    <img src="${esc(v.thumbnail_url)}" style="width:96px; aspect-ratio:16/9; object-fit:cover; border-radius:7px; flex-shrink:0;" />
                    <div style="min-width:0;">
                      <div style="font-weight:700; font-size:13px; line-height:1.25; margin-bottom:4px;">${esc(v.title)}</div>
                      <div class="muted" style="font-size:11.5px;">${esc(v.channel_name)}</div>
                      <div style="margin-top:4px;">${statusBadgeHtml(v.status)}</div>
                    </div>
                  </button>
                `
                    )
                    .join('')
                : `<div class="muted" style="padding:28px; text-align:center;">Queue is clean! No videos in this status.</div>`
            }
          </div>

          <!-- Video Inspector -->
          <div class="glass-card" style="padding:20px;">
            ${
              activeVid
                ? `
              <div style="border-radius:14px; overflow:hidden; background:#03050b; aspect-ratio:16/9; margin-bottom:14px;">
                <video src="${esc(activeVid.video_url)}" poster="${esc(activeVid.thumbnail_url)}" controls playsinline style="width:100%; height:100%; object-fit:contain;"></video>
              </div>
              <div style="display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap; margin-bottom:8px;">
                <h2 style="margin:0; font-family:var(--font-display); font-size:19px;">${esc(activeVid.title)}</h2>
                ${statusBadgeHtml(activeVid.status)}
              </div>
              <div class="muted" style="font-size:13px; margin-bottom:12px;">
                Channel: <strong>${esc(activeVid.channel_name)}</strong> (${esc(activeVid.channel_handle)}) • Duration: ${formatDuration(activeVid.duration_sec)} • ${esc(activeVid.resolution)} • Category: ${esc(activeVid.category)} • Uploaded ${timeAgo(activeVid.created_at)}
              </div>
              <p class="muted" style="font-size:13.5px; line-height:1.5; background:var(--bg-chip); padding:12px; border-radius:10px; margin:0 0 16px;">${esc(activeVid.description || 'No description')}</p>

              <div class="field">
                <label>Moderator Review Feedback / Reason</label>
                <textarea class="textarea" id="mod-note-input" placeholder="Enter approval note, requested edits, or rejection rationale...">${esc(activeVid.moderation_note || '')}</textarea>
              </div>

              <div style="display:flex; gap:10px; flex-wrap:wrap;">
                <button class="btn btn-emerald" data-mod-decision="approved">${icon('checkCircle', 16)} Approve &amp; Publish Live</button>
                <button class="btn btn-amber" data-mod-decision="changes_requested">${icon('alert', 16)} Request Changes</button>
                <button class="btn btn-danger" data-mod-decision="rejected">${icon('xCircle', 16)} Reject Upload</button>
              </div>
            `
                : `<div class="muted" style="padding:48px; text-align:center;">Select a video from the left queue to inspect and moderate it.</div>`
            }
          </div>
        </div>
      `;

      body.querySelectorAll('[data-st-filter]').forEach((b) => {
        b.addEventListener('click', () => {
          statusFilter = b.dataset.stFilter;
          loadAndPaint();
        });
      });
      body.querySelectorAll('[data-pick-vid]').forEach((b) => {
        b.addEventListener('click', () => {
          selectedVideoId = b.dataset.pickVid;
          loadAndPaint();
        });
      });
      body.querySelectorAll('[data-mod-decision]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const decision = btn.dataset.modDecision;
          const note = body.querySelector('#mod-note-input').value;
          try {
            await api(`/api/moderation/videos/${activeVid.id}/review`, {
              method: 'POST',
              body: JSON.stringify({ decision, note }),
            });
            if (decision === 'approved') burstParticles(btn, '#10b981');
            await refreshSession();
            showToast(
              decision === 'approved'
                ? 'Video approved & published across SIGRCMAX Stream!'
                : `Decision saved: ${decision.replace('_', ' ')}`,
              decision === 'approved' ? 'success' : 'info'
            );
            loadAndPaint();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      });
    } else if (activeTab === 'team') {
      body.innerHTML = `
        <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(280px, 1fr)); gap:14px;">
          ${team
            .map(
              (m) => `
            <div class="glass-card" style="padding:18px; display:flex; align-items:center; gap:14px;">
              <img class="avatar avatar-md" src="${esc(m.avatar_url)}" alt="${esc(m.display_name)}" />
              <div>
                <div style="font-weight:700; font-size:15px;">${esc(m.display_name)}</div>
                <div class="muted mono" style="font-size:12px; margin-bottom:6px;">@${esc(m.username)}</div>
                ${roleBadgeHtml(m.role)}
              </div>
            </div>
          `
            )
            .join('')}
        </div>
      `;
    } else {
      body.innerHTML = `
        <div class="glass-card" style="padding:16px; display:flex; flex-direction:column; gap:10px;">
          ${logs
            .map(
              (l) => `
            <div style="padding:10px 12px; border-radius:10px; background:var(--bg-chip); display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap;">
              <div style="display:flex; align-items:center; gap:10px;">
                <img class="avatar avatar-sm" src="${esc(l.actor_avatar)}" />
                <div>
                  <div style="font-size:13.5px;"><strong>${esc(l.actor_name)}</strong> <span class="mono" style="color:var(--accent-cyan);">[${esc(l.action)}]</span></div>
                  <div class="muted" style="font-size:12.5px;">${esc(l.details)}</div>
                </div>
              </div>
              <span class="muted mono" style="font-size:11.5px;">${timeAgo(l.created_at)}</span>
            </div>
          `
            )
            .join('')}
        </div>
      `;
    }

    container.querySelectorAll('[data-mod-tab]').forEach((b) => {
      b.addEventListener('click', () => {
        activeTab = b.dataset.modTab;
        loadAndPaint();
      });
    });
  }

  await loadAndPaint();
}
