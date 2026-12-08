// Скріншоти інтерфейсу для звіту. Сервер має бути запущений (npm start).
// Запуск: npm run screenshots   (BASE_URL=http://localhost:3000 за замовчуванням)
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { launch } from './browser.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs', 'screenshots');
const BASE = process.env.BASE_URL || 'http://localhost:3000';
fs.mkdirSync(OUT, { recursive: true });

const login = async (username, password) => {
  const r = await fetch(`${BASE}/api/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }),
  });
  if (!r.ok) throw new Error('Не вдалося увійти — чи запущено сервер?');
  return (await r.json()).token;
};

const browser = await launch();
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1.5 });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function snap(name, hash, { full = false, before } = {}) {
  await page.goto(`${BASE}/#${hash}`, { waitUntil: 'load' });
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelector('#view h1, #view h2') && !document.querySelector('#view .empty')?.textContent.includes('Завантаження'));
  await wait(500);
  if (before) await before();
  await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: full });
  console.log('✔', name);
}

// 1. Сторінка входу
await page.goto(BASE, { waitUntil: 'load' });
await page.evaluate(() => localStorage.clear());
await page.reload({ waitUntil: 'load' });
await page.screenshot({ path: path.join(OUT, '01-login.png') });
console.log('✔ 01-login');

// Вхід адміністратором
const token = await login('admin', 'admin123');
await page.evaluate((t) => localStorage.setItem('warehouse.token', t), token);

await snap('02-dashboard', '/dashboard', { full: true });
await snap('03-products', '/products');
const productId = await page.evaluate(async (t) => {
  const r = await fetch('/api/products?q=SCR-18V', { headers: { Authorization: `Bearer ${t}` } });
  return (await r.json())[0].id;
}, token);
await snap('04-product-card', `/products/${productId}`, { full: true });
await snap('05-product-form', '/products', {
  before: async () => { await page.click('#add'); await wait(500); },
});
await snap('06-documents', '/documents');

// Форма відвантаження з перевищенням залишку → помилка контролю залишків
await snap('07-shipment-error', '/documents/new/SHIPMENT', {
  before: async () => {
    await page.select('select[name=counterpartyId]', '1');
    await page.select('tbody select', String(productId));
    await wait(200);
    await page.$eval('[name=q]', (el) => { el.value = '25'; el.dispatchEvent(new Event('input')); });
    await page.click('button[type=submit]');
    await wait(600);
    await page.evaluate(() => window.scrollTo(0, 0));
  },
});
await snap('08-receipt-form', '/documents/new/RECEIPT', {
  before: async () => {
    await page.select('select[name=supplierId]', '2');
    const ids = await page.$$eval('tbody select option', (o) => o.map((x) => x.value).filter(Boolean));
    await page.select('tbody select', ids[17]);
    await page.click('#addline');
    await page.select('tbody tr:nth-child(2) select', ids[18]);
    await page.$$eval('[name=q]', (els) => els.forEach((el, i) => { el.value = [10, 6][i]; el.dispatchEvent(new Event('input')); }));
  },
});
const docId = await page.evaluate(async (t) => {
  const r = await fetch('/api/documents?type=SHIPMENT&status=POSTED&limit=1', { headers: { Authorization: `Bearer ${t}` } });
  return (await r.json())[0].id;
}, token);
await snap('09-document', `/documents/${docId}`, { full: true });

// Друкована форма накладної
const html = await page.evaluate(async (id, t) => (await fetch(`/api/documents/${id}/print`, { headers: { Authorization: `Bearer ${t}` } })).text(), docId, token);
const p2 = await browser.newPage();
await p2.setViewport({ width: 900, height: 1000, deviceScaleFactor: 1.5 });
await p2.setContent(html, { waitUntil: 'load' });
await p2.screenshot({ path: path.join(OUT, '10-print-invoice.png'), fullPage: true });
await p2.close();
console.log('✔ 10-print-invoice');

await snap('11-suppliers', '/suppliers');
await snap('12-counterparties', '/counterparties');
await snap('13-report-stock', '/reports/stock', { full: true });
await snap('14-report-dynamics', '/reports/dynamics', { full: true });
await snap('15-report-valuation', '/reports/valuation', { full: true });
await snap('16-notifications', '/notifications');
await snap('17-admin-users', '/admin/users');
await snap('18-admin-settings', '/admin/settings');
await snap('19-admin-audit', '/admin/audit');
await snap('23-admin-permissions', '/admin/permissions', { full: true });
await snap('24-admin-categories', '/admin/categories', { full: true });

// Інтерфейс менеджера (обмежені права — немає кнопок зміни даних)
const mToken = await login('manager', 'manager123');
await page.evaluate((t) => localStorage.setItem('warehouse.token', t), mToken);
await snap('20-manager-view', '/suppliers');

// Інтерфейс комірника: немає фінансових звітів і грошових показників
const kToken = await login('komirnyk', 'store123');
await page.evaluate((t) => localStorage.setItem('warehouse.token', t), kToken);
await snap('25-storekeeper-view', '/dashboard');
await snap('26-storekeeper-denied', '/reports/valuation');

// «Скріншот БД»: структура таблиць і фрагменти даних з SQLite
const dbFile = process.env.DB_FILE || path.join(ROOT, 'data', 'warehouse.db');
const db = new DatabaseSync(dbFile, { readOnly: true });
const esc = (s) => String(s ?? 'NULL').replace(/&/g, '&amp;').replace(/</g, '&lt;');
const tableHtml = (title, rows) => {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]);
  return `<h2>${esc(title)}</h2><table><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr>${rows
    .map((r) => `<tr>${cols.map((c) => `<td>${esc(r[c])}</td>`).join('')}</tr>`).join('')}</table>`;
};
const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all();
const counts = tables.map((t) => ({ table: t.name, rows: db.prepare(`SELECT COUNT(*) n FROM "${t.name}"`).get().n }));
const style = `<style>body{font:13px Consolas,monospace;margin:20px;background:#1e1e1e;color:#ddd}h1{font:600 18px Segoe UI;color:#fff}
 h2{font:600 14px Segoe UI;color:#9cdcfe;margin:18px 0 6px}table{border-collapse:collapse}th,td{border:1px solid #444;padding:3px 8px;text-align:left}
 th{background:#2d2d30;color:#4ec9b0}td{color:#ce9178}</style>`;
const dbPage1 = `${style}<h1>SQLite: ${esc(path.basename(dbFile))} — таблиці та кількість записів</h1>${tableHtml('sqlite_master', counts)}
 ${tableHtml('PRAGMA table_info(products)', db.prepare('PRAGMA table_info(products)').all())}
 ${tableHtml('PRAGMA foreign_key_list(movements)', db.prepare('PRAGMA foreign_key_list(movements)').all().map(({ table, from, to, on_delete }) => ({ table, from, to, on_delete })))}`;
const dbPage2 = `${style}<h1>Фрагменти даних</h1>
 ${tableHtml('SELECT id, sku, name, quantity, min_stock, purchase_price, sale_price, supplier_id FROM products LIMIT 8', db.prepare('SELECT id, sku, name, quantity, min_stock, purchase_price, sale_price, supplier_id FROM products LIMIT 8').all())}
 ${tableHtml('SELECT * FROM documents ORDER BY id DESC LIMIT 6', db.prepare('SELECT id, number, type, doc_date, supplier_id, counterparty_id, reason, status, total, created_by FROM documents ORDER BY id DESC LIMIT 6').all())}
 ${tableHtml('SELECT * FROM movements ORDER BY id DESC LIMIT 6', db.prepare('SELECT * FROM movements ORDER BY id DESC LIMIT 6').all())}
 ${tableHtml('SELECT * FROM notifications ORDER BY id DESC LIMIT 5', db.prepare('SELECT id, type, severity, product_id, is_read, resolved, created_at FROM notifications ORDER BY id DESC LIMIT 5').all())}`;
db.close();
for (const [name, content] of [['21-db-schema', dbPage1], ['22-db-data', dbPage2]]) {
  const p = await browser.newPage();
  await p.setViewport({ width: 1300, height: 700, deviceScaleFactor: 1.5 });
  await p.setContent(`<!DOCTYPE html><meta charset="utf-8">${content}`);
  await p.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: true });
  await p.close();
  console.log('✔', name);
}

await browser.close();
