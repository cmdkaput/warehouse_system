import { icon } from '../icons.js';
import { api } from '../api.js';
import { dateTime, esc, toast } from '../ui.js';

const TYPE_LABELS = { LOW_STOCK: 'Мінімальний запас', OUT_OF_STOCK: 'Товар закінчився' };

export async function renderNotifications(el, _params, ctx) {
  const { items, unread } = await api.get('/notifications');
  ctx.setUnread(unread);
  el.innerHTML = `<div class="page-head"><div><h1>Сповіщення</h1><div class="sub">Автоматичні попередження про мінімальний запас (непрочитаних: ${unread})</div></div>
    ${unread ? '<button class="btn" id="all">Позначити всі прочитаними</button>' : ''}</div>
    <div class="card">${items.length ? items.map((n) => `
      <div class="notice ${n.severity} ${n.is_read ? '' : 'unread'}">
        <div class="notice-ico">${icon(n.severity === 'danger' ? 'stop' : n.severity === 'warning' ? 'alert' : 'info', { size: 18 })}</div>
        <div style="flex:1">
          <div><b>${esc(TYPE_LABELS[n.type] ?? n.type)}</b> ${n.resolved ? '<span class="badge ok">вирішено — запас поповнено</span>' : '<span class="badge warn">активне</span>'}</div>
          <div>${esc(n.message)}</div>
          <div class="time">${dateTime(n.created_at)} ${n.product_id ? `· <a href="#/products/${n.product_id}">картка товару</a>` : ''}
            ${ctx.allowed('documents.create') && !n.resolved && n.product_id ? ' · <a href="#/documents/new/RECEIPT">оформити надходження</a>' : ''}</div>
        </div>
        ${n.is_read ? '' : `<button class="btn small" data-read="${n.id}">Прочитано</button>`}
      </div>`).join('') : '<div class="empty">Сповіщень немає</div>'}</div>`;
  el.querySelector('#all')?.addEventListener('click', async () => {
    await api.post('/notifications/read-all');
    toast('Усі сповіщення прочитано', 'ok');
    renderNotifications(el, [], ctx);
  });
  el.querySelectorAll('[data-read]').forEach((b) => b.addEventListener('click', async () => {
    await api.post(`/notifications/${b.dataset.read}/read`);
    renderNotifications(el, [], ctx);
  }));
}
