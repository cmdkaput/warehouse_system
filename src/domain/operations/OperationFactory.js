import { ValidationError } from '../../errors.js';
import { ReceiptOperation, ShipmentOperation, WriteOffOperation } from './operations.js';

/**
 * GoF: Factory Method.
 * Створює потрібну команду складської операції за типом документа, приховуючи від
 * клієнтів (фасаду, контролерів) конкретні класи. Нові типи операцій реєструються через
 * register() без зміни існуючого коду (OCP).
 */
export class OperationFactory {
  static #registry = new Map([
    ['RECEIPT', ReceiptOperation],
    ['SHIPMENT', ShipmentOperation],
    ['WRITE_OFF', WriteOffOperation],
  ]);

  static register(type, OperationClass) {
    OperationFactory.#registry.set(type, OperationClass);
  }

  static get types() {
    return [...OperationFactory.#registry.keys()];
  }

  constructor(deps) {
    this.deps = deps;
  }

  /** Фабричний метод: тип → конкретна команда. */
  create(type, payload, user) {
    const OperationClass = OperationFactory.#registry.get(type);
    if (!OperationClass) throw new ValidationError(`Невідомий тип операції: ${type}`);
    return new OperationClass(this.deps, payload, user);
  }

  /** Відтворює команду для вже проведеного документа (щоб виконати undo). */
  forDocument(document, user) {
    return this.create(document.type, {}, user);
  }
}
