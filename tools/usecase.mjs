// Генератор UML Use Case діаграми у форматі SVG (класична нотація: актори, еліпси, межа системи,
// «include»/«extend», узагальнення акторів).

const FONT = 'Segoe UI, Arial, sans-serif';
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const RX = 140;
const RY = 31;

const CASES = {
  // Користувач (базовий актор: будь-яка роль) — колонка A, верх
  login: [370, 100, 'Увійти в систему'],
  stock: [370, 175, 'Переглядати товари|та залишки'],
  docs: [370, 250, 'Переглядати накладні|та акти'],
  print: [370, 325, 'Друкувати накладну / акт'],
  rStock: [370, 400, 'Звіт «Стан складу|на дату»'],
  notif: [370, 475, 'Отримувати сповіщення|про мінімальний запас'],
  // Менеджер — колонка A, низ
  rDyn: [370, 610, 'Звіт «Динаміка руху|товарів»'],
  rVal: [370, 690, 'Звіт «Фінансова оцінка|товарних залишків»'],
  sup: [370, 770, 'Вести облік|постачальників'],
  cp: [370, 850, 'Вести облік контрагентів'],
  // Комірник — колонка B, верх
  reg: [1030, 100, 'Реєструвати товар|(категорія з довідника)'],
  rec: [1030, 185, 'Оформити надходження|(прибуткова накладна)'],
  ship: [1030, 270, 'Оформити відвантаження|(видаткова накладна)'],
  wo: [1030, 355, 'Оформити списання|(акт списання)'],
  // Включені / розширення — колонка M
  check: [700, 240, 'Перевірити достатність|залишку'],
  apply: [700, 400, 'Оновити залишок|і записати рух товару'],
  alert: [700, 560, 'Сформувати сповіщення|про мінімальний запас'],
  // Адміністратор — колонка B, низ
  cancel: [1030, 470, 'Скасувати документ'],
  cats: [1030, 545, 'Вести довідник|категорій товарів'],
  users: [1030, 620, 'Керувати користувачами|та правами ролей'],
  settings: [1030, 695, 'Налаштовувати параметри|системи'],
  audit: [1030, 770, 'Переглядати журнал дій'],
  deact: [1030, 845, 'Виводити товар з обліку,|видаляти довідники'],
};

const ACTORS = {
  user: [90, 300, 'Користувач'],
  manager: [90, 740, 'Менеджер'],
  keeper: [1310, 240, 'Комірник'],
  admin: [1310, 700, 'Адміністратор'],
};

function ellipse([cx, cy, label]) {
  const lines = label.split('|');
  const text = lines
    .map((l, i) => `<tspan x="${cx}" dy="${i === 0 ? -(lines.length - 1) * 8 + 4 : 16}">${esc(l)}</tspan>`)
    .join('');
  return `<ellipse cx="${cx}" cy="${cy}" rx="${RX}" ry="${RY}" fill="#fffbe6" stroke="#8a6d00" stroke-width="1.4"/>
  <text x="${cx}" y="${cy}" text-anchor="middle" font-size="13">${text}</text>`;
}

function actor([x, y, label]) {
  return `<g stroke="#222" stroke-width="2" fill="none">
    <circle cx="${x}" cy="${y - 42}" r="12" fill="#fff"/>
    <line x1="${x}" y1="${y - 30}" x2="${x}" y2="${y + 5}"/>
    <line x1="${x - 20}" y1="${y - 18}" x2="${x + 20}" y2="${y - 18}"/>
    <line x1="${x}" y1="${y + 5}" x2="${x - 16}" y2="${y + 32}"/>
    <line x1="${x}" y1="${y + 5}" x2="${x + 16}" y2="${y + 32}"/>
  </g><text x="${x}" y="${y + 52}" text-anchor="middle" font-size="14" font-weight="600">${esc(label)}</text>`;
}

/** Точка на межі еліпса в напрямку до (tx, ty). */
function edge([cx, cy], [tx, ty]) {
  const a = Math.atan2(ty - cy, tx - cx);
  const k = 1 / Math.sqrt((Math.cos(a) / RX) ** 2 + (Math.sin(a) / RY) ** 2);
  return [cx + k * Math.cos(a), cy + k * Math.sin(a)];
}

function assoc(actorKey, caseKey) {
  const [ax, ay] = ACTORS[actorKey];
  const c = CASES[caseKey];
  const side = c[0] > ax ? 1 : -1;
  const from = [ax + side * 22, ay - 15];
  // Лінія підходить до ближчого торця еліпса — так вона не перетинає сусідні еліпси
  const [x2, y2] = [c[0] - side * RX, c[1]];
  return `<line x1="${from[0]}" y1="${from[1]}" x2="${x2}" y2="${y2}" stroke="#444" stroke-width="1.2"/>`;
}

/** Пунктирна стрілка зі стереотипом («include» — від базового до включеного, «extend» — від розширення до базового). */
const LABELS = [];
function dep(fromKey, toKey, stereo, t = 0.5) {
  const a = CASES[fromKey];
  const b = CASES[toKey];
  const [x1, y1] = edge(a, b);
  const [x2, y2] = edge(b, a);
  const mx = x1 + (x2 - x1) * t;
  const my = y1 + (y2 - y1) * t;
  // підписи малюються поверх еліпсів; t — положення підпису вздовж стрілки
  LABELS.push(`<text x="${mx}" y="${my - 5}" text-anchor="middle" font-size="11" fill="#1565c0" paint-order="stroke" stroke="#fff" stroke-width="4">«${stereo}»</text>`);
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#1565c0" stroke-width="1.2" stroke-dasharray="6 4" marker-end="url(#open)"/>`;
}

export function buildUseCaseSvg() {
  const W = 1420;
  const H = 1070;
  const parts = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${FONT}">
  <defs>
    <marker id="open" viewBox="0 0 12 12" refX="11" refY="6" markerWidth="11" markerHeight="11" orient="auto-start-reverse">
      <path d="M1,1 L11,6 L1,11" fill="none" stroke="#1565c0" stroke-width="1.5"/></marker>
    <marker id="gen" viewBox="0 0 14 14" refX="13" refY="7" markerWidth="16" markerHeight="16" orient="auto-start-reverse">
      <path d="M1,1 L13,7 L1,13 Z" fill="#fff" stroke="#222" stroke-width="1.4"/></marker>
  </defs>
  <rect width="100%" height="100%" fill="#fff"/>
  <rect x="200" y="45" width="1000" height="900" rx="14" fill="#f7f9fc" stroke="#334" stroke-width="1.6"/>
  <text x="700" y="35" text-anchor="middle" font-size="17" font-weight="700">Система складського обліку</text>`);

  // Узагальнення акторів: Менеджер → Користувач, Комірник → Користувач, Адміністратор → Менеджер і Комірник
  const gen = (pts) => `<polyline points="${pts}" fill="none" stroke="#222" stroke-width="1.4" marker-end="url(#gen)"/>`;
  parts.push(gen(`90,${740 - 56} 90,${300 + 62}`));
  parts.push(gen(`1310,${240 - 56} 1310,18 90,18 90,${300 - 56}`));
  parts.push(gen(`1310,${700 - 56} 1310,${240 + 62}`));
  parts.push(gen(`1310,${700 + 62} 1310,1000 90,1000 90,${740 + 62}`));

  for (const k of ['login', 'stock', 'docs', 'print', 'rStock', 'notif']) parts.push(assoc('user', k));
  for (const k of ['rDyn', 'rVal', 'sup', 'cp']) parts.push(assoc('manager', k));
  for (const k of ['reg', 'rec', 'ship', 'wo']) parts.push(assoc('keeper', k));
  for (const k of ['cancel', 'cats', 'users', 'settings', 'audit', 'deact']) parts.push(assoc('admin', k));

  LABELS.length = 0;
  parts.push(dep('ship', 'check', 'include', 0.45));
  parts.push(dep('wo', 'check', 'include', 0.75));
  parts.push(dep('rec', 'apply', 'include', 0.25));
  parts.push(dep('ship', 'apply', 'include', 0.75));
  parts.push(dep('wo', 'apply', 'include', 0.5));
  parts.push(dep('cancel', 'apply', 'include', 0.5));
  parts.push(dep('alert', 'apply', 'extend'));
  parts.push(dep('alert', 'notif', 'include'));

  for (const c of Object.values(CASES)) parts.push(ellipse(c));
  for (const a of Object.values(ACTORS)) parts.push(actor(a));
  parts.push(...LABELS);

  parts.push(`<text x="210" y="1025" font-size="12" fill="#555">Узагальнення: Менеджер і Комірник успадковують варіанти Користувача; Адміністратор — усі варіанти Менеджера і Комірника.</text>
  <text x="210" y="1045" font-size="12" fill="#555">«extend»: сповіщення формується лише за умови, що залишок опустився нижче мінімального запасу (точка розширення «Оновити залишок»).</text>`);
  parts.push('</svg>');
  return parts.join('\n');
}
