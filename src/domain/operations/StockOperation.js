import { ConflictError, ValidationError } from '../../errors.js';
import { Events } from '../events/EventBus.js';
import {
  DocumentDateHandler,
  LinesPresentHandler,
  ProductsExistHandler,
  QuantityAndPriceHandler,
  ValidationHandler,
} from '../validation/handlers.js';

export const round = (n, digits = 3) => Math.round(Number(n) * 10 ** digits) / 10 ** digits;
const todayIso = () => new Date().toLocaleDateString('sv-SE');

/**
 * GoF: Command + Template Method.
 *
 * Command: кожна складська операція (надходження, відвантаження, списання) — об'єкт-команда
 * з методами execute() (провести документ) та undo() (скасувати документ і повернути залишки).
 *
 * Template Method: execute() задає незмінний алгоритм проведення документа:
 *   1) валідація ланцюжком обробників → 2) розрахунок цін і суми → 3) створення документа →
 *   4) зміна залишків і запис руху → 5) формування доменних подій.
 * Підкласи перевизначають лише «примітивні операції»: type, direction, docPrefix,
 * extraValidators(), unitPrice(), documentFields(), afterLine().
 */
export class StockOperation {
  /**
   * @param {object} deps - репозиторії {products, documents, movements, suppliers, counterparties}
   * @param {object} payload - {date, lines:[{productId, quantity, price}], supplierId, counterpartyId, reason, note}
   * @param {{id:number}|null} user
   */
  constructor(deps, payload = {}, user = null) {
    if (new.target === StockOperation) throw new TypeError('StockOperation is abstract');
    this.deps = deps;
    this.user = user;
    this.payload = { ...payload, date: payload.date || todayIso(), lines: payload.lines ?? [] };
  }

  /* ---------- примітивні операції (перевизначаються підкласами) ---------- */
  /** @abstract @returns {'RECEIPT'|'SHIPMENT'|'WRITE_OFF'} */
  get type() { throw new Error('abstract'); }
  /** @abstract @returns {1|-1} */
  get direction() { throw new Error('abstract'); }
  /** @abstract префікс номера документа */
  get docPrefix() { throw new Error('abstract'); }
  /** @abstract назва документа */
  get title() { throw new Error('abstract'); }
  /** @abstract ціна одиниці для рядка */
  unitPrice(_line, _product) { throw new Error('abstract'); }

  /** hook: додаткові правила валідації конкретної операції */
  extraValidators() { return []; }
  /** hook: специфічні поля документа (постачальник / одержувач / причина) */
  documentFields() { return {}; }
  /** hook: дія після проведення рядка */
  afterLine(_product, _line) {}

  /* ---------- шаблонний метод ---------- */
  buildValidationChain() {
    return ValidationHandler.chain(
      new DocumentDateHandler(),
      new LinesPresentHandler(),
      new QuantityAndPriceHandler(),
      new ProductsExistHandler(this.deps.products),
      ...this.extraValidators(),
    );
  }

  execute() {
    const ctx = { payload: this.payload };
    this.buildValidationChain().handle(ctx);

    const lines = this.payload.lines.map((l) => {
      const product = ctx.products.get(Number(l.productId));
      const quantity = round(l.quantity);
      const price = round(this.unitPrice(l, product), 2);
      return { product, quantity, price, sum: round(quantity * price, 2) };
    });
    const total = round(lines.reduce((s, l) => s + l.sum, 0), 2);

    const { documents, products, movements } = this.deps;
    const document = documents.insert({
      number: documents.nextNumber(this.docPrefix, this.payload.date.slice(0, 4)),
      type: this.type,
      doc_date: this.payload.date,
      note: this.payload.note || null,
      total,
      created_by: this.user?.id ?? null,
      ...this.documentFields(),
    });

    const events = [];
    for (const line of lines) {
      const oldQuantity = line.product.quantity;
      const newQuantity = round(oldQuantity + this.direction * line.quantity);
      products.setQuantity(line.product.id, newQuantity);
      movements.insert({
        document_id: document.id,
        product_id: line.product.id,
        type: this.type,
        direction: this.direction,
        quantity: line.quantity,
        price: line.price,
        movement_date: this.payload.date,
        balance_after: newQuantity,
      });
      this.afterLine(line.product, line);
      events.push({
        name: Events.STOCK_CHANGED,
        payload: { product: { ...line.product, quantity: newQuantity }, oldQuantity, newQuantity, userId: this.user?.id },
      });
    }
    events.push({ name: Events.DOCUMENT_POSTED, payload: { document, userId: this.user?.id } });
    return { document, events };
  }

  /** Command.undo(): скасування проведеного документа з поверненням залишків. */
  undo(document) {
    if (document.type !== this.type) throw new Error('Operation type mismatch');
    if (document.status === 'CANCELLED') throw new ConflictError(`Документ ${document.number} вже скасовано`);
    const { documents, products, movements } = this.deps;
    const events = [];

    for (const m of movements.byDocument(document.id)) {
      const product = products.findById(m.product_id);
      const newQuantity = round(product.quantity - m.direction * m.quantity);
      if (newQuantity < 0) {
        throw new ValidationError(
          `Неможливо скасувати ${document.number}: товар «${product.name}» вже використано в інших операціях ` +
            `(на складі ${product.quantity} ${product.unit}, потрібно повернути ${m.quantity})`,
        );
      }
      products.setQuantity(product.id, newQuantity);
      events.push({
        name: Events.STOCK_CHANGED,
        payload: { product: { ...product, quantity: newQuantity }, oldQuantity: product.quantity, newQuantity, userId: this.user?.id },
      });
    }
    movements.markCancelled(document.id);
    const updated = documents.update(document.id, {
      status: 'CANCELLED',
      cancelled_by: this.user?.id ?? null,
      cancelled_at: new Date().toLocaleString('sv-SE').slice(0, 19),
    });
    events.push({ name: Events.DOCUMENT_CANCELLED, payload: { document: updated, userId: this.user?.id } });
    return { document: updated, events };
  }
}
