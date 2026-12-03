import {
  CounterpartyRequiredHandler,
  ReasonRequiredHandler,
  SufficientStockHandler,
  SupplierRequiredHandler,
} from '../validation/handlers.js';
import { StockOperation } from './StockOperation.js';

const hasValue = (v) => v !== undefined && v !== null && v !== '';

/** Надходження товару від постачальника → прибуткова накладна (ПН). */
export class ReceiptOperation extends StockOperation {
  get type() { return 'RECEIPT'; }
  get direction() { return 1; }
  get docPrefix() { return 'ПН'; }
  get title() { return 'Прибуткова накладна'; }

  extraValidators() {
    return [new SupplierRequiredHandler(this.deps.suppliers)];
  }

  unitPrice(line, product) {
    return hasValue(line.price) ? Number(line.price) : product.purchase_price;
  }

  documentFields() {
    return { supplier_id: Number(this.payload.supplierId) };
  }

  /** Закупівельна ціна товару оновлюється до ціни останньої поставки. */
  afterLine(product, line) {
    if (line.price > 0 && line.price !== product.purchase_price) {
      this.deps.products.update(product.id, { purchase_price: line.price });
    }
  }
}

/** Відвантаження товару контрагенту → видаткова накладна (ВН). */
export class ShipmentOperation extends StockOperation {
  get type() { return 'SHIPMENT'; }
  get direction() { return -1; }
  get docPrefix() { return 'ВН'; }
  get title() { return 'Видаткова накладна'; }

  extraValidators() {
    return [new CounterpartyRequiredHandler(this.deps.counterparties), new SufficientStockHandler()];
  }

  unitPrice(line, product) {
    return hasValue(line.price) ? Number(line.price) : product.sale_price;
  }

  documentFields() {
    return { counterparty_id: Number(this.payload.counterpartyId) };
  }
}

/** Списання (брак, псування, нестача) → акт списання (АС). Оцінюється за собівартістю. */
export class WriteOffOperation extends StockOperation {
  get type() { return 'WRITE_OFF'; }
  get direction() { return -1; }
  get docPrefix() { return 'АС'; }
  get title() { return 'Акт списання'; }

  extraValidators() {
    return [new ReasonRequiredHandler(), new SufficientStockHandler()];
  }

  unitPrice(_line, product) {
    return product.purchase_price;
  }

  documentFields() {
    return { reason: String(this.payload.reason).trim() };
  }
}
