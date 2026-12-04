/**
 * Рольова модель доступу (RBAC). Єдина матриця «дозвіл → ролі»:
 * її використовують і REST-маршрути (requirePermission), і веб-інтерфейс
 * (список дозволів приходить у GET /api/auth/me), тож правила не дублюються.
 *
 * GRASP: Information Expert — лише цей модуль знає, хто що може робити.
 * SOLID OCP: нова роль чи дозвіл додається рядком у матриці, без зміни контролерів.
 */
export const PERMISSIONS = Object.freeze({
  'products.view':        ['admin', 'storekeeper', 'manager'],
  'products.create':      ['admin', 'storekeeper'],
  'products.edit':        ['admin', 'storekeeper'],
  'products.delete':      ['admin'],

  'partners.view':        ['admin', 'storekeeper', 'manager'],
  'partners.manage':      ['admin', 'manager'],      // додавання/редагування постачальників і контрагентів
  'partners.delete':      ['admin'],

  'documents.view':       ['admin', 'storekeeper', 'manager'],
  'documents.create':     ['admin', 'storekeeper'],  // надходження, відвантаження, списання
  'documents.cancel':     ['admin'],

  'reports.stock':        ['admin', 'storekeeper', 'manager'],
  'reports.dynamics':     ['admin', 'manager'],
  'reports.valuation':    ['admin', 'manager'],

  'categories.manage':    ['admin'],
  'admin.access':         ['admin'],
});

/** Короткий опис дозволів для сторінки адміністратора та звіту. */
export const PERMISSION_LABELS = Object.freeze({
  'products.view': 'Перегляд товарів і залишків',
  'products.create': 'Реєстрація товарів',
  'products.edit': 'Редагування товарів',
  'products.delete': 'Виведення товару з обліку',
  'partners.view': 'Перегляд постачальників і контрагентів',
  'partners.manage': 'Додавання та редагування постачальників і контрагентів',
  'partners.delete': 'Видалення постачальників і контрагентів',
  'documents.view': 'Перегляд накладних і актів',
  'documents.create': 'Оформлення надходжень, відвантажень, списань',
  'documents.cancel': 'Скасування проведених документів',
  'reports.stock': 'Звіт «Стан складу на дату»',
  'reports.dynamics': 'Звіт «Динаміка руху товарів»',
  'reports.valuation': 'Звіт «Фінансова оцінка залишків»',
  'categories.manage': 'Керування довідником категорій',
  'admin.access': 'Користувачі, налаштування, журнал дій',
});

export const can = (role, permission) => (PERMISSIONS[permission] ?? []).includes(role);

export const permissionsOf = (role) => Object.keys(PERMISSIONS).filter((p) => can(role, p));
