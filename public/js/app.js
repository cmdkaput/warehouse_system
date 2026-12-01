import { api } from './api.js';
import { esc, ROLE_LABELS, toast } from './ui.js';
import { icon } from './icons.js';
import { renderLogin } from './views/login.js';
import { renderDashboard } from './views/dashboard.js';
import { renderProducts, renderProduct } from './views/products.js';
import { renderDocuments, renderDocument, renderNewDocument } from './views/documents.js';
import { renderPartners } from './views/partners.js';
import { renderReports } from './views/reports.js';
import { renderNotifications } from './views/notifications.js';
import { renderAdmin } from './views/admin.js';

const NAV = [
  { group: 'Облік' },
  { path: '/dashboard', icon: 'dashboard', label: 'Огляд' },
  { path: '/products', icon: 'box', label: 'Товари' },
  { path: '/documents', icon: 'file', label: 'Накладні та акти' },
  { path: '/documents/new/RECEIPT', icon: 'receipt', label: 'Надходження', perm: 'documents.create' },
  { path: '/documents/new/SHIPMENT', icon: 'shipment', label: 'Відвантаження', perm: 'documents.create' },
  { path: '/documents/new/WRITE_OFF', icon: 'writeoff', label: 'Списання', perm: 'documents.create' },
  { group: 'Довідники' },
  { path: '/suppliers', icon: 'truck', label: 'Постачальники' },
  { path: '/counterparties', icon: 'building', label: 'Контрагенти' },
  { group: 'Звіти' },
  { path: '/reports/stock', icon: 'clipboard', label: 'Стан складу на дату', perm: 'reports.stock' },
  { path: '/reports/dynamics', icon: 'chart', label: 'Динаміка руху', perm: 'reports.dynamics' },
  { path: '/reports/valuation', icon: 'coins', label: 'Фінансова оцінка', perm: 'reports.valuation' },
  { group: 'Адміністрування', perm: 'admin.access' },
  { path: '/admin/users', icon: 'users', label: 'Користувачі', perm: 'admin.access' },
  { path: '/admin/permissions', icon: 'shield', label: 'Права доступу', perm: 'admin.access' },
  { path: '/admin/categories', icon: 'tag', label: 'Категорії товарів', perm: 'categories.manage' },
  { path: '/admin/settings', icon: 'settings', label: 'Налаштування', perm: 'admin.access' },
  { path: '/admin/audit', icon: 'history', label: 'Журнал дій', perm: 'admin.access' },
];

const ROUTES = [
  [/^\/dashboard$/, renderDashboard],
  [/^\/products$/, renderProducts],
  [/^\/products\/(\d+)$/, renderProduct],
  [/^\/documents$/, renderDocuments],
  [/^\/documents\/new\/(RECEIPT|SHIPMENT|WRITE_OFF)$/, renderNewDocument, 'documents.create'],
  [/^\/documents\/(\d+)$/, renderDocument],
  [/^\/(suppliers|counterparties)$/, renderPartners],
  [/^\/reports\/stock$/, (el, _m, c) => renderReports(el, ['stock'], c), 'reports.stock'],
  [/^\/reports\/dynamics$/, (el, _m, c) => renderReports(el, ['dynamics'], c), 'reports.dynamics'],
  [/^\/reports\/valuation$/, (el, _m, c) => renderReports(el, ['valuation'], c), 'reports.valuation'],
  [/^\/notifications$/, renderNotifications],
  [/^\/admin\/(users|permissions|settings|audit)$/, renderAdmin, 'admin.access'],
  [/^\/admin\/(categories)$/, renderAdmin, 'categories.manage'],
];

const state = { user: null, permissions: [], unread: 0, stream: null };
const root = document.getElementById('app');

export const ctx = {
  get user() { return state.user; },
  /** Перевірка дозволу з матриці RBAC сервера (GET /api/auth/me → permissions). */
  allowed: (permission) => state.permissions.includes(permission),
  navigate: (path) => { location.hash = '#' + path; },
  setUnread(n) {
    state.unread = n;
    const el = document.querySelector('.bell .count');
    if (el) { el.textContent = n; el.style.display = n ? '' : 'none'; }
  },
};

function currentPath() {
  return location.hash.replace(/^#/, '') || '/dashboard';
}

function renderShell() {
  const u = state.user;
  const nav = NAV.filter((n) => !n.perm || ctx.allowed(n.perm))
    .map((n) => (n.group ? `<div class="nav-group">${esc(n.group)}</div>`
      : `<a href="#${n.path}" data-path="${n.path}" data-label="${esc(n.label)}">${icon(n.icon)}<span>${esc(n.label)}</span></a>`))
    .join('');
  root.innerHTML = `<div class="layout">
    <aside class="sidebar">
      <div class="brand"><div class="logo">${icon('logo', { size: 18 })}</div><div><b>Складський облік</b><small>інформаційна система</small></div></div>
      <nav class="nav">${nav}</nav>
    </aside>
    <div class="main">
      <header class="topbar">
        <div class="crumb" id="crumb"></div>
        <div class="who">
          <button class="icon-btn bell" title="Сповіщення" onclick="location.hash='#/notifications'">${icon('bell', { size: 18 })}<span class="count" style="display:none">0</span></button>
          <div class="user">
            <div class="avatar">${esc(u.full_name.split(' ').map((p) => p[0]).slice(0, 2).join(''))}</div>
            <div>${esc(u.full_name)}<small>${esc(ROLE_LABELS[u.role])}</small></div>
          </div>
          <button class="icon-btn" id="logout" title="Вийти">${icon('logout', { size: 18 })}</button>
        </div>
      </header>
      <main class="content" id="view"></main>
    </div>
  </div>`;
  document.getElementById('logout').onclick = async () => {
    try { await api.post('/auth/logout'); } catch { /* ignore */ }
    api.token = null;
    start();
  };
}

async function route() {
  if (!state.user) return;
  const path = currentPath();
  document.querySelectorAll('.nav a').forEach((a) => {
    const p = a.dataset.path;
    a.classList.toggle('active', path === p || (p !== '/documents' && path.startsWith(p + '/')) || (p === '/documents' && /^\/documents\/\d+$/.test(path)));
  });
  const crumb = document.getElementById('crumb');
  if (crumb) crumb.textContent = document.querySelector('.nav a.active')?.dataset.label ?? '';
  const view = document.getElementById('view');
  for (const [re, fn, perm] of ROUTES) {
    const m = path.match(re);
    if (!m) continue;
    if (perm && !ctx.allowed(perm)) {
      view.innerHTML = `<div class="state-card">${icon('lock', { size: 22 })}<h2>Недостатньо прав</h2><p class="muted">Ваша роль не має доступу до цього розділу.</p><a class="btn" href="#/dashboard">На головну</a></div>`;
      return;
    }
    view.innerHTML = '<div class="empty">Завантаження…</div>';
    try {
      await fn(view, m.slice(1), ctx);
      if (crumb && !crumb.textContent) crumb.textContent = view.querySelector('h1')?.textContent ?? '';
    } catch (e) {
      view.innerHTML = `<div class="state-card">${icon('alert', { size: 22 })}<h2>Помилка</h2><p class="muted">${esc(e.message)}</p></div>`;
    }
    window.scrollTo(0, 0);
    return;
  }
  view.innerHTML = '<div class="state-card"><h2>Сторінку не знайдено</h2><a class="btn" href="#/dashboard">На головну</a></div>';
}

/** Підключення до потоку подій сервера (SSE) — сповіщення про мінімальний запас приходять миттєво. */
function connectStream() {
  state.stream?.close();
  const es = new EventSource(`/api/notifications/stream?token=${encodeURIComponent(api.token)}`);
  es.addEventListener('hello', (e) => ctx.setUnread(JSON.parse(e.data).unread));
  es.addEventListener('notification.created', (e) => {
    const n = JSON.parse(e.data);
    ctx.setUnread(state.unread + 1);
    toast(n.message, n.severity === 'danger' ? 'error' : 'warning');
  });
  state.stream = es;
}

async function start() {
  state.stream?.close();
  state.user = null;
  if (!api.token) return renderLogin(root, onLogin);
  try {
    const { user, permissions } = await api.get('/auth/me');
    state.user = user;
    state.permissions = permissions;
  } catch {
    return renderLogin(root, onLogin);
  }
  renderShell();
  connectStream();
  route();
}

function onLogin() {
  if (!location.hash) location.hash = '#/dashboard';
  start();
}

window.addEventListener('hashchange', route);
window.addEventListener('auth:logout', () => start());
start();
