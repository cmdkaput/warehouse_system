/** Назви доменних подій. */
export const Events = Object.freeze({
  STOCK_CHANGED: 'stock.changed',
  DOCUMENT_POSTED: 'document.posted',
  DOCUMENT_CANCELLED: 'document.cancelled',
  ENTITY_CHANGED: 'entity.changed',
  NOTIFICATION_CREATED: 'notification.created',
  USER_LOGGED_IN: 'user.logged_in',
});

/**
 * GoF: Observer — абстрактний спостерігач.
 * Конкретні спостерігачі реалізують update(event).
 */
export class Observer {
  /** @param {{name: string, payload: object}} _event */
  update(_event) {
    throw new Error(`${this.constructor.name}.update() is not implemented`);
  }
}

/**
 * GoF: Observer (Subject) + Singleton.
 * Шина подій: сервіси публікують доменні події, спостерігачі (сповіщення про мінімальний
 * запас, журнал аудиту, SSE-трансляція в браузер) реагують незалежно один від одного.
 */
export class EventBus {
  static #instance = null;
  #observers = new Map();

  static getInstance() {
    if (!EventBus.#instance) EventBus.#instance = new EventBus();
    return EventBus.#instance;
  }

  /** Лише для тестів. */
  static reset() {
    EventBus.#instance = null;
  }

  subscribe(eventName, observer) {
    if (!(observer instanceof Observer)) throw new TypeError('observer must extend Observer');
    if (!this.#observers.has(eventName)) this.#observers.set(eventName, new Set());
    this.#observers.get(eventName).add(observer);
    return () => this.unsubscribe(eventName, observer);
  }

  unsubscribe(eventName, observer) {
    this.#observers.get(eventName)?.delete(observer);
  }

  publish(eventName, payload = {}) {
    const event = { name: eventName, payload, at: new Date().toISOString() };
    for (const observer of this.#observers.get(eventName) ?? []) {
      try {
        observer.update(event);
      } catch (err) {
        // Помилка одного спостерігача не повинна ламати інших і основну операцію
        console.error(`[EventBus] ${observer.constructor.name} failed on ${eventName}:`, err);
      }
    }
  }

  listenerCount(eventName) {
    return this.#observers.get(eventName)?.size ?? 0;
  }
}
