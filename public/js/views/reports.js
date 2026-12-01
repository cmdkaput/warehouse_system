import { icon } from '../icons.js';
import { api } from '../api.js';
import { barChart, COLORS, hbars } from '../charts.js';
import { date, daysAgo, downloadCsv, esc, money, num, options, stockBadge, table, today } from '../ui.js';

const TABS = [['stock', 'Стан складу на дату'], ['dynamics', 'Динаміка руху товарів'], ['valuation', 'Фінансова оцінка залишків']];

export async function renderReports(el, [kind], ctx) {
  el.innerHTML = `<div class="page-head"><div><h1>Звіти</h1><div class="sub">Аналітика складу</div></div></div>
    <div class="tabs">${TABS.filter(([k]) => ctx.allowed('reports.' + k)).map(([k, l]) => `<a href="#/reports/${k}" class="${k === kind ? 'active' : ''}">${l}</a>`).join('')}</div>
    <div id="report"></div>`;
  const box = el.querySelector('#report');
  const categories = await api.get('/products/categories');
  if (kind === 'stock') return stockReport(box, categories);
  if (kind === 'dynamics') return dynamicsReport(box, categories);
  return valuationReport(box, categories, ctx);
}

/* ---------------- Стан складу на дату ---------------- */
async function stockReport(box, categories) {
  const suppliers = await api.get('/suppliers');
  const f = { date: today(), category: '', supplierId: '', hideZero: '' };
  box.innerHTML = `<div class="card"><div class="toolbar">
      <div class="field"><label>Дата</label><input type="date" id="date" value="${f.date}" max="${today()}"></div>
      <div class="field"><label>Категорія</label><select id="category">${options(categories, '', { placeholder: 'Усі' })}</select></div>
      <div class="field"><label>Постачальник</label><select id="supplierId">${options(suppliers, '', { placeholder: 'Усі' })}</select></div>
      <label class="check"><input type="checkbox" id="hideZero"> приховати нульові</label>
      <div style="flex:1"></div><button class="btn" id="csv">${icon('download')}CSV</button><button class="btn" onclick="window.print()">${icon('printer')}Друк</button>
    </div><div id="out"></div></div>`;
  let data;
  const load = async () => {
    data = await api.get('/reports/stock', f);
    const s = data.summary;
    box.querySelector('#out').innerHTML = `
      <div class="grid k4" style="margin-bottom:14px">
        <div class="card stat"><div class="label">Позицій у звіті</div><div class="value">${s.positions}</div><div class="hint">в наявності: ${s.inStock}</div></div>
        <div class="card stat warn"><div class="label">Нижче мінімуму</div><div class="value">${s.low}</div></div>
        <div class="card stat danger"><div class="label">Відсутні</div><div class="value">${s.out}</div></div>
        <div class="card stat"><div class="label">Вартість (закупівельна)</div><div class="value">${money(s.purchaseValue)}</div></div>
      </div>
      <h2>Залишки товарів станом на ${date(data.date)}</h2>
      ${table([
        { title: 'Артикул', render: (r) => `<span class="mono">${esc(r.sku)}</span>` },
        { title: 'Найменування', render: (r) => `<a href="#/products/${r.id}">${esc(r.name)}</a>` },
        { title: 'Категорія', key: 'category' },
        { title: 'Надійшло', num: true, render: (r) => `<span class="qty-in">${num(r.received_total)}</span>` },
        { title: 'Вибуло', num: true, render: (r) => `<span class="qty-out">${num(r.issued_total)}</span>` },
        { title: 'Залишок', num: true, render: (r) => `<b>${num(r.quantity_at_date)}</b> ${esc(r.unit)}` },
        { title: 'Мін.', num: true, render: (r) => num(r.min_stock) },
        { title: 'Вартість', num: true, render: (r) => money(r.quantity_at_date * r.purchase_price) },
        { title: 'Статус', render: (r) => stockBadge(r.quantity_at_date, r.min_stock) },
        { title: 'Останній рух', render: (r) => date(r.last_movement) },
      ], data.rows, { footer: ['', 'Разом', '', '', '', '', '', { num: true, html: money(s.purchaseValue) }, '', ''] })}`;
  };
  for (const id of ['date', 'category', 'supplierId']) box.querySelector('#' + id).addEventListener('change', (e) => { f[id] = e.target.value; load(); });
  box.querySelector('#hideZero').addEventListener('change', (e) => { f.hideZero = e.target.checked ? '1' : ''; load(); });
  box.querySelector('#csv').addEventListener('click', () => downloadCsv(`stan-skladu-${f.date}.csv`,
    ['Артикул', 'Назва', 'Категорія', 'Од.', 'Надійшло', 'Вибуло', 'Залишок', 'Мін. запас', 'Закуп. ціна', 'Вартість'],
    data.rows.map((r) => [r.sku, r.name, r.category, r.unit, r.received_total, r.issued_total, r.quantity_at_date, r.min_stock, r.purchase_price, (r.quantity_at_date * r.purchase_price).toFixed(2)])));
  await load();
}

/* ---------------- Динаміка руху ---------------- */
async function dynamicsReport(box, categories) {
  const products = await api.get('/products', { includeInactive: '1' });
  const f = { from: daysAgo(89), to: today(), groupBy: 'week', productId: '', category: '' };
  box.innerHTML = `<div class="card"><div class="toolbar">
      <div class="field"><label>З</label><input type="date" id="from" value="${f.from}"></div>
      <div class="field"><label>По</label><input type="date" id="to" value="${f.to}"></div>
      <div class="field"><label>Групування</label><select id="groupBy"><option value="day">По днях</option><option value="week" selected>По тижнях</option><option value="month">По місяцях</option></select></div>
      <div class="field"><label>Категорія</label><select id="category">${options(categories, '', { placeholder: 'Усі' })}</select></div>
      <div class="field" style="min-width:240px"><label>Товар</label><select id="productId">${options(products.map((p) => ({ id: p.id, name: `${p.sku} — ${p.name}` })), '', { placeholder: 'Усі товари' })}</select></div>
      <label class="check"><input type="radio" name="metric" value="amount" checked> у гривнях</label>
      <label class="check"><input type="radio" name="metric" value="qty"> у кількості</label>
      <div style="flex:1"></div><button class="btn" id="csv">${icon('download')}CSV</button>
    </div><div id="out"></div></div>`;
  let data;
  const metric = () => box.querySelector('[name=metric]:checked').value;
  const fmtPeriod = (p) => (f.groupBy === 'day' ? p.slice(8, 10) + '.' + p.slice(5, 7) : f.groupBy === 'month' ? p.slice(5, 7) + '.' + p.slice(0, 4) : p.replace('-W', ' тиж. '));
  const draw = () => {
    const m = metric();
    const fmt = m === 'amount' ? money : num;
    const t = data.totals;
    box.querySelector('#out').innerHTML = `
      <div class="grid k3" style="margin-bottom:14px">
        <div class="card stat"><div class="label">Надходження</div><div class="value" style="color:var(--receipt)">${fmt(t.RECEIPT[m])}</div><div class="hint">${t.RECEIPT.docs} документів</div></div>
        <div class="card stat"><div class="label">Відвантаження</div><div class="value" style="color:var(--shipment)">${fmt(t.SHIPMENT[m])}</div><div class="hint">${t.SHIPMENT.docs} документів</div></div>
        <div class="card stat"><div class="label">Списання</div><div class="value" style="color:var(--writeoff)">${fmt(t.WRITE_OFF[m])}</div><div class="hint">${t.WRITE_OFF.docs} документів</div></div>
      </div>
      ${data.balance ? `<div class="notice" style="margin-bottom:14px">Залишок обраного товару: на початок періоду <b>${num(data.balance.opening)}</b> → на кінець періоду <b>${num(data.balance.closing)}</b></div>` : ''}
      ${barChart(data.series.map((s) => fmtPeriod(s.period)), [
        { name: 'Надходження', color: COLORS.RECEIPT, values: data.series.map((s) => s.RECEIPT[m]) },
        { name: 'Відвантаження', color: COLORS.SHIPMENT, values: data.series.map((s) => s.SHIPMENT[m]) },
        { name: 'Списання', color: COLORS.WRITE_OFF, values: data.series.map((s) => s.WRITE_OFF[m]) },
      ], { format: m === 'amount' ? (v) => (v >= 1000 ? Math.round(v / 1000) + 'k' : Math.round(v)) : num })}
      <div class="grid k2 mt">
        <div><h2>Рух по періодах</h2>${table([
          { title: 'Період', render: (s) => fmtPeriod(s.period) },
          { title: 'Надходження', num: true, render: (s) => fmt(s.RECEIPT[m]) },
          { title: 'Відвантаження', num: true, render: (s) => fmt(s.SHIPMENT[m]) },
          { title: 'Списання', num: true, render: (s) => fmt(s.WRITE_OFF[m]) },
        ], data.series.slice().reverse())}</div>
        <div><h2>Топ товарів за період</h2>${table([
          { title: 'Товар', render: (p) => `<a href="#/products/${p.id}">${esc(p.name)}</a>` },
          { title: 'Надійшло', num: true, render: (p) => `<span class="qty-in">${num(p.received)}</span>` },
          { title: 'Відвантажено', num: true, render: (p) => `<span class="qty-out">${num(p.shipped)}</span>` },
          { title: 'Списано', num: true, render: (p) => num(p.written_off) },
          { title: 'Виручка', num: true, render: (p) => money(p.shipped_amount) },
        ], data.topProducts)}</div>
      </div>`;
  };
  const load = async () => { data = await api.get('/reports/dynamics', f); draw(); };
  for (const id of ['from', 'to', 'groupBy', 'productId', 'category']) box.querySelector('#' + id).addEventListener('change', (e) => { f[id] = e.target.value; load().catch((er) => { box.querySelector('#out').innerHTML = `<div class="form-error show">${esc(er.message)}</div>`; }); });
  box.querySelectorAll('[name=metric]').forEach((r) => r.addEventListener('change', draw));
  box.querySelector('#csv').addEventListener('click', () => downloadCsv(`dynamika-${f.from}_${f.to}.csv`,
    ['Період', 'Надходження, к-сть', 'Надходження, грн', 'Відвантаження, к-сть', 'Відвантаження, грн', 'Списання, к-сть', 'Списання, грн'],
    data.series.map((s) => [s.period, s.RECEIPT.qty, s.RECEIPT.amount, s.SHIPMENT.qty, s.SHIPMENT.amount, s.WRITE_OFF.qty, s.WRITE_OFF.amount])));
  await load();
}

/* ---------------- Фінансова оцінка ---------------- */
async function valuationReport(box, categories) {
  const strategies = await api.get('/reports/valuation/strategies');
  const f = { date: today(), strategy: '', category: '' };
  box.innerHTML = `<div class="card"><div class="toolbar">
      <div class="field"><label>Дата оцінки</label><input type="date" id="date" value="${f.date}" max="${today()}"></div>
      <div class="field" style="min-width:280px"><label>Метод оцінки (Strategy)</label><select id="strategy">${options(strategies, '', { value: 'code', label: 'title', placeholder: 'За замовчуванням (налаштування)' })}</select></div>
      <div class="field"><label>Категорія</label><select id="category">${options(categories, '', { placeholder: 'Усі' })}</select></div>
      <div style="flex:1"></div><button class="btn" id="csv">${icon('download')}CSV</button>
    </div><div id="out"></div></div>`;
  let data;
  const load = async () => {
    data = await api.get('/reports/valuation', f);
    box.querySelector('#out').innerHTML = `
      <div class="grid k21" style="margin-bottom:14px">
        <div class="card stat"><div class="label">Вартість товарних залишків на ${date(data.date)}</div><div class="value" style="font-size:30px">${money(data.total)}</div>
          <div class="hint"><b>${esc(data.strategy.title)}</b> — ${esc(data.strategy.description)}</div></div>
        <div class="card"><h3>Порівняння методів оцінки</h3><ul class="list">${data.comparison.map((c) => `<li><span>${esc(c.title)}${c.code === data.strategy.code ? ' <span class="badge">обрано</span>' : ''}</span><b>${money(c.total)}</b></li>`).join('')}</ul></div>
      </div>
      <div class="grid k2">
        <div class="card"><h2>Структура за категоріями</h2>${hbars(data.byCategory)}</div>
        <div class="card"><h2>Структура за постачальниками</h2>${hbars(data.bySupplier, { color: '#2f7d55' })}</div>
      </div>
      <h2 class="mt">Оцінка по товарах</h2>
      ${table([
        { title: 'Артикул', render: (r) => `<span class="mono">${esc(r.sku)}</span>` },
        { title: 'Найменування', render: (r) => `<a href="#/products/${r.id}">${esc(r.name)}</a>` },
        { title: 'Категорія', key: 'category' },
        { title: 'Залишок', num: true, render: (r) => `${num(r.quantity_at_date)} ${esc(r.unit)}` },
        { title: 'Ціна оцінки', num: true, render: (r) => money(r.unit_value) },
        { title: 'Вартість', num: true, render: (r) => `<b>${money(r.value)}</b>` },
        { title: 'Частка', num: true, render: (r) => (data.total ? ((r.value / data.total) * 100).toFixed(1) + '%' : '—') },
      ], data.rows.slice().sort((a, b) => b.value - a.value), { footer: ['', 'Разом', '', '', '', { num: true, html: money(data.total) }, '100%'] })}`;
  };
  for (const id of ['date', 'strategy', 'category']) box.querySelector('#' + id).addEventListener('change', (e) => { f[id] = e.target.value; load(); });
  box.querySelector('#csv').addEventListener('click', () => downloadCsv(`finansova-ocinka-${data.date}.csv`,
    ['Артикул', 'Назва', 'Категорія', 'Залишок', 'Ціна оцінки', 'Вартість'],
    data.rows.map((r) => [r.sku, r.name, r.category, r.quantity_at_date, r.unit_value, r.value])));
  await load();
}
