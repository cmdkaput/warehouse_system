import { amountInWords } from './amountInWords.js';

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const money = (n) => Number(n).toLocaleString('uk-UA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qty = (n) => Number(n).toLocaleString('uk-UA', { maximumFractionDigits: 3 });

/** Продукт будівельника — друкований документ. */
export class PrintableDocument {
  constructor(parts) {
    Object.assign(this, parts);
    Object.freeze(this);
  }

  toHtml() {
    const rows = this.lines
      .map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.sku)}</td><td class="l">${esc(l.name)}</td><td>${esc(l.unit)}</td>
        <td class="r">${qty(l.quantity)}</td><td class="r">${money(l.price)}</td><td class="r">${money(l.sum)}</td></tr>`)
      .join('');
    const parties = this.parties.map((p) => `<p><b>${esc(p.role)}:</b> ${esc(p.value)}</p>`).join('');
    const signatures = this.signatures
      .map((s) => `<div class="sig"><div>${esc(s)}</div><div class="line">________________ / ________________ /</div></div>`)
      .join('');
    return `<!DOCTYPE html><html lang="uk"><head><meta charset="utf-8"><title>${esc(this.title)} № ${esc(this.number)}</title>
<style>
 body{font-family:"Times New Roman",serif;margin:32px auto;max-width:820px;color:#111;background:#fff;font-size:14px} html{background:#fff}
 h1{text-align:center;font-size:20px;margin:4px 0} .sub{text-align:center;margin-bottom:18px}
 .org{display:flex;justify-content:space-between;font-size:13px;color:#333;border-bottom:1px solid #999;padding-bottom:6px;margin-bottom:12px}
 table{width:100%;border-collapse:collapse;margin:14px 0} th,td{border:1px solid #333;padding:4px 6px;text-align:center}
 th{background:#eee} td.l{text-align:left} td.r{text-align:right}
 .total{text-align:right;font-size:15px} .words{margin-top:6px;font-style:italic}
 .sigs{display:grid;grid-template-columns:1fr 1fr;gap:28px;margin-top:40px} .sig .line{margin-top:18px}
 .stamp{color:#b00;border:2px solid #b00;display:inline-block;padding:4px 10px;transform:rotate(-8deg);font-weight:bold}
 .noprint{text-align:center;margin-bottom:12px} @media print{.noprint{display:none}}
</style></head><body>
<div class="noprint"><button onclick="window.print()">🖨 Друкувати / зберегти як PDF</button></div>
<div class="org"><span>${esc(this.organization)}</span><span>${esc(this.warehouse)}</span></div>
<h1>${esc(this.title)} № ${esc(this.number)}</h1>
<div class="sub">від ${esc(this.date)}${this.cancelled ? ' &nbsp; <span class="stamp">СКАСОВАНО</span>' : ''}</div>
${parties}
<table><thead><tr><th>№</th><th>Артикул</th><th>Найменування</th><th>Од.</th><th>Кількість</th><th>Ціна, грн</th><th>Сума, грн</th></tr></thead>
<tbody>${rows}</tbody></table>
<div class="total"><b>Разом: ${money(this.total)} грн</b></div>
<div class="words">${esc(this.totalInWords)}</div>
${this.notes.map((n) => `<p>${esc(n)}</p>`).join('')}
<div class="sigs">${signatures}</div>
</body></html>`;
  }
}

/**
 * GoF: Builder.
 * Покрокове складання друкованого документа (накладна/акт). Рендерери викликають кроки
 * у потрібному порядку, а builder відповідає за коректність і фінальне складання об'єкта.
 */
export class PrintableDocumentBuilder {
  #parts = { parties: [], lines: [], signatures: [], notes: [], cancelled: false };

  setOrganization(organization, warehouse) {
    this.#parts.organization = organization;
    this.#parts.warehouse = warehouse;
    return this;
  }

  setHeader(title, number, date) {
    Object.assign(this.#parts, { title, number, date });
    return this;
  }

  addParty(role, value) {
    if (value) this.#parts.parties.push({ role, value });
    return this;
  }

  addLine({ sku, name, unit, quantity, price }) {
    this.#parts.lines.push({ sku, name, unit, quantity, price, sum: Math.round(quantity * price * 100) / 100 });
    return this;
  }

  addNote(text) {
    if (text) this.#parts.notes.push(text);
    return this;
  }

  addSignature(role) {
    this.#parts.signatures.push(role);
    return this;
  }

  markCancelled(flag) {
    this.#parts.cancelled = !!flag;
    return this;
  }

  build() {
    const p = this.#parts;
    if (!p.title || !p.number) throw new Error('Builder: заголовок і номер документа обов\'язкові');
    if (!p.lines.length) throw new Error('Builder: документ без рядків');
    const total = Math.round(p.lines.reduce((s, l) => s + l.sum, 0) * 100) / 100;
    return new PrintableDocument({ ...p, total, totalInWords: amountInWords(total) });
  }
}
