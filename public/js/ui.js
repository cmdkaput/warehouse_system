import { icon } from './icons.js';
export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export const money = (n) =>
  Number(n ?? 0).toLocaleString('uk-UA', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ₴';
export const num = (n) => Number(n ?? 0).toLocaleString('uk-UA', { maximumFractionDigits: 3 });
export const date = (iso) => (iso ? iso.slice(0, 10).split('-').reverse().join('.') : '—');
export const dateTime = (s) => (s ? `${date(s)} ${s.slice(11, 16)}` : '—');
export const today = () => new Date().toLocaleDateString('sv-SE');
export const daysAgo = (n) => new Date(Date.now() - n * 86400000).toLocaleDateString('sv-SE');

export const DOC_TYPES = {
  RECEIPT: { label: 'Надходження', doc: 'Прибуткова накладна', icon: 'receipt', verb: 'Оформити надходження' },
  SHIPMENT: { label: 'Відвантаження', doc: 'Видаткова накладна', icon: 'shipment', verb: 'Оформити відвантаження' },
  WRITE_OFF: { label: 'Списання', doc: 'Акт списання', icon: 'writeoff', verb: 'Оформити списання' },
};

export const ROLE_LABELS = { admin: 'Адміністратор', storekeeper: 'Комірник', manager: 'Менеджер' };

export const stockBadge = (qty, min) => {
  if (qty <= 0) return '<span class="badge danger">Немає</span>';
  if (qty < min) return '<span class="badge warn">Нижче мінімуму</span>';
  return '<span class="badge ok">В наявності</span>';
};

export const docBadge = (d) =>
  d.status === 'CANCELLED'
    ? `<span class="badge CANCELLED">${esc(DOC_TYPES[d.type].label)}</span>`
    : `<span class="badge ${d.type}">${esc(DOC_TYPES[d.type].label)}</span>`;

export function toast(message, type = '') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  document.getElementById('toasts').append(el);
  setTimeout(() => el.remove(), type === 'error' ? 6000 : 4000);
}

/** Відкриває модальне вікно з формою. onSubmit(formData) повертає promise; помилки показуються у вікні. */
export function modal({ title, body, submitLabel = 'Зберегти', onSubmit, wide = false }) {
  const back = document.createElement('div');
  back.className = 'modal-back';
  back.innerHTML = `<form class="modal" style="${wide ? 'width:min(980px,100%)' : ''}" novalidate>
    <header><h2>${esc(title)}</h2><button type="button" class="icon-btn" data-close title="Закрити">${icon('x', { size: 18 })}</button></header>
    <div class="body"><div class="form-error"></div>${body}</div>
    ${onSubmit ? `<footer><button type="button" class="btn" data-close>Скасувати</button><button class="btn primary" type="submit">${esc(submitLabel)}</button></footer>` : ''}
  </form>`;
  const close = () => back.remove();
  back.addEventListener('click', (e) => { if (e.target === back || e.target.closest('[data-close]')) close(); });
  const form = back.querySelector('form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = form.querySelector('.form-error');
    err.classList.remove('show');
    const btn = form.querySelector('[type=submit]');
    btn.disabled = true;
    try {
      await onSubmit(Object.fromEntries(new FormData(form)), form);
      close();
    } catch (ex) {
      err.textContent = ex.message;
      err.classList.add('show');
    } finally {
      btn.disabled = false;
    }
  });
  document.body.append(back);
  form.querySelector('input,select,textarea')?.focus();
  return { form, close };
}

export async function confirmDialog(message, { okLabel = 'Підтвердити' } = {}) {
  return new Promise((resolve) => {
    const m = modal({ title: 'Підтвердження', body: `<p>${esc(message)}</p>`, submitLabel: okLabel, onSubmit: async () => resolve(true) });
    m.form.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => resolve(false)));
  });
}

export function table(columns, rows, { empty = 'Немає даних', footer = null, onRowClick = null } = {}) {
  if (!rows.length) return `<div class="table-wrap"><div class="empty">${esc(empty)}</div></div>`;
  const head = columns.map((c) => `<th class="${c.num ? 'num' : ''}">${esc(c.title)}</th>`).join('');
  const body = rows
    .map((r, i) => `<tr ${onRowClick ? `data-row="${i}" style="cursor:pointer"` : ''}>${columns
      .map((c) => `<td class="${c.num ? 'num' : ''} ${c.cls ?? ''}">${c.render ? c.render(r) : esc(r[c.key])}</td>`)
      .join('')}</tr>`)
    .join('');
  const foot = footer ? `<tfoot><tr>${footer.map((f) => `<td class="${f?.num ? 'num' : ''}">${f?.html ?? esc(f ?? '')}</td>`).join('')}</tr></tfoot>` : '';
  return `<div class="table-wrap tall"><table class="data"><thead><tr>${head}</tr></thead><tbody>${body}</tbody>${foot}</table></div>`;
}

export function bindRowClicks(root, rows, handler) {
  root.querySelectorAll('tr[data-row]').forEach((tr) => tr.addEventListener('click', () => handler(rows[Number(tr.dataset.row)])));
}

export function downloadCsv(filename, headers, rows) {
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = '﻿' + [headers.map(q).join(';'), ...rows.map((r) => r.map(q).join(';'))].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function openHtml(html) {
  const w = window.open('', '_blank');
  if (!w) return toast('Браузер заблокував нове вікно — дозвольте спливаючі вікна', 'error');
  w.document.open();
  w.document.write(html);
  w.document.close();
}

export function options(items, selected, { value = 'id', label = 'name', placeholder } = {}) {
  return (placeholder !== undefined ? `<option value="">${esc(placeholder)}</option>` : '') +
    items.map((i) => {
      const v = typeof i === 'object' ? i[value] : i;
      const l = typeof i === 'object' ? i[label] : i;
      return `<option value="${esc(v)}" ${String(v) === String(selected ?? '') ? 'selected' : ''}>${esc(l)}</option>`;
    }).join('');
}
