import { PrintableDocumentBuilder } from './PrintableDocumentBuilder.js';

const uaDate = (iso) => iso.split('-').reverse().join('.');

/**
 * GoF: Template Method.
 * render() — шаблонний метод, що визначає однаковий для всіх документів порядок складання
 * (реквізити організації → заголовок → сторони → рядки → примітки → підписи).
 * Підкласи задають лише title(), addParties(), signatures().
 * Самі кроки виконуються через Builder (PrintableDocumentBuilder).
 */
export class DocumentRenderer {
  render(document, lines, settings) {
    const b = new PrintableDocumentBuilder()
      .setOrganization(settings.company_name ?? '', settings.warehouse_name ?? '')
      .setHeader(this.title(), document.number, uaDate(document.doc_date))
      .markCancelled(document.status === 'CANCELLED');
    this.addParties(b, document, settings);
    lines.forEach((l) => b.addLine({ sku: l.sku, name: l.product_name, unit: l.unit, quantity: l.quantity, price: l.price }));
    b.addNote(document.note ? `Примітка: ${document.note}` : null);
    this.signatures().forEach((s) => b.addSignature(s));
    return b.build();
  }

  /** @abstract */ title() { throw new Error('abstract'); }
  /** @abstract */ addParties(_builder, _document, _settings) {}
  /** @abstract */ signatures() { return []; }
}

export class ReceiptInvoiceRenderer extends DocumentRenderer {
  title() { return 'Прибуткова накладна'; }
  addParties(b, d, s) {
    b.addParty('Постачальник', d.supplier_name).addParty('Одержувач', `${s.company_name ?? ''}, ${s.warehouse_name ?? ''}`);
  }
  signatures() { return ['Здав (постачальник)', 'Прийняв (комірник)']; }
}

export class ShipmentInvoiceRenderer extends DocumentRenderer {
  title() { return 'Видаткова накладна'; }
  addParties(b, d, s) {
    b.addParty('Постачальник', `${s.company_name ?? ''}, ${s.warehouse_name ?? ''}`).addParty('Одержувач', d.counterparty_name);
  }
  signatures() { return ['Відвантажив (комірник)', 'Отримав (одержувач)']; }
}

export class WriteOffActRenderer extends DocumentRenderer {
  title() { return 'Акт списання товарно-матеріальних цінностей'; }
  addParties(b, d, s) {
    b.addParty('Склад', s.warehouse_name).addParty('Підстава / причина списання', d.reason);
  }
  signatures() { return ['Голова комісії', 'Член комісії', 'Матеріально відповідальна особа']; }
}

/** Простий реєстр-фабрика рендерерів за типом документа. */
export const RENDERERS = Object.freeze({
  RECEIPT: new ReceiptInvoiceRenderer(),
  SHIPMENT: new ShipmentInvoiceRenderer(),
  WRITE_OFF: new WriteOffActRenderer(),
});
