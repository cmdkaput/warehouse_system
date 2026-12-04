import { AppConfig } from './config/AppConfig.js';
import { Database } from './db/Database.js';
import { EventBus, Events } from './domain/events/EventBus.js';
import { AuditLogObserver, LowStockObserver, SseBroadcastObserver } from './domain/events/observers.js';
import { OperationFactory } from './domain/operations/OperationFactory.js';
import {
  AuditRepository, CounterpartyRepository, DocumentRepository, MovementRepository, NotificationRepository,
  CategoryRepository, ProductRepository, SessionRepository, SettingsRepository, SupplierRepository, UserRepository,
} from './repositories/index.js';
import { AuthService } from './services/AuthService.js';
import { CategoryService, PartnerService, ProductService } from './services/CatalogService.js';
import { NotificationService } from './services/NotificationService.js';
import { ReportService } from './services/ReportService.js';
import { WarehouseFacade } from './services/WarehouseFacade.js';

export const DEFAULT_SETTINGS = {
  company_name: 'ТОВ «Складська логістика»',
  company_edrpou: '41234567',
  warehouse_name: 'Центральний склад, м. Львів, вул. Городоцька, 174',
  low_stock_alerts: '1',
  default_valuation: 'purchase',
};

/**
 * Composition Root: тут (і лише тут) створюються всі об'єкти та зв'язуються залежності.
 * Решта класів отримують залежності через конструктор (Dependency Injection, SOLID-DIP).
 */
export function createContainer() {
  const config = AppConfig.getInstance();
  const db = Database.getInstance();
  const bus = EventBus.getInstance();

  const repos = {
    products: new ProductRepository(db),
    suppliers: new SupplierRepository(db),
    counterparties: new CounterpartyRepository(db),
    documents: new DocumentRepository(db),
    movements: new MovementRepository(db),
    notifications: new NotificationRepository(db),
    users: new UserRepository(db),
    sessions: new SessionRepository(db),
    audit: new AuditRepository(db),
    settings: new SettingsRepository(db),
    categories: new CategoryRepository(db),
  };

  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) {
    if (repos.settings.get(k) === null) repos.settings.set(k, v);
  }

  const notificationService = new NotificationService(repos.notifications, bus);
  const categoryService = new CategoryService(repos.categories, repos.products, bus, db);
  const productService = new ProductService(repos.products, repos.suppliers, repos.movements, bus, categoryService);
  const supplierService = new PartnerService(repos.suppliers, bus, {
    entity: 'постачальник',
    label: 'Постачальника',
    canDelete: (id) =>
      repos.products.count('supplier_id = ?', id) || repos.documents.count('supplier_id = ?', id)
        ? 'Постачальник використовується в товарах або документах — видалення неможливе'
        : null,
  });
  const counterpartyService = new PartnerService(repos.counterparties, bus, {
    entity: 'контрагент',
    label: 'Контрагента',
    canDelete: (id) =>
      repos.documents.count('counterparty_id = ?', id)
        ? 'Контрагент використовується в документах — видалення неможливе'
        : null,
  });

  const operationFactory = new OperationFactory({
    products: repos.products,
    documents: repos.documents,
    movements: repos.movements,
    suppliers: repos.suppliers,
    counterparties: repos.counterparties,
  });

  const facade = new WarehouseFacade({
    db,
    eventBus: bus,
    operationFactory,
    productService,
    documents: repos.documents,
    movements: repos.movements,
    settings: repos.settings,
  });

  const authService = new AuthService(repos.users, repos.sessions, bus, config);
  const reportService = new ReportService(db);

  // Підписка спостерігачів (Observer)
  const sse = new SseBroadcastObserver();
  const lowStock = new LowStockObserver(notificationService, repos.settings);
  const audit = new AuditLogObserver(repos.audit);
  bus.subscribe(Events.STOCK_CHANGED, lowStock);
  bus.subscribe(Events.DOCUMENT_POSTED, audit);
  bus.subscribe(Events.DOCUMENT_CANCELLED, audit);
  bus.subscribe(Events.ENTITY_CHANGED, audit);
  bus.subscribe(Events.USER_LOGGED_IN, audit);
  bus.subscribe(Events.NOTIFICATION_CREATED, sse);
  bus.subscribe(Events.DOCUMENT_POSTED, sse);
  bus.subscribe(Events.DOCUMENT_CANCELLED, sse);

  return {
    config, db, bus, repos, sse,
    services: {
      auth: authService,
      products: productService,
      categories: categoryService,
      suppliers: supplierService,
      counterparties: counterpartyService,
      notifications: notificationService,
      reports: reportService,
      warehouse: facade,
    },
  };
}
