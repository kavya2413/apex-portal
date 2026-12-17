/* Shared helpers used by every page */

// ---------- session (kept only while the browser tab is open) ----------
const Auth = {
  get token() { return sessionStorage.getItem('apex_token'); },
  get user() {
    try { return JSON.parse(sessionStorage.getItem('apex_user')); } catch { return null; }
  },
  save(token, user) {
    sessionStorage.setItem('apex_token', token);
    sessionStorage.setItem('apex_user', JSON.stringify(user));
  },
  clear() {
    sessionStorage.removeItem('apex_token');
    sessionStorage.removeItem('apex_user');
  },
  require() {
    if (!this.token || !this.user) { location.replace('login.html'); return false; }
    return true;
  },
};

// ---------- talk to the backend ----------
async function api(path, { method = 'GET', body, form, raw } = {}) {
  const headers = {};
  if (Auth.token) headers.Authorization = 'Bearer ' + Auth.token;
  let payload;
  if (form) payload = form;
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }

  const res = await fetch('/api' + path, { method, headers, body: payload });

  if (res.status === 401 && Auth.token) { // token expired
    Auth.clear();
    location.replace('login.html');
    throw new Error('Session expired.');
  }
  if (!res.ok) {
    let msg = 'Something went wrong.';
    try { msg = (await res.json()).error || msg; } catch { /* not JSON */ }
    throw new Error(msg);
  }
  if (raw) return res; // used for file downloads
  return res.json();
}

async function downloadFile(path, fallbackName) {
  const res = await api(path, { raw: true });
  const cd = res.headers.get('Content-Disposition') || '';
  const m = cd.match(/filename\*?=(?:UTF-8'')?"?([^";]+)"?/i);
  const name = m ? decodeURIComponent(m[1]) : fallbackName;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// ---------- small utilities ----------
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function fmtDate(s) {
  const d = new Date(s);
  return isNaN(d) ? '' : d.toLocaleString([], { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function toast(message, type = '') {
  let box = document.getElementById('toasts');
  if (!box) { box = document.createElement('div'); box.id = 'toasts'; document.body.appendChild(box); }
  const t = document.createElement('div');
  t.className = 'toast ' + type;
  t.textContent = message;
  box.appendChild(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 320); }, 3200);
}

// ---------- animated background (blobs + floating network of dots) ----------
function initBackground() {
  const bg = document.createElement('div');
  bg.className = 'bg';
  bg.innerHTML = '<div class="blob b1"></div><div class="blob b2"></div><div class="blob b3"></div><canvas id="particles"></canvas>';
  document.body.prepend(bg);

  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const canvas = bg.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  let w, h, dots;
  const mouse = { x: -999, y: -999 };

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = canvas.width = innerWidth * dpr;
    h = canvas.height = innerHeight * dpr;
    canvas.style.width = innerWidth + 'px';
    canvas.style.height = innerHeight + 'px';
    const count = Math.round(Math.min(90, (innerWidth * innerHeight) / 16000));
    dots = Array.from({ length: count }, () => ({
      x: Math.random() * w, y: Math.random() * h,
      vx: (Math.random() - .5) * .35 * dpr, vy: (Math.random() - .5) * .35 * dpr,
      r: (Math.random() * 1.6 + .6) * dpr,
    }));
  }
  addEventListener('resize', resize);
  addEventListener('mousemove', (e) => { const d = Math.min(devicePixelRatio || 1, 2); mouse.x = e.clientX * d; mouse.y = e.clientY * d; });
  resize();

  (function frame() {
    ctx.clearRect(0, 0, w, h);
    const link = 130 * Math.min(devicePixelRatio || 1, 2);
    for (let i = 0; i < dots.length; i++) {
      const a = dots[i];
      a.x += a.vx; a.y += a.vy;
      if (a.x < 0 || a.x > w) a.vx *= -1;
      if (a.y < 0 || a.y > h) a.vy *= -1;
      ctx.beginPath(); ctx.arc(a.x, a.y, a.r, 0, 6.283);
      ctx.fillStyle = 'rgba(180, 200, 255, .55)'; ctx.fill();
      for (let j = i + 1; j < dots.length; j++) {
        const b = dots[j], dx = a.x - b.x, dy = a.y - b.y, d = Math.hypot(dx, dy);
        if (d < link) {
          ctx.strokeStyle = `rgba(120, 220, 255, ${(1 - d / link) * .22})`;
          ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
        }
      }
      const md = Math.hypot(a.x - mouse.x, a.y - mouse.y);
      if (md < link * 1.4) {
        ctx.strokeStyle = `rgba(94, 234, 212, ${(1 - md / (link * 1.4)) * .5})`;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(mouse.x, mouse.y); ctx.stroke();
      }
    }
    requestAnimationFrame(frame);
  })();
}

// ---------- reusable pop-up form (returns an object, or null if cancelled) ----------
function askForm({ title, fields, submitText = 'Save' }) {
  return new Promise((resolve) => {
    const dlg = document.createElement('dialog');
    dlg.innerHTML = `
      <form method="dialog" class="card">
        <h3>${esc(title)}</h3>
        ${fields.map((f) => `
          <div class="field">
            <label>${esc(f.label)}</label>
            <input class="input" name="${esc(f.name)}" type="${f.type || 'text'}" placeholder="${esc(f.placeholder || '')}" autocomplete="off">
          </div>`).join('')}
        <p class="form-error" data-err></p>
        <div class="buttons">
          <button type="button" class="btn ghost" data-cancel>Cancel</button>
          <button type="submit" class="btn">${esc(submitText)}</button>
        </div>
      </form>`;
    document.body.appendChild(dlg);
    const form = dlg.querySelector('form');
    const done = (v) => { dlg.close(); dlg.remove(); resolve(v); };
    dlg.querySelector('[data-cancel]').onclick = () => done(null);
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); done(null); });
    form.onsubmit = (e) => {
      e.preventDefault();
      const values = Object.fromEntries(new FormData(form).entries());
      const missing = fields.find((f) => f.required && !values[f.name]);
      if (missing) { dlg.querySelector('[data-err]').textContent = `${missing.label} is required.`; return; }
      done(values);
    };
    dlg.showModal();
    form.querySelector('input')?.focus();
  });
}

document.addEventListener('DOMContentLoaded', initBackground);
