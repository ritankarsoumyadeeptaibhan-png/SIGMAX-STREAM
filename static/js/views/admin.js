import { api } from '../api.js';
import { icon } from '../icons.js';
import { refreshSession, state } from '../state.js';
import { burstParticles, esc, formatViews, roleBadgeHtml, showToast } from '../ui.js';

export async function renderAdminCouncilView(container) {
  if (state.user?.role !== 'head_admin') {
    container.innerHTML = `
      <div class="glass-card animate-page" style="padding:48px 24px; text-align:center; max-width:580px; margin:36px auto;">
        <div style="color:var(--accent-violet); margin-bottom:12px;">${icon('crown', 46)}</div>
        <h2 style="margin:0 0 8px;">Head Admin Council (Restricted)</h2>
        <p class="muted" style="line-height:1.55;">Only <strong>The Head of This App (Ritankar Chakraborty)</strong> can select and appoint Content Creators &amp; Administrators to the Moderation Team.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = `<div class="muted" style="padding:40px; text-align:center;">Loading Head Admin Council...</div>`;
  const data = await api('/api/admin/team');
  const { users, settings } = data;

  const reqAll = settings.require_moderation_all === 'true';
  const autoHead = settings.auto_approve_head_admin === 'true';

  container.innerHTML = `
    <div class="animate-page">
      <div style="display:flex; align-items:center; justify-content:space-between; gap:14px; flex-wrap:wrap; margin-bottom:20px;">
        <div>
          <div style="display:flex; align-items:center; gap:10px;">
            <h1 style="margin:0; font-family:var(--font-display); font-size:24px;">Head Admin Council</h1>
            ${roleBadgeHtml('head_admin')}
          </div>
          <p class="muted" style="margin:4px 0 0; font-size:14px;">Select which Content Creators and Administrators join your official App Moderation Team.</p>
        </div>
        <button class="btn" onclick="location.hash='#/moderation'">${icon('shield', 16)} Open Moderation Queue</button>
      </div>

      <!-- Platform Moderation Policy -->
      <section class="glass-card" style="padding:20px; margin-bottom:22px;">
        <h2 style="margin:0 0 12px; font-size:17px; font-family:var(--font-display);">Global Upload Moderation Policy</h2>
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(280px, 1fr)); gap:14px;">
          <label class="glass-card" style="padding:14px; display:flex; align-items:center; justify-content:space-between; gap:12px; cursor:pointer;">
            <div>
              <div style="font-weight:700; font-size:14px;">Require Moderator Approval on Uploads</div>
              <div class="muted" style="font-size:12px;">Every creator video must be approved by Head Admin / Moderator Team before public feed visibility.</div>
            </div>
            <input type="checkbox" id="pol-req-all" ${reqAll ? 'checked' : ''} style="width:20px; height:20px; accent-color:var(--accent-cyan);" />
          </label>
          <label class="glass-card" style="padding:14px; display:flex; align-items:center; justify-content:space-between; gap:12px; cursor:pointer;">
            <div>
              <div style="font-weight:700; font-size:14px;">Auto-Approve Head Admin's Own Uploads</div>
              <div class="muted" style="font-size:12px;">When off, even your own uploads pass through the Moderation Queue.</div>
            </div>
            <input type="checkbox" id="pol-auto-head" ${autoHead ? 'checked' : ''} style="width:20px; height:20px; accent-color:var(--accent-cyan);" />
          </label>
        </div>
      </section>

      <!-- Appoint & Manage Creators / Moderators / Admins -->
      <section class="glass-card" style="padding:20px;">
        <h2 style="margin:0 0 14px; font-size:17px; font-family:var(--font-display);">Select Moderator Team &amp; Administrators</h2>
        <div style="display:flex; flex-direction:column; gap:12px;">
          ${users
            .map(
              (u) => `
            <div class="glass-card" style="padding:16px; display:flex; align-items:center; justify-content:space-between; gap:16px; flex-wrap:wrap;">
              <div style="display:flex; align-items:center; gap:14px; min-width:260px;">
                <img class="avatar avatar-md" src="${esc(u.avatar_url)}" alt="${esc(u.display_name)}" />
                <div>
                  <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                    <strong style="font-size:15.5px;">${esc(u.display_name)}</strong>
                    ${roleBadgeHtml(u.role)}
                  </div>
                  <div class="muted mono" style="font-size:12px; margin:2px 0 6px;">@${esc(u.username)} • ${u.approved_reviews} approved • ${u.rejected_reviews} rejected</div>
                  <div style="display:flex; gap:6px; flex-wrap:wrap;">
                    ${u.channels
                      .map(
                        (c) => `
                      <button class="chip" data-toggle-verify="${esc(c.id)}" title="Click to toggle channel Verified badge" style="padding:3px 9px; font-size:11.5px;">
                        ${esc(c.name)} (${formatViews(c.subscriber_count)}) ${c.verified ? '✓ Verified' : '+ Verify'}
                      </button>
                    `
                      )
                      .join('')}
                  </div>
                </div>
              </div>

              ${
                u.role === 'head_admin'
                  ? `<span class="status-pill status-approved">${icon('crown', 13)} Supreme Head of App</span>`
                  : `
                <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                  <button class="btn btn-sm ${u.role === 'moderator' ? 'btn-emerald' : ''}" data-set-role="moderator" data-uid="${esc(u.id)}">
                    ${icon('shield', 14)} ${u.role === 'moderator' ? 'Selected Moderator' : 'Appoint Moderator'}
                  </button>
                  <button class="btn btn-sm ${u.role === 'admin' ? 'btn-primary' : ''}" data-set-role="admin" data-uid="${esc(u.id)}">
                    ${icon('crown', 14)} ${u.role === 'admin' ? 'Selected Admin' : 'Appoint Admin'}
                  </button>
                  ${
                    u.role !== 'creator'
                      ? `<button class="btn btn-sm btn-danger" data-set-role="creator" data-uid="${esc(u.id)}">Revoke</button>`
                      : ''
                  }
                </div>
              `
              }
            </div>
          `
            )
            .join('')}
        </div>
      </section>
    </div>
  `;

  const savePolicy = async () => {
    await api('/api/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify({
        require_moderation_all: container.querySelector('#pol-req-all').checked,
        auto_approve_head_admin: container.querySelector('#pol-auto-head').checked,
      }),
    });
    showToast('Moderation policy updated!', 'success');
  };

  container.querySelector('#pol-req-all').addEventListener('change', savePolicy);
  container.querySelector('#pol-auto-head').addEventListener('change', savePolicy);

  container.querySelectorAll('[data-set-role]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const uid = btn.dataset.uid;
      const role = btn.dataset.setRole;
      try {
        await api(`/api/admin/team/${uid}/role`, {
          method: 'POST',
          body: JSON.stringify({ role }),
        });
        if (role !== 'creator') burstParticles(btn, '#10b981');
        await refreshSession();
        showToast(
          role === 'creator'
            ? 'Moderation privileges revoked.'
            : `Appointed as ${role.toUpperCase()}!`,
          'success'
        );
        renderAdminCouncilView(container);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  container.querySelectorAll('[data-toggle-verify]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const res = await api(`/api/admin/channels/${btn.dataset.toggleVerify}/verify`, { method: 'POST' });
      showToast(res.verified ? 'Channel Verified!' : 'Verification removed', 'info');
      renderAdminCouncilView(container);
    });
  });
}
