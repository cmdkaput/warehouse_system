import { Events } from '../domain/events/EventBus.js';

/** Сервіс сповіщень: зберігає сповіщення в БД і публікує подію для SSE-трансляції. */
export class NotificationService {
  constructor(notificationRepository, eventBus) {
    this.repo = notificationRepository;
    this.bus = eventBus;
  }

  create({ type, severity = 'info', productId = null, message }) {
    const n = this.repo.insert({ type, severity, product_id: productId, message });
    this.bus.publish(Events.NOTIFICATION_CREATED, n);
    return n;
  }

  hasActive(productId, type) {
    return this.repo.hasActive(productId, type);
  }

  resolve(productId, types) {
    this.repo.resolveForProduct(productId, types);
  }

  list(opts) {
    return this.repo.list(opts);
  }

  unreadCount() {
    return this.repo.unreadCount();
  }

  markRead(id) {
    this.repo.markRead(id);
  }

  markAllRead() {
    this.repo.markAllRead();
  }
}
