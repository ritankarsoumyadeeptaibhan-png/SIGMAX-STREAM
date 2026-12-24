import { api, uploadWithProgress } from '../api.js';
import { icon } from '../icons.js';
import { navigate, refreshSession, state } from '../state.js';
import {
  burstParticles,
  esc,
  formatDuration,
  formatViews,
  openModal,
  showToast,
  statusBadgeHtml,
  timeAgo,
} from '../ui.js';
import { openAuthModal, openCreateChannelModal } from '../components/authModal.js';

export async function renderStudioView(container) {
  if (!state.user) {
    container.innerHTML = `
      <div class="glass-card animate-page" style="padding:48px 24px; text-align:center; max-width:560px; margin:36px auto;">
        <div style="color:var(--accent-cyan); margin-bottom:12px;">${icon('video', 42)}</div>
        <h2 style="margin:0 0 8px;">SIGRCMAX Creator Studio</h2>
        <p class="muted" style="margin:0 0 20px;">Sign in or create an account to launch channels, upload videos, and track Moderator approval status.</p>
        <button class="btn btn-primary" id="studio-signin-btn">Sign In / Create Account</button>
      </div>
    `;
    container.querySelector('#studio-signin-btn').addEventListener('click', () => openAuthModal('login'));
    return;
  }

  container.innerHTML = `<div class="muted" style="padding:40px; text-align:center;">Loading Creator Studio...</div>`;
  const [overview, commData] = await Promise.all([api('/api/studio/overview'), api('/api/communities')]);
  const { channels, videos, totals } = overview;
  const allCommunities = commData.communities || [];

  if (!channels.length) {
    container.innerHTML = `
      <div class="glass-card animate-page" style="padding:48px 24px; text-align:center; max-width:560px; margin:36px auto;">
        <div style="color:var(--accent-cyan); margin-bottom:12px;">${icon('tv', 42)}</div>
        <h2 style="margin:0 0 8px;">Create Your First Channel</h2>
        <p class="muted" style="margin:0 0 20px;">You need at least one real channel before uploading content to SIGRCMAX Stream.</p>
        <button class="btn btn-primary" id="studio-first-ch">${icon('plus', 16)} Create Channel</button>
      </div>
    `;
    container.querySelector('#studio-first-ch').addEventListener('click', () => {
      openCreateChannelModal(() => renderStudioView(container));
    });
    return;
  }

  let selectedChannelId = state.activeChannelId || channels[0].id;
  let recordedBlob = null;

  const getPermittedCommunities = (cid) =>
    allCommunities.filter((com) => com.members.some((m) => m.id === cid));

  container.innerHTML = `
    <div class="animate-page">
      <div style="display:flex; align-items:center; justify-content:space-between; gap:14px; flex-wrap:wrap; margin-bottom:20px;">
        <div>
          <h1 style="margin:0 0 4px; font-family:var(--font-display); font-size:24px;">SIGRCMAX Creator Studio</h1>
          <p class="muted" style="margin:0; font-size:14px;">Every uploaded video is securely held in the <strong>Moderator Queue</strong> until approved by the Head Admin or selected Moderator Team.</p>
        </div>
        <button class="btn" id="studio-new-channel">${icon('plus', 16)} New Channel</button>
      </div>

      <div class="stats-grid">
        <div class="stat-card">
          <div class="muted" style="font-size:12px;">Total Subscribers</div>
          <div class="stat-value">${formatViews(totals.total_subscribers)}</div>
        </div>
        <div class="stat-card">
          <div class="muted" style="font-size:12px;">Approved Views</div>
          <div class="stat-value">${formatViews(totals.total_views)}</div>
        </div>
        <div class="stat-card">
          <div class="muted" style="font-size:12px;">Live Approved Videos</div>
          <div class="stat-value" style="color:var(--accent-emerald);">${totals.approved_count}</div>
        </div>
        <div class="stat-card">
          <div class="muted" style="font-size:12px;">Pending Moderation</div>
          <div class="stat-value" style="color:var(--accent-amber);">${totals.pending_count}</div>
        </div>
      </div>

      <div class="two-col-studio">
        <!-- Upload & Studio Recorder Panel -->
        <section class="glass-card" style="padding:22px;">
          <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:14px;">
            <h2 style="margin:0; font-family:var(--font-display); font-size:18px; display:flex; align-items:center; gap:8px;">
              ${icon('upload', 18)} Upload New Content
            </h2>
            <span class="status-pill status-pending_review">${icon('shield', 12)} Mod Review Required</span>
          </div>

          <form id="upload-form">
            <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
              <div class="field">
                <label>Publish on Channel</label>
                <select class="select" name="channel_id" id="upload-ch-select">
                  ${channels.map((c) => `<option value="${esc(c.id)}" ${c.id === selectedChannelId ? 'selected' : ''}>${esc(c.name)} (${esc(c.handle)})</option>`).join('')}
                </select>
              </div>
              <div class="field">
                <label>Format</label>
                <select class="select" name="video_type">
                  <option value="standard">Standard 16:9 Video</option>
                  <option value="short">SigmaClip (Short)</option>
                </select>
              </div>
            </div>

            <div class="field">
              <label>Video Title</label>
              <input class="input" name="title" placeholder="Give your upload a compelling title..." required />
            </div>

            <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
              <div class="field">
                <label>Category</label>
                <select class="select" name="category">
                  <option>Technology</option>
                  <option>SIGRCMAX OS</option>
                  <option>AI &amp; Science</option>
                  <option>Cinema</option>
                  <option>Music &amp; Audio</option>
                  <option>Design &amp; 3D</option>
                  <option>Tutorials</option>
                  <option>Gaming</option>
                </select>
              </div>
              <div class="field">
                <label>Link to Permitted Community (Optional)</label>
                <select class="select" name="community_id" id="upload-comm-select"></select>
              </div>
            </div>

            <div class="field">
              <label>Description</label>
              <textarea class="textarea" name="description" placeholder="Describe your video, credits, and collaborator channels..."></textarea>
            </div>

            <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
              <div class="field">
                <label>Tags (comma separated)</label>
                <input class="input" name="tags" placeholder="SIGRCMAX, Design, 4K" />
              </div>
              <div class="field">
                <label>Chapters (JSON or leave default)</label>
                <input class="input" name="chapters" placeholder='[{"time":0,"title":"Intro"}]' />
              </div>
            </div>

            <!-- Video File + Built-in Canvas Clip Generator -->
            <div class="glass-card" style="padding:14px; margin-bottom:14px; background:rgba(6,182,212,0.06); border-style:dashed; border-color:rgba(6,182,212,0.4);">
              <div class="field" style="margin-bottom:10px;">
                <label>Select Video File (.mp4, .webm, .mov)</label>
                <input class="input" type="file" id="video-file-input" name="video_file" accept="video/*" />
              </div>
              <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
                <span class="muted" style="font-size:12px;" id="recorder-status">Or capture an instant 4s Quantum Motion Clip right in your browser:</span>
                <button type="button" class="btn btn-sm" id="btn-record-canvas">${icon('record', 14)} Record Studio Clip</button>
              </div>
            </div>

            <div class="field">
              <label>Custom Thumbnail (optional — auto-extracted if blank)</label>
              <input class="input" type="file" name="thumbnail_file" accept="image/*" />
            </div>

            <div id="upload-progress-wrap" style="display:none; margin-bottom:14px;">
              <div style="display:flex; justify-content:space-between; font-size:12px; margin-bottom:5px;">
                <span>Uploading to SIGRCMAX Moderation Vault...</span>
                <span class="mono" id="upload-pct">0%</span>
              </div>
              <div style="height:6px; border-radius:99px; background:var(--bg-chip); overflow:hidden;">
                <div id="upload-bar" style="height:100%; width:0%; background:var(--accent-grad); transition:width 0.15s;"></div>
              </div>
            </div>

            <button type="submit" class="btn btn-primary" style="width:100%;" id="upload-submit-btn">
              ${icon('upload', 16)} Submit Video for Moderation Approval
            </button>
          </form>
        </section>

        <!-- My Uploads & Moderation Status Tracker -->
        <section class="glass-card" style="padding:22px;">
          <h2 style="margin:0 0 14px; font-family:var(--font-display); font-size:18px;">Your Uploads &amp; Approval Pipeline</h2>
          <div style="display:flex; flex-direction:column; gap:12px;" id="studio-video-list">
            ${
              videos.length
                ? videos
                    .map(
                      (v) => `
                  <div class="glass-card" style="padding:12px; display:flex; gap:12px; align-items:flex-start;">
                    <img src="${esc(v.thumbnail_url)}" alt="${esc(v.title)}" style="width:128px; aspect-ratio:16/9; object-fit:cover; border-radius:9px; flex-shrink:0; cursor:pointer;" onclick="location.hash='#/watch/${esc(v.id)}'" />
                    <div style="flex:1; min-width:0;">
                      <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap; margin-bottom:4px;">
                        ${statusBadgeHtml(v.status)}
                        <span class="muted" style="font-size:11.5px;">${timeAgo(v.created_at)}</span>
                      </div>
                      <div style="font-weight:700; font-size:14px; margin-bottom:4px; cursor:pointer;" onclick="location.hash='#/watch/${esc(v.id)}'">${esc(v.title)}</div>
                      <div class="muted" style="font-size:12px;">${esc(v.channel_name)} • ${formatDuration(v.duration_sec)} • ${formatViews(v.views)} views</div>
                      ${
                        v.moderation_note
                          ? `<div style="margin-top:6px; padding:6px 10px; border-radius:8px; background:var(--bg-chip); font-size:12px; color:var(--text-secondary);"><strong>Mod Note:</strong> ${esc(v.moderation_note)}</div>`
                          : ''
                      }
                      <div style="display:flex; gap:8px; margin-top:8px; flex-wrap:wrap;">
                        <button class="btn btn-sm" onclick="location.hash='#/watch/${esc(v.id)}'">Preview</button>
                        ${v.status === 'changes_requested' ? `<button class="btn btn-sm btn-primary" data-resubmit-id="${esc(v.id)}">Edit &amp; Resubmit</button>` : ''}
                        <button class="btn btn-sm" data-del-video="${esc(v.id)}">${icon('trash', 13)} Delete</button>
                      </div>
                    </div>
                  </div>
                `
                    )
                    .join('')
                : `<div class="muted" style="padding:28px; text-align:center;">No videos uploaded yet. Submit your first upload on the left!</div>`
            }
          </div>
        </section>
      </div>
    </div>
  `;

  // Populate community selector based on selected channel
  const chSel = container.querySelector('#upload-ch-select');
  const commSel = container.querySelector('#upload-comm-select');
  function syncCommunitiesSelect() {
    const perms = getPermittedCommunities(chSel.value);
    commSel.innerHTML = `<option value="">None (Standalone Upload)</option>` +
      perms.map((c) => `<option value="${esc(c.id)}">${esc(c.name)} (${esc(c.handle)})</option>`).join('');
  }
  syncCommunitiesSelect();
  chSel.addEventListener('change', syncCommunitiesSelect);

  container.querySelector('#studio-new-channel').addEventListener('click', () => {
    openCreateChannelModal(() => renderStudioView(container));
  });

  // In-browser Canvas Motion Clip Generator (creates a real .webm MediaRecorder file!)
  container.querySelector('#btn-record-canvas').addEventListener('click', async () => {
    const statusEl = container.querySelector('#recorder-status');
    const btn = container.querySelector('#btn-record-canvas');
    btn.disabled = true;
    statusEl.textContent = 'Recording 3.5s real WebM studio clip...';

    try {
      const c = document.createElement('canvas');
      c.width = 640;
      c.height = 360;
      const ctx = c.getContext('2d');
      const stream = c.captureStream(24);
      const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp8') ? 'video/webm;codecs=vp8' : 'video/webm';
      const rec = new MediaRecorder(stream, { mimeType: mime });
      const chunks = [];
      rec.ondataavailable = (ev) => ev.data.size && chunks.push(ev.data);

      const done = new Promise((resolve) => {
        rec.onstop = () => resolve(new Blob(chunks, { type: 'video/webm' }));
      });

      rec.start();
      const start = performance.now();
      const titleGuess = container.querySelector('input[name="title"]').value || 'SIGRCMAX STUDIO';

      const drawFrame = () => {
        const elapsed = (performance.now() - start) / 1000;
        ctx.fillStyle = '#070b18';
        ctx.fillRect(0, 0, c.width, c.height);
        const grad = ctx.createRadialGradient(
          320 + Math.sin(elapsed * 2.5) * 140,
          180 + Math.cos(elapsed * 2) * 70,
          10,
          320,
          180,
          260
        );
        grad.addColorStop(0, '#06b6d4');
        grad.addColorStop(0.5, '#6366f1');
        grad.addColorStop(1, 'rgba(6,9,19,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, c.width, c.height);

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 26px sans-serif';
        ctx.fillText(titleGuess.slice(0, 30), 36, 175);
        ctx.fillStyle = '#67e8f9';
        ctx.font = '16px monospace';
        ctx.fillText(`SIGRCMAX STUDIO CAPTURE • ${elapsed.toFixed(1)}s`, 36, 212);

        if (elapsed < 3.4) requestAnimationFrame(drawFrame);
        else rec.stop();
      };
      drawFrame();

      recordedBlob = await done;
      statusEl.innerHTML = `<strong style="color:var(--accent-emerald);">Studio clip ready (${Math.round(recordedBlob.size / 1024)} KB WebM) — click Submit below!</strong>`;
      showToast('Captured real 3.5s WebM studio video!', 'success');
    } catch (err) {
      statusEl.textContent = 'Browser capture unavailable; please pick a local video file.';
      showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  });

  // Upload Submission
  const uploadForm = container.querySelector('#upload-form');
  uploadForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fileInput = container.querySelector('#video-file-input');
    const fd = new FormData(uploadForm);

    if (!fileInput.files.length) {
      if (recordedBlob) {
        fd.set('video_file', recordedBlob, `studio_${Date.now()}.webm`);
      } else {
        showToast('Please select a video file or click "Record Studio Clip"!', 'error');
        return;
      }
    }

    const progWrap = container.querySelector('#upload-progress-wrap');
    const progBar = container.querySelector('#upload-bar');
    const progPct = container.querySelector('#upload-pct');
    const submitBtn = container.querySelector('#upload-submit-btn');

    progWrap.style.display = 'block';
    submitBtn.disabled = true;

    try {
      const res = await uploadWithProgress('/api/videos/upload', fd, (pct) => {
        progBar.style.width = `${pct}%`;
        progPct.textContent = `${pct}%`;
      });
      await refreshSession();
      burstParticles(submitBtn, '#f59e0b');
      showToast(
        res.requires_moderation
          ? 'Uploaded! Waiting in SIGRCMAX Moderator Queue for approval.'
          : 'Uploaded & published live!',
        'success'
      );
      renderStudioView(container);
    } catch (err) {
      showToast(err.message, 'error');
      submitBtn.disabled = false;
    }
  });

  // Resubmit or Delete handlers
  container.querySelectorAll('[data-del-video]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        await api(`/api/videos/${btn.dataset.delVideo}`, { method: 'DELETE' });
        showToast('Video deleted', 'info');
        renderStudioView(container);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });

  container.querySelectorAll('[data-resubmit-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const vid = videos.find((x) => x.id === btn.dataset.resubmitId);
      openModal(
        `
        <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:14px;">
          <h3 style="margin:0;">Revise &amp; Resubmit Video</h3>
          <button class="icon-btn" data-close-modal>${icon('x', 18)}</button>
        </div>
        <form id="resubmit-form">
          <div class="field"><label>Title</label><input class="input" name="title" value="${esc(vid.title)}" required /></div>
          <div class="field"><label>Category</label><input class="input" name="category" value="${esc(vid.category)}" required /></div>
          <div class="field"><label>Description</label><textarea class="textarea" name="description">${esc(vid.description)}</textarea></div>
          <button type="submit" class="btn btn-primary" style="width:100%;">Resubmit to Moderator Team</button>
        </form>
        `,
        {
          onMount: (panel, close) => {
            panel.querySelector('#resubmit-form').addEventListener('submit', async (e) => {
              e.preventDefault();
              try {
                await uploadWithProgress(`/api/videos/${vid.id}/resubmit`, new FormData(e.target));
                close();
                showToast('Resubmitted to Moderator Queue!', 'success');
                renderStudioView(container);
              } catch (err) {
                showToast(err.message, 'error');
              }
            });
          },
        }
      );
    });
  });
}
