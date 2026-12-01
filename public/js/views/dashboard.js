import { icon } from '../icons.js';
import { api } from '../api.js';
import { barChart, COLORS } from '../charts.js';
import { date, docBadge, esc, money, num, stockBadge, table } from '../ui.js';

export async function renderDashboard(el, _params, ctx) {
  const [d, low, docs] = await Promise.all([
    api.get('/reports/dashboard'),
    api.get('/products', { lowStock: '1' }),
    api.get('/documents', { limit: 8 }),
  ]);
  const labels = (d.series ?? []).map((s) => s.period.slice(8, 10) + '.' + s.period.slice(5, 7));

  el.innerHTML = `
  <div class="page-head"><div><h1>Огляд складу</h1><div class="sub">Ключові показники на ${date(new Date().toLocaleDateString('sv-SE'))}</div></div>
    ${ctx.allowed('documents.create') ? `<div class="actions">
      <a class="btn primary" href="#/documents/new/RECEIPT">${icon('receipt')}Надходження</a>
      <a class="btn" href="#/documents/new/SHIPMENT">${icon('shipment')}Відвантаження</a>
      <a class="btn" href="#/documents/new/WRITE_OFF">${icon('writeoff')}Списання</a></div>` : ''}
  </div>
  <div class="grid k4">
    <div class="card stat"><div class="label">Товарних позицій</div><div class="value">${num(d.products.positions)}</div><div class="hint">${d.financial ? `документів сьогодні: ${d.todayDocs}` : 'активних у реєстрі'}</div></div>
    ${d.financial
      ? `<div class="card stat"><div class="label">Вартість залишків (закупівля)</div><div class="value">${money(d.products.purchaseValue)}</div><div class="hint">за цінами продажу: ${money(d.products.saleValue)}</div></div>`
      : `<div class="card stat"><div class="label">Документів сьогодні</div><div class="value">${num(d.todayDocs)}</div><div class="hint">проведено за поточну дату</div></div>`}
    <div class="card stat warn"><div class="label">Нижче мінімального запасу</div><div class="value">${d.products.low}</div><div class="hint">потребують поповнення</div></div>
    <div class="card stat danger"><div class="label">Немає на складі</div><div class="value">${d.products.outOfStock}</div><div class="hint">нульовий залишок</div></div>
  </div>
  ${d.financial ? financialBlock(d, labels) : `<div class="card mt"><h2>Найбільше відвантажено за 30 днів</h2><ul class="list">${d.topProducts.map((p) => `<li><a href="#/products/${p.id}">${esc(p.name)}</a><span class="muted">${num(p.shipped)} ${esc(p.unit)}</span></li>`).join('')}</ul></div>`}
  <div class="grid k2 mt">
    <div class="card"><h2>Контроль мінімального запасу</h2>
      ${table([
        { title: 'Товар', render: (p) => `<a href="#/products/${p.id}">${esc(p.name)}</a><div class="muted mono">${esc(p.sku)}</div>` },
        { title: 'Залишок', num: true, render: (p) => `${num(p.quantity)} ${esc(p.unit)}` },
        { title: 'Мінімум', num: true, render: (p) => num(p.min_stock) },
        { title: 'Статус', render: (p) => stockBadge(p.quantity, p.min_stock) },
      ], low, { empty: 'Усі товари вище мінімального запасу' })}
    </div>
    <div class="card"><h2>Останні документи</h2>
      ${table([
        { title: 'Документ', render: (x) => `<a href="#/documents/${x.id}">${esc(x.number)}</a>` },
        { title: 'Тип', render: docBadge },
        { title: 'Дата', render: (x) => date(x.doc_date) },
        { title: 'Сума', num: true, render: (x) => money(x.total) },
      ], docs)}
    </div>
  </div>`;
}

/** Грошові показники і графік руху — лише для ролей з доступом до фінансових звітів. */
function financialBlock(d, labels) {
  return `  <div class="grid k21 mt">
    <div class="card"><h2>Рух товарів за 30 днів, грн</h2>
      ${barChart(labels, [
        { name: 'Надходження', color: COLORS.RECEIPT, values: d.series.map((s) => s.RECEIPT.amount) },
        { name: 'Відвантаження', color: COLORS.SHIPMENT, values: d.series.map((s) => s.SHIPMENT.amount) },
        { name: 'Списання', color: COLORS.WRITE_OFF, values: d.series.map((s) => s.WRITE_OFF.amount) },
      ], { height: 400, format: (v) => (v >= 1000 ? Math.round(v / 1000) + 'k' : Math.round(v)) })}
    </div>
    <div class="card"><h2>Підсумки за 30 днів</h2>
      <ul class="list">
        <li><span><span class="badge RECEIPT">Надходження</span> ${d.last30.RECEIPT.docs} док.</span><b>${money(d.last30.RECEIPT.amount)}</b></li>
        <li><span><span class="badge SHIPMENT">Відвантаження</span> ${d.last30.SHIPMENT.docs} док.</span><b>${money(d.last30.SHIPMENT.amount)}</b></li>
        <li><span><span class="badge WRITE_OFF">Списання</span> ${d.last30.WRITE_OFF.docs} док.</span><b>${money(d.last30.WRITE_OFF.amount)}</b></li>
      </ul>
      <h3 class="mt">Найбільше відвантажено</h3>
      <ul class="list">${d.topProducts.map((p) => `<li><a href="#/products/${p.id}">${esc(p.name)}</a><span class="muted">${num(p.shipped)} ${esc(p.unit)}</span></li>`).join('')}</ul>
    </div>
  </div>`;
}
