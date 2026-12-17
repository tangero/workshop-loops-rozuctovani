// @vitest-environment happy-dom
// Falešné api pro testy UI. Není to referenční výpočet, jen dost věrná
// náhrada, aby UI mělo co zobrazit. Skutečná logika je v src/splitBill.js.

const NBSP = "\u00A0";

export function parseAmount(input) {
  const s = String(input).replace(/ /g, "");
  const m = /^(\d*)(?:[.,](\d{0,2}))?$/.exec(s);
  if (!m || (m[1] === "" && (m[2] === undefined || m[2] === ""))) return null;
  return Number(m[1] || "0") * 100 + Number((m[2] || "").padEnd(2, "0"));
}

export function formatCzk(haler) {
  const neg = haler < 0;
  const abs = Math.abs(haler);
  const kc = String(Math.floor(abs / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  const h = String(abs % 100).padStart(2, "0");
  return `${neg ? "\u2212" : ""}${kc},${h}${NBSP}Kč`;
}

export const VALID_IBAN = "CZ6508000000192000145399";

export function toIban(input) {
  const s = String(input).replace(/\s/g, "");
  if (s === "19-2000145399/0800" || s === VALID_IBAN) return VALID_IBAN;
  return null;
}

export function spdPayload({ iban, amount, date }) {
  const am = `${Math.floor(amount / 100)}.${String(amount % 100).padStart(2, "0")}`;
  const d = `${String(date.getDate()).padStart(2, "0")}.${String(date.getMonth() + 1).padStart(2, "0")}.${date.getFullYear()}`;
  return `SPD*1.0*ACC:${iban}*AM:${am}*CC:CZK*MSG:Utrata ${d}`;
}

export function formatTipPercent() {
  return "8,6 %";
}

function sumW(item) {
  return Object.values(item.weights).reduce((a, b) => a + b, 0);
}

export function computeBill(bill) {
  const errors = [];
  if (!bill.people.length) errors.push({ code: "NO_PEOPLE" });
  if (!bill.people.some((p) => p.id === bill.payerId) && bill.people.length) errors.push({ code: "PAYER_INVALID" });
  if (!bill.items.length) errors.push({ code: "NO_ITEMS" });
  for (const it of bill.items) {
    if (!Number.isInteger(it.price) || it.price < 1 || it.price > 9999999)
      errors.push({ code: "INVALID_PRICE", itemId: it.id });
    if (!Object.keys(it.weights).length) errors.push({ code: "ITEM_NO_PEOPLE", itemId: it.id });
  }
  if (errors.length) return { ok: false, errors };
  const subtotal = bill.items.reduce((a, i) => a + i.price, 0);
  if (bill.discount >= subtotal) return { ok: false, errors: [{ code: "DISCOUNT_TOO_HIGH" }] };
  const base = subtotal - bill.discount;
  let tip = 0;
  if (bill.tip.mode === "percent") tip = Math.floor((base * bill.tip.p + 50) / 100);
  if (bill.tip.mode === "total") {
    if (bill.tip.total < base) return { ok: false, errors: [{ code: "TOTAL_BELOW_BASE" }] };
    if (bill.tip.total > 2 * base) return { ok: false, errors: [{ code: "TOTAL_ABOVE_DOUBLE" }] };
    tip = bill.tip.total - base;
  }
  const total = base + tip;
  const spent = Object.fromEntries(bill.people.map((p) => [p.id, 0]));
  for (const it of bill.items) for (const [pid, w] of Object.entries(it.weights)) spent[pid] += (it.price * w) / sumW(it);
  const shares = bill.people.map((p) => ({ personId: p.id, amount: Math.floor((total * spent[p.id]) / subtotal) }));
  let r = total - shares.reduce((a, s) => a + s.amount, 0);
  for (const s of shares) if (r > 0 && spent[s.personId] > 0) { s.amount += 1; r -= 1; }
  const transfers = shares
    .filter((s) => s.personId !== bill.payerId && s.amount > 0)
    .map((s) => ({ from: s.personId, to: bill.payerId, amount: s.amount }));
  const warnings = 10 * tip > 3 * base ? ["TIP_OVER_30"] : [];
  return { ok: true, subtotal, discount: bill.discount, base, tip, total, shares, transfers, warnings };
}

export function breakdown(bill, personId) {
  const r = computeBill(bill);
  if (!r.ok) return null;
  const items = bill.items
    .filter((it) => it.weights[personId])
    .map((it) => ({
      itemId: it.id,
      name: it.name,
      weight: it.weights[personId],
      shared: Object.keys(it.weights).length > 1,
      amount: Math.floor((it.price * it.weights[personId]) / sumW(it)),
    }));
  return { items, discount: bill.discount ? -1234 : 0, tip: r.tip ? 1000 : 0 };
}

export function makeApi(overrides = {}) {
  return { computeBill, parseAmount, formatCzk, toIban, spdPayload, breakdown, formatTipPercent, ...overrides };
}

export function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => {
      data[k] = String(v);
    },
    removeItem: (k) => {
      delete data[k];
    },
  };
}
