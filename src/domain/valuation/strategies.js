import { ValidationError } from '../../errors.js';

/**
 * GoF: Strategy — інтерфейс стратегії фінансової оцінки товарних залишків.
 * Звіт «Фінансова оцінка» не знає, як саме рахується ціна одиниці — це вирішує стратегія.
 */
export class ValuationStrategy {
  /** @abstract */ get code() { throw new Error('abstract'); }
  /** @abstract */ get title() { throw new Error('abstract'); }
  /** @abstract */ get description() { throw new Error('abstract'); }
  /**
   * @abstract
   * @param {object} product
   * @param {{avgCost: Map<number, number>}} context
   */
  unitValue(_product, _context) { throw new Error('abstract'); }
}

/** За поточною закупівельною ціною (ціна останньої поставки). */
export class PurchasePriceStrategy extends ValuationStrategy {
  get code() { return 'purchase'; }
  get title() { return 'За закупівельною ціною'; }
  get description() { return 'Залишок × ціна останньої поставки від постачальника'; }
  unitValue(product) { return product.purchase_price; }
}

/** За ціною продажу (потенційна виручка від реалізації залишку). */
export class SalePriceStrategy extends ValuationStrategy {
  get code() { return 'sale'; }
  get title() { return 'За ціною продажу'; }
  get description() { return 'Залишок × відпускна ціна — потенційна виручка'; }
  unitValue(product) { return product.sale_price; }
}

/** За середньозваженою собівартістю всіх надходжень до дати звіту. */
export class WeightedAverageStrategy extends ValuationStrategy {
  get code() { return 'average'; }
  get title() { return 'За середньозваженою собівартістю'; }
  get description() { return 'Σ(кількість × ціна надходжень) / Σ кількість надходжень до дати звіту'; }
  unitValue(product, context) {
    return context.avgCost.get(product.id) ?? product.purchase_price;
  }
}

/**
 * Реєстр стратегій + контекст (Strategy Context).
 */
export class ValuationContext {
  static #strategies = new Map(
    [new PurchasePriceStrategy(), new SalePriceStrategy(), new WeightedAverageStrategy()].map((s) => [s.code, s]),
  );

  static register(strategy) {
    ValuationContext.#strategies.set(strategy.code, strategy);
  }

  static list() {
    return [...ValuationContext.#strategies.values()].map((s) => ({ code: s.code, title: s.title, description: s.description }));
  }

  constructor(code = 'purchase') {
    this.setStrategy(code);
  }

  setStrategy(code) {
    const s = ValuationContext.#strategies.get(code);
    if (!s) throw new ValidationError(`Невідомий метод оцінки: ${code}`);
    this.strategy = s;
    return this;
  }

  /** Оцінює рядки залишків: кожному додається unit_value і value. */
  evaluate(rows, context) {
    return rows.map((r) => {
      const unitValue = Math.round(this.strategy.unitValue(r, context) * 100) / 100;
      return { ...r, unit_value: unitValue, value: Math.round(unitValue * r.quantity_at_date * 100) / 100 };
    });
  }
}
