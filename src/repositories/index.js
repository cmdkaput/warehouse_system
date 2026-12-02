import { likeParam } from '../db/Database.js';
import { BaseRepository } from './BaseRepository.js';

export class ProductRepository extends BaseRepository {
  constructor(db) {
    super(db, 'products', [
      'sku', 'name', 'category', 'unit', 'purchase_price', 'sale_price',
      'quantity', 'min_stock', 'supplier_id', 'description', 'active',
    ]);
  }

  search({ q, category, supplierId, lowStock, includeInactive } = {}) {
    const where = [];
    const params = [];
    if (!includeInactive) where.push('p.active = 1');
    if (q) {
      where.push('(ulower(p.name) LIKE ? OR ulower(p.sku) LIKE ? OR ulower(p.category) LIKE ?)');
      params.push(likeParam(q), likeParam(q), likeParam(q));
    }
    if (category) {
      where.push('p.category = ?');
      params.push(category);
    }
    if (supplierId) {
      where.push('p.supplier_id = ?');
      params.push(supplierId);
    }
    if (lowStock) where.push('p.quantity < p.min_stock');
    return this.db.all(
      `SELECT p.*, s.name AS supplier_name
         FROM products p LEFT JOIN suppliers s ON s.id = p.supplier_id
        ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
        ORDER BY p.name`,
      ...params,
    );
  }

  findDetailed(id) {
    return this.db.get(
      `SELECT p.*, s.name AS supplier_name FROM products p
         LEFT JOIN suppliers s ON s.id = p.supplier_id WHERE p.id = ?`,
      id,
    ) ?? null;
  }

  findBySku(sku) {
    return this.db.get('SELECT * FROM products WHERE sku = ?', sku) ?? null;
  }

  findManyByIds(ids) {
    if (!ids.length) return [];
    return this.db.all(`SELECT * FROM products WHERE id IN (${ids.map(() => '?').join(',')})`, ...ids);
  }

  setQuantity(id, quantity) {
    this.db.run('UPDATE products SET quantity = ? WHERE id = ?', quantity, id);
  }

  countByCategory(name) {
    return this.db.get('SELECT COUNT(*) AS n FROM products WHERE category = ?', name).n;
  }

  renameCategory(from, to) {
    return this.db.run('UPDATE products SET category = ? WHERE category = ?', to, from).changes;
  }

  lowStock() {
    return this.db.all(
      `SELECT p.*, s.name AS supplier_name FROM products p
         LEFT JOIN suppliers s ON s.id = p.supplier_id
        WHERE p.active = 1 AND p.quantity < p.min_stock
        ORDER BY (p.quantity / CASE WHEN p.min_stock = 0 THEN 1 ELSE p.min_stock END)`,
    );
  }
}

export class SupplierRepository extends BaseRepository {
  constructor(db) {
    super(db, 'suppliers', ['name', 'edrpou', 'contact_person', 'phone', 'email', 'address', 'note']);
  }

  listWithStats() {
    return this.db.all(
      `SELECT s.*,
              (SELECT COUNT(*) FROM products p WHERE p.supplier_id = s.id AND p.active = 1) AS products_count,
              (SELECT COALESCE(SUM(d.total), 0) FROM documents d
                 WHERE d.supplier_id = s.id AND d.status = 'POSTED') AS turnover
         FROM suppliers s ORDER BY s.name`,
    );
  }
}

export class CounterpartyRepository extends BaseRepository {
  constructor(db) {
    super(db, 'counterparties', ['name', 'kind', 'edrpou', 'contact_person', 'phone', 'email', 'address', 'note']);
  }

  listWithStats() {
    return this.db.all(
      `SELECT c.*,
              (SELECT COUNT(*) FROM documents d WHERE d.counterparty_id = c.id AND d.status = 'POSTED') AS documents_count,
              (SELECT COALESCE(SUM(d.total), 0) FROM documents d
                 WHERE d.counterparty_id = c.id AND d.status = 'POSTED') AS turnover
         FROM counterparties c ORDER BY c.name`,
    );
  }
}

export class DocumentRepository extends BaseRepository {
  constructor(db) {
    super(db, 'documents', [
      'number', 'type', 'doc_date', 'supplier_id', 'counterparty_id', 'reason', 'note',
      'status', 'total', 'created_by', 'cancelled_by', 'cancelled_at',
    ]);
  }

  #select = `SELECT d.*, s.name AS supplier_name, c.name AS counterparty_name,
                    u.full_name AS author_name,
                    (SELECT COUNT(*) FROM movements m WHERE m.document_id = d.id) AS lines_count
               FROM documents d
               LEFT JOIN suppliers s ON s.id = d.supplier_id
               LEFT JOIN counterparties c ON c.id = d.counterparty_id
               LEFT JOIN users u ON u.id = d.created_by`;

  search({ type, status, from, to, q, supplierId, counterpartyId, limit } = {}) {
    const where = [];
    const params = [];
    if (type) { where.push('d.type = ?'); params.push(type); }
    if (status) { where.push('d.status = ?'); params.push(status); }
    if (from) { where.push('d.doc_date >= ?'); params.push(from); }
    if (to) { where.push('d.doc_date <= ?'); params.push(to); }
    if (supplierId) { where.push('d.supplier_id = ?'); params.push(supplierId); }
    if (counterpartyId) { where.push('d.counterparty_id = ?'); params.push(counterpartyId); }
    if (q) {
      where.push('(ulower(d.number) LIKE ? OR ulower(s.name) LIKE ? OR ulower(c.name) LIKE ? OR ulower(d.reason) LIKE ? OR ulower(d.note) LIKE ?)');
      params.push(...Array(5).fill(likeParam(q)));
    }
    return this.db.all(
      `${this.#select} ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
       ORDER BY d.doc_date DESC, d.id DESC ${limit ? 'LIMIT ' + Number(limit) : ''}`,
      ...params,
    );
  }

  findDetailed(id) {
    return this.db.get(`${this.#select} WHERE d.id = ?`, id) ?? null;
  }

  nextNumber(prefix, year) {
    const row = this.db.get(
      `SELECT number FROM documents WHERE number LIKE ? ORDER BY number DESC LIMIT 1`,
      `${prefix}-${year}-%`,
    );
    const seq = row ? Number(row.number.split('-').pop()) + 1 : 1;
    return `${prefix}-${year}-${String(seq).padStart(4, '0')}`;
  }
}

export class MovementRepository extends BaseRepository {
  constructor(db) {
    super(db, 'movements', [
      'document_id', 'product_id', 'type', 'direction', 'quantity', 'price',
      'movement_date', 'balance_after', 'cancelled',
    ]);
  }

  byDocument(documentId) {
    return this.db.all(
      `SELECT m.*, p.name AS product_name, p.sku, p.unit
         FROM movements m JOIN products p ON p.id = m.product_id
        WHERE m.document_id = ? ORDER BY m.id`,
      documentId,
    );
  }

  search({ productId, type, from, to, limit } = {}) {
    const where = ['1=1'];
    const params = [];
    if (productId) { where.push('m.product_id = ?'); params.push(productId); }
    if (type) { where.push('m.type = ?'); params.push(type); }
    if (from) { where.push('m.movement_date >= ?'); params.push(from); }
    if (to) { where.push('m.movement_date <= ?'); params.push(to); }
    return this.db.all(
      `SELECT m.*, p.name AS product_name, p.sku, p.unit, d.number AS document_number, d.status AS document_status
         FROM movements m
         JOIN products p ON p.id = m.product_id
         JOIN documents d ON d.id = m.document_id
        WHERE ${where.join(' AND ')}
        ORDER BY m.movement_date DESC, m.id DESC ${limit ? 'LIMIT ' + Number(limit) : ''}`,
      ...params,
    );
  }

  markCancelled(documentId) {
    this.db.run('UPDATE movements SET cancelled = 1 WHERE document_id = ?', documentId);
  }
}

export class NotificationRepository extends BaseRepository {
  constructor(db) {
    super(db, 'notifications', ['type', 'severity', 'product_id', 'message', 'is_read', 'resolved']);
  }

  list({ unreadOnly, limit = 100 } = {}) {
    return this.db.all(
      `SELECT n.*, p.name AS product_name, p.sku FROM notifications n
         LEFT JOIN products p ON p.id = n.product_id
        ${unreadOnly ? 'WHERE n.is_read = 0' : ''}
        ORDER BY n.id DESC LIMIT ?`,
      limit,
    );
  }

  unreadCount() {
    return this.count('is_read = 0');
  }

  markRead(id) {
    this.db.run('UPDATE notifications SET is_read = 1 WHERE id = ?', id);
  }

  markAllRead() {
    this.db.run('UPDATE notifications SET is_read = 1 WHERE is_read = 0');
  }

  hasActive(productId, type) {
    return !!this.db.get(
      'SELECT 1 FROM notifications WHERE product_id = ? AND type = ? AND resolved = 0',
      productId, type,
    );
  }

  resolveForProduct(productId, types) {
    this.db.run(
      `UPDATE notifications SET resolved = 1
        WHERE product_id = ? AND resolved = 0 AND type IN (${types.map(() => '?').join(',')})`,
      productId, ...types,
    );
  }
}

export class UserRepository extends BaseRepository {
  constructor(db) {
    super(db, 'users', ['username', 'password_hash', 'full_name', 'role', 'active']);
  }

  findByUsername(username) {
    return this.db.get('SELECT * FROM users WHERE username = ?', username) ?? null;
  }

  listPublic() {
    return this.db.all('SELECT id, username, full_name, role, active, created_at FROM users ORDER BY id');
  }
}

export class SessionRepository {
  constructor(db) {
    this.db = db;
  }

  create(token, userId, expiresAt) {
    this.db.run('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)', token, userId, expiresAt);
  }

  findUser(token) {
    return this.db.get(
      `SELECT u.id, u.username, u.full_name, u.role, u.active, s.expires_at
         FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?`,
      token,
    ) ?? null;
  }

  delete(token) {
    this.db.run('DELETE FROM sessions WHERE token = ?', token);
  }

  deleteForUser(userId) {
    this.db.run('DELETE FROM sessions WHERE user_id = ?', userId);
  }

  purgeExpired(nowIso) {
    this.db.run('DELETE FROM sessions WHERE expires_at < ?', nowIso);
  }
}

export class AuditRepository extends BaseRepository {
  constructor(db) {
    super(db, 'audit_log', ['user_id', 'action', 'details']);
  }

  list(limit = 200) {
    return this.db.all(
      `SELECT a.*, u.full_name AS user_name FROM audit_log a
         LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id DESC LIMIT ?`,
      limit,
    );
  }
}

export class SettingsRepository {
  constructor(db) {
    this.db = db;
  }

  all() {
    return Object.fromEntries(this.db.all('SELECT key, value FROM settings').map((r) => [r.key, r.value]));
  }

  get(key, fallback = null) {
    return this.db.get('SELECT value FROM settings WHERE key = ?', key)?.value ?? fallback;
  }

  set(key, value) {
    this.db.run(
      'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      key, String(value),
    );
  }
}

export class CategoryRepository extends BaseRepository {
  constructor(db) {
    super(db, 'categories', ['name', 'is_system', 'sort_order']);
  }

  /** Категорії в порядку відображення; системна «Інше» завжди остання. */
  list() {
    return this.db.all(
      `SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category = c.name) AS products_count
         FROM categories c ORDER BY c.sort_order, ulower(c.name)`,
    );
  }

  findByName(name) {
    return this.db.get('SELECT * FROM categories WHERE ulower(name) = ?', String(name).toLocaleLowerCase('uk-UA')) ?? null;
  }

  system() {
    return this.db.get('SELECT * FROM categories WHERE is_system = 1 ORDER BY id LIMIT 1');
  }
}
