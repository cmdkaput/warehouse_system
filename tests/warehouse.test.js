import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';

process.env.DB_FILE = ':memory:';

const { AppConfig } = await import('../src/config/AppConfig.js');
const { Database } = await import('../src/db/Database.js');
const { EventBus, Events, Observer } = await import('../src/domain/events/EventBus.js');
const { createContainer } = await import('../src/container.js');
const { OperationFactory } = await import('../src/domain/operations/OperationFactory.js');
const { ReceiptOperation, ShipmentOperation, WriteOffOperation } = await import('../src/domain/operations/operations.js');
const { ValuationContext } = await import('../src/domain/valuation/strategies.js');
const { PrintableDocumentBuilder } = await import('../src/domain/documents/PrintableDocumentBuilder.js');
const { amountInWords } = await import('../src/domain/documents/amountInWords.js');
const { ValidationHandler } = await import('../src/domain/validation/handlers.js');
const { createApp } = await import('../src/app.js');
const { hashPassword } = await import('../src/services/AuthService.js');
const { can } = await import('../src/security/permissions.js');

let c;
let supplier;
let customer;
let user;

function freshContainer() {
  Database.close();
  EventBus.reset();
  AppConfig.reset();
  c = createContainer();
  user = c.repos.users.insert({ username: 'test', password_hash: 'x:y', full_name: 'Тестовий', role: 'admin', active: 1 });
  supplier = c.repos.suppliers.insert({ name: 'Постачальник' });
  customer = c.repos.counterparties.insert({ name: 'Покупець', kind: 'customer' });
}

const newProduct = (over = {}) =>
  c.services.warehouse.registerProduct({
    sku: 'P-' + Math.random().toString(36).slice(2, 8), name: 'Товар', supplier_id: supplier.id,
    purchase_price: 100, sale_price: 150, min_stock: 10, ...over,
  }, user);

describe('Singleton', () => {
  before(freshContainer);
  test('Database, AppConfig і EventBus повертають один екземпляр', () => {
    assert.equal(Database.getInstance(), Database.getInstance());
    assert.equal(AppConfig.getInstance(), AppConfig.getInstance());
    assert.equal(EventBus.getInstance(), EventBus.getInstance());
  });
  test('прямий виклик конструктора заборонено', () => {
    assert.throws(() => new Database(), /singleton/);
    assert.throws(() => new AppConfig(), /singleton/);
  });
});

describe('Factory Method', () => {
  before(freshContainer);
  test('створює команду потрібного класу за типом документа', () => {
    const f = new OperationFactory({});
    assert.ok(f.create('RECEIPT', {}) instanceof ReceiptOperation);
    assert.ok(f.create('SHIPMENT', {}) instanceof ShipmentOperation);
    assert.ok(f.create('WRITE_OFF', {}) instanceof WriteOffOperation);
    assert.throws(() => f.create('UNKNOWN', {}), /Невідомий тип/);
  });
});

describe('Command + Template Method: облік руху товарів', () => {
  beforeEach(freshContainer);

  test('реєстрація товару з початковим залишком створює прибуткову накладну', () => {
    const p = newProduct({ initial_quantity: 50 });
    assert.equal(p.quantity, 50);
    const docs = c.services.warehouse.listDocuments({ type: 'RECEIPT' });
    assert.equal(docs.length, 1);
    assert.match(docs[0].number, /^ПН-\d{4}-0001$/);
  });

  test('надходження збільшує, відвантаження і списання зменшують залишок', () => {
    const p = newProduct({ initial_quantity: 20 });
    const wh = c.services.warehouse;
    wh.postDocument('RECEIPT', { supplierId: supplier.id, lines: [{ productId: p.id, quantity: 5, price: 110 }] }, user);
    wh.postDocument('SHIPMENT', { counterpartyId: customer.id, lines: [{ productId: p.id, quantity: 8 }] }, user);
    const wo = wh.postDocument('WRITE_OFF', { reason: 'Брак', lines: [{ productId: p.id, quantity: 2 }] }, user);
    assert.equal(c.repos.products.findById(p.id).quantity, 15);
    assert.equal(c.repos.products.findById(p.id).purchase_price, 110, 'закупівельна ціна оновлюється до останньої поставки');
    assert.equal(wo.total, 220, 'списання оцінюється за собівартістю');
  });

  test('undo (скасування) повертає залишки і позначає документ скасованим', () => {
    const p = newProduct({ initial_quantity: 20 });
    const doc = c.services.warehouse.postDocument('SHIPMENT', { counterpartyId: customer.id, lines: [{ productId: p.id, quantity: 7 }] }, user);
    assert.equal(c.repos.products.findById(p.id).quantity, 13);
    const cancelled = c.services.warehouse.cancelDocument(doc.id, user);
    assert.equal(cancelled.status, 'CANCELLED');
    assert.equal(c.repos.products.findById(p.id).quantity, 20);
    assert.throws(() => c.services.warehouse.cancelDocument(doc.id, user), /вже скасовано/);
  });

  test('не можна скасувати надходження, якщо товар уже відвантажено', () => {
    const p = newProduct();
    const wh = c.services.warehouse;
    const receipt = wh.postDocument('RECEIPT', { supplierId: supplier.id, lines: [{ productId: p.id, quantity: 10 }] }, user);
    wh.postDocument('SHIPMENT', { counterpartyId: customer.id, lines: [{ productId: p.id, quantity: 6 }] }, user);
    assert.throws(() => wh.cancelDocument(receipt.id, user), /Неможливо скасувати/);
    assert.equal(c.repos.products.findById(p.id).quantity, 4, 'транзакція відкотилась');
  });
});

describe('Chain of Responsibility: валідація документів', () => {
  beforeEach(freshContainer);

  test('контроль залишків не дозволяє відвантажити більше, ніж є', () => {
    const p = newProduct({ initial_quantity: 3 });
    assert.throws(
      () => c.services.warehouse.postDocument('SHIPMENT', { counterpartyId: customer.id, lines: [{ productId: p.id, quantity: 4 }] }, user),
      /Недостатньо товару/,
    );
    assert.equal(c.repos.products.findById(p.id).quantity, 3);
  });

  test('обов\'язкові реквізити: постачальник, одержувач, причина', () => {
    const p = newProduct({ initial_quantity: 3 });
    const wh = c.services.warehouse;
    const line = [{ productId: p.id, quantity: 1 }];
    assert.throws(() => wh.postDocument('RECEIPT', { lines: line }, user), /постачальника/);
    assert.throws(() => wh.postDocument('SHIPMENT', { lines: line }, user), /контрагента/);
    assert.throws(() => wh.postDocument('WRITE_OFF', { lines: line }, user), /причину/);
    assert.throws(() => wh.postDocument('WRITE_OFF', { reason: 'x', lines: [] }, user), /хоча б один рядок/);
    assert.throws(() => wh.postDocument('WRITE_OFF', { reason: 'x', lines: [{ productId: p.id, quantity: -1 }] }, user), /більшою за 0/);
    assert.throws(() => wh.postDocument('WRITE_OFF', { reason: 'x', date: '2999-01-01', lines: line }, user), /майбутньому/);
  });

  test('ланцюжок зупиняється на першій ланці, що не пройшла перевірку', () => {
    const calls = [];
    class H extends ValidationHandler {
      constructor(name, fail) { super(); this.name = name; this.fail = fail; }
      check() { calls.push(this.name); if (this.fail) throw new Error(this.name); }
    }
    assert.throws(() => ValidationHandler.chain(new H('a'), new H('b', true), new H('c')).handle({}), /b/);
    assert.deepEqual(calls, ['a', 'b']);
  });
});

describe('Observer: автоматичне сповіщення про мінімальний запас', () => {
  beforeEach(freshContainer);

  test('падіння нижче мінімуму створює сповіщення, поповнення — закриває його', () => {
    const p = newProduct({ initial_quantity: 15, min_stock: 10 });
    const wh = c.services.warehouse;
    wh.postDocument('SHIPMENT', { counterpartyId: customer.id, lines: [{ productId: p.id, quantity: 8 }] }, user);
    let list = c.services.notifications.list();
    assert.equal(list.length, 1);
    assert.equal(list[0].type, 'LOW_STOCK');
    assert.equal(list[0].resolved, 0);

    wh.postDocument('SHIPMENT', { counterpartyId: customer.id, lines: [{ productId: p.id, quantity: 1 }] }, user);
    assert.equal(c.services.notifications.list().length, 1, 'повторне сповіщення не дублюється');

    wh.postDocument('SHIPMENT', { counterpartyId: customer.id, lines: [{ productId: p.id, quantity: 6 }] }, user);
    list = c.services.notifications.list();
    assert.equal(list[0].type, 'OUT_OF_STOCK');

    wh.postDocument('RECEIPT', { supplierId: supplier.id, lines: [{ productId: p.id, quantity: 30 }] }, user);
    assert.ok(c.services.notifications.list().every((n) => n.resolved === 1));
  });

  test('спостерігачі отримують подію, а помилка одного не впливає на інших', () => {
    const bus = EventBus.getInstance();
    const got = [];
    class Bad extends Observer { update() { throw new Error('boom'); } }
    class Good extends Observer { update(e) { got.push(e.name); } }
    bus.subscribe('test.event', new Bad());
    bus.subscribe('test.event', new Good());
    const origError = console.error;
    console.error = () => {};
    bus.publish('test.event', {});
    console.error = origError;
    assert.deepEqual(got, ['test.event']);
  });

  test('події публікуються лише після успішної транзакції', () => {
    const p = newProduct({ initial_quantity: 2 });
    const seen = [];
    class Spy extends Observer { update(e) { seen.push(e.name); } }
    EventBus.getInstance().subscribe(Events.DOCUMENT_POSTED, new Spy());
    assert.throws(() => c.services.warehouse.postDocument('SHIPMENT', { counterpartyId: customer.id, lines: [{ productId: p.id, quantity: 5 }] }, user));
    assert.deepEqual(seen, []);
  });
});

describe('Strategy: фінансова оцінка залишків', () => {
  beforeEach(freshContainer);

  test('різні стратегії дають різну оцінку одного залишку', () => {
    const p = newProduct({ purchase_price: 100, sale_price: 150 });
    const wh = c.services.warehouse;
    wh.postDocument('RECEIPT', { supplierId: supplier.id, lines: [{ productId: p.id, quantity: 10, price: 100 }] }, user);
    wh.postDocument('RECEIPT', { supplierId: supplier.id, lines: [{ productId: p.id, quantity: 10, price: 120 }] }, user);
    const r = c.services.reports;
    assert.equal(r.valuation({ strategy: 'purchase' }).total, 20 * 120);
    assert.equal(r.valuation({ strategy: 'sale' }).total, 20 * 150);
    assert.equal(r.valuation({ strategy: 'average' }).total, 20 * 110);
    assert.throws(() => new ValuationContext('nope'), /Невідомий метод/);
  });
});

describe('Звіти', () => {
  beforeEach(freshContainer);

  test('стан складу на дату враховує лише рух до цієї дати', () => {
    const p = newProduct();
    const wh = c.services.warehouse;
    wh.postDocument('RECEIPT', { date: '2026-01-10', supplierId: supplier.id, lines: [{ productId: p.id, quantity: 100 }] }, user);
    wh.postDocument('SHIPMENT', { date: '2026-02-10', counterpartyId: customer.id, lines: [{ productId: p.id, quantity: 30 }] }, user);
    const at = (d) => c.services.reports.stockOnDate(d).rows.find((x) => x.id === p.id).quantity_at_date;
    assert.equal(at('2026-01-09'), 0);
    assert.equal(at('2026-01-31'), 100);
    assert.equal(at('2026-02-10'), 70);
  });

  test('динаміка руху групує операції за періодами', () => {
    const p = newProduct();
    const wh = c.services.warehouse;
    wh.postDocument('RECEIPT', { date: '2026-03-02', supplierId: supplier.id, lines: [{ productId: p.id, quantity: 10, price: 100 }] }, user);
    wh.postDocument('SHIPMENT', { date: '2026-03-20', counterpartyId: customer.id, lines: [{ productId: p.id, quantity: 4, price: 150 }] }, user);
    const d = c.services.reports.dynamics({ from: '2026-03-01', to: '2026-04-30', groupBy: 'month', productId: p.id });
    assert.deepEqual(d.series.map((s) => s.period), ['2026-03', '2026-04']);
    assert.equal(d.series[0].RECEIPT.amount, 1000);
    assert.equal(d.series[0].SHIPMENT.amount, 600);
    assert.deepEqual(d.balance, { opening: 0, closing: 6 });
  });
});

describe('Builder і друковані форми', () => {
  before(freshContainer);

  test('builder складає документ і рахує суму прописом', () => {
    const doc = new PrintableDocumentBuilder()
      .setHeader('Видаткова накладна', 'ВН-2026-0001', '01.12.2026')
      .addLine({ sku: 'A', name: 'Товар', unit: 'шт', quantity: 2, price: 1250.5 })
      .build();
    assert.equal(doc.total, 2501);
    assert.equal(doc.totalInWords, "Дві тисячі п'ятсот одна гривня 00 копійок");
    assert.throws(() => new PrintableDocumentBuilder().setHeader('X', '1', 'd').build(), /без рядків/);
  });

  test('сума прописом', () => {
    assert.equal(amountInWords(0), 'Нуль гривень 00 копійок');
    assert.equal(amountInWords(21.01), 'Двадцять одна гривня 01 копійка');
    assert.equal(amountInWords(1234567.89), 'Один мільйон двісті тридцять чотири тисячі п\'ятсот шістдесят сім гривень 89 копійок');
  });

  test('фасад генерує HTML накладної', () => {
    const p = newProduct({ initial_quantity: 5 });
    const doc = c.services.warehouse.listDocuments({})[0];
    const html = c.services.warehouse.printDocument(doc.id);
    assert.match(html, /Прибуткова накладна № ПН-/);
    assert.match(html, new RegExp(p.sku));
  });
});

describe('Пошук без урахування регістру', () => {
  beforeEach(freshContainer);

  test('кирилиця і латиниця знаходяться у будь-якому регістрі', () => {
    newProduct({ sku: 'DRL-1050', name: 'Дриль ударний', initial_quantity: 3 });
    newProduct({ sku: 'gls-01', name: 'Ґрунтовка ЄВРО' });
    const find = (q) => c.services.products.list({ q }).map((p) => p.sku);
    assert.deepEqual(find('дриль'), ['DRL-1050']);
    assert.deepEqual(find('ДРИЛЬ'), ['DRL-1050']);
    assert.deepEqual(find('drl'), ['DRL-1050']);
    assert.deepEqual(find('ґрунтовка євро'), ['gls-01']);
    assert.deepEqual(find('GLS'), ['gls-01']);
    const docs = c.services.warehouse.listDocuments({ q: 'пн-' });
    assert.equal(docs.length, 1);
  });
});

describe('Довідник категорій', () => {
  beforeEach(freshContainer);

  test('категорія обирається з довідника, порожня → «Інше», невідома — помилка', () => {
    assert.equal(newProduct({ category: 'сантехніка' }).category, 'Сантехніка');
    assert.equal(newProduct({ category: '' }).category, 'Інше');
    assert.throws(() => newProduct({ category: 'Космічні кораблі' }), /немає в довіднику/);
    const names = c.services.categories.names();
    assert.equal(names.at(-1), 'Інше');
  });

  test('видалення категорії переносить товари в «Інше»; «Інше» не видаляється', () => {
    const cat = c.services.categories.create({ name: 'Садовий інвентар' }, user);
    const p = newProduct({ category: 'Садовий інвентар' });
    assert.deepEqual(c.services.categories.remove(cat.id, user), { moved: 1 });
    assert.equal(c.services.products.get(p.id).category, 'Інше');
    const other = c.repos.categories.system();
    assert.throws(() => c.services.categories.remove(other.id, user), /не можна видалити/);
    assert.throws(() => c.services.categories.create({ name: 'кріплення' }, user), /вже існує/);
  });
});

describe('Права доступу (RBAC) через REST API', () => {
  let server;
  let base;
  const tokens = {};

  before(async () => {
    freshContainer();
    for (const role of ['admin', 'storekeeper', 'manager']) {
      c.repos.users.insert({ username: role, password_hash: hashPassword('secret1'), full_name: role, role, active: 1 });
    }
    server = createApp(c).listen(0);
    await new Promise((r) => server.once('listening', r));
    base = `http://127.0.0.1:${server.address().port}/api`;
    for (const role of ['admin', 'storekeeper', 'manager']) {
      const r = await fetch(`${base}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: role, password: 'secret1' }) });
      tokens[role] = (await r.json()).token;
    }
  });
  after(() => new Promise((r) => server.close(r)));

  const call = (role, method, path, body) => fetch(base + path, {
    method,
    headers: { Authorization: `Bearer ${tokens[role]}`, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  }).then((r) => r.status);

  test('комірник не додає постачальників і не бачить динаміку та фінансову оцінку', async () => {
    assert.equal(await call('storekeeper', 'POST', '/suppliers', { name: 'Новий' }), 403);
    assert.equal(await call('storekeeper', 'POST', '/counterparties', { name: 'Новий' }), 403);
    assert.equal(await call('storekeeper', 'GET', '/reports/dynamics'), 403);
    assert.equal(await call('storekeeper', 'GET', '/reports/valuation'), 403);
    assert.equal(await call('storekeeper', 'GET', '/reports/stock'), 200);
    assert.equal(await call('storekeeper', 'GET', '/suppliers'), 200);
  });

  test('менеджер веде постачальників і звіти, але не оформлює документи', async () => {
    assert.equal(await call('manager', 'POST', '/suppliers', { name: 'Постачальник М' }), 201);
    assert.equal(await call('manager', 'GET', '/reports/valuation'), 200);
    assert.equal(await call('manager', 'POST', '/documents', { type: 'RECEIPT' }), 403);
    assert.equal(await call('manager', 'POST', '/admin/categories', { name: 'X' }), 403);
  });

  test('огляд не містить фінансових показників для комірника', async () => {
    const r = await fetch(`${base}/reports/dashboard`, { headers: { Authorization: `Bearer ${tokens.storekeeper}` } });
    const d = await r.json();
    assert.equal(d.financial, false);
    assert.equal(d.products.purchaseValue, null);
    assert.equal(d.series, null);
    assert.ok(can('admin', 'categories.manage') && !can('storekeeper', 'partners.manage'));
  });
});

after(() => Database.close());
