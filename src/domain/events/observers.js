import { Events, Observer } from './EventBus.js';

const fmt = (n) => Number(n).toLocaleString('uk-UA', { maximumFractionDigits: 3 });

/**
 * GoF: Observer (ConcreteObserver).
 * Автоматичне сповіщення про мінімальний запас: реагує на зміну залишку товару.
 * Створює сповіщення, коли залишок опускається нижче мінімуму або до нуля,
 * і закриває їх, коли запас поповнено.
 */
export class LowStockObserver extends Observer {
  /** @param {import('../../services/NotificationService.js').NotificationService} notifications */
  constructor(notifications, settings) {
    super();
    this.notifications = notifications;
    this.settings = settings;
  }

  update({ name, payload }) {
    if (name !== Events.STOCK_CHANGED) return;
    if (this.settings.get('low_stock_alerts', '1') !== '1') return;
    const { product, oldQuantity, newQuantity } = payload;
    const min = Number(product.min_stock);

    if (newQuantity >= min && newQuantity > 0) {
      this.notifications.resolve(product.id, ['LOW_STOCK', 'OUT_OF_STOCK']);
      return;
    }
    if (newQuantity <= 0) {
      if (oldQuantity > 0 || !this.notifications.hasActive(product.id, 'OUT_OF_STOCK')) {
        this.notifications.resolve(product.id, ['LOW_STOCK']);
        this.notifications.create({
          type: 'OUT_OF_STOCK',
          severity: 'danger',
          productId: product.id,
          message: `Товар «${product.name}» (${product.sku}) закінчився на складі. Мінімальний запас: ${fmt(min)} ${product.unit}.`,
        });
      }
      return;
    }
    // 0 < newQuantity < min
    if (!this.notifications.hasActive(product.id, 'LOW_STOCK')) {
      this.notifications.create({
        type: 'LOW_STOCK',
        severity: 'warning',
        productId: product.id,
        message: `Залишок товару «${product.name}» (${product.sku}) — ${fmt(newQuantity)} ${product.unit}, що нижче мінімального запасу ${fmt(min)} ${product.unit}. Рекомендовано замовити поставку.`,
      });
    }
  }
}

/**
 * GoF: Observer (ConcreteObserver). Записує ключові дії користувачів у журнал аудиту.
 */
export class AuditLogObserver extends Observer {
  constructor(auditRepository) {
    super();
    this.audit = auditRepository;
  }

  update({ name, payload }) {
    const map = {
      [Events.DOCUMENT_POSTED]: () => `Проведено документ ${payload.document.number} на суму ${payload.document.total.toFixed(2)} грн`,
      [Events.DOCUMENT_CANCELLED]: () => `Скасовано документ ${payload.document.number}`,
      [Events.ENTITY_CHANGED]: () => `${payload.action}: ${payload.entity} #${payload.id}${payload.label ? ` (${payload.label})` : ''}`,
      [Events.USER_LOGGED_IN]: () => `Вхід у систему (${payload.username})`,
    };
    if (!map[name]) return;
    this.audit.insert({ user_id: payload.userId ?? null, action: name, details: map[name]() });
  }
}

/**
 * GoF: Observer (ConcreteObserver). Пересилає нові сповіщення у відкриті вкладки браузера
 * через Server-Sent Events — користувач бачить попередження миттєво.
 */
export class SseBroadcastObserver extends Observer {
  #clients = new Set();

  addClient(res) {
    this.#clients.add(res);
    res.on('close', () => this.#clients.delete(res));
  }

  get clientCount() {
    return this.#clients.size;
  }

  update({ name, payload }) {
    const data = `event: ${name}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of this.#clients) res.write(data);
  }
}
