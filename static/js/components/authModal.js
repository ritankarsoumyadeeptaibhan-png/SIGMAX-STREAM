import { api, setToken, uploadWithProgress } from '../api.js';
import { icon } from '../icons.js';
import { navigate, refreshSession, state, updateState } from '../state.js';
import { burstParticles, esc, openModal, roleBadgeHtml, showToast } from '../ui.js';

function setInlineAlert(box, message, kind = 'error') {
  if (!box) return;
  if (!message) {
    box.style.display = 'none';
    box.textContent = '';
    box.className = 'auth-alert';
    return;
  }
  box.className = `auth-alert ${kind}`;
  box.innerHTML = `${icon(kind === 'success' ? 'checkCircle' : 'alert', 16)} <span>${esc(message)}</span>`;
  box.style.display = 'flex';
  if (kind === 'error') {
    box.classList.remove('shake');
    void box.offsetWidth;
    box.classList.add('shake');
  }
}

function setBtnLoading(btn, loading, idleHtml, loadingText) {
  if (!btn) return;
  btn.disabled = loading;
  btn.innerHTML = loading
    ? `<span class="btn-spinner"></span> <span>${esc(loadingText)}</span>`
    : idleHtml;
}

export function openAuthModal(defaultTab = 'login') {
  openModal(
    `
    <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:18px;">
      <div style="display:flex; align-items:center; gap:12px;">
        <div class="brand-logo" style="width:38px; height:38px; font-size:18px;">Σ</div>
        <div>
          <h2 style="margin:0; font-size:19px; font-family:var(--font-display); letter-spacing:-0.02em;">SIGRCMAX Account Access</h2>
          <div class="muted" style="font-size:12px;">Sign in or register • Created by Ritankar Chakraborty</div>
        </div>
      </div>
      <button class="icon-btn" data-close-modal aria-label="Close">${icon('x', 18)}</button>
    </div>

    <div id="auth-body">
      <div class="tabs-row" style="margin-bottom:16px;">
        <button type="button" class="tab-btn ${defaultTab === 'login' ? 'active' : ''}" data-auth-tab="login">Sign In</button>
        <button type="button" class="tab-btn ${defaultTab === 'register' ? 'active' : ''}" data-auth-tab="register">Create Account</button>
      </div>

      <div id="auth-alert-box" class="auth-alert" style="display:none;"></div>

      <form id="auth-login-form" novalidate style="display:${defaultTab === 'login' ? 'block' : 'none'};">
        <div class="field">
          <label>Username or Email</label>
          <input class="input" name="identifier" placeholder="username or email" autocomplete="username" required />
        </div>
        <div class="field">
          <label>Password</label>
          <div style="position:relative; display:flex; align-items:center;">
            <input class="input" type="password" name="password" placeholder="Enter your password" autocomplete="current-password" required style="padding-right:42px;" />
            <button type="button" class="icon-btn" data-toggle-pw style="position:absolute; right:4px; width:32px; height:32px;" title="Show / Hide Password">${icon('eye', 16)}</button>
          </div>
        </div>
        <button class="btn btn-primary" id="btn-login-submit" type="submit" style="width:100%; margin-top:6px; height:44px;">Sign In to SIGRCMAX Stream</button>
      </form>

      <form id="auth-register-form" novalidate style="display:${defaultTab === 'register' ? 'block' : 'none'};">
        <div class="field">
          <label>Display Name</label>
          <input class="input" name="display_name" placeholder="Your creator name" autocomplete="name" required />
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
          <div class="field">
            <label>Username</label>
            <input class="input" name="username" placeholder="e.g. ritankar_rc" autocomplete="username" required />
          </div>
          <div class="field">
            <label>Email</label>
            <input class="input" type="email" name="email" placeholder="you@sigrcmax.os" autocomplete="email" required />
          </div>
        </div>
        <div class="field">
          <label>Password</label>
          <div style="position:relative; display:flex; align-items:center;">
            <input class="input" type="password" name="password" minlength="4" placeholder="Create password (4+ chars)" autocomplete="new-password" required style="padding-right:42px;" />
            <button type="button" class="icon-btn" data-toggle-pw style="position:absolute; right:4px; width:32px; height:32px;" title="Show / Hide Password">${icon('eye', 16)}</button>
          </div>
        </div>
        <div class="field">
          <label>Role Access Code <span class="muted" style="font-weight:500;">(Optional — Staff / Creator Tier)</span></label>
          <div style="position:relative; display:flex; align-items:center;">
            <input class="input" type="password" name="role_code" placeholder="Leave blank for Creator, or enter access code" autocomplete="off" style="padding-right:42px;" />
            <button type="button" class="icon-btn" data-toggle-pw style="position:absolute; right:4px; width:32px; height:32px;" title="Show / Hide Code">${icon('eye', 16)}</button>
          </div>
          <div class="muted" style="font-size:11.5px; margin-top:2px;">Creator Master &amp; Moderator/Admin codes are verified securely on the server.</div>
        </div>
        <button class="btn btn-primary" id="btn-register-submit" type="submit" style="width:100%; margin-top:4px; height:44px;">Create Account &amp; Join Network</button>
      </form>
    </div>
    `,
    {
      onMount: (panel, close) => {
        const body = panel.querySelector('#auth-body');
        const loginForm = panel.querySelector('#auth-login-form');
        const regForm = panel.querySelector('#auth-register-form');
        const alertBox = panel.querySelector('#auth-alert-box');
        const loginBtn = panel.querySelector('#btn-login-submit');
        const regBtn = panel.querySelector('#btn-register-submit');
        const loginIdle = loginBtn.innerHTML;
        const regIdle = regBtn.innerHTML;

        panel.querySelectorAll('[data-toggle-pw]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const inp = btn.parentElement?.querySelector('input');
            if (!inp) return;
            inp.type = inp.type === 'password' ? 'text' : 'password';
          });
        });

        panel.querySelectorAll('[data-auth-tab]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const tab = btn.dataset.authTab;
            setInlineAlert(alertBox, '');
            panel.querySelectorAll('[data-auth-tab]').forEach((b) => b.classList.toggle('active', b === btn));
            loginForm.style.display = tab === 'login' ? 'block' : 'none';
            regForm.style.display = tab === 'register' ? 'block' : 'none';
          });
        });

        loginForm.addEventListener('submit', async (e) => {
          e.preventDefault();
          setInlineAlert(alertBox, '');
          const fd = new FormData(loginForm);
          const identifier = String(fd.get('identifier') || '').trim();
          const password = String(fd.get('password') || '');

          if (!identifier || !password) {
            setInlineAlert(alertBox, 'Please enter both your username/email and password.');
            return;
          }

          setBtnLoading(loginBtn, true, loginIdle, 'Signing in...');
          try {
            const res = await api('/api/auth/login', {
              method: 'POST',
              body: JSON.stringify({ identifier, password }),
            });
            setToken(res.token);
            await refreshSession();
            burstParticles(loginBtn, '#06b6d4');
            showToast(`Welcome back, ${res.user.display_name}!`, 'success');
            close();
            updateState({ route: window.location.hash || '#/' });
          } catch (err) {
            setInlineAlert(alertBox, err.message || 'Sign in failed. Please check your credentials.');
            showToast(err.message || 'Sign in failed', 'error');
            setBtnLoading(loginBtn, false, loginIdle, '');
          }
        });

        regForm.addEventListener('submit', async (e) => {
          e.preventDefault();
          setInlineAlert(alertBox, '');
          const fd = new FormData(regForm);
          const display_name = String(fd.get('display_name') || '').trim();
          const rawUser = String(fd.get('username') || '').trim().replace(/^@+/, '').replace(/\s+/g, '_');
          const username = rawUser.toLowerCase();
          const email = String(fd.get('email') || '').trim().toLowerCase();
          const password = String(fd.get('password') || '');
          const role_code = String(fd.get('role_code') || '').trim();

          if (display_name.length < 2) {
            setInlineAlert(alertBox, 'Display name must be at least 2 characters.');
            return;
          }
          if (username.length < 2) {
            setInlineAlert(alertBox, 'Username must be at least 2 characters.');
            return;
          }
          if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
            setInlineAlert(alertBox, 'Please enter a valid email address (for example: name@domain.com).');
            return;
          }
          if (password.length < 4) {
            setInlineAlert(alertBox, 'Password must be at least 4 characters long.');
            return;
          }

          setBtnLoading(regBtn, true, regIdle, 'Creating account...');
          try {
            const res = await api('/api/auth/register', {
              method: 'POST',
              body: JSON.stringify({ display_name, username, email, password, role_code }),
            });
            setToken(res.token);
            await refreshSession();

            const role = res.user.role;
            const roleLabel =
              role === 'head_admin'
                ? 'App Creator • Head Admin'
                : role === 'admin'
                  ? 'Platform Admin'
                  : role === 'moderator'
                    ? 'Moderator Team'
                    : res.user.mod_permissions?.verified_creator
                      ? 'Verified Creator'
                      : 'Creator';

            showToast(`Account created as ${roleLabel}!`, 'success');

            body.innerHTML = `
              <div class="auth-success-card animate-pop">
                <div class="auth-success-icon">${icon('checkCircle', 34)}</div>
                <h3 style="margin:0 0 6px; font-family:var(--font-display); font-size:21px;">Welcome, ${esc(res.user.display_name)}!</h3>
                <div class="muted mono" style="font-size:12.5px; margin-bottom:10px;">@${esc(res.user.username)} • ${esc(res.user.email)}</div>
                <div style="margin-bottom:18px;">
                  ${roleBadgeHtml(role) || `<span class="role-badge role-head_admin">${esc(roleLabel)}</span>`}
                </div>
                <p class="muted" style="font-size:13.5px; line-height:1.5; margin:0 0 20px;">
                  Your SIGRCMAX Stream account is active and signed in. Launch your first channel now to upload videos, join communities, and publish.
                </p>
                <div style="display:flex; gap:10px; justify-content:center; flex-wrap:wrap;">
                  <button type="button" class="btn btn-primary" id="welcome-create-ch">${icon('tv', 16)} Create Your Channel</button>
                  <button type="button" class="btn" id="welcome-explore">${icon('home', 16)} Explore Stream</button>
                </div>
              </div>
            `;

            burstParticles(body.querySelector('.auth-success-icon'), '#10b981');
            body.querySelector('#welcome-create-ch').addEventListener('click', () => {
              close();
              openCreateChannelModal();
            });
            body.querySelector('#welcome-explore').addEventListener('click', () => {
              close();
              if (role === 'head_admin') navigate('#/admin');
              else if (role === 'moderator' || role === 'admin') navigate('#/moderation');
              else navigate('#/');
            });
          } catch (err) {
            setInlineAlert(alertBox, err.message || 'Could not create account. Please try again.');
            showToast(err.message || 'Sign up failed', 'error');
            setBtnLoading(regBtn, false, regIdle, '');
          }
        });
      },
    }
  );
}

export function openCreateChannelModal(onCreated = null) {
  if (!state.user) {
    openAuthModal('register');
    return;
  }

  openModal(
    `
    <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:16px;">
      <div style="display:flex; align-items:center; gap:12px;">
        <span class="btn btn-primary btn-sm" style="pointer-events:none; padding:9px;">${icon('tv', 18)}</span>
        <div>
          <h2 style="margin:0; font-size:18px; font-family:var(--font-display);">Create a Real Channel</h2>
          <div class="muted" style="font-size:12px;">Launch your creator identity on SIGRCMAX Stream</div>
        </div>
      </div>
      <button class="icon-btn" data-close-modal>${icon('x', 18)}</button>
    </div>

    <div id="ch-alert-box" class="auth-alert" style="display:none;"></div>

    <form id="create-channel-form" novalidate>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
        <div class="field">
          <label>Channel Name</label>
          <input class="input" name="name" placeholder="Apex Quantum Tech" required />
        </div>
        <div class="field">
          <label>Channel Handle</label>
          <input class="input" name="handle" placeholder="@apex_quantum" />
        </div>
      </div>

      <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
        <div class="field">
          <label>Primary Category</label>
          <select class="select" name="category">
            <option>Technology</option>
            <option>SIGRCMAX OS</option>
            <option>AI &amp; Science</option>
            <option>Cinema</option>
            <option>Design &amp; 3D</option>
            <option>Music &amp; Audio</option>
            <option>Gaming</option>
            <option>Tutorials</option>
          </select>
        </div>
        <div class="field">
          <label>Channel Accent Color</label>
          <input class="input" type="color" name="accent_color" value="#06b6d4" style="height:42px; padding:4px;" />
        </div>
      </div>

      <div class="field">
        <label>Channel Description</label>
        <textarea class="textarea" name="description" placeholder="Tell viewers and partner channels what your channel creates..."></textarea>
      </div>

      <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px; margin-bottom:16px;">
        <div class="field" style="margin:0;">
          <label>Avatar Image (optional)</label>
          <input class="input" type="file" name="avatar_file" accept="image/*" />
        </div>
        <div class="field" style="margin:0;">
          <label>Banner Image (optional)</label>
          <input class="input" type="file" name="banner_file" accept="image/*" />
        </div>
      </div>

      <div style="display:flex; justify-content:flex-end; gap:10px;">
        <button type="button" class="btn" data-close-modal>Cancel</button>
        <button type="submit" id="btn-create-ch-submit" class="btn btn-primary">${icon('sparkles', 16)} Launch Channel</button>
      </div>
    </form>
    `,
    {
      onMount: (panel, close) => {
        const form = panel.querySelector('#create-channel-form');
        const alertBox = panel.querySelector('#ch-alert-box');
        const submitBtn = panel.querySelector('#btn-create-ch-submit');
        const idleHtml = submitBtn.innerHTML;

        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          setInlineAlert(alertBox, '');
          const fd = new FormData(form);
          const name = String(fd.get('name') || '').trim();
          if (name.length < 2) {
            setInlineAlert(alertBox, 'Channel name must be at least 2 characters.');
            return;
          }
          // Remove empty file inputs to prevent zero-byte multipart noise
          const av = fd.get('avatar_file');
          if (av && av instanceof File && av.size === 0) fd.delete('avatar_file');
          const bn = fd.get('banner_file');
          if (bn && bn instanceof File && bn.size === 0) fd.delete('banner_file');

          setBtnLoading(submitBtn, true, idleHtml, 'Launching...');
          try {
            const res = await uploadWithProgress('/api/channels', fd);
            await refreshSession();
            updateState({ activeChannelId: res.channel.id });
            burstParticles(submitBtn, res.channel.accent_color || '#06b6d4');
            close();
            showToast(`Channel "${res.channel.name}" is live!`, 'success');
            if (typeof onCreated === 'function') onCreated(res.channel);
            else navigate(`#/channel/${encodeURIComponent(res.channel.handle)}`);
          } catch (err) {
            setInlineAlert(alertBox, err.message || 'Could not create channel.');
            showToast(err.message || 'Channel creation failed', 'error');
            setBtnLoading(submitBtn, false, idleHtml, '');
          }
        });
      },
    }
  );
}
