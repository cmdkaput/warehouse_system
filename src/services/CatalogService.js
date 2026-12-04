import { ConflictError, NotFoundError, ValidationError } from '../errors.js';
import { Events } from '../domain/events/EventBus.js';

const str = (v) => (v === undefined || v === null ? undefined : String(v).trim() || null);

/**
 * Довідники постачальників і контрагентів. Один клас обслуговує обидві сутності:
 * відмінності задаються параметрами (назва сутності, правило перевірки видалення).
 */
export class PartnerService {
  constructor(repository, eventBus, { entity, label, canDelete }) {
    this.repo = repository;
    this.bus = eventBus;
    this.entity = entity;
    this.label = label;
    this.canDelete = canDelete;
  }

  list() {
    return this.repo.listWithStats();
  }

  get(id) {
    const row = this.repo.findById(id);
    if (!row) throw new NotFoundError(this.label);
    return row;
  }

  #clean(data, partial) {
    const out = {};
    for (const key of this.repo.columns) {
      if (data[key] !== undefined) out[key] = str(data[key]);
    }
    if (!partial || out.name !== undefined) {
      if (!out.name) throw new ValidationError('Назва обов\'язкова');
    }
    if (out.edrpou && !/^\d{8,10}$/.test(out.edrpou)) throw new ValidationError('Код ЄДРПОУ/ІПН: 8–10 цифр');
    if (out.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(out.email)) throw new ValidationError('Некоректний e-mail');
    if (out.kind === null) delete out.kind;
    if (out.kind && !['customer', 'partner', 'internal'].includes(out.kind)) throw new ValidationError('Невідомий тип контрагента');
    return out;
  }

  create(data, user) {
    const row = this.repo.insert(this.#clean(data, false));
    this.bus.publish(Events.ENTITY_CHANGED, { action: 'Створено', entity: this.entity, id: row.id, label: row.name, userId: user?.id });
    return row;
  }

  update(id, data, user) {
    this.get(id);
    const row = this.repo.update(id, this.#clean(data, true));
    this.bus.publish(Events.ENTITY_CHANGED, { action: 'Змінено', entity: this.entity, id, label: row.name, userId: user?.id });
    return row;
  }

  remove(id, user) {
    const row = this.get(id);
    const reason = this.canDelete(id);
    if (reason) throw new ConflictError(reason);
    this.repo.delete(id);
    this.bus.publish(Events.ENTITY_CHANGED, { action: 'Видалено', entity: this.entity, id, label: row.name, userId: user?.id });
  }
}

/** Реєстрація та редагування товарів (без зміни кількості — вона змінюється лише документами). */
export class ProductService {
  constructor(productRepository, supplierRepository, movementRepository, eventBus, categoryService) {
    this.categoriesSvc = categoryService;
    this.products = productRepository;
    this.suppliers = supplierRepository;
    this.movements = movementRepository;
    this.bus = eventBus;
  }

  list(filters) {
    return this.products.search(filters);
  }

  get(id) {
    const p = this.products.findDetailed(id);
    if (!p) throw new NotFoundError('Товар');
    return p;
  }

  categories() {
    return this.categoriesSvc.names();
  }

  history(id, filters = {}) {
    this.get(id);
    return this.movements.search({ ...filters, productId: id });
  }

  validate(data, partial, currentId = null) {
    const out = {};
    const num = (key, label) => {
      if (data[key] === undefined || data[key] === '') return;
      const v = Number(data[key]);
      if (!Number.isFinite(v) || v < 0) throw new ValidationError(`${label}: невід'ємне число`);
      out[key] = Math.round(v * 1000) / 1000;
    };
    for (const k of ['sku', 'name', 'category', 'unit', 'description']) {
      if (data[k] !== undefined) out[k] = String(data[k] ?? '').trim();
    }
    if (!partial || out.sku !== undefined) {
      if (!out.sku) throw new ValidationError('Артикул обов\'язковий');
      if (!/^[\p{L}\p{N}._\-/]{2,40}$/u.test(out.sku)) throw new ValidationError('Артикул: 2–40 символів без пробілів');
      const existing = this.products.findBySku(out.sku);
      if (existing && existing.id !== currentId) throw new ConflictError(`Артикул ${out.sku} вже використовується`);
    }
    if (!partial || out.name !== undefined) {
      if (!out.name) throw new ValidationError('Назва товару обов\'язкова');
    }
    // Категорію обирають лише з довідника; порожня → системна «Інше»
    if (out.category !== undefined || !partial) out.category = this.categoriesSvc.resolve(out.category);
    if (out.unit === '') out.unit = 'шт';
    num('purchase_price', 'Закупівельна ціна');
    num('sale_price', 'Ціна продажу');
    num('min_stock', 'Мінімальний запас');
    if (data.supplier_id !== undefined) {
      const sid = Number(data.supplier_id);
      if (!sid || !this.suppliers.findById(sid)) throw new ValidationError('Оберіть постачальника');
      out.supplier_id = sid;
    } else if (!partial) {
      throw new ValidationError('Оберіть постачальника');
    }
    if (data.active !== undefined) out.active = data.active ? 1 : 0;
    return out;
  }

  create(data, user) {
    const row = this.products.insert({ ...this.validate(data, false), quantity: 0 });
    this.bus.publish(Events.ENTITY_CHANGED, { action: 'Створено', entity: 'товар', id: row.id, label: row.name, userId: user?.id });
    return row;
  }

  update(id, data, user) {
    const before = this.get(id);
    const row = this.products.update(id, this.validate(data, true, id));
    this.bus.publish(Events.ENTITY_CHANGED, { action: 'Змінено', entity: 'товар', id, label: row.name, userId: user?.id });
    // Мінімальний запас змінено → переоцінюємо стан (LowStockObserver)
    if (row.min_stock !== before.min_stock) {
      this.bus.publish(Events.STOCK_CHANGED, { product: row, oldQuantity: row.quantity, newQuantity: row.quantity, userId: user?.id });
    }
    return row;
  }

  /** Товар з історією руху не видаляється фізично — лише виводиться з обліку. */
  remove(id, user) {
    const p = this.get(id);
    if (this.movements.count('product_id = ?', id) > 0) {
      this.products.update(id, { active: 0 });
      this.bus.publish(Events.ENTITY_CHANGED, { action: 'Виведено з обліку', entity: 'товар', id, label: p.name, userId: user?.id });
      return { deactivated: true };
    }
    this.products.delete(id);
    this.bus.publish(Events.ENTITY_CHANGED, { action: 'Видалено', entity: 'товар', id, label: p.name, userId: user?.id });
    return { deleted: true };
  }
}

/**
 * Довідник категорій товарів. Категорія товару обирається зі списку;
 * системна категорія «Інше» існує завжди і приймає товари з видалених категорій.
 */
export class CategoryService {
  constructor(categoryRepository, productRepository, eventBus, db) {
    this.repo = categoryRepository;
    this.products = productRepository;
    this.bus = eventBus;
    this.db = db;
  }

  list() {
    return this.repo.list();
  }

  names() {
    return this.repo.list().map((c) => c.name);
  }

  get fallback() {
    return this.repo.system()?.name ?? 'Інше';
  }

  /** Повертає точну назву категорії з довідника або кидає ValidationError. */
  resolve(name) {
    const value = str(name);
    if (!value) return this.fallback;
    const row = this.repo.findByName(value);
    if (!row) throw new ValidationError(`Категорії «${value}» немає в довіднику. Оберіть зі списку або «${this.fallback}»`);
    return row.name;
  }

  #name(data) {
    const name = str(data?.name);
    if (!name) throw new ValidationError('Вкажіть назву категорії');
    if (name.length > 60) throw new ValidationError('Назва категорії: до 60 символів');
    return name;
  }

  create(data, user) {
    const name = this.#name(data);
    if (this.repo.findByName(name)) throw new ConflictError(`Категорія «${name}» вже існує`);
    const max = this.db.get('SELECT COALESCE(MAX(sort_order), 0) AS m FROM categories WHERE is_system = 0').m;
    const row = this.repo.insert({ name, is_system: 0, sort_order: max + 10 });
    this.bus.publish(Events.ENTITY_CHANGED, { action: 'Створено', entity: 'категорію', id: row.id, label: name, userId: user?.id });
    return row;
  }

  rename(id, data, user) {
    const row = this.repo.findById(id);
    if (!row) throw new NotFoundError('Категорія');
    if (row.is_system) throw new ConflictError(`Системну категорію «${row.name}» не можна перейменувати`);
    const name = this.#name(data);
    const clash = this.repo.findByName(name);
    if (clash && clash.id !== id) throw new ConflictError(`Категорія «${name}» вже існує`);
    this.db.transaction(() => {
      this.repo.update(id, { name });
      this.products.renameCategory(row.name, name);
    });
    this.bus.publish(Events.ENTITY_CHANGED, { action: 'Змінено', entity: 'категорію', id, label: name, userId: user?.id });
    return this.repo.findById(id);
  }

  /** Видалення категорії: її товари переносяться в «Інше». */
  remove(id, user) {
    const row = this.repo.findById(id);
    if (!row) throw new NotFoundError('Категорія');
    if (row.is_system) throw new ConflictError(`Системну категорію «${row.name}» не можна видалити`);
    const moved = this.db.transaction(() => {
      const n = this.products.renameCategory(row.name, this.fallback);
      this.repo.delete(id);
      return n;
    });
    this.bus.publish(Events.ENTITY_CHANGED, { action: 'Видалено', entity: 'категорію', id, label: row.name, userId: user?.id });
    return { moved };
  }
}
