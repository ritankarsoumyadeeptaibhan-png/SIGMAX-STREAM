import { api, setToken, uploadWithProgress } from '../api.js';
import { icon } from '../icons.js';
import { navigate, refreshSession, state, updateState } from '../state.js';
import { burstParticles, closeModal, esc, openModal, showToast } from '../ui.js';

export function openAuthModal(defaultTab = 'login') {
  openModal(
    `
    <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:16px;">
      <div style="display:flex; align-items:center; gap:10px;">
        <div class="brand-logo" style="width:32px; height:32px; font-size:16px;">Σ</div>
        <div>
          <h2 style="margin:0; font-size:18px; font-family:var(--font-display);">SIGRCMAX Account Access</h2>
          <div class="muted" style="font-size:12px;">Sign in, create an account, or switch showcase personas</div>
        </div>
      </div>
      <button class="icon-btn" data-close-modal aria-label="Close">${icon('x', 18)}</button>
    </div>

    <div class="glass-card" style="padding:14px; margin-bottom:18px; border-color:rgba(6,182,212,0.3);">
      <div style="font-size:12px; font-weight:700; color:var(--accent-cyan); text-transform:uppercase; letter-spacing:0.08em; margin-bottom:10px;">
        1-Click Showcase Persona Switcher
      </div>
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:8px;">
        <button class="btn btn-sm" style="justify-content:flex-start;" data-demo-user="user_head">
          ${icon('crown', 15)} <span><strong>SIGRCMAX Founder</strong> <span class="muted">• Head of App</span></span>
        </button>
        <button class="btn btn-sm" style="justify-content:flex-start;" data-demo-user="user_nova">
          ${icon('shield', 15)} <span><strong>Nova Vance</strong> <span class="muted">• Moderator</span></span>
        </button>
        <button class="btn btn-sm" style="justify-content:flex-start;" data-demo-user="user_kael">
          ${icon('film', 15)} <span><strong>Kael Orion</strong> <span class="muted">• Creator</span></span>
        </button>
        <button class="btn btn-sm" style="justify-content:flex-start;" data-demo-user="user_elena">
          ${icon('zap', 15)} <span><strong>Elena Flux</strong> <span class="muted">• Creator</span></span>
        </button>
      </div>
    </div>

    <div class="tabs-row" style="margin-bottom:16px;">
      <button class="tab-btn ${defaultTab === 'login' ? 'active' : ''}" data-auth-tab="login">Sign In</button>
      <button class="tab-btn ${defaultTab === 'register' ? 'active' : ''}" data-auth-tab="register">Create Account</button>
    </div>

    <form id="auth-login-form" style="display:${defaultTab === 'login' ? 'block' : 'none'};">
      <div class="field">
        <label>Username or Email</label>
        <input class="input" name="identifier" placeholder="@sigrcmax_head or founder@sigrcmax.os" required />
      </div>
      <div class="field">
        <label>Password</label>
        <input class="input" type="password" name="password" placeholder="Enter password" required />
      </div>
      <button class="btn btn-primary" type="submit" style="width:100%;">Sign In to SIGRCMAX Stream</button>
    </form>

    <form id="auth-register-form" style="display:${defaultTab === 'register' ? 'block' : 'none'};">
      <div class="field">
        <label>Display Name</label>
        <input class="input" name="display_name" placeholder="Alex Mercer" required />
      </div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
        <div class="field">
          <label>Username</label>
          <input class="input" name="username" placeholder="alexmercer" required />
        </div>
        <div class="field">
          <label>Email</label>
          <input class="input" type="email" name="email" placeholder="alex@sigrcmax.os" required />
        </div>
      </div>
      <div class="field">
        <label>Password</label>
        <input class="input" type="password" name="password" minlength="4" placeholder="At least 4 characters" required />
      </div>
      <button class="btn btn-primary" type="submit" style="width:100%;">Create Account &amp; Join Network</button>
    </form>
    `,
    {
      onMount: (panel, close) => {
        const loginForm = panel.querySelector('#auth-login-form');
        const regForm = panel.querySelector('#auth-register-form');

        panel.querySelectorAll('[data-auth-tab]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const tab = btn.dataset.authTab;
            panel.querySelectorAll('[data-auth-tab]').forEach((b) => b.classList.toggle('active', b === btn));
            loginForm.style.display = tab === 'login' ? 'block' : 'none';
            regForm.style.display = tab === 'register' ? 'block' : 'none';
          });
        });

        panel.querySelectorAll('[data-demo-user]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            try {
              const res = await api('/api/auth/demo-switch', {
                method: 'POST',
                body: JSON.stringify({ user_id: btn.dataset.demoUser }),
              });
              setToken(res.token);
              await refreshSession();
              close();
              showToast(`Switched to ${res.user.display_name}`, 'success');
              updateState({ route: window.location.hash || '#/' });
            } catch (err) {
              showToast(err.message, 'error');
            }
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
            showToast(`Account created! Create your first channel now.`, 'success');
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
