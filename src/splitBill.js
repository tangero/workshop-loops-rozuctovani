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
