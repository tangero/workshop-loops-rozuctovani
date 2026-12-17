/**
 * Funkce pro rozhraní, které kontrakt nezná: rozpad podílu (kap. 4.6)
 * a procento spropitného (kap. 4.5). Očekávané hodnoty jsou spočítané ručně ze spec.md.
 */
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { breakdown, computeBill, formatCzk, formatTipPercent } from "../src/splitBill.js";
import type { Bill, Item, Person } from "./contract";

const NBSP = "\u00A0";

const A: Person = { id: "a", name: "Anna" };
const B: Person = { id: "b", name: "Bára" };
const C: Person = { id: "c", name: "Cyril" };

function item(id: string, price: number, weights: Record<string, number>, name?: string): Item {
  return name === undefined ? { id, price, weights } : { id, name, price, weights };
}

const NAVRH_ITEMS: Item[] = [
  item("svickova", 28_900, { a: 1 }, "Svíčková"),
  item("syr", 24_500, { b: 1 }),
  item("burger", 27_900, { c: 1 }),
  item("pivo", 11_800, { c: 1 }),
  item("kofola", 4_900, { b: 1 }),
  item("vino", 23_000, { a: 2, b: 1 }, "Víno"),
  item("hranolky", 7_900, { a: 1, b: 1, c: 1 }),
];

// Hraniční případ „Sleva“ z kap. 6: součet 1 289,00 Kč, sleva 200 Kč, 10 %.
const SLEVA: Bill = {
  people: [A, B, C],
  payerId: "c",
  items: NAVRH_ITEMS,
  discount: 20_000,
  tip: { mode: "percent", p: 10 },
};

describe("breakdown (kap. 4.6)", () => {
  it("Sleva: Anna má položky v pořadí účtu, díl slevy −72,72 Kč a spropitné", () => {
    // U_A = 289 + 230 × 2/3 + 79/3 = 468,666… Kč
    // sleva: 200 × 468,666… / 1 289 = 72,7177… → 72,72 Kč
    // spropitné: 108,90 × 468,666… / 1 289 = 39,5948… → 39,59 Kč
    const r = breakdown(SLEVA, "a");
    expect(r).toEqual({
      items: [
        { itemId: "svickova", name: "Svíčková", weight: 1, shared: false, amount: 28_900 },
        { itemId: "vino", name: "Víno", weight: 2, shared: true, amount: 15_333 },
        { itemId: "hranolky", weight: 1, shared: true, amount: 2_633 },
      ],
      discount: -7_272,
      tip: 3_959,
    });
    expect(formatCzk(r!.discount)).toBe(`−72,72${NBSP}Kč`);
  });

  it("dílčí částky se zaokrouhlují polovinou nahoru: víno 230,00 Kč 2 : 1 → 153,33 a 76,67 Kč", () => {
    const r = breakdown(SLEVA, "b")!;
    expect(r.items.find((i) => i.itemId === "vino")!.amount).toBe(7_667);
  });

  it("půl haléře se zaokrouhlí nahoru: 1 haléř na dva → 0,01 Kč každému", () => {
    const bill: Bill = { people: [A, B], payerId: "a", items: [item("i1", 1, { a: 1, b: 1 })], discount: 0, tip: { mode: "none" } };
    expect(breakdown(bill, "a")!.items[0].amount).toBe(1);
    expect(breakdown(bill, "b")!.items[0].amount).toBe(1);
  });

  it("bez slevy je díl slevy 0, ne −0", () => {
    const r = breakdown({ ...SLEVA, discount: 0 }, "a")!;
    expect(Object.is(r.discount, 0)).toBe(true);
  });

  it("kdo nic neměl, má prázdný rozpad", () => {
    const bill: Bill = { ...SLEVA, people: [A, B, C, { id: "d", name: "Dana" }] };
    expect(breakdown(bill, "d")).toEqual({ items: [], discount: 0, tip: 0 });
  });

  it("neplatný účet nebo neznámá osoba → null", () => {
    expect(breakdown({ ...SLEVA, discount: 128_900 }, "a")).toBeNull();
    expect(breakdown(SLEVA, "x")).toBeNull();
  });

  it("rozpad se od podílu liší jen zaokrouhlením (nejvýš o počet čísel v rozpadu)", () => {
    const r = computeBill(SLEVA);
    if (!r.ok) throw new Error("účet má být platný");
    for (const s of r.shares) {
      const b = breakdown(SLEVA, s.personId)!;
      const sum = b.items.reduce((x, i) => x + i.amount, 0) + b.discount + b.tip;
      expect(Math.abs(sum - s.amount)).toBeLessThanOrEqual(b.items.length + 2);
    }
  });

  it("nemění vstupní objekt", () => {
    const before = structuredClone(SLEVA);
    breakdown(SLEVA, "a");
    expect(SLEVA).toEqual(before);
  });
});

describe("formatTipPercent (kap. 4.5)", () => {
  it.each([
    [11_100, 129_000, `8,6${NBSP}%`], // příklad 111,00 Kč · 8,6 %
    [0, 10_000, `0,0${NBSP}%`],
    [10_000, 10_000, `100,0${NBSP}%`],
    [3_000, 10_000, `30,0${NBSP}%`],
    [5, 1_000, `0,5${NBSP}%`], // přesně 0,5 %
    [1, 2_000, `0,1${NBSP}%`], // 0,05 % → polovina nahoru 0,1 %
    [1, 2_001, `0,0${NBSP}%`], // 0,0499… % → 0,0 %
    [1_100, 108_900, `1,0${NBSP}%`], // Sleva a Celkem: 11,00 Kč z 1 089,00 Kč = 1,01 %
  ])("%i z %i → „%s“", (tip, base, text) => {
    expect(formatTipPercent(tip, base)).toBe(text);
  });

  it("vždy jedno desetinné místo, čárka a nezlomitelná mezera před %", () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 1_000_000_000 }), fc.integer({ min: 0, max: 1_000 }), (base, perMille) => {
        const tip = Math.floor((base * perMille) / 1_000);
        expect(formatTipPercent(tip, base)).toMatch(/^\d{1,3},\d\u00A0%$/);
      }),
      { numRuns: 500 },
    );
  });
});
