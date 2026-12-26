export const BB_AMOUNT_KEY = 'poker-trainer-bb-amount';
export const BB_AMOUNT_PRESETS = [10, 100];

export function normalizeBbAmount(value) {
  if (value === '' || value === null || value === undefined) return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n * 100) / 100;
}

export function loadBbAmount() {
  try {
    if (typeof localStorage === 'undefined') return null;
    return normalizeBbAmount(localStorage.getItem(BB_AMOUNT_KEY));
  } catch {
    return null;
  }
}

export function saveBbAmount(value) {
  const n = normalizeBbAmount(value);
  try {
    if (typeof localStorage === 'undefined') return n;
    if (n == null) localStorage.removeItem(BB_AMOUNT_KEY);
    else localStorage.setItem(BB_AMOUNT_KEY, String(n));
  } catch {
    /* ignore */
  }
  return n;
}

function formatMoneyNumber(abs) {
  const rounded = Math.round(abs * 100) / 100;
  if (Number.isInteger(rounded)) return String(rounded);
  return String(rounded).replace(/0+$/, '').replace(/\.$/, '');
}

export function formatMoneyText(bbValue, bbAmount) {
  const amount = normalizeBbAmount(bbAmount);
  const value = Number(bbValue);
  if (amount == null || !Number.isFinite(value)) return '';
  const money = Math.round(value * amount * 100) / 100;
  const sign = money > 0 ? '+' : money < 0 ? '-' : '';
  return `≈ ${sign}${formatMoneyNumber(Math.abs(money))} 元`;
}

export function formatMoneyNote(bbValue, bbAmount) {
  const text = formatMoneyText(bbValue, bbAmount);
  return text ? `（${text}）` : '';
}

export function withMoneyConversion(bbText, bbValue, bbAmount) {
  const note = formatMoneyNote(bbValue, bbAmount);
  return note ? `${bbText}${note}` : String(bbText ?? '');
}
