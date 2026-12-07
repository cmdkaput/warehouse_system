# Шаблони проектування в системі складського обліку

Колір у дужках — позначення патерну на [діаграмі класів](diagrams/class-diagram.png).

## Як патерни працюють разом

Центральний сценарій — проведення документа (наприклад, видаткової накладної, див. [діаграму послідовності](diagrams/sequence-shipment.png)):

1. Контролер REST API викликає **Facade** `WarehouseFacade.postDocument()`.
2. Фасад відкриває транзакцію в **Singleton** `Database` і просить **Factory Method** `OperationFactory` створити команду для типу `SHIPMENT`.
3. Команда (**Command**) `ShipmentOperation.execute()` — це **Template Method**: базовий клас задає кроки, підклас лише уточнює напрям руху, ціну та додаткові перевірки.
4. Першим кроком шаблонного методу будується **Chain of Responsibility** валідаторів; будь-яка ланка може зупинити проведення.
5. Після COMMIT фасад публікує доменні події в **Observer**-шину `EventBus` (теж Singleton). `LowStockObserver` перевіряє мінімальний запас і створює сповіщення; `SseBroadcastObserver` миттєво передає його в браузер; `AuditLogObserver` пише журнал.
6. Для друку фасад викликає **Template Method** `DocumentRenderer.render()`, який крок за кроком наповнює **Builder** `PrintableDocumentBuilder`.
7. Звіт «Фінансова оцінка» делегує розрахунок ціни одиниці обраній **Strategy**.

Отже операція скасування (`undo`) — це та сама команда, відтворена фабрикою з документа; події публікуються тільки після успішної транзакції, тому сповіщення ніколи не з'являються для відкоченої операції.

## Опис патернів

### Singleton (рожевий) — `AppConfig`, `Database`, `EventBus`
Застосунок працює з одним файлом SQLite: одне підключення гарантує коректні транзакції (вкладені — через SAVEPOINT). Конструктор захищено приватним токеном — `new Database()` кидає помилку, доступ лише через `getInstance()`. `EventBus` — один на процес, щоб усі сервіси публікували події в ту саму шину.

### Facade (бірюзовий) — `WarehouseFacade`
Контролерам не потрібно знати про фабрику, команди, валідацію, транзакції та події: фасад надає 5 методів (`postDocument`, `cancelDocument`, `registerProduct`, `getDocument`, `printDocument`). Зменшує зв'язність (GRASP Low Coupling).

### Factory Method (коричневий) — `OperationFactory`
Створює команду за типом документа. Реєстр типів відкритий для розширення (`OperationFactory.register('INVENTORY', InventoryOperation)`) без зміни існуючого коду — принцип Open/Closed. Метод `forDocument()` відтворює команду для вже проведеного документа, щоб викликати `undo()`.

### Command (помаранчевий) — `ReceiptOperation`, `ShipmentOperation`, `WriteOffOperation`
Кожна складська операція інкапсульована в об'єкт з `execute()` і `undo()`. Скасування документа — це `undo()`: залишки повертаються, рух позначається скасованим, документ отримує статус CANCELLED. `undo()` надходження неможливе, якщо товар уже відвантажено (залишок став би від'ємним).

### Template Method (жовтий) — `StockOperation`, `DocumentRenderer`
`StockOperation.execute()`: валідація → ціни і сума → документ → зміна залишків і записи руху → події. Підкласи визначають лише «примітивні операції»: `type`, `direction` (+1/−1), `docPrefix`, `unitPrice()`, `extraValidators()`, `documentFields()`, `afterLine()`. Наприклад, `ReceiptOperation.afterLine()` оновлює закупівельну ціну, а `WriteOffOperation.unitPrice()` завжди повертає собівартість.
`DocumentRenderer.render()`: реквізити → заголовок → сторони → рядки → примітки → підписи. Підкласи задають назву документа, сторони і перелік підписів.

### Chain of Responsibility (синій) — `ValidationHandler` + 8 обробників
`DocumentDateHandler → LinesPresentHandler → QuantityAndPriceHandler → ProductsExistHandler → (SupplierRequired | CounterpartyRequired | ReasonRequired) → SufficientStockHandler`. Кожна ланка перевіряє одне правило (SRP) і передає запит далі. Загальна частина ланцюжка однакова, а кожна операція додає свої ланки через `extraValidators()`. На рівні HTTP аналогічний ланцюжок утворюють middleware Express: `authenticate → requireRole → контролер → errorHandler`.

### Observer (зелений) — `EventBus`, `Observer`, `LowStockObserver`, `AuditLogObserver`, `SseBroadcastObserver`
Реалізує вимогу «автоматичне сповіщення про мінімальний запас». Операції нічого не знають про сповіщення — вони лише публікують `stock.changed`. `LowStockObserver` порівнює новий залишок з мінімумом, не дублює активні сповіщення і закриває їх після поповнення. Помилка одного спостерігача не впливає на інших. Нового спостерігача (наприклад, e-mail) можна додати однією підпискою в `container.js`.

### Strategy (фіолетовий) — `ValuationStrategy`, `PurchasePriceStrategy`, `SalePriceStrategy`, `WeightedAverageStrategy`, `ValuationContext`
Звіт «Фінансова оцінка товарних залишків» підтримує три методи: за останньою закупівельною ціною, за ціною продажу (потенційна виручка) і за середньозваженою собівартістю надходжень до дати звіту. Метод обирається користувачем у звіті або в налаштуваннях адміністратора; звіт показує порівняння всіх стратегій.

### Builder (кораловий) — `PrintableDocumentBuilder` → `PrintableDocument`
Друкований документ має багато необов'язкових частин (сторони, примітки, підписи, штамп «Скасовано»). Builder складає їх покроково, перевіряє обов'язкові (номер, рядки) і в `build()` рахує підсумок та суму прописом.

## GRASP і SOLID

- **Controller** — REST-маршрути лише перетворюють HTTP-запити на виклики сервісів.
- **Information Expert** — `ReportService` знає, як агрегувати рух; `StockOperation` — як змінювати залишки; модуль `security/permissions.js` — хто з ролей що може робити (єдина матриця RBAC для сервера та інтерфейсу); `CategoryService` — які категорії допустимі.
- **Pure Fabrication** — репозиторії та `EventBus` не є поняттями предметної області, але знижують зв'язність.
- **Low Coupling / High Cohesion** — шари спілкуються через фасад і події.
- **Creator** — `OperationFactory` створює команди, `PrintableDocumentBuilder` — документи.
- **SRP** — один клас на одне правило валідації, окремі сервіси для звітів, сповіщень, автентифікації.
- **OCP** — нові операції, стратегії оцінки, спостерігачі, дозволи ролей додаються реєстрацією (рядком у матриці), без зміни існуючого коду.
- **LSP** — будь-яку операцію можна виконати/скасувати через базовий `StockOperation`.
- **ISP** — спостерігач реалізує лише `update()`, стратегія — лише `unitValue()`.
- **DIP** — залежності передаються через конструктори; усі об'єкти зв'язуються в `container.js` (Composition Root).
