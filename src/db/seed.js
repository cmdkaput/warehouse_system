import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { hashPassword } from '../services/AuthService.js';

/** Детермінований генератор випадкових чисел — демо-дані однакові при кожному запуску. */
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const DEMO_USERS = [
  { username: 'admin', password: 'admin123', full_name: 'Адміністратор системи', role: 'admin' },
  { username: 'komirnyk', password: 'store123', full_name: 'Петренко Олег Іванович', role: 'storekeeper' },
  { username: 'manager', password: 'manager123', full_name: 'Коваленко Ірина Василівна', role: 'manager' },
];

const SUPPLIERS = [
  { name: 'ТОВ «Будмайстер Захід»', edrpou: '38123456', contact_person: 'Гнатюк Андрій', phone: '+380322450011', email: 'sales@budmaister.ua', address: 'м. Львів, вул. Шевченка, 120' },
  { name: 'ПП «Інструмент-Профі»', edrpou: '40211876', contact_person: 'Мельник Ольга', phone: '+380445901122', email: 'order@instrument-pro.ua', address: 'м. Київ, просп. Перемоги, 67' },
  { name: 'ТОВ «Фарби Карпат»', edrpou: '36547810', contact_person: 'Ткачук Роман', phone: '+380342553344', email: 'info@farby-karpat.ua', address: 'м. Івано-Франківськ, вул. Хоткевича, 46' },
  { name: 'ФОП Савчук В. М.', edrpou: '3012456789', contact_person: 'Савчук Василь', phone: '+380672223344', email: 'savchuk.fop@ukr.net', address: 'м. Луцьк, вул. Рівненська, 12' },
  { name: 'ТОВ «Сантех-Імпорт»', edrpou: '42789012', contact_person: 'Бондар Наталія', phone: '+380577001020', email: 'b2b@santeh-import.ua', address: 'м. Харків, вул. Клочківська, 98' },
];

const COUNTERPARTIES = [
  { name: 'ТОВ «РемБуд Сервіс»', kind: 'customer', edrpou: '39456123', contact_person: 'Литвин Сергій', phone: '+380503334455', email: 'zakupivli@rembud.ua', address: 'м. Львів, вул. Зелена, 147' },
  { name: 'Магазин «Майстер Дім»', kind: 'customer', edrpou: '41567234', contact_person: 'Олійник Марія', phone: '+380631112233', email: 'maister.dim@gmail.com', address: 'м. Стрий, вул. Шевченка, 5' },
  { name: 'ПрАТ «Львівбудпроект»', kind: 'customer', edrpou: '01234567', contact_person: 'Кравець Іван', phone: '+380322976543', email: 'office@lvbp.com.ua', address: 'м. Львів, вул. Степана Бандери, 28' },
  { name: 'ФОП Дорошенко А. П.', kind: 'customer', edrpou: '2987654321', contact_person: 'Дорошенко Андрій', phone: '+380979876543', email: 'doroshenko.ap@ukr.net', address: 'м. Дрогобич, вул. Січових Стрільців, 3' },
  { name: 'Філія «Склад Тернопіль»', kind: 'internal', edrpou: '41234567', contact_person: 'Яремчук Олег', phone: '+380352401010', email: 'ternopil@sklad.ua', address: 'м. Тернопіль, вул. Микулинецька, 116' },
];

// [sku, name, category, unit, purchase, sale, min, supplierIdx, initial]
const PRODUCTS = [
  ['DRL-1050', 'Дриль ударний 1050 Вт', 'Електроінструмент', 'шт', 1850, 2490, 5, 1, 18],
  ['GRD-125', 'Шліфмашина кутова 125 мм', 'Електроінструмент', 'шт', 1420, 1899, 5, 1, 15],
  ['SCR-18V', 'Шуруповерт акумуляторний 18 В', 'Електроінструмент', 'шт', 2650, 3499, 4, 1, 12],
  ['JIG-650', 'Електролобзик 650 Вт', 'Електроінструмент', 'шт', 1290, 1749, 3, 1, 8],
  ['HMR-500', 'Молоток слюсарний 500 г', 'Ручний інструмент', 'шт', 165, 249, 15, 3, 60],
  ['SET-SD12', 'Набір викруток 12 шт', 'Ручний інструмент', 'набір', 340, 499, 10, 3, 40],
  ['TAP-5M', 'Рулетка 5 м', 'Ручний інструмент', 'шт', 95, 159, 20, 3, 80],
  ['SCW-4x40', 'Саморіз по дереву 4×40 (уп. 200 шт)', 'Кріплення', 'уп', 62, 99, 40, 0, 220],
  ['DWL-8x60', 'Дюбель-цвях 8×60 (уп. 100 шт)', 'Кріплення', 'уп', 118, 179, 30, 0, 150],
  ['ANC-M10', 'Анкер клиновий M10×100', 'Кріплення', 'шт', 14.5, 24, 100, 0, 600],
  ['PNT-WH10', 'Фарба інтер\'єрна біла 10 л', 'Фарби та ЛКМ', 'відро', 720, 989, 12, 2, 45],
  ['PNT-FC3', 'Фарба фасадна 3 л', 'Фарби та ЛКМ', 'відро', 410, 579, 10, 2, 30],
  ['PRM-5', 'Ґрунтовка глибокого проникнення 5 л', 'Фарби та ЛКМ', 'каністра', 235, 339, 15, 2, 50],
  ['BRS-50', 'Пензель плаский 50 мм', 'Фарби та ЛКМ', 'шт', 38, 65, 30, 2, 120],
  ['CMT-25', 'Цемент ПЦ-500 25 кг', 'Будівельні суміші', 'мішок', 158, 215, 50, 0, 300],
  ['PLS-30', 'Штукатурка гіпсова 30 кг', 'Будівельні суміші', 'мішок', 265, 349, 30, 0, 140],
  ['TGL-25', 'Клей для плитки 25 кг', 'Будівельні суміші', 'мішок', 210, 289, 30, 0, 160],
  ['MXR-K40', 'Змішувач для кухні', 'Сантехніка', 'шт', 980, 1390, 5, 4, 20],
  ['PPR-20', 'Труба PPR 20 мм (4 м)', 'Сантехніка', 'шт', 74, 115, 40, 4, 200],
  ['VLV-12', 'Кран кульовий 1/2"', 'Сантехніка', 'шт', 128, 189, 20, 4, 90],
  ['GLV-L', 'Рукавиці робочі (пара)', 'Засоби захисту', 'пара', 28, 49, 50, 3, 250],
  ['GGL-01', 'Окуляри захисні', 'Засоби захисту', 'шт', 72, 119, 15, 3, 45],
];

const WRITE_OFF_REASONS = [
  'Пошкодження упаковки під час розвантаження',
  'Брак виробника, виявлений при прийманні',
  'Нестача за результатами інвентаризації',
  'Псування товару (порушення умов зберігання)',
  'Товар використано для господарських потреб складу',
];

const isoDay = (d) => d.toLocaleDateString('sv-SE');

export function seed(container) {
  const { repos, services } = container;
  const rand = rng(20261209);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const between = (a, b) => a + Math.floor(rand() * (b - a + 1));

  const users = DEMO_USERS.map((u) =>
    repos.users.insert({ username: u.username, password_hash: hashPassword(u.password), full_name: u.full_name, role: u.role, active: 1 }),
  );
  const storekeeper = users[1];
  const admin = users[0];

  const suppliers = SUPPLIERS.map((s) => repos.suppliers.insert(s));
  const counterparties = COUNTERPARTIES.map((c) => repos.counterparties.insert(c));
  const products = PRODUCTS.map(([sku, name, category, unit, purchase, sale, min, sIdx]) =>
    services.products.create({
      sku, name, category, unit, purchase_price: purchase, sale_price: sale, min_stock: min, supplier_id: suppliers[sIdx].id,
    }, admin),
  );

  const wh = services.warehouse;
  const start = new Date();
  start.setDate(start.getDate() - 110);

  // День 0: введення початкових залишків — по одній накладній на кожного постачальника
  suppliers.forEach((s, sIdx) => {
    const lines = PRODUCTS.map((p, i) => ({ p, i })).filter(({ p }) => p[7] === sIdx)
      .map(({ p, i }) => ({ productId: products[i].id, quantity: p[8], price: p[4] }));
    if (lines.length) {
      wh.postDocument('RECEIPT', { date: isoDay(start), supplierId: s.id, lines, note: 'Введення початкових залишків' }, storekeeper);
    }
  });

  const current = (pid) => repos.products.findById(pid);
  for (let day = 1; day <= 108; day++) {
    const d = new Date(start);
    d.setDate(d.getDate() + day);
    if (d.getDay() === 0) continue; // неділя — вихідний
    const date = isoDay(d);

    // Відвантаження клієнтам (1–3 накладні на день)
    for (let k = between(1, 3); k > 0; k--) {
      const lines = [];
      const used = new Set();
      for (let n = between(1, 4); n > 0; n--) {
        const idx = Math.floor(rand() * products.length);
        if (used.has(idx)) continue;
        used.add(idx);
        const p = current(products[idx].id);
        const maxQ = Math.floor(p.quantity * 0.35);
        if (maxQ < 1) continue;
        lines.push({ productId: p.id, quantity: between(1, Math.max(1, Math.min(maxQ, Math.ceil(PRODUCTS[idx][8] / 6)))) });
      }
      if (lines.length) wh.postDocument('SHIPMENT', { date, counterpartyId: pick(counterparties).id, lines }, storekeeper);
    }

    // Поповнення запасу: товари, що опустились нижче 1.5 × мінімуму, замовляються у свого постачальника
    if (day % 3 === 0 && day < 100) {
      const bySupplier = new Map();
      products.forEach((prod, i) => {
        const p = current(prod.id);
        if (p.quantity < p.min_stock * 1.5) {
          const list = bySupplier.get(p.supplier_id) ?? [];
          const drift = 1 + (rand() - 0.45) * 0.12; // коливання закупівельної ціни ±6%
          list.push({ productId: p.id, quantity: Math.ceil(PRODUCTS[i][8] * 0.8), price: Math.round(PRODUCTS[i][4] * drift * 100) / 100 });
          bySupplier.set(p.supplier_id, list);
        }
      });
      for (const [supplierId, lines] of bySupplier) wh.postDocument('RECEIPT', { date, supplierId, lines }, storekeeper);
    }

    // Періодичні списання
    if (day % 17 === 0) {
      const p = current(pick(products).id);
      if (p.quantity >= 2) {
        wh.postDocument('WRITE_OFF', { date, reason: pick(WRITE_OFF_REASONS), lines: [{ productId: p.id, quantity: between(1, Math.min(3, p.quantity)) }] }, storekeeper);
      }
    }
  }

  // Останні дні: кілька позицій опускаються нижче мінімуму / закінчуються (для демонстрації сповіщень)
  const today = isoDay(new Date());
  const yesterday = isoDay(new Date(Date.now() - 86400000));
  const drain = (sku, leave, date, cp) => {
    const p = repos.products.findBySku(sku);
    if (p.quantity > leave) {
      wh.postDocument('SHIPMENT', { date, counterpartyId: counterparties[cp].id, lines: [{ productId: p.id, quantity: p.quantity - leave }] }, storekeeper);
    }
  };
  drain('SCR-18V', 2, yesterday, 0);
  drain('PNT-WH10', 7, yesterday, 2);
  drain('ANC-M10', 40, today, 3);
  drain('GGL-01', 0, today, 1);

  // Одна скасована накладна — демонстрація Command.undo()
  const last = wh.postDocument('RECEIPT', {
    date: today, supplierId: suppliers[3].id, note: 'Помилково введено двічі',
    lines: [{ productId: repos.products.findBySku('GLV-L').id, quantity: 50, price: 28 }],
  }, storekeeper);
  wh.cancelDocument(last.id, admin);

  // Старі (вже закриті) сповіщення позначаємо прочитаними
  container.db.run('UPDATE notifications SET is_read = 1 WHERE resolved = 1');
}

export function seedIfEmpty(container) {
  if (container.repos.users.count() > 0) return false;
  console.log('Порожня база даних — заповнюю демонстраційними даними…');
  container.db.transaction(() => seed(container));
  console.log('Демо-дані створено. Користувачі: ' + DEMO_USERS.map((u) => `${u.username}/${u.password}`).join(', '));
  return true;
}

// Запуск як скрипт: npm run seed  (повністю перестворює базу)
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { AppConfig } = await import('../config/AppConfig.js');
  const file = AppConfig.getInstance().dbFile;
  for (const f of [file, `${file}-wal`, `${file}-shm`]) if (fs.existsSync(f)) fs.rmSync(f);
  const { createContainer } = await import('../container.js');
  const container = createContainer();
  seedIfEmpty(container);
  const { Database } = await import('../db/Database.js');
  Database.close();
}
