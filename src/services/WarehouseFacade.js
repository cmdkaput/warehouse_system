import { NotFoundError } from '../errors.js';
import { RENDERERS } from '../domain/documents/renderers.js';

/**
 * GoF: Facade.
 * Єдина спрощена точка входу до підсистеми складських операцій для REST-контролерів.
 * Приховує взаємодію: Factory Method (створення команди) → Chain of Responsibility (валідація)
 * → Command/Template Method (проведення) → транзакція БД → Observer (публікація подій)
 * → Builder/Template Method (друк документа).
 */
export class WarehouseFacade {
  constructor({ db, eventBus, operationFactory, productService, documents, movements, settings }) {
    this.db = db;
    this.bus = eventBus;
    this.factory = operationFactory;
    this.productService = productService;
    this.documents = documents;
    this.movements = movements;
    this.settings = settings;
  }

  /** Виконує зміну в транзакції; події публікуються лише після успішного COMMIT. */
  #commit(fn) {
    const { result, events } = this.db.transaction(fn);
    for (const e of events) this.bus.publish(e.name, e.payload);
    return result;
  }

  /** Провести документ: надходження / відвантаження / списання. */
  postDocument(type, payload, user) {
    return this.#commit(() => {
      const operation = this.factory.create(type, payload, user);
      const { document, events } = operation.execute();
      return { result: this.getDocument(document.id), events };
    });
  }

  /** Скасувати документ (Command.undo) — залишки повертаються. */
  cancelDocument(id, user) {
    return this.#commit(() => {
      const document = this.documents.findById(id);
      if (!document) throw new NotFoundError('Документ');
      const { events } = this.factory.forDocument(document, user).undo(document);
      return { result: this.getDocument(id), events };
    });
  }

  /** Реєстрація товару з необов'язковим введенням початкового залишку (прибуткова накладна). */
  registerProduct(data, user) {
    return this.#commit(() => {
      const product = this.productService.create(data, user);
      const events = [];
      const initial = Number(data.initial_quantity || 0);
      if (initial > 0) {
        const op = this.factory.create('RECEIPT', {
          supplierId: product.supplier_id,
          note: 'Введення початкових залишків при реєстрації товару',
          lines: [{ productId: product.id, quantity: initial, price: product.purchase_price }],
        }, user);
        events.push(...op.execute().events);
      }
      return { result: this.productService.get(product.id), events };
    });
  }

  getDocument(id) {
    const document = this.documents.findDetailed(id);
    if (!document) throw new NotFoundError('Документ');
    return { ...document, lines: this.movements.byDocument(id) };
  }

  listDocuments(filters) {
    return this.documents.search(filters);
  }

  /** Друкована форма накладної / акта (HTML). */
  printDocument(id) {
    const document = this.getDocument(id);
    return RENDERERS[document.type].render(document, document.lines, this.settings.all()).toHtml();
  }
}
