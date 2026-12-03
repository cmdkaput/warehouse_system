import { ValidationError } from '../../errors.js';

/**
 * GoF: Chain of Responsibility — базовий обробник.
 * Кожна ланка перевіряє одне правило і передає запит далі.
 * Ланцюжок збирається операцією (див. StockOperation.buildValidationChain).
 */
export class ValidationHandler {
  #next = null;

  setNext(handler) {
    this.#next = handler;
    return handler;
  }

  handle(ctx) {
    this.check(ctx);
    return this.#next ? this.#next.handle(ctx) : true;
  }

  /** @abstract */
  check(_ctx) {
    throw new Error(`${this.constructor.name}.check() is not implemented`);
  }

  /** Зручне збирання ланцюжка: ValidationHandler.chain(a, b, c) → a */
  static chain(...handlers) {
    handlers.reduce((prev, h) => prev.setNext(h));
    return handlers[0];
  }
}

const today = () => new Date().toLocaleDateString('sv-SE');

export class DocumentDateHandler extends ValidationHandler {
  check(ctx) {
    const d = ctx.payload.date;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(Date.parse(d))) {
      throw new ValidationError('Некоректна дата документа');
    }
    if (d > today()) throw new ValidationError('Дата документа не може бути в майбутньому');
  }
}

export class LinesPresentHandler extends ValidationHandler {
  check(ctx) {
    const lines = ctx.payload.lines;
    if (!Array.isArray(lines) || lines.length === 0) {
      throw new ValidationError('Документ повинен містити хоча б один рядок товару');
    }
    const ids = lines.map((l) => Number(l.productId));
    if (new Set(ids).size !== ids.length) {
      throw new ValidationError('Один товар зазначено в документі кілька разів — об\'єднайте рядки');
    }
  }
}

export class QuantityAndPriceHandler extends ValidationHandler {
  check(ctx) {
    ctx.payload.lines.forEach((line, i) => {
      const q = Number(line.quantity);
      if (!Number.isFinite(q) || q <= 0) {
        throw new ValidationError(`Рядок ${i + 1}: кількість повинна бути більшою за 0`);
      }
      if (line.price !== undefined && line.price !== null && line.price !== '') {
        const p = Number(line.price);
        if (!Number.isFinite(p) || p < 0) throw new ValidationError(`Рядок ${i + 1}: ціна не може бути від'ємною`);
      }
    });
  }
}

/** Завантажує товари в контекст і перевіряє, що вони існують і активні. */
export class ProductsExistHandler extends ValidationHandler {
  constructor(productRepository) {
    super();
    this.products = productRepository;
  }

  check(ctx) {
    const ids = ctx.payload.lines.map((l) => Number(l.productId));
    const found = new Map(this.products.findManyByIds(ids).map((p) => [p.id, p]));
    ids.forEach((id, i) => {
      const p = found.get(id);
      if (!p) throw new ValidationError(`Рядок ${i + 1}: товар не знайдено`);
      if (!p.active) throw new ValidationError(`Рядок ${i + 1}: товар «${p.name}» виведено з обліку`);
    });
    ctx.products = found;
  }
}

export class SupplierRequiredHandler extends ValidationHandler {
  constructor(supplierRepository) {
    super();
    this.suppliers = supplierRepository;
  }

  check(ctx) {
    const id = Number(ctx.payload.supplierId);
    if (!id || !this.suppliers.findById(id)) {
      throw new ValidationError('Для прибуткової накладної потрібно вказати постачальника');
    }
  }
}

export class CounterpartyRequiredHandler extends ValidationHandler {
  constructor(counterpartyRepository) {
    super();
    this.counterparties = counterpartyRepository;
  }

  check(ctx) {
    const id = Number(ctx.payload.counterpartyId);
    if (!id || !this.counterparties.findById(id)) {
      throw new ValidationError('Для видаткової накладної потрібно вказати контрагента (одержувача)');
    }
  }
}

export class ReasonRequiredHandler extends ValidationHandler {
  check(ctx) {
    if (!String(ctx.payload.reason ?? '').trim()) {
      throw new ValidationError('Для акта списання потрібно вказати причину списання');
    }
  }
}

/** Контроль залишків: не можна відвантажити/списати більше, ніж є на складі. */
export class SufficientStockHandler extends ValidationHandler {
  check(ctx) {
    ctx.payload.lines.forEach((line) => {
      const p = ctx.products.get(Number(line.productId));
      const q = Number(line.quantity);
      if (q > p.quantity + 1e-9) {
        throw new ValidationError(
          `Недостатньо товару «${p.name}» на складі: доступно ${p.quantity} ${p.unit}, запитано ${q} ${p.unit}`,
        );
      }
    });
  }
}
