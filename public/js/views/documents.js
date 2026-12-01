import { icon } from '../icons.js';
import { api } from '../api.js';
import {
  bindRowClicks, confirmDialog, date, dateTime, daysAgo, docBadge, DOC_TYPES, downloadCsv, esc, money, num, openHtml, options, table, toast, today,
} from '../ui.js';

const TYPE_TABS = [['', 'Усі'], ['RECEIPT', 'Прибуткові накладні'], ['SHIPMENT', 'Видаткові накладні'], ['WRITE_OFF', 'Акти списання']];

export async function renderDocuments(el, _params, ctx) {
  const f = { type: '', status: '', from: daysAgo(90), to: today(), q: '' };
  el.innerHTML = `<div class="page-head"><div><h1>Накладні та акти</h1><div class="sub">Журнал документів руху товарів</div></div>
    <div class="actions"><button class="btn" id="csv">${icon('download')}CSV</button>
    ${ctx.allowed('documents.create') ? Object.entries(DOC_TYPES).map(([t, d]) => `<a class="btn ${t === 'RECEIPT' ? 'primary' : ''}" href="#/documents/new/${t}">${icon(d.icon)}${d.label}</a>`).join('') : ''}</div></div>
    <div class="card">
      <div class="tabs">${TYPE_TABS.map(([t, l]) => `<a href="javascript:void 0" data-type="${t}" class="${t === '' ? 'active' : ''}">${l}</a>`).join('')}</div>
      <div class="toolbar">
        <div class="field" style="flex:1;min-width:200px"><label>Пошук</label><input id="q" placeholder="Номер, контрагент, причина"></div>
        <div class="field"><label>З</label><input type="date" id="from" value="${f.from}"></div>
        <div class="field"><label>По</label><input type="date" id="to" value="${f.to}"></div>
        <div class="field"><label>Статус</label><select id="status"><option value="">Усі</option><option value="POSTED">Проведені</option><option value="CANCELLED">Скасовані</option></select></div>
      </div>
      <div id="list"></div>
    </div>`;

  let rows = [];
  const load = async () => {
    rows = await api.get('/documents', f);
    const list = el.querySelector('#list');
    const posted = rows.filter((r) => r.status === 'POSTED');
    list.innerHTML = table([
      { title: 'Номер', render: (d) => `<b class="mono">${esc(d.number)}</b>` },
      { title: 'Дата', render: (d) => date(d.doc_date) },
      { title: 'Тип', render: docBadge },
      { title: 'Контрагент / причина', render: (d) => esc(d.supplier_name ?? d.counterparty_name ?? d.reason ?? '—') },
      { title: 'Рядків', num: true, render: (d) => d.lines_count },
      { title: 'Сума', num: true, render: (d) => (d.status === 'CANCELLED' ? `<s class="muted">${money(d.total)}</s>` : money(d.total)) },
      { title: 'Автор', render: (d) => `<span class="muted">${esc(d.author_name ?? '')}</span>` },
    ], rows, {
      empty: 'Документів за обраними умовами немає',
      onRowClick: true,
      footer: ['', '', '', `Документів: ${rows.length} (проведено ${posted.length})`, '', { num: true, html: money(posted.reduce((s, r) => s + r.total, 0)) }, ''],
    });
    bindRowClicks(list, rows, (d) => ctx.navigate(`/documents/${d.id}`));
  };

  el.querySelectorAll('.tabs a').forEach((a) => a.addEventListener('click', () => {
    el.querySelectorAll('.tabs a').forEach((x) => x.classList.toggle('active', x === a));
    f.type = a.dataset.type;
    load();
  }));
  let timer;
  el.querySelector('#q').addEventListener('input', (e) => { clearTimeout(timer); timer = setTimeout(() => { f.q = e.target.value; load(); }, 250); });
  for (const id of ['from', 'to', 'status']) el.querySelector('#' + id).addEventListener('change', (e) => { f[id] = e.target.value; load(); });
  el.querySelector('#csv').addEventListener('click', () => downloadCsv('dokumenty.csv',
    ['Номер', 'Дата', 'Тип', 'Статус', 'Постачальник', 'Контрагент', 'Причина', 'Сума'],
    rows.map((d) => [d.number, d.doc_date, DOC_TYPES[d.type].doc, d.status === 'POSTED' ? 'Проведено' : 'Скасовано', d.supplier_name, d.counterparty_name, d.reason, d.total])));
  await load();
}

export async function renderDocument(el, [id], ctx) {
  const d = await api.get(`/documents/${id}`);
  const t = DOC_TYPES[d.type];
  const party = d.type === 'RECEIPT' ? ['Постачальник', d.supplier_name] : d.type === 'SHIPMENT' ? ['Одержувач', d.counterparty_name] : ['Причина списання', d.reason];
  el.innerHTML = `<div class="page-head">
    <div><a href="#/documents" class="back">${icon('arrowLeft', { size: 14 })}Документи</a><h1>${esc(t.doc)} № ${esc(d.number)}</h1>
      <div class="sub">від ${date(d.doc_date)} · ${docBadge(d)} ${d.status === 'CANCELLED' ? '<span class="badge danger">Скасовано</span>' : '<span class="badge ok">Проведено</span>'}</div></div>
    <div class="actions">
      <button class="btn primary" id="print">${icon('printer')}Друкована форма</button>
      ${ctx.allowed('documents.cancel') && d.status === 'POSTED' ? '<button class="btn danger" id="cancel">Скасувати документ</button>' : ''}
    </div></div>
    <div class="grid k3">
      <div class="card stat"><div class="label">${esc(party[0])}</div><div class="value" style="font-size:16px">${esc(party[1] ?? '—')}</div></div>
      <div class="card stat"><div class="label">Сума документа</div><div class="value">${money(d.total)}</div><div class="hint">${d.lines.length} рядк(ів)</div></div>
      <div class="card stat"><div class="label">Створив</div><div class="value" style="font-size:16px">${esc(d.author_name ?? '—')}</div>
        <div class="hint">${dateTime(d.created_at)}${d.cancelled_at ? ` · скасовано ${dateTime(d.cancelled_at)}` : ''}</div></div>
    </div>
    ${d.note ? `<div class="card mt"><b>Примітка:</b> ${esc(d.note)}</div>` : ''}
    <div class="card mt"><h2>Склад документа</h2>
      ${table([
        { title: '№', render: (_l) => '' },
        { title: 'Артикул', render: (l) => `<span class="mono">${esc(l.sku)}</span>` },
        { title: 'Товар', render: (l) => `<a href="#/products/${l.product_id}">${esc(l.product_name)}</a>` },
        { title: 'Кількість', num: true, render: (l) => `${num(l.quantity)} ${esc(l.unit)}` },
        { title: 'Ціна', num: true, render: (l) => money(l.price) },
        { title: 'Сума', num: true, render: (l) => money(l.quantity * l.price) },
        { title: 'Залишок після', num: true, render: (l) => num(l.balance_after) },
      ], d.lines, { footer: ['', '', 'Разом', '', '', { num: true, html: `<b>${money(d.total)}</b>` }, ''] })}
    </div>`;
  el.querySelectorAll('tbody tr').forEach((tr, i) => { tr.firstElementChild.textContent = i + 1; });

  el.querySelector('#print').addEventListener('click', async () => openHtml(await api.text(`/documents/${id}/print`)));
  el.querySelector('#cancel')?.addEventListener('click', async () => {
    if (!(await confirmDialog(`Скасувати ${d.number}? Залишки товарів буде повернено до стану до проведення.`, { okLabel: 'Скасувати документ' }))) return;
    try {
      await api.post(`/documents/${id}/cancel`);
      toast(`Документ ${d.number} скасовано, залишки відновлено`, 'ok');
      renderDocument(el, [id], ctx);
    } catch (e) { toast(e.message, 'error'); }
  });
}

/** Форма нового документа (надходження / відвантаження / списання) з редактором рядків. */
export async function renderNewDocument(el, [type], ctx) {
  if (!ctx.allowed('documents.create')) {
    el.innerHTML = '<div class="card">Недостатньо прав для оформлення документів.</div>';
    return;
  }
  const t = DOC_TYPES[type];
  const [products, suppliers, counterparties] = await Promise.all([
    api.get('/products'), api.get('/suppliers'), api.get('/counterparties'),
  ]);
  const byId = new Map(products.map((p) => [p.id, p]));
  const outgoing = type !== 'RECEIPT';
  const priceKey = type === 'RECEIPT' ? 'purchase_price' : type === 'SHIPMENT' ? 'sale_price' : 'purchase_price';

  const partyField = type === 'RECEIPT'
    ? `<div class="field"><label>Постачальник *</label><select name="supplierId" required>${options(suppliers, '', { placeholder: '— оберіть постачальника —' })}</select></div>`
    : type === 'SHIPMENT'
      ? `<div class="field"><label>Одержувач (контрагент) *</label><select name="counterpartyId" required>${options(counterparties, '', { placeholder: '— оберіть контрагента —' })}</select></div>`
      : `<div class="field"><label>Причина списання *</label><input name="reason" required placeholder="напр. Пошкодження під час транспортування" list="reasons">
         <datalist id="reasons"><option value="Пошкодження упаковки під час розвантаження"><option value="Брак виробника"><option value="Нестача за результатами інвентаризації"><option value="Псування товару"></datalist></div>`;

  el.innerHTML = `<div class="page-head"><div><a href="#/documents" class="back">${icon('arrowLeft', { size: 14 })}Документи</a><h1>${esc(t.doc)}</h1>
    <div class="sub">${type === 'RECEIPT' ? 'Оприбуткування товару від постачальника' : type === 'SHIPMENT' ? 'Відвантаження товару контрагенту — контроль залишків' : 'Списання пошкодженого / втраченого товару за собівартістю'}</div></div></div>
    <form class="card" id="docform" novalidate>
      <div class="form-error"></div>
      <div class="form-grid">
        <div class="field"><label>Дата документа</label><input type="date" name="date" value="${today()}" max="${today()}"></div>
        ${partyField}
        <div class="field full"><label>Примітка</label><input name="note" placeholder="необов'язково"></div>
      </div>
      <h2 class="mt">Товари</h2>
      <div class="table-wrap"><table class="data lines"><thead><tr><th style="width:40%">Товар</th><th class="num">Кількість</th><th class="num">${type === 'WRITE_OFF' ? 'Собівартість' : 'Ціна, грн'}</th><th class="num">Сума</th><th></th></tr></thead><tbody></tbody></table></div>
      <button type="button" class="btn mt" id="addline">${icon('plus')}Додати рядок</button>
      <div class="total-row"><span class="muted">Разом:</span><b id="total">0,00 ₴</b></div>
      <div class="actions mt" style="justify-content:flex-end"><a class="btn" href="#/documents">Скасувати</a><button class="btn primary" type="submit">Провести документ</button></div>
    </form>`;

  const tbody = el.querySelector('tbody');
  const form = el.querySelector('#docform');
  const recalc = () => {
    let total = 0;
    tbody.querySelectorAll('tr').forEach((tr) => {
      const p = byId.get(Number(tr.querySelector('select').value));
      const q = Number(tr.querySelector('[name=q]').value) || 0;
      const price = Number(tr.querySelector('[name=price]').value) || 0;
      const sum = q * price;
      total += sum;
      tr.querySelector('.sum').textContent = money(sum);
      const hint = tr.querySelector('.stock-hint');
      if (p) {
        const short = outgoing && q > p.quantity;
        hint.innerHTML = `на складі: <b style="color:${short ? 'var(--danger)' : 'inherit'}">${num(p.quantity)} ${esc(p.unit)}</b>${p.quantity < p.min_stock ? ' · <span style="color:var(--warn)">нижче мінімуму</span>' : ''}`;
      } else hint.textContent = '';
    });
    el.querySelector('#total').textContent = money(total);
  };
  const addLine = () => {
    const tr = document.createElement('tr');
    const list = outgoing ? products.filter((p) => p.quantity > 0) : products;
    tr.innerHTML = `<td><select>${options(list.map((p) => ({ id: p.id, name: `${p.sku} — ${p.name}` })), '', { placeholder: '— оберіть товар —' })}</select><div class="stock-hint"></div></td>
      <td><input name="q" type="number" min="0" step="0.001" style="text-align:right"></td>
      <td><input name="price" type="number" min="0" step="0.01" style="text-align:right" ${type === 'WRITE_OFF' ? 'readonly' : ''}></td>
      <td class="num sum">0,00 ₴</td><td><button type="button" class="icon-btn" title="Видалити рядок">${icon('x')}</button></td>`;
    tr.querySelector('select').addEventListener('change', (e) => {
      const p = byId.get(Number(e.target.value));
      if (p) tr.querySelector('[name=price]').value = p[priceKey];
      if (p && !tr.querySelector('[name=q]').value) tr.querySelector('[name=q]').value = 1;
      recalc();
    });
    tr.querySelectorAll('input').forEach((i) => i.addEventListener('input', recalc));
    tr.querySelector('button').addEventListener('click', () => { tr.remove(); recalc(); });
    tbody.append(tr);
  };
  el.querySelector('#addline').addEventListener('click', addLine);
  addLine();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = form.querySelector('.form-error');
    err.classList.remove('show');
    const data = Object.fromEntries(new FormData(form));
    const lines = [...tbody.querySelectorAll('tr')]
      .map((tr) => ({ productId: Number(tr.querySelector('select').value), quantity: tr.querySelector('[name=q]').value, price: tr.querySelector('[name=price]').value }))
      .filter((l) => l.productId);
    try {
      const doc = await api.post('/documents', { type, ...data, lines });
      toast(`${t.doc} ${doc.number} проведено`, 'ok');
      ctx.navigate(`/documents/${doc.id}`);
    } catch (ex) {
      err.textContent = ex.message;
      err.classList.add('show');
      err.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  });
}
