import { Router } from 'express';
import { ValidationError } from '../errors.js';
import { OperationFactory } from '../domain/operations/OperationFactory.js';
import { ValuationContext } from '../domain/valuation/strategies.js';
import { ROLES } from '../services/AuthService.js';
import { authenticate, requirePermission } from './middleware.js';
import { PERMISSION_LABELS, PERMISSIONS, permissionsOf } from '../security/permissions.js';

const id = (req) => {
  const n = Number(req.params.id);
  if (!Number.isInteger(n) || n <= 0) throw new ValidationError('Некоректний ідентифікатор');
  return n;
};

// Права доступу перевіряються за матрицею RBAC (src/security/permissions.js)
const P = requirePermission;

/**
 * REST API. Контролери (GRASP: Controller) тонкі: розбирають HTTP-запит і делегують
 * роботу сервісам / фасаду, не містячи бізнес-логіки.
 */
export function createApiRouter(c) {
  const { auth, products, categories, suppliers, counterparties, notifications, reports, warehouse } = c.services;
  const api = Router();

  /* ---------- auth (публічні) ---------- */
  api.post('/auth/login', (req, res) => {
    res.json(auth.login(req.body?.username, req.body?.password));
  });

  api.use(authenticate(auth));

  api.post('/auth/logout', (req, res) => {
    auth.logout(req.token);
    res.status(204).end();
  });
  api.get('/auth/me', (req, res) =>
    res.json({ user: req.user, roles: ROLES, permissions: permissionsOf(req.user.role) }),
  );

  /* ---------- товари ---------- */
  api.get('/products', P('products.view'), (req, res) => {
    const { q, category, supplierId, lowStock, includeInactive } = req.query;
    res.json(products.list({ q, category, supplierId, lowStock: lowStock === '1', includeInactive: includeInactive === '1' }));
  });
  api.get('/products/categories', (_req, res) => res.json(products.categories()));
  api.get('/categories', (_req, res) => res.json(categories.list()));
  api.get('/products/:id', (req, res) => res.json(products.get(id(req))));
  api.get('/products/:id/movements', (req, res) =>
    res.json(products.history(id(req), { from: req.query.from, to: req.query.to, type: req.query.type })),
  );
  api.post('/products', P('products.create'), (req, res) =>
    res.status(201).json(warehouse.registerProduct(req.body ?? {}, req.user)),
  );
  api.put('/products/:id', P('products.edit'), (req, res) => res.json(products.update(id(req), req.body ?? {}, req.user)));
  api.delete('/products/:id', P('products.delete'), (req, res) => res.json(products.remove(id(req), req.user)));

  /* ---------- постачальники / контрагенти ---------- */
  for (const [path, service] of [['suppliers', suppliers], ['counterparties', counterparties]]) {
    api.get(`/${path}`, (_req, res) => res.json(service.list()));
    api.get(`/${path}/:id`, (req, res) => res.json(service.get(id(req))));
    api.post(`/${path}`, P('partners.manage'), (req, res) => res.status(201).json(service.create(req.body ?? {}, req.user)));
    api.put(`/${path}/:id`, P('partners.manage'), (req, res) => res.json(service.update(id(req), req.body ?? {}, req.user)));
    api.delete(`/${path}/:id`, P('partners.delete'), (req, res) => {
      service.remove(id(req), req.user);
      res.status(204).end();
    });
  }

  /* ---------- документи (накладні, акти) і рух товарів ---------- */
  api.get('/documents', (req, res) => {
    const { type, status, from, to, q, supplierId, counterpartyId, limit } = req.query;
    res.json(warehouse.listDocuments({ type, status, from, to, q, supplierId, counterpartyId, limit }));
  });
  api.get('/documents/types', (_req, res) => res.json(OperationFactory.types));
  api.get('/documents/:id', (req, res) => res.json(warehouse.getDocument(id(req))));
  api.get('/documents/:id/print', (req, res) => res.type('html').send(warehouse.printDocument(id(req))));
  api.post('/documents', P('documents.create'), (req, res) => {
    const { type, ...payload } = req.body ?? {};
    res.status(201).json(warehouse.postDocument(type, payload, req.user));
  });
  api.post('/documents/:id/cancel', P('documents.cancel'), (req, res) => res.json(warehouse.cancelDocument(id(req), req.user)));

  api.get('/movements', (req, res) => {
    const { productId, type, from, to, limit } = req.query;
    res.json(c.repos.movements.search({ productId, type, from, to, limit: limit ?? 500 }));
  });

  /* ---------- звіти ---------- */
  // Огляд: фінансові показники і динаміка — лише для ролей з доступом до відповідних звітів
  api.get('/reports/dashboard', (req, res) =>
    res.json(reports.dashboard({ financial: permissionsOf(req.user.role).includes('reports.valuation') })),
  );
  api.get('/reports/stock', P('reports.stock'), (req, res) =>
    res.json(reports.stockOnDate(req.query.date || undefined, {
      category: req.query.category, supplierId: req.query.supplierId, hideZero: req.query.hideZero === '1',
    })),
  );
  api.get('/reports/dynamics', P('reports.dynamics'), (req, res) => res.json(reports.dynamics(req.query)));
  api.get('/reports/valuation', P('reports.valuation'), (req, res) =>
    res.json(reports.valuation({
      date: req.query.date || undefined,
      strategy: req.query.strategy || c.repos.settings.get('default_valuation', 'purchase'),
      category: req.query.category,
    })),
  );
  api.get('/reports/valuation/strategies', (_req, res) => res.json(ValuationContext.list()));

  /* ---------- сповіщення ---------- */
  api.get('/notifications', (req, res) =>
    res.json({ items: notifications.list({ unreadOnly: req.query.unread === '1' }), unread: notifications.unreadCount() }),
  );
  api.post('/notifications/read-all', (_req, res) => {
    notifications.markAllRead();
    res.status(204).end();
  });
  api.post('/notifications/:id/read', (req, res) => {
    notifications.markRead(id(req));
    res.status(204).end();
  });
  // Server-Sent Events: миттєве надходження сповіщень у браузер
  api.get('/notifications/stream', (req, res) => {
    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
    res.flushHeaders();
    res.write(`event: hello\ndata: {"unread": ${notifications.unreadCount()}}\n\n`);
    c.sse.addClient(res);
    const ping = setInterval(() => res.write(': ping\n\n'), 25000);
    res.on('close', () => clearInterval(ping));
  });

  /* ---------- адмін-частина ---------- */
  const admin = Router();
  admin.use(P('admin.access'));
  admin.get('/permissions', (_req, res) =>
    res.json({ roles: ROLES, permissions: Object.entries(PERMISSIONS).map(([code, roles]) => ({ code, label: PERMISSION_LABELS[code], roles })) }),
  );
  admin.post('/categories', P('categories.manage'), (req, res) => res.status(201).json(categories.create(req.body ?? {}, req.user)));
  admin.put('/categories/:id', P('categories.manage'), (req, res) => res.json(categories.rename(id(req), req.body ?? {}, req.user)));
  admin.delete('/categories/:id', P('categories.manage'), (req, res) => res.json(categories.remove(id(req), req.user)));
  admin.get('/users', (_req, res) => res.json(auth.listUsers()));
  admin.post('/users', (req, res) => res.status(201).json(auth.createUser(req.body ?? {})));
  admin.put('/users/:id', (req, res) => res.json(auth.updateUser(id(req), req.body ?? {}, req.user)));
  admin.get('/settings', (_req, res) => res.json(c.repos.settings.all()));
  admin.put('/settings', (req, res) => {
    const allowed = ['company_name', 'company_edrpou', 'warehouse_name', 'low_stock_alerts', 'default_valuation'];
    const body = req.body ?? {};
    if (body.default_valuation && !ValuationContext.list().some((s) => s.code === body.default_valuation)) {
      throw new ValidationError('Невідомий метод оцінки');
    }
    for (const k of allowed) if (body[k] !== undefined) c.repos.settings.set(k, String(body[k]).trim());
    c.bus.publish('entity.changed', { action: 'Змінено', entity: 'налаштування', id: 0, userId: req.user.id });
    res.json(c.repos.settings.all());
  });
  admin.get('/audit', (req, res) => res.json(c.repos.audit.list(Number(req.query.limit) || 200)));
  api.use('/admin', admin);

  return api;
}
