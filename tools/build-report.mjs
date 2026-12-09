// Генерація звіту до курсової роботи: report/Kursova_Variant2.docx
// Запуск: npm run report   (після npm run diagrams і npm run screenshots)
// Дані студента задаються змінними середовища або редагуються у Word після генерації.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AlignmentType, BorderStyle, Document, Footer, HeadingLevel, ImageRun, LevelFormat, Packer, PageBreak,
  PageNumber, PageOrientation, Paragraph, ShadingType, Table, TableCell, TableOfContents, TableRow, TextRun, WidthType,
} from 'docx';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rel = (...p) => path.join(ROOT, ...p);

const STUDENT = {
  name: process.env.STUDENT_NAME || 'Гункін-Шута Даніель',
  group: process.env.STUDENT_GROUP || '____________',
  teacher: process.env.TEACHER_NAME || '____________________',
  department: process.env.DEPARTMENT || 'Кафедра ________________________________',
  github: process.env.GITHUB_URL || 'https://github.com/cmdkaput/warehouse_system',
  year: new Date().getFullYear(),
};

const FONT = 'Times New Roman';
const MONO = 'Consolas';
let fig = 0;
let tab = 0;

/* ---------------- helpers ---------------- */
const run = (text, o = {}) => new TextRun({ text, font: FONT, size: 28, ...o });
const P = (content, o = {}) =>
  new Paragraph({
    alignment: AlignmentType.JUSTIFIED,
    indent: { firstLine: 709 },
    spacing: { line: 360, after: 0 },
    ...o,
    children: (Array.isArray(content) ? content : [content]).map((c) => (typeof c === 'string' ? run(c) : c)),
  });
const center = (text, o = {}, ro = {}) =>
  new Paragraph({ alignment: AlignmentType.CENTER, spacing: { line: 360, after: 0 }, ...o, children: [run(text, ro)] });
const H1 = (text) => new Paragraph({ heading: HeadingLevel.HEADING_1, pageBreakBefore: true, children: [new TextRun(text)] });
const H2 = (text) => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun(text)] });
const bullet = (content) =>
  new Paragraph({
    numbering: { reference: 'bullets', level: 0 },
    alignment: AlignmentType.JUSTIFIED,
    spacing: { line: 360, after: 0 },
    children: (Array.isArray(content) ? content : [content]).map((c) => (typeof c === 'string' ? run(c) : c)),
  });
const b = (t) => run(t, { bold: true });
const i = (t) => run(t, { italics: true });
const code = (t) => run(t, { font: MONO, size: 24 });
const empty = () => new Paragraph({ children: [] });

function pngSize(file) {
  const buf = fs.readFileSync(file);
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), buf };
}

/** Рисунок з підписом «Рисунок N – …». maxW/maxH у пікселях (96 dpi). */
function figure(file, caption, { maxW = 620, maxH = 820 } = {}) {
  const { w, h, buf } = pngSize(file);
  const k = Math.min(maxW / w, maxH / h);
  fig++;
  return [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 120, after: 60 },
      keepNext: true,
      children: [new ImageRun({ type: 'png', data: buf, transformation: { width: Math.round(w * k), height: Math.round(h * k) } })],
    }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 200 }, children: [run(`Рисунок ${fig} – ${caption}`, { size: 26 })] }),
  ];
}

const border = { style: BorderStyle.SINGLE, size: 4, color: '808080' };
const borders = { top: border, bottom: border, left: border, right: border };

/** Таблиця з заголовком «Таблиця N – …». widths — у DXA, сума = ширина тексту. */
function table(caption, header, rows, widths) {
  tab++;
  const total = widths.reduce((a, x) => a + x, 0);
  const cell = (text, w, head, fill) =>
    new TableCell({
      borders,
      width: { size: w, type: WidthType.DXA },
      shading: head ? { fill: 'D9E2F3', type: ShadingType.CLEAR, color: 'auto' } : fill ? { fill, type: ShadingType.CLEAR, color: 'auto' } : undefined,
      margins: { top: 60, bottom: 60, left: 100, right: 100 },
      children: [new Paragraph({ children: [run(String(text), { size: 24, bold: head })] })],
    });
  return [
    new Paragraph({ spacing: { before: 200, after: 60 }, keepNext: true, children: [run(`Таблиця ${tab} – ${caption}`, { size: 26 })] }),
    new Table({
      width: { size: total, type: WidthType.DXA },
      columnWidths: widths,
      rows: [
        new TableRow({ tableHeader: true, children: header.map((h, k) => cell(h, widths[k], true)) }),
        ...rows.map((r) => new TableRow({ children: r.map((c, k) => (typeof c === 'object' && c ? cell(c.text, widths[k], false, c.fill) : cell(c, widths[k]))) })),
      ],
    }),
    empty(),
  ];
}

/** Лістинг коду з файлу (рядки from..to, 1-based). */
function listing(title, file, from = 1, to = Infinity) {
  const lines = fs.readFileSync(rel(file), 'utf8').split('\n').slice(from - 1, to);
  return [
    new Paragraph({ spacing: { before: 200, after: 60 }, keepNext: true, children: [run(`Лістинг: ${title} (${file.replace(/\\/g, '/')})`, { size: 26, italics: true })] }),
    ...lines.map((l) =>
      new Paragraph({
        spacing: { line: 240, after: 0 },
        shading: { fill: 'F3F3F3', type: ShadingType.CLEAR, color: 'auto' },
        children: [new TextRun({ text: l.replace(/\t/g, '  ') || ' ', font: MONO, size: 18 })],
      })),
    empty(),
  ];
}

const lineOf = (file, re) => fs.readFileSync(rel(file), 'utf8').split('\n').findIndex((l) => re.test(l)) + 1;

/* ---------------- зміст звіту ---------------- */
const title = [
  center('МІНІСТЕРСТВО ОСВІТИ І НАУКИ УКРАЇНИ', {}, { bold: true }),
  center('НАЦІОНАЛЬНИЙ УНІВЕРСИТЕТ «ЛЬВІВСЬКА ПОЛІТЕХНІКА»', {}, { bold: true }),
  center(STUDENT.department),
  ...Array(6).fill(0).map(empty),
  center('КУРСОВА РОБОТА', {}, { bold: true, size: 36 }),
  center('з дисципліни «Документування програмного забезпечення та шаблони проектування»'),
  empty(),
  center('на тему:', {}, {}),
  center('«Побудова інформаційної системи складського обліку', {}, { bold: true, size: 32 }),
  center('на основі сучасних методів проектування', {}, { bold: true, size: 32 }),
  center('та розроблення програмного забезпечення»', {}, { bold: true, size: 32 }),
  center('Варіант 2', {}, { size: 28 }),
  ...Array(6).fill(0).map(empty),
  new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { line: 360 }, children: [run('Виконав:', { bold: true })] }),
  new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { line: 360 }, children: [run(`студент групи ${STUDENT.group}`)] }),
  new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { line: 360 }, children: [run(STUDENT.name)] }),
  empty(),
  new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { line: 360 }, children: [run('Перевірив:', { bold: true })] }),
  new Paragraph({ alignment: AlignmentType.RIGHT, spacing: { line: 360 }, children: [run(STUDENT.teacher)] }),
  ...Array(5).fill(0).map(empty),
  center(`Львів – ${STUDENT.year}`),
];

const toc = [
  new Paragraph({ pageBreakBefore: true, alignment: AlignmentType.CENTER, spacing: { after: 240 }, children: [run('ЗМІСТ', { bold: true })] }),
  new TableOfContents('Зміст', { hyperlink: true, headingStyleRange: '1-2' }),
  P([i('(Якщо зміст порожній — у Word натисніть правою кнопкою на ньому → «Оновити поле».)')], { indent: {} }),
];

const task = [
  H1('1. ЗАВДАННЯ'),
  P('Мета роботи – практичне засвоєння методів проектування та розробки програмного забезпечення із використанням технології об’єктно-орієнтованого програмування та шаблонів проектування.'),
  H2('1.1. Індивідуальне завдання (варіант 2 – Система складського обліку)'),
  P('Створити систему для обліку товарів на складі. Основні функції системи:'),
  bullet('реєстрація товарів (назва, артикул, кількість, ціна, постачальник);'),
  bullet('облік руху товарів (надходження, відвантаження, списання);'),
  bullet('контроль залишків на складі;'),
  bullet('автоматичне сповіщення про мінімальний запас;'),
  bullet('можливість формування накладних і актів;'),
  bullet('облік постачальників і контрагентів.'),
  P('Звіти: стан складу на певну дату; динаміка руху товарів; фінансова оцінка товарних залишків.'),
  H2('1.2. Загальні вимоги'),
  bullet('виконати аналіз предметної області та розробити Use Cases діаграму;'),
  bullet('спроектувати архітектуру, ідентифікувати сутності та розробити UML-діаграму класів;'),
  bullet('застосувати GoF-шаблони проектування, продумати їх спільну роботу;'),
  bullet('застосувати сучасні архітектурні стилі, GRASP-патерни, SOLID-принципи;'),
  bullet('зберігати дані в БД; застосувати REST-підхід; реалізувати веб-інтерфейс;'),
  bullet('реалізувати клієнтську та адміністративну частини;'),
  bullet('розмістити проєкт на GitHub з власною історією комітів.'),
  ...table('Відповідність вимог завдання та реалізації', ['Вимога', 'Реалізація в системі'], [
    ['Реєстрація товарів', 'Розділ «Товари»: артикул, назва, категорія з довідника (окремо системна «Інше»), одиниця, закупівельна і відпускна ціни, постачальник, мінімальний запас, початковий залишок'],
    ['Облік руху товарів', 'Документи: прибуткова накладна (ПН), видаткова накладна (ВН), акт списання (АС); скасування з поверненням залишків'],
    ['Контроль залишків', 'Блокування відвантаження/списання понад залишок; статуси товарів; історія руху і графік залишку'],
    ['Сповіщення про мінімальний запас', 'Observer LowStockObserver + миттєва доставка в браузер (Server-Sent Events), закриття після поповнення'],
    ['Накладні і акти', 'Друковані форми з реквізитами, сумою прописом і підписами (друк / PDF)'],
    ['Постачальники і контрагенти', 'Довідники з ЄДРПОУ, контактами, оборотом'],
    ['Звіт «Стан складу на дату»', 'Обчислення залишків на будь-яку дату з журналу руху'],
    ['Звіт «Динаміка руху»', 'Групування по днях / тижнях / місяцях, у гривнях або кількості, топ товарів'],
    ['Звіт «Фінансова оцінка»', 'Три методи оцінки (Strategy), структура за категоріями і постачальниками'],
    ['Адмін-частина', 'Користувачі, матриця прав ролей (RBAC), довідник категорій, налаштування, журнал дій'],
    ['Пошук', 'Без урахування регістру, зокрема для кирилиці (власна SQL-функція ulower)'],
    ['БД, REST, GitHub', 'SQLite, 30+ REST-маршрутів, git-репозиторій з історією комітів'],
  ], [3000, 6355]),
];

const usecase = [
  H1('2. АНАЛІЗ ПРЕДМЕТНОЇ ОБЛАСТІ. USE CASE ДІАГРАМА'),
  P('Склад – підрозділ підприємства, що приймає товар від постачальників, зберігає його та відвантажує контрагентам (покупцям, партнерам, філіям). Кожна зміна кількості товару має бути підтверджена первинним документом: прибутковою накладною при надходженні, видатковою накладною при відвантаженні та актом списання при браку, псуванні чи нестачі. Поточний залишок товару є результатом усіх проведених документів, тому залишок на будь-яку дату можна відновити з журналу руху.'),
  P('Для своєчасного поповнення запасів для кожного товару задається мінімальний запас: коли залишок опускається нижче нього, система має автоматично попередити працівників. Керівництву потрібна аналітика: стан складу на дату, динаміка надходжень і відвантажень та вартісна оцінка залишків.'),
  P('Виділено базового актора «Користувач» і три ролі, пов’язані узагальненням. Права кожної ролі задає єдина матриця дозволів (RBAC), яку перевіряє сервер для кожного REST-запиту:'),
  bullet([b('Користувач'), run(' (будь-яка роль) – входить у систему, переглядає товари, залишки, накладні й акти, друкує документи, формує звіт «Стан складу на дату», отримує сповіщення про мінімальний запас.')]),
  bullet([b('Комірник'), run(' – реєструє товари (категорія обирається з довідника), оформлює надходження, відвантаження та списання. Не може додавати постачальників і контрагентів, не має доступу до звітів «Динаміка руху» і «Фінансова оцінка» та до грошових показників на головній сторінці.')]),
  bullet([b('Менеджер'), run(' – веде облік постачальників і контрагентів, формує звіти «Динаміка руху товарів» і «Фінансова оцінка залишків»; не оформлює документи руху.')]),
  bullet([b('Адміністратор'), run(' – успадковує можливості менеджера і комірника; скасовує проведені документи, веде довідник категорій, керує користувачами, переглядає матрицю прав і журнал дій, налаштовує систему, виводить товари з обліку.')]),
  ...figure(rel('docs/diagrams/use-case.png'), 'Use Case діаграма системи складського обліку'),
  P('Варіанти використання «Оформити відвантаження» та «Оформити списання» включають («include») «Перевірити достатність залишку» – система не дозволить відвантажити більше, ніж є. Усі операції руху та скасування включають «Оновити залишок і записати рух товару». Варіант «Сформувати сповіщення про мінімальний запас» розширює («extend») оновлення залишку: він виконується лише за умови, що залишок опустився нижче мінімуму, і включається у «Отримувати сповіщення».'),
];

const classes = [
  H1('3. ДІАГРАМА КЛАСІВ ТА ШАБЛОНИ ПРОЕКТУВАННЯ'),
  P('На діаграмі класів (рис. 2) показано основні класи системи та зв’язки між ними. Кольором позначено класи, що реалізують GoF-патерни (легенду наведено в таблиці 2). Сірим позначено сервіси та репозиторії.'),
  ...table('Позначення патернів на діаграмі класів', ['Колір', 'Патерн', 'Класи'], [
    [{ text: 'рожевий', fill: 'F8BBD9' }, 'Singleton', 'AppConfig, Database, (EventBus)'],
    [{ text: 'бірюзовий', fill: '80DEEA' }, 'Facade', 'WarehouseFacade'],
    [{ text: 'коричневий', fill: 'BCAAA4' }, 'Factory Method', 'OperationFactory'],
    [{ text: 'помаранчевий', fill: 'FFCC80' }, 'Command', 'ReceiptOperation, ShipmentOperation, WriteOffOperation'],
    [{ text: 'жовтий', fill: 'FFF59D' }, 'Template Method', 'StockOperation, DocumentRenderer та його підкласи'],
    [{ text: 'синій', fill: '90CAF9' }, 'Chain of Responsibility', 'ValidationHandler та 8 обробників'],
    [{ text: 'зелений', fill: 'A5D6A7' }, 'Observer', 'EventBus, Observer, LowStockObserver, AuditLogObserver, SseBroadcastObserver'],
    [{ text: 'фіолетовий', fill: 'CE93D8' }, 'Strategy', 'ValuationContext, ValuationStrategy та 3 стратегії'],
    [{ text: 'кораловий', fill: 'FFAB91' }, 'Builder', 'PrintableDocumentBuilder, PrintableDocument'],
  ], [1700, 2400, 5255]),
];

const PATTERN_TEXT = [
  ['3.1. Singleton', 'Класи AppConfig, Database, EventBus. Система працює з одним файлом БД SQLite, тому одне підключення на процес гарантує коректність транзакцій (вкладені транзакції реалізовано через SAVEPOINT). Конструктор захищено приватним токеном: виклик new Database() кидає помилку, доступ – лише через статичний getInstance(). EventBus також є одиночкою, щоб усі сервіси публікували події в одну шину.'],
  ['3.2. Facade', 'WarehouseFacade надає контролерам REST API п’ять простих методів (postDocument, cancelDocument, registerProduct, getDocument, printDocument), приховуючи взаємодію фабрики, команд, ланцюжка валідації, транзакцій БД, подій і рендерингу документів. Це зменшує зв’язність (GRASP Low Coupling): зміни всередині підсистеми не торкаються контролерів.'],
  ['3.3. Factory Method', 'OperationFactory за типом документа (RECEIPT, SHIPMENT, WRITE_OFF) створює відповідну команду. Реєстр типів відкритий для розширення: новий вид операції (наприклад, інвентаризація) додається викликом OperationFactory.register() без зміни існуючого коду – принцип Open/Closed. Метод forDocument() відтворює команду для вже проведеного документа, щоб виконати його скасування.'],
  ['3.4. Command', 'Кожна складська операція – об’єкт-команда з методами execute() (провести документ) та undo() (скасувати документ). undo() повертає залишки, позначає рух скасованим і змінює статус документа на CANCELLED. Якщо надходження вже частково відвантажене, undo() відхиляється, бо залишок став би від’ємним, а транзакція відкочується.'],
  ['3.5. Template Method', 'StockOperation.execute() задає незмінний алгоритм проведення: валідація → розрахунок цін і суми → створення документа → зміна залишків і запис руху → формування подій. Підкласи перевизначають лише кроки: напрям руху (+1/–1), префікс номера, ціну рядка, додаткові валідатори, поля документа. Так, ReceiptOperation оновлює закупівельну ціну до ціни останньої поставки, а WriteOffOperation завжди оцінює списання за собівартістю. Аналогічно DocumentRenderer.render() визначає порядок складання друкованої форми, а підкласи задають назву, сторони і підписи.'],
  ['3.6. Chain of Responsibility', 'Перевірка документа – ланцюжок обробників: DocumentDateHandler → LinesPresentHandler → QuantityAndPriceHandler → ProductsExistHandler → SupplierRequired / CounterpartyRequired / ReasonRequired → SufficientStockHandler. Кожна ланка перевіряє одне правило (SRP) і передає запит далі або зупиняє його помилкою. Загальна частина ланцюжка спільна, а кожна операція додає свої ланки. На рівні HTTP такий самий ланцюжок утворюють middleware Express: authenticate → requireRole → контролер → errorHandler.'],
  ['3.7. Observer', 'Реалізує вимогу «автоматичне сповіщення про мінімальний запас». Операції лише публікують подію stock.changed у EventBus і нічого не знають про сповіщення. LowStockObserver порівнює новий залишок з мінімумом, створює сповіщення (без дублювання активних) і закриває їх після поповнення. SseBroadcastObserver миттєво передає нове сповіщення у відкриті вкладки браузера, AuditLogObserver записує дії в журнал. Події публікуються лише після успішного COMMIT, тому відкочена операція не породжує сповіщень.'],
  ['3.8. Strategy', 'Звіт «Фінансова оцінка товарних залишків» делегує розрахунок вартості одиниці стратегії: PurchasePriceStrategy (за закупівельною ціною), SalePriceStrategy (за ціною продажу – потенційна виручка), WeightedAverageStrategy (за середньозваженою собівартістю надходжень до дати звіту). Метод обирається користувачем у звіті або адміністратором у налаштуваннях; звіт показує порівняння всіх методів.'],
  ['3.9. Builder', 'PrintableDocumentBuilder покроково складає друкований документ (реквізити, заголовок, сторони, рядки, примітки, підписи, штамп «Скасовано»), перевіряє обов’язкові частини і в build() обчислює підсумок та суму прописом. Рендерери (Template Method) викликають кроки будівельника у визначеному порядку.'],
];

const patterns = [
  ...PATTERN_TEXT.flatMap(([h, t]) => [H2(h), P(t)]),
  H2('3.10. Взаємодія патернів'),
  P('Центральний сценарій – проведення видаткової накладної (рис. 5): контролер викликає фасад; фасад відкриває транзакцію в Database (Singleton) і отримує від фабрики команду ShipmentOperation; шаблонний метод execute() будує і запускає ланцюжок валідаторів; після COMMIT фасад публікує події в EventBus, а спостерігачі формують сповіщення про мінімальний запас і надсилають його в браузер. Для друку фасад викликає шаблонний метод рендерера, який наповнює Builder.'),
  H2('3.11. GRASP та SOLID'),
  bullet([b('Controller'), run(' – REST-маршрути лише перетворюють HTTP-запити на виклики сервісів.')]),
  bullet([b('Information Expert'), run(' – ReportService агрегує рух товарів, StockOperation змінює залишки.')]),
  bullet([b('Pure Fabrication'), run(' – репозиторії та EventBus знижують зв’язність, хоча не є поняттями предметної області.')]),
  bullet([b('Creator'), run(' – OperationFactory створює команди, PrintableDocumentBuilder – документи.')]),
  bullet([b('SRP / OCP'), run(' – одне правило валідації на клас; нові операції, стратегії, спостерігачі додаються реєстрацією.')]),
  bullet([b('LSP / ISP'), run(' – будь-яку операцію можна провести чи скасувати через StockOperation; спостерігач реалізує лише update().')]),
  bullet([b('DIP'), run(' – залежності передаються через конструктори; усі об’єкти зв’язуються в container.js (Composition Root).')]),
];

const arch = [
  H1('4. АРХІТЕКТУРА ТА ДИЗАЙН ЗАСТОСУНКУ'),
  P('Застосовано багатошарову архітектуру (рис. 3): презентаційний шар (односторінковий веб-застосунок у браузері) → REST API (Express) → прикладний шар (сервіси та фасад) → доменний шар (класи з GoF-патернами) → інфраструктура (репозиторії, підключення до SQLite). Кожен шар залежить лише від нижчого; доменний шар не знає про HTTP.'),
  ...figure(rel('docs/diagrams/architecture.png'), 'Архітектура системи', { maxH: 760 }),
  P('Модель бази даних наведено на рис. 4. Таблиця products зберігає поточний залишок для швидкого доступу, а таблиця movements – повний журнал руху з напрямом (+1/–1), ціною і залишком після операції. Звіт «Стан складу на дату» обчислює залишок як суму руху до дати включно, тому дані завжди узгоджені.'),
  ...figure(rel('docs/diagrams/er-diagram.png'), 'ER-діаграма бази даних', { maxH: 760 }),
  ...figure(rel('docs/diagrams/sequence-shipment.png'), 'Діаграма послідовності проведення видаткової накладної', { maxH: 820 }),
];

const stack = [
  H1('5. ТЕХНОЛОГІЧНИЙ СТЕК'),
  ...table('Технології проєкту', ['Частина', 'Технологія', 'Призначення'], [
    ['Бекенд', 'Node.js 22.13+ (JavaScript, ES-модулі)', 'серверне середовище виконання'],
    ['Бекенд', 'Express 5', 'REST API, middleware, роздача статики'],
    ['База даних', 'SQLite (вбудований модуль node:sqlite)', 'зберігання даних, транзакції, зовнішні ключі; не потребує окремого сервера'],
    ['Безпека', 'crypto.scrypt, токени сесій', 'хешування паролів з сіллю, матриця дозволів ролей (RBAC)'],
    ['Фронтенд', 'HTML5, CSS3, JavaScript (SPA без фреймворків)', 'інтерфейс користувача, маршрутизація за hash, власні SVG-графіки'],
    ['Фронтенд', 'Server-Sent Events (EventSource)', 'миттєві сповіщення про мінімальний запас'],
    ['Тестування', 'node:test', '25 автотестів патернів, бізнес-логіки і прав доступу'],
    ['Документація', 'Mermaid, SVG, puppeteer-core, docx', 'діаграми, скріншоти, генерація цього звіту'],
    ['Контроль версій', 'Git, GitHub', 'історія комітів, публікація проєкту'],
  ], [1900, 3400, 4055]),
  P('Вибір вбудованого SQLite дозволяє розгорнути систему однією командою npm install && npm start без встановлення СУБД. Відмова від фронтенд-фреймворків зменшує кількість залежностей та демонструє власну реалізацію маршрутизації, компонентів і графіків.'),
];

const MODULES = [
  ['src/server.js, src/app.js', 'Точка входу: створення контейнера, заповнення демо-даними, запуск Express'],
  ['src/container.js', 'Composition Root: створення репозиторіїв, сервісів, фабрики, фасаду, підписка спостерігачів'],
  ['src/config/AppConfig.js', 'Конфігурація (Singleton)'],
  ['src/db/Database.js, schema.sql, seed.js', 'Підключення до SQLite (Singleton), схема з обмеженнями цілісності, демо-дані'],
  ['src/repositories/', 'BaseRepository і репозиторії таблиць: товари, документи, рух, сповіщення, користувачі тощо'],
  ['src/domain/operations/', 'StockOperation (Command + Template Method), 3 операції, OperationFactory (Factory Method)'],
  ['src/domain/validation/', 'ValidationHandler і 8 обробників (Chain of Responsibility)'],
  ['src/domain/events/', 'EventBus та спостерігачі (Observer)'],
  ['src/domain/valuation/', 'Стратегії фінансової оцінки (Strategy)'],
  ['src/domain/documents/', 'DocumentRenderer (Template Method), PrintableDocumentBuilder (Builder), сума прописом'],
  ['src/services/', 'WarehouseFacade (Facade), ProductService, PartnerService, ReportService, AuthService, NotificationService'],
  ['src/api/', 'REST-маршрути (контролери) і middleware автентифікації, ролей, обробки помилок'],
  ['public/js/', 'SPA: api.js (клієнт REST), app.js (маршрутизатор, макет, SSE), views/* (екрани), charts.js (SVG-графіки)'],
  ['tests/', 'Автотести node:test'],
  ['tools/', 'Генерація діаграм, скріншотів і звіту'],
];

const codeSection = [
  H1('6. ОПИС КОДУ ПРОЄКТУ'),
  ...table('Основні модулі проєкту', ['Модуль', 'Призначення'], MODULES, [3600, 5755]),
  H2('6.1. Проведення документа'),
  P('Метод StockOperation.execute() – шаблонний метод, що проводить документ. Він будує ланцюжок валідації, розраховує суму, створює документ, змінює залишки, записує рух і повертає список доменних подій, які фасад публікує після COMMIT.'),
  ...listing('шаблонний метод execute()', 'src/domain/operations/StockOperation.js',
    lineOf('src/domain/operations/StockOperation.js', /buildValidationChain\(\) \{/),
    lineOf('src/domain/operations/StockOperation.js', /Command.undo\(\)/) - 2),
  P('Конкретні команди перевизначають лише примітивні кроки (лістинг нижче – ShipmentOperation): відвантаження зменшує залишок, вимагає контрагента і перевіряє достатність товару.'),
  ...listing('конкретна команда', 'src/domain/operations/operations.js',
    lineOf('src/domain/operations/operations.js', /Відвантаження товару/), lineOf('src/domain/operations/operations.js', /Списання \(брак/) - 2),
  H2('6.2. Фабрика операцій і фасад'),
  ...listing('Factory Method', 'src/domain/operations/OperationFactory.js', lineOf('src/domain/operations/OperationFactory.js', /export class/)),
  ...listing('Facade: транзакція і публікація подій', 'src/services/WarehouseFacade.js',
    lineOf('src/services/WarehouseFacade.js', /#commit\(fn\)/) - 1, lineOf('src/services/WarehouseFacade.js', /Реєстрація товару/) - 2),
  H2('6.3. Автоматичне сповіщення про мінімальний запас'),
  ...listing('Observer', 'src/domain/events/observers.js', lineOf('src/domain/events/observers.js', /export class LowStockObserver/), lineOf('src/domain/events/observers.js', /export class AuditLogObserver/) - 4),
  H2('6.4. Стратегії фінансової оцінки'),
  ...listing('Strategy', 'src/domain/valuation/strategies.js', lineOf('src/domain/valuation/strategies.js', /export class PurchasePriceStrategy/) - 1, lineOf('src/domain/valuation/strategies.js', /Реєстр стратегій/) - 2),
  H2('6.5. Ланцюжок валідації'),
  ...listing('Chain of Responsibility', 'src/domain/validation/handlers.js', lineOf('src/domain/validation/handlers.js', /export class ValidationHandler/), lineOf('src/domain/validation/handlers.js', /const today/) - 2),
  ...listing('контроль залишків', 'src/domain/validation/handlers.js', lineOf('src/domain/validation/handlers.js', /Контроль залишків/)),
  H2('6.6. REST API'),
  P('Контролери тонкі: розбирають запит і делегують роботу фасаду або сервісам. Права перевіряються middleware requirePermission за єдиною матрицею дозволів RBAC (src/security/permissions.js); той самий перелік дозволів отримує веб-інтерфейс, щоб ховати недоступні дії. Повний перелік маршрутів наведено у файлі README.md.'),
  ...listing('матриця дозволів RBAC', 'src/security/permissions.js', lineOf('src/security/permissions.js', /export const PERMISSIONS/), lineOf('src/security/permissions.js', /^\}\);/)),
  ...listing('маршрути документів', 'src/api/routes.js', lineOf('src/api/routes.js', /документи \(накладні/), lineOf('src/api/routes.js', /api.get\('\/movements'/) - 1),
];

const SHOTS = [
  ['01-login', 'Сторінка входу з демо-обліковими записами'],
  ['02-dashboard', 'Огляд складу: ключові показники, рух за 30 днів, контроль мінімального запасу'],
  ['03-products', 'Реєстр товарів із фільтрами та статусами залишків'],
  ['04-product-card', 'Картка товару: динаміка залишку та історія руху'],
  ['05-product-form', 'Реєстрація нового товару'],
  ['06-documents', 'Журнал накладних і актів'],
  ['08-receipt-form', 'Оформлення прибуткової накладної'],
  ['07-shipment-error', 'Контроль залишків: спроба відвантажити більше, ніж є на складі'],
  ['09-document', 'Перегляд проведеної видаткової накладної'],
  ['10-print-invoice', 'Друкована форма видаткової накладної'],
  ['11-suppliers', 'Довідник постачальників'],
  ['12-counterparties', 'Довідник контрагентів'],
  ['13-report-stock', 'Звіт «Стан складу на дату»'],
  ['14-report-dynamics', 'Звіт «Динаміка руху товарів»'],
  ['15-report-valuation', 'Звіт «Фінансова оцінка товарних залишків» з порівнянням стратегій'],
  ['16-notifications', 'Автоматичні сповіщення про мінімальний запас'],
  ['17-admin-users', 'Адмін-частина: користувачі та ролі'],
  ['18-admin-settings', 'Адмін-частина: налаштування системи'],
  ['19-admin-audit', 'Адмін-частина: журнал дій користувачів'],
  ['23-admin-permissions', 'Адмін-частина: матриця прав доступу ролей'],
  ['24-admin-categories', 'Адмін-частина: довідник категорій товарів (системна категорія «Інше»)'],
  ['20-manager-view', 'Інтерфейс менеджера – немає оформлення документів, але є ведення постачальників'],
  ['25-storekeeper-view', 'Інтерфейс комірника – без фінансових звітів і грошових показників'],
  ['26-storekeeper-denied', 'Комірник відкрив звіт «Фінансова оцінка» за прямим посиланням – доступ заборонено'],
  ['21-db-schema', 'База даних SQLite: таблиці, структура та зовнішні ключі'],
  ['22-db-data', 'База даних SQLite: фрагменти даних'],
];

const results = [
  H1('7. РЕЗУЛЬТАТИ'),
  P('Нижче наведено знімки екрана основних функцій системи. Демонстраційні дані (22 товари, 5 постачальників, 5 контрагентів, близько 240 документів за 3,5 місяці) генеруються автоматично під час першого запуску через ті самі класи фасаду та команд, що й робота користувача.'),
  ...SHOTS.flatMap(([f, c]) => figure(rel('docs/screenshots', `${f}.png`), c, { maxH: 700 })),
  H2('7.1. Тестування'),
  P('Коректність патернів і бізнес-правил перевіряють 25 автотестів (команда npm test): єдиність екземплярів Singleton, створення команд фабрикою, проведення і скасування документів, відкат транзакції при помилці, порядок ланок ланцюжка валідації, створення та закриття сповіщень про мінімальний запас, публікація подій лише після COMMIT, результати трьох стратегій оцінки, звіти на дату і за період, сума прописом, пошук без урахування регістру, довідник категорій і права доступу ролей через REST API (код 403). Усі тести проходять успішно.'),
];

let commits = [];
try {
  commits = execSync('git log --reverse --format=%h%x09%ad%x09%s --date=short', { cwd: ROOT, encoding: 'utf8' })
    .trim().split('\n').filter(Boolean).map((l) => l.split('\t'));
} catch { /* git недоступний */ }

const github = [
  H1('8. РОЗМІЩЕННЯ ПРОЄКТУ НА GITHUB'),
  P([run('Посилання на репозиторій: '), b(STUDENT.github)]),
  P('У корені репозиторію знаходиться файл README.md з детальним описом розгортання. Коротко:'),
  bullet([code('git clone ' + STUDENT.github)]),
  bullet([code('cd warehouse-system && npm install')]),
  bullet([code('npm start'), run(' – відкрити http://localhost:3000 (вхід: admin / admin123)')]),
  P('Для запуску потрібен лише Node.js версії 22.13 або новішої; база даних створюється і заповнюється автоматично.'),
  ...(commits.length ? table('Історія комітів', ['Коміт', 'Дата', 'Опис'], commits, [1300, 1500, 6555]) : []),
];

const conclusions = [
  H1('ВИСНОВКИ'),
  P('У курсовій роботі спроектовано та реалізовано інформаційну систему складського обліку, що виконує всі функції варіанта 2: реєстрацію товарів, облік надходжень, відвантажень і списань, контроль залишків, автоматичні сповіщення про мінімальний запас, формування накладних і актів, облік постачальників і контрагентів, а також три звіти – стан складу на дату, динаміку руху та фінансову оцінку залишків.'),
  P('Проведено аналіз предметної області та побудовано Use Case діаграму, діаграму класів, архітектурну схему, ER-модель і діаграму послідовності. У коді застосовано дев’ять GoF-патернів (Singleton, Facade, Factory Method, Command, Template Method, Chain of Responsibility, Observer, Strategy, Builder), які працюють разом у сценарії проведення документа; дотримано принципів GRASP і SOLID.'),
  P('Застосунок побудовано за REST-підходом, дані зберігаються в БД SQLite з обмеженнями цілісності і транзакціями. Реалізовано клієнтську частину для комірника і менеджера та адміністративну частину для керування користувачами, налаштуваннями і перегляду журналу дій. Коректність перевірено автотестами; проєкт розміщено в git-репозиторії з історією комітів і інструкцією розгортання.'),
  H1('СПИСОК ВИКОРИСТАНИХ ДЖЕРЕЛ'),
  ...[
    'Gamma E., Helm R., Johnson R., Vlissides J. Design Patterns: Elements of Reusable Object-Oriented Software. – Addison-Wesley, 1994. – 395 p.',
    'Larman C. Applying UML and Patterns: An Introduction to Object-Oriented Analysis and Design and Iterative Development. – 3rd ed. – Prentice Hall, 2004. – 736 p.',
    'Martin R. C. Clean Architecture: A Craftsman’s Guide to Software Structure and Design. – Prentice Hall, 2017. – 432 p.',
    'Fowler M. UML Distilled: A Brief Guide to the Standard Object Modeling Language. – 3rd ed. – Addison-Wesley, 2003. – 208 p.',
    'Node.js Documentation. – URL: https://nodejs.org/docs/latest/api/',
    'Express 5 Documentation. – URL: https://expressjs.com/',
    'SQLite Documentation. – URL: https://www.sqlite.org/docs.html',
    'Refactoring.Guru. Design Patterns. – URL: https://refactoring.guru/design-patterns',
  ].map((t) => new Paragraph({ numbering: { reference: 'sources', level: 0 }, spacing: { line: 360 }, alignment: AlignmentType.JUSTIFIED, children: [run(t)] })),
];

/* ---------------- документ ---------------- */
const footer = new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT], font: FONT, size: 24 })] })] });
const portrait = { page: { size: { width: 11906, height: 16838 }, margin: { top: 1134, bottom: 1134, left: 1701, right: 850 } } };
const landscape = { page: { size: { width: 11906, height: 16838, orientation: PageOrientation.LANDSCAPE }, margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } } };

const doc = new Document({
  creator: STUDENT.name,
  title: 'Курсова робота – Система складського обліку',
  features: { updateFields: true },
  styles: {
    default: { document: { run: { font: FONT, size: 28 } } },
    paragraphStyles: [
      { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { size: 32, bold: true, font: FONT }, paragraph: { alignment: AlignmentType.CENTER, spacing: { before: 240, after: 240 }, outlineLevel: 0 } },
      { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true,
        run: { size: 28, bold: true, font: FONT }, paragraph: { spacing: { before: 240, after: 120 }, indent: { firstLine: 709 }, outlineLevel: 1, keepNext: true } },
    ],
  },
  numbering: {
    config: [
      { reference: 'bullets', levels: [{ level: 0, format: LevelFormat.BULLET, text: '–', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 1069, hanging: 360 } } } }] },
      { reference: 'sources', levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 709, hanging: 425 } } } }] },
    ],
  },
  sections: [
    { properties: portrait, children: title },
    { properties: portrait, footers: { default: footer }, children: [...toc, ...task, ...usecase, ...classes] },
    {
      properties: landscape,
      footers: { default: footer },
      children: figure(rel('docs/diagrams/class-diagram.png'), 'Діаграма класів системи з позначенням GoF-патернів', { maxW: 940, maxH: 560 }),
    },
    { properties: portrait, footers: { default: footer }, children: [...patterns, ...arch, ...stack, ...codeSection, ...results, ...github, ...conclusions] },
  ],
});

fs.mkdirSync(rel('report'), { recursive: true });
const out = rel('report', 'Kursova_Variant2.docx');
fs.writeFileSync(out, await Packer.toBuffer(doc));
console.log(`✔ ${path.relative(ROOT, out)} (рисунків: ${fig}, таблиць: ${tab})`);
