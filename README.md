# Система складського обліку

Курсова робота з дисципліни «Документування програмного забезпечення та шаблони проектування», **варіант 2 — Система складського обліку**.

Веб-застосунок для обліку товарів на складі: реєстрація товарів, облік руху (надходження, відвантаження, списання), контроль залишків, автоматичні сповіщення про мінімальний запас, формування накладних і актів, облік постачальників і контрагентів, звіти. Побудований на REST-підході, дані зберігаються в БД SQLite, у коді застосовано 9 GoF-патернів.

![Дашборд](docs/screenshots/02-dashboard.png)

## Можливості

| Вимога завдання | Реалізація |
|---|---|
| Реєстрація товарів (назва, артикул, кількість, ціна, постачальник) | Розділ «Товари»: картка товару, закупівельна та відпускна ціни, мінімальний запас, введення початкового залишку |
| Облік руху товарів (надходження, відвантаження, списання) | Прибуткова накладна (ПН), видаткова накладна (ВН), акт списання (АС); скасування документа з поверненням залишків |
| Контроль залишків | Неможливо відвантажити/списати більше, ніж є; статуси «в наявності / нижче мінімуму / немає»; історія руху і графік залишку товару |
| Автоматичне сповіщення про мінімальний запас | Observer `LowStockObserver` створює сповіщення, браузер отримує його миттєво через Server-Sent Events; сповіщення закривається після поповнення |
| Формування накладних і актів | Друковані форми з реквізитами, сумою прописом і підписами (друк / збереження у PDF з браузера) |
| Облік постачальників і контрагентів | Довідники з ЄДРПОУ, контактами, оборотом |
| Звіт «Стан складу на певну дату» | Залишок кожного товару на будь-яку дату в минулому (обчислюється з руху) |
| Звіт «Динаміка руху товарів» | Надходження / відвантаження / списання по днях, тижнях або місяцях, у гривнях або кількості, топ товарів |
| Звіт «Фінансова оцінка товарних залишків» | Три методи оцінки (Strategy): за закупівельною ціною, за ціною продажу, за середньозваженою собівартістю |
| Адмін-частина | Користувачі, матриця прав ролей, довідник категорій, налаштування підприємства, журнал дій (аудит) |

Ролі та права (матриця RBAC у [`src/security/permissions.js`](src/security/permissions.js), перевіряється сервером для кожного запиту):

| Дія | Адміністратор | Комірник | Менеджер |
|---|:-:|:-:|:-:|
| Перегляд товарів, документів, звіт «Стан складу на дату» | ✓ | ✓ | ✓ |
| Реєстрація / редагування товарів | ✓ | ✓ | — |
| Надходження, відвантаження, списання | ✓ | ✓ | — |
| Додавання / редагування постачальників і контрагентів | ✓ | — | ✓ |
| Звіти «Динаміка руху» і «Фінансова оцінка», грошові показники на огляді | ✓ | — | ✓ |
| Скасування документів, видалення довідників, виведення товару з обліку | ✓ | — | — |
| Довідник категорій, користувачі, налаштування, журнал дій | ✓ | — | — |

Категорія товару обирається з довідника (адміністратор веде його в адмін-панелі); якщо жодна не підходить — системна категорія **«Інше»**, яку не можна видалити. Пошук не залежить від регістру (зокрема для кирилиці). Експорт таблиць у CSV.

## Технологічний стек

- **Бекенд:** Node.js 22.13+ (перевірено на 24), Express 5, вбудований модуль `node:sqlite` (SQLite) — без нативних залежностей.
- **Фронтенд:** односторінковий застосунок на чистому JavaScript (ES-модулі), власні SVG-графіки, CSS без фреймворків.
- **Безпека:** паролі — `scrypt` + сіль, токени сесій у БД, перевірка ролей на сервері, екранування виводу.
- **Тести:** вбудований `node:test` (19 тестів патернів і бізнес-логіки).
- **Документація:** Mermaid + власний SVG-генератор Use Case; рендер у PNG через `puppeteer-core` з установленим Chrome/Edge; звіт `.docx` генерується пакетом `docx`.

## Запуск

Потрібен лише **Node.js ≥ 22.13** (<https://nodejs.org>, версія LTS).

```bash
git clone https://github.com/cmdkaput/warehouse_system.git warehouse-system
cd warehouse-system
npm install
npm start
```

Відкрийте <http://localhost:3000>. При першому запуску база `data/warehouse.db` створюється автоматично та заповнюється демонстраційними даними (22 товари, 5 постачальників, 5 контрагентів, ~240 документів за останні 3,5 місяці).

Демо-облікові записи (кнопки є на сторінці входу):

| Логін | Пароль | Роль |
|---|---|---|
| `admin` | `admin123` | Адміністратор |
| `komirnyk` | `store123` | Комірник |
| `manager` | `manager123` | Менеджер |

### Команди

| Команда | Що робить |
|---|---|
| `npm start` | запуск сервера (порт 3000) |
| `npm run dev` | запуск з автоперезапуском при зміні коду |
| `npm run seed` | **перестворити** базу з демо-даними (зупиніть сервер перед цим) |
| `npm test` | автотести |
| `npm run diagrams` | перегенерувати діаграми `docs/diagrams/*.png` |
| `npm run screenshots` | зняти скріншоти інтерфейсу (сервер має працювати) |
| `npm run report` | зібрати звіт курсової `report/Kursova_Variant2.docx` |

Змінні середовища (необов'язкові): `PORT` — порт (за замовчуванням 3000), `DB_FILE` — шлях до файлу БД, `SESSION_TTL_HOURS` — тривалість сесії, `CHROME_PATH` — шлях до Chrome/Edge для скриптів документації.

## Архітектура

Багатошарова архітектура: **SPA → REST API (Express) → прикладний шар (сервіси, фасад) → доменний шар (GoF-патерни) → інфраструктура (репозиторії, SQLite)**. Усі залежності зв'язуються в одному місці — `src/container.js` (Composition Root, Dependency Injection).

![Архітектура](docs/diagrams/architecture.png)

```
src/
├─ server.js, app.js          — точка входу, Express-застосунок
├─ container.js               — Composition Root: створення та зв'язування об'єктів
├─ config/AppConfig.js        — конфігурація «Singleton»
├─ db/                        — Database «Singleton», schema.sql, демо-дані
├─ repositories/              — доступ до таблиць (BaseRepository + нащадки)
├─ domain/
│  ├─ operations/             — StockOperation «Command/Template Method», OperationFactory «Factory Method»
│  ├─ validation/             — ValidationHandler «Chain of Responsibility»
│  ├─ events/                 — EventBus + спостерігачі «Observer»
│  ├─ valuation/              — методи оцінки залишків «Strategy»
│  └─ documents/              — DocumentRenderer «Template Method», PrintableDocumentBuilder «Builder»
├─ services/                  — WarehouseFacade «Facade», ProductService, ReportService, AuthService…
└─ api/                       — REST-маршрути, middleware (автентифікація, ролі, помилки)
public/                       — веб-інтерфейс (SPA)
tests/                        — автотести
docs/                         — діаграми, скріншоти, опис патернів
tools/                        — скрипти діаграм, скріншотів і звіту
```

### GoF-патерни

| Патерн | Де | Навіщо |
|---|---|---|
| Singleton | `AppConfig`, `Database`, `EventBus` | одне підключення до БД, одна конфігурація, одна шина подій |
| Facade | `WarehouseFacade` | одна проста точка входу для контролерів до всієї підсистеми операцій |
| Factory Method | `OperationFactory` | створення потрібної операції за типом документа; нові типи — через `register()` |
| Command | `StockOperation` та підкласи | операція як об'єкт з `execute()` (провести) і `undo()` (скасувати документ) |
| Template Method | `StockOperation.execute()`, `DocumentRenderer.render()` | незмінний алгоритм проведення/друку, кроки уточнюють підкласи |
| Chain of Responsibility | `ValidationHandler` і 8 обробників | послідовна перевірка документа: дата → рядки → кількість → товари → контрагент → залишок |
| Observer | `EventBus`, `LowStockObserver`, `AuditLogObserver`, `SseBroadcastObserver` | сповіщення про мінімальний запас, журнал аудиту, push у браузер — без зв'язності з операціями |
| Strategy | `ValuationStrategy` (3 реалізації) + `ValuationContext` | різні методи фінансової оцінки залишків, вибір під час виконання |
| Builder | `PrintableDocumentBuilder` | покрокове складання друкованої накладної / акта |

Детально: [docs/PATTERNS.md](docs/PATTERNS.md). Діаграма класів з кольоровим позначенням патернів: [docs/diagrams/class-diagram.png](docs/diagrams/class-diagram.png).

## REST API

Усі маршрути, крім входу, вимагають заголовок `Authorization: Bearer <token>`.

| Метод і шлях | Опис |
|---|---|
| `POST /api/auth/login` | вхід → `{token, user}` |
| `POST /api/auth/logout`, `GET /api/auth/me` | вихід, поточний користувач і його дозволи |
| `GET /api/categories` | довідник категорій товарів |
| `GET /api/products?q=&category=&supplierId=&lowStock=1` | список товарів з фільтрами |
| `POST /api/products`, `PUT/DELETE /api/products/:id` | реєстрація / зміна / виведення з обліку |
| `GET /api/products/:id/movements` | історія руху товару |
| `GET/POST /api/suppliers`, `GET/PUT/DELETE /api/suppliers/:id` | постачальники |
| `GET/POST /api/counterparties`, `GET/PUT/DELETE /api/counterparties/:id` | контрагенти |
| `GET /api/documents?type=&status=&from=&to=&q=` | журнал документів |
| `POST /api/documents` | провести документ `{type: RECEIPT\|SHIPMENT\|WRITE_OFF, date, supplierId\|counterpartyId\|reason, lines:[{productId, quantity, price}]}` |
| `GET /api/documents/:id`, `GET /api/documents/:id/print` | документ, друкована форма (HTML) |
| `POST /api/documents/:id/cancel` | скасувати документ |
| `GET /api/reports/stock?date=` | стан складу на дату |
| `GET /api/reports/dynamics?from=&to=&groupBy=day\|week\|month&productId=` | динаміка руху |
| `GET /api/reports/valuation?date=&strategy=purchase\|sale\|average` | фінансова оцінка |
| `GET /api/notifications`, `POST /api/notifications/:id/read`, `GET /api/notifications/stream` | сповіщення, SSE-потік |
| `GET/POST /api/admin/users`, `PUT /api/admin/users/:id`, `GET/PUT /api/admin/settings`, `GET /api/admin/audit`, `GET /api/admin/permissions`, `POST/PUT/DELETE /api/admin/categories` | адмін-частина |

Приклад:

```bash
TOKEN=$(curl -s -X POST localhost:3000/api/auth/login -H "Content-Type: application/json" \
  -d '{"username":"komirnyk","password":"store123"}' | node -pe "JSON.parse(require('fs').readFileSync(0)).token")
curl -s -X POST localhost:3000/api/documents -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"type":"SHIPMENT","counterpartyId":1,"lines":[{"productId":1,"quantity":2}]}'
```

## Документація

- [docs/diagrams/use-case.png](docs/diagrams/use-case.png) — діаграма варіантів використання
- [docs/diagrams/class-diagram.png](docs/diagrams/class-diagram.png) — діаграма класів з GoF-патернами
- [docs/diagrams/sequence-shipment.png](docs/diagrams/sequence-shipment.png) — послідовність проведення відвантаження
- [docs/diagrams/er-diagram.png](docs/diagrams/er-diagram.png) — модель бази даних
- [docs/PATTERNS.md](docs/PATTERNS.md) — опис патернів, GRASP і SOLID
- [docs/screenshots/](docs/screenshots/) — скріншоти інтерфейсу
- `report/Kursova_Variant2.docx` — звіт до курсової роботи
