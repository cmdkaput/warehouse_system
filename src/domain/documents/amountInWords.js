// Сума прописом українською мовою (для накладних і актів).
const ONES_M = ['', 'один', 'два', 'три', 'чотири', "п'ять", 'шість', 'сім', 'вісім', "дев'ять"];
const ONES_F = ['', 'одна', 'дві', 'три', 'чотири', "п'ять", 'шість', 'сім', 'вісім', "дев'ять"];
const TEENS = ['десять', 'одинадцять', 'дванадцять', 'тринадцять', 'чотирнадцять', "п'ятнадцять",
  'шістнадцять', 'сімнадцять', 'вісімнадцять', "дев'ятнадцять"];
const TENS = ['', '', 'двадцять', 'тридцять', 'сорок', "п'ятдесят", 'шістдесят', 'сімдесят', 'вісімдесят', "дев'яносто"];
const HUNDREDS = ['', 'сто', 'двісті', 'триста', 'чотириста', "п'ятсот", 'шістсот', 'сімсот', 'вісімсот', "дев'ятсот"];

// [однина, 2-4, 5+], рід
const SCALES = [
  [['гривня', 'гривні', 'гривень'], 'f'],
  [['тисяча', 'тисячі', 'тисяч'], 'f'],
  [['мільйон', 'мільйони', 'мільйонів'], 'm'],
  [['мільярд', 'мільярди', 'мільярдів'], 'm'],
];

export function plural(n, [one, few, many]) {
  const n10 = n % 10;
  const n100 = n % 100;
  if (n100 >= 11 && n100 <= 19) return many;
  if (n10 === 1) return one;
  if (n10 >= 2 && n10 <= 4) return few;
  return many;
}

function triad(n, gender) {
  const words = [];
  const h = Math.floor(n / 100);
  const rest = n % 100;
  if (h) words.push(HUNDREDS[h]);
  if (rest >= 10 && rest < 20) words.push(TEENS[rest - 10]);
  else {
    const t = Math.floor(rest / 10);
    const o = rest % 10;
    if (t) words.push(TENS[t]);
    if (o) words.push((gender === 'f' ? ONES_F : ONES_M)[o]);
  }
  return words;
}

export function amountInWords(amount) {
  const value = Math.round(Number(amount) * 100);
  let uah = Math.floor(value / 100);
  const kop = value % 100;
  const parts = [];
  if (uah === 0) parts.push('нуль', 'гривень');
  else {
    let scale = 0;
    const chunks = [];
    while (uah > 0 && scale < SCALES.length) {
      const n = uah % 1000;
      const [forms, gender] = SCALES[scale];
      if (n || scale === 0) {
        const w = triad(n, gender);
        chunks.unshift([...w, plural(n, forms)].join(' '));
      }
      uah = Math.floor(uah / 1000);
      scale++;
    }
    parts.push(chunks.join(' ').replace(/\s+/g, ' ').trim());
  }
  const text = `${parts.join(' ')} ${String(kop).padStart(2, '0')} ${plural(kop, ['копійка', 'копійки', 'копійок'])}`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}
