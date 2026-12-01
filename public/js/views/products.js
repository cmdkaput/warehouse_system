import { icon } from '../icons.js';
import { api } from '../api.js';
import { lineChart } from '../charts.js';
import {
  bindRowClicks, confirmDialog, date, DOC_TYPES, downloadCsv, esc, modal, money, num, options, stockBadge, table, toast,
} from '../ui.js';

const UNITS = ['шт', 'уп', 'набір', 'пара', 'кг', 'м', 'л', 'мішок', 'відро', 'каністра'];

function productForm(p, suppliers, categories, isNew) {
  return `<div class="form-grid">
    <div class="field"><label>Артикул *</label><input name="sku" value="${esc(p.sku)}" required placeholder="напр. DRL-1050"></div>
    <div class="field"><label>Категорія *</label><select name="category" required>
      <option value="" disabled ${p.category ? '' : 'selected'}>— оберіть категорію —</option>
      <optgroup label="Категорії довідника">${categories.filter((c) => !c.is_system).map((c) => `<option value="${esc(c.name)}" ${c.name === p.category ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</optgroup>
      ${categories.filter((c) => c.is_system).map((c) => `<option value="${esc(c.name)}" ${c.name === p.category ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
    </select><div class="muted" style="font-size:12px">немає потрібної — оберіть «Інше»</div></div>
    <div class="field full"><label>Назва *</label><input name="name" value="${esc(p.name)}" required></div>
    <div class="field"><label>Постачальник *</label><select name="supplier_id" required>${options(suppliers, p.supplier_id, { placeholder: '— оберіть —' })}</select></div>
    <div class="field"><label>Одиниця виміру</label><select name="unit">${options(UNITS, p.unit ?? 'шт')}</select></div>
    <div class="field"><label>Закупівельна ціна, грн</label><input name="purchase_price" type="number" step="0.01" min="0" value="${p.purchase_price ?? ''}"></div>
    <div class="field"><label>Ціна продажу, грн</label><input name="sale_price" type="number" step="0.01" min="0" value="${p.sale_price ?? ''}"></div>
    <div class="field"><label>Мінімальний запас</label><input name="min_stock" type="number" step="0.001" min="0" value="${p.min_stock ?? 0}"></div>
    ${isNew
      ? '<div class="field"><label>Початковий залишок</label><input name="initial_quantity" type="number" step="0.001" min="0" value="0"><div class="muted" style="font-size:12px">буде оформлено прибуткову накладну</div></div>'
      : `<div class="field"><label>Поточний залишок</label><input disabled value="${num(p.quantity)} ${esc(p.unit)}"><div class="muted" style="font-size:12px">змінюється лише документами руху</div></div>`}
    <div class="field full"><label>Опис</label><textarea name="description">${esc(p.description ?? '')}</textarea></div>
  </div>`;
}

export async function openProductForm(product, onSaved) {
  const [suppliers, categories] = await Promise.all([api.get('/suppliers'), api.get('/categories')]);
  const isNew = !product;
  modal({
    title: isNew ? 'Реєстрація товару' : `Редагування: ${product.name}`,
    body: productForm(product ?? {}, suppliers, categories, isNew),
    onSubmit: async (data) => {
      const saved = isNew ? await api.post('/products', data) : await api.put(`/products/${product.id}`, data);
      toast(isNew ? `Товар «${saved.name}» зареєстровано` : 'Зміни збережено', 'ok');
      onSaved(saved);
    },
  });
}

export async function renderProducts(el, _params, ctx) {
  const [suppliers, categories] = await Promise.all([api.get('/suppliers'), api.get('/products/categories')]);
  const f = { q: '', category: '', supplierId: '', lowStock: '', includeInactive: '' };

  el.innerHTML = `<div class="page-head"><div><h1>Товари</h1><div class="sub">Реєстр товарів і контроль залишків</div></div>
    <div class="actions"><button class="btn" id="csv">${icon('download')}CSV</button>${ctx.allowed('products.create') ? `<button class="btn primary" id="add">${icon('plus')}Зареєструвати товар</button>` : ''}</div></div>
    <div class="card">
      <div class="toolbar">
        <div class="field" style="flex:1;min-width:220px"><label>Пошук</label><input id="q" placeholder="Назва або артикул"></div>
        <div class="field"><label>Категорія</label><select id="category">${options(categories, '', { placeholder: 'Усі' })}</select></div>
        <div class="field"><label>Постачальник</label><select id="supplierId">${options(suppliers, '', { placeholder: 'Усі' })}</select></div>
        <label class="check"><input type="checkbox" id="lowStock"> лише нижче мінімуму</label>
        <label class="check"><input type="checkbox" id="includeInactive"> з виведеними</label>
      </div>
      <div id="list"></div>
    </div>`;

  let rows = [];
  const load = async () => {
    rows = await api.get('/products', f);
    const list = el.querySelector('#list');
    list.innerHTML = table([
      { title: 'Артикул', render: (p) => `<span class="mono">${esc(p.sku)}</span>` },
      { title: 'Найменування', render: (p) => `<b>${esc(p.name)}</b>${p.active ? '' : ' <span class="badge">виведено</span>'}<div class="muted">${esc(p.category)}</div>` },
      { title: 'Постачальник', render: (p) => esc(p.supplier_name ?? '—') },
      { title: 'Залишок', num: true, render: (p) => `<b>${num(p.quantity)}</b> ${esc(p.unit)}` },
      { title: 'Мін.', num: true, render: (p) => num(p.min_stock) },
      { title: 'Закуп. ціна', num: true, render: (p) => money(p.purchase_price) },
      { title: 'Ціна продажу', num: true, render: (p) => money(p.sale_price) },
      { title: 'Вартість залишку', num: true, render: (p) => money(p.quantity * p.purchase_price) },
      { title: 'Статус', render: (p) => stockBadge(p.quantity, p.min_stock) },
    ], rows, {
      empty: 'Товарів не знайдено',
      onRowClick: true,
      footer: ['', `Позицій: ${rows.length}`, '', '', '', '', '', { num: true, html: money(rows.reduce((s, p) => s + p.quantity * p.purchase_price, 0)) }, ''],
    });
    bindRowClicks(list, rows, (p) => ctx.navigate(`/products/${p.id}`));
  };

  let timer;
  el.querySelector('#q').addEventListener('input', (e) => { clearTimeout(timer); timer = setTimeout(() => { f.q = e.target.value; load(); }, 250); });
  for (const id of ['category', 'supplierId']) el.querySelector('#' + id).addEventListener('change', (e) => { f[id] = e.target.value; load(); });
  for (const id of ['lowStock', 'includeInactive']) el.querySelector('#' + id).addEventListener('change', (e) => { f[id] = e.target.checked ? '1' : ''; load(); });
  el.querySelector('#add')?.addEventListener('click', () => openProductForm(null, (p) => ctx.navigate(`/products/${p.id}`)));
  el.querySelector('#csv').addEventListener('click', () => downloadCsv('tovary.csv',
    ['Артикул', 'Назва', 'Категорія', 'Постачальник', 'Од.', 'Залишок', 'Мін. запас', 'Закуп. ціна', 'Ціна продажу'],
    rows.map((p) => [p.sku, p.name, p.category, p.supplier_name, p.unit, p.quantity, p.min_stock, p.purchase_price, p.sale_price])));
  await load();
}

export async function renderProduct(el, [id], ctx) {
  const [p, history] = await Promise.all([api.get(`/products/${id}`), api.get(`/products/${id}/movements`)]);
  const chronological = history.filter((m) => !m.cancelled).slice().reverse();
  const points = chronological.map((m) => ({ label: date(m.movement_date).slice(0, 5), value: m.balance_after }));

  el.innerHTML = `<div class="page-head">
    <div><a href="#/products" class="back">${icon('arrowLeft', { size: 14 })}Товари</a><h1>${esc(p.name)}</h1><div class="sub mono">${esc(p.sku)} · ${esc(p.category)}</div></div>
    <div class="actions">
      ${ctx.allowed('products.edit') ? `<button class="btn" id="edit">${icon('edit')}Редагувати</button>` : ''}
      ${ctx.allowed('products.delete') && p.active ? '<button class="btn danger" id="del">Вивести з обліку</button>' : ''}
    </div></div>
    <div class="grid k4">
      <div class="card stat ${p.quantity <= 0 ? 'danger' : p.quantity < p.min_stock ? 'warn' : ''}"><div class="label">Залишок на складі</div><div class="value">${num(p.quantity)} ${esc(p.unit)}</div><div class="hint">${stockBadge(p.quantity, p.min_stock)}</div></div>
      <div class="card stat"><div class="label">Мінімальний запас</div><div class="value">${num(p.min_stock)} ${esc(p.unit)}</div><div class="hint">при падінні нижче — автоматичне сповіщення</div></div>
      <div class="card stat"><div class="label">Ціни (закупівля / продаж)</div><div class="value" style="font-size:18px">${money(p.purchase_price)} / ${money(p.sale_price)}</div><div class="hint">націнка ${p.purchase_price ? Math.round((p.sale_price / p.purchase_price - 1) * 100) : 0}%</div></div>
      <div class="card stat"><div class="label">Постачальник</div><div class="value" style="font-size:16px">${esc(p.supplier_name ?? '—')}</div><div class="hint">${p.active ? 'в обліку' : 'виведено з обліку'}</div></div>
    </div>
    ${p.description ? `<div class="card mt">${esc(p.description)}</div>` : ''}
    <div class="card mt"><h2>Динаміка залишку</h2>${lineChart(points)}</div>
    <div class="card mt"><h2>Історія руху товару</h2>
      ${table([
        { title: 'Дата', render: (m) => date(m.movement_date) },
        { title: 'Документ', render: (m) => `<a href="#/documents/${m.document_id}">${esc(m.document_number)}</a>` },
        { title: 'Операція', render: (m) => (m.cancelled ? `<span class="badge CANCELLED">${DOC_TYPES[m.type].label}</span>` : `<span class="badge ${m.type}">${DOC_TYPES[m.type].label}</span>`) },
        { title: 'Кількість', num: true, render: (m) => `<span class="${m.direction > 0 ? 'qty-in' : 'qty-out'}">${m.direction > 0 ? '+' : '−'}${num(m.quantity)}</span>` },
        { title: 'Ціна', num: true, render: (m) => money(m.price) },
        { title: 'Сума', num: true, render: (m) => money(m.quantity * m.price) },
        { title: 'Залишок після', num: true, render: (m) => (m.cancelled ? '<span class="muted">скасовано</span>' : num(m.balance_after)) },
      ], history, { empty: 'Руху ще не було' })}
    </div>`;

  el.querySelector('#edit')?.addEventListener('click', () => openProductForm(p, () => renderProduct(el, [id], ctx)));
  el.querySelector('#del')?.addEventListener('click', async () => {
    if (!(await confirmDialog(`Вивести товар «${p.name}» з обліку? Історія руху збережеться.`))) return;
    try {
      await api.del(`/products/${p.id}`);
      toast('Товар виведено з обліку', 'ok');
      ctx.navigate('/products');
    } catch (e) { toast(e.message, 'error'); }
  });
}
