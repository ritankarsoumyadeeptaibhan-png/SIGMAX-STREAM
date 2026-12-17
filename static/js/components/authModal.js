import { api, setToken, uploadWithProgress } from '../api.js';
import { icon } from '../icons.js';
import { navigate, refreshSession, state, updateState } from '../state.js';
import { burstParticles, closeModal, esc, openModal, showToast } from '../ui.js';

export function openAuthModal(defaultTab = 'login') {
  openModal(
    `
    <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:18px;">
      <div style="display:flex; align-items:center; gap:10px;">
        <div class="brand-logo" style="width:34px; height:34px; font-size:16px;">Σ</div>
        <div>
          <h2 style="margin:0; font-size:18px; font-family:var(--font-display);">SIGRCMAX Account Access</h2>
          <div class="muted" style="font-size:12px;">Sign in or register • Created by Ritankar Chakraborty</div>
        </div>
      </div>
      <button class="icon-btn" data-close-modal aria-label="Close">${icon('x', 18)}</button>
    </div>

    <div class="tabs-row" style="margin-bottom:16px;">
      <button class="tab-btn ${defaultTab === 'login' ? 'active' : ''}" data-auth-tab="login">Sign In</button>
      <button class="tab-btn ${defaultTab === 'register' ? 'active' : ''}" data-auth-tab="register">Create Account</button>
    </div>

    <form id="auth-login-form" style="display:${defaultTab === 'login' ? 'block' : 'none'};">
      <div class="field">
        <label>Username or Email</label>
        <input class="input" name="identifier" placeholder="username or email" required />
      </div>
      <div class="field">
        <label>Password</label>
        <div style="position:relative; display:flex; align-items:center;">
          <input class="input" type="password" name="password" placeholder="Enter your password" required style="padding-right:42px;" />
          <button type="button" class="icon-btn" data-toggle-pw style="position:absolute; right:4px; width:32px; height:32px;" title="Show / Hide Password">${icon('eye', 16)}</button>
        </div>
      </div>
      <button class="btn btn-primary" type="submit" style="width:100%; margin-top:4px;">Sign In to SIGRCMAX Stream</button>
    </form>

    <form id="auth-register-form" style="display:${defaultTab === 'register' ? 'block' : 'none'};">
      <div class="field">
        <label>Display Name</label>
        <input class="input" name="display_name" placeholder="Your creator name" required />
      </div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
        <div class="field">
          <label>Username</label>
          <input class="input" name="username" placeholder="username" required />
        </div>
        <div class="field">
          <label>Email</label>
          <input class="input" type="email" name="email" placeholder="you@sigrcmax.os" required />
        </div>
      </div>
      <div class="field">
        <label>Password</label>
        <div style="position:relative; display:flex; align-items:center;">
          <input class="input" type="password" name="password" minlength="4" placeholder="Create password (or Creator Master Key)" required style="padding-right:42px;" />
          <button type="button" class="icon-btn" data-toggle-pw style="position:absolute; right:4px; width:32px; height:32px;" title="Show / Hide Password">${icon('eye', 16)}</button>
        </div>
      </div>
      <div class="field">
        <label>Role Access Code <span class="muted" style="font-weight:500;">(Optional — Staff / Creator Tier)</span></label>
        <input class="input" type="password" name="role_code" placeholder="Leave blank for standard Creator account" autocomplete="off" />
        <div class="muted" style="font-size:11.5px; margin-top:2px;">Creator Master &amp; Moderator/Admin codes are verified securely on the server.</div>
      </div>
      <button class="btn btn-primary" type="submit" style="width:100%;">Create Account &amp; Join Network</button>
    </form>
    `,
    {
      onMount: (panel, close) => {
        const loginForm = panel.querySelector('#auth-login-form');
        const regForm = panel.querySelector('#auth-register-form');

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
            panel.querySelectorAll('[data-auth-tab]').forEach((b) => b.classList.toggle('active', b === btn));
            loginForm.style.display = tab === 'login' ? 'block' : 'none';
            regForm.style.display = tab === 'register' ? 'block' : 'none';
          });
        });

        loginForm.addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(loginForm);
          try {
            const res = await api('/api/auth/login', {
              method: 'POST',
              body: JSON.stringify(Object.fromEntries(fd.entries())),
            });
            setToken(res.token);
            await refreshSession();
            close();
            showToast(`Welcome back, ${res.user.display_name}!`, 'success');
            updateState({ route: window.location.hash || '#/' });
          } catch (err) {
            showToast(err.message, 'error');
          }
        });

        regForm.addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(regForm);
          try {
            const res = await api('/api/auth/register', {
              method: 'POST',
              body: JSON.stringify(Object.fromEntries(fd.entries())),
            });
            setToken(res.token);
            await refreshSession();
            close();
            const roleLabel = res.user.role === 'head_admin' ? 'App Creator (Head Admin)' : res.user.role.replace('_', ' ');
            showToast(`Account created (${roleLabel})! Launch your channel next.`, 'success');
            openCreateChannelModal();
          } catch (err) {
            showToast(err.message, 'error');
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
      <div style="display:flex; align-items:center; gap:10px;">
        <span class="btn btn-primary btn-sm" style="pointer-events:none; padding:8px;">${icon('tv', 18)}</span>
        <div>
          <h2 style="margin:0; font-size:18px; font-family:var(--font-display);">Create a Real Channel</h2>
          <div class="muted" style="font-size:12px;">Launch your creator identity on SIGRCMAX Stream</div>
        </div>
      </div>
      <button class="icon-btn" data-close-modal>${icon('x', 18)}</button>
    </div>

    <form id="create-channel-form">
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
        <button type="submit" class="btn btn-primary">${icon('sparkles', 16)} Launch Channel</button>
      </div>
    </form>
    `,
    {
      onMount: (panel, close) => {
        const form = panel.querySelector('#create-channel-form');
        form.addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(form);
          try {
            const res = await uploadWithProgress('/api/channels', fd);
            await refreshSession();
            updateState({ activeChannelId: res.channel.id });
            burstParticles(form.querySelector('button[type="submit"]'), res.channel.accent_color || '#06b6d4');
            close();
            showToast(`Channel "${res.channel.name}" is live!`, 'success');
            if (typeof onCreated === 'function') onCreated(res.channel);
            else navigate(`#/channel/${encodeURIComponent(res.channel.handle)}`);
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      },
    }
  );
}
