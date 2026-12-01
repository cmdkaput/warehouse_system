import { icon } from '../icons.js';
import { api } from '../api.js';
import { confirmDialog, esc, modal, money, options, table, toast } from '../ui.js';

const KINDS = [{ id: 'customer', name: 'Покупець' }, { id: 'partner', name: 'Партнер' }, { id: 'internal', name: 'Внутрішній підрозділ' }];

const CONFIG = {
  suppliers: { title: 'Постачальники', one: 'постачальника', sub: 'Облік постачальників товару' },
  counterparties: { title: 'Контрагенти', one: 'контрагента', sub: 'Одержувачі товару: покупці, партнери, філії' },
};

function form(x, kind) {
  return `<div class="form-grid">
    <div class="field full"><label>Назва *</label><input name="name" value="${esc(x.name)}" required></div>
    ${kind === 'counterparties' ? `<div class="field"><label>Тип</label><select name="kind">${options(KINDS, x.kind ?? 'customer')}</select></div>` : ''}
    <div class="field"><label>Код ЄДРПОУ / ІПН</label><input name="edrpou" value="${esc(x.edrpou)}" inputmode="numeric"></div>
    <div class="field"><label>Контактна особа</label><input name="contact_person" value="${esc(x.contact_person)}"></div>
    <div class="field"><label>Телефон</label><input name="phone" value="${esc(x.phone)}"></div>
    <div class="field"><label>E-mail</label><input name="email" type="email" value="${esc(x.email)}"></div>
    <div class="field full"><label>Адреса</label><input name="address" value="${esc(x.address)}"></div>
    <div class="field full"><label>Примітка</label><textarea name="note">${esc(x.note)}</textarea></div>
  </div>`;
}

export async function renderPartners(el, [kind], ctx) {
  const cfg = CONFIG[kind];
  const rows = await api.get(`/${kind}`);
  el.innerHTML = `<div class="page-head"><div><h1>${cfg.title}</h1><div class="sub">${cfg.sub}</div></div>
    ${ctx.allowed('partners.manage') ? `<button class="btn primary" id="add">${icon('plus')}Додати ${cfg.one}</button>` : ''}</div>
    <div class="card">${table([
      { title: 'Назва', render: (x) => `<b>${esc(x.name)}</b>${x.kind ? `<div class="muted">${esc(KINDS.find((k) => k.id === x.kind)?.name)}</div>` : ''}` },
      { title: 'ЄДРПОУ / ІПН', render: (x) => `<span class="mono">${esc(x.edrpou ?? '—')}</span>` },
      { title: 'Контакт', render: (x) => `${esc(x.contact_person ?? '')}<div class="muted">${esc(x.phone ?? '')} ${esc(x.email ?? '')}</div>` },
      { title: 'Адреса', render: (x) => esc(x.address ?? '—') },
      kind === 'suppliers'
        ? { title: 'Товарів', num: true, render: (x) => x.products_count }
        : { title: 'Документів', num: true, render: (x) => x.documents_count },
      { title: 'Оборот', num: true, render: (x) => `<a href="#/documents">${money(x.turnover)}</a>` },
      { title: '', render: (x) => `<div class="actions row-actions">${ctx.allowed('partners.manage') ? `<button class="icon-btn" title="Змінити" data-edit="${x.id}">${icon('edit')}</button>` : ''}${ctx.allowed('partners.delete') ? `<button class="icon-btn danger" title="Видалити" data-del="${x.id}">${icon('trash')}</button>` : ''}</div>` },
    ], rows, { empty: 'Записів ще немає' })}</div>`;

  const reload = () => renderPartners(el, [kind], ctx);
  const open = (x) => modal({
    title: x ? `Редагування: ${x.name}` : `Новий запис: ${cfg.one}`,
    body: form(x ?? {}, kind),
    onSubmit: async (data) => {
      if (x) await api.put(`/${kind}/${x.id}`, data);
      else await api.post(`/${kind}`, data);
      toast('Збережено', 'ok');
      reload();
    },
  });
  el.querySelector('#add')?.addEventListener('click', () => open(null));
  el.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => open(rows.find((r) => r.id === Number(b.dataset.edit)))));
  el.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
    const x = rows.find((r) => r.id === Number(b.dataset.del));
    if (!(await confirmDialog(`Видалити «${x.name}»?`, { okLabel: 'Видалити' }))) return;
    try {
      await api.del(`/${kind}/${x.id}`);
      toast('Видалено', 'ok');
      reload();
    } catch (e) { toast(e.message, 'error'); }
  }));
}
