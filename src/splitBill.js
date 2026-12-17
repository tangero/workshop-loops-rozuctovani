/**
 * Výpočetní logika rozúčtování účtu (spec.md). Čistý JavaScript bez závislostí.
 * Všechny částky jsou celá čísla v haléřích, zlomky se počítají v BigInt.
 *
 * @typedef {import("../tests/contract.ts").Bill} Bill
 * @typedef {import("../tests/contract.ts").Item} Item
 * @typedef {import("../tests/contract.ts").Person} Person
 * @typedef {import("../tests/contract.ts").ComputeResult} ComputeResult
 * @typedef {import("../tests/contract.ts").BillError} BillError
 * @typedef {import("../tests/contract.ts").ErrorCode} ErrorCode
 * @typedef {import("../tests/contract.ts").Share} Share
 * @typedef {import("../tests/contract.ts").Transfer} Transfer
 * @typedef {import("../tests/contract.ts").Warning} Warning
 */

const NBSP = "\u00A0";
const MINUS = "\u2212";

// ---------------------------------------------------------------------------
// Zadávání a zobrazení částek (kap. 4.4, 4.5)
// ---------------------------------------------------------------------------

/**
 * Převede text z pole částky na haléře (kap. 4.4). Meze neřeší.
 * @param {string} input
 * @returns {number | null}
 */
export function parseAmount(input) {
  if (typeof input !== "string") return null;
  const s = input.replace(/\s/g, "");
  const m = /^(\d*)(?:[.,](\d{0,2}))?$/.exec(s);
  if (!m) return null;
  const whole = m[1];
  const frac = m[2] ?? "";
  if (whole === "" && frac === "") return null;
  const haler = BigInt(whole === "" ? "0" : whole) * 100n + BigInt(frac.padEnd(2, "0"));
  if (haler > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(haler);
}

/**
 * Seskupí číslice po třech nezlomitelnou mezerou.
 * @param {string} digits
 */
function groupThousands(digits) {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
}

/**
 * Zobrazí částku v haléřích jako „1 289,00 Kč“ (kap. 4.5).
 * @param {number} haler
 * @returns {string}
 */
export function formatCzk(haler) {
  const h = BigInt(haler);
  const neg = h < 0n;
  const abs = neg ? -h : h;
  const kc = groupThousands((abs / 100n).toString());
  const hal = (abs % 100n).toString().padStart(2, "0");
  return `${neg ? MINUS : ""}${kc},${hal}${NBSP}Kč`;
}

// ---------------------------------------------------------------------------
// Číslo účtu a QR platba (kap. 4.7, 4.8)
// ---------------------------------------------------------------------------

const PREFIX_WEIGHTS = [10, 5, 8, 4, 2, 1];
const NUMBER_WEIGHTS = [6, 3, 7, 9, 10, 5, 8, 4, 2, 1];

/**
 * Kontrola modulo 11 českého předčíslí nebo čísla účtu.
 * @param {string} digits doplněné nulami na délku vah
 * @param {number[]} weights
 */
function mod11ok(digits, weights) {
  let sum = 0;
  for (let i = 0; i < weights.length; i++) sum += Number(digits[i]) * weights[i];
  return sum % 11 === 0;
}

/**
 * Zbytek po dělení 97 pro dlouhý číselný řetězec.
 * @param {string} digits
 */
function mod97(digits) {
  return Number(BigInt(digits) % 97n);
}

/**
 * Převod písmen IBAN na čísla (A = 10 … Z = 35).
 * @param {string} s
 */
function ibanDigits(s) {
  return s.replace(/[A-Z]/g, (ch) => String(ch.charCodeAt(0) - 55));
}

/**
 * @param {string} bank 4 číslice
 * @param {string} prefix 6 číslic
 * @param {string} number 10 číslic
 */
function czechPartsValid(bank, prefix, number) {
  if (!/^0*$/.test(prefix) && !mod11ok(prefix, PREFIX_WEIGHTS)) return false;
  if (/^0*$/.test(number)) return false;
  return mod11ok(number, NUMBER_WEIGHTS) && /^\d{4}$/.test(bank);
}

/**
 * Převede český účet „předčíslí-číslo/kód banky“ nebo IBAN „CZ…“ na IBAN (kap. 4.7).
 * @param {string} input
 * @returns {string | null}
 */
export function toIban(input) {
  if (typeof input !== "string") return null;
  const s = input.replace(/\s/g, "").toUpperCase();
  if (s.startsWith("CZ")) {
    if (!/^CZ\d{22}$/.test(s)) return null;
    if (mod97(ibanDigits(s.slice(4) + s.slice(0, 4))) !== 1) return null;
    const bban = s.slice(4);
    if (!czechPartsValid(bban.slice(0, 4), bban.slice(4, 10), bban.slice(10))) return null;
    return s;
  }
  const m = /^(?:(\d{1,6})-)?(\d{2,10})\/(\d{4})$/.exec(s);
  if (!m) return null;
  const prefix = (m[1] ?? "").padStart(6, "0");
  const number = m[2].padStart(10, "0");
  const bank = m[3];
  if (!czechPartsValid(bank, prefix, number)) return null;
  const bban = bank + prefix + number;
  const check = 98 - mod97(bban + ibanDigits("CZ") + "00");
  return `CZ${String(check).padStart(2, "0")}${bban}`;
}

/**
 * Text QR platby SPD 1.0 (kap. 4.8).
 * @param {{ iban: string; amount: number; date: Date }} p
 * @returns {string}
 */
export function spdPayload({ iban, amount, date }) {
  const a = BigInt(amount);
  const am = `${a / 100n}.${(a % 100n).toString().padStart(2, "0")}`;
  const dd = String(date.getDate()).padStart(2, "0");
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const yyyy = String(date.getFullYear()).padStart(4, "0");
  return `SPD*1.0*ACC:${iban}*AM:${am}*CC:CZK*MSG:Utrata ${dd}.${mm}.${yyyy}`;
}

// ---------------------------------------------------------------------------
// Výpočet (kap. 1, 3.1, 4.2)
// ---------------------------------------------------------------------------

const MAX_PEOPLE = 30;
const MAX_ITEMS = 100;
const MAX_NAME = 30;
const MAX_PRICE = 9_999_999;
const TIP_PERCENTS = [5, 10, 15];

/**
 * @param {unknown} n
 * @returns {n is number}
 */
function isSafeInt(n) {
  return typeof n === "number" && Number.isSafeInteger(n);
}

/**
 * @param {bigint} a
 * @param {bigint} b
 * @returns {bigint}
 */
function gcd(a, b) {
  while (b !== 0n) [a, b] = [b, a % b];
  return a;
}

/**
 * Kontroly vstupu (kap. 1.8, 3.1, 4.2, 4.4). Vrací všechny chyby najednou.
 * @param {Bill} bill
 * @returns {BillError[]}
 */
function validate(bill) {
  /** @type {BillError[]} */
  const errors = [];
  const people = Array.isArray(bill?.people) ? bill.people : [];
  const items = Array.isArray(bill?.items) ? bill.items : [];

  if (people.length === 0) errors.push({ code: "NO_PEOPLE" });
  if (people.length > MAX_PEOPLE) errors.push({ code: "TOO_MANY_PEOPLE" });

  const ids = new Set();
  const names = new Set();
  for (const p of people) {
    const id = p?.id;
    ids.add(id);
    const name = typeof p?.name === "string" ? p.name.trim() : "";
    if (name === "") {
      errors.push({ code: "EMPTY_NAME", personId: id });
      continue;
    }
    if ([...name].length > MAX_NAME) errors.push({ code: "NAME_TOO_LONG", personId: id });
    const key = name.toLowerCase();
    if (names.has(key)) errors.push({ code: "DUPLICATE_NAME", personId: id });
    names.add(key);
  }
  if (!ids.has(bill?.payerId)) errors.push({ code: "PAYER_INVALID" });

  if (items.length === 0) errors.push({ code: "NO_ITEMS" });
  if (items.length > MAX_ITEMS) errors.push({ code: "TOO_MANY_ITEMS" });

  let pricesOk = items.length > 0;
  let subtotal = 0;
  for (const it of items) {
    const itemId = it?.id;
    const price = it?.price;
    if (!isSafeInt(price) || price < 1 || price > MAX_PRICE) {
      errors.push({ code: "INVALID_PRICE", itemId });
      pricesOk = false;
    } else {
      subtotal += price;
    }
    const weights = it?.weights && typeof it.weights === "object" ? it.weights : {};
    const entries = Object.entries(weights);
    if (entries.length === 0) errors.push({ code: "ITEM_NO_PEOPLE", itemId });
    for (const [personId, w] of entries) {
      if (!ids.has(personId)) errors.push({ code: "UNKNOWN_PERSON", itemId, personId });
      if (!isSafeInt(w) || w < 1 || w > 9) errors.push({ code: "INVALID_WEIGHT", itemId, personId });
    }
  }

  const discount = bill?.discount;
  const discountOk = isSafeInt(discount) && discount >= 0;
  if (!discountOk) errors.push({ code: "INVALID_DISCOUNT" });
  if (discountOk && pricesOk && discount >= subtotal) errors.push({ code: "DISCOUNT_TOO_HIGH" });
  const baseKnown = discountOk && pricesOk && discount < subtotal;
  const base = subtotal - (discountOk ? discount : 0);

  const tip = bill?.tip;
  const mode = tip?.mode;
  if (mode === "none") {
    // nic
  } else if (mode === "percent") {
    if (!TIP_PERCENTS.includes(/** @type {any} */ (tip).p)) errors.push({ code: "INVALID_TIP" });
  } else if (mode === "total") {
    const total = /** @type {any} */ (tip).total;
    if (typeof total !== "number" || Number.isNaN(total)) {
      errors.push({ code: "INVALID_TIP" });
    } else if (total < 0) {
      errors.push({ code: "TOTAL_BELOW_BASE" });
    } else if (!isSafeInt(total)) {
      errors.push({ code: "INVALID_TIP" });
    } else if (baseKnown) {
      if (total < base) errors.push({ code: "TOTAL_BELOW_BASE" });
      else if (total > 2 * base) errors.push({ code: "TOTAL_ABOVE_DOUBLE" });
    }
  } else {
    errors.push({ code: "INVALID_TIP" });
  }

  return errors;
}

/**
 * Přesné útraty U_o jako zlomky se společným jmenovatelem (kap. 1.2).
 * @param {Bill} bill
 * @returns {{ num: Map<string, bigint>, den: bigint }}
 */
function exactSpend(bill) {
  let den = 1n;
  for (const it of bill.items) {
    const sw = BigInt(Object.values(it.weights).reduce((s, w) => s + w, 0));
    den = (den / gcd(den, sw)) * sw;
  }
  /** @type {Map<string, bigint>} */
  const num = new Map(bill.people.map((p) => [p.id, 0n]));
  for (const it of bill.items) {
    const sw = BigInt(Object.values(it.weights).reduce((s, w) => s + w, 0));
    const scale = (BigInt(it.price) * den) / sw;
    for (const [id, w] of Object.entries(it.weights)) {
      num.set(id, /** @type {bigint} */ (num.get(id)) + scale * BigInt(w));
    }
  }
  return { num, den };
}

/**
 * Spropitné T podle režimu (kap. 1.4). Vstup už je ověřený.
 * @param {Bill["tip"]} tip
 * @param {number} base
 */
function tipAmount(tip, base) {
  if (tip.mode === "percent") return Number((BigInt(base) * BigInt(tip.p) + 50n) / 100n);
  if (tip.mode === "total") return tip.total - base;
  return 0;
}

/**
 * Spočítá podíly a převody (kap. 1.2–1.7), nebo vrátí všechny chyby (kap. 1.8).
 * Nikdy nevyhazuje kvůli neplatnému vstupu.
 * @param {Bill} bill
 * @returns {ComputeResult}
 */
export function computeBill(bill) {
  const errors = validate(bill);
  if (errors.length > 0) return { ok: false, errors };

  const subtotal = bill.items.reduce((s, it) => s + it.price, 0);
  const discount = bill.discount;
  const base = subtotal - discount;
  const tip = tipAmount(bill.tip, base);
  const total = base + tip;

  // q_o = P × U_o / S₀; všechny q_o mají společný jmenovatel S₀ × den.
  const { num, den } = exactSpend(bill);
  const qDen = BigInt(subtotal) * den;
  const P = BigInt(total);
  const rows = bill.people.map((p, index) => {
    const qNum = P * /** @type {bigint} */ (num.get(p.id));
    return { id: p.id, index, floor: qNum / qDen, rest: qNum % qDen };
  });

  // Metoda největšího zbytku, při shodě pořadí v seznamu lidí (kap. 1.6, R2).
  let r = P - rows.reduce((s, x) => s + x.floor, 0n);
  const order = [...rows].sort((a, b) => (a.rest === b.rest ? a.index - b.index : a.rest > b.rest ? -1 : 1));
  /** @type {Map<string, bigint>} */
  const extra = new Map();
  for (const row of order) {
    if (r <= 0n) break;
    extra.set(row.id, 1n);
    r -= 1n;
  }

  /** @type {Share[]} */
  const shares = rows.map((x) => ({ personId: x.id, amount: Number(x.floor + (extra.get(x.id) ?? 0n)) }));

  // Převody (kap. 1.7).
  /** @type {Transfer[]} */
  const transfers = shares
    .filter((s) => s.personId !== bill.payerId && s.amount > 0)
    .map((s) => ({ from: s.personId, to: bill.payerId, amount: s.amount }));

  /** @type {Warning[]} */
  const warnings = 10 * tip > 3 * base ? ["TIP_OVER_30"] : [];

  return { ok: true, subtotal, discount, base, tip, total, shares, transfers, warnings };
}

// ---------------------------------------------------------------------------
// Pro rozhraní: rozpad podílu a procento spropitného (kap. 4.5, 4.6)
// ---------------------------------------------------------------------------

/**
 * Zaokrouhlí nezáporný zlomek num/den na celé číslo, polovina nahoru.
 * @param {bigint} num
 * @param {bigint} den
 */
function roundHalfUp(num, den) {
  return (2n * num + den) / (2n * den);
}

/**
 * Rozpad podílu osoby jen pro zobrazení (kap. 4.6). Každé číslo je zaokrouhlené
 * z přesného zlomku na haléř, polovina nahoru (kap. 4.5); dohromady nemusí dát podíl.
 * Díl slevy je záporný: zaokrouhlí se jeho velikost a pak se přidá znaménko.
 * @param {Bill} bill
 * @param {string} personId
 * @returns {{ items: Array<{ itemId: string, name?: string, weight: number, shared: boolean, amount: number }>, discount: number, tip: number } | null}
 */
export function breakdown(bill, personId) {
  const result = computeBill(bill);
  if (!result.ok) return null;
  if (!bill.people.some((p) => p.id === personId)) return null;

  const items = [];
  for (const it of bill.items) {
    const w = it.weights[personId];
    if (w === undefined) continue;
    const ws = Object.values(it.weights);
    const sw = BigInt(ws.reduce((s, x) => s + x, 0));
    /** @type {{ itemId: string, name?: string, weight: number, shared: boolean, amount: number }} */
    const row = {
      itemId: it.id,
      weight: w,
      shared: ws.length > 1,
      amount: Number(roundHalfUp(BigInt(it.price) * BigInt(w), sw)),
    };
    if (it.name !== undefined) row.name = it.name;
    items.push(row);
  }

  const { num, den } = exactSpend(bill);
  const u = /** @type {bigint} */ (num.get(personId));
  const shareDen = BigInt(result.subtotal) * den;
  const discount = -Number(roundHalfUp(BigInt(result.discount) * u, shareDen));
  const tip = Number(roundHalfUp(BigInt(result.tip) * u, shareDen));

  return { items, discount: discount === 0 ? 0 : discount, tip };
}

/**
 * Procento spropitného na 1 desetinné místo, polovina nahoru: „8,6 %“ (kap. 4.5).
 * @param {number} tip T v haléřích
 * @param {number} base S v haléřích
 * @returns {string}
 */
export function formatTipPercent(tip, base) {
  const b = BigInt(base);
  if (b <= 0n) return `0,0${NBSP}%`;
  const tenths = roundHalfUp(BigInt(tip) * 1000n, b);
  return `${tenths / 10n},${tenths % 10n}${NBSP}%`;
}
