import { icon } from '../icons.js';
import { api } from '../api.js';
import { confirmDialog, dateTime, esc, modal, options, ROLE_LABELS, table, toast } from '../ui.js';

const TABS = [['users', 'Користувачі'], ['permissions', 'Права доступу'], ['categories', 'Категорії'], ['settings', 'Налаштування'], ['audit', 'Журнал дій']];
const ROLES = Object.entries(ROLE_LABELS).map(([id, name]) => ({ id, name }));
const ROLE_HINT = {
  admin: 'повний доступ, керування користувачами, категоріями та налаштуваннями',
  storekeeper: 'реєстрація товарів, оформлення надходжень, відвантажень і списань, звіт «Стан складу»',
  manager: 'постачальники і контрагенти, усі звіти (динаміка руху, фінансова оцінка)',
};

export async function renderAdmin(el, [tab], ctx) {
  el.innerHTML = `<div class="page-head"><div><h1>Адміністрування</h1><div class="sub">Адмін-частина системи</div></div></div>
    <div class="tabs">${TABS.map(([k, l]) => `<a href="#/admin/${k}" class="${k === tab ? 'active' : ''}">${l}</a>`).join('')}</div><div id="box"></div>`;
  const box = el.querySelector('#box');
  if (tab === 'users') return users(box, ctx);
  if (tab === 'permissions') return permissions(box);
  if (tab === 'categories') return categories(box);
  if (tab === 'settings') return settings(box);
  return audit(box);
}

async function users(box, ctx) {
  const rows = await api.get('/admin/users');
  box.innerHTML = `<div class="card"><div class="toolbar"><div style="flex:1">${Object.entries(ROLE_HINT).map(([r, h]) => `<div><b>${ROLE_LABELS[r]}</b> — <span class="muted">${h}</span></div>`).join('')}</div>
    <button class="btn primary" id="add">${icon('plus')}Новий користувач</button></div>
    ${table([
      { title: 'Логін', render: (u) => `<span class="mono">${esc(u.username)}</span>` },
      { title: 'ПІБ', key: 'full_name' },
      { title: 'Роль', render: (u) => `<span class="badge">${esc(ROLE_LABELS[u.role])}</span>` },
      { title: 'Статус', render: (u) => (u.active ? '<span class="badge ok">активний</span>' : '<span class="badge danger">заблокований</span>') },
      { title: 'Створено', render: (u) => dateTime(u.created_at) },
      { title: '', render: (u) => `<button class="btn small" data-edit="${u.id}">${icon('edit', { size: 14 })}Змінити</button>` },
    ], rows)}</div>`;
  const reload = () => users(box, ctx);
  box.querySelector('#add').addEventListener('click', () => modal({
    title: 'Новий користувач',
    body: `<div class="form-grid">
      <div class="field"><label>Логін *</label><input name="username" required></div>
      <div class="field"><label>Пароль * (мін. 6 символів)</label><input name="password" type="password" required></div>
      <div class="field full"><label>ПІБ *</label><input name="full_name" required></div>
      <div class="field"><label>Роль</label><select name="role">${options(ROLES, 'storekeeper')}</select></div></div>`,
    onSubmit: async (d) => { await api.post('/admin/users', d); toast('Користувача створено', 'ok'); reload(); },
  }));
  box.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => {
    const u = rows.find((r) => r.id === Number(b.dataset.edit));
    modal({
      title: `Користувач ${u.username}`,
      body: `<div class="form-grid">
        <div class="field full"><label>ПІБ</label><input name="full_name" value="${esc(u.full_name)}"></div>
        <div class="field"><label>Роль</label><select name="role">${options(ROLES, u.role)}</select></div>
        <div class="field"><label>Новий пароль</label><input name="password" type="password" placeholder="без змін"></div>
        <label class="check full"><input type="checkbox" name="active" ${u.active ? 'checked' : ''}> обліковий запис активний</label></div>`,
      onSubmit: async (d) => {
        await api.put(`/admin/users/${u.id}`, { ...d, active: d.active === 'on' });
        toast('Збережено', 'ok');
        reload();
      },
    });
  }));
}

async function settings(box) {
  const [s, strategies] = await Promise.all([api.get('/admin/settings'), api.get('/reports/valuation/strategies')]);
  box.innerHTML = `<form class="card" id="f" style="max-width:760px"><div class="form-error"></div><div class="form-grid">
    <div class="field full"><label>Назва підприємства (у друкованих документах)</label><input name="company_name" value="${esc(s.company_name)}"></div>
    <div class="field"><label>Код ЄДРПОУ підприємства</label><input name="company_edrpou" value="${esc(s.company_edrpou)}"></div>
    <div class="field"><label>Метод фінансової оцінки за замовчуванням</label><select name="default_valuation">${options(strategies, s.default_valuation, { value: 'code', label: 'title' })}</select></div>
    <div class="field full"><label>Склад (адреса)</label><input name="warehouse_name" value="${esc(s.warehouse_name)}"></div>
    <label class="check full"><input type="checkbox" name="low_stock_alerts" ${s.low_stock_alerts === '1' ? 'checked' : ''}> Автоматичні сповіщення про мінімальний запас</label>
    </div><div class="actions mt"><button class="btn primary">Зберегти налаштування</button></div></form>`;
  const form = box.querySelector('#f');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(form));
    try {
      await api.put('/admin/settings', { ...d, low_stock_alerts: d.low_stock_alerts === 'on' ? '1' : '0' });
      toast('Налаштування збережено', 'ok');
    } catch (ex) {
      form.querySelector('.form-error').textContent = ex.message;
      form.querySelector('.form-error').classList.add('show');
    }
  });
}

async function audit(box) {
  const rows = await api.get('/admin/audit', { limit: 300 });
  const ACTIONS = {
    'document.posted': 'Проведення документа', 'document.cancelled': 'Скасування документа',
    'entity.changed': 'Зміна довідника', 'user.logged_in': 'Вхід',
  };
  box.innerHTML = `<div class="card">${table([
    { title: 'Час', render: (a) => dateTime(a.created_at) },
    { title: 'Користувач', render: (a) => esc(a.user_name ?? '—') },
    { title: 'Подія', render: (a) => `<span class="badge">${esc(ACTIONS[a.action] ?? a.action)}</span>` },
    { title: 'Деталі', key: 'details' },
  ], rows)}</div>`;
}

/** Матриця прав доступу — та сама, якою користується сервер (src/security/permissions.js). */
async function permissions(box) {
  const { roles, permissions: rows } = await api.get('/admin/permissions');
  const codes = Object.keys(roles);
  box.innerHTML = `<div class="card"><p class="muted">Права перевіряються на сервері для кожного REST-запиту; інтерфейс лише ховає недоступні дії.</p>
    ${table([
      { title: 'Дозвіл', render: (p) => `${esc(p.label)}<div class="muted mono">${esc(p.code)}</div>` },
      ...codes.map((r) => ({
        title: ROLE_LABELS[r],
        render: (p) => (p.roles.includes(r) ? `<span class="perm yes">${icon('check')}</span>` : `<span class="perm no">${icon('minus')}</span>`),
      })),
    ], rows).replace('table-wrap tall', 'table-wrap')}</div>`;
}

/** Довідник категорій товарів; системну «Інше» не можна змінити чи видалити. */
async function categories(box) {
  const rows = await api.get('/categories');
  const reload = () => categories(box);
  box.innerHTML = `<div class="card"><div class="toolbar"><div style="flex:1" class="muted">Під час реєстрації товару категорію обирають зі списку. Якщо жодна не підходить — «Інше». Товари видаленої категорії переходять в «Інше».</div>
    <button class="btn primary" id="add">${icon('plus')}Нова категорія</button></div>
    ${table([
      { title: 'Категорія', render: (c) => `<b>${esc(c.name)}</b>${c.is_system ? ' <span class="badge">системна</span>' : ''}` },
      { title: 'Товарів', num: true, render: (c) => c.products_count },
      { title: '', render: (c) => (c.is_system ? '' : `<div class="actions row-actions"><button class="icon-btn" title="Перейменувати" data-edit="${c.id}">${icon('edit')}</button><button class="icon-btn danger" title="Видалити" data-del="${c.id}">${icon('trash')}</button></div>`) },
    ], rows)}</div>`;
  const form = (c) => modal({
    title: c ? `Категорія «${c.name}»` : 'Нова категорія',
    body: `<div class="form-grid"><div class="field full"><label>Назва *</label><input name="name" required maxlength="60" value="${esc(c?.name ?? '')}"></div></div>`,
    onSubmit: async (d) => {
      if (c) await api.put(`/admin/categories/${c.id}`, d);
      else await api.post('/admin/categories', d);
      toast('Збережено', 'ok');
      reload();
    },
  });
  box.querySelector('#add').addEventListener('click', () => form(null));
  box.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => form(rows.find((r) => r.id === Number(b.dataset.edit)))));
  box.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    const c = rows.find((r) => r.id === Number(b.dataset.del));
    if (!(await confirmDialog(`Видалити категорію «${c.name}»? Її товари (${c.products_count}) перейдуть до «Інше».`, { okLabel: 'Видалити' }))) return;
    try {
      const r = await api.del(`/admin/categories/${c.id}`);
      toast(`Категорію видалено, перенесено товарів: ${r?.moved ?? 0}`, 'ok');
      reload();
    } catch (e) { toast(e.message, 'error'); }
  }));
}
