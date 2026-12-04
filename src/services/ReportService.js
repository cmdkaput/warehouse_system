import { ValidationError } from '../errors.js';
import { ValuationContext } from '../domain/valuation/strategies.js';

const todayIso = () => new Date().toLocaleDateString('sv-SE');
const r2 = (n) => Math.round(Number(n) * 100) / 100;
const r3 = (n) => Math.round(Number(n) * 1000) / 1000;

function assertDate(d, label) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d ?? '') || Number.isNaN(Date.parse(d))) {
    throw new ValidationError(`${label}: некоректна дата (очікується РРРР-ММ-ДД)`);
  }
}

/** Номер тижня як у SQLite strftime('%W') (тиждень починається з понеділка). */
function sqliteWeek(date) {
  const start = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const yday = Math.round((date - start) / 86400000);
  const mondayBased = (date.getUTCDay() + 6) % 7;
  const w = Math.floor((yday + 7 - mondayBased) / 7);
  return `${date.getUTCFullYear()}-W${String(w).padStart(2, '0')}`;
}

const PERIOD_SQL = {
  day: 'm.movement_date',
  week: "strftime('%Y-W%W', m.movement_date)",
  month: 'substr(m.movement_date, 1, 7)',
};

/**
 * Звіти: стан складу на дату, динаміка руху товарів, фінансова оцінка залишків, дашборд.
 * GRASP: Information Expert — сервіс володіє знаннями, як агрегувати рух товарів.
 */
export class ReportService {
  constructor(db) {
    this.db = db;
  }

  /** Стан складу на певну дату: залишок = Σ(рух до дати включно). */
  stockOnDate(date = todayIso(), { category, supplierId, hideZero } = {}) {
    assertDate(date, 'Дата звіту');
    const where = [];
    const params = [date];
    if (category) { where.push('p.category = ?'); params.push(category); }
    if (supplierId) { where.push('p.supplier_id = ?'); params.push(Number(supplierId)); }
    const rows = this.db.all(
      `SELECT p.id, p.sku, p.name, p.category, p.unit, p.min_stock, p.purchase_price, p.sale_price, p.active,
              s.name AS supplier_name,
              ROUND(COALESCE(SUM(m.direction * m.quantity), 0), 3) AS quantity_at_date,
              ROUND(COALESCE(SUM(CASE WHEN m.direction = 1 THEN m.quantity END), 0), 3) AS received_total,
              ROUND(COALESCE(SUM(CASE WHEN m.direction = -1 THEN m.quantity END), 0), 3) AS issued_total,
              MAX(m.movement_date) AS last_movement
         FROM products p
         LEFT JOIN suppliers s ON s.id = p.supplier_id
         LEFT JOIN movements m ON m.product_id = p.id AND m.cancelled = 0 AND m.movement_date <= ?
        ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
        GROUP BY p.id
       HAVING p.active = 1 OR quantity_at_date <> 0
        ORDER BY p.category, p.name`,
      ...params,
    ).map((r) => ({
      ...r,
      status: r.quantity_at_date <= 0 ? 'out' : r.quantity_at_date < r.min_stock ? 'low' : 'ok',
    }));
    const result = hideZero ? rows.filter((r) => r.quantity_at_date !== 0) : rows;
    return {
      date,
      rows: result,
      summary: {
        positions: result.length,
        inStock: result.filter((r) => r.quantity_at_date > 0).length,
        low: result.filter((r) => r.status === 'low').length,
        out: result.filter((r) => r.status === 'out').length,
        purchaseValue: r2(result.reduce((s, r) => s + r.quantity_at_date * r.purchase_price, 0)),
      },
    };
  }

  /** Динаміка руху товарів за період з групуванням по днях / тижнях / місяцях. */
  dynamics({ from, to, groupBy = 'day', productId, category } = {}) {
    to = to || todayIso();
    from = from || new Date(Date.parse(to) - 29 * 86400000).toISOString().slice(0, 10);
    assertDate(from, 'Початок періоду');
    assertDate(to, 'Кінець періоду');
    if (from > to) throw new ValidationError('Початок періоду пізніше за кінець');
    if (!PERIOD_SQL[groupBy]) throw new ValidationError('Групування: day | week | month');

    const where = ['m.cancelled = 0', 'm.movement_date BETWEEN ? AND ?'];
    const params = [from, to];
    if (productId) { where.push('m.product_id = ?'); params.push(Number(productId)); }
    if (category) { where.push('p.category = ?'); params.push(category); }
    const W = where.join(' AND ');

    const raw = this.db.all(
      `SELECT ${PERIOD_SQL[groupBy]} AS period, m.type,
              SUM(m.quantity) AS qty, SUM(m.quantity * m.price) AS amount, COUNT(DISTINCT m.document_id) AS docs
         FROM movements m JOIN products p ON p.id = m.product_id
        WHERE ${W} GROUP BY period, m.type ORDER BY period`,
      ...params,
    );

    // Повна шкала періодів (навіть без руху), щоб графік не мав «дір»
    const periods = [];
    for (let d = new Date(from + 'T00:00:00Z'); d <= new Date(to + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1)) {
      const iso = d.toISOString().slice(0, 10);
      const key = groupBy === 'day' ? iso : groupBy === 'month' ? iso.slice(0, 7) : sqliteWeek(d);
      if (periods[periods.length - 1] !== key) periods.push(key);
    }
    const empty = () => ({ qty: 0, amount: 0, docs: 0 });
    const series = periods.map((period) => ({ period, RECEIPT: empty(), SHIPMENT: empty(), WRITE_OFF: empty() }));
    const index = new Map(series.map((s) => [s.period, s]));
    for (const r of raw) {
      const s = index.get(r.period);
      if (s) s[r.type] = { qty: r3(r.qty), amount: r2(r.amount), docs: r.docs };
    }

    const totals = {};
    for (const t of ['RECEIPT', 'SHIPMENT', 'WRITE_OFF']) {
      totals[t] = {
        qty: r3(series.reduce((a, s) => a + s[t].qty, 0)),
        amount: r2(series.reduce((a, s) => a + s[t].amount, 0)),
        docs: series.reduce((a, s) => a + s[t].docs, 0),
      };
    }

    const topProducts = this.db.all(
      `SELECT p.id, p.sku, p.name, p.unit,
              SUM(CASE WHEN m.type = 'RECEIPT' THEN m.quantity ELSE 0 END) AS received,
              SUM(CASE WHEN m.type = 'SHIPMENT' THEN m.quantity ELSE 0 END) AS shipped,
              SUM(CASE WHEN m.type = 'WRITE_OFF' THEN m.quantity ELSE 0 END) AS written_off,
              SUM(CASE WHEN m.type = 'SHIPMENT' THEN m.quantity * m.price ELSE 0 END) AS shipped_amount
         FROM movements m JOIN products p ON p.id = m.product_id
        WHERE ${W} GROUP BY p.id ORDER BY shipped_amount DESC, received DESC LIMIT 10`,
      ...params,
    );

    let balance = null;
    if (productId) {
      const opening = this.db.get(
        'SELECT COALESCE(SUM(direction * quantity), 0) AS q FROM movements WHERE product_id = ? AND cancelled = 0 AND movement_date < ?',
        Number(productId), from,
      ).q;
      const closing = this.db.get(
        'SELECT COALESCE(SUM(direction * quantity), 0) AS q FROM movements WHERE product_id = ? AND cancelled = 0 AND movement_date <= ?',
        Number(productId), to,
      ).q;
      balance = { opening: r3(opening), closing: r3(closing) };
    }

    return { from, to, groupBy, series, totals, topProducts, balance };
  }

  /** Фінансова оцінка товарних залишків на дату за обраною стратегією. */
  valuation({ date = todayIso(), strategy = 'purchase', category } = {}) {
    const { rows } = this.stockOnDate(date, { category, hideZero: true });
    const positive = rows.filter((r) => r.quantity_at_date > 0);
    const avgCost = new Map(
      this.db.all(
        `SELECT product_id, SUM(quantity * price) / SUM(quantity) AS avg_cost FROM movements
          WHERE type = 'RECEIPT' AND cancelled = 0 AND movement_date <= ? GROUP BY product_id`,
        date,
      ).map((r) => [r.product_id, r.avg_cost]),
    );
    const ctx = { avgCost };
    const context = new ValuationContext(strategy);
    const evaluated = context.evaluate(positive, ctx);

    const group = (key) => {
      const m = new Map();
      for (const r of evaluated) {
        const k = r[key] ?? '—';
        const g = m.get(k) ?? { name: k, positions: 0, value: 0 };
        g.positions++;
        g.value = r2(g.value + r.value);
        m.set(k, g);
      }
      return [...m.values()].sort((a, b) => b.value - a.value);
    };

    // Порівняння всіх стратегій — наочно показує, навіщо потрібен патерн Strategy
    const comparison = ValuationContext.list().map((s) => ({
      ...s,
      total: r2(new ValuationContext(s.code).evaluate(positive, ctx).reduce((a, r) => a + r.value, 0)),
    }));

    return {
      date,
      strategy: ValuationContext.list().find((s) => s.code === strategy),
      rows: evaluated,
      total: r2(evaluated.reduce((s, r) => s + r.value, 0)),
      byCategory: group('category'),
      bySupplier: group('supplier_name'),
      comparison,
    };
  }

  dashboard({ financial = true } = {}) {
    const today = todayIso();
    const from30 = new Date(Date.now() - 29 * 86400000).toLocaleDateString('sv-SE');
    const products = this.db.get(
      `SELECT COUNT(*) AS positions,
              COALESCE(SUM(quantity * purchase_price), 0) AS purchase_value,
              COALESCE(SUM(quantity * sale_price), 0) AS sale_value,
              SUM(CASE WHEN quantity < min_stock AND quantity > 0 THEN 1 ELSE 0 END) AS low,
              SUM(CASE WHEN quantity <= 0 THEN 1 ELSE 0 END) AS out_of_stock
         FROM products WHERE active = 1`,
    );
    const todayDocs = this.db.get(
      "SELECT COUNT(*) AS n FROM documents WHERE doc_date = ? AND status = 'POSTED'",
      today,
    ).n;
    const dyn = this.dynamics({ from: from30, to: today, groupBy: 'day' });
    const result = {
      financial,
      products: {
        positions: products.positions,
        purchaseValue: r2(products.purchase_value),
        saleValue: r2(products.sale_value),
        low: products.low ?? 0,
        outOfStock: products.out_of_stock ?? 0,
      },
      todayDocs,
      last30: dyn.totals,
      series: dyn.series,
      topProducts: dyn.topProducts.slice(0, 5),
    };
    if (!financial) {
      // Без права на фінансову оцінку і динаміку — лише кількісні показники
      result.products.purchaseValue = null;
      result.products.saleValue = null;
      result.last30 = null;
      result.series = null;
    }
    return result;
  }
}
